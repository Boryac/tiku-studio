import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Lightbulb, RotateCcw } from 'lucide-react';
import { soundSynth } from '../utils/soundSynth';
import { MathText } from './MathText';

interface SubjectiveClozeProps {
  answerText: string;
  keywords: string[];
}

interface TextSegment {
  type: 'text' | 'math' | 'cloze';
  value: string;
  hint?: string;
  slotIndex?: number;
}

// Match cue-aware Logseq clozes OR immutable math blocks in one pass so math inside
// a cloze (e.g. `{{cloze $x^2$ \\ 平方项}}`) is never torn apart.
const TOKEN_RE =
  /(\{\{cloze\s+[\s\S]+?\}\}|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;
const MATH_ONLY_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;

function splitClozeInner(rawInner: string): { answer: string; hint?: string } {
  const inner = rawInner.trim();
  // Find the last `\\` that is outside any math block so LaTeX matrix row breaks stay intact.
  const mathRanges: Array<[number, number]> = [];
  MATH_ONLY_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MATH_ONLY_RE.exec(inner)) !== null) {
    mathRanges.push([m.index, m.index + m[0].length]);
  }
  const inMath = (pos: number) => mathRanges.some(([s, e]) => pos >= s && pos < e);

  let splitIdx = -1;
  let searchFrom = inner.length;
  while (searchFrom >= 0) {
    const idx = inner.lastIndexOf('\\\\', searchFrom);
    if (idx === -1) break;
    if (!inMath(idx)) {
      splitIdx = idx;
      break;
    }
    searchFrom = idx - 1;
  }

  if (splitIdx === -1) {
    return { answer: inner };
  }
  const answer = inner.slice(0, splitIdx).trim();
  const hint = inner.slice(splitIdx + 2).trim();
  return hint ? { answer, hint } : { answer };
}

function buildSegments(
  text: string,
  keywords: string[]
): { segments: TextSegment[]; slotCount: number; hasHints: boolean } {
  const hasExplicitCloze = /\{\{cloze\s+[\s\S]+?\}\}/.test(text);
  const unique = Array.from(
    new Set(
      keywords
        .map((k) => k.trim())
        .filter((k) => k.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  const kwRegex =
    !hasExplicitCloze && unique.length > 0
      ? new RegExp(`(${unique.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g')
      : null;
  const matchSet = new Set(unique);

  const segments: TextSegment[] = [];
  let slotCount = 0;
  let hasHints = false;

  const chunks = text.split(TOKEN_RE);
  for (let ci = 0; ci < chunks.length; ci++) {
    const chunk = chunks[ci];
    if (!chunk) continue;

    if (ci % 2 === 1) {
      if (chunk.startsWith('{{cloze') && chunk.endsWith('}}')) {
        const inner = chunk.slice('{{cloze'.length, -2);
        const { answer, hint } = splitClozeInner(inner);
        if (hint) hasHints = true;
        segments.push({ type: 'cloze', value: answer, hint, slotIndex: slotCount });
        slotCount++;
      } else {
        segments.push({ type: 'math', value: chunk });
      }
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

  return { segments, slotCount, hasHints };
}

// Slot state: 0 = masked, 1 = hint shown, 2 = fully revealed
type RevealLevel = 0 | 1 | 2;

export function SubjectiveCloze({ answerText, keywords }: SubjectiveClozeProps) {
  const { segments, slotCount, hasHints } = useMemo(
    () => buildSegments(answerText, keywords),
    [answerText, keywords]
  );
  const [levels, setLevels] = useState<Record<number, RevealLevel>>({});

  useEffect(() => {
    setLevels({});
  }, [answerText, keywords]);

  const effectiveSlotCount = slotCount > 0 ? slotCount : keywords.length;
  const revealedCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < effectiveSlotCount; i++) {
      if ((levels[i] ?? 0) === 2) count++;
    }
    return count;
  }, [levels, effectiveSlotCount]);

  const cycleSlot = (idx: number, hasHint: boolean) => {
    soundSynth.click();
    setLevels((prev) => {
      const cur = prev[idx] ?? 0;
      const next: RevealLevel = hasHint ? (cur === 0 ? 1 : cur === 1 ? 2 : 0) : cur === 2 ? 0 : 2;
      return { ...prev, [idx]: next };
    });
  };

  const setAllLevel = (target: RevealLevel) => {
    soundSynth.click();
    if (target === 0) {
      setLevels({});
      return;
    }
    const next: Record<number, RevealLevel> = {};
    for (let i = 0; i < effectiveSlotCount; i++) {
      next[i] = target;
    }
    setLevels(next);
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
            style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
          >
            采分点挖空
          </span>
          <span className="text-[11.5px] font-mono-tab font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
            {revealedCount}/{effectiveSlotCount}
          </span>
        </div>

        {effectiveSlotCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {hasHints ? (
              <>
                <button
                  type="button"
                  onClick={() => setAllLevel(0)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }}
                >
                  <EyeOff size={11} /> 1. 遮罩
                </button>
                <button
                  type="button"
                  onClick={() => setAllLevel(1)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-ink)' }}
                >
                  <Lightbulb size={11} /> 2. 提示
                </button>
                <button
                  type="button"
                  onClick={() => setAllLevel(2)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                >
                  <Eye size={11} /> 3. 全显
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAllLevel(2)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                >
                  <Eye size={11} /> 全显
                </button>
                <button
                  type="button"
                  onClick={() => setAllLevel(0)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }}
                >
                  <RotateCcw size={11} /> 重置
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {slotCount === 0 ? (
        <div className="text-[13px] flex flex-wrap gap-1.5" style={{ color: 'var(--borv-ink-secondary)' }}>
          {keywords.map((kw, i) => {
            const isOpen = (levels[i] ?? 0) === 2;
            return (
              <button
                key={i}
                type="button"
                onClick={() => cycleSlot(i, false)}
                className="px-3 py-1 rounded-full text-[12px] font-bold cursor-pointer"
                style={{
                  background: isOpen ? 'var(--borv-emerald-soft)' : 'var(--borv-klein-soft)',
                  color: isOpen ? 'var(--borv-emerald-text)' : 'var(--borv-klein-text)',
                  border: '1px dashed var(--borv-klein)',
                }}
              >
                {isOpen ? <MathText text={kw} /> : `采分点 ${i + 1}`}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="text-[14.5px] leading-relaxed whitespace-pre-line">
          {segments.map((seg, i) => {
            if (seg.type === 'math' || seg.type === 'text' || seg.slotIndex === undefined) {
              return <MathText key={i} text={seg.value} className="whitespace-pre-line" />;
            }
            const level = levels[seg.slotIndex] ?? 0;
            const isOpen = level === 2;
            const isHint = level === 1 && Boolean(seg.hint);
            return (
              <button
                key={i}
                type="button"
                onClick={() => cycleSlot(seg.slotIndex!, Boolean(seg.hint))}
                aria-label={
                  isOpen
                    ? `隐藏采分点 ${seg.value}`
                    : isHint
                      ? `点击揭晓答案（提示：${seg.hint}）`
                      : seg.hint
                        ? '点击查看提示'
                        : '点击揭晓采分点'
                }
                className="inline-flex items-center gap-1 mx-0.5 px-2.5 py-0.5 rounded-full text-[13px] font-bold align-baseline cursor-pointer transition-colors"
                style={
                  isOpen
                    ? {
                        background: 'var(--borv-emerald-soft)',
                        color: 'var(--borv-emerald-text)',
                        border: '1px solid var(--borv-emerald)',
                      }
                    : isHint
                      ? {
                          background: 'var(--borv-amber-soft)',
                          color: 'var(--borv-ink)',
                          border: '1px dashed var(--borv-amber)',
                        }
                      : {
                          background: 'var(--borv-klein-soft)',
                          color: 'var(--borv-klein-text)',
                          border: '1px dashed var(--borv-klein)',
                        }
                }
              >
                {isOpen ? (
                  <MathText text={seg.value} />
                ) : isHint ? (
                  <>
                    <Lightbulb size={11} />
                    <span>提示：{seg.hint}</span>
                  </>
                ) : (
                  `___${seg.slotIndex + 1}___`
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
