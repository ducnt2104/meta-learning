use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

/// Exact fixed-point scale: 1000 millipoints = 1.000 point.
pub const MILLI_SCALE: i64 = 1000;

/// Default Vietnam THPT 2025+ Part II True/False 4-statement rubric in millipoints:
/// 0 -> 0.000, 1 -> 0.100, 2 -> 0.250, 3 -> 0.500, 4 -> 1.000.
pub const DEFAULT_TF_TIERS_MILLI: [i64; 5] = [0, 100, 250, 500, 1000];

pub const ALL_SECTIONS: [ExamSection; 4] = [
    ExamSection::PartI,
    ExamSection::PartIi,
    ExamSection::PartIii,
    ExamSection::PartIv,
];

fn default_tf_tiers_milli() -> [i64; 5] {
    DEFAULT_TF_TIERS_MILLI
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Default)]
pub enum ExamSection {
    #[default]
    #[serde(
        rename = "PART_I",
        alias = "part_i",
        alias = "part_1",
        alias = "PartI",
        alias = "I"
    )]
    PartI,
    #[serde(
        rename = "PART_II",
        alias = "part_ii",
        alias = "part_2",
        alias = "PartIi",
        alias = "II"
    )]
    PartIi,
    #[serde(
        rename = "PART_III",
        alias = "part_iii",
        alias = "part_3",
        alias = "PartIii",
        alias = "III"
    )]
    PartIii,
    #[serde(
        rename = "PART_IV",
        alias = "part_iv",
        alias = "part_4",
        alias = "PartIv",
        alias = "IV"
    )]
    PartIv,
}

impl ExamSection {
    pub fn label_vi(self) -> &'static str {
        match self {
            ExamSection::PartI => "Phần I — Trắc nghiệm nhiều lựa chọn",
            ExamSection::PartIi => "Phần II — Trắc nghiệm Đúng/Sai",
            ExamSection::PartIii => "Phần III — Trả lời ngắn",
            ExamSection::PartIv => "Phần IV — Tự luận",
        }
    }

    pub fn default_question_points_milli(self) -> i64 {
        match self {
            ExamSection::PartI => 250,
            ExamSection::PartIi => 1000,
            ExamSection::PartIii => 500,
            ExamSection::PartIv => 1000,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
pub enum QuestionType {
    #[default]
    #[serde(
        rename = "MCQ_SINGLE",
        alias = "mcq_single",
        alias = "McqSingle",
        alias = "mcq"
    )]
    McqSingle,
    #[serde(
        rename = "TRUE_FALSE_GROUP",
        alias = "true_false_group",
        alias = "TrueFalseGroup",
        alias = "true_false"
    )]
    TrueFalseGroup,
    #[serde(
        rename = "SHORT_ANSWER",
        alias = "short_answer",
        alias = "ShortAnswer"
    )]
    ShortAnswer,
    #[serde(rename = "ESSAY", alias = "essay", alias = "Essay")]
    Essay,
}

impl QuestionType {
    pub fn default_section(self) -> ExamSection {
        match self {
            QuestionType::McqSingle => ExamSection::PartI,
            QuestionType::TrueFalseGroup => ExamSection::PartIi,
            QuestionType::ShortAnswer => ExamSection::PartIii,
            QuestionType::Essay => ExamSection::PartIv,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum SectionScoringMode {
    #[default]
    #[serde(
        rename = "per_section_total",
        alias = "PerSectionTotal",
        alias = "PER_SECTION_TOTAL",
        alias = "section_total",
        alias = "mode_1"
    )]
    PerSectionTotal,
    #[serde(
        rename = "per_question_by_part",
        alias = "PerQuestionByPart",
        alias = "PER_QUESTION_BY_PART",
        alias = "per_question",
        alias = "mode_2"
    )]
    PerQuestionByPart,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SectionScoringConfig {
    #[serde(default)]
    pub mode: SectionScoringMode,
    #[serde(default)]
    pub section_totals_milli: HashMap<ExamSection, i64>,
    #[serde(default)]
    pub per_question_milli: HashMap<ExamSection, i64>,
    #[serde(default = "default_tf_tiers_milli")]
    pub tf_tiers_milli: [i64; 5],
}

impl Default for SectionScoringConfig {
    fn default() -> Self {
        Self {
            mode: SectionScoringMode::PerSectionTotal,
            section_totals_milli: HashMap::new(),
            per_question_milli: HashMap::new(),
            tf_tiers_milli: DEFAULT_TF_TIERS_MILLI,
        }
    }
}

/// Converts exact integer millipoints to f64 display value without accumulation drift.
pub fn milli_to_points(milli: i64) -> f64 {
    (milli as f64) / (MILLI_SCALE as f64)
}

/// Formats integer millipoints cleanly without trailing zeros (e.g. `250 -> "0.25"`, `1000 -> "1"`).
pub fn format_milli(milli: i64) -> String {
    let neg = milli < 0;
    let abs = milli.unsigned_abs();
    let whole = abs / 1000;
    let frac = abs % 1000;
    let sign = if neg { "-" } else { "" };
    if frac == 0 {
        format!("{}{}", sign, whole)
    } else if frac.is_multiple_of(100) {
        format!("{}{}.{}", sign, whole, frac / 100)
    } else if frac.is_multiple_of(10) {
        format!("{}{}.{:02}", sign, whole, frac / 10)
    } else {
        format!("{}{}.{:03}", sign, whole, frac)
    }
}

/// Rounds integer millipoints to a configured step (half-up) and clamps to `[0, max_milli]`.
pub fn round_and_clamp_milli(raw_milli: i64, step_milli: i64, max_milli: i64) -> i64 {
    let upper = max_milli.max(0);
    let clamped = raw_milli.clamp(0, upper);
    if step_milli <= 1 {
        return clamped;
    }
    let step = step_milli as i128;
    let val = clamped as i128;
    let rounded = ((val + step / 2) / step) * step;
    (rounded as i64).clamp(0, upper)
}

/// Exact integer distribution of `section_total_milli` across `count` questions.
/// Returns `(per_question_vec, base_milli, remainder_milli)` where `sum(per_question_vec) == section_total_milli`.
pub fn distribute_section_total_milli(section_total_milli: i64, count: usize) -> (Vec<i64>, i64, i64) {
    if count == 0 {
        return (Vec::new(), 0, 0);
    }
    let total = section_total_milli.max(0);
    let n = count as i64;
    let base = total / n;
    let rem = total % n;
    let mut out = Vec::with_capacity(count);
    for i in 0..count {
        if (i as i64) < rem {
            out.push(base + 1);
        } else {
            out.push(base);
        }
    }
    (out, base, rem)
}

/// Exact integer scoring for Part II True/False 4-statement question using customizable tiers.
/// Scales proportionally via exact `i128` half-up rounding when `question_max_milli != tf_tiers_milli[4]`.
pub fn score_true_false_milli(
    correct_sub_count: usize,
    tf_tiers_milli: &[i64; 5],
    question_max_milli: i64,
) -> i64 {
    if question_max_milli <= 0 {
        return 0;
    }
    let idx = correct_sub_count.min(4);
    let tier = tf_tiers_milli[idx].max(0);
    let tier_max = tf_tiers_milli[4];
    if tier_max <= 0 {
        return 0;
    }
    if question_max_milli == tier_max {
        return tier.min(question_max_milli);
    }
    let scaled = ((tier as i128) * (question_max_milli as i128) + (tier_max as i128) / 2)
        / (tier_max as i128);
    (scaled as i64).clamp(0, question_max_milli)
}

#[derive(Debug, Clone, Deserialize)]
pub struct ScoringQuestionSpec {
    #[serde(alias = "question_id", default)]
    pub id: String,
    #[serde(default)]
    pub section: Option<ExamSection>,
    #[serde(default)]
    pub question_type: Option<QuestionType>,
    #[serde(default)]
    pub points_milli: Option<i64>,
    #[serde(default)]
    pub points_centi: Option<i64>,
}

impl ScoringQuestionSpec {
    fn resolved_section(&self) -> ExamSection {
        if let Some(sec) = self.section {
            return sec;
        }
        if let Some(qt) = self.question_type {
            return qt.default_section();
        }
        ExamSection::PartI
    }

    fn explicit_points_milli(&self) -> Option<i64> {
        self.points_milli
            .or_else(|| self.points_centi.map(|c| c.saturating_mul(10)))
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct ScoringValidationRequest {
    #[serde(default)]
    pub mode: SectionScoringMode,
    #[serde(default)]
    pub target_total_milli: Option<i64>,
    #[serde(default)]
    pub section_counts: HashMap<ExamSection, usize>,
    #[serde(default)]
    pub questions: Vec<ScoringQuestionSpec>,
    #[serde(default)]
    pub section_totals_milli: HashMap<ExamSection, i64>,
    #[serde(default)]
    pub per_question_milli: HashMap<ExamSection, i64>,
    #[serde(default = "default_tf_tiers_milli")]
    pub tf_tiers_milli: [i64; 5],
    #[serde(default)]
    pub rounding_step_milli: i64,
    #[serde(default)]
    pub strict_target: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ScoringIssue {
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub section: Option<ExamSection>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SectionValidationBreakdown {
    pub section: ExamSection,
    pub label: String,
    pub question_count: usize,
    pub section_total_milli: i64,
    pub section_total_points: f64,
    pub section_total_display: String,
    pub per_question_base_milli: i64,
    pub per_question_max_milli: i64,
    pub has_remainder: bool,
    pub remainder_milli: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScoringValidationResult {
    pub valid: bool,
    pub mode: SectionScoringMode,
    pub errors: Vec<ScoringIssue>,
    pub warnings: Vec<ScoringIssue>,
    pub total_questions: usize,
    pub total_max_milli: i64,
    pub total_max_points: f64,
    pub total_max_display: String,
    pub target_total_milli: Option<i64>,
    pub delta_milli: Option<i64>,
    pub tf_tiers_milli: [i64; 5],
    pub sections: Vec<SectionValidationBreakdown>,
    pub per_question_points_milli: HashMap<String, i64>,
}

pub fn validate_exam_scoring_impl(config_json: &str) -> Result<ScoringValidationResult, String> {
    let req: ScoringValidationRequest =
        serde_json::from_str(config_json).map_err(|e| format!("config_json không hợp lệ: {}", e))?;

    let mut errors: Vec<ScoringIssue> = Vec::new();
    let mut warnings: Vec<ScoringIssue> = Vec::new();

    if req.rounding_step_milli < 0 {
        errors.push(ScoringIssue {
            code: "NEGATIVE_ROUNDING_STEP".to_string(),
            section: None,
            message: "Bước làm tròn điểm không được âm.".to_string(),
        });
    }

    if let Some(target) = req.target_total_milli {
        if target < 0 {
            errors.push(ScoringIssue {
                code: "NEGATIVE_TARGET_TOTAL".to_string(),
                section: None,
                message: "Tổng điểm mục tiêu không được âm.".to_string(),
            });
        }
    }

    // Validate Part II custom tiered rubric [0, 1, 2, 3, 4]
    if req.tf_tiers_milli.iter().any(|&v| v < 0) {
        errors.push(ScoringIssue {
            code: "NEGATIVE_TF_TIER".to_string(),
            section: Some(ExamSection::PartIi),
            message: "Các mốc điểm Phần II Đúng/Sai không được âm.".to_string(),
        });
    }
    if req.tf_tiers_milli[0] > 0 {
        warnings.push(ScoringIssue {
            code: "NONZERO_TF_TIER_0".to_string(),
            section: Some(ExamSection::PartIi),
            message: format!(
                "Mốc 0/4 ý đúng Phần II đang là {} điểm (thông thường nên bằng 0).",
                format_milli(req.tf_tiers_milli[0])
            ),
        });
    }
    for i in 0..4 {
        if req.tf_tiers_milli[i] > req.tf_tiers_milli[i + 1] {
            errors.push(ScoringIssue {
                code: "NON_MONOTONIC_TF_TIERS".to_string(),
                section: Some(ExamSection::PartIi),
                message: format!(
                    "Thang điểm Phần II không tăng dần: mốc {}/4 ({}) lớn hơn mốc {}/4 ({}).",
                    i,
                    format_milli(req.tf_tiers_milli[i]),
                    i + 1,
                    format_milli(req.tf_tiers_milli[i + 1])
                ),
            });
            break;
        }
    }

    // Validate raw section maps for negative numbers
    for (&sec, &val) in &req.section_totals_milli {
        if val < 0 {
            errors.push(ScoringIssue {
                code: "NEGATIVE_SECTION_TOTAL".to_string(),
                section: Some(sec),
                message: format!("Tổng điểm {} không được âm.", sec.label_vi()),
            });
        }
    }
    for (&sec, &val) in &req.per_question_milli {
        if val < 0 {
            errors.push(ScoringIssue {
                code: "NEGATIVE_PER_QUESTION_POINTS".to_string(),
                section: Some(sec),
                message: format!("Điểm mỗi câu {} không được âm.", sec.label_vi()),
            });
        }
    }

    // Group questions by section (explicit questions list overrides section_counts when non-empty)
    let mut section_q_indices: HashMap<ExamSection, Vec<(String, Option<i64>)>> = HashMap::new();
    for sec in ALL_SECTIONS {
        section_q_indices.insert(sec, Vec::new());
    }

    if !req.questions.is_empty() {
        for (idx, q) in req.questions.iter().enumerate() {
            let sec = q.resolved_section();
            let qid = if q.id.trim().is_empty() {
                format!("q{}", idx + 1)
            } else {
                q.id.clone()
            };
            let explicit = q.explicit_points_milli();
            if let Some(pts) = explicit {
                if pts < 0 {
                    errors.push(ScoringIssue {
                        code: "NEGATIVE_QUESTION_POINTS".to_string(),
                        section: Some(sec),
                        message: format!("Câu {} có điểm âm.", qid),
                    });
                }
            }
            section_q_indices
                .entry(sec)
                .or_default()
                .push((qid, explicit));
        }
    } else {
        let mut seq = 1usize;
        for sec in ALL_SECTIONS {
            let count = req.section_counts.get(&sec).copied().unwrap_or(0);
            let list = section_q_indices.entry(sec).or_default();
            for _ in 0..count {
                list.push((format!("q{}", seq), None));
                seq += 1;
            }
        }
    }

    let mut total_questions = 0usize;
    let mut total_max_milli = 0i64;
    let mut sections: Vec<SectionValidationBreakdown> = Vec::with_capacity(4);
    let mut per_question_points_milli: HashMap<String, i64> = HashMap::new();

    for sec in ALL_SECTIONS {
        let q_list = section_q_indices.get(&sec).map(Vec::as_slice).unwrap_or(&[]);
        let count = q_list.len();
        total_questions += count;

        if sec == ExamSection::PartIi && count > 0 && req.tf_tiers_milli[4] <= 0 {
            errors.push(ScoringIssue {
                code: "ZERO_TF_MAX_TIER".to_string(),
                section: Some(ExamSection::PartIi),
                message: "Phần II có câu hỏi nhưng mốc 4/4 ý đúng đang bằng 0.".to_string(),
            });
        }

        let (sec_total, base_milli, max_q_milli, has_rem, rem_milli) = match req.mode {
            SectionScoringMode::PerSectionTotal => {
                let raw_total = req.section_totals_milli.get(&sec).copied().unwrap_or(0);
                if count == 0 && raw_total > 0 {
                    errors.push(ScoringIssue {
                        code: "POINTS_WITHOUT_QUESTIONS".to_string(),
                        section: Some(sec),
                        message: format!(
                            "{} được phân bổ {} điểm nhưng chưa có câu hỏi nào.",
                            sec.label_vi(),
                            format_milli(raw_total)
                        ),
                    });
                    (0, 0, 0, false, 0)
                } else if count == 0 {
                    (0, 0, 0, false, 0)
                } else {
                    let safe_total = raw_total.max(0);
                    let (dist, base, rem) = distribute_section_total_milli(safe_total, count);
                    if rem > 0 {
                        warnings.push(ScoringIssue {
                            code: "SECTION_SPLIT_REMAINDER".to_string(),
                            section: Some(sec),
                            message: format!(
                                "{}: {} điểm chia {} câu có phần dư {} ({} câu {} điểm, {} câu {} điểm).",
                                sec.label_vi(),
                                format_milli(safe_total),
                                count,
                                format_milli(rem),
                                rem,
                                format_milli(base + 1),
                                count as i64 - rem,
                                format_milli(base)
                            ),
                        });
                    }
                    let max_q = if rem > 0 { base + 1 } else { base };
                    for ((qid, _), &pts) in q_list.iter().zip(dist.iter()) {
                        per_question_points_milli.insert(qid.clone(), pts);
                    }
                    (safe_total, base, max_q, rem > 0, rem)
                }
            }
            SectionScoringMode::PerQuestionByPart => {
                if count == 0 {
                    (0, 0, 0, false, 0)
                } else {
                    let default_per_q = req
                        .per_question_milli
                        .get(&sec)
                        .copied()
                        .unwrap_or_else(|| {
                            if sec == ExamSection::PartIi && req.tf_tiers_milli[4] > 0 {
                                req.tf_tiers_milli[4]
                            } else {
                                sec.default_question_points_milli()
                            }
                        })
                        .max(0);

                    if sec == ExamSection::PartIi {
                        if let Some(&explicit_p2) = req.per_question_milli.get(&ExamSection::PartIi) {
                            if explicit_p2 > 0
                                && req.tf_tiers_milli[4] > 0
                                && explicit_p2 != req.tf_tiers_milli[4]
                            {
                                warnings.push(ScoringIssue {
                                    code: "TF_TIER_SCALED_TO_PER_QUESTION".to_string(),
                                    section: Some(ExamSection::PartIi),
                                    message: format!(
                                        "Điểm mỗi câu Phần II ({}) khác mốc 4/4 của thang bậc ({}); hệ thống sẽ quy đổi tỷ lệ chính xác theo từng mốc.",
                                        format_milli(explicit_p2),
                                        format_milli(req.tf_tiers_milli[4])
                                    ),
                                });
                            }
                        }
                    }

                    let mut sec_sum = 0i64;
                    let mut min_q = i64::MAX;
                    let mut max_q = 0i64;
                    for (qid, explicit_pts) in q_list {
                        let pts = explicit_pts.unwrap_or(default_per_q).max(0);
                        sec_sum = sec_sum.saturating_add(pts);
                        min_q = min_q.min(pts);
                        max_q = max_q.max(pts);
                        per_question_points_milli.insert(qid.clone(), pts);
                    }
                    let base = if min_q == i64::MAX { 0 } else { min_q };
                    (sec_sum, base, max_q, false, 0)
                }
            }
        };

        total_max_milli = total_max_milli.saturating_add(sec_total);
        sections.push(SectionValidationBreakdown {
            section: sec,
            label: sec.label_vi().to_string(),
            question_count: count,
            section_total_milli: sec_total,
            section_total_points: milli_to_points(sec_total),
            section_total_display: format_milli(sec_total),
            per_question_base_milli: base_milli,
            per_question_max_milli: max_q_milli,
            has_remainder: has_rem,
            remainder_milli: rem_milli,
        });
    }

    if total_questions == 0 {
        errors.push(ScoringIssue {
            code: "EMPTY_EXAM".to_string(),
            section: None,
            message: "Đề thi cần có ít nhất 1 câu hỏi.".to_string(),
        });
    } else if total_max_milli == 0 {
        warnings.push(ScoringIssue {
            code: "ZERO_TOTAL_SCORE".to_string(),
            section: None,
            message: "Tổng điểm tối đa của đề thi đang bằng 0.".to_string(),
        });
    }

    let delta_milli = req.target_total_milli.map(|target| total_max_milli - target);
    if let (Some(target), Some(delta)) = (req.target_total_milli, delta_milli) {
        if target >= 0 && delta != 0 {
            let issue = ScoringIssue {
                code: "TARGET_TOTAL_MISMATCH".to_string(),
                section: None,
                message: format!(
                    "Tổng điểm hiện tại ({}) chênh lệch {} so với mục tiêu ({}).",
                    format_milli(total_max_milli),
                    if delta > 0 {
                        format!("+{}", format_milli(delta))
                    } else {
                        format_milli(delta)
                    },
                    format_milli(target)
                ),
            };
            if req.strict_target {
                errors.push(issue);
            } else {
                warnings.push(issue);
            }
        }
    }

    Ok(ScoringValidationResult {
        valid: errors.is_empty(),
        mode: req.mode,
        errors,
        warnings,
        total_questions,
        total_max_milli,
        total_max_points: milli_to_points(total_max_milli),
        total_max_display: format_milli(total_max_milli),
        target_total_milli: req.target_total_milli,
        delta_milli,
        tf_tiers_milli: req.tf_tiers_milli,
        sections,
        per_question_points_milli,
    })
}

// ============================================================================
// Live Multi-Part Exam Grader (`score_exam_sections`)
// ============================================================================

#[derive(Debug, Clone, Deserialize)]
pub struct TrueFalseSubItemInput {
    pub id: String,
    #[serde(default)]
    pub content: String,
    pub is_true: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LegacyScoringRule {
    #[serde(default)]
    pub true_false_points_centi: Option<[i64; 5]>,
    #[serde(default)]
    pub tf_tiers_milli: Option<[i64; 5]>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SnapshotQuestionInput {
    #[serde(alias = "question_id", default)]
    pub id: String,
    #[serde(default)]
    pub section: Option<ExamSection>,
    #[serde(default)]
    pub question_type: Option<QuestionType>,
    #[serde(default)]
    pub points_milli: Option<i64>,
    #[serde(default)]
    pub points_centi: Option<i64>,
    #[serde(default)]
    pub correct_index: Option<i64>,
    #[serde(default)]
    pub true_false_items: Vec<TrueFalseSubItemInput>,
    #[serde(default)]
    pub tf_tiers_milli: Option<[i64; 5]>,
    #[serde(default)]
    pub scoring_rule: Option<LegacyScoringRule>,
    #[serde(default)]
    pub accepted_answers: Vec<String>,
    #[serde(default)]
    pub numeric_tolerance: Option<f64>,
}

impl SnapshotQuestionInput {
    fn inferred_type(&self) -> QuestionType {
        if let Some(qt) = self.question_type {
            return qt;
        }
        if !self.true_false_items.is_empty() {
            return QuestionType::TrueFalseGroup;
        }
        if !self.accepted_answers.is_empty() {
            return QuestionType::ShortAnswer;
        }
        if let Some(sec) = self.section {
            return match sec {
                ExamSection::PartI => QuestionType::McqSingle,
                ExamSection::PartIi => QuestionType::TrueFalseGroup,
                ExamSection::PartIii => QuestionType::ShortAnswer,
                ExamSection::PartIv => QuestionType::Essay,
            };
        }
        QuestionType::McqSingle
    }

    fn inferred_section(&self) -> ExamSection {
        self.section
            .unwrap_or_else(|| self.inferred_type().default_section())
    }

    fn explicit_points_milli(&self) -> Option<i64> {
        self.points_milli
            .or_else(|| self.points_centi.map(|c| c.saturating_mul(10)))
    }

    fn resolved_tf_tiers(&self, global_tiers: &[i64; 5]) -> [i64; 5] {
        if let Some(t) = self.tf_tiers_milli {
            return t;
        }
        if let Some(rule) = &self.scoring_rule {
            if let Some(t) = rule.tf_tiers_milli {
                return t;
            }
            if let Some(centi) = rule.true_false_points_centi {
                return [
                    centi[0].saturating_mul(10),
                    centi[1].saturating_mul(10),
                    centi[2].saturating_mul(10),
                    centi[3].saturating_mul(10),
                    centi[4].saturating_mul(10),
                ];
            }
        }
        *global_tiers
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct SnapshotInputObject {
    #[serde(default)]
    pub questions: Vec<SnapshotQuestionInput>,
    #[serde(default)]
    pub section_scoring: Option<SectionScoringConfig>,
    #[serde(default)]
    pub rounding_step_milli: i64,
}

#[derive(Debug, Clone, Default)]
struct ParsedAnswer {
    selected_index: Option<usize>,
    tf_answers: HashMap<String, bool>,
    short_answer: Option<String>,
    essay_text: Option<String>,
    essay_score_milli: Option<i64>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct TfStatementComparison {
    pub id: String,
    pub content: String,
    pub selected: Option<bool>,
    pub correct: bool,
    pub is_correct: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct SectionQuestionDetail {
    pub question_id: String,
    pub section: ExamSection,
    pub question_type: QuestionType,
    pub awarded_milli: i64,
    pub max_milli: i64,
    pub awarded_points: f64,
    pub max_points: f64,
    pub is_correct: bool,
    pub pending_manual: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub selected_index: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub correct_index: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tf_correct_count: Option<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tf_comparisons: Vec<TfStatementComparison>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub short_answer: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SectionScoreSummary {
    pub section: ExamSection,
    pub label: String,
    pub question_count: usize,
    pub correct_count: usize,
    pub awarded_milli: i64,
    pub max_milli: i64,
    pub awarded_points: f64,
    pub max_points: f64,
    pub awarded_display: String,
    pub max_display: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScoreExamSectionsResult {
    pub total_awarded_milli: i64,
    pub total_max_milli: i64,
    pub total_awarded_points: f64,
    pub total_max_points: f64,
    pub total_awarded_display: String,
    pub total_max_display: String,
    /// Normalized 0..10 display score rounded to 3 decimal places via exact integer math.
    pub score_10: f64,
    pub correct_count: usize,
    pub total_questions: usize,
    pub has_pending_essay: bool,
    pub sections: Vec<SectionScoreSummary>,
    pub details: Vec<SectionQuestionDetail>,
}

fn value_to_opt_usize(v: &Value) -> Option<usize> {
    match v {
        Value::Number(n) => n.as_i64().and_then(|i| usize::try_from(i).ok()),
        Value::String(s) => s
            .trim()
            .parse::<i64>()
            .ok()
            .and_then(|i| usize::try_from(i).ok()),
        _ => None,
    }
}

fn value_to_opt_bool(v: &Value) -> Option<bool> {
    match v {
        Value::Bool(b) => Some(*b),
        Value::String(s) => match s.trim().to_lowercase().as_str() {
            "true" | "1" | "t" | "d" | "đ" | "dung" | "đúng" => Some(true),
            "false" | "0" | "f" | "s" | "sai" => Some(false),
            _ => None,
        },
        Value::Number(n) => match n.as_i64() {
            Some(1) => Some(true),
            Some(0) => Some(false),
            _ => None,
        },
        _ => None,
    }
}

fn parse_answer_entry_obj(obj: &serde_json::Map<String, Value>) -> ParsedAnswer {
    let mut ans = ParsedAnswer {
        selected_index: obj
            .get("selected_index")
            .or_else(|| obj.get("answer_index"))
            .and_then(value_to_opt_usize),
        tf_answers: HashMap::new(),
        short_answer: obj
            .get("short_answer")
            .and_then(Value::as_str)
            .map(str::to_string),
        essay_text: obj
            .get("essay_text")
            .and_then(Value::as_str)
            .map(str::to_string),
        essay_score_milli: obj
            .get("essay_self_score_milli")
            .or_else(|| obj.get("awarded_score_milli"))
            .and_then(Value::as_i64)
            .or_else(|| {
                obj.get("awarded_score_centi")
                    .and_then(Value::as_i64)
                    .map(|c| c.saturating_mul(10))
            }),
    };

    if let Some(Value::Object(tf_map)) = obj.get("tf_answers") {
        for (k, v) in tf_map {
            if let Some(b) = value_to_opt_bool(v) {
                ans.tf_answers.insert(k.clone(), b);
            }
        }
    } else if ans.selected_index.is_none()
        && ans.short_answer.is_none()
        && ans.essay_text.is_none()
    {
        // Support compact map `{ "a": true, "b": false }` directly under question_id
        for (k, v) in obj {
            if let Some(b) = value_to_opt_bool(v) {
                ans.tf_answers.insert(k.clone(), b);
            }
        }
    }

    ans
}

fn parse_multi_answers(val: &Value) -> HashMap<String, ParsedAnswer> {
    let mut map = HashMap::new();
    match val {
        Value::Array(arr) => {
            for item in arr {
                if let Some(obj) = item.as_object() {
                    if let Some(qid) = obj
                        .get("question_id")
                        .or_else(|| obj.get("id"))
                        .and_then(Value::as_str)
                    {
                        map.insert(qid.to_string(), parse_answer_entry_obj(obj));
                    }
                }
            }
        }
        Value::Object(obj) => {
            for (qid, v) in obj {
                let parsed = match v {
                    Value::Object(sub) => parse_answer_entry_obj(sub),
                    Value::Number(_) => ParsedAnswer {
                        selected_index: value_to_opt_usize(v),
                        ..ParsedAnswer::default()
                    },
                    Value::String(s) => ParsedAnswer {
                        selected_index: value_to_opt_usize(v),
                        short_answer: Some(s.clone()),
                        ..ParsedAnswer::default()
                    },
                    _ => ParsedAnswer::default(),
                };
                map.insert(qid.clone(), parsed);
            }
        }
        _ => {}
    }
    map
}

fn normalize_short_answer(raw: &str) -> String {
    let trimmed = raw
        .trim()
        .replace('\u{00a0}', " ")
        .replace(['−', '–'], "-");
    let collapsed = trimmed.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return String::new();
    }

    let compact = collapsed.replace(' ', "");
    let body = compact
        .strip_prefix('-')
        .or_else(|| compact.strip_prefix('+'))
        .unwrap_or(&compact);

    let comma_count = body.chars().filter(|&c| c == ',').count();
    let dot_count = body.chars().filter(|&c| c == '.').count();
    let has_digit = body.chars().any(|c| c.is_ascii_digit());

    if has_digit
        && ((comma_count == 1
            && dot_count == 0
            && body.chars().all(|c| c.is_ascii_digit() || c == ','))
            || (dot_count <= 1
                && comma_count == 0
                && body.chars().all(|c| c.is_ascii_digit() || c == '.')))
    {
        let dot_str = compact.replace(',', ".");
        let stripped = dot_str.strip_prefix('+').unwrap_or(&dot_str);
        if let Ok(val) = stripped.parse::<f64>() {
            if val.is_finite() {
                if val == 0.0 {
                    return "0".to_string();
                }
                return format!("{}", val);
            }
        }
        return stripped.to_string();
    }

    collapsed.to_lowercase()
}

fn is_short_answer_match(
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

pub fn score_exam_sections_impl(
    snapshot_json: &str,
    answers_json: &str,
) -> Result<ScoreExamSectionsResult, String> {
    let snap_val: Value = serde_json::from_str(snapshot_json)
        .map_err(|e| format!("snapshot_json không hợp lệ: {}", e))?;
    let ans_val: Value = serde_json::from_str(answers_json)
        .map_err(|e| format!("answers_json không hợp lệ: {}", e))?;

    let snapshot: SnapshotInputObject = if snap_val.is_array() {
        let questions: Vec<SnapshotQuestionInput> = serde_json::from_value(snap_val)
            .map_err(|e| format!("Danh sách câu hỏi không hợp lệ: {}", e))?;
        SnapshotInputObject {
            questions,
            section_scoring: None,
            rounding_step_milli: 0,
        }
    } else {
        serde_json::from_value(snap_val)
            .map_err(|e| format!("snapshot_json không đúng cấu trúc: {}", e))?
    };

    let ans_map = parse_multi_answers(&ans_val);
    let global_tf_tiers = snapshot
        .section_scoring
        .as_ref()
        .map(|s| s.tf_tiers_milli)
        .unwrap_or(DEFAULT_TF_TIERS_MILLI);

    // Resolve exact millipoints per question index
    let mut resolved_q_points: Vec<i64> = vec![0; snapshot.questions.len()];
    if let Some(cfg) = &snapshot.section_scoring {
        match cfg.mode {
            SectionScoringMode::PerSectionTotal => {
                let mut by_sec: HashMap<ExamSection, Vec<usize>> = HashMap::new();
                for (i, q) in snapshot.questions.iter().enumerate() {
                    by_sec.entry(q.inferred_section()).or_default().push(i);
                }
                for (sec, indices) in by_sec {
                    if let Some(&sec_total) = cfg.section_totals_milli.get(&sec) {
                        let (dist, _, _) =
                            distribute_section_total_milli(sec_total.max(0), indices.len());
                        for (q_idx, pts) in indices.into_iter().zip(dist) {
                            resolved_q_points[q_idx] = pts;
                        }
                    } else {
                        for q_idx in indices {
                            resolved_q_points[q_idx] = snapshot.questions[q_idx]
                                .explicit_points_milli()
                                .unwrap_or_else(|| sec.default_question_points_milli())
                                .max(0);
                        }
                    }
                }
            }
            SectionScoringMode::PerQuestionByPart => {
                for (i, q) in snapshot.questions.iter().enumerate() {
                    let sec = q.inferred_section();
                    let pts = q
                        .explicit_points_milli()
                        .or_else(|| cfg.per_question_milli.get(&sec).copied())
                        .unwrap_or_else(|| {
                            if sec == ExamSection::PartIi && cfg.tf_tiers_milli[4] > 0 {
                                cfg.tf_tiers_milli[4]
                            } else {
                                sec.default_question_points_milli()
                            }
                        })
                        .max(0);
                    resolved_q_points[i] = pts;
                }
            }
        }
    } else {
        for (i, q) in snapshot.questions.iter().enumerate() {
            let sec = q.inferred_section();
            resolved_q_points[i] = q
                .explicit_points_milli()
                .unwrap_or_else(|| sec.default_question_points_milli())
                .max(0);
        }
    }

    let mut total_raw_awarded = 0i64;
    let mut total_max_milli = 0i64;
    let mut correct_count = 0usize;
    let mut has_pending_essay = false;

    let mut details: Vec<SectionQuestionDetail> = Vec::with_capacity(snapshot.questions.len());
    // section -> (q_count, correct_count, awarded_milli, max_milli)
    let mut sec_buckets: HashMap<ExamSection, (usize, usize, i64, i64)> = HashMap::new();

    for (idx, q) in snapshot.questions.iter().enumerate() {
        let qid = if q.id.trim().is_empty() {
            format!("q{}", idx + 1)
        } else {
            q.id.clone()
        };
        let qtype = q.inferred_type();
        let sec = q.inferred_section();
        let max_milli = resolved_q_points[idx].max(0);
        let ans_opt = ans_map.get(&qid);

        let (detail, awarded, is_full_ok) = match qtype {
            QuestionType::McqSingle => {
                let selected = ans_opt.and_then(|a| a.selected_index);
                let correct = q.correct_index.and_then(|c| usize::try_from(c).ok());
                let ok = matches!((selected, correct), (Some(s), Some(c)) if s == c);
                let awarded = if ok { max_milli } else { 0 };
                (
                    SectionQuestionDetail {
                        question_id: qid,
                        section: sec,
                        question_type: qtype,
                        awarded_milli: awarded,
                        max_milli,
                        awarded_points: milli_to_points(awarded),
                        max_points: milli_to_points(max_milli),
                        is_correct: ok,
                        pending_manual: false,
                        selected_index: selected,
                        correct_index: correct,
                        tf_correct_count: None,
                        tf_comparisons: Vec::new(),
                        short_answer: None,
                    },
                    awarded,
                    ok,
                )
            }
            QuestionType::TrueFalseGroup => {
                let mut sub_correct = 0usize;
                let mut comparisons = Vec::with_capacity(q.true_false_items.len());
                for item in &q.true_false_items {
                    let selected = ans_opt.and_then(|a| a.tf_answers.get(&item.id).copied());
                    let item_ok = selected == Some(item.is_true);
                    if item_ok {
                        sub_correct += 1;
                    }
                    comparisons.push(TfStatementComparison {
                        id: item.id.clone(),
                        content: item.content.clone(),
                        selected,
                        correct: item.is_true,
                        is_correct: item_ok,
                    });
                }
                let tiers = q.resolved_tf_tiers(&global_tf_tiers);
                let awarded = score_true_false_milli(sub_correct, &tiers, max_milli);
                let full_ok =
                    !q.true_false_items.is_empty() && sub_correct == q.true_false_items.len();
                (
                    SectionQuestionDetail {
                        question_id: qid,
                        section: sec,
                        question_type: qtype,
                        awarded_milli: awarded,
                        max_milli,
                        awarded_points: milli_to_points(awarded),
                        max_points: milli_to_points(max_milli),
                        is_correct: full_ok,
                        pending_manual: false,
                        selected_index: None,
                        correct_index: None,
                        tf_correct_count: Some(sub_correct),
                        tf_comparisons: comparisons,
                        short_answer: None,
                    },
                    awarded,
                    full_ok,
                )
            }
            QuestionType::ShortAnswer => {
                let raw = ans_opt
                    .and_then(|a| a.short_answer.as_deref())
                    .unwrap_or("");
                let ok = is_short_answer_match(raw, &q.accepted_answers, q.numeric_tolerance);
                let awarded = if ok { max_milli } else { 0 };
                (
                    SectionQuestionDetail {
                        question_id: qid,
                        section: sec,
                        question_type: qtype,
                        awarded_milli: awarded,
                        max_milli,
                        awarded_points: milli_to_points(awarded),
                        max_points: milli_to_points(max_milli),
                        is_correct: ok,
                        pending_manual: false,
                        selected_index: None,
                        correct_index: None,
                        tf_correct_count: None,
                        tf_comparisons: Vec::new(),
                        short_answer: ans_opt.and_then(|a| a.short_answer.clone()),
                    },
                    awarded,
                    ok,
                )
            }
            QuestionType::Essay => {
                let self_score = ans_opt.and_then(|a| a.essay_score_milli);
                let has_text = ans_opt
                    .and_then(|a| a.essay_text.as_deref())
                    .map(|s| !s.trim().is_empty())
                    .unwrap_or(false);
                let (awarded, pending) = match self_score {
                    Some(sc) => (sc.clamp(0, max_milli), false),
                    None => (0, has_text),
                };
                if pending {
                    has_pending_essay = true;
                }
                let full_ok = max_milli > 0 && awarded == max_milli;
                (
                    SectionQuestionDetail {
                        question_id: qid,
                        section: sec,
                        question_type: qtype,
                        awarded_milli: awarded,
                        max_milli,
                        awarded_points: milli_to_points(awarded),
                        max_points: milli_to_points(max_milli),
                        is_correct: full_ok,
                        pending_manual: pending,
                        selected_index: None,
                        correct_index: None,
                        tf_correct_count: None,
                        tf_comparisons: Vec::new(),
                        short_answer: None,
                    },
                    awarded,
                    full_ok,
                )
            }
        };

        total_raw_awarded = total_raw_awarded.saturating_add(awarded);
        total_max_milli = total_max_milli.saturating_add(max_milli);
        if is_full_ok {
            correct_count += 1;
        }
        let bucket = sec_buckets.entry(sec).or_insert((0, 0, 0, 0));
        bucket.0 += 1;
        if is_full_ok {
            bucket.1 += 1;
        }
        bucket.2 = bucket.2.saturating_add(awarded);
        bucket.3 = bucket.3.saturating_add(max_milli);

        details.push(detail);
    }

    let total_awarded_milli = round_and_clamp_milli(
        total_raw_awarded,
        snapshot.rounding_step_milli,
        total_max_milli,
    );

    let score_10 = if total_max_milli > 0 {
        let scaled_milli = ((total_awarded_milli as i128) * 10_000 + (total_max_milli as i128) / 2)
            / (total_max_milli as i128);
        milli_to_points((scaled_milli as i64).clamp(0, 10_000))
    } else {
        0.0
    };

    let mut sections = Vec::new();
    for sec in ALL_SECTIONS {
        if let Some(&(q_cnt, c_cnt, aw, mx)) = sec_buckets.get(&sec) {
            sections.push(SectionScoreSummary {
                section: sec,
                label: sec.label_vi().to_string(),
                question_count: q_cnt,
                correct_count: c_cnt,
                awarded_milli: aw,
                max_milli: mx,
                awarded_points: milli_to_points(aw),
                max_points: milli_to_points(mx),
                awarded_display: format_milli(aw),
                max_display: format_milli(mx),
            });
        }
    }

    Ok(ScoreExamSectionsResult {
        total_awarded_milli,
        total_max_milli,
        total_awarded_points: milli_to_points(total_awarded_milli),
        total_max_points: milli_to_points(total_max_milli),
        total_awarded_display: format_milli(total_awarded_milli),
        total_max_display: format_milli(total_max_milli),
        score_10,
        correct_count,
        total_questions: snapshot.questions.len(),
        has_pending_essay,
        sections,
        details,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mode1_per_section_total_exact_and_remainder() {
        // Classic THPT Math: 12 MCQ (3.0), 4 T/F (4.0), 6 Short (3.0) = 10.0 exact
        let cfg = r#"{
            "mode": "per_section_total",
            "target_total_milli": 10000,
            "strict_target": true,
            "section_counts": { "PART_I": 12, "PART_II": 4, "PART_III": 6 },
            "section_totals_milli": { "PART_I": 3000, "PART_II": 4000, "PART_III": 3000 }
        }"#;
        let res = validate_exam_scoring_impl(cfg).unwrap();
        assert!(res.valid, "errors: {:?}", res.errors);
        assert_eq!(res.total_max_milli, 10_000);
        assert_eq!(res.total_max_display, "10");
        assert_eq!(res.per_question_points_milli.get("q1"), Some(&250));
        assert_eq!(res.per_question_points_milli.get("q13"), Some(&1000));
        assert_eq!(res.per_question_points_milli.get("q17"), Some(&500));
        assert!(res.warnings.is_empty());

        // Indivisible total: 1000 / 3 -> 334, 333, 333 (exact sum = 1000) + warning
        let rem_cfg = r#"{
            "mode": "per_section_total",
            "section_counts": { "PART_I": 3 },
            "section_totals_milli": { "PART_I": 1000 }
        }"#;
        let rem_res = validate_exam_scoring_impl(rem_cfg).unwrap();
        assert!(rem_res.valid);
        let sum: i64 = rem_res.per_question_points_milli.values().sum();
        assert_eq!(sum, 1000);
        assert_eq!(rem_res.sections[0].remainder_milli, 1);
        assert!(rem_res
            .warnings
            .iter()
            .any(|w| w.code == "SECTION_SPLIT_REMAINDER"));
    }

    #[test]
    fn mode2_per_question_and_custom_tf_tiers_validation() {
        let cfg = r#"{
            "mode": "per_question_by_part",
            "target_total_milli": 10000,
            "section_counts": { "PART_I": 10, "PART_II": 2, "PART_III": 4, "PART_IV": 1 },
            "per_question_milli": { "PART_I": 250, "PART_II": 1500, "PART_III": 500, "PART_IV": 2500 },
            "tf_tiers_milli": [0, 200, 500, 1000, 1500]
        }"#;
        let res = validate_exam_scoring_impl(cfg).unwrap();
        assert!(res.valid);
        assert_eq!(res.total_max_milli, 10_000);

        // Non-monotonic tiers must be rejected
        let bad_cfg = r#"{
            "mode": "per_question_by_part",
            "section_counts": { "PART_II": 2 },
            "tf_tiers_milli": [0, 300, 250, 500, 1000]
        }"#;
        let bad_res = validate_exam_scoring_impl(bad_cfg).unwrap();
        assert!(!bad_res.valid);
        assert!(bad_res
            .errors
            .iter()
            .any(|e| e.code == "NON_MONOTONIC_TF_TIERS"));
    }

    #[test]
    fn score_all_four_parts_with_exact_millipoints() {
        let snapshot = r#"{
            "section_scoring": {
                "mode": "per_question_by_part",
                "per_question_milli": { "PART_I": 250, "PART_II": 500, "PART_III": 500, "PART_IV": 2000 },
                "tf_tiers_milli": [0, 100, 250, 500, 1000]
            },
            "questions": [
                { "id": "q1", "section": "PART_I", "question_type": "MCQ_SINGLE", "correct_index": 2 },
                {
                    "id": "q2",
                    "section": "PART_II",
                    "question_type": "TRUE_FALSE_GROUP",
                    "true_false_items": [
                        { "id": "a", "content": "Mệnh đề a", "is_true": true },
                        { "id": "b", "content": "Mệnh đề b", "is_true": false },
                        { "id": "c", "content": "Mệnh đề c", "is_true": true },
                        { "id": "d", "content": "Mệnh đề d", "is_true": false }
                    ]
                },
                {
                    "id": "q3",
                    "section": "PART_III",
                    "question_type": "SHORT_ANSWER",
                    "accepted_answers": ["-12,5"],
                    "numeric_tolerance": 0.01
                },
                {
                    "id": "q4",
                    "section": "PART_IV",
                    "question_type": "ESSAY"
                }
            ]
        }"#;

        // q1: correct (250)
        // q2: 2/4 correct -> 250/1000 * 500 = 125 millipoints (0.125 pt — zero rounding drift!)
        // q3: "-12.50" matches "-12,5" (500)
        // q4: self-graded 1500 / 2000
        let answers = r#"[
            { "question_id": "q1", "selected_index": 2 },
            { "question_id": "q2", "tf_answers": { "a": true, "b": false, "c": false, "d": true } },
            { "question_id": "q3", "short_answer": "−12.50" },
            { "question_id": "q4", "essay_text": "Bài làm", "essay_self_score_milli": 1500 }
        ]"#;

        let res = score_exam_sections_impl(snapshot, answers).unwrap();
        assert_eq!(res.total_max_milli, 3250);
        assert_eq!(res.total_awarded_milli, 2375); // 250 + 125 + 500 + 1500 exact!
        assert_eq!(res.total_awarded_display, "2.375");
        assert!(!res.has_pending_essay);
        assert_eq!(res.details[1].awarded_milli, 125);
        assert_eq!(res.details[1].tf_correct_count, Some(2));
        assert_eq!(res.details[1].tf_comparisons.len(), 4);
        assert!(res.details[1].tf_comparisons[0].is_correct);
        assert!(!res.details[1].tf_comparisons[2].is_correct);
        assert!(res.details[2].is_correct);
    }

    #[test]
    fn score_mode1_section_total_and_legacy_centi_fallback() {
        // Mode 1: Part I has 3 questions sharing 1000 milli -> 334, 333, 333
        let snap = r#"{
            "section_scoring": {
                "mode": "per_section_total",
                "section_totals_milli": { "PART_I": 1000 }
            },
            "questions": [
                { "id": "a", "section": "PART_I", "correct_index": 0 },
                { "id": "b", "section": "PART_I", "correct_index": 1 },
                { "id": "c", "section": "PART_I", "correct_index": 2 }
            ]
        }"#;
        let ans = r#"{"a":0,"b":1,"c":2}"#;
        let res = score_exam_sections_impl(snap, ans).unwrap();
        assert_eq!(res.total_awarded_milli, 1000);
        assert_eq!(res.total_max_milli, 1000);
        assert_eq!(res.score_10, 10.0);

        // Legacy centi-point snapshot (without section_scoring)
        let legacy = r#"[
            {
                "id": "tf1",
                "question_type": "TRUE_FALSE_GROUP",
                "points_centi": 100,
                "scoring_rule": { "true_false_points_centi": [0, 10, 25, 50, 100] },
                "true_false_items": [
                    { "id": "a", "content": "Ý a", "is_true": true },
                    { "id": "b", "content": "Ý b", "is_true": false },
                    { "id": "c", "content": "Ý c", "is_true": true },
                    { "id": "d", "content": "Ý d", "is_true": true }
                ]
            }
        ]"#;
        let legacy_ans = r#"{"tf1":{"a":true,"b":false,"c":true,"d":false}}"#;
        let lres = score_exam_sections_impl(legacy, legacy_ans).unwrap();
        assert_eq!(lres.total_awarded_milli, 500);
        assert_eq!(lres.details[0].tf_correct_count, Some(3));
    }
}
