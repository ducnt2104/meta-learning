use crate::models::{RelatedLibraryAsset, SharedLabItem};
use std::collections::HashSet;

pub const MATCH_HIGH_THRESHOLD: f64 = 80.0;
pub const MATCH_MEDIUM_THRESHOLD: f64 = 50.0;

pub const TOKENS_PER_LESSON: u64 = 1200;
pub const TOKENS_PER_LAB: u64 = 2500;

pub const REUSE_BADGE_TEXT: &str = "⚡ Tải tức thì từ Thư viện";

const STOP_WORDS: &[&str] = &[
    "la", "cua", "va", "trong", "cho", "cac", "nhung", "mot", "duoc", "ve", "voi", "theo",
    "bai", "hoc", "em", "muon", "hay", "tao", "giai", "thich", "tai", "sao", "nhu", "nao",
    "gi", "khong", "den", "khi", "de", "nha", "nhe", "giup", "lam", "xem",
    "mo", "phong", "thi", "nghiem", "tuong", "ao", "module", "on", "tap", "ly",
    "thuyet", "kien", "thuc", "tong", "hop", "loai", "ngoai",
    "nay", "kia", "day", "su", "bieu", "hinh", "cau", "hoi", "viet", "nam",
];

/// Folds Vietnamese diacritics (including đ/Đ -> d), converts to lowercase ASCII,
/// and turns punctuation/separators into single spaces.
pub fn normalize_vn(input: &str) -> String {
    let folded: String = input
        .chars()
        .map(|c| match c {
            'à' | 'á' | 'ạ' | 'ả' | 'ã' | 'â' | 'ầ' | 'ấ' | 'ậ' | 'ẩ' | 'ẫ' | 'ă' | 'ằ' | 'ắ'
            | 'ặ' | 'ẳ' | 'ẵ' | 'À' | 'Á' | 'Ạ' | 'Ả' | 'Ã' | 'Â' | 'Ầ' | 'Ấ' | 'Ậ' | 'Ẩ' | 'Ẫ'
            | 'Ă' | 'Ằ' | 'Ắ' | 'Ặ' | 'Ẳ' | 'Ẵ' => 'a',
            'è' | 'é' | 'ẹ' | 'ẻ' | 'ẽ' | 'ê' | 'ề' | 'ế' | 'ệ' | 'ể' | 'ễ' | 'È' | 'É' | 'Ẹ'
            | 'Ẻ' | 'Ẽ' | 'Ê' | 'Ề' | 'Ế' | 'Ệ' | 'Ể' | 'Ễ' => 'e',
            'ì' | 'í' | 'ị' | 'ỉ' | 'ĩ' | 'Ì' | 'Í' | 'Ị' | 'Ỉ' | 'Ĩ' => 'i',
            'ò' | 'ó' | 'ọ' | 'ỏ' | 'õ' | 'ô' | 'ồ' | 'ố' | 'ộ' | 'ổ' | 'ỗ' | 'ơ' | 'ờ' | 'ớ'
            | 'ợ' | 'ở' | 'ỡ' | 'Ò' | 'Ó' | 'Ọ' | 'Ỏ' | 'Õ' | 'Ô' | 'Ồ' | 'Ố' | 'Ộ' | 'Ổ' | 'Ỗ'
            | 'Ơ' | 'Ờ' | 'Ớ' | 'Ợ' | 'Ở' | 'Ỡ' => 'o',
            'ù' | 'ú' | 'ụ' | 'ủ' | 'ũ' | 'ư' | 'ừ' | 'ứ' | 'ự' | 'ử' | 'ữ' | 'Ù' | 'Ú' | 'Ụ'
            | 'Ủ' | 'Ũ' | 'Ư' | 'Ừ' | 'Ứ' | 'Ự' | 'Ử' | 'Ữ' => 'u',
            'ỳ' | 'ý' | 'ỵ' | 'ỷ' | 'ỹ' | 'Ỳ' | 'Ý' | 'Ỵ' | 'Ỷ' | 'Ỹ' => 'y',
            'đ' | 'Đ' => 'd',
            '²' => '2',
            '³' => '3',
            other => {
                let low = other.to_ascii_lowercase();
                if low.is_ascii_alphanumeric() {
                    low
                } else {
                    ' '
                }
            }
        })
        .collect();

    folded.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Extracts deduplicated Vietnamese-folded keywords while stripping stop words
/// and preserving meaningful short math/physics/chem tokens.
pub fn extract_keywords(text: &str) -> Vec<String> {
    let norm = normalize_vn(text);
    let stop_set: HashSet<&str> = STOP_WORDS.iter().copied().collect();
    let keep_short: HashSet<&str> = [
        "om", "ph", "ax", "bx", "2d", "3d", "10", "11", "12", "u", "i", "r", "l", "g", "v", "a",
        "b", "c", "p", "q", "f", "t", "s",
    ]
    .iter()
    .copied()
    .collect();

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for tok in norm.split_whitespace() {
        if stop_set.contains(tok) {
            continue;
        }
        if tok.len() == 1 && !keep_short.contains(tok) {
            continue;
        }
        // Keep single-letter math/physics vars only when query is short/technical (len > 1 tokens exist)
        if seen.insert(tok.to_string()) {
            out.push(tok.to_string());
        }
    }
    out
}

pub fn match_tier(score: f64) -> &'static str {
    if score >= MATCH_HIGH_THRESHOLD {
        "high"
    } else if score >= MATCH_MEDIUM_THRESHOLD {
        "medium"
    } else {
        "low"
    }
}

pub fn badge_for_score(score: f64) -> Option<String> {
    if score >= MATCH_HIGH_THRESHOLD {
        Some(REUSE_BADGE_TEXT.to_string())
    } else {
        None
    }
}

pub fn estimate_tokens_saved(lesson_usage: u64, lab_usage: u64) -> u64 {
    lesson_usage
        .saturating_mul(TOKENS_PER_LESSON)
        .saturating_add(lab_usage.saturating_mul(TOKENS_PER_LAB))
}

fn subject_matches(hint: &str, item_subject: &str) -> bool {
    let sub = normalize_vn(hint).replace("vat ly", "vat li");
    let item_sub = normalize_vn(item_subject).replace("vat ly", "vat li");
    if sub.is_empty() || item_sub.is_empty() {
        return false;
    }
    item_sub.contains(&sub) || sub.contains(&item_sub)
}

fn token_matches(tk: &str, token_set: &HashSet<String>, padded_text: &str) -> bool {
    if token_set.contains(tk) {
        return true;
    }
    // Only allow substring fallback for longer Vietnamese/technical tokens (>= 5 chars)
    // so short tokens like "om", "a", "c", "l", "t" never false-match inside unrelated words.
    if tk.len() >= 5 {
        return padded_text.contains(tk);
    }
    false
}

/// Computes a 0..100 similarity score between a Vietnamese query and a library item.
/// Tiers: >= 80 ("high", zero-token reuse), 50..79.9 ("medium", related), < 50 ("low").
pub fn score_match(
    query: &str,
    subject_hint: Option<&str>,
    grade_hint: Option<&str>,
    asset_type: &str,
    item: &SharedLabItem,
) -> f64 {
    if item.is_hidden {
        return 0.0;
    }
    if !asset_type.is_empty() && !item.asset_type.eq_ignore_ascii_case(asset_type) {
        return 0.0;
    }

    let q_norm = normalize_vn(query);
    if q_norm.is_empty() {
        return 0.0;
    }
    let q_kws = extract_keywords(query);
    if q_kws.is_empty() {
        return 0.0;
    }

    let title_norm = normalize_vn(&item.title);
    let desc_norm = normalize_vn(&item.description);
    let kw_joined = if item.normalized_keywords.is_empty() {
        normalize_vn(&format!(
            "{} {} {} {}",
            item.title,
            item.subject,
            item.description,
            item.keywords.join(" ")
        ))
    } else {
        normalize_vn(&item.normalized_keywords.join(" "))
    };

    let item_title_kws: HashSet<String> = extract_keywords(&item.title).into_iter().collect();
    let item_all_kws: HashSet<String> = extract_keywords(&kw_joined).into_iter().collect();
    let q_set: HashSet<String> = q_kws.iter().cloned().collect();

    if title_norm == q_norm {
        return 100.0;
    }

    let title_padded = format!(" {title_norm} ");
    let kw_padded = format!(" {kw_joined} ");
    let q_padded = format!(" {q_norm} ");

    // 1. Query keyword coverage using word-exact token sets (prevents short-token false positives)
    let matched_all = q_kws
        .iter()
        .filter(|tk| token_matches(tk.as_str(), &item_all_kws, &kw_padded))
        .count();
    let matched_title = q_kws
        .iter()
        .filter(|tk| token_matches(tk.as_str(), &item_title_kws, &title_padded))
        .count();

    if matched_all == 0 {
        return 0.0;
    }

    let q_coverage = matched_all as f64 / q_kws.len() as f64;
    let title_coverage = matched_title as f64 / q_kws.len() as f64;
    let title_recall = if item_title_kws.is_empty() {
        0.0
    } else {
        matched_title.min(item_title_kws.len()) as f64 / item_title_kws.len() as f64
    };

    // Weighted core score balances query precision with title recall so short partial
    // queries (e.g. "mach dien" on a 7-keyword Ohm's Law title) stay in the medium tier (50..79).
    let mut base_kw_score = q_coverage * 36.0 + title_coverage * 24.0 + title_recall * 16.0;

    // Bonus for contiguous word-boundary bigram phrase matches in title/keywords
    if q_kws.len() >= 2 {
        let bigrams: Vec<String> = q_kws
            .windows(2)
            .map(|w| format!(" {} {} ", w[0], w[1]))
            .collect();
        let bigram_hits = bigrams
            .iter()
            .filter(|bg| title_padded.contains(bg.as_str()) || kw_padded.contains(bg.as_str()))
            .count();
        base_kw_score += (bigram_hits as f64 / bigrams.len() as f64) * 14.0;
    }

    // Jaccard overlap against title keywords
    let intersection = q_set.intersection(&item_title_kws).count() as f64;
    let union = q_set.union(&item_title_kws).count().max(1) as f64;
    base_kw_score += (intersection / union) * 10.0;

    let mut score = base_kw_score;

    // Exact word-boundary phrase containment bonus only when covering a substantial part of the title
    if title_padded.contains(&q_padded) && q_norm.len() >= 6 && title_recall >= 0.4 {
        let len_ratio = (q_norm.len() as f64 / title_norm.len().max(1) as f64).clamp(0.3, 1.0);
        score = score.max(66.0 + len_ratio * 28.0);
    } else if q_padded.contains(&title_padded) && title_norm.len() >= 6 {
        score = score.max(82.0);
    }

    // If description alone matched (not title/keywords), discount softly
    if matched_title == 0 && !desc_norm.is_empty() && q_coverage < 0.5 {
        score *= 0.8;
    }

    // 2. Subject & Grade hints (either explicit hint or subject name written inside the query)
    if q_coverage >= 0.4 && matched_title > 0 {
        let item_sub_norm = normalize_vn(&item.subject);
        let explicit_sub_match = subject_hint
            .filter(|s| !s.trim().is_empty())
            .map(|sub| subject_matches(sub, &item.subject))
            .unwrap_or(false);
        let query_sub_match = !item_sub_norm.is_empty()
            && q_padded.contains(&format!(" {item_sub_norm} "));
        if explicit_sub_match || query_sub_match {
            score += 4.0;
        }
        let item_grade = if !item.grade_level.trim().is_empty() {
            item.grade_level.trim()
        } else {
            item.grade.trim()
        };
        if let Some(gr) = grade_hint.map(str::trim).filter(|s| !s.is_empty()) {
            if !item_grade.is_empty() && item_grade.eq_ignore_ascii_case(gr) {
                score += 3.0;
            }
        }
    }

    // 3. Subtle tie-break boost for verified assets
    if item.is_verified && q_coverage >= 0.5 {
        score += 2.0;
    }

    // Clamp to [0.0, 100.0], rounded to 1 decimal
    ((score.clamp(0.0, 100.0)) * 10.0).round() / 10.0
}

pub fn rank_matches(
    query: &str,
    asset_type: Option<&str>,
    subject_hint: Option<&str>,
    grade_hint: Option<&str>,
    items: &[SharedLabItem],
    limit: usize,
) -> Vec<RelatedLibraryAsset> {
    let type_filter = asset_type.unwrap_or("").trim();
    let mut scored: Vec<RelatedLibraryAsset> = items
        .iter()
        .filter_map(|item| {
            let s = score_match(query, subject_hint, grade_hint, type_filter, item);
            if s < MATCH_MEDIUM_THRESHOLD {
                return None;
            }
            let grade_level = if item.grade_level.trim().is_empty() {
                item.grade.clone()
            } else {
                item.grade_level.clone()
            };
            Some(RelatedLibraryAsset {
                id: item.id.clone(),
                slug: item.slug.clone(),
                title: item.title.clone(),
                asset_type: item.asset_type.clone(),
                subject: item.subject.clone(),
                grade_level,
                score: s,
                tier: match_tier(s).to_string(),
                is_verified: item.is_verified,
                usage_count: item.usage_count,
                upvotes: item.upvotes,
                badge: badge_for_score(s),
            })
        })
        .collect();

    scored.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.is_verified.cmp(&a.is_verified))
            .then_with(|| b.usage_count.cmp(&a.usage_count))
    });
    scored.truncate(limit);
    scored
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::seed_labs::build_all_seed_assets;

    #[test]
    fn normalizes_vn_diacritics_and_removes_stopwords() {
        assert_eq!(normalize_vn("Định luật Ôm & mạch điện!"), "dinh luat om mach dien");
        let kws = extract_keywords("Hãy tạo cho em bài học về Định luật Ôm và mạch điện song song");
        assert!(kws.contains(&"dinh".to_string()));
        assert!(kws.contains(&"luat".to_string()));
        assert!(kws.contains(&"om".to_string()));
        assert!(kws.contains(&"song".to_string()));
        assert!(!kws.contains(&"hay".to_string()));
        assert!(!kws.contains(&"em".to_string()));
    }

    #[test]
    fn matches_vn_queries_into_correct_tiers() {
        let assets = build_all_seed_assets();
        let ohm = assets
            .iter()
            .find(|a| a.slug == "vat-li-11-dinh-luat-om")
            .expect("ohm lab");
        let parabol = assets
            .iter()
            .find(|a| a.slug == "toan-10-parabol")
            .expect("parabol lab");
        let proj = assets
            .iter()
            .find(|a| a.slug == "vat-li-10-nem-xien")
            .expect("proj lab");

        let s_ohm = score_match(
            "dinh luat om va mach dien song song",
            Some("Vật lí"),
            Some("11"),
            "INTERACTIVE_LAB",
            ohm,
        );
        assert!(s_ohm >= 80.0, "expected >=80 for ohm query, got {s_ohm}");
        assert_eq!(match_tier(s_ohm), "high");

        let s_parabol = score_match(
            "parabol ax2 bx c",
            Some("Toán học"),
            Some("10"),
            "INTERACTIVE_LAB",
            parabol,
        );
        assert!(s_parabol >= 80.0, "expected >=80 for parabol query, got {s_parabol}");

        let s_proj = score_match(
            "chuyen dong nem xien",
            Some("Vật lí"),
            Some("10"),
            "INTERACTIVE_LAB",
            proj,
        );
        assert!(s_proj >= 80.0, "expected >=80 for projectile query, got {s_proj}");

        // Related partial query should fall in medium tier (50..79.9)
        let s_partial = score_match("mach dien", None, None, "INTERACTIVE_LAB", ohm);
        assert!(
            (50.0..80.0).contains(&s_partial),
            "expected 50..80 for partial query, got {s_partial}"
        );
        assert_eq!(match_tier(s_partial), "medium");

        // Unrelated query should fall well below 50
        let s_unrel = score_match(
            "lich su viet nam trieu nguyen",
            Some("Lịch sử"),
            Some("12"),
            "INTERACTIVE_LAB",
            ohm,
        );
        assert!(s_unrel < 50.0, "expected <50 for unrelated query, got {s_unrel}");
        assert_eq!(match_tier(s_unrel), "low");

        // Short-token false-positive guard: "nhom a b c" must NOT match "om" or single letters in Ohm lab
        let s_short_fp = score_match("nhom a b c", None, None, "INTERACTIVE_LAB", ohm);
        assert!(s_short_fp < 50.0, "expected <50 for short-token non-match, got {s_short_fp}");

        // Full core law name should hit high tier for reuse
        let s_core = score_match("dinh luat om", Some("Vật lí"), Some("11"), "INTERACTIVE_LAB", ohm);
        assert!(s_core >= 80.0, "expected >=80 for core law query, got {s_core}");

        // Hidden item must score 0
        let mut hidden = ohm.clone();
        hidden.is_hidden = true;
        assert_eq!(score_match("dinh luat om", Some("Vật lí"), Some("11"), "INTERACTIVE_LAB", &hidden), 0.0);

        // Wrong asset_type must score 0
        assert_eq!(score_match("dinh luat om", Some("Vật lí"), Some("11"), "LESSON", ohm), 0.0);
    }

    #[test]
    fn tokens_saved_formula_matches_spec() {
        assert_eq!(estimate_tokens_saved(0, 0), 0);
        assert_eq!(estimate_tokens_saved(5, 4), 5 * 1200 + 4 * 2500);
    }

    #[test]
    fn matches_realistic_vn_student_queries_without_hints() {
        let assets = build_all_seed_assets();

        // Core queries with no subject/grade hints (matches LearnPage flow)
        let lesson_cases = [
            ("Định luật Ôm", "vat-li-11-bai-giang-dinh-luat-om"),
            ("Hàm số bậc hai Parabol", "toan-10-bai-giang-parabol"),
            ("Tốc độ phản ứng hóa học", "hoa-10-bai-giang-toc-do-phan-ung"),
        ];
        for (q, expected_slug) in lesson_cases {
            let hits = rank_matches(q, Some("LESSON"), None, None, &assets, 3);
            let best = hits.first().unwrap_or_else(|| panic!("no lesson hit for '{q}'"));
            assert_eq!(best.slug, expected_slug, "wrong best lesson for '{q}'");
            assert!(
                best.score >= MATCH_HIGH_THRESHOLD,
                "expected high (>=80) lesson match for '{q}', got {}",
                best.score
            );
        }

        let lab_cases = [
            ("Định luật Ôm", "vat-li-11-dinh-luat-om"),
            ("Chuyển động ném xiên", "vat-li-10-nem-xien"),
            ("Con lắc đơn", "vat-li-12-con-lac-don"),
            ("Sóng cơ giao thoa", "vat-li-11-song-co-giao-thoa"),
            ("Vòng tròn lượng giác", "toan-11-vong-tron-luong-giac"),
            ("Cân bằng pH", "hoa-11-can-bang-ph"),
            ("Thuật toán sắp xếp", "tin-11-sap-xep"),
            ("Tìm kiếm nhị phân", "tin-11-tim-kiem-nhi-phan"),
            ("Chu kỳ tế bào nguyên phân", "sinh-10-nguyen-phan-chu-ky-te-bao"),
            ("Trục thời gian thì tiếng Anh", "anh-10-truc-thoi-gian-thi"),
        ];
        for (q, expected_slug) in lab_cases {
            let hits = rank_matches(q, Some("INTERACTIVE_LAB"), None, None, &assets, 3);
            let best = hits.first().unwrap_or_else(|| panic!("no lab hit for '{q}'"));
            assert_eq!(best.slug, expected_slug, "wrong best lab for '{q}'");
            assert!(
                best.score >= MATCH_HIGH_THRESHOLD,
                "expected high (>=80) lab match for '{q}', got {}",
                best.score
            );
        }

        // All 4 LearnPage QUICK_TOPICS must hit their corresponding seeded assets at >= 80
        let quick_lab = rank_matches("Định luật Ôm & mạch điện song song", Some("INTERACTIVE_LAB"), None, None, &assets, 1);
        assert!(quick_lab[0].score >= MATCH_HIGH_THRESHOLD, "quick topic 1 lab: {}", quick_lab[0].score);
        let quick_lesson_1 = rank_matches("Định luật Ôm & mạch điện song song", Some("LESSON"), None, None, &assets, 1);
        assert!(quick_lesson_1[0].score >= MATCH_HIGH_THRESHOLD, "quick topic 1 lesson: {}", quick_lesson_1[0].score);

        // Vietnamese i/y variant in subject hint ("Vật lý" matches "Vật lí")
        assert!(subject_matches("Vật lý", "Vật lí"));
        assert!(subject_matches("Vật lí", "Vật lý"));
        assert!(!subject_matches("Hóa học", "Vật lí"));

        // rank_matches must never return low (< 50) matches even with a large limit
        let low_hits = rank_matches("lich su viet nam trieu nguyen", None, None, None, &assets, 20);
        assert!(low_hits.is_empty(), "expected no <50 hits, got {low_hits:?}");
        assert!(rank_matches("mach dien", None, None, None, &assets, 20)
            .iter()
            .all(|h| h.score >= MATCH_MEDIUM_THRESHOLD));
    }
}
