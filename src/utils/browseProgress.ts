import type { BrowseProgress, Question, SubjectBank, SubjectProgress } from '../types/quiz';

export const browseScope = (section: string) => section === 'all' ? 'all' : 'section:' + section;

export function mergeBrowse(
  subject: SubjectBank,
  sources: (BrowseProgress | undefined)[],
  aliases = new Map<string, string>()
): BrowseProgress | undefined {
  const valid = sources.filter((s): s is BrowseProgress => Array.isArray(s?.seen) && s.seen.length > 0);
  if (!valid.length) return undefined;
  const scopes = new Map<string, string[]>([['all', []]]);
  const positions = new Map<string, number>();
  for (const { uid, section, legacyUid } of subject.questions) {
    if (positions.has(uid)) continue;
    if (legacyUid) aliases.set(legacyUid, uid);
    positions.set(uid, positions.size);
    scopes.get('all')!.push(uid);
    const key = browseScope(section);
    if (!scopes.has(key)) scopes.set(key, []);
    if (key !== 'all') scopes.get(key)!.push(uid);
  }

  const resolve = (uid: string) => positions.has(uid) ? uid : aliases.get(uid) ?? uid;
  const normalized = valid.map(s => ({ seen: s.seen.map(resolve), targets: s.targets }));
  const union = new Set(normalized.flatMap(s => s.seen));
  const seen = scopes.get('all')!.filter(uid => union.has(uid));
  if (!seen.length) return undefined;
  const targets: Record<string, string> = {};
  for (const [key, uids] of scopes) {
    const index = new Map(uids.map((uid, i) => [uid, i]));
    let best = -1;
    for (const source of normalized) {
      const target = source.targets?.[key];
      if (!target) continue;
      // Old seen order lets a deleted or moved target fall back without guessing by number.
      for (let i = source.seen.indexOf(resolve(target)); i >= 0; i--) {
        const pos = index.get(source.seen[i]);
        if (pos === undefined) continue;
        best = Math.max(best, pos);
        break;
      }
    }
    while (best + 1 < uids.length && union.has(uids[best + 1])) best++;
    if (best >= 0) targets[key] = uids[best];
  }
  return { seen, targets };
}

export function mergeSubjectBrowse(
  subject: SubjectBank, local: SubjectProgress | undefined, remote: SubjectProgress | undefined
): BrowseProgress | undefined {
  const a = local?.hardResetAt ?? 0;
  const b = remote?.hardResetAt ?? 0;
  return mergeBrowse(subject, [a >= b ? local?.browse : undefined, b >= a ? remote?.browse : undefined]);
}

export interface BrowsePath {
  last: string;
  pending: string[];
}

export function advanceBrowse(
  questions: Question[], from: number, target: number, path?: BrowsePath
): { path: BrowsePath; confirmed?: string[] } {
  const start = questions[from].uid;
  const last = questions[from + 1].uid;
  const continuous = from === target || (target < 0 && from === 0);
  const pending = continuous || path?.last !== start ? [start, last] : [...path.pending, last];
  if (continuous || (path?.last === start && !path.pending.length) ||
      pending.length >= 4 || from + 2 === questions.length) {
    return { path: { last, pending: [] }, confirmed: pending };
  }
  return { path: { last, pending } };
}

export function confirmBrowse(
  subject: SubjectBank, browse: BrowseProgress | undefined, section: string, confirmed: string[]
) {
  return mergeBrowse(subject, [browse, {
    seen: confirmed,
    targets: { [browseScope(section)]: confirmed[confirmed.length - 1] },
  }]);
}

function stopKey(userId: number, subject: string, section: string) {
  return 'tiku_browse_stop_v1:' + JSON.stringify([userId, subject, section]);
}

export function readBrowseView(userId: number): { subject: string; section: string; reset: number } | null {
  try {
    return JSON.parse(localStorage.getItem('tiku_browse_view_v1:' + userId) ?? 'null');
  } catch {
    return null;
  }
}

export function forgetBrowseView(userId: number) {
  try {
    localStorage.removeItem('tiku_browse_view_v1:' + userId);
  } catch {
    // Storage can be disabled.
  }
}

export function saveBrowseStop(
  userId: number, subject: string, section: string, progress: SubjectProgress,
  questions: Question[], index: number
) {
  if (!questions[index]) return;
  const seen = new Set(progress.browse?.seen);
  const previous = questions.slice(0, index).map(q => q.uid).filter(uid => seen.has(uid));
  try {
    localStorage.setItem('tiku_browse_view_v1:' + userId, JSON.stringify({
      subject, section, reset: progress.hardResetAt ?? 0,
    }));
    localStorage.setItem(stopKey(userId, subject, section), JSON.stringify({
      uid: questions[index].uid, previous, reset: progress.hardResetAt ?? 0,
    }));
  } catch {
    // Browsing is still possible if local storage is unavailable.
  }
}

export function resolveBrowseIndex(
  userId: number, subject: string, section: string, progress: SubjectProgress, questions: Question[]
) {
  const find = (uid: string) => questions.findIndex(q => q.uid === uid || q.legacyUid === uid);
  try {
    const saved = JSON.parse(localStorage.getItem(stopKey(userId, subject, section)) ?? 'null');
    if (saved && saved.reset === (progress.hardResetAt ?? 0)) {
      const index = find(saved.uid);
      if (index >= 0) return index;
      const seen = new Set(progress.browse?.seen);
      for (const uid of saved.previous.reverse()) {
        const i = find(uid);
        if (i >= 0 && seen.has(questions[i].uid)) return i;
      }
      return 0;
    }
  } catch {
    // Fall back to the synced target on malformed device state.
  }
  const target = progress.browse?.targets[browseScope(section)];
  return target ? Math.max(0, find(target)) : 0;
}
