use super::common::{fft_half_magnitude, get_f64, get_str, get_usize, round4};
use serde_json::{json, Value};
use std::f64::consts::PI;

// ============================================================================
// Kernel 18: `geo_earth_models` (Climate Climograph, Plate Drift, Tides, Solar)
// ============================================================================

pub fn compute_earth_models(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "solar");
    match mode {
        "climate" => {
            // Simplified parametric Köppen-Geiger monthly climograph model
            let lat = get_f64(p, "latitude_deg", 21.0, -85.0, 85.0);
            let elev_m = get_f64(p, "elevation_m", 15.0, 0.0, 5000.0);
            let continentality = get_f64(p, "continentality", 0.45, 0.1, 1.0);
            let monsoon = get_f64(p, "monsoon_strength", 0.8, 0.0, 1.5);

            let abs_lat = lat.abs();
            let base_t = 27.5 - 0.56 * abs_lat - (elev_m / 1000.0) * 6.5;
            let amp_t = (abs_lat * 0.28 + 3.0) * (0.5 + continentality);
            let hemi_sign = if lat >= 0.0 { 1.0 } else { -1.0 };

            let mut months = Vec::with_capacity(12);
            let mut t_sum = 0.0;
            let mut p_sum = 0.0;
            let mut t_min = f64::INFINITY;
            let mut t_max = f64::NEG_INFINITY;
            let mut p_min = f64::INFINITY;

            for m in 1..=12usize {
                let phase = 2.0 * PI * ((m as f64 - 7.0) / 12.0);
                let temp = base_t + hemi_sign * amp_t * phase.cos();
                let wet_factor = (0.5 + 0.5 * hemi_sign * (phase - 0.3).cos()).powf(1.5);
                let base_rain = (260.0 - abs_lat * 2.4).max(20.0);
                let precip = (base_rain * (0.25 + monsoon * wet_factor) * (1.2 - 0.5 * continentality))
                    .max(5.0);
                t_sum += temp;
                p_sum += precip;
                t_min = t_min.min(temp);
                t_max = t_max.max(temp);
                p_min = p_min.min(precip);
                months.push(json!({
                    "month": m,
                    "temp_c": round4(temp),
                    "precip_mm": round4(precip)
                }));
            }

            let koppen = if t_max < 10.0 {
                "E (Hàn đới / Cực)"
            } else if p_sum < 400.0 {
                "B (Khô hạn / Hoang mạc)"
            } else if t_min >= 18.0 {
                if p_min >= 60.0 {
                    "Af (Nhiệt đới ẩm xích đạo)"
                } else {
                    "Aw/Am (Nhiệt đới gió mùa)"
                }
            } else if t_min > -3.0 {
                "Cwa/Cfa (Cận nhiệt đới gió mùa)"
            } else {
                "D (Ôn đới lục địa)"
            };

            Ok(json!({
                "mode": "climate",
                "latitude_deg": lat,
                "elevation_m": elev_m,
                "mean_temp_c": round4(t_sum / 12.0),
                "temp_amplitude_c": round4(t_max - t_min),
                "annual_precip_mm": round4(p_sum),
                "koppen_zone": koppen,
                "months": months
            }))
        }
        "tides" => {
            // Harmonic tidal prediction (M2 lunar semidiurnal + S2 solar + K1 diurnal)
            let moon_phase_deg = get_f64(p, "moon_phase_deg", 0.0, 0.0, 360.0);
            let m2_amp = get_f64(p, "m2_amp_m", 1.2, 0.1, 6.0);
            let s2_amp = get_f64(p, "s2_amp_m", 0.55, 0.05, 3.0);
            let k1_amp = get_f64(p, "k1_amp_m", 0.35, 0.0, 2.0);
            let hours = get_usize(p, "hours", 48, 12, 168);

            let phase_shift = 2.0 * moon_phase_deg.to_radians();
            let mut series = Vec::with_capacity(hours * 2 + 1);
            let mut min_h = f64::INFINITY;
            let mut max_h = f64::NEG_INFINITY;

            for step in 0..=(hours * 2) {
                let h = step as f64 * 0.5;
                let w_m2 = 2.0 * PI * h / 12.4206;
                let w_s2 = 2.0 * PI * h / 12.0;
                let w_k1 = 2.0 * PI * h / 23.9345;
                let level = m2_amp * w_m2.cos() + s2_amp * (w_s2 + phase_shift).cos() + k1_amp * w_k1.cos();
                min_h = min_h.min(level);
                max_h = max_h.max(level);
                series.push(json!({ "hour": round4(h), "tide_m": round4(level) }));
            }

            let regime = if (moon_phase_deg % 180.0) < 25.0 || (moon_phase_deg % 180.0) > 155.0 {
                "Triều cường (Spring tide)"
            } else if (moon_phase_deg % 180.0 - 90.0).abs() < 25.0 {
                "Triều kém (Neap tide)"
            } else {
                "Triều trung bình"
            };

            Ok(json!({
                "mode": "tides",
                "moon_phase_deg": moon_phase_deg,
                "tide_regime": regime,
                "tidal_range_m": round4(max_h - min_h),
                "series": series
            }))
        }
        "tectonics" => {
            // Plate tectonics motion & earthquake/subduction profile
            let boundary = get_str(p, "boundary", "convergent");
            let rate_cm_yr = get_f64(p, "rate_cm_yr", 5.5, 0.5, 18.0);
            let myr_max = get_f64(p, "myr_max", 50.0, 1.0, 250.0);
            let steps = get_usize(p, "steps", 50, 5, 120);

            let mut series = Vec::with_capacity(steps);
            for i in 0..steps {
                let myr = myr_max * (i as f64 / (steps - 1) as f64);
                // 1 cm/yr * 1 Myr = 10 km
                let disp_km = rate_cm_yr * myr * 10.0;
                let elevation_km = match boundary {
                    "convergent" => (disp_km * 0.008).min(8.85),
                    "divergent" => -2.5 + (disp_km * 0.001).min(1.5),
                    _ => 0.2,
                };
                series.push(json!({
                    "myr": round4(myr),
                    "displacement_km": round4(disp_km),
                    "relief_km": round4(elevation_km)
                }));
            }
            let total_disp_km = rate_cm_yr * myr_max * 10.0;
            let feature_vi = match boundary {
                "convergent" => "Hút chìm / Dãy núi uốn nếp (Himalaya, Andes)",
                "divergent" => "Sống núi giữa đại dương / Tách giãn đáy biển",
                _ => "Đứt gãy trượt bằng (San Andreas)",
            };
            Ok(json!({
                "mode": "tectonics",
                "boundary": boundary,
                "rate_cm_yr": rate_cm_yr,
                "total_displacement_km": round4(total_disp_km),
                "landform_vi": feature_vi,
                "series": series
            }))
        }
        _ => {
            // Solar altitude, declination, day length & insolation by latitude and day-of-year
            let lat_deg = get_f64(p, "latitude_deg", 21.0285, -89.9, 89.9);
            let day_of_year = get_f64(p, "day_of_year", 172.0, 1.0, 365.0);
            let tilt_deg = get_f64(p, "axial_tilt_deg", 23.44, 0.0, 45.0);

            let decl_deg = tilt_deg * (2.0 * PI * (day_of_year - 81.0) / 365.0).sin();
            let lat = lat_deg.to_radians();
            let decl = decl_deg.to_radians();

            let cos_h0 = (-lat.tan() * decl.tan()).clamp(-1.0, 1.0);
            let day_length_h = (2.0 * cos_h0.acos().to_degrees()) / 15.0;
            let noon_alt_deg = (90.0 - (lat_deg - decl_deg).abs()).clamp(0.0, 90.0);

            let mut hourly = Vec::with_capacity(25);
            for hr in 0..=24usize {
                let h_angle = ((hr as f64 - 12.0) * 15.0).to_radians();
                let sin_alt = lat.sin() * decl.sin() + lat.cos() * decl.cos() * h_angle.cos();
                let alt_deg = sin_alt.clamp(-1.0, 1.0).asin().to_degrees();
                let insolation_w_m2 = if sin_alt > 0.0 {
                    1361.0 * 0.72 * sin_alt
                } else {
                    0.0
                };
                hourly.push(json!({
                    "hour": hr,
                    "altitude_deg": round4(alt_deg),
                    "insolation_w_m2": round4(insolation_w_m2)
                }));
            }

            Ok(json!({
                "mode": "solar",
                "latitude_deg": round4(lat_deg),
                "day_of_year": day_of_year,
                "declination_deg": round4(decl_deg),
                "noon_altitude_deg": round4(noon_alt_deg),
                "day_length_hours": round4(day_length_h),
                "night_length_hours": round4(24.0 - day_length_h),
                "hourly": hourly
            }))
        }
    }
}

pub fn eval_f32_earth_models(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_earth_models(p) else {
        return Vec::new();
    };
    if let Some(hourly) = val.get("hourly").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(hourly.len() * 3);
        for h in hourly {
            out.push(h["hour"].as_f64().unwrap_or(0.0) as f32);
            out.push(h["altitude_deg"].as_f64().unwrap_or(0.0) as f32);
            out.push(h["insolation_w_m2"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    if let Some(ser) = val.get("series").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(ser.len() * 2);
        for pt in ser {
            out.push(pt["hour"].as_f64().or_else(|| pt["myr"].as_f64()).unwrap_or(0.0) as f32);
            out.push(
                pt["tide_m"]
                    .as_f64()
                    .or_else(|| pt["displacement_km"].as_f64())
                    .unwrap_or(0.0) as f32,
            );
        }
        return out;
    }
    if let Some(ms) = val.get("months").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(ms.len() * 3);
        for m in ms {
            out.push(m["month"].as_f64().unwrap_or(0.0) as f32);
            out.push(m["temp_c"].as_f64().unwrap_or(0.0) as f32);
            out.push(m["precip_mm"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    Vec::new()
}

// ============================================================================
// Kernel 19: `lang_acoustic_ipa` (IPA Formants F1-F3 + 6 VN Tones + FFT Spectrum)
// ============================================================================

struct PhonemeAcoustic {
    ipa: &'static str,
    f1: f64,
    f2: f64,
    f3: f64,
    backness: &'static str,
    height: &'static str,
    rounded: bool,
    example_en: &'static str,
}

fn lookup_phoneme(sym: &str) -> PhonemeAcoustic {
    match sym {
        "i:" | "i" => PhonemeAcoustic {
            ipa: "iː", f1: 270.0, f2: 2290.0, f3: 3010.0,
            backness: "front", height: "close", rounded: false, example_en: "see /siː/",
        },
        "I" | "ɪ" => PhonemeAcoustic {
            ipa: "ɪ", f1: 390.0, f2: 1990.0, f3: 2550.0,
            backness: "near-front", height: "near-close", rounded: false, example_en: "sit /sɪt/",
        },
        "e" | "ɛ" => PhonemeAcoustic {
            ipa: "e", f1: 530.0, f2: 1840.0, f3: 2480.0,
            backness: "front", height: "mid", rounded: false, example_en: "bed /bed/",
        },
        "ae" | "æ" => PhonemeAcoustic {
            ipa: "æ", f1: 660.0, f2: 1720.0, f3: 2410.0,
            backness: "front", height: "near-open", rounded: false, example_en: "cat /kæt/",
        },
        "a:" | "ɑ:" | "a" => PhonemeAcoustic {
            ipa: "ɑː", f1: 730.0, f2: 1090.0, f3: 2440.0,
            backness: "back", height: "open", rounded: false, example_en: "father /ˈfɑːðə/",
        },
        "o:" | "ɔ:" | "o" => PhonemeAcoustic {
            ipa: "ɔː", f1: 570.0, f2: 840.0, f3: 2410.0,
            backness: "back", height: "open-mid", rounded: true, example_en: "law /lɔː/",
        },
        "u:" | "u" => PhonemeAcoustic {
            ipa: "uː", f1: 300.0, f2: 870.0, f3: 2240.0,
            backness: "back", height: "close", rounded: true, example_en: "blue /bluː/",
        },
        "schwa" | "ə" => PhonemeAcoustic {
            ipa: "ə", f1: 500.0, f2: 1500.0, f3: 2500.0,
            backness: "central", height: "mid", rounded: false, example_en: "about /əˈbaʊt/",
        },
        "ʌ" | "uh" => PhonemeAcoustic {
            ipa: "ʌ", f1: 640.0, f2: 1190.0, f3: 2390.0,
            backness: "central-back", height: "open-mid", rounded: false, example_en: "cup /kʌp/",
        },
        _ => PhonemeAcoustic {
            ipa: "ɑː", f1: 730.0, f2: 1090.0, f3: 2440.0,
            backness: "back", height: "open", rounded: false, example_en: "father /ˈfɑːðə/",
        },
    }
}

/// Returns fundamental frequency F0(u) in Hz for u in [0, 1] across the 6 Vietnamese lexical tones.
fn vn_tone_f0(tone: &str, base_f0: f64, u: f64) -> (f64, f64, &'static str) {
    match tone {
        "huyen" | "huyền" => (base_f0 * (0.95 - 0.25 * u), 1.0, "Thanh huyền (thấp, đi xuống đều)"),
        "sac" | "sắc" => (base_f0 * (0.98 + 0.45 * u * u), 1.0, "Thanh sắc (lên cao dứt khoát)"),
        "hoi" | "hỏi" => (
            base_f0 * (0.90 - 0.35 * (PI * u).sin() + 0.12 * u),
            0.95,
            "Thanh hỏi (hạ thấp rồi vồng nhẹ lên)",
        ),
        "nga" | "ngã" => {
            // Glottalized creaky dip near u = 0.45 then sharp rise
            let glottal = 1.0 - 0.65 * (-((u - 0.45) / 0.08).powi(2)).exp();
            let f0 = base_f0 * (0.95 - 0.18 * (1.0 - u) + 0.48 * u * u);
            (f0, glottal, "Thanh ngã (gãy thanh hầu giữa rồi lên cao)")
        }
        "nang" | "nặng" => {
            let amp = if u > 0.72 { 0.2 } else { 1.0 - 0.4 * u };
            (base_f0 * (0.88 - 0.36 * u), amp, "Thanh nặng (hạ thấp nhanh, tắc thanh hầu)")
        }
        _ => (base_f0 * (1.02 - 0.04 * u), 1.0, "Thanh ngang (cao trung bình, bằng phẳng)"),
    }
}

pub fn compute_acoustic_ipa(p: &Value) -> Result<Value, String> {
    let phoneme_key = get_str(p, "phoneme", "i:");
    let tone = get_str(p, "vn_tone", "ngang");
    let base_f0 = get_f64(p, "f0_hz", 140.0, 75.0, 350.0);
    let duration_ms = get_f64(p, "duration_ms", 260.0, 60.0, 1000.0);
    let sample_rate = 8000.0_f64;
    let n_samples = get_usize(p, "samples", 256, 64, 512);

    let ph = lookup_phoneme(phoneme_key);
    let f1 = get_f64(p, "f1_hz", ph.f1, 200.0, 1200.0);
    let f2 = get_f64(p, "f2_hz", ph.f2, 500.0, 3000.0);
    let f3 = get_f64(p, "f3_hz", ph.f3, 1500.0, 4200.0);

    let mut raw_wave = Vec::with_capacity(n_samples);
    let mut waveform = Vec::with_capacity(n_samples);
    let mut f0_contour = Vec::with_capacity(32);

    let mut phase = 0.0_f64;
    let dt = 1.0 / sample_rate;
    let mut tone_desc = "Thanh ngang";

    // Build formant-filtered harmonic glottal pulse wave
    for i in 0..n_samples {
        let u = i as f64 / (n_samples - 1) as f64;
        let (f0, tone_amp, desc) = vn_tone_f0(tone, base_f0, u);
        tone_desc = desc;
        phase += 2.0 * PI * f0 * dt;

        // Envelope (smooth attack & release)
        let env = (u * 10.0).min(1.0) * ((1.0 - u) * 10.0).min(1.0) * tone_amp;

        // Sum harmonics weighted by 3 Lorentzian vocal-tract formants F1, F2, F3
        let mut s = 0.0;
        let formants = [(f1, 70.0, 1.0), (f2, 110.0, 0.72), (f3, 150.0, 0.35)];
        for h in 1..=16usize {
            let fh = f0 * h as f64;
            if fh > sample_rate * 0.48 {
                break;
            }
            let mut gain = 0.0;
            for &(fc, bw, w) in &formants {
                let d = (fh - fc) / bw;
                gain += w / (1.0 + d * d);
            }
            s += (gain / (h as f64).powf(0.45)) * (phase * h as f64).sin();
        }
        let val = (s * env * 0.35).clamp(-1.0, 1.0);
        raw_wave.push(val);
        waveform.push(json!({ "t_ms": round4(u * duration_ms), "amp": round4(val) }));
    }

    for k in 0..32usize {
        let u = k as f64 / 31.0;
        let (f0, _, _) = vn_tone_f0(tone, base_f0, u);
        f0_contour.push(json!({ "t_ms": round4(u * duration_ms), "f0_hz": round4(f0) }));
    }

    let mags = fft_half_magnitude(&raw_wave);
    let bin_hz = sample_rate / (mags.len() * 2) as f64;
    let spectrum: Vec<Value> = mags
        .iter()
        .enumerate()
        .map(|(i, &m)| json!({ "freq_hz": round4(i as f64 * bin_hz), "mag": round4(m) }))
        .collect();

    Ok(json!({
        "ipa": ph.ipa,
        "backness": ph.backness,
        "height": ph.height,
        "rounded": ph.rounded,
        "example_en": ph.example_en,
        "vn_tone": tone,
        "vn_tone_description": tone_desc,
        "formants_hz": [round4(f1), round4(f2), round4(f3)],
        "f0_base_hz": round4(base_f0),
        "sample_rate_hz": sample_rate,
        "f0_contour": f0_contour,
        "waveform": waveform,
        "spectrum": spectrum
    }))
}

pub fn eval_f32_acoustic_ipa(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_acoustic_ipa(p) else {
        return Vec::new();
    };
    let Some(wf) = val.get("waveform").and_then(Value::as_array) else {
        return Vec::new();
    };
    wf.iter()
        .map(|x| x["amp"].as_f64().unwrap_or(0.0) as f32)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solar_equinox_has_12h_day_and_tides_spring_range() {
        let eq = compute_earth_models(&json!({
            "mode": "solar",
            "latitude_deg": 21.0,
            "day_of_year": 81.0
        }))
        .unwrap();
        assert!((eq["day_length_hours"].as_f64().unwrap() - 12.0).abs() < 0.05);

        let tide = compute_earth_models(&json!({
            "mode": "tides",
            "moon_phase_deg": 0.0
        }))
        .unwrap();
        assert!(tide["tidal_range_m"].as_f64().unwrap() > 3.0);
    }

    #[test]
    fn ipa_and_vn_tone_synthesis_produces_waveform_and_fft() {
        let res = compute_acoustic_ipa(&json!({
            "phoneme": "i:",
            "vn_tone": "sac",
            "f0_hz": 150.0,
            "samples": 256
        }))
        .unwrap();
        assert_eq!(res["ipa"], "iː");
        assert_eq!(res["waveform"].as_array().unwrap().len(), 256);
        assert_eq!(res["spectrum"].as_array().unwrap().len(), 128);
        // Sắc tone rises in F0 from start to end
        let contour = res["f0_contour"].as_array().unwrap();
        assert!(
            contour.last().unwrap()["f0_hz"].as_f64().unwrap()
                > contour.first().unwrap()["f0_hz"].as_f64().unwrap()
        );
    }
}
