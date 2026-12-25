//! Authoritative server-side MetaLearn AI v3.0 Shop & Theme Catalog Registry.
//! Single source of truth for item ownership checks (403 ITEM_NOT_OWNED) and server-side purchase pricing.

use crate::catalog_phase2_data::PHASE2_EXPANSION_ITEMS;
use crate::matching::normalize_vn;
use crate::pagination::compute_total_pages;
use serde::Serialize;
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

pub const CATALOG_VERSION: &str = "3.1.0";

#[derive(Debug, Clone, Copy, Serialize)]
pub struct CatalogItem {
    pub id: &'static str,
    pub name: &'static str,
    pub category: &'static str,
    pub rarity: &'static str,
    pub price: i64,
    pub free: bool,
    pub mega_group: &'static str,
    pub engine: &'static str,
    pub styles: &'static [&'static str],
    pub description: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub glb_path: Option<&'static str>,
}

pub fn mega_group_for_category(cat: &str) -> &'static str {
    match cat {
        "avatars" | "avatar_frames" | "banners" | "titles" | "badges" | "pets" => "profile_identity",
        "ui_effects" | "animated_themes" | "cursor_trails" | "click_effects" | "task_effects" => "effects_fx",
        "themes" | "backgrounds" => "spaces_bg",
        "bgm_packs" | "sound_packs" => "audio_focus",
        "chat_bubbles" | "stickers" => "social_chat",
        _ => "treasures_utils",
    }
}

fn default_engine_for_item(cat: &str, rarity: &str) -> &'static str {
    match cat {
        "pets" | "badges" => "glb3d",
        "avatar_frames" if rarity == "mythic" => "glb3d",
        "animated_themes" | "backgrounds" => "webgl2",
        "bgm_packs" | "sound_packs" => "webaudio",
        "ui_effects" | "cursor_trails" | "click_effects" | "task_effects" | "banners" | "avatar_frames" => "canvas2d",
        _ => "svg",
    }
}

fn infer_legacy_styles(id: &str, name: &str) -> &'static [&'static str] {
    let s = format!("{} {}", id, name).to_lowercase();
    if s.contains("cyber") || s.contains("neon") || s.contains("matrix") || s.contains("quantum") || s.contains("luong_tu") || s.contains("hud") {
        &["cyberpunk"]
    } else if s.contains("thien_ha") || s.contains("tinh_van") || s.contains("vu_tru") || s.contains("ngan_ha") || s.contains("galaxy") || s.contains("nebula") || s.contains("sao") || s.contains("eclipse") {
        &["galaxy"]
    } else if s.contains("dai_ngan") || s.contains("cat_tien") || s.contains("rung") || s.contains("sen") || s.contains("la_") || s.contains("thien_nhien") {
        &["nature"]
    } else if s.contains("bien") || s.contains("ocean") || s.contains("song") || s.contains("nuoc") || s.contains("bang") || s.contains("nord") {
        &["ocean"]
    } else if s.contains("lua") || s.contains("phuong_hoang") || s.contains("thai_duong") || s.contains("mat_troi") || s.contains("ruby") || s.contains("ho_phach") {
        &["fire"]
    } else if s.contains("pha_le") || s.contains("kim_cuong") || s.contains("thach_anh") || s.contains("ngoc") || s.contains("glass") {
        &["crystal"]
    } else if s.contains("anh_dao") || s.contains("sakura") || s.contains("pastel") || s.contains("dao") {
        &["anime"]
    } else if s.contains("synth") || s.contains("retro") || s.contains("dracula") || s.contains("tokyo") || s.contains("tet") || s.contains("trung_thu") {
        &["retro"]
    } else if s.contains("hoang_gia") || s.contains("co_dien") || s.contains("paper") || s.contains("hoc_thuat") || s.contains("vang") {
        &["classic"]
    } else {
        &["minimal"]
    }
}

const fn item(
    id: &'static str,
    name: &'static str,
    category: &'static str,
    rarity: &'static str,
    price: i64,
) -> CatalogItem {
    CatalogItem {
        id,
        name,
        category,
        rarity,
        price,
        free: price == 0,
        mega_group: "",
        engine: "",
        styles: &[],
        description: "",
        glb_path: None,
    }
}

const LEGACY_CATALOG_ITEMS: &[CatalogItem] = &[
    item("title_hoc_gia_tre", "Học Giả Trẻ", "titles", "common", 0),
    item("title_nguoi_ham_hoc", "Người Ham Học", "titles", "common", 0),
    item("title_khoi_dau_moi", "Khởi Đầu Mới", "titles", "common", 0),
    item("title_ban_doc_cham", "Bạn Đọc Chăm Chỉ", "titles", "common", 60),
    item("title_tay_ghi_chep", "Tay Ghi Chép Chuẩn", "titles", "common", 70),
    item("title_mam_xanh_tri_thuc", "Mầm Xanh Tri Thức", "titles", "common", 80),
    item("title_buoc_chan_ben_bi", "Bước Chân Bền Bỉ", "titles", "common", 90),
    item("title_nguoi_giai_do", "Người Giải Đố", "titles", "common", 100),
    item("title_tam_tri_tinh_anh", "Tâm Trí Tinh Anh", "titles", "common", 110),
    item("title_ngon_den_dem", "Ngọn Đèn Đêm Khuya", "titles", "common", 120),
    item("title_chuyen_gia_ghi_nho", "Chuyên Gia Ghi Nhớ", "titles", "common", 130),
    item("title_ban_dong_hanh", "Bạn Đồng Hành Tận Tâm", "titles", "common", 140),
    item("title_chu_ky_tap_trung", "Chu Kỳ Tập Trung", "titles", "common", 150),
    item("title_hoc_vien_guong_mau", "Học Viên Gương Mẫu", "titles", "common", 160),
    item("title_nguoi_san_y_tuong", "Người Săn Ý Tưởng", "titles", "common", 170),
    item("title_canh_chim_nho", "Cánh Chim Phương Bắc", "titles", "common", 180),
    item("title_thuyen_truong_tri_thuc", "Thuyền Trưởng Tri Thức", "titles", "rare", 220),
    item("title_nha_tham_hiem_so", "Nhà Thám Hiểm Số", "titles", "rare", 240),
    item("title_ky_si_toan_hoc", "Kỵ Sĩ Toán Học", "titles", "rare", 260),
    item("title_phap_su_hoa_hoc", "Pháp Sư Hóa Học", "titles", "rare", 280),
    item("title_su_gia_van_chuong", "Sứ Giả Văn Chương", "titles", "rare", 300),
    item("title_nha_khoa_hoc_tre", "Nhà Khoa Học Trẻ", "titles", "rare", 320),
    item("title_ngon_lua_dam_me", "Ngọn Lửa Đam Mê", "titles", "rare", 340),
    item("title_bac_thay_pomodoro", "Bậc Thầy Nhịp Tập Trung", "titles", "rare", 360),
    item("title_chien_binh_on_thi", "Chiến Binh Ôn Thi", "titles", "rare", 380),
    item("title_ki_su_thuat_toan", "Kỹ Sư Thuật Toán", "titles", "rare", 400),
    item("title_thien_van_gia", "Nhà Thiên Văn Học", "titles", "rare", 420),
    item("title_nguoi_giu_chuoi", "Người Giữ Chuỗi Bất Bại", "titles", "rare", 440),
    item("title_ngoi_sao_dang_len", "Ngôi Sao Đang Lên", "titles", "rare", 460),
    item("title_su_than_bang_tuyet", "Sứ Thần Băng Tuyết", "titles", "rare", 480),
    item("title_kien_truc_su_tu_duy", "Kiến Trúc Sư Tư Duy", "titles", "epic", 600),
    item("title_chu_nhan_ao_anh", "Chủ Nhân Ảo Ảnh Số", "titles", "epic", 650),
    item("title_cuc_quang_bac_cuc", "Cực Quang Phương Bắc", "titles", "epic", 700),
    item("title_phuong_hoang_tri_thuc", "Phượng Hoàng Tri Thức", "titles", "epic", 750),
    item("title_hoang_gia_hoc_thuat", "Hoàng Gia Học Thuật", "titles", "epic", 800),
    item("title_hiep_si_neon", "Hiệp Sĩ Ánh Neon", "titles", "epic", 850),
    item("title_kiem_khach_logic", "Kiếm Khách Logic", "titles", "epic", 900),
    item("title_nghe_si_sang_tao", "Nghệ Sĩ Sáng Tạo", "titles", "epic", 950),
    item("title_thoi_khac_bang_gia", "Thời Khắc Băng Giá", "titles", "epic", 1000),
    item("title_dan_duong_dai_ngan", "Người Dẫn Đường Đại Ngàn", "titles", "epic", 1050),
    item("title_huyen_thoai_meta", "Huyền Thoại MetaLearn", "titles", "legendary", 1250),
    item("title_chua_te_tinh_van", "Chúa Tể Tinh Vân", "titles", "legendary", 1350),
    item("title_mat_troi_bat_diet", "Mặt Trời Bất Diệt", "titles", "legendary", 1450),
    item("title_ma_tran_luong_tu", "Bậc Thầy Lượng Tử", "titles", "legendary", 1550),
    item("title_hoang_de_kim_cuong", "Hoàng Đế Kim Cương", "titles", "legendary", 1650),
    item("title_anh_sang_nguyen_thuy", "Ánh Sáng Nguyên Thủy", "titles", "legendary", 1750),
    item("title_long_vuong_tri_tue", "Long Vương Trí Tuệ", "titles", "legendary", 1850),
    item("title_thien_than_anh_sao", "Thiên Thần Ánh Sao", "titles", "legendary", 1950),
    item("title_thuong_ton_vu_tru", "Thượng Tôn Vũ Trụ", "titles", "mythic", 2200),
    item("title_nguoi_dinh_nghia_ky_nguyen", "Người Định Nghĩa Kỷ Nguyên", "titles", "mythic", 2300),
    item("title_thuc_the_sieu_viet", "Thực Thể Siêu Việt", "titles", "mythic", 2400),
    item("title_vi_than_tri_thuc", "Vị Thần Tri Thức", "titles", "mythic", 2500),
    item("badge_khoi_hanh", "Huy Hiệu Khởi Hành", "badges", "common", 0),
    item("badge_mam_xanh", "Lá Mầm Hiếu Học", "badges", "common", 0),
    item("badge_tia_sang", "Tia Sáng Đầu Tiên", "badges", "common", 0),
    item("badge_la_ban_so", "La Bàn Định Hướng", "badges", "common", 60),
    item("badge_ngon_lua_nho", "Ngọn Lửa Bền Bỉ", "badges", "common", 70),
    item("badge_long_vu_bac", "Lông Vũ Ghi Chép", "badges", "common", 80),
    item("badge_mat_trang_dem", "Vầng Trăng Yên Tĩnh", "badges", "common", 90),
    item("badge_banh_rang_logic", "Bánh Răng Logic", "badges", "common", 100),
    item("badge_binh_thi_nghiem", "Bình Thí Nghiệm Xanh", "badges", "common", 110),
    item("badge_con_song_tri_thuc", "Con Sóng Tri Thức", "badges", "common", 120),
    item("badge_not_nhac_tap_trung", "Nốt Nhạc Tập Trung", "badges", "common", 130),
    item("badge_hoa_sen_tinh_lang", "Hoa Sen Tĩnh Lặng", "badges", "common", 140),
    item("badge_mo_neo_vung_chai", "Mỏ Neo Vững Chãi", "badges", "common", 150),
    item("badge_cu_meo_thong_thai", "Cú Mèo Thông Thái", "badges", "common", 160),
    item("badge_tia_chop_nhanh", "Tia Chớp Phản Xạ", "badges", "common", 170),
    item("badge_vong_nguyet_que_dong", "Nguyệt Quế Đồng", "badges", "common", 180),
    item("badge_pha_le_nguyen_tu", "Pha Lê Nguyên Tử", "badges", "rare", 220),
    item("badge_khien_ngoc_luc_bao", "Khiên Ngọc Lục Bảo", "badges", "rare", 240),
    item("badge_ngoi_sao_hanh_tinh", "Ngôi Sao Hành Tinh", "badges", "rare", 260),
    item("badge_huy_chuong_thai_duong", "Huy Chương Thái Dương", "badges", "rare", 280),
    item("badge_kiem_tri_thuc", "Thanh Kiếm Tư Duy", "badges", "rare", 300),
    item("badge_lang_kinh_sang_tao", "Lăng Kính Sáng Tạo", "badges", "rare", 320),
    item("badge_con_mat_tinh_tuong", "Con Mắt Tinh Tường", "badges", "rare", 340),
    item("badge_kim_cuong_lam", "Kim Cương Lam Ngọc", "badges", "rare", 360),
    item("badge_vuong_mien_bac", "Vương Miện Bạc", "badges", "rare", 380),
    item("badge_dai_bang_lua", "Cánh Lửa Tiên Phong", "badges", "rare", 400),
    item("badge_dai_bang_nguyet_que", "Dải Ruy Băng Danh Dự", "badges", "rare", 420),
    item("badge_vong_vo_cuc", "Vòng Tròn Vô Cực", "badges", "rare", 440),
    item("badge_sam_set_neon", "Sấm Sét Điện Quang", "badges", "rare", 460),
    item("badge_sen_ngoc_hoang", "Sen Ngọc Hoàng Hôn", "badges", "rare", 480),
    item("badge_vuong_mien_vang", "Vương Miện Hoàng Kim", "badges", "epic", 620),
    item("badge_rong_ngoc_bich", "Long Ấn Ngọc Bích", "badges", "epic", 680),
    item("badge_phuong_hoang_kim", "Phượng Hoàng Kim Quang", "badges", "epic", 740),
    item("badge_tinh_cau_ngan_ha", "Tinh Cầu Ngân Hà", "badges", "epic", 800),
    item("badge_khien_anh_trang", "Khiên Nguyệt Thực", "badges", "epic", 860),
    item("badge_pha_le_cuc_quang", "Pha Lê Cực Quang", "badges", "epic", 920),
    item("badge_sao_bang_hong_ngoc", "Sao Băng Hồng Ngọc", "badges", "epic", 980),
    item("badge_nguyet_que_bach_kim", "Nguyệt Quế Bạch Kim", "badges", "epic", 1040),
    item("badge_an_chuong_luong_tu", "Ấn Chương Lượng Tử", "badges", "epic", 1100),
    item("badge_huy_hieu_thien_nhien", "Ấn Ký Đại Ngàn", "badges", "epic", 1160),
    item("badge_de_vuong_tri_thuc", "Đế Vương Tri Thức", "badges", "legendary", 1300),
    item("badge_thanh_long_hoang_kim", "Thanh Long Hoàng Kim", "badges", "legendary", 1400),
    item("badge_trai_tim_thien_ha", "Trái Tim Thiên Hà", "badges", "legendary", 1500),
    item("badge_kim_cuong_thien_dinh", "Kim Cương Thiên Đỉnh", "badges", "legendary", 1600),
    item("badge_khien_thai_duong", "Khiên Thái Dương Thần", "badges", "legendary", 1700),
    item("badge_mat_than_tri_tue", "Mắt Thần Trí Tuệ", "badges", "legendary", 1800),
    item("badge_canh_phuong_thien_ha", "Cánh Phượng Thiên Hà", "badges", "legendary", 1900),
    item("badge_vong_thoi_gian", "Vòng Xoáy Thời Gian", "badges", "legendary", 2000),
    item("badge_vuong_quyen_vo_cuc", "Vương Quyền Vô Cực", "badges", "mythic", 2200),
    item("badge_pha_le_khoi_nguyen", "Pha Lê Khởi Nguyên", "badges", "mythic", 2300),
    item("badge_long_phuong_hoa_hop", "Long Phượng Hòa Hợp", "badges", "mythic", 2400),
    item("badge_an_ky_meta_toi_thuong", "Ấn Ký MetaLearn Tối Thượng", "badges", "mythic", 2500),
    item("ui_tinh_gon_mac_dinh", "Tinh Gọn Thanh Lịch", "ui_effects", "common", 0),
    item("ui_kinh_suong_mai", "Kính Sương Mai", "ui_effects", "common", 0),
    item("ui_vien_muc_co_dien", "Viền Mực Học Thuật", "ui_effects", "common", 0),
    item("ui_anh_xanh_bien", "Ánh Xanh Đại Dương", "ui_effects", "common", 70),
    item("ui_anh_la_cat_tien", "Sắc Lá Cát Tiên", "ui_effects", "common", 80),
    item("ui_ho_phach_am", "Hổ Phách Ấm Áp", "ui_effects", "common", 90),
    item("ui_song_tu_nhe", "Sóng Từ Thanh Nhẹ", "ui_effects", "common", 100),
    item("ui_anh_bac_toi_gian", "Ánh Bạc Tối Giản", "ui_effects", "common", 110),
    item("ui_hoa_dao_diu", "Sắc Đào Dịu Nhẹ", "ui_effects", "common", 120),
    item("ui_muc_tram_lang", "Mực Trầm Lắng", "ui_effects", "common", 130),
    item("ui_nghieng_nhe_3d", "Thẻ Nổi Khối Nhẹ", "ui_effects", "common", 140),
    item("ui_cham_xanh_ngoc", "Chàm Xanh Ngọc", "ui_effects", "common", 150),
    item("ui_bong_rgb_mem", "Bóng Sắc Mềm Mại", "ui_effects", "common", 160),
    item("ui_kinh_thach_anh", "Kính Thạch Anh Tím", "ui_effects", "common", 170),
    item("ui_vien_xoay_cham", "Viền Xoay Sắc Lam", "ui_effects", "common", 180),
    item("ui_tia_quet_tinh_te", "Tia Quét Tinh Tế", "ui_effects", "common", 190),
    item("ui_vien_neon_lam", "Viền Neon Lam Điện", "ui_effects", "rare", 240),
    item("ui_cuc_quang_the", "Thẻ Cực Quang Mờ", "ui_effects", "rare", 260),
    item("ui_khung_hud_so", "Khung Điều Khiển Số", "ui_effects", "rare", 280),
    item("ui_anh_kim_tuyet", "Ánh Kim Tuyến Bạc", "ui_effects", "rare", 300),
    item("ui_bong_rgb_song", "Bóng Đổ Quang Phổ", "ui_effects", "rare", 320),
    item("ui_la_bac_lang_kinh", "Lá Bạc Lăng Kính", "ui_effects", "rare", 340),
    item("ui_song_tu_luc_bao", "Sóng Từ Lục Bảo", "ui_effects", "rare", 360),
    item("ui_vien_xoay_tim_hong", "Viền Xoay Tím Hồng", "ui_effects", "rare", 380),
    item("ui_kinh_bang_cuc", "Kính Băng Bắc Cực", "ui_effects", "rare", 400),
    item("ui_quet_radar_xanh", "Tia Quét Radar Xanh", "ui_effects", "rare", 420),
    item("ui_thuy_mac_hoang_kim", "Thủy Mặc Hoàng Kim", "ui_effects", "rare", 440),
    item("ui_the_3d_thach_anh", "Khối 3D Thạch Anh", "ui_effects", "rare", 460),
    item("ui_nhip_tim_ruby", "Nhịp Tim Hồng Ngọc", "ui_effects", "rare", 480),
    item("ui_neon_hoa_anh_dao", "Neon Hoa Anh Đào", "ui_effects", "rare", 500),
    item("ui_conic_cyberpunk", "Viền Xoay Cyberpunk", "ui_effects", "epic", 650),
    item("ui_hud_phi_thuyen", "Giao Diện Phi Thuyền", "ui_effects", "epic", 700),
    item("ui_la_vang_hoang_gia", "Lá Vàng Hoàng Gia", "ui_effects", "epic", 760),
    item("ui_lang_kinh_cau_vong", "Lăng Kính Cầu Vồng", "ui_effects", "epic", 820),
    item("ui_cuc_quang_tinh_van", "Cực Quang Tinh Vân", "ui_effects", "epic", 880),
    item("ui_bong_rgb_sieu_thuc", "Bóng Đổ Siêu Thực", "ui_effects", "epic", 940),
    item("ui_quet_luong_tu", "Tia Quét Lượng Tử", "ui_effects", "epic", 1000),
    item("ui_kinh_pha_le_ngoc", "Kính Pha Lê Ngọc Bích", "ui_effects", "epic", 1060),
    item("ui_song_tu_thai_duong", "Sóng Từ Thái Dương", "ui_effects", "epic", 1120),
    item("ui_noi_khoi_kim_cuong", "Nổi Khối Kim Cương", "ui_effects", "epic", 1180),
    item("ui_conic_thai_duong", "Vòng Năng Lượng Mặt Trời", "ui_effects", "legendary", 1350),
    item("ui_prism_bach_kim", "Phản Quang Bạch Kim", "ui_effects", "legendary", 1450),
    item("ui_hud_trung_tam_chi_huy", "Trung Tâm Chỉ Huy Vũ Trụ", "ui_effects", "legendary", 1550),
    item("ui_neon_song_tinh_tu", "Neon Sóng Tinh Tú", "ui_effects", "legendary", 1650),
    item("ui_aurora_hoang_hon", "Cực Quang Hoàng Hôn", "ui_effects", "legendary", 1750),
    item("ui_anh_kim_long_hoang", "Ánh Kim Long Hoàng", "ui_effects", "legendary", 1850),
    item("ui_rgb_ngan_ha", "Quầng Sáng Ngân Hà", "ui_effects", "legendary", 1950),
    item("ui_nhip_tho_phuong_hoang", "Nhịp Thở Phượng Hoàng", "ui_effects", "legendary", 2050),
    item("ui_conic_vo_cuc", "Viền Xoay Vô Cực", "ui_effects", "mythic", 2250),
    item("ui_prism_thien_ha", "Lăng Kính Thiên Hà", "ui_effects", "mythic", 2350),
    item("ui_cyber_sieu_viet", "Quét Ánh Sáng Siêu Việt", "ui_effects", "mythic", 2450),
    item("ui_aurora_toi_thuong", "Hào Quang MetaLearn Tối Thượng", "ui_effects", "mythic", 2500),
    item("sound_phim_co_blue", "Phím Cơ Blue Switch", "sound_packs", "common", 0),
    item("sound_giot_nuoc_trong", "Giọt Nước Trong Veo", "sound_packs", "common", 0),
    item("sound_piano_hoc_thuat", "Piano Học Thuật", "sound_packs", "common", 0),
    item("sound_phim_co_red", "Phím Cơ Red Switch", "sound_packs", "common", 60),
    item("sound_phim_co_brown", "Phím Cơ Brown Switch", "sound_packs", "common", 70),
    item("sound_phim_topre_thock", "Phím Topre Trầm Ấm", "sound_packs", "common", 80),
    item("sound_lofi_pop_nhe", "Lo-Fi Pop Thư Giãn", "sound_packs", "common", 90),
    item("sound_marimba_go", "Marimba Gỗ Ấm", "sound_packs", "common", 100),
    item("sound_chuong_gio_tre", "Chuông Gió Tre Làng", "sound_packs", "common", 110),
    item("sound_kalimba_go_rung", "Kalimba Rừng Xanh", "sound_packs", "common", 120),
    item("sound_suoi_chay_nhe", "Suối Nguồn Róc Rách", "sound_packs", "common", 130),
    item("sound_but_bi_click", "Cò Bút Bi Tách Tách", "sound_packs", "common", 140),
    item("sound_sao_truc_chieu", "Sáo Trúc Chiều Quê", "sound_packs", "common", 150),
    item("sound_bong_bong_xanh", "Bong Bóng Vỡ Nhẹ", "sound_packs", "common", 160),
    item("sound_dan_harp_sang", "Đàn Hạc Ban Mai", "sound_packs", "common", 170),
    item("sound_chuong_thuy_tinh_nho", "Chuông Thủy Tinh Nhỏ", "sound_packs", "common", 180),
    item("sound_pha_le_tinh_khiet", "Pha Lê Tinh Khiết", "sound_packs", "rare", 230),
    item("sound_chiptune_8bit", "Chiptune 8-Bit Cổ Điển", "sound_packs", "rare", 250),
    item("sound_arcade_xu_vang", "Arcade Xu Vàng", "sound_packs", "rare", 270),
    item("sound_koto_nhat_ban", "Đàn Koto Nhật Bản", "sound_packs", "rare", 290),
    item("sound_scifi_bang_dieu_khien", "Bảng Điều Khiển Khoa Học", "sound_packs", "rare", 310),
    item("sound_trong_taiko", "Trống Taiko Hào Hùng", "sound_packs", "rare", 330),
    item("sound_chuong_gio_bac", "Chuông Gió Bạc Lấp Lánh", "sound_packs", "rare", 350),
    item("sound_piano_hoa_tau", "Đại Dương Cầm Hòa Tấu", "sound_packs", "rare", 370),
    item("sound_synth_lofi_mua", "Synth Lo-Fi Đêm Mưa", "sound_packs", "rare", 390),
    item("sound_phim_co_holy_panda", "Phím Cơ Holy Panda", "sound_packs", "rare", 410),
    item("sound_laser_nhanh", "Tia Laser Tương Lai", "sound_packs", "rare", 430),
    item("sound_phao_hoa_tet", "Pháo Hoa Đêm Hội", "sound_packs", "rare", 450),
    item("sound_marimba_nhiet_doi", "Marimba Nhiệt Đới", "sound_packs", "rare", 470),
    item("sound_dan_tranh_que", "Đàn Tranh Cổ Điển", "sound_packs", "rare", 490),
    item("sound_cyberpunk_neon_synth", "Cyberpunk Neon Synth", "sound_packs", "epic", 640),
    item("sound_pha_le_cuc_quang", "Pha Lê Cực Quang", "sound_packs", "epic", 700),
    item("sound_chiptune_16bit_hero", "Chiptune 16-Bit Anh Hùng", "sound_packs", "epic", 760),
    item("sound_kalimba_tinh_van", "Kalimba Tinh Vân", "sound_packs", "epic", 820),
    item("sound_scifi_luong_tu", "Cộng Hưởng Lượng Tử", "sound_packs", "epic", 880),
    item("sound_chuong_chua_tinh_tam", "Chuông Đồng Tĩnh Tâm", "sound_packs", "epic", 940),
    item("sound_harp_thien_duong", "Đàn Hạc Thiên Đường", "sound_packs", "epic", 1000),
    item("sound_laser_plasma", "Súng Plasma Điện Quang", "sound_packs", "epic", 1060),
    item("sound_phim_co_gasket_custom", "Bàn Phím Custom Gasket", "sound_packs", "epic", 1120),
    item("sound_nuoc_pha_le_ngam", "Suối Pha Lê Hang Ngọc", "sound_packs", "epic", 1180),
    item("sound_vu_tru_ngan_ha", "Hòa Âm Ngân Hà", "sound_packs", "legendary", 1350),
    item("sound_kim_cuong_hoang_gia", "Chuông Kim Cương Hoàng Gia", "sound_packs", "legendary", 1450),
    item("sound_synthwave_80s", "Synthwave Thập Niên 80", "sound_packs", "legendary", 1550),
    item("sound_phao_hoa_giao_thua", "Đại Tiệc Pháo Hoa", "sound_packs", "legendary", 1650),
    item("sound_trong_chien_thang", "Khải Hoàn Ca Trống Hội", "sound_packs", "legendary", 1750),
    item("sound_sao_ngoc_tien_canh", "Sáo Ngọc Tiên Cảnh", "sound_packs", "legendary", 1850),
    item("sound_arcade_sieu_cap", "Arcade Siêu Cấp Vàng", "sound_packs", "legendary", 1950),
    item("sound_piano_anh_sao", "Dương Cầm Ánh Sao", "sound_packs", "legendary", 2050),
    item("sound_giao_huong_thien_ha", "Giao Hưởng Thiên Hà", "sound_packs", "mythic", 2250),
    item("sound_anh_sang_khoi_nguyen", "Âm Vang Khởi Nguyên", "sound_packs", "mythic", 2350),
    item("sound_luong_tu_sieu_viet", "Cộng Hưởng Siêu Việt", "sound_packs", "mythic", 2450),
    item("sound_meta_toi_thuong", "Thanh Âm MetaLearn Tối Thượng", "sound_packs", "mythic", 2500),
    item("bg_luoi_suong_mai", "Lưới Sương Mai", "backgrounds", "common", 0),
    item("bg_dom_dom_cat_tien", "Đom Đóm Đại Ngàn", "backgrounds", "common", 0),
    item("bg_song_bien_em", "Sóng Biển Êm Đềm", "backgrounds", "common", 0),
    item("bg_bong_bong_xanh", "Bong Bóng Đại Dương", "backgrounds", "common", 70),
    item("bg_tuyet_dau_mua", "Tuyết Đầu Mùa", "backgrounds", "common", 80),
    item("bg_hoa_dao_xuan", "Cánh Đào Mùa Xuân", "backgrounds", "common", 90),
    item("bg_luoi_ho_phach", "Nắng Chiều Hổ Phách", "backgrounds", "common", 100),
    item("bg_sao_dem_yen", "Bầu Trời Sao Yên Bình", "backgrounds", "common", 110),
    item("bg_to_ong_toi_gian", "Lưới Tổ Ong Học Thuật", "backgrounds", "common", 120),
    item("bg_tan_lua_am", "Tàn Lửa Ấm Áp", "backgrounds", "common", 130),
    item("bg_song_bac_ha", "Sóng Bạc Hà Mát Lành", "backgrounds", "common", 140),
    item("bg_luoi_oai_huong", "Sắc Oải Hương Dịu", "backgrounds", "common", 150),
    item("bg_bong_bong_hong", "Bong Bóng Sắc Đào", "backgrounds", "common", 160),
    item("bg_mang_no_ron_nho", "Mạng Kết Nối Tri Thức", "backgrounds", "common", 170),
    item("bg_lang_kinh_suong", "Lăng Kính Sương Mờ", "backgrounds", "common", 180),
    item("bg_dom_dom_vang", "Đom Đóm Đêm Hè", "backgrounds", "common", 190),
    item("bg_cuc_quang_bac_au", "Cực Quang Bắc Âu", "backgrounds", "rare", 240),
    item("bg_mua_sao_bang_lam", "Mưa Sao Băng Lam", "backgrounds", "rare", 260),
    item("bg_ma_tran_xanh", "Dòng Chảy Mã Số", "backgrounds", "rare", 280),
    item("bg_luoi_synth_tim", "Lưới Synthwave Cổ Điển", "backgrounds", "rare", 300),
    item("bg_hoa_anh_dao_kyoto", "Vườn Anh Đào Kyoto", "backgrounds", "rare", 320),
    item("bg_tuyet_giang_sinh", "Đêm Tuyết Giáng Sinh", "backgrounds", "rare", 340),
    item("bg_tinh_van_cham", "Tinh Vân Chàm Sâu", "backgrounds", "rare", 360),
    item("bg_mang_tri_tue_ai", "Mạng Lưới Trí Tuệ", "backgrounds", "rare", 380),
    item("bg_to_ong_neon", "Tổ Ong Ánh Điện", "backgrounds", "rare", 400),
    item("bg_tan_lua_phuong_hoang", "Tàn Lửa Phượng Hoàng", "backgrounds", "rare", 420),
    item("bg_sao_vu_tru_sau", "Hành Trình Không Gian", "backgrounds", "rare", 440),
    item("bg_song_hoang_hon", "Sóng Biển Hoàng Hôn", "backgrounds", "rare", 460),
    item("bg_lang_kinh_thach_anh", "Lăng Kính Thạch Anh", "backgrounds", "rare", 480),
    item("bg_dom_dom_ngoc", "Rừng Đom Đóm Ngọc Bích", "backgrounds", "rare", 500),
    item("bg_cuc_quang_tim_ngoc", "Cực Quang Tím Ngọc", "backgrounds", "epic", 660),
    item("bg_mua_sao_bang_vang", "Mưa Sao Băng Hoàng Kim", "backgrounds", "epic", 720),
    item("bg_ma_tran_cyber", "Ma Trận Điện Quang", "backgrounds", "epic", 780),
    item("bg_luoi_cyberpunk_neon", "Đường Chân Trời Cyberpunk", "backgrounds", "epic", 840),
    item("bg_tinh_van_hong_ngoc", "Tinh Vân Hồng Ngọc", "backgrounds", "epic", 900),
    item("bg_mang_luong_tu", "Mạng Sóng Lượng Tử", "backgrounds", "epic", 960),
    item("bg_to_ong_hoang_kim", "Tổ Ong Hoàng Kim", "backgrounds", "epic", 1020),
    item("bg_lang_kinh_cau_vong", "Lăng Kính Cầu Vồng", "backgrounds", "epic", 1080),
    item("bg_bong_bong_ngan_ha", "Bong Bóng Ngân Hà", "backgrounds", "epic", 1140),
    item("bg_hoa_mai_tet_viet", "Mưa Hoa Mai Ngày Tết", "backgrounds", "epic", 1200),
    item("bg_thien_ha_xoay", "Thiên Hà Xoáy Vô Tận", "backgrounds", "legendary", 1380),
    item("bg_cuc_quang_hoang_gia", "Cực Quang Hoàng Gia", "backgrounds", "legendary", 1480),
    item("bg_bao_sao_bang", "Đại Mưa Sao Băng", "backgrounds", "legendary", 1580),
    item("bg_hoa_lua_thai_duong", "Bão Lửa Thái Dương", "backgrounds", "legendary", 1680),
    item("bg_sieu_luoi_tuong_lai", "Siêu Lưới Tương Lai", "backgrounds", "legendary", 1780),
    item("bg_sao_sieu_toc", "Bước Nhảy Ánh Sáng", "backgrounds", "legendary", 1880),
    item("bg_song_anh_trang", "Sóng Bạc Đêm Trăng", "backgrounds", "legendary", 1980),
    item("bg_ma_tran_hoang_kim", "Ma Trận Hoàng Kim", "backgrounds", "legendary", 2080),
    item("bg_vu_tru_khoi_nguyen", "Vũ Trụ Khởi Nguyên", "backgrounds", "mythic", 2250),
    item("bg_cuc_quang_vo_cuc", "Cực Quang Vô Cực", "backgrounds", "mythic", 2350),
    item("bg_lang_kinh_thien_ha", "Lăng Kính Thiên Hà", "backgrounds", "mythic", 2450),
    item("bg_tri_tue_toi_thuong", "Mạng Trí Tuệ Tối Thượng", "backgrounds", "mythic", 2500),
    item("task_phao_giay_vui", "Pháo Giấy Chiến Thắng", "task_effects", "common", 0),
    item("task_sao_bung_no", "Bùng Nổ Ánh Sao", "task_effects", "common", 0),
    item("task_song_xung_xanh", "Sóng Lan Tỏa Xanh", "task_effects", "common", 0),
    item("task_dai_ruy_bang_xuan", "Dải Ruy Băng Lễ Hội", "task_effects", "common", 70),
    item("task_phao_hoa_nho", "Pháo Hoa Đêm Hè", "task_effects", "common", 80),
    item("task_mua_xu_dong", "Cơn Mưa Xu Thưởng", "task_effects", "common", 90),
    item("task_buom_xanh_bay", "Đàn Bướm Ngọc Bay", "task_effects", "common", 100),
    item("task_tia_set_xanh", "Tia Sét Phản Xạ", "task_effects", "common", 110),
    item("task_vong_ma_phap_lam", "Vòng Tròn Tri Thức", "task_effects", "common", 120),
    item("task_phao_giay_pastel", "Pháo Giấy Pastel", "task_effects", "common", 130),
    item("task_xoay_la_xanh", "Lốc Xoáy Lá Xanh", "task_effects", "common", 140),
    item("task_vet_chem_lam", "Vệt Sáng Khai Mở", "task_effects", "common", 150),
    item("task_long_vu_vang", "Lông Vũ Ban Mai", "task_effects", "common", 160),
    item("task_sao_bang_nho", "Mưa Sao Băng Nhẹ", "task_effects", "common", 170),
    item("task_vo_pha_le_xanh", "Vỡ Pha Lê Lam", "task_effects", "common", 180),
    item("task_song_xung_ngoc", "Sóng Xung Ngọc Bích", "task_effects", "common", 190),
    item("task_phao_hoa_da_sac", "Pháo Hoa Đa Sắc", "task_effects", "rare", 240),
    item("task_set_dien_tim", "Sấm Sét Điện Quang", "task_effects", "rare", 260),
    item("task_buom_anh_dao", "Bướm Hoa Anh Đào", "task_effects", "rare", 280),
    item("task_mua_xu_hoang_kim", "Mưa Xu Hoàng Kim", "task_effects", "rare", 300),
    item("task_chem_nang_luong_neon", "Nhát Chém Neon", "task_effects", "rare", 320),
    item("task_vong_ma_phap_vang", "Pháp Trận Hoàng Kim", "task_effects", "rare", 340),
    item("task_phao_giay_vang_bac", "Pháo Giấy Vàng Bạc", "task_effects", "rare", 360),
    item("task_long_phuong_do", "Lông Phượng Hoàng Lửa", "task_effects", "rare", 380),
    item("task_xoay_ngan_ha", "Vòng Xoáy Ngân Hà", "task_effects", "rare", 400),
    item("task_ruy_bang_cau_vong", "Ruy Băng Cầu Vồng", "task_effects", "rare", 420),
    item("task_mua_sao_bang_ngoc", "Mưa Sao Băng Ngọc Bích", "task_effects", "rare", 440),
    item("task_vo_lang_kinh_tim", "Vỡ Lăng Kính Thạch Anh", "task_effects", "rare", 460),
    item("task_sao_sieu_tan_tinh", "Siêu Tân Tinh Lam", "task_effects", "rare", 480),
    item("task_song_xung_hong_ngoc", "Sóng Xung Hồng Ngọc", "task_effects", "rare", 500),
    item("task_dai_phao_hoa_tet", "Đại Pháo Hoa Giao Thừa", "task_effects", "epic", 660),
    item("task_loi_dinh_chien_than", "Lôi Đình Chiến Thần", "task_effects", "epic", 720),
    item("task_vu_dieu_buom_cuc_quang", "Vũ Điệu Bướm Cực Quang", "task_effects", "epic", 780),
    item("task_kho_bau_xu_vang", "Bùng Nổ Kho Báu Xu", "task_effects", "epic", 840),
    item("task_nhat_chem_luong_tu", "Nhát Chém Lượng Tử", "task_effects", "epic", 900),
    item("task_phap_tran_thien_van", "Pháp Trận Thiên Văn", "task_effects", "epic", 960),
    item("task_phuong_hoang_tai_sinh", "Phượng Hoàng Tái Sinh", "task_effects", "epic", 1020),
    item("task_con_loc_cuc_quang", "Cơn Lốc Cực Quang", "task_effects", "epic", 1080),
    item("task_mua_thien_thach_tim", "Mưa Thiên Thạch Tím", "task_effects", "epic", 1140),
    item("task_vo_kim_cuong_da_sac", "Vỡ Kim Cương Đa Sắc", "task_effects", "epic", 1200),
    item("task_le_hoi_anh_sang", "Đại Lễ Hội Ánh Sáng", "task_effects", "legendary", 1380),
    item("task_sieu_tan_tinh_hoang_kim", "Siêu Tân Tinh Hoàng Kim", "task_effects", "legendary", 1480),
    item("task_thien_loi_cuong_bao", "Thiên Lôi Cuồng Bạo", "task_effects", "legendary", 1580),
    item("task_long_khai_thien_ha", "Nhát Chém Long Vương", "task_effects", "legendary", 1680),
    item("task_phap_tran_de_vuong", "Pháp Trận Đế Vương", "task_effects", "legendary", 1780),
    item("task_mua_sao_bang_thien_ha", "Thác Sao Băng Thiên Hà", "task_effects", "legendary", 1880),
    item("task_xoay_lo_den_anh_sao", "Vòng Xoáy Vũ Trụ", "task_effects", "legendary", 1980),
    item("task_hoan_ca_kim_tuyen", "Hoan Ca Kim Tuyến Đỉnh Cao", "task_effects", "legendary", 2080),
    item("task_khai_nguyen_vu_tru", "Vụ Nổ Khởi Nguyên", "task_effects", "mythic", 2250),
    item("task_phuong_hoang_thien_ha", "Phượng Hoàng Thiên Hà", "task_effects", "mythic", 2350),
    item("task_lang_kinh_vo_cuc", "Vỡ Lăng Kính Vô Cực", "task_effects", "mythic", 2450),
    item("task_khai_hoan_meta_toi_thuong", "Khải Hoàn MetaLearn Tối Thượng", "task_effects", "mythic", 2500),
    item("trail_bui_sao_xanh", "Bụi Sao Thanh Lịch", "cursor_trails", "common", 0),
    item("trail_dai_lua_lam", "Dải Lụa Lam Ngọc", "cursor_trails", "common", 0),
    item("trail_bong_bong_nhe", "Bong Bóng Sương Mai", "cursor_trails", "common", 0),
    item("trail_canh_dao_nhe", "Cánh Đào Bay Nhẹ", "cursor_trails", "common", 60),
    item("trail_muc_but_may", "Nét Mực Bút Máy", "cursor_trails", "common", 70),
    item("trail_la_rung_cat_tien", "Hạt Nắng Rừng Xanh", "cursor_trails", "common", 80),
    item("trail_khoi_trang_em", "Làn Khói Mây Nhẹ", "cursor_trails", "common", 90),
    item("trail_pixel_xanh_ngoc", "Điểm Ảnh Cổ Điển", "cursor_trails", "common", 100),
    item("trail_tia_sang_vang", "Tia Lấp Lánh Vàng", "cursor_trails", "common", 110),
    item("trail_vong_song_bac", "Vòng Sóng Bạc Mảnh", "cursor_trails", "common", 120),
    item("trail_sao_choi_xanh", "Sao Chổi Lam Nhỏ", "cursor_trails", "common", 130),
    item("trail_long_vu_trang", "Lông Vũ Mây Trắng", "cursor_trails", "common", 140),
    item("trail_so_nhi_phan_xanh", "Chuỗi Nhị Phân Xanh", "cursor_trails", "common", 150),
    item("trail_bong_bong_dao", "Bong Bóng Hồng Đào", "cursor_trails", "common", 160),
    item("trail_muc_thu_phap", "Mực Thư Pháp Đen Vàng", "cursor_trails", "common", 170),
    item("trail_lang_kinh_suong", "Lăng Kính Sương Bạc", "cursor_trails", "common", 180),
    item("trail_dai_lua_neon", "Dải Lụa Neon Lam Hồng", "cursor_trails", "rare", 230),
    item("trail_plasma_tim", "Dòng Plasma Thạch Anh", "cursor_trails", "rare", 250),
    item("trail_sao_choi_vang", "Sao Chổi Hoàng Kim", "cursor_trails", "rare", 270),
    item("trail_hoa_anh_dao_bay", "Mưa Cánh Anh Đào", "cursor_trails", "rare", 290),
    item("trail_pixel_arcade", "Điểm Ảnh Arcade 8-Bit", "cursor_trails", "rare", 310),
    item("trail_so_nhi_phan_cyber", "Mã Nguồn Điện Quang", "cursor_trails", "rare", 330),
    item("trail_bui_tien_ngoc", "Bụi Tiên Lục Bảo", "cursor_trails", "rare", 350),
    item("trail_khoi_tim_huyen_bi", "Làn Khói Tím Huyền Bí", "cursor_trails", "rare", 370),
    item("trail_vong_nang_luong", "Vòng Năng Lượng Xanh", "cursor_trails", "rare", 390),
    item("trail_long_vu_phuong_hoang", "Lông Vũ Phượng Hoàng", "cursor_trails", "rare", 410),
    item("trail_lang_kinh_ruby", "Mảnh Lăng Kính Ruby", "cursor_trails", "rare", 430),
    item("trail_bong_bong_cau_vong", "Bong Bóng Xà Phòng", "cursor_trails", "rare", 450),
    item("trail_muc_ngan_ha", "Mực Ngân Hà Lấp Lánh", "cursor_trails", "rare", 470),
    item("trail_bui_tuyet_bang", "Bụi Tinh Thể Băng", "cursor_trails", "rare", 490),
    item("trail_dai_lua_cuc_quang", "Dải Lụa Cực Quang", "cursor_trails", "epic", 650),
    item("trail_plasma_cyberpunk", "Dòng Plasma Cyberpunk", "cursor_trails", "epic", 710),
    item("trail_sao_choi_tinh_van", "Sao Chổi Tinh Vân", "cursor_trails", "epic", 770),
    item("trail_canh_mai_hoang_kim", "Cánh Mai Vàng May Mắn", "cursor_trails", "epic", 830),
    item("trail_lang_kinh_cuc_quang", "Lăng Kính Cực Quang", "cursor_trails", "epic", 890),
    item("trail_sao_lap_lanh_hoang_gia", "Bụi Sao Hoàng Gia", "cursor_trails", "epic", 950),
    item("trail_long_vu_thien_than", "Lông Vũ Thiên Thần", "cursor_trails", "epic", 1010),
    item("trail_vong_xoay_luong_tu", "Vòng Sóng Lượng Tử", "cursor_trails", "epic", 1070),
    item("trail_khoi_lua_rong", "Khói Lửa Long Vương", "cursor_trails", "epic", 1130),
    item("trail_pixel_hoang_kim", "Điểm Ảnh Hoàng Kim", "cursor_trails", "epic", 1190),
    item("trail_sao_bang_thien_ha", "Sao Chổi Thiên Hà", "cursor_trails", "legendary", 1380),
    item("trail_dai_lua_thai_duong", "Dải Lụa Thái Dương", "cursor_trails", "legendary", 1480),
    item("trail_plasma_sieu_toc", "Tia Plasma Siêu Tốc", "cursor_trails", "legendary", 1580),
    item("trail_lang_kinh_kim_cuong", "Vệt Kim Cương Đa Diện", "cursor_trails", "legendary", 1680),
    item("trail_bui_sao_de_vuong", "Bụi Sao Đế Vương", "cursor_trails", "legendary", 1780),
    item("trail_long_vu_cuc_quang", "Lông Vũ Cực Quang", "cursor_trails", "legendary", 1880),
    item("trail_nhi_phan_hoang_kim", "Dòng Mã Hoàng Kim", "cursor_trails", "legendary", 1980),
    item("trail_bong_bong_tinh_cau", "Tinh Cầu Vũ Trụ", "cursor_trails", "legendary", 2080),
    item("trail_dai_lua_vo_cuc", "Dải Lụa Vô Cực", "cursor_trails", "mythic", 2250),
    item("trail_plasma_khoi_nguyen", "Dòng Chảy Khởi Nguyên", "cursor_trails", "mythic", 2350),
    item("trail_sao_thien_ha_toi_thuong", "Mưa Sao Thần Thoại", "cursor_trails", "mythic", 2450),
    item("trail_long_phuong_meta", "Cánh Sáng MetaLearn Tối Thượng", "cursor_trails", "mythic", 2500),
    item("click_vong_song_xanh", "Sóng Chạm Thanh Lịch", "click_effects", "common", 0),
    item("click_radar_nhe", "Tín Hiệu Radar Nhẹ", "click_effects", "common", 0),
    item("click_canh_hoa_dao", "Cánh Hoa Nở Khẽ", "click_effects", "common", 0),
    item("click_giay_mau_vui", "Pháo Giấy Tí Hon", "click_effects", "common", 60),
    item("click_song_am_bac_ha", "Sóng Âm Bạc Hà", "click_effects", "common", 70),
    item("click_giot_muc_xanh", "Giọt Mực Học Đường", "click_effects", "common", 80),
    item("click_trai_tim_hong", "Nhịp Tim Dịu Dàng", "click_effects", "common", 90),
    item("click_pha_le_nho", "Tia Pha Lê Mảnh", "click_effects", "common", 100),
    item("click_sen_no_nhe", "Búp Sen Khai Nở", "click_effects", "common", 110),
    item("click_luc_giac_so", "Xung Lục Giác Số", "click_effects", "common", 120),
    item("click_tia_lua_nho", "Tia Lửa Ấm Áp", "click_effects", "common", 130),
    item("click_tia_set_ngan", "Tia Chớp Tức Thì", "click_effects", "common", 140),
    item("click_nhieu_so_nhe", "Nhiễu Số Tinh Tế", "click_effects", "common", 150),
    item("click_nova_xanh_ngoc", "Điểm Sáng Ngọc Bích", "click_effects", "common", 160),
    item("click_vong_ho_phach", "Vòng Hổ Phách Ấm", "click_effects", "common", 170),
    item("click_radar_cat_tien", "Radar Rừng Xanh", "click_effects", "common", 180),
    item("click_pha_le_thach_anh", "Nổ Pha Lê Thạch Anh", "click_effects", "rare", 230),
    item("click_set_neon_lam", "Sét Neon Điện Quang", "click_effects", "rare", 250),
    item("click_hoa_anh_dao_ro", "Bung Cánh Anh Đào", "click_effects", "rare", 270),
    item("click_sen_ngoc_hoang_hon", "Hoa Sen Hoàng Hôn", "click_effects", "rare", 290),
    item("click_luc_giac_cyber", "Lục Giác Điện Tử", "click_effects", "rare", 310),
    item("click_trai_tim_ruby", "Bùng Nổ Trái Tim Ruby", "click_effects", "rare", 330),
    item("click_tia_lua_phuong_hoang", "Tia Lửa Phượng Hoàng", "click_effects", "rare", 350),
    item("click_song_am_synth", "Sóng Âm Synthwave", "click_effects", "rare", 370),
    item("click_glitch_neon", "Xung Glitch Neon", "click_effects", "rare", 390),
    item("click_nova_thai_duong", "Chớp Thái Dương", "click_effects", "rare", 410),
    item("click_giay_mau_hoang_kim", "Kim Tuyến Vàng Bạc", "click_effects", "rare", 430),
    item("click_muc_thuy_mac", "Loang Mực Thủy Mặc", "click_effects", "rare", 450),
    item("click_radar_tinh_van", "Radar Tinh Vân", "click_effects", "rare", 470),
    item("click_vong_cuc_quang", "Vòng Năng Lượng Cực Quang", "click_effects", "rare", 490),
    item("click_nova_ngan_ha", "Siêu Tân Tinh Tí Hon", "click_effects", "epic", 660),
    item("click_set_loi_dinh", "Lôi Đình Tức Thời", "click_effects", "epic", 720),
    item("click_sen_pha_le_ngoc", "Sen Pha Lê Ngọc Bích", "click_effects", "epic", 780),
    item("click_pha_le_cau_vong", "Vỡ Pha Lê Cầu Vồng", "click_effects", "epic", 840),
    item("click_hex_luong_tu", "Xung Lục Giác Lượng Tử", "click_effects", "epic", 900),
    item("click_canh_mai_vang", "Bung Hoa Mai Tết", "click_effects", "epic", 960),
    item("click_glitch_luong_tu", "Đứt Gãy Lượng Tử", "click_effects", "epic", 1020),
    item("click_lua_long_vuong", "Tia Lửa Long Vương", "click_effects", "epic", 1080),
    item("click_song_am_cuc_quang", "Sóng Âm Cực Quang", "click_effects", "epic", 1140),
    item("click_muc_tinh_tu", "Giọt Mực Tinh Tú", "click_effects", "epic", 1200),
    item("click_nova_hoang_kim", "Vụ Nổ Hoàng Kim", "click_effects", "legendary", 1380),
    item("click_set_thien_ha", "Thiên Lôi Ngân Hà", "click_effects", "legendary", 1480),
    item("click_kim_cuong_thien_dinh", "Bung Kim Cương Thiên Đỉnh", "click_effects", "legendary", 1580),
    item("click_sen_hoang_gia", "Liên Hoa Hoàng Gia", "click_effects", "legendary", 1680),
    item("click_vong_thai_duong", "Vòng Năng Lượng Thái Dương", "click_effects", "legendary", 1780),
    item("click_radar_vu_tru", "Quét Radar Vũ Trụ", "click_effects", "legendary", 1880),
    item("click_trai_tim_thien_than", "Trái Tim Ánh Sao", "click_effects", "legendary", 1980),
    item("click_phao_giay_de_vuong", "Pháo Giấy Đế Vương", "click_effects", "legendary", 2080),
    item("click_nova_khoi_nguyen", "Chạm Khởi Nguyên Vũ Trụ", "click_effects", "mythic", 2250),
    item("click_hex_vo_cuc", "Ấn Lục Giác Vô Cực", "click_effects", "mythic", 2350),
    item("click_pha_le_thien_ha", "Lăng Kính Thiên Hà", "click_effects", "mythic", 2450),
    item("click_meta_toi_thuong", "Xung Chạm MetaLearn Tối Thượng", "click_effects", "mythic", 2500),
    item("avatar_hoc_gia_lam", "Học Giả Sắc Lam", "avatars", "common", 0),
    item("avatar_chibi_nang_dong", "Chibi Năng Động", "avatars", "common", 0),
    item("avatar_hinh_hoc_tinh_te", "Pha Lê Tối Giản", "avatars", "common", 0),
    item("avatar_hoc_gia_tra_sua", "Thư Sinh Ấm Áp", "avatars", "common", 70),
    item("avatar_chibi_hoa_dao", "Chibi Hoa Đào", "avatars", "common", 80),
    item("avatar_linh_vat_cu_meo", "Cú Mèo Tri Thức", "avatars", "common", 90),
    item("avatar_linh_vat_cao_xanh", "Cáo Nhỏ Nhanh Nhạy", "avatars", "common", 100),
    item("avatar_pixel_tan_binh", "Tân Binh Pixel", "avatars", "common", 110),
    item("avatar_hinh_hoc_ho_phach", "Khối Lăng Kính Vàng", "avatars", "common", 120),
    item("avatar_phi_hanh_gia_tap_su", "Phi Hành Gia Tập Sự", "avatars", "common", 130),
    item("avatar_chibi_bac_ha", "Chibi Bạc Hà", "avatars", "common", 140),
    item("avatar_hoc_gia_van_hoc", "Nhà Văn Trẻ", "avatars", "common", 150),
    item("avatar_pixel_lap_trinh", "Lập Trình Viên Pixel", "avatars", "common", 160),
    item("avatar_linh_vat_meo_may", "Mèo Trắng Thư Viện", "avatars", "common", 170),
    item("avatar_neon_song_lam", "Trừu Tượng Sóng Lam", "avatars", "common", 180),
    item("avatar_mecha_trinh_sat", "Robot Trinh Sát Nhỏ", "avatars", "common", 190),
    item("avatar_cyber_hacker_lam", "Hacker Ánh Lam", "avatars", "rare", 240),
    item("avatar_phi_hanh_gia_ngan_ha", "Phi Hành Gia Ngân Hà", "avatars", "rare", 260),
    item("avatar_chibi_phap_su", "Chibi Pháp Sư Nhỏ", "avatars", "rare", 280),
    item("avatar_mecha_ho_ve", "Mecha Hộ Vệ Lam", "avatars", "rare", 300),
    item("avatar_linh_vat_rong_con", "Tiểu Long Ngọc Bích", "avatars", "rare", 320),
    item("avatar_hoc_gia_thien_van", "Nhà Thiên Văn Trẻ", "avatars", "rare", 340),
    item("avatar_pixel_hiep_si", "Hiệp Sĩ Pixel", "avatars", "rare", 360),
    item("avatar_neon_hoa_sen", "Sen Neon Nghệ Thuật", "avatars", "rare", 380),
    item("avatar_hinh_hoc_kim_cuong", "Đa Diện Kim Cương", "avatars", "rare", 400),
    item("avatar_cyber_nhac_si", "DJ Cyberpunk Đêm", "avatars", "rare", 420),
    item("avatar_linh_vat_tho_trang", "Thỏ Ngọc Đêm Trăng", "avatars", "rare", 440),
    item("avatar_than_thoai_tien_phong", "Kỵ Sĩ Nguyệt Quế", "avatars", "rare", 460),
    item("avatar_mecha_anh_duong", "Chiến Cơ Thái Dương", "avatars", "rare", 480),
    item("avatar_phi_hanh_gia_anh_dao", "Phi Hành Gia Anh Đào", "avatars", "rare", 500),
    item("avatar_cyber_samurai", "Kiếm Khách Cyberpunk", "avatars", "epic", 660),
    item("avatar_than_thoai_phuong_hoang", "Sứ Giả Phượng Hoàng", "avatars", "epic", 720),
    item("avatar_mecha_luong_tu", "Mecha Lượng Tử", "avatars", "epic", 780),
    item("avatar_phi_hanh_gia_hoang_kim", "Chỉ Huy Vũ Trụ Vàng", "avatars", "epic", 840),
    item("avatar_chibi_hoang_tu", "Hoàng Tử Chibi", "avatars", "epic", 900),
    item("avatar_neon_cuc_quang", "Thực Thể Cực Quang", "avatars", "epic", 960),
    item("avatar_linh_vat_ky_lan", "Kỳ Lân Ánh Sao", "avatars", "epic", 1020),
    item("avatar_hoc_gia_hoang_gia", "Đại Học Giả Hoàng Gia", "avatars", "epic", 1080),
    item("avatar_pixel_phap_su_sao", "Pháp Sư Sao Pixel", "avatars", "epic", 1140),
    item("avatar_hinh_hoc_ngan_ha", "Lõi Tinh Vân Đa Giác", "avatars", "epic", 1200),
    item("avatar_long_vuong_hoang_kim", "Long Vương Hoàng Kim", "avatars", "legendary", 1380),
    item("avatar_thien_than_anh_sang", "Thiên Thần Ánh Sáng", "avatars", "legendary", 1480),
    item("avatar_cyber_nu_hoang", "Nữ Hoàng Điện Quang", "avatars", "legendary", 1580),
    item("avatar_mecha_sieu_chien_binh", "Siêu Chiến Cơ Thiên Hà", "avatars", "legendary", 1680),
    item("avatar_du_hanh_thoi_gian", "Người Du Hành Thời Gian", "avatars", "legendary", 1780),
    item("avatar_linh_vat_phuong_hoang", "Linh Điểu Bất Tử", "avatars", "legendary", 1880),
    item("avatar_neon_than_so", "Tinh Linh Quang Phổ", "avatars", "legendary", 1980),
    item("avatar_hoc_gia_huyen_thoai", "Hiền Triết Huyền Thoại", "avatars", "legendary", 2080),
    item("avatar_thuong_ton_vu_tru", "Thượng Tôn Vũ Trụ", "avatars", "mythic", 2250),
    item("avatar_kien_truc_su_vo_cuc", "Kiến Trúc Sư Vô Cực", "avatars", "mythic", 2350),
    item("avatar_tinh_the_khoi_nguyen", "Tinh Thể Khởi Nguyên", "avatars", "mythic", 2450),
    item("avatar_hoang_gia_meta_toi_thuong", "Biểu Tượng MetaLearn Tối Thượng", "avatars", "mythic", 2500),
    item("frame_vong_lam_tinh_gon", "Vòng Lam Tinh Gọn", "avatar_frames", "common", 0),
    item("frame_la_cat_tien", "Hào Quang Rừng Xanh", "avatar_frames", "common", 0),
    item("frame_anh_dao_nhe", "Vòng Hoa Anh Đào Nhẹ", "avatar_frames", "common", 0),
    item("frame_nhip_tho_ho_phach", "Nhịp Thở Hổ Phách", "avatar_frames", "common", 60),
    item("frame_vong_bac_co_dien", "Vòng Bạc Cổ Điển", "avatar_frames", "common", 70),
    item("frame_hat_quy_dao_xanh", "Hạt Quỹ Đạo Xanh", "avatar_frames", "common", 80),
    item("frame_luc_giac_bang", "Khung Lục Giác Băng", "avatar_frames", "common", 90),
    item("frame_dai_cuc_quang_nhe", "Dải Cực Quang Dịu", "avatar_frames", "common", 100),
    item("frame_nhip_tho_oai_huong", "Nhịp Thở Oải Hương", "avatar_frames", "common", 110),
    item("frame_tia_dien_nho", "Tia Điện Nhỏ Lam", "avatar_frames", "common", 120),
    item("frame_hanh_tinh_nho", "Quỹ Đạo Hành Tinh Nhỏ", "avatar_frames", "common", 130),
    item("frame_tinh_van_cham", "Vầng Tinh Vân Chàm", "avatar_frames", "common", 140),
    item("frame_anh_lua_am", "Vương Miện Lửa Nhỏ", "avatar_frames", "common", 150),
    item("frame_hoang_kim_dong", "Viền Đồng Hoàng Gia", "avatar_frames", "common", 160),
    item("frame_ao_anh_lam", "Ảo Ảnh Lam Nhẹ", "avatar_frames", "common", 170),
    item("frame_canh_may_trang", "Đôi Cánh Mây Trắng", "avatar_frames", "common", 180),
    item("frame_vong_nang_luong_neon", "Vòng Năng Lượng Neon", "avatar_frames", "rare", 240),
    item("frame_canh_thien_thanh", "Đôi Cánh Thiên Thanh", "avatar_frames", "rare", 260),
    item("frame_tinh_van_tim_hong", "Hào Quang Tinh Vân", "avatar_frames", "rare", 280),
    item("frame_quy_dao_sao_vang", "Quỹ Đạo Sao Vàng", "avatar_frames", "rare", 300),
    item("frame_hologram_cyber", "Hologram Điện Quang", "avatar_frames", "rare", 320),
    item("frame_hoang_gia_bac_vang", "Khung Hoàng Gia Bạc Vàng", "avatar_frames", "rare", 340),
    item("frame_he_mat_troi", "Hệ Hành Tinh Xoay", "avatar_frames", "rare", 360),
    item("frame_ho_quang_dien", "Hồ Quang Điện Sét", "avatar_frames", "rare", 380),
    item("frame_pha_le_thach_anh", "Lục Giác Thạch Anh", "avatar_frames", "rare", 400),
    item("frame_hoa_anh_dao_kyoto", "Vòng Hoa Anh Đào Kyoto", "avatar_frames", "rare", 420),
    item("frame_vuong_mien_lua_do", "Vương Miện Lửa Đỏ", "avatar_frames", "rare", 440),
    item("frame_cuc_quang_bac_cuc", "Dải Cực Quang Bắc Cực", "avatar_frames", "rare", 460),
    item("frame_nhip_tho_ngoc_bich", "Nhịp Thở Ngọc Bích", "avatar_frames", "rare", 480),
    item("frame_vong_hoa_mai_tet", "Vòng Hoa Mai Mùa Xuân", "avatar_frames", "rare", 500),
    item("frame_canh_phuong_hoang", "Đôi Cánh Phượng Hoàng", "avatar_frames", "epic", 660),
    item("frame_tinh_van_ngan_ha", "Hào Quang Ngân Hà", "avatar_frames", "epic", 720),
    item("frame_ho_quang_luong_tu", "Hồ Quang Lượng Tử", "avatar_frames", "epic", 780),
    item("frame_hoang_kim_de_vuong", "Khung Hoàng Kim Đế Vương", "avatar_frames", "epic", 840),
    item("frame_hanh_tinh_ngan_ha", "Quỹ Đạo Ngân Hà", "avatar_frames", "epic", 900),
    item("frame_pha_le_cau_vong", "Lục Giác Cầu Vồng", "avatar_frames", "epic", 960),
    item("frame_hologram_ma_tran", "Hologram Siêu Tốc", "avatar_frames", "epic", 1020),
    item("frame_quy_dao_kim_cuong", "Quỹ Đạo Kim Cương", "avatar_frames", "epic", 1080),
    item("frame_lua_thai_duong", "Vương Miện Thái Dương", "avatar_frames", "epic", 1140),
    item("frame_cuc_quang_tim_ngoc", "Dải Cực Quang Tím Ngọc", "avatar_frames", "epic", 1200),
    item("frame_canh_thien_than_hoang_kim", "Đôi Cánh Hoàng Kim", "avatar_frames", "legendary", 1380),
    item("frame_vong_thai_duong_than", "Vòng Năng Lượng Mặt Trời", "avatar_frames", "legendary", 1480),
    item("frame_thien_ha_xoay_vinh_cuu", "Tinh Vân Vĩnh Cửu", "avatar_frames", "legendary", 1580),
    item("frame_loi_dinh_toan_nang", "Vòng Lôi Đình Toàn Năng", "avatar_frames", "legendary", 1680),
    item("frame_hoang_de_thien_dinh", "Khung Hoàng Đế Thiên Đỉnh", "avatar_frames", "legendary", 1780),
    item("frame_he_tinh_tu_vu_tru", "Hệ Tinh Tú Vũ Trụ", "avatar_frames", "legendary", 1880),
    item("frame_kim_cuong_bach_kim", "Khung Kim Cương Bạch Kim", "avatar_frames", "legendary", 1980),
    item("frame_phuong_hoang_thien_ha", "Vương Miện Phượng Hoàng", "avatar_frames", "legendary", 2080),
    item("frame_canh_vo_cuc", "Đôi Cánh Vô Cực", "avatar_frames", "mythic", 2250),
    item("frame_cuc_quang_khoi_nguyen", "Vầng Cực Quang Khởi Nguyên", "avatar_frames", "mythic", 2350),
    item("frame_hologram_sieu_viet", "Khung Quang Học Siêu Việt", "avatar_frames", "mythic", 2450),
    item("frame_meta_toi_thuong", "Hào Quang MetaLearn Tối Thượng", "avatar_frames", "mythic", 2500),
    item("theme:light", "Sáng Tinh Khiết", "themes", "common", 0),
    item("theme:dark", "Tối OLED", "themes", "common", 0),
    item("theme:paper", "Giấy Đọc Sách", "themes", "common", 0),
    item("theme:high-contrast", "Tương Phản Cao", "themes", "common", 0),
    item("theme:cattien", "Rừng Nhiệt Đới — Đại ngàn Cát Tiên", "themes", "common", 0),
    item("theme:ocean", "Đại Dương Sâu", "themes", "common", 0),
    item("theme:bento-pastel", "Bento Pastel", "themes", "rare", 200),
    item("theme:glass-ice", "Glassmorphism Băng Giá", "themes", "rare", 250),
    item("theme:nord", "Nord Bắc Âu", "themes", "rare", 300),
    item("theme:tet", "Tết Nguyên Đán", "themes", "rare", 300),
    item("theme:xmas", "Giáng Sinh Tuyết Rơi", "themes", "rare", 300),
    item("theme:sakura", "Hoa Anh Đào Mùa Xuân", "themes", "rare", 300),
    item("theme:tokyo-night", "Tokyo Night", "themes", "epic", 350),
    item("theme:dracula", "Dracula", "themes", "epic", 350),
    item("theme:catppuccin", "Catppuccin Mocha", "themes", "epic", 350),
    item("theme:mid-autumn", "Trung Thu Đêm Trăng", "themes", "epic", 350),
    item("theme:synthwave", "Synthwave 80s", "themes", "epic", 400),
    item("theme:cyberpunk", "Cyberpunk Neon", "themes", "legendary", 450),
    item("theme:nebula", "Vũ Trụ Tinh Vân", "themes", "legendary", 500),
    item("theme:eclipse", "Nhật Thực Vàng Đen", "themes", "mythic", 600),
    item("banner_binh_minh_hoc_thuat", "Bình Minh Học Thuật", "banners", "common", 0),
    item("banner_giay_note_toi_gian", "Giấy Ghi Chú Tối Giản", "banners", "common", 0),
    item("banner_song_bien_xanh", "Sóng Biển Xanh", "banners", "common", 120),
    item("banner_thu_vien_co_dien", "Thư Viện Cổ Điển", "banners", "common", 150),
    item("banner_mua_hoa_anh_dao", "Mưa Hoa Anh Đào", "banners", "rare", 280),
    item("banner_cuc_quang_phuong_bac", "Cực Quang Phương Bắc", "banners", "rare", 320),
    item("banner_luoi_cyber_neon", "Lưới Cyber Neon", "banners", "rare", 360),
    item("banner_dai_ngan_cat_tien", "Đại Ngàn Cát Tiên", "banners", "epic", 650),
    item("banner_tinh_van_ngan_ha", "Tinh Vân Ngân Hà", "banners", "epic", 780),
    item("banner_nhat_thuc_hoang_kim", "Nhật Thực Hoàng Kim", "banners", "legendary", 1350),
    item("banner_phuong_hoang_tri_thuc", "Phượng Hoàng Tri Thức", "banners", "legendary", 1600),
    item("banner_thien_ha_vo_cuc", "Thiên Hà Vô Cực", "banners", "mythic", 2400),
    item("bubble_tinh_gian_xanh", "Tinh Giản Xanh", "chat_bubbles", "common", 0),
    item("bubble_giay_kraft_am", "Giấy Kraft Ấm", "chat_bubbles", "common", 0),
    item("bubble_bac_ha_mat", "Bạc Hà Mát", "chat_bubbles", "common", 100),
    item("bubble_pastel_oai_huong", "Pastel Oải Hương", "chat_bubbles", "common", 140),
    item("bubble_kinh_bang_gia", "Kính Băng Giá", "chat_bubbles", "rare", 260),
    item("bubble_vien_neon_xanh", "Viền Neon Xanh", "chat_bubbles", "rare", 320),
    item("bubble_hoa_dao_xuan", "Hoa Đào Xuân", "chat_bubbles", "rare", 350),
    item("bubble_synthwave_hoang_hon", "Synthwave Hoàng Hôn", "chat_bubbles", "epic", 620),
    item("bubble_cuc_quang_ngoc", "Cực Quang Ngọc", "chat_bubbles", "epic", 740),
    item("bubble_hoang_gia_vang", "Hoàng Gia Vàng", "chat_bubbles", "legendary", 1250),
    item("bubble_ngan_ha_tim", "Ngân Hà Tím", "chat_bubbles", "legendary", 1500),
    item("bubble_lang_kinh_than_thoai", "Lăng Kính Thần Thoại", "chat_bubbles", "mythic", 2200),
    item("sticker_hoc_tap_co_ban", "Học Tập Cơ Bản", "stickers", "common", 0),
    item("sticker_cam_xuc_vui", "Cảm Xúc Vui", "stickers", "common", 0),
    item("sticker_toan_ly_hoa", "Toán Lý Hóa", "stickers", "common", 150),
    item("sticker_meo_on_thi", "Mèo Ôn Thi", "stickers", "rare", 300),
    item("sticker_cu_dem_tri_thuc", "Cú Đêm Tri Thức", "stickers", "rare", 340),
    item("sticker_cyber_bot", "Cyber Bot", "stickers", "epic", 640),
    item("sticker_le_hoi_viet", "Lễ Hội Việt", "stickers", "epic", 720),
    item("sticker_chien_binh_diem_10", "Chiến Binh Điểm 10", "stickers", "legendary", 1300),
    item("sticker_rong_vang_hoc_gia", "Rồng Vàng Học Giả", "stickers", "legendary", 1550),
    item("sticker_vu_tru_sieu_viet", "Vũ Trụ Siêu Việt", "stickers", "mythic", 2300),
    item("pet_cu_tri_thuc", "Cú Tri Thức", "pets", "common", 0),
    item("pet_meo_sach", "Mèo Sách", "pets", "common", 0),
    item("pet_soc_ghi_chep", "Sóc Ghi Chép", "pets", "common", 180),
    item("pet_cao_bac_cuc", "Cáo Bắc Cực", "pets", "rare", 380),
    item("pet_rua_pha_le", "Rùa Pha Lê", "pets", "rare", 420),
    item("pet_robot_mini", "Robot Mini", "pets", "epic", 780),
    item("pet_ky_lan_sao", "Kỳ Lân Sao", "pets", "epic", 880),
    item("pet_phuong_hoang_lua", "Phượng Hoàng Lửa", "pets", "legendary", 1500),
    item("pet_rong_ngoc_bich", "Rồng Ngọc Bích", "pets", "legendary", 1800),
    item("pet_linh_thu_thien_ha", "Linh Thú Thiên Hà", "pets", "mythic", 2500),
    item("bgm_mua_nhe_cua_so", "Mưa Nhẹ Cửa Sổ", "bgm_packs", "common", 0),
    item("bgm_rung_dem_yen_tinh", "Rừng Đêm Yên Tĩnh", "bgm_packs", "common", 0),
    item("bgm_lofi_hoc_tap", "Lo-Fi Học Tập", "bgm_packs", "common", 0),
    item("bgm_tieng_song_bien", "Tiếng Sóng Biển", "bgm_packs", "common", 120),
    item("bgm_quan_ca_phe_am", "Quán Cà Phê Ấm", "bgm_packs", "common", 160),
    item("bgm_piano_mua_thu", "Piano Mùa Thu", "bgm_packs", "rare", 300),
    item("bgm_chuong_gio_thien", "Chuông Gió Thiền", "bgm_packs", "rare", 340),
    item("bgm_dan_tranh_tinh_tam", "Đàn Tranh Tĩnh Tâm", "bgm_packs", "rare", 380),
    item("bgm_synthwave_dem_khuya", "Synthwave Đêm Khuya", "bgm_packs", "epic", 680),
    item("bgm_cuc_quang_bac_au", "Cực Quang Bắc Âu", "bgm_packs", "epic", 760),
    item("bgm_khong_gian_vu_tru", "Không Gian Vũ Trụ", "bgm_packs", "legendary", 1400),
    item("bgm_giao_huong_vo_cuc", "Giao Hưởng Vô Cực", "bgm_packs", "mythic", 2200),
    item("anim_theme_sao_dem_tinh_lang", "Sao Đêm Tĩnh Lặng", "animated_themes", "common", 0),
    item("anim_theme_cuc_quang_song", "Cực Quang Sóng", "animated_themes", "rare", 360),
    item("anim_theme_hoa_anh_dao_bay", "Hoa Anh Đào Bay", "animated_themes", "epic", 680),
    item("anim_theme_cyber_matrix", "Cyber Matrix", "animated_themes", "epic", 720),
    item("anim_theme_tinh_van_xoay", "Tinh Vân Xoay", "animated_themes", "legendary", 1450),
    item("anim_theme_luong_tu_da_chieu", "Lượng Tử Đa Chiều", "animated_themes", "mythic", 2400),
];

struct CatalogIndex {
    all_items: Vec<CatalogItem>,
    by_key: HashMap<String, usize>,
    free_keys: HashSet<String>,
}

static CATALOG_INDEX: OnceLock<CatalogIndex> = OnceLock::new();

fn index() -> &'static CatalogIndex {
    CATALOG_INDEX.get_or_init(|| {
        let total = LEGACY_CATALOG_ITEMS.len() + PHASE2_EXPANSION_ITEMS.len();
        let mut all_items = Vec::with_capacity(total);
        for leg in LEGACY_CATALOG_ITEMS {
            all_items.push(CatalogItem {
                id: leg.id,
                name: leg.name,
                category: leg.category,
                rarity: leg.rarity,
                price: leg.price,
                free: leg.free,
                mega_group: mega_group_for_category(leg.category),
                engine: default_engine_for_item(leg.category, leg.rarity),
                styles: infer_legacy_styles(leg.id, leg.name),
                description: "",
                glb_path: None,
            });
        }
        all_items.extend_from_slice(PHASE2_EXPANSION_ITEMS);

        let mut by_key = HashMap::with_capacity(all_items.len() + 128);
        let mut free_keys = HashSet::new();
        for (idx, it) in all_items.iter().enumerate() {
            by_key.insert(it.id.to_string(), idx);
            if it.free {
                free_keys.insert(it.id.to_string());
            }
            if let Some(bare) = it.id.strip_prefix("theme:") {
                by_key.insert(bare.to_string(), idx);
                if it.free {
                    free_keys.insert(bare.to_string());
                }
            } else if it.category == "animated_themes" {
                let prefixed = format!("theme:{}", it.id);
                by_key.insert(prefixed.clone(), idx);
                if it.free {
                    free_keys.insert(prefixed);
                }
            }
        }
        // Legacy festive alias maps to theme:tet (paid, never free)
        if let Some(&tet_idx) = by_key.get("theme:tet") {
            by_key.insert("festive".to_string(), tet_idx);
            by_key.insert("theme:festive".to_string(), tet_idx);
        }
        CatalogIndex {
            all_items,
            by_key,
            free_keys,
        }
    })
}

/// Returns all authoritative catalog items (602 legacy + 478 Phase 2 expansion = 1,080 distinct items).
pub fn all_items() -> &'static [CatalogItem] {
    &index().all_items
}

/// Looks up an item in the authoritative catalog (handles both bare theme IDs and `theme:<id>`).
pub fn lookup_item(raw_id: &str) -> Option<&'static CatalogItem> {
    let trimmed = raw_id.trim();
    if trimmed.is_empty() {
        return None;
    }
    let idx = index();
    if let Some(&i) = idx.by_key.get(trimmed) {
        return idx.all_items.get(i);
    }
    let lower = trimmed.to_ascii_lowercase();
    idx.by_key.get(&lower).and_then(|&i| idx.all_items.get(i))
}

pub fn is_free_item(raw_id: &str) -> bool {
    let trimmed = raw_id.trim();
    if trimmed.is_empty() {
        return true;
    }
    let idx = index();
    if idx.free_keys.contains(trimmed) {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    idx.free_keys.contains(&lower)
}

/// Returns all canonical ownership keys stored in `wallet.owned_items` when acquiring an item.
pub fn canonical_ownership_keys(it: &CatalogItem) -> Vec<String> {
    if let Some(bare) = it.id.strip_prefix("theme:") {
        vec![bare.to_string(), it.id.to_string()]
    } else if it.category == "themes" || it.category == "animated_themes" {
        vec![it.id.to_string(), format!("theme:{}", it.id)]
    } else {
        vec![it.id.to_string()]
    }
}

/// Checks whether a requested shop category matches the catalog item's authoritative category.
pub fn category_matches(it: &CatalogItem, requested_category: &str) -> bool {
    let req = requested_category.trim().to_ascii_lowercase();
    if it.category == req {
        return true;
    }
    matches!(
        (it.category, req.as_str()),
        ("themes" | "animated_themes", "theme" | "themes" | "animated_themes")
    )
}

/// Authoritative ownership check used by `PUT /api/economy/equip`, presets, and `sync-outbox`.
/// Empty strings (clearing a slot) and free starter items are always permitted.
/// Paid or unknown items MUST exist in `wallet.owned_items`.
pub fn is_item_owned(owned_items: &[String], raw_id: &str) -> bool {
    let trimmed = raw_id.trim();
    if trimmed.is_empty() || is_free_item(trimmed) {
        return true;
    }
    if owned_items.iter().any(|o| o == trimmed) {
        return true;
    }
    if let Some(it) = lookup_item(trimmed) {
        let keys = canonical_ownership_keys(it);
        return keys
            .iter()
            .any(|k| owned_items.iter().any(|owned| owned == k));
    }
    if let Some(bare) = trimmed.strip_prefix("theme:") {
        owned_items.iter().any(|o| o == bare)
    } else {
        let prefixed = format!("theme:{trimmed}");
        owned_items.iter().any(|o| o == &prefixed)
    }
}

/// Returns all free starter item IDs (themes + cosmetics) for new wallet initialization.
pub fn starter_free_item_ids() -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for it in all_items() {
        if it.free && seen.insert(it.id) {
            out.push(it.id.to_string());
        }
    }
    out
}

#[derive(Debug, Clone, Default)]
pub struct CatalogFilterOptions<'a> {
    pub mega_group: Option<&'a str>,
    pub category: Option<&'a str>,
    pub rarity: Option<&'a str>,
    pub style: Option<&'a str>,
    pub status: Option<&'a str>,
    pub query: Option<&'a str>,
    pub sort: Option<&'a str>,
    pub page: Option<u64>,
    pub limit: Option<u64>,
    pub owned_items: Option<&'a [String]>,
    pub equipped_ids: Option<&'a HashSet<String>>,
}

fn rarity_rank(rarity: &str) -> u8 {
    match rarity {
        "common" => 1,
        "rare" => 2,
        "epic" => 3,
        "legendary" => 4,
        "mythic" | "unique" => 5,
        _ => 0,
    }
}

fn rarity_matches(item_rarity: &str, requested: &str) -> bool {
    if requested == "unique" || requested == "mythic" {
        item_rarity.eq_ignore_ascii_case("mythic") || item_rarity.eq_ignore_ascii_case("unique")
    } else {
        item_rarity.eq_ignore_ascii_case(requested)
    }
}

fn is_equipped_id(equipped_ids: &HashSet<String>, it: &CatalogItem) -> bool {
    if equipped_ids.contains(it.id) {
        return true;
    }
    if let Some(bare) = it.id.strip_prefix("theme:") {
        return equipped_ids.contains(bare);
    }
    false
}

/// Builds the JSON payload for `GET /api/economy/catalog` (backward-compatible unpaginated default).
#[allow(dead_code)]
pub fn build_catalog_payload(category_filter: Option<&str>) -> serde_json::Value {
    build_catalog_payload_filtered(&CatalogFilterOptions {
        category: category_filter,
        ..Default::default()
    })
}

/// Builds the JSON payload for `GET /api/economy/catalog` with mega group, category, rarity,
/// style, ownership status, VN diacritic-insensitive search, sorting, facets, and pagination.
/// Preserves legacy unpaginated behavior when `page` and `limit` are both omitted.
pub fn build_catalog_payload_filtered(opts: &CatalogFilterOptions<'_>) -> serde_json::Value {
    let items = all_items();
    let mega_norm = opts
        .mega_group
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty() && s != "all");

    let filter_norm = opts
        .category
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty() && s != "all");

    let rarity_norm = opts
        .rarity
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty() && s != "all");

    let style_norm = opts
        .style
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty() && s != "all");

    let status_norm = opts
        .status
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty() && s != "all");

    let query_norm = opts
        .query
        .map(normalize_vn)
        .filter(|s| !s.is_empty());

    let mut filtered: Vec<(usize, &CatalogItem)> = items
        .iter()
        .enumerate()
        .filter(|(_, it)| match mega_norm.as_deref() {
            None => true,
            Some(mg) => it.mega_group.eq_ignore_ascii_case(mg),
        })
        .filter(|(_, it)| match filter_norm.as_deref() {
            None => true,
            Some(cat) => category_matches(it, cat),
        })
        .filter(|(_, it)| match rarity_norm.as_deref() {
            None => true,
            Some(r) => rarity_matches(it.rarity, r),
        })
        .filter(|(_, it)| match style_norm.as_deref() {
            None => true,
            Some(st) => it.styles.iter().any(|s| s.eq_ignore_ascii_case(st)),
        })
        .filter(|(_, it)| match status_norm.as_deref() {
            None => true,
            Some("owned") => opts
                .owned_items
                .map(|own| is_item_owned(own, it.id))
                .unwrap_or(it.free),
            Some("unowned") => opts
                .owned_items
                .map(|own| !is_item_owned(own, it.id))
                .unwrap_or(!it.free),
            Some("equipped") => opts
                .equipped_ids
                .map(|eq| is_equipped_id(eq, it))
                .unwrap_or(false),
            _ => true,
        })
        .filter(|(_, it)| match query_norm.as_deref() {
            None => true,
            Some(q) => {
                let name_norm = normalize_vn(it.name);
                let desc_norm = if it.description.is_empty() {
                    String::new()
                } else {
                    normalize_vn(it.description)
                };
                let id_norm = it.id.to_ascii_lowercase();
                name_norm.contains(q)
                    || id_norm.contains(q)
                    || desc_norm.contains(q)
                    || it.category.contains(q)
                    || it.rarity.contains(q)
                    || it.styles.iter().any(|s| s.contains(q))
            }
        })
        .collect();

    if let Some(sort_mode) = opts.sort.map(|s| s.trim().to_ascii_lowercase()) {
        match sort_mode.as_str() {
            "price_asc" => filtered.sort_by(|(_, a), (_, b)| a.price.cmp(&b.price).then_with(|| a.id.cmp(b.id))),
            "price_desc" => filtered.sort_by(|(_, a), (_, b)| b.price.cmp(&a.price).then_with(|| a.id.cmp(b.id))),
            "rarity_desc" | "popular" => filtered.sort_by(|(_, a), (_, b)| {
                rarity_rank(b.rarity)
                    .cmp(&rarity_rank(a.rarity))
                    .then_with(|| b.price.cmp(&a.price))
            }),
            "rarity_asc" => filtered.sort_by(|(_, a), (_, b)| {
                rarity_rank(a.rarity)
                    .cmp(&rarity_rank(b.rarity))
                    .then_with(|| a.price.cmp(&b.price))
            }),
            "newest" => filtered.sort_by(|(ia, _), (ib, _)| ib.cmp(ia)),
            "name_asc" | "name" => filtered.sort_by(|(_, a), (_, b)| a.name.cmp(b.name)),
            _ => {}
        }
    }

    let total = filtered.len() as u64;
    let is_paginated = opts.page.is_some() || opts.limit.is_some();
    let (page, limit, total_pages, page_items): (u64, u64, u64, Vec<&CatalogItem>) = if is_paginated {
        let p = opts.page.unwrap_or(1).max(1);
        let l = opts.limit.unwrap_or(24).clamp(1, 100);
        let tp = compute_total_pages(total, l);
        let start = ((p - 1).saturating_mul(l)) as usize;
        let slice = if start < filtered.len() {
            filtered[start..(start + l as usize).min(filtered.len())]
                .iter()
                .map(|(_, it)| *it)
                .collect()
        } else {
            Vec::new()
        };
        (p, l, tp, slice)
    } else {
        let eff_limit = total.max(1);
        let tp = if total == 0 { 0 } else { 1 };
        (1, eff_limit, tp, filtered.into_iter().map(|(_, it)| it).collect())
    };
    let has_more = page < total_pages;

    let free_items: Vec<&'static str> = items
        .iter()
        .filter(|it| it.free)
        .map(|it| it.id)
        .collect();

    let mut category_counts: HashMap<&'static str, usize> = HashMap::new();
    let mut mega_counts: HashMap<&'static str, usize> = HashMap::new();
    for it in items {
        *category_counts.entry(it.category).or_insert(0) += 1;
        *mega_counts.entry(it.mega_group).or_insert(0) += 1;
    }

    json!({
        "version": CATALOG_VERSION,
        "total_items": items.len(),
        "legacy_items": LEGACY_CATALOG_ITEMS.len(),
        "filtered_count": total,
        "total": total,
        "page": page,
        "limit": limit,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
        "categories": category_counts,
        "category_counts": category_counts,
        "mega_counts": mega_counts,
        "free_items": free_items,
        "items": page_items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_has_unique_ids_and_preserves_all_602_legacy_items() {
        let all = all_items();
        let mut ids = HashSet::new();
        for it in all {
            assert!(ids.insert(it.id), "duplicate catalog id: {}", it.id);
            assert!(it.price >= 0, "negative price for {}", it.id);
            assert_eq!(it.free, it.price == 0);
            assert!(!it.mega_group.is_empty(), "missing mega_group: {}", it.id);
            assert!(!it.engine.is_empty(), "missing engine: {}", it.id);
        }
        assert_eq!(LEGACY_CATALOG_ITEMS.len(), 602);
        assert!(all.len() >= 1050, "expected >=1050 items, got {}", all.len());
        // Verify all 602 legacy IDs remain resolvable via lookup_item
        for leg in LEGACY_CATALOG_ITEMS {
            assert!(lookup_item(leg.id).is_some(), "missing legacy item: {}", leg.id);
        }
        assert!(is_free_item("light"));
        assert!(is_free_item("theme:light"));
        assert!(is_free_item("title_hoc_gia_tre"));
        assert!(is_free_item("pet_cu_tri_thuc"));
        assert!(is_free_item("anim_theme_sao_dem_tinh_lang"));
        assert!(!is_free_item("cyberpunk"));
        assert!(!is_free_item("theme:cyberpunk"));
        assert!(!is_free_item("title_vi_than_tri_thuc"));
        assert!(!is_free_item("pet_linh_thu_thien_ha"));
        assert_eq!(lookup_item("cyberpunk").unwrap().price, 450);
        assert_eq!(lookup_item("theme:cyberpunk").unwrap().price, 450);
        assert_eq!(lookup_item("title_vi_than_tri_thuc").unwrap().price, 2500);
        assert_eq!(lookup_item("pet_linh_thu_thien_ha").unwrap().price, 2500);
        assert_eq!(
            lookup_item("anim_theme_luong_tu_da_chieu").unwrap().price,
            2400
        );
    }

    #[test]
    fn ownership_check_blocks_unowned_and_accepts_owned_or_free() {
        let owned = vec![
            "theme:cyberpunk".to_string(),
            "title_hiep_si_neon".to_string(),
            "pet_cao_bac_cuc".to_string(),
        ];
        assert!(is_item_owned(&owned, ""));
        assert!(is_item_owned(&owned, "light"));
        assert!(is_item_owned(&owned, "cyberpunk"));
        assert!(is_item_owned(&owned, "theme:cyberpunk"));
        assert!(is_item_owned(&owned, "title_hiep_si_neon"));
        assert!(is_item_owned(&owned, "pet_cao_bac_cuc"));
        assert!(is_item_owned(&owned, "pet_cu_tri_thuc"));

        assert!(!is_item_owned(&owned, "eclipse"));
        assert!(!is_item_owned(&owned, "theme:eclipse"));
        assert!(!is_item_owned(&owned, "title_vi_than_tri_thuc"));
        assert!(!is_item_owned(&owned, "pet_linh_thu_thien_ha"));
        assert!(!is_item_owned(&owned, "unknown_hacked_theme"));
    }

    #[test]
    fn catalog_pagination_facets_style_status_and_legacy_compat() {
        let total_expected = all_items().len() as u64;
        // Legacy unpaginated returns all items
        let legacy = build_catalog_payload(None);
        assert_eq!(legacy["items"].as_array().unwrap().len() as u64, total_expected);
        assert_eq!(legacy["total"], total_expected);
        assert_eq!(legacy["totalPages"], 1);
        assert!(legacy["mega_counts"]["profile_identity"].as_u64().unwrap() > 100);
        assert!(legacy["category_counts"]["pets"].as_u64().unwrap() >= 20);

        // Paginated returns exact slice + totalPages
        let paged = build_catalog_payload_filtered(&CatalogFilterOptions {
            page: Some(2),
            limit: Some(24),
            ..Default::default()
        });
        assert_eq!(paged["items"].as_array().unwrap().len(), 24);
        assert_eq!(paged["page"], 2);
        assert_eq!(paged["limit"], 24);
        assert_eq!(paged["total"], total_expected);
        let expected_pages = compute_total_pages(total_expected, 24);
        assert_eq!(paged["totalPages"], expected_pages);
        assert_eq!(paged["total_pages"], expected_pages);
        assert_eq!(paged["hasMore"], true);

        // mega_group + style + newest sort + rarity alias ("unique" -> "mythic")
        let unique_galaxy = build_catalog_payload_filtered(&CatalogFilterOptions {
            mega_group: Some("profile_identity"),
            style: Some("galaxy"),
            rarity: Some("unique"),
            sort: Some("newest"),
            page: Some(1),
            limit: Some(20),
            ..Default::default()
        });
        assert!(unique_galaxy["total"].as_u64().unwrap() >= 1);

        // Owned status filter respects wallet owned_items + free items
        let own = vec!["title_hiep_si_neon".to_string()];
        let eq: HashSet<String> = ["title_hiep_si_neon".to_string()].into_iter().collect();
        let equipped_only = build_catalog_payload_filtered(&CatalogFilterOptions {
            status: Some("equipped"),
            owned_items: Some(&own),
            equipped_ids: Some(&eq),
            page: Some(1),
            limit: Some(10),
            ..Default::default()
        });
        assert_eq!(equipped_only["total"], 1);
        assert_eq!(equipped_only["items"][0]["id"], "title_hiep_si_neon");

        // Diacritic-insensitive Vietnamese search + rarity filter
        let searched = build_catalog_payload_filtered(&CatalogFilterOptions {
            query: Some("hoc gia tre"),
            rarity: Some("common"),
            page: Some(1),
            limit: Some(10),
            ..Default::default()
        });
        assert!(searched["total"].as_u64().unwrap() >= 1);
        assert_eq!(searched["items"][0]["id"], "title_hoc_gia_tre");
    }
}
