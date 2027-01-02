import { useEffect, useState } from 'react';

interface DotMatrixRingProps {
  pct: number;
  size?: number;
  dots?: number;
  color?: string;
  label?: string;
  subLabel?: string;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export function DotMatrixRing({
  pct,
  size = 56,
  dots = 16,
  color = 'var(--borv-klein-text)',
  label,
  subLabel,
}: DotMatrixRingProps) {
  const reducedMotion = usePrefersReducedMotion();
  const clamped = Math.max(0, Math.min(100, pct));
  const activeCount = Math.round((clamped / 100) * dots);
  const center = size / 2;
  const radius = size / 2 - 6;
  const dotRadius = size >= 72 ? 3.2 : 2.3;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`进度 ${clamped}%`}>
        {Array.from({ length: dots }).map((_, i) => {
          const angle = (i / dots) * Math.PI * 2 - Math.PI / 2;
          const cx = center + radius * Math.cos(angle);
          const cy = center + radius * Math.sin(angle);
          const isActive = i < activeCount;
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={isActive ? dotRadius : dotRadius * 0.72}
              fill={isActive ? color : 'currentColor'}
              opacity={isActive ? 1 : 0.16}
              style={{
                transition: reducedMotion
                  ? 'none'
                  : `opacity 0.22s ease ${i * 10}ms, r 0.22s cubic-bezier(0.22, 1.28, 0.36, 1) ${i * 10}ms`,
              }}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span
          className="font-mono-tab font-bold leading-none"
          style={{ fontSize: size >= 72 ? '16px' : '11px', color: 'var(--borv-ink)' }}
        >
          {label ?? `${clamped}%`}
        </span>
        {subLabel && (
          <span
            className="font-mono-tab leading-none mt-0.5"
            style={{ fontSize: '9px', color: 'var(--borv-ink-muted)' }}
          >
            {subLabel}
          </span>
        )}
      </div>
    </div>
  );
}
