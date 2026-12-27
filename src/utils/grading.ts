import type { Question } from '../types/quiz';

function toHalfWidth(str: string): string {
  return str
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ');
}

function normalizeToken(str: string): string {
  return toHalfWidth(str)
    .toLowerCase()
    .replace(/[（）()\[\]【】《》“”‘’"'`·，,。；;：:！!？?\-—_\s]/g, '')
    .trim();
}

const ALIAS_GROUPS: string[][] = [
  // CV
  ['cnn', '卷积神经网络', 'convolutionalneuralnetwork'],
  ['relu', '线性整流', '线性整流单元', 'rectifiedlinearunit'],
  ['nms', '非极大值抑制', 'nonmaximumsuppression'],
  ['iou', '交并比', 'intersectionoverunion'],
  ['sift', '尺度不变特征变换', 'scaleinvariantfeaturetransform'],
  ['resnet', '残差网络', 'residualnetwork'],
  // NLP
  ['crf', '条件随机场', 'conditionalrandomfield'],
  ['hmm', '隐马尔可夫', '隐马尔可夫模型', 'hiddenmarkovmodel'],
  ['tfidf', '词频逆文档频率'],
  ['bpe', '字节对编码', 'bytepairencoding'],
  ['bleu', '双语评估替补'],
  // LLM
  ['rope', '旋转位置编码', 'rotarypositionembedding'],
  ['lora', '低秩自适应', 'lowrankadaptation'],
  ['rag', '检索增强生成', 'retrievalaugmentedgeneration'],
  ['rlhf', '基于人类反馈的强化学习'],
  ['dpo', '直接偏好优化', 'directpreferenceoptimization'],
  ['moe', '混合专家', '混合专家模型', 'mixtureofexperts'],
  ['kvcache', '键值缓存'],
  ['cot', '思维链', 'chainofthought'],
  ['tot', '思维树', 'treeofthoughts'],
  ['zero', '零冗余优化', 'zero_redundancy_optimizer', 'zeroredundancyoptimizer'],
  ['早退', 'earlyexit'],
  ['核', 'topp', 'nucleus', '核采样'],
  ['自我反思', 'reflexion'],
  ['16p', '16p字节'],
];

const NORMALIZED_ALIAS_GROUPS = ALIAS_GROUPS.map((group) => group.map(normalizeToken));

function hasNumericOrOperator(raw: string): boolean {
  return /[0-9+\-*/=^<>×÷≤≥≠]/.test(raw);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 1) return 2;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > 1) return 2;
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function aliasMatch(normUser: string, normTarget: string): boolean {
  for (const group of NORMALIZED_ALIAS_GROUPS) {
    const targetHit = group.some((term) => normTarget === term || normTarget.includes(term));
    if (!targetHit) continue;
    const userHit = group.some((term) => normUser === term || (term.length >= 2 && normUser.includes(term)));
    if (userHit) return true;
  }
  return false;
}

function singleTokenMatch(rawUser: string, rawTarget: string, normUser: string, normTarget: string): boolean {
  if (!normUser || !normTarget) return false;
  if (normUser === normTarget) return true;

  const parenMatch = rawTarget.match(/^([^（(]+)[（(]([^）)]+)[）)](.*)$/);
  if (parenMatch) {
    const withoutParen = normalizeToken(parenMatch[1] + parenMatch[3]);
    const insideParen = normalizeToken(parenMatch[2]);
    if (normUser === withoutParen || normUser === insideParen) return true;
  }

  if (aliasMatch(normUser, normTarget)) return true;

  if (
    normUser.length >= 4 &&
    normTarget.length >= 4 &&
    !hasNumericOrOperator(rawUser) &&
    !hasNumericOrOperator(rawTarget) &&
    levenshtein(normUser, normTarget) <= 1
  ) {
    return true;
  }

  if (normUser.length >= 2 && normTarget.length >= 2 && (normTarget.includes(normUser) || normUser.includes(normTarget))) {
    const ratio = Math.min(normUser.length, normTarget.length) / Math.max(normUser.length, normTarget.length);
    if (ratio >= 0.6) return true;
  }

  return false;
}

export interface FillPartResult {
  expected: string;
  matched: boolean;
  userPart: string;
}

const splitRawParts = (s: string) =>
  s
    .split(/[；;、,，\n]+/)
    .map((p) => p.trim())
    .filter((p) => normalizeToken(p).length > 0);

export function gradeFillDetailed(
  question: Question,
  userAnswer: string
): { isFullCorrect: boolean; ratio: number; parts: FillPartResult[] } {
  const rawUser = userAnswer.trim();
  const rawTarget = question.answer.trim();
  const rawTargetParts = splitRawParts(rawTarget);

  if (rawTargetParts.length <= 1) {
    const matched = rawUser.length > 0 && singleTokenMatch(rawUser, rawTarget, normalizeToken(rawUser), normalizeToken(rawTarget));
    return {
      isFullCorrect: matched,
      ratio: matched ? 1 : 0,
      parts: [{ expected: rawTarget, matched, userPart: rawUser }],
    };
  }

  const rawUserParts = splitRawParts(rawUser);
  const normTargetParts = rawTargetParts.map(normalizeToken);
  const normUserParts = rawUserParts.map(normalizeToken);

  const matchedUserForTarget = new Array<string>(rawTargetParts.length).fill('');
  const targetMatched = new Array<boolean>(rawTargetParts.length).fill(false);
  const userUsed = new Array<boolean>(rawUserParts.length).fill(false);

  // First try exact ordered match on identical positions for cleaner userPart attribution
  for (let i = 0; i < Math.min(rawTargetParts.length, rawUserParts.length); i++) {
    if (singleTokenMatch(rawUserParts[i], rawTargetParts[i], normUserParts[i], normTargetParts[i])) {
      targetMatched[i] = true;
      userUsed[i] = true;
      matchedUserForTarget[i] = rawUserParts[i];
    }
  }

  // Then unordered greedy match for any remaining unmatched parts
  for (let tIdx = 0; tIdx < rawTargetParts.length; tIdx++) {
    if (targetMatched[tIdx]) continue;
    for (let uIdx = 0; uIdx < rawUserParts.length; uIdx++) {
      if (userUsed[uIdx]) continue;
      if (singleTokenMatch(rawUserParts[uIdx], rawTargetParts[tIdx], normUserParts[uIdx], normTargetParts[tIdx])) {
        targetMatched[tIdx] = true;
        userUsed[uIdx] = true;
        matchedUserForTarget[tIdx] = rawUserParts[uIdx];
        break;
      }
    }
  }

  const parts: FillPartResult[] = rawTargetParts.map((expected, idx) => ({
    expected,
    matched: targetMatched[idx],
    userPart: matchedUserForTarget[idx],
  }));

  const matchedCount = targetMatched.filter(Boolean).length;
  const ratio = rawTargetParts.length > 0 ? matchedCount / rawTargetParts.length : 0;
  return {
    isFullCorrect: matchedCount === rawTargetParts.length,
    ratio,
    parts,
  };
}

export function gradeObjective(question: Question, userAnswer: string): boolean {
  if (question.kind === 'multiple') {
    const cleanUser = [...new Set(userAnswer.toUpperCase().replace(/[^A-D]/g, '').split(''))].sort().join('');
    const cleanTarget = [...new Set(question.answer.toUpperCase().replace(/[^A-D]/g, '').split(''))].sort().join('');
    return cleanUser.length > 0 && cleanUser === cleanTarget;
  }
  if (question.kind === 'judge') {
    return userAnswer.trim() === question.answer.trim();
  }
  return userAnswer.toUpperCase().trim() === question.answer.toUpperCase().trim();
}

export function gradeFill(question: Question, userAnswer: string): boolean {
  const rawUser = userAnswer.trim();
  if (!rawUser) return false;
  const rawTarget = question.answer.trim();

  if (singleTokenMatch(rawUser, rawTarget, normalizeToken(rawUser), normalizeToken(rawTarget))) return true;
  return gradeFillDetailed(question, userAnswer).isFullCorrect;
}
