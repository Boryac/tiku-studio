import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';
import { getDaysUntilExam, getExamBySubjectId } from '../data/exams';
import type { AnswerRecord, AnswerStatus, FsrsCardSnapshot, SubjectBank, SubjectProgress } from '../types/quiz';

const defaultScheduler = fsrs({ enable_fuzz: false });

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
  subjectId?: string
): FsrsCardSnapshot {
  const card = fromSnapshot(prevSnap);
  const { scheduler, maxDue } = getSchedulerForSubject(subjectId, now);
  const res = scheduler.repeat(card, now);
  return toSnapshot(clampDue(res[rating].card, maxDue));
}

export function previewIntervals(
  prevSnap?: FsrsCardSnapshot,
  now = new Date(),
  subjectId?: string
): Record<Grade, string> {
  const card = fromSnapshot(prevSnap);
  const { scheduler, maxDue } = getSchedulerForSubject(subjectId, now);
  const res = scheduler.repeat(card, now);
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
    [Rating.Again]: fmt(clampDue(res[Rating.Again].card, maxDue).due),
    [Rating.Hard]: fmt(clampDue(res[Rating.Hard].card, maxDue).due),
    [Rating.Good]: fmt(clampDue(res[Rating.Good].card, maxDue).due),
    [Rating.Easy]: fmt(clampDue(res[Rating.Easy].card, maxDue).due),
  };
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
