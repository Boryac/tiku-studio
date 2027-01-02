import { Drawer } from 'vaul';
import { Star, X } from 'lucide-react';
import type { AnswerRecord, Question } from '../types/quiz';

interface QuestionGridContentProps {
  resume?: React.ReactNode;
  questions: Question[];
  currentIndex: number;
  answers: Record<string, AnswerRecord>;
  bookmarks: string[];
  onJump: (idx: number) => void;
  isExam?: boolean;
  examAnswers?: Record<string, string>;
  examSubmitted?: boolean;
}

function GridContent({
  questions,
  currentIndex,
  answers,
  bookmarks,
  onJump,
  isExam,
  examAnswers,
  examSubmitted,
}: QuestionGridContentProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>
        <span className="inline-flex items-center gap-1">
          <i className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: 'var(--borv-emerald)' }} /> 正确
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: 'var(--borv-coral)' }} /> 错误
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: 'var(--borv-amber)' }} /> 模糊
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: 'var(--borv-lime)' }} /> 当前
        </span>
      </div>
      <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-5 gap-2">
        {questions.map((q, idx) => {
          const isCurrent = idx === currentIndex;
          const rec = answers[q.uid];
          const isMarked = bookmarks.includes(q.uid);
          const hasExamAns = Boolean(examAnswers?.[q.uid]);

          let bg = 'var(--borv-surface-subtle)';
          let color = 'var(--borv-ink-secondary)';

          if (isCurrent) {
            bg = 'var(--borv-lime)';
            color = '#0B0D14';
          } else if (isExam && !examSubmitted && hasExamAns) {
            bg = 'var(--borv-klein-soft)';
            color = 'var(--borv-klein-text)';
          } else if (rec?.status === 'correct') {
            bg = 'var(--borv-emerald-soft)';
            color = 'var(--borv-emerald-text)';
          } else if (rec?.status === 'wrong') {
            bg = 'var(--borv-coral-soft)';
            color = 'var(--borv-coral-text)';
          } else if (rec?.status === 'fuzzy') {
            bg = 'var(--borv-amber-soft)';
            color = 'var(--borv-amber-text)';
          }

          return (
            <button
              key={q.uid}
              onClick={() => onJump(idx)}
              className="relative h-9 rounded-[12px] text-[12px] font-mono-tab font-bold cursor-pointer transition-transform active:scale-90"
              style={{ background: bg, color }}
            >
              {idx + 1}
              {q.isKeyPoint && (
                <span
                  className="absolute top-0.5 left-1 text-[9px] leading-none"
                  style={{ color: isCurrent ? '#0B0D14' : 'var(--borv-amber-text)' }}
                >
                  <Star size={8} fill="currentColor" />
                </span>
              )}
              {isMarked && (
                <span
                  className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
                  style={{ background: isCurrent ? '#0B0D14' : 'var(--borv-klein)' }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DesktopQuestionGrid(props: QuestionGridContentProps) {
  return (
    <aside className="hidden xl:flex flex-col gap-3 w-[256px] shrink-0 h-[calc(100vh-32px)] sticky top-4 borv-glass p-4 overflow-y-auto borv-scroll">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold">答题卡</span>
        {props.resume}
        <span className="text-[11px] font-mono-tab" style={{ color: 'var(--borv-ink-muted)' }}>
          共 {props.questions.length} 题
        </span>
      </div>
      <GridContent {...props} />
    </aside>
  );
}

interface MobileDrawerProps extends QuestionGridContentProps {
  open: boolean;
  onClose: () => void;
}

export function MobileQuestionGridDrawer({ open, onClose, ...rest }: MobileDrawerProps) {
  return (
    <Drawer.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/35 backdrop-blur-xs backdrop-saturate-150" />
        <Drawer.Content
          className="fixed bottom-0 left-0 right-0 z-50 borv-glass rounded-t-[32px] rounded-b-none p-5 max-h-[76vh] flex flex-col outline-none"
          style={{
            background: 'var(--borv-glass-strong)',
            paddingBottom: 'calc(20px + env(safe-area-inset-bottom))',
          }}
        >
          <div className="mx-auto w-10 h-1.5 rounded-full mb-4 opacity-30" style={{ background: 'var(--borv-ink)' }} />
          <div className="flex items-center justify-between mb-4">
            <div>
              <Drawer.Title className="text-[15px] font-bold m-0">答题卡</Drawer.Title>
              <div className="text-[11px] font-mono-tab" style={{ color: 'var(--borv-ink-muted)' }}>
                下滑关闭 · 点击题号快速跳转（共 {rest.questions.length} 题）
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
              style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
            >
              <X size={18} />
            </button>
          </div>
          <div className="overflow-y-auto borv-scroll flex-1 pr-1">
            <GridContent
              {...rest}
              onJump={(idx) => {
                rest.onJump(idx);
                onClose();
              }}
            />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
