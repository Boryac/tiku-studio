import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { containsEmoji, EMOJI_VALIDATION_MESSAGE, stripEmoji } from '../utils/emoji';
import {
  CheckCircle2,
  Database,
  Download,
  History,
  Megaphone,
  Save,
  UserPlus,
} from 'lucide-react';
import {
  adminApi,
  AUDIT_ACTION_LABELS,
  formatBytes,
  formatTimeShort,
  formatUptime,
  type AdminAuditLog,
  type AdminSystemData,
} from './adminApi';

interface AdminSystemPanelProps {
  onConfigChanged: () => void;
}

export function AdminSystemPanel({ onConfigChanged }: AdminSystemPanelProps) {
  const [sys, setSys] = useState<AdminSystemData | null>(null);
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const [allowReg, setAllowReg] = useState(true);
  const [annEnabled, setAnnEnabled] = useState(false);
  const [annText, setAnnText] = useState('');
  const [annTone, setAnnTone] = useState<'info' | 'warning' | 'success'>('info');

  const loadAll = useCallback(async () => {
    try {
      const [sRes, lRes] = await Promise.all([adminApi.getSystem(), adminApi.auditLogs(actionFilter, 100)]);
      setSys(sRes);
      setAllowReg(sRes.allowRegistration);
      setAnnEnabled(sRes.announcement.enabled);
      setAnnText(sRes.announcement.text);
      setAnnTone(sRes.announcement.tone);
      setLogs(lRes.logs);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载系统设置失败');
    }
  }, [actionFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSave = async () => {
    if (containsEmoji(annText) && annText !== sys?.announcement.text) {
      toast.error(EMOJI_VALIDATION_MESSAGE);
      return;
    }
    setSaving(true);
    try {
      await adminApi.updateSystem({
        allowRegistration: allowReg,
        announcement: {
          enabled: annEnabled,
          text: annText.trim(),
          tone: annTone,
          updatedAt: Date.now(),
        },
      });
      toast.success('系统设置已保存并立即生效');
      onConfigChanged();
      void loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    setDownloading(true);
    try {
      const fname = await adminApi.downloadBackup();
      toast.success(`已开始下载备份：${fname}`);
      void loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '下载备份失败');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Announcement & Registration Settings */}
        <section
          className="lg:col-span-7 p-6 flex flex-col gap-5"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[16.5px] font-bold m-0 flex items-center gap-2" style={{ color: 'var(--borv-ink)' }}>
              <Megaphone size={17} style={{ color: 'var(--admin-link, #1D5BFF)' }} /> 全站公告与注册开关
            </h3>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 rounded-full text-[12.5px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{ background: '#1D5BFF' }}
            >
              <Save size={14} /> {saving ? '保存中…' : '保存设置'}
            </button>
          </div>

          <div className="p-4 rounded-[18px] flex items-center justify-between gap-4" style={{ background: 'var(--admin-subtle)' }}>
            <div className="flex items-center gap-3">
              <UserPlus size={18} style={{ color: allowReg ? 'var(--borv-emerald-text)' : 'var(--borv-amber-text)' }} />
              <div>
                <div className="text-[13.5px] font-bold" style={{ color: 'var(--borv-ink)' }}>允许新用户注册</div>
                <div className="text-[12px]" style={{ color: 'var(--borv-ink-muted)' }}>
                  关闭后，登录页会自动暂停注册按钮，仅允许已有账号登录
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAllowReg((v) => !v)}
              className="px-3.5 py-1.5 rounded-full text-[12px] font-bold cursor-pointer shrink-0"
              style={{
                background: allowReg ? 'var(--borv-emerald-soft)' : 'var(--borv-amber-soft)',
                color: allowReg ? 'var(--borv-emerald-text)' : 'var(--borv-amber-text)',
              }}
            >
              {allowReg ? '已开启' : '已暂停'}
            </button>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-bold" style={{ color: 'var(--borv-ink)' }}>前台顶部公告横幅</span>
              <button
                type="button"
                onClick={() => setAnnEnabled((v) => !v)}
                className="px-3.5 py-1.5 rounded-full text-[12px] font-bold cursor-pointer"
                style={{
                  background: annEnabled ? 'var(--borv-emerald-soft)' : 'var(--admin-subtle)',
                  color: annEnabled ? 'var(--borv-emerald-text)' : 'var(--borv-ink-secondary)',
                }}
              >
                {annEnabled ? '展示中' : '已隐藏'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {([
                ['info', '蓝色通知'],
                ['warning', '橙色提醒'],
                ['success', '绿色喜讯'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAnnTone(key)}
                  className="px-3 py-1 rounded-full text-[12px] font-bold cursor-pointer"
                  style={{
                    background: annTone === key ? '#1D5BFF' : 'var(--admin-subtle)',
                    color: annTone === key ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={stripEmoji(annText)}
              onChange={(e) => {
                if (containsEmoji(e.target.value)) { toast.error(EMOJI_VALIDATION_MESSAGE); return; }
                setAnnText(e.target.value);
              }}
              placeholder="例如：距离期末考试还有 5 天，建议优先刷一遍「大家易错」和模拟考试！"
              className="px-4 py-3 rounded-[16px] text-[13.5px] outline-none resize-y"
              style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
            />
          </div>
        </section>

        {/* Backup & System Info */}
        <section
          className="lg:col-span-5 p-6 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--admin-card)',
            borderRadius: '24px',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          <div className="flex flex-col gap-3">
            <h3 className="text-[16.5px] font-bold m-0 flex items-center gap-2" style={{ color: 'var(--borv-ink)' }}>
              <Database size={17} style={{ color: 'var(--borv-emerald-text)' }} /> 数据安全与备份
            </h3>
            <div className="flex flex-col gap-2">
              {[
                { label: '数据库文件体积', value: sys ? formatBytes(sys.stats.dbSizeBytes) : '-' },
                { label: '注册用户总数', value: sys ? `${sys.stats.totalUsers} 人` : '-' },
                { label: '当前有效登录会话', value: sys ? `${sys.stats.activeSessions} 个` : '-' },
                { label: '服务连续运行时长', value: sys ? formatUptime(sys.stats.uptimeSec) : '-' },
                { label: '累计操作日志条数', value: sys ? `${sys.stats.auditLogCount} 条` : '-' },
              ].map((item) => (
                <div key={item.label} className="px-3.5 py-2.5 rounded-[14px] flex items-center justify-between text-[13px]" style={{ background: 'var(--admin-subtle)' }}>
                  <span className="flex items-center gap-2" style={{ color: 'var(--borv-ink-secondary)' }}>
                    <CheckCircle2 size={14} style={{ color: 'var(--borv-emerald-text)' }} />
                    {item.label}
                  </span>
                  <strong className="font-mono-tab" style={{ color: 'var(--borv-ink)' }}>{item.value}</strong>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadBackup}
            className="w-full py-3 rounded-full text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
            style={{ background: 'var(--admin-mint-bg)', color: 'var(--admin-mint-ink)' }}
          >
            <Download size={16} /> {downloading ? '正在打包快照…' : '一键下载完整数据库备份 (.db)'}
          </button>
        </section>
      </div>

      {/* Audit Logs */}
      <section
        className="p-5 flex flex-col gap-3"
        style={{
          background: 'var(--admin-card)',
          borderRadius: '24px',
          border: '1px solid var(--admin-border)',
          boxShadow: 'var(--admin-shadow)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[16px] font-bold m-0 flex items-center gap-2" style={{ color: 'var(--borv-ink)' }}>
            <History size={16} style={{ color: 'var(--admin-link, #1D5BFF)' }} /> 后台操作记录
          </h3>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold outline-none cursor-pointer"
            style={{ background: 'var(--admin-subtle)', border: '1px solid var(--admin-border)', color: 'var(--borv-ink)' }}
          >
            <option value="">全部动作</option>
            {Object.entries(AUDIT_ACTION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto borv-scroll">
          <table className="w-full border-collapse text-left min-w-[680px]">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--admin-border)', color: 'var(--borv-ink-muted)' }} className="text-[12px]">
                <th className="py-2 px-2 w-32">时间</th>
                <th className="py-2 px-2 w-28">管理员</th>
                <th className="py-2 px-2 w-32">动作</th>
                <th className="py-2 px-2 w-36">对象</th>
                <th className="py-2 px-2">说明</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[13px]" style={{ color: 'var(--borv-ink-muted)' }}>
                    暂无操作记录
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} style={{ borderBottom: '1px solid var(--admin-border)' }} className="text-[12.5px]">
                    <td className="py-2.5 px-2 font-mono-tab" style={{ color: 'var(--borv-ink-muted)' }}>
                      {formatTimeShort(l.createdAt)}
                    </td>
                    <td className="py-2.5 px-2 font-semibold" style={{ color: 'var(--borv-ink)' }}>{l.adminName}</td>
                    <td className="py-2.5 px-2">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold" style={{ background: 'rgba(29,91,255,0.1)', color: 'var(--admin-link, #1D5BFF)' }}>
                        {AUDIT_ACTION_LABELS[l.action] || l.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-mono-tab" style={{ color: 'var(--borv-ink-secondary)' }}>{l.target}</td>
                    <td className="py-2.5 px-2 text-[11.5px] font-mono-tab" style={{ color: 'var(--borv-ink-muted)' }}>
                      {Object.keys(l.detail || {}).length > 0 ? JSON.stringify(l.detail) : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
