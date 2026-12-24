import type { ClickEffectItem, ClickEffectBurst, Rarity } from './types';

type ClickSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  burst: ClickEffectBurst,
  colors: string[],
  count: number,
  radius: number,
  lifeMs: number,
];

const RAW_CLICK_EFFECTS: ClickSeed[] = [
  // Free Starters (3)
  ['click_vong_song_xanh', 'Sóng Chạm Thanh Lịch', 'Vòng sóng tròn xanh lam mở rộng nhẹ nhàng tại điểm chạm.', 'common', 0, 'energy_ring', ['#2563EB', '#38BDF8'], 10, 42, 420],
  ['click_radar_nhe', 'Tín Hiệu Radar Nhẹ', 'Hai vòng radar mảnh báo hiệu thao tác chuẩn xác.', 'common', 0, 'radar', ['#0EA5E9', '#7DD3FC'], 8, 46, 460],
  ['click_canh_hoa_dao', 'Cánh Hoa Nở Khẽ', 'Vài cánh hoa hồng nhỏ bung tỏa êm ái khi nhấn.', 'common', 0, 'petals', ['#F472B6', '#FBCFE8'], 10, 44, 520],

  // Common (13 more -> 16 total)
  ['click_giay_mau_vui', 'Pháo Giấy Tí Hon', 'Mảnh giấy sắc màu nhỏ bật ra tạo cảm giác sinh động.', 'common', 60, 'confetti', ['#3B82F6', '#10B981', '#F59E0B'], 12, 48, 520],
  ['click_song_am_bac_ha', 'Sóng Âm Bạc Hà', 'Gợn sóng âm xanh ngọc lan đều quanh cú nhấn.', 'common', 70, 'soundwave', ['#14B8A6', '#5EEAD4'], 10, 48, 460],
  ['click_giot_muc_xanh', 'Giọt Mực Học Đường', 'Vết bắn mực lam mềm mại đầy chất sáng tạo.', 'common', 80, 'ink_splash', ['#1D4ED8', '#60A5FA'], 12, 42, 480],
  ['click_trai_tim_hong', 'Nhịp Tim Dịu Dàng', 'Những trái tim nhỏ hồng nhạt bay khẽ lên trên.', 'common', 90, 'hearts', ['#FB7185', '#FDA4AF'], 8, 46, 580],
  ['click_pha_le_nho', 'Tia Pha Lê Mảnh', 'Mảnh tinh thể xanh băng lóe nhẹ rồi tan gọn.', 'common', 100, 'crystal', ['#38BDF8', '#E0F2FE'], 10, 46, 480],
  ['click_sen_no_nhe', 'Búp Sen Khai Nở', 'Cánh sen tinh khiết mở tròn quanh ngón tay chạm.', 'common', 110, 'lotus', ['#F43F5E', '#FECDD3'], 10, 48, 540],
  ['click_luc_giac_so', 'Xung Lục Giác Số', 'Khung lục giác mảnh giãn nở đậm chất hiện đại.', 'common', 120, 'shock_hex', ['#6366F1', '#A5B4FC'], 8, 48, 460],
  ['click_tia_lua_nho', 'Tia Lửa Ấm Áp', 'Chùm tia lửa vàng cam nhỏ bật nhanh sắc gọn.', 'common', 130, 'fire_sparks', ['#F97316', '#FDE047'], 12, 46, 440],
  ['click_tia_set_ngan', 'Tia Chớp Tức Thì', 'Đường chớp ngắn sáng gọn mỗi lần chọn đáp án.', 'common', 140, 'lightning', ['#38BDF8', '#E0F2FE'], 8, 48, 380],
  ['click_nhieu_so_nhe', 'Nhiễu Số Tinh Tế', 'Hiệu ứng glitch ngắn gọn mang phong cách công nghệ.', 'common', 150, 'glitch', ['#06B6D4', '#A855F7'], 10, 44, 380],
  ['click_nova_xanh_ngoc', 'Điểm Sáng Ngọc Bích', 'Hạt sáng tâm nổ nhỏ tỏa ánh xanh rừng dịu mắt.', 'common', 160, 'nova', ['#10B981', '#A7F3D0'], 12, 46, 460],
  ['click_vong_ho_phach', 'Vòng Hổ Phách Ấm', 'Sóng ánh sáng vàng mật tròn trịa thân thiện.', 'common', 170, 'energy_ring', ['#D97706', '#FDE68A'], 10, 46, 460],
  ['click_radar_cat_tien', 'Radar Rừng Xanh', 'Nhịp quét lục bảo sắc nét tạo sự tập trung.', 'common', 180, 'radar', ['#059669', '#34D399'], 10, 50, 500],

  // Rare (14)
  ['click_pha_le_thach_anh', 'Nổ Pha Lê Thạch Anh', 'Mảnh tinh thể tím xanh bắn tỏa sắc cạnh và lấp lánh.', 'rare', 230, 'crystal', ['#A855F7', '#38BDF8', '#F3E8FF'], 16, 58, 560],
  ['click_set_neon_lam', 'Sét Neon Điện Quang', 'Ba nhánh tia sét lam sáng phóng nhanh từ điểm nhấn.', 'rare', 250, 'lightning', ['#22D3EE', '#3B82F6', '#FFFFFF'], 14, 62, 440],
  ['click_hoa_anh_dao_ro', 'Bung Cánh Anh Đào', 'Chùm cánh đào hồng trắng xoay đều đầy lãng mạn.', 'rare', 270, 'petals', ['#FB7185', '#F9A8D4', '#FFF1F2'], 16, 62, 660],
  ['click_sen_ngoc_hoang_hon', 'Hoa Sen Hoàng Hôn', 'Đóa sen ánh hồng vàng nở rộ thanh thoát và quý phái.', 'rare', 290, 'lotus', ['#EC4899', '#F59E0B', '#FDE68A'], 14, 60, 620],
  ['click_luc_giac_cyber', 'Lục Giác Điện Tử', 'Hai tầng khung lục giác phát quang lục lam chuẩn công nghệ.', 'rare', 310, 'shock_hex', ['#00F5D4', '#0284C7'], 12, 60, 520],
  ['click_trai_tim_ruby', 'Bùng Nổ Trái Tim Ruby', 'Trái tim đỏ hồng phát sáng bay lên rộn ràng.', 'rare', 330, 'hearts', ['#E11D48', '#FB7185', '#FDE047'], 14, 60, 680],
  ['click_tia_lua_phuong_hoang', 'Tia Lửa Phượng Hoàng', 'Bụi lửa đỏ cam tỏa tròn bừng sáng đầy nhiệt huyết.', 'rare', 350, 'fire_sparks', ['#EF4444', '#F97316', '#FACC15'], 18, 62, 540],
  ['click_song_am_synth', 'Sóng Âm Synthwave', 'Chuỗi vòng âm thanh tím hồng rung nhịp đầy cuốn hút.', 'rare', 370, 'soundwave', ['#EC4899', '#8B5CF6', '#22D3EE'], 14, 64, 560],
  ['click_glitch_neon', 'Xung Glitch Neon', 'Vệt phân tách sắc lam hồng chớp cực nhanh đầy cá tính.', 'rare', 390, 'glitch', ['#00F5D4', '#FF2E93', '#FFFFFF'], 16, 58, 440],
  ['click_nova_thai_duong', 'Chớp Thái Dương', 'Tâm sáng vàng cam phóng tia sắc nét khắp xung quanh.', 'rare', 410, 'nova', ['#F59E0B', '#FEF08A', '#EA580C'], 18, 62, 540],
  ['click_giay_mau_hoang_kim', 'Kim Tuyến Vàng Bạc', 'Lá kim tuyến sang trọng bung nhẹ mỗi cú chạm.', 'rare', 430, 'confetti', ['#FACC15', '#E2E8F0', '#F59E0B'], 18, 64, 620],
  ['click_muc_thuy_mac', 'Loang Mực Thủy Mặc', 'Vết mực nghệ thuật điểm bụi vàng cổ điển độc đáo.', 'rare', 450, 'ink_splash', ['#1E293B', '#D97706', '#94A3B8'], 16, 58, 580],
  ['click_radar_tinh_van', 'Radar Tinh Vân', 'Tín hiệu vòng tròn tím xanh quét mịn chuẩn thiên văn.', 'rare', 470, 'radar', ['#8B5CF6', '#38BDF8', '#EC4899'], 14, 64, 580],
  ['click_vong_cuc_quang', 'Vòng Năng Lượng Cực Quang', 'Sóng ánh sáng xanh tím mở rộng mượt mà rực rỡ.', 'rare', 490, 'energy_ring', ['#10B981', '#06B6D4', '#8B5CF6'], 16, 62, 560],

  // Epic (10)
  ['click_nova_ngan_ha', 'Siêu Tân Tinh Tí Hon', 'Cú nổ ánh sao ngân hà rực rỡ thu gọn trong đầu ngón tay.', 'epic', 660, 'nova', ['#00F5D4', '#8B5CF6', '#EC4899', '#FFFFFF'], 24, 76, 640],
  ['click_set_loi_dinh', 'Lôi Đình Tức Thời', 'Chuỗi tia sét vàng xanh phóng mạnh kèm chớp sáng sắc sảo.', 'epic', 720, 'lightning', ['#FACC15', '#38BDF8', '#FFFFFF'], 20, 76, 520],
  ['click_sen_pha_le_ngoc', 'Sen Pha Lê Ngọc Bích', 'Đóa sen tinh thể lục lam xoay nở tỏa hào quang thanh khiết.', 'epic', 780, 'lotus', ['#00F5D4', '#38BDF8', '#E0F2FE'], 20, 74, 720],
  ['click_pha_le_cau_vong', 'Vỡ Pha Lê Cầu Vồng', 'Mảnh pha lê đa sắc bung tỏa tạo ánh phản quang rực rỡ.', 'epic', 840, 'crystal', ['#00F5D4', '#FF2E93', '#FACC15', '#FFFFFF'], 22, 76, 660],
  ['click_hex_luong_tu', 'Xung Lục Giác Lượng Tử', 'Lưới năng lượng lục giác kép xoay mở chuẩn tương lai.', 'epic', 900, 'shock_hex', ['#00F5D4', '#A855F7', '#EC4899'], 18, 76, 600],
  ['click_canh_mai_vang', 'Bung Hoa Mai Tết', 'Chùm cánh mai vàng rực bung nở đầy sắc xuân may mắn.', 'epic', 960, 'petals', ['#FACC15', '#F59E0B', '#EF4444'], 22, 76, 740],
  ['click_glitch_luong_tu', 'Đứt Gãy Lượng Tử', 'Tín hiệu kỹ thuật số sắc lẹm biến hình chớp nhoáng.', 'epic', 1020, 'glitch', ['#00F5D4', '#FF2E93', '#FACC15'], 22, 74, 520],
  ['click_lua_long_vuong', 'Tia Lửa Long Vương', 'Chùm hoa lửa vàng đỏ bắn mạnh đầy khí thế chiến thắng.', 'epic', 1080, 'fire_sparks', ['#DC2626', '#F59E0B', '#FEF08A'], 24, 78, 620],
  ['click_song_am_cuc_quang', 'Sóng Âm Cực Quang', 'Gợn sóng âm thanh đa sắc lan tỏa êm ái và sâu rộng.', 'epic', 1140, 'soundwave', ['#00F5D4', '#38BDF8', '#C084FC'], 20, 78, 640],
  ['click_muc_tinh_tu', 'Giọt Mực Tinh Tú', 'Loang mực vũ trụ tím sâu kèm chùm sao sáng lấp lánh.', 'epic', 1200, 'ink_splash', ['#312E81', '#EC4899', '#38BDF8', '#FEF08A'], 22, 76, 660],

  // Legendary (8)
  ['click_nova_hoang_kim', 'Vụ Nổ Hoàng Kim', 'Ánh mặt trời hoàng kim bùng sáng quý phái mỗi cú nhấn.', 'legendary', 1380, 'nova', ['#FACC15', '#F59E0B', '#EF4444', '#FFFFFF'], 30, 88, 720],
  ['click_set_thien_ha', 'Thiên Lôi Ngân Hà', 'Mạng sét tím hồng - lam ngọc tỏa rực rỡ cực kỳ uy lực.', 'legendary', 1480, 'lightning', ['#00F5D4', '#EC4899', '#FACC15', '#FFFFFF'], 26, 88, 580],
  ['click_kim_cuong_thien_dinh', 'Bung Kim Cương Thiên Đỉnh', 'Tinh thể bạch kim đa diện phản xạ lấp lánh mọi góc cạnh.', 'legendary', 1580, 'crystal', ['#FFFFFF', '#67E8F9', '#C084FC', '#FACC15'], 28, 88, 740],
  ['click_sen_hoang_gia', 'Liên Hoa Hoàng Gia', 'Đóa sen vàng ròng phát quang tinh xảo như ấn ký đế vương.', 'legendary', 1680, 'lotus', ['#FACC15', '#F59E0B', '#FB7185', '#FEF9C3'], 26, 86, 780],
  ['click_vong_thai_duong', 'Vòng Năng Lượng Thái Dương', 'Sóng năng lượng ba lớp bùng tỏa mạnh mẽ và uy nghiêm.', 'legendary', 1780, 'energy_ring', ['#F59E0B', '#EF4444', '#FEF08A'], 26, 90, 700],
  ['click_radar_vu_tru', 'Quét Radar Vũ Trụ', 'Sóng định vị không gian sắc sảo cùng hạt tinh tú xoay đều.', 'legendary', 1880, 'radar', ['#00F5D4', '#38BDF8', '#A855F7'], 24, 90, 720],
  ['click_trai_tim_thien_than', 'Trái Tim Ánh Sao', 'Cơn mưa trái tim phát quang đa sắc bay bổng kỳ diệu.', 'legendary', 1980, 'hearts', ['#FF2E93', '#F472B6', '#FACC15', '#67E8F9'], 24, 86, 820],
  ['click_phao_giay_de_vuong', 'Pháo Giấy Đế Vương', 'Màn giấy kim tuyến huyền thoại rực sáng từng cú chạm.', 'legendary', 2080, 'confetti', ['#FACC15', '#FF2E93', '#00F5D4', '#FFFFFF'], 30, 90, 760],

  // Mythic (4)
  ['click_nova_khoi_nguyen', 'Chạm Khởi Nguyên Vũ Trụ', 'Vụ nổ thần thoại đa sắc bùng sáng ngoạn mục ngay đầu ngón tay.', 'mythic', 2250, 'nova', ['#FF2E93', '#00F5D4', '#FACC15', '#8B5CF6', '#FFFFFF'], 36, 98, 800],
  ['click_hex_vo_cuc', 'Ấn Lục Giác Vô Cực', 'Vòng ấn ký lượng tử đa tầng phát sáng rực rỡ chuẩn thần thoại.', 'mythic', 2350, 'shock_hex', ['#00F5D4', '#FF2E93', '#FACC15', '#FFFFFF'], 30, 98, 760],
  ['click_pha_le_thien_ha', 'Lăng Kính Thiên Hà', 'Tinh thể toàn phổ phân tách cầu vồng tinh khiết tại điểm chạm.', 'mythic', 2450, 'crystal', ['#00F5D4', '#FF2E93', '#FACC15', '#38BDF8', '#FFFFFF'], 34, 98, 800],
  ['click_meta_toi_thuong', 'Xung Chạm MetaLearn Tối Thượng', 'Chữ ký tương tác đỉnh cao kết hợp sóng hào quang và bụi sao vô cực.', 'mythic', 2500, 'lotus', ['#FF2E93', '#00F5D4', '#FACC15', '#A855F7', '#FFFFFF'], 36, 100, 840],
];

export const CLICK_EFFECTS_CATALOG: ClickEffectItem[] = RAW_CLICK_EFFECTS.map(
  ([id, name, description, rarity, price, burst, colors, count, radius, lifeMs]) => ({
    id,
    name,
    description,
    category: 'click_effects',
    rarity,
    price,
    config: {
      burst,
      colors,
      count,
      radius,
      lifeMs,
    },
  }),
);
