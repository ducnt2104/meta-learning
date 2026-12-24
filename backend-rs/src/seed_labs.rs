//! Zero-Mock-Data Shared Library Module.
//! Production runtime contains ZERO fake/pre-seeded library records.
//! Only lightweight metadata-only unit-test fixtures are compiled under `#[cfg(test)]`
//! to keep `matching.rs` and `routes/library.rs` unit tests green.

#[cfg(test)]
use crate::matching::extract_keywords;
#[cfg(test)]
use crate::models::{now_iso, SharedLabItem};
#[cfg(test)]
use uuid::Uuid;

#[cfg(test)]
fn make_test_asset(
    slug: &str,
    asset_type: &str,
    title: &str,
    subject: &str,
    grade: &str,
    description: &str,
    keywords: &[&str],
) -> SharedLabItem {
    let kw_vec: Vec<String> = keywords.iter().map(|s| (*s).to_string()).collect();
    let normalized = extract_keywords(&format!(
        "{title} {subject} {grade} {description} {}",
        kw_vec.join(" ")
    ));
    let now = now_iso();
    SharedLabItem {
        id: Uuid::new_v4().to_string(),
        slug: slug.to_string(),
        asset_type: asset_type.to_string(),
        title: title.to_string(),
        subject: subject.to_string(),
        grade: grade.to_string(),
        grade_level: grade.to_string(),
        education_level: "THPT".to_string(),
        chapter: String::new(),
        content_type: if asset_type == "LESSON" {
            "lesson".to_string()
        } else {
            "2d_sim".to_string()
        },
        model_3d_config: None,
        mindmap_tree: None,
        anonymous_author: false,
        source_hash: None,
        description: description.to_string(),
        keywords: kw_vec,
        normalized_keywords: normalized,
        content_markdown: if asset_type == "LESSON" {
            Some(format!("# {title}"))
        } else {
            None
        },
        html_content: if asset_type == "LESSON" {
            String::new()
        } else {
            "<div>fixture</div>".to_string()
        },
        lab_html_code: if asset_type == "LESSON" {
            None
        } else {
            Some("<div>fixture</div>".to_string())
        },
        creator_id: None,
        creator_name: "MetaLearn Test".to_string(),
        is_verified: true,
        verified_by: Some("test".to_string()),
        is_hidden: false,
        usage_count: 0,
        upvotes: 0,
        upvoted_by: vec![],
        flag_count: 0,
        flags: vec![],
        created_at: now.clone(),
        updated_at: now,
    }
}

#[cfg(test)]
pub fn build_all_seed_assets() -> Vec<SharedLabItem> {
    vec![
        make_test_asset(
            "vat-li-11-dinh-luat-om",
            "INTERACTIVE_LAB",
            "Định luật Ôm & Mạch nối tiếp / song song",
            "Vật lí",
            "11",
            "Mô phỏng trực quan dòng electron, độ sáng bóng đèn và so sánh mạch nối tiếp với mạch song song.",
            &["định luật ôm", "ohm", "mạch điện", "nối tiếp", "song song", "cường độ dòng điện", "điện trở", "công suất"],
        ),
        make_test_asset(
            "toan-10-parabol",
            "INTERACTIVE_LAB",
            "Đồ thị hàm số bậc hai: Parabol y = ax² + bx + c",
            "Toán học",
            "10",
            "Trực quan hóa bề lõm, đỉnh I(-b/2a; -Δ/4a), trục đối xứng và nghiệm thực theo biệt thức Δ.",
            &["parabol", "hàm số bậc hai", "bậc 2", "delta", "đỉnh parabol", "nghiệm thực", "đồ thị", "ax2", "bx", "c"],
        ),
        make_test_asset(
            "vat-li-10-nem-xien",
            "INTERACTIVE_LAB",
            "Chuyển động ném xiên",
            "Vật lí",
            "10",
            "Quỹ đạo chuyển động ném xiên tầm xa độ cao cực đại góc ném",
            &["chuyen dong nem xien", "nem xien", "quy dao", "tam xa"],
        ),
        make_test_asset(
            "vat-li-12-con-lac-don",
            "INTERACTIVE_LAB",
            "Con lắc đơn dao động điều hòa",
            "Vật lí",
            "12",
            "Con lắc đơn chu kỳ dao động điều hòa chiều dài gia tốc trọng trường",
            &["con lac don", "dao dong", "chu ky"],
        ),
        make_test_asset(
            "vat-li-11-song-co-giao-thoa",
            "INTERACTIVE_LAB",
            "Sóng cơ và giao thoa sóng",
            "Vật lí",
            "11",
            "Sóng cơ giao thoa sóng cực đại cực tiểu bước sóng",
            &["song co", "giao thoa", "buoc song"],
        ),
        make_test_asset(
            "toan-11-vong-tron-luong-giac",
            "INTERACTIVE_LAB",
            "Vòng tròn lượng giác sin cos tan",
            "Toán học",
            "11",
            "Vòng tròn lượng giác đơn vị sin cos tan góc radian",
            &["vong tron luong giac", "luong giac", "sin", "cos"],
        ),
        make_test_asset(
            "hoa-11-can-bang-ph",
            "INTERACTIVE_LAB",
            "Cân bằng pH dung dịch axit bazơ",
            "Hóa học",
            "11",
            "Cân bằng pH axit bazơ chuẩn độ chất chỉ thị",
            &["can bang ph", "ph", "axit", "bazo"],
        ),
        make_test_asset(
            "tin-11-sap-xep",
            "INTERACTIVE_LAB",
            "Thuật toán sắp xếp mảng trực quan",
            "Tin học",
            "11",
            "Thuật toán sắp xếp nổi bọt chọn chèn nhanh",
            &["thuat toan sap xep", "sap xep", "sorting"],
        ),
        make_test_asset(
            "tin-11-tim-kiem-nhi-phan",
            "INTERACTIVE_LAB",
            "Tìm kiếm nhị phân (Binary Search)",
            "Tin học",
            "11",
            "Thuật toán tìm kiếm nhị phân trên mảng đã sắp xếp",
            &["tim kiem nhi phan", "binary search", "nhi phan"],
        ),
        make_test_asset(
            "sinh-10-nguyen-phan-chu-ky-te-bao",
            "INTERACTIVE_LAB",
            "Chu kỳ tế bào và nguyên phân",
            "Sinh học",
            "10",
            "Chu kỳ tế bào nguyên phân kì đầu kì giữa kì sau kì cuối",
            &["chu ky te bao", "nguyen phan", "te bao"],
        ),
        make_test_asset(
            "anh-10-truc-thoi-gian-thi",
            "INTERACTIVE_LAB",
            "Trục thời gian 12 thì tiếng Anh",
            "Tiếng Anh",
            "10",
            "Trục thời gian thì tiếng Anh hiện tại quá khứ tương lai",
            &["truc thoi gian", "thi tieng anh", "tenses"],
        ),
        make_test_asset(
            "vat-li-11-bai-giang-dinh-luat-om",
            "LESSON",
            "Bài giảng Định luật Ôm và mạch điện song song",
            "Vật lí",
            "11",
            "Lý thuyết định luật Ôm toàn mạch điện trở tương đương song song",
            &["dinh luat om", "bai giang", "mach dien", "song song"],
        ),
        make_test_asset(
            "toan-10-bai-giang-parabol",
            "LESSON",
            "Bài giảng Hàm số bậc hai Parabol",
            "Toán học",
            "10",
            "Lý thuyết hàm số bậc hai parabol khảo sát vẽ đồ thị",
            &["ham so bac hai", "parabol", "bai giang"],
        ),
        make_test_asset(
            "hoa-10-bai-giang-toc-do-phan-ung",
            "LESSON",
            "Bài giảng Tốc độ phản ứng hóa học",
            "Hóa học",
            "10",
            "Các yếu tố ảnh hưởng đến tốc độ phản ứng hóa học nồng độ nhiệt độ xúc tác",
            &["toc do phan ung", "phan ung hoa hoc", "bai giang"],
        ),
    ]
}
