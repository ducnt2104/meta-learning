import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  ClipboardCheck,
  Clock,
  Coins,
  Compass,
  ExternalLink,
  Flag,
  FlaskConical,
  Gift,
  Hash,
  Loader2,
  Lock,
  Menu,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings,
  Share2,
  ShieldBan,
  SmilePlus,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { CommunityNavTabs } from '@/components/community/CommunityNavTabs';
import {
  ChatCreateRoomModal,
  ChatGiftMlcModal,
  ChatQuickRestrictModal,
  ChatReportModal,
  ChatShareCardModal,
} from '@/components/chat/ChatModals';
import { RoomModerationModal } from '@/components/chat/RoomModerationModal';
import { StickerPicker } from '@/components/chat/StickerPicker';
import { AvatarRenderer, BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { getChatBubbleById } from '@/catalog';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useNotifications } from '@/contexts/NotificationContext';
import { useToast } from '@/contexts/ToastContext';
import {
  ApiError,
  deleteChatMessage,
  getChatChannels,
  getChatMessages,
  muteChatUser,
  normalizeCursorResponse,
  openDmChannel,
  reactChatMessage,
  reportChatMessage,
  searchChatUsers,
  sendChatMessage,
} from '@/lib/api';
import {
  appendOptimisticMessage,
  computeSlowModeRemainingSec,
  formatChatErrorMessage,
  getMessageClientId,
  markMessageFailed,
  parseChatShareDeepLink,
  prepareRetryMessage,
  reconcileAckedMessage,
  reconcileIncomingMessage,
  resolveStickerDisplay,
  type OptimisticChatMessage,
  type ResolvedSticker,
} from '@/lib/communityHelpers';
import { generateUuidV7 } from '@/lib/uuidv7';
import { realtimeWs } from '@/lib/ws';
import { formatDateTime } from '@/lib/format';
import type {
  ChatChannel,
  ChatMessageItem,
  ChatShareCard,
  ChatUserSearchHit,
} from '@/types';

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '👏', '💡'];
const PAGE_LIMIT = 30;

const FALLBACK_COMMUNITY_CHANNELS: ChatChannel[] = [
  { id: 'community_general', kind: 'community', name: 'Sảnh chung' },
  { id: 'subject_toan', kind: 'subject', name: 'Toán học', subject: 'Toán học' },
  { id: 'subject_vatli', kind: 'subject', name: 'Vật lí', subject: 'Vật lí' },
  { id: 'subject_hoahoc', kind: 'subject', name: 'Hóa học', subject: 'Hóa học' },
  { id: 'subject_sinhhoc', kind: 'subject', name: 'Sinh học', subject: 'Sinh học' },
  { id: 'subject_tinhoc', kind: 'subject', name: 'Tin học', subject: 'Tin học' },
  { id: 'subject_lichsu', kind: 'subject', name: 'Lịch sử', subject: 'Lịch sử' },
  { id: 'subject_diali', kind: 'subject', name: 'Địa lí', subject: 'Địa lí' },
  { id: 'subject_nguvan', kind: 'subject', name: 'Ngữ văn', subject: 'Ngữ văn' },
  { id: 'subject_tienganh', kind: 'subject', name: 'Tiếng Anh', subject: 'Tiếng Anh' },
];

export function ChatPage({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  const { wallet, effectToggles } = useEconomy();
  const { wsStatus } = useNotifications();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>(
    searchParams.get('channel') || ''
  );
  const [mobileRailOpen, setMobileRailOpen] = useState(false);

  const [messages, setMessages] = useState<OptimisticChatMessage[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Composer & Modal state
  const [draft, setDraft] = useState('');
  const [pendingCard, setPendingCard] = useState<ChatShareCard | null>(null);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [createRoomKind, setCreateRoomKind] = useState<'group' | 'study_room' | 'dm' | null>(null);
  const [moderationOpen, setModerationOpen] = useState(false);
  const [giftTarget, setGiftTarget] = useState<{ id: string; name: string } | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; senderName: string } | null>(null);
  const [restrictTarget, setRestrictTarget] = useState<{ id: string; name: string } | null>(null);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);

  // Slow-mode & Admin Mute live countdown
  const [slowModeUntilMs, setSlowModeUntilMs] = useState<number | null>(null);
  const [slowModeRemaining, setSlowModeRemaining] = useState(0);
  const [mutedUntilMs, setMutedUntilMs] = useState<number | null>(null);
  const [muteReason, setMuteReason] = useState<string>('');
  const [muteRemainingSec, setMuteRemainingSec] = useState(0);

  // Presence & Typing
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  // DM User Search
  const [dmSearch, setDmSearch] = useState('');
  const [dmResults, setDmResults] = useState<ChatUserSearchHit[]>([]);
  const [searchingDm, setSearchingDm] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const lastTypingEmitRef = useRef<number>(0);

  const isGlobalMod =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'ADMIN' ||
    user?.role === 'MODERATOR' ||
    user?.role === 'TEACHER';

  const requestedChannelParam = searchParams.get('channel') || '';

  const loadChannels = useCallback(async () => {
    setLoadingChannels(true);
    try {
      const res = await getChatChannels();
      const list = Array.isArray(res)
        ? res
        : Array.isArray(res?.channels)
        ? res.channels
        : Array.isArray(res?.items)
        ? res.items
        : [];
      const baseList = list.length > 0 ? list : FALLBACK_COMMUNITY_CHANNELS;
      const finalList =
        requestedChannelParam && !baseList.some((c) => c.id === requestedChannelParam)
          ? [
              ...baseList,
              requestedChannelParam.startsWith('class:')
                ? {
                    id: requestedChannelParam,
                    kind: 'classroom',
                    name: 'Chat Lớp học',
                    classroom_id: requestedChannelParam.slice(6),
                  }
                : {
                    id: requestedChannelParam,
                    kind: 'study_room',
                    name: 'Phòng học cộng đồng',
                  },
            ]
          : baseList;
      setChannels(finalList);
      setActiveChannelId((prev) => {
        if (requestedChannelParam && finalList.some((c) => c.id === requestedChannelParam)) {
          return requestedChannelParam;
        }
        if (prev && finalList.some((c) => c.id === prev)) return prev;
        return finalList[0]?.id || '';
      });
    } catch {
      setChannels(FALLBACK_COMMUNITY_CHANNELS);
      setActiveChannelId((prev) => prev || FALLBACK_COMMUNITY_CHANNELS[0].id);
    } finally {
      setLoadingChannels(false);
    }
  }, [requestedChannelParam]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  // Immediately honor `/chat?channel=<id>` changes when navigating via Ctrl+K while already on ChatPage
  useEffect(() => {
    if (!requestedChannelParam) return;
    setChannels((prev) => {
      if (prev.length === 0 || prev.some((c) => c.id === requestedChannelParam)) return prev;
      return [
        ...prev,
        requestedChannelParam.startsWith('class:')
          ? {
              id: requestedChannelParam,
              kind: 'classroom',
              name: 'Chat Lớp học',
              classroom_id: requestedChannelParam.slice(6),
            }
          : {
              id: requestedChannelParam,
              kind: 'study_room',
              name: 'Phòng học cộng đồng',
            },
      ];
    });
    setActiveChannelId(requestedChannelParam);
  }, [requestedChannelParam]);

  // Deep links: `/chat?dm=<userId>`, `/chat?create=study_room|group|dm`, `/chat?share_kind=lab&...`, or legacy `/chat?share_lab=...`
  useEffect(() => {
    const dmUserId = searchParams.get('dm');
    if (dmUserId && user?.id && dmUserId !== user.id) {
      void openDmChannel(dmUserId)
        .then((ch) => {
          setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [ch, ...prev]));
          setActiveChannelId(ch.id);
          setSearchParams({ channel: ch.id }, { replace: true });
        })
        .catch(() => {
          toast.error('Không mở được cuộc trò chuyện 1-1.');
        });
    }

    const createParam = searchParams.get('create');
    if (createParam === 'study_room' || createParam === 'group' || createParam === 'dm') {
      setCreateRoomKind(createParam);
    }

    const parsedShare = parseChatShareDeepLink(searchParams);
    if (parsedShare) {
      setPendingCard(parsedShare);
    }
  }, [searchParams, user?.id, setSearchParams, toast]);

  // Live slow-mode countdown tick
  useEffect(() => {
    if (!slowModeUntilMs) {
      setSlowModeRemaining(0);
      return;
    }
    const tick = () => {
      const rem = computeSlowModeRemainingSec(slowModeUntilMs);
      setSlowModeRemaining(rem);
      if (rem <= 0) {
        setSlowModeUntilMs(null);
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [slowModeUntilMs]);

  // Live mute countdown tick
  useEffect(() => {
    if (!mutedUntilMs) {
      setMuteRemainingSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((mutedUntilMs - Date.now()) / 1000));
      setMuteRemainingSec(rem);
      if (rem <= 0) {
        setMutedUntilMs(null);
        setMuteReason('');
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [mutedUntilMs]);

  // Load initial cursor page when activeChannelId changes + join WS room
  useEffect(() => {
    if (!activeChannelId) return;
    let alive = true;
    setLoadingMessages(true);
    setMessages([]);
    setNextCursor(null);
    setHasMoreOlder(false);
    setTypingUsers({});
    setSlowModeUntilMs(null);
    setStickerOpen(false);

    realtimeWs.joinChannel(activeChannelId);

    void getChatMessages(activeChannelId, { limit: PAGE_LIMIT })
      .then((res) => {
        if (!alive) return;
        const page = normalizeCursorResponse<ChatMessageItem>(res);
        setMessages(page.items.map((m) => ({ ...m, _deliveryStatus: 'sent' })));
        setNextCursor(page.nextBeforeId);
        setHasMoreOlder(page.hasMore);
        setChannels((prev) =>
          prev.map((c) => (c.id === activeChannelId ? { ...c, unread_count: 0 } : c))
        );
        window.setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'auto' }), 40);
      })
      .catch(() => {
        if (alive) setMessages([]);
      })
      .finally(() => {
        if (alive) setLoadingMessages(false);
      });

    return () => {
      alive = false;
      realtimeWs.leaveChannel(activeChannelId);
    };
  }, [activeChannelId]);

  // Realtime WS Subscriptions (messages, reactions, typing, presence + Phase 3 room RBAC events)
  useEffect(() => {
    const unsubMsg = realtimeWs.on<ChatMessageItem>('chat:message', (msg) => {
      if (!msg?.id || !msg?.channel_id) return;
      if (msg.channel_id === activeChannelId) {
        setMessages((prev) => reconcileIncomingMessage(prev, msg));
        window.setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
      } else {
        setChannels((prev) =>
          prev.map((c) =>
            c.id === msg.channel_id
              ? {
                  ...c,
                  unread_count: (c.unread_count || 0) + 1,
                  last_message_preview: msg.content,
                }
              : c
          )
        );
      }
    });

    const handleDeletedEvent = (payload: {
      message_id?: string;
      id?: string;
      tombstone?: string;
      reason?: string;
    }) => {
      const mid = payload?.message_id || payload?.id;
      if (!mid) return;
      if (payload?.tombstone) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === mid
              ? {
                  ...m,
                  content: payload.tombstone!,
                  sticker_id: null,
                  share_card: null,
                  lucky_mlc: null,
                  deleted_by_mod: true,
                }
              : m
          )
        );
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== mid));
      }
    };
    const unsubDeleted = realtimeWs.on<{
      message_id?: string;
      id?: string;
      tombstone?: string;
      reason?: string;
    }>('chat:deleted', handleDeletedEvent);
    const unsubMessageDeleted = realtimeWs.on<{
      message_id?: string;
      id?: string;
      tombstone?: string;
      reason?: string;
    }>('chat:message_deleted', handleDeletedEvent);

    const unsubBulkDeleted = realtimeWs.on<{
      channel_id?: string;
      user_id?: string;
      message_ids?: string[];
      tombstone?: string;
    }>('chat:bulk_deleted', (payload) => {
      const ids = Array.isArray(payload?.message_ids) ? new Set(payload.message_ids) : null;
      const targetUid = payload?.user_id;
      setMessages((prev) =>
        prev.map((m) => {
          const hit = (ids && ids.has(m.id)) || (targetUid && m.sender_id === targetUid);
          if (!hit) return m;
          return {
            ...m,
            content: payload?.tombstone || 'Tin nhắn đã bị quản trị viên gỡ bỏ.',
            sticker_id: null,
            share_card: null,
            lucky_mlc: null,
            deleted_by_mod: true,
          };
        })
      );
    });

    const unsubMuted = realtimeWs.on<{
      user_id?: string;
      channel_id?: string | null;
      muted_until_ms?: number | null;
      unmuted?: boolean;
      reason?: string;
    }>('chat:muted', (payload) => {
      if (!payload?.user_id || payload.user_id !== user?.id) return;
      if (payload.unmuted || !payload.muted_until_ms) {
        setMutedUntilMs(null);
        setMuteReason('');
        toast.success('Tài khoản của bạn đã được gỡ cấm chat.');
      } else {
        setMutedUntilMs(payload.muted_until_ms);
        setMuteReason(payload.reason || 'Vi phạm nội quy cộng đồng');
        toast.warning(
          `Bạn đang bị tạm cấm trò chuyện${payload.reason ? `: ${payload.reason}` : '.'}`
        );
      }
    });

    const unsubReact = realtimeWs.on<{
      message_id?: string;
      reactions?: Record<string, string[]>;
    }>('chat:reaction', (payload) => {
      if (!payload?.message_id || !payload?.reactions) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === payload.message_id ? { ...m, reactions: payload.reactions } : m
        )
      );
    });

    const unsubTyping = realtimeWs.on<{
      channel_id?: string;
      user_id?: string;
      user_name?: string;
      is_typing?: boolean;
    }>('chat:typing', (payload) => {
      if (
        !payload?.channel_id ||
        payload.channel_id !== activeChannelId ||
        !payload.user_id ||
        payload.user_id === user?.id
      ) {
        return;
      }
      const uid = payload.user_id;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (payload.is_typing === false) delete next[uid];
        else next[uid] = payload.user_name || 'Ai đó';
        return next;
      });
      window.setTimeout(() => {
        setTypingUsers((prev) => {
          const next = { ...prev };
          delete next[uid];
          return next;
        });
      }, 4500);
    });

    const unsubPresence = realtimeWs.on<{
      user_id?: string;
      online?: boolean;
      online_user_ids?: string[];
    }>('presence:update', (payload) => {
      if (Array.isArray(payload?.online_user_ids)) {
        setOnlineUserIds(new Set(payload.online_user_ids));
      } else if (payload?.user_id) {
        setOnlineUserIds((prev) => {
          const next = new Set(prev);
          if (payload.online) next.add(payload.user_id!);
          else next.delete(payload.user_id!);
          return next;
        });
      }
    });

    const unsubRoomUpdated = realtimeWs.on<Partial<ChatChannel> & { channel_id?: string }>(
      'chat:room_updated',
      (payload) => {
        const cid = payload?.channel_id || payload?.id;
        if (!cid) return;
        setChannels((prev) =>
          prev.map((ch) =>
            ch.id === cid
              ? {
                  ...ch,
                  name: typeof payload.name === 'string' ? payload.name : ch.name,
                  description:
                    typeof payload.description === 'string' ? payload.description : ch.description,
                  is_locked:
                    typeof payload.is_locked === 'boolean' ? payload.is_locked : ch.is_locked,
                  slow_mode_sec:
                    typeof payload.slow_mode_sec === 'number'
                      ? payload.slow_mode_sec
                      : ch.slow_mode_sec,
                  is_public:
                    typeof payload.is_public === 'boolean' ? payload.is_public : ch.is_public,
                  join_mode:
                    typeof payload.join_mode === 'string' ? payload.join_mode : ch.join_mode,
                  owner_id: typeof payload.owner_id === 'string' ? payload.owner_id : ch.owner_id,
                  moderator_ids: Array.isArray(payload.moderator_ids)
                    ? payload.moderator_ids
                    : ch.moderator_ids,
                }
              : ch
          )
        );
      }
    );

    const unsubRestricted = realtimeWs.on<{
      channel_id?: string;
      user_id?: string;
      cleared?: boolean;
      restriction?: { reason?: string | null } | null;
      duration?: string;
      reason?: string;
    }>('chat:member_restricted', (payload) => {
      if (payload?.user_id && payload.user_id === user?.id) {
        const isCleared = payload.cleared === true || payload.duration === 'clear';
        const reasonText = (payload.restriction?.reason || payload.reason || '').trim();
        toast.info(
          isCleared
            ? 'Quản trị phòng đã gỡ hạn chế trò chuyện cho bạn.'
            : `Bạn vừa nhận hạn chế trong phòng trò chuyện${reasonText ? `: ${reasonText}` : '.'}`
        );
      }
    });

    const unsubRemoved = realtimeWs.on<{
      channel_id?: string;
      user_id?: string;
      banned?: boolean;
      reason?: string;
    }>('chat:member_removed', (payload) => {
      if (payload?.user_id && payload.user_id === user?.id && payload.channel_id) {
        const removedCid = payload.channel_id;
        toast.error(
          payload.banned
            ? `Bạn đã bị chặn khỏi phòng trò chuyện${payload.reason ? `: ${payload.reason}` : '.'}`
            : 'Bạn đã được mời rời khỏi phòng trò chuyện.'
        );
        setChannels((prev) => {
          const next = prev.filter((c) => c.id !== removedCid);
          if (activeChannelId === removedCid) {
            setActiveChannelId(next[0]?.id || '');
          }
          return next;
        });
      }
    });

    const unsubDisbanded = realtimeWs.on<{ channel_id?: string; name?: string }>(
      'chat:room_disbanded',
      (payload) => {
        const cid = payload?.channel_id;
        if (!cid) return;
        setChannels((prev) =>
          prev.map((c) => (c.id === cid ? { ...c, is_disbanded: true, is_locked: true } : c))
        );
        if (cid === activeChannelId) {
          toast.info(`Phòng "${payload.name || ''}" đã bị giải tán bởi Chủ phòng.`);
        }
      }
    );

    return () => {
      unsubMsg();
      unsubDeleted();
      unsubMessageDeleted();
      unsubBulkDeleted();
      unsubMuted();
      unsubReact();
      unsubTyping();
      unsubPresence();
      unsubRoomUpdated();
      unsubRestricted();
      unsubRemoved();
      unsubDisbanded();
    };
  }, [activeChannelId, user?.id, toast]);

  // Debounced DM user search
  useEffect(() => {
    const q = dmSearch.trim();
    if (q.length < 2) {
      setDmResults([]);
      return;
    }
    let alive = true;
    setSearchingDm(true);
    const timer = window.setTimeout(() => {
      void searchChatUsers(q)
        .then((res) => {
          if (!alive) return;
          const list = Array.isArray(res)
            ? res
            : Array.isArray(res?.users)
            ? res.users
            : Array.isArray(res?.items)
            ? res.items
            : [];
          setDmResults(list.filter((u) => u.id !== user?.id));
        })
        .catch(() => {
          if (alive) setDmResults([]);
        })
        .finally(() => {
          if (alive) setSearchingDm(false);
        });
    }, 280);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [dmSearch, user?.id]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || null,
    [channels, activeChannelId]
  );

  const isCustomManagedKind = Boolean(
    activeChannel && (activeChannel.kind === 'group' || activeChannel.kind === 'study_room')
  );

  const canManageActiveRoom = useMemo(() => {
    if (!activeChannel || !user || activeChannel.is_disbanded) return false;
    if (!isCustomManagedKind) return false;
    if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN' || user.role === 'MODERATOR') return true;
    if (activeChannel.owner_id === user.id) return true;
    if (activeChannel.moderator_ids?.includes(user.id)) return true;
    if (activeChannel.my_role === 'OWNER' || activeChannel.my_role === 'MODERATOR') return true;
    return false;
  }, [activeChannel, user, isCustomManagedKind]);

  const canBypassLockAndSlowMode =
    canManageActiveRoom ||
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'ADMIN' ||
    user?.role === 'MODERATOR';
  const composerBlockedByDisband = Boolean(activeChannel?.is_disbanded);
  const composerBlockedByLock = Boolean(activeChannel?.is_locked && !canBypassLockAndSlowMode);
  const composerBlockedByMute = muteRemainingSec > 0;
  const composerBlockedBySlowMode = slowModeRemaining > 0 && !canBypassLockAndSlowMode;

  const groupedChannels = useMemo(() => {
    const community = channels.filter((c) => c.kind === 'community' || c.kind === 'subject');
    const rooms = channels.filter((c) => c.kind === 'study_room' || c.kind === 'group');
    const classroom = channels.filter((c) => c.kind === 'classroom');
    const dms = channels.filter((c) => c.kind === 'dm');
    return { community, rooms, classroom, dms };
  }, [channels]);

  const handleLoadOlder = async () => {
    if (!activeChannelId || !nextCursor || loadingOlder) return;
    const container = scrollContainerRef.current;
    const prevScrollHeight = container ? container.scrollHeight : 0;
    const prevScrollTop = container ? container.scrollTop : 0;

    setLoadingOlder(true);
    try {
      const res = await getChatMessages(activeChannelId, {
        beforeId: nextCursor,
        limit: PAGE_LIMIT,
      });
      const page = normalizeCursorResponse<ChatMessageItem>(res);
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const freshOlder = page.items
          .filter((m) => !existingIds.has(m.id))
          .map((m) => ({ ...m, _deliveryStatus: 'sent' as const }));
        return [...freshOlder, ...prev];
      });
      setNextCursor(page.nextBeforeId);
      setHasMoreOlder(page.hasMore);

      window.requestAnimationFrame(() => {
        if (container) {
          const delta = container.scrollHeight - prevScrollHeight;
          container.scrollTop = prevScrollTop + delta;
        }
      });
    } catch {
      toast.error('Không tải thêm được tin nhắn cũ.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const dispatchOptimisticMessage = useCallback(
    async (opts: {
      channelId: string;
      content: string;
      shareCard?: ChatShareCard | null;
      stickerId?: string | null;
      luckyMlc?: { amount: number; recipient_id?: string; note?: string } | null;
      existingClientMsgId?: string;
    }) => {
      if (!user) return;
      const clientMsgId = opts.existingClientMsgId || generateUuidV7();
      const nowIso = new Date().toISOString();

      if (opts.existingClientMsgId) {
        setMessages((prev) => prepareRetryMessage(prev, clientMsgId));
      } else {
        const optimistic: OptimisticChatMessage = {
          id: clientMsgId,
          clientMsgId,
          client_msg_id: clientMsgId,
          channel_id: opts.channelId,
          sender_id: user.id,
          sender: {
            id: user.id,
            username: user.username,
            full_name: user.full_name || user.username,
            role: user.role,
            avatar: wallet.equipped.avatar ?? null,
            avatar_frame: wallet.equipped.avatar_frame ?? null,
            custom_avatar_url: wallet.equipped.custom_avatar_url ?? null,
            title: wallet.equipped.title ?? null,
            badge: wallet.equipped.badge ?? null,
            chat_bubble: wallet.equipped.chat_bubble ?? null,
          },
          content: opts.content,
          sticker_id: opts.stickerId ?? null,
          share_card: opts.shareCard ?? null,
          lucky_mlc: opts.luckyMlc ?? null,
          reactions: {},
          created_at: nowIso,
          created_at_ms: Date.now(),
          _deliveryStatus: 'sending',
        };
        setMessages((prev) => appendOptimisticMessage(prev, optimistic));
        window.setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 16);
      }

      const applyFailure = (code?: string, errMsg?: string, retryAfterSec?: number) => {
        if (code === 'SLOW_MODE' && retryAfterSec && retryAfterSec > 0) {
          setSlowModeUntilMs(Date.now() + retryAfterSec * 1000);
        }
        setMessages((prev) =>
          markMessageFailed(prev, clientMsgId, {
            code,
            message: errMsg,
            retryAfterSec,
          })
        );
        toast.error(formatChatErrorMessage(code, errMsg, retryAfterSec));
      };

      const applySlowModeOnSuccess = () => {
        const sm = activeChannel?.slow_mode_sec || 0;
        if (sm > 0 && !canBypassLockAndSlowMode) {
          setSlowModeUntilMs(Date.now() + sm * 1000);
        }
      };

      // Prefer low-latency WebSocket `chat:send` when connected
      if (realtimeWs.isConnected()) {
        const handle = realtimeWs.sendChatMessage(opts.channelId, opts.content, {
          clientMsgId,
          share_card: opts.shareCard ?? null,
          sticker_id: opts.stickerId ?? null,
          lucky_mlc: opts.luckyMlc ?? null,
        });
        if (handle.sent) {
          const ack = await handle.ack;
          if (ack.ok) {
            setMessages((prev) =>
              reconcileAckedMessage(prev, clientMsgId, {
                id: ack.id,
                createdAtMs: ack.createdAtMs,
                message: ack.message,
              })
            );
            applySlowModeOnSuccess();
          } else {
            applyFailure(ack.code, ack.error, ack.retryAfterSec);
          }
          return;
        }
      }

      // Clean REST fallback when WS is disconnected
      try {
        const created = await sendChatMessage(opts.channelId, {
          content: opts.content,
          client_msg_id: clientMsgId,
          sticker_id: opts.stickerId ?? null,
          share_card: opts.shareCard ?? null,
          lucky_mlc: opts.luckyMlc ?? null,
        });
        setMessages((prev) =>
          reconcileAckedMessage(prev, clientMsgId, {
            id: created.id,
            createdAtMs: created.created_at_ms,
            message: created,
          })
        );
        applySlowModeOnSuccess();
      } catch (err) {
        if (err instanceof ApiError) {
          applyFailure(err.code, err.message, err.retryAfterSec);
        } else {
          applyFailure(undefined, err instanceof Error ? err.message : undefined);
        }
      }
    },
    [user, wallet.equipped, activeChannel?.slow_mode_sec, canBypassLockAndSlowMode, toast]
  );

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !activeChannelId ||
      composerBlockedByDisband ||
      composerBlockedByLock ||
      composerBlockedByMute ||
      composerBlockedBySlowMode
    ) {
      return;
    }
    const text = draft.trim();
    if (!text && !pendingCard) return;

    const finalContent = text || (pendingCard ? `Đã chia sẻ: ${pendingCard.title}` : '');
    const cardToSend = pendingCard;
    setDraft('');
    setPendingCard(null);
    realtimeWs.sendTyping(activeChannelId, false);

    void dispatchOptimisticMessage({
      channelId: activeChannelId,
      content: finalContent,
      shareCard: cardToSend,
    });
  };

  const handleSendSticker = (sticker: ResolvedSticker) => {
    if (
      !activeChannelId ||
      composerBlockedByDisband ||
      composerBlockedByLock ||
      composerBlockedByMute ||
      composerBlockedBySlowMode
    ) {
      return;
    }
    void dispatchOptimisticMessage({
      channelId: activeChannelId,
      content: sticker.label,
      stickerId: sticker.id,
    });
  };

  const handleRetryMessage = (msg: OptimisticChatMessage) => {
    const cid = getMessageClientId(msg) || msg.id;
    void dispatchOptimisticMessage({
      channelId: msg.channel_id,
      content: msg.content,
      shareCard: msg.share_card,
      stickerId: msg.sticker_id,
      luckyMlc: msg.lucky_mlc,
      existingClientMsgId: cid,
    });
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    const now = Date.now();
    if (activeChannelId && val.trim() && now - lastTypingEmitRef.current > 2200) {
      lastTypingEmitRef.current = now;
      realtimeWs.sendTyping(activeChannelId, true);
    }
  };

  const handleStartDm = async (target: ChatUserSearchHit) => {
    try {
      const ch = await openDmChannel(target.id);
      setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [ch, ...prev]));
      setActiveChannelId(ch.id);
      setDmSearch('');
      setDmResults([]);
      setMobileRailOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không mở được cuộc trò chuyện riêng.');
    }
  };

  const handleReact = async (msgId: string, emoji: string) => {
    setReactPickerMsgId(null);
    try {
      const res = await reactChatMessage(msgId, emoji);
      if (res?.reactions) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, reactions: res.reactions } : m))
        );
      }
    } catch {
      toast.error('Không thể thả cảm xúc lúc này.');
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    try {
      await deleteChatMessage(msgId);
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xóa được tin nhắn.');
    }
  };

  const typingList = Object.values(typingUsers);

  const railContent = (
    <div className="flex h-full flex-col">
      <div className="border-b border-line p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <MessageCircle className="h-4 w-4 text-accent-600" />
            Trò chuyện
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCreateRoomKind('study_room')}
              className="inline-flex items-center gap-1 rounded-lg bg-accent-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-accent-700"
              title="Tạo phòng học hoặc nhóm mới"
            >
              <Plus className="h-3 w-3" /> Tạo phòng
            </button>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                wsStatus === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-surface-muted text-ink-muted'
              }`}
              title={wsStatus === 'connected' ? 'Đang kết nối trực tuyến' : 'Đang kết nối lại'}
            >
              {wsStatus === 'connected' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            </span>
          </div>
        </div>

        {/* DM User Search */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
          <input
            className="input py-1.5 pl-8 text-xs"
            placeholder="Tìm bạn bè để nhắn tin 1-1..."
            value={dmSearch}
            onChange={(e) => setDmSearch(e.target.value)}
          />
        </div>

        {dmSearch.trim().length >= 2 && (
          <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 text-xs shadow-sm">
            {searchingDm ? (
              <p className="px-2 py-1 text-ink-muted">Đang tìm...</p>
            ) : dmResults.length === 0 ? (
              <p className="px-2 py-1 text-ink-muted">Không tìm thấy tài khoản phù hợp.</p>
            ) : (
              dmResults.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => void handleStartDm(u)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface-muted"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{u.full_name || u.username}</p>
                    <p className="truncate font-mono text-[10px] text-ink-muted">@{u.username}</p>
                  </div>
                  <UserPlus className="h-3.5 w-3.5 shrink-0 text-accent-600" />
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-xs">
        {/* Custom Study Rooms & Groups */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              Phòng học & Nhóm ({groupedChannels.rooms.length})
            </p>
            <Link
              to="/community?tab=discover"
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-accent-600 hover:underline"
            >
              <Compass className="h-3 w-3" /> Khám phá
            </Link>
          </div>
          {groupedChannels.rooms.length === 0 ? (
            <p className="px-2 text-[11px] text-ink-muted">
              Bấm <strong>Tạo phòng</strong> hoặc ghé <strong>Khám phá</strong> để tham gia Study Room.
            </p>
          ) : (
            <div className="space-y-0.5">
              {groupedChannels.rooms.map((ch) => {
                const active = ch.id === activeChannelId;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setActiveChannelId(ch.id);
                      setMobileRailOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-medium transition-colors ${
                      active
                        ? 'bg-accent-600 text-white shadow-sm'
                        : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {ch.is_locked ? (
                        <Lock className="h-3.5 w-3.5 shrink-0 opacity-80" />
                      ) : (
                        <Users className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      )}
                      <span className="truncate">{ch.name}</span>
                    </span>
                    {Boolean(ch.unread_count && ch.unread_count > 0) && (
                      <span className="rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {ch.unread_count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Community & 9 Subjects */}
        <div>
          <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            Cộng đồng & Môn học
          </p>
          <div className="space-y-0.5">
            {groupedChannels.community.map((ch) => {
              const active = ch.id === activeChannelId;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setActiveChannelId(ch.id);
                    setMobileRailOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-medium transition-colors ${
                    active
                      ? 'bg-accent-600 text-white shadow-sm'
                      : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Hash className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{ch.name}</span>
                  </span>
                  {Boolean(ch.unread_count && ch.unread_count > 0) && (
                    <span className="rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                      {ch.unread_count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Classroom Channels */}
        {groupedChannels.classroom.length > 0 && (
          <div>
            <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              Chat Lớp học ({groupedChannels.classroom.length})
            </p>
            <div className="space-y-0.5">
              {groupedChannels.classroom.map((ch) => {
                const active = ch.id === activeChannelId;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setActiveChannelId(ch.id);
                      setMobileRailOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-medium transition-colors ${
                      active
                        ? 'bg-accent-600 text-white shadow-sm'
                        : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Users className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      <span className="truncate">{ch.name}</span>
                    </span>
                    {Boolean(ch.unread_count && ch.unread_count > 0) && (
                      <span className="rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {ch.unread_count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Direct Messages */}
        <div>
          <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            Tin nhắn riêng 1-1 ({groupedChannels.dms.length})
          </p>
          {groupedChannels.dms.length === 0 ? (
            <p className="px-2 text-[11px] text-ink-muted">
              Tìm tên bạn bè ở ô trên để bắt đầu trò chuyện riêng.
            </p>
          ) : (
            <div className="space-y-0.5">
              {groupedChannels.dms.map((ch) => {
                const active = ch.id === activeChannelId;
                const peerOnline = Boolean(
                  ch.peer_online || (ch.peer_user_id && onlineUserIds.has(ch.peer_user_id))
                );
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setActiveChannelId(ch.id);
                      setMobileRailOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left font-medium transition-colors ${
                      active
                        ? 'bg-accent-600 text-white shadow-sm'
                        : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          peerOnline ? 'bg-emerald-500' : 'bg-zinc-400'
                        }`}
                        title={peerOnline ? 'Đang trực tuyến' : 'Ngoại tuyến'}
                      />
                      <span className="truncate">{ch.peer_name || ch.name}</span>
                    </span>
                    {Boolean(ch.unread_count && ch.unread_count > 0) && (
                      <span className="rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {ch.unread_count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const chatWorkspace = (
    <div className="space-y-4">
      {!embedded && <CommunityNavTabs activeTab="chat" />}

      <div className="card grid h-[calc(100dvh-230px)] min-h-[520px] grid-cols-1 overflow-hidden lg:h-[calc(100dvh-180px)] lg:grid-cols-[284px_1fr]">
        {/* Desktop Channel Rail */}
        <aside className="hidden min-h-0 border-r border-line bg-surface-muted/25 lg:block">
          {railContent}
        </aside>

        {/* Mobile Channel Drawer */}
        {mobileRailOpen && (
          <div
            className="fixed inset-0 z-[90] flex bg-zinc-950/55 lg:hidden"
            onClick={() => setMobileRailOpen(false)}
          >
            <div
              className="h-full w-72 max-w-[85vw] border-r border-line bg-surface shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {railContent}
            </div>
          </div>
        )}

        {/* Active Conversation Pane */}
        <section className="flex min-h-0 min-w-0 flex-col bg-surface">
          {/* Channel Topbar */}
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileRailOpen(true)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line text-ink-secondary hover:bg-surface-muted lg:hidden"
                aria-label="Mở danh sách kênh"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-sm font-bold text-ink sm:text-base">
                    {activeChannel?.peer_name || activeChannel?.name || 'Chọn kênh trò chuyện'}
                  </h1>
                  {activeChannel?.is_locked && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      <Lock className="h-2.5 w-2.5" /> Chỉ đọc
                    </span>
                  )}
                  {Boolean(activeChannel?.slow_mode_sec && activeChannel.slow_mode_sec > 0) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                      <Clock className="h-2.5 w-2.5" /> Chậm {activeChannel?.slow_mode_sec}s
                    </span>
                  )}
                  {activeChannel?.kind === 'dm' && activeChannel.peer_user_id && (
                    <Link
                      to={`/profile/${encodeURIComponent(activeChannel.peer_user_id)}`}
                      className="text-[11px] font-semibold text-accent-600 hover:underline"
                    >
                      Xem hồ sơ
                    </Link>
                  )}
                </div>
                <p className="truncate text-[11px] text-ink-muted">
                  {activeChannel?.description ||
                    'Hỗ trợ công thức toán học ($...$), nhãn dán, chia sẻ mô phỏng 2D/3D, đề thi và lì xì MLC.'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {canManageActiveRoom && (
                <button
                  type="button"
                  onClick={() => setModerationOpen(true)}
                  className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs"
                >
                  <Settings className="h-3.5 w-3.5 text-accent-600" />
                  Quản lý phòng
                </button>
              )}

              {activeChannel?.kind === 'dm' && activeChannel.peer_user_id && (
                <button
                  type="button"
                  onClick={() =>
                    setGiftTarget({
                      id: activeChannel.peer_user_id!,
                      name: activeChannel.peer_name || activeChannel.name,
                    })
                  }
                  className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs"
                >
                  <Gift className="h-3.5 w-3.5 text-amber-500" />
                  Lì xì MLC
                </button>
              )}
            </div>
          </header>

          {/* Live Room Status Banners */}
          {composerBlockedByDisband && (
            <div className="border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
              Phòng trò chuyện này đã bị giải tán — chỉ có thể xem lại lịch sử tin nhắn.
            </div>
          )}
          {!composerBlockedByDisband && composerBlockedByLock && (
            <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs font-medium text-amber-800 dark:text-amber-200">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Phòng đang khóa ở chế độ Chỉ đọc — chỉ Chủ phòng và Phó quản trị có thể gửi tin nhắn.
            </div>
          )}

          {/* Message Stream */}
          <div
            ref={scrollContainerRef}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4"
          >
            {hasMoreOlder && nextCursor && (
              <div className="text-center">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlder()}
                  className="btn-secondary px-3 py-1 text-xs"
                >
                  {loadingOlder ? 'Đang tải...' : 'Tải tin cũ hơn'}
                </button>
              </div>
            )}

            {loadingChannels || loadingMessages ? (
              <div className="space-y-3 py-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-2xl bg-surface-muted/60" />
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center text-xs text-ink-muted">
                <MessageCircle className="mb-2 h-8 w-8 opacity-40" />
                <p className="font-semibold text-ink">Chưa có tin nhắn nào trong kênh này</p>
                <p className="mt-1">
                  Hãy đặt câu hỏi, gửi nhãn dán, dán công thức <code>$x^2 + 1 = 0$</code> hoặc chia sẻ mô phỏng 2D/3D!
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isOwn = msg.sender_id === user?.id;
                const senderName =
                  msg.sender?.full_name || msg.sender?.username || msg.sender_name || 'Thành viên';
                const avatarId = msg.sender?.avatar ?? msg.sender_avatar ?? undefined;
                const frameId = msg.sender?.avatar_frame ?? msg.sender_avatar_frame ?? undefined;
                const titleId = msg.sender?.title ?? msg.sender_title ?? undefined;
                const bubbleId = msg.sender?.chat_bubble ?? msg.sender_chat_bubble ?? undefined;
                const bubbleMeta = bubbleId ? getChatBubbleById(bubbleId) : undefined;
                const reactions = msg.reactions || {};
                const sticker = msg.sticker_id ? resolveStickerDisplay(msg.sticker_id) : null;
                const delivery = msg._deliveryStatus || 'sent';
                const canDelete = (isOwn || isGlobalMod || canManageActiveRoom) && delivery === 'sent';
                const canRestrictSender = !isOwn && (canManageActiveRoom || isGlobalMod);

                const bubbleStyle: React.CSSProperties | undefined = bubbleMeta
                  ? {
                      backgroundImage: `linear-gradient(135deg, ${bubbleMeta.config.bgGradient[0]}, ${bubbleMeta.config.bgGradient[1]})`,
                      borderColor: bubbleMeta.config.borderColor,
                      color: bubbleMeta.config.textColor,
                      boxShadow: bubbleMeta.config.glowColor
                        ? `0 0 14px ${bubbleMeta.config.glowColor}33`
                        : undefined,
                    }
                  : undefined;

                return (
                  <div
                    key={msg.id}
                    className={`group flex items-start gap-2.5 ${isOwn ? 'flex-row-reverse' : ''} ${
                      delivery === 'sending' ? 'opacity-75' : ''
                    }`}
                  >
                    <Link
                      to={`/profile/${encodeURIComponent(msg.sender_id)}`}
                      className="shrink-0"
                      title={`Xem hồ sơ ${senderName}`}
                    >
                      <AvatarRenderer
                        size={36}
                        avatarId={avatarId}
                        frameId={frameId}
                        customAvatarUrl={msg.sender?.custom_avatar_url}
                        showFrame={effectToggles.avatarFrames}
                        alt={senderName}
                      />
                    </Link>

                    <div
                      className={`flex min-w-0 max-w-[82%] flex-col sm:max-w-[72%] ${
                        isOwn ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`mb-1 flex flex-wrap items-center gap-1.5 text-[11px] ${
                          isOwn ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <Link
                          to={`/profile/${encodeURIComponent(msg.sender_id)}`}
                          className="font-semibold text-ink hover:underline"
                        >
                          {senderName}
                        </Link>
                        {msg.sender?.badge && <BadgeRenderer badgeId={msg.sender.badge} size={15} />}
                        {titleId && <TitleRenderer titleId={titleId} size="xs" />}
                        <span className="inline-flex items-center gap-1 text-[10px] text-ink-muted">
                          {delivery === 'sending' ? (
                            <>
                              <Loader2 className="h-2.5 w-2.5 animate-spin" /> Đang gửi...
                            </>
                          ) : (
                            formatDateTime(msg.created_at)
                          )}
                        </span>
                      </div>

                      {/* Sticker Bubble vs Text Bubble */}
                      {sticker ? (
                        <div
                          style={{
                            backgroundColor: sticker.bg,
                            borderColor: `${sticker.accent}55`,
                          }}
                          className="flex flex-col items-center gap-1 rounded-2xl border px-5 py-3 text-center shadow-sm"
                        >
                          <span className="text-4xl leading-none">{sticker.glyph}</span>
                          <span
                            className="text-xs font-bold"
                            style={{ color: sticker.accent }}
                          >
                            {sticker.label}
                          </span>
                        </div>
                      ) : (
                        <div
                          style={bubbleStyle}
                          className={`max-w-full overflow-x-auto break-words rounded-2xl border px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                            bubbleStyle
                              ? ''
                              : isOwn
                              ? 'border-accent-500/40 bg-accent-600 text-white'
                              : 'border-line bg-surface-muted/60 text-ink'
                          }`}
                        >
                          <MathText text={msg.content} block />

                          {/* Share Card */}
                          {msg.share_card && (
                            <Link
                              to={msg.share_card.url.replace(/([?&])open=/, '$1lab=')}
                              className="mt-2 flex items-center justify-between gap-2.5 rounded-xl border border-line bg-surface/95 p-2.5 text-left text-xs text-ink shadow-sm transition-colors hover:border-accent-500"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                {msg.share_card.kind === 'lab' ? (
                                  <FlaskConical className="h-4 w-4 shrink-0 text-accent-600" />
                                ) : msg.share_card.kind === 'exam' ? (
                                  <ClipboardCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                                ) : (
                                  <BookOpen className="h-4 w-4 shrink-0 text-sky-600" />
                                )}
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-ink">
                                    {msg.share_card.title}
                                  </p>
                                  {msg.share_card.subtitle && (
                                    <p className="truncate text-[11px] text-ink-muted">
                                      {msg.share_card.subtitle}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-accent-600" />
                            </Link>
                          )}

                          {/* Lucky MLC Gift Banner */}
                          {msg.lucky_mlc && msg.lucky_mlc.amount > 0 && (
                            <div className="mt-2 flex items-center gap-2 rounded-xl border border-amber-400/60 bg-amber-50/90 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                              <Coins className="h-4 w-4 shrink-0 text-amber-500" />
                              <span>
                                Lì xì +{msg.lucky_mlc.amount.toLocaleString('vi-VN')} MLC
                                {msg.lucky_mlc.note ? ` — "${msg.lucky_mlc.note}"` : ''}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Failed Delivery Inline Retry */}
                      {delivery === 'failed' && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-rose-600 dark:text-rose-400">
                          <span className="inline-flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5" />
                            {msg._errorMessage || 'Gửi thất bại'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRetryMessage(msg)}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                          >
                            <RotateCcw className="h-3 w-3" /> Gửi lại
                          </button>
                        </div>
                      )}

                      {/* Reactions + Hover Actions */}
                      {delivery === 'sent' && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {Object.entries(reactions).map(([emoji, uids]) => {
                            if (!Array.isArray(uids) || uids.length === 0) return null;
                            const reacted = Boolean(user?.id && uids.includes(user.id));
                            return (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => void handleReact(msg.id, emoji)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                                  reacted
                                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span className="font-mono text-[10px]">{uids.length}</span>
                              </button>
                            );
                          })}

                          <div className="relative flex items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() =>
                                setReactPickerMsgId((cur) => (cur === msg.id ? null : msg.id))
                              }
                              className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
                              title="Thả cảm xúc"
                            >
                              <SmilePlus className="h-3.5 w-3.5" />
                            </button>

                            {!isOwn && (
                              <button
                                type="button"
                                onClick={() =>
                                  setGiftTarget({ id: msg.sender_id, name: senderName })
                                }
                                className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-amber-600"
                                title="Gửi lì xì MLC"
                              >
                                <Gift className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteMsg(msg.id)}
                                className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-status-danger"
                                title="Xóa tin nhắn"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {!isOwn && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReportTarget({ id: msg.id, senderName })
                                }
                                className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-amber-600"
                                title="Báo cáo tin nhắn"
                              >
                                <Flag className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {canRestrictSender && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRestrictTarget({ id: msg.sender_id, name: senderName })
                                }
                                className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-status-danger"
                                title="Hạn chế / Tắt tiếng người dùng"
                              >
                                <ShieldBan className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {reactPickerMsgId === msg.id && (
                              <div className="absolute bottom-full left-0 z-20 mb-1 flex gap-1 rounded-full border border-line bg-surface px-2 py-1 shadow-lg">
                                {QUICK_REACTIONS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => void handleReact(msg.id, em)}
                                    className="rounded-full p-1 text-sm transition-transform hover:scale-125"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {typingList.length > 0 && (
              <p className="text-xs italic text-ink-muted">
                {typingList.join(', ')} đang soạn tin...
              </p>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Pending Share Card Preview */}
          {pendingCard && (
            <div className="flex items-center justify-between gap-2 border-t border-line bg-accent-50/40 px-4 py-2 text-xs dark:bg-accent-950/25">
              <span className="truncate font-medium text-ink">
                Đính kèm thẻ: <strong>{pendingCard.title}</strong> ({pendingCard.url})
              </span>
              <button
                type="button"
                onClick={() => setPendingCard(null)}
                className="rounded p-1 text-ink-muted hover:text-ink"
                aria-label="Gỡ thẻ đính kèm"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Live Admin Mute Strip */}
          {composerBlockedByMute && (
            <div className="flex items-center gap-2 border-t border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
              <ShieldBan className="h-4 w-4 shrink-0" />
              <span>
                Bạn đang bị tạm cấm trò chuyện (còn <strong>{Math.ceil(muteRemainingSec / 60)} phút</strong>)
                {muteReason ? ` — Lý do: ${muteReason}` : '.'}
              </span>
            </div>
          )}

          {/* Live Slow-Mode Countdown Strip */}
          {composerBlockedBySlowMode && (
            <div className="flex items-center gap-2 border-t border-sky-500/30 bg-sky-500/10 px-4 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              Chế độ chậm đang bật — chờ <strong>{slowModeRemaining} giây</strong> trước khi gửi tin nhắn tiếp theo.
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="relative flex shrink-0 items-center gap-2 border-t border-line bg-surface px-3 py-2.5 sm:px-4"
          >
            <StickerPicker
              open={stickerOpen}
              onClose={() => setStickerOpen(false)}
              onSelect={handleSendSticker}
            />

            <button
              type="button"
              disabled={composerBlockedByDisband || composerBlockedByLock}
              onClick={() => setStickerOpen((v) => !v)}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-45 ${
                stickerOpen
                  ? 'border-accent-600 bg-accent-600 text-white'
                  : 'border-line text-ink-secondary hover:bg-surface-muted hover:text-accent-600'
              }`}
              title="Gửi nhãn dán (Stickers)"
              aria-label="Mở bảng nhãn dán"
            >
              <Sparkles className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={composerBlockedByDisband || composerBlockedByLock}
              onClick={() => setShareModalOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line text-ink-secondary transition-colors hover:bg-surface-muted hover:text-accent-600 disabled:opacity-45"
              title="Chia sẻ Đề thi, Mô phỏng 2D/3D hoặc Bài học"
              aria-label="Chia sẻ thẻ học tập"
            >
              <Share2 className="h-4 w-4" />
            </button>

            <input
              type="text"
              disabled={composerBlockedByDisband || composerBlockedByLock || composerBlockedByMute}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              placeholder={
                composerBlockedByDisband
                  ? 'Phòng đã giải tán'
                  : composerBlockedByMute
                  ? 'Bạn đang bị tạm cấm trò chuyện'
                  : composerBlockedByLock
                  ? 'Phòng đang khóa (Chỉ đọc)'
                  : 'Nhắn tin hoặc gõ công thức Toán ($\\int_0^1 x^2 dx$)...'
              }
              className="input min-h-[40px] min-w-0 flex-1 text-sm disabled:opacity-60"
            />

            <button
              type="submit"
              disabled={
                composerBlockedByDisband ||
                composerBlockedByLock ||
                composerBlockedByMute ||
                composerBlockedBySlowMode ||
                (!draft.trim() && !pendingCard)
              }
              className="btn-accent min-h-[40px] shrink-0 px-4 text-xs font-semibold"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">
                {composerBlockedBySlowMode ? `${slowModeRemaining}s` : 'Gửi'}
              </span>
            </button>
          </form>
        </section>
      </div>

      {/* Accessible Modals */}
      <ChatShareCardModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        onAttach={(card) => setPendingCard(card)}
      />

      <ChatCreateRoomModal
        open={Boolean(createRoomKind)}
        initialKind={createRoomKind || 'study_room'}
        onClose={() => {
          setCreateRoomKind(null);
          if (searchParams.has('create')) {
            const next = new URLSearchParams(searchParams);
            next.delete('create');
            setSearchParams(next, { replace: true });
          }
        }}
        onCreated={(channel) => {
          setChannels((prev) => (prev.some((c) => c.id === channel.id) ? prev : [channel, ...prev]));
          setActiveChannelId(channel.id);
        }}
      />

      <RoomModerationModal
        open={moderationOpen}
        channel={activeChannel}
        onClose={() => setModerationOpen(false)}
        onChannelUpdated={(patch) => {
          if (!activeChannel) return;
          setChannels((prev) =>
            prev.map((c) => (c.id === activeChannel.id ? { ...c, ...patch } : c))
          );
        }}
        onChannelDisbanded={(cid) => {
          setChannels((prev) =>
            prev.map((c) => (c.id === cid ? { ...c, is_disbanded: true, is_locked: true } : c))
          );
        }}
      />

      <ChatReportModal
        open={Boolean(reportTarget)}
        messageId={reportTarget?.id ?? null}
        senderName={reportTarget?.senderName}
        onSubmitReport={(mid, reason) => reportChatMessage(mid, reason)}
        onClose={() => setReportTarget(null)}
      />

      <ChatQuickRestrictModal
        open={Boolean(restrictTarget)}
        channelId={activeChannelId}
        useRoomRbac={canManageActiveRoom}
        targetUserId={restrictTarget?.id ?? null}
        targetUserName={restrictTarget?.name ?? ''}
        onFallbackMute={(uid, mins, reason, chId) => muteChatUser(uid, mins, reason, chId)}
        onClose={() => setRestrictTarget(null)}
      />

      {giftTarget && (
        <ChatGiftMlcModal
          open={Boolean(giftTarget)}
          recipientId={giftTarget.id}
          recipientName={giftTarget.name}
          channelId={activeChannelId}
          onClose={() => setGiftTarget(null)}
        />
      )}
    </div>
  );

  return embedded ? chatWorkspace : <Layout>{chatWorkspace}</Layout>;
}
