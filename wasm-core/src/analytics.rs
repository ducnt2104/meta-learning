use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cmp::Ordering;
use std::collections::HashMap;

#[derive(Debug, Clone, Deserialize)]
pub struct QuestionInput {
    #[serde(alias = "question_id", default)]
    pub id: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub correct_index: Option<i64>,
    #[serde(default)]
    pub difficulty: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct DraftDetail {
    pub question_id: String,
    pub selected_index: Option<usize>,
    pub correct_index: Option<usize>,
    pub is_correct: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScoreDraftResult {
    pub score: f64,
    pub correct_count: usize,
    pub total_questions: usize,
    pub details: Vec<DraftDetail>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SubmissionInput {
    #[serde(alias = "id", default)]
    pub submission_id: String,
    #[serde(alias = "student_name", alias = "full_name", default)]
    pub name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub score: Option<f64>,
    #[serde(alias = "time_spent", alias = "duration_seconds", default)]
    pub time_spent_seconds: u64,
    #[serde(default)]
    pub tab_switch_count: u32,
    #[serde(default)]
    pub answers: Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct HistogramBucket {
    pub range: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ItemAnalysisEntry {
    pub question_id: String,
    pub content: String,
    pub correct_count: usize,
    pub attempt_count: usize,
    pub correct_rate: f64,
    pub option_counts: Vec<usize>,
    pub most_common_wrong_index: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct LeaderboardEntry {
    pub submission_id: String,
    pub name: String,
    pub class_name: String,
    pub score: f64,
    pub time_spent_seconds: u64,
    pub tab_switch_count: u32,
    pub rank: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExamAnalyticsResult {
    pub total_submissions: usize,
    pub mean: f64,
    pub median: f64,
    pub min: f64,
    pub max: f64,
    pub histogram: Vec<HistogramBucket>,
    pub item_analysis: Vec<ItemAnalysisEntry>,
    pub leaderboard: Vec<LeaderboardEntry>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GuessFlag {
    pub question_id: String,
    pub difficulty: String,
    pub time_ms: u64,
    pub selected_index: usize,
    pub correct_index: usize,
    pub threshold_ms: u64,
    pub reason: String,
    pub severity: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct DetectGuessesResult {
    pub flagged: Vec<GuessFlag>,
    pub total_flagged: usize,
    pub total_correct: usize,
    pub total_checked: usize,
    pub guess_ratio: f64,
    pub risk_level: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TimingAnalysisResult {
    pub answered_count: usize,
    pub total_questions: usize,
    pub total_ms: u64,
    pub avg_ms: f64,
    pub median_ms: f64,
    pub min_ms: u64,
    pub max_ms: u64,
    pub fast_count: usize,
    pub pacing_status: String,
    pub summary: String,
}

fn round2(val: f64) -> f64 {
    if !val.is_finite() {
        return 0.0;
    }
    (val * 100.0).round() / 100.0
}

fn round4(val: f64) -> f64 {
    if !val.is_finite() {
        return 0.0;
    }
    (val * 10000.0).round() / 10000.0
}

fn non_neg_index(v: Option<i64>) -> Option<usize> {
    v.and_then(|n| if n >= 0 { Some(n as usize) } else { None })
}

fn value_to_opt_usize(v: &Value) -> Option<usize> {
    match v {
        Value::Number(n) => n.as_i64().and_then(|i| if i >= 0 { Some(i as usize) } else { None }),
        Value::String(s) => s.trim().parse::<i64>().ok().and_then(|i| if i >= 0 { Some(i as usize) } else { None }),
        _ => None,
    }
}

fn value_to_opt_u64(v: &Value) -> Option<u64> {
    match v {
        Value::Number(n) => n.as_f64().and_then(|f| {
            if f.is_finite() && f >= 0.0 {
                Some(f.round() as u64)
            } else {
                None
            }
        }),
        Value::String(s) => s.trim().parse::<f64>().ok().and_then(|f| {
            if f.is_finite() && f >= 0.0 {
                Some(f.round() as u64)
            } else {
                None
            }
        }),
        _ => None,
    }
}

/// Accepts either `{ "q1": 1, "q2": null }` OR `[{ "question_id": "q1", "selected_index": 1 }]`.
fn parse_answers_value(val: &Value) -> HashMap<String, Option<usize>> {
    let mut map = HashMap::new();
    match val {
        Value::Object(obj) => {
            for (k, v) in obj {
                map.insert(k.clone(), value_to_opt_usize(v));
            }
        }
        Value::Array(arr) => {
            for item in arr {
                if let Some(obj) = item.as_object() {
                    let qid = obj
                        .get("question_id")
                        .or_else(|| obj.get("id"))
                        .and_then(Value::as_str);
                    if let Some(id) = qid {
                        let sel = obj
                            .get("selected_index")
                            .or_else(|| obj.get("answer_index"))
                            .or_else(|| obj.get("answer"))
                            .and_then(value_to_opt_usize);
                        map.insert(id.to_string(), sel);
                    }
                }
            }
        }
        _ => {}
    }
    map
}

/// Accepts either `{ "q1": 1200 }` OR `[{ "question_id": "q1", "time_ms": 1200 }]`.
fn parse_timings_value(val: &Value) -> HashMap<String, u64> {
    let mut map = HashMap::new();
    match val {
        Value::Object(obj) => {
            for (k, v) in obj {
                if let Some(ms) = value_to_opt_u64(v) {
                    map.insert(k.clone(), ms);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr {
                if let Some(obj) = item.as_object() {
                    let qid = obj
                        .get("question_id")
                        .or_else(|| obj.get("id"))
                        .and_then(Value::as_str);
                    if let Some(id) = qid {
                        let ms = obj
                            .get("time_ms")
                            .or_else(|| obj.get("elapsed_ms"))
                            .or_else(|| obj.get("duration_ms"))
                            .or_else(|| obj.get("ms"))
                            .and_then(value_to_opt_u64);
                        if let Some(t) = ms {
                            map.insert(id.to_string(), t);
                        }
                    }
                }
            }
        }
        _ => {}
    }
    map
}

pub fn score_draft_impl(answers_json: &str, questions_json: &str) -> Result<ScoreDraftResult, String> {
    let answers_val: Value =
        serde_json::from_str(answers_json).map_err(|e| format!("answers_json không hợp lệ: {}", e))?;
    let questions: Vec<QuestionInput> =
        serde_json::from_str(questions_json).map_err(|e| format!("questions_json không hợp lệ: {}", e))?;

    let answers = parse_answers_value(&answers_val);
    let total_questions = questions.len();
    let mut correct_count = 0usize;
    let mut details = Vec::with_capacity(total_questions);

    for (idx, q) in questions.iter().enumerate() {
        let qid = if q.id.is_empty() {
            format!("q{}", idx + 1)
        } else {
            q.id.clone()
        };
        let selected_index = answers.get(&qid).copied().flatten();
        let correct_index = non_neg_index(q.correct_index);
        let is_correct = match (selected_index, correct_index) {
            (Some(s), Some(c)) => s == c,
            _ => false,
        };
        if is_correct {
            correct_count += 1;
        }
        details.push(DraftDetail {
            question_id: qid,
            selected_index,
            correct_index,
            is_correct,
        });
    }

    let score = if total_questions > 0 {
        round2((correct_count as f64 / total_questions as f64) * 10.0)
    } else {
        0.0
    };

    Ok(ScoreDraftResult {
        score,
        correct_count,
        total_questions,
        details,
    })
}

pub fn compute_exam_analytics_impl(
    submissions_json: &str,
    questions_json: &str,
) -> Result<ExamAnalyticsResult, String> {
    let submissions: Vec<SubmissionInput> = serde_json::from_str(submissions_json)
        .map_err(|e| format!("submissions_json không hợp lệ: {}", e))?;
    let questions: Vec<QuestionInput> = serde_json::from_str(questions_json)
        .map_err(|e| format!("questions_json không hợp lệ: {}", e))?;

    let total_submissions = submissions.len();

    // Parse answers once per submission and compute score if absent
    let mut parsed_answers: Vec<HashMap<String, Option<usize>>> = Vec::with_capacity(total_submissions);
    let mut scores: Vec<f64> = Vec::with_capacity(total_submissions);
    let mut leaderboard: Vec<LeaderboardEntry> = Vec::with_capacity(total_submissions);

    for (s_idx, sub) in submissions.iter().enumerate() {
        let ans_map = parse_answers_value(&sub.answers);
        let computed_score = match sub.score {
            Some(sc) if sc.is_finite() => round2(sc.clamp(0.0, 10.0)),
            _ => {
                if questions.is_empty() {
                    0.0
                } else {
                    let ok = questions
                        .iter()
                        .enumerate()
                        .filter(|(qi, q)| {
                            let qid = if q.id.is_empty() {
                                format!("q{}", qi + 1)
                            } else {
                                q.id.clone()
                            };
                            match (ans_map.get(&qid).copied().flatten(), non_neg_index(q.correct_index)) {
                                (Some(s), Some(c)) => s == c,
                                _ => false,
                            }
                        })
                        .count();
                    round2((ok as f64 / questions.len() as f64) * 10.0)
                }
            }
        };

        let sub_id = if sub.submission_id.is_empty() {
            format!("s{}", s_idx + 1)
        } else {
            sub.submission_id.clone()
        };

        scores.push(computed_score);
        leaderboard.push(LeaderboardEntry {
            submission_id: sub_id,
            name: sub.name.clone(),
            class_name: sub.class_name.clone(),
            score: computed_score,
            time_spent_seconds: sub.time_spent_seconds,
            tab_switch_count: sub.tab_switch_count,
            rank: 0,
        });
        parsed_answers.push(ans_map);
    }

    // Descriptive stats
    let (mean, median, min, max) = if scores.is_empty() {
        (0.0, 0.0, 0.0, 0.0)
    } else {
        let mut sorted = scores.clone();
        sorted.sort_by(|a, b| a.total_cmp(b));
        let sum: f64 = sorted.iter().sum();
        let mean_v = round2(sum / sorted.len() as f64);
        let mid = sorted.len() / 2;
        let median_v = if sorted.len() % 2 == 1 {
            round2(sorted[mid])
        } else {
            round2((sorted[mid - 1] + sorted[mid]) / 2.0)
        };
        (mean_v, median_v, round2(sorted[0]), round2(sorted[sorted.len() - 1]))
    };

    // Histogram buckets: 0-2, 2-4, 4-6, 6-8, 8-10 (inclusive upper bound 10 in 8-10)
    let mut buckets = [0usize; 5];
    for &sc in &scores {
        let b = if sc < 2.0 {
            0
        } else if sc < 4.0 {
            1
        } else if sc < 6.0 {
            2
        } else if sc < 8.0 {
            3
        } else {
            4
        };
        buckets[b] += 1;
    }
    let histogram = vec![
        HistogramBucket { range: "0-2".to_string(), count: buckets[0] },
        HistogramBucket { range: "2-4".to_string(), count: buckets[1] },
        HistogramBucket { range: "4-6".to_string(), count: buckets[2] },
        HistogramBucket { range: "6-8".to_string(), count: buckets[3] },
        HistogramBucket { range: "8-10".to_string(), count: buckets[4] },
    ];

    // Item analysis
    let mut item_analysis: Vec<ItemAnalysisEntry> = Vec::with_capacity(questions.len());
    for (qi, q) in questions.iter().enumerate() {
        let qid = if q.id.is_empty() {
            format!("q{}", qi + 1)
        } else {
            q.id.clone()
        };
        let correct_idx = non_neg_index(q.correct_index);

        let mut base_len = if q.options.is_empty() { 4 } else { q.options.len() };
        for ans_map in &parsed_answers {
            if let Some(Some(sel)) = ans_map.get(&qid) {
                if sel + 1 > base_len {
                    base_len = sel + 1;
                }
            }
        }
        let mut option_counts = vec![0usize; base_len];
        let mut correct_count = 0usize;
        let mut attempt_count = 0usize;

        for ans_map in &parsed_answers {
            if let Some(Some(sel)) = ans_map.get(&qid) {
                attempt_count += 1;
                option_counts[*sel] += 1;
                if let Some(ci) = correct_idx {
                    if *sel == ci {
                        correct_count += 1;
                    }
                }
            }
        }

        let correct_rate = if attempt_count > 0 {
            round4(correct_count as f64 / attempt_count as f64)
        } else {
            0.0
        };

        let most_common_wrong_index = option_counts
            .iter()
            .enumerate()
            .filter(|(idx, &cnt)| cnt > 0 && Some(*idx) != correct_idx)
            .max_by(|(idx_a, cnt_a), (idx_b, cnt_b)| {
                cnt_a.cmp(cnt_b).then_with(|| idx_b.cmp(idx_a))
            })
            .map(|(idx, _)| idx);

        item_analysis.push(ItemAnalysisEntry {
            question_id: qid,
            content: q.content.clone(),
            correct_count,
            attempt_count,
            correct_rate,
            option_counts,
            most_common_wrong_index,
        });
    }

    // Sort leaderboard: score DESC, time_spent_seconds ASC, submission_id ASC
    leaderboard.sort_by(|a, b| match b.score.total_cmp(&a.score) {
        Ordering::Equal => match a.time_spent_seconds.cmp(&b.time_spent_seconds) {
            Ordering::Equal => a.submission_id.cmp(&b.submission_id),
            ord => ord,
        },
        ord => ord,
    });

    for i in 0..leaderboard.len() {
        if i > 0
            && (leaderboard[i].score - leaderboard[i - 1].score).abs() < 1e-9
            && leaderboard[i].time_spent_seconds == leaderboard[i - 1].time_spent_seconds
        {
            leaderboard[i].rank = leaderboard[i - 1].rank;
        } else {
            leaderboard[i].rank = i + 1;
        }
    }

    Ok(ExamAnalyticsResult {
        total_submissions,
        mean,
        median,
        min,
        max,
        histogram,
        item_analysis,
        leaderboard,
    })
}

fn normalize_difficulty(raw: &str) -> &'static str {
    let lower = raw.trim().to_lowercase();
    match lower.as_str() {
        "hard" | "khó" | "kho" | "vd" | "vdc" | "vận dụng" | "vận dụng cao" => "hard",
        "medium" | "trung bình" | "trung binh" | "tb" | "th" | "thông hiểu" => "medium",
        _ => "easy",
    }
}

pub fn detect_guesses_impl(
    timings_json: &str,
    questions_json: &str,
    answers_json: &str,
) -> Result<DetectGuessesResult, String> {
    let timings_val: Value =
        serde_json::from_str(timings_json).map_err(|e| format!("timings_json không hợp lệ: {}", e))?;
    let questions: Vec<QuestionInput> =
        serde_json::from_str(questions_json).map_err(|e| format!("questions_json không hợp lệ: {}", e))?;
    let answers_val: Value =
        serde_json::from_str(answers_json).map_err(|e| format!("answers_json không hợp lệ: {}", e))?;

    let timings = parse_timings_value(&timings_val);
    let answers = parse_answers_value(&answers_val);

    let mut flagged: Vec<GuessFlag> = Vec::new();
    let mut total_correct = 0usize;
    let mut total_checked = 0usize;

    for (idx, q) in questions.iter().enumerate() {
        let qid = if q.id.is_empty() {
            format!("q{}", idx + 1)
        } else {
            q.id.clone()
        };
        let Some(selected) = answers.get(&qid).copied().flatten() else {
            continue;
        };
        let Some(correct) = non_neg_index(q.correct_index) else {
            continue;
        };
        total_checked += 1;
        if selected != correct {
            continue;
        }
        total_correct += 1;

        let Some(&time_ms) = timings.get(&qid) else {
            continue;
        };

        let diff = normalize_difficulty(&q.difficulty);
        let (is_guess, threshold_ms, reason, severity) = if time_ms < 1500 {
            (true, 1500u64, "too_fast_any", "high")
        } else if (diff == "medium" || diff == "hard") && time_ms < 3000 {
            (true, 3000u64, "too_fast_complex", "medium")
        } else {
            (false, 0u64, "", "low")
        };

        if is_guess {
            let secs = (time_ms as f64) / 1000.0;
            let thresh_secs = (threshold_ms as f64) / 1000.0;
            let diff_vi = match diff {
                "hard" => "khó",
                "medium" => "trung bình",
                _ => "dễ",
            };
            flagged.push(GuessFlag {
                question_id: qid,
                difficulty: diff.to_string(),
                time_ms,
                selected_index: selected,
                correct_index: correct,
                threshold_ms,
                reason: reason.to_string(),
                severity: severity.to_string(),
                message: format!(
                    "Trả lời đúng câu {} trong {:.1}s (< {:.1}s) — nghi ngờ đoán mò.",
                    diff_vi, secs, thresh_secs
                ),
            });
        }
    }

    let total_flagged = flagged.len();
    let guess_ratio = if total_correct > 0 {
        round2(total_flagged as f64 / total_correct as f64)
    } else {
        0.0
    };
    let risk_level = if total_flagged >= 3 || guess_ratio >= 0.4 {
        "high"
    } else if total_flagged >= 1 {
        "medium"
    } else {
        "low"
    }
    .to_string();

    Ok(DetectGuessesResult {
        flagged,
        total_flagged,
        total_correct,
        total_checked,
        guess_ratio,
        risk_level,
    })
}

/// Parses timing list from `{ qid: ms }`, `[{ question_id, time_ms }]`, OR `number[]`.
fn parse_timing_values_vec(val: &Value) -> Vec<u64> {
    match val {
        Value::Object(obj) => obj.values().filter_map(value_to_opt_u64).collect(),
        Value::Array(arr) => {
            let mut out = Vec::with_capacity(arr.len());
            for item in arr {
                if let Some(ms) = value_to_opt_u64(item) {
                    out.push(ms);
                } else if let Some(obj) = item.as_object() {
                    let ms = obj
                        .get("time_ms")
                        .or_else(|| obj.get("elapsed_ms"))
                        .or_else(|| obj.get("duration_ms"))
                        .or_else(|| obj.get("ms"))
                        .and_then(value_to_opt_u64);
                    if let Some(t) = ms {
                        out.push(t);
                    }
                }
            }
            out
        }
        _ => Vec::new(),
    }
}

pub fn analyze_timing_local_impl(
    timings_json: &str,
    total_questions: usize,
) -> Result<TimingAnalysisResult, String> {
    let val: Value =
        serde_json::from_str(timings_json).map_err(|e| format!("timings_json không hợp lệ: {}", e))?;
    let mut times = parse_timing_values_vec(&val);
    let answered_count = times.len();

    if answered_count == 0 {
        return Ok(TimingAnalysisResult {
            answered_count: 0,
            total_questions,
            total_ms: 0,
            avg_ms: 0.0,
            median_ms: 0.0,
            min_ms: 0,
            max_ms: 0,
            fast_count: 0,
            pacing_status: "idle".to_string(),
            summary: "Chưa ghi nhận thời gian trả lời câu hỏi nào.".to_string(),
        });
    }

    times.sort_unstable();
    let total_ms: u64 = times.iter().copied().fold(0u64, u64::saturating_add);
    let avg_ms = round2(total_ms as f64 / answered_count as f64);
    let mid = answered_count / 2;
    let median_ms = if answered_count % 2 == 1 {
        times[mid] as f64
    } else {
        round2((times[mid - 1] as f64 + times[mid] as f64) / 2.0)
    };
    let min_ms = times[0];
    let max_ms = times[answered_count - 1];
    let fast_count = times.iter().filter(|&&ms| ms < 3000).count();

    let fast_ratio = fast_count as f64 / answered_count as f64;
    let (pacing_status, summary) = if fast_ratio >= 0.4 || avg_ms < 3500.0 {
        (
            "rushed",
            format!(
                "Tốc độ làm bài quá nhanh ({} câu < 3s, TB {:.1}s/câu) — dễ bị đoán mò hoặc đọc lướt.",
                fast_count,
                avg_ms / 1000.0
            ),
        )
    } else if avg_ms > 90_000.0 {
        (
            "slow",
            format!(
                "Nhịp làm bài hơi chậm (TB {:.1}s/câu) — nên ưu tiên bỏ qua câu khó để quay lại sau.",
                avg_ms / 1000.0
            ),
        )
    } else {
        (
            "good",
            format!(
                "Nhịp độ ổn định (TB {:.1}s/câu, trung vị {:.1}s/câu, {}/{} câu đã đo thời gian).",
                avg_ms / 1000.0,
                median_ms / 1000.0,
                answered_count,
                total_questions.max(answered_count)
            ),
        )
    };

    Ok(TimingAnalysisResult {
        answered_count,
        total_questions,
        total_ms,
        avg_ms,
        median_ms,
        min_ms,
        max_ms,
        fast_count,
        pacing_status: pacing_status.to_string(),
        summary,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scores_draft_map_and_array_formats() {
        let qs = r#"[
            {"id":"q1","correct_index":1,"options":["a","b","c","d"]},
            {"id":"q2","correct_index":0,"options":["a","b","c","d"]},
            {"id":"q3","correct_index":3,"options":["a","b","c","d"]},
            {"id":"q4","correct_index":2,"options":["a","b","c","d"]}
        ]"#;
        let map_ans = r#"{"q1":1,"q2":2,"q3":3,"q4":null}"#;
        let res = score_draft_impl(map_ans, qs).unwrap();
        assert_eq!(res.score, 5.0);
        assert_eq!(res.correct_count, 2);
        assert_eq!(res.total_questions, 4);
        assert!(res.details[0].is_correct);
        assert!(!res.details[1].is_correct);
        assert!(res.details[2].is_correct);
        assert!(!res.details[3].is_correct);

        let arr_ans = r#"[
            {"question_id":"q1","selected_index":1},
            {"question_id":"q2","selected_index":0},
            {"question_id":"q3","selected_index":3}
        ]"#;
        let res2 = score_draft_impl(arr_ans, qs).unwrap();
        assert_eq!(res2.score, 7.5);
        assert_eq!(res2.correct_count, 3);
    }

    #[test]
    fn computes_analytics_stats_histogram_item_analysis_and_leaderboard() {
        let qs = r#"[
            {"id":"q1","content":"Q1","options":["A","B","C","D"],"correct_index":1},
            {"id":"q2","content":"Q2","options":["A","B","C","D"],"correct_index":2}
        ]"#;
        let subs = r#"[
            {"submission_id":"s1","name":"An","class_name":"10A1","score":1.5,"time_spent_seconds":200,"tab_switch_count":2,"answers":{"q1":0,"q2":0}},
            {"submission_id":"s2","name":"Bình","class_name":"10A1","score":8.0,"time_spent_seconds":180,"tab_switch_count":0,"answers":{"q1":1,"q2":0}},
            {"submission_id":"s3","name":"Chi","class_name":"10A2","score":10.0,"time_spent_seconds":150,"tab_switch_count":0,"answers":{"q1":1,"q2":2}},
            {"submission_id":"s4","name":"Dũng","class_name":"10A2","score":8.0,"time_spent_seconds":120,"tab_switch_count":1,"answers":{"q1":1,"q2":1}}
        ]"#;

        let res = compute_exam_analytics_impl(subs, qs).unwrap();
        assert_eq!(res.total_submissions, 4);
        assert_eq!(res.min, 1.5);
        assert_eq!(res.max, 10.0);
        assert_eq!(res.mean, 6.88);
        assert_eq!(res.median, 8.0);

        // histogram: 1 in 0-2, 0 in 2-4, 0 in 4-6, 0 in 6-8, 3 in 8-10
        assert_eq!(res.histogram[0].count, 1);
        assert_eq!(res.histogram[4].count, 3);

        // leaderboard sort: Chi (10), Dũng (8, 120s), Bình (8, 180s), An (1.5)
        assert_eq!(res.leaderboard[0].name, "Chi");
        assert_eq!(res.leaderboard[0].rank, 1);
        assert_eq!(res.leaderboard[1].name, "Dũng");
        assert_eq!(res.leaderboard[1].rank, 2);
        assert_eq!(res.leaderboard[2].name, "Bình");
        assert_eq!(res.leaderboard[2].rank, 3);
        assert_eq!(res.leaderboard[3].name, "An");
        assert_eq!(res.leaderboard[3].rank, 4);

        // item analysis q1: 3 correct / 4 attempts, wrong option 0 has 1 vote
        assert_eq!(res.item_analysis[0].correct_count, 3);
        assert_eq!(res.item_analysis[0].attempt_count, 4);
        assert_eq!(res.item_analysis[0].correct_rate, 0.75);
        assert_eq!(res.item_analysis[0].most_common_wrong_index, Some(0));

        // item analysis q2: 1 correct / 4 attempts, wrong option 0 has 2 votes
        assert_eq!(res.item_analysis[1].correct_count, 1);
        assert_eq!(res.item_analysis[1].most_common_wrong_index, Some(0));
    }

    #[test]
    fn detects_guesses_according_to_thresholds() {
        let qs = r#"[
            {"id":"q1","difficulty":"easy","correct_index":0},
            {"id":"q2","difficulty":"easy","correct_index":1},
            {"id":"q3","difficulty":"medium","correct_index":2},
            {"id":"q4","difficulty":"hard","correct_index":3},
            {"id":"q5","difficulty":"hard","correct_index":0}
        ]"#;
        let ans = r#"{"q1":0,"q2":1,"q3":2,"q4":3,"q5":1}"#;
        let timings = r#"{"q1":1200,"q2":1800,"q3":2500,"q4":4500,"q5":500}"#;

        let res = detect_guesses_impl(timings, qs, ans).unwrap();
        // q1 (easy, 1200ms < 1500ms, correct) -> FLAGGED (high)
        // q2 (easy, 1800ms >= 1500ms, correct) -> NOT flagged
        // q3 (medium, 2500ms < 3000ms, correct) -> FLAGGED (medium)
        // q4 (hard, 4500ms >= 3000ms, correct) -> NOT flagged
        // q5 (hard, 500ms, WRONG) -> NOT flagged
        assert_eq!(res.total_checked, 5);
        assert_eq!(res.total_correct, 4);
        assert_eq!(res.total_flagged, 2);
        assert_eq!(res.guess_ratio, 0.5);
        assert_eq!(res.risk_level, "high");
        assert_eq!(res.flagged[0].question_id, "q1");
        assert_eq!(res.flagged[0].severity, "high");
        assert_eq!(res.flagged[1].question_id, "q3");
        assert_eq!(res.flagged[1].severity, "medium");
    }

    #[test]
    fn handles_empty_analytics_without_panicking() {
        let res = compute_exam_analytics_impl("[]", "[]").unwrap();
        assert_eq!(res.total_submissions, 0);
        assert_eq!(res.mean, 0.0);
        assert_eq!(res.histogram.len(), 5);
        assert!(res.leaderboard.is_empty());
    }

    #[test]
    fn analyzes_timing_all_formats_and_statuses() {
        let good = analyze_timing_local_impl(r#"{"q1":4000,"q2":8000,"q3":6000,"q4":10000}"#, 10).unwrap();
        assert_eq!(good.answered_count, 4);
        assert_eq!(good.total_questions, 10);
        assert_eq!(good.total_ms, 28000);
        assert_eq!(good.avg_ms, 7000.0);
        assert_eq!(good.median_ms, 7000.0);
        assert_eq!(good.min_ms, 4000);
        assert_eq!(good.max_ms, 10000);
        assert_eq!(good.fast_count, 0);
        assert_eq!(good.pacing_status, "good");

        let rushed = analyze_timing_local_impl(
            r#"[{"question_id":"q1","time_ms":1200},{"question_id":"q2","time_ms":2100},{"question_id":"q3","time_ms":5000}]"#,
            5,
        )
        .unwrap();
        assert_eq!(rushed.fast_count, 2);
        assert_eq!(rushed.pacing_status, "rushed");

        let slow = analyze_timing_local_impl("[95000, 110000, 100000]", 3).unwrap();
        assert_eq!(slow.median_ms, 100000.0);
        assert_eq!(slow.pacing_status, "slow");

        let idle = analyze_timing_local_impl("[]", 8).unwrap();
        assert_eq!(idle.answered_count, 0);
        assert_eq!(idle.pacing_status, "idle");
    }
}
