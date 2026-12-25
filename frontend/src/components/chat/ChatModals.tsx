import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Coins,
  Flag,
  Gift,
  Globe,
  Loader2,
  Lock,
  MessageSquarePlus,
  Send,
  Share2,
  ShieldBan,
  Users,
  X,
} from 'lucide-react';
import {
  createChatRoom,
  giftMlcToPeer,
  muteChatUser,
  reportChatMessage,
  restrictChatRoomMember,
} from '@/lib/api';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import type {
  CanonicalJoinMode,
  ChatChannel,
  ChatShareCard,
  RestrictDurationPreset,
} from '@/types';

export function ChatGiftMlcModal({
  open,
  recipientId,
  recipientName,
  channelId,
  onClose,
  onSent,
}: {
  open: boolean;
  recipientId: string;
  recipientName: string;
  channelId?: string;
  onClose: () => void;
  onSent?: (amount: number, note: string) => void;
}) {
  const { wallet, refreshWallet, triggerTaskCelebration } = useEconomy();
  const toast = useToast();
  const [amount, setAmount] = useState(50);
  const [note, setNote] = useState('Chúc bạn học thật tốt!');
  const [sending, setSending] = useState(false);

  if (!open || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAmt = Math.max(10, Math.round(amount || 0));
    if (cleanAmt > wallet.balance) {
      toast.error('Số dư MetaLearn Coin của bạn không đủ.');
      return;
    }
    setSending(true);
    try {
      await giftMlcToPeer({
        recipient_id: recipientId,
        amount: cleanAmt,
        note: note.trim() || undefined,
        channel_id: channelId,
      });
      void refreshWallet();
      triggerTaskCelebration();
      toast.success(`Đã gửi lì xì ${cleanAmt.toLocaleString('vi-VN')} MLC tới ${recipientName}!`);
      onSent?.(cleanAmt, note.trim());
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi lì xì lúc này.');
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gửi lì xì MetaLearn Coin"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="card w-full max-w-md space-y-4 p-5 text-xs shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-ink">Gửi lì xì MLC</h3>
              <p className="text-xs text-ink-muted">Người nhận: {recipientName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">Số dư hiện có:</span>
            <strong className="font-mono text-sm text-amber-600 dark:text-amber-400">
              {wallet.balance.toLocaleString('vi-VN')} MLC
            </strong>
          </div>
        </div>

        <div>
          <label className="label">Số MLC muốn tặng</label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {[20, 50, 100, 200, 500].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(preset)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold ${
                  amount === preset
                    ? 'border-amber-500 bg-amber-500 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                {preset} MLC
              </button>
            ))}
          </div>
          <input
            type="number"
            min={10}
            max={Math.max(10, wallet.balance)}
            className="input font-mono text-sm font-bold"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value) || 0)}
            required
          />
        </div>

        <div>
          <label className="label">Lời nhắn chúc mừng</label>
          <input
            className="input"
            maxLength={140}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Cảm ơn bạn đã giải thích bài toán này!"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Hủy
          </button>
          <button type="submit" disabled={sending} className="btn-accent text-xs">
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Coins className="h-3.5 w-3.5" />
            )}
            {sending ? 'Đang gửi...' : `Tặng ${amount.toLocaleString('vi-VN')} MLC`}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

export function ChatShareCardModal({
  open,
  onClose,
  onAttach,
}: {
  open: boolean;
  onClose: () => void;
  onAttach: (card: ChatShareCard) => void;
}) {
  const [kind, setKind] = useState<'exam' | 'lab' | 'lesson'>('exam');
  const [title, setTitle] = useState('');
  const [codeOrSlug, setCodeOrSlug] = useState('');
  const [subtitle, setSubtitle] = useState('');

  if (!open || typeof document === 'undefined') return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeOrSlug.trim();
    if (!title.trim() || !cleaned) return;
    const url =
      kind === 'exam'
        ? `/exam/${encodeURIComponent(cleaned)}`
        : kind === 'lab'
        ? `/library?lab=${encodeURIComponent(cleaned)}`
        : `/learn/${encodeURIComponent(cleaned)}`;
    onAttach({
      kind,
      id: cleaned,
      title: title.trim(),
      subtitle: subtitle.trim() || undefined,
      url,
    });
    setTitle('');
    setCodeOrSlug('');
    setSubtitle('');
    onClose();
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Chia sẻ thẻ học tập vào trò chuyện"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="card w-full max-w-md space-y-3.5 p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            <Share2 className="h-4 w-4 text-accent-600" />
            Chia sẻ thẻ Đề thi / Mô phỏng / Bài học
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'exam', label: 'Phòng thi' },
              { id: 'lab', label: 'Mô phỏng 2D/3D' },
              { id: 'lesson', label: 'Bài học AI' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setKind(opt.id)}
              className={`rounded-xl border py-2 text-xs font-semibold ${
                kind === opt.id
                  ? 'border-accent-600 bg-accent-600 text-white'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div>
          <label className="label">Tiêu đề hiển thị</label>
          <input
            className="input"
            placeholder={
              kind === 'exam'
                ? 'VD: Đề luyện tập Hàm số 12'
                : kind === 'lab'
                ? 'VD: Mô phỏng Con lắc lò xo'
                : 'VD: Lộ trình Hình học không gian'
            }
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label">
            {kind === 'exam' ? 'Mã phòng thi' : kind === 'lab' ? 'Mã / Từ khóa mô phỏng' : 'ID lộ trình học'}
          </label>
          <input
            className="input font-mono"
            placeholder={kind === 'exam' ? 'VD: TOAN12-HK1' : 'VD: phys_spring_oscillator'}
            value={codeOrSlug}
            onChange={(e) => setCodeOrSlug(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label">Ghi chú ngắn (tùy chọn)</label>
          <input
            className="input"
            placeholder="VD: Cùng làm rồi thảo luận câu 15 nhé!"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Hủy
          </button>
          <button type="submit" className="btn-accent text-xs">
            <Send className="h-3.5 w-3.5" /> Đính kèm thẻ
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

const REPORT_PRESETS = [
  'Nội dung không phù hợp / thiếu văn minh',
  'Spam hoặc quảng cáo lặp lại',
  'Lộ đáp án / gian lận thi cử',
  'Ngôn từ xúc phạm hoặc quấy rối',
];

export function ChatReportModal({
  open,
  messageId,
  senderName,
  onClose,
  onSubmitReport,
}: {
  open: boolean;
  messageId: string | null;
  senderName?: string;
  onClose: () => void;
  onSubmitReport?: (messageId: string, reason: string) => Promise<unknown>;
}) {
  const toast = useToast();
  const [reason, setReason] = useState(REPORT_PRESETS[0]);
  const [submitting, setSubmitting] = useState(false);

  if (!open || !messageId || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = reason.trim();
    if (!cleaned) return;
    setSubmitting(true);
    try {
      if (onSubmitReport) {
        await onSubmitReport(messageId, cleaned);
      } else {
        await reportChatMessage(messageId, cleaned);
      }
      toast.success('Đã gửi báo cáo tới quản trị viên.');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không gửi được báo cáo.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Báo cáo tin nhắn vi phạm"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="card w-full max-w-md space-y-4 p-5 text-xs shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
              <Flag className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-ink">Báo cáo tin nhắn</h3>
              {senderName && (
                <p className="text-xs text-ink-muted">Người gửi: {senderName}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <p className="font-semibold text-ink-secondary">Chọn nhanh lý do</p>
          <div className="flex flex-wrap gap-1.5">
            {REPORT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                  reason === preset
                    ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Chi tiết lý do báo cáo</label>
          <textarea
            className="input min-h-[76px]"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mô tả nội dung vi phạm..."
            required
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Hủy
          </button>
          <button type="submit" disabled={submitting} className="btn-accent text-xs">
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Flag className="h-3.5 w-3.5" />}
            Gửi báo cáo
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

const RESTRICT_DURATIONS: Array<{ id: RestrictDurationPreset; label: string; minutes: number }> = [
  { id: '10m', label: '10 phút', minutes: 10 },
  { id: '1h', label: '1 giờ', minutes: 60 },
  { id: '24h', label: '24 giờ', minutes: 1440 },
  { id: 'permanent', label: 'Vĩnh viễn', minutes: 525600 },
  { id: 'clear', label: 'Gỡ hạn chế', minutes: 0 },
];

export function ChatQuickRestrictModal({
  open,
  channelId,
  useRoomRbac,
  targetUserId,
  targetUserName,
  onClose,
  onApplied,
  onFallbackMute,
}: {
  open: boolean;
  channelId: string;
  useRoomRbac: boolean;
  targetUserId: string | null;
  targetUserName: string;
  onClose: () => void;
  onApplied?: () => void;
  onFallbackMute?: (
    userId: string,
    durationMinutes: number,
    reason: string,
    channelId?: string
  ) => Promise<unknown>;
}) {
  const toast = useToast();
  const [duration, setDuration] = useState<RestrictDurationPreset>('1h');
  const [muteChat, setMuteChat] = useState(true);
  const [banImages, setBanImages] = useState(false);
  const [banLinks, setBanLinks] = useState(false);
  const [banExamShare, setBanExamShare] = useState(false);
  const [reason, setReason] = useState('Vi phạm quy tắc trò chuyện');
  const [submitting, setSubmitting] = useState(false);

  if (!open || !targetUserId || typeof document === 'undefined') return null;

  const hasAnyRestrictionFlag =
    !useRoomRbac || duration === 'clear' || muteChat || banImages || banLinks || banExamShare;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAnyRestrictionFlag) return;
    setSubmitting(true);
    try {
      if (useRoomRbac) {
        await restrictChatRoomMember(channelId, {
          user_id: targetUserId,
          duration,
          mute_chat: duration === 'clear' ? false : muteChat,
          ban_images: duration === 'clear' ? false : banImages,
          ban_links: duration === 'clear' ? false : banLinks,
          ban_exam_share: duration === 'clear' ? false : banExamShare,
          reason: reason.trim() || undefined,
        });
        toast.success(
          duration === 'clear'
            ? `Đã gỡ hạn chế cho ${targetUserName}.`
            : `Đã áp dụng hạn chế cho ${targetUserName}.`
        );
      } else {
        const picked = RESTRICT_DURATIONS.find((d) => d.id === duration) || RESTRICT_DURATIONS[1];
        const mins = Math.max(1, picked.minutes || 30);
        const cleanReason = reason.trim() || 'Vi phạm quy tắc trò chuyện';
        if (onFallbackMute) {
          await onFallbackMute(targetUserId, mins, cleanReason, channelId || undefined);
        } else {
          await muteChatUser(targetUserId, mins, cleanReason, channelId || undefined);
        }
        toast.success(`Đã tắt tiếng ${targetUserName} trong ${picked.label}.`);
      }
      onApplied?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể áp dụng hạn chế lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Hạn chế thành viên"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="card w-full max-w-md space-y-4 p-5 text-xs shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600">
              <ShieldBan className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-ink">Hạn chế / Tắt chat thành viên</h3>
              <p className="text-xs text-ink-muted">Tài khoản: {targetUserName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <label className="label">Thời lượng áp dụng</label>
          <div className="flex flex-wrap gap-1.5">
            {RESTRICT_DURATIONS.filter((d) => useRoomRbac || d.id !== 'clear').map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDuration(opt.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                  duration === opt.id
                    ? 'border-rose-500 bg-rose-600 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {useRoomRbac && duration !== 'clear' && (
          <div className="space-y-2 rounded-xl border border-line bg-surface-muted/40 p-3">
            <p className="font-semibold text-ink">Quyền bị hạn chế</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-ink-secondary">
                <input
                  type="checkbox"
                  checked={muteChat}
                  onChange={(e) => setMuteChat(e.target.checked)}
                />
                Tắt chat hoàn toàn
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-ink-secondary">
                <input
                  type="checkbox"
                  checked={banImages}
                  onChange={(e) => setBanImages(e.target.checked)}
                />
                Cấm gửi ảnh
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-ink-secondary">
                <input
                  type="checkbox"
                  checked={banLinks}
                  onChange={(e) => setBanLinks(e.target.checked)}
                />
                Cấm gửi liên kết
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-ink-secondary">
                <input
                  type="checkbox"
                  checked={banExamShare}
                  onChange={(e) => setBanExamShare(e.target.checked)}
                />
                Cấm chia sẻ đề thi
              </label>
            </div>
            {!hasAnyRestrictionFlag && (
              <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                Vui lòng chọn ít nhất 1 quyền hạn chế.
              </p>
            )}
          </div>
        )}

        <div>
          <label className="label">Lý do (ghi vào nhật ký kiểm duyệt)</label>
          <input
            className="input"
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Nhập lý do..."
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting || !hasAnyRestrictionFlag}
            className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {submitting ? 'Đang áp dụng...' : duration === 'clear' ? 'Gỡ hạn chế' : 'Xác nhận hạn chế'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

const ROOM_SUBJECTS = [
  '',
  'Toán học',
  'Vật lí',
  'Hóa học',
  'Sinh học',
  'Tin học',
  'Ngữ văn',
  'Tiếng Anh',
  'Lịch sử',
  'Địa lí',
];

const ROOM_GRADES = [
  '',
  'Lớp 6',
  'Lớp 7',
  'Lớp 8',
  'Lớp 9',
  'Lớp 10',
  'Lớp 11',
  'Lớp 12',
  'Đại học',
  'Tự học',
];

export function ChatCreateRoomModal({
  open,
  initialKind = 'study_room',
  onClose,
  onCreated,
}: {
  open: boolean;
  initialKind?: 'group' | 'study_room' | 'dm';
  onClose: () => void;
  onCreated: (channel: ChatChannel, invitedCount: number) => void;
}) {
  const toast = useToast();
  const [kind, setKind] = useState<'group' | 'study_room' | 'dm'>(initialKind);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [isPublic, setIsPublic] = useState(initialKind === 'study_room');
  const [joinMode, setJoinMode] = useState<CanonicalJoinMode>('OPEN');
  const [inviteText, setInviteText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Sync kind/privacy defaults cleanly whenever modal opens or initialKind changes
  useEffect(() => {
    if (!open) return;
    setKind(initialKind);
    if (initialKind === 'study_room') {
      setIsPublic(true);
      setJoinMode('OPEN');
    } else if (initialKind === 'group') {
      setIsPublic(false);
      setJoinMode('APPROVAL');
    } else {
      setIsPublic(false);
      setJoinMode('INVITE_ONLY');
    }
  }, [open, initialKind]);

  if (!open || typeof document === 'undefined') return null;

  const handleKindSwitch = (nextKind: 'group' | 'study_room' | 'dm') => {
    setKind(nextKind);
    if (nextKind === 'study_room') {
      setIsPublic(true);
      setJoinMode('OPEN');
    } else if (nextKind === 'group') {
      setIsPublic(false);
      setJoinMode('APPROVAL');
    } else {
      setIsPublic(false);
      setJoinMode('INVITE_ONLY');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const identifiers = inviteText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (kind === 'dm' && identifiers.length === 0) {
      toast.error('Vui lòng nhập username hoặc email của người bạn muốn nhắn tin 1-1.');
      return;
    }
    if (kind !== 'dm' && !name.trim()) {
      toast.error('Vui lòng nhập tên phòng / nhóm học.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createChatRoom({
        kind,
        name: kind === 'dm' ? identifiers[0] : name.trim(),
        description: description.trim() || undefined,
        subject: subject || undefined,
        grade: grade || undefined,
        is_public: kind === 'dm' ? false : isPublic,
        join_mode: kind === 'dm' ? 'INVITE_ONLY' : joinMode,
        invite_identifiers: identifiers.length > 0 ? identifiers : undefined,
      });
      const channel = (res.channel || (res.id ? (res as unknown as ChatChannel) : null)) as ChatChannel | null;
      const invitedCount = Array.isArray(res.invites)
        ? res.invites.length
        : typeof res.invited_count === 'number'
        ? res.invited_count
        : 0;
      const inviteErrors = Array.isArray(res.invite_errors) ? res.invite_errors : [];

      if (channel) {
        onCreated(channel, invitedCount);
      }
      if (kind !== 'dm' && invitedCount > 0) {
        toast.success(
          `Đã tạo phòng "${channel?.name || name}" và gửi ${invitedCount} lời mời (đang chờ người được mời xác nhận).`
        );
      } else {
        toast.success(`Đã tạo ${kind === 'dm' ? 'cuộc trò chuyện 1-1' : `"${channel?.name || name}"`}!`);
      }
      if (inviteErrors.length > 0) {
        const preview = inviteErrors
          .slice(0, 3)
          .map((item) => `${item.identifier}: ${item.error}`)
          .join('; ');
        toast.error(
          `Không thể gửi ${inviteErrors.length} lời mời (${preview}${inviteErrors.length > 3 ? '...' : ''}).`
        );
      }
      setName('');
      setDescription('');
      setInviteText('');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tạo phòng trò chuyện.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tạo phòng học hoặc nhóm trò chuyện mới"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-5 text-xs shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-600/15 text-accent-600">
              <MessageSquarePlus className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-ink">Tạo phòng học / Nhóm trò chuyện</h3>
              <p className="text-xs text-ink-muted">
                Bạn sẽ là Chủ phòng với toàn quyền cài đặt, duyệt thành viên và kiểm duyệt.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Kind selector */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'study_room', label: 'Phòng học công khai', icon: Globe },
              { id: 'group', label: 'Nhóm học tự tạo', icon: Users },
              { id: 'dm', label: 'Nhắn tin 1-1', icon: Lock },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleKindSwitch(item.id)}
                className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center font-semibold transition-colors ${
                  kind === item.id
                    ? 'border-accent-600 bg-accent-600 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="text-[11px]">{item.label}</span>
              </button>
            );
          })}
        </div>

        {kind !== 'dm' && (
          <>
            <div>
              <label className="label">Tên phòng / nhóm *</label>
              <input
                className="input"
                maxLength={80}
                placeholder={
                  kind === 'study_room'
                    ? 'VD: Phòng ôn thi THPT Quốc gia môn Toán 2026'
                    : 'VD: Nhóm giải đề Vật lí 12A1'
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Môn học</label>
                <select
                  className="input"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                >
                  {ROOM_SUBJECTS.map((s) => (
                    <option key={s || 'all'} value={s}>
                      {s || 'Chung / Đa môn'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Khối lớp</label>
                <select
                  className="input"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                >
                  {ROOM_GRADES.map((g) => (
                    <option key={g || 'all'} value={g}>
                      {g || 'Mọi khối lớp'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="label">Mô tả mục tiêu học tập</label>
              <textarea
                className="input min-h-[60px]"
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="VD: Cùng giải đề mỗi tối 20h, hỗ trợ chấm bài và trao đổi công thức..."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Chế độ tham gia</label>
                <select
                  className="input"
                  value={joinMode}
                  onChange={(e) => setJoinMode(e.target.value as CanonicalJoinMode)}
                >
                  <option value="OPEN">Mở tự do (vào ngay)</option>
                  <option value="APPROVAL">Cần Chủ phòng / Phó QT duyệt</option>
                  <option value="INVITE_ONLY">Chỉ theo lời mời</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex cursor-pointer items-center gap-2 text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                  />
                  Hiển thị trong Khám phá công khai
                </label>
              </div>
            </div>
          </>
        )}

        <div>
          <label className="label">
            {kind === 'dm'
              ? 'Username hoặc Email người nhận *'
              : 'Mời thành viên ban đầu (tùy chọn — mỗi người cách nhau dấu phẩy hoặc xuống dòng)'}
          </label>
          <textarea
            className="input min-h-[58px] font-mono text-xs"
            value={inviteText}
            onChange={(e) => setInviteText(e.target.value)}
            placeholder={
              kind === 'dm'
                ? 'VD: nguyenvana hoặc sv@truong.edu.vn'
                : 'VD: minh_anh, tuan_kiet, hs01@truong.edu.vn'
            }
          />
          {kind !== 'dm' && (
            <p className="mt-1 text-[11px] text-ink-muted">
              Hệ thống áp dụng xác nhận 2 chiều: người được mời sẽ nhận thông báo và tự bấm Chấp nhận trước khi vào phòng.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Hủy
          </button>
          <button type="submit" disabled={submitting} className="btn-accent text-xs">
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageSquarePlus className="h-3.5 w-3.5" />}
            {submitting ? 'Đang tạo...' : kind === 'dm' ? 'Mở trò chuyện 1-1' : 'Tạo phòng ngay'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
