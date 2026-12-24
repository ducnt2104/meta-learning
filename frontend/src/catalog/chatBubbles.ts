import type { Rarity } from './types';

export type ChatBubbleStyle =
  | 'clean'
  | 'paper'
  | 'mint'
  | 'pastel'
  | 'glass_ice'
  | 'neon_border'
  | 'sakura'
  | 'synthwave'
  | 'aurora'
  | 'royal_gold'
  | 'galaxy'
  | 'mythic_prism';

export interface ChatBubbleConfig {
  style: ChatBubbleStyle;
  bgGradient: [string, string];
  borderColor: string;
  textColor: string;
  glowColor?: string;
  animatedBorder: boolean;
}

export interface ChatBubbleItem {
  id: string;
  name: string;
  description: string;
  category: 'chat_bubbles';
  rarity: Rarity;
  price: number;
  config: ChatBubbleConfig;
}

type BubbleSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  style: ChatBubbleStyle,
  bgGradient: [string, string],
  borderColor: string,
  textColor: string,
  glowColor: string | undefined,
  animatedBorder: boolean,
];

const RAW_CHAT_BUBBLES: BubbleSeed[] = [
  [
    'bubble_tinh_gian_xanh',
    'Tinh Giản Xanh',
    'Khung tin nhắn xanh lam gọn gàng, rõ chữ trên mọi giao diện.',
    'common',
    0,
    'clean',
    ['#EFF6FF', '#DBEAFE'],
    '#93C5FD',
    '#1E3A8A',
    undefined,
    false,
  ],
  [
    'bubble_giay_kraft_am',
    'Giấy Ghi Chú Ấm',
    'Sắc giấy ngà dịu mắt như mẩu ghi chú trao đổi trong lớp học.',
    'common',
    0,
    'paper',
    ['#FFFBEB', '#FEF3C7'],
    '#F59E0B',
    '#78350F',
    undefined,
    false,
  ],
  [
    'bubble_bac_ha_mat',
    'Bạc Hà Mát Mẻ',
    'Tông xanh ngọc bạc hà tươi mới tạo cảm giác thân thiện.',
    'common',
    100,
    'mint',
    ['#ECFDF5', '#D1FAE5'],
    '#34D399',
    '#065F46',
    undefined,
    false,
  ],
  [
    'bubble_pastel_oai_huong',
    'Oải Hương Nhẹ Nhàng',
    'Chuyển sắc tím phấn dịu nhẹ và thanh lịch.',
    'common',
    140,
    'pastel',
    ['#F5F3FF', '#EDE9FE'],
    '#A78BFA',
    '#4C1D95',
    undefined,
    false,
  ],
  [
    'bubble_kinh_bang_gia',
    'Kính Băng Trong Suốt',
    'Hiệu ứng mặt kính băng sắc nét phản chiếu ánh lam mát lạnh.',
    'rare',
    260,
    'glass_ice',
    ['#E0F2FE', '#BAE6FD'],
    '#38BDF8',
    '#0C4A6E',
    'rgba(56,189,248,0.28)',
    false,
  ],
  [
    'bubble_vien_neon_xanh',
    'Viền Neon Điện Quang',
    'Nền đêm sâu kết hợp đường viền xanh điện phát sáng nổi bật.',
    'rare',
    320,
    'neon_border',
    ['#0F172A', '#1E293B'],
    '#22D3EE',
    '#E0F2FE',
    'rgba(34,211,238,0.45)',
    true,
  ],
  [
    'bubble_hoa_dao_xuan',
    'Sắc Đào Mùa Xuân',
    'Tông hồng hoa anh đào mềm mại điểm ánh viền ấm áp.',
    'rare',
    350,
    'sakura',
    ['#FDF2F8', '#FCE7F3'],
    '#F472B6',
    '#831843',
    'rgba(244,114,182,0.32)',
    false,
  ],
  [
    'bubble_synthwave_hoang_hon',
    'Synthwave Hoàng Hôn',
    'Chuyển sắc tím đậm và cam hồng rực rỡ phong cách thập niên 80.',
    'epic',
    620,
    'synthwave',
    ['#2E1065', '#86198F'],
    '#F472B6',
    '#FFF1F2',
    'rgba(236,72,153,0.45)',
    true,
  ],
  [
    'bubble_cuc_quang_ngoc',
    'Cực Quang Lục Bảo',
    'Ánh sáng cực quang xanh ngọc chảy dọc đường viền tin nhắn.',
    'epic',
    740,
    'aurora',
    ['#042F2E', '#0F766E'],
    '#2DD4BF',
    '#F0FDFA',
    'rgba(45,212,191,0.48)',
    true,
  ],
  [
    'bubble_hoang_gia_vang',
    'Hoàng Gia Ánh Vàng',
    'Nền đen tuyền viền kim loại vàng sang trọng chuẩn học giả.',
    'legendary',
    1250,
    'royal_gold',
    ['#18181B', '#27272A'],
    '#F59E0B',
    '#FEF3C7',
    'rgba(245,158,11,0.52)',
    true,
  ],
  [
    'bubble_ngan_ha_tim',
    'Ngân Hà Tinh Tú',
    'Bầu trời tinh vân huyền ảo với ánh sáng tím lam đa tầng.',
    'legendary',
    1500,
    'galaxy',
    ['#1E1B4B', '#4C1D95'],
    '#818CF8',
    '#EEF2FF',
    'rgba(129,140,248,0.55)',
    true,
  ],
  [
    'bubble_lang_kinh_than_thoai',
    'Lăng Kính Thần Thoại',
    'Khung viền cầu vồng lăng kính chuyển màu sống động cho mọi cuộc trò chuyện.',
    'mythic',
    2200,
    'mythic_prism',
    ['#0F172A', '#3B0764'],
    '#EC4899',
    '#FFFFFF',
    'rgba(236,72,153,0.65)',
    true,
  ],
];

export const CHAT_BUBBLES_CATALOG: ChatBubbleItem[] = RAW_CHAT_BUBBLES.map(
  ([id, name, description, rarity, price, style, bgGradient, borderColor, textColor, glowColor, animatedBorder]) => ({
    id,
    name,
    description,
    category: 'chat_bubbles',
    rarity,
    price,
    config: { style, bgGradient, borderColor, textColor, glowColor, animatedBorder },
  }),
);
