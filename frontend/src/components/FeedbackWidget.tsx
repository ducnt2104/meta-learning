import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, MessageSquarePlus, Send, X } from 'lucide-react';
import { submitFeedback } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { FEEDBACK_CATEGORY_LABELS, type FeedbackCategory } from '@/types';

const CATEGORIES: FeedbackCategory[] = ['bug', 'feature', 'ui', 'content', 'other'];

export function FeedbackWidget() {
  const location = useLocation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>('ui');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  // Keep live exam rooms distraction-free
  if (location.pathname.startsWith('/exam/')) {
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
      }, 1500);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa thể gửi góp ý lúc này. Vui lòng thử lại.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="no-print fixed bottom-36 right-4 z-30 sm:right-6 lg:bottom-20"
      data-no-print="true"
    >
      {open && (
        <div
          className="card mb-2.5 w-80 max-w-[calc(100vw-2rem)] p-4 shadow-xl"
          role="dialog"
          aria-modal="false"
          aria-label="Gửi góp ý cho Đội ngũ DNT"
        >
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Góp ý & Báo lỗi</h3>
              <p className="text-[11px] text-ink-muted">Gửi trực tiếp tới Đội ngũ DNT</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
              aria-label="Đóng hộp góp ý"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {sent ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <CheckCircle2 className="h-8 w-8 text-status-success" />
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
                  rows={3}
                  className="input resize-none text-xs"
                  placeholder="Mô tả lỗi bạn gặp hoặc tính năng bạn mong muốn..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  required
                  minLength={5}
                  maxLength={1200}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[10px] text-ink-muted" title={location.pathname}>
                  Trang: {location.pathname}
                </span>
                <button type="submit" disabled={sending} className="btn-accent min-h-[36px] px-3 py-1.5 text-xs">
                  <Send className="h-3.5 w-3.5" />
                  {sending ? 'Đang gửi...' : 'Gửi góp ý'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-ink shadow-md transition-transform hover:border-accent-500 hover:text-accent-600 active:scale-[0.98]"
        aria-label="Mở hộp góp ý cho Đội ngũ DNT"
        aria-expanded={open}
      >
        <MessageSquarePlus className="h-4 w-4 text-accent-600" />
        <span className="hidden sm:inline">Góp ý</span>
      </button>
    </div>
  );
}
