use crate::analytics::build_diagnostic_report;
use crate::auth::{extract_guest_header, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::extract::{extract_document, MAX_UPLOAD_BYTES};
use crate::gemini::{
    strip_json_fences, wrap_untrusted_input, SYS_PROMPT_DIAGNOSTIC, SYS_PROMPT_LEARNING_PATH,
    SYS_PROMPT_VIRTUAL_LAB,
};
use crate::labs::{curated_virtual_lab, sanitize_virtual_lab_html};
use crate::matching::{badge_for_score, extract_keywords, rank_matches, MATCH_HIGH_THRESHOLD};
use crate::models::{
    now_iso, AnswerEntry, DiagnosticOptionMeta, DiagnosticQuestion, DiagnosticReport,
    LearningModule, LearningPath, MiniCheckQuestion, PublicDiagnosticQuestion, QuestionTiming,
    Role, User,
};
use crate::routes::library::find_matching_library_candidates;
use crate::state::AppState;
use crate::worker::{ArchiveAssetPayload, BgJob};
use axum::body::to_bytes;
use axum::extract::{Multipart, Path, Query, Request, State};
use axum::http::header;
use axum::{Json, RequestExt};
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

#[derive(Deserialize)]
pub struct GuestQuery {
    pub guest_session_id: Option<String>,
}

#[derive(Deserialize)]
pub struct ExtractTextJson {
    pub text: String,
}

#[derive(Deserialize)]
pub struct OnboardingDiagnosticRequest {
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
    #[serde(default)]
    pub image_base64: Option<String>,
    #[serde(default)]
    pub image_mime_type: Option<String>,
    #[serde(default = "default_level")]
    pub self_level: String,
    #[serde(default = "default_goal")]
    pub goal: String,
}

fn default_level() -> String {
    "Khá".to_string()
}

fn default_goal() -> String {
    "Hiểu bản chất".to_string()
}

#[derive(Serialize)]
pub struct OnboardingDiagnosticResponse {
    pub path_id: String,
    pub topic: String,
    pub subject: String,
    pub grade: String,
    pub time_limit_seconds: u32,
    pub source: String,
    pub diagnostic_questions: Vec<PublicDiagnosticQuestion>,
}

#[derive(Deserialize)]
pub struct DiagnosticAnswerItem {
    pub question_id: String,
    pub selected_index: Option<usize>,
    #[serde(default)]
    pub time_ms: u64,
}

#[derive(Deserialize)]
pub struct SubmitDiagnosticRequest {
    #[serde(default)]
    pub guest_session_id: Option<String>,
    pub answers: Vec<DiagnosticAnswerItem>,
    #[serde(default)]
    pub force_regenerate: bool,
}

#[derive(Deserialize)]
pub struct GenerateLabRequest {
    #[serde(default)]
    pub guest_session_id: Option<String>,
    #[serde(default)]
    pub force_regenerate: bool,
}

#[derive(Deserialize)]
pub struct CompleteModuleRequest {
    #[serde(default)]
    pub guest_session_id: Option<String>,
    #[serde(default)]
    pub mini_check_answers: Vec<AnswerEntry>,
}

pub async fn extract_learning_document(
    req: Request,
) -> AppResult<Json<crate::extract::ExtractedDocument>> {
    let content_type = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();

    if content_type.starts_with("multipart/form-data") {
        let mut mp: Multipart = req
            .extract()
            .await
            .map_err(|e| AppError::bad_request(format!("Multipart không hợp lệ: {e}")))?;

        while let Some(field) = mp
            .next_field()
            .await
            .map_err(|e| AppError::bad_request(format!("Lỗi đọc trường tải lên: {e}")))?
        {
            let name = field.name().unwrap_or("").to_string();
            if name == "file" {
                let file_name = field.file_name().unwrap_or("tai_lieu.txt").to_string();
                let data = field
                    .bytes()
                    .await
                    .map_err(|e| AppError::bad_request(format!("Lỗi đọc dữ liệu tệp: {e}")))?;
                return Ok(Json(extract_document(&file_name, &data)?));
            } else if name == "text" {
                let text = field.text().await.unwrap_or_default();
                if !text.trim().is_empty() {
                    return Ok(Json(extract_document("van_ban.txt", text.as_bytes())?));
                }
            }
        }
        return Err(AppError::bad_request("Không tìm thấy trường 'file' hoặc 'text'."));
    }

    let bytes = to_bytes(req.into_body(), MAX_UPLOAD_BYTES)
        .await
        .map_err(|_| AppError::bad_request("Dữ liệu vượt quá 10MB."))?;
    let payload: ExtractTextJson = serde_json::from_slice(&bytes)
        .map_err(|_| AppError::bad_request("JSON không hợp lệ (cần { text })."))?;
    Ok(Json(extract_document("van_ban.txt", payload.text.as_bytes())?))
}

pub async fn onboarding_diagnostic(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Json(req): Json<OnboardingDiagnosticRequest>,
) -> AppResult<Json<OnboardingDiagnosticResponse>> {
    let guest_session_id = req
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));

    let user_id = opt_auth.0.as_ref().map(|u| u.id.clone());
    if user_id.is_none() && guest_session_id.is_none() {
        return Err(AppError::bad_request(
            "Vui lòng đăng nhập hoặc gửi guest_session_id để bắt đầu lộ trình.",
        ));
    }

    let topic = if !req.topic.trim().is_empty() {
        req.topic.trim().to_string()
    } else if !req.document_text.trim().is_empty() {
        let preview: String = req.document_text.trim().chars().take(60).collect();
        format!("Tài liệu: {preview}...")
    } else if req.image_base64.is_some() {
        "Bài học từ hình ảnh".to_string()
    } else {
        return Err(AppError::bad_request(
            "Vui lòng nhập chủ đề, dán nội dung hoặc tải tài liệu bài học.",
        ));
    };

    let doc_excerpt: String = req.document_text.chars().take(12_000).collect();
    let image_pair = match (&req.image_mime_type, &req.image_base64) {
        (Some(m), Some(b)) if !b.trim().is_empty() && m.starts_with("image/") => {
            Some((m.as_str(), b.as_str()))
        }
        _ => None,
    };

    let prompt = format!(
        "Tạo 8 câu hỏi trắc nghiệm chẩn đoán năng lực phân tầng (3 easy, 3 medium, 2 hard) trong 5 phút.\n\
        Chủ đề: {topic}\nMôn: {}\nLớp: {}\nTự đánh giá: {}\nMục tiêu học: {}\n{}\n\
        Trả về JSON duy nhất đúng schema:\n\
        {{\"topic\":\"...\",\"questions\":[{{\"content\":\"...\",\"options\":[\"A\",\"B\",\"C\",\"D\"],\"correct_index\":0,\"explanation\":\"...\",\"concept_tag\":\"...\",\"difficulty\":\"easy|medium|hard\",\"option_diagnostics\":[{{\"text\":\"A\",\"misconception_tag\":\"\",\"misconception_reason\":\"\"}},{{\"text\":\"B\",\"misconception_tag\":\"Tên hiểu nhầm\",\"misconception_reason\":\"Giải thích vì sao sai\"}}]}}]}}",
        req.subject,
        req.grade,
        req.self_level,
        req.goal,
        if doc_excerpt.is_empty() {
            String::new()
        } else {
            format!("Tài liệu học:\n{}", wrap_untrusted_input(&doc_excerpt))
        }
    );

    let (questions, source, resolved_topic) = match state
        .gemini
        .generate(SYS_PROMPT_DIAGNOSTIC, &prompt, image_pair, true)
        .await
    {
        Ok(raw) => {
            let clean = strip_json_fences(&raw);
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&clean) {
                let parsed = parse_diagnostic_questions(&val);
                if parsed.len() >= 4 {
                    let ai_topic = val
                        .get("topic")
                        .and_then(|v| v.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(str::to_string)
                        .unwrap_or_else(|| topic.clone());
                    (parsed, "ai".to_string(), ai_topic)
                } else {
                    (
                        fallback_diagnostic_questions(&topic, &req.subject),
                        "template_fallback".to_string(),
                        topic.clone(),
                    )
                }
            } else {
                (
                    fallback_diagnostic_questions(&topic, &req.subject),
                    "template_fallback".to_string(),
                    topic.clone(),
                )
            }
        }
        Err(_) => (
            fallback_diagnostic_questions(&topic, &req.subject),
            "template_fallback".to_string(),
            topic.clone(),
        ),
    };

    let public_questions: Vec<PublicDiagnosticQuestion> =
        questions.iter().map(PublicDiagnosticQuestion::from).collect();

    let path_id = Uuid::new_v4().to_string();
    let now = now_iso();
    let path_doc = LearningPath {
        id: path_id.clone(),
        user_id,
        guest_session_id,
        topic: resolved_topic.clone(),
        subject: req.subject.trim().to_string(),
        grade: req.grade.trim().to_string(),
        self_level: req.self_level.trim().to_string(),
        goal: req.goal.trim().to_string(),
        source_excerpt: doc_excerpt.chars().take(2000).collect(),
        status: "diagnostic_ready".to_string(),
        diagnostic_questions: questions,
        diagnostic_report: None,
        modules: vec![],
        related_library_assets: vec![],
        progress_percent: 0,
        source: source.clone(),
        client_id: None,
        created_at: now.clone(),
        updated_at: now,
    };

    let db = state.db.get().await?;
    db.collection::<LearningPath>("learning_paths")
        .insert_one(path_doc)
        .await?;

    Ok(Json(OnboardingDiagnosticResponse {
        path_id,
        topic: resolved_topic,
        subject: req.subject,
        grade: req.grade,
        time_limit_seconds: 300,
        source,
        diagnostic_questions: public_questions,
    }))
}

pub async fn submit_diagnostic(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(path_id): Path<String>,
    Json(req): Json<SubmitDiagnosticRequest>,
) -> AppResult<Json<LearningPath>> {
    let db = state.db.get().await?;
    let col = db.collection::<LearningPath>("learning_paths");
    let mut path = col
        .find_one(doc! { "id": &path_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lộ trình học tập."))?;

    let guest_id = req
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    check_path_access(&path, opt_auth.0.as_ref(), guest_id.as_deref())?;

    let answers: Vec<AnswerEntry> = req
        .answers
        .iter()
        .map(|a| AnswerEntry {
            question_id: a.question_id.clone(),
            selected_index: a.selected_index,
        })
        .collect();
    let timings: Vec<QuestionTiming> = req
        .answers
        .iter()
        .map(|a| QuestionTiming {
            question_id: a.question_id.clone(),
            time_ms: a.time_ms,
        })
        .collect();

    let report = build_diagnostic_report(&path.diagnostic_questions, &answers, &timings);

    // Reuse-First Pipeline: check shared_library (Moka cache + MongoDB $text index)
    // BEFORE calling Gemini API so >=80% matches consume ZERO AI tokens (<50ms).
    let mut related_assets = Vec::new();
    let lib_items = find_matching_library_candidates(&state, &path.topic, None).await;
    let subject_hint = if path.subject.trim().is_empty() { None } else { Some(path.subject.as_str()) };
    let grade_hint = if path.grade.trim().is_empty() { None } else { Some(path.grade.as_str()) };

    let mut matched_lesson: Option<(String, String, f64)> = None;
    if !lib_items.is_empty() {
        let lesson_matches = rank_matches(
            &path.topic,
            Some("LESSON"),
            subject_hint,
            grade_hint,
            &lib_items,
            5,
        );
        if !req.force_regenerate {
            if let Some(best) = lesson_matches.first() {
                if best.score >= MATCH_HIGH_THRESHOLD {
                    if let Some(item) = lib_items.iter().find(|it| it.id == best.id) {
                        if let Some(md) = item.content_markdown.as_deref().filter(|s| !s.trim().is_empty()) {
                            matched_lesson = Some((item.id.clone(), md.to_string(), best.score));
                        }
                    }
                }
            }
        }
        related_assets = lesson_matches;

        // Include matching INTERACTIVE_LAB suggestions (50%-100%) for instant preview on the path
        let lab_matches = rank_matches(
            &path.topic,
            Some("INTERACTIVE_LAB"),
            subject_hint,
            grade_hint,
            &lib_items,
            4,
        );
        for lm in lab_matches {
            if !related_assets.iter().any(|x| x.id == lm.id) {
                related_assets.push(lm);
            }
        }
    }

    let (modules, path_source) = if let Some((asset_id, md, score)) = matched_lesson {
        let mut scaffold = fallback_modules(&path, &report);
        if let Some(first_mod) = scaffold.first_mut() {
            first_mod.content_markdown = md;
            // Clear generic scaffold formulas so non-physics reused lessons never display unrelated formulas
            first_mod.key_formulas.clear();
            first_mod.reused_from_library = true;
            first_mod.library_asset_id = Some(asset_id.clone());
            first_mod.match_score = Some(score);
            first_mod.badge = badge_for_score(score);
            first_mod.lesson_source = Some("library_reuse".to_string());
        }
        state.worker.try_send(BgJob::IncrementLibraryUsage { id: asset_id });
        (scaffold, "library_reuse".to_string())
    } else {
        generate_modules_for_report(&state, &path, &report).await
    };

    // Auto-archive freshly AI-generated primary lesson into shared_library (never archive fallback or reused!)
    let first_reused = modules.first().map(|m| m.reused_from_library).unwrap_or(false);
    if path_source == "ai" && !first_reused {
        if let Some(first_mod) = modules.first() {
            if first_mod.content_markdown.trim().len() >= 100 {
                state.worker.try_send(BgJob::ArchiveLibraryAsset(ArchiveAssetPayload {
                    title: path.topic.clone(),
                    asset_type: "LESSON".to_string(),
                    subject: if path.subject.trim().is_empty() { "Tổng hợp".to_string() } else { path.subject.clone() },
                    grade_level: path.grade.clone(),
                    description: first_mod.objective.clone(),
                    keywords: extract_keywords(&format!("{} {} {}", path.topic, first_mod.title, first_mod.concept_tag)),
                    content_markdown: Some(first_mod.content_markdown.clone()),
                    html_content: String::new(),
                    creator_id: opt_auth.0.as_ref().map(|u| u.id.clone()),
                    creator_name: opt_auth
                        .0
                        .as_ref()
                        .map(|u| u.full_name.clone())
                        .unwrap_or_else(|| "MetaLearn AI".to_string()),
                }));
            }
        }
    }

    path.diagnostic_report = Some(report);
    path.modules = modules;
    path.related_library_assets = related_assets;
    path.status = "in_progress".to_string();
    path.progress_percent = 0;
    path.source = path_source;
    path.updated_at = now_iso();

    col.replace_one(doc! { "id": &path_id }, &path).await?;
    Ok(Json(path))
}

pub async fn generate_virtual_lab(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path((path_id, module_id)): Path<(String, String)>,
    Json(req): Json<GenerateLabRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<LearningPath>("learning_paths");
    let mut path = col
        .find_one(doc! { "id": &path_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lộ trình học tập."))?;

    let guest_id = req
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    check_path_access(&path, opt_auth.0.as_ref(), guest_id.as_deref())?;

    let module_idx = path
        .modules
        .iter()
        .position(|m| m.id == module_id)
        .ok_or_else(|| AppError::not_found("Không tìm thấy module học tập."))?;

    let topic_hint = path.modules[module_idx]
        .virtual_lab_topic
        .clone()
        .unwrap_or_else(|| format!("{} - {}", path.topic, path.modules[module_idx].title));

    // Return cached Virtual Lab immediately so Gemini is never re-called unnecessarily!
    if !req.force_regenerate {
        if let Some(cached_html) = path.modules[module_idx]
            .virtual_lab_html
            .as_deref()
            .filter(|s| !s.trim().is_empty())
        {
            let lab_reused = path.modules[module_idx].lab_reused_from_library
                || path.modules[module_idx].virtual_lab_source.as_deref() == Some("library_reuse");
            let lab_asset_id = if lab_reused {
                path.modules[module_idx]
                    .lab_library_asset_id
                    .clone()
                    .or_else(|| {
                        if path.modules[module_idx].lesson_source.as_deref() == Some("library_reuse") {
                            None
                        } else {
                            path.modules[module_idx].library_asset_id.clone()
                        }
                    })
            } else {
                None
            };
            let lab_score = if lab_reused {
                path.modules[module_idx].lab_match_score.or_else(|| {
                    if path.modules[module_idx].lesson_source.as_deref() == Some("library_reuse") {
                        None
                    } else {
                        path.modules[module_idx].match_score
                    }
                })
            } else {
                None
            };
            let lab_badge = if lab_reused {
                path.modules[module_idx].lab_badge.clone().or_else(|| {
                    if path.modules[module_idx].lesson_source.as_deref() == Some("library_reuse") {
                        None
                    } else {
                        path.modules[module_idx].badge.clone()
                    }
                })
            } else {
                None
            };
            return Ok(Json(json!({
                "module_id": module_id,
                "html": cached_html,
                "source": path.modules[module_idx].virtual_lab_source.clone().unwrap_or_else(|| "ai".to_string()),
                "cached": true,
                "reused_from_library": lab_reused,
                "lab_reused_from_library": lab_reused,
                "library_asset_id": lab_asset_id,
                "match_score": lab_score,
                "badge": lab_badge,
                "related_library_assets": path.related_library_assets
            })));
        }
    }

    // Zero-Token Reuse-First lookup against shared_library (INTERACTIVE_LAB)
    let mut related_library_assets = Vec::new();
    if !req.force_regenerate {
        let query = format!("{} {}", topic_hint, path.topic);
        let lib_items = find_matching_library_candidates(&state, &query, Some("INTERACTIVE_LAB")).await;
        let matches = rank_matches(
            &query,
            Some("INTERACTIVE_LAB"),
            if path.subject.trim().is_empty() { None } else { Some(path.subject.as_str()) },
            if path.grade.trim().is_empty() { None } else { Some(path.grade.as_str()) },
            &lib_items,
            4,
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
                        let badge = badge_for_score(best.score);
                        path.modules[module_idx].virtual_lab_html = Some(lib_html.to_string());
                        path.modules[module_idx].virtual_lab_source = Some("library_reuse".to_string());
                        path.modules[module_idx].lab_reused_from_library = true;
                        path.modules[module_idx].lab_library_asset_id = Some(item.id.clone());
                        path.modules[module_idx].lab_match_score = Some(best.score);
                        path.modules[module_idx].lab_badge = badge.clone();
                        path.updated_at = now_iso();
                        col.replace_one(doc! { "id": &path_id }, &path).await?;

                        state.worker.try_send(BgJob::IncrementLibraryUsage {
                            id: item.id.clone(),
                        });

                        return Ok(Json(json!({
                            "module_id": module_id,
                            "html": lib_html,
                            "source": "library_reuse",
                            "cached": false,
                            "reused_from_library": true,
                            "lab_reused_from_library": true,
                            "library_asset_id": item.id,
                            "match_score": best.score,
                            "badge": badge,
                            "related_library_assets": matches
                        })));
                    }
                }
            }
        }
        related_library_assets = matches;
    }

    let prompt = format!(
        "Tạo thí nghiệm mô phỏng HTML5 Canvas/SVG tương tác cho học sinh Việt Nam.\nChủ đề module: {}\nMôn học: {}\nMục tiêu: {}",
        wrap_untrusted_input(&topic_hint),
        path.subject,
        wrap_untrusted_input(&path.modules[module_idx].objective)
    );

    let lab_cache_key = format!(
        "lab|{}|{}",
        path.subject.trim().to_ascii_lowercase(),
        topic_hint.trim().to_ascii_lowercase()
    );
    let (html, source) = if !req.force_regenerate {
        if let Some((cached_html, cached_src)) = state.cache.ai_cache.get(&lab_cache_key).await {
            state.cache.record_hit();
            (cached_html, cached_src)
        } else {
            state.cache.record_miss();
            let gemini = state.gemini.clone();
            let cache = state.cache.clone();
            let prompt_c = prompt.clone();
            let key_c = lab_cache_key.clone();
            let title_c = path.modules[module_idx].title.clone();
            let topic_c = topic_hint.clone();
            state
                .singleflight_lab
                .run(lab_cache_key, move || async move {
                    let pair = match gemini
                        .generate(SYS_PROMPT_VIRTUAL_LAB, &prompt_c, None, false)
                        .await
                    {
                        Ok(raw) if raw.contains('<') && raw.len() > 200 => {
                            (sanitize_virtual_lab_html(&raw), "ai".to_string())
                        }
                        _ => (
                            curated_virtual_lab(&topic_c, &title_c),
                            "template_fallback".to_string(),
                        ),
                    };
                    cache.ai_cache.insert(key_c, pair.clone()).await;
                    Ok(pair)
                })
                .await
                .unwrap_or_else(|_| {
                    (
                        curated_virtual_lab(&topic_hint, &path.modules[module_idx].title),
                        "template_fallback".to_string(),
                    )
                })
        }
    } else {
        match state
            .gemini
            .generate(SYS_PROMPT_VIRTUAL_LAB, &prompt, None, false)
            .await
        {
            Ok(raw) if raw.contains('<') && raw.len() > 200 => {
                let pair = (sanitize_virtual_lab_html(&raw), "ai".to_string());
                state.cache.ai_cache.insert(lab_cache_key, pair.clone()).await;
                pair
            }
            _ => (
                curated_virtual_lab(&topic_hint, &path.modules[module_idx].title),
                "template_fallback".to_string(),
            ),
        }
    };

    // Auto-archive freshly generated AI lab (never archive template_fallback!)
    if source == "ai" {
        state.worker.try_send(BgJob::ArchiveLibraryAsset(ArchiveAssetPayload {
            title: topic_hint.clone(),
            asset_type: "INTERACTIVE_LAB".to_string(),
            subject: if path.subject.trim().is_empty() { "Tổng hợp".to_string() } else { path.subject.clone() },
            grade_level: path.grade.clone(),
            description: path.modules[module_idx].objective.clone(),
            keywords: extract_keywords(&format!("{} {} {}", topic_hint, path.topic, path.modules[module_idx].title)),
            content_markdown: None,
            html_content: html.clone(),
            creator_id: opt_auth.0.as_ref().map(|u| u.id.clone()),
            creator_name: opt_auth
                .0
                .as_ref()
                .map(|u| u.full_name.clone())
                .unwrap_or_else(|| "MetaLearn AI".to_string()),
        }));
    }

    path.modules[module_idx].virtual_lab_html = Some(html.clone());
    path.modules[module_idx].virtual_lab_source = Some(source.clone());
    path.modules[module_idx].lab_reused_from_library = false;
    path.modules[module_idx].lab_library_asset_id = None;
    path.modules[module_idx].lab_match_score = None;
    path.modules[module_idx].lab_badge = None;
    path.updated_at = now_iso();
    col.replace_one(doc! { "id": &path_id }, &path).await?;

    Ok(Json(json!({
        "module_id": module_id,
        "html": html,
        "source": source,
        "cached": false,
        "reused_from_library": false,
        "lab_reused_from_library": false,
        "library_asset_id": null,
        "match_score": null,
        "badge": null,
        "related_library_assets": related_library_assets
    })))
}

/// Regenerates a single module's lesson markdown directly via Gemini AI,
/// giving students a fresh perspective when they want to bypass a reused library lesson.
pub async fn regenerate_lesson_module(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path((path_id, module_id)): Path<(String, String)>,
    Json(req): Json<GenerateLabRequest>,
) -> AppResult<Json<LearningPath>> {
    let db = state.db.get().await?;
    let col = db.collection::<LearningPath>("learning_paths");
    let mut path = col
        .find_one(doc! { "id": &path_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lộ trình học tập."))?;

    let guest_id = req
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    check_path_access(&path, opt_auth.0.as_ref(), guest_id.as_deref())?;

    let module_idx = path
        .modules
        .iter()
        .position(|m| m.id == module_id)
        .ok_or_else(|| AppError::not_found("Không tìm thấy module học tập."))?;

    let mod_title = path.modules[module_idx].title.clone();
    let mod_obj = path.modules[module_idx].objective.clone();
    let mod_tag = path.modules[module_idx].concept_tag.clone();

    let prompt = format!(
        "Hãy biên soạn lại MỘT phiên bản bài giảng Markdown MỚI theo góc nhìn trực quan, ví dụ thực tế khác biệt (dùng KaTeX $...$ và sơ đồ Mermaid ngắn gọn nếu phù hợp).\n\
        Chủ đề: {}\nMôn: {}\nModule: {}\nMục tiêu: {}\nTrình độ: {}\n\
        Chỉ trả về JSON: {{\"content_markdown\":\"...\",\"key_formulas\":[\"...\"]}}",
        wrap_untrusted_input(&path.topic),
        path.subject,
        wrap_untrusted_input(&mod_title),
        wrap_untrusted_input(&mod_obj),
        path.self_level
    );

    let (new_md, new_formulas, lesson_source) = match state
        .gemini
        .generate(SYS_PROMPT_LEARNING_PATH, &prompt, None, true)
        .await
    {
        Ok(raw) => {
            let clean = strip_json_fences(&raw);
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&clean) {
                let md = val
                    .get("content_markdown")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string);
                let formulas: Vec<String> = val
                    .get("key_formulas")
                    .and_then(|v| v.as_array())
                    .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
                    .unwrap_or_default();
                if let Some(m) = md {
                    (m, formulas, "ai".to_string())
                } else {
                    return Err(AppError::internal("AI chưa trả về nội dung bài giảng mới. Vui lòng thử lại sau."));
                }
            } else {
                return Err(AppError::internal("Phản hồi AI không đúng định dạng JSON."));
            }
        }
        Err(msg) => {
            return Err(AppError::bad_request(format!(
                "Chưa thể gọi AI tạo phiên bản mới lúc này ({msg}). Bài giảng từ Thư viện vẫn sẵn sàng để học."
            )));
        }
    };

    path.modules[module_idx].content_markdown = new_md.clone();
    if !new_formulas.is_empty() {
        path.modules[module_idx].key_formulas = new_formulas;
    }
    path.modules[module_idx].reused_from_library = false;
    path.modules[module_idx].library_asset_id = None;
    path.modules[module_idx].match_score = None;
    path.modules[module_idx].badge = None;
    path.modules[module_idx].lesson_source = Some(lesson_source.clone());
    path.updated_at = now_iso();
    col.replace_one(doc! { "id": &path_id }, &path).await?;

    if lesson_source == "ai" && new_md.trim().len() >= 100 {
        state.worker.try_send(BgJob::ArchiveLibraryAsset(ArchiveAssetPayload {
            title: format!("{} - {}", path.topic, mod_title),
            asset_type: "LESSON".to_string(),
            subject: if path.subject.trim().is_empty() { "Tổng hợp".to_string() } else { path.subject.clone() },
            grade_level: path.grade.clone(),
            description: mod_obj,
            keywords: extract_keywords(&format!("{} {} {}", path.topic, mod_title, mod_tag)),
            content_markdown: Some(new_md),
            html_content: String::new(),
            creator_id: opt_auth.0.as_ref().map(|u| u.id.clone()),
            creator_name: opt_auth
                .0
                .as_ref()
                .map(|u| u.full_name.clone())
                .unwrap_or_else(|| "MetaLearn AI".to_string()),
        }));
    }

    Ok(Json(path))
}

pub async fn complete_module(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path((path_id, module_id)): Path<(String, String)>,
    Json(req): Json<CompleteModuleRequest>,
) -> AppResult<Json<LearningPath>> {
    let db = state.db.get().await?;
    let col = db.collection::<LearningPath>("learning_paths");
    let mut path = col
        .find_one(doc! { "id": &path_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lộ trình học tập."))?;

    let guest_id = req
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    check_path_access(&path, opt_auth.0.as_ref(), guest_id.as_deref())?;

    let module = path
        .modules
        .iter_mut()
        .find(|m| m.id == module_id)
        .ok_or_else(|| AppError::not_found("Không tìm thấy module học tập."))?;

    if !module.mini_check.is_empty() && !req.mini_check_answers.is_empty() {
        let mut correct = 0usize;
        for q in &module.mini_check {
            if req
                .mini_check_answers
                .iter()
                .find(|a| a.question_id == q.id)
                .and_then(|a| a.selected_index)
                == Some(q.correct_index)
            {
                correct += 1;
            }
        }
        module.mini_check_score = Some(
            ((correct as f64 / module.mini_check.len() as f64) * 100.0).round(),
        );
    }

    module.completed = true;
    module.completed_at = Some(now_iso());

    let done_count = path.modules.iter().filter(|m| m.completed).count();
    let total = path.modules.len().max(1);
    path.progress_percent = ((done_count as f64 / total as f64) * 100.0).round() as u32;
    if done_count == path.modules.len() && !path.modules.is_empty() {
        path.status = "completed".to_string();
    }
    path.updated_at = now_iso();

    col.replace_one(doc! { "id": &path_id }, &path).await?;
    Ok(Json(path))
}

pub async fn list_paths(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Query(q): Query<GuestQuery>,
) -> AppResult<Json<Vec<LearningPath>>> {
    let db = state.db.get().await?;
    let guest_id = q
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));

    let filter = if let Some(user) = opt_auth.0 {
        doc! { "user_id": user.id }
    } else if let Some(gid) = guest_id {
        doc! { "guest_session_id": gid, "user_id": null }
    } else {
        return Err(AppError::unauthorized(
            "Vui lòng đăng nhập hoặc cung cấp guest_session_id.",
        ));
    };

    let list = db
        .collection::<LearningPath>("learning_paths")
        .find(filter)
        .sort(doc! { "updated_at": -1 })
        .limit(100)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(list))
}

pub async fn get_path(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(path_id): Path<String>,
    Query(q): Query<GuestQuery>,
) -> AppResult<Json<LearningPath>> {
    let db = state.db.get().await?;
    let path = db
        .collection::<LearningPath>("learning_paths")
        .find_one(doc! { "id": &path_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lộ trình học tập."))?;
    let guest_id = q
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    check_path_access(&path, opt_auth.0.as_ref(), guest_id.as_deref())?;
    Ok(Json(path))
}

pub async fn delete_path(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(path_id): Path<String>,
    Query(q): Query<GuestQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<LearningPath>("learning_paths");
    let path = col
        .find_one(doc! { "id": &path_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lộ trình học tập."))?;
    let guest_id = q
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));
    check_path_access(&path, opt_auth.0.as_ref(), guest_id.as_deref())?;
    col.delete_one(doc! { "id": &path_id }).await?;
    Ok(Json(json!({ "ok": true })))
}

// =========================================================================
// HELPERS & DETERMINISTIC FALLBACKS
// =========================================================================

fn check_path_access(
    path: &LearningPath,
    user: Option<&User>,
    guest_session_id: Option<&str>,
) -> AppResult<()> {
    if let Some(ref owner_id) = path.user_id {
        if let Some(u) = user {
            if u.id == *owner_id || u.role == Role::Admin {
                return Ok(());
            }
        }
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền truy cập lộ trình học tập này.",
        ));
    }

    if let (Some(stored_gid), Some(req_gid)) = (path.guest_session_id.as_deref(), guest_session_id) {
        if !stored_gid.is_empty() && stored_gid == req_gid {
            return Ok(());
        }
    }
    if let Some(u) = user {
        if u.role == Role::Admin {
            return Ok(());
        }
    }
    Err(AppError::forbidden(
        "FORBIDDEN",
        "Thiếu hoặc sai mã phiên khách (guest_session_id) cho lộ trình này.",
    ))
}

async fn generate_modules_for_report(
    state: &AppState,
    path: &LearningPath,
    report: &DiagnosticReport,
) -> (Vec<LearningModule>, String) {
    let weak_topics = format!(
        "Lỗ hổng: {:?}\nHiểu nhầm: {:?}\nNghi đoán mò: {:?}\nĐã vững: {:?}",
        report.gaps.iter().map(|g| &g.concept).collect::<Vec<_>>(),
        report.misconceptions.iter().map(|m| format!("{}: {}", m.concept, m.detail)).collect::<Vec<_>>(),
        report.guesses.iter().map(|g| &g.concept).collect::<Vec<_>>(),
        report.foundations.iter().map(|f| &f.concept).collect::<Vec<_>>()
    );

    let prompt = format!(
        "Xây dựng 3-4 module học tập cá nhân hóa nối tiếp nhau cho học sinh.\n\
        Chủ đề: {}\nMôn: {}\nTrình độ tự đánh giá: {}\nMục tiêu: {}\n\
        Báo cáo chẩn đoán:\n{}\n\
        Trả về JSON duy nhất đúng schema:\n\
        {{\"modules\":[{{\"title\":\"...\",\"objective\":\"...\",\"estimated_minutes\":15,\"concept_tag\":\"...\",\"content_markdown\":\"... (dùng KaTeX $...$)\",\"visual_mermaid\":\"flowchart LR\\nA[...]-->B[...]\",\"key_formulas\":[\"I = \\\\frac{{U}}{{R}}\"],\"virtual_lab_topic\":\"...\",\"mini_check\":[{{\"content\":\"...\",\"options\":[\"A\",\"B\",\"C\",\"D\"],\"correct_index\":0,\"explanation\":\"...\"}}]}}]}}",
        wrap_untrusted_input(&path.topic),
        path.subject,
        path.self_level,
        path.goal,
        wrap_untrusted_input(&weak_topics)
    );

    if let Ok(raw) = state
        .gemini
        .generate(SYS_PROMPT_LEARNING_PATH, &prompt, None, true)
        .await
    {
        let clean = strip_json_fences(&raw);
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&clean) {
            if let Some(arr) = val.get("modules").and_then(|v| v.as_array()) {
                let parsed = parse_modules_json(arr);
                if !parsed.is_empty() {
                    return (parsed, "ai".to_string());
                }
            }
        }
    }

    (fallback_modules(path, report), "template_fallback".to_string())
}

fn parse_diagnostic_questions(val: &serde_json::Value) -> Vec<DiagnosticQuestion> {
    let Some(arr) = val.get("questions").and_then(|v| v.as_array()) else {
        return vec![];
    };
    let mut out = Vec::new();
    for item in arr {
        let content = item.get("content").and_then(|v| v.as_str()).unwrap_or("").trim();
        let options: Vec<String> = item
            .get("options")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.trim().to_string())).collect())
            .unwrap_or_default();
        if content.is_empty() || options.len() < 2 {
            continue;
        }
        let correct_index = item
            .get("correct_index")
            .and_then(|v| v.as_u64())
            .map(|x| x as usize)
            .filter(|&i| i < options.len())
            .unwrap_or(0);
        let option_diagnostics = item
            .get("option_diagnostics")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .map(|m| DiagnosticOptionMeta {
                        text: m.get("text").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                        misconception_tag: m
                            .get("misconception_tag")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string(),
                        misconception_reason: m
                            .get("misconception_reason")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string(),
                    })
                    .collect()
            })
            .unwrap_or_default();

        out.push(DiagnosticQuestion {
            id: Uuid::new_v4().to_string(),
            content: content.to_string(),
            options,
            correct_index,
            explanation: item
                .get("explanation")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string(),
            concept_tag: item
                .get("concept_tag")
                .and_then(|v| v.as_str())
                .unwrap_or("Kiến thức cốt lõi")
                .trim()
                .to_string(),
            difficulty: match item
                .get("difficulty")
                .and_then(|v| v.as_str())
                .unwrap_or("medium")
                .to_ascii_lowercase()
                .as_str()
            {
                "easy" => "easy",
                "hard" => "hard",
                _ => "medium",
            }
            .to_string(),
            option_diagnostics,
        });
    }
    out
}

fn parse_modules_json(arr: &[serde_json::Value]) -> Vec<LearningModule> {
    let mut out = Vec::new();
    for (idx, item) in arr.iter().enumerate() {
        let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("").trim();
        if title.is_empty() {
            continue;
        }
        let mini_check = item
            .get("mini_check")
            .and_then(|v| v.as_array())
            .map(|mc| {
                mc.iter()
                    .filter_map(|q| {
                        let content = q.get("content").and_then(|v| v.as_str())?.trim().to_string();
                        let options: Vec<String> = q
                            .get("options")
                            .and_then(|v| v.as_array())?
                            .iter()
                            .filter_map(|o| o.as_str().map(|s| s.trim().to_string()))
                            .collect();
                        if options.len() < 2 {
                            return None;
                        }
                        let ci = q
                            .get("correct_index")
                            .and_then(|v| v.as_u64())
                            .map(|i| i as usize)
                            .filter(|&i| i < options.len())
                            .unwrap_or(0);
                        Some(MiniCheckQuestion {
                            id: Uuid::new_v4().to_string(),
                            content,
                            options,
                            correct_index: ci,
                            explanation: q
                                .get("explanation")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string(),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        let key_formulas = item
            .get("key_formulas")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
            .unwrap_or_default();

        out.push(LearningModule {
            id: Uuid::new_v4().to_string(),
            order: idx + 1,
            title: title.to_string(),
            objective: item
                .get("objective")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            estimated_minutes: item
                .get("estimated_minutes")
                .and_then(|v| v.as_u64())
                .unwrap_or(15)
                .clamp(5, 90) as u32,
            concept_tag: item
                .get("concept_tag")
                .and_then(|v| v.as_str())
                .unwrap_or("Trọng tâm")
                .to_string(),
            content_markdown: item
                .get("content_markdown")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            visual_mermaid: item
                .get("visual_mermaid")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .filter(|s| !s.trim().is_empty()),
            visual_svg: item
                .get("visual_svg")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .filter(|s| !s.trim().is_empty()),
            key_formulas,
            virtual_lab_topic: item
                .get("virtual_lab_topic")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            virtual_lab_html: None,
            virtual_lab_source: None,
            reused_from_library: false,
            library_asset_id: None,
            match_score: None,
            badge: None,
            lesson_source: None,
            lab_reused_from_library: false,
            lab_library_asset_id: None,
            lab_match_score: None,
            lab_badge: None,
            mini_check,
            completed: false,
            completed_at: None,
            mini_check_score: None,
        });
    }
    out
}

fn fallback_diagnostic_questions(topic: &str, subject: &str) -> Vec<DiagnosticQuestion> {
    let key = format!("{} {}", topic, subject).to_ascii_lowercase();
    if key.contains("ôm") || key.contains("ohm") || key.contains("điện") {
        return vec![
            diag_q("Trong định luật Ôm đối với đoạn mạch chỉ có điện trở thuần, biểu thức nào đúng?", vec!["$I = U \\cdot R$", "$I = \\frac{U}{R}$", "$I = \\frac{R}{U}$", "$U = \\frac{R}{I}$"], 1, "Cường độ dòng điện tỉ lệ thuận với hiệu điện thế và tỉ lệ nghịch với điện trở: $I = U/R$.", "Công thức định luật Ôm", "easy", &[(0, "Nhầm phép nhân/chia", "Nhầm sang công thức tích thay vì thương."), (2, "Nghịch đảo phân số", "Đảo ngược vị trí giữa U và R.")]),
            diag_q("Khi giữ nguyên điện trở $R$ và tăng hiệu điện thế $U$ lên gấp đôi thì cường độ dòng điện $I$ thay đổi thế nào?", vec!["Giảm một nửa", "Không đổi", "Tăng gấp đôi", "Tăng gấp bốn"], 2, "Vì $I$ tỉ lệ thuận với $U$ nên $U$ tăng 2 lần thì $I$ tăng 2 lần.", "Tỉ lệ thuận I - U", "easy", &[(0, "Nhầm tỉ lệ nghịch", "Nhầm quan hệ I-U với I-R.")]),
            diag_q("Đơn vị đo điện trở trong hệ SI là gì?", vec!["Ampe (A)", "Vôn (V)", "Ôm ($\\Omega$)", "Oát (W)"], 2, "Điện trở có đơn vị là Ôm ($\\Omega$), 1 $\\Omega$ = 1 V/A.", "Đơn vị đo", "easy", &[(0, "Nhầm đơn vị dòng điện", "Ampe là đơn vị của cường độ dòng điện I.")]),
            diag_q("Đoạn mạch gồm $R_1 = 4\\Omega$ mắc nối tiếp với $R_2 = 6\\Omega$. Điện trở tương đương là:", vec!["$2.4\\Omega$", "$10\\Omega$", "$24\\Omega$", "$2\\Omega$"], 1, "Mắc nối tiếp: $R_{td} = R_1 + R_2 = 4 + 6 = 10\\Omega$.", "Mạch nối tiếp", "medium", &[(0, "Nhầm công thức song song", "Áp dụng nhầm $\\frac{R_1 R_2}{R_1+R_2}$ của mạch song song.")]),
            diag_q("Nếu mắc hai điện trở $6\\Omega$ song song với nhau, điện trở tương đương bằng:", vec!["$12\\Omega$", "$6\\Omega$", "$3\\Omega$", "$1\\Omega$"], 2, "Hai điện trở bằng nhau mắc song song cho $R_{td} = R/2 = 3\\Omega$.", "Mạch song song", "medium", &[(0, "Nhầm công thức nối tiếp", "Cộng trực tiếp thay vì cộng nghịch đảo.")]),
            diag_q("Công suất tiêu thụ của đoạn mạch thuần trở có thể tính bằng công thức nào sau đây?", vec!["$P = I^2 R$", "$P = \\frac{I}{R}$", "$P = \\frac{U}{I}$", "$P = R \\cdot U^2$"], 0, "Từ $P = U I$ và $U = I R$ suy ra $P = I^2 R = U^2/R$.", "Công suất điện", "medium", &[(2, "Nhầm với điện trở", "$U/I$ là điện trở $R$, không phải công suất $P$.")]),
            diag_q("Một bóng đèn ghi (12V - 6W) hoạt động bình thường. Cường độ dòng điện qua đèn là:", vec!["$2\\text{ A}$", "$0.5\\text{ A}$", "$72\\text{ A}$", "$18\\text{ A}$"], 1, "$I = P/U = 6/12 = 0.5\\text{ A}$.", "Vận dụng công suất", "hard", &[(0, "Đảo ngược P và U", "Lấy $U/P = 12/6 = 2$ thay vì $P/U$.")]),
            diag_q("Điện trở của dây dẫn hình trụ đồng chất thay đổi thế nào khi tăng chiều dài lên 2 lần và giữ nguyên tiết diện?", vec!["Tăng gấp 2 lần", "Giảm đi 2 lần", "Tăng gấp 4 lần", "Không đổi"], 0, "$R = \\rho \\frac{l}{S}$, nên $l$ tăng 2 lần thì $R$ tăng 2 lần.", "Sự phụ thuộc của R", "hard", &[(1, "Nhầm tỉ lệ nghịch với l", "Nhầm vai trò của chiều dài $l$ với tiết diện $S$.")]),
        ];
    }

    vec![
        diag_q(&format!("Phát biểu nào mô tả đúng nhất mục tiêu cốt lõi của chủ đề \"{topic}\"?"), vec!["Hiểu bản chất khái niệm và điều kiện áp dụng", "Học thuộc lòng đáp án mà không cần hiểu", "Chỉ ghi nhớ tên gọi các đại lượng", "Bỏ qua ví dụ thực tế"], 0, "Học sâu luôn bắt đầu từ bản chất khái niệm và điều kiện áp dụng.", "Bản chất khái niệm", "easy", &[(1, "Học vẹt", "Học thuộc bề mặt dễ sai khi đề biến đổi tình huống.")]),
        diag_q(&format!("Khi bắt đầu giải bài toán thuộc \"{topic}\", thao tác nào nên làm đầu tiên?"), vec!["Thử từng đáp án ngẫu nhiên", "Tóm tắt giả thiết, xác định đại lượng cần tìm và kiểm tra đơn vị", "Bỏ qua giả thiết phụ", "Áp dụng ngay công thức nâng cao"], 1, "Tóm tắt và kiểm tra đơn vị giúp hạn chế tối đa sai số cơ bản.", "Chiến lược giải bài", "easy", &[(0, "Thiếu phương pháp", "Thử mò tốn thời gian và dễ mắc bẫy gây nhiễu.")]),
        diag_q(&format!("Dấu hiệu nào cho thấy bạn thực sự nắm vững kiến thức \"{topic}\"?"), vec!["Đọc nhanh câu hỏi và khoanh ngay dưới 1 giây", "Có thể giải thích lại bằng lời của mình và áp dụng vào bài mới", "Chỉ làm đúng bài giống hệt ví dụ sách giáo khoa", "Nhớ được vị trí đáp án A/B/C/D"], 1, "Khả năng giải thích lại và chuyển giao sang tình huống mới là thước đo hiểu thật.", "Đánh giá hiểu sâu", "easy", &[(0, "Ngộ nhận tốc độ", "Làm quá nhanh không đọc kỹ dễ dẫn đến đoán mò.")]),
        diag_q(&format!("Lỗi sai tư duy thường gặp nhất trong \"{topic}\" là gì?"), vec!["Vẽ sơ đồ liên hệ các ý chính", "Nhầm lẫn điều kiện áp dụng công thức/quy tắc", "So sánh kết quả với trường hợp biên", "Tách bài toán lớn thành bước nhỏ"], 1, "Áp dụng sai điều kiện biên là nguồn gốc phổ biến của hiểu nhầm.", "Nhận diện hiểu nhầm", "medium", &[]),
        diag_q(&format!("Trong \"{topic}\", khi hai đại lượng tỉ lệ nghịch với nhau và đại lượng A tăng 3 lần (giữ nguyên yếu tố khác), đại lượng B sẽ:"), vec!["Tăng 3 lần", "Giảm đi 3 lần", "Không đổi", "Giảm 9 lần"], 1, "Tỉ lệ nghịch nghĩa là tích không đổi: A tăng k lần thì B giảm k lần.", "Quan hệ tỉ lệ", "medium", &[(0, "Nhầm tỉ lệ thuận", "Đồng nhất quan hệ tỉ lệ nghịch thành tỉ lệ thuận.")]),
        diag_q(&format!("Để kiểm tra nhanh độ hợp lý của kết quả bài tập \"{topic}\", bạn nên:"), vec!["Kiểm tra dấu, đơn vị và các giá trị giới hạn", "Bỏ qua bước soát lại", "Chỉ kiểm tra phần chữ, bỏ phần số", "Đổi sang kết quả tròn hơn"], 0, "Kiểm tra thứ nguyên và giới hạn giúp bắt lỗi sai ngay lập tức.", "Tự kiểm chứng", "medium", &[]),
        diag_q(&format!("Khi gặp bài toán vận dụng cao về \"{topic}\" kết hợp nhiều kiến thức, cách tiếp cận đúng là:"), vec!["Phân rã bài toán thành các bài toán con theo sơ đồ nhân quả", "Đoán đáp án theo xác suất", "Bỏ qua các dữ kiện trung gian", "Giải gộp toàn bộ trong 1 phép tính"], 0, "Phân rã hệ thống giúp giảm tải nhận thức và xử lý từng bước chính xác.", "Phân rã vấn đề", "hard", &[]),
        diag_q(&format!("Nếu kết quả tính ra trái ngược với trực giác thực tế trong \"{topic}\", hành động đúng nhất là:"), vec!["Giữ nguyên vì máy tính không thể sai", "Soát lại mô hình giả định, điều kiện áp dụng và đổi đơn vị", "Xóa bớt số liệu cho khớp đáp án", "Chọn phương án gần nhất bất kỳ"], 1, "Sai số thường nằm ở mô hình giả định hoặc bước quy đổi đơn vị chứ không ở phép bấm máy.", "Phản biện kết quả", "hard", &[(0, "Tin tuyệt đối vào phép bấm máy", "Nhập sai giả thiết/đơn vị thì kết quả máy vẫn sai.")]),
    ]
}

fn diag_q(
    content: &str,
    options: Vec<&str>,
    correct_index: usize,
    explanation: &str,
    concept_tag: &str,
    difficulty: &str,
    misconceptions: &[(usize, &str, &str)],
) -> DiagnosticQuestion {
    let mut meta: Vec<DiagnosticOptionMeta> = options
        .iter()
        .map(|o| DiagnosticOptionMeta {
            text: (*o).to_string(),
            misconception_tag: String::new(),
            misconception_reason: String::new(),
        })
        .collect();
    for &(idx, tag, reason) in misconceptions {
        if let Some(m) = meta.get_mut(idx) {
            m.misconception_tag = tag.to_string();
            m.misconception_reason = reason.to_string();
        }
    }
    DiagnosticQuestion {
        id: Uuid::new_v4().to_string(),
        content: content.to_string(),
        options: options.into_iter().map(str::to_string).collect(),
        correct_index,
        explanation: explanation.to_string(),
        concept_tag: concept_tag.to_string(),
        difficulty: difficulty.to_string(),
        option_diagnostics: meta,
    }
}

fn is_ohm_topic(topic: &str, subject: &str) -> bool {
    let norm = crate::matching::normalize_vn(&format!("{topic} {subject}"));
    let kws = extract_keywords(&norm);
    kws.iter().any(|k| k == "om" || k == "ohm")
        || norm.contains("mach dien")
        || norm.contains("dien tro")
        || norm.contains("cuong do dong dien")
}

fn fallback_modules(path: &LearningPath, report: &DiagnosticReport) -> Vec<LearningModule> {
    let focus_gap = report
        .gaps
        .first()
        .or_else(|| report.misconceptions.first())
        .map(|x| x.concept.clone())
        .unwrap_or_else(|| path.topic.clone());

    let ohm_topic = is_ohm_topic(&path.topic, &path.subject);
    let key_formulas = if ohm_topic {
        vec!["I = \\frac{U}{R}".to_string(), "P = U \\cdot I".to_string()]
    } else {
        vec![]
    };
    let tip_line = if ohm_topic {
        "- **Mẹo ghi nhớ:** Gắn mỗi đại lượng với ý nghĩa vật lý thực tiễn (ví dụ Định luật Ôm: $I = \\frac{U}{R}$)."
    } else {
        "- **Mẹo ghi nhớ:** Gắn mỗi khái niệm và công thức với một ví dụ trực quan cụ thể thay vì học thuộc máy móc."
    };

    vec![
        LearningModule {
            id: Uuid::new_v4().to_string(),
            order: 1,
            title: format!("Nền tảng cốt lõi: {}", path.topic),
            objective: format!("Hệ thống hóa khái niệm nền và khắc phục lỗ hổng '{}'.", focus_gap),
            estimated_minutes: 12,
            concept_tag: focus_gap.clone(),
            content_markdown: format!(
                "### 1. Bức tranh tổng thể về **{}**\n\n\
                Báo cáo chẩn đoán cho thấy bạn đang vững **{}** phần kiến thức, nhưng cần củng cố **{}** lỗ hổng và **{}** điểm dễ hiểu nhầm.\n\n\
                - **Nguyên tắc 1:** Luôn xác định điều kiện áp dụng trước khi nhớ công thức.\n\
                - **Nguyên tắc 2:** Thống nhất hệ đơn vị chuẩn trước khi thay số.\n\
                {}",
                path.topic,
                report.foundations.len(),
                report.gaps.len(),
                report.misconceptions.len(),
                tip_line
            ),
            visual_mermaid: Some("flowchart LR\nA[\"Đọc dữ kiện\"] --> B[\"Chuẩn hóa đơn vị\"]\nB --> C[\"Chọn quy luật / công thức\"]\nC --> D[\"Kiểm chứng kết quả\"]".to_string()),
            visual_svg: None,
            key_formulas,
            virtual_lab_topic: Some(path.topic.clone()),
            virtual_lab_html: None,
            virtual_lab_source: None,
            reused_from_library: false,
            library_asset_id: None,
            match_score: None,
            badge: None,
            lesson_source: None,
            lab_reused_from_library: false,
            lab_library_asset_id: None,
            lab_match_score: None,
            lab_badge: None,
            mini_check: vec![MiniCheckQuestion {
                id: Uuid::new_v4().to_string(),
                content: "Bước nào giúp ngăn ngừa lỗi sai hệ thống trước khi thay số?".to_string(),
                options: vec![
                    "Kiểm tra điều kiện áp dụng và đổi đúng đơn vị".to_string(),
                    "Khoanh nhanh đáp án ngắn nhất".to_string(),
                    "Bỏ qua giả thiết phụ".to_string(),
                    "Không cần soát lại kết quả".to_string(),
                ],
                correct_index: 0,
                explanation: "Kiểm tra điều kiện và đơn vị là hàng rào chống sai số hiệu quả nhất.".to_string(),
            }],
            completed: false,
            completed_at: None,
            mini_check_score: None,
        },
        LearningModule {
            id: Uuid::new_v4().to_string(),
            order: 2,
            title: "Phá vỡ hiểu nhầm & Thực hành tương tác".to_string(),
            objective: "Trực quan hóa nguyên nhân sai sót qua thí nghiệm mô phỏng HTML5 tương tác.".to_string(),
            estimated_minutes: 15,
            concept_tag: "Trực quan hóa".to_string(),
            content_markdown: format!(
                "### Thực hành với Phòng thí nghiệm ảo\n\n\
                Nhấn nút **\"Tạo thí nghiệm tương tác\"** ở bên dưới để kéo thanh trượt và quan sát trực tiếp quy luật biến thiên của **{}**.\n\n\
                > Khi tự mình thay đổi biến số và dự đoán trước kết quả, não bộ ghi nhớ sâu gấp nhiều lần so với đọc thụ động.",
                path.topic
            ),
            visual_mermaid: Some("flowchart TD\nG[\"Dự đoán\"] --> T[\"Kéo thanh trượt mô phỏng\"]\nT --> O[\"Quan sát đồ thị / hiện tượng\"]\nO --> R[\"Sửa hiểu nhầm\"]".to_string()),
            visual_svg: None,
            key_formulas: vec![],
            virtual_lab_topic: Some(path.topic.clone()),
            virtual_lab_html: None,
            virtual_lab_source: None,
            reused_from_library: false,
            library_asset_id: None,
            match_score: None,
            badge: None,
            lesson_source: None,
            lab_reused_from_library: false,
            lab_library_asset_id: None,
            lab_match_score: None,
            lab_badge: None,
            mini_check: vec![MiniCheckQuestion {
                id: Uuid::new_v4().to_string(),
                content: "Vì sao không nên chọn đáp án quá nhanh ở câu hỏi trung bình/khó?".to_string(),
                options: vec![
                    "Dễ rơi vào bẫy gây nhiễu và không kiểm chứng được hiểu thật".to_string(),
                    "Vì làm chậm lúc nào cũng chắc chắn đúng".to_string(),
                    "Không liên quan đến chất lượng học tập".to_string(),
                    "Do quy định hình thức".to_string(),
                ],
                correct_index: 0,
                explanation: "Chẩn đoán 4 tầng tách biệt giữa hiểu vững và chọn nhanh/đoán mò.".to_string(),
            }],
            completed: false,
            completed_at: None,
            mini_check_score: None,
        },
        LearningModule {
            id: Uuid::new_v4().to_string(),
            order: 3,
            title: "Vận dụng & Tự kiểm chứng".to_string(),
            objective: format!("Chốt kiến thức {} và đạt mục tiêu '{}'.", path.topic, path.goal),
            estimated_minutes: 15,
            concept_tag: "Vận dụng".to_string(),
            content_markdown: format!(
                "### Checklist sẵn sàng kiểm tra\n\n\
                1. Tự giải thích lại **{}** trong 3 câu ngắn không nhìn tài liệu.\n\
                2. Kiểm tra lại toàn bộ câu hỏi đã bị cảnh báo **đoán mò ({} câu)**.\n\
                3. Thử làm thêm 1 đề luyện tập mới trên Azota-Plus để đo sự tiến bộ.",
                path.topic,
                report.guesses.len()
            ),
            visual_mermaid: None,
            visual_svg: None,
            key_formulas: vec![],
            virtual_lab_topic: None,
            virtual_lab_html: None,
            virtual_lab_source: None,
            reused_from_library: false,
            library_asset_id: None,
            match_score: None,
            badge: None,
            lesson_source: None,
            lab_reused_from_library: false,
            lab_library_asset_id: None,
            lab_match_score: None,
            lab_badge: None,
            mini_check: vec![MiniCheckQuestion {
                id: Uuid::new_v4().to_string(),
                content: "Cách hiệu quả nhất để biến lỗ hổng thành kiến thức nền vững là gì?".to_string(),
                options: vec![
                    "Chủ động tự giải thích lại và luyện tập có phản hồi ngay".to_string(),
                    "Đọc lướt lại tiêu đề bài học".to_string(),
                    "Chỉ chép lại đáp án đúng".to_string(),
                    "Bỏ qua phần khó".to_string(),
                ],
                correct_index: 0,
                explanation: "Chủ động truy xuất (Active Recall) kết hợp phản hồi ngay tạo trí nhớ dài hạn bền vững.".to_string(),
            }],
            completed: false,
            completed_at: None,
            mini_check_score: None,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_path(topic: &str, subject: &str) -> LearningPath {
        LearningPath {
            id: "p1".to_string(),
            user_id: None,
            guest_session_id: Some("guest-1".to_string()),
            topic: topic.to_string(),
            subject: subject.to_string(),
            grade: "10".to_string(),
            self_level: "Cơ bản".to_string(),
            goal: "Hiểu bản chất".to_string(),
            source_excerpt: String::new(),
            status: "diagnostic_ready".to_string(),
            diagnostic_questions: vec![],
            diagnostic_report: None,
            modules: vec![],
            related_library_assets: vec![],
            progress_percent: 0,
            source: "ai".to_string(),
            client_id: None,
            created_at: now_iso(),
            updated_at: now_iso(),
        }
    }

    fn empty_report() -> DiagnosticReport {
        DiagnosticReport {
            mastery_score: 5.0,
            correct_count: 1,
            total_questions: 2,
            summary: String::new(),
            foundations: vec![],
            gaps: vec![],
            misconceptions: vec![],
            guesses: vec![],
            question_results: vec![],
        }
    }

    #[test]
    fn fallback_modules_do_not_leak_ohm_formulas_into_other_topics() {
        let parabol = fallback_modules(&sample_path("Hàm số bậc hai Parabol", "Toán học"), &empty_report());
        assert!(parabol[0].key_formulas.is_empty());
        assert!(!parabol[0].content_markdown.contains("Định luật Ôm"));

        let ohm = fallback_modules(&sample_path("Định luật Ôm", "Vật lí"), &empty_report());
        assert_eq!(ohm[0].key_formulas.len(), 2);
        assert!(ohm[0].content_markdown.contains("Định luật Ôm"));
    }
}
