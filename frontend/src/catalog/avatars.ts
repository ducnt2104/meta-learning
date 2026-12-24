import type { AvatarItem, AvatarArchetype, AvatarAccessory, AvatarEyeStyle, Rarity } from './types';

type AvatarSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  archetype: AvatarArchetype,
  bgColors: [string, string],
  skinOrCore: string,
  accent: string,
  hairOrCrown: string,
  accessory: AvatarAccessory,
  eyeStyle: AvatarEyeStyle,
  seed: number,
];

const RAW_AVATARS: AvatarSeed[] = [
  // Free Starters (3)
  ['avatar_hoc_gia_lam', 'Học Giả Sắc Lam', 'Phong cách trí thức trẻ trung, tinh gọn và thân thiện.', 'common', 0, 'scholar', ['#1E3A8A', '#3B82F6'], '#FDE6D0', '#60A5FA', '#1E293B', 'glasses', 'bright', 101],
  ['avatar_chibi_nang_dong', 'Chibi Năng Động', 'Nhân vật chibi dễ thương tràn đầy năng lượng học tập.', 'common', 0, 'chibi', ['#047857', '#34D399'], '#FFE4CE', '#10B981', '#3B2F2F', 'headphones', 'happy', 102],
  ['avatar_hinh_hoc_tinh_te', 'Pha Lê Tối Giản', 'Biểu tượng hình học hiện đại sắc nét trên nền xanh ngọc.', 'common', 0, 'geometric', ['#0F172A', '#0EA5E9'], '#E0F2FE', '#38BDF8', '#0284C7', 'none', 'focused', 103],

  // Common (13 more -> 16 total)
  ['avatar_hoc_gia_tra_sua', 'Thư Sinh Ấm Áp', 'Ánh màu nâu mật dịu dàng với cặp kính tri thức cổ điển.', 'common', 70, 'scholar', ['#78350F', '#F59E0B'], '#FDE2C8', '#FBBF24', '#451A03', 'glasses', 'focused', 104],
  ['avatar_chibi_hoa_dao', 'Chibi Hoa Đào', 'Mái tóc hồng pastel ngọt ngào và nụ cười rạng rỡ.', 'common', 80, 'chibi', ['#9D174D', '#F472B6'], '#FFE8D8', '#FB7185', '#DB2777', 'earrings', 'wink', 105],
  ['avatar_linh_vat_cu_meo', 'Cú Mèo Tri Thức', 'Linh vật cú mèo thông thái thức khuya ôn bài cùng bạn.', 'common', 90, 'mascot', ['#312E81', '#6366F1'], '#C7D2FE', '#F59E0B', '#4338CA', 'glasses', 'bright', 106],
  ['avatar_linh_vat_cao_xanh', 'Cáo Nhỏ Nhanh Nhạy', 'Chú cáo lanh lợi biểu trưng cho phản xạ giải đề sắc bén.', 'common', 100, 'mascot', ['#9A3412', '#FB923C'], '#FDBA74', '#FEF08A', '#EA580C', 'scarf', 'happy', 107],
  ['avatar_pixel_tan_binh', 'Tân Binh Pixel', 'Nhân vật phong cách điểm ảnh cổ điển cá tính và vui nhộn.', 'common', 110, 'pixel', ['#065F46', '#10B981'], '#FDE6D0', '#34D399', '#1E293B', 'headphones', 'pixel', 108],
  ['avatar_hinh_hoc_ho_phach', 'Khối Lăng Kính Vàng', 'Hình học đa giác ánh vàng ấm mang hơi thở kiến trúc.', 'common', 120, 'geometric', ['#451A03', '#D97706'], '#FEF3C7', '#F59E0B', '#B45309', 'none', 'noble', 109],
  ['avatar_phi_hanh_gia_tap_su', 'Phi Hành Gia Tập Sự', 'Bộ đồ du hành trắng tinh sẵn sàng khám phá tri thức mới.', 'common', 130, 'astronaut', ['#0F172A', '#2563EB'], '#F1F5F9', '#38BDF8', '#1E40AF', 'visor', 'visor_glow', 110],
  ['avatar_chibi_bac_ha', 'Chibi Bạc Hà', 'Tươi mát như làn gió sáng giúp tinh thần luôn tỉnh táo.', 'common', 140, 'chibi', ['#115E59', '#2DD4BF'], '#FFE6D4', '#14B8A6', '#0F766E', 'bowtie', 'happy', 111],
  ['avatar_hoc_gia_van_hoc', 'Nhà Văn Trẻ', 'Khăn choàng thanh lịch và ánh mắt giàu cảm xúc.', 'common', 150, 'scholar', ['#4C1D95', '#8B5CF6'], '#FCE1CB', '#C4B5FD', '#312E81', 'scarf', 'noble', 112],
  ['avatar_pixel_lap_trinh', 'Lập Trình Viên Pixel', 'Kính mắt sáng và tai nghe chuẩn phong cách coder.', 'common', 160, 'pixel', ['#1E1B4B', '#4F46E5'], '#FDE0C8', '#22D3EE', '#0F172A', 'glasses', 'pixel', 113],
  ['avatar_linh_vat_meo_may', 'Mèo Trắng Thư Viện', 'Chú mèo hiền lành yêu thích những góc đọc yên bình.', 'common', 170, 'mascot', ['#334155', '#64748B'], '#F8FAFC', '#F472B6', '#CBD5E1', 'bowtie', 'wink', 114],
  ['avatar_neon_song_lam', 'Trừu Tượng Sóng Lam', 'Nghệ thuật neon tối giản giàu nhịp điệu công nghệ.', 'common', 180, 'neon_abstract', ['#090D1F', '#0284C7'], '#38BDF8', '#22D3EE', '#6366F1', 'none', 'cyber', 115],
  ['avatar_mecha_trinh_sat', 'Robot Trinh Sát Nhỏ', 'Cỗ máy trợ lý nhỏ gọn với ăng-ten thu nhận kiến thức.', 'common', 190, 'mecha', ['#1E293B', '#475569'], '#CBD5E1', '#38BDF8', '#334155', 'antenna', 'visor_glow', 116],

  // Rare (14)
  ['avatar_cyber_hacker_lam', 'Hacker Ánh Lam', 'Kính thực tế ảo phát sáng lục lam giữa đô thị tương lai.', 'rare', 240, 'cyberpunk', ['#090D1F', '#06B6D4'], '#F7D7C4', '#00F5D4', '#1E1B4B', 'visor', 'cyber', 201],
  ['avatar_phi_hanh_gia_ngan_ha', 'Phi Hành Gia Ngân Hà', 'Mặt kính phản chiếu tinh vân tím xanh đầy mơ mộng.', 'rare', 260, 'astronaut', ['#1E1B4B', '#7C3AED'], '#E2E8F0', '#A855F7', '#38BDF8', 'visor', 'star', 202],
  ['avatar_chibi_phap_su', 'Chibi Pháp Sư Nhỏ', 'Vòng hào quang tinh nghịch cùng đôi mắt lấp lánh sao.', 'rare', 280, 'chibi', ['#3B0764', '#A855F7'], '#FFE4D0', '#FACC15', '#6D28D9', 'halo', 'star', 203],
  ['avatar_mecha_ho_ve', 'Mecha Hộ Vệ Lam', 'Giáp chiến cơ tinh xảo với lõi năng lượng lam sáng.', 'rare', 300, 'mecha', ['#0C4A6E', '#0284C7'], '#94A3B8', '#22D3EE', '#0EA5E9', 'visor', 'cyber', 204],
  ['avatar_linh_vat_rong_con', 'Tiểu Long Ngọc Bích', 'Chú rồng con đáng yêu mang năng lượng rừng xanh.', 'rare', 320, 'mascot', ['#064E3B', '#10B981'], '#6EE7B7', '#FDE047', '#047857', 'horns', 'bright', 205],
  ['avatar_hoc_gia_thien_van', 'Nhà Thiên Văn Trẻ', 'Kính một mắt tinh tế ngắm nhìn bầu trời sao đêm.', 'rare', 340, 'scholar', ['#172554', '#4338CA'], '#FCE3CD', '#FDE047', '#1E1B4B', 'monocle', 'noble', 206],
  ['avatar_pixel_hiep_si', 'Hiệp Sĩ Pixel', 'Vương miện nhỏ và ánh mắt kiên định của nhà vô địch.', 'rare', 360, 'pixel', ['#7F1D1D', '#EF4444'], '#FDE2CC', '#FACC15', '#B91C1C', 'crown', 'pixel', 207],
  ['avatar_neon_hoa_sen', 'Sen Neon Nghệ Thuật', 'Đường nét trừu tượng phát quang hồng tím đầy phong cách.', 'rare', 380, 'neon_abstract', ['#1A0B2E', '#EC4899'], '#F472B6', '#00F5D4', '#A855F7', 'halo', 'mystic', 208],
  ['avatar_hinh_hoc_kim_cuong', 'Đa Diện Kim Cương', 'Bố cục đối xứng hoàn hảo tỏa ánh pha lê xanh bạc.', 'rare', 400, 'geometric', ['#0F172A', '#6366F1'], '#E0F2FE', '#818CF8', '#38BDF8', 'crown', 'focused', 209],
  ['avatar_cyber_nhac_si', 'DJ Cyberpunk Đêm', 'Tai nghe neon và kính điện tử ngập tràn nhịp điệu.', 'rare', 420, 'cyberpunk', ['#2E1065', '#EC4899'], '#F8DAC6', '#FF2E93', '#38BDF8', 'headphones', 'visor_glow', 210],
  ['avatar_linh_vat_tho_trang', 'Thỏ Ngọc Đêm Trăng', 'Biểu tượng dịu dàng của mùa Trung Thu và sự kiên trì.', 'rare', 440, 'mascot', ['#1E1B4B', '#F59E0B'], '#FFFBEB', '#FBBF24', '#FEF08A', 'earrings', 'happy', 211],
  ['avatar_than_thoai_tien_phong', 'Kỵ Sĩ Nguyệt Quế', 'Vòng nguyệt quế vinh quang tôn vinh tinh thần học giả.', 'rare', 460, 'mythic', ['#064E3B', '#0D9488'], '#FDE4CE', '#FACC15', '#065F46', 'laurel', 'noble', 212],
  ['avatar_mecha_anh_duong', 'Chiến Cơ Thái Dương', 'Thiết kế robot vàng cam mạnh mẽ và hiện đại.', 'rare', 480, 'mecha', ['#7C2D12', '#F97316'], '#FED7AA', '#FACC15', '#EA580C', 'antenna', 'focused', 213],
  ['avatar_phi_hanh_gia_anh_dao', 'Phi Hành Gia Anh Đào', 'Bộ giáp hồng trắng bay giữa dải sao mùa xuân.', 'rare', 500, 'astronaut', ['#831843', '#F472B6'], '#FFF1F2', '#FB7185', '#FBCFE8', 'visor', 'happy', 214],

  // Epic (10)
  ['avatar_cyber_samurai', 'Kiếm Khách Cyberpunk', 'Mặt nạ công nghệ và ánh mắt điện quang sắc bén.', 'epic', 660, 'cyberpunk', ['#090D1F', '#FF2E93'], '#F5D4C0', '#00F5D4', '#FF2E93', 'mask', 'cyber', 301],
  ['avatar_than_thoai_phuong_hoang', 'Sứ Giả Phượng Hoàng', 'Đôi cánh lửa rực rỡ cùng khí chất vượt mọi giới hạn.', 'epic', 720, 'mythic', ['#7F1D1D', '#F97316'], '#FDE3CE', '#FACC15', '#DC2626', 'wings', 'mystic', 302],
  ['avatar_mecha_luong_tu', 'Mecha Lượng Tử', 'Lõi năng lượng lục lam phát sáng giữa bộ giáp titan.', 'epic', 780, 'mecha', ['#0B1026', '#6366F1'], '#E2E8F0', '#00F5D4', '#8B5CF6', 'visor', 'cyber', 303],
  ['avatar_phi_hanh_gia_hoang_kim', 'Chỉ Huy Vũ Trụ Vàng', 'Mũ bảo hộ phủ vàng ròng phản chiếu cả bầu trời sao.', 'epic', 840, 'astronaut', ['#1C1917', '#D97706'], '#FEF3C7', '#FACC15', '#F59E0B', 'visor', 'star', 304],
  ['avatar_chibi_hoang_tu', 'Hoàng Tử Chibi', 'Vương miện vàng nhỏ nhắn và ánh mắt sao sáng rực rỡ.', 'epic', 900, 'chibi', ['#1E3A8A', '#8B5CF6'], '#FFE6D4', '#FACC15', '#38BDF8', 'crown', 'star', 305],
  ['avatar_neon_cuc_quang', 'Thực Thể Cực Quang', 'Hình thái trừu tượng hòa quyện sắc lục lam và tím hồng.', 'epic', 960, 'neon_abstract', ['#042F2E', '#06B6D4'], '#00F5D4', '#EC4899', '#8B5CF6', 'halo', 'mystic', 306],
  ['avatar_linh_vat_ky_lan', 'Kỳ Lân Ánh Sao', 'Linh thú may mắn với bờm cầu vồng và ánh mắt tinh anh.', 'epic', 1020, 'mascot', ['#3B0764', '#EC4899'], '#FDF4FF', '#00F5D4', '#F472B6', 'horns', 'star', 307],
  ['avatar_hoc_gia_hoang_gia', 'Đại Học Giả Hoàng Gia', 'Trang phục học viện danh giá điểm nhấn vàng bạch kim.', 'epic', 1080, 'scholar', ['#1E1B4B', '#D97706'], '#FDE4CE', '#FACC15', '#0F172A', 'laurel', 'noble', 308],
  ['avatar_pixel_phap_su_sao', 'Pháp Sư Sao Pixel', 'Nhân vật 16-bit quyền năng đội vầng hào quang rực sáng.', 'epic', 1140, 'pixel', ['#1E1B4B', '#A855F7'], '#FDE0C8', '#00F5D4', '#6366F1', 'halo', 'pixel', 309],
  ['avatar_hinh_hoc_ngan_ha', 'Lõi Tinh Vân Đa Giác', 'Cấu trúc tinh thể hoàn mỹ phát sáng ánh sao tím xanh.', 'epic', 1200, 'geometric', ['#0F172A', '#A855F7'], '#F3E8FF', '#00F5D4', '#EC4899', 'halo', 'mystic', 310],

  // Legendary (8)
  ['avatar_long_vuong_hoang_kim', 'Long Vương Hoàng Kim', 'Khí phách rồng vàng thần uy cùng vương miện sáng chói.', 'legendary', 1380, 'mythic', ['#450A0A', '#D97706'], '#FEF08A', '#EF4444', '#F59E0B', 'crown', 'noble', 401],
  ['avatar_thien_than_anh_sang', 'Thiên Thần Ánh Sáng', 'Đôi cánh bạch kim và vòng hào quang thuần khiết.', 'legendary', 1480, 'mythic', ['#0C4A6E', '#38BDF8'], '#FFF5EC', '#FDE047', '#E0F2FE', 'wings', 'star', 402],
  ['avatar_cyber_nu_hoang', 'Nữ Hoàng Điện Quang', 'Biểu tượng tối tân của kỷ nguyên số với vương miện neon.', 'legendary', 1580, 'cyberpunk', ['#1E1B4B', '#EC4899'], '#FCE3D2', '#00F5D4', '#FF2E93', 'crown', 'cyber', 403],
  ['avatar_mecha_sieu_chien_binh', 'Siêu Chiến Cơ Thiên Hà', 'Giáp trụ hoàng kim - lam ngọc đạt chuẩn kiệt tác.', 'legendary', 1680, 'mecha', ['#090D1F', '#3B82F6'], '#F8FAFC', '#FACC15', '#00F5D4', 'wings', 'visor_glow', 404],
  ['avatar_du_hanh_thoi_gian', 'Người Du Hành Thời Gian', 'Phi hành gia vượt không gian với ánh nhìn tinh tú.', 'legendary', 1780, 'astronaut', ['#0F172A', '#EC4899'], '#F8FAFC', '#00F5D4', '#FACC15', 'halo', 'star', 405],
  ['avatar_linh_vat_phuong_hoang', 'Linh Điểu Bất Tử', 'Linh vật phượng hoàng rực lửa tỏa sáng giữa nền tối.', 'legendary', 1880, 'mascot', ['#7C2D12', '#EF4444'], '#FEF08A', '#F97316', '#DC2626', 'wings', 'mystic', 406],
  ['avatar_neon_than_so', 'Tinh Linh Quang Phổ', 'Thực thể ánh sáng neon đa tầng uyển chuyển đầy mê hoặc.', 'legendary', 1980, 'neon_abstract', ['#090D1F', '#7C3AED'], '#00F5D4', '#FACC15', '#FF2E93', 'crown', 'mystic', 407],
  ['avatar_hoc_gia_huyen_thoai', 'Hiền Triết Huyền Thoại', 'Học giả vĩ đại đội vòng nguyệt quế vàng và ánh mắt thông tuệ.', 'legendary', 2080, 'scholar', ['#1E1B4B', '#F59E0B'], '#FDE6D2', '#38BDF8', '#F8FAFC', 'laurel', 'star', 408],

  // Mythic (4)
  ['avatar_thuong_ton_vu_tru', 'Thượng Tôn Vũ Trụ', 'Thực thể thần thoại đội vương miện ánh sao và đôi cánh ngân hà.', 'mythic', 2250, 'mythic', ['#1A0B2E', '#EC4899'], '#FFF7ED', '#00F5D4', '#FACC15', 'wings', 'star', 501],
  ['avatar_kien_truc_su_vo_cuc', 'Kiến Trúc Sư Vô Cực', 'Đỉnh cao công nghệ tương lai hợp nhất pha lê và ánh neon.', 'mythic', 2350, 'cyberpunk', ['#020617', '#00F5D4'], '#F8FAFC', '#FF2E93', '#FACC15', 'halo', 'cyber', 502],
  ['avatar_tinh_the_khoi_nguyen', 'Tinh Thể Khởi Nguyên', 'Khối hình học thần thoại phát quang toàn phổ rực rỡ.', 'mythic', 2450, 'geometric', ['#090D1F', '#FF2E93'], '#FFFFFF', '#00F5D4', '#FACC15', 'crown', 'mystic', 503],
  ['avatar_hoang_gia_meta_toi_thuong', 'Biểu Tượng MetaLearn Tối Thượng', 'Chân dung danh giá nhất kết tinh trí tuệ, hào quang và vinh quang.', 'mythic', 2500, 'mythic', ['#0F172A', '#6366F1'], '#FFFBEB', '#FF2E93', '#00F5D4', 'crown', 'star', 504],
];

export const AVATARS_CATALOG: AvatarItem[] = RAW_AVATARS.map(
  ([id, name, description, rarity, price, archetype, bgColors, skinOrCore, accent, hairOrCrown, accessory, eyeStyle, seed]) => ({
    id,
    name,
    description,
    category: 'avatars',
    rarity,
    price,
    config: {
      archetype,
      bgColors,
      skinOrCore,
      accent,
      hairOrCrown,
      accessory,
      eyeStyle,
      seed,
    },
  }),
);
