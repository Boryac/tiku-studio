import { useMemo, useState } from 'react';
import { Download, Eye, Pencil, Search, X } from 'lucide-react';
import type * as echarts from 'echarts';
import type { SubjectBank } from '../types/quiz';
import { MathText } from '../components/MathText';
import { EChartBox } from './EChartBox';
import {
  ERROR_TAG_LABELS,
  KIND_LABELS,
  type AdminWrongRankData,
  type AdminWrongRankItem,
} from './adminApi';

interface AdminWrongRankProps {
  data: AdminWrongRankData;
  subjects: SubjectBank[];
  dark: boolean;
  onEditQuestion: (subjectId: string, uid: string) => void;
}

type SortKey = 'score' | 'rate' | 'users';

export function AdminWrongRank({ data, subjects, dark, onEditQuestion }: AdminWrongRankProps) {
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('score');
  const [keyword, setKeyword] = useState('');
  const [previewItem, setPreviewItem] = useState<AdminWrongRankItem | null>(null);

  const lookupMap = useMemo(() => {
    const map = new Map<string, { subject: SubjectBank; question: SubjectBank['questions'][number] }>();
    for (const s of subjects) {
      for (const q of s.questions) {
        map.set(`${s.id}::${q.uid}`, { subject: s, question: q });
      }
    }
    return map;
  }, [subjects]);

  const enriched = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const list = data.items
      .map((item) => {
        const hit = lookupMap.get(`${item.subjectId}::${item.uid}`);
        return { ...item, subject: hit?.subject, question: hit?.question };
      })
      .filter((row) => {
        if (subjectFilter !== 'all' && row.subjectId !== subjectFilter) return false;
        if (kindFilter !== 'all' && row.question?.kind !== kindFilter) return false;
        if (kw) {
          const text = `${row.question?.question || ''} ${row.uid} ${row.subject?.name || ''}`.toLowerCase();
          if (!text.includes(kw)) return false;
        }
        return true;
      });

    list.sort((a, b) => {
      if (sortBy === 'rate') return b.errorRate - a.errorRate || b.wrongUsers - a.wrongUsers;
      if (sortBy === 'users') return b.wrongUsers - a.wrongUsers || b.errorRate - a.errorRate;
      return b.wilsonScore - a.wilsonScore || b.wrongUsers - a.wrongUsers;
    });
    return list;
  }, [data.items, lookupMap, subjectFilter, kindFilter, sortBy, keyword]);

  const inkMuted = dark ? '#B3C3D9' : '#64748B';
  const gridLine = dark ? '#3B485B' : 'rgba(15,23,42,0.06)';

  const subjectChartOption = useMemo<echarts.EChartsOption>(() => {
    const rows = data.subjectErrorSummary;
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 10, right: 24, top: 12, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: rows.map((r) => {
          const sub = subjects.find((s) => s.id === r.subjectId);
          return sub?.shortName || r.subjectId;
        }),
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: inkMuted, fontSize: 12 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: inkMuted, fontSize: 11 },
      },
      series: [
        {
          name: '错题数',
          type: 'bar',
          barMaxWidth: 36,
          data: rows.map((r) => r.wrongQuestions),
          itemStyle: { color: '#1D5BFF', borderRadius: [8, 8, 2, 2] },
        },
        {
          name: '累计做错人次',
          type: 'bar',
          barMaxWidth: 36,
          data: rows.map((r) => r.totalWrongUsers),
          itemStyle: { color: '#FF7A59', borderRadius: [8, 8, 2, 2] },
        },
      ],
    };
  }, [data.subjectErrorSummary, subjects, inkMuted, gridLine]);

  const tagChartOption = useMemo<echarts.EChartsOption>(() => {
    const entries = Object.entries(data.errorTagTotals).map(([k, v]) => ({
      name: ERROR_TAG_LABELS[k] || k,
      value: v,
    }));
    const hasData = entries.some((e) => e.value > 0);
    return {
      tooltip: { trigger: 'item', formatter: '{b}: {c} 次 ({d}%)' },
      series: [
        {
          type: 'pie',
          radius: ['48%', '76%'],
          itemStyle: { borderRadius: 8, borderColor: dark ? '#161B2A' : '#FFFFFF', borderWidth: 3 },
          label: { color: inkMuted, fontSize: 11.5, formatter: '{b}\n{d}%' },
          data: hasData
            ? entries.map((e, i) => ({
                ...e,
                itemStyle: { color: ['#1D5BFF', '#FF7A59', '#F59E0B', '#10B981'][i % 4] },
              }))
            : [{ name: '暂无错因标记', value: 1, itemStyle: { color: gridLine } }],
        },
      ],
    };
  }, [data.errorTagTotals, dark, inkMuted, gridLine]);

  const handleExportCsv = () => {
    const header = ['排名', '科目', '题型', 'UID', '错误率%', '做错人数', '作答人数', '最常误选', '主要错因', '题干'];
    const lines = enriched.map((r, idx) => [
      idx + 1,
      r.subject?.shortName || r.subjectId,
      r.question ? KIND_LABELS[r.question.kind] || r.question.kind : '',
      r.uid,
      r.errorRate,
      r.wrongUsers,
      r.attemptedUsers,
      r.topWrongOption || '',
      r.topErrorTag ? ERROR_TAG_LABELS[r.topErrorTag] || r.topErrorTag : '',
      `"${(r.question?.question || '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`,
    ]);
    const csv = '\uFEFF' + [header.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tiku-wrong-rank-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewHit = previewItem ? lookupMap.get(`${previewItem.subjectId}::${previewItem.uid}`) : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section
          className="lg:col-span-8 p-5 flex flex-col gap-2"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[16px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
              各科错题分布对比
            </h3>
            <span className="text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
              蓝柱：错题数量 · 橙柱：做错人次
            </span>
          </div>
          <EChartBox option={subjectChartOption} height={220} />
        </section>

        <section
          className="lg:col-span-4 p-5 flex flex-col gap-2"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <h3 className="text-[16px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
            全站错因占比
          </h3>
          <EChartBox option={tagChartOption} height={220} />
        </section>
      </div>

      {/* Filters + Table Card */}
      <section
        className="p-5 flex flex-col gap-4"
        style={{
          background: 'var(--admin-card)',
          borderRadius: '24px',
          border: '1px solid var(--admin-border)',
          boxShadow: 'var(--admin-shadow)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3.5 py-2 rounded-full text-[12.5px] font-semibold outline-none cursor-pointer"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
            >
              <option value="all">全部科目</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortName || s.name}
                </option>
              ))}
            </select>

            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              className="px-3.5 py-2 rounded-full text-[12.5px] font-semibold outline-none cursor-pointer"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
            >
              <option value="all">全部题型</option>
              {Object.entries(KIND_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <div className="p-1 rounded-full flex items-center gap-1" style={{ background: 'var(--admin-subtle)' }}>
              {([
                ['score', '综合易错度'],
                ['rate', '错误率'],
                ['users', '做错人数'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSortBy(key)}
                  className="px-3 py-1 rounded-full text-[12px] font-bold cursor-pointer"
                  style={{
                    background: sortBy === key ? 'var(--admin-blue-grad)' : 'transparent',
                    color: sortBy === key ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                    boxShadow: sortBy === key ? 'var(--admin-blue-glow)' : 'none',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--borv-ink-muted)' }} />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索题干或编号…"
                className="pl-8 pr-3 py-2 rounded-full text-[12.5px] outline-none w-[190px]"
                style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
              />
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-full text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
            >
              <Download size={14} /> 导出表格
            </button>
          </div>
        </div>

        <div className="overflow-x-auto borv-scroll">
          <table className="w-full border-collapse text-left min-w-[820px]">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--admin-border)', color: 'var(--borv-ink-muted)' }} className="text-[12px]">
                <th className="py-2.5 px-2 w-12">排名</th>
                <th className="py-2.5 px-2 w-28">科目/题型</th>
                <th className="py-2.5 px-2">题干预览</th>
                <th className="py-2.5 px-2 w-36">错误率</th>
                <th className="py-2.5 px-2 w-24">做错/作答</th>
                <th className="py-2.5 px-2 w-28">最常误选</th>
                <th className="py-2.5 px-2 w-28">主要错因</th>
                <th className="py-2.5 px-2 w-32 text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {enriched.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>
                    没有找到符合条件的错题记录
                  </td>
                </tr>
              ) : (
                enriched.map((row, idx) => (
                  <tr
                    key={`${row.subjectId}-${row.uid}`}
                    style={{ borderBottom: '1px solid var(--admin-border)' }}
                    className="text-[13px]"
                  >
                    <td className="py-3 px-2 font-mono-tab font-bold">
                      <span
                        className="inline-flex w-6 h-6 rounded-full items-center justify-center text-[11px] text-white"
                        style={{ background: idx < 3 ? '#FF5233' : idx < 10 ? '#F59E0B' : '#94A3B8' }}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td className="py-3 px-2">
                      <div className="font-semibold text-[12px]" style={{ color: 'var(--borv-ink)' }}>
                        {row.subject?.shortName || row.subjectId}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>
                        {row.question ? KIND_LABELS[row.question.kind] || row.question.kind : '未知题型'}
                      </div>
                    </td>
                    <td className="py-3 px-2 max-w-[340px]">
                      <div className="line-clamp-2 text-[12.5px]" style={{ color: 'var(--borv-ink)' }}>
                        {row.question ? row.question.question : `编号 ${row.uid}`}
                      </div>
                    </td>
                    <td className="py-3 px-2">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--admin-subtle)' }}>
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, row.errorRate)}%`,
                              background: row.errorRate >= 70 ? '#FF5233' : row.errorRate >= 45 ? '#F59E0B' : '#1D5BFF',
                            }}
                          />
                        </div>
                        <span className="font-mono-tab font-bold text-[12px] w-9 text-right" style={{ color: 'var(--borv-ink)' }}>
                          {row.errorRate}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-2 font-mono-tab text-[12.5px]" style={{ color: 'var(--borv-ink-secondary)' }}>
                      {row.wrongUsers} / {row.attemptedUsers} 人
                    </td>
                    <td className="py-3 px-2">
                      {row.topWrongOption ? (
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-bold font-mono-tab"
                          style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                        >
                          选 {row.topWrongOption} ({row.topWrongOptionPct}%)
                        </span>
                      ) : (
                        <span className="text-[11.5px]" style={{ color: 'var(--borv-ink-muted)' }}>-</span>
                      )}
                    </td>
                    <td className="py-3 px-2">
                      {row.topErrorTag ? (
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                          style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink-secondary)' }}
                        >
                          {ERROR_TAG_LABELS[row.topErrorTag] || row.topErrorTag}
                        </span>
                      ) : (
                        <span className="text-[11.5px]" style={{ color: 'var(--borv-ink-muted)' }}>未标记</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(row)}
                        className="p-1.5 rounded-full cursor-pointer mr-1"
                        style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink-secondary)' }}
                        title="查看题目详情"
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditQuestion(row.subjectId, row.uid)}
                        className="px-2.5 py-1 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        style={{ background: 'rgba(29,91,255,0.12)', color: 'var(--admin-link, #1D5BFF)' }}
                      >
                        <Pencil size={12} /> 改题
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(11,13,20,0.45)', backdropFilter: 'blur(6px) saturate(140%)', WebkitBackdropFilter: 'blur(6px) saturate(140%)' }}
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full max-w-[680px] max-h-[85vh] overflow-y-auto borv-scroll p-6 flex flex-col gap-4"
            style={{
              background: 'var(--admin-card)',
              borderRadius: '28px',
              border: '1px solid var(--admin-border)',
              boxShadow: 'var(--admin-shadow)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full text-[11.5px] font-bold" style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}>
                  错误率 {previewItem.errorRate}%
                </span>
                <span className="text-[12.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
                  {previewHit?.subject.name || previewItem.subjectId} · {previewHit?.question ? KIND_LABELS[previewHit.question.kind] : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
              >
                <X size={15} />
              </button>
            </div>

            {previewHit?.question ? (
              <>
                <div className="text-[15px] font-semibold leading-relaxed" style={{ color: 'var(--borv-ink)' }}>
                  <MathText text={previewHit.question.question} />
                </div>
                {previewHit.question.options && (
                  <div className="flex flex-col gap-2">
                    {Object.entries(previewHit.question.options).map(([k, v]) => {
                      const isAns = previewHit.question.answer.toUpperCase().includes(k.toUpperCase());
                      return (
                        <div
                          key={k}
                          className="px-3.5 py-2.5 rounded-[14px] text-[13.5px] flex items-start gap-2"
                          style={{
                            background: isAns ? 'var(--borv-emerald-soft)' : 'var(--admin-subtle)',
                            color: isAns ? 'var(--borv-emerald-text)' : 'var(--borv-ink)',
                          }}
                        >
                          <strong className="font-mono-tab shrink-0">{k}.</strong>
                          <MathText text={v} />
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="p-4 rounded-[16px] flex flex-col gap-2" style={{ background: 'var(--admin-subtle)' }}>
                  <div className="text-[12.5px] font-bold" style={{ color: 'var(--borv-ink)' }}>
                    标准答案：<span style={{ color: 'var(--borv-emerald-text)' }}><MathText text={previewHit.question.answer} /></span>
                  </div>
                  {previewHit.question.explanation && (
                    <div className="text-[13px] leading-relaxed" style={{ color: 'var(--borv-ink-secondary)' }}>
                      <MathText text={previewHit.question.explanation} />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>当前题库中未找到编号 {previewItem.uid}</div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const sid = previewItem.subjectId;
                  const uid = previewItem.uid;
                  setPreviewItem(null);
                  onEditQuestion(sid, uid);
                }}
                className="px-4 py-2 rounded-full text-[13px] font-bold text-white cursor-pointer"
                style={{ background: '#1D5BFF' }}
              >
                去编辑这道题
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
