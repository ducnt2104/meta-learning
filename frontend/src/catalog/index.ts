export * from './types';
export { TITLES_CATALOG } from './titles';
export { BADGES_CATALOG } from './badges';
export { UI_EFFECTS_CATALOG } from './uiEffects';
export { SOUND_PACKS_CATALOG } from './soundPacks';
export { BACKGROUNDS_CATALOG } from './backgrounds';
export { TASK_EFFECTS_CATALOG } from './taskEffects';
export { CURSOR_TRAILS_CATALOG } from './cursorTrails';
export { CLICK_EFFECTS_CATALOG } from './clickEffects';
export { AVATARS_CATALOG } from './avatars';
export { AVATAR_FRAMES_CATALOG } from './avatarFrames';
export { BANNERS_CATALOG, type BannerConfig, type BannerItem, type BannerStyle } from './banners';
export {
  CHAT_BUBBLES_CATALOG,
  type ChatBubbleConfig,
  type ChatBubbleItem,
  type ChatBubbleStyle,
} from './chatBubbles';
export {
  STICKERS_CATALOG,
  type StickerEntry,
  type StickerPackConfig,
  type StickerPackItem,
} from './stickers';
export {
  PETS_CATALOG,
  resolvePetEvolutionStage,
  type PetEvolutionStage,
  type PetSpecies,
  type StudyPetConfig,
  type StudyPetItem,
} from './pets';
export {
  BGM_PACKS_CATALOG,
  type BgmEngineMode,
  type BgmPackConfig,
  type BgmPackItem,
} from './bgmPacks';
export {
  ANIMATED_THEMES_CATALOG,
  CANONICAL_THEME_BACKDROP_PRESETS,
  type AnimatedThemeConfig,
  type AnimatedThemeItem,
} from './animatedThemes';

import type {
  AnyShopItem,
  AvatarFrameItem,
  AvatarItem,
  BackgroundItem,
  BadgeItem,
  ClickEffectItem,
  CursorTrailItem,
  EquipSlotKey,
  Rarity,
  ShopCategoryId,
  SoundPackItem,
  TaskEffectItem,
  TitleItem,
  UiEffectItem,
} from './types';
import { TITLES_CATALOG } from './titles';
import { BADGES_CATALOG } from './badges';
import { UI_EFFECTS_CATALOG } from './uiEffects';
import { SOUND_PACKS_CATALOG } from './soundPacks';
import { BACKGROUNDS_CATALOG } from './backgrounds';
import { TASK_EFFECTS_CATALOG } from './taskEffects';
import { CURSOR_TRAILS_CATALOG } from './cursorTrails';
import { CLICK_EFFECTS_CATALOG } from './clickEffects';
import { AVATARS_CATALOG } from './avatars';
import { AVATAR_FRAMES_CATALOG } from './avatarFrames';
import { BANNERS_CATALOG, type BannerItem } from './banners';
import { CHAT_BUBBLES_CATALOG, type ChatBubbleItem } from './chatBubbles';
import { STICKERS_CATALOG, type StickerPackItem } from './stickers';
import { PETS_CATALOG, type StudyPetItem } from './pets';
import { BGM_PACKS_CATALOG, type BgmPackItem } from './bgmPacks';
import { ANIMATED_THEMES_CATALOG, type AnimatedThemeItem } from './animatedThemes';

export interface CatalogByCategoryMap {
  titles: TitleItem[];
  badges: BadgeItem[];
  ui_effects: UiEffectItem[];
  sound_packs: SoundPackItem[];
  backgrounds: BackgroundItem[];
  task_effects: TaskEffectItem[];
  cursor_trails: CursorTrailItem[];
  click_effects: ClickEffectItem[];
  avatars: AvatarItem[];
  avatar_frames: AvatarFrameItem[];
}

export const CATALOG_BY_CATEGORY: CatalogByCategoryMap = {
  titles: TITLES_CATALOG,
  badges: BADGES_CATALOG,
  ui_effects: UI_EFFECTS_CATALOG,
  sound_packs: SOUND_PACKS_CATALOG,
  backgrounds: BACKGROUNDS_CATALOG,
  task_effects: TASK_EFFECTS_CATALOG,
  cursor_trails: CURSOR_TRAILS_CATALOG,
  click_effects: CLICK_EFFECTS_CATALOG,
  avatars: AVATARS_CATALOG,
  avatar_frames: AVATAR_FRAMES_CATALOG,
};

export const ALL_SHOP_ITEMS: AnyShopItem[] = [
  ...TITLES_CATALOG,
  ...BADGES_CATALOG,
  ...UI_EFFECTS_CATALOG,
  ...SOUND_PACKS_CATALOG,
  ...BACKGROUNDS_CATALOG,
  ...TASK_EFFECTS_CATALOG,
  ...CURSOR_TRAILS_CATALOG,
  ...CLICK_EFFECTS_CATALOG,
  ...AVATARS_CATALOG,
  ...AVATAR_FRAMES_CATALOG,
];

export const SHOP_ITEM_MAP: ReadonlyMap<string, AnyShopItem> = new Map(
  ALL_SHOP_ITEMS.map((item) => [item.id, item]),
);

const TITLE_MAP = new Map<string, TitleItem>(TITLES_CATALOG.map((i) => [i.id, i]));
const BADGE_MAP = new Map<string, BadgeItem>(BADGES_CATALOG.map((i) => [i.id, i]));
const UI_EFFECT_MAP = new Map<string, UiEffectItem>(UI_EFFECTS_CATALOG.map((i) => [i.id, i]));
const SOUND_PACK_MAP = new Map<string, SoundPackItem>(SOUND_PACKS_CATALOG.map((i) => [i.id, i]));
const BACKGROUND_MAP = new Map<string, BackgroundItem>(BACKGROUNDS_CATALOG.map((i) => [i.id, i]));
const TASK_EFFECT_MAP = new Map<string, TaskEffectItem>(TASK_EFFECTS_CATALOG.map((i) => [i.id, i]));
const CURSOR_TRAIL_MAP = new Map<string, CursorTrailItem>(CURSOR_TRAILS_CATALOG.map((i) => [i.id, i]));
const CLICK_EFFECT_MAP = new Map<string, ClickEffectItem>(CLICK_EFFECTS_CATALOG.map((i) => [i.id, i]));
const AVATAR_MAP = new Map<string, AvatarItem>(AVATARS_CATALOG.map((i) => [i.id, i]));
const AVATAR_FRAME_MAP = new Map<string, AvatarFrameItem>(AVATAR_FRAMES_CATALOG.map((i) => [i.id, i]));

export function getShopItemById(id?: string | null): AnyShopItem | undefined {
  if (!id) return undefined;
  return SHOP_ITEM_MAP.get(id);
}

export function getCategoryItems<C extends ShopCategoryId>(category: C): CatalogByCategoryMap[C] {
  return CATALOG_BY_CATEGORY[category];
}

export function getTitleById(id?: string | null): TitleItem | undefined {
  return id ? TITLE_MAP.get(id) : undefined;
}

export function getBadgeById(id?: string | null): BadgeItem | undefined {
  return id ? BADGE_MAP.get(id) : undefined;
}

export function getUiEffectById(id?: string | null): UiEffectItem | undefined {
  return id ? UI_EFFECT_MAP.get(id) : undefined;
}

export function getSoundPackById(id?: string | null): SoundPackItem | undefined {
  return id ? SOUND_PACK_MAP.get(id) : undefined;
}

export function getBackgroundById(id?: string | null): BackgroundItem | undefined {
  return id ? BACKGROUND_MAP.get(id) : undefined;
}

export function getTaskEffectById(id?: string | null): TaskEffectItem | undefined {
  return id ? TASK_EFFECT_MAP.get(id) : undefined;
}

export function getCursorTrailById(id?: string | null): CursorTrailItem | undefined {
  return id ? CURSOR_TRAIL_MAP.get(id) : undefined;
}

export function getClickEffectById(id?: string | null): ClickEffectItem | undefined {
  return id ? CLICK_EFFECT_MAP.get(id) : undefined;
}

export function getAvatarById(id?: string | null): AvatarItem | undefined {
  return id ? AVATAR_MAP.get(id) : undefined;
}

export function getAvatarFrameById(id?: string | null): AvatarFrameItem | undefined {
  return id ? AVATAR_FRAME_MAP.get(id) : undefined;
}

export const FREE_STARTER_ITEM_IDS: string[] = ALL_SHOP_ITEMS.filter((item) => item.price === 0).map(
  (item) => item.id,
);

export const DEFAULT_EQUIPPED_IDS: Record<EquipSlotKey, string> = {
  title: TITLES_CATALOG[0].id,
  badge: BADGES_CATALOG[0].id,
  ui_effect: UI_EFFECTS_CATALOG[0].id,
  sound_pack: SOUND_PACKS_CATALOG[0].id,
  background: BACKGROUNDS_CATALOG[0].id,
  task_effect: TASK_EFFECTS_CATALOG[0].id,
  cursor_trail: CURSOR_TRAILS_CATALOG[0].id,
  click_effect: CLICK_EFFECTS_CATALOG[0].id,
  avatar: AVATARS_CATALOG[0].id,
  avatar_frame: AVATAR_FRAMES_CATALOG[0].id,
};

export const CATALOG_STATS: {
  totalItems: number;
  freeCount: number;
  byCategory: Record<ShopCategoryId, number>;
  byRarity: Record<Rarity, number>;
} = (() => {
  const byCategory: Record<ShopCategoryId, number> = {
    titles: TITLES_CATALOG.length,
    badges: BADGES_CATALOG.length,
    ui_effects: UI_EFFECTS_CATALOG.length,
    sound_packs: SOUND_PACKS_CATALOG.length,
    backgrounds: BACKGROUNDS_CATALOG.length,
    task_effects: TASK_EFFECTS_CATALOG.length,
    cursor_trails: CURSOR_TRAILS_CATALOG.length,
    click_effects: CLICK_EFFECTS_CATALOG.length,
    avatars: AVATARS_CATALOG.length,
    avatar_frames: AVATAR_FRAMES_CATALOG.length,
  };
  const byRarity: Record<Rarity, number> = {
    common: 0,
    rare: 0,
    epic: 0,
    legendary: 0,
    mythic: 0,
  };
  for (const item of ALL_SHOP_ITEMS) {
    byRarity[item.rarity] += 1;
  }
  return {
    totalItems: ALL_SHOP_ITEMS.length,
    freeCount: FREE_STARTER_ITEM_IDS.length,
    byCategory,
    byRarity,
  };
})();

// =========================================================================
// Shop v3.0 Extension Registries (Banners, Chat Bubbles, Stickers, Pets, BGM, Animated Themes)
// Kept cleanly composable alongside the 10 core categories for 100% backward compatibility.
// =========================================================================

export type V3ExtensionCategoryId =
  | 'banners'
  | 'chat_bubbles'
  | 'stickers'
  | 'pets'
  | 'bgm_packs'
  | 'animated_themes';

export type ExtendedShopCategoryId = ShopCategoryId | V3ExtensionCategoryId;

export type AnyV3ExtensionItem =
  | BannerItem
  | ChatBubbleItem
  | StickerPackItem
  | StudyPetItem
  | BgmPackItem
  | AnimatedThemeItem;

export type AnyCatalogItem = AnyShopItem | AnyV3ExtensionItem;

export interface V3CategoryMeta {
  id: V3ExtensionCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  equipSlot: 'banner' | 'chat_bubble' | 'stickers' | 'pet_id' | 'bgm_pack' | 'theme';
  icon: string;
}

export const V3_CATEGORY_META: Record<V3ExtensionCategoryId, V3CategoryMeta> = {
  banners: {
    id: 'banners',
    label: 'Ảnh bìa hồ sơ',
    shortLabel: 'Ảnh bìa',
    description: 'Khung nền hồ sơ sinh động hiển thị trên trang cá nhân và thẻ thành viên.',
    equipSlot: 'banner',
    icon: 'Image',
  },
  chat_bubbles: {
    id: 'chat_bubbles',
    label: 'Khung tin nhắn',
    shortLabel: 'Khung chat',
    description: 'Tạo dấu ấn riêng cho tin nhắn của bạn trong lớp học và kênh cộng đồng.',
    equipSlot: 'chat_bubble',
    icon: 'MessageSquare',
  },
  stickers: {
    id: 'stickers',
    label: 'Bộ nhãn dán',
    shortLabel: 'Nhãn dán',
    description: 'Nhãn dán học tập và khích lệ sinh động cho các buổi trao đổi nhóm.',
    equipSlot: 'stickers',
    icon: 'Smile',
  },
  pets: {
    id: 'pets',
    label: 'Thú cưng học tập',
    shortLabel: 'Thú cưng',
    description: 'Người bạn đồng hành lớn lên và tiến hóa cùng điểm kinh nghiệm học tập của bạn.',
    equipSlot: 'pet_id',
    icon: 'Heart',
  },
  bgm_packs: {
    id: 'bgm_packs',
    label: 'Nhạc nền tập trung',
    shortLabel: 'Nhạc nền',
    description: 'Không gian âm thanh học tập êm dịu giúp duy trì sự tập trung bền bỉ.',
    equipSlot: 'bgm_pack',
    icon: 'Music2',
  },
  animated_themes: {
    id: 'animated_themes',
    label: 'Hiệu ứng nền chủ đề',
    shortLabel: 'Nền động',
    description: 'Lớp chuyển động mượt mà tôn vinh không gian chủ đề và tự tắt khi giảm chuyển động.',
    equipSlot: 'theme',
    icon: 'Sparkles',
  },
};

export const V3_SHOP_CATEGORY_LIST: V3CategoryMeta[] = [
  V3_CATEGORY_META.pets,
  V3_CATEGORY_META.bgm_packs,
  V3_CATEGORY_META.banners,
  V3_CATEGORY_META.chat_bubbles,
  V3_CATEGORY_META.stickers,
  V3_CATEGORY_META.animated_themes,
];

export interface V3CatalogByCategoryMap {
  banners: BannerItem[];
  chat_bubbles: ChatBubbleItem[];
  stickers: StickerPackItem[];
  pets: StudyPetItem[];
  bgm_packs: BgmPackItem[];
  animated_themes: AnimatedThemeItem[];
}

export const V3_CATALOG_BY_CATEGORY: V3CatalogByCategoryMap = {
  banners: BANNERS_CATALOG,
  chat_bubbles: CHAT_BUBBLES_CATALOG,
  stickers: STICKERS_CATALOG,
  pets: PETS_CATALOG,
  bgm_packs: BGM_PACKS_CATALOG,
  animated_themes: ANIMATED_THEMES_CATALOG,
};

export const ALL_V3_EXTENSION_ITEMS: AnyV3ExtensionItem[] = [
  ...BANNERS_CATALOG,
  ...CHAT_BUBBLES_CATALOG,
  ...STICKERS_CATALOG,
  ...PETS_CATALOG,
  ...BGM_PACKS_CATALOG,
  ...ANIMATED_THEMES_CATALOG,
];

export const ALL_CATALOG_ITEMS: AnyCatalogItem[] = [
  ...ALL_SHOP_ITEMS,
  ...ALL_V3_EXTENSION_ITEMS,
];

export const V3_FREE_STARTER_ITEM_IDS: string[] = ALL_V3_EXTENSION_ITEMS.filter(
  (item) => item.price === 0,
).map((item) => item.id);

export const ALL_FREE_STARTER_ITEM_IDS: string[] = [
  ...FREE_STARTER_ITEM_IDS,
  ...V3_FREE_STARTER_ITEM_IDS,
];

const BANNER_MAP = new Map<string, BannerItem>(BANNERS_CATALOG.map((i) => [i.id, i]));
const CHAT_BUBBLE_MAP = new Map<string, ChatBubbleItem>(CHAT_BUBBLES_CATALOG.map((i) => [i.id, i]));
const STICKER_PACK_MAP = new Map<string, StickerPackItem>(STICKERS_CATALOG.map((i) => [i.id, i]));
const PET_MAP = new Map<string, StudyPetItem>(PETS_CATALOG.map((i) => [i.id, i]));
const BGM_PACK_MAP = new Map<string, BgmPackItem>(BGM_PACKS_CATALOG.map((i) => [i.id, i]));
const ANIMATED_THEME_MAP = new Map<string, AnimatedThemeItem>(
  ANIMATED_THEMES_CATALOG.map((i) => [i.id, i]),
);
const ALL_CATALOG_ITEM_MAP = new Map<string, AnyCatalogItem>(
  ALL_CATALOG_ITEMS.map((i) => [i.id, i]),
);

export function getBannerById(id?: string | null): BannerItem | undefined {
  return id ? BANNER_MAP.get(id) : undefined;
}

export function getChatBubbleById(id?: string | null): ChatBubbleItem | undefined {
  return id ? CHAT_BUBBLE_MAP.get(id) : undefined;
}

export function getStickerPackById(id?: string | null): StickerPackItem | undefined {
  return id ? STICKER_PACK_MAP.get(id) : undefined;
}

export function getPetById(id?: string | null): StudyPetItem | undefined {
  return id ? PET_MAP.get(id) : undefined;
}

export function getBgmPackById(id?: string | null): BgmPackItem | undefined {
  return id ? BGM_PACK_MAP.get(id) : undefined;
}

export function getAnimatedThemeById(id?: string | null): AnimatedThemeItem | undefined {
  return id ? ANIMATED_THEME_MAP.get(id) : undefined;
}

export function getAnyCatalogItemById(id?: string | null): AnyCatalogItem | undefined {
  if (!id) return undefined;
  return ALL_CATALOG_ITEM_MAP.get(id);
}

