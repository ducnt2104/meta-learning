use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;
use unicode_normalization::UnicodeNormalization;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompressTextResult {
    pub compressed: String,
    pub original_bytes: usize,
    pub compressed_bytes: usize,
    pub saved_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CsvUser {
    pub username: String,
    pub email: String,
    pub full_name: String,
    pub role: String,
    pub password: String,
    #[serde(skip_serializing_if = "String::is_empty", default)]
    pub class_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CsvRowError {
    pub row: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtractCsvUsersResult {
    pub users: Vec<CsvUser>,
    pub errors: Vec<CsvRowError>,
}

static RE_PDF_PAGE_LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^[\s\-–—•|]*(?:(?:trang|page)\s+\d+(?:\s*(?:/|of|trên|\-)\s*\d+)?|\d+\s*/\s*\d+|[\-–—]\s*\d+\s*[\-–—])[\s\-–—•|]*$",
    )
    .expect("valid regex")
});

static RE_PROTECTED_EXAM_LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^(?:câu|cau|bài|bai|question|đáp\s+án|bảng\s+đáp\s+án|lời\s+giải|giải\s+thích|hd\s*:|[A-E][.)])")
        .expect("valid regex")
});

static RE_HORIZ_WS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[ \t\u{00a0}]+").expect("valid regex"));

static RE_MULTI_BLANK: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\n{3,}").expect("valid regex"));

static RE_EMAIL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$").expect("valid regex")
});

pub fn compress_text_impl(input: &str) -> CompressTextResult {
    let original_bytes = input.len();
    if original_bytes == 0 {
        return CompressTextResult {
            compressed: String::new(),
            original_bytes: 0,
            compressed_bytes: 0,
            saved_percent: 0.0,
        };
    }

    // Strip BOM, soft-hyphens, zero-width characters; normalize line breaks & Unicode NFC
    let mut cleaned = String::with_capacity(original_bytes);
    let mut prev_cr = false;
    for ch in input.nfc() {
        match ch {
            '\u{feff}' | '\u{200b}' | '\u{200c}' | '\u{200d}' | '\u{2060}' | '\u{00ad}' => {}
            '\u{000c}' => {
                cleaned.push('\n');
                prev_cr = false;
            }
            '\r' => {
                cleaned.push('\n');
                prev_cr = true;
            }
            '\n' if prev_cr => {
                prev_cr = false;
            }
            other => {
                cleaned.push(other);
                prev_cr = false;
            }
        }
    }

    // Pass 1: Normalize whitespace per line and drop obvious page-number lines
    let mut candidate_lines: Vec<String> = Vec::new();
    let mut freq: HashMap<String, usize> = HashMap::new();

    for raw_line in cleaned.lines() {
        let collapsed = RE_HORIZ_WS.replace_all(raw_line.trim(), " ").to_string();
        if !collapsed.is_empty() && RE_PDF_PAGE_LINE.is_match(&collapsed) {
            continue;
        }
        if !collapsed.is_empty()
            && collapsed.chars().count() <= 120
            && !RE_PROTECTED_EXAM_LINE.is_match(&collapsed)
        {
            *freq.entry(collapsed.clone()).or_insert(0) += 1;
        }
        candidate_lines.push(collapsed);
    }

    // Pass 2: Strip repeated PDF headers/footers appearing >= 3 times identically
    let mut kept_lines: Vec<String> = Vec::with_capacity(candidate_lines.len());
    for line in candidate_lines {
        if !line.is_empty()
            && line.chars().count() <= 120
            && !RE_PROTECTED_EXAM_LINE.is_match(&line)
            && freq.get(&line).copied().unwrap_or(0) >= 3
        {
            continue;
        }
        kept_lines.push(line);
    }

    let joined = kept_lines.join("\n");
    let compressed = RE_MULTI_BLANK
        .replace_all(joined.trim(), "\n\n")
        .to_string();
    let compressed_bytes = compressed.len();

    let saved_percent = if original_bytes > 0 {
        let pct = ((original_bytes as f64 - compressed_bytes as f64) / original_bytes as f64) * 100.0;
        (pct.max(0.0) * 100.0).round() / 100.0
    } else {
        0.0
    };

    CompressTextResult {
        compressed,
        original_bytes,
        compressed_bytes,
        saved_percent,
    }
}

/// Remove Vietnamese diacritics and fold ASCII to lowercase for resilient header/role matching.
pub(crate) fn fold_vietnamese(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.nfd() {
        match ch {
            // Combining diacritical marks
            '\u{0300}'..='\u{036f}' => {}
            'đ' | 'Đ' => out.push('d'),
            other => {
                for lc in other.to_lowercase() {
                    out.push(lc);
                }
            }
        }
    }
    out
}

fn normalize_header_key(h: &str) -> String {
    let folded = fold_vietnamese(h.trim());
    let mut out = String::with_capacity(folded.len());
    let mut prev_underscore = false;
    for ch in folded.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_underscore = false;
        } else if !prev_underscore && !out.is_empty() {
            out.push('_');
            prev_underscore = true;
        }
    }
    out.trim_matches('_').to_string()
}

fn normalize_role(raw: &str) -> Option<&'static str> {
    let key = normalize_header_key(raw);
    match key.as_str() {
        "" => Some("STUDENT"),
        "student" | "hs" | "hoc_sinh" | "hocsinh" | "sv" | "sinh_vien" | "sinhvien" | "user" | "nguoi_hoc" => {
            Some("STUDENT")
        }
        "teacher" | "gv" | "giao_vien" | "giaovien" | "giang_vien" | "giangvien" | "instructor" => {
            Some("TEACHER")
        }
        "admin" | "administrator" | "quan_tri" | "quantri" | "quan_tri_vien" | "quantrivien" | "super_admin" => {
            Some("ADMIN")
        }
        _ => None,
    }
}

/// Detect `,` vs `;` delimiter from the first logical CSV line (outside quotes).
fn detect_delimiter(text: &str) -> char {
    let mut in_quotes = false;
    let mut commas = 0usize;
    let mut semis = 0usize;
    let mut tabs = 0usize;

    for ch in text.chars() {
        match ch {
            '"' => in_quotes = !in_quotes,
            ',' if !in_quotes => commas += 1,
            ';' if !in_quotes => semis += 1,
            '\t' if !in_quotes => tabs += 1,
            '\n' | '\r' if !in_quotes => break,
            _ => {}
        }
    }

    if semis > commas && semis >= tabs {
        ';'
    } else if tabs > commas && tabs > semis {
        '\t'
    } else {
        ','
    }
}

/// RFC 4180 CSV parser returning `(1-based_start_row, fields)`.
fn parse_csv_records(input: &str, delimiter: char) -> Vec<(usize, Vec<String>)> {
    let mut records: Vec<(usize, Vec<String>)> = Vec::new();
    let mut row_fields: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut line_num = 1usize;
    let mut record_start_line = 1usize;
    let mut chars = input.chars().peekable();

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                if ch == '\n' {
                    line_num += 1;
                } else if ch == '\r' {
                    if chars.peek() == Some(&'\n') {
                        chars.next();
                    }
                    line_num += 1;
                    field.push('\n');
                    continue;
                }
                field.push(ch);
            }
        } else if ch == '"' && field.trim().is_empty() {
            field.clear();
            in_quotes = true;
        } else if ch == delimiter {
            row_fields.push(field.trim().to_string());
            field.clear();
        } else if ch == '\r' || ch == '\n' {
            if ch == '\r' && chars.peek() == Some(&'\n') {
                chars.next();
            }
            row_fields.push(field.trim().to_string());
            field.clear();
            if row_fields.iter().any(|f| !f.is_empty()) {
                records.push((record_start_line, row_fields));
            }
            row_fields = Vec::new();
            line_num += 1;
            record_start_line = line_num;
        } else {
            field.push(ch);
        }
    }

    // Flush trailing record without newline
    if !field.is_empty() || !row_fields.is_empty() {
        row_fields.push(field.trim().to_string());
        if row_fields.iter().any(|f| !f.is_empty()) {
            records.push((record_start_line, row_fields));
        }
    }

    records
}

#[derive(Default)]
struct ColumnMap {
    username: Option<usize>,
    email: Option<usize>,
    full_name: Option<usize>,
    role: Option<usize>,
    password: Option<usize>,
    class_name: Option<usize>,
}

fn map_headers(headers: &[String]) -> ColumnMap {
    let mut map = ColumnMap::default();
    for (idx, h) in headers.iter().enumerate() {
        let key = normalize_header_key(h);
        match key.as_str() {
            "username" | "user_name" | "user" | "tai_khoan" | "taikhoan" | "ten_dang_nhap"
            | "tendangnhap" | "ma_hs" | "ma_sv" | "ma_hoc_sinh" | "student_code" | "id" => {
                if map.username.is_none() {
                    map.username = Some(idx);
                }
            }
            "email" | "e_mail" | "mail" | "thu_dien_tu" | "dia_chi_email" => {
                if map.email.is_none() {
                    map.email = Some(idx);
                }
            }
            "full_name" | "fullname" | "name" | "ho_ten" | "hoten" | "ho_va_ten" | "hovaten"
            | "ten" | "ten_day_du" => {
                if map.full_name.is_none() {
                    map.full_name = Some(idx);
                }
            }
            "role" | "vai_tro" | "vaitro" | "quyen" | "loai_tai_khoan" | "chuc_vu" => {
                if map.role.is_none() {
                    map.role = Some(idx);
                }
            }
            "password" | "pass" | "mat_khau" | "matkhau" | "mk" | "pwd" => {
                if map.password.is_none() {
                    map.password = Some(idx);
                }
            }
            "class_name" | "class" | "lop" | "ten_lop" => {
                if map.class_name.is_none() {
                    map.class_name = Some(idx);
                }
            }
            _ => {}
        }
    }
    map
}

fn get_col(row: &[String], col: Option<usize>) -> String {
    col.and_then(|i| row.get(i))
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompressJsonResult {
    pub minified: String,
    pub original_bytes: usize,
    pub minified_bytes: usize,
    pub saved_percent: f64,
}

/// Lossless canonical JSON minification preserving all falsy/zero/null values (e.g. `correct_index: 0`, `selected_index: null`).
pub fn compress_json_payload_impl(json_str: &str) -> Result<CompressJsonResult, String> {
    let original_bytes = json_str.len();
    let val: serde_json::Value =
        serde_json::from_str(json_str).map_err(|e| format!("JSON không hợp lệ: {}", e))?;
    let minified =
        serde_json::to_string(&val).map_err(|e| format!("Lỗi tuần tự hóa JSON: {}", e))?;
    let minified_bytes = minified.len();
    let saved_percent = if original_bytes > 0 {
        let pct = ((original_bytes as f64 - minified_bytes as f64) / original_bytes as f64) * 100.0;
        (pct.max(0.0) * 100.0).round() / 100.0
    } else {
        0.0
    };
    Ok(CompressJsonResult {
        minified,
        original_bytes,
        minified_bytes,
        saved_percent,
    })
}

pub fn extract_csv_users_impl(csv: &str) -> ExtractCsvUsersResult {
    let stripped = csv.strip_prefix('\u{feff}').unwrap_or(csv);
    if stripped.trim().is_empty() {
        return ExtractCsvUsersResult {
            users: Vec::new(),
            errors: vec![CsvRowError {
                row: 1,
                message: "Tệp CSV trống.".to_string(),
            }],
        };
    }

    let delimiter = detect_delimiter(stripped);
    let records = parse_csv_records(stripped, delimiter);
    if records.is_empty() {
        return ExtractCsvUsersResult {
            users: Vec::new(),
            errors: vec![CsvRowError {
                row: 1,
                message: "Không đọc được dòng tiêu đề CSV.".to_string(),
            }],
        };
    }

    let col_map = map_headers(&records[0].1);
    if col_map.username.is_none() {
        return ExtractCsvUsersResult {
            users: Vec::new(),
            errors: vec![CsvRowError {
                row: records[0].0,
                message: "Thiếu cột tên đăng nhập (username / tai_khoan).".to_string(),
            }],
        };
    }

    let mut users: Vec<CsvUser> = Vec::new();
    let mut errors: Vec<CsvRowError> = Vec::new();
    let mut seen_usernames: HashSet<String> = HashSet::new();
    let mut seen_emails: HashSet<String> = HashSet::new();

    for (row_num, row) in records.iter().skip(1) {
        let username = get_col(row, col_map.username);
        if username.is_empty() {
            errors.push(CsvRowError {
                row: *row_num,
                message: "Thiếu tên đăng nhập (username).".to_string(),
            });
            continue;
        }

        let username_key = username.to_lowercase();
        if !seen_usernames.insert(username_key) {
            errors.push(CsvRowError {
                row: *row_num,
                message: format!("Trùng tên đăng nhập '{}'.", username),
            });
            continue;
        }

        let email = get_col(row, col_map.email);
        if !email.is_empty() {
            if !RE_EMAIL.is_match(&email) {
                errors.push(CsvRowError {
                    row: *row_num,
                    message: format!("Email không hợp lệ: '{}'.", email),
                });
                continue;
            }
            let email_key = email.to_lowercase();
            if !seen_emails.insert(email_key) {
                errors.push(CsvRowError {
                    row: *row_num,
                    message: format!("Trùng email '{}'.", email),
                });
                continue;
            }
        }

        let raw_role = get_col(row, col_map.role);
        let Some(role) = normalize_role(&raw_role) else {
            errors.push(CsvRowError {
                row: *row_num,
                message: format!("Vai trò không hợp lệ: '{}'.", raw_role),
            });
            continue;
        };

        let raw_full_name = get_col(row, col_map.full_name);
        let full_name = if raw_full_name.is_empty() {
            username.clone()
        } else {
            raw_full_name
        };

        let password = get_col(row, col_map.password);
        let class_name = get_col(row, col_map.class_name);

        users.push(CsvUser {
            username,
            email,
            full_name,
            role: role.to_string(),
            password,
            class_name,
        });
    }

    ExtractCsvUsersResult { users, errors }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compresses_pdf_headers_footers_page_numbers_and_nfc() {
        let decomposed = "Đề kiểm tra Toa\u{0301}n"; // NFD acute accent on 'a'
        let input = format!(
            "\u{feff}TRƯỜNG THPT CHUYÊN ABC\n{}\nTrang 1/5\n\n\nCâu 1: 1+1=?\nA. 1   B. 2\nPage 1 of 5\nTRƯỜNG THPT CHUYÊN ABC\nCâu 2: 2+2=?\nTrang 2/5\nTRƯỜNG THPT CHUYÊN ABC\nPage 2 of 5\n   Câu 3: 3+3=?   \n",
            decomposed
        );

        let res = compress_text_impl(&input);
        assert!(res.compressed.contains("Toán"));
        assert!(!res.compressed.contains("TRƯỜNG THPT CHUYÊN ABC"));
        assert!(!res.compressed.contains("Trang 1/5"));
        assert!(!res.compressed.contains("Page 2 of 5"));
        assert!(res.compressed.contains("Câu 1: 1+1=?"));
        assert!(res.compressed.contains("Câu 2: 2+2=?"));
        assert!(res.compressed.contains("Câu 3: 3+3=?"));
        assert!(res.compressed_bytes < res.original_bytes);
        assert!(res.saved_percent > 20.0);
    }

    #[test]
    fn parses_csv_with_bom_quotes_vietnamese_headers_and_validation() {
        let csv = "\u{feff}Tài khoản,Email,Họ và tên,Vai trò,Mật khẩu,Lớp\r\n\
hs01,hs01@school.edu.vn,\"Nguyễn, Văn A\",Học sinh,\"Pass\"\"123\",10A1\r\n\
gv01,gv01@school.edu.vn,Trần Thị B,Giáo viên,Teach@123,\r\n\
,bad@school.edu.vn,Thiếu User,STUDENT,123456,10A1\r\n\
hs01,dup@school.edu.vn,Trùng User,STUDENT,123456,10A1\r\n\
hs02,not-an-email,Email Sai,STUDENT,123456,10A1\r\n\
hs03,hs03@school.edu.vn,Role Sai,SUPERMAN,123456,10A1\r\n";

        let res = extract_csv_users_impl(csv);
        assert_eq!(res.users.len(), 2);
        assert_eq!(res.errors.len(), 4);

        assert_eq!(res.users[0].username, "hs01");
        assert_eq!(res.users[0].full_name, "Nguyễn, Văn A");
        assert_eq!(res.users[0].role, "STUDENT");
        assert_eq!(res.users[0].password, "Pass\"123");
        assert_eq!(res.users[0].class_name, "10A1");

        assert_eq!(res.users[1].username, "gv01");
        assert_eq!(res.users[1].role, "TEACHER");

        assert_eq!(res.errors[0].row, 4);
        assert_eq!(res.errors[1].row, 5);
        assert_eq!(res.errors[2].row, 6);
        assert_eq!(res.errors[3].row, 7);
    }

    #[test]
    fn supports_semicolon_excel_csv() {
        let csv = "tai_khoan;ho_ten;vai_tro;mat_khau\nadmin2;Quản Trị 2;admin;Adm@2026\n";
        let res = extract_csv_users_impl(csv);
        assert_eq!(res.errors.len(), 0);
        assert_eq!(res.users.len(), 1);
        assert_eq!(res.users[0].role, "ADMIN");
    }

    #[test]
    fn rejects_csv_without_username_column() {
        let csv = "email,full_name\na@b.com,Test\n";
        let res = extract_csv_users_impl(csv);
        assert_eq!(res.users.len(), 0);
        assert_eq!(res.errors.len(), 1);
    }

    #[test]
    fn minifies_json_losslessly_preserving_zero_and_null() {
        let raw = r#"{
            "attempt_id": "att_123",
            "answers": [
                { "question_id": "q1", "selected_index": 0 },
                { "question_id": "q2", "selected_index": null }
            ],
            "correct_index": 0,
            "is_late": false,
            "note": ""
        }"#;
        let res = compress_json_payload_impl(raw).unwrap();
        assert!(res.minified_bytes < res.original_bytes);
        assert!(res.saved_percent > 20.0);

        let orig_val: serde_json::Value = serde_json::from_str(raw).unwrap();
        let mini_val: serde_json::Value = serde_json::from_str(&res.minified).unwrap();
        assert_eq!(orig_val, mini_val);
        assert_eq!(mini_val["correct_index"], 0);
        assert!(mini_val["answers"][1]["selected_index"].is_null());
        assert_eq!(mini_val["is_late"], false);
        assert_eq!(mini_val["note"], "");

        assert!(compress_json_payload_impl("{invalid").is_err());
    }
}
