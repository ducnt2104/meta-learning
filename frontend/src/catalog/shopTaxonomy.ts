import type { Rarity, ShopCategoryId } from './types';
import type { V3ExtensionCategoryId } from './index';

export type MegaGroupId =
  | 'profile_identity'
  | 'effects_fx'
  | 'spaces_bg'
  | 'audio_focus'
  | 'social_chat'
  | 'treasures_utils';

export type StyleTagId =
  | 'galaxy'
  | 'classic'
  | 'cyberpunk'
  | 'nature'
  | 'minimal'
  | 'anime'
  | 'ocean'
  | 'fire'
  | 'crystal'
  | 'retro';

export type RenderEngineId =
  | 'svg'
  | 'canvas2d'
  | 'webgl2'
  | 'glb3d'
  | 'webaudio'
  | 'audio_stream';

export type ShopSubTabId =
  | ShopCategoryId
  | V3ExtensionCategoryId
  | 'themes'
  | 'mystery'
  | 'utilities'
  | 'giftcode'
  | 'audio_studio';

export interface MegaGroupMeta {
  id: MegaGroupId;
  label: string;
  shortLabel: string;
  description: string;
  defaultSubTab: ShopSubTabId;
  subTabs: ShopSubTabId[];
}

export const SHOP_MEGA_GROUPS: MegaGroupMeta[] = [
  {
    id: 'profile_identity',
    label: 'Hồ sơ & Danh xưng',
    shortLabel: 'Hồ sơ',
    description: 'Ảnh đại diện, khung viền, ảnh bìa, danh hiệu, huy hiệu và thú cưng đồng hành.',
    defaultSubTab: 'avatars',
    subTabs: ['avatars', 'avatar_frames', 'banners', 'titles', 'badges', 'pets'],
  },
  {
    id: 'effects_fx',
    label: 'Hiệu ứng & Tương tác',
    shortLabel: 'Hiệu ứng',
    description: 'Hiệu ứng giao diện, nền chủ đề động, vệt con trỏ, chạm tay và hoàn thành.',
    defaultSubTab: 'ui_effects',
    subTabs: ['ui_effects', 'animated_themes', 'cursor_trails', 'click_effects', 'task_effects'],
  },
  {
    id: 'spaces_bg',
    label: 'Không gian & Nền động',
    shortLabel: 'Không gian',
    description: 'Chủ đề giao diện sáng/tối theo mùa và hình nền chuyển động.',
    defaultSubTab: 'themes',
    subTabs: ['themes', 'backgrounds'],
  },
  {
    id: 'audio_focus',
    label: 'Âm thanh & Tập trung',
    shortLabel: 'Âm thanh',
    description: 'Nhạc nền tập trung, gói âm thanh tương tác và phòng hòa âm Ambient.',
    defaultSubTab: 'bgm_packs',
    subTabs: ['bgm_packs', 'sound_packs', 'audio_studio'],
  },
  {
    id: 'social_chat',
    label: 'Giao tiếp & Cộng đồng',
    shortLabel: 'Cộng đồng',
    description: 'Khung tin nhắn nổi bật và bộ nhãn dán học tập sinh động.',
    defaultSubTab: 'chat_bubbles',
    subTabs: ['chat_bubbles', 'stickers'],
  },
  {
    id: 'treasures_utils',
    label: 'Kho báu & Tiện ích',
    shortLabel: 'Kho báu',
    description: 'Rương kho báu bảo hiểm Pity, vật phẩm hỗ trợ và nhập Giftcode.',
    defaultSubTab: 'mystery',
    subTabs: ['mystery', 'utilities', 'giftcode'],
  },
];

export const SUB_TAB_TO_MEGA: Record<ShopSubTabId, MegaGroupId> = {
  avatars: 'profile_identity',
  avatar_frames: 'profile_identity',
  banners: 'profile_identity',
  titles: 'profile_identity',
  badges: 'profile_identity',
  pets: 'profile_identity',
  ui_effects: 'effects_fx',
  animated_themes: 'effects_fx',
  cursor_trails: 'effects_fx',
  click_effects: 'effects_fx',
  task_effects: 'effects_fx',
  themes: 'spaces_bg',
  backgrounds: 'spaces_bg',
  bgm_packs: 'audio_focus',
  sound_packs: 'audio_focus',
  audio_studio: 'audio_focus',
  chat_bubbles: 'social_chat',
  stickers: 'social_chat',
  mystery: 'treasures_utils',
  utilities: 'treasures_utils',
  giftcode: 'treasures_utils',
};

export const STYLE_TAG_LABELS: Record<StyleTagId, string> = {
  galaxy: 'Thiên hà',
  classic: 'Cổ điển',
  cyberpunk: 'Cyberpunk',
  nature: 'Thiên nhiên',
  minimal: 'Tối giản',
  anime: 'Anime',
  ocean: 'Đại dương',
  fire: 'Lửa & Năng lượng',
  crystal: 'Pha lê',
  retro: 'Retro',
};

export const STYLE_TAG_LIST: StyleTagId[] = [
  'galaxy',
  'classic',
  'cyberpunk',
  'nature',
  'minimal',
  'anime',
  'ocean',
  'fire',
  'crystal',
  'retro',
];

export const ENGINE_LABELS: Record<RenderEngineId, string> = {
  svg: 'SVG Vector',
  canvas2d: 'Canvas 2D',
  webgl2: 'WebGL2 Shader',
  glb3d: '3D GLB',
  webaudio: 'Web Audio Synth',
  audio_stream: 'Audio Loop',
};

export function inferStyleTagFromText(raw: string): StyleTagId {
  const s = (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (/ngan ha|tinh van|vu tru|sao|thien ha|galaxy|cosmic|aurora|cuc quang/.test(s)) return 'galaxy';
  if (/cyber|neon|glitch|hacker|luong tu|laser|scifi|mecha|robot/.test(s)) return 'cyberpunk';
  if (/dai duong|bien|nuoc|song|ocean|mua/.test(s)) return 'ocean';
  if (/lua|phuong hoang|thai duong|mat troi|fire|nhiet/.test(s)) return 'fire';
  if (/pha le|kim cuong|bang|tuyet|crystal|ice|prism|lang kinh/.test(s)) return 'crystal';
  if (/rung|la|hoa|anh dao|sen|thien nhien|cat tien|xuan|nature|tre/.test(s)) return 'nature';
  if (/pixel|8-bit|8bit|retro|arcade|synthwave|co dien/.test(s)) return 'retro';
  if (/chibi|meo|cao|tho|ky lan|anime|cu/.test(s)) return 'anime';
  if (/toi gian|minimal|giay|don gian|tinh khiet/.test(s)) return 'minimal';
  return 'classic';
}

export function inferEngineForCategory(category: string): RenderEngineId {
  switch (category) {
    case 'backgrounds':
    case 'animated_themes':
    case 'cursor_trails':
    case 'click_effects':
    case 'task_effects':
      return 'canvas2d';
    case 'sound_packs':
      return 'webaudio';
    case 'bgm_packs':
      return 'audio_stream';
    case 'avatar_frames':
    case 'pets':
    case 'badges':
      return 'svg';
    default:
      return 'svg';
  }
}

export function normalizeRarityId(raw: string | undefined | null): Rarity {
  switch ((raw || '').toLowerCase()) {
    case 'rare':
      return 'rare';
    case 'epic':
      return 'epic';
    case 'legendary':
      return 'legendary';
    case 'unique':
    case 'mythic':
      return 'mythic';
    default:
      return 'common';
  }
}

export type Phase2ExpansionItem = {
  id: string;
  name: string;
  description: string;
  category: ShopCategoryId | V3ExtensionCategoryId | 'themes' | string;
  mega_group: MegaGroupId;
  rarity: Rarity;
  price: number;
  style: StyleTagId;
  styles?: StyleTagId[];
  engine: RenderEngineId;
  colors: [string, string, string];
  icon?: string;
  model_glb?: string;
  wave?: OscillatorType;
  base_freq?: number;
};

export function resolveMegaGroupForCategory(category: string): MegaGroupId {
  if (category in SUB_TAB_TO_MEGA) {
    return SUB_TAB_TO_MEGA[category as ShopSubTabId];
  }
  return 'effects_fx';
}

export function getMegaGroupLabel(id: MegaGroupId): string {
  return SHOP_MEGA_GROUPS.find((g) => g.id === id)?.label ?? id;
}
