use crate::auth::{hash_password, verify_password};
use crate::error::{AppError, AppResult};
use crate::models::{Exam, QuestionBank, ReviewPolicy, Role, User, Visibility};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};

pub const SUBMIT_GRACE_MS: i64 = 15_000;
const ROOM_TOKEN_TTL_SECS: i64 = 4 * 60 * 60;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct RoomTokenClaims {
    sub: String, // exam_id
    scope: String,
    exp: usize,
    iat: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReviewAccessLevel {
    Full,
    ScoreOnly,
    Disabled,
}

pub fn hash_exam_password(plain: &str) -> AppResult<String> {
    let trimmed = plain.trim();
    if trimmed.is_empty() {
        return Err(AppError::bad_request("Mật khẩu vào thi không được để trống."));
    }
    hash_password(trimmed)
}

pub fn verify_exam_password(plain: &str, hash: &str) -> bool {
    verify_password(plain.trim(), hash)
}

pub fn sign_exam_room_token(exam_id: &str, secret: &str) -> AppResult<String> {
    let now = chrono::Utc::now().timestamp();
    let claims = RoomTokenClaims {
        sub: exam_id.to_string(),
        scope: "exam_room".to_string(),
        iat: now.max(0) as usize,
        exp: (now + ROOM_TOKEN_TTL_SECS).max(0) as usize,
    };
    encode(
        &Header::new(Algorithm::HS256),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|_| AppError::internal("Không thể cấp token phòng thi."))
}

pub fn verify_exam_room_token(token: &str, expected_exam_id: &str, secret: &str) -> bool {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.validate_exp = true;
    let Ok(data) = decode::<RoomTokenClaims>(
        token.trim(),
        &DecodingKey::from_secret(secret.as_bytes()),
        &validation,
    ) else {
        return false;
    };
    data.claims.scope == "exam_room" && data.claims.sub == expected_exam_id
}

pub fn extract_room_token(headers: &axum::http::HeaderMap) -> Option<String> {
    headers
        .get("x-exam-room-token")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub fn parse_iso_ms(iso: Option<&str>) -> Option<i64> {
    let s = iso?.trim();
    if s.is_empty() {
        return None;
    }
    chrono::DateTime::parse_from_rfc3339(s)
        .ok()
        .map(|dt| dt.timestamp_millis())
        .or_else(|| {
            // Accept HTML datetime-local format YYYY-MM-DDTHH:MM (treated as UTC+7 or UTC)
            chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M")
                .ok()
                .map(|ndt| ndt.and_utc().timestamp_millis())
        })
}

pub fn check_exam_schedule(
    available_from: Option<&str>,
    available_to: Option<&str>,
    now_ms: i64,
    is_submit: bool,
) -> AppResult<()> {
    if let Some(from_ms) = parse_iso_ms(available_from) {
        if now_ms < from_ms {
            return Err(AppError::forbidden(
                "EXAM_NOT_OPEN_YET",
                "Đề thi chưa đến giờ mở. Vui lòng quay lại khi hết thời gian đếm ngược.",
            ));
        }
    }
    if let Some(to_ms) = parse_iso_ms(available_to) {
        let limit = if is_submit {
            to_ms.saturating_add(SUBMIT_GRACE_MS)
        } else {
            to_ms
        };
        if now_ms > limit {
            return Err(AppError::forbidden(
                "EXAM_ENDED",
                "Đề thi đã hết khung thời gian mở.",
            ));
        }
    }
    Ok(())
}

/// `max_attempts == 0` means Unlimited attempts.
pub fn check_max_attempts(max_attempts: u32, prior_attempts: u64) -> AppResult<()> {
    if max_attempts == 0 {
        return Ok(());
    }
    if prior_attempts >= max_attempts as u64 {
        return Err(AppError::forbidden(
            "MAX_ATTEMPTS_REACHED",
            format!("Bạn đã hết số lượt làm bài cho phép ({max_attempts} lượt)."),
        ));
    }
    Ok(())
}

pub fn evaluate_review_access(
    policy: ReviewPolicy,
    available_to_ms: Option<i64>,
    now_ms: i64,
) -> ReviewAccessLevel {
    match policy {
        ReviewPolicy::ImmediateFull => ReviewAccessLevel::Full,
        ReviewPolicy::ScoreOnly => ReviewAccessLevel::ScoreOnly,
        ReviewPolicy::Disabled => ReviewAccessLevel::Disabled,
        ReviewPolicy::AfterDeadline => match available_to_ms {
            Some(to_ms) if now_ms >= to_ms => ReviewAccessLevel::Full,
            _ => ReviewAccessLevel::ScoreOnly,
        },
    }
}

/// Both Teachers AND Students can manage exams they own; Admins can manage all.
pub fn can_manage_exam(exam: &Exam, user: &User) -> bool {
    user.role.is_admin() || exam.creator_id == user.id
}

pub fn can_manage_bank(bank: &QuestionBank, user: &User) -> bool {
    user.role.is_admin() || bank.owner_id == user.id
}

pub fn can_view_bank(bank: &QuestionBank, user: &User) -> bool {
    if can_manage_bank(bank, user) {
        return true;
    }
    matches!(bank.visibility, Visibility::PublicCommunity | Visibility::LinkOnly)
}

/// Asynchronous bank viewer check that also resolves `Visibility::ClassAssigned`
/// (students/co-teachers enrolled in any class owned by the bank's owner).
pub async fn can_view_bank_with_db(
    db: &mongodb::Database,
    bank: &QuestionBank,
    user: &User,
) -> bool {
    if can_view_bank(bank, user) {
        return true;
    }
    if bank.visibility == Visibility::ClassAssigned {
        let filter = mongodb::bson::doc! {
            "teacher_id": &bank.owner_id,
            "$or": [
                { "student_ids": &user.id },
                { "co_teacher_ids": &user.id }
            ]
        };
        if let Ok(Some(_)) = db
            .collection::<mongodb::bson::Document>("classes")
            .find_one(filter)
            .await
        {
            return true;
        }
    }
    false
}

pub fn can_manage_matrix(matrix: &crate::models::ExamMatrix, user: &User) -> bool {
    user.role.is_admin() || matrix.owner_id == user.id
}

pub fn can_view_matrix(matrix: &crate::models::ExamMatrix, user: &User) -> bool {
    if can_manage_matrix(matrix, user) {
        return true;
    }
    matches!(
        matrix.visibility,
        Visibility::PublicCommunity | Visibility::LinkOnly
    )
}

/// Checks if a MongoDB error is a duplicate key error (E11000).
pub fn is_duplicate_key_error(err: &mongodb::error::Error) -> bool {
    let msg = err.to_string();
    msg.contains("E11000") || msg.contains("duplicate key")
}

/// Strictly validates roles allowed on public self-registration (`/api/auth/register`).
/// `ADMIN` (or any unknown role) is strictly forbidden (`403 FORBIDDEN`) to prevent privilege escalation.
pub fn parse_public_register_role(raw: Option<&str>) -> AppResult<Role> {
    let Some(s) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(Role::Student);
    };
    match s.to_lowercase().as_str() {
        "student" | "học sinh" | "hoc_sinh" | "hs" => Ok(Role::Student),
        "teacher" | "giáo viên" | "giao_vien" | "gv" => Ok(Role::Teacher),
        "admin" | "quản trị" | "quan_tri" | "quản trị viên" | "superadmin" | "super_admin" | "moderator" | "mod" | "root" => {
            Err(AppError::forbidden(
                "ADMIN_SELF_REGISTER_BLOCKED",
                "Không được phép tự đăng ký tài khoản Quản trị hoặc Kiểm duyệt.",
            ))
        }
        _ => Err(AppError::validation(
            "INVALID_ROLE",
            "Vai trò đăng ký chỉ chấp nhận Học sinh (STUDENT) hoặc Giáo viên (TEACHER).",
        )),
    }
}

/// Strict RBAC boundary for managing a target user account:
/// - `ADMIN` can manage any user account.
/// - `TEACHER` can manage ONLY `STUDENT` accounts enrolled in their own classes (`managed_student_ids`).
/// - `STUDENT` cannot manage other users.
pub fn can_teacher_manage_student(
    actor: &User,
    target: &User,
    managed_student_ids: &[String],
) -> bool {
    match actor.role {
        Role::SuperAdmin | Role::Admin => true,
        Role::Moderator | Role::Teacher => {
            target.role == Role::Student && managed_student_ids.iter().any(|id| id == &target.id)
        }
        Role::Student => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::now_iso;

    fn user(id: &str, role: Role) -> User {
        User {
            id: id.into(),
            username: id.into(),
            email: String::new(),
            full_name: id.into(),
            role,
            password_hash: String::new(),
            is_active: true,
            email_verified: false,
            education_level: String::new(),
            grade_level: String::new(),
            school_name: None,
            muted_until_ms: None,
            dashboard_layout: Vec::new(),
            default_graphics_tier: None,
            token_version: 0,
            created_at: now_iso(),
            updated_at: now_iso(),
        }
    }

    #[test]
    fn password_hash_and_room_token_roundtrip() {
        let hash = hash_exam_password("Toan@2026").expect("hash");
        assert!(verify_exam_password("Toan@2026", &hash));
        assert!(!verify_exam_password("wrong", &hash));

        let secret = "room-token-test-secret-key-2026-abcdef";
        let tok = sign_exam_room_token("exam-42", secret).expect("tok");
        assert!(verify_exam_room_token(&tok, "exam-42", secret));
        assert!(!verify_exam_room_token(&tok, "exam-99", secret));
        assert!(!verify_exam_room_token(&tok, "exam-42", "wrong-secret"));
    }

    #[test]
    fn schedule_window_and_unlimited_attempts() {
        let from = "2026-12-01T08:00:00Z";
        let to = "2026-12-03T16:59:00Z";
        let before = parse_iso_ms(Some("2026-12-01T07:59:00Z")).unwrap();
        let inside = parse_iso_ms(Some("2026-12-02T12:00:00Z")).unwrap();
        let grace = parse_iso_ms(Some("2026-12-03T16:59:10Z")).unwrap();
        let late = parse_iso_ms(Some("2026-12-03T17:00:00Z")).unwrap();

        assert!(check_exam_schedule(Some(from), Some(to), before, false).is_err());
        assert!(check_exam_schedule(Some(from), Some(to), inside, false).is_ok());
        assert!(check_exam_schedule(Some(from), Some(to), grace, false).is_err());
        assert!(check_exam_schedule(Some(from), Some(to), grace, true).is_ok());
        assert!(check_exam_schedule(Some(from), Some(to), late, true).is_err());

        // Unlimited attempts when max_attempts == 0
        assert!(check_max_attempts(0, 9999).is_ok());
        assert!(check_max_attempts(2, 1).is_ok());
        assert!(check_max_attempts(2, 2).is_err());
    }

    #[test]
    fn review_policy_enforcement() {
        let deadline = 1_000_000i64;
        assert_eq!(evaluate_review_access(ReviewPolicy::ImmediateFull, None, 500), ReviewAccessLevel::Full);
        assert_eq!(evaluate_review_access(ReviewPolicy::ScoreOnly, None, 500), ReviewAccessLevel::ScoreOnly);
        assert_eq!(evaluate_review_access(ReviewPolicy::Disabled, None, 500), ReviewAccessLevel::Disabled);
        assert_eq!(evaluate_review_access(ReviewPolicy::AfterDeadline, Some(deadline), 500_000), ReviewAccessLevel::ScoreOnly);
        assert_eq!(evaluate_review_access(ReviewPolicy::AfterDeadline, Some(deadline), 1_000_000), ReviewAccessLevel::Full);
        assert_eq!(evaluate_review_access(ReviewPolicy::AfterDeadline, None, 1_000_000), ReviewAccessLevel::ScoreOnly);
    }

    #[test]
    fn student_ownership_rbac() {
        let student_a = user("stu-a", Role::Student);
        let student_b = user("stu-b", Role::Student);
        let admin = user("adm", Role::Admin);
        let bank = QuestionBank {
            id: "b1".into(),
            owner_id: "stu-a".into(),
            owner_name: "A".into(),
            name: "Private".into(),
            description: String::new(),
            subject: "Toán".into(),
            grade: "12".into(),
            grade_level: "12".into(),
            visibility: Visibility::Private,
            share_slug: None,
            share_slug_normalized: None,
            allow_clone: true,
            author_display: "A".into(),
            clone_count: 0,
            cloned_from_id: None,
            tags: vec![],
            created_at: now_iso(),
            updated_at: now_iso(),
        };
        assert!(can_manage_bank(&bank, &student_a));
        assert!(!can_manage_bank(&bank, &student_b));
        assert!(!can_view_bank(&bank, &student_b));
        assert!(can_manage_bank(&bank, &admin));
    }

    #[test]
    fn public_register_allows_student_and_teacher_blocks_admin() {
        assert_eq!(parse_public_register_role(None).unwrap(), Role::Student);
        assert_eq!(parse_public_register_role(Some("")).unwrap(), Role::Student);
        assert_eq!(parse_public_register_role(Some("STUDENT")).unwrap(), Role::Student);
        assert_eq!(parse_public_register_role(Some("teacher")).unwrap(), Role::Teacher);
        assert_eq!(parse_public_register_role(Some("Giáo viên")).unwrap(), Role::Teacher);

        assert!(parse_public_register_role(Some("ADMIN")).is_err());
        assert!(parse_public_register_role(Some("admin")).is_err());
        assert!(parse_public_register_role(Some("QUAN_TRI")).is_err());
        assert!(parse_public_register_role(Some("superadmin")).is_err());
        assert!(parse_public_register_role(Some("unknown")).is_err());
    }

    #[test]
    fn teacher_can_only_manage_students_in_own_classes() {
        let admin = user("adm", Role::Admin);
        let t1 = user("t1", Role::Teacher);
        let t2 = user("t2", Role::Teacher);
        let s_in = user("s-in", Role::Student);
        let s_out = user("s-out", Role::Student);
        let t1_students = vec!["s-in".to_string()];

        assert!(can_teacher_manage_student(&t1, &s_in, &t1_students));
        assert!(!can_teacher_manage_student(&t1, &s_out, &t1_students));
        assert!(!can_teacher_manage_student(&t1, &t2, &t1_students));
        assert!(!can_teacher_manage_student(&t1, &admin, &t1_students));
        assert!(!can_teacher_manage_student(&s_in, &s_out, &t1_students));
        assert!(can_teacher_manage_student(&admin, &t1, &[]));
        assert!(can_teacher_manage_student(&admin, &s_out, &[]));
    }
}
