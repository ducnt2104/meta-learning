export type ShopCategoryId =
  | 'titles'
  | 'badges'
  | 'ui_effects'
  | 'sound_packs'
  | 'backgrounds'
  | 'task_effects'
  | 'cursor_trails'
  | 'click_effects'
  | 'avatars'
  | 'avatar_frames';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type EquipSlotKey =
  | 'title'
  | 'badge'
  | 'ui_effect'
  | 'sound_pack'
  | 'background'
  | 'task_effect'
  | 'cursor_trail'
  | 'click_effect'
  | 'avatar'
  | 'avatar_frame';

export interface RarityMeta {
  id: Rarity;
  label: string;
  color: string;
  borderColor: string;
  bgTint: string;
  glowColor: string;
  order: number;
}

export interface CategoryMeta {
  id: ShopCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  equipSlot: EquipSlotKey;
  icon: string;
}

export type TitleStyle =
  | 'gradient'
  | 'neon'
  | 'metallic'
  | 'glitch'
  | 'fire'
  | 'ice'
  | 'holographic'
  | 'typewriter'
  | 'aurora'
  | 'royal';

export interface TitleConfig {
  style: TitleStyle;
  colors: [string, string] | [string, string, string];
  glowColor: string;
  icon: string;
  animSpeed: number;
}

export type BadgeShape =
  | 'shield'
  | 'crown'
  | 'crystal'
  | 'medal'
  | 'hex'
  | 'star'
  | 'laurel'
  | 'orb'
  | 'ribbon'
  | 'crest';

export type BadgeGlyph =
  | 'bolt'
  | 'book'
  | 'flame'
  | 'atom'
  | 'feather'
  | 'compass'
  | 'diamond'
  | 'leaf'
  | 'moon'
  | 'sun'
  | 'sword'
  | 'owl'
  | 'dragon'
  | 'infinity'
  | 'prism'
  | 'wave'
  | 'gear'
  | 'trophy'
  | 'spark'
  | 'phoenix'
  | 'lotus'
  | 'anchor'
  | 'eye'
  | 'music'
  | 'planet'
  | 'flask';

export interface BadgeConfig {
  shape: BadgeShape;
  glyph: BadgeGlyph;
  primary: string;
  secondary: string;
  accent: string;
  shimmer: boolean;
}

export type UiEffectType =
  | 'conic-border'
  | 'glass-refract'
  | 'rgb-shadow'
  | 'magnetic-wave'
  | 'scifi-hud'
  | 'glitter-sheen'
  | 'tilt-3d'
  | 'neon-edge'
  | 'aurora-card'
  | 'ink-frame'
  | 'pulse-aura'
  | 'prism-foil'
  | 'cyber-scan';

export interface UiEffectConfig {
  effectType: UiEffectType;
  primary: string;
  secondary: string;
  glowAlpha: number;
  borderWidth: number;
  speed: number;
}

export type SoundPackStyle =
  | 'mechanical'
  | 'crystal'
  | 'water'
  | 'chiptune'
  | 'scifi'
  | 'windchime'
  | 'piano'
  | 'koto'
  | 'lofi'
  | 'arcade'
  | 'firework'
  | 'percussion'
  | 'kalimba'
  | 'harp'
  | 'marimba'
  | 'laser'
  | 'flute'
  | 'bell'
  | 'synth'
  | 'cosmic';

export interface SoundPackConfig {
  wave: OscillatorType;
  subWave: OscillatorType;
  baseFreq: number;
  harmonicRatio: number;
  attackMs: number;
  decayMs: number;
  filterFreq: number;
  filterQ: number;
  noiseMix: number;
  chordIntervals: number[];
  clickFreq: number;
  coinFreqs: [number, number, number];
  style: SoundPackStyle;
}

export type BackgroundMode =
  | 'mesh'
  | 'aurora'
  | 'meteors'
  | 'matrix'
  | 'waves'
  | 'sakura'
  | 'snow'
  | 'synthgrid'
  | 'nebula'
  | 'neural'
  | 'embers'
  | 'starfield'
  | 'honeycomb'
  | 'prism'
  | 'fireflies'
  | 'bubbles';

export interface BackgroundConfig {
  mode: BackgroundMode;
  palette: [string, string, string];
  density: number;
  speed: number;
  opacity: number;
}

export type TaskEffectPattern =
  | 'fireworks'
  | 'lightning'
  | 'starburst'
  | 'shockwave'
  | 'butterflies'
  | 'coin_rain'
  | 'energy_slash'
  | 'magic_circle'
  | 'confetti_cannon'
  | 'phoenix_feathers'
  | 'vortex'
  | 'ribbons'
  | 'meteor_shower'
  | 'prism_shatter';

export interface TaskEffectConfig {
  pattern: TaskEffectPattern;
  colors: string[];
  count: number;
  screenShake: boolean;
  durationMs: number;
}

export type CursorTrailStyle =
  | 'ribbon'
  | 'dust'
  | 'comet'
  | 'plasma'
  | 'bubbles'
  | 'petals'
  | 'ink'
  | 'smoke'
  | 'pixels'
  | 'binary'
  | 'prism'
  | 'sparkles'
  | 'rings'
  | 'feathers';

export interface CursorTrailConfig {
  style: CursorTrailStyle;
  colors: string[];
  size: number;
  lifeMs: number;
  gravity: number;
  glow: number;
}

export type ClickEffectBurst =
  | 'radar'
  | 'petals'
  | 'confetti'
  | 'lightning'
  | 'crystal'
  | 'energy_ring'
  | 'hearts'
  | 'nova'
  | 'ink_splash'
  | 'soundwave'
  | 'glitch'
  | 'lotus'
  | 'shock_hex'
  | 'fire_sparks';

export interface ClickEffectConfig {
  burst: ClickEffectBurst;
  colors: string[];
  count: number;
  radius: number;
  lifeMs: number;
}

export type AvatarArchetype =
  | 'cyberpunk'
  | 'chibi'
  | 'geometric'
  | 'astronaut'
  | 'mascot'
  | 'scholar'
  | 'mythic'
  | 'pixel'
  | 'neon_abstract'
  | 'mecha';

export type AvatarAccessory =
  | 'none'
  | 'glasses'
  | 'visor'
  | 'halo'
  | 'crown'
  | 'headphones'
  | 'scarf'
  | 'antenna'
  | 'wings'
  | 'laurel'
  | 'monocle'
  | 'horns'
  | 'bowtie'
  | 'earrings'
  | 'mask';

export type AvatarEyeStyle =
  | 'bright'
  | 'visor_glow'
  | 'star'
  | 'focused'
  | 'happy'
  | 'cyber'
  | 'mystic'
  | 'pixel'
  | 'wink'
  | 'noble';

export interface AvatarConfig {
  archetype: AvatarArchetype;
  bgColors: [string, string];
  skinOrCore: string;
  accent: string;
  hairOrCrown: string;
  accessory: AvatarAccessory;
  eyeStyle: AvatarEyeStyle;
  seed: number;
}

export type AvatarFrameStyle =
  | 'energy_ring'
  | 'wings'
  | 'nebula_halo'
  | 'orbit_particles'
  | 'breathing'
  | 'hologram_glitch'
  | 'royal_gold'
  | 'planets'
  | 'electric_arc'
  | 'crystal_hex'
  | 'sakura_ring'
  | 'fire_crown'
  | 'aurora_band';

export interface AvatarFrameConfig {
  frameStyle: AvatarFrameStyle;
  colors: [string, string] | [string, string, string];
  speed: number;
  glow: number;
}

export interface ShopItem<C extends ShopCategoryId = ShopCategoryId, TConfig = unknown> {
  id: string;
  name: string;
  description: string;
  category: C;
  rarity: Rarity;
  price: number;
  config: TConfig;
}

export type TitleItem = ShopItem<'titles', TitleConfig>;
export type BadgeItem = ShopItem<'badges', BadgeConfig>;
export type UiEffectItem = ShopItem<'ui_effects', UiEffectConfig>;
export type SoundPackItem = ShopItem<'sound_packs', SoundPackConfig>;
export type BackgroundItem = ShopItem<'backgrounds', BackgroundConfig>;
export type TaskEffectItem = ShopItem<'task_effects', TaskEffectConfig>;
export type CursorTrailItem = ShopItem<'cursor_trails', CursorTrailConfig>;
export type ClickEffectItem = ShopItem<'click_effects', ClickEffectConfig>;
export type AvatarItem = ShopItem<'avatars', AvatarConfig>;
export type AvatarFrameItem = ShopItem<'avatar_frames', AvatarFrameConfig>;

export type AnyShopItem =
  | TitleItem
  | BadgeItem
  | UiEffectItem
  | SoundPackItem
  | BackgroundItem
  | TaskEffectItem
  | CursorTrailItem
  | ClickEffectItem
  | AvatarItem
  | AvatarFrameItem;

export type SoundEventType = 'click' | 'success' | 'error' | 'unlock' | 'complete' | 'coin';

export type EffectIntensity = 'off' | 'low' | 'normal' | 'max';

export interface EffectToggles {
  backgrounds: boolean;
  cursorTrails: boolean;
  clickEffects: boolean;
  taskEffects: boolean;
  uiEffects: boolean;
  sounds: boolean;
  avatarFrames: boolean;
}

export interface EffectsPreviewOverride {
  backgroundId?: string | null;
  cursorTrailId?: string | null;
  clickEffectId?: string | null;
  uiEffectId?: string | null;
  taskEffectId?: string | null;
}

export const DEFAULT_EFFECT_TOGGLES: EffectToggles = {
  backgrounds: true,
  cursorTrails: true,
  clickEffects: true,
  taskEffects: true,
  uiEffects: true,
  sounds: true,
  avatarFrames: true,
};

export const RARITY_META: Record<Rarity, RarityMeta> = {
  common: {
    id: 'common',
    label: 'Phổ thông',
    color: '#64748B',
    borderColor: 'rgba(100, 116, 139, 0.35)',
    bgTint: 'rgba(100, 116, 139, 0.10)',
    glowColor: 'rgba(148, 163, 184, 0.25)',
    order: 0,
  },
  rare: {
    id: 'rare',
    label: 'Hiếm',
    color: '#0EA5E9',
    borderColor: 'rgba(14, 165, 233, 0.45)',
    bgTint: 'rgba(14, 165, 233, 0.12)',
    glowColor: 'rgba(56, 189, 248, 0.35)',
    order: 1,
  },
  epic: {
    id: 'epic',
    label: 'Sử thi',
    color: '#A855F7',
    borderColor: 'rgba(168, 85, 247, 0.50)',
    bgTint: 'rgba(168, 85, 247, 0.14)',
    glowColor: 'rgba(192, 132, 252, 0.42)',
    order: 2,
  },
  legendary: {
    id: 'legendary',
    label: 'Huyền thoại',
    color: '#F59E0B',
    borderColor: 'rgba(245, 158, 11, 0.58)',
    bgTint: 'rgba(245, 158, 11, 0.15)',
    glowColor: 'rgba(251, 191, 36, 0.48)',
    order: 3,
  },
  mythic: {
    id: 'mythic',
    label: 'Thần thoại',
    color: '#EC4899',
    borderColor: 'rgba(236, 72, 153, 0.65)',
    bgTint: 'rgba(236, 72, 153, 0.16)',
    glowColor: 'rgba(244, 114, 182, 0.58)',
    order: 4,
  },
};

export const CATEGORY_META: Record<ShopCategoryId, CategoryMeta> = {
  titles: {
    id: 'titles',
    label: 'Danh hiệu',
    shortLabel: 'Danh hiệu',
    description: 'Hiển thị cá tính học tập với hiệu ứng chữ chuyển sắc, phát sáng và hào quang.',
    equipSlot: 'title',
    icon: 'Crown',
  },
  badges: {
    id: 'badges',
    label: 'Huy hiệu',
    shortLabel: 'Huy hiệu',
    description: 'Biểu trưng vector đa lớp sắc nét gắn cạnh tên người dùng trên mọi trang.',
    equipSlot: 'badge',
    icon: 'Shield',
  },
  ui_effects: {
    id: 'ui_effects',
    label: 'Hiệu ứng giao diện',
    shortLabel: 'Giao diện',
    description: 'Nâng cấp thẻ nội dung và nút bấm với viền ánh sáng, kính mờ và phản xạ đa sắc.',
    equipSlot: 'ui_effect',
    icon: 'Sparkles',
  },
  sound_packs: {
    id: 'sound_packs',
    label: 'Gói âm thanh',
    shortLabel: 'Âm thanh',
    description: 'Âm thanh tương tác tổng hợp sống động cho thao tác bấm, hoàn thành bài và nhận xu.',
    equipSlot: 'sound_pack',
    icon: 'Volume2',
  },
  backgrounds: {
    id: 'backgrounds',
    label: 'Hình nền động',
    shortLabel: 'Nền động',
    description: 'Không gian học tập có chiều sâu với cực quang, tinh vân, hoa anh đào và lưới tương lai.',
    equipSlot: 'background',
    icon: 'Image',
  },
  task_effects: {
    id: 'task_effects',
    label: 'Hiệu ứng hoàn thành',
    shortLabel: 'Hoàn thành',
    description: 'Màn ăn mừng bùng nổ mỗi khi nộp bài, mở khóa hoặc chinh phục mục tiêu học tập.',
    equipSlot: 'task_effect',
    icon: 'PartyPopper',
  },
  cursor_trails: {
    id: 'cursor_trails',
    label: 'Vệt con trỏ',
    shortLabel: 'Con trỏ',
    description: 'Dải hạt mượt mà theo dấu chuột và chạm tay trên màn hình.',
    equipSlot: 'cursor_trail',
    icon: 'Wand2',
  },
  click_effects: {
    id: 'click_effects',
    label: 'Hiệu ứng bấm chạm',
    shortLabel: 'Bấm chạm',
    description: 'Sóng lan tỏa, cánh hoa hoặc tia sáng bùng nhẹ tại điểm bạn vừa chạm.',
    equipSlot: 'click_effect',
    icon: 'MousePointerClick',
  },
  avatars: {
    id: 'avatars',
    label: 'Ảnh đại diện',
    shortLabel: 'Avatar',
    description: 'Bộ sưu tập nhân vật nghệ thuật sắc nét theo nhiều phong cách từ học thuật đến tương lai.',
    equipSlot: 'avatar',
    icon: 'UserCircle2',
  },
  avatar_frames: {
    id: 'avatar_frames',
    label: 'Khung đại diện',
    shortLabel: 'Khung',
    description: 'Vòng hào quang, đôi cánh và hành tinh chuyển động quanh ảnh đại diện của bạn.',
    equipSlot: 'avatar_frame',
    icon: 'CircleDashed',
  },
};

export const SHOP_CATEGORY_LIST: CategoryMeta[] = [
  CATEGORY_META.titles,
  CATEGORY_META.badges,
  CATEGORY_META.ui_effects,
  CATEGORY_META.sound_packs,
  CATEGORY_META.backgrounds,
  CATEGORY_META.task_effects,
  CATEGORY_META.cursor_trails,
  CATEGORY_META.click_effects,
  CATEGORY_META.avatars,
  CATEGORY_META.avatar_frames,
];
