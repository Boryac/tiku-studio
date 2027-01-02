import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import rawSubjects from '../data/subjects.json';
import type {
  AnswerRecord,
  AnswerStatus,
  ExamRecord,
  Question,
  RevlogEntry,
  RoundArchive,
  SmartDeckFilter,
  SubjectBank,
  SubjectProgress,
  UserPrefs,
} from '../types/quiz';
import { fetchCloudBank, pullCloudState, pushCloudState, type CloudSyncPayload } from '../utils/api';
import { confirmBrowse, mergeSubjectBrowse } from '../utils/browseProgress';
import {
  getDueCount,
  isLeechTriggered,
  Rating,
  scheduleFsrs,
  statusToDefaultRating,
  type Grade,
} from '../utils/fsrsScheduler';
import { migrateProgressMap, normalizeStem } from '../utils/migrateProgress';
import { clearDirty, getRetryDelayMs, isDirty, markDirty } from '../utils/offlineQueue';
import { soundSynth } from '../utils/soundSynth';
import { capDurationMs, getLogicalDayNumber } from '../utils/studyClock';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export type AnswerConfidence = 'sure' | 'vague' | 'guess';
export type AnswerErrorTag = 'concept' | 'formula' | 'misread' | 'careless';
export interface AnswerMeta {
  confidence?: AnswerConfidence;
  errorTag?: AnswerErrorTag;
  durationMs?: number;
}

export interface ExamDraft {
  subjectId: string;
  questionUids: string[];
  answers: Record<string, string>;
  subjectiveScores?: Record<string, number>;
  weighted?: boolean;
  currentIndex: number;
  remainingSec: number;
  startedAt: number;
  updatedAt: number;
}

const STORAGE_PROGRESS_KEY = 'tiku_studio_progress_v1';
const STORAGE_CUSTOM_KEY = 'tiku_studio_custom_subjects_v1';
const STORAGE_PREFS_KEY = 'tiku_studio_prefs_v2';
const STORAGE_EXAM_DRAFT_PREFIX = 'tiku_studio_exam_draft_';
const MAX_REVLOG_PER_SUBJECT = 5000;
const MAX_UNDO_STACK = 30;

export function saveExamDraft(subjectId: string, draft: ExamDraft): void {
  try {
    localStorage.setItem(`${STORAGE_EXAM_DRAFT_PREFIX}${subjectId}`, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadExamDraft(subjectId: string): ExamDraft | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_EXAM_DRAFT_PREFIX}${subjectId}`);
    if (!raw) return null;
    return JSON.parse(raw) as ExamDraft;
  } catch {
    return null;
  }
}

export function clearExamDraft(subjectId: string): void {
  try {
    localStorage.removeItem(`${STORAGE_EXAM_DRAFT_PREFIX}${subjectId}`);
  } catch {
    // Ignore storage errors
  }
}

const DEFAULT_PREFS: UserPrefs = {
  theme: 'iridescent',
  muted: false,
  autoNext: true,
  removeOnCorrect: true,
  wrongRemoveThreshold: 1,
  shuffleOptions: false,
  highlightTraps: true,
  askConfidence: true,
  rolloverHour: 4,
  leechThreshold: 4,
  enableLoadBalance: true,
};

function computeDueCountsByDay(progress: SubjectProgress, nowMs: number): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const rec of Object.values(progress.answers)) {
    if (!rec?.fsrs?.due || rec.suspended) continue;
    const diffDays = Math.ceil((new Date(rec.fsrs.due).getTime() - nowMs) / 86_400_000);
    if (diffDays >= 1 && diffDays <= 90) {
      counts[diffDays] = (counts[diffDays] ?? 0) + 1;
    }
  }
  return counts;
}

function makeRevlogEntry(
  subjectId: string,
  uid: string,
  rating: number,
  status: AnswerStatus,
  durationMs: number,
  reviewedAt: number,
  opts?: { isCram?: boolean; prevIntervalDays?: number; nextIntervalDays?: number }
): RevlogEntry {
  const rand = Math.random().toString(36).slice(2, 8);
  return {
    id: `${reviewedAt}-${uid}-${rand}`,
    uid,
    subjectId,
    rating,
    status,
    durationMs: capDurationMs(durationMs),
    isCram: opts?.isCram,
    prevIntervalDays: opts?.prevIntervalDays,
    nextIntervalDays: opts?.nextIntervalDays,
    reviewedAt,
  };
}

function appendRevlog(existing: RevlogEntry[] | undefined, entry: RevlogEntry): RevlogEntry[] {
  const next = existing ? [...existing, entry] : [entry];
  if (next.length > MAX_REVLOG_PER_SUBJECT) {
    return next.slice(next.length - MAX_REVLOG_PER_SUBJECT);
  }
  return next;
}

function emptyProgress(): SubjectProgress {
  return {
    answers: {},
    bookmarks: [],
    bookmarksUpdatedAt: 0,
    round: 1,
    roundHistory: [],
    examHistory: [],
  };
}

export function isQuestionInWrongBook(rec?: AnswerRecord): boolean {
  if (!rec) return false;
  if (typeof rec.inWrongBook === 'boolean') return rec.inWrongBook;
  return rec.status === 'wrong' || rec.status === 'fuzzy';
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useQuizStore(userId: number | null) {
  const progressKey = STORAGE_PROGRESS_KEY + ':' + userId;
  const customKey = STORAGE_CUSTOM_KEY + ':' + userId;
  const prefsKey = STORAGE_PREFS_KEY + ':' + userId;
  const [baseSubjects, setBaseSubjects] = useState<SubjectBank[]>(() => rawSubjects as SubjectBank[]);
  const [customSubjects, setCustomSubjects] = useState<SubjectBank[]>(() =>
    safeParse<SubjectBank[]>(localStorage.getItem(customKey), [])
  );

  const subjects = useMemo<SubjectBank[]>(
    () => [...baseSubjects, ...customSubjects],
    [baseSubjects, customSubjects]
  );

  const [progressMap, setProgressMap] = useState<Record<string, SubjectProgress>>(() => {
    return safeParse<Record<string, SubjectProgress>>(localStorage.getItem(progressKey), {});
  });


  const [prefs, setPrefs] = useState<UserPrefs>(() => {
    const saved = safeParse<Partial<UserPrefs>>(localStorage.getItem(prefsKey), {});
    const legacy = safeParse<Partial<UserPrefs>>(localStorage.getItem(STORAGE_PREFS_KEY), {});
    return { ...DEFAULT_PREFS, theme: legacy.theme ?? DEFAULT_PREFS.theme, ...saved };
  });

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [hydratedVersion, setHydratedVersion] = useState(0);
  const hydratedUserIdRef = useRef<number | null>(null);
  const appliedRef = useRef<{ progressMap: typeof progressMap; prefs: UserPrefs; customSubjects: SubjectBank[] } | null>(null);
  const mounted = useRef(false);
  const syncRound = useRef(0);
  const pushTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef(0);
  const undoStackRef = useRef<Array<{ subjectId: string; uid: string; prevRecord?: AnswerRecord; label: string }>>([]);
  const [canUndo, setCanUndo] = useState(false);
  const stateRef = useRef({ progressMap, prefs, customSubjects, subjects });
  stateRef.current = { progressMap, prefs, customSubjects, subjects };

  const pushUndo = useCallback((subjectId: string, uid: string, prevRecord: AnswerRecord | undefined, label: string) => {
    const stack = undoStackRef.current;
    stack.push({ subjectId, uid, prevRecord: prevRecord ? { ...prevRecord } : undefined, label });
    if (stack.length > MAX_UNDO_STACK) stack.shift();
    setCanUndo(stack.length > 0);
  }, []);

  useEffect(() => {
    if (userId !== null) localStorage.setItem(progressKey, JSON.stringify(progressMap));
  }, [progressMap, progressKey, userId]);

  useEffect(() => {
    if (userId !== null) localStorage.setItem(customKey, JSON.stringify(customSubjects));
  }, [customSubjects, customKey, userId]);

  useEffect(() => {
    if (userId !== null) localStorage.setItem(prefsKey, JSON.stringify(prefs));
    document.documentElement.setAttribute('data-borv-theme', prefs.theme);
    soundSynth.setMuted(prefs.muted);
  }, [prefs, prefsKey, userId]);

  const applyMergedState = useCallback((
    incoming: Omit<CloudSyncPayload, 'updatedAt'>,
    banks: SubjectBank[],
    preferLocal = false,
  ) => {
    const local = stateRef.current;
    const custom = preferLocal ? local.customSubjects : incoming.customSubjects ?? local.customSubjects;
    const nextPrefs = preferLocal || !incoming.prefs ? local.prefs : { ...local.prefs, ...incoming.prefs };
    const allSubs = [...banks, ...custom];
    const remote = migrateProgressMap(allSubs, incoming.progressMap ?? {});
    const next = { ...(preferLocal ? { ...remote.migrated, ...local.progressMap } : remote.migrated) };
    let pending = preferLocal || remote.changed;
    for (const sub of allSubs) {
      const a = local.progressMap[sub.id];
      const b = remote.migrated[sub.id];
      if (!a) continue;
      if ((a.hardResetAt ?? 0) > (b?.hardResetAt ?? 0)) {
        next[sub.id] = a;
        pending = true;
      } else if (b && (a.hardResetAt ?? 0) < (b.hardResetAt ?? 0)) {
        next[sub.id] = b;
      } else if (a.browse) {
        const browse = mergeSubjectBrowse(sub, a, b);
        next[sub.id] = { ...(next[sub.id] ?? emptyProgress()), browse };
        if (JSON.stringify(browse) !== JSON.stringify(b?.browse)) pending = true;
      }
    }
    const migrated = migrateProgressMap(allSubs, next).migrated;
    // Skip only the exact applied snapshot. Navigation immediately after a sync must still be saved.
    appliedRef.current = pending ? null : { progressMap: migrated, prefs: nextPrefs, customSubjects: custom };
    setProgressMap(migrated);
    setCustomSubjects(custom);
    setPrefs(nextPrefs);
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const forceSync = useCallback(async () => {
    if (userId === null || !mounted.current || hydratedUserIdRef.current !== userId) return;
    clearRetryTimer();
    const round = ++syncRound.current;
    if (!navigator.onLine) {
      setSyncStatus('offline');
      await markDirty(userId);
      return;
    }
    setSyncStatus('syncing');
    const snapshot = stateRef.current;
    try {
      const res = await pushCloudState({
        userId, progressMap: snapshot.progressMap, prefs: snapshot.prefs, customSubjects: snapshot.customSubjects,
      });
      if (!mounted.current || round !== syncRound.current) return;
      if (res.state?.userId != null && res.state.userId !== userId) throw new Error('Account changed');
      const current = stateRef.current;
      if (snapshot.progressMap !== current.progressMap || snapshot.prefs !== current.prefs ||
          snapshot.customSubjects !== current.customSubjects) return;
      if (res.state) applyMergedState(res.state, baseSubjects);
      retryAttemptRef.current = 0;
      setLastSyncedAt(res.updatedAt);
      setSyncStatus('synced');
      await clearDirty(userId);
    } catch {
      if (!mounted.current || round !== syncRound.current) return;
      setSyncStatus(navigator.onLine ? 'error' : 'offline');
      if (navigator.onLine && retryAttemptRef.current < 4) {
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          void forceSync();
        }, getRetryDelayMs(retryAttemptRef.current++));
      }
      await markDirty(userId);
    }
  }, [userId, applyMergedState, clearRetryTimer, baseSubjects]);

  useEffect(() => {
    if (userId === null) return;
    mounted.current = true;
    let cancelled = false;
    setSyncStatus('syncing');
    const initial = stateRef.current;
    const hydrate = async () => {
      const [bank, cloud, dirty] = await Promise.all([
        fetchCloudBank().catch(() => null), pullCloudState().catch(() => null), isDirty(userId),
      ]);
      if (cancelled) return;
      const banks = bank?.hasOverride && bank.subjects?.length ? bank.subjects : rawSubjects as SubjectBank[];
      setBaseSubjects(banks);
      const local = stateRef.current;
      const changed = local.progressMap !== initial.progressMap || local.prefs !== initial.prefs ||
        local.customSubjects !== initial.customSubjects;
      if (cloud && (cloud.userId == null || cloud.userId === userId)) {
        applyMergedState(cloud, banks, dirty || changed);
        setLastSyncedAt(cloud.updatedAt || null);
        setSyncStatus('synced');
      } else {
        const migrated = migrateProgressMap([...banks, ...local.customSubjects], local.progressMap);
        if (!dirty && !changed) appliedRef.current = { ...local, progressMap: migrated.migrated };
        setProgressMap(migrated.migrated);
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
      }
      hydratedUserIdRef.current = userId;
      setHydratedVersion(v => v + 1);
    };
    void hydrate();
    return () => {
      cancelled = true;
      mounted.current = false;
      syncRound.current++;
      clearRetryTimer();
    };
  }, [userId, applyMergedState, clearRetryTimer]);

  useEffect(() => {
    if (userId === null) return;
    const refresh = async () => {
      if (document.hidden || !navigator.onLine || hydratedUserIdRef.current !== userId) return;
      retryAttemptRef.current = 0;
      if (await isDirty(userId)) return forceSync();
      if (!mounted.current) return;
      const round = syncRound.current;
      const snapshot = stateRef.current;
      try {
        const cloud = await pullCloudState();
        if (!mounted.current || syncRound.current !== round ||
            snapshot.progressMap !== stateRef.current.progressMap || snapshot.prefs !== stateRef.current.prefs ||
            snapshot.customSubjects !== stateRef.current.customSubjects) return;
        if (cloud.userId != null && cloud.userId !== userId) throw new Error('Account changed');
        applyMergedState(cloud, baseSubjects);
        setLastSyncedAt(cloud.updatedAt || null);
        setSyncStatus('synced');
      } catch {
        if (mounted.current) setSyncStatus('error');
      }
    };
    const offline = () => {
      clearRetryTimer();
      setSyncStatus('offline');
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', offline);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', offline);
    };
  }, [userId, forceSync, clearRetryTimer, applyMergedState, baseSubjects]);

  useEffect(() => {
    if (userId === null || !hydratedVersion || hydratedUserIdRef.current !== userId) return;
    const applied = appliedRef.current;
    if (applied?.progressMap === progressMap && applied.prefs === prefs && applied.customSubjects === customSubjects) return;
    void markDirty(userId);
    pushTimerRef.current = window.setTimeout(() => {
      pushTimerRef.current = null;
      void forceSync();
    }, 600);
    return () => {
      if (pushTimerRef.current !== null) window.clearTimeout(pushTimerRef.current);
    };
  }, [progressMap, prefs, customSubjects, userId, forceSync, hydratedVersion]);

  const getProgress = useCallback(
    (subjectId: string): SubjectProgress => progressMap[subjectId] ?? emptyProgress(),
    [progressMap]
  );

  const recordAnswer = useCallback(
    (
      subjectId: string,
      uid: string,
      status: AnswerStatus,
      userAnswer: string,
      explicitRating?: Grade,
      options?: { updateSequenceCursor?: boolean; fromWrongBook?: boolean; isCram?: boolean },
      meta?: AnswerMeta
    ) => {
      setProgressMap((prev) => {
        const cur = prev[subjectId] ?? emptyProgress();
        const oldRec: AnswerRecord | undefined = cur.answers[uid];
        pushUndo(subjectId, uid, oldRec, '作答记录');

        const sub = stateRef.current.subjects.find((s) => s.id === subjectId);
        const q = sub?.questions.find((item) => item.uid === uid);
        const rating = explicitRating ?? statusToDefaultRating(status);
        const now = Date.now();
        const isCram = Boolean(options?.isCram);
        const prevIntervalDays = oldRec?.fsrs?.scheduled_days;

        const nextFsrs = isCram
          ? oldRec?.fsrs
          : scheduleFsrs(oldRec?.fsrs, rating, new Date(now), subjectId, {
              uid,
              enableLoadBalance: Boolean(stateRef.current.prefs.enableLoadBalance),
              dueCountsByDay: stateRef.current.prefs.enableLoadBalance
                ? computeDueCountsByDay(cur, now)
                : undefined,
            });

        const leechThreshold = stateRef.current.prefs.leechThreshold ?? 4;
        const nextLapses = nextFsrs?.lapses ?? 0;
        const triggeredLeech =
          !isCram && (status === 'wrong' || rating === Rating.Again) && isLeechTriggered(nextLapses, leechThreshold);
        const isLeech = triggeredLeech ? true : oldRec?.isLeech;

        const threshold = stateRef.current.prefs.wrongRemoveThreshold ?? 1;
        const wasInWrong = isQuestionInWrongBook(oldRec);

        let inWrongBook = false;
        let wrongCorrectStreak = 0;

        if (status === 'wrong' || status === 'fuzzy') {
          inWrongBook = true;
          wrongCorrectStreak = 0;
        } else if (options?.fromWrongBook || wasInWrong) {
          const nextStreak = (oldRec?.wrongCorrectStreak ?? 0) + 1;
          if (nextStreak >= threshold) {
            inWrongBook = false;
            wrongCorrectStreak = 0;
          } else {
            inWrongBook = true;
            wrongCorrectStreak = nextStreak;
          }
        }

        const nextTombstones = cur.tombstones ? { ...cur.tombstones } : undefined;
        if (nextTombstones && uid in nextTombstones) {
          delete nextTombstones[uid];
        }

        const nextAnswers: Record<string, AnswerRecord> = {
          ...cur.answers,
          [uid]: {
            status,
            userAnswer,
            attempts: (oldRec?.attempts ?? 0) + 1,
            updatedAt: now,
            fsrs: nextFsrs,
            stemSnapshot: oldRec?.stemSnapshot || (q ? normalizeStem(q.question).slice(0, 80) : undefined),
            inWrongBook,
            wrongCorrectStreak,
            confidence: meta?.confidence ?? oldRec?.confidence,
            errorTag: meta?.errorTag ?? oldRec?.errorTag,
            durationMs: meta?.durationMs !== undefined ? capDurationMs(meta.durationMs) : oldRec?.durationMs,
            suspended: oldRec?.suspended,
            buriedDay: oldRec?.buriedDay,
            isLeech,
            cramCount: isCram ? (oldRec?.cramCount ?? 0) + 1 : oldRec?.cramCount,
          },
        };

        const revEntry = makeRevlogEntry(subjectId, uid, rating, status, meta?.durationMs ?? 0, now, {
          isCram,
          prevIntervalDays,
          nextIntervalDays: isCram ? prevIntervalDays : nextFsrs?.scheduled_days,
        });

        return {
          ...prev,
          [subjectId]: {
            ...cur,
            answers: nextAnswers,
            tombstones: nextTombstones,
            revlog: appendRevlog(cur.revlog, revEntry),
            lastUid: uid,
            lastUidUpdatedAt: now,
            sequenceUid: options?.updateSequenceCursor ? uid : cur.sequenceUid,
            sequenceUpdatedAt: options?.updateSequenceCursor ? now : cur.sequenceUpdatedAt,
          },
        };
      });
    },
    [pushUndo]
  );

  const patchAnswerMeta = useCallback((subjectId: string, uid: string, patch: AnswerMeta) => {
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      const oldRec = cur.answers[uid];
      if (!oldRec) return prev;
      const now = Date.now();
      const isGuessOnCorrect = patch.confidence === 'guess' && oldRec.status === 'correct';
      const nextFsrs = isGuessOnCorrect
        ? scheduleFsrs(oldRec.fsrs, Rating.Hard, new Date(now), subjectId, {
            uid,
            enableLoadBalance: Boolean(stateRef.current.prefs.enableLoadBalance),
            dueCountsByDay: stateRef.current.prefs.enableLoadBalance
              ? computeDueCountsByDay(cur, now)
              : undefined,
          })
        : oldRec.fsrs;

      return {
        ...prev,
        [subjectId]: {
          ...cur,
          answers: {
            ...cur.answers,
            [uid]: {
              ...oldRec,
              confidence: patch.confidence !== undefined ? patch.confidence : oldRec.confidence,
              errorTag: patch.errorTag !== undefined ? patch.errorTag : oldRec.errorTag,
              durationMs: patch.durationMs !== undefined ? capDurationMs(patch.durationMs) : oldRec.durationMs,
              fsrs: nextFsrs,
              inWrongBook: isGuessOnCorrect ? true : oldRec.inWrongBook,
              wrongCorrectStreak: isGuessOnCorrect ? 0 : oldRec.wrongCorrectStreak,
              updatedAt: now,
            },
          },
        },
      };
    });
  }, []);

  const rateFsrs = useCallback((subjectId: string, uid: string, rating: Grade) => {
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      const oldRec = cur.answers[uid];
      if (!oldRec) return prev;
      const now = Date.now();
      const prevIntervalDays = oldRec.fsrs?.scheduled_days;
      const nextFsrs = scheduleFsrs(oldRec.fsrs, rating, new Date(now), subjectId, {
        uid,
        enableLoadBalance: Boolean(stateRef.current.prefs.enableLoadBalance),
        dueCountsByDay: stateRef.current.prefs.enableLoadBalance
          ? computeDueCountsByDay(cur, now)
          : undefined,
      });
      const nextStatus: AnswerStatus = rating === 1 ? 'wrong' : rating === 2 ? 'fuzzy' : 'correct';
      const inWrongBook = rating === 1 || rating === 2 ? true : false;
      const leechThreshold = stateRef.current.prefs.leechThreshold ?? 4;
      const triggeredLeech = rating === Rating.Again && isLeechTriggered(nextFsrs.lapses, leechThreshold);
      const revEntry = makeRevlogEntry(subjectId, uid, rating, nextStatus, 0, now, {
        prevIntervalDays,
        nextIntervalDays: nextFsrs.scheduled_days,
      });
      return {
        ...prev,
        [subjectId]: {
          ...cur,
          answers: {
            ...cur.answers,
            [uid]: {
              ...oldRec,
              status: nextStatus,
              inWrongBook,
              wrongCorrectStreak: 0,
              isLeech: triggeredLeech ? true : oldRec.isLeech,
              updatedAt: now,
              fsrs: nextFsrs,
            },
          },
          revlog: appendRevlog(cur.revlog, revEntry),
        },
      };
    });
  }, []);

  const recordBrowse = useCallback((subject: SubjectBank, section: string, confirmed: string[]) => {
    setProgressMap(previous => {
      const current = previous[subject.id] ?? emptyProgress();
      const browse = confirmBrowse(subject, current.browse, section, confirmed);
      if (JSON.stringify(browse) === JSON.stringify(current.browse)) return previous;
      return { ...previous, [subject.id]: { ...current, browse } };
    });
  }, []);

  const setSequenceCursor = useCallback((subjectId: string, uid: string) => {
    const now = Date.now();
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      return {
        ...prev,
        [subjectId]: {
          ...cur,
          sequenceUid: uid,
          sequenceUpdatedAt: now,
          lastUid: uid,
          lastUidUpdatedAt: now,
        },
      };
    });
  }, []);

  const removeFromWrongBook = useCallback(
    (subjectId: string, uid: string) => {
      setProgressMap((prev) => {
        const cur = prev[subjectId] ?? emptyProgress();
        const oldRec = cur.answers[uid];
        if (!oldRec) return prev;
        pushUndo(subjectId, uid, oldRec, '移出错题本');
        return {
          ...prev,
          [subjectId]: {
            ...cur,
            answers: {
              ...cur.answers,
              [uid]: {
                ...oldRec,
                status: 'correct',
                inWrongBook: false,
                wrongCorrectStreak: 0,
                updatedAt: Date.now(),
              },
            },
          },
        };
      });
    },
    [pushUndo]
  );

  const suspendQuestion = useCallback(
    (subjectId: string, uid: string, suspended: boolean) => {
      setProgressMap((prev) => {
        const cur = prev[subjectId] ?? emptyProgress();
        const oldRec = cur.answers[uid];
        pushUndo(subjectId, uid, oldRec, suspended ? '挂起题目' : '取消挂起');
        const base: AnswerRecord = oldRec ?? {
          status: 'fuzzy',
          userAnswer: '',
          attempts: 0,
          updatedAt: Date.now(),
        };
        return {
          ...prev,
          [subjectId]: {
            ...cur,
            answers: {
              ...cur.answers,
              [uid]: {
                ...base,
                suspended,
                updatedAt: Date.now(),
              },
            },
          },
        };
      });
    },
    [pushUndo]
  );

  const buryQuestion = useCallback(
    (subjectId: string, uid: string) => {
      setProgressMap((prev) => {
        const cur = prev[subjectId] ?? emptyProgress();
        const oldRec = cur.answers[uid];
        pushUndo(subjectId, uid, oldRec, '今日搁置');
        const logicalDay = getLogicalDayNumber(new Date(), stateRef.current.prefs.rolloverHour ?? 4);
        const base: AnswerRecord = oldRec ?? {
          status: 'fuzzy',
          userAnswer: '',
          attempts: 0,
          updatedAt: Date.now(),
        };
        return {
          ...prev,
          [subjectId]: {
            ...cur,
            answers: {
              ...cur.answers,
              [uid]: {
                ...base,
                buriedDay: logicalDay,
                updatedAt: Date.now(),
              },
            },
          },
        };
      });
    },
    [pushUndo]
  );

  const undoLastAction = useCallback((): string | null => {
    const stack = undoStackRef.current;
    const item = stack.pop();
    setCanUndo(stack.length > 0);
    if (!item) return null;
    setProgressMap((prev) => {
      const cur = prev[item.subjectId] ?? emptyProgress();
      const nextAnswers = { ...cur.answers };
      if (item.prevRecord) {
        nextAnswers[item.uid] = item.prevRecord;
      } else {
        delete nextAnswers[item.uid];
      }
      return {
        ...prev,
        [item.subjectId]: {
          ...cur,
          answers: nextAnswers,
        },
      };
    });
    return item.label;
  }, []);

  const toggleBookmark = useCallback((subjectId: string, uid: string) => {
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      const exists = cur.bookmarks.includes(uid);
      const nextBookmarks = exists ? cur.bookmarks.filter((b) => b !== uid) : [...cur.bookmarks, uid];
      return {
        ...prev,
        [subjectId]: { ...cur, bookmarks: nextBookmarks, bookmarksUpdatedAt: Date.now() },
      };
    });
  }, []);

  const saveExamRecord = useCallback((record: ExamRecord) => {
    setProgressMap((prev) => {
      const cur = prev[record.subjectId] ?? emptyProgress();
      return {
        ...prev,
        [record.subjectId]: {
          ...cur,
          examHistory: [record, ...cur.examHistory].slice(0, 30),
        },
      };
    });
  }, []);

  const updateExamRecord = useCallback((record: ExamRecord) => {
    setProgressMap((prev) => {
      const cur = prev[record.subjectId] ?? emptyProgress();
      const exists = cur.examHistory.some((r) => r.id === record.id);
      const nextHistory = exists
        ? cur.examHistory.map((r) => (r.id === record.id ? record : r))
        : [record, ...cur.examHistory].slice(0, 30);
      return {
        ...prev,
        [record.subjectId]: {
          ...cur,
          examHistory: nextHistory,
        },
      };
    });
  }, []);

  const saveSmartDeck = useCallback((subjectId: string, deck: SmartDeckFilter) => {
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      const existing = cur.smartDecks ?? [];
      const nextDecks = existing.some((d) => d.id === deck.id)
        ? existing.map((d) => (d.id === deck.id ? deck : d))
        : [...existing, deck];
      return {
        ...prev,
        [subjectId]: {
          ...cur,
          smartDecks: nextDecks,
        },
      };
    });
  }, []);

  const deleteSmartDeck = useCallback((subjectId: string, deckId: string) => {
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      const nextDecks = (cur.smartDecks ?? []).filter((d) => d.id !== deckId);
      return {
        ...prev,
        [subjectId]: {
          ...cur,
          smartDecks: nextDecks,
        },
      };
    });
  }, []);

  // Tier 1: Start a new redo round (archives current stats, keeps bookmarks & exam history)
  const startNewRound = useCallback((subjectId: string) => {
    const now = Date.now();
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      const sub = stateRef.current.subjects.find((s) => s.id === subjectId);
      const curRound = cur.round ?? 1;
      let answered = 0;
      let correct = 0;
      if (sub) {
        for (const q of sub.questions) {
          const rec = cur.answers[q.uid];
          if (!rec) continue;
          answered++;
          if (rec.status === 'correct') correct++;
        }
      }
      const nextHistory: RoundArchive[] =
        answered > 0
          ? [
              {
                round: curRound,
                answered,
                correct,
                accuracy: Math.round((correct / answered) * 100),
                finishedAt: now,
              },
              ...(cur.roundHistory ?? []),
            ].slice(0, 20)
          : cur.roundHistory ?? [];

      return {
        ...prev,
        [subjectId]: {
          ...cur,
          answers: {},
          tombstones: {},
          lastUid: undefined,
          lastUidUpdatedAt: now,
          sequenceUid: undefined,
          sequenceUpdatedAt: now,
          clearedAt: now,
          round: curRound + 1,
          roundHistory: nextHistory,
        },
      };
    });
  }, []);

  // Tier 2: Clear only a single section using per-question tombstones
  const clearSectionAnswers = useCallback((subjectId: string, sectionName: string) => {
    const now = Date.now();
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      const sub = stateRef.current.subjects.find((s) => s.id === subjectId);
      if (!sub) return prev;
      const targetUids = new Set(sub.questions.filter((q) => q.section === sectionName).map((q) => q.uid));
      const nextAnswers = { ...cur.answers };
      const nextTombs = { ...(cur.tombstones ?? {}) };
      for (const uid of targetUids) {
        delete nextAnswers[uid];
        nextTombs[uid] = now;
      }
      const resetSeq = cur.sequenceUid && targetUids.has(cur.sequenceUid);
      return {
        ...prev,
        [subjectId]: {
          ...cur,
          answers: nextAnswers,
          tombstones: nextTombs,
          sequenceUid: resetSeq ? undefined : cur.sequenceUid,
          sequenceUpdatedAt: resetSeq ? now : cur.sequenceUpdatedAt,
        },
      };
    });
  }, []);

  // Tier 3: Clear wrong-book membership while keeping mastered progress
  const clearWrongBook = useCallback((subjectId: string) => {
    const now = Date.now();
    setProgressMap((prev) => {
      const cur = prev[subjectId] ?? emptyProgress();
      const nextAnswers = { ...cur.answers };
      let changed = false;
      for (const [uid, rec] of Object.entries(nextAnswers)) {
        if (isQuestionInWrongBook(rec)) {
          nextAnswers[uid] = {
            ...rec,
            inWrongBook: false,
            wrongCorrectStreak: 0,
            updatedAt: now,
          };
          changed = true;
        }
      }
      if (!changed) return prev;
      return { ...prev, [subjectId]: { ...cur, answers: nextAnswers } };
    });
  }, []);

  // Tier 4: Full hard reset (answers + bookmarks + exams + round)
  const resetSubjectHard = useCallback((subjectId: string) => {
    const now = Date.now();
    setProgressMap((prev) => ({
      ...prev,
      [subjectId]: {
        ...emptyProgress(),
        clearedAt: now,
        hardResetAt: now,
        bookmarksUpdatedAt: now,
        lastUidUpdatedAt: now,
        sequenceUpdatedAt: now,
      },
    }));
  }, []);

  const exportProgress = useCallback(() => {
    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      progressMap,
      prefs,
      customSubjects,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tiku-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [progressMap, prefs, customSubjects]);

  const importProgress = useCallback((jsonText: string): { ok: boolean; msg: string } => {
    try {
      const data = JSON.parse(jsonText);
      const custom = Array.isArray(data.customSubjects) ? data.customSubjects : stateRef.current.customSubjects;
      const allSubs = [...(rawSubjects as SubjectBank[]), ...custom];
      if (Array.isArray(data.customSubjects)) setCustomSubjects(data.customSubjects);
      if (data.progressMap && typeof data.progressMap === 'object') {
        setProgressMap(migrateProgressMap(allSubs, data.progressMap).migrated);
      }
      if (data.prefs && typeof data.prefs === 'object') {
        setPrefs((prev) => ({ ...prev, ...data.prefs }));
      }
      return { ok: true, msg: '进度与设置已成功恢复（已自动兼容旧版题号）' };
    } catch {
      return { ok: false, msg: 'JSON 文件格式无效' };
    }
  }, []);

  const importSubjectBank = useCallback((jsonText: string, fileName: string): { ok: boolean; msg: string; id?: string } => {
    try {
      const raw = JSON.parse(jsonText);
      const id = `custom-${Date.now()}`;
      const name = String(raw.title || fileName.replace(/\.json$/i, '') || '自定义科目');
      const shortName = name.slice(0, 4).toUpperCase();
      const palette = ['#FF5233', '#00B8FF', '#7B2CFF', '#0000FF', '#10B981'];
      const accentColor = palette[customSubjects.length % palette.length];

      const questions: Question[] = [];
      const sections: string[] = [];

      if (Array.isArray(raw.sections)) {
        raw.sections.forEach((sec: { name?: string; questions?: Array<Record<string, unknown>> }, sIdx: number) => {
          const secName = String(sec.name || `第${sIdx + 1}部分`);
          sections.push(secName);
          (sec.questions || []).forEach((q, qIdx) => {
            const ans = String(q.answer ?? '').trim();
            const rawType = String(q.type || secName);
            let kind: Question['kind'] = 'subjective';
            let typeLabel = rawType;
            if (rawType.includes('单选') || rawType.includes('选择')) {
              kind = ans.length > 1 && /^[A-D]+$/i.test(ans) ? 'multiple' : 'single';
              typeLabel = kind === 'multiple' ? '多选题' : '单选题';
            } else if (rawType.includes('判断')) {
              kind = 'judge';
              typeLabel = '判断题';
            } else if (rawType.includes('填空')) {
              kind = 'fill';
              typeLabel = '填空题';
            }
            const qText = String(q.question || '');
            const norm = normalizeStem(qText);
            let h = 5381;
            for (let i = 0; i < norm.length; i++) h = ((h << 5) + h) ^ norm.charCodeAt(i);
            const shortHash = (h >>> 0).toString(16).padStart(8, '0');
            questions.push({
              uid: `${id}-h-${shortHash}-${qIdx}`,
              legacyUid: `${id}-${sIdx}-${q.id ?? qIdx + 1}`,
              id: Number(q.id ?? qIdx + 1),
              section: secName,
              module: q.module ? String(q.module) : undefined,
              kind,
              typeLabel,
              question: qText,
              options: (q.options as Record<string, string>) || undefined,
              answer: ans,
              answerText: q.answer_text ? String(q.answer_text) : undefined,
              explanation: q.explanation ? String(q.explanation) : undefined,
              filled: Boolean(q.filled),
              correctionNote: q.correction_note ? String(q.correction_note) : undefined,
            });
          });
        });
      }

      if (questions.length === 0) {
        return { ok: false, msg: '未识别到有效题目（需要包含 sections[].questions[] 结构）' };
      }

      const bank: SubjectBank = { id, name, shortName, accentColor, sections, questions, isCustom: true };
      setCustomSubjects((prev) => [...prev, bank]);
      return { ok: true, msg: `成功导入「${name}」共 ${questions.length} 题`, id };
    } catch {
      return { ok: false, msg: '题库 JSON 解析失败' };
    }
  }, [customSubjects.length]);

  const removeCustomSubject = useCallback((subjectId: string) => {
    setCustomSubjects((prev) => prev.filter((s) => s.id !== subjectId));
  }, []);

  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    subjects,
    getProgress,
    recordAnswer,
    patchAnswerMeta,
    rateFsrs,
    recordBrowse,
    setSequenceCursor,
    removeFromWrongBook,
    suspendQuestion,
    buryQuestion,
    undoLastAction,
    canUndo,
    toggleBookmark,
    saveExamRecord,
    updateExamRecord,
    saveSmartDeck,
    deleteSmartDeck,
    startNewRound,
    clearSectionAnswers,
    clearWrongBook,
    resetSubjectHard,
    exportProgress,
    importProgress,
    importSubjectBank,
    removeCustomSubject,
    prefs,
    updatePrefs,
    syncStatus,
    lastSyncedAt,
    hydratedVersion,
    forceSync,
  };
}

export function getSubjectStats(subject: SubjectBank, progress: SubjectProgress) {
  const total = subject.questions.length;
  let answered = 0;
  let correct = 0;
  let wrongCount = 0;

  for (const q of subject.questions) {
    const rec = progress.answers[q.uid];
    if (!rec) continue;
    answered++;
    if (rec.status === 'correct') correct++;
    if (isQuestionInWrongBook(rec)) wrongCount++;
  }

  const pct = total > 0 ? Math.round((answered / total) * 100) : 0;
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
  const bookmarkCount = progress.bookmarks.filter((uid) => subject.questions.some((q) => q.uid === uid)).length;
  const dueCount = getDueCount(subject, progress);
  const round = progress.round ?? 1;

  return { total, answered, correct, wrongCount, bookmarkCount, dueCount, pct, accuracy, round };
}
