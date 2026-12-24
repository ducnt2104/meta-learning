import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  ClipboardCheck,
  Coins,
  ExternalLink,
  Flag,
  FlaskConical,
  Gift,
  Hash,
  Menu,
  MessageCircle,
  Search,
  Send,
  Share2,
  ShieldBan,
  SmilePlus,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { ChatGiftMlcModal, ChatShareCardModal } from '@/components/chat/ChatModals';
import { AvatarRenderer, BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { getChatBubbleById } from '@/catalog';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useNotifications } from '@/contexts/NotificationContext';
import { useToast } from '@/contexts/ToastContext';
import {
  deleteChatMessage,
  getChatChannels,
  getChatMessages,
  muteChatUser,
  openDmChannel,
  reactChatMessage,
  reportChatMessage,
  searchChatUsers,
  sendChatMessage,
} from '@/lib/api';
import { realtimeWs } from '@/lib/ws';
import { formatDateTime } from '@/lib/format';
import type {
  ChatChannel,
  ChatMessageItem,
  ChatShareCard,
  ChatUserSearchHit,
} from '@/types';

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '👏', '💡'];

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

export function ChatPage() {
  const { user } = useAuth();
  const { effectToggles } = useEconomy();
  const { wsStatus } = useNotifications();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>(
    searchParams.get('channel') || ''
  );
  const [mobileRailOpen, setMobileRailOpen] = useState(false);

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [pendingCard, setPendingCard] = useState<ChatShareCard | null>(null);
  const [sending, setSending] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [giftTarget, setGiftTarget] = useState<{ id: string; name: string } | null>(null);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);

  // Presence & Typing
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  // DM User Search
  const [dmSearch, setDmSearch] = useState('');
  const [dmResults, setDmResults] = useState<ChatUserSearchHit[]>([]);
  const [searchingDm, setSearchingDm] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const lastTypingEmitRef = useRef<number>(0);

  const isMod = user?.role === 'ADMIN' || user?.role === 'TEACHER';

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
      const finalList = list.length > 0 ? list : FALLBACK_COMMUNITY_CHANNELS;
      setChannels(finalList);
      setActiveChannelId((prev) => {
        if (prev && finalList.some((c) => c.id === prev)) return prev;
        return finalList[0]?.id || '';
      });
    } catch {
      setChannels(FALLBACK_COMMUNITY_CHANNELS);
      setActiveChannelId((prev) => prev || FALLBACK_COMMUNITY_CHANNELS[0].id);
    } finally {
      setLoadingChannels(false);
    }
  }, []);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  // Support deep link `/chat?dm=<userId>` or `/chat?share_lab=<slug>&share_title=<title>`
  useEffect(() => {
    const dmUserId = searchParams.get('dm');
    if (dmUserId && user?.id && dmUserId !== user.id) {
      void openDmChannel(dmUserId)
        .then((ch) => {
          setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [ch, ...prev]));
          setActiveChannelId(ch.id);
          setSearchParams({ channel: ch.id }, { replace: true });
        })
        .catch(() => {});
    }
    const shareLab = searchParams.get('share_lab');
    const shareTitle = searchParams.get('share_title');
    if (shareLab && shareTitle) {
      setPendingCard({
        kind: 'lab',
        id: shareLab,
        title: shareTitle,
        url: `/library?open=${encodeURIComponent(shareLab)}`,
      });
    }
  }, [searchParams, user?.id, setSearchParams]);

  // Load messages when activeChannelId changes + join WS room
  useEffect(() => {
    if (!activeChannelId) return;
    let alive = true;
    setLoadingMessages(true);
    setMessages([]);
    setNextCursor(null);
    setTypingUsers({});

    realtimeWs.joinChannel(activeChannelId);

    void getChatMessages(activeChannelId, { limit: 40 })
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res)
          ? res
          : Array.isArray(res?.messages)
          ? res.messages
          : Array.isArray(res?.items)
          ? res.items
          : [];
        setMessages(list);
        setNextCursor(!Array.isArray(res) ? res?.next_cursor ?? null : null);
        // Clear unread count for opened channel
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

  // Realtime WebSocket Subscriptions (messages, reactions, typing, presence)
  useEffect(() => {
    const unsubMsg = realtimeWs.on<ChatMessageItem>('chat:message', (msg) => {
      if (!msg?.id || !msg?.channel_id) return;
      if (msg.channel_id === activeChannelId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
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
        if (payload.is_typing === false) {
          delete next[uid];
        } else {
          next[uid] = payload.user_name || 'Ai đó';
        }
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

    return () => {
      unsubMsg();
      unsubReact();
      unsubTyping();
      unsubPresence();
    };
  }, [activeChannelId, user?.id]);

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

  const groupedChannels = useMemo(() => {
    const community = channels.filter((c) => c.kind === 'community' || c.kind === 'subject');
    const classroom = channels.filter((c) => c.kind === 'classroom');
    const dms = channels.filter((c) => c.kind === 'dm');
    return { community, classroom, dms };
  }, [channels]);

  const handleLoadOlder = async () => {
    if (!activeChannelId || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await getChatMessages(activeChannelId, { before: nextCursor, limit: 35 });
      const older = Array.isArray(res)
        ? res
        : Array.isArray(res?.messages)
        ? res.messages
        : Array.isArray(res?.items)
        ? res.items
        : [];
      setMessages((prev) => [...older, ...prev]);
      setNextCursor(!Array.isArray(res) ? res?.next_cursor ?? null : null);
    } catch {
      toast.error('Không tải thêm được tin nhắn cũ.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannelId || sending) return;
    const text = draft.trim();
    if (!text && !pendingCard) return;

    setSending(true);
    try {
      const created = await sendChatMessage(activeChannelId, {
        content: text || (pendingCard ? `Đã chia sẻ: ${pendingCard.title}` : ''),
        share_card: pendingCard,
      });
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setDraft('');
      setPendingCard(null);
      realtimeWs.sendTyping(activeChannelId, false);
      window.setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi tin nhắn lúc này.');
    } finally {
      setSending(false);
    }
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
      // ignore reaction error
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

  const handleReportMsg = async (msgId: string) => {
    const reason = window.prompt('Nhập lý do báo cáo tin nhắn này:', 'Nội dung không phù hợp');
    if (!reason || !reason.trim()) return;
    try {
      await reportChatMessage(msgId, reason.trim());
      toast.success('Đã gửi báo cáo tới quản trị viên.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không gửi được báo cáo.');
    }
  };

  const handleMuteSender = async (senderId: string, senderName: string) => {
    const minsRaw = window.prompt(`Tắt tiếng ${senderName} trong bao nhiêu phút?`, '30');
    const mins = Number(minsRaw);
    if (!Number.isFinite(mins) || mins <= 0) return;
    try {
      await muteChatUser(senderId, Math.round(mins), 'Vi phạm quy tắc trò chuyện');
      toast.success(`Đã tắt tiếng ${senderName} trong ${Math.round(mins)} phút.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tắt tiếng tài khoản này.');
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
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              wsStatus === 'connected'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-surface-muted text-ink-muted'
            }`}
          >
            {wsStatus === 'connected' ? (
              <>
                <Wifi className="h-3 w-3" /> Trực tiếp
              </>
            ) : (
              <>
                <WifiOff className="h-3 w-3" /> Đang nối lại
              </>
            )}
          </span>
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

  return (
    <Layout>
      <div className="card grid h-[calc(100dvh-190px)] min-h-[520px] grid-cols-1 overflow-hidden lg:h-[calc(100dvh-132px)] lg:grid-cols-[276px_1fr]">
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
        <section className="flex min-h-0 flex-col bg-surface">
          {/* Channel Topbar */}
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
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
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-sm font-bold text-ink sm:text-base">
                    {activeChannel?.peer_name || activeChannel?.name || 'Chọn kênh trò chuyện'}
                  </h1>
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
                    'Hỗ trợ công thức toán học ($...$), chia sẻ mô phỏng 2D/3D, đề thi và lì xì MLC.'}
                </p>
              </div>
            </div>

            {activeChannel?.kind === 'dm' && activeChannel.peer_user_id && (
              <button
                type="button"
                onClick={() =>
                  setGiftTarget({
                    id: activeChannel.peer_user_id!,
                    name: activeChannel.peer_name || activeChannel.name,
                  })
                }
                className="btn-secondary shrink-0 px-3 py-1.5 text-xs"
              >
                <Gift className="h-3.5 w-3.5 text-amber-500" />
                Lì xì MLC
              </button>
            )}
          </header>

          {/* Message Stream */}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {nextCursor && (
              <div className="text-center">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlder()}
                  className="btn-secondary px-3 py-1 text-xs"
                >
                  {loadingOlder ? 'Đang tải...' : 'Xem tin nhắn cũ hơn'}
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
                  Hãy đặt câu hỏi, dán công thức <code>$x^2 + 1 = 0$</code> hoặc chia sẻ một mô phỏng 2D/3D!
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
                    className={`group flex items-start gap-2.5 ${isOwn ? 'flex-row-reverse' : ''}`}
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
                      className={`flex max-w-[82%] flex-col sm:max-w-[72%] ${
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
                        <span className="text-[10px] text-ink-muted">
                          {formatDateTime(msg.created_at)}
                        </span>
                      </div>

                      <div
                        style={bubbleStyle}
                        className={`rounded-2xl border px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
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
                            to={msg.share_card.url}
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

                      {/* Reactions + Hover Actions */}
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
                              onClick={() => setGiftTarget({ id: msg.sender_id, name: senderName })}
                              className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-amber-600"
                              title="Gửi lì xì MLC"
                            >
                              <Gift className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {(isOwn || isMod) && (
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
                              onClick={() => void handleReportMsg(msg.id)}
                              className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-amber-600"
                              title="Báo cáo tin nhắn"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {!isOwn && isMod && (
                            <button
                              type="button"
                              onClick={() => void handleMuteSender(msg.sender_id, senderName)}
                              className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-status-danger"
                              title="Tắt tiếng người dùng"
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
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="flex shrink-0 items-center gap-2 border-t border-line bg-surface px-3 py-2.5 sm:px-4"
          >
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line text-ink-secondary transition-colors hover:bg-surface-muted hover:text-accent-600"
              title="Chia sẻ Đề thi, Mô phỏng 2D/3D hoặc Bài học"
              aria-label="Chia sẻ thẻ học tập"
            >
              <Share2 className="h-4 w-4" />
            </button>

            <input
              type="text"
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              placeholder="Nhắn tin hoặc gõ công thức LaTeX ($\\int_0^1 x^2 dx$)..."
              className="input min-h-[40px] flex-1 text-sm"
            />

            <button
              type="submit"
              disabled={sending || (!draft.trim() && !pendingCard)}
              className="btn-accent min-h-[40px] shrink-0 px-4 text-xs font-semibold"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Gửi</span>
            </button>
          </form>
        </section>
      </div>

      <ChatShareCardModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        onAttach={(card) => setPendingCard(card)}
      />

      {giftTarget && (
        <ChatGiftMlcModal
          open={Boolean(giftTarget)}
          recipientId={giftTarget.id}
          recipientName={giftTarget.name}
          channelId={activeChannelId}
          onClose={() => setGiftTarget(null)}
          onSent={(amt, note) => {
            if (activeChannelId) {
              void sendChatMessage(activeChannelId, {
                content: `Đã gửi lì xì ${amt.toLocaleString('vi-VN')} MLC cho ${giftTarget.name}!`,
                lucky_mlc: { amount: amt, recipient_id: giftTarget.id, note },
              }).then((m) =>
                setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))
              ).catch(() => {});
            }
          }}
        />
      )}
    </Layout>
  );
}
