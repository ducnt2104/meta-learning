import { describe, expect, it } from 'vitest';
import {
  ALL_CATALOG_ITEMS,
  ALL_FREE_STARTER_ITEM_IDS,
  ALL_SHOP_ITEMS,
  ALL_V3_EXTENSION_ITEMS,
  ANIMATED_THEMES_CATALOG,
  AVATARS_CATALOG,
  AVATAR_FRAMES_CATALOG,
  BACKGROUNDS_CATALOG,
  BADGES_CATALOG,
  BANNERS_CATALOG,
  BGM_PACKS_CATALOG,
  CATALOG_BY_CATEGORY,
  CATALOG_STATS,
  CATEGORY_META,
  CHAT_BUBBLES_CATALOG,
  CLICK_EFFECTS_CATALOG,
  CURSOR_TRAILS_CATALOG,
  DEFAULT_EQUIPPED_IDS,
  FREE_STARTER_ITEM_IDS,
  PETS_CATALOG,
  RARITY_META,
  SHOP_CATEGORY_LIST,
  SHOP_ITEM_MAP,
  SOUND_PACKS_CATALOG,
  STICKERS_CATALOG,
  TASK_EFFECTS_CATALOG,
  TITLES_CATALOG,
  UI_EFFECTS_CATALOG,
  V3_CATALOG_BY_CATEGORY,
  V3_CATEGORY_META,
  V3_FREE_STARTER_ITEM_IDS,
  V3_SHOP_CATEGORY_LIST,
  getAnimatedThemeById,
  getAnyCatalogItemById,
  getAvatarById,
  getAvatarFrameById,
  getBackgroundById,
  getBadgeById,
  getBannerById,
  getBgmPackById,
  getCategoryItems,
  getChatBubbleById,
  getClickEffectById,
  getCursorTrailById,
  getPetById,
  getShopItemById,
  getSoundPackById,
  getStickerPackById,
  getTaskEffectById,
  getTitleById,
  getUiEffectById,
  resolvePetEvolutionStage,
} from '@/catalog';
import type { Rarity, ShopCategoryId } from '@/catalog/types';
import {
  DARK_THEME_IDS,
  FREE_THEME_IDS,
  THEME_CATALOG,
  THEME_CATEGORY_LABELS,
  getThemeMeta,
  isThemeDark,
  normalizeSettings,
  resolveCanonicalThemeId,
} from '@/contexts/ThemeContext';
import type { CanonicalThemeId, ThemeCategory } from '@/contexts/ThemeContext';

const REQUIRED_CATEGORIES: ShopCategoryId[] = [
  'titles',
  'badges',
  'ui_effects',
  'sound_packs',
  'backgrounds',
  'task_effects',
  'cursor_trails',
  'click_effects',
  'avatars',
  'avatar_frames',
];

const ALL_RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary', 'mythic'];

const STUB_NAME_PATTERN =
  /\b(todo|fixme|placeholder|stub|sample|dummy|lorem|ipsum)\b|^item\s*\d+$/i;

const VALID_OSCILLATOR_WAVES = new Set<OscillatorType>([
  'sine',
  'square',
  'sawtooth',
  'triangle',
]);

describe('Shop Catalog — 10 Categories x 52 Real Items (520 Total)', () => {
  it('registers all 10 required categories with complete metadata', () => {
    expect(SHOP_CATEGORY_LIST).toHaveLength(10);
    expect(Object.keys(CATALOG_BY_CATEGORY).sort()).toEqual([...REQUIRED_CATEGORIES].sort());
    expect(Object.keys(CATEGORY_META).sort()).toEqual([...REQUIRED_CATEGORIES].sort());
    expect(Object.keys(RARITY_META).sort()).toEqual([...ALL_RARITIES].sort());

    for (const category of REQUIRED_CATEGORIES) {
      const meta = CATEGORY_META[category];
      expect(meta.id).toBe(category);
      expect(meta.label.trim().length).toBeGreaterThan(0);
      expect(meta.shortLabel.trim().length).toBeGreaterThan(0);
      expect(meta.description.trim().length).toBeGreaterThan(10);
      expect(meta.equipSlot.trim().length).toBeGreaterThan(0);
      expect(meta.icon.trim().length).toBeGreaterThan(0);
    }
  });

  it('guarantees >= 50 items per category (52 each) and >= 500 items total (520)', () => {
    for (const category of REQUIRED_CATEGORIES) {
      const items = getCategoryItems(category);
      expect(items.length).toBeGreaterThanOrEqual(50);
      expect(items.length).toBe(52);
      expect(CATALOG_STATS.byCategory[category]).toBe(items.length);
    }

    expect(ALL_SHOP_ITEMS.length).toBeGreaterThanOrEqual(500);
    expect(ALL_SHOP_ITEMS.length).toBe(520);
    expect(CATALOG_STATS.totalItems).toBe(ALL_SHOP_ITEMS.length);
    expect(SHOP_ITEM_MAP.size).toBe(ALL_SHOP_ITEMS.length);
  });

  it('guarantees 100% unique item IDs globally and valid category tagging', () => {
    const idSet = new Set<string>();
    for (const item of ALL_SHOP_ITEMS) {
      expect(typeof item.id).toBe('string');
      expect(item.id.trim()).toBe(item.id);
      expect(item.id.length).toBeGreaterThan(3);
      expect(idSet.has(item.id)).toBe(false);
      idSet.add(item.id);

      expect(getShopItemById(item.id)).toBe(item);
      expect(CATALOG_BY_CATEGORY[item.category]).toContain(item);
    }
    expect(idSet.size).toBe(ALL_SHOP_ITEMS.length);
    expect(getShopItemById(undefined)).toBeUndefined();
    expect(getShopItemById('non-existent-item-id')).toBeUndefined();
  });

  it('guarantees 100% unique non-empty Vietnamese names per category with zero stub names', () => {
    for (const category of REQUIRED_CATEGORIES) {
      const items = CATALOG_BY_CATEGORY[category];
      const names = new Set<string>();

      for (const item of items) {
        const trimmedName = item.name.trim();
        expect(trimmedName.length).toBeGreaterThanOrEqual(3);
        expect(trimmedName).toBe(item.name);
        expect(STUB_NAME_PATTERN.test(trimmedName)).toBe(false);
        expect(names.has(trimmedName.toLowerCase())).toBe(false);
        names.add(trimmedName.toLowerCase());

        expect(item.description.trim().length).toBeGreaterThanOrEqual(8);
        expect(STUB_NAME_PATTERN.test(item.description)).toBe(false);
      }

      expect(names.size).toBe(items.length);
    }
  });

  it('enforces >= 2 free starter items, finite integer prices >= 0, and all 5 rarities in every category', () => {
    for (const category of REQUIRED_CATEGORIES) {
      const items = CATALOG_BY_CATEGORY[category];
      const freeItems = items.filter((item) => item.price === 0);
      expect(freeItems.length).toBeGreaterThanOrEqual(2);

      const raritiesPresent = new Set<Rarity>();
      for (const item of items) {
        expect(Number.isFinite(item.price)).toBe(true);
        expect(Number.isInteger(item.price)).toBe(true);
        expect(item.price).toBeGreaterThanOrEqual(0);
        expect(ALL_RARITIES).toContain(item.rarity);
        raritiesPresent.add(item.rarity);
      }

      for (const rarity of ALL_RARITIES) {
        expect(raritiesPresent.has(rarity)).toBe(true);
      }
    }

    expect(FREE_STARTER_ITEM_IDS.length).toBeGreaterThanOrEqual(20);
    expect(CATALOG_STATS.freeCount).toBe(FREE_STARTER_ITEM_IDS.length);

    // Default equipped loadout must map to real free starter items in matching categories
    for (const meta of SHOP_CATEGORY_LIST) {
      const equippedId = DEFAULT_EQUIPPED_IDS[meta.equipSlot];
      const item = getShopItemById(equippedId);
      expect(item).toBeDefined();
      expect(item?.category).toBe(meta.id);
      expect(item?.price).toBe(0);
    }
  });

  it('validates rich, real category-specific config schemas for all 520 items', () => {
    // 1. Titles
    for (const item of TITLES_CATALOG) {
      expect(getTitleById(item.id)).toBe(item);
      expect(item.config.style.length).toBeGreaterThan(0);
      expect(item.config.colors.length).toBeGreaterThanOrEqual(2);
      expect(item.config.colors.every((c) => typeof c === 'string' && c.length > 0)).toBe(true);
      expect(item.config.glowColor.length).toBeGreaterThan(0);
      expect(item.config.icon.length).toBeGreaterThan(0);
      expect(Number.isFinite(item.config.animSpeed) && item.config.animSpeed > 0).toBe(true);
    }

    // 2. Badges
    for (const item of BADGES_CATALOG) {
      expect(getBadgeById(item.id)).toBe(item);
      expect(item.config.shape.length).toBeGreaterThan(0);
      expect(item.config.glyph.length).toBeGreaterThan(0);
      expect(item.config.primary.length).toBeGreaterThan(0);
      expect(item.config.secondary.length).toBeGreaterThan(0);
      expect(item.config.accent.length).toBeGreaterThan(0);
      expect(typeof item.config.shimmer).toBe('boolean');
    }

    // 3. UI Effects
    for (const item of UI_EFFECTS_CATALOG) {
      expect(getUiEffectById(item.id)).toBe(item);
      expect(item.config.effectType.length).toBeGreaterThan(0);
      expect(item.config.primary.length).toBeGreaterThan(0);
      expect(item.config.secondary.length).toBeGreaterThan(0);
      expect(item.config.glowAlpha).toBeGreaterThan(0);
      expect(item.config.glowAlpha).toBeLessThanOrEqual(1);
      expect(item.config.borderWidth).toBeGreaterThan(0);
      expect(item.config.speed).toBeGreaterThan(0);
    }

    // 4. Sound Packs
    for (const item of SOUND_PACKS_CATALOG) {
      expect(getSoundPackById(item.id)).toBe(item);
      const cfg = item.config;
      expect(VALID_OSCILLATOR_WAVES.has(cfg.wave)).toBe(true);
      expect(VALID_OSCILLATOR_WAVES.has(cfg.subWave)).toBe(true);
      expect(Number.isFinite(cfg.baseFreq) && cfg.baseFreq > 0).toBe(true);
      expect(Number.isFinite(cfg.harmonicRatio) && cfg.harmonicRatio > 0).toBe(true);
      expect(Number.isFinite(cfg.attackMs) && cfg.attackMs > 0).toBe(true);
      expect(Number.isFinite(cfg.decayMs) && cfg.decayMs > 0).toBe(true);
      expect(Number.isFinite(cfg.filterFreq) && cfg.filterFreq > 0).toBe(true);
      expect(Number.isFinite(cfg.filterQ) && cfg.filterQ > 0).toBe(true);
      expect(cfg.noiseMix).toBeGreaterThanOrEqual(0);
      expect(cfg.noiseMix).toBeLessThanOrEqual(1);
      expect(cfg.chordIntervals.length).toBeGreaterThanOrEqual(2);
      expect(cfg.chordIntervals.every((r) => Number.isFinite(r) && r > 0)).toBe(true);
      expect(Number.isFinite(cfg.clickFreq) && cfg.clickFreq > 0).toBe(true);
      expect(cfg.coinFreqs).toHaveLength(3);
      expect(cfg.coinFreqs.every((f) => Number.isFinite(f) && f > 0)).toBe(true);
      expect(cfg.style.length).toBeGreaterThan(0);
    }

    // 5. Backgrounds
    for (const item of BACKGROUNDS_CATALOG) {
      expect(getBackgroundById(item.id)).toBe(item);
      const cfg = item.config;
      expect(cfg.mode.length).toBeGreaterThan(0);
      expect(cfg.palette).toHaveLength(3);
      expect(cfg.palette.every((c) => typeof c === 'string' && c.length > 0)).toBe(true);
      expect(Number.isFinite(cfg.density) && cfg.density > 0).toBe(true);
      expect(Number.isFinite(cfg.speed) && cfg.speed > 0).toBe(true);
      expect(cfg.opacity).toBeGreaterThan(0);
      expect(cfg.opacity).toBeLessThanOrEqual(1);
    }

    // 6. Task Effects
    for (const item of TASK_EFFECTS_CATALOG) {
      expect(getTaskEffectById(item.id)).toBe(item);
      const cfg = item.config;
      expect(cfg.pattern.length).toBeGreaterThan(0);
      expect(cfg.colors.length).toBeGreaterThanOrEqual(2);
      expect(Number.isInteger(cfg.count) && cfg.count > 0).toBe(true);
      expect(typeof cfg.screenShake).toBe('boolean');
      expect(Number.isFinite(cfg.durationMs) && cfg.durationMs > 0).toBe(true);
    }

    // 7. Cursor Trails
    for (const item of CURSOR_TRAILS_CATALOG) {
      expect(getCursorTrailById(item.id)).toBe(item);
      const cfg = item.config;
      expect(cfg.style.length).toBeGreaterThan(0);
      expect(cfg.colors.length).toBeGreaterThanOrEqual(2);
      expect(Number.isFinite(cfg.size) && cfg.size > 0).toBe(true);
      expect(Number.isFinite(cfg.lifeMs) && cfg.lifeMs > 0).toBe(true);
      expect(Number.isFinite(cfg.gravity)).toBe(true);
      expect(Number.isFinite(cfg.glow) && cfg.glow >= 0).toBe(true);
    }

    // 8. Click Effects
    for (const item of CLICK_EFFECTS_CATALOG) {
      expect(getClickEffectById(item.id)).toBe(item);
      const cfg = item.config;
      expect(cfg.burst.length).toBeGreaterThan(0);
      expect(cfg.colors.length).toBeGreaterThanOrEqual(2);
      expect(Number.isInteger(cfg.count) && cfg.count > 0).toBe(true);
      expect(Number.isFinite(cfg.radius) && cfg.radius > 0).toBe(true);
      expect(Number.isFinite(cfg.lifeMs) && cfg.lifeMs > 0).toBe(true);
    }

    // 9. Avatars
    for (const item of AVATARS_CATALOG) {
      expect(getAvatarById(item.id)).toBe(item);
      const cfg = item.config;
      expect(cfg.archetype.length).toBeGreaterThan(0);
      expect(cfg.bgColors).toHaveLength(2);
      expect(cfg.bgColors.every((c) => typeof c === 'string' && c.length > 0)).toBe(true);
      expect(cfg.skinOrCore.length).toBeGreaterThan(0);
      expect(cfg.accent.length).toBeGreaterThan(0);
      expect(cfg.hairOrCrown.length).toBeGreaterThan(0);
      expect(cfg.accessory.length).toBeGreaterThan(0);
      expect(cfg.eyeStyle.length).toBeGreaterThan(0);
      expect(Number.isFinite(cfg.seed)).toBe(true);
    }

    // 10. Avatar Frames
    for (const item of AVATAR_FRAMES_CATALOG) {
      expect(getAvatarFrameById(item.id)).toBe(item);
      const cfg = item.config;
      expect(cfg.frameStyle.length).toBeGreaterThan(0);
      expect(cfg.colors.length).toBeGreaterThanOrEqual(2);
      expect(Number.isFinite(cfg.speed) && cfg.speed > 0).toBe(true);
      expect(Number.isFinite(cfg.glow) && cfg.glow >= 0).toBe(true);
    }
  });
});

describe('20-Theme System & Canonical Resolution', () => {
  const REQUIRED_THEME_CATEGORIES: ThemeCategory[] = ['basic', 'modern', 'nature', 'seasonal'];
  const EXPECTED_FREE_THEMES: CanonicalThemeId[] = [
    'light',
    'dark',
    'paper',
    'high-contrast',
    'cattien',
    'ocean',
  ];

  it('defines 20 unique themes spanning all 4 categories with valid pricing and swatches', () => {
    expect(THEME_CATALOG.length).toBeGreaterThanOrEqual(16);
    expect(THEME_CATALOG.length).toBe(20);

    const ids = new Set<string>();
    const categoriesPresent = new Set<ThemeCategory>();

    for (const theme of THEME_CATALOG) {
      expect(ids.has(theme.id)).toBe(false);
      ids.add(theme.id);
      categoriesPresent.add(theme.category);

      expect(theme.label.trim().length).toBeGreaterThan(0);
      expect(theme.shortLabel.trim().length).toBeGreaterThan(0);
      expect(theme.description.trim().length).toBeGreaterThan(10);
      expect(theme.swatches).toHaveLength(3);
      expect(theme.swatches.every((hex) => /^#[0-9A-Fa-f]{6}$/.test(hex))).toBe(true);

      if (theme.free) {
        expect(theme.coinPrice).toBe(0);
      } else {
        expect(Number.isInteger(theme.coinPrice) && theme.coinPrice > 0).toBe(true);
      }
    }

    for (const category of REQUIRED_THEME_CATEGORIES) {
      expect(categoriesPresent.has(category)).toBe(true);
      expect(THEME_CATEGORY_LABELS[category].trim().length).toBeGreaterThan(0);
    }

    expect(FREE_THEME_IDS.size).toBe(6);
    for (const freeId of EXPECTED_FREE_THEMES) {
      expect(FREE_THEME_IDS.has(freeId)).toBe(true);
    }
    expect(DARK_THEME_IDS.size).toBe(10);
  });

  it('resolves legacy festive alias, dark detection, and appearance settings safely', () => {
    expect(resolveCanonicalThemeId('festive')).toBe('tet');
    expect(resolveCanonicalThemeId('festive', 'tet')).toBe('tet');
    expect(resolveCanonicalThemeId('festive', 'xmas')).toBe('xmas');
    expect(resolveCanonicalThemeId('cyberpunk')).toBe('cyberpunk');
    expect(resolveCanonicalThemeId('nonexistent-theme')).toBe('light');
    expect(resolveCanonicalThemeId(undefined)).toBe('light');

    expect(isThemeDark('dark')).toBe(true);
    expect(isThemeDark('tokyo-night')).toBe(true);
    expect(isThemeDark('light')).toBe(false);
    expect(isThemeDark('high-contrast', false)).toBe(false);
    expect(isThemeDark('high-contrast', true)).toBe(true);
    expect(isThemeDark('festive', false, 'tet')).toBe(false);

    expect(getThemeMeta('festive', 'xmas').id).toBe('xmas');

    const normalizedFestive = normalizeSettings({
      theme: 'festive',
      festiveVariant: 'xmas',
      borderRadius: 'pill',
      lowSpecMode: true,
    });
    expect(normalizedFestive.theme).toBe('xmas');
    expect(normalizedFestive.themePack).toBe('xmas');
    expect(normalizedFestive.borderRadius).toBe('pill');
    expect(normalizedFestive.reduceMotion).toBe(true);
  });
});

describe('Shop v3.0 Extension Catalogs (Banners, Chat Bubbles, Stickers, Pets, BGM, Animated Themes)', () => {
  it('registers all 6 v3.0 categories with globally unique IDs, free starters, and valid pricing', () => {
    expect(V3_SHOP_CATEGORY_LIST).toHaveLength(6);
    expect(Object.keys(V3_CATEGORY_META).sort()).toEqual([
      'animated_themes',
      'banners',
      'bgm_packs',
      'chat_bubbles',
      'pets',
      'stickers',
    ]);
    expect(ALL_V3_EXTENSION_ITEMS.length).toBe(
      BANNERS_CATALOG.length +
        CHAT_BUBBLES_CATALOG.length +
        STICKERS_CATALOG.length +
        PETS_CATALOG.length +
        BGM_PACKS_CATALOG.length +
        ANIMATED_THEMES_CATALOG.length,
    );
    expect(ALL_V3_EXTENSION_ITEMS.length).toBe(62);
    expect(ALL_CATALOG_ITEMS.length).toBe(520 + 62);
    expect(V3_FREE_STARTER_ITEM_IDS.length).toBe(12);
    expect(ALL_FREE_STARTER_ITEM_IDS.length).toBe(FREE_STARTER_ITEM_IDS.length + 12);

    const globalIds = new Set<string>();
    for (const item of ALL_CATALOG_ITEMS) {
      expect(globalIds.has(item.id)).toBe(false);
      globalIds.add(item.id);
      expect(getAnyCatalogItemById(item.id)).toBe(item);
    }

    for (const cat of Object.keys(V3_CATALOG_BY_CATEGORY) as Array<keyof typeof V3_CATALOG_BY_CATEGORY>) {
      const items = V3_CATALOG_BY_CATEGORY[cat];
      expect(items.length).toBeGreaterThanOrEqual(6);
      expect(items.some((i) => i.price === 0)).toBe(true);
      for (const item of items) {
        expect(item.name.trim().length).toBeGreaterThanOrEqual(3);
        expect(STUB_NAME_PATTERN.test(item.name)).toBe(false);
        expect(Number.isInteger(item.price) && item.price >= 0).toBe(true);
        expect(ALL_RARITIES).toContain(item.rarity);
      }
    }
  });

  it('validates typed getters and Study Pet 4-stage evolution resolution', () => {
    expect(getBannerById('banner_binh_minh_hoc_thuat')?.price).toBe(0);
    expect(getChatBubbleById('bubble_tinh_gian_xanh')?.price).toBe(0);
    expect(getStickerPackById('sticker_hoc_tap_co_ban')?.config.stickers.length).toBe(6);
    expect(getBgmPackById('bgm_lofi_hoc_tap')?.config.mode).toBe('lofi');
    expect(getAnimatedThemeById('anim_theme_sao_dem_tinh_lang')?.price).toBe(0);

    const starterPet = getPetById('pet_cu_tri_thuc');
    expect(starterPet).toBeDefined();
    expect(resolvePetEvolutionStage(0, starterPet!).stage).toBe(1);
    expect(resolvePetEvolutionStage(150, starterPet!).stage).toBe(2);
    expect(resolvePetEvolutionStage(500, starterPet!).stage).toBe(3);
    expect(resolvePetEvolutionStage(1200, starterPet!).stage).toBe(4);
  });
});
