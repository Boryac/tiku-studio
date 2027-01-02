import type { PresenceState, PublicAnnouncement } from '../utils/api';
import type { SubjectBank } from '../types/quiz';

export interface AdminUserRow extends PresenceState {
  adminNote?: string;
  id: number;
  username: string;
  realName: string;
  role: 'admin' | 'user';
  isBanned: boolean;
  createdAt: number;
  lastLoginAt: number;
  lastSyncAt: number;
  totalAnswers: number;
  wrongCount: number;
  accuracyPct: number;
  activeSessions: number;
}

export interface AdminOverviewData {
  ok: boolean;
  kpis: {
    totalUsers: number;
    activeToday: number;
    active7d: number;
    bannedUsers: number;
    adminUsers: number;
    activeSessions: number;
    onlineUsers: number;
    awayUsers: number;
    offlineUsers: number;
    totalAnswers: number;
    todayAnswers: number;
    overallAccuracyPct: number;
    totalWrong: number;
    avgDurationSec: number;
    bankVersion: number;
    hasBankOverride: boolean;
    dbSizeBytes: number;
  };
  dailyTrend: Array<{
    date: string;
    activeUsers: number;
    answerCount: number;
    wrongCount: number;
    accuracyPct: number;
  }>;
  hourlyDistribution: number[];
  subjectStats: Array<{
    subjectId: string;
    attemptedUsers: number;
    totalAnswers: number;
    wrongCount: number;
    accuracyPct: number;
    masteredCount: number;
    avgAnsweredPerUser: number;
  }>;
  errorTagDistribution: Record<string, number>;
  accuracyBuckets: Array<{ label: string; count: number }>;
  topActiveUsers: Array<{
    id: number;
    username: string;
    totalAnswers: number;
    accuracyPct: number;
    wrongCount: number;
    lastLoginAt: number;
  }>;
  health: {
    walMode: boolean;
    allowRegistration: boolean;
    announcementEnabled: boolean;
    uptimeSec: number;
    serverTime: number;
  };
}

export interface AdminWrongRankItem {
  rank: number;
  subjectId: string;
  uid: string;
  attemptedUsers: number;
  wrongUsers: number;
  errorRate: number;
  wilsonScore: number;
  topWrongOption?: string;
  topWrongOptionPct?: number;
  topErrorTag?: string;
  errorTagBreakdown?: Record<string, number>;
}

export interface AdminWrongRankData {
  ok: boolean;
  subjectId: string;
  totalUsers: number;
  items: AdminWrongRankItem[];
  subjectErrorSummary: Array<{
    subjectId: string;
    wrongQuestions: number;
    totalWrongUsers: number;
    totalAttempts: number;
  }>;
  errorTagTotals: Record<string, number>;
  generatedAt: number;
}

export interface AdminUserDetailData {
  ok: boolean;
  serverTime: number;
  user: PresenceState & {
    adminNote?: string;
    id: number;
    username: string;
    realName: string;
    role: 'admin' | 'user';
    isBanned: boolean;
    createdAt: number;
    lastLoginAt: number;
    lastSyncAt: number;
  };
  subjects: Array<{
    subjectId: string;
    answered: number;
    correct: number;
    wrong: number;
    accuracyPct: number;
    bookmarks: number;
    examCount: number;
    lastUpdatedAt: number;
  }>;
  recentExams: Array<{
    id: string;
    subjectId: string;
    score: number;
    total: number;
    correct: number;
    wrong: number;
    durationSec: number;
    finishedAt: number;
  }>;
}

export interface AdminPresenceData {
  ok: boolean;
  serverTime: number;
  users: Record<string, PresenceState>;
  onlineUsers: number;
  awayUsers: number;
  offlineUsers: number;
}

export interface AdminPresenceSample extends AdminPresenceData {
  receivedAt: number;
}

export function formatPresenceDuration(seconds: number) {
  const elapsed = Math.max(0, Math.floor(seconds));
  return [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

export function currentPresence(state: PresenceState, serverTime: number): PresenceState {
  if (!state.heartbeatExpiresAt || state.heartbeatExpiresAt <= serverTime) {
    return {
      ...state,
      presence: 'offline',
      onlineDurationSec: 0,
      onlineSince: 0,
      lastOnlineDurationSec: state.onlineSince
        ? Math.max(0, state.lastOnlineAt - state.onlineSince)
        : state.lastOnlineDurationSec,
    };
  }
  return {
    ...state,
    presence: state.activityExpiresAt > serverTime ? 'online' : 'away',
    onlineDurationSec: Math.max(0, serverTime - state.onlineSince),
  };
}

export interface AdminBankData {
  ok: boolean;
  hasOverride: boolean;
  version: number;
  updatedAt: number;
  updatedBy: string;
  subjects: SubjectBank[] | null;
}

export interface AdminSystemData {
  ok: boolean;
  allowRegistration: boolean;
  announcement: PublicAnnouncement;
  stats: {
    dbSizeBytes: number;
    totalUsers: number;
    activeSessions: number;
    auditLogCount: number;
    uptimeSec: number;
    serverTime: number;
  };
}

export interface AdminAuditLog {
  id: number;
  adminId: number;
  adminName: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
  createdAt: number;
}

const API_BASE = '/bi/api';

async function adminReq<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `请求失败 (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const ERROR_TAG_LABELS: Record<string, string> = {
  concept: '概念没记住',
  formula: '公式/计算错',
  misread: '审题粗心',
  careless: '手滑选错',
};

export const KIND_LABELS: Record<string, string> = {
  single: '单选',
  multiple: '多选',
  judge: '判断',
  fill: '填空',
  subjective: '简答/论述',
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  user_create: '新建用户',
  user_ban: '封禁账号',
  user_unban: '解封账号',
  user_delete: '删除账号',
  password_reset: '重置密码',
  role_change: '调整权限',
  progress_reset: '清空做题记录',
  bank_update: '保存云端题库',
  bank_reset: '恢复默认题库',
  system_update: '更新系统设置',
  backup_download: '下载数据备份',
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimeShort(tsSecOrMs: number): string {
  if (!tsSecOrMs) return '从未';
  const ms = tsSecOrMs < 10_000_000_000 ? tsSecOrMs * 1000 : tsSecOrMs;
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function formatUptime(sec: number): string {
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${mins} 分钟`;
  return `${Math.max(1, mins)} 分钟`;
}

export const adminApi = {
  overview: () => adminReq<AdminOverviewData>('/admin/overview'),
  presence: () => adminReq<AdminPresenceData>('/admin/presence'),
  wrongRank: (subjectId = '', limit = 150) =>
    adminReq<AdminWrongRankData>(
      `/admin/wrong-rank?subjectId=${encodeURIComponent(subjectId)}&limit=${limit}`
    ),
  users: (q = '', status = 'all') =>
    adminReq<{ ok: boolean; users: AdminUserRow[]; serverTime: number }>(
      `/admin/users?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`
    ),
  createUser: (username: string, password: string, role: 'user' | 'admin') =>
    adminReq<{ ok: boolean; user: { id: number; username: string; role: string } }>('/admin/users', {
      method: 'POST',
      body: JSON.stringify({ username, password, role }),
    }),
  saveNote: (id: number, note: string, previous: string) =>
    adminReq<{ adminNote: string }>(`/admin/users/${id}/note`, {
      method: 'PUT', body: JSON.stringify({ note, previous }),
    }),
  userDetail: (id: number) => adminReq<AdminUserDetailData>(`/admin/users/${id}/detail`),
  banUser: (id: number, banned: boolean) =>
    adminReq<{ ok: boolean; isBanned: boolean }>(`/admin/users/${id}/ban`, {
      method: 'POST',
      body: JSON.stringify({ banned }),
    }),
  resetPassword: (id: number, password: string) =>
    adminReq<{ ok: boolean }>(`/admin/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  changeRole: (id: number, role: 'user' | 'admin') =>
    adminReq<{ ok: boolean; role: string }>(`/admin/users/${id}/role`, {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),
  resetProgress: (id: number, subjectId: string) =>
    adminReq<{ ok: boolean }>(`/admin/users/${id}/reset-progress`, {
      method: 'POST',
      body: JSON.stringify({ subjectId }),
    }),
  deleteUser: (id: number) =>
    adminReq<{ ok: boolean }>(`/admin/users/${id}`, { method: 'DELETE' }),
  getBank: () => adminReq<AdminBankData>('/admin/bank'),
  saveBank: (subjects: SubjectBank[]) =>
    adminReq<{ ok: boolean; version: number; updatedAt: number; updatedBy: string }>('/admin/bank', {
      method: 'PUT',
      body: JSON.stringify({ subjects }),
    }),
  resetBank: () => adminReq<{ ok: boolean }>('/admin/bank/reset', { method: 'POST' }),
  getSystem: () => adminReq<AdminSystemData>('/admin/system'),
  updateSystem: (payload: { allowRegistration?: boolean; announcement?: PublicAnnouncement }) =>
    adminReq<{ ok: boolean; allowRegistration: boolean; announcement: PublicAnnouncement }>('/admin/system', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  auditLogs: (action = '', limit = 100) =>
    adminReq<{ ok: boolean; logs: AdminAuditLog[] }>(
      `/admin/audit-logs?action=${encodeURIComponent(action)}&limit=${limit}`
    ),
  downloadBackup: async () => {
    const res = await fetch(`${API_BASE}/admin/backup`, { credentials: 'include' });
    if (!res.ok) throw new Error('下载备份失败');
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : `tiku-backup-${Date.now()}.db`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return filename;
  },
};
