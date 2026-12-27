import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Toaster, toast } from 'sonner';
import {
  AlertCircle,
  BarChart3,
  Bookmark,
  Brain,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Columns2,
  Database,
  Eye,
  FileText,
  Flame,
  GraduationCap,
  Headphones,
  Highlighter,
  Layers,
  ListOrdered,
  Loader2,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  Network,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  useQuizStore,
  getSubjectStats,
  isQuestionInWrongBook,
  saveExamDraft,
  loadExamDraft,
  clearExamDraft,
} from './hooks/useQuizStore';
import { useFullscreen } from './hooks/useFullscreen';
import type {
  AnswerRecord,
  ExamRecord,
  ExamSnapshotItem,
  Question,
  QuestionKind,
  SmartDeckFilter,
  StudyMode,
  SubjectBank,
  SubjectProgress,
} from './types/quiz';
import { fetchMe, logoutAccount, type AuthUser } from './utils/api';
import { mountFluidBackdrop } from './utils/fluidBackdrop';
import { isCardHiddenFromQueue, isDueForReview } from './utils/fsrsScheduler';
import { soundSynth } from './utils/soundSynth';
import { gradeFill, gradeObjective } from './utils/grading';
import { bindTempUndo } from './utils/shortcutManager';
import { getLogicalDayNumber } from './utils/studyClock';
import { AuthGate } from './components/AuthGate';
import { SubjectSidebar } from './components/SubjectSidebar';
import { QuestionCard } from './components/QuestionCard';
import { DesktopQuestionGrid, MobileQuestionGridDrawer } from './components/QuestionGridDrawer';
import { MobileDock } from './components/MobileDock';
import { DataManagerModal } from './components/DataManagerModal';
import { ExamConfigModal, ExamResultModal } from './components/ExamModal';
import { ExamScheduleModal } from './components/ExamScheduleModal';
import { RedoCenterModal } from './components/RedoCenterModal';
import { SearchModal } from './components/SearchModal';
import { CheatSheetModal } from './components/CheatSheetModal';
import { AudioFlashcardModal } from './components/AudioFlashcardModal';
import { BlitzModal } from './components/BlitzModal';
import { WrongBookSplitView } from './components/WrongBookSplitView';
import { SmartDeckModal } from './components/SmartDeckModal';
import { ConceptGraphModal } from './components/ConceptGraphModal';
import { DotMatrixRing } from './components/DotMatrixRing';

const LazyAnalyticsModal = lazy(() => import('./components/AnalyticsModal'));

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Isolated sequence-mode cursor resolver:
 * Uses sequenceUid/sequenceUpdatedAt exclusively so wrong/random/review/exam never pollute it.
 */
function resolveSequenceIndex(
  subject: SubjectBank,
  progress: SubjectProgress,
  list: Question[] = subject.questions
): number {
  if (list.length === 0) return 0;

  if (progress.sequenceUid) {
    const seqIdx = list.findIndex((q) => q.uid === progress.sequenceUid);
    if (seqIdx >= 0) {
      const rec = progress.answers[list[seqIdx].uid];
      if (rec?.status === 'correct' && seqIdx + 1 < list.length && rec.updatedAt >= (progress.sequenceUpdatedAt ?? 0) - 500) {
        return seqIdx + 1;
      }
      return seqIdx;
    }
  }

  let latestAnswerTs = 0;
  let latestAnswerUid = '';
  for (const q of list) {
    const rec = progress.answers[q.uid];
    if (rec && rec.updatedAt > latestAnswerTs) {
      latestAnswerTs = rec.updatedAt;
      latestAnswerUid = q.uid;
    }
  }
  if (latestAnswerUid) {
    const idx = list.findIndex((q) => q.uid === latestAnswerUid);
    if (idx >= 0) {
      const status = progress.answers[latestAnswerUid]?.status;
      if (status === 'correct' && idx + 1 < list.length) return idx + 1;
      return idx;
    }
  }
  return 0;
}

function isSessionModeKind(m: StudyMode): boolean {
  return m === 'wrong' || m === 'review' || m === 'random' || m === 'bookmark';
}

const MOBILE_MODES: Array<{ id: StudyMode; label: string; icon: typeof ListOrdered }> = [
  { id: 'sequence', label: '顺序', icon: ListOrdered },
  { id: 'review', label: '复习', icon: Brain },
  { id: 'random', label: '随机', icon: Shuffle },
  { id: 'wrong', label: '错题', icon: AlertCircle },
  { id: 'bookmark', label: '收藏', icon: Bookmark },
  { id: 'browse', label: '背题', icon: Eye },
  { id: 'exam', label: '模考', icon: GraduationCap },
];

export default function App() {
  const [authState, setAuthState] = useState<'checking' | 'unauthenticated' | 'authenticated'>('checking');
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((u) => {
        if (!active) return;
        if (u) {
          setUser(u);
          setAuthState('authenticated');
        } else {
          setUser(null);
          setAuthState('unauthenticated');
        }
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
        setAuthState('unauthenticated');
      });
    return () => {
      active = false;
    };
  }, []);

  const store = useQuizStore(user);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef<'iridescent' | 'dark'>(store.prefs.theme);
  themeRef.current = store.prefs.theme;

  const [activeSubjectId, setActiveSubjectId] = useState<string>(() => {
    if (store.prefs.lastSubjectId && store.subjects.some((s) => s.id === store.prefs.lastSubjectId)) {
      return store.prefs.lastSubjectId;
    }
    let bestTs = 0;
    let bestId = store.subjects[0].id;
    for (const s of store.subjects) {
      const prog = store.getProgress(s.id);
      for (const rec of Object.values(prog.answers)) {
        if (rec.updatedAt > bestTs) {
          bestTs = rec.updatedAt;
          bestId = s.id;
        }
      }
    }
    return bestId;
  });

  const [mode, setMode] = useState<StudyMode>('sequence');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [onlyUnanswered, setOnlyUnanswered] = useState(false);
  const [browseOverlay, setBrowseOverlay] = useState(false);
  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    const sub =
      (store.prefs.lastSubjectId && store.subjects.find((s) => s.id === store.prefs.lastSubjectId)) ||
      store.subjects[0];
    return sub ? resolveSequenceIndex(sub, store.getProgress(sub.id)) : 0;
  });
  const [slideDir, setSlideDir] = useState<1 | -1>(1);

  // Frozen session snapshot for wrong / review / random / bookmark
  const [sessionQueue, setSessionQueue] = useState<Question[]>([]);
  const [sessionAnswers, setSessionAnswers] = useState<Record<string, AnswerRecord>>({});

  const [gridDrawerOpen, setGridDrawerOpen] = useState(false);
  const [dataModalOpen, setDataModalOpen] = useState(false);
  const [redoModalOpen, setRedoModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [blitzOpen, setBlitzOpen] = useState(false);
  const [smartDeckOpen, setSmartDeckOpen] = useState(false);
  const [conceptGraphOpen, setConceptGraphOpen] = useState(false);
  const [wrongSplitView, setWrongSplitView] = useState(false);
  const [activeSmartDeck, setActiveSmartDeck] = useState<SmartDeckFilter | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSubmenu, setSettingsSubmenu] = useState<'root' | 'tools' | 'prefs' | 'data'>('root');
  useEffect(() => {
    if (!settingsOpen) setSettingsSubmenu('root');
  }, [settingsOpen]);
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const autoNextTimerRef = useRef<number | null>(null);
  const undoCleanupRef = useRef<(() => void) | null>(null);
  const resumedForVersionRef = useRef<number>(0);

  // Exam state
  const [examConfigOpen, setExamConfigOpen] = useState(false);
  const [examWeighted, setExamWeighted] = useState(false);
  const [examCount, setExamCount] = useState(30);
  const [examMinutes, setExamMinutes] = useState(45);
  const [examQuestions, setExamQuestions] = useState<Question[]>([]);
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({});
  const [examSubjectiveScores, setExamSubjectiveScores] = useState<Record<string, number>>({});
  const [examReviewFilter, setExamReviewFilter] = useState<'all' | 'wrong'>('all');
  const [examTimeLeft, setExamTimeLeft] = useState(0);
  const [examStartedAt, setExamStartedAt] = useState<number>(0);
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [examResult, setExamResult] = useState<ExamRecord | null>(null);
  const [examResultOpen, setExamResultOpen] = useState(false);
  const [editingExamRecord, setEditingExamRecord] = useState<ExamRecord | null>(null);

  const showUndoToast = useCallback(
    (label: string) => {
      undoCleanupRef.current?.();
      const doUndo = () => {
        const msg = store.undoLastAction();
        if (msg) toast.success(`已撤销：${msg}`);
      };
      undoCleanupRef.current = bindTempUndo(doUndo, 5000);
      toast(label, {
        duration: 5000,
        action: {
          label: '撤销',
          onClick: () => {
            undoCleanupRef.current?.();
            undoCleanupRef.current = null;
            doUndo();
          },
        },
      });
    },
    [store]
  );

  useEffect(() => () => undoCleanupRef.current?.(), []);

  const clearAutoNextTimer = () => {
    if (autoNextTimerRef.current !== null) {
      window.clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
  };

  useEffect(() => () => clearAutoNextTimer(), []);

  useEffect(() => {
    if (!canvasRef.current) return;
    return mountFluidBackdrop(canvasRef.current, () => themeRef.current);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (authState === 'authenticated') setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authState]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsOpen]);

  const activeSubject = useMemo(
    () => store.subjects.find((s) => s.id === activeSubjectId) ?? store.subjects[0],
    [store.subjects, activeSubjectId]
  );

  const activeProgress = store.getProgress(activeSubject.id);
  const activeStats = useMemo(() => getSubjectStats(activeSubject, activeProgress), [activeSubject, activeProgress]);

  const buildSessionQueue = useCallback(
    (targetMode: StudyMode, sub: SubjectBank, prog: SubjectProgress, sec: string): Question[] => {
      const logicalDay = getLogicalDayNumber(new Date(), store.prefs.rolloverHour ?? 4);
      let pool = sec === 'all' ? sub.questions : sub.questions.filter((q) => q.section === sec);
      if (targetMode === 'wrong') {
        return pool.filter((q) => isQuestionInWrongBook(prog.answers[q.uid]));
      }
      if (targetMode === 'bookmark') {
        return pool.filter((q) => prog.bookmarks.includes(q.uid));
      }
      if (targetMode === 'review') {
        const nowMs = Date.now();
        return pool
          .filter(
            (q) =>
              isDueForReview(prog.answers[q.uid], nowMs) &&
              !isCardHiddenFromQueue(prog.answers[q.uid], logicalDay)
          )
          .sort((a, b) => {
            const da = new Date(prog.answers[a.uid]?.fsrs?.due ?? 0).getTime();
            const db = new Date(prog.answers[b.uid]?.fsrs?.due ?? 0).getTime();
            return da - db;
          });
      }
      if (targetMode === 'random') {
        const visible = pool.filter((q) => !isCardHiddenFromQueue(prog.answers[q.uid], logicalDay));
        // Priority shuffle: unanswered & wrong-book first, then mastered
        const priority = shuffle(visible.filter((q) => !prog.answers[q.uid] || isQuestionInWrongBook(prog.answers[q.uid])));
        const rest = shuffle(visible.filter((q) => prog.answers[q.uid] && !isQuestionInWrongBook(prog.answers[q.uid])));
        return [...priority, ...rest];
      }
      return pool;
    },
    [store.prefs.rolloverHour]
  );

  // Resume isolated sequence progress once after cloud hydration
  useEffect(() => {
    if (authState !== 'authenticated' || store.hydratedVersion === 0) return;
    if (resumedForVersionRef.current === store.hydratedVersion) return;
    resumedForVersionRef.current = store.hydratedVersion;

    let targetSub = store.prefs.lastSubjectId
      ? store.subjects.find((s) => s.id === store.prefs.lastSubjectId)
      : undefined;

    if (!targetSub) {
      let bestTs = 0;
      for (const s of store.subjects) {
        const prog = store.getProgress(s.id);
        for (const rec of Object.values(prog.answers)) {
          if (rec.updatedAt > bestTs) {
            bestTs = rec.updatedAt;
            targetSub = s;
          }
        }
      }
    }
    targetSub = targetSub ?? store.subjects[0];
    if (!targetSub) return;

    setActiveSubjectId(targetSub.id);
    setSectionFilter('all');
    setOnlyUnanswered(false);
    setBrowseOverlay(false);
    setMode('sequence');
    setCurrentIndex(resolveSequenceIndex(targetSub, store.getProgress(targetSub.id)));
  }, [authState, store.hydratedVersion, store.prefs.lastSubjectId, store.subjects, store.getProgress]);

  const activeList = useMemo<Question[]>(() => {
    if (mode === 'exam') {
      if (examSubmitted && examReviewFilter === 'wrong' && examResult) {
        const wrongSet = new Set(examResult.wrongUids);
        return examQuestions.filter((q) => wrongSet.has(q.uid));
      }
      return examQuestions;
    }
    if (isSessionModeKind(mode)) {
      return sessionQueue;
    }
    let list = sectionFilter === 'all'
      ? activeSubject.questions
      : activeSubject.questions.filter((q) => q.section === sectionFilter);
    if (mode === 'sequence' && onlyUnanswered) {
      list = list.filter((q) => !activeProgress.answers[q.uid]);
    }
    return list;
  }, [
    mode,
    examQuestions,
    examSubmitted,
    examReviewFilter,
    examResult,
    sessionQueue,
    sectionFilter,
    activeSubject.questions,
    onlyUnanswered,
    activeProgress.answers,
  ]);

  useEffect(() => {
    if (currentIndex >= activeList.length) {
      setCurrentIndex(Math.max(0, activeList.length - 1));
    }
  }, [activeList.length, currentIndex]);

  const enterMode = (nextMode: StudyMode, sub = activeSubject, sec = sectionFilter) => {
    clearAutoNextTimer();
    setBrowseOverlay(false);
    if (nextMode === 'exam') {
      setExamConfigOpen(true);
      return;
    }
    const prog = store.getProgress(sub.id);
    setMode(nextMode);
    if (isSessionModeKind(nextMode)) {
      const queue = buildSessionQueue(nextMode, sub, prog, sec);
      setSessionQueue(queue);
      setSessionAnswers({});
      setCurrentIndex(0);
    } else if (nextMode === 'sequence' || nextMode === 'browse') {
      const list = sec === 'all' ? sub.questions : sub.questions.filter((q) => q.section === sec);
      setCurrentIndex(resolveSequenceIndex(sub, prog, list));
    } else {
      setCurrentIndex(0);
    }
  };

  const handleSelectSubject = (id: string) => {
    clearAutoNextTimer();
    soundSynth.click();
    const sub = store.subjects.find((s) => s.id === id);
    if (!sub) return;
    setActiveSubjectId(id);
    store.updatePrefs({ lastSubjectId: id });
    setSectionFilter('all');
    setOnlyUnanswered(false);
    setBrowseOverlay(false);
    setExamSubmitted(false);
    setMode('sequence');
    setCurrentIndex(resolveSequenceIndex(sub, store.getProgress(id)));
  };

  const handleSelectMode = (nextMode: StudyMode) => {
    soundSynth.click();
    enterMode(nextMode);
  };

  const handleSelectSection = (sec: string) => {
    clearAutoNextTimer();
    setSectionFilter(sec);
    if (isSessionModeKind(mode)) {
      const q = buildSessionQueue(mode, activeSubject, activeProgress, sec);
      setSessionQueue(q);
      setSessionAnswers({});
      setCurrentIndex(0);
    } else {
      const list = sec === 'all'
        ? activeSubject.questions
        : activeSubject.questions.filter((q) => q.section === sec);
      setCurrentIndex(
        mode === 'sequence' && !onlyUnanswered
          ? resolveSequenceIndex(activeSubject, activeProgress, list)
          : 0
      );
    }
  };

  const handleSearchSelect = (subjectId: string, uid: string) => {
    clearAutoNextTimer();
    const sub = store.subjects.find((s) => s.id === subjectId);
    if (!sub) return;
    const idx = sub.questions.findIndex((q) => q.uid === uid);
    setActiveSubjectId(subjectId);
    store.updatePrefs({ lastSubjectId: subjectId });
    setMode('sequence');
    setSectionFilter('all');
    setOnlyUnanswered(false);
    setBrowseOverlay(false);
    setCurrentIndex(idx >= 0 ? idx : 0);
    store.setSequenceCursor(subjectId, uid);
  };

  const getQuestionWeight = (kind: QuestionKind, weighted: boolean): number => {
    if (!weighted) return 1;
    if (kind === 'single') return 2;
    if (kind === 'judge') return 1;
    if (kind === 'fill') return 2;
    if (kind === 'multiple') return 3;
    return 10;
  };

  // Persist in-progress exam draft automatically
  useEffect(() => {
    if (mode !== 'exam' || examSubmitted || editingExamRecord || examQuestions.length === 0) return;
    saveExamDraft(activeSubject.id, {
      subjectId: activeSubject.id,
      questionUids: examQuestions.map((q) => q.uid),
      answers: examAnswers,
      subjectiveScores: examSubjectiveScores,
      weighted: examWeighted,
      currentIndex,
      remainingSec: examTimeLeft,
      startedAt: examStartedAt,
      updatedAt: Date.now(),
    });
  }, [
    mode,
    examSubmitted,
    editingExamRecord,
    activeSubject.id,
    examQuestions,
    examAnswers,
    examSubjectiveScores,
    examWeighted,
    currentIndex,
    examTimeLeft,
    examStartedAt,
  ]);

  const resumeExamDraft = () => {
    const draft = loadExamDraft(activeSubject.id);
    if (!draft) return;
    const byUid = new Map(activeSubject.questions.map((q) => [q.uid, q]));
    const restored = draft.questionUids.map((u) => byUid.get(u)).filter((q): q is Question => Boolean(q));
    if (restored.length === 0) {
      clearExamDraft(activeSubject.id);
      return;
    }
    setEditingExamRecord(null);
    setExamWeighted(Boolean(draft.weighted));
    setExamQuestions(restored);
    setExamAnswers(draft.answers);
    setExamSubjectiveScores(draft.subjectiveScores ?? {});
    setExamReviewFilter('all');
    setExamSubmitted(false);
    setExamResult(null);
    setExamTimeLeft(Math.max(30, draft.remainingSec));
    setExamStartedAt(draft.startedAt);
    setMode('exam');
    setCurrentIndex(Math.min(draft.currentIndex ?? 0, restored.length - 1));
    setExamConfigOpen(false);
    toast.success('已恢复未交卷草稿');
  };

  const openExamRecordReview = (rec: ExamRecord) => {
    const byUid = new Map(activeSubject.questions.map((q) => [q.uid, q]));
    const restored: Question[] = [];
    const answersMap: Record<string, string> = {};
    const subScoresMap: Record<string, number> = {};
    if (rec.snapshot && rec.snapshot.length > 0) {
      for (const item of rec.snapshot) {
        const orig = byUid.get(item.uid);
        restored.push(
          orig ?? {
            uid: item.uid,
            id: item.id,
            section: item.typeLabel,
            kind: item.kind,
            typeLabel: item.typeLabel,
            question: item.question,
            options: item.options,
            answer: item.answer,
            answerText: item.answerText,
          }
        );
        answersMap[item.uid] = item.userAnswer;
        if (item.kind === 'subjective') subScoresMap[item.uid] = item.score;
      }
    }
    if (restored.length === 0) return;
    setEditingExamRecord(rec);
    setExamWeighted(Boolean(rec.weighted));
    setExamQuestions(restored);
    setExamAnswers(answersMap);
    setExamSubjectiveScores(subScoresMap);
    setExamReviewFilter('all');
    setExamSubmitted(rec.status !== 'pending_review');
    setExamResult(rec);
    setExamResultOpen(false);
    setExamConfigOpen(false);
    setMode('exam');
    setCurrentIndex(0);
  };

  const startExam = () => {
    clearAutoNextTimer();
    clearExamDraft(activeSubject.id);
    setEditingExamRecord(null);
    let picked: Question[];
    if (examWeighted) {
      const singles = shuffle(activeSubject.questions.filter((q) => q.kind === 'single')).slice(0, 15);
      const judges = shuffle(activeSubject.questions.filter((q) => q.kind === 'judge')).slice(0, 10);
      const fills = shuffle(activeSubject.questions.filter((q) => q.kind === 'fill')).slice(0, 5);
      const subs = shuffle(activeSubject.questions.filter((q) => q.kind === 'subjective')).slice(0, 3);
      picked = [...singles, ...judges, ...fills, ...subs];
      if (picked.length === 0) {
        picked = shuffle(activeSubject.questions).slice(0, Math.min(examCount, activeSubject.questions.length));
      }
    } else {
      const pool = activeSubject.questions.filter((q) => q.kind !== 'subjective');
      picked = shuffle(pool).slice(0, Math.min(examCount, pool.length));
    }
    setExamQuestions(picked);
    setExamAnswers({});
    setExamSubjectiveScores({});
    setExamReviewFilter('all');
    setExamSubmitted(false);
    setExamResult(null);
    setExamTimeLeft(examMinutes * 60);
    setExamStartedAt(Date.now());
    setMode('exam');
    setCurrentIndex(0);
    setExamConfigOpen(false);
  };

  const submitExam = () => {
    if (examSubmitted || examQuestions.length === 0) return;
    let correct = 0;
    let systemEarned = 0;
    let earnedScore = 0;
    let maxTotalScore = 0;
    let hasPendingSubjective = false;
    const wrongUids: string[] = [];
    const snapshot: ExamSnapshotItem[] = [];
    const byKind: Partial<Record<QuestionKind, { total: number; correct: number; score: number; maxScore: number }>> = {};

    for (const q of examQuestions) {
      const weight = getQuestionWeight(q.kind, examWeighted);
      maxTotalScore += weight;
      if (!byKind[q.kind]) {
        byKind[q.kind] = { total: 0, correct: 0, score: 0, maxScore: 0 };
      }
      const bucket = byKind[q.kind]!;
      bucket.total++;
      bucket.maxScore += weight;

      const ua = examAnswers[q.uid] ?? '';
      let qScore = 0;
      let ok = false;
      let snapStatus: ExamSnapshotItem['status'] = 'wrong';
      if (q.kind === 'subjective') {
        const gradedVal = examSubjectiveScores[q.uid];
        if (gradedVal === undefined) {
          hasPendingSubjective = true;
          qScore = 0;
          snapStatus = 'pending_review';
        } else {
          qScore = Math.max(0, Math.min(weight, gradedVal));
          ok = qScore >= weight * 0.6;
          snapStatus = ok ? 'correct' : qScore > 0 ? 'partial' : 'wrong';
        }
      } else {
        ok = q.kind === 'fill' ? gradeFill(q, ua) : gradeObjective(q, ua);
        qScore = ok ? weight : 0;
        systemEarned += qScore;
        snapStatus = ok ? 'correct' : 'wrong';
      }
      earnedScore += qScore;
      bucket.score += qScore;

      snapshot.push({
        uid: q.uid,
        id: q.id,
        kind: q.kind,
        typeLabel: q.typeLabel,
        question: q.question,
        options: q.options,
        answer: q.answer,
        answerText: q.answerText,
        userAnswer: q.kind === 'subjective' ? `自评 ${qScore}/${weight}` : ua,
        score: qScore,
        maxScore: weight,
        status: snapStatus,
      });

      if (ok) {
        correct++;
        bucket.correct++;
        if (!editingExamRecord) {
          store.recordAnswer(activeSubject.id, q.uid, 'correct', q.kind === 'subjective' ? `自评 ${qScore}/${weight}` : ua, undefined, { updateSequenceCursor: false });
        }
      } else {
        wrongUids.push(q.uid);
        if (!editingExamRecord) {
          store.recordAnswer(activeSubject.id, q.uid, 'wrong', q.kind === 'subjective' ? `自评 ${qScore}/${weight}` : (ua || '未作答'), undefined, { updateSequenceCursor: false });
        }
      }
    }
    const durationSec = editingExamRecord
      ? editingExamRecord.durationSec
      : Math.max(1, Math.round((Date.now() - examStartedAt) / 1000));
    const systemScore = maxTotalScore > 0 ? Math.round((systemEarned / maxTotalScore) * 100) : 0;
    const userScore = maxTotalScore > 0 ? Math.round((earnedScore / maxTotalScore) * 100) : 0;
    const rec: ExamRecord = {
      id: editingExamRecord?.id ?? `exam-${Date.now()}`,
      subjectId: activeSubject.id,
      total: examQuestions.length,
      correct,
      wrong: examQuestions.length - correct,
      score: userScore,
      systemScore,
      userScore,
      maxScore: maxTotalScore,
      status: hasPendingSubjective ? 'pending_review' : 'complete',
      snapshot,
      durationSec,
      finishedAt: editingExamRecord?.finishedAt ?? Date.now(),
      wrongUids,
      byKind,
      weighted: examWeighted,
    };
    if (editingExamRecord) {
      store.updateExamRecord(rec);
    } else {
      store.saveExamRecord(rec);
      clearExamDraft(activeSubject.id);
    }
    setEditingExamRecord(null);
    setExamSubmitted(true);
    setExamResult(rec);
    setExamResultOpen(true);
    soundSynth.correct();
  };

  useEffect(() => {
    if (mode !== 'exam' || examSubmitted || examTimeLeft <= 0) return;
    const timer = window.setInterval(() => {
      setExamTimeLeft((t) => {
        if (t <= 1) {
          window.clearInterval(timer);
          submitExam();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, examSubmitted, examTimeLeft > 0]);

  const toggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    soundSynth.click();
    const next = store.prefs.theme === 'dark' ? 'iridescent' : 'dark';
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      store.updatePrefs({ theme: next });
      return;
    }
    const x = e.clientX;
    const y = e.clientY;
    const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = doc.startViewTransition(() => {
      store.updatePrefs({ theme: next });
    });
    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
      );
    });
  };

  // Atomic 4-tier redo/clear handlers
  const handleStartNewRound = () => {
    clearAutoNextTimer();
    const nextRound = activeStats.round + 1;
    store.startNewRound(activeSubject.id);
    setSessionQueue([]);
    setSessionAnswers({});
    setOnlyUnanswered(false);
    setBrowseOverlay(false);
    setMode('sequence');
    setCurrentIndex(0);
    toast.success(`已开启「${activeSubject.name}」第 ${nextRound} 轮重刷（收藏与历史模考已保留）`);
    soundSynth.swipe();
  };

  const handleClearSection = (sectionName: string) => {
    clearAutoNextTimer();
    store.clearSectionAnswers(activeSubject.id, sectionName);
    setSessionAnswers({});
    if (isSessionModeKind(mode)) {
      const nextQueue = sessionQueue.filter((q) => q.section !== sectionName);
      setSessionQueue(nextQueue);
    }
    setCurrentIndex(0);
    toast.success(`已清空「${sectionName.replace(/^[一二三四五]、/, '')}」记录（多端防复活）`);
  };

  const handleClearWrongBook = () => {
    clearAutoNextTimer();
    store.clearWrongBook(activeSubject.id);
    setSessionAnswers({});
    if (mode === 'wrong') {
      setSessionQueue([]);
      setMode('sequence');
      setCurrentIndex(resolveSequenceIndex(activeSubject, activeProgress));
    }
    toast.success('已清空错题本（已掌握进度已保留）');
  };

  const handleHardReset = () => {
    clearAutoNextTimer();
    store.resetSubjectHard(activeSubject.id);
    setSessionQueue([]);
    setSessionAnswers({});
    setOnlyUnanswered(false);
    setBrowseOverlay(false);
    setMode('sequence');
    setCurrentIndex(0);
    toast.success(`已彻底清空「${activeSubject.name}」全部记录`);
  };

  const handleLogout = async () => {
    clearAutoNextTimer();
    setSettingsOpen(false);
    try {
      await logoutAccount();
    } catch {
      // Clear local state regardless
    }
    setUser(null);
    setAuthState('unauthenticated');
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  if (authState === 'checking') {
    return (
      <div className="relative min-h-[100dvh] w-full flex items-center justify-center">
        <canvas ref={canvasRef} aria-hidden="true" className="fixed inset-0 w-full h-full pointer-events-none z-0" />
        <div className="relative z-10 borv-glass px-6 py-4 flex items-center gap-3">
          <Loader2 size={18} className="animate-spin" style={{ color: 'var(--borv-klein)' }} />
          <span className="text-[14px] font-semibold">正在验证登录状态…</span>
        </div>
      </div>
    );
  }

  if (authState === 'unauthenticated' || !user) {
    return (
      <div className="relative min-h-[100dvh] w-full">
        <canvas ref={canvasRef} aria-hidden="true" className="fixed inset-0 w-full h-full pointer-events-none z-0" />
        <AuthGate
          onAuthenticated={(u) => {
            setUser(u);
            setAuthState('authenticated');
          }}
        />
      </div>
    );
  }

  const currentQuestion = activeList[currentIndex];
  const isCurrentBookmarked = currentQuestion ? activeProgress.bookmarks.includes(currentQuestion.uid) : false;
  const inSession = isSessionModeKind(mode);
  const wrongThreshold = store.prefs.wrongRemoveThreshold ?? 1;

  const syncLabel =
    store.syncStatus === 'syncing'
      ? '同步中…'
      : store.syncStatus === 'offline'
      ? '离线待传'
      : store.syncStatus === 'error'
      ? '同步失败'
      : '已云同步';
  const syncColor =
    store.syncStatus === 'error'
      ? 'var(--borv-coral)'
      : store.syncStatus === 'offline'
      ? 'var(--borv-amber)'
      : store.syncStatus === 'syncing'
      ? 'var(--borv-klein)'
      : 'var(--borv-emerald)';

  const navigateTo = (targetIdx: number) => {
    clearAutoNextTimer();
    const clamped = Math.max(0, Math.min(activeList.length - 1, targetIdx));
    setSlideDir(clamped >= currentIndex ? 1 : -1);
    setCurrentIndex(clamped);
    if (mode === 'sequence' && !onlyUnanswered && activeList[clamped]) {
      store.setSequenceCursor(activeSubject.id, activeList[clamped].uid);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative min-h-[100dvh] w-full borv-no-print">
      <Toaster position="top-center" theme={store.prefs.theme === 'dark' ? 'dark' : 'light'} richColors />
      <canvas ref={canvasRef} aria-hidden="true" className="fixed inset-0 w-full h-full pointer-events-none z-0" />

      {isFullscreen && (
        <button
          onClick={() => {
            soundSynth.click();
            void toggleFullscreen();
          }}
          aria-label="退出全屏"
          className="fixed right-3 z-50 px-3.5 py-2 rounded-full borv-glass-dock text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
          style={{
            top: 'calc(12px + env(safe-area-inset-top))',
            background: 'var(--borv-lime)',
            color: '#0B0D14',
          }}
        >
          <Minimize2 size={14} /> 退出全屏
        </button>
      )}

      <div className="relative z-10 max-w-[1440px] mx-auto px-3 sm:px-5 py-3 sm:py-4 flex flex-col lg:flex-row gap-4 lg:gap-5 items-start">
        <div className="borv-fullscreen-hide">
          <SubjectSidebar
            subjects={store.subjects}
            activeSubjectId={activeSubject.id}
            onSelectSubject={handleSelectSubject}
            getProgress={store.getProgress}
            mode={mode}
            onSelectMode={handleSelectMode}
            sectionFilter={sectionFilter}
            onSelectSection={handleSelectSection}
            onlyUnanswered={onlyUnanswered}
            onToggleOnlyUnanswered={() => {
              soundSynth.click();
              setOnlyUnanswered((v) => !v);
              setCurrentIndex(0);
            }}
          />
        </div>

        <main className="flex-1 min-w-0 w-full flex flex-col gap-3 sm:gap-4 pb-24 lg:pb-8 borv-fullscreen-main">
          <header className="borv-glass borv-fullscreen-hide relative z-30 px-3.5 py-2.5 sm:px-5 sm:py-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="lg:hidden">
                  <DotMatrixRing pct={activeStats.pct} size={38} dots={10} color={activeSubject.accentColor} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] sm:text-[17px] font-bold truncate leading-tight">
                      {activeSubject.name}
                    </span>
                    {activeStats.round > 1 && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-mono-tab font-bold shrink-0"
                        style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein)' }}
                      >
                        第 {activeStats.round} 轮
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono-tab flex items-center gap-2 mt-0.5" style={{ color: 'var(--borv-ink-muted)' }}>
                    <span>{activeStats.answered}/{activeStats.total}</span>
                    <span>·</span>
                    <span>{activeStats.accuracy}%</span>
                    {mode === 'exam' && !examSubmitted && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 font-bold" style={{ color: 'var(--borv-coral)' }}>
                          <Clock size={11} /> {formatTimer(examTimeLeft)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {mode === 'exam' && !examSubmitted && (
                  <button
                    onClick={submitExam}
                    className="px-3.5 py-2 rounded-full text-[12px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--borv-coral)' }}
                  >
                    <CheckSquare size={14} /> 交卷
                  </button>
                )}

                {mode === 'exam' && examSubmitted && examResult && (
                  <div className="flex items-center gap-1 p-0.5 rounded-full" style={{ background: 'var(--borv-surface-subtle)' }}>
                    <button
                      onClick={() => {
                        setExamReviewFilter('all');
                        setCurrentIndex(0);
                      }}
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer"
                      style={{
                        background: examReviewFilter === 'all' ? 'var(--borv-klein)' : 'transparent',
                        color: examReviewFilter === 'all' ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                      }}
                    >
                      全部
                    </button>
                    <button
                      onClick={() => {
                        setExamReviewFilter('wrong');
                        setCurrentIndex(0);
                      }}
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer"
                      style={{
                        background: examReviewFilter === 'wrong' ? 'var(--borv-coral)' : 'transparent',
                        color: examReviewFilter === 'wrong' ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                      }}
                    >
                      错题({examResult.wrong})
                    </button>
                  </div>
                )}

                {mode === 'random' && (
                  <button
                    onClick={() => {
                      soundSynth.swipe();
                      const q = buildSessionQueue('random', activeSubject, activeProgress, sectionFilter);
                      setSessionQueue(q);
                      setSessionAnswers({});
                      setCurrentIndex(0);
                      toast.success('已按未做与错题优先重新洗牌');
                    }}
                    title="换一批 / 重新洗牌"
                    className="h-9 px-2.5 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                  >
                    <Shuffle size={13} />
                    <span className="hidden sm:inline">换一批</span>
                  </button>
                )}

                {mode === 'wrong' && (
                  <button
                    onClick={() => {
                      soundSynth.click();
                      setWrongSplitView((v) => !v);
                    }}
                    aria-label="分栏错题本"
                    title={wrongSplitView ? '切回单卡错题' : '分栏错题本'}
                    className="hidden lg:flex w-9 h-9 rounded-full items-center justify-center cursor-pointer transition-colors"
                    style={{
                      background: wrongSplitView ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
                      color: wrongSplitView ? '#0B0D14' : 'var(--borv-ink-secondary)',
                    }}
                  >
                    <Columns2 size={15} />
                  </button>
                )}

                <button
                  onClick={() => {
                    soundSynth.click();
                    setSearchOpen(true);
                  }}
                  aria-label="搜题 (⌘K)"
                  title="搜题 (⌘K)"
                  className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                  style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
                >
                  <Search size={15} />
                </button>

                <div ref={settingsRef} className="relative">
                  <button
                    onClick={() => {
                      soundSynth.click();
                      setSettingsOpen((v) => !v);
                    }}
                    aria-label="设置"
                    aria-expanded={settingsOpen}
                    title={`设置（${syncLabel}）`}
                    className="relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                    style={{
                      background: settingsOpen ? 'var(--borv-klein)' : 'var(--borv-surface-subtle)',
                      color: settingsOpen ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                    }}
                  >
                    <Settings
                      size={17}
                      className="transition-transform duration-300"
                      style={{ transform: settingsOpen ? 'rotate(60deg)' : 'rotate(0deg)' }}
                    />
                    {store.syncStatus !== 'synced' && store.syncStatus !== 'idle' && (
                      <span
                        className="absolute top-1.5 right-1.5 w-[7px] h-[7px] rounded-full ring-2"
                        style={{ background: syncColor }}
                      />
                    )}
                  </button>

                  <AnimatePresence>
                    {settingsOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.96 }}
                        transition={{ duration: 0.16, ease: [0.22, 1.28, 0.36, 1] }}
                        className="borv-glass absolute right-0 top-full mt-2 w-[252px] p-2 z-50 flex flex-col gap-1"
                        style={{ background: 'var(--borv-glass-strong)', borderRadius: '22px' }}
                      >
                        <div
                          className="px-3 py-2 mb-1 rounded-[14px] flex items-center justify-between gap-2"
                          style={{ background: 'var(--borv-surface-subtle)' }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0"
                              style={{ background: 'var(--borv-klein)' }}
                            >
                              <User size={14} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-bold truncate">{user.username}</div>
                              <div className="text-[10.5px] font-medium inline-flex items-center gap-1" style={{ color: syncColor }}>
                                <Cloud size={10} /> {syncLabel}
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              soundSynth.click();
                              void store.forceSync();
                            }}
                            title="立即同步"
                            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                            style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }}
                          >
                            <RefreshCw size={12} className={store.syncStatus === 'syncing' ? 'animate-spin' : ''} />
                          </button>
                        </div>

                        {settingsSubmenu === 'root' && (
                          <>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsSubmenu('tools');
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                <Wrench size={15} style={{ color: 'var(--borv-klein)' }} />
                                冲刺工具
                              </span>
                              <ChevronRight size={15} style={{ color: 'var(--borv-ink-muted)' }} />
                            </button>

                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsSubmenu('prefs');
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                <SlidersHorizontal size={15} style={{ color: 'var(--borv-klein)' }} />
                                刷题偏好
                              </span>
                              <ChevronRight size={15} style={{ color: 'var(--borv-ink-muted)' }} />
                            </button>

                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setAnalyticsOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <BarChart3 size={15} style={{ color: 'var(--borv-klein)' }} />
                              学习统计
                            </button>

                            <button
                              onClick={toggleTheme}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                {store.prefs.theme === 'dark' ? (
                                  <Sun size={15} style={{ color: 'var(--borv-amber)' }} />
                                ) : (
                                  <Moon size={15} style={{ color: 'var(--borv-klein)' }} />
                                )}
                                主题
                              </span>
                              <span
                                className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
                              >
                                {store.prefs.theme === 'dark' ? '暗黑' : '日间'}
                              </span>
                            </button>

                            <button
                              onClick={() => {
                                soundSynth.click();
                                void toggleFullscreen();
                                setSettingsOpen(false);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              {isFullscreen ? (
                                <Minimize2 size={15} style={{ color: 'var(--borv-klein)' }} />
                              ) : (
                                <Maximize2 size={15} style={{ color: 'var(--borv-ink-secondary)' }} />
                              )}
                              {isFullscreen ? '退出全屏' : '全屏'}
                            </button>

                            <div className="my-1 border-t" style={{ borderColor: 'var(--borv-surface-hover)' }} />

                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsSubmenu('data');
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                <Database size={15} style={{ color: 'var(--borv-ink-secondary)' }} />
                                数据与重刷
                              </span>
                              <ChevronRight size={15} style={{ color: 'var(--borv-ink-muted)' }} />
                            </button>
                          </>
                        )}

                        {settingsSubmenu === 'tools' && (
                          <>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsSubmenu('root');
                              }}
                              className="w-full px-2.5 py-2 rounded-[12px] flex items-center gap-1.5 text-[12px] font-bold cursor-pointer"
                              style={{ color: 'var(--borv-klein)', background: 'var(--borv-klein-soft)' }}
                            >
                              <ChevronLeft size={14} /> 冲刺工具
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setBlitzOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <Flame size={15} style={{ color: 'var(--borv-coral)' }} />
                              60 秒闪电战
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setAudioOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <Headphones size={15} style={{ color: 'var(--borv-klein)' }} />
                              通勤听题
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setCheatSheetOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <FileText size={15} style={{ color: 'var(--borv-klein)' }} />
                              速记纸 A4
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setScheduleOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <Calendar size={15} style={{ color: 'var(--borv-klein)' }} />
                              考试安排
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setSmartDeckOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <Layers size={15} style={{ color: 'var(--borv-klein)' }} />
                              智能卡组
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setConceptGraphOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <Network size={15} style={{ color: 'var(--borv-klein)' }} />
                              概念图谱
                            </button>
                          </>
                        )}

                        {settingsSubmenu === 'prefs' && (
                          <>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsSubmenu('root');
                              }}
                              className="w-full px-2.5 py-2 rounded-[12px] flex items-center gap-1.5 text-[12px] font-bold cursor-pointer"
                              style={{ color: 'var(--borv-klein)', background: 'var(--borv-klein-soft)' }}
                            >
                              <ChevronLeft size={14} /> 刷题偏好
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                const next = !store.prefs.autoNext;
                                store.updatePrefs({ autoNext: next });
                                toast.success(next ? '已开启自动下一题' : '已关闭自动下一题');
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                <Zap size={15} style={{ color: store.prefs.autoNext ? 'var(--borv-klein)' : 'var(--borv-ink-muted)' }} />
                                自动下一题
                              </span>
                              <span
                                className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
                                style={{
                                  background: store.prefs.autoNext ? 'var(--borv-lime)' : 'var(--borv-surface-hover)',
                                  justifyContent: store.prefs.autoNext ? 'flex-end' : 'flex-start',
                                }}
                              >
                                <span className="w-4 h-4 rounded-full shadow-xs" style={{ background: store.prefs.autoNext ? '#0B0D14' : '#FFFFFF' }} />
                              </span>
                            </button>

                            <button
                              onClick={() => {
                                soundSynth.click();
                                const next: 1 | 2 = wrongThreshold === 1 ? 2 : 1;
                                store.updatePrefs({ wrongRemoveThreshold: next });
                                toast.success(next === 2 ? '错题连对 2 次移出' : '错题答对 1 次移出');
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                <AlertCircle size={15} style={{ color: 'var(--borv-coral)' }} />
                                错题移出
                              </span>
                              <span
                                className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
                              >
                                {wrongThreshold === 2 ? '连对2次' : '答对1次'}
                              </span>
                            </button>

                            <button
                              onClick={() => {
                                soundSynth.click();
                                const next = !store.prefs.shuffleOptions;
                                store.updatePrefs({ shuffleOptions: next });
                                toast.success(next ? '已开启选项洗牌' : '已关闭选项洗牌');
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                <Shuffle size={15} style={{ color: store.prefs.shuffleOptions ? 'var(--borv-klein)' : 'var(--borv-ink-muted)' }} />
                                选项洗牌
                              </span>
                              <span
                                className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
                                style={{
                                  background: store.prefs.shuffleOptions ? 'var(--borv-lime)' : 'var(--borv-surface-hover)',
                                  justifyContent: store.prefs.shuffleOptions ? 'flex-end' : 'flex-start',
                                }}
                              >
                                <span className="w-4 h-4 rounded-full shadow-xs" style={{ background: store.prefs.shuffleOptions ? '#0B0D14' : '#FFFFFF' }} />
                              </span>
                            </button>

                            <button
                              onClick={() => {
                                soundSynth.click();
                                const next = store.prefs.highlightTraps === false ? true : false;
                                store.updatePrefs({ highlightTraps: next });
                                toast.success(next ? '已开启避坑词高亮' : '已关闭避坑词高亮');
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                <Highlighter size={15} style={{ color: store.prefs.highlightTraps !== false ? 'var(--borv-klein)' : 'var(--borv-ink-muted)' }} />
                                避坑词高亮
                              </span>
                              <span
                                className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
                                style={{
                                  background: store.prefs.highlightTraps !== false ? 'var(--borv-lime)' : 'var(--borv-surface-hover)',
                                  justifyContent: store.prefs.highlightTraps !== false ? 'flex-end' : 'flex-start',
                                }}
                              >
                                <span className="w-4 h-4 rounded-full shadow-xs" style={{ background: store.prefs.highlightTraps !== false ? '#0B0D14' : '#FFFFFF' }} />
                              </span>
                            </button>

                            <button
                              onClick={() => {
                                soundSynth.click();
                                const next = store.prefs.askConfidence === false ? true : false;
                                store.updatePrefs({ askConfidence: next });
                                toast.success(next ? '已开启把握度校准' : '已关闭把握度校准');
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                <Sparkles size={15} style={{ color: store.prefs.askConfidence !== false ? 'var(--borv-klein)' : 'var(--borv-ink-muted)' }} />
                                把握度校准
                              </span>
                              <span
                                className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
                                style={{
                                  background: store.prefs.askConfidence !== false ? 'var(--borv-lime)' : 'var(--borv-surface-hover)',
                                  justifyContent: store.prefs.askConfidence !== false ? 'flex-end' : 'flex-start',
                                }}
                              >
                                <span className="w-4 h-4 rounded-full shadow-xs" style={{ background: store.prefs.askConfidence !== false ? '#0B0D14' : '#FFFFFF' }} />
                              </span>
                            </button>

                            <button
                              onClick={() => {
                                const nextMuted = !store.prefs.muted;
                                store.updatePrefs({ muted: nextMuted });
                                if (!nextMuted) soundSynth.click();
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <span className="inline-flex items-center gap-2.5">
                                {store.prefs.muted ? (
                                  <VolumeX size={15} style={{ color: 'var(--borv-ink-muted)' }} />
                                ) : (
                                  <Volume2 size={15} style={{ color: 'var(--borv-klein)' }} />
                                )}
                                触感音效
                              </span>
                              <span
                                className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
                                style={{
                                  background: !store.prefs.muted ? 'var(--borv-lime)' : 'var(--borv-surface-hover)',
                                  justifyContent: !store.prefs.muted ? 'flex-end' : 'flex-start',
                                }}
                              >
                                <span className="w-4 h-4 rounded-full shadow-xs" style={{ background: !store.prefs.muted ? '#0B0D14' : '#FFFFFF' }} />
                              </span>
                            </button>
                          </>
                        )}

                        {settingsSubmenu === 'data' && (
                          <>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsSubmenu('root');
                              }}
                              className="w-full px-2.5 py-2 rounded-[12px] flex items-center gap-1.5 text-[12px] font-bold cursor-pointer"
                              style={{ color: 'var(--borv-klein)', background: 'var(--borv-klein-soft)' }}
                            >
                              <ChevronLeft size={14} /> 数据与重刷
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setRedoModalOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer"
                              style={{ color: 'var(--borv-coral)' }}
                            >
                              <RotateCcw size={15} />
                              重刷 / 清空
                            </button>
                            <button
                              onClick={() => {
                                soundSynth.click();
                                setSettingsOpen(false);
                                setDataModalOpen(true);
                              }}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-medium cursor-pointer"
                              style={{ color: 'var(--borv-ink)' }}
                            >
                              <Database size={15} style={{ color: 'var(--borv-ink-secondary)' }} />
                              备份与题库
                            </button>
                            <div className="my-1 border-t" style={{ borderColor: 'var(--borv-surface-hover)' }} />
                            <button
                              onClick={handleLogout}
                              className="w-full px-3 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer"
                              style={{ color: 'var(--borv-ink-secondary)' }}
                            >
                              <LogOut size={15} />
                              退出登录
                            </button>
                          </>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--borv-surface-subtle)' }}>
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${activeStats.pct}%`,
                  background: `linear-gradient(90deg, ${activeSubject.accentColor}, var(--borv-lime))`,
                }}
              />
            </div>

            <div className="flex lg:hidden flex-col gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {store.subjects.map((sub) => {
                  const active = sub.id === activeSubject.id;
                  const st = getSubjectStats(sub, store.getProgress(sub.id));
                  return (
                    <button
                      key={sub.id}
                      onClick={() => handleSelectSubject(sub.id)}
                      className="px-3.5 py-1.5 rounded-full text-[12px] font-bold whitespace-nowrap cursor-pointer shrink-0 transition-all"
                      style={{
                        background: active ? sub.accentColor : 'var(--borv-surface-subtle)',
                        color: active ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                      }}
                    >
                      {sub.shortName} · {st.pct}%
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {MOBILE_MODES.map((m) => {
                  const Icon = m.icon;
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => handleSelectMode(m.id)}
                      className="px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap inline-flex items-center gap-1 cursor-pointer shrink-0"
                      style={{
                        background: active ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
                        color: active ? '#0B0D14' : 'var(--borv-ink-secondary)',
                      }}
                    >
                      <Icon size={13} />
                      {m.label}
                      {m.id === 'review' && activeStats.dueCount > 0 && `(${activeStats.dueCount})`}
                    </button>
                  );
                })}
              </div>
            </div>
          </header>

          {activeSmartDeck && inSession && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-full borv-glass">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold shrink-0"
                  style={{
                    background: activeSmartDeck.cramMode ? 'var(--borv-lime)' : 'var(--borv-klein)',
                    color: activeSmartDeck.cramMode ? '#0B0D14' : '#FFFFFF',
                  }}
                >
                  {activeSmartDeck.cramMode ? '无损突击' : '智能卡组'}
                </span>
                <span className="text-[12px] font-semibold truncate">{activeSmartDeck.name}</span>
              </div>
              <button
                onClick={() => {
                  soundSynth.click();
                  setActiveSmartDeck(null);
                  enterMode('sequence', activeSubject, 'all');
                }}
                className="text-[11.5px] font-semibold cursor-pointer shrink-0"
                style={{ color: 'var(--borv-ink-muted)' }}
              >
                退出
              </button>
            </div>
          )}

          {mode === 'wrong' && wrongSplitView ? (
            <WrongBookSplitView
              subject={activeSubject}
              progress={activeProgress}
              onRemoveFromWrongBook={(uid) => {
                store.removeFromWrongBook(activeSubject.id, uid);
                showUndoToast('已斩题移出错题本');
              }}
              onJumpQuestion={(uid) => {
                setWrongSplitView(false);
                handleSearchSelect(activeSubject.id, uid);
              }}
              onClose={() => setWrongSplitView(false)}
            />
          ) : currentQuestion ? (
            <QuestionCard
              question={currentQuestion}
              index={currentIndex}
              total={activeList.length}
              direction={slideDir}
              mode={mode}
              subjectId={activeSubject.id}
              round={activeStats.round}
              shuffleOptions={store.prefs.shuffleOptions}
              highlightTraps={store.prefs.highlightTraps !== false}
              askConfidence={store.prefs.askConfidence !== false}
              record={activeProgress.answers[currentQuestion.uid]}
              isSessionMode={inSession}
              sessionRecord={sessionAnswers[currentQuestion.uid]}
              browseOverlay={browseOverlay}
              onToggleBrowseOverlay={() => setBrowseOverlay((v) => !v)}
              wrongRemoveThreshold={wrongThreshold}
              onRemoveFromWrongBook={() => {
                store.removeFromWrongBook(activeSubject.id, currentQuestion.uid);
                showUndoToast('已斩题移出错题本');
                if (currentIndex < activeList.length - 1) {
                  navigateTo(currentIndex + 1);
                }
              }}
              onBuryQuestion={() => {
                store.buryQuestion(activeSubject.id, currentQuestion.uid);
                showUndoToast('已搁置到明天');
                if (currentIndex < activeList.length - 1) navigateTo(currentIndex + 1);
              }}
              onSuspendQuestion={() => {
                store.suspendQuestion(activeSubject.id, currentQuestion.uid, true);
                showUndoToast('已挂起此题');
                if (currentIndex < activeList.length - 1) navigateTo(currentIndex + 1);
              }}
              isBookmarked={isCurrentBookmarked}
              onToggleBookmark={() => store.toggleBookmark(activeSubject.id, currentQuestion.uid)}
              onSubmitAnswer={(status, userAnswer, rating, meta) => {
                clearAutoNextTimer();
                const uid = currentQuestion.uid;
                const recNow: AnswerRecord = {
                  status,
                  userAnswer,
                  attempts: 1,
                  updatedAt: Date.now(),
                  durationMs: meta?.durationMs,
                };
                if (inSession) {
                  setSessionAnswers((prev) => ({ ...prev, [uid]: recNow }));
                }
                store.recordAnswer(
                  activeSubject.id,
                  uid,
                  status,
                  userAnswer,
                  rating,
                  {
                    updateSequenceCursor: mode === 'sequence' && !onlyUnanswered,
                    fromWrongBook: mode === 'wrong',
                    isCram: Boolean(activeSmartDeck?.cramMode),
                  },
                  meta
                );
                if (
                  store.prefs.autoNext &&
                  status === 'correct' &&
                  mode !== 'exam' &&
                  mode !== 'browse' &&
                  mode !== 'review' &&
                  !browseOverlay &&
                  currentIndex < activeList.length - 1
                ) {
                  const targetIdx = currentIndex + 1;
                  autoNextTimerRef.current = window.setTimeout(() => {
                    autoNextTimerRef.current = null;
                    navigateTo(targetIdx);
                    soundSynth.swipe();
                  }, 240);
                }
              }}
              onPatchMeta={(patch) => {
                const uid = currentQuestion.uid;
                store.patchAnswerMeta(activeSubject.id, uid, patch);
                if (inSession) {
                  setSessionAnswers((prev) => {
                    const existing = prev[uid];
                    if (!existing) return prev;
                    return {
                      ...prev,
                      [uid]: {
                        ...existing,
                        confidence: patch.confidence ?? existing.confidence,
                        errorTag: patch.errorTag ?? existing.errorTag,
                      },
                    };
                  });
                }
                if (patch.confidence === 'guess') {
                  toast.info('已标记为隐性错题，已加入错题本并缩短复习间隔');
                }
              }}
              onRateFsrs={(rating) => store.rateFsrs(activeSubject.id, currentQuestion.uid, rating)}
              onPrev={() => navigateTo(currentIndex - 1)}
              onNext={() => navigateTo(currentIndex + 1)}
              examAnswer={examAnswers[currentQuestion.uid]}
              onExamSelect={(val) =>
                setExamAnswers((prev) => ({ ...prev, [currentQuestion.uid]: val }))
              }
              examSubmitted={examSubmitted}
              examSubjectiveScore={examSubjectiveScores[currentQuestion.uid] ?? 0}
              examMaxScore={getQuestionWeight(currentQuestion.kind, examWeighted)}
              onExamSubjectiveScore={(score) =>
                setExamSubjectiveScores((prev) => ({ ...prev, [currentQuestion.uid]: score }))
              }
            />
          ) : (
            <div className="borv-glass p-10 text-center flex flex-col items-center gap-3">
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-muted)' }}
              >
                {mode === 'review' ? <Brain size={26} /> : mode === 'wrong' ? <AlertCircle size={26} /> : <Bookmark size={26} />}
              </div>
              <div className="text-[16px] font-bold">
                {mode === 'review'
                  ? '今日到期复习已全部清空！'
                  : mode === 'wrong'
                  ? '暂无错题，保持得不错！'
                  : mode === 'bookmark'
                  ? '还没有收藏任何题目'
                  : onlyUnanswered
                  ? '当前筛选下全部题目已完成！'
                  : '当前筛选下没有题目'}
              </div>
              <button
                onClick={() => {
                  setOnlyUnanswered(false);
                  setSectionFilter('all');
                  enterMode('sequence', activeSubject, 'all');
                }}
                className="px-5 py-2.5 rounded-full text-[13px] font-bold text-white cursor-pointer"
                style={{ background: 'var(--borv-klein)' }}
              >
                返回顺序刷题
              </button>
            </div>
          )}
        </main>

        <div className="borv-fullscreen-hide">
          <DesktopQuestionGrid
            questions={activeList}
            currentIndex={currentIndex}
            answers={inSession ? sessionAnswers : activeProgress.answers}
            bookmarks={activeProgress.bookmarks}
            onJump={(idx) => {
              soundSynth.click();
              navigateTo(idx);
            }}
            isExam={mode === 'exam'}
            examAnswers={examAnswers}
            examSubmitted={examSubmitted}
          />
        </div>
      </div>

      {activeList.length > 0 && (
        <MobileDock
          index={currentIndex}
          total={activeList.length}
          isFullscreen={isFullscreen}
          onPrev={() => navigateTo(currentIndex - 1)}
          onNext={() => navigateTo(currentIndex + 1)}
          onOpenGrid={() => setGridDrawerOpen(true)}
          onToggleFullscreen={() => void toggleFullscreen()}
        />
      )}

      <MobileQuestionGridDrawer
        open={gridDrawerOpen}
        onClose={() => setGridDrawerOpen(false)}
        questions={activeList}
        currentIndex={currentIndex}
        answers={inSession ? sessionAnswers : activeProgress.answers}
        bookmarks={activeProgress.bookmarks}
        onJump={(idx) => navigateTo(idx)}
        isExam={mode === 'exam'}
        examAnswers={examAnswers}
        examSubmitted={examSubmitted}
      />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        subjects={store.subjects}
        onSelect={handleSearchSelect}
      />

      <Suspense fallback={null}>
        <LazyAnalyticsModal
          open={analyticsOpen}
          onClose={() => setAnalyticsOpen(false)}
          subjects={store.subjects}
          getProgress={store.getProgress}
          isDark={store.prefs.theme === 'dark'}
          onJumpQuestion={handleSearchSelect}
          onStartWrongReview={(subjectId) => {
            const sub = store.subjects.find((s) => s.id === subjectId);
            if (!sub) return;
            setActiveSubjectId(subjectId);
            store.updatePrefs({ lastSubjectId: subjectId });
            setSectionFilter('all');
            setOnlyUnanswered(false);
            enterMode('wrong', sub, 'all');
          }}
        />
      </Suspense>

      <CheatSheetModal
        open={cheatSheetOpen}
        onClose={() => setCheatSheetOpen(false)}
        subjects={store.subjects}
        activeSubjectId={activeSubject.id}
        getProgress={store.getProgress}
      />

      <AudioFlashcardModal
        open={audioOpen}
        onClose={() => setAudioOpen(false)}
        subject={activeSubject}
        progress={activeProgress}
      />

      <BlitzModal
        open={blitzOpen}
        onClose={() => setBlitzOpen(false)}
        subject={activeSubject}
        onFinish={(results) => {
          for (const r of results) {
            store.recordAnswer(
              activeSubject.id,
              r.uid,
              r.correct ? 'correct' : 'wrong',
              r.userAnswer,
              undefined,
              { updateSequenceCursor: false }
            );
          }
          if (results.length > 0) {
            const okCount = results.filter((r) => r.correct).length;
            toast.success(`闪电战结束：答对 ${okCount}/${results.length} 题，已同步至 FSRS`);
          }
        }}
      />

      <ExamScheduleModal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        subjects={store.subjects}
        getProgress={store.getProgress}
        onJumpSubject={handleSelectSubject}
      />

      <RedoCenterModal
        open={redoModalOpen}
        onClose={() => setRedoModalOpen(false)}
        subject={activeSubject}
        progress={activeProgress}
        activeSection={sectionFilter}
        onStartNewRound={handleStartNewRound}
        onClearSection={handleClearSection}
        onClearWrongBook={handleClearWrongBook}
        onHardReset={handleHardReset}
      />

      <DataManagerModal
        open={dataModalOpen}
        onClose={() => setDataModalOpen(false)}
        activeSubject={activeSubject}
        onExport={store.exportProgress}
        onImportProgress={store.importProgress}
        onImportSubject={(text, name) => {
          const res = store.importSubjectBank(text, name);
          if (res.ok && res.id) setActiveSubjectId(res.id);
          return res;
        }}
        onClearAnswers={(_, keepBookmarks) => {
          if (keepBookmarks) handleStartNewRound();
          else handleHardReset();
        }}
        onResetSubject={handleHardReset}
        onRemoveCustom={(id) => {
          store.removeCustomSubject(id);
          setActiveSubjectId(store.subjects[0].id);
        }}
      />

      <SmartDeckModal
        open={smartDeckOpen}
        onClose={() => setSmartDeckOpen(false)}
        subject={activeSubject}
        progress={activeProgress}
        rolloverHour={store.prefs.rolloverHour ?? 4}
        onStartDeck={(filter, questions) => {
          clearAutoNextTimer();
          setActiveSmartDeck(filter);
          setBrowseOverlay(false);
          setMode('random');
          setSessionQueue(questions);
          setSessionAnswers({});
          setCurrentIndex(0);
          setSmartDeckOpen(false);
          toast.success(
            filter.cramMode
              ? `无损突击「${filter.name}」(${questions.length} 题)`
              : `已进入「${filter.name}」(${questions.length} 题)`
          );
        }}
        onSaveDeck={(deck) => store.saveSmartDeck(activeSubject.id, deck)}
        onDeleteDeck={(deckId) => store.deleteSmartDeck(activeSubject.id, deckId)}
      />

      <ConceptGraphModal
        open={conceptGraphOpen}
        onClose={() => setConceptGraphOpen(false)}
        subject={activeSubject}
        progress={activeProgress}
        isDark={store.prefs.theme === 'dark'}
        onJumpQuestion={(uid) => handleSearchSelect(activeSubject.id, uid)}
        onStartCluster={(label, questions) => {
          clearAutoNextTimer();
          setActiveSmartDeck({ id: `cluster-${Date.now()}`, name: label, cramMode: false });
          setBrowseOverlay(false);
          setMode('random');
          setSessionQueue(questions);
          setSessionAnswers({});
          setCurrentIndex(0);
          setConceptGraphOpen(false);
          toast.success(`已进入「${label}」(${questions.length} 题)`);
        }}
      />

      <ExamConfigModal
        open={examConfigOpen}
        subject={activeSubject}
        examHistory={activeProgress.examHistory}
        count={examCount}
        minutes={examMinutes}
        weighted={examWeighted}
        hasDraft={Boolean(loadExamDraft(activeSubject.id))}
        onResumeDraft={resumeExamDraft}
        onDiscardDraft={() => {
          clearExamDraft(activeSubject.id);
          setExamConfigOpen(false);
          window.requestAnimationFrame(() => setExamConfigOpen(true));
        }}
        onOpenReview={openExamRecordReview}
        onChangeWeighted={setExamWeighted}
        onChangeCount={setExamCount}
        onChangeMinutes={setExamMinutes}
        onStart={startExam}
        onClose={() => setExamConfigOpen(false)}
      />

      <ExamResultModal
        open={examResultOpen}
        record={examResult}
        onClose={() => setExamResultOpen(false)}
        onReviewSnapshot={openExamRecordReview}
        onReviewWrong={() => {
          setExamResultOpen(false);
          setExamReviewFilter('wrong');
          setCurrentIndex(0);
        }}
        onRetake={() => {
          setExamResultOpen(false);
          setExamConfigOpen(true);
        }}
      />
    </div>
    </MotionConfig>
  );
}
