import React from 'react';
import { Check, Coins, Eye, EyeOff, Lock, Play, Sparkles, Volume2 } from 'lucide-react';
import { RARITY_META } from '@/catalog';
import { ENGINE_LABELS, STYLE_TAG_LABELS, type Phase2ExpansionItem } from '@/catalog/shopTaxonomy';
import { Shop3DPreview } from '@/effects/Shop3DPreview';
import { useInViewport } from '@/hooks/useInViewport';

export interface Phase2ExpansionCardProps {
  item: Phase2ExpansionItem;
  owned: boolean;
  equipped: boolean;
  isPreviewing: boolean;
  reduceMotion: boolean;
  allowHeavyPreview: boolean;
  onBuy: (item: Phase2ExpansionItem) => void;
  onEquip: (item: Phase2ExpansionItem) => void;
  onPreview: (item: Phase2ExpansionItem) => void;
  onPlayAudio?: (item: Phase2ExpansionItem) => void;
  onHoverStart?: (itemId: string) => void;
  onHoverEnd?: () => void;
}

/**
 * Viewport-gated card for Phase 2 expansion items (478 items across SVG, Canvas2D, WebGL2, 3D GLB & Web Audio).
 * - Offscreen cards stay completely static (`IntersectionObserver`).
 * - At most 1 card renders live WebGL2/3D at a time (on hover or explicit preview).
 */
export const Phase2ExpansionCard: React.FC<Phase2ExpansionCardProps> = ({
  item,
  owned,
  equipped,
  isPreviewing,
  reduceMotion,
  allowHeavyPreview,
  onBuy,
  onEquip,
  onPreview,
  onPlayAudio,
  onHoverStart,
  onHoverEnd,
}) => {
  const { ref, inView } = useInViewport<HTMLElement>();
  const rarityMeta = RARITY_META[item.rarity] ?? RARITY_META.common;
  const [c0, c1, c2] = item.colors;
  const isAudio = item.category === 'sound_packs' || item.category === 'bgm_packs';
  const is3D = item.engine === 'glb3d' || item.engine === 'webgl2';
  const liveAnim = inView && !reduceMotion && (isPreviewing || allowHeavyPreview);

  return (
    <article
      ref={ref}
      onMouseEnter={() => onHoverStart?.(item.id)}
      onMouseLeave={() => onHoverEnd?.()}
      className={`card flex flex-col justify-between p-3.5 transition-all ${
        isPreviewing
          ? 'ring-2 ring-accent-500 shadow-lg'
          : equipped
          ? 'ring-2 ring-status-success/80'
          : 'hover:border-line-strong'
      }`}
      style={{
        borderColor: isPreviewing ? undefined : rarityMeta.borderColor,
        boxShadow:
          item.rarity === 'mythic' || item.rarity === 'legendary'
            ? `0 0 18px -6px ${rarityMeta.glowColor}`
            : undefined,
      }}
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
            style={{ backgroundColor: rarityMeta.bgTint, color: rarityMeta.color }}
          >
            {rarityMeta.label}
          </span>
          <span className="rounded-full border border-line bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
            {STYLE_TAG_LABELS[item.style] ?? item.style}
          </span>
        </div>

        {/* Viewport-gated preview stage */}
        <div className="relative h-24 w-full overflow-hidden rounded-xl border border-black/15">
          {is3D ? (
            <Shop3DPreview
              itemId={item.id}
              name={item.name}
              colors={item.colors}
              rarity={item.rarity}
              modelGlbUrl={item.model_glb}
              active={liveAnim}
              reduceMotion={reduceMotion}
            />
          ) : isAudio ? (
            <div
              className="flex h-full w-full flex-col items-center justify-center gap-2 p-2.5"
              style={{
                background: `radial-gradient(circle at 28% 30%, ${c1}55, transparent 62%), linear-gradient(135deg, ${c0}dd, #0b1120)`,
              }}
            >
              <div className="flex h-8 items-end gap-1" aria-hidden="true">
                {[0.4, 0.85, 0.55, 1, 0.65, 0.9, 0.45].map((h, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 rounded-full transition-all ${liveAnim ? 'animate-pulse' : ''}`}
                    style={{
                      height: `${Math.round(h * 26)}px`,
                      backgroundColor: idx % 2 === 0 ? c1 : c2,
                    }}
                  />
                ))}
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-white">
                <Volume2 className="h-3 w-3 text-cyan-300" />
                {ENGINE_LABELS[item.engine]}
              </span>
            </div>
          ) : item.category === 'chat_bubbles' ? (
            <div
              className="flex h-full w-full items-center justify-center p-3"
              style={{ background: `linear-gradient(135deg, ${c0}22, ${c1}18)` }}
            >
              <div
                className="max-w-[92%] rounded-2xl rounded-bl-sm border-2 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm"
                style={{
                  background: `linear-gradient(135deg, ${c0}, ${c1})`,
                  borderColor: c2,
                }}
              >
                Cùng chinh phục điểm 10!
              </div>
            </div>
          ) : (
            <div
              className="relative flex h-full w-full items-center justify-center overflow-hidden"
              style={{
                background: `linear-gradient(135deg, ${c0} 0%, ${c1} 55%, ${c2} 100%)`,
              }}
            >
              <svg viewBox="0 0 180 88" className="h-full w-full opacity-90" aria-hidden="true">
                <circle cx="38" cy="24" r="22" fill={c2} opacity="0.24" />
                <circle cx="144" cy="66" r="28" fill="#FFFFFF" opacity="0.16" />
                <path
                  d="M12 64 Q58 18 96 48 T168 28"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  opacity="0.7"
                />
                <circle cx="96" cy="48" r="5" fill="#FFFFFF" />
              </svg>
              {liveAnim && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 animate-pulse bg-white/10"
                />
              )}
              <span className="absolute bottom-1.5 right-2 rounded-md bg-black/45 px-1.5 py-0.5 text-[9px] font-semibold text-white backdrop-blur-sm">
                {ENGINE_LABELS[item.engine]}
              </span>
            </div>
          )}

          {!owned && item.price > 0 && (
            <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
              <Lock className="h-3 w-3" />
            </span>
          )}
        </div>

        <div>
          <h3 className="truncate text-sm font-bold text-ink" title={item.name}>
            {item.name}
          </h3>
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-muted">
            {item.description}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-1.5">
        {isAudio && onPlayAudio ? (
          <button
            type="button"
            onClick={() => onPlayAudio(item)}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-muted/70 px-2.5 text-[11px] font-semibold text-ink-secondary hover:bg-surface-muted hover:text-ink"
          >
            <Play className="h-3.5 w-3.5 text-accent-600" />
            <span>Nghe thử</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onPreview(item)}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors ${
              isPreviewing
                ? 'border-accent-500 bg-accent-600/15 text-accent-600'
                : 'border-line bg-surface-muted/70 text-ink-secondary hover:bg-surface-muted hover:text-ink'
            }`}
          >
            {isPreviewing ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>Đang thử</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span>Dùng thử</span>
              </>
            )}
          </button>
        )}

        {equipped ? (
          <span className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-status-success/35 bg-status-success/10 px-2.5 text-xs font-bold text-status-success">
            <Check className="h-3.5 w-3.5" />
            Đang dùng
          </span>
        ) : owned || item.price === 0 ? (
          <button
            type="button"
            onClick={() => onEquip(item)}
            className="btn-secondary min-h-[38px] flex-1 px-2.5 py-1.5 text-xs font-semibold"
          >
            <Sparkles className="h-3.5 w-3.5 text-accent-600" />
            <span>Trang bị</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onBuy(item)}
            className="btn-accent min-h-[38px] flex-1 px-2.5 py-1.5 text-xs font-semibold"
          >
            <Coins className="h-3.5 w-3.5" />
            <span className="tabular-nums">{item.price.toLocaleString('vi-VN')}</span>
          </button>
        )}
      </div>
    </article>
  );
};
