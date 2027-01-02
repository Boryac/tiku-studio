import { useMemo, useState } from 'react';
import type { SubjectBank } from '../types/quiz';
import type { AdminOverviewData, AdminWrongRankItem } from './adminApi';

interface KnowledgeBayStageProps {
  subjects: SubjectBank[];
  subjectStats: AdminOverviewData['subjectStats'];
  topWrongItems: AdminWrongRankItem[];
  dark: boolean;
  onJumpToTab: (tab: 'wrong' | 'bank') => void;
}

interface BayModule {
  id: string;
  code: string;
  label: string;
  detail: string;
  metric: string;
  active: boolean;
  isEmpty?: boolean;
  tier: number; // 0 = bottom, 1 = top
  col: number;  // 0..3
  subjectId?: string;
}

const ISO_ORIGIN_X = 112;
const ISO_ORIGIN_Y = 236;
const STEP_X = 148;
const STEP_Y = 30;
const TIER_H = 82;
const BOX_W = 136;
const BOX_H = 72;
const DEPTH_X = 48;
const DEPTH_Y = -28;

function buildCubePoints(ox: number, oy: number) {
  // Front-left corner = (ox, oy)
  const fl = [ox, oy];
  const fr = [ox + BOX_W, oy - 26];
  const bl = [ox + DEPTH_X, oy + DEPTH_Y];
  const br = [ox + BOX_W + DEPTH_X, oy - 26 + DEPTH_Y];

  const flt = [fl[0], fl[1] - BOX_H];
  const frt = [fr[0], fr[1] - BOX_H];
  const blt = [bl[0], bl[1] - BOX_H];
  const brt = [br[0], br[1] - BOX_H];

  const poly = (pts: number[][]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  return {
    topFace: poly([flt, blt, brt, frt]),
    frontFace: poly([fl, fr, frt, flt]),
    sideFace: poly([fr, br, brt, frt]),
    frontCenter: [ox + BOX_W * 0.5, oy - BOX_H * 0.5 - 13],
    topCenter: [ox + BOX_W * 0.5 + DEPTH_X * 0.5, oy - BOX_H - 13 + DEPTH_Y * 0.5],
    fl, fr, bl, br, flt, frt, blt, brt,
  };
}

export function KnowledgeBayStage({
  subjects,
  subjectStats,
  topWrongItems,
  dark,
  onJumpToTab,
}: KnowledgeBayStageProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const modules = useMemo<BayModule[]>(() => {
    const statMap: Record<string, AdminOverviewData['subjectStats'][number]> = {};
    for (const s of subjectStats) statMap[s.subjectId] = s;

    const items: Omit<BayModule, 'tier' | 'col'>[] = [];
    for (const s of subjects) {
      const st = statMap[s.id];
      const short = (s.shortName || s.name).toUpperCase().slice(0, 5);
      items.push({
        id: `sub-${s.id}`,
        code: short,
        label: s.name,
        detail: st ? `${st.attemptedUsers} 人 · ${st.totalAnswers} 次作答` : `共 ${s.questions.length} 题`,
        metric: st ? `${st.accuracyPct}%` : `${s.questions.length} 题`,
        active: Boolean(st && st.totalAnswers > 0),
        subjectId: s.id,
      });
    }

    if (topWrongItems.length > 0) {
      const hot = topWrongItems[0];
      const sub = subjects.find((s) => s.id === hot.subjectId);
      items.push({
        id: 'hot-wrong',
        code: 'ERR',
        label: '高频易错焦点',
        detail: `${sub?.shortName || hot.subjectId} · 错 ${hot.wrongUsers}/${hot.attemptedUsers} 人`,
        metric: `${hot.errorRate}%`,
        active: true,
        subjectId: hot.subjectId,
      });
    }

    // Add up to 1 more top wrong cluster if available
    if (topWrongItems.length > 1) {
      const hot2 = topWrongItems[1];
      const sub2 = subjects.find((s) => s.id === hot2.subjectId);
      items.push({
        id: 'hot-wrong-2',
        code: 'RISK',
        label: '次高错题焦点',
        detail: `${sub2?.shortName || hot2.subjectId} · 错 ${hot2.wrongUsers}/${hot2.attemptedUsers} 人`,
        metric: `${hot2.errorRate}%`,
        active: true,
        subjectId: hot2.subjectId,
      });
    }

    // Map into 2 tiers × 4 cols (8 slots), placing active cubes like VECTRA's balanced cargo layout
    const slotOrder: Array<[number, number]> = [
      [1, 1], // top mid-left (featured like C03)
      [0, 0], // bottom left (like C05)
      [0, 2], // bottom mid-right (like C11)
      [1, 2], // top mid-right (like C08)
      [0, 1],
      [1, 0],
      [0, 3],
      [1, 3],
    ];

    const grid: BayModule[] = [];
    for (let i = 0; i < 8; i++) {
      const [tier, col] = slotOrder[i];
      const src = items[i];
      if (src) {
        grid.push({ ...src, tier, col });
      } else {
        grid.push({
          id: `empty-${tier}-${col}`,
          code: `B0${i + 1}`,
          label: '空余题库舱位',
          detail: '点击前往新增题目',
          metric: '+',
          active: false,
          isEmpty: true,
          tier,
          col,
        });
      }
    }

    // Painter's algorithm sort: back/bottom first, front/top last
    return grid.sort((a, b) => a.tier - b.tier || b.col - a.col);
  }, [subjects, subjectStats, topWrongItems]);

  const hovered = modules.find((m) => m.id === hoveredId) || modules.find((m) => m.active);

  return (
    <div className="relative w-full flex flex-col items-center justify-center select-none">
      {/* Subtle floating readout chip matching VECTRA minimal telemetry */}
      <div
        className="mb-1 px-3 py-1 rounded-full text-[12px] font-medium flex items-center gap-2 transition-all"
        style={{
          background: dark ? 'rgba(20,25,39,0.72)' : 'rgba(255,255,255,0.78)',
          border: dark ? '1px solid rgba(255,255,255,0.10)' : '1px solid #E6EDF6',
          color: dark ? '#E2E8F0' : '#334155',
        }}
      >
        <span
          className="w-1.5 h-1.5 rounded-full"
          style={{ background: hovered?.active ? '#2563EB' : '#94A3B8' }}
        />
        <span className="font-semibold">{hovered?.label}</span>
        <span style={{ color: dark ? '#B3C3D9' : '#64748B' }}>{hovered?.detail}</span>
      </div>

      {/* Pure Vector 2.5D Isometric Cargo Bay directly on open canvas */}
      <svg
        viewBox="0 0 800 300"
        className="w-full h-auto max-w-[780px] overflow-visible"
        role="img"
        aria-label="全站知识舱位立体视图"
      >
        <defs>
          <radialGradient id="kb-ground-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={dark ? 'rgba(0,0,0,0.55)' : 'rgba(37,99,235,0.14)'} />
            <stop offset="65%" stopColor={dark ? 'rgba(0,0,0,0.18)' : 'rgba(15,23,42,0.06)'} />
            <stop offset="100%" stopColor="rgba(15,23,42,0)" />
          </radialGradient>
          <linearGradient id="kb-blue-top" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
          <linearGradient id="kb-blue-front" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id="kb-blue-side" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1E40AF" />
          </linearGradient>
          <linearGradient id="kb-empty-top" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={dark ? '#252E42' : '#FFFFFF'} />
            <stop offset="100%" stopColor={dark ? '#1E2538' : '#F1F5FA'} />
          </linearGradient>
          <linearGradient id="kb-empty-front" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={dark ? '#1B2233' : '#F5F8FC'} />
            <stop offset="100%" stopColor={dark ? '#161C2B' : '#E7EDF6'} />
          </linearGradient>
          <linearGradient id="kb-empty-side" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={dark ? '#151A28' : '#E2E9F3'} />
            <stop offset="100%" stopColor={dark ? '#111521' : '#D5DFEC'} />
          </linearGradient>
        </defs>

        {/* Ground Ambient Shadow */}
        <ellipse cx="425" cy="242" rx="345" ry="42" fill="url(#kb-ground-shadow)" />

        {/* Isometric Chassis Base Rail (like VECTRA open container deck) */}
        <g opacity={dark ? 0.55 : 0.92}>
          <polygon
            points="92,246 694,132 752,102 150,214"
            fill={dark ? '#1E293B' : '#FFFFFF'}
            stroke={dark ? '#334155' : '#D6DFEC'}
            strokeWidth="1.2"
          />
          <polygon
            points="92,246 694,132 694,142 92,256"
            fill={dark ? '#0F172A' : '#E2E8F0'}
            stroke={dark ? '#334155' : '#CBD5E1'}
            strokeWidth="1"
          />
          <polygon
            points="694,132 752,102 752,112 694,142"
            fill={dark ? '#0B1120' : '#CBD5E1'}
          />
          {/* Subtle back corner uprights */}
          <line x1="150" y1="214" x2="150" y2="52" stroke={dark ? '#334155' : '#CBD5E1'} strokeWidth="1.2" strokeDasharray="3 3" />
          <line x1="752" y1="102" x2="752" y2="-6" stroke={dark ? '#334155' : '#CBD5E1'} strokeWidth="1.2" strokeDasharray="3 3" opacity="0.6" />
          <line x1="150" y1="52" x2="752" y2="-6" stroke={dark ? '#334155' : '#D8E1EE'} strokeWidth="1.1" strokeDasharray="4 4" opacity="0.7" />
        </g>

        {/* Isometric Cubes (2 tiers × 4 cols) */}
        {modules.map((m) => {
          const ox = ISO_ORIGIN_X + m.col * STEP_X;
          const oy = ISO_ORIGIN_Y - m.col * STEP_Y - m.tier * TIER_H;
          const c = buildCubePoints(ox, oy);
          const isHover = hoveredId === m.id;
          const isBlue = m.active && !m.isEmpty;

          return (
            <g
              key={m.id}
              onMouseEnter={() => setHoveredId(m.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onJumpToTab(m.isEmpty ? 'bank' : 'wrong')}
              style={{
                cursor: 'pointer',
                transform: isHover && !prefersReducedMotion ? 'translateY(-7px)' : 'translateY(0px)',
                transition: prefersReducedMotion ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {/* Top Face */}
              <polygon
                points={c.topFace}
                fill={isBlue ? 'url(#kb-blue-top)' : 'url(#kb-empty-top)'}
                stroke={isBlue ? 'rgba(255,255,255,0.45)' : dark ? '#334155' : '#DCE4F0'}
                strokeWidth="1"
              />
              {/* Front-Left Face */}
              <polygon
                points={c.frontFace}
                fill={isBlue ? 'url(#kb-blue-front)' : 'url(#kb-empty-front)'}
                stroke={isBlue ? 'rgba(255,255,255,0.28)' : dark ? '#2D3748' : '#D8E1EE'}
                strokeWidth="1"
              />
              {/* Right Side Face */}
              <polygon
                points={c.sideFace}
                fill={isBlue ? 'url(#kb-blue-side)' : 'url(#kb-empty-side)'}
                stroke={isBlue ? 'rgba(255,255,255,0.18)' : dark ? '#243044' : '#CFD9E8'}
                strokeWidth="1"
              />

              {/* Subtle ribbed acrylic lines on blue boxes */}
              {isBlue && (
                <g opacity="0.22" stroke="#FFFFFF" strokeWidth="1">
                  <line x1={ox + BOX_W * 0.25} y1={oy - 6} x2={ox + BOX_W * 0.25} y2={oy - BOX_H - 2} />
                  <line x1={ox + BOX_W * 0.5} y1={oy - 13} x2={ox + BOX_W * 0.5} y2={oy - BOX_H - 9} />
                  <line x1={ox + BOX_W * 0.75} y1={oy - 20} x2={ox + BOX_W * 0.75} y2={oy - BOX_H - 16} />
                </g>
              )}

              {/* Crisp tilted label on front face */}
              <g transform={`translate(${c.frontCenter[0]}, ${c.frontCenter[1]}) skewY(-10.8)`}>
                {isBlue ? (
                  <>
                    <text
                      x="0"
                      y="-7"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="12"
                      fontWeight="600"
                      fontFamily="var(--borv-font-mono)"
                      style={{ letterSpacing: '0.06em' }}
                    >
                      {m.code}
                    </text>
                    <text
                      x="0"
                      y="13"
                      textAnchor="middle"
                      fill="rgba(255,255,255,0.9)"
                      fontSize="11.5"
                      fontWeight="500"
                      fontFamily="var(--borv-font-mono)"
                    >
                      {m.metric}
                    </text>
                  </>
                ) : (
                  <>
                    <circle r="11" fill={dark ? 'rgba(255,255,255,0.06)' : '#FFFFFF'} stroke={dark ? '#334155' : '#DDE5F0'} strokeWidth="1" />
                    <text
                      x="0"
                      y="4.5"
                      textAnchor="middle"
                      fill={dark ? '#B3C3D9' : '#94A3B8'}
                      fontSize="14"
                      fontWeight="500"
                    >
                      +
                    </text>
                  </>
                )}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
