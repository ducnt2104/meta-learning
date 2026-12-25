use crate::codec::fold_vietnamese;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Deserialize)]
pub struct LibraryItemInput {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: Option<Value>,
    #[serde(default)]
    pub normalized_keywords: Option<Value>,
    #[serde(default)]
    pub keywords: Option<Value>,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct FuzzySearchMatch {
    pub id: String,
    pub score: f64,
    pub matched_fields: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FuzzySearchResult {
    pub results: Vec<FuzzySearchMatch>,
    pub total: usize,
    pub elapsed_us: u64,
}

fn normalize_ws(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_space = false;
    for ch in s.chars() {
        if ch.is_whitespace() || matches!(ch, '_' | '-' | '/' | ',' | '.' | ':' | ';' | '(' | ')' | '[' | ']') {
            if !prev_space && !out.is_empty() {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(ch);
            prev_space = false;
        }
    }
    out.trim().to_string()
}

fn fold_norm(s: &str) -> String {
    normalize_ws(&fold_vietnamese(s))
}

fn normalize_subject_vi(s: &str) -> String {
    let folded = fold_norm(s);
    let words: Vec<&str> = folded.split_whitespace().collect();
    if words.len() < 2 {
        return folded;
    }
    let mut out = Vec::with_capacity(words.len());
    let mut i = 0;
    while i < words.len() {
        if i + 1 < words.len() && words[i] == "vat" && words[i + 1] == "ly" {
            out.push("vat");
            out.push("li");
            i += 2;
        } else {
            out.push(words[i]);
            i += 1;
        }
    }
    out.join(" ")
}

fn compact(s: &str) -> String {
    s.chars().filter(|c| !c.is_whitespace()).collect()
}

fn extract_keywords(val: &Option<Value>) -> Vec<String> {
    let Some(v) = val else {
        return Vec::new();
    };
    match v {
        Value::Array(arr) => arr
            .iter()
            .filter_map(Value::as_str)
            .map(fold_norm)
            .filter(|s| !s.is_empty())
            .collect(),
        Value::String(s) => s
            .split([',', ';', '|'])
            .map(fold_norm)
            .filter(|k| !k.is_empty())
            .collect(),
        _ => Vec::new(),
    }
}

fn extract_grade_str(val: &Option<Value>) -> String {
    match val {
        Some(Value::String(s)) => fold_norm(s),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn extract_digits(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_digit()).collect()
}

fn matches_filter(item_val: &str, filter_raw: &str, numeric_grade: bool) -> bool {
    let f = if numeric_grade {
        fold_norm(filter_raw)
    } else {
        normalize_subject_vi(filter_raw)
    };
    if f.is_empty() || f == "all" || f == "tat ca" {
        return true;
    }
    if item_val.is_empty() {
        return false;
    }
    if numeric_grade {
        let f_digits = extract_digits(&f);
        let i_digits = extract_digits(item_val);
        if !f_digits.is_empty() && !i_digits.is_empty() {
            return f_digits == i_digits;
        }
    }
    item_val == f || item_val.contains(&f)
}

/// Bounded Levenshtein edit distance returning None if distance exceeds `max_dist`.
fn levenshtein_bounded(a: &str, b: &str, max_dist: usize) -> Option<usize> {
    let a_chars: Vec<char> = a.chars().collect();
    let b_chars: Vec<char> = b.chars().collect();
    let m = a_chars.len();
    let n = b_chars.len();
    if m.abs_diff(n) > max_dist {
        return None;
    }
    if m == 0 {
        return if n <= max_dist { Some(n) } else { None };
    }
    if n == 0 {
        return if m <= max_dist { Some(m) } else { None };
    }

    let mut prev: Vec<usize> = (0..=n).collect();
    let mut curr: Vec<usize> = vec![0; n + 1];

    for i in 1..=m {
        curr[0] = i;
        let mut row_min = curr[0];
        for j in 1..=n {
            let cost = usize::from(a_chars[i - 1] != b_chars[j - 1]);
            let val = (prev[j] + 1).min(curr[j - 1] + 1).min(prev[j - 1] + cost);
            curr[j] = val;
            if val < row_min {
                row_min = val;
            }
        }
        if row_min > max_dist {
            return None;
        }
        std::mem::swap(&mut prev, &mut curr);
    }

    let dist = prev[n];
    if dist <= max_dist {
        Some(dist)
    } else {
        None
    }
}

/// Returns a subsequence density bonus in [0.0, 1.0] if `needle` appears in order inside `haystack`.
fn subsequence_bonus(needle: &str, haystack: &str) -> Option<f64> {
    let n_chars: Vec<char> = needle.chars().collect();
    if n_chars.len() < 3 {
        return None;
    }
    let h_chars: Vec<char> = haystack.chars().collect();
    if h_chars.len() < n_chars.len() {
        return None;
    }
    let mut ni = 0usize;
    let mut first_pos: Option<usize> = None;
    for (hi, &hc) in h_chars.iter().enumerate() {
        if hc == n_chars[ni] {
            if first_pos.is_none() {
                first_pos = Some(hi);
            }
            ni += 1;
            if ni == n_chars.len() {
                let start = first_pos.unwrap_or(0);
                let span = (hi - start + 1).max(1) as f64;
                let ratio = (n_chars.len() as f64 / span).clamp(0.0, 1.0);
                // Reject overly sparse accidental matches across long titles
                if ratio >= 0.35 {
                    return Some(ratio);
                }
                return None;
            }
        }
    }
    None
}

fn push_unique_field(fields: &mut Vec<String>, name: &str) {
    if !fields.iter().any(|f| f == name) {
        fields.push(name.to_string());
    }
}

fn token_matches_text(tok: &str, text: &str, words: &[&str]) -> bool {
    if tok.chars().count() <= 2 {
        // Avoid noisy mid-word hits for short Vietnamese words like "om", "ph", "la"
        words.contains(&tok)
    } else {
        text.contains(tok)
    }
}

fn best_token_typo_hit(token: &str, words: &[&str]) -> bool {
    let len = token.chars().count();
    let max_dist = if len >= 6 {
        2
    } else if len >= 3 {
        1
    } else {
        return false;
    };
    words.iter().any(|w| levenshtein_bounded(token, w, max_dist).is_some())
}

fn now_us() -> f64 {
    #[cfg(not(target_arch = "wasm32"))]
    {
        use std::time::{SystemTime, UNIX_EPOCH};
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs_f64() * 1_000_000.0)
            .unwrap_or(0.0)
    }
    #[cfg(target_arch = "wasm32")]
    {
        use wasm_bindgen::prelude::*;
        #[wasm_bindgen]
        extern "C" {
            #[wasm_bindgen(js_namespace = performance, js_name = now)]
            fn perf_now_ms() -> f64;
        }
        perf_now_ms() * 1000.0
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct NormalizeKeywordsResult {
    pub normalized_text: String,
    pub keywords: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LibraryMatchCandidate {
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade_level: Option<Value>,
    #[serde(default)]
    pub grade: Option<Value>,
    #[serde(default)]
    pub normalized_keywords: Option<Value>,
    #[serde(default)]
    pub keywords: Option<Value>,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LibraryMatchScoreResult {
    pub score: f64,
    pub tier: String,
    pub matched_keywords: Vec<String>,
}

const VN_STOP_WORDS: &[&str] = &[
    "la", "cua", "va", "trong", "cho", "cac", "nhung", "mot", "duoc", "ve", "voi", "tu", "theo",
    "bai", "hoc", "em", "muon", "hay", "tao", "giai", "thich", "toi", "minh", "ban", "anh", "chi",
    "nay", "kia", "do", "khi", "thi", "ma", "neu", "vi", "nen", "can", "giup", "lam", "xem",
    "biet", "hieu", "nhu", "the", "nao", "sao", "tai", "gi", "co", "khong", "den", "len", "xuong",
    "tren", "duoi", "ra", "vao", "hay", "hoac", "rat", "qua", "nhieu", "it", "bang", "cach", "phan",
    "muc", "noi", "dung", "mo", "phong", "thi", "nghiem", "tuong", "tac", "de", "tai", "ve",
    "hien", "tai", "su", "dung", "viec", "nha", "on", "tap", "ly", "thuyet", "minh", "hoa",
    "truc", "quan", "choi", "thu",
];

fn is_stop_word(tok: &str) -> bool {
    VN_STOP_WORDS.contains(&tok)
}

fn push_unique_str(out: &mut Vec<String>, val: String) {
    if !val.is_empty() && !out.iter().any(|existing| existing == &val) {
        out.push(val);
    }
}

/// Normalizes Vietnamese text (strips diacritics incl. `đ`/`Đ` -> `d`), removes common stop words,
/// and deduplicates meaningful tokens (preserving short domain symbols like `ph`, `u`, `i`, `r`, `2d`, `11`).
pub fn normalize_vn_keywords_impl(text: &str) -> NormalizeKeywordsResult {
    let normalized_text = fold_norm(text);
    let mut keywords: Vec<String> = Vec::new();
    for tok in normalized_text.split_whitespace() {
        let len = tok.chars().count();
        if len == 0 || is_stop_word(tok) {
            continue;
        }
        if len == 1 {
            // Preserve meaningful physics/math/chem single-char variables & digits only
            let ch = tok.chars().next().unwrap_or(' ');
            if ch.is_ascii_digit() || matches!(ch, 'u' | 'i' | 'r' | 'f' | 'v' | 'x' | 'y' | 'a' | 'b' | 'c' | 'm' | 'p' | 'g' | 't') {
                push_unique_str(&mut keywords, tok.to_string());
            }
            continue;
        }
        push_unique_str(&mut keywords, tok.to_string());
    }
    NormalizeKeywordsResult {
        normalized_text,
        keywords,
    }
}

fn collect_keyword_tokens(val: &Option<Value>) -> Vec<String> {
    let mut out = Vec::new();
    for phrase in extract_keywords(val) {
        for tok in normalize_vn_keywords_impl(&phrase).keywords {
            push_unique_str(&mut out, tok);
        }
    }
    out
}

/// Scores similarity (0..100) between a query and a library candidate asset.
/// Tiers: `high` (>= 80), `medium` (50..79), `low` (< 50).
pub fn score_library_match_impl(
    query: &str,
    candidate_json: &str,
) -> Result<LibraryMatchScoreResult, String> {
    let candidate: LibraryMatchCandidate = serde_json::from_str(candidate_json)
        .map_err(|e| format!("candidate_json không hợp lệ: {}", e))?;

    let q_norm = normalize_vn_keywords_impl(query);
    if q_norm.normalized_text.is_empty() {
        return Ok(LibraryMatchScoreResult {
            score: 0.0,
            tier: "low".to_string(),
            matched_keywords: Vec::new(),
        });
    }

    let q_full = &q_norm.normalized_text;
    let q_kws = if q_norm.keywords.is_empty() {
        q_full
            .split_whitespace()
            .map(str::to_string)
            .collect::<Vec<_>>()
    } else {
        q_norm.keywords.clone()
    };

    let title_norm = normalize_subject_vi(&candidate.title);
    let title_kws = normalize_vn_keywords_impl(&title_norm).keywords;
    let subject_norm = normalize_subject_vi(&candidate.subject);
    let subject_kws = normalize_vn_keywords_impl(&subject_norm).keywords;
    let grade_raw = candidate
        .grade_level
        .as_ref()
        .or(candidate.grade.as_ref())
        .cloned();
    let grade_str = extract_grade_str(&grade_raw);
    let grade_digits = extract_digits(&grade_str);
    let desc_kws = normalize_vn_keywords_impl(&candidate.description).keywords;

    let mut cand_kws = collect_keyword_tokens(&candidate.normalized_keywords);
    for t in collect_keyword_tokens(&candidate.keywords) {
        push_unique_str(&mut cand_kws, t);
    }

    let mut all_cand_kws = title_kws.clone();
    for t in &cand_kws {
        push_unique_str(&mut all_cand_kws, t.clone());
    }
    for t in &subject_kws {
        push_unique_str(&mut all_cand_kws, t.clone());
    }
    if !grade_digits.is_empty() {
        push_unique_str(&mut all_cand_kws, grade_digits.clone());
    }
    for t in &desc_kws {
        push_unique_str(&mut all_cand_kws, t.clone());
    }

    let q_compact = compact(q_full);
    let title_compact = compact(&title_norm);
    let q_kw_compact = compact(&q_kws.join(" "));
    let title_kw_compact = compact(&title_kws.join(" "));

    // Direct exact / near-exact title match -> high tier immediately
    if title_norm == *q_full
        || (!q_kw_compact.is_empty() && q_kw_compact == title_kw_compact)
        || (!q_compact.is_empty() && q_compact == title_compact)
    {
        return Ok(LibraryMatchScoreResult {
            score: 100.0,
            tier: "high".to_string(),
            matched_keywords: q_kws,
        });
    }

    let mut matched_keywords: Vec<String> = Vec::new();
    let mut weighted_hit_sum = 0.0f64;

    for qk in &q_kws {
        let len = qk.chars().count();
        let in_title = title_kws.iter().any(|tk| tk == qk || (len >= 4 && tk.contains(qk)));
        let in_kw = cand_kws.iter().any(|ck| ck == qk || (len >= 4 && ck.contains(qk)));
        let in_subject = subject_kws.iter().any(|sk| sk == qk);
        let in_grade = !grade_digits.is_empty() && *qk == grade_digits;
        let in_desc = desc_kws.iter().any(|dk| dk == qk);

        let typo_title = !in_title
            && len >= 4
            && title_kws
                .iter()
                .any(|tk| levenshtein_bounded(qk, tk, if len >= 6 { 2 } else { 1 }).is_some());
        let typo_kw = !in_kw
            && len >= 4
            && cand_kws
                .iter()
                .any(|ck| levenshtein_bounded(qk, ck, if len >= 6 { 2 } else { 1 }).is_some());

        let token_credit = if in_title {
            1.0
        } else if in_kw {
            0.95
        } else if typo_title || typo_kw {
            0.78
        } else if in_subject || in_grade {
            0.70
        } else if in_desc {
            0.55
        } else {
            0.0
        };

        if token_credit > 0.0 {
            weighted_hit_sum += token_credit;
            push_unique_str(&mut matched_keywords, qk.clone());
        }
    }

    let q_coverage = if q_kws.is_empty() {
        0.0
    } else {
        weighted_hit_sum / q_kws.len() as f64
    };

    // Title-keyword coverage helps boost concise queries like "dinh luat om" matching "Định luật Ôm & mạch điện"
    let title_hits = title_kws
        .iter()
        .filter(|tk| matched_keywords.contains(tk))
        .count();
    let title_coverage = if title_kws.is_empty() {
        0.0
    } else {
        title_hits as f64 / title_kws.len() as f64
    };

    let core_union_len = {
        let mut union = title_kws.clone();
        for qk in &q_kws {
            push_unique_str(&mut union, qk.clone());
        }
        union.len().max(1)
    };
    let core_jaccard = title_hits as f64 / core_union_len as f64;

    let mut raw_score = q_coverage * 68.0 + title_coverage * 20.0 + core_jaccard * 12.0;

    // Bonus when full keyword phrase sits contiguously inside title or normalized keywords
    let q_kw_phrase = q_kws.join(" ");
    let raw_kw_phrases = {
        let mut ps = extract_keywords(&candidate.normalized_keywords);
        ps.extend(extract_keywords(&candidate.keywords));
        ps
    };
    let phrase_in_title = !q_kw_phrase.is_empty()
        && (title_norm.contains(q_full) || title_kws.join(" ").contains(&q_kw_phrase));
    let phrase_in_kw = !q_kw_phrase.is_empty()
        && raw_kw_phrases
            .iter()
            .any(|p| p == q_full || p == &q_kw_phrase || p.contains(&q_kw_phrase));

    if phrase_in_title {
        raw_score += 18.0;
    } else if phrase_in_kw {
        raw_score += 14.0;
    }

    // Small bonus when query includes matching subject/grade context
    if !subject_kws.is_empty() && subject_kws.iter().all(|sk| q_kws.contains(sk)) {
        raw_score += 6.0;
    }
    if !grade_digits.is_empty() && q_kws.contains(&grade_digits) {
        raw_score += 4.0;
    }

    let score = (raw_score.clamp(0.0, 100.0) * 100.0).round() / 100.0;
    let tier = if score >= 80.0 {
        "high"
    } else if score >= 50.0 {
        "medium"
    } else {
        "low"
    }
    .to_string();

    Ok(LibraryMatchScoreResult {
        score,
        tier,
        matched_keywords,
    })
}

pub fn fuzzy_search_library_impl(
    items_json: &str,
    query: &str,
    subject_filter: &str,
    grade_filter: &str,
) -> Result<FuzzySearchResult, String> {
    let start_us = now_us();
    let items: Vec<LibraryItemInput> =
        serde_json::from_str(items_json).map_err(|e| format!("items_json không hợp lệ: {}", e))?;

    let q_fold = normalize_subject_vi(query);
    let q_compact = compact(&q_fold);
    let q_tokens: Vec<&str> = q_fold.split_whitespace().collect();

    let mut scored: Vec<(FuzzySearchMatch, String)> = Vec::new();

    for item in items {
        let title_fold = normalize_subject_vi(&item.title);
        let subject_fold = normalize_subject_vi(&item.subject);
        let grade_fold = extract_grade_str(&item.grade);
        let desc_fold = normalize_subject_vi(&item.description);

        if !matches_filter(&subject_fold, subject_filter, false) {
            continue;
        }
        if !matches_filter(&grade_fold, grade_filter, true) {
            continue;
        }

        if q_fold.is_empty() {
            scored.push((
                FuzzySearchMatch {
                    id: item.id,
                    score: 1.0,
                    matched_fields: Vec::new(),
                },
                title_fold,
            ));
            continue;
        }

        let mut kw_list = extract_keywords(&item.normalized_keywords);
        let extra_kw = extract_keywords(&item.keywords);
        kw_list.extend(extra_kw);

        let mut score = 0.0f64;
        let mut matched_fields: Vec<String> = Vec::new();

        // Full-phrase matches (priority: exact title > title prefix > title substring > keyword > subject > description)
        if title_fold == q_fold {
            score += 120.0;
            push_unique_field(&mut matched_fields, "title");
        } else if title_fold.starts_with(&q_fold) {
            score += 95.0;
            push_unique_field(&mut matched_fields, "title");
        } else if title_fold.contains(&q_fold) {
            score += 75.0;
            push_unique_field(&mut matched_fields, "title");
        }

        let kw_exact = kw_list.iter().any(|k| k == &q_fold);
        let kw_sub = !kw_exact && kw_list.iter().any(|k| k.contains(&q_fold));
        if kw_exact {
            score += 65.0;
            push_unique_field(&mut matched_fields, "keywords");
        } else if kw_sub {
            score += 45.0;
            push_unique_field(&mut matched_fields, "keywords");
        }

        if subject_fold == q_fold || (!subject_fold.is_empty() && subject_fold.contains(&q_fold)) {
            score += 35.0;
            push_unique_field(&mut matched_fields, "subject");
        }

        if !desc_fold.is_empty() && desc_fold.contains(&q_fold) {
            score += 25.0;
            push_unique_field(&mut matched_fields, "description");
        }

        // Token-level & typo-tolerant matching
        let title_words: Vec<&str> = title_fold.split_whitespace().collect();
        let kw_joined = kw_list.join(" ");
        let kw_words: Vec<&str> = kw_joined.split_whitespace().collect();
        let subject_words: Vec<&str> = subject_fold.split_whitespace().collect();
        let desc_words: Vec<&str> = desc_fold.split_whitespace().collect();

        let mut matched_token_count = 0usize;
        for tok in &q_tokens {
            let mut hit_any = false;
            if token_matches_text(tok, &title_fold, &title_words) {
                score += 18.0;
                push_unique_field(&mut matched_fields, "title");
                hit_any = true;
            } else if best_token_typo_hit(tok, &title_words) {
                score += 10.0;
                push_unique_field(&mut matched_fields, "title");
                hit_any = true;
            }

            if token_matches_text(tok, &kw_joined, &kw_words) {
                score += 14.0;
                push_unique_field(&mut matched_fields, "keywords");
                hit_any = true;
            } else if best_token_typo_hit(tok, &kw_words) {
                score += 8.0;
                push_unique_field(&mut matched_fields, "keywords");
                hit_any = true;
            }

            if token_matches_text(tok, &subject_fold, &subject_words) {
                score += 8.0;
                push_unique_field(&mut matched_fields, "subject");
                hit_any = true;
            } else if best_token_typo_hit(tok, &subject_words) {
                score += 4.0;
                push_unique_field(&mut matched_fields, "subject");
                hit_any = true;
            }

            if token_matches_text(tok, &desc_fold, &desc_words) {
                score += 6.0;
                push_unique_field(&mut matched_fields, "description");
                hit_any = true;
            } else if best_token_typo_hit(tok, &desc_words) {
                score += 2.0;
                push_unique_field(&mut matched_fields, "description");
                hit_any = true;
            }

            if hit_any {
                matched_token_count += 1;
            }
        }

        let has_phrase_hit = title_fold.contains(&q_fold)
            || kw_exact
            || kw_sub
            || (!subject_fold.is_empty() && subject_fold.contains(&q_fold))
            || (!desc_fold.is_empty() && desc_fold.contains(&q_fold));

        if matched_token_count == q_tokens.len() && q_tokens.len() > 1 {
            score += 20.0;
        }

        // Typo subsequence bonus when query wasn't already a direct title substring
        let mut has_subseq_hit = false;
        if !title_fold.contains(&q_fold) {
            let title_compact = compact(&title_fold);
            if let Some(ratio) = subsequence_bonus(&q_compact, &title_compact) {
                score += 12.0 + ratio * 10.0;
                push_unique_field(&mut matched_fields, "title");
                has_subseq_hit = true;
            }
        }

        // Require meaningful multi-token coverage (unless direct phrase or dense title subsequence hit)
        if !has_phrase_hit && !has_subseq_hit && q_tokens.len() >= 2 {
            let min_required = q_tokens.len().div_ceil(2);
            if matched_token_count < min_required {
                continue;
            }
        }

        if score > 0.0 {
            scored.push((
                FuzzySearchMatch {
                    id: item.id,
                    score: (score * 100.0).round() / 100.0,
                    matched_fields,
                },
                title_fold,
            ));
        }
    }

    if !q_fold.is_empty() {
        scored.sort_by(|a, b| {
            b.0.score
                .total_cmp(&a.0.score)
                .then_with(|| a.1.cmp(&b.1))
                .then_with(|| a.0.id.cmp(&b.0.id))
        });
    }

    let results: Vec<FuzzySearchMatch> = scored.into_iter().map(|(m, _)| m).collect();
    let total = results.len();
    let elapsed_us = (now_us() - start_us).max(0.0).round() as u64;

    Ok(FuzzySearchResult {
        results,
        total,
        elapsed_us,
    })
}

#[derive(Debug, Clone, Deserialize)]
pub struct CatalogItemInput {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub category: String,
    #[serde(default, alias = "categoryLabel")]
    pub category_label: String,
    #[serde(default)]
    pub rarity: String,
    #[serde(default, alias = "rarityLabel")]
    pub rarity_label: String,
    #[serde(default)]
    pub tags: Option<Value>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct CatalogSearchFilters {
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub rarity: String,
    #[serde(default)]
    pub tag: String,
    #[serde(default)]
    pub limit: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct CatalogSearchResult {
    pub ids: Vec<String>,
    pub total: usize,
    pub elapsed_us: u64,
}

/// High-speed Vietnamese diacritic-insensitive catalog search & filter (for >=1,000 Shop items).
/// Returns `{ ids, total, elapsed_us }` matching `wasm.worker.ts::search_catalog_items`.
pub fn search_catalog_items_impl(
    items_json: &str,
    query: &str,
    filters_json: &str,
) -> Result<CatalogSearchResult, String> {
    let t0 = now_us();
    let items: Vec<CatalogItemInput> = serde_json::from_str(items_json)
        .map_err(|e| format!("Invalid items JSON: {}", e))?;
    let filters: CatalogSearchFilters = if filters_json.trim().is_empty() {
        CatalogSearchFilters::default()
    } else {
        serde_json::from_str(filters_json)
            .map_err(|e| format!("Invalid filters JSON: {}", e))?
    };

    let q_fold = fold_norm(query);
    let q_compact = compact(&q_fold);
    let q_tokens: Vec<&str> = if q_fold.is_empty() {
        Vec::new()
    } else {
        q_fold.split_whitespace().collect()
    };
    let cat_filter = fold_norm(&filters.category);
    let rarity_filter = fold_norm(&filters.rarity);
    let tag_filter = fold_norm(&filters.tag);

    let mut scored: Vec<(String, i32)> = Vec::with_capacity(items.len().min(256));

    for item in items {
        let id = item.id.trim().to_string();
        if id.is_empty() {
            continue;
        }
        if !cat_filter.is_empty() && cat_filter != "all" && fold_norm(&item.category) != cat_filter {
            continue;
        }
        if !rarity_filter.is_empty()
            && rarity_filter != "all"
            && fold_norm(&item.rarity) != rarity_filter
        {
            continue;
        }
        let tags_joined = extract_keywords(&item.tags).join(" ");
        if !tag_filter.is_empty() && tag_filter != "all" && !tags_joined.contains(&tag_filter) {
            continue;
        }

        if q_fold.is_empty() {
            scored.push((id, 1));
            continue;
        }

        let name_raw = if !item.name.trim().is_empty() {
            item.name.as_str()
        } else {
            item.title.as_str()
        };
        let name_fold = fold_norm(name_raw);
        let desc_fold = fold_norm(&item.description);
        let cat_fold = fold_norm(if !item.category_label.trim().is_empty() {
            item.category_label.as_str()
        } else {
            item.category.as_str()
        });
        let rar_fold = fold_norm(if !item.rarity_label.trim().is_empty() {
            item.rarity_label.as_str()
        } else {
            item.rarity.as_str()
        });

        let mut score: i32 = 0;
        if name_fold == q_fold {
            score += 120;
        } else if name_fold.starts_with(&q_fold) {
            score += 95;
        } else if name_fold.contains(&q_fold) {
            score += 80;
        }
        if tags_joined.contains(&q_fold) {
            score += 50;
        }
        if cat_fold.contains(&q_fold) || rar_fold.contains(&q_fold) {
            score += 35;
        }
        if desc_fold.contains(&q_fold) {
            score += 25;
        }

        let mut matched_tokens = 0usize;
        let mut all_tokens_matched = true;
        for tok in &q_tokens {
            if name_fold.contains(tok) {
                score += 18;
                matched_tokens += 1;
            } else if tags_joined.contains(tok) {
                score += 12;
                matched_tokens += 1;
            } else if cat_fold.contains(tok) || rar_fold.contains(tok) || desc_fold.contains(tok) {
                score += 8;
                matched_tokens += 1;
            } else {
                all_tokens_matched = false;
            }
        }

        if q_tokens.len() > 1 && !all_tokens_matched && score < 50 {
            score = 0;
        } else if all_tokens_matched && q_tokens.len() > 1 {
            score += 20;
        } else if q_tokens.len() == 1 && matched_tokens == 0 && score < 25 {
            score = 0;
        }

        if score == 0 && q_fold.chars().count() >= 3 {
            if let Some(ratio) = subsequence_bonus(&q_compact, &compact(&name_fold)) {
                score += (ratio * 20.0).round() as i32;
            }
        }

        if score > 0 {
            scored.push((id, score));
        }
    }

    if !q_fold.is_empty() {
        scored.sort_by(|a, b| b.1.cmp(&a.1));
    }

    let total = scored.len();
    let iter = scored.into_iter().map(|(id, _)| id);
    let ids: Vec<String> = if filters.limit > 0 {
        iter.take(filters.limit).collect()
    } else {
        iter.collect()
    };
    let elapsed_us = (now_us() - t0).max(1.0).round() as u64;

    Ok(CatalogSearchResult {
        ids,
        total,
        elapsed_us,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_items() -> &'static str {
        r#"[
            {"id":"lab-ohm","title":"Định luật Ôm & mạch điện","subject":"Vật lí","grade":11,"normalized_keywords":["dinh luat om","mach dien","dien tro"],"description":"Mô phỏng U = I * R"},
            {"id":"lab-parabol","title":"Đồ thị Parabol y = ax^2 + bx + c","subject":"Toán học","grade":"10","keywords":["parabol","ham so bac hai","đỉnh"],"description":"Thay đổi hệ số a, b, c"},
            {"id":"lab-sort","title":"Thuật toán Sắp xếp","subject":"Tin học","grade":"11","normalized_keywords":["bubble sort","quick sort","sap xep"],"description":"Minh họa từng bước sắp xếp mảng"},
            {"id":"lab-ph","title":"Cân bằng pH & chuẩn độ","subject":"Hóa học","grade":11,"keywords":["axit","bazo","ph"],"description":"Đổi màu chất chỉ thị"}
        ]"#
    }

    #[test]
    fn searches_vietnamese_without_diacritics_and_handles_d_stroke() {
        let res = fuzzy_search_library_impl(sample_items(), "dinh luat om", "", "").unwrap();
        assert_eq!(res.total, 1);
        assert_eq!(res.results[0].id, "lab-ohm");
        assert!(res.results[0].matched_fields.contains(&"title".to_string()));
        assert!(res.results[0].matched_fields.contains(&"keywords".to_string()));

        let res2 = fuzzy_search_library_impl(sample_items(), "sap xep", "", "").unwrap();
        assert_eq!(res2.total, 1);
        assert_eq!(res2.results[0].id, "lab-sort");

        let res3 = fuzzy_search_library_impl(sample_items(), "parabol", "", "").unwrap();
        assert_eq!(res3.total, 1);
        assert_eq!(res3.results[0].id, "lab-parabol");
    }

    #[test]
    fn supports_typo_tolerance_and_subsequence_bonus() {
        let res = fuzzy_search_library_impl(sample_items(), "parbol", "", "").unwrap();
        assert!(res.total >= 1);
        assert_eq!(res.results[0].id, "lab-parabol");

        let typo2 = fuzzy_search_library_impl(sample_items(), "thuat ton sapxep", "", "").unwrap();
        assert!(typo2.total >= 1);
        assert_eq!(typo2.results[0].id, "lab-sort");
    }

    #[test]
    fn applies_subject_and_grade_filters() {
        let grade11 = fuzzy_search_library_impl(sample_items(), "", "", "11").unwrap();
        assert_eq!(grade11.total, 3);

        let grade10_label = fuzzy_search_library_impl(sample_items(), "", "", "Lớp 10").unwrap();
        assert_eq!(grade10_label.total, 1);
        assert_eq!(grade10_label.results[0].id, "lab-parabol");

        let phys = fuzzy_search_library_impl(sample_items(), "", "vat li", "11").unwrap();
        assert_eq!(phys.total, 1);
        assert_eq!(phys.results[0].id, "lab-ohm");

        // Vietnamese i/y spelling equivalence: "Vật lý" filter and query match "Vật lí"
        let phys_y = fuzzy_search_library_impl(sample_items(), "", "Vật lý", "11").unwrap();
        assert_eq!(phys_y.total, 1);
        assert_eq!(phys_y.results[0].id, "lab-ohm");

        let phys_q = fuzzy_search_library_impl(sample_items(), "vat ly", "", "").unwrap();
        assert_eq!(phys_q.total, 1);
        assert_eq!(phys_q.results[0].id, "lab-ohm");
    }

    #[test]
    fn handles_legacy_string_and_array_normalized_keywords() {
        let legacy_items = r#"[
            {"id":"legacy-1","title":"Định luật Ôm","subject":"Vật lí","grade":"11","normalized_keywords":"dinh luat om, mach dien"}
        ]"#;
        let res = fuzzy_search_library_impl(legacy_items, "mach dien", "Vật lý", "").unwrap();
        assert_eq!(res.total, 1);
        assert_eq!(res.results[0].id, "legacy-1");
    }

    #[test]
    fn returns_empty_for_unmatched_query() {
        let res = fuzzy_search_library_impl(sample_items(), "zzzzqqqq", "", "").unwrap();
        assert_eq!(res.total, 0);
        assert!(res.results.is_empty());
    }

    #[test]
    fn normalizes_vietnamese_keywords_and_removes_stopwords() {
        let res = normalize_vn_keywords_impl(
            "Em muốn tạo bài học giải thích về Định luật Ôm và mạch điện trong Vật lí 11",
        );
        assert!(res.normalized_text.contains("dinh luat om"));
        assert!(res.keywords.contains(&"dinh".to_string()));
        assert!(res.keywords.contains(&"luat".to_string()));
        assert!(res.keywords.contains(&"om".to_string()));
        assert!(res.keywords.contains(&"mach".to_string()));
        assert!(res.keywords.contains(&"dien".to_string()));
        assert!(res.keywords.contains(&"vat".to_string()));
        assert!(res.keywords.contains(&"li".to_string()));
        assert!(res.keywords.contains(&"11".to_string()));
        for stop in ["em", "muon", "tao", "bai", "hoc", "giai", "thich", "ve", "va", "trong"] {
            assert!(!res.keywords.contains(&stop.to_string()), "stopword leaked: {}", stop);
        }
        // Deduplication check
        let dup = normalize_vn_keywords_impl("Định luật Ôm - định luật Ôm của mạch");
        assert_eq!(dup.keywords.iter().filter(|k| *k == "dinh").count(), 1);
    }

    #[test]
    fn scores_library_match_across_high_medium_low_tiers() {
        let ohm = r#"{
            "title": "Định luật Ôm & mạch điện song song",
            "subject": "Vật lí",
            "grade_level": "11",
            "normalized_keywords": ["dinh luat om", "mach dien song song", "dien tro"],
            "description": "Mô phỏng cường độ dòng điện I = U / R"
        }"#;

        let high = score_library_match_impl("dinh luat om va mach dien song song", ohm).unwrap();
        assert!(high.score >= 80.0, "expected high >= 80, got {}", high.score);
        assert_eq!(high.tier, "high");
        assert!(high.matched_keywords.contains(&"dinh".to_string()));

        let med = score_library_match_impl("mach dien dien tro", ohm).unwrap();
        assert!(
            med.score >= 50.0 && med.score < 80.0,
            "expected medium 50..79.99, got {} (matched: {:?})",
            med.score,
            med.matched_keywords
        );
        assert_eq!(med.tier, "medium");

        let low = score_library_match_impl("cân bằng pH dung dịch axit bazo", ohm).unwrap();
        assert!(low.score < 50.0, "expected low < 50, got {}", low.score);
        assert_eq!(low.tier, "low");
    }

    #[test]
    fn searches_catalog_items_with_vn_diacritics_filters_and_and_semantics() {
        let items = r#"[
            {"id":"t1","name":"Đế Vương Tri Thức","category":"titles","categoryLabel":"Danh hiệu","rarity":"legendary","tags":["hoang kim","vip"]},
            {"id":"t2","name":"Học Giả Trẻ","category":"titles","categoryLabel":"Danh hiệu","rarity":"common","tags":["mien phi"]},
            {"id":"p1","name":"Đom Đóm Đại Ngàn","category":"pets","categoryLabel":"Thú cưng","rarity":"rare","tags":["exp buff"]}
        ]"#;

        let res = search_catalog_items_impl(items, "de vuong tri thuc", "{}", ).unwrap();
        assert_eq!(res.total, 1);
        assert_eq!(res.ids, vec!["t1"]);

        let filtered = search_catalog_items_impl(
            items,
            "",
            r#"{"category":"titles","rarity":"common"}"#,
        )
        .unwrap();
        assert_eq!(filtered.total, 1);
        assert_eq!(filtered.ids, vec!["t2"]);

        let d_stroke = search_catalog_items_impl(items, "dom dom dai ngan", "{}").unwrap();
        assert_eq!(d_stroke.total, 1);
        assert_eq!(d_stroke.ids, vec!["p1"]);

        // Multi-word AND semantics rejects partial-only unrelated item
        let partial = search_catalog_items_impl(items, "hoc gia dragon", "{}").unwrap();
        assert_eq!(partial.total, 0);
    }
}
