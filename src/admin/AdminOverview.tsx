import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Check,
  Clock,
  Layers,
  Plus,
  Users,
} from 'lucide-react';
import type * as echarts from 'echarts';
import type { SubjectBank } from '../types/quiz';
import { EChartBox } from './EChartBox';
import { KnowledgeBayStage } from './KnowledgeBayStage';
import { BalanceDiagram } from './BalanceDiagram';
import {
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

type StageView = 'bays' | 'trend' | 'hourly';

export function AdminOverview({
  data,
  subjects,
  topWrongItems,
  dark,
  onJumpToTab,
  onEditQuestion,
}: AdminOverviewProps) {
  const [stageView, setStageView] = useState<StageView>('bays');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const subjectStatMap = useMemo(() => {
    const map: Record<string, AdminOverviewData['subjectStats'][number]> = {};
    for (const s of data.subjectStats) map[s.subjectId] = s;
    return map;
  }, [data.subjectStats]);

  const totalQuestions = useMemo(
    () => subjects.reduce((sum, s) => sum + (s.questions?.length ?? 0), 0),
    [subjects]
  );

  const inkMain = dark ? '#F4F6FB' : '#0F172A';
  const inkMuted = dark ? '#B3C3D9' : '#64748B';
  const gridLine = dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)';

  const stageChartOption = useMemo<echarts.EChartsOption>(() => {
    if (stageView === 'hourly') {
      return {
        tooltip: { trigger: 'axis' },
        grid: { left: 36, right: 16, top: 16, bottom: 26 },
        xAxis: {
          type: 'category',
          data: Array.from({ length: 24 }, (_, h) => `${h}时`),
          axisLine: { lineStyle: { color: gridLine } },
          axisLabel: { color: inkMuted, fontSize: 11, interval: 2 },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
          axisLabel: { color: inkMuted, fontSize: 11 },
        },
        series: [
          {
            name: '答题次数',
            type: 'bar',
            barWidth: '48%',
            data: data.hourlyDistribution,
            itemStyle: { borderRadius: [6, 6, 2, 2], color: '#2563EB' },
          },
        ],
      };
    }

    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 36, right: 40, top: 20, bottom: 26 },
      xAxis: {
        type: 'category',
        data: data.dailyTrend.map((d) => d.date.slice(5)),
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: inkMuted, fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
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
          barMaxWidth: 20,
          data: data.dailyTrend.map((d) => d.answerCount),
          itemStyle: { color: '#3B82F6', borderRadius: [6, 6, 2, 2] },
        },
        {
          name: '正确率(%)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 5,
          data: data.dailyTrend.map((d) => d.accuracyPct),
          lineStyle: { color: '#22C55E', width: 2 },
          itemStyle: { color: '#22C55E' },
        },
      ],
    };
  }, [data, stageView, inkMuted, gridLine]);

  const { kpis, health } = data;
  const activeSubject = subjects[selectedIdx] || subjects[0];
  const activeSubStat = activeSubject ? subjectStatMap[activeSubject.id] : undefined;
  const activeHotWrong = activeSubject
    ? topWrongItems.find((w) => w.subjectId === activeSubject.id)
    : undefined;

  return (
    <div className="flex flex-col gap-5">
      {/* Top Asymmetric Hero Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left Card — 1:1 VECTRA "Load plan 018" rhythm */}
        <section
          className="xl:col-span-4 p-5 sm:p-6 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '22px',
            border: '1px solid var(--admin-card-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-[20px] font-semibold tracking-tight m-0" style={{ color: inkMain }}>
                全站运行计划
              </h2>
              <p className="text-[12.5px] font-medium m-0 mt-0.5" style={{ color: inkMuted }}>
                {subjects.map((s) => s.shortName || s.name).join(' → ')}
              </p>
            </div>

            {/* Twin Metrics + thin 6px capacity bar */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2 font-mono-tab">
                <div>
                  <span className="text-[19px] font-semibold" style={{ color: inkMain }}>
                    {kpis.totalAnswers.toLocaleString()}
                  </span>
                  <span className="text-[12.5px] ml-1" style={{ color: dark ? '#B3C3D9' : '#94A3B8' }}>
                    / {totalQuestions} 题
                  </span>
                </div>
                <span className="text-[15px] font-semibold" style={{ color: 'var(--admin-link, #2563EB)' }}>
                  {kpis.overallAccuracyPct}%
                </span>
              </div>
              <div className="flex items-center justify-between text-[11.5px]" style={{ color: inkMuted }}>
                <span>全站综合正确率</span>
                <span className="font-mono-tab">{kpis.active7d} / {kpis.totalUsers} 活跃</span>
              </div>
              <div className="h-[6px] w-full rounded-full overflow-hidden" style={{ background: dark ? '#3B485B' : '#E8EEF7' }}>
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(5, Math.min(100, kpis.overallAccuracyPct))}%`, background: '#2563EB' }}
                />
              </div>
            </div>

            {/* 3 Minimal Icon Rows (thin outline, zero heavy fills) */}
            <div className="flex flex-col gap-2">
              {[
                { icon: Users, label: '注册用户 / 近7天活跃', value: `${kpis.totalUsers} / ${kpis.active7d} 人` },
                { icon: Activity, label: '今日刷题 / 活跃', value: `${kpis.todayAnswers} 题 · ${kpis.activeToday} 人` },
                { icon: Clock, label: '错题记录 / 均耗', value: `${kpis.totalWrong} 条 · ${kpis.avgDurationSec}s` },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[14px]"
                    style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-[9px] flex items-center justify-center shrink-0"
                        style={{
                          background: dark ? 'rgba(37,99,235,0.12)' : '#FFFFFF',
                          border: dark ? '1px solid rgba(59,130,246,0.22)' : '1px solid #E2EAF6',
                          color: 'var(--admin-link, #2563EB)',
                        }}
                      >
                        <Icon size={14} strokeWidth={1.6} />
                      </span>
                      <span className="text-[12.5px] font-medium truncate" style={{ color: dark ? '#CBD5E1' : '#334155' }}>
                        {row.label}
                      </span>
                    </div>
                    <span className="text-[12px] font-semibold font-mono-tab whitespace-nowrap" style={{ color: inkMain }}>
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
            className="w-full py-2.5 rounded-full text-[13px] font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-transform active:scale-[0.98]"
            style={{ background: 'var(--admin-blue-grad)', boxShadow: 'var(--admin-blue-glow)' }}
          >
            <Check size={14} strokeWidth={2} /> 查看全站易错榜
          </button>
        </section>

        {/* Right OPEN Borderless Stage directly on the cool-white canvas */}
        <section className="xl:col-span-8 flex flex-col justify-between gap-2 py-0.5">
          {/* Minimal Stage Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-[20px] font-semibold tracking-tight m-0" style={{ color: inkMain }}>
                BI-01 · {totalQuestions} 题
              </h1>
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5"
                style={{ background: 'var(--admin-mint-bg)', color: 'var(--admin-mint-ink)' }}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#22C55E' }} />
                {kpis.hasBankOverride ? `云端 v${kpis.bankVersion}` : '默认题库'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onJumpToTab('bank')}
                className="h-9 px-3.5 rounded-full text-[12.5px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
                style={{ background: 'var(--admin-blue-grad)', boxShadow: 'var(--admin-blue-glow)' }}
              >
                <Plus size={14} strokeWidth={1.8} /> 管理题库
              </button>
              {([
                ['bays', Layers, '立体知识舱'],
                ['trend', BarChart3, '14天趋势'],
                ['hourly', Clock, '24小时活跃'],
              ] as const).map(([key, Icon, title]) => {
                const active = stageView === key;
                return (
                  <button
                    key={key}
                    type="button"
                    title={title}
                    onClick={() => setStageView(key)}
                    className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95"
                    style={{
                      background: active ? 'var(--admin-blue-grad)' : dark ? 'rgba(20,25,39,0.85)' : '#FFFFFF',
                      color: active ? '#FFFFFF' : dark ? '#CBD5E1' : '#475569',
                      border: active ? 'none' : '1px solid var(--admin-card-border)',
                      boxShadow: active ? 'var(--admin-blue-glow)' : 'var(--admin-shadow)',
                    }}
                  >
                    <Icon size={15} strokeWidth={1.6} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Open 2.5D Isometric Cargo Bay OR Minimal Chart */}
          <div className="flex-1 flex items-center justify-center min-h-[268px]">
            {stageView === 'bays' ? (
              <KnowledgeBayStage
                subjects={subjects}
                subjectStats={data.subjectStats}
                topWrongItems={topWrongItems}
                dark={dark}
                onJumpToTab={onJumpToTab}
              />
            ) : (
              <div
                className="w-full p-5 rounded-[22px]"
                style={{
                  background: 'var(--admin-card)',
                  border: '1px solid var(--admin-card-border)',
                  boxShadow: 'var(--admin-shadow)',
                }}
              >
                <EChartBox option={stageChartOption} height={230} />
              </div>
            )}
          </div>

          {/* Ultra-clean VECTRA Horizontal Track */}
          <div className="px-2 flex flex-col gap-1.5">
            <div className="flex items-center gap-3">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: '#2563EB' }} />
              <div className="flex-1 h-[1.5px] relative" style={{ background: dark ? 'rgba(255,255,255,0.14)' : '#CBD5E1' }}>
                <div
                  className="absolute left-0 top-0 h-full"
                  style={{ width: `${Math.max(18, Math.min(100, kpis.overallAccuracyPct))}%`, background: '#2563EB' }}
                />
                <div
                  className="absolute -top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap"
                  style={{
                    background: dark ? '#1A222E' : '#FFFFFF',
                    color: 'var(--admin-link, #2563EB)',
                    border: '1px solid var(--admin-border)',
                    boxShadow: 'var(--admin-shadow)',
                  }}
                >
                  <BookOpen size={11} strokeWidth={1.6} /> 在线 {kpis.onlineUsers ?? 0} 人 · 暂离 {kpis.awayUsers ?? 0}
                </div>
              </div>
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: '#22C55E' }} />
            </div>
            <div className="flex items-center justify-between text-[11.5px] font-mono-tab" style={{ color: inkMuted }}>
              <span>今日活跃 <strong className="font-semibold" style={{ color: inkMain }}>{kpis.activeToday} 人</strong></span>
              <span>连续运行 <strong className="font-semibold" style={{ color: inkMain }}>{formatUptime(health.uptimeSec)}</strong></span>
              <span>库体积 <strong className="font-semibold" style={{ color: inkMain }}>{formatBytes(kpis.dbSizeBytes)}</strong></span>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom 3-Column Bento Row — Custom VECTRA Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Numbered Step Flow (Delivery sequence) */}
        <section
          className="p-5 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '22px',
            border: '1px solid var(--admin-card-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <h3 className="text-[15px] font-semibold m-0" style={{ color: inkMain }}>
            学习路径与科目
          </h3>

          <div className="flex items-start justify-between gap-1 pt-1">
            {subjects.slice(0, 3).map((s, idx) => {
              const st = subjectStatMap[s.id];
              const isSelected = idx === selectedIdx;
              return (
                <div key={s.id} className="flex-1 flex flex-col items-center text-center relative">
                  {idx < Math.min(3, subjects.length) - 1 && (
                    <span
                      className="hidden sm:block absolute top-[14px] left-[calc(50%+16px)] right-[calc(-50%+16px)] h-[1px]"
                      style={{ background: dark ? 'rgba(255,255,255,0.14)' : '#CBD5E1' }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className="relative z-10 w-7 h-7 rounded-full text-[12px] font-semibold font-mono-tab flex items-center justify-center cursor-pointer transition-all"
                    style={{
                      background: isSelected ? '#2563EB' : dark ? '#3B485B' : '#F1F5F9',
                      color: isSelected ? '#FFFFFF' : inkMuted,
                    }}
                  >
                    {idx + 1}
                  </button>
                  <div className="text-[12.5px] font-semibold mt-2 truncate max-w-[96px]" style={{ color: inkMain }}>
                    {s.shortName || s.name}
                  </div>
                  <div className="text-[11px] font-mono-tab mt-0.5" style={{ color: inkMuted }}>
                    {st ? `${st.accuracyPct}% · ${st.attemptedUsers}人` : `${s.questions.length}题`}
                  </div>
                </div>
              );
            })}
          </div>

          {activeSubject && (
            <button
              type="button"
              onClick={() =>
                activeHotWrong
                  ? onEditQuestion(activeHotWrong.subjectId, activeHotWrong.uid)
                  : onJumpToTab('wrong')
              }
              className="px-3.5 py-2.5 rounded-[14px] flex items-center justify-between gap-2 cursor-pointer transition-colors"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold text-white shrink-0 font-mono-tab"
                  style={{ background: '#2563EB' }}
                >
                  {(activeSubject.shortName || activeSubject.name).slice(0, 4)}
                </span>
                <span className="text-[12.5px] font-medium truncate" style={{ color: inkMain }}>
                  {activeSubject.name}
                </span>
              </div>
              <span className="text-[12px] font-semibold font-mono-tab shrink-0" style={{ color: inkMuted }}>
                {activeSubStat ? `${activeSubStat.wrongCount} 错` : `${activeSubject.questions.length} 题`}
              </span>
            </button>
          )}
        </section>

        {/* Card 2: Custom SVG Bracket Balance Diagram */}
        <section
          className="p-5 flex flex-col gap-2"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '22px',
            border: '1px solid var(--admin-card-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <h3 className="text-[15px] font-semibold m-0" style={{ color: inkMain }}>
            掌握与错题平衡
          </h3>
          <BalanceDiagram
            accuracyPct={kpis.overallAccuracyPct}
            errorTagDistribution={data.errorTagDistribution}
            dark={dark}
          />
        </section>

        {/* Card 3: Soft Mint Checklist (Plan checks) */}
        <section
          className="p-5 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '22px',
            border: '1px solid var(--admin-card-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex flex-col gap-3">
            <h3 className="text-[15px] font-semibold m-0" style={{ color: inkMain }}>
              系统运行检查
            </h3>
            <div className="flex flex-col gap-2.5">
              {[
                { ok: true, title: 'SQLite WAL 模式', desc: `实时写入 · ${formatBytes(kpis.dbSizeBytes)}` },
                { ok: health.allowRegistration, title: '新用户注册通道', desc: health.allowRegistration ? '开放注册中' : '已暂停注册' },
                { ok: true, title: '前台公告与权限', desc: `${health.announcementEnabled ? '公告展示中' : '公告未开启'} · 离线 ${kpis.offlineUsers ?? 0} 人` },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-2.5">
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                    style={{
                      background: item.ok ? 'var(--admin-mint-circle)' : 'var(--borv-amber-soft)',
                      color: item.ok ? 'var(--admin-positive, #16A34A)' : 'var(--borv-amber-text)',
                    }}
                  >
                    <Check size={13} strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium leading-snug" style={{ color: inkMain }}>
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
            className="w-full py-2.5 px-4 rounded-[14px] text-[12.5px] font-medium flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            style={{ background: 'var(--admin-mint-bg)', color: 'var(--admin-mint-ink)' }}
          >
            <span
              className="w-4.5 h-4.5 rounded-full flex items-center justify-center"
              style={{ background: 'var(--borv-emerald)', color: '#FFFFFF' }}
            >
              <Check size={11} strokeWidth={2.5} />
            </span>
            系统就绪 · 设置与备份
          </button>
        </section>
      </div>
    </div>
  );
}
