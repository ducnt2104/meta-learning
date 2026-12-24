import type { AvatarFrameItem, AvatarFrameStyle, Rarity } from './types';

type FrameSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  frameStyle: AvatarFrameStyle,
  colors: [string, string] | [string, string, string],
  speed: number,
  glow: number,
];

const RAW_AVATAR_FRAMES: FrameSeed[] = [
  // Free Starters (3)
  ['frame_vong_lam_tinh_gon', 'Vòng Lam Tinh Gọn', 'Vầng sáng xanh nhịp thở êm dịu tôn nổi ảnh đại diện.', 'common', 0, 'breathing', ['#2563EB', '#38BDF8'], 1.0, 0.35],
  ['frame_la_cat_tien', 'Hào Quang Rừng Xanh', 'Sắc xanh lục bảo dịu mắt hài hòa trên mọi giao diện.', 'common', 0, 'energy_ring', ['#059669', '#34D399'], 1.0, 0.35],
  ['frame_anh_dao_nhe', 'Vòng Hoa Anh Đào Nhẹ', 'Điểm xuyết cánh hoa hồng phấn tinh tế quanh khung tròn.', 'common', 0, 'sakura_ring', ['#F472B6', '#FBCFE8'], 0.9, 0.35],

  // Common (13 more -> 16 total)
  ['frame_nhip_tho_ho_phach', 'Nhịp Thở Hổ Phách', 'Quầng sáng vàng mật ấm áp thở chậm đầy thư thái.', 'common', 60, 'breathing', ['#D97706', '#FDE68A'], 0.95, 0.38],
  ['frame_vong_bac_co_dien', 'Vòng Bạc Cổ Điển', 'Đường viền ánh bạc sáng nhẹ mang vẻ lịch lãm.', 'common', 70, 'energy_ring', ['#94A3B8', '#E2E8F0'], 1.0, 0.38],
  ['frame_hat_quy_dao_xanh', 'Hạt Quỹ Đạo Xanh', 'Những hạt sáng nhỏ xoay đều quanh ảnh đại diện.', 'common', 80, 'orbit_particles', ['#0EA5E9', '#7DD3FC'], 1.0, 0.42],
  ['frame_luc_giac_bang', 'Khung Lục Giác Băng', 'Góc cạnh pha lê trong trẻo đậm nét hiện đại.', 'common', 90, 'crystal_hex', ['#38BDF8', '#BAE6FD'], 0.95, 0.42],
  ['frame_dai_cuc_quang_nhe', 'Dải Cực Quang Dịu', 'Vòng chuyển sắc ngọc lam mềm mại không chói mắt.', 'common', 100, 'aurora_band', ['#14B8A6', '#38BDF8', '#818CF8'], 0.95, 0.44],
  ['frame_nhip_tho_oai_huong', 'Nhịp Thở Oải Hương', 'Ánh tím nhạt nhẹ nhàng gợi cảm hứng sáng tạo.', 'common', 110, 'breathing', ['#7C3AED', '#C4B5FD'], 1.0, 0.4],
  ['frame_tia_dien_nho', 'Tia Điện Nhỏ Lam', 'Tia chớp mảnh xoay khẽ thể hiện tư duy nhanh nhạy.', 'common', 120, 'electric_arc', ['#2563EB', '#67E8F9'], 1.05, 0.45],
  ['frame_hanh_tinh_nho', 'Quỹ Đạo Hành Tinh Nhỏ', 'Hai tinh cầu nhỏ xoay thanh thoát quanh tâm ảnh.', 'common', 130, 'planets', ['#6366F1', '#38BDF8'], 0.9, 0.44],
  ['frame_tinh_van_cham', 'Vầng Tinh Vân Chàm', 'Lớp sương tinh vân xanh tím bao bọc dịu dàng.', 'common', 140, 'nebula_halo', ['#4338CA', '#818CF8'], 0.95, 0.45],
  ['frame_anh_lua_am', 'Vương Miện Lửa Nhỏ', 'Hơi ấm cam vàng nhẹ tỏa quanh đỉnh khung ảnh.', 'common', 150, 'fire_crown', ['#EA580C', '#FBBF24'], 1.0, 0.45],
  ['frame_hoang_kim_dong', 'Viền Đồng Hoàng Gia', 'Họa tiết vương giả ánh đồng cổ điển trang trọng.', 'common', 160, 'royal_gold', ['#B45309', '#FDE68A'], 0.9, 0.44],
  ['frame_ao_anh_lam', 'Ảo Ảnh Lam Nhẹ', 'Hiệu ứng hologram tinh giản mang phong cách kỹ thuật số.', 'common', 170, 'hologram_glitch', ['#06B6D4', '#3B82F6'], 1.05, 0.45],
  ['frame_canh_may_trang', 'Đôi Cánh Mây Trắng', 'Cặp cánh thanh thoát màu bạc xanh nâng nhẹ khung ảnh.', 'common', 180, 'wings', ['#CBD5E1', '#60A5FA'], 0.95, 0.44],

  // Rare (14)
  ['frame_vong_nang_luong_neon', 'Vòng Năng Lượng Neon', 'Tia sáng lục lam - tím hồng quay mượt đầy sức sống.', 'rare', 240, 'energy_ring', ['#00F5D4', '#A855F7'], 1.15, 0.6],
  ['frame_canh_thien_thanh', 'Đôi Cánh Thiên Thanh', 'Đôi cánh ánh lam phát sáng thanh tao nổi bật.', 'rare', 260, 'wings', ['#38BDF8', '#818CF8', '#E0F2FE'], 1.1, 0.62],
  ['frame_tinh_van_tim_hong', 'Hào Quang Tinh Vân', 'Mây sao tím hồng xoay chậm quanh khung đại diện.', 'rare', 280, 'nebula_halo', ['#8B5CF6', '#EC4899', '#38BDF8'], 1.1, 0.64],
  ['frame_quy_dao_sao_vang', 'Quỹ Đạo Sao Vàng', 'Chùm hạt ánh kim lướt quanh vòng tròn sáng rực.', 'rare', 300, 'orbit_particles', ['#F59E0B', '#FEF08A'], 1.15, 0.62],
  ['frame_hologram_cyber', 'Hologram Điện Quang', 'Khung chiếu nổi tương lai sắc lục lam - hồng phấn.', 'rare', 320, 'hologram_glitch', ['#00F5D4', '#FF2E93'], 1.25, 0.64],
  ['frame_hoang_gia_bac_vang', 'Khung Hoàng Gia Bạc Vàng', 'Đường chạm khắc hoàng gia sáng lấp lánh trang trọng.', 'rare', 340, 'royal_gold', ['#F59E0B', '#F8FAFC', '#B45309'], 1.05, 0.64],
  ['frame_he_mat_troi', 'Hệ Hành Tinh Xoay', 'Vệ tinh nhỏ quay theo quỹ đạo chéo đầy chất thiên văn.', 'rare', 360, 'planets', ['#38BDF8', '#F59E0B', '#A855F7'], 1.1, 0.64],
  ['frame_ho_quang_dien', 'Hồ Quang Điện Sét', 'Tia điện xanh trắng phóng quanh viền tròn đầy năng lượng.', 'rare', 380, 'electric_arc', ['#22D3EE', '#3B82F6', '#FFFFFF'], 1.25, 0.68],
  ['frame_pha_le_thach_anh', 'Lục Giác Thạch Anh', 'Khung pha lê tím hồng khúc xạ ánh sáng sắc nét.', 'rare', 400, 'crystal_hex', ['#A855F7', '#EC4899', '#E9D5FF'], 1.1, 0.64],
  ['frame_hoa_anh_dao_kyoto', 'Vòng Hoa Anh Đào Kyoto', 'Cánh hoa anh đào xoay mềm quanh khung màu hồng ngọc.', 'rare', 420, 'sakura_ring', ['#FB7185', '#F9A8D4', '#FFF1F2'], 1.1, 0.62],
  ['frame_vuong_mien_lua_do', 'Vương Miện Lửa Đỏ', 'Ngọn lửa cam đỏ bừng cháy khí thế chinh phục.', 'rare', 440, 'fire_crown', ['#DC2626', '#F97316', '#FACC15'], 1.2, 0.68],
  ['frame_cuc_quang_bac_cuc', 'Dải Cực Quang Bắc Cực', 'Dải sáng lục bảo và lam đậm uốn lượn không ngừng.', 'rare', 460, 'aurora_band', ['#10B981', '#06B6D4', '#6366F1'], 1.15, 0.66],
  ['frame_nhip_tho_ngoc_bich', 'Nhịp Thở Ngọc Bích', 'Vầng sáng sâu lắng sang trọng đậm chất đại ngàn.', 'rare', 480, 'breathing', ['#10B981', '#FDE047'], 1.1, 0.62],
  ['frame_vong_hoa_mai_tet', 'Vòng Hoa Mai Mùa Xuân', 'Cánh hoa vàng rực rỡ mang lời chúc điểm cao đầu năm.', 'rare', 500, 'sakura_ring', ['#FACC15', '#F59E0B', '#EF4444'], 1.15, 0.66],

  // Epic (10)
  ['frame_canh_phuong_hoang', 'Đôi Cánh Phượng Hoàng', 'Cánh lửa vàng đỏ uy nghi bung tỏa quanh ảnh đại diện.', 'epic', 660, 'wings', ['#EF4444', '#F97316', '#FEF08A'], 1.25, 0.78],
  ['frame_tinh_van_ngan_ha', 'Hào Quang Ngân Hà', 'Vòng tinh vân đa sắc lấp lánh như trung tâm vũ trụ.', 'epic', 720, 'nebula_halo', ['#6366F1', '#EC4899', '#00F5D4'], 1.25, 0.8],
  ['frame_ho_quang_luong_tu', 'Hồ Quang Lượng Tử', 'Tia điện tím lam phóng liên tục mạnh mẽ và sắc sảo.', 'epic', 780, 'electric_arc', ['#00F5D4', '#A855F7', '#FF2E93'], 1.35, 0.82],
  ['frame_hoang_kim_de_vuong', 'Khung Hoàng Kim Đế Vương', 'Vương miện vàng ròng nạm ánh sáng xanh lam danh giá.', 'epic', 840, 'royal_gold', ['#FACC15', '#F59E0B', '#38BDF8'], 1.2, 0.82],
  ['frame_hanh_tinh_ngan_ha', 'Quỹ Đạo Ngân Hà', 'Vòng hành tinh đôi xoay quanh quỹ đạo ánh sáng tím hồng.', 'epic', 900, 'planets', ['#A855F7', '#00F5D4', '#FACC15'], 1.25, 0.8],
  ['frame_pha_le_cau_vong', 'Lục Giác Cầu Vồng', 'Khung tinh thể đổi sắc cầu vồng sắc nét đầy đẳng cấp.', 'epic', 960, 'crystal_hex', ['#00F5D4', '#FF2E93', '#FACC15'], 1.25, 0.82],
  ['frame_hologram_ma_tran', 'Hologram Siêu Tốc', 'Viền kỹ thuật số phân tầng đậm chất thế giới tương lai.', 'epic', 1020, 'hologram_glitch', ['#22D3EE', '#A855F7', '#FACC15'], 1.4, 0.82],
  ['frame_quy_dao_kim_cuong', 'Quỹ Đạo Kim Cương', 'Các mảnh sao bạch kim quay đều tạo vầng hào quang quý phái.', 'epic', 1080, 'orbit_particles', ['#E0F2FE', '#38BDF8', '#C084FC'], 1.3, 0.82],
  ['frame_lua_thai_duong', 'Vương Miện Thái Dương', 'Ngọn lửa mặt trời sáng chói tôn vinh tinh thần dẫn đầu.', 'epic', 1140, 'fire_crown', ['#F59E0B', '#EF4444', '#FEF9C3'], 1.35, 0.84],
  ['frame_cuc_quang_tim_ngoc', 'Dải Cực Quang Tím Ngọc', 'Dải ánh sáng mềm mại chuyển sắc cực quang liên tục.', 'epic', 1200, 'aurora_band', ['#00F5D4', '#8B5CF6', '#FF2E93'], 1.3, 0.84],

  // Legendary (8)
  ['frame_canh_thien_than_hoang_kim', 'Đôi Cánh Hoàng Kim', 'Cánh ánh sáng vàng bạch kim uy nghiêm bậc huyền thoại.', 'legendary', 1380, 'wings', ['#FACC15', '#FFFFFF', '#F59E0B'], 1.4, 0.92],
  ['frame_vong_thai_duong_than', 'Vòng Năng Lượng Mặt Trời', 'Hào quang thái dương rực cháy tỏa năng lượng bất tận.', 'legendary', 1480, 'energy_ring', ['#EF4444', '#F59E0B', '#FEF08A'], 1.45, 0.92],
  ['frame_thien_ha_xoay_vinh_cuu', 'Tinh Vân Vĩnh Cửu', 'Lớp tinh vân sâu thẳm hòa ánh sáng lục lam và hồng ruby.', 'legendary', 1580, 'nebula_halo', ['#FF2E93', '#6366F1', '#00F5D4'], 1.4, 0.94],
  ['frame_loi_dinh_toan_nang', 'Vòng Lôi Đình Toàn Năng', 'Tia sét vàng lam giao thoa tạo hào quang chiến thần.', 'legendary', 1680, 'electric_arc', ['#FACC15', '#00F5D4', '#FFFFFF'], 1.5, 0.94],
  ['frame_hoang_de_thien_dinh', 'Khung Hoàng Đế Thiên Đỉnh', 'Viền vàng ròng chạm khắc đỉnh cao điểm ánh ngọc lục bảo.', 'legendary', 1780, 'royal_gold', ['#FACC15', '#FEF9C3', '#10B981'], 1.35, 0.94],
  ['frame_he_tinh_tu_vu_tru', 'Hệ Tinh Tú Vũ Trụ', 'Hành tinh phát sáng xoay đều trên quỹ đạo cầu vồng.', 'legendary', 1880, 'planets', ['#00F5D4', '#FF2E93', '#FACC15'], 1.4, 0.92],
  ['frame_kim_cuong_bach_kim', 'Khung Kim Cương Bạch Kim', 'Tinh thể đa diện hoàn mỹ lấp lánh rực rỡ mọi góc nhìn.', 'legendary', 1980, 'crystal_hex', ['#FFFFFF', '#67E8F9', '#A855F7'], 1.4, 0.94],
  ['frame_phuong_hoang_thien_ha', 'Vương Miện Phượng Hoàng', 'Vầng lửa thần thoại chuyển sắc từ vàng ròng sang hồng ngọc.', 'legendary', 2080, 'fire_crown', ['#FF2E93', '#F97316', '#FEF08A'], 1.45, 0.95],

  // Mythic (4)
  ['frame_canh_vo_cuc', 'Đôi Cánh Vô Cực', 'Đôi cánh thần thoại phát sáng toàn phổ rực rỡ vượt thời gian.', 'mythic', 2250, 'wings', ['#FF2E93', '#00F5D4', '#FACC15'], 1.55, 1.0],
  ['frame_cuc_quang_khoi_nguyen', 'Vầng Cực Quang Khởi Nguyên', 'Dải ánh sáng nguyên thủy xoay chuyển mượt mà đầy mê hoặc.', 'mythic', 2350, 'aurora_band', ['#00F5D4', '#FF2E93', '#FACC15'], 1.55, 1.0],
  ['frame_hologram_sieu_viet', 'Khung Quang Học Siêu Việt', 'Kiệt tác tương lai kết hợp lăng kính và xung ánh sáng đa chiều.', 'mythic', 2450, 'hologram_glitch', ['#00F5D4', '#FF2E93', '#FACC15'], 1.65, 1.0],
  ['frame_meta_toi_thuong', 'Hào Quang MetaLearn Tối Thượng', 'Khung đại diện tối thượng hội tụ vương quyền, sao băng và ánh sáng vô cực.', 'mythic', 2500, 'royal_gold', ['#FACC15', '#FF2E93', '#00F5D4'], 1.6, 1.0],
];

export const AVATAR_FRAMES_CATALOG: AvatarFrameItem[] = RAW_AVATAR_FRAMES.map(
  ([id, name, description, rarity, price, frameStyle, colors, speed, glow]) => ({
    id,
    name,
    description,
    category: 'avatar_frames',
    rarity,
    price,
    config: {
      frameStyle,
      colors,
      speed,
      glow,
    },
  }),
);
