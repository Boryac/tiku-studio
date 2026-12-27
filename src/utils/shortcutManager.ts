import type React from 'react';

export function isImeComposing(e: KeyboardEvent | React.KeyboardEvent): boolean {
  const native = 'nativeEvent' in e ? e.nativeEvent : e;
  return Boolean(native.isComposing || (native as { keyCode?: number }).keyCode === 229);
}

export function isEditableTarget(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest('[contenteditable="true"]'));
}

export function bindTempUndo(onUndo: () => void, timeoutMs = 6000): () => void {
  if (typeof window === 'undefined') return () => {};
  let active = true;
  let timer: number | null = null;

  const cleanup = () => {
    if (!active) return;
    active = false;
    window.removeEventListener('keydown', onKeyDown, true);
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active || isImeComposing(e)) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
      onUndo();
    }
  };

  window.addEventListener('keydown', onKeyDown, true);
  if (timeoutMs > 0) {
    timer = window.setTimeout(cleanup, timeoutMs);
  }
  return cleanup;
}
