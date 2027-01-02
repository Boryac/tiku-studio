import { useEffect, useState, type MouseEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Drawer } from 'vaul';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  Cloud,
  Database,
  FileText,
  Flame,
  Headphones,
  Highlighter,
  Layers,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  Network,
  Palette,
  RefreshCw,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { UserPrefs } from '../types/quiz';
import type { AuthUser } from '../utils/api';
import type { SyncStatus } from '../hooks/useQuizStore';
import { soundSynth } from '../utils/soundSynth';
import { AccountProfileForm } from './AccountProfileForm';

type SettingsTab = 'tools' | 'study' | 'appearance' | 'account';

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser;
  onProfileUpdated: (user: AuthUser) => void;
  syncStatus: SyncStatus;
  syncLabel: string;
  syncColor: string;
  prefs: UserPrefs;
  isFullscreen: boolean;
  onUpdatePrefs: (patch: Partial<UserPrefs>) => void;
  onToggleTheme: (e: MouseEvent<HTMLButtonElement>) => void;
  onToggleFullscreen: () => void;
  onForceSync: () => void;
  onOpenBlitz: () => void;
  onOpenSmartDeck: () => void;
  onOpenConceptGraph: () => void;
  onOpenAudio: () => void;
  onOpenCheatSheet: () => void;
  onOpenAnalytics: () => void;
  onOpenSchedule: () => void;
  onOpenRedo: () => void;
  onOpenDataManager: () => void;
  onLogout: () => void;
}

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof Wrench }> = [
  { id: 'tools', label: '冲刺工具', icon: Wrench },
  { id: 'study', label: '刷题与记忆', icon: SlidersHorizontal },
  { id: 'appearance', label: '外观与交互', icon: Palette },
  { id: 'account', label: '账号与数据', icon: User },
];

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 640px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

interface SwitchPillProps {
  checked: boolean;
}

function SwitchPill({ checked }: SwitchPillProps) {
  return (
    <span
      className="w-10 h-5.5 rounded-full p-0.5 flex items-center shrink-0"
      style={{
        background: checked ? 'var(--borv-lime)' : 'var(--borv-surface-hover)',
        justifyContent: checked ? 'flex-end' : 'flex-start',
      }}
    >
      <span
        className="w-4.5 h-4.5 rounded-full shadow-xs"
        style={{ background: checked ? '#0B0D14' : '#FFFFFF' }}
      />
    </span>
  );
}

export function SettingsModal({
  open,
  onClose,
  user,
  onProfileUpdated,
  syncStatus,
  syncLabel,
  syncColor,
  prefs,
  isFullscreen,
  onUpdatePrefs,
  onToggleTheme,
  onToggleFullscreen,
  onForceSync,
  onOpenBlitz,
  onOpenSmartDeck,
  onOpenConceptGraph,
  onOpenAudio,
  onOpenCheatSheet,
  onOpenAnalytics,
  onOpenSchedule,
  onOpenRedo,
  onOpenDataManager,
  onLogout,
}: SettingsModalProps) {
  const isDesktop = useIsDesktop();
  const [tab, setTab] = useState<SettingsTab>('tools');

  useEffect(() => {
    if (open) setTab('tools');
  }, [open]);

  useEffect(() => {
    if (!open || !isDesktop) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isDesktop, onClose]);

  const wrongThreshold: 1 | 2 = prefs.wrongRemoveThreshold ?? 1;

  const openAndClose = (fn: () => void) => {
    soundSynth.click();
    onClose();
    fn();
  };

  const tools = [
    { label: '60 秒闪电战', icon: Flame, color: 'var(--borv-coral-text)', bg: 'var(--borv-coral-soft)', onClick: onOpenBlitz },
    { label: '智能卡组', icon: Layers, color: 'var(--borv-klein-text)', bg: 'var(--borv-klein-soft)', onClick: onOpenSmartDeck },
    { label: '概念图谱', icon: Network, color: 'var(--borv-klein-text)', bg: 'var(--borv-klein-soft)', onClick: onOpenConceptGraph },
    { label: '通勤听题', icon: Headphones, color: 'var(--borv-klein-text)', bg: 'var(--borv-klein-soft)', onClick: onOpenAudio },
    { label: '速记纸 A4', icon: FileText, color: 'var(--borv-klein-text)', bg: 'var(--borv-klein-soft)', onClick: onOpenCheatSheet },
    { label: '学习统计', icon: BarChart3, color: 'var(--borv-emerald-text)', bg: 'var(--borv-emerald-soft)', onClick: onOpenAnalytics },
    { label: '考试安排', icon: Calendar, color: 'var(--borv-amber-text)', bg: 'var(--borv-amber-soft)', onClick: onOpenSchedule },
  ];

  const renderPanelContent = () => {
    if (tab === 'tools') {
      return (
        <div className="grid grid-cols-2 gap-2.5">
          {tools.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => openAndClose(item.onClick)}
                className="p-3.5 rounded-[20px] flex items-center gap-3 text-left cursor-pointer active:scale-[0.98]"
                style={{
                  background: 'var(--borv-surface-subtle)',
                  border: '1px solid var(--borv-glass-border)',
                  color: 'var(--borv-ink)',
                }}
              >
                <span
                  className="w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0"
                  style={{ background: item.bg, color: item.color }}
                >
                  <Icon size={17} />
                </span>
                <span className="text-[13px] font-bold leading-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      );
    }

    if (tab === 'study') {
      return (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              soundSynth.click();
              onUpdatePrefs({ autoNext: !prefs.autoNext });
            }}
            className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center justify-between gap-3 cursor-pointer"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-semibold">
              <Zap size={16} style={{ color: prefs.autoNext ? 'var(--borv-klein-text)' : 'var(--borv-ink-muted)' }} />
              自动下一题
            </span>
            <SwitchPill checked={prefs.autoNext} />
          </button>

          <div
            className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center justify-between gap-3"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-semibold">
              <AlertCircle size={16} style={{ color: 'var(--borv-coral-text)' }} />
              错题移出
            </span>
            <div
              className="p-0.5 rounded-full inline-flex items-center gap-0.5"
              style={{ background: 'var(--borv-glass-strong)' }}
            >
              {([1, 2] as const).map((val) => {
                const active = wrongThreshold === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      soundSynth.click();
                      onUpdatePrefs({ wrongRemoveThreshold: val });
                    }}
                    className="px-2.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer"
                    style={{
                      background: active ? 'var(--borv-lime)' : 'transparent',
                      color: active ? '#0B0D14' : 'var(--borv-ink-secondary)',
                    }}
                  >
                    {val === 1 ? '答对1次' : '连对2次'}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundSynth.click();
              onUpdatePrefs({ shuffleOptions: !prefs.shuffleOptions });
            }}
            className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center justify-between gap-3 cursor-pointer"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-semibold">
              <Shuffle size={16} style={{ color: prefs.shuffleOptions ? 'var(--borv-klein-text)' : 'var(--borv-ink-muted)' }} />
              选项洗牌
            </span>
            <SwitchPill checked={Boolean(prefs.shuffleOptions)} />
          </button>

          <button
            type="button"
            onClick={() => {
              soundSynth.click();
              onUpdatePrefs({ highlightTraps: prefs.highlightTraps === false ? true : false });
            }}
            className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center justify-between gap-3 cursor-pointer"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-semibold">
              <Highlighter size={16} style={{ color: prefs.highlightTraps !== false ? 'var(--borv-klein-text)' : 'var(--borv-ink-muted)' }} />
              避坑词高亮
            </span>
            <SwitchPill checked={prefs.highlightTraps !== false} />
          </button>

          <button
            type="button"
            onClick={() => {
              soundSynth.click();
              onUpdatePrefs({ askConfidence: prefs.askConfidence === false ? true : false });
            }}
            className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center justify-between gap-3 cursor-pointer"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-semibold">
              <Sparkles size={16} style={{ color: prefs.askConfidence !== false ? 'var(--borv-klein-text)' : 'var(--borv-ink-muted)' }} />
              把握度校准
            </span>
            <SwitchPill checked={prefs.askConfidence !== false} />
          </button>
        </div>
      );
    }

    if (tab === 'appearance') {
      return (
        <div className="flex flex-col gap-2">
          <div
            className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center justify-between gap-3"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-semibold">
              {prefs.theme === 'dark' ? (
                <Sun size={16} style={{ color: 'var(--borv-amber-text)' }} />
              ) : (
                <Moon size={16} style={{ color: 'var(--borv-klein-text)' }} />
              )}
              主题
            </span>
            <div
              className="p-0.5 rounded-full inline-flex items-center gap-0.5"
              style={{ background: 'var(--borv-glass-strong)' }}
            >
              <button
                type="button"
                onClick={(e) => {
                  if (prefs.theme !== 'iridescent') onToggleTheme(e);
                }}
                className="px-3 py-1 rounded-full text-[11.5px] font-bold cursor-pointer"
                style={{
                  background: prefs.theme !== 'dark' ? 'var(--borv-lime)' : 'transparent',
                  color: prefs.theme !== 'dark' ? '#0B0D14' : 'var(--borv-ink-secondary)',
                }}
              >
                日间
              </button>
              <button
                type="button"
                onClick={(e) => {
                  if (prefs.theme !== 'dark') onToggleTheme(e);
                }}
                className="px-3 py-1 rounded-full text-[11.5px] font-bold cursor-pointer"
                style={{
                  background: prefs.theme === 'dark' ? 'var(--borv-lime)' : 'transparent',
                  color: prefs.theme === 'dark' ? '#0B0D14' : 'var(--borv-ink-secondary)',
                }}
              >
                暗黑
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundSynth.click();
              onToggleFullscreen();
            }}
            className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center justify-between gap-3 cursor-pointer"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-semibold">
              {isFullscreen ? (
                <Minimize2 size={16} style={{ color: 'var(--borv-klein-text)' }} />
              ) : (
                <Maximize2 size={16} style={{ color: 'var(--borv-ink-secondary)' }} />
              )}
              全屏
            </span>
            <SwitchPill checked={isFullscreen} />
          </button>

          <button
            type="button"
            onClick={() => {
              const nextMuted = !prefs.muted;
              onUpdatePrefs({ muted: nextMuted });
              if (!nextMuted) soundSynth.click();
            }}
            className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center justify-between gap-3 cursor-pointer"
            style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
          >
            <span className="inline-flex items-center gap-2.5 text-[13.5px] font-semibold">
              {prefs.muted ? (
                <VolumeX size={16} style={{ color: 'var(--borv-ink-muted)' }} />
              ) : (
                <Volume2 size={16} style={{ color: 'var(--borv-klein-text)' }} />
              )}
              触感音效
            </span>
            <SwitchPill checked={!prefs.muted} />
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-2">
        <div
          className="px-4 py-3.5 rounded-[20px] flex items-center justify-between gap-3"
          style={{
            background: 'var(--borv-surface-subtle)',
            border: '1px solid var(--borv-glass-border)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-white shrink-0"
              style={{ background: 'var(--borv-klein)' }}
            >
              <User size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold truncate">{user.username}</div>
              <div className="text-[11.5px] font-semibold inline-flex items-center gap-1 mt-0.5" style={{ color: syncColor }}>
                <Cloud size={12} /> {syncLabel}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundSynth.click();
              onForceSync();
            }}
            title="立即同步"
            className="h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-[12px] font-bold cursor-pointer shrink-0"
            style={{ background: 'var(--borv-glass-strong)', color: 'var(--borv-ink-secondary)' }}
          >
            <RefreshCw size={13} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
            同步
          </button>
        </div>

        <AccountProfileForm key={user.id} user={user} onUpdated={onProfileUpdated} />

        <button
          type="button"
          onClick={() => openAndClose(onOpenRedo)}
          className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center gap-2.5 text-[13.5px] font-bold cursor-pointer"
          style={{ background: 'var(--borv-coral-soft)', color: 'var(--borv-coral-text)' }}
        >
          <RotateCcw size={16} />
          重刷 / 清空
        </button>

        <button
          type="button"
          onClick={() => openAndClose(onOpenDataManager)}
          className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center gap-2.5 text-[13.5px] font-semibold cursor-pointer"
          style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink)' }}
        >
          <Database size={16} style={{ color: 'var(--borv-ink-secondary)' }} />
          备份与题库
        </button>

        <button
          type="button"
          onClick={() => openAndClose(onLogout)}
          className="w-full min-h-[52px] px-4 rounded-[18px] flex items-center gap-2.5 text-[13.5px] font-semibold cursor-pointer"
          style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
        >
          <LogOut size={16} />
          退出登录
        </button>
      </div>
    );
  };

  if (!isDesktop) {
    return (
      <Drawer.Root open={open} onOpenChange={(next) => !next && onClose()}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs backdrop-saturate-150" />
          <Drawer.Content
            className="fixed bottom-0 left-0 right-0 z-50 max-h-[86dvh] flex flex-col rounded-t-[28px] outline-none borv-glass"
            style={{
              background: 'var(--borv-glass-strong)',
              paddingBottom: 'calc(16px + env(safe-area-inset-bottom))',
            }}
          >
            <div className="mx-auto mt-2.5 mb-2 w-10 h-1 rounded-full" style={{ background: 'var(--borv-surface-hover)' }} />
            <div className="px-5 pb-3 flex items-center justify-between">
              <Drawer.Title className="text-[17px] font-bold m-0">设置</Drawer.Title>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭设置"
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-4 pb-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      soundSynth.click();
                      setTab(t.id);
                    }}
                    className="px-3 py-1.5 rounded-full text-[12px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    style={{
                      background: active ? 'var(--borv-klein)' : 'var(--borv-surface-subtle)',
                      color: active ? '#FFFFFF' : 'var(--borv-ink-secondary)',
                    }}
                  >
                    <Icon size={13} />
                    {t.label}
                  </button>
                );
              })}
            </div>
            <div className="px-4 pb-2 overflow-y-auto borv-scroll flex-1">
              {renderPanelContent()}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs backdrop-saturate-150"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="设置"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100%-32px)] max-w-[660px] max-h-[82dvh] flex flex-col overflow-hidden borv-glass"
            style={{ background: 'var(--borv-glass-strong)', borderRadius: '30px' }}
          >
            <div
              className="px-6 py-4 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: 'var(--borv-surface-hover)' }}
            >
              <h2 className="text-[18px] font-bold tracking-tight m-0">设置</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭设置"
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--borv-surface-subtle)', color: 'var(--borv-ink-secondary)' }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex flex-1 min-h-[340px] overflow-hidden">
              <nav
                className="w-[172px] shrink-0 p-3 border-r flex flex-col gap-1"
                style={{ borderColor: 'var(--borv-surface-hover)' }}
              >
                {TABS.map((t) => {
                  const Icon = t.icon;
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        soundSynth.click();
                        setTab(t.id);
                      }}
                      className="relative w-full px-3.5 py-2.5 rounded-[14px] flex items-center gap-2.5 text-[13px] font-semibold cursor-pointer text-left"
                      style={{ color: active ? '#FFFFFF' : 'var(--borv-ink-secondary)' }}
                    >
                      {active && (
                        <motion.span
                          layoutId="settings-tab-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-[14px]"
                          style={{ background: 'var(--borv-klein)' }}
                        />
                      )}
                      <Icon size={15} className="relative z-10 shrink-0" />
                      <span className="relative z-10">{t.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="flex-1 p-5 overflow-y-auto borv-scroll">
                {renderPanelContent()}
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
