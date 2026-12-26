use crate::error::{AppError, AppResult};
use crate::matrix::{ExamVariantData, ExamVariantsData};
use crate::models::{Exam, ExamSection, Question, QuestionType};
use crate::scoring::centi_to_points;
use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use serde::Serialize;
use serde_json::json;
use std::collections::HashMap;
use std::io::{Cursor, Read, Write};
use std::sync::OnceLock;
use uuid::Uuid;

pub const MAX_UPLOAD_BYTES: usize = 10 * 1024 * 1024;
const MAX_DOCX_XML_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DetectedFileType {
    Pdf,
    Docx,
    Txt,
    Image,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExtractedDocument {
    pub file_name: String,
    pub file_type: DetectedFileType,
    pub mime_type: String,
    pub text: String,
    pub char_count: usize,
    pub page_count: Option<usize>,
    pub image_base64: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ParsedExamResult {
    pub questions: Vec<Question>,
    pub confidence: f64,
    pub warnings: Vec<String>,
    pub detected_answer_key_count: usize,
    pub source: String,
}

pub fn detect_magic_type(bytes: &[u8], file_name: &str) -> AppResult<(DetectedFileType, String)> {
    if bytes.is_empty() {
        return Err(AppError::bad_request("Tệp tải lên đang rỗng."));
    }
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(AppError::bad_request(
            "Dung lượng tệp vượt quá giới hạn 10MB.",
        ));
    }

    if bytes.starts_with(b"%PDF-") {
        return Ok((DetectedFileType::Pdf, "application/pdf".to_string()));
    }
    if bytes.starts_with(b"PK\x03\x04") {
        let lower = file_name.to_ascii_lowercase();
        if lower.ends_with(".docx") || lower.is_empty() || !lower.ends_with(".pdf") {
            return Ok((
                DetectedFileType::Docx,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document".to_string(),
            ));
        }
    }
    if bytes.len() >= 8 && bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Ok((DetectedFileType::Image, "image/png".to_string()));
    }
    if bytes.len() >= 3 && bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Ok((DetectedFileType::Image, "image/jpeg".to_string()));
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Ok((DetectedFileType::Image, "image/webp".to_string()));
    }

    // Check extension / UTF-8 text safety (reject raw binary files with null bytes)
    let lower = file_name.to_ascii_lowercase();
    let looks_text_ext = lower.ends_with(".txt") || lower.ends_with(".md") || lower.ends_with(".csv") || !lower.contains('.');
    if looks_text_ext && !bytes.contains(&0u8) && std::str::from_utf8(bytes).is_ok() {
        return Ok((DetectedFileType::Txt, "text/plain; charset=utf-8".to_string()));
    }

    Err(AppError::validation(
        "UNSUPPORTED_FILE_TYPE",
        "Định dạng tệp không hợp lệ hoặc không khớp chữ ký magic bytes (chỉ hỗ trợ PDF, DOCX, TXT, PNG, JPEG, WEBP).",
    ))
}

pub fn extract_document(file_name: &str, bytes: &[u8]) -> AppResult<ExtractedDocument> {
    let (file_type, mime_type) = detect_magic_type(bytes, file_name)?;
    let safe_name = file_name
        .chars()
        .filter(|c| *c != '\0' && *c != '/' && *c != '\\')
        .take(160)
        .collect::<String>();

    match file_type {
        DetectedFileType::Pdf => {
            let (text, page_count, warnings) = extract_pdf_text(bytes)?;
            let normalized = normalize_extracted_text(&text);
            let char_count = normalized.chars().count();
            Ok(ExtractedDocument {
                file_name: safe_name,
                file_type,
                mime_type,
                text: normalized,
                char_count,
                page_count: Some(page_count),
                image_base64: None,
                warnings,
            })
        }
        DetectedFileType::Docx => {
            let (text, warnings) = extract_docx_text(bytes)?;
            let normalized = normalize_extracted_text(&text);
            let char_count = normalized.chars().count();
            Ok(ExtractedDocument {
                file_name: safe_name,
                file_type,
                mime_type,
                text: normalized,
                char_count,
                page_count: None,
                image_base64: None,
                warnings,
            })
        }
        DetectedFileType::Txt => {
            let raw = String::from_utf8(bytes.to_vec())
                .map_err(|_| AppError::bad_request("Tệp văn bản không phải mã hóa UTF-8 hợp lệ."))?;
            let cleaned = raw.trim_start_matches('\u{FEFF}');
            let normalized = normalize_extracted_text(cleaned);
            let char_count = normalized.chars().count();
            Ok(ExtractedDocument {
                file_name: safe_name,
                file_type,
                mime_type,
                text: normalized,
                char_count,
                page_count: None,
                image_base64: None,
                warnings: vec![],
            })
        }
        DetectedFileType::Image => {
            use base64::{engine::general_purpose::STANDARD, Engine};
            let b64 = STANDARD.encode(bytes);
            Ok(ExtractedDocument {
                file_name: safe_name,
                file_type,
                mime_type,
                text: String::new(),
                char_count: 0,
                page_count: Some(1),
                image_base64: Some(b64),
                warnings: vec![
                    "Tệp là hình ảnh — dữ liệu đã được mã hóa base64 sẵn sàng gửi sang Gemini Vision khi tạo chẩn đoán.".to_string(),
                ],
            })
        }
    }
}

fn extract_pdf_text(bytes: &[u8]) -> AppResult<(String, usize, Vec<String>)> {
    let doc = lopdf::Document::load_mem(bytes)
        .map_err(|e| AppError::bad_request(format!("Không thể đọc tệp PDF: {e}")))?;

    let pages = doc.get_pages();
    let page_count = pages.len();
    let mut warnings = Vec::new();
    let mut combined = String::new();

    let mut page_nums: Vec<u32> = pages.keys().copied().collect();
    page_nums.sort_unstable();

    for page_num in page_nums {
        match doc.extract_text(&[page_num]) {
            Ok(txt) => {
                if !txt.trim().is_empty() {
                    combined.push_str(&txt);
                    combined.push_str("\n\n");
                }
            }
            Err(_) => {
                warnings.push(format!(
                    "Trang {page_num} không thể trích xuất văn bản (có thể là trang scan/ảnh)."
                ));
            }
        }
    }

    if combined.trim().is_empty() {
        warnings.push(
            "PDF không chứa lớp văn bản (có thể là bản scan). Hãy chụp ảnh/tải PNG/JPG hoặc nhập văn bản trực tiếp.".to_string(),
        );
    }

    Ok((combined, page_count, warnings))
}

pub fn extract_docx_text(bytes: &[u8]) -> AppResult<(String, Vec<String>)> {
    let reader = Cursor::new(bytes);
    let mut archive = zip::ZipArchive::new(reader)
        .map_err(|e| AppError::bad_request(format!("Tệp DOCX không hợp lệ (lỗi ZIP): {e}")))?;

    let file = archive
        .by_name("word/document.xml")
        .map_err(|_| AppError::bad_request("Không tìm thấy word/document.xml trong tệp DOCX."))?;

    if file.size() > MAX_DOCX_XML_BYTES {
        return Err(AppError::bad_request(
            "Nội dung XML bên trong DOCX quá lớn (vượt giới hạn an toàn 20MB).",
        ));
    }

    let mut xml = String::new();
    file.take(MAX_DOCX_XML_BYTES)
        .read_to_string(&mut xml)
        .map_err(|_| AppError::bad_request("Không thể giải mã nội dung word/document.xml."))?;

    let text = strip_docx_xml(&xml);
    let mut warnings = Vec::new();
    if text.trim().is_empty() {
        warnings.push("Tệp DOCX không có nội dung văn bản.".to_string());
    }
    Ok((text, warnings))
}

fn strip_docx_xml(xml: &str) -> String {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);
    let mut out = String::new();
    let mut buf = Vec::new();
    let mut in_text_node = false;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = e.local_name();
                if local.as_ref() == b"t" {
                    in_text_node = true;
                } else if local.as_ref() == b"tab" {
                    out.push('\t');
                } else if local.as_ref() == b"br" || local.as_ref() == b"cr" {
                    out.push('\n');
                }
            }
            Ok(Event::Empty(e)) => {
                let local = e.local_name();
                if local.as_ref() == b"tab" {
                    out.push('\t');
                } else if local.as_ref() == b"br"
                    || local.as_ref() == b"cr"
                    || (local.as_ref() == b"p" && !out.ends_with('\n') && !out.is_empty())
                {
                    out.push('\n');
                }
            }
            Ok(Event::End(e)) => {
                let local = e.local_name();
                if local.as_ref() == b"t" {
                    in_text_node = false;
                } else if local.as_ref() == b"p" || local.as_ref() == b"tr" {
                    if !out.ends_with('\n') && !out.is_empty() {
                        out.push('\n');
                    }
                } else if local.as_ref() == b"tc" {
                    out.push('\t');
                }
            }
            Ok(Event::Text(e)) => {
                if in_text_node {
                    if let Ok(unescaped) = e.unescape() {
                        out.push_str(&unescaped);
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    out
}

pub fn normalize_extracted_text(raw: &str) -> String {
    static PAGE_FOOTER_RE: OnceLock<Regex> = OnceLock::new();
    let footer_re = PAGE_FOOTER_RE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(trang|page)\s+\d+\s*(/|of)\s*\d+\s*$").expect("valid footer regex")
    });

    raw.replace("\r\n", "\n")
        .replace('\r', "\n")
        .lines()
        .filter(|line| !footer_re.is_match(line))
        .map(|line| line.trim_end())
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

/// Lightweight local regex exam parser fallback for messy Vietnamese MCQ text.
pub fn parse_exam_text_regex(raw: &str) -> ParsedExamResult {
    static Q_HEADER_RE: OnceLock<Regex> = OnceLock::new();
    static OPT_INLINE_RE: OnceLock<Regex> = OnceLock::new();
    static OPT_LINE_RE: OnceLock<Regex> = OnceLock::new();
    static ANS_LINE_RE: OnceLock<Regex> = OnceLock::new();
    static EXPL_RE: OnceLock<Regex> = OnceLock::new();
    static KEY_SECTION_RE: OnceLock<Regex> = OnceLock::new();
    static KEY_PAIR_RE: OnceLock<Regex> = OnceLock::new();

    let q_header_re = Q_HEADER_RE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(?:câu|bài)\s*(\d+)\s*[:\.\)]\s*(.*)$|^\s*(\d+)\s*[\.\)]\s+(.+)$")
            .expect("valid q regex")
    });
    let opt_inline_re = OPT_INLINE_RE.get_or_init(|| {
        Regex::new(r"(?:^|\s)(\*{0,2}|<u>)?([A-D])[\.\)](?:\*{0,2}|</u>)?\s*")
            .expect("valid opt inline regex")
    });
    let opt_line_re = OPT_LINE_RE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(\*{1,2}|<u>|\[x\]\s*)?([A-D])\s*[\.\)]\s*(.*)$")
            .expect("valid opt line regex")
    });
    let ans_line_re = ANS_LINE_RE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(?:đáp\s*án|dap\s*an|chọn)\s*[:\-]?\s*([A-D])\b")
            .expect("valid ans regex")
    });
    let expl_re = EXPL_RE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(?:lời\s*giải|giải\s*thích|hd|hướng\s*dẫn)\s*[:\-]\s*(.*)$")
            .expect("valid expl regex")
    });
    let key_section_re = KEY_SECTION_RE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(?:bảng\s+đáp\s+án|đáp\s+án)\s*$").expect("valid key section regex")
    });
    let key_pair_re = KEY_PAIR_RE.get_or_init(|| {
        Regex::new(r"(?i)\b(\d+)\s*[\.\-:\|\)]\s*([A-D])\b").expect("valid key pair regex")
    });

    let normalized = normalize_extracted_text(raw);
    let lines: Vec<&str> = normalized.lines().collect();

    // Split off trailing answer key section if present
    let mut split_idx = lines.len();
    for (i, line) in lines.iter().enumerate() {
        if key_section_re.is_match(line) && i > lines.len() / 3 {
            split_idx = i;
            break;
        }
    }

    let mut answer_key_map: HashMap<usize, usize> = HashMap::new();
    if split_idx < lines.len() {
        let tail = lines[split_idx..].join(" ");
        for cap in key_pair_re.captures_iter(&tail) {
            if let (Ok(num), Some(letter)) = (cap[1].parse::<usize>(), cap.get(2)) {
                if let Some(idx) = letter_to_index(letter.as_str()) {
                    answer_key_map.insert(num, idx);
                }
            }
        }
    }

    struct Draft {
        num: usize,
        content_lines: Vec<String>,
        options: Vec<String>,
        correct_index: Option<usize>,
        explanation: Vec<String>,
        in_explanation: bool,
    }

    let mut drafts: Vec<Draft> = Vec::new();
    let mut current: Option<Draft> = None;

    for line in &lines[..split_idx] {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }

        if let Some(cap) = q_header_re.captures(trimmed) {
            if let Some(prev) = current.take() {
                drafts.push(prev);
            }
            let num_str = cap.get(1).or_else(|| cap.get(3)).map(|m| m.as_str()).unwrap_or("0");
            let rest = cap.get(2).or_else(|| cap.get(4)).map(|m| m.as_str()).unwrap_or("");
            let num = num_str.parse::<usize>().unwrap_or(drafts.len() + 1);
            current = Some(Draft {
                num,
                content_lines: if rest.trim().is_empty() {
                    vec![]
                } else {
                    vec![rest.trim().to_string()]
                },
                options: vec![],
                correct_index: None,
                explanation: vec![],
                in_explanation: false,
            });
            continue;
        }

        let Some(draft) = current.as_mut() else {
            continue;
        };

        if let Some(cap) = expl_re.captures(trimmed) {
            draft.in_explanation = true;
            let body = cap[1].trim();
            if !body.is_empty() {
                draft.explanation.push(body.to_string());
            }
            continue;
        }

        if draft.in_explanation {
            draft.explanation.push(trimmed.to_string());
            continue;
        }

        if let Some(cap) = ans_line_re.captures(trimmed) {
            if let Some(idx) = letter_to_index(&cap[1]) {
                draft.correct_index = Some(idx);
            }
            continue;
        }

        // Check if line contains multiple inline options like "A. 1   B. 2   C. 3   D. 4"
        let inline_hits: Vec<_> = opt_inline_re.captures_iter(trimmed).collect();
        if inline_hits.len() >= 2 && inline_hits[0].get(2).map(|m| m.as_str()) == Some("A") {
            let matches: Vec<_> = opt_inline_re.find_iter(trimmed).collect();
            for i in 0..matches.len() {
                let cap = &inline_hits[i];
                let start = matches[i].end();
                let end = if i + 1 < matches.len() {
                    matches[i + 1].start()
                } else {
                    trimmed.len()
                };
                let marker = cap.get(1).map(|m| m.as_str()).unwrap_or("");
                let letter = cap.get(2).map(|m| m.as_str()).unwrap_or("");
                let raw_opt = trimmed[start..end].trim();
                let (clean_opt, is_marked) = strip_correct_markers(raw_opt);
                let idx = letter_to_index(letter).unwrap_or(draft.options.len());
                if !marker.is_empty() || is_marked {
                    draft.correct_index = Some(idx);
                }
                while draft.options.len() < idx {
                    draft.options.push(String::new());
                }
                if draft.options.len() == idx {
                    draft.options.push(clean_opt);
                } else {
                    draft.options[idx] = clean_opt;
                }
            }
            continue;
        }

        if let Some(cap) = opt_line_re.captures(trimmed) {
            let marker = cap.get(1).map(|m| m.as_str()).unwrap_or("");
            let letter = &cap[2];
            let raw_opt = cap[3].trim();
            let (clean_opt, is_marked) = strip_correct_markers(raw_opt);
            if let Some(idx) = letter_to_index(letter) {
                if !marker.is_empty() || is_marked {
                    draft.correct_index = Some(idx);
                }
                while draft.options.len() < idx {
                    draft.options.push(String::new());
                }
                if draft.options.len() == idx {
                    draft.options.push(clean_opt);
                } else {
                    draft.options[idx] = clean_opt;
                }
            }
            continue;
        }

        if draft.options.is_empty() {
            draft.content_lines.push(trimmed.to_string());
        } else if let Some(last) = draft.options.last_mut() {
            last.push(' ');
            last.push_str(trimmed);
        }
    }

    if let Some(prev) = current.take() {
        drafts.push(prev);
    }

    let mut questions = Vec::new();
    let mut warnings = Vec::new();
    let mut with_answer = 0usize;

    for d in drafts {
        if d.options.len() < 2 {
            warnings.push(format!("Câu {} thiếu phương án lựa chọn (ít hơn 2).", d.num));
            continue;
        }
        let mut options = d.options;
        while options.len() < 4 {
            options.push(String::new());
        }
        let correct_from_key = answer_key_map.get(&d.num).copied();
        let correct_opt = d.correct_index.or(correct_from_key);
        let correct_index = match correct_opt {
            Some(i) if i < options.len() => {
                with_answer += 1;
                i
            }
            _ => {
                warnings.push(format!(
                    "Câu {} chưa nhận diện được đáp án đúng — mặc định A, vui lòng kiểm tra lại.",
                    d.num
                ));
                0
            }
        };

        questions.push(Question::mcq_simple(
            Uuid::new_v4().to_string(),
            d.content_lines.join("\n").trim().to_string(),
            options,
            correct_index,
            d.explanation.join("\n").trim().to_string(),
            String::new(),
            "medium".to_string(),
            None,
        ));
    }

    let confidence = if questions.is_empty() {
        0.0
    } else {
        let ans_ratio = with_answer as f64 / questions.len() as f64;
        let full_opts = questions
            .iter()
            .filter(|q| q.options.iter().filter(|o| !o.trim().is_empty()).count() >= 4)
            .count() as f64
            / questions.len() as f64;
        ((ans_ratio * 0.6 + full_opts * 0.4) * 100.0).round() / 100.0
    };

    ParsedExamResult {
        questions,
        confidence,
        warnings,
        detected_answer_key_count: answer_key_map.len(),
        source: "regex_local".to_string(),
    }
}

fn letter_to_index(letter: &str) -> Option<usize> {
    match letter.trim().to_ascii_uppercase().as_str() {
        "A" => Some(0),
        "B" => Some(1),
        "C" => Some(2),
        "D" => Some(3),
        _ => None,
    }
}

fn strip_correct_markers(raw: &str) -> (String, bool) {
    let mut s = raw.trim().to_string();
    let mut marked = false;
    let lower = s.to_ascii_lowercase();
    if lower.contains("(đáp án đúng)") || lower.contains("[x]") || s.contains("</u>") || s.ends_with("**") {
        marked = true;
    }
    for token in ["(đáp án đúng)", "(Đáp án đúng)", "[x]", "[X]", "<u>", "</u>", "**"] {
        s = s.replace(token, "");
    }
    (s.trim().to_string(), marked)
}

/// Minimal valid 1x1 blue PNG image bytes for embedding inside official `.docx` templates.
const SAMPLE_DIAGRAM_PNG: &[u8] = &[
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, // PNG signature
    0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, // IHDR len + type
    0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0x04, // 4x4 px
    0x08, 0x02, 0x00, 0x00, 0x00, 0x26, 0x93, 0x09, 0x29, // 8-bit RGB + CRC
    0x00, 0x00, 0x00, 0x15, 0x49, 0x44, 0x41, 0x54, // IDAT len + type
    0x78, 0x9C, 0x63, 0x64, 0xD8, 0xFC, 0xCF, 0x80, 0x09, 0xC6, 0x40, 0x24, 0x06, 0x06, 0x06, 0x00,
    0x33, 0x6B, 0x05, 0xF5, 0xD5, 0xAF, 0x7A, 0x9A, // zlib + CRC
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, // IEND
    0xAE, 0x42, 0x60, 0x82,
];

fn xml_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            c if (c as u32) < 0x20 && !matches!(c, '\t' | '\n' | '\r') => {}
            c => out.push(c),
        }
    }
    out
}

fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn sanitize_print_img_url(url: &str) -> Option<&str> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("/api/media/")
        || lower.starts_with("https://")
        || lower.starts_with("http://")
        || lower.starts_with("data:image/png;base64,")
        || lower.starts_with("data:image/jpeg;base64,")
        || lower.starts_with("data:image/webp;base64,")
    {
        Some(trimmed)
    } else {
        None
    }
}

fn docx_paragraph(text: &str, bold: bool, font_size_half_pt: u32, center: bool) -> String {
    let align = if center {
        r#"<w:pPr><w:jc w:val="center"/></w:pPr>"#
    } else {
        ""
    };
    let b_xml = if bold { "<w:b/>" } else { "" };
    format!(
        r#"<w:p>{align}<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>{b_xml}<w:sz w:val="{font_size_half_pt}"/><w:szCs w:val="{font_size_half_pt}"/></w:rPr><w:t xml:space="preserve">{}</w:t></w:r></w:p>"#,
        xml_escape(text)
    )
}

fn docx_image_paragraph(rel_id: &str) -> String {
    format!(
        r#"<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="914400" cy="914400"/><wp:docPr id="1" name="sample_diagram.png"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="sample_diagram.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="{rel_id}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>"#
    )
}

/// Builds a valid OOXML `.docx` official template branded **MetaLearn AI — Đội ngũ DNT**
/// with directives (`@TIEU_DE`, `@MON`, `@KHOI`, `@MA_URI`, `@THOI_GIAN`, `@CHE_DO`, `@DE_CON`, `@MO_TA`),
/// `[PHAN I]` (with embedded diagram image + `*B.` + `@GOI_Y` + `@LOI_GIAI`),
/// `[PHAN II]` (`*a)`, `b)`, `*c)`, `d)`), and `[PHAN III]` (`Điểm: 0`, `@DAP_AN: 2,5`).
pub fn build_official_docx_template() -> AppResult<Vec<u8>> {
    let mut body = String::new();
    body.push_str(&docx_paragraph(
        "MẪU ĐỀ THI CHUẨN THPT — MetaLearn AI — Đội ngũ DNT",
        true,
        28,
        true,
    ));
    body.push_str(&docx_paragraph(
        "© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.",
        false,
        20,
        true,
    ));
    body.push_str(&docx_paragraph(
        "Địa chỉ: Xã Nam Cát Tiên, Thành phố Đồng Nai | Email: dongnaitechnology.vn@gmail.com | Hotline: 0332484932",
        false,
        20,
        true,
    ));
    body.push_str(&docx_paragraph(
        "@TIEU_DE: Đề minh họa chuẩn đề thi THPT — MetaLearn AI (Đội ngũ DNT)",
        false,
        24,
        false,
    ));
    body.push_str(&docx_paragraph("@MON: Toán học", false, 24, false));
    body.push_str(&docx_paragraph("@KHOI: Lớp 12", false, 24, false));
    body.push_str(&docx_paragraph("@MA_URI: de-minh-hoa-a50-metalearn-ai-dnt", false, 24, false));
    body.push_str(&docx_paragraph("@THOI_GIAN: 50", false, 24, false));
    body.push_str(&docx_paragraph("@CHE_DO: Thi", false, 24, false));
    body.push_str(&docx_paragraph("@DE_CON: 3 câu / 10 điểm", false, 24, false));
    body.push_str(&docx_paragraph(
        "@MO_TA: Mẫu đề thi chuẩn cấu trúc Bộ GD&ĐT 2025+ biên soạn bởi MetaLearn AI — Đội ngũ DNT.",
        false,
        24,
        false,
    ));

    body.push_str(&docx_paragraph(
        "[PHAN I] TRẮC NGHIỆM NHIỀU LỰA CHỌN (Điểm: 0.25)",
        true,
        24,
        false,
    ));
    body.push_str(&docx_paragraph(
        "Câu 1 (Điểm: 0.25 | Chủ đề: Hàm số bậc nhất): Cho đồ thị minh họa bên dưới. Nghiệm của phương trình $2x - 4 = 0$ là:",
        false,
        24,
        false,
    ));
    body.push_str(&docx_image_paragraph("rId1"));
    body.push_str(&docx_paragraph("A. $x = 1$", false, 24, false));
    body.push_str(&docx_paragraph("*B. $x = 2$", true, 24, false));
    body.push_str(&docx_paragraph("C. $x = 3$", false, 24, false));
    body.push_str(&docx_paragraph("D. $x = 4$", false, 24, false));
    body.push_str(&docx_paragraph(
        "@GOI_Y: Chuyển hằng số sang vế phải rồi chia hai vế cho 2.",
        false,
        24,
        false,
    ));
    body.push_str(&docx_paragraph(
        "@LOI_GIAI: Ta có $2x - 4 = 0 \\Leftrightarrow 2x = 4 \\Leftrightarrow x = 2$. Chọn B.",
        false,
        24,
        false,
    ));

    body.push_str(&docx_paragraph(
        "[PHAN II] TRẮC NGHIỆM ĐÚNG/SAI (Điểm: 1.0)",
        true,
        24,
        false,
    ));
    body.push_str(&docx_paragraph(
        "Câu 2 (Điểm: 1.0 | Chủ đề: Khảo sát hàm số): Cho hàm số $y = x^2 - 4x + 3$. Xét tính đúng sai của các mệnh đề sau:",
        false,
        24,
        false,
    ));
    body.push_str(&docx_paragraph("*a) Đồ thị hàm số là parabol có bề lõm hướng lên trên.", false, 24, false));
    body.push_str(&docx_paragraph("b) Đỉnh của parabol có tọa độ $I(2; 1)$.", false, 24, false));
    body.push_str(&docx_paragraph("*c) Hàm số cắt trục hoành tại hai điểm $x = 1$ và $x = 3$.", false, 24, false));
    body.push_str(&docx_paragraph("d) Hàm số nghịch biến trên khoảng $(2; +\\infty)$.", false, 24, false));
    body.push_str(&docx_paragraph(
        "@LOI_GIAI: Đỉnh parabol là $I(2; -1)$, phương trình $x^2-4x+3=0$ có nghiệm 1 và 3, đồng biến trên $(2; +\\infty)$.",
        false,
        24,
        false,
    ));

    body.push_str(&docx_paragraph(
        "[PHAN III] TRẢ LỜI NGẮN — ĐỊNH DẠNG 4 Ô (Tối đa 4 ký tự: 0-9, '-', ',')",
        true,
        24,
        false,
    ));
    body.push_str(&docx_paragraph(
        "Câu 3 (Điểm: 0 | Chủ đề: Khảo sát chẩn đoán): Tính giá trị biểu thức $\\frac{5}{2}$ dưới dạng số thập phân (câu khảo sát 0 điểm):",
        false,
        24,
        false,
    ));
    body.push_str(&docx_paragraph("@DAP_AN: 2,5", false, 24, false));
    body.push_str(&docx_paragraph(
        "@GOI_Y: Chia 5 cho 2 và dùng dấu phẩy thập phân đúng định dạng trả lời ngắn.",
        false,
        24,
        false,
    ));
    body.push_str(&docx_paragraph(
        "@LOI_GIAI: $5 / 2 = 2,5$ (3 ký tự hợp lệ cho câu trả lời ngắn).",
        false,
        24,
        false,
    ));

    let doc_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>{body}<w:sectPr/></w:body>
</w:document>"#
    );

    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"#;

    let root_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#;

    let doc_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/sample_diagram.png"/>
</Relationships>"#;

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zw = zip::ZipWriter::new(&mut cursor);
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);

        zw.start_file("[Content_Types].xml", opts)
            .map_err(|e| AppError::internal(format!("ZIP err: {e}")))?;
        zw.write_all(content_types.as_bytes())
            .map_err(|e| AppError::internal(format!("ZIP write err: {e}")))?;

        zw.start_file("_rels/.rels", opts)
            .map_err(|e| AppError::internal(format!("ZIP err: {e}")))?;
        zw.write_all(root_rels.as_bytes())
            .map_err(|e| AppError::internal(format!("ZIP write err: {e}")))?;

        zw.start_file("word/_rels/document.xml.rels", opts)
            .map_err(|e| AppError::internal(format!("ZIP err: {e}")))?;
        zw.write_all(doc_rels.as_bytes())
            .map_err(|e| AppError::internal(format!("ZIP write err: {e}")))?;

        zw.start_file("word/media/sample_diagram.png", opts)
            .map_err(|e| AppError::internal(format!("ZIP err: {e}")))?;
        zw.write_all(SAMPLE_DIAGRAM_PNG)
            .map_err(|e| AppError::internal(format!("ZIP write err: {e}")))?;

        zw.start_file("word/document.xml", opts)
            .map_err(|e| AppError::internal(format!("ZIP err: {e}")))?;
        zw.write_all(doc_xml.as_bytes())
            .map_err(|e| AppError::internal(format!("ZIP write err: {e}")))?;

        zw.finish()
            .map_err(|e| AppError::internal(format!("ZIP finish err: {e}")))?;
    }
    Ok(cursor.into_inner())
}

fn col_index_to_excel_letter(mut idx: usize) -> String {
    let mut s = String::new();
    loop {
        let rem = idx % 26;
        s.insert(0, (b'A' + rem as u8) as char);
        if idx < 26 {
            break;
        }
        idx = idx / 26 - 1;
    }
    s
}

fn build_xlsx_sheet_xml(rows: &[Vec<&str>]) -> String {
    let mut sheet_data = String::new();
    for (r_idx, row) in rows.iter().enumerate() {
        let r_num = r_idx + 1;
        sheet_data.push_str(&format!(r#"<row r="{r_num}">"#));
        for (c_idx, val) in row.iter().enumerate() {
            let col_ref = format!("{}{}", col_index_to_excel_letter(c_idx), r_num);
            sheet_data.push_str(&format!(
                r#"<c r="{col_ref}" t="inlineStr"><is><t xml:space="preserve">{}</t></is></c>"#,
                xml_escape(val)
            ));
        }
        sheet_data.push_str("</row>");
    }
    format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>{sheet_data}</sheetData>
</worksheet>"#
    )
}

/// Builds a valid OOXML `.xlsx` official template with 2 sheets (`CauHinhDe` and `DanhSachCauHoi`)
/// branded **MetaLearn AI — Đội ngũ DNT**, verified round-trip with `calamine 0.30`.
pub fn build_official_xlsx_template() -> AppResult<Vec<u8>> {
    let cfg_rows: Vec<Vec<&str>> = vec![
        vec!["ThuocTinh", "GiaTri"],
        vec!["TIEU_DE", "Đề thi mẫu Excel A50 — MetaLearn AI (Đội ngũ DNT)"],
        vec!["MON", "Toán học"],
        vec!["CAP", "THPT"],
        vec!["KHOI", "Lớp 12"],
        vec!["MA_URI", "de-mau-excel-a50-metalearn-ai"],
        vec!["THOI_GIAN", "45"],
        vec!["CHE_DO", "Thi"],
        vec!["MO_TA", "Mẫu Excel chuẩn đề thi THPT phát triển bởi MetaLearn AI — Đội ngũ DNT."],
        vec!["BAN_QUYEN", "© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền."],
        vec!["DIA_CHI", "Xã Nam Cát Tiên, Thành phố Đồng Nai"],
        vec!["EMAIL", "dongnaitechnology.vn@gmail.com"],
        vec!["HOTLINE", "0332484932"],
    ];

    let q_rows: Vec<Vec<&str>> = vec![
        vec![
            "Phan",
            "NoiDung",
            "A",
            "B",
            "C",
            "D",
            "DapAn",
            "Diem",
            "ChuDe",
            "MucDo",
            "GoiY",
            "LoiGiai",
            "Anh",
        ],
        vec![
            "PART_I",
            "Nghiệm của phương trình $2x - 4 = 0$ là:",
            "x = 1",
            "x = 2",
            "x = 3",
            "x = 4",
            "B",
            "0.25",
            "Phương trình bậc nhất",
            "REMEMBER",
            "Chuyển vế và chia cho 2.",
            "2x = 4 => x = 2. Chọn B.",
            "",
        ],
        vec![
            "PART_II",
            "Cho hàm số $y = x^2 - 4x + 3$. Xét các mệnh đề sau:",
            "Đồ thị là parabol có bề lõm hướng lên.",
            "Đỉnh parabol là I(2; 1).",
            "Cắt trục hoành tại x = 1 và x = 3.",
            "Nghịch biến trên (2; +∞).",
            "Đ,S,Đ,S",
            "1.0",
            "Hàm số bậc hai",
            "UNDERSTAND",
            "Kiểm tra tọa độ đỉnh I(-b/2a; -Δ/4a).",
            "Đỉnh là I(2; -1), nghiệm 1 và 3, đồng biến trên (2; +∞).",
            "",
        ],
        vec![
            "PART_III",
            "Tính giá trị $5 / 2$ dưới dạng số thập phân (câu khảo sát 0 điểm):",
            "",
            "",
            "",
            "",
            "2,5",
            "0",
            "Số thập phân",
            "APPLY",
            "Dùng dấu phẩy đúng định dạng trả lời ngắn.",
            "5 / 2 = 2,5.",
            "",
        ],
    ];

    let sheet1_xml = build_xlsx_sheet_xml(&cfg_rows);
    let sheet2_xml = build_xlsx_sheet_xml(&q_rows);

    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>"#;

    let root_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"#;

    let workbook_xml = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="CauHinhDe" sheetId="1" r:id="rId1"/>
    <sheet name="DanhSachCauHoi" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>"#;

    let workbook_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"#;

    let styles_xml = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>
</styleSheet>"#;

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zw = zip::ZipWriter::new(&mut cursor);
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);

        for (path, content) in [
            ("[Content_Types].xml", content_types),
            ("_rels/.rels", root_rels),
            ("xl/workbook.xml", workbook_xml),
            ("xl/_rels/workbook.xml.rels", workbook_rels),
            ("xl/styles.xml", styles_xml),
            ("xl/worksheets/sheet1.xml", sheet1_xml.as_str()),
            ("xl/worksheets/sheet2.xml", sheet2_xml.as_str()),
        ] {
            zw.start_file(path, opts)
                .map_err(|e| AppError::internal(format!("XLSX ZIP err: {e}")))?;
            zw.write_all(content.as_bytes())
                .map_err(|e| AppError::internal(format!("XLSX write err: {e}")))?;
        }
        zw.finish()
            .map_err(|e| AppError::internal(format!("XLSX finish err: {e}")))?;
    }
    Ok(cursor.into_inner())
}

/// Builds a complete official JSON exam template branded **MetaLearn AI — Đội ngũ DNT**.
pub fn build_official_json_template() -> String {
    let payload = json!({
        "brand": "MetaLearn AI — Đội ngũ DNT",
        "copyright": "© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.",
        "address": "Xã Nam Cát Tiên, Thành phố Đồng Nai",
        "email": "dongnaitechnology.vn@gmail.com",
        "hotline": "0332484932",
        "metadata": {
            "title": "Đề minh họa JSON A50 — MetaLearn AI (Đội ngũ DNT)",
            "description": "Mẫu JSON chuẩn cấu trúc Bộ GD&ĐT 2025+ hỗ trợ 4 dạng câu hỏi và điểm 0 chẩn đoán.",
            "subject": "Toán học",
            "education_level": "THPT",
            "grade_level": "Lớp 12",
            "custom_slug": "de-minh-hoa-json-a50-metalearn-ai",
            "duration_minutes": 0,
            "mode": "PRACTICE",
            "review_policy": "IMMEDIATE_FULL"
        },
        "questions": [
            {
                "section": "PART_I",
                "question_type": "MCQ_SINGLE",
                "content": "Nghiệm của phương trình $2x - 4 = 0$ là:",
                "options": ["$x = 1$", "$x = 2$", "$x = 3$", "$x = 4$"],
                "correct_index": 1,
                "points_centi": 25,
                "topic_tag": "Phương trình bậc nhất",
                "cognitive_level": "REMEMBER",
                "hint": "Chuyển -4 sang vế phải và chia cho 2.",
                "explanation": "Ta có $2x = 4 \\Rightarrow x = 2$. Chọn B."
            },
            {
                "section": "PART_II",
                "question_type": "TRUE_FALSE_GROUP",
                "content": "Cho hàm số $y = x^2 - 4x + 3$. Xét tính Đúng/Sai:",
                "true_false_items": [
                    { "id": "a", "content": "Đồ thị là parabol bề lõm hướng lên trên.", "is_true": true },
                    { "id": "b", "content": "Đỉnh parabol là $I(2; 1)$.", "is_true": false },
                    { "id": "c", "content": "Đồ thị cắt trục hoành tại $x = 1$ và $x = 3$.", "is_true": true },
                    { "id": "d", "content": "Hàm số nghịch biến trên $(2; +\\infty)$.", "is_true": false }
                ],
                "points_centi": 100,
                "topic_tag": "Hàm số bậc hai",
                "cognitive_level": "UNDERSTAND",
                "explanation": "Đỉnh là $I(2; -1)$, cắt Ox tại 1 và 3."
            },
            {
                "section": "PART_III",
                "question_type": "SHORT_ANSWER",
                "content": "Tính giá trị $\\frac{5}{2}$ dưới dạng số thập phân (câu khảo sát 0 điểm):",
                "accepted_answers": ["2,5"],
                "points_centi": 0,
                "topic_tag": "Số học",
                "cognitive_level": "APPLY",
                "hint": "Dùng dấu phẩy thập phân đúng định dạng trả lời ngắn.",
                "explanation": "$5/2 = 2,5$."
            }
        ]
    });
    serde_json::to_string_pretty(&payload).unwrap_or_else(|_| "{}".to_string())
}

/// Builds a complete official Markdown/Text exam template branded **MetaLearn AI — Đội ngũ DNT**.
pub fn build_official_markdown_template() -> String {
    r#"# MẪU ĐỀ THI CHUẨN THPT — MetaLearn AI — Đội ngũ DNT
# © 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.
# Địa chỉ: Xã Nam Cát Tiên, Thành phố Đồng Nai | Email: dongnaitechnology.vn@gmail.com | Hotline: 0332484932

@TIEU_DE: Đề minh họa Markdown A50 — MetaLearn AI (Đội ngũ DNT)
@MON: Toán học
@CAP: THPT
@KHOI: Lớp 12
@MA_URI: de-minh-hoa-markdown-a50-metalearn-ai
@THOI_GIAN: 50
@CHE_DO: Thi
@DE_CON: 3 câu / 10 điểm
@MO_TA: Mẫu Markdown chuẩn cấu trúc 3 phần A50 — biên soạn bởi MetaLearn AI — Đội ngũ DNT.

[PHAN I] TRẮC NGHIỆM NHIỀU LỰA CHỌN (Điểm: 0.25)

Câu 1 (Điểm: 0.25 | Chủ đề: Phương trình bậc nhất): Nghiệm của phương trình $2x - 4 = 0$ là:
A. $x = 1$
*B. $x = 2$
C. $x = 3$
D. $x = 4$
@GOI_Y: Chuyển -4 sang vế phải rồi chia hai vế cho 2.
@LOI_GIAI: Ta có $2x - 4 = 0 \Leftrightarrow x = 2$. Chọn B.

[PHAN II] TRẮC NGHIỆM ĐÚNG/SAI (Điểm: 1.0)

Câu 2 (Điểm: 1.0 | Chủ đề: Hàm số bậc hai): Cho hàm số $y = x^2 - 4x + 3$. Xét các mệnh đề sau:
*a) Đồ thị hàm số là parabol có bề lõm hướng lên trên.
b) Đỉnh của parabol có tọa độ $I(2; 1)$.
*c) Đồ thị cắt trục hoành tại $x = 1$ và $x = 3$.
d) Hàm số nghịch biến trên $(2; +\infty)$.
@LOI_GIAI: Đỉnh parabol là $I(2; -1)$, đồ thị cắt trục hoành tại $x = 1$ và $x = 3$.

[PHAN III] TRẢ LỜI NGẮN — ĐỊNH DẠNG 4 Ô (Điểm: 0.5)

Câu 3 (Điểm: 0 | Chủ đề: Khảo sát chẩn đoán): Tính giá trị $\frac{5}{2}$ dưới dạng số thập phân (câu 0 điểm):
@DAP_AN: 2,5
@GOI_Y: Viết bằng dấu phẩy thập phân đúng định dạng trả lời ngắn (tối đa 4 ký tự).
@LOI_GIAI: $5 / 2 = 2,5$.
"#
    .to_string()
}

/// Exports a clean B&W Vietnam Ministry (Bộ GD&ĐT) Times New Roman 12pt print-ready `.docx` exam paper
/// split by Part I / II / III / IV + Answer Key & Grading Table page (MetaLearn AI — Đội ngũ DNT).
pub fn build_print_exam_docx(exam: &Exam) -> AppResult<Vec<u8>> {
    let mut body = String::new();
    let duration_label = if exam.duration_minutes == 0 {
        "Không giới hạn thời gian".to_string()
    } else {
        format!("{} phút (không kể thời gian phát đề)", exam.duration_minutes)
    };
    let grade_label = if !exam.grade_level.trim().is_empty() {
        exam.grade_level.as_str()
    } else {
        exam.grade.as_str()
    };

    body.push_str(&docx_paragraph(
        "BỘ GIÁO DỤC VÀ ĐÀO TẠO — ĐỀ KIỂM TRA CHUẨN THPT",
        true,
        24,
        true,
    ));
    body.push_str(&docx_paragraph(&exam.title.to_uppercase(), true, 28, true));
    body.push_str(&docx_paragraph(
        &format!(
            "Môn: {} | Khối/Lớp: {} | Thời gian làm bài: {} | Mã đề: {}",
            if exam.subject.trim().is_empty() { "Tổng hợp" } else { exam.subject.trim() },
            if grade_label.trim().is_empty() { "Tự do" } else { grade_label.trim() },
            duration_label,
            exam.share_code
        ),
        false,
        22,
        true,
    ));
    body.push_str(&docx_paragraph(
        "Họ và tên thí sinh: ....................................................   Số báo danh: ......................   Lớp: ............",
        false,
        24,
        false,
    ));

    let sections = [
        (ExamSection::PartI, "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn. Thí sinh trả lời từ câu 1 đến hết phần I. Mỗi câu hỏi thí sinh chỉ chọn một phương án."),
        (ExamSection::PartIi, "PHẦN II. Câu trắc nghiệm đúng sai. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai."),
        (ExamSection::PartIii, "PHẦN III. Câu trắc nghiệm trả lời ngắn (tối đa 4 ký tự)."),
        (ExamSection::PartIv, "PHẦN IV. Tự luận."),
    ];

    let mut answer_rows: Vec<(String, String, String)> = Vec::new();
    let mut total_points_centi = 0i64;

    for (sec, heading) in sections {
        let qs: Vec<&Question> = exam
            .questions
            .iter()
            .filter(|q| q.effective_section() == sec)
            .collect();
        if qs.is_empty() {
            continue;
        }
        body.push_str(&docx_paragraph(heading, true, 24, false));

        for (idx, q) in qs.iter().enumerate() {
            let num = idx + 1;
            let pts = q.effective_points_centi();
            total_points_centi += pts;
            let pts_str = format!("{:.2}", centi_to_points(pts));
            body.push_str(&docx_paragraph(
                &format!("Câu {num} ({pts_str} điểm): {}", q.content),
                true,
                24,
                false,
            ));
            match q.question_type {
                QuestionType::McqSingle => {
                    for (oi, opt) in q.options.iter().enumerate() {
                        let letter = (b'A' + (oi.min(25) as u8)) as char;
                        body.push_str(&docx_paragraph(&format!("    {letter}. {opt}"), false, 24, false));
                    }
                    let cor = (b'A' + (q.correct_index.min(25) as u8)) as char;
                    answer_rows.push((format!("Phần I — Câu {num}"), cor.to_string(), pts_str));
                }
                QuestionType::TrueFalseGroup => {
                    let mut key_parts = Vec::new();
                    for item in &q.true_false_items {
                        body.push_str(&docx_paragraph(
                            &format!("    {}) {}", item.id, item.content),
                            false,
                            24,
                            false,
                        ));
                        key_parts.push(format!("{}-{}", item.id, if item.is_true { "Đ" } else { "S" }));
                    }
                    answer_rows.push((format!("Phần II — Câu {num}"), key_parts.join(", "), pts_str));
                }
                QuestionType::ShortAnswer => {
                    body.push_str(&docx_paragraph("    Đáp án (A50 - 4 ô): [   ][   ][   ][   ]", false, 24, false));
                    let key = q.accepted_answers.join(" ; ");
                    answer_rows.push((format!("Phần III — Câu {num}"), key, pts_str));
                }
                QuestionType::Essay => {
                    body.push_str(&docx_paragraph("    (Trình bày lời giải chi tiết vào giấy thi)", false, 24, false));
                    let key = q.sample_answer.clone().unwrap_or_else(|| "Chấm theo biểu điểm".to_string());
                    answer_rows.push((format!("Phần IV — Câu {num}"), key.chars().take(120).collect(), pts_str));
                }
            }
        }
    }

    body.push_str(&docx_paragraph("---------- HẾT ----------", true, 24, true));
    // Page break + Answer Key & Grading Table
    body.push_str(r#"<w:p><w:r><w:br w:type="page"/></w:r></w:p>"#);
    body.push_str(&docx_paragraph(
        &format!("ĐÁP ÁN & BIỂU ĐIỂM CHẤM THI — {}", exam.title.to_uppercase()),
        true,
        26,
        true,
    ));
    body.push_str(&docx_paragraph(
        &format!("Tổng số câu: {} | Tổng điểm tối đa: {:.2} điểm", exam.questions.len(), centi_to_points(total_points_centi)),
        false,
        22,
        true,
    ));

    body.push_str(r#"<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:left w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/><w:right w:val="single" w:sz="4" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:color="000000"/></w:tblBorders></w:tblPr>"#);
    body.push_str(&format!(
        "<w:tr><w:tc>{}</w:tc><w:tc>{}</w:tc><w:tc>{}</w:tc></w:tr>",
        docx_paragraph("Câu", true, 22, true),
        docx_paragraph("Đáp án đúng", true, 22, true),
        docx_paragraph("Điểm", true, 22, true),
    ));
    for (label, ans, pts) in answer_rows {
        body.push_str(&format!(
            "<w:tr><w:tc>{}</w:tc><w:tc>{}</w:tc><w:tc>{}</w:tc></w:tr>",
            docx_paragraph(&label, false, 22, false),
            docx_paragraph(&ans, true, 22, true),
            docx_paragraph(&pts, false, 22, true),
        ));
    }
    body.push_str("</w:tbl>");
    body.push_str(&docx_paragraph(
        "Xuất bản từ nền tảng MetaLearn AI — Phát triển bởi Đội ngũ DNT.",
        false,
        20,
        true,
    ));

    let doc_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>{body}<w:sectPr/></w:body>
</w:document>"#
    );
    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"#;
    let root_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#;

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zw = zip::ZipWriter::new(&mut cursor);
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        for (path, content) in [
            ("[Content_Types].xml", content_types),
            ("_rels/.rels", root_rels),
            ("word/document.xml", doc_xml.as_str()),
        ] {
            zw.start_file(path, opts)
                .map_err(|e| AppError::internal(format!("DOCX ZIP err: {e}")))?;
            zw.write_all(content.as_bytes())
                .map_err(|e| AppError::internal(format!("DOCX write err: {e}")))?;
        }
        zw.finish()
            .map_err(|e| AppError::internal(format!("DOCX finish err: {e}")))?;
    }
    Ok(cursor.into_inner())
}

/// Exports a clean B&W print-ready HTML exam paper (Times New Roman 12pt, `@media print` page breaks)
/// split by Part I / II / III / IV + Answer Key & Grading Table page (MetaLearn AI — Đội ngũ DNT).
pub fn build_print_exam_html(exam: &Exam) -> String {
    let duration_label = if exam.duration_minutes == 0 {
        "Không giới hạn thời gian".to_string()
    } else {
        format!("{} phút (không kể thời gian phát đề)", exam.duration_minutes)
    };
    let grade_label = if !exam.grade_level.trim().is_empty() {
        exam.grade_level.as_str()
    } else {
        exam.grade.as_str()
    };

    let mut sections_html = String::new();
    let mut key_rows_html = String::new();
    let mut total_points_centi = 0i64;

    let sections = [
        (ExamSection::PartI, "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn"),
        (ExamSection::PartIi, "PHẦN II. Câu trắc nghiệm đúng sai"),
        (ExamSection::PartIii, "PHẦN III. Câu trắc nghiệm trả lời ngắn"),
        (ExamSection::PartIv, "PHẦN IV. Tự luận"),
    ];

    for (sec, heading) in sections {
        let qs: Vec<&Question> = exam
            .questions
            .iter()
            .filter(|q| q.effective_section() == sec)
            .collect();
        if qs.is_empty() {
            continue;
        }
        sections_html.push_str(&format!("<h2>{}</h2>", html_escape(heading)));
        for (idx, q) in qs.iter().enumerate() {
            let num = idx + 1;
            let pts = q.effective_points_centi();
            total_points_centi += pts;
            let pts_str = format!("{:.2}", centi_to_points(pts));
            sections_html.push_str(&format!(
                r#"<div class="question"><p><strong>Câu {num}</strong> <span class="pts">({pts_str} điểm)</span>: {}</p>"#,
                html_escape(&q.content)
            ));
            if let Some(ref img) = q.image_url {
                if !img.trim().is_empty() {
                    sections_html.push_str(&format!(
                        r#"<div class="q-img"><img src="{}" alt="Minh họa câu {num}" /></div>"#,
                        html_escape(img)
                    ));
                }
            }
            match q.question_type {
                QuestionType::McqSingle => {
                    sections_html.push_str(r#"<div class="options">"#);
                    for (oi, opt) in q.options.iter().enumerate() {
                        let letter = (b'A' + (oi.min(25) as u8)) as char;
                        sections_html.push_str(&format!(
                            "<div><strong>{letter}.</strong> {}</div>",
                            html_escape(opt)
                        ));
                    }
                    sections_html.push_str("</div>");
                    let cor = (b'A' + (q.correct_index.min(25) as u8)) as char;
                    key_rows_html.push_str(&format!(
                        "<tr><td>Phần I — Câu {num}</td><td class=\"center\"><strong>{cor}</strong></td><td class=\"center\">{pts_str}</td></tr>"
                    ));
                }
                QuestionType::TrueFalseGroup => {
                    sections_html.push_str(r#"<div class="tf-list">"#);
                    let mut keys = Vec::new();
                    for item in &q.true_false_items {
                        sections_html.push_str(&format!(
                            "<div><strong>{})</strong> {}</div>",
                            html_escape(&item.id),
                            html_escape(&item.content)
                        ));
                        keys.push(format!("{}-{}", item.id, if item.is_true { "Đ" } else { "S" }));
                    }
                    sections_html.push_str("</div>");
                    key_rows_html.push_str(&format!(
                        "<tr><td>Phần II — Câu {num}</td><td class=\"center\"><strong>{}</strong></td><td class=\"center\">{pts_str}</td></tr>",
                        html_escape(&keys.join(", "))
                    ));
                }
                QuestionType::ShortAnswer => {
                    sections_html.push_str(
                        r#"<div class="a50-boxes">Trả lời (A50): <span></span><span></span><span></span><span></span></div>"#,
                    );
                    let key = q.accepted_answers.join(" ; ");
                    key_rows_html.push_str(&format!(
                        "<tr><td>Phần III — Câu {num}</td><td class=\"center\"><strong>{}</strong></td><td class=\"center\">{pts_str}</td></tr>",
                        html_escape(&key)
                    ));
                }
                QuestionType::Essay => {
                    sections_html.push_str(r#"<div class="essay-lines"></div>"#);
                    let key = q
                        .sample_answer
                        .as_deref()
                        .unwrap_or("Chấm theo biểu điểm");
                    key_rows_html.push_str(&format!(
                        "<tr><td>Phần IV — Câu {num}</td><td>{}</td><td class=\"center\">{pts_str}</td></tr>",
                        html_escape(key)
                    ));
                }
            }
            sections_html.push_str("</div>");
        }
    }

    format!(
        r#"<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>{title} — MetaLearn AI (Đội ngũ DNT)</title>
<style>
  @page {{ size: A4; margin: 18mm 18mm 18mm 20mm; }}
  body {{ font-family: "Times New Roman", Times, serif; font-size: 12pt; line-height: 1.45; color: #000; background: #fff; max-width: 210mm; margin: 0 auto; padding: 16px; }}
  .header-grid {{ display: flex; justify-content: space-between; border-bottom: 1.5px solid #000; padding-bottom: 8px; margin-bottom: 14px; }}
  .header-left, .header-right {{ text-align: center; }}
  .header-left {{ width: 42%; }} .header-right {{ width: 56%; }}
  h1 {{ font-size: 14pt; text-transform: uppercase; margin: 4px 0; }}
  h2 {{ font-size: 12.5pt; margin: 16px 0 8px; text-transform: uppercase; }}
  .meta-line {{ margin: 6px 0 12px; font-style: italic; }}
  .question {{ margin-bottom: 10px; page-break-inside: avoid; }}
  .pts {{ font-weight: normal; font-size: 11pt; }}
  .options {{ display: grid; grid-template-columns: 1fr 1fr; gap: 4px 18px; margin-left: 16px; }}
  .tf-list {{ margin-left: 16px; }}
  .a50-boxes {{ margin: 6px 0 0 16px; }}
  .a50-boxes span {{ display: inline-block; width: 22px; height: 22px; border: 1px solid #000; margin-right: 4px; vertical-align: middle; }}
  .essay-lines {{ height: 60px; border-bottom: 1px dotted #444; margin: 6px 16px; }}
  .q-img img {{ max-width: 70%; max-height: 220px; border: 1px solid #ccc; margin: 6px 0; }}
  .end-mark {{ text-align: center; font-weight: bold; margin: 24px 0 12px; }}
  .page-break {{ page-break-before: always; border-top: 2px dashed #999; padding-top: 16px; margin-top: 24px; }}
  @media print {{ .page-break {{ border-top: none; padding-top: 0; margin-top: 0; }} .no-print {{ display: none; }} }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 12px; }}
  th, td {{ border: 1px solid #000; padding: 6px 8px; text-align: left; }}
  th {{ background: #f2f2f2; text-align: center; }}
  .center {{ text-align: center; }}
  .footer {{ margin-top: 20px; font-size: 10pt; text-align: center; color: #333; }}
</style>
</head>
<body>
  <div class="header-grid">
    <div class="header-left">
      <div><strong>BỘ GIÁO DỤC VÀ ĐÀO TẠO</strong></div>
      <div>ĐỀ KIỂM TRA CHUẨN THPT</div>
      <div>Mã đề: <strong>{code}</strong></div>
    </div>
    <div class="header-right">
      <h1>{title}</h1>
      <div>Môn: <strong>{subject}</strong> — Khối/Lớp: <strong>{grade}</strong></div>
      <div>Thời gian làm bài: {duration}</div>
    </div>
  </div>
  <div class="meta-line">Họ và tên thí sinh: .................................................... &nbsp;&nbsp; SBD: .................. &nbsp;&nbsp; Lớp: ..........</div>
  {sections_html}
  <div class="end-mark">---------- HẾT ----------</div>

  <div class="page-break">
    <h1 style="text-align:center;">ĐÁP ÁN &amp; BIỂU ĐIỂM CHẤM THI</h1>
    <p style="text-align:center;">Đề: {title} | Tổng số câu: {q_count} | Tổng điểm: {total_pts:.2} điểm</p>
    <table>
      <thead>
        <tr><th>Câu</th><th>Đáp án đúng</th><th>Điểm</th></tr>
      </thead>
      <tbody>{key_rows_html}</tbody>
    </table>
    <div class="footer">© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.</div>
  </div>
</body>
</html>"#,
        title = html_escape(&exam.title),
        code = html_escape(&exam.share_code),
        subject = html_escape(if exam.subject.trim().is_empty() { "Tổng hợp" } else { exam.subject.trim() }),
        grade = html_escape(if grade_label.trim().is_empty() { "Tự do" } else { grade_label.trim() }),
        duration = html_escape(&duration_label),
        sections_html = sections_html,
        q_count = exam.questions.len(),
        total_pts = centi_to_points(total_points_centi),
        key_rows_html = key_rows_html,
    )
}

fn wrap_minimal_docx_xml(body_xml: &str) -> AppResult<Vec<u8>> {
    let doc_xml = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>{body_xml}<w:sectPr/></w:body>
</w:document>"#
    );
    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"#;
    let root_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#;

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zw = zip::ZipWriter::new(&mut cursor);
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        for (path, content) in [
            ("[Content_Types].xml", content_types),
            ("_rels/.rels", root_rels),
            ("word/document.xml", doc_xml.as_str()),
        ] {
            zw.start_file(path, opts)
                .map_err(|e| AppError::internal(format!("DOCX ZIP err: {e}")))?;
            zw.write_all(content.as_bytes())
                .map_err(|e| AppError::internal(format!("DOCX write err: {e}")))?;
        }
        zw.finish()
            .map_err(|e| AppError::internal(format!("DOCX finish err: {e}")))?;
    }
    Ok(cursor.into_inner())
}

fn append_variant_docx_body(exam: &Exam, variant: &ExamVariantData, body: &mut String) {
    let org_label = if exam.organization.trim().is_empty() {
        "BỘ GIÁO DỤC VÀ ĐÀO TẠO — ĐỀ KIỂM TRA CHUẨN THPT"
    } else {
        exam.organization.trim()
    };
    let duration_label = if exam.duration_minutes == 0 {
        "Không giới hạn thời gian".to_string()
    } else {
        format!("{} phút (không kể thời gian phát đề)", exam.duration_minutes)
    };
    let grade_label = if !exam.grade_level.trim().is_empty() {
        exam.grade_level.as_str()
    } else {
        exam.grade.as_str()
    };

    body.push_str(&docx_paragraph(org_label, true, 24, true));
    body.push_str(&docx_paragraph(&exam.title.to_uppercase(), true, 28, true));
    body.push_str(&docx_paragraph(
        &format!(
            "Môn: {} | Khối/Lớp: {} | Thời gian: {} | MÃ ĐỀ: {}",
            if exam.subject.trim().is_empty() {
                "Tổng hợp"
            } else {
                exam.subject.trim()
            },
            if grade_label.trim().is_empty() {
                "Tự do"
            } else {
                grade_label.trim()
            },
            duration_label,
            variant.code
        ),
        true,
        22,
        true,
    ));
    body.push_str(&docx_paragraph(
        "Họ và tên thí sinh: ....................................................   Số báo danh: ......................   Lớp: ............",
        false,
        22,
        false,
    ));

    let sections = [
        (ExamSection::PartI, "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn."),
        (ExamSection::PartIi, "PHẦN II. Câu trắc nghiệm đúng sai."),
        (ExamSection::PartIii, "PHẦN III. Câu trắc nghiệm trả lời ngắn (tối đa 4 ký tự)."),
        (ExamSection::PartIv, "PHẦN IV. Tự luận."),
    ];

    let passage_map: HashMap<&str, &crate::models::ReadingPassage> = variant
        .passages
        .iter()
        .map(|p| (p.id.as_str(), p))
        .collect();
    let mut rendered_passages: std::collections::HashSet<&str> = std::collections::HashSet::new();

    for (sec, heading) in sections {
        let sec_qs: Vec<(usize, &Question)> = variant
            .questions
            .iter()
            .enumerate()
            .filter(|(_, q)| q.effective_section() == sec)
            .collect();
        if sec_qs.is_empty() {
            continue;
        }
        body.push_str(&docx_paragraph(heading, true, 24, false));

        for (global_idx, q) in sec_qs {
            if let Some(pid) = q.passage_id.as_deref() {
                if rendered_passages.insert(pid) {
                    if let Some(p) = passage_map.get(pid) {
                        if !p.title.trim().is_empty() {
                            body.push_str(&docx_paragraph(&p.title, true, 22, false));
                        }
                        for line in p.content.lines() {
                            if !line.trim().is_empty() {
                                body.push_str(&docx_paragraph(line.trim(), false, 22, false));
                            }
                        }
                    }
                }
            }

            let num = global_idx + 1;
            let pts_str = format!("{:.2}", centi_to_points(q.effective_points_centi()));
            body.push_str(&docx_paragraph(
                &format!("Câu {num} ({pts_str} điểm): {}", q.content),
                true,
                24,
                false,
            ));

            match q.question_type {
                QuestionType::McqSingle => {
                    for (oi, opt) in q.options.iter().enumerate() {
                        let letter = (b'A' + (oi.min(25) as u8)) as char;
                        body.push_str(&docx_paragraph(
                            &format!("    {letter}. {opt}"),
                            false,
                            24,
                            false,
                        ));
                    }
                }
                QuestionType::TrueFalseGroup => {
                    for item in &q.true_false_items {
                        body.push_str(&docx_paragraph(
                            &format!("    {}) {}", item.id, item.content),
                            false,
                            24,
                            false,
                        ));
                    }
                }
                QuestionType::ShortAnswer => {
                    body.push_str(&docx_paragraph(
                        "    Đáp án (A50 - 4 ô): [   ][   ][   ][   ]",
                        false,
                        24,
                        false,
                    ));
                }
                QuestionType::Essay => {
                    body.push_str(&docx_paragraph(
                        "    (Trình bày lời giải chi tiết vào giấy thi)",
                        false,
                        24,
                        false,
                    ));
                }
            }
        }
    }

    body.push_str(&docx_paragraph(
        &format!("---------- HẾT MÃ ĐỀ {} ----------", variant.code),
        true,
        24,
        true,
    ));
}

fn append_master_key_docx_body(exam: &Exam, variants: &ExamVariantsData, body: &mut String) {
    body.push_str(&docx_paragraph(
        &format!("BẢNG ĐÁP ÁN TỔNG HỢP — {}", exam.title.to_uppercase()),
        true,
        26,
        true,
    ));
    body.push_str(&docx_paragraph(
        &format!(
            "Số mã đề: {} ({}) | Tổng số câu: {}",
            variants.variant_count,
            variants.codes.join(", "),
            exam.questions.len()
        ),
        false,
        22,
        true,
    ));

    body.push_str(r#"<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:left w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/><w:right w:val="single" w:sz="4" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:color="000000"/></w:tblBorders></w:tblPr>"#);

    body.push_str("<w:tr>");
    body.push_str(&format!("<w:tc>{}</w:tc>", docx_paragraph("Câu", true, 20, true)));
    body.push_str(&format!("<w:tc>{}</w:tc>", docx_paragraph("Phần", true, 20, true)));
    for code in &variants.codes {
        body.push_str(&format!(
            "<w:tc>{}</w:tc>",
            docx_paragraph(&format!("Mã {code}"), true, 20, true)
        ));
    }
    body.push_str("</w:tr>");

    for row in &variants.master_answer_key_matrix {
        body.push_str("<w:tr>");
        body.push_str(&format!(
            "<w:tc>{}</w:tc>",
            docx_paragraph(&format!("{}", row.question_number), true, 20, true)
        ));
        body.push_str(&format!(
            "<w:tc>{}</w:tc>",
            docx_paragraph(&row.section, false, 18, true)
        ));
        for code in &variants.codes {
            let ans = row
                .answers_by_code
                .get(code)
                .map(String::as_str)
                .unwrap_or("-");
            body.push_str(&format!("<w:tc>{}</w:tc>", docx_paragraph(ans, false, 20, true)));
        }
        body.push_str("</w:tr>");
    }
    body.push_str("</w:tbl>");
    body.push_str(&docx_paragraph(
        "© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.",
        false,
        20,
        true,
    ));
}

/// Builds a single B&W ink-saving printable `.docx` containing ALL shuffled variants separated by
/// page breaks + a Master Cross-Code Answer Key Matrix at the end.
pub fn build_variants_combined_docx(
    exam: &Exam,
    variants: &ExamVariantsData,
) -> AppResult<Vec<u8>> {
    let mut body = String::new();
    for (idx, v) in variants.variants.iter().enumerate() {
        if idx > 0 {
            body.push_str(r#"<w:p><w:r><w:br w:type="page"/></w:r></w:p>"#);
        }
        append_variant_docx_body(exam, v, &mut body);
    }
    if !variants.variants.is_empty() {
        body.push_str(r#"<w:p><w:r><w:br w:type="page"/></w:r></w:p>"#);
    }
    append_master_key_docx_body(exam, variants, &mut body);
    wrap_minimal_docx_xml(&body)
}

/// Builds a `.zip` archive containing individual `MaDe_101.docx`..`MaDe_10N.docx` files
/// PLUS `BangDapAn_TongHop.docx`.
pub fn build_variants_zip(exam: &Exam, variants: &ExamVariantsData) -> AppResult<Vec<u8>> {
    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zw = zip::ZipWriter::new(&mut cursor);
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);

        for v in &variants.variants {
            let mut body = String::new();
            append_variant_docx_body(exam, v, &mut body);
            let docx_bytes = wrap_minimal_docx_xml(&body)?;
            let safe_code: String = v
                .code
                .chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .collect();
            zw.start_file(format!("MaDe_{safe_code}.docx"), opts)
                .map_err(|e| AppError::internal(format!("Variants ZIP err: {e}")))?;
            zw.write_all(&docx_bytes)
                .map_err(|e| AppError::internal(format!("Variants ZIP write err: {e}")))?;
        }

        let mut key_body = String::new();
        append_master_key_docx_body(exam, variants, &mut key_body);
        let key_docx = wrap_minimal_docx_xml(&key_body)?;
        zw.start_file("BangDapAn_TongHop.docx", opts)
            .map_err(|e| AppError::internal(format!("Variants ZIP key err: {e}")))?;
        zw.write_all(&key_docx)
            .map_err(|e| AppError::internal(format!("Variants ZIP key write err: {e}")))?;

        zw.finish()
            .map_err(|e| AppError::internal(format!("Variants ZIP finish err: {e}")))?;
    }
    Ok(cursor.into_inner())
}

/// Builds a B&W ink-saving print-ready HTML document containing all shuffled exam codes
/// separated by `@media print` page breaks + Master Cross-Code Answer Key table.
/// Strictly HTML-escapes EVERY user-controlled field to prevent XSS.
pub fn build_variants_print_html(exam: &Exam, variants: &ExamVariantsData) -> String {
    let org_label = if exam.organization.trim().is_empty() {
        "BỘ GIÁO DỤC VÀ ĐÀO TẠO"
    } else {
        exam.organization.trim()
    };
    let duration_label = if exam.duration_minutes == 0 {
        "Không giới hạn thời gian".to_string()
    } else {
        format!("{} phút", exam.duration_minutes)
    };
    let grade_label = if !exam.grade_level.trim().is_empty() {
        exam.grade_level.as_str()
    } else {
        exam.grade.as_str()
    };
    let subject_label = if exam.subject.trim().is_empty() {
        "Tổng hợp"
    } else {
        exam.subject.trim()
    };

    let sections = [
        (ExamSection::PartI, "PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn"),
        (ExamSection::PartIi, "PHẦN II. Câu trắc nghiệm đúng sai"),
        (ExamSection::PartIii, "PHẦN III. Câu trắc nghiệm trả lời ngắn"),
        (ExamSection::PartIv, "PHẦN IV. Tự luận"),
    ];

    let mut pages_html = String::new();
    for (v_idx, v) in variants.variants.iter().enumerate() {
        let break_cls = if v_idx == 0 { "variant-sheet" } else { "variant-sheet page-break" };
        pages_html.push_str(&format!(
            r#"<section class="{break_cls}">
  <div class="header-grid">
    <div class="header-left">
      <div><strong>{org}</strong></div>
      <div>ĐỀ KIỂM TRA CHUẨN THPT</div>
      <div class="code-box">MÃ ĐỀ: <strong>{code}</strong></div>
    </div>
    <div class="header-right">
      <h1>{title}</h1>
      <div>Môn: <strong>{subject}</strong> — Khối/Lớp: <strong>{grade}</strong></div>
      <div>Thời gian làm bài: {duration}</div>
    </div>
  </div>
  <div class="meta-line">Họ và tên thí sinh: ................................................ &nbsp;&nbsp; SBD: ................ &nbsp;&nbsp; Lớp: ..........</div>"#,
            org = html_escape(org_label),
            code = html_escape(&v.code),
            title = html_escape(&exam.title),
            subject = html_escape(subject_label),
            grade = html_escape(if grade_label.trim().is_empty() { "Tự do" } else { grade_label.trim() }),
            duration = html_escape(&duration_label),
        ));

        let passage_map: HashMap<&str, &crate::models::ReadingPassage> = v
            .passages
            .iter()
            .map(|p| (p.id.as_str(), p))
            .collect();
        let mut rendered_passages: std::collections::HashSet<&str> =
            std::collections::HashSet::new();

        for (sec, heading) in sections {
            let sec_qs: Vec<(usize, &Question)> = v
                .questions
                .iter()
                .enumerate()
                .filter(|(_, q)| q.effective_section() == sec)
                .collect();
            if sec_qs.is_empty() {
                continue;
            }
            pages_html.push_str(&format!("<h2>{}</h2>", html_escape(heading)));

            for (global_idx, q) in sec_qs {
                if let Some(pid) = q.passage_id.as_deref() {
                    if rendered_passages.insert(pid) {
                        if let Some(p) = passage_map.get(pid) {
                            pages_html.push_str(r#"<div class="passage">"#);
                            if !p.title.trim().is_empty() {
                                pages_html.push_str(&format!(
                                    "<div class=\"passage-title\"><strong>{}</strong></div>",
                                    html_escape(&p.title)
                                ));
                            }
                            pages_html.push_str(&format!(
                                "<div class=\"passage-body\">{}</div></div>",
                                html_escape(&p.content).replace('\n', "<br/>")
                            ));
                        }
                    }
                }

                let num = global_idx + 1;
                let pts_str = format!("{:.2}", centi_to_points(q.effective_points_centi()));
                pages_html.push_str(&format!(
                    r#"<div class="question"><p><strong>Câu {num}</strong> <span class="pts">({pts_str} điểm)</span>: {}</p>"#,
                    html_escape(&q.content)
                ));
                if let Some(safe_img) = q.image_url.as_deref().and_then(sanitize_print_img_url) {
                    pages_html.push_str(&format!(
                        r#"<div class="q-img"><img src="{}" alt="Minh họa câu {num}" /></div>"#,
                        html_escape(safe_img)
                    ));
                }

                match q.question_type {
                    QuestionType::McqSingle => {
                        pages_html.push_str(r#"<div class="options">"#);
                        for (oi, opt) in q.options.iter().enumerate() {
                            let letter = (b'A' + (oi.min(25) as u8)) as char;
                            pages_html.push_str(&format!(
                                "<div><strong>{letter}.</strong> {}</div>",
                                html_escape(opt)
                            ));
                        }
                        pages_html.push_str("</div>");
                    }
                    QuestionType::TrueFalseGroup => {
                        pages_html.push_str(r#"<div class="tf-list">"#);
                        for item in &q.true_false_items {
                            pages_html.push_str(&format!(
                                "<div><strong>{})</strong> {}</div>",
                                html_escape(&item.id),
                                html_escape(&item.content)
                            ));
                        }
                        pages_html.push_str("</div>");
                    }
                    QuestionType::ShortAnswer => {
                        pages_html.push_str(
                            r#"<div class="a50-boxes">Trả lời (A50): <span></span><span></span><span></span><span></span></div>"#,
                        );
                    }
                    QuestionType::Essay => {
                        pages_html.push_str(r#"<div class="essay-lines"></div>"#);
                    }
                }
                pages_html.push_str("</div>");
            }
        }

        pages_html.push_str(&format!(
            r#"<div class="end-mark">---------- HẾT MÃ ĐỀ {} ----------</div></section>"#,
            html_escape(&v.code)
        ));
    }

    // Master Answer Key table headers & rows
    let mut head_cols = String::from("<th>Câu</th><th>Phần</th>");
    for code in &variants.codes {
        head_cols.push_str(&format!("<th>Mã {}</th>", html_escape(code)));
    }
    let mut key_rows = String::new();
    for row in &variants.master_answer_key_matrix {
        key_rows.push_str(&format!(
            "<tr><td class=\"center\"><strong>{}</strong></td><td class=\"center\">{}</td>",
            row.question_number,
            html_escape(&row.section)
        ));
        for code in &variants.codes {
            let ans = row
                .answers_by_code
                .get(code)
                .map(String::as_str)
                .unwrap_or("-");
            key_rows.push_str(&format!("<td class=\"center\">{}</td>", html_escape(ans)));
        }
        key_rows.push_str("</tr>");
    }

    format!(
        r#"<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>{title} — Bộ {vcount} Mã Đề In Ấn</title>
<style>
  @page {{ size: A4; margin: 16mm 16mm 16mm 18mm; }}
  body {{ font-family: "Times New Roman", Times, serif; font-size: 12pt; line-height: 1.42; color: #000; background: #fff; max-width: 210mm; margin: 0 auto; padding: 14px; }}
  .header-grid {{ display: flex; justify-content: space-between; border-bottom: 1.5px solid #000; padding-bottom: 8px; margin-bottom: 12px; }}
  .header-left, .header-right {{ text-align: center; }}
  .header-left {{ width: 42%; }} .header-right {{ width: 56%; }}
  .code-box {{ display: inline-block; border: 1.5px solid #000; padding: 2px 10px; margin-top: 4px; }}
  h1 {{ font-size: 13.5pt; text-transform: uppercase; margin: 3px 0; }}
  h2 {{ font-size: 12pt; margin: 14px 0 6px; text-transform: uppercase; }}
  .meta-line {{ margin: 4px 0 10px; font-style: italic; }}
  .passage {{ border: 1px solid #000; padding: 8px 10px; margin: 8px 0 10px; page-break-inside: avoid; }}
  .passage-title {{ margin-bottom: 4px; }}
  .question {{ margin-bottom: 9px; page-break-inside: avoid; }}
  .pts {{ font-weight: normal; font-size: 10.5pt; }}
  .options {{ display: grid; grid-template-columns: 1fr 1fr; gap: 3px 16px; margin-left: 14px; }}
  .tf-list {{ margin-left: 14px; }}
  .a50-boxes {{ margin: 5px 0 0 14px; }}
  .a50-boxes span {{ display: inline-block; width: 20px; height: 20px; border: 1px solid #000; margin-right: 4px; vertical-align: middle; }}
  .essay-lines {{ height: 54px; border-bottom: 1px dotted #000; margin: 6px 14px; }}
  .q-img img {{ max-width: 68%; max-height: 210px; border: 1px solid #000; filter: grayscale(100%); margin: 5px 0; }}
  .end-mark {{ text-align: center; font-weight: bold; margin: 18px 0 8px; }}
  .page-break {{ page-break-before: always; break-before: page; border-top: 1px dashed #666; padding-top: 14px; margin-top: 20px; }}
  @media print {{ .page-break {{ border-top: none; padding-top: 0; margin-top: 0; }} }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11pt; }}
  th, td {{ border: 1px solid #000; padding: 5px 6px; text-align: left; }}
  th {{ font-weight: bold; text-align: center; }}
  .center {{ text-align: center; }}
  .footer {{ margin-top: 16px; font-size: 10pt; text-align: center; }}
</style>
</head>
<body>
  {pages_html}
  <section class="page-break">
    <h1 style="text-align:center;">BẢNG ĐÁP ÁN TỔNG HỢP</h1>
    <p style="text-align:center;">Đề: {title} | Các mã đề: {codes_joined}</p>
    <table>
      <thead><tr>{head_cols}</tr></thead>
      <tbody>{key_rows}</tbody>
    </table>
    <div class="footer">© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.</div>
  </section>
</body>
</html>"#,
        title = html_escape(&exam.title),
        vcount = variants.variant_count,
        pages_html = pages_html,
        codes_joined = html_escape(&variants.codes.join(", ")),
        head_cols = head_cols,
        key_rows = key_rows,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn validates_magic_bytes_and_rejects_spoofed_binary() {
        assert_eq!(
            detect_magic_type(b"%PDF-1.7 test", "doc.pdf").expect("pdf").0,
            DetectedFileType::Pdf
        );
        assert_eq!(
            detect_magic_type(b"PK\x03\x04fake", "exam.docx").expect("docx").0,
            DetectedFileType::Docx
        );
        assert_eq!(
            detect_magic_type(b"\x89PNG\r\n\x1a\nxxxx", "img.png").expect("png").0,
            DetectedFileType::Image
        );
        assert_eq!(
            detect_magic_type(&[0xFF, 0xD8, 0xFF, 0xE0], "photo.jpg").expect("jpg").0,
            DetectedFileType::Image
        );
        assert_eq!(
            detect_magic_type(b"RIFF1234WEBPabcd", "pic.webp").expect("webp").0,
            DetectedFileType::Image
        );
        assert!(detect_magic_type(b"\x7FELF\x00\x00\x01\x01", "fake.txt").is_err());
    }

    #[test]
    fn extracts_text_from_docx_zip_xml() {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zw = zip::ZipWriter::new(&mut cursor);
            let opts = zip::write::SimpleFileOptions::default();
            zw.start_file("word/document.xml", opts).expect("start");
            let xml = r#"<w:document><w:body>
                <w:p><w:r><w:t>Câu 1: Định luật Ôm</w:t></w:r></w:p>
                <w:p><w:r><w:t>A. I = U/R</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>B. U = I/R</w:t></w:r></w:p>
            </w:body></w:document>"#;
            zw.write_all(xml.as_bytes()).expect("write");
            zw.finish().expect("finish");
        }
        let bytes = cursor.into_inner();
        let doc = extract_document("de_thi.docx", &bytes).expect("extract docx");
        assert_eq!(doc.file_type, DetectedFileType::Docx);
        assert!(doc.text.contains("Câu 1: Định luật Ôm"));
        assert!(doc.text.contains("I = U/R"));
        assert!(doc.text.contains('\t'));
    }

    #[test]
    fn regex_exam_parser_handles_inline_options_and_key_table() {
        let raw = r#"
Trang 1/2
Câu 1: Nghiệm của phương trình 2x - 4 = 0 là:
A. 1   B. 2   C. 3   D. 4
Câu 2: Thủ đô của Việt Nam là gì?
*A. Hà Nội
B. Đà Nẵng
C. Cần Thơ
D. Huế
Lời giải: Hà Nội là thủ đô từ năm 1945.

BẢNG ĐÁP ÁN
1.B 2.A
"#;
        let parsed = parse_exam_text_regex(raw);
        assert_eq!(parsed.questions.len(), 2);
        assert_eq!(parsed.questions[0].correct_index, 1);
        assert_eq!(parsed.questions[1].correct_index, 0);
        assert!(parsed.questions[1].explanation.contains("Hà Nội"));
        assert_eq!(parsed.detected_answer_key_count, 2);
        assert!(parsed.confidence >= 0.99);
    }

    #[test]
    fn official_docx_and_xlsx_templates_roundtrip_cleanly() {
        // 1. Official DOCX template -> parse_docx_smart
        let docx_bytes = build_official_docx_template().expect("build docx template");
        assert!(docx_bytes.starts_with(b"PK\x03\x04"));
        let parsed_docx =
            crate::docx_parser::parse_docx_smart(&docx_bytes, None).expect("parse docx template");
        assert_eq!(parsed_docx.extracted_media_count, 1);
        assert_eq!(
            parsed_docx.metadata.title.as_deref(),
            Some("Đề minh họa chuẩn đề thi THPT — MetaLearn AI (Đội ngũ DNT)")
        );
        assert_eq!(parsed_docx.metadata.subject.as_deref(), Some("Toán học"));
        assert_eq!(parsed_docx.metadata.duration_minutes, Some(50));
        assert_eq!(parsed_docx.questions.len(), 3);
        assert_eq!(parsed_docx.questions[0].correct_index, 1);
        assert!(parsed_docx.questions[0].image_url.is_some());
        assert!(!parsed_docx.questions[0].hint.is_empty());
        assert_eq!(parsed_docx.questions[1].question_type, QuestionType::TrueFalseGroup);
        assert_eq!(parsed_docx.questions[1].true_false_items.len(), 4);
        assert!(parsed_docx.questions[1].true_false_items[0].is_true);
        assert!(!parsed_docx.questions[1].true_false_items[1].is_true);
        assert!(parsed_docx.questions[1].true_false_items[2].is_true);
        assert!(!parsed_docx.questions[1].true_false_items[3].is_true);
        assert_eq!(parsed_docx.questions[2].question_type, QuestionType::ShortAnswer);
        assert_eq!(parsed_docx.questions[2].points_centi, Some(0));
        assert_eq!(parsed_docx.questions[2].accepted_answers, vec!["2,5"]);

        // 2. Official XLSX template -> parse_xlsx_smart (calamine 0.30 round-trip)
        let xlsx_bytes = build_official_xlsx_template().expect("build xlsx template");
        assert!(xlsx_bytes.starts_with(b"PK\x03\x04"));
        let parsed_xlsx =
            crate::docx_parser::parse_xlsx_smart(&xlsx_bytes).expect("parse xlsx template");
        assert_eq!(
            parsed_xlsx.metadata.custom_slug.as_deref(),
            Some("de-mau-excel-a50-metalearn-ai")
        );
        assert_eq!(parsed_xlsx.metadata.duration_minutes, Some(45));
        assert_eq!(parsed_xlsx.questions.len(), 3);
        assert_eq!(parsed_xlsx.questions[0].correct_index, 1);
        assert_eq!(parsed_xlsx.questions[1].question_type, QuestionType::TrueFalseGroup);
        assert_eq!(parsed_xlsx.questions[1].true_false_items.len(), 4);
        assert_eq!(parsed_xlsx.questions[2].points_centi, Some(0));
        assert_eq!(parsed_xlsx.questions[2].accepted_answers, vec!["2,5"]);

        // 3. Official JSON & MD templates round-trip
        let json_str = build_official_json_template();
        let parsed_json =
            crate::docx_parser::parse_json_exam_smart(&json_str).expect("parse json template");
        assert_eq!(parsed_json.questions.len(), 3);
        assert_eq!(parsed_json.metadata.duration_minutes, Some(0));
        assert_eq!(parsed_json.questions[2].points_centi, Some(0));

        let md_str = build_official_markdown_template();
        let parsed_md = crate::docx_parser::parse_plain_text_smart(&md_str);
        assert_eq!(parsed_md.questions.len(), 3);
        assert_eq!(parsed_md.questions[0].correct_index, 1);
        assert_eq!(parsed_md.questions[2].points_centi, Some(0));
        assert_eq!(parsed_md.questions[2].accepted_answers, vec!["2,5"]);

        // 4. Verify verbatim brand & legal strings across ALL 4 templates
        let docx_text = extract_docx_text(&docx_bytes).expect("docx text").0;
        let xlsx_xml_joined = {
            let mut archive = zip::ZipArchive::new(Cursor::new(&xlsx_bytes)).unwrap();
            let mut s1 = String::new();
            archive.by_name("xl/worksheets/sheet1.xml").unwrap().read_to_string(&mut s1).unwrap();
            s1
        };
        for (name, haystack) in [
            ("docx", docx_text.as_str()),
            ("xlsx", xlsx_xml_joined.as_str()),
            ("json", json_str.as_str()),
            ("md", md_str.as_str()),
        ] {
            for required in [
                "Đội ngũ DNT",
                "© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.",
                "Xã Nam Cát Tiên, Thành phố Đồng Nai",
                "dongnaitechnology.vn@gmail.com",
                "0332484932",
            ] {
                assert!(
                    haystack.contains(required),
                    "Template `{name}` missing required brand/legal string: {required}"
                );
            }
        }
    }

    #[test]
    fn export_variants_builds_valid_docx_zip_and_xss_safe_bw_html() {
        use crate::matrix::generate_exam_variants_blake3;
        use crate::models::{
            now_iso, AntiCheatConfig, ExamMode, LeaderboardMode, ReadingPassage, ReviewPolicy,
            ScoringRule, TrueFalseSubItem, Visibility,
        };

        let mut q1 = Question::mcq_simple(
            "vq1".into(),
            "Câu hỏi chứa XSS <script>alert('xss')</script> & công thức x < 5".into(),
            vec![
                "<b>Đáp án 1</b>".into(),
                "Đáp án 2".into(),
                "Đáp án 3".into(),
                "Đáp án 4".into(),
            ],
            1,
            String::new(),
            "Đại số".into(),
            "easy".into(),
            Some("javascript:alert(1)".into()), // Must be stripped in HTML!
        );
        q1.passage_id = Some("p1".into());
        let mut q2 = Question::mcq_simple(
            "vq2".into(),
            "Câu Đúng/Sai <img src=x onerror=alert(1)>".into(),
            vec![],
            0,
            String::new(),
            "Giải tích".into(),
            "medium".into(),
            Some("/api/media/safe-fig-1".into()),
        );
        q2.section = ExamSection::PartIi;
        q2.question_type = QuestionType::TrueFalseGroup;
        q2.true_false_items = vec![
            TrueFalseSubItem { id: "a".into(), content: "Ý a".into(), is_true: true },
            TrueFalseSubItem { id: "b".into(), content: "Ý b".into(), is_true: false },
            TrueFalseSubItem { id: "c".into(), content: "Ý c".into(), is_true: true },
            TrueFalseSubItem { id: "d".into(), content: "Ý d".into(), is_true: false },
        ];
        let mut q3 = Question::mcq_simple(
            "vq3".into(),
            "Trả lời ngắn?".into(),
            vec![],
            0,
            String::new(),
            "Xác suất".into(),
            "hard".into(),
            None,
        );
        q3.section = ExamSection::PartIii;
        q3.question_type = QuestionType::ShortAnswer;
        q3.accepted_answers = vec!["12,5".into()];

        let exam = Exam {
            id: "exam-var-1".into(),
            title: "Đề Trộn Mã <script>bad()</script>".into(),
            description: String::new(),
            subject: "Toán học".into(),
            grade: "12".into(),
            education_level: "THPT".into(),
            grade_level: "12".into(),
            creator_id: "u1".into(),
            creator_name: "GV".into(),
            class_id: None,
            class_ids: vec![],
            chapter: String::new(),
            difficulty: "medium".into(),
            rating_sum: 0,
            rating_count: 0,
            rating_avg: 0.0,
            bookmark_count: 0,
            deleted_at: None,
            deleted_by: None,
            share_code: "VAR10101".into(),
            share_code_normalized: Some("var10101".into()),
            custom_slug: None,
            allow_clone: true,
            duration_minutes: 50,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: false,
            max_attempts: 0,
            is_published: true,
            questions: vec![q1, q2, q3],
            passages: vec![ReadingPassage {
                id: "p1".into(),
                title: "Đọc đoạn văn <test>".into(),
                content: "Nội dung ngữ liệu chung".into(),
                media_urls: vec![],
                question_indices: vec![0],
            }],
            organization: "Sở GD&ĐT Hà Nội".into(),
            school_year: "2025-2026".into(),
            original_code: "101".into(),
            section_scores: Default::default(),
            schema_version: 2,
            visibility: Visibility::LinkOnly,
            exam_mode: ExamMode::Exam,
            review_policy: ReviewPolicy::ImmediateFull,
            leaderboard_mode: LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: AntiCheatConfig::default(),
            shuffle_true_false_items: false,
            scoring_rule: ScoringRule::default(),
            section_scoring: None,
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            bounty_pool: None,
            created_at: now_iso(),
            updated_at: now_iso(),
        };

        let variants = generate_exam_variants_blake3(&exam, 4, 101);
        assert_eq!(variants.codes, vec!["101", "102", "103", "104"]);

        // 1. Combined DOCX is a valid OOXML ZIP with page breaks, all 4 codes, passage, and Master Answer Key
        let combined_docx = build_variants_combined_docx(&exam, &variants).expect("combined docx");
        assert!(combined_docx.starts_with(b"PK\x03\x04"));
        let mut docx_arch = zip::ZipArchive::new(Cursor::new(&combined_docx)).unwrap();
        let mut doc_xml = String::new();
        docx_arch.by_name("word/document.xml").unwrap().read_to_string(&mut doc_xml).unwrap();
        for code in ["101", "102", "103", "104"] {
            assert!(doc_xml.contains(&format!("MÃ ĐỀ: {code}")));
        }
        assert!(doc_xml.contains(r#"<w:br w:type="page"/>"#));
        assert!(doc_xml.contains("BẢNG ĐÁP ÁN TỔNG HỢP"));
        assert!(doc_xml.contains("Nội dung ngữ liệu chung"));
        assert!(!doc_xml.contains("<script>"));

        // 2. Variants ZIP contains MaDe_101..104.docx + BangDapAn_TongHop.docx (each a valid DOCX!)
        let zip_bytes = build_variants_zip(&exam, &variants).expect("variants zip");
        assert!(zip_bytes.starts_with(b"PK\x03\x04"));
        let mut outer = zip::ZipArchive::new(Cursor::new(&zip_bytes)).unwrap();
        for fname in [
            "MaDe_101.docx",
            "MaDe_102.docx",
            "MaDe_103.docx",
            "MaDe_104.docx",
            "BangDapAn_TongHop.docx",
        ] {
            let mut inner_bytes = Vec::new();
            outer.by_name(fname).expect(fname).read_to_end(&mut inner_bytes).unwrap();
            assert!(inner_bytes.starts_with(b"PK\x03\x04"), "{fname} must be valid ZIP/DOCX");
            let mut inner_zip = zip::ZipArchive::new(Cursor::new(&inner_bytes)).unwrap();
            assert!(inner_zip.by_name("word/document.xml").is_ok());
        }

        // 3. B&W Print HTML contains all codes, @media print, Master Key, and strictly escapes XSS!
        let html = build_variants_print_html(&exam, &variants);
        assert!(html.contains("@media print"));
        assert!(html.contains("BẢNG ĐÁP ÁN TỔNG HỢP"));
        for code in ["101", "102", "103", "104"] {
            assert!(html.contains(&format!("MÃ ĐỀ: <strong>{code}</strong>")));
        }
        assert!(!html.contains("<script>alert"));
        assert!(!html.contains("<script>bad()"));
        assert!(!html.contains("<img src=x onerror"));
        assert!(!html.contains("javascript:alert"));
        assert!(html.contains("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;"));
        assert!(html.contains("/api/media/safe-fig-1"));
    }
}
