import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { stripEmoji } from '../utils/emoji';
import { GitBranch, Minus, Play, Plus, X } from 'lucide-react';
import type { Question, SubjectBank, SubjectProgress } from '../types/quiz';
import { buildConceptGraph, getNeighborhoodNodeIds } from '../utils/smartDeck';

export interface ConceptGraphModalProps {
  open: boolean;
  onClose: () => void;
  subject: SubjectBank;
  progress: SubjectProgress;
  isDark: boolean;
  onJumpQuestion: (uid: string) => void;
  onStartCluster: (label: string, questions: Question[]) => void;
}

type FacetState = 'include' | 'exclude';

function masteryColor(mastery: number): string {
  if (mastery < 40) return '#FF5233';
  if (mastery < 65) return '#F59E0B';
  if (mastery < 82) return '#0000FF';
  return '#10B981';
}

function getShortStem(raw: string): string {
  return raw
    .replace(/\$\$[\s\S]+?\$\$/g, ' [公式] ')
    .replace(/\$([^$\n]+?)\$/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ConceptGraphModal({
  open,
  onClose,
  subject,
  progress,
  isDark,
  onJumpQuestion,
  onStartCluster,
}: ConceptGraphModalProps) {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [hops, setHops] = useState<number>(1);
  const [facets, setFacets] = useState<Record<string, FacetState>>({});

  const graph = useMemo(() => buildConceptGraph(subject, progress), [subject, progress]);

  useEffect(() => {
    if (!open) return;
    setFocusNodeId(null);
    setFacets({});
  }, [open, subject.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const neighborhood = useMemo(() => {
    if (!focusNodeId) return null;
    return getNeighborhoodNodeIds(focusNodeId, graph.links, hops);
  }, [focusNodeId, graph.links, hops]);

  const cycleFacet = (concept: string) => {
    setFacets((prev) => {
      const cur = prev[concept];
      const next = { ...prev };
      if (!cur) next[concept] = 'include';
      else if (cur === 'include') next[concept] = 'exclude';
      else delete next[concept];
      return next;
    });
  };

  const matchedQuestions = useMemo(() => {
    const includes = Object.entries(facets)
      .filter(([, st]) => st === 'include')
      .map(([k]) => k);
    const excludes = Object.entries(facets)
      .filter(([, st]) => st === 'exclude')
      .map(([k]) => k);

    return subject.questions.filter((q) => {
      const tags = graph.conceptsByUid[q.uid] ?? [];
      if (neighborhood && !tags.some((t) => neighborhood.has(t))) return false;
      if (includes.length > 0 && !includes.every((t) => tags.includes(t))) return false;
      if (excludes.length > 0 && excludes.some((t) => tags.includes(t))) return false;
      return true;
    });
  }, [subject.questions, graph.conceptsByUid, neighborhood, facets]);

  useEffect(() => {
    if (!open || !chartRef.current) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const chart = echarts.init(chartRef.current);
    instanceRef.current = chart;

    const nodes = graph.nodes.slice(0, 48).map((n) => {
      const inFocus = !neighborhood || neighborhood.has(n.id);
      const isCenter = focusNodeId === n.id;
      const size = Math.max(18, Math.min(54, 16 + n.count * 2.4));
      return {
        id: n.id,
        name: n.name,
        value: n.mastery,
        symbolSize: isCenter ? size + 8 : size,
        itemStyle: {
          color: masteryColor(n.mastery),
          opacity: inFocus ? 0.96 : 0.18,
          borderColor: isCenter ? '#D8FF2B' : isDark ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.9)',
          borderWidth: isCenter ? 3.5 : 1.5,
        },
        label: {
          show: inFocus,
          formatter: () => stripEmoji(n.name),
          color: isDark ? '#F4F6FB' : '#0B0D14',
          fontSize: isCenter ? 12 : 10.5,
          fontWeight: isCenter ? 700 : 500,
        },
      };
    });

    const nodeIdSet = new Set(nodes.map((n) => n.id));
    const links = graph.links
      .filter((l) => nodeIdSet.has(l.source) && nodeIdSet.has(l.target))
      .map((l) => {
        const active = !neighborhood || (neighborhood.has(l.source) && neighborhood.has(l.target));
        return {
          source: l.source,
          target: l.target,
          value: l.weight,
          lineStyle: {
            width: Math.max(1, Math.min(5, l.weight * 0.85)),
            opacity: active ? 0.42 : 0.06,
            color: isDark ? '#8EC8FF' : '#7C8497',
          },
        };
      });

    chart.setOption({
      animation: !reducedMotion,
      tooltip: {
        trigger: 'item',
        formatter: (params: { dataType?: string; name?: string; value?: number; data?: { symbolSize?: number } }) => {
          if (params.dataType === 'node' && params.name) {
            const node = graph.nodes.find((n) => n.id === params.name);
            return `${stripEmoji(params.name)}<br/>题目数：${node?.count ?? 0}<br/>掌握度：${node?.mastery ?? 0}%`;
          }
          return '';
        },
        backgroundColor: isDark ? 'rgba(18,22,34,0.92)' : 'rgba(255,255,255,0.94)',
        borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(11,13,20,0.08)',
        textStyle: { color: isDark ? '#F4F6FB' : '#0B0D14', fontSize: 12 },
      },
      series: [
        {
          type: 'graph',
          layout: 'force',
          roam: true,
          draggable: true,
          data: nodes,
          links,
          force: {
            repulsion: 180,
            edgeLength: [48, 120],
            gravity: 0.08,
          },
          emphasis: {
            focus: 'adjacency',
          },
        },
      ],
    });

    chart.on('click', (params: { dataType?: string; name?: string }) => {
      if (params.dataType === 'node' && params.name) {
        setFocusNodeId((prev) => (prev === params.name ? null : params.name!));
      }
    });

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(chartRef.current);

    return () => {
      ro.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, [open, graph, focusNodeId, neighborhood, isDark]);

  if (!open) return null;

  const clusterLabel = focusNodeId
    ? `${focusNodeId}（${hops}跳）`
    : Object.keys(facets).length > 0
      ? '筛选簇'
      : '全部概念';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
        onClick={onClose}
      />
      <div
        className="relative z-10 w-full max-w-[1040px] borv-glass overflow-hidden flex flex-col"
        style={{ background: 'var(--borv-glass-strong)', borderRadius: '28px', maxHeight: '90vh' }}
        role="dialog"
        aria-modal="true"
        aria-label="概念关系图谱"
      >
        {/* Header */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b"
          style={{ borderColor: 'var(--borv-surface-hover)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center"
              style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
            >
              <GitBranch size={18} />
            </div>
            <div>
              <h2 className="text-[16px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                概念图谱
              </h2>
              <p className="text-[11.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
                {subject.name} · 点击节点聚焦 · 红&lt;40% 橙&lt;65% 蓝&lt;82% 绿≥82%
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {focusNodeId && (
              <div className="flex items-center gap-2 px-3 py-1 rounded-full" style={{ background: 'var(--borv-surface-subtle)' }}>
                <span className="text-[11px] font-semibold" style={{ color: 'var(--borv-ink-secondary)' }}>
                  邻域 {hops} 跳
                </span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={1}
                  value={hops}
                  onChange={(e) => setHops(Number(e.target.value))}
                  className="w-16 accent-[#0000FF]"
                  aria-label="邻域跳数"
                />
                <button
                  type="button"
                  onClick={() => setFocusNodeId(null)}
                  className="text-[11px] font-bold cursor-pointer"
                  style={{ color: 'var(--borv-klein-text)' }}
                >
                  清除
                </button>
              </div>
            )}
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
        </div>

        {/* Main Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[13fr_10fr]">
          {/* Graph */}
          <div className="min-h-[300px] lg:min-h-[460px] p-3 border-b lg:border-b-0 lg:border-r" style={{ borderColor: 'var(--borv-surface-hover)' }}>
            <div ref={chartRef} className="w-full h-full min-h-[280px]" />
          </div>

          {/* Facets + Matched List */}
          <div className="flex flex-col min-h-0">
            <div className="p-4 border-b space-y-2.5" style={{ borderColor: 'var(--borv-surface-hover)' }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold" style={{ color: 'var(--borv-ink-secondary)' }}>
                  概念筛选（点 1 次包含 +，2 次排除 -）
                </span>
                <button
                  type="button"
                  disabled={matchedQuestions.length === 0}
                  onClick={() => {
                    onStartCluster(clusterLabel, matchedQuestions);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 px-3 h-7 rounded-full text-[11.5px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                  style={{ background: '#0000FF', color: '#FFFFFF' }}
                >
                  <Play size={11} /> 刷此簇题目 ({matchedQuestions.length})
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-[110px] overflow-y-auto borv-scroll">
                {graph.nodes.slice(0, 24).map((node) => {
                  const st = facets[node.id];
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => cycleFacet(node.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer"
                      style={
                        st === 'include'
                          ? { background: '#D8FF2B', color: '#0B0D14' }
                          : st === 'exclude'
                            ? { background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }
                            : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                      }
                    >
                      {st === 'include' && <Plus size={10} />}
                      {st === 'exclude' && <Minus size={10} />}
                      <span>{node.name}</span>
                      <span className="font-mono-tab opacity-70">{node.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto borv-scroll p-3 space-y-2">
              {matchedQuestions.length === 0 ? (
                <div
                  className="rounded-[18px] py-10 text-center text-[13px]"
                  style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-muted)' }}
                >
                  当前概念组合下暂无题目。
                </div>
              ) : (
                matchedQuestions.slice(0, 60).map((q) => (
                  <button
                    key={q.uid}
                    type="button"
                    onClick={() => {
                      onJumpQuestion(q.uid);
                      onClose();
                    }}
                    className="w-full text-left rounded-[16px] px-3.5 py-2.5 flex flex-col gap-1 cursor-pointer"
                    style={{ background: 'var(--borv-surface-subtle)' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="px-2 py-0 rounded-full text-[10px] font-bold"
                        style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }}
                      >
                        {q.typeLabel}
                      </span>
                      <span className="text-[10.5px] truncate" style={{ color: 'var(--borv-ink-muted)' }}>
                        {q.section}
                      </span>
                    </div>
                    <div className="text-[12.5px] line-clamp-2" style={{ color: 'var(--borv-ink)' }}>
                      {getShortStem(q.question)}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
