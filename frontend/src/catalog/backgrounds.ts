import type { BackgroundItem, BackgroundMode, Rarity } from './types';

type BgSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  mode: BackgroundMode,
  palette: [string, string, string],
  density: number,
  speed: number,
  opacity: number,
];

const RAW_BACKGROUNDS: BgSeed[] = [
  // Free Starters (3)
  ['bg_luoi_suong_mai', 'Lưới Sương Mai', 'Nền chuyển sắc dịu nhẹ không làm rối mắt khi đọc bài lâu.', 'common', 0, 'mesh', ['#4F46E5', '#0EA5E9', '#38BDF8'], 0.45, 0.6, 0.22],
  ['bg_dom_dom_cat_tien', 'Đom Đóm Đại Ngàn', 'Ánh đom đóm nhẹ bay giữa rừng xanh mang lại sự thư thái.', 'common', 0, 'fireflies', ['#10B981', '#FBBF24', '#34D399'], 0.5, 0.65, 0.3],
  ['bg_song_bien_em', 'Sóng Biển Êm Đềm', 'Những lớp sóng lam uyển chuyển cho tâm trí tĩnh tại.', 'common', 0, 'waves', ['#0369A1', '#0EA5E9', '#38BDF8'], 0.5, 0.55, 0.24],

  // Common (13 more -> 16 total)
  ['bg_bong_bong_xanh', 'Bong Bóng Đại Dương', 'Bong bóng sáng nhẹ nhàng nổi lên như dưới mặt biển trong.', 'common', 70, 'bubbles', ['#0284C7', '#38BDF8', '#7DD3FC'], 0.45, 0.65, 0.26],
  ['bg_tuyet_dau_mua', 'Tuyết Đầu Mùa', 'Bông tuyết rơi chậm rãi mang không khí mùa đông dịu êm.', 'common', 80, 'snow', ['#94A3B8', '#CBD5E1', '#E2E8F0'], 0.5, 0.6, 0.32],
  ['bg_hoa_dao_xuan', 'Cánh Đào Mùa Xuân', 'Cánh hoa hồng nhạt lướt gió nhẹ nhàng qua góc màn hình.', 'common', 90, 'sakura', ['#F472B6', '#FBCFE8', '#FB7185'], 0.45, 0.65, 0.32],
  ['bg_luoi_ho_phach', 'Nắng Chiều Hổ Phách', 'Lưới sắc vàng cam êm dịu giúp giảm mỏi mắt cuối ngày.', 'common', 100, 'mesh', ['#D97706', '#F59E0B', '#FDE68A'], 0.45, 0.55, 0.2],
  ['bg_sao_dem_yen', 'Bầu Trời Sao Yên Bình', 'Hàng chục vì sao nhấp nháy khẽ cho buổi học tối.', 'common', 110, 'starfield', ['#6366F1', '#93C5FD', '#E0E7FF'], 0.55, 0.5, 0.3],
  ['bg_to_ong_toi_gian', 'Lưới Tổ Ong Học Thuật', 'Cấu trúc lục giác thanh mảnh gợi cảm hứng tư duy khoa học.', 'common', 120, 'honeycomb', ['#475569', '#64748B', '#94A3B8'], 0.45, 0.5, 0.22],
  ['bg_tan_lua_am', 'Tàn Lửa Ấm Áp', 'Hạt sáng nhỏ bay nhẹ tạo bầu không khí ấm cúng.', 'common', 130, 'embers', ['#EA580C', '#F97316', '#FDE047'], 0.45, 0.65, 0.28],
  ['bg_song_bac_ha', 'Sóng Bạc Hà Mát Lành', 'Làn sóng lục lam tươi mát giúp tỉnh táo tinh thần.', 'common', 140, 'waves', ['#0D9488', '#2DD4BF', '#99F6E4'], 0.5, 0.6, 0.24],
  ['bg_luoi_oai_huong', 'Sắc Oải Hương Dịu', 'Chuyển sắc tím nhạt nhẹ nhàng đầy cảm hứng sáng tạo.', 'common', 150, 'mesh', ['#7C3AED', '#A78BFA', '#C4B5FD'], 0.48, 0.55, 0.22],
  ['bg_bong_bong_hong', 'Bong Bóng Sắc Đào', 'Những vòng tròn trong suốt sắc hồng cam bay lơ lửng.', 'common', 160, 'bubbles', ['#EC4899', '#F472B6', '#FDBA74'], 0.48, 0.6, 0.26],
  ['bg_mang_no_ron_nho', 'Mạng Kết Nối Tri Thức', 'Các nút điểm mảnh liên kết nhau như sơ đồ tư duy.', 'common', 170, 'neural', ['#2563EB', '#38BDF8', '#818CF8'], 0.5, 0.6, 0.28],
  ['bg_lang_kinh_suong', 'Lăng Kính Sương Mờ', 'Hình khối pha lê chuyển sắc nhẹ nhàng đầy tinh tế.', 'common', 180, 'prism', ['#0EA5E9', '#818CF8', '#E0F2FE'], 0.45, 0.55, 0.24],
  ['bg_dom_dom_vang', 'Đom Đóm Đêm Hè', 'Đốm sáng vàng nhẹ lay động mang cảm giác thân quen.', 'common', 190, 'fireflies', ['#F59E0B', '#FDE047', '#FB923C'], 0.52, 0.65, 0.3],

  // Rare (14)
  ['bg_cuc_quang_bac_au', 'Cực Quang Bắc Âu', 'Dải lụa xanh ngọc và lam uốn lượn nhẹ trên nền trời.', 'rare', 240, 'aurora', ['#10B981', '#06B6D4', '#3B82F6'], 0.6, 0.75, 0.3],
  ['bg_mua_sao_bang_lam', 'Mưa Sao Băng Lam', 'Những vệt sao băng thanh thoát lướt chéo không gian.', 'rare', 260, 'meteors', ['#38BDF8', '#818CF8', '#E0F2FE'], 0.58, 0.85, 0.34],
  ['bg_ma_tran_xanh', 'Dòng Chảy Mã Số', 'Các ký tự xanh ngọc rơi nhịp nhàng đầy phong cách lập trình.', 'rare', 280, 'matrix', ['#10B981', '#34D399', '#059669'], 0.58, 0.8, 0.26],
  ['bg_luoi_synth_tim', 'Lưới Synthwave Cổ Điển', 'Đường chân trời lưới tím hồng chuẩn thẩm mỹ thập niên 80.', 'rare', 300, 'synthgrid', ['#EC4899', '#8B5CF6', '#22D3EE'], 0.6, 0.8, 0.3],
  ['bg_hoa_anh_dao_kyoto', 'Vườn Anh Đào Kyoto', 'Mưa cánh hoa anh đào hồng trắng xoay tròn mềm mại.', 'rare', 320, 'sakura', ['#FB7185', '#F9A8D4', '#FFF1F2'], 0.62, 0.78, 0.36],
  ['bg_tuyet_giang_sinh', 'Đêm Tuyết Giáng Sinh', 'Bông tuyết rơi đều cùng ánh sao xanh lam tinh khiết.', 'rare', 340, 'snow', ['#E0F2FE', '#7DD3FC', '#FFFFFF'], 0.65, 0.75, 0.36],
  ['bg_tinh_van_cham', 'Tinh Vân Chàm Sâu', 'Đám mây tinh vân tím xanh trôi chậm giàu chiều sâu.', 'rare', 360, 'nebula', ['#4F46E5', '#7C3AED', '#0EA5E9'], 0.6, 0.7, 0.3],
  ['bg_mang_tri_tue_ai', 'Mạng Lưới Trí Tuệ', 'Các tia kết nối sáng lên khi nút tri thức đi ngang nhau.', 'rare', 380, 'neural', ['#06B6D4', '#3B82F6', '#A855F7'], 0.62, 0.78, 0.32],
  ['bg_to_ong_neon', 'Tổ Ong Ánh Điện', 'Lưới lục giác phát sáng xanh lam hiện đại sắc nét.', 'rare', 400, 'honeycomb', ['#06B6D4', '#22D3EE', '#0284C7'], 0.6, 0.75, 0.28],
  ['bg_tan_lua_phuong_hoang', 'Tàn Lửa Phượng Hoàng', 'Đốm lửa cam vàng bay lên đầy nhiệt huyết chiến đấu.', 'rare', 420, 'embers', ['#DC2626', '#F97316', '#FACC15'], 0.64, 0.85, 0.34],
  ['bg_sao_vu_tru_sau', 'Hành Trình Không Gian', 'Trường sao chiều sâu di chuyển mượt mà về phía trước.', 'rare', 440, 'starfield', ['#38BDF8', '#A5B4FC', '#FFFFFF'], 0.68, 0.85, 0.34],
  ['bg_song_hoang_hon', 'Sóng Biển Hoàng Hôn', 'Sắc cam tím phản chiếu trên từng gợn sóng êm đềm.', 'rare', 460, 'waves', ['#F97316', '#EC4899', '#8B5CF6'], 0.62, 0.72, 0.3],
  ['bg_lang_kinh_thach_anh', 'Lăng Kính Thạch Anh', 'Khối hình học trong suốt xoay chậm ánh tím lam.', 'rare', 480, 'prism', ['#A855F7', '#38BDF8', '#F472B6'], 0.6, 0.72, 0.3],
  ['bg_dom_dom_ngoc', 'Rừng Đom Đóm Ngọc Bích', 'Ánh sáng lục lam đan xen vàng nhạt lung linh trong đêm.', 'rare', 500, 'fireflies', ['#2DD4BF', '#38BDF8', '#FDE047'], 0.64, 0.75, 0.34],

  // Epic (10)
  ['bg_cuc_quang_tim_ngoc', 'Cực Quang Tím Ngọc', 'Màn cực quang rộng lớn biến hóa sắc ngọc bích và tím hồng.', 'epic', 660, 'aurora', ['#00F5D4', '#8B5CF6', '#EC4899'], 0.75, 0.9, 0.36],
  ['bg_mua_sao_bang_vang', 'Mưa Sao Băng Hoàng Kim', 'Những vệt sao vàng sáng rực lướt qua bầu trời học tập.', 'epic', 720, 'meteors', ['#F59E0B', '#FEF08A', '#FB7185'], 0.74, 1.0, 0.38],
  ['bg_ma_tran_cyber', 'Ma Trận Điện Quang', 'Dòng số liệu lam hồng chạy mượt mang chất tương lai.', 'epic', 780, 'matrix', ['#22D3EE', '#A855F7', '#F472B6'], 0.74, 0.95, 0.32],
  ['bg_luoi_cyberpunk_neon', 'Đường Chân Trời Cyberpunk', 'Lưới không gian sắc lục lam và hồng neon đầy năng lượng.', 'epic', 840, 'synthgrid', ['#00F5D4', '#FF2E93', '#7209B7'], 0.78, 1.0, 0.36],
  ['bg_tinh_van_hong_ngoc', 'Tinh Vân Hồng Ngọc', 'Dải mây ngân hà rực rỡ sắc hồng ruby và lam sâu.', 'epic', 900, 'nebula', ['#EC4899', '#7C3AED', '#22D3EE'], 0.76, 0.85, 0.36],
  ['bg_mang_luong_tu', 'Mạng Sóng Lượng Tử', 'Lưới liên kết đa sắc chuyển động thông minh đầy chiều sâu.', 'epic', 960, 'neural', ['#00F5D4', '#38BDF8', '#F472B6'], 0.76, 0.92, 0.36],
  ['bg_to_ong_hoang_kim', 'Tổ Ong Hoàng Kim', 'Mạng lưới lục giác ánh vàng vương giả tỏa nhịp đều đặn.', 'epic', 1020, 'honeycomb', ['#F59E0B', '#FDE047', '#B45309'], 0.75, 0.88, 0.34],
  ['bg_lang_kinh_cau_vong', 'Lăng Kính Cầu Vồng', 'Ánh sáng khúc xạ đa chiều xoay uyển chuyển quanh nền.', 'epic', 1080, 'prism', ['#06B6D4', '#EC4899', '#FACC15'], 0.75, 0.9, 0.34],
  ['bg_bong_bong_ngan_ha', 'Bong Bóng Ngân Hà', 'Các tinh cầu trong suốt phản chiếu ánh cực quang mượt mà.', 'epic', 1140, 'bubbles', ['#818CF8', '#EC4899', '#22D3EE'], 0.74, 0.85, 0.34],
  ['bg_hoa_mai_tet_viet', 'Mưa Hoa Mai Ngày Tết', 'Cánh mai vàng rực bay trong gió xuân tràn đầy may mắn.', 'epic', 1200, 'sakura', ['#FACC15', '#F59E0B', '#EF4444'], 0.78, 0.9, 0.38],

  // Legendary (8)
  ['bg_thien_ha_xoay', 'Thiên Hà Xoáy Vô Tận', 'Đám mây tinh vân đa lớp hòa quyện hàng trăm ngôi sao sáng.', 'legendary', 1380, 'nebula', ['#6366F1', '#EC4899', '#00F5D4'], 0.88, 1.05, 0.42],
  ['bg_cuc_quang_hoang_gia', 'Cực Quang Hoàng Gia', 'Dải ánh sáng vàng bạch kim pha lam ngọc sang trọng bậc nhất.', 'legendary', 1480, 'aurora', ['#FACC15', '#38BDF8', '#A855F7'], 0.88, 1.0, 0.42],
  ['bg_bao_sao_bang', 'Đại Mưa Sao Băng', 'Bầu trời rực sáng những vệt sao băng đa sắc hùng vĩ.', 'legendary', 1580, 'meteors', ['#00F5D4', '#F472B6', '#FDE047'], 0.9, 1.15, 0.44],
  ['bg_hoa_lua_thai_duong', 'Bão Lửa Thái Dương', 'Tàn lửa hoàng kim cuộn trào mạnh mẽ bùng nổ khí thế.', 'legendary', 1680, 'embers', ['#EF4444', '#F59E0B', '#FEF08A'], 0.9, 1.1, 0.42],
  ['bg_sieu_luoi_tuong_lai', 'Siêu Lưới Tương Lai', 'Không gian 3D synthgrid phát sáng chuẩn khoa học viễn tưởng.', 'legendary', 1780, 'synthgrid', ['#22D3EE', '#6366F1', '#F43F5E'], 0.9, 1.12, 0.42],
  ['bg_sao_sieu_toc', 'Bước Nhảy Ánh Sáng', 'Trường sao tốc độ cao mở ra cảm giác du hành liên hành tinh.', 'legendary', 1880, 'starfield', ['#00F5D4', '#38BDF8', '#F472B6'], 0.92, 1.2, 0.44],
  ['bg_song_anh_trang', 'Sóng Bạc Đêm Trăng', 'Dải sóng ánh trăng pha vàng đồng huyền ảo và quý phái.', 'legendary', 1980, 'waves', ['#F59E0B', '#818CF8', '#E0F2FE'], 0.88, 0.95, 0.4],
  ['bg_ma_tran_hoang_kim', 'Ma Trận Hoàng Kim', 'Dòng ký tự vàng sáng lấp lánh như kho báu tri thức số.', 'legendary', 2080, 'matrix', ['#FACC15', '#F59E0B', '#FEF08A'], 0.88, 1.08, 0.36],

  // Mythic (4)
  ['bg_vu_tru_khoi_nguyen', 'Vũ Trụ Khởi Nguyên', 'Tinh vân thần thoại kết tinh toàn bộ quang phổ rực rỡ nhất.', 'mythic', 2250, 'nebula', ['#FF2E93', '#00F5D4', '#FACC15'], 1.0, 1.15, 0.46],
  ['bg_cuc_quang_vo_cuc', 'Cực Quang Vô Cực', 'Dải sáng đa tầng chuyển sắc liên tục đầy mê hoặc.', 'mythic', 2350, 'aurora', ['#00F5D4', '#FF2E93', '#6366F1'], 1.0, 1.18, 0.46],
  ['bg_lang_kinh_thien_ha', 'Lăng Kính Thiên Hà', 'Khối pha lê vũ trụ phản xạ ánh cầu vồng siêu mượt.', 'mythic', 2450, 'prism', ['#00F5D4', '#FF2E93', '#FDE047'], 1.0, 1.2, 0.44],
  ['bg_tri_tue_toi_thuong', 'Mạng Trí Tuệ Tối Thượng', 'Bản giao hưởng liên kết ánh sáng biểu trưng cho đỉnh cao MetaLearn.', 'mythic', 2500, 'neural', ['#FF2E93', '#00F5D4', '#FACC15'], 1.0, 1.22, 0.46],
];

export const BACKGROUNDS_CATALOG: BackgroundItem[] = RAW_BACKGROUNDS.map(
  ([id, name, description, rarity, price, mode, palette, density, speed, opacity]) => ({
    id,
    name,
    description,
    category: 'backgrounds',
    rarity,
    price,
    config: {
      mode,
      palette,
      density,
      speed,
      opacity,
    },
  }),
);
