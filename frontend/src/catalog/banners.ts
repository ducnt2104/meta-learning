import type { Rarity } from './types';

export type BannerStyle =
  | 'sunrise_mesh'
  | 'paper_grid'
  | 'ocean_waves'
  | 'warm_library'
  | 'sakura_drift'
  | 'aurora_ribbons'
  | 'cyber_grid'
  | 'forest_canopy'
  | 'nebula_stars'
  | 'solar_eclipse'
  | 'phoenix_embers'
  | 'cosmic_prism';

export interface BannerConfig {
  style: BannerStyle;
  colors: [string, string, string];
  accent: string;
  textColor: string;
  animated: boolean;
  speed: number;
}

export interface BannerItem {
  id: string;
  name: string;
  description: string;
  category: 'banners';
  rarity: Rarity;
  price: number;
  config: BannerConfig;
}

type BannerSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  style: BannerStyle,
  colors: [string, string, string],
  accent: string,
  textColor: string,
  animated: boolean,
  speed: number,
];

const RAW_BANNERS: BannerSeed[] = [
  [
    'banner_binh_minh_hoc_thuat',
    'Bình Minh Học Thuật',
    'Dải sáng xanh lam nhẹ nhàng mở đầu ngày học mới đầy tập trung.',
    'common',
    0,
    'sunrise_mesh',
    ['#1E3A8A', '#2563EB', '#38BDF8'],
    '#93C5FD',
    '#FFFFFF',
    false,
    0.6,
  ],
  [
    'banner_giay_note_toi_gian',
    'Giấy Ghi Chú Tối Giản',
    'Nền giấy ngà kẻ ô thanh lịch mang cảm hứng sổ tay học sinh.',
    'common',
    0,
    'paper_grid',
    ['#FAF5EB', '#F3E8D2', '#E7D5B4'],
    '#B45309',
    '#1C1917',
    false,
    0.5,
  ],
  [
    'banner_song_bien_xanh',
    'Sóng Biển Tĩnh Lặng',
    'Làn sóng xanh sâu nhịp nhàng giúp dịu mắt khi ôn luyện dài giờ.',
    'common',
    120,
    'ocean_waves',
    ['#0C4A6E', '#0284C7', '#06B6D4'],
    '#67E8F9',
    '#FFFFFF',
    true,
    0.8,
  ],
  [
    'banner_thu_vien_co_dien',
    'Thư Viện Ánh Đèn',
    'Sắc gỗ trầm ấm áp cùng ánh đèn bàn học cổ điển.',
    'common',
    150,
    'warm_library',
    ['#291D14', '#5C3A21', '#B45309'],
    '#FCD34D',
    '#FEF3C7',
    false,
    0.6,
  ],
  [
    'banner_mua_hoa_anh_dao',
    'Mùa Hoa Anh Đào',
    'Cánh hoa hồng phấn bay nhẹ trên nền trời xuân trong trẻo.',
    'rare',
    280,
    'sakura_drift',
    ['#831843', '#DB2777', '#F9A8D4'],
    '#FDE2E4',
    '#FFFFFF',
    true,
    1.0,
  ],
  [
    'banner_cuc_quang_phuong_bac',
    'Cực Quang Phương Bắc',
    'Dải sáng ngọc lục bảo và xanh lam uốn lượn trên bầu trời đêm.',
    'rare',
    320,
    'aurora_ribbons',
    ['#061326', '#0D9488', '#38BDF8'],
    '#34D399',
    '#F0FDFA',
    true,
    1.1,
  ],
  [
    'banner_luoi_cyber_neon',
    'Lưới Cyber Neon',
    'Đường chân trời kỹ thuật số với lưới ánh sáng hồng và xanh lơ.',
    'rare',
    360,
    'cyber_grid',
    ['#09061A', '#7E22CE', '#EC4899'],
    '#22D3EE',
    '#FFFFFF',
    true,
    1.25,
  ],
  [
    'banner_dai_ngan_cat_tien',
    'Đại Ngàn Cát Tiên',
    'Ánh nắng xuyên tán rừng xanh ngọc và sương sớm đại ngàn.',
    'epic',
    650,
    'forest_canopy',
    ['#052E16', '#047857', '#D97706'],
    '#6EE7B7',
    '#ECFDF5',
    true,
    0.9,
  ],
  [
    'banner_tinh_van_ngan_ha',
    'Tinh Vân Ngân Hà',
    'Dải tinh vân tím sâu thẳm điểm xuyết hàng trăm vì sao lấp lánh.',
    'epic',
    780,
    'nebula_stars',
    ['#090418', '#5B21B6', '#0EA5E9'],
    '#C4B5FD',
    '#FFFFFF',
    true,
    1.15,
  ],
  [
    'banner_nhat_thuc_hoang_kim',
    'Nhật Thực Hoàng Kim',
    'Vầng nhật hoa vàng rực tỏa sáng trên nền đêm huyền bí.',
    'legendary',
    1350,
    'solar_eclipse',
    ['#09090B', '#92400E', '#F59E0B'],
    '#FDE047',
    '#FFFBEB',
    true,
    1.2,
  ],
  [
    'banner_phuong_hoang_tri_thuc',
    'Phượng Hoàng Tri Thức',
    'Làn lửa vàng đỏ kiêu hãnh lan tỏa năng lượng bứt phá giới hạn.',
    'legendary',
    1600,
    'phoenix_embers',
    ['#450A0A', '#DC2626', '#F97316'],
    '#FDE047',
    '#FFFFFF',
    true,
    1.4,
  ],
  [
    'banner_thien_ha_vo_cuc',
    'Thiên Hà Vô Cực',
    'Lăng kính vũ trụ đa sắc chuyển động mượt mà ở đẳng cấp tối thượng.',
    'mythic',
    2400,
    'cosmic_prism',
    ['#1E1B4B', '#EC4899', '#06B6D4'],
    '#FDE047',
    '#FFFFFF',
    true,
    1.5,
  ],
];

export const BANNERS_CATALOG: BannerItem[] = RAW_BANNERS.map(
  ([id, name, description, rarity, price, style, colors, accent, textColor, animated, speed]) => ({
    id,
    name,
    description,
    category: 'banners',
    rarity,
    price,
    config: { style, colors, accent, textColor, animated, speed },
  }),
);
