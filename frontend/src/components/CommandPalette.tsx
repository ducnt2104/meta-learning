import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  ClipboardCheck,
  Compass,
  Cpu,
  FilePlus2,
  FlaskConical,
  GraduationCap,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  Lock,
  Maximize2,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { FONT_SCALE_OPTIONS, THEME_CATALOG, useTheme } from '@/contexts/ThemeContext';
import { getCachedLibraryManifest, saveLibraryManifest } from '@/lib/indexedDb';
import { api } from '@/lib/api';
import { launchOnboardingTour } from './OnboardingTour';
import { openHandbook } from './HandbookCornerWidget';
import type { ClassItem, Exam, LibraryManifestItem } from '@/types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings?: () => void;
}

interface PaletteResult {
  id: string;
  group: string;
  label: string;
  meta?: string;
  icon: React.ComponentType<{ className?: string }>;
  action: () => void;
}

export function CommandPalette({ open, onClose, onOpenSettings }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { settings, activeTheme, updateSettings } = useTheme();
  const { isThemeOwned } = useEconomy();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [manifest, setManifest] = useState<LibraryManifestItem[]>([]);
  const [myExams, setMyExams] = useState<Exam[]>([]);
  const [myClasses, setMyClasses] = useState<ClassItem[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    inputRef.current?.focus();

    getCachedLibraryManifest()
      .then((cached) => {
        if (cached.length > 0) setManifest(cached);
      })
      .catch(() => {});

    api
      .get<LibraryManifestItem[] | { items?: LibraryManifestItem[] }>('/api/library/manifest', { skipAuth: true })
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.items || [];
        if (list.length > 0) {
          setManifest(list);
          saveLibraryManifest(list).catch(() => {});
        }
      })
      .catch(() => {});

    if (isAuthenticated) {
      Promise.allSettled([
        api.get<Exam[] | { exams?: Exam[] }>('/api/exams'),
        api.get<ClassItem[] | { classes?: ClassItem[] }>('/api/classes'),
      ]).then(([exRes, clsRes]) => {
        if (exRes.status === 'fulfilled') {
          const v = exRes.value;
          setMyExams(Array.isArray(v) ? v : v?.exams || []);
        }
        if (clsRes.status === 'fulfilled') {
          const v = clsRes.value;
          setMyClasses(Array.isArray(v) ? v : v?.classes || []);
        }
      });
    }
  }, [open, isAuthenticated]);

  const go = (to: string) => {
    navigate(to);
    onClose();
  };

  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  const normalizedCode = trimmed.replace(/\s+/g, '-');
  const looksLikeRoomCode = trimmed.length >= 3 && !trimmed.includes(' ') && /^[a-zA-Z0-9_-]+$/.test(trimmed);

  const results = useMemo<PaletteResult[]>(() => {
    const out: PaletteResult[] = [];

    if (looksLikeRoomCode) {
      out.push({
        id: `room-${normalizedCode}`,
        group: 'Vào nhanh phòng thi',
        label: `Mở phòng thi mã ${normalizedCode.toUpperCase()}`,
        meta: 'Nhấn Enter để vào ngay',
        icon: KeyRound,
        action: () => go(`/exam/${encodeURIComponent(normalizedCode)}`),
      });
    }

    // Real user exams
    const matchedExams = myExams
      .filter(
        (ex) =>
          !lower ||
          ex.title.toLowerCase().includes(lower) ||
          (ex.share_code || '').toLowerCase().includes(lower) ||
          (ex.subject || '').toLowerCase().includes(lower)
      )
      .slice(0, 4);
    for (const ex of matchedExams) {
      out.push({
        id: `exam-${ex.id}`,
        group: 'Đề thi của bạn',
        label: ex.title,
        meta: `Mã: ${ex.share_code}${ex.subject ? ` · ${ex.subject}` : ''}`,
        icon: ClipboardCheck,
        action: () => go(`/exam/${encodeURIComponent(ex.share_code)}`),
      });
    }

    // Real user classes
    const matchedClasses = myClasses
      .filter(
        (cls) =>
          !lower ||
          cls.name.toLowerCase().includes(lower) ||
          (cls.join_code || '').toLowerCase().includes(lower) ||
          (cls.subject || '').toLowerCase().includes(lower)
      )
      .slice(0, 4);
    for (const cls of matchedClasses) {
      out.push({
        id: `class-${cls.id}`,
        group: 'Lớp học của bạn',
        label: cls.name,
        meta: `Mã lớp: ${cls.join_code}`,
        icon: Users,
        action: () => go(`/classes/${encodeURIComponent(cls.id)}`),
      });
    }

    // Real Library 2D/3D models & lessons
    const matchedLibs = manifest
      .filter((item) => {
        if (!lower) return true;
        const hay = `${item.title} ${item.subject} ${item.grade || ''} ${item.description || ''}`.toLowerCase();
        return hay.includes(lower);
      })
      .slice(0, lower ? 6 : 3);
    for (const item of matchedLibs) {
      out.push({
        id: `lib-${item.id}`,
        group: 'Thư viện & Mô hình 2D/3D',
        label: item.title,
        meta: `${item.subject}${item.grade || item.grade_level ? ` · ${item.grade || item.grade_level}` : ''}`,
        icon: FlaskConical,
        action: () => go(`/library?open=${encodeURIComponent(item.slug || item.id)}`),
      });
    }

    // Navigation items
    const navItems: Array<{ label: string; to: string; icon: React.ComponentType<{ className?: string }> }> = [
      { label: 'Cửa hàng MetaLearn Coin & 520+ Hiệu ứng', to: '/shop', icon: ShoppingBag },
      { label: 'Thư viện Học liệu & Mô hình 2D/3D', to: '/library', icon: BookOpen },
      { label: 'Học thích ứng AI', to: '/learn', icon: Sparkles },
      { label: 'Vào phòng thi bằng mã', to: '/join', icon: KeyRound },
      { label: 'Hướng dẫn sử dụng', to: '/guide', icon: HelpCircle },
      { label: 'Giới thiệu MetaLearn AI', to: '/about', icon: Compass },
      { label: 'Cài đặt giao diện & hồ sơ', to: '/settings', icon: Settings },
    ];
    if (isAuthenticated && user) {
      navItems.unshift({
        label: 'Tổng quan',
        to: user.role === 'TEACHER' ? '/teacher' : '/dashboard',
        icon: LayoutDashboard,
      });
      navItems.push(
        { label: 'Lớp học', to: '/classes', icon: Users },
        { label: 'Sổ tay câu sai', to: '/mistakes', icon: BookOpenCheck },
        { label: 'Ngân hàng & Ma trận đề', to: '/banks', icon: BookMarked },
        { label: 'Tạo đề thi mới', to: '/exams/new', icon: FilePlus2 }
      );
      if (user.role === 'TEACHER' || user.role === 'ADMIN') {
        navItems.push({ label: 'Quản lý đề & Lớp (Giáo viên)', to: '/teacher', icon: GraduationCap });
      }
      if (user.role === 'ADMIN') {
        navItems.push({ label: 'Quản trị hệ thống', to: '/admin', icon: ShieldCheck });
      }
    }

    for (const nav of navItems) {
      if (!lower || nav.label.toLowerCase().includes(lower)) {
        out.push({
          id: `nav-${nav.to}-${nav.label}`,
          group: 'Điều hướng nhanh',
          label: nav.label,
          icon: nav.icon,
          action: () => go(nav.to),
        });
      }
    }

    // Quick utility commands
    const cmds = [
      {
        id: 'cmd-pomo-25',
        label: 'Bắt đầu đồng hồ tập trung 25 phút',
        icon: Timer,
        action: () => {
          window.dispatchEvent(new CustomEvent('metalearn:start-pomodoro', { detail: { minutes: 25, brk: 5 } }));
          onClose();
        },
      },
      {
        id: 'cmd-zen',
        label: 'Bật / tắt Chế độ Tập trung sâu',
        icon: Maximize2,
        action: () => {
          window.dispatchEvent(new CustomEvent('metalearn:toggle-zen'));
          onClose();
        },
      },
      {
        id: 'cmd-handbook',
        label: 'Mở Cuốn Sổ Hướng Dẫn',
        icon: BookMarked,
        action: () => {
          onClose();
          openHandbook();
        },
      },
      {
        id: 'cmd-tour',
        label: 'Chạy lại Hướng dẫn Spotlight',
        icon: HelpCircle,
        action: () => {
          onClose();
          launchOnboardingTour();
        },
      },
    ];
    for (const cmd of cmds) {
      if (!lower || cmd.label.toLowerCase().includes(lower)) {
        out.push({
          id: cmd.id,
          group: 'Tiện ích nhanh',
          label: cmd.label,
          icon: cmd.icon,
          action: cmd.action,
        });
      }
    }

    return out;
  }, [looksLikeRoomCode, normalizedCode, myExams, myClasses, manifest, lower, isAuthenticated, user]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((idx) => (results.length > 0 ? (idx + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((idx) => (results.length > 0 ? (idx - 1 + results.length) % results.length : 0));
      } else if (e.key === 'Enter' && results[selectedIndex]) {
        e.preventDefault();
        results[selectedIndex].action();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, results, selectedIndex]);

  if (!open) return null;

  // Group results preserving order
  const groups: Array<{ name: string; items: Array<{ item: PaletteResult; flatIndex: number }> }> = [];
  results.forEach((item, flatIndex) => {
    let g = groups.find((x) => x.name === item.group);
    if (!g) {
      g = { name: item.group, items: [] };
      groups.push(g);
    }
    g.items.push({ item, flatIndex });
  });

  return (
    <div
      className="no-print fixed inset-0 z-[95] flex items-start justify-center bg-zinc-950/60 px-4 pt-[9vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tìm nhanh và điều hướng"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" />
          <input
            ref={inputRef}
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm bài học, mô hình 2D/3D, lớp học hoặc nhập mã phòng thi..."
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng tìm nhanh"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[58vh] overflow-y-auto p-2 space-y-3">
          {groups.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-muted">Không tìm thấy mục phù hợp.</p>
          ) : (
            groups.map((g) => (
              <div key={g.name} className="px-1">
                <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {g.name}
                </p>
                <div className="space-y-0.5">
                  {g.items.map(({ item, flatIndex }) => {
                    const Icon = item.icon;
                    const active = flatIndex === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(flatIndex)}
                        onClick={item.action}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm ${
                          active
                            ? 'bg-accent-50 text-accent-800 dark:bg-accent-950/60 dark:text-accent-200'
                            : 'text-ink hover:bg-surface-muted'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0 text-accent-600" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.label}</p>
                            {item.meta && <p className="truncate text-[11px] text-ink-muted">{item.meta}</p>}
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}

          {/* Quick 20 Themes + 4 Font Scales + Low-Spec */}
          <div className="space-y-2.5 border-t border-line px-2 pt-3">
            <div className="flex items-center justify-between px-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                20 Chủ đề Giao diện & Cỡ chữ nhanh
              </p>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-600 hover:underline"
                >
                  <SlidersHorizontal className="h-3 w-3" /> Tùy chỉnh thêm
                </button>
              )}
            </div>

            <div className="grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-4">
              {THEME_CATALOG.map((t) => {
                const owned = t.free || isThemeOwned(t.id);
                const active = activeTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (owned) {
                        updateSettings({ theme: t.id });
                      } else {
                        go('/shop?tab=themes');
                      }
                    }}
                    title={
                      owned
                        ? `${t.label} — Áp dụng ngay`
                        : `${t.label} (${t.coinPrice} MLC) — Mở Cửa hàng để sở hữu`
                    }
                    className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                        : owned
                        ? 'border-line text-ink-secondary hover:bg-surface-muted'
                        : 'border-dashed border-line text-ink-muted hover:border-amber-400/70 hover:text-ink'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: t.swatches[2] }}
                      />
                      <span className="truncate">{t.shortLabel}</span>
                    </span>
                    {!owned && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[9px] text-amber-600 dark:text-amber-400">
                        <Lock className="h-2.5 w-2.5" />
                        {t.coinPrice}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pb-1">
              {FONT_SCALE_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => updateSettings({ fontScale: f.id })}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                    settings.fontScale === f.id
                      ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                      : 'border-line text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  {f.label} ({f.bodyPx}px)
                </button>
              ))}
              <button
                type="button"
                onClick={() => updateSettings({ lowSpecMode: !settings.lowSpecMode })}
                className={`ml-auto inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                  settings.lowSpecMode
                    ? 'border-status-warning bg-status-warning/10 text-status-warning'
                    : 'border-line text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                <Cpu className="h-3 w-3" />
                {settings.lowSpecMode ? 'Máy yếu: Bật' : 'Máy yếu: Tắt'}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line bg-surface-muted/50 px-4 py-2 text-[11px] text-ink-muted">
          <span>↑↓ chọn • Enter mở • Esc đóng</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
