//! MetaLearn AI — Financial-Grade Integer (`i64`) MLC Economy, Creator Bounty Pool Escrow,
//! Atomic Top-1 Milestone & Final Jackpot Settlement, DB-Backed Exam Room Shop, and Unified Ledger.

use crate::access::parse_iso_ms;
use crate::auth::{AuthUser, OptionalAuthUser};
use crate::config::AppConfig;
use crate::economy_tx::{build_wallet_ws_patch, run_mlc_transaction, MlcTxSpec};
use crate::error::{AppError, AppResult};
use crate::leaderboard::build_azota_leaderboard_v2;
use crate::models::{
    now_iso, BountyPayoutRecord, BountyPoolStatus, Exam, ExamBountyPool, Submission,
};
use crate::models_v3::{
    BountyClaimDoc, ExamEquippedLoadout, ExamRewardRecordDoc, ExamShopItemDoc, MlcLedgerDoc,
    UserWalletDoc,
};
use crate::realtime::RealtimeEvent;
use crate::routes::economy::{get_or_init_wallet, today_utc7};
use crate::routes::exams::find_owned_exam;
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, to_bson};
use mongodb::options::ReturnDocument;
use mongodb::Database;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

// =========================================================================
// 1. PURE INTEGER (`i64`) ANTI-INFLATION EXAM SCORE MLC ENGINE
// =========================================================================

/// Converts an exam score (stored in exact centi-points) to integer MLC on the canonical
/// 10-point floor (`10 MLC / 1.0 điểm`, i.e. `round(score_10 * 10) as i64`, e.g. `8.5 -> 85 MLC`).
pub fn compute_exam_score_mlc(total_score_centi: i64, max_score_centi: i64) -> i64 {
    if total_score_centi <= 0 || max_score_centi <= 0 {
        return 0;
    }
    let norm_centi_10 = ((total_score_centi as i128 * 1000 + (max_score_centi as i128 / 2))
        / (max_score_centi as i128))
        .clamp(0, 1000) as i64;
    (norm_centi_10 + 5) / 10
}

/// Converts a 0.0..=10.0 score directly to integer MLC (`round(score * 10) as i64`).
#[allow(dead_code)]
pub fn score_10_to_mlc_i64(score_10: f64) -> i64 {
    if !score_10.is_finite() || score_10 <= 0.0 {
        return 0;
    }
    let clamped = score_10.clamp(0.0, 10.0);
    (clamped * 10.0).round() as i64
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExamScoreRewardEval {
    pub score_mlc: i64,
    pub prev_best_mlc: i64,
    pub delta_mlc: i64,
    pub awarded_mlc: i64,
    pub daily_cap: i64,
    pub daily_remaining_after: i64,
    pub reason: String,
    pub is_personal_best: bool,
}

/// Pure 3-layer anti-farm evaluation:
/// 1) Only logged-in accounts earn MLC (guests receive 0).
/// 2) Minimum duration anti-spam check + only positive personal-best delta on the same `exam_id`.
/// 3) Daily account earning cap (`daily_cap`, default 500 MLC/day UTC+7).
#[allow(clippy::too_many_arguments)]
pub fn evaluate_exam_score_reward(
    is_authenticated: bool,
    total_score_centi: i64,
    max_score_centi: i64,
    duration_sec: u64,
    min_valid_duration_sec: u64,
    prev_best_mlc_unlocked: i64,
    daily_mlc_earned_today: i64,
    daily_cap: i64,
) -> ExamScoreRewardEval {
    let score_mlc = compute_exam_score_mlc(total_score_centi, max_score_centi);
    let safe_prev = prev_best_mlc_unlocked.max(0);
    let safe_daily = daily_mlc_earned_today.max(0);
    let safe_cap = daily_cap.max(0);
    let rem_before = (safe_cap - safe_daily).max(0);

    if !is_authenticated {
        return ExamScoreRewardEval {
            score_mlc,
            prev_best_mlc: safe_prev,
            delta_mlc: 0,
            awarded_mlc: 0,
            daily_cap: safe_cap,
            daily_remaining_after: rem_before,
            reason: "GUEST_NO_REWARD".to_string(),
            is_personal_best: false,
        };
    }

    if duration_sec < min_valid_duration_sec {
        return ExamScoreRewardEval {
            score_mlc,
            prev_best_mlc: safe_prev,
            delta_mlc: 0,
            awarded_mlc: 0,
            daily_cap: safe_cap,
            daily_remaining_after: rem_before,
            reason: "DURATION_TOO_SHORT".to_string(),
            is_personal_best: false,
        };
    }

    let delta_mlc = (score_mlc - safe_prev).max(0);
    if delta_mlc == 0 {
        return ExamScoreRewardEval {
            score_mlc,
            prev_best_mlc: safe_prev,
            delta_mlc: 0,
            awarded_mlc: 0,
            daily_cap: safe_cap,
            daily_remaining_after: rem_before,
            reason: if score_mlc == 0 {
                "ZERO_SCORE".to_string()
            } else {
                "NO_PERSONAL_BEST_IMPROVEMENT".to_string()
            },
            is_personal_best: false,
        };
    }

    if rem_before <= 0 {
        return ExamScoreRewardEval {
            score_mlc,
            prev_best_mlc: safe_prev,
            delta_mlc,
            awarded_mlc: 0,
            daily_cap: safe_cap,
            daily_remaining_after: 0,
            reason: "DAILY_CAP_REACHED".to_string(),
            is_personal_best: true,
        };
    }

    let awarded_mlc = delta_mlc.min(rem_before);
    let reason = if awarded_mlc < delta_mlc {
        "AWARDED_CAPPED_BY_DAILY_LIMIT".to_string()
    } else if safe_prev == 0 {
        "FIRST_VALID_SUBMIT".to_string()
    } else {
        "PERSONAL_BEST_IMPROVEMENT".to_string()
    };

    ExamScoreRewardEval {
        score_mlc,
        prev_best_mlc: safe_prev,
        delta_mlc,
        awarded_mlc,
        daily_cap: safe_cap,
        daily_remaining_after: (rem_before - awarded_mlc).max(0),
        reason,
        is_personal_best: true,
    }
}

/// Computes exact integer (`i64`) Final Jackpot shares for 1..=3 eligible logged-in winners.
/// Conservation invariant: `payouts.iter().sum::<i64>() == remaining_balance` ALWAYS (remainder goes to Top 1).
pub fn compute_jackpot_distribution(
    remaining_balance: i64,
    splits_pct: [i64; 3],
    winner_count: usize,
) -> Vec<i64> {
    if remaining_balance <= 0 || winner_count == 0 {
        return Vec::new();
    }
    let n = winner_count.min(3);
    let active_weights: Vec<i64> = splits_pct[..n].iter().map(|&w| w.max(0)).collect();
    let sum_w: i64 = active_weights.iter().sum();
    if sum_w <= 0 {
        let mut out = vec![0i64; n];
        out[0] = remaining_balance;
        return out;
    }

    let mut payouts = vec![0i64; n];
    let mut non_top1_sum = 0i64;
    for i in 1..n {
        let share = ((remaining_balance as i128 * active_weights[i] as i128) / (sum_w as i128)) as i64;
        payouts[i] = share.max(0);
        non_top1_sum += payouts[i];
    }
    payouts[0] = (remaining_balance - non_top1_sum).max(0);
    payouts
}

/// Validates a creator's Bounty Pool configuration (non-negative integers, splits sum to 100).
pub fn validate_bounty_pool_config(pool: &ExamBountyPool) -> AppResult<()> {
    if !pool.enabled && pool.total_funded == 0 {
        return Ok(());
    }
    if pool.total_funded < 0 || pool.remaining_balance < 0 {
        return Err(AppError::validation(
            "INVALID_BOUNTY_AMOUNT",
            "Số dư Quỹ thưởng MLC không được âm.",
        ));
    }
    if pool.enabled && pool.total_funded < 50 {
        return Err(AppError::validation(
            "BOUNTY_TOO_SMALL",
            "Quỹ thưởng đề thi tối thiểu là 50 MLC.",
        ));
    }
    if pool.top1_milestone_reward < 0 {
        return Err(AppError::validation(
            "INVALID_MILESTONE_REWARD",
            "Thưởng chạm Top 1 không được âm.",
        ));
    }
    if pool.top1_milestone_reward > pool.total_funded && pool.total_funded > 0 {
        return Err(AppError::validation(
            "MILESTONE_EXCEEDS_POOL",
            "Mức thưởng chạm Top 1 không được lớn hơn tổng Quỹ thưởng.",
        ));
    }
    let splits_sum: i64 = pool.jackpot_splits_pct.iter().sum();
    if pool.jackpot_splits_pct.iter().any(|&p| p < 0) || splits_sum != 100 {
        return Err(AppError::validation(
            "INVALID_JACKPOT_SPLITS",
            "Tỷ lệ chia giải thưởng chung cuộc (Top 1 / Top 2 / Top 3) phải không âm và có tổng đúng bằng 100%.",
        ));
    }
    Ok(())
}

/// Effective minimum taking duration (in seconds) scaled safely for short quizzes.
pub fn effective_min_submit_duration_sec(cfg: &AppConfig, question_count: usize) -> u64 {
    let base = cfg.mlc_min_submit_duration_sec;
    let scaled_by_q = ((question_count.max(1) as u64) * 2).min(base);
    scaled_by_q.max(3)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubmitMlcOutcome {
    pub score_awarded_mlc: i64,
    pub top1_bounty_mlc: i64,
    pub total_awarded_mlc: i64,
    pub is_personal_best: bool,
    pub reached_rank: Option<usize>,
    pub daily_cap: i64,
    pub daily_remaining: i64,
    pub reason: String,
    pub wallet_balance: Option<i64>,
}

/// Authoritative server-side Exam Score MLC + Instant Top-1 Milestone Bounty processor.
#[allow(clippy::too_many_arguments)]
pub async fn process_exam_submission_rewards(
    state: &AppState,
    db: &Database,
    exam: &Exam,
    user_id: &str,
    display_name: &str,
    submission_id: &str,
    total_score_centi: i64,
    max_score_centi: i64,
    duration_sec: u64,
    question_count: usize,
) -> AppResult<SubmitMlcOutcome> {
    let min_dur = effective_min_submit_duration_sec(&state.config, question_count);
    let today = today_utc7();
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    let mut wallet = get_or_init_wallet(db, user_id).await?;
    if wallet.daily_caps_date != today {
        let _ = db
            .collection::<UserWalletDoc>("user_wallets")
            .update_one(
                doc! { "user_id": user_id },
                doc! {
                    "$set": {
                        "daily_caps_date": &today,
                        "daily_mlc_earned": 0_i64,
                        "daily_caps_used": {},
                        "daily_target_counts": {},
                    }
                },
            )
            .await;
        wallet.daily_caps_date = today.clone();
        wallet.daily_mlc_earned = 0;
    }

    let rec_col = db.collection::<ExamRewardRecordDoc>("exam_reward_records");
    let existing_rec = rec_col
        .find_one(doc! { "exam_id": &exam.id, "user_id": user_id })
        .await?;
    let prev_best_mlc = existing_rec
        .as_ref()
        .map(|r| r.best_mlc_unlocked)
        .unwrap_or(0);

    let eval = evaluate_exam_score_reward(
        true,
        total_score_centi,
        max_score_centi,
        duration_sec,
        min_dur,
        prev_best_mlc,
        wallet.daily_mlc_earned,
        state.config.mlc_daily_cap,
    );

    let mut final_wallet_balance = wallet.balance;
    let mut score_awarded = 0_i64;

    if eval.awarded_mlc > 0 {
        let idemp = format!("exam_score:{}:{}:{}", exam.id, user_id, submission_id);
        let title_vi = if prev_best_mlc == 0 {
            format!("Thưởng điểm bài thi \"{}\"", exam.title)
        } else {
            format!("Phá kỷ lục cá nhân bài thi \"{}\"", exam.title)
        };
        let tx = run_mlc_transaction(
            db,
            MlcTxSpec {
                user_id: user_id.to_string(),
                idempotency_key: idemp,
                kind: "EXAM_SCORE_REWARD".to_string(),
                delta_mlc: eval.awarded_mlc,
                flow_type: Some("faucet".to_string()),
                metadata: json!({
                    "exam_id": exam.id,
                    "submission_id": submission_id,
                    "title_vi": title_vi,
                    "score_mlc": eval.score_mlc,
                    "prev_best_mlc": prev_best_mlc,
                    "delta_mlc": eval.delta_mlc,
                }),
                ..Default::default()
            },
        )
        .await?;

        if !tx.duplicate {
            score_awarded = eval.awarded_mlc;
            final_wallet_balance = tx.wallet.balance;

            // Update daily_mlc_earned counter atomically
            let _ = db
                .collection::<UserWalletDoc>("user_wallets")
                .update_one(
                    doc! { "user_id": user_id },
                    doc! { "$inc": { "daily_mlc_earned": score_awarded } },
                )
                .await;

            // Upsert per-exam best MLC record
            let next_unlocked = prev_best_mlc + score_awarded;
            if let Some(prev) = existing_rec {
                let _ = rec_col
                    .update_one(
                        doc! { "id": &prev.id },
                        doc! {
                            "$set": {
                                "best_score_centi": prev.best_score_centi.max(total_score_centi),
                                "best_mlc_unlocked": next_unlocked,
                                "updated_at": &now,
                                "updated_at_ms": now_ms,
                            },
                            "$inc": { "attempts_rewarded": 1_i32 }
                        },
                    )
                    .await;
            } else {
                let _ = rec_col
                    .insert_one(ExamRewardRecordDoc {
                        id: Uuid::new_v4().to_string(),
                        exam_id: exam.id.clone(),
                        user_id: user_id.to_string(),
                        best_score_centi: total_score_centi,
                        best_mlc_unlocked: next_unlocked,
                        attempts_rewarded: 1,
                        updated_at: now.clone(),
                        updated_at_ms: now_ms,
                    })
                    .await;
            }
            let ws_patch = build_wallet_ws_patch(&tx.wallet, "exam_score_reward", &[]);
            state
                .realtime
                .push_user(user_id, RealtimeEvent::new("wallet:updated", None, ws_patch));
        }
    }

    // Recompute rank & evaluate Top 1 Milestone Bounty when duration is valid
    let mut reached_rank: Option<usize> = None;
    let mut top1_bounty_mlc = 0_i64;

    if duration_sec >= min_dur {
        let subs = db
            .collection::<Submission>("submissions")
            .find(doc! { "exam_id": &exam.id })
            .projection(doc! {
                "answers": 0,
                "question_results": 0,
                "question_timings": 0,
                "cheat_logs": 0,
            })
            .await?
            .try_collect::<Vec<_>>()
            .await?;

        let lb = build_azota_leaderboard_v2(
            &subs,
            &exam.effective_leaderboard_config(),
            None,
            None,
            Some(user_id),
        );
        reached_rank = lb
            .entries
            .iter()
            .find(|e| e.student_id.as_deref() == Some(user_id))
            .map(|e| e.rank);

        if reached_rank == Some(1) {
            if let Ok(Some((won, new_bal))) = try_award_top1_milestone_bounty(
                state,
                db,
                exam,
                user_id,
                display_name,
                submission_id,
            )
            .await
            {
                top1_bounty_mlc = won;
                final_wallet_balance = new_bal;
            }
        }
    }

    Ok(SubmitMlcOutcome {
        score_awarded_mlc: score_awarded,
        top1_bounty_mlc,
        total_awarded_mlc: score_awarded + top1_bounty_mlc,
        is_personal_best: eval.is_personal_best,
        reached_rank,
        daily_cap: eval.daily_cap,
        daily_remaining: eval.daily_remaining_after,
        reason: eval.reason,
        wallet_balance: Some(final_wallet_balance),
    })
}

// =========================================================================
// 2. CREATOR BOUNTY POOL ESCROW, TOP-1 MILESTONE & FINAL JACKPOT SETTLEMENT
// =========================================================================

fn is_dup_key(err: &mongodb::error::Error) -> bool {
    let s = err.to_string();
    s.contains("E11000") || s.contains("duplicate key")
}

/// Atomically debits creator wallet (`balance >= delta_amount`) and locks funds into `exam.bounty_pool`
/// using MongoDB ACID transaction (via `run_mlc_transaction` + exam pool update), rolling back if insufficient.
pub async fn fund_exam_bounty_escrow(
    state: &AppState,
    db: &Database,
    creator_id: &str,
    exam: &Exam,
    requested: &ExamBountyPool,
) -> AppResult<ExamBountyPool> {
    validate_bounty_pool_config(requested)?;

    let current = exam.bounty_pool.clone().unwrap_or_default();
    if matches!(current.status, BountyPoolStatus::Settling | BountyPoolStatus::Settled) {
        return Err(AppError::conflict(
            "Quỹ thưởng của đề thi này đã được quyết toán, không thể chỉnh sửa thêm.",
        ));
    }

    // Anti-tamper invariant: creator may NEVER reduce already-funded escrow below existing `total_funded`
    if requested.total_funded < current.total_funded {
        return Err(AppError::validation(
            "BOUNTY_REDUCTION_FORBIDDEN",
            format!(
                "Không thể giảm Quỹ thưởng đã nạp ({} MLC). Nếu đề chưa có thí sinh hợp lệ, phần dư sẽ được hoàn trả khi hủy/chốt đề.",
                current.total_funded
            ),
        ));
    }

    let delta = requested.total_funded - current.total_funded;
    if !requested.enabled && current.total_funded == 0 {
        return Ok(ExamBountyPool::default());
    }

    if delta > 0 {
        let idemp = format!(
            "bounty_fund:{}:{}:{}",
            exam.id,
            requested.total_funded,
            Uuid::new_v4()
        );
        let outcome = run_mlc_transaction(
            db,
            MlcTxSpec {
                user_id: creator_id.to_string(),
                idempotency_key: idemp,
                kind: "BOUNTY_FUND_ESCROW".to_string(),
                delta_mlc: -delta,
                flow_type: Some("transfer".to_string()),
                metadata: json!({
                    "exam_id": exam.id,
                    "title_vi": format!("Nạp Quỹ thưởng cho đề thi \"{}\"", exam.title),
                    "total_funded": requested.total_funded,
                    "delta_mlc": delta,
                }),
                ..Default::default()
            },
        )
        .await?;

        let ws_patch = build_wallet_ws_patch(&outcome.wallet, "bounty_fund_escrow", &[]);
        state
            .realtime
            .push_user(creator_id, RealtimeEvent::new("wallet:updated", None, ws_patch));
    }

    let next_remaining = current.remaining_balance + delta;
    let next_status = if next_remaining > 0 || requested.total_funded > 0 {
        BountyPoolStatus::Active
    } else {
        BountyPoolStatus::None
    };

    let updated_pool = ExamBountyPool {
        enabled: requested.enabled || requested.total_funded > 0,
        total_funded: requested.total_funded,
        remaining_balance: next_remaining,
        status: next_status,
        top1_milestone_reward: requested.top1_milestone_reward,
        one_time_per_user: requested.one_time_per_user,
        jackpot_splits_pct: requested.jackpot_splits_pct,
        funded_by: Some(
            current
                .funded_by
                .unwrap_or_else(|| creator_id.to_string()),
        ),
        settled_at: current.settled_at,
        settlement_summary: current.settlement_summary,
    };

    let bson_pool = to_bson(&updated_pool)
        .map_err(|_| AppError::internal("Không thể mã hóa cấu hình Quỹ thưởng."))?;
    db.collection::<Exam>("exams")
        .update_one(
            doc! { "id": &exam.id },
            doc! { "$set": { "bounty_pool": bson_pool, "updated_at": now_iso() } },
        )
        .await?;

    state.cache.invalidate_exam(&exam.share_code, &exam.id).await;
    Ok(updated_pool)
}

/// Refunds 100% remaining escrow back to creator if exam is deleted/cancelled with zero valid logged-in submissions.
/// Forbids deleting an exam with an active bounty pool that already has valid logged-in participants (must settle first).
pub async fn handle_bounty_on_exam_delete(
    state: &AppState,
    db: &Database,
    exam: &Exam,
) -> AppResult<i64> {
    let Some(ref pool) = exam.bounty_pool else {
        return Ok(0);
    };
    if pool.status != BountyPoolStatus::Active || pool.remaining_balance <= 0 {
        return Ok(0);
    }

    let valid_subs = db
        .collection::<Submission>("submissions")
        .count_documents(doc! {
            "exam_id": &exam.id,
            "student_id": { "$ne": null }
        })
        .await?;
    if valid_subs > 0 {
        return Err(AppError::conflict(
            "Đề thi đang có Quỹ thưởng MLC và đã có thí sinh nộp bài. Vui lòng bấm \"Đóng đề & Chốt thưởng\" trước khi xóa đề.",
        ));
    }

    // Atomically claim ACTIVE -> REFUNDED so concurrent delete/settle cannot double-refund
    let locked = db
        .collection::<Exam>("exams")
        .find_one_and_update(
            doc! { "id": &exam.id, "bounty_pool.status": "ACTIVE" },
            doc! {
                "$set": {
                    "bounty_pool.status": "REFUNDED",
                    "bounty_pool.remaining_balance": 0_i64,
                    "bounty_pool.settled_at": now_iso(),
                    "updated_at": now_iso(),
                }
            },
        )
        .return_document(ReturnDocument::Before)
        .await?;

    let Some(before_exam) = locked else {
        return Ok(0);
    };
    let refund_amt = before_exam
        .bounty_pool
        .as_ref()
        .map(|p| p.remaining_balance.max(0))
        .unwrap_or(0);
    if refund_amt <= 0 {
        return Ok(0);
    }

    let creator_id = before_exam
        .bounty_pool
        .as_ref()
        .and_then(|p| p.funded_by.as_deref())
        .unwrap_or(&before_exam.creator_id);

    let tx = run_mlc_transaction(
        db,
        MlcTxSpec {
            user_id: creator_id.to_string(),
            idempotency_key: format!("bounty_refund_delete:{}", exam.id),
            kind: "BOUNTY_REFUND".to_string(),
            delta_mlc: refund_amt,
            flow_type: Some("transfer".to_string()),
            metadata: json!({
                "exam_id": exam.id,
                "title_vi": format!("Hoàn trả Quỹ thưởng do hủy đề \"{}\"", exam.title),
                "reason": "exam_deleted_no_submissions",
            }),
            ..Default::default()
        },
    )
    .await?;

    let ws_patch = build_wallet_ws_patch(&tx.wallet, "bounty_refund", &[]);
    state
        .realtime
        .push_user(creator_id, RealtimeEvent::new("wallet:updated", None, ws_patch));
    state.cache.invalidate_exam(&exam.share_code, &exam.id).await;
    Ok(refund_amt)
}

/// Mode 1: Instant Top 1 Milestone Bounty using unique `bounty_claims` + atomic `$gte` pool decrement.
pub async fn try_award_top1_milestone_bounty(
    state: &AppState,
    db: &Database,
    exam: &Exam,
    user_id: &str,
    display_name: &str,
    submission_id: &str,
) -> AppResult<Option<(i64, i64)>> {
    // Reload latest pool state from DB to avoid stale cache reads
    let latest_exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": &exam.id })
        .await?
        .unwrap_or_else(|| exam.clone());

    let Some(pool) = latest_exam.bounty_pool.as_ref() else {
        return Ok(None);
    };
    if !pool.enabled
        || pool.status != BountyPoolStatus::Active
        || pool.top1_milestone_reward <= 0
        || pool.remaining_balance < pool.top1_milestone_reward
    {
        return Ok(None);
    }

    let reward = pool.top1_milestone_reward;
    let claim_type = if pool.one_time_per_user {
        "TOP1_MILESTONE".to_string()
    } else {
        format!("TOP1_MILESTONE:{submission_id}")
    };
    let idemp = format!("bounty_top1:{}:{}:{}", exam.id, user_id, claim_type);
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    // 1. Reserve unique claim (unique index `{ exam_id, user_id, claim_type }` blocks parallel double-claim!)
    let claim_doc = BountyClaimDoc {
        id: Uuid::new_v4().to_string(),
        exam_id: exam.id.clone(),
        user_id: user_id.to_string(),
        claim_type: claim_type.clone(),
        amount_mlc: reward,
        submission_id: Some(submission_id.to_string()),
        idempotency_key: idemp.clone(),
        created_at: now.clone(),
        created_at_ms: now_ms,
    };
    let claims_col = db.collection::<BountyClaimDoc>("bounty_claims");
    if let Err(err) = claims_col.insert_one(&claim_doc).await {
        if is_dup_key(&err) {
            return Ok(None);
        }
        return Err(AppError::from(err));
    }

    // 2. Atomically decrement `remaining_balance` ONLY if `status == ACTIVE && remaining_balance >= reward`
    let payout_rec = BountyPayoutRecord {
        user_id: user_id.to_string(),
        display_name: display_name.to_string(),
        rank: 1,
        payout_type: "TOP1_MILESTONE".to_string(),
        amount_mlc: reward,
        idempotency_key: idemp.clone(),
        paid_at: now.clone(),
    };
    let bson_rec = to_bson(&payout_rec).unwrap_or(mongodb::bson::Bson::Null);
    let decremented = db
        .collection::<Exam>("exams")
        .find_one_and_update(
            doc! {
                "id": &exam.id,
                "bounty_pool.status": "ACTIVE",
                "bounty_pool.remaining_balance": { "$gte": reward },
            },
            doc! {
                "$inc": { "bounty_pool.remaining_balance": -reward },
                "$push": { "bounty_pool.settlement_summary": bson_rec },
                "$set": { "updated_at": &now },
            },
        )
        .return_document(ReturnDocument::After)
        .await?;

    if decremented.is_none() {
        // Pool ran out concurrently — roll back claim reservation cleanly!
        let _ = claims_col.delete_one(doc! { "id": &claim_doc.id }).await;
        return Ok(None);
    }

    // 3. Credit winner wallet & write `mlc_ledger`
    let tx = run_mlc_transaction(
        db,
        MlcTxSpec {
            user_id: user_id.to_string(),
            idempotency_key: idemp,
            kind: "BOUNTY_TOP1_MILESTONE".to_string(),
            delta_mlc: reward,
            flow_type: Some("faucet".to_string()),
            metadata: json!({
                "exam_id": exam.id,
                "submission_id": submission_id,
                "title_vi": format!("Thưởng chạm Top 1 đề thi \"{}\"", exam.title),
                "claim_type": claim_type,
            }),
            ..Default::default()
        },
    )
    .await?;

    let ws_patch = build_wallet_ws_patch(&tx.wallet, "bounty_top1_milestone", &[]);
    state
        .realtime
        .push_user(user_id, RealtimeEvent::new("wallet:updated", None, ws_patch));
    state.cache.invalidate_exam(&exam.share_code, &exam.id).await;

    Ok(Some((reward, tx.wallet.balance)))
}

#[derive(Debug, Clone, Serialize)]
pub struct BountySettlementResult {
    pub settled: bool,
    pub already_settled: bool,
    pub total_disbursed_mlc: i64,
    pub refunded_to_creator_mlc: i64,
    pub payouts: Vec<BountyPayoutRecord>,
}

/// Mode 2: Idempotent Atomic Final Jackpot Settlement (`ACTIVE -> SETTLING -> SETTLED`).
/// Safe under concurrent triggers (sweeper + lazy access + manual button): ONLY ONE flow wins `SETTLING`.
pub async fn settle_exam_bounty_jackpot(
    state: &AppState,
    db: &Database,
    exam_id: &str,
    close_exam_now: bool,
) -> AppResult<BountySettlementResult> {
    let exams_col = db.collection::<Exam>("exams");
    let now = now_iso();

    let mut lock_set = doc! {
        "bounty_pool.status": "SETTLING",
        "updated_at": &now,
    };
    if close_exam_now {
        lock_set.insert("available_to", &now);
    }

    // Atomic state machine gate: ONLY ONE concurrent caller transitions ACTIVE -> SETTLING
    let locked_opt = exams_col
        .find_one_and_update(
            doc! {
                "id": exam_id,
                "bounty_pool.status": "ACTIVE",
            },
            doc! { "$set": lock_set },
        )
        .return_document(ReturnDocument::Before)
        .await?;

    let Some(exam_before) = locked_opt else {
        let cur = exams_col.find_one(doc! { "id": exam_id }).await?;
        let existing_payouts = cur
            .as_ref()
            .and_then(|e| e.bounty_pool.as_ref())
            .map(|p| p.settlement_summary.clone())
            .unwrap_or_default();
        return Ok(BountySettlementResult {
            settled: false,
            already_settled: true,
            total_disbursed_mlc: 0,
            refunded_to_creator_mlc: 0,
            payouts: existing_payouts,
        });
    };

    let pool = exam_before.bounty_pool.clone().unwrap_or_default();
    let remaining = pool.remaining_balance.max(0);
    let mut new_payouts: Vec<BountyPayoutRecord> = Vec::new();
    let mut total_disbursed = 0_i64;
    let mut refunded_to_creator = 0_i64;

    if remaining > 0 {
        let subs = db
            .collection::<Submission>("submissions")
            .find(doc! { "exam_id": exam_id })
            .projection(doc! {
                "answers": 0,
                "question_results": 0,
                "question_timings": 0,
                "cheat_logs": 0,
            })
            .await?
            .try_collect::<Vec<_>>()
            .await?;

        let lb = build_azota_leaderboard_v2(
            &subs,
            &exam_before.effective_leaderboard_config(),
            None,
            None,
            None,
        );

        // Eligible logged-in distinct Top 1..3 participants
        let mut eligible_winners: Vec<(String, String, usize)> = Vec::new();
        let mut seen_uid: HashSet<String> = HashSet::new();
        for entry in &lb.entries {
            if let Some(ref uid) = entry.student_id {
                if !uid.trim().is_empty() && seen_uid.insert(uid.clone()) {
                    eligible_winners.push((uid.clone(), entry.name.clone(), entry.rank));
                    if eligible_winners.len() >= 3 {
                        break;
                    }
                }
            }
        }

        if eligible_winners.is_empty() {
            // No eligible logged-in students: refund 100% remaining back to creator
            let creator_id = pool
                .funded_by
                .as_deref()
                .unwrap_or(&exam_before.creator_id);
            let idemp = format!("bounty_jackpot_refund:{exam_id}");
            let tx = run_mlc_transaction(
                db,
                MlcTxSpec {
                    user_id: creator_id.to_string(),
                    idempotency_key: idemp.clone(),
                    kind: "BOUNTY_REFUND".to_string(),
                    delta_mlc: remaining,
                    flow_type: Some("transfer".to_string()),
                    metadata: json!({
                        "exam_id": exam_id,
                        "title_vi": format!("Hoàn trả Quỹ thưởng chung cuộc đề \"{}\" (chưa có thí sinh đăng nhập)", exam_before.title),
                    }),
                    ..Default::default()
                },
            )
            .await?;
            refunded_to_creator = remaining;
            new_payouts.push(BountyPayoutRecord {
                user_id: creator_id.to_string(),
                display_name: exam_before.creator_name.clone(),
                rank: 0,
                payout_type: "CREATOR_REFUND".to_string(),
                amount_mlc: remaining,
                idempotency_key: idemp,
                paid_at: now.clone(),
            });
            let ws_patch = build_wallet_ws_patch(&tx.wallet, "bounty_refund", &[]);
            state
                .realtime
                .push_user(creator_id, RealtimeEvent::new("wallet:updated", None, ws_patch));
        } else {
            let shares = compute_jackpot_distribution(
                remaining,
                pool.jackpot_splits_pct,
                eligible_winners.len(),
            );
            for (idx, ((uid, name, rank), amount)) in
                eligible_winners.into_iter().zip(shares.into_iter()).enumerate()
            {
                if amount <= 0 {
                    continue;
                }
                let idemp = format!("bounty_jackpot:{exam_id}:slot_{idx}:{uid}");
                let tx = run_mlc_transaction(
                    db,
                    MlcTxSpec {
                        user_id: uid.clone(),
                        idempotency_key: idemp.clone(),
                        kind: "BOUNTY_FINAL_JACKPOT".to_string(),
                        delta_mlc: amount,
                        flow_type: Some("faucet".to_string()),
                        metadata: json!({
                            "exam_id": exam_id,
                            "rank": rank,
                            "title_vi": format!("Thưởng chung cuộc Hạng #{rank} đề thi \"{}\"", exam_before.title),
                        }),
                        ..Default::default()
                    },
                )
                .await?;
                total_disbursed += amount;
                new_payouts.push(BountyPayoutRecord {
                    user_id: uid.clone(),
                    display_name: name,
                    rank,
                    payout_type: "FINAL_JACKPOT".to_string(),
                    amount_mlc: amount,
                    idempotency_key: idemp,
                    paid_at: now.clone(),
                });
                let ws_patch = build_wallet_ws_patch(&tx.wallet, "bounty_final_jackpot", &[]);
                state
                    .realtime
                    .push_user(&uid, RealtimeEvent::new("wallet:updated", None, ws_patch));
            }
        }
    }

    let mut all_payouts = pool.settlement_summary;
    all_payouts.extend(new_payouts.clone());
    let bson_summary = to_bson(&all_payouts).unwrap_or(mongodb::bson::Bson::Array(Vec::new()));

    exams_col
        .update_one(
            doc! { "id": exam_id },
            doc! {
                "$set": {
                    "bounty_pool.status": "SETTLED",
                    "bounty_pool.remaining_balance": 0_i64,
                    "bounty_pool.settled_at": &now,
                    "bounty_pool.settlement_summary": bson_summary,
                    "updated_at": &now,
                }
            },
        )
        .await?;

    state
        .cache
        .invalidate_exam(&exam_before.share_code, &exam_before.id)
        .await;

    Ok(BountySettlementResult {
        settled: true,
        already_settled: false,
        total_disbursed_mlc: total_disbursed,
        refunded_to_creator_mlc: refunded_to_creator,
        payouts: new_payouts,
    })
}

/// Checks if an exam has an `ACTIVE` bounty pool past `available_to` and triggers lazy settlement.
pub async fn maybe_lazy_settle_exam_bounty(state: &AppState, db: &Database, exam: &Exam) -> bool {
    let Some(ref pool) = exam.bounty_pool else {
        return false;
    };
    if !pool.enabled || pool.status != BountyPoolStatus::Active {
        return false;
    }
    let Some(close_ms) = parse_iso_ms(exam.available_to.as_deref()) else {
        return false;
    };
    let now_ms = chrono::Utc::now().timestamp_millis();
    if now_ms < close_ms {
        return false;
    }
    match settle_exam_bounty_jackpot(state, db, &exam.id, false).await {
        Ok(res) => res.settled,
        Err(e) => {
            tracing::warn!(exam_id = %exam.id, error = %e, "Lazy bounty settlement failed");
            false
        }
    }
}

/// Spawns periodic Tokio background sweeper (every 30s) that settles any `ACTIVE` bounty pool
/// whose `available_to` close time has passed.
pub fn spawn_bounty_settlement_sweeper(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(30));
        loop {
            interval.tick().await;
            let Ok(db) = state.db.get().await else {
                continue;
            };
            let Ok(cursor) = db
                .collection::<Exam>("exams")
                .find(doc! {
                    "bounty_pool.status": "ACTIVE",
                    "available_to": { "$ne": null },
                    "deleted_at": null,
                })
                .limit(50)
                .await
            else {
                continue;
            };
            let Ok(exams) = cursor.try_collect::<Vec<Exam>>().await else {
                continue;
            };
            let now_ms = chrono::Utc::now().timestamp_millis();
            for exam in exams {
                if let Some(close_ms) = parse_iso_ms(exam.available_to.as_deref()) {
                    if now_ms >= close_ms {
                        if let Err(e) = settle_exam_bounty_jackpot(&state, &db, &exam.id, false).await {
                            tracing::warn!(exam_id = %exam.id, error = %e, "Background bounty sweeper failed");
                        }
                    }
                }
            }
        }
    });
}

// =========================================================================
// 3. HTTP HANDLERS: BOUNTY FUND, SETTLE, EXAM ROOM SHOP & CURSOR LEDGER
// =========================================================================

#[derive(Deserialize)]
pub struct FundBountyRequest {
    pub total_funded: i64,
    #[serde(default)]
    pub top1_milestone_reward: i64,
    #[serde(default = "default_true_bounty")]
    pub one_time_per_user: bool,
    #[serde(default = "default_splits")]
    pub jackpot_splits_pct: [i64; 3],
}

fn default_true_bounty() -> bool {
    true
}

fn default_splits() -> [i64; 3] {
    [100, 0, 0]
}

/// `POST /api/exams/{id}/bounty/fund` — Creator funds or tops up Exam Bounty Pool atomically.
pub async fn fund_exam_bounty_endpoint(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<FundBountyRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    let spec = ExamBountyPool {
        enabled: true,
        total_funded: req.total_funded,
        remaining_balance: req.total_funded,
        status: BountyPoolStatus::Active,
        top1_milestone_reward: req.top1_milestone_reward,
        one_time_per_user: req.one_time_per_user,
        jackpot_splits_pct: req.jackpot_splits_pct,
        ..Default::default()
    };
    let updated_pool = fund_exam_bounty_escrow(&state, &db, &auth.user.id, &exam, &spec).await?;
    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;
    Ok(Json(json!({
        "ok": true,
        "bounty_pool": updated_pool,
        "wallet_balance": wallet.balance,
    })))
}

/// `POST /api/exams/{id}/bounty/settle` — Teacher clicks "Đóng đề & Chốt thưởng".
pub async fn settle_exam_bounty_endpoint(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    let res = settle_exam_bounty_jackpot(&state, &db, &exam.id, true).await?;
    let updated_exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": &exam.id })
        .await?;
    Ok(Json(json!({
        "ok": true,
        "settlement": res,
        "bounty_pool": updated_exam.and_then(|e| e.bounty_pool),
    })))
}

// =========================================================================
// 4. DB-BACKED EXAM ROOM SHOP (Themes + Custom Exam Effects, Anti-Inflation Prices)
// =========================================================================

pub fn default_exam_shop_items() -> Vec<ExamShopItemDoc> {
    vec![
        // ── Chủ đề Phòng thi (500 – 1.500 MLC) ──────────────────────────
        ExamShopItemDoc {
            id: "exam_theme_default".into(),
            category: "exam_theme".into(),
            name: "Phòng thi Tiêu chuẩn".into(),
            description: "Giao diện phòng thi sáng rõ, tối ưu đọc đề dài và chống mỏi mắt.".into(),
            price_mlc: 0,
            rarity: "common".into(),
            skin_key: "default".into(),
            preview_colors: vec!["#F8FAFC".into(), "#FFFFFF".into(), "#4F46E5".into()],
            sort_order: 1,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "exam_theme_minimal_zen".into(),
            category: "exam_theme".into(),
            name: "Minimalist Zen".into(),
            description: "Không gian tĩnh tâm tối giản, giảm nhiễu thị giác để tập trung sâu.".into(),
            price_mlc: 500,
            rarity: "rare".into(),
            skin_key: "minimal-zen".into(),
            preview_colors: vec!["#F5F5F0".into(), "#FFFFFF".into(), "#0F766E".into()],
            sort_order: 2,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "exam_theme_pastel".into(),
            category: "exam_theme".into(),
            name: "Pastel Dịu Mắt".into(),
            description: "Tông oải hương và bạc hà nhẹ nhàng giúp giảm áp lực phòng thi.".into(),
            price_mlc: 650,
            rarity: "rare".into(),
            skin_key: "pastel".into(),
            preview_colors: vec!["#FAF5FF".into(), "#FFFFFF".into(), "#9333EA".into()],
            sort_order: 3,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "exam_theme_classic_paper".into(),
            category: "exam_theme".into(),
            name: "Giấy thi Cổ điển".into(),
            description: "Mô phỏng giấy đề thi ngà ấm thanh lịch với kiểu chữ học thuật chuẩn mực.".into(),
            price_mlc: 800,
            rarity: "epic".into(),
            skin_key: "classic-paper".into(),
            preview_colors: vec!["#F7F1E3".into(), "#FFFDF7".into(), "#9A3412".into()],
            sort_order: 4,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "exam_theme_cyberpunk_neon".into(),
            category: "exam_theme".into(),
            name: "Cyberpunk Neon".into(),
            description: "Phòng thi tương lai với viền neon lam-hồng sắc nét và độ tương phản cao.".into(),
            price_mlc: 1200,
            rarity: "legendary".into(),
            skin_key: "cyberpunk-neon".into(),
            preview_colors: vec!["#090614".into(), "#EC4899".into(), "#06B6D4".into()],
            sort_order: 5,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "exam_theme_galaxy".into(),
            category: "exam_theme".into(),
            name: "Vũ trụ Galaxy".into(),
            description: "Nền tinh vân sâu thẳm điểm ánh sao cực quang đầy cảm hứng chinh phục điểm 10.".into(),
            price_mlc: 1500,
            rarity: "mythic".into(),
            skin_key: "galaxy".into(),
            preview_colors: vec!["#07091A".into(), "#6366F1".into(), "#22D3EE".into()],
            sort_order: 6,
            is_active: true,
        },
        // ── Hiệu ứng chọn đáp án (150 – 280 MLC) ────────────────────────
        ExamShopItemDoc {
            id: "ans_fx_default".into(),
            category: "answer_effect".into(),
            name: "Phản hồi Chuẩn".into(),
            description: "Đổi màu khung đáp án sắc nét tức thì khi chọn.".into(),
            price_mlc: 0,
            rarity: "common".into(),
            skin_key: "default".into(),
            preview_colors: vec!["#4F46E5".into(), "#EEF2FF".into()],
            sort_order: 10,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "ans_fx_ripple".into(),
            category: "answer_effect".into(),
            name: "Sóng sáng Phản hồi".into(),
            description: "Vòng sóng lan tỏa nhẹ mỗi khi bạn chốt phương án trả lời.".into(),
            price_mlc: 150,
            rarity: "common".into(),
            skin_key: "ripple".into(),
            preview_colors: vec!["#0EA5E9".into(), "#38BDF8".into()],
            sort_order: 11,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "ans_fx_neon_pulse".into(),
            category: "answer_effect".into(),
            name: "Xung Điện Quang".into(),
            description: "Nhịp sáng viền năng lượng sắc lẹm tạo cảm giác chắc chắn từng câu.".into(),
            price_mlc: 220,
            rarity: "rare".into(),
            skin_key: "neon-pulse".into(),
            preview_colors: vec!["#EC4899".into(), "#22D3EE".into()],
            sort_order: 12,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "ans_fx_starlight".into(),
            category: "answer_effect".into(),
            name: "Hạt Sao Hội Tụ".into(),
            description: "Ánh kim tinh tế nổi bật trên ô đáp án đang được chọn.".into(),
            price_mlc: 280,
            rarity: "epic".into(),
            skin_key: "starlight".into(),
            preview_colors: vec!["#F59E0B".into(), "#FDE68A".into()],
            sort_order: 13,
            is_active: true,
        },
        // ── Hiệu ứng chuyển câu (160 – 240 MLC) ─────────────────────────
        ExamShopItemDoc {
            id: "trans_fx_default".into(),
            category: "transition_effect".into(),
            name: "Chuyển câu Nhanh".into(),
            description: "Chuyển trực tiếp đến câu tiếp theo không độ trễ.".into(),
            price_mlc: 0,
            rarity: "common".into(),
            skin_key: "default".into(),
            preview_colors: vec!["#64748B".into(), "#E2E8F0".into()],
            sort_order: 20,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "trans_fx_smooth_slide".into(),
            category: "transition_effect".into(),
            name: "Trượt Mượt Lụa".into(),
            description: "Chuyển khung câu hỏi mượt mà theo trục dọc chuẩn 60–120FPS.".into(),
            price_mlc: 160,
            rarity: "common".into(),
            skin_key: "smooth-slide".into(),
            preview_colors: vec!["#6366F1".into(), "#A5B4FC".into()],
            sort_order: 21,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "trans_fx_spotlight".into(),
            category: "transition_effect".into(),
            name: "Tiêu Điểm Ánh Sáng".into(),
            description: "Làm nổi bật câu hỏi đang làm bằng quầng sáng tập trung tinh tế.".into(),
            price_mlc: 240,
            rarity: "rare".into(),
            skin_key: "spotlight".into(),
            preview_colors: vec!["#10B981".into(), "#6EE7B7".into()],
            sort_order: 22,
            is_active: true,
        },
        // ── Giao diện đồng hồ đếm ngược (150 – 260 MLC) ─────────────────
        ExamShopItemDoc {
            id: "timer_skin_default".into(),
            category: "timer_skin".into(),
            name: "Đồng hồ Chuẩn".into(),
            description: "Đồng hồ số đơn sắc dễ đọc, tự đổi màu khi sắp hết giờ.".into(),
            price_mlc: 0,
            rarity: "common".into(),
            skin_key: "default".into(),
            preview_colors: vec!["#0F172A".into(), "#E2E8F0".into()],
            sort_order: 30,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "timer_skin_minimal".into(),
            category: "timer_skin".into(),
            name: "Nhịp Thở Tối Giản".into(),
            description: "Khung thời gian thanh mảnh nhẹ mắt giúp giữ nhịp bình tĩnh.".into(),
            price_mlc: 150,
            rarity: "common".into(),
            skin_key: "minimal".into(),
            preview_colors: vec!["#0D9488".into(), "#CCFBF1".into()],
            sort_order: 31,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "timer_skin_flip".into(),
            category: "timer_skin".into(),
            name: "Đồng hồ Lật Số Cổ Điển".into(),
            description: "Kiểu ô lật số đậm nét như đồng hồ thi đấu chuyên nghiệp.".into(),
            price_mlc: 200,
            rarity: "rare".into(),
            skin_key: "flip".into(),
            preview_colors: vec!["#1E293B".into(), "#F59E0B".into()],
            sort_order: 32,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "timer_skin_neon_ring".into(),
            category: "timer_skin".into(),
            name: "Vòng Năng Lượng Tiến Độ".into(),
            description: "Viền sáng neon theo tiến độ thời gian còn lại cực kỳ trực quan.".into(),
            price_mlc: 260,
            rarity: "epic".into(),
            skin_key: "neon-ring".into(),
            preview_colors: vec!["#06B6D4".into(), "#8B5CF6".into()],
            sort_order: 33,
            is_active: true,
        },
        // ── Hiệu ứng ăn mừng khi nộp bài (180 – 300 MLC) ────────────────
        ExamShopItemDoc {
            id: "celeb_fx_default".into(),
            category: "celebration_effect".into(),
            name: "Pháo Giấy Cơ Bản".into(),
            description: "Chúc mừng gọn nhẹ khi đạt kết quả tốt sau bài thi.".into(),
            price_mlc: 0,
            rarity: "common".into(),
            skin_key: "default".into(),
            preview_colors: vec!["#10B981".into(), "#4F46E5".into()],
            sort_order: 40,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "celeb_fx_gold_confetti".into(),
            category: "celebration_effect".into(),
            name: "Pháo Giấy Hoàng Kim".into(),
            description: "Cơn mưa ánh kim lấp lánh tôn vinh thành tích cao của bạn.".into(),
            price_mlc: 180,
            rarity: "rare".into(),
            skin_key: "gold-confetti".into(),
            preview_colors: vec!["#F59E0B".into(), "#FDE047".into()],
            sort_order: 41,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "celeb_fx_aurora".into(),
            category: "celebration_effect".into(),
            name: "Cực Quang Chiến Thắng".into(),
            description: "Dải hào quang bắc cực rực rỡ tỏa sáng quanh bảng điểm.".into(),
            price_mlc: 250,
            rarity: "epic".into(),
            skin_key: "aurora".into(),
            preview_colors: vec!["#22D3EE".into(), "#A855F7".into()],
            sort_order: 42,
            is_active: true,
        },
        ExamShopItemDoc {
            id: "celeb_fx_galaxy_fireworks".into(),
            category: "celebration_effect".into(),
            name: "Pháo Hoa Tinh Vân".into(),
            description: "Màn pháo hoa tinh tú bùng nổ mượt mà khi nộp bài đạt điểm cao.".into(),
            price_mlc: 300,
            rarity: "legendary".into(),
            skin_key: "galaxy-fireworks".into(),
            preview_colors: vec!["#EC4899".into(), "#6366F1".into(), "#FBBF24".into()],
            sort_order: 43,
            is_active: true,
        },
    ]
}

/// Idempotently seeds real Exam Room Shop items into MongoDB `exam_shop_items` on server startup.
pub async fn seed_exam_shop_items(db: &Database) {
    let col = db.collection::<ExamShopItemDoc>("exam_shop_items");
    for item in default_exam_shop_items() {
        let _ = col
            .update_one(
                doc! { "id": &item.id },
                doc! {
                    "$setOnInsert": to_bson(&item).unwrap_or(mongodb::bson::Bson::Null)
                },
            )
            .upsert(true)
            .await;
    }
}

/// `GET /api/economy/exam-shop` — Real DB-backed Exam Room Themes & Effects catalog + ownership state.
pub async fn get_exam_shop(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<ExamShopItemDoc>("exam_shop_items");
    let mut items = col
        .find(doc! { "is_active": true })
        .sort(doc! { "sort_order": 1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    if items.is_empty() {
        seed_exam_shop_items(&db).await;
        items = col
            .find(doc! { "is_active": true })
            .sort(doc! { "sort_order": 1 })
            .await?
            .try_collect::<Vec<_>>()
            .await?;
    }

    let (owned_set, exam_equipped, balance) = if let Some(ref user) = opt_auth.0 {
        let w = get_or_init_wallet(&db, &user.id).await?;
        let set: HashSet<String> = w.owned_items.into_iter().collect();
        (set, w.exam_equipped, w.balance)
    } else {
        (HashSet::new(), ExamEquippedLoadout::default(), 0)
    };

    let enriched: Vec<serde_json::Value> = items
        .into_iter()
        .map(|it| {
            let owned = it.price_mlc == 0 || owned_set.contains(&it.id);
            let equipped = match it.category.as_str() {
                "exam_theme" => {
                    exam_equipped.exam_theme == it.id
                        || (exam_equipped.exam_theme.is_empty() && it.price_mlc == 0)
                }
                "answer_effect" => {
                    exam_equipped.answer_effect == it.id
                        || (exam_equipped.answer_effect.is_empty() && it.price_mlc == 0)
                }
                "transition_effect" => {
                    exam_equipped.transition_effect == it.id
                        || (exam_equipped.transition_effect.is_empty() && it.price_mlc == 0)
                }
                "timer_skin" => {
                    exam_equipped.timer_skin == it.id
                        || (exam_equipped.timer_skin.is_empty() && it.price_mlc == 0)
                }
                "celebration_effect" => {
                    exam_equipped.celebration_effect == it.id
                        || (exam_equipped.celebration_effect.is_empty() && it.price_mlc == 0)
                }
                _ => false,
            };
            json!({
                "id": it.id,
                "category": it.category,
                "name": it.name,
                "description": it.description,
                "price_mlc": it.price_mlc,
                "rarity": it.rarity,
                "skin_key": it.skin_key,
                "preview_colors": it.preview_colors,
                "owned": owned,
                "equipped": equipped,
            })
        })
        .collect();

    Ok(Json(json!({
        "items": enriched,
        "exam_equipped": exam_equipped,
        "balance": balance,
    })))
}

#[derive(Deserialize)]
pub struct PurchaseExamShopRequest {
    pub item_id: String,
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

/// `POST /api/economy/exam-shop/purchase` — Atomic DB purchase for Exam Room skins/effects.
pub async fn purchase_exam_shop_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PurchaseExamShopRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let item_id = req.item_id.trim();
    let item = db
        .collection::<ExamShopItemDoc>("exam_shop_items")
        .find_one(doc! { "id": item_id, "is_active": true })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy vật phẩm phòng thi này."))?;

    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;
    if item.price_mlc == 0 || wallet.owned_items.iter().any(|x| x == &item.id) {
        return Ok(Json(json!({
            "ok": true,
            "purchased": false,
            "already_owned": true,
            "balance": wallet.balance,
            "item_id": item.id,
            "exam_equipped": wallet.exam_equipped,
        })));
    }

    let idemp = req
        .idempotency_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 128)
        .map(str::to_string)
        .unwrap_or_else(|| format!("exam_shop_buy:{}:{}", auth.user.id, item.id));

    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: idemp,
            kind: "SHOP_PURCHASE".to_string(),
            delta_mlc: -item.price_mlc,
            grant_items: vec![item.id.clone()],
            flow_type: Some("sink".to_string()),
            metadata: json!({
                "item_id": item.id,
                "category": item.category,
                "title_vi": format!("Mua giao diện phòng thi \"{}\"", item.name),
                "price_mlc": item.price_mlc,
            }),
            ..Default::default()
        },
    )
    .await?;

    let ws_patch = build_wallet_ws_patch(&outcome.wallet, "exam_shop_purchase", &[item.id.clone()]);
    state
        .realtime
        .push_user(&auth.user.id, RealtimeEvent::new("wallet:updated", None, ws_patch));

    Ok(Json(json!({
        "ok": true,
        "purchased": !outcome.duplicate,
        "already_owned": outcome.duplicate,
        "balance": outcome.wallet.balance,
        "owned_items": outcome.wallet.owned_items,
        "exam_equipped": outcome.wallet.exam_equipped,
        "item_id": item.id,
    })))
}

#[derive(Deserialize)]
pub struct EquipExamShopRequest {
    pub item_id: String,
}

/// `PUT /api/economy/exam-shop/equip` — Equips an owned (or free) Exam Room skin/effect.
pub async fn equip_exam_shop_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<EquipExamShopRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let item = db
        .collection::<ExamShopItemDoc>("exam_shop_items")
        .find_one(doc! { "id": req.item_id.trim(), "is_active": true })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy vật phẩm phòng thi này."))?;

    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;
    if item.price_mlc > 0 && !wallet.owned_items.iter().any(|x| x == &item.id) {
        return Err(AppError::item_not_owned(
            item.id.clone(),
            "Bạn chưa sở hữu vật phẩm phòng thi này.",
        ));
    }

    let field_path = match item.category.as_str() {
        "exam_theme" => "exam_equipped.exam_theme",
        "answer_effect" => "exam_equipped.answer_effect",
        "transition_effect" => "exam_equipped.transition_effect",
        "timer_skin" => "exam_equipped.timer_skin",
        "celebration_effect" => "exam_equipped.celebration_effect",
        _ => {
            return Err(AppError::validation(
                "INVALID_CATEGORY",
                "Danh mục phòng thi không hợp lệ.",
            ));
        }
    };

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let updated = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one_and_update(
            doc! { "user_id": &auth.user.id },
            doc! {
                "$set": {
                    field_path: &item.id,
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                },
                "$inc": { "version": 1_i64 },
            },
        )
        .return_document(ReturnDocument::After)
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ví."))?;

    Ok(Json(json!({
        "ok": true,
        "exam_equipped": updated.exam_equipped,
        "balance": updated.balance,
    })))
}

// =========================================================================
// 5. UNIFIED TRANSPARENT TRANSACTION LEDGER (CURSOR-BASED PAGINATION)
// =========================================================================

#[derive(Deserialize, Default)]
pub struct MlcLedgerQuery {
    pub cursor: Option<String>,
    pub limit: Option<i64>,
    pub tx_type: Option<String>,
    pub exam_id: Option<String>,
}

/// `GET /api/economy/mlc-ledger` — Cursor-based financial audit trail for Students & Creators.
pub async fn list_mlc_ledger(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<MlcLedgerQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let limit = q.limit.unwrap_or(20).clamp(1, 100);
    let mut filter = doc! { "user_id": &auth.user.id };

    if let Some(ref tt) = q.tx_type {
        let trimmed = tt.trim().to_ascii_uppercase();
        if !trimmed.is_empty() && trimmed != "ALL" {
            if trimmed == "BOUNTY" {
                filter.insert(
                    "tx_type",
                    doc! { "$in": ["BOUNTY_FUND_ESCROW", "BOUNTY_TOP1_MILESTONE", "BOUNTY_FINAL_JACKPOT", "BOUNTY_REFUND"] },
                );
            } else if trimmed == "EXAM" {
                filter.insert(
                    "tx_type",
                    doc! { "$in": ["EXAM_SCORE_REWARD", "BOUNTY_TOP1_MILESTONE", "BOUNTY_FINAL_JACKPOT"] },
                );
            } else {
                filter.insert("tx_type", trimmed);
            }
        }
    }
    if let Some(ref eid) = q.exam_id {
        let trimmed = eid.trim();
        if !trimmed.is_empty() {
            filter.insert("exam_id", trimmed);
        }
    }
    if let Some(ref raw_cur) = q.cursor {
        if let Some((ts_str, id_str)) = raw_cur.trim().split_once('|') {
            if let Ok(ts) = ts_str.parse::<i64>() {
                filter.insert(
                    "$or",
                    vec![
                        doc! { "created_at_ms": { "$lt": ts } },
                        doc! { "created_at_ms": ts, "id": { "$lt": id_str } },
                    ],
                );
            }
        }
    }

    let mut rows = db
        .collection::<MlcLedgerDoc>("mlc_ledger")
        .find(filter)
        .sort(doc! { "created_at_ms": -1, "id": -1 })
        .limit(limit + 1)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let has_more = rows.len() > limit as usize;
    if has_more {
        rows.truncate(limit as usize);
    }
    let next_cursor = if has_more {
        rows.last().map(|r| format!("{}|{}", r.created_at_ms, r.id))
    } else {
        None
    };

    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;
    Ok(Json(json!({
        "items": rows,
        "has_more": has_more,
        "hasMore": has_more,
        "next_cursor": next_cursor,
        "balance": wallet.balance,
        "daily_mlc_earned": wallet.daily_mlc_earned,
        "daily_mlc_cap": state.config.mlc_daily_cap,
    })))
}

/// Builds a standardized `MlcLedgerDoc` from an `MlcTxSpec` & outcome (mirrored inside `economy_tx.rs`).
pub fn build_mlc_ledger_doc(
    user_id: &str,
    idempotency_key: &str,
    kind: &str,
    delta_mlc: i64,
    balance_after: i64,
    metadata: &serde_json::Value,
    now: &str,
    now_ms: i64,
) -> MlcLedgerDoc {
    let tx_type = match kind {
        "EXAM_SCORE_REWARD"
        | "BOUNTY_FUND_ESCROW"
        | "BOUNTY_TOP1_MILESTONE"
        | "BOUNTY_FINAL_JACKPOT"
        | "BOUNTY_REFUND"
        | "SHOP_PURCHASE" => kind.to_string(),
        k if k.contains("purchase") || k.contains("shop") => "SHOP_PURCHASE".to_string(),
        k if k.contains("exam") => "EXAM_SCORE_REWARD".to_string(),
        _ => "OTHER".to_string(),
    };
    let exam_id = metadata
        .get("exam_id")
        .and_then(|v| v.as_str())
        .map(str::to_string);
    let title_vi = metadata
        .get("title_vi")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| match tx_type.as_str() {
            "EXAM_SCORE_REWARD" => "Thưởng điểm hoàn thành bài thi".to_string(),
            "BOUNTY_FUND_ESCROW" => "Nạp Quỹ thưởng Đề thi".to_string(),
            "BOUNTY_TOP1_MILESTONE" => "Thưởng nóng chạm Top 1".to_string(),
            "BOUNTY_FINAL_JACKPOT" => "Thưởng chung cuộc Bảng xếp hạng".to_string(),
            "BOUNTY_REFUND" => "Hoàn trả phần dư Quỹ thưởng".to_string(),
            "SHOP_PURCHASE" => "Mua sắm vật phẩm Cửa hàng".to_string(),
            _ => format!("Giao dịch Xu MLC ({kind})"),
        });

    MlcLedgerDoc {
        id: Uuid::new_v4().to_string(),
        idempotency_key: idempotency_key.to_string(),
        user_id: user_id.to_string(),
        exam_id,
        tx_type,
        direction: if delta_mlc >= 0 {
            "CREDIT".to_string()
        } else {
            "DEBIT".to_string()
        },
        amount: delta_mlc,
        balance_after,
        title_vi,
        metadata: metadata.clone(),
        created_at: now.to_string(),
        created_at_ms: now_ms,
    }
}

// =========================================================================
// 6. UNIT & CONCURRENCY TESTS (`tokio::join!` FOR MILESTONE & JACKPOT)
// =========================================================================

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use tokio::sync::Mutex;

    /// In-memory transactional bounty harness mirroring MongoDB's exact atomic gates:
    /// - Unique index on `(exam_id, user_id, claim_type)` for Milestone claims
    /// - Conditional `$gte` pool decrement
    /// - Atomic `ACTIVE -> SETTLING -> SETTLED` status lock for Final Jackpot
    /// - Unique `idempotency_key` ledger table
    struct AtomicBountyEngine {
        remaining_balance: i64,
        status: BountyPoolStatus,
        milestone_reward: i64,
        one_time_per_user: bool,
        jackpot_splits_pct: [i64; 3],
        claims_unique: HashSet<(String, String, String)>,
        ledger_idempotency: HashSet<String>,
        wallets: HashMap<String, i64>,
    }

    impl AtomicBountyEngine {
        fn new(initial_pool: i64, milestone_reward: i64, splits: [i64; 3]) -> Self {
            Self {
                remaining_balance: initial_pool,
                status: BountyPoolStatus::Active,
                milestone_reward,
                one_time_per_user: true,
                jackpot_splits_pct: splits,
                claims_unique: HashSet::new(),
                ledger_idempotency: HashSet::new(),
                wallets: HashMap::new(),
            }
        }

        fn try_claim_top1(&mut self, exam_id: &str, user_id: &str, req_id: &str) -> i64 {
            if self.status != BountyPoolStatus::Active || self.milestone_reward <= 0 {
                return 0;
            }
            let claim_type = if self.one_time_per_user {
                "TOP1_MILESTONE".to_string()
            } else {
                format!("TOP1_MILESTONE:{req_id}")
            };
            let key = (exam_id.to_string(), user_id.to_string(), claim_type.clone());
            // Unique index gate
            if !self.claims_unique.insert(key.clone()) {
                return 0;
            }
            // Conditional $gte pool decrement
            if self.remaining_balance < self.milestone_reward {
                self.claims_unique.remove(&key);
                return 0;
            }
            let idemp = format!("bounty_top1:{exam_id}:{user_id}:{claim_type}");
            if !self.ledger_idempotency.insert(idemp) {
                return 0;
            }
            self.remaining_balance -= self.milestone_reward;
            *self.wallets.entry(user_id.to_string()).or_insert(0) += self.milestone_reward;
            self.milestone_reward
        }

        fn try_settle_jackpot(&mut self, exam_id: &str, winners: &[&str], creator_id: &str) -> i64 {
            // Atomic ACTIVE -> SETTLING lock
            if self.status != BountyPoolStatus::Active {
                return 0;
            }
            self.status = BountyPoolStatus::Settling;
            let pool_rem = self.remaining_balance;
            let mut disbursed = 0_i64;

            if pool_rem > 0 {
                if winners.is_empty() {
                    let idemp = format!("bounty_jackpot_refund:{exam_id}");
                    if self.ledger_idempotency.insert(idemp) {
                        *self.wallets.entry(creator_id.to_string()).or_insert(0) += pool_rem;
                        disbursed += pool_rem;
                    }
                } else {
                    let shares = compute_jackpot_distribution(
                        pool_rem,
                        self.jackpot_splits_pct,
                        winners.len(),
                    );
                    for (idx, (&uid, &amt)) in winners.iter().zip(shares.iter()).enumerate() {
                        if amt <= 0 {
                            continue;
                        }
                        let idemp = format!("bounty_jackpot:{exam_id}:slot_{idx}:{uid}");
                        if self.ledger_idempotency.insert(idemp) {
                            *self.wallets.entry(uid.to_string()).or_insert(0) += amt;
                            disbursed += amt;
                        }
                    }
                }
            }

            self.remaining_balance = 0;
            self.status = BountyPoolStatus::Settled;
            disbursed
        }
    }

    #[test]
    fn exam_score_mlc_floor_delta_and_daily_cap_invariants() {
        // 8.50 / 10.00 -> 85 MLC; 10.00 / 10.00 -> 100 MLC; 7.25 / 10.00 -> 73 MLC
        assert_eq!(compute_exam_score_mlc(850, 1000), 85);
        assert_eq!(compute_exam_score_mlc(1000, 1000), 100);
        assert_eq!(compute_exam_score_mlc(725, 1000), 73);
        assert_eq!(score_10_to_mlc_i64(8.5), 85);
        // Non-10 max score normalizes cleanly (e.g., 17/20 = 8.5/10 -> 85 MLC)
        assert_eq!(compute_exam_score_mlc(1700, 2000), 85);

        // Layer 1: Guest gets 0 MLC
        let guest = evaluate_exam_score_reward(false, 950, 1000, 120, 10, 0, 0, 500);
        assert_eq!(guest.awarded_mlc, 0);
        assert_eq!(guest.reason, "GUEST_NO_REWARD");

        // Layer 2a: 1-second spam submit gets 0 MLC
        let spam = evaluate_exam_score_reward(true, 1000, 1000, 1, 10, 0, 0, 500);
        assert_eq!(spam.awarded_mlc, 0);
        assert_eq!(spam.reason, "DURATION_TOO_SHORT");

        // Layer 2b: First valid attempt (6.0 -> 60 MLC), repeat same/lower (5.5 -> 0), PB improvement (8.5 -> +25 delta)
        let first = evaluate_exam_score_reward(true, 600, 1000, 180, 10, 0, 0, 500);
        assert_eq!(first.awarded_mlc, 60);
        assert!(first.is_personal_best);

        let repeat_lower = evaluate_exam_score_reward(true, 550, 1000, 180, 10, 60, 60, 500);
        assert_eq!(repeat_lower.awarded_mlc, 0);
        assert_eq!(repeat_lower.reason, "NO_PERSONAL_BEST_IMPROVEMENT");

        let pb_delta = evaluate_exam_score_reward(true, 850, 1000, 200, 10, 60, 60, 500);
        assert_eq!(pb_delta.delta_mlc, 25);
        assert_eq!(pb_delta.awarded_mlc, 25);
        assert_eq!(pb_delta.reason, "PERSONAL_BEST_IMPROVEMENT");

        // Layer 3: Daily cap (500 MLC/day): user already earned 470 today, new 8.0 score (+80 delta) capped at 30!
        let capped = evaluate_exam_score_reward(true, 800, 1000, 200, 10, 0, 470, 500);
        assert_eq!(capped.delta_mlc, 80);
        assert_eq!(capped.awarded_mlc, 30);
        assert_eq!(capped.daily_remaining_after, 0);
        assert_eq!(capped.reason, "AWARDED_CAPPED_BY_DAILY_LIMIT");

        let exhausted = evaluate_exam_score_reward(true, 1000, 1000, 200, 10, 0, 500, 500);
        assert_eq!(exhausted.awarded_mlc, 0);
        assert_eq!(exhausted.reason, "DAILY_CAP_REACHED");
    }

    #[test]
    fn jackpot_integer_distribution_conserves_every_single_mlc() {
        // 1000 MLC split 60/25/15 -> 600, 250, 150
        assert_eq!(compute_jackpot_distribution(1000, [60, 25, 15], 3), vec![600, 250, 150]);
        // Odd remainder: 100 MLC split 34/33/33 -> 34 + 33 + 33 = 100; 101 MLC -> 35 + 33 + 33 = 101 (remainder -> Top 1)
        let odd = compute_jackpot_distribution(101, [34, 33, 33], 3);
        assert_eq!(odd.iter().sum::<i64>(), 101);
        assert_eq!(odd, vec![35, 33, 33]);
        // Only 1 winner -> receives 100% of remaining pool
        assert_eq!(compute_jackpot_distribution(777, [60, 25, 15], 1), vec![777]);
        // 2 winners on [60, 25, 15] -> scaled over 85 weight, remainder -> Top 1
        let two = compute_jackpot_distribution(1000, [60, 25, 15], 2);
        assert_eq!(two.iter().sum::<i64>(), 1000);
        assert!(two[0] > two[1]);
    }

    #[tokio::test]
    async fn concurrent_top1_milestone_and_final_jackpot_never_overdraw_or_double_pay() {
        // Pool has 250 MLC, Top 1 milestone = 100 MLC (so at most 2 distinct users can claim 100 MLC -> 50 MLC left!)
        let engine = Arc::new(Mutex::new(AtomicBountyEngine::new(250, 100, [60, 25, 15])));

        // Race 8 concurrent tasks: u1 x3 (duplicate user), u2 x2, u3 x2, u4 x1
        let claim_task = |eng: Arc<Mutex<AtomicBountyEngine>>, uid: &'static str, rid: &'static str| async move {
            tokio::task::yield_now().await;
            let mut guard = eng.lock().await;
            guard.try_claim_top1("exam-bounty-1", uid, rid)
        };

        let (r1, r2, r3, r4, r5, r6, r7, r8) = tokio::join!(
            claim_task(engine.clone(), "u1", "r1"),
            claim_task(engine.clone(), "u1", "r2"),
            claim_task(engine.clone(), "u1", "r3"),
            claim_task(engine.clone(), "u2", "r4"),
            claim_task(engine.clone(), "u2", "r5"),
            claim_task(engine.clone(), "u3", "r6"),
            claim_task(engine.clone(), "u3", "r7"),
            claim_task(engine.clone(), "u4", "r8"),
        );

        let milestone_total = r1 + r2 + r3 + r4 + r5 + r6 + r7 + r8;
        assert_eq!(milestone_total, 200, "Only 2 x 100 MLC can be claimed from 250 MLC pool");
        {
            let guard = engine.lock().await;
            assert_eq!(guard.remaining_balance, 50, "Pool balance must never go negative");
            // Same user u1 must never receive more than 100 MLC
            assert!(*guard.wallets.get("u1").unwrap_or(&0) <= 100);
            assert!(*guard.wallets.get("u2").unwrap_or(&0) <= 100);
        }

        // Now race 6 concurrent Final Jackpot Settlement calls via tokio::join!
        let settle_task = |eng: Arc<Mutex<AtomicBountyEngine>>| async move {
            tokio::task::yield_now().await;
            let mut guard = eng.lock().await;
            guard.try_settle_jackpot("exam-bounty-1", &["u1", "u2", "u3"], "creator-1")
        };

        let (s1, s2, s3, s4, s5, s6) = tokio::join!(
            settle_task(engine.clone()),
            settle_task(engine.clone()),
            settle_task(engine.clone()),
            settle_task(engine.clone()),
            settle_task(engine.clone()),
            settle_task(engine.clone()),
        );

        let settled_sum = s1 + s2 + s3 + s4 + s5 + s6;
        assert_eq!(settled_sum, 50, "Exactly ONE settlement executes and disburses remaining 50 MLC");
        let non_zero_settlements = [s1, s2, s3, s4, s5, s6].iter().filter(|&&x| x > 0).count();
        assert_eq!(non_zero_settlements, 1);

        let guard = engine.lock().await;
        assert_eq!(guard.status, BountyPoolStatus::Settled);
        assert_eq!(guard.remaining_balance, 0);
        let total_wallet_credits: i64 = guard.wallets.values().sum();
        assert_eq!(
            total_wallet_credits, 250,
            "Total disbursed across milestones + final jackpot must equal initial 250 MLC exactly"
        );
    }
}
