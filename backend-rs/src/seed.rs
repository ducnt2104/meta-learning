use crate::analytics::grade_answers;
use crate::auth::{hash_password, normalize_username};
use crate::config::AppConfig;
use crate::error::AppResult;
use crate::models::{
    now_iso, AnswerEntry, Classroom, Exam, Question, QuestionTiming, Role, SharedLabItem,
    Submission, User,
};
use crate::seed_labs::build_all_seed_assets;
use mongodb::bson::{doc, Document};
use mongodb::Database;
use serde::Serialize;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
pub struct SeedSummary {
    pub users_inserted: usize,
    pub classes_inserted: usize,
    pub exams_inserted: usize,
    pub submissions_inserted: usize,
    pub labs_inserted: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct DemoAccountView {
    pub username: String,
    pub password: String,
    pub full_name: String,
    pub role: Role,
    pub label: String,
}

pub fn demo_accounts_list(config: &AppConfig) -> Vec<DemoAccountView> {
    if !config.enable_demo_login {
        return vec![];
    }
    vec![
        DemoAccountView {
            username: normalize_username(&config.admin_init_username),
            password: config.admin_init_password.clone(),
            full_name: "Quản trị viên Hệ thống".to_string(),
            role: Role::Admin,
            label: "Quản trị viên (Admin)".to_string(),
        },
        DemoAccountView {
            username: "gv_toan".to_string(),
            password: "Teacher@123".to_string(),
            full_name: "Thầy Trần Minh Tuấn".to_string(),
            role: Role::Teacher,
            label: "GV Toán (gv_toan)".to_string(),
        },
        DemoAccountView {
            username: "gv_ly".to_string(),
            password: "Teacher@123".to_string(),
            full_name: "Cô Nguyễn Lan Hương".to_string(),
            role: Role::Teacher,
            label: "GV Vật lí (gv_ly)".to_string(),
        },
        DemoAccountView {
            username: "hs_an".to_string(),
            password: "Student@123".to_string(),
            full_name: "Nguyễn Gia An".to_string(),
            role: Role::Student,
            label: "Học sinh 11A1 (hs_an)".to_string(),
        },
    ]
}

/// Idempotent startup seed: fills empty collections once, never duplicates existing records.
pub async fn seed_if_empty(db: &Database, config: &AppConfig) -> AppResult<SeedSummary> {
    let summary = seed_internal(db, config, false).await?;
    tracing::info!(
        users = summary.users_inserted,
        classes = summary.classes_inserted,
        exams = summary.exams_inserted,
        submissions = summary.submissions_inserted,
        labs = summary.labs_inserted,
        "Seed check completed"
    );
    Ok(summary)
}

/// Admin-triggered demo seed (with optional `reset` to rebuild sample exams/labs/submissions).
pub async fn seed_demo(db: &Database, config: &AppConfig, reset: bool) -> AppResult<SeedSummary> {
    seed_internal(db, config, reset).await
}

async fn seed_internal(db: &Database, _config: &AppConfig, reset: bool) -> AppResult<SeedSummary> {
    let now = now_iso();
    let mut users_inserted = 0usize;
    let mut classes_inserted = 0usize;
    let mut exams_inserted = 0usize;
    let mut submissions_inserted = 0usize;
    let mut labs_inserted = 0usize;

    // 1. Seed 15 Verified Shared Library Assets (12 INTERACTIVE_LAB + 3 LESSON)
    let lib_col = db.collection::<SharedLabItem>("shared_library");
    if reset {
        lib_col.delete_many(doc! { "is_verified": true }).await?;
    }
    for asset in build_all_seed_assets() {
        if lib_col.find_one(doc! { "slug": &asset.slug }).await?.is_none() {
            lib_col.insert_one(asset).await?;
            labs_inserted += 1;
        }
    }

    // 2. Seed Demo Teachers & Students (if missing)
    let users_col = db.collection::<User>("users");
    let demo_specs: Vec<(&str, &str, &str, Role, &str)> = vec![
        ("gv_toan", "gv_toan@metalearn.local", "Thầy Trần Minh Tuấn", Role::Teacher, "Teacher@123"),
        ("gv_ly", "gv_ly@metalearn.local", "Cô Nguyễn Lan Hương", Role::Teacher, "Teacher@123"),
        ("hs_an", "hs_an@metalearn.local", "Nguyễn Gia An", Role::Student, "Student@123"),
        ("hs_binh", "hs_binh@metalearn.local", "Trần Quốc Bình", Role::Student, "Student@123"),
        ("hs_chi", "hs_chi@metalearn.local", "Lê Mai Chi", Role::Student, "Student@123"),
        ("hs_dung", "hs_dung@metalearn.local", "Phạm Hải Dũng", Role::Student, "Student@123"),
        ("hs_em", "hs_em@metalearn.local", "Hoàng Thảo Em", Role::Student, "Student@123"),
    ];

    let mut id_map = std::collections::HashMap::<String, String>::new();
    for (username, email, full_name, role, pw) in &demo_specs {
        if let Some(found) = users_col.find_one(doc! { "username": *username }).await? {
            id_map.insert((*username).to_string(), found.id);
        } else {
            let uid = Uuid::new_v4().to_string();
            let user = User {
                id: uid.clone(),
                username: (*username).to_string(),
                email: (*email).to_string(),
                full_name: (*full_name).to_string(),
                role: *role,
                password_hash: hash_password(pw)?,
                is_active: true,
                created_at: now.clone(),
                updated_at: now.clone(),
            };
            users_col.insert_one(user).await?;
            id_map.insert((*username).to_string(), uid);
            users_inserted += 1;
        }
    }

    let gv_toan_id = id_map.get("gv_toan").cloned().unwrap_or_default();
    let gv_ly_id = id_map.get("gv_ly").cloned().unwrap_or_default();
    let student_ids: Vec<String> = ["hs_an", "hs_binh", "hs_chi", "hs_dung", "hs_em"]
        .iter()
        .filter_map(|k| id_map.get(*k).cloned())
        .collect();

    // 3. Seed Classes 11A1 (11A1PRO) and 11A9 (11A9VIP)
    let classes_col = db.collection::<Classroom>("classes");
    let class_11a1_id = if let Some(c) = classes_col.find_one(doc! { "join_code": "11A1PRO" }).await? {
        c.id
    } else {
        let cid = Uuid::new_v4().to_string();
        let c1 = Classroom {
            id: cid.clone(),
            name: "11A1 — Chuyên Toán Tin".to_string(),
            subject: "Toán học".to_string(),
            grade: "11".to_string(),
            description: "Lớp học mẫu 11A1 luyện thi học kỳ & đánh giá năng lực.".to_string(),
            teacher_id: gv_toan_id.clone(),
            teacher_name: "Thầy Trần Minh Tuấn".to_string(),
            join_code: "11A1PRO".to_string(),
            student_ids: student_ids.clone(),
            school_year: "2026-2027".to_string(),
            join_mode: crate::models::ClassJoinMode::AutoJoin,
            co_teacher_ids: vec![],
            pending_student_ids: vec![],
            banned_student_ids: vec![],
            created_at: now.clone(),
            updated_at: now.clone(),
        };
        classes_col.insert_one(c1).await?;
        classes_inserted += 1;
        cid
    };

    if classes_col.find_one(doc! { "join_code": "11A9VIP" }).await?.is_none() {
        let c2 = Classroom {
            id: Uuid::new_v4().to_string(),
            name: "11A9 — Nâng cao Vật lí".to_string(),
            subject: "Vật lí".to_string(),
            grade: "11".to_string(),
            description: "Lớp Vật lí thực hành kết hợp phòng thí nghiệm ảo tương tác.".to_string(),
            teacher_id: gv_ly_id.clone(),
            teacher_name: "Cô Nguyễn Lan Hương".to_string(),
            join_code: "11A9VIP".to_string(),
            student_ids: student_ids.clone(),
            school_year: "2026-2027".to_string(),
            join_mode: crate::models::ClassJoinMode::AutoJoin,
            co_teacher_ids: vec![],
            pending_student_ids: vec![],
            banned_student_ids: vec![],
            created_at: now.clone(),
            updated_at: now.clone(),
        };
        classes_col.insert_one(c2).await?;
        classes_inserted += 1;
    }

    // 4. Seed 4 Complete Sample Exams: TOAN11, LY11PRO, ENG2026, TIN2026
    let exams_col = db.collection::<Exam>("exams");
    let subs_col = db.collection::<Submission>("submissions");
    let sample_codes = ["TOAN11", "LY11PRO", "ENG2026", "TIN2026"];
    if reset {
        for code in sample_codes {
            if let Some(old) = exams_col.find_one(doc! { "share_code": code }).await? {
                subs_col.delete_many(doc! { "exam_id": &old.id }).await?;
                exams_col.delete_one(doc! { "id": &old.id }).await?;
            }
        }
    }

    let seed_exams = build_seed_exams(&gv_toan_id, &gv_ly_id, &class_11a1_id);
    let mut active_exams = Vec::new();
    for ex in seed_exams {
        if let Some(existing) = exams_col.find_one(doc! { "share_code": &ex.share_code }).await? {
            active_exams.push(existing);
        } else {
            exams_col.insert_one(&ex).await?;
            active_exams.push(ex);
            exams_inserted += 1;
        }
    }

    // 5. Seed 38 Realistic Submissions across the 4 exams (idempotent by client_id prefix)
    let total_seeded_subs = subs_col
        .count_documents(doc! { "client_id": { "$regex": "^seed-sub-" } })
        .await?;
    if total_seeded_subs == 0 || reset {
        let generated = build_seed_submissions(&active_exams, &student_ids);
        for s in generated {
            if subs_col
                .find_one(doc! { "client_id": s.client_id.as_deref().unwrap_or("") })
                .await?
                .is_none()
            {
                subs_col.insert_one(s).await?;
                submissions_inserted += 1;
            }
        }
    }

    // Ensure metadata doc marker stays clean
    let _ = db.collection::<Document>("submissions");

    Ok(SeedSummary {
        users_inserted,
        classes_inserted,
        exams_inserted,
        submissions_inserted,
        labs_inserted,
    })
}

fn q(
    content: &str,
    options: [&str; 4],
    correct_index: usize,
    explanation: &str,
    topic_tag: &str,
    difficulty: &str,
) -> Question {
    Question::mcq_simple(
        Uuid::new_v4().to_string(),
        content.to_string(),
        options.iter().map(|s| (*s).to_string()).collect(),
        correct_index,
        explanation.to_string(),
        topic_tag.to_string(),
        difficulty.to_string(),
        None,
    )
}

pub fn build_seed_exams(gv_toan_id: &str, gv_ly_id: &str, class_11a1_id: &str) -> Vec<Exam> {
    let now = now_iso();
    vec![
        Exam {
            id: Uuid::new_v4().to_string(),
            title: "Kiểm tra Toán 11 — Lượng giác & Dãy số".to_string(),
            description: "Đề luyện tập tổng hợp 12 câu bám sát chương trình SGK mới, có lời giải chi tiết bằng KaTeX.".to_string(),
            subject: "Toán học".to_string(),
            grade: "11".to_string(),
            creator_id: gv_toan_id.to_string(),
            creator_name: "Thầy Trần Minh Tuấn".to_string(),
            class_id: Some(class_11a1_id.to_string()),
            share_code: "TOAN11".to_string(),
            duration_minutes: 25,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 5,
            is_published: true,
            schema_version: 1,
            visibility: crate::models::Visibility::PublicCommunity,
            exam_mode: crate::models::ExamMode::Exam,
            review_policy: crate::models::ReviewPolicy::ImmediateFull,
            leaderboard_mode: crate::models::LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: crate::models::AntiCheatConfig::default(),
            shuffle_true_false_items: false,
            scoring_rule: crate::models::ScoringRule::default(),
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            questions: vec![
                q("Giá trị của $\\sin\\left(\\frac{\\pi}{6}\\right)$ bằng bao nhiêu?", ["$\\frac{1}{2}$", "$\\frac{\\sqrt{2}}{2}$", "$\\frac{\\sqrt{3}}{2}$", "$1$"], 0, "Góc đặc biệt $\\frac{\\pi}{6} = 30^\\circ$ có $\\sin 30^\\circ = \\frac{1}{2}$.", "Lượng giác", "easy"),
                q("Đẳng thức nào đúng với mọi góc $\\alpha$?", ["$\\sin^2\\alpha - \\cos^2\\alpha = 1$", "$\\sin^2\\alpha + \\cos^2\\alpha = 1$", "$\\tan\\alpha = \\frac{\\cos\\alpha}{\\sin\\alpha}$", "$\\sin(2\\alpha) = 2\\sin\\alpha$"], 1, "Hệ thức lượng giác cơ bản: $\\sin^2\\alpha + \\cos^2\\alpha = 1$.", "Lượng giác", "easy"),
                q("Tập xác định của hàm số $y = \\tan x$ là:", ["$\\mathbb{R}$", "$\\mathbb{R} \\setminus \\{k\\pi\\}$", "$\\mathbb{R} \\setminus \\left\\{\\frac{\\pi}{2} + k\\pi\\right\\}$", "$[-1; 1]$"], 2, "$\\tan x = \\frac{\\sin x}{\\cos x}$ xác định khi $\\cos x \\neq 0 \\Leftrightarrow x \\neq \\frac{\\pi}{2} + k\\pi$.", "Hàm số lượng giác", "easy"),
                q("Chu kỳ tuần hoàn của hàm số $y = \\cos(2x)$ là:", ["$2\\pi$", "$\\pi$", "$\\frac{\\pi}{2}$", "$4\\pi$"], 1, "Hàm $y = \\cos(ax)$ có chu kỳ $T = \\frac{2\\pi}{|a|} = \\frac{2\\pi}{2} = \\pi$.", "Hàm số lượng giác", "medium"),
                q("Nghiệm của phương trình $\\sin x = 1$ là:", ["$x = \\frac{\\pi}{2} + k2\\pi$", "$x = k2\\pi$", "$x = \\pi + k2\\pi$", "$x = \\frac{\\pi}{2} + k\\pi$"], 0, "$\\sin x = 1$ tại duy nhất điểm ngọn trên đường tròn lượng giác ứng với $\\frac{\\pi}{2} + k2\\pi$.", "Phương trình LG", "easy"),
                q("Cho cấp số cộng $(u_n)$ có $u_1 = 3$ và công sai $d = 4$. Số hạng $u_5$ bằng:", ["$15$", "$19$", "$23$", "$20$"], 1, "$u_5 = u_1 + 4d = 3 + 16 = 19$.", "Cấp số cộng", "easy"),
                q("Tổng 10 số hạng đầu của cấp số cộng có $u_1 = 2, d = 2$ là:", ["$100$", "$110$", "$90$", "$120$"], 1, "$S_{10} = \\frac{10}{2}[2(2) + 9(2)] = 5 \\cdot 22 = 110$.", "Cấp số cộng", "medium"),
                q("Cho cấp số nhân $(u_n)$ có $u_1 = 2, q = 3$. Giá trị $u_4$ là:", ["$18$", "$24$", "$54$", "$162$"], 2, "$u_4 = u_1 q^3 = 2 \\cdot 27 = 54$.", "Cấp số nhân", "medium"),
                q("Giá trị $\\lim_{n\\to\\infty} \\frac{3n + 1}{n - 2}$ bằng:", ["$0$", "$1$", "$3$", "$-\\frac{1}{2}$"], 2, "Chia cả tử và mẫu cho $n$: $\\frac{3 + 1/n}{1 - 2/n} \\to 3$.", "Giới hạn", "medium"),
                q("Công thức nhân đôi của $\\cos(2a)$ là biểu thức nào sau đây?", ["$2\\cos^2 a - 1$", "$1 - 2\\cos^2 a$", "$2\\sin a \\cos a$", "$\\sin^2 a - \\cos^2 a$"], 0, "$\\cos(2a) = \\cos^2 a - \\sin^2 a = 2\\cos^2 a - 1 = 1 - 2\\sin^2 a$.", "Công thức LG", "medium"),
                q("Số nghiệm của phương trình $\\sin(2x) = \\frac{1}{2}$ trên đoạn $[0; \\pi]$ là:", ["$1$", "$2$", "$3$", "$4$"], 1, "Với $x \\in [0;\\pi]$ thì $2x \\in [0;2\\pi]$, phương trình $\\sin t = \\frac{1}{2}$ có đúng 2 nghiệm $t = \\frac{\\pi}{6}, \\frac{5\\pi}{6}$.", "Phương trình LG", "hard"),
                q("Tính tổng cấp số nhân lùi vô hạn $S = 1 + \\frac{1}{2} + \\frac{1}{4} + \\frac{1}{8} + \\dots$", ["$1.5$", "$2$", "$2.5$", "$+\\infty$"], 1, "Áp dụng $S = \\frac{u_1}{1-q} = \\frac{1}{1 - 1/2} = 2$.", "Giới hạn & CSN", "hard"),
            ],
            created_at: now.clone(),
            updated_at: now.clone(),
        },
        Exam {
            id: Uuid::new_v4().to_string(),
            title: "Vật lí 11 — Điện học & Sóng cơ".to_string(),
            description: "Bộ câu hỏi 12 câu kiểm tra nhanh Định luật Ôm, công suất điện và giao thoa sóng cơ.".to_string(),
            subject: "Vật lí".to_string(),
            grade: "11".to_string(),
            creator_id: gv_ly_id.to_string(),
            creator_name: "Cô Nguyễn Lan Hương".to_string(),
            class_id: None,
            share_code: "LY11PRO".to_string(),
            duration_minutes: 25,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 5,
            is_published: true,
            schema_version: 1,
            visibility: crate::models::Visibility::PublicCommunity,
            exam_mode: crate::models::ExamMode::Exam,
            review_policy: crate::models::ReviewPolicy::ImmediateFull,
            leaderboard_mode: crate::models::LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: crate::models::AntiCheatConfig::default(),
            shuffle_true_false_items: false,
            scoring_rule: crate::models::ScoringRule::default(),
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            questions: vec![
                q("Biểu thức đúng của định luật Ôm cho đoạn mạch thuần trở là:", ["$I = U \\cdot R$", "$I = \\frac{U}{R}$", "$I = \\frac{R}{U}$", "$R = U \\cdot I$"], 1, "Cường độ dòng điện $I = \\frac{U}{R}$.", "Định luật Ôm", "easy"),
                q("Đơn vị công suất điện trong hệ SI là:", ["Jun (J)", "Oát (W)", "Vôn (V)", "Ampe (A)"], 1, "Công suất điện $P$ có đơn vị Oát (W), $1\\text{ W} = 1\\text{ J/s}$.", "Công suất điện", "easy"),
                q("Hai điện trở $R_1 = 6\\Omega, R_2 = 3\\Omega$ mắc song song có điện trở tương đương là:", ["$9\\Omega$", "$4.5\\Omega$", "$2\\Omega$", "$18\\Omega$"], 2, "$R_{td} = \\frac{R_1 R_2}{R_1+R_2} = \\frac{18}{9} = 2\\Omega$.", "Mạch điện", "easy"),
                q("Mắc nối tiếp $R_1 = 5\\Omega$ và $R_2 = 7\\Omega$ vào nguồn $24\\text{ V}$. Cường độ dòng điện trong mạch là:", ["$2\\text{ A}$", "$12\\text{ A}$", "$0.5\\text{ A}$", "$4.8\\text{ A}$"], 0, "$R_{td}=12\\Omega \\Rightarrow I = U/R_{td} = 24/12 = 2\\text{ A}$.", "Mạch nối tiếp", "easy"),
                q("Bóng đèn ghi (12V - 6W) sáng bình thường. Điện trở của đèn lúc đó là:", ["$2\\Omega$", "$12\\Omega$", "$24\\Omega$", "$72\\Omega$"], 2, "$R = \\frac{U^2}{P} = \\frac{144}{6} = 24\\Omega$.", "Công suất điện", "medium"),
                q("Bước sóng $\\lambda$ liên hệ với tốc độ truyền sóng $v$ và tần số $f$ theo công thức:", ["$\\lambda = v \\cdot f$", "$\\lambda = \\frac{v}{f}$", "$\\lambda = \\frac{f}{v}$", "$\\lambda = \\frac{1}{vf}$"], 1, "$\\lambda = vT = \\frac{v}{f}$.", "Sóng cơ", "easy"),
                q("Sóng cơ truyền nhanh nhất trong môi trường nào sau đây?", ["Chân không", "Không khí", "Nước", "Chất rắn (kim loại)"], 3, "Sóng cơ không truyền được trong chân không và truyền nhanh nhất trong chất rắn.", "Sóng cơ", "easy"),
                q("Hai nguồn sóng kết hợp cùng pha cách nhau $d$. Điều kiện để điểm $M$ là cực đại giao thoa là:", ["$d_2 - d_1 = k\\lambda$", "$d_2 - d_1 = (k + 0.5)\\lambda$", "$d_2 + d_1 = k\\lambda$", "$d_2 - d_1 = k\\lambda/4$"], 0, "Cực đại giao thoa cùng pha khi hiệu đường đi bằng số nguyên lần bước sóng: $k\\lambda$.", "Giao thoa sóng", "medium"),
                q("Khi tăng chiều dài con lắc đơn lên 4 lần thì chu kỳ dao động nhỏ của con lắc sẽ:", ["Giảm 2 lần", "Tăng 2 lần", "Tăng 4 lần", "Không đổi"], 1, "$T = 2\\pi\\sqrt{\\frac{l}{g}}$ tỉ lệ thuận với $\\sqrt{l}$, nên $l$ tăng 4 lần thì $T$ tăng 2 lần.", "Dao động cơ", "medium"),
                q("Hai nguồn kết hợp cùng pha cách nhau $15\\text{ cm}$, bước sóng $\\lambda = 4\\text{ cm}$. Số vân cực đại trên đoạn nối hai nguồn là:", ["$5$", "$7$", "$9$", "$3$"], 1, "Số nguyên $k$ thỏa $-\\frac{15}{4} < k < \\frac{15}{4} \\Rightarrow k \\in \\{-3..3\\}$: có 7 vân cực đại.", "Giao thoa sóng", "hard"),
                q("Hiệu điện thế hai đầu mạch không đổi $U$. Để công suất tỏa nhiệt $P = U^2/R$ tăng 2 lần thì cần:", ["Tăng $R$ gấp đôi", "Giảm $R$ một nửa", "Tăng $R$ gấp bốn", "Giữ nguyên $R$"], 1, "$P$ tỉ lệ nghịch với $R$ khi $U$ cố định.", "Công suất điện", "medium"),
                q("Trong dao động điều hòa của con lắc đơn, khi vật đi qua vị trí cân bằng thì:", ["Thế năng cực đại, vận tốc bằng 0", "Động năng cực đại, vận tốc cực đại", "Gia tốc cực đại", "Cơ năng bằng 0"], 1, "Tại VTCB, độ cao thấp nhất ($W_t$ min) nên động năng và tốc độ đạt cực đại.", "Con lắc đơn", "hard"),
            ],
            created_at: now.clone(),
            updated_at: now.clone(),
        },
        Exam {
            id: Uuid::new_v4().to_string(),
            title: "Tiếng Anh 2026 — Ngữ pháp & Đọc hiểu nền tảng".to_string(),
            description: "Đề đánh giá 12 câu thì động từ, mệnh đề quan hệ, câu điều kiện và từ vựng học thuật.".to_string(),
            subject: "Tiếng Anh".to_string(),
            grade: "11".to_string(),
            creator_id: gv_toan_id.to_string(),
            creator_name: "Thầy Trần Minh Tuấn".to_string(),
            class_id: None,
            share_code: "ENG2026".to_string(),
            duration_minutes: 20,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 5,
            is_published: true,
            schema_version: 1,
            visibility: crate::models::Visibility::PublicCommunity,
            exam_mode: crate::models::ExamMode::Exam,
            review_policy: crate::models::ReviewPolicy::ImmediateFull,
            leaderboard_mode: crate::models::LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: crate::models::AntiCheatConfig::default(),
            shuffle_true_false_items: false,
            scoring_rule: crate::models::ScoringRule::default(),
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            questions: vec![
                q("She _____ in Dong Nai since she was ten years old.", ["lives", "has lived", "lived", "is living"], 1, "Dấu hiệu 'since + mốc thời gian' dùng thì hiện tại hoàn thành (has lived).", "Tenses", "easy"),
                q("If it _____ tomorrow, we will postpone the outdoor experiment.", ["rains", "rained", "will rain", "had rained"], 0, "Câu điều kiện loại 1: If + Present Simple, S + will + V.", "Conditionals", "easy"),
                q("The book _____ you lent me last week is extremely helpful.", ["who", "where", "which", "whose"], 2, "'The book' là danh từ chỉ vật đóng vai trò tân ngữ nên dùng 'which'.", "Relative Clauses", "easy"),
                q("By the time we arrived at the station, the train _____.", ["leaves", "has left", "had left", "will leave"], 2, "Hành động xảy ra trước một mốc quá khứ dùng thì quá khứ hoàn thành (had left).", "Tenses", "medium"),
                q("Students are encouraged to _____ active recall instead of passive rereading.", ["make", "practice", "take", "say"], 1, "Collocation chuẩn: 'practice active recall' (luyện tập chủ động truy xuất).", "Vocabulary", "easy"),
                q("Neither the teacher nor the students _____ aware of the schedule change.", ["is", "was", "were", "has been"], 2, "Cấu trúc Neither... nor... chia động từ theo chủ ngữ gần nhất ('students' số nhiều).", "Subject-Verb", "medium"),
                q("He apologized _____ arriving late to the workshop.", ["to", "for", "with", "at"], 1, "Cấu trúc: apologize to someone for (doing) something.", "Prepositions", "easy"),
                q("The laboratory equipment _____ carefully before every class.", ["checks", "must check", "must be checked", "is checking"], 2, "Câu bị động với động từ khuyết thiếu: must + be + V3/ed.", "Passive Voice", "medium"),
                q("Hardly _____ the quiz when the timer reached zero.", ["I finished", "had I finished", "I had finished", "did I finish"], 1, "Đảo ngữ với Hardly ở đầu câu: Hardly + had + S + V3 + when + S + V2.", "Inversion", "hard"),
                q("We need to reduce our carbon _____ to protect the environment.", ["footprint", "step", "shadow", "mark"], 0, "Cụm từ học thuật quen thuộc: 'carbon footprint' (dấu chân carbon).", "Vocabulary", "easy"),
                q("I wish I _____ more time to review the physics formulas yesterday.", ["have", "had", "had had", "would have"], 2, "Điều ước trái với sự thật trong quá khứ ('yesterday') dùng S + wish + S + had + V3.", "Wish", "hard"),
                q("She speaks English much _____ fluently than she did last year.", ["most", "more", "very", "so"], 1, "So sánh hơn với trạng từ dài 'fluently' dùng 'more fluently'.", "Comparisons", "easy"),
            ],
            created_at: now.clone(),
            updated_at: now.clone(),
        },
        Exam {
            id: Uuid::new_v4().to_string(),
            title: "Tin học 11 — Thuật toán & Độ phức tạp".to_string(),
            description: "10 câu hỏi trọng tâm về tìm kiếm nhị phân, sắp xếp, cấu trúc dữ liệu và ký pháp Big-O.".to_string(),
            subject: "Tin học".to_string(),
            grade: "11".to_string(),
            creator_id: gv_ly_id.to_string(),
            creator_name: "Cô Nguyễn Lan Hương".to_string(),
            class_id: None,
            share_code: "TIN2026".to_string(),
            duration_minutes: 20,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 5,
            is_published: true,
            schema_version: 1,
            visibility: crate::models::Visibility::PublicCommunity,
            exam_mode: crate::models::ExamMode::Exam,
            review_policy: crate::models::ReviewPolicy::ImmediateFull,
            leaderboard_mode: crate::models::LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: crate::models::AntiCheatConfig::default(),
            shuffle_true_false_items: false,
            scoring_rule: crate::models::ScoringRule::default(),
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            questions: vec![
                q("Điều kiện tiên quyết để áp dụng thuật toán Tìm kiếm nhị phân (Binary Search) trên mảng là gì?", ["Mảng có độ dài chẵn", "Mảng đã được sắp xếp theo thứ tự", "Mảng chỉ chứa số dương", "Không có phần tử trùng nhau"], 1, "Binary Search chỉ hoạt động đúng khi mảng đã sắp xếp tăng dần hoặc giảm dần.", "Binary Search", "easy"),
                q("Độ phức tạp thời gian trường hợp xấu nhất của Tìm kiếm nhị phân là:", ["$O(1)$", "$O(\\log n)$", "$O(n)$", "$O(n^2)$"], 1, "Mỗi bước loại bỏ một nửa không gian tìm kiếm nên độ phức tạp là $O(\\log_2 n)$.", "Big-O", "easy"),
                q("Với mảng gồm 1024 phần tử đã sắp xếp, Tìm kiếm nhị phân cần tối đa khoảng bao nhiêu phép so sánh?", ["10", "512", "1024", "32"], 0, "$\\log_2(1024) = 10$ lần chia đôi (tối đa 10-11 phép so sánh).", "Binary Search", "medium"),
                q("Thuật toán Bubble Sort có độ phức tạp trung bình và xấu nhất là:", ["$O(n)$", "$O(n\\log n)$", "$O(n^2)$", "$O(\\log n)$"], 2, "Hai vòng lặp lồng nhau duyệt qua mảng dẫn đến $O(n^2)$.", "Sorting", "easy"),
                q("Cấu trúc dữ liệu nào hoạt động theo nguyên tắc LIFO (Vào sau ra trước)?", ["Hàng đợi (Queue)", "Ngăn xếp (Stack)", "Danh sách liên kết", "Cây nhị phân"], 1, "Stack (Ngăn xếp) hoạt động theo nguyên tắc Last-In First-Out.", "Data Structures", "easy"),
                q("Quick Sort thuộc nhóm chiến lược thiết kế thuật toán nào?", ["Tham lam (Greedy)", "Chia để trị (Divide and Conquer)", "Quy hoạch động (DP)", "Vét cạn"], 1, "Quick Sort chọn pivot, phân hoạch mảng và đệ quy xử lý hai nửa.", "Sorting", "medium"),
                q("Độ phức tạp thời gian tốt nhất (average/expected) của Quick Sort là:", ["$O(n^2)$", "$O(n \\log n)$", "$O(n)$", "$O(1)$"], 1, "Khi pivot chia mảng cân đối, độ sâu đệ quy là $\\log n$, mỗi tầng tốn $O(n)$ -> $O(n \\log n)$.", "Sorting", "medium"),
                q("Trong Python, thao tác truy cập phần tử `arr[i]` theo chỉ số có độ phức tạp:", ["$O(1)$", "$O(\\log n)$", "$O(n)$", "$O(n^2)$"], 0, "Mảng liên tiếp tính trực tiếp địa chỉ ô nhớ nên truy cập mất $O(1)$.", "Complexity", "easy"),
                q("Thuật toán BFS (Duyệt theo chiều rộng trên đồ thị) sử dụng cấu trúc dữ liệu nào?", ["Stack", "Queue", "Min-Heap", "HashSet đơn thuần"], 1, "BFS duyệt từng lớp kề nhờ hàng đợi FIFO (Queue).", "Graph", "hard"),
                q("Trường hợp xấu nhất của Quick Sort ($O(n^2)$) xảy ra khi nào?", ["Mảng ngẫu nhiên hoàn toàn", "Pivot luôn là phần tử nhỏ nhất hoặc lớn nhất mỗi lần chia", "Mảng có ít hơn 100 phần tử", "Mảng có số lượng phần tử lẻ"], 1, "Phân hoạch lệch (0 và n-1) làm cây đệ quy cao $n$ -> $O(n^2)$.", "Sorting", "hard"),
            ],
            created_at: now.clone(),
            updated_at: now,
        },
    ]
}

/// Generates exactly 38 realistic Vietnamese submissions across the 4 exams.
pub fn build_seed_submissions(exams: &[Exam], student_ids: &[String]) -> Vec<Submission> {
    let names = [
        ("Nguyễn Gia An", "11A1"),
        ("Trần Quốc Bình", "11A1"),
        ("Lê Mai Chi", "11A1"),
        ("Phạm Hải Dũng", "11A1"),
        ("Hoàng Thảo Em", "11A1"),
        ("Vũ Minh Khôi", "11A2"),
        ("Đặng Ngọc Linh", "11A2"),
        ("Bùi Đức Mạnh", "11A3"),
        ("Đỗ Bảo Ngọc", "11A9"),
        ("Hồ Tuấn Kiệt", "11A9"),
        ("Phan Khánh Vy", "11A9"),
        ("Ngô Hoàng Nam", "11A4"),
    ];

    // 10 + 10 + 9 + 9 = 38 submissions
    let counts = [10usize, 10usize, 9usize, 9usize];
    let mut out = Vec::new();
    let base_time = chrono::Utc::now() - chrono::Duration::days(3);

    for (e_idx, exam) in exams.iter().enumerate() {
        let take_n = counts.get(e_idx).copied().unwrap_or(8);
        let q_len = exam.questions.len();
        for i in 0..take_n {
            let (name, class_name) = names[(i + e_idx * 2) % names.len()];
            // Score distribution ~4.5 to 10.0 with natural variance
            let target_correct = match (i + e_idx) % 10 {
                0 => q_len,
                1 | 2 => q_len.saturating_sub(1),
                3 | 4 => q_len.saturating_sub(2),
                5 | 6 => (q_len * 3) / 4,
                7 => (q_len * 2) / 3,
                8 => q_len.saturating_sub(3),
                _ => q_len / 2,
            };

            let mut answers = Vec::with_capacity(q_len);
            let mut timings = Vec::with_capacity(q_len);
            let mut correct_placed = 0usize;

            for (qi, question) in exam.questions.iter().enumerate() {
                // Intentionally bias harder questions (last 2) toward higher error rate for item analysis
                let is_hard = question.difficulty == "hard";
                let should_be_correct = if is_hard && i % 3 != 0 {
                    false
                } else {
                    correct_placed < target_correct
                };

                let selected = if should_be_correct {
                    correct_placed += 1;
                    question.correct_index
                } else {
                    (question.correct_index + 1 + ((i + qi) % 3)) % question.options.len()
                };

                answers.push(AnswerEntry::mcq(question.id.clone(), Some(selected)));
                timings.push(QuestionTiming {
                    question_id: question.id.clone(),
                    time_ms: 4500 + (((i * 13 + qi * 7) % 18) as u64) * 1200,
                });
            }

            let (score, correct_count, _) = grade_answers(&exam.questions, &answers);
            let time_spent_seconds = 320 + (((i * 97 + e_idx * 53) % 720) as u64);
            let tab_switch_count = if i % 6 == 4 { 2 } else if i % 5 == 3 { 1 } else { 0 };
            let student_id = if i < student_ids.len() {
                Some(student_ids[i].clone())
            } else {
                None
            };
            let submitted_at = (base_time
                + chrono::Duration::hours((e_idx * 10 + i * 3) as i64))
            .to_rfc3339();

            out.push(Submission {
                id: Uuid::new_v4().to_string(),
                exam_id: exam.id.clone(),
                attempt_id: None,
                exam_title: exam.title.clone(),
                subject: exam.subject.clone(),
                share_code: exam.share_code.clone(),
                student_id,
                guest_session_id: None,
                student_name: name.to_string(),
                class_name: class_name.to_string(),
                answers,
                question_timings: timings,
                score,
                correct_count,
                total_questions: q_len,
                time_spent_seconds,
                tab_switch_count,
                is_late: false,
                client_id: Some(format!("seed-sub-{}-{i}", exam.share_code)),
                submitted_at: submitted_at.clone(),
                schema_version: 1,
                total_score_centi: Some((score * 100.0).round() as i64),
                max_score_centi: Some(1000),
                duration_ms: time_spent_seconds * 1000,
                submitted_at_ms: chrono::DateTime::parse_from_rfc3339(&submitted_at).map(|dt| dt.timestamp_millis()).unwrap_or(0),
                status: crate::models::GradingStatus::Graded,
                graded_by: crate::models::GradedBy::Auto,
                exam_mode: crate::models::ExamMode::Exam,
                sub_exam_code: None,
                snapshot_id: None,
                question_ids: Vec::new(),
                total_score_snapshot: None,
                section_scores: Vec::new(),
                question_results: Vec::new(),
                cheat_logs: Vec::new(),
            });
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seed_exams_and_38_submissions_have_expected_counts() {
        let exams = build_seed_exams("gv1", "gv2", "c1");
        assert_eq!(exams.len(), 4);
        assert_eq!(exams[0].share_code, "TOAN11");
        assert_eq!(exams[0].questions.len(), 12);
        assert_eq!(exams[1].share_code, "LY11PRO");
        assert_eq!(exams[1].questions.len(), 12);
        assert_eq!(exams[2].share_code, "ENG2026");
        assert_eq!(exams[2].questions.len(), 12);
        assert_eq!(exams[3].share_code, "TIN2026");
        assert_eq!(exams[3].questions.len(), 10);

        let subs = build_seed_submissions(&exams, &["s1".into(), "s2".into()]);
        assert_eq!(subs.len(), 38);
        assert!(subs.iter().all(|s| s.score >= 0.0 && s.score <= 10.0));
    }

    #[test]
    fn demo_accounts_respect_enable_flag() {
        let mut cfg = AppConfig::from_env();
        cfg.enable_demo_login = true;
        assert!(!demo_accounts_list(&cfg).is_empty());

        cfg.enable_demo_login = false;
        assert!(demo_accounts_list(&cfg).is_empty());
    }
}
