export type QuestionKind = 'single' | 'multiple' | 'judge' | 'fill' | 'subjective';

export interface Question {
  uid: string;
  legacyUid?: string;
  id: number;
  section: string;
  module?: string;
  kind: QuestionKind;
  typeLabel: string;
  question: string;
  options?: Record<string, string>;
  answer: string;
  answerText?: string;
  explanation?: string;
  filled?: boolean;
  correctionNote?: string;
  isKeyPoint?: boolean;
  mnemonic?: {
    rhyme: string;
    keywords: string[];
  };
}

export interface SubjectBank {
  id: string;
  name: string;
  shortName: string;
  accentColor: string;
  sections: string[];
  questions: Question[];
  isCustom?: boolean;
}

export type AnswerStatus = 'correct' | 'wrong' | 'fuzzy';

export interface FsrsCardSnapshot {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  state: number;
  last_review?: string;
}

export interface AnswerRecord {
  status: AnswerStatus;
  userAnswer: string;
  attempts: number;
  updatedAt: number;
  fsrs?: FsrsCardSnapshot;
  stemSnapshot?: string;
  inWrongBook?: boolean;
  wrongCorrectStreak?: number;
  confidence?: 'sure' | 'vague' | 'guess';
  errorTag?: 'concept' | 'formula' | 'misread' | 'careless';
  durationMs?: number;
  suspended?: boolean;
  buriedDay?: number;
  isLeech?: boolean;
  cramCount?: number;
}

export interface RevlogEntry {
  id: string;
  uid: string;
  subjectId: string;
  rating: number;
  status: AnswerStatus;
  durationMs: number;
  isCram?: boolean;
  prevIntervalDays?: number;
  nextIntervalDays?: number;
  reviewedAt: number;
}

export interface ExamSnapshotItem {
  uid: string;
  id: number;
  kind: QuestionKind;
  typeLabel: string;
  question: string;
  options?: Record<string, string>;
  answer: string;
  answerText?: string;
  userAnswer: string;
  score: number;
  maxScore: number;
  status: 'correct' | 'partial' | 'wrong' | 'pending_review';
}

export type StudyMode = 'sequence' | 'random' | 'wrong' | 'bookmark' | 'review' | 'browse' | 'exam';

export interface ExamRecord {
  id: string;
  subjectId: string;
  total: number;
  correct: number;
  wrong: number;
  score: number;
  durationSec: number;
  finishedAt: number;
  wrongUids: string[];
  byKind?: Partial<Record<QuestionKind, { total: number; correct: number; score: number; maxScore: number }>>;
  weighted?: boolean;
  systemScore?: number;
  userScore?: number;
  maxScore?: number;
  status?: 'pending_review' | 'complete';
  snapshot?: ExamSnapshotItem[];
}

export interface SmartDeckFilter {
  id: string;
  name: string;
  subjectId?: string;
  kinds?: QuestionKind[];
  onlyLeech?: boolean;
  onlyHiddenGuess?: boolean;
  errorTags?: Array<'concept' | 'formula' | 'misread' | 'careless'>;
  recentDays?: number;
  cramMode?: boolean;
}

export interface RoundArchive {
  round: number;
  answered: number;
  correct: number;
  accuracy: number;
  finishedAt: number;
}

export interface BrowseProgress {
  seen: string[];
  targets: Record<string, string>;
}

export interface SubjectProgress {
  browse?: BrowseProgress;
  answers: Record<string, AnswerRecord>;
  bookmarks: string[];
  bookmarksUpdatedAt?: number;
  lastUid?: string;
  lastUidUpdatedAt?: number;
  sequenceUid?: string;
  sequenceUpdatedAt?: number;
  clearedAt?: number;
  hardResetAt?: number;
  tombstones?: Record<string, number>;
  round?: number;
  roundHistory?: RoundArchive[];
  examHistory: ExamRecord[];
  revlog?: RevlogEntry[];
  smartDecks?: SmartDeckFilter[];
}

export interface UserPrefs {
  theme: 'iridescent' | 'dark';
  muted: boolean;
  autoNext: boolean;
  removeOnCorrect: boolean;
  wrongRemoveThreshold?: 1 | 2;
  lastSubjectId?: string;
  shuffleOptions?: boolean;
  highlightTraps?: boolean;
  askConfidence?: boolean;
  rolloverHour?: number;
  leechThreshold?: number;
  enableLoadBalance?: boolean;
}

export interface CrowdWrongItem {
  uid: string;
  rank: number;
  attemptedUsers: number;
  wrongUsers: number;
  errorRate: number;
  wilsonScore: number;
  topWrongOption?: string;
  topWrongOptionPct?: number;
  topErrorTag?: 'concept' | 'formula' | 'misread' | 'careless';
}

export interface CrowdWrongResponse {
  ok: boolean;
  subjectId: string;
  totalUsers: number;
  items: CrowdWrongItem[];
  generatedAt: number;
}
