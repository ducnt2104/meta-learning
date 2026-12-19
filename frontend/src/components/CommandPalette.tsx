import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Atom,
  BookMarked,
  BookOpenCheck,
  Compass,
  FlaskConical,
  KeyRound,
  LineChart,
  Maximize2,
  Moon,
  Search,
  Sparkles,
  Sun,
  TerminalSquare,
  Timer,
  X,
  Gift,
  Flame,
  LayoutDashboard,
  GraduationCap,
  ShieldCheck,
  FilePlus2,
  SlidersHorizontal,
  Monitor,
  Zap,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, type ColorMode, type ThemePack } from '@/contexts/ThemeContext';
import { getCachedLibraryManifest, saveLibraryManifest } from '@/lib/indexedDb';
import { fuzzySearchLibrary } from '@/lib/wasm';
import { api } from '@/lib/api';
import type { LibraryManifestItem } from '@/types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings?: () => void;
}

const FEATURED_CODES = ['TOAN11', 'LY11PRO', 'ENG2026', 'TIN2026'];

const COLOR_OPTIONS: Array<{ id: ColorMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'light', label: 'Sáng', icon: Sun },
  { id: 'dark', label: 'Tối', icon: Moon },
  { id: 'system', label: 'Hệ thống', icon: Monitor },
];

const PACK_OPTIONS: Array<{ id: ThemePack; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'default', label: 'Modern', icon: Sparkles },
  { id: 'tet', label: 'Tết', icon: Flame },
  { id: 'xmas', label: 'Giáng sinh', icon: Gift },
];

export function CommandPalette({ open, onClose, onOpenSettings }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { settings, updateSettings } = useTheme();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [manifest, setManifest] = useState<LibraryManifestItem[]>([]);
  const [labHits, setLabHits] = useState<LibraryManifestItem[]>([]);
  const [elapsedUs, setElapsedUs] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setTimeout(() => inputRef.current?.focus(), 20);

    getCachedLibraryManifest().then((cached) => {
      if (cached.length > 0) setManifest(cached);
    });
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
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const trimmed = query.trim();
    if (!trimmed) {
      setLabHits(manifest.slice(0, 4));
      setElapsedUs(null);
      return;
    }
    fuzzySearchLibrary(manifest as unknown as Array<Record<string, unknown>>, trimmed, '', '').then((res) => {
      if (!active) return;
      const byId = new Map(manifest.map((m) => [m.id, m]));
      const ordered = res.results
        .map((hit) => byId.get(hit.id))
        .filter((x): x is LibraryManifestItem => Boolean(x))
        .slice(0, 6);
      setLabHits(ordered);
      setElapsedUs(res.elapsed_us);
    });
    return () => {
      active = false;
    };
  }, [open, query, manifest]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const cleanedCode = useMemo(
    () => query.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''),
    [query]
  );
  const looksLikeRoomCode = cleanedCode.length >= 4 && cleanedCode.length <= 10 && !query.trim().includes(' ');

  const navActions = useMemo(() => {
    const items = [
      { label: 'Tin học & DP Studio (0/1 Knapsack, Dijkstra)', to: '/library?studio=algo', icon: TerminalSquare },
      { label: 'Toán học Tương tác (JSXGraph, Lượng giác)', to: '/library?studio=math', icon: LineChart },
      { label: 'Vật lý 60FPS Canvas (Ôm, Dao động, Thấu kính)', to: '/library?studio=physics', icon: Atom },
      { label: 'Hóa học & Tư duy (Bảng tuần hoàn, Mermaid)', to: '/library?studio=chem', icon: FlaskConical },
      { label: 'Học thích ứng AI (Streaming 1–2s)', to: '/learn', icon: Sparkles },
      { label: 'Vào phòng thi bằng mã', to: '/join', icon: KeyRound },
      { label: 'Trang giới thiệu', to: '/', icon: Compass },
    ];
    if (isAuthenticated && user) {
      items.push({ label: 'Tổng quan học tập', to: '/dashboard', icon: LayoutDashboard });
      items.push({ label: 'Lớp học LMS', to: '/classes', icon: GraduationCap });
      items.push({ label: 'Sổ tay câu sai', to: '/mistakes', icon: BookOpenCheck });
      items.push({ label: 'Ngân hàng & Ma trận', to: '/banks', icon: BookMarked });
      items.push({ label: 'Tạo đề mới', to: '/exams/new', icon: FilePlus2 });
      if (user.role === 'TEACHER' || user.role === 'ADMIN') {
        items.push({ label: 'Quản lý đề & GV', to: '/teacher', icon: GraduationCap });
      }
      if (user.role === 'ADMIN') {
        items.push({ label: 'Quản trị hệ thống', to: '/admin', icon: ShieldCheck });
      }
    }
    if (!query.trim()) return items;
    const lower = query.trim().toLowerCase();
    return items.filter((i) => i.label.toLowerCase().includes(lower));
  }, [isAuthenticated, user, query]);

  const quickCommands = useMemo(() => {
    const cmds = [
      {
        label: 'Bắt đầu Pomodoro 25p (Deep Focus)',
        icon: Timer,
        run: () => window.dispatchEvent(new CustomEvent('metalearn:start-pomodoro', { detail: { minutes: 25, brk: 5 } })),
      },
      {
        label: 'Bắt đầu Sprint 15p siêu tốc',
        icon: Zap,
        run: () => window.dispatchEvent(new CustomEvent('metalearn:start-pomodoro', { detail: { minutes: 15, brk: 3 } })),
      },
      {
        label: 'Bật/tắt chế độ Zen Focus (Ẩn sidebar)',
        icon: Maximize2,
        run: () => window.dispatchEvent(new CustomEvent('metalearn:toggle-zen')),
      },
    ];
    if (!query.trim()) return cmds;
    const lower = query.trim().toLowerCase();
    return cmds.filter((c) => c.label.toLowerCase().includes(lower));
  }, [query]);

  if (!open) return null;

  const go = (to: string) => {
    navigate(to);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-start justify-center bg-zinc-950/60 px-4 pt-[10vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh và điều hướng"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl animate-scale-in dark:border-zinc-800 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input
            ref={inputRef}
            className="w-full bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm Lab ảo (vd: dinh luat om, parabol), nhập mã đề (TOAN11)..."
            onKeyDown={(e) => {
              if (e.key === 'Enter' && looksLikeRoomCode) {
                go(`/exam/${cleanedCode}`);
              } else if (e.key === 'Enter' && labHits.length > 0) {
                go(`/library?open=${encodeURIComponent(labHits[0].slug || labHits[0].id)}`);
              }
            }}
          />
          {elapsedUs !== null && (
            <span className="hidden rounded border border-zinc-200 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline dark:border-zinc-700">
              {elapsedUs < 1000 ? `${elapsedUs}µs` : `${(elapsedUs / 1000).toFixed(1)}ms`}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[65vh] overflow-y-auto p-2 space-y-3">
          {/* Room Code Jump */}
          {looksLikeRoomCode ? (
            <div className="px-2 pt-1">
              <p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Vào nhanh phòng thi
              </p>
              <button
                type="button"
                onClick={() => go(`/exam/${cleanedCode}`)}
                className="flex w-full items-center justify-between rounded-xl bg-accent-50 px-3 py-2.5 text-left text-sm font-medium text-accent-800 hover:bg-accent-100 dark:bg-accent-950/50 dark:text-accent-200"
              >
                <span className="flex items-center gap-2.5">
                  <KeyRound className="h-4 w-4" />
                  Mở phòng thi mã <strong className="font-mono tracking-wider">{cleanedCode}</strong>
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : !query.trim() ? (
            <div className="px-2 pt-1">
              <p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Mã đề mẫu nổi bật
              </p>
              <div className="flex flex-wrap gap-1.5 px-2">
                {FEATURED_CODES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => go(`/exam/${code}`)}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-xs font-semibold text-zinc-700 hover:border-accent-400 hover:bg-accent-50 hover:text-accent-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Virtual Lab Fuzzy Search Hits */}
          {labHits.length > 0 && (
            <div className="px-2">
              <p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Thí nghiệm ảo tương tác (WASM Fuzzy Search)
              </p>
              <div className="space-y-0.5">
                {labHits.map((lab) => (
                  <button
                    key={lab.id}
                    type="button"
                    onClick={() => go(`/library?open=${encodeURIComponent(lab.slug || lab.id)}`)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FlaskConical className="h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">{lab.title}</p>
                        <p className="truncate text-[11px] text-zinc-500">
                          {lab.subject}
                          {lab.grade ? ` • Lớp ${lab.grade}` : ''}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quick Commands */}
          {quickCommands.length > 0 && (
            <div className="px-2">
              <p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Lệnh nhanh Deep Focus
              </p>
              <div className="space-y-0.5">
                {quickCommands.map((cmd) => {
                  const Icon = cmd.icon;
                  return (
                    <button
                      key={cmd.label}
                      type="button"
                      onClick={() => { cmd.run(); onClose(); }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-accent-700 hover:bg-accent-50 dark:text-accent-300 dark:hover:bg-accent-950/40"
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{cmd.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Navigation */}
          {navActions.length > 0 && (
            <div className="px-2">
              <p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Điều hướng nhanh
              </p>
              <div className="space-y-0.5">
                {navActions.map((nav) => {
                  const Icon = nav.icon;
                  return (
                    <button
                      key={nav.to}
                      type="button"
                      onClick={() => go(nav.to)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-zinc-400" />
                      <span>{nav.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Theme Switcher & Appearance Settings */}
          <div className="border-t border-zinc-200 px-2 pt-2 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between px-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                Giao diện & Trợ năng
              </p>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-600 hover:underline dark:text-accent-400"
                >
                  <SlidersHorizontal className="h-3 w-3" /> Mở Cài đặt đầy đủ
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5 px-2">
              {COLOR_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = settings.colorMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateSettings({ colorMode: opt.id })}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                        : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-4 gap-1.5 px-2 pb-1">
              {PACK_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = settings.themePack === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateSettings({ themePack: opt.id })}
                    className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                        : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => updateSettings({ reduceMotion: !settings.reduceMotion })}
                className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                  settings.reduceMotion
                    ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300'
                }`}
                title="Bật/tắt hiệu ứng chuyển động"
              >
                <Zap className="h-3 w-3" />
                <span className="truncate">{settings.reduceMotion ? 'Tĩnh' : 'Động'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
          <span>Enter để mở nhanh • Esc để đóng</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
