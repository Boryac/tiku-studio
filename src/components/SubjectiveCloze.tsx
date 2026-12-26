import { useEffect, useMemo, useState } from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import { soundSynth } from '../utils/soundSynth';
import { MathText } from './MathText';

interface SubjectiveClozeProps {
  answerText: string;
  keywords: string[];
}

interface TextSegment {
  type: 'text' | 'math' | 'cloze';
  value: string;
  slotIndex?: number;
}

const MATH_DELIMITER_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;

function buildSegments(text: string, keywords: string[]): { segments: TextSegment[]; slotCount: number } {
  const unique = Array.from(
    new Set(
      keywords
        .map((k) => k.trim())
        .filter((k) => k.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  const kwRegex =
    unique.length > 0
      ? new RegExp(`(${unique.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g')
      : null;
  const matchSet = new Set(unique);

  const segments: TextSegment[] = [];
  let slotCount = 0;

  const chunks = text.split(MATH_DELIMITER_RE);
  for (let ci = 0; ci < chunks.length; ci++) {
    const chunk = chunks[ci];
    if (!chunk) continue;

    // Odd indices are captured math blocks — keep them intact and never split keywords inside.
    if (ci % 2 === 1) {
      segments.push({ type: 'math', value: chunk });
      continue;
    }

    if (!kwRegex) {
      segments.push({ type: 'text', value: chunk });
      continue;
    }

    const parts = chunk.split(kwRegex);
    for (const part of parts) {
      if (!part) continue;
      if (matchSet.has(part)) {
        segments.push({ type: 'cloze', value: part, slotIndex: slotCount });
        slotCount++;
      } else {
        segments.push({ type: 'text', value: part });
      }
    }
  }

  return { segments, slotCount };
}

export function SubjectiveCloze({ answerText, keywords }: SubjectiveClozeProps) {
  const { segments, slotCount } = useMemo(
    () => buildSegments(answerText, keywords),
    [answerText, keywords]
  );
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    setRevealed(new Set());
  }, [answerText, keywords]);

  const toggleSlot = (idx: number) => {
    soundSynth.click();
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const revealAll = () => {
    soundSynth.click();
    const all = new Set<number>();
    for (let i = 0; i < slotCount; i++) all.add(i);
    setRevealed(all);
  };

  const resetAll = () => {
    soundSynth.click();
    setRevealed(new Set());
  };

  return (
    <div
      className="p-4 rounded-[22px] flex flex-col gap-3"
      style={{
        background: 'var(--borv-surface-subtle)',
        border: '1px solid var(--borv-glass-border)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
            style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein)' }}
          >
            采分点挖空
          </span>
          <span className="text-[11.5px] font-mono-tab font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
            {revealed.size}/{slotCount}
          </span>
        </div>
        {slotCount > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={revealAll}
              className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
            >
              <Eye size={11} /> 全显
            </button>
            <button
              type="button"
              onClick={resetAll}
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }}
            >
              <RotateCcw size={11} /> 重置
            </button>
          </div>
        )}
      </div>

      {slotCount === 0 ? (
        <div className="text-[13px] flex flex-wrap gap-1.5" style={{ color: 'var(--borv-ink-secondary)' }}>
          {keywords.map((kw, i) => (
            <button
              key={i}
              type="button"
              onClick={() => toggleSlot(i)}
              className="px-3 py-1 rounded-full text-[12px] font-bold cursor-pointer"
              style={{
                background: revealed.has(i) ? 'var(--borv-emerald-soft)' : 'var(--borv-klein-soft)',
                color: revealed.has(i) ? 'var(--borv-emerald)' : 'var(--borv-klein)',
                border: '1px dashed var(--borv-klein)',
              }}
            >
              {revealed.has(i) ? <MathText text={kw} /> : `采分点 ${i + 1}`}
            </button>
          ))}
        </div>
      ) : (
        <div className="text-[14.5px] leading-relaxed whitespace-pre-line">
          {segments.map((seg, i) => {
            if (seg.type === 'math' || seg.type === 'text' || seg.slotIndex === undefined) {
              return <MathText key={i} text={seg.value} className="whitespace-pre-line" />;
            }
            const isOpen = revealed.has(seg.slotIndex);
            return (
              <button
                key={i}
                type="button"
                onClick={() => toggleSlot(seg.slotIndex!)}
                aria-label={isOpen ? `隐藏采分点 ${seg.value}` : '点击揭晓采分点'}
                className="inline-flex items-center mx-0.5 px-2 py-0.5 rounded-full text-[13px] font-bold align-baseline cursor-pointer transition-colors"
                style={{
                  background: isOpen ? 'var(--borv-emerald-soft)' : 'var(--borv-klein-soft)',
                  color: isOpen ? 'var(--borv-emerald)' : 'var(--borv-klein)',
                  border: isOpen ? '1px solid var(--borv-emerald)' : '1px dashed var(--borv-klein)',
                }}
              >
                {isOpen ? <MathText text={seg.value} /> : `___${seg.slotIndex + 1}___`}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
