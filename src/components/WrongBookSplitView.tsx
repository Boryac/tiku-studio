import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, RotateCcw, X } from 'lucide-react';
import type { AnswerRecord, CrowdWrongItem, Question, SubjectBank, SubjectProgress } from '../types/quiz';
import { MathText } from './MathText';

export interface WrongBookSplitViewProps {
  subject: SubjectBank;
  progress: SubjectProgress;
  crowdItems?: CrowdWrongItem[];
  isCrowdMode?: boolean;
  onRemoveFromWrongBook: (uid: string) => void;
  onJumpQuestion: (uid: string) => void;
  onClose: () => void;
}

const CROWD_TAG_TEXT: Record<'concept' | 'formula' | 'misread' | 'careless', string> = {
  concept: '概念',
  formula: '公式',
  misread: '审题',
  careless: '手滑',
};

type FilterKey = 'all' | 'leech' | 'guess' | 'concept' | 'formula' | 'misread' | 'careless';

const FILTER_OPTIONS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'leech', label: '顽固' },
  { key: 'guess', label: '蒙对' },
  { key: 'concept', label: '概念' },
  { key: 'formula', label: '公式' },
  { key: 'misread', label: '审题' },
  { key: 'careless', label: '手滑' },
];

function getSafeMeta(rec?: AnswerRecord) {
  const extended = rec as
    | (AnswerRecord & { isLeech?: boolean; confidence?: string; errorTag?: string })
    | undefined;
  return {
    isLeech: Boolean(extended?.isLeech),
    isGuess: extended?.confidence === 'guess',
    errorTag: extended?.errorTag ?? '',
  };
}

function matchesTag(tag: string, key: FilterKey): boolean {
  if (!tag) return false;
  if (tag === key) return true;
  if (key === 'concept') return tag.includes('概念');
  if (key === 'formula') return tag.includes('公式');
  if (key === 'misread') return tag.includes('审题');
  if (key === 'careless') return tag.includes('手滑') || tag.includes('粗心');
  return false;
}

function getSnippet(raw: string): string {
  return raw
    .replace(/\$\$[\s\S]+?\$\$/g, ' [公式] ')
    .replace(/\$([^$\n]+?)\$/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatAnswerSummary(q: Question): string {
  if (q.kind === 'subjective') return q.answerText || q.answer || '';
  return q.answerText && q.answerText !== q.answer
    ? `${q.answer}（${q.answerText}）`
    : q.answer;
}

export function WrongBookSplitView({
  subject,
  progress,
  crowdItems,
  isCrowdMode = false,
  onRemoveFromWrongBook,
  onJumpQuestion,
  onClose,
}: WrongBookSplitViewProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const wrongItems = useMemo(() => {
    const out: Array<{
      question: Question;
      record?: AnswerRecord;
      meta: ReturnType<typeof getSafeMeta>;
      crowd?: CrowdWrongItem;
    }> = [];
    if (isCrowdMode && crowdItems) {
      const qMap = new Map(subject.questions.map((q) => [q.uid, q]));
      for (const ci of crowdItems) {
        const q = qMap.get(ci.uid);
        if (!q) continue;
        const rec = progress.answers?.[q.uid];
        out.push({ question: q, record: rec, meta: getSafeMeta(rec), crowd: ci });
      }
      return out;
    }
    for (const q of subject.questions) {
      const rec = progress.answers?.[q.uid];
      if (!rec) continue;
      const meta = getSafeMeta(rec);
      const inBook = Boolean(rec.inWrongBook || rec.status === 'wrong' || rec.status === 'fuzzy' || meta.isGuess);
      if (!inBook) continue;
      out.push({ question: q, record: rec, meta });
    }
    return out;
  }, [subject.questions, progress.answers, isCrowdMode, crowdItems]);

  const filtered = useMemo(() => {
    if (filter === 'all') return wrongItems;
    if (filter === 'leech') return wrongItems.filter((item) => item.meta.isLeech);
    if (filter === 'guess') return wrongItems.filter((item) => item.meta.isGuess);
    return wrongItems.filter((item) => matchesTag(item.meta.errorTag, filter));
  }, [wrongItems, filter]);

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedUid(null);
      return;
    }
    if (!selectedUid || !filtered.some((i) => i.question.uid === selectedUid)) {
      setSelectedUid(filtered[0].question.uid);
    }
  }, [filtered, selectedUid]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selected = useMemo(
    () => filtered.find((i) => i.question.uid === selectedUid) ?? filtered[0] ?? null,
    [filtered, selectedUid]
  );

  const optionEntries = useMemo(() => {
    const opts = selected?.question.options;
    if (!opts) return [];
    return Object.entries(opts).sort(([a], [b]) => a.localeCompare(b));
  }, [selected]);

  return (
    <div
      className="borv-glass overflow-hidden flex flex-col"
      style={{
        background: 'var(--borv-glass-strong)',
        borderRadius: '28px',
        minHeight: '520px',
        maxHeight: '82vh',
      }}
      role="region"
      aria-label="错题本分栏视图"
    >
      {/* Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b"
        style={{ borderColor: 'var(--borv-surface-hover)' }}
      >
        <div className="flex items-center gap-2.5">
          <h2 className="text-[16px] font-bold" style={{ color: 'var(--borv-ink)' }}>
            错题本 · 分栏工作台
          </h2>
          <span
            className="px-2.5 py-0.5 rounded-full text-[11px] font-mono-tab font-bold"
            style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
          >
            {filtered.length} / {wrongItems.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭错题本分栏视图"
          className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
          style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
        >
          <X size={16} />
        </button>
      </div>

      {/* Main 14:10 split grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[14fr_10fr]">
        {/* Left Pane: Filters + Scrollable List */}
        <div
          className="flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r"
          style={{ borderColor: 'var(--borv-surface-hover)' }}
        >
          <div className="px-4 py-3 flex flex-wrap gap-1.5 border-b" style={{ borderColor: 'var(--borv-surface-hover)' }}>
            {FILTER_OPTIONS.map((opt) => {
              const active = filter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFilter(opt.key)}
                  className="px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer"
                  style={
                    active
                      ? { background: '#0000FF', color: '#FFFFFF' }
                      : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto borv-scroll p-3 space-y-2">
            {filtered.length === 0 ? (
              <div
                className="rounded-[20px] py-12 text-center text-[13px]"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-muted)' }}
              >
                当前筛选下暂无错题。
              </div>
            ) : (
              filtered.map(({ question: q, record: rec, meta, crowd }) => {
                const active = selected?.question.uid === q.uid;
                return (
                  <button
                    key={q.uid}
                    type="button"
                    onClick={() => setSelectedUid(q.uid)}
                    className="w-full text-left rounded-[18px] px-3.5 py-3 border flex flex-col gap-1.5 cursor-pointer"
                    style={{
                      background: active ? 'var(--borv-klein-soft)' : 'var(--borv-surface-subtle)',
                      borderColor: active ? 'rgba(0, 0, 255, 0.35)' : 'transparent',
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {crowd && (
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-mono-tab font-bold"
                          style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                        >
                          #{crowd.rank} · {crowd.errorRate}%
                        </span>
                      )}
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }}
                      >
                        {q.typeLabel}
                      </span>
                      {meta.isLeech && (
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                          style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                        >
                          顽固
                        </span>
                      )}
                      {meta.isGuess && (
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                          style={{ background: '#D8FF2B', color: '#0B0D14' }}
                        >
                          蒙对
                        </span>
                      )}
                      {rec?.status === 'fuzzy' && !meta.isGuess && (
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                          style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-ink)' }}
                        >
                          模糊
                        </span>
                      )}
                      <span className="ml-auto font-mono-tab text-[10.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
                        {crowd ? `${crowd.wrongUsers}/${crowd.attemptedUsers}人` : `错/练 ${rec?.attempts ?? 0}`}
                      </span>
                    </div>
                    <div className="text-[13px] font-medium line-clamp-2" style={{ color: 'var(--borv-ink)' }}>
                      {getSnippet(q.question)}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Detail & Actions */}
        <div className="flex flex-col min-h-0">
          {!selected ? (
            <div
              className="flex-1 flex items-center justify-center p-8 text-[13px]"
              style={{ color: 'var(--borv-ink-muted)' }}
            >
              请选择左侧错题查看详情
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto borv-scroll p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                    style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
                  >
                    {selected.question.typeLabel}
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>
                    {selected.question.section}
                  </span>
                </div>

                <div className="text-[15px] font-semibold leading-relaxed" style={{ color: 'var(--borv-ink)' }}>
                  <MathText text={selected.question.question} highlightTraps className="whitespace-pre-line" />
                </div>

                {optionEntries.length > 0 && (
                  <div className="space-y-1.5">
                    {optionEntries.map(([key, label]) => (
                      <div
                        key={key}
                        className="rounded-[14px] px-3 py-2 text-[13px] flex items-start gap-2"
                        style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
                      >
                        <span className="font-mono-tab font-bold" style={{ color: 'var(--borv-ink)' }}>
                          {key}.
                        </span>
                        <MathText text={label} />
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className="rounded-[18px] p-3.5 text-[13px] space-y-1"
                  style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-ink)' }}
                >
                  <div className="text-[11px] font-bold" style={{ color: 'var(--borv-emerald-text)' }}>
                    参考答案
                  </div>
                  <MathText
                    text={formatAnswerSummary(selected.question)}
                    className="whitespace-pre-line block"
                  />
                </div>

                {selected.question.mnemonic?.rhyme && (
                  <div
                    className="rounded-[18px] p-3.5 text-[12.5px]"
                    style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-ink)' }}
                  >
                    <span className="font-bold mr-1.5" style={{ color: 'var(--borv-klein-text)' }}>
                      口诀
                    </span>
                    {selected.question.mnemonic.rhyme}
                  </div>
                )}

                {selected.question.explanation && (
                  <div
                    className="rounded-[18px] p-3.5 text-[12.5px] leading-relaxed"
                    style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
                  >
                    <div className="text-[11px] font-bold mb-1" style={{ color: 'var(--borv-ink)' }}>
                      解析
                    </div>
                    <MathText text={selected.question.explanation} className="whitespace-pre-line block" />
                  </div>
                )}

                {selected.crowd && (
                  <div
                    className="rounded-[18px] px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11.5px] font-semibold"
                    style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-ink)' }}
                  >
                    <span className="font-mono-tab font-bold" style={{ color: 'var(--borv-coral-text)' }}>
                      易错 #{selected.crowd.rank} · {selected.crowd.errorRate}%（{selected.crowd.wrongUsers}/{selected.crowd.attemptedUsers}人）
                    </span>
                    {selected.crowd.topWrongOption && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono-tab font-bold" style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink)' }}>
                        最易误选 {selected.crowd.topWrongOption}
                        {typeof selected.crowd.topWrongOptionPct === 'number' ? ` ${selected.crowd.topWrongOptionPct}%` : ''}
                      </span>
                    )}
                    {selected.crowd.topErrorTag && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold" style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}>
                        错因：{CROWD_TAG_TEXT[selected.crowd.topErrorTag]}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div
                className="px-5 py-3.5 border-t flex flex-wrap items-center gap-2"
                style={{ borderColor: 'var(--borv-surface-hover)' }}
              >
                {!isCrowdMode && (
                  <button
                    type="button"
                    onClick={() => onRemoveFromWrongBook(selected.question.uid)}
                    className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full text-[12.5px] font-bold cursor-pointer"
                    style={{ background: '#D8FF2B', color: '#0B0D14' }}
                  >
                    <CheckCircle2 size={14} />
                    斩题
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onJumpQuestion(selected.question.uid)}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full text-[12.5px] font-semibold cursor-pointer"
                  style={{ background: '#0000FF', color: '#FFFFFF' }}
                >
                  <RotateCcw size={13} />
                  重做
                </button>
                <button
                  type="button"
                  onClick={() => onJumpQuestion(selected.question.uid)}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full text-[12.5px] font-semibold cursor-pointer ml-auto"
                  style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
                >
                  跳转刷题
                  <ArrowRight size={13} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
