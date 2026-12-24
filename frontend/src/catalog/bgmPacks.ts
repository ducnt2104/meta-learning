import type { Rarity } from './types';

export type BgmEngineMode =
  | 'rain'
  | 'forest'
  | 'lofi'
  | 'ocean'
  | 'cafe'
  | 'piano'
  | 'zen_chime'
  | 'dan_tranh'
  | 'synthwave'
  | 'aurora_pad'
  | 'deep_space'
  | 'cosmic_symphony';

export interface BgmPackConfig {
  mode: BgmEngineMode;
  bpm: number;
  rootFreq: number;
  scaleRatios: number[];
  noiseType: 'none' | 'pink' | 'brown' | 'ocean';
  filterFreq: number;
  padWave: OscillatorType;
  accentColor: string;
}

export interface BgmPackItem {
  id: string;
  name: string;
  description: string;
  category: 'bgm_packs';
  rarity: Rarity;
  price: number;
  config: BgmPackConfig;
}

type BgmSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  mode: BgmEngineMode,
  bpm: number,
  rootFreq: number,
  scaleRatios: number[],
  noiseType: 'none' | 'pink' | 'brown' | 'ocean',
  filterFreq: number,
  padWave: OscillatorType,
  accentColor: string,
];

const RAW_BGM_PACKS: BgmSeed[] = [
  [
    'bgm_mua_nhe_cua_so',
    'Mưa Nhẹ Bên Cửa Sổ',
    'Tiếng mưa rơi đều êm ái che tạp âm, lý tưởng cho đọc hiểu và làm đề.',
    'common',
    0,
    'rain',
    60,
    220,
    [1, 1.2, 1.5],
    'pink',
    780,
    'sine',
    '#38BDF8',
  ],
  [
    'bgm_rung_dem_yen_tinh',
    'Rừng Đêm Yên Tĩnh',
    'Gió nhẹ qua tán cây kèm âm ngân xa tạo không gian sâu lắng.',
    'common',
    0,
    'forest',
    56,
    196,
    [1, 1.25, 1.5],
    'brown',
    420,
    'sine',
    '#10B981',
  ],
  [
    'bgm_lofi_hoc_tap',
    'Lo-Fi Học Tập Êm Dịu',
    'Hợp âm ấm áp không lời giữ nhịp tập trung nhẹ nhàng nhiều giờ.',
    'common',
    0,
    'lofi',
    72,
    261.63,
    [1, 1.25, 1.5, 1.875],
    'pink',
    520,
    'triangle',
    '#8B5CF6',
  ],
  [
    'bgm_tieng_song_bien',
    'Sóng Biển Chiều Tà',
    'Nhịp sóng vỗ bờ lên xuống tự nhiên giúp giải tỏa căng thẳng.',
    'common',
    120,
    'ocean',
    52,
    174.61,
    [1, 1.25, 1.5],
    'ocean',
    620,
    'sine',
    '#0284C7',
  ],
  [
    'bgm_quan_ca_phe_am',
    'Quán Cà Phê Ấm Áp',
    'Không khí thư thái với tiếng nền ấm nhẹ và hợp âm jazz tối giản.',
    'common',
    160,
    'cafe',
    76,
    246.94,
    [1, 1.2, 1.5, 1.8],
    'brown',
    680,
    'triangle',
    '#D97706',
  ],
  [
    'bgm_piano_mua_thu',
    'Dương Cầm Mùa Thu',
    'Giai điệu piano mộc chậm rãi cho các buổi viết luận và ôn lý thuyết.',
    'rare',
    300,
    'piano',
    64,
    293.66,
    [1, 1.125, 1.25, 1.5, 1.875],
    'none',
    1150,
    'triangle',
    '#F59E0B',
  ],
  [
    'bgm_chuong_gio_thien',
    'Chuông Gió Thiền Định',
    'Âm ngân trong trẻo kết hợp nền hòa âm tĩnh tại giúp ổn định nhịp thở.',
    'rare',
    340,
    'zen_chime',
    54,
    329.63,
    [1, 1.125, 1.5, 1.667, 2],
    'none',
    1400,
    'sine',
    '#14B8A6',
  ],
  [
    'bgm_dan_tranh_tinh_tam',
    'Đàn Tranh Tĩnh Tâm',
    'Ngũ cung phương Đông thanh tao điểm xuyết nhẹ nhàng từng nhịp.',
    'rare',
    380,
    'dan_tranh',
    62,
    293.66,
    [1, 1.125, 1.333, 1.5, 1.778],
    'none',
    1280,
    'triangle',
    '#E11D48',
  ],
  [
    'bgm_synthwave_dem_khuya',
    'Synthwave Đêm Khuya',
    'Nền analog mượt mà đầy năng lượng cho giờ luyện lập trình & toán.',
    'epic',
    680,
    'synthwave',
    86,
    220,
    [1, 1.2, 1.5, 1.8],
    'none',
    820,
    'sawtooth',
    '#EC4899',
  ],
  [
    'bgm_cuc_quang_bac_au',
    'Cực Quang Bắc Âu',
    'Tầng âm ambient rộng mở êm ái như đứng dưới bầu trời sao phương Bắc.',
    'epic',
    760,
    'aurora_pad',
    58,
    246.94,
    [1, 1.25, 1.5, 2],
    'pink',
    940,
    'sine',
    '#06B6D4',
  ],
  [
    'bgm_khong_gian_vu_tru',
    'Không Gian Vũ Trụ Sâu',
    'Dải âm trầm huyền ảo và tinh thể lấp lánh cho trạng thái tập trung sâu.',
    'legendary',
    1400,
    'deep_space',
    50,
    146.83,
    [1, 1.5, 2, 2.5],
    'brown',
    660,
    'sine',
    '#6366F1',
  ],
  [
    'bgm_giao_huong_vo_cuc',
    'Giao Hưởng Vô Cực',
    'Hòa âm đa tầng kết hợp đàn hạc, pad không gian và xung nhịp cân bằng.',
    'mythic',
    2200,
    'cosmic_symphony',
    66,
    261.63,
    [1, 1.25, 1.5, 1.875, 2.25],
    'pink',
    1350,
    'triangle',
    '#F43F5E',
  ],
];

export const BGM_PACKS_CATALOG: BgmPackItem[] = RAW_BGM_PACKS.map(
  ([
    id,
    name,
    description,
    rarity,
    price,
    mode,
    bpm,
    rootFreq,
    scaleRatios,
    noiseType,
    filterFreq,
    padWave,
    accentColor,
  ]) => ({
    id,
    name,
    description,
    category: 'bgm_packs',
    rarity,
    price,
    config: {
      mode,
      bpm,
      rootFreq,
      scaleRatios,
      noiseType,
      filterFreq,
      padWave,
      accentColor,
    },
  }),
);
