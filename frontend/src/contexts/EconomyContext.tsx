import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CATALOG_BY_CATEGORY,
  CATEGORY_META,
  DEFAULT_EQUIPPED_IDS,
  FREE_STARTER_ITEM_IDS,
  SHOP_CATEGORY_LIST,
} from '@/catalog';
import {
  DEFAULT_EFFECT_TOGGLES,
  type EffectIntensity,
  type EffectToggles,
  type EffectsPreviewOverride,
  type EquipSlotKey,
  type ShopCategoryId,
} from '@/catalog/types';
import { useAuth } from '@/contexts/AuthContext';
import {
  FREE_THEME_IDS,
  isPhase2ThemeId,
  resolveCanonicalThemeId,
  useTheme,
  type CanonicalThemeId,
  type ThemeId,
} from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { AnimatedThemeCanvas } from '@/effects/AnimatedThemeCanvas';
import { EffectsStage } from '@/effects/EffectsStage';
import { detectDeviceTier, dispatchCoinFly, dispatchTaskEffect } from '@/effects/canvasEngine';
import {
  ensureAudioUnlocked,
  playSound,
  setActiveSoundPack,
  setSoundMasterVolume,
  setSoundMuted as applyEngineSoundMuted,
} from '@/effects/soundEngine';
import {
  createEconomyPreset,
  deleteEconomyPreset as apiDeleteEconomyPreset,
  equipEconomyPreset,
  getAuthToken,
  getEconomyLedger,
  getEconomyPresets,
  getEconomyWallet,
  updateEconomyPreset,
} from '@/lib/api';
import { realtimeWs } from '@/lib/ws';
import {
  getLocalCoinLedger,
  getLocalWalletState,
  putLocalCoinLedgerBatch,
  putLocalCoinLedgerEntry,
  saveLocalWalletState,
} from '@/lib/indexedDb';
import {
  enqueueCheckinMutation,
  enqueueEarnMutation,
  enqueueEquipMutation,
  enqueuePurchaseMutation,
  flushOutbox,
  getOutboxSnapshot,
  initOutboxAutoSync,
  onOutboxError,
  onOutboxWalletReconciled,
  subscribeOutboxStatus,
} from '@/lib/outboxSync';
import { generateUuidV7 } from '@/lib/uuidv7';
import {
  COIN_REWARD_RULES,
  computeStreakMultiplier,
  type CoinLedgerEntry,
  type CoinRewardReason,
  type EquippedLoadout,
  type LoadoutPreset,
  type SyncEngineStatus,
  type UserWallet,
} from '@/types';

// ============================================================
// Constants & Event Contracts
// ============================================================

export const EFFECTS_PREFS_STORAGE_KEY = 'metalearn_effects_prefs_v3';
export const AWARD_COIN_EVENT = 'metalearn:award-coin';
export const ONBOARDING_COMPLETED_EVENT = 'metalearn:onboarding-completed';
export const HANDBOOK_PROGRESS_EVENT = 'metalearn:handbook-progress';
export const MAX_LOADOUT_PRESETS = 12;
export const MAX_NEW_LOADOUT_PRESETS = 5;
export const MAX_CUSTOM_AVATAR_BYTES = 256 * 1024;

const FREE_STARTER_SET: ReadonlySet<string> = new Set(FREE_STARTER_ITEM_IDS);

const ALLOWED_AVATAR_DATA_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'data:image/webp;base64,',
  'data:image/gif;base64,',
] as const;

/** Mirrors backend canonical milestone tiers (50..300 MLC). */
export const CANONICAL_MILESTONE_REWARDS: Readonly<Record<string, number>> = {
  streak_3: 50,
  first_purchase: 50,
  earned_500: 50,
  first_exam: 50,
  first_module: 50,
  modules_5: 75,
  exams_5: 75,
  focus_5: 75,
  mistakes_5: 75,
  streak_7: 100,
  collector_5: 100,
  mistakes_10: 100,
  earned_1000: 100,
  modules_10: 150,
  exams_10: 150,
  focus_20: 150,
  handbook_all: 150,
  earned_2000: 150,
  streak_14: 200,
  collector_15: 200,
  mistakes_25: 200,
  modules_25: 250,
  exams_25: 250,
  focus_50: 250,
  streak_30: 300,
  collector_30: 300,
  earned_5000: 300,
};

export interface EconomyEffectToggles extends EffectToggles {
  /** Synchronized alias for `sounds` so both `sounds` and `soundPacks` keys work seamlessly. */
  soundPacks: boolean;
}

export interface StoredEffectsPrefs {
  effectToggles: EconomyEffectToggles;
  effectIntensity: EffectIntensity;
  masterVolume: number;
  soundMuted: boolean;
}

export interface AwardCoinEventDetail {
  reason: CoinRewardReason;
  idempotencyKey?: string;
  label?: string;
  originX?: number;
  originY?: number;
  amount?: number;
  metadata?: Record<string, unknown>;
}

export interface HandbookProgressEventDetail {
  chapterId?: string;
  readChapters?: string[];
}

export interface EarnCoinsOptions {
  idempotencyKey?: string;
  label?: string;
  originX?: number;
  originY?: number;
  amount?: number;
  metadata?: Record<string, unknown>;
  silent?: boolean;
}

export interface EarnActionResult {
  awarded: number;
  balance: number;
  duplicate: boolean;
  capped: boolean;
  reason: CoinRewardReason;
}

export interface CheckinActionResult {
  awarded: number;
  balance: number;
  dailyStreak: number;
  streakMultiplier: number;
  alreadyCheckedIn: boolean;
  checkinDate: string;
}

export interface PurchaseActionResult {
  purchased: boolean;
  alreadyOwned: boolean;
  insufficientCoins: boolean;
  balance: number;
  itemId: string;
}

export interface EconomyContextValue {
  wallet: UserWallet;
  ledger: CoinLedgerEntry[];
  loading: boolean;
  syncStatus: SyncEngineStatus;
  pendingCount: number;
  checkedInToday: boolean;
  streakMultiplier: number;
  nextCheckinReward: number;
  isOwned: (itemId: string) => boolean;
  isItemOwned: (itemId: string) => boolean;
  isThemeOwned: (themeId: CanonicalThemeId | ThemeId | string) => boolean;
  isEquipped: (category: ShopCategoryId, itemId: string) => boolean;
  equipV3Slot: (
    slot: 'banner' | 'chat_bubble' | 'pet_id' | 'bgm_pack' | 'animated_theme',
    itemId: string | null
  ) => boolean;
  setEquippedStickers: (stickerIds: string[]) => boolean;
  earnCoins: (reason: CoinRewardReason, opts?: EarnCoinsOptions) => EarnActionResult;
  dailyCheckin: (origin?: { x?: number; y?: number }) => CheckinActionResult;
  purchaseItem: (
    itemId: string,
    category: ShopCategoryId | 'themes',
    price: number
  ) => PurchaseActionResult;
  purchaseTheme: (themeId: CanonicalThemeId | string, price: number) => PurchaseActionResult;
  equipItem: (category: ShopCategoryId | 'themes', itemId: string) => boolean;
  unequipCategory: (category: ShopCategoryId) => void;
  shuffleLoadout: () => EquippedLoadout;
  syncPresetsFromServer: () => Promise<LoadoutPreset[]>;
  savePreset: (name: string) => Promise<LoadoutPreset | null>;
  renamePreset: (presetId: string, newName: string) => Promise<boolean>;
  applyPreset: (presetId: string) => Promise<boolean>;
  deletePreset: (presetId: string) => Promise<void>;
  setCustomAvatarUrl: (url: string | null) => boolean;
  markOnboardingComplete: () => void;
  markHandbookChapterRead: (chapterId: string) => { awarded: number; firstChapter: boolean };
  claimMilestone: (milestoneId: string, amount?: number, label?: string) => EarnActionResult;
  effectToggles: EconomyEffectToggles;
  updateEffectToggles: (partial: Partial<EconomyEffectToggles>) => void;
  effectIntensity: EffectIntensity;
  setEffectIntensity: (intensity: EffectIntensity) => void;
  masterVolume: number;
  setMasterVolume: (volume: number) => void;
  soundMuted: boolean;
  setSoundMuted: (muted: boolean) => void;
  previewOverride: EffectsPreviewOverride | null;
  setPreviewOverride: (override: EffectsPreviewOverride | null) => void;
  triggerTaskCelebration: (x?: number, y?: number, effectId?: string) => void;
  refreshWallet: () => Promise<void>;
  syncNow: () => Promise<void>;
}

// ============================================================
// Pure Date, Wallet & Preference Helpers
// ============================================================

/** Formats a UTC millisecond timestamp as Vietnam Standard Time (UTC+7) `YYYY-MM-DD`. */
export function getUtc7DateString(tsMs = Date.now()): string {
  const shifted = new Date(tsMs + 7 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffDaysYmd(aYmd: string, bYmd: string): number {
  const parse = (s: string): number | null => {
    const parts = s.trim().split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
    return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86_400_000);
  };
  const a = parse(aYmd);
  const b = parse(bYmd);
  if (a === null || b === null) return 999;
  return a - b;
}

function computeNextStreakLocal(
  lastCheckinDate: string | null | undefined,
  currentStreak: number,
  todayYmd: string
): { nextStreak: number; alreadyCheckedIn: boolean } {
  if (!lastCheckinDate || !lastCheckinDate.trim()) {
    return { nextStreak: 1, alreadyCheckedIn: false };
  }
  const diff = diffDaysYmd(todayYmd, lastCheckinDate);
  if (diff === 0) {
    return { nextStreak: Math.max(1, currentStreak), alreadyCheckedIn: true };
  }
  if (diff === 1) {
    return { nextStreak: Math.max(1, currentStreak + 1), alreadyCheckedIn: false };
  }
  if (diff < 0) {
    return { nextStreak: Math.max(1, currentStreak), alreadyCheckedIn: true };
  }
  return { nextStreak: 1, alreadyCheckedIn: false };
}

function createDefaultWallet(): UserWallet {
  const now = Date.now();
  const today = getUtc7DateString(now);
  const freeThemeKeys = Array.from(FREE_THEME_IDS).map((id) => `theme:${id}`);
  return {
    balance: 0,
    total_earned: 0,
    mlg_balance: 0,
    mlg_total_earned: 0,
    exp: 0,
    daily_streak: 0,
    last_checkin_date: null,
    owned_items: [...freeThemeKeys],
    equipped: {
      title: DEFAULT_EQUIPPED_IDS.title,
      badge: DEFAULT_EQUIPPED_IDS.badge,
      ui_effect: DEFAULT_EQUIPPED_IDS.ui_effect,
      sound_pack: DEFAULT_EQUIPPED_IDS.sound_pack,
      background: DEFAULT_EQUIPPED_IDS.background,
      task_effect: DEFAULT_EQUIPPED_IDS.task_effect,
      cursor_trail: DEFAULT_EQUIPPED_IDS.cursor_trail,
      click_effect: DEFAULT_EQUIPPED_IDS.click_effect,
      avatar: DEFAULT_EQUIPPED_IDS.avatar,
      avatar_frame: DEFAULT_EQUIPPED_IDS.avatar_frame,
      theme: 'light',
      custom_avatar_url: null,
      banner: null,
      chat_bubble: null,
      stickers: [],
      pet_id: null,
      bgm_pack: null,
      animated_theme: null,
    },
    presets: [],
    onboarding_completed_v1: false,
    read_handbook_chapters: [],
    claimed_milestones: [],
    daily_caps_date: today,
    daily_caps_used: {},
    daily_mlc_earned: 0,
    daily_target_counts: {},
    cosmetic_tiers: {},
    arena_tickets: 0,
    streak_freezes: 0,
    ai_pro_credits: 0,
    schema_version: 3,
    version: 1,
    updated_at_ms: now,
  };
}

/**
 * Safely merges a partial WebSocket or reward API payload onto the current wallet WITHOUT
 * ever wiping equipped loadout, custom avatar, presets, streak, owned_items, or milestones.
 * (Pillar 1 Root Cause Fix!)
 */
export function mergeWalletPatch(
  prev: UserWallet,
  incoming: Partial<UserWallet> & {
    patch_only?: boolean;
    items_granted?: string[];
  }
): UserWallet {
  const isPartialPatch =
    Boolean(incoming.patch_only) ||
    !Array.isArray(incoming.owned_items) ||
    !incoming.equipped;

  if (isPartialPatch) {
    const ownedSet = new Set<string>(prev.owned_items || []);
    if (Array.isArray(incoming.items_granted)) {
      for (const id of incoming.items_granted) {
        if (typeof id === 'string' && id.trim()) ownedSet.add(id.trim());
      }
    }
    if (Array.isArray(incoming.owned_items)) {
      for (const id of incoming.owned_items) {
        if (typeof id === 'string' && id.trim()) ownedSet.add(id.trim());
      }
    }
    return {
      ...prev,
      balance:
        typeof incoming.balance === 'number' && Number.isFinite(incoming.balance)
          ? Math.max(0, Math.round(incoming.balance))
          : prev.balance,
      mlg_balance:
        typeof incoming.mlg_balance === 'number' && Number.isFinite(incoming.mlg_balance)
          ? Math.max(0, Math.round(incoming.mlg_balance))
          : prev.mlg_balance ?? 0,
      total_earned:
        typeof incoming.total_earned === 'number' && Number.isFinite(incoming.total_earned)
          ? Math.max(prev.total_earned, Math.round(incoming.total_earned))
          : prev.total_earned,
      mlg_total_earned:
        typeof incoming.mlg_total_earned === 'number' && Number.isFinite(incoming.mlg_total_earned)
          ? Math.max(prev.mlg_total_earned ?? 0, Math.round(incoming.mlg_total_earned))
          : prev.mlg_total_earned ?? 0,
      exp:
        typeof incoming.exp === 'number' && Number.isFinite(incoming.exp)
          ? Math.max(0, Math.round(incoming.exp))
          : prev.exp,
      daily_streak:
        typeof incoming.daily_streak === 'number' && Number.isFinite(incoming.daily_streak)
          ? Math.max(0, Math.round(incoming.daily_streak))
          : prev.daily_streak,
      streak_freezes:
        typeof incoming.streak_freezes === 'number'
          ? incoming.streak_freezes
          : prev.streak_freezes,
      ai_pro_credits:
        typeof incoming.ai_pro_credits === 'number'
          ? incoming.ai_pro_credits
          : prev.ai_pro_credits,
      arena_tickets:
        typeof incoming.arena_tickets === 'number'
          ? incoming.arena_tickets
          : prev.arena_tickets,
      daily_mlc_earned:
        typeof incoming.daily_mlc_earned === 'number'
          ? incoming.daily_mlc_earned
          : prev.daily_mlc_earned,
      owned_items: Array.from(ownedSet),
      version:
        typeof incoming.version === 'number'
          ? Math.max(prev.version, incoming.version)
          : prev.version,
      updated_at_ms: Math.max(prev.updated_at_ms, Date.now()),
    };
  }

  return normalizeWallet(incoming);
}

function normalizeWallet(raw: Partial<UserWallet> | null | undefined): UserWallet {
  const base = createDefaultWallet();
  if (!raw) return base;
  const today = getUtc7DateString();
  const capsDate = raw.daily_caps_date || today;
  const capsReset = capsDate !== today;

  const ownedSet = new Set<string>(base.owned_items);
  for (const item of raw.owned_items || []) {
    if (typeof item === 'string' && item.trim()) {
      ownedSet.add(item.trim());
    }
  }

  const equippedRaw = raw.equipped || {};
  const equipped: EquippedLoadout = {
    title: equippedRaw.title !== undefined ? equippedRaw.title : base.equipped.title,
    badge: equippedRaw.badge !== undefined ? equippedRaw.badge : base.equipped.badge,
    ui_effect: equippedRaw.ui_effect !== undefined ? equippedRaw.ui_effect : base.equipped.ui_effect,
    sound_pack:
      equippedRaw.sound_pack !== undefined ? equippedRaw.sound_pack : base.equipped.sound_pack,
    background:
      equippedRaw.background !== undefined ? equippedRaw.background : base.equipped.background,
    task_effect:
      equippedRaw.task_effect !== undefined ? equippedRaw.task_effect : base.equipped.task_effect,
    cursor_trail:
      equippedRaw.cursor_trail !== undefined ? equippedRaw.cursor_trail : base.equipped.cursor_trail,
    click_effect:
      equippedRaw.click_effect !== undefined ? equippedRaw.click_effect : base.equipped.click_effect,
    avatar: equippedRaw.avatar !== undefined ? equippedRaw.avatar : base.equipped.avatar,
    avatar_frame:
      equippedRaw.avatar_frame !== undefined ? equippedRaw.avatar_frame : base.equipped.avatar_frame,
    theme: equippedRaw.theme !== undefined ? equippedRaw.theme : base.equipped.theme,
    custom_avatar_url:
      equippedRaw.custom_avatar_url !== undefined ? equippedRaw.custom_avatar_url : null,
    banner: equippedRaw.banner !== undefined ? equippedRaw.banner : null,
    chat_bubble: equippedRaw.chat_bubble !== undefined ? equippedRaw.chat_bubble : null,
    stickers: Array.isArray(equippedRaw.stickers)
      ? equippedRaw.stickers.filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
      : [],
    pet_id: equippedRaw.pet_id !== undefined ? equippedRaw.pet_id : null,
    bgm_pack: equippedRaw.bgm_pack !== undefined ? equippedRaw.bgm_pack : null,
    animated_theme:
      equippedRaw.animated_theme !== undefined ? equippedRaw.animated_theme : null,
  };

  return {
    id: raw.id,
    user_id: raw.user_id,
    balance: Math.max(0, Math.round(Number(raw.balance) || 0)),
    total_earned: Math.max(0, Math.round(Number(raw.total_earned) || 0)),
    mlg_balance: Math.max(0, Math.round(Number(raw.mlg_balance) || 0)),
    mlg_total_earned: Math.max(0, Math.round(Number(raw.mlg_total_earned) || 0)),
    exp: Math.max(0, Math.round(Number(raw.exp) || 0)),
    daily_streak: Math.max(0, Math.round(Number(raw.daily_streak) || 0)),
    last_checkin_date: raw.last_checkin_date ?? null,
    owned_items: Array.from(ownedSet),
    equipped,
    presets: Array.isArray(raw.presets) ? raw.presets.slice(0, MAX_LOADOUT_PRESETS) : [],
    onboarding_completed_v1: Boolean(raw.onboarding_completed_v1),
    read_handbook_chapters: Array.isArray(raw.read_handbook_chapters)
      ? Array.from(new Set(raw.read_handbook_chapters.filter((s) => typeof s === 'string' && s.trim())))
      : [],
    claimed_milestones: Array.isArray(raw.claimed_milestones)
      ? Array.from(new Set(raw.claimed_milestones.filter((s) => typeof s === 'string' && s.trim())))
      : [],
    daily_caps_date: today,
    daily_caps_used: capsReset ? {} : { ...(raw.daily_caps_used || {}) },
    daily_mlc_earned: capsReset ? 0 : Math.max(0, Math.round(Number(raw.daily_mlc_earned) || 0)),
    daily_target_counts: capsReset ? {} : { ...(raw.daily_target_counts || {}) },
    cosmetic_tiers: raw.cosmetic_tiers ? { ...raw.cosmetic_tiers } : {},
    arena_tickets: Math.max(0, Math.round(Number(raw.arena_tickets) || 0)),
    streak_freezes: Math.max(0, Math.round(Number(raw.streak_freezes) || 0)),
    ai_pro_credits: Math.max(0, Math.round(Number(raw.ai_pro_credits) || 0)),
    schema_version: Math.max(1, Math.round(Number(raw.schema_version) || 3)),
    version: Math.max(1, Math.round(Number(raw.version) || 1)),
    updated_at_ms: Math.max(0, Math.round(Number(raw.updated_at_ms) || Date.now())),
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

function defaultEffectsPrefs(): StoredEffectsPrefs {
  const tier = detectDeviceTier();
  const toggles: EconomyEffectToggles = {
    ...DEFAULT_EFFECT_TOGGLES,
    soundPacks: DEFAULT_EFFECT_TOGGLES.sounds,
  };
  return {
    effectToggles: toggles,
    effectIntensity: tier.recommendedIntensity === 'off' ? 'low' : tier.recommendedIntensity,
    masterVolume: 0.45,
    soundMuted: false,
  };
}

function loadEffectsPrefs(): StoredEffectsPrefs {
  const fallback = defaultEffectsPrefs();
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(EFFECTS_PREFS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Omit<StoredEffectsPrefs, 'effectToggles'>> & {
      effectToggles?: Partial<EconomyEffectToggles>;
    };
    const rawToggles: Partial<EconomyEffectToggles> = parsed.effectToggles || {};
    const soundsEnabled =
      typeof rawToggles.sounds === 'boolean'
        ? rawToggles.sounds
        : typeof rawToggles.soundPacks === 'boolean'
        ? rawToggles.soundPacks
        : fallback.effectToggles.sounds;

    const toggles: EconomyEffectToggles = {
      backgrounds:
        typeof rawToggles.backgrounds === 'boolean'
          ? rawToggles.backgrounds
          : fallback.effectToggles.backgrounds,
      cursorTrails:
        typeof rawToggles.cursorTrails === 'boolean'
          ? rawToggles.cursorTrails
          : fallback.effectToggles.cursorTrails,
      clickEffects:
        typeof rawToggles.clickEffects === 'boolean'
          ? rawToggles.clickEffects
          : fallback.effectToggles.clickEffects,
      taskEffects:
        typeof rawToggles.taskEffects === 'boolean'
          ? rawToggles.taskEffects
          : fallback.effectToggles.taskEffects,
      uiEffects:
        typeof rawToggles.uiEffects === 'boolean'
          ? rawToggles.uiEffects
          : fallback.effectToggles.uiEffects,
      avatarFrames:
        typeof rawToggles.avatarFrames === 'boolean'
          ? rawToggles.avatarFrames
          : fallback.effectToggles.avatarFrames,
      sounds: soundsEnabled,
      soundPacks: soundsEnabled,
    };

    const intensity: EffectIntensity =
      parsed.effectIntensity === 'off' ||
      parsed.effectIntensity === 'low' ||
      parsed.effectIntensity === 'normal' ||
      parsed.effectIntensity === 'max'
        ? parsed.effectIntensity
        : fallback.effectIntensity;

    const masterVolume =
      typeof parsed.masterVolume === 'number' && Number.isFinite(parsed.masterVolume)
        ? Math.max(0, Math.min(1, parsed.masterVolume))
        : fallback.masterVolume;

    const soundMuted =
      typeof parsed.soundMuted === 'boolean' ? parsed.soundMuted : !soundsEnabled;

    return {
      effectToggles: toggles,
      effectIntensity: intensity,
      masterVolume,
      soundMuted,
    };
  } catch {
    return fallback;
  }
}

function saveEffectsPrefs(prefs: StoredEffectsPrefs): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(EFFECTS_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota errors
  }
}

function getWalletBadgeTargetPoint(): { x: number; y: number } {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return { x: 240, y: 28 };
  }
  const el = document.querySelector('[data-tour-id="header-coin-wallet"]');
  if (el) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
  }
  return {
    x: Math.max(80, window.innerWidth - 96),
    y: 28,
  };
}

function resolveOriginPoint(originX?: number, originY?: number): { x: number; y: number } {
  if (
    typeof originX === 'number' &&
    typeof originY === 'number' &&
    Number.isFinite(originX) &&
    Number.isFinite(originY)
  ) {
    return { x: originX, y: originY };
  }
  if (typeof window !== 'undefined') {
    return {
      x: Math.round(window.innerWidth * 0.5),
      y: Math.round(window.innerHeight * 0.45),
    };
  }
  return { x: 320, y: 240 };
}

function isValidCustomAvatarUrl(url: string | null): boolean {
  if (url === null) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > MAX_CUSTOM_AVATAR_BYTES * 1.4) return false;
  if (trimmed.startsWith('/api/media/')) {
    return trimmed.length <= 512 && !trimmed.includes('..') && !trimmed.includes('\\');
  }
  const lower = trimmed.toLowerCase();
  if (!ALLOWED_AVATAR_DATA_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return false;
  }
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx < 0) return false;
  const approxBytes = Math.ceil(((trimmed.length - commaIdx - 1) * 3) / 4);
  return approxBytes > 0 && approxBytes <= MAX_CUSTOM_AVATAR_BYTES;
}

/**
 * Dispatches a global MetaLearn Coin award event so any page or widget can reward
 * learners cleanly in 1 line without importing context hooks.
 */
export function awardMetaLearnCoin(opts: AwardCoinEventDetail): void {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  window.dispatchEvent(new CustomEvent<AwardCoinEventDetail>(AWARD_COIN_EVENT, { detail: opts }));
}

// ============================================================
// Rolling Counter Hook (Smooth RAF Animation)
// ============================================================

export function useRollingNumber(target: number, durationMs = 460): number {
  const [display, setDisplay] = useState<number>(target);
  const fromRef = useRef<number>(target);

  useEffect(() => {
    const startVal = fromRef.current;
    if (startVal === target) {
      setDisplay(target);
      return;
    }
    if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') {
      fromRef.current = target;
      setDisplay(target);
      return;
    }

    const startTime = Date.now();
    let rafId = 0;

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / Math.max(120, durationMs));
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(startVal + (target - startVal) * eased);
      fromRef.current = current;
      setDisplay(current);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
        setDisplay(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

// ============================================================
// EconomyContext & Provider
// ============================================================

const EconomyContext = createContext<EconomyContextValue | null>(null);

export function EconomyProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const { setThemeId, stopThemePreview, registerOwnershipChecker, reconcileThemeOwnership } = useTheme();
  const toast = useToast();

  const [wallet, setWallet] = useState<UserWallet>(() => createDefaultWallet());
  const [ledger, setLedger] = useState<CoinLedgerEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncStatus, setSyncStatus] = useState<SyncEngineStatus>(() => getOutboxSnapshot().status);
  const [pendingCount, setPendingCount] = useState<number>(() => getOutboxSnapshot().pendingCount);

  const initialPrefs = useMemo(() => loadEffectsPrefs(), []);
  const [effectToggles, setEffectToggles] = useState<EconomyEffectToggles>(
    initialPrefs.effectToggles
  );
  const [effectIntensity, setEffectIntensityState] = useState<EffectIntensity>(
    initialPrefs.effectIntensity
  );
  const [masterVolume, setMasterVolumeState] = useState<number>(initialPrefs.masterVolume);
  const [soundMuted, setSoundMutedState] = useState<boolean>(initialPrefs.soundMuted);
  const [previewOverride, setPreviewOverride] = useState<EffectsPreviewOverride | null>(null);

  const walletRef = useRef<UserWallet>(wallet);
  walletRef.current = wallet;
  const ledgerRef = useRef<CoinLedgerEntry[]>(ledger);
  ledgerRef.current = ledger;
  const seenIdempotencyKeysRef = useRef<Set<string>>(new Set());
  const prevUserIdRef = useRef<string | null>(null);
  const [serverHydrated, setServerHydrated] = useState<boolean>(() => !getAuthToken());

  // Persist effects & audio preferences and sync with Web Audio synth engine
  useEffect(() => {
    ensureAudioUnlocked();
  }, []);

  useEffect(() => {
    saveEffectsPrefs({
      effectToggles,
      effectIntensity,
      masterVolume,
      soundMuted,
    });
    applyEngineSoundMuted(soundMuted || !effectToggles.sounds);
    setSoundMasterVolume(masterVolume);
  }, [effectToggles, effectIntensity, masterVolume, soundMuted]);

  useEffect(() => {
    setActiveSoundPack(wallet.equipped.sound_pack ?? DEFAULT_EQUIPPED_IDS.sound_pack);
  }, [wallet.equipped.sound_pack]);

  // Hydrate instantly from local snapshot & ledger on mount
  useEffect(() => {
    let alive = true;
    Promise.all([getLocalWalletState('current'), getLocalCoinLedger(100)])
      .then(([savedWallet, savedLedger]) => {
        if (!alive) return;
        if (savedWallet) {
          const normalized = normalizeWallet(savedWallet);
          walletRef.current = normalized;
          setWallet(normalized);
        }
        if (Array.isArray(savedLedger) && savedLedger.length > 0) {
          setLedger(savedLedger);
          for (const entry of savedLedger) {
            if (entry.idempotency_key) {
              seenIdempotencyKeysRef.current.add(entry.idempotency_key);
            }
          }
        }
      })
      .catch(() => {
        // graceful fallback to default starter wallet
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, []);

  // Initialize outbox auto-sync & subscribe to status + server wallet reconciliations
  useEffect(() => {
    const detachAutoSync = initOutboxAutoSync();
    const unsubStatus = subscribeOutboxStatus((snap) => {
      setSyncStatus(snap.status);
      setPendingCount(snap.pendingCount);
    });
    const unsubWallet = onOutboxWalletReconciled((serverWallet) => {
      const normalized = normalizeWallet(serverWallet);
      walletRef.current = normalized;
      setWallet(normalized);
    });
    const unsubError = onOutboxError((ev) => {
      if (ev.code === 'ITEM_NOT_OWNED') {
        playSound('error');
        stopThemePreview();
        toast.warning(
          ev.message || 'Vật phẩm chưa được mở khóa — đã khôi phục trang bị hợp lệ.'
        );
        if (getAuthToken()) {
          void getEconomyWallet()
            .then(async (remote) => {
              const normalized = normalizeWallet(remote);
              walletRef.current = normalized;
              setWallet(normalized);
              await saveLocalWalletState(normalized, 'current');
            })
            .catch(() => {
              // keep local fallback
            });
        }
      }
    });
    return () => {
      unsubStatus();
      unsubWallet();
      unsubError();
      detachAutoSync();
    };
  }, [stopThemePreview, toast]);

  const refreshWallet = useCallback(async () => {
    if (!getAuthToken()) {
      setServerHydrated(true);
      return;
    }
    try {
      await flushOutbox();
      const [remoteWallet, remoteLedger] = await Promise.all([
        getEconomyWallet(),
        getEconomyLedger({ page: 1, limit: 50 }).catch(() => null),
      ]);
      const merged = mergeWalletPatch(walletRef.current, remoteWallet);
      walletRef.current = merged;
      setWallet(merged);
      setServerHydrated(true);
      await saveLocalWalletState(merged, 'current');

      if (remoteLedger && Array.isArray(remoteLedger.items)) {
        setLedger(remoteLedger.items);
        for (const entry of remoteLedger.items) {
          if (entry.idempotency_key) {
            seenIdempotencyKeysRef.current.add(entry.idempotency_key);
          }
        }
        await putLocalCoinLedgerBatch(remoteLedger.items);
      }
    } catch {
      // Keep local snapshot cleanly when offline or server temporarily unreachable
      setServerHydrated(true);
    }
  }, []);

  // Reconcile wallet when user logs in or switches account + listen to realtime WS wallet pushes
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (isAuthenticated && nextUserId) {
      if (prevUserIdRef.current && prevUserIdRef.current !== nextUserId) {
        seenIdempotencyKeysRef.current.clear();
        setServerHydrated(false);
      }
      prevUserIdRef.current = nextUserId;
      void refreshWallet();
    } else if (!isAuthenticated && prevUserIdRef.current) {
      prevUserIdRef.current = null;
      setServerHydrated(true);
    }

    const unsubWalletWs = realtimeWs.on<
      Partial<UserWallet> & { patch_only?: boolean; items_granted?: string[] }
    >('wallet:updated', (payload) => {
      if (payload && (typeof payload.balance === 'number' || typeof payload.mlg_balance === 'number')) {
        // CRITICAL PILLAR 1 FIX: Partial merge ONLY! NEVER overwrite equipped/presets/streak with defaults!
        const merged = mergeWalletPatch(walletRef.current, payload);
        walletRef.current = merged;
        setWallet(merged);
        void saveLocalWalletState(merged, 'current');
        if (Array.isArray(payload.items_granted) && payload.items_granted.length > 0) {
          void refreshWallet();
        }
      } else {
        void refreshWallet();
      }
    });
    return () => {
      unsubWalletWs();
    };
  }, [isAuthenticated, user?.id, refreshWallet]);

  const syncNow = useCallback(async () => {
    await flushOutbox({ force: true });
    if (getAuthToken()) {
      await refreshWallet();
    }
  }, [refreshWallet]);

  // Derived check-in & streak metrics
  const todayYmd = getUtc7DateString();
  const streakProjection = useMemo(
    () => computeNextStreakLocal(wallet.last_checkin_date, wallet.daily_streak, todayYmd),
    [wallet.last_checkin_date, wallet.daily_streak, todayYmd]
  );
  const checkedInToday = streakProjection.alreadyCheckedIn;
  const streakMultiplier = computeStreakMultiplier(
    checkedInToday ? Math.max(1, wallet.daily_streak) : streakProjection.nextStreak
  );
  const nextCheckinReward = Math.round(COIN_REWARD_RULES.daily_checkin.baseAmount * streakMultiplier);

  // Ownership & equip helpers
  const ownedSet = useMemo(() => new Set<string>(wallet.owned_items || []), [wallet.owned_items]);

  const isThemeOwned = useCallback(
    (themeId: CanonicalThemeId | ThemeId | string): boolean => {
      if (!themeId) return false;
      const bare = themeId.startsWith('theme:') ? themeId.slice(6) : themeId;
      if (isPhase2ThemeId(themeId)) {
        return ownedSet.has(`theme:${bare}`) || ownedSet.has(bare);
      }
      const canonical = resolveCanonicalThemeId(themeId as ThemeId);
      if (FREE_THEME_IDS.has(canonical)) return true;
      return ownedSet.has(`theme:${canonical}`) || ownedSet.has(canonical);
    },
    [ownedSet]
  );

  // Register ownership guard in ThemeContext and auto-revert any unowned persisted theme
  // ONLY AFTER server wallet hydration completes so paid themes are never prematurely reverted!
  useEffect(() => {
    registerOwnershipChecker(isThemeOwned);
    if (!loading && serverHydrated) {
      reconcileThemeOwnership(isThemeOwned);
    }
    return () => {
      registerOwnershipChecker(null);
    };
  }, [isThemeOwned, loading, serverHydrated, registerOwnershipChecker, reconcileThemeOwnership]);

  const isOwned = useCallback(
    (itemId: string): boolean => {
      if (!itemId) return false;
      if (FREE_STARTER_SET.has(itemId)) return true;
      if (itemId.startsWith('theme:')) {
        const bare = itemId.slice(6) as CanonicalThemeId;
        if (FREE_THEME_IDS.has(bare)) return true;
        return ownedSet.has(itemId) || ownedSet.has(bare);
      }
      if (FREE_THEME_IDS.has(itemId as CanonicalThemeId)) return true;
      return ownedSet.has(itemId);
    },
    [ownedSet]
  );

  const isEquipped = useCallback(
    (category: ShopCategoryId, itemId: string): boolean => {
      const slot = CATEGORY_META[category]?.equipSlot;
      if (!slot) return false;
      return wallet.equipped[slot] === itemId;
    },
    [wallet.equipped]
  );

  const triggerTaskCelebration = useCallback(
    (x?: number, y?: number, effectId?: string) => {
      if (!effectToggles.taskEffects || effectIntensity === 'off') return;
      const targetEffectId =
        effectId ??
        previewOverride?.taskEffectId ??
        walletRef.current.equipped.task_effect ??
        DEFAULT_EQUIPPED_IDS.task_effect;
      const pt = resolveOriginPoint(x, y);
      dispatchTaskEffect(targetEffectId || undefined, pt.x, pt.y);
    },
    [effectToggles.taskEffects, effectIntensity, previewOverride?.taskEffectId]
  );

  const commitWalletOptimistically = useCallback(
    (nextWallet: UserWallet, ledgerEntry?: CoinLedgerEntry) => {
      walletRef.current = nextWallet;
      setWallet(nextWallet);
      void saveLocalWalletState(nextWallet, 'current');
      if (ledgerEntry) {
        if (ledgerEntry.idempotency_key) {
          seenIdempotencyKeysRef.current.add(ledgerEntry.idempotency_key);
        }
        const nextLedger = [
          ledgerEntry,
          ...ledgerRef.current.filter((item) => item.id !== ledgerEntry.id),
        ].slice(0, 120);
        ledgerRef.current = nextLedger;
        setLedger(nextLedger);
        void putLocalCoinLedgerEntry(ledgerEntry);
      }
    },
    []
  );

  // ── Daily Check-in (Optimistic <16ms + Outbox) ────────────────────────────
  const dailyCheckin = useCallback(
    (origin?: { x?: number; y?: number }): CheckinActionResult => {
      const current = walletRef.current;
      const today = getUtc7DateString();
      const { nextStreak, alreadyCheckedIn } = computeNextStreakLocal(
        current.last_checkin_date,
        current.daily_streak,
        today
      );
      const mult = computeStreakMultiplier(nextStreak);

      if (alreadyCheckedIn) {
        return {
          awarded: 0,
          balance: current.balance,
          dailyStreak: current.daily_streak,
          streakMultiplier: computeStreakMultiplier(Math.max(1, current.daily_streak)),
          alreadyCheckedIn: true,
          checkinDate: today,
        };
      }

      const awarded = Math.round(COIN_REWARD_RULES.daily_checkin.baseAmount * mult);
      const nowMs = Date.now();
      const idempotencyKey = `checkin:${today}`;
      const capsReset = current.daily_caps_date !== today;
      const nextCaps = capsReset ? { daily_checkin: 1 } : { ...current.daily_caps_used, daily_checkin: 1 };

      const nextWallet: UserWallet = {
        ...current,
        balance: current.balance + awarded,
        total_earned: current.total_earned + awarded,
        daily_streak: nextStreak,
        last_checkin_date: today,
        daily_caps_date: today,
        daily_caps_used: nextCaps,
        version: current.version + 1,
        updated_at_ms: nowMs,
      };

      const entry: CoinLedgerEntry = {
        id: generateUuidV7(),
        idempotency_key: idempotencyKey,
        reason: 'daily_checkin',
        amount: awarded,
        balance_after: nextWallet.balance,
        metadata: { streak: nextStreak, multiplier: mult, date: today },
        created_at: new Date(nowMs).toISOString(),
        created_at_ms: nowMs,
      };

      enqueueCheckinMutation(
        { idempotency_key: idempotencyKey },
        {
          optimisticApply: () => {
            commitWalletOptimistically(nextWallet, entry);
          },
        }
      );

      const fromPt = resolveOriginPoint(origin?.x, origin?.y);
      const toPt = getWalletBadgeTargetPoint();
      dispatchCoinFly(fromPt.x, fromPt.y, toPt.x, toPt.y, awarded);
      triggerTaskCelebration(fromPt.x, fromPt.y);
      playSound('coin');
      toast.success(
        `Điểm danh ngày ${nextStreak} (×${mult.toFixed(1)}) thành công! Nhận +${awarded} MLC.`
      );

      return {
        awarded,
        balance: nextWallet.balance,
        dailyStreak: nextStreak,
        streakMultiplier: mult,
        alreadyCheckedIn: false,
        checkinDate: today,
      };
    },
    [commitWalletOptimistically, toast, triggerTaskCelebration]
  );

  // ── Earn MetaLearn Coin (Optimistic <16ms + Local Cap/Dedup Guard + Outbox) ─
  const earnCoins = useCallback(
    (reason: CoinRewardReason, opts?: EarnCoinsOptions): EarnActionResult => {
      if (reason === 'daily_checkin') {
        const res = dailyCheckin({ x: opts?.originX, y: opts?.originY });
        return {
          awarded: res.awarded,
          balance: res.balance,
          duplicate: res.alreadyCheckedIn,
          capped: res.alreadyCheckedIn,
          reason,
        };
      }

      const current = walletRef.current;
      const rule = COIN_REWARD_RULES[reason];
      if (!rule) {
        return {
          awarded: 0,
          balance: current.balance,
          duplicate: false,
          capped: true,
          reason,
        };
      }

      const idempotencyKey = (opts?.idempotencyKey || generateUuidV7()).trim();
      if (seenIdempotencyKeysRef.current.has(idempotencyKey)) {
        return {
          awarded: 0,
          balance: current.balance,
          duplicate: true,
          capped: false,
          reason,
        };
      }

      const today = getUtc7DateString();
      const capsReset = current.daily_caps_date !== today;
      const capsMap: Record<string, number> = capsReset ? {} : { ...current.daily_caps_used };
      const metadata = opts?.metadata ? { ...opts.metadata } : {};

      const handbookChapterId =
        (reason === 'handbook_chapter_first' || reason === 'handbook_chapter_read') &&
        typeof metadata.chapter_id === 'string'
          ? metadata.chapter_id.trim()
          : '';

      // Enforce lifetime & daily caps locally so UI matches server authoritatively
      if (reason === 'onboarding_complete' && current.onboarding_completed_v1) {
        return { awarded: 0, balance: current.balance, duplicate: true, capped: true, reason };
      }

      if (reason === 'handbook_chapter_first') {
        const priorOtherChapters = handbookChapterId
          ? current.read_handbook_chapters.filter((id) => id !== handbookChapterId).length
          : current.read_handbook_chapters.length;
        const alreadyFirst =
          seenIdempotencyKeysRef.current.has('handbook_chapter_first_v1') ||
          seenIdempotencyKeysRef.current.has('handbook:first') ||
          ledgerRef.current.some((e) => e.reason === 'handbook_chapter_first') ||
          priorOtherChapters >= 1;
        if (alreadyFirst) {
          return { awarded: 0, balance: current.balance, duplicate: true, capped: true, reason };
        }
      }

      if (reason === 'handbook_chapter_read') {
        const priorChaptersCount = handbookChapterId
          ? current.read_handbook_chapters.filter((id) => id !== handbookChapterId).length
          : current.read_handbook_chapters.length;
        const lifetimeReadAwards = ledgerRef.current.filter(
          (e) => e.reason === 'handbook_chapter_read'
        ).length;
        if (lifetimeReadAwards >= rule.maxCount || priorChaptersCount >= rule.maxCount + 1) {
          return { awarded: 0, balance: current.balance, duplicate: false, capped: true, reason };
        }
      }

      if (reason === 'exam_high_score') {
        const scorePct =
          typeof metadata.score_percent === 'number'
            ? metadata.score_percent
            : typeof metadata.score === 'number' &&
              typeof metadata.max_score === 'number' &&
              metadata.max_score > 0
            ? (metadata.score / metadata.max_score) * 100
            : 100;
        if (scorePct < 80) {
          return { awarded: 0, balance: current.balance, duplicate: false, capped: true, reason };
        }
      }

      let awarded = rule.baseAmount;
      let milestoneId: string | null = null;

      if (reason === 'milestone_claim') {
        const rawMid =
          typeof metadata.milestone_id === 'string'
            ? metadata.milestone_id.trim()
            : typeof metadata.id === 'string'
            ? metadata.id.trim()
            : '';
        if (!rawMid) {
          return { awarded: 0, balance: current.balance, duplicate: false, capped: true, reason };
        }
        milestoneId = rawMid;
        if (current.claimed_milestones.includes(rawMid)) {
          return { awarded: 0, balance: current.balance, duplicate: true, capped: true, reason };
        }
        const canonicalAmt = CANONICAL_MILESTONE_REWARDS[rawMid];
        if (canonicalAmt !== undefined) {
          awarded = canonicalAmt;
        } else if (typeof opts?.amount === 'number' && opts.amount >= 50 && opts.amount <= 300) {
          awarded = Math.max(50, Math.min(300, Math.floor(opts.amount / 25) * 25));
        } else {
          awarded = 50;
        }
      } else if (!rule.isLifetimeCap) {
        const usedToday = capsMap[reason] || 0;
        if (usedToday >= rule.maxCount) {
          return { awarded: 0, balance: current.balance, duplicate: false, capped: true, reason };
        }
      }

      const nowMs = Date.now();
      if (!rule.isLifetimeCap) {
        capsMap[reason] = (capsMap[reason] || 0) + 1;
      }

      const nextMilestones =
        milestoneId && !current.claimed_milestones.includes(milestoneId)
          ? [...current.claimed_milestones, milestoneId]
          : current.claimed_milestones;

      const nextHandbookChapters =
        handbookChapterId && !current.read_handbook_chapters.includes(handbookChapterId)
          ? [...current.read_handbook_chapters, handbookChapterId]
          : current.read_handbook_chapters;

      const nextWallet: UserWallet = {
        ...current,
        balance: current.balance + awarded,
        total_earned: current.total_earned + awarded,
        onboarding_completed_v1:
          reason === 'onboarding_complete' ? true : current.onboarding_completed_v1,
        read_handbook_chapters: nextHandbookChapters,
        claimed_milestones: nextMilestones,
        daily_caps_date: today,
        daily_caps_used: capsMap,
        version: current.version + 1,
        updated_at_ms: nowMs,
      };

      const entry: CoinLedgerEntry = {
        id: generateUuidV7(),
        idempotency_key: idempotencyKey,
        reason,
        amount: awarded,
        balance_after: nextWallet.balance,
        metadata,
        created_at: new Date(nowMs).toISOString(),
        created_at_ms: nowMs,
      };

      enqueueEarnMutation(
        {
          idempotency_key: idempotencyKey,
          reason,
          amount: awarded,
          metadata,
        },
        {
          optimisticApply: () => {
            commitWalletOptimistically(nextWallet, entry);
          },
        }
      );

      // Visual + Audio reward feedback (<16ms)
      const fromPt = resolveOriginPoint(opts?.originX, opts?.originY);
      const toPt = getWalletBadgeTargetPoint();
      dispatchCoinFly(fromPt.x, fromPt.y, toPt.x, toPt.y, awarded);
      triggerTaskCelebration(fromPt.x, fromPt.y);
      playSound('coin');

      if (!opts?.silent && opts?.label) {
        toast.success(`+${awarded} MLC — ${opts.label}`);
      }

      return {
        awarded,
        balance: nextWallet.balance,
        duplicate: false,
        capped: false,
        reason,
      };
    },
    [commitWalletOptimistically, dailyCheckin, toast, triggerTaskCelebration]
  );

  // ── Purchase Item / Theme (Optimistic <16ms + Outbox) ─────────────────────
  const purchaseItem = useCallback(
    (
      itemId: string,
      category: ShopCategoryId | 'themes',
      price: number
    ): PurchaseActionResult => {
      const current = walletRef.current;
      const safePrice = Math.max(0, Math.round(price));
      const normalizedItemId =
        category === 'themes' && !itemId.startsWith('theme:') ? `theme:${itemId}` : itemId;

      if (isOwned(normalizedItemId)) {
        return {
          purchased: false,
          alreadyOwned: true,
          insufficientCoins: false,
          balance: current.balance,
          itemId: normalizedItemId,
        };
      }

      if (current.balance < safePrice) {
        playSound('error');
        toast.warning(
          `Bạn cần thêm ${(safePrice - current.balance).toLocaleString('vi-VN')} MLC để mở khóa vật phẩm này.`
        );
        return {
          purchased: false,
          alreadyOwned: false,
          insufficientCoins: true,
          balance: current.balance,
          itemId: normalizedItemId,
        };
      }

      const nowMs = Date.now();
      const idempotencyKey = generateUuidV7();
      const nextOwned = new Set(current.owned_items);
      nextOwned.add(normalizedItemId);
      if (category === 'themes' && normalizedItemId.startsWith('theme:')) {
        nextOwned.add(normalizedItemId.slice(6));
      }

      const nextWallet: UserWallet = {
        ...current,
        balance: current.balance - safePrice,
        owned_items: Array.from(nextOwned),
        version: current.version + 1,
        updated_at_ms: nowMs,
      };

      const entry: CoinLedgerEntry = {
        id: generateUuidV7(),
        idempotency_key: idempotencyKey,
        reason: 'shop_purchase',
        amount: -safePrice,
        balance_after: nextWallet.balance,
        metadata: { item_id: normalizedItemId, category },
        created_at: new Date(nowMs).toISOString(),
        created_at_ms: nowMs,
      };

      enqueuePurchaseMutation(
        {
          idempotency_key: idempotencyKey,
          item_id: normalizedItemId,
          category,
          price: safePrice,
        },
        {
          optimisticApply: () => {
            commitWalletOptimistically(nextWallet, entry);
          },
        }
      );

      playSound('unlock');
      triggerTaskCelebration();

      return {
        purchased: true,
        alreadyOwned: false,
        insufficientCoins: false,
        balance: nextWallet.balance,
        itemId: normalizedItemId,
      };
    },
    [commitWalletOptimistically, isOwned, toast, triggerTaskCelebration]
  );

  const purchaseTheme = useCallback(
    (themeId: CanonicalThemeId | string, price: number): PurchaseActionResult => {
      const normalized = themeId.startsWith('theme:') ? themeId : `theme:${themeId}`;
      return purchaseItem(normalized, 'themes', price);
    },
    [purchaseItem]
  );

  // ── Equip / Unequip / Shuffle / Presets / Custom Avatar ───────────────────
  const persistEquipChange = useCallback(
    (
      nextEquipped: EquippedLoadout,
      extras?: {
        presets?: LoadoutPreset[];
        onboarding_completed_v1?: boolean;
        read_handbook_chapters?: string[];
        custom_avatar_url?: string | null;
      }
    ) => {
      const current = walletRef.current;
      const nowMs = Date.now();
      const nextWallet: UserWallet = {
        ...current,
        equipped: nextEquipped,
        presets: extras?.presets ?? current.presets,
        onboarding_completed_v1:
          extras?.onboarding_completed_v1 ?? current.onboarding_completed_v1,
        read_handbook_chapters:
          extras?.read_handbook_chapters ?? current.read_handbook_chapters,
        version: current.version + 1,
        updated_at_ms: nowMs,
      };

      enqueueEquipMutation(
        {
          equipped: nextEquipped,
          presets: nextWallet.presets,
          onboarding_completed_v1: nextWallet.onboarding_completed_v1,
          read_handbook_chapters: nextWallet.read_handbook_chapters,
          custom_avatar_url:
            extras && 'custom_avatar_url' in extras
              ? extras.custom_avatar_url
              : nextEquipped.custom_avatar_url ?? null,
          updated_at_ms: nowMs,
        },
        {
          optimisticApply: () => {
            commitWalletOptimistically(nextWallet);
          },
        }
      );
    },
    [commitWalletOptimistically]
  );

  const equipItem = useCallback(
    (category: ShopCategoryId | 'themes', itemId: string): boolean => {
      if (category === 'themes') {
        const bare = itemId.startsWith('theme:') ? itemId.slice(6) : itemId;
        const p2 = isPhase2ThemeId(itemId);
        const targetId = p2 ? `theme:${bare}` : (bare as CanonicalThemeId);
        if (!isThemeOwned(targetId)) {
          playSound('error');
          toast.warning('Bạn chưa mở khóa chủ đề này.');
          return false;
        }
        const nextEquipped: EquippedLoadout = {
          ...walletRef.current.equipped,
          theme: targetId,
        };
        stopThemePreview();
        setThemeId(targetId);
        persistEquipChange(nextEquipped);
        playSound('click');
        return true;
      }

      if (!isOwned(itemId)) {
        playSound('error');
        toast.warning('Bạn cần mở khóa vật phẩm này trước khi trang bị.');
        return false;
      }

      const slot: EquipSlotKey | undefined = CATEGORY_META[category]?.equipSlot;
      if (!slot) return false;

      const nextEquipped: EquippedLoadout = {
        ...walletRef.current.equipped,
        [slot]: itemId,
        ...(category === 'avatars' ? { custom_avatar_url: null } : {}),
      };

      persistEquipChange(nextEquipped, {
        ...(category === 'avatars' ? { custom_avatar_url: null } : {}),
      });
      if (category === 'sound_packs') {
        setActiveSoundPack(itemId);
      }
      playSound('click');
      return true;
    },
    [isOwned, isThemeOwned, persistEquipChange, setThemeId, stopThemePreview, toast]
  );

  const equipV3Slot = useCallback(
    (
      slot: 'banner' | 'chat_bubble' | 'pet_id' | 'bgm_pack' | 'animated_theme',
      itemId: string | null
    ): boolean => {
      if (itemId && !isOwned(itemId)) {
        playSound('error');
        toast.warning('Bạn cần mở khóa vật phẩm này trước khi trang bị.');
        return false;
      }
      const nextEquipped: EquippedLoadout = {
        ...walletRef.current.equipped,
        [slot]: itemId,
      };
      persistEquipChange(nextEquipped);
      playSound('click');
      return true;
    },
    [isOwned, persistEquipChange, toast]
  );

  const setEquippedStickers = useCallback(
    (stickerIds: string[]): boolean => {
      const unique = Array.from(new Set(stickerIds.filter(Boolean)));
      for (const id of unique) {
        if (!isOwned(id)) {
          playSound('error');
          toast.warning('Có nhãn dán chưa được mở khóa.');
          return false;
        }
      }
      const nextEquipped: EquippedLoadout = {
        ...walletRef.current.equipped,
        stickers: unique,
      };
      persistEquipChange(nextEquipped);
      playSound('click');
      return true;
    },
    [isOwned, persistEquipChange, toast]
  );

  const unequipCategory = useCallback(
    (category: ShopCategoryId) => {
      const slot = CATEGORY_META[category]?.equipSlot;
      if (!slot) return;
      const nextEquipped: EquippedLoadout = {
        ...walletRef.current.equipped,
        [slot]: null,
      };
      persistEquipChange(nextEquipped);
      playSound('click');
    },
    [persistEquipChange]
  );

  const shuffleLoadout = useCallback((): EquippedLoadout => {
    const current = walletRef.current;
    const nextEquipped: EquippedLoadout = { ...current.equipped };

    for (const catMeta of SHOP_CATEGORY_LIST) {
      const catalogItems = CATALOG_BY_CATEGORY[catMeta.id];
      const ownedInCat = catalogItems.filter((item) => isOwned(item.id));
      if (ownedInCat.length === 0) continue;
      const currentId = current.equipped[catMeta.equipSlot];
      const pool =
        ownedInCat.length > 1
          ? ownedInCat.filter((item) => item.id !== currentId)
          : ownedInCat;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      if (picked) {
        nextEquipped[catMeta.equipSlot] = picked.id;
      }
    }

    persistEquipChange(nextEquipped);
    if (nextEquipped.sound_pack) {
      setActiveSoundPack(nextEquipped.sound_pack);
    }
    playSound('unlock');
    triggerTaskCelebration(undefined, undefined, nextEquipped.task_effect ?? undefined);
    toast.success('Đã phối ngẫu nhiên bộ trang bị từ kho vật phẩm của bạn!');
    return nextEquipped;
  }, [isOwned, persistEquipChange, toast, triggerTaskCelebration]);

  const syncPresetsFromServer = useCallback(async (): Promise<LoadoutPreset[]> => {
    if (!getAuthToken()) return walletRef.current.presets;
    try {
      const res = await getEconomyPresets();
      if (Array.isArray(res?.presets)) {
        const nextWallet: UserWallet = {
          ...walletRef.current,
          presets: res.presets.slice(0, MAX_LOADOUT_PRESETS),
        };
        commitWalletOptimistically(nextWallet);
        return nextWallet.presets;
      }
    } catch {
      // Keep local wallet presets when offline or server temporarily unreachable
    }
    return walletRef.current.presets;
  }, [commitWalletOptimistically]);

  const savePreset = useCallback(
    async (name: string): Promise<LoadoutPreset | null> => {
      const trimmed = name.trim().slice(0, 80);
      if (!trimmed) {
        toast.warning('Vui lòng nhập tên cho bộ trang bị.');
        return null;
      }
      const current = walletRef.current;
      if (current.presets.length >= MAX_NEW_LOADOUT_PRESETS) {
        toast.warning(
          `Tối đa ${MAX_NEW_LOADOUT_PRESETS} bộ trang bị đã lưu. Hãy cập nhật hoặc xóa bớt một bộ cũ.`
        );
        return null;
      }

      if (getAuthToken()) {
        try {
          const res = await createEconomyPreset({
            name: trimmed,
            equipped: { ...current.equipped },
          });
          const serverPresets = Array.isArray(res?.presets)
            ? res.presets.slice(0, MAX_LOADOUT_PRESETS)
            : res?.preset
            ? [res.preset, ...current.presets].slice(0, MAX_LOADOUT_PRESETS)
            : current.presets;
          commitWalletOptimistically({
            ...walletRef.current,
            presets: serverPresets,
            updated_at_ms: Date.now(),
          });
          playSound('success');
          toast.success(`Đã lưu bộ trang bị "${trimmed}".`);
          return res?.preset ?? serverPresets[serverPresets.length - 1] ?? null;
        } catch (err) {
          toast.error(
            err instanceof Error && err.message
              ? err.message
              : 'Không thể lưu bộ trang bị lên máy chủ.'
          );
          return null;
        }
      }

      const preset: LoadoutPreset = {
        id: generateUuidV7(),
        name: trimmed,
        equipped: { ...current.equipped },
        created_at: new Date().toISOString(),
      };
      const nextPresets = [preset, ...current.presets].slice(0, MAX_NEW_LOADOUT_PRESETS);
      persistEquipChange(current.equipped, { presets: nextPresets });
      playSound('success');
      toast.success(`Đã lưu bộ trang bị "${trimmed}".`);
      return preset;
    },
    [commitWalletOptimistically, persistEquipChange, toast]
  );

  const renamePreset = useCallback(
    async (presetId: string, newName: string): Promise<boolean> => {
      const trimmed = newName.trim().slice(0, 80);
      if (!trimmed) {
        toast.warning('Tên bộ trang bị không được để trống.');
        return false;
      }
      const current = walletRef.current;
      if (!current.presets.some((p) => p.id === presetId)) return false;

      if (getAuthToken()) {
        try {
          const res = await updateEconomyPreset(presetId, { name: trimmed });
          const serverPresets = Array.isArray(res?.presets)
            ? res.presets.slice(0, MAX_LOADOUT_PRESETS)
            : current.presets.map((p) => (p.id === presetId ? { ...p, name: trimmed } : p));
          commitWalletOptimistically({
            ...walletRef.current,
            presets: serverPresets,
            updated_at_ms: Date.now(),
          });
          playSound('click');
          toast.success(`Đã đổi tên bộ trang bị thành "${trimmed}".`);
          return true;
        } catch (err) {
          toast.error(
            err instanceof Error && err.message
              ? err.message
              : 'Không thể đổi tên bộ trang bị lúc này.'
          );
          return false;
        }
      }

      const nextPresets = current.presets.map((p) =>
        p.id === presetId ? { ...p, name: trimmed } : p
      );
      persistEquipChange(current.equipped, { presets: nextPresets });
      playSound('click');
      toast.success(`Đã đổi tên bộ trang bị thành "${trimmed}".`);
      return true;
    },
    [commitWalletOptimistically, persistEquipChange, toast]
  );

  const applyPreset = useCallback(
    async (presetId: string): Promise<boolean> => {
      const current = walletRef.current;
      const target = current.presets.find((p) => p.id === presetId);
      if (!target) return false;

      const sanitized = buildSanitizedPresetLoadout(
        current.equipped,
        target.equipped,
        isOwned,
        isThemeOwned
      );

      if (getAuthToken()) {
        try {
          const res = await equipEconomyPreset(presetId);
          const mergedWallet = res?.wallet
            ? normalizeWallet(res.wallet)
            : { ...walletRef.current, equipped: sanitized, updated_at_ms: Date.now() };
          commitWalletOptimistically(mergedWallet);
          if (mergedWallet.equipped.theme) {
            stopThemePreview();
            setThemeId(mergedWallet.equipped.theme);
          }
          if (mergedWallet.equipped.sound_pack) {
            setActiveSoundPack(mergedWallet.equipped.sound_pack);
          }
          playSound('unlock');
          triggerTaskCelebration(undefined, undefined, mergedWallet.equipped.task_effect ?? undefined);
          toast.success(`Đã áp dụng bộ trang bị "${target.name}".`);
          return true;
        } catch (err) {
          toast.error(
            err instanceof Error && err.message
              ? err.message
              : 'Không thể áp dụng bộ trang bị lúc này.'
          );
          return false;
        }
      }

      if (sanitized.theme) {
        stopThemePreview();
        setThemeId(sanitized.theme);
      }
      persistEquipChange(sanitized, {
        custom_avatar_url: sanitized.custom_avatar_url ?? null,
      });
      if (sanitized.sound_pack) {
        setActiveSoundPack(sanitized.sound_pack);
      }
      playSound('unlock');
      triggerTaskCelebration(undefined, undefined, sanitized.task_effect ?? undefined);
      toast.success(`Đã áp dụng bộ trang bị "${target.name}".`);
      return true;
    },
    [
      commitWalletOptimistically,
      isOwned,
      isThemeOwned,
      persistEquipChange,
      setThemeId,
      stopThemePreview,
      toast,
      triggerTaskCelebration,
    ]
  );

  const deletePreset = useCallback(
    async (presetId: string): Promise<void> => {
      const current = walletRef.current;
      if (!current.presets.some((p) => p.id === presetId)) return;

      if (getAuthToken()) {
        try {
          const res = await apiDeleteEconomyPreset(presetId);
          const serverPresets = Array.isArray(res?.presets)
            ? res.presets.slice(0, MAX_LOADOUT_PRESETS)
            : current.presets.filter((p) => p.id !== presetId);
          commitWalletOptimistically({
            ...walletRef.current,
            presets: serverPresets,
            updated_at_ms: Date.now(),
          });
          playSound('click');
          toast.info('Đã xóa bộ trang bị.');
          return;
        } catch (err) {
          toast.error(
            err instanceof Error && err.message
              ? err.message
              : 'Không thể xóa bộ trang bị lúc này.'
          );
          return;
        }
      }

      const nextPresets = current.presets.filter((p) => p.id !== presetId);
      persistEquipChange(current.equipped, { presets: nextPresets });
      playSound('click');
      toast.info('Đã xóa bộ trang bị.');
    },
    [commitWalletOptimistically, persistEquipChange, toast]
  );

  const setCustomAvatarUrl = useCallback(
    (url: string | null): boolean => {
      if (!isValidCustomAvatarUrl(url)) {
        playSound('error');
        toast.error('Ảnh đại diện không hợp lệ hoặc vượt quá giới hạn 256 KB.');
        return false;
      }
      const cleaned = url ? url.trim() : null;
      const nextEquipped: EquippedLoadout = {
        ...walletRef.current.equipped,
        custom_avatar_url: cleaned,
      };
      persistEquipChange(nextEquipped, { custom_avatar_url: cleaned });
      playSound('success');
      toast.success(
        cleaned
          ? 'Đã cập nhật ảnh đại diện cá nhân của bạn!'
          : 'Đã chuyển về ảnh đại diện nghệ thuật.'
      );
      return true;
    },
    [persistEquipChange, toast]
  );

  const markOnboardingComplete = useCallback(() => {
    const current = walletRef.current;
    if (current.onboarding_completed_v1) return;
    earnCoins('onboarding_complete', {
      idempotencyKey: 'onboarding_complete_v1',
      label: 'Hoàn thành hướng dẫn khởi đầu!',
    });
    persistEquipChange(walletRef.current.equipped, { onboarding_completed_v1: true });
  }, [earnCoins, persistEquipChange]);

  const markHandbookChapterRead = useCallback(
    (chapterId: string): { awarded: number; firstChapter: boolean } => {
      const cleanId = chapterId.trim();
      if (!cleanId) return { awarded: 0, firstChapter: false };
      const current = walletRef.current;
      if (current.read_handbook_chapters.includes(cleanId)) {
        return { awarded: 0, firstChapter: false };
      }

      const firstChapter = current.read_handbook_chapters.length === 0;
      const nextChapters = [...current.read_handbook_chapters, cleanId];

      const earnRes = firstChapter
        ? earnCoins('handbook_chapter_first', {
            idempotencyKey: 'handbook_chapter_first_v1',
            label: 'Đọc xong chương Sổ tay đầu tiên!',
            metadata: { chapter_id: cleanId },
          })
        : earnCoins('handbook_chapter_read', {
            idempotencyKey: `handbook_chapter_read_${cleanId}`,
            label: 'Hoàn thành chương Sổ tay!',
            metadata: { chapter_id: cleanId },
          });

      persistEquipChange(walletRef.current.equipped, { read_handbook_chapters: nextChapters });
      return { awarded: earnRes.awarded, firstChapter };
    },
    [earnCoins, persistEquipChange]
  );

  const claimMilestone = useCallback(
    (milestoneId: string, amount?: number, label?: string): EarnActionResult => {
      const cleanId = milestoneId.trim();
      return earnCoins('milestone_claim', {
        idempotencyKey: `milestone:${cleanId}`,
        amount,
        label: label || 'Nhận thưởng cột mốc thành tích!',
        metadata: { milestone_id: cleanId },
      });
    },
    [earnCoins]
  );

  // ── Effect & Audio Preference Updaters ────────────────────────────────────
  const updateEffectToggles = useCallback((partial: Partial<EconomyEffectToggles>) => {
    setEffectToggles((prev) => {
      const nextSounds =
        partial.sounds !== undefined
          ? partial.sounds
          : partial.soundPacks !== undefined
          ? partial.soundPacks
          : prev.sounds;
      if (partial.sounds !== undefined || partial.soundPacks !== undefined) {
        setSoundMutedState(!nextSounds);
      }
      return {
        ...prev,
        ...partial,
        sounds: nextSounds,
        soundPacks: nextSounds,
      };
    });
  }, []);

  const setEffectIntensity = useCallback((intensity: EffectIntensity) => {
    setEffectIntensityState(intensity);
  }, []);

  const setMasterVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.45));
    setMasterVolumeState(clamped);
  }, []);

  const setSoundMuted = useCallback((muted: boolean) => {
    setSoundMutedState(muted);
    setEffectToggles((prev) => ({
      ...prev,
      sounds: !muted,
      soundPacks: !muted,
    }));
  }, []);

  // ── Global DOM Event Bus (`metalearn:award-coin`, `metalearn:onboarding-completed`, `metalearn:handbook-progress`)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleAwardCoin = (ev: Event) => {
      const detail = (ev as CustomEvent<AwardCoinEventDetail>).detail;
      if (!detail || !detail.reason) return;
      earnCoins(detail.reason, {
        idempotencyKey: detail.idempotencyKey,
        label: detail.label,
        originX: detail.originX,
        originY: detail.originY,
        amount: detail.amount,
        metadata: detail.metadata,
      });
    };

    const handleOnboardingDone = () => {
      markOnboardingComplete();
    };

    const handleHandbookProgress = (ev: Event) => {
      const detail = (ev as CustomEvent<HandbookProgressEventDetail>).detail;
      if (!detail) return;
      const incoming: string[] = [];
      if (typeof detail.chapterId === 'string' && detail.chapterId.trim()) {
        incoming.push(detail.chapterId.trim());
      }
      if (Array.isArray(detail.readChapters)) {
        for (const ch of detail.readChapters) {
          if (typeof ch === 'string' && ch.trim()) {
            incoming.push(ch.trim());
          }
        }
      }
      if (incoming.length === 0) return;

      const current = walletRef.current;
      const mergedSet = new Set<string>(current.read_handbook_chapters);
      let changed = false;
      for (const ch of incoming) {
        if (!mergedSet.has(ch)) {
          mergedSet.add(ch);
          changed = true;
        }
      }
      if (changed) {
        persistEquipChange(current.equipped, {
          read_handbook_chapters: Array.from(mergedSet),
        });
      }
    };

    window.addEventListener(AWARD_COIN_EVENT, handleAwardCoin);
    window.addEventListener(ONBOARDING_COMPLETED_EVENT, handleOnboardingDone);
    window.addEventListener(HANDBOOK_PROGRESS_EVENT, handleHandbookProgress);
    return () => {
      window.removeEventListener(AWARD_COIN_EVENT, handleAwardCoin);
      window.removeEventListener(ONBOARDING_COMPLETED_EVENT, handleOnboardingDone);
      window.removeEventListener(HANDBOOK_PROGRESS_EVENT, handleHandbookProgress);
    };
  }, [earnCoins, markOnboardingComplete, persistEquipChange]);

  const value = useMemo<EconomyContextValue>(
    () => ({
      wallet,
      ledger,
      loading,
      syncStatus,
      pendingCount,
      checkedInToday,
      streakMultiplier,
      nextCheckinReward,
      isOwned,
      isItemOwned: isOwned,
      isThemeOwned,
      isEquipped,
      equipV3Slot,
      setEquippedStickers,
      earnCoins,
      dailyCheckin,
      purchaseItem,
      purchaseTheme,
      equipItem,
      unequipCategory,
      shuffleLoadout,
      syncPresetsFromServer,
      savePreset,
      renamePreset,
      applyPreset,
      deletePreset,
      setCustomAvatarUrl,
      markOnboardingComplete,
      markHandbookChapterRead,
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
      triggerTaskCelebration,
      refreshWallet,
      syncNow,
    }),
    [
      wallet,
      ledger,
      loading,
      syncStatus,
      pendingCount,
      checkedInToday,
      streakMultiplier,
      nextCheckinReward,
      isOwned,
      isThemeOwned,
      isEquipped,
      equipV3Slot,
      setEquippedStickers,
      earnCoins,
      dailyCheckin,
      purchaseItem,
      purchaseTheme,
      equipItem,
      unequipCategory,
      shuffleLoadout,
      syncPresetsFromServer,
      savePreset,
      renamePreset,
      applyPreset,
      deletePreset,
      setCustomAvatarUrl,
      markOnboardingComplete,
      markHandbookChapterRead,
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
      triggerTaskCelebration,
      refreshWallet,
      syncNow,
    ]
  );

  return <EconomyContext.Provider value={value}>{children}</EconomyContext.Provider>;
}

export function useEconomy(): EconomyContextValue {
  const ctx = useContext(EconomyContext);
  if (!ctx) {
    throw new Error('useEconomy must be used within EconomyProvider');
  }
  return ctx;
}

/**
 * Mounts `<EffectsStage />` once at app root (`App.tsx`), wired seamlessly to
 * `EconomyContext` equipped loadout, live Shop preview overrides, audio toggles,
 * and `ThemeContext`'s low-spec performance mode.
 */
export function GlobalEffectsOverlay(): React.ReactElement | null {
  const {
    wallet,
    effectToggles,
    effectIntensity,
    soundMuted,
    previewOverride,
  } = useEconomy();
  const { settings, effectiveReducedMotion } = useTheme();

  const stageToggles = useMemo<EffectToggles>(
    () => ({
      backgrounds: effectToggles.backgrounds,
      cursorTrails: effectToggles.cursorTrails,
      clickEffects: effectToggles.clickEffects,
      taskEffects: effectToggles.taskEffects,
      uiEffects: effectToggles.uiEffects,
      sounds: effectToggles.sounds && !soundMuted,
      avatarFrames: effectToggles.avatarFrames,
    }),
    [effectToggles, soundMuted]
  );

  return (
    <>
      {wallet.equipped.animated_theme && effectToggles.backgrounds && (
        <AnimatedThemeCanvas
          animatedThemeId={wallet.equipped.animated_theme}
          reduceMotion={effectiveReducedMotion}
          lowSpecMode={settings.lowSpecMode}
          intensity={effectIntensity}
        />
      )}
      <EffectsStage
        backgroundId={wallet.equipped.background ?? null}
        cursorTrailId={wallet.equipped.cursor_trail ?? null}
        clickEffectId={wallet.equipped.click_effect ?? null}
        uiEffectId={wallet.equipped.ui_effect ?? null}
        taskEffectId={wallet.equipped.task_effect ?? null}
        soundPackId={wallet.equipped.sound_pack ?? null}
        toggles={stageToggles}
        intensity={effectIntensity}
        lowSpecMode={settings.lowSpecMode}
        previewOverride={previewOverride}
      />
    </>
  );
}

/**
 * Pure preset loadout sanitizer restoring all 10 core slots + theme (incl. Phase 2 `theme:theme_p2_*`)
 * + `custom_avatar_url` + all v3/v4 slots (`banner`, `chat_bubble`, `pet_id`, `bgm_pack`, `animated_theme`, `stickers`).
 */
export function buildSanitizedPresetLoadout(
  current: EquippedLoadout,
  presetEquipped: EquippedLoadout,
  isOwnedFn: (itemId: string) => boolean,
  isThemeOwnedFn: (themeId: string) => boolean
): EquippedLoadout {
  const sanitized: EquippedLoadout = { ...current };
  for (const catMeta of SHOP_CATEGORY_LIST) {
    const val = presetEquipped[catMeta.equipSlot];
    if (val === null || val === undefined || isOwnedFn(val)) {
      sanitized[catMeta.equipSlot] = val ?? null;
    }
  }
  if (presetEquipped.theme && isThemeOwnedFn(presetEquipped.theme)) {
    const rawTheme = presetEquipped.theme;
    if (isPhase2ThemeId(rawTheme)) {
      sanitized.theme = rawTheme.startsWith('theme:') ? rawTheme : `theme:${rawTheme}`;
    } else {
      sanitized.theme = resolveCanonicalThemeId(rawTheme as ThemeId);
    }
  }
  if (presetEquipped.custom_avatar_url !== undefined) {
    sanitized.custom_avatar_url = presetEquipped.custom_avatar_url;
  }

  const v3SingleSlots = [
    'banner',
    'chat_bubble',
    'pet_id',
    'bgm_pack',
    'animated_theme',
  ] as const;
  for (const slot of v3SingleSlots) {
    const val = presetEquipped[slot];
    if (val === null || val === undefined || isOwnedFn(val)) {
      sanitized[slot] = val ?? null;
    }
  }
  if (Array.isArray(presetEquipped.stickers)) {
    sanitized.stickers = Array.from(
      new Set(presetEquipped.stickers.filter((id) => Boolean(id) && isOwnedFn(id)))
    );
  }
  return sanitized;
}
