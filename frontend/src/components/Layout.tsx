import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CloudUpload,
  FilePlus2,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { EngineBadge } from './EngineBadge';
import { SyncGuestModal } from './SyncGuestModal';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { getGuestItemCount } from '@/lib/indexedDb';
import { getInitials, roleLabel } from '@/lib/format';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [localCounts, setLocalCounts] = useState({ paths: 0, submissions: 0 });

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

  const navItems: NavItem[] = [
    { to: '/learn', label: 'Học thích ứng AI', icon: Sparkles },
    { to: '/join', label: 'Vào phòng thi', icon: KeyRound },
  ];

  if (isAuthenticated && user) {
    navItems.push({ to: '/dashboard', label: 'Tổng quan học tập', icon: LayoutDashboard });
    if (user.role === 'TEACHER' || user.role === 'ADMIN') {
      navItems.push({ to: '/teacher', label: 'Quản lý lớp & Đề thi', icon: GraduationCap });
      navItems.push({ to: '/exams/new', label: 'Tạo đề mới', icon: FilePlus2 });
    }
    if (user.role === 'ADMIN') {
      navItems.push({ to: '/admin', label: 'Quản trị hệ thống', icon: ShieldCheck });
    }
  }

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const renderSidebarLinks = (onNavigate?: () => void) => (
    <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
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
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white lg:flex dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-800">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandLogo className="h-7 w-7" />
            <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              MetaLearn <span className="text-accent-600 dark:text-accent-400">AI</span>
            </span>
          </Link>
        </div>

        {renderSidebarLinks()}

        <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
          <div className="mb-2.5 flex items-center justify-between px-1">
            <EngineBadge />
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              title={theme === 'dark' ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'}
              aria-label="Đổi giao diện sáng/tối"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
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
              <div className="mb-3 flex items-center justify-between">
                <EngineBadge />
                <button type="button" onClick={toggleTheme} className="btn-secondary px-2.5 py-1.5 text-xs">
                  {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {theme === 'dark' ? 'Sáng' : 'Tối'}
                </button>
              </div>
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
      <div className="flex min-w-0 flex-1 flex-col">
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
              <span className="text-sm font-semibold">MetaLearn AI</span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Đổi giao diện"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Guest Mode Banner */}
        {!isAuthenticated && (
          <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/35">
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

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>

      <SyncGuestModal open={syncOpen} localCounts={localCounts} onClose={() => setSyncOpen(false)} onSynced={refreshGuestCounts} />
    </div>
  );
}
