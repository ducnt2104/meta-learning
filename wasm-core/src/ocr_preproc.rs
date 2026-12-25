use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
pub struct OcrPreprocOptions {
    #[serde(default = "default_true")]
    pub grayscale: bool,
    #[serde(default = "default_true")]
    pub denoise: bool,
    #[serde(default = "default_true")]
    pub clahe: bool,
    #[serde(default = "default_true")]
    pub adaptive_threshold: bool,
    #[serde(default = "default_true")]
    pub deskew: bool,
    #[serde(default)]
    pub angle_deg: Option<f32>,
    #[serde(default = "default_window")]
    pub threshold_window: usize,
    #[serde(default = "default_sauvola_k")]
    pub sauvola_k: f32,
}

fn default_true() -> bool {
    true
}
fn default_window() -> usize {
    25
}
fn default_sauvola_k() -> f32 {
    0.18
}

impl Default for OcrPreprocOptions {
    fn default() -> Self {
        Self {
            grayscale: true,
            denoise: true,
            clahe: true,
            adaptive_threshold: true,
            deskew: true,
            angle_deg: None,
            threshold_window: 25,
            sauvola_k: 0.18,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ColumnRect {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OcrLayoutReport {
    pub width: u32,
    pub height: u32,
    pub deskew_angle_deg: f32,
    pub is_two_column: bool,
    pub columns: Vec<ColumnRect>,
    pub contrast_score: f32,
    pub blur_estimate: f32,
    pub needs_enhancement: bool,
    pub elapsed_us: u64,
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

/// Converts RGBA bytes into BT.601 luminance grayscale buffer (1 byte per pixel).
fn rgba_to_luma(rgba: &[u8], w: usize, h: usize) -> Vec<u8> {
    let n = w * h;
    let mut out = vec![255u8; n];
    for i in 0..n {
        let base = i * 4;
        let r = rgba[base] as u32;
        let g = rgba[base + 1] as u32;
        let b = rgba[base + 2] as u32;
        let a = rgba[base + 3] as u32;
        // Blend transparent pixels onto white paper background
        let luma = (77 * r + 150 * g + 29 * b) >> 8;
        out[i] = if a == 255 {
            luma as u8
        } else {
            ((luma * a + 255 * (255 - a)) / 255) as u8
        };
    }
    out
}

/// Fast 3x3 median filter for salt-and-pepper scan noise removal while preserving thin strokes.
fn median_3x3(src: &[u8], w: usize, h: usize) -> Vec<u8> {
    if w < 3 || h < 3 {
        return src.to_vec();
    }
    let mut dst = src.to_vec();
    let mut win = [0u8; 9];
    for y in 1..(h - 1) {
        let row_prev = (y - 1) * w;
        let row_curr = y * w;
        let row_next = (y + 1) * w;
        for x in 1..(w - 1) {
            win[0] = src[row_prev + x - 1];
            win[1] = src[row_prev + x];
            win[2] = src[row_prev + x + 1];
            win[3] = src[row_curr + x - 1];
            win[4] = src[row_curr + x];
            win[5] = src[row_curr + x + 1];
            win[6] = src[row_next + x - 1];
            win[7] = src[row_next + x];
            win[8] = src[row_next + x + 1];
            win.select_nth_unstable(4);
            dst[row_curr + x] = win[4];
        }
    }
    dst
}

/// Tile-based Contrast Limited Adaptive Histogram Equalization (CLAHE) with bilinear tile interpolation.
fn apply_clahe(src: &[u8], w: usize, h: usize, tiles_x: usize, tiles_y: usize, clip_factor: f32) -> Vec<u8> {
    if w < 16 || h < 16 {
        return src.to_vec();
    }
    let tx = tiles_x.clamp(2, 8);
    let ty = tiles_y.clamp(2, 8);
    let tile_w = (w as f32) / (tx as f32);
    let tile_h = (h as f32) / (ty as f32);

    // Build clipped CDF LUT per tile
    let mut luts = vec![[0u8; 256]; tx * ty];
    for gy in 0..ty {
        let y0 = (gy as f32 * tile_h).floor() as usize;
        let y1 = (((gy + 1) as f32 * tile_h).ceil() as usize).min(h);
        for gx in 0..tx {
            let x0 = (gx as f32 * tile_w).floor() as usize;
            let x1 = (((gx + 1) as f32 * tile_w).ceil() as usize).min(w);
            let mut hist = [0u32; 256];
            let mut count = 0u32;
            for y in y0..y1 {
                let row = y * w;
                for x in x0..x1 {
                    hist[src[row + x] as usize] += 1;
                    count += 1;
                }
            }
            if count == 0 {
                for i in 0..256 {
                    luts[gy * tx + gx][i] = i as u8;
                }
                continue;
            }
            let clip_limit = ((count as f32 / 256.0) * clip_factor).max(2.0) as u32;
            let mut excess = 0u32;
            for bin in &mut hist {
                if *bin > clip_limit {
                    excess += *bin - clip_limit;
                    *bin = clip_limit;
                }
            }
            let redist = excess / 256;
            let rem = (excess % 256) as usize;
            for (i, bin) in hist.iter_mut().enumerate() {
                *bin += redist + u32::from(i < rem);
            }
            let mut cdf = 0u32;
            let lut = &mut luts[gy * tx + gx];
            for i in 0..256 {
                cdf += hist[i];
                let mapped = ((cdf as f32 / count as f32) * 255.0).round().clamp(0.0, 255.0) as u8;
                lut[i] = mapped;
            }
        }
    }

    // Bilinearly blend neighboring tile LUTs
    let mut dst = vec![0u8; w * h];
    for y in 0..h {
        let fy = ((y as f32 + 0.5) / tile_h) - 0.5;
        let gy0 = fy.floor().clamp(0.0, (ty - 1) as f32) as usize;
        let gy1 = (gy0 + 1).min(ty - 1);
        let wy = (fy - gy0 as f32).clamp(0.0, 1.0);
        let row = y * w;
        for x in 0..w {
            let fx = ((x as f32 + 0.5) / tile_w) - 0.5;
            let gx0 = fx.floor().clamp(0.0, (tx - 1) as f32) as usize;
            let gx1 = (gx0 + 1).min(tx - 1);
            let wx = (fx - gx0 as f32).clamp(0.0, 1.0);
            let p = src[row + x] as usize;

            let v00 = luts[gy0 * tx + gx0][p] as f32;
            let v10 = luts[gy0 * tx + gx1][p] as f32;
            let v01 = luts[gy1 * tx + gx0][p] as f32;
            let v11 = luts[gy1 * tx + gx1][p] as f32;
            let top = v00 + (v10 - v00) * wx;
            let bot = v01 + (v11 - v01) * wx;
            dst[row + x] = (top + (bot - top) * wy).round().clamp(0.0, 255.0) as u8;
        }
    }
    dst
}

/// Fast O(W*H) integral-image Sauvola adaptive thresholding for clean OCR binarization.
fn sauvola_threshold(src: &[u8], w: usize, h: usize, window: usize, k: f32) -> Vec<u8> {
    let win = window.clamp(7, 65) | 1;
    let r = win / 2;
    let stride = w + 1;
    let mut sat = vec![0f64; (w + 1) * (h + 1)];
    let mut sat_sq = vec![0f64; (w + 1) * (h + 1)];

    for y in 0..h {
        let mut row_s = 0.0;
        let mut row_sq = 0.0;
        for x in 0..w {
            let v = src[y * w + x] as f64;
            row_s += v;
            row_sq += v * v;
            let idx = (y + 1) * stride + (x + 1);
            let above = y * stride + (x + 1);
            sat[idx] = sat[above] + row_s;
            sat_sq[idx] = sat_sq[above] + row_sq;
        }
    }

    let mut dst = vec![255u8; w * h];
    let kf = k.clamp(0.05, 0.5) as f64;
    for y in 0..h {
        let y0 = y.saturating_sub(r);
        let y1 = (y + r + 1).min(h);
        for x in 0..w {
            let x0 = x.saturating_sub(r);
            let x1 = (x + r + 1).min(w);
            let area = ((y1 - y0) * (x1 - x0)).max(1) as f64;

            let a = y0 * stride + x0;
            let b = y0 * stride + x1;
            let c = y1 * stride + x0;
            let d = y1 * stride + x1;

            let sum = sat[d] - sat[b] - sat[c] + sat[a];
            let sum_sq = sat_sq[d] - sat_sq[b] - sat_sq[c] + sat_sq[a];
            let mean = sum / area;
            let var = (sum_sq / area - mean * mean).max(0.0);
            let std = var.sqrt();
            // Sauvola threshold: T = mean * (1 + k * (std / 128 - 1))
            let thresh = mean * (1.0 + kf * (std / 128.0 - 1.0));
            let px = src[y * w + x] as f64;
            dst[y * w + x] = if px < thresh - 4.0 { 0 } else { 255 };
        }
    }
    dst
}

/// Downsamples a grayscale image by integer step so layout/deskew analysis runs in < 5ms.
fn downsample_luma(src: &[u8], w: usize, h: usize, max_w: usize) -> (Vec<u8>, usize, usize) {
    if w <= max_w {
        return (src.to_vec(), w, h);
    }
    let step = (w / max_w).max(1);
    let nw = (w / step).max(1);
    let nh = (h / step).max(1);
    let mut out = vec![255u8; nw * nh];
    for y in 0..nh {
        let sy = (y * step).min(h - 1);
        for x in 0..nw {
            let sx = (x * step).min(w - 1);
            out[y * nw + x] = src[sy * w + sx];
        }
    }
    (out, nw, nh)
}

/// Horizontal projection-profile variance deskew estimator across `[-12°..+12°]`.
fn estimate_deskew_angle(luma: &[u8], w: usize, h: usize) -> f32 {
    if w < 32 || h < 32 {
        return 0.0;
    }
    let (small, sw, sh) = downsample_luma(luma, w, h, 360);
    // Compute global mean threshold to isolate ink pixels
    let mean: u64 = small.iter().map(|&v| v as u64).sum::<u64>() / (small.len().max(1) as u64);
    let ink_thresh = (mean.saturating_sub(24)).clamp(40, 210) as u8;

    let mut ink_pts: Vec<(f32, f32)> = Vec::with_capacity(small.len() / 8);
    let cx = (sw as f32) * 0.5;
    let cy = (sh as f32) * 0.5;
    for y in 0..sh {
        let row = y * sw;
        for x in 0..sw {
            if small[row + x] < ink_thresh {
                ink_pts.push((x as f32 - cx, y as f32 - cy));
            }
        }
    }
    if ink_pts.len() < 40 {
        return 0.0;
    }

    let score_angle = |deg: f32| -> f64 {
        let rad = deg.to_radians();
        let sin_a = rad.sin();
        let cos_a = rad.cos();
        let mut proj = vec![0u32; sh];
        for &(dx, dy) in &ink_pts {
            let ry = (-dx * sin_a + dy * cos_a + cy).round() as isize;
            if ry >= 0 && (ry as usize) < sh {
                proj[ry as usize] += 1;
            }
        }
        // Maximize sum of squared row-to-row differences (sharp text line transitions)
        let mut energy = 0f64;
        for i in 1..sh {
            let diff = proj[i] as f64 - proj[i - 1] as f64;
            energy += diff * diff;
        }
        energy
    };

    // Coarse search: -12..+12 deg in 1.0 deg steps
    let mut best_deg = 0.0f32;
    let mut best_score = score_angle(0.0);
    for step in -12..=12 {
        let d = step as f32;
        let sc = score_angle(d);
        if sc > best_score {
            best_score = sc;
            best_deg = d;
        }
    }

    // Fine search: best_deg +/- 1.0 deg in 0.25 deg steps
    let coarse_best = best_deg;
    for k in -4..=4 {
        let d = (coarse_best + (k as f32) * 0.25).clamp(-12.0, 12.0);
        let sc = score_angle(d);
        if sc > best_score {
            best_score = sc;
            best_deg = d;
        }
    }

    // Only report meaningful skew (>= 0.4 deg and >= 3% energy improvement over 0 deg)
    let zero_score = score_angle(0.0);
    if best_deg.abs() < 0.4 || best_score < zero_score * 1.03 {
        0.0
    } else {
        (best_deg * 100.0).round() / 100.0
    }
}

/// Rotates grayscale buffer by `angle_deg` (counter-clockwise correction) with bilinear interpolation & white fill.
fn rotate_luma_bilinear(src: &[u8], w: usize, h: usize, angle_deg: f32) -> Vec<u8> {
    if angle_deg.abs() < 0.1 || w < 2 || h < 2 {
        return src.to_vec();
    }
    let rad = (-angle_deg).to_radians();
    let cos_a = rad.cos();
    let sin_a = rad.sin();
    let cx = (w as f32 - 1.0) * 0.5;
    let cy = (h as f32 - 1.0) * 0.5;
    let mut dst = vec![255u8; w * h];

    for y in 0..h {
        let dy = y as f32 - cy;
        let row = y * w;
        for x in 0..w {
            let dx = x as f32 - cx;
            let sx = dx * cos_a - dy * sin_a + cx;
            let sy = dx * sin_a + dy * cos_a + cy;
            if sx < 0.0 || sy < 0.0 || sx >= (w - 1) as f32 || sy >= (h - 1) as f32 {
                continue;
            }
            let x0 = sx.floor() as usize;
            let y0 = sy.floor() as usize;
            let wx = sx - x0 as f32;
            let wy = sy - y0 as f32;
            let p00 = src[y0 * w + x0] as f32;
            let p10 = src[y0 * w + x0 + 1] as f32;
            let p01 = src[(y0 + 1) * w + x0] as f32;
            let p11 = src[(y0 + 1) * w + x0 + 1] as f32;
            let top = p00 + (p10 - p00) * wx;
            let bot = p01 + (p11 - p01) * wx;
            dst[row + x] = (top + (bot - top) * wy).round().clamp(0.0, 255.0) as u8;
        }
    }
    dst
}

/// Detects whether the scanned exam page has a 2-column layout via vertical ink-projection gutter analysis.
fn detect_columns(luma: &[u8], w: usize, h: usize) -> (bool, Vec<ColumnRect>) {
    let full = vec![ColumnRect {
        x: 0,
        y: 0,
        width: w as u32,
        height: h as u32,
    }];
    if w < 120 || h < 120 {
        return (false, full);
    }

    let mean: u64 = luma.iter().map(|&v| v as u64).sum::<u64>() / (luma.len().max(1) as u64);
    let ink_thresh = (mean.saturating_sub(25)).clamp(40, 210) as u8;

    // Ignore top 15% header (where title spans across both columns) and bottom 8% footer
    let y_start = (h * 15) / 100;
    let y_end = (h * 92) / 100;
    if y_end <= y_start + 10 {
        return (false, full);
    }

    let mut col_ink = vec![0u32; w];
    for y in y_start..y_end {
        let row = y * w;
        for x in 0..w {
            if luma[row + x] < ink_thresh {
                col_ink[x] += 1;
            }
        }
    }

    let total_ink: u64 = col_ink.iter().map(|&c| c as u64).sum();
    if total_ink < (w as u64) / 2 {
        return (false, full);
    }

    let avg_col_ink = (total_ink as f64) / (w as f64);
    let gutter_thresh = (avg_col_ink * 0.08).max(1.0) as u32;
    let min_gutter_w = ((w as f32) * 0.018).max(4.0) as usize;

    let search_start = (w * 36) / 100;
    let search_end = (w * 64) / 100;

    let mut best_run: Option<(usize, usize)> = None;
    let mut run_start: Option<usize> = None;

    for x in search_start..search_end {
        if col_ink[x] <= gutter_thresh {
            if run_start.is_none() {
                run_start = Some(x);
            }
        } else if let Some(rs) = run_start.take() {
            let len = x - rs;
            if len >= min_gutter_w {
                if best_run.map_or(true, |(bs, be)| len > be - bs) {
                    best_run = Some((rs, x));
                }
            }
        }
    }
    if let Some(rs) = run_start {
        let len = search_end - rs;
        if len >= min_gutter_w && best_run.map_or(true, |(bs, be)| len > be - bs) {
            best_run = Some((rs, search_end));
        }
    }

    if let Some((gs, ge)) = best_run {
        let left_ink: u64 = col_ink[..gs].iter().map(|&c| c as u64).sum();
        let right_ink: u64 = col_ink[ge..].iter().map(|&c| c as u64).sum();
        let left_ratio = left_ink as f64 / total_ink as f64;
        let right_ratio = right_ink as f64 / total_ink as f64;
        if left_ratio >= 0.18 && right_ratio >= 0.18 {
            let split_x = ((gs + ge) / 2) as u32;
            let pad = ((ge - gs) / 4).min(8) as u32;
            let left_w = split_x.saturating_sub(pad).max(1);
            let right_x = (split_x + pad).min((w as u32).saturating_sub(1));
            let right_w = (w as u32).saturating_sub(right_x).max(1);
            return (
                true,
                vec![
                    ColumnRect {
                        x: 0,
                        y: 0,
                        width: left_w,
                        height: h as u32,
                    },
                    ColumnRect {
                        x: right_x,
                        y: 0,
                        width: right_w,
                        height: h as u32,
                    },
                ],
            );
        }
    }

    (false, full)
}

fn estimate_contrast_and_blur(luma: &[u8], w: usize, h: usize) -> (f32, f32) {
    let (small, sw, sh) = downsample_luma(luma, w, h, 320);
    let mut hist = [0u32; 256];
    for &p in &small {
        hist[p as usize] += 1;
    }
    let n = small.len().max(1) as u32;
    let p5_target = (n * 5) / 100;
    let p95_target = (n * 95) / 100;
    let mut acc = 0u32;
    let mut p5 = 0u8;
    let mut p95 = 255u8;
    for (val, &cnt) in hist.iter().enumerate() {
        acc += cnt;
        if acc >= p5_target && p5 == 0 {
            p5 = val as u8;
        }
        if acc >= p95_target {
            p95 = val as u8;
            break;
        }
    }
    let contrast = ((p95.saturating_sub(p5)) as f32 / 255.0).clamp(0.0, 1.0);

    // Laplacian variance sharpness estimate
    let mut lap_sum = 0.0f64;
    let mut lap_sq = 0.0f64;
    let mut cnt = 0.0f64;
    if sw >= 3 && sh >= 3 {
        for y in 1..(sh - 1) {
            for x in 1..(sw - 1) {
                let c = small[y * sw + x] as f64;
                let lap = -4.0 * c
                    + small[(y - 1) * sw + x] as f64
                    + small[(y + 1) * sw + x] as f64
                    + small[y * sw + x - 1] as f64
                    + small[y * sw + x + 1] as f64;
                lap_sum += lap;
                lap_sq += lap * lap;
                cnt += 1.0;
            }
        }
    }
    let var = if cnt > 0.0 {
        let m = lap_sum / cnt;
        (lap_sq / cnt - m * m).max(0.0)
    } else {
        0.0
    };
    // Normalized blur score in [0..1]: 0 = crisp, 1 = very blurry
    let blur = (1.0 - (var.sqrt() / 35.0)).clamp(0.0, 1.0) as f32;
    (
        (contrast * 100.0).round() / 100.0,
        (blur * 100.0).round() / 100.0,
    )
}

pub fn detect_ocr_layout_rgba_impl(
    rgba: &[u8],
    width: u32,
    height: u32,
) -> Result<OcrLayoutReport, String> {
    let w = width as usize;
    let h = height as usize;
    let expected = w
        .checked_mul(h)
        .and_then(|n| n.checked_mul(4))
        .ok_or_else(|| "Kích thước ảnh không hợp lệ.".to_string())?;
    if w == 0 || h == 0 || rgba.len() < expected {
        return Err("Bộ đệm RGBA không đủ kích thước width * height * 4.".to_string());
    }

    let t0 = now_us();
    let luma = rgba_to_luma(rgba, w, h);
    let deskew_angle_deg = estimate_deskew_angle(&luma, w, h);
    let (is_two_column, columns) = detect_columns(&luma, w, h);
    let (contrast_score, blur_estimate) = estimate_contrast_and_blur(&luma, w, h);
    let needs_enhancement =
        contrast_score < 0.65 || blur_estimate > 0.45 || deskew_angle_deg.abs() >= 0.5;
    let elapsed_us = (now_us() - t0).max(0.0).round() as u64;

    Ok(OcrLayoutReport {
        width,
        height,
        deskew_angle_deg,
        is_two_column,
        columns,
        contrast_score,
        blur_estimate,
        needs_enhancement,
        elapsed_us,
    })
}

pub fn preprocess_ocr_rgba_impl(
    rgba: &[u8],
    width: u32,
    height: u32,
    opts_json: &str,
) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    let Some(expected) = w.checked_mul(h).and_then(|n| n.checked_mul(4)) else {
        return Vec::new();
    };
    if w == 0 || h == 0 || rgba.len() < expected {
        return rgba.to_vec();
    }

    let opts: OcrPreprocOptions = if opts_json.trim().is_empty() {
        OcrPreprocOptions::default()
    } else {
        serde_json::from_str(opts_json).unwrap_or_default()
    };

    if !opts.grayscale
        && !opts.denoise
        && !opts.clahe
        && !opts.adaptive_threshold
        && !opts.deskew
    {
        return rgba[..expected].to_vec();
    }

    let mut luma = rgba_to_luma(&rgba[..expected], w, h);

    if opts.denoise {
        luma = median_3x3(&luma, w, h);
    }
    if opts.clahe {
        luma = apply_clahe(&luma, w, h, 8, 8, 2.5);
    }
    if opts.deskew {
        let angle = opts
            .angle_deg
            .unwrap_or_else(|| estimate_deskew_angle(&luma, w, h));
        if angle.abs() >= 0.4 {
            luma = rotate_luma_bilinear(&luma, w, h, angle);
        }
    }
    if opts.adaptive_threshold {
        luma = sauvola_threshold(&luma, w, h, opts.threshold_window, opts.sauvola_k);
    }

    let mut out = vec![255u8; expected];
    for (i, &v) in luma.iter().enumerate() {
        let base = i * 4;
        out[base] = v;
        out[base + 1] = v;
        out[base + 2] = v;
        out[base + 3] = 255;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_two_column_layout_and_preprocesses_cleanly() {
        let w = 240usize;
        let h = 200usize;
        // White page with two dense dark text columns separated by a 24px white gutter
        let mut rgba = vec![255u8; w * h * 4];
        for y in 36..180 {
            if y % 8 < 4 {
                for x in 16..106 {
                    let b = (y * w + x) * 4;
                    rgba[b] = 30;
                    rgba[b + 1] = 30;
                    rgba[b + 2] = 30;
                }
                for x in 134..224 {
                    let b = (y * w + x) * 4;
                    rgba[b] = 30;
                    rgba[b + 1] = 30;
                    rgba[b + 2] = 30;
                }
            }
        }

        let report = detect_ocr_layout_rgba_impl(&rgba, w as u32, h as u32).unwrap();
        assert!(report.is_two_column, "expected 2-column layout detection");
        assert_eq!(report.columns.len(), 2);
        assert!(report.columns[0].width < 130);
        assert!(report.columns[1].x >= 110);

        let processed = preprocess_ocr_rgba_impl(&rgba, w as u32, h as u32, "{}");
        assert_eq!(processed.len(), w * h * 4);
        // Output should be crisp binarized black/white (0 or 255)
        assert!(processed.chunks_exact(4).all(|px| (px[0] == 0 || px[0] == 255) && px[3] == 255));
    }

    #[test]
    fn detects_skewed_text_lines_within_1_degree() {
        let w = 260usize;
        let h = 220usize;
        let mut rgba = vec![245u8; w * h * 4];
        let angle_rad = 4.0f32.to_radians();
        let cx = w as f32 / 2.0;
        let cy = h as f32 / 2.0;

        // Render synthetic horizontal text rows tilted by +4 deg
        for row_idx in 0..10 {
            let y0 = 30.0 + (row_idx as f32) * 16.0;
            for x in 30..230 {
                for dy in 0..3 {
                    let rx = x as f32 - cx;
                    let ry = (y0 + dy as f32) - cy;
                    let tx = (rx * angle_rad.cos() - ry * angle_rad.sin() + cx).round() as isize;
                    let ty = (rx * angle_rad.sin() + ry * angle_rad.cos() + cy).round() as isize;
                    if tx >= 0 && (tx as usize) < w && ty >= 0 && (ty as usize) < h {
                        let b = (ty as usize * w + tx as usize) * 4;
                        rgba[b] = 20;
                        rgba[b + 1] = 20;
                        rgba[b + 2] = 20;
                    }
                }
            }
        }

        let report = detect_ocr_layout_rgba_impl(&rgba, w as u32, h as u32).unwrap();
        assert!(
            (report.deskew_angle_deg - 4.0).abs() <= 1.0,
            "expected deskew angle ~4.0 deg, got {}",
            report.deskew_angle_deg
        );
    }
}
