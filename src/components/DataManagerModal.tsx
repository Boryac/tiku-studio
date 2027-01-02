import { useMemo, useState } from 'react';
import { containsEmoji, containsEmojiInContent, EMOJI_VALIDATION_MESSAGE } from '../utils/emoji';
import { motion, AnimatePresence } from 'motion/react';
import { Download, FileText, RotateCcw, Upload, X, FilePlus2, Trash2 } from 'lucide-react';
import type { SubjectBank } from '../types/quiz';
import { parseMarkdownToSubjectBank } from '../utils/markdownImporter';

interface DataManagerModalProps {
  open: boolean;
  onClose: () => void;
  activeSubject: SubjectBank;
  onExport: () => void;
  onImportProgress: (text: string) => { ok: boolean; msg: string };
  onImportSubject: (text: string, name: string) => { ok: boolean; msg: string; id?: string };
  onClearAnswers: (id: string, keepBookmarks: boolean) => void;
  onResetSubject: (id: string) => void;
  onRemoveCustom: (id: string) => void;
}

export function DataManagerModal({
  open,
  onClose,
  activeSubject,
  onExport,
  onImportProgress,
  onImportSubject,
  onClearAnswers,
  onResetSubject,
  onRemoveCustom,
}: DataManagerModalProps) {
  const [notice, setNotice] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [activeTab, setActiveTab] = useState<'backup' | 'markdown'>('backup');
  const [mdTitle, setMdTitle] = useState('');
  const [mdContent, setMdContent] = useState('');

  const parsedMd = useMemo(() => {
    if (!mdContent.trim()) return null;
    return parseMarkdownToSubjectBank(mdContent, mdTitle.trim() || 'Markdown 题库');
  }, [mdContent, mdTitle]);

  const readFile = (file: File, cb: (text: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => cb(String(reader.result || ''));
    reader.readAsText(file, 'utf-8');
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100%-32px)] max-w-[440px] borv-glass p-6 flex flex-col gap-4"
            style={{ background: 'var(--borv-glass-strong)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-bold m-0">进度备份与题库管理</h3>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)' }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('backup')}
                className="px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer"
                style={
                  activeTab === 'backup'
                    ? { background: '#0000FF', color: '#FFFFFF' }
                    : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                }
              >
                备份与重置
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('markdown')}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer"
                style={
                  activeTab === 'markdown'
                    ? { background: '#0000FF', color: '#FFFFFF' }
                    : { background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }
                }
              >
                <FileText size={13} /> Markdown 导题
              </button>
            </div>

            {notice && (
              <div
                className="px-3.5 py-2.5 rounded-[14px] text-[13px] font-medium"
                style={{
                  background: notice.ok ? 'var(--borv-emerald-soft)' : 'var(--borv-coral-soft)',
                  color: notice.ok ? 'var(--borv-emerald-text)' : 'var(--borv-coral-text)',
                }}
              >
                {notice.msg}
              </div>
            )}

            {activeTab === 'markdown' ? (
              <div className="flex flex-col gap-3">
                <input
                  type="text"
                  value={mdTitle}
                  onChange={(e) => {
                    if (containsEmoji(e.target.value)) { setNotice({ ok: false, msg: EMOJI_VALIDATION_MESSAGE }); return; }
                    setMdTitle(e.target.value);
                  }}
                  placeholder="新科目名称（如：操作系统笔记）"
                  className="h-9 px-3.5 rounded-full text-[13px] border outline-none"
                  style={{
                    background: 'var(--borv-surface-subtle)',
                    borderColor: 'var(--borv-surface-hover)',
                    color: 'var(--borv-ink)',
                  }}
                />
                <textarea
                  rows={7}
                  value={mdContent}
                  onChange={(e) => {
                    if (containsEmoji(e.target.value)) { setNotice({ ok: false, msg: EMOJI_VALIDATION_MESSAGE }); return; }
                    setMdContent(e.target.value);
                  }}
                  placeholder={'# 第一章\n- 什么是自注意力？ #card\n  通过 $$Q,K,V$$ 计算权重...\n- {{cloze 残差连接 \\\\ 缓解梯度消失}}'}
                  className="w-full p-3 rounded-[18px] text-[12.5px] font-mono-tab border outline-none resize-y"
                  style={{
                    background: 'var(--borv-surface-subtle)',
                    borderColor: 'var(--borv-surface-hover)',
                    color: 'var(--borv-ink)',
                  }}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-mono-tab" style={{ color: 'var(--borv-ink-muted)' }}>
                    已解析 {parsedMd?.questions.length ?? 0} 题
                  </span>
                  <button
                    type="button"
                    disabled={!parsedMd || parsedMd.questions.length === 0}
                    onClick={() => {
                      if (!parsedMd || parsedMd.questions.length === 0) return;
                      const res = onImportSubject(JSON.stringify(parsedMd), `${parsedMd.name}.json`);
                      setNotice(res);
                      if (res.ok) {
                        setMdContent('');
                        setMdTitle('');
                      }
                    }}
                    className="px-5 h-9 rounded-full text-[13px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{ background: '#D8FF2B', color: '#0B0D14' }}
                  >
                    导入为新科目
                  </button>
                </div>
              </div>
            ) : (
              <>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => {
                  onExport();
                  setNotice({ ok: true, msg: '已导出全部科目进度备份 JSON' });
                }}
                className="py-3 px-4 rounded-[18px] text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                style={{ background: 'var(--borv-klein)', color: '#FFFFFF' }}
              >
                <Download size={16} /> 导出进度
              </button>

              <label
                className="py-3 px-4 rounded-[18px] text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
              >
                <Upload size={16} /> 导入进度
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readFile(f, (text) => setNotice(onImportProgress(text)));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <label
              className="py-3 px-4 rounded-[18px] text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
              style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
            >
              <FilePlus2 size={16} /> 导入新科目 JSON 题库
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) readFile(f, (text) => {
                    try {
                      if (containsEmoji(f.name) || containsEmojiInContent(JSON.parse(text))) {
                        setNotice({ ok: false, msg: EMOJI_VALIDATION_MESSAGE });
                        return;
                      }
                    } catch { /* The import handler reports invalid JSON. */ }
                    setNotice(onImportSubject(text, f.name));
                  });
                  e.target.value = '';
                }}
              />
            </label>

            <div className="pt-3 border-t flex flex-col gap-2" style={{ borderColor: 'var(--borv-surface-hover)' }}>
              <div className="text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
                当前科目：<strong>{activeSubject.name}</strong>
              </div>
              {!confirmReset ? (
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => {
                      onClearAnswers(activeSubject.id, true);
                      setNotice({ ok: true, msg: `已清空「${activeSubject.name}」做题记录（保留收藏），可开始二刷` });
                    }}
                    className="py-2.5 px-4 rounded-full text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                    style={{ background: 'var(--borv-lime)', color: '#0B0D14' }}
                  >
                    <RotateCcw size={15} /> 仅清空做题记录（保留收藏，二刷推荐）
                  </button>
                  <button
                    onClick={() => setConfirmReset(true)}
                    className="py-2.5 px-4 rounded-full text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                  >
                    <RotateCcw size={15} /> 全部重置（含收藏与模考记录）
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      onResetSubject(activeSubject.id);
                      setConfirmReset(false);
                      setNotice({ ok: true, msg: `已重置「${activeSubject.name}」全部记录` });
                    }}
                    className="flex-1 py-2.5 rounded-full text-[13px] font-bold text-white cursor-pointer"
                    style={{ background: 'var(--borv-coral)' }}
                  >
                    确认重置
                  </button>
                  <button
                    onClick={() => setConfirmReset(false)}
                    className="flex-1 py-2.5 rounded-full text-[13px] font-semibold cursor-pointer"
                    style={{ background: 'var(--borv-surface-subtle)' }}
                  >
                    取消
                  </button>
                </div>
              )}

              {activeSubject.isCustom && (
                <button
                  onClick={() => {
                    onRemoveCustom(activeSubject.id);
                    onClose();
                  }}
                  className="py-2 px-4 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-coral-text)' }}
                >
                  <Trash2 size={14} /> 删除此自定义科目
                </button>
              )}
            </div>
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
