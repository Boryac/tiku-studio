import { useMemo } from 'react';
import katex from 'katex';
import { stripEmoji } from '../utils/emoji';

interface MathTextProps {
  text: string;
  className?: string;
  highlightTraps?: boolean;
}

const MATH_PATTERN = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;
const TRAP_PATTERN = /(不属于|不正确|错误的是|并非|唯一|必须|只能|一定|总是|从不|非线性|线性)/g;
const PSEUDO_MATH_PATTERN =
  /(?<![A-Za-z0-9_])([A-Za-zα-ωΑ-Ωδψσπλ](?:_\{[^{}\n]+\}|_[0-9a-zA-Z]|\^\{[^{}\n]+\}|\^[0-9])+)(?![A-Za-z0-9_])/g;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isDisplayDelimiter(part: string): boolean {
  return (
    (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) ||
    (part.startsWith('\\[') && part.endsWith('\\]') && part.length > 4)
  );
}

function isInlineDelimiter(part: string): boolean {
  return (
    (part.startsWith('$') && part.endsWith('$') && part.length > 2) ||
    (part.startsWith('\\(') && part.endsWith('\\)') && part.length > 4)
  );
}

function stripDelimiters(part: string): string {
  if (part.startsWith('$$') && part.endsWith('$$')) return part.slice(2, -2);
  if (part.startsWith('\\[') && part.endsWith('\\]')) return part.slice(2, -2);
  if (part.startsWith('\\(') && part.endsWith('\\)')) return part.slice(2, -2);
  return part.slice(1, -1);
}

function renderPlainSubChunk(raw: string, highlightTraps: boolean): string {
  const escaped = escapeHtml(raw);
  if (!highlightTraps) return escaped;
  return escaped.replace(TRAP_PATTERN, '<mark class="borv-trap-word">$1</mark>');
}

function renderTextChunk(raw: string, highlightTraps: boolean): string {
  if (!raw) return '';
  if (!raw.includes('_') && !raw.includes('^')) {
    return renderPlainSubChunk(raw, highlightTraps);
  }
  let out = '';
  let lastIndex = 0;
  PSEUDO_MATH_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PSEUDO_MATH_PATTERN.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      out += renderPlainSubChunk(raw.slice(lastIndex, match.index), highlightTraps);
    }
    const expr = match[1];
    try {
      out += katex.renderToString(expr, { displayMode: false, throwOnError: false });
    } catch {
      out += escapeHtml(expr);
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < raw.length) {
    out += renderPlainSubChunk(raw.slice(lastIndex), highlightTraps);
  }
  return out;
}

export function MathText({ text: sourceText, className, highlightTraps = false }: MathTextProps) {
  const text = useMemo(() => stripEmoji(sourceText ?? ''), [sourceText]);
  const rendered = useMemo(() => {
    if (!text) return { html: '', hasDisplayBlock: false, plain: false };
    const mayHaveMath =
      text.includes('$') ||
      text.includes('\\[') ||
      text.includes('\\(') ||
      text.includes('_') ||
      text.includes('^');
    if (!mayHaveMath && !highlightTraps) {
      return { html: '', hasDisplayBlock: false, plain: true };
    }
    const parts = text.split(MATH_PATTERN);
    let hasDisplayBlock = false;
    const html = parts
      .map((part, idx) => {
        if (!part) return '';
        if (isDisplayDelimiter(part)) {
          hasDisplayBlock = true;
          const expr = stripDelimiters(part);
          try {
            const katexHtml = katex.renderToString(expr, { displayMode: true, throwOnError: false });
            return `<div class="borv-math-block">${katexHtml}</div>`;
          } catch {
            return `<div class="borv-math-block">${escapeHtml(part)}</div>`;
          }
        }
        if (isInlineDelimiter(part)) {
          const expr = stripDelimiters(part);
          try {
            return katex.renderToString(expr, { displayMode: false, throwOnError: false });
          } catch {
            return escapeHtml(part);
          }
        }
        let chunk = part;
        if (idx > 0 && isDisplayDelimiter(parts[idx - 1])) {
          chunk = chunk.replace(/^[ \t]*\r?\n/, '');
        }
        if (idx < parts.length - 1 && isDisplayDelimiter(parts[idx + 1])) {
          chunk = chunk.replace(/\r?\n[ \t]*$/, '');
        }
        return renderTextChunk(chunk, highlightTraps);
      })
      .join('');
    return { html, hasDisplayBlock, plain: false };
  }, [text, highlightTraps]);

  if (rendered.plain) {
    return <span className={className}>{text}</span>;
  }
  if (rendered.hasDisplayBlock) {
    return <div className={className} dangerouslySetInnerHTML={{ __html: rendered.html }} />;
  }
  return <span className={className} dangerouslySetInnerHTML={{ __html: rendered.html }} />;
}
