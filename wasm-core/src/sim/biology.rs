use super::common::{get_f64, get_str, get_usize, round4, round6, Xorshift64};
use serde_json::{json, Value};
use std::collections::BTreeMap;

// ============================================================================
// Kernel 14: `bio_genetics` (Punnett Mono/Dihybrid/Sex-Linked + Hardy-Weinberg)
// ============================================================================

fn normalize_allele_pair(a: char, b: char) -> String {
    if a.is_uppercase() && b.is_lowercase() {
        format!("{}{}", a, b)
    } else if a.is_lowercase() && b.is_uppercase() {
        format!("{}{}", b, a)
    } else if a <= b {
        format!("{}{}", a, b)
    } else {
        format!("{}{}", b, a)
    }
}

fn gametes_for_genotype(geno: &str) -> Vec<String> {
    let chars: Vec<char> = geno.chars().filter(|c| c.is_ascii_alphabetic()).collect();
    if chars.len() == 2 {
        vec![chars[0].to_string(), chars[1].to_string()]
    } else if chars.len() == 4 {
        vec![
            format!("{}{}", chars[0], chars[2]),
            format!("{}{}", chars[0], chars[3]),
            format!("{}{}", chars[1], chars[2]),
            format!("{}{}", chars[1], chars[3]),
        ]
    } else {
        vec!["A".to_string(), "a".to_string()]
    }
}

fn combine_gametes(g1: &str, g2: &str) -> String {
    let c1: Vec<char> = g1.chars().collect();
    let c2: Vec<char> = g2.chars().collect();
    let loci = c1.len().min(c2.len());
    let mut out = String::with_capacity(loci * 2);
    for i in 0..loci {
        out.push_str(&normalize_allele_pair(c1[i], c2[i]));
    }
    out
}

fn phenotype_from_genotype(geno: &str) -> String {
    let chars: Vec<char> = geno.chars().collect();
    if chars.len() == 2 {
        if chars[0].is_uppercase() || chars[1].is_uppercase() {
            format!("Trội ({}-)", chars[0].to_ascii_uppercase())
        } else {
            format!("Lặn ({}{})", chars[0], chars[1])
        }
    } else if chars.len() == 4 {
        let t1 = if chars[0].is_uppercase() || chars[1].is_uppercase() {
            format!("{}-", chars[0].to_ascii_uppercase())
        } else {
            format!("{}{}", chars[0], chars[1])
        };
        let t2 = if chars[2].is_uppercase() || chars[3].is_uppercase() {
            format!("{}-", chars[2].to_ascii_uppercase())
        } else {
            format!("{}{}", chars[2], chars[3])
        };
        format!("{}{}", t1, t2)
    } else {
        geno.to_string()
    }
}

pub fn compute_genetics(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "punnett");
    match mode {
        "hardy_weinberg" => {
            let p0 = get_f64(p, "p_freq", 0.6, 0.01, 0.99);
            let pop_size = get_usize(p, "pop_size", 200, 10, 50_000);
            let generations = get_usize(p, "generations", 40, 1, 200);
            let w_aa_dom = get_f64(p, "w_AA", 1.0, 0.0, 2.0);
            let w_het = get_f64(p, "w_Aa", 1.0, 0.0, 2.0);
            let w_rec = get_f64(p, "w_aa", 0.85, 0.0, 2.0);
            let drift = p.get("genetic_drift").and_then(Value::as_bool).unwrap_or(false);
            let seed = get_usize(p, "seed", 101, 1, 10_000_000) as u64;
            let mut rng = Xorshift64::new(seed);

            let mut cur_p = p0;
            let mut history = Vec::with_capacity(generations + 1);
            for gen in 0..=generations {
                let q = 1.0 - cur_p;
                let f_aa = cur_p * cur_p;
                let f_het = 2.0 * cur_p * q;
                let f_rec = q * q;
                let w_bar = (f_aa * w_aa_dom + f_het * w_het + f_rec * w_rec).max(1e-9);
                history.push(json!({
                    "generation": gen,
                    "p": round4(cur_p),
                    "q": round4(q),
                    "freq_AA": round4(f_aa),
                    "freq_Aa": round4(f_het),
                    "freq_aa": round4(f_rec),
                    "mean_fitness": round4(w_bar)
                }));
                let next_p_det = ((f_aa * w_aa_dom + 0.5 * f_het * w_het) / w_bar).clamp(0.0, 1.0);
                cur_p = if drift {
                    // Wright-Fisher binomial sampling of 2N alleles
                    let two_n = pop_size * 2;
                    let mut count_a = 0usize;
                    for _ in 0..two_n {
                        if rng.next_f64() < next_p_det {
                            count_a += 1;
                        }
                    }
                    count_a as f64 / two_n as f64
                } else {
                    next_p_det
                };
            }

            Ok(json!({
                "mode": "hardy_weinberg",
                "initial_p": round4(p0),
                "final_p": round4(cur_p),
                "pop_size": pop_size,
                "genetic_drift": drift,
                "history": history
            }))
        }
        "sex_linked" => {
            // X-linked trait cross (e.g. mother: "XAXa", father: "XAY")
            let mother = get_str(p, "mother", "XAXa");
            let father = get_str(p, "father", "XAY");
            let m_gametes = match mother {
                "XAXA" => vec!["XA", "XA"],
                "XaXa" => vec!["Xa", "Xa"],
                _ => vec!["XA", "Xa"],
            };
            let f_gametes = match father {
                "XaY" => vec!["Xa", "Y"],
                _ => vec!["XA", "Y"],
            };

            let mut grid = Vec::new();
            let mut geno_counts: BTreeMap<String, usize> = BTreeMap::new();
            let mut pheno_counts: BTreeMap<String, usize> = BTreeMap::new();
            for mg in &m_gametes {
                let mut row = Vec::new();
                for fg in &f_gametes {
                    let g = if *fg == "Y" {
                        format!("{}Y", mg)
                    } else if *mg == "Xa" && *fg == "XA" {
                        "XAXa".to_string()
                    } else {
                        format!("{}{}", mg, fg)
                    };
                    let pheno = match g.as_str() {
                        "XAXA" => "Nữ bình thường",
                        "XAXa" => "Nữ mang gen (bình thường)",
                        "XaXa" => "Nữ biểu hiện tính trạng lặn",
                        "XAY" => "Nam bình thường",
                        _ => "Nam biểu hiện tính trạng lặn",
                    };
                    *geno_counts.entry(g.clone()).or_insert(0) += 1;
                    *pheno_counts.entry(pheno.to_string()).or_insert(0) += 1;
                    row.push(json!({ "genotype": g, "phenotype": pheno }));
                }
                grid.push(row);
            }
            Ok(json!({
                "mode": "sex_linked",
                "mother": mother,
                "father": father,
                "row_gametes": m_gametes,
                "col_gametes": f_gametes,
                "grid": grid,
                "genotype_counts": geno_counts,
                "phenotype_counts": pheno_counts
            }))
        }
        _ => {
            // Mono- or Dihybrid Punnett square
            let parent1 = get_str(p, "parent1", "AaBb");
            let parent2 = get_str(p, "parent2", "AaBb");
            let g1 = gametes_for_genotype(parent1);
            let g2 = gametes_for_genotype(parent2);
            let mut grid = Vec::with_capacity(g1.len());
            let mut geno_counts: BTreeMap<String, usize> = BTreeMap::new();
            let mut pheno_counts: BTreeMap<String, usize> = BTreeMap::new();
            let total = (g1.len() * g2.len()).max(1);

            for a in &g1 {
                let mut row = Vec::with_capacity(g2.len());
                for b in &g2 {
                    let geno = combine_gametes(a, b);
                    let pheno = phenotype_from_genotype(&geno);
                    *geno_counts.entry(geno.clone()).or_insert(0) += 1;
                    *pheno_counts.entry(pheno.clone()).or_insert(0) += 1;
                    row.push(json!({ "genotype": geno, "phenotype": pheno }));
                }
                grid.push(row);
            }

            let genotype_ratios: Vec<Value> = geno_counts
                .iter()
                .map(|(k, &v)| json!({ "genotype": k, "count": v, "percent": round4(v as f64 * 100.0 / total as f64) }))
                .collect();
            let phenotype_ratios: Vec<Value> = pheno_counts
                .iter()
                .map(|(k, &v)| json!({ "phenotype": k, "count": v, "percent": round4(v as f64 * 100.0 / total as f64) }))
                .collect();

            Ok(json!({
                "mode": "punnett",
                "parent1": parent1,
                "parent2": parent2,
                "row_gametes": g1,
                "col_gametes": g2,
                "total_cells": total,
                "grid": grid,
                "genotype_ratios": genotype_ratios,
                "phenotype_ratios": phenotype_ratios
            }))
        }
    }
}

pub fn eval_f32_genetics(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_genetics(p) else {
        return Vec::new();
    };
    if let Some(hist) = val.get("history").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(hist.len() * 4);
        for h in hist {
            out.push(h["generation"].as_f64().unwrap_or(0.0) as f32);
            out.push(h["freq_AA"].as_f64().unwrap_or(0.0) as f32);
            out.push(h["freq_Aa"].as_f64().unwrap_or(0.0) as f32);
            out.push(h["freq_aa"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    Vec::new()
}

// ============================================================================
// Kernel 15: `bio_dynamics` (Michaelis-Menten + Lotka-Volterra/Logistic + Codon)
// ============================================================================

fn translate_codon(codon: &str) -> &'static str {
    match codon {
        "AUG" => "Met (Start)",
        "UUU" | "UUC" => "Phe",
        "UUA" | "UUG" | "CUU" | "CUC" | "CUA" | "CUG" => "Leu",
        "AUU" | "AUC" | "AUA" => "Ile",
        "GUU" | "GUC" | "GUA" | "GUG" => "Val",
        "UCU" | "UCC" | "UCA" | "UCG" | "AGU" | "AGC" => "Ser",
        "CCU" | "CCC" | "CCA" | "CCG" => "Pro",
        "ACU" | "ACC" | "ACA" | "ACG" => "Thr",
        "GCU" | "GCC" | "GCA" | "GCG" => "Ala",
        "UAU" | "UAC" => "Tyr",
        "UAA" | "UAG" | "UGA" => "STOP",
        "CAU" | "CAC" => "His",
        "CAA" | "CAG" => "Gln",
        "AAU" | "AAC" => "Asn",
        "AAA" | "AAG" => "Lys",
        "GAU" | "GAC" => "Asp",
        "GAA" | "GAG" => "Glu",
        "UGU" | "UGC" => "Cys",
        "UGG" => "Trp",
        "CGU" | "CGC" | "CGA" | "CGG" | "AGA" | "AGG" => "Arg",
        "GGU" | "GGC" | "GGA" | "GGG" => "Gly",
        _ => "?",
    }
}

pub fn compute_bio_dynamics(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "lotka_volterra");
    match mode {
        "enzyme" => {
            // Michaelis-Menten with optional competitive/noncompetitive inhibitor
            let vmax = get_f64(p, "vmax", 100.0, 1.0, 10_000.0);
            let km = get_f64(p, "km", 10.0, 0.05, 1000.0);
            let inh_conc = get_f64(p, "inhibitor_conc", 0.0, 0.0, 1000.0);
            let ki = get_f64(p, "ki", 10.0, 0.1, 1000.0);
            let inh_type = get_str(p, "inhibitor_type", "none");
            let s_max = get_f64(p, "s_max", km * 8.0, 1.0, 5000.0);
            let samples = get_usize(p, "samples", 80, 10, 300);

            let alpha = 1.0 + inh_conc / ki;
            let (vmax_app, km_app) = match inh_type {
                "competitive" => (vmax, km * alpha),
                "noncompetitive" => (vmax / alpha, km),
                "uncompetitive" => (vmax / alpha, km / alpha),
                _ => (vmax, km),
            };

            let mut curve = Vec::with_capacity(samples);
            for i in 0..samples {
                let s = s_max * (i as f64 / (samples - 1) as f64);
                let v_base = vmax * s / (km + s);
                let v_inh = vmax_app * s / (km_app + s);
                curve.push(json!({
                    "substrate": round4(s),
                    "velocity": round4(v_base),
                    "velocity_inhibited": round4(v_inh)
                }));
            }
            Ok(json!({
                "mode": "enzyme",
                "vmax": round4(vmax),
                "km": round4(km),
                "vmax_apparent": round4(vmax_app),
                "km_apparent": round4(km_app),
                "inhibitor_type": inh_type,
                "curve": curve
            }))
        }
        "logistic" => {
            let n0 = get_f64(p, "n0", 20.0, 1.0, 10_000.0);
            let r = get_f64(p, "r", 0.35, 0.01, 5.0);
            let k = get_f64(p, "carrying_capacity", 500.0, 10.0, 100_000.0);
            let t_max = get_f64(p, "t_max", 30.0, 1.0, 200.0);
            let steps = get_usize(p, "steps", 120, 10, 400);
            let mut series = Vec::with_capacity(steps);
            for i in 0..steps {
                let t = t_max * (i as f64 / (steps - 1) as f64);
                let denom = (1.0 + ((k - n0) / n0) * (-r * t).exp()).max(1e-12);
                let n = k / denom;
                let growth_rate = r * n * (1.0 - n / k);
                series.push(json!({ "t": round4(t), "n": round4(n), "dn_dt": round4(growth_rate) }));
            }
            let inflection_t = (((k - n0) / n0).max(1e-9)).ln() / r;
            Ok(json!({
                "mode": "logistic",
                "carrying_capacity": k,
                "max_growth_rate": round4(r * k * 0.25),
                "inflection_time": round4(inflection_t.max(0.0)),
                "series": series
            }))
        }
        "codon" => {
            // DNA 3'->5' template strand -> mRNA 5'->3' -> polypeptide chain
            let dna_raw = get_str(p, "dna_template", "TACGGAACTTCGATC");
            let dna: String = dna_raw
                .chars()
                .map(|c| c.to_ascii_uppercase())
                .filter(|c| matches!(c, 'A' | 'T' | 'G' | 'C'))
                .collect();
            let mrna: String = dna
                .chars()
                .map(|c| match c {
                    'A' => 'U',
                    'T' => 'A',
                    'G' => 'C',
                    'C' => 'G',
                    _ => 'N',
                })
                .collect();
            let complementary_dna: String = dna
                .chars()
                .map(|c| match c {
                    'A' => 'T',
                    'T' => 'A',
                    'G' => 'C',
                    'C' => 'G',
                    _ => 'N',
                })
                .collect();

            let mut codons = Vec::new();
            let mut amino_acids = Vec::new();
            let mut started = false;
            let bytes = mrna.as_bytes();
            let mut i = 0;
            while i + 3 <= bytes.len() {
                let c = &mrna[i..i + 3];
                let aa = translate_codon(c);
                if c == "AUG" {
                    started = true;
                }
                codons.push(json!({ "index": i / 3, "codon": c, "amino_acid": aa }));
                if started {
                    if aa == "STOP" {
                        break;
                    }
                    amino_acids.push(aa);
                }
                i += 3;
            }
            let gc_count = dna.chars().filter(|&c| c == 'G' || c == 'C').count();
            let gc_pct = if dna.is_empty() {
                0.0
            } else {
                gc_count as f64 * 100.0 / dna.len() as f64
            };
            let h_bonds = dna
                .chars()
                .map(|c| if c == 'G' || c == 'C' { 3 } else { 2 })
                .sum::<usize>();

            Ok(json!({
                "mode": "codon",
                "dna_template_3_5": dna,
                "dna_coding_5_3": complementary_dna,
                "mrna_5_3": mrna,
                "codons": codons,
                "polypeptide": amino_acids,
                "gc_percent": round4(gc_pct),
                "hydrogen_bonds": h_bonds
            }))
        }
        _ => {
            // Lotka-Volterra Predator-Prey RK4
            let alpha = get_f64(p, "alpha", 1.1, 0.05, 10.0);
            let beta = get_f64(p, "beta", 0.4, 0.01, 10.0);
            let delta = get_f64(p, "delta", 0.1, 0.01, 10.0);
            let gamma = get_f64(p, "gamma", 0.4, 0.05, 10.0);
            let mut x = get_f64(p, "prey0", 10.0, 0.1, 1000.0);
            let mut y = get_f64(p, "pred0", 5.0, 0.1, 1000.0);
            let dt = get_f64(p, "dt", 0.05, 0.005, 0.2);
            let steps = get_usize(p, "steps", 240, 20, 800);

            let deriv = |px: f64, py: f64| -> (f64, f64) {
                let dx = alpha * px - beta * px * py;
                let dy = delta * px * py - gamma * py;
                (
                    if dx.is_finite() { dx.clamp(-1e7, 1e7) } else { 0.0 },
                    if dy.is_finite() { dy.clamp(-1e7, 1e7) } else { 0.0 },
                )
            };

            let mut series = Vec::with_capacity(steps);
            for i in 0..steps {
                let t = i as f64 * dt;
                series.push(json!({ "t": round4(t), "prey": round4(x), "predator": round4(y) }));
                let (k1x, k1y) = deriv(x, y);
                let (k2x, k2y) = deriv(
                    (x + 0.5 * dt * k1x).clamp(0.0, 1e5),
                    (y + 0.5 * dt * k1y).clamp(0.0, 1e5),
                );
                let (k3x, k3y) = deriv(
                    (x + 0.5 * dt * k2x).clamp(0.0, 1e5),
                    (y + 0.5 * dt * k2y).clamp(0.0, 1e5),
                );
                let (k4x, k4y) = deriv(
                    (x + dt * k3x).clamp(0.0, 1e5),
                    (y + dt * k3y).clamp(0.0, 1e5),
                );
                let nx = x + (dt / 6.0) * (k1x + 2.0 * k2x + 2.0 * k3x + k4x);
                let ny = y + (dt / 6.0) * (k1y + 2.0 * k2y + 2.0 * k3y + k4y);
                x = if nx.is_finite() { nx.clamp(0.0, 1e5) } else { x };
                y = if ny.is_finite() { ny.clamp(0.0, 1e5) } else { y };
            }

            Ok(json!({
                "mode": "lotka_volterra",
                "equilibrium_prey": round6(gamma / delta),
                "equilibrium_predator": round6(alpha / beta),
                "series": series
            }))
        }
    }
}

pub fn eval_f32_bio_dynamics(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_bio_dynamics(p) else {
        return Vec::new();
    };
    if let Some(ser) = val.get("series").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(ser.len() * 3);
        for pt in ser {
            out.push(pt["t"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["prey"].as_f64().or_else(|| pt["n"].as_f64()).unwrap_or(0.0) as f32);
            out.push(pt["predator"].as_f64().or_else(|| pt["dn_dt"].as_f64()).unwrap_or(0.0) as f32);
        }
        return out;
    }
    if let Some(curve) = val.get("curve").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(curve.len() * 3);
        for pt in curve {
            out.push(pt["substrate"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["velocity"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["velocity_inhibited"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dihybrid_punnett_produces_9_3_3_1() {
        let res = compute_genetics(&json!({
            "mode": "punnett",
            "parent1": "AaBb",
            "parent2": "AaBb"
        }))
        .unwrap();
        assert_eq!(res["total_cells"], 16);
        let mut counts: Vec<u64> = res["phenotype_ratios"]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x["count"].as_u64().unwrap())
            .collect();
        counts.sort();
        assert_eq!(counts, vec![1, 3, 3, 9]);
    }

    #[test]
    fn codon_and_enzyme_kinetics_work() {
        let cod = compute_bio_dynamics(&json!({
            "mode": "codon",
            "dna_template": "TACGGATTTATC"
        }))
        .unwrap();
        // mRNA = AUG CCU AAA UAG -> Met, Pro, Lys, STOP
        assert_eq!(cod["mrna_5_3"], "AUGCCUAAAUAG");
        assert_eq!(cod["polypeptide"], json!(["Met (Start)", "Pro", "Lys"]));

        let enz = compute_bio_dynamics(&json!({
            "mode": "enzyme",
            "vmax": 100.0,
            "km": 10.0,
            "inhibitor_type": "competitive",
            "inhibitor_conc": 10.0,
            "ki": 10.0
        }))
        .unwrap();
        assert!((enz["km_apparent"].as_f64().unwrap() - 20.0).abs() < 1e-4);
        assert!((enz["vmax_apparent"].as_f64().unwrap() - 100.0).abs() < 1e-4);
    }
}
