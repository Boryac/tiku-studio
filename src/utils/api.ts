import type { CrowdWrongResponse, SubjectBank, SubjectProgress, UserPrefs } from '../types/quiz';

export interface AuthUser {
  id: number;
  username: string;
  realName: string;
  role?: 'admin' | 'user';
}

export interface PublicAnnouncement {
  enabled: boolean;
  text: string;
  tone: 'info' | 'warning' | 'success';
  updatedAt: number;
}

export interface PublicConfig {
  ok: boolean;
  allowRegistration: boolean;
  announcement: PublicAnnouncement;
}

export interface CloudBankResponse {
  ok: boolean;
  hasOverride: boolean;
  version: number;
  updatedAt: number;
  updatedBy: string;
  subjects: SubjectBank[] | null;
}

export interface CloudSyncPayload {
  userId?: number;
  progressMap: Record<string, SubjectProgress>;
  prefs: Partial<UserPrefs> | null;
  customSubjects: SubjectBank[];
  updatedAt: number;
}

export interface PushSyncResponse {
  ok: boolean;
  updatedAt: number;
  state?: Omit<CloudSyncPayload, 'updatedAt'>;
}

const API_BASE = '/bi/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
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

export async function fetchMe(): Promise<AuthUser | null> {
  try {
    const data = await request<{ user: AuthUser }>('/auth/me');
    return data.user;
  } catch (err) {
    if ((err as { status?: number }).status === 401) return null;
    throw err;
  }
}

export async function loginAccount(username: string, password: string): Promise<AuthUser> {
  const data = await request<{ user: AuthUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  return data.user;
}

export async function registerAccount(username: string, password: string): Promise<AuthUser> {
  const data = await request<{ user: AuthUser }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  await request<{ ok: boolean }>('/auth/logout', { method: 'POST' });
}

export interface PresenceState {
  presence: 'online' | 'away' | 'offline';
  onlineSince: number;
  lastOnlineAt: number;
  onlineDurationSec: number;
  lastOnlineDurationSec: number;
  heartbeatExpiresAt: number;
  activityExpiresAt: number;
}

export function sendPresenceHeartbeat(userId: number, active: boolean, signal: AbortSignal) {
  return request<PresenceState & { ok: boolean; serverTime: number }>('/presence/heartbeat', {
    method: 'POST',
    body: JSON.stringify({ userId, active }),
    signal,
  });
}

export async function updateAccountProfile(realName: string): Promise<AuthUser> {
  const data = await request<{ user: AuthUser }>('/auth/profile', {
    method: 'PUT',
    body: JSON.stringify({ realName }),
  });
  return data.user;
}

export async function pullCloudState(): Promise<CloudSyncPayload> {
  return request<CloudSyncPayload>('/sync');
}

export async function pushCloudState(payload: Omit<CloudSyncPayload, 'updatedAt'>): Promise<PushSyncResponse> {
  return request<PushSyncResponse>('/sync', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function fetchCrowdWrong(subjectId: string): Promise<CrowdWrongResponse> {
  return request<CrowdWrongResponse>(`/crowd-wrong?subjectId=${encodeURIComponent(subjectId)}`);
}

export async function fetchPublicConfig(): Promise<PublicConfig> {
  return request<PublicConfig>('/public/config');
}

export async function fetchCloudBank(): Promise<CloudBankResponse> {
  return request<CloudBankResponse>('/bank');
}
