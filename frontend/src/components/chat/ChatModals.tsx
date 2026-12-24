import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Coins, Gift, Loader2, Send, Share2, X } from 'lucide-react';
import { giftMlcToPeer } from '@/lib/api';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import type { ChatShareCard } from '@/types';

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
        ? `/library?open=${encodeURIComponent(cleaned)}`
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
