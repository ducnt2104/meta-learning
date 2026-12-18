import { QRCodeSVG } from 'qrcode.react';
import { Copy, ExternalLink, X } from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';

interface QrModalProps {
  open: boolean;
  title: string;
  shareCode: string;
  url: string;
  subtitle?: string;
  onClose: () => void;
}

export function QrModal({ open, title, shareCode, url, subtitle, onClose }: QrModalProps) {
  const toast = useToast();
  if (!open) return null;

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${label}`);
    } catch {
      toast.error('Không thể sao chép tự động');
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl animate-scale-in dark:border-zinc-800 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-zinc-900 dark:text-zinc-100">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex justify-center rounded-xl border border-zinc-200 bg-white p-5">
          <QRCodeSVG value={url} size={188} level="M" includeMargin={false} />
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">Mã chia sẻ</p>
              <p className="font-mono text-lg font-semibold tracking-widest text-zinc-900 dark:text-zinc-100">
                {shareCode}
              </p>
            </div>
            <button type="button" onClick={() => copy(shareCode, 'mã chia sẻ')} className="btn-secondary px-2.5 py-1.5 text-xs">
              <Copy className="h-3.5 w-3.5" />
              Sao chép
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => copy(url, 'liên kết')} className="btn-primary flex-1 text-xs">
              <Copy className="h-3.5 w-3.5" />
              Sao chép liên kết
            </button>
            <a href={url} target="_blank" rel="noreferrer" className="btn-secondary px-3 text-xs">
              <ExternalLink className="h-3.5 w-3.5" />
              Mở
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
