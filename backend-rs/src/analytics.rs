use crate::models::{
    AnswerEntry, CognitiveLevel, DiagnosticQuestion, DiagnosticReport, LayerItem, Question,
    QuestionTiming, QuestionType, Submission, SubmissionDetail,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize)]
pub struct HistogramBucket {
    pub range: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ItemAnalysis {
    pub question_id: String,
    pub content: String,
    pub correct_index: usize,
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
    pub correct_count: usize,
    pub total_questions: usize,
    pub time_spent_seconds: u64,
    pub tab_switch_count: u32,
    pub is_late: bool,
    pub submitted_at: String,
    pub rank: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct MostMissedQuestion {
    pub question_index: usize,
    pub question_id: String,
    pub question_text: String,
    pub wrong_count: usize,
    pub total_attempts: usize,
    pub wrong_rate_pct: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExamAnalytics {
    pub total_submissions: usize,
    pub mean: f64,
    pub median: f64,
    pub min: f64,
    pub max: f64,
    pub histogram: Vec<HistogramBucket>,
    pub item_analysis: Vec<ItemAnalysis>,
    pub most_missed_questions: Vec<MostMissedQuestion>,
    pub leaderboard: Vec<LeaderboardEntry>,
}

/// Computes the top `top_n` most-missed questions across all submissions (works for all 4 question types:
/// MCQ, True/False, Short Answer, Essay) ranked by `wrong_rate_pct` DESC, then `wrong_count` DESC.
pub fn compute_most_missed_questions_top_n(
    questions: &[Question],
    submissions: &[Submission],
    top_n: usize,
) -> Vec<MostMissedQuestion> {
    if questions.is_empty() || submissions.is_empty() || top_n == 0 {
        return Vec::new();
    }
    let mut ranked: Vec<MostMissedQuestion> = questions
        .iter()
        .enumerate()
        .filter_map(|(idx, q)| {
            let mut total_attempts = 0usize;
            let mut wrong_count = 0usize;
            for sub in submissions {
                if let Some(res) = sub.question_results.iter().find(|r| r.question_id == q.id) {
                    total_attempts += 1;
                    if !res.is_correct {
                        wrong_count += 1;
                    }
                } else if let Some(ans) = sub.answers.iter().find(|a| a.question_id == q.id) {
                    total_attempts += 1;
                    if ans.selected_index != Some(q.correct_index) {
                        wrong_count += 1;
                    }
                }
            }
            if total_attempts == 0 || wrong_count == 0 {
                return None;
            }
            let wrong_rate_pct = round2((wrong_count as f64 / total_attempts as f64) * 100.0);
            Some(MostMissedQuestion {
                question_index: idx,
                question_id: q.id.clone(),
                question_text: q.content.trim().chars().take(240).collect(),
                wrong_count,
                total_attempts,
                wrong_rate_pct,
            })
        })
        .collect();

    ranked.sort_by(|a, b| {
        b.wrong_rate_pct
            .total_cmp(&a.wrong_rate_pct)
            .then_with(|| b.wrong_count.cmp(&a.wrong_count))
            .then_with(|| a.question_index.cmp(&b.question_index))
    });
    ranked.truncate(top_n);
    ranked
}

/// Computes the top 10 most-missed questions across all submissions (works for all 4 question types:
/// MCQ, True/False, Short Answer, Essay) ranked by `wrong_rate_pct` DESC, then `wrong_count` DESC.
pub fn compute_most_missed_questions(
    questions: &[Question],
    submissions: &[Submission],
) -> Vec<MostMissedQuestion> {
    compute_most_missed_questions_top_n(questions, submissions, 10)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DiagnosticBreakdownItem {
    pub key: String,
    pub label: String,
    pub correct: usize,
    pub total: usize,
    pub accuracy_pct: f64,
    pub avg_time_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DiagnosticGapReport {
    pub topic_breakdown: Vec<DiagnosticBreakdownItem>,
    pub question_type_breakdown: Vec<DiagnosticBreakdownItem>,
    pub bloom_breakdown: Vec<DiagnosticBreakdownItem>,
    pub avg_time_ms: u64,
    pub total_time_ms: u64,
    pub weak_topics: Vec<String>,
    pub wrong_question_ids: Vec<String>,
    pub wrong_question_indices: Vec<usize>,
}

fn question_type_label(qt: QuestionType) -> (&'static str, &'static str) {
    match qt {
        QuestionType::McqSingle => ("MCQ_SINGLE", "Trắc nghiệm (Phần I)"),
        QuestionType::TrueFalseGroup => ("TRUE_FALSE_GROUP", "Đúng / Sai (Phần II)"),
        QuestionType::ShortAnswer => ("SHORT_ANSWER", "Trả lời ngắn (Phần III)"),
        QuestionType::Essay => ("ESSAY", "Tự luận (Phần IV)"),
    }
}

fn cognitive_level_label(lvl: CognitiveLevel) -> (&'static str, &'static str) {
    match lvl {
        CognitiveLevel::Remember => ("REMEMBER", "Nhận biết (NB)"),
        CognitiveLevel::Understand => ("UNDERSTAND", "Thông hiểu (TH)"),
        CognitiveLevel::Apply => ("APPLY", "Vận dụng (VD)"),
        CognitiveLevel::HighApply => ("HIGH_APPLY", "Vận dụng cao (VDC)"),
    }
}

/// Computes post-exam Diagnostic Gap Analysis across Topic, GDPT 2018 Question Type,
/// Bloom Cognitive Level, and per-question timing with zero NaN/div-by-zero edge cases.
pub fn compute_diagnostic_gap_report(
    details: &[SubmissionDetail],
    timings: &[QuestionTiming],
    total_duration_ms: u64,
) -> DiagnosticGapReport {
    if details.is_empty() {
        return DiagnosticGapReport {
            topic_breakdown: Vec::new(),
            question_type_breakdown: Vec::new(),
            bloom_breakdown: Vec::new(),
            avg_time_ms: 0,
            total_time_ms: total_duration_ms,
            weak_topics: Vec::new(),
            wrong_question_ids: Vec::new(),
            wrong_question_indices: Vec::new(),
        };
    }

    let mut time_map: HashMap<&str, u64> = HashMap::new();
    let mut sum_timings_ms: u64 = 0;
    for t in timings {
        *time_map.entry(t.question_id.as_str()).or_insert(0) += t.time_ms;
        sum_timings_ms = sum_timings_ms.saturating_add(t.time_ms);
    }

    let total_time_ms = if sum_timings_ms > 0 {
        sum_timings_ms
    } else {
        total_duration_ms
    };
    let avg_time_ms = total_time_ms / (details.len() as u64);
    let has_per_q_timings = sum_timings_ms > 0;

    // Accumulators: (correct, total, time_ms)
    let mut topic_acc: HashMap<String, (usize, usize, u64)> = HashMap::new();
    let mut qtype_acc: HashMap<QuestionType, (usize, usize, u64)> = HashMap::new();
    let mut bloom_acc: HashMap<CognitiveLevel, (usize, usize, u64)> = HashMap::new();

    let mut wrong_question_ids = Vec::new();
    let mut wrong_question_indices = Vec::new();

    for (idx, d) in details.iter().enumerate() {
        let q_time = if has_per_q_timings {
            time_map.get(d.question_id.as_str()).copied().unwrap_or(0)
        } else {
            avg_time_ms
        };
        let ok = usize::from(d.is_correct);

        if !d.is_correct {
            wrong_question_ids.push(d.question_id.clone());
            wrong_question_indices.push(idx);
        }

        let topic_key = {
            let trimmed = d.topic_tag.trim();
            if trimmed.is_empty() {
                "Chưa phân chủ đề".to_string()
            } else {
                trimmed.to_string()
            }
        };
        let t_entry = topic_acc.entry(topic_key).or_insert((0, 0, 0));
        t_entry.0 += ok;
        t_entry.1 += 1;
        t_entry.2 = t_entry.2.saturating_add(q_time);

        let qt_entry = qtype_acc.entry(d.question_type).or_insert((0, 0, 0));
        qt_entry.0 += ok;
        qt_entry.1 += 1;
        qt_entry.2 = qt_entry.2.saturating_add(q_time);

        let b_entry = bloom_acc.entry(d.cognitive_level).or_insert((0, 0, 0));
        b_entry.0 += ok;
        b_entry.1 += 1;
        b_entry.2 = b_entry.2.saturating_add(q_time);
    }

    let make_item = |key: String, label: String, (correct, total, t_ms): (usize, usize, u64)| {
        let accuracy_pct = if total == 0 {
            0.0
        } else {
            round2((correct as f64 / total as f64) * 100.0)
        };
        let item_avg_time = if total == 0 { 0 } else { t_ms / (total as u64) };
        DiagnosticBreakdownItem {
            key,
            label,
            correct,
            total,
            accuracy_pct,
            avg_time_ms: item_avg_time,
        }
    };

    let mut topic_breakdown: Vec<DiagnosticBreakdownItem> = topic_acc
        .into_iter()
        .map(|(topic, stats)| make_item(topic.clone(), topic, stats))
        .collect();
    topic_breakdown.sort_by(|a, b| {
        a.accuracy_pct
            .total_cmp(&b.accuracy_pct)
            .then_with(|| b.total.cmp(&a.total))
            .then_with(|| a.label.cmp(&b.label))
    });

    let weak_topics: Vec<String> = topic_breakdown
        .iter()
        .filter(|t| t.accuracy_pct < 60.0)
        .map(|t| t.label.clone())
        .collect();

    let mut question_type_breakdown = Vec::new();
    for qt in [
        QuestionType::McqSingle,
        QuestionType::TrueFalseGroup,
        QuestionType::ShortAnswer,
        QuestionType::Essay,
    ] {
        if let Some(stats) = qtype_acc.remove(&qt) {
            let (k, l) = question_type_label(qt);
            question_type_breakdown.push(make_item(k.to_string(), l.to_string(), stats));
        }
    }

    let mut bloom_breakdown = Vec::new();
    for lvl in [
        CognitiveLevel::Remember,
        CognitiveLevel::Understand,
        CognitiveLevel::Apply,
        CognitiveLevel::HighApply,
    ] {
        if let Some(stats) = bloom_acc.remove(&lvl) {
            let (k, l) = cognitive_level_label(lvl);
            bloom_breakdown.push(make_item(k.to_string(), l.to_string(), stats));
        }
    }

    DiagnosticGapReport {
        topic_breakdown,
        question_type_breakdown,
        bloom_breakdown,
        avg_time_ms,
        total_time_ms,
        weak_topics,
        wrong_question_ids,
        wrong_question_indices,
    }
}

pub fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

#[allow(dead_code)]
pub fn grade_answers(
    questions: &[Question],
    answers: &[AnswerEntry],
) -> (f64, usize, Vec<SubmissionDetail>) {
    let ans_map: HashMap<&str, Option<usize>> = answers
        .iter()
        .map(|a| (a.question_id.as_str(), a.selected_index))
        .collect();

    let mut correct_count = 0usize;
    let mut details = Vec::with_capacity(questions.len());
    for q in questions {
        let selected = ans_map.get(q.id.as_str()).copied().flatten();
        let is_correct = selected == Some(q.correct_index);
        if is_correct {
            correct_count += 1;
        }
        details.push(SubmissionDetail {
            question_id: q.id.clone(),
            selected_index: selected,
            correct_index: q.correct_index,
            is_correct,
            explanation: q.explanation.clone(),
            content: q.content.clone(),
            options: q.options.clone(),
            question_type: q.question_type,
            section: q.effective_section(),
            cognitive_level: q.cognitive_level,
            topic_tag: q.topic_tag.clone(),
            awarded_points_centi: if is_correct { q.effective_points_centi() } else { 0 },
            max_points_centi: q.effective_points_centi(),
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
        });
    }

    let score = if questions.is_empty() {
        0.0
    } else {
        round2((correct_count as f64 / questions.len() as f64) * 10.0)
    };
    (score, correct_count, details)
}

pub fn build_leaderboard(submissions: &[Submission]) -> Vec<LeaderboardEntry> {
    let mut sorted: Vec<&Submission> = submissions.iter().collect();
    sorted.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.time_spent_seconds.cmp(&b.time_spent_seconds))
            .then_with(|| a.submitted_at.cmp(&b.submitted_at))
    });

    sorted
        .into_iter()
        .enumerate()
        .map(|(i, s)| LeaderboardEntry {
            submission_id: s.id.clone(),
            name: s.student_name.clone(),
            class_name: s.class_name.clone(),
            score: s.score,
            correct_count: s.correct_count,
            total_questions: s.total_questions,
            time_spent_seconds: s.time_spent_seconds,
            tab_switch_count: s.tab_switch_count,
            is_late: s.is_late,
            submitted_at: s.submitted_at.clone(),
            rank: i + 1,
        })
        .collect()
}

pub fn compute_analytics(questions: &[Question], submissions: &[Submission]) -> ExamAnalytics {
    let total = submissions.len();
    let ranges = ["0-2", "2-4", "4-6", "6-8", "8-10"];
    let mut hist_counts = [0usize; 5];

    let mut scores: Vec<f64> = submissions.iter().map(|s| s.score).collect();
    scores.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));

    for &s in &scores {
        let idx = if s < 2.0 {
            0
        } else if s < 4.0 {
            1
        } else if s < 6.0 {
            2
        } else if s < 8.0 {
            3
        } else {
            4
        };
        hist_counts[idx] += 1;
    }

    let (mean, median, min, max) = if scores.is_empty() {
        (0.0, 0.0, 0.0, 0.0)
    } else {
        let sum: f64 = scores.iter().sum();
        let mean = round2(sum / scores.len() as f64);
        let median = if scores.len() % 2 == 1 {
            round2(scores[scores.len() / 2])
        } else {
            round2((scores[scores.len() / 2 - 1] + scores[scores.len() / 2]) / 2.0)
        };
        let min = round2(scores[0]);
        let max = round2(*scores.last().unwrap_or(&0.0));
        (mean, median, min, max)
    };

    let histogram = ranges
        .iter()
        .enumerate()
        .map(|(i, label)| HistogramBucket {
            range: (*label).to_string(),
            count: hist_counts[i],
        })
        .collect();

    let item_analysis = questions
        .iter()
        .map(|q| {
            let mut option_counts = vec![0usize; q.options.len()];
            let mut correct_count = 0usize;
            let mut attempt_count = 0usize;

            for sub in submissions {
                if let Some(res) = sub.question_results.iter().find(|r| r.question_id == q.id) {
                    attempt_count += 1;
                    if res.is_correct {
                        correct_count += 1;
                    }
                    if q.question_type == QuestionType::McqSingle {
                        let sel = res.selected_index.or_else(|| {
                            sub.answers
                                .iter()
                                .find(|a| a.question_id == q.id)
                                .and_then(|a| a.selected_index)
                        });
                        if let Some(s) = sel {
                            if s < option_counts.len() {
                                option_counts[s] += 1;
                            }
                        }
                    }
                } else if let Some(ans) = sub.answers.iter().find(|a| a.question_id == q.id) {
                    match q.question_type {
                        QuestionType::McqSingle => {
                            if let Some(sel) = ans.selected_index {
                                attempt_count += 1;
                                if sel < option_counts.len() {
                                    option_counts[sel] += 1;
                                }
                                if sel == q.correct_index {
                                    correct_count += 1;
                                }
                            }
                        }
                        QuestionType::TrueFalseGroup => {
                            if let Some(ref tf_map) = ans.tf_answers {
                                if !tf_map.is_empty() {
                                    attempt_count += 1;
                                    let all_ok = !q.true_false_items.is_empty()
                                        && q.true_false_items
                                            .iter()
                                            .all(|it| tf_map.get(&it.id).copied() == Some(it.is_true));
                                    if all_ok {
                                        correct_count += 1;
                                    }
                                }
                            }
                        }
                        QuestionType::ShortAnswer => {
                            if let Some(ref raw) = ans.short_answer {
                                if !raw.trim().is_empty() {
                                    attempt_count += 1;
                                    if crate::scoring::is_short_answer_match(
                                        raw,
                                        &q.accepted_answers,
                                        q.numeric_tolerance,
                                    ) {
                                        correct_count += 1;
                                    }
                                }
                            }
                        }
                        QuestionType::Essay => {
                            if ans
                                .essay_text
                                .as_deref()
                                .map(|s| !s.trim().is_empty())
                                .unwrap_or(false)
                                || !ans.essay_media_ids.is_empty()
                            {
                                attempt_count += 1;
                            }
                        }
                    }
                }
            }

            let denom = if total == 0 { 0 } else { total };
            let correct_rate = if denom == 0 {
                0.0
            } else {
                ((correct_count as f64 / denom as f64) * 10000.0).round() / 10000.0
            };

            let most_common_wrong_index = if q.question_type == QuestionType::McqSingle {
                option_counts
                    .iter()
                    .enumerate()
                    .filter(|(idx, count)| *idx != q.correct_index && **count > 0)
                    .max_by_key(|(_, count)| **count)
                    .map(|(idx, _)| idx)
            } else {
                None
            };

            ItemAnalysis {
                question_id: q.id.clone(),
                content: q.content.clone(),
                correct_index: q.correct_index,
                correct_count,
                attempt_count,
                correct_rate,
                option_counts,
                most_common_wrong_index,
            }
        })
        .collect();

    let most_missed_questions = compute_most_missed_questions(questions, submissions);
    let leaderboard = build_leaderboard(submissions);

    ExamAnalytics {
        total_submissions: total,
        mean,
        median,
        min,
        max,
        histogram,
        item_analysis,
        most_missed_questions,
        leaderboard,
    }
}

/// Checks if a diagnostic answer duration qualifies as a guess warning.
pub fn is_suspicious_guess(difficulty: &str, time_ms: u64) -> bool {
    if time_ms == 0 {
        return false;
    }
    if time_ms < 1500 {
        return true;
    }
    let diff = difficulty.trim().to_ascii_lowercase();
    matches!(diff.as_str(), "medium" | "hard" | "trung bình" | "khó") && time_ms < 3000
}

pub fn build_diagnostic_report(
    questions: &[DiagnosticQuestion],
    answers: &[AnswerEntry],
    timings: &[QuestionTiming],
) -> DiagnosticReport {
    let ans_map: HashMap<&str, Option<usize>> = answers
        .iter()
        .map(|a| (a.question_id.as_str(), a.selected_index))
        .collect();
    let time_map: HashMap<&str, u64> = timings
        .iter()
        .map(|t| (t.question_id.as_str(), t.time_ms))
        .collect();

    let mut foundations = Vec::new();
    let mut gaps = Vec::new();
    let mut misconceptions = Vec::new();
    let mut guesses = Vec::new();
    let mut question_results = Vec::new();
    let mut correct_count = 0usize;

    for q in questions {
        let selected = ans_map.get(q.id.as_str()).copied().flatten();
        let time_ms = time_map.get(q.id.as_str()).copied().unwrap_or(0);
        let is_correct = selected == Some(q.correct_index);
        let guess_flag = is_suspicious_guess(&q.difficulty, time_ms);

        if is_correct {
            correct_count += 1;
            if guess_flag {
                guesses.push(LayerItem {
                    concept: q.concept_tag.clone(),
                    question_id: q.id.clone(),
                    detail: format!(
                        "Trả lời đúng quá nhanh ({:.1}s, mức {}) — có thể là đoán mò, cần kiểm chứng lại.",
                        time_ms as f64 / 1000.0,
                        q.difficulty
                    ),
                    time_ms,
                });
            } else {
                foundations.push(LayerItem {
                    concept: q.concept_tag.clone(),
                    question_id: q.id.clone(),
                    detail: format!(
                        "Nắm vững khái niệm ({:.1}s).",
                        time_ms as f64 / 1000.0
                    ),
                    time_ms,
                });
            }
        } else {
            if guess_flag {
                guesses.push(LayerItem {
                    concept: q.concept_tag.clone(),
                    question_id: q.id.clone(),
                    detail: format!(
                        "Chọn vội ({:.1}s, mức {}) trước khi đọc kỹ đề.",
                        time_ms as f64 / 1000.0,
                        q.difficulty
                    ),
                    time_ms,
                });
            }

            if let Some(sel) = selected {
                if let Some(meta) = q.option_diagnostics.get(sel) {
                    if !meta.misconception_reason.trim().is_empty()
                        || !meta.misconception_tag.trim().is_empty()
                    {
                        let tag = if meta.misconception_tag.trim().is_empty() {
                            q.concept_tag.clone()
                        } else {
                            meta.misconception_tag.clone()
                        };
                        misconceptions.push(LayerItem {
                            concept: tag,
                            question_id: q.id.clone(),
                            detail: if meta.misconception_reason.trim().is_empty() {
                                format!("Nhầm lẫn ở phương án {} khi xét {}.", (b'A' + sel as u8) as char, q.concept_tag)
                            } else {
                                meta.misconception_reason.clone()
                            },
                            time_ms,
                        });
                    } else {
                        gaps.push(LayerItem {
                            concept: q.concept_tag.clone(),
                            question_id: q.id.clone(),
                            detail: if q.explanation.trim().is_empty() {
                                format!("Cần ôn lại kiến thức trọng tâm về {}.", q.concept_tag)
                            } else {
                                q.explanation.clone()
                            },
                            time_ms,
                        });
                    }
                } else {
                    gaps.push(LayerItem {
                        concept: q.concept_tag.clone(),
                        question_id: q.id.clone(),
                        detail: format!("Cần bổ sung kiến thức về {}.", q.concept_tag),
                        time_ms,
                    });
                }
            } else {
                gaps.push(LayerItem {
                    concept: q.concept_tag.clone(),
                    question_id: q.id.clone(),
                    detail: format!("Chưa trả lời câu hỏi về {} — ưu tiên học lại từ nền tảng.", q.concept_tag),
                    time_ms,
                });
            }
        }

        question_results.push(SubmissionDetail {
            question_id: q.id.clone(),
            selected_index: selected,
            correct_index: q.correct_index,
            is_correct,
            explanation: q.explanation.clone(),
            content: q.content.clone(),
            options: q.options.clone(),
            question_type: crate::models::QuestionType::McqSingle,
            section: crate::models::ExamSection::PartI,
            cognitive_level: crate::models::CognitiveLevel::from_difficulty(&q.difficulty),
            topic_tag: q.concept_tag.clone(),
            awarded_points_centi: if is_correct { 100 } else { 0 },
            max_points_centi: 100,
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
            image_url: None,
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: Vec::new(),
            explanation_media_blocks: Vec::new(),
        });
    }

    let mastery_score = if questions.is_empty() {
        0.0
    } else {
        round2((correct_count as f64 / questions.len() as f64) * 100.0)
    };

    let summary = format!(
        "Đạt {}/{} câu ({:.0}%). Vững: {} | Lỗ hổng: {} | Hiểu nhầm: {} | Nghi đoán mò: {}.",
        correct_count,
        questions.len(),
        mastery_score,
        foundations.len(),
        gaps.len(),
        misconceptions.len(),
        guesses.len()
    );

    DiagnosticReport {
        mastery_score,
        correct_count,
        total_questions: questions.len(),
        summary,
        foundations,
        gaps,
        misconceptions,
        guesses,
        question_results,
    }
}

/// Neutralizes Excel formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) and escapes RFC 4180 CSV cells.
pub fn sanitize_csv_cell(raw: &str) -> String {
    let needs_prefix = raw
        .chars()
        .next()
        .map(|c| matches!(c, '=' | '+' | '-' | '@' | '\t' | '\r'))
        .unwrap_or(false);
    let safe = if needs_prefix {
        format!("'{raw}")
    } else {
        raw.to_string()
    };
    if safe.contains(',') || safe.contains('"') || safe.contains('\n') || safe.contains('\r') {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

pub fn export_submissions_csv(exam_title: &str, leaderboard: &[LeaderboardEntry]) -> String {
    let mut out = String::from("\u{FEFF}");
    out.push_str("Hạng,Họ tên,Lớp,Điểm (/10),Số câu đúng,Tổng câu,Thời gian (giây),Chuyển tab,Nộp trễ,Thời điểm nộp,Đề thi\r\n");
    for row in leaderboard {
        let fields = [
            row.rank.to_string(),
            sanitize_csv_cell(&row.name),
            sanitize_csv_cell(&row.class_name),
            format!("{:.2}", row.score),
            row.correct_count.to_string(),
            row.total_questions.to_string(),
            row.time_spent_seconds.to_string(),
            row.tab_switch_count.to_string(),
            if row.is_late { "Có".to_string() } else { "Không".to_string() },
            sanitize_csv_cell(&row.submitted_at),
            sanitize_csv_cell(exam_title),
        ];
        out.push_str(&fields.join(","));
        out.push_str("\r\n");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::DiagnosticOptionMeta;

    fn sample_questions() -> Vec<Question> {
        vec![
            Question::mcq_simple(
                "q1".into(),
                "1+1=?".into(),
                vec!["1".into(), "2".into(), "3".into(), "4".into()],
                1,
                "2".into(),
                "math".into(),
                "easy".into(),
                None,
            ),
            Question::mcq_simple(
                "q2".into(),
                "2*3=?".into(),
                vec!["5".into(), "6".into(), "7".into(), "8".into()],
                1,
                "6".into(),
                "math".into(),
                "medium".into(),
                None,
            ),
        ]
    }

    fn sub(id: &str, name: &str, score: f64, secs: u64, a1: Option<usize>, a2: Option<usize>) -> Submission {
        Submission {
            id: id.into(),
            exam_id: "e1".into(),
            attempt_id: None,
            exam_title: "T".into(),
            subject: "Toán".into(),
            share_code: "ABC123".into(),
            student_id: None,
            guest_session_id: None,
            student_name: name.into(),
            class_name: "10A".into(),
            answers: vec![
                AnswerEntry::mcq("q1".into(), a1),
                AnswerEntry::mcq("q2".into(), a2),
            ],
            question_timings: vec![],
            score,
            correct_count: 0,
            total_questions: 2,
            time_spent_seconds: secs,
            tab_switch_count: 0,
            is_late: false,
            client_id: None,
            submitted_at: "2026-01-01T00:00:00Z".into(),
            schema_version: 1,
            total_score_centi: Some((score * 100.0).round() as i64),
            max_score_centi: Some(1000),
            duration_ms: secs * 1000,
            submitted_at_ms: 0,
            status: crate::models::GradingStatus::Graded,
            graded_by: crate::models::GradedBy::Auto,
            exam_mode: crate::models::ExamMode::Exam,
            sub_exam_code: None,
            snapshot_id: None,
            question_ids: Vec::new(),
            total_score_snapshot: None,
            section_scores: Vec::new(),
            question_results: Vec::new(),
            cheat_logs: Vec::new(),
        }
    }

    #[test]
    fn analytics_and_leaderboard_sort() {
        let qs = sample_questions();
        let subs = vec![
            sub("s1", "An", 5.0, 120, Some(1), Some(0)),
            sub("s2", "Bình", 10.0, 90, Some(1), Some(1)),
            sub("s3", "Chi", 10.0, 60, Some(1), Some(1)),
            sub("s4", "Dũng", 0.0, 200, Some(0), Some(0)),
        ];
        let a = compute_analytics(&qs, &subs);
        assert_eq!(a.total_submissions, 4);
        assert_eq!(a.mean, 6.25);
        assert_eq!(a.median, 7.5);
        assert_eq!(a.min, 0.0);
        assert_eq!(a.max, 10.0);
        assert_eq!(a.histogram[0].count, 1); // 0-2
        assert_eq!(a.histogram[2].count, 1); // 4-6
        assert_eq!(a.histogram[4].count, 2); // 8-10
        assert_eq!(a.item_analysis[0].correct_rate, 0.75);
        assert_eq!(a.item_analysis[1].correct_rate, 0.5);
        assert_eq!(a.item_analysis[1].most_common_wrong_index, Some(0));
        // Tie break by time ASC
        assert_eq!(a.leaderboard[0].name, "Chi");
        assert_eq!(a.leaderboard[1].name, "Bình");
        assert_eq!(a.leaderboard[2].name, "An");
        assert_eq!(a.leaderboard[3].name, "Dũng");
    }

    #[test]
    fn diagnostic_guess_and_four_layers() {
        let qs = vec![
            DiagnosticQuestion {
                id: "d1".into(),
                content: "Q1".into(),
                options: vec!["A".into(), "B".into(), "C".into(), "D".into()],
                correct_index: 0,
                explanation: "OK".into(),
                concept_tag: "Định luật Ôm".into(),
                difficulty: "easy".into(),
                option_diagnostics: vec![],
            },
            DiagnosticQuestion {
                id: "d2".into(),
                content: "Q2".into(),
                options: vec!["A".into(), "B".into(), "C".into(), "D".into()],
                correct_index: 1,
                explanation: "I=U/R".into(),
                concept_tag: "Mạch nối tiếp".into(),
                difficulty: "medium".into(),
                option_diagnostics: vec![],
            },
            DiagnosticQuestion {
                id: "d3".into(),
                content: "Q3".into(),
                options: vec!["A".into(), "B".into(), "C".into(), "D".into()],
                correct_index: 2,
                explanation: "P=U*I".into(),
                concept_tag: "Công suất".into(),
                difficulty: "hard".into(),
                option_diagnostics: vec![
                    DiagnosticOptionMeta {
                        text: "A".into(),
                        misconception_tag: "Nhầm P=U/I".into(),
                        misconception_reason: "Lấy thương thay vì tích.".into(),
                    },
                ],
            },
            DiagnosticQuestion {
                id: "d4".into(),
                content: "Q4".into(),
                options: vec!["A".into(), "B".into(), "C".into(), "D".into()],
                correct_index: 3,
                explanation: "E=A/t".into(),
                concept_tag: "Điện năng".into(),
                difficulty: "medium".into(),
                option_diagnostics: vec![],
            },
        ];
        let ans = vec![
            AnswerEntry::mcq("d1".into(), Some(0)), // slow correct -> foundation
            AnswerEntry::mcq("d2".into(), Some(1)), // <3s medium -> guess
            AnswerEntry::mcq("d3".into(), Some(0)), // misconception
            AnswerEntry::mcq("d4".into(), None),    // gap
        ];
        let timings = vec![
            QuestionTiming { question_id: "d1".into(), time_ms: 8500 },
            QuestionTiming { question_id: "d2".into(), time_ms: 2100 },
            QuestionTiming { question_id: "d3".into(), time_ms: 7000 },
            QuestionTiming { question_id: "d4".into(), time_ms: 5000 },
        ];
        let report = build_diagnostic_report(&qs, &ans, &timings);
        assert_eq!(report.foundations.len(), 1);
        assert_eq!(report.guesses.len(), 1);
        assert_eq!(report.misconceptions.len(), 1);
        assert_eq!(report.gaps.len(), 1);
        assert_eq!(report.mastery_score, 50.0);
    }

    #[test]
    fn csv_formula_injection_sanitized() {
        assert_eq!(sanitize_csv_cell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
        assert_eq!(sanitize_csv_cell("+SUM(A1)"), "'+SUM(A1)");
        assert_eq!(sanitize_csv_cell("-1+1"), "'-1+1");
        assert_eq!(sanitize_csv_cell("@evil"), "'@evil");
        assert_eq!(sanitize_csv_cell("Nguyễn, An"), "\"Nguyễn, An\"");
        assert_eq!(sanitize_csv_cell("Bình thường"), "Bình thường");
        let csv = export_submissions_csv("Đề 1", &[]);
        assert!(csv.starts_with('\u{FEFF}'));
    }

    #[test]
    fn item_analysis_covers_all_four_gdpt_question_types() {
        use crate::models::{ExamSection, TrueFalseSubItem};
        let q1 = Question::mcq_simple(
            "q-mcq".into(),
            "MCQ".into(),
            vec!["A".into(), "B".into(), "C".into(), "D".into()],
            1,
            String::new(),
            "Hàm số".into(),
            "easy".into(),
            None,
        );
        let mut q2 = Question::mcq_simple("q-tf".into(), "TF".into(), vec![], 0, String::new(), "Tích phân".into(), "medium".into(), None);
        q2.section = ExamSection::PartIi;
        q2.question_type = QuestionType::TrueFalseGroup;
        q2.true_false_items = vec![
            TrueFalseSubItem { id: "a".into(), content: "a".into(), is_true: true },
            TrueFalseSubItem { id: "b".into(), content: "b".into(), is_true: false },
        ];
        let mut q3 = Question::mcq_simple("q-sa".into(), "SA".into(), vec![], 0, String::new(), "Xác suất".into(), "hard".into(), None);
        q3.section = ExamSection::PartIii;
        q3.question_type = QuestionType::ShortAnswer;
        q3.accepted_answers = vec!["12,5".into()];
        let mut q4 = Question::mcq_simple("q-es".into(), "Essay".into(), vec![], 0, String::new(), "Hình học".into(), "hard".into(), None);
        q4.section = ExamSection::PartIv;
        q4.question_type = QuestionType::Essay;

        let make_detail = |qid: &str, qt: QuestionType, sec: ExamSection, ok: bool, sel: Option<usize>| SubmissionDetail {
            question_id: qid.into(),
            selected_index: sel,
            correct_index: 1,
            is_correct: ok,
            explanation: String::new(),
            content: qid.into(),
            options: vec![],
            question_type: qt,
            section: sec,
            cognitive_level: CognitiveLevel::Understand,
            topic_tag: String::new(),
            awarded_points_centi: if ok { 100 } else { 0 },
            max_points_centi: 100,
            tf_answers: None,
            tf_correct_map: None,
            tf_correct_count: None,
            true_false_items: vec![],
            short_answer: None,
            accepted_answers: vec![],
            essay_text: None,
            essay_media_ids: vec![],
            sample_answer: None,
            essay_grading: None,
            image_url: None,
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };

        let mut s1 = sub("s1", "An", 7.5, 100, None, None);
        s1.question_results = vec![
            make_detail("q-mcq", QuestionType::McqSingle, ExamSection::PartI, true, Some(1)),
            make_detail("q-tf", QuestionType::TrueFalseGroup, ExamSection::PartIi, true, None),
            make_detail("q-sa", QuestionType::ShortAnswer, ExamSection::PartIii, false, None),
            make_detail("q-es", QuestionType::Essay, ExamSection::PartIv, true, None),
        ];
        let mut s2 = sub("s2", "Bình", 2.5, 110, None, None);
        s2.question_results = vec![
            make_detail("q-mcq", QuestionType::McqSingle, ExamSection::PartI, false, Some(2)),
            make_detail("q-tf", QuestionType::TrueFalseGroup, ExamSection::PartIi, true, None),
            make_detail("q-sa", QuestionType::ShortAnswer, ExamSection::PartIii, true, None),
            make_detail("q-es", QuestionType::Essay, ExamSection::PartIv, false, None),
        ];

        let analytics = compute_analytics(&[q1, q2, q3, q4], &[s1, s2]);
        assert_eq!(analytics.item_analysis.len(), 4);
        assert_eq!(analytics.item_analysis[0].correct_rate, 0.5);
        assert_eq!(analytics.item_analysis[0].most_common_wrong_index, Some(2));
        assert_eq!(analytics.item_analysis[1].correct_count, 2);
        assert_eq!(analytics.item_analysis[1].correct_rate, 1.0);
        assert_eq!(analytics.item_analysis[2].correct_count, 1);
        assert_eq!(analytics.item_analysis[2].correct_rate, 0.5);
        assert_eq!(analytics.item_analysis[3].correct_count, 1);
        assert_eq!(analytics.item_analysis[3].correct_rate, 0.5);
    }

    #[test]
    fn diagnostic_gap_report_computes_topic_type_bloom_timing_and_weak_topics() {
        use crate::models::ExamSection;
        let mk = |id: &str, qt: QuestionType, sec: ExamSection, lvl: CognitiveLevel, topic: &str, ok: bool| SubmissionDetail {
            question_id: id.into(),
            selected_index: None,
            correct_index: 0,
            is_correct: ok,
            explanation: String::new(),
            content: id.into(),
            options: vec![],
            question_type: qt,
            section: sec,
            cognitive_level: lvl,
            topic_tag: topic.into(),
            awarded_points_centi: if ok { 100 } else { 0 },
            max_points_centi: 100,
            tf_answers: None,
            tf_correct_map: None,
            tf_correct_count: None,
            true_false_items: vec![],
            short_answer: None,
            accepted_answers: vec![],
            essay_text: None,
            essay_media_ids: vec![],
            sample_answer: None,
            essay_grading: None,
            image_url: None,
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };
        let details = vec![
            mk("q1", QuestionType::McqSingle, ExamSection::PartI, CognitiveLevel::Remember, "Hàm số", true),
            mk("q2", QuestionType::McqSingle, ExamSection::PartI, CognitiveLevel::Understand, "Hàm số", true),
            mk("q3", QuestionType::TrueFalseGroup, ExamSection::PartIi, CognitiveLevel::Apply, "Tích phân", false),
            mk("q4", QuestionType::ShortAnswer, ExamSection::PartIii, CognitiveLevel::HighApply, "Tích phân", false),
        ];
        let timings = vec![
            QuestionTiming { question_id: "q1".into(), time_ms: 10_000 },
            QuestionTiming { question_id: "q2".into(), time_ms: 20_000 },
            QuestionTiming { question_id: "q3".into(), time_ms: 30_000 },
            QuestionTiming { question_id: "q4".into(), time_ms: 60_000 },
        ];
        let rep = compute_diagnostic_gap_report(&details, &timings, 120_000);
        assert_eq!(rep.total_time_ms, 120_000);
        assert_eq!(rep.avg_time_ms, 30_000);
        assert_eq!(rep.wrong_question_ids, vec!["q3", "q4"]);
        assert_eq!(rep.wrong_question_indices, vec![2, 3]);
        assert_eq!(rep.weak_topics, vec!["Tích phân"]);
        assert_eq!(rep.topic_breakdown[0].label, "Tích phân");
        assert_eq!(rep.topic_breakdown[0].accuracy_pct, 0.0);
        assert_eq!(rep.topic_breakdown[0].avg_time_ms, 45_000);
        assert_eq!(rep.topic_breakdown[1].label, "Hàm số");
        assert_eq!(rep.topic_breakdown[1].accuracy_pct, 100.0);
        assert_eq!(rep.question_type_breakdown.len(), 3);
        assert_eq!(rep.bloom_breakdown.len(), 4);

        // Empty input produces clean zero values with zero NaN
        let empty = compute_diagnostic_gap_report(&[], &[], 0);
        assert_eq!(empty.avg_time_ms, 0);
        assert!(empty.topic_breakdown.is_empty());
        assert!(empty.wrong_question_ids.is_empty());
    }
}
