import type { Question, SubjectBank } from '../types/quiz';

function fnv1aHex8(str: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function slugify(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return cleaned || 'md';
}

export function parseMarkdownToSubjectBank(markdown: string, title: string): SubjectBank {
  const slug = slugify(title);
  const bankId = `custom-${slug}`;
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');

  const sections: string[] = [];
  const questions: Question[] = [];
  let currentSection = '默认章节';
  let currentMeta: Record<string, string> = {};
  let currentStem = '';
  let currentAnswerLines: string[] = [];
  let inCard = false;

  const ensureSection = (sec: string) => {
    if (!sections.includes(sec)) sections.push(sec);
  };

  const flushCard = () => {
    const stem = currentStem.trim();
    const answerText = currentAnswerLines.join('\n').trim();
    if (!stem && !answerText) {
      currentStem = '';
      currentAnswerLines = [];
      currentMeta = {};
      inCard = false;
      return;
    }

    ensureSection(currentSection);
    const hasCloze = /\{\{[^}]+\}\}/.test(stem);
    const kind: Question['kind'] = hasCloze ? 'fill' : 'subjective';
    const typeLabel = hasCloze ? '填空题' : '笔记卡';
    const answer = currentMeta.answer || (hasCloze ? stem.match(/\{\{([^}\\]+)/)?.[1]?.trim() || answerText : answerText || stem);
    const explanation = currentMeta.explanation || currentMeta.note || undefined;
    const contentKey = `${currentSection}:${stem}:${answer}`;
    const uid = `custom-${slug}-h-${fnv1aHex8(contentKey)}`;

    questions.push({
      uid,
      id: questions.length + 1,
      section: currentSection,
      module: currentMeta.module || currentMeta.tag || undefined,
      kind,
      typeLabel,
      question: stem || answerText,
      answer,
      answerText: answerText || undefined,
      explanation,
      filled: true,
    });

    currentStem = '';
    currentAnswerLines = [];
    currentMeta = {};
    inCard = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Key:: Value metadata lines
    const metaMatch = trimmed.match(/^([A-Za-z\u4e00-\u9fa5_-]+)::\s*(.+)$/);
    if (metaMatch && inCard) {
      currentMeta[metaMatch[1].toLowerCase()] = metaMatch[2].trim();
      continue;
    }

    // Markdown headings become sections (or cards if tagged #card)
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushCard();
      const text = headingMatch[2].trim();
      if (/#card\b/i.test(text)) {
        inCard = true;
        currentStem = text.replace(/#card\b/gi, '').trim();
      } else {
        currentSection = text;
        ensureSection(currentSection);
      }
      continue;
    }

    // Top-level bullet starts a new card
    const bulletMatch = line.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      flushCard();
      inCard = true;
      currentStem = bulletMatch[1].replace(/#card\b/gi, '').trim();
      continue;
    }

    // Indented lines attach as answer/explanation body
    if (inCard && (/^\s{2,}/.test(line) || line.startsWith('\t'))) {
      const cleaned = line.replace(/^\s+[-*]\s+/, '').replace(/^\s+/, '');
      currentAnswerLines.push(cleaned);
      continue;
    }

    // Blank line ends indented block gently; keep math blocks intact
    if (!trimmed) {
      if (inCard && currentAnswerLines.length > 0) {
        currentAnswerLines.push('');
      }
      continue;
    }

    // Plain lines inside a card append to answer body (preserving $$...$$ verbatim)
    if (inCard) {
      currentAnswerLines.push(line);
    } else if (/#card\b/i.test(trimmed) || /\{\{[^}]+\}\}/.test(trimmed)) {
      inCard = true;
      currentStem = trimmed.replace(/#card\b/gi, '').trim();
    }
  }

  flushCard();

  return {
    id: bankId,
    name: title || 'Markdown 题库',
    shortName: (title || 'MD').slice(0, 4).toUpperCase(),
    accentColor: '#7B2CFF',
    sections: sections.length > 0 ? sections : ['默认章节'],
    questions,
    isCustom: true,
  };
}
