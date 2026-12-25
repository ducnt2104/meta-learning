import { describe, expect, it } from 'vitest';
import {
  ALL_CATALOG_ITEMS,
  ALL_SHOP_ITEMS,
  ALL_V3_EXTENSION_ITEMS,
} from '@/catalog';
import { PHASE2_EXPANSION_ITEMS } from '@/catalog/phase2Expansion';
import {
  isPhase2ItemId,
  resolvePhase2VisualMeta,
} from '@/catalog/phase2ExpansionLoader';
import { SHOP_MEGA_GROUPS, SUB_TAB_TO_MEGA } from '@/catalog/shopTaxonomy';
import { buildSanitizedPresetLoadout } from '@/contexts/EconomyContext';
import { THEME_CATALOG, isPhase2ThemeId } from '@/contexts/ThemeContext';
import { computePetBuffs } from '@/components/shop/StudyPetWidget';
import {
  buildPhase2SoundRecipe,
  getActiveSoundPack,
  setActiveSoundPack,
} from '@/effects/soundEngine';
import { computeRpgLevel, formatCompactNumber } from '@/lib/format';
import type { EquippedLoadout } from '@/types';

describe('Phase 2 Frontend — 1,080 Distinct Catalog Items, 6 Mega Tabs, Pet Buffs & Level Parity', () => {
  it('preserves all 602 legacy IDs and expands cleanly to >= 1,050 unique items (1,080 exact)', () => {
    const legacyIds = [
      ...ALL_SHOP_ITEMS.map((i) => i.id),
      ...ALL_V3_EXTENSION_ITEMS.map((i) => i.id),
      ...THEME_CATALOG.map((t) => t.id),
    ];
    expect(legacyIds.length).toBe(602);
    expect(new Set(legacyIds).size).toBe(602);

    expect(PHASE2_EXPANSION_ITEMS.length).toBe(478);

    const allIds = [...legacyIds, ...PHASE2_EXPANSION_ITEMS.map((i) => i.id)];
    expect(allIds.length).toBe(1080);
    expect(new Set(allIds).size).toBe(1080);

    const legacySet = new Set(legacyIds);
    for (const oldItem of ALL_CATALOG_ITEMS) {
      expect(legacySet.has(oldItem.id)).toBe(true);
    }
  });

  it('maps every sub-category into exactly one of the 6 Mega Tabs with zero orphans', () => {
    expect(SHOP_MEGA_GROUPS).toHaveLength(6);
    const seen = new Set<string>();
    for (const group of SHOP_MEGA_GROUPS) {
      expect(group.subTabs.length).toBeGreaterThanOrEqual(2);
      expect(group.subTabs).toContain(group.defaultSubTab);
      for (const sub of group.subTabs) {
        expect(seen.has(sub)).toBe(false);
        seen.add(sub);
        expect(SUB_TAB_TO_MEGA[sub]).toBe(group.id);
      }
    }
    expect(seen.size).toBe(Object.keys(SUB_TAB_TO_MEGA).length);
  });

  it('validates every Phase 2 expansion item has metadata, engine, style, and non-negative price', () => {
    const validEngines = new Set(['svg', 'canvas2d', 'webgl2', 'glb3d', 'webaudio', 'audio_stream']);
    const validMega = new Set(SHOP_MEGA_GROUPS.map((g) => g.id));
    for (const item of PHASE2_EXPANSION_ITEMS) {
      expect(item.id.length).toBeGreaterThan(3);
      expect(item.name.trim().length).toBeGreaterThan(2);
      expect(item.price).toBeGreaterThanOrEqual(0);
      expect(validEngines.has(item.engine)).toBe(true);
      expect(validMega.has(item.mega_group)).toBe(true);
      expect(item.colors).toHaveLength(3);
    }
  });

  it('matches backend profile_radar.rs::compute_pet_buffs 1:1 across all rarities and stages', () => {
    // Common stage 1 owl (cu_ triggers wrongReviewReminder at stage 1, no streakShield)
    expect(computePetBuffs('pet_cu_tri_thuc', 0)).toEqual({
      mlcBonusPct: 2,
      expBonusPct: 3,
      streakShield: false,
      wrongReviewReminder: true,
    });
    // Common stage 3 owl -> still no streakShield (matches BE)
    expect(computePetBuffs('pet_cu_tri_thuc', 600)).toEqual({
      mlcBonusPct: 6,
      expBonusPct: 9,
      streakShield: false,
      wrongReviewReminder: true,
    });
    // Rare stage 1 non-owl -> no wrongReviewReminder until stage >= 2
    expect(computePetBuffs('pet_cao_bac_cuc', 0)).toEqual({
      mlcBonusPct: 5,
      expBonusPct: 8,
      streakShield: false,
      wrongReviewReminder: false,
    });
    // Epic stage 3 vs stage 4 streakShield boundary
    expect(computePetBuffs('pet_ky_lan_sao', 600)).toEqual({
      mlcBonusPct: 16,
      expBonusPct: 21,
      streakShield: false,
      wrongReviewReminder: true,
    });
    expect(computePetBuffs('pet_ky_lan_sao', 1500)).toEqual({
      mlcBonusPct: 20,
      expBonusPct: 26,
      streakShield: true,
      wrongReviewReminder: true,
    });
    // Legendary stage 1 vs stage 2 streakShield boundary
    expect(computePetBuffs('pet_rong_ngoc_bich', 0)).toEqual({
      mlcBonusPct: 11,
      expBonusPct: 16,
      streakShield: false,
      wrongReviewReminder: false,
    });
    expect(computePetBuffs('pet_rong_ngoc_bich', 200)).toEqual({
      mlcBonusPct: 16,
      expBonusPct: 22,
      streakShield: true,
      wrongReviewReminder: true,
    });
    // Mythic stage 4 -> +34% MLC / +47% EXP / streakShield = true
    expect(computePetBuffs('pet_linh_thu_thien_ha', 1500)).toEqual({
      mlcBonusPct: 34,
      expBonusPct: 47,
      streakShield: true,
      wrongReviewReminder: true,
    });
  });

  it('recognizes snd_p2_* / theme:theme_p2_* IDs and builds distinct Phase 2 audio & visual metadata', () => {
    expect(isPhase2ItemId('snd_p2_ngoc_trai_05')).toBe(true);
    expect(isPhase2ItemId('bgm_p2_ngan_ha_01')).toBe(true);
    expect(isPhase2ThemeId('theme:theme_p2_ngoc_trai_05')).toBe(true);
    expect(isPhase2ThemeId('theme_p2_bot_bien_17')).toBe(true);
    expect(isPhase2ThemeId('cyberpunk')).toBe(false);

    setActiveSoundPack('snd_p2_ngoc_trai_05');
    expect(getActiveSoundPack()).toBe('snd_p2_ngoc_trai_05');
    const recipe = buildPhase2SoundRecipe('snd_p2_ngoc_trai_05');
    expect(recipe.baseFreq).toBeGreaterThanOrEqual(200);
    expect(recipe.coinFreqs).toHaveLength(3);

    const visual = resolvePhase2VisualMeta('ban_p2_quang_tu_13');
    expect(visual.colors).toHaveLength(3);
    expect(visual.name.length).toBeGreaterThan(2);
  });

  it('restores ALL preset slots including Phase 2 themes, animated_theme, and v3 slots while blocking unowned items', () => {
    const owned = new Set([
      'ava_p2_ngan_ha_01',
      'frame_p2_mat_meo_19',
      'theme:theme_p2_bot_bien_17',
      'ban_p2_ngan_ha_01',
      'bub_p2_ngan_ha_01',
      'pet_p2_vuc_tham_07',
      'bgm_p2_ngan_ha_01',
      'anim_p2_ngan_ha_01',
      'stk_p2_ngan_ha_01',
    ]);
    const current: EquippedLoadout = {
      avatar: 'avatar_hoc_gia_lam',
      theme: 'light',
      banner: null,
      chat_bubble: null,
      pet_id: null,
      bgm_pack: null,
      animated_theme: null,
      stickers: [],
    };
    const preset: EquippedLoadout = {
      avatar: 'ava_p2_ngan_ha_01',
      avatar_frame: 'frame_p2_mat_meo_19',
      theme: 'theme:theme_p2_bot_bien_17',
      banner: 'ban_p2_ngan_ha_01',
      chat_bubble: 'bub_p2_ngan_ha_01',
      pet_id: 'pet_p2_vuc_tham_07',
      bgm_pack: 'bgm_p2_ngan_ha_01',
      animated_theme: 'anim_p2_ngan_ha_01',
      stickers: ['stk_p2_ngan_ha_01', 'unowned_sticker_99'],
      badge: 'unowned_badge_99',
    };

    const result = buildSanitizedPresetLoadout(
      current,
      preset,
      (id) => owned.has(id),
      (id) => owned.has(id) || owned.has(`theme:${id}`)
    );

    expect(result.avatar).toBe('ava_p2_ngan_ha_01');
    expect(result.avatar_frame).toBe('frame_p2_mat_meo_19');
    expect(result.theme).toBe('theme:theme_p2_bot_bien_17');
    expect(result.banner).toBe('ban_p2_ngan_ha_01');
    expect(result.chat_bubble).toBe('bub_p2_ngan_ha_01');
    expect(result.pet_id).toBe('pet_p2_vuc_tham_07');
    expect(result.bgm_pack).toBe('bgm_p2_ngan_ha_01');
    expect(result.animated_theme).toBe('anim_p2_ngan_ha_01');
    expect(result.stickers).toEqual(['stk_p2_ngan_ha_01']);
    expect(result.badge).toBeUndefined();
  });

  it('matches nonlinear RPG level curve so 10,003,940 EXP displays Lv.283 / 10M EXP', () => {
    const info = computeRpgLevel(10_003_940);
    expect(info.level).toBe(283);
    expect(formatCompactNumber(info.exp)).toBe('10M');
  });
});
