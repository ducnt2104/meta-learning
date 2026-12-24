import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Compass,
  Crosshair,
  Keyboard,
  LayoutGrid,
  Lightbulb,
  PlayCircle,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  HANDBOOK_CHAPTERS,
  TOTAL_HANDBOOK_CHAPTERS,
  fuzzySearchHandbook,
  getHandbookChapterById,
  type HandbookChapter,
  type HandbookChapterIcon,
  type HandbookChapterId,
} from '@/handbook/handbookData';
import { launchSpotlightSteps, type SpotlightStep } from '@/components/SpotlightEngine';
import { launchOnboardingTour } from '@/components/OnboardingTour';
import {
  getAllHandbookProgress,
  getLocalWalletState,
  saveHandbookChapterProgress,
} from '@/lib/indexedDb';
import type { HandbookProgressRecord } from '@/types';

const OPEN_HANDBOOK_EVENT = 'metalearn:open-handbook';
const HANDBOOK_OPENED_EVENT = 'metalearn:handbook-opened';
const HANDBOOK_PROGRESS_EVENT = 'metalearn:handbook-progress';
const TUCKED_STORAGE_KEY = 'metalearn_handbook_tucked_v1';

const QUICK_SEARCH_SUGGESTIONS = [
  'Phòng thi',
  'MetaLearn Coin',
  'Ctrl + K',
  'Ngoại tuyến',
  'Socratic',
  'Sơ đồ tư duy',
];

const CHAPTER_ICONS: Record<HandbookChapterIcon, React.ComponentType<{ className?: string }>> = {
  Compass,
  LayoutGrid,
  Sparkles,
  Coins,
  Keyboard,
};

/**
 * Programmatically opens the interactive Handbook modal/sheet,
 * optionally jumping straight to a specific chapter ID.
 */
export function openHandbook(chapterId?: string): void {
  window.dispatchEvent(
    new CustomEvent<{ chapterId?: string }>(OPEN_HANDBOOK_EVENT, {
      detail: { chapterId },
    })
  );
}

function readTuckedState(): boolean {
  try {
    return localStorage.getItem(TUCKED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeTuckedState(tucked: boolean): void {
  try {
    localStorage.setItem(TUCKED_STORAGE_KEY, tucked ? '1' : '0');
  } catch {
    // ignore
  }
}

export interface HandbookCornerWidgetProps {
  /** When true, only renders the modal/sheet (triggered via FloatingQuickHub or openHandbook()). */
  hideFloatingTrigger?: boolean;
}

export function HandbookCornerWidget({ hideFloatingTrigger = false }: HandbookCornerWidgetProps) {
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [tucked, setTucked] = useState<boolean>(() => readTuckedState());
  const [activeChapterId, setActiveChapterId] = useState<HandbookChapterId>('bat-dau-nhanh');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [progressMap, setProgressMap] = useState<Record<string, HandbookProgressRecord>>({});
  const [recentAwardBanner, setRecentAwardBanner] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const chapterOpenedAtRef = useRef<number>(Date.now());
  const progressMapRef = useRef<Record<string, HandbookProgressRecord>>({});

  useEffect(() => {
    progressMapRef.current = progressMap;
  }, [progressMap]);

  const loadProgress = useCallback(async () => {
    try {
      const [records, wallet] = await Promise.all([
        getAllHandbookProgress(),
        getLocalWalletState().catch(() => null),
      ]);
      const next: Record<string, HandbookProgressRecord> = {};
      for (const rec of records) {
        next[rec.chapter_id] = rec;
      }
      if (wallet?.read_handbook_chapters && Array.isArray(wallet.read_handbook_chapters)) {
        for (const chId of wallet.read_handbook_chapters) {
          if (!next[chId]) {
            next[chId] = {
              chapter_id: chId,
              completed: true,
              scroll_percent: 100,
              reward_claimed: true,
              updated_at_ms: wallet.updated_at_ms || Date.now(),
            };
          } else if (!next[chId].completed) {
            next[chId] = {
              ...next[chId],
              completed: true,
              scroll_percent: 100,
              reward_claimed: true,
            };
          }
        }
      }
      setProgressMap(next);
    } catch {
      // ignore storage read error
    }
  }, []);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  useEffect(() => {
    const onOpenEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ chapterId?: string }>).detail;
      if (detail?.chapterId) {
        const found = getHandbookChapterById(detail.chapterId);
        if (found) {
          setActiveChapterId(found.id);
          setSearchQuery('');
        }
      }
      setOpen(true);
      setMobileSearchOpen(false);
      void loadProgress();
      window.dispatchEvent(new CustomEvent(HANDBOOK_OPENED_EVENT));
    };

    window.addEventListener(OPEN_HANDBOOK_EVENT, onOpenEvent);
    return () => window.removeEventListener(OPEN_HANDBOOK_EVENT, onOpenEvent);
  }, [loadProgress]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    chapterOpenedAtRef.current = Date.now();
    setRecentAwardBanner(null);
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [open, activeChapterId]);

  const activeChapter: HandbookChapter = useMemo(() => {
    return getHandbookChapterById(activeChapterId) || HANDBOOK_CHAPTERS[0];
  }, [activeChapterId]);

  const activeChapterIdx = useMemo(
    () => HANDBOOK_CHAPTERS.findIndex((c) => c.id === activeChapter.id),
    [activeChapter.id]
  );

  const searchMatches = useMemo(() => fuzzySearchHandbook(searchQuery), [searchQuery]);
  const isSearching = searchQuery.trim().length > 0;

  const completedChapterIds = useMemo(
    () => HANDBOOK_CHAPTERS.filter((c) => progressMap[c.id]?.completed).map((c) => c.id),
    [progressMap]
  );
  const completedCount = completedChapterIds.length;
  const progressPct = Math.round((completedCount / TOTAL_HANDBOOK_CHAPTERS) * 100);

  const hasClaimedFirstReward = useMemo(
    () => Object.values(progressMap).some((r) => r.reward_claimed),
    [progressMap]
  );

  const markChapterCompleted = useCallback(async (chapter: HandbookChapter, scrollPercent = 100) => {
    const currentMap = progressMapRef.current;
    const existing = currentMap[chapter.id];
    const alreadyRewarded = Boolean(existing?.reward_claimed);
    const anyRewardedBefore = Object.values(currentMap).some((r) => r.reward_claimed);

    const nextRecord: HandbookProgressRecord = {
      chapter_id: chapter.id,
      completed: true,
      scroll_percent: Math.max(scrollPercent, existing?.scroll_percent || 0, 100),
      reward_claimed: true,
      updated_at_ms: Date.now(),
    };

    const nextMap: Record<string, HandbookProgressRecord> = {
      ...currentMap,
      [chapter.id]: nextRecord,
    };
    progressMapRef.current = nextMap;
    setProgressMap(nextMap);

    await saveHandbookChapterProgress(nextRecord);

    const readChapters = HANDBOOK_CHAPTERS.filter((c) => nextMap[c.id]?.completed).map((c) => c.id);
    window.dispatchEvent(
      new CustomEvent(HANDBOOK_PROGRESS_EVENT, {
        detail: { chapterId: chapter.id, readChapters },
      })
    );

    if (!alreadyRewarded) {
      const isFirstChapterReward = !anyRewardedBefore;
      if (isFirstChapterReward) {
        setRecentAwardBanner(`Đã hoàn thành Chương ${chapter.order} — Nhận thưởng +40 MetaLearn Coin!`);
        window.dispatchEvent(
          new CustomEvent('metalearn:award-coin', {
            detail: {
              reason: 'handbook_chapter_first',
              idempotencyKey: 'handbook_chapter_first_v1',
              label: `Đọc xong chương Sổ tay đầu tiên: ${chapter.shortTitle} (+40 MLC)`,
              metadata: { chapter_id: chapter.id },
            },
          })
        );
      } else {
        setRecentAwardBanner(`Đã hoàn thành Chương ${chapter.order} — Nhận thưởng +15 MetaLearn Coin!`);
        window.dispatchEvent(
          new CustomEvent('metalearn:award-coin', {
            detail: {
              reason: 'handbook_chapter_read',
              idempotencyKey: `handbook_chapter_read_${chapter.id}`,
              label: `Hoàn thành chương Sổ tay: ${chapter.shortTitle} (+15 MLC)`,
              metadata: { chapter_id: chapter.id },
            },
          })
        );
      }
    }
  }, []);

  const handleContentScroll = useCallback(() => {
    if (isSearching || !contentScrollRef.current) return;
    const el = contentScrollRef.current;
    const scrollable = el.scrollHeight - el.clientHeight;
    if (scrollable <= 20) return;

    const pct = Math.min(100, Math.round((el.scrollTop / scrollable) * 100));
    const existing = progressMapRef.current[activeChapter.id];
    if (existing?.completed) return;

    if (pct >= 88 && Date.now() - chapterOpenedAtRef.current >= 1200) {
      void markChapterCompleted(activeChapter, 100);
    } else if (pct > (existing?.scroll_percent || 0) + 15) {
      const updated: HandbookProgressRecord = {
        chapter_id: activeChapter.id,
        completed: false,
        scroll_percent: pct,
        reward_claimed: false,
        updated_at_ms: Date.now(),
      };
      const nextMap = { ...progressMapRef.current, [activeChapter.id]: updated };
      progressMapRef.current = nextMap;
      setProgressMap(nextMap);
      void saveHandbookChapterProgress(updated);
    }
  }, [activeChapter, isSearching, markChapterCompleted]);

  const handleOpenWidget = () => {
    setOpen(true);
    setMobileSearchOpen(false);
    void loadProgress();
    window.dispatchEvent(new CustomEvent(HANDBOOK_OPENED_EVENT));
  };

  const handleToggleTuck = (nextTucked: boolean) => {
    setTucked(nextTucked);
    writeTuckedState(nextTucked);
  };

  // Launch 1 cohesive end-to-end Full Spotlight Tour covering the entire active chapter
  const handleLaunchChapterSpotlight = (chapter: HandbookChapter) => {
    const steps: SpotlightStep[] = chapter.topics
      .filter((t) => Boolean(t.spotlight))
      .map((t) => {
        const sp = t.spotlight!;
        return {
          id: `handbook-${chapter.id}-${t.id}`,
          tourId: sp.tourId,
          route: sp.route,
          title: sp.title || t.title,
          description: sp.description,
          tip: sp.tip || t.tip,
          interactive: sp.interactive ?? false,
          badge: `Chương ${chapter.order} • ${chapter.shortTitle}`,
        };
      });

    if (steps.length === 0) return;
    setOpen(false);
    if (steps[0].route) {
      navigate(steps[0].route);
    }
    window.setTimeout(() => {
      launchSpotlightSteps(steps);
    }, 120);
  };

  const handleReplayOnboarding = () => {
    setOpen(false);
    window.setTimeout(() => {
      launchOnboardingTour();
    }, 120);
  };

  const renderChapterRewardAmount = (chapterId: HandbookChapterId): number => {
    if (progressMap[chapterId]?.reward_claimed) return 0;
    return hasClaimedFirstReward ? 15 : 40;
  };

  const activeCompleted = Boolean(progressMap[activeChapter.id]?.completed);
  const activeRewardAmount = renderChapterRewardAmount(activeChapter.id);
  const chapterHasSpotlight = activeChapter.topics.some((t) => Boolean(t.spotlight));

  return (
    <>
      {!hideFloatingTrigger &&
        (tucked ? (
          <div
            className="no-print fixed bottom-20 right-0 z-[60] flex items-center lg:bottom-6"
            data-no-print="true"
          >
            <button
              type="button"
              data-tour-id="floating-handbook-btn"
              onClick={() => {
                handleToggleTuck(false);
                handleOpenWidget();
              }}
              className="flex min-h-[44px] min-w-[44px] items-center gap-1 rounded-l-full border border-r-0 border-accent-500/50 bg-accent-600 pl-2.5 pr-2 text-white shadow-lg transition-transform hover:bg-accent-700 active:scale-95"
              aria-label="Mở Sổ tay Hướng dẫn"
              title="Mở Sổ tay Hướng dẫn"
            >
              <ChevronLeft className="h-4 w-4 shrink-0" />
              <BookOpen className="h-4 w-4 shrink-0" />
            </button>
          </div>
        ) : (
          <div
            className="no-print fixed bottom-20 right-4 z-[60] flex items-center gap-1 sm:right-6 lg:bottom-6"
            data-no-print="true"
          >
            <button
              type="button"
              data-tour-id="floating-handbook-btn"
              onClick={handleOpenWidget}
              className="group relative flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-full border border-accent-400/50 bg-accent-600 px-3.5 py-2 text-white shadow-lg transition-all hover:bg-accent-700 active:scale-[0.97]"
              aria-label="Mở Sổ tay Hướng dẫn"
              aria-expanded={open}
            >
              <BookMarked className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs font-semibold sm:inline">Sổ tay</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleTuck(true)}
              className="flex h-9 w-7 items-center justify-center rounded-full border border-line bg-surface/95 text-ink-muted shadow-md hover:text-ink"
              aria-label="Thu gọn nút Sổ tay"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ))}

      {/* Interactive Handbook Modal (Desktop 2-col) / Ultra-Slim Mobile Reader (>=85% reading area) */}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="no-print fixed inset-0 z-[85] flex items-end justify-center bg-zinc-950/65 p-0 backdrop-blur-[2px] md:items-center md:p-5"
            role="dialog"
            aria-modal="true"
            aria-label="Sổ tay Hướng dẫn MetaLearn AI"
            onClick={() => setOpen(false)}
          >
            <div
              className="animate-sheet-up flex h-[96dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface pb-safe text-ink shadow-2xl md:h-[85vh] md:max-h-[820px] md:max-w-5xl md:rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* MOBILE SLIM 1-LINE HEADER (<768px): keeps >=85% of 360x640 / 390x844 for reading */}
              <div className="shrink-0 border-b border-line bg-surface px-3 py-2 md:hidden">
                <div className="flex h-10 items-center gap-2">
                  <BookMarked className="h-4 w-4 shrink-0 text-accent-600" aria-hidden="true" />
                  <select
                    aria-label="Chọn chương Sổ tay"
                    value={activeChapter.id}
                    onChange={(e) => {
                      setSearchQuery('');
                      setActiveChapterId(e.target.value as HandbookChapterId);
                    }}
                    className="min-w-0 flex-1 truncate rounded-lg border border-line bg-surface-muted/70 px-2.5 py-1.5 text-xs font-semibold text-ink focus:border-accent-500 focus:outline-none"
                  >
                    {HANDBOOK_CHAPTERS.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        Ch.{ch.order}: {ch.shortTitle}
                        {progressMap[ch.id]?.completed ? ' ✓' : ''}
                      </option>
                    ))}
                  </select>

                  <span
                    className="shrink-0 rounded-full bg-accent-50 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-accent-700 dark:bg-accent-950/60 dark:text-accent-300"
                    title={`Tiến độ đọc: ${completedCount} / ${TOTAL_HANDBOOK_CHAPTERS} chương`}
                  >
                    {completedCount}/{TOTAL_HANDBOOK_CHAPTERS}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      setMobileSearchOpen((v) => {
                        const next = !v;
                        if (!next) setSearchQuery('');
                        return next;
                      });
                    }}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      mobileSearchOpen || isSearching
                        ? 'border-accent-600 bg-accent-600 text-white'
                        : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                    }`}
                    aria-label="Tìm trong Sổ tay"
                  >
                    <Search className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
                    aria-label="Đóng Sổ tay"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {mobileSearchOpen && (
                  <div className="relative mt-2">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm trong Sổ tay (ví dụ: phòng thi, Coin, Ctrl K)..."
                      className="input min-h-[36px] py-1.5 pl-8 pr-8 text-xs"
                      aria-label="Tìm kiếm trong Sổ tay Hướng dẫn"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-ink-muted hover:text-ink"
                        aria-label="Xóa từ khóa"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* DESKTOP HEADER (>=768px) */}
              <header className="hidden shrink-0 border-b border-line bg-surface-muted/40 px-6 py-3.5 md:block">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-600 text-white shadow-sm">
                      <BookMarked className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-bold text-ink">
                        Sổ tay Hướng dẫn MetaLearn AI
                      </h2>
                      <p className="truncate text-xs text-ink-muted">
                        Đọc liền mạch theo từng chương và chạy hướng dẫn trực tiếp trên màn hình
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={handleReplayOnboarding}
                      className="btn-secondary min-h-[36px] px-3 py-1.5 text-xs"
                    >
                      <PlayCircle className="h-3.5 w-3.5 text-accent-600" />
                      Hướng dẫn nhanh lần đầu
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                      aria-label="Đóng Sổ tay Hướng dẫn"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Search + Spaced Reading Progress Row */}
                <div className="mt-3 flex items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm nhanh trong Sổ tay (ví dụ: phòng thi, Coin, Ctrl K, ngoại tuyến, Socratic)..."
                      className="input min-h-[38px] py-1.5 pl-9 pr-9 text-xs"
                      aria-label="Tìm kiếm trong Sổ tay Hướng dẫn"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          searchInputRef.current?.focus();
                        }}
                        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                        aria-label="Xóa từ khóa tìm kiếm"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Fixed spacing between "Tiến độ đọc" and "X / 5 chương" */}
                  <div className="flex shrink-0 items-center rounded-xl border border-line bg-surface px-3.5 py-2">
                    <div className="min-w-[180px]">
                      <div className="flex items-center justify-between gap-3 whitespace-nowrap text-[11px] font-semibold">
                        <span className="text-ink-secondary">Tiến độ đọc</span>
                        <span className="font-mono text-accent-600 tabular-nums">
                          {completedCount} / {TOTAL_HANDBOOK_CHAPTERS} chương
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-accent-600 transition-all duration-300"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </header>

              {/* Body: 2-Column Desktop Grid / Full-Height Linear Reader on Mobile */}
              <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[248px_1fr]">
                {/* Desktop Left Sidebar */}
                <aside className="hidden min-h-0 flex-col border-r border-line bg-surface-muted/30 md:flex">
                  <nav
                    className="flex-1 space-y-1 overflow-y-auto p-3"
                    aria-label="Mục lục Sổ tay"
                  >
                    <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Mục lục chương
                    </p>
                    {HANDBOOK_CHAPTERS.map((ch) => {
                      const Icon = CHAPTER_ICONS[ch.icon];
                      const isActive = !isSearching && ch.id === activeChapter.id;
                      const isDone = Boolean(progressMap[ch.id]?.completed);
                      const rewardAmt = renderChapterRewardAmount(ch.id);

                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setActiveChapterId(ch.id);
                          }}
                          className={`w-full rounded-xl border p-2.5 text-left transition-all ${
                            isActive
                              ? 'border-accent-500/60 bg-accent-600 text-white shadow-sm'
                              : 'border-transparent text-ink-secondary hover:border-line hover:bg-surface hover:text-ink'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <div
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-surface-muted text-accent-600'
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wide ${
                                    isActive ? 'text-white/80' : 'text-ink-muted'
                                  }`}
                                >
                                  Chương {ch.order}
                                </span>
                                {isDone ? (
                                  <CheckCircle2
                                    className={`h-3.5 w-3.5 shrink-0 ${
                                      isActive ? 'text-white' : 'text-status-success'
                                    }`}
                                  />
                                ) : (
                                  rewardAmt > 0 && (
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                                        isActive
                                          ? 'bg-white/20 text-white'
                                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      }`}
                                    >
                                      +{rewardAmt} MLC
                                    </span>
                                  )
                                )}
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-xs font-semibold leading-snug">
                                {ch.shortTitle}
                              </p>
                              <p
                                className={`mt-1 text-[10px] ${
                                  isActive ? 'text-white/75' : 'text-ink-muted'
                                }`}
                              >
                                ~{ch.estimatedMinutes} phút đọc
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </nav>

                  <div className="shrink-0 space-y-2 border-t border-line p-3">
                    <div className="rounded-xl border border-line bg-surface p-2.5 text-[11px] text-ink-muted">
                      <p className="font-semibold text-ink">Thưởng đọc Sổ tay</p>
                      <p className="mt-0.5 leading-relaxed">
                        Chương đầu tiên <strong className="text-accent-600">+40 MLC</strong>, mỗi
                        chương tiếp theo <strong className="text-accent-600">+15 MLC</strong>.
                      </p>
                    </div>
                  </div>
                </aside>

                {/* Main Linear Reading Pane */}
                <div
                  ref={contentScrollRef}
                  onScroll={handleContentScroll}
                  className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
                >
                  {isSearching ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-ink">
                          Kết quả cho &ldquo;{searchQuery.trim()}&rdquo;
                        </h3>
                        <span className="badge-neutral text-xs tabular-nums">
                          {searchMatches.length} kết quả
                        </span>
                      </div>

                      {searchMatches.length === 0 ? (
                        <div className="card-muted space-y-3 p-6 text-center">
                          <p className="text-sm font-semibold text-ink">
                            Chưa tìm thấy nội dung khớp từ khóa này
                          </p>
                          <div className="flex flex-wrap justify-center gap-2 pt-1">
                            {QUICK_SEARCH_SUGGESTIONS.map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                onClick={() => setSearchQuery(chip)}
                                className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-secondary hover:border-accent-500 hover:text-accent-600"
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {searchMatches.map((match) => (
                            <article
                              key={`${match.chapterId}-${match.topic.id}`}
                              className="card space-y-2.5 p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="badge-accent text-[11px]">
                                  Chương {match.chapterOrder} • {match.chapterShortTitle}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveChapterId(match.chapterId);
                                    setSearchQuery('');
                                    setMobileSearchOpen(false);
                                  }}
                                  className="text-xs font-semibold text-accent-600 hover:underline"
                                >
                                  Đọc trọn chương →
                                </button>
                              </div>

                              <div>
                                <h4 className="text-sm font-bold text-ink sm:text-base">
                                  {match.topic.title}
                                </h4>
                                <p className="mt-1 text-xs leading-relaxed text-ink-secondary sm:text-sm">
                                  {match.topic.summary}
                                </p>
                              </div>

                              <ul className="space-y-1.5 rounded-xl bg-surface-muted/45 p-3 text-xs leading-relaxed text-ink-secondary">
                                {match.topic.steps.map((step, idx) => (
                                  <li key={idx} className="flex items-start gap-2">
                                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-600" />
                                    <span>{step}</span>
                                  </li>
                                ))}
                              </ul>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    /* FULL-CHAPTER LINEAR FLOW (1 cohesive continuous guide + 1 Full Spotlight Tour CTA) */
                    <article className="mx-auto max-w-3xl space-y-6">
                      {/* Chapter Header + Single Full Spotlight Tour CTA */}
                      <header className="rounded-2xl border border-line bg-surface-muted/40 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="badge-accent font-mono text-xs">
                              Chương {activeChapter.order} / {TOTAL_HANDBOOK_CHAPTERS}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                              <Clock className="h-3.5 w-3.5" />~{activeChapter.estimatedMinutes} phút đọc
                            </span>
                          </div>

                          {activeCompleted ? (
                            <span className="badge-success text-xs">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Đã đọc xong
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                              <Coins className="h-3.5 w-3.5" />
                              +{activeRewardAmount} MLC khi đọc xong
                            </span>
                          )}
                        </div>

                        <h3 className="mt-2.5 text-lg font-bold leading-snug text-ink sm:text-xl">
                          {activeChapter.title}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                          {activeChapter.subtitle}
                        </p>

                        {chapterHasSpotlight && (
                          <div className="mt-3.5">
                            <button
                              type="button"
                              onClick={() => handleLaunchChapterSpotlight(activeChapter)}
                              className="btn-accent min-h-[40px] w-full justify-center px-4 py-2 text-xs font-semibold sm:w-auto"
                            >
                              <Crosshair className="h-4 w-4 shrink-0" />
                              Bắt đầu hướng dẫn trực tiếp (Full Spotlight Tour)
                            </button>
                          </div>
                        )}

                        {recentAwardBanner && (
                          <div className="mt-3 flex items-center gap-2 rounded-xl border border-status-success/30 bg-status-success/10 px-3 py-2 text-xs font-semibold text-status-success">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            <span>{recentAwardBanner}</span>
                          </div>
                        )}
                      </header>

                      {/* Continuous Editorial Flow — zero fragmented sub-numbering */}
                      <div className="divide-y divide-line/80 rounded-2xl border border-line bg-surface px-4 sm:px-6">
                        {activeChapter.topics.map((topic) => (
                          <section key={topic.id} className="space-y-3 py-5 first:pt-5 last:pb-5">
                            <div>
                              <h4 className="text-base font-bold leading-snug text-ink">
                                {topic.title}
                              </h4>
                              <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                                {topic.summary}
                              </p>
                            </div>

                            <ul className="space-y-2 text-sm leading-relaxed text-ink-secondary">
                              {topic.steps.map((step, sIdx) => (
                                <li key={sIdx} className="flex items-start gap-2.5">
                                  <span
                                    aria-hidden="true"
                                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-600"
                                  />
                                  <span>{step}</span>
                                </li>
                              ))}
                            </ul>

                            {topic.tip && (
                              <div className="flex items-start gap-2 rounded-xl border border-accent-200/80 bg-accent-50/55 px-3.5 py-2.5 text-xs leading-relaxed text-accent-950 dark:border-accent-800/70 dark:bg-accent-950/40 dark:text-accent-200">
                                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
                                <span>
                                  <strong>Mẹo hay:</strong> {topic.tip}
                                </span>
                              </div>
                            )}
                          </section>
                        ))}
                      </div>

                      {/* Chapter Completion & Prev/Next Footer */}
                      <footer className="card-muted space-y-3 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs text-ink-secondary">
                            {activeCompleted ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-status-success">
                                <CheckCircle2 className="h-4 w-4" />
                                Bạn đã hoàn thành Chương {activeChapter.order}!
                              </span>
                            ) : (
                              <span>
                                Đánh dấu hoàn thành chương này để lưu tiến độ và nhận{' '}
                                <strong className="text-accent-600">+{activeRewardAmount} MLC</strong>.
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={activeCompleted}
                            onClick={() => void markChapterCompleted(activeChapter, 100)}
                            className={
                              activeCompleted
                                ? 'btn-secondary min-h-[38px] cursor-default px-3.5 py-1.5 text-xs opacity-80'
                                : 'btn-accent min-h-[38px] px-4 py-1.5 text-xs font-semibold'
                            }
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {activeCompleted
                              ? 'Đã hoàn thành'
                              : `Đánh dấu đã đọc (+${activeRewardAmount} MLC)`}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={activeChapterIdx <= 0}
                              onClick={() => {
                                if (activeChapterIdx > 0) {
                                  setActiveChapterId(HANDBOOK_CHAPTERS[activeChapterIdx - 1].id);
                                }
                              }}
                              className="btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                              Chương trước
                            </button>
                            <button
                              type="button"
                              disabled={activeChapterIdx >= HANDBOOK_CHAPTERS.length - 1}
                              onClick={() => {
                                if (activeChapterIdx < HANDBOOK_CHAPTERS.length - 1) {
                                  setActiveChapterId(HANDBOOK_CHAPTERS[activeChapterIdx + 1].id);
                                }
                              }}
                              className="btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
                            >
                              Chương tiếp
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={handleReplayOnboarding}
                            className="btn-ghost min-h-[38px] px-3 py-1.5 text-xs text-accent-600 hover:text-accent-700"
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                            Chạy hướng dẫn nhanh
                          </button>
                        </div>
                      </footer>
                    </article>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
