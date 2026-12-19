import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  BookOpen,
  BookOpenCheck,
  CloudUpload,
  FilePlus2,
  FlaskConical,
  Flame,
  Gift,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Sun,
  TreePine,
  UserPlus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { EngineBadge } from './EngineBadge';
import { SyncGuestModal } from './SyncGuestModal';
import { CommandPalette } from './CommandPalette';
import { SettingsDrawer } from './SettingsDrawer';
import { SeasonalEffects } from './SeasonalEffects';
import { StudyFocusBar } from './StudyFocusBar';
import { NotificationBell } from './NotificationBell';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, type ThemeMode } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { getGuestItemCount } from '@/lib/indexedDb';
import { flushSubmissionQueue, subscribeQueueCount } from '@/lib/offlineQueue';
import { getInitials, roleLabel } from '@/lib/format';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const THEME_CYCLE: ThemeMode[] = ['light', 'dark', 'tet', 'xmas'];
const THEME_META: Record<ThemeMode, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  light: { label: 'Sáng', icon: Sun },
  dark: { label: 'Tối', icon: Moon },
  tet: { label: 'Tết', icon: Flame },
  xmas: { label: 'Noel', icon: Gift },
};

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, logout } = useAuth();
  const { theme, setTheme, settings } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);

  useEffect(() => {
    const onZen = () => setZenMode((z) => !z);
    window.addEventListener('metalearn:toggle-zen', onZen);
    return () => window.removeEventListener('metalearn:toggle-zen', onZen);
  }, []);

  const showFocusBar =
    settings.showFocusBar ||
    location.pathname.startsWith('/learn') ||
    location.pathname.startsWith('/library');
  const [localCounts, setLocalCounts] = useState({ paths: 0, submissions: 0 });
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [queuedCount, setQueuedCount] = useState(0);

  const refreshGuestCounts = () => {
    getGuestItemCount().then(setLocalCounts).catch(() => {});
  };

  useEffect(() => {
    if (!isAuthenticated) {
      refreshGuestCounts();
      const t = setInterval(refreshGuestCounts, 8000);
      return () => clearInterval(t);
    }
  }, [isAuthenticated]);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Online / Offline & Offline submission queue sync indicator
  useEffect(() => {
    const unsub = subscribeQueueCount(setQueuedCount);
    const onOnline = () => {
      setIsOnline(true);
      flushSubmissionQueue().then((res) => {
        if (res.synced > 0) {
          toast.success(`Đã kết nối mạng — tự động nộp thành công ${res.synced} bài thi đang chờ!`);
        }
      });
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [toast]);

  const cycleTheme = () => {
    const idx = THEME_CYCLE.indexOf(theme);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
    setTheme(next);
  };

  const navItems: NavItem[] = [
    { to: '/library', label: 'Thư viện Tương tác', icon: FlaskConical },
    { to: '/learn', label: 'Học thích ứng AI', icon: Sparkles },
    { to: '/join', label: 'Vào phòng thi', icon: KeyRound },
  ];

  if (isAuthenticated && user) {
    navItems.push({ to: '/dashboard', label: 'Tổng quan học tập', icon: LayoutDashboard });
    navItems.push({ to: '/classes', label: 'Lớp học LMS', icon: GraduationCap });
    navItems.push({ to: '/mistakes', label: 'Sổ tay câu sai', icon: BookOpenCheck });
    navItems.push({ to: '/banks', label: 'Ngân hàng & Ma trận', icon: BookMarked });
    navItems.push({ to: '/exams/new', label: 'Tạo đề mới', icon: FilePlus2 });
    if (user.role === 'TEACHER' || user.role === 'ADMIN') {
      navItems.push({ to: '/teacher', label: 'Quản lý đề & GV', icon: GraduationCap });
    }
    if (user.role === 'ADMIN') {
      navItems.push({ to: '/admin', label: 'Quản trị hệ thống', icon: ShieldCheck });
    }
  }

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const ThemeIcon = THEME_META[theme].icon;

  const renderSidebarLinks = (onNavigate?: () => void) => (
    <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-4 pb-6">
      <button
        type="button"
        onClick={() => {
          onNavigate?.();
          setPaletteOpen(true);
        }}
        className="mb-3 flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-500 transition-colors hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        <span className="flex items-center gap-2">
          <Search className="h-3.5 w-3.5" />
          Tìm nhanh...
        </span>
        <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] dark:border-zinc-700 dark:bg-zinc-950">
          Ctrl K
        </kbd>
      </button>

      <p className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
        Không gian làm việc
      </p>
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}

      <div className="my-4 border-t border-zinc-200 dark:border-zinc-800" />
      <p className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
        Khám phá
      </p>
      <Link
        to="/"
        onClick={onNavigate}
        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
      >
        <BookOpen className="h-4 w-4 shrink-0" />
        <span>Trang giới thiệu</span>
      </Link>
    </nav>
  );

  return (
    <div className="app-shell flex min-h-screen bg-[rgb(var(--color-canvas))] text-[rgb(var(--color-text))]">
      {/* Desktop Sidebar — strictly flex-column with independent scrollable nav so footer Pomodoro NEVER overlaps menu links */}
      {!zenMode && (
      <aside className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-hidden dark:border-zinc-800 dark:bg-zinc-950">
        {settings.themePack !== 'default' && <div className="festive-ribbon no-print" aria-hidden="true" />}
        <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-800">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandLogo className="h-7 w-7" />
            <span className="flex items-center gap-1 text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              MetaLearn <span className="text-accent-600 dark:text-accent-400">AI</span>
              {settings.themePack === 'xmas' && (
                <TreePine className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              )}
              {settings.themePack === 'tet' && (
                <Flame className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              )}
            </span>
          </Link>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              !isOnline
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : queuedCount > 0
                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
            }`}
            title={
              !isOnline
                ? 'Đang ngoại tuyến — các bài làm & Lab đã lưu sẵn trong IndexedDB'
                : queuedCount > 0
                ? `${queuedCount} bài nộp đang chờ đồng bộ`
                : 'Trực tuyến & sẵn sàng'
            }
          >
            {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {!isOnline ? 'Offline' : queuedCount > 0 ? `Chờ ${queuedCount}` : 'Online'}
          </span>
        </div>

        {renderSidebarLinks()}

        <div className="shrink-0 border-t border-zinc-200 p-3 dark:border-zinc-800">
          <StudyFocusBar variant="sidebar" zenMode={zenMode} onToggleZen={() => setZenMode((z) => !z)} />
          <div className="mb-2.5 flex items-center justify-between gap-1.5 px-1">
            <EngineBadge />
            <div className="flex items-center gap-1">
              <NotificationBell />
              <button
                type="button"
                onClick={cycleTheme}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                title="Đổi nhanh giao diện"
              >
                <ThemeIcon className="h-3.5 w-3.5" />
                {THEME_META[theme].label}
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                title="Cài đặt giao diện & phông chữ"
                aria-label="Cài đặt giao diện"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {isAuthenticated && user ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                {getInitials(user.full_name || user.username)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {user.full_name || user.username}
                </p>
                <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">{roleLabel(user.role)}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-200/70 hover:text-rose-600 dark:hover:bg-zinc-800 dark:hover:text-rose-400"
                title="Đăng xuất"
                aria-label="Đăng xuất"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <Link to="/login" className="btn-secondary px-2 py-1.5 text-xs">
                <LogIn className="h-3.5 w-3.5" />
                Đăng nhập
              </Link>
              <Link to="/register" className="btn-primary px-2 py-1.5 text-xs">
                <UserPlus className="h-3.5 w-3.5" />
                Đăng ký
              </Link>
            </div>
          )}
        </div>
      </aside>
      )}

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[75] flex lg:hidden">
          <div className="fixed inset-0 bg-zinc-950/50" onClick={() => setDrawerOpen(false)} />
          <div className="relative flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl dark:bg-zinc-950">
            <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-800">
              <Link to="/" onClick={() => setDrawerOpen(false)} className="flex items-center gap-2">
                <BrandLogo className="h-7 w-7" />
                <span className="text-sm font-semibold">MetaLearn AI</span>
              </Link>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderSidebarLinks(() => setDrawerOpen(false))}
            <div className="border-t border-zinc-200 p-4 dark:border-zinc-800">
              <div className="mb-3 flex items-center justify-between gap-2">
                <EngineBadge />
                <button type="button" onClick={cycleTheme} className="btn-secondary px-2.5 py-1.5 text-xs">
                  <ThemeIcon className="h-3.5 w-3.5" />
                  {THEME_META[theme].label}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setSettingsOpen(true);
                }}
                className="mb-3 flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                aria-label="Cài đặt giao diện"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Cài đặt giao diện
              </button>
              {isAuthenticated && user ? (
                <button type="button" onClick={handleLogout} className="btn-secondary w-full text-xs text-rose-600">
                  <LogOut className="h-3.5 w-3.5" />
                  Đăng xuất ({user.username})
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link to="/login" onClick={() => setDrawerOpen(false)} className="btn-secondary text-xs">
                    Đăng nhập
                  </Link>
                  <Link to="/register" onClick={() => setDrawerOpen(false)} className="btn-primary text-xs">
                    Đăng ký
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="print-shell-col flex min-w-0 flex-1 flex-col">
        {settings.themePack !== 'default' && <div className="festive-ribbon no-print" aria-hidden="true" />}
        {/* Mobile Topbar */}
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-zinc-200 bg-white/95 px-4 lg:hidden dark:border-zinc-800 dark:bg-zinc-950/95">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              aria-label="Mở menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/" className="flex items-center gap-2">
              <BrandLogo className="h-6 w-6" />
              <span className="flex items-center gap-1 text-sm font-semibold">
                MetaLearn AI
                {settings.themePack === 'xmas' && <Snowflake className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />}
              </span>
            </Link>
          </div>
          <div className="flex items-center gap-1.5">
            <NotificationBell />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Tìm nhanh"
            >
              <Search className="h-4 w-4" />
            </button>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                !isOnline ? 'bg-rose-500' : queuedCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              title={!isOnline ? 'Đang ngoại tuyến' : queuedCount > 0 ? `Chờ đồng bộ ${queuedCount} bài` : 'Trực tuyến'}
            />
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Cài đặt giao diện"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleTheme}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Đổi giao diện"
            >
              <ThemeIcon className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Offline Queue / Guest Mode Banner */}
        {(!isOnline || queuedCount > 0) && (
          <div className="no-print border-b border-rose-200 bg-rose-50/90 px-4 py-2 dark:border-rose-900/50 dark:bg-rose-950/35">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200">
              <span>
                {!isOnline
                  ? 'Bạn đang ngoại tuyến — vẫn mở được Lab đã lưu & tiếp tục làm bài (tự lưu nháp vào IndexedDB).'
                  : `Có ${queuedCount} bài nộp ngoại tuyến đang chờ đồng bộ lên máy chủ.`}
              </span>
              {isOnline && queuedCount > 0 && (
                <button
                  type="button"
                  onClick={() => flushSubmissionQueue().then((r) => toast.success(`Đã đồng bộ ${r.synced} bài nộp`))}
                  className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                >
                  Đồng bộ ngay
                </button>
              )}
            </div>
          </div>
        )}

        {!isAuthenticated && (
          <div className="no-print border-b border-amber-200 bg-amber-50/90 px-4 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/35">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-amber-900 dark:text-amber-200">
                <strong className="font-semibold">Chế độ Khách (Local-First):</strong> Tiến độ học và bản nháp đang
                lưu cục bộ trên trình duyệt này
                {localCounts.paths + localCounts.submissions > 0
                  ? ` (${localCounts.paths} lộ trình, ${localCounts.submissions} bài làm).`
                  : '.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  refreshGuestCounts();
                  setSyncOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-amber-700"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                Lưu tài khoản / Đồng bộ
              </button>
            </div>
          </div>
        )}

        <main
          className={`mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 ${
            showFocusBar ? 'pb-20' : ''
          }`}
        >
          {children}
        </main>
      </div>

      <SeasonalEffects />
      {zenMode && (
        <div className="no-print fixed right-4 top-3 z-[80]">
          <button
            type="button"
            onClick={() => {
              setZenMode(false);
              if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
            }}
            className="btn-secondary rounded-full px-3 py-1 text-xs shadow-md"
          >
            Thoát Zen Focus
          </button>
        </div>
      )}
      {zenMode && <StudyFocusBar variant="floating" zenMode={zenMode} onToggleZen={() => setZenMode(false)} />}
      {showFocusBar && (
        <div className="lg:hidden">
          <StudyFocusBar variant="floating" zenMode={zenMode} onToggleZen={() => setZenMode((z) => !z)} />
        </div>
      )}
      <SyncGuestModal open={syncOpen} localCounts={localCounts} onClose={() => setSyncOpen(false)} onSynced={refreshGuestCounts} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onOpenSettings={() => setSettingsOpen(true)} />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
