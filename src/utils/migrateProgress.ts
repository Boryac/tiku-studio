import type { AnswerRecord, SubjectBank, SubjectProgress } from '../types/quiz';
import { mergeBrowse } from './browseProgress';

export function normalizeStem(text: string): string {
  return text
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\u3000/g, ' ')
    .toLowerCase()
    .replace(/^\d+[\.、．]\s*/, '')
    .replace(/[\s（）()\[\]【】《》“”‘’"'`·，,。；;：:！!？?\-—_＿]/g, '');
}

function bigrams(s: string): Set<string> {
  const out = new Set<string>();
  if (s.length < 2) {
    if (s) out.add(s);
    return out;
  }
  for (let i = 0; i < s.length - 1; i++) {
    out.add(s.slice(i, i + 2));
  }
  return out;
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const setA = bigrams(a);
  const setB = bigrams(b);
  let inter = 0;
  for (const g of setA) {
    if (setB.has(g)) inter++;
  }
  return (2 * inter) / (setA.size + setB.size);
}

/**
 * 3-layer lossless progress migration:
 * 1. Exact stable hash uid match
 * 2. Exact legacyUid match -> re-key to new hash uid
 * 3. Fuzzy bigram Dice >= 0.78 on stemSnapshot for orphaned records -> re-key to edited question
 * 4. Soft-preserve remaining orphan records so re-added questions resurrect automatically
 */
export function migrateSubjectProgress(
  subject: SubjectBank,
  progress: SubjectProgress
): { migrated: SubjectProgress; changed: boolean } {
  let changed = false;
  const nextAnswers: Record<string, AnswerRecord> = { ...progress.answers };
  const validUids = new Set(subject.questions.map((q) => q.uid));
  const legacyToNew = new Map<string, string>();
  const qByUid = new Map(subject.questions.map((q) => [q.uid, q]));

  for (const q of subject.questions) {
    if (q.legacyUid && q.legacyUid !== q.uid) {
      legacyToNew.set(q.legacyUid, q.uid);
    }
  }

  // Layer 2: legacyUid -> new hash uid
  for (const [oldKey, rec] of Object.entries({ ...nextAnswers })) {
    const newUid = legacyToNew.get(oldKey);
    if (!newUid) continue;
    const existing = nextAnswers[newUid];
    if (!existing || rec.updatedAt >= existing.updatedAt) {
      const targetQ = qByUid.get(newUid);
      nextAnswers[newUid] = {
        ...rec,
        stemSnapshot: rec.stemSnapshot || (targetQ ? normalizeStem(targetQ.question).slice(0, 80) : undefined),
      };
    }
    delete nextAnswers[oldKey];
    changed = true;
  }

  // Layer 3: fuzzy stemSnapshot match for orphaned records against unanswered questions
  const orphanKeys = Object.keys(nextAnswers).filter((k) => !validUids.has(k) && nextAnswers[k].stemSnapshot);
  const unansweredQs = subject.questions.filter((q) => !nextAnswers[q.uid]);
  if (orphanKeys.length > 0 && unansweredQs.length > 0) {
    for (const oKey of orphanKeys) {
      const oRec = nextAnswers[oKey];
      const oStem = oRec.stemSnapshot || '';
      if (oStem.length < 4) continue;
      let bestScore = 0;
      let bestUid = '';
      for (const q of unansweredQs) {
        if (nextAnswers[q.uid]) continue;
        const score = diceSimilarity(oStem, normalizeStem(q.question).slice(0, 80));
        if (score > bestScore) {
          bestScore = score;
          bestUid = q.uid;
        }
      }
      if (bestScore >= 0.78 && bestUid) {
        const targetQ = qByUid.get(bestUid)!;
        nextAnswers[bestUid] = {
          ...oRec,
          stemSnapshot: normalizeStem(targetQ.question).slice(0, 80),
        };
        delete nextAnswers[oKey];
        legacyToNew.set(oKey, bestUid);
        changed = true;
      }
    }
  }

  // Migrate bookmarks
  const nextBookmarks = Array.from(
    new Set(
      (progress.bookmarks || []).map((b) => {
        const mapped = legacyToNew.get(b);
        if (mapped) {
          changed = true;
          return mapped;
        }
        return b;
      })
    )
  );

  // Migrate lastUid
  let nextLastUid = progress.lastUid;
  if (nextLastUid && legacyToNew.has(nextLastUid)) {
    nextLastUid = legacyToNew.get(nextLastUid);
    changed = true;
  }

  const browse = mergeBrowse(subject, [progress.browse], legacyToNew);
  if (JSON.stringify(browse) !== JSON.stringify(progress.browse)) changed = true;
  if (!changed) return { migrated: progress, changed: false };
  return {
    migrated: {
      ...progress,
      browse,
      answers: nextAnswers,
      bookmarks: nextBookmarks,
      lastUid: nextLastUid,
    },
    changed: true,
  };
}

export function migrateProgressMap(
  subjects: SubjectBank[],
  progressMap: Record<string, SubjectProgress>
): { migrated: Record<string, SubjectProgress>; changed: boolean } {
  let anyChanged = false;
  const nextMap: Record<string, SubjectProgress> = { ...progressMap };
  for (const sub of subjects) {
    const cur = nextMap[sub.id];
    if (!cur) continue;
    const { migrated, changed } = migrateSubjectProgress(sub, cur);
    if (changed) {
      nextMap[sub.id] = migrated;
      anyChanged = true;
    }
  }
  return { migrated: nextMap, changed: anyChanged };
}
