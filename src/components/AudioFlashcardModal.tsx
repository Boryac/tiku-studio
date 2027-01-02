import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { stripEmoji } from '../utils/emoji';
import { Headphones, Pause, Play, SkipBack, SkipForward, Volume2, X } from 'lucide-react';
import type { Question, SubjectBank, SubjectProgress } from '../types/quiz';
import { MathText } from './MathText';

export interface AudioFlashcardModalProps {
  open: boolean;
  onClose: () => void;
  subject: SubjectBank;
  progress: SubjectProgress;
}

type AudioSource = 'subjective' | 'wrong' | 'bookmark' | 'all';
type SpeechPhase = 'idle' | 'stem' | 'pause' | 'mnemonic' | 'answer' | 'done';

const RATES = [0.9, 1.0, 1.25, 1.5, 1.75] as const;
const PAUSES = [2, 4, 6] as const;

const PHASE_LABELS: Record<SpeechPhase, string> = {
  idle: '准备就绪',
  stem: '朗读题干',
  pause: '思考停顿中',
  mnemonic: '朗读口诀',
  answer: '朗读答案',
  done: '本轮播放完毕',
};

function stripLatexForSpeech(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\$\$([\s\S]+?)\$\$/g, '$1')
    .replace(/\$([^$\n]+?)\$/g, '$1')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1 除以 $2')
    .replace(/\\sqrt\{([^{}]+)\}/g, '根号 $1')
    .replace(/\\leq|\\le/g, '小于等于')
    .replace(/\\geq|\\ge/g, '大于等于')
    .replace(/\\neq|\\ne/g, '不等于')
    .replace(/\\approx/g, '约等于')
    .replace(/\\times/g, '乘以')
    .replace(/\\div/g, '除以')
    .replace(/\\pm/g, '正负')
    .replace(/\\infty/g, '无穷')
    .replace(/\\sum/g, '求和')
    .replace(/\\int/g, '积分')
    .replace(/\\alpha/g, '阿尔法')
    .replace(/\\beta/g, '贝塔')
    .replace(/\\gamma/g, '伽马')
    .replace(/\\delta/g, '德尔塔')
    .replace(/\\theta/g, '西塔')
    .replace(/\\lambda/g, '兰姆达')
    .replace(/\\pi/g, '派')
    .replace(/\\sigma/g, '西格玛')
    .replace(/\\omega/g, '欧米伽')
    .replace(/\\rightarrow|\\to/g, '趋近于')
    .replace(/\\cdot/g, '点乘')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}^_\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveAnswerSpeech(q: Question): string {
  if (q.kind === 'subjective') {
    return stripLatexForSpeech(q.answerText || q.answer || '');
  }
  const raw = (q.answer || '').trim();
  if (q.options && raw) {
    const keys = raw.split(/[,，、\s]+/).filter(Boolean);
    const parts = keys.map((k) => {
      const opt = q.options?.[k];
      return opt ? `${k}，${stripLatexForSpeech(opt)}` : k;
    });
    if (parts.length > 0) return parts.join('；');
  }
  return stripLatexForSpeech(q.answerText || raw);
}

function pickZhVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((v) => v.lang.toLowerCase() === 'zh-cn') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('zh-')) ||
    null
  );
}

export function AudioFlashcardModal({
  open,
  onClose,
  subject,
  progress,
}: AudioFlashcardModalProps) {
  const [source, setSource] = useState<AudioSource>('subjective');
  const [rate, setRate] = useState<number>(1.0);
  const [pauseSec, setPauseSec] = useState<number>(4);
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [phase, setPhase] = useState<SpeechPhase>('idle');
  const [voiceName, setVoiceName] = useState<string>('');

  const timerRef = useRef<number | null>(null);
  const sessionRef = useRef(0);
  const playingRef = useRef(false);
  const rateRef = useRef(rate);
  const pauseRef = useRef(pauseSec);
  const indexRef = useRef(index);

  rateRef.current = rate;
  pauseRef.current = pauseSec;
  indexRef.current = index;
  playingRef.current = isPlaying;

  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const pools = useMemo(() => {
    const bookmarkSet = new Set(progress.bookmarks ?? []);
    const subjective = subject.questions.filter((q) => q.kind === 'subjective');
    const wrong = subject.questions.filter((q) => {
      const rec = progress.answers?.[q.uid];
      return Boolean(rec?.inWrongBook || rec?.status === 'wrong' || rec?.status === 'fuzzy');
    });
    const bookmark = subject.questions.filter((q) => bookmarkSet.has(q.uid));
    return {
      subjective,
      wrong,
      bookmark,
      all: subject.questions,
    };
  }, [subject, progress]);

  const queue = pools[source];
  const current = queue[index] ?? null;
  const queueRef = useRef(queue);
  queueRef.current = queue;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopSpeech = useCallback(() => {
    sessionRef.current += 1;
    clearTimer();
    if (speechSupported) {
      window.speechSynthesis.cancel();
    }
  }, [clearTimer, speechSupported]);

  const playCard = useCallback(
    (cardIndex: number) => {
      if (!speechSupported) return;
      const list = queueRef.current;
      if (cardIndex < 0 || cardIndex >= list.length) {
        setIsPlaying(false);
        setPhase('done');
        return;
      }

      stopSpeech();
      const mySession = sessionRef.current;
      const card = list[cardIndex];
      setIndex(cardIndex);
      setIsPlaying(true);

      const speakText = (text: string, onEnd: () => void) => {
        if (sessionRef.current !== mySession) return;
        const cleaned = stripEmoji(text).trim();
        if (!cleaned) {
          onEnd();
          return;
        }
        const utter = new SpeechSynthesisUtterance(cleaned);
        utter.lang = 'zh-CN';
        utter.rate = rateRef.current;
        const zh = pickZhVoice();
        if (zh) utter.voice = zh;
        utter.onend = () => {
          if (sessionRef.current === mySession) onEnd();
        };
        utter.onerror = () => {
          if (sessionRef.current === mySession) onEnd();
        };
        window.speechSynthesis.speak(utter);
      };

      const stemSpeech = `第 ${cardIndex + 1} 题。${stripLatexForSpeech(card.question)}`;
      const rhymeSpeech = card.mnemonic?.rhyme ? `速记口诀：${stripLatexForSpeech(card.mnemonic.rhyme)}` : '';
      const answerSpeech = resolveAnswerSpeech(card);

      setPhase('stem');
      speakText(stemSpeech, () => {
        setPhase('pause');
        timerRef.current = window.setTimeout(() => {
          if (sessionRef.current !== mySession) return;
          const afterMnemonic = () => {
            setPhase('answer');
            const ansLine = answerSpeech ? `参考答案：${answerSpeech}` : '暂无参考答案。';
            speakText(ansLine, () => {
              timerRef.current = window.setTimeout(() => {
                if (sessionRef.current !== mySession) return;
                if (cardIndex + 1 < queueRef.current.length) {
                  playCard(cardIndex + 1);
                } else {
                  setIsPlaying(false);
                  setPhase('done');
                }
              }, 1100);
            });
          };

          if (rhymeSpeech) {
            setPhase('mnemonic');
            speakText(rhymeSpeech, afterMnemonic);
          } else {
            afterMnemonic();
          }
        }, pauseRef.current * 1000);
      });
    },
    [speechSupported, stopSpeech]
  );

  const handlePause = useCallback(() => {
    stopSpeech();
    setIsPlaying(false);
    setPhase('idle');
  }, [stopSpeech]);

  const handleTogglePlay = useCallback(() => {
    if (!queue.length) return;
    if (isPlaying) {
      handlePause();
    } else {
      const startIdx = phase === 'done' ? 0 : index;
      playCard(startIdx);
    }
  }, [queue.length, isPlaying, handlePause, phase, index, playCard]);

  const handlePrev = useCallback(() => {
    if (!queue.length) return;
    const prevIdx = Math.max(0, index - 1);
    if (playingRef.current) {
      playCard(prevIdx);
    } else {
      stopSpeech();
      setIndex(prevIdx);
      setPhase('idle');
    }
  }, [queue.length, index, playCard, stopSpeech]);

  const handleNext = useCallback(() => {
    if (!queue.length) return;
    const nextIdx = Math.min(queue.length - 1, index + 1);
    if (playingRef.current) {
      playCard(nextIdx);
    } else {
      stopSpeech();
      setIndex(nextIdx);
      setPhase('idle');
    }
  }, [queue.length, index, playCard, stopSpeech]);

  useEffect(() => {
    if (!open) {
      stopSpeech();
      setIsPlaying(false);
      setPhase('idle');
      return;
    }
    if (!speechSupported) return;
    const updateVoice = () => {
      const v = pickZhVoice();
      setVoiceName(v?.name ?? '');
    };
    updateVoice();
    window.speechSynthesis.addEventListener?.('voiceschanged', updateVoice);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', updateVoice);
      stopSpeech();
    };
  }, [open, speechSupported, stopSpeech]);

  useEffect(() => {
    if (!open) return;
    stopSpeech();
    setIsPlaying(false);
    setPhase('idle');
    setIndex(0);
  }, [source, subject.id, open, stopSpeech]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === ' ' && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, handleTogglePlay]);

  useEffect(() => {
    if (!open || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      if (current && typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: stripEmoji(stripLatexForSpeech(current.question)).slice(0, 60) || '语音闪卡',
          artist: stripEmoji(subject.name),
          album: `题库听背 · ${index + 1}/${queue.length}`,
        });
      }
      ms.playbackState = isPlaying ? 'playing' : 'paused';
      ms.setActionHandler('play', () => playCard(indexRef.current));
      ms.setActionHandler('pause', () => handlePause());
      ms.setActionHandler('previoustrack', () => handlePrev());
      ms.setActionHandler('nexttrack', () => handleNext());
    } catch {
      // ignore unsupported MediaSession handlers
    }
    return () => {
      try {
        ms.setActionHandler('play', null);
        ms.setActionHandler('pause', null);
        ms.setActionHandler('previoustrack', null);
        ms.setActionHandler('nexttrack', null);
      } catch {
        // ignore cleanup error
      }
    };
  }, [open, current, subject.name, index, queue.length, isPlaying, playCard, handlePause, handlePrev, handleNext]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
        onClick={onClose}
      />
      <div
        className="relative z-10 w-full max-w-[680px] borv-glass overflow-hidden flex flex-col"
        style={{ background: 'var(--borv-glass-strong)', borderRadius: '28px', maxHeight: '86vh' }}
        role="dialog"
        aria-modal="true"
        aria-label="语音闪卡听背"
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
              <Headphones size={18} />
            </div>
            <div>
              <h2 className="text-[16px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                语音闪卡听背
              </h2>
              <p className="text-[11.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
                {subject.name} · 支持锁屏/耳机切题{voiceName ? ` · ${voiceName}` : ''}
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

        {/* Settings */}
        <div
          className="px-5 py-3 border-b flex flex-col gap-2.5"
          style={{ borderColor: 'var(--borv-surface-hover)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold mr-1" style={{ color: 'var(--borv-ink-muted)' }}>
              音源
            </span>
            {(
              [
                { key: 'subjective', label: '主观题', count: pools.subjective.length },
                { key: 'wrong', label: '错题本', count: pools.wrong.length },
                { key: 'bookmark', label: '收藏', count: pools.bookmark.length },
                { key: 'all', label: '全部', count: pools.all.length },
              ] as const
            ).map((opt) => {
              const active = source === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSource(opt.key)}
                  className="px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer inline-flex items-center gap-1"
                  style={
                    active
                      ? { background: '#0000FF', color: '#FFFFFF' }
                      : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                  }
                >
                  {opt.label}
                  <span className="font-mono-tab opacity-75">{opt.count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
                语速
              </span>
              {RATES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRate(r)}
                  className="px-2 py-0.5 rounded-full text-[11px] font-mono-tab font-semibold cursor-pointer"
                  style={
                    rate === r
                      ? { background: '#D8FF2B', color: '#0B0D14' }
                      : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                  }
                >
                  {r}x
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
                停顿
              </span>
              {PAUSES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPauseSec(p)}
                  className="px-2 py-0.5 rounded-full text-[11px] font-mono-tab font-semibold cursor-pointer"
                  style={
                    pauseSec === p
                      ? { background: '#D8FF2B', color: '#0B0D14' }
                      : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                  }
                >
                  {p}s
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto borv-scroll p-5">
          {!speechSupported ? (
            <div
              className="rounded-[24px] p-8 text-center text-[13px]"
              style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-ink)' }}
            >
              当前浏览器不支持 Web Speech API (`speechSynthesis`)，请改用 Chrome / Edge / Safari 体验。
            </div>
          ) : !current ? (
            <div
              className="rounded-[24px] p-12 text-center text-[13px]"
              style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-muted)' }}
            >
              当前题源为空，请切换其他题源。
            </div>
          ) : (
            <div
              className="rounded-[24px] p-5 border flex flex-col gap-4"
              style={{
                background: 'var(--borv-surface-subtle)',
                borderColor: 'var(--borv-surface-hover)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold"
                  style={
                    phase === 'pause'
                      ? { background: '#D8FF2B', color: '#0B0D14' }
                      : isPlaying
                        ? { background: '#0000FF', color: '#FFFFFF' }
                        : { background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }
                  }
                >
                  <Volume2 size={12} />
                  {PHASE_LABELS[phase]}
                </span>
                <span className="font-mono-tab text-[12px] font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
                  {index + 1} / {queue.length}
                </span>
              </div>

              <div className="text-[15.5px] font-semibold leading-relaxed" style={{ color: 'var(--borv-ink)' }}>
                <MathText text={current.question} highlightTraps />
              </div>

              {current.mnemonic?.rhyme && (
                <div
                  className="rounded-[18px] px-4 py-2.5 text-[12.5px]"
                  style={{
                    background: 'var(--borv-klein-soft)',
                    color: 'var(--borv-ink)',
                  }}
                >
                  <span className="font-bold mr-1.5" style={{ color: 'var(--borv-klein-text)' }}>
                    口诀
                  </span>
                  {current.mnemonic.rhyme}
                </div>
              )}

              {(phase === 'answer' || phase === 'done' || !isPlaying) && (
                <div
                  className="rounded-[18px] px-4 py-3 text-[13px] leading-relaxed"
                  style={{
                    background: 'var(--borv-glass-strong)',
                    color: 'var(--borv-ink-secondary)',
                  }}
                >
                  <span className="font-bold mr-1.5" style={{ color: 'var(--borv-ink)' }}>
                    答案：
                  </span>
                  <MathText text={current.answerText || current.answer || '暂无'} />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Transport Controls */}
        <div
          className="px-5 py-4 border-t flex items-center justify-center gap-4"
          style={{ borderColor: 'var(--borv-surface-hover)' }}
        >
          <button
            type="button"
            onClick={handlePrev}
            disabled={!queue.length || index <= 0}
            aria-label="上一题"
            className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <SkipBack size={18} />
          </button>

          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={!queue.length || !speechSupported}
            aria-label={isPlaying ? '暂停朗读' : '开始朗读'}
            className="px-7 h-12 rounded-full flex items-center justify-center gap-2 text-[14px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ background: '#0000FF', color: '#FFFFFF' }}
          >
            {isPlaying ? <Pause size={18} /> : <Play size={18} />}
            {isPlaying ? '暂停' : phase === 'done' ? '重新播放' : '开始听背'}
          </button>

          <button
            type="button"
            onClick={handleNext}
            disabled={!queue.length || index >= queue.length - 1}
            aria-label="下一题"
            className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <SkipForward size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
