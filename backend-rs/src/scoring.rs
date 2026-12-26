use crate::error::{AppError, AppResult};
use crate::models::{
    AnswerEntry, AttemptSnapshot, CognitiveLevel, EssayGradingResult, ExamSection, GradedBy,
    GradingStatus, Question, QuestionSnapshot, QuestionType, ScoringRule, SectionScoreSummary,
    SectionScoringConfig, SectionScoringMode, SubmissionDetail,
};
use rust_decimal::prelude::ToPrimitive;
use rust_decimal::Decimal;
use std::collections::HashMap;

/// Exact conversion from integer centi-points to 2-decimal f64 without IEEE-754 drift.
pub fn centi_to_points(centi: i64) -> f64 {
    Decimal::new(centi, 2).to_f64().unwrap_or(0.0)
}

/// Exact conversion from integer milli-points (1000 = 1.000 pt) to `rust_decimal::Decimal`.
#[allow(dead_code)]
pub fn milli_to_decimal(milli: i64) -> Decimal {
    Decimal::new(milli, 3)
}

/// Exact Part II True/False progressive scoring in millipoints using `rust_decimal` (zero float drift).
#[allow(dead_code)]
pub fn score_true_false_group_milli(
    correct_sub_count: usize,
    tf_tiers_milli: &[i64; 5],
    max_points_milli: i64,
) -> i64 {
    if max_points_milli <= 0 {
        return 0;
    }
    let idx = correct_sub_count.min(4);
    let tier = tf_tiers_milli[idx].max(0);
    let tier_max = tf_tiers_milli[4].max(1);
    if max_points_milli == tier_max {
        return tier;
    }
    let scaled = (Decimal::from(tier) * Decimal::from(max_points_milli) / Decimal::from(tier_max))
        .round_dp(0);
    scaled.to_i64().unwrap_or(0).clamp(0, max_points_milli)
}

/// Applies Section-Based Scoring (`PerSectionTotal` or `PerQuestionByPart`) onto `questions`
/// using exact `rust_decimal` + Hamilton largest-remainder in millipoints (`1000 = 1.000 pt`),
/// storing exact centi-points (`points_centi`) and Part II `ScoringRule` on each question.
/// Returns total exam score in millipoints.
pub fn apply_section_scoring(
    questions: &mut [Question],
    cfg: &SectionScoringConfig,
) -> AppResult<i64> {
    // Validate monotonic non-negative Part II tiers
    for w in cfg.tf_tiers_milli.windows(2) {
        if w[0] < 0 || w[1] < w[0] {
            return Err(AppError::validation(
                "INVALID_TF_TIERS",
                "Thang điểm Phần II Đúng/Sai phải không âm và tăng dần từ 0 đến 4 ý đúng.",
            ));
        }
    }

    let part_ii_rule = ScoringRule {
        true_false_points_centi: [
            (Decimal::new(cfg.tf_tiers_milli[0], 1).round_dp(0)).to_i64().unwrap_or(0),
            (Decimal::new(cfg.tf_tiers_milli[1], 1).round_dp(0)).to_i64().unwrap_or(0),
            (Decimal::new(cfg.tf_tiers_milli[2], 1).round_dp(0)).to_i64().unwrap_or(0),
            (Decimal::new(cfg.tf_tiers_milli[3], 1).round_dp(0)).to_i64().unwrap_or(0),
            (Decimal::new(cfg.tf_tiers_milli[4], 1).round_dp(0)).to_i64().unwrap_or(0),
        ],
    };

    let mut by_sec: HashMap<ExamSection, Vec<usize>> = HashMap::new();
    for (i, q) in questions.iter().enumerate() {
        by_sec.entry(q.effective_section()).or_default().push(i);
    }

    let mut total_milli = 0_i64;
    for (sec, indices) in by_sec {
        let count = indices.len() as i64;
        if count == 0 {
            continue;
        }
        match cfg.mode {
            SectionScoringMode::PerSectionTotal => {
                if let Some(&sec_total_milli) = cfg.section_totals_milli.get(&sec) {
                    if sec_total_milli < 0 {
                        return Err(AppError::validation(
                            "INVALID_SECTION_SCORE",
                            "Tổng điểm từng phần không được âm.",
                        ));
                    }
                    let sec_total_centi = Decimal::new(sec_total_milli, 1)
                        .round_dp(0)
                        .to_i64()
                        .unwrap_or(0);
                    let base = sec_total_centi / count;
                    let rem = (sec_total_centi % count).max(0) as usize;
                    for (pos, &qi) in indices.iter().enumerate() {
                        let extra = if pos < rem { 1 } else { 0 };
                        questions[qi].points_centi = Some(base + extra);
                        if sec == ExamSection::PartIi {
                            questions[qi].scoring_rule = Some(part_ii_rule.clone());
                        }
                    }
                    total_milli += sec_total_milli;
                } else {
                    for &qi in &indices {
                        total_milli += questions[qi].effective_points_centi() * 10;
                    }
                }
            }
            SectionScoringMode::PerQuestionByPart => {
                if let Some(&per_q_milli) = cfg.per_question_milli.get(&sec) {
                    if per_q_milli < 0 {
                        return Err(AppError::validation(
                            "INVALID_SECTION_SCORE",
                            "Điểm mỗi câu theo phần không được âm.",
                        ));
                    }
                    let per_q_centi = Decimal::new(per_q_milli, 1)
                        .round_dp(0)
                        .to_i64()
                        .unwrap_or(0);
                    for &qi in &indices {
                        questions[qi].points_centi = Some(per_q_centi);
                        if sec == ExamSection::PartIi {
                            questions[qi].scoring_rule = Some(part_ii_rule.clone());
                        }
                    }
                    total_milli += per_q_milli * count;
                } else {
                    for &qi in &indices {
                        total_milli += questions[qi].effective_points_centi() * 10;
                    }
                }
            }
        }
    }

    Ok(total_milli)
}

/// Converts f64 score to integer centi-points using exact half-up rounding.
pub fn points_to_centi(pts: f64) -> i64 {
    if !pts.is_finite() {
        return 0;
    }
    (pts * 100.0).round() as i64
}

/// Rounds centi-points to a configured step (e.g. 25 = 0.25 pt) and clamps to [0, max_centi].
pub fn round_and_clamp_centi(raw_centi: i64, step_centi: i64, max_centi: i64) -> i64 {
    let clamped = raw_centi.clamp(0, max_centi.max(0));
    if step_centi <= 1 {
        return clamped;
    }
    let rounded = ((clamped as f64 / step_centi as f64).round() as i64) * step_centi;
    rounded.clamp(0, max_centi.max(0))
}

/// Scores a Part II True/False 4-statement group using integer centi-points.
/// Default rule: 0->0, 1->10 (0.1), 2->25 (0.25), 3->50 (0.5), 4->100 (1.0).
/// When `max_points_centi <= 0` (diagnostic/survey 0-point question), ALWAYS awards 0!
pub fn score_true_false_group(
    correct_sub_count: usize,
    rule: &ScoringRule,
    max_points_centi: i64,
) -> i64 {
    if max_points_centi <= 0 {
        return 0;
    }
    let idx = correct_sub_count.min(4);
    let base_centi = rule.true_false_points_centi[idx].max(0);
    if max_points_centi == 100 {
        base_centi
    } else {
        // Scale proportionally relative to the rule's max entry (normally 100)
        let rule_max = rule.true_false_points_centi[4].max(1);
        (base_centi * max_points_centi + rule_max / 2) / rule_max
    }
}

/// Validates and normalizes a Part III Short Answer strictly per Vietnam Ministry A50 standard:
/// - Maximum 4 characters
/// - Only ASCII digits `0-9`, optional leading `-` at index 0, and at most one decimal comma `,`
/// - Automatically normalizes `.` -> `,` and Unicode minus (`−`, `–`) -> `-`
/// - Rejects leading/trailing `,`, bare `-`, `-,`, or strings longer than 4 chars.
pub fn validate_a50_short_answer(raw: &str) -> Result<String, String> {
    let normalized = raw
        .trim()
        .replace(['\u{00a0}', ' '], "")
        .replace(['−', '–'], "-")
        .replace('.', ",");

    if normalized.is_empty() {
        return Err("Đáp án trả lời ngắn không được để trống.".to_string());
    }
    if normalized.chars().count() > 4 {
        return Err(format!(
            "Đáp án '{}' vượt quá 4 ký tự theo quy định trả lời ngắn (tối đa 4 ô: số 0-9, dấu '-' ở đầu và tối đa 1 dấu ',').",
            raw.trim()
        ));
    }

    let chars: Vec<char> = normalized.chars().collect();
    let mut comma_count = 0usize;
    let mut digit_count = 0usize;

    for (idx, &ch) in chars.iter().enumerate() {
        match ch {
            '0'..='9' => digit_count += 1,
            '-' => {
                if idx != 0 {
                    return Err(format!(
                        "Dấu '-' trong đáp án '{}' chỉ được phép đứng ở vị trí đầu tiên (đúng định dạng trả lời ngắn).",
                        raw.trim()
                    ));
                }
            }
            ',' => {
                comma_count += 1;
                if comma_count > 1 {
                    return Err(format!(
                        "Đáp án '{}' chỉ được phép chứa tối đa 1 dấu phẩy thập phân ','.",
                        raw.trim()
                    ));
                }
                if idx == 0 || idx == chars.len() - 1 {
                    return Err(format!(
                        "Dấu ',' trong đáp án '{}' không được nằm ở đầu hoặc cuối.",
                        raw.trim()
                    ));
                }
                if idx == 1 && chars[0] == '-' {
                    return Err(format!(
                        "Đáp án '{}' không hợp lệ (dấu ',' không thể đứng ngay sau dấu '-').",
                        raw.trim()
                    ));
                }
            }
            _ => {
                return Err(format!(
                    "Đáp án '{}' chứa ký tự '{}' không hợp lệ theo định dạng trả lời ngắn (chỉ cho phép 0-9, '-' ở đầu và ',').",
                    raw.trim(),
                    ch
                ));
            }
        }
    }

    if digit_count == 0 {
        return Err(format!(
            "Đáp án '{}' phải chứa ít nhất một chữ số 0-9.",
            raw.trim()
        ));
    }

    Ok(normalized)
}

/// Normalizes a Part III short answer: trims whitespace, collapses spaces, converts Vietnamese
/// decimal comma to dot for numeric expressions, strips leading '+', and lowercases.
pub fn normalize_short_answer(raw: &str) -> String {
    let trimmed = raw
        .trim()
        .replace('\u{00a0}', " ")
        .replace(['−', '–'], "-");
    let collapsed = trimmed.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return String::new();
    }

    // If it matches a decimal number written with comma (e.g. "-12,5", "+0,25", "12,34")
    let compact = collapsed.replace(' ', "");
    if looks_like_numeric_with_comma(&compact) {
        let dot = compact.replace(',', ".");
        return normalize_numeric_str(&dot);
    }
    if looks_like_numeric_with_dot(&compact) {
        return normalize_numeric_str(&compact);
    }

    collapsed.to_lowercase()
}

fn looks_like_numeric_with_comma(s: &str) -> bool {
    let body = s.strip_prefix('-').or_else(|| s.strip_prefix('+')).unwrap_or(s);
    if body.is_empty() {
        return false;
    }
    let comma_count = body.chars().filter(|&c| c == ',').count();
    let dot_count = body.chars().filter(|&c| c == '.').count();
    comma_count == 1
        && dot_count == 0
        && body.chars().all(|c| c.is_ascii_digit() || c == ',')
        && body.chars().any(|c| c.is_ascii_digit())
}

fn looks_like_numeric_with_dot(s: &str) -> bool {
    let body = s.strip_prefix('-').or_else(|| s.strip_prefix('+')).unwrap_or(s);
    if body.is_empty() {
        return false;
    }
    let dot_count = body.chars().filter(|&c| c == '.').count();
    let comma_count = body.chars().filter(|&c| c == ',').count();
    dot_count <= 1
        && comma_count == 0
        && body.chars().all(|c| c.is_ascii_digit() || c == '.')
        && body.chars().any(|c| c.is_ascii_digit())
}

fn normalize_numeric_str(s: &str) -> String {
    let stripped = s.strip_prefix('+').unwrap_or(s);
    if let Ok(val) = stripped.parse::<f64>() {
        if val.is_finite() {
            if val == 0.0 {
                return "0".to_string();
            }
            // Strip redundant trailing fractional zeros (e.g. "12.50" -> "12.5", "4.0" -> "4")
            let formatted = format!("{val}");
            return formatted;
        }
    }
    stripped.to_string()
}

#[allow(dead_code)]
pub fn parse_short_number(raw: &str) -> Option<f64> {
    let norm = normalize_short_answer(raw);
    if norm.is_empty() {
        return None;
    }
    let v = norm.parse::<f64>().ok()?;
    if v.is_finite() {
        Some(v)
    } else {
        None
    }
}

pub fn is_short_answer_match(
    student_raw: &str,
    accepted_answers: &[String],
    numeric_tolerance: Option<f64>,
) -> bool {
    let student_norm = normalize_short_answer(student_raw);
    if student_norm.is_empty() {
        return false;
    }
    let student_num = student_norm.parse::<f64>().ok().filter(|v| v.is_finite());

    for acc in accepted_answers {
        let acc_norm = normalize_short_answer(acc);
        if acc_norm.is_empty() {
            continue;
        }
        if student_norm == acc_norm {
            return true;
        }
        if let (Some(eps), Some(sn), Some(an)) = (
            numeric_tolerance.filter(|e| *e >= 0.0 && e.is_finite()),
            student_num,
            acc_norm.parse::<f64>().ok().filter(|v| v.is_finite()),
        ) {
            if (sn - an).abs() <= eps + 1e-12 {
                return true;
            }
        }
    }
    false
}

#[derive(Debug, Clone)]
pub struct GradedAttemptOutput {
    pub total_score_centi: i64,
    pub max_score_centi: i64,
    /// Legacy 0..10 float display score (exact centi-point division)
    pub score: f64,
    pub correct_count: usize,
    pub total_questions: usize,
    pub status: GradingStatus,
    pub graded_by: GradedBy,
    pub details: Vec<SubmissionDetail>,
    pub section_scores: Vec<SectionScoreSummary>,
    pub has_pending_essay: bool,
    pub pending_essay_question_ids: Vec<String>,
}

/// Grades an attempt against its immutable AttemptSnapshot using exact integer centi-points.
pub fn grade_snapshot(
    snapshot: &AttemptSnapshot,
    answers: &[AnswerEntry],
    existing_essay_grades: &HashMap<String, EssayGradingResult>,
    has_healthy_ai: bool,
) -> GradedAttemptOutput {
    let ans_map: HashMap<&str, &AnswerEntry> = answers
        .iter()
        .map(|a| (a.question_id.as_str(), a))
        .collect();

    let mut total_score_centi = 0i64;
    let mut max_score_centi = 0i64;
    let mut correct_count = 0usize;
    let mut details = Vec::with_capacity(snapshot.questions.len());
    let mut pending_essay_question_ids = Vec::new();
    let mut used_ai = false;
    let mut used_teacher = false;

    let mut sec_buckets: HashMap<ExamSection, (i64, i64, usize, usize)> = HashMap::new();

    for q in &snapshot.questions {
        let q_max_centi = q.points_centi.max(0);
        max_score_centi += q_max_centi;

        let entry_opt = ans_map.get(q.id.as_str()).copied();
        let (detail, awarded_centi, is_full_correct) = match q.question_type {
            QuestionType::McqSingle => {
                let selected = entry_opt.and_then(|e| e.selected_index);
                let ok = selected == Some(q.correct_index);
                let awarded = if ok { q_max_centi } else { 0 };
                (
                    build_base_detail(q, selected, ok, awarded, q_max_centi),
                    awarded,
                    ok,
                )
            }
            QuestionType::TrueFalseGroup => {
                let tf_map = entry_opt
                    .and_then(|e| e.tf_answers.clone())
                    .unwrap_or_default();
                let mut tf_correct_map = HashMap::new();
                let mut sub_correct = 0usize;
                for item in &q.true_false_items {
                    tf_correct_map.insert(item.id.clone(), item.is_true);
                    if tf_map.get(&item.id).copied() == Some(item.is_true) {
                        sub_correct += 1;
                    }
                }
                let rule = &q.scoring_rule;
                let awarded = score_true_false_group(sub_correct, rule, q_max_centi);
                let full_ok = !q.true_false_items.is_empty()
                    && sub_correct == q.true_false_items.len();
                let mut d = build_base_detail(q, None, full_ok, awarded, q_max_centi);
                d.tf_answers = Some(tf_map);
                d.tf_correct_map = Some(tf_correct_map);
                d.tf_correct_count = Some(sub_correct);
                d.true_false_items = if q.sub_item_order.len() == q.true_false_items.len() {
                    q.sub_item_order
                        .iter()
                        .filter_map(|&idx| q.true_false_items.get(idx).cloned())
                        .collect()
                } else {
                    q.true_false_items.clone()
                };
                (d, awarded, full_ok)
            }
            QuestionType::ShortAnswer => {
                let raw = entry_opt
                    .and_then(|e| e.short_answer.as_deref())
                    .unwrap_or("");
                let ok = is_short_answer_match(raw, &q.accepted_answers, q.numeric_tolerance);
                let awarded = if ok { q_max_centi } else { 0 };
                let mut d = build_base_detail(q, None, ok, awarded, q_max_centi);
                d.short_answer = entry_opt.and_then(|e| e.short_answer.clone());
                d.accepted_answers = q.accepted_answers.clone();
                (d, awarded, ok)
            }
            QuestionType::Essay => {
                let essay_text = entry_opt
                    .and_then(|e| e.essay_text.clone())
                    .unwrap_or_default();
                let essay_media_ids = entry_opt
                    .map(|e| e.essay_media_ids.clone())
                    .unwrap_or_default();
                let is_empty = essay_text.trim().is_empty() && essay_media_ids.is_empty();

                let grading = if let Some(existing) = existing_essay_grades.get(&q.id) {
                    match existing.graded_by {
                        GradedBy::Ai => used_ai = true,
                        GradedBy::Teacher => used_teacher = true,
                        GradedBy::Hybrid => {
                            used_ai = true;
                            used_teacher = true;
                        }
                        GradedBy::Auto => {}
                    }
                    Some(existing.clone())
                } else if is_empty {
                    Some(EssayGradingResult {
                        status: GradingStatus::Graded,
                        graded_by: GradedBy::Auto,
                        awarded_score_centi: Some(0),
                        max_score_centi: q_max_centi,
                        criteria_breakdown: Vec::new(),
                        strengths: Vec::new(),
                        mistakes: vec!["Thí sinh không nộp bài làm tự luận.".to_string()],
                        improvement_suggestions: Vec::new(),
                        manual_override_score_centi: None,
                        teacher_comment: None,
                        notice: None,
                        graded_at: Some(crate::models::now_iso()),
                    })
                } else {
                    pending_essay_question_ids.push(q.id.clone());
                    let status = if has_healthy_ai {
                        GradingStatus::PendingAi
                    } else {
                        GradingStatus::PendingManualReview
                    };
                    let notice = if has_healthy_ai {
                        Some("Bài làm đang chờ AI chấm theo biểu điểm rubric.".to_string())
                    } else {
                        Some("Chưa cấu hình GEMINI_API_KEYS trong môi trường (.env.example). Câu tự luận đã được chuyển sang trạng thái chờ giáo viên chấm tay (PENDING_MANUAL_REVIEW).".to_string())
                    };
                    Some(EssayGradingResult {
                        status,
                        graded_by: GradedBy::Auto,
                        awarded_score_centi: None,
                        max_score_centi: q_max_centi,
                        criteria_breakdown: Vec::new(),
                        strengths: Vec::new(),
                        mistakes: Vec::new(),
                        improvement_suggestions: Vec::new(),
                        manual_override_score_centi: None,
                        teacher_comment: None,
                        notice,
                        graded_at: None,
                    })
                };

                let awarded = grading
                    .as_ref()
                    .and_then(|g| g.manual_override_score_centi.or(g.awarded_score_centi))
                    .unwrap_or(0)
                    .clamp(0, q_max_centi);
                let full_ok = q_max_centi > 0 && awarded == q_max_centi;
                let mut d = build_base_detail(q, None, full_ok, awarded, q_max_centi);
                d.essay_text = Some(essay_text);
                d.essay_media_ids = essay_media_ids;
                d.sample_answer = q.sample_answer.clone();
                d.essay_grading = grading;
                (d, awarded, full_ok)
            }
        };

        total_score_centi += awarded_centi;
        if is_full_correct {
            correct_count += 1;
        }
        let sec = sec_buckets.entry(q.section).or_insert((0, 0, 0, 0));
        sec.0 += awarded_centi;
        sec.1 += q_max_centi;
        if is_full_correct {
            sec.2 += 1;
        }
        sec.3 += 1;
        details.push(detail);
    }

    // Legacy v1 compatibility: proportional /10.0 scaling
    let (final_score_centi, final_max_centi, display_score) = if snapshot.schema_version < 2 {
        let total_q = snapshot.questions.len();
        let legacy_centi = if total_q == 0 {
            0
        } else {
            ((correct_count as f64 / total_q as f64) * 1000.0).round() as i64
        };
        (legacy_centi, 1000, centi_to_points(legacy_centi))
    } else {
        (total_score_centi, max_score_centi, centi_to_points(total_score_centi))
    };

    let mut sections: Vec<(ExamSection, (i64, i64, usize, usize))> = sec_buckets.into_iter().collect();
    sections.sort_by_key(|(s, _)| s.sort_order());
    let section_scores = sections
        .into_iter()
        .map(|(section, (sc, mc, cc, tq))| SectionScoreSummary {
            section,
            label: section.label_vi().to_string(),
            score_centi: sc,
            max_score_centi: mc,
            correct_count: cc,
            total_questions: tq,
        })
        .collect();

    let has_pending_essay = !pending_essay_question_ids.is_empty();
    let status = if has_pending_essay {
        if has_healthy_ai {
            GradingStatus::GradingAi
        } else {
            GradingStatus::PendingManualReview
        }
    } else {
        GradingStatus::Graded
    };
    let graded_by = match (used_ai, used_teacher) {
        (true, true) => GradedBy::Hybrid,
        (true, false) => GradedBy::Ai,
        (false, true) => GradedBy::Teacher,
        (false, false) => GradedBy::Auto,
    };

    GradedAttemptOutput {
        total_score_centi: final_score_centi,
        max_score_centi: final_max_centi,
        score: display_score,
        correct_count,
        total_questions: snapshot.questions.len(),
        status,
        graded_by,
        details,
        section_scores,
        has_pending_essay,
        pending_essay_question_ids,
    }
}

/// Recomputes a submission's total centi-points after an AI grade or teacher manual override.
pub fn recompute_submission_totals(details: &[SubmissionDetail]) -> (i64, i64, usize, Vec<SectionScoreSummary>, GradingStatus, GradedBy) {
    let mut total_centi = 0i64;
    let mut max_centi = 0i64;
    let mut correct_count = 0usize;
    let mut sec_buckets: HashMap<ExamSection, (i64, i64, usize, usize)> = HashMap::new();
    let mut has_pending = false;
    let mut used_ai = false;
    let mut used_teacher = false;

    for d in details {
        let awarded = match d.question_type {
            QuestionType::Essay => {
                if let Some(g) = &d.essay_grading {
                    if matches!(g.status, GradingStatus::PendingAi | GradingStatus::GradingAi | GradingStatus::PendingManualReview) {
                        has_pending = true;
                    }
                    match g.graded_by {
                        GradedBy::Ai => used_ai = true,
                        GradedBy::Teacher => used_teacher = true,
                        GradedBy::Hybrid => {
                            used_ai = true;
                            used_teacher = true;
                        }
                        GradedBy::Auto => {}
                    }
                    g.manual_override_score_centi
                        .or(g.awarded_score_centi)
                        .unwrap_or(0)
                        .clamp(0, d.max_points_centi.max(0))
                } else {
                    d.awarded_points_centi
                }
            }
            _ => d.awarded_points_centi,
        };
        total_centi += awarded;
        max_centi += d.max_points_centi.max(0);
        if d.is_correct {
            correct_count += 1;
        }
        let b = sec_buckets.entry(d.section).or_insert((0, 0, 0, 0));
        b.0 += awarded;
        b.1 += d.max_points_centi.max(0);
        if d.is_correct {
            b.2 += 1;
        }
        b.3 += 1;
    }

    let mut sections: Vec<_> = sec_buckets.into_iter().collect();
    sections.sort_by_key(|(s, _)| s.sort_order());
    let section_scores = sections
        .into_iter()
        .map(|(section, (sc, mc, cc, tq))| SectionScoreSummary {
            section,
            label: section.label_vi().to_string(),
            score_centi: sc,
            max_score_centi: mc,
            correct_count: cc,
            total_questions: tq,
        })
        .collect();

    let status = if has_pending {
        GradingStatus::PendingManualReview
    } else {
        GradingStatus::Graded
    };
    let graded_by = match (used_ai, used_teacher) {
        (true, true) => GradedBy::Hybrid,
        (true, false) => GradedBy::Ai,
        (false, true) => GradedBy::Teacher,
        (false, false) => GradedBy::Auto,
    };

    (total_centi, max_centi, correct_count, section_scores, status, graded_by)
}

fn build_base_detail(
    q: &QuestionSnapshot,
    selected_index: Option<usize>,
    is_correct: bool,
    awarded_points_centi: i64,
    max_points_centi: i64,
) -> SubmissionDetail {
    SubmissionDetail {
        question_id: q.id.clone(),
        selected_index,
        correct_index: q.correct_index,
        is_correct,
        explanation: q.explanation.clone(),
        content: q.content.clone(),
        options: q.options.clone(),
        question_type: q.question_type,
        section: q.section,
        cognitive_level: q.cognitive_level,
        topic_tag: q.topic_tag.clone(),
        awarded_points_centi,
        max_points_centi,
        tf_answers: None,
        tf_correct_map: None,
        tf_correct_count: None,
        true_false_items: Vec::new(),
        short_answer: None,
        accepted_answers: Vec::new(),
        essay_text: None,
        essay_media_ids: Vec::new(),
        sample_answer: None,
        essay_grading: None,
        image_url: q.image_url.clone(),
        mermaid_diagram: q.mermaid_diagram.clone(),
        interactive_graph: q.interactive_graph.clone(),
        media_blocks: q.media_blocks.clone(),
        explanation_media_blocks: q.explanation_media_blocks.clone(),
    }
}

pub fn build_cognitive_and_topic_breakdown(
    details: &[SubmissionDetail],
) -> (Vec<BreakdownEntry>, Vec<BreakdownEntry>) {
    let mut cog: HashMap<CognitiveLevel, (i64, i64, usize)> = HashMap::new();
    let mut topic: HashMap<String, (i64, i64, usize)> = HashMap::new();
    for d in details {
        let ce = cog.entry(d.cognitive_level).or_insert((0, 0, 0));
        ce.0 += d.awarded_points_centi;
        ce.1 += d.max_points_centi;
        ce.2 += 1;

        let tname = if d.topic_tag.trim().is_empty() {
            "Tổng hợp".to_string()
        } else {
            d.topic_tag.trim().to_string()
        };
        let te = topic.entry(tname).or_insert((0, 0, 0));
        te.0 += d.awarded_points_centi;
        te.1 += d.max_points_centi;
        te.2 += 1;
    }

    let cog_entries = [
        (CognitiveLevel::Remember, "Nhận biết"),
        (CognitiveLevel::Understand, "Thông hiểu"),
        (CognitiveLevel::Apply, "Vận dụng"),
        (CognitiveLevel::HighApply, "Vận dụng cao"),
    ]
    .into_iter()
    .filter_map(|(k, label)| {
        let (sc, mc, cnt) = cog.get(&k).copied()?;
        let pct = if mc > 0 { ((sc as f64 / mc as f64) * 1000.0).round() / 10.0 } else { 0.0 };
        Some(BreakdownEntry {
            label: label.to_string(),
            score_centi: sc,
            max_score_centi: mc,
            percent: pct,
            question_count: cnt,
        })
    })
    .collect();

    let mut topic_entries: Vec<BreakdownEntry> = topic
        .into_iter()
        .map(|(label, (sc, mc, cnt))| {
            let pct = if mc > 0 { ((sc as f64 / mc as f64) * 1000.0).round() / 10.0 } else { 0.0 };
            BreakdownEntry {
                label,
                score_centi: sc,
                max_score_centi: mc,
                percent: pct,
                question_count: cnt,
            }
        })
        .collect();
    topic_entries.sort_by(|a, b| a.label.cmp(&b.label));
    (cog_entries, topic_entries)
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct BreakdownEntry {
    pub label: String,
    pub score_centi: i64,
    pub max_score_centi: i64,
    pub percent: f64,
    pub question_count: usize,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{ExamMode, ReviewPolicy, TrueFalseSubItem};

    #[test]
    fn true_false_progressive_scoring_exact_centi_points_no_float_drift() {
        let rule = ScoringRule::default();
        assert_eq!(score_true_false_group(0, &rule, 100), 0);
        assert_eq!(score_true_false_group(1, &rule, 100), 10);
        assert_eq!(score_true_false_group(2, &rule, 100), 25);
        assert_eq!(score_true_false_group(3, &rule, 100), 50);
        assert_eq!(score_true_false_group(4, &rule, 100), 100);

        // 0.1 + 0.25 + 0.5 MUST equal 0.85 exactly (NOT 0.8500000000000001)
        let sum_centi = score_true_false_group(1, &rule, 100)
            + score_true_false_group(2, &rule, 100)
            + score_true_false_group(3, &rule, 100);
        assert_eq!(sum_centi, 85);
        assert_eq!(centi_to_points(sum_centi), 0.85);
        assert_eq!(format!("{:.2}", centi_to_points(sum_centi)), "0.85");

        // Custom scoring rule
        let custom = ScoringRule {
            true_false_points_centi: [0, 20, 40, 70, 100],
        };
        assert_eq!(score_true_false_group(2, &custom, 100), 40);
        assert_eq!(score_true_false_group(3, &custom, 200), 140);

        // Diagnostic 0-point True/False question MUST award 0 even when all 4 statements are right!
        assert_eq!(score_true_false_group(4, &rule, 0), 0);
        assert_eq!(score_true_false_group(2, &rule, 0), 0);
        assert_eq!(score_true_false_group(4, &rule, -10), 0);
    }

    #[test]
    fn a50_short_answer_4_char_standard_validation() {
        assert_eq!(validate_a50_short_answer("2,5").unwrap(), "2,5");
        assert_eq!(validate_a50_short_answer("2.5").unwrap(), "2,5");
        assert_eq!(validate_a50_short_answer("-1,5").unwrap(), "-1,5");
        assert_eq!(validate_a50_short_answer("−0.5").unwrap(), "-0,5");
        assert_eq!(validate_a50_short_answer("1234").unwrap(), "1234");
        assert_eq!(validate_a50_short_answer("-999").unwrap(), "-999");
        assert_eq!(validate_a50_short_answer(" 0 ").unwrap(), "0");

        // Invalid per A50
        assert!(validate_a50_short_answer("").is_err());
        assert!(validate_a50_short_answer("12345").is_err());
        assert!(validate_a50_short_answer("-12,5").is_err()); // 5 chars
        assert!(validate_a50_short_answer("1-2").is_err()); // '-' not at index 0
        assert!(validate_a50_short_answer(",5").is_err()); // leading comma
        assert!(validate_a50_short_answer("5,").is_err()); // trailing comma
        assert!(validate_a50_short_answer("-,5").is_err()); // comma after minus
        assert!(validate_a50_short_answer("1,2,").is_err()); // multiple commas
        assert!(validate_a50_short_answer("12a").is_err()); // alpha char
        assert!(validate_a50_short_answer("-").is_err()); // bare minus
    }

    #[test]
    fn short_answer_normalization_comma_dot_and_epsilon() {
        assert_eq!(normalize_short_answer("  -12,50  "), "-12.5");
        assert_eq!(normalize_short_answer("+0,25"), "0.25");
        assert_eq!(normalize_short_answer("−3,0"), "-3");
        assert_eq!(normalize_short_answer("  Hà   Nội "), "hà nội");

        assert!(is_short_answer_match("12,5", &["12.5".to_string()], None));
        assert!(is_short_answer_match(" -0,50 ", &["-0.5".to_string()], None));
        assert!(is_short_answer_match("3.14", &["3.14159".to_string()], Some(0.01)));
        assert!(!is_short_answer_match("3.2", &["3.14159".to_string()], Some(0.01)));
        assert!(is_short_answer_match("CO2", &["h2o".to_string(), "co2".to_string()], None));
        assert!(!is_short_answer_match("", &["".to_string()], None));
    }

    #[test]
    fn full_a50_snapshot_grading_with_all_four_types() {
        let rule = ScoringRule::default();
        let snap = AttemptSnapshot {
            attempt_id: "att-1".into(),
            exam_id: "ex-1".into(),
            attempt_seed: "seed-1".into(),
            schema_version: 2,
            sub_exam_code: Some("101".into()),
            exam_mode: ExamMode::Exam,
            review_policy: ReviewPolicy::ImmediateFull,
            available_to_ms: None,
            scoring_rule: rule.clone(),
            section_scoring: None,
            section_order: Vec::new(),
            hide_group_titles: false,
            restart_numbering_per_part: false,
            total_score_centi: None,
            passages: Vec::new(),
            created_at_ms: 1000,
            questions: vec![
                QuestionSnapshot {
                    id: "q1".into(),
                    section: ExamSection::PartI,
                    question_type: QuestionType::McqSingle,
                    content: "1+1?".into(),
                    options: vec!["1".into(), "2".into(), "3".into(), "4".into()],
                    option_order: vec![0, 1, 2, 3],
                    correct_index: 1,
                    pinned_option_indices: vec![],
                    true_false_items: vec![],
                    sub_item_order: vec![],
                    accepted_answers: vec![],
                    numeric_tolerance: None,
                    unit: None,
                    sample_answer: None,
                    rubric_criteria: vec![],
                    rounding_step_centi: None,
                    allow_essay_images: false,
                    points_centi: 25,
                    scoring_rule: rule.clone(),
                    explanation: "2".into(),
                    hint: String::new(),
                    topic_tag: "Số học".into(),
                    chapter: String::new(),
                    cognitive_level: CognitiveLevel::Remember,
                    difficulty: "easy".into(),
                    image_url: None,
                    media_urls: vec![],
                    passage_id: None,
                    mermaid_diagram: None,
                    interactive_graph: None,
                    media_blocks: vec![],
                    explanation_media_blocks: vec![],
                },
                QuestionSnapshot {
                    id: "q2".into(),
                    section: ExamSection::PartIi,
                    question_type: QuestionType::TrueFalseGroup,
                    content: "Xét hàm y=x^2".into(),
                    options: vec![],
                    option_order: vec![],
                    correct_index: 0,
                    pinned_option_indices: vec![],
                    true_false_items: vec![
                        TrueFalseSubItem { id: "a".into(), content: "a".into(), is_true: true },
                        TrueFalseSubItem { id: "b".into(), content: "b".into(), is_true: false },
                        TrueFalseSubItem { id: "c".into(), content: "c".into(), is_true: true },
                        TrueFalseSubItem { id: "d".into(), content: "d".into(), is_true: false },
                    ],
                    sub_item_order: vec![0, 1, 2, 3],
                    accepted_answers: vec![],
                    numeric_tolerance: None,
                    unit: None,
                    sample_answer: None,
                    rubric_criteria: vec![],
                    rounding_step_centi: None,
                    allow_essay_images: false,
                    points_centi: 100,
                    scoring_rule: rule.clone(),
                    explanation: String::new(),
                    hint: String::new(),
                    topic_tag: "Hàm số".into(),
                    chapter: String::new(),
                    cognitive_level: CognitiveLevel::Understand,
                    difficulty: "medium".into(),
                    image_url: None,
                    media_urls: vec![],
                    passage_id: None,
                    mermaid_diagram: None,
                    interactive_graph: None,
                    media_blocks: vec![],
                    explanation_media_blocks: vec![],
                },
                QuestionSnapshot {
                    id: "q3".into(),
                    section: ExamSection::PartIii,
                    question_type: QuestionType::ShortAnswer,
                    content: "Tính 25/2".into(),
                    options: vec![],
                    option_order: vec![],
                    correct_index: 0,
                    pinned_option_indices: vec![],
                    true_false_items: vec![],
                    sub_item_order: vec![],
                    accepted_answers: vec!["12.5".into()],
                    numeric_tolerance: Some(0.01),
                    unit: None,
                    sample_answer: None,
                    rubric_criteria: vec![],
                    rounding_step_centi: None,
                    allow_essay_images: false,
                    points_centi: 50,
                    scoring_rule: rule.clone(),
                    explanation: String::new(),
                    hint: String::new(),
                    topic_tag: "Số học".into(),
                    chapter: String::new(),
                    cognitive_level: CognitiveLevel::Apply,
                    difficulty: "medium".into(),
                    image_url: None,
                    media_urls: vec![],
                    passage_id: None,
                    mermaid_diagram: None,
                    interactive_graph: None,
                    media_blocks: vec![],
                    explanation_media_blocks: vec![],
                },
                QuestionSnapshot {
                    id: "q4".into(),
                    section: ExamSection::PartIv,
                    question_type: QuestionType::Essay,
                    content: "Chứng minh".into(),
                    options: vec![],
                    option_order: vec![],
                    correct_index: 0,
                    pinned_option_indices: vec![],
                    true_false_items: vec![],
                    sub_item_order: vec![],
                    accepted_answers: vec![],
                    numeric_tolerance: None,
                    unit: None,
                    sample_answer: Some("Lời giải mẫu".into()),
                    rubric_criteria: vec![],
                    rounding_step_centi: Some(25),
                    allow_essay_images: true,
                    points_centi: 200,
                    scoring_rule: rule,
                    explanation: String::new(),
                    hint: String::new(),
                    topic_tag: "Đại số".into(),
                    chapter: String::new(),
                    cognitive_level: CognitiveLevel::HighApply,
                    difficulty: "hard".into(),
                    image_url: None,
                    media_urls: vec![],
                    passage_id: None,
                    mermaid_diagram: None,
                    interactive_graph: None,
                    media_blocks: vec![],
                    explanation_media_blocks: vec![],
                },
            ],
        };

        let mut tf = HashMap::new();
        tf.insert("a".into(), true);
        tf.insert("b".into(), false);
        tf.insert("c".into(), true);
        tf.insert("d".into(), true); // wrong -> 3/4 correct => 50 centi-pts (0.5)

        let answers = vec![
            AnswerEntry::mcq("q1".into(), Some(1)), // +25
            AnswerEntry { question_id: "q2".into(), selected_index: None, tf_answers: Some(tf), short_answer: None, essay_text: None, essay_media_ids: vec![] }, // +50
            AnswerEntry { question_id: "q3".into(), selected_index: None, tf_answers: None, short_answer: Some("12,5".into()), essay_text: None, essay_media_ids: vec![] }, // +50
            AnswerEntry { question_id: "q4".into(), selected_index: None, tf_answers: None, short_answer: None, essay_text: Some("Bài làm của em".into()), essay_media_ids: vec![] }, // pending
        ];

        // No Gemini keys => PENDING_MANUAL_REVIEW (NO fake score!)
        let res = grade_snapshot(&snap, &answers, &HashMap::new(), false);
        assert_eq!(res.total_score_centi, 125); // 0.25 + 0.50 + 0.50 + 0 = 1.25
        assert_eq!(res.score, 1.25);
        assert_eq!(res.max_score_centi, 375);
        assert_eq!(res.status, GradingStatus::PendingManualReview);
        assert!(res.has_pending_essay);
        assert_eq!(res.pending_essay_question_ids, vec!["q4"]);
        assert!(res.details[3].essay_grading.as_ref().unwrap().awarded_score_centi.is_none());
    }
}
