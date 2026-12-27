import { ERROR_TAG_LABELS } from './adminApi';

interface BalanceDiagramProps {
  accuracyPct: number;
  errorTagDistribution: Record<string, number>;
  dark: boolean;
}

const TAG_COLORS: Record<string, string> = {
  concept: '#2563EB',
  formula: '#60A5FA',
  misread: '#F59E0B',
  careless: '#94A3B8',
};

export function BalanceDiagram({ accuracyPct, errorTagDistribution, dark }: BalanceDiagramProps) {
  const clampedAcc = Math.max(0, Math.min(100, Math.round(accuracyPct)));
  const wrongRate = Math.max(0, 100 - clampedAcc);
  const healthy = clampedAcc >= 65;

  const tagEntries = Object.entries(errorTagDistribution)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const totalTags = tagEntries.reduce((s, [, v]) => s + v, 0);

  const inkMain = dark ? '#F4F6FB' : '#0F172A';
  const inkMuted = dark ? '#94A3B8' : '#64748B';
  const barTrack = dark ? 'rgba(255,255,255,0.08)' : '#EEF2F7';

  return (
    <div className="flex flex-col justify-between gap-3 h-full">
      {/* Twin percentages matching VECTRA Load balance */}
      <div className="grid grid-cols-2 gap-4 text-center pt-1">
        <div>
          <div className="text-[11.5px] font-medium" style={{ color: inkMuted }}>掌握率</div>
          <div className="text-[22px] font-semibold font-mono-tab leading-tight mt-0.5" style={{ color: inkMain }}>
            {clampedAcc}%
          </div>
        </div>
        <div>
          <div className="text-[11.5px] font-medium" style={{ color: inkMuted }}>错题率</div>
          <div className="text-[22px] font-semibold font-mono-tab leading-tight mt-0.5" style={{ color: inkMain }}>
            {wrongRate}%
          </div>
        </div>
      </div>

      {/* Custom SVG bracket pointer diagram + horizontal proportion profile */}
      <div className="w-full px-1">
        <svg viewBox="0 0 320 76" className="w-full h-auto" aria-hidden="true">
          {/* Left blue bracket arrow pointing to mastered bar */}
          <path
            d="M 80 4 L 80 20 L 58 20 L 58 34"
            fill="none"
            stroke="#2563EB"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polygon points="58,38 54.5,31 61.5,31" fill="#2563EB" />

          {/* Right blue bracket arrow pointing to wrong/error bar */}
          <path
            d="M 240 4 L 240 20 L 262 20 L 262 34"
            fill="none"
            stroke="#60A5FA"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polygon points="262,38 258.5,31 265.5,31" fill="#60A5FA" />

          {/* Subtle chassis bar track */}
          <rect x="8" y="42" width="304" height="18" rx="9" fill={barTrack} />
          {/* Mastered proportion bar */}
          <rect
            x="8"
            y="42"
            width={Math.max(18, (304 * clampedAcc) / 100)}
            height="18"
            rx="9"
            fill="#2563EB"
          />
          {/* Tiny center axis notch */}
          <line x1="160" y1="39" x2="160" y2="63" stroke={dark ? '#475569' : '#FFFFFF'} strokeWidth="1.5" opacity="0.9" />
          <text x="16" y="73" fontSize="10" fill={inkMuted} fontFamily="var(--borv-font-mono)">0%</text>
          <text x="152" y="73" fontSize="10" fill={inkMuted} fontFamily="var(--borv-font-mono)">50%</text>
          <text x="284" y="73" fontSize="10" fill={inkMuted} fontFamily="var(--borv-font-mono)">100%</text>
        </svg>
      </div>

      {/* Minimal error cause dots row */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px]" style={{ color: inkMuted }}>
        {totalTags > 0 ? (
          tagEntries.slice(0, 4).map(([key, val]) => (
            <span key={key} className="inline-flex items-center gap-1.5 font-mono-tab">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: TAG_COLORS[key] || '#94A3B8' }} />
              {ERROR_TAG_LABELS[key] || key} {Math.round((val / totalTags) * 100)}%
            </span>
          ))
        ) : (
          <span>暂无错因标记数据</span>
        )}
      </div>

      {/* VECTRA Emerald Balance Slider + Soft Mint Pill */}
      <div className="flex flex-col items-center gap-2 pt-1">
        <div className="w-full h-[6px] rounded-full relative" style={{ background: barTrack }}>
          <div
            className="h-full rounded-full"
            style={{
              width: `${Math.max(8, clampedAcc)}%`,
              background: healthy ? '#22C55E' : '#F59E0B',
            }}
          />
          <span
            className="w-3.5 h-3.5 rounded-full bg-white border-2 absolute top-1/2 -translate-y-1/2 -translate-x-1/2 shadow-sm"
            style={{
              left: `${Math.max(4, Math.min(96, clampedAcc))}%`,
              borderColor: healthy ? '#22C55E' : '#F59E0B',
            }}
          />
        </div>
        <span
          className="px-3 py-1 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1.5"
          style={{
            background: healthy ? 'var(--admin-mint-bg)' : 'var(--borv-amber-soft)',
            color: healthy ? 'var(--admin-mint-ink)' : 'var(--borv-amber)',
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ background: healthy ? '#22C55E' : 'var(--borv-amber)' }}
          />
          {healthy ? '状态均衡' : '需攻克错题'}
        </span>
      </div>
    </div>
  );
}
