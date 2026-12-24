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
