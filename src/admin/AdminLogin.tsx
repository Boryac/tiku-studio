import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Loader2, Lock, ShieldCheck, User } from 'lucide-react';
import { loginAccount, logoutAccount, type AuthUser } from '../utils/api';
import { BrandLogo } from '../components/BrandLogo';

interface AdminLoginProps {
  onSuccess: (user: AuthUser) => void;
  existingNonAdmin?: AuthUser | null;
}

export function AdminLogin({ onSuccess, existingNonAdmin }: AdminLoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    existingNonAdmin ? `当前账号「${existingNonAdmin.username}」没有后台管理权限，请使用管理员账号登录。` : null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = username.trim();
    if (!trimmed || !password) {
      setError('请输入管理员账号和密码');
      return;
    }
    setLoading(true);
    try {
      const user = await loginAccount(trimmed, password);
      if (user.role !== 'admin') {
        await logoutAccount().catch(() => {});
        setError('该账号不是管理员，无法进入管理后台。');
        return;
      }
      onSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请检查账号和密码');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center p-4"
      style={{
        background: 'radial-gradient(circle at 12% 10%, rgba(0,0,255,0.08), transparent 40%), radial-gradient(circle at 88% 85%, rgba(16,185,129,0.08), transparent 42%), var(--admin-bg)',
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: [0.22, 1.2, 0.36, 1] }}
        className="w-full max-w-[420px] p-7 sm:p-8 flex flex-col gap-5"
        style={{
          background: 'var(--admin-card)',
          borderRadius: '28px',
          border: '1px solid var(--admin-border)',
          boxShadow: 'var(--admin-shadow)',
        }}
      >
        <div className="flex flex-col items-center text-center gap-2.5">
          <div className="relative">
            <BrandLogo size={56} className="rounded-[16px] shadow-md" />
            <span
              className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center text-white shadow"
              style={{ background: 'var(--borv-klein)' }}
            >
              <ShieldCheck size={13} />
            </span>
          </div>
          <div>
            <h1 className="text-[22px] font-bold tracking-tight m-0" style={{ color: 'var(--borv-ink)' }}>
              Tiku 管理后台
            </h1>
            <p className="text-[13px] m-0 mt-1" style={{ color: 'var(--borv-ink-muted)' }}>
              请使用管理员账号登录以管理题库、用户与全站数据
            </p>
          </div>
        </div>

        {error && (
          <div
            className="px-4 py-2.5 rounded-[16px] text-[13px] font-medium"
            style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral)' }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="relative">
            <User size={16} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--borv-ink-muted)' }} />
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="管理员账号"
              className="w-full pl-11 pr-4 py-3 rounded-[16px] text-[14.5px] outline-none"
              style={{
                background: 'var(--admin-subtle)',
                border: '1px solid var(--admin-border)',
                color: 'var(--borv-ink)',
              }}
            />
          </div>

          <div className="relative">
            <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--borv-ink-muted)' }} />
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="管理员密码"
              className="w-full pl-11 pr-4 py-3 rounded-[16px] text-[14.5px] outline-none"
              style={{
                background: 'var(--admin-subtle)',
                border: '1px solid var(--admin-border)',
                color: 'var(--borv-ink)',
              }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-1 py-3.5 rounded-full text-[14.5px] font-bold text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-transform active:scale-[0.98]"
            style={{ background: 'var(--borv-klein)' }}
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            进入管理后台
          </button>
        </form>

        <a
          href="/bi/"
          className="inline-flex items-center justify-center gap-1.5 text-[13px] font-medium no-underline"
          style={{ color: 'var(--borv-ink-secondary)' }}
        >
          <ArrowLeft size={14} /> 返回刷题前台
        </a>
      </motion.div>
    </div>
  );
}
