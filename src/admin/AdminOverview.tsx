import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  ShieldCheck,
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

type StageChartMode = 'trend' | 'hourly' | 'accuracy';

export function AdminOverview({
  data,
  subjects,
  topWrongItems,
  dark,
  onJumpToTab,
  onEditQuestion,
}: AdminOverviewProps) {
  const [stageMode, setStageMode] = useState<StageChartMode>('trend');

  const subjectNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of subjects) map[s.id] = s.shortName || s.name;
    return map;
  }, [subjects]);

  const totalQuestions = useMemo(
    () => subjects.reduce((sum, s) => sum + (s.questions?.length ?? 0), 0),
    [subjects]
  );

  const inkMuted = dark ? 'rgba(244,246,251,0.58)' : '#64748B';
  const gridLine = dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)';
  const accentBlue = '#1D5BFF';
  const softBlue = dark ? 'rgba(29,91,255,0.22)' : 'rgba(29,91,255,0.14)';

  const stageOption = useMemo<echarts.EChartsOption>(() => {
    if (stageMode === 'hourly') {
      return {
        tooltip: { trigger: 'axis' },
        grid: { left: 40, right: 20, top: 24, bottom: 32 },
        xAxis: {
          type: 'category',
          data: Array.from({ length: 24 }, (_, h) => `${h}时`),
          axisLine: { lineStyle: { color: gridLine } },
          axisLabel: { color: inkMuted, fontSize: 11, interval: 2 },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: gridLine } },
          axisLabel: { color: inkMuted, fontSize: 11 },
        },
        series: [
          {
            name: '答题次数',
            type: 'bar',
            barWidth: '58%',
            data: data.hourlyDistribution,
            itemStyle: {
              borderRadius: [8, 8, 2, 2],
              color: (params) => {
                const maxVal = Math.max(1, ...data.hourlyDistribution);
                return Number(params.value) >= maxVal * 0.7 ? accentBlue : softBlue;
              },
            },
          },
        ],
      };
    }

    if (stageMode === 'accuracy') {
      return {
        tooltip: { trigger: 'axis' },
        grid: { left: 42, right: 20, top: 24, bottom: 32 },
        xAxis: {
          type: 'category',
          data: data.accuracyBuckets.map((b) => b.label),
          axisLine: { lineStyle: { color: gridLine } },
          axisLabel: { color: inkMuted, fontSize: 12 },
        },
        yAxis: {
          type: 'value',
          minInterval: 1,
          splitLine: { lineStyle: { color: gridLine } },
          axisLabel: { color: inkMuted, fontSize: 11 },
        },
        series: [
          {
            name: '人数',
            type: 'bar',
            barWidth: '46%',
            data: data.accuracyBuckets.map((b, idx) => ({
              value: b.count,
              itemStyle: {
                borderRadius: [10, 10, 2, 2],
                color: idx === 0 ? '#FF5233' : idx === 4 ? '#10B981' : accentBlue,
              },
            })),
            label: {
              show: true,
              position: 'top',
              color: inkMuted,
              fontSize: 12,
              formatter: '{c}人',
            },
          },
        ],
      };
    }

    return {
      tooltip: { trigger: 'axis' },
      legend: {
        right: 12,
        top: 0,
        textStyle: { color: inkMuted, fontSize: 12 },
        data: ['答题量', '做错数', '正确率(%)'],
      },
      grid: { left: 42, right: 44, top: 34, bottom: 32 },
      xAxis: {
        type: 'category',
        data: data.dailyTrend.map((d) => d.date.slice(5)),
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: inkMuted, fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          splitLine: { lineStyle: { color: gridLine } },
          axisLabel: { color: inkMuted, fontSize: 11 },
        },
        {
          type: 'value',
          min: 0,
          max: 100,
          splitLine: { show: false },
          axisLabel: { color: inkMuted, fontSize: 11, formatter: '{value}%' },
        },
      ],
      series: [
        {
          name: '答题量',
          type: 'bar',
          barMaxWidth: 26,
          data: data.dailyTrend.map((d) => d.answerCount),
          itemStyle: { color: accentBlue, borderRadius: [8, 8, 2, 2] },
        },
        {
          name: '做错数',
          type: 'bar',
          barMaxWidth: 26,
          data: data.dailyTrend.map((d) => d.wrongCount),
          itemStyle: { color: '#FF7A59', borderRadius: [8, 8, 2, 2] },
        },
        {
          name: '正确率(%)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 6,
          data: data.dailyTrend.map((d) => d.accuracyPct),
          lineStyle: { color: '#10B981', width: 2.5 },
          itemStyle: { color: '#10B981' },
        },
      ],
    };
  }, [data, stageMode, inkMuted, gridLine, softBlue]);

  const subjectOption = useMemo<echarts.EChartsOption>(() => {
    const rows = data.subjectStats.slice(0, 6);
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 10, right: 28, top: 8, bottom: 8, containLabel: true },
      xAxis: {
        type: 'value',
        max: 100,
        splitLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: inkMuted, fontSize: 11, formatter: '{value}%' },
      },
      yAxis: {
        type: 'category',
        data: rows.map((r) => subjectNameMap[r.subjectId] || r.subjectId),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: inkMuted, fontSize: 12 },
      },
      series: [
        {
          name: '正确率',
          type: 'bar',
          barWidth: 16,
          data: rows.map((r) => r.accuracyPct),
          showBackground: true,
          backgroundStyle: { color: gridLine, borderRadius: 99 },
          itemStyle: { color: accentBlue, borderRadius: 99 },
          label: { show: true, position: 'right', formatter: '{c}%', color: inkMuted, fontSize: 11 },
        },
      ],
    };
  }, [data.subjectStats, subjectNameMap, inkMuted, gridLine]);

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
          name: '错因分布',
          type: 'pie',
          radius: ['52%', '78%'],
          center: ['50%', '50%'],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 8, borderColor: dark ? '#161B2A' : '#FFFFFF', borderWidth: 3 },
          label: { show: true, fontSize: 11, color: inkMuted, formatter: '{b} {d}%' },
          data: hasData
            ? entries.map((e, i) => ({
                ...e,
                itemStyle: { color: ['#1D5BFF', '#FF7A59', '#F59E0B', '#10B981'][i % 4] },
              }))
            : [{ name: '暂无错因标签', value: 1, itemStyle: { color: gridLine } }],
        },
      ],
    };
  }, [data.errorTagDistribution, dark, inkMuted, gridLine]);

  const { kpis, health } = data;
  const activeRatio = kpis.totalUsers > 0 ? Math.round((kpis.active7d / kpis.totalUsers) * 100) : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Top Asymmetric Bento Row (VECTRA layout) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left Summary Card */}
        <section
          className="xl:col-span-4 p-6 flex flex-col justify-between gap-5"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[12px] font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
                  全站学习总览
                </div>
                <h2 className="text-[22px] font-bold tracking-tight m-0 mt-0.5" style={{ color: 'var(--borv-ink)' }}>
                  {kpis.totalAnswers.toLocaleString()} 次累计作答
                </h2>
              </div>
              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap"
                style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald)' }}
              >
                运行正常
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[12.5px]">
                <span style={{ color: 'var(--borv-ink-secondary)' }}>全站综合正确率</span>
                <span className="font-mono-tab font-bold" style={{ color: 'var(--borv-ink)' }}>
                  {kpis.overallAccuracyPct}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full overflow-hidden" style={{ background: 'var(--admin-subtle)' }}>
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(4, kpis.overallAccuracyPct))}%`, background: accentBlue }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              {[
                { icon: Users, label: '注册总人数 / 近 7 天活跃', val: `${kpis.totalUsers} 人 / ${kpis.active7d} 人` },
                { icon: Activity, label: '今日活跃 / 今日答题', val: `${kpis.activeToday} 人 / ${kpis.todayAnswers} 题` },
                { icon: BookOpen, label: '全站题库总数 / 错题记录', val: `${totalQuestions} 题 / ${kpis.totalWrong} 条` },
                { icon: Clock, label: '平均单题作答耗时', val: `${kpis.avgDurationSec} 秒` },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[16px]"
                    style={{ background: 'var(--admin-subtle)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ background: softBlue, color: accentBlue }}
                      >
                        <Icon size={14} />
                      </span>
                      <span className="text-[12.5px] font-medium truncate" style={{ color: 'var(--borv-ink-secondary)' }}>
                        {item.label}
                      </span>
                    </div>
                    <span className="text-[12.5px] font-bold font-mono-tab whitespace-nowrap" style={{ color: 'var(--borv-ink)' }}>
                      {item.val}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onJumpToTab('wrong')}
            className="w-full py-3 rounded-full text-[13.5px] font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            style={{ background: accentBlue }}
          >
            查看全站易错题排行 <ArrowRight size={15} />
          </button>
        </section>

        {/* Right Wide Visual Stage */}
        <section
          className="xl:col-span-8 p-6 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-[18px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
                {stageMode === 'trend' ? '近 14 天刷题趋势' : stageMode === 'hourly' ? '24 小时活跃时段' : '用户正确率分段'}
              </h3>
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                style={{ background: softBlue, color: accentBlue }}
              >
                {kpis.hasBankOverride ? `云端题库 v${kpis.bankVersion}` : '内置默认题库'}
              </span>
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald)' }}
              >
                在线会话 {kpis.activeSessions}
              </span>
            </div>

            <div className="p-1 rounded-full flex items-center gap-1" style={{ background: 'var(--admin-subtle)' }}>
              {([
                ['trend', '14天趋势'],
                ['hourly', '时段分布'],
                ['accuracy', '正确率分段'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStageMode(key)}
                  className="px-3 py-1.5 rounded-full text-[12px] font-bold cursor-pointer transition-colors"
                  style={{
                    background: stageMode === key ? accentBlue : 'transparent',
                    color: stageMode === key ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-[270px] flex items-center">
            <EChartBox option={stageOption} height={275} />
          </div>

          {/* Timeline-style bottom summary strip */}
          <div
            className="pt-3 flex flex-wrap items-center justify-between gap-3 text-[12.5px]"
            style={{ borderTop: '1px solid var(--admin-border)', color: 'var(--borv-ink-secondary)' }}
          >
            <span>近 7 天活跃占比：<strong className="font-mono-tab" style={{ color: 'var(--borv-ink)' }}>{activeRatio}%</strong></span>
            <span>管理员 / 已封禁：<strong className="font-mono-tab" style={{ color: 'var(--borv-ink)' }}>{kpis.adminUsers} / {kpis.bannedUsers}</strong></span>
            <span>数据库体积：<strong className="font-mono-tab" style={{ color: 'var(--borv-ink)' }}>{formatBytes(kpis.dbSizeBytes)}</strong></span>
            <span>已连续运行：<strong className="font-mono-tab" style={{ color: 'var(--borv-ink)' }}>{formatUptime(health.uptimeSec)}</strong></span>
          </div>
        </section>
      </div>

      {/* Bottom 3-Column Bento Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Subject Comparison */}
        <section
          className="p-5 flex flex-col gap-3"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15.5px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
              各科正确率对比
            </h3>
            <span className="text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
              {data.subjectStats.length} 个活跃科目
            </span>
          </div>
          <EChartBox option={subjectOption} height={210} />
          <div className="flex flex-wrap gap-1.5">
            {data.subjectStats.slice(0, 4).map((s) => (
              <span
                key={s.subjectId}
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold font-mono-tab"
                style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink-secondary)' }}
              >
                {subjectNameMap[s.subjectId] || s.subjectId} · {s.attemptedUsers}人 · 人均{s.avgAnsweredPerUser}题
              </span>
            ))}
          </div>
        </section>

        {/* Card 2: Error Tag Distribution */}
        <section
          className="p-5 flex flex-col gap-3"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15.5px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
              整体错因分布
            </h3>
            <span className="text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
              按用户标记统计
            </span>
          </div>
          <EChartBox option={errorTagOption} height={210} />
          <div
            className="px-3.5 py-2 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1.5"
            style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald)' }}
          >
            <CheckCircle2 size={14} /> 错题数据实时汇总，去重防刷票
          </div>
        </section>

        {/* Card 3: VECTRA-style Checklist + Top 5 Easy-to-Mistake */}
        <section
          className="p-5 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[15.5px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
                系统运行检查清单
              </h3>
              <ShieldCheck size={16} style={{ color: 'var(--borv-emerald)' }} />
            </div>

            <div className="flex flex-col gap-2">
              {[
                { ok: true, label: 'SQLite 高可靠模式', desc: 'WAL 实时写入已启用' },
                { ok: health.allowRegistration, label: '新用户注册通道', desc: health.allowRegistration ? '当前开放注册' : '已暂停注册' },
                { ok: true, label: '顶部全站公告', desc: health.announcementEnabled ? '正在前台展示' : '当前未开启' },
                { ok: true, label: '数据库体积状态', desc: formatBytes(kpis.dbSizeBytes) },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center gap-3 px-3 py-2 rounded-[14px]"
                  style={{ background: 'var(--admin-subtle)' }}
                >
                  <CheckCircle2
                    size={16}
                    style={{ color: item.ok ? 'var(--borv-emerald)' : 'var(--borv-amber)', flexShrink: 0 }}
                  />
                  <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold truncate" style={{ color: 'var(--borv-ink)' }}>
                      {item.label}
                    </span>
                    <span className="text-[11.5px] whitespace-nowrap" style={{ color: 'var(--borv-ink-muted)' }}>
                      {item.desc}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onJumpToTab('system')}
            className="w-full py-2.5 px-4 rounded-[16px] text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer"
            style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald)' }}
          >
            <Database size={14} /> 管理公告、注册与备份
          </button>
        </section>
      </div>

      {/* Bottom Quick Leaderboard Strip */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section
          className="xl:col-span-8 p-5 flex flex-col gap-3"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15.5px] font-bold m-0 flex items-center gap-2" style={{ color: 'var(--borv-ink)' }}>
              <AlertTriangle size={16} style={{ color: 'var(--borv-coral)' }} /> 高频易错题 Top 5
            </h3>
            <button
              type="button"
              onClick={() => onJumpToTab('wrong')}
              className="text-[12.5px] font-bold cursor-pointer bg-transparent border-0"
              style={{ color: accentBlue }}
            >
              查看完整排行 →
            </button>
          </div>

          {topWrongItems.length === 0 ? (
            <div className="py-8 text-center text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>
              暂无全站错题数据
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {topWrongItems.slice(0, 5).map((item) => {
                const sub = subjects.find((s) => s.id === item.subjectId);
                const q = sub?.questions.find((x) => x.uid === item.uid);
                return (
                  <div
                    key={`${item.subjectId}-${item.uid}`}
                    className="flex items-center gap-3 px-3.5 py-2.5 rounded-[16px]"
                    style={{ background: 'var(--admin-subtle)' }}
                  >
                    <span
                      className="w-6 h-6 rounded-full text-[11px] font-bold font-mono-tab flex items-center justify-center shrink-0 text-white"
                      style={{ background: item.rank <= 3 ? 'var(--borv-coral)' : 'var(--borv-ink-muted)' }}
                    >
                      {item.rank}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium truncate" style={{ color: 'var(--borv-ink)' }}>
                        {q ? q.question : `题目 ${item.uid}`}
                      </div>
                      <div className="text-[11px] flex items-center gap-2 mt-0.5" style={{ color: 'var(--borv-ink-muted)' }}>
                        <span>{sub?.shortName || item.subjectId}</span>
                        <span>错 {item.wrongUsers}/{item.attemptedUsers} 人</span>
                        {item.topWrongOption && <span>最常误选 {item.topWrongOption}</span>}
                      </div>
                    </div>
                    <span className="text-[13px] font-bold font-mono-tab shrink-0" style={{ color: 'var(--borv-coral)' }}>
                      {item.errorRate}%
                    </span>
                    <button
                      type="button"
                      onClick={() => onEditQuestion(item.subjectId, item.uid)}
                      className="px-3 py-1 rounded-full text-[11.5px] font-bold cursor-pointer shrink-0"
                      style={{ background: softBlue, color: accentBlue }}
                    >
                      改题
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          className="xl:col-span-4 p-5 flex flex-col gap-3"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[15.5px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
              刷题活跃榜
            </h3>
            <button
              type="button"
              onClick={() => onJumpToTab('users')}
              className="text-[12.5px] font-bold cursor-pointer bg-transparent border-0"
              style={{ color: accentBlue }}
            >
              管理用户 →
            </button>
          </div>
          {data.topActiveUsers.length === 0 ? (
            <div className="py-8 text-center text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>
              暂无用户作答数据
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {data.topActiveUsers.slice(0, 6).map((u, idx) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-[14px]"
                  style={{ background: 'var(--admin-subtle)' }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] font-mono-tab font-bold w-4 text-center" style={{ color: 'var(--borv-ink-muted)' }}>
                      {idx + 1}
                    </span>
                    <span className="text-[13px] font-semibold truncate" style={{ color: 'var(--borv-ink)' }}>
                      {u.username}
                    </span>
                  </div>
                  <div className="text-[11.5px] font-mono-tab whitespace-nowrap" style={{ color: 'var(--borv-ink-secondary)' }}>
                    <strong>{u.totalAnswers}</strong> 题 · {u.accuracyPct}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
