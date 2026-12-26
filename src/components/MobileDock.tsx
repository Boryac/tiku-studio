import { ChevronLeft, ChevronRight, LayoutGrid, Maximize2, Minimize2 } from 'lucide-react';
import { soundSynth } from '../utils/soundSynth';

interface MobileDockProps {
  index: number;
  total: number;
  isFullscreen: boolean;
  onPrev: () => void;
  onNext: () => void;
  onOpenGrid: () => void;
  onToggleFullscreen: () => void;
}

export function MobileDock({
  index,
  total,
  isFullscreen,
  onPrev,
  onNext,
  onOpenGrid,
  onToggleFullscreen,
}: MobileDockProps) {
  return (
    <div
      className="lg:hidden fixed left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-[440px] borv-mobile-dock"
      style={{ bottom: 'calc(12px + env(safe-area-inset-bottom))' }}
    >
      <div className="borv-glass-dock px-2.5 py-2 flex items-center justify-between gap-2">
        <button
          onClick={() => {
            soundSynth.swipe();
            onPrev();
          }}
          disabled={index <= 0}
          className="h-11 px-3.5 rounded-full flex items-center gap-1 text-[13px] font-semibold cursor-pointer disabled:opacity-35 transition-transform active:scale-95"
          style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
        >
          <ChevronLeft size={18} />
          <span className="hidden xs:inline">上一题</span>
        </button>

        <button
          onClick={() => {
            soundSynth.click();
            onOpenGrid();
          }}
          className="h-11 px-4 rounded-full flex items-center gap-1.5 text-[13px] font-mono-tab font-bold cursor-pointer"
          style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
        >
          <LayoutGrid size={16} />
          {index + 1}/{total}
        </button>

        <button
          onClick={() => {
            soundSynth.click();
            onToggleFullscreen();
          }}
          aria-label={isFullscreen ? '退出全屏' : '进入全屏'}
          title={isFullscreen ? '退出全屏' : '进入全屏（屏蔽边缘返回手势）'}
          className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90"
          style={{
            background: isFullscreen ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
            color: isFullscreen ? '#0B0D14' : 'var(--borv-ink)',
          }}
        >
          {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>

        <button
          onClick={() => {
            soundSynth.swipe();
            onNext();
          }}
          disabled={index >= total - 1}
          className="h-11 px-4 rounded-full flex items-center gap-1 text-[13px] font-bold text-white cursor-pointer disabled:opacity-35 transition-transform active:scale-95"
          style={{ background: 'var(--borv-klein)' }}
        >
          <span>下一题</span>
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}
