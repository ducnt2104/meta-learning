use crate::models::{GradingStatus, LeaderboardMode, Submission};
use crate::scoring::centi_to_points;
use serde::Serialize;
use std::cmp::Ordering;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize)]
pub struct AzotaLeaderboardEntry {
    pub rank: usize,
    pub submission_id: String,
    pub student_id: Option<String>,
    pub name: String,
    pub class_name: String,
    pub total_score_centi: i64,
    pub max_score_centi: i64,
    pub score: f64,
    pub correct_count: usize,
    pub total_questions: usize,
    pub duration_ms: u64,
    pub time_spent_seconds: u64,
    pub submitted_at_ms: i64,
    pub submitted_at: String,
    pub tab_switch_count: u32,
    pub is_late: bool,
    pub status: GradingStatus,
    pub sub_exam_code: Option<String>,
    pub is_viewer: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AzotaLeaderboardResponse {
    pub mode: LeaderboardMode,
    pub total_participants: usize,
    pub viewer_rank: Option<usize>,
    pub entries: Vec<AzotaLeaderboardEntry>,
    pub available_classes: Vec<String>,
}

fn compare_attempts_best_first(a: &Submission, b: &Submission) -> Ordering {
    // 1. total_score_centi DESC
    b.effective_score_centi()
        .cmp(&a.effective_score_centi())
        // 2. duration_ms ASC
        .then_with(|| a.effective_duration_ms().cmp(&b.effective_duration_ms()))
        // 3. submitted_at_ms ASC
        .then_with(|| a.effective_submitted_at_ms().cmp(&b.effective_submitted_at_ms()))
}

fn tie_key(s: &Submission) -> (i64, u64, i64) {
    (
        s.effective_score_centi(),
        s.effective_duration_ms() / 1000,
        s.effective_submitted_at_ms() / 1000,
    )
}

fn participant_key(s: &Submission) -> String {
    if let Some(uid) = s.student_id.as_deref().filter(|x| !x.trim().is_empty()) {
        return format!("u:{uid}");
    }
    if let Some(gid) = s.guest_session_id.as_deref().filter(|x| !x.trim().is_empty()) {
        return format!("g:{gid}");
    }
    format!(
        "n:{}|{}",
        s.student_name.trim().to_lowercase(),
        s.class_name.trim().to_lowercase()
    )
}

/// Authoritative Backend Leaderboard with:
/// - Participant dedup by `BEST_ATTEMPT` | `FIRST_ATTEMPT` | `LATEST_ATTEMPT`
/// - Tie-breaker: score DESC -> duration_ms ASC -> submitted_at_ms ASC
/// - Competition Ranking (1, 2, 2, 4) comparing integer seconds
pub fn build_azota_leaderboard(
    submissions: &[Submission],
    mode: LeaderboardMode,
    class_filter: Option<&str>,
    search_query: Option<&str>,
    viewer_user_id: Option<&str>,
) -> AzotaLeaderboardResponse {
    // Collect available classes across all eligible submissions
    let mut classes_set: Vec<String> = submissions
        .iter()
        .map(|s| s.class_name.trim().to_string())
        .filter(|c| !c.is_empty())
        .collect();
    classes_set.sort();
    classes_set.dedup();

    // Group attempts per participant and pick 1 according to `mode`
    let mut grouped: HashMap<String, Vec<&Submission>> = HashMap::new();
    for s in submissions {
        grouped.entry(participant_key(s)).or_default().push(s);
    }

    let mut chosen: Vec<&Submission> = grouped
        .into_values()
        .filter_map(|mut attempts| {
            match mode {
                LeaderboardMode::BestAttempt => {
                    attempts.sort_by(|a, b| compare_attempts_best_first(a, b));
                    attempts.into_iter().next()
                }
                LeaderboardMode::FirstAttempt => {
                    attempts.sort_by(|a, b| {
                        a.effective_submitted_at_ms().cmp(&b.effective_submitted_at_ms())
                    });
                    attempts.into_iter().next()
                }
                LeaderboardMode::LatestAttempt => {
                    attempts.sort_by(|a, b| {
                        b.effective_submitted_at_ms().cmp(&a.effective_submitted_at_ms())
                    });
                    attempts.into_iter().next()
                }
            }
        })
        .collect();

    // Sort globally BEFORE assigning competition ranks (so filtering keeps accurate rank!)
    chosen.sort_by(|a, b| compare_attempts_best_first(a, b));

    let mut ranked: Vec<AzotaLeaderboardEntry> = Vec::with_capacity(chosen.len());
    let mut prev_key: Option<(i64, u64, i64)> = None;
    let mut prev_rank: usize = 0;

    for (idx, s) in chosen.iter().enumerate() {
        let key = tie_key(s);
        let rank = if prev_key == Some(key) {
            prev_rank
        } else {
            idx + 1
        };
        prev_key = Some(key);
        prev_rank = rank;

        let score_centi = s.effective_score_centi();
        let max_centi = s.max_score_centi.unwrap_or(1000);
        let duration_ms = s.effective_duration_ms();
        let submitted_at_ms = s.effective_submitted_at_ms();
        let is_viewer = viewer_user_id
            .zip(s.student_id.as_deref())
            .map(|(v, sid)| v == sid)
            .unwrap_or(false);

        ranked.push(AzotaLeaderboardEntry {
            rank,
            submission_id: s.id.clone(),
            student_id: s.student_id.clone(),
            name: s.student_name.clone(),
            class_name: s.class_name.clone(),
            total_score_centi: score_centi,
            max_score_centi: max_centi,
            score: centi_to_points(score_centi),
            correct_count: s.correct_count,
            total_questions: s.total_questions,
            duration_ms,
            time_spent_seconds: duration_ms / 1000,
            submitted_at_ms,
            submitted_at: s.submitted_at.clone(),
            tab_switch_count: s.tab_switch_count,
            is_late: s.is_late,
            status: s.status,
            sub_exam_code: s.sub_exam_code.clone(),
            is_viewer,
        });
    }

    let viewer_rank = ranked.iter().find(|e| e.is_viewer).map(|e| e.rank);
    let total_participants = ranked.len();

    // Apply display filters AFTER ranking so a student's true rank stays intact
    let class_f = class_filter.map(|c| c.trim().to_lowercase()).filter(|c| !c.is_empty());
    let search_f = search_query.map(|q| q.trim().to_lowercase()).filter(|q| !q.is_empty());

    let filtered: Vec<AzotaLeaderboardEntry> = ranked
        .into_iter()
        .filter(|e| {
            if let Some(ref cf) = class_f {
                if e.class_name.trim().to_lowercase() != *cf {
                    return false;
                }
            }
            if let Some(ref sf) = search_f {
                if !e.name.to_lowercase().contains(sf)
                    && !e.class_name.to_lowercase().contains(sf)
                {
                    return false;
                }
            }
            true
        })
        .collect();

    AzotaLeaderboardResponse {
        mode,
        total_participants,
        viewer_rank,
        entries: filtered,
        available_classes: classes_set,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{ExamMode, GradedBy};

    fn make_sub(
        id: &str,
        uid: &str,
        name: &str,
        cls: &str,
        score_centi: i64,
        duration_ms: u64,
        submitted_at_ms: i64,
    ) -> Submission {
        Submission {
            id: id.into(),
            exam_id: "e1".into(),
            attempt_id: None,
            exam_title: "Đề".into(),
            subject: "Toán".into(),
            share_code: "TEST01".into(),
            student_id: Some(uid.into()),
            guest_session_id: None,
            student_name: name.into(),
            class_name: cls.into(),
            answers: vec![],
            question_timings: vec![],
            score: centi_to_points(score_centi),
            correct_count: 0,
            total_questions: 10,
            time_spent_seconds: duration_ms / 1000,
            tab_switch_count: 0,
            is_late: false,
            client_id: None,
            submitted_at: "2026-12-01T08:00:00Z".into(),
            schema_version: 2,
            total_score_centi: Some(score_centi),
            max_score_centi: Some(1000),
            duration_ms,
            submitted_at_ms,
            status: GradingStatus::Graded,
            graded_by: GradedBy::Auto,
            exam_mode: ExamMode::Exam,
            sub_exam_code: None,
            snapshot_id: None,
            section_scores: vec![],
            question_results: vec![],
            cheat_logs: vec![],
        }
    }

    #[test]
    fn competition_ranking_1_2_2_4_and_tie_breakers() {
        let subs = vec![
            make_sub("s1", "u1", "An", "12A1", 950, 120_100, 1000_200),
            // Same score, same integer sec duration (150s), same integer sec submitted_at (2000s) -> tie rank 2!
            make_sub("s2", "u2", "Bình", "12A1", 900, 150_100, 2000_100),
            make_sub("s3", "u3", "Chi", "12A2", 900, 150_900, 2000_800),
            // Lower rank skips 3 -> rank 4!
            make_sub("s4", "u4", "Dũng", "12A2", 900, 151_000, 2000_100),
            // Same score as Dũng but submitted 2s later -> rank 5
            make_sub("s5", "u5", "Em", "12A1", 900, 151_000, 2002_000),
        ];

        let lb = build_azota_leaderboard(&subs, LeaderboardMode::BestAttempt, None, None, Some("u3"));
        assert_eq!(lb.entries.len(), 5);
        assert_eq!(lb.entries[0].rank, 1);
        assert_eq!(lb.entries[1].rank, 2);
        assert_eq!(lb.entries[2].rank, 2);
        assert_eq!(lb.entries[3].rank, 4);
        assert_eq!(lb.entries[4].rank, 5);
        assert_eq!(lb.viewer_rank, Some(2));
        assert!(lb.entries[2].is_viewer);

        // Class filter preserves true overall rank!
        let filtered = build_azota_leaderboard(&subs, LeaderboardMode::BestAttempt, Some("12A2"), None, None);
        assert_eq!(filtered.entries.len(), 2);
        assert_eq!(filtered.entries[0].name, "Chi");
        assert_eq!(filtered.entries[0].rank, 2);
        assert_eq!(filtered.entries[1].name, "Dũng");
        assert_eq!(filtered.entries[1].rank, 4);
    }

    #[test]
    fn leaderboard_modes_best_first_latest() {
        let subs = vec![
            make_sub("a1", "u1", "An", "12A1", 700, 300_000, 1000_000), // first
            make_sub("a2", "u1", "An", "12A1", 950, 280_000, 2000_000), // best
            make_sub("a3", "u1", "An", "12A1", 800, 250_000, 3000_000), // latest
        ];

        let best = build_azota_leaderboard(&subs, LeaderboardMode::BestAttempt, None, None, None);
        assert_eq!(best.entries[0].submission_id, "a2");

        let first = build_azota_leaderboard(&subs, LeaderboardMode::FirstAttempt, None, None, None);
        assert_eq!(first.entries[0].submission_id, "a1");

        let latest = build_azota_leaderboard(&subs, LeaderboardMode::LatestAttempt, None, None, None);
        assert_eq!(latest.entries[0].submission_id, "a3");
    }
}
