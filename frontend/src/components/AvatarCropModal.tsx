import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  Move,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AvatarRenderer } from '@/effects/AvatarRenderer';

export interface AvatarCropModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
  currentAvatarUrl?: string | null;
  currentAvatarId?: string | null;
  activeFrameId?: string | null;
  onRemoveCustomAvatar?: () => void;
}

const OUTPUT_SIZE = 256;
const MAX_OUTPUT_BYTES = 120 * 1024; // Strictly <= 120 KB (backend allows up to 256 KB)
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB raw upload cap
const VIEWPORT_SIZE = 240;

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  return Math.ceil(((dataUrl.length - commaIdx - 1) * 3) / 4);
}

function encodeCrispAvatarDataUrl(sourceCanvas: HTMLCanvasElement): {
  dataUrl: string;
  bytes: number;
} {
  const formats: Array<'image/webp' | 'image/jpeg'> = ['image/webp', 'image/jpeg'];
  const qualities = [0.9, 0.82, 0.74, 0.65, 0.54, 0.44, 0.35];

  for (const mime of formats) {
    for (const q of qualities) {
      const encoded = sourceCanvas.toDataURL(mime, q);
      // Verify browser actually encoded the requested format (Safari fallback check)
      if (!encoded.startsWith(`data:${mime};base64,`)) break;
      const bytes = estimateDataUrlBytes(encoded);
      if (bytes <= MAX_OUTPUT_BYTES) {
        return { dataUrl: encoded, bytes };
      }
    }
  }

  // Final guaranteed compact JPEG fallback
  const fallback = sourceCanvas.toDataURL('image/jpeg', 0.32);
  return { dataUrl: fallback, bytes: estimateDataUrlBytes(fallback) };
}

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  open,
  onClose,
  onSave,
  currentAvatarUrl,
  currentAvatarId,
  activeFrameId,
  onRemoveCustomAvatar,
}) => {
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState<number>(1.05);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [outputKb, setOutputKb] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const panStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  // Compute effective natural dimensions after 90-degree rotation
  const getRotatedDimensions = useCallback(
    (img: HTMLImageElement, deg: number): { w: number; h: number } => {
      const normalized = ((deg % 360) + 360) % 360;
      if (normalized === 90 || normalized === 270) {
        return { w: img.naturalHeight, h: img.naturalWidth };
      }
      return { w: img.naturalWidth, h: img.naturalHeight };
    },
    []
  );

  // Clamp pan offset so the photo always covers the circular viewport cleanly
  const clampOffset = useCallback(
    (
      rawX: number,
      rawY: number,
      img: HTMLImageElement | null,
      targetZoom: number,
      deg: number
    ): { x: number; y: number } => {
      if (!img) return { x: 0, y: 0 };
      const { w, h } = getRotatedDimensions(img, deg);
      if (w <= 0 || h <= 0) return { x: 0, y: 0 };
      const coverScale = VIEWPORT_SIZE / Math.min(w, h);
      const drawW = w * coverScale * targetZoom;
      const drawH = h * coverScale * targetZoom;
      const maxX = Math.max(0, (drawW - VIEWPORT_SIZE) / 2);
      const maxY = Math.max(0, (drawH - VIEWPORT_SIZE) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, rawX)),
        y: Math.max(-maxY, Math.min(maxY, rawY)),
      };
    },
    [getRotatedDimensions]
  );

  // Reset modal state on close
  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      setIsDraggingFile(false);
      setIsPanning(false);
    }
  }, [open]);

  // Keyboard Escape close
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const drawToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      size: number,
      img: HTMLImageElement,
      curZoom: number,
      curRotDeg: number,
      curOffset: { x: number; y: number }
    ) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      canvas.width = size;
      canvas.height = size;
      ctx.clearRect(0, 0, size, size);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Neutral backing for transparent PNGs
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, size, size);

      const { w, h } = getRotatedDimensions(img, curRotDeg);
      const ratio = size / VIEWPORT_SIZE;
      const coverScale = (VIEWPORT_SIZE / Math.min(w, h)) * ratio;
      const scale = coverScale * curZoom;

      ctx.save();
      ctx.translate(size / 2 + curOffset.x * ratio, size / 2 + curOffset.y * ratio);
      ctx.rotate((curRotDeg * Math.PI) / 180);
      ctx.drawImage(
        img,
        (-img.naturalWidth * scale) / 2,
        (-img.naturalHeight * scale) / 2,
        img.naturalWidth * scale,
        img.naturalHeight * scale
      );
      ctx.restore();
    },
    [getRotatedDimensions]
  );

  // Render live interactive canvas + framed 256x256 output preview
  useEffect(() => {
    if (!open || !imageEl) {
      setPreviewDataUrl(null);
      setOutputKb(null);
      return;
    }

    if (previewCanvasRef.current) {
      drawToCanvas(previewCanvasRef.current, VIEWPORT_SIZE, imageEl, zoom, rotationDeg, offset);
    }

    const exportCanvas = document.createElement('canvas');
    drawToCanvas(exportCanvas, OUTPUT_SIZE, imageEl, zoom, rotationDeg, offset);
    const { dataUrl, bytes } = encodeCrispAvatarDataUrl(exportCanvas);
    setPreviewDataUrl(dataUrl);
    setOutputKb(Math.max(1, Math.round(bytes / 1024)));
  }, [open, imageEl, zoom, rotationDeg, offset, drawToCanvas]);

  const handleFile = useCallback((file: File | null | undefined) => {
    if (!file) return;
    setErrorMsg(null);

    const mime = (file.type || '').toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mime)) {
      setErrorMsg('Chỉ hỗ trợ ảnh PNG, JPG, WebP hoặc GIF (không hỗ trợ SVG).');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg('Tệp ảnh quá lớn (tối đa 10 MB). Vui lòng chọn ảnh nhẹ hơn.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setErrorMsg('Không thể đọc dữ liệu ảnh. Vui lòng thử lại.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth < 32 || img.naturalHeight < 32) {
          setErrorMsg('Ảnh quá nhỏ (tối thiểu 32×32 px).');
          return;
        }
        setImageEl(img);
        setZoom(1.05);
        setRotationDeg(0);
        setOffset({ x: 0, y: 0 });
      };
      img.onerror = () => {
        setErrorMsg('Ảnh bị hỏng hoặc định dạng không hợp lệ.');
      };
      img.src = result;
    };
    reader.onerror = () => {
      setErrorMsg('Không thể đọc tệp đã chọn.');
    };
    reader.readAsDataURL(file);
  }, []);

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.max(1, Math.min(3.5, Number(nextZoom.toFixed(2))));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, imageEl, clampedZoom, rotationDeg));
  };

  const handleRotate = () => {
    const nextDeg = (rotationDeg + 90) % 360;
    setRotationDeg(nextDeg);
    setOffset((prev) => clampOffset(prev.x, prev.y, imageEl, zoom, nextDeg));
  };

  const handleResetView = () => {
    setZoom(1.05);
    setRotationDeg(0);
    setOffset({ x: 0, y: 0 });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageEl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panStartRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offset.x,
      origOffsetY: offset.y,
    };
    setIsPanning(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = panStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !imageEl) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setOffset(clampOffset(drag.origOffsetX + dx, drag.origOffsetY + dy, imageEl, zoom, rotationDeg));
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (panStartRef.current?.pointerId === e.pointerId) {
      panStartRef.current = null;
      setIsPanning(false);
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!imageEl) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    handleZoomChange(zoom + delta);
  };

  const handleSave = () => {
    if (!imageEl) return;
    const exportCanvas = document.createElement('canvas');
    drawToCanvas(exportCanvas, OUTPUT_SIZE, imageEl, zoom, rotationDeg, offset);
    const { dataUrl, bytes } = encodeCrispAvatarDataUrl(exportCanvas);
    if (bytes > MAX_OUTPUT_BYTES) {
      setErrorMsg('Không thể nén ảnh xuống dưới 120 KB. Hãy thử ảnh khác.');
      return;
    }
    onSave(dataUrl);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-crop-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl animate-scale-in">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 id="avatar-crop-modal-title" className="text-base font-bold text-ink">
              Tải & Cắt Ảnh Đại Diện Cá Nhân
            </h2>
            <p className="text-xs text-ink-muted">
              Cắt vuông 256×256 sắc nét, tương thích mọi khung đại diện động.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại cắt ảnh"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {errorMsg && (
            <div className="rounded-xl border border-status-danger/30 bg-status-danger/10 px-3.5 py-2.5 text-xs font-medium text-status-danger">
              {errorMsg}
            </div>
          )}

          {!imageEl ? (
            /* Upload Dropzone + Current Avatar Preview */
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  handleFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${
                  isDraggingFile
                    ? 'border-accent-500 bg-accent-50/70 dark:bg-accent-950/30'
                    : 'border-line-strong bg-surface-muted/50 hover:border-accent-500/70 hover:bg-surface-muted'
                }`}
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-600/15 text-accent-600">
                  <ImagePlus className="h-7 w-7" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink">
                    Chọn ảnh từ thiết bị hoặc kéo thả vào đây
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Hỗ trợ PNG, JPG, WebP, GIF · Tự động tối ưu dưới 120 KB
                  </p>
                </div>
                <span className="btn-accent pointer-events-none px-4 py-2 text-xs">
                  <Upload className="h-4 w-4" />
                  Chọn tệp ảnh
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
                <div className="flex items-center gap-3">
                  <AvatarRenderer
                    avatarId={currentAvatarId}
                    frameId={activeFrameId}
                    customAvatarUrl={currentAvatarUrl}
                    size={64}
                  />
                  <div>
                    <p className="text-xs font-semibold text-ink">Ảnh đại diện hiện tại</p>
                    <p className="text-[11px] text-ink-muted">
                      {currentAvatarUrl
                        ? 'Đang sử dụng ảnh cá nhân tải lên'
                        : 'Đang sử dụng ảnh nghệ thuật từ Cửa hàng'}
                    </p>
                  </div>
                </div>
                {currentAvatarUrl && onRemoveCustomAvatar && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveCustomAvatar();
                      onClose();
                    }}
                    className="btn-secondary min-h-[40px] px-3 py-1.5 text-xs text-status-danger hover:border-status-danger/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Gỡ ảnh cá nhân
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Interactive Circular Canvas Cropper + Live Frame Preview */
            <div className="space-y-4">
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:justify-center">
                {/* Interactive Crop Viewport */}
                <div className="flex flex-col items-center gap-2">
                  <div
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    onWheel={onWheel}
                    className={`relative overflow-hidden rounded-2xl border border-line-strong bg-zinc-950 shadow-inner touch-none select-none ${
                      isPanning ? 'cursor-grabbing' : 'cursor-grab'
                    }`}
                    style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
                  >
                    <canvas
                      ref={previewCanvasRef}
                      width={VIEWPORT_SIZE}
                      height={VIEWPORT_SIZE}
                      className="block h-full w-full"
                    />
                    {/* Circular Mask Overlay */}
                    <svg
                      viewBox="0 0 240 240"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                      aria-hidden="true"
                    >
                      <defs>
                        <mask id="ml-avatar-crop-circle-mask">
                          <rect width="240" height="240" fill="white" />
                          <circle cx="120" cy="120" r="108" fill="black" />
                        </mask>
                      </defs>
                      <rect
                        width="240"
                        height="240"
                        fill="rgba(5, 7, 13, 0.56)"
                        mask="url(#ml-avatar-crop-circle-mask)"
                      />
                      <circle
                        cx="120"
                        cy="120"
                        r="108"
                        fill="none"
                        stroke="rgba(255,255,255,0.85)"
                        strokeWidth="2"
                        strokeDasharray="6 4"
                      />
                    </svg>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <Move className="h-3.5 w-3.5" />
                    Kéo để căn chỉnh · Cuộn để phóng to
                  </span>
                </div>

                {/* Live Result With Active Animated Avatar Frame */}
                <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-line bg-surface-muted/50 p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                    Xem trước với khung
                  </span>
                  <AvatarRenderer
                    avatarId={currentAvatarId}
                    frameId={activeFrameId}
                    customAvatarUrl={previewDataUrl}
                    size={112}
                    showFrame={true}
                    alt="Xem trước ảnh đại diện sau khi cắt"
                  />
                  <div className="text-center">
                    <p className="text-xs font-semibold text-ink">256 × 256 px</p>
                    {outputKb !== null && (
                      <p className="text-[11px] text-status-success">
                        Dung lượng ~{outputKb} KB (đạt chuẩn)
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Đổi ảnh khác
                  </button>
                </div>
              </div>

              {/* Zoom & Rotate Controls */}
              <div className="rounded-xl border border-line bg-surface-muted/50 p-3.5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom - 0.15)}
                    aria-label="Thu nhỏ"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>

                  <div className="flex-1">
                    <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-ink-secondary">
                      <span>Độ phóng đại</span>
                      <span className="tabular-nums font-semibold">{Math.round(zoom * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={3.5}
                      step={0.05}
                      value={zoom}
                      onChange={(e) => handleZoomChange(Number(e.target.value))}
                      aria-label="Thanh trượt phóng to ảnh"
                      className="w-full accent-accent-600 cursor-pointer"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom + 0.15)}
                    aria-label="Phóng to"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRotate}
                      className="btn-secondary min-h-[40px] px-3 py-1.5 text-xs"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      Xoay 90°
                    </button>
                    <button
                      type="button"
                      onClick={handleResetView}
                      className="btn-ghost min-h-[40px] px-3 py-1.5 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Đặt lại
                    </button>
                  </div>

                  {currentAvatarUrl && onRemoveCustomAvatar && (
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveCustomAvatar();
                        onClose();
                      }}
                      className="btn-ghost min-h-[40px] px-3 py-1.5 text-xs text-status-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Gỡ ảnh cá nhân
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-muted/40 px-4 py-3 sm:px-5">
          <button type="button" onClick={onClose} className="btn-secondary min-h-[44px] px-4 text-xs">
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!imageEl}
            className="btn-accent min-h-[44px] px-5 text-xs font-semibold"
          >
            <Check className="h-4 w-4" />
            Lưu ảnh đại diện
          </button>
        </div>
      </div>
    </div>
  );
};

export default AvatarCropModal;
