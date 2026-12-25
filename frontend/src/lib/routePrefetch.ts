/**
 * Deduplicated hover / focus route chunk prefetcher for lazy-loaded pages.
 * Respects Data Saver (Save-Data / 2G) and guarantees each route chunk is requested at most once.
 */

type RouteLoader = () => Promise<unknown>;

const ROUTE_LOADERS: Record<string, RouteLoader> = {
  '/dashboard': () => import('@/pages/StudentDashboardPage'),
  '/teacher': () => import('@/pages/TeacherDashboardPage'),
  '/exams': () => import('@/pages/JoinExamPage'),
  '/join': () => import('@/pages/JoinExamPage'),
  '/exams/new': () => import('@/pages/ExamCreatorPage'),
  '/exams/create': () => import('@/pages/ExamCreatorPage'),
  '/library': () => import('@/pages/LibraryPage'),
  '/community': () => import('@/pages/CommunityHubPage'),
  '/groups': () => import('@/pages/PrivateGroupsPage'),
  '/classes': () => import('@/pages/ClassroomPage'),
  '/chat': () => import('@/pages/ChatPage'),
  '/admin': () => import('@/pages/AdminDashboardPage'),
  '/inbox': () => import('@/pages/InboxPage'),
  '/shop': () => import('@/pages/ShopPage'),
  '/profile': () => import('@/pages/PublicProfilePage'),
  '/learn': () => import('@/pages/LearnPage'),
  '/mistakes': () => import('@/pages/MistakeNotebookPage'),
  '/banks': () => import('@/pages/QuestionBankPage'),
  '/quests': () => import('@/pages/QuestsPage'),
  '/settings': () => import('@/pages/SettingsPage'),
  '/lessons/studio': () => import('@/components/InteractiveLessonStudio'),
  '/guide': () => import('@/pages/GuidePage'),
};

export const ROUTE_PREFETCH_KEYS = Object.freeze(Object.keys(ROUTE_LOADERS));

const prefetchedPaths = new Set<string>();

interface NavigatorWithConnection extends Navigator {
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

function shouldSkipPrefetchForBandwidth(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as NavigatorWithConnection).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g') return true;
  return false;
}

/** Normalizes route path by stripping query strings, hash fragments, and trailing slashes. */
export function normalizePrefetchPath(to: string): string {
  const clean = (to || '').split(/[?#]/)[0].trim();
  if (!clean || clean === '/') return '/';
  return clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

/**
 * Triggers a deduplicated background dynamic import for a known lazy route.
 * Returns `true` if a new prefetch was kicked off, `false` if skipped or already prefetched.
 */
export function prefetchRoute(
  to: string,
  customLoaders: Record<string, RouteLoader> = ROUTE_LOADERS
): boolean {
  if (shouldSkipPrefetchForBandwidth()) return false;
  const normalized = normalizePrefetchPath(to);
  if (prefetchedPaths.has(normalized)) return false;

  const loader = customLoaders[normalized];
  if (!loader) return false;

  prefetchedPaths.add(normalized);
  try {
    void Promise.resolve(loader()).catch(() => {
      // Allow retry if a transient network glitch aborted the chunk download
      prefetchedPaths.delete(normalized);
    });
    return true;
  } catch {
    prefetchedPaths.delete(normalized);
    return false;
  }
}

export function hasPrefetchedRoute(to: string): boolean {
  return prefetchedPaths.has(normalizePrefetchPath(to));
}

export function resetRoutePrefetchCache(): void {
  prefetchedPaths.clear();
}
