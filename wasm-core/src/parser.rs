use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ParsedQuestion {
    pub id: String,
    pub content: String,
    pub options: Vec<String>,
    pub correct_index: Option<usize>,
    pub explanation: String,
    pub topic_tag: String,
    pub difficulty: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParseExamResult {
    pub questions: Vec<ParsedQuestion>,
    pub confidence: f64,
    pub warnings: Vec<String>,
    pub detected_answer_key_count: usize,
}

struct RawBlock {
    number: usize,
    body_lines: Vec<String>,
}

// Section headers for trailing answer key table
static RE_ANSWER_TABLE_HEADING: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^[\s#=*_\-–—]*(?:(?:PHẦN|MỤC)\s+)?(?:BẢNG\s+ĐÁP\s+ÁN|BANG\s+DAP\s+AN|ĐÁP\s+ÁN\s*(?:CHÍNH\s+THỨC|THAM\s+KHẢO|TRẮC\s+NGHIỆM|ĐỀ\s+THI)?|DAP\s+AN(?:\s+CHINH\s+THUC|\s+THAM\s+KHAO)?|ANSWER\s+KEY)[\s:：#=*_\-–—]*$",
    )
    .expect("valid regex")
});

static RE_EXPLANATION_SECTION_HEADING: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^[\s#=*_\-–—]*(?:(?:PHẦN|MỤC)\s+)?(?:HƯỚNG\s+DẪN\s+GIẢI(?:\s+CHI\s+TIẾT)?|LỜI\s+GIẢI(?:\s+CHI\s+TIẾT)?|ĐÁP\s+ÁN\s+(?:VÀ|&)\s+(?:LỜI\s+GIẢI|HƯỚNG\s+DẪN\s+GIẢI))[\s:：#=*_\-–—]*$",
    )
    .expect("valid regex")
});

// Question headers: Câu 1:, Câu 1., Bài 1:, Question 1., or bare 1. / 1)
static RE_NAMED_QUESTION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^[\s#>\-*_]*(?:<u>)?(?:Câu|Cau|Bài|Bai|Question)\s*(\d{1,4})(?:\s*(?:</u>|\*\*|\*)*)\s*[:.)\-–—]\s*(.*)$",
    )
    .expect("valid regex")
});

static RE_NUMBERED_QUESTION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\s*(?:\*\*)?(\d{1,4})(?:\*\*)?\s*[.)]\s+(.+)$").expect("valid regex")
});

// Inline explanation marker at start of line
static RE_EXPLANATION_LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^[\s#>*_]*(?:Lời\s+giải(?:\s+chi\s+tiết)?|Loi\s+giai(?:\s+chi\s+tiet)?|Giải\s+thích|Giai\s+thich|Hướng\s+dẫn(?:\s+giải)?|Huong\s+dan(?:\s+giai)?|HDG?|Giải|Giai)\s*(?:\*\*|\*)*\s*[:：\-–—.]\s*(.*)$",
    )
    .expect("valid regex")
});

// Trailing inline answer key line inside a question block
static RE_INLINE_ANSWER_LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^[\s>*_\-=⇒]*(?:=>\s*)?(?:Đáp\s+án(?:\s+đúng)?|Dap\s+an(?:\s+dung)?|ĐA|Answer|Chọn(?:\s+đáp\s+án)?|Chon(?:\s+dap\s+an)?)\s*(?:\*\*|\*)*\s*[:：]?\s*(?:<u>)?(?:\*\*)?\s*([A-E])(?:[.)])?\s*(?:\*\*|</u>|\*)*[\s.]*$",
    )
    .expect("valid regex")
});

// Answer key pair patterns for trailing table: 1.A, 2-B, 3:C, 4|D, 5 A, Câu 1: A, (1) A
static RE_KEY_PAIR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:câu\s*|cau\s*|bài\s*|bai\s*)?(\d{1,4})\s*(?:[\.\-:：|)\]]|\s)\s*([A-E])(?:$|[\s.,;|)\]\-])")
        .expect("valid regex")
});

static RE_TABLE_NUM_CELL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\d{1,4}$").expect("valid regex"));

static RE_TABLE_ANS_CELL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[A-Ea-e]$").expect("valid regex"));

// Option marker scanner inside a line (handles inline options A. ... B. ... C. ... D. ...)
// Matches optional prefix markers: [x], *, **, <u>, then A-E, then . or )
static RE_OPT_TOKEN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:^|[\s\t;|]+)(?P<prefix>(?:\[\s*x\s*\]\s*)?(?:<u>\s*)?(?:\*\*\s*)?(?:\*\s*)?(?:\[\s*x\s*\]\s*)?)(?P<letter>[A-E])(?P<delim>[.)])(?P<suffix>\s*</u>|\s*\*\*)?(?:\s+|$)",
    )
    .expect("valid regex")
});

static RE_INLINE_CORRECT_TEXT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:\(\s*(?:đáp\s+án\s+đúng|dap\s+an\s+dung|đúng|correct)\s*\)|\[\s*(?:đáp\s+án\s+đúng|dap\s+an\s+dung|đúng|correct|x)\s*\]|[✓✔])",
    )
    .expect("valid regex")
});

static RE_TAG_DIFF_EASY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:\[|\()\s*(?:nb|nhận\s*biết|nhan\s*biet|dễ|de|easy)\s*(?:\]|\))")
        .expect("valid regex")
});
static RE_TAG_DIFF_MED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:\[|\()\s*(?:th|thông\s*hiểu|thong\s*hieu|tb|trung\s*bình|trung\s*binh|medium)\s*(?:\]|\))",
    )
    .expect("valid regex")
});
static RE_TAG_DIFF_HARD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:\[|\()\s*(?:vdc?|vận\s*dụng(?:\s*cao)?|van\s*dung(?:\s*cao)?|khó|kho|hard)\s*(?:\]|\))",
    )
    .expect("valid regex")
});

static RE_OUTER_UNDERLINE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)</?u>").expect("valid regex"));

static RE_MULTI_SPACE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[ \t]{2,}").expect("valid regex"));

static RE_INLINE_ANSWER_TRAILING: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)[\s.;,]+(?:Đáp\s+án(?:\s+đúng)?|Dap\s+an(?:\s+dung)?|ĐA|Answer|Chọn(?:\s+đáp\s+án)?)\s*[:：]\s*(?:<u>|\*\*)?([A-E])(?:[.)])?(?:</u>|\*\*)?\s*\.?\s*$",
    )
    .expect("valid regex")
});

fn letter_to_index(c: char) -> Option<usize> {
    match c.to_ascii_uppercase() {
        'A' => Some(0),
        'B' => Some(1),
        'C' => Some(2),
        'D' => Some(3),
        'E' => Some(4),
        _ => None,
    }
}

fn clean_inline_ws(s: &str) -> String {
    RE_MULTI_SPACE.replace_all(s.trim(), " ").to_string()
}

fn strip_surrounding_bold(s: &str) -> String {
    let t = s.trim();
    if t.starts_with("**") && t.ends_with("**") && t.len() > 4 {
        t[2..t.len() - 2].trim().to_string()
    } else {
        t.to_string()
    }
}

/// Normalizes line endings and removes invisible BOM/zero-width marks.
fn normalize_raw(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_cr = false;
    for ch in raw.chars() {
        match ch {
            '\u{feff}' | '\u{200b}' | '\u{200c}' | '\u{200d}' | '\u{2060}' => {}
            '\u{00a0}' => out.push(' '),
            '\r' => {
                out.push('\n');
                prev_cr = true;
                continue;
            }
            '\n' if prev_cr => {
                prev_cr = false;
                continue;
            }
            other => out.push(other),
        }
        prev_cr = false;
    }
    out
}

/// Parse trailing answer key lines into map: 1-based question number -> 0-based option index.
fn parse_answer_key_section(lines: &[&str]) -> HashMap<usize, usize> {
    let mut map = HashMap::new();

    // First handle two-row horizontal tables (row of numbers followed by row of letters)
    let mut idx = 0;
    while idx < lines.len() {
        let line = lines[idx].trim();
        if line.is_empty() || line.chars().all(|c| matches!(c, '|' | '-' | ':' | '=' | '+' | ' ' | '\t')) {
            idx += 1;
            continue;
        }

        let cells: Vec<&str> = line
            .split(|c: char| c == '|' || c == '\t' || c == ';' || c == ',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .collect();
        let ws_cells: Vec<&str> = line.split_whitespace().collect();
        let row_cells = if cells.len() >= 2 { &cells } else { &ws_cells };

        let num_cells: Vec<usize> = row_cells
            .iter()
            .filter(|c| RE_TABLE_NUM_CELL.is_match(c))
            .filter_map(|c| c.parse::<usize>().ok())
            .collect();

        if num_cells.len() >= 2 {
            // Find next non-separator line
            let mut next_idx = idx + 1;
            while next_idx < lines.len() {
                let nl = lines[next_idx].trim();
                if nl.is_empty()
                    || nl.chars().all(|c| matches!(c, '|' | '-' | ':' | '=' | '+' | ' ' | '\t'))
                {
                    next_idx += 1;
                } else {
                    break;
                }
            }
            if next_idx < lines.len() {
                let nline = lines[next_idx].trim();
                let ncells: Vec<&str> = nline
                    .split(|c: char| c == '|' || c == '\t' || c == ';' || c == ',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .collect();
                let nws_cells: Vec<&str> = nline.split_whitespace().collect();
                let ans_row = if ncells.len() >= 2 { &ncells } else { &nws_cells };
                let ans_cells: Vec<usize> = ans_row
                    .iter()
                    .filter(|c| RE_TABLE_ANS_CELL.is_match(c))
                    .filter_map(|c| c.chars().next().and_then(letter_to_index))
                    .collect();
                if ans_cells.len() == num_cells.len() && ans_cells.len() >= 2 {
                    for (qnum, ans_idx) in num_cells.iter().zip(ans_cells.iter()) {
                        map.entry(*qnum).or_insert(*ans_idx);
                    }
                    idx = next_idx + 1;
                    continue;
                }
            }
        }

        // Standard pair matching: `1.A 2.B 3-C 4:D`, `1 | A`, `Câu 1: A`
        for cap in RE_KEY_PAIR.captures_iter(line) {
            if let (Some(n_match), Some(a_match)) = (cap.get(1), cap.get(2)) {
                if let (Ok(qnum), Some(ch)) = (n_match.as_str().parse::<usize>(), a_match.as_str().chars().next()) {
                    if let Some(ans_idx) = letter_to_index(ch) {
                        if qnum > 0 {
                            map.insert(qnum, ans_idx);
                        }
                    }
                }
            }
        }

        idx += 1;
    }

    map
}

/// Parse trailing explanation section (`HƯỚNG DẪN GIẢI`) into map: question number -> explanation text.
fn parse_explanation_section(lines: &[&str]) -> HashMap<usize, String> {
    let mut map: HashMap<usize, String> = HashMap::new();
    let mut current_num: Option<usize> = None;
    let mut buf: Vec<String> = Vec::new();

    for &line in lines {
        if let Some(cap) = RE_NAMED_QUESTION.captures(line) {
            if let Some(num) = current_num.take() {
                let text = buf.join("\n").trim().to_string();
                if !text.is_empty() {
                    map.insert(num, text);
                }
                buf.clear();
            }
            if let (Some(n_m), Some(rest_m)) = (cap.get(1), cap.get(2)) {
                if let Ok(num) = n_m.as_str().parse::<usize>() {
                    current_num = Some(num);
                    let rest = rest_m.as_str().trim();
                    if !rest.is_empty() {
                        buf.push(rest.to_string());
                    }
                }
            }
        } else if current_num.is_some() {
            buf.push(line.to_string());
        }
    }

    if let Some(num) = current_num {
        let text = buf.join("\n").trim().to_string();
        if !text.is_empty() {
            map.insert(num, text);
        }
    }

    map
}

#[derive(Debug, Clone)]
struct OptMatch {
    start: usize,
    end: usize,
    letter: char,
    index: usize,
    starred: bool,
    bracket_x: bool,
    bold_marker: bool,
    underline_marker: bool,
}

/// Extract option tokens on a single line, supporting inline layouts (`A. 1 B. 2 C. 3 D. 4`).
/// We only accept tokens that start a valid monotonic sequence or follow the expected next option.
fn find_option_tokens(line: &str, expected_next: Option<usize>) -> Vec<OptMatch> {
    let mut candidates: Vec<OptMatch> = Vec::new();

    for cap in RE_OPT_TOKEN.captures_iter(line) {
        let full = cap.get(0).expect("group 0");
        let prefix = cap.name("prefix").map_or("", |m| m.as_str());
        let letter_m = cap.name("letter").expect("letter");
        let suffix = cap.name("suffix").map_or("", |m| m.as_str());

        let ch = letter_m.as_str().chars().next().unwrap_or('A');
        let Some(idx) = letter_to_index(ch) else {
            continue;
        };

        // Guard against lowercase `a.` / `b.` appearing inside normal Vietnamese prose mid-sentence
        // unless it's at the very start of the line.
        let is_lowercase = ch.is_ascii_lowercase();
        let leading_ws_offset = full.as_str().len() - full.as_str().trim_start().len();
        let token_start = full.start() + leading_ws_offset;
        if is_lowercase && token_start > 0 {
            continue;
        }

        // Skip tokens like "1. A." where a non-delimiter word precedes unexpectedly
        let prefix_lower = prefix.to_ascii_lowercase();
        let suffix_lower = suffix.to_ascii_lowercase();
        let starred = prefix.contains('*') && !prefix.contains("**");
        let bracket_x = prefix_lower.contains("[x") || prefix_lower.contains("[ x");
        let bold_marker = prefix.contains("**");
        let underline_marker = prefix_lower.contains("<u>") || suffix_lower.contains("</u>");

        candidates.push(OptMatch {
            start: token_start,
            end: full.end(),
            letter: ch.to_ascii_uppercase(),
            index: idx,
            starred,
            bracket_x,
            bold_marker,
            underline_marker,
        });
    }

    if candidates.is_empty() {
        return Vec::new();
    }

    // Filter to a coherent monotonic run starting at A (when expected_next is None)
    // or starting at expected_next (for multi-line continuation lines like "C. 3 D. 4").
    let mut accepted: Vec<OptMatch> = Vec::new();
    let mut next_needed = expected_next;

    for cand in candidates {
        match next_needed {
            None => {
                // First option on a block should be A (index 0)
                if cand.index == 0 {
                    next_needed = Some(1);
                    accepted.push(cand);
                }
            }
            Some(exp) => {
                if cand.index == exp {
                    next_needed = Some(exp + 1);
                    accepted.push(cand);
                } else if accepted.is_empty() && cand.index == 0 {
                    // Restart cleanly at A if someone had a stray line
                    next_needed = Some(1);
                    accepted.push(cand);
                }
            }
        }
    }

    // Reject single mid-sentence token unless it sits near the start of line
    if accepted.len() == 1 && accepted[0].start > 8 {
        // Check that characters before it are only markers (like `*`, `[x]`, whitespace)
        let before = line[..accepted[0].start].trim();
        let only_markers = before.is_empty()
            || before.chars().all(|c| matches!(c, '*' | '[' | ']' | 'x' | 'X' | '<' | '>' | 'u' | '/' | ' '));
        if !only_markers {
            return Vec::new();
        }
    }

    let _ = accepted.first().map(|m| m.letter);
    accepted
}

fn clean_option_text(raw: &str) -> (String, bool, bool) {
    let mut text = raw.trim().to_string();
    let mut has_inline_correct = false;
    let mut has_underline_wrap = false;

    if RE_INLINE_CORRECT_TEXT.is_match(&text) {
        has_inline_correct = true;
        text = RE_INLINE_CORRECT_TEXT.replace_all(&text, " ").to_string();
    }

    // Trailing `[x]` or leading `[x]` already handled, check remaining underline tags
    let lower = text.to_ascii_lowercase();
    if lower.contains("<u>") && lower.contains("</u>") {
        // Only treat as marker if underlined at start/end of option
        if lower.trim_start().starts_with("<u>") {
            has_underline_wrap = true;
        }
    }
    text = RE_OUTER_UNDERLINE.replace_all(&text, "").to_string();

    // Remove unmatched leading/trailing bold asterisks from `**A. text**`
    let mut trimmed = text.trim();
    if trimmed.ends_with("**") && !trimmed[..trimmed.len() - 2].contains("**") {
        trimmed = &trimmed[..trimmed.len() - 2];
    }
    if trimmed.starts_with("**") && !trimmed[2..].contains("**") {
        trimmed = &trimmed[2..];
    }
    // Strip trailing semicolon or pipe left from inline formatting
    let cleaned = trimmed.trim().trim_end_matches(';').trim_end_matches('|').trim();
    (clean_inline_ws(cleaned), has_inline_correct, has_underline_wrap)
}

fn infer_difficulty(content: &str, explanation: &str) -> String {
    let combined = format!("{} {}", content, explanation);
    if RE_TAG_DIFF_HARD.is_match(&combined) {
        return "hard".to_string();
    }
    if RE_TAG_DIFF_MED.is_match(&combined) {
        return "medium".to_string();
    }
    if RE_TAG_DIFF_EASY.is_match(&combined) {
        return "easy".to_string();
    }

    let lower = content.to_lowercase();
    let hard_signals = [
        "tích phân",
        "nguyên hàm",
        "đạo hàm",
        "cực trị",
        "tiệm cận",
        "giới hạn",
        "mệnh đề nào sau đây đúng",
        "có bao nhiêu giá trị",
        "giá trị lớn nhất",
        "giá trị nhỏ nhất",
        "số phức",
        "hệ phương trình",
        "xác suất",
        "tối ưu",
        "∫",
        "∑",
        "lim",
        "chứng minh",
        "phân tích",
        "không gian oxyz",
    ];
    let med_signals = [
        "phương trình",
        "bất phương trình",
        "hàm số",
        "đồ thị",
        "logarit",
        "sin",
        "cos",
        "tan",
        "định luật",
        "vận tốc",
        "gia tốc",
        "điện trở",
        "cường độ",
        "phản ứng",
        "nồng độ",
        "nguyên tử",
        "tính giá trị",
        "tìm m",
        "biết rằng",
        "mỗi",
        "phát biểu",
        "tại sao",
        "nguyên nhân",
    ];

    if hard_signals.iter().any(|kw| lower.contains(kw)) || content.len() > 260 {
        "hard".to_string()
    } else if med_signals.iter().any(|kw| lower.contains(kw)) || content.len() > 110 || content.contains('$') {
        "medium".to_string()
    } else {
        "easy".to_string()
    }
}

fn infer_topic_tag(content: &str, explanation: &str) -> String {
    let text = format!("{} {}", content, explanation).to_lowercase();

    let topics: &[(&str, &[&str])] = &[
        (
            "Giải tích",
            &["đạo hàm", "tích phân", "nguyên hàm", "giới hạn", "hàm số", "cực trị", "tiệm cận", "logarit", "lim"],
        ),
        (
            "Hình học",
            &["tam giác", "đường tròn", "hình chóp", "hình trụ", "hình cầu", "lăng trụ", "vectơ", "vector", "oxyz", "góc giữa", "diện tích", "thể tích", "tọa độ"],
        ),
        (
            "Đại số",
            &["phương trình", "bất phương trình", "nghiệm", "đồ thị", "đa thức", "parabol", "ma trận", "tổ hợp", "xác suất", "dãy số", "cấp số", "số phức"],
        ),
        (
            "Vật lí",
            &["định luật ohm", "điện trở", "cường độ dòng điện", "hiệu điện thế", "vận tốc", "gia tốc", "con lắc", "sóng cơ", "ánh sáng", "quang học", "nhiệt lượng", "công suất", "lực", "từ trường", "photon"],
        ),
        (
            "Hóa học",
            &["mol", "phản ứng", "dung dịch", "axit", "bazơ", "muối", "oxi hóa", "este", "polime", "kim loại", "hidro", "cacbon", "nồng độ", "hóa trị", "ph "],
        ),
        (
            "Sinh học",
            &["adn", "arn", "protein", "tế bào", "nhiễm sắc thể", "gen", "di truyền", "quang hợp", "hô hấp", "hệ sinh thái", "tiến hóa", "enzy"],
        ),
        (
            "Tin học",
            &["thuật toán", "lập trình", "biến", "mảng", "cây nhị phân", "độ phức tạp", "sql", "mạng máy tính", "cpu", "ram", "nhị phân", "http", "python", "c++", "rust"],
        ),
        (
            "Tiếng Anh",
            &["choose the best", "mark the letter", "closest in meaning", "opposite in meaning", "grammar", "synonym", "antonym", "passage", "sentence"],
        ),
        (
            "Lịch sử",
            &["chiến tranh", "khởi nghĩa", "cách mạng", "thế kỷ", "năm 19", "năm 18", "hiệp định", "đại hội", "phong trào"],
        ),
        (
            "Địa lí",
            &["khí hậu", "đồng bằng", "miền núi", "sông ngòi", "dân cư", "kinh tế", "châu lục", "kinh tuyến", "vĩ tuyến", "biển đông"],
        ),
        (
            "Ngữ văn",
            &["tác giả", "tác phẩm", "thơ", "biện pháp tu từ", "ẩn dụ", "hoán dụ", "nhân vật", "truyện ngắn", "đọc hiểu"],
        ),
    ];

    for (tag, kws) in topics {
        if kws.iter().any(|kw| text.contains(kw)) {
            return (*tag).to_string();
        }
    }

    "Tổng hợp".to_string()
}

fn parse_question_block(block: &RawBlock, seq_idx: usize) -> (ParsedQuestion, Vec<String>) {
    let mut warnings = Vec::new();
    let mut stem_lines: Vec<String> = Vec::new();
    let mut options: Vec<String> = Vec::new();
    let mut opt_flags: Vec<(bool, bool, bool, bool)> = Vec::new(); // (explicit_star_or_x_or_text, bold, underline, is_text_correct)
    let mut explanation_lines: Vec<String> = Vec::new();
    let mut inline_answer: Option<usize> = None;

    let mut in_explanation = false;
    let mut in_options = false;

    for raw_line in &block.body_lines {
        let line = raw_line.trim_end();
        let trimmed = line.trim();

        if trimmed.is_empty() {
            if in_explanation && !explanation_lines.is_empty() {
                explanation_lines.push(String::new());
            }
            continue;
        }

        // Check standalone inline answer line like "Đáp án: B"
        if let Some(cap) = RE_INLINE_ANSWER_LINE.captures(trimmed) {
            if let Some(ch) = cap.get(1).and_then(|m| m.as_str().chars().next()) {
                inline_answer = letter_to_index(ch);
                continue;
            }
        }

        // Check explanation header line
        if let Some(cap) = RE_EXPLANATION_LINE.captures(trimmed) {
            in_explanation = true;
            let rest = cap.get(1).map_or("", |m| m.as_str()).trim();
            if !rest.is_empty() {
                // Also handle trailing "Đáp án: B" at end of explanation line
                if let Some(ans_cap) = RE_INLINE_ANSWER_TRAILING.captures(rest) {
                    if inline_answer.is_none() {
                        if let Some(ch) = ans_cap.get(1).and_then(|m| m.as_str().chars().next()) {
                            inline_answer = letter_to_index(ch);
                        }
                    }
                    let cut = ans_cap.get(0).expect("group 0").start();
                    explanation_lines.push(rest[..cut].trim().to_string());
                } else {
                    explanation_lines.push(rest.to_string());
                }
            }
            continue;
        }

        if in_explanation {
            if let Some(ans_cap) = RE_INLINE_ANSWER_TRAILING.captures(trimmed) {
                if inline_answer.is_none() {
                    if let Some(ch) = ans_cap.get(1).and_then(|m| m.as_str().chars().next()) {
                        inline_answer = letter_to_index(ch);
                    }
                }
                let cut = ans_cap.get(0).expect("group 0").start();
                let before = trimmed[..cut].trim();
                if !before.is_empty() {
                    explanation_lines.push(before.to_string());
                }
            } else {
                explanation_lines.push(trimmed.to_string());
            }
            continue;
        }

        // Scan for option markers (A., B., C., D., ...)
        let expected_next = if in_options { Some(options.len()) } else { None };
        let tokens = find_option_tokens(line, expected_next);

        if !tokens.is_empty() {
            // Preserve any stem text before the first option token (e.g. "1 + 1 = ? A. 1 B. 2")
            let prefix_text = line[..tokens[0].start].trim();
            if !prefix_text.is_empty() {
                if !in_options {
                    stem_lines.push(prefix_text.to_string());
                } else if let Some(last) = options.last_mut() {
                    // Continuation of previous option before next option token on same line
                    let (cont_clean, cont_correct, cont_u) = clean_option_text(prefix_text);
                    if !cont_clean.is_empty() {
                        last.push(' ');
                        last.push_str(&cont_clean);
                    }
                    if let Some(flag) = opt_flags.last_mut() {
                        flag.0 |= cont_correct;
                        flag.2 |= cont_u;
                    }
                }
            }

            in_options = true;

            for i in 0..tokens.len() {
                let tok = &tokens[i];
                let slice_end = if i + 1 < tokens.len() {
                    tokens[i + 1].start
                } else {
                    line.len()
                };
                let mut raw_opt = line[tok.end..slice_end].to_string();

                // Strip trailing inline "Đáp án: X" if accidentally on the same line as option D
                if i + 1 == tokens.len() {
                    if let Some(ans_cap) = RE_INLINE_ANSWER_TRAILING.captures(&raw_opt) {
                        if inline_answer.is_none() {
                            if let Some(ch) = ans_cap.get(1).and_then(|m| m.as_str().chars().next()) {
                                inline_answer = letter_to_index(ch);
                            }
                        }
                        let cut = ans_cap.get(0).expect("group 0").start();
                        raw_opt = raw_opt[..cut].to_string();
                    }
                }

                let (cleaned_opt, text_correct, wrap_u) = clean_option_text(&raw_opt);
                let is_bold_full = tok.bold_marker
                    || (raw_opt.trim().starts_with("**") && raw_opt.trim().ends_with("**"));
                let is_explicit = tok.starred || tok.bracket_x || text_correct;
                let is_underline = tok.underline_marker || wrap_u;

                // Ensure options align by letter index (fill empty slot if skipped)
                while options.len() < tok.index {
                    options.push(String::new());
                    opt_flags.push((false, false, false, false));
                }
                if tok.index == options.len() {
                    options.push(cleaned_opt);
                    opt_flags.push((is_explicit, is_bold_full, is_underline, text_correct));
                } else {
                    options[tok.index] = cleaned_opt;
                    opt_flags[tok.index] = (is_explicit, is_bold_full, is_underline, text_correct);
                }
            }
            continue;
        }

        if in_options {
            // Check if this line continues the last option
            if let Some(last) = options.last_mut() {
                let (cont_clean, cont_correct, cont_u) = clean_option_text(trimmed);
                if !cont_clean.is_empty() {
                    last.push(' ');
                    last.push_str(&cont_clean);
                }
                if let Some(flag) = opt_flags.last_mut() {
                    flag.0 |= cont_correct;
                    flag.2 |= cont_u;
                }
            }
        } else {
            stem_lines.push(trimmed.to_string());
        }
    }

    // Determine correct_index from inline markers (priority: explicit *, [x], (đáp án đúng) > underline > single bold > inline Đáp án: line)
    let explicit_indices: Vec<usize> = opt_flags
        .iter()
        .enumerate()
        .filter(|(_, f)| f.0)
        .map(|(i, _)| i)
        .collect();
    let underline_indices: Vec<usize> = opt_flags
        .iter()
        .enumerate()
        .filter(|(_, f)| f.2)
        .map(|(i, _)| i)
        .collect();
    let bold_indices: Vec<usize> = opt_flags
        .iter()
        .enumerate()
        .filter(|(_, f)| f.1)
        .map(|(i, _)| i)
        .collect();

    let mut correct_index: Option<usize> = None;
    if !explicit_indices.is_empty() {
        correct_index = Some(explicit_indices[0]);
        if explicit_indices.len() > 1 {
            warnings.push(format!(
                "Câu {}: phát hiện nhiều đánh dấu đáp án đúng, chọn phương án đầu tiên.",
                block.number
            ));
        }
    } else if underline_indices.len() == 1 {
        correct_index = Some(underline_indices[0]);
    } else if bold_indices.len() == 1 && options.len() >= 2 {
        // Only treat bold marker as correct answer when NOT all options are bold
        correct_index = Some(bold_indices[0]);
    } else if let Some(ans) = inline_answer {
        correct_index = Some(ans);
    }

    // Validate option bounds
    if let Some(ci) = correct_index {
        if !options.is_empty() && ci >= options.len() {
            warnings.push(format!(
                "Câu {}: đáp án đúng vượt quá số phương án ({}).",
                block.number,
                options.len()
            ));
            correct_index = None;
        }
    }

    let content = strip_surrounding_bold(&stem_lines.join("\n"));
    let explanation = explanation_lines.join("\n").trim().to_string();

    if content.is_empty() {
        warnings.push(format!("Câu {}: nội dung câu hỏi bị trống.", block.number));
    }
    if options.len() < 2 {
        warnings.push(format!(
            "Câu {}: chỉ phát hiện {} phương án trả lời.",
            block.number,
            options.len()
        ));
    }

    let topic_tag = infer_topic_tag(&content, &explanation);
    let difficulty = infer_difficulty(&content, &explanation);
    let id = format!("q{}", seq_idx + 1);

    (
        ParsedQuestion {
            id,
            content,
            options,
            correct_index,
            explanation,
            topic_tag,
            difficulty,
        },
        warnings,
    )
}

pub fn parse_exam(raw: &str) -> ParseExamResult {
    let normalized = normalize_raw(raw);
    let all_lines: Vec<&str> = normalized.lines().collect();

    if all_lines.iter().all(|l| l.trim().is_empty()) {
        return ParseExamResult {
            questions: Vec::new(),
            confidence: 0.0,
            warnings: vec!["Nội dung đề thi trống.".to_string()],
            detected_answer_key_count: 0,
        };
    }

    // Locate trailing answer key table & explanation sections
    let mut main_end = all_lines.len();
    let mut answer_section_range: Option<(usize, usize)> = None;
    let mut explanation_section_range: Option<(usize, usize)> = None;

    for (i, line) in all_lines.iter().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        // Only treat headings after we have seen some content (avoids header title false positive)
        if i == 0 && RE_ANSWER_TABLE_HEADING.is_match(trimmed) && all_lines.len() <= 3 {
            answer_section_range = Some((1, all_lines.len()));
            main_end = 0;
            break;
        }
        if RE_ANSWER_TABLE_HEADING.is_match(trimmed) {
            // Confirm subsequent lines actually contain answer key tokens before splitting
            let tail = &all_lines[i + 1..];
            let parsed_test = parse_answer_key_section(tail);
            if !parsed_test.is_empty() {
                if main_end > i {
                    main_end = i;
                }
                answer_section_range = Some((i + 1, all_lines.len()));
                // Stop if explanation section comes later (we check below)
                continue;
            }
        }
        if RE_EXPLANATION_SECTION_HEADING.is_match(trimmed) {
            let tail = &all_lines[i + 1..];
            let has_named = tail.iter().any(|l| RE_NAMED_QUESTION.is_match(l));
            if has_named {
                if main_end > i {
                    main_end = i;
                }
                explanation_section_range = Some((i + 1, all_lines.len()));
            }
        }
    }

    // Trim overlapping section ranges cleanly
    if let (Some((as_start, _)), Some((es_start, _))) =
        (answer_section_range, explanation_section_range)
    {
        if as_start < es_start {
            answer_section_range = Some((as_start, es_start - 1));
            explanation_section_range = Some((es_start, all_lines.len()));
        } else {
            explanation_section_range = Some((es_start, as_start - 1));
            answer_section_range = Some((as_start, all_lines.len()));
        }
    }

    let answer_key_map = answer_section_range
        .map(|(s, e)| parse_answer_key_section(&all_lines[s..e]))
        .unwrap_or_default();

    let explanation_map = explanation_section_range
        .map(|(s, e)| parse_explanation_section(&all_lines[s..e]))
        .unwrap_or_default();

    let main_lines = &all_lines[..main_end];
    let has_named_questions = main_lines.iter().any(|l| RE_NAMED_QUESTION.is_match(l));

    // Split main section into raw question blocks
    let mut blocks: Vec<RawBlock> = Vec::new();
    let mut current: Option<RawBlock> = None;

    for line in main_lines {
        if let Some(cap) = RE_NAMED_QUESTION.captures(line) {
            if let Some(b) = current.take() {
                blocks.push(b);
            }
            let num = cap
                .get(1)
                .and_then(|m| m.as_str().parse::<usize>().ok())
                .unwrap_or(blocks.len() + 1);
            let rest = cap.get(2).map_or("", |m| m.as_str());
            let mut body_lines = Vec::new();
            if !rest.trim().is_empty() {
                body_lines.push(rest.to_string());
            }
            current = Some(RawBlock {
                number: num,
                body_lines,
            });
            continue;
        }

        if !has_named_questions {
            if let Some(cap) = RE_NUMBERED_QUESTION.captures(line) {
                if let Some(b) = current.take() {
                    blocks.push(b);
                }
                let num = cap
                    .get(1)
                    .and_then(|m| m.as_str().parse::<usize>().ok())
                    .unwrap_or(blocks.len() + 1);
                let rest = cap.get(2).map_or("", |m| m.as_str());
                let mut body_lines = Vec::new();
                if !rest.trim().is_empty() {
                    body_lines.push(rest.to_string());
                }
                current = Some(RawBlock {
                    number: num,
                    body_lines,
                });
                continue;
            }
        }

        if let Some(b) = current.as_mut() {
            b.body_lines.push((*line).to_string());
        }
    }

    if let Some(b) = current.take() {
        blocks.push(b);
    }

    let mut warnings: Vec<String> = Vec::new();
    if blocks.is_empty() {
        warnings.push(
            "Không nhận diện được cấu trúc câu hỏi (ví dụ: 'Câu 1:', 'Bài 1:', '1.').".to_string(),
        );
        return ParseExamResult {
            questions: Vec::new(),
            confidence: 0.0,
            warnings,
            detected_answer_key_count: 0,
        };
    }

    // Track duplicate question numbers
    let mut seen_numbers: HashSet<usize> = HashSet::new();
    let mut duplicate_count = 0usize;
    let mut questions: Vec<ParsedQuestion> = Vec::with_capacity(blocks.len());
    let mut block_numbers: Vec<usize> = Vec::with_capacity(blocks.len());

    for (idx, block) in blocks.iter().enumerate() {
        if !seen_numbers.insert(block.number) {
            duplicate_count += 1;
            warnings.push(format!("Trùng số thứ tự câu hỏi: Câu {}.", block.number));
        }
        let (mut q, q_warnings) = parse_question_block(block, idx);
        warnings.extend(q_warnings);

        // Apply trailing answer key table if inline marker was not present
        if q.correct_index.is_none() {
            if let Some(&key_idx) = answer_key_map.get(&block.number) {
                if !q.options.is_empty() && key_idx >= q.options.len() {
                    warnings.push(format!(
                        "Câu {}: bảng đáp án chỉ định phương án {} vượt quá {} lựa chọn.",
                        block.number,
                        (b'A' + key_idx as u8) as char,
                        q.options.len()
                    ));
                } else {
                    q.correct_index = Some(key_idx);
                }
            }
        }

        // Apply trailing explanation section if inline explanation was empty
        if q.explanation.is_empty() {
            if let Some(expl) = explanation_map.get(&block.number) {
                q.explanation = expl.clone();
                // Re-refine topic/difficulty now that explanation is attached
                q.topic_tag = infer_topic_tag(&q.content, &q.explanation);
                q.difficulty = infer_difficulty(&q.content, &q.explanation);
            }
        }

        block_numbers.push(block.number);
        questions.push(q);
    }

    // Warn about answer keys in trailing table that didn't match any parsed question
    let matched_numbers: HashSet<usize> = block_numbers.into_iter().collect();
    let orphan_keys = answer_key_map
        .keys()
        .filter(|n| !matched_numbers.contains(n))
        .count();
    if orphan_keys > 0 {
        warnings.push(format!(
            "Bảng đáp án có {} câu không khớp với số thứ tự đề bài.",
            orphan_keys
        ));
    }

    let detected_answer_key_count = questions
        .iter()
        .filter(|q| q.correct_index.is_some())
        .count();

    let missing_answers = questions.len().saturating_sub(detected_answer_key_count);
    if missing_answers > 0 {
        warnings.push(format!(
            "Còn {} câu hỏi chưa xác định được đáp án đúng.",
            missing_answers
        ));
    }

    // Calculate confidence in [0.0, 1.0]
    let total = questions.len() as f64;
    let opt_score: f64 = questions
        .iter()
        .map(|q| match q.options.len() {
            0 => 0.0,
            1 => 0.25,
            2..=3 => 0.75,
            _ => 1.0,
        })
        .sum::<f64>()
        / total;
    let ans_score = detected_answer_key_count as f64 / total;
    let content_score = questions
        .iter()
        .filter(|q| !q.content.trim().is_empty())
        .count() as f64
        / total;
    let penalty = ((duplicate_count as f64) * 0.05 + (orphan_keys as f64) * 0.03).min(0.25);

    let confidence_raw = (0.40 * opt_score + 0.35 * ans_score + 0.25 * content_score - penalty)
        .clamp(0.0, 1.0);
    let confidence = (confidence_raw * 100.0).round() / 100.0;

    ParseExamResult {
        questions,
        confidence,
        warnings,
        detected_answer_key_count,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_vietnamese_exam_with_inline_markers_and_explanations() {
        let input = r#"
Câu 1: Thủ đô của nước Việt Nam là thành phố nào?
A. TP. Hồ Chí Minh
*B. Hà Nội
C. Đà Nẵng
D. Huế
Lời giải: Hà Nội là thủ đô của nước Cộng hòa Xã hội Chủ nghĩa Việt Nam.

Câu 2. Giá trị của biểu thức $2x + 3$ khi $x = 4$ là:
A. 9    **B.** 10    C. 11 (đáp án đúng)    D. 12
Giải thích: Thay x = 4 ta được 2*4 + 3 = 11.

Bài 3: Chọn câu đúng về định luật Ohm:
[x] A. I = U/R
B. I = U*R
C. R = I/U
D. U = I/R
HD: Cường độ dòng điện tỉ lệ thuận với hiệu điện thế.

Câu 4: Nước sôi ở áp suất tiêu chuẩn tại nhiệt độ nào?
<u>A.</u> 100°C
B. 90°C
C. 80°C
D. 120°C

Câu 5: Đâu là ngôn ngữ lập trình hệ thống an toàn bộ nhớ?
A. PHP
B. CSS
C. Rust
D. HTML
Đáp án: C
"#;

        let res = parse_exam(input);
        assert_eq!(res.questions.len(), 5);
        assert_eq!(res.detected_answer_key_count, 5);
        assert!(res.confidence >= 0.95, "confidence was {}", res.confidence);

        assert_eq!(res.questions[0].correct_index, Some(1));
        assert_eq!(res.questions[0].options[1], "Hà Nội");
        assert!(res.questions[0].explanation.contains("Hà Nội"));

        assert_eq!(res.questions[1].correct_index, Some(2));
        assert_eq!(res.questions[1].options.len(), 4);
        assert_eq!(res.questions[1].options[2], "11");
        assert!(res.questions[1].explanation.contains("11"));

        assert_eq!(res.questions[2].correct_index, Some(0));
        assert_eq!(res.questions[2].topic_tag, "Vật lí");
        assert!(res.questions[2].explanation.contains("tỉ lệ thuận"));

        assert_eq!(res.questions[3].correct_index, Some(0));
        assert_eq!(res.questions[3].options[0], "100°C");

        assert_eq!(res.questions[4].correct_index, Some(2));
        assert_eq!(res.questions[4].topic_tag, "Tin học");
    }

    #[test]
    fn parses_trailing_answer_key_table_multiple_formats() {
        let input = r#"
1. Tính 1 + 1 = ?
A. 1   B. 2   C. 3   D. 4

2. Tính 2 + 2 = ?
A. 2
B. 3
C. 4
D. 5

3) Đạo hàm của $x^2$ là:
A. x   B. 2x   C. x^2   D. 2

4. Thủ đô Pháp là gì?
A. London   B. Berlin   C. Madrid   D. Paris

BẢNG ĐÁP ÁN
1.B 2-C 3:B 4 | D
"#;

        let res = parse_exam(input);
        assert_eq!(res.questions.len(), 4);
        assert_eq!(res.detected_answer_key_count, 4);
        assert_eq!(res.questions[0].correct_index, Some(1));
        assert_eq!(res.questions[1].correct_index, Some(2));
        assert_eq!(res.questions[2].correct_index, Some(1));
        assert_eq!(res.questions[2].topic_tag, "Giải tích");
        assert_eq!(res.questions[3].correct_index, Some(3));
        assert!(res.confidence >= 0.95);
    }

    #[test]
    fn parses_horizontal_two_row_answer_table() {
        let input = r#"
Câu 1: Câu hỏi một?
A. a   B. b   C. c   D. d
Câu 2: Câu hỏi hai?
A. a   B. b   C. c   D. d
Câu 3: Câu hỏi ba?
A. a   B. b   C. c   D. d

ĐÁP ÁN
| 1 | 2 | 3 |
|---|---|---|
| C | A | D |
"#;
        let res = parse_exam(input);
        assert_eq!(res.questions.len(), 3);
        assert_eq!(res.questions[0].correct_index, Some(2));
        assert_eq!(res.questions[1].correct_index, Some(0));
        assert_eq!(res.questions[2].correct_index, Some(3));
        assert_eq!(res.detected_answer_key_count, 3);
    }

    #[test]
    fn handles_numbered_substatements_inside_named_question() {
        let input = r#"
Câu 1: Cho các phát biểu sau:
1. Mặt trời mọc hướng Đông.
2. Trái đất quay quanh Mặt trời.
3. Nước đóng băng ở 50 độ C.
Số phát biểu đúng là:
A. 1
B. 2
C. 3
D. 0
Đáp án: B
"#;
        let res = parse_exam(input);
        assert_eq!(res.questions.len(), 1);
        assert!(res.questions[0].content.contains("1. Mặt trời"));
        assert!(res.questions[0].content.contains("3. Nước đóng băng"));
        assert_eq!(res.questions[0].options.len(), 4);
        assert_eq!(res.questions[0].correct_index, Some(1));
    }

    #[test]
    fn handles_all_bold_options_without_false_positive() {
        let input = r#"
Câu 1: [VDC] Tính tích phân $\int_0^1 x^2 dx$:
**A.** 1/2
**B.** 1/3
**C.** 1/4
**D.** 1
Đáp án: B
"#;
        let res = parse_exam(input);
        assert_eq!(res.questions.len(), 1);
        assert_eq!(res.questions[0].correct_index, Some(1));
        assert_eq!(res.questions[0].difficulty, "hard");
    }

    #[test]
    fn handles_empty_or_unstructured_input_gracefully() {
        let empty = parse_exam("   \n\t  ");
        assert_eq!(empty.questions.len(), 0);
        assert_eq!(empty.confidence, 0.0);
        assert!(!empty.warnings.is_empty());

        let garbage = parse_exam("Đây là một đoạn văn bình thường không có câu hỏi nào.");
        assert_eq!(garbage.questions.len(), 0);
        assert_eq!(garbage.confidence, 0.0);
    }

    #[test]
    fn parses_trailing_explanation_section() {
        let input = r#"
Câu 1: 5 * 5 = ?
A. 10   B. 20   C. 25   D. 30

BẢNG ĐÁP ÁN
1.C

HƯỚNG DẪN GIẢI
Câu 1: Ta có 5 nhân 5 bằng 25.
"#;
        let res = parse_exam(input);
        assert_eq!(res.questions.len(), 1);
        assert_eq!(res.questions[0].correct_index, Some(2));
        assert_eq!(res.questions[0].explanation, "Ta có 5 nhân 5 bằng 25.");
    }
}
