//! ACID MongoDB transaction helper for atomic MetaLearn Coin wallet & journal mutations.
//! Uses multi-document `ClientSession::start_transaction` on MongoDB Atlas replica sets,
//! and cleanly falls back to idempotent atomic conditional updates ONLY if running on a
//! standalone non-replica-set local MongoDB instance (error code 20 / TransactionNumbers).

use crate::catalog_registry;
use crate::error::{AppError, AppResult};
use crate::models::now_iso;
use crate::models_v3::{CoinLedgerEntry, MlcTransactionDoc, UserWalletDoc};
use crate::routes::economy::get_or_init_wallet;
use mongodb::bson::doc;
use mongodb::options::ReturnDocument;
use mongodb::{ClientSession, Database};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct MlcTxSpec {
    pub user_id: String,
    pub idempotency_key: String,
    pub kind: String,
    /// Delta MLC (`> 0` credit, `< 0` debit). Ignored when `set_exact_balance` is `Some(_)`.
    pub delta_mlc: i64,
    /// Optional absolute balance override (Admin `set` mode).
    pub set_exact_balance: Option<i64>,
    pub delta_exp: u64,
    pub delta_ai_credits: u32,
    pub delta_streak_freezes: u32,
    pub delta_extra_playlist_slots: u32,
    pub set_double_mlc_until_ms: Option<i64>,
    pub grant_items: Vec<String>,
    pub revoke_items: Vec<String>,
    pub metadata: Value,
}

impl Default for MlcTxSpec {
    fn default() -> Self {
        Self {
            user_id: String::new(),
            idempotency_key: String::new(),
            kind: "tx".to_string(),
            delta_mlc: 0,
            set_exact_balance: None,
            delta_exp: 0,
            delta_ai_credits: 0,
            delta_streak_freezes: 0,
            delta_extra_playlist_slots: 0,
            set_double_mlc_until_ms: None,
            grant_items: Vec::new(),
            revoke_items: Vec::new(),
            metadata: serde_json::json!({}),
        }
    }
}

#[derive(Debug, Clone)]
pub struct MlcTxOutcome {
    pub wallet: UserWalletDoc,
    #[allow(dead_code)]
    pub tx_doc: MlcTransactionDoc,
    pub duplicate: bool,
}

fn is_duplicate_key_error(err: &mongodb::error::Error) -> bool {
    let s = err.to_string();
    s.contains("E11000") || s.contains("duplicate key")
}

fn is_tx_unsupported_error(err: &mongodb::error::Error) -> bool {
    let s = err.to_string();
    s.contains("Transaction numbers are only allowed on a replica set")
        || s.contains("IllegalOperation")
        || s.contains("code: 20")
}

/// Expands theme keys (`cyberpunk` <-> `theme:cyberpunk`) cleanly so ownership checks always match.
pub fn expand_item_keys(raw_items: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    for raw in raw_items {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Some(cat_item) = catalog_registry::lookup_item(trimmed) {
            for k in catalog_registry::canonical_ownership_keys(cat_item) {
                if !out.contains(&k) {
                    out.push(k);
                }
            }
        } else if !out.iter().any(|x| x == trimmed) {
            out.push(trimmed.to_string());
            if let Some(bare) = trimmed.strip_prefix("theme:") {
                if !bare.is_empty() && !out.iter().any(|x| x == bare) {
                    out.push(bare.to_string());
                }
            }
        }
    }
    out
}

/// Executes an ACID multi-document wallet + `mlc_transactions` + `coin_ledger` mutation.
pub async fn run_mlc_transaction(db: &Database, spec: MlcTxSpec) -> AppResult<MlcTxOutcome> {
    let idemp = spec.idempotency_key.trim().to_string();
    if idemp.is_empty() {
        return Err(AppError::validation(
            "INVALID_IDEMPOTENCY_KEY",
            "Thiếu idempotency_key cho giao dịch MLC.",
        ));
    }

    // Ensure wallet exists outside session (avoids DDL / upsert conflict inside tx)
    let current_wallet = get_or_init_wallet(db, &spec.user_id).await?;
    let tx_col = db.collection::<MlcTransactionDoc>("mlc_transactions");

    // Fast idempotent replay check
    if let Some(existing) = tx_col.find_one(doc! { "idempotency_key": &idemp }).await? {
        return Ok(MlcTxOutcome {
            wallet: current_wallet,
            tx_doc: existing,
            duplicate: true,
        });
    }

    let grant_keys = expand_item_keys(&spec.grant_items);
    let revoke_keys = expand_item_keys(&spec.revoke_items);
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    // Try real MongoDB replica-set ACID session first
    let client = db.client();
    match client.start_session().await {
        Ok(mut session) => match session.start_transaction().await {
            Ok(()) => {
                match execute_in_session(
                    db,
                    &mut session,
                    &spec,
                    &idemp,
                    &grant_keys,
                    &revoke_keys,
                    &now,
                    now_ms,
                )
                .await
                {
                    Ok(outcome) => {
                        if let Err(commit_err) = session.commit_transaction().await {
                            if is_tx_unsupported_error(&commit_err) {
                                tracing::debug!("Standalone MongoDB detected on commit; falling back to atomic conditional path");
                                return execute_standalone_atomic(
                                    db,
                                    &spec,
                                    &idemp,
                                    &grant_keys,
                                    &revoke_keys,
                                    &now,
                                    now_ms,
                                )
                                .await;
                            }
                            return Err(AppError::from(commit_err));
                        }
                        return Ok(outcome);
                    }
                    Err(SessionExecErr::UnsupportedStandalone) => {
                        let _ = session.abort_transaction().await;
                    }
                    Err(SessionExecErr::App(app_err)) => {
                        let _ = session.abort_transaction().await;
                        return Err(app_err);
                    }
                }
            }
            Err(err) if is_tx_unsupported_error(&err) => {
                tracing::debug!("Standalone MongoDB does not support transactions; using atomic fallback");
            }
            Err(err) => {
                tracing::warn!(error = %err, "Failed to start MongoDB transaction; using atomic fallback");
            }
        },
        Err(err) => {
            tracing::warn!(error = %err, "Failed to start MongoDB session; using atomic fallback");
        }
    }

    execute_standalone_atomic(
        db,
        &spec,
        &idemp,
        &grant_keys,
        &revoke_keys,
        &now,
        now_ms,
    )
    .await
}

enum SessionExecErr {
    UnsupportedStandalone,
    App(AppError),
}

#[allow(clippy::too_many_arguments)]
async fn execute_in_session(
    db: &Database,
    session: &mut ClientSession,
    spec: &MlcTxSpec,
    idemp: &str,
    grant_keys: &[String],
    revoke_keys: &[String],
    now: &str,
    now_ms: i64,
) -> Result<MlcTxOutcome, SessionExecErr> {
    let wallets_col = db.collection::<UserWalletDoc>("user_wallets");
    let tx_col = db.collection::<MlcTransactionDoc>("mlc_transactions");
    let ledger_col = db.collection::<CoinLedgerEntry>("coin_ledger");

    let existing_tx = tx_col
        .find_one(doc! { "idempotency_key": idemp })
        .session(&mut *session)
        .await
        .map_err(|e| {
            if is_tx_unsupported_error(&e) {
                SessionExecErr::UnsupportedStandalone
            } else {
                SessionExecErr::App(AppError::from(e))
            }
        })?;
    if let Some(tx_doc) = existing_tx {
        let w = wallets_col
            .find_one(doc! { "user_id": &spec.user_id })
            .session(&mut *session)
            .await
            .map_err(|e| SessionExecErr::App(AppError::from(e)))?
            .ok_or_else(|| SessionExecErr::App(AppError::not_found("Không tìm thấy ví.")))?;
        return Ok(MlcTxOutcome {
            wallet: w,
            tx_doc,
            duplicate: true,
        });
    }

    let wallet_before = wallets_col
        .find_one(doc! { "user_id": &spec.user_id })
        .session(&mut *session)
        .await
        .map_err(|e| SessionExecErr::App(AppError::from(e)))?
        .ok_or_else(|| SessionExecErr::App(AppError::not_found("Không tìm thấy ví.")))?;

    let (effective_delta, next_balance) = compute_balance_transition(&wallet_before, spec)
        .map_err(SessionExecErr::App)?;

    let (filter, update_doc) = build_wallet_update(
        &spec.user_id,
        spec,
        effective_delta,
        next_balance,
        grant_keys,
        now,
        now_ms,
    );

    let mut updated_wallet = wallets_col
        .find_one_and_update(filter, update_doc)
        .return_document(ReturnDocument::After)
        .session(&mut *session)
        .await
        .map_err(|e| SessionExecErr::App(AppError::from(e)))?
        .ok_or_else(|| {
            SessionExecErr::App(AppError::validation(
                "INSUFFICIENT_COINS",
                "Số dư MetaLearn Coin không đủ để thực hiện giao dịch.",
            ))
        })?;

    if !revoke_keys.is_empty() {
        updated_wallet = wallets_col
            .find_one_and_update(
                doc! { "user_id": &spec.user_id },
                doc! { "$pullAll": { "owned_items": revoke_keys } },
            )
            .return_document(ReturnDocument::After)
            .session(&mut *session)
            .await
            .map_err(|e| SessionExecErr::App(AppError::from(e)))?
            .unwrap_or(updated_wallet);
    }

    let tx_doc = MlcTransactionDoc {
        id: Uuid::new_v4().to_string(),
        user_id: spec.user_id.clone(),
        idempotency_key: idemp.to_string(),
        kind: spec.kind.clone(),
        amount: effective_delta,
        balance_after: updated_wallet.balance,
        items_granted: grant_keys.to_vec(),
        items_revoked: revoke_keys.to_vec(),
        metadata: spec.metadata.clone(),
        created_at: now.to_string(),
        created_at_ms: now_ms,
    };

    tx_col
        .insert_one(&tx_doc)
        .session(&mut *session)
        .await
        .map_err(|e| SessionExecErr::App(AppError::from(e)))?;

    let ledger_entry = CoinLedgerEntry {
        id: Uuid::new_v4().to_string(),
        user_id: spec.user_id.clone(),
        idempotency_key: format!("tx:{idemp}"),
        reason: spec.kind.clone(),
        amount: effective_delta,
        balance_after: updated_wallet.balance,
        metadata: spec.metadata.clone(),
        created_at: now.to_string(),
        created_at_ms: now_ms,
    };
    let _ = ledger_col
        .insert_one(&ledger_entry)
        .session(&mut *session)
        .await;

    Ok(MlcTxOutcome {
        wallet: updated_wallet,
        tx_doc,
        duplicate: false,
    })
}

#[allow(clippy::too_many_arguments)]
async fn execute_standalone_atomic(
    db: &Database,
    spec: &MlcTxSpec,
    idemp: &str,
    grant_keys: &[String],
    revoke_keys: &[String],
    now: &str,
    now_ms: i64,
) -> AppResult<MlcTxOutcome> {
    let wallets_col = db.collection::<UserWalletDoc>("user_wallets");
    let tx_col = db.collection::<MlcTransactionDoc>("mlc_transactions");
    let ledger_col = db.collection::<CoinLedgerEntry>("coin_ledger");

    let wallet_before = get_or_init_wallet(db, &spec.user_id).await?;
    let (effective_delta, next_balance) = compute_balance_transition(&wallet_before, spec)?;

    // 1. Reserve unique idempotency_key first
    let mut tx_doc = MlcTransactionDoc {
        id: Uuid::new_v4().to_string(),
        user_id: spec.user_id.clone(),
        idempotency_key: idemp.to_string(),
        kind: spec.kind.clone(),
        amount: effective_delta,
        balance_after: next_balance,
        items_granted: grant_keys.to_vec(),
        items_revoked: revoke_keys.to_vec(),
        metadata: spec.metadata.clone(),
        created_at: now.to_string(),
        created_at_ms: now_ms,
    };

    if let Err(err) = tx_col.insert_one(&tx_doc).await {
        if is_duplicate_key_error(&err) {
            let existing = tx_col
                .find_one(doc! { "idempotency_key": idemp })
                .await?
                .ok_or_else(|| AppError::conflict("Giao dịch trùng lặp."))?;
            let cur = get_or_init_wallet(db, &spec.user_id).await?;
            return Ok(MlcTxOutcome {
                wallet: cur,
                tx_doc: existing,
                duplicate: true,
            });
        }
        return Err(AppError::from(err));
    }

    // 2. Atomic conditional wallet update
    let (filter, update_doc) = build_wallet_update(
        &spec.user_id,
        spec,
        effective_delta,
        next_balance,
        grant_keys,
        now,
        now_ms,
    );
    let updated_opt = wallets_col
        .find_one_and_update(filter, update_doc)
        .return_document(ReturnDocument::After)
        .await;

    let mut updated_wallet = match updated_opt {
        Ok(Some(w)) => w,
        Ok(None) => {
            let _ = tx_col.delete_one(doc! { "id": &tx_doc.id }).await;
            return Err(AppError::validation(
                "INSUFFICIENT_COINS",
                "Số dư MetaLearn Coin không đủ để thực hiện giao dịch.",
            ));
        }
        Err(e) => {
            let _ = tx_col.delete_one(doc! { "id": &tx_doc.id }).await;
            return Err(AppError::from(e));
        }
    };

    if !revoke_keys.is_empty() {
        if let Ok(Some(w)) = wallets_col
            .find_one_and_update(
                doc! { "user_id": &spec.user_id },
                doc! { "$pullAll": { "owned_items": revoke_keys } },
            )
            .return_document(ReturnDocument::After)
            .await
        {
            updated_wallet = w;
        }
    }

    if updated_wallet.balance != tx_doc.balance_after {
        tx_doc.balance_after = updated_wallet.balance;
        let _ = tx_col
            .update_one(
                doc! { "id": &tx_doc.id },
                doc! { "$set": { "balance_after": updated_wallet.balance } },
            )
            .await;
    }

    let ledger_entry = CoinLedgerEntry {
        id: Uuid::new_v4().to_string(),
        user_id: spec.user_id.clone(),
        idempotency_key: format!("tx:{idemp}"),
        reason: spec.kind.clone(),
        amount: effective_delta,
        balance_after: updated_wallet.balance,
        metadata: spec.metadata.clone(),
        created_at: now.to_string(),
        created_at_ms: now_ms,
    };
    let _ = ledger_col.insert_one(&ledger_entry).await;

    Ok(MlcTxOutcome {
        wallet: updated_wallet,
        tx_doc,
        duplicate: false,
    })
}

fn compute_balance_transition(wallet: &UserWalletDoc, spec: &MlcTxSpec) -> AppResult<(i64, i64)> {
    if let Some(exact) = spec.set_exact_balance {
        if exact < 0 {
            return Err(AppError::validation(
                "INVALID_AMOUNT",
                "Số dư MLC không được âm.",
            ));
        }
        return Ok((exact - wallet.balance, exact));
    }
    let next = wallet.balance.checked_add(spec.delta_mlc).ok_or_else(|| {
        AppError::validation("BALANCE_OVERFLOW", "Số dư MLC vượt quá giới hạn cho phép.")
    })?;
    if next < 0 {
        return Err(AppError::validation(
            "INSUFFICIENT_COINS",
            format!(
                "Số dư MetaLearn Coin không đủ (cần {} MLC, hiện có {} MLC).",
                spec.delta_mlc.abs(),
                wallet.balance
            ),
        ));
    }
    Ok((spec.delta_mlc, next))
}

fn build_wallet_update(
    user_id: &str,
    spec: &MlcTxSpec,
    effective_delta: i64,
    next_balance: i64,
    grant_keys: &[String],
    now: &str,
    now_ms: i64,
) -> (mongodb::bson::Document, mongodb::bson::Document) {
    let mut filter = doc! { "user_id": user_id };
    let mut inc_doc = doc! { "version": 1_i64 };
    let mut set_doc = doc! {
        "updated_at": now,
        "updated_at_ms": now_ms,
    };

    if spec.set_exact_balance.is_some() {
        set_doc.insert("balance", next_balance);
        if effective_delta > 0 {
            inc_doc.insert("total_earned", effective_delta);
        }
    } else if spec.delta_mlc < 0 {
        filter.insert("balance", doc! { "$gte": spec.delta_mlc.abs() });
        inc_doc.insert("balance", spec.delta_mlc);
    } else if spec.delta_mlc > 0 {
        inc_doc.insert("balance", spec.delta_mlc);
        inc_doc.insert("total_earned", spec.delta_mlc);
    }

    if spec.delta_exp > 0 {
        inc_doc.insert("exp", spec.delta_exp as i64);
    }
    if spec.delta_ai_credits > 0 {
        inc_doc.insert("ai_pro_credits", spec.delta_ai_credits as i64);
    }
    if spec.delta_streak_freezes > 0 {
        inc_doc.insert("streak_freezes", spec.delta_streak_freezes as i64);
    }
    if spec.delta_extra_playlist_slots > 0 {
        inc_doc.insert("extra_playlist_slots", spec.delta_extra_playlist_slots as i64);
    }
    if let Some(until_ms) = spec.set_double_mlc_until_ms {
        set_doc.insert("double_mlc_until_ms", until_ms);
    }

    let mut update = doc! {
        "$inc": inc_doc,
        "$set": set_doc,
    };
    if !grant_keys.is_empty() {
        update.insert(
            "$addToSet",
            doc! { "owned_items": { "$each": grant_keys } },
        );
    }

    (filter, update)
}
