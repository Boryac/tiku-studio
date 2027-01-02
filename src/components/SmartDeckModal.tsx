import { useEffect, useMemo, useState } from 'react';
import { Flame, Layers, Play, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { containsEmoji, EMOJI_VALIDATION_MESSAGE } from '../utils/emoji';
import type { Question, QuestionKind, SmartDeckFilter, SubjectBank, SubjectProgress } from '../types/quiz';
import { buildSmartDeckQuestions, PRESET_SMART_DECKS } from '../utils/smartDeck';

export interface SmartDeckModalProps {
  open: boolean;
  onClose: () => void;
  subject: SubjectBank;
  progress: SubjectProgress;
  rolloverHour?: number;
  onStartDeck: (filter: SmartDeckFilter, questions: Question[]) => void;
  onSaveDeck: (deck: SmartDeckFilter) => void;
  onDeleteDeck: (deckId: string) => void;
}

const KIND_OPTIONS: Array<{ key: QuestionKind; label: string }> = [
  { key: 'single', label: '单选' },
  { key: 'multiple', label: '多选' },
  { key: 'judge', label: '判断' },
  { key: 'fill', label: '填空' },
  { key: 'subjective', label: '主观' },
];

const ERROR_TAG_OPTIONS: Array<{ key: 'concept' | 'formula' | 'misread' | 'careless'; label: string }> = [
  { key: 'concept', label: '概念混淆' },
  { key: 'formula', label: '公式记反' },
  { key: 'misread', label: '审题漏词' },
  { key: 'careless', label: '粗心手滑' },
];

export function SmartDeckModal({
  open,
  onClose,
  subject,
  progress,
  rolloverHour = 4,
  onStartDeck,
  onSaveDeck,
  onDeleteDeck,
}: SmartDeckModalProps) {
  const [name, setName] = useState('');
  const [kinds, setKinds] = useState<QuestionKind[]>([]);
  const [onlyLeech, setOnlyLeech] = useState(false);
  const [onlyHiddenGuess, setOnlyHiddenGuess] = useState(false);
  const [errorTags, setErrorTags] = useState<Array<'concept' | 'formula' | 'misread' | 'careless'>>([]);
  const [recentDays, setRecentDays] = useState<string>('');
  const [cramMode, setCramMode] = useState(true);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const savedDecks = progress.smartDecks ?? [];

  const customFilter: SmartDeckFilter = useMemo(() => {
    const days = Number(recentDays);
    return {
      id: `deck-${Date.now()}`,
      name: name.trim() || '自定义卡组',
      subjectId: subject.id,
      kinds: kinds.length > 0 ? kinds : undefined,
      onlyLeech: onlyLeech || undefined,
      onlyHiddenGuess: onlyHiddenGuess || undefined,
      errorTags: errorTags.length > 0 ? errorTags : undefined,
      recentDays: Number.isFinite(days) && days > 0 ? Math.round(days) : undefined,
      cramMode,
    };
  }, [name, subject.id, kinds, onlyLeech, onlyHiddenGuess, errorTags, recentDays, cramMode]);

  const customQuestions = useMemo(
    () => buildSmartDeckQuestions(subject, progress, customFilter, rolloverHour),
    [subject, progress, customFilter, rolloverHour]
  );

  const presetEntries = useMemo(
    () =>
      PRESET_SMART_DECKS.map((filter) => ({
        filter,
        questions: buildSmartDeckQuestions(subject, progress, filter, rolloverHour),
      })),
    [subject, progress, rolloverHour]
  );

  const savedEntries = useMemo(
    () =>
      savedDecks.map((filter) => ({
        filter,
        questions: buildSmartDeckQuestions(subject, progress, filter, rolloverHour),
      })),
    [savedDecks, subject, progress, rolloverHour]
  );

  const toggleKind = (kind: QuestionKind) => {
    setKinds((prev) => (prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]));
  };

  const toggleErrorTag = (tag: 'concept' | 'formula' | 'misread' | 'careless') => {
    setErrorTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSave = () => {
    if (containsEmoji(name)) { toast.error(EMOJI_VALIDATION_MESSAGE); return; }
    const saved: SmartDeckFilter = {
      ...customFilter,
      id: `deck-${Date.now()}`,
      name: name.trim() || `自定义 ${savedDecks.length + 1}`,
    };
    onSaveDeck(saved);
    setName('');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
        onClick={onClose}
      />
      <div
        className="relative z-10 w-full max-w-[760px] borv-glass overflow-hidden flex flex-col"
        style={{ background: 'var(--borv-glass-strong)', borderRadius: '28px', maxHeight: '88vh' }}
        role="dialog"
        aria-modal="true"
        aria-label="智能动态卡组"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-4 border-b"
          style={{ borderColor: 'var(--borv-surface-hover)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center"
              style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
            >
              <Layers size={18} />
            </div>
            <div>
              <h2 className="text-[16px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                智能卡组
              </h2>
              <p className="text-[11.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
                {subject.name} · 动态筛选 / 无损突击 Cram
              </p>
            </div>
          </div>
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

        <div className="flex-1 overflow-y-auto borv-scroll p-5 space-y-5">
          {/* Presets */}
          <section className="space-y-2.5">
            <div className="text-[12px] font-bold" style={{ color: 'var(--borv-ink-secondary)' }}>
              预设卡组
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {presetEntries.map(({ filter, questions }) => (
                <button
                  key={filter.id}
                  type="button"
                  disabled={questions.length === 0}
                  onClick={() => {
                    onStartDeck(filter, questions);
                    onClose();
                  }}
                  className="text-left rounded-[20px] px-4 py-3 border flex items-center justify-between gap-3 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    background: 'var(--borv-surface-subtle)',
                    borderColor: 'var(--borv-surface-hover)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold truncate" style={{ color: 'var(--borv-ink)' }}>
                      {filter.name}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="font-mono-tab text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>
                        {questions.length} 题
                      </span>
                      {filter.cramMode && (
                        <span
                          className="px-2 py-0 rounded-full text-[10px] font-bold"
                          style={{ background: '#D8FF2B', color: '#0B0D14' }}
                        >
                          Cram
                        </span>
                      )}
                    </div>
                  </div>
                  <Play size={15} style={{ color: 'var(--borv-klein-text)' }} className="shrink-0" />
                </button>
              ))}
            </div>
          </section>

          {/* Saved custom decks */}
          {savedEntries.length > 0 && (
            <section className="space-y-2.5">
              <div className="text-[12px] font-bold" style={{ color: 'var(--borv-ink-secondary)' }}>
                我的卡组
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {savedEntries.map(({ filter, questions }) => (
                  <div
                    key={filter.id}
                    className="rounded-[20px] px-4 py-3 border flex items-center justify-between gap-2"
                    style={{
                      background: 'var(--borv-surface-subtle)',
                      borderColor: 'var(--borv-surface-hover)',
                    }}
                  >
                    <button
                      type="button"
                      disabled={questions.length === 0}
                      onClick={() => {
                        onStartDeck(filter, questions);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <div className="text-[13.5px] font-semibold truncate" style={{ color: 'var(--borv-ink)' }}>
                        {filter.name}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="font-mono-tab text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>
                          {questions.length} 题
                        </span>
                        {filter.cramMode && (
                          <span
                            className="px-2 py-0 rounded-full text-[10px] font-bold"
                            style={{ background: '#D8FF2B', color: '#0B0D14' }}
                          >
                            Cram
                          </span>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDeck(filter.id)}
                      aria-label={`删除 ${filter.name}`}
                      className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                      style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Custom builder */}
          <section
            className="rounded-[24px] p-4 border space-y-3.5"
            style={{
              background: 'var(--borv-surface-subtle)',
              borderColor: 'var(--borv-surface-hover)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-[13px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                自定义筛选
              </div>
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-mono-tab font-bold"
                style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
              >
                命中 {customQuestions.length} 题
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  if (containsEmoji(e.target.value)) { toast.error(EMOJI_VALIDATION_MESSAGE); return; }
                  setName(e.target.value);
                }}
                placeholder="卡组名称（如：考前公式突击）"
                className="h-9 px-3.5 rounded-full text-[13px] border outline-none"
                style={{
                  background: 'var(--borv-glass-strong)',
                  borderColor: 'var(--borv-surface-hover)',
                  color: 'var(--borv-ink)',
                }}
              />
              <input
                type="number"
                min={1}
                max={365}
                value={recentDays}
                onChange={(e) => setRecentDays(e.target.value)}
                placeholder="近 N 天（可选）"
                className="h-9 px-3.5 rounded-full text-[13px] border outline-none font-mono-tab"
                style={{
                  background: 'var(--borv-glass-strong)',
                  borderColor: 'var(--borv-surface-hover)',
                  color: 'var(--borv-ink)',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--borv-ink-muted)' }}>
                题型
              </span>
              {KIND_OPTIONS.map((opt) => {
                const active = kinds.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleKind(opt.key)}
                    className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer"
                    style={
                      active
                        ? { background: '#0000FF', color: '#FFFFFF' }
                        : { background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--borv-ink-muted)' }}>
                错因
              </span>
              {ERROR_TAG_OPTIONS.map((opt) => {
                const active = errorTags.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleErrorTag(opt.key)}
                    className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer"
                    style={
                      active
                        ? { background: '#0000FF', color: '#FFFFFF' }
                        : { background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyLeech((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer"
                style={
                  onlyLeech
                    ? { background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }
                    : { background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }
                }
              >
                <Flame size={12} /> 仅顽固
              </button>
              <button
                type="button"
                onClick={() => setOnlyHiddenGuess((v) => !v)}
                className="px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer"
                style={
                  onlyHiddenGuess
                    ? { background: '#D8FF2B', color: '#0B0D14' }
                    : { background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }
                }
              >
                仅蒙对
              </button>
              <button
                type="button"
                onClick={() => setCramMode((v) => !v)}
                className="px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer"
                style={
                  cramMode
                    ? { background: '#D8FF2B', color: '#0B0D14' }
                    : { background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }
                }
              >
                无损突击 Cram{cramMode ? '（不改排期）' : ''}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={customQuestions.length === 0}
                onClick={() => {
                  onStartDeck(customFilter, customQuestions);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-5 h-9 rounded-full text-[12.5px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: '#0000FF', color: '#FFFFFF' }}
              >
                <Play size={13} /> 立即开始
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full text-[12.5px] font-semibold cursor-pointer"
                style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink)' }}
              >
                <Plus size={14} /> 保存卡组
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
