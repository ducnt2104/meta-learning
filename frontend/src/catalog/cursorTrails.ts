import type { CursorTrailItem, CursorTrailStyle, Rarity } from './types';

type TrailSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  style: CursorTrailStyle,
  colors: string[],
  size: number,
  lifeMs: number,
  gravity: number,
  glow: number,
];

const RAW_CURSOR_TRAILS: TrailSeed[] = [
  // Free Starters (3)
  ['trail_bui_sao_xanh', 'Bụi Sao Thanh Lịch', 'Hạt sáng lam mảnh rơi khẽ theo mỗi nhịp di chuột.', 'common', 0, 'dust', ['#38BDF8', '#818CF8'], 3.5, 420, 0.04, 0.45],
  ['trail_dai_lua_lam', 'Dải Lụa Lam Ngọc', 'Vệt lụa mượt mà uốn cong mềm theo đường con trỏ.', 'common', 0, 'ribbon', ['#2563EB', '#0EA5E9'], 4.0, 360, 0.0, 0.4],
  ['trail_bong_bong_nhe', 'Bong Bóng Sương Mai', 'Những chấm tròn trong suốt bay nhẹ lên không trung.', 'common', 0, 'bubbles', ['#7DD3FC', '#E0F2FE'], 5.0, 520, -0.05, 0.3],

  // Common (13 more -> 16 total)
  ['trail_canh_dao_nhe', 'Cánh Đào Bay Nhẹ', 'Cánh hoa nhỏ màu hồng phấn khẽ rơi theo tay bạn.', 'common', 60, 'petals', ['#F472B6', '#FBCFE8'], 5.2, 620, 0.06, 0.25],
  ['trail_muc_but_may', 'Nét Mực Bút Máy', 'Dòng mực xanh đen mượt mà như đang viết trên trang vở.', 'common', 70, 'ink', ['#1E3A8A', '#3B82F6'], 4.4, 460, 0.02, 0.15],
  ['trail_la_rung_cat_tien', 'Hạt Nắng Rừng Xanh', 'Bụi sáng lục bảo mang lại cảm giác dịu mắt khi đọc.', 'common', 80, 'dust', ['#10B981', '#34D399'], 3.6, 480, 0.03, 0.45],
  ['trail_khoi_trang_em', 'Làn Khói Mây Nhẹ', 'Mảng sương mảnh tan nhanh tạo chuyển động thanh thoát.', 'common', 90, 'smoke', ['#94A3B8', '#CBD5E1'], 7.5, 500, -0.03, 0.2],
  ['trail_pixel_xanh_ngoc', 'Điểm Ảnh Cổ Điển', 'Khối vuông pixel nhỏ gọn đầy chất hoài niệm.', 'common', 100, 'pixels', ['#14B8A6', '#5EEAD4'], 4.5, 440, 0.05, 0.35],
  ['trail_tia_sang_vang', 'Tia Lấp Lánh Vàng', 'Ngôi sao bốn cánh nhỏ nháy nhẹ dọc hành trình con trỏ.', 'common', 110, 'sparkles', ['#F59E0B', '#FDE047'], 4.8, 480, 0.02, 0.5],
  ['trail_vong_song_bac', 'Vòng Sóng Bạc Mảnh', 'Các vòng tròn mảnh giãn nở rồi tan biến tinh tế.', 'common', 120, 'rings', ['#94A3B8', '#38BDF8'], 5.5, 450, 0.0, 0.35],
  ['trail_sao_choi_xanh', 'Sao Chổi Lam Nhỏ', 'Đầu sao sáng gọn kéo theo đuôi mảnh đầy tốc độ.', 'common', 130, 'comet', ['#0EA5E9', '#BAE6FD'], 4.2, 400, 0.0, 0.55],
  ['trail_long_vu_trang', 'Lông Vũ Mây Trắng', 'Sợi lông nhẹ bay lơ lửng tạo cảm giác thư giãn.', 'common', 140, 'feathers', ['#E2E8F0', '#93C5FD'], 6.0, 680, 0.04, 0.3],
  ['trail_so_nhi_phan_xanh', 'Chuỗi Nhị Phân Xanh', 'Dãy số 0 và 1 mảnh mai dành cho người yêu tin học.', 'common', 150, 'binary', ['#10B981', '#6EE7B7'], 5.0, 500, 0.04, 0.4],
  ['trail_bong_bong_dao', 'Bong Bóng Hồng Đào', 'Hạt bong bóng ánh hồng nhẹ nổi bồng bềnh vui mắt.', 'common', 160, 'bubbles', ['#FB7185', '#FDE68A'], 5.2, 540, -0.06, 0.35],
  ['trail_muc_thu_phap', 'Mực Thư Pháp Đen Vàng', 'Vệt mực đậm nhạt chấm phá chút ánh vàng cổ điển.', 'common', 170, 'ink', ['#334155', '#D97706'], 5.0, 480, 0.03, 0.25],
  ['trail_lang_kinh_suong', 'Lăng Kính Sương Bạc', 'Tam giác pha lê nhỏ xoay nhẹ phản xạ ánh lam dịu.', 'common', 180, 'prism', ['#38BDF8', '#C7D2FE'], 5.0, 460, 0.02, 0.45],

  // Rare (14)
  ['trail_dai_lua_neon', 'Dải Lụa Neon Lam Hồng', 'Vệt lụa phát sáng rực rỡ uốn mượt trên màn hình.', 'rare', 230, 'ribbon', ['#00F5D4', '#EC4899'], 5.0, 440, 0.0, 0.72],
  ['trail_plasma_tim', 'Dòng Plasma Thạch Anh', 'Năng lượng tím xanh dao động mượt quanh mũi chuột.', 'rare', 250, 'plasma', ['#A855F7', '#38BDF8'], 5.5, 480, -0.01, 0.75],
  ['trail_sao_choi_vang', 'Sao Chổi Hoàng Kim', 'Vệt sao băng vàng rực kèm bụi ánh kim lấp lánh.', 'rare', 270, 'comet', ['#F59E0B', '#FEF08A', '#FB923C'], 5.2, 500, 0.01, 0.75],
  ['trail_hoa_anh_dao_bay', 'Mưa Cánh Anh Đào', 'Cánh hoa hồng trắng xoay tròn lả lướt theo từng cú lướt.', 'rare', 290, 'petals', ['#FB7185', '#F9A8D4', '#FFF1F2'], 6.0, 720, 0.07, 0.4],
  ['trail_pixel_arcade', 'Điểm Ảnh Arcade 8-Bit', 'Hạt pixel rực màu hoài cổ nhảy nhót đầy năng lượng.', 'rare', 310, 'pixels', ['#38BDF8', '#FACC15', '#EC4899'], 5.2, 500, 0.07, 0.55],
  ['trail_so_nhi_phan_cyber', 'Mã Nguồn Điện Quang', 'Ký tự số lục lam và tím bay lên như ma trận số.', 'rare', 330, 'binary', ['#06B6D4', '#A855F7'], 5.6, 560, 0.05, 0.65],
  ['trail_bui_tien_ngoc', 'Bụi Tiên Lục Bảo', 'Hạt sáng ngọc bích pha ánh vàng nhấp nháy kỳ ảo.', 'rare', 350, 'sparkles', ['#10B981', '#FDE047', '#34D399'], 5.4, 560, 0.02, 0.7],
  ['trail_khoi_tim_huyen_bi', 'Làn Khói Tím Huyền Bí', 'Sương khói tím hồng cuộn nhẹ đầy chất nghệ thuật.', 'rare', 370, 'smoke', ['#8B5CF6', '#EC4899'], 8.5, 580, -0.04, 0.45],
  ['trail_vong_nang_luong', 'Vòng Năng Lượng Xanh', 'Chuỗi vòng sáng liên hoàn nở rộng mượt mà.', 'rare', 390, 'rings', ['#06B6D4', '#3B82F6', '#818CF8'], 6.2, 520, 0.0, 0.68],
  ['trail_long_vu_phuong_hoang', 'Lông Vũ Phượng Hoàng', 'Lông vũ sắc đỏ cam lơ lửng tỏa hơi ấm rực rỡ.', 'rare', 410, 'feathers', ['#EF4444', '#F97316', '#FACC15'], 6.8, 760, 0.03, 0.6],
  ['trail_lang_kinh_ruby', 'Mảnh Lăng Kính Ruby', 'Tinh thể hồng ngọc lấp lánh xoay theo quán tính tay.', 'rare', 430, 'prism', ['#F43F5E', '#F59E0B', '#FBCFE8'], 5.8, 540, 0.03, 0.68],
  ['trail_bong_bong_cau_vong', 'Bong Bóng Xà Phòng', 'Bong bóng đổi màu cầu vồng nhẹ bay bổng vui mắt.', 'rare', 450, 'bubbles', ['#38BDF8', '#F472B6', '#FDE047'], 6.2, 620, -0.07, 0.52],
  ['trail_muc_ngan_ha', 'Mực Ngân Hà Lấp Lánh', 'Vệt mực chàm sâu điểm hạt sao ánh bạc cuốn hút.', 'rare', 470, 'ink', ['#312E81', '#6366F1', '#38BDF8'], 5.6, 560, 0.02, 0.55],
  ['trail_bui_tuyet_bang', 'Bụi Tinh Thể Băng', 'Tinh thể băng giá ánh xanh lam tan nhẹ mượt mà.', 'rare', 490, 'dust', ['#67E8F9', '#E0F2FE', '#0284C7'], 4.8, 540, 0.04, 0.65],

  // Epic (10)
  ['trail_dai_lua_cuc_quang', 'Dải Lụa Cực Quang', 'Lụa ánh sáng ba sắc chuyển màu liên tục đầy mê hoặc.', 'epic', 650, 'ribbon', ['#00F5D4', '#38BDF8', '#A855F7'], 5.8, 520, 0.0, 0.85],
  ['trail_plasma_cyberpunk', 'Dòng Plasma Cyberpunk', 'Tia năng lượng lục lam và hồng neon bật mạnh sắc nét.', 'epic', 710, 'plasma', ['#00F5D4', '#FF2E93', '#FACC15'], 6.2, 540, -0.02, 0.88],
  ['trail_sao_choi_tinh_van', 'Sao Chổi Tinh Vân', 'Vệt sao chổi ngân hà kéo dài đuôi tím hồng lấp lánh.', 'epic', 770, 'comet', ['#A855F7', '#EC4899', '#38BDF8'], 6.0, 580, 0.0, 0.88],
  ['trail_canh_mai_hoang_kim', 'Cánh Mai Vàng May Mắn', 'Mưa cánh mai rực vàng xoay tròn đón vận may điểm cao.', 'epic', 830, 'petals', ['#FACC15', '#F59E0B', '#FEF08A'], 6.6, 780, 0.06, 0.68],
  ['trail_lang_kinh_cuc_quang', 'Lăng Kính Cực Quang', 'Mảnh pha lê đa sắc khúc xạ ánh cầu vồng thanh thoát.', 'epic', 890, 'prism', ['#00F5D4', '#8B5CF6', '#EC4899'], 6.4, 600, 0.02, 0.84],
  ['trail_sao_lap_lanh_hoang_gia', 'Bụi Sao Hoàng Gia', 'Chùm sao bốn cánh vàng bạch kim rực sáng sang trọng.', 'epic', 950, 'sparkles', ['#FACC15', '#FFFFFF', '#F59E0B'], 6.2, 620, 0.01, 0.86],
  ['trail_long_vu_thien_than', 'Lông Vũ Thiên Thần', 'Đôi cánh ánh sáng thả rơi từng chiếc lông ngọc trai.', 'epic', 1010, 'feathers', ['#F8FAFC', '#67E8F9', '#F472B6'], 7.4, 840, 0.03, 0.78],
  ['trail_vong_xoay_luong_tu', 'Vòng Sóng Lượng Tử', 'Chuỗi vòng quang học chồng lớp tinh xảo chuẩn khoa học.', 'epic', 1070, 'rings', ['#00F5D4', '#6366F1', '#EC4899'], 6.8, 580, 0.0, 0.84],
  ['trail_khoi_lua_rong', 'Khói Lửa Long Vương', 'Làn khói đỏ vàng cuộn trào khí thế bùng cháy.', 'epic', 1130, 'smoke', ['#EF4444', '#F97316', '#FDE047'], 9.2, 640, -0.05, 0.75],
  ['trail_pixel_hoang_kim', 'Điểm Ảnh Hoàng Kim', 'Khối pixel vàng ánh kim lấp lánh đậm chất sưu tầm.', 'epic', 1190, 'pixels', ['#FACC15', '#FB923C', '#FEF9C3'], 5.8, 560, 0.05, 0.8],

  // Legendary (8)
  ['trail_sao_bang_thien_ha', 'Sao Chổi Thiên Hà', 'Đuôi sao chổi huyền thoại trải ánh ngân hà rực rỡ.', 'legendary', 1380, 'comet', ['#00F5D4', '#FF2E93', '#FACC15', '#FFFFFF'], 6.8, 660, 0.0, 0.95],
  ['trail_dai_lua_thai_duong', 'Dải Lụa Thái Dương', 'Dải lụa lửa vàng cam rực sáng đầy quyền năng.', 'legendary', 1480, 'ribbon', ['#EF4444', '#F59E0B', '#FEF08A'], 6.6, 580, 0.0, 0.94],
  ['trail_plasma_sieu_toc', 'Tia Plasma Siêu Tốc', 'Dòng điện quang đa sắc bùng nổ mạnh mẽ theo từng nét lướt.', 'legendary', 1580, 'plasma', ['#22D3EE', '#A855F7', '#F43F5E', '#FFFFFF'], 7.0, 600, -0.01, 0.96],
  ['trail_lang_kinh_kim_cuong', 'Vệt Kim Cương Đa Diện', 'Tinh thể kim cương rơi sáng lấp lánh trên mọi nền tối sáng.', 'legendary', 1680, 'prism', ['#E0F2FE', '#38BDF8', '#C084FC', '#FFFFFF'], 7.0, 660, 0.02, 0.94],
  ['trail_bui_sao_de_vuong', 'Bụi Sao Đế Vương', 'Chùm sao vàng hồng ngọc tỏa hào quang rực rỡ.', 'legendary', 1780, 'sparkles', ['#FACC15', '#F43F5E', '#FEF9C3'], 7.0, 680, 0.01, 0.95],
  ['trail_long_vu_cuc_quang', 'Lông Vũ Cực Quang', 'Lông vũ ánh cực quang mềm mại trôi nổi giữa màn hình.', 'legendary', 1880, 'feathers', ['#00F5D4', '#818CF8', '#F472B6'], 8.0, 900, 0.02, 0.9],
  ['trail_nhi_phan_hoang_kim', 'Dòng Mã Hoàng Kim', 'Chuỗi ký tự vàng ánh sáng chảy mượt mang khí chất đỉnh cao.', 'legendary', 1980, 'binary', ['#FACC15', '#F59E0B', '#FEF08A'], 6.4, 640, 0.04, 0.9],
  ['trail_bong_bong_tinh_cau', 'Tinh Cầu Vũ Trụ', 'Hàng loạt hành tinh pha lê tí hon lơ lửng phát sáng.', 'legendary', 2080, 'bubbles', ['#6366F1', '#00F5D4', '#EC4899'], 7.4, 720, -0.06, 0.9],

  // Mythic (4)
  ['trail_dai_lua_vo_cuc', 'Dải Lụa Vô Cực', 'Dải ánh sáng cầu vồng thần thoại mượt như dòng thời gian.', 'mythic', 2250, 'ribbon', ['#FF2E93', '#00F5D4', '#FACC15', '#8B5CF6'], 7.2, 660, 0.0, 1.0],
  ['trail_plasma_khoi_nguyen', 'Dòng Chảy Khởi Nguyên', 'Năng lượng plasma toàn phổ sáng rực không ngừng biến hóa.', 'mythic', 2350, 'plasma', ['#00F5D4', '#FF2E93', '#FACC15', '#FFFFFF'], 7.6, 680, -0.01, 1.0],
  ['trail_sao_thien_ha_toi_thuong', 'Mưa Sao Thần Thoại', 'Hàng chục ngôi sao đa sắc bùng sáng theo từng nhịp di chuyển.', 'mythic', 2450, 'sparkles', ['#FF2E93', '#00F5D4', '#FACC15', '#38BDF8', '#FFFFFF'], 7.6, 740, 0.01, 1.0],
  ['trail_long_phuong_meta', 'Cánh Sáng MetaLearn Tối Thượng', 'Đỉnh cao nghệ thuật con trỏ kết hợp lăng kính và hào quang vô cực.', 'mythic', 2500, 'prism', ['#FF2E93', '#00F5D4', '#FACC15', '#A855F7', '#FFFFFF'], 7.8, 740, 0.01, 1.0],
];

export const CURSOR_TRAILS_CATALOG: CursorTrailItem[] = RAW_CURSOR_TRAILS.map(
  ([id, name, description, rarity, price, style, colors, size, lifeMs, gravity, glow]) => ({
    id,
    name,
    description,
    category: 'cursor_trails',
    rarity,
    price,
    config: {
      style,
      colors,
      size,
      lifeMs,
      gravity,
      glow,
    },
  }),
);
