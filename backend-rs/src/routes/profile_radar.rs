//! Phase 5 Backend Hooks:
//! - Interactive 2D/3D Lab Progress & Micro-Quiz MLC Reward (`POST /api/library/progress`)
//! - Knowledge Radar & "Hôm nay nên ôn gì" Recommendations (`GET /api/analytics/knowledge-radar`)
//! - Public User Profile Card & 180-day Activity Heatmap (`GET /api/users/{id}/public-profile`)
//! - Persistent Dashboard Widget Layout (`PUT /api/auth/dashboard-layout`)

use crate::auth::AuthUser;
use crate::economy_tx::{run_mlc_transaction, MlcTxSpec};
use crate::error::{AppError, AppResult};
use crate::models::{now_iso, FocusSession, MistakeNotebookEntry, Submission, User};
use crate::models_v3::{LabProgressDoc, UserWalletDoc};
use crate::routes::quests::record_quest_action;
use crate::state::AppState;
use axum::extract::{Path, State};
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{BTreeMap, HashMap};
use uuid::Uuid;

// =========================================================================
// 1. LAB PROGRESS & MICRO-QUIZ COMPLETION (`POST /api/library/progress`)
// =========================================================================

#[derive(Deserialize)]
pub struct LabProgressRequest {
    pub lab_slug: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub completed_steps: Vec<usize>,
    #[serde(default)]
    pub quiz_passed: bool,
    #[serde(default)]
    pub quiz_score: u32,
}

/// `POST /api/library/progress` — Saves interactive lab experiment progress, awards 30 MLC once per lab on quiz pass, and tracks daily/weekly lab quests.
pub async fn save_lab_progress(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<LabProgressRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let slug = req.lab_slug.trim();
    if slug.is_empty() || slug.len() > 160 {
        return Err(AppError::validation(
            "INVALID_LAB_SLUG",
            "Mã mô phỏng không hợp lệ.",
        ));
    }

    let db = state.db.get().await?;
    let col = db.collection::<LabProgressDoc>("lab_progress");
    let existing = col
        .find_one(doc! { "user_id": &auth.user.id, "lab_slug": slug })
        .await?;

    let mut merged_steps = existing
        .as_ref()
        .map(|e| e.completed_steps.clone())
        .unwrap_or_default();
    for s in req.completed_steps {
        if !merged_steps.contains(&s) && merged_steps.len() < 32 {
            merged_steps.push(s);
        }
    }
    merged_steps.sort_unstable();

    let already_rewarded = existing.as_ref().map(|e| e.reward_claimed).unwrap_or(false);
    let now_quiz_passed = existing.as_ref().map(|e| e.quiz_passed).unwrap_or(false) || req.quiz_passed;
    let should_award = now_quiz_passed && !already_rewarded;
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    let progress_doc = LabProgressDoc {
        id: existing
            .as_ref()
            .map(|e| e.id.clone())
            .unwrap_or_else(|| Uuid::new_v4().to_string()),
        user_id: auth.user.id.clone(),
        lab_slug: slug.to_string(),
        subject: req.subject.trim().chars().take(64).collect(),
        completed_steps: merged_steps,
        quiz_passed: now_quiz_passed,
        quiz_score: existing
            .as_ref()
            .map(|e| e.quiz_score.max(req.quiz_score))
            .unwrap_or(req.quiz_score),
        reward_claimed: already_rewarded || should_award,
        updated_at: now,
        updated_at_ms: now_ms,
    };

    col.replace_one(
        doc! { "user_id": &auth.user.id, "lab_slug": slug },
        &progress_doc,
    )
    .upsert(true)
    .await?;

    let mut mlc_awarded = 0i64;
    let mut wallet_opt = None;
    if should_award {
        let outcome = run_mlc_transaction(
            &db,
            MlcTxSpec {
                user_id: auth.user.id.clone(),
                idempotency_key: format!("lab_complete:{}:{}", auth.user.id, slug),
                kind: "lab_complete".to_string(),
                delta_mlc: 30,
                delta_exp: 40,
                metadata: json!({ "lab_slug": slug, "subject": progress_doc.subject }),
                ..Default::default()
            },
        )
        .await?;
        if !outcome.duplicate {
            mlc_awarded = 30;
        }
        wallet_opt = Some(outcome.wallet);
    }

    // Increment daily/weekly lab quest progress
    let _ = record_quest_action(&db, &state.realtime, &auth.user.id, "lab_run", 1).await;

    Ok(Json(json!({
        "ok": true,
        "progress": progress_doc,
        "mlc_awarded": mlc_awarded,
        "wallet": wallet_opt,
    })))
}

// =========================================================================
// 2. KNOWLEDGE RADAR & "HÔM NAY NÊN ÔN GÌ" (`GET /api/analytics/knowledge-radar`)
// =========================================================================

#[derive(Debug, Clone, Serialize)]
pub struct SubjectMasteryAxis {
    pub subject: String,
    pub mastery_percent: f64,
    pub attempts: usize,
    pub exam_attempts: usize,
    pub mistake_count: usize,
    pub due_mistakes: usize,
    pub completed_labs: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct WeakTopicRecommendation {
    pub subject: String,
    pub topic: String,
    pub reason: String,
    pub mistake_count: usize,
    pub due_now: usize,
    pub priority: String, // "high" | "medium" | "low"
    pub recommended_action: String,
    pub lab_query: String,
    pub lab_search_query: String,
    pub lab_url: String,
}

fn percent_encode_query(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// Pure Knowledge Radar & recommendation builder (unit-tested!).
pub fn compute_knowledge_radar(
    submissions: &[Submission],
    mistakes: &[MistakeNotebookEntry],
    lab_progress: &[LabProgressDoc],
    now_ms: i64,
) -> (Vec<SubjectMasteryAxis>, Vec<WeakTopicRecommendation>) {
    const CANONICAL_SUBJECTS: &[&str] = &[
        "Toán học",
        "Vật lí",
        "Hóa học",
        "Sinh học",
        "Tin học",
        "Lịch sử",
        "Địa lí",
        "Ngữ văn",
        "Tiếng Anh",
    ];

    let norm_subject = |raw: &str| -> String {
        let low = raw.trim().to_lowercase();
        if low.contains("toán") || low.contains("toan") {
            "Toán học".to_string()
        } else if low.contains("vật l") || low.contains("vat l") {
            "Vật lí".to_string()
        } else if low.contains("hóa") || low.contains("hoa") {
            "Hóa học".to_string()
        } else if low.contains("sinh") {
            "Sinh học".to_string()
        } else if low.contains("tin") {
            "Tin học".to_string()
        } else if low.contains("sử") || low.contains("su") {
            "Lịch sử".to_string()
        } else if low.contains("địa") || low.contains("dia") {
            "Địa lí".to_string()
        } else if low.contains("văn") || low.contains("van") {
            "Ngữ văn".to_string()
        } else if low.contains("anh") || low.contains("english") {
            "Tiếng Anh".to_string()
        } else if raw.trim().is_empty() {
            "Tổng hợp".to_string()
        } else {
            raw.trim().to_string()
        }
    };

    let mut sub_scores: HashMap<String, Vec<f64>> = HashMap::new();
    for s in submissions {
        let subj = norm_subject(&s.subject);
        let pct = match (s.total_score_centi, s.max_score_centi) {
            (Some(sc), Some(mc)) if mc > 0 => (sc as f64 / mc as f64) * 100.0,
            _ => (s.score.clamp(0.0, 10.0) / 10.0) * 100.0,
        };
        sub_scores.entry(subj).or_default().push(pct.clamp(0.0, 100.0));
    }

    let mut mistake_counts: HashMap<String, (usize, usize)> = HashMap::new();
    let mut topic_buckets: HashMap<(String, String), (usize, usize)> = HashMap::new();
    for m in mistakes {
        if m.mastered {
            continue;
        }
        let subj = norm_subject(&m.subject);
        let is_due = m.next_review_at_ms <= now_ms;
        let entry = mistake_counts.entry(subj.clone()).or_insert((0, 0));
        entry.0 += 1;
        if is_due {
            entry.1 += 1;
        }
        let topic = if !m.topic_tag.trim().is_empty() {
            m.topic_tag.trim().to_string()
        } else if !m.chapter.trim().is_empty() {
            m.chapter.trim().to_string()
        } else {
            "Kiến thức trọng tâm".to_string()
        };
        let tb = topic_buckets.entry((subj, topic)).or_insert((0, 0));
        tb.0 += 1;
        if is_due {
            tb.1 += 1;
        }
    }

    let mut lab_counts: HashMap<String, usize> = HashMap::new();
    for lp in lab_progress {
        if lp.quiz_passed || !lp.completed_steps.is_empty() {
            let subj = norm_subject(&lp.subject);
            *lab_counts.entry(subj).or_insert(0) += 1;
        }
    }

    let mut axes = Vec::with_capacity(CANONICAL_SUBJECTS.len());
    for &subj in CANONICAL_SUBJECTS {
        let scores = sub_scores.get(subj);
        let exam_attempts = scores.map(|v| v.len()).unwrap_or(0);
        let (m_cnt, m_due) = mistake_counts.get(subj).copied().unwrap_or((0, 0));
        let completed_labs = lab_counts.get(subj).copied().unwrap_or(0);

        let base = if let Some(v) = scores.filter(|v| !v.is_empty()) {
            v.iter().sum::<f64>() / v.len() as f64
        } else if completed_labs > 0 {
            (40.0 + (completed_labs as f64 * 8.0)).min(85.0)
        } else {
            0.0
        };
        let penalty = (m_due as f64 * 4.0).min(25.0);
        let bonus = (completed_labs as f64 * 2.5).min(12.0);
        let mastery = if exam_attempts == 0 && completed_labs == 0 && m_cnt == 0 {
            0.0
        } else {
            ((base - penalty + bonus).clamp(5.0, 100.0) * 10.0).round() / 10.0
        };

        axes.push(SubjectMasteryAxis {
            subject: subj.to_string(),
            mastery_percent: mastery,
            attempts: exam_attempts,
            exam_attempts,
            mistake_count: m_cnt,
            due_mistakes: m_due,
            completed_labs,
        });
    }

    let mut recs: Vec<WeakTopicRecommendation> = topic_buckets
        .into_iter()
        .map(|((subject, topic), (cnt, due))| {
            let priority = if due >= 2 || cnt >= 4 {
                "high"
            } else if due >= 1 || cnt >= 2 {
                "medium"
            } else {
                "low"
            };
            let action = format!(
                "Ôn lại {cnt} câu sai chuyên đề \"{topic}\" ({due} câu đến hạn FSRS) và chạy mô phỏng tương tác."
            );
            let lab_q = format!("{subject} {topic}");
            let lab_url = format!(
                "/library?subject={}&q={}",
                percent_encode_query(&subject),
                percent_encode_query(&topic)
            );
            WeakTopicRecommendation {
                reason: action.clone(),
                recommended_action: action,
                lab_query: lab_q.clone(),
                lab_search_query: lab_q,
                lab_url,
                subject,
                topic,
                mistake_count: cnt,
                due_now: due,
                priority: priority.to_string(),
            }
        })
        .collect();
    recs.sort_by(|a, b| {
        b.due_now
            .cmp(&a.due_now)
            .then_with(|| b.mistake_count.cmp(&a.mistake_count))
            .then_with(|| a.subject.cmp(&b.subject))
    });
    recs.truncate(8);

    (axes, recs)
}

/// `GET /api/analytics/knowledge-radar`
pub async fn get_knowledge_radar(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let now_ms = chrono::Utc::now().timestamp_millis();

    let (subs, raw_mistakes, labs) = tokio::try_join!(
        async {
            let cur = db
                .collection::<Submission>("submissions")
                .find(doc! { "student_id": &auth.user.id })
                .projection(doc! { "question_results": 0, "answers": 0, "cheat_logs": 0 })
                .sort(doc! { "submitted_at_ms": -1 })
                .limit(200)
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            let cur = db
                .collection::<mongodb::bson::Document>("mistake_notebook")
                .find(doc! { "user_id": &auth.user.id, "mastered": false })
                .limit(300)
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            let cur = db
                .collection::<LabProgressDoc>("lab_progress")
                .find(doc! { "user_id": &auth.user.id })
                .limit(500)
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        }
    )?;

    let mistakes: Vec<MistakeNotebookEntry> = raw_mistakes
        .into_iter()
        .filter_map(|d| mongodb::bson::from_document::<MistakeNotebookEntry>(d).ok())
        .collect();

    let (radar, recommendations) = compute_knowledge_radar(&subs, &mistakes, &labs, now_ms);
    let total_due = mistakes
        .iter()
        .filter(|m| !m.mastered && m.next_review_at_ms <= now_ms)
        .count();
    let active_axes: Vec<f64> = radar
        .iter()
        .filter(|a| a.mastery_percent > 0.0)
        .map(|a| a.mastery_percent)
        .collect();
    let overall_mastery = if active_axes.is_empty() {
        0.0
    } else {
        ((active_axes.iter().sum::<f64>() / active_axes.len() as f64) * 10.0).round() / 10.0
    };

    Ok(Json(json!({
        "axes": radar,
        "radar": radar,
        "recommendations": recommendations,
        "due_mistakes_count": total_due,
        "total_due_mistakes": total_due,
        "overall_mastery_percent": overall_mastery,
        "completed_labs_count": labs.iter().filter(|l| l.quiz_passed).count(),
        "total_exams_taken": subs.len(),
    })))
}

// =========================================================================
// 3. PUBLIC PROFILE CARD & 180-DAY HEATMAP (`GET /api/users/{id}/public-profile`)
// =========================================================================

/// `GET /api/users/{id}/public-profile`
pub async fn get_public_profile(
    State(state): State<AppState>,
    Path(user_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let uid = user_id.trim();
    let user = db
        .collection::<User>("users")
        .find_one(doc! { "id": uid })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy hồ sơ người dùng."))?;

    let (wallet_opt, subs, focus_sessions, labs, mastered_mistakes) = tokio::try_join!(
        async {
            db.collection::<UserWalletDoc>("user_wallets")
                .find_one(doc! { "user_id": uid })
                .await
                .map_err(AppError::from)
        },
        async {
            let cur = db
                .collection::<Submission>("submissions")
                .find(doc! { "student_id": uid })
                .projection(doc! { "question_results": 0, "answers": 0, "cheat_logs": 0 })
                .sort(doc! { "submitted_at_ms": -1 })
                .limit(300)
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            let cur = db
                .collection::<FocusSession>("focus_sessions")
                .find(doc! { "user_id": uid })
                .sort(doc! { "started_at": -1 })
                .limit(300)
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            let cur = db
                .collection::<LabProgressDoc>("lab_progress")
                .find(doc! { "user_id": uid })
                .limit(500)
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            db.collection::<mongodb::bson::Document>("mistake_notebook")
                .count_documents(doc! { "user_id": uid, "mastered": true })
                .await
                .map_err(AppError::from)
        }
    )?;

    // Build 180-day activity heatmap keyed by YYYY-MM-DD
    let mut heatmap: BTreeMap<String, u32> = BTreeMap::new();
    let bump = |map: &mut BTreeMap<String, u32>, iso: &str, pts: u32| {
        if iso.len() >= 10 {
            let day = &iso[..10];
            *map.entry(day.to_string()).or_insert(0) += pts;
        }
    };
    for s in &subs {
        bump(&mut heatmap, &s.submitted_at, 2);
    }
    for f in &focus_sessions {
        bump(&mut heatmap, &f.started_at, 1);
    }
    for l in &labs {
        bump(&mut heatmap, &l.updated_at, 1);
    }

    let heatmap_points: Vec<serde_json::Value> = heatmap
        .into_iter()
        .rev()
        .take(180)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .map(|(date, count)| {
            let level = match count {
                0 => 0,
                1..=2 => 1,
                3..=5 => 2,
                6..=9 => 3,
                _ => 4,
            };
            json!({ "date": date, "count": count, "level": level })
        })
        .collect();

    let total_focus_minutes: u64 = focus_sessions
        .iter()
        .map(|f| f.effective_focus_seconds / 60)
        .sum();
    let labs_completed = labs.iter().filter(|l| l.quiz_passed).count();
    let xp = wallet_opt
        .as_ref()
        .map(|w| w.exp.max(w.total_earned.max(0) as u64))
        .unwrap_or(0);
    let level = (xp / 250) + 1;
    let equipped = wallet_opt
        .as_ref()
        .map(|w| w.equipped.clone())
        .unwrap_or_default();

    Ok(Json(json!({
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "role": user.role,
        "education_level": user.education_level,
        "grade_level": user.grade_level,
        "school_name": user.school_name,
        "online": state.realtime.is_online(&user.id),
        "level": level,
        "xp": xp,
        "exp": xp,
        "joined_at": user.created_at,
        "created_at": user.created_at,
        "equipped": equipped,
        "pet_state": wallet_opt.as_ref().and_then(|w| w.pet_state.as_ref()),
        "daily_streak": wallet_opt.as_ref().map(|w| w.daily_streak).unwrap_or(0),
        "total_exams_completed": subs.len(),
        "total_labs_completed": labs_completed,
        "total_mistakes_mastered": mastered_mistakes,
        "stats": {
            "exams_completed": subs.len(),
            "focus_minutes": total_focus_minutes,
            "labs_completed": labs_completed,
            "mistakes_mastered": mastered_mistakes,
            "owned_cosmetics": wallet_opt.as_ref().map(|w| w.owned_items.len()).unwrap_or(0),
        },
        "activity_heatmap": heatmap_points,
        "heatmap": heatmap_points,
    })))
}

// =========================================================================
// 4. DASHBOARD LAYOUT PERSISTENCE (`PUT /api/auth/dashboard-layout`)
// =========================================================================

#[derive(Deserialize)]
pub struct DashboardLayoutRequest {
    #[serde(default)]
    pub order: Vec<String>,
    #[serde(default)]
    pub hidden: Vec<String>,
    #[serde(default)]
    pub widgets: Vec<String>,
}

fn sanitize_widget_ids(raw_list: Vec<String>) -> Vec<String> {
    let mut clean: Vec<String> = Vec::new();
    for raw in raw_list.into_iter().take(20) {
        let t: String = raw
            .trim()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .take(48)
            .collect();
        if !t.is_empty() && !clean.contains(&t) {
            clean.push(t);
        }
    }
    clean
}

/// `PUT /api/auth/dashboard-layout` — Accepts both `{ order, hidden }` and `{ widgets }`.
pub async fn update_dashboard_layout(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<DashboardLayoutRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let raw_order = if !req.order.is_empty() {
        req.order
    } else {
        req.widgets
    };
    let clean_order = sanitize_widget_ids(raw_order);
    let clean_hidden = sanitize_widget_ids(req.hidden);

    let db = state.db.get().await?;
    db.collection::<User>("users")
        .update_one(
            doc! { "id": &auth.user.id },
            doc! {
                "$set": {
                    "dashboard_layout": &clean_order,
                    "dashboard_hidden_widgets": &clean_hidden,
                    "updated_at": now_iso(),
                }
            },
        )
        .await?;
    Ok(Json(json!({
        "ok": true,
        "layout": {
            "order": clean_order,
            "hidden": clean_hidden,
        },
        "dashboard_layout": clean_order,
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knowledge_radar_computes_9_subjects_and_prioritizes_due_weak_topics() {
        let now_ms = 2_000_000_i64;
        let mistakes = vec![
            MistakeNotebookEntry {
                subject: "Toán học".into(),
                topic_tag: "Tích phân".into(),
                next_review_at_ms: 1_000_000, // due!
                mastered: false,
                ..Default::default()
            },
            MistakeNotebookEntry {
                subject: "Toán học".into(),
                topic_tag: "Tích phân".into(),
                next_review_at_ms: 1_500_000, // due!
                mastered: false,
                ..Default::default()
            },
            MistakeNotebookEntry {
                subject: "Vật lý".into(), // variant spelling normalized to "Vật lí"
                topic_tag: "Dao động điều hòa".into(),
                next_review_at_ms: 5_000_000, // not due yet
                mastered: false,
                ..Default::default()
            },
        ];
        let labs = vec![LabProgressDoc {
            id: "lp1".into(),
            user_id: "u1".into(),
            lab_slug: "vat-li-con-lac".into(),
            subject: "Vật lí".into(),
            completed_steps: vec![0, 1, 2],
            quiz_passed: true,
            quiz_score: 100,
            reward_claimed: true,
            updated_at: now_iso(),
            updated_at_ms: now_ms,
        }];

        let (axes, recs) = compute_knowledge_radar(&[], &mistakes, &labs, now_ms);
        assert_eq!(axes.len(), 9);
        let phys = axes.iter().find(|a| a.subject == "Vật lí").unwrap();
        assert_eq!(phys.completed_labs, 1);
        assert_eq!(phys.mistake_count, 1);
        assert!(phys.mastery_percent > 0.0);

        assert_eq!(recs.len(), 2);
        assert_eq!(recs[0].subject, "Toán học");
        assert_eq!(recs[0].topic, "Tích phân");
        assert_eq!(recs[0].due_now, 2);
        assert_eq!(recs[0].priority, "high");
        assert!(recs[0].lab_url.starts_with("/library?subject="));
        assert!(!recs[0].reason.is_empty());

        let parsed_layout: DashboardLayoutRequest = serde_json::from_str(
            r#"{"order":["daily_pet","knowledge_radar"],"hidden":["mini_audio"]}"#,
        )
        .unwrap();
        assert_eq!(parsed_layout.order, vec!["daily_pet", "knowledge_radar"]);
        assert_eq!(parsed_layout.hidden, vec!["mini_audio"]);
    }
}
