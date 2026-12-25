import React from 'react';
import { Check, Coins, Eye, EyeOff, Lock, Music2, Pause, Play, Sparkles } from 'lucide-react';
import {
  RARITY_META,
  type AnimatedThemeItem,
  type AnyV3ExtensionItem,
  type BannerItem,
  type BgmPackItem,
  type ChatBubbleItem,
  type StickerPackItem,
  type StudyPetItem,
} from '@/catalog';
import { StudyPetRenderer } from '@/effects/StudyPetRenderer';
import { useInViewport } from '@/hooks/useInViewport';

export interface V3ShopItemCardProps {
  item: AnyV3ExtensionItem;
  owned: boolean;
  equipped: boolean;
  isPreviewing: boolean;
  isPlayingBgm?: boolean;
  reduceMotion?: boolean;
  onBuy: (item: AnyV3ExtensionItem) => void;
  onEquip: (item: AnyV3ExtensionItem) => void;
  onPreview: (item: AnyV3ExtensionItem) => void;
}

const V3VisualStage: React.FC<{
  item: AnyV3ExtensionItem;
  isPlayingBgm?: boolean;
  allowMotion: boolean;
}> = ({ item, isPlayingBgm, allowMotion }) => {
  if (item.category === 'banners') {
    const b = item as BannerItem;
    const [c0, c1, c2] = b.config.colors;
    return (
      <div
        className="relative flex h-24 w-full flex-col justify-between overflow-hidden rounded-xl border border-black/15 p-3"
        style={{
          background: `linear-gradient(125deg, ${c0}, ${c1} 55%, ${c2})`,
          color: b.config.textColor,
        }}
      >
        <div className="flex items-center justify-between text-[10px] font-bold opacity-90">
          <span>Ảnh bìa hồ sơ</span>
          {b.config.animated && (
            <span className="rounded-full bg-black/25 px-1.5 py-0.5 text-[9px] backdrop-blur-sm">
              Chuyển động
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span
            className="h-7 w-7 rounded-full border-2 border-white/70 shadow"
            style={{ backgroundColor: b.config.accent }}
          />
          <div className="space-y-1">
            <span className="block h-2 w-20 rounded-full bg-white/85" />
            <span className="block h-1.5 w-12 rounded-full bg-white/50" />
          </div>
        </div>
      </div>
    );
  }

  if (item.category === 'chat_bubbles') {
    const cb = item as ChatBubbleItem;
    return (
      <div className="flex h-24 w-full items-center justify-center rounded-xl border border-line bg-surface-muted/50 p-3">
        <div
          className="max-w-[90%] rounded-2xl rounded-bl-sm border-2 px-3 py-2 text-xs font-semibold shadow-sm"
          style={{
            background: `linear-gradient(135deg, ${cb.config.bgGradient[0]}, ${cb.config.bgGradient[1]})`,
            borderColor: cb.config.borderColor,
            color: cb.config.textColor,
            boxShadow: cb.config.glowColor ? `0 4px 16px ${cb.config.glowColor}` : undefined,
          }}
        >
          Chúc bạn ôn thi đạt điểm cao nhé! ✨
        </div>
      </div>
    );
  }

  if (item.category === 'stickers') {
    const sp = item as StickerPackItem;
    return (
      <div className="grid h-24 w-full grid-cols-3 gap-1.5 rounded-xl border border-line bg-surface-muted/40 p-2">
        {sp.config.stickers.slice(0, 6).map((st) => (
          <div
            key={st.code}
            className="flex items-center justify-center gap-1 rounded-lg px-1 text-center text-sm font-semibold"
            style={{ backgroundColor: st.bg, color: st.accent }}
            title={st.label}
          >
            <span>{st.glyph}</span>
          </div>
        ))}
      </div>
    );
  }

  if (item.category === 'pets') {
    const pet = item as StudyPetItem;
    return (
      <div className="flex h-24 w-full items-center justify-center rounded-xl border border-line bg-surface-muted/40 p-2">
        <StudyPetRenderer petId={pet.id} xp={600} mood="happy" size={80} reduceMotion={!allowMotion} />
      </div>
    );
  }

  if (item.category === 'bgm_packs') {
    const bgm = item as BgmPackItem;
    return (
      <div
        className="relative flex h-24 w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-line p-3"
        style={{
          background: `radial-gradient(circle at 30% 30%, ${bgm.config.accentColor}33, transparent 70%)`,
        }}
      >
        <div className="flex items-end gap-1 h-7">
          {[0.45, 0.9, 0.65, 1, 0.55, 0.8, 0.5].map((h, i) => (
            <span
              key={i}
              className={`w-1.5 rounded-full transition-all ${isPlayingBgm && allowMotion ? 'animate-pulse' : ''}`}
              style={{
                height: `${Math.round(h * 26)}px`,
                backgroundColor: bgm.config.accentColor,
              }}
            />
          ))}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-secondary">
          <Music2 className="h-3.5 w-3.5" style={{ color: bgm.config.accentColor }} />
          {bgm.config.bpm} BPM · Vòng lặp mượt
        </span>
      </div>
    );
  }

  const at = item as AnimatedThemeItem;
  const [c0, c1, c2] = at.config.palette;
  return (
    <div
      className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-xl border border-black/15 p-3"
      style={{
        background: `radial-gradient(circle at 25% 25%, ${c0}66, transparent 60%), radial-gradient(circle at 80% 75%, ${c1}66, transparent 60%), linear-gradient(135deg, #0b1120, ${c2}33)`,
      }}
    >
      <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
        <Sparkles className="h-3.5 w-3.5 text-amber-300" />
        Hiệu ứng nền 60FPS
      </span>
    </div>
  );
};

export const V3ShopItemCard: React.FC<V3ShopItemCardProps> = ({
  item,
  owned,
  equipped,
  isPreviewing,
  isPlayingBgm = false,
  reduceMotion = false,
  onBuy,
  onEquip,
  onPreview,
}) => {
  const { ref, inView } = useInViewport<HTMLElement>();
  const rarityMeta = RARITY_META[item.rarity];
  const isAudioItem = item.category === 'bgm_packs';
  const allowMotion = inView && !reduceMotion;

  return (
    <article
      ref={ref}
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
            ? `0 0 20px -6px ${rarityMeta.glowColor}`
            : undefined,
      }}
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-1.5">
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
            style={{ backgroundColor: rarityMeta.bgTint, color: rarityMeta.color }}
          >
            {rarityMeta.label}
          </span>
          {item.price === 0 ? (
            <span className="rounded-full bg-status-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-status-success">
              Miễn phí
            </span>
          ) : !owned ? (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-ink-muted">
              <Lock className="h-3 w-3" />
              Chưa mở
            </span>
          ) : null}
        </div>

        <V3VisualStage item={item} isPlayingBgm={isPlayingBgm} allowMotion={allowMotion} />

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
        <button
          type="button"
          onClick={() => onPreview(item)}
          className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors ${
            isPreviewing || isPlayingBgm
              ? 'border-accent-500 bg-accent-600/15 text-accent-600'
              : 'border-line bg-surface-muted/70 text-ink-secondary hover:bg-surface-muted hover:text-ink'
          }`}
        >
          {isAudioItem ? (
            isPlayingBgm ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Dừng</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Nghe thử</span>
              </>
            )
          ) : isPreviewing ? (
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

        {equipped ? (
          <span className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-status-success/35 bg-status-success/10 px-3 text-xs font-bold text-status-success">
            <Check className="h-3.5 w-3.5" />
            Đang dùng
          </span>
        ) : owned ? (
          <button
            type="button"
            onClick={() => onEquip(item)}
            className="btn-secondary min-h-[38px] flex-1 px-3 py-1.5 text-xs font-semibold"
          >
            Trang bị
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onBuy(item)}
            className="btn-accent min-h-[38px] flex-1 px-3 py-1.5 text-xs font-semibold"
          >
            <Coins className="h-3.5 w-3.5" />
            <span>{item.price.toLocaleString('vi-VN')} MLC</span>
          </button>
        )}
      </div>
    </article>
  );
};

export default V3ShopItemCard;
