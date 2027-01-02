import { containsEmoji, EMOJI_VALIDATION_MESSAGE } from '../utils/emoji';
import { currentPresence, formatPresenceDuration, type AdminPresenceSample } from './adminApi';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Ban,
  CheckCircle2,
  Eye,
  KeyRound,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import type { SubjectBank } from '../types/quiz';
import {
  adminApi,
  formatTimeShort,
  type AdminUserDetailData,
  type AdminUserRow,
} from './adminApi';

interface AdminUserManagerProps {
  presence: AdminPresenceSample | null;
  currentAdminId: number;
  subjects: SubjectBank[];
  onDataChanged: () => void;
}

export function AdminUserManager({ presence, currentAdminId, subjects, onDataChanged }: AdminUserManagerProps) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'banned' | 'admin'>('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', password: '', role: 'user' as 'user' | 'admin' });

  const [pwTarget, setPwTarget] = useState<AdminUserRow | null>(null);
  const [newPw, setNewPw] = useState('');

  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [detailData, setDetailData] = useState<AdminUserDetailData | null>(null);

  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState(0);
  const [tick, setTick] = useState(performance.now());
  useEffect(() => {
    const timer = window.setInterval(() => setTick(performance.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const labels = { online: '在线', away: '暂离', offline: '离线' };
  const live = (row: AdminUserRow | AdminUserDetailData['user']) => presence?.users[row.id]
    ? currentPresence(presence.users[row.id], presence.serverTime + Math.max(0, Math.floor((tick - presence.receivedAt) / 1000)))
    : row;
  const rows = users.map(u => ({ ...u, ...live(u) })).filter(u => filter === 'all' || u.presence === filter);
  if (sort) rows.sort((a,b) => sort * (a.onlineDurationSec - b.onlineDurationSec));
  const detail = detailData && live(detailData.user);
  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.users(q, status);
      setUsers(res.users);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载用户失败');
    } finally {
      setLoading(false);
    }
  }, [q, status]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadUsers();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadUsers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.createUser(newUser.username.trim(), newUser.password, newUser.role);
      toast.success(`已创建账号 ${newUser.username}`);
      setCreateOpen(false);
      setNewUser({ username: '', password: '', role: 'user' });
      void loadUsers();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '创建失败');
    }
  };

  const handleBanToggle = async (u: AdminUserRow) => {
    const next = !u.isBanned;
    if (!window.confirm(next ? `确定封禁「${u.username}」吗？对方将立刻被迫下线且无法登录。` : `确定解封「${u.username}」吗？`)) return;
    try {
      await adminApi.banUser(u.id, next);
      toast.success(next ? `已封禁 ${u.username}` : `已解封 ${u.username}`);
      void loadUsers();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleRoleToggle = async (u: AdminUserRow) => {
    const nextRole = u.role === 'admin' ? 'user' : 'admin';
    if (!window.confirm(`确定将「${u.username}」设置为${nextRole === 'admin' ? '管理员' : '普通用户'}吗？`)) return;
    try {
      await adminApi.changeRole(u.id, nextRole);
      toast.success('权限已更新');
      void loadUsers();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '调整失败');
    }
  };

  const handleResetPw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwTarget) return;
    try {
      await adminApi.resetPassword(pwTarget.id, newPw);
      toast.success(`已重置「${pwTarget.username}」的密码`);
      setPwTarget(null);
      setNewPw('');
      void loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '重置失败');
    }
  };

  const handleDelete = async (u: AdminUserRow) => {
    if (!window.confirm(`确定永久删除账号「${u.username}」及其全部做题记录吗？此操作无法撤销。`)) return;
    try {
      await adminApi.deleteUser(u.id);
      toast.success(`已删除 ${u.username}`);
      void loadUsers();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleOpenDetail = async (u: AdminUserRow) => {
    try {
      const res = await adminApi.userDetail(u.id);
      setNote(res.user.adminNote ?? '');
      setDetailData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载详情失败');
    }
  };

  const saveNote = async () => {
    if (!detailData || savingNote) return;
    if (containsEmoji(note)) return toast.error(EMOJI_VALIDATION_MESSAGE);
    const { id, adminNote = '' } = detailData.user;
    setSavingNote(true);
    try {
      const saved = await adminApi.saveNote(id, note, adminNote);
      setUsers(rows => rows.map(u => u.id === id ? { ...u, ...saved } : u));
      setDetailData(data => data?.user.id === id ? { ...data, user: { ...data.user, ...saved } } : data);
      toast.success(saved.adminNote ? '备注已保存' : '备注已清空');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存失败');
    } finally {
      setSavingNote(false);
    }
  };

  const handleResetProgress = async (userId: number, subjectId: string, label: string) => {
    if (!window.confirm(`确定清空该用户的「${label}」做题记录吗？`)) return;
    try {
      await adminApi.resetProgress(userId, subjectId);
      toast.success(`已清空「${label}」记录`);
      const res = await adminApi.userDetail(userId);
      setDetailData(res);
      void loadUsers();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '清空失败');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <section
        className="p-5 flex flex-col gap-4"
        style={{
          background: 'var(--admin-card)',
          borderRadius: '24px',
          border: '1px solid var(--admin-border)',
          boxShadow: 'var(--admin-shadow)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="p-1 rounded-full flex items-center gap-1" style={{ background: 'var(--admin-subtle)' }}>
            {([
              ['all', '全部用户'],
              ['active', '正常'],
              ['banned', '已封禁'],
              ['admin', '管理员'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatus(key)}
                className="px-3.5 py-1.5 rounded-full text-[12px] font-bold cursor-pointer"
                style={{
                  background: status === key ? 'var(--admin-blue-grad)' : 'transparent',
                  color: status === key ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                  boxShadow: status === key ? 'var(--admin-blue-glow)' : 'none',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--borv-ink-muted)' }} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜索用户名…"
                className="pl-8 pr-3 py-2 rounded-full text-[12.5px] outline-none w-[190px]"
                style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
              />
            </div>
            <select aria-label="在线状态" value={filter} onChange={e => setFilter(e.target.value)} className="text-xs rounded-lg p-2">
              <option value="all">全部在线状态</option>
              {Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-4 py-2 rounded-full text-[12.5px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
              style={{ background: '#1D5BFF' }}
            >
              <Plus size={14} /> 新建账号
            </button>
          </div>
        </div>

        <div className="overflow-x-auto borv-scroll">
          <table className="w-full border-collapse text-left min-w-[980px]">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--admin-border)', color: 'var(--borv-ink-muted)' }} className="text-[12px]">
                <th className="py-2.5 px-2">账号</th>
                <th className="py-2.5 px-2 w-24">身份</th>
                <th className="py-2.5 px-2 w-24">状态</th>
                <th className="py-2.5 px-2 w-32">答题 / 正确率</th>
                <th className="py-2.5 px-2 w-36"><button onClick={() => setSort(sort === -1 ? 1 : -1)}>连续在线 {sort === -1 ? "↓" : sort ? "↑" : ""}</button></th>
                <th className="py-2.5 px-2 w-32">最近在线</th>
                <th className="py-2.5 px-2 w-32">注册时间</th>
                <th className="py-2.5 px-2 w-56 text-right">管理操作</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>
                    正在加载用户列表…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>
                    没有匹配的账号
                  </td>
                </tr>
              ) : (
                rows.map((u) => {
                  const isSelf = u.id === currentAdminId;
                  return (
                    <tr key={u.id} style={{ borderBottom: '1px solid var(--admin-border)' }} className="text-[13px]">
                      <td className="py-3 px-2 font-semibold" style={{ color: 'var(--borv-ink)' }}>
                        {u.username}
                        {u.adminNote && <span className="block max-w-40 truncate text-xs font-normal" style={{ color: 'var(--borv-ink-muted)' }}>{u.adminNote}</span>}
                        {isSelf && <span className="ml-1.5 text-[11px]" style={{ color: 'var(--admin-link, #1D5BFF)' }}>（我）</span>}
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                          style={{
                            background: u.role === 'admin' ? 'rgba(29,91,255,0.12)' : 'var(--admin-subtle)',
                            color: u.role === 'admin' ? 'var(--admin-link, #1D5BFF)' : 'var(--borv-ink-secondary)',
                          }}
                        >
                          {u.role === 'admin' ? '管理员' : '普通用户'}
                        </span>
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                          style={{
                            background: u.isBanned ? 'var(--borv-coral-soft)' : 'var(--borv-emerald-soft)',
                            color: u.isBanned ? 'var(--borv-coral-text)' : 'var(--borv-emerald-text)',
                          }}
                        >
                          {u.isBanned ? '已封禁' : '正常'}
                        </span>
                      </td>
                      <td className="py-3 px-2 font-mono-tab text-[12.5px]" style={{ color: 'var(--borv-ink-secondary)' }}>
                        {u.totalAnswers} 题 · {u.accuracyPct}%
                      </td>
                      <td className="py-3 px-2 font-mono-tab text-[12.5px]" style={{ color: 'var(--borv-ink-secondary)' }}>
                        <span style={{ color: u.presence === 'online' ? 'var(--admin-positive, #16865c)' : u.presence === 'away' ? 'var(--admin-warning, #a36a14)' : undefined }}>{labels[u.presence]}</span>
                        {u.presence !== 'offline' && ' ' + formatPresenceDuration(u.onlineDurationSec)}
                      </td>
                      <td className="py-3 px-2 font-mono-tab text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
                        {formatTimeShort(u.lastOnlineAt)}
                      </td>
                      <td className="py-3 px-2 font-mono-tab text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
                        {formatTimeShort(u.createdAt)}
                      </td>
                      <td className="py-3 px-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(u)}
                          className="p-1.5 rounded-full cursor-pointer mr-1"
                          style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
                          title="查看进度详情"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPwTarget(u);
                            setNewPw('');
                          }}
                          className="p-1.5 rounded-full cursor-pointer mr-1"
                          style={{ background: 'var(--admin-subtle)', color: 'var(--admin-link, #1D5BFF)' }}
                          title="重置密码"
                        >
                          <KeyRound size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleRoleToggle(u)}
                          className="p-1.5 rounded-full cursor-pointer mr-1 disabled:opacity-30"
                          style={{ background: 'var(--admin-subtle)', color: 'var(--borv-violet-text)' }}
                          title="切换管理员权限"
                        >
                          <Shield size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleBanToggle(u)}
                          className="p-1.5 rounded-full cursor-pointer mr-1 disabled:opacity-30"
                          style={{
                            background: u.isBanned ? 'var(--borv-emerald-soft)' : 'var(--borv-amber-soft)',
                            color: u.isBanned ? 'var(--borv-emerald-text)' : 'var(--borv-amber-text)',
                          }}
                          title={u.isBanned ? '解封账号' : '封禁账号'}
                        >
                          {u.isBanned ? <CheckCircle2 size={14} /> : <Ban size={14} />}
                        </button>
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleDelete(u)}
                          className="p-1.5 rounded-full cursor-pointer disabled:opacity-30"
                          style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                          title="删除账号"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create User Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(11,13,20,0.45)', backdropFilter: 'blur(6px) saturate(140%)', WebkitBackdropFilter: 'blur(6px) saturate(140%)' }}
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[400px] p-6 flex flex-col gap-3.5"
            style={{ background: 'var(--admin-card)', borderRadius: '24px', border: '1px solid var(--admin-border)', boxShadow: 'var(--admin-shadow)' }}
          >
            <h3 className="text-[17px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>新建用户账号</h3>
            <input
              required
              value={newUser.username}
              onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
              placeholder="用户名（2–32 位）"
              className="px-4 py-2.5 rounded-[14px] text-[14px] outline-none"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
            />
            <input
              required
              type="password"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              placeholder="初始密码（至少 6 位）"
              className="px-4 py-2.5 rounded-[14px] text-[14px] outline-none"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
            />
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value as 'user' | 'admin' })}
              className="px-4 py-2.5 rounded-[14px] text-[14px] outline-none"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
            >
              <option value="user">普通用户</option>
              <option value="admin">管理员</option>
            </select>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-full text-[13px] font-bold cursor-pointer" style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}>
                取消
              </button>
              <button type="submit" className="px-5 py-2 rounded-full text-[13px] font-bold text-white cursor-pointer" style={{ background: '#1D5BFF' }}>
                创建
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {pwTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(11,13,20,0.45)', backdropFilter: 'blur(6px) saturate(140%)', WebkitBackdropFilter: 'blur(6px) saturate(140%)' }}
          onClick={() => setPwTarget(null)}
        >
          <form
            onSubmit={handleResetPw}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[400px] p-6 flex flex-col gap-3.5"
            style={{ background: 'var(--admin-card)', borderRadius: '24px', border: '1px solid var(--admin-border)', boxShadow: 'var(--admin-shadow)' }}
          >
            <h3 className="text-[17px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
              重置「{pwTarget.username}」的密码
            </h3>
            <p className="text-[12.5px] m-0" style={{ color: 'var(--borv-ink-muted)' }}>
              重置后，该用户其他设备的登录状态会自动失效，需要用新密码重新登录。
            </p>
            <input
              required
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="输入新密码（至少 6 位）"
              className="px-4 py-2.5 rounded-[14px] text-[14px] outline-none"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
            />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setPwTarget(null)} className="px-4 py-2 rounded-full text-[13px] font-bold cursor-pointer" style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}>
                取消
              </button>
              <button type="submit" className="px-5 py-2 rounded-full text-[13px] font-bold text-white cursor-pointer" style={{ background: '#1D5BFF' }}>
                确认重置
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Single User Detail Modal */}
      {detailData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(11,13,20,0.45)', backdropFilter: 'blur(6px) saturate(140%)', WebkitBackdropFilter: 'blur(6px) saturate(140%)' }}
          onClick={() => setDetailData(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[660px] max-h-[85vh] overflow-y-auto borv-scroll p-6 flex flex-col gap-4"
            style={{ background: 'var(--admin-card)', borderRadius: '28px', border: '1px solid var(--admin-border)', boxShadow: 'var(--admin-shadow)' }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[18px] font-bold m-0" style={{ color: 'var(--borv-ink)' }}>
                  {detailData.user.username} 的学习档案
                </h3>
                <div className="text-[12px] mt-0.5" style={{ color: 'var(--borv-ink-muted)' }}>
                   {detail && <span className="block">{labels[detail.presence]} · 最近在线 {formatTimeShort(detail.lastOnlineAt)} · {detail.onlineSince ? '上线于 ' + formatTimeShort(detail.onlineSince) + ' · ' + formatPresenceDuration(detail.onlineDurationSec) : '上次时长 ' + formatPresenceDuration(detail.lastOnlineDurationSec)}</span>}
                  最近登录：{formatTimeShort(detailData.user.lastLoginAt)} · 最近同步：{formatTimeShort(detailData.user.lastSyncAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="admin-note" className="text-sm font-semibold">内部备注</label>
              <textarea id="admin-note" value={note} maxLength={500} rows={3} disabled={savingNote}
                onChange={e => setNote(e.target.value)} placeholder="仅管理员可见"
                className="w-full rounded-xl p-3 text-sm resize-y"
                style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }} />
              <div className="flex items-center justify-between gap-2 text-xs">
                <span>{note.length} / 500</span>
                <button type="button" onClick={saveNote}
                  disabled={savingNote || note.trim() === (detailData.user.adminNote ?? '')}
                  className="rounded-full bg-blue-600 text-white font-semibold px-4 py-2 disabled:opacity-50">
                  {savingNote ? '保存中…' : note.trim() ? '保存备注' : '清空备注'}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {detailData.subjects.length === 0 ? (
                <div className="py-6 text-center text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>
                  该用户还没有开始做题
                </div>
              ) : (
                detailData.subjects.map((s) => {
                  const subName = subjects.find((x) => x.id === s.subjectId)?.shortName || s.subjectId;
                  return (
                    <div key={s.subjectId} className="p-3.5 rounded-[16px] flex items-center justify-between gap-3" style={{ background: 'var(--admin-subtle)' }}>
                      <div>
                        <div className="text-[13.5px] font-bold" style={{ color: 'var(--borv-ink)' }}>{subName}</div>
                        <div className="text-[12px] font-mono-tab mt-0.5" style={{ color: 'var(--borv-ink-secondary)' }}>
                          已做 {s.answered} 题 · 正确率 {s.accuracyPct}% · 错题 {s.wrong} · 收藏 {s.bookmarks} · 模拟考 {s.examCount} 次
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleResetProgress(detailData.user.id, s.subjectId, subName)}
                        className="px-3 py-1.5 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                      >
                        <RotateCcw size={12} /> 清空该科
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {detailData.recentExams.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="text-[13px] font-bold" style={{ color: 'var(--borv-ink)' }}>近期模拟考记录</div>
                {detailData.recentExams.map((ex) => (
                  <div key={ex.id} className="px-3.5 py-2 rounded-[12px] flex items-center justify-between text-[12.5px]" style={{ background: 'var(--admin-subtle)' }}>
                    <span style={{ color: 'var(--borv-ink)' }}>{subjects.find((x) => x.id === ex.subjectId)?.shortName || ex.subjectId}</span>
                    <span className="font-mono-tab" style={{ color: 'var(--borv-ink-secondary)' }}>
                      {ex.score} 分（{ex.correct}/{ex.total}）· {formatTimeShort(ex.finishedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleResetProgress(detailData.user.id, 'all', '全部科目')}
                className="px-4 py-2 rounded-full text-[12.5px] font-bold cursor-pointer"
                style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
              >
                清空全部科目记录
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
