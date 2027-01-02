import { useEffect, useMemo, useState } from 'react';
import { Command } from 'cmdk';
import Fuse from 'fuse.js';
import { Search, X } from 'lucide-react';
import type { Question, SubjectBank } from '../types/quiz';

interface SearchEntry {
  subjectId: string;
  subjectName: string;
  subjectShort: string;
  accentColor: string;
  question: Question;
  optionsText: string;
}

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  subjects: SubjectBank[];
  onSelect: (subjectId: string, uid: string) => void;
}

export function SearchModal({ open, onClose, subjects, onSelect }: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSubjectFilter('all');
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (open) onClose();
      } else if (e.key === 'Escape' && open) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const entries = useMemo<SearchEntry[]>(() => {
    const out: SearchEntry[] = [];
    for (const s of subjects) {
      for (const q of s.questions) {
        out.push({
          subjectId: s.id,
          subjectName: s.name,
          subjectShort: s.shortName,
          accentColor: s.accentColor,
          question: q,
          optionsText: q.options ? Object.values(q.options).join(' ') : '',
        });
      }
    }
    return out;
  }, [subjects]);

  const fuse = useMemo(
    () =>
      new Fuse(entries, {
        keys: [
          { name: 'question.question', weight: 0.55 },
          { name: 'optionsText', weight: 0.2 },
          { name: 'question.answer', weight: 0.15 },
          { name: 'question.explanation', weight: 0.1 },
        ],
        threshold: 0.36,
        ignoreLocation: true,
        minMatchCharLength: 1,
      }),
    [entries]
  );

  const results = useMemo(() => {
    const pool = subjectFilter === 'all' ? entries : entries.filter((e) => e.subjectId === subjectFilter);
    if (!query.trim()) return pool.slice(0, 24);
    const hits = fuse.search(query.trim()).map((h) => h.item);
    return (subjectFilter === 'all' ? hits : hits.filter((e) => e.subjectId === subjectFilter)).slice(0, 30);
  }, [query, subjectFilter, entries, fuse]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
        onClick={onClose}
      />
      <div
        className="relative z-10 w-full max-w-[600px] borv-glass overflow-hidden flex flex-col"
        style={{ background: 'var(--borv-glass-strong)', borderRadius: '28px', maxHeight: '76vh' }}
      >
        <Command shouldFilter={false} className="flex flex-col h-full">
          <div
            className="flex items-center gap-3 px-4 py-3.5 border-b"
            style={{ borderColor: 'var(--borv-surface-hover)' }}
          >
            <Search size={18} style={{ color: 'var(--borv-klein-text)' }} className="shrink-0" />
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="搜索全部科目题干、选项、答案或解析…"
              className="flex-1 bg-transparent border-none outline-none text-[15px]"
              style={{ color: 'var(--borv-ink)' }}
            />
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
            >
              <X size={15} />
            </button>
          </div>

          <div
            className="px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b"
            style={{ borderColor: 'var(--borv-surface-hover)' }}
          >
            <button
              type="button"
              onClick={() => setSubjectFilter('all')}
              className="px-3 py-1 rounded-full text-[11.5px] font-bold cursor-pointer shrink-0"
              style={{
                background: subjectFilter === 'all' ? 'var(--borv-lime)' : 'var(--borv-surface-subtle)',
                color: subjectFilter === 'all' ? '#0B0D14' : 'var(--borv-ink-secondary)',
              }}
            >
              全部 ({entries.length})
            </button>
            {subjects.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setSubjectFilter(sub.id)}
                className="px-3 py-1 rounded-full text-[11.5px] font-bold cursor-pointer shrink-0"
                style={{
                  background: subjectFilter === sub.id ? sub.accentColor : 'var(--borv-surface-subtle)',
                  color: subjectFilter === sub.id ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                }}
              >
                {sub.shortName} ({sub.questions.length})
              </button>
            ))}
          </div>

          <Command.List className="overflow-y-auto borv-scroll p-2.5 flex flex-col gap-1 max-h-[52vh]">
            {results.length === 0 && (
              <Command.Empty className="py-10 text-center text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>
                未找到匹配的题目，换个关键词试试
              </Command.Empty>
            )}
            {results.map((item) => (
              <Command.Item
                key={item.question.uid}
                value={item.question.uid}
                onSelect={() => {
                  onSelect(item.subjectId, item.question.uid);
                  onClose();
                }}
                className="px-3.5 py-2.5 rounded-[16px] flex flex-col gap-1 cursor-pointer transition-colors data-[selected=true]:bg-[#0000FF]/10"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white shrink-0"
                    style={{ background: item.accentColor }}
                  >
                    {item.subjectShort}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                    style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
                  >
                    {item.question.typeLabel}
                  </span>
                  <span className="text-[11px] font-mono-tab" style={{ color: 'var(--borv-ink-muted)' }}>
                    #{item.question.id}
                  </span>
                </div>
                <div className="text-[13.5px] font-medium leading-snug line-clamp-2" style={{ color: 'var(--borv-ink)' }}>
                  {item.question.question}
                </div>
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
