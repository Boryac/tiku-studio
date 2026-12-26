import { getDaysUntilExam, getExamBySubjectId } from '../data/exams';
import type { SubjectBank, SubjectProgress } from '../types/quiz';
import { getDueCount } from './fsrsScheduler';

export interface SubjectPacing {
  subjectId: string;
  shortName: string;
  name: string;
  accentColor: string;
  daysLeft: number;
  unanswered: number;
  dueCount: number;
  wrongCount: number;
  todayTarget: number;
  estimatedMinutes: number;
  urgency: 'high' | 'medium' | 'low';
}

export interface DailyPacingResult {
  items: SubjectPacing[];
  totalTarget: number;
  totalMinutes: number;
  totalDue: number;
}

const URGENCY_ORDER: Record<SubjectPacing['urgency'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function computeDailyPacing(
  subjects: SubjectBank[],
  getProgress: (id: string) => SubjectProgress
): DailyPacingResult {
  const now = new Date();
  const nowMs = now.getTime();
  const items: SubjectPacing[] = [];

  for (const subject of subjects) {
    const progress = getProgress(subject.id);
    const exam = getExamBySubjectId(subject.id);
    const daysLeft = exam ? Math.max(0, getDaysUntilExam(exam.date, now)) : 14;

    let unanswered = 0;
    let wrongCount = 0;
    for (const q of subject.questions) {
      const rec = progress.answers[q.uid];
      if (!rec) {
        unanswered++;
        continue;
      }
      const inWrong = typeof rec.inWrongBook === 'boolean' ? rec.inWrongBook : rec.status === 'wrong' || rec.status === 'fuzzy';
      if (inWrong) wrongCount++;
    }

    const dueCount = getDueCount(subject, progress, nowMs);
    const paceDivisor = Math.max(1, daysLeft);
    const newQuota = unanswered > 0 ? Math.ceil(unanswered / paceDivisor) : 0;
    const todayTarget = newQuota + dueCount;
    const estimatedMinutes = Math.max(0, Math.round(todayTarget * 0.75));

    let urgency: SubjectPacing['urgency'] = 'low';
    if ((daysLeft <= 4 && todayTarget > 0) || dueCount >= 20) {
      urgency = 'high';
    } else if ((daysLeft <= 10 && todayTarget > 0) || dueCount >= 8 || wrongCount >= 10) {
      urgency = 'medium';
    }

    items.push({
      subjectId: subject.id,
      shortName: subject.shortName,
      name: subject.name,
      accentColor: subject.accentColor,
      daysLeft,
      unanswered,
      dueCount,
      wrongCount,
      todayTarget,
      estimatedMinutes,
      urgency,
    });
  }

  items.sort((a, b) => URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency] || a.daysLeft - b.daysLeft);

  let totalTarget = 0;
  let totalMinutes = 0;
  let totalDue = 0;
  for (const item of items) {
    totalTarget += item.todayTarget;
    totalMinutes += item.estimatedMinutes;
    totalDue += item.dueCount;
  }

  return { items, totalTarget, totalMinutes, totalDue };
}
