//! Daily & Weekly Quest Engine with exact UTC+7 (Vietnam) reset boundaries
//! (`00:00 GMT+7` daily, Monday `00:00 GMT+7` weekly) and Daily Milestone Chests (25%/50%/75%/100%).

use crate::auth::AuthUser;
use crate::catalog_registry;
use crate::economy_tx::{build_wallet_ws_patch, run_mlc_transaction, MlcTxSpec};
use crate::error::{AppError, AppResult};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::models::now_iso;
use crate::models_v3::{UserQuestProgressDoc, UserWalletDoc};
use crate::realtime::RealtimeEvent;
use crate::routes::profile_radar::{
    apply_bonus_pct_i64, apply_bonus_pct_u64, compute_pet_buffs_for_wallet, compute_rpg_level,
};
use crate::state::AppState;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::Json;
use chrono::{Datelike, FixedOffset, TimeZone, Utc};
use mongodb::bson::{doc, Document};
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

    let w_opt = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one(doc! { "user_id": &auth.user.id })
        .await
        .ok()
        .flatten();
    let buffs = compute_pet_buffs_for_wallet(w_opt.as_ref());
    let boosted_mlc = apply_bonus_pct_i64(def.reward_mlc, buffs.mlc_bonus_pct);
    let boosted_exp = apply_bonus_pct_u64(def.reward_exp, buffs.exp_bonus_pct);

    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: format!("quest:{}:{}:{}", auth.user.id, period_key, def.id),
            kind: "quest_reward".to_string(),
            delta_mlc: boosted_mlc,
            delta_exp: boosted_exp,
            metadata: json!({
                "quest_id": def.id,
                "period_key": period_key,
                "pet_mlc_bonus_pct": buffs.mlc_bonus_pct,
                "pet_exp_bonus_pct": buffs.exp_bonus_pct,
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
            build_wallet_ws_patch(&outcome.wallet, "quest_reward", &[]),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "quest_id": def.id,
        "awarded_mlc": boosted_mlc,
        "reward_mlc": boosted_mlc,
        "reward_exp": boosted_exp,
        "pet_mlc_bonus_pct": buffs.mlc_bonus_pct,
        "pet_exp_bonus_pct": buffs.exp_bonus_pct,
        "wallet": outcome.wallet,
    })))
}

/// `POST /api/quests/claim-all` — Applies active Pet buff % consistently with `claim_quest`.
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

    let w_opt = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one(doc! { "user_id": &auth.user.id })
        .await
        .ok()
        .flatten();
    let buffs = compute_pet_buffs_for_wallet(w_opt.as_ref());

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
            let boosted_mlc = apply_bonus_pct_i64(def.reward_mlc, buffs.mlc_bonus_pct);
            let boosted_exp = apply_bonus_pct_u64(def.reward_exp, buffs.exp_bonus_pct);
            let outcome = run_mlc_transaction(
                &db,
                MlcTxSpec {
                    user_id: auth.user.id.clone(),
                    idempotency_key: format!("quest:{}:{}:{}", auth.user.id, pkey, def.id),
                    kind: "quest_reward".to_string(),
                    delta_mlc: boosted_mlc,
                    delta_exp: boosted_exp,
                    metadata: json!({
                        "quest_id": def.id,
                        "period_key": pkey,
                        "pet_mlc_bonus_pct": buffs.mlc_bonus_pct,
                        "pet_exp_bonus_pct": buffs.exp_bonus_pct,
                    }),
                    ..Default::default()
                },
            )
            .await?;
            total_mlc += boosted_mlc;
            total_exp += boosted_exp;
            claimed_ids.push(def.id);
            latest_wallet = Some(outcome.wallet);
        }
    }

    if let Some(ref wallet) = latest_wallet {
        state.realtime.push_user(
            &auth.user.id,
            RealtimeEvent::new(
                "wallet:updated",
                None,
                build_wallet_ws_patch(wallet, "quest_claim_all", &[]),
            ),
        );
    }

    Ok(Json(json!({
        "ok": true,
        "claimed_count": claimed_ids.len(),
        "claimed_ids": claimed_ids,
        "total_mlc": total_mlc,
        "total_exp": total_exp,
        "pet_mlc_bonus_pct": buffs.mlc_bonus_pct,
        "pet_exp_bonus_pct": buffs.exp_bonus_pct,
        "wallet": latest_wallet,
    })))
}

/// `POST /api/quests/milestone/{pct}/claim` (pct in {25, 50, 75, 100}) — Applies active Pet buff %.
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

    let w_opt = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one(doc! { "user_id": &auth.user.id })
        .await
        .ok()
        .flatten();
    let buffs = compute_pet_buffs_for_wallet(w_opt.as_ref());
    let boosted_mlc = apply_bonus_pct_i64(reward_mlc, buffs.mlc_bonus_pct);
    let boosted_exp = apply_bonus_pct_u64(reward_exp, buffs.exp_bonus_pct);

    let reward_mlg = if milestone_pct == 100 { 2_i64 } else { 0_i64 };
    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: format!(
                "quest_milestone:{}:{}:{}",
                auth.user.id, daily_key, milestone_pct
            ),
            kind: "quest_milestone".to_string(),
            delta_mlc: boosted_mlc,
            delta_mlg: reward_mlg,
            delta_exp: boosted_exp,
            metadata: json!({
                "period_key": daily_key,
                "milestone_pct": milestone_pct,
                "pet_mlc_bonus_pct": buffs.mlc_bonus_pct,
                "pet_exp_bonus_pct": buffs.exp_bonus_pct,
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
            build_wallet_ws_patch(&outcome.wallet, "quest_milestone", &[]),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "percent": milestone_pct,
        "awarded_mlc": boosted_mlc,
        "awarded_mlg": reward_mlg,
        "reward_mlc": boosted_mlc,
        "reward_mlg": reward_mlg,
        "reward_exp": boosted_exp,
        "pet_mlc_bonus_pct": buffs.mlc_bonus_pct,
        "pet_exp_bonus_pct": buffs.exp_bonus_pct,
        "wallet": outcome.wallet,
    })))
}

// =========================================================================
// PHASE 6 UNIFIED MOTIVATION LOOP SUMMARY (`GET /api/quests/motivation-summary`)
// =========================================================================

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct MotivationNextAction {
    pub id: String,
    pub label: String,
    pub reward_hint: String,
    pub href: String,
    pub category: String, // "quests" | "mistakes" | "labs" | "exams" | "shop" | "community"
}

/// Pure prioritized next-action builder based strictly on live user metrics (zero mock stats).
pub fn build_motivation_next_actions(
    quests_claimable_count: usize,
    mistakes_due_count: u64,
    labs_completed_count: u64,
    exams_completed_count: u64,
    joined_classes_count: u64,
    mlc_balance: i64,
) -> Vec<MotivationNextAction> {
    let mut actions = Vec::new();
    if quests_claimable_count > 0 {
        actions.push(MotivationNextAction {
            id: "claim_quests".into(),
            label: format!("Nhận thưởng {quests_claimable_count} nhiệm vụ & rương đã hoàn thành"),
            reward_hint: "+MLC & EXP (kèm buff Thú cưng)".into(),
            href: "/quests".into(),
            category: "quests".into(),
        });
    }
    if mistakes_due_count > 0 {
        actions.push(MotivationNextAction {
            id: "review_due_mistakes".into(),
            label: format!("Ôn ngay {mistakes_due_count} câu sai đến hạn lặp lại ngắt quãng"),
            reward_hint: "+45 MLC & +70 EXP nhiệm vụ ngày".into(),
            href: "/exams?tab=history&spaced=1".into(),
            category: "mistakes".into(),
        });
    }
    if labs_completed_count == 0 {
        actions.push(MotivationNextAction {
            id: "try_interactive_lab".into(),
            label: "Thực hành 1 mô phỏng 2D/3D & vượt Quiz kiểm chứng".into(),
            reward_hint: "+30 MLC & +40 EXP mỗi mô phỏng".into(),
            href: "/library".into(),
            category: "labs".into(),
        });
    } else {
        actions.push(MotivationNextAction {
            id: "explore_more_labs".into(),
            label: "Khám phá thêm phòng thí nghiệm mô phỏng mới".into(),
            reward_hint: "+30 MLC & +40 EXP khi vượt Quiz".into(),
            href: "/library?status=uncompleted".into(),
            category: "labs".into(),
        });
    }
    if exams_completed_count == 0 {
        actions.push(MotivationNextAction {
            id: "take_public_exam".into(),
            label: "Thử sức 1 đề thi công khai trong Kho Đề".into(),
            reward_hint: "+40 MLC & +60 EXP nhiệm vụ ngày".into(),
            href: "/exams?tab=public".into(),
            category: "exams".into(),
        });
    }
    if joined_classes_count == 0 {
        actions.push(MotivationNextAction {
            id: "join_community".into(),
            label: "Khám phá lớp học công khai hoặc phòng học tập trung".into(),
            reward_hint: "+25 MLC & +35 EXP khi tương tác".into(),
            href: "/community?tab=discover".into(),
            category: "community".into(),
        });
    }
    if mlc_balance >= 100 {
        actions.push(MotivationNextAction {
            id: "upgrade_shop_pet".into(),
            label: "Nâng cấp Thú cưng hoặc mở khóa vật phẩm tăng buff".into(),
            reward_hint: "Tăng % thưởng MLC & EXP vĩnh viễn".into(),
            href: "/shop".into(),
            category: "shop".into(),
        });
    }
    actions.truncate(4);
    actions
}

/// `GET /api/quests/motivation-summary` — Single parallel live snapshot connecting the 4-stage
/// MetaLearn Motivation Loop (Learn -> Earn EXP/MLC -> Upgrade Pet/Inventory -> Shine in Community).
pub async fn get_motivation_summary(
    State(state): State<AppState>,
    auth: AuthUser,
    headers: HeaderMap,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let uid = &auth.user.id;
    let now_ms = chrono::Utc::now().timestamp_millis();
    let (daily_key, weekly_key, _, _) = current_utc7_periods(now_ms);

    let wallet_col = db.collection::<UserWalletDoc>("user_wallets");
    let lab_col = db.collection::<Document>("lab_progress");
    let sub_col = db.collection::<Document>("submissions");
    let mistake_col = db.collection::<Document>("mistake_notebook");
    let class_col = db.collection::<Document>("classes");

    let (
        wallet_res,
        daily_res,
        weekly_res,
        labs_res,
        exams_res,
        mistakes_res,
        classes_res,
    ) = tokio::join!(
        wallet_col.find_one(doc! { "user_id": uid }),
        get_or_init_period_doc(&db, uid, &daily_key, "daily"),
        get_or_init_period_doc(&db, uid, &weekly_key, "weekly"),
        lab_col.count_documents(doc! { "user_id": uid, "quiz_passed": true }),
        sub_col.count_documents(doc! { "student_id": uid }),
        mistake_col.count_documents(doc! {
            "user_id": uid,
            "mastered": false,
            "next_review_at_ms": { "$lte": now_ms },
        }),
        class_col.count_documents(doc! {
            "is_disbanded": { "$ne": true },
            "$or": [
                { "student_ids": uid },
                { "teacher_id": uid },
                { "co_teacher_ids": uid },
            ]
        }),
    );

    let wallet_opt = wallet_res.ok().flatten();
    let daily_doc = daily_res?;
    let weekly_doc = weekly_res?;
    let labs_completed_count = labs_res.unwrap_or(0);
    let exams_completed_count = exams_res.unwrap_or(0);
    let mistakes_due_count = mistakes_res.unwrap_or(0);
    let joined_classes_count = classes_res.unwrap_or(0);

    let exp = wallet_opt.as_ref().map(|w| w.exp).unwrap_or(0);
    let mlc_balance = wallet_opt.as_ref().map(|w| w.balance).unwrap_or(0);
    let streak_days = wallet_opt.as_ref().map(|w| w.daily_streak).unwrap_or(0);
    let level_info = compute_rpg_level(exp);
    let pet_buffs = compute_pet_buffs_for_wallet(wallet_opt.as_ref());
    let pet_id = if !pet_buffs.pet_id.is_empty() {
        Some(pet_buffs.pet_id.clone())
    } else {
        None
    };
    let pet_stage = if pet_id.is_some() { pet_buffs.stage } else { 0 };

    let all_catalog = catalog_registry::all_items();
    let total_catalog_count = all_catalog.len();
    let owned_items_count = match wallet_opt.as_ref() {
        Some(w) => all_catalog
            .iter()
            .filter(|it| it.free || catalog_registry::is_item_owned(&w.owned_items, it.id))
            .count(),
        None => all_catalog.iter().filter(|it| it.free).count(),
    };

    let daily_defs: Vec<&QuestDefinition> = QUEST_DEFINITIONS
        .iter()
        .filter(|d| d.cadence == "daily")
        .collect();
    let quests_total_today = daily_defs.len();
    let quests_completed_today = daily_defs
        .iter()
        .filter(|d| daily_doc.progress.get(d.id).copied().unwrap_or(0) >= d.target)
        .count();

    let daily_claimable = daily_defs
        .iter()
        .filter(|d| {
            daily_doc.progress.get(d.id).copied().unwrap_or(0) >= d.target
                && !daily_doc.claimed_quest_ids.iter().any(|x| x == d.id)
        })
        .count();
    let weekly_claimable = QUEST_DEFINITIONS
        .iter()
        .filter(|d| d.cadence == "weekly")
        .filter(|d| {
            weekly_doc.progress.get(d.id).copied().unwrap_or(0) >= d.target
                && !weekly_doc.claimed_quest_ids.iter().any(|x| x == d.id)
        })
        .count();
    let daily_pct = compute_daily_percent(&daily_doc);
    let milestones_claimable = DAILY_MILESTONE_CHESTS
        .iter()
        .filter(|&&(pct, _, _)| daily_pct >= pct && !daily_doc.claimed_milestones.contains(&pct))
        .count();
    let quests_claimable_count = daily_claimable + weekly_claimable + milestones_claimable;

    let next_actions = build_motivation_next_actions(
        quests_claimable_count,
        mistakes_due_count,
        labs_completed_count,
        exams_completed_count,
        joined_classes_count,
        mlc_balance,
    );

    let payload = json!({
        "streak_days": streak_days,
        "level_info": level_info,
        "exp": exp,
        "mlc_balance": mlc_balance,
        "owned_items_count": owned_items_count,
        "total_catalog_count": total_catalog_count,
        "pet_id": pet_id,
        "pet_stage": pet_stage,
        "pet_buffs": pet_buffs,
        "quests_claimable_count": quests_claimable_count,
        "quests_completed_today": quests_completed_today,
        "quests_total_today": quests_total_today,
        "labs_completed_count": labs_completed_count,
        "exams_completed_count": exams_completed_count,
        "mistakes_due_count": mistakes_due_count,
        "joined_classes_count": joined_classes_count,
        "next_actions": next_actions,
    });

    Ok(json_response_with_etag(
        &headers,
        &payload,
        CachePolicy::PRIVATE_REVALIDATE,
        None,
    ))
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

    #[test]
    fn motivation_next_actions_prioritize_claimable_quests_and_due_mistakes() {
        let actions = build_motivation_next_actions(2, 5, 0, 0, 0, 250);
        assert_eq!(actions.len(), 4);
        assert_eq!(actions[0].id, "claim_quests");
        assert_eq!(actions[0].href, "/quests");
        assert_eq!(actions[1].id, "review_due_mistakes");
        assert_eq!(actions[1].href, "/exams?tab=history&spaced=1");
        assert_eq!(actions[2].id, "try_interactive_lab");
        assert_eq!(actions[3].id, "take_public_exam");

        let veteran = build_motivation_next_actions(0, 0, 4, 3, 2, 500);
        assert_eq!(veteran.len(), 2);
        assert_eq!(veteran[0].id, "explore_more_labs");
        assert_eq!(veteran[1].id, "upgrade_shop_pet");
    }
}
