import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  HelpCircle,
  RotateCcw,
  Scissors,
  Sparkles,
  Star,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { AnswerRecord, AnswerStatus, CrowdWrongItem, Question, StudyMode } from '../types/quiz';
import { previewIntervals, Rating, type Grade } from '../utils/fsrsScheduler';
import { gradeFill, gradeFillDetailed, gradeObjective } from '../utils/grading';
import { shuffleQuestionOptions } from '../utils/optionShuffle';
import { isEditableTarget, isImeComposing } from '../utils/shortcutManager';
import { soundSynth } from '../utils/soundSynth';
import { useStudyClock } from '../utils/studyClock';
import { MathText } from './MathText';
import { PostAnswerBar } from './PostAnswerBar';
import { SubjectiveCloze } from './SubjectiveCloze';

interface QuestionCardProps {
  resume?: React.ReactNode;
  shortcutsBlocked: boolean;
  cancelAutoNext: () => void;
  question: Question;
  index: number;
  total: number;
  direction?: 1 | -1;
  mode: StudyMode;
  subjectId?: string;
  round?: number;
  shuffleOptions?: boolean;
  highlightTraps?: boolean;
  askConfidence?: boolean;
  record?: AnswerRecord;
  isSessionMode?: boolean;
  sessionRecord?: AnswerRecord;
  browseOverlay?: boolean;
  onToggleBrowseOverlay?: () => void;
  onRedoQuestion?: () => void;
  onRemoveFromWrongBook?: () => void;
  onBuryQuestion?: () => void;
  onSuspendQuestion?: () => void;
  wrongRemoveThreshold?: 1 | 2;
  isBookmarked: boolean;
  onToggleBookmark: () => void;
  onSubmitAnswer: (
    status: AnswerStatus,
    userAnswer: string,
    rating?: Grade,
    meta?: { durationMs?: number }
  ) => void;
  onPatchMeta?: (patch: {
    confidence?: 'sure' | 'vague' | 'guess';
    errorTag?: 'concept' | 'formula' | 'misread' | 'careless';
    durationMs?: number;
  }) => void;
  onRateFsrs?: (rating: Grade) => void;
  onPrev: () => void;
  onNext: () => void;
  examAnswer?: string;
  onExamSelect?: (val: string) => void;
  examSubmitted?: boolean;
  examSubjectiveScore?: number;
  examMaxScore?: number;
  onExamSubjectiveScore?: (score: number) => void;
  crowdStat?: CrowdWrongItem;
}

const CROWD_ERROR_TAG_LABELS: Record<'concept' | 'formula' | 'misread' | 'careless', string> = {
  concept: '概念',
  formula: '公式',
  misread: '审题',
  careless: '手滑',
};

export function QuestionCard({
  resume,
  shortcutsBlocked,
  cancelAutoNext,
  question,
  index,
  total,
  direction = 1,
  mode,
  subjectId,
  round,
  shuffleOptions,
  highlightTraps,
  askConfidence = true,
  record,
  isSessionMode = false,
  sessionRecord,
  browseOverlay = false,
  onToggleBrowseOverlay,
  onRedoQuestion,
  onRemoveFromWrongBook,
  onBuryQuestion,
  onSuspendQuestion,
  wrongRemoveThreshold = 1,
  isBookmarked,
  onToggleBookmark,
  onSubmitAnswer,
  onPatchMeta,
  onRateFsrs,
  onPrev,
  onNext,
  examAnswer,
  onExamSelect,
  examSubmitted,
  examSubjectiveScore,
  examMaxScore = 10,
  onExamSubjectiveScore,
  crowdStat,
}: QuestionCardProps) {
  const isExam = mode === 'exam';
  const isBrowse = mode === 'browse' || browseOverlay;
  const isReview = mode === 'review';
  const isWrong = mode === 'wrong';

  const [practiceMulti, setSelectedMulti] = useState<string[]>([]);
  const selectedMulti = isExam ? Array.from(examAnswer ?? '') : practiceMulti;
  const rated = useRef(false);
  const [fillInput, setFillInput] = useState('');
  const [scratchpad, setScratchpad] = useState('');
  const [showAnswer, setShowAnswer] = useState(false);
  const [showMnemonic, setShowMnemonic] = useState(false);
  const [showCloze, setShowCloze] = useState(false);
  const [localRedo, setLocalRedo] = useState(false);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [fillShake, setFillShake] = useState(false);
  const [fillWrongStreak, setFillWrongStreak] = useState(0);
  const [fillPartialChip, setFillPartialChip] = useState<string | null>(null);
  const studyClock = useStudyClock(question.uid);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const swipeLocked = useRef<'h' | 'v' | null>(null);

  useEffect(() => {
    rated.current = false;
    setSelectedMulti([]);
    setFillInput(isExam ? examAnswer ?? '' : '');
    setScratchpad(isExam && question.kind === 'subjective' ? examAnswer ?? '' : '');
    setShowAnswer(isBrowse || Boolean(examSubmitted));
    setShowMnemonic(false);
    setShowCloze(false);
    setLocalRedo(false);
    setSwipeOffset(0);
    setFillShake(false);
    setFillWrongStreak(0);
    setFillPartialChip(null);
  }, [question.uid, isBrowse, isExam, examSubmitted]);

  const elapsedMeta = () => ({ durationMs: studyClock.getElapsedMs() });

  const effectiveRecord = isExam
    ? examSubmitted
      ? {
          status: (
            question.kind === 'subjective'
              ? (examSubjectiveScore ?? 0) >= examMaxScore * 0.6
              : question.kind === 'fill'
              ? gradeFill(question, examAnswer ?? '')
              : gradeObjective(question, examAnswer ?? '')
          )
            ? ('correct' as AnswerStatus)
            : ('wrong' as AnswerStatus),
          userAnswer: examAnswer ?? '',
          attempts: 1,
          updatedAt: Date.now(),
        }
      : undefined
    : isSessionMode
    ? sessionRecord
    : localRedo
    ? undefined
    : record;

  const isRevealed = isBrowse || showAnswer || Boolean(effectiveRecord && !isExam) || Boolean(examSubmitted);

  const fsrsIntervals = useMemo(
    () => (isReview ? previewIntervals(record?.fsrs, new Date(), subjectId) : null),
    [isReview, record?.fsrs, subjectId]
  );

  const shuffled = useMemo(
    () => shuffleQuestionOptions(question, round ?? 1, Boolean(shuffleOptions)),
    [question, round, shuffleOptions]
  );

  const displayKeys = useMemo(
    () => (question.options ? Object.keys(question.options).sort() : []),
    [question.options]
  );

  const handleSingleOrJudge = (val: string) => {
    if (isBrowse || examSubmitted) return;
    studyClock.markInteraction();
    soundSynth.click();
    if (isExam && onExamSelect) {
      onExamSelect(val);
      return;
    }
    const ok = gradeObjective(question, val);
    ok ? soundSynth.correct() : soundSynth.wrong();
    setLocalRedo(false);
    onSubmitAnswer(ok ? 'correct' : 'wrong', val, undefined, elapsedMeta());
    setShowAnswer(true);
  };

  const toggleMultiOption = (origKey: string) => {
    if (isBrowse || examSubmitted) return;
    studyClock.markInteraction();
    soundSynth.click();
    const next = selectedMulti.includes(origKey)
      ? selectedMulti.filter((k) => k !== origKey)
      : [...selectedMulti, origKey].sort();
    if (isExam) onExamSelect?.(next.join(''));
    else setSelectedMulti(next);
  };

  const submitMulti = () => {
    if (selectedMulti.length === 0 || isRevealed) return;
    const ans = selectedMulti.join('');
    const ok = gradeObjective(question, ans);
    ok ? soundSynth.correct() : soundSynth.wrong();
    setLocalRedo(false);
    onSubmitAnswer(ok ? 'correct' : 'wrong', ans, undefined, elapsedMeta());
    setShowAnswer(true);
  };

  const submitFill = () => {
    if (!fillInput.trim() || effectiveRecord?.status === 'correct') return;
    studyClock.markInteraction();
    if (isExam && onExamSelect) {
      onExamSelect(fillInput.trim());
      return;
    }
    const detailed = gradeFillDetailed(question, fillInput);
    const ok = detailed.isFullCorrect;
    const matchedCount = detailed.parts.filter((p) => p.matched).length;
    if (!ok && detailed.parts.length > 1 && matchedCount > 0) {
      setFillPartialChip(`部分对 ${matchedCount}/${detailed.parts.length}`);
    } else {
      setFillPartialChip(null);
    }

    if (ok) {
      soundSynth.correct();
      setFillWrongStreak(0);
      setLocalRedo(false);
      onSubmitAnswer('correct', fillInput.trim(), undefined, elapsedMeta());
      setShowAnswer(true);
    } else {
      soundSynth.wrong();
      const nextStreak = fillWrongStreak + 1;
      setFillWrongStreak(nextStreak);
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setFillShake(false);
        window.requestAnimationFrame(() => setFillShake(true));
        window.setTimeout(() => setFillShake(false), 320);
      }
      setLocalRedo(false);
      onSubmitAnswer('wrong', fillInput.trim(), undefined, elapsedMeta());
      if (nextStreak >= 3) {
        setShowAnswer(true);
      }
    }
  };

  const handleSelfRate = (status: AnswerStatus) => {
    if (status === 'correct') soundSynth.correct();
    else soundSynth.wrong();
    onSubmitAnswer(
      status,
      scratchpad.trim() || (status === 'correct' ? '已掌握' : status === 'fuzzy' ? '有点模糊' : '不会'),
      undefined,
      elapsedMeta()
    );
  };

  const rateReview = (grade: Grade) => {
    if (rated.current || !onRateFsrs) return;
    rated.current = true;
    soundSynth.click();
    onRateFsrs(grade);
    onNext();
  };

  useEffect(() => {
    if (shortcutsBlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isImeComposing(e) ||
          isEditableTarget(e.target) || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      const key = e.key.toUpperCase();
      if (e.shiftKey && !/^[A-Z]$/.test(key)) return;
      if ((key === 'ENTER' || key === ' ') && e.target instanceof Element &&
          e.target.closest('button, a, [role="button"], summary')) return;

      const landscape = window.matchMedia('(orientation: landscape)').matches;
      const run = (action: () => void) => {
        e.preventDefault();
        if (!e.repeat) action();
      };
      if (key === 'ARROWLEFT' || key === 'ARROWRIGHT') {
        const back = key === 'ARROWLEFT';
        run(() => {
          cancelAutoNext();
          if (back ? index > 0 : index < total - 1) {
            soundSynth.swipe();
            (back ? onPrev : onNext)();
          }
        });
        return;
      }
      if (isBrowse || examSubmitted) return;
      if (isRevealed) {
        if (landscape && isReview && fsrsIntervals && onRateFsrs && /^[1-4]$/.test(key)) {
          const grade = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as const;
          run(() => rateReview(grade[Number(key) - 1]));
        } else if (key === ' ' && !isExam && effectiveRecord?.status === 'correct') {
          run(onNext);
        }
        return;
      }
      if (question.kind === 'subjective' && key === ' ' && !isExam) {
        run(() => setShowAnswer(true));
      } else if (question.kind === 'judge') {
        if (key === '1' || (landscape && key === 'T')) run(() => handleSingleOrJudge('对'));
        if (key === '2' || (landscape && key === 'F')) run(() => handleSingleOrJudge('错'));
      } else if (question.kind === 'single' || (landscape && question.kind === 'multiple')) {
        if (key === 'ENTER' && question.kind === 'multiple' && !isExam && selectedMulti.length) {
          run(submitMulti);
          return;
        }
        if (!landscape && !/^[1-4]$/.test(key)) return;
        const position = /^[1-9]$/.test(key) ? Number(key) - 1 : displayKeys.indexOf(key);
        const original = shuffled.orderedKeys[position];
        if (original) run(() => question.kind === 'multiple' ? toggleMultiOption(original) : handleSingleOrJudge(original));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    swipeLocked.current = null;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;
    if (swipeLocked.current === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      swipeLocked.current = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    }
    if (swipeLocked.current === 'h') {
      setSwipeOffset(Math.max(-72, Math.min(72, dx * 0.45)));
    }
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const wasHorizontal = swipeLocked.current === 'h';
    touchStartX.current = null;
    touchStartY.current = null;
    swipeLocked.current = null;
    setSwipeOffset(0);
    if (wasHorizontal && Math.abs(dx) > 42) {
      soundSynth.swipe();
      if (dx < 0) onNext();
      else onPrev();
    }
  };

  const currentSelected = isExam ? examAnswer ?? '' : isRevealed ? effectiveRecord?.userAnswer ?? '' : '';
  const selectedMultiDisplay = selectedMulti
    .map((orig) => shuffled.origToDisplay[orig] ?? orig)
    .sort()
    .join('');

  return (
    <motion.div
      key={question.uid}
      initial={{ opacity: 0.25, x: direction * 20 }}
      animate={{ opacity: 1, x: swipeOffset }}
      transition={
        swipeOffset !== 0
          ? { duration: 0 }
          : { duration: 0.13, ease: [0.2, 0.9, 0.3, 1] }
      }
      onKeyDownCapture={(e) => {
        if (e.repeat && e.key === 'Enter' && e.target instanceof HTMLButtonElement) e.preventDefault();
      }}
      onPointerDownCapture={cancelAutoNext}
      onClickCapture={cancelAutoNext}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="borv-glass p-5 sm:p-7 flex flex-col gap-5 w-full will-change-transform"
      style={{ borderRadius: 'var(--borv-r-lg)' }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {resume}
          <span
            className="px-3 py-1 rounded-full text-[11px] font-bold tracking-wide text-white"
            style={{ background: 'var(--borv-klein)' }}
          >
            {question.typeLabel}
          </span>
          <span
            className="px-2.5 py-1 rounded-full text-[11px] font-mono-tab font-semibold"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
          >
            {index + 1} / {total}
          </span>
          {question.isKeyPoint && (
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
              style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' }}
              title="考前重点题"
            >
              <Star size={11} fill="currentColor" /> 重点
            </span>
          )}
          {question.module && (
            <span
              className="hidden sm:inline px-2.5 py-1 rounded-full text-[11px] font-medium"
              style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-muted)' }}
            >
              {question.module}
            </span>
          )}
          {isWrong && wrongRemoveThreshold === 2 && (record?.wrongCorrectStreak ?? 0) > 0 && (
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-mono-tab font-bold"
              style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald-text)' }}
            >
              连对 {record?.wrongCorrectStreak}/2
            </span>
          )}
          {record?.isLeech && (
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-bold"
              style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
            >
              顽固
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!isExam && (isReview || isWrong || mode === 'sequence') && onBuryQuestion && (
            <button
              onClick={() => {
                soundSynth.click();
                onBuryQuestion();
              }}
              aria-label="搁置"
              title="今日搁置（明天再见）"
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
              style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
            >
              <Clock size={15} />
            </button>
          )}
          {!isExam && (isReview || isWrong || mode === 'sequence') && onSuspendQuestion && (
            <button
              onClick={() => {
                soundSynth.click();
                onSuspendQuestion();
              }}
              aria-label="挂起"
              title="挂起此题（暂停复习调度）"
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
              style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
            >
              <EyeOff size={15} />
            </button>
          )}
          {!isExam && mode !== 'browse' && onToggleBrowseOverlay && (
            <button
              onClick={() => {
                soundSynth.click();
                onToggleBrowseOverlay();
              }}
              aria-label={browseOverlay ? '切回刷题' : '原地背题'}
              title={browseOverlay ? '切回刷题' : '原地背题'}
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
              style={{
                background: browseOverlay ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
                color: browseOverlay ? '#0B0D14' : 'var(--borv-ink-secondary)',
              }}
            >
              <Eye size={15} />
            </button>
          )}
          {isWrong && onRemoveFromWrongBook && (
            <button
              onClick={() => {
                soundSynth.click();
                onRemoveFromWrongBook();
              }}
              aria-label="斩题"
              title="移出错题本"
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
              style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald-text)' }}
            >
              <Scissors size={15} />
            </button>
          )}
          {!isSessionMode && !isExam && !isBrowse && record && !localRedo && (
            <button
              onClick={() => {
                soundSynth.click();
                setLocalRedo(true);
                setShowAnswer(false);
                setSelectedMulti([]);
                setFillInput('');
                onRedoQuestion?.();
              }}
              aria-label="重做"
              title="重做本题"
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90"
              style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
            >
              <RotateCcw size={15} />
            </button>
          )}
          <button
            onClick={() => {
              soundSynth.click();
              onToggleBookmark();
            }}
            aria-label={isBookmarked ? '取消收藏' : '收藏'}
            title={isBookmarked ? '取消收藏' : '收藏'}
            className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-90"
            style={{
              background: isBookmarked ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
              color: isBookmarked ? '#0B0D14' : 'var(--borv-ink-secondary)',
            }}
          >
            <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>

      <h2 className="text-[17px] sm:text-[19px] font-semibold leading-relaxed tracking-tight m-0">
        <span className="font-mono-tab mr-2" style={{ color: 'var(--borv-klein-text)' }}>
          {question.id}.
        </span>
        <MathText text={question.question} highlightTraps={highlightTraps} />
      </h2>

      {(question.kind === 'single' || question.kind === 'multiple') && (
        <div className="flex flex-col gap-2.5">
          {displayKeys.map((displayKey, i) => {
            const origKey = shuffled.orderedKeys[i] ?? displayKey;
            const text = question.options?.[origKey] ?? '';
            const isMultiSelected = selectedMulti.includes(origKey);
            const isPicked =
              question.kind === 'multiple'
                ? isExam && !examSubmitted
                  ? (examAnswer ?? '').includes(origKey)
                  : isMultiSelected || (currentSelected.includes(origKey) && isRevealed)
                : currentSelected === origKey;
            const isCorrectOption = question.answer.toUpperCase().includes(origKey);

            let bg = 'var(--borv-surface-subtle)';
            let border = '1px solid transparent';
            let badgeBg = 'var(--borv-glass-strong)';
            let badgeColor = 'var(--borv-ink)';

            if (isRevealed) {
              if (isCorrectOption) {
                bg = 'var(--borv-emerald-soft)';
                border = '1.5px solid var(--borv-emerald-text)';
                badgeBg = 'var(--borv-emerald)';
                badgeColor = '#FFFFFF';
              } else if (isPicked && !isCorrectOption) {
                bg = 'var(--borv-coral-soft)';
                border = '1.5px solid var(--borv-coral-text)';
                badgeBg = 'var(--borv-coral)';
                badgeColor = '#FFFFFF';
              }
            } else if (isPicked) {
              bg = 'var(--borv-klein-soft)';
              border = '1.5px solid var(--borv-klein-text)';
              badgeBg = 'var(--borv-klein)';
              badgeColor = '#FFFFFF';
            }

            return (
              <button
                key={origKey}
                onClick={() => (question.kind === 'multiple' ? toggleMultiOption(origKey) : handleSingleOrJudge(origKey))}
                className="w-full min-h-[54px] px-4 py-3 rounded-[20px] flex items-center gap-3.5 text-left cursor-pointer transition-all active:scale-[0.99]"
                style={{ background: bg, border }}
              >
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-mono-tab font-bold shrink-0"
                  style={{ background: badgeBg, color: badgeColor }}
                >
                  {isRevealed && isCorrectOption ? <Check size={16} /> : displayKey}
                </span>
                <MathText text={text} className="text-[15px] leading-snug flex-1" />
              </button>
            );
          })}
          {question.kind === 'multiple' && !isBrowse && !examSubmitted && !isExam && (
            <button
              onClick={submitMulti}
              disabled={selectedMulti.length === 0}
              className="mt-1 px-6 py-3 rounded-full text-[14px] font-bold text-white cursor-pointer disabled:opacity-40 transition-transform active:scale-95 self-start"
              style={{ background: 'var(--borv-klein)' }}
            >
              提交多选答案 ({selectedMultiDisplay || '未选'})
            </button>
          )}
        </div>
      )}

      {question.kind === 'judge' && (
        <div className="grid grid-cols-2 gap-3">
          {(['对', '错'] as const).map((choice) => {
            const isPicked = currentSelected === choice;
            const isRight = question.answer === choice;
            let bg = 'var(--borv-surface-subtle)';
            let border = '1px solid transparent';
            let color = 'var(--borv-ink)';

            if (isRevealed) {
              if (isRight) {
                bg = 'var(--borv-emerald-soft)';
                border = '1.5px solid var(--borv-emerald-text)';
                color = 'var(--borv-emerald-text)';
              } else if (isPicked && !isRight) {
                bg = 'var(--borv-coral-soft)';
                border = '1.5px solid var(--borv-coral-text)';
                color = 'var(--borv-coral-text)';
              }
            } else if (isPicked) {
              bg = 'var(--borv-klein-soft)';
              border = '1.5px solid var(--borv-klein-text)';
              color = 'var(--borv-klein-text)';
            }

            return (
              <button
                key={choice}
                onClick={() => handleSingleOrJudge(choice)}
                className="min-h-[64px] rounded-[22px] text-[17px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
                style={{ background: bg, border, color }}
              >
                {choice === '对' ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
                {choice === '对' ? '正确' : '错误'}
              </button>
            );
          })}
        </div>
      )}

      {question.kind === 'fill' && (
        <div className="flex flex-col gap-3">
          {!isBrowse && (
            <div className={`flex flex-col sm:flex-row gap-2.5 ${fillShake ? 'borv-shake' : ''}`}>
              <input
                type="text"
                value={fillInput}
                disabled={Boolean(examSubmitted)}
                onChange={(e) => {
                  studyClock.markInteraction();
                  setFillInput(e.target.value);
                  if (isExam && onExamSelect) onExamSelect(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (isImeComposing(e)) return;
                  if (e.key === 'Enter' && !isExam && !shortcutsBlocked && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
                    if (e.repeat || effectiveRecord?.status === 'correct') return;
                    e.preventDefault();
                    submitFill();
                  }
                }}
                placeholder="输入答案…"
                className="flex-1 px-4 py-3.5 rounded-[18px] text-[15px] outline-none"
                style={{
                  background: 'var(--borv-surface-subtle)',
                  border: '1px solid var(--borv-glass-border)',
                  color: 'var(--borv-ink)',
                }}
              />
              {!isExam && (
                <button
                  onClick={submitFill}
                  className="px-6 py-3.5 rounded-full text-[14px] font-bold text-white cursor-pointer shrink-0 transition-transform active:scale-95"
                  style={{ background: 'var(--borv-klein)' }}
                >
                  判分
                </button>
              )}
            </div>
          )}
          {fillPartialChip && !isExam && (
            <span
              className="self-start px-2.5 py-0.5 rounded-full text-[11.5px] font-mono-tab font-bold"
              style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' }}
            >
              {fillPartialChip}
            </span>
          )}
          {!isExam && !isBrowse && !isRevealed && (
            <button
              onClick={() => setShowAnswer(true)}
              className="self-start text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--borv-ink-muted)' }}
            >
              <ChevronDown size={14} /> 看答案
            </button>
          )}
        </div>
      )}

      {question.kind === 'subjective' && (
        <div className="flex flex-col gap-3">
          {!isBrowse && (
            <textarea
              rows={3}
              value={scratchpad}
              readOnly={Boolean(examSubmitted)}
              onChange={(e) => {
                studyClock.markInteraction();
                setScratchpad(e.target.value);
                if (isExam) onExamSelect?.(e.target.value);
              }}
              placeholder="写下要点…"
              className="w-full px-4 py-3 rounded-[18px] text-[14px] leading-relaxed outline-none resize-y"
              style={{
                background: 'var(--borv-surface-subtle)',
                border: '1px solid var(--borv-glass-border)',
                color: 'var(--borv-ink)',
              }}
            />
          )}
          {!isBrowse && !showAnswer && (
            <div className="flex flex-wrap items-center gap-2.5">
              {question.mnemonic && !showMnemonic && (
                <button
                  onClick={() => {
                    soundSynth.click();
                    setShowMnemonic(true);
                  }}
                  className="px-5 py-3 rounded-full text-[13.5px] font-bold cursor-pointer inline-flex items-center gap-1.5 transition-transform active:scale-95"
                  style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                >
                  <Sparkles size={15} /> 口诀
                </button>
              )}
              {!isExam && question.mnemonic?.keywords?.length ? (
                <button
                  onClick={() => {
                    soundSynth.click();
                    setShowCloze((v) => !v);
                  }}
                  className="px-5 py-3 rounded-full text-[13.5px] font-bold cursor-pointer inline-flex items-center gap-1.5 transition-transform active:scale-95"
                  style={{
                    background: showCloze ? 'var(--borv-klein)' : 'var(--borv-klein-soft)',
                    color: showCloze ? '#FFFFFF' : 'var(--borv-klein-text)',
                  }}
                >
                  挖空
                </button>
              ) : null}
              <button
                onClick={() => {
                  soundSynth.click();
                  setShowAnswer(true);
                }}
                className="px-6 py-3 rounded-full text-[14px] font-bold text-white cursor-pointer inline-flex items-center gap-2 transition-transform active:scale-95"
                style={{ background: 'var(--borv-klein)' }}
              >
                <HelpCircle size={16} /> {isExam ? '看答案自评' : '看答案'}
              </button>
            </div>
          )}

          {showCloze && !isRevealed && question.mnemonic?.keywords?.length ? (
            <SubjectiveCloze
              answerText={question.answerText ?? question.answer}
              keywords={question.mnemonic.keywords}
            />
          ) : null}

          {/* Progressive Mnemonic Hint Card (shown before full answer when requested) */}
          {question.mnemonic && showMnemonic && !isRevealed && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14, ease: [0.2, 0.9, 0.3, 1] }}
              className="p-4 rounded-[22px] flex flex-col gap-2.5"
              style={{
                background: 'var(--borv-klein-soft)',
                border: '1px solid rgba(0, 0, 255, 0.22)',
              }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1"
                  style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                >
                  <Sparkles size={11} /> 速记口诀
                </span>
              </div>
              <div className="text-[16px] sm:text-[17px] font-bold tracking-wide leading-snug" style={{ color: 'var(--borv-ink)' }}>
                {question.mnemonic.rhyme}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {question.mnemonic.keywords.map((kw, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold"
                    style={{
                      background: 'var(--borv-glass-strong)',
                      color: 'var(--borv-ink-secondary)',
                      border: '1px solid var(--borv-glass-border)',
                    }}
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </motion.div>
          )}
        </div>
      )}

      {isRevealed && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.11, ease: [0.2, 0.9, 0.3, 1] }}
          className="p-4 sm:p-5 rounded-[22px] flex flex-col gap-3"
          style={{
            background: 'var(--borv-surface-subtle)',
            border: '1px solid var(--borv-glass-border)',
          }}
        >
          {/* Pinned Mnemonic Card above full subjective reference answer */}
          {question.kind === 'subjective' && question.mnemonic && (
            <div
              className="p-3.5 sm:p-4 rounded-[18px] flex flex-col gap-2"
              style={{
                background: 'var(--borv-klein-soft)',
                border: '1px solid rgba(0, 0, 255, 0.22)',
              }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1"
                  style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                >
                  <Sparkles size={11} /> 速记口诀
                </span>
              </div>
              <div className="text-[15.5px] sm:text-[16.5px] font-bold tracking-wide leading-snug" style={{ color: 'var(--borv-ink)' }}>
                {question.mnemonic.rhyme}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {question.mnemonic.keywords.map((kw, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{
                      background: 'var(--borv-glass-strong)',
                      color: 'var(--borv-ink-secondary)',
                      border: '1px solid var(--borv-glass-border)',
                    }}
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
                参考答案
              </span>
              {question.kind !== 'subjective' && (
                <span
                  className="px-2.5 py-0.5 rounded-full text-[13px] font-mono-tab font-bold"
                  style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                >
                  {shuffled.isShuffled && (question.kind === 'single' || question.kind === 'multiple')
                    ? question.answer
                        .toUpperCase()
                        .split('')
                        .map((ch) => shuffled.origToDisplay[ch] ?? ch)
                        .sort()
                        .join('')
                    : question.answer}
                </span>
              )}
            </div>

            {question.kind === 'fill' && !isBrowse && !isExam && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    soundSynth.correct();
                    onSubmitAnswer('correct', fillInput.trim() || question.answer);
                  }}
                  className="px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer"
                  style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald-text)' }}
                >
                  判我答对
                </button>
                <button
                  onClick={() => {
                    soundSynth.wrong();
                    onSubmitAnswer('wrong', fillInput.trim() || '未掌握');
                  }}
                  className="px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer"
                  style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                >
                  判我答错
                </button>
              </div>
            )}
          </div>

          {question.kind === 'subjective' && (
            <div className="text-[14.5px] leading-relaxed whitespace-pre-line">
              <MathText text={question.answerText ?? question.answer} className="whitespace-pre-line block" />
            </div>
          )}

          {question.explanation && (
            <div className="text-[13.5px] leading-relaxed" style={{ color: 'var(--borv-ink-secondary)' }}>
              <strong style={{ color: 'var(--borv-ink)' }}>解析：</strong>
              <MathText text={question.explanation} className="whitespace-pre-line block" />
            </div>
          )}

          {question.correctionNote && (
            <div
              className="p-3 rounded-[14px] text-[12.5px] leading-relaxed"
              style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-ink)' }}
            >
              <strong>校对说明：</strong>
              {question.correctionNote}
            </div>
          )}

          {isRevealed && crowdStat && (
            <div
              className="px-3.5 py-2.5 rounded-[14px] flex flex-wrap items-center gap-2 text-[11.5px] font-semibold"
              style={{
                background: 'var(--borv-glass-strong)',
                border: '1px solid var(--borv-glass-border)',
                color: 'var(--borv-ink-secondary)',
              }}
            >
              <span
                className="px-2 py-0.5 rounded-full text-[10.5px] font-mono-tab font-bold"
                style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
              >
                易错 #{crowdStat.rank}
              </span>
              <span className="font-mono-tab" style={{ color: 'var(--borv-ink)' }}>
                错误率 {crowdStat.errorRate}%（{crowdStat.wrongUsers}/{crowdStat.attemptedUsers}人）
              </span>
              {crowdStat.topWrongOption && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-mono-tab font-bold"
                  style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' }}
                >
                  最易误选{' '}
                  {shuffled.isShuffled && (question.kind === 'single' || question.kind === 'multiple')
                    ? crowdStat.topWrongOption
                        .split('')
                        .map((ch) => shuffled.origToDisplay[ch] ?? ch)
                        .sort()
                        .join('')
                    : crowdStat.topWrongOption}
                  {typeof crowdStat.topWrongOptionPct === 'number' ? ` ${crowdStat.topWrongOptionPct}%` : ''}
                </span>
              )}
              {crowdStat.topErrorTag && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-bold"
                  style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
                >
                  高频错因：{CROWD_ERROR_TAG_LABELS[crowdStat.topErrorTag]}
                </span>
              )}
            </div>
          )}

          {question.kind === 'subjective' && !isBrowse && !isExam && !isReview && (
            <div className="pt-1 flex flex-wrap gap-2">
              <button
                onClick={() => handleSelfRate('correct')}
                className="flex-1 min-w-[84px] py-2.5 px-3 rounded-full text-[13px] font-bold cursor-pointer transition-transform active:scale-95"
                style={{
                  background: record?.status === 'correct' ? 'var(--borv-emerald)' : 'var(--borv-emerald-soft)',
                  color: record?.status === 'correct' ? '#FFFFFF' : 'var(--borv-emerald-text)',
                }}
              >
                掌握
              </button>
              <button
                onClick={() => handleSelfRate('fuzzy')}
                className="flex-1 min-w-[84px] py-2.5 px-3 rounded-full text-[13px] font-bold cursor-pointer transition-transform active:scale-95"
                style={{
                  background: record?.status === 'fuzzy' ? 'var(--borv-amber)' : 'var(--borv-amber-soft)',
                  color: record?.status === 'fuzzy' ? '#0B0D14' : 'var(--borv-amber-text)',
                }}
              >
                模糊
              </button>
              <button
                onClick={() => handleSelfRate('wrong')}
                className="flex-1 min-w-[84px] py-2.5 px-3 rounded-full text-[13px] font-bold cursor-pointer transition-transform active:scale-95"
                style={{
                  background: record?.status === 'wrong' ? 'var(--borv-coral)' : 'var(--borv-coral-soft)',
                  color: record?.status === 'wrong' ? '#FFFFFF' : 'var(--borv-coral-text)',
                }}
              >
                不会
              </button>
            </div>
          )}

          {question.kind === 'subjective' && isExam && onExamSubjectiveScore && (
            <div
              className="p-3.5 rounded-[18px] flex flex-col gap-2"
              style={{
                background: 'var(--borv-glass-strong)',
                border: '1px solid var(--borv-glass-border)',
              }}
            >
              <div className="flex items-center justify-between text-[12.5px] font-bold">
                <span>自评得分</span>
                <span className="font-mono-tab text-[15px]" style={{ color: 'var(--borv-klein-text)' }}>
                  {examSubjectiveScore ?? 0} / {examMaxScore} 分
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={examMaxScore}
                step={1}
                disabled={Boolean(examSubmitted)}
                value={examSubjectiveScore ?? 0}
                onChange={(e) => onExamSubjectiveScore(Number(e.target.value))}
                className="w-full accent-[#0000FF]"
              />
            </div>
          )}

          {!isExam && !isBrowse && effectiveRecord && onPatchMeta && (
            <PostAnswerBar
              record={effectiveRecord}
              askConfidence={askConfidence}
              onPatchMeta={onPatchMeta}
            />
          )}

          {isReview && fsrsIntervals && onRateFsrs && (
            <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: 'var(--borv-surface-hover)' }}>
              <div className="text-[11px] font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
                下次复习
              </div>
              <div className="grid grid-cols-4 gap-2">
                {([
                  { r: Rating.Again, label: '重来', bg: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' },
                  { r: Rating.Hard, label: '困难', bg: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' },
                  { r: Rating.Good, label: '良好', bg: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald-text)' },
                  { r: Rating.Easy, label: '简单', bg: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' },
                ] as const).map((item) => (
                  <button
                    key={item.r}
                    onClick={() => rateReview(item.r)}
                    className="py-2 px-1 rounded-[14px] flex flex-col items-center gap-0.5 cursor-pointer transition-transform active:scale-95"
                    style={{ background: item.bg, color: item.color }}
                  >
                    <span className="text-[12px] font-bold">{item.label}</span>
                    <span className="text-[10px] font-mono-tab opacity-80">{fsrsIntervals[item.r]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}

      <div className="hidden lg:flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--borv-surface-hover)' }}>
        <button
          onClick={() => {
            soundSynth.swipe();
            onPrev();
          }}
          disabled={index <= 0}
          className="px-5 py-2.5 rounded-full text-[13px] font-semibold cursor-pointer disabled:opacity-35 transition-colors"
          style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
        >
          ← 上一题
        </button>
        <button
          onClick={() => {
            soundSynth.swipe();
            onNext();
          }}
          disabled={index >= total - 1}
          className="px-5 py-2.5 rounded-full text-[13px] font-bold text-white cursor-pointer disabled:opacity-35 transition-transform active:scale-95"
          style={{ background: 'var(--borv-klein)' }}
        >
          下一题 →
        </button>
      </div>
    </motion.div>
  );
}
