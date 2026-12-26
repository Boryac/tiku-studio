import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Printer, X } from 'lucide-react';
import type { AnswerRecord, Question, SubjectBank, SubjectProgress } from '../types/quiz';
import { MathText } from './MathText';

export interface CheatSheetModalProps {
  open: boolean;
  onClose: () => void;
  subjects: SubjectBank[];
  activeSubjectId: string;
  getProgress: (id: string) => SubjectProgress;
}

type SectionKey = 'highRisk' | 'subjective' | 'bookmarks';

interface CheatSheetItem {
  question: Question;
  badge?: string;
}

function isGuessRecord(rec?: AnswerRecord): boolean {
  return (rec as { confidence?: string } | undefined)?.confidence === 'guess';
}

function formatAnswerLine(q: Question): string {
  if (q.kind === 'subjective') {
    return (q.answerText || q.answer || '').trim();
  }
  const raw = (q.answer || '').trim();
  if (q.options && raw) {
    const keys = raw.split(/[,，、\s]+/).filter(Boolean);
    const mapped = keys
      .map((k) => {
        const opt = q.options?.[k];
        return opt ? `${k}. ${opt}` : k;
      })
      .join('；');
    return mapped || raw;
  }
  if (q.answerText && q.answerText.trim() !== raw) {
    return `${raw}（${q.answerText.trim()}）`;
  }
  return raw;
}

export function CheatSheetModal({
  open,
  onClose,
  subjects,
  activeSubjectId,
  getProgress,
}: CheatSheetModalProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState(activeSubjectId);
  const [enabledSections, setEnabledSections] = useState<Record<SectionKey, boolean>>({
    highRisk: true,
    subjective: true,
    bookmarks: true,
  });

  useEffect(() => {
    if (open) {
      setSelectedSubjectId(activeSubjectId);
    }
  }, [open, activeSubjectId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    const onAfterPrint = () => {
      document.body.classList.remove('borv-printing');
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.classList.remove('borv-printing');
    };
  }, []);

  const subject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? subjects[0],
    [subjects, selectedSubjectId]
  );

  const progress = useMemo(
    () => (subject ? getProgress(subject.id) : { answers: {}, bookmarks: [], examHistory: [] }),
    [subject, getProgress]
  );

  const sections = useMemo(() => {
    if (!subject) {
      return { highRisk: [] as CheatSheetItem[], subjective: [] as CheatSheetItem[], bookmarks: [] as CheatSheetItem[] };
    }
    const bookmarkSet = new Set(progress.bookmarks ?? []);
    const highRisk: CheatSheetItem[] = [];
    const subjective: CheatSheetItem[] = [];
    const bookmarks: CheatSheetItem[] = [];

    for (const q of subject.questions) {
      const rec = progress.answers?.[q.uid];
      const guessed = isGuessRecord(rec);
      const isWrong = Boolean(rec?.inWrongBook || rec?.status === 'wrong' || rec?.status === 'fuzzy');
      if (isWrong || guessed) {
        const badge = isWrong && guessed ? '错题 · 蒙对' : guessed ? '蒙对' : rec?.status === 'fuzzy' ? '模糊' : '错题';
        highRisk.push({ question: q, badge });
      }
      if (q.kind === 'subjective' || q.mnemonic?.rhyme) {
        subjective.push({ question: q, badge: q.mnemonic?.rhyme ? '含口诀' : '主观题' });
      }
      if (bookmarkSet.has(q.uid)) {
        bookmarks.push({ question: q, badge: '收藏' });
      }
    }

    return { highRisk, subjective, bookmarks };
  }, [subject, progress]);

  const activeGroups = useMemo(() => {
    const groups: Array<{ key: SectionKey; title: string; items: CheatSheetItem[] }> = [];
    if (enabledSections.highRisk) {
      groups.push({ key: 'highRisk', title: '高危错题与蒙对题', items: sections.highRisk });
    }
    if (enabledSections.subjective) {
      groups.push({ key: 'subjective', title: '主观题速记口诀与采分点', items: sections.subjective });
    }
    if (enabledSections.bookmarks) {
      groups.push({ key: 'bookmarks', title: '收藏题', items: sections.bookmarks });
    }
    return groups;
  }, [enabledSections, sections]);

  const totalItems = activeGroups.reduce((acc, g) => acc + g.items.length, 0);

  const toggleSection = (key: SectionKey) => {
    setEnabledSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handlePrint = () => {
    document.body.classList.add('borv-printing');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('borv-printing');
      }, 800);
    }, 60);
  };

  if (!open || !subject) return null;

  const printDate = new Date().toLocaleDateString('zh-CN');

  const printPortal = createPortal(
    <div className="borv-print-sheet" aria-hidden="true">
      <div className="borv-print-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' }}>
          <strong style={{ fontSize: '13pt' }}>{subject.name} · 考前急救单 (A4)</strong>
          <span style={{ fontSize: '8.5pt' }}>
            共 {totalItems} 条 · {printDate}
          </span>
        </div>
      </div>

      {activeGroups.map((group) =>
        group.items.length > 0 ? (
          <section key={group.key}>
            <h2 className="borv-print-section-title">
              {group.title}（{group.items.length}）
            </h2>
            {group.items.map(({ question: q, badge }, idx) => {
              const ans = formatAnswerLine(q);
              return (
                <article key={`${group.key}-${q.uid}`} className="borv-print-item">
                  <div style={{ fontWeight: 600 }}>
                    <span>{idx + 1}. </span>
                    <MathText text={q.question} highlightTraps />
                    {badge && (
                      <span
                        style={{
                          marginLeft: '4px',
                          fontSize: '7.5pt',
                          border: '0.75px solid #000',
                          padding: '0 3px',
                        }}
                      >
                        {badge}
                      </span>
                    )}
                  </div>
                  {q.mnemonic?.rhyme && (
                    <div style={{ marginTop: '2px', fontSize: '8.5pt' }}>
                      <strong>口诀：</strong>
                      {q.mnemonic.rhyme}
                    </div>
                  )}
                  {q.mnemonic?.keywords && q.mnemonic.keywords.length > 0 && (
                    <div style={{ marginTop: '1px', fontSize: '8pt' }}>
                      <strong>采分点：</strong>
                      {q.mnemonic.keywords.join(' / ')}
                    </div>
                  )}
                  {ans && (
                    <div style={{ marginTop: '2px', fontSize: '8.5pt' }}>
                      <strong>答案：</strong>
                      <MathText text={ans} className="whitespace-pre-line" />
                    </div>
                  )}
                  {q.explanation && (
                    <div style={{ marginTop: '2px', fontSize: '8pt' }}>
                      <strong>解析：</strong>
                      <MathText text={q.explanation} className="whitespace-pre-line" />
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        ) : null
      )}
    </div>,
    document.body
  );

  return (
    <>
      {printPortal}
      <div className="borv-no-print fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
          onClick={onClose}
        />
        <div
          className="relative z-10 w-full max-w-[960px] borv-glass overflow-hidden flex flex-col"
          style={{ background: 'var(--borv-glass-strong)', borderRadius: '28px', maxHeight: '88vh' }}
          role="dialog"
          aria-modal="true"
          aria-label="考前急救单预览与打印"
        >
          {/* Header */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b"
            style={{ borderColor: 'var(--borv-surface-hover)' }}
          >
            <div>
              <h2 className="text-[17px] font-bold tracking-tight" style={{ color: 'var(--borv-ink)' }}>
                考前急救单 · A4 双栏速记
              </h2>
              <p className="text-[12px] mt-0.5" style={{ color: 'var(--borv-ink-muted)' }}>
                自动汇总高危错题、蒙对题、主观题口诀与收藏，支持黑白高密度双栏打印 / 导出 PDF
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                disabled={totalItems === 0}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full text-[13px] font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                style={{ background: '#0000FF', color: '#FFFFFF' }}
              >
                <Printer size={15} />
                打印 / 导出 PDF
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Controls */}
          <div
            className="px-5 py-3 border-b flex flex-col gap-2.5"
            style={{ borderColor: 'var(--borv-surface-hover)' }}
          >
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-semibold shrink-0" style={{ color: 'var(--borv-ink-muted)' }}>
                科目
              </span>
              {subjects.map((s) => {
                const active = s.id === subject.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSubjectId(s.id)}
                    className="px-3 py-1 rounded-full text-[12px] font-semibold shrink-0 cursor-pointer"
                    style={
                      active
                        ? { background: '#0000FF', color: '#FFFFFF' }
                        : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                    }
                  >
                    {s.shortName || s.name}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold shrink-0" style={{ color: 'var(--borv-ink-muted)' }}>
                内容模块
              </span>
              {(
                [
                  { key: 'highRisk', label: '高危错题与蒙对题', count: sections.highRisk.length },
                  { key: 'subjective', label: '主观题速记口诀与采分点', count: sections.subjective.length },
                  { key: 'bookmarks', label: '收藏题', count: sections.bookmarks.length },
                ] as const
              ).map((opt) => {
                const checked = enabledSections[opt.key];
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleSection(opt.key)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer"
                    style={
                      checked
                        ? { background: '#D8FF2B', color: '#0B0D14' }
                        : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-muted)' }
                    }
                  >
                    {checked && <Check size={12} strokeWidth={3} />}
                    <span>{opt.label}</span>
                    <span className="font-mono-tab opacity-75">{opt.count}</span>
                  </button>
                );
              })}
              <span className="ml-auto text-[12px] font-mono-tab" style={{ color: 'var(--borv-ink-secondary)' }}>
                共 {totalItems} 条
              </span>
            </div>
          </div>

          {/* Live Dual-Column Preview */}
          <div className="flex-1 overflow-y-auto borv-scroll p-4 sm:p-6">
            {totalItems === 0 ? (
              <div
                className="rounded-[24px] py-16 text-center text-[13px]"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-muted)' }}
              >
                当前筛选下暂无条目，请切换科目或开启更多模块。
              </div>
            ) : (
              <div
                className="rounded-[24px] p-5 sm:p-6 border"
                style={{
                  background: '#F7F8FA',
                  color: '#0B0D14',
                  borderColor: 'rgba(11, 13, 20, 0.08)',
                }}
              >
                <div
                  className="flex flex-wrap items-baseline justify-between gap-2 pb-3 mb-4 border-b"
                  style={{ borderColor: 'rgba(11, 13, 20, 0.16)' }}
                >
                  <div className="text-[15px] font-bold">{subject.name} · 考前急救单</div>
                  <div className="text-[11px] font-mono-tab text-[#4B5263]">
                    A4 双栏打印预览 · {totalItems} 条 · {printDate}
                  </div>
                </div>

                <div className="columns-1 md:columns-2 gap-6">
                  {activeGroups.map((group) =>
                    group.items.length > 0 ? (
                      <section key={group.key} className="mb-5">
                        <h3
                          className="text-[12px] font-bold pb-1 mb-2 border-b break-after-avoid"
                          style={{ borderColor: 'rgba(11, 13, 20, 0.22)', color: '#0000FF' }}
                        >
                          {group.title} ({group.items.length})
                        </h3>
                        <div className="space-y-2.5">
                          {group.items.map(({ question: q, badge }, idx) => {
                            const ans = formatAnswerLine(q);
                            return (
                              <article
                                key={`${group.key}-${q.uid}`}
                                className="break-inside-avoid pb-2 border-b border-dashed text-[11.5px] leading-relaxed"
                                style={{ borderColor: 'rgba(11, 13, 20, 0.14)' }}
                              >
                                <div className="font-semibold text-[#0B0D14]">
                                  <span className="font-mono-tab mr-1">{idx + 1}.</span>
                                  <MathText text={q.question} highlightTraps />
                                  {badge && (
                                    <span
                                      className="ml-1.5 inline-block px-1.5 py-0 rounded-full text-[10px] font-semibold align-middle"
                                      style={{ background: 'rgba(0, 0, 255, 0.08)', color: '#0000FF' }}
                                    >
                                      {badge}
                                    </span>
                                  )}
                                </div>
                                {q.mnemonic?.rhyme && (
                                  <div className="mt-1 text-[11px] text-[#334155]">
                                    <span className="font-semibold text-[#0B0D14]">口诀：</span>
                                    {q.mnemonic.rhyme}
                                  </div>
                                )}
                                {q.mnemonic?.keywords && q.mnemonic.keywords.length > 0 && (
                                  <div className="mt-0.5 text-[10.5px] text-[#475569]">
                                    <span className="font-semibold text-[#0B0D14]">采分点：</span>
                                    {q.mnemonic.keywords.join(' / ')}
                                  </div>
                                )}
                                {ans && (
                                  <div className="mt-1 text-[11px] text-[#1E293B]">
                                    <span className="font-semibold text-[#0B0D14]">答案：</span>
                                    <MathText text={ans} className="whitespace-pre-line" />
                                  </div>
                                )}
                                {q.explanation && (
                                  <div className="mt-1 text-[10.5px] text-[#475569]">
                                    <span className="font-semibold text-[#0B0D14]">解析：</span>
                                    <MathText text={q.explanation} className="whitespace-pre-line" />
                                  </div>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    ) : null
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
