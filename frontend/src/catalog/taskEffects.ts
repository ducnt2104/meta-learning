import type { TaskEffectItem, TaskEffectPattern, Rarity } from './types';

type TaskSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  pattern: TaskEffectPattern,
  colors: string[],
  count: number,
  screenShake: boolean,
  durationMs: number,
];

const RAW_TASK_EFFECTS: TaskSeed[] = [
  // Free Starters (3)
  ['task_phao_giay_vui', 'Pháo Giấy Chiến Thắng', 'Cơn mưa giấy màu rực rỡ ăn mừng mỗi lần hoàn thành bài.', 'common', 0, 'confetti_cannon', ['#3B82F6', '#10B981', '#F59E0B', '#EC4899'], 52, false, 1400],
  ['task_sao_bung_no', 'Bùng Nổ Ánh Sao', 'Chùm sao nhỏ tỏa tròn nhẹ nhàng ghi nhận tiến bộ của bạn.', 'common', 0, 'starburst', ['#FACC15', '#38BDF8', '#A855F7'], 38, false, 1200],
  ['task_song_xung_xanh', 'Sóng Lan Tỏa Xanh', 'Vòng sóng ánh sáng thanh lịch mở rộng từ tâm hoàn thành.', 'common', 0, 'shockwave', ['#0EA5E9', '#38BDF8', '#818CF8'], 28, false, 1100],

  // Common (13 more -> 16 total)
  ['task_dai_ruy_bang_xuan', 'Dải Ruy Băng Lễ Hội', 'Dải màu tung bay uyển chuyển như lễ trao thưởng học sinh giỏi.', 'common', 70, 'ribbons', ['#F43F5E', '#F59E0B', '#10B981'], 40, false, 1400],
  ['task_phao_hoa_nho', 'Pháo Hoa Đêm Hè', 'Tia sáng bung nở nhẹ nhàng chúc mừng cột mốc mới.', 'common', 80, 'fireworks', ['#F59E0B', '#38BDF8', '#FB7185'], 44, false, 1350],
  ['task_mua_xu_dong', 'Cơn Mưa Xu Thưởng', 'Những đồng xu vàng lấp lánh rơi xuống đầy hào hứng.', 'common', 90, 'coin_rain', ['#F59E0B', '#FDE047', '#D97706'], 36, false, 1500],
  ['task_buom_xanh_bay', 'Đàn Bướm Ngọc Bay', 'Những cánh bướm ánh sáng chập chờn bay lên đầy thơ mộng.', 'common', 100, 'butterflies', ['#34D399', '#38BDF8', '#A7F3D0'], 24, false, 1600],
  ['task_tia_set_xanh', 'Tia Sét Phản Xạ', 'Vệt chớp xanh sắc nét khen thưởng tốc độ xử lý nhanh.', 'common', 110, 'lightning', ['#38BDF8', '#E0F2FE', '#2563EB'], 26, false, 950],
  ['task_vong_ma_phap_lam', 'Vòng Tròn Tri Thức', 'Vòng hình học phát sáng xoay nhẹ quanh điểm hoàn thành.', 'common', 120, 'magic_circle', ['#6366F1', '#38BDF8', '#C7D2FE'], 32, false, 1400],
  ['task_phao_giay_pastel', 'Pháo Giấy Pastel', 'Sắc màu ngọt dịu tươi mới không gây chói mắt.', 'common', 130, 'confetti_cannon', ['#93C5FD', '#F9A8D4', '#86EFAC', '#FDE68A'], 48, false, 1400],
  ['task_xoay_la_xanh', 'Lốc Xoáy Lá Xanh', 'Làn gió cuốn hạt sáng xanh rừng tràn đầy sức sống.', 'common', 140, 'vortex', ['#10B981', '#059669', '#A7F3D0'], 40, false, 1350],
  ['task_vet_chem_lam', 'Vệt Sáng Khai Mở', 'Đường cắt ánh sáng mượt mà như vượt qua một chướng ngại.', 'common', 150, 'energy_slash', ['#0EA5E9', '#67E8F9', '#1D4ED8'], 30, false, 1000],
  ['task_long_vu_vang', 'Lông Vũ Ban Mai', 'Lông vũ ánh nắng tung nhẹ mang cảm giác tự do.', 'common', 160, 'phoenix_feathers', ['#F59E0B', '#FDE68A', '#FB923C'], 28, false, 1550],
  ['task_sao_bang_nho', 'Mưa Sao Băng Nhẹ', 'Loạt sao nhỏ xẹt qua kèm bụi sáng lấp lánh.', 'common', 170, 'meteor_shower', ['#60A5FA', '#A78BFA', '#F8FAFC'], 30, false, 1350],
  ['task_vo_pha_le_xanh', 'Vỡ Pha Lê Lam', 'Mảnh tinh thể trong suốt bung tỏa gọn gàng và sắc nét.', 'common', 180, 'prism_shatter', ['#38BDF8', '#7DD3FC', '#E0F2FE'], 36, false, 1250],
  ['task_song_xung_ngoc', 'Sóng Xung Ngọc Bích', 'Hai vòng sóng lục lam mở rộng nhịp nhàng đầy thư thái.', 'common', 190, 'shockwave', ['#10B981', '#2DD4BF', '#A7F3D0'], 32, false, 1200],

  // Rare (14)
  ['task_phao_hoa_da_sac', 'Pháo Hoa Đa Sắc', 'Hai tầng pháo hoa nở rộ lung linh như đêm lễ hội.', 'rare', 240, 'fireworks', ['#F43F5E', '#FACC15', '#38BDF8', '#A855F7'], 64, false, 1550],
  ['task_set_dien_tim', 'Sấm Sét Điện Quang', 'Tia sét tím xanh giáng xuống bừng sáng đầy uy lực.', 'rare', 260, 'lightning', ['#A855F7', '#22D3EE', '#F8FAFC'], 38, true, 1100],
  ['task_buom_anh_dao', 'Bướm Hoa Anh Đào', 'Cánh bướm hồng phấn bay tỏa cùng bụi phấn lấp lánh.', 'rare', 280, 'butterflies', ['#F472B6', '#FBCFE8', '#FB7185', '#FDE68A'], 34, false, 1700],
  ['task_mua_xu_hoang_kim', 'Mưa Xu Hoàng Kim', 'Trận mưa xu MetaLearn lấp lánh bật nảy cực kỳ mãn nhãn.', 'rare', 300, 'coin_rain', ['#FACC15', '#F59E0B', '#FEF08A'], 52, false, 1650],
  ['task_chem_nang_luong_neon', 'Nhát Chém Neon', 'Tia năng lượng đôi cắt chéo bùng tóe tia điện sắc sảo.', 'rare', 320, 'energy_slash', ['#00F5D4', '#FF2E93', '#FFFFFF'], 44, true, 1150],
  ['task_vong_ma_phap_vang', 'Pháp Trận Hoàng Kim', 'Vòng hoa văn cổ điển phát sáng vàng rực xoay tròn.', 'rare', 340, 'magic_circle', ['#F59E0B', '#FEF08A', '#EA580C'], 46, false, 1550],
  ['task_phao_giay_vang_bac', 'Pháo Giấy Vàng Bạc', 'Lá kim tuyến vàng bạc tung bay sang trọng chuẩn lễ tốt nghiệp.', 'rare', 360, 'confetti_cannon', ['#FACC15', '#E2E8F0', '#F59E0B', '#FFFFFF'], 68, false, 1600],
  ['task_long_phuong_do', 'Lông Phượng Hoàng Lửa', 'Cơn mưa lông vũ lửa đỏ cam bay bổng rực rỡ.', 'rare', 380, 'phoenix_feathers', ['#EF4444', '#F97316', '#FDE047'], 40, false, 1700],
  ['task_xoay_ngan_ha', 'Vòng Xoáy Ngân Hà', 'Các tinh tú cuộn xoáy tạo cơn lốc ánh sáng tím lam.', 'rare', 400, 'vortex', ['#6366F1', '#A855F7', '#38BDF8'], 54, false, 1500],
  ['task_ruy_bang_cau_vong', 'Ruy Băng Cầu Vồng', 'Dải lụa bảy sắc uốn lượn rộn ràng chúc mừng thành công.', 'rare', 420, 'ribbons', ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#A855F7'], 56, false, 1600],
  ['task_mua_sao_bang_ngoc', 'Mưa Sao Băng Ngọc Bích', 'Bầu trời rợp vệt sao băng xanh ngọc và vàng nhạt.', 'rare', 440, 'meteor_shower', ['#10B981', '#22D3EE', '#FDE047'], 42, false, 1550],
  ['task_vo_lang_kinh_tim', 'Vỡ Lăng Kính Thạch Anh', 'Mảnh pha lê tím hồng khúc xạ ánh sáng sắc nét.', 'rare', 460, 'prism_shatter', ['#A855F7', '#EC4899', '#67E8F9'], 50, false, 1450],
  ['task_sao_sieu_tan_tinh', 'Siêu Tân Tinh Lam', 'Vụ nổ ánh sao xanh sáng bừng kèm vòng hào quang mỏng.', 'rare', 480, 'starburst', ['#22D3EE', '#3B82F6', '#F8FAFC'], 58, true, 1350],
  ['task_song_xung_hong_ngoc', 'Sóng Xung Hồng Ngọc', 'Sóng xung kích hồng tím lan mạnh cùng hạt bụi lấp lánh.', 'rare', 500, 'shockwave', ['#EC4899', '#F43F5E', '#FDE047'], 46, true, 1300],

  // Epic (10)
  ['task_dai_phao_hoa_tet', 'Đại Pháo Hoa Giao Thừa', 'Liên hoàn pháo hoa đỏ vàng nở rộ ngập tràn màn hình.', 'epic', 660, 'fireworks', ['#EF4444', '#FACC15', '#F97316', '#FEF08A'], 86, true, 1800],
  ['task_loi_dinh_chien_than', 'Lôi Đình Chiến Thần', 'Chuỗi sét vàng xanh đánh xuống kèm xung lực phấn khích.', 'epic', 720, 'lightning', ['#FACC15', '#38BDF8', '#FFFFFF'], 54, true, 1300],
  ['task_vu_dieu_buom_cuc_quang', 'Vũ Điệu Bướm Cực Quang', 'Đàn bướm phát sáng chuyển sắc cực quang bay phủ không gian.', 'epic', 780, 'butterflies', ['#00F5D4', '#38BDF8', '#C084FC', '#F472B6'], 46, false, 1900],
  ['task_kho_bau_xu_vang', 'Bùng Nổ Kho Báu Xu', 'Đài phun xu vàng và kim cương lấp lánh mừng thắng lớn.', 'epic', 840, 'coin_rain', ['#FACC15', '#F59E0B', '#38BDF8', '#FFFFFF'], 72, true, 1800],
  ['task_nhat_chem_luong_tu', 'Nhát Chém Lượng Tử', 'Đường kiếm ánh sáng đa lớp chẻ không gian cực kỳ mãn nhãn.', 'epic', 900, 'energy_slash', ['#00F5D4', '#8B5CF6', '#EC4899', '#FFFFFF'], 60, true, 1350],
  ['task_phap_tran_thien_van', 'Pháp Trận Thiên Văn', 'Vòng tròn hoàng đạo tinh xảo xoay sáng cùng chùm tinh tú.', 'epic', 960, 'magic_circle', ['#38BDF8', '#A855F7', '#FACC15'], 64, false, 1750],
  ['task_phuong_hoang_tai_sinh', 'Phượng Hoàng Tái Sinh', 'Bão lông vũ lửa hoàng kim bung nở rực rỡ đầy khí phách.', 'epic', 1020, 'phoenix_feathers', ['#DC2626', '#F97316', '#FACC15', '#FEF9C3'], 58, true, 1850],
  ['task_con_loc_cuc_quang', 'Cơn Lốc Cực Quang', 'Dòng xoáy năng lượng xanh tím hút sáng rồi bung tỏa.', 'epic', 1080, 'vortex', ['#00F5D4', '#6366F1', '#EC4899'], 72, true, 1650],
  ['task_mua_thien_thach_tim', 'Mưa Thiên Thạch Tím', 'Loạt sao băng chói lòa để lại đuôi lửa rực rỡ.', 'epic', 1140, 'meteor_shower', ['#C084FC', '#EC4899', '#38BDF8', '#FFFFFF'], 56, true, 1700],
  ['task_vo_kim_cuong_da_sac', 'Vỡ Kim Cương Đa Sắc', 'Khối tinh thể vỡ bung thành hàng chục mảnh cầu vồng lấp lánh.', 'epic', 1200, 'prism_shatter', ['#00F5D4', '#F472B6', '#FACC15', '#FFFFFF'], 68, true, 1600],

  // Legendary (8)
  ['task_le_hoi_anh_sang', 'Đại Lễ Hội Ánh Sáng', 'Màn pháo hoa huyền thoại đa tầng với sắc màu ngân hà.', 'legendary', 1380, 'fireworks', ['#FF2E93', '#00F5D4', '#FACC15', '#8B5CF6', '#FFFFFF'], 110, true, 2000],
  ['task_sieu_tan_tinh_hoang_kim', 'Siêu Tân Tinh Hoàng Kim', 'Vụ nổ mặt trời vàng rực tỏa hào quang chiến thắng đỉnh cao.', 'legendary', 1480, 'starburst', ['#F59E0B', '#FEF08A', '#EF4444', '#FFFFFF'], 92, true, 1700],
  ['task_thien_loi_cuong_bao', 'Thiên Lôi Cuồng Bạo', 'Bão sấm sét đa nhánh kết hợp vòng xung kích điện quang.', 'legendary', 1580, 'lightning', ['#00F5D4', '#FACC15', '#FF2E93', '#FFFFFF'], 70, true, 1500],
  ['task_long_khai_thien_ha', 'Nhát Chém Long Vương', 'Vệt sáng vàng đỏ cuồn cuộn khí thế chinh phục mọi kỳ thi.', 'legendary', 1680, 'energy_slash', ['#FACC15', '#EF4444', '#F97316', '#FEF9C3'], 78, true, 1550],
  ['task_phap_tran_de_vuong', 'Pháp Trận Đế Vương', 'Vòng ấn ký hoàng kim kết hợp tia sao lấp lánh uy nghiêm.', 'legendary', 1780, 'magic_circle', ['#FACC15', '#F59E0B', '#38BDF8', '#FFFFFF'], 80, true, 1900],
  ['task_mua_sao_bang_thien_ha', 'Thác Sao Băng Thiên Hà', 'Hàng chục vệt sao băng đổ xuống rực sáng cả khung trời.', 'legendary', 1880, 'meteor_shower', ['#38BDF8', '#00F5D4', '#F472B6', '#FDE047'], 74, true, 1850],
  ['task_xoay_lo_den_anh_sao', 'Vòng Xoáy Vũ Trụ', 'Lốc xoáy tinh vân đa sắc bùng nổ thành chùm sao sáng.', 'legendary', 1980, 'vortex', ['#7C3AED', '#EC4899', '#00F5D4', '#FDE047'], 88, true, 1800],
  ['task_hoan_ca_kim_tuyen', 'Hoan Ca Kim Tuyến Đỉnh Cao', 'Đại tiệc pháo giấy vàng hồng lam đậm chất vinh quang.', 'legendary', 2080, 'confetti_cannon', ['#FACC15', '#FF2E93', '#00F5D4', '#FFFFFF', '#A855F7'], 105, true, 1950],

  // Mythic (4)
  ['task_khai_nguyen_vu_tru', 'Vụ Nổ Khởi Nguyên', 'Siêu tân tinh thần thoại bùng tỏa toàn phổ ánh sáng vô cực.', 'mythic', 2250, 'starburst', ['#FF2E93', '#00F5D4', '#FACC15', '#8B5CF6', '#FFFFFF'], 128, true, 2100],
  ['task_phuong_hoang_thien_ha', 'Phượng Hoàng Thiên Hà', 'Đôi cánh lửa thần thoại trải mưa lông vũ cầu vồng huyền ảo.', 'mythic', 2350, 'phoenix_feathers', ['#FF2E93', '#FACC15', '#00F5D4', '#F97316', '#FFFFFF'], 90, true, 2200],
  ['task_lang_kinh_vo_cuc', 'Vỡ Lăng Kính Vô Cực', 'Khối tinh thể thần thoại phân tách ngàn tia sáng cầu vồng.', 'mythic', 2450, 'prism_shatter', ['#00F5D4', '#FF2E93', '#FACC15', '#38BDF8', '#FFFFFF'], 100, true, 2000],
  ['task_khai_hoan_meta_toi_thuong', 'Khải Hoàn MetaLearn Tối Thượng', 'Màn đại pháo hoa đỉnh cao tôn vinh những bậc thầy tri thức.', 'mythic', 2500, 'fireworks', ['#FF2E93', '#00F5D4', '#FACC15', '#6366F1', '#FFFFFF'], 140, true, 2300],
];

export const TASK_EFFECTS_CATALOG: TaskEffectItem[] = RAW_TASK_EFFECTS.map(
  ([id, name, description, rarity, price, pattern, colors, count, screenShake, durationMs]) => ({
    id,
    name,
    description,
    category: 'task_effects',
    rarity,
    price,
    config: {
      pattern,
      colors,
      count,
      screenShake,
      durationMs,
    },
  }),
);
