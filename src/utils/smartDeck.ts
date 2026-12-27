import type { Question, SmartDeckFilter, SubjectBank, SubjectProgress } from '../types/quiz';
import { isCardHiddenFromQueue } from './fsrsScheduler';
import { getLogicalDayNumber } from './studyClock';

export const PRESET_SMART_DECKS: SmartDeckFilter[] = [
  {
    id: 'preset-hidden-guess',
    name: '隐性错题（蒙对）',
    onlyHiddenGuess: true,
    cramMode: false,
  },
  {
    id: 'preset-leech',
    name: '水蛭顽固题',
    onlyLeech: true,
    cramMode: false,
  },
  {
    id: 'preset-subjective-cram',
    name: '主观题冲刺（不改排期）',
    kinds: ['subjective'],
    cramMode: true,
  },
  {
    id: 'preset-recent-concept',
    name: '近3天概念混淆',
    errorTags: ['concept'],
    recentDays: 3,
    cramMode: true,
  },
];

export function buildSmartDeckQuestions(
  subject: SubjectBank,
  progress: SubjectProgress,
  filter: SmartDeckFilter,
  rolloverHour = 4
): Question[] {
  const logicalDay = getLogicalDayNumber(new Date(), rolloverHour);
  const cutoffMs = filter.recentDays ? Date.now() - filter.recentDays * 86_400_000 : 0;

  return subject.questions.filter((q) => {
    const rec = progress.answers[q.uid];
    if (isCardHiddenFromQueue(rec, logicalDay)) return false;
    if (filter.kinds?.length && !filter.kinds.includes(q.kind)) return false;
    if (filter.onlyLeech && !rec?.isLeech) return false;
    if (filter.onlyHiddenGuess && !(rec?.confidence === 'guess' && rec.status === 'correct')) return false;
    if (filter.errorTags?.length && (!rec?.errorTag || !filter.errorTags.includes(rec.errorTag))) return false;
    if (cutoffMs > 0 && (!rec || rec.updatedAt < cutoffMs)) return false;
    return true;
  });
}

export interface ConceptNode {
  id: string;
  name: string;
  count: number;
  accuracy: number;
  mastery: number;
}

export interface ConceptLink {
  source: string;
  target: string;
  weight: number;
}

const KNOWN_CONCEPTS = [
  'Transformer',
  '注意力机制',
  '自注意力',
  '位置编码',
  'RoPE',
  'LoRA',
  'RAG',
  'RLHF',
  'DPO',
  'MoE',
  'KV Cache',
  'CoT',
  'CNN',
  '卷积',
  '池化',
  'ReLU',
  'ResNet',
  '残差',
  'Harris',
  'Sobel',
  'SIFT',
  'NMS',
  'IoU',
  'RANSAC',
  'K-Means',
  'Ncut',
  'LSTM',
  'GRU',
  'Viterbi',
  'HMM',
  'CRF',
  'TF-IDF',
  'BPE',
  'BLEU',
  'Softmax',
  '交叉熵',
  '梯度消失',
  '过拟合',
  '正则化',
  'BatchNorm',
];

export function buildConceptGraph(
  subject: SubjectBank,
  progress: SubjectProgress
): {
  nodes: ConceptNode[];
  links: ConceptLink[];
  conceptsByUid: Record<string, string[]>;
} {
  const conceptsByUid: Record<string, string[]> = {};
  const nodeStats = new Map<string, { count: number; answered: number; correct: number }>();
  const edgeWeights = new Map<string, number>();

  for (const q of subject.questions) {
    const haystack = `${q.question} ${q.answerText ?? q.answer} ${q.mnemonic?.keywords?.join(' ') ?? ''}`;
    const lower = haystack.toLowerCase();
    const hits: string[] = [];

    for (const c of KNOWN_CONCEPTS) {
      if (lower.includes(c.toLowerCase())) hits.push(c);
    }

    if (hits.length === 0 && q.section) {
      hits.push(q.section.replace(/^[一二三四五六七八九十]+、/, ''));
    }

    conceptsByUid[q.uid] = hits;
    const rec = progress.answers[q.uid];

    for (const h of hits) {
      const st = nodeStats.get(h) ?? { count: 0, answered: 0, correct: 0 };
      st.count++;
      if (rec) {
        st.answered++;
        if (rec.status === 'correct') st.correct++;
      }
      nodeStats.set(h, st);
    }

    for (let i = 0; i < hits.length; i++) {
      for (let j = i + 1; j < hits.length; j++) {
        const [a, b] = hits[i] < hits[j] ? [hits[i], hits[j]] : [hits[j], hits[i]];
        const key = `${a}||${b}`;
        edgeWeights.set(key, (edgeWeights.get(key) ?? 0) + 1);
      }
    }
  }

  const nodes: ConceptNode[] = [];
  for (const [name, st] of nodeStats.entries()) {
    const accuracy = st.answered > 0 ? st.correct / st.answered : 0;
    const coverage = st.count > 0 ? st.answered / st.count : 0;
    nodes.push({
      id: name,
      name,
      count: st.count,
      accuracy,
      mastery: Math.round((accuracy * 0.7 + coverage * 0.3) * 100),
    });
  }
  nodes.sort((a, b) => b.count - a.count);

  const links: ConceptLink[] = [];
  for (const [key, weight] of edgeWeights.entries()) {
    const [source, target] = key.split('||');
    links.push({ source, target, weight });
  }
  links.sort((a, b) => b.weight - a.weight);

  return { nodes, links, conceptsByUid };
}

export function getNeighborhoodNodeIds(nodeId: string, links: ConceptLink[], maxHops: number): Set<string> {
  const visited = new Set<string>([nodeId]);
  if (maxHops <= 0) return visited;

  let frontier = [nodeId];
  for (let hop = 0; hop < maxHops; hop++) {
    const nextFrontier: string[] = [];
    for (const curr of frontier) {
      for (const link of links) {
        let neighbor: string | null = null;
        if (link.source === curr) neighbor = link.target;
        else if (link.target === curr) neighbor = link.source;
        if (neighbor && !visited.has(neighbor)) {
          visited.add(neighbor);
          nextFrontier.push(neighbor);
        }
      }
    }
    frontier = nextFrontier;
    if (frontier.length === 0) break;
  }

  return visited;
}
