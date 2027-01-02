// Retain text-presentation symbols such as ©, ↔ and mathematical operators.
const EMOJI_SEQUENCE = /(?:[#*0-9]\uFE0F?\u20E3|\p{Emoji}\uFE0F|\p{Emoji_Presentation}(?!\uFE0E)|\p{Extended_Pictographic}\u200D\p{Extended_Pictographic})/u;
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;
const FALLBACK_SEQUENCE = /(?:[#*0-9]\uFE0F?\u20E3|(?:\p{Emoji}\uFE0F|\p{Emoji_Presentation}(?!\uFE0E)|\p{Extended_Pictographic}(?=\u200D))(?:\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}])*(?:\u200D\p{Extended_Pictographic}\uFE0F?(?:\p{Emoji_Modifier})?)*)/gu;

export function containsEmoji(text: string): boolean {
  return EMOJI_SEQUENCE.test(text);
}

export function stripEmoji(text: string): string {
  if (!containsEmoji(text)) return text;
  if (!segmenter) return text.replace(FALLBACK_SEQUENCE, '');
  return Array.from(segmenter.segment(text), ({ segment }) => segment)
    .filter((segment) => !containsEmoji(segment))
    .join('');
}

export const EMOJI_VALIDATION_MESSAGE = '请移除表情符号（Emoji）后再保存';

export function containsEmojiInContent(value: unknown): boolean {
  if (typeof value === 'string') return containsEmoji(value);
  if (Array.isArray(value)) return value.some(containsEmojiInContent);
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([key, child]) =>
      !['id', 'uid', 'legacyUid', 'subjectId'].includes(key) && containsEmojiInContent(child)
    );
  }
  return false;
}

const PRESENTATION_ATTRIBUTES = ['title', 'aria-label', 'aria-description', 'alt', 'placeholder'];
const presentations = PRESENTATION_ATTRIBUTES.map((name) => `[${name}]`).join(',');
const excluded = 'script, style, textarea, [contenteditable="true"]';

function cleanText(node: Text): void {
  if (node.parentElement?.closest(excluded) || !containsEmoji(node.data)) return;
  node.data = stripEmoji(node.data);
}

function cleanAttributes(element: Element): void {
  for (const name of PRESENTATION_ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (value && containsEmoji(value)) element.setAttribute(name, stripEmoji(value));
  }
}

// Covers injected toast and print portals along with React text. Never alters
// editable values, element identifiers, links or the source data behind them.
export function installEmojiDisplayGuard(root: HTMLElement): () => void {
  function cleanTree(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) return cleanText(node as Text);
    if (!(node instanceof Element) || node.closest(excluded)) return;
    cleanAttributes(node);
    node.querySelectorAll(presentations).forEach(cleanAttributes);
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) cleanText(walker.currentNode as Text);
  }

  cleanTree(root);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') cleanText(record.target as Text);
      else if (record.type === 'attributes') cleanAttributes(record.target as Element);
      else record.addedNodes.forEach(cleanTree);
    }
  });
  observer.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: PRESENTATION_ATTRIBUTES,
  });
  return () => observer.disconnect();
}
