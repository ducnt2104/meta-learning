import type { UiEffectItem, UiEffectType, Rarity } from './types';

type UiSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  effectType: UiEffectType,
  primary: string,
  secondary: string,
  glowAlpha: number,
  borderWidth: number,
  speed: number,
];

const RAW_UI_EFFECTS: UiSeed[] = [
  // Free Starters (3)
  ['ui_tinh_gon_mac_dinh', 'Tinh Gọn Thanh Lịch', 'Viền dịu mắt hòa nhịp nhẹ nhàng khi di chuột qua thẻ.', 'common', 0, 'pulse-aura', '#4F46E5', '#0EA5E9', 0.16, 1, 1.0],
  ['ui_kinh_suong_mai', 'Kính Sương Mai', 'Hiệu ứng phản xạ kính trong trẻo giúp giao diện thoáng nhẹ.', 'common', 0, 'glass-refract', '#38BDF8', '#E0F2FE', 0.18, 1, 1.0],
  ['ui_vien_muc_co_dien', 'Viền Mực Học Thuật', 'Đường nét trang giấy tinh tế nhấn mạnh chiều sâu nội dung.', 'common', 0, 'ink-frame', '#334155', '#64748B', 0.14, 1.5, 0.9],

  // Common (13 more -> 16 total)
  ['ui_anh_xanh_bien', 'Ánh Xanh Đại Dương', 'Hào quang xanh biển êm dịu trên viền thẻ và nút chính.', 'common', 70, 'neon-edge', '#0284C7', '#38BDF8', 0.22, 1.5, 1.0],
  ['ui_anh_la_cat_tien', 'Sắc Lá Cát Tiên', 'Ánh xanh rừng sâu tạo cảm giác thư giãn khi học lâu.', 'common', 80, 'pulse-aura', '#059669', '#34D399', 0.2, 1.5, 0.95],
  ['ui_ho_phach_am', 'Hổ Phách Ấm Áp', 'Sắc vàng mật nhẹ nhàng nâng niu đôi mắt buổi tối.', 'common', 90, 'glass-refract', '#D97706', '#FDE68A', 0.2, 1.5, 0.9],
  ['ui_song_tu_nhe', 'Sóng Từ Thanh Nhẹ', 'Hiệu ứng nghiêng nhẹ mượt mà khi tương tác với thẻ.', 'common', 100, 'magnetic-wave', '#6366F1', '#818CF8', 0.2, 1.5, 1.0],
  ['ui_anh_bac_toi_gian', 'Ánh Bạc Tối Giản', 'Vệt ánh kim lướt khẽ qua bề mặt mỗi khi rê chuột.', 'common', 110, 'glitter-sheen', '#94A3B8', '#F8FAFC', 0.22, 1.5, 1.0],
  ['ui_hoa_dao_diu', 'Sắc Đào Dịu Nhẹ', 'Ánh hồng xuân mỏng nhẹ điểm xuyết các khung nội dung.', 'common', 120, 'aurora-card', '#F472B6', '#FBCFE8', 0.22, 1.5, 0.95],
  ['ui_muc_tram_lang', 'Mực Trầm Lắng', 'Khung viền bút máy tinh giản giàu chất học thuật.', 'common', 130, 'ink-frame', '#1E3A8A', '#60A5FA', 0.18, 1.5, 0.9],
  ['ui_nghieng_nhe_3d', 'Thẻ Nổi Khối Nhẹ', 'Cảm giác nổi khối 3D tinh tế khi di chuyển con trỏ.', 'common', 140, 'tilt-3d', '#0EA5E9', '#6366F1', 0.22, 1.5, 1.0],
  ['ui_cham_xanh_ngoc', 'Chàm Xanh Ngọc', 'Viền sắc ngọc bích tỏa nhịp đều đặn thanh thoát.', 'common', 150, 'pulse-aura', '#0D9488', '#2DD4BF', 0.24, 1.5, 1.0],
  ['ui_bong_rgb_mem', 'Bóng Sắc Mềm Mại', 'Đổ bóng đa sắc nhẹ nhàng tạo chiều sâu hiện đại.', 'common', 160, 'rgb-shadow', '#6366F1', '#EC4899', 0.24, 1.5, 1.0],
  ['ui_kinh_thach_anh', 'Kính Thạch Anh Tím', 'Ánh thạch anh tím trong suốt trên từng thẻ bài học.', 'common', 170, 'glass-refract', '#8B5CF6', '#DDD6FE', 0.24, 1.5, 1.0],
  ['ui_vien_xoay_cham', 'Viền Xoay Sắc Lam', 'Dải màu xoay chậm đều quanh đường viền nổi bật.', 'common', 180, 'conic-border', '#2563EB', '#22D3EE', 0.26, 1.5, 0.9],
  ['ui_tia_quet_tinh_te', 'Tia Quét Tinh Tế', 'Đường quét ánh sáng mỏng lướt nhẹ tạo cảm giác hiện đại.', 'common', 190, 'cyber-scan', '#0EA5E9', '#38BDF8', 0.24, 1.5, 0.95],

  // Rare (14)
  ['ui_vien_neon_lam', 'Viền Neon Lam Điện', 'Đường viền điện quang sáng rõ trên nền giao diện.', 'rare', 240, 'neon-edge', '#06B6D4', '#3B82F6', 0.34, 1.5, 1.1],
  ['ui_cuc_quang_the', 'Thẻ Cực Quang Mờ', 'Dải sáng Bắc Âu uốn lượn nhẹ dọc bề mặt thẻ.', 'rare', 260, 'aurora-card', '#10B981', '#06B6D4', 0.32, 1.5, 1.05],
  ['ui_khung_hud_so', 'Khung Điều Khiển Số', 'Góc cạnh chuẩn xác mang phong cách bảng điều khiển tương lai.', 'rare', 280, 'scifi-hud', '#22D3EE', '#0284C7', 0.34, 1.5, 1.1],
  ['ui_anh_kim_tuyet', 'Ánh Kim Tuyến Bạc', 'Lớp ánh sáng lấp lánh chạy chéo khi tương tác nút bấm.', 'rare', 300, 'glitter-sheen', '#38BDF8', '#E0F2FE', 0.34, 1.5, 1.15],
  ['ui_bong_rgb_song', 'Bóng Đổ Quang Phổ', 'Ánh sáng hai cực chuyển nhịp mượt mà quanh thẻ nổi.', 'rare', 320, 'rgb-shadow', '#3B82F6', '#A855F7', 0.36, 1.5, 1.1],
  ['ui_la_bac_lang_kinh', 'Lá Bạc Lăng Kính', 'Hiệu ứng ánh xà cừ đổi màu nhẹ theo góc nhìn.', 'rare', 340, 'prism-foil', '#38BDF8', '#F472B6', 0.34, 1.5, 1.1],
  ['ui_song_tu_luc_bao', 'Sóng Từ Lục Bảo', 'Lực nâng êm ái cùng sắc xanh ngọc sống động.', 'rare', 360, 'magnetic-wave', '#10B981', '#059669', 0.34, 1.5, 1.15],
  ['ui_vien_xoay_tim_hong', 'Viền Xoay Tím Hồng', 'Dòng ánh sáng chuyển sắc xoay liên tục quanh khối nội dung.', 'rare', 380, 'conic-border', '#A855F7', '#EC4899', 0.38, 2, 1.15],
  ['ui_kinh_bang_cuc', 'Kính Băng Bắc Cực', 'Ánh sáng khúc xạ lạnh sắc nét như mặt băng tinh khiết.', 'rare', 400, 'glass-refract', '#67E8F9', '#0284C7', 0.36, 1.5, 1.1],
  ['ui_quet_radar_xanh', 'Tia Quét Radar Xanh', 'Chùm sáng quét nhịp đều đậm chất phòng nghiên cứu.', 'rare', 420, 'cyber-scan', '#10B981', '#22D3EE', 0.36, 1.5, 1.2],
  ['ui_thuy_mac_hoang_kim', 'Thủy Mặc Hoàng Kim', 'Đường viền thư pháp điểm nhấn sắc vàng sang trọng.', 'rare', 440, 'ink-frame', '#B45309', '#F59E0B', 0.34, 2, 1.05],
  ['ui_the_3d_thach_anh', 'Khối 3D Thạch Anh', 'Nghiêng sâu linh hoạt kết hợp ánh tím tinh xảo.', 'rare', 460, 'tilt-3d', '#8B5CF6', '#EC4899', 0.36, 1.5, 1.15],
  ['ui_nhip_tim_ruby', 'Nhịp Tim Hồng Ngọc', 'Ánh sáng hồng ngọc thở đều đầy sức sống.', 'rare', 480, 'pulse-aura', '#E11D48', '#FB7185', 0.38, 1.5, 1.1],
  ['ui_neon_hoa_anh_dao', 'Neon Hoa Anh Đào', 'Hào quang hồng phấn hiện đại giàu cảm xúc.', 'rare', 500, 'neon-edge', '#F472B6', '#FB7185', 0.38, 1.5, 1.15],

  // Epic (10)
  ['ui_conic_cyberpunk', 'Viền Xoay Cyberpunk', 'Dòng năng lượng lục lam - hồng neon xoay rực rỡ.', 'epic', 650, 'conic-border', '#00F5D4', '#FF2E93', 0.48, 2, 1.3],
  ['ui_hud_phi_thuyen', 'Giao Diện Phi Thuyền', 'Khung viền sắc sảo với đường chỉ góc kiểu trạm không gian.', 'epic', 700, 'scifi-hud', '#38BDF8', '#818CF8', 0.48, 2, 1.25],
  ['ui_la_vang_hoang_gia', 'Lá Vàng Hoàng Gia', 'Ánh kim tuyến vàng ròng lướt mượt trên từng nút bấm.', 'epic', 760, 'glitter-sheen', '#F59E0B', '#FEF08A', 0.48, 2, 1.25],
  ['ui_lang_kinh_cau_vong', 'Lăng Kính Cầu Vồng', 'Ánh sáng phân tách đa sắc tinh tế chuẩn sưu tầm.', 'epic', 820, 'prism-foil', '#06B6D4', '#F59E0B', 0.48, 2, 1.3],
  ['ui_cuc_quang_tinh_van', 'Cực Quang Tinh Vân', 'Tấm nền thẻ ánh tím ngân hà hòa xanh thiên thanh.', 'epic', 880, 'aurora-card', '#6366F1', '#EC4899', 0.48, 2, 1.25],
  ['ui_bong_rgb_sieu_thuc', 'Bóng Đổ Siêu Thực', 'Quầng sáng kép chuyển sắc sống động xung quanh thẻ.', 'epic', 940, 'rgb-shadow', '#00F5D4', '#A855F7', 0.5, 2, 1.3],
  ['ui_quet_luong_tu', 'Tia Quét Lượng Tử', 'Sóng ánh sáng điện tử lướt nhanh đầy uy lực.', 'epic', 1000, 'cyber-scan', '#A855F7', '#22D3EE', 0.5, 2, 1.35],
  ['ui_kinh_pha_le_ngoc', 'Kính Pha Lê Ngọc Bích', 'Hiệu ứng phản quang trong suốt với sắc lục lam sang trọng.', 'epic', 1060, 'glass-refract', '#10B981', '#38BDF8', 0.48, 2, 1.2],
  ['ui_song_tu_thai_duong', 'Sóng Từ Thái Dương', 'Chuyển động đàn hồi kết hợp vầng sáng vàng cam rực rỡ.', 'epic', 1120, 'magnetic-wave', '#F97316', '#FACC15', 0.5, 2, 1.3],
  ['ui_noi_khoi_kim_cuong', 'Nổi Khối Kim Cương', 'Chiều sâu 3D sắc nét cùng viền ánh sáng bạch kim.', 'epic', 1180, 'tilt-3d', '#38BDF8', '#F8FAFC', 0.5, 2, 1.25],

  // Legendary (8)
  ['ui_conic_thai_duong', 'Vòng Năng Lượng Mặt Trời', 'Viền xoay ánh lửa vàng đỏ đầy khí thế dẫn đầu.', 'legendary', 1350, 'conic-border', '#F59E0B', '#EF4444', 0.62, 2.5, 1.45],
  ['ui_prism_bach_kim', 'Phản Quang Bạch Kim', 'Bề mặt thẻ ánh cầu vồng thanh thoát chuẩn đẳng cấp.', 'legendary', 1450, 'prism-foil', '#E0F2FE', '#C084FC', 0.6, 2, 1.4],
  ['ui_hud_trung_tam_chi_huy', 'Trung Tâm Chỉ Huy Vũ Trụ', 'Viền góc kỹ thuật cao kết hợp ánh xanh điện sắc bén.', 'legendary', 1550, 'scifi-hud', '#00F5D4', '#3B82F6', 0.62, 2, 1.4],
  ['ui_neon_song_tinh_tu', 'Neon Sóng Tinh Tú', 'Hào quang kép tím hồng - lam ngọc tỏa sáng nổi bật.', 'legendary', 1650, 'neon-edge', '#EC4899', '#22D3EE', 0.64, 2, 1.4],
  ['ui_aurora_hoang_hon', 'Cực Quang Hoàng Hôn', 'Sắc cam tím hòa quyện chuyển động mềm mại trên mọi thẻ.', 'legendary', 1750, 'aurora-card', '#F43F5E', '#F59E0B', 0.62, 2, 1.35],
  ['ui_anh_kim_long_hoang', 'Ánh Kim Long Hoàng', 'Tia sáng vàng ròng cao quý lướt trên khung giao diện.', 'legendary', 1850, 'glitter-sheen', '#FACC15', '#FB923C', 0.64, 2.5, 1.45],
  ['ui_rgb_ngan_ha', 'Quầng Sáng Ngân Hà', 'Đổ bóng đa tầng huyền ảo mang chiều sâu vô tận.', 'legendary', 1950, 'rgb-shadow', '#EC4899', '#06B6D4', 0.64, 2, 1.45],
  ['ui_nhip_tho_phuong_hoang', 'Nhịp Thở Phượng Hoàng', 'Hào quang lửa tái sinh lan tỏa nhiệt huyết học tập.', 'legendary', 2050, 'pulse-aura', '#EA580C', '#FDE047', 0.64, 2, 1.4],

  // Mythic (4)
  ['ui_conic_vo_cuc', 'Viền Xoay Vô Cực', 'Dải năng lượng thần thoại đa sắc chuyển động không ngừng.', 'mythic', 2250, 'conic-border', '#FF2E93', '#00F5D4', 0.74, 2.5, 1.6],
  ['ui_prism_thien_ha', 'Lăng Kính Thiên Hà', 'Hiệu ứng phản xạ toàn phổ biến mỗi thẻ thành tác phẩm nghệ thuật.', 'mythic', 2350, 'prism-foil', '#00F5D4', '#FF2E93', 0.74, 2.5, 1.55],
  ['ui_cyber_sieu_viet', 'Quét Ánh Sáng Siêu Việt', 'Lớp quét quang học và đường viền năng lượng tối thượng.', 'mythic', 2450, 'cyber-scan', '#00F5D4', '#FACC15', 0.75, 2.5, 1.65],
  ['ui_aurora_toi_thuong', 'Hào Quang MetaLearn Tối Thượng', 'Cực quang thần thoại hòa nhịp cùng mọi tương tác trên toàn ứng dụng.', 'mythic', 2500, 'aurora-card', '#EC4899', '#00F5D4', 0.76, 2.5, 1.6],
];

export const UI_EFFECTS_CATALOG: UiEffectItem[] = RAW_UI_EFFECTS.map(
  ([id, name, description, rarity, price, effectType, primary, secondary, glowAlpha, borderWidth, speed]) => ({
    id,
    name,
    description,
    category: 'ui_effects',
    rarity,
    price,
    config: {
      effectType,
      primary,
      secondary,
      glowAlpha,
      borderWidth,
      speed,
    },
  }),
);
