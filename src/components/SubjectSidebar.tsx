import { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  Brain,
  Eye,
  GraduationCap,
  ListOrdered,
  Shuffle,
} from 'lucide-react';
import { getCountdownLabel, getExamBySubjectId } from '../data/exams';
import type { StudyMode, SubjectBank, SubjectProgress } from '../types/quiz';
import { getSubjectStats } from '../hooks/useQuizStore';
import { computeDailyPacing } from '../utils/pacingEngine';
import { DotMatrixRing } from './DotMatrixRing';

interface SubjectSidebarProps {
  subjects: SubjectBank[];
  activeSubjectId: string;
  onSelectSubject: (id: string) => void;
  getProgress: (id: string) => SubjectProgress;
  mode: StudyMode;
  onSelectMode: (mode: StudyMode) => void;
  sectionFilter: string;
  onSelectSection: (section: string) => void;
  onlyUnanswered: boolean;
  onToggleOnlyUnanswered: () => void;
}

const MODES: Array<{ id: StudyMode; label: string; icon: typeof ListOrdered }> = [
  { id: 'sequence', label: '顺序', icon: ListOrdered },
  { id: 'review', label: '复习', icon: Brain },
  { id: 'random', label: '随机', icon: Shuffle },
  { id: 'wrong', label: '错题', icon: AlertCircle },
  { id: 'bookmark', label: '收藏', icon: Bookmark },
  { id: 'browse', label: '背题', icon: Eye },
  { id: 'exam', label: '模考', icon: GraduationCap },
];

export function SubjectSidebar({
  subjects,
  activeSubjectId,
  onSelectSubject,
  getProgress,
  mode,
  onSelectMode,
  sectionFilter,
  onSelectSection,
  onlyUnanswered,
  onToggleOnlyUnanswered,
}: SubjectSidebarProps) {
  const activeSubject = subjects.find((s) => s.id === activeSubjectId) ?? subjects[0];
  const activeProgress = getProgress(activeSubject.id);
  const activeStats = getSubjectStats(activeSubject, activeProgress);
  const pacing = useMemo(() => computeDailyPacing(subjects, getProgress), [subjects, getProgress]);

  return (
    <aside className="hidden lg:flex flex-col gap-4 w-[284px] shrink-0 h-[calc(100dvh-32px)] sticky top-4 overflow-y-auto borv-scroll pr-1">
      <div className="borv-glass p-4 flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold shadow-sm"
          style={{ background: 'var(--borv-klein)' }}
        >
          <BookOpen size={19} />
        </div>
        <div className="text-[15px] font-bold tracking-tight leading-tight">Tiku Studio</div>
      </div>

      <div className="borv-glass p-3 flex flex-col gap-2">
        <div className="px-2 pt-1 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--borv-ink-muted)' }}>
            科目
          </span>
        </div>
        {subjects.map((sub) => {
          const stats = getSubjectStats(sub, getProgress(sub.id));
          const isActive = sub.id === activeSubject.id;
          const pace = pacing.items.find((p) => p.subjectId === sub.id);
          const exam = getExamBySubjectId(sub.id);
          const cd = exam ? getCountdownLabel(exam.date) : null;
          const dotColor =
            pace?.urgency === 'high'
              ? 'var(--borv-coral)'
              : pace?.urgency === 'medium'
              ? 'var(--borv-amber)'
              : 'var(--borv-emerald)';
          return (
            <button
              key={sub.id}
              onClick={() => onSelectSubject(sub.id)}
              className="relative w-full text-left p-2.5 rounded-[20px] flex items-center gap-3 cursor-pointer transition-all"
              style={{
                background: isActive ? 'var(--borv-glass-strong)' : 'transparent',
                border: isActive ? `1px solid ${sub.accentColor}40` : '1px solid transparent',
              }}
            >
              <DotMatrixRing pct={stats.pct} size={46} dots={12} color={isActive ? sub.accentColor : 'var(--borv-ink-muted)'} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[13px] font-bold truncate">{sub.name}</span>
                  {cd && (
                    <span
                      className="text-[9.5px] font-mono-tab font-bold shrink-0 px-1.5 py-0.5 rounded-full leading-none"
                      style={{
                        background: cd.urgent ? 'var(--borv-coral-soft)' : 'var(--borv-surface-subtle)',
                        color: cd.urgent ? 'var(--borv-coral)' : 'var(--borv-ink-muted)',
                      }}
                    >
                      {cd.text}
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono-tab mt-0.5 flex items-center gap-1.5" style={{ color: 'var(--borv-ink-muted)' }}>
                  <span>{stats.answered}/{stats.total}</span>
                  <span>·</span>
                  <span>{stats.accuracy}%</span>
                  {stats.round > 1 && (
                    <span
                      className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold leading-none"
                      style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein)' }}
                    >
                      R{stats.round}
                    </span>
                  )}
                </div>
                {pace && pace.todayTarget > 0 && (
                  <div className="text-[10.5px] mt-0.5 flex items-center gap-1" style={{ color: 'var(--borv-ink-muted)' }}>
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: dotColor }} />
                    <span className="truncate font-mono-tab">
                      今日 {pace.todayTarget} 题 · {pace.estimatedMinutes}m
                    </span>
                  </div>
                )}
              </div>
              {stats.dueCount > 0 && (
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-mono-tab font-bold shrink-0"
                  style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                  title="到期复习"
                >
                  {stats.dueCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="borv-glass p-3 flex flex-col gap-1">
        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--borv-ink-muted)' }}>
          模式
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            const badge =
              m.id === 'wrong'
                ? activeStats.wrongCount
                : m.id === 'bookmark'
                ? activeStats.bookmarkCount
                : m.id === 'review'
                ? activeStats.dueCount
                : null;
            return (
              <button
                key={m.id}
                onClick={() => onSelectMode(m.id)}
                className="relative px-3 py-2.5 rounded-full flex items-center justify-center gap-1.5 text-[12px] font-semibold cursor-pointer transition-colors"
                style={{
                  color: active ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                  gridColumn: m.id === 'exam' ? 'span 2 / span 2' : undefined,
                }}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-mode-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full"
                    style={{ background: 'var(--borv-klein)' }}
                  />
                )}
                <Icon size={14} className="relative z-10 shrink-0" />
                <span className="relative z-10 whitespace-nowrap">{m.label}</span>
                {badge !== null && badge > 0 && (
                  <span
                    className="relative z-10 px-1.5 py-0.5 text-[10px] font-mono-tab rounded-full leading-none font-bold"
                    style={{
                      background: active ? 'var(--borv-lime)' : m.id === 'review' ? 'var(--borv-klein-soft)' : 'var(--borv-coral-soft)',
                      color: active ? '#0B0D14' : m.id === 'review' ? 'var(--borv-klein)' : 'var(--borv-coral)',
                    }}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {mode !== 'exam' && (
        <div className="borv-glass p-3 flex flex-col gap-2">
          <div className="px-2 pt-0.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--borv-ink-muted)' }}>
              题型
            </span>
            {mode === 'sequence' && (
              <button
                onClick={onToggleOnlyUnanswered}
                className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold cursor-pointer transition-colors"
                style={{
                  background: onlyUnanswered ? 'var(--borv-klein)' : 'var(--borv-surface-subtle)',
                  color: onlyUnanswered ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                }}
              >
                {onlyUnanswered ? '未做 ✓' : '仅未做'}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => onSelectSection('all')}
              className="px-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer transition-all"
              style={{
                background: sectionFilter === 'all' ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
                color: sectionFilter === 'all' ? '#0B0D14' : 'var(--borv-ink-secondary)',
                fontWeight: sectionFilter === 'all' ? 700 : 500,
              }}
            >
              全部 ({activeSubject.questions.length})
            </button>
            {activeSubject.sections.map((sec) => {
              const cnt = activeSubject.questions.filter((q) => q.section === sec).length;
              const active = sectionFilter === sec;
              return (
                <button
                  key={sec}
                  onClick={() => onSelectSection(sec)}
                  className="px-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer transition-all"
                  style={{
                    background: active ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
                    color: active ? '#0B0D14' : 'var(--borv-ink-secondary)',
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  {sec.replace(/^[一二三四五]、/, '')} ({cnt})
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="borv-glass p-3.5">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="font-mono-tab text-[16px] font-bold" style={{ color: 'var(--borv-emerald)' }}>
              {activeStats.correct}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--borv-ink-muted)' }}>已掌握</div>
          </div>
          <div>
            <div className="font-mono-tab text-[16px] font-bold" style={{ color: 'var(--borv-coral)' }}>
              {activeStats.wrongCount}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--borv-ink-muted)' }}>待巩固</div>
          </div>
          <div>
            <div className="font-mono-tab text-[16px] font-bold" style={{ color: 'var(--borv-klein)' }}>
              {activeStats.accuracy}%
            </div>
            <div className="text-[10px]" style={{ color: 'var(--borv-ink-muted)' }}>正确率</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
