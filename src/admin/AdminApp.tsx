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
import { BrandLogo } from '../components/BrandLogo';
import { adminApi, type AdminOverviewData, type AdminWrongRankData } from './adminApi';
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
  const [tab, setTab] = useState<AdminTab>('overview');
  const [dark, setDark] = useState(() => localStorage.getItem('tiku_admin_theme') === 'dark');

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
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
    ['--admin-bg' as string]: dark ? '#0B0D14' : '#EBF2FB',
    ['--admin-card' as string]: dark ? '#141927' : '#FFFFFF',
    ['--admin-subtle' as string]: dark ? 'rgba(255,255,255,0.06)' : '#F3F7FD',
    ['--admin-border' as string]: dark ? 'rgba(255,255,255,0.09)' : 'rgba(226,232,240,0.85)',
    ['--admin-card-border' as string]: dark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.95)',
    ['--admin-shadow' as string]: dark
      ? '0 16px 40px -16px rgba(0,0,0,0.55)'
      : '0 14px 36px -14px rgba(30,64,175,0.11)',
    ['--admin-blue-grad' as string]: 'linear-gradient(135deg, #2E7BFF 0%, #1A5CFF 100%)',
    ['--admin-blue-glow' as string]: '0 8px 22px -6px rgba(26,92,255,0.45)',
    ['--admin-mint-bg' as string]: dark ? 'rgba(34,197,94,0.18)' : '#DCFCE7',
    ['--admin-mint-ink' as string]: dark ? '#4ADE80' : '#15803D',
    ['--admin-mint-dot' as string]: '#22C55E',
  } as React.CSSProperties;

  if (!authChecked) {
    return (
      <div
        style={{
          ...themeVars,
          background: dark ? '#0B0D14' : 'linear-gradient(155deg, #E7EFFA 0%, #F2F6FC 48%, #E4EEFA 100%)',
        }}
        className="min-h-screen flex items-center justify-center"
      >
        <Loader2 size={24} className="animate-spin" style={{ color: '#1A5CFF' }} />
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
          ? 'radial-gradient(circle at 15% 0%, rgba(46,123,255,0.16), transparent 38%), #0B0D14'
          : 'linear-gradient(155deg, #E7EFFA 0%, #F2F6FC 48%, #E4EEFA 100%)',
      }}
      className="min-h-screen w-full"
    >
      <Toaster position="top-center" richColors />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-5 flex flex-col gap-6">
        {/* VECTRA 3-Part Floating Top Navigation */}
        <header className="sticky top-4 z-40 flex items-center justify-between gap-4 flex-wrap lg:flex-nowrap">
          {/* Left: Minimalist Wordmark directly on canvas */}
          <div className="flex items-center gap-2.5 shrink-0">
            <BrandLogo size={32} className="rounded-[10px] shadow-sm" />
            <span
              className="text-[16px] font-extrabold tracking-[0.08em] uppercase"
              style={{ color: dark ? '#F4F6FB' : '#0F172A' }}
            >
              TIKU ADMIN
            </span>
          </div>

          {/* Center: Standalone Floating Translucent Pill Dock */}
          <nav className="order-3 lg:order-2 w-full lg:w-auto overflow-x-auto no-scrollbar flex justify-start lg:justify-center">
            <div
              className="inline-flex items-center gap-1 p-1.5 rounded-full min-w-max"
              style={{
                background: dark ? 'rgba(20,25,39,0.78)' : 'rgba(255,255,255,0.82)',
                backdropFilter: 'blur(20px) saturate(160%)',
                WebkitBackdropFilter: 'blur(20px) saturate(160%)',
                border: '1px solid var(--admin-card-border)',
                boxShadow: dark
                  ? '0 10px 28px -10px rgba(0,0,0,0.5)'
                  : '0 8px 24px -8px rgba(30,64,175,0.13)',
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
                    className="px-4 py-2 rounded-full text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
                    style={{
                      background: active ? 'var(--admin-blue-grad)' : 'transparent',
                      color: active ? '#FFFFFF' : dark ? 'rgba(244,246,251,0.72)' : '#475569',
                      boxShadow: active ? 'var(--admin-blue-glow)' : 'none',
                    }}
                  >
                    <Icon size={14} />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Right: Separate Floating Circular Utility Buttons + User Pill */}
          <div className="order-2 lg:order-3 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshData()}
              disabled={loading}
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
              style={{
                background: dark ? 'rgba(20,25,39,0.82)' : 'rgba(255,255,255,0.9)',
                border: '1px solid var(--admin-card-border)',
                color: dark ? '#F4F6FB' : '#334155',
                boxShadow: 'var(--admin-shadow)',
              }}
              title="刷新数据"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => setDark((v) => !v)}
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
              style={{
                background: dark ? 'rgba(20,25,39,0.82)' : 'rgba(255,255,255,0.9)',
                border: '1px solid var(--admin-card-border)',
                color: dark ? '#F4F6FB' : '#334155',
                boxShadow: 'var(--admin-shadow)',
              }}
              title="切换深浅色"
            >
              {dark ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <a
              href="/bi/"
              className="hidden sm:inline-flex items-center gap-1 h-9 px-3.5 rounded-full text-[12.5px] font-bold no-underline transition-transform active:scale-95"
              style={{
                background: dark ? 'rgba(20,25,39,0.82)' : 'rgba(255,255,255,0.9)',
                border: '1px solid var(--admin-card-border)',
                color: dark ? '#F4F6FB' : '#1E293B',
                boxShadow: 'var(--admin-shadow)',
              }}
            >
              刷题页 <ArrowUpRight size={13} />
            </a>
            <div
              className="h-9 pl-1.5 pr-1.5 rounded-full flex items-center gap-2"
              style={{
                background: dark ? 'rgba(20,25,39,0.82)' : 'rgba(255,255,255,0.92)',
                border: '1px solid var(--admin-card-border)',
                boxShadow: 'var(--admin-shadow)',
              }}
            >
              <span
                className="w-6 h-6 rounded-full text-[11px] font-extrabold text-white flex items-center justify-center shrink-0"
                style={{ background: 'var(--admin-blue-grad)' }}
              >
                {adminUser.username.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-[12.5px] font-bold hidden sm:inline" style={{ color: dark ? '#F4F6FB' : '#0F172A' }}>
                {adminUser.username}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral)' }}
                title="退出登录"
              >
                <LogOut size={12} />
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="pb-10">
          {!overview && tab === 'overview' ? (
            <div className="py-24 flex flex-col items-center gap-3 text-[13.5px]" style={{ color: dark ? 'rgba(244,246,251,0.58)' : '#64748B' }}>
              <Loader2 size={24} className="animate-spin" style={{ color: '#1A5CFF' }} />
              正在汇总全站数据…
            </div>
          ) : (
            <>
              {tab === 'overview' && overview && (
                <AdminOverview
                  data={overview}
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
