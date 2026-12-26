import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowUpCircle,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Crown,
  Eye,
  EyeOff,
  Gem,
  Heart,
  Image as ImageIcon,
  Layers,
  Lock,
  MessageSquare,
  MousePointerClick,
  Music2,
  PackageOpen,
  Palette,
  PartyPopper,
  Pencil,
  RotateCcw,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Ticket,
  Trash2,
  UserCircle2,
  Volume2,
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
  V3_CATALOG_BY_CATEGORY,
  V3_CATEGORY_META,
  type AnyV3ExtensionItem,
  type V3ExtensionCategoryId,
} from '@/catalog';
import {
  SHOP_MEGA_GROUPS,
  STYLE_TAG_LABELS,
  STYLE_TAG_LIST,
  SUB_TAB_TO_MEGA,
  inferStyleTagFromText,
  type MegaGroupId,
  type Phase2ExpansionItem,
  type ShopSubTabId,
  type StyleTagId,
} from '@/catalog/shopTaxonomy';
import { loadPhase2ExpansionItems } from '@/catalog/phase2ExpansionLoader';
import type { AnyShopItem, Rarity, ShopCategoryId } from '@/catalog/types';
import { Layout } from '@/components/Layout';
import { PaginationBar } from '@/components/PaginationBar';
import { GlobalAudioPlayer } from '@/components/audio/GlobalAudioPlayer';
import { ShopExtrasPanel } from '@/components/shop/ShopExtrasPanel';
import { ExamRoomShopAndLedgerPanel } from '@/components/shop/ExamRoomShopAndLedgerPanel';
import { StudyPetWidget } from '@/components/shop/StudyPetWidget';
import { V3ShopItemCard } from '@/components/shop/V3ShopItemCard';
import { Phase2ExpansionCard } from '@/components/shop/Phase2ExpansionCard';
import { useAudioOptional } from '@/contexts/AudioContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  MAX_NEW_LOADOUT_PRESETS,
  useEconomy,
  useRollingNumber,
} from '@/contexts/EconomyContext';
import { THEME_CATALOG, useTheme, type ThemeMeta } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { AvatarRenderer, BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { previewCustomSynthVoice, previewSoundPack } from '@/effects/soundEngine';
import { dispatchTaskEffect } from '@/effects/canvasEngine';
import { AnimatedThemeCanvas } from '@/effects/AnimatedThemeCanvas';
import { usePagination } from '@/hooks/usePagination';
import { useInViewport } from '@/hooks/useInViewport';
import { formatCompactNumber, formatExactNumber } from '@/lib/format';
import { searchCatalogItemsWorker } from '@/lib/wasm';
import { getWeeklyShopRotation, upgradeCosmeticTier } from '@/lib/api';
import { EconomyInfoModal } from '@/components/EconomyInfoModal';

type ShopRotationData = Awaited<ReturnType<typeof getWeeklyShopRotation>>;

const MAX_SHOP_PRESETS = MAX_NEW_LOADOUT_PRESETS;

const MEGA_ICON: Record<MegaGroupId, React.ComponentType<{ className?: string }>> = {
  profile_identity: UserCircle2,
  effects_fx: Sparkles,
  spaces_bg: Palette,
  audio_focus: Music2,
  social_chat: MessageSquare,
  treasures_utils: PackageOpen,
};

const SUBTAB_LABELS: Record<ShopSubTabId, string> = {
  avatars: 'Ảnh đại diện',
  avatar_frames: 'Khung đại diện',
  banners: 'Ảnh bìa hồ sơ',
  titles: 'Danh hiệu',
  badges: 'Huy hiệu',
  pets: 'Thú cưng học tập',
  ui_effects: 'Hiệu ứng giao diện',
  animated_themes: 'Hiệu ứng nền chủ đề',
  cursor_trails: 'Vệt con trỏ',
  click_effects: 'Hiệu ứng bấm chạm',
  task_effects: 'Hiệu ứng hoàn thành',
  themes: 'Chủ đề giao diện',
  backgrounds: 'Hình nền động',
  bgm_packs: 'Nhạc nền tập trung',
  sound_packs: 'Gói âm thanh',
  audio_studio: 'Phòng âm thanh',
  chat_bubbles: 'Khung tin nhắn',
  stickers: 'Bộ nhãn dán',
  mystery: 'Rương kho báu',
  utilities: 'Tiện ích hỗ trợ',
  giftcode: 'Nhập Giftcode',
};

const SUBTAB_ICON: Record<ShopSubTabId, React.ComponentType<{ className?: string }>> = {
  avatars: UserCircle2,
  avatar_frames: Shield,
  banners: ImageIcon,
  titles: Crown,
  badges: Shield,
  pets: Heart,
  ui_effects: Sparkles,
  animated_themes: Sparkles,
  cursor_trails: Wand2,
  click_effects: MousePointerClick,
  task_effects: PartyPopper,
  themes: Palette,
  backgrounds: ImageIcon,
  bgm_packs: Music2,
  sound_packs: Volume2,
  audio_studio: Music2,
  chat_bubbles: MessageSquare,
  stickers: MessageSquare,
  mystery: PackageOpen,
  utilities: Zap,
  giftcode: Ticket,
};

type UnifiedEntry =
  | { kind: 'core'; id: string; category: string; name: string; description: string; rarity: Rarity; price: number; style: StyleTagId; item: AnyShopItem }
  | { kind: 'v3'; id: string; category: string; name: string; description: string; rarity: Rarity; price: number; style: StyleTagId; item: AnyV3ExtensionItem }
  | { kind: 'theme'; id: string; category: 'themes'; name: string; description: string; rarity: Rarity; price: number; style: StyleTagId; item: ThemeMeta }
  | { kind: 'expansion'; id: string; category: string; name: string; description: string; rarity: Rarity; price: number; style: StyleTagId; item: Phase2ExpansionItem };

type OwnershipFilter = 'all' | 'owned' | 'unowned' | 'equipped';
type SortOption = 'popular' | 'price_asc' | 'price_desc' | 'newest';

function resolveInitialSubTab(rawTab: string | null, rawMega?: string | null): ShopSubTabId {
  if (rawTab) {
    const cleaned = rawTab.trim().toLowerCase();
    if (cleaned in SUBTAB_LABELS) return cleaned as ShopSubTabId;
    if (cleaned === 'theme') return 'themes';
  }
  if (rawMega) {
    const cleanedMega = rawMega.trim().toLowerCase() as MegaGroupId;
    const group = SHOP_MEGA_GROUPS.find((g) => g.id === cleanedMega);
    if (group) return group.defaultSubTab;
  }
  return 'avatars';
}

function isV3Cat(tab: ShopSubTabId): tab is V3ExtensionCategoryId {
  return tab in V3_CATEGORY_META;
}

const CoreShopCard: React.FC<{
  item: AnyShopItem;
  owned: boolean;
  equipped: boolean;
  isPreviewing: boolean;
  reduceMotion: boolean;
  cosmeticTier?: number;
  upgradingTier?: boolean;
  heroAvatarId?: string | null;
  heroFrameId?: string | null;
  onBuy: () => void;
  onEquip: () => void;
  onPreview: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onPlayAudio?: () => void;
  onUpgradeTier?: () => void;
}> = ({
  item,
  owned,
  equipped,
  isPreviewing,
  reduceMotion,
  cosmeticTier = 1,
  upgradingTier = false,
  heroAvatarId,
  heroFrameId,
  onBuy,
  onEquip,
  onPreview,
  onPlayAudio,
  onUpgradeTier,
}) => {
  const { ref, inView } = useInViewport<HTMLElement>();
  const rarityMeta = RARITY_META[item.rarity];
  const isAudio = item.category === 'sound_packs';
  const canUpgradeTier =
    owned &&
    (item.category === 'avatar_frames' || item.category === 'ui_effects') &&
    cosmeticTier < 3 &&
    Boolean(onUpgradeTier);

  return (
    <article
      ref={ref}
      className={`card ${reduceMotion ? '' : 'ml-card-3d-tilt'} flex flex-col justify-between p-3.5 transition-all ${
        isPreviewing
          ? 'ring-2 ring-accent-500 shadow-lg'
          : equipped
          ? 'ring-2 ring-status-success/80'
          : 'hover:border-line-strong'
      }`}
      style={{
        borderColor: isPreviewing ? undefined : rarityMeta.borderColor,
      }}
    >
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
              style={{ backgroundColor: rarityMeta.bgTint, color: rarityMeta.color }}
            >
              {rarityMeta.label}
            </span>
            {owned && cosmeticTier >= 2 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-white ${
                  cosmeticTier >= 3 ? 'ml-tier-badge-3' : 'ml-tier-badge-2'
                }`}
              >
                Bậc {cosmeticTier}
              </span>
            )}
          </div>
          {item.price === 0 && (
            <span className="rounded-full bg-status-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-status-success">
              Miễn phí
            </span>
          )}
        </div>

        <div className="flex h-24 w-full items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-muted/40 p-2">
          {item.category === 'avatars' ? (
            <AvatarRenderer avatarId={item.id} size={74} showFrame={false} alt={item.name} />
          ) : item.category === 'avatar_frames' ? (
            <AvatarRenderer
              avatarId={heroAvatarId}
              frameId={item.id}
              size={74}
              showFrame={inView && !reduceMotion}
              alt={item.name}
            />
          ) : item.category === 'badges' ? (
            <BadgeRenderer badgeId={item.id} size={56} />
          ) : item.category === 'titles' ? (
            <TitleRenderer titleId={item.id} size="md" />
          ) : item.category === 'sound_packs' ? (
            <div className="flex flex-col items-center gap-1.5 text-center">
              <Volume2 className={`h-7 w-7 text-accent-600 ${inView && isPreviewing && !reduceMotion ? 'animate-pulse' : ''}`} />
              <span className="text-[11px] font-semibold text-ink-secondary">Âm thanh tổng hợp</span>
            </div>
          ) : item.category === 'backgrounds' && 'palette' in item.config ? (
            <div
              className="h-full w-full rounded-lg"
              style={{
                background: `linear-gradient(135deg, ${item.config.palette[0]}, ${item.config.palette[1]}, ${item.config.palette[2]})`,
              }}
            />
          ) : 'colors' in item.config && Array.isArray(item.config.colors) ? (
            <div
              className="flex h-full w-full items-center justify-center rounded-lg"
              style={{
                background: `radial-gradient(circle at 35% 35%, ${item.config.colors[0]}88, transparent 60%), linear-gradient(135deg, #0b1120, ${item.config.colors[1] || item.config.colors[0]}55)`,
              }}
            >
              <Sparkles className="h-6 w-6 text-white/90" />
            </div>
          ) : 'primary' in item.config ? (
            <div
              className="flex h-full w-full items-center justify-center rounded-lg border-2"
              style={{
                borderColor: String(item.config.primary),
                background: `linear-gradient(135deg, ${String(item.config.primary)}22, ${String(item.config.secondary || item.config.primary)}22)`,
              }}
            >
              <span
                className="rounded-md px-2.5 py-1 text-[10px] font-bold text-white"
                style={{ backgroundColor: String(item.config.primary) }}
              >
                Nút UI
              </span>
            </div>
          ) : (
            <Sparkles className="h-7 w-7 text-accent-600" />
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

      <div className="mt-3 space-y-1.5">
        <div className="flex items-center gap-1.5">
          {isAudio && onPlayAudio ? (
            <button
              type="button"
              onClick={onPlayAudio}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-muted/70 px-2.5 text-[11px] font-semibold text-ink-secondary hover:bg-surface-muted hover:text-ink"
            >
              <Volume2 className="h-3.5 w-3.5 text-accent-600" />
              <span>Nghe</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onPreview}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors ${
                isPreviewing
                  ? 'border-accent-500 bg-accent-600/15 text-accent-600'
                  : 'border-line bg-surface-muted/70 text-ink-secondary hover:bg-surface-muted hover:text-ink'
              }`}
            >
              {isPreviewing ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{isPreviewing ? 'Đang thử' : 'Thử'}</span>
            </button>
          )}

          {equipped ? (
            <span className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-status-success/35 bg-status-success/10 px-2.5 text-xs font-bold text-status-success">
              <Check className="h-3.5 w-3.5" />
              Đang dùng
            </span>
          ) : owned ? (
            <button
              type="button"
              onClick={onEquip}
              className="btn-secondary min-h-[38px] flex-1 px-2.5 py-1.5 text-xs font-semibold"
            >
              Trang bị
            </button>
          ) : (
            <button
              type="button"
              onClick={onBuy}
              className="btn-accent min-h-[38px] flex-1 px-2.5 py-1.5 text-xs font-semibold"
            >
              <Coins className="h-3.5 w-3.5" />
              <span className="tabular-nums">{item.price.toLocaleString('vi-VN')}</span>
            </button>
          )}
        </div>
        {canUpgradeTier && (
          <button
            type="button"
            disabled={upgradingTier}
            onClick={onUpgradeTier}
            className="inline-flex min-h-[32px] w-full items-center justify-center gap-1.5 rounded-lg border border-fuchsia-500/35 bg-fuchsia-500/10 px-2 text-[11px] font-semibold text-fuchsia-700 transition-colors hover:bg-fuchsia-500/20 disabled:opacity-50 dark:text-fuchsia-300"
            title={`Nâng cấp lên Bậc ${cosmeticTier + 1} để mở khóa hào quang đặc biệt`}
          >
            <ArrowUpCircle className="h-3.5 w-3.5" />
            {upgradingTier
              ? 'Đang nâng cấp...'
              : cosmeticTier === 1
              ? 'Nâng Bậc 2 · 350 MLC + 3 MLG'
              : 'Nâng Bậc 3 · 900 MLC + 8 MLG'}
          </button>
        )}
      </div>
    </article>
  );
};

export function ShopPage() {
  const { user } = useAuth();
  const audio = useAudioOptional();
  const toast = useToast();
  const {
    effectiveReducedMotion,
    persistedTheme,
    persistedCustomThemeId,
    previewTheme,
    previewCustomThemeId,
    startThemePreview,
    stopThemePreview,
  } = useTheme();
  const {
    wallet,
    checkedInToday,
    nextCheckinReward,
    dailyCheckin,
    isOwned,
    isThemeOwned,
    isEquipped,
    purchaseItem,
    purchaseTheme,
    equipItem,
    equipV3Slot,
    setEquippedStickers,
    syncPresetsFromServer,
    savePreset,
    renamePreset,
    applyPreset,
    deletePreset,
    setPreviewOverride,
    effectToggles,
    effectIntensity,
    refreshWallet,
  } = useEconomy();

  const [economyModalOpen, setEconomyModalOpen] = useState(false);
  const [rotation, setRotation] = useState<ShopRotationData | null>(null);
  const [upgradingItemId, setUpgradingItemId] = useState<string | null>(null);
  const [virtualMode, setVirtualMode] = useState(false);
  const megaTabsRef = useRef<HTMLDivElement | null>(null);
  const virtualGridRef = useRef<HTMLDivElement | null>(null);

  const rollingBalance = useRollingNumber(wallet.balance, 420);
  const [searchParams, setSearchParams] = useSearchParams();

  const urlTabParam = searchParams.get('tab');
  const urlMegaParam = searchParams.get('mega');
  const urlQueryParam = searchParams.get('q') || '';

  const activeSubTab = resolveInitialSubTab(urlTabParam, urlMegaParam);
  const activeMegaGroup: MegaGroupId = SUB_TAB_TO_MEGA[activeSubTab];
  const activeMegaMeta = SHOP_MEGA_GROUPS.find((g) => g.id === activeMegaGroup)!;

  // Lazy-loaded Phase 2 expansion catalog (478 distinct items -> grand total 1,080!)
  const [expansionItems, setExpansionItems] = useState<Phase2ExpansionItem[]>([]);
  const [loadingExpansion, setLoadingExpansion] = useState(true);

  useEffect(() => {
    let alive = true;
    void loadPhase2ExpansionItems().then((list) => {
      if (alive) {
        setExpansionItems(list);
        setLoadingExpansion(false);
      }
    });
    void getWeeklyShopRotation()
      .then((rot) => {
        if (alive) setRotation(rot);
      })
      .catch(() => {});
    void syncPresetsFromServer();
    return () => {
      alive = false;
    };
  }, [syncPresetsFromServer]);

  // Multi-dimensional filters (sync ?q= deep links from Ctrl+K global search cleanly on mount & change)
  const [searchQuery, setSearchQuery] = useState(() => urlQueryParam);
  const prevUrlQueryRef = useRef(urlQueryParam);
  useEffect(() => {
    if (urlQueryParam !== prevUrlQueryRef.current) {
      prevUrlQueryRef.current = urlQueryParam;
      setSearchQuery(urlQueryParam);
    }
  }, [urlQueryParam]);
  const [rarityFilter, setRarityFilter] = useState<'all' | Rarity>('all');
  const [styleFilter, setStyleFilter] = useState<'all' | StyleTagId>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('popular');

  // Single heavy live-preview lock (at most 1 WebGL2/3D card active at once)
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [previewAnimatedId, setPreviewAnimatedId] = useState<string | null>(null);
  const [profilePreview, setProfilePreview] = useState<{
    avatar?: string;
    avatar_frame?: string;
    title?: string;
    badge?: string;
  }>({});

  // 5 Loadout Presets UI
  const [presetName, setPresetName] = useState('');
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Async Vietnamese Worker search IDs
  const [workerMatchedIds, setWorkerMatchedIds] = useState<string[] | null>(null);

  const selectSubTab = useCallback(
    (next: ShopSubTabId) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          params.set('tab', next);
          params.delete('mega');
          params.delete('page');
          return params;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const selectMegaGroup = useCallback(
    (groupId: MegaGroupId) => {
      const meta = SHOP_MEGA_GROUPS.find((g) => g.id === groupId);
      if (meta) selectSubTab(meta.defaultSubTab);
    },
    [selectSubTab]
  );

  const clearAllPreviews = useCallback(() => {
    setPreviewOverride(null);
    setProfilePreview({});
    setPreviewItemId(null);
    setPreviewAnimatedId(null);
    stopThemePreview();
  }, [setPreviewOverride, stopThemePreview]);

  useEffect(() => {
    return () => {
      setPreviewOverride(null);
      setPreviewAnimatedId(null);
      stopThemePreview();
    };
  }, [setPreviewOverride, stopThemePreview]);

  // Unified items for the active sub-tab (or full active Mega Group when searching via `?mega=...&q=...`)
  const isMegaWideSearch = Boolean(urlMegaParam && !urlTabParam && searchQuery.trim());

  const rawTabItems = useMemo<UnifiedEntry[]>(() => {
    const targetTabs: ShopSubTabId[] = isMegaWideSearch
      ? activeMegaMeta.subTabs.filter(
          (sub) =>
            sub !== 'mystery' &&
            sub !== 'utilities' &&
            sub !== 'giftcode' &&
            sub !== 'audio_studio'
        )
      : [activeSubTab];

    const out: UnifiedEntry[] = [];
    const seenIds = new Set<string>();

    for (const tab of targetTabs) {
      if (
        tab === 'mystery' ||
        tab === 'utilities' ||
        tab === 'giftcode' ||
        tab === 'audio_studio'
      ) {
        continue;
      }

      if (tab === 'themes') {
        for (const t of THEME_CATALOG) {
          if (seenIds.has(t.id)) continue;
          seenIds.add(t.id);
          out.push({
            kind: 'theme',
            id: t.id,
            category: 'themes',
            name: t.label,
            description: t.description,
            rarity: t.coinPrice >= 500 ? 'legendary' : t.coinPrice >= 350 ? 'epic' : t.free ? 'common' : 'rare',
            price: t.coinPrice,
            style: inferStyleTagFromText(`${t.label} ${t.description}`),
            item: t,
          });
        }
      } else if (isV3Cat(tab)) {
        for (const v of V3_CATALOG_BY_CATEGORY[tab]) {
          if (seenIds.has(v.id)) continue;
          seenIds.add(v.id);
          out.push({
            kind: 'v3',
            id: v.id,
            category: v.category,
            name: v.name,
            description: v.description,
            rarity: v.rarity,
            price: v.price,
            style: inferStyleTagFromText(`${v.name} ${v.description}`),
            item: v,
          });
        }
      } else {
        for (const c of CATALOG_BY_CATEGORY[tab]) {
          if (seenIds.has(c.id)) continue;
          seenIds.add(c.id);
          out.push({
            kind: 'core',
            id: c.id,
            category: c.category,
            name: c.name,
            description: c.description,
            rarity: c.rarity,
            price: c.price,
            style: inferStyleTagFromText(`${c.name} ${c.description}`),
            item: c,
          });
        }
      }

      for (const ex of expansionItems) {
        if (ex.category === tab && !seenIds.has(ex.id)) {
          seenIds.add(ex.id);
          out.push({
            kind: 'expansion',
            id: ex.id,
            category: ex.category,
            name: ex.name,
            description: ex.description,
            rarity: ex.rarity,
            price: ex.price,
            style: ex.style,
            item: ex,
          });
        }
      }
    }

    return out;
  }, [activeSubTab, activeMegaMeta.subTabs, isMegaWideSearch, expansionItems]);

  // Run off-main-thread Worker VN search whenever query changes
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setWorkerMatchedIds(null);
      return;
    }
    let alive = true;
    const payload = rawTabItems.map((e) => ({
      id: e.id,
      name: e.name,
      description: e.description,
      category: e.category,
      rarity: e.rarity,
      tags: [e.style, STYLE_TAG_LABELS[e.style]],
    }));
    void searchCatalogItemsWorker(payload, q).then((res) => {
      if (alive) setWorkerMatchedIds(res.ids);
    });
    return () => {
      alive = false;
    };
  }, [rawTabItems, searchQuery]);

  const checkEntryOwned = useCallback(
    (entry: UnifiedEntry): boolean => {
      if (entry.kind === 'theme') return isThemeOwned(entry.item.id);
      if (entry.category === 'themes') return entry.price === 0 || isThemeOwned(entry.id);
      return entry.price === 0 || isOwned(entry.id);
    },
    [isOwned, isThemeOwned]
  );

  const checkEntryEquipped = useCallback(
    (entry: UnifiedEntry): boolean => {
      if (entry.kind === 'theme') {
        return !persistedCustomThemeId && persistedTheme === entry.item.id;
      }
      if (entry.category === 'themes') {
        const bare = entry.id.startsWith('theme:') ? entry.id.slice(6) : entry.id;
        const normalized = `theme:${bare}`;
        return (
          persistedCustomThemeId === normalized ||
          wallet.equipped.theme === normalized ||
          wallet.equipped.theme === bare
        );
      }
      if (entry.kind === 'core') return isEquipped(entry.item.category, entry.id);
      if (entry.category === 'banners') return wallet.equipped.banner === entry.id;
      if (entry.category === 'chat_bubbles') return wallet.equipped.chat_bubble === entry.id;
      if (entry.category === 'pets') return wallet.equipped.pet_id === entry.id;
      if (entry.category === 'bgm_packs') return wallet.equipped.bgm_pack === entry.id;
      if (entry.category === 'stickers') {
        return Array.isArray(wallet.equipped.stickers) && wallet.equipped.stickers.includes(entry.id);
      }
      if (entry.category === 'animated_themes') {
        return wallet.equipped.animated_theme === entry.id;
      }
      if (entry.category === 'backgrounds') {
        return wallet.equipped.background === entry.id;
      }
      if (entry.category in CATEGORY_META) {
        const slot = CATEGORY_META[entry.category as ShopCategoryId].equipSlot;
        return wallet.equipped[slot] === entry.id;
      }
      return false;
    },
    [persistedCustomThemeId, persistedTheme, isEquipped, wallet.equipped]
  );

  const filteredItems = useMemo<UnifiedEntry[]>(() => {
    const idSet = workerMatchedIds ? new Set(workerMatchedIds) : null;
    const list = rawTabItems.filter((entry) => {
      if (idSet && !idSet.has(entry.id)) return false;
      if (rarityFilter !== 'all' && entry.rarity !== rarityFilter) return false;
      if (styleFilter !== 'all') {
        if (entry.kind === 'expansion' && Array.isArray(entry.item.styles)) {
          if (!entry.item.styles.includes(styleFilter)) return false;
        } else if (entry.style !== styleFilter) {
          return false;
        }
      }
      if (ownershipFilter === 'owned' && !checkEntryOwned(entry)) return false;
      if (ownershipFilter === 'unowned' && checkEntryOwned(entry)) return false;
      if (ownershipFilter === 'equipped' && !checkEntryEquipped(entry)) return false;
      return true;
    });

    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.price - a.price);
    if (sortBy === 'newest') return [...list].sort((a, b) => (a.kind === 'expansion' ? -1 : 1) - (b.kind === 'expansion' ? -1 : 1));
    return [...list].sort(
      (a, b) => RARITY_META[b.rarity].order - RARITY_META[a.rarity].order || a.price - b.price
    );
  }, [rawTabItems, workerMatchedIds, rarityFilter, styleFilter, ownershipFilter, sortBy, checkEntryOwned, checkEntryEquipped]);

  const pagination = usePagination({
    totalItems: filteredItems.length,
    defaultLimit: 24,
    isLoading: loadingExpansion && rawTabItems.length === 0,
  });

  const pagedItems = useMemo(() => pagination.sliceItems(filteredItems), [pagination, filteredItems]);

  // Virtualized 4-column rows for smooth 60FPS browsing of 1,000+ items without DOM bloat
  const virtualRows = useMemo(() => {
    const cols = 4;
    const rows: UnifiedEntry[][] = [];
    for (let i = 0; i < filteredItems.length; i += cols) {
      rows.push(filteredItems.slice(i, i + cols));
    }
    return rows;
  }, [filteredItems]);

  const rowVirtualizer = useVirtualizer({
    count: virtualMode ? virtualRows.length : 0,
    getScrollElement: () => virtualGridRef.current,
    estimateSize: () => 286,
    overscan: 3,
  });

  const handleUpgradeCosmetic = useCallback(
    async (itemId: string, itemName: string) => {
      if (upgradingItemId) return;
      setUpgradingItemId(itemId);
      try {
        const res = await upgradeCosmeticTier(itemId);
        audio?.playSfx('levelup');
        dispatchTaskEffect();
        await refreshWallet();
        toast.success(`Đã nâng cấp "${itemName}" lên Bậc ${res.tier}!`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Chưa đủ MLC/MLG để nâng cấp bậc.');
      } finally {
        setUpgradingItemId(null);
      }
    },
    [upgradingItemId, audio, refreshWallet, toast]
  );

  const scrollMegaTabs = (dir: -1 | 1) => {
    megaTabsRef.current?.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  const totalCatalogCount =
    ALL_SHOP_ITEMS.length + ALL_V3_EXTENSION_ITEMS.length + THEME_CATALOG.length + expansionItems.length;

  const getSubTabCount = useCallback(
    (tab: ShopSubTabId): number | null => {
      if (tab === 'mystery' || tab === 'utilities' || tab === 'giftcode' || tab === 'audio_studio') {
        return null;
      }
      const base =
        tab === 'themes'
          ? THEME_CATALOG.length
          : isV3Cat(tab)
          ? V3_CATALOG_BY_CATEGORY[tab].length
          : CATALOG_BY_CATEGORY[tab].length;
      const extra = expansionItems.filter((x) => x.category === tab).length;
      return base + extra;
    },
    [expansionItems]
  );

  // Equip / Buy / Preview handlers
  const handleEquipEntry = useCallback(
    (entry: UnifiedEntry) => {
      let ok = false;
      if (entry.kind === 'theme') {
        stopThemePreview();
        ok = equipItem('themes', entry.item.id);
      } else if (entry.category === 'themes') {
        stopThemePreview();
        ok = equipItem('themes', entry.id);
      } else if (entry.kind === 'core') {
        ok = equipItem(entry.item.category, entry.id);
      } else if (entry.category === 'banners') {
        ok = equipV3Slot('banner', entry.id);
      } else if (entry.category === 'chat_bubbles') {
        ok = equipV3Slot('chat_bubble', entry.id);
      } else if (entry.category === 'pets') {
        ok = equipV3Slot('pet_id', entry.id);
      } else if (entry.category === 'bgm_packs') {
        ok = equipV3Slot('bgm_pack', entry.id);
        if (ok && entry.kind === 'v3') audio?.playBgm(entry.id);
      } else if (entry.category === 'stickers') {
        const cur = Array.isArray(wallet.equipped.stickers) ? wallet.equipped.stickers : [];
        const next = cur.includes(entry.id) ? cur.filter((x) => x !== entry.id) : [...cur, entry.id];
        ok = setEquippedStickers(next);
      } else if (entry.category === 'animated_themes') {
        ok = equipV3Slot('animated_theme', entry.id);
      } else if (entry.category in CATEGORY_META) {
        ok = equipItem(entry.category as ShopCategoryId, entry.id);
      }
      if (ok) {
        if (previewItemId === entry.id) clearAllPreviews();
        audio?.playSfx('click');
        toast.success(`Đã trang bị "${entry.name}".`);
      }
    },
    [stopThemePreview, equipItem, equipV3Slot, setEquippedStickers, wallet.equipped.stickers, previewItemId, clearAllPreviews, audio, toast]
  );

  const handleBuyEntry = useCallback(
    (entry: UnifiedEntry) => {
      if (entry.kind === 'theme') {
        const res = purchaseTheme(entry.item.id, entry.price);
        if (res.purchased) handleEquipEntry(entry);
        return;
      }
      if (entry.category === 'themes') {
        const res = purchaseTheme(entry.id, entry.price);
        if (res.purchased) handleEquipEntry(entry);
        return;
      }
      const res = purchaseItem(entry.id, entry.category as ShopCategoryId, entry.price);
      if (res.purchased) {
        audio?.playSfx('unlock');
        toast.success(`Đã mở khóa "${entry.name}"!`, {
          action: { label: 'Trang bị ngay', onClick: () => handleEquipEntry(entry) },
        });
      }
    },
    [purchaseTheme, purchaseItem, handleEquipEntry, audio, toast]
  );

  const handlePreviewEntry = useCallback(
    (entry: UnifiedEntry) => {
      if (entry.kind === 'v3' && entry.category === 'bgm_packs') {
        const playingThis =
          audio?.sourceMode === 'bgm' && audio.activeBgmPackId === entry.id && audio.isPlaying;
        if (playingThis) audio?.pauseAudio();
        else audio?.playBgm(entry.id);
        return;
      }
      if (previewItemId === entry.id && entry.category !== 'task_effects') {
        clearAllPreviews();
        return;
      }
      stopThemePreview();
      setPreviewOverride(null);
      setProfilePreview({});
      setPreviewAnimatedId(null);

      if (entry.kind === 'theme') {
        startThemePreview(entry.item.id, 15_000);
      } else if (entry.kind === 'expansion' && entry.category === 'themes') {
        startThemePreview(entry.id, 15_000, entry.item.colors);
      } else if (entry.category === 'task_effects') {
        dispatchTaskEffect(entry.id);
      } else if (entry.category === 'backgrounds') {
        setPreviewOverride({ backgroundId: entry.id });
      } else if (entry.category === 'cursor_trails') {
        setPreviewOverride({ cursorTrailId: entry.id });
      } else if (entry.category === 'click_effects') {
        setPreviewOverride({ clickEffectId: entry.id });
      } else if (entry.category === 'ui_effects') {
        setPreviewOverride({ uiEffectId: entry.id });
      } else if (entry.category === 'animated_themes') {
        setPreviewAnimatedId(entry.id);
      } else if (entry.category === 'avatars') {
        setProfilePreview({ avatar: entry.id });
      } else if (entry.category === 'avatar_frames') {
        setProfilePreview({ avatar_frame: entry.id });
      } else if (entry.category === 'titles') {
        setProfilePreview({ title: entry.id });
      } else if (entry.category === 'badges') {
        setProfilePreview({ badge: entry.id });
      }
      setPreviewItemId(entry.id);
    },
    [audio, previewItemId, clearAllPreviews, stopThemePreview, setPreviewOverride, startThemePreview]
  );

  // 5 Loadout Presets Handlers (single authoritative EconomyContext -> /api/economy/presets flow)
  const visiblePresets = wallet.presets.slice(0, MAX_SHOP_PRESETS);

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = presetName.trim();
    if (!name) return;
    const saved = await savePreset(name);
    if (saved) {
      setPresetName('');
    }
  };

  const handleRenamePreset = async (id: string) => {
    const nextName = renameDraft.trim();
    setRenamingPresetId(null);
    if (!nextName) return;
    await renamePreset(id, nextName);
  };

  const handleDeletePreset = async (id: string) => {
    await deletePreset(id);
  };

  const isSpecialMode =
    activeSubTab === 'mystery' ||
    activeSubTab === 'utilities' ||
    activeSubTab === 'giftcode' ||
    activeSubTab === 'audio_studio';

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    rarityFilter !== 'all' ||
    styleFilter !== 'all' ||
    ownershipFilter !== 'all' ||
    sortBy !== 'popular';

  const resetFilters = () => {
    setSearchQuery('');
    setRarityFilter('all');
    setStyleFilter('all');
    setOwnershipFilter('all');
    setSortBy('popular');
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('q');
        next.delete('mega');
        next.delete('page');
        return next;
      },
      { replace: true }
    );
    pagination.resetPage();
  };

  const heroAvatar = profilePreview.avatar ?? wallet.equipped.avatar;
  const heroFrame = profilePreview.avatar_frame ?? wallet.equipped.avatar_frame;
  const heroTitle = profilePreview.title ?? wallet.equipped.title;
  const heroBadge = profilePreview.badge ?? wallet.equipped.badge;

  return (
    <Layout>
      <div className="space-y-5 pb-10">
        {/* Compact Hero + Balance + 5 Loadout Presets */}
        <section className="grid gap-4 lg:grid-cols-12">
          <div className="card flex flex-col justify-between gap-4 p-4 sm:p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-4">
              <div
                className="shrink-0"
                title="Ảnh đại diện & Khung đại diện hiển thị trên Hồ sơ, Lớp học và Phòng Chat. Mở khóa thêm tại nhóm Hồ sơ & Danh xưng."
              >
                <AvatarRenderer
                  avatarId={heroAvatar}
                  frameId={heroFrame}
                  customAvatarUrl={profilePreview.avatar ? null : wallet.equipped.custom_avatar_url}
                  size={76}
                  showFrame={effectToggles.avatarFrames}
                  alt={user?.full_name || 'Ảnh đại diện'}
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-lg font-extrabold text-ink sm:text-xl">
                    Cửa hàng MetaLearn
                  </h1>
                  {heroBadge && (
                    <span title="Huy hiệu cá nhân hiển thị cạnh tên bạn trên toàn hệ thống">
                      <BadgeRenderer badgeId={heroBadge} size={22} />
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {heroTitle && (
                    <span title="Danh hiệu sưu tầm hiển thị trên Hồ sơ và Phòng Chat">
                      <TitleRenderer titleId={heroTitle} size="sm" />
                    </span>
                  )}
                  <span
                    className="badge-neutral text-[11px]"
                    title={`Tổng cộng ${formatExactNumber(totalCatalogCount)} vật phẩm độc bản có thể sưu tầm trong Cửa hàng MetaLearn`}
                  >
                    {formatExactNumber(totalCatalogCount)} vật phẩm
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEconomyModalOpen(true)}
                className="rounded-xl border border-line/70 bg-surface-muted/40 px-3 py-2 text-right transition-colors hover:border-accent-500/60 hover:bg-surface-muted"
                title="Bấm xem bảng minh bạch giá trị MLC & MLG và lịch sử giao dịch"
              >
                <p className="text-[11px] font-medium text-ink-muted">Ví học tập · Xem giá trị</p>
                <div className="mt-0.5 flex items-center justify-end gap-3">
                  <span className="inline-flex items-center gap-1 font-mono text-lg font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
                    <Coins className="h-4 w-4" />
                    {formatCompactNumber(rollingBalance)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-base font-extrabold tabular-nums text-fuchsia-600 dark:text-fuchsia-400">
                    <Gem className="h-4 w-4" />
                    {formatCompactNumber(wallet.mlg_balance ?? 0)}
                  </span>
                </div>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <p className="text-xs text-ink-muted">
                6 nhóm danh mục gọn gàng · Xem trước trực tiếp không tốn xu
              </p>
              <button
                type="button"
                disabled={checkedInToday}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  dailyCheckin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
                }}
                className={checkedInToday ? 'btn-secondary min-h-[36px] text-xs opacity-75' : 'btn-accent min-h-[36px] text-xs'}
              >
                {checkedInToday ? 'Đã điểm danh hôm nay' : `Điểm danh +${nextCheckinReward} MLC`}
              </button>
            </div>
          </div>

          {/* Prominent 5 Loadout Presets Card */}
          <div className="card space-y-3 p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="flex items-center gap-1.5 text-sm font-bold text-ink"
                title="Lưu tối đa 5 bộ phối đồ (Avatar, Khung, Danh hiệu, Hiệu ứng, Chủ đề) để chuyển đổi nhanh chỉ với 1 lần bấm"
              >
                <Layers className="h-4 w-4 text-accent-600" />
                Bộ trang bị nhanh ({visiblePresets.length}/{MAX_SHOP_PRESETS})
              </h2>
            </div>

            <form onSubmit={(e) => void handleSavePreset(e)} className="flex min-w-0 gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                maxLength={40}
                placeholder="Lưu phối đồ hiện tại..."
                className="input min-h-[38px] min-w-0 flex-1 text-xs"
              />
              <button
                type="submit"
                disabled={!presetName.trim() || visiblePresets.length >= MAX_SHOP_PRESETS}
                className="btn-accent min-h-[38px] shrink-0 px-3 text-xs font-semibold"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Lưu
              </button>
            </form>

            {visiblePresets.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface-muted/40 py-4 text-center text-xs text-ink-muted">
                Chưa có bộ trang bị. Phối đồ rồi lưu tối đa {MAX_SHOP_PRESETS} bộ!
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-1.5">
                {visiblePresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/35 px-2.5 py-1.5"
                  >
                    {renamingPresetId === preset.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleRenamePreset(preset.id);
                        }}
                        className="flex flex-1 items-center gap-1"
                      >
                        <input
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          autoFocus
                          className="input h-7 flex-1 px-2 text-xs"
                        />
                        <button type="submit" className="btn-accent h-7 px-2 text-[11px]">
                          OK
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void applyPreset(preset.id)}
                        className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-ink hover:text-accent-600"
                        title="Áp dụng bộ trang bị"
                      >
                        {preset.name}
                      </button>
                    )}

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void applyPreset(preset.id)}
                        className="rounded-md bg-surface px-2 py-1 text-[10px] font-semibold text-accent-600 hover:bg-accent-50"
                      >
                        Dùng
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingPresetId(preset.id);
                          setRenameDraft(preset.name);
                        }}
                        className="rounded p-1 text-ink-muted hover:text-ink"
                        aria-label={`Đổi tên ${preset.name}`}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePreset(preset.id)}
                        className="rounded p-1 text-ink-muted hover:text-status-danger"
                        aria-label={`Xóa ${preset.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* DB-Backed Exam Room Skins, Effects & Unified Cursor MLC Ledger */}
        <ExamRoomShopAndLedgerPanel />

        {/* Weekly Rotating Limited Shop (Anti-Inflation Seasonal Sink) */}
        {rotation && rotation.items.length > 0 && !isSpecialMode && (
          <section className="card space-y-2.5 border-amber-500/35 bg-gradient-to-r from-amber-500/5 via-surface to-fuchsia-500/5 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
                  <Clock className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-ink">
                    Xoay vòng Tuần — Bộ sưu tập Giới hạn ({rotation.week_key})
                  </h2>
                  <p className="text-[11px] text-ink-muted">
                    Làm mới mỗi thứ Hai · Ưu đãi đặc biệt dành cho học sinh chăm chỉ
                  </p>
                </div>
              </div>
              <span className="badge-neutral text-[11px]">
                Đổi đợt sau: {new Date(rotation.resets_at_ms).toLocaleDateString('vi-VN')}
              </span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {rotation.items.slice(0, 4).map((rotItem) => {
                const ownedRot = isOwned(rotItem.id);
                const discountPct =
                  rotItem.original_price_mlc > 0
                    ? Math.max(
                        0,
                        Math.round(
                          ((rotItem.original_price_mlc - rotItem.rotation_price_mlc) /
                            rotItem.original_price_mlc) *
                            100
                        )
                      )
                    : 0;
                return (
                  <div
                    key={rotItem.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface/90 p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="inline-block rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        {discountPct > 0 ? `-${discountPct}% · ` : ''}
                        {rotItem.limited_tag}
                      </span>
                      <p className="mt-1 truncate font-bold text-ink">{rotItem.name}</p>
                      <p className="font-mono text-[11px] text-amber-600">
                        {rotItem.rotation_price_mlc.toLocaleString('vi-VN')} MLC{' '}
                        {rotItem.original_price_mlc > rotItem.rotation_price_mlc && (
                          <span className="text-ink-muted line-through">
                            {rotItem.original_price_mlc.toLocaleString('vi-VN')}
                          </span>
                        )}
                      </p>
                    </div>
                    {ownedRot ? (
                      <span className="shrink-0 rounded-lg bg-status-success/10 px-2 py-1 text-[10px] font-bold text-status-success">
                        Đã có
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const res = purchaseItem(
                            rotItem.id,
                            rotItem.category as ShopCategoryId,
                            rotItem.rotation_price_mlc
                          );
                          if (res.purchased) {
                            audio?.playSfx('unlock');
                            toast.success(`Đã sở hữu vật phẩm giới hạn "${rotItem.name}"!`);
                          }
                        }}
                        className="btn-accent shrink-0 px-2.5 py-1.5 text-[11px]"
                      >
                        Mua
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 6 Mega Tabs — wraps cleanly on desktop with scroll arrows on mobile so zero text is ever clipped */}
        <section className="space-y-2.5">
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollMegaTabs(-1)}
              aria-label="Cuộn danh mục sang trái"
              className="flex h-9 w-8 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-secondary hover:bg-surface-muted lg:hidden"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div
              ref={megaTabsRef}
              data-tour-id="shop-categories"
              role="tablist"
              aria-label="6 nhóm danh mục Cửa hàng"
              className="flex flex-1 items-center gap-2 overflow-x-auto pb-1 scrollbar-none lg:flex-wrap lg:overflow-visible"
            >
              {SHOP_MEGA_GROUPS.map((group) => {
                const Icon = MEGA_ICON[group.id];
                const active = group.id === activeMegaGroup;
                return (
                  <button
                    key={group.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    title={group.description}
                    onClick={() => selectMegaGroup(group.id)}
                    className={`relative inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                        : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{group.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => scrollMegaTabs(1)}
              aria-label="Cuộn danh mục sang phải"
              className="flex h-9 w-8 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-secondary hover:bg-surface-muted lg:hidden"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Sub-Category Chips inside active Mega Tab — wraps neatly on desktop */}
          <div
            role="tablist"
            aria-label={`Danh mục con trong ${activeMegaMeta.label}`}
            className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none sm:flex-wrap sm:overflow-visible"
          >
            {activeMegaMeta.subTabs.map((sub) => {
              const Icon = SUBTAB_ICON[sub];
              const active = sub === activeSubTab;
              const count = getSubTabCount(sub);
              return (
                <button
                  key={sub}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectSubTab(sub)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300'
                      : 'border-line bg-surface-muted/50 text-ink-secondary hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{SUBTAB_LABELS[sub]}</span>
                  {count !== null && (
                    <span className="rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-ink-muted">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Multi-Dimensional Filter Bar */}
        {!isSpecialMode && (
          <section className="card space-y-2.5 p-3 sm:p-3.5">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    pagination.resetPage();
                  }}
                  placeholder={
                    isMegaWideSearch
                      ? `Tìm trong nhóm ${activeMegaMeta.label} (không cần dấu)...`
                      : `Tìm trong ${SUBTAB_LABELS[activeSubTab]} (không cần dấu)...`
                  }
                  className="input min-h-[40px] pl-9 pr-8 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchParams(
                        (prev) => {
                          const next = new URLSearchParams(prev);
                          next.delete('q');
                          next.delete('page');
                          return next;
                        },
                        { replace: true }
                      );
                    }}
                    aria-label="Xóa từ khóa"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <select
                  value={rarityFilter}
                  onChange={(e) => {
                    setRarityFilter(e.target.value as 'all' | Rarity);
                    pagination.resetPage();
                  }}
                  aria-label="Lọc độ hiếm"
                  className="input min-h-[40px] text-xs"
                >
                  <option value="all">Mọi độ hiếm</option>
                  <option value="common">Thường</option>
                  <option value="rare">Hiếm</option>
                  <option value="epic">Sử Thi</option>
                  <option value="legendary">Huyền Thoại</option>
                  <option value="mythic">Độc Bản / Thần Thoại</option>
                </select>

                <select
                  value={styleFilter}
                  onChange={(e) => {
                    setStyleFilter(e.target.value as 'all' | StyleTagId);
                    pagination.resetPage();
                  }}
                  aria-label="Lọc phong cách"
                  className="input min-h-[40px] text-xs"
                >
                  <option value="all">Mọi phong cách</option>
                  {STYLE_TAG_LIST.map((st) => (
                    <option key={st} value={st}>
                      {STYLE_TAG_LABELS[st]}
                    </option>
                  ))}
                </select>

                <select
                  value={ownershipFilter}
                  onChange={(e) => {
                    setOwnershipFilter(e.target.value as OwnershipFilter);
                    pagination.resetPage();
                  }}
                  aria-label="Lọc trạng thái sở hữu"
                  className="input min-h-[40px] text-xs"
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="unowned">Chưa sở hữu</option>
                  <option value="owned">Đã sở hữu</option>
                  <option value="equipped">Đang dùng</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as SortOption);
                    pagination.resetPage();
                  }}
                  aria-label="Sắp xếp"
                  className="input min-h-[40px] text-xs"
                >
                  <option value="popular">Sắp xếp: Phổ biến</option>
                  <option value="price_asc">Giá tăng dần</option>
                  <option value="price_desc">Giá giảm dần</option>
                  <option value="newest">Mới nhất</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <span>
                Hiển thị <strong className="text-ink">{filteredItems.length}</strong> vật phẩm trong{' '}
                <strong className="text-ink">
                  {isMegaWideSearch ? activeMegaMeta.label : SUBTAB_LABELS[activeSubTab]}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                {filteredItems.length > 24 && (
                  <button
                    type="button"
                    onClick={() => setVirtualMode((v) => !v)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      virtualMode
                        ? 'border-accent-600 bg-accent-600/15 text-accent-600'
                        : 'border-line bg-surface text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {virtualMode ? 'Đang bật: Cuộn mượt toàn bộ' : `Xem toàn bộ (${filteredItems.length})`}
                  </button>
                )}
                {hasFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Đặt lại bộ lọc
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Active Content Area */}
        {activeSubTab === 'mystery' ? (
          <ShopExtrasPanel mode="mystery" />
        ) : activeSubTab === 'utilities' ? (
          <ShopExtrasPanel mode="utilities" />
        ) : activeSubTab === 'giftcode' ? (
          <ShopExtrasPanel mode="giftcode" />
        ) : activeSubTab === 'audio_studio' ? (
          <GlobalAudioPlayer onNavigateToShopBgm={() => selectSubTab('bgm_packs')} />
        ) : (
          <div className="space-y-4">
            {activeSubTab === 'pets' && <StudyPetWidget variant="full" />}

            {pagedItems.length === 0 ? (
              <div className="card space-y-2 p-10 text-center">
                <ShoppingBag className="mx-auto h-10 w-10 text-ink-muted" />
                <p className="text-sm font-semibold text-ink">Không tìm thấy vật phẩm phù hợp</p>
                <button type="button" onClick={resetFilters} className="btn-secondary mx-auto text-xs">
                  Đặt lại bộ lọc
                </button>
              </div>
            ) : (
              <>
                {!virtualMode && (
                  <PaginationBar
                    page={pagination.page}
                    limit={pagination.limit}
                    totalItems={filteredItems.length}
                    totalPages={pagination.totalPages}
                    onPageChange={pagination.setPage}
                    onLimitChange={pagination.setLimit}
                    itemLabel="vật phẩm"
                  />
                )}

                {virtualMode ? (
                  <div
                    ref={virtualGridRef}
                    className="h-[72vh] overflow-y-auto rounded-2xl border border-line bg-surface/40 p-3"
                  >
                    <div
                      style={{
                        height: `${rowVirtualizer.getTotalSize()}px`,
                        width: '100%',
                        position: 'relative',
                      }}
                    >
                      {rowVirtualizer.getVirtualItems().map((vRow) => {
                        const rowEntries = virtualRows[vRow.index] || [];
                        return (
                          <div
                            key={vRow.key}
                            style={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              width: '100%',
                              transform: `translateY(${vRow.start}px)`,
                            }}
                            className="grid gap-4 pb-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                          >
                            {rowEntries.map((entry) => {
                              const owned = checkEntryOwned(entry);
                              const equipped = checkEntryEquipped(entry);
                              const isPreviewing =
                                previewItemId === entry.id ||
                                (entry.kind === 'theme' && previewTheme === entry.item.id) ||
                                (entry.category === 'themes' && previewCustomThemeId === entry.id);
                              if (entry.kind === 'core') {
                                return (
                                  <CoreShopCard
                                    key={entry.id}
                                    item={entry.item}
                                    owned={owned}
                                    equipped={equipped}
                                    isPreviewing={isPreviewing}
                                    reduceMotion={effectiveReducedMotion}
                                    cosmeticTier={wallet.cosmetic_tiers?.[entry.id] ?? 1}
                                    upgradingTier={upgradingItemId === entry.id}
                                    heroAvatarId={wallet.equipped.avatar}
                                    heroFrameId={wallet.equipped.avatar_frame}
                                    onBuy={() => handleBuyEntry(entry)}
                                    onEquip={() => handleEquipEntry(entry)}
                                    onPreview={() => handlePreviewEntry(entry)}
                                    onUpgradeTier={() => void handleUpgradeCosmetic(entry.id, entry.name)}
                                    onPlayAudio={
                                      entry.category === 'sound_packs'
                                        ? () => previewSoundPack(entry.id)
                                        : undefined
                                    }
                                  />
                                );
                              }
                              if (entry.kind === 'v3') {
                                return (
                                  <V3ShopItemCard
                                    key={entry.id}
                                    item={entry.item}
                                    owned={owned}
                                    equipped={equipped}
                                    isPreviewing={isPreviewing}
                                    reduceMotion={effectiveReducedMotion}
                                    isPlayingBgm={
                                      entry.category === 'bgm_packs' &&
                                      audio?.sourceMode === 'bgm' &&
                                      audio.activeBgmPackId === entry.id &&
                                      audio.isPlaying
                                    }
                                    onBuy={() => handleBuyEntry(entry)}
                                    onEquip={() => handleEquipEntry(entry)}
                                    onPreview={() => handlePreviewEntry(entry)}
                                  />
                                );
                              }
                              if (entry.kind === 'expansion') {
                                return (
                                  <Phase2ExpansionCard
                                    key={entry.id}
                                    item={entry.item}
                                    owned={owned}
                                    equipped={equipped}
                                    isPreviewing={isPreviewing}
                                    reduceMotion={effectiveReducedMotion}
                                    allowHeavyPreview={hoveredId === entry.id || previewItemId === entry.id}
                                    onHoverStart={(id) => setHoveredId(id)}
                                    onHoverEnd={() => setHoveredId((cur) => (cur === entry.id ? null : cur))}
                                    onBuy={() => handleBuyEntry(entry)}
                                    onEquip={() => handleEquipEntry(entry)}
                                    onPreview={() => handlePreviewEntry(entry)}
                                  />
                                );
                              }
                              return null;
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                <section
                  aria-label={`Danh sách ${SUBTAB_LABELS[activeSubTab]}`}
                  className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                >
                  {pagedItems.map((entry) => {
                    const owned = checkEntryOwned(entry);
                    const equipped = checkEntryEquipped(entry);
                    const isPreviewing =
                      previewItemId === entry.id ||
                      (entry.kind === 'theme' && previewTheme === entry.item.id) ||
                      (entry.category === 'themes' && previewCustomThemeId === entry.id);

                    if (entry.kind === 'core') {
                      return (
                        <CoreShopCard
                          key={entry.id}
                          item={entry.item}
                          owned={owned}
                          equipped={equipped}
                          isPreviewing={isPreviewing}
                          reduceMotion={effectiveReducedMotion}
                          cosmeticTier={wallet.cosmetic_tiers?.[entry.id] ?? 1}
                          upgradingTier={upgradingItemId === entry.id}
                          heroAvatarId={wallet.equipped.avatar}
                          heroFrameId={wallet.equipped.avatar_frame}
                          onBuy={() => handleBuyEntry(entry)}
                          onEquip={() => handleEquipEntry(entry)}
                          onPreview={() => handlePreviewEntry(entry)}
                          onUpgradeTier={() => void handleUpgradeCosmetic(entry.id, entry.name)}
                          onPlayAudio={
                            entry.category === 'sound_packs'
                              ? () => previewSoundPack(entry.id)
                              : undefined
                          }
                        />
                      );
                    }

                    if (entry.kind === 'v3') {
                      return (
                        <V3ShopItemCard
                          key={entry.id}
                          item={entry.item}
                          owned={owned}
                          equipped={equipped}
                          isPreviewing={isPreviewing}
                          reduceMotion={effectiveReducedMotion}
                          isPlayingBgm={
                            entry.category === 'bgm_packs' &&
                            audio?.sourceMode === 'bgm' &&
                            audio.activeBgmPackId === entry.id &&
                            audio.isPlaying
                          }
                          onBuy={() => handleBuyEntry(entry)}
                          onEquip={() => handleEquipEntry(entry)}
                          onPreview={() => handlePreviewEntry(entry)}
                        />
                      );
                    }

                    if (entry.kind === 'theme') {
                      const t = entry.item;
                      return (
                        <article
                          key={t.id}
                          className={`card flex flex-col justify-between p-3.5 transition-all ${
                            isPreviewing
                              ? 'ring-2 ring-accent-500 shadow-lg'
                              : equipped
                              ? 'ring-2 ring-status-success/80'
                              : 'hover:border-line-strong'
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="badge-neutral text-[10px]">
                                {t.isDark ? 'Tối' : 'Sáng'}
                              </span>
                              {t.free && (
                                <span className="rounded-full bg-status-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-status-success">
                                  Miễn phí
                                </span>
                              )}
                            </div>
                            <div
                              className="relative flex h-24 items-end justify-between rounded-xl border border-black/10 p-2.5"
                              style={{
                                background: `linear-gradient(135deg, ${t.swatches[0]}, ${t.swatches[1]} 55%, ${t.swatches[2]})`,
                              }}
                            >
                              <div className="flex gap-1">
                                {t.swatches.map((hex, idx) => (
                                  <span
                                    key={idx}
                                    className="h-4 w-4 rounded-full border border-white/70"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                              {!owned && <Lock className="h-4 w-4 text-white drop-shadow" />}
                            </div>
                            <div>
                              <h3 className="truncate text-sm font-bold text-ink">{t.label}</h3>
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-muted">
                                {t.description}
                              </p>
                            </div>
                          </div>
                          <div className="mt-3 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlePreviewEntry(entry)}
                              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-muted/70 px-2.5 text-[11px] font-semibold text-ink-secondary hover:bg-surface-muted"
                            >
                              {isPreviewing ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              <span>{isPreviewing ? 'Đang thử' : 'Thử'}</span>
                            </button>
                            {equipped ? (
                              <span className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-status-success/35 bg-status-success/10 px-2.5 text-xs font-bold text-status-success">
                                <Check className="h-3.5 w-3.5" />
                                Đang dùng
                              </span>
                            ) : owned ? (
                              <button
                                type="button"
                                onClick={() => handleEquipEntry(entry)}
                                className="btn-secondary min-h-[38px] flex-1 text-xs font-semibold"
                              >
                                Áp dụng
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleBuyEntry(entry)}
                                className="btn-accent min-h-[38px] flex-1 text-xs font-semibold"
                              >
                                <Coins className="h-3.5 w-3.5" />
                                {t.coinPrice.toLocaleString('vi-VN')}
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    }

                    return (
                      <Phase2ExpansionCard
                        key={entry.id}
                        item={entry.item}
                        owned={owned}
                        equipped={equipped}
                        isPreviewing={isPreviewing}
                        reduceMotion={effectiveReducedMotion}
                        allowHeavyPreview={hoveredId === entry.id || previewItemId === entry.id}
                        onHoverStart={(id) => setHoveredId(id)}
                        onHoverEnd={() => setHoveredId((cur) => (cur === entry.id ? null : cur))}
                        onBuy={() => handleBuyEntry(entry)}
                        onEquip={() => handleEquipEntry(entry)}
                        onPreview={() => handlePreviewEntry(entry)}
                        onPlayAudio={
                          entry.category === 'sound_packs' || entry.category === 'bgm_packs'
                            ? (it) => previewCustomSynthVoice(it.wave ?? 'sine', it.base_freq ?? 440)
                            : undefined
                        }
                      />
                    );
                  })}
                </section>
                )}

                {!virtualMode && (
                  <PaginationBar
                    page={pagination.page}
                    limit={pagination.limit}
                    totalItems={filteredItems.length}
                    totalPages={pagination.totalPages}
                    onPageChange={pagination.setPage}
                    onLimitChange={pagination.setLimit}
                    itemLabel="vật phẩm"
                  />
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Live Preview Stop Banner */}
      {previewItemId && (
        <div
          role="region"
          aria-label="Thanh xem thử trực tiếp"
          className="fixed inset-x-3 bottom-20 z-[75] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-accent-500/60 bg-surface/95 px-4 py-2.5 shadow-2xl backdrop-blur-md lg:bottom-5"
        >
          <p className="truncate text-xs font-semibold text-ink">
            Đang xem thử trực tiếp (không tốn MLC)
          </p>
          <button type="button" onClick={clearAllPreviews} className="btn-secondary min-h-[34px] px-3 text-xs">
            <X className="h-3.5 w-3.5" />
            Dừng xem thử
          </button>
        </div>
      )}

      {previewAnimatedId && (
        <AnimatedThemeCanvas
          animatedThemeId={previewAnimatedId}
          reduceMotion={effectiveReducedMotion}
          lowSpecMode={effectiveReducedMotion}
          intensity={effectIntensity}
        />
      )}

      <EconomyInfoModal open={economyModalOpen} onClose={() => setEconomyModalOpen(false)} />
    </Layout>
  );
}

export default ShopPage;
