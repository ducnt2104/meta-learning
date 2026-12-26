import { useEffect, useRef, useState } from 'react';
import { Check, Gauge, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import {
  GRAPHICS_TIER_SPECS,
  useGraphics,
} from '@/contexts/GraphicsContext';
import { useToast } from '@/contexts/ToastContext';
import type { GraphicsTier } from '@/types';

const TIERS: GraphicsTier[] = [1, 2, 3, 4, 5];

/**
 * 5-Tier Adaptive Graphics selector with real-time FPS live preview stage
 * (`requestAnimationFrame` delta meter, auto-paused when `document.hidden`,
 * clean `cancelAnimationFrame` unmount teardown) and "Đặt làm mặc định" persistence.
 */
export function GraphicsTierPanel() {
  const {
    tier,
    spec,
    isManualDefault,
    probeResult,
    savingDefault,
    setTierPreview,
    saveAsDefaultTier,
    reDetectDeviceTier,
  } = useGraphics();
  const toast = useToast();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [liveFps, setLiveFps] = useState<number>(60);
  const [frameMs, setFrameMs] = useState<number>(16.6);
  const [savedToastTick, setSavedToastTick] = useState(0);

  // Real-time FPS meter & visual preview stage (auto-pauses on document.hidden, zero leak on unmount)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let running = true;
    let lastTs = performance.now();
    let fpsAccum = 0;
    let fpsFrames = 0;
    let lastFpsFlush = lastTs;

    const particleCount =
      tier === 1 ? 0 : tier === 2 ? 0 : tier === 3 ? 16 : tier === 4 ? 36 : 72;
    const particles = Array.from({ length: particleCount }, (_, i) => ({
      x: ((i * 53) % 320) + 10,
      y: ((i * 37) % 108) + 8,
      vx: ((i % 5) - 2) * 0.45 + 0.35,
      vy: (((i * 3) % 5) - 2) * 0.35 + 0.2,
      r: tier >= 5 ? 2.2 + (i % 3) * 0.9 : 1.8 + (i % 2) * 0.6,
      hue: (210 + i * 19) % 360,
    }));

    const drawStaticFrame = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.fillText(
        tier === 1
          ? 'Mức 1 — Tắt toàn bộ hiệu ứng động & kính mờ (Siêu nhẹ)'
          : 'Mức 2 — Chuyển động nút cơ bản 150ms (Tắt hạt nền)',
        14,
        h / 2 + 4
      );
    };

    const tick = (now: number) => {
      if (!running) return;
      if (document.hidden) {
        lastTs = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const dt = Math.max(0.5, now - lastTs);
      lastTs = now;
      fpsAccum += dt;
      fpsFrames += 1;
      if (now - lastFpsFlush >= 400 && fpsFrames > 0) {
        const avgMs = fpsAccum / fpsFrames;
        setFrameMs(Math.round(avgMs * 10) / 10);
        setLiveFps(Math.min(240, Math.max(1, Math.round(1000 / avgMs))));
        fpsAccum = 0;
        fpsFrames = 0;
        lastFpsFlush = now;
      }

      const w = canvas.width;
      const h = canvas.height;
      if (tier <= 2) {
        drawStaticFrame();
      } else {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, tier >= 5 ? '#09061a' : '#0f172a');
        grad.addColorStop(1, tier >= 4 ? '#1e1b4b' : '#172554');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        if (tier >= 4) {
          const glowX = w * 0.5 + Math.sin(now * 0.0014) * (w * 0.28);
          const rad = ctx.createRadialGradient(glowX, h * 0.5, 4, glowX, h * 0.5, tier >= 5 ? 95 : 68);
          rad.addColorStop(0, tier >= 5 ? 'rgba(251, 191, 36, 0.34)' : 'rgba(99, 102, 241, 0.28)');
          rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = rad;
          ctx.fillRect(0, 0, w, h);
        }

        const scale = dt / 16.67;
        for (const p of particles) {
          p.x += p.vx * scale;
          p.y += p.vy * scale;
          if (p.x < 4 || p.x > w - 4) p.vx *= -1;
          if (p.y < 4 || p.y > h - 4) p.vy *= -1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${p.hue}, 88%, 70%, ${tier >= 5 ? 0.9 : 0.65})`;
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (!document.hidden) {
        lastTs = performance.now();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      running = false;
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tier]);

  const handleSaveDefault = async () => {
    await saveAsDefaultTier(tier);
    setSavedToastTick((n) => n + 1);
    toast.success(`Đã đặt ${spec.name} làm mặc định cho thiết bị & tài khoản của bạn.`);
  };

  return (
    <section className="card space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Gauge className="h-4 w-4 text-accent-600" />
            5 mức đồ họa thích ứng
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Tự động cân chỉnh độ mượt từ máy văn phòng siêu nhẹ đến màn hình tần số quét cao 120Hz.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              reDetectDeviceTier();
              toast.info('Đã quét lại cấu hình thiết bị và áp dụng mức đề xuất.');
            }}
            className="btn-secondary text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tự nhận diện lại
          </button>
          <button
            type="button"
            onClick={() => void handleSaveDefault()}
            disabled={savingDefault}
            className="btn-accent text-xs"
          >
            {savingDefault ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            Đặt làm mặc định
          </button>
        </div>
      </div>

      {/* 5-Tier Visual Selector */}
      <div className="grid gap-2.5 sm:grid-cols-5">
        {TIERS.map((t) => {
          const item = GRAPHICS_TIER_SPECS[t];
          const active = tier === t;
          const recommended = probeResult?.recommendedTier === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTierPreview(t)}
              className={`relative flex flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/45'
                  : 'border-line bg-surface hover:bg-surface-muted'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="font-mono text-xs font-bold text-accent-600">Mức {t}</span>
                {recommended && (
                  <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Đề xuất
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs font-semibold text-ink">{item.shortLabel}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-ink-muted line-clamp-2">
                {item.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Live Preview & Real-Time FPS Meter */}
      <div className="grid gap-4 rounded-xl border border-line bg-surface-muted/35 p-4 md:grid-cols-[1.2fr_1fr]">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Xem trước trực tiếp — {spec.name}
            </span>
            <span className="inline-flex items-center gap-2 font-mono text-xs">
              <span
                className={`rounded-md px-2 py-0.5 font-bold ${
                  liveFps >= 55
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : liveFps >= 35
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                }`}
              >
                {liveFps} FPS
              </span>
              <span className="text-[11px] text-ink-muted">{frameMs} ms/khung</span>
            </span>
          </div>
          <canvas
            ref={canvasRef}
            width={360}
            height={116}
            className="h-[116px] w-full rounded-lg border border-line/70"
            aria-label="Khung xem trước hiệu năng đồ họa và đo FPS trực tiếp"
          />
        </div>

        <div className="flex flex-col justify-between space-y-2 text-xs">
          <div className="space-y-1.5">
            <p className="font-semibold text-ink">Chi tiết cấu hình đang chọn</p>
            <p className="text-ink-muted">{spec.description}</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] text-ink-secondary">
                Kính mờ: {spec.enableBlur ? 'Bật' : 'Tắt'}
              </span>
              <span className="rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] text-ink-secondary">
                Chuyển động: {spec.enableTransitions ? 'Bật' : 'Tắt (0ms)'}
              </span>
              <span className="rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] text-ink-secondary">
                Hào quang Top 1–3: {spec.enableTopAura ? 'Bật' : 'Huy hiệu tĩnh'}
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-line/70 bg-surface px-3 py-2 text-[11px] text-ink-muted">
            {probeResult ? (
              <p>
                <strong className="text-ink">Thiết bị:</strong> {probeResult.cores} luồng CPU
                {probeResult.memoryGb ? ` · ${probeResult.memoryGb} GB RAM` : ''}
                {' · '}
                {probeResult.reason}
              </p>
            ) : (
              <p>Đang nhận diện nhanh năng lực thiết bị ở nền...</p>
            )}
            {(isManualDefault || savedToastTick > 0) && (
              <p className="mt-1 font-medium text-emerald-600 dark:text-emerald-400">
                Đã lưu Mức {tier} làm mặc định trên thiết bị này.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
