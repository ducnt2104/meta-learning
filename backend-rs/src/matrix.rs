use crate::error::{AppError, AppResult};
use crate::matching::normalize_vn;
use crate::models::{
    now_iso, AttemptSnapshot, Exam, ExamMatrix, ExamSection, MatrixRule, Question,
    QuestionSnapshot, QuestionType, ScoringRule, SubExam,
};
use argon2::password_hash::rand_core::{OsRng, RngCore};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

fn shuffle_slice<T>(slice: &mut [T]) {
    if slice.len() <= 1 {
        return;
    }
    for i in (1..slice.len()).rev() {
        let j = (OsRng.next_u64() as usize) % (i + 1);
        slice.swap(i, j);
    }
}

/// Detects Vietnamese/English options that depend on positional order and MUST stay pinned.
pub fn is_auto_pinned_option(text: &str) -> bool {
    let norm = normalize_vn(text);
    const PATTERNS: &[&str] = &[
        "tat ca cac dap an",
        "tat ca cac phuong an",
        "tat ca deu dung",
        "tat ca deu sai",
        "tat ca cac y tren",
        "ca a va b",
        "ca a va c",
        "ca b va c",
        "ca a b va c",
        "ca hai dap an",
        "ca hai phuong an",
        "ca ba dap an",
        "ca ba phuong an",
        "khong co dap an nao",
        "khong co phuong an nao",
        "dap an khac",
        "phuong an khac",
        "all of the above",
        "none of the above",
        "both a and b",
    ];
    PATTERNS.iter().any(|p| norm.contains(p))
}

/// Returns permutation mapping `display_index -> original_index`.
/// Pinned indices (explicit flag OR auto-detected Vietnamese phrasing) stay fixed.
pub fn build_option_permutation(
    options: &[String],
    explicit_pins: &[usize],
    shuffle_options: bool,
) -> Vec<usize> {
    let n = options.len();
    let mut order: Vec<usize> = (0..n).collect();
    if !shuffle_options || n <= 1 {
        return order;
    }

    let mut pinned: HashSet<usize> = explicit_pins.iter().copied().filter(|&i| i < n).collect();
    for (idx, opt) in options.iter().enumerate() {
        if is_auto_pinned_option(opt) {
            pinned.insert(idx);
        }
    }

    let free_positions: Vec<usize> = (0..n).filter(|i| !pinned.contains(i)).collect();
    let mut free_values: Vec<usize> = free_positions.clone();
    shuffle_slice(&mut free_values);
    for (pos, val) in free_positions.into_iter().zip(free_values.into_iter()) {
        order[pos] = val;
    }
    order
}

/// Builds an immutable `AttemptSnapshot`, shuffling questions *within each section*
/// so `PART_I -> PART_II -> PART_III -> PART_IV` order is strictly preserved.
pub fn build_attempt_snapshot(
    attempt_id: &str,
    exam: &Exam,
    questions_pool: &[Question],
    sub_exam_code: Option<String>,
    available_to_ms: Option<i64>,
    now_ms: i64,
) -> AttemptSnapshot {
    let mut grouped: HashMap<ExamSection, Vec<&Question>> = HashMap::new();
    for q in questions_pool {
        grouped.entry(q.effective_section()).or_default().push(q);
    }

    let section_order = [
        ExamSection::PartI,
        ExamSection::PartIi,
        ExamSection::PartIii,
        ExamSection::PartIv,
    ];

    let mut snapshots = Vec::with_capacity(questions_pool.len());
    for section in section_order {
        let Some(mut qs) = grouped.remove(&section) else {
            continue;
        };
        if exam.shuffle_questions {
            shuffle_slice(&mut qs);
        }
        for q in qs {
            let opt_order = if q.question_type == QuestionType::McqSingle {
                build_option_permutation(&q.options, &q.pinned_option_indices, exam.shuffle_options)
            } else {
                Vec::new()
            };
            let mut sub_order: Vec<usize> = (0..q.true_false_items.len()).collect();
            if q.question_type == QuestionType::TrueFalseGroup && exam.shuffle_true_false_items {
                shuffle_slice(&mut sub_order);
            }
            let rule = q
                .scoring_rule
                .clone()
                .unwrap_or_else(|| exam.scoring_rule.clone());
            snapshots.push(QuestionSnapshot {
                id: q.id.clone(),
                section: q.effective_section(),
                question_type: q.question_type,
                content: q.content.clone(),
                options: q.options.clone(),
                option_order: opt_order,
                correct_index: q.correct_index,
                pinned_option_indices: q.pinned_option_indices.clone(),
                true_false_items: q.true_false_items.clone(),
                sub_item_order: sub_order,
                accepted_answers: q.accepted_answers.clone(),
                numeric_tolerance: q.numeric_tolerance,
                unit: q.unit.clone(),
                sample_answer: q.sample_answer.clone(),
                rubric_criteria: q.rubric_criteria.clone(),
                rounding_step_centi: q.rounding_step_centi,
                allow_essay_images: q.allow_essay_images,
                points_centi: q.effective_points_centi(),
                scoring_rule: rule,
                explanation: q.explanation.clone(),
                hint: q.hint.clone(),
                topic_tag: q.topic_tag.clone(),
                chapter: q.chapter.clone(),
                cognitive_level: q.cognitive_level,
                difficulty: q.difficulty.clone(),
                image_url: q.image_url.clone(),
                mermaid_diagram: q.mermaid_diagram.clone(),
                interactive_graph: q.interactive_graph.clone(),
            });
        }
    }

    AttemptSnapshot {
        attempt_id: attempt_id.to_string(),
        exam_id: exam.id.clone(),
        schema_version: exam.schema_version,
        sub_exam_code,
        exam_mode: exam.exam_mode,
        review_policy: exam.review_policy,
        available_to_ms,
        scoring_rule: exam.scoring_rule.clone(),
        questions: snapshots,
        created_at_ms: now_ms,
    }
}

/// Samples questions from a pool matching each matrix rule without duplicates.
/// Fails loudly if the pool lacks enough matching questions (zero fabricated placeholders).
pub fn sample_questions_by_matrix(pool: &[Question], rules: &[MatrixRule]) -> AppResult<Vec<Question>> {
    let mut used_ids: HashSet<String> = HashSet::new();
    let mut selected: Vec<Question> = Vec::new();

    for rule in rules {
        if rule.count == 0 {
            continue;
        }
        let chapter_filter = rule
            .chapter
            .as_deref()
            .map(|c| normalize_vn(c))
            .filter(|c| !c.is_empty());

        let mut candidates: Vec<&Question> = pool
            .iter()
            .filter(|q| {
                if used_ids.contains(&q.id) {
                    return false;
                }
                if q.question_type != rule.question_type {
                    return false;
                }
                if q.effective_section() != rule.section {
                    return false;
                }
                if let Some(cog) = rule.cognitive_level {
                    if q.cognitive_level != cog {
                        return false;
                    }
                }
                if let Some(ref ch) = chapter_filter {
                    if !normalize_vn(&q.chapter).contains(ch)
                        && !normalize_vn(&q.topic_tag).contains(ch)
                    {
                        return false;
                    }
                }
                true
            })
            .collect();

        if candidates.len() < rule.count {
            return Err(AppError::validation(
                "MATRIX_POOL_INSUFFICIENT",
                format!(
                    "Ngân hàng không đủ câu hỏi cho {} ({:?}, mức {:?}): cần {}, hiện có {}.",
                    rule.section.label_vi(),
                    rule.question_type,
                    rule.cognitive_level,
                    rule.count,
                    candidates.len()
                ),
            ));
        }

        shuffle_slice(&mut candidates);
        for picked in candidates.into_iter().take(rule.count) {
            used_ids.insert(picked.id.clone());
            let mut cloned = picked.clone();
            cloned.section = rule.section;
            if let Some(pts) = rule.points_centi.filter(|&p| p > 0) {
                cloned.points_centi = Some(pts);
            }
            selected.push(cloned);
        }
    }

    selected.sort_by_key(|q| q.effective_section().sort_order());
    Ok(selected)
}

/// Generates N static sub-exams (e.g., codes 101, 102, 103, 104).
pub fn generate_static_sub_exams(
    parent_exam_id: &str,
    matrix: &ExamMatrix,
    pool: &[Question],
    count: usize,
    start_code: u32,
) -> AppResult<Vec<SubExam>> {
    let clamped_count = count.clamp(1, 24);
    let now = now_iso();
    let mut out = Vec::with_capacity(clamped_count);

    for i in 0..clamped_count {
        let mut qs = if matrix.rules.is_empty() {
            pool.to_vec()
        } else {
            sample_questions_by_matrix(pool, &matrix.rules)?
        };
        if matrix.shuffle_questions {
            let mut by_sec: HashMap<ExamSection, Vec<Question>> = HashMap::new();
            for q in qs.drain(..) {
                by_sec.entry(q.effective_section()).or_default().push(q);
            }
            for sec in [
                ExamSection::PartI,
                ExamSection::PartIi,
                ExamSection::PartIii,
                ExamSection::PartIv,
            ] {
                if let Some(mut v) = by_sec.remove(&sec) {
                    shuffle_slice(&mut v);
                    qs.extend(v);
                }
            }
        }
        let code = format!("{}", start_code + i as u32);
        let q_ids = qs.iter().map(|q| q.id.clone()).collect();
        out.push(SubExam {
            id: Uuid::new_v4().to_string(),
            parent_exam_id: parent_exam_id.to_string(),
            matrix_id: Some(matrix.id.clone()),
            sub_exam_code: code,
            question_ids: q_ids,
            questions: qs,
            created_at: now.clone(),
        });
    }

    Ok(out)
}

pub fn default_scoring_rule() -> ScoringRule {
    ScoringRule::default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AntiCheatConfig, CognitiveLevel, ExamMode, LeaderboardMode, ReviewPolicy, TrueFalseSubItem, Visibility};

    #[test]
    fn pins_vietnamese_composite_options_and_explicit_flags() {
        let opts = vec![
            "Đáp án 1".to_string(),
            "Đáp án 2".to_string(),
            "Cả A và B đều đúng".to_string(),
            "Tất cả các đáp án trên đều sai".to_string(),
        ];
        for _ in 0..30 {
            let perm = build_option_permutation(&opts, &[], true);
            assert_eq!(perm[2], 2);
            assert_eq!(perm[3], 3);
            let mut sorted = perm.clone();
            sorted.sort();
            assert_eq!(sorted, vec![0, 1, 2, 3]);
        }

        let explicit = vec!["1".into(), "2".into(), "3".into(), "4".into()];
        for _ in 0..20 {
            let perm = build_option_permutation(&explicit, &[0], true);
            assert_eq!(perm[0], 0);
        }
    }

    #[test]
    fn snapshot_preserves_part_order_and_is_immutable() {
        let mut q1 = Question::mcq_simple("m1".into(), "MCQ 1".into(), vec!["a".into(), "b".into()], 0, "exp".into(), "t".into(), "easy".into(), None);
        q1.section = ExamSection::PartI;
        let mut q2 = Question::mcq_simple("tf1".into(), "TF 1".into(), vec![], 0, "".into(), "t".into(), "medium".into(), None);
        q2.question_type = QuestionType::TrueFalseGroup;
        q2.section = ExamSection::PartIi;
        q2.true_false_items = vec![
            TrueFalseSubItem { id: "a".into(), content: "A".into(), is_true: true },
            TrueFalseSubItem { id: "b".into(), content: "B".into(), is_true: false },
        ];
        let mut q3 = Question::mcq_simple("sa1".into(), "SA 1".into(), vec![], 0, "".into(), "t".into(), "hard".into(), None);
        q3.question_type = QuestionType::ShortAnswer;
        q3.section = ExamSection::PartIii;
        q3.accepted_answers = vec!["42".into()];

        // Deliberately pass out of order
        let mut exam_qs = vec![q3, q1, q2];
        let exam = Exam {
            id: "ex1".into(),
            title: "Test".into(),
            description: String::new(),
            subject: "Toán".into(),
            grade: "12".into(),
            creator_id: "u1".into(),
            creator_name: "GV".into(),
            class_id: None,
            share_code: "EXAMV2".into(),
            duration_minutes: 45,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: false,
            max_attempts: 0,
            is_published: true,
            questions: exam_qs.clone(),
            schema_version: 2,
            visibility: Visibility::LinkOnly,
            exam_mode: ExamMode::Exam,
            review_policy: ReviewPolicy::ImmediateFull,
            leaderboard_mode: LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: AntiCheatConfig::default(),
            shuffle_true_false_items: true,
            scoring_rule: ScoringRule::default(),
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            created_at: now_iso(),
            updated_at: now_iso(),
        };

        let snap = build_attempt_snapshot("att-1", &exam, &exam_qs, Some("101".into()), None, 1000);
        assert_eq!(snap.questions[0].section, ExamSection::PartI);
        assert_eq!(snap.questions[1].section, ExamSection::PartIi);
        assert_eq!(snap.questions[2].section, ExamSection::PartIii);

        // Mutating original exam does NOT mutate snapshot!
        exam_qs[1].content = "MUTATED".into();
        exam_qs[1].correct_index = 1;
        assert_eq!(snap.questions[0].content, "MCQ 1");
        assert_eq!(snap.questions[0].correct_index, 0);
    }

    #[test]
    fn matrix_sampling_respects_rules_and_fails_loudly_when_insufficient() {
        let mut pool = Vec::new();
        for i in 0..4 {
            let mut q = Question::mcq_simple(format!("r{i}"), format!("R{i}"), vec!["1".into(), "2".into()], 0, "".into(), "Toán".into(), "easy".into(), None);
            q.cognitive_level = CognitiveLevel::Remember;
            pool.push(q);
        }
        let ok_rules = vec![MatrixRule {
            section: ExamSection::PartI,
            question_type: QuestionType::McqSingle,
            cognitive_level: Some(CognitiveLevel::Remember),
            chapter: None,
            count: 3,
            points_centi: Some(25),
        }];
        let drawn = sample_questions_by_matrix(&pool, &ok_rules).expect("sample");
        assert_eq!(drawn.len(), 3);

        let too_many = vec![MatrixRule {
            section: ExamSection::PartI,
            question_type: QuestionType::McqSingle,
            cognitive_level: Some(CognitiveLevel::Remember),
            chapter: None,
            count: 10,
            points_centi: Some(25),
        }];
        assert!(sample_questions_by_matrix(&pool, &too_many).is_err());
    }
}
