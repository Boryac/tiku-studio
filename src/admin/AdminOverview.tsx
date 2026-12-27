import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Check,
  Clock,
  Layers,
  Plus,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import type * as echarts from 'echarts';
import type { SubjectBank } from '../types/quiz';
import { EChartBox } from './EChartBox';
import {
  ERROR_TAG_LABELS,
  formatBytes,
  formatUptime,
  type AdminOverviewData,
  type AdminWrongRankItem,
} from './adminApi';

interface AdminOverviewProps {
  data: AdminOverviewData;
  subjects: SubjectBank[];
  topWrongItems: AdminWrongRankItem[];
  dark: boolean;
  onJumpToTab: (tab: 'overview' | 'wrong' | 'bank' | 'users' | 'system') => void;
  onEditQuestion: (subjectId: string, uid: string) => void;
}

type StageView = 'bays' | 'trend' | 'hourly' | 'accuracy';

export function AdminOverview({
  data,
  subjects,
  topWrongItems,
  dark,
  onJumpToTab,
  onEditQuestion,
}: AdminOverviewProps) {
  const [stageView, setStageView] = useState<StageView>('bays');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(subjects[0]?.id || '');

  const subjectStatMap = useMemo(() => {
    const map: Record<string, AdminOverviewData['subjectStats'][number]> = {};
    for (const s of data.subjectStats) map[s.subjectId] = s;
    return map;
  }, [data.subjectStats]);

  const totalQuestions = useMemo(
    () => subjects.reduce((sum, s) => sum + (s.questions?.length ?? 0), 0),
    [subjects]
  );

  // Build 8 VECTRA-style modular "Knowledge Bays" from real subjects & top question sections
  const knowledgeBays = useMemo(() => {
    const bays: Array<{
      code: string;
      title: string;
      subtitle: string;
      metric: string;
      active: boolean;
      subjectId: string;
      isPlaceholder?: boolean;
    }> = [];

    for (const s of subjects) {
      const st = subjectStatMap[s.id];
      const acc = st ? st.accuracyPct : 0;
      const attempted = st ? st.attemptedUsers : 0;
      const short = (s.shortName || s.name).slice(0, 6);
      const qCount = s.questions?.length ?? 0;
      bays.push({
        code: `${short.toUpperCase()}`,
        title: s.name,
        subtitle: st ? `${attempted} 人参与 · ${st.totalAnswers} 次作答` : `共 ${qCount} 题 · 待作答`,
        metric: st ? `${acc}% 正确` : `${qCount} 题`,
        active: Boolean(st && st.totalAnswers > 0),
        subjectId: s.id,
      });
    }

    // Add top wrong-question hotspot bay if present
    if (topWrongItems.length > 0) {
      const hot = topWrongItems[0];
      const sub = subjects.find((x) => x.id === hot.subjectId);
      bays.push({
        code: 'HOT',
        title: '高频易错焦点',
        subtitle: `${sub?.shortName || hot.subjectId} · 错 ${hot.wrongUsers}/${hot.attemptedUsers} 人`,
        metric: `${hot.errorRate}% 错率`,
        active: true,
        subjectId: hot.subjectId,
      });
    }

    // Fill up to 6 slots (2x3) with clean frosted silver-ice "+" slots matching VECTRA
    while (bays.length < 6) {
      bays.push({
        code: `SLOT-${bays.length + 1}`,
        title: '新增科目舱位',
        subtitle: '点击前往题库维护',
        metric: '+',
        active: false,
        subjectId: '',
        isPlaceholder: true,
      });
    }
    return bays.slice(0, 6);
  }, [subjects, subjectStatMap, topWrongItems]);

  const inkMuted = dark ? 'rgba(244,246,251,0.58)' : '#64748B';
  const gridLine = dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)';
  const accentBlue = '#1A5CFF';

  const stageChartOption = useMemo<echarts.EChartsOption>(() => {
    if (stageView === 'hourly') {
      return {
        tooltip: { trigger: 'axis' },
        grid: { left: 40, right: 16, top: 20, bottom: 28 },
        xAxis: {
          type: 'category',
          data: Array.from({ length: 24 }, (_, h) => `${h}时`),
          axisLine: { lineStyle: { color: gridLine } },
          axisLabel: { color: inkMuted, fontSize: 11, interval: 2 },
        },
        yAxis: { type: 'value', splitLine: { lineStyle: { color: gridLine } }, axisLabel: { color: inkMuted, fontSize: 11 } },
        series: [
          {
            name: '答题次数',
            type: 'bar',
            barWidth: '56%',
            data: data.hourlyDistribution,
            itemStyle: { borderRadius: [8, 8, 2, 2], color: accentBlue },
          },
        ],
      };
    }

    if (stageView === 'accuracy') {
      return {
        tooltip: { trigger: 'axis' },
        grid: { left: 40, right: 16, top: 20, bottom: 28 },
        xAxis: {
          type: 'category',
          data: data.accuracyBuckets.map((b) => b.label),
          axisLine: { lineStyle: { color: gridLine } },
          axisLabel: { color: inkMuted, fontSize: 12 },
        },
        yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: gridLine } }, axisLabel: { color: inkMuted, fontSize: 11 } },
        series: [
          {
            name: '人数',
            type: 'bar',
            barWidth: '46%',
            data: data.accuracyBuckets.map((b, i) => ({
              value: b.count,
              itemStyle: { borderRadius: [10, 10, 2, 2], color: i === 0 ? '#FF5233' : i === 4 ? '#22C55E' : accentBlue },
            })),
            label: { show: true, position: 'top', color: inkMuted, fontSize: 11.5, formatter: '{c}人' },
          },
        ],
      };
    }

    return {
      tooltip: { trigger: 'axis' },
      legend: { right: 8, top: 0, textStyle: { color: inkMuted, fontSize: 11.5 }, data: ['答题量', '做错数', '正确率(%)'] },
      grid: { left: 40, right: 42, top: 32, bottom: 28 },
      xAxis: {
        type: 'category',
        data: data.dailyTrend.map((d) => d.date.slice(5)),
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: inkMuted, fontSize: 11 },
      },
      yAxis: [
        { type: 'value', splitLine: { lineStyle: { color: gridLine } }, axisLabel: { color: inkMuted, fontSize: 11 } },
        { type: 'value', min: 0, max: 100, splitLine: { show: false }, axisLabel: { color: inkMuted, fontSize: 11, formatter: '{value}%' } },
      ],
      series: [
        { name: '答题量', type: 'bar', barMaxWidth: 24, data: data.dailyTrend.map((d) => d.answerCount), itemStyle: { color: accentBlue, borderRadius: [8, 8, 2, 2] } },
        { name: '做错数', type: 'bar', barMaxWidth: 24, data: data.dailyTrend.map((d) => d.wrongCount), itemStyle: { color: '#FF7A59', borderRadius: [8, 8, 2, 2] } },
        { name: '正确率(%)', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 6, data: data.dailyTrend.map((d) => d.accuracyPct), lineStyle: { color: '#22C55E', width: 2.5 }, itemStyle: { color: '#22C55E' } },
      ],
    };
  }, [data, stageView, inkMuted, gridLine]);

  const errorTagOption = useMemo<echarts.EChartsOption>(() => {
    const entries = Object.entries(data.errorTagDistribution).map(([k, v]) => ({
      name: ERROR_TAG_LABELS[k] || k,
      value: v,
    }));
    const hasData = entries.some((e) => e.value > 0);
    return {
      tooltip: { trigger: 'item', formatter: '{b}: {c} 次 ({d}%)' },
      series: [
        {
          type: 'pie',
          radius: ['54%', '82%'],
          center: ['50%', '50%'],
          itemStyle: { borderRadius: 6, borderColor: dark ? '#141927' : '#FFFFFF', borderWidth: 3 },
          label: { show: true, fontSize: 10.5, color: inkMuted, formatter: '{b} {d}%' },
          data: hasData
            ? entries.map((e, i) => ({
                ...e,
                itemStyle: { color: ['#1A5CFF', '#FF7A59', '#F59E0B', '#22C55E'][i % 4] },
              }))
            : [{ name: '暂无错因标记', value: 1, itemStyle: { color: gridLine } }],
        },
      ],
    };
  }, [data.errorTagDistribution, dark, inkMuted, gridLine]);

  const { kpis, health } = data;
  const wrongRate = Math.max(0, 100 - kpis.overallAccuracyPct);
  const balanceHealthy = kpis.overallAccuracyPct >= 65;

  return (
    <div className="flex flex-col gap-6">
      {/* TOP ASYMMETRIC ROW: Left Pure White Summary Card + Right OPEN Hero Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left Card (styled after VECTRA "Load plan 018" / "Dispatch 052") */}
        <section
          className="xl:col-span-4 p-6 flex flex-col justify-between gap-5"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-card-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-[22px] font-extrabold tracking-tight m-0" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                全站学习计划
              </h2>
              <p className="text-[12.5px] font-medium m-0 mt-1" style={{ color: inkMuted }}>
                {subjects.map((s) => s.shortName || s.name).join(' → ')}
              </p>
            </div>

            {/* Twin big KPI stats + capacity bar */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <div className="font-mono-tab">
                  <span className="text-[20px] font-extrabold" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                    {kpis.totalAnswers.toLocaleString()}
                  </span>
                  <span className="text-[12.5px] ml-1" style={{ color: inkMuted }}>
                    / {totalQuestions} 题库
                  </span>
                </div>
                <div className="font-mono-tab text-[15px] font-extrabold" style={{ color: '#1A5CFF' }}>
                  {kpis.overallAccuracyPct}%
                </div>
              </div>
              <div className="flex items-center justify-between text-[11.5px]" style={{ color: inkMuted }}>
                <span>全站综合正确率</span>
                <span className="font-mono-tab font-semibold" style={{ color: dark ? '#F4F6FB' : '#334155' }}>
                  {kpis.active7d}/{kpis.totalUsers} 人活跃
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full overflow-hidden" style={{ background: dark ? 'rgba(255,255,255,0.08)' : '#E8EFFA' }}>
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.max(6, kpis.overallAccuracyPct))}%`,
                    background: 'var(--admin-blue-grad)',
                  }}
                />
              </div>
            </div>

            {/* 3 Clean Category Rows matching VECTRA icon-box list */}
            <div className="flex flex-col gap-2.5">
              {[
                { icon: Users, label: '注册总人数 / 活跃', value: `${kpis.totalUsers} 人 / ${kpis.active7d} 人` },
                { icon: Activity, label: '今日刷题 / 今日活跃', value: `${kpis.todayAnswers} 题 / ${kpis.activeToday} 人` },
                { icon: Clock, label: '错题记录 / 平均耗时', value: `${kpis.totalWrong} 条 / ${kpis.avgDurationSec} 秒` },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-[16px]"
                    style={{
                      background: 'var(--admin-subtle)',
                      border: '1px solid var(--admin-border)',
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{
                          background: dark ? 'rgba(26,92,255,0.18)' : '#E8F0FF',
                          color: '#1A5CFF',
                        }}
                      >
                        <Icon size={15} />
                      </span>
                      <span className="text-[12.5px] font-semibold truncate" style={{ color: dark ? '#F4F6FB' : '#1E293B' }}>
                        {row.label}
                      </span>
                    </div>
                    <span className="text-[12.5px] font-bold font-mono-tab whitespace-nowrap" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                      {row.value}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onJumpToTab('wrong')}
            className="w-full py-3.5 rounded-full text-[13.5px] font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            style={{
              background: 'var(--admin-blue-grad)',
              boxShadow: 'var(--admin-blue-glow)',
            }}
          >
            <Check size={16} /> 查看全站易错题排行
          </button>
        </section>

        {/* Right OPEN Hero Stage (directly on the cool sky canvas, NO heavy outer box!) */}
        <section className="xl:col-span-8 flex flex-col justify-between gap-5 py-1">
          {/* Stage Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-[24px] font-extrabold tracking-tight m-0" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                  BI-01 · {totalQuestions} 题舱
                </h1>
                <span
                  className="px-2.5 py-1 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1"
                  style={{ background: dark ? 'rgba(46,123,255,0.20)' : '#DCE8FF', color: '#1A5CFF' }}
                >
                  <Star size={11} /> 核心运行
                </span>
                <span
                  className="px-2.5 py-1 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1.5"
                  style={{ background: 'var(--admin-mint-bg)', color: 'var(--admin-mint-ink)' }}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--admin-mint-dot)' }} />
                  {kpis.hasBankOverride ? `云端题库 v${kpis.bankVersion}` : '默认题库在线'}
                </span>
              </div>
              <div className="text-[12.5px] font-medium" style={{ color: inkMuted }}>
                点击蓝色舱位查看该科易错题，或点击右上角图标切换趋势图表
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onJumpToTab('bank')}
                className="h-10 px-4 rounded-full text-[13px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
                style={{
                  background: 'var(--admin-blue-grad)',
                  boxShadow: 'var(--admin-blue-glow)',
                }}
              >
                <Plus size={15} /> 管理题库
              </button>
              {([
                ['bays', Layers, '知识舱位视图'],
                ['trend', BarChart3, '14天趋势图'],
                ['hourly', Clock, '24小时时段分布'],
                ['accuracy', Sparkles, '正确率分段'],
              ] as const).map(([key, Icon, title]) => {
                const active = stageView === key;
                return (
                  <button
                    key={key}
                    type="button"
                    title={title}
                    onClick={() => setStageView(key)}
                    className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95"
                    style={{
                      background: active
                        ? 'var(--admin-blue-grad)'
                        : dark
                          ? 'rgba(20,25,39,0.85)'
                          : 'rgba(255,255,255,0.92)',
                      color: active ? '#FFFFFF' : dark ? '#F4F6FB' : '#334155',
                      border: active ? 'none' : '1px solid var(--admin-card-border)',
                      boxShadow: active ? 'var(--admin-blue-glow)' : 'var(--admin-shadow)',
                    }}
                  >
                    <Icon size={16} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Centerpiece: VECTRA Glowing Blue Cargo/Knowledge Bay Matrix OR Interactive ECharts */}
          {stageView === 'bays' ? (
            <div
              className="p-5 sm:p-6 rounded-[28px] flex-1 flex flex-col justify-center"
              style={{
                background: dark ? 'rgba(20,25,39,0.68)' : 'rgba(255,255,255,0.62)',
                backdropFilter: 'blur(18px) saturate(160%)',
                WebkitBackdropFilter: 'blur(18px) saturate(160%)',
                border: '1px solid var(--admin-card-border)',
                boxShadow: dark
                  ? '0 22px 52px -20px rgba(0,0,0,0.55)'
                  : '0 22px 54px -22px rgba(30,64,175,0.18)',
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {knowledgeBays.map((bay) => {
                  if (bay.isPlaceholder) {
                    return (
                      <button
                        key={bay.code}
                        type="button"
                        onClick={() => onJumpToTab('bank')}
                        className="min-h-[124px] p-4 rounded-[20px] flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all hover:scale-[1.01]"
                        style={{
                          background: dark ? 'rgba(255,255,255,0.04)' : '#F1F5FB',
                          border: dark ? '1px dashed rgba(255,255,255,0.18)' : '1px dashed #CBD5E1',
                          color: inkMuted,
                        }}
                      >
                        <span
                          className="w-8 h-8 rounded-full flex items-center justify-center"
                          style={{ background: dark ? 'rgba(255,255,255,0.08)' : '#FFFFFF', color: '#64748B' }}
                        >
                          <Plus size={16} />
                        </span>
                        <span className="text-[12px] font-semibold">{bay.title}</span>
                      </button>
                    );
                  }

                  const isActiveBlue = bay.active;
                  return (
                    <button
                      key={bay.code}
                      type="button"
                      onClick={() => (bay.subjectId ? onJumpToTab('wrong') : onJumpToTab('bank'))}
                      className="min-h-[124px] p-4 rounded-[20px] text-left flex flex-col justify-between cursor-pointer transition-all hover:scale-[1.015] relative overflow-hidden"
                      style={
                        isActiveBlue
                          ? {
                              background: 'linear-gradient(145deg, #3B82F6 0%, #1D5BFF 100%)',
                              border: '1px solid rgba(255,255,255,0.32)',
                              boxShadow: '0 14px 30px -12px rgba(29,91,255,0.52), inset 0 1px 0 rgba(255,255,255,0.35)',
                              color: '#FFFFFF',
                            }
                          : {
                              background: dark ? 'rgba(255,255,255,0.06)' : '#F4F7FC',
                              border: '1px solid var(--admin-border)',
                              color: dark ? '#F4F6FB' : '#0F172A',
                            }
                      }
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span
                          className="px-2 py-0.5 rounded-[8px] text-[10.5px] font-extrabold font-mono-tab tracking-wider"
                          style={{
                            background: isActiveBlue ? 'rgba(255,255,255,0.22)' : 'rgba(26,92,255,0.10)',
                            color: isActiveBlue ? '#FFFFFF' : '#1A5CFF',
                          }}
                        >
                          {bay.code}
                        </span>
                        <span
                          className="text-[11px] font-bold font-mono-tab"
                          style={{ color: isActiveBlue ? 'rgba(255,255,255,0.9)' : inkMuted }}
                        >
                          {bay.metric}
                        </span>
                      </div>

                      <div>
                        <div className="text-[15px] font-extrabold leading-tight truncate">
                          {bay.title}
                        </div>
                        <div
                          className="text-[11.5px] mt-1 font-medium truncate"
                          style={{ color: isActiveBlue ? 'rgba(255,255,255,0.82)' : inkMuted }}
                        >
                          {bay.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div
              className="p-5 rounded-[28px] flex-1 flex flex-col justify-center min-h-[300px]"
              style={{
                background: 'var(--admin-card)',
                border: '1px solid var(--admin-card-border)',
                boxShadow: 'var(--admin-shadow)',
              }}
            >
              <div className="text-[14px] font-bold mb-2" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                {stageView === 'trend' ? '近 14 天刷题趋势与正确率' : stageView === 'hourly' ? '24 小时学习活跃时段' : '全站用户正确率分段'}
              </div>
              <EChartBox option={stageChartOption} height={240} />
            </div>
          )}

          {/* VECTRA Sleek Horizontal Route/Status Track */}
          <div className="px-2 pt-1 flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#1A5CFF' }} />
              <div className="flex-1 h-[2px] relative" style={{ background: dark ? 'rgba(255,255,255,0.16)' : '#CBD5E1' }}>
                <div
                  className="absolute left-0 top-0 h-full"
                  style={{ width: `${Math.min(100, Math.max(25, kpis.overallAccuracyPct))}%`, background: '#1A5CFF' }}
                />
                <div
                  className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                  style={{
                    background: dark ? '#141927' : '#FFFFFF',
                    color: '#1A5CFF',
                    border: '1px solid var(--admin-border)',
                    boxShadow: 'var(--admin-shadow)',
                  }}
                >
                  <BookOpen size={11} /> 在线 {kpis.activeSessions} 会话
                </div>
              </div>
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#22C55E' }} />
            </div>
            <div className="flex items-center justify-between text-[12px] font-mono-tab" style={{ color: inkMuted }}>
              <span>今日活跃 <strong style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>{kpis.activeToday} 人</strong></span>
              <span>连续运行 <strong style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>{formatUptime(health.uptimeSec)}</strong></span>
              <span>库体积 <strong style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>{formatBytes(kpis.dbSizeBytes)}</strong></span>
            </div>
          </div>
        </section>
      </div>

      {/* BOTTOM 3-COLUMN BENTO ROW (Exact VECTRA trio) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Card 1: Subject Mini Cards (styled after "Nearby vehicles") */}
        <section
          className="p-5 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-card-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15.5px] font-extrabold m-0" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
              各科学习状态
            </h3>
            <span className="text-[11.5px] font-semibold" style={{ color: inkMuted }}>
              {subjects.length} 个科目
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {subjects.slice(0, 4).map((s) => {
              const st = subjectStatMap[s.id];
              const isSelected = selectedSubjectId === s.id;
              const healthy = (st?.accuracyPct ?? 0) >= 60;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSubjectId(s.id)}
                  className="p-3 rounded-[16px] text-left flex flex-col gap-1.5 cursor-pointer transition-all"
                  style={{
                    background: isSelected ? (dark ? 'rgba(26,92,255,0.12)' : '#F5F9FF') : 'var(--admin-subtle)',
                    border: isSelected ? '1.5px solid #1A5CFF' : '1px solid var(--admin-border)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-extrabold truncate" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                      {s.shortName || s.name}
                    </span>
                    <span
                      className="w-3.5 h-3.5 rounded-full border-2 shrink-0"
                      style={{
                        borderColor: isSelected ? '#1A5CFF' : '#CBD5E1',
                        background: isSelected ? '#1A5CFF' : 'transparent',
                      }}
                    />
                  </div>
                  <div className="text-[11px] font-semibold inline-flex items-center gap-1" style={{ color: healthy ? 'var(--admin-mint-ink)' : 'var(--borv-amber)' }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: healthy ? 'var(--admin-mint-dot)' : 'var(--borv-amber)' }} />
                    {st ? `${st.accuracyPct}% 正确率` : '暂无记录'}
                  </div>
                  <div className="text-[11px] font-mono-tab" style={{ color: inkMuted }}>
                    {s.questions.length} 题 · {st?.attemptedUsers ?? 0} 人
                  </div>
                </button>
              );
            })}
          </div>

          {topWrongItems.length > 0 && (
            <div className="flex flex-col gap-1.5 pt-2" style={{ borderTop: '1px solid var(--admin-border)' }}>
              {topWrongItems.slice(0, 2).map((w) => {
                const sub = subjects.find((x) => x.id === w.subjectId);
                const q = sub?.questions.find((x) => x.uid === w.uid);
                return (
                  <button
                    key={`${w.subjectId}-${w.uid}`}
                    type="button"
                    onClick={() => onEditQuestion(w.subjectId, w.uid)}
                    className="px-3 py-2 rounded-[12px] flex items-center justify-between gap-2 text-left cursor-pointer"
                    style={{ background: 'var(--admin-subtle)' }}
                  >
                    <span className="text-[12px] truncate" style={{ color: dark ? '#F4F6FB' : '#334155' }}>
                      易错：{q ? q.question : w.uid}
                    </span>
                    <span className="text-[11.5px] font-bold font-mono-tab shrink-0" style={{ color: 'var(--borv-coral)' }}>
                      {w.errorRate}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Card 2: Accuracy vs Error Balance (styled after "Load balance 48% / 52%") */}
        <section
          className="p-5 flex flex-col justify-between gap-3"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-card-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15.5px] font-extrabold m-0" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
              掌握与错因平衡
            </h3>
            <span className="text-[11.5px] font-semibold" style={{ color: inkMuted }}>
              实时分布
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div>
              <div className="text-[11px] font-semibold" style={{ color: inkMuted }}>综合掌握</div>
              <div className="text-[22px] font-extrabold font-mono-tab" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                {kpis.overallAccuracyPct}%
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold" style={{ color: inkMuted }}>综合错率</div>
              <div className="text-[22px] font-extrabold font-mono-tab" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                {wrongRate}%
              </div>
            </div>
          </div>

          <EChartBox option={errorTagOption} height={150} />

          {/* VECTRA green balance slider + soft mint pill */}
          <div className="flex flex-col items-center gap-2">
            <div className="w-full h-2 rounded-full relative" style={{ background: dark ? 'rgba(255,255,255,0.1)' : '#E2E8F0' }}>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, Math.max(8, kpis.overallAccuracyPct))}%`,
                  background: balanceHealthy ? '#22C55E' : '#F59E0B',
                }}
              />
              <span
                className="w-4 h-4 rounded-full bg-white shadow border-2 absolute top-1/2 -translate-y-1/2 -translate-x-1/2"
                style={{
                  left: `${Math.min(96, Math.max(4, kpis.overallAccuracyPct))}%`,
                  borderColor: balanceHealthy ? '#22C55E' : '#F59E0B',
                }}
              />
            </div>
            <span
              className="px-3 py-1 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1.5"
              style={{
                background: balanceHealthy ? 'var(--admin-mint-bg)' : 'var(--borv-amber-soft)',
                color: balanceHealthy ? 'var(--admin-mint-ink)' : 'var(--borv-amber)',
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: balanceHealthy ? 'var(--admin-mint-dot)' : 'var(--borv-amber)' }} />
              {balanceHealthy ? '整体掌握均衡' : '建议重点攻克错题'}
            </span>
          </div>
        </section>

        {/* Card 3: VECTRA Checklist ("Plan checks" / "Dispatch checklist") */}
        <section
          className="p-5 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-card-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex flex-col gap-3">
            <h3 className="text-[15.5px] font-extrabold m-0" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
              系统运行检查
            </h3>
            <div className="flex flex-col gap-2.5">
              {[
                { ok: true, title: 'SQLite 高可靠模式', desc: `WAL 实时写入 · ${formatBytes(kpis.dbSizeBytes)}` },
                { ok: health.allowRegistration, title: '新用户注册通道', desc: health.allowRegistration ? '当前开放注册' : '已暂停新注册' },
                { ok: true, title: '前台顶部公告', desc: health.announcementEnabled ? '正在展示考前通知' : '当前未启用公告' },
                { ok: true, title: '管理员权限校验', desc: `活跃会话 ${kpis.activeSessions} · 封禁 ${kpis.bannedUsers} 人` },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-3">
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-white"
                    style={{ background: item.ok ? '#22C55E' : '#F59E0B' }}
                  >
                    <Check size={13} strokeWidth={3} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold leading-snug" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                      {item.title}
                    </div>
                    <div className="text-[11.5px]" style={{ color: inkMuted }}>
                      {item.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onJumpToTab('system')}
            className="w-full py-3 px-4 rounded-[16px] text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            style={{
              background: 'var(--admin-mint-bg)',
              color: 'var(--admin-mint-ink)',
            }}
          >
            <span className="w-5 h-5 rounded-full text-white flex items-center justify-center" style={{ background: '#22C55E' }}>
              <Check size={12} strokeWidth={3} />
            </span>
            系统就绪 · 管理设置与备份
          </button>
        </section>
      </div>
    </div>
  );
}
