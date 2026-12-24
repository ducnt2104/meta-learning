use crate::auth::{extract_guest_header, AuthUser, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::gemini::{
    strip_json_fences, wrap_untrusted_input, ModelTier, SYS_PROMPT_DIAGNOSTIC_SLIM,
    SYS_PROMPT_LEARNING_PATH, SYS_PROMPT_VIRTUAL_LAB,
};
use crate::labs::sanitize_virtual_lab_html;
use crate::matching::{badge_for_score, normalize_vn, rank_matches, MATCH_HIGH_THRESHOLD};
use crate::models::{
    compute_focus_purity, compute_sm2_next, now_iso, AiContentCacheEntry, ClassAssignment,
    ClassSubmission, Classroom, DiagnosticOptionMeta, DiagnosticQuestion, DistractionEvent,
    FocusSession, LearningPath, PublicDiagnosticQuestion, Sm2ReviewItem, Submission,
};
use crate::routes::learning::{check_path_access, extract_markdown_bullets, sanitize_mindmap_tree};
use crate::routes::library::find_matching_library_candidates;
use crate::state::AppState;
use crate::worker::BgJob;
use axum::extract::{Path, Query, State};
use axum::http::header;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::IntoResponse;
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, DateTime as BsonDateTime};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::convert::Infallible;
use std::time::Duration;
use tokio::sync::mpsc;
use uuid::Uuid;

const CACHE_VERSION: &str = "v2.5";

pub fn build_diag_cache_key(topic: &str, level: &str, goal: &str) -> String {
    let nt = normalize_vn(topic).split_whitespace().collect::<Vec<_>>().join(" ");
    let nl = normalize_vn(level).split_whitespace().collect::<Vec<_>>().join(" ");
    let ng = normalize_vn(goal).split_whitespace().collect::<Vec<_>>().join(" ");
    format!("diag|{CACHE_VERSION}|{nt}|{nl}|{ng}")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SlimDiagItem {
    #[serde(default)]
    pub id: String,
    #[serde(default = "default_part")]
    pub part: String,
    #[serde(alias = "content")]
    pub stem: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default, alias = "correct_index")]
    pub correct_key: usize,
    #[serde(default)]
    pub concept_tag: String,
}

fn default_part() -> String {
    "MEDIUM".to_string()
}

pub fn parse_ndjson_diag_line(line: &str, seq: usize) -> Option<DiagnosticQuestion> {
    let cleaned = line
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim()
        .trim_end_matches(',');
    if !cleaned.starts_with('{') || !cleaned.ends_with('}') {
        return None;
    }
    let item: SlimDiagItem = serde_json::from_str(cleaned).ok()?;
    let stem = item.stem.trim().to_string();
    if stem.is_empty() || item.options.len() < 2 {
        return None;
    }
    let mut opts = item.options;
    opts.truncate(4);
    let correct_idx = item.correct_key.min(opts.len().saturating_sub(1));
    let diff = match item.part.trim().to_ascii_uppercase().as_str() {
        "EASY" | "NB" | "REMEMBER" => "easy",
        "HARD" | "VD" | "VDC" | "HIGH_APPLY" => "hard",
        _ => "medium",
    }
    .to_string();
    let id = if item.id.trim().is_empty() {
        format!("q{seq}")
    } else {
        item.id.trim().to_string()
    };
    let concept = if item.concept_tag.trim().is_empty() {
        "Kiến thức cốt lõi".to_string()
    } else {
        item.concept_tag.trim().to_string()
    };
    Some(DiagnosticQuestion {
        id,
        content: stem,
        options: opts.clone(),
        correct_index: correct_idx,
        explanation: String::new(), // Deferred explanation!
        concept_tag: concept,
        difficulty: diff,
        option_diagnostics: opts
            .into_iter()
            .map(|text| DiagnosticOptionMeta {
                text,
                misconception_tag: String::new(),
                misconception_reason: String::new(),
            })
            .collect(),
    })
}

#[derive(Deserialize)]
pub struct WarmupRequest {
    pub topic: String,
    #[serde(default)]
    pub self_level: String,
    #[serde(default)]
    pub goal: String,
}

pub async fn warmup_learning(
    State(state): State<AppState>,
    Json(req): Json<WarmupRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let key = build_diag_cache_key(&req.topic, &req.self_level, &req.goal);
    if state.cache.ai_diagnostic_cache.get(&key).await.is_some() {
        state.cache.record_hit();
        return Ok(Json(json!({ "cached": true, "tier": "memory_lru" })));
    }
    if let Ok(db) = state.db.get().await {
        if let Ok(Some(_)) = db
            .collection::<AiContentCacheEntry>("ai_content_cache")
            .find_one(doc! { "cache_key": &key })
            .await
        {
            return Ok(Json(json!({ "cached": true, "tier": "mongodb_ttl" })));
        }
    }
    Ok(Json(json!({
        "cached": false,
        "ai_ready": state.gemini.summary().await.healthy > 0
    })))
}

#[derive(Deserialize)]
pub struct StreamDiagnosticRequest {
    #[serde(default)]
    pub guest_session_id: Option<String>,
    #[serde(default)]
    pub topic: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub document_text: String,
    #[serde(default = "default_level_v25")]
    pub self_level: String,
    #[serde(default = "default_goal_v25")]
    pub goal: String,
    #[serde(default)]
    pub skip_cache: bool,
}

fn default_level_v25() -> String {
    "Biết cơ bản".to_string()
}
fn default_goal_v25() -> String {
    "Hiểu bản chất".to_string()
}

pub async fn onboarding_diagnostic_stream(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Json(req): Json<StreamDiagnosticRequest>,
) -> AppResult<impl IntoResponse> {
    let guest_session_id = req
        .guest_session_id
        .clone()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    let user_id = opt_auth.0.as_ref().map(|u| u.id.clone());
    if user_id.is_none() && guest_session_id.is_none() {
        return Err(AppError::bad_request(
            "Vui lòng đăng nhập hoặc gửi guest_session_id để bắt đầu chẩn đoán.",
        ));
    }

    let topic = if !req.topic.trim().is_empty() {
        req.topic.trim().to_string()
    } else if !req.document_text.trim().is_empty() {
        let preview: String = req.document_text.trim().chars().take(60).collect();
        format!("Tài liệu: {preview}...")
    } else {
        "Chủ đề học tập".to_string()
    };

    let (tx, rx) = mpsc::channel::<(String, String)>(32);

    tokio::spawn(async move {
        let path_id = Uuid::new_v4().to_string();
        let cache_key = build_diag_cache_key(&topic, &req.self_level, &req.goal);

        // 1. Check In-Memory Moka LRU -> MongoDB ai_content_cache (< 200ms)
        let mut cached_questions: Option<(Vec<DiagnosticQuestion>, String)> = None;
        if !req.skip_cache && req.document_text.trim().is_empty() {
            if let Some(raw_json) = state.cache.ai_diagnostic_cache.get(&cache_key).await {
                if let Ok(qs) = serde_json::from_str::<Vec<DiagnosticQuestion>>(&raw_json) {
                    if !qs.is_empty() {
                        state.cache.record_hit();
                        cached_questions = Some((qs, "memory_cache".to_string()));
                    }
                }
            }
            if cached_questions.is_none() {
                if let Ok(db) = state.db.get().await {
                    let col = db.collection::<AiContentCacheEntry>("ai_content_cache");
                    if let Ok(Some(entry)) = col.find_one(doc! { "cache_key": &cache_key }).await {
                        if let Ok(qs) = serde_json::from_str::<Vec<DiagnosticQuestion>>(&entry.payload_json) {
                            if !qs.is_empty() {
                                state
                                    .cache
                                    .ai_diagnostic_cache
                                    .insert(cache_key.clone(), entry.payload_json.clone())
                                    .await;
                                let _ = col
                                    .update_one(
                                        doc! { "cache_key": &cache_key },
                                        doc! { "$inc": { "hit_count": 1 } },
                                    )
                                    .await;
                                state.cache.record_hit();
                                cached_questions = Some((qs, "mongo_cache".to_string()));
                            }
                        }
                    }
                }
            }
        }

        let mut collected: Vec<DiagnosticQuestion> = Vec::new();
        let mut source = "ai".to_string();
        let mut cache_hit = false;

        if let Some((qs, hit_src)) = cached_questions {
            cache_hit = true;
            source = hit_src.clone();
            let meta = json!({
                "path_id": path_id,
                "topic": topic,
                "cache_hit": true,
                "source": hit_src,
                "expected_total": qs.len(),
                "time_limit_seconds": 300,
            });
            let _ = tx.send(("meta".to_string(), meta.to_string())).await;
            for (idx, q) in qs.into_iter().enumerate() {
                let pub_q = PublicDiagnosticQuestion::from(&q);
                collected.push(q);
                let ev = json!({ "index": idx, "question": pub_q });
                let _ = tx.send(("question".to_string(), ev.to_string())).await;
            }
        } else {
            state.cache.record_miss();
            let has_ai = state.gemini.summary().await.healthy > 0;
            let meta = json!({
                "path_id": path_id,
                "topic": topic,
                "cache_hit": false,
                "source": if has_ai { "ai_stream" } else { "template_fallback" },
                "expected_total": 8,
                "time_limit_seconds": 300,
            });
            let _ = tx.send(("meta".to_string(), meta.to_string())).await;

            if has_ai {
                let doc_excerpt: String = req.document_text.chars().take(6000).collect();
                let user_prompt = format!(
                    "Chủ đề: {}\nMôn: {}\nLớp: {}\nMức độ: {}\nMục tiêu: {}\n{}\n\
                    Sinh đúng 8 dòng NDJSON câu hỏi trắc nghiệm chẩn đoán (q1..q3 EASY, q4..q6 MEDIUM, q7..q8 HARD). KHÔNG giải thích dài.",
                    topic,
                    req.subject,
                    req.grade,
                    req.self_level,
                    req.goal,
                    if doc_excerpt.is_empty() {
                        String::new()
                    } else {
                        format!("Tài liệu:\n{}", wrap_untrusted_input(&doc_excerpt))
                    }
                );

                let tx_stream = tx.clone();
                let (q_tx, mut q_rx) = mpsc::channel::<DiagnosticQuestion>(16);
                let gemini = state.gemini.clone();

                let forward_task = tokio::spawn(async move {
                    let mut out = Vec::new();
                    let mut idx = 0usize;
                    while let Some(q) = q_rx.recv().await {
                        let pub_q = PublicDiagnosticQuestion::from(&q);
                        out.push(q);
                        let ev = json!({ "index": idx, "question": pub_q });
                        let _ = tx_stream.send(("question".to_string(), ev.to_string())).await;
                        idx += 1;
                    }
                    out
                });

                let mut line_acc = String::new();
                let mut seq = 1usize;
                let stream_res = gemini
                    .stream_generate_sse(
                        ModelTier::Fast,
                        SYS_PROMPT_DIAGNOSTIC_SLIM,
                        &user_prompt,
                        Some(2048),
                        |delta| {
                            line_acc.push_str(delta);
                            while let Some(nl) = line_acc.find('\n') {
                                let line = line_acc[..nl].to_string();
                                line_acc.drain(..=nl);
                                if let Some(q) = parse_ndjson_diag_line(&line, seq) {
                                    seq += 1;
                                    let _ = q_tx.try_send(q);
                                }
                            }
                        },
                    )
                    .await;

                if !line_acc.trim().is_empty() {
                    if let Some(q) = parse_ndjson_diag_line(&line_acc, seq) {
                        let _ = q_tx.try_send(q);
                    }
                }
                drop(q_tx);
                collected = forward_task.await.unwrap_or_default();

                if stream_res.is_err() && collected.is_empty() {
                    source = "template_fallback".to_string();
                } else if !collected.is_empty() {
                    source = "ai".to_string();
                }
            } else {
                source = "template_fallback".to_string();
            }

            // Fallback curated topic-aware questions if AI key missing or failed before Q1
            if collected.is_empty() {
                let fallback_qs = build_topic_aware_fallback_questions(&topic, &req.subject);
                for (idx, q) in fallback_qs.into_iter().enumerate() {
                    let pub_q = PublicDiagnosticQuestion::from(&q);
                    collected.push(q);
                    let ev = json!({ "index": idx, "question": pub_q });
                    let _ = tx.send(("question".to_string(), ev.to_string())).await;
                }
            }
        }

        // Persist LearningPath & cache AI results (14-day MongoDB TTL + Moka LRU)
        let now = now_iso();
        let path_doc = LearningPath {
            id: path_id.clone(),
            user_id: user_id.clone(),
            guest_session_id: guest_session_id.clone(),
            topic: topic.clone(),
            subject: req.subject.trim().to_string(),
            grade: req.grade.trim().to_string(),
            self_level: req.self_level.trim().to_string(),
            goal: req.goal.trim().to_string(),
            source_excerpt: req.document_text.chars().take(2000).collect(),
            status: "diagnostic_ready".to_string(),
            diagnostic_questions: collected.clone(),
            diagnostic_report: None,
            modules: vec![],
            related_library_assets: vec![],
            progress_percent: 0,
            source: source.clone(),
            client_id: None,
            created_at: now.clone(),
            updated_at: now,
        };

        if let Ok(db) = state.db.get().await {
            let _ = db
                .collection::<LearningPath>("learning_paths")
                .insert_one(&path_doc)
                .await;

            // Only cache genuine AI-generated topic sets (never pollute cache with fallback)
            if !cache_hit && source == "ai" && req.document_text.trim().is_empty() && collected.len() >= 4 {
                if let Ok(payload_json) = serde_json::to_string(&collected) {
                    state
                        .cache
                        .ai_diagnostic_cache
                        .insert(cache_key.clone(), payload_json.clone())
                        .await;
                    let entry = AiContentCacheEntry {
                        cache_key: cache_key.clone(),
                        normalized_topic: normalize_vn(&topic),
                        level: normalize_vn(&req.self_level),
                        goal: normalize_vn(&req.goal),
                        version: CACHE_VERSION.to_string(),
                        payload_json,
                        source: "ai".to_string(),
                        hit_count: 0,
                        created_at: BsonDateTime::now(),
                    };
                    let _ = db
                        .collection::<AiContentCacheEntry>("ai_content_cache")
                        .replace_one(doc! { "cache_key": &cache_key }, entry)
                        .upsert(true)
                        .await;
                }
            }
        }

        let complete = json!({
            "path_id": path_id,
            "total": collected.len(),
            "source": source,
            "cache_hit": cache_hit,
        });
        let _ = tx.send(("complete".to_string(), complete.to_string())).await;
    });

    let stream = futures_util::stream::unfold(rx, |mut rx| async move {
        rx.recv().await.map(|(ev_name, data)| {
            (Ok::<Event, Infallible>(Event::default().event(ev_name).data(data)), rx)
        })
    });

    Ok((
        [
            (header::CACHE_CONTROL, "no-cache"),
            (header::HeaderName::from_static("x-accel-buffering"), "no"),
        ],
        Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(10))),
    ))
}

fn build_topic_aware_fallback_questions(topic: &str, subject: &str) -> Vec<DiagnosticQuestion> {
    let sub = if subject.trim().is_empty() { topic } else { subject.trim() };
    let templates = [
        ("easy", "Khái niệm cốt lõi", format!("Mục tiêu trọng tâm đầu tiên khi tiếp cận chủ đề “{topic}” là gì?"),
            vec!["Nắm vững định nghĩa, điều kiện áp dụng và bản chất khái niệm.", "Học thuộc đáp số mẫu mà không hiểu điều kiện.", "Bỏ qua đơn vị và ký hiệu chuẩn.", "Giải ngẫu nhiên theo cảm tính."], 0),
        ("easy", "Phân tích dữ kiện", format!("Khi gặp một bài toán thuộc “{topic}”, bước khởi đầu đúng đắn nhất là gì?"),
            vec!["Xác định rõ giả thiết, yêu cầu và các đại lượng đã biết.", "Thay số ngay mà không kiểm tra điều kiện.", "Chọn phương án dài nhất.", "Đoán đáp án trước khi đọc đề."], 0),
        ("easy", "Điều kiện áp dụng", format!("Trong {sub}, điều gì cần kiểm tra trước khi vận dụng công thức của “{topic}”?"),
            vec!["Điều kiện biên, phạm vi xác định và tính nhất quán đơn vị.", "Chỉ kiểm tra màu mực in của đề.", "Bỏ qua mọi giả thiết đặc biệt.", "Không cần kiểm tra gì thêm."], 0),
        ("medium", "Liên hệ bản chất", format!("Phương pháp nào giúp nhớ lâu và tránh nhầm lẫn khi học “{topic}”?"),
            vec!["Mô hình hóa bằng trực quan/sơ đồ và tự kiểm chứng ví dụ biên.", "Chỉ đọc lướt tiêu đề 1 lần.", "Học thuộc máy móc không làm bài.", "Tránh xem lại các câu làm sai."], 0),
        ("medium", "Xử lý bẫy phổ biến", format!("Nguyên nhân thường gặp khiến học sinh mất điểm ở chủ đề “{topic}” là gì?"),
            vec!["Nhầm dấu, quên điều kiện phụ hoặc áp dụng sai trường hợp.", "Viết lời giải quá rõ ràng.", "Kiểm tra lại kết quả trước khi nộp.", "Dùng đúng thuật ngữ chuyên môn."], 0),
        ("medium", "Ứng dụng cơ bản", format!("Khi kết quả giải bài “{topic}” khác với ước lượng ban đầu, ta nên làm gì?"),
            vec!["Rà soát lại từng bước biến đổi, giả thiết và phép tính trung gian.", "Giữ nguyên kết quả mà không kiểm tra.", "Thay đổi đề bài cho khớp đáp số.", "Bỏ luôn câu hỏi."], 0),
        ("hard", "Tổng hợp đa bước", format!("Với bài toán vận dụng cao về “{topic}”, chiến lược hiệu quả nhất là gì?"),
            vec!["Chia nhỏ bài toán thành các bước trung gian và kiểm chứng tính tối ưu.", "Thử mò ngẫu nhiên không có kế hoạch.", "Áp dụng cứng nhắc 1 công thức duy nhất.", "Bỏ qua trường hợp suy biến."], 0),
        ("hard", "Tối ưu & kiểm chứng", format!("Làm sao đánh giá một lời giải nâng cao thuộc “{topic}” đã chặt chẽ hoàn toàn?"),
            vec!["Kiểm tra trường hợp biên, độ phức tạp/tính khả thi và mọi nhánh rẽ.", "Chỉ xem kết quả cuối có số đẹp không.", "So sánh độ dài bài viết.", "Dựa vào cảm giác quen thuộc."], 0),
    ];

    templates
        .into_iter()
        .enumerate()
        .map(|(i, (diff, tag, stem, opts, correct))| DiagnosticQuestion {
            id: format!("q{}", i + 1),
            content: stem,
            options: opts.iter().map(|s| s.to_string()).collect(),
            correct_index: correct,
            explanation: String::new(),
            concept_tag: tag.to_string(),
            difficulty: diff.to_string(),
            option_diagnostics: opts
                .into_iter()
                .map(|t| DiagnosticOptionMeta {
                    text: t.to_string(),
                    misconception_tag: String::new(),
                    misconception_reason: String::new(),
                })
                .collect(),
        })
        .collect()
}

#[derive(Deserialize, Default)]
pub struct SpeedFocusGuestQuery {
    pub guest_session_id: Option<String>,
}

/// Deferred Explanation endpoint: fills explanations & misconception tags lazily after Q1 starts.
/// Security fix: strictly enforces `check_path_access` so unauthenticated callers cannot drain Gemini quota!
pub async fn explain_diagnostic_batch(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Query(q): Query<SpeedFocusGuestQuery>,
    Path(path_id): Path<String>,
    body: Option<Json<SpeedFocusGuestQuery>>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<LearningPath>("learning_paths");
    let mut path = col
        .find_one(doc! { "id": path_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lộ trình chẩn đoán."))?;

    let guest_id = body
        .and_then(|b| b.0.guest_session_id)
        .or(q.guest_session_id)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    check_path_access(&path, opt_auth.0.as_ref(), guest_id.as_deref())?;

    let needs_explain = path.diagnostic_questions.iter().any(|q| q.explanation.trim().is_empty());
    if !needs_explain {
        return Ok(Json(json!({ "ok": true, "updated": 0, "source": "already_ready" })));
    }
    if state.gemini.summary().await.healthy == 0 {
        return Ok(Json(json!({
            "ok": false,
            "updated": 0,
            "source": "no_ai_key",
            "message": "Chưa cấu hình GEMINI_API_KEYS — bỏ qua sinh giải thích tự động nền."
        })));
    }

    let items_json = serde_json::to_string(
        &path
            .diagnostic_questions
            .iter()
            .map(|q| json!({ "id": q.id, "stem": q.content, "options": q.options, "correct_index": q.correct_index }))
            .collect::<Vec<_>>(),
    )
    .unwrap_or_default();

    let prompt = format!(
        "Viết giải thích ngắn gọn (1-2 câu tiếng Việt) và gắn `misconceptions` (cho phương án nhiễu hay nhầm) cho từng câu hỏi sau. Trả về JSON array:\n\
        [{{\"id\":\"q1\",\"explanation\":\"...\",\"misconceptions\":[{{\"index\":1,\"tag\":\"Tên hiểu nhầm\",\"reason\":\"Vì sao dễ nhầm\"}}]}}]\n\n{}",
        wrap_untrusted_input(&items_json)
    );
    let raw = state
        .gemini
        .generate_tiered(
            ModelTier::Fast,
            "Bạn là gia sư ngắn gọn súc tích. Trả về DUY NHẤT JSON array hợp lệ.",
            &prompt,
            &[],
            true,
            Some(2560),
        )
        .await
        .map_err(AppError::bad_request)?;

    let clean = strip_json_fences(&raw);
    let mut updated = 0usize;
    if let Ok(arr) = serde_json::from_str::<Vec<serde_json::Value>>(&clean) {
        let map: HashMap<String, serde_json::Value> = arr
            .into_iter()
            .filter_map(|v| {
                let id = v.get("id")?.as_str()?.to_string();
                Some((id, v))
            })
            .collect();
        for q in &mut path.diagnostic_questions {
            if let Some(entry) = map.get(&q.id) {
                if let Some(exp) = entry
                    .get("explanation")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    q.explanation = exp.to_string();
                    updated += 1;
                }
                if let Some(mis_arr) = entry.get("misconceptions").and_then(|v| v.as_array()) {
                    for m in mis_arr {
                        if let Some(opt_idx) = m.get("index").and_then(|v| v.as_u64()).map(|i| i as usize) {
                            if let Some(meta) = q.option_diagnostics.get_mut(opt_idx) {
                                if let Some(tag) = m.get("tag").and_then(|v| v.as_str()) {
                                    meta.misconception_tag = tag.trim().to_string();
                                }
                                if let Some(reason) = m.get("reason").and_then(|v| v.as_str()) {
                                    meta.misconception_reason = reason.trim().to_string();
                                }
                            }
                        }
                    }
                }
            }
        }
        if updated > 0 {
            if let Ok(b) = mongodb::bson::to_bson(&path.diagnostic_questions) {
                let _ = col
                    .update_one(
                        doc! { "id": &path.id },
                        doc! { "$set": { "diagnostic_questions": b, "updated_at": now_iso() } },
                    )
                    .await;
            }
        }
    }

    Ok(Json(json!({ "ok": true, "updated": updated, "source": "ai_fast" })))
}

/// Real background pre-warming / pre-generation for upcoming module (`mindmap_tree` + library/AI virtual lab).
pub async fn prefetch_module(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Query(q): Query<SpeedFocusGuestQuery>,
    Path((path_id, idx)): Path<(String, usize)>,
    body: Option<Json<SpeedFocusGuestQuery>>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let path = db
        .collection::<LearningPath>("learning_paths")
        .find_one(doc! { "id": path_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lộ trình học."))?;

    let guest_id = body
        .and_then(|b| b.0.guest_session_id)
        .or(q.guest_session_id)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    check_path_access(&path, opt_auth.0.as_ref(), guest_id.as_deref())?;

    let Some(m) = path.modules.get(idx).cloned() else {
        return Ok(Json(json!({ "prefetched": false })));
    };

    let has_lab = m.virtual_lab_html.as_ref().map(|s| !s.trim().is_empty()).unwrap_or(false);
    let has_mindmap = m
        .mindmap_tree
        .as_ref()
        .map(|t| !t.label.trim().is_empty() && !t.children.is_empty())
        .unwrap_or(false);

    if has_lab && has_mindmap {
        return Ok(Json(json!({
            "prefetched": true,
            "warming": false,
            "index": idx,
            "module_id": m.id,
            "title": m.title,
            "has_lab": true,
            "has_mindmap": true,
        })));
    }

    // Spawn real non-blocking background warming task (deduplicated via singleflight_lab)
    let state_bg = state.clone();
    let path_id_bg = path.id.clone();
    let module_id_bg = m.id.clone();
    let topic_bg = path.topic.clone();
    let subject_bg = path.subject.clone();
    let grade_bg = path.grade.clone();
    let mod_title = m.title.clone();
    let mod_obj = m.objective.clone();
    let mod_md = m.content_markdown.clone();
    let lab_topic = m
        .virtual_lab_topic
        .clone()
        .unwrap_or_else(|| format!("{} - {}", path.topic, m.title));

    tokio::spawn(async move {
        let Ok(db_conn) = state_bg.db.get().await else {
            return;
        };
        let col = db_conn.collection::<LearningPath>("learning_paths");
        let mut new_mindmap = None;
        type PrefetchedLab = (String, String, Option<(String, f64)>);
        let mut new_lab: Option<PrefetchedLab> = None;

        // 1. Warm JSON-Tree Mindmap if missing
        if !has_mindmap {
            let bullets = extract_markdown_bullets(&mod_md, 4);
            let ai_val = if state_bg.gemini.summary().await.healthy > 0 {
                let prompt = format!(
                    "Tạo sơ đồ tư duy JSON `mindmap_tree` ngắn gọn cho module '{}' thuộc chủ đề '{}'. Chỉ trả về JSON: {{\"mindmap_tree\":{{\"id\":\"root\",\"label\":\"...\",\"summary\":\"...\",\"color_group\":\"primary\",\"children\":[]}}}}",
                    wrap_untrusted_input(&mod_title),
                    wrap_untrusted_input(&topic_bg)
                );
                state_bg
                    .gemini
                    .generate_tiered(
                        ModelTier::Fast,
                        SYS_PROMPT_LEARNING_PATH,
                        &prompt,
                        &[],
                        true,
                        Some(1024),
                    )
                    .await
                    .ok()
                    .and_then(|raw| serde_json::from_str::<serde_json::Value>(&strip_json_fences(&raw)).ok())
            } else {
                None
            };
            let tree = sanitize_mindmap_tree(
                ai_val.as_ref().and_then(|v| v.get("mindmap_tree").or(Some(v))),
                &mod_title,
                &bullets,
            );
            new_mindmap = Some(tree);
        }

        // 2. Warm Virtual Lab (Library-first -> Moka cache -> singleflight AI) if missing
        if !has_lab {
            let query = format!("{lab_topic} {topic_bg}");
            let lib_items =
                find_matching_library_candidates(&state_bg, &query, Some("INTERACTIVE_LAB")).await;
            let matches = rank_matches(
                &query,
                Some("INTERACTIVE_LAB"),
                if subject_bg.trim().is_empty() { None } else { Some(subject_bg.as_str()) },
                if grade_bg.trim().is_empty() { None } else { Some(grade_bg.as_str()) },
                &lib_items,
                2,
            );
            if let Some(best) = matches.first() {
                if best.score >= MATCH_HIGH_THRESHOLD {
                    if let Some(item) = lib_items.iter().find(|it| it.id == best.id) {
                        let lib_html = item
                            .lab_html_code
                            .as_deref()
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or(&item.html_content);
                        if !lib_html.trim().is_empty() {
                            new_lab = Some((
                                lib_html.to_string(),
                                "library_reuse".to_string(),
                                Some((item.id.clone(), best.score)),
                            ));
                            state_bg
                                .worker
                                .try_send(BgJob::IncrementLibraryUsage { id: item.id.clone() });
                        }
                    }
                }
            }

            if new_lab.is_none() && state_bg.gemini.summary().await.healthy > 0 {
                let lab_cache_key = format!(
                    "lab|{}|{}",
                    subject_bg.trim().to_ascii_lowercase(),
                    lab_topic.trim().to_ascii_lowercase()
                );
                if let Some((cached_html, cached_src)) =
                    state_bg.cache.ai_cache.get(&lab_cache_key).await
                {
                    new_lab = Some((cached_html, cached_src, None));
                } else {
                    let gemini = state_bg.gemini.clone();
                    let cache = state_bg.cache.clone();
                    let prompt = format!(
                        "Tạo thí nghiệm mô phỏng HTML5 Canvas/SVG tương tác cho học sinh Việt Nam.\nChủ đề module: {}\nMôn học: {}\nMục tiêu: {}",
                        wrap_untrusted_input(&lab_topic),
                        subject_bg,
                        wrap_untrusted_input(&mod_obj)
                    );
                    let key_c = lab_cache_key.clone();
                    if let Ok((html, src)) = state_bg
                        .singleflight_lab
                        .run(lab_cache_key, move || async move {
                            let raw = gemini
                                .generate(SYS_PROMPT_VIRTUAL_LAB, &prompt, None, false)
                                .await
                                .map_err(|_| "ai_err".to_string())?;
                            if raw.contains('<') && raw.len() > 200 {
                                let pair = (sanitize_virtual_lab_html(&raw), "ai".to_string());
                                cache.ai_cache.insert(key_c, pair.clone()).await;
                                Ok(pair)
                            } else {
                                Err("short_html".to_string())
                            }
                        })
                        .await
                    {
                        new_lab = Some((html, src, None));
                    }
                }
            }
        }

        // Persist warmed results back to learning_paths safely
        if new_mindmap.is_some() || new_lab.is_some() {
            if let Ok(Some(mut latest)) = col.find_one(doc! { "id": &path_id_bg }).await {
                if let Some(target) = latest.modules.iter_mut().find(|x| x.id == module_id_bg) {
                    if let Some(tree) = new_mindmap {
                        if target.mindmap_tree.is_none() {
                            target.mindmap_tree = Some(tree);
                            target.visual_mermaid = None;
                        }
                    }
                    if let Some((html, src, lib_meta)) = new_lab {
                        if target.virtual_lab_html.as_deref().unwrap_or("").trim().is_empty() {
                            target.virtual_lab_html = Some(html);
                            target.virtual_lab_source = Some(src);
                            if let Some((aid, score)) = lib_meta {
                                target.lab_reused_from_library = true;
                                target.lab_library_asset_id = Some(aid);
                                target.lab_match_score = Some(score);
                                target.lab_badge = badge_for_score(score);
                            }
                        }
                    }
                    latest.updated_at = now_iso();
                    let _ = col.replace_one(doc! { "id": &path_id_bg }, &latest).await;
                }
            }
        }
    });

    Ok(Json(json!({
        "prefetched": true,
        "warming": true,
        "index": idx,
        "module_id": m.id,
        "title": m.title,
        "has_lab": has_lab,
        "has_mindmap": has_mindmap,
    })))
}

// =========================================================================
// DEEP FOCUS POMODORO SESSIONS
// =========================================================================

#[derive(Deserialize)]
pub struct SaveFocusSessionRequest {
    #[serde(default)]
    pub guest_session_id: Option<String>,
    #[serde(default)]
    pub topic: String,
    #[serde(default = "default_preset")]
    pub preset: String,
    pub planned_seconds: u64,
    pub total_session_seconds: u64,
    pub effective_focus_seconds: u64,
    #[serde(default)]
    pub distraction_count: u32,
    #[serde(default)]
    pub distraction_seconds: u64,
    #[serde(default)]
    pub strict_mode: bool,
    #[serde(default)]
    pub broken_focus: bool,
    #[serde(default)]
    pub ambient_track: String,
    #[serde(default)]
    pub distraction_events: Vec<DistractionEvent>,
    #[serde(default)]
    pub completed: bool,
    #[serde(default)]
    pub started_at: String,
    #[serde(default)]
    pub ended_at: String,
}

fn default_preset() -> String {
    "25/5".to_string()
}

pub async fn save_focus_session(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Json(req): Json<SaveFocusSessionRequest>,
) -> AppResult<Json<FocusSession>> {
    let guest_id = req
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    let user_id = opt_auth.0.as_ref().map(|u| u.id.clone());
    if user_id.is_none() && guest_id.is_none() {
        return Err(AppError::bad_request("Cần đăng nhập hoặc guest_session_id."));
    }

    let now = now_iso();
    let total = req.total_session_seconds.max(1);
    let eff = req.effective_focus_seconds.min(total);
    let purity = compute_focus_purity(eff, total);

    let session = FocusSession {
        id: Uuid::new_v4().to_string(),
        user_id,
        guest_session_id: guest_id,
        topic: req.topic.trim().chars().take(160).collect(),
        preset: req.preset.trim().to_string(),
        planned_seconds: req.planned_seconds,
        total_session_seconds: total,
        effective_focus_seconds: eff,
        distraction_count: req.distraction_count,
        distraction_seconds: req.distraction_seconds,
        purity_percent: purity,
        strict_mode: req.strict_mode,
        broken_focus: req.broken_focus,
        ambient_track: req.ambient_track.trim().to_string(),
        distraction_events: req.distraction_events.into_iter().take(50).collect(),
        completed: req.completed,
        started_at: if req.started_at.trim().is_empty() { now.clone() } else { req.started_at },
        ended_at: if req.ended_at.trim().is_empty() { now } else { req.ended_at },
    };

    let db = state.db.get().await?;
    db.collection::<FocusSession>("focus_sessions")
        .insert_one(&session)
        .await?;
    if session.completed && !session.broken_focus {
        if let Some(uid) = session.user_id.as_deref() {
            let _ = crate::routes::quests::record_quest_action(
                &db,
                &state.realtime,
                uid,
                "pomodoro_complete",
                1,
            )
            .await;
        }
    }
    Ok(Json(session))
}

pub fn compute_focus_streak_days(sessions: &[FocusSession], today_date_prefix: &str) -> u32 {
    let mut days: HashSet<String> = HashSet::new();
    for s in sessions {
        if s.completed && !s.broken_focus && s.started_at.len() >= 10 {
            days.insert(s.started_at[..10].to_string());
        }
    }
    if days.is_empty() {
        return 0;
    }
    let Ok(mut cursor) = chrono::NaiveDate::parse_from_str(today_date_prefix, "%Y-%m-%d") else {
        return 0;
    };
    if !days.contains(&cursor.format("%Y-%m-%d").to_string()) {
        // Allow streak continuity if studied yesterday
        if let Some(prev) = cursor.pred_opt() {
            if days.contains(&prev.format("%Y-%m-%d").to_string()) {
                cursor = prev;
            } else {
                return 0;
            }
        }
    }
    let mut streak = 0u32;
    while days.contains(&cursor.format("%Y-%m-%d").to_string()) {
        streak += 1;
        let Some(prev) = cursor.pred_opt() else { break; };
        cursor = prev;
    }
    streak
}

pub async fn list_my_focus_sessions(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let filter = if let Some(u) = opt_auth.0.as_ref() {
        doc! { "user_id": &u.id }
    } else if let Some(gid) = extract_guest_header(&headers) {
        doc! { "guest_session_id": gid }
    } else {
        return Ok(Json(json!({
            "sessions": [],
            "total_effective_seconds": 0,
            "avg_purity_percent": 0,
            "streak_days": 0,
        })));
    };

    let sessions = db
        .collection::<FocusSession>("focus_sessions")
        .find(filter)
        .sort(doc! { "started_at": -1 })
        .limit(100)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let total_eff: u64 = sessions.iter().map(|s| s.effective_focus_seconds).sum();
    let avg_purity = if sessions.is_empty() {
        0.0
    } else {
        let sum: f64 = sessions.iter().map(|s| s.purity_percent).sum();
        ((sum / sessions.len() as f64) * 10.0).round() / 10.0
    };
    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let streak_days = compute_focus_streak_days(&sessions, &today);

    Ok(Json(json!({
        "sessions": sessions,
        "total_effective_seconds": total_eff,
        "avg_purity_percent": avg_purity,
        "streak_days": streak_days,
    })))
}

// =========================================================================
// REAL LEARNING ANALYTICS OVERVIEW (PARALLEL QUERIES + SM-2)
// =========================================================================

pub async fn get_analytics_overview(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let uid = auth.user.id.clone();

    let focus_fut = async {
        db.collection::<FocusSession>("focus_sessions")
            .find(doc! { "user_id": &uid })
            .sort(doc! { "started_at": -1 })
            .limit(120)
            .await?
            .try_collect::<Vec<_>>()
            .await
    };
    let classes_fut = async {
        db.collection::<Classroom>("classes")
            .find(doc! { "$or": [{ "student_ids": &uid }, { "teacher_id": &uid }, { "co_teacher_ids": &uid }] })
            .await?
            .try_collect::<Vec<_>>()
            .await
    };
    let subs_fut = async {
        db.collection::<Submission>("submissions")
            .find(doc! { "student_id": &uid })
            .sort(doc! { "submitted_at": -1 })
            .limit(100)
            .await?
            .try_collect::<Vec<_>>()
            .await
    };
    let sm2_fut = async {
        db.collection::<Sm2ReviewItem>("sm2_reviews")
            .find(doc! { "user_id": &uid })
            .sort(doc! { "next_review_at_ms": 1 })
            .limit(40)
            .await?
            .try_collect::<Vec<_>>()
            .await
    };

    let (sessions, classes, subs, sm2_items) =
        tokio::try_join!(focus_fut, classes_fut, subs_fut, sm2_fut)?;

    let class_ids: Vec<String> = classes.iter().map(|c| c.id.clone()).collect();
    let mut upcoming_deadlines = Vec::new();
    if !class_ids.is_empty() {
        let assignments = db
            .collection::<ClassAssignment>("class_assignments")
            .find(doc! { "class_id": { "$in": &class_ids } })
            .sort(doc! { "due_at": 1 })
            .limit(50)
            .await?
            .try_collect::<Vec<_>>()
            .await
            .unwrap_or_default();
        let my_csubs = db
            .collection::<ClassSubmission>("class_submissions")
            .find(doc! { "student_id": &uid, "class_id": { "$in": &class_ids } })
            .await?
            .try_collect::<Vec<_>>()
            .await
            .unwrap_or_default();
        let done_asg: HashSet<&str> = my_csubs.iter().map(|s| s.assignment_id.as_str()).collect();
        let class_names: HashMap<&str, &str> =
            classes.iter().map(|c| (c.id.as_str(), c.name.as_str())).collect();

        for a in assignments {
            if !a.target_student_ids.is_empty() && !a.target_student_ids.contains(&uid) {
                continue;
            }
            if let Some(ref due) = a.due_at {
                if !done_asg.contains(a.id.as_str()) {
                    upcoming_deadlines.push(json!({
                        "assignment_id": a.id,
                        "class_id": a.class_id,
                        "class_name": class_names.get(a.class_id.as_str()).copied().unwrap_or(""),
                        "title": a.title,
                        "kind": a.kind,
                        "due_at": due,
                        "exam_share_code": a.exam_share_code,
                    }));
                }
            }
        }
    }

    // Real mastery aggregation by subject from submissions
    let mut subject_totals: HashMap<String, (f64, u64)> = HashMap::new();
    for s in &subs {
        let key = if s.subject.trim().is_empty() {
            "Tổng hợp".to_string()
        } else {
            s.subject.trim().to_string()
        };
        let entry = subject_totals.entry(key).or_insert((0.0, 0));
        entry.0 += s.score;
        entry.1 += 1;
    }
    let mastery_by_subject: Vec<_> = subject_totals
        .into_iter()
        .map(|(subject, (sum, cnt))| {
            json!({
                "subject": subject,
                "avg_score": ((sum / cnt.max(1) as f64) * 100.0).round() / 100.0,
                "attempts": cnt,
            })
        })
        .collect();

    let total_eff_sec: u64 = sessions.iter().map(|s| s.effective_focus_seconds).sum();
    let avg_purity = if sessions.is_empty() {
        0.0
    } else {
        ((sessions.iter().map(|s| s.purity_percent).sum::<f64>() / sessions.len() as f64) * 10.0).round() / 10.0
    };
    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let streak_days = compute_focus_streak_days(&sessions, &today);
    let now_ms = chrono::Utc::now().timestamp_millis();
    let due_sm2: Vec<_> = sm2_items
        .into_iter()
        .filter(|it| it.next_review_at_ms <= now_ms + 86_400_000)
        .take(15)
        .collect();

    Ok(Json(json!({
        "focus": {
            "total_sessions": sessions.len(),
            "total_effective_seconds": total_eff_sec,
            "avg_purity_percent": avg_purity,
            "streak_days": streak_days,
            "recent_sessions": sessions.into_iter().take(10).collect::<Vec<_>>(),
        },
        "mastery_by_subject": mastery_by_subject,
        "upcoming_deadlines": upcoming_deadlines,
        "sm2_due_items": due_sm2,
    })))
}

#[derive(Deserialize)]
pub struct Sm2ReviewRequest {
    pub quality: u8, // 0..=5
}

pub async fn review_sm2_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<Sm2ReviewRequest>,
) -> AppResult<Json<Sm2ReviewItem>> {
    let db = state.db.get().await?;
    let col = db.collection::<Sm2ReviewItem>("sm2_reviews");
    let item = col
        .find_one(doc! { "id": id.trim(), "user_id": &auth.user.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy thẻ ôn tập SM-2."))?;

    let (ef, interval, reps) = compute_sm2_next(
        item.ease_factor,
        item.interval_days,
        item.repetitions,
        req.quality.min(5),
    );
    let next_ms = chrono::Utc::now().timestamp_millis() + (interval as i64) * 86_400_000;
    let now = now_iso();

    col.update_one(
        doc! { "id": &item.id, "user_id": &auth.user.id },
        doc! {
            "$set": {
                "ease_factor": ef,
                "interval_days": interval as i64,
                "repetitions": reps as i64,
                "next_review_at_ms": next_ms,
                "last_quality": req.quality.min(5) as i64,
                "updated_at": &now,
            }
        },
    )
    .await?;

    Ok(Json(Sm2ReviewItem {
        ease_factor: ef,
        interval_days: interval,
        repetitions: reps,
        next_review_at_ms: next_ms,
        last_quality: Some(req.quality.min(5)),
        updated_at: now,
        ..item
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diag_cache_key_normalizes_vietnamese_diacritics() {
        let k1 = build_diag_cache_key("Quy hoạch động với C++", "Biết cơ bản", "Hiểu bản chất");
        let k2 = build_diag_cache_key("quy hoach dong voi c++", "biet co ban", "hieu ban chat");
        assert_eq!(k1, k2);
        assert!(k1.starts_with("diag|v2.5|"));
    }

    #[test]
    fn parses_slim_ndjson_diagnostic_lines() {
        let line = r#"{"id":"q1","part":"EASY","stem":"$O(n^2)$ là độ phức tạp của thuật toán nào?","options":["LIS cơ bản","Binary Search","BFS","Heap"],"correct_key":0,"concept_tag":"Độ phức tạp"}"#;
        let q = parse_ndjson_diag_line(line, 1).expect("parse ndjson");
        assert_eq!(q.id, "q1");
        assert_eq!(q.difficulty, "easy");
        assert_eq!(q.correct_index, 0);
        assert_eq!(q.concept_tag, "Độ phức tạp");
        assert!(q.explanation.is_empty()); // Deferred explanation
    }

    #[test]
    fn focus_purity_and_streak_math() {
        assert_eq!(compute_focus_purity(1500, 1500), 100.0);
        assert_eq!(compute_focus_purity(1350, 1500), 90.0);
        assert_eq!(compute_focus_purity(0, 0), 100.0);

        let mk = |date: &str, ok: bool, broken: bool| FocusSession {
            id: uuid::Uuid::new_v4().to_string(),
            user_id: Some("u1".into()),
            guest_session_id: None,
            topic: "DP".into(),
            preset: "25/5".into(),
            planned_seconds: 1500,
            total_session_seconds: 1500,
            effective_focus_seconds: 1500,
            distraction_count: 0,
            distraction_seconds: 0,
            purity_percent: 100.0,
            strict_mode: false,
            broken_focus: broken,
            ambient_track: "off".into(),
            distraction_events: vec![],
            completed: ok,
            started_at: format!("{date}T10:00:00Z"),
            ended_at: format!("{date}T10:25:00Z"),
        };
        let sessions = vec![
            mk("2026-12-19", true, false),
            mk("2026-12-18", true, false),
            mk("2026-12-17", true, false),
            mk("2026-12-16", true, true), // broken focus breaks streak!
            mk("2026-12-15", true, false),
        ];
        assert_eq!(compute_focus_streak_days(&sessions, "2026-12-19"), 3);
    }

    #[test]
    fn sm2_interval_progression_and_reset() {
        let (ef1, i1, r1) = compute_sm2_next(2.5, 0, 0, 5);
        assert_eq!((i1, r1), (1, 1));
        assert!(ef1 >= 2.5);
        let (_, i2, r2) = compute_sm2_next(ef1, i1, r1, 5);
        assert_eq!((i2, r2), (6, 2));
        let (_, i3, r3) = compute_sm2_next(ef1, i2, r2, 4);
        assert_eq!(r3, 3);
        assert!(i3 > 6);
        let (_, ir, rr) = compute_sm2_next(ef1, i3, r3, 2);
        assert_eq!((ir, rr), (1, 0));
    }
}
