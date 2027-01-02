import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Layers, RotateCcw, Trash2, X } from 'lucide-react';
import type { SubjectBank, SubjectProgress } from '../types/quiz';
import { getSubjectStats } from '../hooks/useQuizStore';

interface RedoCenterModalProps {
  open: boolean;
  onClose: () => void;
  subject: SubjectBank;
  progress: SubjectProgress;
  activeSection: string;
  onStartNewRound: () => void;
  onClearSection: (sectionName: string) => void;
  onClearWrongBook: () => void;
  onHardReset: () => void;
}

export function RedoCenterModal({
  open,
  onClose,
  subject,
  progress,
  activeSection,
  onStartNewRound,
  onClearSection,
  onClearWrongBook,
  onHardReset,
}: RedoCenterModalProps) {
  const stats = getSubjectStats(subject, progress);
  const [selectedSection, setSelectedSection] = useState<string>(
    activeSection !== 'all' ? activeSection : subject.sections[0] ?? ''
  );
  const [confirmHard, setConfirmHard] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedSection(activeSection !== 'all' ? activeSection : subject.sections[0] ?? '');
      setConfirmHard(false);
    }
  }, [open, activeSection, subject.sections]);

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
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100%-28px)] max-w-[460px] max-h-[88vh] overflow-y-auto borv-scroll borv-glass p-5 sm:p-6 flex flex-col gap-4"
            style={{ background: 'var(--borv-glass-strong)', borderRadius: '28px' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[18px] font-bold m-0">重刷 / 清空中心</h3>
                <div className="text-[12px] mt-0.5 flex items-center gap-2" style={{ color: 'var(--borv-ink-muted)' }}>
                  <span>{subject.name}</span>
                  <span>·</span>
                  <span className="font-mono-tab font-semibold" style={{ color: 'var(--borv-klein-text)' }}>
                    第 {stats.round} 轮
                  </span>
                  <span>·</span>
                  <span className="font-mono-tab">
                    {stats.answered}/{stats.total} 题
                  </span>
                </div>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Tier 1: New Round (Recommended) */}
            <div
              className="p-4 rounded-[20px] flex flex-col gap-2.5"
              style={{ background: 'var(--borv-surface-subtle)', border: '1px solid var(--borv-glass-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[14px] font-bold flex items-center gap-1.5">
                  <RotateCcw size={15} style={{ color: 'var(--borv-klein-text)' }} />
                  开启新一轮重刷（第 {stats.round + 1} 轮）
                </div>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                >
                  推荐
                </span>
              </div>
              <div className="text-[12px] leading-relaxed" style={{ color: 'var(--borv-ink-secondary)' }}>
                将本轮成绩归档保留，清空本轮作答并回到第 1 题；<strong>保留收藏夹、历史模考成绩与轮次统计</strong>，多端同步防复活。
              </div>
              <button
                onClick={() => {
                  onStartNewRound();
                  onClose();
                }}
                className="py-2.5 px-4 rounded-full text-[13px] font-bold cursor-pointer transition-transform active:scale-95"
                style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
              >
                开始第 {stats.round + 1} 轮重刷
              </button>
            </div>

            {/* Tier 2: Partial Section Reset */}
            <div
              className="p-4 rounded-[20px] flex flex-col gap-2.5"
              style={{ background: 'var(--borv-surface-subtle)' }}
            >
              <div className="text-[13.5px] font-bold flex items-center gap-1.5">
                <Layers size={15} style={{ color: 'var(--borv-cyan)' }} />
                仅重刷单个题型（局部清空）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {subject.sections.map((sec) => {
                  const active = selectedSection === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setSelectedSection(sec)}
                      className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer"
                      style={{
                        background: active ? 'var(--borv-klein)' : 'var(--borv-glass-strong)',
                        color: active ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                      }}
                    >
                      {sec.replace(/^[一二三四五]、/, '')}
                    </button>
                  );
                })}
              </div>
              <button
                disabled={!selectedSection}
                onClick={() => {
                  onClearSection(selectedSection);
                  onClose();
                }}
                className="py-2 px-4 rounded-full text-[12.5px] font-semibold cursor-pointer disabled:opacity-40"
                style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
              >
                仅清空「{selectedSection.replace(/^[一二三四五]、/, '')}」记录（保留其他题型）
              </button>
            </div>

            {/* Tier 3: Clear Wrong Book Only */}
            <button
              disabled={stats.wrongCount === 0}
              onClick={() => {
                onClearWrongBook();
                onClose();
              }}
              className="py-2.5 px-4 rounded-full text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald-text)' }}
            >
              <CheckCircle2 size={15} />
              一键清空错题本（{stats.wrongCount} 题，保留已掌握进度）
            </button>

            {/* Tier 4: Full Hard Reset */}
            <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: 'var(--borv-surface-hover)' }}>
              {!confirmHard ? (
                <button
                  onClick={() => setConfirmHard(true)}
                  className="py-2.5 px-4 rounded-full text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                >
                  <Trash2 size={14} /> 彻底清空当前科目（含收藏、模考与历史轮次）
                </button>
              ) : (
                <div className="flex flex-col gap-2 p-3 rounded-[16px]" style={{ background: 'var(--borv-coral-soft)' }}>
                  <div className="text-[12px] font-semibold flex items-center gap-1.5" style={{ color: 'var(--borv-coral-text)' }}>
                    <AlertTriangle size={14} /> 确定彻底清零「{subject.name}」吗？此操作不可撤销
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        onHardReset();
                        onClose();
                      }}
                      className="flex-1 py-2 rounded-full text-[12.5px] font-bold text-white cursor-pointer"
                      style={{ background: 'var(--borv-coral)' }}
                    >
                      确认彻底清空
                    </button>
                    <button
                      onClick={() => setConfirmHard(false)}
                      className="flex-1 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer"
                      style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink)' }}
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
