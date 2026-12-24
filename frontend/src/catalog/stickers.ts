import type { Rarity } from './types';

export interface StickerEntry {
  code: string;
  label: string;
  glyph: string;
  bg: string;
  accent: string;
}

export interface StickerPackConfig {
  themeColor: string;
  stickers: StickerEntry[];
}

export interface StickerPackItem {
  id: string;
  name: string;
  description: string;
  category: 'stickers';
  rarity: Rarity;
  price: number;
  config: StickerPackConfig;
}

export const STICKERS_CATALOG: StickerPackItem[] = [
  {
    id: 'sticker_hoc_tap_co_ban',
    name: 'Nhãn Học Tập Cơ Bản',
    description: 'Bộ nhãn dán quen thuộc cho giờ ôn bài, hỏi đáp và chúc mừng bạn học.',
    category: 'stickers',
    rarity: 'common',
    price: 0,
    config: {
      themeColor: '#3B82F6',
      stickers: [
        { code: 'ok_study', label: 'Hiểu rồi!', glyph: '👍', bg: '#DBEAFE', accent: '#1D4ED8' },
        { code: 'take_note', label: 'Ghi chú ngay', glyph: '📝', bg: '#FEF3C7', accent: '#B45309' },
        { code: 'idea_bulb', label: 'Ý tưởng hay', glyph: '💡', bg: '#FEF9C3', accent: '#A16207' },
        { code: 'focus_on', label: 'Đang tập trung', glyph: '🎯', bg: '#DCFCE7', accent: '#15803D' },
        { code: 'ask_help', label: 'Giải đáp giúp', glyph: '🙋', bg: '#E0E7FF', accent: '#4338CA' },
        { code: 'great_job', label: 'Xuất sắc!', glyph: '🌟', bg: '#FCE7F3', accent: '#BE185D' },
      ],
    },
  },
  {
    id: 'sticker_cam_xuc_vui',
    name: 'Biểu Cảm Khích Lệ',
    description: 'Lan tỏa năng lượng tích cực trong nhóm học và lớp học trực tuyến.',
    category: 'stickers',
    rarity: 'common',
    price: 0,
    config: {
      themeColor: '#10B981',
      stickers: [
        { code: 'cheer_up', label: 'Cố lên nhé!', glyph: '💪', bg: '#D1FAE5', accent: '#047857' },
        { code: 'clap', label: 'Vỗ tay!', glyph: '👏', bg: '#FEF3C7', accent: '#D97706' },
        { code: 'smile', label: 'Vui quá', glyph: '😊', bg: '#E0F2FE', accent: '#0369A1' },
        { code: 'coffee', label: 'Nghỉ giải lao', glyph: '☕', bg: '#FFEDD5', accent: '#C2410C' },
        { code: 'heart_thanks', label: 'Cảm ơn nhiều', glyph: '💚', bg: '#DCFCE7', accent: '#15803D' },
        { code: 'done_check', label: 'Xong bài rồi', glyph: '✅', bg: '#CCFBF1', accent: '#0F766E' },
      ],
    },
  },
  {
    id: 'sticker_toan_ly_hoa',
    name: 'Khoa Học Tự Nhiên',
    description: 'Nhãn dán công thức, nguyên tử và thí nghiệm cho tín đồ Toán – Lý – Hóa.',
    category: 'stickers',
    rarity: 'common',
    price: 150,
    config: {
      themeColor: '#0EA5E9',
      stickers: [
        { code: 'pi_magic', label: 'Chuẩn không chỉnh', glyph: '📐', bg: '#E0F2FE', accent: '#0284C7' },
        { code: 'atom_spin', label: 'Tư duy nguyên tử', glyph: '⚛️', bg: '#EDE9FE', accent: '#6D28D9' },
        { code: 'chem_boom', label: 'Phản ứng mạnh', glyph: '🧪', bg: '#DCFCE7', accent: '#15803D' },
        { code: 'dna_code', label: 'Giải mã gen', glyph: '🧬', bg: '#FCE7F3', accent: '#DB2777' },
        { code: 'graph_up', label: 'Đồ thị đi lên', glyph: '📈', bg: '#FEF3C7', accent: '#D97706' },
        { code: 'magnet', label: 'Hút điểm cao', glyph: '🧲', bg: '#FEE2E2', accent: '#DC2626' },
      ],
    },
  },
  {
    id: 'sticker_meo_on_thi',
    name: 'Mèo Chăm Ôn Thi',
    description: 'Bộ nhãn chú mèo thư viện dễ thương đồng hành qua mọi mùa kiểm tra.',
    category: 'stickers',
    rarity: 'rare',
    price: 300,
    config: {
      themeColor: '#F59E0B',
      stickers: [
        { code: 'cat_read', label: 'Mèo đọc sách', glyph: '🐱', bg: '#FEF3C7', accent: '#B45309' },
        { code: 'cat_spark', label: 'Bật chế độ học', glyph: '😺', bg: '#FFEDD5', accent: '#C2410C' },
        { code: 'cat_sleepy', label: 'Sạc năng lượng', glyph: '😴', bg: '#E0E7FF', accent: '#4338CA' },
        { code: 'cat_trophy', label: 'Quá đỉnh!', glyph: '🏆', bg: '#FEF9C3', accent: '#A16207' },
        { code: 'cat_paw', label: 'Đập tay nào', glyph: '🐾', bg: '#FCE7F3', accent: '#BE185D' },
        { code: 'cat_star', label: 'Tỏa sáng', glyph: '✨', bg: '#F3E8FF', accent: '#7E22CE' },
      ],
    },
  },
  {
    id: 'sticker_cu_dem_tri_thuc',
    name: 'Cú Đêm Tri Thức',
    description: 'Dành riêng cho những phiên tự học yên tĩnh và bền bỉ mỗi tối.',
    category: 'stickers',
    rarity: 'rare',
    price: 340,
    config: {
      themeColor: '#6366F1',
      stickers: [
        { code: 'owl_wise', label: 'Suy ngẫm sâu', glyph: '🦉', bg: '#E0E7FF', accent: '#3730A3' },
        { code: 'night_lamp', label: 'Đèn học sáng', glyph: '🕯️', bg: '#FEF3C7', accent: '#B45309' },
        { code: 'moon_focus', label: 'Tĩnh lặng ôn bài', glyph: '🌙', bg: '#EDE9FE', accent: '#5B21B6' },
        { code: 'book_stack', label: 'Luyện đề xong', glyph: '📚', bg: '#DBEAFE', accent: '#1D4ED8' },
        { code: 'brain_on', label: 'Tỉnh táo 100%', glyph: '🧠', bg: '#FCE7F3', accent: '#BE185D' },
        { code: 'streak_fire', label: 'Giữ vững chuỗi', glyph: '🔥', bg: '#FFEDD5', accent: '#EA580C' },
      ],
    },
  },
  {
    id: 'sticker_cyber_bot',
    name: 'Trợ Lý Cyber Bot',
    description: 'Nhãn dán công nghệ neon năng động cho cộng đồng yêu lập trình & AI.',
    category: 'stickers',
    rarity: 'epic',
    price: 640,
    config: {
      themeColor: '#06B6D4',
      stickers: [
        { code: 'bot_hi', label: 'Sẵn sàng kết nối', glyph: '🤖', bg: '#CFFAFE', accent: '#0E7490' },
        { code: 'bot_fast', label: 'Xử lý tức thì', glyph: '⚡', bg: '#FEF9C3', accent: '#CA8A04' },
        { code: 'bot_code', label: 'AC không bug', glyph: '💻', bg: '#E0E7FF', accent: '#4338CA' },
        { code: 'bot_shield', label: 'Chính xác tuyệt đối', glyph: '🛡️', bg: '#D1FAE5', accent: '#047857' },
        { code: 'bot_rocket', label: 'Tăng tốc!', glyph: '🚀', bg: '#FCE7F3', accent: '#DB2777' },
        { code: 'bot_chip', label: 'Nâng cấp tư duy', glyph: '🧬', bg: '#EDE9FE', accent: '#7C3AED' },
      ],
    },
  },
  {
    id: 'sticker_le_hoi_viet',
    name: 'Sắc Màu Lễ Hội',
    description: 'Hoa mai, đèn lồng, pháo hoa mang không khí rộn ràng vào phòng chat.',
    category: 'stickers',
    rarity: 'epic',
    price: 720,
    config: {
      themeColor: '#E11D48',
      stickers: [
        { code: 'fest_lantern', label: 'Đèn lồng rực rỡ', glyph: '🏮', bg: '#FEE2E2', accent: '#B91C1C' },
        { code: 'fest_blossom', label: 'Xuân may mắn', glyph: '🌸', bg: '#FCE7F3', accent: '#BE185D' },
        { code: 'fest_firework', label: 'Chúc mừng!', glyph: '🎆', bg: '#FEF3C7', accent: '#B45309' },
        { code: 'fest_gift', label: 'Quà tri thức', glyph: '🎁', bg: '#DCFCE7', accent: '#15803D' },
        { code: 'fest_mooncake', label: 'Đêm trăng tròn', glyph: '🥮', bg: '#FFEDD5', accent: '#C2410C' },
        { code: 'fest_confetti', label: 'Ăn mừng thôi!', glyph: '🎉', bg: '#EDE9FE', accent: '#6D28D9' },
      ],
    },
  },
  {
    id: 'sticker_chien_binh_diem_10',
    name: 'Chiến Binh Điểm Cao',
    description: 'Tôn vinh tinh thần chinh phục bài thi và vượt qua mọi thử thách khó.',
    category: 'stickers',
    rarity: 'legendary',
    price: 1300,
    config: {
      themeColor: '#D97706',
      stickers: [
        { code: 'top_crown', label: 'Dẫn đầu bảng', glyph: '👑', bg: '#FEF3C7', accent: '#B45309' },
        { code: 'top_medal', label: 'Huy chương vàng', glyph: '🥇', bg: '#FEF9C3', accent: '#A16207' },
        { code: 'top_sword', label: 'Chinh phục đề khó', glyph: '⚔️', bg: '#FEE2E2', accent: '#B91C1C' },
        { code: 'top_gem', label: 'Tư duy kim cương', glyph: '💎', bg: '#E0F2FE', accent: '#0369A1' },
        { code: 'top_flame', label: 'Bùng cháy!', glyph: '🔥', bg: '#FFEDD5', accent: '#C2410C' },
        { code: 'top_target', label: 'Trúng đích 100%', glyph: '🎯', bg: '#DCFCE7', accent: '#15803D' },
      ],
    },
  },
  {
    id: 'sticker_rong_vang_hoc_gia',
    name: 'Rồng Vàng Học Giả',
    description: 'Biểu tượng uy nghi đầy khí chất của những học viên xuất sắc.',
    category: 'stickers',
    rarity: 'legendary',
    price: 1550,
    config: {
      themeColor: '#EA580C',
      stickers: [
        { code: 'dragon_roar', label: 'Khí thế rồng vàng', glyph: '🐉', bg: '#FEF3C7', accent: '#B45309' },
        { code: 'dragon_scroll', label: 'Bí kíp ôn thi', glyph: '📜', bg: '#FFEDD5', accent: '#9A3412' },
        { code: 'dragon_sun', label: 'Rực sáng', glyph: '☀️', bg: '#FEF9C3', accent: '#CA8A04' },
        { code: 'dragon_aura', label: 'Hào quang học giả', glyph: '⚜️', bg: '#EDE9FE', accent: '#6D28D9' },
        { code: 'dragon_bolt', label: 'Thần tốc', glyph: '⚡', bg: '#E0F2FE', accent: '#0284C7' },
        { code: 'dragon_win', label: 'Đại thắng!', glyph: '🏆', bg: '#FEE2E2', accent: '#B91C1C' },
      ],
    },
  },
  {
    id: 'sticker_vu_tru_sieu_viet',
    name: 'Vũ Trụ Siêu Việt',
    description: 'Bộ nhãn thần thoại ánh sao dành cho nhà sưu tầm đỉnh cao.',
    category: 'stickers',
    rarity: 'mythic',
    price: 2300,
    config: {
      themeColor: '#EC4899',
      stickers: [
        { code: 'myth_galaxy', label: 'Tầm nhìn vũ trụ', glyph: '🌌', bg: '#EDE9FE', accent: '#5B21B6' },
        { code: 'myth_comet', label: 'Sao băng bứt phá', glyph: '🌠', bg: '#FCE7F3', accent: '#BE185D' },
        { code: 'myth_infinity', label: 'Tri thức vô hạn', glyph: '♾️', bg: '#CFFAFE', accent: '#0E7490' },
        { code: 'myth_planet', label: 'Khám phá mới', glyph: '🪐', bg: '#FEF3C7', accent: '#B45309' },
        { code: 'myth_prism', label: 'Siêu việt', glyph: '💠', bg: '#E0E7FF', accent: '#3730A3' },
        { code: 'myth_phoenix', label: 'Huyền thoại!', glyph: '🦅', bg: '#FFEDD5', accent: '#C2410C' },
      ],
    },
  },
];
