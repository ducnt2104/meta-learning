use crate::codec::fold_vietnamese;
use crate::docx::{DocxElement, DocxExtractResult, DocxMediaAsset, DocxRun};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::LazyLock;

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

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AstPartCounts {
    pub part_i: usize,
    pub part_ii: usize,
    pub part_iii: usize,
    pub part_iv: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AstBloomDistribution {
    pub remember: usize,
    pub understand: usize,
    pub apply: usize,
    pub high_apply: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AstStructureSummary {
    pub total_questions: usize,
    pub part_counts: AstPartCounts,
    pub bloom_distribution: AstBloomDistribution,
    pub detected_topics: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AstExamMetadata {
    pub title: String,
    pub organization: String,
    pub school_year: String,
    pub exam_session: String,
    pub subject: String,
    pub grade: String,
    pub original_code: String,
    pub duration_minutes: Option<u32>,
    pub total_score: f64,
    pub section_scores: BTreeMap<String, f64>,
    pub structure_summary: AstStructureSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AstReadingPassage {
    pub id: String,
    pub title: String,
    pub content: String,
    #[serde(default)]
    pub media_urls: Vec<String>,
    #[serde(default)]
    pub question_indices: Vec<usize>,
    pub start_question: usize,
    pub end_question: usize,
    pub source_line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AstTrueFalseItem {
    pub id: String,
    pub content: String,
    pub is_true: bool,
    #[serde(default)]
    pub answer_detected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AstRubricCriterion {
    pub description: String,
    pub max_score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AstQuestion {
    pub id: String,
    pub number: usize,
    pub section: String,       // PART_I | PART_II | PART_III | PART_IV
    pub question_type: String, // MCQ_SINGLE | TRUE_FALSE_GROUP | SHORT_ANSWER | ESSAY
    pub content: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub correct_index: Option<usize>,
    #[serde(default)]
    pub true_false_items: Vec<AstTrueFalseItem>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tf_scoring_tiers_pct: Option<[u8; 5]>,
    #[serde(default)]
    pub accepted_answers: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub numeric_tolerance: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sample_answer: Option<String>,
    #[serde(default)]
    pub rubric_criteria: Vec<AstRubricCriterion>,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default)]
    pub difficulty: String,
    #[serde(default)]
    pub cognitive_level: String, // REMEMBER | UNDERSTAND | APPLY | HIGH_APPLY
    #[serde(default)]
    pub points: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub passage_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    #[serde(default)]
    pub media_urls: Vec<String>,
    pub confidence: String, // "green" | "yellow"
    pub confidence_score: f32,
    #[serde(default)]
    pub review_reasons: Vec<String>,
    pub source_line: usize,
    pub source_snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParseExamAstResult {
    pub metadata: AstExamMetadata,
    pub passages: Vec<AstReadingPassage>,
    pub questions: Vec<AstQuestion>,
    pub media: Vec<DocxMediaAsset>,
    pub confidence: f32,
    pub green_count: usize,
    pub yellow_count: usize,
    pub detected_answer_key_count: usize,
    pub warnings: Vec<String>,
    pub elapsed_us: u64,
    pub source_kind: String,
}

// ============================================================================
// Precompiled Regexes (zero runtime compilation overhead)
// ============================================================================

static RE_ORG: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^(?:SỞ\s+(?:GIÁO\s+DỤC|GD\s*[&và]\s*ĐT)|BỘ\s+GIÁO\s+DỤC|PHÒNG\s+(?:GIÁO\s+DỤC|GD\s*[&và]\s*ĐT)|TRƯỜNG\s+(?:THPT|THCS|TIỂU\s+HỌC|ĐẠI\s+HỌC|PHỔ\s+THÔNG)|UBND\s+)")
        .expect("re_org")
});
static RE_SESSION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^(?:KỲ\s+THI|ĐỀ\s+(?:THI|KIỂM\s+TRA)|BÀI\s+KIỂM\s+TRA|KHẢO\s+SÁT\s+CHẤT\s+LƯỢNG)")
        .expect("re_session")
});
static RE_SCHOOL_YEAR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:NĂM\s+HỌC|NIÊN\s+KHÓA)\s*[:\-]?\s*(\d{4}\s*[-–—/]\s*\d{4}|\d{4})")
        .expect("re_year")
});
static RE_SUBJECT_HDR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:MÔN\s*(?:THI|HỌC)?|BÀI\s+THI\s+MÔN)\s*[:\-]\s*([^|\n\r;()]+)")
        .expect("re_subj")
});
static RE_GRADE_HDR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:KHỐI|LỚP)\s*[:\-]?\s*(\d{1,2}[A-Z]?)\b").expect("re_grade")
});
static RE_EXAM_CODE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)MÃ\s+ĐỀ(?:\s+THI)?\s*[:\-]?\s*([A-Z0-9\-]{2,16})").expect("re_code")
});
static RE_DURATION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)THỜI\s+GIAN(?:\s+LÀM\s+BÀI)?\s*[:\-]?\s*(\d{1,3})\s*(?:phút|phut|min)")
        .expect("re_dur")
});
static RE_TOTAL_SCORE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:TỔNG\s+ĐIỂM|THANG\s+ĐIỂM)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)")
        .expect("re_tscore")
});

static RE_PASSAGE_VN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:đọc\s+(?:đoạn\s+văn|văn\s+bản|bài\s+đọc|ngữ\s+liệu)|dựa\s+vào\s+(?:thông\s+tin|đoạn\s+văn|dữ\s+kiện))[^0-9]{0,80}(?:từ\s+)?(?:câu|câu\s+hỏi)\s*(\d{1,3})\s*(?:đến|tới|[-–—])\s*(?:câu\s*)?(\d{1,3})",
    )
    .expect("re_pass_vn")
});
static RE_PASSAGE_EN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:read\s+the\s+following\s+(?:passage|text|announcement|leaflet)|questions?\s+(\d{1,3})\s*(?:to|[-–—])\s*(\d{1,3})\s+refer)[^0-9]{0,100}(?:questions?\s*(\d{1,3})\s*(?:to|[-–—])\s*(\d{1,3}))?",
    )
    .expect("re_pass_en")
});

static RE_Q_HEAD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^[\s#>\-*_]*(?:<u>)?(?:Câu|Cau|Bài|Bai|Question)\s*(\d{1,4})(?:\s*(?:</u>|\*\*|\*)*)\s*(?:[:.)\-–—]\s*(.*)|(\(.*))$",
    )
    .expect("re_qhead")
});
static RE_NUM_Q: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\s*(?:\*\*)?(\d{1,3})(?:\*\*)?\s*[.)]\s+(.+)$").expect("re_nq"));

static RE_OPT_TOKEN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?:^|[\s\t;|]+)(?P<prefix>(?:\[\s*[xX]\s*\]\s*)?(?:<u>\s*)?(?:\*\*\s*)?(?:\*\s*)?(?:\[\s*[xX]\s*\]\s*)?)(?P<letter>[A-E])(?P<delim>[.)])(?P<suffix>\s*</u>|\s*\*\*)?(?:\s+|$)",
    )
    .expect("re_opt")
});
static RE_TF_LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\s*(?P<prefix>(?:\[\s*[xX]\s*\]\s*)?(?:<u>\s*)?(?:\*\*\s*)?(?:\*\s*)?)?(?P<letter>[a-d])(?P<delim>[.)])\s*(?P<body>.+)$")
        .expect("re_tf")
});
static RE_TF_TRAILING_MARK: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)[\s\-–—]*(?:\(\s*(đúng|đ|true|t|sai|s|false|f)\s*\)|\[\s*(đúng|đ|true|t|sai|s|false|f)\s*\]|\s*[:\-–—]\s*(đúng|sai|true|false))\s*\.?\s*$")
        .expect("re_tf_mark")
});

static RE_INLINE_CORRECT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:\(\s*(?:đáp\s+án\s+đúng|đúng|correct)\s*\)|\[\s*(?:đáp\s+án\s+đúng|đúng|correct|x)\s*\]|[✓✔])")
        .expect("re_icor")
});
static RE_INLINE_ANS_LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^[\s>*_\-=⇒]*(?:=>\s*)?(?:Đáp\s+án(?:\s+đúng)?|Dap\s+an(?:\s+dung)?|ĐA|Answer|Chọn(?:\s+đáp\s+án)?)\s*(?:\*\*|\*)*\s*[:：\-]?\s*(.+)$")
        .expect("re_ians")
});
static RE_EXPL_LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^[\s#>*_]*(?:Lời\s+giải(?:\s+chi\s+tiết)?|Loi\s+giai(?:\s+chi\s+tiet)?|Giải\s+thích|Hướng\s+dẫn(?:\s+giải)?|HDG?|Giải)\s*(?:\*\*|\*)*\s*[:：\-–—.]\s*(.*)$")
        .expect("re_expl")
});
static RE_ANS_TABLE_HDR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^[\s#=*_\-–—]*(?:(?:PHẦN|MỤC)\s+)?(?:BẢNG\s+ĐÁP\s+ÁN|BANG\s+DAP\s+AN|ĐÁP\s+ÁN(?:\s+CHÍNH\s+THỨC|\s+THAM\s+KHẢO|\s+CHI\s+TIẾT|\s+ĐỀ\s+THI)?|ANSWER\s+KEY)[\s:：#=*_\-–—]*$")
        .expect("re_ath")
});
static RE_EXPL_SEC_HDR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^[\s#=*_\-–—]*(?:(?:PHẦN|MỤC)\s+)?(?:HƯỚNG\s+DẪN\s+GIẢI(?:\s+CHI\s+TIẾT)?|LỜI\s+GIẢI(?:\s+CHI\s+TIẾT)?|ĐÁP\s+ÁN\s+(?:VÀ|&)\s+(?:LỜI\s+GIẢI|HƯỚNG\s+DẪN\s+GIẢI))[\s:：#=*_\-–—]*$")
        .expect("re_esh")
});

static RE_POINTS_PAREN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)\(\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|diem|đ|pts?)\s*\)").expect("re_pts")
});
static RE_RUBRIC_BULLET: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^[\s\-•+*]+(?:(\d+(?:[.,]\d+)?)\s*(?:điểm|diem|đ)\s*[:\-–—]\s*(.+)|(.+?)\s*[:\-–—\(]\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|diem|đ)\)?)")
        .expect("re_rubric")
});

static RE_KEY_P1: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:câu\s*)?(\d{1,3})\s*(?:[\.\-:：|)\]]|\s)\s*([A-E])(?:$|[\s.,;|)\]\-])")
        .expect("re_kp1")
});
static RE_KEY_P2_PAIR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:câu\s*)?(\d{1,3})\s*([a-d])\s*[\.\-:：)\]]?\s*(đúng|đ|true|t|sai|s|false|f)(?:$|[\s.,;|)\]\-])")
        .expect("re_kp2p")
});
static RE_KEY_P2_SEQ: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:câu\s*)?(\d{1,3})\s*[\.\-:：|]\s*([ĐDSSTFđdstf])\s*[\-,;/\s]\s*([ĐDSSTFđdstf])\s*[\-,;/\s]\s*([ĐDSSTFđdstf])\s*[\-,;/\s]\s*([ĐDSSTFđdstf])")
        .expect("re_kp2s")
});
static RE_KEY_P3: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:câu\s*)?(\d{1,3})\s*[:\-|]\s*([+\-−]?\d+(?:[.,]\d+)?)")
        .expect("re_kp3")
});

static RE_BLOOM_REM: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:\[|\()\s*(?:nb|nhận\s*biết|nhan\s*biet|dễ|easy)\s*(?:\]|\))")
        .expect("re_brem")
});
static RE_BLOOM_UND: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:\[|\()\s*(?:th|thông\s*hiểu|thong\s*hieu|tb|trung\s*bình|medium)\s*(?:\]|\))")
        .expect("re_bund")
});
static RE_BLOOM_APP: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:\[|\()\s*(?:vd|vận\s*dụng|van\s*dung)\s*(?:\]|\))").expect("re_bapp")
});
static RE_BLOOM_HAPP: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:\[|\()\s*(?:vdc|vận\s*dụng\s*cao|van\s*dung\s*cao|khó|hard)\s*(?:\]|\))")
        .expect("re_bhapp")
});
static RE_OCR_NOISE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:\u{FFFD}|[|~^]{3,}|[bcdfghjklmnpqrstvwxz]{7,})").expect("re_noise")
});

// ============================================================================
// Unified Source Element Abstraction (Plain Text OR Rich DOCX)
// ============================================================================

#[derive(Debug, Clone)]
enum SrcNode {
    Line {
        line_no: usize,
        text: String,
        runs: Vec<DocxRun>,
        media_urls: Vec<String>,
    },
    Table {
        rows: Vec<Vec<String>>,
        markdown: String,
    },
}

#[derive(Debug, Clone, Default)]
struct StyleSignal {
    red: bool,
    highlight: bool,
    underline: bool,
    bold: bool,
}

impl StyleSignal {
    fn merge(&mut self, other: &StyleSignal) {
        self.red |= other.red;
        self.highlight |= other.highlight;
        self.underline |= other.underline;
        self.bold |= other.bold;
    }
}

fn style_in_byte_range(runs: &[DocxRun], start_b: usize, end_b: usize) -> StyleSignal {
    let mut sig = StyleSignal::default();
    if runs.is_empty() {
        return sig;
    }
    let mut pos = 0usize;
    for r in runs {
        let s = pos;
        let e = pos + r.text.len();
        pos = e;
        if e <= start_b || s >= end_b {
            continue;
        }
        if !r.text.trim().is_empty() {
            sig.red |= r.red;
            sig.highlight |= r.highlight;
            sig.underline |= r.underline;
            sig.bold |= r.bold;
        }
    }
    sig
}

fn detect_section_header(line: &str) -> Option<&'static str> {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 160 {
        return None;
    }
    let first = trimmed.chars().next().unwrap_or(' ');
    if !matches!(
        first,
        'P' | 'p' | 'T' | 't' | '[' | '#' | '*' | 'I' | 'i'
    ) {
        return None;
    }
    let f = fold_vietnamese(trimmed);
    let clean = f.trim_matches(|c: char| !c.is_alphanumeric() && !c.is_whitespace());
    if clean.starts_with("phan iv")
        || clean.starts_with("phan 4")
        || ((clean.contains("phan iv") || clean.contains("phan 4")) && clean.contains("tu luan"))
        || (clean.starts_with("tu luan") && clean.len() < 40)
    {
        return Some("PART_IV");
    }
    if clean.starts_with("phan iii")
        || clean.starts_with("phan 3")
        || ((clean.contains("phan iii") || clean.contains("phan 3"))
            && clean.contains("tra loi ngan"))
        || (clean.contains("trac nghiem tra loi ngan") && clean.len() < 120)
    {
        return Some("PART_III");
    }
    if clean.starts_with("phan ii")
        || clean.starts_with("phan 2")
        || ((clean.contains("phan ii") || clean.contains("phan 2")) && clean.contains("dung sai"))
        || (clean.contains("trac nghiem dung sai") && clean.len() < 120)
    {
        return Some("PART_II");
    }
    if clean.starts_with("phan i")
        || clean.starts_with("phan 1")
        || (clean.contains("trac nghiem nhieu") && clean.len() < 130)
    {
        return Some("PART_I");
    }
    None
}

fn letter_idx(ch: char) -> Option<usize> {
    match ch.to_ascii_uppercase() {
        'A' => Some(0),
        'B' => Some(1),
        'C' => Some(2),
        'D' => Some(3),
        'E' => Some(4),
        _ => None,
    }
}

fn parse_bool_word(s: &str) -> Option<bool> {
    match fold_vietnamese(s.trim()).as_str() {
        "dung" | "d" | "true" | "t" => Some(true),
        "sai" | "s" | "false" | "f" => Some(false),
        _ => None,
    }
}

fn clean_opt_text(raw: &str) -> (String, bool, bool, bool) {
    let mut s = raw.trim().to_string();
    let explicit_text = RE_INLINE_CORRECT.is_match(&s);
    if explicit_text {
        s = RE_INLINE_CORRECT.replace_all(&s, " ").to_string();
    }
    let lower = s.to_ascii_lowercase();
    let has_u = lower.contains("<u>") && lower.contains("</u>");
    s = s
        .replace("<u>", "")
        .replace("</u>", "")
        .replace("<U>", "")
        .replace("</U>", "");
    let t = s.trim();
    let has_bold = t.starts_with("**") && t.ends_with("**") && t.len() > 4;
    let mut trimmed = t;
    if trimmed.starts_with("**") {
        trimmed = &trimmed[2..];
    }
    if trimmed.ends_with("**") {
        trimmed = &trimmed[..trimmed.len() - 2];
    }
    let cleaned = trimmed
        .trim()
        .trim_end_matches(';')
        .trim_end_matches('|')
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    (cleaned, explicit_text, has_u, has_bold)
}

fn infer_topic(content: &str, explanation: &str) -> String {
    let text = fold_vietnamese(&format!("{content} {explanation}"));
    let table: &[(&str, &[&str])] = &[
        ("Giải tích", &["dao ham", "tich phan", "nguyen ham", "gioi han", "ham so", "cuc tri", "tiem can", "logarit", "lim"]),
        ("Hình học", &["tam giac", "duong tron", "hinh chop", "hinh tru", "hinh cau", "lang tru", "vecto", "vector", "oxyz", "dien tich", "the tich", "toa do"]),
        ("Đại số", &["phuong trinh", "bat phuong trinh", "nghiem", "do thi", "da thuc", "parabol", "to hop", "xac suat", "day so", "cap so", "so phuc"]),
        ("Vật lí", &["dinh luat ohm", "dien tro", "cuong do dong dien", "hieu dien the", "van toc", "gia toc", "con lac", "song co", "anh sang", "quang hoc", "nhiet luong", "tu truong", "photon"]),
        ("Hóa học", &["mol", "phan ung", "dung dich", "axit", "bazo", "muoi", "oxi hoa", "este", "polime", "kim loai", "nong do", "hoa tri"]),
        ("Sinh học", &["adn", "arn", "protein", "te bao", "nhiem sac the", "gen", "di truyen", "quang hop", "ho hap", "he sinh thai", "tien hoa"]),
        ("Tin học", &["thuat toan", "lap trinh", "mang", "cay nhi phan", "do phuc tap", "sql", "cpu", "ram", "python", "c++", "html"]),
        ("Tiếng Anh", &["choose the best", "mark the letter", "closest in meaning", "opposite in meaning", "passage", "grammar", "synonym"]),
        ("Lịch sử", &["chien tranh", "khoi nghia", "cach mang", "hiep dinh", "dai hoi", "phong trao"]),
        ("Địa lí", &["khi hau", "dong bang", "song ngoi", "dan cu", "kinh te", "bien dong", "vi tuyen"]),
        ("Ngữ văn", &["tac gia", "tac pham", "bien phap tu tu", "an du", "hoan du", "nhan vat", "doc hieu"]),
    ];
    for (tag, kws) in table {
        if kws.iter().any(|kw| text.contains(kw)) {
            return (*tag).to_string();
        }
    }
    "Tổng hợp".to_string()
}

fn infer_bloom_and_difficulty(content: &str, explanation: &str) -> (String, String) {
    let combined = format!("{content} {explanation}");
    if RE_BLOOM_HAPP.is_match(&combined) {
        return ("HIGH_APPLY".to_string(), "hard".to_string());
    }
    if RE_BLOOM_APP.is_match(&combined) {
        return ("APPLY".to_string(), "medium".to_string());
    }
    if RE_BLOOM_UND.is_match(&combined) {
        return ("UNDERSTAND".to_string(), "medium".to_string());
    }
    if RE_BLOOM_REM.is_match(&combined) {
        return ("REMEMBER".to_string(), "easy".to_string());
    }
    let f = fold_vietnamese(content);
    let high_kw = ["gia tri lon nhat", "gia tri nho nhat", "co bao nhieu gia tri", "chung minh", "toi uu", "tham so m"];
    let apply_kw = ["tich phan", "dao ham", "cuc tri", "xac suat", "he phuong trinh", "oxyz", "tinh gia tri", "tim x"];
    let und_kw = ["phuong trinh", "ham so", "do thi", "phat bieu nao", "menh de nao", "nguyen nhan", "giai thich"];
    if high_kw.iter().any(|k| f.contains(k)) || content.len() > 300 {
        ("HIGH_APPLY".to_string(), "hard".to_string())
    } else if apply_kw.iter().any(|k| f.contains(k)) || content.contains('$') {
        ("APPLY".to_string(), "medium".to_string())
    } else if und_kw.iter().any(|k| f.contains(k)) || content.len() > 110 {
        ("UNDERSTAND".to_string(), "medium".to_string())
    } else {
        ("REMEMBER".to_string(), "easy".to_string())
    }
}

#[derive(Default)]
struct AnswerKeyMaps {
    p1: HashMap<usize, usize>,
    p2: HashMap<(usize, String), bool>,
    p3: HashMap<usize, String>,
    total_entries: usize,
}

fn parse_answer_key_line(line: &str, cur_sec: &mut String, out: &mut AnswerKeyMaps) {
    if let Some(sec) = detect_section_header(line) {
        *cur_sec = sec.to_string();
        return;
    }
    // Check Part II compact `1. Đ - S - Đ - S`
    for cap in RE_KEY_P2_SEQ.captures_iter(line) {
        if let Ok(qnum) = cap[1].parse::<usize>() {
            for (idx, sub) in ["a", "b", "c", "d"].iter().enumerate() {
                if let Some(b) = parse_bool_word(&cap[2 + idx]) {
                    out.p2.insert((qnum, (*sub).to_string()), b);
                    out.total_entries += 1;
                }
            }
        }
    }
    // Check Part II `1a-Đ 1b-S`
    for cap in RE_KEY_P2_PAIR.captures_iter(line) {
        if let Ok(qnum) = cap[1].parse::<usize>() {
            if let Some(b) = parse_bool_word(&cap[3]) {
                out.p2.insert((qnum, cap[2].to_ascii_lowercase()), b);
                out.total_entries += 1;
            }
        }
    }
    if cur_sec == "PART_III" {
        for cap in RE_KEY_P3.captures_iter(line) {
            if let Ok(qnum) = cap[1].parse::<usize>() {
                out.p3.insert(qnum, cap[2].trim().to_string());
                out.total_entries += 1;
            }
        }
        return;
    }
    if cur_sec != "PART_II" {
        for cap in RE_KEY_P1.captures_iter(line) {
            if let (Ok(qnum), Some(ch)) = (cap[1].parse::<usize>(), cap[2].chars().next()) {
                if let Some(idx) = letter_idx(ch) {
                    out.p1.insert(qnum, idx);
                    out.total_entries += 1;
                }
            }
        }
    }
}

fn table_looks_like_answer_key(rows: &[Vec<String>]) -> bool {
    if rows.is_empty() {
        return false;
    }
    let first = fold_vietnamese(&rows[0].join(" "));
    if first.contains("dap an") || first.contains("bang dap an") || first.contains("answer key") {
        return true;
    }
    if rows.len() >= 2 {
        let nums = rows[0]
            .iter()
            .filter(|c| c.trim().parse::<usize>().is_ok())
            .count();
        let anss = rows[1]
            .iter()
            .filter(|c| {
                let t = c.trim();
                (t.len() == 1 && t.chars().next().and_then(letter_idx).is_some())
                    || t.replace([',', '.', '-', '+'], "").chars().all(|ch| ch.is_ascii_digit())
            })
            .count();
        return nums >= 2 && anss >= 2;
    }
    false
}

fn parse_answer_key_table(rows: &[Vec<String>], out: &mut AnswerKeyMaps) {
    // 1. Horizontal pairs of rows (Row i = question numbers, Row i+1 = answers)
    let mut r = 0usize;
    while r + 1 < rows.len() {
        let nums: Vec<(usize, usize)> = rows[r]
            .iter()
            .enumerate()
            .filter_map(|(ci, c)| {
                let cleaned = c
                    .trim()
                    .trim_start_matches(|ch: char| !ch.is_ascii_digit());
                cleaned.parse::<usize>().ok().map(|n| (ci, n))
            })
            .collect();
        if nums.len() >= 2 {
            let next_row = &rows[r + 1];
            let mut matched = 0usize;
            for &(ci, qnum) in &nums {
                if let Some(cell) = next_row.get(ci).map(|s| s.trim()).filter(|s| !s.is_empty()) {
                    if cell.len() == 1 {
                        if let Some(idx) = cell.chars().next().and_then(letter_idx) {
                            out.p1.insert(qnum, idx);
                            out.total_entries += 1;
                            matched += 1;
                            continue;
                        }
                    }
                    let mut sec = "PART_II".to_string();
                    let before = out.total_entries;
                    parse_answer_key_line(&format!("{qnum}: {cell}"), &mut sec, out);
                    if out.total_entries > before {
                        matched += 1;
                    } else if cell
                        .replace([',', '.', '-', '+', '−'], "")
                        .chars()
                        .all(|ch| ch.is_ascii_digit())
                    {
                        out.p3.insert(qnum, cell.to_string());
                        out.total_entries += 1;
                        matched += 1;
                    }
                }
            }
            if matched >= 2 {
                r += 2;
                continue;
            }
        }
        // Fallback: parse row text inline
        let joined = rows[r].join(" ");
        let mut sec = "PART_I".to_string();
        parse_answer_key_line(&joined, &mut sec, out);
        r += 1;
    }
    if r < rows.len() {
        let joined = rows[r].join(" ");
        let mut sec = "PART_I".to_string();
        parse_answer_key_line(&joined, &mut sec, out);
    }
}

fn parse_metadata_from_header(lines: &[&str], meta: &mut AstExamMetadata) {
    for &raw in lines {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        // Explicit @DIRECTIVE: value support
        if let Some(rest) = line.strip_prefix('@') {
            if let Some((k, v)) = rest.split_once(':') {
                let key = k.trim().to_ascii_uppercase();
                let val = v.trim();
                match key.as_str() {
                    "TITLE" | "TIEU_DE" => meta.title = val.to_string(),
                    "ORG" | "ORGANIZATION" | "DON_VI" | "TRUONG" => meta.organization = val.to_string(),
                    "YEAR" | "NAM_HOC" | "SCHOOL_YEAR" => meta.school_year = val.to_string(),
                    "SUBJECT" | "MON" | "MON_HOC" => meta.subject = val.to_string(),
                    "GRADE" | "LOP" | "KHOI" => meta.grade = val.to_string(),
                    "CODE" | "MA_DE" => meta.original_code = val.to_string(),
                    "DURATION" | "THOI_GIAN" => {
                        let d: String = val.chars().take_while(|c| c.is_ascii_digit()).collect();
                        if let Ok(m) = d.parse::<u32>() {
                            meta.duration_minutes = Some(m.min(600));
                        }
                    }
                    _ => {}
                }
                continue;
            }
        }
        if meta.organization.is_empty() && RE_ORG.is_match(line) {
            meta.organization = line.to_string();
        }
        if meta.exam_session.is_empty() && RE_SESSION.is_match(line) {
            meta.exam_session = line.to_string();
            if meta.title.is_empty() {
                meta.title = line.to_string();
            }
        }
        if meta.school_year.is_empty() {
            if let Some(cap) = RE_SCHOOL_YEAR.captures(line) {
                meta.school_year = cap[1].replace(' ', "");
            }
        }
        if meta.subject.is_empty() {
            if let Some(cap) = RE_SUBJECT_HDR.captures(line) {
                meta.subject = cap[1].trim().trim_end_matches('.').to_string();
            }
        }
        if meta.grade.is_empty() {
            if let Some(cap) = RE_GRADE_HDR.captures(line) {
                meta.grade = cap[1].trim().to_string();
            }
        }
        if meta.original_code.is_empty() {
            if let Some(cap) = RE_EXAM_CODE.captures(line) {
                meta.original_code = cap[1].trim().to_string();
            }
        }
        if meta.duration_minutes.is_none() {
            if let Some(cap) = RE_DURATION.captures(line) {
                if let Ok(m) = cap[1].parse::<u32>() {
                    meta.duration_minutes = Some(m.min(600));
                }
            }
        }
        if let Some(cap) = RE_TOTAL_SCORE.captures(line) {
            if let Ok(sc) = cap[1].replace(',', ".").parse::<f64>() {
                if sc > 0.0 && sc <= 1000.0 {
                    meta.total_score = sc;
                }
            }
        }
    }
    if meta.title.is_empty() {
        if !meta.exam_session.is_empty() {
            meta.title = meta.exam_session.clone();
        } else if let Some(first) = lines.iter().find(|l| !l.trim().is_empty()) {
            meta.title = first.trim().chars().take(120).collect();
        }
    }
}

fn normalize_numeric_variants(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    for piece in raw.split([';', '|']) {
        let cleaned = piece
            .trim()
            .replace(['−', '–'], "-")
            .replace(' ', "");
        if cleaned.is_empty() {
            continue;
        }
        let dot = cleaned.replace(',', ".");
        if !out.contains(&dot) {
            out.push(dot.clone());
        }
        let comma = dot.replace('.', ",");
        if comma != dot && !out.contains(&comma) {
            out.push(comma);
        }
    }
    out
}

fn check_passage_header(line: &str) -> Option<(usize, usize)> {
    // Fast guard: skip non-passage lines in O(1) before running Unicode regex
    let b = line.as_bytes();
    if b.len() < 12 || !b.iter().any(|c| c.is_ascii_digit()) {
        return None;
    }
    if !(line.contains("câu")
        || line.contains("Câu")
        || line.contains("CÂU")
        || line.contains("question")
        || line.contains("Question")
        || line.contains("QUESTION")
        || line.contains("passage")
        || line.contains("Passage"))
    {
        return None;
    }
    if let Some(cap) = RE_PASSAGE_VN.captures(line) {
        if let (Ok(s), Ok(e)) = (cap[1].parse::<usize>(), cap[2].parse::<usize>()) {
            if s > 0 && e >= s && e - s <= 40 {
                return Some((s, e));
            }
        }
    }
    if let Some(cap) = RE_PASSAGE_EN.captures(line) {
        let pair = cap
            .get(1)
            .zip(cap.get(2))
            .or_else(|| cap.get(3).zip(cap.get(4)));
        if let Some((m1, m2)) = pair {
            if let (Ok(s), Ok(e)) = (m1.as_str().parse::<usize>(), m2.as_str().parse::<usize>()) {
                if s > 0 && e >= s && e - s <= 40 {
                    return Some((s, e));
                }
            }
        }
    }
    None
}

struct DraftQuestion {
    number: usize,
    section: String,
    source_line: usize,
    stem_lines: Vec<String>,
    options: Vec<(String, bool, StyleSignal)>, // (text, explicit_text_mark, style_signal)
    tf_items: Vec<(String, String, Option<bool>, StyleSignal)>, // (id, content, explicit_bool, style)
    short_ans: Option<String>,
    mcq_ans: Option<usize>,
    explanation_lines: Vec<String>,
    rubric_criteria: Vec<AstRubricCriterion>,
    points: Option<f64>,
    media_urls: Vec<String>,
    in_explanation: bool,
    in_options: bool,
}

/// Full Exam AST Parser (< 20ms target on 50-question GDPT 2018 exams).
/// Accepts either plain/OCR text OR JSON output of `extract_docx_local`.
pub fn parse_exam_ast_impl(input: &str) -> ParseExamAstResult {
    let t0 = now_us();
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return ParseExamAstResult {
            metadata: AstExamMetadata::default(),
            passages: Vec::new(),
            questions: Vec::new(),
            media: Vec::new(),
            confidence: 0.0,
            green_count: 0,
            yellow_count: 0,
            detected_answer_key_count: 0,
            warnings: vec!["Nội dung đề thi trống.".to_string()],
            elapsed_us: (now_us() - t0).max(0.0).round() as u64,
            source_kind: "empty".to_string(),
        };
    }

    // 1. Decode input into unified SrcNode stream
    let (nodes, media, source_kind) =
        if trimmed.starts_with('{') && trimmed.contains("\"docx_extract_v1\"") {
            if let Ok(docx) = serde_json::from_str::<DocxExtractResult>(trimmed) {
                let rel_to_url: HashMap<&str, String> = docx
                    .media
                    .iter()
                    .map(|m| (m.rel_id.as_str(), m.data_url.clone()))
                    .collect();
                let mut ns = Vec::with_capacity(docx.elements.len());
                for elem in &docx.elements {
                    match elem {
                        DocxElement::Paragraph {
                            index,
                            text,
                            runs,
                            media_rel_ids,
                        } => {
                            let murls = media_rel_ids
                                .iter()
                                .filter_map(|r| rel_to_url.get(r.as_str()).cloned())
                                .collect();
                            ns.push(SrcNode::Line {
                                line_no: *index + 1,
                                text: text.clone(),
                                runs: runs.clone(),
                                media_urls: murls,
                            });
                        }
                        DocxElement::Table {
                            rows,
                            markdown,
                            ..
                        } => {
                            ns.push(SrcNode::Table {
                                rows: rows.clone(),
                                markdown: markdown.clone(),
                            });
                        }
                    }
                }
                (ns, docx.media, "docx_local".to_string())
            } else {
                (plain_text_to_nodes(trimmed), Vec::new(), "plain_text".to_string())
            }
        } else {
            (plain_text_to_nodes(trimmed), Vec::new(), "plain_text".to_string())
        };

    // Check if named question headers exist (Câu 1 / Bài 1 / Question 1)
    let has_named_q = nodes.iter().any(|n| match n {
        SrcNode::Line { text, .. } => RE_Q_HEAD.is_match(text),
        _ => false,
    });

    let mut metadata = AstExamMetadata {
        total_score: 10.0,
        ..AstExamMetadata::default()
    };
    let mut header_lines: Vec<String> = Vec::new();
    let mut passages: Vec<AstReadingPassage> = Vec::new();
    let mut active_passage: Option<AstReadingPassage> = None;

    let mut drafts: Vec<DraftQuestion> = Vec::new();
    let mut current: Option<DraftQuestion> = None;
    let mut current_sec = "PART_I".to_string();
    let mut seen_first_question = false;

    let mut mode = 0u8; // 0 = main, 1 = trailing answer key, 2 = trailing explanations
    let mut ans_sec = "PART_I".to_string();
    let mut key_maps = AnswerKeyMaps::default();
    let mut expl_map: HashMap<usize, String> = HashMap::new();
    let mut cur_expl_qnum: Option<usize> = None;
    let mut cur_expl_buf: Vec<String> = Vec::new();

    let flush_passage = |active: &mut Option<AstReadingPassage>, list: &mut Vec<AstReadingPassage>| {
        if let Some(mut p) = active.take() {
            p.content = p.content.trim().to_string();
            if !p.content.is_empty() || !p.media_urls.is_empty() {
                list.push(p);
            }
        }
    };

    for (node_idx, node) in nodes.iter().enumerate() {
        match node {
            SrcNode::Table { rows, markdown } => {
                if mode == 1 || (seen_first_question && table_looks_like_answer_key(rows)) {
                    parse_answer_key_table(rows, &mut key_maps);
                } else if let Some(d) = current.as_mut() {
                    if d.in_explanation {
                        d.explanation_lines.push(markdown.clone());
                    } else {
                        d.stem_lines.push(markdown.clone());
                    }
                } else if let Some(p) = active_passage.as_mut() {
                    if !p.content.is_empty() {
                        p.content.push('\n');
                    }
                    p.content.push_str(markdown);
                }
            }
            SrcNode::Line {
                line_no,
                text,
                runs,
                media_urls,
            } => {
                let t = text.trim();

                // Attach orphan image paragraphs to current question or active passage
                if t.is_empty() {
                    if !media_urls.is_empty() {
                        if let Some(d) = current.as_mut() {
                            d.media_urls.extend(media_urls.clone());
                        } else if let Some(p) = active_passage.as_mut() {
                            p.media_urls.extend(media_urls.clone());
                        }
                    }
                    continue;
                }

                // Trailing Answer Key or Explanation section switches (fast length guard + lookahead)
                if seen_first_question && t.len() <= 96 && RE_ANS_TABLE_HDR.is_match(t) {
                    flush_passage(&mut active_passage, &mut passages);
                    if let Some(d) = current.take() {
                        drafts.push(d);
                    }
                    if let Some(qn) = cur_expl_qnum.take() {
                        let txt = cur_expl_buf.join("\n").trim().to_string();
                        if !txt.is_empty() {
                            expl_map.insert(qn, txt);
                        }
                        cur_expl_buf.clear();
                    }
                    mode = 1;
                    ans_sec = "PART_I".to_string();
                    continue;
                }
                if seen_first_question && t.len() <= 96 && RE_EXPL_SEC_HDR.is_match(t) {
                    // Only treat as trailing explanation section when the very next non-empty line
                    // starts a question (`Câu X:`) or a section header (`PHẦN I`); otherwise let
                    // inline `Lời giải:` stay attached to the current question (e.g. Essay rubric!).
                    let next_is_q_or_sec = nodes[node_idx + 1..]
                        .iter()
                        .find_map(|n| match n {
                            SrcNode::Line { text, .. } => {
                                let s = text.trim();
                                if s.is_empty() { None } else { Some(s) }
                            }
                            _ => None,
                        })
                        .is_some_and(|next| {
                            RE_Q_HEAD.is_match(next) || detect_section_header(next).is_some()
                        });
                    if next_is_q_or_sec {
                        flush_passage(&mut active_passage, &mut passages);
                        if let Some(d) = current.take() {
                            drafts.push(d);
                        }
                        mode = 2;
                        cur_expl_qnum = None;
                        cur_expl_buf.clear();
                        continue;
                    }
                }

                if mode == 1 {
                    parse_answer_key_line(t, &mut ans_sec, &mut key_maps);
                    continue;
                }
                if mode == 2 {
                    if let Some(cap) = RE_Q_HEAD.captures(t) {
                        if let Some(qn) = cur_expl_qnum.take() {
                            let txt = cur_expl_buf.join("\n").trim().to_string();
                            if !txt.is_empty() {
                                expl_map.insert(qn, txt);
                            }
                            cur_expl_buf.clear();
                        }
                        if let Ok(qn) = cap[1].parse::<usize>() {
                            cur_expl_qnum = Some(qn);
                            let rest = cap
                                .get(2)
                                .or_else(|| cap.get(3))
                                .map(|m| m.as_str().trim())
                                .unwrap_or("");
                            if !rest.is_empty() {
                                cur_expl_buf.push(rest.to_string());
                            }
                        }
                    } else if cur_expl_qnum.is_some() {
                        cur_expl_buf.push(t.to_string());
                    }
                    continue;
                }

                // Section header (Phần I / II / III / IV)
                if let Some(sec) = detect_section_header(t) {
                    flush_passage(&mut active_passage, &mut passages);
                    if let Some(d) = current.take() {
                        drafts.push(d);
                    }
                    current_sec = sec.to_string();
                    if let Some(cap) = RE_POINTS_PAREN.captures(t) {
                        if let Ok(pts) = cap[1].replace(',', ".").parse::<f64>() {
                            metadata.section_scores.insert(sec.to_string(), pts);
                        }
                    }
                    continue;
                }

                // Shared Reading Passage start
                if let Some((ps, pe)) = check_passage_header(t) {
                    flush_passage(&mut active_passage, &mut passages);
                    if let Some(d) = current.take() {
                        drafts.push(d);
                    }
                    let pid = format!("p{}", passages.len() + 1);
                    active_passage = Some(AstReadingPassage {
                        id: pid,
                        title: t.to_string(),
                        content: String::new(),
                        media_urls: media_urls.clone(),
                        question_indices: Vec::new(),
                        start_question: ps,
                        end_question: pe,
                        source_line: *line_no,
                    });
                    continue;
                }

                // Question header (`Câu 1:`, `Bài 1:`, `Question 1.`, or bare `1.` when no named headers exist)
                let q_match = RE_Q_HEAD.captures(t).map(|cap| {
                    let num = cap[1].parse::<usize>().unwrap_or(drafts.len() + 1);
                    let rest = cap
                        .get(2)
                        .or_else(|| cap.get(3))
                        .map(|m| m.as_str().trim())
                        .unwrap_or("");
                    (num, rest)
                }).or_else(|| {
                    if !has_named_q && active_passage.is_none() {
                        RE_NUM_Q.captures(t).map(|cap| {
                            let num = cap[1].parse::<usize>().unwrap_or(drafts.len() + 1);
                            let rest = cap.get(2).map_or("", |m| m.as_str()).trim();
                            (num, rest)
                        })
                    } else {
                        None
                    }
                });

                if let Some((qnum, rest)) = q_match {
                    flush_passage(&mut active_passage, &mut passages);
                    if let Some(d) = current.take() {
                        drafts.push(d);
                    }
                    seen_first_question = true;
                    let pts = RE_POINTS_PAREN
                        .captures(rest)
                        .and_then(|c| c[1].replace(',', ".").parse::<f64>().ok());
                    let mut stem_lines = Vec::new();
                    if !rest.is_empty() {
                        stem_lines.push(rest.to_string());
                    }
                    current = Some(DraftQuestion {
                        number: qnum,
                        section: current_sec.clone(),
                        source_line: *line_no,
                        stem_lines,
                        options: Vec::new(),
                        tf_items: Vec::new(),
                        short_ans: None,
                        mcq_ans: None,
                        explanation_lines: Vec::new(),
                        rubric_criteria: Vec::new(),
                        points: pts,
                        media_urls: media_urls.clone(),
                        in_explanation: false,
                        in_options: false,
                    });
                    continue;
                }

                // Accumulate into active reading passage if inside one
                if let Some(p) = active_passage.as_mut() {
                    if !p.content.is_empty() {
                        p.content.push('\n');
                    }
                    p.content.push_str(t);
                    p.media_urls.extend(media_urls.clone());
                    continue;
                }

                // Header metadata lines before the very first question
                if !seen_first_question {
                    header_lines.push(t.to_string());
                    continue;
                }

                // Inside an active question draft
                let Some(d) = current.as_mut() else {
                    continue;
                };
                if !media_urls.is_empty() {
                    d.media_urls.extend(media_urls.clone());
                }

                // Inline explanation marker
                if let Some(cap) = RE_EXPL_LINE.captures(t) {
                    d.in_explanation = true;
                    let rest = cap.get(1).map_or("", |m| m.as_str()).trim();
                    if !rest.is_empty() {
                        d.explanation_lines.push(rest.to_string());
                    }
                    continue;
                }

                // Inline answer marker (`Đáp án: B`, `Đáp án: 12,5`, `Đáp án: a-Đ, b-S...`)
                if let Some(cap) = RE_INLINE_ANS_LINE.captures(t) {
                    let rhs = cap[1].trim();
                    if d.section == "PART_I" {
                        let cleaned = rhs
                            .trim_matches(|c: char| matches!(c, '*' | '<' | '>' | 'u' | '/' | '.' | ')' | ' '));
                        if cleaned.len() == 1 {
                            if let Some(ci) = cleaned.chars().next().and_then(letter_idx) {
                                d.mcq_ans = Some(ci);
                                continue;
                            }
                        }
                    } else if d.section == "PART_III" {
                        d.short_ans = Some(rhs.to_string());
                        continue;
                    } else if d.section == "PART_II" {
                        let mut sec = "PART_II".to_string();
                        parse_answer_key_line(&format!("{}: {rhs}", d.number), &mut sec, &mut key_maps);
                        continue;
                    }
                }

                if d.in_explanation {
                    if d.section == "PART_IV" {
                        if let Some(rcap) = RE_RUBRIC_BULLET.captures(t) {
                            let (pts_s, desc_s) = if let (Some(p), Some(desc)) = (rcap.get(1), rcap.get(2)) {
                                (p.as_str(), desc.as_str())
                            } else if let (Some(desc), Some(p)) = (rcap.get(3), rcap.get(4)) {
                                (p.as_str(), desc.as_str())
                            } else {
                                ("", "")
                            };
                            if let Ok(ms) = pts_s.replace(',', ".").parse::<f64>() {
                                d.rubric_criteria.push(AstRubricCriterion {
                                    description: desc_s.trim().to_string(),
                                    max_score: ms,
                                });
                            }
                        }
                    }
                    d.explanation_lines.push(t.to_string());
                    continue;
                }

                // Part II True/False sub-statements `a)`, `b)`, `c)`, `d)`
                if d.section == "PART_II" || (d.options.is_empty() && RE_TF_LINE.is_match(t)) {
                    if let Some(cap) = RE_TF_LINE.captures(t) {
                        let letter = cap.name("letter").unwrap().as_str().to_ascii_lowercase();
                        let expected_letter = match d.tf_items.len() {
                            0 => "a",
                            1 => "b",
                            2 => "c",
                            3 => "d",
                            _ => "",
                        };
                        if d.section == "PART_II" || letter == expected_letter {
                            let prefix = cap.name("prefix").map_or("", |m| m.as_str());
                            let raw_body = cap.name("body").unwrap().as_str();
                            let mut explicit_bool: Option<bool> = None;
                            let mut body_clean = raw_body.to_string();
                            if let Some(m) = RE_TF_TRAILING_MARK.captures(raw_body) {
                                let w = m
                                    .get(1)
                                    .or_else(|| m.get(2))
                                    .or_else(|| m.get(3))
                                    .map(|x| x.as_str())
                                    .unwrap_or("");
                                explicit_bool = parse_bool_word(w);
                                body_clean = raw_body[..m.get(0).unwrap().start()].trim().to_string();
                            }
                            if explicit_bool.is_none()
                                && (prefix.contains('*')
                                    || prefix.to_ascii_lowercase().contains("[x"))
                            {
                                explicit_bool = Some(true);
                            }
                            let (cleaned_body, text_cor, has_u, has_bold) =
                                clean_opt_text(&body_clean);
                            if explicit_bool.is_none() && text_cor {
                                explicit_bool = Some(true);
                            }
                            let mut sig = style_in_byte_range(runs, 0, text.len());
                            sig.underline |= has_u || prefix.to_ascii_lowercase().contains("<u>");
                            sig.bold |= has_bold || prefix.contains("**");
                            d.section = "PART_II".to_string();
                            d.tf_items.push((letter, cleaned_body, explicit_bool, sig));
                            continue;
                        }
                    }
                }

                // Part I MCQ options (stacked OR inline `A. 1 B. 2 C. 3 D. 4`)
                if d.section == "PART_I" {
                    let expected_next = if d.in_options {
                        Some(d.options.len())
                    } else {
                        None
                    };
                    let mut tokens: Vec<(usize, usize, usize, bool, bool, bool)> = Vec::new();
                    let mut next_needed = expected_next;
                    for cap in RE_OPT_TOKEN.captures_iter(text) {
                        let full = cap.get(0).unwrap();
                        let prefix = cap.name("prefix").map_or("", |m| m.as_str());
                        let ch = cap
                            .name("letter")
                            .unwrap()
                            .as_str()
                            .chars()
                            .next()
                            .unwrap_or('A');
                        let Some(idx) = letter_idx(ch) else { continue };
                        let suffix = cap.name("suffix").map_or("", |m| m.as_str());
                        let ws_off = full.as_str().len() - full.as_str().trim_start().len();
                        let tok_start = full.start() + ws_off;
                        let ok = match next_needed {
                            None => idx == 0,
                            Some(exp) => idx == exp || (tokens.is_empty() && idx == 0),
                        };
                        if ok {
                            next_needed = Some(idx + 1);
                            let explicit = (prefix.contains('*') && !prefix.contains("**"))
                                || prefix.to_ascii_lowercase().contains("[x");
                            let u_flag = prefix.to_ascii_lowercase().contains("<u>")
                                || suffix.to_ascii_lowercase().contains("</u>");
                            let b_flag = prefix.contains("**");
                            tokens.push((tok_start, full.end(), idx, explicit, u_flag, b_flag));
                        }
                    }
                    // Reject single mid-sentence option token
                    if tokens.len() == 1 && tokens[0].0 > 8 {
                        let before = text[..tokens[0].0].trim();
                        if !before.is_empty()
                            && !before
                                .chars()
                                .all(|c| matches!(c, '*' | '[' | ']' | 'x' | 'X' | '<' | '>' | 'u' | '/' | ' '))
                        {
                            tokens.clear();
                        }
                    }

                    if !tokens.is_empty() {
                        let prefix_stem = text[..tokens[0].0].trim();
                        if !prefix_stem.is_empty() && !d.in_options {
                            d.stem_lines.push(prefix_stem.to_string());
                        }
                        d.in_options = true;
                        for i in 0..tokens.len() {
                            let (t_start, t_end, opt_idx, explicit_p, u_p, b_p) = tokens[i];
                            let slice_end = if i + 1 < tokens.len() {
                                tokens[i + 1].0
                            } else {
                                text.len()
                            };
                            let raw_opt = &text[t_end..slice_end];
                            let (cleaned, text_cor, has_u, has_b) = clean_opt_text(raw_opt);
                            let mut sig = style_in_byte_range(runs, t_start, slice_end);
                            sig.underline |= u_p || has_u;
                            sig.bold |= b_p || has_b;
                            let is_explicit = explicit_p || text_cor;
                            while d.options.len() < opt_idx {
                                d.options.push((String::new(), false, StyleSignal::default()));
                            }
                            if opt_idx == d.options.len() {
                                d.options.push((cleaned, is_explicit, sig));
                            } else {
                                d.options[opt_idx] = (cleaned, is_explicit, sig);
                            }
                        }
                        continue;
                    }
                }

                if d.in_options {
                    if let Some(last) = d.options.last_mut() {
                        let (cleaned, text_cor, has_u, has_b) = clean_opt_text(t);
                        if !cleaned.is_empty() {
                            if !last.0.is_empty() {
                                last.0.push(' ');
                            }
                            last.0.push_str(&cleaned);
                        }
                        last.1 |= text_cor;
                        let sig = style_in_byte_range(runs, 0, text.len());
                        last.2.merge(&sig);
                        last.2.underline |= has_u;
                        last.2.bold |= has_b;
                    }
                } else {
                    d.stem_lines.push(t.to_string());
                }
            }
        }
    }

    flush_passage(&mut active_passage, &mut passages);
    if let Some(d) = current.take() {
        drafts.push(d);
    }
    if let Some(qn) = cur_expl_qnum.take() {
        let txt = cur_expl_buf.join("\n").trim().to_string();
        if !txt.is_empty() {
            expl_map.insert(qn, txt);
        }
    }

    // 2. Parse header metadata
    let hdr_refs: Vec<&str> = header_lines.iter().map(String::as_str).collect();
    parse_metadata_from_header(&hdr_refs, &mut metadata);

    // 3. Finalize questions, reverse-match keys & explanations, link passages, compute per-question confidence
    let mut warnings = Vec::new();
    let mut questions = Vec::with_capacity(drafts.len());
    let mut green_count = 0usize;
    let mut yellow_count = 0usize;
    let mut detected_answers = 0usize;
    let mut topic_set: HashSet<String> = HashSet::new();

    for (seq_idx, d) in drafts.into_iter().enumerate() {
        let content = d.stem_lines.join("\n").trim().to_string();
        let mut explanation = d.explanation_lines.join("\n").trim().to_string();
        if explanation.is_empty() {
            if let Some(ex) = expl_map.get(&d.number) {
                explanation = ex.clone();
            }
        }

        // Link reading passage by question number range
        let mut passage_id: Option<String> = None;
        for p in &mut passages {
            if d.number >= p.start_question && d.number <= p.end_question {
                passage_id = Some(p.id.clone());
                p.question_indices.push(seq_idx);
                break;
            }
        }

        let mut review_reasons = Vec::new();
        let mut conf_score: f32 = 1.0;

        if content.is_empty() {
            review_reasons.push("Nội dung câu hỏi đang trống".to_string());
            conf_score -= 0.45;
        }
        if RE_OCR_NOISE.is_match(&content) {
            review_reasons.push("Phát hiện ký tự lạ có thể do lỗi nhận diện OCR".to_string());
            conf_score -= 0.25;
        }

        let mut options_out = Vec::new();
        let mut correct_index: Option<usize> = None;
        let mut tf_items_out = Vec::new();
        let mut tf_tiers: Option<[u8; 5]> = None;
        let mut accepted_answers = Vec::new();
        let mut numeric_tolerance = None;
        let mut sample_answer = None;
        let rubric_criteria = d.rubric_criteria;

        // Infer section if Part I had 0 options and 4 TF items or looks like short answer / essay
        let mut section = d.section;
        if section == "PART_I" && d.options.is_empty() {
            if !d.tf_items.is_empty() {
                section = "PART_II".to_string();
            } else if d.short_ans.is_some() || key_maps.p3.contains_key(&d.number) {
                section = "PART_III".to_string();
            }
        }

        let question_type = match section.as_str() {
            "PART_II" => "TRUE_FALSE_GROUP".to_string(),
            "PART_III" => "SHORT_ANSWER".to_string(),
            "PART_IV" => "ESSAY".to_string(),
            _ => "MCQ_SINGLE".to_string(),
        };

        let default_pts = match section.as_str() {
            "PART_I" => 0.25,
            "PART_II" => 1.0,
            "PART_III" => 0.5,
            _ => 2.0,
        };
        let points = d.points.unwrap_or(default_pts);

        match section.as_str() {
            "PART_I" => {
                options_out = d.options.iter().map(|(t, _, _)| t.clone()).collect();
                // Priority: explicit * / [x] > red ink > highlight > underline > single bold > inline Đáp án > bottom key
                let explicit: Vec<usize> = d
                    .options
                    .iter()
                    .enumerate()
                    .filter(|(_, (_, ex, _))| *ex)
                    .map(|(i, _)| i)
                    .collect();
                let reds: Vec<usize> = d
                    .options
                    .iter()
                    .enumerate()
                    .filter(|(_, (_, _, s))| s.red)
                    .map(|(i, _)| i)
                    .collect();
                let highs: Vec<usize> = d
                    .options
                    .iter()
                    .enumerate()
                    .filter(|(_, (_, _, s))| s.highlight)
                    .map(|(i, _)| i)
                    .collect();
                let unders: Vec<usize> = d
                    .options
                    .iter()
                    .enumerate()
                    .filter(|(_, (_, _, s))| s.underline)
                    .map(|(i, _)| i)
                    .collect();
                let bolds: Vec<usize> = d
                    .options
                    .iter()
                    .enumerate()
                    .filter(|(_, (_, _, s))| s.bold)
                    .map(|(i, _)| i)
                    .collect();

                correct_index = if !explicit.is_empty() {
                    Some(explicit[0])
                } else if reds.len() == 1 {
                    Some(reds[0])
                } else if highs.len() == 1 {
                    Some(highs[0])
                } else if unders.len() == 1 {
                    Some(unders[0])
                } else if bolds.len() == 1 && options_out.len() >= 2 {
                    Some(bolds[0])
                } else {
                    d.mcq_ans.or_else(|| key_maps.p1.get(&d.number).copied())
                };

                if let Some(ci) = correct_index {
                    if ci >= options_out.len() {
                        review_reasons.push("Đáp án đúng vượt quá số phương án".to_string());
                        correct_index = None;
                        conf_score -= 0.35;
                    } else {
                        detected_answers += 1;
                    }
                } else {
                    review_reasons.push("Chưa xác định đáp án đúng".to_string());
                    conf_score -= 0.35;
                }

                if options_out.len() < 4 {
                    review_reasons.push(format!(
                        "Thiếu phương án lựa chọn (hiện có {}/4)",
                        options_out.len()
                    ));
                    conf_score -= 0.25;
                }
            }
            "PART_II" => {
                tf_tiers = Some([0, 10, 25, 50, 100]);
                let mut known_count = 0usize;
                for (sub_id, body, exp_b, sig) in d.tf_items {
                    let resolved = exp_b
                        .or_else(|| key_maps.p2.get(&(d.number, sub_id.clone())).copied())
                        .or_else(|| {
                            if sig.red || sig.highlight || sig.underline {
                                Some(true)
                            } else {
                                None
                            }
                        });
                    if resolved.is_some() {
                        known_count += 1;
                    }
                    tf_items_out.push(AstTrueFalseItem {
                        id: sub_id,
                        content: body,
                        is_true: resolved.unwrap_or(false),
                        answer_detected: resolved.is_some(),
                    });
                }
                if tf_items_out.len() < 4 {
                    review_reasons.push(format!(
                        "Thiếu mệnh đề Đúng/Sai (hiện có {}/4)",
                        tf_items_out.len()
                    ));
                    conf_score -= 0.3;
                }
                if known_count < tf_items_out.len() || tf_items_out.is_empty() {
                    review_reasons.push(format!(
                        "Chưa đủ đáp án Đúng/Sai ({}/{})",
                        known_count,
                        tf_items_out.len()
                    ));
                    conf_score -= 0.3;
                } else {
                    detected_answers += 1;
                }
            }
            "PART_III" => {
                let raw_ans = d
                    .short_ans
                    .or_else(|| key_maps.p3.get(&d.number).cloned())
                    .filter(|s| !s.trim().is_empty());
                if let Some(a) = raw_ans {
                    accepted_answers = normalize_numeric_variants(&a);
                    numeric_tolerance = Some(0.0);
                    detected_answers += 1;
                    if let Some(first) = accepted_answers.first() {
                        if first.chars().count() > 4 {
                            review_reasons.push(format!(
                                "Đáp án trả lời ngắn '{}' dài hơn 4 ký tự chuẩn phiếu A50",
                                first
                            ));
                            conf_score -= 0.2;
                        }
                    }
                } else {
                    review_reasons.push("Chưa có đáp án trả lời ngắn".to_string());
                    conf_score -= 0.35;
                }
            }
            _ => {
                if !explanation.is_empty() {
                    sample_answer = Some(explanation.clone());
                    detected_answers += 1;
                } else {
                    review_reasons.push("Câu tự luận chưa có đáp án mẫu / biểu điểm".to_string());
                    conf_score -= 0.2;
                }
            }
        }

        conf_score = conf_score.clamp(0.0, 1.0);
        let confidence = if review_reasons.is_empty() && conf_score >= 0.85 {
            green_count += 1;
            "green".to_string()
        } else {
            yellow_count += 1;
            "yellow".to_string()
        };

        let topic_tag = infer_topic(&content, &explanation);
        if topic_tag != "Tổng hợp" {
            topic_set.insert(topic_tag.clone());
        }
        let (cognitive_level, difficulty) = infer_bloom_and_difficulty(&content, &explanation);

        match section.as_str() {
            "PART_I" => metadata.structure_summary.part_counts.part_i += 1,
            "PART_II" => metadata.structure_summary.part_counts.part_ii += 1,
            "PART_III" => metadata.structure_summary.part_counts.part_iii += 1,
            _ => metadata.structure_summary.part_counts.part_iv += 1,
        }
        match cognitive_level.as_str() {
            "REMEMBER" => metadata.structure_summary.bloom_distribution.remember += 1,
            "UNDERSTAND" => metadata.structure_summary.bloom_distribution.understand += 1,
            "APPLY" => metadata.structure_summary.bloom_distribution.apply += 1,
            _ => metadata.structure_summary.bloom_distribution.high_apply += 1,
        }

        let image_url = d.media_urls.first().cloned();
        let source_snippet: String = content.chars().take(140).collect();

        questions.push(AstQuestion {
            id: format!("q{}", seq_idx + 1),
            number: d.number,
            section,
            question_type,
            content,
            options: options_out,
            correct_index,
            true_false_items: tf_items_out,
            tf_scoring_tiers_pct: tf_tiers,
            accepted_answers,
            numeric_tolerance,
            sample_answer,
            rubric_criteria,
            explanation,
            topic_tag,
            difficulty,
            cognitive_level,
            points,
            passage_id,
            image_url,
            media_urls: d.media_urls,
            confidence,
            confidence_score: (conf_score * 100.0).round() / 100.0,
            review_reasons,
            source_line: d.source_line,
            source_snippet,
        });
    }

    metadata.structure_summary.total_questions = questions.len();
    let mut topics: Vec<String> = topic_set.into_iter().collect();
    topics.sort();
    metadata.structure_summary.detected_topics = topics;
    if metadata.subject.is_empty() {
        if let Some(first_topic) = metadata.structure_summary.detected_topics.first() {
            metadata.subject = match first_topic.as_str() {
                "Giải tích" | "Hình học" | "Đại số" => "Toán học".to_string(),
                other => other.to_string(),
            };
        }
    }

    if questions.is_empty() {
        warnings.push(
            "Không nhận diện được cấu trúc câu hỏi (ví dụ: 'Câu 1:', 'Bài 1:', 'Question 1.')."
                .to_string(),
        );
    }
    if yellow_count > 0 {
        warnings.push(format!(
            "Có {yellow_count} câu hỏi cần kiểm tra lại trước khi xuất bản."
        ));
    }

    let overall_confidence = if questions.is_empty() {
        0.0
    } else {
        let sum: f32 = questions.iter().map(|q| q.confidence_score).sum();
        ((sum / questions.len() as f32) * 100.0).round() / 100.0
    };

    let elapsed_us = (now_us() - t0).max(0.0).round() as u64;

    ParseExamAstResult {
        metadata,
        passages,
        questions,
        media,
        confidence: overall_confidence,
        green_count,
        yellow_count,
        detected_answer_key_count: detected_answers.max(key_maps.total_entries),
        warnings,
        elapsed_us,
        source_kind,
    }
}

fn plain_text_to_nodes(raw: &str) -> Vec<SrcNode> {
    let cleaned = raw
        .replace('\u{feff}', "")
        .replace('\u{00a0}', " ")
        .replace("\r\n", "\n")
        .replace('\r', "\n");
    cleaned
        .lines()
        .enumerate()
        .map(|(i, line)| SrcNode::Line {
            line_no: i + 1,
            text: line.to_string(),
            runs: Vec::new(),
            media_urls: Vec::new(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::docx::{extract_docx_local_impl, tests::build_test_docx_bytes};

    #[test]
    fn parses_full_gdpt_2018_exam_with_metadata_passages_4_types_and_confidence() {
        let raw = r#"
SỞ GIÁO DỤC VÀ ĐÀO TẠO HÀ NỘI
KỲ THI THỬ TỐT NGHIỆP THPT NĂM HỌC 2025 - 2026
Môn: Toán học | Lớp 12 | Thời gian làm bài: 90 phút
Mã đề: 101

PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn (3,0 điểm)
Đọc đoạn văn sau và trả lời từ câu 1 đến câu 2:
Cho hàm số bậc ba $y = x^3 - 3x + 2$ có đồ thị $(C)$ trên tập số thực.
Câu 1: [NB] Đạo hàm của hàm số trên là?
A. $3x^2 - 3$
B. $3x^2 + 3$
C. $x^2 - 3$
D. $3x - 3$
Câu 2: [TH] Điểm cực đại của hàm số là?
A. $x = 1$
*B. $x = -1$
C. $x = 0$
D. $x = 2$

PHẦN II. Câu trắc nghiệm đúng sai (4,0 điểm)
Câu 3: [VD] Xét tính đúng sai của các mệnh đề sau về hàm số $y = x^2 - 4x + 3$:
a) Hàm số có đỉnh tại $I(2; -1)$. (Đúng)
b) Phương trình $y = 0$ vô nghiệm. (Sai)
c) Đồ thị cắt trục tung tại $(0; 3)$. (Đ)
d) Hàm số đồng biến trên $(-\infty; 2)$. (S)

PHẦN III. Câu trắc nghiệm trả lời ngắn (3,0 điểm)
Câu 4: [VDC] Tính diện tích hình phẳng giới hạn bởi $y = x^2$ và $y = 0$ trên $[0; 3]$.

PHẦN IV. Tự luận
Câu 5: (2,0 điểm) Chứng minh bất đẳng thức Cauchy cho hai số dương $a, b$.
Lời giải:
- 1,0 điểm: Biến đổi tương đương $(\sqrt{a}-\sqrt{b})^2 \ge 0$.
- 1,0 điểm: Rút ra kết luận và dấu bằng khi $a = b$.

BẢNG ĐÁP ÁN
PHẦN I
1.A 2.B
PHẦN III
4: 9

HƯỚNG DẪN GIẢI
Câu 1: Ta có $y' = (x^3 - 3x + 2)' = 3x^2 - 3$.
"#;

        let res = parse_exam_ast_impl(raw);
        assert_eq!(res.metadata.organization, "SỞ GIÁO DỤC VÀ ĐÀO TẠO HÀ NỘI");
        assert_eq!(res.metadata.school_year, "2025-2026");
        assert_eq!(res.metadata.subject, "Toán học");
        assert_eq!(res.metadata.grade, "12");
        assert_eq!(res.metadata.original_code, "101");
        assert_eq!(res.metadata.duration_minutes, Some(90));
        assert_eq!(res.passages.len(), 1);
        assert_eq!(res.passages[0].question_indices, vec![0, 1]);
        assert_eq!(res.questions.len(), 5);

        // Q1: MCQ matched from bottom answer key + trailing explanation
        assert_eq!(res.questions[0].section, "PART_I");
        assert_eq!(res.questions[0].correct_index, Some(0));
        assert_eq!(res.questions[0].passage_id.as_deref(), Some("p1"));
        assert!(res.questions[0].explanation.contains("3x^2 - 3"));
        assert_eq!(res.questions[0].confidence, "green");

        // Q2: MCQ inline *B
        assert_eq!(res.questions[1].correct_index, Some(1));
        assert_eq!(res.questions[1].passage_id.as_deref(), Some("p1"));
        assert_eq!(res.questions[1].confidence, "green");

        // Q3: Part II True/False 4 statements
        assert_eq!(res.questions[2].question_type, "TRUE_FALSE_GROUP");
        assert_eq!(res.questions[2].true_false_items.len(), 4);
        assert!(res.questions[2].true_false_items[0].is_true);
        assert!(!res.questions[2].true_false_items[1].is_true);
        assert_eq!(res.questions[2].tf_scoring_tiers_pct, Some([0, 10, 25, 50, 100]));
        assert_eq!(res.questions[2].confidence, "green");

        // Q4: Part III Short Answer matched from bottom key
        assert_eq!(res.questions[3].question_type, "SHORT_ANSWER");
        assert_eq!(res.questions[3].accepted_answers, vec!["9"]);
        assert_eq!(res.questions[3].confidence, "green");

        // Q5: Part IV Essay with rubric criteria
        assert_eq!(res.questions[4].question_type, "ESSAY");
        assert_eq!(res.questions[4].points, 2.0);
        assert_eq!(res.questions[4].rubric_criteria.len(), 2);
        assert_eq!(res.questions[4].confidence, "green");
    }

    #[test]
    fn parses_docx_extract_json_using_red_color_and_embedded_images() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
          <w:body>
            <w:p><w:r><w:t>Câu 1: Quan sát hình vẽ dưới đây:</w:t></w:r><w:r><w:drawing><a:blip r:embed="rId5"/></w:drawing></w:r></w:p>
            <w:p><w:r><w:t>A. 10</w:t></w:r></w:p>
            <w:p><w:r><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t>B. 20</w:t></w:r></w:p>
            <w:p><w:r><w:t>C. 30</w:t></w:r></w:p>
            <w:p><w:r><w:t>D. 40</w:t></w:r></w:p>
          </w:body>
        </w:document>"#;
        let fake_png = [0x89u8, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00];
        let docx_bytes = build_test_docx_bytes(xml, Some(("fig1.png", &fake_png)));
        let extracted = extract_docx_local_impl(&docx_bytes).unwrap();
        let extracted_json = serde_json::to_string(&extracted).unwrap();

        let ast = parse_exam_ast_impl(&extracted_json);
        assert_eq!(ast.source_kind, "docx_local");
        assert_eq!(ast.questions.len(), 1);
        assert_eq!(ast.questions[0].correct_index, Some(1));
        assert!(ast.questions[0].image_url.as_deref().unwrap_or("").starts_with("data:image/png;base64,"));
        assert_eq!(ast.questions[0].confidence, "green");
    }

    #[test]
    fn benchmark_50_question_gdpt_2018_exam_parses_under_20ms() {
        let mut s = String::from("SỞ GD&ĐT TP.HCM\nĐỀ THI THỬ THPT NĂM HỌC 2025-2026\nMôn: Toán học | Lớp 12 | Thời gian: 90 phút | Mã đề: 205\n\nPHẦN I. Trắc nghiệm nhiều lựa chọn\n");
        for i in 1..=36 {
            s.push_str(&format!(
                "Câu {i}: [TH] Tính giá trị của hàm số $f(x) = x^2 + {i}x$ tại $x = 2$?\nA. {}\n*B. {}\nC. {}\nD. {}\n",
                i, 4 + 2 * i, 2 + i, 8 + i
            ));
        }
        s.push_str("\nPHẦN II. Trắc nghiệm đúng sai\n");
        for i in 37..=44 {
            s.push_str(&format!(
                "Câu {i}: [VD] Cho đồ thị hàm số bậc ba số {i}:\na) Đạo hàm bậc hai dương. (Đ)\nb) Đồ thị qua gốc tọa độ. (S)\nc) Có hai cực trị. (Đ)\nd) Tiệm cận ngang $y=1$. (S)\n"
            ));
        }
        s.push_str("\nPHẦN III. Trắc nghiệm trả lời ngắn\n");
        for i in 45..=50 {
            s.push_str(&format!(
                "Câu {i}: [VDC] Tìm nghiệm dương của phương trình $x^2 = {}$?\nĐáp án: {i}\n",
                i * i
            ));
        }

        // Warm up LazyLock regexes once (mirrors WASM worker lifecycle), then measure steady-state 50-Q parse
        let _ = parse_exam_ast_impl("Câu 1: 1+1=?\nA. 1\n*B. 2\nC. 3\nD. 4");
        let res = parse_exam_ast_impl(&s);
        println!("[BENCH] 50-Q GDPT 2018 AST parse (steady-state): {} us ({:.2} ms)", res.elapsed_us, res.elapsed_us as f64 / 1000.0);
        assert_eq!(res.questions.len(), 50);
        assert_eq!(res.green_count, 50);
        assert_eq!(res.yellow_count, 0);
        #[cfg(not(debug_assertions))]
        assert!(
            res.elapsed_us < 20_000,
            "Expected 50-Q AST parse < 20ms in release, got {} us",
            res.elapsed_us
        );
    }
}
