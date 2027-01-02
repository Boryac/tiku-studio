import { useCallback, useEffect, useState } from 'react';
import { Toaster, toast } from 'sonner';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  LayoutDashboard,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Settings2,
  Sun,
  Users,
} from 'lucide-react';
import rawSubjects from '../data/subjects.json';
import type { SubjectBank } from '../types/quiz';
import { fetchMe, logoutAccount, type AuthUser } from '../utils/api';
import { usePresence } from '../hooks/usePresence';
import { BrandLogo } from '../components/BrandLogo';
import { adminApi, type AdminOverviewData, type AdminPresenceSample, type AdminWrongRankData } from './adminApi';
import { AdminLogin } from './AdminLogin';
import { AdminOverview } from './AdminOverview';
import { AdminWrongRank } from './AdminWrongRank';
import { AdminBankManager } from './AdminBankManager';
import { AdminUserManager } from './AdminUserManager';
import { AdminSystemPanel } from './AdminSystemPanel';

type AdminTab = 'overview' | 'wrong' | 'bank' | 'users' | 'system';

const NAV_ITEMS: Array<{ key: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'overview', label: '数据总览', icon: LayoutDashboard },
  { key: 'wrong', label: '错题排行', icon: AlertTriangle },
  { key: 'bank', label: '题库维护', icon: BookOpen },
  { key: 'users', label: '用户管理', icon: Users },
  { key: 'system', label: '系统与安全', icon: Settings2 },
];

export default function AdminApp() {
  const [authChecked, setAuthChecked] = useState(false);
  const [adminUser, setAdminUser] = useState<AuthUser | null>(null);
  const [nonAdminUser, setNonAdminUser] = useState<AuthUser | null>(null);
  usePresence(adminUser?.id ?? nonAdminUser?.id ?? null);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [dark, setDark] = useState(() => localStorage.getItem('tiku_admin_theme') === 'dark');

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [presence, setPresence] = useState<AdminPresenceSample | null>(null);
  const [wrongData, setWrongData] = useState<AdminWrongRankData | null>(null);
  const [subjects, setSubjects] = useState<SubjectBank[]>(() => rawSubjects as SubjectBank[]);
  const [bankVersion, setBankVersion] = useState(0);
  const [hasBankOverride, setHasBankOverride] = useState(false);
  const [loading, setLoading] = useState(false);
  const [initialEdit, setInitialEdit] = useState<{ subjectId: string; uid: string } | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-borv-theme', dark ? 'dark' : 'iridescent');
    localStorage.setItem('tiku_admin_theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    let alive = true;
    fetchMe()
      .then((u) => {
        if (!alive) return;
        if (u?.role === 'admin') {
          setAdminUser(u);
        } else if (u) {
          setNonAdminUser(u);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setAuthChecked(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const refreshData = useCallback(async () => {
    if (!adminUser) return;
    setLoading(true);
    try {
      const [ov, wr, bk] = await Promise.all([
        adminApi.overview(),
        adminApi.wrongRank('', 200),
        adminApi.getBank(),
      ]);
      setOverview(ov);
      setWrongData(wr);
      setBankVersion(bk.version);
      setHasBankOverride(bk.hasOverride);
      if (bk.hasOverride && Array.isArray(bk.subjects) && bk.subjects.length > 0) {
        setSubjects(bk.subjects);
      } else {
        setSubjects(rawSubjects as SubjectBank[]);
      }
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        setAdminUser(null);
      } else {
        toast.error(err instanceof Error ? err.message : '加载后台数据失败');
      }
    } finally {
      setLoading(false);
    }
  }, [adminUser]);

  useEffect(() => {
    if (adminUser) {
      void refreshData();
    }
  }, [adminUser, refreshData]);

  useEffect(() => {
    setPresence(null);
    if (!adminUser) return;
    let alive = true;
    let inFlight = false;
    const updatePresence = async () => {
      if (inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const data = await adminApi.presence();
        if (alive) setPresence({ ...data, receivedAt: performance.now() });
      } catch {
        // The next refresh retries without interrupting the administrator's work.
      } finally {
        inFlight = false;
      }
    };
    void updatePresence();
    const timer = window.setInterval(() => void updatePresence(), 15_000);
    document.addEventListener('visibilitychange', updatePresence);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', updatePresence);
    };
  }, [adminUser]);

  const handleEditQuestion = (subjectId: string, uid: string) => {
    setInitialEdit({ subjectId, uid });
    setTab('bank');
  };

  const handleLogout = async () => {
    await logoutAccount().catch(() => {});
    setAdminUser(null);
    setNonAdminUser(null);
    toast.success('已退出管理后台');
  };

  const themeVars = {
    ['--admin-bg' as string]: dark ? '#10151D' : '#EEF2F8',
    ['--admin-card' as string]: dark ? '#1A222E' : '#FFFFFF',
    ['--admin-subtle' as string]: dark ? '#253142' : '#F5F8FC',
    ['--admin-border' as string]: dark ? '#3B485B' : '#E8EEF5',
    ['--admin-card-border' as string]: dark ? '#3B485B' : '#EBF0F7',
    ['--admin-shadow' as string]: dark
      ? '0 10px 28px -12px rgba(0,0,0,0.48)'
      : '0 4px 20px rgba(15,23,42,0.04)',
    ['--admin-blue-grad' as string]: dark ? '#365fc7' : 'linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)',
    ['--admin-blue-glow' as string]: '0 6px 16px -4px rgba(37,99,235,0.34)',
    ['--admin-mint-bg' as string]: dark ? 'rgba(34,197,94,0.16)' : '#E8FBEF',
    ['--admin-mint-circle' as string]: dark ? 'rgba(34,197,94,0.22)' : '#DCFCE7',
    ['--admin-mint-ink' as string]: dark ? '#4ADE80' : '#15803D',
    ['--admin-mint-dot' as string]: '#22C55E',
  } as React.CSSProperties;

  if (!authChecked) {
    return (
      <div
        style={{
          ...themeVars,
          background: dark ? '#10151D' : 'linear-gradient(160deg, #EDF2F8 0%, #F5F8FC 55%, #ECF1F8 100%)',
        }}
        className="min-h-screen flex items-center justify-center"
      >
        <Loader2 size={22} className="animate-spin" style={{ color: 'var(--admin-link, #2563EB)' }} />
      </div>
    );
  }

  if (!adminUser) {
    return (
      <div style={themeVars}>
        <Toaster position="top-center" richColors />
        <AdminLogin
          existingNonAdmin={nonAdminUser}
          onSuccess={(u) => {
            setNonAdminUser(null);
            setAdminUser(u);
          }}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        ...themeVars,
        background: dark
          ? 'radial-gradient(circle at 18% 0%, rgba(89,129,194,0.09), transparent 40%), #10151D'
          : 'linear-gradient(160deg, #EDF2F8 0%, #F5F8FC 55%, #ECF1F8 100%)',
      }}
      className="min-h-screen w-full"
    >
      <Toaster position="top-center" richColors />

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 sm:py-5 flex flex-col gap-5">
        {/* Minimalist 3-part Floating Top Header matching VECTRA */}
        <header className="sticky top-3 z-40 flex items-center justify-between gap-3 flex-wrap lg:flex-nowrap">
          {/* Left: Tracked clean wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <BrandLogo size={28} className="rounded-[8px]" />
            <span
              className="text-[14px] font-semibold tracking-[0.14em] uppercase"
              style={{ color: dark ? '#F4F6FB' : '#1E293B' }}
            >
              TIKU ADMIN
            </span>
          </div>

          {/* Center: Whisper-light translucent pill dock */}
          <nav className="order-3 lg:order-2 w-full lg:w-auto overflow-x-auto no-scrollbar flex justify-start lg:justify-center">
            <div
              className="inline-flex items-center gap-0.5 p-1 rounded-full min-w-max"
              style={{
                background: dark ? 'rgba(20,25,39,0.78)' : 'rgba(255,255,255,0.88)',
                backdropFilter: 'blur(16px) saturate(150%)',
                WebkitBackdropFilter: 'blur(16px) saturate(150%)',
                border: '1px solid var(--admin-card-border)',
                boxShadow: 'var(--admin-shadow)',
              }}
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTab(item.key)}
                    className="px-3.5 py-1.5 rounded-full text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
                    style={{
                      background: active ? 'var(--admin-blue-grad)' : 'transparent',
                      color: active ? '#FFFFFF' : dark ? '#CED9E9' : '#64748B',
                      boxShadow: active ? 'var(--admin-blue-glow)' : 'none',
                    }}
                  >
                    <Icon size={14} strokeWidth={1.6} />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Right: Crisp 36px circular utility buttons */}
          <div className="order-2 lg:order-3 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshData()}
              disabled={loading}
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
              style={{
                background: dark ? 'rgba(20,25,39,0.85)' : '#FFFFFF',
                border: '1px solid var(--admin-card-border)',
                color: dark ? '#CBD5E1' : '#475569',
                boxShadow: 'var(--admin-shadow)',
              }}
              title="刷新数据"
            >
              <RefreshCw size={14} strokeWidth={1.6} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => setDark((v) => !v)}
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
              style={{
                background: dark ? 'rgba(20,25,39,0.85)' : '#FFFFFF',
                border: '1px solid var(--admin-card-border)',
                color: dark ? '#CBD5E1' : '#475569',
                boxShadow: 'var(--admin-shadow)',
              }}
              title="切换深浅色"
            >
              {dark ? <Sun size={14} strokeWidth={1.6} /> : <Moon size={14} strokeWidth={1.6} />}
            </button>
            <a
              href="/bi/"
              className="hidden sm:inline-flex items-center gap-1 h-9 px-3 rounded-full text-[12px] font-medium no-underline transition-transform active:scale-95"
              style={{
                background: dark ? 'rgba(20,25,39,0.85)' : '#FFFFFF',
                border: '1px solid var(--admin-card-border)',
                color: dark ? '#E2E8F0' : '#334155',
                boxShadow: 'var(--admin-shadow)',
              }}
            >
              刷题页 <ArrowUpRight size={13} strokeWidth={1.6} />
            </a>
            <div
              className="h-9 pl-1.5 pr-1.5 rounded-full flex items-center gap-2"
              style={{
                background: dark ? 'rgba(20,25,39,0.85)' : '#FFFFFF',
                border: '1px solid var(--admin-card-border)',
                boxShadow: 'var(--admin-shadow)',
              }}
            >
              <span
                className="w-6 h-6 rounded-full text-[11px] font-semibold text-white flex items-center justify-center shrink-0"
                style={{ background: 'var(--admin-blue-grad)' }}
              >
                {adminUser.username.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-[12px] font-medium hidden sm:inline" style={{ color: dark ? '#F4F6FB' : '#1E293B' }}>
                {adminUser.username}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
                title="退出登录"
              >
                <LogOut size={12} strokeWidth={1.6} />
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="pb-8">
          {!overview && tab === 'overview' ? (
            <div className="py-24 flex flex-col items-center gap-3 text-[13px]" style={{ color: dark ? '#B3C3D9' : '#64748B' }}>
              <Loader2 size={22} className="animate-spin" style={{ color: 'var(--admin-link, #2563EB)' }} />
              正在汇总全站数据…
            </div>
          ) : (
            <>
              {tab === 'overview' && overview && (
                <AdminOverview
                  data={presence ? {
                    ...overview,
                    kpis: {
                      ...overview.kpis,
                      onlineUsers: presence.onlineUsers,
                      awayUsers: presence.awayUsers,
                      offlineUsers: presence.offlineUsers,
                    },
                  } : overview}
                  subjects={subjects}
                  topWrongItems={wrongData?.items || []}
                  dark={dark}
                  onJumpToTab={setTab}
                  onEditQuestion={handleEditQuestion}
                />
              )}
              {tab === 'wrong' && wrongData && (
                <AdminWrongRank
                  data={wrongData}
                  subjects={subjects}
                  dark={dark}
                  onEditQuestion={handleEditQuestion}
                />
              )}
              {tab === 'bank' && (
                <AdminBankManager
                  subjects={subjects}
                  bankVersion={bankVersion}
                  hasOverride={hasBankOverride}
                  wrongItems={wrongData?.items || []}
                  initialEdit={initialEdit}
                  onClearInitialEdit={() => setInitialEdit(null)}
                  onSaved={(newSubjects, ver, isOver) => {
                    setSubjects(newSubjects);
                    setBankVersion(ver);
                    setHasBankOverride(isOver);
                    void refreshData();
                  }}
                />
              )}
              {tab === 'users' && (
                <AdminUserManager
                  currentAdminId={adminUser.id}
                  subjects={subjects}
                  presence={presence}
                  onDataChanged={() => void refreshData()}
                />
              )}
              {tab === 'system' && (
                <AdminSystemPanel onConfigChanged={() => void refreshData()} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
