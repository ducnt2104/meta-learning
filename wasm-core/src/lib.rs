pub mod analytics;
pub mod codec;
pub mod parser;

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
    }
}
