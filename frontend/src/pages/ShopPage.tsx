import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Award,
  BookmarkPlus,
  CalendarCheck2,
  Camera,
  Check,
  CheckCircle2,
  CircleDashed,
  Coins,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Gift,
  Heart,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  MessageSquare,
  MousePointerClick,
  Music2,
  PackageOpen,
  Palette,
  PartyPopper,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShoppingBag,
  Shuffle,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  UserCircle2,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  ALL_SHOP_ITEMS,
  ALL_V3_EXTENSION_ITEMS,
  CATALOG_BY_CATEGORY,
  CATEGORY_META,
  RARITY_META,
  SHOP_CATEGORY_LIST,
  V3_CATALOG_BY_CATEGORY,
  V3_CATEGORY_META,
  V3_SHOP_CATEGORY_LIST,
  type AnyV3ExtensionItem,
  type V3ExtensionCategoryId,
} from '@/catalog';
import type {
  AnyShopItem,
  BackgroundItem,
  ClickEffectItem,
  CursorTrailItem,
  EffectIntensity,
  Rarity,
  ShopCategoryId,
  SoundPackItem,
  TaskEffectItem,
  UiEffectItem,
} from '@/catalog/types';
import { AvatarCropModal } from '@/components/AvatarCropModal';
import { Layout } from '@/components/Layout';
import { GlobalAudioPlayer } from '@/components/audio/GlobalAudioPlayer';
import { ShopExtrasPanel } from '@/components/shop/ShopExtrasPanel';
import { StudyPetWidget } from '@/components/shop/StudyPetWidget';
import { V3ShopItemCard } from '@/components/shop/V3ShopItemCard';
import { useAudioOptional } from '@/contexts/AudioContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  MAX_LOADOUT_PRESETS,
  useEconomy,
  useRollingNumber,
} from '@/contexts/EconomyContext';
import {
  THEME_CATALOG,
  THEME_CATEGORY_LABELS,
  useTheme,
  type ThemeCategory,
  type ThemeMeta,
} from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { AnimatedThemeCanvas } from '@/effects/AnimatedThemeCanvas';
import { AvatarRenderer, BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { dispatchTaskEffect } from '@/effects/canvasEngine';
import { previewSoundPack } from '@/effects/soundEngine';
import { normalizeVietnameseQuery } from '@/lib/aiLocalCache';
import { COIN_REWARD_RULES, type CoinRewardReason } from '@/types';

// ============================================================
// Types & Static Metadata
// ============================================================

type ShopSpecialTabId = 'mystery' | 'utilities' | 'giftcode' | 'audio_studio';
type ShopTabId = 'all' | ShopCategoryId | V3ExtensionCategoryId | 'themes' | ShopSpecialTabId;
type OwnershipFilter = 'all' | 'unowned' | 'owned' | 'equipped';
type SortOption = 'default' | 'price_asc' | 'price_desc' | 'rarity_desc' | 'rarity_asc';
type DrawerTab = 'none' | 'missions' | 'presets' | 'ledger' | 'effects';

interface ProfilePreviewState {
  title?: string | null;
  badge?: string | null;
  avatar?: string | null;
  avatar_frame?: string | null;
}

interface ActivePreviewBannerItem {
  kind: 'shop' | 'theme' | 'v3';
  id: string;
  name: string;
  categoryLabel: string;
  category: ShopCategoryId | V3ExtensionCategoryId | 'themes';
  price: number;
  owned: boolean;
  rarity?: Rarity;
}

const V3_CATEGORY_ICON_MAP: Record<
  V3ExtensionCategoryId,
  React.ComponentType<{ className?: string }>
> = {
  pets: Heart,
  bgm_packs: Music2,
  banners: ImageIcon,
  chat_bubbles: MessageSquare,
  stickers: Smile,
  animated_themes: Sparkles,
};

interface MilestoneSpec {
  id: string;
  title: string;
  description: string;
  reward: number;
  target: number;
  current: number;
}

const CATEGORY_ICON_MAP: Record<
  ShopCategoryId,
  React.ComponentType<{ className?: string }>
> = {
  titles: Crown,
  badges: Shield,
  ui_effects: Sparkles,
  sound_packs: Volume2,
  backgrounds: ImageIcon,
  task_effects: PartyPopper,
  cursor_trails: Wand2,
  click_effects: MousePointerClick,
  avatars: UserCircle2,
  avatar_frames: CircleDashed,
};

const RARITY_FILTER_OPTIONS: Array<{ id: 'all' | Rarity; label: string }> = [
  { id: 'all', label: 'Tất cả độ hiếm' },
  { id: 'common', label: 'Thường' },
  { id: 'rare', label: 'Hiếm' },
  { id: 'epic', label: 'Sử Thi' },
  { id: 'legendary', label: 'Huyền Thoại' },
  { id: 'mythic', label: 'Thần Thoại' },
];

const SOUND_STYLE_LABELS: Record<string, string> = {
  mechanical: 'Phím cơ',
  crystal: 'Pha lê',
  water: 'Giọt nước',
  chiptune: '8-Bit Retro',
  scifi: 'Khoa học viễn tưởng',
  windchime: 'Chuông gió',
  piano: 'Piano',
  koto: 'Đàn tranh',
  lofi: 'Lo-Fi êm dịu',
  arcade: 'Arcade',
  firework: 'Pháo hoa',
  percussion: 'Bộ gõ',
  kalimba: 'Kalimba',
  harp: 'Đàn hạc',
  marimba: 'Marimba',
  laser: 'Tia sáng',
  flute: 'Sáo trúc',
  bell: 'Chuông thanh',
  synth: 'Tổng hợp',
  cosmic: 'Vũ trụ',
};

const DAILY_MISSION_REASONS: CoinRewardReason[] = [
  'daily_checkin',
  'complete_module',
  'exam_submit',
  'exam_high_score',
  'practice_combo',
  'mistake_review',
  'pomodoro_complete',
  'create_content',
];

const STREAK_DAYS = [
  { day: 1, mult: '×1.0', bonus: 20 },
  { day: 2, mult: '×1.0', bonus: 20 },
  { day: 3, mult: '×1.2', bonus: 24 },
  { day: 4, mult: '×1.2', bonus: 24 },
  { day: 5, mult: '×1.5', bonus: 30 },
  { day: 6, mult: '×1.5', bonus: 30 },
  { day: 7, mult: '×2.0', bonus: 40 },
];

const EFFECT_TOGGLE_ITEMS: Array<{
  key:
    | 'backgrounds'
    | 'cursorTrails'
    | 'clickEffects'
    | 'uiEffects'
    | 'soundPacks'
    | 'taskEffects'
    | 'avatarFrames';
  label: string;
}> = [
  { key: 'backgrounds', label: 'Hình nền động' },
  { key: 'cursorTrails', label: 'Vệt con trỏ' },
  { key: 'clickEffects', label: 'Hiệu ứng bấm chạm' },
  { key: 'uiEffects', label: 'Hiệu ứng giao diện' },
  { key: 'taskEffects', label: 'Hiệu ứng hoàn thành' },
  { key: 'avatarFrames', label: 'Khung đại diện động' },
  { key: 'soundPacks', label: 'Gói âm thanh' },
];

const INTENSITY_OPTIONS: Array<{ id: EffectIntensity; label: string }> = [
  { id: 'off', label: 'Tắt' },
  { id: 'low', label: 'Nhẹ' },
  { id: 'normal', label: 'Chuẩn' },
  { id: 'max', label: 'Tối đa' },
];

const VIRTUAL_ROW_HEIGHT = 286;
const VIRTUAL_ROW_GAP = 16;
const VIRTUAL_ROW_STRIDE = VIRTUAL_ROW_HEIGHT + VIRTUAL_ROW_GAP;
const VIRTUAL_OVERSCAN_ROWS = 2;

function isV3Category(tab: ShopTabId): tab is V3ExtensionCategoryId {
  return tab in V3_CATEGORY_META;
}

function isSpecialTab(tab: ShopTabId): tab is ShopSpecialTabId {
  return tab === 'mystery' || tab === 'utilities' || tab === 'giftcode' || tab === 'audio_studio';
}

function resolveShopTabParam(raw: string | null): ShopTabId | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'themes' || cleaned === 'theme') return 'themes';
  if (cleaned === 'all') return 'all';
  if (cleaned === 'mystery' || cleaned === 'utilities' || cleaned === 'giftcode' || cleaned === 'audio_studio') {
    return cleaned;
  }
  if (cleaned in V3_CATEGORY_META) return cleaned as V3ExtensionCategoryId;
  if (cleaned in CATEGORY_META) return cleaned as ShopCategoryId;
  return null;
}

function getLedgerReasonLabel(reason: string, metadata?: Record<string, unknown>): string {
  if (reason in COIN_REWARD_RULES) {
    return COIN_REWARD_RULES[reason as CoinRewardReason].label;
  }
  if (reason === 'shop_purchase' || reason.startsWith('purchase:')) {
    const metaCat =
      typeof metadata?.category === 'string' ? metadata.category.trim().toLowerCase() : '';
    const cat = metaCat || (reason.startsWith('purchase:') ? reason.slice('purchase:'.length) : '');
    if (cat === 'themes' || cat === 'theme') return 'Mở khóa chủ đề giao diện';
    if (cat in CATEGORY_META) {
      return `Mở khóa ${CATEGORY_META[cat as ShopCategoryId].label.toLowerCase()}`;
    }
    return 'Mua vật phẩm Cửa hàng';
  }
  return reason;
}

function formatLedgerTime(iso: string, ms?: number): string {
  try {
    const date = ms ? new Date(ms) : new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

// ============================================================
// Visual Swatch Renderers for Canvas/CSS/Sound Shop Cards
// ============================================================

const BackgroundSwatchPreview: React.FC<{ item: BackgroundItem }> = ({ item }) => {
  const [c0, c1, c2] = item.config.palette;
  const mode = item.config.mode;
  return (
    <div
      className="relative h-20 w-full overflow-hidden rounded-xl border border-white/15 shadow-inner"
      style={{
        background: `linear-gradient(135deg, ${c0} 0%, ${c1} 55%, ${c2} 100%)`,
      }}
    >
      <div
        className="absolute inset-0 opacity-60"
        style={{
          background:
            mode === 'synthgrid' || mode === 'honeycomb'
              ? `repeating-linear-gradient(90deg, transparent 0 18px, rgba(255,255,255,0.18) 18px 19px), repeating-linear-gradient(0deg, transparent 0 18px, rgba(255,255,255,0.16) 18px 19px)`
              : mode === 'waves' || mode === 'aurora'
              ? `radial-gradient(ellipse at 20% 25%, ${c2}99, transparent 58%), radial-gradient(ellipse at 82% 80%, ${c0}cc, transparent 55%)`
              : `radial-gradient(circle at 22% 30%, rgba(255,255,255,0.42) 0 2px, transparent 3px), radial-gradient(circle at 72% 24%, rgba(255,255,255,0.5) 0 2.5px, transparent 3.5px), radial-gradient(circle at 52% 68%, rgba(255,255,255,0.38) 0 2px, transparent 3px), radial-gradient(circle at 86% 62%, rgba(255,255,255,0.45) 0 1.8px, transparent 3px)`,
        }}
      />
      <span className="absolute bottom-1.5 right-2 rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
        Nền động
      </span>
    </div>
  );
};

const UiEffectSwatchPreview: React.FC<{ item: UiEffectItem }> = ({ item }) => {
  const { primary, secondary } = item.config;
  return (
    <div className="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-xl bg-surface-muted/80 p-2.5">
      <div
        className="relative flex h-full w-full items-center justify-between gap-2 rounded-lg bg-surface px-3 shadow-sm"
        style={{
          border: `2px solid ${primary}`,
          boxShadow: `0 0 14px ${primary}44, inset 0 0 10px ${secondary}24`,
        }}
      >
        <div className="space-y-1">
          <div
            className="h-2 w-16 rounded-full"
            style={{ background: `linear-gradient(90deg, ${primary}, ${secondary})` }}
          />
          <div className="h-1.5 w-11 rounded-full bg-line-strong/80" />
        </div>
        <span
          className="rounded-md px-2 py-1 text-[10px] font-bold text-white shadow-sm"
          style={{ background: `linear-gradient(135deg, ${primary}, ${secondary})` }}
        >
          Nút UI
        </span>
      </div>
    </div>
  );
};

const CursorTrailSwatchPreview: React.FC<{ item: CursorTrailItem }> = ({ item }) => {
  const cols = item.config.colors;
  const c0 = cols[0] || '#38BDF8';
  const c1 = cols[1] || c0;
  const c2 = cols[2] || c1;
  return (
    <div className="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-xl bg-zinc-950/90 px-3">
      <svg viewBox="0 0 180 64" className="h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id={`trail-${item.id}`} x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor={c0} stopOpacity="0.15" />
            <stop offset="55%" stopColor={c1} stopOpacity="0.85" />
            <stop offset="100%" stopColor={c2} stopOpacity="1" />
          </linearGradient>
        </defs>
        <path
          d="M 14 48 Q 56 12, 96 34 T 162 20"
          fill="none"
          stroke={`url(#trail-${item.id})`}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="52" cy="24" r="3" fill={c0} opacity="0.6" />
        <circle cx="96" cy="34" r="3.8" fill={c1} opacity="0.85" />
        <circle cx="130" cy="31" r="4.5" fill={c2} opacity="0.95" />
        <circle cx="162" cy="20" r="6" fill={c2} />
        <circle cx="162" cy="20" r="2.5" fill="#FFFFFF" />
      </svg>
    </div>
  );
};

const ClickEffectSwatchPreview: React.FC<{ item: ClickEffectItem }> = ({ item }) => {
  const cols = item.config.colors;
  const c0 = cols[0] || '#6366F1';
  const c1 = cols[1] || c0;
  const c2 = cols[2] || c1;
  return (
    <div className="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-xl bg-zinc-950/90">
      <svg viewBox="0 0 120 80" className="h-full w-full" aria-hidden="true">
        <circle cx="60" cy="40" r="26" fill="none" stroke={c0} strokeWidth="2" opacity="0.45" />
        <circle cx="60" cy="40" r="16" fill="none" stroke={c1} strokeWidth="2.4" opacity="0.8" />
        <circle cx="60" cy="40" r="5" fill={c2} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const x1 = 60 + Math.cos(rad) * 10;
          const y1 = 40 + Math.sin(rad) * 10;
          const x2 = 60 + Math.cos(rad) * 28;
          const y2 = 40 + Math.sin(rad) * 28;
          return (
            <line
              key={deg}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={deg % 90 === 0 ? c1 : c2}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
    </div>
  );
};

const TaskEffectSwatchPreview: React.FC<{ item: TaskEffectItem }> = ({ item }) => {
  const cols = item.config.colors;
  const c0 = cols[0] || '#F59E0B';
  const c1 = cols[1] || c0;
  const c2 = cols[2] || c1;
  return (
    <div
      className="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-xl"
      style={{
        background: `radial-gradient(circle at 50% 50%, ${c0}38 0%, #090D18 75%)`,
      }}
    >
      <svg viewBox="0 0 140 80" className="h-full w-full" aria-hidden="true">
        {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg, idx) => {
          const rad = (deg * Math.PI) / 180;
          const dist = idx % 2 === 0 ? 28 : 20;
          const x = 70 + Math.cos(rad) * dist;
          const y = 40 + Math.sin(rad) * dist;
          const col = idx % 3 === 0 ? c0 : idx % 3 === 1 ? c1 : c2;
          return (
            <g key={deg}>
              <line
                x1="70"
                y1="40"
                x2={x}
                y2={y}
                stroke={col}
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.7"
              />
              <circle cx={x} cy={y} r={idx % 2 === 0 ? 3.2 : 2.3} fill={col} />
            </g>
          );
        })}
        <circle cx="70" cy="40" r="6" fill="#FFFFFF" opacity="0.92" />
      </svg>
      <span className="absolute bottom-1.5 right-2 rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-white">
        Pháo ăn mừng
      </span>
    </div>
  );
};

const SoundPackSwatchPreview: React.FC<{
  item: SoundPackItem;
  isPlaying: boolean;
  onPlay: () => void;
}> = ({ item, isPlaying, onPlay }) => {
  const heights = [35, 72, 50, 92, 62, 84, 44, 76, 38];
  const styleLabel = SOUND_STYLE_LABELS[item.config.style] || item.config.style;
  return (
    <div className="flex h-20 w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/75 px-3">
      <div className="flex flex-col gap-1 min-w-0">
        <div className="flex h-9 items-end gap-1" aria-hidden="true">
          {heights.map((h, i) => (
            <span
              key={i}
              className={`w-1.5 rounded-full transition-all duration-200 ${
                isPlaying ? 'bg-accent-500 animate-pulse' : 'bg-accent-600/55'
              }`}
              style={{
                height: `${isPlaying ? Math.min(100, h + ((i % 3) * 12)) : h}%`,
              }}
            />
          ))}
        </div>
        <span className="truncate text-[10px] font-medium text-ink-muted">{styleLabel}</span>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPlay();
        }}
        className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-accent-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-transform hover:bg-accent-700 active:scale-95"
      >
        <Play className="h-3.5 w-3.5 fill-current" />
        Nghe thử
      </button>
    </div>
  );
};

// ============================================================
// Memoized Shop Item Card (Fast Rendering inside Virtual Grid)
// ============================================================

interface ShopItemCardProps {
  item: AnyShopItem;
  owned: boolean;
  equipped: boolean;
  isPreviewing: boolean;
  isPlayingSound: boolean;
  equippedAvatarId?: string | null;
  customAvatarUrl?: string | null;
  onBuy: (item: AnyShopItem) => void;
  onEquip: (item: AnyShopItem) => void;
  onPreview: (item: AnyShopItem, e: React.MouseEvent<HTMLButtonElement>) => void;
  onPlaySound: (item: SoundPackItem) => void;
}

const ShopItemCard = React.memo<ShopItemCardProps>(
  ({
    item,
    owned,
    equipped,
    isPreviewing,
    isPlayingSound,
    equippedAvatarId,
    customAvatarUrl,
    onBuy,
    onEquip,
    onPreview,
    onPlaySound,
  }) => {
    const rarityMeta = RARITY_META[item.rarity];
    const catMeta = CATEGORY_META[item.category];
    const canLivePreview =
      item.category === 'ui_effects' ||
      item.category === 'backgrounds' ||
      item.category === 'cursor_trails' ||
      item.category === 'click_effects' ||
      item.category === 'task_effects' ||
      item.category === 'titles' ||
      item.category === 'badges' ||
      item.category === 'avatars' ||
      item.category === 'avatar_frames';

    const renderPreviewStage = () => {
      switch (item.category) {
        case 'titles':
          return (
            <div className="flex h-20 w-full items-center justify-center rounded-xl border border-line bg-surface-muted/60 px-2">
              <TitleRenderer titleId={item.id} size="md" />
            </div>
          );
        case 'badges':
          return (
            <div
              className="flex h-20 w-full items-center justify-center rounded-xl border border-line"
              style={{ background: rarityMeta.bgTint }}
            >
              <BadgeRenderer badgeId={item.id} size={56} />
            </div>
          );
        case 'avatars':
          return (
            <div
              className="flex h-20 w-full items-center justify-center rounded-xl border border-line"
              style={{ background: rarityMeta.bgTint }}
            >
              <AvatarRenderer avatarId={item.id} size={68} showFrame={false} alt={item.name} />
            </div>
          );
        case 'avatar_frames':
          return (
            <div
              className="flex h-20 w-full items-center justify-center rounded-xl border border-line"
              style={{ background: rarityMeta.bgTint }}
            >
              <AvatarRenderer
                avatarId={equippedAvatarId}
                frameId={item.id}
                customAvatarUrl={customAvatarUrl}
                size={72}
                showFrame={true}
                alt={item.name}
              />
            </div>
          );
        case 'sound_packs':
          return (
            <SoundPackSwatchPreview
              item={item}
              isPlaying={isPlayingSound}
              onPlay={() => onPlaySound(item)}
            />
          );
        case 'ui_effects':
          return <UiEffectSwatchPreview item={item} />;
        case 'backgrounds':
          return <BackgroundSwatchPreview item={item} />;
        case 'cursor_trails':
          return <CursorTrailSwatchPreview item={item} />;
        case 'click_effects':
          return <ClickEffectSwatchPreview item={item} />;
        case 'task_effects':
          return <TaskEffectSwatchPreview item={item} />;
      }
    };

    return (
      <article
        className={`card flex h-[286px] flex-col justify-between p-3.5 transition-all duration-150 ${
          isPreviewing
            ? 'ring-2 ring-accent-500 shadow-lg'
            : equipped
            ? 'ring-2 ring-status-success/75'
            : 'hover:border-line-strong'
        }`}
        style={{
          borderColor: isPreviewing ? undefined : rarityMeta.borderColor,
        }}
      >
        {/* Top Row: Rarity + Category / Ownership Tag */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
              style={{
                color: rarityMeta.color,
                backgroundColor: rarityMeta.bgTint,
                border: `1px solid ${rarityMeta.borderColor}`,
              }}
            >
              {rarityMeta.label}
            </span>

            <div className="flex items-center gap-1 min-w-0">
              {item.price === 0 && (
                <span className="rounded-full bg-status-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-status-success">
                  Miễn phí
                </span>
              )}
              <span className="truncate text-[10px] font-medium text-ink-muted">
                {catMeta.shortLabel}
              </span>
            </div>
          </div>

          {/* Interactive Real Preview */}
          {renderPreviewStage()}

          {/* Title & Description */}
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-ink" title={item.name}>
              {item.name}
            </h3>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-muted">
              {item.description}
            </p>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="mt-2 flex items-center gap-1.5 pt-1">
          {canLivePreview && (
            <button
              type="button"
              onClick={(e) => onPreview(item, e)}
              title={
                item.category === 'task_effects'
                  ? 'Phát hiệu ứng dùng thử ngay'
                  : 'Dùng thử trực tiếp trên giao diện'
              }
              aria-label={`Dùng thử ${item.name}`}
              className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors ${
                isPreviewing
                  ? 'border-accent-500 bg-accent-600/15 text-accent-600'
                  : 'border-line bg-surface-muted/70 text-ink-secondary hover:bg-surface-muted hover:text-ink'
              }`}
            >
              {isPreviewing ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Đang thử</span>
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
            <span className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-status-success/35 bg-status-success/10 px-3 text-xs font-bold text-status-success">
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
              <span>Mua · {item.price.toLocaleString('vi-VN')} MLC</span>
            </button>
          )}
        </div>
      </article>
    );
  }
);

ShopItemCard.displayName = 'ShopItemCard';

// ============================================================
// Custom Window-Virtualized Grid (Zero extra npm deps!)
// Renders ONLY visible rows + 2 overscan rows -> ~12-24 cards in DOM
// ============================================================

interface VirtualizedShopGridProps {
  items: AnyShopItem[];
  renderCard: (item: AnyShopItem) => React.ReactNode;
}

const VirtualizedShopGrid: React.FC<VirtualizedShopGridProps> = ({ items, renderCard }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [cols, setCols] = useState<number>(3);
  const [range, setRange] = useState<{ startRow: number; endRow: number }>({
    startRow: 0,
    endRow: 6,
  });

  const totalRows = Math.ceil(items.length / Math.max(1, cols));
  const totalHeight = Math.max(0, totalRows * VIRTUAL_ROW_STRIDE - VIRTUAL_ROW_GAP);

  const computeColsForWidth = (width: number): number => {
    if (width >= 1160) return 4;
    if (width >= 820) return 3;
    if (width >= 520) return 2;
    return 1;
  };

  const recalcVisibleRange = useCallback(
    (columnCount: number) => {
      const rowsTotal = Math.ceil(items.length / Math.max(1, columnCount));
      if (rowsTotal <= 0) {
        setRange({ startRow: 0, endRow: -1 });
        return;
      }
      if (typeof window === 'undefined' || !containerRef.current) {
        setRange({ startRow: 0, endRow: Math.min(rowsTotal - 1, 5) });
        return;
      }

      const rect = containerRef.current.getBoundingClientRect();
      const viewportH = window.innerHeight || 800;
      const visibleTop = Math.max(0, -rect.top);
      const visibleBottom = Math.max(0, viewportH - rect.top);

      const firstVisible = Math.floor(visibleTop / VIRTUAL_ROW_STRIDE);
      const lastVisible = Math.max(firstVisible, Math.ceil(visibleBottom / VIRTUAL_ROW_STRIDE));

      const nextStart = Math.max(0, firstVisible - VIRTUAL_OVERSCAN_ROWS);
      const nextEnd = Math.min(rowsTotal - 1, lastVisible + VIRTUAL_OVERSCAN_ROWS);

      setRange((prev) =>
        prev.startRow === nextStart && prev.endRow === nextEnd
          ? prev
          : { startRow: nextStart, endRow: nextEnd }
      );
    },
    [items.length]
  );

  // Measure container width via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = (width: number) => {
      const nextCols = computeColsForWidth(width);
      setCols((prev) => (prev === nextCols ? prev : nextCols));
      recalcVisibleRange(nextCols);
    };

    updateWidth(el.clientWidth || 960);

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect.width;
        if (typeof w === 'number' && w > 0) {
          updateWidth(w);
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [recalcVisibleRange]);

  // Listen to window scroll & resize with rAF throttling
  useEffect(() => {
    recalcVisibleRange(cols);
    if (typeof window === 'undefined') return;

    let rafId = 0;
    const onScrollOrResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        recalcVisibleRange(cols);
      });
    };

    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [cols, recalcVisibleRange]);

  const startIdx = Math.max(0, range.startRow * cols);
  const endIdx = Math.min(items.length, (range.endRow + 1) * cols);
  const visibleSlice = items.slice(startIdx, endIdx);
  const offsetY = range.startRow * VIRTUAL_ROW_STRIDE;

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      style={{ height: totalHeight > 0 ? `${totalHeight}px` : 'auto' }}
    >
      <div
        className="grid gap-4 will-change-transform"
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          transform: `translate3d(0, ${offsetY}px, 0)`,
        }}
      >
        {visibleSlice.map((item) => (
          <React.Fragment key={item.id}>{renderCard(item)}</React.Fragment>
        ))}
      </div>
    </div>
  );
};

// ============================================================
// Main ShopPage Component
// ============================================================

export function ShopPage() {
  const { user } = useAuth();
  const audio = useAudioOptional();
  const {
    settings,
    persistedTheme,
    previewTheme,
    previewExpiresAtMs,
    startThemePreview,
    stopThemePreview,
  } = useTheme();
  const toast = useToast();
  const {
    wallet,
    ledger,
    checkedInToday,
    streakMultiplier,
    nextCheckinReward,
    isOwned,
    isThemeOwned,
    isEquipped,
    dailyCheckin,
    purchaseItem,
    purchaseTheme,
    equipItem,
    equipV3Slot,
    setEquippedStickers,
    unequipCategory,
    shuffleLoadout,
    savePreset,
    applyPreset,
    deletePreset,
    setCustomAvatarUrl,
    claimMilestone,
    effectToggles,
    updateEffectToggles,
    effectIntensity,
    setEffectIntensity,
    masterVolume,
    setMasterVolume,
    soundMuted,
    setSoundMuted,
    previewOverride,
    setPreviewOverride,
    refreshWallet,
  } = useEconomy();

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<ShopTabId>(
    () => resolveShopTabParam(searchParams.get('tab')) ?? 'titles'
  );

  // Sync activeTab whenever ?tab=... changes (e.g. from SettingsPage / SettingsDrawer / CommandPalette)
  useEffect(() => {
    const fromUrl = resolveShopTabParam(searchParams.get('tab'));
    if (fromUrl) {
      setActiveTab((prev) => (prev === fromUrl ? prev : fromUrl));
    }
  }, [searchParams]);

  const handleSelectTab = useCallback(
    (nextTab: ShopTabId) => {
      setActiveTab(nextTab);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', nextTab);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [rarityFilter, setRarityFilter] = useState<'all' | Rarity>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [themeCatFilter, setThemeCatFilter] = useState<'all' | ThemeCategory>('all');

  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>('none');
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [playingSoundId, setPlayingSoundId] = useState<string | null>(null);
  const [profilePreview, setProfilePreview] = useState<ProfilePreviewState>({});
  const [previewBannerItem, setPreviewBannerItem] = useState<ActivePreviewBannerItem | null>(null);
  const [previewAnimatedThemeId, setPreviewAnimatedThemeId] = useState<string | null>(null);
  const [previewSecondsLeft, setPreviewSecondsLeft] = useState<number | null>(null);
  const [refreshingLedger, setRefreshingLedger] = useState(false);

  const soundTimerRef = useRef<number | null>(null);

  const rollingBalance = useRollingNumber(wallet.balance, 500);

  // Stop any live previews cleanly (RAM-only; never mutates persisted localStorage or API)
  const clearAllPreviews = useCallback(() => {
    setPreviewOverride(null);
    setProfilePreview({});
    setPreviewBannerItem(null);
    setPreviewAnimatedThemeId(null);
    stopThemePreview();
  }, [setPreviewOverride, stopThemePreview]);

  useEffect(() => {
    return () => {
      setPreviewOverride(null);
      setPreviewAnimatedThemeId(null);
      stopThemePreview();
      if (soundTimerRef.current) {
        window.clearTimeout(soundTimerRef.current);
      }
    };
  }, [setPreviewOverride, stopThemePreview]);

  // Keep banner and countdown synchronized with ThemeContext's 15s RAM-only preview timer
  useEffect(() => {
    if (!previewTheme || !previewExpiresAtMs) {
      setPreviewSecondsLeft(null);
      setPreviewBannerItem((curr) => (curr?.kind === 'theme' ? null : curr));
      return;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((previewExpiresAtMs - Date.now()) / 1000));
      setPreviewSecondsLeft(remaining);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 250);
    return () => window.clearInterval(timer);
  }, [previewTheme, previewExpiresAtMs]);

  // Collection & milestone statistics
  const paidOwnedCount = useMemo(() => {
    let count = 0;
    for (const item of ALL_SHOP_ITEMS) {
      if (item.price > 0 && isOwned(item.id)) count += 1;
    }
    for (const item of ALL_V3_EXTENSION_ITEMS) {
      if (item.price > 0 && isOwned(item.id)) count += 1;
    }
    for (const theme of THEME_CATALOG) {
      if (!theme.free && isThemeOwned(theme.id)) count += 1;
    }
    return count;
  }, [isOwned, isThemeOwned]);

  const totalOwnedCount = useMemo(() => {
    let count = 0;
    for (const item of ALL_SHOP_ITEMS) {
      if (isOwned(item.id)) count += 1;
    }
    for (const theme of THEME_CATALOG) {
      if (isThemeOwned(theme.id)) count += 1;
    }
    return count;
  }, [isOwned, isThemeOwned]);

  const milestones = useMemo<MilestoneSpec[]>(
    () => [
      {
        id: 'streak_3',
        title: 'Khởi động 3 ngày liên tiếp',
        description: 'Duy trì chuỗi điểm danh đạt 3 ngày.',
        reward: 50,
        target: 3,
        current: wallet.daily_streak,
      },
      {
        id: 'streak_7',
        title: 'Chiến binh tuần lễ (7 ngày)',
        description: 'Điểm danh đủ 7 ngày liên tiếp để mở hệ số ×2.0.',
        reward: 100,
        target: 7,
        current: wallet.daily_streak,
      },
      {
        id: 'streak_14',
        title: 'Bền bỉ 14 ngày',
        description: 'Đạt chuỗi điểm danh 14 ngày mở hệ số tối đa ×2.5.',
        reward: 200,
        target: 14,
        current: wallet.daily_streak,
      },
      {
        id: 'first_purchase',
        title: 'Giao dịch đầu tiên',
        description: 'Mở khóa vật phẩm hoặc chủ đề trả phí đầu tiên tại Cửa hàng.',
        reward: 50,
        target: 1,
        current: paidOwnedCount,
      },
      {
        id: 'collector_5',
        title: 'Nhà sưu tầm tập sự',
        description: 'Mở khóa 5 vật phẩm hoặc chủ đề trả phí.',
        reward: 100,
        target: 5,
        current: paidOwnedCount,
      },
      {
        id: 'collector_15',
        title: 'Bậc thầy phong cách',
        description: 'Mở khóa 15 vật phẩm hoặc chủ đề trả phí.',
        reward: 200,
        target: 15,
        current: paidOwnedCount,
      },
      {
        id: 'collector_30',
        title: 'Huyền thoại kho báu',
        description: 'Mở khóa 30 vật phẩm hoặc chủ đề trả phí.',
        reward: 300,
        target: 30,
        current: paidOwnedCount,
      },
      {
        id: 'earned_500',
        title: 'Tích lũy 500 MLC',
        description: 'Tổng số MetaLearn Coin kiếm được đạt 500 MLC.',
        reward: 50,
        target: 500,
        current: wallet.total_earned,
      },
      {
        id: 'earned_1000',
        title: 'Tích lũy 1.000 MLC',
        description: 'Tổng số MetaLearn Coin kiếm được đạt 1.000 MLC.',
        reward: 100,
        target: 1000,
        current: wallet.total_earned,
      },
      {
        id: 'earned_2000',
        title: 'Tích lũy 2.000 MLC',
        description: 'Tổng số MetaLearn Coin kiếm được đạt 2.000 MLC.',
        reward: 150,
        target: 2000,
        current: wallet.total_earned,
      },
      {
        id: 'earned_5000',
        title: 'Triệu phú tri thức (5.000 MLC)',
        description: 'Tổng số MetaLearn Coin kiếm được đạt 5.000 MLC.',
        reward: 300,
        target: 5000,
        current: wallet.total_earned,
      },
      {
        id: 'handbook_all',
        title: 'Thông thạo Sổ tay MetaLearn',
        description: 'Đọc hoàn thành 5 chương trong Sổ tay hướng dẫn.',
        reward: 150,
        target: 5,
        current: wallet.read_handbook_chapters.length,
      },
    ],
    [wallet.daily_streak, wallet.total_earned, wallet.read_handbook_chapters.length, paidOwnedCount]
  );

  const readyMilestoneCount = useMemo(
    () =>
      milestones.filter(
        (m) => m.current >= m.target && !wallet.claimed_milestones.includes(m.id)
      ).length,
    [milestones, wallet.claimed_milestones]
  );

  // Filtered Shop Items (for all 10 categories or 'all')
  const normalizedSearch = useMemo(
    () => normalizeVietnameseQuery(searchQuery),
    [searchQuery]
  );

  const filteredShopItems = useMemo<AnyShopItem[]>(() => {
    if (activeTab === 'themes' || isV3Category(activeTab) || isSpecialTab(activeTab)) return [];
    const source: AnyShopItem[] =
      activeTab === 'all' ? ALL_SHOP_ITEMS : CATALOG_BY_CATEGORY[activeTab];

    const filtered = source.filter((item) => {
      if (rarityFilter !== 'all' && item.rarity !== rarityFilter) return false;

      const owned = isOwned(item.id);
      const equipped = isEquipped(item.category, item.id);
      if (ownershipFilter === 'owned' && !owned) return false;
      if (ownershipFilter === 'unowned' && owned) return false;
      if (ownershipFilter === 'equipped' && !equipped) return false;

      if (normalizedSearch) {
        const haystack = normalizeVietnameseQuery(
          `${item.name} ${item.description} ${RARITY_META[item.rarity].label} ${
            CATEGORY_META[item.category].label
          }`
        );
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    });

    if (sortBy === 'default') return filtered;

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'price_asc') return a.price - b.price;
      if (sortBy === 'price_desc') return b.price - a.price;
      if (sortBy === 'rarity_desc') {
        return RARITY_META[b.rarity].order - RARITY_META[a.rarity].order || b.price - a.price;
      }
      return RARITY_META[a.rarity].order - RARITY_META[b.rarity].order || a.price - b.price;
    });
    return sorted;
  }, [activeTab, rarityFilter, ownershipFilter, normalizedSearch, sortBy, isOwned, isEquipped]);

  const isV3ItemEquipped = useCallback(
    (item: AnyV3ExtensionItem): boolean => {
      if (item.category === 'banners') return wallet.equipped.banner === item.id;
      if (item.category === 'chat_bubbles') return wallet.equipped.chat_bubble === item.id;
      if (item.category === 'pets') return wallet.equipped.pet_id === item.id;
      if (item.category === 'bgm_packs') return wallet.equipped.bgm_pack === item.id;
      if (item.category === 'stickers') {
        return Array.isArray(wallet.equipped.stickers) && wallet.equipped.stickers.includes(item.id);
      }
      if (item.category === 'animated_themes') {
        return wallet.equipped.background === item.id;
      }
      return false;
    },
    [wallet.equipped],
  );

  // Filtered v3.0 extension items (Pets, BGM Packs, Banners, Chat Bubbles, Stickers, Animated Themes)
  const filteredV3Items = useMemo<AnyV3ExtensionItem[]>(() => {
    if (!isV3Category(activeTab)) return [];
    const source = V3_CATALOG_BY_CATEGORY[activeTab];
    const filtered = source.filter((item) => {
      if (rarityFilter !== 'all' && item.rarity !== rarityFilter) return false;
      const owned = item.price === 0 || isOwned(item.id);
      const equipped = isV3ItemEquipped(item);
      if (ownershipFilter === 'owned' && !owned) return false;
      if (ownershipFilter === 'unowned' && owned) return false;
      if (ownershipFilter === 'equipped' && !equipped) return false;
      if (normalizedSearch) {
        const hay = normalizeVietnameseQuery(`${item.name} ${item.description} ${RARITY_META[item.rarity].label}`);
        if (!hay.includes(normalizedSearch)) return false;
      }
      return true;
    });
    if (sortBy === 'price_asc') return [...filtered].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') return [...filtered].sort((a, b) => b.price - a.price);
    if (sortBy === 'rarity_desc') {
      return [...filtered].sort((a, b) => RARITY_META[b.rarity].order - RARITY_META[a.rarity].order);
    }
    if (sortBy === 'rarity_asc') {
      return [...filtered].sort((a, b) => RARITY_META[a.rarity].order - RARITY_META[b.rarity].order);
    }
    return filtered;
  }, [activeTab, rarityFilter, ownershipFilter, normalizedSearch, sortBy, isOwned, isV3ItemEquipped]);

  const handleEquipV3Item = useCallback(
    (item: AnyV3ExtensionItem) => {
      let ok = false;
      if (item.category === 'banners') ok = equipV3Slot('banner', item.id);
      else if (item.category === 'chat_bubbles') ok = equipV3Slot('chat_bubble', item.id);
      else if (item.category === 'pets') ok = equipV3Slot('pet_id', item.id);
      else if (item.category === 'bgm_packs') {
        ok = equipV3Slot('bgm_pack', item.id);
        if (ok) audio?.playBgm(item.id);
      } else if (item.category === 'stickers') {
        const current = Array.isArray(wallet.equipped.stickers) ? wallet.equipped.stickers : [];
        const next = current.includes(item.id)
          ? current.filter((id) => id !== item.id)
          : [...current, item.id];
        ok = setEquippedStickers(next);
      } else if (item.category === 'animated_themes') {
        ok = equipItem('backgrounds', item.id);
      }
      if (ok) {
        if (previewBannerItem?.id === item.id) clearAllPreviews();
        audio?.playSfx('click');
        toast.success(`Đã áp dụng "${item.name}".`);
      }
    },
    [equipV3Slot, setEquippedStickers, equipItem, wallet.equipped.stickers, previewBannerItem?.id, clearAllPreviews, audio, toast],
  );

  const handleBuyV3Item = useCallback(
    (item: AnyV3ExtensionItem, autoEquip = false) => {
      const res = purchaseItem(item.id, item.category as unknown as ShopCategoryId, item.price);
      if (res.purchased) {
        audio?.playSfx('unlock');
        if (autoEquip) {
          handleEquipV3Item(item);
          clearAllPreviews();
        } else {
          toast.success(`Đã mở khóa "${item.name}"!`, {
            action: {
              label: 'Trang bị ngay',
              onClick: () => handleEquipV3Item(item),
            },
          });
        }
      }
    },
    [purchaseItem, handleEquipV3Item, clearAllPreviews, audio, toast],
  );

  const handlePreviewV3Item = useCallback(
    (item: AnyV3ExtensionItem) => {
      if (item.category === 'bgm_packs') {
        const playingThis =
          audio?.sourceMode === 'bgm' && audio.activeBgmPackId === item.id && audio.isPlaying;
        if (playingThis) audio?.pauseAudio();
        else audio?.playBgm(item.id);
        return;
      }
      if (previewBannerItem?.id === item.id) {
        clearAllPreviews();
        return;
      }
      if (previewTheme) stopThemePreview();
      setPreviewOverride(null);
      setProfilePreview({});
      if (item.category === 'animated_themes') {
        setPreviewAnimatedThemeId(item.id);
      } else {
        setPreviewAnimatedThemeId(null);
      }
      setPreviewBannerItem({
        kind: 'v3',
        id: item.id,
        name: item.name,
        categoryLabel: V3_CATEGORY_META[item.category].label,
        category: item.category,
        price: item.price,
        owned: item.price === 0 || isOwned(item.id),
        rarity: item.rarity,
      });
    },
    [audio, previewBannerItem?.id, previewTheme, clearAllPreviews, stopThemePreview, setPreviewOverride, isOwned],
  );

  // Filtered Themes
  const filteredThemes = useMemo<ThemeMeta[]>(() => {
    if (activeTab !== 'themes') return [];
    const filtered = THEME_CATALOG.filter((t) => {
      if (themeCatFilter !== 'all' && t.category !== themeCatFilter) return false;
      const owned = isThemeOwned(t.id);
      const equipped = persistedTheme === t.id;
      if (ownershipFilter === 'owned' && !owned) return false;
      if (ownershipFilter === 'unowned' && owned) return false;
      if (ownershipFilter === 'equipped' && !equipped) return false;
      if (normalizedSearch) {
        const hay = normalizeVietnameseQuery(
          `${t.label} ${t.shortLabel} ${t.description} ${THEME_CATEGORY_LABELS[t.category]}`
        );
        if (!hay.includes(normalizedSearch)) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') return [...filtered].sort((a, b) => a.coinPrice - b.coinPrice);
    if (sortBy === 'price_desc') return [...filtered].sort((a, b) => b.coinPrice - a.coinPrice);
    return filtered;
  }, [
    activeTab,
    themeCatFilter,
    ownershipFilter,
    normalizedSearch,
    sortBy,
    isThemeOwned,
    persistedTheme,
  ]);

  // ── Item & Theme Handlers ─────────────────────────────────────────────────
  const handleBuyShopItem = useCallback(
    (item: AnyShopItem, autoEquip = false) => {
      const res = purchaseItem(item.id, item.category, item.price);
      if (res.purchased) {
        if (autoEquip) {
          equipItem(item.category, item.id);
          clearAllPreviews();
          toast.success(`Đã mở khóa & trang bị "${item.name}"!`);
        } else {
          toast.success(`Đã mở khóa "${item.name}"!`, {
            action: {
              label: 'Trang bị ngay',
              onClick: () => equipItem(item.category, item.id),
            },
          });
        }
      }
    },
    [purchaseItem, equipItem, clearAllPreviews, toast]
  );

  const handleEquipShopItem = useCallback(
    (item: AnyShopItem) => {
      if (equipItem(item.category, item.id)) {
        if (previewBannerItem?.id === item.id) {
          clearAllPreviews();
        }
        toast.success(`Đang sử dụng "${item.name}".`);
      }
    },
    [equipItem, previewBannerItem?.id, clearAllPreviews, toast]
  );

  const handlePreviewShopItem = useCallback(
    (item: AnyShopItem, e: React.MouseEvent<HTMLButtonElement>) => {
      // Toggle off if clicking same previewed item (except task_effects which replays nicely!)
      if (previewBannerItem?.id === item.id && item.category !== 'task_effects') {
        clearAllPreviews();
        return;
      }

      // Stop any active RAM-only theme preview first
      if (previewTheme) {
        stopThemePreview();
      }

      if (item.category === 'task_effects') {
        const rect = e.currentTarget.getBoundingClientRect();
        dispatchTaskEffect(item.id, rect.left + rect.width / 2, rect.top + rect.height / 2);
        setPreviewOverride({ taskEffectId: item.id });
        setProfilePreview({});
      } else if (item.category === 'backgrounds') {
        setPreviewOverride({ backgroundId: item.id });
        setProfilePreview({});
      } else if (item.category === 'cursor_trails') {
        setPreviewOverride({ cursorTrailId: item.id });
        setProfilePreview({});
      } else if (item.category === 'click_effects') {
        setPreviewOverride({ clickEffectId: item.id });
        setProfilePreview({});
      } else if (item.category === 'ui_effects') {
        setPreviewOverride({ uiEffectId: item.id });
        setProfilePreview({});
      } else if (item.category === 'titles') {
        setPreviewOverride(null);
        setProfilePreview({ title: item.id });
      } else if (item.category === 'badges') {
        setPreviewOverride(null);
        setProfilePreview({ badge: item.id });
      } else if (item.category === 'avatars') {
        setPreviewOverride(null);
        setProfilePreview({ avatar: item.id });
      } else if (item.category === 'avatar_frames') {
        setPreviewOverride(null);
        setProfilePreview({ avatar_frame: item.id });
      }

      setPreviewBannerItem({
        kind: 'shop',
        id: item.id,
        name: item.name,
        categoryLabel: CATEGORY_META[item.category].label,
        category: item.category,
        price: item.price,
        owned: isOwned(item.id),
        rarity: item.rarity,
      });
    },
    [previewBannerItem?.id, previewTheme, stopThemePreview, clearAllPreviews, setPreviewOverride, isOwned]
  );

  const handlePlaySound = useCallback(
    (item: SoundPackItem) => {
      previewSoundPack(item.id, Math.max(0.4, masterVolume));
      setPlayingSoundId(item.id);
      if (soundTimerRef.current) {
        window.clearTimeout(soundTimerRef.current);
      }
      soundTimerRef.current = window.setTimeout(() => {
        setPlayingSoundId(null);
      }, 650);
    },
    [masterVolume]
  );

  const handlePreviewTheme = useCallback(
    (themeMeta: ThemeMeta) => {
      if (previewTheme === themeMeta.id) {
        clearAllPreviews();
        return;
      }
      setPreviewOverride(null);
      setProfilePreview({});
      startThemePreview(themeMeta.id, 15000);
      setPreviewBannerItem({
        kind: 'theme',
        id: themeMeta.id,
        name: themeMeta.label,
        categoryLabel: 'Chủ đề giao diện',
        category: 'themes',
        price: themeMeta.coinPrice,
        owned: isThemeOwned(themeMeta.id),
      });
    },
    [previewTheme, clearAllPreviews, setPreviewOverride, startThemePreview, isThemeOwned]
  );

  const handleBuyTheme = useCallback(
    (themeMeta: ThemeMeta, autoApply = true) => {
      const res = purchaseTheme(themeMeta.id, themeMeta.coinPrice);
      if (res.purchased) {
        if (autoApply) {
          stopThemePreview();
          setPreviewBannerItem(null);
          equipItem('themes', themeMeta.id);
          toast.success(`Đã mở khóa & áp dụng chủ đề "${themeMeta.label}"!`);
        } else {
          toast.success(`Đã mở khóa chủ đề "${themeMeta.label}"!`);
        }
      }
    },
    [purchaseTheme, stopThemePreview, equipItem, toast]
  );

  const handleApplyTheme = useCallback(
    (themeMeta: ThemeMeta) => {
      stopThemePreview();
      setPreviewBannerItem(null);
      if (equipItem('themes', themeMeta.id)) {
        toast.success(`Đã áp dụng chủ đề "${themeMeta.label}".`);
      }
    },
    [stopThemePreview, equipItem, toast]
  );

  const isItemPreviewing = useCallback(
    (item: AnyShopItem): boolean => {
      if (previewBannerItem?.kind === 'shop' && previewBannerItem.id === item.id) return true;
      if (previewOverride?.backgroundId === item.id) return true;
      if (previewOverride?.cursorTrailId === item.id) return true;
      if (previewOverride?.clickEffectId === item.id) return true;
      if (previewOverride?.uiEffectId === item.id) return true;
      if (previewOverride?.taskEffectId === item.id) return true;
      return false;
    },
    [previewBannerItem, previewOverride]
  );

  const renderShopCard = useCallback(
    (item: AnyShopItem) => (
      <ShopItemCard
        item={item}
        owned={isOwned(item.id)}
        equipped={isEquipped(item.category, item.id)}
        isPreviewing={isItemPreviewing(item)}
        isPlayingSound={playingSoundId === item.id}
        equippedAvatarId={wallet.equipped.avatar}
        customAvatarUrl={wallet.equipped.custom_avatar_url}
        onBuy={(target) => handleBuyShopItem(target, false)}
        onEquip={handleEquipShopItem}
        onPreview={handlePreviewShopItem}
        onPlaySound={handlePlaySound}
      />
    ),
    [
      isOwned,
      isEquipped,
      isItemPreviewing,
      playingSoundId,
      wallet.equipped.avatar,
      wallet.equipped.custom_avatar_url,
      handleBuyShopItem,
      handleEquipShopItem,
      handlePreviewShopItem,
      handlePlaySound,
    ]
  );

  const handleSavePresetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetNameInput.trim()) return;
    const saved = savePreset(presetNameInput);
    if (saved) {
      setPresetNameInput('');
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setRarityFilter('all');
    setOwnershipFilter('all');
    setSortBy('default');
    setThemeCatFilter('all');
  };

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    rarityFilter !== 'all' ||
    ownershipFilter !== 'all' ||
    sortBy !== 'default' ||
    themeCatFilter !== 'all';

  // Live header showcase values (respecting profile preview if user clicked "Dùng thử" on title/badge/avatar/frame)
  const heroAvatarId = profilePreview.avatar ?? wallet.equipped.avatar;
  const heroFrameId = profilePreview.avatar_frame ?? wallet.equipped.avatar_frame;
  const heroTitleId = profilePreview.title ?? wallet.equipped.title;
  const heroBadgeId = profilePreview.badge ?? wallet.equipped.badge;
  const heroCustomAvatarUrl = profilePreview.avatar ? null : wallet.equipped.custom_avatar_url;

  const activeSingleCategory: ShopCategoryId | null =
    activeTab !== 'all' &&
    activeTab !== 'themes' &&
    !isV3Category(activeTab) &&
    !isSpecialTab(activeTab)
      ? activeTab
      : null;
  const activeSingleSlotEquipped = activeSingleCategory
    ? wallet.equipped[CATEGORY_META[activeSingleCategory].equipSlot]
    : null;

  return (
    <Layout>
      <div className="space-y-5 pb-24">
        {/* ================================================================
            HEADER HERO: Profile Showcase + Balance + 7-Day Streak + Actions
           ================================================================ */}
        <section className="grid gap-4 lg:grid-cols-12">
          {/* Live User Profile Preview Card */}
          <div className="card flex flex-col justify-between gap-4 p-4 sm:p-5 lg:col-span-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative shrink-0 self-start">
                <AvatarRenderer
                  avatarId={heroAvatarId}
                  frameId={heroFrameId}
                  customAvatarUrl={heroCustomAvatarUrl}
                  size={86}
                  showFrame={effectToggles.avatarFrames}
                  alt={user?.full_name || 'Ảnh đại diện'}
                />
                <button
                  type="button"
                  onClick={() => setCropModalOpen(true)}
                  title="Tải ảnh đại diện cá nhân"
                  aria-label="Tải ảnh đại diện cá nhân"
                  className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-surface bg-accent-600 text-white shadow-md transition-transform hover:scale-105 active:scale-95"
                >
                  <Camera className="h-4 w-4" />
                </button>
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-lg font-extrabold tracking-tight text-ink sm:text-xl">
                    {user?.full_name || user?.username || 'Học viên MetaLearn'}
                  </h1>
                  {heroBadgeId && <BadgeRenderer badgeId={heroBadgeId} size={24} />}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {heroTitleId && <TitleRenderer titleId={heroTitleId} size="md" />}
                  <span className="badge-neutral text-[11px]">
                    Bộ sưu tập: {totalOwnedCount} / {ALL_SHOP_ITEMS.length + THEME_CATALOG.length}
                  </span>
                </div>

                <p className="text-xs text-ink-muted">
                  Tùy biến không gian học tập theo phong cách riêng. Nhấn{' '}
                  <strong className="font-semibold text-ink-secondary">Dùng thử</strong> để xem
                  trước trực tiếp trước khi mở khóa.
                </p>
              </div>
            </div>

            {/* Quick Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-line">
              <button
                type="button"
                onClick={() => shuffleLoadout()}
                className="btn-secondary min-h-[42px] px-3 py-1.5 text-xs font-semibold"
              >
                <Shuffle className="h-3.5 w-3.5 text-accent-600" />
                Ngẫu nhiên
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) => (d === 'presets' ? 'none' : 'presets'))
                }
                className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeDrawer === 'presets'
                    ? 'border-accent-500 bg-accent-600 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Bộ trang bị
                <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] dark:bg-white/15">
                  {wallet.presets.length}/{MAX_LOADOUT_PRESETS}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) => (d === 'missions' ? 'none' : 'missions'))
                }
                className={`relative min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeDrawer === 'missions'
                    ? 'border-accent-500 bg-accent-600 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                Nhiệm vụ & Mốc
                {readyMilestoneCount > 0 && (
                  <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-danger px-1 text-[10px] font-bold text-white">
                    {readyMilestoneCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) => (d === 'ledger' ? 'none' : 'ledger'))
                }
                className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeDrawer === 'ledger'
                    ? 'border-accent-500 bg-accent-600 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                Lịch sử
              </button>

              <button
                type="button"
                onClick={() => setCropModalOpen(true)}
                className="btn-secondary min-h-[42px] px-3 py-1.5 text-xs font-semibold"
              >
                <Camera className="h-3.5 w-3.5" />
                Tải ảnh đại diện cá nhân
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveDrawer((d) => (d === 'effects' ? 'none' : 'effects'))
                }
                className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeDrawer === 'effects'
                    ? 'border-accent-500 bg-accent-600 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Tùy chỉnh hiệu ứng
              </button>
            </div>
          </div>

          {/* Rolling Balance & Daily Check-in Streak Card */}
          <div className="card flex flex-col justify-between gap-3.5 p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Số dư MetaLearn Coin
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 via-yellow-500 to-orange-500 text-white shadow-sm">
                    <Coins className="h-4 w-4" />
                  </span>
                  <span className="tabular-nums text-3xl font-extrabold tracking-tight text-ink">
                    {rollingBalance.toLocaleString('vi-VN')}
                  </span>
                  <span className="text-sm font-bold text-amber-600 dark:text-amber-400">MLC</span>
                </div>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Tổng tích lũy:{' '}
                  <strong className="tabular-nums text-ink-secondary">
                    {wallet.total_earned.toLocaleString('vi-VN')} MLC
                  </strong>
                </p>
              </div>

              <div className="text-right">
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-1 text-xs font-bold text-orange-600 dark:text-orange-400">
                  <Flame className="h-3.5 w-3.5" />
                  Chuỗi {wallet.daily_streak} ngày
                </span>
                <p className="mt-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  Hệ số ×{streakMultiplier.toFixed(1)}
                </p>
              </div>
            </div>

            {/* 7-Day Streak Multiplier Bar */}
            <div className="grid grid-cols-7 gap-1.5" aria-label="Tiến trình chuỗi điểm danh 7 ngày">
              {STREAK_DAYS.map((step) => {
                const cycleDay =
                  wallet.daily_streak > 0 ? ((wallet.daily_streak - 1) % 7) + 1 : 0;
                const reached = wallet.daily_streak >= step.day || (wallet.daily_streak >= 7 && step.day <= 7);
                const isNext = !checkedInToday && cycleDay + 1 === step.day;
                return (
                  <div
                    key={step.day}
                    className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-center transition-colors ${
                      reached
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : isNext
                        ? 'border-accent-500 bg-accent-600/10 text-accent-600'
                        : 'border-line bg-surface-muted/60 text-ink-muted'
                    }`}
                  >
                    <span className="text-[10px] font-bold">N{step.day}</span>
                    <span className="text-[9px] font-semibold opacity-90">{step.mult}</span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                dailyCheckin({
                  x: rect.left + rect.width / 2,
                  y: rect.top + rect.height / 2,
                });
              }}
              disabled={checkedInToday}
              className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${
                checkedInToday
                  ? 'cursor-default border border-status-success/35 bg-status-success/10 text-status-success'
                  : 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white shadow-md hover:brightness-105 active:scale-[0.98]'
              }`}
            >
              {checkedInToday ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Đã điểm danh hôm nay · Hẹn gặp ngày mai!
                </>
              ) : (
                <>
                  <CalendarCheck2 className="h-4 w-4" />
                  Điểm danh hằng ngày · Nhận +{nextCheckinReward} MLC
                </>
              )}
            </button>
          </div>
        </section>

        {/* ================================================================
            EXPANDABLE DRAWERS: Missions / Presets / Ledger / Quick Effects
           ================================================================ */}
        {activeDrawer === 'missions' && (
          <section className="card p-4 sm:p-5 space-y-5 animate-fade-in">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-500" />
                <div>
                  <h2 className="text-base font-bold text-ink">
                    Nhiệm vụ kiếm xu & Cột mốc thành tựu
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Học tập, làm đề và ôn lỗi sai mỗi ngày để tích lũy MetaLearn Coin.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer('none')}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                aria-label="Đóng bảng nhiệm vụ"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Claimable Milestones */}
            <div className="space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-secondary">
                <Gift className="h-4 w-4 text-accent-600" />
                Cột mốc thành tựu ({wallet.claimed_milestones.length}/{milestones.length} đã nhận)
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {milestones.map((m) => {
                  const claimed = wallet.claimed_milestones.includes(m.id);
                  const ready = !claimed && m.current >= m.target;
                  const pct = Math.min(100, Math.round((m.current / Math.max(1, m.target)) * 100));
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 ${
                        ready
                          ? 'border-amber-500/60 bg-amber-500/10'
                          : claimed
                          ? 'border-status-success/30 bg-status-success/5'
                          : 'border-line bg-surface-muted/40'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-bold text-ink">{m.title}</h4>
                          <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                            +{m.reward} MLC
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-ink-muted">{m.description}</p>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <div className="mb-1 flex justify-between text-[10px] font-semibold text-ink-muted">
                            <span>Tiến độ</span>
                            <span className="tabular-nums">
                              {Math.min(m.current, m.target).toLocaleString('vi-VN')} /{' '}
                              {m.target.toLocaleString('vi-VN')}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                            <div
                              className={`h-full rounded-full transition-all ${
                                claimed
                                  ? 'bg-status-success'
                                  : ready
                                  ? 'bg-amber-500'
                                  : 'bg-accent-600'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        {claimed ? (
                          <span className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-status-success/10 py-1.5 text-[11px] font-semibold text-status-success">
                            <Check className="h-3.5 w-3.5" />
                            Đã nhận thưởng
                          </span>
                        ) : ready ? (
                          <button
                            type="button"
                            onClick={() => claimMilestone(m.id, m.reward, m.title)}
                            className="btn-accent min-h-[38px] w-full py-1.5 text-xs font-bold"
                          >
                            <Award className="h-3.5 w-3.5" />
                            Nhận +{m.reward} MLC ngay
                          </button>
                        ) : (
                          <span className="block text-center text-[11px] text-ink-muted">
                            Chưa đạt điều kiện
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Daily Earn Missions */}
            <div className="space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-secondary">
                <Sparkles className="h-4 w-4 text-accent-600" />
                Nhiệm vụ hằng ngày (tự làm mới mỗi ngày)
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {DAILY_MISSION_REASONS.map((reason) => {
                  const rule = COIN_REWARD_RULES[reason];
                  const used =
                    reason === 'daily_checkin'
                      ? checkedInToday
                        ? 1
                        : 0
                      : wallet.daily_caps_used[reason] || 0;
                  const done = used >= rule.maxCount;
                  return (
                    <div
                      key={reason}
                      className="rounded-xl border border-line bg-surface-muted/40 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-ink">{rule.label}</p>
                        <span className="shrink-0 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          +{rule.baseAmount} MLC
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-ink-muted">
                        <span>Hôm nay</span>
                        <span
                          className={`tabular-nums font-semibold ${
                            done ? 'text-status-success' : 'text-ink-secondary'
                          }`}
                        >
                          {Math.min(used, rule.maxCount)} / {rule.maxCount} lượt
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                        <div
                          className={`h-full rounded-full ${
                            done ? 'bg-status-success' : 'bg-accent-600'
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round((used / rule.maxCount) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {activeDrawer === 'presets' && (
          <section className="card p-4 sm:p-5 space-y-4 animate-fade-in">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-accent-600" />
                <div>
                  <h2 className="text-base font-bold text-ink">
                    Bộ trang bị đã lưu ({wallet.presets.length}/{MAX_LOADOUT_PRESETS})
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Lưu tổ hợp danh hiệu, huy hiệu, hiệu ứng, chủ đề yêu thích và chuyển đổi chỉ
                    với 1 chạm.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer('none')}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                aria-label="Đóng bộ trang bị"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSavePresetSubmit}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                maxLength={48}
                placeholder="Đặt tên bộ trang bị hiện tại (VD: Ôn thi đêm, Lễ hội Tết...)"
                className="input flex-1 min-h-[44px]"
              />
              <button
                type="submit"
                disabled={
                  !presetNameInput.trim() || wallet.presets.length >= MAX_LOADOUT_PRESETS
                }
                className="btn-accent min-h-[44px] shrink-0 px-4 text-xs font-semibold"
              >
                <BookmarkPlus className="h-4 w-4" />
                Lưu bộ hiện tại
              </button>
            </form>

            {wallet.presets.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface-muted/40 py-6 text-center text-xs text-ink-muted">
                Chưa có bộ trang bị nào. Phối đồ theo ý thích rồi lưu lại tại đây!
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {wallet.presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/40 p-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarRenderer
                        avatarId={preset.equipped.avatar}
                        frameId={preset.equipped.avatar_frame}
                        customAvatarUrl={preset.equipped.custom_avatar_url}
                        size={46}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-ink">{preset.name}</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          {preset.equipped.badge && (
                            <BadgeRenderer badgeId={preset.equipped.badge} size={18} />
                          )}
                          {preset.equipped.title && (
                            <TitleRenderer
                              titleId={preset.equipped.title}
                              size="xs"
                              showIcon={false}
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs font-semibold"
                      >
                        Dùng
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePreset(preset.id)}
                        aria-label={`Xóa bộ ${preset.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-status-danger/10 hover:text-status-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeDrawer === 'ledger' && (
          <section className="card p-4 sm:p-5 space-y-3.5 animate-fade-in">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-accent-600" />
                <div>
                  <h2 className="text-base font-bold text-ink">Lịch sử giao dịch MetaLearn Coin</h2>
                  <p className="text-xs text-ink-muted">
                    Tự động lưu ngoại tuyến và đồng bộ đám mây khi trực tuyến.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    setRefreshingLedger(true);
                    try {
                      await refreshWallet();
                    } finally {
                      setRefreshingLedger(false);
                    }
                  }}
                  disabled={refreshingLedger}
                  className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingLedger ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer('none')}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                  aria-label="Đóng lịch sử giao dịch"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {ledger.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface-muted/40 py-6 text-center text-xs text-ink-muted">
                Chưa có giao dịch nào. Hãy điểm danh hôm nay để nhận những đồng MetaLearn Coin đầu
                tiên!
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-line rounded-xl border border-line">
                {ledger.slice(0, 40).map((entry) => {
                  const positive = entry.amount >= 0;
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-surface-muted/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">
                          {getLedgerReasonLabel(entry.reason, entry.metadata)}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {formatLedgerTime(entry.created_at, entry.created_at_ms)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={`tabular-nums font-bold ${
                            positive ? 'text-status-success' : 'text-status-danger'
                          }`}
                        >
                          {positive ? '+' : ''}
                          {entry.amount.toLocaleString('vi-VN')} MLC
                        </p>
                        <p className="tabular-nums text-[10px] text-ink-muted">
                          Còn {entry.balance_after.toLocaleString('vi-VN')} MLC
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeDrawer === 'effects' && (
          <section className="card p-4 sm:p-5 space-y-4 animate-fade-in">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-5 w-5 text-accent-600" />
                <div>
                  <h2 className="text-base font-bold text-ink">
                    Điều khiển hiệu ứng & Âm thanh trực tiếp
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Bật/tắt độc lập từng lớp hiệu ứng hoặc điều chỉnh cường độ cho thiết bị của bạn.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer('none')}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                aria-label="Đóng điều khiển hiệu ứng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {EFFECT_TOGGLE_ITEMS.map((item) => {
                const enabled = effectToggles[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => updateEffectToggles({ [item.key]: !enabled })}
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      enabled
                        ? 'border-accent-500/60 bg-accent-600/10 text-ink'
                        : 'border-line bg-surface-muted/50 text-ink-muted'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        enabled
                          ? 'bg-accent-600 text-white'
                          : 'bg-line-strong/40 text-ink-muted'
                      }`}
                    >
                      {enabled ? 'Bật' : 'Tắt'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-ink-secondary">Cường độ hiệu ứng</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {INTENSITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEffectIntensity(opt.id)}
                      className={`min-h-[40px] rounded-lg border text-xs font-semibold transition-colors ${
                        effectIntensity === opt.id
                          ? 'border-accent-500 bg-accent-600 text-white'
                          : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-ink-secondary">
                  <span>Âm lượng tổng</span>
                  <button
                    type="button"
                    onClick={() => setSoundMuted(!soundMuted)}
                    className="inline-flex items-center gap-1 text-accent-600 hover:underline"
                  >
                    {soundMuted ? (
                      <>
                        <VolumeX className="h-3.5 w-3.5" /> Đang tắt tiếng
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" /> {Math.round(masterVolume * 100)}%
                      </>
                    )}
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundMuted ? 0 : masterVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setMasterVolume(v);
                    if (v > 0 && soundMuted) setSoundMuted(false);
                  }}
                  aria-label="Âm lượng tổng"
                  className="w-full accent-accent-600 cursor-pointer"
                />
              </div>
            </div>
          </section>
        )}

        {/* ================================================================
            CATEGORY TABS
           ================================================================ */}
        <section className="space-y-3">
          <div
            data-tour-id="shop-categories"
            role="tablist"
            aria-label="Danh mục Cửa hàng MetaLearn"
            className="flex items-center gap-2 overflow-x-auto pb-1.5 lg:flex-wrap lg:overflow-visible"
          >
            {SHOP_CATEGORY_LIST.map((cat) => {
              const Icon = CATEGORY_ICON_MAP[cat.id];
              const active = activeTab === cat.id;
              const count = CATALOG_BY_CATEGORY[cat.id].length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectTab(cat.id)}
                  className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                    active
                      ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                      : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-surface-muted text-ink-muted'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}

            {/* Themes Store Tab */}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'themes'}
              onClick={() => handleSelectTab('themes')}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'themes'
                  ? 'border-amber-500 bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300'
              }`}
            >
              <Palette className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Chủ đề Giao diện</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  activeTab === 'themes'
                    ? 'bg-white/25 text-white'
                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {THEME_CATALOG.length}
              </span>
            </button>

            {/* v3.0 Extended Categories: Pets, Focus BGM, Banners, Chat Bubbles, Stickers, Animated Themes */}
            {V3_SHOP_CATEGORY_LIST.map((cat) => {
              const Icon = V3_CATEGORY_ICON_MAP[cat.id];
              const active = activeTab === cat.id;
              const count = V3_CATALOG_BY_CATEGORY[cat.id].length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectTab(cat.id)}
                  className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                    active
                      ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                      : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-surface-muted text-ink-muted'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}

            {/* Special Shop Tabs: Mystery Box, Utilities, Giftcode, Audio Studio */}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'mystery'}
              onClick={() => handleSelectTab('mystery')}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'mystery'
                  ? 'border-fuchsia-600 bg-fuchsia-600 text-white shadow-sm'
                  : 'border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-700 hover:bg-fuchsia-500/20 dark:text-fuchsia-300'
              }`}
            >
              <PackageOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Rương Kho báu</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'utilities'}
              onClick={() => handleSelectTab('utilities')}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'utilities'
                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
              }`}
            >
              <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Tiện ích MLC</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'giftcode'}
              onClick={() => handleSelectTab('giftcode')}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'giftcode'
                  ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
              }`}
            >
              <Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nhập Giftcode</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'audio_studio'}
              onClick={() => handleSelectTab('audio_studio')}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'audio_studio'
                  ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
              }`}
            >
              <Music2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Phòng Âm thanh</span>
            </button>

            {/* All Items Virtualized Tab */}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'all'}
              onClick={() => handleSelectTab('all')}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'all'
                  ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                  : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted hover:text-ink'
              }`}
            >
              <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Tất cả vật phẩm</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  activeTab === 'all' ? 'bg-white/20 text-white' : 'bg-surface-muted text-ink-muted'
                }`}
              >
                {ALL_SHOP_ITEMS.length}
              </span>
            </button>
          </div>

          {/* ================================================================
              FAST FILTER BAR (Vietnamese Diacritic-Insensitive Search + Filters)
             ================================================================ */}
          {!isSpecialTab(activeTab) && (
          <div className="card p-3 sm:p-3.5 space-y-3">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              {/* Search */}
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === 'themes'
                      ? 'Tìm chủ đề giao diện (VD: cyberpunk, tet, sakura, nord...)'
                      : 'Tìm vật phẩm không cần dấu (VD: phao hoa, anh dao, pha le...)'
                  }
                  className="input min-h-[42px] pl-9 pr-8"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Filter Dropdowns */}
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                {activeTab !== 'themes' ? (
                  <select
                    value={rarityFilter}
                    onChange={(e) => setRarityFilter(e.target.value as 'all' | Rarity)}
                    aria-label="Lọc theo độ hiếm"
                    className="input min-h-[42px] w-full sm:w-auto text-xs"
                  >
                    {RARITY_FILTER_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={themeCatFilter}
                    onChange={(e) => setThemeCatFilter(e.target.value as 'all' | ThemeCategory)}
                    aria-label="Lọc theo nhóm chủ đề"
                    className="input min-h-[42px] w-full sm:w-auto text-xs"
                  >
                    <option value="all">Tất cả nhóm chủ đề</option>
                    {(Object.keys(THEME_CATEGORY_LABELS) as ThemeCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {THEME_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={ownershipFilter}
                  onChange={(e) => setOwnershipFilter(e.target.value as OwnershipFilter)}
                  aria-label="Lọc theo trạng thái sở hữu"
                  className="input min-h-[42px] w-full sm:w-auto text-xs"
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="unowned">Chưa sở hữu</option>
                  <option value="owned">Đã sở hữu</option>
                  <option value="equipped">Đang dùng</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sắp xếp"
                  className="input col-span-2 min-h-[42px] w-full sm:w-auto text-xs"
                >
                  <option value="default">Sắp xếp: Mặc định</option>
                  <option value="price_asc">Giá tăng dần</option>
                  <option value="price_desc">Giá giảm dần</option>
                  {activeTab !== 'themes' && (
                    <>
                      <option value="rarity_desc">Độ hiếm: Cao → Thấp</option>
                      <option value="rarity_asc">Độ hiếm: Thấp → Cao</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            {/* Category Context Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">
                  {activeTab === 'themes'
                    ? `Hiển thị ${filteredThemes.length} / ${THEME_CATALOG.length} chủ đề`
                    : isV3Category(activeTab)
                    ? `Hiển thị ${filteredV3Items.length} vật phẩm`
                    : `Hiển thị ${filteredShopItems.length.toLocaleString('vi-VN')} vật phẩm`}
                </span>
                {activeSingleCategory && (
                  <span className="hidden sm:inline">
                    — {CATEGORY_META[activeSingleCategory].description}
                  </span>
                )}
                {isV3Category(activeTab) && (
                  <span className="hidden sm:inline">
                    — {V3_CATEGORY_META[activeTab].description}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {activeSingleCategory && activeSingleSlotEquipped && (
                  <button
                    type="button"
                    onClick={() => unequipCategory(activeSingleCategory)}
                    className="text-xs font-medium text-ink-secondary hover:text-status-danger"
                  >
                    Gỡ trang bị mục này
                  </button>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-accent-600 hover:underline"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Đặt lại bộ lọc
                  </button>
                )}
              </div>
            </div>
          </div>
          )}
        </section>

        {/* ================================================================
            CONTENT GRID: SPECIAL TABS, V3 CATEGORIES, THEMES, OR CORE ITEMS
           ================================================================ */}
        {activeTab === 'mystery' ? (
          <ShopExtrasPanel mode="mystery" />
        ) : activeTab === 'utilities' ? (
          <ShopExtrasPanel mode="utilities" />
        ) : activeTab === 'giftcode' ? (
          <ShopExtrasPanel mode="giftcode" />
        ) : activeTab === 'audio_studio' ? (
          <GlobalAudioPlayer onNavigateToShopBgm={() => handleSelectTab('bgm_packs')} />
        ) : isV3Category(activeTab) ? (
          <div className="space-y-4">
            {activeTab === 'pets' && <StudyPetWidget variant="full" />}
            {filteredV3Items.length === 0 ? (
              <div className="card p-10 text-center space-y-2">
                <ShoppingBag className="mx-auto h-10 w-10 text-ink-muted" />
                <p className="text-sm font-semibold text-ink">Không tìm thấy vật phẩm phù hợp</p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="btn-secondary mx-auto mt-2 text-xs"
                >
                  Đặt lại bộ lọc
                </button>
              </div>
            ) : (
              <section
                aria-label={V3_CATEGORY_META[activeTab].label}
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              >
                {filteredV3Items.map((item) => (
                  <V3ShopItemCard
                    key={item.id}
                    item={item}
                    owned={item.price === 0 || isOwned(item.id)}
                    equipped={isV3ItemEquipped(item)}
                    isPreviewing={previewBannerItem?.id === item.id || previewAnimatedThemeId === item.id}
                    isPlayingBgm={
                      item.category === 'bgm_packs' &&
                      audio?.sourceMode === 'bgm' &&
                      audio.activeBgmPackId === item.id &&
                      audio.isPlaying
                    }
                    onBuy={(target) => handleBuyV3Item(target, false)}
                    onEquip={handleEquipV3Item}
                    onPreview={handlePreviewV3Item}
                  />
                ))}
              </section>
            )}
          </div>
        ) : activeTab === 'themes' ? (
          filteredThemes.length === 0 ? (
            <div className="card p-10 text-center space-y-2">
              <Palette className="mx-auto h-10 w-10 text-ink-muted" />
              <p className="text-sm font-semibold text-ink">Không tìm thấy chủ đề phù hợp</p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn-secondary mx-auto mt-2 text-xs"
              >
                Đặt lại bộ lọc
              </button>
            </div>
          ) : (
            <section
              aria-label="Kho Chủ đề Giao diện"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {filteredThemes.map((t) => {
                const owned = isThemeOwned(t.id);
                const isPreviewing = previewTheme === t.id;
                const isEquippedTheme = persistedTheme === t.id && !isPreviewing;
                const [bgSwatch, surfaceSwatch, accentSwatch] = t.swatches;

                return (
                  <article
                    key={t.id}
                    className={`card flex flex-col justify-between p-3.5 transition-all ${
                      isPreviewing
                        ? 'ring-2 ring-accent-500 shadow-lg'
                        : isEquippedTheme
                        ? 'ring-2 ring-status-success/80'
                        : 'hover:border-line-strong'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Header Badges */}
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="badge-neutral text-[10px]">
                          {THEME_CATEGORY_LABELS[t.category]}
                        </span>
                        <div className="flex items-center gap-1">
                          {t.free && (
                            <span className="rounded-full bg-status-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-status-success">
                              Miễn phí
                            </span>
                          )}
                          <span className="rounded-full border border-line bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                            {t.isDark ? 'Tối' : 'Sáng'}
                          </span>
                        </div>
                      </div>

                      {/* Mini App UI Preview Swatch */}
                      <div
                        className="relative h-24 w-full overflow-hidden rounded-xl border border-black/10 p-2.5 shadow-inner"
                        style={{ backgroundColor: bgSwatch }}
                      >
                        <div className="flex h-full gap-2">
                          <div
                            className="w-8 rounded-md border border-black/10 p-1 flex flex-col gap-1"
                            style={{ backgroundColor: surfaceSwatch }}
                          >
                            <span
                              className="h-2 w-full rounded-sm"
                              style={{ backgroundColor: accentSwatch }}
                            />
                            <span className="h-1.5 w-4/5 rounded-sm bg-current opacity-20" />
                            <span className="h-1.5 w-3/5 rounded-sm bg-current opacity-15" />
                          </div>
                          <div
                            className="flex-1 rounded-md border border-black/10 p-2 flex flex-col justify-between"
                            style={{ backgroundColor: surfaceSwatch }}
                          >
                            <div className="space-y-1">
                              <div
                                className="h-2 w-2/3 rounded-full"
                                style={{ backgroundColor: accentSwatch, opacity: 0.85 }}
                              />
                              <div className="h-1.5 w-full rounded-full bg-black/15 dark:bg-white/15" />
                            </div>
                            <div className="flex items-center justify-between">
                              <div className="flex gap-1">
                                {t.swatches.map((hex, i) => (
                                  <span
                                    key={i}
                                    className="h-3.5 w-3.5 rounded-full border border-white/60 shadow-sm"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                              <span
                                className="rounded px-2 py-0.5 text-[9px] font-bold text-white"
                                style={{ backgroundColor: accentSwatch }}
                              >
                                Nút
                              </span>
                            </div>
                          </div>
                        </div>

                        {!owned && (
                          <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                            <Lock className="h-3 w-3" />
                          </span>
                        )}
                      </div>

                      {/* Theme Name & Description */}
                      <div>
                        <h3 className="truncate text-sm font-bold text-ink" title={t.label}>
                          {t.label}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-muted">
                          {t.description}
                        </p>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="mt-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePreviewTheme(t)}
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
                            <span>Xem thử</span>
                          </>
                        )}
                      </button>

                      {isEquippedTheme ? (
                        <span className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-status-success/35 bg-status-success/10 px-3 text-xs font-bold text-status-success">
                          <Check className="h-3.5 w-3.5" />
                          Đang dùng
                        </span>
                      ) : owned ? (
                        <button
                          type="button"
                          onClick={() => handleApplyTheme(t)}
                          className="btn-secondary min-h-[38px] flex-1 px-3 py-1.5 text-xs font-semibold"
                        >
                          Áp dụng
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleBuyTheme(t, true)}
                          className="btn-accent min-h-[38px] flex-1 px-3 py-1.5 text-xs font-semibold"
                        >
                          <Coins className="h-3.5 w-3.5" />
                          <span>Mua · {t.coinPrice.toLocaleString('vi-VN')} MLC</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          )
        ) : filteredShopItems.length === 0 ? (
          <div className="card p-10 text-center space-y-2">
            <ShoppingBag className="mx-auto h-10 w-10 text-ink-muted" />
            <p className="text-sm font-semibold text-ink">
              Không tìm thấy vật phẩm phù hợp bộ lọc hiện tại
            </p>
            <p className="text-xs text-ink-muted">
              Hãy thử từ khóa khác hoặc đặt lại bộ lọc để xem toàn bộ kho vật phẩm.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="btn-secondary mx-auto mt-2 text-xs"
            >
              Đặt lại bộ lọc
            </button>
          </div>
        ) : (
          <section aria-label="Danh sách vật phẩm cửa hàng">
            <VirtualizedShopGrid items={filteredShopItems} renderCard={renderShopCard} />
          </section>
        )}
      </div>

      {/* ================================================================
          STICKY FLOATING LIVE PREVIEW BANNER
         ================================================================ */}
      {previewBannerItem && (
        <div
          role="region"
          aria-label="Thanh xem thử trực tiếp"
          className="fixed inset-x-3 bottom-20 z-[75] mx-auto max-w-2xl rounded-2xl border border-accent-500/60 bg-surface/95 p-3 shadow-2xl shadow-black/25 backdrop-blur-md animate-sheet-up lg:bottom-5"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-600/15 text-accent-600">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-600">
                  Đang dùng thử · {previewBannerItem.categoryLabel}
                  {previewBannerItem.kind === 'theme' && previewSecondsLeft !== null && (
                    <span className="ml-1.5 inline-flex items-center rounded-full bg-accent-600/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-accent-600">
                      Còn {previewSecondsLeft}s
                    </span>
                  )}
                </p>
                <p className="truncate text-sm font-bold text-ink">
                  {previewBannerItem.name}
                  {!previewBannerItem.owned && previewBannerItem.price > 0 && (
                    <span className="ml-2 text-xs font-bold text-amber-600 dark:text-amber-400">
                      ({previewBannerItem.price.toLocaleString('vi-VN')} MLC)
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {previewBannerItem.category === 'task_effects' && (
                <button
                  type="button"
                  onClick={() => dispatchTaskEffect(previewBannerItem.id)}
                  className="btn-secondary min-h-[40px] px-3 py-1.5 text-xs font-semibold"
                >
                  <Play className="h-3.5 w-3.5" />
                  Phát lại
                </button>
              )}

              {!previewBannerItem.owned ? (
                <button
                  type="button"
                  onClick={() => {
                    if (previewBannerItem.kind === 'theme') {
                      const meta = THEME_CATALOG.find((t) => t.id === previewBannerItem.id);
                      if (meta) handleBuyTheme(meta, true);
                    } else if (previewBannerItem.kind === 'v3') {
                      const v3Item = ALL_V3_EXTENSION_ITEMS.find((i) => i.id === previewBannerItem.id);
                      if (v3Item) handleBuyV3Item(v3Item, true);
                    } else {
                      const item = ALL_SHOP_ITEMS.find((i) => i.id === previewBannerItem.id);
                      if (item) handleBuyShopItem(item, true);
                    }
                  }}
                  className="btn-accent min-h-[40px] px-3.5 py-1.5 text-xs font-bold"
                >
                  <Coins className="h-3.5 w-3.5" />
                  Mua & Trang bị ngay ({previewBannerItem.price.toLocaleString('vi-VN')} MLC)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (previewBannerItem.kind === 'theme') {
                      const meta = THEME_CATALOG.find((t) => t.id === previewBannerItem.id);
                      if (meta) handleApplyTheme(meta);
                    } else if (previewBannerItem.kind === 'v3') {
                      const v3Item = ALL_V3_EXTENSION_ITEMS.find((i) => i.id === previewBannerItem.id);
                      if (v3Item) handleEquipV3Item(v3Item);
                    } else {
                      const item = ALL_SHOP_ITEMS.find((i) => i.id === previewBannerItem.id);
                      if (item) handleEquipShopItem(item);
                    }
                  }}
                  className="btn-accent min-h-[40px] px-3.5 py-1.5 text-xs font-bold"
                >
                  <Check className="h-3.5 w-3.5" />
                  Trang bị ngay
                </button>
              )}

              <button
                type="button"
                onClick={clearAllPreviews}
                className="btn-secondary min-h-[40px] px-3 py-1.5 text-xs font-semibold"
              >
                <X className="h-3.5 w-3.5" />
                Dừng xem thử
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RAM-only live preview for Animated Theme Overlays */}
      {previewAnimatedThemeId && (
        <AnimatedThemeCanvas
          animatedThemeId={previewAnimatedThemeId}
          reduceMotion={settings.reduceMotion}
          lowSpecMode={settings.lowSpecMode}
          intensity={effectIntensity}
        />
      )}

      {/* Custom Avatar Upload & Circular Crop Modal */}
      <AvatarCropModal
        open={cropModalOpen}
        onClose={() => setCropModalOpen(false)}
        onSave={(dataUrl) => setCustomAvatarUrl(dataUrl)}
        currentAvatarUrl={wallet.equipped.custom_avatar_url}
        currentAvatarId={wallet.equipped.avatar}
        activeFrameId={wallet.equipped.avatar_frame}
        onRemoveCustomAvatar={() => setCustomAvatarUrl(null)}
      />
    </Layout>
  );
}

export default ShopPage;
