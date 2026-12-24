import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, Send, X } from 'lucide-react';
import { submitFeedback } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { FEEDBACK_CATEGORY_LABELS, type FeedbackCategory } from '@/types';

const CATEGORIES: FeedbackCategory[] = ['bug', 'feature', 'ui', 'content', 'other'];
const OPEN_FEEDBACK_EVENT = 'metalearn:open-feedback';

export function openFeedbackModal(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_FEEDBACK_EVENT));
  }
}

/**
 * Portal-rendered Feedback modal triggered from FloatingQuickHub or Footer/Settings.
 * Renders zero fixed overlapping FABs so page action buttons are never obscured.
 */
export function FeedbackWidget() {
  const location = useLocation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>('ui');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const onOpen = () => {
      if (!location.pathname.startsWith('/exam/')) {
        setOpen(true);
      }
    };
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open || location.pathname.startsWith('/exam/') || typeof document === 'undefined') {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = message.trim();
    if (cleaned.length < 5) {
      toast.error('Vui lòng nhập nội dung góp ý từ 5 ký tự trở lên.');
      return;
    }
    setSending(true);
    try {
      await submitFeedback({
        category,
        page_url: `${location.pathname}${location.search}`,
        message: cleaned,
      });
      setSent(true);
      setMessage('');
      toast.success('Cảm ơn bạn đã gửi góp ý cho Đội ngũ DNT!');
      window.setTimeout(() => {
        setSent(false);
        setOpen(false);
      }, 1400);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa thể gửi góp ý lúc này. Vui lòng thử lại.');
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-end justify-center bg-zinc-950/55 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      data-no-print="true"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Gửi góp ý cho Đội ngũ DNT"
    >
      <div
        className="animate-sheet-up w-full rounded-t-2xl border border-line bg-surface p-5 pb-safe text-ink shadow-2xl sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-ink">Góp ý & Báo lỗi</h3>
            <p className="text-xs text-ink-muted">Gửi trực tiếp tới Đội ngũ DNT</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng hộp góp ý"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sent ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <CheckCircle2 className="h-9 w-9 text-status-success" />
            <p className="text-sm font-semibold text-ink">Đã tiếp nhận góp ý!</p>
            <p className="text-xs text-ink-muted">Đội ngũ DNT sẽ xem xét và cải thiện sớm nhất.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="label" htmlFor="feedback-category">
                Chủ đề
              </label>
              <select
                id="feedback-category"
                className="input text-xs"
                value={category}
                onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {FEEDBACK_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="feedback-message">
                Nội dung
              </label>
              <textarea
                id="feedback-message"
                rows={4}
                className="input resize-none text-xs"
                placeholder="Mô tả lỗi bạn gặp hoặc tính năng bạn mong muốn..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
                minLength={5}
                maxLength={1200}
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="truncate font-mono text-[11px] text-ink-muted" title={location.pathname}>
                Trang: {location.pathname}
              </span>
              <button type="submit" disabled={sending} className="btn-accent min-h-[38px] px-4 py-1.5 text-xs">
                <Send className="h-3.5 w-3.5" />
                {sending ? 'Đang gửi...' : 'Gửi góp ý'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
