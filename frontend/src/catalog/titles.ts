import type { TitleItem, TitleStyle, Rarity } from './types';

type TitleSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  style: TitleStyle,
  colors: [string, string] | [string, string, string],
  glowColor: string,
  icon: string,
  animSpeed: number,
];

const RAW_TITLES: TitleSeed[] = [
  // Free Starters (3)
  ['title_hoc_gia_tre', 'Học Giả Trẻ', 'Khởi đầu hành trình tri thức với sắc xanh thanh lịch.', 'common', 0, 'gradient', ['#2563EB', '#0EA5E9'], 'rgba(37,99,235,0.28)', '📘', 1.0],
  ['title_nguoi_ham_hoc', 'Người Ham Học', 'Tinh thần bền bỉ mỗi ngày bên trang sách mở.', 'common', 0, 'gradient', ['#059669', '#10B981'], 'rgba(16,185,129,0.28)', '🌱', 1.0],
  ['title_khoi_dau_moi', 'Khởi Đầu Mới', 'Nhịp gõ cổ điển cho bước tiến đầu tiên đầy cảm hứng.', 'common', 0, 'typewriter', ['#4F46E5', '#6366F1'], 'rgba(99,102,241,0.25)', '✨', 1.1],

  // Common (13 more -> 16 total)
  ['title_ban_doc_cham', 'Bạn Đọc Chăm Chỉ', 'Ánh nắng ấm áp dành cho người giữ thói quen đọc đều đặn.', 'common', 60, 'gradient', ['#D97706', '#F59E0B'], 'rgba(245,158,11,0.28)', '📖', 1.0],
  ['title_tay_ghi_chep', 'Tay Ghi Chép Chuẩn', 'Phong thái gọn gàng với hiệu ứng máy chữ tinh tế.', 'common', 70, 'typewriter', ['#0F766E', '#14B8A6'], 'rgba(20,184,166,0.28)', '✍️', 1.0],
  ['title_mam_xanh_tri_thuc', 'Mầm Xanh Tri Thức', 'Chuyển sắc lá non dịu mắt đầy sức sống.', 'common', 80, 'gradient', ['#16A34A', '#4ADE80'], 'rgba(74,222,128,0.26)', '🌿', 0.9],
  ['title_buoc_chan_ben_bi', 'Bước Chân Bền Bỉ', 'Mỗi bài luyện tập đều cộng dồn thành nền móng vững chắc.', 'common', 90, 'metallic', ['#64748B', '#CBD5E1', '#475569'], 'rgba(148,163,184,0.32)', '🥾', 1.0],
  ['title_nguoi_giai_do', 'Người Giải Đố', 'Sắc tím xanh bí ẩn dành cho tâm trí thích suy luận.', 'common', 100, 'gradient', ['#7C3AED', '#3B82F6'], 'rgba(124,58,237,0.3)', '🧩', 1.0],
  ['title_tam_tri_tinh_anh', 'Tâm Trí Tinh Anh', 'Ánh bạc lạnh sắc nét tôn vinh sự tập trung cao độ.', 'common', 110, 'ice', ['#0284C7', '#7DD3FC'], 'rgba(56,189,248,0.34)', '💎', 1.0],
  ['title_ngon_den_dem', 'Ngọn Đèn Đêm Khuya', 'Hơi ấm vàng mật cho những phiên ôn bài yên tĩnh.', 'common', 120, 'fire', ['#B45309', '#FBBF24'], 'rgba(251,191,36,0.34)', '🕯️', 0.95],
  ['title_chuyen_gia_ghi_nho', 'Chuyên Gia Ghi Nhớ', 'Sắc chàm sâu kết hợp hiệu ứng gõ chữ mạch lạc.', 'common', 130, 'typewriter', ['#3730A3', '#818CF8'], 'rgba(129,140,248,0.3)', '🧠', 1.05],
  ['title_ban_dong_hanh', 'Bạn Đồng Hành Tận Tâm', 'Sắc san hô dịu nhẹ gắn kết cộng đồng học tập.', 'common', 140, 'gradient', ['#E11D48', '#FB7185'], 'rgba(244,63,94,0.28)', '🤝', 1.0],
  ['title_chu_ky_tap_trung', 'Chu Kỳ Tập Trung', 'Nhịp học đều đặn theo phong cách ánh sáng biển khơi.', 'common', 150, 'aurora', ['#0891B2', '#2DD4BF', '#38BDF8'], 'rgba(45,212,191,0.32)', '⏱️', 1.0],
  ['title_hoc_vien_guong_mau', 'Học Viên Gương Mẫu', 'Ánh đồng cổ điển tỏa sáng giản dị mà chuẩn mực.', 'common', 160, 'metallic', ['#B45309', '#FDE68A', '#92400E'], 'rgba(245,158,11,0.32)', '🏅', 1.0],
  ['title_nguoi_san_y_tuong', 'Người Săn Ý Tưởng', 'Chuyển sắc cam vàng khơi mở cảm hứng sáng tạo.', 'common', 170, 'gradient', ['#EA580C', '#FACC15'], 'rgba(234,88,12,0.3)', '💡', 1.1],
  ['title_canh_chim_nho', 'Cánh Chim Phương Bắc', 'Sắc trời băng thanh thoát cho hành trình vươn xa.', 'common', 180, 'ice', ['#38BDF8', '#BAE6FD', '#0284C7'], 'rgba(56,189,248,0.35)', '🕊️', 1.0],

  // Rare (14)
  ['title_thuyen_truong_tri_thuc', 'Thuyền Trưởng Tri Thức', 'Vững tay lái băng qua đại dương kiến thức bao la.', 'rare', 220, 'aurora', ['#0369A1', '#06B6D4', '#34D399'], 'rgba(6,182,212,0.42)', '⚓', 1.1],
  ['title_nha_tham_hiem_so', 'Nhà Thám Hiểm Số', 'Hào quang neon sắc lạnh mang hơi thở công nghệ.', 'rare', 240, 'neon', ['#06B6D4', '#3B82F6'], 'rgba(6,182,212,0.52)', '🧭', 1.15],
  ['title_ky_si_toan_hoc', 'Kỵ Sĩ Toán Học', 'Ánh thép bạch kim sắc bén của tư duy logic thuần khiết.', 'rare', 260, 'metallic', ['#94A3B8', '#F8FAFC', '#334155'], 'rgba(226,232,240,0.45)', '📐', 1.1],
  ['title_phap_su_hoa_hoc', 'Pháp Sư Hóa Học', 'Hiệu ứng phản ứng ngọc lục bảo phát sáng rực rỡ.', 'rare', 280, 'neon', ['#10B981', '#A3E635'], 'rgba(16,185,129,0.5)', '⚗️', 1.2],
  ['title_su_gia_van_chuong', 'Sứ Giả Văn Chương', 'Dải sắc anh đào pha vàng thơ mộng và trang nhã.', 'rare', 300, 'royal', ['#DB2777', '#F59E0B', '#F472B6'], 'rgba(236,72,153,0.42)', '🪶', 1.0],
  ['title_nha_khoa_hoc_tre', 'Nhà Khoa Học Trẻ', 'Ánh lam băng tinh khiết của phòng thí nghiệm hiện đại.', 'rare', 320, 'ice', ['#0EA5E9', '#67E8F9', '#2563EB'], 'rgba(14,165,233,0.48)', '🔬', 1.15],
  ['title_ngon_lua_dam_me', 'Ngọn Lửa Đam Mê', 'Nhiệt huyết học tập bừng cháy không ngừng nghỉ.', 'rare', 340, 'fire', ['#DC2626', '#F97316', '#FACC15'], 'rgba(249,115,22,0.52)', '🔥', 1.25],
  ['title_bac_thay_pomodoro', 'Bậc Thầy Nhịp Tập Trung', 'Nhịp điệu chuẩn xác như đồng hồ cơ cao cấp.', 'rare', 360, 'metallic', ['#D97706', '#FEF08A', '#78350F'], 'rgba(250,204,21,0.45)', '⏰', 1.1],
  ['title_chien_binh_on_thi', 'Chiến Binh Ôn Thi', 'Sẵn sàng chinh phục mọi kỳ kiểm tra với tinh thần thép.', 'rare', 380, 'neon', ['#EF4444', '#F97316'], 'rgba(239,68,68,0.5)', '⚔️', 1.2],
  ['title_ki_su_thuat_toan', 'Kỹ Sư Thuật Toán', 'Hiệu ứng nhiễu kỹ thuật số dành cho người yêu mã lệnh.', 'rare', 400, 'glitch', ['#22D3EE', '#A855F7'], 'rgba(34,211,238,0.48)', '💻', 1.3],
  ['title_thien_van_gia', 'Nhà Thiên Văn Học', 'Ánh cực quang đêm sâu trải dài trên bầu trời sao.', 'rare', 420, 'aurora', ['#4338CA', '#8B5CF6', '#38BDF8'], 'rgba(139,92,246,0.48)', '🔭', 1.05],
  ['title_nguoi_giu_chuoi', 'Người Giữ Chuỗi Bất Bại', 'Vinh danh kỷ luật học tập xuyên suốt nhiều tuần liền.', 'rare', 440, 'fire', ['#EA580C', '#FB923C', '#FDE047'], 'rgba(251,146,60,0.5)', '⚡', 1.2],
  ['title_ngoi_sao_dang_len', 'Ngôi Sao Đang Lên', 'Chuyển sắc cầu vồng nhẹ đầy triển vọng nổi bật.', 'rare', 460, 'holographic', ['#38BDF8', '#C084FC', '#F472B6'], 'rgba(192,132,252,0.48)', '🌟', 1.15],
  ['title_su_than_bang_tuyet', 'Sứ Thần Băng Tuyết', 'Tinh thể băng lấp lánh mang lại cảm giác tĩnh tại.', 'rare', 480, 'ice', ['#67E8F9', '#E0F2FE', '#0284C7'], 'rgba(103,232,249,0.5)', '❄️', 1.05],

  // Epic (10)
  ['title_kien_truc_su_tu_duy', 'Kiến Trúc Sư Tư Duy', 'Hiệu ứng đa sắc lăng kính dành cho bộ óc hệ thống.', 'epic', 600, 'holographic', ['#06B6D4', '#8B5CF6', '#EC4899'], 'rgba(139,92,246,0.56)', '🏛️', 1.25],
  ['title_chu_nhan_ao_anh', 'Chủ Nhân Ảo Ảnh Số', 'Sóng glitch sắc nét bùng nổ năng lượng tương lai.', 'epic', 650, 'glitch', ['#00F5D4', '#F72585', '#7209B7'], 'rgba(247,37,133,0.55)', '🌀', 1.4],
  ['title_cuc_quang_bac_cuc', 'Cực Quang Phương Bắc', 'Dải sáng huyền ảo uốn lượn như bầu trời Bắc Âu.', 'epic', 700, 'aurora', ['#10B981', '#06B6D4', '#8B5CF6'], 'rgba(16,185,129,0.56)', '🌌', 1.2],
  ['title_phuong_hoang_tri_thuc', 'Phượng Hoàng Tri Thức', 'Ngọn lửa tái sinh rực rỡ sau mỗi lần chinh phục lỗi sai.', 'epic', 750, 'fire', ['#B91C1C', '#F97316', '#FDE047'], 'rgba(239,68,68,0.62)', '🦅', 1.35],
  ['title_hoang_gia_hoc_thuat', 'Hoàng Gia Học Thuật', 'Ánh vàng đế vương sang trọng chuẩn mực học giả.', 'epic', 800, 'royal', ['#D97706', '#FEF08A', '#B45309'], 'rgba(250,204,21,0.58)', '👑', 1.15],
  ['title_hiep_si_neon', 'Hiệp Sĩ Ánh Neon', 'Sắc tím hồng điện quang nổi bật giữa màn đêm.', 'epic', 850, 'neon', ['#E879F9', '#22D3EE'], 'rgba(232,121,249,0.62)', '⚡', 1.3],
  ['title_kiem_khach_logic', 'Kiếm Khách Logic', 'Ánh kim xanh titan cắt gọn mọi bài toán hóc búa.', 'epic', 900, 'metallic', ['#38BDF8', '#F1F5F9', '#1D4ED8'], 'rgba(56,189,248,0.56)', '🗡️', 1.2],
  ['title_nghe_si_sang_tao', 'Nghệ Sĩ Sáng Tạo', 'Lăng kính sắc màu biến đổi linh hoạt không ngừng.', 'epic', 950, 'holographic', ['#F43F5E', '#F59E0B', '#10B981'], 'rgba(244,63,94,0.55)', '🎨', 1.3],
  ['title_thoi_khac_bang_gia', 'Thời Khắc Băng Giá', 'Sự điềm tĩnh tuyệt đối giữa áp lực phòng thi.', 'epic', 1000, 'ice', ['#22D3EE', '#F0FDFA', '#0369A1'], 'rgba(34,211,238,0.6)', '🧊', 1.15],
  ['title_dan_duong_dai_ngan', 'Người Dẫn Đường Đại Ngàn', 'Cực quang rừng xanh hòa quyện ánh vàng nắng sớm.', 'epic', 1050, 'aurora', ['#059669', '#34D399', '#F59E0B'], 'rgba(16,185,129,0.58)', '🌲', 1.2],

  // Legendary (8)
  ['title_huyen_thoai_meta', 'Huyền Thoại MetaLearn', 'Vầng hào quang vương giả của những nhà chinh phục đỉnh cao.', 'legendary', 1250, 'royal', ['#F59E0B', '#FEF3C7', '#EA580C'], 'rgba(251,191,36,0.72)', '🏆', 1.3],
  ['title_chua_te_tinh_van', 'Chúa Tể Tinh Vân', 'Cực quang vũ trụ hòa sắc tím ngân hà rực sáng.', 'legendary', 1350, 'aurora', ['#6366F1', '#EC4899', '#38BDF8'], 'rgba(168,85,247,0.7)', '🪐', 1.35],
  ['title_mat_troi_bat_diet', 'Mặt Trời Bất Diệt', 'Lửa thái dương rực cháy lan tỏa năng lượng dẫn đầu.', 'legendary', 1450, 'fire', ['#DC2626', '#F59E0B', '#FEF08A'], 'rgba(245,158,11,0.74)', '☀️', 1.4],
  ['title_ma_tran_luong_tu', 'Bậc Thầy Lượng Tử', 'Tín hiệu điện quang đa chiều biến ảo đầy uy lực.', 'legendary', 1550, 'glitch', ['#00F5D4', '#38BDF8', '#C084FC'], 'rgba(0,245,212,0.68)', '⚛️', 1.5],
  ['title_hoang_de_kim_cuong', 'Hoàng Đế Kim Cương', 'Ánh sáng khúc xạ rực rỡ từ khối pha lê hoàn mỹ.', 'legendary', 1650, 'holographic', ['#E0F2FE', '#67E8F9', '#A855F7'], 'rgba(103,232,249,0.72)', '💠', 1.35],
  ['title_anh_sang_nguyen_thuy', 'Ánh Sáng Nguyên Thủy', 'Vẻ đẹp thanh khiết vượt thời gian mang sắc vàng bạch kim.', 'legendary', 1750, 'metallic', ['#FEF08A', '#FFFFFF', '#D97706'], 'rgba(254,240,138,0.72)', '✨', 1.25],
  ['title_long_vuong_tri_tue', 'Long Vương Trí Tuệ', 'Uy nghi rồng vàng bảo chứng cho bản lĩnh dẫn đầu.', 'legendary', 1850, 'royal', ['#B45309', '#FACC15', '#DC2626'], 'rgba(250,204,21,0.75)', '🐉', 1.35],
  ['title_thien_than_anh_sao', 'Thiên Thần Ánh Sao', 'Ánh sáng neon thanh tao như dải ngân hà chuyển động.', 'legendary', 1950, 'neon', ['#F472B6', '#38BDF8', '#FDE047'], 'rgba(244,114,182,0.72)', '🌠', 1.35],

  // Mythic (4)
  ['title_thuong_ton_vu_tru', 'Thượng Tôn Vũ Trụ', 'Hào quang thần thoại hội tụ sắc cầu vồng vô cực.', 'mythic', 2200, 'holographic', ['#FF2E93', '#00F5D4', '#FACC15'], 'rgba(255,46,147,0.82)', '🌌', 1.55],
  ['title_nguoi_dinh_nghia_ky_nguyen', 'Người Định Nghĩa Kỷ Nguyên', 'Vương miện hoàng kim thuần túy chạm khắc ánh sao.', 'mythic', 2300, 'royal', ['#FDE047', '#FFFFFF', '#EC4899'], 'rgba(253,224,71,0.82)', '👑', 1.5],
  ['title_thuc_the_sieu_viet', 'Thực Thể Siêu Việt', 'Đa sắc lượng tử phát sáng mạnh mẽ vượt mọi giới hạn.', 'mythic', 2400, 'glitch', ['#00F5D4', '#FF007F', '#FFE600'], 'rgba(0,245,212,0.82)', '♾️', 1.65],
  ['title_vi_than_tri_thuc', 'Vị Thần Tri Thức', 'Đỉnh cao tối thượng của MetaLearn AI với cực quang bất tận.', 'mythic', 2500, 'aurora', ['#F43F5E', '#A855F7', '#06B6D4'], 'rgba(244,63,94,0.85)', '⚜️', 1.6],
];

export const TITLES_CATALOG: TitleItem[] = RAW_TITLES.map(
  ([id, name, description, rarity, price, style, colors, glowColor, icon, animSpeed]) => ({
    id,
    name,
    description,
    category: 'titles',
    rarity,
    price,
    config: {
      style,
      colors,
      glowColor,
      icon,
      animSpeed,
    },
  }),
);
