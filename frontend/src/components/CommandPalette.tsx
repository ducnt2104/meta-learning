import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  FolderKanban,
  GraduationCap,
  HelpCircle,
  History,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  Maximize2,
  MessageCircle,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Target,
  Timer,
  UserCircle2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { FONT_SCALE_OPTIONS, THEME_CATALOG, useTheme } from '@/contexts/ThemeContext';
import { getLoadedManifestEntries } from '@/labs-catalog/manifest';
import { isAbortError } from '@/lib/aiLocalCache';
import { getPublicExams, globalSearch, type GlobalSearchResponse } from '@/lib/api';
import {
  buildGlobalSearchGroups,
  filterQuickNavItems,
  GROUP_LABELS,
  normalizeLabUrl,
  type PaletteGroupId,
  type PaletteNavDestination,
} from '@/lib/commandPaletteHelpers';
import { getCachedLibraryManifest } from '@/lib/indexedDb';
import { searchIndexBuild, searchIndexQuery } from '@/lib/wasm';
import { launchOnboardingTour } from './OnboardingTour';
import { openHandbook } from './HandbookCornerWidget';
import type { LibraryManifestItem, PublicExamCard } from '@/types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings?: () => void;
}

interface PaletteResult {
  id: string;
  groupId: PaletteGroupId;
  groupLabel: string;
  label: string;
  meta?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  action: () => void;
}

const GROUP_ICON: Record<PaletteGroupId, React.ComponentType<{ className?: string }>> = {
  lessons: FlaskConical,
  public_exams: KeyRound,
  my_exams: FolderKanban,
  classes: Users,
  shop_items: ShoppingBag,
  chat_rooms: MessageCircle,
  navigation: Compass,
  utilities: Sparkles,
};

const NAV_ICON_MAP: Record<
  PaletteNavDestination['iconKey'],
  React.ComponentType<{ className?: string }>
> = {
  dashboard: LayoutDashboard,
  profile: UserCircle2,
  community: Users,
  discover: Compass,
  requests: UserPlus,
  classes: GraduationCap,
  chat: MessageCircle,
  inbox: Inbox,
  library: FlaskConical,
  learn: Sparkles,
  studio: BookOpen,
  mistakes: BookOpenCheck,
  quests: Target,
  exams_public: ClipboardCheck,
  exams_mine: FolderKanban,
  exams_code: KeyRound,
  exams_history: History,
  exams_new: FilePlus2,
  banks: BookMarked,
  shop: ShoppingBag,
  settings: Settings,
  guide: HelpCircle,
  about: Compass,
  teacher: GraduationCap,
  admin: ShieldCheck,
};

export function CommandPalette({ open, onClose, onOpenSettings }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { settings, persistedTheme, updateSettings } = useTheme();
  const { isThemeOwned, equipItem } = useEconomy();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [cachedManifest, setCachedManifest] = useState<LibraryManifestItem[]>([]);
  const [cachedPublicExams, setCachedPublicExams] = useState<PublicExamCard[]>([]);
  const [serverSearch, setServerSearch] = useState<GlobalSearchResponse | null>(null);
  const [localBm25Hits, setLocalBm25Hits] = useState<
    Array<{ id: string; label: string; meta?: string; url: string }>
  >([]);
  const [searching, setSearching] = useState(false);

  const go = useCallback(
    (to: string) => {
      navigate(to);
      onClose();
    },
    [navigate, onClose]
  );

  // Reset state & warm local manifest cache when opened
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    setServerSearch(null);
    setSearching(false);
    inputRef.current?.focus();

    let alive = true;
    void getCachedLibraryManifest()
      .then((cached) => {
        if (alive && cached.length > 0) setCachedManifest(cached);
      })
      .catch((err) => {
        console.warn('CommandPalette cache warm skipped:', err);
      });
    void getPublicExams({ limit: 50, page: 1, sort: 'popular' })
      .then((res) => {
        if (alive && res.items.length > 0) setCachedPublicExams(res.items);
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [open]);

  // Live debounced (180ms + AbortController) global search across all 6 backend groups
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setServerSearch(null);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(() => {
      void globalSearch(trimmed, 6, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setServerSearch(res);
          }
        })
        .catch((err) => {
          if (!isAbortError(err) && !controller.signal.aborted) {
            setServerSearch(null);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearching(false);
          }
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const localLabs = useMemo(() => (open ? getLoadedManifestEntries() : []), [open]);

  // Build <10ms local BM25 index over loaded labs + cached community library whenever palette opens
  const localDocLookup = useMemo(() => {
    const map = new Map<string, { label: string; meta?: string; url: string }>();
    for (const lab of localLabs) {
      const id = `lab:${lab.id}`;
      map.set(id, {
        label: lab.title,
        meta: [lab.subject, lab.grade ? `Lớp ${lab.grade}` : ''].filter(Boolean).join(' · '),
        url: normalizeLabUrl(`/library?lab=${encodeURIComponent(lab.id)}`),
      });
    }
    for (const item of cachedManifest) {
      const id = `lib:${item.id}`;
      map.set(id, {
        label: item.title,
        meta: [item.subject, item.grade || item.grade_level].filter(Boolean).join(' · '),
        url: normalizeLabUrl(`/library?lab=${encodeURIComponent(item.slug || item.id)}`),
      });
    }
    for (const ex of cachedPublicExams) {
      const id = `exam:${ex.id}`;
      map.set(id, {
        label: ex.title,
        meta: [ex.subject, ex.grade, `Mã: ${ex.code}`].filter(Boolean).join(' · '),
        url: `/exam/${encodeURIComponent(ex.code)}`,
      });
    }
    return map;
  }, [localLabs, cachedManifest, cachedPublicExams]);

  useEffect(() => {
    if (!open) return;
    const docs = [
      ...localLabs.map((lab) => ({
        id: `lab:${lab.id}`,
        title: lab.title,
        subject: lab.subject,
        grade: lab.grade ? String(lab.grade) : '',
        description: lab.chapter || '',
        keywords: lab.tags || [],
      })),
      ...cachedManifest.map((item) => ({
        id: `lib:${item.id}`,
        title: item.title,
        subject: item.subject,
        grade: item.grade || item.grade_level || '',
        description: item.description || '',
        keywords: item.keywords || [],
      })),
      ...cachedPublicExams.map((ex) => ({
        id: `exam:${ex.id}`,
        title: ex.title,
        subject: ex.subject,
        grade: ex.grade || '',
        description: `${ex.chapter || ''} ${ex.code} ${ex.creator_name}`,
        keywords: [ex.code, ex.subject, ex.grade].filter(Boolean),
      })),
    ];
    if (docs.length > 0) {
      void searchIndexBuild('palette_local', docs);
    }
  }, [open, localLabs, cachedManifest, cachedPublicExams]);

  // Instant (<10ms) local BM25 query on every keystroke (works seamlessly offline & before server returns)
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setLocalBm25Hits([]);
      return;
    }
    let alive = true;
    void searchIndexQuery('palette_local', trimmed, { diacritic_sensitive: false }, 6)
      .then((res) => {
        if (!alive) return;
        const hits: Array<{ id: string; label: string; meta?: string; url: string }> = [];
        for (const r of res.results || []) {
          const entry = localDocLookup.get(r.id);
          if (entry) {
            hits.push({
              id: `bm25-${r.id}`,
              label: entry.label,
              meta: entry.meta || r.snippet,
              url: entry.url,
            });
          }
        }
        setLocalBm25Hits(hits);
      })
      .catch(() => {
        if (alive) setLocalBm25Hits([]);
      });
    return () => {
      alive = false;
    };
  }, [open, query, localDocLookup]);

  const results = useMemo<PaletteResult[]>(() => {
    const out: PaletteResult[] = [];
    const trimmed = query.trim();
    const lower = trimmed.toLowerCase();

    // 1. Live 6-group search results (Server + local BM25 instant hits + exam code shortcut)
    if (trimmed) {
      const grouped = buildGlobalSearchGroups(serverSearch, localLabs, trimmed);
      const seenUrls = new Set<string>();
      for (const hit of grouped) {
        seenUrls.add(hit.url);
        out.push({
          id: hit.id,
          groupId: hit.groupId,
          groupLabel: hit.groupLabel,
          label: hit.label,
          meta: hit.meta,
          badge: hit.badge,
          icon: GROUP_ICON[hit.groupId],
          action: () => go(hit.url),
        });
      }

      // Merge instant local BM25 results not already present from server
      for (const hit of localBm25Hits) {
        if (seenUrls.has(hit.url)) continue;
        seenUrls.add(hit.url);
        out.push({
          id: hit.id,
          groupId: 'lessons',
          groupLabel: GROUP_LABELS.lessons,
          label: hit.label,
          meta: hit.meta,
          icon: FlaskConical,
          action: () => go(hit.url),
        });
      }

      // Offline fallback for cached community library manifest when backend search returned no lessons
      if (!serverSearch?.lessons?.length && cachedManifest.length > 0) {
        const matchedCached = cachedManifest
          .filter((item) => {
            const hay = `${item.title} ${item.subject} ${item.grade || ''} ${item.description || ''}`.toLowerCase();
            return hay.includes(lower);
          })
          .slice(0, 4);
        for (const item of matchedCached) {
          out.push({
            id: `cached-lib-${item.id}`,
            groupId: 'lessons',
            groupLabel: GROUP_LABELS.lessons,
            label: item.title,
            meta: [item.subject, item.grade || item.grade_level].filter(Boolean).join(' · '),
            icon: FlaskConical,
            action: () =>
              go(normalizeLabUrl(`/library?lab=${encodeURIComponent(item.slug || item.id)}`)),
          });
        }
      }
    } else if (cachedManifest.length > 0) {
      // Quick recent cached labs preview before typing
      for (const item of cachedManifest.slice(0, 3)) {
        out.push({
          id: `recent-lib-${item.id}`,
          groupId: 'lessons',
          groupLabel: GROUP_LABELS.lessons,
          label: item.title,
          meta: [item.subject, item.grade || item.grade_level].filter(Boolean).join(' · '),
          icon: FlaskConical,
          action: () =>
            go(normalizeLabUrl(`/library?lab=${encodeURIComponent(item.slug || item.id)}`)),
        });
      }
    }

    // 2. Complete Quick Navigation Destinations
    const matchedNav = filterQuickNavItems(trimmed, isAuthenticated, user?.role);
    const navSlice = trimmed ? matchedNav.slice(0, 10) : matchedNav.slice(0, 12);
    for (const nav of navSlice) {
      out.push({
        id: nav.id,
        groupId: 'navigation',
        groupLabel: GROUP_LABELS.navigation,
        label: nav.label,
        meta: nav.to,
        icon: NAV_ICON_MAP[nav.iconKey],
        action: () => go(nav.to),
      });
    }

  // 3. Quick Utility Commands
    const cmds = [
      ...(isAuthenticated
        ? [
            {
              id: 'cmd-exam-auto-builder',
              label: 'Tạo đề từ File (Kéo-thả PDF, Word, Ảnh)',
              meta: '/exams/new?mode=upload',
              badge: 'Nhanh',
              keywords: 'tao de tu file keo tha pdf word docx anh ocr import upload',
              icon: FilePlus2,
              action: () => go('/exams/new?mode=upload'),
            },
          ]
        : []),
      {
        id: 'cmd-pomo-25',
        label: 'Bắt đầu đồng hồ tập trung 25 phút',
        keywords: 'pomodoro dong ho tap trung 25 phut',
        icon: Timer,
        action: () => {
          window.dispatchEvent(
            new CustomEvent('metalearn:start-pomodoro', { detail: { minutes: 25, brk: 5 } })
          );
          onClose();
        },
      },
      {
        id: 'cmd-zen',
        label: 'Bật / tắt Chế độ Tập trung sâu (Zen Mode)',
        keywords: 'zen mode tap trung sau',
        icon: Maximize2,
        action: () => {
          window.dispatchEvent(new CustomEvent('metalearn:toggle-zen'));
          onClose();
        },
      },
      {
        id: 'cmd-handbook',
        label: 'Mở Cuốn Sổ Hướng Dẫn',
        keywords: 'so tay huong dan handbook',
        icon: BookMarked,
        action: () => {
          onClose();
          openHandbook();
        },
      },
      {
        id: 'cmd-tour',
        label: 'Chạy lại Hướng dẫn Spotlight',
        keywords: 'huong dan spotlight tour',
        icon: HelpCircle,
        action: () => {
          onClose();
          launchOnboardingTour();
        },
      },
    ];
    for (const cmd of cmds) {
      if (
        !lower ||
        cmd.label.toLowerCase().includes(lower) ||
        cmd.keywords.toLowerCase().includes(lower)
      ) {
        out.push({
          id: cmd.id,
          groupId: 'utilities',
          groupLabel: GROUP_LABELS.utilities,
          label: cmd.label,
          meta: 'meta' in cmd ? cmd.meta : undefined,
          badge: 'badge' in cmd ? cmd.badge : undefined,
          icon: cmd.icon,
          action: cmd.action,
        });
      }
    }

    return out;
  }, [query, serverSearch, localLabs, localBm25Hits, cachedManifest, isAuthenticated, user?.role, go, onClose]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open, results.length]);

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
        setSelectedIndex((idx) =>
          results.length > 0 ? (idx - 1 + results.length) % results.length : 0
        );
      } else if (e.key === 'Enter' && results[selectedIndex]) {
        e.preventDefault();
        results[selectedIndex].action();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, results, selectedIndex]);

  // Keep active keyboard selection scrolled into view
  useEffect(() => {
    if (!open) return;
    const node = itemRefs.current[selectedIndex];
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [open, selectedIndex]);

  if (!open) return null;

  // Group results preserving section order
  const groups: Array<{
    groupId: PaletteGroupId;
    name: string;
    items: Array<{ item: PaletteResult; flatIndex: number }>;
  }> = [];
  results.forEach((item, flatIndex) => {
    let g = groups.find((x) => x.groupId === item.groupId);
    if (!g) {
      g = { groupId: item.groupId, name: item.groupLabel, items: [] };
      groups.push(g);
    }
    g.items.push({ item, flatIndex });
  });

  return (
    <div
      className="no-print fixed inset-0 z-[95] flex items-start justify-center bg-zinc-950/60 px-2.5 pt-[7vh] sm:px-4 sm:pt-[9vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tìm nhanh toàn hệ thống và điều hướng"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-2.5 border-b border-line px-3.5 py-3 sm:px-4">
          {searching ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent-600" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-ink-muted" />
          )}
          <input
            ref={inputRef}
            className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm bài học, mô phỏng, mã đề, lớp học, cửa hàng, phòng chat..."
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              Xóa
            </button>
          )}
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
        <div className="max-h-[60vh] space-y-3 overflow-y-auto p-2">
          {groups.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-muted">
              {searching
                ? 'Đang tìm kiếm trên toàn hệ thống...'
                : 'Không tìm thấy kết quả phù hợp. Thử từ khóa ngắn hơn hoặc nhập mã đề thi.'}
            </p>
          ) : (
            groups.map((g) => {
              const GroupIcon = GROUP_ICON[g.groupId];
              return (
                <div key={g.groupId} className="px-1">
                  <p className="mb-1 flex items-center gap-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                    <GroupIcon className="h-3 w-3 text-accent-600" />
                    <span className="truncate">{g.name}</span>
                    <span className="ml-auto font-mono text-[10px] opacity-70">
                      {g.items.length}
                    </span>
                  </p>
                  <div className="space-y-0.5">
                    {g.items.map(({ item, flatIndex }) => {
                      const Icon = item.icon;
                      const active = flatIndex === selectedIndex;
                      return (
                        <button
                          key={item.id}
                          ref={(el) => {
                            itemRefs.current[flatIndex] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setSelectedIndex(flatIndex)}
                          onClick={item.action}
                          className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                            active
                              ? 'bg-accent-50 text-accent-800 dark:bg-accent-950/60 dark:text-accent-200'
                              : 'text-ink hover:bg-surface-muted'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Icon className="h-4 w-4 shrink-0 text-accent-600" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate font-medium">{item.label}</p>
                                {item.badge && (
                                  <span className="shrink-0 rounded-full bg-accent-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-700 dark:text-accent-300">
                                    {item.badge}
                                  </span>
                                )}
                              </div>
                              {item.meta && (
                                <p className="truncate text-[11px] text-ink-muted">{item.meta}</p>
                              )}
                            </div>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}

          {/* Quick Owned Themes + Font Scales + Low-Spec */}
          <div className="space-y-2.5 border-t border-line px-2 pt-3">
            <div className="flex items-center justify-between px-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Giao diện & Cỡ chữ nhanh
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

            <div className="grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-4">
              {THEME_CATALOG.map((t) => {
                const owned = t.free || isThemeOwned(t.id);
                const active = owned && persistedTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (owned) {
                        equipItem('themes', t.id);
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-muted/50 px-3.5 py-2 text-[11px] text-ink-muted sm:px-4">
          <span>↑↓ chọn • Enter mở • Esc đóng</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
