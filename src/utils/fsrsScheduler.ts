import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';
import { getDaysUntilExam, getExamBySubjectId } from '../data/exams';
import type {
  AnswerRecord,
  AnswerStatus,
  FsrsCardSnapshot,
  RevlogEntry,
  SubjectBank,
  SubjectProgress,
} from '../types/quiz';

const defaultScheduler = fsrs({ enable_fuzz: false });
const MS_PER_DAY = 86_400_000;
const MAX_LOAD_BALANCE_DAYS = 90;

export interface FsrsScheduleOptions {
  uid?: string;
  dueCountsByDay?: Record<number, number>;
  enableLoadBalance?: boolean;
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getFuzzRangeForDays(days: number): [number, number] {
  if (days < 2.5) return [days, days];
  let factor = 0.05;
  if (days < 7) factor = 0.15;
  else if (days < 20) factor = 0.1;
  const delta = Math.max(1, Math.round(days * factor));
  return [Math.max(2, Math.round(days) - delta), Math.round(days) + delta];
}

function selectLoadBalancedDays(
  minDay: number,
  maxDay: number,
  dueCountsByDay: Record<number, number>,
  rand: () => number
): number {
  const clampedMin = Math.max(1, Math.floor(minDay));
  const clampedMax = Math.max(clampedMin, Math.min(MAX_LOAD_BALANCE_DAYS, Math.ceil(maxDay)));
  if (clampedMin === clampedMax) return clampedMin;

  const weights: number[] = [];
  let total = 0;
  for (let d = clampedMin; d <= clampedMax; d++) {
    const count = dueCountsByDay[d] ?? 0;
    const w = (1 / Math.max(1, count)) ** 2.15 * (1 / Math.max(1, d)) ** 3;
    weights.push(w);
    total += w;
  }
  if (!Number.isFinite(total) || total <= 0) return clampedMin;

  let pick = rand() * total;
  for (let i = 0; i < weights.length; i++) {
    pick -= weights[i];
    if (pick <= 0) return clampedMin + i;
  }
  return clampedMax;
}

function getSchedulerForSubject(subjectId?: string, now = new Date()) {
  if (!subjectId) {
    return { scheduler: defaultScheduler, maxDue: undefined as Date | undefined };
  }
  const exam = getExamBySubjectId(subjectId);
  if (!exam) {
    return { scheduler: defaultScheduler, maxDue: undefined as Date | undefined };
  }
  const daysLeft = getDaysUntilExam(exam.date, now);
  if (daysLeft <= 1) {
    return { scheduler: defaultScheduler, maxDue: undefined as Date | undefined };
  }
  const examDay = new Date(`${exam.date}T00:00:00`);
  const cap = new Date(examDay);
  cap.setDate(cap.getDate() - 1);
  cap.setHours(22, 0, 0, 0);
  const minDue = new Date(now.getTime() + 60_000);
  const maxDue = cap.getTime() < minDue.getTime() ? minDue : cap;

  return {
    scheduler: fsrs({ enable_fuzz: false, maximum_interval: Math.max(1, daysLeft - 1) }),
    maxDue,
  };
}

function clampDue(card: Card, maxDue?: Date): Card {
  if (!maxDue) return card;
  if (card.due.getTime() > maxDue.getTime()) {
    return { ...card, due: new Date(maxDue.getTime()) };
  }
  return card;
}

function applyFuzzAndMonotonic(
  repeatRes: Record<Grade, { card: Card }>,
  now: Date,
  maxDue: Date | undefined,
  prevReps: number,
  options?: FsrsScheduleOptions
): Record<Grade, Card> {
  const grades: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];
  const cards = {
    [Rating.Again]: clampDue(repeatRes[Rating.Again].card, maxDue),
    [Rating.Hard]: clampDue(repeatRes[Rating.Hard].card, maxDue),
    [Rating.Good]: clampDue(repeatRes[Rating.Good].card, maxDue),
    [Rating.Easy]: clampDue(repeatRes[Rating.Easy].card, maxDue),
  } as Record<Grade, Card>;

  const useFuzz = Boolean(options?.uid);
  const rand = mulberry32(hashSeed(`${options?.uid ?? 'card'}:${prevReps}`));
  const maxDaysCap = maxDue ? Math.max(1, Math.floor((maxDue.getTime() - now.getTime()) / MS_PER_DAY)) : MAX_LOAD_BALANCE_DAYS;

  if (useFuzz) {
    for (const g of grades) {
      if (g === Rating.Again) continue;
      const c = cards[g];
      if (c.scheduled_days < 2.5) continue;
      const [lo, rawHi] = getFuzzRangeForDays(c.scheduled_days);
      const hi = Math.min(rawHi, Math.max(lo, maxDaysCap));
      let nextDays: number;
      if (options?.enableLoadBalance && options.dueCountsByDay) {
        nextDays = selectLoadBalancedDays(lo, hi, options.dueCountsByDay, rand);
      } else {
        nextDays = lo + Math.floor(rand() * (hi - lo + 1));
      }
      if (nextDays !== c.scheduled_days) {
        const nextDue = new Date(now.getTime() + nextDays * MS_PER_DAY);
        cards[g] = clampDue({ ...c, scheduled_days: nextDays, due: nextDue }, maxDue);
      }
    }
  }

  // Monotonic button guard for day-scale intervals
  if (cards[Rating.Good].scheduled_days >= 1 && cards[Rating.Hard].scheduled_days >= 1) {
    if (cards[Rating.Good].scheduled_days < cards[Rating.Hard].scheduled_days + 1) {
      const nextDays = Math.min(maxDaysCap, cards[Rating.Hard].scheduled_days + 1);
      if (nextDays > cards[Rating.Good].scheduled_days) {
        cards[Rating.Good] = clampDue(
          { ...cards[Rating.Good], scheduled_days: nextDays, due: new Date(now.getTime() + nextDays * MS_PER_DAY) },
          maxDue
        );
      }
    }
  }
  if (cards[Rating.Easy].scheduled_days >= 1 && cards[Rating.Good].scheduled_days >= 1) {
    if (cards[Rating.Easy].scheduled_days < cards[Rating.Good].scheduled_days + 1) {
      const nextDays = Math.min(maxDaysCap, cards[Rating.Good].scheduled_days + 1);
      if (nextDays > cards[Rating.Easy].scheduled_days) {
        cards[Rating.Easy] = clampDue(
          { ...cards[Rating.Easy], scheduled_days: nextDays, due: new Date(now.getTime() + nextDays * MS_PER_DAY) },
          maxDue
        );
      }
    }
  }

  return cards;
}

export function toSnapshot(card: Card): FsrsCardSnapshot {
  return {
    due: card.due instanceof Date ? card.due.toISOString() : String(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review
      ? card.last_review instanceof Date
        ? card.last_review.toISOString()
        : String(card.last_review)
      : undefined,
  };
}

export function fromSnapshot(snap?: FsrsCardSnapshot): Card {
  if (!snap) return createEmptyCard(new Date());
  return {
    due: new Date(snap.due),
    stability: snap.stability,
    difficulty: snap.difficulty,
    elapsed_days: snap.elapsed_days,
    scheduled_days: snap.scheduled_days,
    reps: snap.reps,
    lapses: snap.lapses,
    state: snap.state,
    last_review: snap.last_review ? new Date(snap.last_review) : undefined,
    learning_steps: 0,
  } as Card;
}

export function statusToDefaultRating(status: AnswerStatus): Grade {
  if (status === 'correct') return Rating.Good;
  if (status === 'fuzzy') return Rating.Hard;
  return Rating.Again;
}

export function scheduleFsrs(
  prevSnap: FsrsCardSnapshot | undefined,
  rating: Grade,
  now = new Date(),
  subjectId?: string,
  options?: FsrsScheduleOptions
): FsrsCardSnapshot {
  const card = fromSnapshot(prevSnap);
  const { scheduler, maxDue } = getSchedulerForSubject(subjectId, now);
  const res = scheduler.repeat(card, now);
  const adjusted = applyFuzzAndMonotonic(res, now, maxDue, prevSnap?.reps ?? 0, options);
  return toSnapshot(adjusted[rating]);
}

export function previewIntervals(
  prevSnap?: FsrsCardSnapshot,
  now = new Date(),
  subjectId?: string,
  options?: FsrsScheduleOptions
): Record<Grade, string> {
  const card = fromSnapshot(prevSnap);
  const { scheduler, maxDue } = getSchedulerForSubject(subjectId, now);
  const res = scheduler.repeat(card, now);
  const adjusted = applyFuzzAndMonotonic(res, now, maxDue, prevSnap?.reps ?? 0, options);
  const fmt = (due: Date) => {
    const diffMin = Math.max(1, Math.round((due.getTime() - now.getTime()) / 60000));
    if (diffMin < 60) return `${diffMin}分钟`;
    const diffHr = Math.round(diffMin / 60);
    if (diffHr < 24) return `${diffHr}小时`;
    const diffDay = Math.round(diffHr / 24);
    if (diffDay < 30) return `${diffDay}天`;
    return `${Math.round(diffDay / 30)}个月`;
  };
  return {
    [Rating.Again]: fmt(adjusted[Rating.Again].due),
    [Rating.Hard]: fmt(adjusted[Rating.Hard].due),
    [Rating.Good]: fmt(adjusted[Rating.Good].due),
    [Rating.Easy]: fmt(adjusted[Rating.Easy].due),
  };
}

export function isLeechTriggered(lapses: number, threshold = 4): boolean {
  const t = Math.max(1, threshold);
  return lapses >= t && (lapses - t) % Math.max(1, Math.ceil(t / 2)) === 0;
}

export function isCardHiddenFromQueue(record: AnswerRecord | undefined, logicalDay: number): boolean {
  return Boolean(record?.suspended || record?.buriedDay === logicalDay);
}

export function computeTrueRetention(revlogs: RevlogEntry[]): {
  young: { passed: number; total: number; rate: number };
  mature: { passed: number; total: number; rate: number };
  overall: { passed: number; total: number; rate: number };
} {
  let yPassed = 0;
  let yTotal = 0;
  let mPassed = 0;
  let mTotal = 0;

  for (const r of revlogs) {
    if (r.isCram) continue;
    const prev = r.prevIntervalDays ?? 0;
    if (prev < 1) continue;
    const passed = r.rating >= Rating.Hard;
    if (prev < 21) {
      yTotal++;
      if (passed) yPassed++;
    } else {
      mTotal++;
      if (passed) mPassed++;
    }
  }

  const total = yTotal + mTotal;
  const passed = yPassed + mPassed;
  return {
    young: { passed: yPassed, total: yTotal, rate: yTotal > 0 ? yPassed / yTotal : 0 },
    mature: { passed: mPassed, total: mTotal, rate: mTotal > 0 ? mPassed / mTotal : 0 },
    overall: { passed, total, rate: total > 0 ? passed / total : 0 },
  };
}

export function computeDailyLoad(progressMap: Record<string, SubjectProgress>): number {
  let load = 0;
  for (const sp of Object.values(progressMap)) {
    if (!sp?.answers) continue;
    for (const rec of Object.values(sp.answers)) {
      if (rec?.suspended || !rec?.fsrs) continue;
      const days = rec.fsrs.scheduled_days;
      if (days > 0) load += 1 / Math.max(1, days);
    }
  }
  return Math.round(load * 10) / 10;
}

export function getRetrievability(snap: FsrsCardSnapshot | undefined, atDate = new Date()): number {
  if (!snap || snap.state === State.New || !snap.last_review || !snap.stability || snap.stability <= 0) {
    return 0;
  }
  const card = fromSnapshot(snap);
  const r = defaultScheduler.get_retrievability(card, atDate, false);
  if (!Number.isFinite(r)) return 0;
  return Math.max(0, Math.min(1, r));
}

export interface CriticalQuestionItem {
  question: SubjectBank['questions'][number];
  record: AnswerRecord;
  retrievability: number;
  nowRetrievability: number;
}

export function getCriticalQuestions(
  subject: SubjectBank,
  progress: SubjectProgress,
  hoursAhead = 72,
  threshold = 0.8
): CriticalQuestionItem[] {
  const now = new Date();
  const targetDate = new Date(now.getTime() + hoursAhead * 3_600_000);
  const items: CriticalQuestionItem[] = [];

  for (const question of subject.questions) {
    const record = progress.answers[question.uid];
    if (!record?.fsrs) continue;
    const nowRetrievability = getRetrievability(record.fsrs, now);
    const retrievability = getRetrievability(record.fsrs, targetDate);
    if (retrievability < threshold) {
      items.push({ question, record, retrievability, nowRetrievability });
    }
  }

  items.sort((a, b) => a.retrievability - b.retrievability);
  return items;
}

export function isDueForReview(record?: AnswerRecord, nowMs = Date.now()): boolean {
  if (!record) return false;
  if (record.fsrs?.due) {
    return new Date(record.fsrs.due).getTime() <= nowMs;
  }
  return record.status === 'wrong' || record.status === 'fuzzy';
}

export function getDueCount(subject: SubjectBank, progress: SubjectProgress, nowMs = Date.now()): number {
  let count = 0;
  for (const q of subject.questions) {
    if (isDueForReview(progress.answers[q.uid], nowMs)) count++;
  }
  return count;
}

export { Rating };
export type { Grade };
