use base64::{engine::general_purpose::STANDARD, Engine};
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Cursor, Read};

const MAX_XML_BYTES: u64 = 25 * 1024 * 1024;
const MAX_MEDIA_BYTES: usize = 5 * 1024 * 1024;
const MAX_TOTAL_MEDIA_BYTES: usize = 25 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct DocxRun {
    pub text: String,
    #[serde(default)]
    pub bold: bool,
    #[serde(default)]
    pub italic: bool,
    #[serde(default)]
    pub underline: bool,
    #[serde(default)]
    pub red: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default)]
    pub highlight: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_rel_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum DocxElement {
    Paragraph {
        index: usize,
        text: String,
        runs: Vec<DocxRun>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        media_rel_ids: Vec<String>,
    },
    Table {
        index: usize,
        rows: Vec<Vec<String>>,
        markdown: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocxMediaAsset {
    pub rel_id: String,
    pub filename: String,
    pub mime: String,
    pub base64: String,
    pub data_url: String,
    #[serde(default)]
    pub paragraph_index: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocxExtractResult {
    pub kind: String,
    pub plain_text: String,
    pub elements: Vec<DocxElement>,
    pub media: Vec<DocxMediaAsset>,
    pub omml_count: usize,
    pub warnings: Vec<String>,
}

/// Broad red-ink hex heuristic (catches #FF0000, #C00000, #E01B24, #D32F2F, named "red", etc.).
pub fn is_red_hex_color(raw: &str) -> bool {
    let cleaned = raw.trim().trim_start_matches('#').to_ascii_lowercase();
    if cleaned.is_empty() || cleaned == "auto" {
        return false;
    }
    if matches!(
        cleaned.as_str(),
        "red" | "darkred" | "crimson" | "firebrick" | "maroon"
    ) {
        return true;
    }
    if cleaned.len() != 6 {
        return false;
    }
    let Ok(r) = u8::from_str_radix(&cleaned[0..2], 16) else {
        return false;
    };
    let Ok(g) = u8::from_str_radix(&cleaned[2..4], 16) else {
        return false;
    };
    let Ok(b) = u8::from_str_radix(&cleaned[4..6], 16) else {
        return false;
    };
    r >= 135 && (r as i32 - g as i32) >= 45 && (r as i32 - b as i32) >= 45 && r > g && r > b
}

fn attr_val(e: &BytesStart<'_>, target_local: &[u8]) -> Option<String> {
    for a in e.attributes().flatten() {
        let local = a.key.local_name();
        if local.as_ref() == target_local {
            let raw = String::from_utf8_lossy(a.value.as_ref());
            return quick_xml::escape::unescape(&raw)
                .ok()
                .map(|s| s.into_owned());
        }
    }
    None
}

fn media_mime_from_ext(path: &str) -> Option<&'static str> {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".png") {
        Some("image/png")
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some("image/jpeg")
    } else if lower.ends_with(".webp") {
        Some("image/webp")
    } else if lower.ends_with(".gif") {
        Some("image/gif")
    } else if lower.ends_with(".bmp") {
        Some("image/bmp")
    } else if lower.ends_with(".svg") {
        Some("image/svg+xml")
    } else {
        None
    }
}

fn read_docx_rels(archive: &mut zip::ZipArchive<Cursor<&[u8]>>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Ok(file) = archive.by_name("word/_rels/document.xml.rels") else {
        return map;
    };
    let mut xml = String::new();
    if file.take(2 * 1024 * 1024).read_to_string(&mut xml).is_err() {
        return map;
    }
    let mut reader = Reader::from_str(&xml);
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Empty(e)) | Ok(Event::Start(e))
                if e.local_name().as_ref() == b"Relationship" =>
            {
                let id = attr_val(&e, b"Id");
                let target = attr_val(&e, b"Target");
                if let (Some(i), Some(t)) = (id, target) {
                    map.insert(i, t);
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    map
}

fn format_markdown_table(rows: &[Vec<String>]) -> String {
    if rows.is_empty() {
        return String::new();
    }
    let cols = rows.iter().map(Vec::len).max().unwrap_or(0);
    if cols == 0 {
        return String::new();
    }
    let mut lines = Vec::with_capacity(rows.len() + 1);
    for (r_idx, row) in rows.iter().enumerate() {
        let mut cells = Vec::with_capacity(cols);
        for c in 0..cols {
            let cell = row
                .get(c)
                .map(|s| s.replace('|', "\\|").replace('\n', " "))
                .unwrap_or_default();
            cells.push(cell);
        }
        lines.push(format!("| {} |", cells.join(" | ")));
        if r_idx == 0 {
            let sep = vec!["---"; cols].join(" | ");
            lines.push(format!("| {sep} |"));
        }
    }
    lines.join("\n")
}

/// Extracts `.docx` bytes locally in pure Rust/WASM:
/// styled paragraphs (bold/italic/underline/color/highlight), Markdown tables,
/// OMML (`m:oMath`) -> LaTeX, and embedded `word/media/*` assets mapped to paragraph index.
pub fn extract_docx_local_impl(bytes: &[u8]) -> Result<DocxExtractResult, String> {
    if bytes.len() < 4 || &bytes[..4] != b"PK\x03\x04" {
        return Err("Tệp không đúng định dạng .docx (thiếu chữ ký ZIP).".to_string());
    }

    let reader = Cursor::new(bytes);
    let mut archive = zip::ZipArchive::new(reader)
        .map_err(|e| format!("Không thể giải nén tệp .docx: {e}"))?;

    let mut warnings = Vec::new();
    let rels_map = read_docx_rels(&mut archive);

    // 1. Parse `word/document.xml`
    let doc_xml = {
        let file = archive
            .by_name("word/document.xml")
            .map_err(|_| "Không tìm thấy word/document.xml trong tệp .docx.".to_string())?;
        if file.size() > MAX_XML_BYTES {
            return Err("Nội dung XML của tệp .docx vượt giới hạn an toàn 25MB.".to_string());
        }
        let mut s = String::new();
        file.take(MAX_XML_BYTES)
            .read_to_string(&mut s)
            .map_err(|_| "Không thể giải mã UTF-8 trong word/document.xml.".to_string())?;
        s
    };

    let (elements, rel_para_map, omml_count) = parse_document_xml(&doc_xml);

    // 2. Extract embedded images from `word/media/*`
    let mut media = Vec::new();
    let mut total_media = 0usize;
    let mut sorted_rels: Vec<(&String, &String)> = rels_map.iter().collect();
    sorted_rels.sort_by(|a, b| a.0.cmp(b.0));

    for (rel_id, target) in sorted_rels {
        let normalized_target = target.trim_start_matches('/');
        let entry_name = if normalized_target.starts_with("word/") {
            normalized_target.to_string()
        } else {
            format!("word/{normalized_target}")
        };
        if !entry_name.starts_with("word/media/") {
            continue;
        }
        let Some(mime) = media_mime_from_ext(&entry_name) else {
            continue;
        };
        let Ok(file) = archive.by_name(&entry_name) else {
            continue;
        };
        let sz = file.size() as usize;
        if sz > MAX_MEDIA_BYTES {
            warnings.push(format!("Bỏ qua ảnh quá lớn (>5MB): {entry_name}"));
            continue;
        }
        if total_media + sz > MAX_TOTAL_MEDIA_BYTES {
            warnings.push("Tổng dung lượng ảnh nhúng vượt 25MB — đã bỏ qua phần dư.".to_string());
            break;
        }
        let mut buf = Vec::with_capacity(sz.min(MAX_MEDIA_BYTES));
        if file.take(MAX_MEDIA_BYTES as u64).read_to_end(&mut buf).is_ok() && !buf.is_empty() {
            total_media += buf.len();
            let filename = entry_name
                .rsplit('/')
                .next()
                .unwrap_or("image.png")
                .to_string();
            let b64 = STANDARD.encode(&buf);
            let data_url = format!("data:{mime};base64,{b64}");
            media.push(DocxMediaAsset {
                rel_id: rel_id.clone(),
                filename,
                mime: mime.to_string(),
                base64: b64,
                data_url,
                paragraph_index: rel_para_map.get(rel_id).copied(),
            });
        }
    }

    // 3. Assemble plain_text for display & fallback
    let mut text_lines = Vec::with_capacity(elements.len());
    for elem in &elements {
        match elem {
            DocxElement::Paragraph { text, .. } => {
                text_lines.push(text.clone());
            }
            DocxElement::Table { markdown, .. } => {
                if !markdown.is_empty() {
                    text_lines.push(markdown.clone());
                }
            }
        }
    }
    let plain_text = text_lines.join("\n");

    Ok(DocxExtractResult {
        kind: "docx_extract_v1".to_string(),
        plain_text,
        elements,
        media,
        omml_count,
        warnings,
    })
}

fn parse_document_xml(xml: &str) -> (Vec<DocxElement>, HashMap<String, usize>, usize) {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);
    let mut buf = Vec::new();
    let mut elements: Vec<DocxElement> = Vec::new();
    let mut rel_to_para: HashMap<String, usize> = HashMap::new();
    let mut omml_count = 0usize;

    let mut in_table = false;
    let mut table_depth = 0usize;
    let mut current_table: Vec<Vec<String>> = Vec::new();
    let mut current_row: Vec<String> = Vec::new();
    let mut in_cell = false;
    let mut cell_text = String::new();

    let mut in_para = false;
    let mut current_runs: Vec<DocxRun> = Vec::new();
    let mut current_media_rels: Vec<String> = Vec::new();

    let mut in_run = false;
    let mut in_rpr = false;
    let mut run_style = DocxRun::default();
    let mut run_text = String::new();
    let mut in_wt = false;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = e.local_name();
                match local.as_ref() {
                    b"tbl" => {
                        if !in_table {
                            in_table = true;
                            table_depth = 1;
                            current_table.clear();
                        } else {
                            table_depth += 1;
                        }
                    }
                    b"tr" if in_table && table_depth == 1 => current_row.clear(),
                    b"tc" if in_table && table_depth == 1 => {
                        in_cell = true;
                        cell_text.clear();
                    }
                    b"p" if !in_table => {
                        in_para = true;
                        current_runs.clear();
                        current_media_rels.clear();
                    }
                    b"r" if in_para && !in_table => {
                        in_run = true;
                        run_style = DocxRun::default();
                        run_text.clear();
                    }
                    b"rPr" if in_run => in_rpr = true,
                    b"t" if in_run || in_cell => in_wt = true,
                    b"oMath" | b"oMathPara" => {
                        let latex = read_omml_to_latex(&mut reader, local.as_ref());
                        if !latex.is_empty() {
                            omml_count += 1;
                            let wrapped = format!(" ${latex}$ ");
                            if in_cell {
                                cell_text.push_str(&wrapped);
                            } else if in_para {
                                let mut r = run_style.clone();
                                r.text = wrapped;
                                r.image_rel_id = None;
                                current_runs.push(r);
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let local = e.local_name();
                match local.as_ref() {
                    b"color" if in_rpr => {
                        if let Some(v) = attr_val(&e, b"val") {
                            let cleaned = v.trim().trim_start_matches('#').to_string();
                            if !cleaned.is_empty() && !cleaned.eq_ignore_ascii_case("auto") {
                                if is_red_hex_color(&cleaned) {
                                    run_style.red = true;
                                }
                                run_style.color = Some(cleaned);
                            }
                        }
                    }
                    b"b" if in_rpr => {
                        let v = attr_val(&e, b"val")
                            .unwrap_or_default()
                            .to_ascii_lowercase();
                        if v != "0" && v != "false" && v != "off" {
                            run_style.bold = true;
                        }
                    }
                    b"i" if in_rpr => {
                        let v = attr_val(&e, b"val")
                            .unwrap_or_default()
                            .to_ascii_lowercase();
                        if v != "0" && v != "false" && v != "off" {
                            run_style.italic = true;
                        }
                    }
                    b"u" if in_rpr => {
                        let v = attr_val(&e, b"val")
                            .unwrap_or_default()
                            .to_ascii_lowercase();
                        if v != "none" && v != "0" && v != "false" {
                            run_style.underline = true;
                        }
                    }
                    b"highlight" if in_rpr => {
                        let v = attr_val(&e, b"val")
                            .unwrap_or_default()
                            .to_ascii_lowercase();
                        if !v.is_empty() && v != "none" && v != "white" {
                            run_style.highlight = true;
                        }
                    }
                    b"shd" if in_rpr => {
                        if let Some(fill) = attr_val(&e, b"fill") {
                            let f = fill.trim().trim_start_matches('#').to_ascii_lowercase();
                            if !f.is_empty() && f != "auto" && f != "ffffff" && f != "000000" {
                                run_style.highlight = true;
                            }
                        }
                    }
                    b"tab" => {
                        if in_cell {
                            cell_text.push(' ');
                        } else if in_run {
                            run_text.push('\t');
                        }
                    }
                    b"br" | b"cr" => {
                        if in_cell {
                            cell_text.push(' ');
                        } else if in_run {
                            run_text.push('\n');
                        }
                    }
                    b"blip" => {
                        if let Some(rid) = attr_val(&e, b"embed") {
                            if in_para {
                                if !run_text.is_empty() {
                                    let mut r = run_style.clone();
                                    r.text = std::mem::take(&mut run_text);
                                    current_runs.push(r);
                                }
                                current_media_rels.push(rid.clone());
                                current_runs.push(DocxRun {
                                    image_rel_id: Some(rid),
                                    ..DocxRun::default()
                                });
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) => {
                if in_wt {
                    if let Ok(t) = e.unescape() {
                        if in_cell {
                            cell_text.push_str(&t);
                        } else if in_run {
                            run_text.push_str(&t);
                        }
                    }
                }
            }
            Ok(Event::End(e)) => {
                let local = e.local_name();
                match local.as_ref() {
                    b"t" => in_wt = false,
                    b"rPr" => in_rpr = false,
                    b"r" if in_run => {
                        in_run = false;
                        if !run_text.is_empty() {
                            let mut r = run_style.clone();
                            r.text = std::mem::take(&mut run_text);
                            current_runs.push(r);
                        }
                    }
                    b"p" if in_para && !in_table => {
                        in_para = false;
                        let idx = elements.len();
                        let runs = std::mem::take(&mut current_runs);
                        let media_rel_ids = std::mem::take(&mut current_media_rels);
                        for rid in &media_rel_ids {
                            rel_to_para.entry(rid.clone()).or_insert(idx);
                        }
                        let mut text = String::new();
                        for r in &runs {
                            text.push_str(&r.text);
                        }
                        let trimmed = text.trim().to_string();
                        if !trimmed.is_empty() || !media_rel_ids.is_empty() {
                            elements.push(DocxElement::Paragraph {
                                index: idx,
                                text: trimmed,
                                runs,
                                media_rel_ids,
                            });
                        }
                    }
                    b"p" if in_cell => {
                        if !cell_text.ends_with(' ') && !cell_text.is_empty() {
                            cell_text.push(' ');
                        }
                    }
                    b"tc" if in_cell && table_depth == 1 => {
                        in_cell = false;
                        current_row.push(cell_text.trim().to_string());
                        cell_text.clear();
                    }
                    b"tr" if in_table && table_depth == 1 => {
                        if current_row.iter().any(|c| !c.is_empty()) {
                            current_table.push(std::mem::take(&mut current_row));
                        } else {
                            current_row.clear();
                        }
                    }
                    b"tbl" if in_table => {
                        table_depth = table_depth.saturating_sub(1);
                        if table_depth == 0 {
                            in_table = false;
                            if !current_table.is_empty() {
                                let idx = elements.len();
                                let rows = std::mem::take(&mut current_table);
                                let markdown = format_markdown_table(&rows);
                                elements.push(DocxElement::Table {
                                    index: idx,
                                    rows,
                                    markdown,
                                });
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    (elements, rel_to_para, omml_count)
}

/// Converts an OOXML `<m:oMath>...</m:oMath>` subtree into clean LaTeX for KaTeX rendering.
pub fn read_omml_to_latex(reader: &mut Reader<&[u8]>, end_tag: &[u8]) -> String {
    #[derive(Debug)]
    enum OmmlFrame {
        Frac { part: usize, num: String, den: String },
        Sup { part: usize, base: String, exp: String },
        Sub { part: usize, base: String, idx: String },
        SubSup { part: usize, base: String, sub: String, sup: String },
        Rad { part: usize, deg: String, expr: String },
        Delim { beg: String, end: String, body: String },
        Nary { sym: String, part: usize, sub: String, sup: String, body: String },
        LimLow { part: usize, base: String, lim: String },
        LimUpp { part: usize, base: String, lim: String },
        Func { part: usize, name: String, body: String },
        Acc { ch: String, body: String },
        Bar { body: String },
        Matrix { rows: Vec<Vec<String>>, cur_row: Vec<String>, cur_cell: String },
        EqArr { rows: Vec<String>, cur: String },
        Group(String),
    }

    impl OmmlFrame {
        fn push_text(&mut self, s: &str) {
            match self {
                OmmlFrame::Frac { part, num, den } => {
                    if *part == 0 {
                        num.push_str(s);
                    } else {
                        den.push_str(s);
                    }
                }
                OmmlFrame::Sup { part, base, exp } => {
                    if *part == 0 {
                        base.push_str(s);
                    } else {
                        exp.push_str(s);
                    }
                }
                OmmlFrame::Sub { part, base, idx } => {
                    if *part == 0 {
                        base.push_str(s);
                    } else {
                        idx.push_str(s);
                    }
                }
                OmmlFrame::SubSup {
                    part,
                    base,
                    sub,
                    sup,
                } => match *part {
                    0 => base.push_str(s),
                    1 => sub.push_str(s),
                    _ => sup.push_str(s),
                },
                OmmlFrame::Rad { part, deg, expr } => {
                    if *part == 0 {
                        deg.push_str(s);
                    } else {
                        expr.push_str(s);
                    }
                }
                OmmlFrame::Delim { body, .. } => body.push_str(s),
                OmmlFrame::Nary {
                    part,
                    sub,
                    sup,
                    body,
                    ..
                } => match *part {
                    1 => sub.push_str(s),
                    2 => sup.push_str(s),
                    _ => body.push_str(s),
                },
                OmmlFrame::LimLow { part, base, lim } | OmmlFrame::LimUpp { part, base, lim } => {
                    if *part == 0 {
                        base.push_str(s);
                    } else {
                        lim.push_str(s);
                    }
                }
                OmmlFrame::Func { part, name, body } => {
                    if *part == 0 {
                        name.push_str(s);
                    } else {
                        body.push_str(s);
                    }
                }
                OmmlFrame::Acc { body, .. } | OmmlFrame::Bar { body } => body.push_str(s),
                OmmlFrame::Matrix { cur_cell, .. } => cur_cell.push_str(s),
                OmmlFrame::EqArr { cur, .. } => cur.push_str(s),
                OmmlFrame::Group(out) => out.push_str(s),
            }
        }

        fn render(self) -> String {
            match self {
                OmmlFrame::Frac { num, den, .. } => {
                    format!(r"\frac{{{}}}{{{}}}", num.trim(), den.trim())
                }
                OmmlFrame::Sup { base, exp, .. } => {
                    format!("{}^{{{}}}", base.trim(), exp.trim())
                }
                OmmlFrame::Sub { base, idx, .. } => {
                    format!("{}_{{{}}}", base.trim(), idx.trim())
                }
                OmmlFrame::SubSup { base, sub, sup, .. } => {
                    format!("{}_{{{}}}^{{{}}}", base.trim(), sub.trim(), sup.trim())
                }
                OmmlFrame::Rad { deg, expr, .. } => {
                    if deg.trim().is_empty() {
                        format!(r"\sqrt{{{}}}", expr.trim())
                    } else {
                        format!(r"\sqrt[{}]{{{}}}", deg.trim(), expr.trim())
                    }
                }
                OmmlFrame::Delim { beg, end, body } => {
                    let b = match beg.as_str() {
                        "" => "(",
                        "{" => r"\{",
                        other => other,
                    };
                    let e = match end.as_str() {
                        "" => ")",
                        "}" => r"\}",
                        other => other,
                    };
                    format!(r"\left{b}{}\right{e}", body.trim())
                }
                OmmlFrame::Nary {
                    sym,
                    sub,
                    sup,
                    body,
                    ..
                } => {
                    let mut out = sym;
                    if !sub.trim().is_empty() {
                        out.push_str(&format!("_{{{}}}", sub.trim()));
                    }
                    if !sup.trim().is_empty() {
                        out.push_str(&format!("^{{{}}}", sup.trim()));
                    }
                    if !body.trim().is_empty() {
                        out.push(' ');
                        out.push_str(body.trim());
                    }
                    out
                }
                OmmlFrame::LimLow { base, lim, .. } => {
                    let b = base.trim();
                    let cmd = if b == "lim" { r"\lim" } else { b };
                    format!("{cmd}_{{{}}}", lim.trim())
                }
                OmmlFrame::LimUpp { base, lim, .. } => {
                    format!("{}^{{{}}}", base.trim(), lim.trim())
                }
                OmmlFrame::Func { name, body, .. } => {
                    let fn_cmd = match name.trim() {
                        "sin" => r"\sin",
                        "cos" => r"\cos",
                        "tan" => r"\tan",
                        "cot" => r"\cot",
                        "log" => r"\log",
                        "ln" => r"\ln",
                        "lim" => r"\lim",
                        "max" => r"\max",
                        "min" => r"\min",
                        other => other,
                    };
                    format!("{fn_cmd}{{{}}}", body.trim())
                }
                OmmlFrame::Acc { ch, body } => match ch.as_str() {
                    "\u{20D7}" | "→" => format!(r"\vec{{{}}}", body.trim()),
                    "^" | "\u{0302}" => format!(r"\hat{{{}}}", body.trim()),
                    "~" | "\u{0303}" => format!(r"\tilde{{{}}}", body.trim()),
                    _ => format!(r"\overline{{{}}}", body.trim()),
                },
                OmmlFrame::Bar { body } => format!(r"\overline{{{}}}", body.trim()),
                OmmlFrame::Matrix { rows, .. } => {
                    let body = rows
                        .into_iter()
                        .map(|r| r.join(" & "))
                        .collect::<Vec<_>>()
                        .join(r" \\ ");
                    format!(r"\begin{{matrix}}{body}\end{{matrix}}")
                }
                OmmlFrame::EqArr { rows, .. } => {
                    let body = rows.join(r" \\ ");
                    format!(r"\begin{{aligned}}{body}\end{{aligned}}")
                }
                OmmlFrame::Group(s) => s,
            }
        }
    }

    let mut stack = vec![OmmlFrame::Group(String::new())];
    let mut in_mt = false;
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = e.local_name();
                match local.as_ref() {
                    b"f" => stack.push(OmmlFrame::Frac {
                        part: 0,
                        num: String::new(),
                        den: String::new(),
                    }),
                    b"num" => {
                        if let Some(OmmlFrame::Frac { part, .. }) = stack.last_mut() {
                            *part = 0;
                        }
                    }
                    b"den" => {
                        if let Some(OmmlFrame::Frac { part, .. }) = stack.last_mut() {
                            *part = 1;
                        }
                    }
                    b"sSup" => stack.push(OmmlFrame::Sup {
                        part: 0,
                        base: String::new(),
                        exp: String::new(),
                    }),
                    b"sSub" => stack.push(OmmlFrame::Sub {
                        part: 0,
                        base: String::new(),
                        idx: String::new(),
                    }),
                    b"sSubSup" => stack.push(OmmlFrame::SubSup {
                        part: 0,
                        base: String::new(),
                        sub: String::new(),
                        sup: String::new(),
                    }),
                    b"limLow" => stack.push(OmmlFrame::LimLow {
                        part: 0,
                        base: String::new(),
                        lim: String::new(),
                    }),
                    b"limUpp" => stack.push(OmmlFrame::LimUpp {
                        part: 0,
                        base: String::new(),
                        lim: String::new(),
                    }),
                    b"lim" => match stack.last_mut() {
                        Some(OmmlFrame::LimLow { part, .. })
                        | Some(OmmlFrame::LimUpp { part, .. }) => *part = 1,
                        _ => {}
                    },
                    b"e" => match stack.last_mut() {
                        Some(OmmlFrame::Sup { part, .. })
                        | Some(OmmlFrame::Sub { part, .. })
                        | Some(OmmlFrame::SubSup { part, .. })
                        | Some(OmmlFrame::LimLow { part, .. })
                        | Some(OmmlFrame::LimUpp { part, .. }) => *part = 0,
                        Some(OmmlFrame::Rad { part, .. }) | Some(OmmlFrame::Func { part, .. }) => {
                            *part = 1
                        }
                        Some(OmmlFrame::Nary { part, .. }) => *part = 3,
                        Some(OmmlFrame::Matrix { cur_cell, .. }) => cur_cell.clear(),
                        Some(OmmlFrame::EqArr { cur, .. }) => cur.clear(),
                        _ => {}
                    },
                    b"sup" => match stack.last_mut() {
                        Some(OmmlFrame::Sup { part, .. }) => *part = 1,
                        Some(OmmlFrame::SubSup { part, .. })
                        | Some(OmmlFrame::Nary { part, .. }) => *part = 2,
                        _ => {}
                    },
                    b"sub" => match stack.last_mut() {
                        Some(OmmlFrame::Sub { part, .. })
                        | Some(OmmlFrame::SubSup { part, .. })
                        | Some(OmmlFrame::Nary { part, .. }) => *part = 1,
                        _ => {}
                    },
                    b"rad" => stack.push(OmmlFrame::Rad {
                        part: 1,
                        deg: String::new(),
                        expr: String::new(),
                    }),
                    b"deg" => {
                        if let Some(OmmlFrame::Rad { part, .. }) = stack.last_mut() {
                            *part = 0;
                        }
                    }
                    b"d" => stack.push(OmmlFrame::Delim {
                        beg: "(".to_string(),
                        end: ")".to_string(),
                        body: String::new(),
                    }),
                    b"nary" => stack.push(OmmlFrame::Nary {
                        sym: r"\int".to_string(),
                        part: 3,
                        sub: String::new(),
                        sup: String::new(),
                        body: String::new(),
                    }),
                    b"func" => stack.push(OmmlFrame::Func {
                        part: 0,
                        name: String::new(),
                        body: String::new(),
                    }),
                    b"fName" => {
                        if let Some(OmmlFrame::Func { part, .. }) = stack.last_mut() {
                            *part = 0;
                        }
                    }
                    b"acc" => stack.push(OmmlFrame::Acc {
                        ch: "→".to_string(),
                        body: String::new(),
                    }),
                    b"bar" => stack.push(OmmlFrame::Bar {
                        body: String::new(),
                    }),
                    b"m" => stack.push(OmmlFrame::Matrix {
                        rows: Vec::new(),
                        cur_row: Vec::new(),
                        cur_cell: String::new(),
                    }),
                    b"mr" => {
                        if let Some(OmmlFrame::Matrix { cur_row, .. }) = stack.last_mut() {
                            cur_row.clear();
                        }
                    }
                    b"eqArr" => stack.push(OmmlFrame::EqArr {
                        rows: Vec::new(),
                        cur: String::new(),
                    }),
                    b"t" => in_mt = true,
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let local = e.local_name();
                match local.as_ref() {
                    b"chr" => {
                        if let Some(v) = attr_val(&e, b"val") {
                            let sym = match v.as_str() {
                                "∑" => r"\sum",
                                "∏" => r"\prod",
                                "∫" => r"\int",
                                "∬" => r"\iint",
                                "∮" => r"\oint",
                                "⋃" => r"\bigcup",
                                "⋂" => r"\bigcap",
                                other => other,
                            };
                            match stack.last_mut() {
                                Some(OmmlFrame::Nary { sym: s, .. }) => *s = sym.to_string(),
                                Some(OmmlFrame::Acc { ch, .. }) => *ch = v,
                                _ => {}
                            }
                        }
                    }
                    b"begChr" => {
                        if let Some(v) = attr_val(&e, b"val") {
                            if let Some(OmmlFrame::Delim { beg, .. }) = stack.last_mut() {
                                *beg = v;
                            }
                        }
                    }
                    b"endChr" => {
                        if let Some(v) = attr_val(&e, b"val") {
                            if let Some(OmmlFrame::Delim { end, .. }) = stack.last_mut() {
                                *end = v;
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) => {
                if in_mt {
                    if let Ok(t) = e.unescape() {
                        let mapped = map_unicode_math_to_latex(&t);
                        if let Some(frame) = stack.last_mut() {
                            frame.push_text(&mapped);
                        }
                    }
                }
            }
            Ok(Event::End(e)) => {
                let local = e.local_name();
                if local.as_ref() == end_tag {
                    break;
                }
                match local.as_ref() {
                    b"t" => in_mt = false,
                    b"e" => match stack.last_mut() {
                        Some(OmmlFrame::Matrix {
                            cur_row, cur_cell, ..
                        }) => {
                            cur_row.push(std::mem::take(cur_cell).trim().to_string());
                        }
                        Some(OmmlFrame::EqArr { rows, cur }) => {
                            let line = std::mem::take(cur).trim().to_string();
                            if !line.is_empty() {
                                rows.push(line);
                            }
                        }
                        _ => {}
                    },
                    b"mr" => {
                        if let Some(OmmlFrame::Matrix { rows, cur_row, .. }) = stack.last_mut() {
                            rows.push(std::mem::take(cur_row));
                        }
                    }
                    b"f" | b"sSup" | b"sSub" | b"sSubSup" | b"rad" | b"d" | b"nary" | b"func"
                    | b"acc" | b"bar" | b"m" | b"limLow" | b"limUpp" | b"eqArr"
                        if stack.len() > 1 =>
                    {
                        let finished = stack.pop().unwrap().render();
                        if let Some(parent) = stack.last_mut() {
                            parent.push_text(&finished);
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    let mut combined = String::new();
    while let Some(f) = stack.pop() {
        let s = f.render();
        combined = format!("{s}{combined}");
    }
    combined.trim().to_string()
}

fn map_unicode_math_to_latex(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            'α' => out.push_str(r"\alpha "),
            'β' => out.push_str(r"\beta "),
            'γ' => out.push_str(r"\gamma "),
            'δ' => out.push_str(r"\delta "),
            'Δ' => out.push_str(r"\Delta "),
            'ε' | 'ϵ' => out.push_str(r"\varepsilon "),
            'θ' => out.push_str(r"\theta "),
            'λ' => out.push_str(r"\lambda "),
            'μ' => out.push_str(r"\mu "),
            'π' => out.push_str(r"\pi "),
            'ρ' => out.push_str(r"\rho "),
            'σ' => out.push_str(r"\sigma "),
            'φ' | 'ϕ' => out.push_str(r"\varphi "),
            'ω' => out.push_str(r"\omega "),
            'Ω' => out.push_str(r"\Omega "),
            '∞' => out.push_str(r"\infty "),
            '≤' => out.push_str(r"\le "),
            '≥' => out.push_str(r"\ge "),
            '≠' => out.push_str(r"\ne "),
            '≈' => out.push_str(r"\approx "),
            '±' => out.push_str(r"\pm "),
            '×' => out.push_str(r"\times "),
            '÷' => out.push_str(r"\div "),
            '·' => out.push_str(r"\cdot "),
            '→' => out.push_str(r"\to "),
            '⇒' => out.push_str(r"\Rightarrow "),
            '⇔' => out.push_str(r"\Leftrightarrow "),
            '∈' => out.push_str(r"\in "),
            '∉' => out.push_str(r"\notin "),
            '⊂' => out.push_str(r"\subset "),
            '∪' => out.push_str(r"\cup "),
            '∩' => out.push_str(r"\cap "),
            '∀' => out.push_str(r"\forall "),
            '∃' => out.push_str(r"\exists "),
            '∂' => out.push_str(r"\partial "),
            'ℝ' => out.push_str(r"\mathbb{R}"),
            'ℕ' => out.push_str(r"\mathbb{N}"),
            'ℤ' => out.push_str(r"\mathbb{Z}"),
            'ℚ' => out.push_str(r"\mathbb{Q}"),
            '−' => out.push('-'),
            other => out.push(other),
        }
    }
    out
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::Write;

    pub(crate) fn build_test_docx_bytes(doc_xml: &str, media: Option<(&str, &[u8])>) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zw = zip::ZipWriter::new(&mut cursor);
            let opts = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            zw.start_file("word/document.xml", opts).unwrap();
            zw.write_all(doc_xml.as_bytes()).unwrap();
            if let Some((fname, bytes)) = media {
                let rels = format!(
                    r#"<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/{fname}"/></Relationships>"#
                );
                zw.start_file("word/_rels/document.xml.rels", opts).unwrap();
                zw.write_all(rels.as_bytes()).unwrap();
                zw.start_file(format!("word/media/{fname}"), opts).unwrap();
                zw.write_all(bytes).unwrap();
            }
            zw.finish().unwrap();
        }
        cursor.into_inner()
    }

    #[test]
    fn extracts_styled_runs_omml_tables_and_media_locally() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                    xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
                    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
          <w:body>
            <w:p>
              <w:r><w:rPr><w:b/><w:i/></w:rPr><w:t>Câu 1: Tính </w:t></w:r>
              <m:oMath>
                <m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:den></m:f>
              </m:oMath>
              <w:r><w:drawing><a:blip r:embed="rId5"/></w:drawing></w:r>
            </w:p>
            <w:p>
              <w:r><w:rPr><w:color w:val="FF0000"/><w:u w:val="single"/><w:highlight w:val="yellow"/></w:rPr><w:t>A. Đáp án đúng</w:t></w:r>
            </w:p>
            <w:tbl>
              <w:tr><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc></w:tr>
              <w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>C</w:t></w:r></w:p></w:tc></w:tr>
            </w:tbl>
          </w:body>
        </w:document>"#;
        let fake_png = [0x89u8, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00];
        let docx_bytes = build_test_docx_bytes(xml, Some(("img1.png", &fake_png)));

        let res = extract_docx_local_impl(&docx_bytes).expect("extract docx");
        assert_eq!(res.kind, "docx_extract_v1");
        assert_eq!(res.omml_count, 1);
        assert_eq!(res.media.len(), 1);
        assert_eq!(res.media[0].rel_id, "rId5");
        assert_eq!(res.media[0].paragraph_index, Some(0));
        assert!(res.media[0].data_url.starts_with("data:image/png;base64,"));
        assert!(res.plain_text.contains(r"\frac{1}{x^{2}}"));

        // Verify bold, italic, red, underline, highlight preserved
        if let DocxElement::Paragraph { runs, .. } = &res.elements[0] {
            assert!(runs[0].bold && runs[0].italic);
        } else {
            panic!("expected paragraph 0");
        }
        if let DocxElement::Paragraph { runs, .. } = &res.elements[1] {
            assert!(runs[0].red && runs[0].underline && runs[0].highlight);
        } else {
            panic!("expected paragraph 1");
        }
        assert!(matches!(res.elements[2], DocxElement::Table { .. }));
    }
}
