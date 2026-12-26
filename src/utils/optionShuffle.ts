import type { Question } from '../types/quiz';

const POSITION_DEPENDENT_RE = /以上都|均正确|均错误|上述|A和B|B和C|A与B|B与C|全选|全对/i;

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ShuffledOptionsResult {
  orderedKeys: string[];
  displayToOrig: Record<string, string>;
  origToDisplay: Record<string, string>;
  isShuffled: boolean;
}

export function shuffleQuestionOptions(
  question: Question,
  round: number,
  enabled: boolean
): ShuffledOptionsResult {
  const options = question.options;
  const origKeys = options ? Object.keys(options).sort() : [];

  const identity = (): ShuffledOptionsResult => {
    const displayToOrig: Record<string, string> = {};
    const origToDisplay: Record<string, string> = {};
    for (const k of origKeys) {
      displayToOrig[k] = k;
      origToDisplay[k] = k;
    }
    return { orderedKeys: origKeys, displayToOrig, origToDisplay, isShuffled: false };
  };

  if (
    !enabled ||
    (question.kind !== 'single' && question.kind !== 'multiple') ||
    !options ||
    origKeys.length < 2
  ) {
    return identity();
  }

  for (const k of origKeys) {
    if (POSITION_DEPENDENT_RE.test(options[k] ?? '')) {
      return identity();
    }
  }

  const rand = mulberry32(hashString(`${question.uid}:r${round}`));
  const shuffledOrig = [...origKeys];
  for (let i = shuffledOrig.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffledOrig[i];
    shuffledOrig[i] = shuffledOrig[j];
    shuffledOrig[j] = tmp;
  }

  const displayToOrig: Record<string, string> = {};
  const origToDisplay: Record<string, string> = {};
  for (let i = 0; i < origKeys.length; i++) {
    const displayKey = origKeys[i];
    const origKey = shuffledOrig[i];
    displayToOrig[displayKey] = origKey;
    origToDisplay[origKey] = displayKey;
  }

  return {
    orderedKeys: shuffledOrig,
    displayToOrig,
    origToDisplay,
    isShuffled: true,
  };
}
