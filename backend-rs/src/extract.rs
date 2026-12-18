use crate::error::{AppError, AppResult};
use crate::models::Question;
use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Cursor, Read};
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
                } else if local.as_ref() == b"br" || local.as_ref() == b"cr" {
                    out.push('\n');
                } else if local.as_ref() == b"p" {
                    if !out.ends_with('\n') && !out.is_empty() {
                        out.push('\n');
                    }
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

        questions.push(Question {
            id: Uuid::new_v4().to_string(),
            content: d.content_lines.join("\n").trim().to_string(),
            options,
            correct_index,
            explanation: d.explanation.join("\n").trim().to_string(),
            topic_tag: String::new(),
            difficulty: "medium".to_string(),
            image_url: None,
        });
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
}
