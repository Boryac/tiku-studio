import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Printer, Sparkles, Star, X } from 'lucide-react';
import type { AnswerRecord, Question, QuestionKind, SubjectBank, SubjectProgress } from '../types/quiz';
import { MathText } from './MathText';

export interface CheatSheetModalProps {
  open: boolean;
  onClose: () => void;
  subjects: SubjectBank[];
  activeSubjectId: string;
  getProgress: (id: string) => SubjectProgress;
}

type LayoutMode = 'compact' | 'normal';
type CompactScheme = 'single-sheet' | 'multi-flow' | 'multi-zone' | 'per-subject-page';
type ZoneLayout = 'rows' | 'cols' | 'quad';
type Orientation = 'portrait' | 'landscape';
type SourceFilter = 'all' | 'keyPoint' | 'highRisk' | 'bookmarks';
type ColorMode = 'color' | 'bw';

const ALL_KINDS: Array<{ key: QuestionKind; label: string }> = [
  { key: 'single', label: '单选' },
  { key: 'multiple', label: '多选' },
  { key: 'judge', label: '判断' },
  { key: 'fill', label: '填空' },
  { key: 'subjective', label: '简答/论述' },
];

const SUBJECT_BAR_COLORS = ['#1D4ED8', '#7C3AED', '#0F766E', '#B45309'];
const MARGIN_OPTIONS = [1.5, 2, 3, 4] as const;
const COL_OPTIONS = [2, 3, 4, 5] as const;
const FONT_OPTIONS = [4, 4.5, 5, 5.5, 6] as const;

function isGuessRecord(rec?: AnswerRecord): boolean {
  return (rec as { confidence?: string } | undefined)?.confidence === 'guess';
}

function compactTextInline(s: string): string {
  return s
    .replace(/\r?\n+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/([，。；：？！、（）【】]) /g, '$1')
    .replace(/ ([，。；：？！、（）【】])/g, '$1')
    .trim();
}

function formatAnswerLine(q: Question, compact: boolean): string {
  if (q.kind === 'subjective') {
    const raw = (q.answerText || q.answer || '').trim();
    if (!compact) return raw;
    const lines = raw
      .split(/\r?\n/)
      .map((ln) => ln.trim())
      .filter(Boolean);
    const joined = lines
      .map((ln) => (/[。；：？！]$/.test(ln) ? ln : `${ln}；`))
      .join('')
      .replace(/；$/, '');
    return compactTextInline(joined);
  }
  const raw = (q.answer || '').trim();
  if (q.options && raw) {
    const keys = raw.split(/[,，、\s]+/).filter(Boolean);
    const mapped = keys
      .map((k) => {
        const opt = q.options?.[k];
        if (!opt) return k;
        return compact ? opt : `${k}. ${opt}`;
      })
      .join(compact ? '/' : '；');
    return compact ? compactTextInline(mapped || raw) : mapped || raw;
  }
  if (q.answerText && q.answerText.trim() !== raw) {
    return compact ? compactTextInline(`${raw}(${q.answerText.trim()})`) : `${raw}（${q.answerText.trim()}）`;
  }
  return compact ? compactTextInline(raw) : raw;
}

interface FlatItem {
  subjectShort: string;
  subjectId: string;
  subjectColorIdx: number;
  localIndex: number;
  question: Question;
  badge?: string;
}

interface ZoneGroup {
  key: string;
  title: string;
  color: string;
  items: FlatItem[];
}

export function CheatSheetModal({
  open,
  onClose,
  subjects,
  activeSubjectId,
  getProgress,
}: CheatSheetModalProps) {
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('compact');
  const [compactScheme, setCompactScheme] = useState<CompactScheme>('multi-flow');
  const [zoneLayout, setZoneLayout] = useState<ZoneLayout>('rows');
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>(() =>
    subjects.map((s) => s.id)
  );
  const [orientation, setOrientation] = useState<Orientation>('portrait');
  const [marginMm, setMarginMm] = useState<number>(2);
  const [cols, setCols] = useState<number>(4);
  const [fontPt, setFontPt] = useState<number>(4.5);
  const [colorMode, setColorMode] = useState<ColorMode>('color');

  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [enabledKinds, setEnabledKinds] = useState<Record<QuestionKind, boolean>>({
    single: true,
    multiple: true,
    judge: true,
    fill: true,
    subjective: true,
  });
  const [includeMnemonic, setIncludeMnemonic] = useState(true);
  const [includeExplanation, setIncludeExplanation] = useState(false);
  const [pinKeyPoints, setPinKeyPoints] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (compactScheme === 'single-sheet') {
      setSelectedSubjectIds([activeSubjectId]);
    } else if (selectedSubjectIds.length === 0) {
      setSelectedSubjectIds(subjects.map((s) => s.id));
    }
  }, [open, activeSubjectId, compactScheme, subjects, selectedSubjectIds.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('borv-printing');
      const el = document.getElementById('borv-dynamic-page-style');
      if (el) el.remove();
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const subjectColorMap = useMemo(() => {
    const m: Record<string, number> = {};
    subjects.forEach((s, idx) => {
      m[s.id] = idx % 4;
    });
    return m;
  }, [subjects]);

  const targetSubjects = useMemo(() => {
    if (compactScheme === 'single-sheet') {
      const hit = subjects.find((s) => s.id === selectedSubjectIds[0]) ?? subjects.find((s) => s.id === activeSubjectId) ?? subjects[0];
      return hit ? [hit] : [];
    }
    const chosen = subjects.filter((s) => selectedSubjectIds.includes(s.id));
    return chosen.length > 0 ? chosen : subjects;
  }, [compactScheme, subjects, selectedSubjectIds, activeSubjectId]);

  const buildItemsForSubject = (sub: SubjectBank, filterOverride?: SourceFilter): FlatItem[] => {
    const prog = getProgress(sub.id);
    const bmSet = new Set(prog.bookmarks ?? []);
    const effFilter = filterOverride ?? sourceFilter;
    const out: FlatItem[] = [];
    sub.questions.forEach((q, idx) => {
      if (!enabledKinds[q.kind]) return;
      const rec = prog.answers?.[q.uid];
      const guessed = isGuessRecord(rec);
      const isWrong = Boolean(rec?.inWrongBook || rec?.status === 'wrong' || rec?.status === 'fuzzy');
      const isBm = bmSet.has(q.uid);
      if (effFilter === 'keyPoint' && !q.isKeyPoint) return;
      if (effFilter === 'highRisk' && !isWrong && !guessed) return;
      if (effFilter === 'bookmarks' && !isBm) return;
      const badge = q.isKeyPoint
        ? '重点'
        : isWrong && guessed
        ? '错·蒙'
        : guessed
        ? '蒙对'
        : isWrong
        ? '错题'
        : isBm
        ? '收藏'
        : undefined;
      out.push({
        subjectShort: sub.shortName || sub.name,
        subjectId: sub.id,
        subjectColorIdx: subjectColorMap[sub.id] ?? 0,
        localIndex: idx + 1,
        question: q,
        badge,
      });
    });
    if (pinKeyPoints) {
      out.sort((a, b) => Number(Boolean(b.question.isKeyPoint)) - Number(Boolean(a.question.isKeyPoint)));
    }
    return out;
  };

  const subjectGroups = useMemo<ZoneGroup[]>(() => {
    return targetSubjects.map((s) => ({
      key: s.id,
      title: `${s.shortName || s.name} · ${s.name}`,
      color: SUBJECT_BAR_COLORS[subjectColorMap[s.id] ?? 0],
      items: buildItemsForSubject(s),
    }));
  }, [targetSubjects, getProgress, enabledKinds, sourceFilter, pinKeyPoints, subjectColorMap]);

  const flatItems = useMemo<FlatItem[]>(() => {
    const seen = new Set<string>();
    const out: FlatItem[] = [];
    for (const grp of subjectGroups) {
      for (const it of grp.items) {
        if (seen.has(it.question.uid)) continue;
        seen.add(it.question.uid);
        out.push(it);
      }
    }
    return out;
  }, [subjectGroups]);

  // For quad (2x2) folding sheet: fill up to 3 subject zones + 4th dedicated Key-Point / Wrong zone
  const zoneGroups = useMemo<ZoneGroup[]>(() => {
    if (zoneLayout !== 'quad') return subjectGroups;
    if (subjectGroups.length >= 4) return subjectGroups.slice(0, 4);
    const emergencyItems: FlatItem[] = [];
    const seen = new Set<string>();
    for (const sub of targetSubjects) {
      for (const it of buildItemsForSubject(sub, 'keyPoint')) {
        if (!seen.has(it.question.uid)) {
          seen.add(it.question.uid);
          emergencyItems.push(it);
        }
      }
      for (const it of buildItemsForSubject(sub, 'highRisk')) {
        if (!seen.has(it.question.uid)) {
          seen.add(it.question.uid);
          emergencyItems.push(it);
        }
      }
    }
    return [
      ...subjectGroups,
      {
        key: '__emergency__',
        title: '重点与错题急救区',
        color: '#DC2626',
        items: emergencyItems,
      },
    ];
  }, [zoneLayout, subjectGroups, targetSubjects, getProgress, enabledKinds, pinKeyPoints, subjectColorMap]);

  const totalCharsFor = (list: FlatItem[]) =>
    list.reduce((sum, it) => {
      const ans = formatAnswerLine(it.question, layoutMode === 'compact');
      const rhyme = includeMnemonic && it.question.mnemonic?.rhyme ? it.question.mnemonic.rhyme.length + 2 : 0;
      const exp = includeExplanation && it.question.explanation ? it.question.explanation.length : 0;
      return sum + it.question.question.length + ans.length + rhyme + exp + 6;
    }, 0);

  const pageCapacityAt = (fPt: number, mMm: number, ori: Orientation) => {
    const usableW = (ori === 'portrait' ? 210 : 297) - mMm * 2;
    const usableH = (ori === 'portrait' ? 297 : 210) - mMm * 2;
    const areaRatio = (usableW * usableH) / (206 * 293);
    const fontRatio = (4.5 / fPt) ** 2;
    return Math.max(4000, 25000 * areaRatio * fontRatio);
  };

  const estPages = useMemo(() => {
    if (flatItems.length === 0) return 0;
    if (layoutMode === 'normal') {
      return Math.max(1, Math.ceil(totalCharsFor(flatItems) / 3800));
    }
    if (compactScheme === 'multi-zone') return 1;
    if (compactScheme === 'per-subject-page') {
      const cap = pageCapacityAt(fontPt, marginMm, orientation);
      return subjectGroups.reduce((acc, g) => acc + Math.max(1, Math.ceil(totalCharsFor(g.items) / cap)), 0);
    }
    const cap = pageCapacityAt(fontPt, marginMm, orientation);
    return Math.max(1, Math.ceil(totalCharsFor(flatItems) / cap));
  }, [flatItems, subjectGroups, layoutMode, compactScheme, fontPt, marginMm, orientation, includeMnemonic, includeExplanation]);

  const handleAutoFitOnePage = () => {
    const chars = totalCharsFor(flatItems);
    const candidates: Array<{ f: number; c: number; m: number }> = [
      { f: 6, c: 3, m: 3 },
      { f: 5.5, c: 3, m: 2 },
      { f: 5, c: 4, m: 2 },
      { f: 4.5, c: 4, m: 2 },
      { f: 4, c: 5, m: 1.5 },
    ];
    for (const cand of candidates) {
      if (chars <= pageCapacityAt(cand.f, cand.m, orientation)) {
        setFontPt(cand.f);
        setCols(cand.c);
        setMarginMm(cand.m);
        return;
      }
    }
    setFontPt(4);
    setCols(5);
    setMarginMm(1.5);
  };

  const handleSchemeChange = (next: CompactScheme) => {
    setCompactScheme(next);
    if (next === 'single-sheet') {
      setSelectedSubjectIds([activeSubjectId]);
    } else if (selectedSubjectIds.length < 2 && subjects.length >= 2) {
      setSelectedSubjectIds(subjects.map((s) => s.id));
    }
    if (next === 'multi-zone' && zoneLayout === 'cols' && orientation === 'portrait') {
      setCols(2);
    }
  };

  const handleToggleSubject = (sid: string) => {
    if (compactScheme === 'single-sheet') {
      setSelectedSubjectIds([sid]);
      return;
    }
    setSelectedSubjectIds((prev) => {
      if (prev.includes(sid)) {
        return prev.length <= 1 ? prev : prev.filter((id) => id !== sid);
      }
      return [...prev, sid];
    });
  };

  const keyPointCount = useMemo(
    () => flatItems.filter((it) => it.question.isKeyPoint).length,
    [flatItems]
  );

  const toggleKind = (kind: QuestionKind) => {
    setEnabledKinds((prev) => ({ ...prev, [kind]: !prev[kind] }));
  };

  const handlePrint = () => {
    const existing = document.getElementById('borv-dynamic-page-style');
    if (existing) existing.remove();
    const styleEl = document.createElement('style');
    styleEl.id = 'borv-dynamic-page-style';
    const effMargin = layoutMode === 'compact' ? `${marginMm}mm` : '10mm';
    const effOrient = layoutMode === 'compact' ? orientation : 'portrait';
    styleEl.textContent = `@page { size: A4 ${effOrient}; margin: ${effMargin}; }`;
    document.head.appendChild(styleEl);

    document.body.classList.add('borv-printing');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('borv-printing');
        styleEl.remove();
      }, 900);
    }, 60);
  };

  if (!open) return null;

  const isCompact = layoutMode === 'compact';
  const scopeTitle =
    targetSubjects.length > 1
      ? `多科汇总（${targetSubjects.map((s) => s.shortName).join('/')}）`
      : targetSubjects[0]?.name || '题库';
  const printDate = new Date().toLocaleDateString('zh-CN');

  const compactStreamStyle: React.CSSProperties = {
    columnCount: cols,
    columnGap: '1.2mm',
    columnRule: colorMode === 'bw' ? '0.4pt solid #888' : '0.4pt solid #CBD5E1',
    fontSize: `${fontPt}pt`,
    lineHeight: 1.03,
    letterSpacing: '-0.035em',
  };

  const renderInlineItems = (list: FlatItem[], showSubjectTag: boolean) => {
    let lastSubId = '';
    return list.map((it) => {
      const showSub = showSubjectTag && it.subjectId !== lastSubId;
      lastSubId = it.subjectId;
      const q = it.question;
      const stem = compactTextInline(q.question);
      const ans = formatAnswerLine(q, true);
      const rhyme = includeMnemonic && q.mnemonic?.rhyme ? compactTextInline(q.mnemonic.rhyme) : '';
      const exp = includeExplanation && q.explanation ? compactTextInline(q.explanation) : '';
      const isKey = Boolean(q.isKeyPoint);

      const inner = (
        <>
          <span className={isKey ? 'bp-idx-star' : 'bp-idx'}>
            {isKey && <Star size="0.8em" className="inline-block" fill="currentColor" />}{it.localIndex}
          </span>
          <b className="bp-q">
            <MathText text={stem} highlightTraps />
          </b>
          :<span className="bp-a"><MathText text={ans} /></span>
          {rhyme && <span className="bp-rhyme">^{rhyme}</span>}
          {exp && <span className="bp-a">({exp})</span>}
        </>
      );

      return (
        <span key={`${it.subjectId}-${q.uid}`}>
          {showSub && <span className={`bp-sub bp-sub-${it.subjectColorIdx}`}>[{it.subjectShort}]</span>}
          {isKey ? <span className="bp-key-hl">{inner}</span> : inner}
        </span>
      );
    });
  };

  const renderZoneGrid = (isPrint: boolean) => {
    const count = Math.max(1, zoneGroups.length);
    const gridStyle: React.CSSProperties =
      zoneLayout === 'rows'
        ? { gridTemplateRows: `repeat(${count}, minmax(0, 1fr))` }
        : zoneLayout === 'cols'
        ? { gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }
        : {};
    const pageHeight =
      isPrint
        ? `${(orientation === 'portrait' ? 297 : 210) - marginMm * 2 - 1}mm`
        : orientation === 'landscape'
        ? '560px'
        : '880px';
    const bodyCols = zoneLayout === 'cols' ? Math.max(1, Math.min(2, cols - 1)) : cols;

    return (
      <div
        className={`borv-zone-grid ${zoneLayout === 'quad' ? 'borv-zone-quad' : ''}`}
        style={{ ...gridStyle, height: pageHeight }}
      >
        {zoneGroups.map((grp) => (
          <div key={grp.key} className="borv-zone-box">
            <div
              className="borv-zone-bar"
              style={{ background: colorMode === 'bw' ? '#111111' : grp.color }}
            >
              <span>{grp.title}</span>
              <span>{grp.items.length}题</span>
            </div>
            <div
              className="borv-zone-body"
              style={{
                columnCount: bodyCols,
                columnGap: '1mm',
                columnRule: colorMode === 'bw' ? '0.4pt solid #888' : '0.4pt solid #CBD5E1',
                fontSize: isPrint ? `${fontPt}pt` : `${fontPt * 1.4}px`,
                lineHeight: 1.03,
                letterSpacing: '-0.035em',
              }}
            >
              {grp.items.length > 0 ? renderInlineItems(grp.items, grp.key === '__emergency__') : '（无匹配题目）'}
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderNormalList = (list: FlatItem[]) =>
    list.map((it, idx) => {
      const q = it.question;
      const ans = formatAnswerLine(q, false);
      return (
        <article key={`${it.subjectId}-${q.uid}`} className="borv-print-item">
          <div style={{ fontWeight: 600 }}>
            <span>{idx + 1}. </span>
            {q.isKeyPoint && (
              <span
                style={{
                  marginRight: '4px',
                  fontSize: '7.5pt',
                  background: colorMode === 'bw' ? '#000' : '#DC2626',
                  color: colorMode === 'bw' ? '#FFF' : '#FEF08A',
                  padding: '0 4px',
                  borderRadius: '3px',
                }}
              >
                重点
              </span>
            )}
            <MathText text={q.question} highlightTraps />
          </div>
          {ans && (
            <div style={{ marginTop: '2px', color: colorMode === 'bw' ? '#000' : '#1D4ED8' }}>
              <strong>答：</strong>
              <MathText text={ans} className="whitespace-pre-line" />
            </div>
          )}
          {includeMnemonic && q.mnemonic?.rhyme && (
            <div style={{ marginTop: '1px', color: colorMode === 'bw' ? '#000' : '#047857' }}>
              <strong>口诀：</strong>
              {q.mnemonic.rhyme}
            </div>
          )}
          {includeExplanation && q.explanation && (
            <div style={{ marginTop: '1px', fontSize: '7.8pt', color: '#334155' }}>
              <strong>解析：</strong>
              <MathText text={q.explanation} className="whitespace-pre-line" />
            </div>
          )}
        </article>
      );
    });

  const renderCompactContent = (isPrint: boolean) => {
    if (compactScheme === 'multi-zone') return renderZoneGrid(isPrint);
    if (compactScheme === 'per-subject-page') {
      return subjectGroups.map((grp, gIdx) => (
        <div
          key={grp.key}
          className={gIdx > 0 ? (isPrint ? 'borv-page-break' : 'mt-6 pt-4 border-t-2 border-dashed border-slate-400') : ''}
          style={isPrint ? compactStreamStyle : { columnCount: cols, columnGap: '5px', columnRule: '0.5px solid #CBD5E1', fontSize: `${fontPt * 1.45}px`, lineHeight: 1.04, letterSpacing: '-0.03em' }}
        >
          {renderInlineItems(grp.items, true)}
        </div>
      ));
    }
    return renderInlineItems(flatItems, compactScheme === 'multi-flow' || targetSubjects.length > 1);
  };

  const printPortal = createPortal(
    <div
      className={`borv-print-sheet ${isCompact ? 'borv-print-compact' : 'borv-print-normal'} ${
        colorMode === 'bw' ? 'bp-bw' : ''
      }`}
      style={
        isCompact && (compactScheme === 'single-sheet' || compactScheme === 'multi-flow')
          ? compactStreamStyle
          : undefined
      }
      aria-hidden="true"
    >
      {!isCompact && (
        <div className="borv-print-header">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' }}>
            <strong style={{ fontSize: '12pt' }}>{scopeTitle} · A4 考前速记单</strong>
            <span style={{ fontSize: '8pt' }}>
              共 {flatItems.length} 题（重点 {keyPointCount}） · {printDate}
            </span>
          </div>
        </div>
      )}
      {isCompact ? renderCompactContent(true) : renderNormalList(flatItems)}
    </div>,
    document.body
  );

  return (
    <>
      {printPortal}
      <div className="borv-no-print fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
        <div
          className="fixed inset-0 bg-black/45 backdrop-blur-xs backdrop-saturate-150"
          onClick={onClose}
        />
        <div
          className="relative z-10 w-full max-w-[1200px] borv-glass overflow-hidden flex flex-col"
          style={{ background: 'var(--borv-glass-strong)', borderRadius: '26px', maxHeight: '92vh' }}
          role="dialog"
          aria-modal="true"
          aria-label="A4 考前打印预览与导出"
        >
          {/* Header */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b"
            style={{ borderColor: 'var(--borv-surface-hover)' }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[16px] font-bold tracking-tight m-0" style={{ color: 'var(--borv-ink)' }}>
                  A4 考前速记打印 / 导出 PDF
                </h2>
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-mono-tab font-semibold"
                  style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
                >
                  {flatItems.length} 题 · 预计 {estPages} 张 A4
                </span>
                {keyPointCount > 0 && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1"
                    style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' }}
                  >
                    <Star size={10} fill="currentColor" /> {keyPointCount} 重点
                  </span>
                )}
              </div>
              <p className="text-[11.5px] m-0 mt-0.5" style={{ color: 'var(--borv-ink-muted)' }}>
                打印弹窗请关闭「页眉和页脚」、勾选「背景图形」以保留彩色重点标注与分区色条
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isCompact && compactScheme !== 'multi-zone' && (
                <button
                  type="button"
                  onClick={handleAutoFitOnePage}
                  className="h-9 px-3 rounded-full text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  style={{ background: 'var(--borv-klein-soft)', color: 'var(--borv-klein-text)' }}
                >
                  <Sparkles size={13} /> 自动压进1张
                </button>
              )}
              <button
                type="button"
                onClick={handlePrint}
                disabled={flatItems.length === 0}
                className="h-9 px-4 rounded-full text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-transform active:scale-95"
                style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
              >
                <Printer size={15} /> 打印 / 导出 PDF
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
                aria-label="关闭"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* Left Controls */}
            <aside
              className="w-full lg:w-[310px] shrink-0 p-4 overflow-y-auto borv-scroll flex flex-col gap-3 border-b lg:border-b-0 lg:border-r"
              style={{ borderColor: 'var(--borv-surface-hover)' }}
            >
              {/* Layout Mode */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-full" style={{ background: 'var(--borv-surface-subtle)' }}>
                {([
                  ['compact', '极限紧凑版'],
                  ['normal', '正常易读版'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLayoutMode(key)}
                    className="py-1.5 rounded-full text-[12px] font-bold cursor-pointer"
                    style={{
                      background: layoutMode === key ? 'var(--borv-klein)' : 'transparent',
                      color: layoutMode === key ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* 4 Compact Printing Schemes */}
              {isCompact && (
                <div className="flex flex-col gap-1.5">
                  <div className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>紧凑排版方案</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([
                      ['single-sheet', '单科单纸'],
                      ['multi-flow', '多科单纸·合流'],
                      ['multi-zone', '一张多区·独立'],
                      ['per-subject-page', '多科分页·各1张'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSchemeChange(key)}
                        className="px-2 py-1.5 rounded-[12px] text-[11.5px] font-bold cursor-pointer"
                        style={{
                          background: compactScheme === key ? 'var(--borv-klein)' : 'var(--borv-surface-subtle)',
                          color: compactScheme === key ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Zone Layout Sub-Picker */}
              {isCompact && compactScheme === 'multi-zone' && (
                <div className="flex flex-col gap-1.5">
                  <div className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>分区切法</div>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      ['rows', '横向条带'],
                      ['cols', '竖向分栏'],
                      ['quad', '四象限折叠'],
                    ] as const).map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setZoneLayout(k)}
                        className="py-1 rounded-full text-[11px] font-bold cursor-pointer"
                        style={{
                          background: zoneLayout === k ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
                          color: zoneLayout === k ? '#0B0D14' : 'var(--borv-ink-secondary)',
                        }}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Subject Selector */}
              <div className="flex flex-col gap-1.5">
                <div className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>
                  {compactScheme === 'single-sheet' ? '选择科目' : '科目多选'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {subjects.map((s) => {
                    const active = selectedSubjectIds.includes(s.id);
                    const c = SUBJECT_BAR_COLORS[subjectColorMap[s.id] ?? 0];
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleToggleSubject(s.id)}
                        className="px-2.5 py-1 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        style={{
                          background: active ? c : 'var(--borv-surface-subtle)',
                          color: active ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                        }}
                      >
                        {active && <Check size={11} />}
                        {s.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Source Filter */}
              <div className="flex flex-col gap-1.5">
                <div className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>选题筛选</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ['all', '全部题目'],
                    ['keyPoint', '仅重点题'],
                    ['highRisk', '错题/蒙对'],
                    ['bookmarks', '收藏题'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSourceFilter(key)}
                      className="px-2.5 py-1.5 rounded-[12px] text-[12px] font-semibold cursor-pointer"
                      style={{
                        background: sourceFilter === key ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
                        color: sourceFilter === key ? '#0B0D14' : 'var(--borv-ink-secondary)',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Kind Filters */}
              <div className="flex flex-col gap-1.5">
                <div className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>题型多选</div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_KINDS.map(({ key, label }) => {
                    const active = enabledKinds[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleKind(key)}
                        className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        style={{
                          background: active ? 'var(--borv-klein-soft)' : 'var(--borv-surface-subtle)',
                          color: active ? 'var(--borv-klein-text)' : 'var(--borv-ink-muted)',
                        }}
                      >
                        {active && <Check size={11} />}
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Density Knobs */}
              {isCompact && (
                <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: 'var(--borv-surface-hover)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>方向</span>
                    <div className="flex gap-1">
                      {([['portrait', '纵向'], ['landscape', '横向']] as const).map(([k, l]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setOrientation(k)}
                          className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer"
                          style={{
                            background: orientation === k ? 'var(--borv-klein)' : 'var(--borv-surface-subtle)',
                            color: orientation === k ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                          }}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>边距</span>
                    <div className="flex gap-1">
                      {MARGIN_OPTIONS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMarginMm(m)}
                          className="px-2 py-1 rounded-full text-[11px] font-mono-tab font-bold cursor-pointer"
                          style={{
                            background: marginMm === m ? 'var(--borv-klein)' : 'var(--borv-surface-subtle)',
                            color: marginMm === m ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                          }}
                        >
                          {m}mm
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>分栏</span>
                    <div className="flex gap-1">
                      {COL_OPTIONS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCols(c)}
                          className="px-2 py-1 rounded-full text-[11px] font-mono-tab font-bold cursor-pointer"
                          style={{
                            background: cols === c ? 'var(--borv-klein)' : 'var(--borv-surface-subtle)',
                            color: cols === c ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                          }}
                        >
                          {c}栏
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>字号</span>
                    <div className="flex gap-1">
                      {FONT_OPTIONS.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFontPt(f)}
                          className="px-1.5 py-1 rounded-full text-[10.5px] font-mono-tab font-bold cursor-pointer"
                          style={{
                            background: fontPt === f ? 'var(--borv-klein)' : 'var(--borv-surface-subtle)',
                            color: fontPt === f ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                          }}
                        >
                          {f}pt
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Color & Content Toggles */}
              <div className="flex flex-wrap gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--borv-surface-hover)' }}>
                <button
                  type="button"
                  onClick={() => setColorMode((v) => (v === 'color' ? 'bw' : 'color'))}
                  className="px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer"
                  style={{
                    background: colorMode === 'color' ? 'var(--borv-klein-soft)' : 'var(--borv-surface-subtle)',
                    color: colorMode === 'color' ? 'var(--borv-klein-text)' : 'var(--borv-ink-secondary)',
                  }}
                >
                  {colorMode === 'color' ? '彩色区分' : '黑白省墨'}
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeMnemonic((v) => !v)}
                  className="px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer"
                  style={{
                    background: includeMnemonic ? 'var(--borv-emerald-soft)' : 'var(--borv-surface-subtle)',
                    color: includeMnemonic ? 'var(--borv-emerald-text)' : 'var(--borv-ink-muted)',
                  }}
                >
                  口诀
                </button>
                <button
                  type="button"
                  onClick={() => setPinKeyPoints((v) => !v)}
                  className="px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer"
                  style={{
                    background: pinKeyPoints ? 'var(--borv-amber-soft)' : 'var(--borv-surface-subtle)',
                    color: pinKeyPoints ? 'var(--borv-amber-text)' : 'var(--borv-ink-muted)',
                  }}
                >
                  重点置顶
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeExplanation((v) => !v)}
                  className="px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer"
                  style={{
                    background: includeExplanation ? 'var(--borv-klein-soft)' : 'var(--borv-surface-subtle)',
                    color: includeExplanation ? 'var(--borv-klein-text)' : 'var(--borv-ink-muted)',
                  }}
                >
                  含解析
                </button>
              </div>
            </aside>

            {/* Right True-Scale A4 Live Preview */}
            <div className="flex-1 min-h-0 overflow-y-auto borv-scroll p-4 flex justify-center items-start bg-slate-200/60">
              {flatItems.length === 0 ? (
                <div className="py-16 text-[13.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
                  当前筛选条件下没有题目，请调整选题范围或题型。
                </div>
              ) : (
                <div
                  className={`bg-white shadow-xl text-black ${isCompact ? 'borv-preview-compact' : ''} ${
                    colorMode === 'bw' ? 'bp-bw' : ''
                  }`}
                  style={{
                    width: isCompact && orientation === 'landscape' ? 'min(100%, 820px)' : 'min(100%, 640px)',
                    minHeight: isCompact && orientation === 'landscape' ? '580px' : '905px',
                    padding: isCompact ? `${marginMm * 2.4}px` : '22px',
                    ...(isCompact && (compactScheme === 'single-sheet' || compactScheme === 'multi-flow')
                      ? {
                          columnCount: cols,
                          columnGap: '5px',
                          columnRule: colorMode === 'bw' ? '0.5px solid #888' : '0.5px solid #CBD5E1',
                          fontSize: `${fontPt * 1.45}px`,
                          lineHeight: 1.04,
                          letterSpacing: '-0.03em',
                        }
                      : isCompact
                      ? {}
                      : {
                          columnCount: 2,
                          columnGap: '16px',
                          columnRule: '0.5px solid #CBD5E1',
                          fontSize: '11px',
                          lineHeight: 1.4,
                        }),
                  }}
                >
                  {!isCompact && (
                    <div
                      style={{
                        columnSpan: 'all',
                        marginBottom: '10px',
                        paddingBottom: '5px',
                        borderBottom: '1.5px solid #000',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                      }}
                    >
                      <strong style={{ fontSize: '13.5px' }}>{scopeTitle} · A4 速记单</strong>
                      <span style={{ fontSize: '10px', color: '#475569' }}>共 {flatItems.length} 题</span>
                    </div>
                  )}
                  {isCompact ? renderCompactContent(false) : renderNormalList(flatItems)}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
