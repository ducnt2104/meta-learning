import type { BadgeItem, BadgeShape, BadgeGlyph, Rarity } from './types';

type BadgeSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  shape: BadgeShape,
  glyph: BadgeGlyph,
  primary: string,
  secondary: string,
  accent: string,
  shimmer: boolean,
];

const RAW_BADGES: BadgeSeed[] = [
  // Free Starters (3)
  ['badge_khoi_hanh', 'Huy Hiệu Khởi Hành', 'Tấm khiên xanh lam đánh dấu ngày gia nhập MetaLearn AI.', 'common', 0, 'shield', 'book', '#2563EB', '#1E40AF', '#93C5FD', false],
  ['badge_mam_xanh', 'Lá Mầm Hiếu Học', 'Biểu tượng thiên nhiên tươi mới của người chăm rèn luyện.', 'common', 0, 'laurel', 'leaf', '#10B981', '#047857', '#A7F3D0', false],
  ['badge_tia_sang', 'Tia Sáng Đầu Tiên', 'Ngôi sao vàng dịu ghi nhận bài học hoàn thành đầu tiên.', 'common', 0, 'star', 'spark', '#F59E0B', '#B45309', '#FEF08A', false],

  // Common (13 more -> 16 total)
  ['badge_la_ban_so', 'La Bàn Định Hướng', 'Giúp giữ vững mục tiêu học tập trên mọi chặng đường.', 'common', 60, 'orb', 'compass', '#0EA5E9', '#0369A1', '#BAE6FD', false],
  ['badge_ngon_lua_nho', 'Ngọn Lửa Bền Bỉ', 'Duy trì nhịp học đều đặn suốt cả tuần lễ.', 'common', 70, 'shield', 'flame', '#EA580C', '#9A3412', '#FDBA74', false],
  ['badge_long_vu_bac', 'Lông Vũ Ghi Chép', 'Dành cho người yêu thích hệ thống hóa kiến thức ngăn nắp.', 'common', 80, 'ribbon', 'feather', '#6366F1', '#3730A3', '#C7D2FE', false],
  ['badge_mat_trang_dem', 'Vầng Trăng Yên Tĩnh', 'Đồng hành cùng những phiên ôn tập sâu vào buổi tối.', 'common', 90, 'orb', 'moon', '#4F46E5', '#1E1B4B', '#E0E7FF', false],
  ['badge_banh_rang_logic', 'Bánh Răng Logic', 'Tư duy mạch lạc vận hành chính xác từng bước một.', 'common', 100, 'hex', 'gear', '#475569', '#1E293B', '#CBD5E1', false],
  ['badge_binh_thi_nghiem', 'Bình Thí Nghiệm Xanh', 'Niềm say mê khám phá khoa học tự nhiên.', 'common', 110, 'hex', 'flask', '#14B8A6', '#0F766E', '#99F6E4', false],
  ['badge_con_song_tri_thuc', 'Con Sóng Tri Thức', 'Mềm mại nhưng bền bỉ vươn ra biển lớn.', 'common', 120, 'medal', 'wave', '#0284C7', '#075985', '#7DD3FC', false],
  ['badge_not_nhac_tap_trung', 'Nốt Nhạc Tập Trung', 'Giai điệu hài hòa giữ tâm trí luôn thư thái.', 'common', 130, 'orb', 'music', '#EC4899', '#9D174D', '#FBCFE8', false],
  ['badge_hoa_sen_tinh_lang', 'Hoa Sen Tĩnh Lặng', 'Vẻ đẹp thanh tao tỏa sáng từ sự điềm tĩnh.', 'common', 140, 'laurel', 'lotus', '#F43F5E', '#9F1239', '#FECDD3', false],
  ['badge_mo_neo_vung_chai', 'Mỏ Neo Vững Chãi', 'Giữ tinh thần ổn định trước mọi đề thi khó.', 'common', 150, 'crest', 'anchor', '#1D4ED8', '#1E3A8A', '#93C5FD', false],
  ['badge_cu_meo_thong_thai', 'Cú Mèo Thông Thái', 'Biểu tượng cổ điển của sự quan sát và sáng suốt.', 'common', 160, 'shield', 'owl', '#78350F', '#451A03', '#FDE68A', false],
  ['badge_tia_chop_nhanh', 'Tia Chớp Phản Xạ', 'Tốc độ xử lý câu hỏi trắc nghiệm chuẩn xác.', 'common', 170, 'hex', 'bolt', '#EAB308', '#854D0E', '#FEF9C3', false],
  ['badge_vong_nguyet_que_dong', 'Nguyệt Quế Đồng', 'Thành quả xứng đáng sau những giờ luyện đề chăm chỉ.', 'common', 180, 'laurel', 'trophy', '#B45309', '#78350F', '#FDE68A', false],

  // Rare (14)
  ['badge_pha_le_nguyen_tu', 'Pha Lê Nguyên Tử', 'Tinh thể khoa học phát ánh sáng xanh lấp lánh.', 'rare', 220, 'crystal', 'atom', '#06B6D4', '#0E7490', '#A5F3FC', true],
  ['badge_khien_ngoc_luc_bao', 'Khiên Ngọc Lục Bảo', 'Huy hiệu rừng xanh bảo vệ chuỗi học tập liên tiếp.', 'rare', 240, 'shield', 'leaf', '#059669', '#064E3B', '#6EE7B7', true],
  ['badge_ngoi_sao_hanh_tinh', 'Ngôi Sao Hành Tinh', 'Quỹ đạo sao sáng dành cho người thích khám phá vũ trụ.', 'rare', 260, 'star', 'planet', '#7C3AED', '#4C1D95', '#DDD6FE', true],
  ['badge_huy_chuong_thai_duong', 'Huy Chương Thái Dương', 'Tỏa sáng ấm áp truyền động lực mỗi sáng.', 'rare', 280, 'medal', 'sun', '#F59E0B', '#B45309', '#FEF08A', true],
  ['badge_kiem_tri_thuc', 'Thanh Kiếm Tư Duy', 'Đường nét sắc bén chinh phục câu hỏi vận dụng cao.', 'rare', 300, 'crest', 'sword', '#3B82F6', '#1D4ED8', '#DBEAFE', true],
  ['badge_lang_kinh_sang_tao', 'Lăng Kính Sáng Tạo', 'Khúc xạ tri thức thành nhiều góc nhìn độc đáo.', 'rare', 320, 'crystal', 'prism', '#A855F7', '#6B21A8', '#F3E8FF', true],
  ['badge_con_mat_tinh_tuong', 'Con Mắt Tinh Tường', 'Nhận diện lỗi sai chỉ trong tích tắc.', 'rare', 340, 'hex', 'eye', '#0EA5E9', '#0C4A6E', '#7DD3FC', true],
  ['badge_kim_cuong_lam', 'Kim Cương Lam Ngọc', 'Sắc xanh sâu thẳm biểu trưng cho sự kiên định.', 'rare', 360, 'crystal', 'diamond', '#2563EB', '#1E3A8A', '#93C5FD', true],
  ['badge_vuong_mien_bac', 'Vương Miện Bạc', 'Vinh danh thành tích nổi bật trong nhóm học tập.', 'rare', 380, 'crown', 'star' as unknown as BadgeGlyph, '#94A3B8', '#334155', '#F8FAFC', true],
  ['badge_dai_bang_lua', 'Cánh Lửa Tiên Phong', 'Tinh thần bứt phá mạnh mẽ không ngại thử thách.', 'rare', 400, 'crest', 'phoenix', '#DC2626', '#7F1D1D', '#FDE047', true],
  ['badge_dai_bang_nguyet_que', 'Dải Ruy Băng Danh Dự', 'Ghi nhận điểm cao xuất sắc nhiều bài kiểm tra.', 'rare', 420, 'ribbon', 'trophy', '#D97706', '#78350F', '#FEF3C7', true],
  ['badge_vong_vo_cuc', 'Vòng Tròn Vô Cực', 'Sự học không có điểm dừng, càng đi càng mở rộng.', 'rare', 440, 'orb', 'infinity', '#14B8A6', '#115E59', '#99F6E4', true],
  ['badge_sam_set_neon', 'Sấm Sét Điện Quang', 'Năng lượng dồi dào cho chuỗi combo trả lời đúng.', 'rare', 460, 'hex', 'bolt', '#8B5CF6', '#4C1D95', '#FDE047', true],
  ['badge_sen_ngoc_hoang', 'Sen Ngọc Hoàng Hôn', 'Sắc hồng tím dịu dàng mang năng lượng chữa lành.', 'rare', 480, 'laurel', 'lotus', '#DB2777', '#831843', '#FDE68A', true],

  // Epic (10)
  ['badge_vuong_mien_vang', 'Vương Miện Hoàng Kim', 'Biểu trưng danh giá cho những người dẫn đầu bảng xếp hạng.', 'epic', 620, 'crown', 'diamond', '#F59E0B', '#92400E', '#FEF9C3', true],
  ['badge_rong_ngoc_bich', 'Long Ấn Ngọc Bích', 'Huy hiệu rồng phương Đông đầy uy lực và khí chất.', 'epic', 680, 'crest', 'dragon', '#10B981', '#064E3B', '#FDE047', true],
  ['badge_phuong_hoang_kim', 'Phượng Hoàng Kim Quang', 'Đôi cánh lửa bùng sáng tôn vinh ý chí vượt khó.', 'epic', 740, 'crest', 'phoenix', '#EA580C', '#7C2D12', '#FEF08A', true],
  ['badge_tinh_cau_ngan_ha', 'Tinh Cầu Ngân Hà', 'Ánh sáng tím xanh xoay quanh quả cầu vũ trụ.', 'epic', 800, 'orb', 'planet', '#6366F1', '#1E1B4B', '#38BDF8', true],
  ['badge_khien_anh_trang', 'Khiên Nguyệt Thực', 'Sự kết hợp huyền bí giữa vàng ròng và bóng đêm sâu.', 'epic', 860, 'shield', 'moon', '#D97706', '#0F172A', '#FEF08A', true],
  ['badge_pha_le_cuc_quang', 'Pha Lê Cực Quang', 'Ánh ngọc bích biến ảo như dải sáng bầu trời đêm.', 'epic', 920, 'crystal', 'prism', '#06B6D4', '#312E81', '#6EE7B7', true],
  ['badge_sao_bang_hong_ngoc', 'Sao Băng Hồng Ngọc', 'Sắc đỏ ruby quyền lực với hiệu ứng ánh kim lấp lánh.', 'epic', 980, 'star', 'flame', '#E11D48', '#881337', '#FDE047', true],
  ['badge_nguyet_que_bach_kim', 'Nguyệt Quế Bạch Kim', 'Vòng lá danh dự thuần khiết của học giả toàn diện.', 'epic', 1040, 'laurel', 'owl', '#38BDF8', '#1E293B', '#F8FAFC', true],
  ['badge_an_chuong_luong_tu', 'Ấn Chương Lượng Tử', 'Biểu tượng nguyên tử chuyển động trong khung lục giác.', 'epic', 1100, 'hex', 'atom', '#22D3EE', '#4C1D95', '#F472B6', true],
  ['badge_huy_hieu_thien_nhien', 'Ấn Ký Đại Ngàn', 'Hơi thở rừng xanh Cát Tiên hòa quyện ánh vàng nắng.', 'epic', 1160, 'medal', 'leaf', '#047857', '#022C22', '#FBBF24', true],

  // Legendary (8)
  ['badge_de_vuong_tri_thuc', 'Đế Vương Tri Thức', 'Vương miện huyền thoại nạm ánh sáng lam vàng rực rỡ.', 'legendary', 1300, 'crown', 'trophy', '#F59E0B', '#78350F', '#38BDF8', true],
  ['badge_thanh_long_hoang_kim', 'Thanh Long Hoàng Kim', 'Long ấn huyền thoại khẳng định bản lĩnh phi thường.', 'legendary', 1400, 'crest', 'dragon', '#EAB308', '#7F1D1D', '#FEF08A', true],
  ['badge_trai_tim_thien_ha', 'Trái Tim Thiên Hà', 'Quả cầu ánh sáng hội tụ sức mạnh tinh tú.', 'legendary', 1500, 'orb', 'spark', '#A855F7', '#1E1B4B', '#22D3EE', true],
  ['badge_kim_cuong_thien_dinh', 'Kim Cương Thiên Đỉnh', 'Đa diện hoàn mỹ phát quang mạnh mẽ mọi góc nhìn.', 'legendary', 1600, 'crystal', 'diamond', '#38BDF8', '#3730A3', '#FFFFFF', true],
  ['badge_khien_thai_duong', 'Khiên Thái Dương Thần', 'Tấm khiên ánh dương bất khuất trước mọi thử thách.', 'legendary', 1700, 'shield', 'sun', '#F97316', '#7C2D12', '#FEF9C3', true],
  ['badge_mat_than_tri_tue', 'Mắt Thần Trí Tuệ', 'Thấu suốt quy luật, nhìn rõ bản chất mọi vấn đề.', 'legendary', 1800, 'hex', 'eye', '#EC4899', '#3B0764', '#67E8F9', true],
  ['badge_canh_phuong_thien_ha', 'Cánh Phượng Thiên Hà', 'Phượng hoàng ánh sao bay cao trên dải ngân hà.', 'legendary', 1900, 'star', 'phoenix', '#F43F5E', '#4C1D95', '#FDE047', true],
  ['badge_vong_thoi_gian', 'Vòng Xoáy Thời Gian', 'Biểu tượng vô cực trường tồn cùng tri thức nhân loại.', 'legendary', 2000, 'medal', 'infinity', '#06B6D4', '#0F172A', '#FACC15', true],

  // Mythic (4)
  ['badge_vuong_quyen_vo_cuc', 'Vương Quyền Vô Cực', 'Vương miện thần thoại hội tụ ánh cầu vồng đa chiều.', 'mythic', 2200, 'crown', 'infinity', '#EC4899', '#4C1D95', '#FEF08A', true],
  ['badge_pha_le_khoi_nguyen', 'Pha Lê Khởi Nguyên', 'Khối tinh thể nguyên thủy rực rỡ mọi dải quang phổ.', 'mythic', 2300, 'crystal', 'prism', '#00F5D4', '#6D28D9', '#FF2E93', true],
  ['badge_long_phuong_hoa_hop', 'Long Phượng Hòa Hợp', 'Huy hiệu đỉnh cao kết tinh khí phách và trí tuệ.', 'mythic', 2400, 'crest', 'dragon', '#F59E0B', '#9F1239', '#67E8F9', true],
  ['badge_an_ky_meta_toi_thuong', 'Ấn Ký MetaLearn Tối Thượng', 'Biểu trưng danh giá bậc nhất dành riêng cho bậc huyền thoại.', 'mythic', 2500, 'star', 'spark', '#F43F5E', '#312E81', '#00F5D4', true],
];

// Fix badge_vuong_mien_bac glyph cleanly without cast
const SANITIZED_BADGES: BadgeSeed[] = RAW_BADGES.map((row) =>
  row[0] === 'badge_vuong_mien_bac'
    ? [row[0], row[1], row[2], row[3], row[4], row[5], 'spark', row[7], row[8], row[9], row[10]]
    : row,
);

export const BADGES_CATALOG: BadgeItem[] = SANITIZED_BADGES.map(
  ([id, name, description, rarity, price, shape, glyph, primary, secondary, accent, shimmer]) => ({
    id,
    name,
    description,
    category: 'badges',
    rarity,
    price,
    config: {
      shape,
      glyph,
      primary,
      secondary,
      accent,
      shimmer,
    },
  }),
);
