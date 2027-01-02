import { containsEmojiInContent, EMOJI_VALIDATION_MESSAGE } from '../utils/emoji';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import rawSubjects from '../data/subjects.json';
import type { Question, QuestionKind, SubjectBank } from '../types/quiz';
import { MathText } from '../components/MathText';
import { adminApi, KIND_LABELS, type AdminWrongRankItem } from './adminApi';

interface AdminBankManagerProps {
  subjects: SubjectBank[];
  bankVersion: number;
  hasOverride: boolean;
  wrongItems: AdminWrongRankItem[];
  initialEdit?: { subjectId: string; uid: string } | null;
  onClearInitialEdit: () => void;
  onSaved: (subjects: SubjectBank[], version: number, hasOverride: boolean) => void;
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function AdminBankManager({
  subjects,
  bankVersion,
  hasOverride,
  wrongItems,
  initialEdit,
  onClearInitialEdit,
  onSaved,
}: AdminBankManagerProps) {
  const [draft, setDraft] = useState<SubjectBank[]>(() => JSON.parse(JSON.stringify(subjects)) as SubjectBank[]);
  const [activeSubjectId, setActiveSubjectId] = useState<string>(subjects[0]?.id || '');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [keyword, setKeyword] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<{ subjectId: string; q: Question; isNew: boolean } | null>(null);
  const [optionsText, setOptionsText] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!dirty) {
      setDraft(JSON.parse(JSON.stringify(subjects)) as SubjectBank[]);
    }
  }, [subjects, dirty]);

  const wrongLookup = useMemo(() => {
    const map = new Map<string, AdminWrongRankItem>();
    for (const item of wrongItems) map.set(`${item.subjectId}::${item.uid}`, item);
    return map;
  }, [wrongItems]);

  const openEditor = (subjectId: string, q: Question, isNew = false) => {
    setEditing({ subjectId, q: JSON.parse(JSON.stringify(q)) as Question, isNew });
    if (q.options) {
      setOptionsText(
        Object.entries(q.options)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n')
      );
    } else {
      setOptionsText('');
    }
  };

  useEffect(() => {
    if (!initialEdit) return;
    const sub = draft.find((s) => s.id === initialEdit.subjectId);
    const q = sub?.questions.find((x) => x.uid === initialEdit.uid);
    if (sub && q) {
      setActiveSubjectId(sub.id);
      openEditor(sub.id, q, false);
    }
    onClearInitialEdit();
  }, [initialEdit, draft, onClearInitialEdit]);

  const activeSubject = draft.find((s) => s.id === activeSubjectId) || draft[0];
  const filteredQuestions = useMemo(() => {
    if (!activeSubject) return [];
    const kw = keyword.trim().toLowerCase();
    return activeSubject.questions.filter((q) => {
      if (kindFilter !== 'all' && q.kind !== kindFilter) return false;
      if (kw) {
        const hay = `${q.question} ${q.answer} ${q.uid} ${q.section || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [activeSubject, kindFilter, keyword]);

  const handleAddQuestion = () => {
    if (!activeSubject) return;
    const nextId = activeSubject.questions.reduce((m, q) => Math.max(m, q.id || 0), 0) + 1;
    const newQ: Question = {
      uid: makeUid(activeSubject.id),
      id: nextId,
      section: activeSubject.sections[0] || '新增题目',
      kind: 'single',
      typeLabel: '单选题',
      question: '',
      options: { A: '', B: '', C: '', D: '' },
      answer: 'A',
      explanation: '',
    };
    openEditor(activeSubject.id, newQ, true);
  };

  const handleApplyEdit = () => {
    if (!editing) return;
    const q = { ...editing.q };
    if (!q.question.trim()) {
      toast.error('题干不能为空');
      return;
    }
    if (!q.answer.trim()) {
      toast.error('答案不能为空');
      return;
    }
    q.typeLabel = KIND_LABELS[q.kind] || q.typeLabel;
    if (q.kind === 'single' || q.kind === 'multiple') {
      const parsedOpts: Record<string, string> = {};
      for (const line of optionsText.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Fa-f])\s*[:：.、]\s*(.+)$/);
        if (m) parsedOpts[m[1].toUpperCase()] = m[2].trim();
      }
      if (Object.keys(parsedOpts).length < 2) {
        toast.error('选择题请至少填 2 个选项（格式如 A: 选项内容）');
        return;
      }
      q.options = parsedOpts;
    } else {
      delete q.options;
    }

    setDraft((prev) =>
      prev.map((s) => {
        if (s.id !== editing.subjectId) return s;
        const exists = s.questions.some((x) => x.uid === q.uid);
        return {
          ...s,
          questions: exists ? s.questions.map((x) => (x.uid === q.uid ? q : x)) : [...s.questions, q],
        };
      })
    );
    setDirty(true);
    setEditing(null);
    toast.success(editing.isNew ? '已加入草稿，记得点「保存并全站生效」' : '已修改草稿，记得点「保存并全站生效」');
  };

  const handleDeleteQuestion = (subjectId: string, uid: string) => {
    if (!window.confirm('确定删除这道题吗？删除后需点击「保存并全站生效」才会同步到前台。')) return;
    setDraft((prev) =>
      prev.map((s) => (s.id === subjectId ? { ...s, questions: s.questions.filter((q) => q.uid !== uid) } : s))
    );
    setDirty(true);
  };

  const handleSaveCloud = async () => {
    setSaving(true);
    try {
      if (containsEmojiInContent(draft)) throw new Error(EMOJI_VALIDATION_MESSAGE);
      const res = await adminApi.saveBank(draft);
      setDirty(false);
      onSaved(draft, res.version, true);
      toast.success(`已保存云端题库 v${res.version}，所有用户刷新即可看到最新题目`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (!window.confirm('确定恢复为默认内置题库吗？所有云端修订将被清除。')) return;
    setSaving(true);
    try {
      await adminApi.resetBank();
      const base = JSON.parse(JSON.stringify(rawSubjects)) as SubjectBank[];
      setDraft(base);
      setDirty(false);
      onSaved(base, 0, false);
      toast.success('已恢复为默认题库');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '恢复失败');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tiku-bank-v${bankVersion}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        toast.error('JSON 文件必须是科目数组');
        return;
      }
      setDraft(parsed as SubjectBank[]);
      setActiveSubjectId((parsed[0] as SubjectBank).id || '');
      setDirty(true);
      toast.success('已载入 JSON 草稿，请核对后点击「保存并全站生效」');
    } catch {
      toast.error('JSON 解析失败');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Top Action Card */}
      <section
        className="p-5 flex flex-wrap items-center justify-between gap-3"
        style={{
          background: 'var(--admin-card)',
          borderRadius: '24px',
          border: '1px solid var(--admin-border)',
          boxShadow: 'var(--admin-shadow)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className="px-3 py-1 rounded-full text-[12px] font-bold"
            style={{
              background: hasOverride ? 'rgba(29,91,255,0.12)' : 'var(--admin-subtle)',
              color: hasOverride ? 'var(--admin-link, #1D5BFF)' : 'var(--borv-ink-secondary)',
            }}
          >
            {hasOverride ? `云端修订版 v${bankVersion}` : '默认内置题库'}
          </span>
          {dirty && (
            <span className="px-3 py-1 rounded-full text-[12px] font-bold" style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' }}>
              有未保存的改动
            </span>
          )}
          <span className="text-[12.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
            保留原题编号不丢用户进度
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInputRef} type="file" accept="application/json" className="hidden" onChange={handleImportJson} />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-full text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
          >
            <Upload size={14} /> 导入
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="px-3.5 py-2 rounded-full text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
          >
            <Download size={14} /> 导出
          </button>
          {hasOverride && (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetDefault}
              className="px-3.5 py-2 rounded-full text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
            >
              <RotateCcw size={14} /> 恢复默认
            </button>
          )}
          <button
            type="button"
            disabled={saving || !dirty}
            onClick={handleSaveCloud}
            className="px-4 py-2 rounded-full text-[12.5px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            style={{ background: '#1D5BFF' }}
          >
            <Save size={14} /> {saving ? '保存中…' : '保存并全站生效'}
          </button>
        </div>
      </section>

      {/* Main Browser Card */}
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
          <div className="flex flex-wrap items-center gap-1.5">
            {draft.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSubjectId(s.id)}
                className="px-3.5 py-1.5 rounded-full text-[12.5px] font-bold cursor-pointer transition-colors"
                style={{
                  background: activeSubject?.id === s.id ? 'var(--admin-blue-grad)' : 'var(--admin-subtle)',
                  color: activeSubject?.id === s.id ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                  boxShadow: activeSubject?.id === s.id ? 'var(--admin-blue-glow)' : 'none',
                }}
              >
                {s.shortName || s.name} ({s.questions.length})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              className="px-3 py-2 rounded-full text-[12.5px] font-semibold outline-none cursor-pointer"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
            >
              <option value="all">全部题型</option>
              {Object.entries(KIND_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--borv-ink-muted)' }} />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜题干/答案/编号…"
                className="pl-8 pr-3 py-2 rounded-full text-[12.5px] outline-none w-[190px]"
                style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
              />
            </div>
            <button
              type="button"
              onClick={handleAddQuestion}
              className="px-3.5 py-2 rounded-full text-[12.5px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
              style={{ background: 'var(--borv-emerald)' }}
            >
              <Plus size={14} /> 新增题目
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 max-h-[60vh] overflow-y-auto borv-scroll pr-1">
          {filteredQuestions.slice(0, 150).map((q) => {
            const wStat = activeSubject ? wrongLookup.get(`${activeSubject.id}::${q.uid}`) : undefined;
            return (
              <div
                key={q.uid}
                className="p-3.5 rounded-[18px] flex items-center gap-3"
                style={{ background: 'var(--admin-subtle)' }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] mb-1" style={{ color: 'var(--borv-ink-muted)' }}>
                    <span className="font-mono-tab font-bold">#{q.id}</span>
                    <span>{KIND_LABELS[q.kind] || q.kind}</span>
                    {q.isKeyPoint && (
                      <span
                        className="px-1.5 py-0.5 rounded-full inline-flex items-center gap-0.5 font-bold"
                        style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' }}
                      >
                        <Star size={10} fill="currentColor" /> 重点
                      </span>
                    )}
                    {q.mnemonic?.rhyme && (
                      <span className="px-1.5 py-0.5 rounded-full" style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald-text)' }}>
                        含口诀
                      </span>
                    )}
                    {wStat && (
                      <span className="px-1.5 py-0.5 rounded-full font-mono-tab font-bold" style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}>
                        错误率 {wStat.errorRate}% ({wStat.wrongUsers}/{wStat.attemptedUsers}人)
                      </span>
                    )}
                  </div>
                  <div className="text-[13px] font-medium line-clamp-2" style={{ color: 'var(--borv-ink)' }}>
                    {q.question}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => activeSubject && openEditor(activeSubject.id, q, false)}
                    className="px-3 py-1.5 rounded-full text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    style={{ background: 'rgba(29,91,255,0.12)', color: 'var(--admin-link, #1D5BFF)' }}
                  >
                    <Pencil size={12} /> 编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => activeSubject && handleDeleteQuestion(activeSubject.id, q.uid)}
                    className="p-1.5 rounded-full cursor-pointer"
                    style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                    title="删除题目"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
          {filteredQuestions.length > 150 && (
            <div className="text-center py-2 text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
              已展示前 150 条（共 {filteredQuestions.length} 条），请使用关键词筛选精确定位。
            </div>
          )}
        </div>
      </section>

      {/* Question Editor Modal with Live KaTeX Preview */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(11,13,20,0.45)', backdropFilter: 'blur(6px) saturate(140%)', WebkitBackdropFilter: 'blur(6px) saturate(140%)' }}
          onClick={() => setEditing(null)}
        >
          <div
            className="w-full max-w-[960px] max-h-[90vh] overflow-y-auto borv-scroll p-6 flex flex-col gap-4"
            style={{
              background: 'var(--admin-card)',
              borderRadius: '28px',
              border: '1px solid var(--admin-border)',
              boxShadow: 'var(--admin-shadow)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[18px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
                {editing.isNew ? '新增题目' : `编辑题目 #${editing.q.id}`}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing({ ...editing, q: { ...editing.q, isKeyPoint: !editing.q.isKeyPoint } })}
                  className="px-3 py-1.5 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{
                    background: editing.q.isKeyPoint ? 'var(--borv-amber-soft)' : 'var(--admin-subtle)',
                    color: editing.q.isKeyPoint ? 'var(--borv-amber-text)' : 'var(--borv-ink-secondary)',
                  }}
                >
                  <Star size={13} fill={editing.q.isKeyPoint ? 'currentColor' : 'none'} />
                  {editing.q.isKeyPoint ? '已标重点' : '标为重点'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                  style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Left Form */}
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1 text-[12px] font-semibold" style={{ color: 'var(--borv-ink-secondary)' }}>
                    题型
                    <select
                      value={editing.q.kind}
                      onChange={(e) => setEditing({ ...editing, q: { ...editing.q, kind: e.target.value as QuestionKind } })}
                      className="px-3 py-2 rounded-[12px] text-[13px] outline-none"
                      style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
                    >
                      {Object.entries(KIND_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[12px] font-semibold" style={{ color: 'var(--borv-ink-secondary)' }}>
                    所属章节
                    <input
                      value={editing.q.section}
                      onChange={(e) => setEditing({ ...editing, q: { ...editing.q, section: e.target.value } })}
                      className="px-3 py-2 rounded-[12px] text-[13px] outline-none"
                      style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-[12px] font-semibold" style={{ color: 'var(--borv-ink-secondary)' }}>
                  题干（支持 LaTeX 公式 `$...$` 与 `$$...$$`）
                  <textarea
                    rows={4}
                    value={editing.q.question}
                    onChange={(e) => setEditing({ ...editing, q: { ...editing.q, question: e.target.value } })}
                    className="px-3 py-2 rounded-[12px] text-[13px] outline-none resize-y"
                    style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
                  />
                </label>

                {(editing.q.kind === 'single' || editing.q.kind === 'multiple') && (
                  <label className="flex flex-col gap-1 text-[12px] font-semibold" style={{ color: 'var(--borv-ink-secondary)' }}>
                    选项（每行一个，格式如 `A: 选项内容`）
                    <textarea
                      rows={4}
                      value={optionsText}
                      onChange={(e) => setOptionsText(e.target.value)}
                      className="px-3 py-2 rounded-[12px] text-[13px] font-mono outline-none resize-y"
                      style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
                    />
                  </label>
                )}

                <label className="flex flex-col gap-1 text-[12px] font-semibold" style={{ color: 'var(--borv-ink-secondary)' }}>
                  标准答案
                  <textarea
                    rows={2}
                    value={editing.q.answer}
                    onChange={(e) => setEditing({ ...editing, q: { ...editing.q, answer: e.target.value } })}
                    className="px-3 py-2 rounded-[12px] text-[13px] outline-none resize-y"
                    style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
                  />
                </label>

                <label className="flex flex-col gap-1 text-[12px] font-semibold" style={{ color: 'var(--borv-ink-secondary)' }}>
                  解析说明（选填）
                  <textarea
                    rows={3}
                    value={editing.q.explanation || ''}
                    onChange={(e) => setEditing({ ...editing, q: { ...editing.q, explanation: e.target.value } })}
                    className="px-3 py-2 rounded-[12px] text-[13px] outline-none resize-y"
                    style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
                  />
                </label>

                <label className="flex flex-col gap-1 text-[12px] font-semibold" style={{ color: 'var(--borv-ink-secondary)' }}>
                  速记口诀（选填）
                  <input
                    value={editing.q.mnemonic?.rhyme || ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        q: {
                          ...editing.q,
                          mnemonic: e.target.value
                            ? { rhyme: e.target.value, keywords: editing.q.mnemonic?.keywords || [] }
                            : undefined,
                        },
                      })
                    }
                    className="px-3 py-2 rounded-[12px] text-[13px] outline-none"
                    style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
                  />
                </label>
              </div>

              {/* Right Live Preview */}
              <div className="p-4 rounded-[20px] flex flex-col gap-3" style={{ background: 'var(--admin-subtle)' }}>
                <div className="text-[12px] font-bold" style={{ color: 'var(--borv-ink-muted)' }}>
                  实时排版与公式预览
                </div>
                <div className="text-[14.5px] font-semibold leading-relaxed" style={{ color: 'var(--borv-ink)' }}>
                  <MathText text={editing.q.question || '（题干预览）'} />
                </div>
                <div className="pt-2 text-[13px]" style={{ borderTop: '1px solid var(--admin-border)', color: 'var(--borv-emerald-text)' }}>
                  <strong>答案：</strong>
                  <MathText text={editing.q.answer || '（答案预览）'} />
                </div>
                {editing.q.explanation && (
                  <div className="text-[12.5px] leading-relaxed" style={{ color: 'var(--borv-ink-secondary)' }}>
                    <strong>解析：</strong>
                    <MathText text={editing.q.explanation} />
                  </div>
                )}
                {editing.q.mnemonic?.rhyme && (
                  <div className="px-3 py-2 rounded-[12px] text-[12.5px]" style={{ background: 'var(--borv-emerald-soft)', color: 'var(--borv-emerald-text)' }}>
                    口诀：{editing.q.mnemonic.rhyme}
                  </div>
                )}
                <div className="mt-auto text-[11px] font-mono-tab" style={{ color: 'var(--borv-ink-muted)' }}>
                  固定编号（请勿改动）：{editing.q.uid}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-full text-[13px] font-bold cursor-pointer"
                style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleApplyEdit}
                className="px-5 py-2 rounded-full text-[13px] font-bold text-white cursor-pointer"
                style={{ background: '#1D5BFF' }}
              >
                应用到草稿
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
