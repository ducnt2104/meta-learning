//! Daily & Weekly Quest Engine with exact UTC+7 (Vietnam) reset boundaries
//! (`00:00 GMT+7` daily, Monday `00:00 GMT+7` weekly) and Daily Milestone Chests (25%/50%/75%/100%).

use crate::auth::AuthUser;
use crate::economy_tx::{run_mlc_transaction, MlcTxSpec};
use crate::error::{AppError, AppResult};
use crate::models::now_iso;
use crate::models_v3::UserQuestProgressDoc;
use crate::realtime::RealtimeEvent;
use crate::state::AppState;
use axum::extract::{Path, State};
use axum::Json;
use chrono::{Datelike, FixedOffset, TimeZone, Utc};
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct QuestDefinition {
    pub id: &'static str,
    pub cadence: &'static str, // "daily" | "weekly"
    pub title: &'static str,
    pub description: &'static str,
    pub action_key: &'static str,
    pub target: u32,
    pub reward_mlc: i64,
    pub reward_exp: u64,
    pub link: &'static str,
}

pub const QUEST_DEFINITIONS: &[QuestDefinition] = &[
    // Daily quests (6)
    QuestDefinition {
        id: "daily_checkin",
        cadence: "daily",
        title: "Điểm danh học tập",
        description: "Mở ứng dụng và điểm danh ngày mới để giữ chuỗi streak.",
        action_key: "checkin",
        target: 1,
        reward_mlc: 20,
        reward_exp: 25,
        link: "/shop",
    },
    QuestDefinition {
        id: "daily_exam_complete",
        cadence: "daily",
        title: "Hoàn thành 1 bài luyện tập / đề thi",
        description: "Nộp thành công ít nhất 1 đề luyện tập hoặc đề kiểm tra.",
        action_key: "exam_submit",
        target: 1,
        reward_mlc: 40,
        reward_exp: 60,
        link: "/join",
    },
    QuestDefinition {
        id: "daily_mistakes_3",
        cadence: "daily",
        title: "Chinh phục 3 câu trong Sổ tay câu sai",
        description: "Ôn lại và đánh giá ít nhất 3 câu hỏi sai theo lịch FSRS/SM-2.",
        action_key: "mistake_review",
        target: 3,
        reward_mlc: 45,
        reward_exp: 70,
        link: "/mistakes",
    },
    QuestDefinition {
        id: "daily_lab_run",
        cadence: "daily",
        title: "Thực hành 1 mô phỏng 2D/3D",
        description: "Mở và hoàn thành bước thí nghiệm trong Thư viện mô phỏng 2D/3D.",
        action_key: "lab_run",
        target: 1,
        reward_mlc: 35,
        reward_exp: 50,
        link: "/library",
    },
    QuestDefinition {
        id: "daily_pomodoro_25",
        cadence: "daily",
        title: "Hoàn thành 1 phiên Pomodoro 25 phút",
        description: "Tập trung học sâu liên tục 25 phút với đồng hồ tập trung.",
        action_key: "pomodoro_complete",
        target: 1,
        reward_mlc: 35,
        reward_exp: 50,
        link: "/learn",
    },
    QuestDefinition {
        id: "daily_social_interact",
        cadence: "daily",
        title: "Tương tác Cộng đồng / Lớp học",
        description: "Gửi 1 câu hỏi, phản hồi hoặc bài thảo luận trong Chat / Lớp học.",
        action_key: "social_interact",
        target: 1,
        reward_mlc: 25,
        reward_exp: 35,
        link: "/chat",
    },
    // Weekly quests (4)
    QuestDefinition {
        id: "weekly_exams_5",
        cadence: "weekly",
        title: "Luyện đề bền bỉ cả tuần",
        description: "Hoàn thành 5 đề thi hoặc bài luyện tập trong tuần này.",
        action_key: "exam_submit",
        target: 5,
        reward_mlc: 150,
        reward_exp: 220,
        link: "/join",
    },
    QuestDefinition {
        id: "weekly_mistakes_15",
        cadence: "weekly",
        title: "Bậc thầy sửa lỗi sai",
        description: "Ôn tập 15 lượt câu sai trong tuần này.",
        action_key: "mistake_review",
        target: 15,
        reward_mlc: 160,
        reward_exp: 240,
        link: "/mistakes",
    },
    QuestDefinition {
        id: "weekly_labs_5",
        cadence: "weekly",
        title: "Nhà thám hiểm phòng thí nghiệm",
        description: "Trải nghiệm 5 bài mô phỏng tương tác 2D/3D trong tuần.",
        action_key: "lab_run",
        target: 5,
        reward_mlc: 140,
        reward_exp: 200,
        link: "/library",
    },
    QuestDefinition {
        id: "weekly_pomodoro_5",
        cadence: "weekly",
        title: "Kỷ luật tập trung sâu",
        description: "Hoàn thành 5 phiên Pomodoro 25 phút trong tuần.",
        action_key: "pomodoro_complete",
        target: 5,
        reward_mlc: 140,
        reward_exp: 200,
        link: "/learn",
    },
];

pub const DAILY_MILESTONE_CHESTS: &[(u32, i64, u64)] = &[
    (25, 25, 30),
    (50, 45, 55),
    (75, 65, 80),
    (100, 120, 150),
];

/// Returns `(daily_period_key "YYYY-MM-DD", weekly_period_key "YYYY-Www", next_daily_reset_ms, next_weekly_reset_ms)` in exact UTC+7.
pub fn current_utc7_periods(now_ms: i64) -> (String, String, i64, i64) {
    let offset = FixedOffset::east_opt(7 * 3600).expect("UTC+7");
    let utc_dt = Utc
        .timestamp_millis_opt(now_ms)
        .single()
        .unwrap_or_else(Utc::now);
    let vn = utc_dt.with_timezone(&offset);

    let daily_key = vn.format("%Y-%m-%d").to_string();
    let iso_week = vn.iso_week();
    let weekly_key = format!("{:04}-W{:02}", iso_week.year(), iso_week.week());

    // Next midnight UTC+7
    let next_day = vn.date_naive().succ_opt().unwrap_or_else(|| vn.date_naive());
    let next_daily_dt = offset
        .from_local_datetime(&next_day.and_hms_opt(0, 0, 0).expect("midnight"))
        .single()
        .map(|d| d.timestamp_millis())
        .unwrap_or(now_ms + 86_400_000);

    // Next Monday 00:00 UTC+7
    let days_from_mon = vn.weekday().num_days_from_monday() as i64;
    let days_until_next_mon = 7 - days_from_mon;
    let next_mon = vn.date_naive() + chrono::Duration::days(days_until_next_mon);
    let next_weekly_dt = offset
        .from_local_datetime(&next_mon.and_hms_opt(0, 0, 0).expect("midnight"))
        .single()
        .map(|d| d.timestamp_millis())
        .unwrap_or(now_ms + 7 * 86_400_000);

    (daily_key, weekly_key, next_daily_dt, next_weekly_dt)
}

async fn get_or_init_period_doc(
    db: &mongodb::Database,
    user_id: &str,
    period_key: &str,
    cadence: &str,
) -> AppResult<UserQuestProgressDoc> {
    let col = db.collection::<UserQuestProgressDoc>("user_quests");
    if let Some(doc_item) = col
        .find_one(doc! { "user_id": user_id, "period_key": period_key })
        .await?
    {
        return Ok(doc_item);
    }
    let fresh = UserQuestProgressDoc {
        id: Uuid::new_v4().to_string(),
        user_id: user_id.to_string(),
        period_key: period_key.to_string(),
        cadence: cadence.to_string(),
        progress: HashMap::new(),
        claimed_quest_ids: Vec::new(),
        claimed_milestones: Vec::new(),
        updated_at: now_iso(),
        updated_at_ms: chrono::Utc::now().timestamp_millis(),
    };
    let _ = col.insert_one(&fresh).await;
    Ok(col
        .find_one(doc! { "user_id": user_id, "period_key": period_key })
        .await?
        .unwrap_or(fresh))
}

/// Reusable helper callable from any backend handler (exams, labs, mistakes, chat, checkin) to increment quest progress.
pub async fn record_quest_action(
    db: &mongodb::Database,
    realtime: &crate::realtime::RealtimeHub,
    user_id: &str,
    action_key: &str,
    delta: u32,
) -> AppResult<()> {
    if delta == 0 {
        return Ok(());
    }
    let now_ms = chrono::Utc::now().timestamp_millis();
    let (daily_key, weekly_key, _, _) = current_utc7_periods(now_ms);
    let col = db.collection::<UserQuestProgressDoc>("user_quests");
    let now = now_iso();

    for (pkey, cadence) in [(&daily_key, "daily"), (&weekly_key, "weekly")] {
        let _ = get_or_init_period_doc(db, user_id, pkey, cadence).await?;
        let mut inc_doc = doc! {};
        for def in QUEST_DEFINITIONS {
            if def.cadence == cadence && def.action_key == action_key {
                inc_doc.insert(format!("progress.{}", def.id), delta as i64);
            }
        }
        if !inc_doc.is_empty() {
            let _ = col
                .update_one(
                    doc! { "user_id": user_id, "period_key": pkey },
                    doc! {
                        "$inc": inc_doc,
                        "$set": { "updated_at": &now, "updated_at_ms": now_ms }
                    },
                )
                .await;
        }
    }

    realtime.push_user(
        user_id,
        RealtimeEvent::new(
            "quest:updated",
            None,
            json!({ "action_key": action_key, "delta": delta }),
        ),
    );
    Ok(())
}

fn build_quest_view(
    def: &QuestDefinition,
    doc_item: &UserQuestProgressDoc,
) -> serde_json::Value {
    let cur = doc_item
        .progress
        .get(def.id)
        .copied()
        .unwrap_or(0)
        .min(def.target);
    let claimed = doc_item.claimed_quest_ids.iter().any(|x| x == def.id);
    let completed = cur >= def.target;
    json!({
        "id": def.id,
        "kind": def.cadence,
        "cadence": def.cadence,
        "code": def.action_key,
        "action_key": def.action_key,
        "title": def.title,
        "description": def.description,
        "progress": cur,
        "target": def.target,
        "completed": completed,
        "claimed": claimed,
        "claimable": completed && !claimed,
        "reward_mlc": def.reward_mlc,
        "reward_exp": def.reward_exp,
        "action_link": def.link,
        "link": def.link,
    })
}

fn compute_daily_percent(daily_doc: &UserQuestProgressDoc) -> u32 {
    let daily_defs: Vec<&QuestDefinition> = QUEST_DEFINITIONS
        .iter()
        .filter(|d| d.cadence == "daily")
        .collect();
    if daily_defs.is_empty() {
        return 0;
    }
    let completed = daily_defs
        .iter()
        .filter(|d| daily_doc.progress.get(d.id).copied().unwrap_or(0) >= d.target)
        .count();
    ((completed * 100) / daily_defs.len()) as u32
}

/// `GET /api/quests`
pub async fn get_quests(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let now_ms = chrono::Utc::now().timestamp_millis();
    let (daily_key, weekly_key, next_daily_ms, next_weekly_ms) = current_utc7_periods(now_ms);

    let (daily_doc, weekly_doc) = tokio::try_join!(
        get_or_init_period_doc(&db, &auth.user.id, &daily_key, "daily"),
        get_or_init_period_doc(&db, &auth.user.id, &weekly_key, "weekly"),
    )?;

    let daily_quests: Vec<serde_json::Value> = QUEST_DEFINITIONS
        .iter()
        .filter(|d| d.cadence == "daily")
        .map(|d| build_quest_view(d, &daily_doc))
        .collect();
    let weekly_quests: Vec<serde_json::Value> = QUEST_DEFINITIONS
        .iter()
        .filter(|d| d.cadence == "weekly")
        .map(|d| build_quest_view(d, &weekly_doc))
        .collect();

    let daily_percent = compute_daily_percent(&daily_doc);
    let milestones: Vec<serde_json::Value> = DAILY_MILESTONE_CHESTS
        .iter()
        .map(|&(pct, mlc, exp)| {
            let claimed = daily_doc.claimed_milestones.contains(&pct);
            let unlocked = daily_percent >= pct;
            json!({
                "percent": pct,
                "reward_mlc": mlc,
                "reward_exp": exp,
                "unlocked": unlocked,
                "claimed": claimed,
                "claimable": unlocked && !claimed,
            })
        })
        .collect();

    Ok(Json(json!({
        "daily_period": daily_key,
        "weekly_period": weekly_key,
        "daily_reset_at_ms": next_daily_ms,
        "weekly_reset_at_ms": next_weekly_ms,
        "next_daily_reset_ms": next_daily_ms,
        "next_weekly_reset_ms": next_weekly_ms,
        "daily_progress_percent": daily_percent,
        "daily_percent": daily_percent,
        "daily": daily_quests,
        "weekly": weekly_quests,
        "achievements": [],
        "milestones": milestones,
    })))
}

#[derive(Deserialize)]
pub struct TrackQuestRequest {
    #[serde(alias = "code")]
    pub action_key: String,
    #[serde(default = "default_delta_1")]
    pub delta: u32,
}

fn default_delta_1() -> u32 {
    1
}

/// `POST /api/quests/track`
pub async fn track_quest(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TrackQuestRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let key = req.action_key.trim().to_ascii_lowercase();
    if !matches!(
        key.as_str(),
        "checkin"
            | "exam_submit"
            | "mistake_review"
            | "lab_run"
            | "pomodoro_complete"
            | "social_interact"
    ) {
        return Err(AppError::validation(
            "INVALID_QUEST_ACTION",
            "Hành động nhiệm vụ không hợp lệ.",
        ));
    }
    let db = state.db.get().await?;
    let delta = req.delta.clamp(1, 5);
    record_quest_action(&db, &state.realtime, &auth.user.id, &key, delta).await?;
    Ok(Json(json!({ "ok": true, "action_key": key, "delta": delta })))
}

/// `POST /api/quests/{id}/claim`
pub async fn claim_quest(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(quest_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let def = QUEST_DEFINITIONS
        .iter()
        .find(|d| d.id == quest_id.trim())
        .ok_or_else(|| AppError::not_found("Không tìm thấy nhiệm vụ."))?;

    let db = state.db.get().await?;
    let now_ms = chrono::Utc::now().timestamp_millis();
    let (daily_key, weekly_key, _, _) = current_utc7_periods(now_ms);
    let period_key = if def.cadence == "daily" {
        daily_key
    } else {
        weekly_key
    };

    let pdoc = get_or_init_period_doc(&db, &auth.user.id, &period_key, def.cadence).await?;
    let progress = pdoc.progress.get(def.id).copied().unwrap_or(0);
    if progress < def.target {
        return Err(AppError::validation(
            "QUEST_INCOMPLETE",
            "Bạn chưa hoàn thành mục tiêu của nhiệm vụ này.",
        ));
    }

    let res = db
        .collection::<UserQuestProgressDoc>("user_quests")
        .update_one(
            doc! {
                "user_id": &auth.user.id,
                "period_key": &period_key,
                "claimed_quest_ids": { "$ne": def.id },
            },
            doc! {
                "$addToSet": { "claimed_quest_ids": def.id },
                "$set": { "updated_at": now_iso(), "updated_at_ms": now_ms },
            },
        )
        .await?;

    if res.modified_count == 0 {
        return Err(AppError::conflict("Bạn đã nhận thưởng nhiệm vụ này rồi."));
    }

    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: format!("quest:{}:{}:{}", auth.user.id, period_key, def.id),
            kind: "quest_reward".to_string(),
            delta_mlc: def.reward_mlc,
            delta_exp: def.reward_exp,
            metadata: json!({
                "quest_id": def.id,
                "period_key": period_key,
            }),
            ..Default::default()
        },
    )
    .await?;

    state.realtime.push_user(
        &auth.user.id,
        RealtimeEvent::new(
            "wallet:updated",
            None,
            json!({ "balance": outcome.wallet.balance, "reason": "quest_reward" }),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "quest_id": def.id,
        "awarded_mlc": def.reward_mlc,
        "reward_mlc": def.reward_mlc,
        "reward_exp": def.reward_exp,
        "wallet": outcome.wallet,
    })))
}

/// `POST /api/quests/claim-all`
pub async fn claim_all_quests(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let now_ms = chrono::Utc::now().timestamp_millis();
    let (daily_key, weekly_key, _, _) = current_utc7_periods(now_ms);

    let (daily_doc, weekly_doc) = tokio::try_join!(
        get_or_init_period_doc(&db, &auth.user.id, &daily_key, "daily"),
        get_or_init_period_doc(&db, &auth.user.id, &weekly_key, "weekly"),
    )?;

    let mut total_mlc = 0i64;
    let mut total_exp = 0u64;
    let mut claimed_ids = Vec::new();
    let mut latest_wallet = None;

    for def in QUEST_DEFINITIONS {
        let (pdoc, pkey) = if def.cadence == "daily" {
            (&daily_doc, &daily_key)
        } else {
            (&weekly_doc, &weekly_key)
        };
        let cur = pdoc.progress.get(def.id).copied().unwrap_or(0);
        if cur < def.target || pdoc.claimed_quest_ids.iter().any(|x| x == def.id) {
            continue;
        }
        let upd = db
            .collection::<UserQuestProgressDoc>("user_quests")
            .update_one(
                doc! {
                    "user_id": &auth.user.id,
                    "period_key": pkey,
                    "claimed_quest_ids": { "$ne": def.id },
                },
                doc! {
                    "$addToSet": { "claimed_quest_ids": def.id },
                    "$set": { "updated_at": now_iso(), "updated_at_ms": now_ms },
                },
            )
            .await?;
        if upd.modified_count > 0 {
            let outcome = run_mlc_transaction(
                &db,
                MlcTxSpec {
                    user_id: auth.user.id.clone(),
                    idempotency_key: format!("quest:{}:{}:{}", auth.user.id, pkey, def.id),
                    kind: "quest_reward".to_string(),
                    delta_mlc: def.reward_mlc,
                    delta_exp: def.reward_exp,
                    metadata: json!({ "quest_id": def.id, "period_key": pkey }),
                    ..Default::default()
                },
            )
            .await?;
            total_mlc += def.reward_mlc;
            total_exp += def.reward_exp;
            claimed_ids.push(def.id);
            latest_wallet = Some(outcome.wallet);
        }
    }

    Ok(Json(json!({
        "ok": true,
        "claimed_count": claimed_ids.len(),
        "claimed_ids": claimed_ids,
        "total_mlc": total_mlc,
        "total_exp": total_exp,
        "wallet": latest_wallet,
    })))
}

/// `POST /api/quests/milestone/{pct}/claim` (pct in {25, 50, 75, 100})
pub async fn claim_daily_milestone(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(pct): Path<u32>,
) -> AppResult<Json<serde_json::Value>> {
    let &(milestone_pct, reward_mlc, reward_exp) = DAILY_MILESTONE_CHESTS
        .iter()
        .find(|&&(p, _, _)| p == pct)
        .ok_or_else(|| AppError::bad_request("Mốc rương ngày phải là 25, 50, 75 hoặc 100."))?;

    let db = state.db.get().await?;
    let now_ms = chrono::Utc::now().timestamp_millis();
    let (daily_key, _, _, _) = current_utc7_periods(now_ms);
    let daily_doc = get_or_init_period_doc(&db, &auth.user.id, &daily_key, "daily").await?;
    let current_pct = compute_daily_percent(&daily_doc);
    if current_pct < milestone_pct {
        return Err(AppError::validation(
            "MILESTONE_LOCKED",
            format!("Bạn cần đạt {milestone_pct}% tiến độ nhiệm vụ ngày để mở rương này."),
        ));
    }

    let upd = db
        .collection::<UserQuestProgressDoc>("user_quests")
        .update_one(
            doc! {
                "user_id": &auth.user.id,
                "period_key": &daily_key,
                "claimed_milestones": { "$ne": milestone_pct as i64 },
            },
            doc! {
                "$addToSet": { "claimed_milestones": milestone_pct as i64 },
                "$set": { "updated_at": now_iso(), "updated_at_ms": now_ms },
            },
        )
        .await?;

    if upd.modified_count == 0 {
        return Err(AppError::conflict("Rương mốc ngày này đã được mở rồi."));
    }

    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: format!(
                "quest_milestone:{}:{}:{}",
                auth.user.id, daily_key, milestone_pct
            ),
            kind: "quest_milestone".to_string(),
            delta_mlc: reward_mlc,
            delta_exp: reward_exp,
            metadata: json!({
                "period_key": daily_key,
                "milestone_pct": milestone_pct,
            }),
            ..Default::default()
        },
    )
    .await?;

    Ok(Json(json!({
        "ok": true,
        "percent": milestone_pct,
        "awarded_mlc": reward_mlc,
        "reward_mlc": reward_mlc,
        "reward_exp": reward_exp,
        "wallet": outcome.wallet,
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utc7_daily_and_weekly_reset_boundaries_are_exact() {
        // 2026-12-27 is Sunday in UTC+7. 16:59:59Z = 23:59:59 UTC+7 (still Sunday, 2026-W52)
        let sun_before_midnight = chrono::DateTime::parse_from_rfc3339("2026-12-27T16:59:59Z")
            .unwrap()
            .timestamp_millis();
        // 17:00:00Z = 00:00:00 UTC+7 Monday 2026-12-28 (2026-W53)
        let mon_midnight = chrono::DateTime::parse_from_rfc3339("2026-12-27T17:00:00Z")
            .unwrap()
            .timestamp_millis();

        let (d1, w1, next_d1, next_w1) = current_utc7_periods(sun_before_midnight);
        let (d2, w2, _, _) = current_utc7_periods(mon_midnight);

        assert_eq!(d1, "2026-12-27");
        assert_eq!(d2, "2026-12-28");
        assert_ne!(w1, w2);
        assert_eq!(next_d1, mon_midnight);
        assert_eq!(next_w1, mon_midnight);

        let tr: TrackQuestRequest = serde_json::from_str(r#"{"code":"exam_submit","delta":2}"#).unwrap();
        assert_eq!(tr.action_key, "exam_submit");
        assert_eq!(tr.delta, 2);
    }
}
