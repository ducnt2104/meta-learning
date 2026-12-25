use crate::codec::fold_vietnamese;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};

/// Deterministic Xoshiro256** PRNG seeded from a 256-bit BLAKE3 digest.
/// Produces identical permutations across WASM and native architectures.
struct Blake3Rng {
    s: [u64; 4],
}

impl Blake3Rng {
    fn from_seed_str(seed_input: &str) -> (Self, String) {
        let hash = blake3::hash(seed_input.as_bytes());
        let bytes = hash.as_bytes();
        let mut s = [0u64; 4];
        for i in 0..4 {
            let off = i * 8;
            s[i] = u64::from_le_bytes([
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
    fn next_u64(&mut self) -> u64 {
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
    fn gen_range(&mut self, bound: usize) -> usize {
        if bound <= 1 {
            return 0;
        }
        let b = bound as u64;
        // Lemire unbiased fast range reduction
        let zone = u64::MAX - (u64::MAX % b);
        loop {
            let r = self.next_u64();
            if r < zone {
                return (r % b) as usize;
            }
        }
    }

    fn shuffle<T>(&mut self, slice: &mut [T]) {
        if slice.len() <= 1 {
            return;
        }
        for i in (1..slice.len()).rev() {
            let j = self.gen_range(i + 1);
            slice.swap(i, j);
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct ShuffleOptions {
    #[serde(default = "default_true")]
    pub shuffle_questions: bool,
    #[serde(default = "default_true")]
    pub shuffle_options: bool,
    #[serde(default)]
    pub shuffle_true_false_items: bool,
    #[serde(default = "default_true")]
    pub keep_sections_ordered: bool,
    #[serde(default = "default_true")]
    pub keep_passages_contiguous: bool,
}

fn default_true() -> bool {
    true
}

impl Default for ShuffleOptions {
    fn default() -> Self {
        Self {
            shuffle_questions: true,
            shuffle_options: true,
            shuffle_true_false_items: false,
            keep_sections_ordered: true,
            keep_passages_contiguous: true,
        }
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
pub struct ShuffledExamResult {
    pub seed_hex: String,
    pub exam_id: String,
    pub user_id: String,
    pub question_order: Vec<usize>,
    pub questions: Vec<Value>,
    pub answer_key: Vec<ShuffledAnswerKeyEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamVariantItem {
    pub code: String,
    pub seed_hex: String,
    pub question_order: Vec<usize>,
    pub questions: Vec<Value>,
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
pub struct ExamVariantsResult {
    pub exam_id: String,
    pub variant_count: usize,
    pub codes: Vec<String>,
    pub variants: Vec<ExamVariantItem>,
    pub master_answer_key_matrix: Vec<MasterKeyRow>,
}

fn is_vietnamese_composite_option(text: &str) -> bool {
    let f = fold_vietnamese(text);
    let compact = f.split_whitespace().collect::<Vec<_>>().join(" ");
    compact.contains("tat ca deu dung")
        || compact.contains("tat ca cac dap an")
        || compact.contains("tat ca cac phuong an")
        || compact.contains("tat ca cac y tren")
        || compact.contains("ca a va b")
        || compact.contains("ca a, b")
        || compact.contains("ca b va c")
        || compact.contains("ca hai dap an")
        || compact.contains("khong co dap an nao dung")
        || compact.contains("all of the above")
        || compact.contains("none of the above")
}

fn section_rank(sec: &str) -> usize {
    match sec.trim().to_ascii_uppercase().as_str() {
        "PART_I" | "PART_1" | "I" => 0,
        "PART_II" | "PART_2" | "II" => 1,
        "PART_III" | "PART_3" | "III" => 2,
        "PART_IV" | "PART_4" | "IV" => 3,
        _ => 0,
    }
}

fn infer_section(q: &Value) -> String {
    if let Some(s) = q.get("section").and_then(Value::as_str) {
        if !s.trim().is_empty() {
            return s.trim().to_ascii_uppercase();
        }
    }
    match q
        .get("question_type")
        .and_then(Value::as_str)
        .unwrap_or("MCQ_SINGLE")
        .to_ascii_uppercase()
        .as_str()
    {
        "TRUE_FALSE_GROUP" | "TRUE_FALSE" => "PART_II".to_string(),
        "SHORT_ANSWER" => "PART_III".to_string(),
        "ESSAY" => "PART_IV".to_string(),
        _ => "PART_I".to_string(),
    }
}

fn infer_qtype(q: &Value) -> String {
    if let Some(t) = q.get("question_type").and_then(Value::as_str) {
        if !t.trim().is_empty() {
            return t.trim().to_ascii_uppercase();
        }
    }
    if q.get("true_false_items")
        .and_then(Value::as_array)
        .is_some_and(|a| !a.is_empty())
    {
        return "TRUE_FALSE_GROUP".to_string();
    }
    if q.get("accepted_answers")
        .and_then(Value::as_array)
        .is_some_and(|a| !a.is_empty())
    {
        return "SHORT_ANSWER".to_string();
    }
    "MCQ_SINGLE".to_string()
}

fn extract_questions_and_id(exam_val: &Value) -> Result<(String, Vec<Value>), String> {
    if let Some(arr) = exam_val.as_array() {
        return Ok(("exam".to_string(), arr.clone()));
    }
    let id = exam_val
        .get("id")
        .or_else(|| exam_val.get("exam_id"))
        .and_then(Value::as_str)
        .unwrap_or("exam")
        .to_string();
    let qs = exam_val
        .get("questions")
        .and_then(Value::as_array)
        .ok_or_else(|| "exam_json phải là mảng câu hỏi hoặc đối tượng chứa `questions`.".to_string())?
        .clone();
    Ok((id, qs))
}

fn shuffle_with_rng(
    questions: &[Value],
    rng: &mut Blake3Rng,
    opts: &ShuffleOptions,
) -> (Vec<usize>, Vec<Value>, Vec<ShuffledAnswerKeyEntry>) {
    // Group indices by section (if keep_sections_ordered), and within each group keep passage_id blocks atomic
    let mut section_buckets: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for (idx, q) in questions.iter().enumerate() {
        let bucket_key = if opts.keep_sections_ordered {
            section_rank(&infer_section(q))
        } else {
            0
        };
        section_buckets.entry(bucket_key).or_default().push(idx);
    }

    let mut ordered_indices: Vec<usize> = Vec::with_capacity(questions.len());
    for (_, bucket) in section_buckets {
        if !opts.shuffle_questions {
            ordered_indices.extend(bucket);
            continue;
        }
        if !opts.keep_passages_contiguous {
            let mut b = bucket;
            rng.shuffle(&mut b);
            ordered_indices.extend(b);
            continue;
        }
        // Build atomic blocks: each unique passage_id is 1 block preserving internal question order;
        // standalone questions are single-element blocks.
        let mut blocks: Vec<Vec<usize>> = Vec::new();
        let mut passage_block_pos: HashMap<String, usize> = HashMap::new();
        for idx in bucket {
            let pid = questions[idx]
                .get("passage_id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty());
            if let Some(p) = pid {
                if let Some(&b_pos) = passage_block_pos.get(p) {
                    blocks[b_pos].push(idx);
                } else {
                    let b_pos = blocks.len();
                    passage_block_pos.insert(p.to_string(), b_pos);
                    blocks.push(vec![idx]);
                }
            } else {
                blocks.push(vec![idx]);
            }
        }
        rng.shuffle(&mut blocks);
        for blk in blocks {
            ordered_indices.extend(blk);
        }
    }

    let mut out_qs = Vec::with_capacity(ordered_indices.len());
    let mut answer_key = Vec::with_capacity(ordered_indices.len());

    for (pos, &orig_idx) in ordered_indices.iter().enumerate() {
        let mut q = questions[orig_idx].clone();
        let sec = infer_section(&q);
        let qtype = infer_qtype(&q);
        let qid = q
            .get("id")
            .and_then(Value::as_str)
            .map(str::to_string)
            .unwrap_or_else(|| format!("q{}", orig_idx + 1));

        let mut answer_display = String::new();
        let mut new_correct_index: Option<usize> = None;

        match qtype.as_str() {
            "MCQ_SINGLE" | "MCQ" => {
                let raw_opts: Vec<String> = q
                    .get("options")
                    .and_then(Value::as_array)
                    .map(|arr| {
                        arr.iter()
                            .map(|v| v.as_str().unwrap_or_default().to_string())
                            .collect()
                    })
                    .unwrap_or_default();
                let n = raw_opts.len();
                let orig_correct = q
                    .get("correct_index")
                    .and_then(Value::as_u64)
                    .map(|v| v as usize);

                let explicit_pinned: Vec<usize> = q
                    .get("pinned_option_indices")
                    .and_then(Value::as_array)
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|v| v.as_u64().map(|x| x as usize))
                            .collect()
                    })
                    .unwrap_or_default();

                let mut option_order: Vec<usize> = (0..n).collect();
                if opts.shuffle_options && n >= 2 {
                    let mut movable_slots: Vec<usize> = Vec::with_capacity(n);
                    let mut movable_vals: Vec<usize> = Vec::with_capacity(n);
                    for (i, opt_txt) in raw_opts.iter().enumerate() {
                        let pinned = explicit_pinned.contains(&i)
                            || is_vietnamese_composite_option(opt_txt);
                        if !pinned {
                            movable_slots.push(i);
                            movable_vals.push(i);
                        }
                    }
                    rng.shuffle(&mut movable_vals);
                    for (slot, val) in movable_slots.into_iter().zip(movable_vals.into_iter()) {
                        option_order[slot] = val;
                    }
                }

                let remapped_opts: Vec<Value> = option_order
                    .iter()
                    .map(|&oi| Value::String(raw_opts[oi].clone()))
                    .collect();
                if let Some(oc) = orig_correct {
                    if let Some(new_idx) = option_order.iter().position(|&oi| oi == oc) {
                        new_correct_index = Some(new_idx);
                        let letter = (b'A' + (new_idx.min(25) as u8)) as char;
                        answer_display = letter.to_string();
                    }
                }
                if let Some(obj) = q.as_object_mut() {
                    obj.insert("options".to_string(), Value::Array(remapped_opts));
                    obj.insert(
                        "option_order".to_string(),
                        serde_json::to_value(&option_order).unwrap_or(Value::Null),
                    );
                    if let Some(nci) = new_correct_index {
                        obj.insert("correct_index".to_string(), Value::from(nci));
                    }
                }
            }
            "TRUE_FALSE_GROUP" | "TRUE_FALSE" => {
                let items = q
                    .get("true_false_items")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                let n = items.len();
                let mut sub_order: Vec<usize> = (0..n).collect();
                if opts.shuffle_true_false_items && n >= 2 {
                    rng.shuffle(&mut sub_order);
                }
                let mut remapped = Vec::with_capacity(n);
                let mut parts = Vec::with_capacity(n);
                for (di, &oi) in sub_order.iter().enumerate() {
                    let mut it = items[oi].clone();
                    let label = ((b'a' + (di.min(25) as u8)) as char).to_string();
                    let is_true = it.get("is_true").and_then(Value::as_bool).unwrap_or(false);
                    if let Some(obj) = it.as_object_mut() {
                        obj.insert("display_label".to_string(), Value::String(label.clone()));
                    }
                    parts.push(format!("{label}-{}", if is_true { "Đ" } else { "S" }));
                    remapped.push(it);
                }
                answer_display = parts.join(", ");
                if let Some(obj) = q.as_object_mut() {
                    obj.insert("true_false_items".to_string(), Value::Array(remapped));
                    obj.insert(
                        "sub_item_order".to_string(),
                        serde_json::to_value(&sub_order).unwrap_or(Value::Null),
                    );
                }
            }
            "SHORT_ANSWER" => {
                answer_display = q
                    .get("accepted_answers")
                    .and_then(Value::as_array)
                    .map(|arr| {
                        arr.iter()
                            .filter_map(Value::as_str)
                            .collect::<Vec<_>>()
                            .join(" ; ")
                    })
                    .unwrap_or_default();
            }
            _ => {
                answer_display = "Tự luận".to_string();
            }
        }

        answer_key.push(ShuffledAnswerKeyEntry {
            question_number: pos + 1,
            question_id: qid,
            section: sec,
            question_type: qtype,
            answer_display,
            correct_index: new_correct_index,
        });
        out_qs.push(q);
    }

    (ordered_indices, out_qs, answer_key)
}

pub fn shuffle_exam_deterministic_impl(
    exam_json: &str,
    exam_id: &str,
    user_id: &str,
    opts_json: &str,
) -> Result<ShuffledExamResult, String> {
    let val: Value =
        serde_json::from_str(exam_json).map_err(|e| format!("exam_json không hợp lệ: {e}"))?;
    let (parsed_id, questions) = extract_questions_and_id(&val)?;
    let eff_exam_id = if exam_id.trim().is_empty() {
        parsed_id
    } else {
        exam_id.trim().to_string()
    };
    let eff_user_id = user_id.trim().to_string();
    let opts: ShuffleOptions = if opts_json.trim().is_empty() {
        ShuffleOptions::default()
    } else {
        serde_json::from_str(opts_json).map_err(|e| format!("opts_json không hợp lệ: {e}"))?
    };

    let seed_key = format!("{eff_exam_id}:{eff_user_id}");
    let (mut rng, seed_hex) = Blake3Rng::from_seed_str(&seed_key);
    let (question_order, shuffled_qs, answer_key) = shuffle_with_rng(&questions, &mut rng, &opts);

    Ok(ShuffledExamResult {
        seed_hex,
        exam_id: eff_exam_id,
        user_id: eff_user_id,
        question_order,
        questions: shuffled_qs,
        answer_key,
    })
}

pub fn generate_exam_variants_impl(
    exam_json: &str,
    count: usize,
    start_code: u32,
    opts_json: &str,
) -> Result<ExamVariantsResult, String> {
    let val: Value =
        serde_json::from_str(exam_json).map_err(|e| format!("exam_json không hợp lệ: {e}"))?;
    let (exam_id, questions) = extract_questions_and_id(&val)?;
    let opts: ShuffleOptions = if opts_json.trim().is_empty() {
        ShuffleOptions::default()
    } else {
        serde_json::from_str(opts_json).map_err(|e| format!("opts_json không hợp lệ: {e}"))?
    };

    let clamped = count.clamp(1, 12);
    let base_code = if start_code == 0 { 101 } else { start_code };
    let mut codes = Vec::with_capacity(clamped);
    let mut variants = Vec::with_capacity(clamped);
    let mut seen_sigs: Vec<String> = Vec::with_capacity(clamped);

    for i in 0..clamped {
        let code = format!("{}", base_code + i as u32);
        let mut chosen = None;
        for attempt in 0..8u32 {
            let seed_key = if attempt == 0 {
                format!("{exam_id}:variant:{code}")
            } else {
                format!("{exam_id}:variant:{code}:retry:{attempt}")
            };
            let (mut rng, seed_hex) = Blake3Rng::from_seed_str(&seed_key);
            let (q_order, qs, key) = shuffle_with_rng(&questions, &mut rng, &opts);
            let sig = format!(
                "{:?}|{}",
                q_order,
                key.iter()
                    .map(|k| k.answer_display.as_str())
                    .collect::<Vec<_>>()
                    .join(",")
            );
            if !seen_sigs.contains(&sig) || attempt == 7 {
                seen_sigs.push(sig);
                chosen = Some((seed_hex, q_order, qs, key));
                break;
            }
        }
        let (seed_hex, question_order, qs, answer_key) = chosen.unwrap();
        codes.push(code.clone());
        variants.push(ExamVariantItem {
            code,
            seed_hex,
            question_order,
            questions: qs,
            answer_key,
        });
    }

    // Build master cross-code Answer Key matrix aligned by question_number
    let max_q = variants
        .iter()
        .map(|v| v.answer_key.len())
        .max()
        .unwrap_or(0);
    let mut master_answer_key_matrix = Vec::with_capacity(max_q);
    for q_idx in 0..max_q {
        let mut answers_by_code = BTreeMap::new();
        let mut section = "PART_I".to_string();
        let mut question_type = "MCQ_SINGLE".to_string();
        for var in &variants {
            if let Some(entry) = var.answer_key.get(q_idx) {
                section = entry.section.clone();
                question_type = entry.question_type.clone();
                answers_by_code.insert(var.code.clone(), entry.answer_display.clone());
            }
        }
        master_answer_key_matrix.push(MasterKeyRow {
            question_number: q_idx + 1,
            section,
            question_type,
            answers_by_code,
        });
    }

    Ok(ExamVariantsResult {
        exam_id,
        variant_count: variants.len(),
        codes,
        variants,
        master_answer_key_matrix,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_exam_json() -> String {
        serde_json::json!({
            "id": "exam-2026",
            "questions": [
                {"id":"q1","section":"PART_I","question_type":"MCQ_SINGLE","content":"C1","options":["A1","B1","C1","Tất cả đều đúng"],"correct_index":1,"passage_id":"p1"},
                {"id":"q2","section":"PART_I","question_type":"MCQ_SINGLE","content":"C2","options":["A2","B2","C2","D2"],"correct_index":2,"passage_id":"p1"},
                {"id":"q3","section":"PART_I","question_type":"MCQ_SINGLE","content":"C3","options":["A3","B3","C3","D3"],"correct_index":0},
                {"id":"q4","section":"PART_I","question_type":"MCQ_SINGLE","content":"C4","options":["A4","B4","C4","D4"],"correct_index":3},
                {"id":"q5","section":"PART_II","question_type":"TRUE_FALSE_GROUP","content":"TF1","true_false_items":[
                    {"id":"a","content":"s1","is_true":true},
                    {"id":"b","content":"s2","is_true":false},
                    {"id":"c","content":"s3","is_true":true},
                    {"id":"d","content":"s4","is_true":false}
                ]},
                {"id":"q6","section":"PART_III","question_type":"SHORT_ANSWER","content":"SA1","accepted_answers":["12.5"]}
            ]
        })
        .to_string()
    }

    #[test]
    fn blake3_shuffle_is_deterministic_preserves_passages_and_pins_composite_options() {
        let json = sample_exam_json();
        let r1 = shuffle_exam_deterministic_impl(&json, "exam-2026", "student-42", "{}").unwrap();
        let r2 = shuffle_exam_deterministic_impl(&json, "exam-2026", "student-42", "{}").unwrap();
        assert_eq!(r1.seed_hex, r2.seed_hex);
        assert_eq!(r1.question_order, r2.question_order);

        // Passage p1 questions (orig indices 0 and 1) MUST remain contiguous and in order [0, 1]
        let pos0 = r1.question_order.iter().position(|&x| x == 0).unwrap();
        let pos1 = r1.question_order.iter().position(|&x| x == 1).unwrap();
        assert_eq!(pos1, pos0 + 1, "passage questions must remain contiguous");

        // Sections stay ordered: Part I (0..4), Part II (4), Part III (5)
        assert_eq!(r1.question_order[4], 4);
        assert_eq!(r1.question_order[5], 5);

        // Composite option "Tất cả đều đúng" at index 3 of q1 MUST stay pinned at index 3
        let q1 = r1.questions.iter().find(|q| q["id"] == "q1").unwrap();
        assert_eq!(q1["options"][3], "Tất cả đều đúng");
        // Correct answer text must still be "B1" at its new correct_index
        let new_ci = q1["correct_index"].as_u64().unwrap() as usize;
        assert_eq!(q1["options"][new_ci], "B1");
    }

    #[test]
    fn generates_4_to_8_distinct_printable_variants_with_master_matrix() {
        let json = sample_exam_json();
        let vars = generate_exam_variants_impl(&json, 6, 101, "{}").unwrap();
        assert_eq!(vars.variant_count, 6);
        assert_eq!(vars.codes, vec!["101", "102", "103", "104", "105", "106"]);
        assert_eq!(vars.master_answer_key_matrix.len(), 6);
        assert_eq!(vars.master_answer_key_matrix[0].answers_by_code.len(), 6);
        assert_eq!(vars.master_answer_key_matrix[5].answers_by_code["101"], "12.5");
    }
}
