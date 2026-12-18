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
            .split(|c: char| matches!(c, ',' | ';' | '|'))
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
    let f = fold_norm(filter_raw);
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
        words.iter().any(|w| *w == tok)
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

pub fn fuzzy_search_library_impl(
    items_json: &str,
    query: &str,
    subject_filter: &str,
    grade_filter: &str,
) -> Result<FuzzySearchResult, String> {
    let start_us = now_us();
    let items: Vec<LibraryItemInput> =
        serde_json::from_str(items_json).map_err(|e| format!("items_json không hợp lệ: {}", e))?;

    let q_fold = fold_norm(query);
    let q_compact = compact(&q_fold);
    let q_tokens: Vec<&str> = q_fold.split_whitespace().collect();

    let mut scored: Vec<(FuzzySearchMatch, String)> = Vec::new();

    for item in items {
        let title_fold = fold_norm(&item.title);
        let subject_fold = fold_norm(&item.subject);
        let grade_fold = extract_grade_str(&item.grade);
        let desc_fold = fold_norm(&item.description);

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
            let min_required = (q_tokens.len() + 1) / 2;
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
    }

    #[test]
    fn returns_empty_for_unmatched_query() {
        let res = fuzzy_search_library_impl(sample_items(), "zzzzqqqq", "", "").unwrap();
        assert_eq!(res.total, 0);
        assert!(res.results.is_empty());
    }
}
