import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Cloud, Loader2, Lock, User } from 'lucide-react';
import { fetchPublicConfig, loginAccount, registerAccount, type AuthUser } from '../utils/api';
import { soundSynth } from '../utils/soundSynth';
import { BrandLogo } from './BrandLogo';

interface AuthGateProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allowRegistration, setAllowRegistration] = useState(true);

  useEffect(() => {
    let alive = true;
    fetchPublicConfig()
      .then((cfg) => {
        if (!alive) return;
        setAllowRegistration(cfg.allowRegistration);
        if (!cfg.allowRegistration) setTab('login');
      })
      .catch(() => {
        // Default open on transient network issue
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('请输入用户名和密码');
      return;
    }
    if (tab === 'register') {
      if (password.length < 6) {
        setError('密码长度至少为 6 位');
        return;
      }
      if (password !== confirmPw) {
        setError('两次输入的密码不一致');
        return;
      }
    }

    setLoading(true);
    try {
      const user =
        tab === 'login'
          ? await loginAccount(trimmedUser, password)
          : await registerAccount(trimmedUser, password);
      soundSynth.correct();
      onAuthenticated(user);
    } catch (err) {
      soundSynth.wrong();
      setError(err instanceof Error ? err.message : '操作失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative z-10 min-h-screen w-full flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.22, 1.28, 0.36, 1] }}
        className="borv-glass w-full max-w-[420px] p-6 sm:p-8 flex flex-col gap-5"
        style={{ background: 'var(--borv-glass-strong)', borderRadius: 'var(--borv-r-lg)' }}
      >
        <div className="flex flex-col items-center text-center gap-2">
          <BrandLogo size={56} className="shadow-md rounded-[14px]" />
          <div>
            <h1 className="text-[22px] font-bold tracking-tight m-0">Tiku Studio</h1>
            <p className="text-[12.5px] m-0 mt-1 inline-flex items-center gap-1.5" style={{ color: 'var(--borv-ink-muted)' }}>
              <Cloud size={13} style={{ color: 'var(--borv-klein-text)' }} />
              登录后跨设备云同步进度、错题与 FSRS 曲线
            </p>
          </div>
        </div>

        <div className="p-1 rounded-full grid grid-cols-2 gap-1" style={{ background: 'var(--borv-surface-subtle)' }}>
          <button
            type="button"
            onClick={() => {
              soundSynth.click();
              setTab('login');
              setError(null);
            }}
            className="relative py-2 rounded-full text-[13px] font-bold cursor-pointer transition-colors"
            style={{ color: tab === 'login' ? '#0B0D14' : 'var(--borv-ink-secondary)' }}
          >
            {tab === 'login' && (
              <motion.span
                layoutId="auth-tab-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{ background: 'var(--borv-lime)' }}
              />
            )}
            <span className="relative z-10">登录账号</span>
          </button>
          <button
            type="button"
            disabled={!allowRegistration}
            onClick={() => {
              if (!allowRegistration) return;
              soundSynth.click();
              setTab('register');
              setError(null);
            }}
            className="relative py-2 rounded-full text-[13px] font-bold cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            style={{ color: tab === 'register' ? '#0B0D14' : 'var(--borv-ink-secondary)' }}
          >
            {tab === 'register' && (
              <motion.span
                layoutId="auth-tab-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{ background: 'var(--borv-lime)' }}
              />
            )}
            <span className="relative z-10">{allowRegistration ? '注册新账号' : '注册已暂停'}</span>
          </button>
        </div>

        {!allowRegistration && (
          <div
            className="px-3.5 py-2 rounded-[14px] text-[12.5px] font-medium"
            style={{ background: 'var(--borv-amber-soft)', color: 'var(--borv-amber-text)' }}
          >
            管理员当前已暂停新用户注册，请使用已有账号登录。
          </div>
        )}

        {error && (
          <div
            className="px-3.5 py-2.5 rounded-[14px] text-[13px] font-medium"
            style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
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
              placeholder="用户名（2–32 位中英文/数字）"
              className="w-full pl-11 pr-4 py-3 rounded-[18px] text-[14.5px] outline-none"
              style={{
                background: 'var(--borv-surface-subtle)',
                border: '1px solid var(--borv-glass-border)',
                color: 'var(--borv-ink)',
              }}
            />
          </div>

          <div className="relative">
            <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--borv-ink-muted)' }} />
            <input
              type="password"
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tab === 'login' ? '密码' : '设置密码（至少 6 位）'}
              className="w-full pl-11 pr-4 py-3 rounded-[18px] text-[14.5px] outline-none"
              style={{
                background: 'var(--borv-surface-subtle)',
                border: '1px solid var(--borv-glass-border)',
                color: 'var(--borv-ink)',
              }}
            />
          </div>

          {tab === 'register' && (
            <div className="relative">
              <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--borv-ink-muted)' }} />
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="再次确认密码"
                className="w-full pl-11 pr-4 py-3 rounded-[18px] text-[14.5px] outline-none"
                style={{
                  background: 'var(--borv-surface-subtle)',
                  border: '1px solid var(--borv-glass-border)',
                  color: 'var(--borv-ink)',
                }}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-1 py-3.5 rounded-full text-[14.5px] font-bold text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-transform active:scale-95"
            style={{ background: 'var(--borv-klein)' }}
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            {tab === 'login' ? '登录并进入刷题' : '创建账号并开始刷题'}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
