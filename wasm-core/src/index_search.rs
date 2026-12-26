use crate::codec::fold_vietnamese;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cell::RefCell;
use std::collections::HashMap;
use unicode_normalization::UnicodeNormalization;

const FIELD_TITLE: u8 = 1;
const FIELD_KEYWORDS: u8 = 2;
const FIELD_SUBJECT: u8 = 4;
const FIELD_BODY: u8 = 8;

const BM25_K1: f64 = 1.2;
const BM25_B: f64 = 0.75;

/// Common Vietnamese stopwords damped during BM25 scoring so domain terms dominate ranking.
fn is_vn_stopword(tok: &str) -> bool {
    matches!(
        tok,
        "cua"
            | "cac"
            | "la"
            | "va"
            | "trong"
            | "cho"
            | "mot"
            | "nhung"
            | "duoc"
            | "cau"
            | "bai"
            | "sau"
            | "day"
            | "nao"
            | "khi"
            | "voi"
            | "ve"
            | "tu"
            | "den"
            | "tai"
            | "theo"
            | "de"
            | "co"
            | "khong"
            | "the"
            | "of"
            | "and"
            | "in"
            | "to"
            | "a"
    )
}

#[derive(Debug, Clone, Deserialize)]
pub struct IndexDocInput {
    pub id: String,
    #[serde(default, alias = "question_content")]
    pub title: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default, alias = "grade_level")]
    pub grade: Option<Value>,
    #[serde(default)]
    pub engine_type: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub difficulty: String,
    #[serde(default, alias = "section")]
    pub part: String,
    #[serde(default)]
    pub question_type: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub mastered: Option<bool>,
    #[serde(default)]
    pub exam_title: String,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default)]
    pub keywords: Option<Value>,
    #[serde(default)]
    pub normalized_keywords: Option<Value>,
    #[serde(default)]
    pub tags: Option<Value>,
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct SearchIndexFilters {
    #[serde(default)]
    pub subject: String,
    #[serde(default, alias = "grade_level")]
    pub grade: String,
    #[serde(default)]
    pub engine_type: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub difficulty: String,
    #[serde(default)]
    pub tag: String,
    #[serde(default, alias = "section")]
    pub part: String,
    #[serde(default)]
    pub question_type: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub mastered: Option<bool>,
    #[serde(default, alias = "diacriticSensitive")]
    pub diacritic_sensitive: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchIndexBuildResult {
    pub namespace: String,
    pub count: usize,
    pub vocab_size: usize,
    pub build_us: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SearchIndexHit {
    pub id: String,
    pub score: f64,
    pub matched_fields: Vec<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub snippet: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub match_offsets: Vec<[usize; 2]>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchIndexQueryResult {
    pub namespace: String,
    pub results: Vec<SearchIndexHit>,
    pub total: usize,
    pub indexed_count: usize,
    pub elapsed_us: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchIndexClearResult {
    pub namespace: String,
    pub removed: bool,
}

#[derive(Debug, Clone, Copy)]
struct Posting {
    doc_idx: u32,
    field_mask: u8,
    weighted_tf: f32,
}

struct IndexedDoc {
    id: String,
    title_raw: String,
    title_raw_lower: String,
    body_raw: String,
    body_raw_lower: String,
    title_fold: String,
    title_compact: String,
    kw_list: Vec<String>,
    kw_joined: String,
    subject_fold: String,
    topic_fold: String,
    body_fold: String,
    grade_fold: String,
    grade_digits: String,
    engine_fold: String,
    category_fold: String,
    difficulty_fold: String,
    part_fold: String,
    qtype_fold: String,
    status_fold: String,
    mastered: Option<bool>,
    doc_len: f32,
}

struct SearchIndex {
    docs: Vec<IndexedDoc>,
    avg_doc_len: f64,
    /// Folded token -> Vec<Posting> for O(1) BM25 candidate lookup
    token_postings: HashMap<String, Vec<Posting>>,
    /// Exact lowercase NFC token -> Vec<Posting> for diacritic-sensitive mode & exact-accent boost
    exact_postings: HashMap<String, Vec<Posting>>,
    /// 2-char and 3-char prefix -> Vec<vocab_idx> for O(1) prefix candidate lookup
    prefix2_vocab: HashMap<String, Vec<u32>>,
    prefix3_vocab: HashMap<String, Vec<u32>>,
    vocab: Vec<String>,
}

thread_local! {
    static SEARCH_INDEXES: RefCell<HashMap<String, SearchIndex>> = RefCell::new(HashMap::new());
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

fn normalize_ws(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_space = false;
    for ch in s.chars() {
        if ch.is_whitespace()
            || matches!(
                ch,
                '_' | '-' | '/' | ',' | '.' | ':' | ';' | '(' | ')' | '[' | ']' | '{' | '}' | '?' | '!'
            )
        {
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

fn normalize_nfc_lower(s: &str) -> String {
    let nfc: String = s.nfc().collect();
    normalize_ws(&nfc.to_lowercase())
}

fn fold_vn_canonical(s: &str) -> String {
    let folded = normalize_ws(&fold_vietnamese(s));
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
        } else if i + 1 < words.len() && words[i] == "dia" && words[i + 1] == "ly" {
            out.push("dia");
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

fn extract_digits(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_digit()).collect()
}

fn extract_grade_str(val: &Option<Value>) -> String {
    match val {
        Some(Value::String(s)) => fold_vn_canonical(s),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn extract_str_list(val: &Option<Value>) -> Vec<String> {
    let Some(v) = val else {
        return Vec::new();
    };
    match v {
        Value::Array(arr) => arr
            .iter()
            .filter_map(Value::as_str)
            .map(fold_vn_canonical)
            .filter(|s| !s.is_empty())
            .collect(),
        Value::String(s) => s
            .split([',', ';', '|'])
            .map(fold_vn_canonical)
            .filter(|k| !k.is_empty())
            .collect(),
        _ => Vec::new(),
    }
}

fn levenshtein_bounded(a: &str, b: &str, max_dist: usize) -> Option<usize> {
    if a.is_ascii() && b.is_ascii() {
        let ab = a.as_bytes();
        let bb = b.as_bytes();
        let m = ab.len();
        let n = bb.len();
        if m.abs_diff(n) > max_dist {
            return None;
        }
        if m == 0 {
            return (n <= max_dist).then_some(n);
        }
        if n == 0 {
            return (m <= max_dist).then_some(m);
        }
        let mut prev: Vec<usize> = (0..=n).collect();
        let mut curr: Vec<usize> = vec![0; n + 1];
        for i in 1..=m {
            curr[0] = i;
            let mut row_min = i;
            for j in 1..=n {
                let cost = usize::from(ab[i - 1] != bb[j - 1]);
                let v = (prev[j] + 1).min(curr[j - 1] + 1).min(prev[j - 1] + cost);
                curr[j] = v;
                if v < row_min {
                    row_min = v;
                }
            }
            if row_min > max_dist {
                return None;
            }
            std::mem::swap(&mut prev, &mut curr);
        }
        return (prev[n] <= max_dist).then_some(prev[n]);
    }

    let ac: Vec<char> = a.chars().collect();
    let bc: Vec<char> = b.chars().collect();
    let m = ac.len();
    let n = bc.len();
    if m.abs_diff(n) > max_dist {
        return None;
    }
    let mut prev: Vec<usize> = (0..=n).collect();
    let mut curr: Vec<usize> = vec![0; n + 1];
    for i in 1..=m {
        curr[0] = i;
        let mut row_min = i;
        for j in 1..=n {
            let cost = usize::from(ac[i - 1] != bc[j - 1]);
            let v = (prev[j] + 1).min(curr[j - 1] + 1).min(prev[j - 1] + cost);
            curr[j] = v;
            if v < row_min {
                row_min = v;
            }
        }
        if row_min > max_dist {
            return None;
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    (prev[n] <= max_dist).then_some(prev[n])
}

fn subsequence_density(needle: &str, haystack: &str) -> Option<f64> {
    let nc: Vec<char> = needle.chars().collect();
    if nc.len() < 3 {
        return None;
    }
    let hc: Vec<char> = haystack.chars().collect();
    if hc.len() < nc.len() {
        return None;
    }
    let mut ni = 0usize;
    let mut first_pos: Option<usize> = None;
    for (hi, &ch) in hc.iter().enumerate() {
        if ch == nc[ni] {
            if first_pos.is_none() {
                first_pos = Some(hi);
            }
            ni += 1;
            if ni == nc.len() {
                let start = first_pos.unwrap_or(0);
                let span = (hi - start + 1).max(1) as f64;
                let ratio = (nc.len() as f64 / span).clamp(0.0, 1.0);
                return (ratio >= 0.35).then_some(ratio);
            }
        }
    }
    None
}

fn add_weighted_tokens(
    doc_tokens: &mut HashMap<String, (u8, f32)>,
    text: &str,
    field_bit: u8,
    field_weight: f32,
) -> f32 {
    let mut len = 0.0f32;
    for tok in text.split_whitespace() {
        if !tok.is_empty() {
            len += 1.0;
            doc_tokens
                .entry(tok.to_string())
                .and_modify(|e| {
                    e.0 |= field_bit;
                    e.1 += field_weight;
                })
                .or_insert((field_bit, field_weight));
        }
    }
    len
}

fn build_index(inputs: Vec<IndexDocInput>) -> SearchIndex {
    let mut docs = Vec::with_capacity(inputs.len());
    let mut token_postings: HashMap<String, Vec<Posting>> = HashMap::new();
    let mut exact_postings: HashMap<String, Vec<Posting>> = HashMap::new();
    let mut total_doc_len = 0.0f64;

    for (idx, item) in inputs.into_iter().enumerate() {
        let doc_idx = idx as u32;
        let title_raw = item.title.trim().to_string();
        let title_raw_lower = normalize_nfc_lower(&title_raw);
        let title_fold = fold_vn_canonical(&title_raw);
        let title_compact = compact(&title_fold);
        let subject_fold = fold_vn_canonical(&item.subject);
        let topic_fold = fold_vn_canonical(&item.topic_tag);

        let mut kw_list = extract_str_list(&item.normalized_keywords);
        kw_list.extend(extract_str_list(&item.keywords));
        kw_list.extend(extract_str_list(&item.tags));
        let kw_joined = kw_list.join(" ");

        let body_raw = [item.content.trim(), item.description.trim(), item.exam_title.trim()]
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" — ");
        let body_raw_lower = normalize_nfc_lower(&body_raw);
        let body_fold = fold_vn_canonical(&body_raw);

        let grade_fold = extract_grade_str(&item.grade);
        let grade_digits = extract_digits(&grade_fold);
        let engine_fold = fold_vn_canonical(&item.engine_type);
        let category_fold = fold_vn_canonical(&item.category);
        let difficulty_fold = fold_vn_canonical(&item.difficulty);
        let part_fold = fold_vn_canonical(&item.part);
        let qtype_fold = fold_vn_canonical(&item.question_type);
        let status_fold = fold_vn_canonical(&item.status);

        // Weighted BM25F-style per-document folded token frequencies
        let mut doc_tokens: HashMap<String, (u8, f32)> = HashMap::new();
        let mut dl = 0.0f32;
        dl += add_weighted_tokens(&mut doc_tokens, &title_fold, FIELD_TITLE, 3.0);
        dl += add_weighted_tokens(&mut doc_tokens, &kw_joined, FIELD_KEYWORDS, 2.2);
        dl += add_weighted_tokens(&mut doc_tokens, &subject_fold, FIELD_SUBJECT, 1.6);
        dl += add_weighted_tokens(&mut doc_tokens, &topic_fold, FIELD_SUBJECT, 1.6);
        dl += add_weighted_tokens(&mut doc_tokens, &body_fold, FIELD_BODY, 1.0);
        let doc_len = dl.max(1.0);
        total_doc_len += doc_len as f64;

        for (tok, (mask, wtf)) in doc_tokens {
            token_postings.entry(tok).or_default().push(Posting {
                doc_idx,
                field_mask: mask,
                weighted_tf: wtf,
            });
        }

        // Exact NFC lowercase tokens for diacritic-sensitive mode & exact-accent boost
        let mut exact_tokens: HashMap<String, (u8, f32)> = HashMap::new();
        add_weighted_tokens(&mut exact_tokens, &title_raw_lower, FIELD_TITLE, 3.0);
        add_weighted_tokens(
            &mut exact_tokens,
            &normalize_nfc_lower(&item.subject),
            FIELD_SUBJECT,
            1.6,
        );
        add_weighted_tokens(
            &mut exact_tokens,
            &normalize_nfc_lower(&item.topic_tag),
            FIELD_SUBJECT,
            1.6,
        );
        add_weighted_tokens(&mut exact_tokens, &body_raw_lower, FIELD_BODY, 1.0);
        for (tok, (mask, wtf)) in exact_tokens {
            exact_postings.entry(tok).or_default().push(Posting {
                doc_idx,
                field_mask: mask,
                weighted_tf: wtf,
            });
        }

        docs.push(IndexedDoc {
            id: item.id,
            title_raw,
            title_raw_lower,
            body_raw,
            body_raw_lower,
            title_fold,
            title_compact,
            kw_list,
            kw_joined,
            subject_fold,
            topic_fold,
            body_fold,
            grade_fold,
            grade_digits,
            engine_fold,
            category_fold,
            difficulty_fold,
            part_fold,
            qtype_fold,
            status_fold,
            mastered: item.mastered,
            doc_len,
        });
    }

    let avg_doc_len = if docs.is_empty() {
        1.0
    } else {
        (total_doc_len / docs.len() as f64).max(1.0)
    };

    let mut vocab: Vec<String> = token_postings.keys().cloned().collect();
    vocab.sort_unstable();

    let mut prefix2_vocab: HashMap<String, Vec<u32>> = HashMap::new();
    let mut prefix3_vocab: HashMap<String, Vec<u32>> = HashMap::new();
    for (v_idx, tok) in vocab.iter().enumerate() {
        let mut chars = tok.chars();
        if let (Some(c1), Some(c2)) = (chars.next(), chars.next()) {
            let mut p2 = String::with_capacity(4);
            p2.push(c1);
            p2.push(c2);
            prefix2_vocab.entry(p2.clone()).or_default().push(v_idx as u32);
            if let Some(c3) = chars.next() {
                p2.push(c3);
                prefix3_vocab.entry(p2).or_default().push(v_idx as u32);
            }
        }
    }

    SearchIndex {
        docs,
        avg_doc_len,
        token_postings,
        exact_postings,
        prefix2_vocab,
        prefix3_vocab,
        vocab,
    }
}

fn is_all_filter(f: &str) -> bool {
    f.is_empty() || f == "all" || f == "tat ca"
}

fn matches_text_facet(doc_val: &str, filter_fold: &str) -> bool {
    if is_all_filter(filter_fold) {
        return true;
    }
    !doc_val.is_empty() && (doc_val == filter_fold || doc_val.contains(filter_fold))
}

struct NormalizedFilters {
    subject: String,
    grade: String,
    grade_digits: String,
    engine_type: String,
    category: String,
    difficulty: String,
    tag: String,
    part: String,
    question_type: String,
    status: String,
    mastered: Option<bool>,
    diacritic_sensitive: bool,
}

impl NormalizedFilters {
    fn from_raw(raw: &SearchIndexFilters) -> Self {
        let grade = fold_vn_canonical(&raw.grade);
        let grade_digits = extract_digits(&grade);
        Self {
            subject: fold_vn_canonical(&raw.subject),
            grade,
            grade_digits,
            engine_type: fold_vn_canonical(&raw.engine_type),
            category: fold_vn_canonical(&raw.category),
            difficulty: fold_vn_canonical(&raw.difficulty),
            tag: fold_vn_canonical(&raw.tag),
            part: fold_vn_canonical(&raw.part),
            question_type: fold_vn_canonical(&raw.question_type),
            status: fold_vn_canonical(&raw.status),
            mastered: raw.mastered,
            diacritic_sensitive: raw.diacritic_sensitive,
        }
    }

    fn matches(&self, doc: &IndexedDoc) -> bool {
        if !matches_text_facet(&doc.subject_fold, &self.subject) {
            return false;
        }
        if !is_all_filter(&self.grade) {
            if !self.grade_digits.is_empty() && !doc.grade_digits.is_empty() {
                if self.grade_digits != doc.grade_digits {
                    return false;
                }
            } else if !matches_text_facet(&doc.grade_fold, &self.grade) {
                return false;
            }
        }
        if !matches_text_facet(&doc.engine_fold, &self.engine_type) {
            return false;
        }
        if !matches_text_facet(&doc.category_fold, &self.category) {
            return false;
        }
        if !matches_text_facet(&doc.difficulty_fold, &self.difficulty) {
            return false;
        }
        if !matches_text_facet(&doc.part_fold, &self.part) {
            return false;
        }
        if !matches_text_facet(&doc.qtype_fold, &self.question_type) {
            return false;
        }
        if !matches_text_facet(&doc.status_fold, &self.status) {
            return false;
        }
        if let Some(m_req) = self.mastered {
            if doc.mastered != Some(m_req) {
                return false;
            }
        }
        if !is_all_filter(&self.tag) {
            let has_tag = doc.kw_list.iter().any(|k| k == &self.tag || k.contains(&self.tag))
                || doc.topic_fold.contains(&self.tag);
            if !has_tag {
                return false;
            }
        }
        true
    }
}

fn mask_to_fields(mask: u8, out: &mut Vec<String>) {
    let pairs = [
        (FIELD_TITLE, "title"),
        (FIELD_KEYWORDS, "keywords"),
        (FIELD_SUBJECT, "subject"),
        (FIELD_BODY, "description"),
    ];
    for (bit, name) in pairs {
        if (mask & bit) != 0 && !out.iter().any(|f| f == name) {
            out.push(name.to_string());
        }
    }
}

#[inline]
fn bm25_term_score(
    n_docs: f64,
    df: f64,
    weighted_tf: f64,
    doc_len: f64,
    avg_doc_len: f64,
    stopword_mult: f64,
    match_mult: f64,
) -> f64 {
    let idf = (((n_docs - df + 0.5) / (df + 0.5)) + 1.0).ln().max(0.15);
    let denom = weighted_tf + BM25_K1 * (1.0 - BM25_B + BM25_B * (doc_len / avg_doc_len));
    let tf_norm = (weighted_tf * (BM25_K1 + 1.0)) / denom.max(1e-6);
    idf * tf_norm * stopword_mult * match_mult * 10.0
}

/// Builds a concise display snippet (~140 chars) and computes character-offset highlight ranges.
fn build_snippet_and_offsets(
    doc: &IndexedDoc,
    q_tokens_fold: &[&str],
    q_tokens_exact: &[&str],
    diacritic_sensitive: bool,
) -> (String, Vec<[usize; 2]>) {
    let source = if !doc.title_raw.is_empty() {
        &doc.title_raw
    } else {
        &doc.body_raw
    };
    if source.is_empty() {
        return (String::new(), Vec::new());
    }
    let snippet: String = source.chars().take(160).collect();
    let chars: Vec<char> = snippet.chars().collect();
    let mut offsets: Vec<[usize; 2]> = Vec::new();

    // Scan word boundaries in snippet so offsets are exact UTF-16/char indices
    let mut i = 0usize;
    while i < chars.len() {
        if chars[i].is_whitespace()
            || matches!(
                chars[i],
                '_' | '-' | '/' | ',' | '.' | ':' | ';' | '(' | ')' | '[' | ']' | '{' | '}' | '?' | '!'
            )
        {
            i += 1;
            continue;
        }
        let start = i;
        while i < chars.len()
            && !chars[i].is_whitespace()
            && !matches!(
                chars[i],
                '_' | '-' | '/' | ',' | '.' | ':' | ';' | '(' | ')' | '[' | ']' | '{' | '}' | '?' | '!'
            )
        {
            i += 1;
        }
        let word: String = chars[start..i].iter().collect();
        let matched = if diacritic_sensitive {
            let wn = normalize_nfc_lower(&word);
            q_tokens_exact
                .iter()
                .any(|qt| !qt.is_empty() && (wn == *qt || wn.starts_with(qt)))
        } else {
            let wf = fold_vn_canonical(&word);
            q_tokens_fold
                .iter()
                .any(|qt| !qt.is_empty() && (wf == *qt || wf.starts_with(qt)))
        };
        if matched {
            offsets.push([start, i]);
        }
    }

    (snippet, offsets)
}

pub fn search_index_build_impl(
    namespace: &str,
    docs_json: &str,
) -> Result<SearchIndexBuildResult, String> {
    let ns = namespace.trim();
    if ns.is_empty() {
        return Err("namespace không được để trống.".to_string());
    }
    let t0 = now_us();
    let inputs: Vec<IndexDocInput> =
        serde_json::from_str(docs_json).map_err(|e| format!("docs_json không hợp lệ: {}", e))?;
    let index = build_index(inputs);
    let count = index.docs.len();
    let vocab_size = index.vocab.len();

    SEARCH_INDEXES.with(|store| {
        store.borrow_mut().insert(ns.to_string(), index);
    });

    let build_us = (now_us() - t0).max(0.0).round() as u64;
    Ok(SearchIndexBuildResult {
        namespace: ns.to_string(),
        count,
        vocab_size,
        build_us,
    })
}

pub fn search_index_clear_impl(namespace: &str) -> SearchIndexClearResult {
    let ns = namespace.trim();
    let removed = SEARCH_INDEXES.with(|store| store.borrow_mut().remove(ns).is_some());
    SearchIndexClearResult {
        namespace: ns.to_string(),
        removed,
    }
}

pub fn search_index_query_impl(
    namespace: &str,
    query: &str,
    filters_json: &str,
    limit: usize,
) -> Result<SearchIndexQueryResult, String> {
    let ns = namespace.trim();
    let t0 = now_us();

    let raw_filters: SearchIndexFilters = if filters_json.trim().is_empty() {
        SearchIndexFilters::default()
    } else {
        serde_json::from_str(filters_json)
            .map_err(|e| format!("filters_json không hợp lệ: {}", e))?
    };
    let filters = NormalizedFilters::from_raw(&raw_filters);

    let q_exact = normalize_nfc_lower(query);
    let q_exact_tokens: Vec<&str> = q_exact.split_whitespace().collect();
    let q_fold = fold_vn_canonical(query);
    let q_compact = compact(&q_fold);
    let q_tokens: Vec<&str> = q_fold.split_whitespace().collect();

    SEARCH_INDEXES.with(|store| {
        let map = store.borrow();
        let Some(index) = map.get(ns) else {
            return Err(format!(
                "Chưa khởi tạo chỉ mục tìm kiếm cho namespace '{}'.",
                ns
            ));
        };

        let indexed_count = index.docs.len();
        let n_docs = indexed_count.max(1) as f64;
        let mut hits: Vec<(SearchIndexHit, &str)> = Vec::new();

        // Empty query -> pure facet filtering
        if q_fold.is_empty() {
            for doc in &index.docs {
                if filters.matches(doc) {
                    let snippet: String = if !doc.title_raw.is_empty() {
                        doc.title_raw.chars().take(160).collect()
                    } else {
                        doc.body_raw.chars().take(160).collect()
                    };
                    hits.push((
                        SearchIndexHit {
                            id: doc.id.clone(),
                            score: 1.0,
                            matched_fields: Vec::new(),
                            snippet,
                            match_offsets: Vec::new(),
                        },
                        doc.title_fold.as_str(),
                    ));
                }
            }
            let total = hits.len();
            if limit > 0 && hits.len() > limit {
                hits.truncate(limit);
            }
            let elapsed_us = (now_us() - t0).max(0.0).round() as u64;
            return Ok(SearchIndexQueryResult {
                namespace: ns.to_string(),
                results: hits.into_iter().map(|(h, _)| h).collect(),
                total,
                indexed_count,
                elapsed_us,
            });
        }

        // Dense flat accumulators indexed by doc_idx (zero HashMap/SipHash overhead; L2-cache friendly!)
        let mut cand_score: Vec<f64> = vec![0.0; indexed_count];
        let mut cand_mask: Vec<u8> = vec![0; indexed_count];
        let mut cand_count: Vec<u16> = vec![0; indexed_count];
        let mut touched_docs: Vec<u32> = Vec::with_capacity(256);

        let mut tok_stamp: Vec<u32> = vec![0; indexed_count];
        let mut tok_score: Vec<f64> = vec![0.0; indexed_count];
        let mut tok_mask: Vec<u8> = vec![0; indexed_count];
        let mut tok_touched: Vec<u32> = Vec::with_capacity(256);
        let mut cur_stamp: u32 = 0;

        if filters.diacritic_sensitive {
            // Strict diacritic-sensitive BM25 using exact NFC postings
            for &etok in &q_exact_tokens {
                cur_stamp = cur_stamp.wrapping_add(1);
                tok_touched.clear();
                let ftok = fold_vn_canonical(etok);
                let stop_mult = if is_vn_stopword(&ftok) { 0.25 } else { 1.0 };

                if let Some(postings) = index.exact_postings.get(etok) {
                    let df = postings.len() as f64;
                    for p in postings {
                        let di = p.doc_idx as usize;
                        let dl = index.docs[di].doc_len as f64;
                        let sc = bm25_term_score(
                            n_docs,
                            df,
                            p.weighted_tf as f64,
                            dl,
                            index.avg_doc_len,
                            stop_mult,
                            1.0,
                        );
                        if tok_stamp[di] != cur_stamp {
                            tok_stamp[di] = cur_stamp;
                            tok_score[di] = sc;
                            tok_mask[di] = p.field_mask;
                            tok_touched.push(p.doc_idx);
                        } else {
                            if sc > tok_score[di] {
                                tok_score[di] = sc;
                            }
                            tok_mask[di] |= p.field_mask;
                        }
                    }
                }
                // Prefix match in exact postings when query token length >= 2 and exact hits are small
                if etok.chars().count() >= 2 && tok_touched.len() < 32 {
                    for (vtok, postings) in &index.exact_postings {
                        if vtok != etok && vtok.starts_with(etok) {
                            let df = postings.len() as f64;
                            for p in postings {
                                let di = p.doc_idx as usize;
                                let dl = index.docs[di].doc_len as f64;
                                let sc = bm25_term_score(
                                    n_docs,
                                    df,
                                    p.weighted_tf as f64,
                                    dl,
                                    index.avg_doc_len,
                                    stop_mult,
                                    0.82,
                                );
                                if tok_stamp[di] != cur_stamp {
                                    tok_stamp[di] = cur_stamp;
                                    tok_score[di] = sc;
                                    tok_mask[di] = p.field_mask;
                                    tok_touched.push(p.doc_idx);
                                } else {
                                    if sc > tok_score[di] {
                                        tok_score[di] = sc;
                                    }
                                    tok_mask[di] |= p.field_mask;
                                }
                            }
                        }
                    }
                }

                for &doc_idx in &tok_touched {
                    let di = doc_idx as usize;
                    if cand_count[di] == 0 {
                        touched_docs.push(doc_idx);
                    }
                    cand_score[di] += tok_score[di];
                    cand_mask[di] |= tok_mask[di];
                    cand_count[di] = cand_count[di].saturating_add(1);
                }
            }
        } else {
            // Diacritic-insensitive BM25 + prefix + typo tolerance + exact-accent boost
            for (t_idx, &tok) in q_tokens.iter().enumerate() {
                cur_stamp = cur_stamp.wrapping_add(1);
                tok_touched.clear();
                let is_stop = is_vn_stopword(tok);
                let stop_mult = if is_stop { 0.25 } else { 1.0 };
                let exact_tok = q_exact_tokens.get(t_idx).copied().unwrap_or("");

                // 1. Exact folded token BM25 hit
                if let Some(postings) = index.token_postings.get(tok) {
                    let df = postings.len() as f64;
                    for p in postings {
                        let di = p.doc_idx as usize;
                        let dl = index.docs[di].doc_len as f64;
                        let sc = bm25_term_score(
                            n_docs,
                            df,
                            p.weighted_tf as f64,
                            dl,
                            index.avg_doc_len,
                            stop_mult,
                            1.0,
                        );
                        if tok_stamp[di] != cur_stamp {
                            tok_stamp[di] = cur_stamp;
                            tok_score[di] = sc;
                            tok_mask[di] = p.field_mask;
                            tok_touched.push(p.doc_idx);
                        } else {
                            if sc > tok_score[di] {
                                tok_score[di] = sc;
                            }
                            tok_mask[di] |= p.field_mask;
                        }
                    }
                }

                // Exact-accent boost (+18% when user typed Vietnamese diacritics and doc matches exact diacritics)
                if !exact_tok.is_empty() && exact_tok != tok {
                    if let Some(epostings) = index.exact_postings.get(exact_tok) {
                        for p in epostings {
                            let di = p.doc_idx as usize;
                            if tok_stamp[di] == cur_stamp {
                                tok_score[di] *= 1.18;
                            }
                        }
                    }
                }

                // 2. Prefix match via prefix2 / prefix3 lookup table (skip expansive prefix scan on high-DF stopwords)
                let tok_chars: Vec<char> = tok.chars().collect();
                let tok_len = tok_chars.len();
                let should_prefix = tok_len >= 2 && (!is_stop || tok_touched.len() < 64) && tok_touched.len() < 512;
                if should_prefix {
                    let prefix_bucket = if tok_len >= 3 {
                        let p3: String = tok_chars[..3].iter().collect();
                        index.prefix3_vocab.get(&p3)
                    } else {
                        let p2: String = tok_chars[..2].iter().collect();
                        index.prefix2_vocab.get(&p2)
                    };
                    if let Some(v_indices) = prefix_bucket {
                        for &vi in v_indices {
                            let v_tok = &index.vocab[vi as usize];
                            if v_tok != tok && v_tok.starts_with(tok) {
                                if let Some(postings) = index.token_postings.get(v_tok) {
                                    let df = postings.len() as f64;
                                    for p in postings {
                                        let di = p.doc_idx as usize;
                                        let dl = index.docs[di].doc_len as f64;
                                        let sc = bm25_term_score(
                                            n_docs,
                                            df,
                                            p.weighted_tf as f64,
                                            dl,
                                            index.avg_doc_len,
                                            stop_mult,
                                            0.80,
                                        );
                                        if tok_stamp[di] != cur_stamp {
                                            tok_stamp[di] = cur_stamp;
                                            tok_score[di] = sc;
                                            tok_mask[di] = p.field_mask;
                                            tok_touched.push(p.doc_idx);
                                        } else {
                                            if sc > tok_score[di] {
                                                tok_score[di] = sc;
                                            }
                                            tok_mask[di] |= p.field_mask;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // 3. Typo-tolerant bounded Levenshtein ONLY when exact+prefix hits are very small (< 8)
                //    and skip numeric-only vocab entries when querying alphabetic words!
                let tok_is_alpha = tok.bytes().all(|b| b.is_ascii_alphabetic());
                if tok_len >= 3 && tok_touched.len() < 8 {
                    let max_dist = if tok_len >= 6 { 2 } else { 1 };
                    let tok_bytes_len = tok.len();
                    for v_tok in &index.vocab {
                        if v_tok == tok || v_tok.starts_with(tok) {
                            continue;
                        }
                        if tok_is_alpha && v_tok.bytes().next().is_some_and(|b| b.is_ascii_digit()) {
                            continue;
                        }
                        if v_tok.len().abs_diff(tok_bytes_len) > max_dist {
                            continue;
                        }
                        if levenshtein_bounded(tok, v_tok, max_dist).is_some() {
                            if let Some(postings) = index.token_postings.get(v_tok) {
                                let df = postings.len() as f64;
                                for p in postings {
                                    let di = p.doc_idx as usize;
                                    let dl = index.docs[di].doc_len as f64;
                                    let sc = bm25_term_score(
                                        n_docs,
                                        df,
                                        p.weighted_tf as f64,
                                        dl,
                                        index.avg_doc_len,
                                        stop_mult,
                                        0.55,
                                    );
                                    if tok_stamp[di] != cur_stamp {
                                        tok_stamp[di] = cur_stamp;
                                        tok_score[di] = sc;
                                        tok_mask[di] = p.field_mask;
                                        tok_touched.push(p.doc_idx);
                                    } else {
                                        if sc > tok_score[di] {
                                            tok_score[di] = sc;
                                        }
                                        tok_mask[di] |= p.field_mask;
                                    }
                                }
                            }
                        }
                    }
                }

                for &doc_idx in &tok_touched {
                    let di = doc_idx as usize;
                    if cand_count[di] == 0 {
                        touched_docs.push(doc_idx);
                    }
                    cand_score[di] += tok_score[di];
                    cand_mask[di] |= tok_mask[di];
                    cand_count[di] = cand_count[di].saturating_add(1);
                }
            }
        }

        // Fallback compact subsequence scan on title when squashed queries (e.g. "dinhluatom") yield 0 token hits
        if !filters.diacritic_sensitive && touched_docs.is_empty() && q_compact.chars().count() >= 3 {
            for (idx, doc) in index.docs.iter().enumerate() {
                if !filters.matches(doc) {
                    continue;
                }
                if doc.title_compact.contains(&q_compact) {
                    cand_score[idx] = 60.0;
                    cand_mask[idx] = FIELD_TITLE;
                    cand_count[idx] = q_tokens.len() as u16;
                    touched_docs.push(idx as u32);
                } else if let Some(ratio) = subsequence_density(&q_compact, &doc.title_compact) {
                    cand_score[idx] = 18.0 + ratio * 22.0;
                    cand_mask[idx] = FIELD_TITLE;
                    cand_count[idx] = q_tokens.len() as u16;
                    touched_docs.push(idx as u32);
                }
            }
        }

        let effective_q_len = if filters.diacritic_sensitive {
            q_exact_tokens.len()
        } else {
            q_tokens.len()
        };
        let min_required = if effective_q_len >= 2 {
            effective_q_len.div_ceil(2)
        } else {
            1
        };

        let mut scored_hits: Vec<(u32, f64, u8, &str)> = Vec::with_capacity(touched_docs.len().min(512));
        for &doc_idx in &touched_docs {
            let di = doc_idx as usize;
            let matched_tok_count = cand_count[di] as usize;
            let doc = &index.docs[di];
            if !filters.matches(doc) {
                continue;
            }

            let mut score = cand_score[di];
            let mut field_mask = cand_mask[di];

            // Fast early reject when document matched fewer tokens than threshold AND cannot contain full phrase
            if matched_tok_count < min_required && effective_q_len >= 3 {
                continue;
            }

            // Phrase bonuses
            let mut has_phrase = false;
            if filters.diacritic_sensitive {
                if doc.title_raw_lower == q_exact {
                    score += 120.0;
                    field_mask |= FIELD_TITLE;
                    has_phrase = true;
                } else if doc.title_raw_lower.contains(&q_exact) {
                    score += 75.0;
                    field_mask |= FIELD_TITLE;
                    has_phrase = true;
                } else if doc.body_raw_lower.contains(&q_exact) {
                    score += 30.0;
                    field_mask |= FIELD_BODY;
                    has_phrase = true;
                }
            } else {
                if doc.title_fold == q_fold {
                    score += 120.0;
                    field_mask |= FIELD_TITLE;
                    has_phrase = true;
                } else if doc.title_fold.starts_with(&q_fold) {
                    score += 95.0;
                    field_mask |= FIELD_TITLE;
                    has_phrase = true;
                } else if doc.title_fold.contains(&q_fold) {
                    score += 75.0;
                    field_mask |= FIELD_TITLE;
                    has_phrase = true;
                }

                if doc.kw_list.iter().any(|k| k == &q_fold) {
                    score += 65.0;
                    field_mask |= FIELD_KEYWORDS;
                    has_phrase = true;
                } else if doc.kw_joined.contains(&q_fold) {
                    score += 42.0;
                    field_mask |= FIELD_KEYWORDS;
                    has_phrase = true;
                }

                if !doc.subject_fold.is_empty() && doc.subject_fold.contains(&q_fold) {
                    score += 32.0;
                    field_mask |= FIELD_SUBJECT;
                    has_phrase = true;
                }

                if !doc.body_fold.is_empty() && doc.body_fold.contains(&q_fold) {
                    score += 24.0;
                    field_mask |= FIELD_BODY;
                    has_phrase = true;
                }

                // Exact-accent full-phrase bonus
                if q_exact != q_fold && doc.title_raw_lower.contains(&q_exact) {
                    score += 25.0;
                }
            }

            if matched_tok_count == effective_q_len && effective_q_len > 1 {
                score += 22.0;
            }

            if !has_phrase && matched_tok_count < min_required {
                continue;
            }

            scored_hits.push((doc_idx, (score * 100.0).round() / 100.0, field_mask, doc.title_fold.as_str()));
        }

        let total = scored_hits.len();
        let top_k = if limit > 0 { limit.min(total) } else { total };
        if top_k < total && top_k > 0 {
            scored_hits.select_nth_unstable_by(top_k, |a, b| {
                b.1.total_cmp(&a.1)
                    .then_with(|| a.3.cmp(b.3))
                    .then_with(|| index.docs[a.0 as usize].id.cmp(&index.docs[b.0 as usize].id))
            });
            scored_hits.truncate(top_k);
        }
        scored_hits.sort_by(|a, b| {
            b.1.total_cmp(&a.1)
                .then_with(|| a.3.cmp(b.3))
                .then_with(|| index.docs[a.0 as usize].id.cmp(&index.docs[b.0 as usize].id))
        });

        // Compute matched_fields, snippets & match offsets ONLY for the top `limit` hits (direct O(1) index lookup!)
        let results: Vec<SearchIndexHit> = scored_hits
            .into_iter()
            .map(|(doc_idx, score, field_mask, _)| {
                let doc = &index.docs[doc_idx as usize];
                let mut matched_fields = Vec::new();
                mask_to_fields(field_mask, &mut matched_fields);
                let (snippet, match_offsets) = build_snippet_and_offsets(
                    doc,
                    &q_tokens,
                    &q_exact_tokens,
                    filters.diacritic_sensitive,
                );
                SearchIndexHit {
                    id: doc.id.clone(),
                    score,
                    matched_fields,
                    snippet,
                    match_offsets,
                }
            })
            .collect();

        let elapsed_us = (now_us() - t0).max(0.0).round() as u64;
        Ok(SearchIndexQueryResult {
            namespace: ns.to_string(),
            results,
            total,
            indexed_count,
            elapsed_us,
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vietnamese_diacritic_typo_and_facets_work() {
        let docs = r#"[
            {"id":"lab_1","title":"Định luật Ôm cho toàn mạch","subject":"Vật lý","grade":11,"engine_type":"physics_circuits_2d","keywords":["dòng điện","điện trở"],"difficulty":"medium"},
            {"id":"lab_2","title":"Dao động điều hòa con lắc đơn","subject":"Vật lí","grade":12,"engine_type":"physics_mechanics_2d","keywords":["chu kỳ","tần số"],"difficulty":"hard"},
            {"id":"lab_3","title":"Khảo sát hàm số bậc ba","subject":"Toán học","grade":12,"engine_type":"math_function_2d","keywords":["cực trị","đạo hàm"],"difficulty":"easy"},
            {"id":"lab_4","title":"Chuẩn độ axit - bazơ","subject":"Hóa học","grade":11,"engine_type":"chem_reaction_kinetics","keywords":["pH","chất chỉ thị"],"difficulty":"medium"}
        ]"#;

        let built = search_index_build_impl("test_labs", docs).unwrap();
        assert_eq!(built.count, 4);
        assert!(built.vocab_size > 10);

        let q1 = search_index_query_impl(
            "test_labs",
            "dinh luat om",
            r#"{"subject":"Vật lí","grade":"11"}"#,
            10,
        )
        .unwrap();
        assert_eq!(q1.total, 1);
        assert_eq!(q1.results[0].id, "lab_1");
        assert!(!q1.results[0].snippet.is_empty());
        assert!(!q1.results[0].match_offsets.is_empty());

        let q2 = search_index_query_impl("test_labs", "chuan do axti", "{}", 10).unwrap();
        assert!(!q2.results.is_empty());
        assert_eq!(q2.results[0].id, "lab_4");

        let q3 = search_index_query_impl("test_labs", "dinhluatom", "{}", 10).unwrap();
        assert_eq!(q3.results[0].id, "lab_1");

        let q4 = search_index_query_impl(
            "test_labs",
            "",
            r#"{"engine_type":"math_function_2d"}"#,
            10,
        )
        .unwrap();
        assert_eq!(q4.total, 1);
        assert_eq!(q4.results[0].id, "lab_3");

        let cleared = search_index_clear_impl("test_labs");
        assert!(cleared.removed);
    }

    #[test]
    fn bm25_diacritic_sensitive_and_exact_accent_boost() {
        let docs = r#"[
            {"id":"d_hoa_hoc","title":"Phản ứng hóa học vô cơ","subject":"Hóa học","grade":11},
            {"id":"d_dieu_hoa","title":"Dao động điều hòa cơ học","subject":"Vật lí","grade":12}
        ]"#;
        search_index_build_impl("accent_ns", docs).unwrap();

        // Insensitive mode with diacritic query boosts exact accent ("hóa" ranks above "hòa")
        let ins = search_index_query_impl("accent_ns", "hóa", "{}", 10).unwrap();
        assert_eq!(ins.total, 2);
        assert_eq!(ins.results[0].id, "d_hoa_hoc");

        // Strict diacritic-sensitive mode returns ONLY "hóa"
        let sens = search_index_query_impl(
            "accent_ns",
            "hóa",
            r#"{"diacritic_sensitive":true}"#,
            10,
        )
        .unwrap();
        assert_eq!(sens.total, 1);
        assert_eq!(sens.results[0].id, "d_hoa_hoc");
        assert!(!sens.results[0].match_offsets.is_empty());

        search_index_clear_impl("accent_ns");
    }

    #[test]
    fn bm25_search_over_1000_docs_is_under_10ms() {
        let subjects = [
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
        let mut docs = Vec::with_capacity(1000);
        for i in 0..1000 {
            let subj = if i == 617 {
                "Vật lí"
            } else {
                subjects[i % subjects.len()]
            };
            let grade = 10 + (i % 3);
            let title = if i == 617 {
                "Giao thoa ánh sáng thí nghiệm Young".to_string()
            } else {
                format!("Mô phỏng tương tác chủ đề số {} môn {}", i, subj)
            };
            docs.push(serde_json::json!({
                "id": format!("item_{}", i),
                "title": title,
                "subject": subj,
                "grade": grade,
                "engine_type": format!("engine_{}", i % 16),
                "keywords": ["mô phỏng", "thực hành", subj],
                "description": format!("Bài thí nghiệm tham số số {} có biểu đồ trực quan.", i)
            }));
        }
        let json = serde_json::to_string(&docs).unwrap();
        let built = search_index_build_impl("bench_1000", &json).unwrap();
        assert_eq!(built.count, 1000);

        let res = search_index_query_impl(
            "bench_1000",
            "giao thoa anh sang young",
            r#"{"subject":"Vật lý"}"#,
            20,
        )
        .unwrap();
        assert_eq!(res.results[0].id, "item_617");
        println!("[BENCH] 1000-doc BM25 query: {} us ({:.2} ms)", res.elapsed_us, res.elapsed_us as f64 / 1000.0);
        #[cfg(not(debug_assertions))]
        assert!(
            res.elapsed_us < 10_000,
            "Expected BM25 over 1000 docs < 10ms in release, got {} us",
            res.elapsed_us
        );

        search_index_clear_impl("bench_1000");
    }

    #[test]
    fn wrong_question_notebook_search_and_mastered_filter() {
        let entries = r#"[
            {"id":"m1","question_content":"Cho hàm số bậc ba đồng biến trên R","subject":"Toán học","topic_tag":"Đạo hàm","section":"PART_II","question_type":"TRUE_FALSE_GROUP","mastered":false,"exam_title":"Đề thi thử THPT Quốc gia 2026"},
            {"id":"m2","question_content":"Tính cường độ dòng điện qua mạch kín","subject":"Vật lí","topic_tag":"Điện học","section":"PART_I","question_type":"MCQ_SINGLE","mastered":true,"exam_title":"Kiểm tra 15 phút"}
        ]"#;
        search_index_build_impl("wrong_q", entries).unwrap();
        let unmastered = search_index_query_impl(
            "wrong_q",
            "ham so dong bien",
            r#"{"mastered":false,"part":"PART_II"}"#,
            10,
        )
        .unwrap();
        assert_eq!(unmastered.total, 1);
        assert_eq!(unmastered.results[0].id, "m1");
        search_index_clear_impl("wrong_q");
    }

    #[test]
    fn bm25_vietnamese_fuzzy_search_over_5000_exams_and_questions_is_under_10ms() {
        let subjects = [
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
        let mut docs = Vec::with_capacity(5_200);
        for i in 0..5_200 {
            let subj = if i == 4_321 {
                "Sinh học"
            } else {
                subjects[i % subjects.len()]
            };
            let title = if i == 4_321 {
                "Đề ôn thi cuối kì 1 Sinh THPT Tôn Đức Thắng — Di truyền học phân tử".to_string()
            } else {
                format!("Đề thi kiểm tra định kỳ số {} môn {} lớp {}", i, subj, 10 + (i % 3))
            };
            docs.push(serde_json::json!({
                "id": format!("exam_{i}"),
                "title": title,
                "subject": subj,
                "grade": 10 + (i % 3),
                "category": "exam",
                "keywords": ["đề thi", "trắc nghiệm", subj],
                "description": format!("Bộ câu hỏi ôn luyện chuẩn chương trình phổ thông số {i}")
            }));
        }
        let json = serde_json::to_string(&docs).unwrap();
        let built = search_index_build_impl("bench_5200", &json).unwrap();
        assert_eq!(built.count, 5_200);

        // Diacritic-folded Vietnamese fuzzy query (with slight typo "truyeen" or no accents)
        let res = search_index_query_impl(
            "bench_5200",
            "de on thi sinh ton duc thang di truyen",
            "{}",
            20,
        )
        .unwrap();
        assert!(!res.results.is_empty());
        assert_eq!(res.results[0].id, "exam_4321");
        println!(
            "[BENCH] 5200-doc Vietnamese fuzzy query: {} us ({:.2} ms)",
            res.elapsed_us,
            res.elapsed_us as f64 / 1000.0
        );
        #[cfg(not(debug_assertions))]
        assert!(
            res.elapsed_us < 10_000,
            "Expected 5200-doc Vietnamese fuzzy search < 10ms in release, got {} us",
            res.elapsed_us
        );

        search_index_clear_impl("bench_5200");
    }
}
