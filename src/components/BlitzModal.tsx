import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, RotateCcw, Timer, Trophy, X, Zap } from 'lucide-react';
import type { Question, SubjectBank } from '../types/quiz';
import { soundSynth } from '../utils/soundSynth';
import { DotMatrixRing } from './DotMatrixRing';
import { MathText } from './MathText';

export interface BlitzResultItem {
  uid: string;
  correct: boolean;
  userAnswer: string;
}

export interface BlitzModalProps {
  open: boolean;
  onClose: () => void;
  subject: SubjectBank;
  onFinish: (results: Array<{ uid: string; correct: boolean; userAnswer: string }>) => void;
}

const BLITZ_SECONDS = 60;
const KEYS = ['A', 'B', 'C', 'D'] as const;

type Phase = 'ready' | 'playing' | 'summary';

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function getChoiceEntries(q: Question): Array<{ key: string; label: string }> {
  if (q.options && Object.keys(q.options).length > 0) {
    return Object.entries(q.options)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => ({ key: k, label: v }));
  }
  if (q.kind === 'judge') {
    const ans = (q.answer || '').trim().toUpperCase();
    if (ans === 'T' || ans === 'F') {
      return [
        { key: 'T', label: '正确' },
        { key: 'F', label: '错误' },
      ];
    }
    if (ans === '对' || ans === '错') {
      return [
        { key: '对', label: '正确' },
        { key: '错', label: '错误' },
      ];
    }
    return [
      { key: '正确', label: '正确' },
      { key: '错误', label: '错误' },
    ];
  }
  return [];
}

function isAnswerCorrect(q: Question, picked: string): boolean {
  const truth = (q.answer || '').trim().toUpperCase();
  const user = picked.trim().toUpperCase();
  if (truth === user) return true;
  if (q.kind === 'judge') {
    const trueSet = new Set(['T', 'TRUE', '对', '正确', '√', 'A']);
    const falseSet = new Set(['F', 'FALSE', '错', '错误', '×', 'B']);
    if (trueSet.has(truth) && trueSet.has(user)) return true;
    if (falseSet.has(truth) && falseSet.has(user)) return true;
  }
  return false;
}

function playCorrectSound(nextStreak: number) {
  const withCombo = soundSynth as unknown as { combo?: (s: number) => void };
  if (typeof withCombo.combo === 'function') {
    withCombo.combo(nextStreak);
  } else {
    soundSynth.correct();
  }
}

export function BlitzModal({ open, onClose, subject, onFinish }: BlitzModalProps) {
  const pool = useMemo(
    () => subject.questions.filter((q) => q.kind === 'single' || q.kind === 'judge'),
    [subject.questions]
  );

  const [phase, setPhase] = useState<Phase>('ready');
  const [deck, setDeck] = useState<Question[]>([]);
  const [cursor, setCursor] = useState(0);
  const [timeLeft, setTimeLeft] = useState(BLITZ_SECONDS);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [results, setResults] = useState<BlitzResultItem[]>([]);
  const [lastFlash, setLastFlash] = useState<'correct' | 'wrong' | null>(null);

  const finishedRef = useRef(false);
  const resultsRef = useRef<BlitzResultItem[]>([]);
  const startTsRef = useRef(0);
  const elapsedRef = useRef(BLITZ_SECONDS);
  const flashTimerRef = useRef<number | null>(null);

  resultsRef.current = results;

  const finalize = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    elapsedRef.current = Math.max(
      1,
      Math.min(BLITZ_SECONDS, Math.round((Date.now() - startTsRef.current) / 1000) || BLITZ_SECONDS)
    );
    setPhase('summary');
    onFinish(resultsRef.current);
  }, [onFinish]);

  const startSession = useCallback(() => {
    finishedRef.current = false;
    resultsRef.current = [];
    startTsRef.current = Date.now();
    elapsedRef.current = BLITZ_SECONDS;
    setDeck(shuffle(pool));
    setCursor(0);
    setTimeLeft(BLITZ_SECONDS);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setResults([]);
    setLastFlash(null);
    setPhase('playing');
  }, [pool]);

  useEffect(() => {
    if (!open) {
      setPhase('ready');
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    }
  }, [open]);

  useEffect(() => {
    if (!open || phase !== 'playing') return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          window.setTimeout(finalize, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, phase, finalize]);

  const currentQuestion = deck[cursor] ?? null;
  const currentChoices = useMemo(
    () => (currentQuestion ? getChoiceEntries(currentQuestion) : []),
    [currentQuestion]
  );

  const submitAnswer = useCallback(
    (choiceKey: string) => {
      if (phase !== 'playing' || !currentQuestion || finishedRef.current) return;
      const correct = isAnswerCorrect(currentQuestion, choiceKey);
      const nextStreak = correct ? streak + 1 : 0;

      if (correct) {
        playCorrectSound(nextStreak);
        setScore((s) => s + 1);
        setStreak(nextStreak);
        setMaxStreak((m) => Math.max(m, nextStreak));
      } else {
        soundSynth.wrong();
        setStreak(0);
      }

      setLastFlash(correct ? 'correct' : 'wrong');
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => setLastFlash(null), 260);

      const entry: BlitzResultItem = {
        uid: currentQuestion.uid,
        correct,
        userAnswer: choiceKey,
      };
      const nextResults = [...resultsRef.current, entry];
      resultsRef.current = nextResults;
      setResults(nextResults);

      if (cursor + 1 >= deck.length) {
        finalize();
      } else {
        setCursor((c) => c + 1);
      }
    },
    [phase, currentQuestion, streak, cursor, deck.length, finalize]
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (phase !== 'playing') return;
      const k = e.key.toUpperCase();
      let idx = -1;
      if (k >= '1' && k <= '4') idx = Number(k) - 1;
      else idx = KEYS.indexOf(k as (typeof KEYS)[number]);
      if (idx >= 0 && idx < currentChoices.length) {
        e.preventDefault();
        submitAnswer(currentChoices[idx].key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, phase, currentChoices, submitAnswer]);

  if (!open) return null;

  const answered = results.length;
  const accuracy = answered > 0 ? Math.round((score / answered) * 100) : 0;
  const avgSec = answered > 0 ? (elapsedRef.current / answered).toFixed(1) : '—';
  const timePct = Math.round((timeLeft / BLITZ_SECONDS) * 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
        onClick={onClose}
      />
      <div
        className="relative z-10 w-full max-w-[680px] borv-glass overflow-hidden flex flex-col"
        style={{ background: 'var(--borv-glass-strong)', borderRadius: '28px', maxHeight: '88vh' }}
        role="dialog"
        aria-modal="true"
        aria-label="60秒闪电战"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-4 border-b"
          style={{ borderColor: 'var(--borv-surface-hover)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center"
              style={{ background: '#D8FF2B', color: '#0B0D14' }}
            >
              <Zap size={18} strokeWidth={2.4} />
            </div>
            <div>
              <h2 className="text-[16px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                60秒闪电战
              </h2>
              <p className="text-[11.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
                {subject.name} · 单选与判断题速刷 · 键盘 1–4 / A–D 秒答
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto borv-scroll p-5">
          {phase === 'ready' && (
            <div className="flex flex-col items-center text-center py-8 gap-5">
              <div
                className="w-20 h-20 rounded-full flex items-center justify-center"
                style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
              >
                <Timer size={36} />
              </div>
              <div>
                <div className="text-[22px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                  零确认 · 即刻跳题
                </div>
                <p className="text-[13px] mt-1.5 max-w-[400px]" style={{ color: 'var(--borv-ink-secondary)' }}>
                  题库可用单选 / 判断题共 <strong className="font-mono-tab">{pool.length}</strong> 道。
                  按键或点击选项即刻判定并切入下一题，连击触发升调音效。
                </p>
              </div>
              <button
                type="button"
                onClick={startSession}
                disabled={pool.length === 0}
                className="px-8 h-12 rounded-full text-[15px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: '#0000FF', color: '#FFFFFF' }}
              >
                {pool.length === 0 ? '暂无可用单选/判断题' : '开始 60 秒挑战'}
              </button>
            </div>
          )}

          {phase === 'playing' && currentQuestion && (
            <div className="flex flex-col gap-4">
              {/* HUD */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <DotMatrixRing
                    pct={timePct}
                    size={54}
                    dots={16}
                    color={timeLeft <= 10 ? 'var(--borv-coral-text)' : 'var(--borv-klein-text)'}
                    label={`${timeLeft}s`}
                  />
                  <div className="flex flex-col">
                    <span className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>
                      得分 / 已答
                    </span>
                    <span className="font-mono-tab text-[18px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                      {score} / {answered}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {lastFlash && (
                    <span
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold"
                      style={
                        lastFlash === 'correct'
                          ? { background: '#D8FF2B', color: '#0B0D14' }
                          : { background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }
                      }
                    >
                      {lastFlash === 'correct' ? '正确 +1' : '错误'}
                    </span>
                  )}
                  <span
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-bold font-mono-tab"
                    style={
                      streak >= 2
                        ? { background: '#D8FF2B', color: '#0B0D14' }
                        : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                    }
                  >
                    <Flame size={13} />
                    连击 {streak}
                  </span>
                </div>
              </div>

              {/* Question */}
              <div
                className="rounded-[24px] p-5 border"
                style={{
                  background: 'var(--borv-surface-subtle)',
                  borderColor: 'var(--borv-surface-hover)',
                }}
              >
                <div className="text-[11px] font-semibold mb-2" style={{ color: 'var(--borv-ink-muted)' }}>
                  第 {cursor + 1} 题 · {currentQuestion.typeLabel || (currentQuestion.kind === 'judge' ? '判断题' : '单选题')}
                </div>
                <div className="text-[16px] font-semibold leading-relaxed" style={{ color: 'var(--borv-ink)' }}>
                  <MathText text={currentQuestion.question} highlightTraps />
                </div>
              </div>

              {/* Options */}
              <div className="grid grid-cols-1 gap-2.5">
                {currentChoices.map((choice, idx) => (
                  <button
                    key={choice.key}
                    type="button"
                    onClick={() => submitAnswer(choice.key)}
                    className="w-full text-left px-4 py-3.5 rounded-[20px] border flex items-center gap-3 cursor-pointer"
                    style={{
                      background: 'var(--borv-glass-strong)',
                      borderColor: 'var(--borv-surface-hover)',
                      color: 'var(--borv-ink)',
                    }}
                  >
                    <span
                      className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-[12px] font-bold font-mono-tab"
                      style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
                    >
                      {idx + 1}
                    </span>
                    <span className="text-[14px] leading-snug">
                      <MathText text={choice.label} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {phase === 'summary' && (
            <div className="flex flex-col items-center text-center gap-5 py-4">
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center"
                style={{ background: '#D8FF2B', color: '#0B0D14' }}
              >
                <Trophy size={30} />
              </div>
              <div>
                <div className="text-[22px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                  挑战结算
                </div>
                <p className="text-[12.5px] mt-1" style={{ color: 'var(--borv-ink-muted)' }}>
                  已答 {answered} 题 · 结果已同步回传
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
                {[
                  { label: '得分', value: String(score) },
                  { label: '正确率', value: `${accuracy}%` },
                  { label: '最高连击', value: String(maxStreak) },
                  { label: '均题耗时', value: `${avgSec}s` },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[20px] p-3.5"
                    style={{ background: 'var(--borv-surface-subtle)' }}
                  >
                    <div className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>
                      {stat.label}
                    </div>
                    <div className="font-mono-tab text-[22px] font-bold mt-1" style={{ color: 'var(--borv-ink)' }}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-3 mt-1">
                <button
                  type="button"
                  onClick={startSession}
                  className="inline-flex items-center gap-1.5 px-6 h-11 rounded-full text-[13.5px] font-bold cursor-pointer"
                  style={{ background: '#0000FF', color: '#FFFFFF' }}
                >
                  <RotateCcw size={15} />
                  再来一局
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 h-11 rounded-full text-[13.5px] font-semibold cursor-pointer"
                  style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
                >
                  关闭
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
