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
    ['--admin-bg' as string]: dark ? '#0B0D14' : '#EEF2F9',
    ['--admin-card' as string]: dark ? '#141927' : '#FFFFFF',
    ['--admin-subtle' as string]: dark ? 'rgba(255,255,255,0.06)' : '#F4F7FC',
    ['--admin-border' as string]: dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.06)',
    ['--admin-shadow' as string]: dark
      ? '0 14px 36px -12px rgba(0,0,0,0.45)'
      : '0 10px 30px -14px rgba(15,23,42,0.09)',
  } as React.CSSProperties;

  if (!authChecked) {
    return (
      <div style={themeVars} className="min-h-screen flex items-center justify-center bg-[var(--admin-bg)]">
        <Loader2 size={24} className="animate-spin" style={{ color: '#1D5BFF' }} />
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
        background:
          dark
            ? 'radial-gradient(circle at 12% 0%, rgba(29,91,255,0.16), transparent 36%), var(--admin-bg)'
            : 'radial-gradient(circle at 12% 0%, rgba(29,91,255,0.07), transparent 36%), radial-gradient(circle at 90% 10%, rgba(16,185,129,0.05), transparent 30%), var(--admin-bg)',
      }}
      className="min-h-screen w-full"
    >
      <Toaster position="top-center" richColors />

      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4 flex flex-col gap-5">
        {/* VECTRA-style Top Floating Translucent Pill Navbar */}
        <header
          className="sticky top-3 z-40 px-4 py-2.5 rounded-full flex items-center justify-between gap-3 flex-wrap lg:flex-nowrap"
          style={{
            background: dark ? 'rgba(20,25,39,0.78)' : 'rgba(255,255,255,0.78)',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            border: '1px solid var(--admin-border)',
            boxShadow: 'var(--admin-shadow)',
          }}
        >
          {/* Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <BrandLogo size={32} className="rounded-[10px]" />
            <div className="leading-tight">
              <div className="text-[14.5px] font-bold tracking-tight" style={{ color: 'var(--borv-ink)' }}>
                TIKU ADMIN
              </div>
              <div className="text-[10.5px] hidden sm:block" style={{ color: 'var(--borv-ink-muted)' }}>
                后台管理与数据中心
              </div>
            </div>
          </div>

          {/* Center Pill Tabs */}
          <nav className="order-3 lg:order-2 w-full lg:w-auto overflow-x-auto no-scrollbar">
            <div
              className="inline-flex items-center gap-1 p-1 rounded-full min-w-max"
              style={{ background: 'var(--admin-subtle)' }}
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTab(item.key)}
                    className="px-3.5 py-1.5 rounded-full text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
                    style={{
                      background: active ? '#1D5BFF' : 'transparent',
                      color: active ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                      boxShadow: active ? '0 4px 12px -4px rgba(29,91,255,0.45)' : 'none',
                    }}
                  >
                    <Icon size={14} />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Right Controls */}
          <div className="order-2 lg:order-3 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void refreshData()}
              disabled={loading}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink-secondary)' }}
              title="刷新数据"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => setDark((v) => !v)}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink-secondary)' }}
              title="切换深浅色"
            >
              {dark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <a
              href="/bi/"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[12px] font-bold no-underline"
              style={{ background: 'var(--admin-subtle)', color: 'var(--borv-ink)' }}
            >
              刷题页 <ArrowUpRight size={13} />
            </a>
            <div
              className="pl-2.5 pr-1.5 py-1 rounded-full flex items-center gap-2"
              style={{ background: 'var(--admin-subtle)' }}
            >
              <span className="text-[12px] font-bold" style={{ color: 'var(--borv-ink)' }}>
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
            <div className="py-20 flex flex-col items-center gap-3 text-[13.5px]" style={{ color: 'var(--borv-ink-muted)' }}>
              <Loader2 size={24} className="animate-spin" style={{ color: '#1D5BFF' }} />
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
