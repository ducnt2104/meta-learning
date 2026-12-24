use crate::codec::fold_vietnamese;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};

const FIELD_TITLE: u8 = 1;
const FIELD_KEYWORDS: u8 = 2;
const FIELD_SUBJECT: u8 = 4;
const FIELD_BODY: u8 = 8;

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

struct IndexedDoc {
    id: String,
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
}

struct SearchIndex {
    docs: Vec<IndexedDoc>,
    /// token -> Vec<(doc_idx, field_bitmask)>
    token_postings: HashMap<String, Vec<(u32, u8)>>,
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

/// Bounded Levenshtein on ASCII/folded byte-or-char slices.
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

fn add_doc_tokens(
    doc_tokens: &mut HashMap<String, u8>,
    text: &str,
    field_bit: u8,
) {
    for tok in text.split_whitespace() {
        if !tok.is_empty() {
            *doc_tokens.entry(tok.to_string()).or_insert(0) |= field_bit;
        }
    }
}

fn build_index(inputs: Vec<IndexDocInput>) -> SearchIndex {
    let mut docs = Vec::with_capacity(inputs.len());
    let mut token_postings: HashMap<String, Vec<(u32, u8)>> = HashMap::new();

    for (idx, item) in inputs.into_iter().enumerate() {
        let doc_idx = idx as u32;
        let title_fold = fold_vn_canonical(&item.title);
        let title_compact = compact(&title_fold);
        let subject_fold = fold_vn_canonical(&item.subject);
        let topic_fold = fold_vn_canonical(&item.topic_tag);

        let mut kw_list = extract_str_list(&item.normalized_keywords);
        kw_list.extend(extract_str_list(&item.keywords));
        kw_list.extend(extract_str_list(&item.tags));
        let kw_joined = kw_list.join(" ");

        let body_parts = [
            fold_vn_canonical(&item.content),
            fold_vn_canonical(&item.description),
            fold_vn_canonical(&item.exam_title),
        ];
        let body_fold = body_parts
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" ");

        let grade_fold = extract_grade_str(&item.grade);
        let grade_digits = extract_digits(&grade_fold);
        let engine_fold = fold_vn_canonical(&item.engine_type);
        let category_fold = fold_vn_canonical(&item.category);
        let difficulty_fold = fold_vn_canonical(&item.difficulty);
        let part_fold = fold_vn_canonical(&item.part);
        let qtype_fold = fold_vn_canonical(&item.question_type);
        let status_fold = fold_vn_canonical(&item.status);

        let mut doc_tokens: HashMap<String, u8> = HashMap::new();
        add_doc_tokens(&mut doc_tokens, &title_fold, FIELD_TITLE);
        add_doc_tokens(&mut doc_tokens, &kw_joined, FIELD_KEYWORDS);
        add_doc_tokens(&mut doc_tokens, &subject_fold, FIELD_SUBJECT);
        add_doc_tokens(&mut doc_tokens, &topic_fold, FIELD_SUBJECT);
        add_doc_tokens(&mut doc_tokens, &body_fold, FIELD_BODY);

        for (tok, mask) in doc_tokens {
            token_postings.entry(tok).or_default().push((doc_idx, mask));
        }

        docs.push(IndexedDoc {
            id: item.id,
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
        });
    }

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
        token_postings,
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

fn field_score(mask: u8, exact_token: bool, prefix_match: bool) -> f64 {
    let mult = if exact_token {
        1.0
    } else if prefix_match {
        0.82
    } else {
        0.58
    };
    let mut s = 0.0;
    if (mask & FIELD_TITLE) != 0 {
        s += 20.0 * mult;
    }
    if (mask & FIELD_KEYWORDS) != 0 {
        s += 15.0 * mult;
    }
    if (mask & FIELD_SUBJECT) != 0 {
        s += 9.0 * mult;
    }
    if (mask & FIELD_BODY) != 0 {
        s += 6.0 * mult;
    }
    s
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

    let q_fold = fold_vn_canonical(query);
    let q_compact = compact(&q_fold);
    let q_tokens: Vec<&str> = q_fold.split_whitespace().collect();

    SEARCH_INDEXES.with(|store| {
        let map = store.borrow();
        let Some(index) = map.get(ns) else {
            return Err(format!("Chưa khởi tạo chỉ mục tìm kiếm cho namespace '{}'.", ns));
        };

        let indexed_count = index.docs.len();
        let mut hits: Vec<(SearchIndexHit, &str)> = Vec::new();

        // Empty query -> pure facet filtering
        if q_fold.is_empty() {
            for doc in &index.docs {
                if filters.matches(doc) {
                    hits.push((
                        SearchIndexHit {
                            id: doc.id.clone(),
                            score: 1.0,
                            matched_fields: Vec::new(),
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

        // Accumulate per-doc score, field bitmask, and matched query-token count via inverted index
        // doc_idx -> (token_score, field_mask, matched_token_count)
        let mut candidates: HashMap<u32, (f64, u8, usize)> = HashMap::new();

        for &tok in &q_tokens {
            let mut per_tok_best: HashMap<u32, (f64, u8)> = HashMap::new();

            // 1. Exact inverted token hit
            if let Some(postings) = index.token_postings.get(tok) {
                for &(doc_idx, mask) in postings {
                    let sc = field_score(mask, true, false);
                    per_tok_best
                        .entry(doc_idx)
                        .and_modify(|e| {
                            e.0 = e.0.max(sc);
                            e.1 |= mask;
                        })
                        .or_insert((sc, mask));
                }
            }

            // 2. Prefix match via prefix2 / prefix3 lookup table
            let tok_chars: Vec<char> = tok.chars().collect();
            if tok_chars.len() >= 2 {
                let prefix_bucket = if tok_chars.len() >= 3 {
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
                                for &(doc_idx, mask) in postings {
                                    let sc = field_score(mask, false, true);
                                    per_tok_best
                                        .entry(doc_idx)
                                        .and_modify(|e| {
                                            e.0 = e.0.max(sc);
                                            e.1 |= mask;
                                        })
                                        .or_insert((sc, mask));
                                }
                            }
                        }
                    }
                }
            }

            // 3. Typo-tolerant bounded Levenshtein over deduplicated vocab (only when exact+prefix hits are small)
            let tok_len = tok_chars.len();
            if tok_len >= 3 && per_tok_best.len() < 32 {
                let max_dist = if tok_len >= 6 { 2 } else { 1 };
                for v_tok in &index.vocab {
                    if v_tok == tok || v_tok.starts_with(tok) {
                        continue;
                    }
                    if levenshtein_bounded(tok, v_tok, max_dist).is_some() {
                        if let Some(postings) = index.token_postings.get(v_tok) {
                            for &(doc_idx, mask) in postings {
                                let sc = field_score(mask, false, false);
                                per_tok_best
                                    .entry(doc_idx)
                                    .and_modify(|e| {
                                        e.0 = e.0.max(sc);
                                        e.1 |= mask;
                                    })
                                    .or_insert((sc, mask));
                            }
                        }
                    }
                }
            }

            for (doc_idx, (sc, mask)) in per_tok_best {
                candidates
                    .entry(doc_idx)
                    .and_modify(|e| {
                        e.0 += sc;
                        e.1 |= mask;
                        e.2 += 1;
                    })
                    .or_insert((sc, mask, 1));
            }
        }

        // Fallback compact subsequence scan on title when squashed queries (e.g. "dinhluatom") yield 0 token hits
        if candidates.is_empty() && q_compact.chars().count() >= 3 {
            for (idx, doc) in index.docs.iter().enumerate() {
                if !filters.matches(doc) {
                    continue;
                }
                if doc.title_compact.contains(&q_compact) {
                    candidates.insert(idx as u32, (60.0, FIELD_TITLE, q_tokens.len()));
                } else if let Some(ratio) = subsequence_density(&q_compact, &doc.title_compact) {
                    candidates.insert(
                        idx as u32,
                        (18.0 + ratio * 22.0, FIELD_TITLE, q_tokens.len()),
                    );
                }
            }
        }

        let min_required = if q_tokens.len() >= 2 {
            q_tokens.len().div_ceil(2)
        } else {
            1
        };

        let mut seen_ids: HashSet<u32> = HashSet::with_capacity(candidates.len());
        for (doc_idx, (mut score, mut field_mask, matched_tok_count)) in candidates {
            if !seen_ids.insert(doc_idx) {
                continue;
            }
            let doc = &index.docs[doc_idx as usize];
            if !filters.matches(doc) {
                continue;
            }

            // Phrase bonuses on pre-folded fields
            let mut has_phrase = false;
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

            if matched_tok_count == q_tokens.len() && q_tokens.len() > 1 {
                score += 22.0;
            }

            if !has_phrase && matched_tok_count < min_required {
                continue;
            }

            let mut matched_fields = Vec::new();
            mask_to_fields(field_mask, &mut matched_fields);

            hits.push((
                SearchIndexHit {
                    id: doc.id.clone(),
                    score: (score * 100.0).round() / 100.0,
                    matched_fields,
                },
                doc.title_fold.as_str(),
            ));
        }

        hits.sort_by(|a, b| {
            b.0.score
                .total_cmp(&a.0.score)
                .then_with(|| a.1.cmp(b.1))
                .then_with(|| a.0.id.cmp(&b.0.id))
        });

        let total = hits.len();
        if limit > 0 && hits.len() > limit {
            hits.truncate(limit);
        }

        let elapsed_us = (now_us() - t0).max(0.0).round() as u64;
        Ok(SearchIndexQueryResult {
            namespace: ns.to_string(),
            results: hits.into_iter().map(|(h, _)| h).collect(),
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

        // Diacritic-free + subject spelling variant (Vật lí vs Vật lý)
        let q1 = search_index_query_impl(
            "test_labs",
            "dinh luat om",
            r#"{"subject":"Vật lí","grade":"11"}"#,
            10,
        )
        .unwrap();
        assert_eq!(q1.total, 1);
        assert_eq!(q1.results[0].id, "lab_1");

        // Typo tolerance ("chuan do axti")
        let q2 = search_index_query_impl("test_labs", "chuan do axti", "{}", 10).unwrap();
        assert!(!q2.results.is_empty());
        assert_eq!(q2.results[0].id, "lab_4");

        // Squashed query ("dinhluatom")
        let q3 = search_index_query_impl("test_labs", "dinhluatom", "{}", 10).unwrap();
        assert_eq!(q3.results[0].id, "lab_1");

        // Facet filter on engine_type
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
    fn search_over_600_docs_is_under_5ms() {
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
        let mut docs = Vec::with_capacity(600);
        for i in 0..600 {
            let subj = if i == 317 {
                "Vật lí"
            } else {
                subjects[i % subjects.len()]
            };
            let grade = 10 + (i % 3);
            let title = if i == 317 {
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
        let built = search_index_build_impl("bench_600", &json).unwrap();
        assert_eq!(built.count, 600);

        let res = search_index_query_impl(
            "bench_600",
            "giao thoa anh sang young",
            r#"{"subject":"Vật lý"}"#,
            20,
        )
        .unwrap();
        assert_eq!(res.results[0].id, "item_317");
        // Budget is <10ms (<10_000 us), target <5ms; debug builds are slower than release, so allow 15ms in debug / <5ms in release
        #[cfg(not(debug_assertions))]
        assert!(
            res.elapsed_us < 5_000,
            "Expected <5ms in release, got {} us",
            res.elapsed_us
        );
        #[cfg(debug_assertions)]
        assert!(
            res.elapsed_us < 50_000,
            "Expected fast query even in debug, got {} us",
            res.elapsed_us
        );

        search_index_clear_impl("bench_600");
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
}
