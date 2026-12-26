export interface ExamItem {
  date: string;
  weekday: string;
  time: string;
  title: string;
  code: string;
  room: string;
  teacher: string;
  subjectId: string;
  accent: string;
}

export const EXAMS: ExamItem[] = [
  {
    date: '2027-01-04',
    weekday: '周一',
    time: '09:00–11:00',
    title: '大语言模型原理与应用',
    code: 'N010400090',
    room: '3号楼 · 教3202',
    teacher: '查雨婷',
    subjectId: 'llm',
    accent: '#7B2CFF',
  },
  {
    date: '2027-01-06',
    weekday: '周三',
    time: '14:00–16:00',
    title: '自然语言处理',
    code: 'N010300070',
    room: '3号楼 · 教3203',
    teacher: '张佳雯',
    subjectId: 'nlp',
    accent: '#00B8FF',
  },
  {
    date: '2027-01-09',
    weekday: '周六',
    time: '09:00–11:00',
    title: '计算机视觉',
    code: 'N010300060',
    room: '3号楼 · 教3203',
    teacher: '陈孝锦',
    subjectId: 'cv',
    accent: '#0000FF',
  },
];

export function getExamBySubjectId(id: string): ExamItem | undefined {
  return EXAMS.find((e) => e.subjectId === id);
}

export function getDaysUntilExam(dateStr: string, now = new Date()): number {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function getCountdownLabel(dateStr: string): { text: string; urgent: boolean } {
  const diffDays = getDaysUntilExam(dateStr);
  if (diffDays < 0) return { text: '已结束', urgent: false };
  if (diffDays === 0) return { text: '今天考试', urgent: true };
  if (diffDays <= 3) return { text: `剩 ${diffDays} 天`, urgent: true };
  return { text: `剩 ${diffDays} 天`, urgent: false };
}
