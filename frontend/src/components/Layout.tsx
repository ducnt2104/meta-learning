import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ClipboardCheck,
  CloudUpload,
  Flame,
  LayoutDashboard,
  LogIn,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  TreePine,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { BrandFooter } from './BrandFooter';
import { FeedbackWidget } from './FeedbackWidget';
import { FloatingQuickHub } from './FloatingQuickHub';
import { SeasonalEffects } from './SeasonalEffects';
import { StudyFocusBar } from './StudyFocusBar';
import { NotificationBell } from './NotificationBell';
import { CoinWalletBadge } from './CoinWalletBadge';

const LazySyncGuestModal = lazy(() =>
  import('./SyncGuestModal').then((m) => ({ default: m.SyncGuestModal }))
);
const LazyCommandPalette = lazy(() =>
  import('./CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const LazySettingsDrawer = lazy(() =>
  import('./SettingsDrawer').then((m) => ({ default: m.SettingsDrawer }))
);
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useNotifications } from '@/contexts/NotificationContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { AvatarRenderer, BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { getGuestItemCount } from '@/lib/indexedDb';
import { flushSubmissionQueue, subscribeQueueCount } from '@/lib/offlineQueue';
import { roleLabel } from '@/lib/format';

interface SubLink {
  to: string;
  label: string;
  badge?: number;
}

interface PrimaryNavGroup {
  id: 'overview' | 'learn' | 'exam' | 'classes' | 'settings';
  tourId: 'nav-overview' | 'nav-learn' | 'nav-exam' | 'nav-classes' | 'nav-settings';
  to: string;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefixes: string[];
  badge?: number;
  subLinks?: SubLink[];
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, logout } = useAuth();
  const { settings, activeTheme } = useTheme();
  const { wallet, effectToggles } = useEconomy();
  const { pendingCommunityRequestCount } = useNotifications();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [syncOpen, setSyncOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [localCounts, setLocalCounts] = useState({ paths: 0, submissions: 0 });
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [queuedCount, setQueuedCount] = useState(0);

  useEffect(() => {
    const onZen = () => setZenMode((z) => !z);
    window.addEventListener('metalearn:toggle-zen', onZen);
    return () => window.removeEventListener('metalearn:toggle-zen', onZen);
  }, []);

  const isExamRoom = location.pathname.startsWith('/exam/');

  const refreshGuestCounts = () => {
    getGuestItemCount()
      .then(setLocalCounts)
      .catch((err) => {
        console.warn('Could not read guest local counts:', err);
      });
  };

  useEffect(() => {
    if (!isAuthenticated) {
      refreshGuestCounts();
      const t = setInterval(refreshGuestCounts, 8000);
      return () => clearInterval(t);
    }
  }, [isAuthenticated]);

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

  useEffect(() => {
    const unsub = subscribeQueueCount(setQueuedCount);
    const onOnline = () => {
      setIsOnline(true);
      flushSubmissionQueue().then((res) => {
        if (res.synced > 0) {
          toast.success(`Đã kết nối mạng — tự động nộp thành công ${res.synced} bài thi đang chờ.`);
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

  const overviewPath = !isAuthenticated
    ? '/'
    : user?.role === 'TEACHER'
    ? '/teacher'
    : '/dashboard';

  const isTeacherOrAdmin = user?.role === 'TEACHER' || user?.role === 'ADMIN';

  // 5 primary navigation groups (Desktop sidebar + Mobile Bottom Nav + Mobile Sub-Nav Pill Bar)
  const primaryNav: PrimaryNavGroup[] = [
    {
      id: 'overview',
      tourId: 'nav-overview',
      to: overviewPath,
      label: 'Tổng quan',
      mobileLabel: 'Tổng quan',
      icon: LayoutDashboard,
      matchPrefixes: ['/dashboard', '/teacher'],
      subLinks: isAuthenticated
        ? [
            ...(user?.role === 'TEACHER'
              ? [
                  { to: '/teacher', label: 'Góc Giảng dạy' },
                  { to: '/dashboard', label: 'Bảng điều khiển' },
                ]
              : [
                  { to: '/dashboard', label: 'Bảng điều khiển' },
                  ...(isTeacherOrAdmin ? [{ to: '/teacher', label: 'Góc Giảng dạy' }] : []),
                ]),
            { to: '/guide', label: 'Hướng dẫn' },
          ]
        : undefined,
    },
    {
      id: 'learn',
      tourId: 'nav-learn',
      to: '/library',
      label: 'Học tập',
      mobileLabel: 'Học tập',
      icon: BookOpen,
      matchPrefixes: ['/library', '/learn', '/lessons/studio', '/mistakes', '/quests'],
      subLinks: [
        { to: '/library', label: 'Mô phỏng 2D/3D' },
        { to: '/learn', label: 'Học thích ứng AI' },
        ...(isAuthenticated
          ? [
              { to: '/lessons/studio', label: 'Studio Bài giảng' },
              { to: '/mistakes', label: 'Sổ tay câu sai' },
              { to: '/quests', label: 'Nhiệm vụ' },
            ]
          : []),
      ],
    },
    {
      id: 'exam',
      tourId: 'nav-exam',
      to: '/exams',
      label: 'Phòng thi',
      mobileLabel: 'Phòng thi',
      icon: ClipboardCheck,
      matchPrefixes: ['/exams', '/join', '/exam', '/banks'],
      subLinks: [
        { to: '/exams?tab=public', label: 'Kho Đề Công khai' },
        ...(isAuthenticated
          ? [{ to: '/exams?tab=mine', label: 'Đề tôi đã tạo' }]
          : []),
        { to: '/exams?tab=code', label: 'Vào thi bằng mã' },
        { to: '/exams?tab=history', label: 'Lịch sử & Sổ câu sai' },
        ...(isAuthenticated ? [{ to: '/banks', label: 'Ngân hàng đề' }] : []),
      ],
    },
    {
      id: 'classes',
      tourId: 'nav-classes',
      to: '/community',
      label: 'Cộng đồng',
      mobileLabel: 'Cộng đồng',
      icon: Users,
      matchPrefixes: ['/community', '/classes', '/chat', '/inbox'],
      badge: isAuthenticated ? pendingCommunityRequestCount : 0,
      subLinks: [
        { to: '/community?tab=discover', label: 'Khám phá' },
        ...(isAuthenticated
          ? [
              { to: '/classes', label: 'Lớp học' },
              { to: '/chat', label: 'Nhắn tin' },
              {
                to: '/community?tab=requests',
                label: 'Lời mời & Yêu cầu',
                badge: pendingCommunityRequestCount,
              },
              { to: '/inbox', label: 'Hòm thư' },
            ]
          : [{ to: '/guide', label: 'Hỗ trợ' }]),
      ],
    },
    {
      id: 'settings',
      tourId: 'nav-settings',
      to: '/shop',
      label: 'Cửa hàng & Hồ sơ',
      mobileLabel: 'Cửa hàng',
      icon: ShoppingBag,
      matchPrefixes: ['/shop', '/settings', '/profile', '/guide', '/about', '/terms', '/privacy', '/admin'],
      subLinks: [
        { to: '/shop', label: 'Cửa hàng' },
        { to: '/settings', label: 'Cài đặt' },
        ...(isAuthenticated ? [{ to: '/profile', label: 'Hồ sơ' }] : []),
        ...(user?.role === 'ADMIN' ? [{ to: '/admin', label: 'Quản trị' }] : []),
      ],
    },
  ];

  const isGroupActive = (group: PrimaryNavGroup) => {
    if (group.id === 'overview' && location.pathname === '/' && !isAuthenticated) return true;
    return group.matchPrefixes.some(
      (prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
    );
  };

  const isSubLinkActive = (to: string): boolean => {
    const [targetPath, targetSearch] = to.split('?');
    if (
      targetPath === '/exams' &&
      location.pathname === '/join' &&
      targetSearch === 'tab=code' &&
      !location.search
    ) {
      return true;
    }
    if (location.pathname !== targetPath) return false;
    if (targetSearch) {
      if (targetPath === '/community' && targetSearch === 'tab=discover' && !location.search) {
        return true;
      }
      if (targetPath === '/exams' && targetSearch === 'tab=public' && !location.search) {
        return true;
      }
      const curParams = new URLSearchParams(location.search);
      const tgtParams = new URLSearchParams(targetSearch);
      for (const [k, v] of tgtParams.entries()) {
        if (curParams.get(k) !== v) return false;
      }
      return true;
    }
    if (targetPath === '/join' && location.search.includes('tab=history')) return false;
    if (targetPath === '/shop' && location.search.includes('tab=milestones')) return false;
    if (targetPath === '/settings' && location.search.includes('tab=profile')) return false;
    return true;
  };

  const activeGroup = primaryNav.find((g) => isGroupActive(g));

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const isSeasonalRibbon =
    activeTheme === 'tet' ||
    activeTheme === 'xmas' ||
    activeTheme === 'mid-autumn' ||
    activeTheme === 'sakura';

  return (
    <div className="app-shell flex min-h-screen bg-canvas text-ink">
      {/* Desktop Sidebar — strictly 5 top-level items */}
      {!zenMode && (
        <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-hidden">
          {isSeasonalRibbon && <div className="festive-ribbon no-print" aria-hidden="true" />}

          <div className="flex h-14 items-center justify-between border-b border-line px-4">
            <Link to="/" className="flex items-center gap-2.5">
              <BrandLogo className="h-7 w-7" />
              <span className="flex items-center gap-1 text-sm font-semibold tracking-tight text-ink">
                MetaLearn <span className="text-accent-600">AI</span>
                {activeTheme === 'xmas' && (
                  <TreePine className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
                )}
                {activeTheme === 'tet' && (
                  <Flame className="h-3.5 w-3.5 text-secondary-500" aria-hidden="true" />
                )}
              </span>
            </Link>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                !isOnline
                  ? 'bg-status-danger/10 text-status-danger'
                  : queuedCount > 0
                  ? 'bg-status-warning/10 text-status-warning'
                  : 'bg-status-success/10 text-status-success'
              }`}
              title={
                !isOnline
                  ? 'Đang ngoại tuyến — bài làm vẫn được tự động lưu nháp trên thiết bị'
                  : queuedCount > 0
                  ? `${queuedCount} bài nộp đang chờ đồng bộ`
                  : 'Đang trực tuyến'
              }
            >
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {!isOnline ? 'Ngoại tuyến' : queuedCount > 0 ? `Chờ ${queuedCount}` : 'Trực tuyến'}
            </span>
          </div>

          <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-4" aria-label="Điều hướng chính">
            {primaryNav.map((group) => {
              const Icon = group.icon;
              const active = isGroupActive(group);
              return (
                <div key={group.id} className="space-y-0.5">
                  <NavLink
                    to={group.to}
                    data-tour-id={group.tourId}
                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-accent-600 text-white'
                        : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 truncate">{group.label}</span>
                    </span>
                    {Boolean(group.badge && group.badge > 0) && (
                      <span
                        className={`inline-flex min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          active ? 'bg-white text-rose-600' : 'bg-rose-600 text-white'
                        }`}
                      >
                        {group.badge! > 99 ? '99+' : group.badge}
                      </span>
                    )}
                  </NavLink>

                  {active && group.subLinks && group.subLinks.length > 0 && (
                    <div className="ml-5 space-y-0.5 border-l border-line pl-3 py-1">
                      {group.subLinks.map((sub) => {
                        const subActive = isSubLinkActive(sub.to);
                        return (
                          <Link
                            key={sub.to}
                            to={sub.to}
                            className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              subActive
                                ? 'bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300'
                                : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                            }`}
                          >
                            <span className="truncate">{sub.label}</span>
                            {Boolean(sub.badge && sub.badge > 0) && (
                              <span className="inline-flex min-w-[18px] shrink-0 items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                {sub.badge! > 99 ? '99+' : sub.badge}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="shrink-0 border-t border-line p-3">
            <StudyFocusBar variant="sidebar" zenMode={zenMode} onToggleZen={() => setZenMode((z) => !z)} />

            {user?.role === 'ADMIN' && (
              <div className="mb-2 flex items-center justify-between px-0.5">
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[11px] font-medium text-ink-secondary hover:bg-surface-muted hover:text-ink"
                  title="Quản trị hệ thống"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-accent-600" />
                  Quản trị
                </Link>
              </div>
            )}

            {isAuthenticated && user ? (
              <div className="rounded-xl border border-line bg-surface-muted/60 p-2.5">
                <div className="flex items-center gap-2.5">
                  <Link
                    to="/profile"
                    className="shrink-0 transition-transform hover:scale-[1.04]"
                    title="Xem Hồ sơ học tập cá nhân"
                    aria-label="Mở Hồ sơ học tập cá nhân"
                  >
                    <AvatarRenderer
                      size={38}
                      avatarId={wallet.equipped.avatar}
                      frameId={wallet.equipped.avatar_frame}
                      customAvatarUrl={wallet.equipped.custom_avatar_url}
                      showFrame={effectToggles.avatarFrames}
                      alt={user.full_name || user.username}
                    />
                  </Link>
                  <Link
                    to="/profile"
                    className="min-w-0 flex-1 rounded-md transition-colors hover:text-accent-600"
                    title="Xem Hồ sơ học tập cá nhân"
                  >
                    <div className="flex items-center gap-1">
                      <p className="truncate text-xs font-semibold text-ink">
                        {user.full_name || user.username}
                      </p>
                      <BadgeRenderer badgeId={wallet.equipped.badge} size={18} />
                    </div>
                    <p className="truncate text-[10px] text-ink-muted">{roleLabel(user.role)}</p>
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-status-danger"
                    title="Đăng xuất"
                    aria-label="Đăng xuất"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-line/70 pt-2">
                  <div className="min-w-0 truncate">
                    <TitleRenderer titleId={wallet.equipped.title} size="xs" />
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Link
                      to="/shop"
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-accent-600 transition-colors hover:border-accent-500"
                      title="Mở Cửa hàng MetaLearn"
                    >
                      <ShoppingBag className="h-3 w-3" />
                      Shop
                    </Link>
                    <Link
                      to="/settings"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-muted transition-colors hover:border-accent-500 hover:text-ink"
                      title="Cài đặt tài khoản & giao diện"
                      aria-label="Cài đặt tài khoản và giao diện"
                    >
                      <Settings className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Link
                  to="/shop"
                  className="flex items-center gap-2 rounded-xl border border-line bg-surface-muted/60 p-2 transition-colors hover:border-accent-500"
                  title="Tùy chỉnh hồ sơ & Cửa hàng"
                >
                  <AvatarRenderer
                    size={34}
                    avatarId={wallet.equipped.avatar}
                    frameId={wallet.equipped.avatar_frame}
                    customAvatarUrl={wallet.equipped.custom_avatar_url}
                    showFrame={effectToggles.avatarFrames}
                    alt="Khách MetaLearn"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-[11px] font-semibold text-ink">Hồ sơ Khách</span>
                      <BadgeRenderer badgeId={wallet.equipped.badge} size={16} />
                    </div>
                    <div className="mt-0.5 truncate">
                      <TitleRenderer titleId={wallet.equipped.title} size="xs" />
                    </div>
                  </div>
                  <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-accent-600" />
                </Link>
                <div className="grid grid-cols-2 gap-1.5">
                  <Link to="/login" className="btn-secondary min-h-[36px] px-2 py-1.5 text-xs">
                    <LogIn className="h-3.5 w-3.5" />
                    Đăng nhập
                  </Link>
                  <Link to="/register" className="btn-accent min-h-[36px] px-2 py-1.5 text-xs">
                    <UserPlus className="h-3.5 w-3.5" />
                    Đăng ký
                  </Link>
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="print-shell-col flex min-w-0 flex-1 flex-col">
        {isSeasonalRibbon && <div className="festive-ribbon no-print" aria-hidden="true" />}

        {/* Desktop Topbar Header */}
        {!zenMode && (
          <header className="no-print sticky top-0 z-30 hidden h-14 items-center justify-between gap-4 border-b border-line bg-surface/95 px-6 backdrop-blur-sm lg:flex">
            <button
              type="button"
              data-tour-id="header-search-btn"
              onClick={() => setPaletteOpen(true)}
              className="flex w-full max-w-sm items-center justify-between rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2 text-xs text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Tìm nhanh bài học, mã đề, cửa hàng...</span>
              </span>
              <kbd className="ml-2 shrink-0 rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px]">
                Ctrl K
              </kbd>
            </button>

            <div className="flex items-center gap-2">
              <CoinWalletBadge align="right" />
              <NotificationBell />
              <FloatingQuickHub
                variant="topbar"
                onOpenSettings={() => setSettingsOpen(true)}
                zenMode={zenMode}
                onToggleZen={() => setZenMode((z) => !z)}
              />
              <button
                type="button"
                data-tour-id="header-theme-btn"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink"
                title="Cài đặt nhanh giao diện, âm thanh & cỡ chữ"
                aria-label="Cài đặt nhanh giao diện, âm thanh và cỡ chữ"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-accent-600" />
                <span>Giao diện</span>
              </button>
            </div>
          </header>
        )}

        {/* Mobile Topbar */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-1.5 border-b border-line bg-surface/95 px-2.5 sm:gap-2 sm:px-4 lg:hidden">
          <Link to="/" className="flex min-w-0 items-center gap-2">
            <BrandLogo className="h-6 w-6 shrink-0" />
            <span className="hidden truncate text-sm font-semibold tracking-tight text-ink min-[380px]:inline">
              MetaLearn <span className="text-accent-600">AI</span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <CoinWalletBadge compact align="right" />
            <NotificationBell />
            <FloatingQuickHub
              variant="mobile-icon"
              onOpenSettings={() => setSettingsOpen(true)}
              zenMode={zenMode}
              onToggleZen={() => setZenMode((z) => !z)}
            />
            <button
              type="button"
              data-tour-id="header-search-btn"
              onClick={() => setPaletteOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-muted"
              aria-label="Tìm nhanh"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-tour-id="header-theme-btn"
              onClick={() => setSettingsOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-muted"
              aria-label="Cài đặt giao diện và cỡ chữ"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            {!isAuthenticated && (
              <Link to="/login" className="btn-accent hidden min-h-[36px] px-3 py-1.5 text-xs sm:inline-flex">
                Đăng nhập
              </Link>
            )}
          </div>
        </header>

        {/* Mobile Sticky Scrollable Sub-Navigation Pill Bar — ensures every sub-page is 1-tap reachable on mobile */}
        {!isExamRoom && !zenMode && activeGroup?.subLinks && activeGroup.subLinks.length > 1 && (
          <div
            aria-label={`Điều hướng phụ ${activeGroup.label}`}
            className="no-print sticky top-14 z-20 border-b border-line bg-surface/95 backdrop-blur-sm lg:hidden"
          >
            <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2 scrollbar-none">
              {activeGroup.subLinks.map((sub) => {
                const subActive = isSubLinkActive(sub.to);
                return (
                  <Link
                    key={sub.to}
                    to={sub.to}
                    className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      subActive
                        ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                        : 'border-line bg-surface-muted/60 text-ink-secondary hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <span>{sub.label}</span>
                    {Boolean(sub.badge && sub.badge > 0) && (
                      <span
                        className={`inline-flex min-w-[16px] items-center justify-center rounded-full px-1 py-0.5 font-mono text-[9px] font-bold ${
                          subActive ? 'bg-white text-rose-600' : 'bg-rose-600 text-white'
                        }`}
                      >
                        {sub.badge! > 99 ? '99+' : sub.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* Offline Queue Banner */}
        {(!isOnline || queuedCount > 0) && (
          <div className="no-print border-b border-status-danger/25 bg-status-danger/10 px-4 py-2">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs text-status-danger">
              <span>
                {!isOnline
                  ? 'Bạn đang ngoại tuyến — bài làm vẫn được tự động lưu nháp trên thiết bị này.'
                  : `Có ${queuedCount} bài nộp ngoại tuyến đang chờ đồng bộ lên máy chủ.`}
              </span>
              {isOnline && queuedCount > 0 && (
                <button
                  type="button"
                  onClick={() => flushSubmissionQueue().then((r) => toast.success(`Đã đồng bộ ${r.synced} bài nộp.`))}
                  className="rounded-md bg-status-danger px-2.5 py-1 text-xs font-medium text-white"
                >
                  Đồng bộ ngay
                </button>
              )}
            </div>
          </div>
        )}

        {/* Guest Mode Banner */}
        {!isAuthenticated && (
          <div className="no-print border-b border-status-warning/25 bg-status-warning/10 px-4 py-2">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-ink-secondary">
                <strong className="font-semibold text-ink">Đang học chế độ Khách:</strong> Tiến độ được lưu tạm trên
                thiết bị này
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent-600 px-3 py-1 text-xs font-medium text-white hover:bg-accent-700"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                Đăng nhập để đồng bộ
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-8">
          {children}
        </main>

        {!isExamRoom && <BrandFooter compact />}
      </div>

      {/* Mobile 5-Button Bottom Navigation Bar (safe z-30, >=44px tap targets) */}
      {!isExamRoom && !zenMode && (
        <nav
          aria-label="Điều hướng di động"
          className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <div className="grid h-16 grid-cols-5">
            {primaryNav.map((group) => {
              const Icon = group.icon;
              const active = isGroupActive(group);
              return (
                <Link
                  key={group.id}
                  to={group.to}
                  data-tour-id={group.tourId}
                  className={`relative flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
                    active ? 'font-semibold text-accent-600' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-accent-600"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative">
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {Boolean(group.badge && group.badge > 0) && (
                      <span className="absolute -right-2 -top-1 inline-flex min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                        {group.badge! > 99 ? '99+' : group.badge}
                      </span>
                    )}
                  </span>
                  <span className="max-w-full truncate">{group.mobileLabel}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      <SeasonalEffects />

      {zenMode && (
        <div className="no-print fixed right-4 top-3 z-[80]">
          <button
            type="button"
            onClick={() => setZenMode(false)}
            className="btn-secondary rounded-full px-3 py-1.5 text-xs shadow-md"
          >
            Thoát chế độ tập trung
          </button>
        </div>
      )}

      <FeedbackWidget />
      {syncOpen && (
        <Suspense fallback={null}>
          <LazySyncGuestModal
            open={syncOpen}
            localCounts={localCounts}
            onClose={() => setSyncOpen(false)}
            onSynced={refreshGuestCounts}
          />
        </Suspense>
      )}
      {paletteOpen && (
        <Suspense fallback={null}>
          <LazyCommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </Suspense>
      )}
      {settingsOpen && (
        <Suspense fallback={null}>
          <LazySettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
