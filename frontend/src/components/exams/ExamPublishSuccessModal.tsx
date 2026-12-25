import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Sparkles,
  X,
} from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';

interface ExamPublishSuccessModalProps {
  open: boolean;
  examTitle: string;
  shareCode: string;
  questionCount: number;
  dashboardPath: string;
  onClose: () => void;
}

export function ExamPublishSuccessModal({
  open,
  examTitle,
  shareCode,
  questionCount,
  dashboardPath,
  onClose,
}: ExamPublishSuccessModalProps) {
  const toast = useToast();
  const qrWrapRef = useRef<HTMLDivElement | null>(null);

  if (!open || !shareCode) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const examUrl = `${origin}/exam/${encodeURIComponent(shareCode)}`;
  const zaloShareText = `📚 Đề thi: ${examTitle}\n🔑 Mã phòng thi: ${shareCode}\n📝 Số câu: ${questionCount} câu\n👉 Vào thi ngay: ${examUrl}`;

  const copyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      toast.success(`Đã sao chép ${label}!`);
    } catch {
      toast.error('Không thể sao chép tự động trên trình duyệt này.');
    }
  };

  const downloadQrPng = () => {
    const svg = qrWrapRef.current?.querySelector('svg');
    if (!svg) return;
    const svgStr = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 780;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#2563eb';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('METALEARN AI — PHÒNG THI TRỰC TUYẾN', 320, 64);

      ctx.fillStyle = '#18181b';
      ctx.font = 'bold 26px system-ui, sans-serif';
      const safeTitle = examTitle.length > 38 ? `${examTitle.slice(0, 36)}…` : examTitle;
      ctx.fillText(safeTitle, 320, 114);

      ctx.drawImage(img, 140, 148, 360, 360);

      ctx.fillStyle = '#f4f4f5';
      ctx.fillRect(100, 540, 440, 116);
      ctx.fillStyle = '#71717a';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText('MÃ PHÒNG THI', 320, 574);
      ctx.fillStyle = '#18181b';
      ctx.font = 'bold 46px ui-monospace, monospace';
      ctx.fillText(shareCode, 320, 632);

      ctx.fillStyle = '#52525b';
      ctx.font = '500 18px system-ui, sans-serif';
      ctx.fillText('Quét mã QR hoặc nhập mã để vào phòng thi ngay', 320, 718);

      URL.revokeObjectURL(svgUrl);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const pngUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `qr-phong-thi-${shareCode}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
        toast.success('Đã tải ảnh QR phòng thi (.png)!');
      }, 'image/png');
    };
    img.src = svgUrl;
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Xuất bản phòng thi thành công"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-ink">Đã xuất bản & Mở phòng thi!</h2>
              <p className="truncate text-xs text-ink-muted">
                {examTitle} · {questionCount} câu hỏi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Instant QR + Share Code Card */}
        <div className="mt-5 rounded-2xl border border-line bg-surface-muted/40 p-5 text-center">
          <div
            ref={qrWrapRef}
            className="mx-auto inline-flex rounded-xl border border-zinc-200 bg-white p-3.5 shadow-sm"
          >
            <QRCodeSVG value={examUrl} size={172} level="M" includeMargin={false} />
          </div>
          <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Mã phòng thi
          </p>
          <p className="mt-0.5 font-mono text-2xl font-bold tracking-[0.2em] text-accent-600 dark:text-accent-400">
            {shareCode}
          </p>
          <p className="mt-2 truncate rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink-secondary">
            {examUrl}
          </p>
        </div>

        <div className="mt-4 space-y-2">
          <button
            type="button"
            onClick={() => void copyText(zaloShareText, 'thông tin phòng thi gửi Zalo')}
            className="btn-accent w-full text-xs"
          >
            <MessageCircle className="h-4 w-4" />
            Copy tin nhắn mời thi (kèm mã & link)
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void copyText(examUrl, 'đường dẫn phòng thi')}
              className="btn-secondary px-2 py-2 text-xs"
            >
              <Copy className="h-3.5 w-3.5" /> Copy link
            </button>
            <button
              type="button"
              onClick={() => void copyText(shareCode, 'mã phòng thi')}
              className="btn-secondary px-2 py-2 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" /> Copy mã
            </button>
            <button
              type="button"
              onClick={downloadQrPng}
              className="btn-secondary px-2 py-2 text-xs"
            >
              <Download className="h-3.5 w-3.5" /> Tải QR
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <Link to={dashboardPath} onClick={onClose} className="btn-ghost text-center text-xs">
              Về danh sách đề
            </Link>
            <Link
              to={`/exam/${encodeURIComponent(shareCode)}`}
              onClick={onClose}
              className="btn-primary text-center text-xs"
            >
              Mở phòng thi <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
