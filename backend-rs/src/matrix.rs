use crate::error::{AppError, AppResult};
use crate::matching::normalize_vn;
use crate::models::{
    now_iso, AttemptSnapshot, Exam, ExamMatrix, ExamSection, MatrixRule, Question,
    QuestionSnapshot, QuestionType, ReadingPassage, ScoringRule, ShuffleGroupsMode, SubExam,
    SubExamConfig, SubExamMode,
};
use argon2::password_hash::rand_core::{OsRng, RngCore};
use rand::rngs::StdRng;
use rand::seq::SliceRandom;
use rand::SeedableRng;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use uuid::Uuid;

/// Deterministic Xoshiro256** PRNG seeded from a 256-bit BLAKE3 digest.
/// Bit-for-bit identical to `wasm-core/src/shuffle.rs::Blake3Rng` so student attempts
/// and multi-code exam variants produce identical permutations across backend and WASM.
#[derive(Debug, Clone)]
pub struct Blake3Rng {
    s: [u64; 4],
}

impl Blake3Rng {
    pub fn from_seed_str(seed_input: &str) -> (Self, String) {
        let hash = blake3::hash(seed_input.as_bytes());
        let bytes = hash.as_bytes();
        let mut s = [0u64; 4];
        for (i, slot) in s.iter_mut().enumerate() {
            let off = i * 8;
            *slot = u64::from_le_bytes([
                bytes[off],
                bytes[off + 1],
                bytes[off + 2],
                bytes[off + 3],
                bytes[off + 4],
                bytes[off + 5],
                bytes[off + 6],
                bytes[off + 7],
            ]);
        }
        if s == [0; 4] {
            s[0] = 0x9E37_79B9_7F4A_7C15;
        }
        let hex_full = hash.to_hex().to_string();
        (Self { s }, hex_full[..16].to_string())
    }

    #[inline]
    pub fn next_u64(&mut self) -> u64 {
        let result = self.s[1].wrapping_mul(5).rotate_left(7).wrapping_mul(9);
        let t = self.s[1] << 17;
        self.s[2] ^= self.s[0];
        self.s[3] ^= self.s[1];
        self.s[1] ^= self.s[2];
        self.s[0] ^= self.s[3];
        self.s[2] ^= t;
        self.s[3] = self.s[3].rotate_left(45);
        result
    }

    #[inline]
    pub fn gen_range(&mut self, bound: usize) -> usize {
        if bound <= 1 {
            return 0;
        }
        let b = bound as u64;
        // Lemire unbiased fast range reduction (exact parity with wasm-core)
        let zone = u64::MAX - (u64::MAX % b);
        loop {
            let r = self.next_u64();
            if r < zone {
                return (r % b) as usize;
            }
        }
    }

    pub fn shuffle<T>(&mut self, slice: &mut [T]) {
        if slice.len() <= 1 {
            return;
        }
        for i in (1..slice.len()).rev() {
            let j = self.gen_range(i + 1);
            slice.swap(i, j);
        }
    }
}

fn shuffle_slice<T>(slice: &mut [T]) {
    if slice.len() <= 1 {
        return;
    }
    for i in (1..slice.len()).rev() {
        let j = (OsRng.next_u64() as usize) % (i + 1);
        slice.swap(i, j);
    }
}

/// Shuffles a section's questions while keeping questions sharing the same `passage_id`
/// in a single contiguous atomic block (preserving their relative order within the passage).
fn shuffle_section_preserving_passages<'a>(
    qs: Vec<&'a Question>,
    rng: Option<&mut Blake3Rng>,
) -> Vec<&'a Question> {
    if qs.len() <= 1 {
        return qs;
    }
    let mut blocks: Vec<Vec<&'a Question>> = Vec::new();
    let mut passage_block_pos: HashMap<&str, usize> = HashMap::new();
    for q in qs {
        let pid = q
            .passage_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        if let Some(p) = pid {
            if let Some(&b_pos) = passage_block_pos.get(p) {
                blocks[b_pos].push(q);
            } else {
                let b_pos = blocks.len();
                passage_block_pos.insert(p, b_pos);
                blocks.push(vec![q]);
            }
        } else {
            blocks.push(vec![q]);
        }
    }
    match rng {
        Some(r) => r.shuffle(&mut blocks),
        None => shuffle_slice(&mut blocks),
    }
    let mut out = Vec::new();
    for blk in blocks {
        out.extend(blk);
    }
    out
}

/// Deterministic option permutation using `Blake3Rng` (exact parity with `wasm-core/src/shuffle.rs`).
pub fn build_option_permutation_with_rng(
    options: &[String],
    explicit_pins: &[usize],
    shuffle_options: bool,
    rng: &mut Blake3Rng,
) -> Vec<usize> {
    let n = options.len();
    let mut order: Vec<usize> = (0..n).collect();
    if !shuffle_options || n <= 1 {
        return order;
    }

    let mut movable_slots: Vec<usize> = Vec::with_capacity(n);
    let mut movable_vals: Vec<usize> = Vec::with_capacity(n);
    for (i, opt_txt) in options.iter().enumerate() {
        let pinned = explicit_pins.contains(&i) || is_auto_pinned_option(opt_txt);
        if !pinned {
            movable_slots.push(i);
            movable_vals.push(i);
        }
    }
    rng.shuffle(&mut movable_vals);
    for (slot, val) in movable_slots.into_iter().zip(movable_vals.into_iter()) {
        order[slot] = val;
    }
    order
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
    rng: Option<&mut Blake3Rng>,
) -> Vec<ExamSection> {
    let mut order = present.to_vec();
    match shuffle_groups {
        ShuffleGroupsMode::None => order,
        ShuffleGroupsMode::All => {
            match rng {
                Some(r) => r.shuffle(&mut order),
                None => shuffle_slice(&mut order),
            }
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
            match rng {
                Some(r) => r.shuffle(&mut objective),
                None => shuffle_slice(&mut objective),
            }
            if has_essay {
                objective.push(ExamSection::PartIv);
            }
            objective
        }
    }
}

/// Creates a reproducible `StdRng` from a session `attempt_seed` via 256-bit BLAKE3 hash.
pub fn std_rng_from_attempt_seed(attempt_seed: &str) -> StdRng {
    let hash = blake3::hash(attempt_seed.as_bytes());
    StdRng::from_seed(*hash.as_bytes())
}

/// Draws sub-exam questions reproducibly using standard Fisher-Yates (`rand::seq::SliceRandom`)
/// seeded by `attempt_seed`, guaranteeing zero duplicates and exact section counts.
pub fn draw_sub_exam_questions_seeded(
    pool: &[Question],
    cfg: &SubExamConfig,
    attempt_seed: &str,
) -> AppResult<(Vec<Question>, Option<Vec<String>>)> {
    if !cfg.enabled {
        return Ok((pool.to_vec(), None));
    }

    if cfg.fixed_questions && !cfg.fixed_question_ids.is_empty() {
        return draw_sub_exam_questions(pool, cfg);
    }

    validate_sub_exam_config(pool, cfg)?;
    let mut rng = std_rng_from_attempt_seed(&format!("subdraw:{attempt_seed}"));
    let mut drawn: Vec<Question> = Vec::new();

    match cfg.mode {
        SubExamMode::Total => {
            let mut indices: Vec<usize> = (0..pool.len()).collect();
            indices.shuffle(&mut rng);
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
                candidates.shuffle(&mut rng);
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

    let new_fixed = if cfg.fixed_questions {
        Some(drawn.iter().map(|q| q.id.clone()).collect())
    } else {
        None
    };
    Ok((drawn, new_fixed))
}

/// Builds an immutable `AttemptSnapshot` using standard Fisher-Yates (`rand::seq::SliceRandom`)
/// seeded deterministically by `attempt_seed`:
/// - Shuffles section order (if configured) & question blocks preserving `passage_id` contiguity
/// - Shuffles MCQ options while keeping pinned/composite options fixed
/// - Shuffles 4 True/False statements a/b/c/d (`sub_item_order`) preserving exact answer mapping
pub fn build_attempt_snapshot_seeded(
    attempt_id: &str,
    exam: &Exam,
    questions_pool: &[Question],
    sub_exam_code: Option<String>,
    available_to_ms: Option<i64>,
    now_ms: i64,
    attempt_seed: &str,
) -> AttemptSnapshot {
    let sub_cfg = exam.effective_sub_exam_config();
    let mut rng = std_rng_from_attempt_seed(attempt_seed);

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
    let mut chosen_order: Vec<ExamSection> = canonical
        .into_iter()
        .filter(|s| grouped.contains_key(s))
        .collect();
    match sub_cfg.shuffle_groups {
        ShuffleGroupsMode::None => {}
        ShuffleGroupsMode::All => chosen_order.shuffle(&mut rng),
        ShuffleGroupsMode::BySet => {
            let mut objective: Vec<ExamSection> = chosen_order
                .iter()
                .copied()
                .filter(|&s| s != ExamSection::PartIv)
                .collect();
            let has_essay = chosen_order.contains(&ExamSection::PartIv);
            objective.shuffle(&mut rng);
            if has_essay {
                objective.push(ExamSection::PartIv);
            }
            chosen_order = objective;
        }
    }

    let mut ordered_questions: Vec<&Question> = Vec::with_capacity(questions_pool.len());
    for &section in &chosen_order {
        let Some(qs) = grouped.remove(&section) else {
            continue;
        };
        if exam.shuffle_questions && qs.len() > 1 {
            let mut blocks: Vec<Vec<&Question>> = Vec::new();
            let mut passage_block_pos: HashMap<&str, usize> = HashMap::new();
            for q in qs {
                let pid = q
                    .passage_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty());
                if let Some(p) = pid {
                    if let Some(&b_pos) = passage_block_pos.get(p) {
                        blocks[b_pos].push(q);
                    } else {
                        let b_pos = blocks.len();
                        passage_block_pos.insert(p, b_pos);
                        blocks.push(vec![q]);
                    }
                } else {
                    blocks.push(vec![q]);
                }
            }
            blocks.shuffle(&mut rng);
            for blk in blocks {
                ordered_questions.extend(blk);
            }
        } else {
            ordered_questions.extend(qs);
        }
    }

    let mut snapshots = Vec::with_capacity(ordered_questions.len());
    let mut total_score_centi: i64 = 0;
    for q in ordered_questions {
        let opt_order = if q.question_type == QuestionType::McqSingle {
            let n = q.options.len();
            let mut order: Vec<usize> = (0..n).collect();
            if exam.shuffle_options && n > 1 {
                let mut movable_slots = Vec::with_capacity(n);
                let mut movable_vals = Vec::with_capacity(n);
                for (i, opt_txt) in q.options.iter().enumerate() {
                    let pinned = q.pinned_option_indices.contains(&i) || is_auto_pinned_option(opt_txt);
                    if !pinned {
                        movable_slots.push(i);
                        movable_vals.push(i);
                    }
                }
                movable_vals.shuffle(&mut rng);
                for (slot, val) in movable_slots.into_iter().zip(movable_vals.into_iter()) {
                    order[slot] = val;
                }
            }
            order
        } else {
            Vec::new()
        };

        let mut sub_order: Vec<usize> = (0..q.true_false_items.len()).collect();
        if q.question_type == QuestionType::TrueFalseGroup
            && exam.shuffle_true_false_items
            && sub_order.len() > 1
        {
            sub_order.shuffle(&mut rng);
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
            media_urls: q.media_urls.clone(),
            passage_id: q.passage_id.clone(),
            mermaid_diagram: q.mermaid_diagram.clone(),
            interactive_graph: q.interactive_graph.clone(),
            media_blocks: q.media_blocks.clone(),
            explanation_media_blocks: q.explanation_media_blocks.clone(),
        });
    }

    let mut remapped_passages: Vec<ReadingPassage> = exam
        .passages
        .iter()
        .map(|p| ReadingPassage {
            id: p.id.clone(),
            title: p.title.clone(),
            content: p.content.clone(),
            media_urls: p.media_urls.clone(),
            question_indices: Vec::new(),
        })
        .collect();
    for (idx, q) in snapshots.iter().enumerate() {
        if let Some(ref pid) = q.passage_id {
            if let Some(p) = remapped_passages.iter_mut().find(|rp| &rp.id == pid) {
                p.question_indices.push(idx);
            }
        }
    }

    AttemptSnapshot {
        attempt_id: attempt_id.to_string(),
        exam_id: exam.id.clone(),
        schema_version: exam.schema_version,
        attempt_seed: attempt_seed.to_string(),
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
        passages: remapped_passages,
        questions: snapshots,
        created_at_ms: now_ms,
    }
}

/// Builds an immutable `AttemptSnapshot` with OS-random shuffling (legacy/anonymous path).
#[allow(dead_code)]
pub fn build_attempt_snapshot(
    attempt_id: &str,
    exam: &Exam,
    questions_pool: &[Question],
    sub_exam_code: Option<String>,
    available_to_ms: Option<i64>,
    now_ms: i64,
) -> AttemptSnapshot {
    build_attempt_snapshot_for_user(
        attempt_id,
        exam,
        questions_pool,
        sub_exam_code,
        available_to_ms,
        now_ms,
        None,
    )
}

/// Builds an immutable `AttemptSnapshot` using BLAKE3 deterministic Xoshiro256** shuffling
/// (`seed = blake3(exam_id + ":" + user_id)`) when `user_id` is provided, matching
/// `wasm-core/src/shuffle.rs` 1:1 (two-pass: section passage-atomic blocks first, then
/// per-question options/TF sub-items) while keeping `passage_id` groups contiguous and
/// respecting `pinned_option_indices`.
pub fn build_attempt_snapshot_for_user(
    attempt_id: &str,
    exam: &Exam,
    questions_pool: &[Question],
    sub_exam_code: Option<String>,
    available_to_ms: Option<i64>,
    now_ms: i64,
    user_id: Option<&str>,
) -> AttemptSnapshot {
    let sub_cfg = exam.effective_sub_exam_config();
    let mut det_rng = user_id
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|uid| Blake3Rng::from_seed_str(&format!("{}:{uid}", exam.id)).0);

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
    let chosen_order = compute_section_order(
        &present_sections,
        sub_cfg.shuffle_groups,
        det_rng.as_mut(),
    );

    // Pass 1: order & shuffle all section blocks FIRST (exact RNG sequence parity with wasm-core)
    let mut ordered_questions: Vec<&Question> = Vec::with_capacity(questions_pool.len());
    for &section in &chosen_order {
        let Some(qs) = grouped.remove(&section) else {
            continue;
        };
        if exam.shuffle_questions {
            ordered_questions.extend(shuffle_section_preserving_passages(qs, det_rng.as_mut()));
        } else {
            ordered_questions.extend(qs);
        }
    }

    // Pass 2: shuffle options / TF sub-items in final question order
    let mut snapshots = Vec::with_capacity(ordered_questions.len());
    let mut total_score_centi: i64 = 0;
    for q in ordered_questions {
        let opt_order = if q.question_type == QuestionType::McqSingle {
            match det_rng.as_mut() {
                Some(r) => build_option_permutation_with_rng(
                    &q.options,
                    &q.pinned_option_indices,
                    exam.shuffle_options,
                    r,
                ),
                None => build_option_permutation(
                    &q.options,
                    &q.pinned_option_indices,
                    exam.shuffle_options,
                ),
            }
        } else {
            Vec::new()
        };
        let mut sub_order: Vec<usize> = (0..q.true_false_items.len()).collect();
        if q.question_type == QuestionType::TrueFalseGroup && exam.shuffle_true_false_items {
            match det_rng.as_mut() {
                Some(r) => r.shuffle(&mut sub_order),
                None => shuffle_slice(&mut sub_order),
            }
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
            media_urls: q.media_urls.clone(),
            passage_id: q.passage_id.clone(),
            mermaid_diagram: q.mermaid_diagram.clone(),
            interactive_graph: q.interactive_graph.clone(),
            media_blocks: q.media_blocks.clone(),
            explanation_media_blocks: q.explanation_media_blocks.clone(),
        });
    }

    // Remap passage.question_indices to match the snapshot's shuffled question order
    let mut remapped_passages: Vec<ReadingPassage> = exam
        .passages
        .iter()
        .map(|p| ReadingPassage {
            id: p.id.clone(),
            title: p.title.clone(),
            content: p.content.clone(),
            media_urls: p.media_urls.clone(),
            question_indices: Vec::new(),
        })
        .collect();
    for (idx, q) in snapshots.iter().enumerate() {
        if let Some(ref pid) = q.passage_id {
            if let Some(p) = remapped_passages.iter_mut().find(|rp| &rp.id == pid) {
                p.question_indices.push(idx);
            }
        }
    }

    AttemptSnapshot {
        attempt_id: attempt_id.to_string(),
        exam_id: exam.id.clone(),
        schema_version: exam.schema_version,
        attempt_seed: user_id
            .map(|u| format!("{}:{u}", exam.id))
            .unwrap_or_else(|| attempt_id.to_string()),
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
        passages: remapped_passages,
        questions: snapshots,
        created_at_ms: now_ms,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShuffledAnswerKeyEntry {
    pub question_number: usize,
    pub question_id: String,
    pub section: String,
    pub question_type: String,
    pub answer_display: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub correct_index: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamVariantData {
    pub code: String,
    pub seed_hex: String,
    pub question_order: Vec<usize>,
    pub questions: Vec<Question>,
    pub passages: Vec<ReadingPassage>,
    pub answer_key: Vec<ShuffledAnswerKeyEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MasterKeyRow {
    pub question_number: usize,
    pub section: String,
    pub question_type: String,
    pub answers_by_code: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamVariantsData {
    pub exam_id: String,
    pub title: String,
    pub variant_count: usize,
    pub codes: Vec<String>,
    pub variants: Vec<ExamVariantData>,
    pub master_answer_key_matrix: Vec<MasterKeyRow>,
}

fn section_code_str(sec: ExamSection) -> &'static str {
    match sec {
        ExamSection::PartI => "PART_I",
        ExamSection::PartIi => "PART_II",
        ExamSection::PartIii => "PART_III",
        ExamSection::PartIv => "PART_IV",
    }
}

fn qtype_code_str(qt: QuestionType) -> &'static str {
    match qt {
        QuestionType::McqSingle => "MCQ_SINGLE",
        QuestionType::TrueFalseGroup => "TRUE_FALSE_GROUP",
        QuestionType::ShortAnswer => "SHORT_ANSWER",
        QuestionType::Essay => "ESSAY",
    }
}

/// Generates `1..=8` distinct BLAKE3-shuffled exam variants (codes `start_code..start_code+count`)
/// preserving `passage_id` contiguity and `pinned_option_indices`, plus a cross-code
/// Master Answer Key Matrix matching `wasm-core/src/shuffle.rs::generate_exam_variants` 1:1.
pub fn generate_exam_variants_blake3(
    exam: &Exam,
    count: usize,
    start_code: u32,
) -> ExamVariantsData {
    let clamped = count.clamp(1, 8);
    let base_code = if start_code == 0 { 101 } else { start_code };
    let mut codes = Vec::with_capacity(clamped);
    let mut variants = Vec::with_capacity(clamped);
    let mut seen_sigs: Vec<String> = Vec::with_capacity(clamped);

    for i in 0..clamped {
        let code = format!("{}", base_code + i as u32);
        let mut chosen: Option<ExamVariantData> = None;

        for attempt in 0..8u32 {
            let seed_key = if attempt == 0 {
                format!("{}:variant:{code}", exam.id)
            } else {
                format!("{}:variant:{code}:retry:{attempt}", exam.id)
            };
            let (mut rng, seed_hex) = Blake3Rng::from_seed_str(&seed_key);

            // Group original question indices by canonical section order
            let mut section_buckets: BTreeMap<u8, Vec<usize>> = BTreeMap::new();
            for (idx, q) in exam.questions.iter().enumerate() {
                section_buckets
                    .entry(q.effective_section().sort_order())
                    .or_default()
                    .push(idx);
            }

            // Pass 1: shuffle passage-atomic blocks within each section
            let mut question_order: Vec<usize> = Vec::with_capacity(exam.questions.len());
            for (_, bucket) in section_buckets {
                let mut blocks: Vec<Vec<usize>> = Vec::new();
                let mut passage_block_pos: HashMap<&str, usize> = HashMap::new();
                for idx in bucket {
                    let pid = exam.questions[idx]
                        .passage_id
                        .as_deref()
                        .map(str::trim)
                        .filter(|s| !s.is_empty());
                    if let Some(p) = pid {
                        if let Some(&b_pos) = passage_block_pos.get(p) {
                            blocks[b_pos].push(idx);
                        } else {
                            let b_pos = blocks.len();
                            passage_block_pos.insert(p, b_pos);
                            blocks.push(vec![idx]);
                        }
                    } else {
                        blocks.push(vec![idx]);
                    }
                }
                rng.shuffle(&mut blocks);
                for blk in blocks {
                    question_order.extend(blk);
                }
            }

            // Pass 2: permute options / TF items & build answer key
            let mut out_qs: Vec<Question> = Vec::with_capacity(question_order.len());
            let mut answer_key: Vec<ShuffledAnswerKeyEntry> =
                Vec::with_capacity(question_order.len());

            for (pos, &orig_idx) in question_order.iter().enumerate() {
                let mut q = exam.questions[orig_idx].clone();
                let sec_str = section_code_str(q.effective_section()).to_string();
                let qt_str = qtype_code_str(q.question_type).to_string();
                let mut answer_display = String::new();
                let mut new_correct_index: Option<usize> = None;

                match q.question_type {
                    QuestionType::McqSingle => {
                        let opt_order = build_option_permutation_with_rng(
                            &q.options,
                            &q.pinned_option_indices,
                            true,
                            &mut rng,
                        );
                        let remapped_opts: Vec<String> = opt_order
                            .iter()
                            .map(|&oi| q.options[oi].clone())
                            .collect();
                        if let Some(new_idx) =
                            opt_order.iter().position(|&oi| oi == q.correct_index)
                        {
                            new_correct_index = Some(new_idx);
                            q.correct_index = new_idx;
                            let letter = (b'A' + (new_idx.min(25) as u8)) as char;
                            answer_display = letter.to_string();
                        }
                        q.options = remapped_opts;
                    }
                    QuestionType::TrueFalseGroup => {
                        let n = q.true_false_items.len();
                        let mut sub_order: Vec<usize> = (0..n).collect();
                        if exam.shuffle_true_false_items && n >= 2 {
                            rng.shuffle(&mut sub_order);
                        }
                        let mut remapped = Vec::with_capacity(n);
                        let mut parts = Vec::with_capacity(n);
                        for (di, &oi) in sub_order.iter().enumerate() {
                            let mut item = q.true_false_items[oi].clone();
                            let label = ((b'a' + (di.min(25) as u8)) as char).to_string();
                            item.id = label.clone();
                            parts.push(format!("{label}-{}", if item.is_true { "Đ" } else { "S" }));
                            remapped.push(item);
                        }
                        q.true_false_items = remapped;
                        answer_display = parts.join(", ");
                    }
                    QuestionType::ShortAnswer => {
                        answer_display = q.accepted_answers.join(" ; ");
                    }
                    QuestionType::Essay => {
                        answer_display = "Tự luận".to_string();
                    }
                }

                answer_key.push(ShuffledAnswerKeyEntry {
                    question_number: pos + 1,
                    question_id: q.id.clone(),
                    section: sec_str,
                    question_type: qt_str,
                    answer_display,
                    correct_index: new_correct_index,
                });
                out_qs.push(q);
            }

            let sig = format!(
                "{:?}|{}",
                question_order,
                answer_key
                    .iter()
                    .map(|k| k.answer_display.as_str())
                    .collect::<Vec<_>>()
                    .join(",")
            );
            if !seen_sigs.contains(&sig) || attempt == 7 {
                seen_sigs.push(sig);

                // Remap passages to new question indices for this variant
                let mut variant_passages: Vec<ReadingPassage> = exam
                    .passages
                    .iter()
                    .map(|p| ReadingPassage {
                        id: p.id.clone(),
                        title: p.title.clone(),
                        content: p.content.clone(),
                        media_urls: p.media_urls.clone(),
                        question_indices: Vec::new(),
                    })
                    .collect();
                for (q_idx, q) in out_qs.iter().enumerate() {
                    if let Some(ref pid) = q.passage_id {
                        if let Some(p) = variant_passages.iter_mut().find(|vp| &vp.id == pid) {
                            p.question_indices.push(q_idx);
                        }
                    }
                }

                chosen = Some(ExamVariantData {
                    code: code.clone(),
                    seed_hex,
                    question_order,
                    questions: out_qs,
                    passages: variant_passages,
                    answer_key,
                });
                break;
            }
        }

        if let Some(v) = chosen {
            codes.push(code);
            variants.push(v);
        }
    }

    // Build Master Cross-Code Answer Key Matrix
    let total_q = exam.questions.len();
    let mut master_answer_key_matrix = Vec::with_capacity(total_q);
    for q_idx in 0..total_q {
        let mut answers_by_code = BTreeMap::new();
        let mut sec = String::new();
        let mut qtype = String::new();
        for v in &variants {
            if let Some(entry) = v.answer_key.get(q_idx) {
                if sec.is_empty() {
                    sec = entry.section.clone();
                    qtype = entry.question_type.clone();
                }
                answers_by_code.insert(v.code.clone(), entry.answer_display.clone());
            }
        }
        master_answer_key_matrix.push(MasterKeyRow {
            question_number: q_idx + 1,
            section: sec,
            question_type: qtype,
            answers_by_code,
        });
    }

    ExamVariantsData {
        exam_id: exam.id.clone(),
        title: exam.title.clone(),
        variant_count: variants.len(),
        codes,
        variants,
        master_answer_key_matrix,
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
            passages: Vec::new(),
            organization: String::new(),
            school_year: String::new(),
            original_code: String::new(),
            section_scores: Default::default(),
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
            bounty_pool: None,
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
            passages: Vec::new(),
            organization: String::new(),
            school_year: String::new(),
            original_code: String::new(),
            section_scores: Default::default(),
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
            bounty_pool: None,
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

    fn make_passage_test_exam() -> Exam {
        let mut qs = Vec::new();
        for i in 1..=6usize {
            let mut q = Question::mcq_simple(
                format!("q{i}"),
                format!("Câu hỏi số {i}"),
                vec![
                    format!("Đáp án A-{i}"),
                    format!("Đáp án B-{i}"),
                    format!("Đáp án C-{i}"),
                    if i == 1 {
                        "Tất cả đều đúng".to_string()
                    } else {
                        format!("Đáp án D-{i}")
                    },
                ],
                1, // B is always the original correct option
                String::new(),
                "Đọc hiểu".into(),
                "medium".into(),
                None,
            );
            q.section = ExamSection::PartI;
            if i == 2 || i == 3 || i == 4 {
                q.passage_id = Some("pass-1".into());
            }
            if i == 5 {
                q.pinned_option_indices = vec![0];
            }
            qs.push(q);
        }
        let mut tf = Question::mcq_simple(
            "q7".into(),
            "Câu Đúng/Sai".into(),
            vec![],
            0,
            String::new(),
            "Hàm số".into(),
            "hard".into(),
            None,
        );
        tf.section = ExamSection::PartIi;
        tf.question_type = QuestionType::TrueFalseGroup;
        tf.true_false_items = vec![
            TrueFalseSubItem { id: "a".into(), content: "Mệnh đề a".into(), is_true: true },
            TrueFalseSubItem { id: "b".into(), content: "Mệnh đề b".into(), is_true: false },
            TrueFalseSubItem { id: "c".into(), content: "Mệnh đề c".into(), is_true: true },
            TrueFalseSubItem { id: "d".into(), content: "Mệnh đề d".into(), is_true: false },
        ];
        qs.push(tf);

        Exam {
            id: "exam-blake3-test".into(),
            title: "Đề thi BLAKE3 Parity".into(),
            description: String::new(),
            subject: "Toán học".into(),
            grade: "12".into(),
            education_level: "THPT".into(),
            grade_level: "12".into(),
            creator_id: "teacher-1".into(),
            creator_name: "GV".into(),
            class_id: None,
            class_ids: vec![],
            chapter: String::new(),
            difficulty: "medium".into(),
            rating_sum: 0,
            rating_count: 0,
            rating_avg: 0.0,
            bookmark_count: 0,
            deleted_at: None,
            deleted_by: None,
            share_code: "BLAKE301".into(),
            share_code_normalized: Some("blake301".into()),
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
            questions: qs,
            passages: vec![ReadingPassage {
                id: "pass-1".into(),
                title: "Đọc đoạn văn sau và trả lời câu 2-4".into(),
                content: "Nội dung đoạn văn chung".into(),
                media_urls: vec![],
                question_indices: vec![1, 2, 3],
            }],
            organization: "Sở GD&ĐT".into(),
            school_year: "2025-2026".into(),
            original_code: "101".into(),
            section_scores: Default::default(),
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
            shuffle_true_false_items: false,
            scoring_rule: ScoringRule::default(),
            section_scoring: None,
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            bounty_pool: None,
            created_at: now_iso(),
            updated_at: now_iso(),
        }
    }

    #[test]
    fn blake3_deterministic_shuffle_keeps_passages_contiguous_and_pins_options() {
        let exam = make_passage_test_exam();

        // Identical (exam_id, user_id) produces bit-for-bit identical snapshot order & option orders
        let s1 = build_attempt_snapshot_for_user(
            "att-a",
            &exam,
            &exam.questions,
            None,
            None,
            1000,
            Some("student-42"),
        );
        let s2 = build_attempt_snapshot_for_user(
            "att-b",
            &exam,
            &exam.questions,
            None,
            None,
            2000,
            Some("student-42"),
        );
        let ids1: Vec<&str> = s1.questions.iter().map(|q| q.id.as_str()).collect();
        let ids2: Vec<&str> = s2.questions.iter().map(|q| q.id.as_str()).collect();
        assert_eq!(ids1, ids2);
        let opts1: Vec<&Vec<usize>> = s1.questions.iter().map(|q| &q.option_order).collect();
        let opts2: Vec<&Vec<usize>> = s2.questions.iter().map(|q| &q.option_order).collect();
        assert_eq!(opts1, opts2);

        // Across 20 distinct student seeds: passage block [q2, q3, q4] is ALWAYS contiguous in exact order
        // AND pinned options (q1 index 3 "Tất cả đều đúng", q5 explicit pin 0) ALWAYS stay fixed!
        for uid_n in 0..20 {
            let snap = build_attempt_snapshot_for_user(
                "att",
                &exam,
                &exam.questions,
                None,
                None,
                1000,
                Some(&format!("student-{uid_n}")),
            );
            let p_positions: Vec<usize> = snap
                .questions
                .iter()
                .enumerate()
                .filter(|(_, q)| q.passage_id.as_deref() == Some("pass-1"))
                .map(|(i, _)| i)
                .collect();
            assert_eq!(p_positions.len(), 3);
            assert_eq!(p_positions[1], p_positions[0] + 1);
            assert_eq!(p_positions[2], p_positions[0] + 2);
            assert_eq!(snap.questions[p_positions[0]].id, "q2");
            assert_eq!(snap.questions[p_positions[1]].id, "q3");
            assert_eq!(snap.questions[p_positions[2]].id, "q4");
            assert_eq!(snap.passages[0].question_indices, p_positions);

            let q1_s = snap.questions.iter().find(|q| q.id == "q1").unwrap();
            assert_eq!(q1_s.option_order[3], 3);
            let q5_s = snap.questions.iter().find(|q| q.id == "q5").unwrap();
            assert_eq!(q5_s.option_order[0], 0);
        }
    }

    #[test]
    fn blake3_generate_exam_variants_produces_distinct_codes_and_master_key() {
        let exam = make_passage_test_exam();
        let out = generate_exam_variants_blake3(&exam, 4, 101);
        assert_eq!(out.variant_count, 4);
        assert_eq!(out.codes, vec!["101", "102", "103", "104"]);
        assert_eq!(out.master_answer_key_matrix.len(), exam.questions.len());

        for v in &out.variants {
            assert_eq!(v.questions.len(), exam.questions.len());
            assert_eq!(v.answer_key.len(), exam.questions.len());
            // Passage contiguity preserved in every variant
            let p_idx = &v.passages[0].question_indices;
            assert_eq!(p_idx.len(), 3);
            assert_eq!(p_idx[1], p_idx[0] + 1);
            assert_eq!(p_idx[2], p_idx[0] + 2);
            // Remapped MCQ correct_index ALWAYS points to original "Đáp án B-{i}" text!
            for q in &v.questions {
                if q.question_type == QuestionType::McqSingle {
                    assert!(q.options[q.correct_index].starts_with("Đáp án B-"));
                }
            }
        }
        // Determinism check: regenerating returns identical codes & master key
        let out2 = generate_exam_variants_blake3(&exam, 4, 101);
        assert_eq!(
            out.master_answer_key_matrix[0].answers_by_code,
            out2.master_answer_key_matrix[0].answers_by_code
        );
    }

    #[test]
    fn fisher_yates_seeded_shuffle_preserves_all_questions_and_maps_4_tf_statements_accurately() {
        let mut exam = make_passage_test_exam();
        exam.shuffle_true_false_items = true;
        // Add a second 4-statement Đ-S question to verify multi-question shuffle + zero duplicates
        let mut tf2 = Question::mcq_simple(
            "q8".into(),
            "Câu Đúng/Sai 2".into(),
            vec![],
            0,
            String::new(),
            "Tích phân".into(),
            "medium".into(),
            None,
        );
        tf2.section = ExamSection::PartIi;
        tf2.question_type = QuestionType::TrueFalseGroup;
        tf2.true_false_items = vec![
            TrueFalseSubItem { id: "a".into(), content: "Ý 1 Đúng".into(), is_true: true },
            TrueFalseSubItem { id: "b".into(), content: "Ý 2 Đúng".into(), is_true: true },
            TrueFalseSubItem { id: "c".into(), content: "Ý 3 Sai".into(), is_true: false },
            TrueFalseSubItem { id: "d".into(), content: "Ý 4 Sai".into(), is_true: false },
        ];
        exam.questions.push(tf2);

        // 1. Seed reproducibility & zero missing/duplicate question IDs across 25 seeds
        let mut expected_ids: Vec<String> = exam.questions.iter().map(|q| q.id.clone()).collect();
        expected_ids.sort();
        let mut observed_tf_orders: std::collections::HashSet<Vec<usize>> = std::collections::HashSet::new();

        for i in 0..25 {
            let seed = format!("exam-1:student-{i}:attempt-{i}");
            let s1 = build_attempt_snapshot_seeded("att-1", &exam, &exam.questions, None, None, 1000, &seed);
            let s2 = build_attempt_snapshot_seeded("att-2", &exam, &exam.questions, None, None, 2000, &seed);
            assert_eq!(s1.attempt_seed, seed);
            let ids1: Vec<String> = s1.questions.iter().map(|q| q.id.clone()).collect();
            let ids2: Vec<String> = s2.questions.iter().map(|q| q.id.clone()).collect();
            assert_eq!(ids1, ids2, "identical seed must reproduce exact question order");

            let mut sorted_ids = ids1.clone();
            sorted_ids.sort();
            assert_eq!(sorted_ids, expected_ids, "no lost or duplicate questions allowed");

            // Check 4-statement True/False sub_item_order is a valid bijection of 0..4 and grades 100% accurately!
            let q7 = s1.questions.iter().find(|q| q.id == "q7").unwrap();
            let mut sub_sorted = q7.sub_item_order.clone();
            sub_sorted.sort();
            assert_eq!(sub_sorted, vec![0, 1, 2, 3]);
            observed_tf_orders.insert(q7.sub_item_order.clone());

            // Simulate student answering according to the SHUFFLED display order using item.id!
            let mut tf_ans = HashMap::new();
            for &orig_idx in &q7.sub_item_order {
                let item = &q7.true_false_items[orig_idx];
                tf_ans.insert(item.id.clone(), item.is_true);
            }
            let graded = crate::scoring::grade_snapshot(
                &s1,
                &[crate::models::AnswerEntry {
                    question_id: "q7".into(),
                    selected_index: None,
                    tf_answers: Some(tf_ans),
                    short_answer: None,
                    essay_text: None,
                    essay_media_ids: vec![],
                }],
                &HashMap::new(),
                false,
            );
            let d7 = graded.details.iter().find(|d| d.question_id == "q7").unwrap();
            assert!(d7.is_correct, "4-statement shuffled TF must grade 100% correct");
            assert_eq!(d7.tf_correct_count, Some(4));
            assert_eq!(d7.awarded_points_centi, q7.points_centi);
            // Review true_false_items must match the shuffled display order!
            let review_ids: Vec<&str> = d7.true_false_items.iter().map(|it| it.id.as_str()).collect();
            let display_ids: Vec<&str> = q7
                .sub_item_order
                .iter()
                .map(|&idx| q7.true_false_items[idx].id.as_str())
                .collect();
            assert_eq!(review_ids, display_ids);
        }
        assert!(
            observed_tf_orders.len() > 1,
            "Fisher-Yates over 25 distinct seeds must produce distinct 4-statement permutations"
        );
    }
}
