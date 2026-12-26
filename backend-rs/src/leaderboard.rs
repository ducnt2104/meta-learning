use crate::models::{
    GradingStatus, LeaderboardConfig, LeaderboardCriterion, LeaderboardMode,
    LeaderboardTieBreaker, Submission,
};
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
    pub is_guest: bool,
    // v2.6: All 3 metrics computed simultaneously per participant
    pub highest_score: f64,
    pub highest_score_centi: i64,
    pub highest_duration_seconds: u64,
    pub highest_submitted_at: String,
    pub first_score: f64,
    pub first_score_centi: i64,
    pub first_duration_seconds: u64,
    pub first_submitted_at: String,
    pub latest_score: f64,
    pub latest_score_centi: i64,
    pub latest_duration_seconds: u64,
    pub latest_submitted_at: String,
    pub attempt_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct AzotaLeaderboardResponse {
    pub mode: LeaderboardMode,
    pub enabled: bool,
    pub priority_order: Vec<LeaderboardCriterion>,
    pub tie_breaker: LeaderboardTieBreaker,
    pub total_participants: usize,
    pub viewer_rank: Option<usize>,
    pub entries: Vec<AzotaLeaderboardEntry>,
    pub available_classes: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_cursor: Option<String>,
    pub has_more: bool,
}

struct ParticipantMetrics<'a> {
    highest: &'a Submission,
    first: &'a Submission,
    latest: &'a Submission,
    attempt_count: usize,
}

impl<'a> ParticipantMetrics<'a> {
    fn pick(&self, criterion: LeaderboardCriterion) -> &'a Submission {
        match criterion {
            LeaderboardCriterion::Highest => self.highest,
            LeaderboardCriterion::First => self.first,
            LeaderboardCriterion::Latest => self.latest,
        }
    }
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

fn tie_key(m: &ParticipantMetrics<'_>, order: &[LeaderboardCriterion]) -> (i64, i64, i64, u64, i64) {
    let p0 = m.pick(order[0]);
    let p1 = m.pick(order[1]);
    let p2 = m.pick(order[2]);
    (
        p0.effective_score_centi(),
        p1.effective_score_centi(),
        p2.effective_score_centi(),
        p0.effective_duration_ms() / 1000,
        p0.effective_submitted_at_ms() / 1000,
    )
}

fn compare_participants(
    a: &ParticipantMetrics<'_>,
    b: &ParticipantMetrics<'_>,
    order: &[LeaderboardCriterion],
    tie_breaker: LeaderboardTieBreaker,
) -> Ordering {
    // Multi-tier priority score DESC: #1 -> #2 -> #3
    for &crit in order.iter().take(3) {
        let ord = b
            .pick(crit)
            .effective_score_centi()
            .cmp(&a.pick(crit).effective_score_centi());
        if ord != Ordering::Equal {
            return ord;
        }
    }

    // If all 3 metric scores tie, break ties using priority #1 attempt in integer seconds
    let pa = a.pick(order[0]);
    let pb = b.pick(order[0]);
    let dur_ord = (pa.effective_duration_ms() / 1000).cmp(&(pb.effective_duration_ms() / 1000));
    let sub_ord =
        (pa.effective_submitted_at_ms() / 1000).cmp(&(pb.effective_submitted_at_ms() / 1000));

    let primary_tie = match tie_breaker {
        LeaderboardTieBreaker::DurationAsc => dur_ord.then(sub_ord),
        LeaderboardTieBreaker::SubmittedAsc => sub_ord.then(dur_ord),
    };
    // Deterministic final tie-breaker (does NOT change competition rank, which uses integer-second `tie_key`)
    primary_tie
        .then_with(|| pa.effective_duration_ms().cmp(&pb.effective_duration_ms()))
        .then_with(|| pa.effective_submitted_at_ms().cmp(&pb.effective_submitted_at_ms()))
        .then_with(|| pa.id.cmp(&pb.id))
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

/// Legacy single-mode entry point backed directly by `build_azota_leaderboard_v2`.
#[allow(dead_code)]
pub fn build_azota_leaderboard(
    submissions: &[Submission],
    mode: LeaderboardMode,
    class_filter: Option<&str>,
    search_query: Option<&str>,
    viewer_user_id: Option<&str>,
) -> AzotaLeaderboardResponse {
    let cfg = LeaderboardConfig::from_legacy(mode, true);
    build_azota_leaderboard_v2(submissions, &cfg, class_filter, search_query, viewer_user_id)
}

/// Authoritative Backend Leaderboard v2.6:
/// - Computes ALL 3 metrics (`highest`, `first`, `latest`) for every participant simultaneously
/// - Multi-tier sort by teacher-configured `priority_order` (#1 -> #2 -> #3)
/// - Tie-breaker on priority #1 attempt (`duration_asc` or `submitted_asc`, integer seconds)
/// - Competition Ranking (1, 2, 2, 4) applied globally BEFORE display filters
pub fn build_azota_leaderboard_v2(
    submissions: &[Submission],
    config: &LeaderboardConfig,
    class_filter: Option<&str>,
    search_query: Option<&str>,
    viewer_user_id: Option<&str>,
) -> AzotaLeaderboardResponse {
    build_azota_leaderboard_v3(
        submissions,
        config,
        class_filter,
        search_query,
        viewer_user_id,
        None,
        None,
        None,
    )
}

/// Authoritative Backend Leaderboard v3:
/// - Computes ALL 3 metrics (`highest`, `first`, `latest`) for every participant simultaneously
/// - Multi-tier sort by teacher-configured `priority_order` (#1 -> #2 -> #3)
/// - Tie-breaker on priority #1 attempt (`duration_asc` or `submitted_asc`, integer seconds)
/// - Competition Ranking (1, 2, 2, 4) applied globally BEFORE display filters
/// - Supports guest viewer identification (`is_guest`, `is_viewer`) & cursor-based pagination
#[allow(clippy::too_many_arguments)]
pub fn build_azota_leaderboard_v3(
    submissions: &[Submission],
    config: &LeaderboardConfig,
    class_filter: Option<&str>,
    search_query: Option<&str>,
    viewer_user_id: Option<&str>,
    viewer_guest_sid: Option<&str>,
    cursor: Option<&str>,
    limit: Option<usize>,
) -> AzotaLeaderboardResponse {
    let normalized = config.clone().normalized();
    let order = &normalized.priority_order;

    // Collect available classes across all eligible submissions
    let mut classes_set: Vec<String> = submissions
        .iter()
        .map(|s| s.class_name.trim().to_string())
        .filter(|c| !c.is_empty())
        .collect();
    classes_set.sort();
    classes_set.dedup();

    // Group attempts per participant and compute all 3 metrics
    let mut grouped: HashMap<String, Vec<&Submission>> = HashMap::new();
    for s in submissions {
        grouped.entry(participant_key(s)).or_default().push(s);
    }

    let mut participants: Vec<ParticipantMetrics<'_>> = grouped
        .into_values()
        .filter_map(|attempts| {
            let first_item = *attempts.first()?;
            let attempt_count = attempts.len();

            let mut highest = first_item;
            let mut first = first_item;
            let mut latest = first_item;

            for &s in attempts.iter().skip(1) {
                if compare_attempts_best_first(s, highest) == Ordering::Less {
                    highest = s;
                }
                let s_sub = s.effective_submitted_at_ms();
                if s_sub < first.effective_submitted_at_ms()
                    || (s_sub == first.effective_submitted_at_ms() && s.id < first.id)
                {
                    first = s;
                }
                if s_sub > latest.effective_submitted_at_ms()
                    || (s_sub == latest.effective_submitted_at_ms() && s.id > latest.id)
                {
                    latest = s;
                }
            }

            Some(ParticipantMetrics {
                highest,
                first,
                latest,
                attempt_count,
            })
        })
        .collect();

    // Sort globally BEFORE assigning competition ranks (so class/search filters keep true rank)
    participants.sort_by(|a, b| compare_participants(a, b, order, normalized.tie_breaker));

    let mut ranked: Vec<AzotaLeaderboardEntry> = Vec::with_capacity(participants.len());
    let mut prev_key: Option<(i64, i64, i64, u64, i64)> = None;
    let mut prev_rank: usize = 0;

    for (idx, pm) in participants.iter().enumerate() {
        let key = tie_key(pm, order);
        let rank = if prev_key == Some(key) {
            prev_rank
        } else {
            idx + 1
        };
        prev_key = Some(key);
        prev_rank = rank;

        let primary = pm.pick(order[0]);
        let score_centi = primary.effective_score_centi();
        let max_centi = primary.max_score_centi.unwrap_or(1000);
        let duration_ms = primary.effective_duration_ms();
        let submitted_at_ms = primary.effective_submitted_at_ms();
        let is_viewer = viewer_user_id
            .zip(primary.student_id.as_deref())
            .map(|(v, sid)| v == sid)
            .unwrap_or(false)
            || viewer_guest_sid
                .zip(primary.guest_session_id.as_deref())
                .map(|(vg, gsid)| vg == gsid)
                .unwrap_or(false);
        let is_guest = primary
            .student_id
            .as_deref()
            .map(|s| s.trim().is_empty())
            .unwrap_or(true);

        let highest_centi = pm.highest.effective_score_centi();
        let first_centi = pm.first.effective_score_centi();
        let latest_centi = pm.latest.effective_score_centi();

        ranked.push(AzotaLeaderboardEntry {
            rank,
            submission_id: primary.id.clone(),
            student_id: primary.student_id.clone(),
            name: primary.student_name.clone(),
            class_name: primary.class_name.clone(),
            total_score_centi: score_centi,
            max_score_centi: max_centi,
            score: centi_to_points(score_centi),
            correct_count: primary.correct_count,
            total_questions: primary.total_questions,
            duration_ms,
            time_spent_seconds: duration_ms / 1000,
            submitted_at_ms,
            submitted_at: primary.submitted_at.clone(),
            tab_switch_count: primary.tab_switch_count,
            is_late: primary.is_late,
            status: primary.status,
            sub_exam_code: primary.sub_exam_code.clone(),
            is_viewer,
            is_guest,
            highest_score: centi_to_points(highest_centi),
            highest_score_centi: highest_centi,
            highest_duration_seconds: pm.highest.effective_duration_ms() / 1000,
            highest_submitted_at: pm.highest.submitted_at.clone(),
            first_score: centi_to_points(first_centi),
            first_score_centi: first_centi,
            first_duration_seconds: pm.first.effective_duration_ms() / 1000,
            first_submitted_at: pm.first.submitted_at.clone(),
            latest_score: centi_to_points(latest_centi),
            latest_score_centi: latest_centi,
            latest_duration_seconds: pm.latest.effective_duration_ms() / 1000,
            latest_submitted_at: pm.latest.submitted_at.clone(),
            attempt_count: pm.attempt_count,
        });
    }

    let viewer_rank = ranked.iter().find(|e| e.is_viewer).map(|e| e.rank);
    let total_participants = ranked.len();

    // Apply display filters AFTER ranking so a student's true rank stays intact
    let class_f = class_filter
        .map(|c| c.trim().to_lowercase())
        .filter(|c| !c.is_empty());
    let search_f = search_query
        .map(|q| q.trim().to_lowercase())
        .filter(|q| !q.is_empty());

    let filtered: Vec<AzotaLeaderboardEntry> = ranked
        .into_iter()
        .filter(|e| {
            if let Some(ref cf) = class_f {
                if e.class_name.trim().to_lowercase() != *cf {
                    return false;
                }
            }
            if let Some(ref sf) = search_f {
                if !e.name.to_lowercase().contains(sf) && !e.class_name.to_lowercase().contains(sf) {
                    return false;
                }
            }
            true
        })
        .collect();

    let total_filtered = filtered.len();
    let offset = cursor
        .and_then(|c| c.trim().parse::<usize>().ok())
        .unwrap_or(0)
        .min(total_filtered);

    let (paged_entries, next_cursor, has_more) = match limit.filter(|&l| l > 0) {
        Some(lim) => {
            let end = (offset + lim).min(total_filtered);
            let slice = filtered[offset..end].to_vec();
            let more = end < total_filtered;
            let next = if more { Some(end.to_string()) } else { None };
            (slice, next, more)
        }
        None => {
            if offset > 0 {
                (filtered[offset..].to_vec(), None, false)
            } else {
                (filtered, None, false)
            }
        }
    };

    AzotaLeaderboardResponse {
        mode: normalized.primary_as_legacy_mode(),
        enabled: normalized.enabled,
        priority_order: normalized.priority_order,
        tie_breaker: normalized.tie_breaker,
        total_participants,
        viewer_rank,
        entries: paged_entries,
        available_classes: classes_set,
        next_cursor,
        has_more,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{ExamMode, GradedBy};

    fn make_sub(
        id: &str,
        uid: Option<&str>,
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
            student_id: uid.map(|x| x.into()),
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
            submitted_at: format!("2026-12-01T08:{:02}:00Z", ((submitted_at_ms / 60_000) % 60).max(0)),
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
            question_ids: vec![],
            total_score_snapshot: None,
            section_scores: vec![],
            question_results: vec![],
            cheat_logs: vec![],
        }
    }

    #[test]
    fn competition_ranking_1_2_2_4_and_tie_breakers() {
        let subs = vec![
            make_sub("s1", Some("u1"), "An", "12A1", 950, 120_100, 1_000_200),
            make_sub("s2", Some("u2"), "Bình", "12A1", 900, 150_100, 2_000_100),
            make_sub("s3", Some("u3"), "Chi", "12A2", 900, 150_900, 2_000_800),
            make_sub("s4", Some("u4"), "Dũng", "12A2", 900, 151_000, 2_000_100),
            make_sub("s5", Some("u5"), "Em", "12A1", 900, 151_000, 2_002_000),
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

        let filtered =
            build_azota_leaderboard(&subs, LeaderboardMode::BestAttempt, Some("12A2"), None, None);
        assert_eq!(filtered.entries.len(), 2);
        assert_eq!(filtered.entries[0].name, "Chi");
        assert_eq!(filtered.entries[0].rank, 2);
        assert_eq!(filtered.entries[1].name, "Dũng");
        assert_eq!(filtered.entries[1].rank, 4);
    }

    #[test]
    fn leaderboard_modes_best_first_latest() {
        let subs = vec![
            make_sub("a1", Some("u1"), "An", "12A1", 700, 300_000, 1_000_000),
            make_sub("a2", Some("u1"), "An", "12A1", 950, 280_000, 2_000_000),
            make_sub("a3", Some("u1"), "An", "12A1", 800, 250_000, 3_000_000),
        ];

        let best = build_azota_leaderboard(&subs, LeaderboardMode::BestAttempt, None, None, None);
        assert_eq!(best.entries[0].submission_id, "a2");
        assert_eq!(best.entries[0].highest_score, 9.5);
        assert_eq!(best.entries[0].first_score, 7.0);
        assert_eq!(best.entries[0].latest_score, 8.0);
        assert_eq!(best.entries[0].attempt_count, 3);

        let first = build_azota_leaderboard(&subs, LeaderboardMode::FirstAttempt, None, None, None);
        assert_eq!(first.entries[0].submission_id, "a1");

        let latest =
            build_azota_leaderboard(&subs, LeaderboardMode::LatestAttempt, None, None, None);
        assert_eq!(latest.entries[0].submission_id, "a3");
    }

    #[test]
    fn multi_tier_priority_order_and_tie_breaker_switch() {
        // Both An and Bình have highest = 9.0, so priority #2 decides when highest is #1!
        let subs = vec![
            // An: first=6.0, highest=9.0 (200s, t=2000s), latest=8.0
            make_sub("a1", Some("u1"), "An", "12A1", 600, 300_000, 1_000_000),
            make_sub("a2", Some("u1"), "An", "12A1", 900, 200_000, 2_000_000),
            make_sub("a3", Some("u1"), "An", "12A1", 800, 210_000, 3_000_000),
            // Bình: first=7.5, highest=9.0 (260s, t=1500s), latest=7.0
            make_sub("b1", Some("u2"), "Bình", "12A1", 750, 290_000, 1_100_000),
            make_sub("b2", Some("u2"), "Bình", "12A1", 900, 260_000, 1_500_000),
            make_sub("b3", Some("u2"), "Bình", "12A1", 700, 270_000, 2_900_000),
        ];

        // highest -> first -> latest: both highest=9.0, Bình first=7.5 > An first=6.0 => Bình #1
        let cfg_hf = LeaderboardConfig {
            enabled: true,
            priority_order: vec![
                LeaderboardCriterion::Highest,
                LeaderboardCriterion::First,
                LeaderboardCriterion::Latest,
            ],
            tie_breaker: LeaderboardTieBreaker::DurationAsc,
        };
        let r1 = build_azota_leaderboard_v2(&subs, &cfg_hf, None, None, None);
        assert_eq!(r1.entries[0].name, "Bình");
        assert_eq!(r1.entries[1].name, "An");

        // highest -> latest -> first: both highest=9.0, An latest=8.0 > Bình latest=7.0 => An #1
        let cfg_hl = LeaderboardConfig {
            enabled: true,
            priority_order: vec![
                LeaderboardCriterion::Highest,
                LeaderboardCriterion::Latest,
                LeaderboardCriterion::First,
            ],
            tie_breaker: LeaderboardTieBreaker::DurationAsc,
        };
        let r2 = build_azota_leaderboard_v2(&subs, &cfg_hl, None, None, None);
        assert_eq!(r2.entries[0].name, "An");
        assert_eq!(r2.entries[1].name, "Bình");

        // All 3 metrics tied: test DurationAsc vs SubmittedAsc
        let tied = vec![
            make_sub("x1", Some("ux"), "Xuân", "12A1", 850, 100_000, 5_000_000), // faster, later submit
            make_sub("y1", Some("uy"), "Yến", "12A1", 850, 200_000, 1_000_000),  // slower, earlier submit
        ];
        let dur_lb = build_azota_leaderboard_v2(&tied, &cfg_hf, None, None, None);
        assert_eq!(dur_lb.entries[0].name, "Xuân");

        let sub_cfg = LeaderboardConfig {
            tie_breaker: LeaderboardTieBreaker::SubmittedAsc,
            ..cfg_hf
        };
        let sub_lb = build_azota_leaderboard_v2(&tied, &sub_cfg, None, None, None);
        assert_eq!(sub_lb.entries[0].name, "Yến");
    }

    #[test]
    fn guest_grouping_uses_name_and_class_and_legacy_fallback_maps_priority() {
        let subs = vec![
            make_sub("g1", None, "Nguyễn Văn A", "10A1", 500, 120_000, 1_000_000),
            make_sub("g2", None, "nguyễn văn a", "10a1", 800, 110_000, 2_000_000),
        ];
        let cfg = LeaderboardConfig::from_legacy(LeaderboardMode::FirstAttempt, true);
        assert_eq!(
            cfg.priority_order,
            vec![
                LeaderboardCriterion::First,
                LeaderboardCriterion::Highest,
                LeaderboardCriterion::Latest
            ]
        );
        let lb = build_azota_leaderboard_v2(&subs, &cfg, None, None, None);
        assert_eq!(lb.entries.len(), 1);
        assert_eq!(lb.entries[0].first_score, 5.0);
        assert_eq!(lb.entries[0].highest_score, 8.0);
        assert_eq!(lb.entries[0].latest_score, 8.0);
        assert_eq!(lb.entries[0].score, 5.0); // primary = first
    }

    #[test]
    fn normalize_deduplicates_priority_order() {
        let cfg = LeaderboardConfig {
            enabled: true,
            priority_order: vec![LeaderboardCriterion::Latest, LeaderboardCriterion::Latest],
            tie_breaker: LeaderboardTieBreaker::DurationAsc,
        }
        .normalized();
        assert_eq!(
            cfg.priority_order,
            vec![
                LeaderboardCriterion::Latest,
                LeaderboardCriterion::Highest,
                LeaderboardCriterion::First
            ]
        );
    }

    #[test]
    fn v3_leaderboard_handles_1_2_2_4_ties_guest_flags_and_cursor_pagination() {
        let mut g_sub = make_sub("s-g", None, "Khách Minh", "12A1", 900, 120_000, 1_200_000);
        g_sub.guest_session_id = Some("gs_demo_1".into());
        let subs = vec![
            make_sub("s-1", Some("u1"), "An", "12A1", 1000, 100_000, 1_000_000),   // rank 1
            make_sub("s-2", Some("u2"), "Bình", "12A1", 900, 120_000, 1_200_000), // rank 2 (exact tie with Guest!)
            g_sub,                                                                 // rank 2 (exact tie: 9.0, 120s, 1_200_000)
            make_sub("s-4", Some("u4"), "Dũng", "12A2", 800, 90_000, 1_300_000),  // rank 4 (skips 3 -> 1-2-2-4!)
        ];
        let cfg = LeaderboardConfig::default();

        // Page 1 (limit 2) with viewer_guest_sid = "gs_demo_1"
        let page1 = build_azota_leaderboard_v3(&subs, &cfg, None, None, None, Some("gs_demo_1"), None, Some(2));
        assert_eq!(page1.total_participants, 4);
        assert_eq!(page1.entries.len(), 2);
        assert!(page1.has_more);
        assert_eq!(page1.next_cursor.as_deref(), Some("2"));
        assert_eq!(page1.entries[0].rank, 1);
        assert_eq!(page1.entries[1].rank, 2);
        assert_eq!(page1.viewer_rank, Some(2));

        // Page 2 (cursor "2", limit 2)
        let page2 = build_azota_leaderboard_v3(&subs, &cfg, None, None, None, Some("gs_demo_1"), page1.next_cursor.as_deref(), Some(2));
        assert_eq!(page2.entries.len(), 2);
        assert!(!page2.has_more);
        assert!(page2.next_cursor.is_none());
        assert_eq!(page2.entries[0].rank, 2);
        assert!(page2.entries[0].is_guest);
        assert_eq!(page2.entries[1].rank, 4);
        assert!(!page2.entries[1].is_guest);
    }
}
