import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { motion, AnimatePresence } from 'motion/react';
import { Award, Clock, Play, RotateCcw, X } from 'lucide-react';
import type { ExamRecord, QuestionKind, SubjectBank } from '../types/quiz';

const KIND_LABELS: Record<QuestionKind, string> = {
  single: '单选',
  multiple: '多选',
  judge: '判断',
  fill: '填空',
  subjective: '主观',
};

interface ExamConfigProps {
  open: boolean;
  subject: SubjectBank;
  examHistory: ExamRecord[];
  count: number;
  minutes: number;
  weighted?: boolean;
  hasDraft?: boolean;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
  onOpenReview?: (record: ExamRecord) => void;
  onChangeWeighted?: (w: boolean) => void;
  onChangeCount: (n: number) => void;
  onChangeMinutes: (m: number) => void;
  onStart: () => void;
  onClose: () => void;
}

export function ExamConfigModal({
  open,
  subject,
  examHistory,
  count,
  minutes,
  weighted = false,
  hasDraft = false,
  onResumeDraft,
  onDiscardDraft,
  onOpenReview,
  onChangeWeighted,
  onChangeCount,
  onChangeMinutes,
  onStart,
  onClose,
}: ExamConfigProps) {
  const maxQ = subject.questions.filter((q) => q.kind !== 'subjective').length;
  const subCount = subject.questions.filter((q) => q.kind === 'subjective').length;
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
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100%-32px)] max-w-[440px] borv-glass p-6 flex flex-col gap-4"
            style={{ background: 'var(--borv-glass-strong)' }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[18px] font-bold m-0">模拟考试设置</h3>
                <div className="text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
                  {subject.name} · 客观题库共 {maxQ} 题
                </div>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)' }}
              >
                <X size={16} />
              </button>
            </div>

            {onChangeWeighted && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full" style={{ background: 'var(--borv-surface-subtle)' }}>
                <button
                  type="button"
                  onClick={() => onChangeWeighted(false)}
                  className="py-2 rounded-full text-[12.5px] font-bold cursor-pointer transition-colors"
                  style={{
                    background: !weighted ? 'var(--borv-klein)' : 'transparent',
                    color: !weighted ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                  }}
                >
                  快速客观卷
                </button>
                <button
                  type="button"
                  onClick={() => onChangeWeighted(true)}
                  className="py-2 rounded-full text-[12.5px] font-bold cursor-pointer transition-colors"
                  style={{
                    background: weighted ? 'var(--borv-lime)' : 'transparent',
                    color: weighted ? '#0B0D14' : 'var(--borv-ink-secondary)',
                  }}
                >
                  仿真期末全卷
                </button>
              </div>
            )}

            {weighted ? (
              <div
                className="p-3.5 rounded-[18px] text-[12px] leading-relaxed"
                style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-ink-secondary)' }}
              >
                按期末分值加权组卷：单选 2 分 / 判断 1 分 / 填空 2 分 / 主观题 10 分（共含 {Math.min(3, subCount)} 道主观题支持参考答案自评得分），总分自动折算为百分制。
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-[13px] font-semibold">
                  <span>抽题数量</span>
                  <span className="font-mono-tab" style={{ color: 'var(--borv-klein-text)' }}>{count} 题</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={Math.max(5, maxQ)}
                  step={5}
                  value={Math.min(count, maxQ)}
                  onChange={(e) => onChangeCount(Number(e.target.value))}
                  className="w-full accent-[#0000FF]"
                />
              </div>
            )}

            <div className="flex flex-col gap-2">
              <div className="flex justify-between text-[13px] font-semibold">
                <span>考试时长</span>
                <span className="font-mono-tab" style={{ color: 'var(--borv-klein-text)' }}>{minutes} 分钟</span>
              </div>
              <input
                type="range"
                min={10}
                max={120}
                step={5}
                value={minutes}
                onChange={(e) => onChangeMinutes(Number(e.target.value))}
                className="w-full accent-[#0000FF]"
              />
            </div>

            {hasDraft && onResumeDraft && (
              <div
                className="p-3 rounded-[16px] flex items-center justify-between gap-2"
                style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
              >
                <span className="text-[12px] font-bold">有未交卷草稿</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onResumeDraft}
                    className="px-3 py-1 rounded-full text-[11.5px] font-bold text-white cursor-pointer"
                    style={{ background: '#0B0D14' }}
                  >
                    继续作答
                  </button>
                  {onDiscardDraft && (
                    <button
                      type="button"
                      onClick={onDiscardDraft}
                      className="px-2 py-1 rounded-full text-[11px] font-semibold cursor-pointer opacity-75"
                    >
                      丢弃
                    </button>
                  )}
                </div>
              </div>
            )}

            <button
              onClick={onStart}
              className="py-3.5 rounded-full text-[14px] font-bold text-white flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95"
              style={{ background: 'var(--borv-klein)' }}
            >
              <Play size={16} fill="currentColor" /> 开始模拟考试
            </button>

            {examHistory.length > 0 && (
              <div className="pt-3 border-t flex flex-col gap-2" style={{ borderColor: 'var(--borv-surface-hover)' }}>
                <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--borv-ink-muted)' }}>
                  最近模考记录
                </div>
                <div className="flex flex-col gap-1.5 max-h-[140px] overflow-y-auto borv-scroll">
                  {examHistory.slice(0, 6).map((rec) => {
                    const isPending = rec.status === 'pending_review';
                    const displayScore = rec.userScore ?? rec.score;
                    return (
                      <div
                        key={rec.id}
                        className="px-3 py-2 rounded-[14px] flex items-center justify-between gap-2 text-[12px] font-mono-tab"
                        style={{ background: 'var(--borv-surface-subtle)' }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span>{new Date(rec.finishedAt).toLocaleDateString('zh-CN')}</span>
                          {isPending && (
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[10px] font-sans font-bold shrink-0"
                              style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' }}
                            >
                              待自评
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span>{rec.correct}/{rec.total}</span>
                          <span
                            className="font-bold"
                            style={{ color: isPending ? 'var(--borv-amber-text)' : displayScore >= 60 ? 'var(--borv-emerald-text)' : 'var(--borv-coral-text)' }}
                          >
                            {displayScore} 分
                          </span>
                          {onOpenReview && (isPending || (rec.snapshot && rec.snapshot.length > 0)) && (
                            <button
                              type="button"
                              onClick={() => onOpenReview(rec)}
                              className="px-2 py-0.5 rounded-full text-[10.5px] font-sans font-bold cursor-pointer"
                              style={{ background: isPending ? 'var(--borv-lime)' : 'var(--borv-klein-soft)', color: isPending ? '#0B0D14' : 'var(--borv-klein-text)' }}
                            >
                              {isPending ? '自评' : '快照'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

interface ExamResultProps {
  open: boolean;
  record: ExamRecord | null;
  onClose: () => void;
  onReviewWrong: () => void;
  onRetake: () => void;
  onReviewSnapshot?: (record: ExamRecord) => void;
}

export function ExamResultModal({ open, record, onClose, onReviewWrong, onRetake, onReviewSnapshot }: ExamResultProps) {
  const radarRef = useRef<HTMLDivElement | null>(null);
  const byKindEntries = record?.byKind
    ? (Object.entries(record.byKind).filter(([, v]) => v && v.total > 0) as Array<
        [QuestionKind, { total: number; correct: number; score: number; maxScore: number }]
      >)
    : [];

  useEffect(() => {
    if (!open || !radarRef.current || byKindEntries.length === 0) return;
    const isDark = document.documentElement.dataset.borvTheme === 'dark';
    const ink = isDark ? '#F4F6FB' : '#0B0D14';
    const splitLine = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(11,13,20,0.12)';
    const chart = echarts.init(radarRef.current);
    chart.setOption({
      backgroundColor: 'transparent',
      tooltip: { trigger: 'item' },
      radar: {
        radius: '64%',
        indicator: byKindEntries.map(([k]) => ({ name: KIND_LABELS[k] ?? k, max: 100 })),
        axisName: { color: ink, fontSize: 11, fontWeight: 600 },
        splitLine: { lineStyle: { color: splitLine } },
        splitArea: { areaStyle: { color: ['rgba(0,0,255,0.03)', 'transparent'] } },
        axisLine: { lineStyle: { color: splitLine } },
      },
      series: [
        {
          name: '题型得分率',
          type: 'radar',
          data: [
            {
              value: byKindEntries.map(([, v]) =>
                v.maxScore > 0 ? Math.round((v.score / v.maxScore) * 100) : Math.round((v.correct / v.total) * 100)
              ),
              name: '得分率 %',
              lineStyle: { color: isDark ? '#ADCaff' : '#0000FF', width: 2 },
              itemStyle: { color: '#D8FF2B', borderColor: '#0B0D14', borderWidth: 1.5 },
              areaStyle: { color: 'rgba(0,0,255,0.22)' },
            },
          ],
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [open, record?.id, byKindEntries.length]);

  if (!record) return null;
  const mins = Math.floor(record.durationSec / 60);
  const secs = record.durationSec % 60;
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs backdrop-saturate-150"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 20 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100%-32px)] max-w-[420px] borv-glass p-6 flex flex-col items-center gap-4 text-center"
            style={{ background: 'var(--borv-glass-strong)' }}
          >
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center"
              style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
            >
              <Award size={32} />
            </div>
            <div>
              <div className="text-[12px] font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
                {record.status === 'pending_review'
                  ? '客观已出分 · 主观待自评'
                  : record.weighted
                  ? '仿真期末全卷完成'
                  : '模拟考试完成'}
              </div>
              <div className="font-mono-tab text-[46px] font-bold leading-none mt-1" style={{ color: 'var(--borv-klein-text)' }}>
                {record.userScore ?? record.score}
                <span className="text-[18px] ml-1" style={{ color: 'var(--borv-ink-muted)' }}>分</span>
              </div>
              {(record.systemScore !== undefined || record.maxScore !== undefined) && (
                <div className="text-[11px] font-mono-tab mt-1" style={{ color: 'var(--borv-ink-muted)' }}>
                  客观 {record.systemScore ?? 0} · 综合 {record.userScore ?? record.score} / 满分 100
                  {record.maxScore ? `（卷面 ${record.maxScore}）` : ''}
                </div>
              )}
            </div>

            {byKindEntries.length > 0 && (
              <div
                className="w-full p-2.5 rounded-[20px]"
                style={{ background: 'var(--borv-surface-subtle)' }}
              >
                <div className="text-[11px] font-bold mb-1" style={{ color: 'var(--borv-ink-muted)' }}>
                  分题型得分率雷达
                </div>
                <div ref={radarRef} className="w-full h-[180px]" />
              </div>
            )}

            <div className="w-full grid grid-cols-3 gap-2">
              <div className="p-3 rounded-[16px]" style={{ background: 'var(--borv-emerald-soft)' }}>
                <div className="font-mono-tab text-[18px] font-bold" style={{ color: 'var(--borv-emerald-text)' }}>{record.correct}</div>
                <div className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>答对</div>
              </div>
              <div className="p-3 rounded-[16px]" style={{ background: 'var(--borv-coral-soft)' }}>
                <div className="font-mono-tab text-[18px] font-bold" style={{ color: 'var(--borv-coral-text)' }}>{record.wrong}</div>
                <div className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>答错</div>
              </div>
              <div className="p-3 rounded-[16px]" style={{ background: 'var(--borv-surface-subtle)' }}>
                <div className="font-mono-tab text-[15px] font-bold inline-flex items-center gap-1">
                  <Clock size={13} /> {mins}:{String(secs).padStart(2, '0')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>用时</div>
              </div>
            </div>

            <div className="w-full flex flex-col sm:flex-row gap-2.5 pt-1">
              {record.snapshot && record.snapshot.length > 0 && onReviewSnapshot && (
                <button
                  onClick={() => onReviewSnapshot(record)}
                  className="flex-1 py-3 rounded-full text-[13px] font-bold cursor-pointer"
                  style={{
                    background: record.status === 'pending_review' ? 'var(--borv-lime)' : 'var(--borv-klein-soft)',
                    color: record.status === 'pending_review' ? '#0B0D14' : 'var(--borv-klein-text)',
                  }}
                >
                  {record.status === 'pending_review' ? '补评主观题' : '查看快照'}
                </button>
              )}
              {record.wrong > 0 && (
                <button
                  onClick={onReviewWrong}
                  className="flex-1 py-3 rounded-full text-[13px] font-bold text-white cursor-pointer"
                  style={{ background: 'var(--borv-coral)' }}
                >
                  查看错题解析 ({record.wrong})
                </button>
              )}
              <button
                onClick={onRetake}
                className="flex-1 py-3 rounded-full text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
              >
                <RotateCcw size={14} /> 再考一次
              </button>
            </div>
            <button
              onClick={onClose}
              className="text-[12px] font-medium cursor-pointer"
              style={{ color: 'var(--borv-ink-muted)' }}
            >
              返回当前试卷逐题复盘
            </button>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
