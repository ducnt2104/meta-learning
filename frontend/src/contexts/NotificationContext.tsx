import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api, getAuthToken, getCommunityRequests, getInbox } from '@/lib/api';
import { realtimeWs, type RealtimeConnectionStatus } from '@/lib/ws';

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  link?: string | null;
  is_read: boolean;
  created_at: string;
}

interface NotificationContextValue {
  items: NotificationItem[];
  unreadCount: number;
  unreadMailCount: number;
  unclaimedMailCount: number;
  pendingCommunityRequestCount: number;
  wsStatus: RealtimeConnectionStatus;
  loading: boolean;
  refresh: (options?: { force?: boolean }) => Promise<void>;
  refreshInboxBadges: () => Promise<void>;
  refreshCommunityBadges: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  pushNotification: (item: NotificationItem) => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

const MIN_FETCH_GAP_MS = 5_000;
const DISCONNECTED_FALLBACK_POLL_MS = 65_000;

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMailCount, setUnreadMailCount] = useState(0);
  const [unclaimedMailCount, setUnclaimedMailCount] = useState(0);
  const [pendingCommunityRequestCount, setPendingCommunityRequestCount] = useState(0);
  const [wsStatus, setWsStatus] = useState<RealtimeConnectionStatus>(() => realtimeWs.getStatus());
  const [loading, setLoading] = useState(false);

  const inFlightRef = useRef<Promise<void> | null>(null);
  const lastFetchedMsRef = useRef<number>(0);

  const refreshInboxBadges = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await getInbox();
      if (res) {
        setUnreadMailCount(typeof res.unread_count === 'number' ? res.unread_count : 0);
        setUnclaimedMailCount(typeof res.unclaimed_count === 'number' ? res.unclaimed_count : 0);
      }
    } catch {
      // Quietly keep previous state when offline or endpoint absent
    }
  }, [isAuthenticated]);

  const refreshCommunityBadges = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await getCommunityRequests({ scope: 'all', page: 1, limit: 1 });
      setPendingCommunityRequestCount(
        typeof res.pending_count === 'number' ? res.pending_count : 0
      );
    } catch {
      // Quietly keep previous state when offline
    }
  }, [isAuthenticated]);

  const refresh = useCallback(
    async (options?: { force?: boolean }) => {
      if (!isAuthenticated) return;
      if (!options?.force && typeof document !== 'undefined' && document.hidden) {
        return;
      }
      const now = Date.now();
      if (!options?.force && now - lastFetchedMsRef.current < MIN_FETCH_GAP_MS) {
        return;
      }
      if (inFlightRef.current) {
        return inFlightRef.current;
      }

      const task = (async () => {
        setLoading(true);
        lastFetchedMsRef.current = Date.now();
        try {
          const res = await api.get<{
            unread_count?: number;
            notifications?: NotificationItem[];
          }>('/api/notifications');
          const list = Array.isArray(res?.notifications) ? res.notifications : [];
          setItems(list);
          setUnreadCount(
            typeof res?.unread_count === 'number'
              ? res.unread_count
              : list.filter((n) => !n.is_read).length
          );
        } catch {
          // Quietly keep previous state when offline
        } finally {
          setLoading(false);
          inFlightRef.current = null;
        }
      })();

      inFlightRef.current = task;
      return task;
    },
    [isAuthenticated]
  );

  const pushNotification = useCallback((incoming: NotificationItem) => {
    setItems((prev) => {
      if (prev.some((n) => n.id === incoming.id)) return prev;
      return [incoming, ...prev].slice(0, 60);
    });
    if (!incoming.is_read) {
      setUnreadCount((c) => c + 1);
    }
  }, []);

  // Singleton WebSocket connection per authenticated session — ZERO polling while WS connected!
  useEffect(() => {
    const unsubStatus = realtimeWs.subscribeStatus(setWsStatus);

    if (!isAuthenticated || !user?.id) {
      realtimeWs.disconnect();
      setItems([]);
      setUnreadCount(0);
      setUnreadMailCount(0);
      setUnclaimedMailCount(0);
      setPendingCommunityRequestCount(0);
      lastFetchedMsRef.current = 0;
      return () => {
        unsubStatus();
      };
    }

    const token = getAuthToken();
    realtimeWs.connect(token);

    // Exactly 1 initial deduplicated fetch on login
    void refresh({ force: true });
    void refreshInboxBadges();
    void refreshCommunityBadges();

    const unsubNotif = realtimeWs.on<NotificationItem>('notification:new', (payload) => {
      if (payload && payload.id) {
        pushNotification({
          id: String(payload.id),
          kind: String(payload.kind || 'info'),
          title: String(payload.title || 'Thông báo mới'),
          body: String(payload.body || ''),
          link: payload.link ?? null,
          is_read: Boolean(payload.is_read),
          created_at: String(payload.created_at || new Date().toISOString()),
        });
      }
    });

    const unsubMail = realtimeWs.on<Record<string, unknown>>('mail:new', (payload) => {
      setUnreadMailCount((c) => c + 1);
      if (payload?.has_rewards || payload?.rewards) {
        setUnclaimedMailCount((c) => c + 1);
      }
      if (payload?.title) {
        pushNotification({
          id: `mail_${String(payload.id || Date.now())}`,
          kind: 'mail',
          title: `Thư mới: ${String(payload.title)}`,
          body: String(payload.body || 'Bạn vừa nhận được thư và quà trong Hòm thư.'),
          link: '/inbox',
          is_read: false,
          created_at: String(payload.created_at || new Date().toISOString()),
        });
      }
    });

    const unsubReqCreated = realtimeWs.on<Record<string, unknown>>(
      'community:request_created',
      () => {
        void refreshCommunityBadges();
      }
    );

    const unsubReqUpdated = realtimeWs.on<Record<string, unknown>>(
      'community:request_updated',
      () => {
        void refreshCommunityBadges();
      }
    );

    // Fallback slow poll ONLY if WS has stayed disconnected for >60s
    const fallbackTimer = window.setInterval(() => {
      if (
        !realtimeWs.isConnected() &&
        realtimeWs.getDisconnectedDurationMs() >= 60_000 &&
        !document.hidden
      ) {
        void refresh();
        void refreshInboxBadges();
        void refreshCommunityBadges();
      }
    }, DISCONNECTED_FALLBACK_POLL_MS);

    const onVisibility = () => {
      if (!document.hidden && !realtimeWs.isConnected()) {
        realtimeWs.connect(getAuthToken());
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubStatus();
      unsubNotif();
      unsubMail();
      unsubReqCreated();
      unsubReqUpdated();
      window.clearInterval(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    isAuthenticated,
    user?.id,
    refresh,
    refreshInboxBadges,
    refreshCommunityBadges,
    pushNotification,
  ]);

  const markRead = useCallback(async (id: string) => {
    let decremented = false;
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === id && !item.is_read) {
          decremented = true;
          return { ...item, is_read: true };
        }
        return item;
      })
    );
    if (decremented) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      await api.post(`/api/notifications/${encodeURIComponent(id)}/read`);
    } catch {
      // Keep optimistic read status when offline
    }
  }, []);

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
    setUnreadCount(0);
    try {
      await api.post('/api/notifications/read-all');
    } catch {
      // Keep optimistic read status when offline
    }
  }, []);

  const value = useMemo<NotificationContextValue>(
    () => ({
      items,
      unreadCount,
      unreadMailCount,
      unclaimedMailCount,
      pendingCommunityRequestCount,
      wsStatus,
      loading,
      refresh,
      refreshInboxBadges,
      refreshCommunityBadges,
      markRead,
      markAllRead,
      pushNotification,
    }),
    [
      items,
      unreadCount,
      unreadMailCount,
      unclaimedMailCount,
      pendingCommunityRequestCount,
      wsStatus,
      loading,
      refresh,
      refreshInboxBadges,
      refreshCommunityBadges,
      markRead,
      markAllRead,
      pushNotification,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return ctx;
}
