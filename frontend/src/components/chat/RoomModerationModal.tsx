import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  Clock,
  Crown,
  History,
  Loader2,
  Lock,
  Settings,
  Shield,
  ShieldBan,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { PaginationBar } from '@/components/PaginationBar';
import { AvatarRenderer } from '@/effects/AvatarRenderer';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  banChatRoomMember,
  disbandChatRoom,
  getChatRoomAuditLogs,
  getChatRoomMembers,
  kickChatRoomMember,
  restrictChatRoomMember,
  sendCommunityInvite,
  updateChatRoomRole,
  updateChatRoomSettings,
} from '@/lib/api';
import {
  canModerateTarget,
  matchesExactDisbandName,
  normalizeJoinMode,
} from '@/lib/communityHelpers';
import { formatDateTime } from '@/lib/format';
import type {
  CanonicalJoinMode,
  ChatChannel,
  ChatRoomMember,
  RestrictDurationPreset,
  RoomAuditLogEntry,
  RoomBanEntry,
  RoomRole,
  SlowModeSec,
} from '@/types';

type ModTab = 'settings' | 'members' | 'audit' | 'disband';

const ROLE_LABELS: Record<RoomRole, { label: string; cls: string }> = {
  OWNER: {
    label: 'Chủ phòng',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  MODERATOR: {
    label: 'Phó quản trị',
    cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
  MEMBER: {
    label: 'Thành viên',
    cls: 'bg-surface-muted text-ink-secondary border-line',
  },
};

const SLOW_MODE_OPTIONS: Array<{ sec: SlowModeSec; label: string }> = [
  { sec: 0, label: 'Tắt' },
  { sec: 5, label: '5 giây' },
  { sec: 15, label: '15 giây' },
  { sec: 60, label: '60 giây' },
];

export function RoomModerationModal({
  open,
  channel,
  onClose,
  onChannelUpdated,
  onChannelDisbanded,
}: {
  open: boolean;
  channel: ChatChannel | null;
  onClose: () => void;
  onChannelUpdated: (patch: Partial<ChatChannel>) => void;
  onChannelDisbanded: (channelId: string) => void;
}) {
  const { user } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState<ModTab>('settings');

  // Settings form
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [joinMode, setJoinMode] = useState<CanonicalJoinMode>('OPEN');
  const [isLocked, setIsLocked] = useState(false);
  const [slowModeSec, setSlowModeSec] = useState<SlowModeSec>(0);
  const [savingSettings, setSavingSettings] = useState(false);

  // Two-way invite form
  const [inviteIdentifier, setInviteIdentifier] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [inviting, setInviting] = useState(false);

  // Members state
  const [members, setMembers] = useState<ChatRoomMember[]>([]);
  const [bannedUsers, setBannedUsers] = useState<RoomBanEntry[]>([]);
  const [myRole, setMyRole] = useState<RoomRole | 'ADMIN'>('MEMBER');
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  // Inline member action panels (accessible modals, no native browser prompts)
  const [restrictTarget, setRestrictTarget] = useState<ChatRoomMember | null>(null);
  const [restrictDuration, setRestrictDuration] = useState<RestrictDurationPreset>('1h');
  const [restrictMute, setRestrictMute] = useState(true);
  const [restrictImages, setRestrictImages] = useState(false);
  const [restrictLinks, setRestrictLinks] = useState(false);
  const [restrictExams, setRestrictExams] = useState(false);
  const [restrictReason, setRestrictReason] = useState('');

  const [banTarget, setBanTarget] = useState<ChatRoomMember | null>(null);
  const [banReason, setBanReason] = useState('Vi phạm quy tắc phòng học');
  const [transferTarget, setTransferTarget] = useState<ChatRoomMember | null>(null);

  // Audit log state
  const [auditLogs, setAuditLogs] = useState<RoomAuditLogEntry[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Disband state
  const [disbandInput, setDisbandInput] = useState('');
  const [disbanding, setDisbanding] = useState(false);

  const isGlobalAdmin = user?.role === 'ADMIN';
  const isOwner = Boolean(
    channel && user && (channel.owner_id === user.id || myRole === 'OWNER')
  );
  const canDisband = isOwner || isGlobalAdmin;
  const effectiveActorRole: RoomRole | 'ADMIN' = isGlobalAdmin
    ? 'ADMIN'
    : isOwner
    ? 'OWNER'
    : myRole;

  useEffect(() => {
    if (!open || !channel) return;
    setName(channel.name || '');
    setDescription(channel.description || '');
    setIsPublic(Boolean(channel.is_public));
    setJoinMode(normalizeJoinMode(channel.join_mode));
    setIsLocked(Boolean(channel.is_locked));
    const sm = channel.slow_mode_sec;
    setSlowModeSec(sm === 5 || sm === 15 || sm === 60 ? sm : 0);
    setDisbandInput('');
    setRestrictTarget(null);
    setBanTarget(null);
    setTransferTarget(null);
    if (channel.owner_id === user?.id) {
      setMyRole('OWNER');
    } else if (user?.id && channel.moderator_ids?.includes(user.id)) {
      setMyRole('MODERATOR');
    } else if (isGlobalAdmin) {
      setMyRole('ADMIN');
    }
  }, [open, channel, user?.id, isGlobalAdmin]);

  const loadMembers = useCallback(async () => {
    if (!channel) return;
    setLoadingMembers(true);
    try {
      const res = await getChatRoomMembers(channel.id);
      setMembers(Array.isArray(res.members) ? res.members : []);
      setBannedUsers(Array.isArray(res.banned_users) ? res.banned_users : []);
      if (res.my_role === 'OWNER' || res.my_role === 'MODERATOR' || res.my_role === 'MEMBER' || res.my_role === 'ADMIN') {
        setMyRole(res.my_role);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được danh sách thành viên.');
    } finally {
      setLoadingMembers(false);
    }
  }, [channel, toast]);

  const loadAuditLogs = useCallback(
    async (pageNum: number) => {
      if (!channel) return;
      setLoadingAudit(true);
      try {
        const res = await getChatRoomAuditLogs(channel.id, { page: pageNum, limit: 15 });
        setAuditLogs(res.items);
        setAuditTotal(res.total);
        setAuditTotalPages(res.totalPages);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không tải được nhật ký kiểm duyệt.');
      } finally {
        setLoadingAudit(false);
      }
    },
    [channel, toast]
  );

  useEffect(() => {
    if (!open || !channel) return;
    if (tab === 'members') {
      void loadMembers();
    } else if (tab === 'audit') {
      void loadAuditLogs(auditPage);
    }
  }, [open, channel, tab, auditPage, loadMembers, loadAuditLogs]);

  if (!open || !channel || typeof document === 'undefined') return null;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateChatRoomSettings(channel.id, {
        name: name.trim() || channel.name,
        description: description.trim(),
        is_public: isPublic,
        join_mode: joinMode,
        is_locked: isLocked,
        slow_mode_sec: slowModeSec,
      });
      onChannelUpdated({
        name: name.trim() || channel.name,
        description: description.trim(),
        is_public: isPublic,
        join_mode: joinMode,
        is_locked: isLocked,
        slow_mode_sec: slowModeSec,
      });
      toast.success('Đã cập nhật cài đặt phòng!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không lưu được cài đặt phòng.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const idf = inviteIdentifier.trim();
    if (!idf) return;
    setInviting(true);
    try {
      await sendCommunityInvite({
        target_kind: 'CHAT_ROOM',
        target_id: channel.id,
        identifier: idf,
        message: inviteNote.trim() || undefined,
      });
      toast.success('Đã gửi lời mời — đang chờ người được mời xác nhận.');
      setInviteIdentifier('');
      setInviteNote('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không gửi được lời mời.');
    } finally {
      setInviting(false);
    }
  };

  const handleToggleModerator = async (member: ChatRoomMember) => {
    const nextRole = member.role === 'MODERATOR' ? 'MEMBER' : 'MODERATOR';
    setBusyMemberId(member.user_id);
    try {
      await updateChatRoomRole(channel.id, {
        user_id: member.user_id,
        role: nextRole,
      });
      toast.success(
        nextRole === 'MODERATOR'
          ? `Đã bổ nhiệm ${member.full_name} làm Phó quản trị.`
          : `Đã gỡ quyền Phó quản trị của ${member.full_name}.`
      );
      await loadMembers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được vai trò.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleConfirmTransferOwner = async () => {
    if (!transferTarget) return;
    setBusyMemberId(transferTarget.user_id);
    try {
      await updateChatRoomRole(channel.id, {
        user_id: transferTarget.user_id,
        action: 'TRANSFER_OWNERSHIP',
      });
      toast.success(`Đã chuyển quyền Chủ phòng cho ${transferTarget.full_name}.`);
      onChannelUpdated({ owner_id: transferTarget.user_id });
      setTransferTarget(null);
      await loadMembers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể chuyển quyền Chủ phòng.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const hasAnyRestrictFlag =
    restrictDuration === 'clear' ||
    restrictMute ||
    restrictImages ||
    restrictLinks ||
    restrictExams;

  const handleApplyRestrict = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restrictTarget || !hasAnyRestrictFlag) return;
    setBusyMemberId(restrictTarget.user_id);
    try {
      await restrictChatRoomMember(channel.id, {
        user_id: restrictTarget.user_id,
        duration: restrictDuration,
        mute_chat: restrictDuration === 'clear' ? false : restrictMute,
        ban_images: restrictDuration === 'clear' ? false : restrictImages,
        ban_links: restrictDuration === 'clear' ? false : restrictLinks,
        ban_exam_share: restrictDuration === 'clear' ? false : restrictExams,
        reason: restrictReason.trim() || undefined,
      });
      toast.success(
        restrictDuration === 'clear'
          ? `Đã gỡ hạn chế cho ${restrictTarget.full_name}.`
          : `Đã cập nhật hạn chế cho ${restrictTarget.full_name}.`
      );
      setRestrictTarget(null);
      setRestrictReason('');
      await loadMembers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể hạn chế thành viên này.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleKick = async (member: ChatRoomMember) => {
    setBusyMemberId(member.user_id);
    try {
      await kickChatRoomMember(channel.id, {
        user_id: member.user_id,
        reason: 'Được mời rời khỏi phòng bởi quản trị phòng',
      });
      toast.info(`Đã mời ${member.full_name} ra khỏi phòng.`);
      await loadMembers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể mời thành viên rời phòng.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleConfirmBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banTarget) return;
    setBusyMemberId(banTarget.user_id);
    try {
      await banChatRoomMember(channel.id, {
        user_id: banTarget.user_id,
        reason: banReason.trim() || 'Vi phạm quy tắc phòng học',
        unban: false,
      });
      toast.success(`Đã chặn vĩnh viễn ${banTarget.full_name} khỏi phòng.`);
      setBanTarget(null);
      await loadMembers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể chặn thành viên.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleUnban = async (entry: RoomBanEntry) => {
    setBusyMemberId(entry.user_id);
    try {
      await banChatRoomMember(channel.id, {
        user_id: entry.user_id,
        reason: 'Gỡ chặn bởi quản trị phòng',
        unban: true,
      });
      toast.success(
        `Đã gỡ chặn ${entry.full_name || entry.user_name || entry.username || entry.user_id}.`
      );
      await loadMembers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gỡ chặn tài khoản.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleDisband = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchesExactDisbandName(disbandInput, channel.name)) return;
    setDisbanding(true);
    try {
      await disbandChatRoom(channel.id, disbandInput.trim());
      toast.success(`Đã giải tán phòng "${channel.name}".`);
      onChannelDisbanded(channel.id);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể giải tán phòng.');
    } finally {
      setDisbanding(false);
    }
  };

  const canConfirmDisband = matchesExactDisbandName(disbandInput, channel.name);

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Quản lý phòng ${channel.name}`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden text-xs shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 truncate text-base font-bold text-ink">
              <Shield className="h-4 w-4 shrink-0 text-accent-600" />
              Quản lý phòng: {channel.name}
            </h2>
            <p className="text-[11px] text-ink-muted">
              Vai trò của bạn:{' '}
              <strong>
                {isGlobalAdmin
                  ? 'Quản trị hệ thống'
                  : isOwner
                  ? 'Chủ phòng'
                  : 'Phó quản trị'}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng quản lý phòng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex flex-wrap gap-1 border-b border-line bg-surface-muted/40 px-4 py-2">
          {(
            [
              { id: 'settings', label: 'Cài đặt & Mời', icon: Settings },
              { id: 'members', label: 'Thành viên & Quyền', icon: Users },
              { id: 'audit', label: 'Nhật ký kiểm duyệt', icon: History },
              ...(canDisband
                ? ([{ id: 'disband', label: 'Giải tán phòng', icon: Trash2 }] as const)
                : []),
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  tab === t.id
                    ? t.id === 'disband'
                      ? 'bg-rose-600 text-white'
                      : 'bg-accent-600 text-white'
                    : 'text-ink-secondary hover:bg-surface hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {/* TAB 1: SETTINGS & TWO-WAY INVITE */}
          {tab === 'settings' && (
            <div className="space-y-6">
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label">Tên phòng</label>
                    <input
                      className="input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Chế độ tham gia</label>
                    <select
                      className="input"
                      value={joinMode}
                      onChange={(e) => setJoinMode(e.target.value as CanonicalJoinMode)}
                    >
                      <option value="OPEN">Mở tự do</option>
                      <option value="APPROVAL">Cần duyệt</option>
                      <option value="INVITE_ONLY">Chỉ theo lời mời</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="label">Mô tả phòng</label>
                  <textarea
                    className="input min-h-[60px]"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/40 p-3">
                    <div>
                      <p className="flex items-center gap-1.5 font-semibold text-ink">
                        <Lock className="h-3.5 w-3.5 text-amber-600" />
                        Khóa phòng (Chỉ đọc)
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Chỉ Chủ phòng & Phó quản trị được gửi tin nhắn mới.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={isLocked}
                      onChange={(e) => setIsLocked(e.target.checked)}
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/40 p-3">
                    <div>
                      <p className="font-semibold text-ink">Hiển thị công khai</p>
                      <p className="text-[11px] text-ink-muted">
                        Cho phép mọi người tìm thấy trong mục Khám phá.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                    />
                  </label>
                </div>

                <div>
                  <label className="label flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-accent-600" />
                    Chế độ chậm (Slow Mode)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {SLOW_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.sec}
                        type="button"
                        onClick={() => setSlowModeSec(opt.sec)}
                        className={`rounded-lg border px-3 py-1.5 font-semibold ${
                          slowModeSec === opt.sec
                            ? 'border-accent-600 bg-accent-600 text-white'
                            : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button type="submit" disabled={savingSettings} className="btn-accent text-xs">
                    {savingSettings ? 'Đang lưu...' : 'Lưu cài đặt phòng'}
                  </button>
                </div>
              </form>

              {/* Two-Way Invite Box */}
              <form
                onSubmit={handleSendInvite}
                className="space-y-3 rounded-xl border border-line bg-surface-muted/35 p-4"
              >
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  <UserPlus className="h-4 w-4 text-emerald-600" />
                  Mời thành viên mới (Xác nhận 2 chiều)
                </h3>
                <p className="text-[11px] text-ink-muted">
                  Người được mời sẽ nhận lời mời trong mục <strong>Lời mời & Yêu cầu</strong> và tự bấm Chấp nhận để vào phòng.
                </p>
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input
                    className="input"
                    placeholder="Username, email hoặc ID người dùng..."
                    value={inviteIdentifier}
                    onChange={(e) => setInviteIdentifier(e.target.value)}
                    required
                  />
                  <input
                    className="input"
                    placeholder="Lời nhắn kèm theo (tùy chọn)..."
                    value={inviteNote}
                    onChange={(e) => setInviteNote(e.target.value)}
                  />
                  <button type="submit" disabled={inviting} className="btn-primary text-xs">
                    {inviting ? 'Đang gửi...' : 'Gửi lời mời'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 2: MEMBERS & RBAC */}
          {tab === 'members' && (
            <div className="space-y-4">
              {loadingMembers ? (
                <div className="flex items-center justify-center py-10 text-ink-muted">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang tải danh sách thành viên...
                </div>
              ) : (
                <>
                  {/* Inline Restrict Form */}
                  {restrictTarget && (
                    <form
                      onSubmit={handleApplyRestrict}
                      className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-bold text-ink">
                          Hạn chế / Tắt chat: {restrictTarget.full_name} (@{restrictTarget.username})
                        </p>
                        <button
                          type="button"
                          onClick={() => setRestrictTarget(null)}
                          className="text-ink-muted hover:text-ink"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            ['10m', '10 phút'],
                            ['1h', '1 giờ'],
                            ['24h', '24 giờ'],
                            ['permanent', 'Vĩnh viễn'],
                            ['clear', 'Gỡ hạn chế'],
                          ] as Array<[RestrictDurationPreset, string]>
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setRestrictDuration(id)}
                            className={`rounded-lg border px-2.5 py-1 font-semibold ${
                              restrictDuration === id
                                ? 'border-amber-600 bg-amber-600 text-white'
                                : 'border-line bg-surface text-ink-secondary'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {restrictDuration !== 'clear' && (
                        <div className="flex flex-wrap gap-3 text-ink-secondary">
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={restrictMute}
                              onChange={(e) => setRestrictMute(e.target.checked)}
                            />
                            Tắt chat
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={restrictImages}
                              onChange={(e) => setRestrictImages(e.target.checked)}
                            />
                            Cấm gửi ảnh
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={restrictLinks}
                              onChange={(e) => setRestrictLinks(e.target.checked)}
                            />
                            Cấm gửi link
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={restrictExams}
                              onChange={(e) => setRestrictExams(e.target.checked)}
                            />
                            Cấm chia sẻ đề
                          </label>
                        </div>
                      )}
                      {!hasAnyRestrictFlag && (
                        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          Vui lòng chọn ít nhất 1 quyền hạn chế trước khi áp dụng.
                        </p>
                      )}
                      <div className="flex gap-2">
                        <input
                          className="input flex-1"
                          placeholder="Lý do hạn chế..."
                          value={restrictReason}
                          onChange={(e) => setRestrictReason(e.target.value)}
                        />
                        <button
                          type="submit"
                          disabled={busyMemberId === restrictTarget.user_id || !hasAnyRestrictFlag}
                          className="btn-accent text-xs disabled:opacity-50"
                        >
                          Áp dụng
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Ban Confirm Form */}
                  {banTarget && (
                    <form
                      onSubmit={handleConfirmBan}
                      className="space-y-3 rounded-xl border border-rose-500/40 bg-rose-500/5 p-4"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-bold text-rose-700 dark:text-rose-300">
                          Chặn vĩnh viễn {banTarget.full_name} khỏi phòng
                        </p>
                        <button
                          type="button"
                          onClick={() => setBanTarget(null)}
                          className="text-ink-muted hover:text-ink"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <input
                          className="input flex-1"
                          placeholder="Nhập lý do chặn vĩnh viễn *"
                          value={banReason}
                          onChange={(e) => setBanReason(e.target.value)}
                          required
                        />
                        <button
                          type="submit"
                          disabled={busyMemberId === banTarget.user_id}
                          className="rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
                        >
                          Xác nhận chặn
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Ownership Transfer Confirm */}
                  {transferTarget && (
                    <div className="space-y-2.5 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4">
                      <p className="font-bold text-ink">
                        Xác nhận chuyển quyền Chủ phòng cho {transferTarget.full_name} (@{transferTarget.username})?
                      </p>
                      <p className="text-[11px] text-ink-secondary">
                        Sau khi chuyển, bạn sẽ trở thành Phó quản trị và {transferTarget.full_name} sẽ có toàn quyền Chủ phòng (bao gồm giải tán phòng).
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setTransferTarget(null)}
                          className="btn-secondary text-xs"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          disabled={busyMemberId === transferTarget.user_id}
                          onClick={() => void handleConfirmTransferOwner()}
                          className="btn-accent text-xs"
                        >
                          <Crown className="h-3.5 w-3.5" /> Xác nhận chuyển quyền
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Active Members List */}
                  <div className="space-y-2">
                    <p className="font-semibold text-ink">
                      Thành viên hiện tại ({members.length})
                    </p>
                    {members.length === 0 ? (
                      <p className="text-ink-muted">Chưa có danh sách thành viên chi tiết.</p>
                    ) : (
                      members.map((m) => {
                        const roleMeta = ROLE_LABELS[m.role] || ROLE_LABELS.MEMBER;
                        const isSelf = m.user_id === user?.id;
                        const canAct = canModerateTarget(effectiveActorRole, m.role, isSelf);
                        const canPromote = (isOwner || isGlobalAdmin) && !isSelf && m.role !== 'OWNER';
                        const canTransfer = isOwner && !isSelf && m.role !== 'OWNER';
                        const hasRestriction = Boolean(
                          m.restriction &&
                            (m.restriction.mute_chat ||
                              m.restriction.ban_images ||
                              m.restriction.ban_links ||
                              m.restriction.ban_exam_share)
                        );
                        return (
                          <div
                            key={m.user_id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <AvatarRenderer
                                size={32}
                                avatarId={m.avatar ?? undefined}
                                frameId={m.avatar_frame ?? undefined}
                                alt={m.full_name}
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate font-semibold text-ink">
                                    {m.full_name}
                                  </span>
                                  <span className="font-mono text-[10px] text-ink-muted">
                                    @{m.username}
                                  </span>
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${roleMeta.cls}`}
                                  >
                                    {roleMeta.label}
                                  </span>
                                  {hasRestriction && (
                                    <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                                      Đang bị hạn chế
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {canPromote && (
                                <button
                                  type="button"
                                  disabled={busyMemberId === m.user_id}
                                  onClick={() => void handleToggleModerator(m)}
                                  className="btn-secondary min-h-[28px] px-2 py-1 text-[11px]"
                                >
                                  <Shield className="h-3 w-3" />
                                  {m.role === 'MODERATOR' ? 'Gỡ Phó QT' : 'Bổ nhiệm Phó QT'}
                                </button>
                              )}
                              {canTransfer && (
                                <button
                                  type="button"
                                  disabled={busyMemberId === m.user_id}
                                  onClick={() => setTransferTarget(m)}
                                  className="btn-secondary min-h-[28px] px-2 py-1 text-[11px] text-amber-600"
                                >
                                  <ArrowRightLeft className="h-3 w-3" /> Chuyển Chủ phòng
                                </button>
                              )}
                              {canAct && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyMemberId === m.user_id}
                                    onClick={() => {
                                      setBanTarget(null);
                                      setRestrictTarget(m);
                                    }}
                                    className="btn-secondary min-h-[28px] px-2 py-1 text-[11px]"
                                  >
                                    Hạn chế
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyMemberId === m.user_id}
                                    onClick={() => void handleKick(m)}
                                    className="btn-secondary min-h-[28px] px-2 py-1 text-[11px]"
                                    title="Mời ra khỏi phòng"
                                  >
                                    <UserMinus className="h-3 w-3" /> Mời ra
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyMemberId === m.user_id}
                                    onClick={() => {
                                      setRestrictTarget(null);
                                      setBanTarget(m);
                                    }}
                                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                                  >
                                    <ShieldBan className="inline h-3 w-3" /> Chặn
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Banned Users List */}
                  {bannedUsers.length > 0 && (
                    <div className="space-y-2 border-t border-line pt-4">
                      <p className="font-semibold text-rose-600">
                        Danh sách đã chặn ({bannedUsers.length})
                      </p>
                      {bannedUsers.map((b) => (
                        <div
                          key={b.user_id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/5 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-ink">
                              {b.full_name || b.user_name || b.username || b.user_id}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              Lý do: {b.reason || 'Không rõ'}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busyMemberId === b.user_id}
                            onClick={() => void handleUnban(b)}
                            className="btn-secondary min-h-[28px] px-2.5 py-1 text-[11px] text-emerald-600"
                          >
                            <ShieldCheck className="h-3 w-3" /> Gỡ chặn
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: AUDIT LOGS */}
          {tab === 'audit' && (
            <div className="space-y-4">
              {loadingAudit ? (
                <div className="flex items-center justify-center py-10 text-ink-muted">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang tải nhật ký kiểm duyệt...
                </div>
              ) : auditLogs.length === 0 ? (
                <p className="py-8 text-center text-ink-muted">
                  Chưa có hoạt động kiểm duyệt nào được ghi nhận.
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-line bg-surface-muted/40 text-ink-muted">
                          <th className="px-3 py-2 font-medium">Thời gian</th>
                          <th className="px-3 py-2 font-medium">Người thực hiện</th>
                          <th className="px-3 py-2 font-medium">Hành động</th>
                          <th className="px-3 py-2 font-medium">Đối tượng & Lý do</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-ink-muted">
                              {log.created_at
                                ? formatDateTime(log.created_at)
                                : log.created_at_ms
                                ? formatDateTime(new Date(log.created_at_ms).toISOString())
                                : '—'}
                            </td>
                            <td className="px-3 py-2 font-semibold text-ink">
                              {log.actor_name || log.actor_id || 'Hệ thống'}
                            </td>
                            <td className="px-3 py-2">
                              <span className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary">
                                {log.action}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-ink-secondary">
                              {log.target_user_name || log.target_user_id || ''}
                              {log.reason ? ` — ${log.reason}` : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <PaginationBar
                    page={auditPage}
                    totalPages={auditTotalPages}
                    totalItems={auditTotal}
                    limit={15}
                    onPageChange={setAuditPage}
                    itemLabel="bản ghi"
                  />
                </>
              )}
            </div>
          )}

          {/* TAB 4: DISBAND ROOM (OWNER / ADMIN ONLY) */}
          {tab === 'disband' && canDisband && (
            <form
              onSubmit={handleDisband}
              className="space-y-4 rounded-2xl border border-rose-500/40 bg-rose-500/5 p-5"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                    Giải tán nhóm / phòng trò chuyện
                  </h3>
                  <p className="text-ink-secondary">
                    Hành động này sẽ đánh dấu phòng là <strong>đã giải tán</strong>, ẩn khỏi danh sách Khám phá công khai và khóa vĩnh viễn việc gửi tin nhắn mới. Tất cả thành viên sẽ nhận thông báo.
                  </p>
                </div>
              </div>

              <div>
                <label className="label">
                  Nhập chính xác tên phòng{' '}
                  <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono font-bold text-ink">
                    {channel.name}
                  </code>{' '}
                  để mở khóa nút xác nhận:
                </label>
                <input
                  className="input font-semibold"
                  placeholder={channel.name}
                  value={disbandInput}
                  onChange={(e) => setDisbandInput(e.target.value)}
                  autoComplete="off"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!canConfirmDisband || disbanding}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-opacity hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {disbanding ? 'Đang giải tán...' : 'Xác nhận giải tán phòng'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
