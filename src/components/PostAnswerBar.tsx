import { useState } from 'react';
import { AlertTriangle, MoreHorizontal } from 'lucide-react';
import type { AnswerRecord } from '../types/quiz';
import { soundSynth } from '../utils/soundSynth';

export interface PostAnswerBarProps {
  record: AnswerRecord;
  askConfidence?: boolean;
  onPatchMeta: (patch: {
    confidence?: 'sure' | 'vague' | 'guess';
    errorTag?: 'concept' | 'formula' | 'misread' | 'careless';
  }) => void;
}

const CONFIDENCE_OPTIONS: Array<{
  value: 'sure' | 'vague' | 'guess';
  label: string;
  activeBg: string;
  activeColor: string;
}> = [
  { value: 'sure', label: '秒懂', activeBg: 'var(--borv-emerald)', activeColor: '#FFFFFF' },
  { value: 'vague', label: '模糊', activeBg: 'var(--borv-amber)', activeColor: '#0B0D14' },
  { value: 'guess', label: '蒙的', activeBg: 'var(--borv-coral)', activeColor: '#FFFFFF' },
];

const ERROR_TAGS: Array<{
  value: 'concept' | 'formula' | 'misread' | 'careless';
  label: string;
}> = [
  { value: 'concept', label: '概念' },
  { value: 'formula', label: '公式' },
  { value: 'misread', label: '审题' },
  { value: 'careless', label: '手滑' },
];

export function PostAnswerBar({ record, askConfidence = true, onPatchMeta }: PostAnswerBarProps) {
  const [expanded, setExpanded] = useState(false);
  const showConfidence = askConfidence !== false;
  const showErrorTags = record.status === 'wrong';

  if (!showConfidence && !showErrorTags) return null;

  const isHiddenWrong = record.status === 'correct' && record.confidence === 'guess';

  return (
    <div
      className="pt-2.5 border-t flex flex-wrap items-center gap-1.5"
      style={{ borderColor: 'var(--borv-surface-hover)' }}
    >
      {showConfidence && !showErrorTags && (
        <>
          {!expanded ? (
            <>
              <button
                type="button"
                onClick={() => {
                  soundSynth.click();
                  onPatchMeta({ confidence: 'guess' });
                }}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors"
                style={{
                  background: isHiddenWrong ? 'var(--borv-coral)' : 'var(--borv-glass-strong)',
                  color: isHiddenWrong ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                  border: isHiddenWrong ? '1px solid transparent' : '1px solid var(--borv-glass-border)',
                }}
              >
                蒙对
              </button>
              <button
                type="button"
                aria-label="更多把握度选项"
                title="更多把握度"
                onClick={() => {
                  soundSynth.click();
                  setExpanded(true);
                }}
                className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                style={{
                  background: 'var(--borv-glass-strong)',
                  color: 'var(--borv-ink-muted)',
                  border: '1px solid var(--borv-glass-border)',
                }}
              >
                <MoreHorizontal size={13} />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              {CONFIDENCE_OPTIONS.map((opt) => {
                const active = record.confidence === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      soundSynth.click();
                      onPatchMeta({ confidence: opt.value });
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors"
                    style={{
                      background: active ? opt.activeBg : 'var(--borv-glass-strong)',
                      color: active ? opt.activeColor : 'var(--borv-ink-secondary)',
                      border: active ? '1px solid transparent' : '1px solid var(--borv-glass-border)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
          {isHiddenWrong && (
            <span
              className="px-2 py-0.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1"
              style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
            >
              <AlertTriangle size={11} /> 隐性错题
            </span>
          )}
        </>
      )}

      {showErrorTags && (
        <>
          <span className="text-[11px] font-semibold mr-0.5" style={{ color: 'var(--borv-ink-muted)' }}>
            错因
          </span>
          {ERROR_TAGS.map((tag) => {
            const active = record.errorTag === tag.value;
            return (
              <button
                key={tag.value}
                type="button"
                onClick={() => {
                  soundSynth.click();
                  onPatchMeta({ errorTag: tag.value });
                }}
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors"
                style={{
                  background: active ? 'var(--borv-lime)' : 'var(--borv-glass-strong)',
                  color: active ? '#0B0D14' : 'var(--borv-ink-secondary)',
                  border: active ? '1px solid transparent' : '1px solid var(--borv-glass-border)',
                }}
              >
                {tag.label}
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}
