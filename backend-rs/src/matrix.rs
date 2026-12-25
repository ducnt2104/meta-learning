use crate::error::{AppError, AppResult};
use crate::matching::normalize_vn;
use crate::models::{
    now_iso, AttemptSnapshot, Exam, ExamMatrix, ExamSection, MatrixRule, Question,
    QuestionSnapshot, QuestionType, ScoringRule, ShuffleGroupsMode, SubExam, SubExamConfig,
    SubExamMode,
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
    for (pos, val) in free_positions.into_iter().zip(free_values) {
        order[pos] = val;
    }
    order
}

pub fn parse_group_id(group_id: &str) -> Option<ExamSection> {
    match group_id.trim().to_ascii_uppercase().as_str() {
        "PART_I" | "PART_1" | "1" | "I" => Some(ExamSection::PartI),
        "PART_II" | "PART_2" | "2" | "II" => Some(ExamSection::PartIi),
        "PART_III" | "PART_3" | "3" | "III" => Some(ExamSection::PartIii),
        "PART_IV" | "PART_4" | "4" | "IV" => Some(ExamSection::PartIv),
        _ => None,
    }
}

/// Validates a `SubExamConfig` against the parent exam's question pool.
pub fn validate_sub_exam_config(pool: &[Question], cfg: &SubExamConfig) -> AppResult<()> {
    if !cfg.enabled {
        return Ok(());
    }
    if !cfg.total_score.is_finite() || cfg.total_score < 0.0 || cfg.total_score > 1000.0 {
        return Err(AppError::validation(
            "INVALID_SUB_EXAM_SCORE",
            "Tổng điểm đề con phải lớn hơn hoặc bằng 0 và không vượt quá 1000.",
        ));
    }
    if pool.is_empty() {
        return Err(AppError::validation(
            "EMPTY_EXAM_POOL",
            "Đề gốc chưa có câu hỏi nào để tạo đề con.",
        ));
    }

    match cfg.mode {
        SubExamMode::Total => {
            if cfg.question_count == 0 || cfg.question_count > pool.len() {
                return Err(AppError::validation(
                    "INVALID_SUB_EXAM_COUNT",
                    format!(
                        "Số lượng câu đề con phải lớn hơn 0 và nhỏ hơn hoặc bằng tổng số câu hiện có ({} câu).",
                        pool.len()
                    ),
                ));
            }
        }
        SubExamMode::ByGroup => {
            let mut by_sec: HashMap<ExamSection, usize> = HashMap::new();
            for q in pool {
                *by_sec.entry(q.effective_section()).or_insert(0) += 1;
            }
            let mut total_requested = 0usize;
            for rule in &cfg.group_counts {
                if rule.count == 0 {
                    continue;
                }
                let sec = parse_group_id(&rule.group_id).ok_or_else(|| {
                    AppError::validation(
                        "INVALID_GROUP_ID",
                        format!("Nhóm câu hỏi '{}' không hợp lệ.", rule.group_id),
                    )
                })?;
                let available = by_sec.get(&sec).copied().unwrap_or(0);
                if rule.count > available {
                    return Err(AppError::validation(
                        "SUB_EXAM_GROUP_OVERFLOW",
                        format!(
                            "{} chỉ có {} câu, không thể rút {} câu.",
                            sec.label_vi(),
                            available,
                            rule.count
                        ),
                    ));
                }
                total_requested += rule.count;
            }
            if total_requested == 0 {
                return Err(AppError::validation(
                    "INVALID_SUB_EXAM_COUNT",
                    "Vui lòng nhập ít nhất 1 câu hỏi cho một Phần khi chọn chế độ Lấy theo nhóm.",
                ));
            }
        }
    }
    Ok(())
}

/// Largest-remainder (Hamilton) integer centi-point redistribution.
/// Guarantees `sum(q.points_centi) == target_total_centi` with ZERO floating-point drift.
pub fn redistribute_points_exact(questions: &mut [Question], target_total_centi: i64) {
    let n = questions.len();
    if n == 0 {
        return;
    }
    if target_total_centi <= 0 {
        for q in questions.iter_mut() {
            q.points_centi = Some(0);
        }
        return;
    }

    let mut weights: Vec<i128> = questions
        .iter()
        .map(|q| q.effective_points_centi().max(0) as i128)
        .collect();
    let mut total_weight: i128 = weights.iter().sum();
    if total_weight <= 0 {
        weights.fill(1);
        total_weight = n as i128;
    }

    let target = target_total_centi as i128;
    let mut base_sum: i128 = 0;
    let mut remainders: Vec<(usize, i128)> = Vec::with_capacity(n);

    for (i, &w) in weights.iter().enumerate() {
        let numerator = target * w;
        let base = numerator / total_weight;
        let rem = numerator % total_weight;
        questions[i].points_centi = Some(base as i64);
        base_sum += base;
        remainders.push((i, rem));
    }

    let leftover = (target - base_sum).max(0) as usize;
    remainders.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    for &(idx, _) in remainders.iter().take(leftover) {
        let cur = questions[idx].points_centi.unwrap_or(0);
        questions[idx].points_centi = Some(cur + 1);
    }
}

/// Draws a fresh subset of questions matching `cfg` without duplicates (ignoring `fixed_question_ids`).
pub fn draw_fresh_sub_exam_questions(pool: &[Question], cfg: &SubExamConfig) -> AppResult<Vec<Question>> {
    validate_sub_exam_config(pool, cfg)?;
    if !cfg.enabled {
        return Ok(pool.to_vec());
    }

    let mut drawn: Vec<Question> = Vec::new();
    match cfg.mode {
        SubExamMode::Total => {
            let mut indices: Vec<usize> = (0..pool.len()).collect();
            shuffle_slice(&mut indices);
            for i in indices.into_iter().take(cfg.question_count) {
                drawn.push(pool[i].clone());
            }
        }
        SubExamMode::ByGroup => {
            let mut used: HashSet<String> = HashSet::new();
            for rule in &cfg.group_counts {
                if rule.count == 0 {
                    continue;
                }
                let Some(sec) = parse_group_id(&rule.group_id) else {
                    continue;
                };
                let mut candidates: Vec<&Question> = pool
                    .iter()
                    .filter(|q| q.effective_section() == sec && !used.contains(&q.id))
                    .collect();
                if candidates.len() < rule.count {
                    return Err(AppError::validation(
                        "SUB_EXAM_GROUP_OVERFLOW",
                        format!(
                            "{} chỉ có {} câu khả dụng, không thể rút {} câu.",
                            sec.label_vi(),
                            candidates.len(),
                            rule.count
                        ),
                    ));
                }
                shuffle_slice(&mut candidates);
                for q in candidates.into_iter().take(rule.count) {
                    used.insert(q.id.clone());
                    drawn.push(q.clone());
                }
            }
        }
    }

    if let Some(ref sc) = cfg.section_scoring {
        crate::scoring::apply_section_scoring(&mut drawn, sc)?;
    } else {
        let target_centi = (cfg.total_score * 100.0).round() as i64;
        redistribute_points_exact(&mut drawn, target_centi);
    }
    Ok(drawn)
}

/// Resolves sub-exam questions for a student attempt:
/// - If `fixed_questions` and `fixed_question_ids` contains valid pool entries, reuses those exact IDs.
/// - Otherwise draws a fresh random subset without duplicates.
///
/// Returns `(drawn_questions, newly_fixed_ids_if_drawn)`.
pub fn draw_sub_exam_questions(
    pool: &[Question],
    cfg: &SubExamConfig,
) -> AppResult<(Vec<Question>, Option<Vec<String>>)> {
    if !cfg.enabled {
        return Ok((pool.to_vec(), None));
    }

    if cfg.fixed_questions && !cfg.fixed_question_ids.is_empty() {
        let by_id: HashMap<&str, &Question> = pool.iter().map(|q| (q.id.as_str(), q)).collect();
        let mut seen: HashSet<&str> = HashSet::new();
        let mut fixed_list: Vec<Question> = Vec::new();
        for id in &cfg.fixed_question_ids {
            if seen.insert(id.as_str()) {
                if let Some(q) = by_id.get(id.as_str()) {
                    fixed_list.push((*q).clone());
                }
            }
        }
        if !fixed_list.is_empty() {
            if let Some(ref sc) = cfg.section_scoring {
                crate::scoring::apply_section_scoring(&mut fixed_list, sc)?;
            } else {
                let target_centi = (cfg.total_score * 100.0).round() as i64;
                redistribute_points_exact(&mut fixed_list, target_centi);
            }
            return Ok((fixed_list, None));
        }
    }

    let drawn = draw_fresh_sub_exam_questions(pool, cfg)?;
    let new_fixed = if cfg.fixed_questions {
        Some(drawn.iter().map(|q| q.id.clone()).collect())
    } else {
        None
    };
    Ok((drawn, new_fixed))
}

fn compute_section_order(
    present: &[ExamSection],
    shuffle_groups: ShuffleGroupsMode,
) -> Vec<ExamSection> {
    let mut order = present.to_vec();
    match shuffle_groups {
        ShuffleGroupsMode::None => order,
        ShuffleGroupsMode::All => {
            shuffle_slice(&mut order);
            order
        }
        ShuffleGroupsMode::BySet => {
            // Objective sections (Part I, II, III) shuffle together; Essay (Part IV) stays last.
            let mut objective: Vec<ExamSection> = order
                .iter()
                .copied()
                .filter(|&s| s != ExamSection::PartIv)
                .collect();
            let has_essay = order.contains(&ExamSection::PartIv);
            shuffle_slice(&mut objective);
            if has_essay {
                objective.push(ExamSection::PartIv);
            }
            objective
        }
    }
}

/// Builds an immutable `AttemptSnapshot`, shuffling questions *within each section*
/// and optionally permuting section order according to `sub_exam_config.shuffle_groups`.
pub fn build_attempt_snapshot(
    attempt_id: &str,
    exam: &Exam,
    questions_pool: &[Question],
    sub_exam_code: Option<String>,
    available_to_ms: Option<i64>,
    now_ms: i64,
) -> AttemptSnapshot {
    let sub_cfg = exam.effective_sub_exam_config();
    let mut grouped: HashMap<ExamSection, Vec<&Question>> = HashMap::new();
    for q in questions_pool {
        grouped.entry(q.effective_section()).or_default().push(q);
    }

    let canonical = [
        ExamSection::PartI,
        ExamSection::PartIi,
        ExamSection::PartIii,
        ExamSection::PartIv,
    ];
    let present_sections: Vec<ExamSection> = canonical
        .into_iter()
        .filter(|s| grouped.contains_key(s))
        .collect();
    let chosen_order = compute_section_order(&present_sections, sub_cfg.shuffle_groups);

    let mut snapshots = Vec::with_capacity(questions_pool.len());
    let mut total_score_centi: i64 = 0;
    for &section in &chosen_order {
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
            let pts = q.effective_points_centi();
            total_score_centi += pts;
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
                points_centi: pts,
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
        section_scoring: exam
            .section_scoring
            .clone()
            .or_else(|| sub_cfg.section_scoring.clone()),
        section_order: chosen_order,
        hide_group_titles: sub_cfg.hide_group_titles,
        restart_numbering_per_part: sub_cfg.restart_numbering_per_part,
        total_score_centi: Some(total_score_centi),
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
            .map(normalize_vn)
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
            if let Some(pts) = rule.points_centi.filter(|&p| p >= 0) {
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

#[allow(dead_code)]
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
            education_level: String::new(),
            grade_level: "12".into(),
            creator_id: "u1".into(),
            creator_name: "GV".into(),
            class_id: None,
            class_ids: Vec::new(),
            chapter: String::new(),
            difficulty: String::new(),
            rating_sum: 0,
            rating_count: 0,
            rating_avg: 0.0,
            bookmark_count: 0,
            deleted_at: None,
            deleted_by: None,
            share_code: "EXAMV2".into(),
            share_code_normalized: None,
            custom_slug: None,
            allow_clone: true,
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
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: AntiCheatConfig::default(),
            shuffle_true_false_items: true,
            scoring_rule: ScoringRule::default(),
            section_scoring: None,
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

    #[test]
    fn sub_exam_total_and_by_group_validation_and_exact_points() {
        let mut pool = Vec::new();
        for i in 0..10 {
            let mut q = Question::mcq_simple(format!("p1-{i}"), format!("Q{i}"), vec!["A".into(), "B".into()], 0, "".into(), "T".into(), "easy".into(), None);
            q.section = ExamSection::PartI;
            q.points_centi = Some(25);
            pool.push(q);
        }
        for i in 0..4 {
            let mut q = Question::mcq_simple(format!("p2-{i}"), format!("TF{i}"), vec![], 0, "".into(), "T".into(), "medium".into(), None);
            q.question_type = QuestionType::TrueFalseGroup;
            q.section = ExamSection::PartIi;
            q.points_centi = Some(100);
            pool.push(q);
        }

        // Exceeds total pool -> validation error
        let bad_total = SubExamConfig {
            enabled: true,
            mode: SubExamMode::Total,
            question_count: 50,
            total_score: 10.0,
            ..Default::default()
        };
        assert!(draw_sub_exam_questions(&pool, &bad_total).is_err());

        // Exact redistribution for awkward counts (3, 7, 14) -> ALWAYS equals 1000 centi-pts
        for count in [3usize, 7, 14] {
            let cfg = SubExamConfig {
                enabled: true,
                mode: SubExamMode::Total,
                question_count: count,
                total_score: 10.0,
                ..Default::default()
            };
            let (drawn, _) = draw_sub_exam_questions(&pool, &cfg).expect("draw total");
            assert_eq!(drawn.len(), count);
            let sum: i64 = drawn.iter().map(|q| q.effective_points_centi()).sum();
            assert_eq!(sum, 1000, "exact sum mismatch for count={count}");
        }

        // ByGroup draw across Part I and Part II
        let by_group_cfg = SubExamConfig {
            enabled: true,
            mode: SubExamMode::ByGroup,
            group_counts: vec![
                crate::models::GroupCountRule { group_id: "PART_I".into(), count: 4 },
                crate::models::GroupCountRule { group_id: "PART_II".into(), count: 2 },
            ],
            total_score: 10.0,
            fixed_questions: true,
            ..Default::default()
        };
        let (drawn_g, fixed_ids) = draw_sub_exam_questions(&pool, &by_group_cfg).expect("draw group");
        assert_eq!(drawn_g.len(), 6);
        assert_eq!(drawn_g.iter().filter(|q| q.effective_section() == ExamSection::PartI).count(), 4);
        assert_eq!(drawn_g.iter().filter(|q| q.effective_section() == ExamSection::PartIi).count(), 2);
        let sum_g: i64 = drawn_g.iter().map(|q| q.effective_points_centi()).sum();
        assert_eq!(sum_g, 1000);
        let ids = fixed_ids.expect("should return newly drawn fixed ids");

        // Reusing fixed_question_ids yields identical set every time
        let cfg_reuse = SubExamConfig { fixed_question_ids: ids.clone(), ..by_group_cfg };
        let (drawn_2, none_new) = draw_sub_exam_questions(&pool, &cfg_reuse).expect("reuse fixed");
        assert!(none_new.is_none());
        let mut ids_a = ids;
        let mut ids_b: Vec<String> = drawn_2.into_iter().map(|q| q.id).collect();
        ids_a.sort();
        ids_b.sort();
        assert_eq!(ids_a, ids_b);
    }

    #[test]
    fn shuffle_groups_by_set_keeps_essay_last() {
        let mut qs = vec![];
        for (id, sec, qt) in [
            ("q1", ExamSection::PartI, QuestionType::McqSingle),
            ("q2", ExamSection::PartIi, QuestionType::TrueFalseGroup),
            ("q3", ExamSection::PartIii, QuestionType::ShortAnswer),
            ("q4", ExamSection::PartIv, QuestionType::Essay),
        ] {
            let mut q = Question::mcq_simple(id.into(), id.into(), vec!["a".into(), "b".into()], 0, "".into(), "".into(), "easy".into(), None);
            q.section = sec;
            q.question_type = qt;
            qs.push(q);
        }
        let exam = Exam {
            id: "ex-set".into(),
            title: "Set".into(),
            description: String::new(),
            subject: "Toán".into(),
            grade: "12".into(),
            education_level: String::new(),
            grade_level: "12".into(),
            creator_id: "u1".into(),
            creator_name: "GV".into(),
            class_id: None,
            class_ids: Vec::new(),
            chapter: String::new(),
            difficulty: String::new(),
            rating_sum: 0,
            rating_count: 0,
            rating_avg: 0.0,
            bookmark_count: 0,
            deleted_at: None,
            deleted_by: None,
            share_code: "SET123".into(),
            share_code_normalized: None,
            custom_slug: None,
            allow_clone: true,
            duration_minutes: 45,
            shuffle_questions: true,
            shuffle_options: false,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: false,
            max_attempts: 0,
            is_published: true,
            questions: qs.clone(),
            schema_version: 2,
            visibility: Visibility::LinkOnly,
            exam_mode: ExamMode::Exam,
            review_policy: ReviewPolicy::ImmediateFull,
            leaderboard_mode: LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: Some(SubExamConfig {
                shuffle_groups: ShuffleGroupsMode::BySet,
                hide_group_titles: true,
                restart_numbering_per_part: true,
                ..Default::default()
            }),
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: AntiCheatConfig::default(),
            shuffle_true_false_items: false,
            scoring_rule: ScoringRule::default(),
            section_scoring: None,
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            created_at: now_iso(),
            updated_at: now_iso(),
        };
        for _ in 0..20 {
            let snap = build_attempt_snapshot("att", &exam, &qs, None, None, 100);
            assert_eq!(snap.section_order.last(), Some(&ExamSection::PartIv));
            assert!(snap.hide_group_titles);
            assert!(snap.restart_numbering_per_part);
            assert_eq!(snap.total_score_centi, Some(snap.questions.iter().map(|q| q.points_centi).sum()));
        }
    }
}
