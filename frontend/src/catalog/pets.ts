import type { Rarity } from './types';

export type PetSpecies =
  | 'owl'
  | 'cat'
  | 'squirrel'
  | 'arctic_fox'
  | 'crystal_turtle'
  | 'mini_bot'
  | 'star_unicorn'
  | 'phoenix'
  | 'jade_dragon'
  | 'cosmic_spirit';

export interface PetEvolutionStage {
  stage: 1 | 2 | 3 | 4;
  label: string;
  minXp: number;
  scale: number;
  auraGlow: boolean;
  titleSuffix: string;
}

export interface StudyPetConfig {
  species: PetSpecies;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  eyeColor: string;
  studyQuirk: string;
  stages: [PetEvolutionStage, PetEvolutionStage, PetEvolutionStage, PetEvolutionStage];
}

export interface StudyPetItem {
  id: string;
  name: string;
  description: string;
  category: 'pets';
  rarity: Rarity;
  price: number;
  config: StudyPetConfig;
}

const STANDARD_STAGES: [PetEvolutionStage, PetEvolutionStage, PetEvolutionStage, PetEvolutionStage] = [
  { stage: 1, label: 'Trứng Tri Thức', minXp: 0, scale: 0.85, auraGlow: false, titleSuffix: 'Sơ Sinh' },
  { stage: 2, label: 'Bạn Nhỏ Tò Mò', minXp: 150, scale: 0.95, auraGlow: false, titleSuffix: 'Tập Sự' },
  { stage: 3, label: 'Học Giả Đồng Hành', minXp: 500, scale: 1.05, auraGlow: true, titleSuffix: 'Tinh Anh' },
  { stage: 4, label: 'Linh Thú Thức Tỉnh', minXp: 1200, scale: 1.15, auraGlow: true, titleSuffix: 'Huyền Thoại' },
];

type PetSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  species: PetSpecies,
  primaryColor: string,
  secondaryColor: string,
  accentColor: string,
  eyeColor: string,
  studyQuirk: string,
];

const RAW_PETS: PetSeed[] = [
  [
    'pet_cu_tri_thuc',
    'Cú Tri Thức',
    'Chú cú tinh anh thích lắng nghe bạn ôn bài và ghi nhớ công thức.',
    'common',
    0,
    'owl',
    '#6366F1',
    '#E0E7FF',
    '#F59E0B',
    '#1E1B4B',
    'Gật gù mỗi khi bạn hoàn thành câu hỏi khó.',
  ],
  [
    'pet_meo_sach',
    'Mèo Thư Viện',
    'Chú mèo nhỏ ấm áp cuộn tròn bên góc màn hình cổ vũ nhịp học đều đặn.',
    'common',
    0,
    'cat',
    '#F59E0B',
    '#FEF3C7',
    '#EC4899',
    '#1C1917',
    'Vẫy đuôi vui vẻ mỗi khi bạn nhận MetaLearn Coin.',
  ],
  [
    'pet_soc_ghi_chep',
    'Sóc Ghi Chép',
    'Nhanh nhẹn, chăm chỉ tích lũy từng kiến thức nhỏ thành kho báu lớn.',
    'common',
    180,
    'squirrel',
    '#D97706',
    '#FFEDD5',
    '#10B981',
    '#292524',
    'Thu thập hạt tri thức sau mỗi phiên Pomodoro.',
  ],
  [
    'pet_cao_bac_cuc',
    'Cáo Tuyết Bắc Cực',
    'Bộ lông trắng muốt ánh lam mang lại sự bình tĩnh khi làm bài kiểm tra.',
    'rare',
    380,
    'arctic_fox',
    '#E2E8F0',
    '#BAE6FD',
    '#0EA5E9',
    '#0C4A6E',
    'Tỏa hơi lạnh dịu nhẹ giúp giữ đầu óc tỉnh táo.',
  ],
  [
    'pet_rua_pha_le',
    'Rùa Pha Lê',
    'Biểu tượng của sự bền bỉ và kỷ luật từng bước chinh phục mục tiêu.',
    'rare',
    420,
    'crystal_turtle',
    '#14B8A6',
    '#CCFBF1',
    '#38BDF8',
    '#0F172A',
    'Chiếc mai pha lê phát sáng rực rỡ theo chuỗi ngày học.',
  ],
  [
    'pet_robot_mini',
    'Bot Trợ Giảng Mini',
    'Người bạn công nghệ vui tính phát tín hiệu cổ vũ khi bạn tăng tốc.',
    'epic',
    780,
    'mini_bot',
    '#06B6D4',
    '#0F172A',
    '#A855F7',
    '#22D3EE',
    'Nhấp nháy đèn radar mỗi lần bạn mở phòng thí nghiệm 3D.',
  ],
  [
    'pet_ky_lan_sao',
    'Kỳ Lân Ánh Sao',
    'Vệt bụi sao lấp lánh theo từng bước nhảy đầy cảm hứng sáng tạo.',
    'epic',
    880,
    'star_unicorn',
    '#C084FC',
    '#FCE7F3',
    '#FACC15',
    '#4C1D95',
    'Tạo mưa sao nhỏ khi bạn đạt điểm cao.',
  ],
  [
    'pet_phuong_hoang_lua',
    'Phượng Hoàng Lửa',
    'Tái sinh mạnh mẽ từ mỗi lỗi sai trong sổ tay ôn tập.',
    'legendary',
    1500,
    'phoenix',
    '#EF4444',
    '#F97316',
    '#FDE047',
    '#7F1D1D',
    'Bùng sáng đôi cánh rực lửa khi bạn sửa xong câu sai.',
  ],
  [
    'pet_rong_ngoc_bich',
    'Rồng Ngọc Bích',
    'Linh thú phương Đông uy nghi mang vầng sáng ngọc và vàng kim.',
    'legendary',
    1800,
    'jade_dragon',
    '#059669',
    '#6EE7B7',
    '#F59E0B',
    '#064E3B',
    'Bay lượn hân hoan mỗi khi bạn lập kỷ lục điểm mới.',
  ],
  [
    'pet_linh_thu_thien_ha',
    'Linh Thú Thiên Hà',
    'Sinh vật ánh sao thần thoại tiến hóa với vòng hành tinh xoay quanh.',
    'mythic',
    2500,
    'cosmic_spirit',
    '#7C3AED',
    '#EC4899',
    '#22D3EE',
    '#FFFFFF',
    'Hào quang đa sắc lan tỏa mỗi khi bạn đạt cột mốc mới.',
  ],
];

export const PETS_CATALOG: StudyPetItem[] = RAW_PETS.map(
  ([
    id,
    name,
    description,
    rarity,
    price,
    species,
    primaryColor,
    secondaryColor,
    accentColor,
    eyeColor,
    studyQuirk,
  ]) => ({
    id,
    name,
    description,
    category: 'pets',
    rarity,
    price,
    config: {
      species,
      primaryColor,
      secondaryColor,
      accentColor,
      eyeColor,
      studyQuirk,
      stages: STANDARD_STAGES,
    },
  }),
);

export function resolvePetEvolutionStage(xp: number, pet: StudyPetItem): PetEvolutionStage {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  let current = pet.config.stages[0];
  for (const st of pet.config.stages) {
    if (safeXp >= st.minXp) current = st;
  }
  return current;
}
