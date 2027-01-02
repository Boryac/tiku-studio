import { useEffect, useMemo, useRef } from 'react';
import * as echarts from 'echarts';
import { stripEmoji } from '../utils/emoji';
import { X, Flame, Target, CheckCircle2, Clock, Download, AlertTriangle, ArrowRight } from 'lucide-react';
import type { RevlogEntry, SubjectBank, SubjectProgress } from '../types/quiz';
import {
  computeDailyLoad,
  computeTrueRetention,
  getCriticalQuestions,
  getDueCount,
  getRetrievability,
} from '../utils/fsrsScheduler';
import { exportDailyReportPng } from '../utils/dailyReportPng';

const BORV_THEME = {
  color: ['#0000FF', '#00B8FF', '#D8FF2B', '#FF5233', '#7B2CFF', '#5D7428', '#8EC8FF'],
  backgroundColor: 'transparent',
};

let themeRegistered = false;

interface AnalyticsModalProps {
  open: boolean;
  onClose: () => void;
  subjects: SubjectBank[];
  getProgress: (id: string) => SubjectProgress;
  progressMap?: Record<string, SubjectProgress>;
  isDark: boolean;
  onJumpQuestion?: (subjectId: string, uid: string) => void;
  onStartWrongReview?: (subjectId: string) => void;
}

const ERROR_TAG_LABELS: Array<{ key: 'concept' | 'formula' | 'misread' | 'careless'; label: string; color: string }> = [
  { key: 'concept', label: '概念混淆', color: '#0000FF' },
  { key: 'formula', label: '公式记反', color: '#7B2CFF' },
  { key: 'misread', label: '审题漏词', color: '#00B8FF' },
  { key: 'careless', label: '粗心手滑', color: '#FF5233' },
];

export function AnalyticsModal({
  open,
  onClose,
  subjects,
  getProgress,
  progressMap,
  isDark,
  onJumpQuestion,
  onStartWrongReview,
}: AnalyticsModalProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const lineRef = useRef<HTMLDivElement | null>(null);
  const examRef = useRef<HTMLDivElement | null>(null);
  const errorTagRef = useRef<HTMLDivElement | null>(null);
  const radarLineRef = useRef<HTMLDivElement | null>(null);
  const heatmapScrollRef = useRef<HTMLDivElement | null>(null);

  const stats = useMemo(() => {
    let totalQ = 0;
    let totalAnswered = 0;
    let totalCorrect = 0;
    let totalDue = 0;
    const activeDays = new Set<string>();
    const dayCounts = new Map<string, number>();
    const heatmapCounts = new Map<string, number>();
    const allRevlogs: RevlogEntry[] = [];
    const derivedMap: Record<string, SubjectProgress> = {};
    const examPoints: Array<{ label: string; score: number; subject: string }> = [];
    const cal = { sureCorrect: 0, sureWrong: 0, lowCorrect: 0, lowWrong: 0, firstWrongSub: '' };
    const errorCounts: Record<'concept' | 'formula' | 'misread' | 'careless', number> = {
      concept: 0,
      formula: 0,
      misread: 0,
      careless: 0,
    };
    const now = new Date();
    const horizons = [0, 12, 24, 48, 72];
    const retSums = [0, 0, 0, 0, 0];
    let retCount = 0;
    const criticalList: Array<{
      subjectId: string;
      shortName: string;
      uid: string;
      stem: string;
      rNow: number;
      r72: number;
    }> = [];

    const subjectBars = subjects.map((sub) => {
      const prog = progressMap?.[sub.id] ?? getProgress(sub.id);
      derivedMap[sub.id] = prog;
      if (prog.revlog?.length) {
        for (const rl of prog.revlog) {
          allRevlogs.push(rl);
          const dk = new Date(rl.reviewedAt).toISOString().slice(0, 10);
          heatmapCounts.set(dk, (heatmapCounts.get(dk) ?? 0) + 1);
        }
      }
      let ans = 0;
      let cor = 0;
      for (const q of sub.questions) {
        const rec = prog.answers[q.uid];
        if (!rec) continue;
        ans++;
        if (rec.status === 'correct') cor++;
        const dKey = new Date(rec.updatedAt).toISOString().slice(0, 10);
        activeDays.add(dKey);
        dayCounts.set(dKey, (dayCounts.get(dKey) ?? 0) + 1);
        if (!prog.revlog?.length) {
          heatmapCounts.set(dKey, (heatmapCounts.get(dKey) ?? 0) + 1);
        }

        if (rec.confidence === 'sure') {
          if (rec.status === 'correct') cal.sureCorrect++;
          else if (rec.status === 'wrong') {
            cal.sureWrong++;
            if (!cal.firstWrongSub) cal.firstWrongSub = sub.id;
          }
        } else if (rec.confidence === 'vague' || rec.confidence === 'guess') {
          if (rec.status === 'correct') {
            cal.lowCorrect++;
            if (!cal.firstWrongSub) cal.firstWrongSub = sub.id;
          } else if (rec.status === 'wrong') {
            cal.lowWrong++;
          }
        }

        if (rec.errorTag && rec.errorTag in errorCounts) {
          errorCounts[rec.errorTag]++;
        }

        if (rec.fsrs) {
          const r0 = getRetrievability(rec.fsrs, now);
          if (r0 > 0) {
            retCount++;
            horizons.forEach((h, hi) => {
              retSums[hi] += getRetrievability(rec.fsrs, new Date(now.getTime() + h * 3_600_000));
            });
          }
        }
      }

      const crit = getCriticalQuestions(sub, prog, 72, 0.8);
      for (const item of crit.slice(0, 6)) {
        criticalList.push({
          subjectId: sub.id,
          shortName: sub.shortName,
          uid: item.question.uid,
          stem: item.question.question.replace(/\$/g, '').slice(0, 42),
          rNow: Math.round(item.nowRetrievability * 100),
          r72: Math.round(item.retrievability * 100),
        });
      }

      totalQ += sub.questions.length;
      totalAnswered += ans;
      totalCorrect += cor;
      totalDue += getDueCount(sub, prog);

      for (const ex of prog.examHistory) {
        examPoints.push({
          label: `${sub.shortName} ${new Date(ex.finishedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}`,
          score: ex.score,
          subject: sub.name,
        });
      }

      return {
        name: stripEmoji(sub.shortName),
        pct: sub.questions.length > 0 ? Math.round((ans / sub.questions.length) * 100) : 0,
        acc: ans > 0 ? Math.round((cor / ans) * 100) : 0,
      };
    });

    // Streak days counting backwards from today
    let streak = 0;
    const today = new Date();
    for (let i = 0; i < 365; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      if (activeDays.has(key)) streak++;
      else if (i > 0) break;
    }

    // Last 14 days activity
    const days14: Array<{ label: string; count: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days14.push({ label: `${d.getMonth() + 1}/${d.getDate()}`, count: dayCounts.get(key) ?? 0 });
    }

    criticalList.sort((a, b) => a.r72 - b.r72);
    const todayCount = dayCounts.get(today.toISOString().slice(0, 10)) ?? 0;
    const trueRetention = computeTrueRetention(allRevlogs);
    const dailyLoad = Math.round(computeDailyLoad(derivedMap));

    // 52-week heatmap grid (52 columns x 7 rows ending on today's week)
    const endDay = new Date(today);
    endDay.setHours(0, 0, 0, 0);
    const startDay = new Date(endDay);
    startDay.setDate(endDay.getDate() - (52 * 7 - 1));
    const heatmapWeeks: Array<Array<{ date: string; count: number; level: 0 | 1 | 2 | 3 | 4 }>> = [];
    for (let w = 0; w < 52; w++) {
      const week: Array<{ date: string; count: number; level: 0 | 1 | 2 | 3 | 4 }> = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(startDay);
        cur.setDate(startDay.getDate() + w * 7 + d);
        const key = cur.toISOString().slice(0, 10);
        const count = heatmapCounts.get(key) ?? 0;
        const level: 0 | 1 | 2 | 3 | 4 =
          count === 0 ? 0 : count <= 3 ? 1 : count <= 8 ? 2 : count <= 18 ? 3 : 4;
        week.push({ date: key, count, level });
      }
      heatmapWeeks.push(week);
    }

    return {
      totalQ,
      totalAnswered,
      accuracy: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
      streak,
      totalDue,
      todayCount,
      trueRetention,
      dailyLoad,
      heatmapWeeks,
      subjectBars,
      days14,
      examPoints: examPoints.slice(0, 12).reverse(),
      cal,
      errorCounts,
      hasErrorTags: Object.values(errorCounts).some((n) => n > 0),
      forgettingCurve: horizons.map((h, i) => ({
        label: h === 0 ? '现在' : `${h}h`,
        pct: retCount > 0 ? Math.round((retSums[i] / retCount) * 100) : 0,
      })),
      hasCurve: retCount > 0,
      criticalList: criticalList.slice(0, 8),
    };
  }, [subjects, getProgress, progressMap]);

  useEffect(() => {
    if (!open || !heatmapScrollRef.current) return;
    heatmapScrollRef.current.scrollLeft = heatmapScrollRef.current.scrollWidth;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!themeRegistered) {
      echarts.registerTheme('borv-stl', BORV_THEME);
      themeRegistered = true;
    }

    const ink = isDark ? '#F4F6FB' : '#0B0D14';
    const muted = isDark ? '#B3C3D9' : '#525866';
    const splitLine = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(11,13,20,0.08)';
    const tooltipBg = isDark ? 'rgba(18,22,34,0.92)' : 'rgba(244,245,248,0.92)';

    const instances: echarts.ECharts[] = [];

    if (barRef.current) {
      const c = echarts.init(barRef.current, 'borv-stl');
      c.setOption({
        tooltip: { trigger: 'axis', backgroundColor: tooltipBg, textStyle: { color: ink }, borderWidth: 0 },
        legend: { textStyle: { color: muted, fontSize: 11 }, bottom: 0 },
        grid: { left: 36, right: 16, top: 18, bottom: 42 },
        xAxis: {
          type: 'category',
          data: stats.subjectBars.map((s) => s.name),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: muted, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 },
        },
        yAxis: {
          type: 'value',
          max: 100,
          axisLabel: { color: muted, formatter: '{value}%' },
          splitLine: { lineStyle: { color: splitLine, type: 'dashed' } },
        },
        series: [
          {
            name: '完成率',
            type: 'bar',
            barMaxWidth: 26,
            itemStyle: { borderRadius: [10, 10, 4, 4], color: '#0000FF' },
            data: stats.subjectBars.map((s) => s.pct),
          },
          {
            name: '正确率',
            type: 'bar',
            barMaxWidth: 26,
            itemStyle: { borderRadius: [10, 10, 4, 4], color: '#D8FF2B' },
            data: stats.subjectBars.map((s) => s.acc),
          },
        ],
      });
      instances.push(c);
    }

    if (lineRef.current) {
      const c = echarts.init(lineRef.current, 'borv-stl');
      c.setOption({
        tooltip: { trigger: 'axis', backgroundColor: tooltipBg, textStyle: { color: ink }, borderWidth: 0 },
        grid: { left: 34, right: 16, top: 18, bottom: 28 },
        xAxis: {
          type: 'category',
          data: stats.days14.map((d) => d.label),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: muted, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
        },
        yAxis: {
          type: 'value',
          minInterval: 1,
          axisLabel: { color: muted },
          splitLine: { lineStyle: { color: splitLine, type: 'dashed' } },
        },
        series: [
          {
            name: '刷题数',
            type: 'line',
            smooth: 0.4,
            symbol: 'circle',
            symbolSize: 7,
            lineStyle: { width: 3, color: '#00B8FF' },
            itemStyle: { color: '#0000FF' },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(0,184,255,0.28)' },
                { offset: 1, color: 'rgba(0,184,255,0.02)' },
              ]),
            },
            data: stats.days14.map((d) => d.count),
          },
        ],
      });
      instances.push(c);
    }

    if (examRef.current && stats.examPoints.length > 0) {
      const c = echarts.init(examRef.current, 'borv-stl');
      c.setOption({
        tooltip: { trigger: 'axis', backgroundColor: tooltipBg, textStyle: { color: ink }, borderWidth: 0 },
        grid: { left: 36, right: 16, top: 18, bottom: 28 },
        xAxis: {
          type: 'category',
          data: stats.examPoints.map((p) => p.label),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: muted, fontSize: 10 },
        },
        yAxis: {
          type: 'value',
          max: 100,
          axisLabel: { color: muted },
          splitLine: { lineStyle: { color: splitLine, type: 'dashed' } },
        },
        series: [
          {
            name: '模考分数',
            type: 'line',
            smooth: 0.35,
            symbolSize: 8,
            lineStyle: { width: 3, color: '#7B2CFF' },
            itemStyle: { color: '#FF5233' },
            data: stats.examPoints.map((p) => p.score),
          },
        ],
      });
      instances.push(c);
    }

    if (errorTagRef.current && stats.hasErrorTags) {
      const c = echarts.init(errorTagRef.current, 'borv-stl');
      c.setOption({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: tooltipBg, textStyle: { color: ink }, borderWidth: 0 },
        grid: { left: 68, right: 20, top: 10, bottom: 20 },
        xAxis: {
          type: 'value',
          minInterval: 1,
          axisLabel: { color: muted, fontSize: 10 },
          splitLine: { lineStyle: { color: splitLine, type: 'dashed' } },
        },
        yAxis: {
          type: 'category',
          data: ERROR_TAG_LABELS.map((t) => t.label),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: ink, fontSize: 11.5, fontWeight: 600 },
        },
        series: [
          {
            name: '错因次数',
            type: 'bar',
            barMaxWidth: 18,
            data: ERROR_TAG_LABELS.map((t) => ({
              value: stats.errorCounts[t.key],
              itemStyle: { color: t.color, borderRadius: [0, 8, 8, 0] },
            })),
          },
        ],
      });
      instances.push(c);
    }

    if (radarLineRef.current && stats.hasCurve) {
      const c = echarts.init(radarLineRef.current, 'borv-stl');
      c.setOption({
        tooltip: { trigger: 'axis', backgroundColor: tooltipBg, textStyle: { color: ink }, borderWidth: 0 },
        grid: { left: 38, right: 16, top: 16, bottom: 26 },
        xAxis: {
          type: 'category',
          data: stats.forgettingCurve.map((p) => p.label),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: muted, fontFamily: 'JetBrains Mono, monospace', fontSize: 10.5 },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: 100,
          axisLabel: { color: muted, formatter: '{value}%' },
          splitLine: { lineStyle: { color: splitLine, type: 'dashed' } },
        },
        series: [
          {
            name: '预测记忆留存率',
            type: 'line',
            smooth: 0.35,
            symbolSize: 7,
            lineStyle: { width: 3, color: '#0000FF' },
            itemStyle: { color: '#D8FF2B', borderColor: '#0B0D14', borderWidth: 1.5 },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(0,0,255,0.22)' },
                { offset: 1, color: 'rgba(0,0,255,0.02)' },
              ]),
            },
            data: stats.forgettingCurve.map((p) => p.pct),
          },
        ],
      });
      instances.push(c);
    }

    const onResize = () => instances.forEach((c) => c.resize());
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      instances.forEach((c) => c.dispose());
    };
  }, [open, stats, isDark]);

  const handleExportReport = () => {
    exportDailyReportPng({
      totalQ: stats.totalQ,
      totalAnswered: stats.totalAnswered,
      accuracy: stats.accuracy,
      streak: stats.streak,
      totalDue: stats.totalDue,
      todayCount: stats.todayCount,
      subjectBars: stats.subjectBars,
      days14: stats.days14,
    });
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-xs backdrop-saturate-150" onClick={onClose} />
      <div
        className="relative z-10 w-full max-w-[820px] max-h-[88vh] overflow-y-auto borv-scroll borv-glass p-5 sm:p-7 flex flex-col gap-5"
        style={{ background: 'var(--borv-glass-strong)', borderRadius: '32px' }}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[19px] font-bold m-0">学习统计看板</h2>
            <p className="text-[12px] m-0 mt-0.5" style={{ color: 'var(--borv-ink-muted)' }}>
              基于 ECharts · 实时汇聚全部科目进度与 FSRS 复习队列
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportReport}
              className="h-9 px-3.5 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
            >
              <Download size={14} /> 生成今日战报
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
              style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-[20px]" style={{ background: 'var(--borv-surface-subtle)' }}>
            <div className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>
              <CheckCircle2 size={13} style={{ color: 'var(--borv-klein-text)' }} /> 累计作答
            </div>
            <div className="font-mono-tab text-[22px] font-bold mt-1">
              {stats.totalAnswered}
              <span className="text-[12px] ml-1" style={{ color: 'var(--borv-ink-muted)' }}>/{stats.totalQ}</span>
            </div>
          </div>
          <div className="p-3.5 rounded-[20px]" style={{ background: 'var(--borv-emerald-soft)' }}>
            <div className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--borv-emerald-text)' }}>
              <Target size={13} /> 综合正确率
            </div>
            <div className="font-mono-tab text-[22px] font-bold mt-1" style={{ color: 'var(--borv-emerald-text)' }}>
              {stats.accuracy}%
            </div>
          </div>
          <div className="p-3.5 rounded-[20px]" style={{ background: 'var(--borv-amber-soft)' }}>
            <div className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--borv-amber-text)' }}>
              <Flame size={13} /> 连续打卡
            </div>
            <div className="font-mono-tab text-[22px] font-bold mt-1" style={{ color: 'var(--borv-amber-text)' }}>
              {stats.streak} <span className="text-[12px]">天</span>
            </div>
          </div>
          <div className="p-3.5 rounded-[20px]" style={{ background: 'var(--borv-coral-soft)' }}>
            <div className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--borv-coral-text)' }}>
              <Clock size={13} /> 今日待复习
            </div>
            <div className="font-mono-tab text-[22px] font-bold mt-1" style={{ color: 'var(--borv-coral-text)' }}>
              {stats.totalDue} <span className="text-[12px]">题</span>
            </div>
          </div>
        </div>

        {/* True Retention & Daily Load */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="px-3.5 py-2.5 rounded-[16px] flex items-center justify-between" style={{ background: 'var(--borv-surface-subtle)' }}>
            <span className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>Young &lt;21d</span>
            <span className="font-mono-tab text-[14px] font-bold" style={{ color: 'var(--borv-klein-text)' }}>
              {stats.trueRetention.young.total > 0 ? `${Math.round(stats.trueRetention.young.rate * 100)}%` : '—'}
            </span>
          </div>
          <div className="px-3.5 py-2.5 rounded-[16px] flex items-center justify-between" style={{ background: 'var(--borv-surface-subtle)' }}>
            <span className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>Mature ≥21d</span>
            <span className="font-mono-tab text-[14px] font-bold" style={{ color: 'var(--borv-emerald-text)' }}>
              {stats.trueRetention.mature.total > 0 ? `${Math.round(stats.trueRetention.mature.rate * 100)}%` : '—'}
            </span>
          </div>
          <div className="px-3.5 py-2.5 rounded-[16px] flex items-center justify-between" style={{ background: 'var(--borv-surface-subtle)' }}>
            <span className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>综合真留存</span>
            <span className="font-mono-tab text-[14px] font-bold">
              {stats.trueRetention.overall.total > 0 ? `${Math.round(stats.trueRetention.overall.rate * 100)}%` : '—'}
            </span>
          </div>
          <div className="px-3.5 py-2.5 rounded-[16px] flex items-center justify-between" style={{ background: 'var(--borv-surface-subtle)' }}>
            <span className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>日均负荷</span>
            <span className="font-mono-tab text-[14px] font-bold" style={{ color: 'var(--borv-amber-text)' }}>
              {stats.dailyLoad} 题/天
            </span>
          </div>
        </div>

        {/* 52-week GitHub-style Study Heatmap */}
        <div className="p-4 rounded-[22px] flex flex-col gap-2.5" style={{ background: 'var(--borv-surface-subtle)' }}>
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-bold">近 52 周刷题热力图</div>
            <div className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--borv-ink-muted)' }}>
              <span>少</span>
              {[0, 1, 2, 3, 4].map((lv) => (
                <span
                  key={lv}
                  className="w-2.5 h-2.5 rounded-[3px]"
                  style={{
                    background:
                      lv === 0
                        ? isDark
                          ? 'rgba(255,255,255,0.06)'
                          : 'rgba(11,13,20,0.06)'
                        : lv === 1
                        ? 'rgba(0,0,255,0.22)'
                        : lv === 2
                        ? 'rgba(0,0,255,0.48)'
                        : lv === 3
                        ? '#0000FF'
                        : '#D8FF2B',
                  }}
                />
              ))}
              <span>多</span>
            </div>
          </div>
          <div ref={heatmapScrollRef} className="overflow-x-auto borv-scroll pb-1">
            <div className="inline-flex gap-[3px]">
              {stats.heatmapWeeks.map((week, wi) => (
                <div key={wi} className="flex flex-col gap-[3px]">
                  {week.map((cell) => (
                    <span
                      key={cell.date}
                      title={`${cell.date}: ${cell.count} 次`}
                      className="w-[11px] h-[11px] rounded-[3px] block"
                      style={{
                        background:
                          cell.level === 0
                            ? isDark
                              ? 'rgba(255,255,255,0.06)'
                              : 'rgba(11,13,20,0.06)'
                            : cell.level === 1
                            ? 'rgba(0,0,255,0.22)'
                            : cell.level === 2
                            ? 'rgba(0,0,255,0.48)'
                            : cell.level === 3
                            ? '#0000FF'
                            : '#D8FF2B',
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-[22px]" style={{ background: 'var(--borv-surface-subtle)' }}>
            <div className="text-[13px] font-bold mb-2">各科完成率与正确率</div>
            <div ref={barRef} className="w-full h-[210px]" />
          </div>
          <div className="p-4 rounded-[22px]" style={{ background: 'var(--borv-surface-subtle)' }}>
            <div className="text-[13px] font-bold mb-2">近 14 天刷题活跃度</div>
            <div ref={lineRef} className="w-full h-[210px]" />
          </div>
        </div>

        {/* I01 Calibration Matrix + I04 Error Forensics */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-[22px] flex flex-col gap-3" style={{ background: 'var(--borv-surface-subtle)' }}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-[13px] font-bold">把握度校准矩阵 (2×2)</div>
              {onStartWrongReview && stats.cal.firstWrongSub && (stats.cal.sureWrong > 0 || stats.cal.lowCorrect > 0) && (
                <button
                  onClick={() => {
                    onStartWrongReview(stats.cal.firstWrongSub);
                    onClose();
                  }}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                >
                  去巩固 <ArrowRight size={11} />
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="p-3 rounded-[16px]" style={{ background: 'var(--borv-emerald-soft)' }}>
                <div className="text-[11px]" style={{ color: 'var(--borv-emerald-text)' }}>高自信答对</div>
                <div className="font-mono-tab text-[22px] font-bold" style={{ color: 'var(--borv-emerald-text)' }}>{stats.cal.sureCorrect}</div>
              </div>
              <div className="p-3 rounded-[16px]" style={{ background: 'var(--borv-coral-soft)' }}>
                <div className="text-[11px] inline-flex items-center gap-1 font-bold" style={{ color: 'var(--borv-coral-text)' }}>
                  <AlertTriangle size={11} /> 高自信答错
                </div>
                <div className="font-mono-tab text-[22px] font-bold" style={{ color: 'var(--borv-coral-text)' }}>{stats.cal.sureWrong}</div>
              </div>
              <div className="p-3 rounded-[16px]" style={{ background: 'var(--borv-amber-soft)' }}>
                <div className="text-[11px] font-bold" style={{ color: 'var(--borv-amber-text)' }}>蒙对（隐性错题）</div>
                <div className="font-mono-tab text-[22px] font-bold" style={{ color: 'var(--borv-amber-text)' }}>{stats.cal.lowCorrect}</div>
              </div>
              <div className="p-3 rounded-[16px]" style={{ background: 'var(--borv-glass-strong)' }}>
                <div className="text-[11px]" style={{ color: 'var(--borv-ink-muted)' }}>低自信答错</div>
                <div className="font-mono-tab text-[22px] font-bold">{stats.cal.lowWrong}</div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-[22px]" style={{ background: 'var(--borv-surface-subtle)' }}>
            <div className="text-[13px] font-bold mb-2">错因归类分析</div>
            {stats.hasErrorTags ? (
              <div ref={errorTagRef} className="w-full h-[170px]" />
            ) : (
              <div className="h-[170px] flex items-center justify-center text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
                答错后点击「错因归类」微标签，即可生成分析
              </div>
            )}
          </div>
        </div>

        {/* I22 24h/72h Forgetting Curve Radar */}
        {stats.hasCurve && (
          <div className="p-4 rounded-[22px] flex flex-col gap-3" style={{ background: 'var(--borv-surface-subtle)' }}>
            <div className="text-[13px] font-bold">24h / 72h 遗忘曲线预警</div>
            <div ref={radarLineRef} className="w-full h-[180px]" />
            {stats.criticalList.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="text-[11px] font-semibold" style={{ color: 'var(--borv-ink-muted)' }}>
                  72h 内留存率将低于 80% 的临界题
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {stats.criticalList.map((item) => (
                    <button
                      key={item.uid}
                      type="button"
                      onClick={() => {
                        onJumpQuestion?.(item.subjectId, item.uid);
                        onClose();
                      }}
                      className="px-3 py-2 rounded-[14px] text-left flex items-center justify-between gap-2 cursor-pointer"
                      style={{ background: 'var(--borv-glass-strong)' }}
                    >
                      <span className="text-[11.5px] truncate">
                        <strong className="font-mono-tab mr-1" style={{ color: 'var(--borv-klein-text)' }}>{item.shortName}</strong>
                        {item.stem}
                      </span>
                      <span className="font-mono-tab text-[11px] font-bold shrink-0" style={{ color: 'var(--borv-coral-text)' }}>
                        {item.r72}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {stats.examPoints.length > 0 && (
          <div className="p-4 rounded-[22px]" style={{ background: 'var(--borv-surface-subtle)' }}>
            <div className="text-[13px] font-bold mb-2">模拟考试分数趋势</div>
            <div ref={examRef} className="w-full h-[180px]" />
          </div>
        )}
      </div>
    </div>
  );
}
export default AnalyticsModal;
