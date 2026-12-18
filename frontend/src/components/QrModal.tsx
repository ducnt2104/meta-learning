import { useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, Download, ExternalLink, MessageCircle, X } from 'lucide-react';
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
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  if (!open) return null;

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${label}`);
    } catch {
      toast.error('Không thể sao chép tự động');
    }
  };

  const zaloMessage = `📚 Bài kiểm tra: ${title}\n🔑 Mã phòng thi: ${shareCode}\n👉 Tham gia ngay tại: ${url}\n(Hỗ trợ điện thoại & máy tính, tự lưu nháp chống mất bài)`;

  const downloadShareCardPng = () => {
    const svgEl = qrContainerRef.current?.querySelector('svg');
    if (!svgEl) {
      toast.error('Không tìm thấy mã QR để xuất ảnh');
      return;
    }
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgEl);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 880;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Clean white/zinc card background
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(36, 36, 648, 808, 32);
      ctx.fill();

      // Brand header
      ctx.fillStyle = '#1966db';
      ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('METALEARN AI — PHÒNG THI TRỰC TUYẾN', 360, 102);

      // Exam Title (wrapped safely)
      ctx.fillStyle = '#18181b';
      ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
      const safeTitle = title.length > 42 ? `${title.slice(0, 40)}…` : title;
      ctx.fillText(safeTitle, 360, 158);

      // QR Code
      ctx.drawImage(img, 180, 200, 360, 360);

      // Code Box
      ctx.fillStyle = '#f4f4f5';
      ctx.beginPath();
      ctx.roundRect(140, 595, 440, 118, 20);
      ctx.fill();
      ctx.fillStyle = '#71717a';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.fillText('MÃ PHÒNG THI', 360, 632);
      ctx.fillStyle = '#18181b';
      ctx.font = 'bold 50px ui-monospace, Menlo, monospace';
      ctx.fillText(shareCode, 360, 688);

      // URL footer
      ctx.fillStyle = '#52525b';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      const safeUrl = url.length > 52 ? `${url.slice(0, 50)}…` : url;
      ctx.fillText(safeUrl, 360, 772);
      ctx.fillStyle = '#a1a1aa';
      ctx.font = '500 16px system-ui, -apple-system, sans-serif';
      ctx.fillText('Quét mã QR hoặc nhập mã phòng để bắt đầu làm bài', 360, 808);

      URL.revokeObjectURL(svgUrl);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const pngUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `the-thi-${shareCode}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
        toast.success('Đã tải ảnh thẻ chia sẻ PNG (gửi thẳng vào Zalo)!');
      }, 'image/png');
    };
    img.src = svgUrl;
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/55 p-4" onClick={onClose}>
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
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Zalo-ready preview card */}
        <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 text-center dark:border-zinc-800 dark:bg-zinc-950/60">
          <div ref={qrContainerRef} className="mx-auto inline-flex rounded-xl border border-zinc-200 bg-white p-3.5">
            <QRCodeSVG value={url} size={172} level="M" includeMargin={false} />
          </div>
          <p className="mt-3 text-[11px] font-medium uppercase tracking-wider text-zinc-500">Mã phòng thi</p>
          <p className="font-mono text-2xl font-bold tracking-[0.22em] text-zinc-900 dark:text-zinc-100">
            {shareCode}
          </p>
        </div>

        <div className="mt-4 space-y-2">
          <button type="button" onClick={() => copy(zaloMessage, 'tin nhắn Zalo')} className="btn-accent w-full text-xs">
            <MessageCircle className="h-4 w-4" />
            Copy tin nhắn Zalo (kèm mã & link)
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={downloadShareCardPng} className="btn-primary text-xs">
              <Download className="h-3.5 w-3.5" />
              Tải thẻ PNG
            </button>
            <button type="button" onClick={() => copy(url, 'liên kết')} className="btn-secondary text-xs">
              <Copy className="h-3.5 w-3.5" />
              Copy link
            </button>
          </div>

          <div className="flex items-center justify-between pt-1 text-xs">
            <button
              type="button"
              onClick={() => copy(shareCode, 'mã phòng thi')}
              className="text-zinc-500 hover:text-zinc-900 hover:underline dark:text-zinc-400"
            >
              Chỉ copy mã {shareCode}
            </button>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-accent-600 hover:underline dark:text-accent-400"
            >
              Mở phòng thi <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
