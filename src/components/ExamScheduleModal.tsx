import { useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar, Clock, MapPin, User, X, ArrowRight } from 'lucide-react';
import { EXAMS, getCountdownLabel } from '../data/exams';
import type { SubjectBank, SubjectProgress } from '../types/quiz';
import { getSubjectStats } from '../hooks/useQuizStore';
import { computeDailyPacing } from '../utils/pacingEngine';

interface ExamScheduleModalProps {
  open: boolean;
  onClose: () => void;
  subjects: SubjectBank[];
  getProgress: (id: string) => SubjectProgress;
  onJumpSubject: (subjectId: string) => void;
}

export function ExamScheduleModal({
  open,
  onClose,
  subjects,
  getProgress,
  onJumpSubject,
}: ExamScheduleModalProps) {
  const pacing = useMemo(
    () => computeDailyPacing(subjects, getProgress),
    [subjects, getProgress]
  );

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 14 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100%-24px)] max-w-[780px] max-h-[88vh] overflow-y-auto borv-scroll borv-glass p-5 sm:p-7 flex flex-col gap-5"
            style={{ background: 'var(--borv-glass-strong)', borderRadius: '30px' }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-[20px] sm:text-[23px] font-bold tracking-tight m-0">
                    期末考试安排表（二）
                  </h2>
                  <span
                    className="px-3 py-1 rounded-full text-[11.5px] font-bold text-white shrink-0"
                    style={{ background: 'var(--borv-klein)' }}
                  >
                    共 {EXAMS.length} 门
                  </span>
                </div>
                <p className="text-[12.5px] m-0 mt-1" style={{ color: 'var(--borv-ink-muted)' }}>
                  人工智能（专升本）25-2班 · 智能工程学院 · 长乐校区
                </p>
              </div>
              <button
                onClick={onClose}
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
                aria-label="关闭"
              >
                <X size={18} />
              </button>
            </div>

            {/* Landscape / Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr
                    className="text-[12px] font-semibold border-b"
                    style={{ color: 'var(--borv-ink-muted)', borderColor: 'var(--borv-surface-hover)' }}
                  >
                    <th className="py-2.5 pr-4">考试时间</th>
                    <th className="py-2.5 px-3">考试科目</th>
                    <th className="py-2.5 px-3">考场教室</th>
                    <th className="py-2.5 px-3">任课教师</th>
                    <th className="py-2.5 pl-3 text-right">刷题进度</th>
                  </tr>
                </thead>
                <tbody>
                  {EXAMS.map((exam) => {
                    const sub = subjects.find((s) => s.id === exam.subjectId);
                    const pct = sub ? getSubjectStats(sub, getProgress(sub.id)).pct : 0;
                    const cd = getCountdownLabel(exam.date);
                    const pace = pacing.items.find((p) => p.subjectId === exam.subjectId);
                    const dotColor =
                      pace?.urgency === 'high'
                        ? 'var(--borv-coral)'
                        : pace?.urgency === 'medium'
                        ? 'var(--borv-amber)'
                        : 'var(--borv-emerald)';
                    return (
                      <tr
                        key={exam.code}
                        className="border-b last:border-b-0 transition-colors"
                        style={{ borderColor: 'var(--borv-surface-hover)' }}
                      >
                        <td className="py-4 pr-4 align-middle whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tab text-[14px] font-bold">{exam.date}</span>
                            <span
                              className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
                            >
                              {exam.weekday}
                            </span>
                          </div>
                          <div className="font-mono-tab text-[12px] mt-1 flex items-center gap-2" style={{ color: 'var(--borv-ink-muted)' }}>
                            <span>{exam.time}</span>
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[10px] font-bold"
                              style={{
                                background: cd.urgent ? 'var(--borv-coral-soft)' : 'var(--borv-surface-subtle)',
                                color: cd.urgent ? 'var(--borv-coral-text)' : 'var(--borv-ink-secondary)',
                              }}
                            >
                              {cd.text}
                            </span>
                          </div>
                        </td>
                        <td className="py-4 px-3 align-middle">
                          <div className="text-[15px] font-bold">{exam.title}</div>
                          <div className="font-mono-tab text-[11px] mt-0.5 flex items-center gap-1.5" style={{ color: 'var(--borv-ink-muted)' }}>
                            <span>{exam.code}</span>
                            {pace && pace.todayTarget > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background: dotColor }} />
                                今日建议 {pace.todayTarget} 题 · 约 {pace.estimatedMinutes} 分钟
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-3 align-middle text-[13.5px] font-medium whitespace-nowrap">
                          {exam.room}
                        </td>
                        <td className="py-4 px-3 align-middle text-[13.5px] whitespace-nowrap">
                          {exam.teacher}
                        </td>
                        <td className="py-4 pl-3 align-middle text-right whitespace-nowrap">
                          <button
                            onClick={() => {
                              onJumpSubject(exam.subjectId);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-bold cursor-pointer transition-transform active:scale-95"
                            style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                          >
                            <span className="font-mono-tab">{pct}%</span>
                            <span>去刷题</span>
                            <ArrowRight size={12} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Portrait / Mobile Card Stack */}
            <div className="flex sm:hidden flex-col gap-3">
              {EXAMS.map((exam) => {
                const sub = subjects.find((s) => s.id === exam.subjectId);
                const pct = sub ? getSubjectStats(sub, getProgress(sub.id)).pct : 0;
                const cd = getCountdownLabel(exam.date);
                return (
                  <div
                    key={exam.code}
                    className="p-4 rounded-[22px] flex flex-col gap-2.5"
                    style={{
                      background: 'var(--borv-surface-subtle)',
                      border: `1px solid ${exam.accent}25`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[15.5px] font-bold leading-snug">{exam.title}</div>
                        <div className="font-mono-tab text-[11px] mt-0.5" style={{ color: 'var(--borv-ink-muted)' }}>
                          {exam.code}
                        </div>
                      </div>
                      <span
                        className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold shrink-0"
                        style={{
                          background: cd.urgent ? 'var(--borv-coral-soft)' : 'var(--borv-klein-soft)',
                          color: cd.urgent ? 'var(--borv-coral-text)' : 'var(--borv-klein-text)',
                        }}
                      >
                        {cd.text}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[12.5px]" style={{ color: 'var(--borv-ink-secondary)' }}>
                      <div className="inline-flex items-center gap-1.5 font-mono-tab">
                        <Calendar size={13} style={{ color: exam.accent }} />
                        {exam.date} ({exam.weekday})
                      </div>
                      <div className="inline-flex items-center gap-1.5 font-mono-tab">
                        <Clock size={13} style={{ color: exam.accent }} />
                        {exam.time}
                      </div>
                      <div className="inline-flex items-center gap-1.5">
                        <MapPin size={13} style={{ color: exam.accent }} />
                        {exam.room}
                      </div>
                      <div className="inline-flex items-center gap-1.5">
                        <User size={13} style={{ color: exam.accent }} />
                        {exam.teacher}
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        onJumpSubject(exam.subjectId);
                        onClose();
                      }}
                      className="mt-1 w-full py-2.5 rounded-full text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                    >
                      当前进度 {pct}% · 去刷这门课
                      <ArrowRight size={13} />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div
              className="pt-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11.5px]"
              style={{ borderColor: 'var(--borv-surface-hover)', color: 'var(--borv-ink-muted)' }}
            >
              <span>长乐校区 3号楼 · 请提前 15 分钟到达考场，携带有效证件</span>
              <span className="font-mono-tab">2027.01.04 — 2027.01.09</span>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
