pub mod analytics;
pub mod ast_parser;
pub mod codec;
pub mod docx;
pub mod fsrs;
pub mod index_search;
pub mod ocr_preproc;
pub mod parser;
pub mod scoring;
pub mod search;
pub mod shuffle;
pub mod sim;

use serde_json::json;
use wasm_bindgen::prelude::*;

fn to_json_string<T: serde::Serialize>(val: &T) -> String {
    serde_json::to_string(val).unwrap_or_else(|e| {
        json!({ "error": format!("JSON serialization error: {}", e) }).to_string()
    })
}

#[wasm_bindgen]
pub fn parse_exam_text(raw: &str) -> String {
    let result = parser::parse_exam(raw);
    to_json_string(&result)
}

#[wasm_bindgen]
pub fn score_draft(answers_json: &str, questions_json: &str) -> String {
    match analytics::score_draft_impl(answers_json, questions_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "score": 0.0,
            "correct_count": 0,
            "total_questions": 0,
            "details": []
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn compute_exam_analytics(submissions_json: &str, questions_json: &str) -> String {
    match analytics::compute_exam_analytics_impl(submissions_json, questions_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "total_submissions": 0,
            "mean": 0.0,
            "median": 0.0,
            "min": 0.0,
            "max": 0.0,
            "histogram": [
                { "range": "0-2", "count": 0 },
                { "range": "2-4", "count": 0 },
                { "range": "4-6", "count": 0 },
                { "range": "6-8", "count": 0 },
                { "range": "8-10", "count": 0 }
            ],
            "item_analysis": [],
            "leaderboard": []
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn compress_text(input: &str) -> String {
    let result = codec::compress_text_impl(input);
    to_json_string(&result)
}

#[wasm_bindgen]
pub fn extract_csv_users(csv: &str) -> String {
    let result = codec::extract_csv_users_impl(csv);
    to_json_string(&result)
}

#[wasm_bindgen]
pub fn detect_guesses(timings_json: &str, questions_json: &str, answers_json: &str) -> String {
    match analytics::detect_guesses_impl(timings_json, questions_json, answers_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "flagged": [],
            "total_flagged": 0,
            "total_correct": 0,
            "total_checked": 0,
            "guess_ratio": 0.0,
            "risk_level": "low"
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn fuzzy_search_library(
    items_json: &str,
    query: &str,
    subject_filter: &str,
    grade_filter: &str,
) -> String {
    match search::fuzzy_search_library_impl(items_json, query, subject_filter, grade_filter) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "results": [],
            "total": 0,
            "elapsed_us": 0
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn search_catalog_items(items_json: &str, query: &str, filters_json: &str) -> String {
    match search::search_catalog_items_impl(items_json, query, filters_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "ids": [],
            "total": 0,
            "elapsed_us": 0
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn compress_json_payload(json_str: &str) -> String {
    match codec::compress_json_payload_impl(json_str) {
        Ok(res) => to_json_string(&res),
        Err(err) => {
            let len = json_str.len();
            json!({
                "error": err,
                "minified": json_str,
                "original_bytes": len,
                "minified_bytes": len,
                "saved_percent": 0.0
            })
            .to_string()
        }
    }
}

#[wasm_bindgen]
pub fn analyze_timing_local(timings_json: &str, total_questions: usize) -> String {
    match analytics::analyze_timing_local_impl(timings_json, total_questions) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "answered_count": 0,
            "total_questions": total_questions,
            "total_ms": 0,
            "avg_ms": 0.0,
            "median_ms": 0.0,
            "min_ms": 0,
            "max_ms": 0,
            "fast_count": 0,
            "pacing_status": "idle",
            "summary": err
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn normalize_vn_keywords(text: &str) -> String {
    let result = search::normalize_vn_keywords_impl(text);
    to_json_string(&result)
}

#[wasm_bindgen]
pub fn score_library_match(query: &str, candidate_json: &str) -> String {
    match search::score_library_match_impl(query, candidate_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "score": 0.0,
            "tier": "low",
            "matched_keywords": []
        })
        .to_string(),
    }
}

// ============================================================================
// MetaLearn AI v3.0 Exports — Exact Section Scoring, Stateful Search Index, FSRS-5
// ============================================================================

#[wasm_bindgen]
pub fn validate_exam_scoring(config_json: &str) -> String {
    match scoring::validate_exam_scoring_impl(config_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "valid": false,
            "errors": [{ "code": "INVALID_INPUT", "message": err }],
            "warnings": [],
            "total_questions": 0,
            "total_max_milli": 0,
            "total_max_points": 0.0,
            "total_max_display": "0",
            "tf_tiers_milli": [0, 100, 250, 500, 1000],
            "sections": [],
            "per_question_points_milli": {}
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn score_exam_sections(snapshot_json: &str, answers_json: &str) -> String {
    match scoring::score_exam_sections_impl(snapshot_json, answers_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "total_awarded_milli": 0,
            "total_max_milli": 0,
            "total_awarded_points": 0.0,
            "total_max_points": 0.0,
            "total_awarded_display": "0",
            "total_max_display": "0",
            "score_10": 0.0,
            "correct_count": 0,
            "total_questions": 0,
            "has_pending_essay": false,
            "sections": [],
            "details": []
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn search_index_build(namespace: &str, docs_json: &str) -> String {
    match index_search::search_index_build_impl(namespace, docs_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "namespace": namespace,
            "count": 0,
            "vocab_size": 0,
            "build_us": 0
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn search_index_query(
    namespace: &str,
    query: &str,
    filters_json: &str,
    limit: usize,
) -> String {
    match index_search::search_index_query_impl(namespace, query, filters_json, limit) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "namespace": namespace,
            "results": [],
            "total": 0,
            "indexed_count": 0,
            "elapsed_us": 0
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn search_index_clear(namespace: &str) -> String {
    let res = index_search::search_index_clear_impl(namespace);
    to_json_string(&res)
}

#[wasm_bindgen]
pub fn fsrs_schedule(card_json: &str, rating: u8, now_ms: f64, params_json: &str) -> String {
    match fsrs::fsrs_schedule_impl(card_json, rating, now_ms, params_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "id": "",
            "rating": rating,
            "state": "new",
            "stability": 0.0,
            "difficulty": 5.0,
            "retrievability": 0.0,
            "elapsed_days": 0.0,
            "interval_days": 0.0,
            "scheduled_days": 0,
            "reps": 0,
            "lapses": 0,
            "last_review_ms": now_ms,
            "next_review_ms": now_ms,
            "previews": []
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn fsrs_batch_prioritize(cards_json: &str, now_ms: f64, limit: usize) -> String {
    match fsrs::fsrs_batch_prioritize_impl(cards_json, now_ms, limit) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "items": [],
            "due_count": 0,
            "new_count": 0,
            "total_count": 0,
            "average_retrievability": 1.0
        })
        .to_string(),
    }
}

// ============================================================================
// MetaLearn AI v3.0 Exports — 19 High-FPS 2D/3D Parametric Simulation Kernels
// ============================================================================

#[wasm_bindgen]
pub fn sim_compute(engine_id: &str, params_json: &str) -> String {
    match sim::sim_compute_impl(engine_id, params_json) {
        Ok(val) => to_json_string(&val),
        Err(err) => json!({
            "error": err,
            "engine_id": engine_id
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn sim_eval_f32(engine_id: &str, params_json: &str) -> Vec<f32> {
    sim::sim_eval_f32_impl(engine_id, params_json)
}

// ============================================================================
// MetaLearn AI v5.0 Exports — Local DOCX + OMML, OCR Preproc, Full AST Parser, BLAKE3 Shuffle
// ============================================================================

#[wasm_bindgen]
pub fn extract_docx_local(bytes: &[u8]) -> String {
    match docx::extract_docx_local_impl(bytes) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "kind": "docx_extract_v1",
            "plain_text": "",
            "elements": [],
            "media": [],
            "omml_count": 0,
            "warnings": [err]
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn preprocess_ocr_rgba(rgba: &[u8], width: u32, height: u32, opts_json: &str) -> Vec<u8> {
    ocr_preproc::preprocess_ocr_rgba_impl(rgba, width, height, opts_json)
}

#[wasm_bindgen]
pub fn detect_ocr_layout_rgba(rgba: &[u8], width: u32, height: u32) -> String {
    match ocr_preproc::detect_ocr_layout_rgba_impl(rgba, width, height) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "width": width,
            "height": height,
            "deskew_angle_deg": 0.0,
            "is_two_column": false,
            "columns": [],
            "contrast_score": 0.0,
            "blur_estimate": 0.0,
            "needs_enhancement": false,
            "elapsed_us": 0
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn parse_exam_ast(input: &str) -> String {
    let res = ast_parser::parse_exam_ast_impl(input);
    to_json_string(&res)
}

#[wasm_bindgen]
pub fn shuffle_exam_deterministic(
    exam_json: &str,
    exam_id: &str,
    user_id: &str,
    opts_json: &str,
) -> String {
    match shuffle::shuffle_exam_deterministic_impl(exam_json, exam_id, user_id, opts_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "seed_hex": "",
            "exam_id": exam_id,
            "user_id": user_id,
            "question_order": [],
            "questions": [],
            "answer_key": []
        })
        .to_string(),
    }
}

#[wasm_bindgen]
pub fn generate_exam_variants(
    exam_json: &str,
    count: usize,
    start_code: u32,
    opts_json: &str,
) -> String {
    match shuffle::generate_exam_variants_impl(exam_json, count, start_code, opts_json) {
        Ok(res) => to_json_string(&res),
        Err(err) => json!({
            "error": err,
            "exam_id": "",
            "variant_count": 0,
            "codes": [],
            "variants": [],
            "master_answer_key_matrix": []
        })
        .to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wasm_entry_points_return_valid_json() {
        let parsed: serde_json::Value =
            serde_json::from_str(&parse_exam_text("Câu 1: 2+2=?\nA. 3\n*B. 4\nC. 5\nD. 6"))
                .unwrap();
        assert_eq!(parsed["detected_answer_key_count"], 1);
        assert_eq!(parsed["questions"][0]["correct_index"], 1);

        let scored: serde_json::Value = serde_json::from_str(&score_draft(
            r#"{"q1":1}"#,
            r#"[{"id":"q1","correct_index":1}]"#,
        ))
        .unwrap();
        assert_eq!(scored["score"], 10.0);

        let analytics: serde_json::Value = serde_json::from_str(&compute_exam_analytics(
            r#"[{"submission_id":"1","name":"Test","class_name":"10A","score":9.5,"time_spent_seconds":60,"tab_switch_count":0,"answers":{"q1":1}}]"#,
            r#"[{"id":"q1","content":"2+2=?","options":["3","4"],"correct_index":1}]"#,
        ))
        .unwrap();
        assert_eq!(analytics["total_submissions"], 1);
        assert_eq!(analytics["leaderboard"][0]["rank"], 1);

        let compressed: serde_json::Value =
            serde_json::from_str(&compress_text("Trang 1/2\n  Hello   world  ")).unwrap();
        assert_eq!(compressed["compressed"], "Hello world");

        let csv: serde_json::Value = serde_json::from_str(&extract_csv_users(
            "username,email,full_name,role,password\nu1,u1@x.com,User One,STUDENT,pw1",
        ))
        .unwrap();
        assert_eq!(csv["users"].as_array().unwrap().len(), 1);

        let guesses: serde_json::Value = serde_json::from_str(&detect_guesses(
            r#"{"q1":800}"#,
            r#"[{"id":"q1","difficulty":"hard","correct_index":1}]"#,
            r#"{"q1":1}"#,
        ))
        .unwrap();
        assert_eq!(guesses["total_flagged"], 1);

        // Malformed JSON must not panic
        let bad_score: serde_json::Value =
            serde_json::from_str(&score_draft("{bad", "[]")).unwrap();
        assert!(bad_score.get("error").is_some());

        // Module 2 entry points
        let search_res: serde_json::Value = serde_json::from_str(&fuzzy_search_library(
            r#"[{"id":"l1","title":"Định luật Ôm","subject":"Vật lí","grade":11}]"#,
            "dinh luat om",
            "",
            "11",
        ))
        .unwrap();
        assert_eq!(search_res["total"], 1);
        assert_eq!(search_res["results"][0]["id"], "l1");

        let cat_res: serde_json::Value = serde_json::from_str(&search_catalog_items(
            r#"[{"id":"c1","name":"Phượng Hoàng Tri Thức","category":"titles","rarity":"epic"}]"#,
            "phuong hoang",
            r#"{"category":"titles"}"#,
        ))
        .unwrap();
        assert_eq!(cat_res["total"], 1);
        assert_eq!(cat_res["ids"][0], "c1");

        let min_res: serde_json::Value = serde_json::from_str(&compress_json_payload(
            r#"{ "correct_index": 0, "selected_index": null }"#,
        ))
        .unwrap();
        assert_eq!(min_res["minified"], r#"{"correct_index":0,"selected_index":null}"#);

        let bad_min: serde_json::Value =
            serde_json::from_str(&compress_json_payload("{oops")).unwrap();
        assert!(bad_min.get("error").is_some());
        assert_eq!(bad_min["saved_percent"], 0.0);

        let timing_res: serde_json::Value =
            serde_json::from_str(&analyze_timing_local("[2000, 4000, 6000]", 5)).unwrap();
        assert_eq!(timing_res["answered_count"], 3);
        assert_eq!(timing_res["fast_count"], 1);

        // Module 3 entry points
        let kw_res: serde_json::Value =
            serde_json::from_str(&normalize_vn_keywords("Em muốn học về Định luật Ôm và mạch điện"))
                .unwrap();
        assert_eq!(kw_res["normalized_text"], "em muon hoc ve dinh luat om va mach dien");
        assert!(kw_res["keywords"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v == "dinh"));

        let match_res: serde_json::Value = serde_json::from_str(&score_library_match(
            "dinh luat om",
            r#"{"title":"Định luật Ôm","subject":"Vật lí","grade_level":"11"}"#,
        ))
        .unwrap();
        assert_eq!(match_res["tier"], "high");
        assert!(match_res["score"].as_f64().unwrap() >= 80.0);

        let bad_match: serde_json::Value =
            serde_json::from_str(&score_library_match("test", "{bad")).unwrap();
        assert!(bad_match.get("error").is_some());
        assert_eq!(bad_match["tier"], "low");

        // v3.0 entry points: section scoring, stateful search index, FSRS-5
        let val_res: serde_json::Value = serde_json::from_str(&validate_exam_scoring(
            r#"{"mode":"per_section_total","section_counts":{"PART_I":12,"PART_II":4,"PART_III":6},"section_totals_milli":{"PART_I":3000,"PART_II":4000,"PART_III":3000}}"#,
        ))
        .unwrap();
        assert_eq!(val_res["valid"], true);
        assert_eq!(val_res["total_max_milli"], 10000);

        let bad_val: serde_json::Value =
            serde_json::from_str(&validate_exam_scoring("{bad")).unwrap();
        assert!(bad_val.get("error").is_some());
        assert_eq!(bad_val["valid"], false);

        let sec_score: serde_json::Value = serde_json::from_str(&score_exam_sections(
            r#"{"questions":[{"id":"q1","section":"PART_I","question_type":"MCQ_SINGLE","points_milli":500,"correct_index":1}]}"#,
            r#"{"q1":1}"#,
        ))
        .unwrap();
        assert_eq!(sec_score["total_awarded_milli"], 500);
        assert_eq!(sec_score["score_10"], 10.0);

        let built: serde_json::Value = serde_json::from_str(&search_index_build(
            "smoke_ns",
            r#"[{"id":"d1","title":"Định luật bảo toàn năng lượng","subject":"Vật lí","grade":10}]"#,
        ))
        .unwrap();
        assert_eq!(built["count"], 1);
        let queried: serde_json::Value =
            serde_json::from_str(&search_index_query("smoke_ns", "bao toan nang luong", "{}", 5))
                .unwrap();
        assert_eq!(queried["total"], 1);
        assert_eq!(queried["results"][0]["id"], "d1");
        let cleared: serde_json::Value =
            serde_json::from_str(&search_index_clear("smoke_ns")).unwrap();
        assert_eq!(cleared["removed"], true);

        let fsrs_res: serde_json::Value =
            serde_json::from_str(&fsrs_schedule(r#"{"id":"c1"}"#, 3, 1_700_000_000_000.0, "{}"))
                .unwrap();
        assert_eq!(fsrs_res["state"], "review");
        assert_eq!(fsrs_res["previews"].as_array().unwrap().len(), 4);

        let prio_res: serde_json::Value = serde_json::from_str(&fsrs_batch_prioritize(
            r#"[{"id":"c1","state":"new"}]"#,
            1_700_000_000_000.0,
            10,
        ))
        .unwrap();
        assert_eq!(prio_res["due_count"], 1);

        // v3.0 19-kernel simulation entrypoints
        let sim_res: serde_json::Value = serde_json::from_str(&sim_compute(
            "phys_mechanics_rk4",
            r#"{"mode":"projectile","v0":20,"angle_deg":45,"g":10}"#,
        ))
        .unwrap();
        assert!(sim_res["range_m"].as_f64().unwrap() > 39.0);
        let f32_buf = sim_eval_f32("math_fn_2d_3d", r#"{"mode":"2d","expr":"sin(x)","samples":64}"#);
        assert_eq!(f32_buf.len(), 128);
        let bad_sim: serde_json::Value =
            serde_json::from_str(&sim_compute("nonexistent", "{}")).unwrap();
        assert!(bad_sim.get("error").is_some());

        // v5.0 entry points + deterministic grading < 5ms benchmark
        let ast_val: serde_json::Value = serde_json::from_str(&parse_exam_ast(
            "Môn: Toán học\nCâu 1: 2+2=?\nA. 3\n*B. 4\nC. 5\nD. 6",
        ))
        .unwrap();
        assert_eq!(ast_val["questions"][0]["correct_index"], 1);
        assert_eq!(ast_val["questions"][0]["confidence"], "green");

        let shuf: serde_json::Value = serde_json::from_str(&shuffle_exam_deterministic(
            r#"{"id":"ex1","questions":[{"id":"q1","options":["A","B","C","D"],"correct_index":1},{"id":"q2","options":["1","2","3","4"],"correct_index":0}]}"#,
            "ex1",
            "user1",
            "{}",
        ))
        .unwrap();
        assert_eq!(shuf["questions"].as_array().unwrap().len(), 2);

        let vars: serde_json::Value = serde_json::from_str(&generate_exam_variants(
            r#"{"id":"ex1","questions":[{"id":"q1","options":["A","B","C","D"],"correct_index":1},{"id":"q2","options":["1","2","3","4"],"correct_index":0}]}"#,
            4,
            101,
            "{}",
        ))
        .unwrap();
        assert_eq!(vars["variant_count"], 4);

        let bad_docx: serde_json::Value =
            serde_json::from_str(&extract_docx_local(b"not-a-zip")).unwrap();
        assert!(bad_docx.get("error").is_some());

        // 50-question GDPT 2018 deterministic grading benchmark (< 5ms in release)
        let mut qs = Vec::with_capacity(50);
        let mut ans = serde_json::Map::new();
        for i in 1..=36 {
            let id = format!("q{i}");
            qs.push(json!({"id": id, "section": "PART_I", "question_type": "MCQ_SINGLE", "points_milli": 250, "correct_index": i % 4}));
            ans.insert(format!("q{i}"), json!(i % 4));
        }
        for i in 37..=44 {
            let id = format!("q{i}");
            qs.push(json!({"id": id, "section": "PART_II", "question_type": "TRUE_FALSE_GROUP", "points_milli": 1000, "true_false_items": [
                {"id":"a","content":"a","is_true":true},{"id":"b","content":"b","is_true":false},
                {"id":"c","content":"c","is_true":true},{"id":"d","content":"d","is_true":false}
            ]}));
            ans.insert(format!("q{i}"), json!({"a":true,"b":false,"c":true,"d":false}));
        }
        for i in 45..=50 {
            let id = format!("q{i}");
            qs.push(json!({"id": id, "section": "PART_III", "question_type": "SHORT_ANSWER", "points_milli": 500, "accepted_answers": ["12.5"], "numeric_tolerance": 0.01}));
            ans.insert(format!("q{i}"), json!("12,5"));
        }
        let snap_s = serde_json::to_string(&json!({"questions": qs})).unwrap();
        let ans_s = serde_json::to_string(&serde_json::Value::Object(ans)).unwrap();
        let t_grade = std::time::Instant::now();
        let graded: serde_json::Value = serde_json::from_str(&score_exam_sections(&snap_s, &ans_s)).unwrap();
        let grade_us = t_grade.elapsed().as_micros();
        println!("[BENCH] 50-Q GDPT 2018 deterministic grading: {} us ({:.2} ms)", grade_us, grade_us as f64 / 1000.0);
        assert_eq!(graded["correct_count"], 50);
        #[cfg(not(debug_assertions))]
        assert!(grade_us < 5_000, "Expected 50-Q grading < 5ms, got {} us", grade_us);
    }
}
