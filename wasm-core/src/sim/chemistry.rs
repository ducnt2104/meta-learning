use super::common::{get_f64, get_str, get_usize, round4, round6};
use serde_json::{json, Value};
use std::f64::consts::PI;

// ============================================================================
// Kernel 11: `chem_vsepr_3d` (3D Molecular Coords, Bond Angles, Dipole, Hybridization)
// ============================================================================

struct VseprPreset {
    geometry: &'static str,
    hybridization: &'static str,
    ideal_angle_deg: f64,
    actual_angle_deg: f64,
    polar_if_symmetric: bool,
    ligands: &'static [[f64; 3]],
    lone_dirs: &'static [[f64; 3]],
}

fn vsepr_geometry(bp: usize, lp: usize) -> VseprPreset {
    match (bp, lp) {
        (2, 0) => VseprPreset {
            geometry: "linear",
            hybridization: "sp",
            ideal_angle_deg: 180.0,
            actual_angle_deg: 180.0,
            polar_if_symmetric: false,
            ligands: &[[-1.0, 0.0, 0.0], [1.0, 0.0, 0.0]],
            lone_dirs: &[],
        },
        (3, 0) => VseprPreset {
            geometry: "trigonal_planar",
            hybridization: "sp2",
            ideal_angle_deg: 120.0,
            actual_angle_deg: 120.0,
            polar_if_symmetric: false,
            ligands: &[[1.0, 0.0, 0.0], [-0.5, 0.866025, 0.0], [-0.5, -0.866025, 0.0]],
            lone_dirs: &[],
        },
        (2, 1) => VseprPreset {
            geometry: "bent_sp2",
            hybridization: "sp2",
            ideal_angle_deg: 120.0,
            actual_angle_deg: 117.0,
            polar_if_symmetric: true,
            ligands: &[[0.8526, -0.5225, 0.0], [-0.8526, -0.5225, 0.0]],
            lone_dirs: &[[0.0, 1.0, 0.0]],
        },
        (4, 0) => VseprPreset {
            geometry: "tetrahedral",
            hybridization: "sp3",
            ideal_angle_deg: 109.5,
            actual_angle_deg: 109.5,
            polar_if_symmetric: false,
            ligands: &[
                [0.57735, 0.57735, 0.57735],
                [0.57735, -0.57735, -0.57735],
                [-0.57735, 0.57735, -0.57735],
                [-0.57735, -0.57735, 0.57735],
            ],
            lone_dirs: &[],
        },
        (3, 1) => VseprPreset {
            geometry: "trigonal_pyramidal",
            hybridization: "sp3",
            ideal_angle_deg: 109.5,
            actual_angle_deg: 107.0,
            polar_if_symmetric: true,
            ligands: &[
                [0.933, -0.36, 0.0],
                [-0.4665, -0.36, 0.808],
                [-0.4665, -0.36, -0.808],
            ],
            lone_dirs: &[[0.0, 1.0, 0.0]],
        },
        (2, 2) => VseprPreset {
            geometry: "bent_sp3",
            hybridization: "sp3",
            ideal_angle_deg: 109.5,
            actual_angle_deg: 104.5,
            polar_if_symmetric: true,
            ligands: &[[0.7907, -0.6122, 0.0], [-0.7907, -0.6122, 0.0]],
            lone_dirs: &[[0.0, 0.57735, 0.8165], [0.0, 0.57735, -0.8165]],
        },
        (5, 0) => VseprPreset {
            geometry: "trigonal_bipyramidal",
            hybridization: "sp3d",
            ideal_angle_deg: 90.0,
            actual_angle_deg: 90.0,
            polar_if_symmetric: false,
            ligands: &[
                [0.0, 1.0, 0.0],
                [0.0, -1.0, 0.0],
                [1.0, 0.0, 0.0],
                [-0.5, 0.0, 0.866025],
                [-0.5, 0.0, -0.866025],
            ],
            lone_dirs: &[],
        },
        (4, 1) => VseprPreset {
            geometry: "seesaw",
            hybridization: "sp3d",
            ideal_angle_deg: 90.0,
            actual_angle_deg: 87.0,
            polar_if_symmetric: true,
            ligands: &[
                [0.0, 0.996, -0.087],
                [0.0, -0.996, -0.087],
                [0.838, 0.0, -0.545],
                [-0.838, 0.0, -0.545],
            ],
            lone_dirs: &[[0.0, 0.0, 1.0]],
        },
        (3, 2) => VseprPreset {
            geometry: "t_shaped",
            hybridization: "sp3d",
            ideal_angle_deg: 90.0,
            actual_angle_deg: 86.2,
            polar_if_symmetric: true,
            ligands: &[[0.0, 1.0, 0.0], [0.0, -1.0, 0.0], [1.0, 0.0, 0.0]],
            lone_dirs: &[[-0.5, 0.0, 0.866], [-0.5, 0.0, -0.866]],
        },
        (2, 3) => VseprPreset {
            geometry: "linear_sp3d",
            hybridization: "sp3d",
            ideal_angle_deg: 180.0,
            actual_angle_deg: 180.0,
            polar_if_symmetric: false,
            ligands: &[[0.0, 1.0, 0.0], [0.0, -1.0, 0.0]],
            lone_dirs: &[[1.0, 0.0, 0.0], [-0.5, 0.0, 0.866], [-0.5, 0.0, -0.866]],
        },
        (6, 0) => VseprPreset {
            geometry: "octahedral",
            hybridization: "sp3d2",
            ideal_angle_deg: 90.0,
            actual_angle_deg: 90.0,
            polar_if_symmetric: false,
            ligands: &[
                [1.0, 0.0, 0.0],
                [-1.0, 0.0, 0.0],
                [0.0, 1.0, 0.0],
                [0.0, -1.0, 0.0],
                [0.0, 0.0, 1.0],
                [0.0, 0.0, -1.0],
            ],
            lone_dirs: &[],
        },
        (5, 1) => VseprPreset {
            geometry: "square_pyramidal",
            hybridization: "sp3d2",
            ideal_angle_deg: 90.0,
            actual_angle_deg: 84.8,
            polar_if_symmetric: true,
            ligands: &[
                [0.0, 1.0, 0.0],
                [0.996, 0.087, 0.0],
                [-0.996, 0.087, 0.0],
                [0.0, 0.087, 0.996],
                [0.0, 0.087, -0.996],
            ],
            lone_dirs: &[[0.0, -1.0, 0.0]],
        },
        (4, 2) => VseprPreset {
            geometry: "square_planar",
            hybridization: "sp3d2",
            ideal_angle_deg: 90.0,
            actual_angle_deg: 90.0,
            polar_if_symmetric: false,
            ligands: &[
                [1.0, 0.0, 0.0],
                [-1.0, 0.0, 0.0],
                [0.0, 0.0, 1.0],
                [0.0, 0.0, -1.0],
            ],
            lone_dirs: &[[0.0, 1.0, 0.0], [0.0, -1.0, 0.0]],
        },
        _ => VseprPreset {
            geometry: "tetrahedral",
            hybridization: "sp3",
            ideal_angle_deg: 109.5,
            actual_angle_deg: 109.5,
            polar_if_symmetric: false,
            ligands: &[
                [0.57735, 0.57735, 0.57735],
                [0.57735, -0.57735, -0.57735],
                [-0.57735, 0.57735, -0.57735],
                [-0.57735, -0.57735, 0.57735],
            ],
            lone_dirs: &[],
        },
    }
}

fn pauling_en(sym: &str) -> f64 {
    match sym {
        "H" => 2.20,
        "B" => 2.04,
        "C" => 2.55,
        "N" => 3.04,
        "O" => 3.44,
        "F" => 3.98,
        "P" => 2.19,
        "S" => 2.58,
        "Cl" => 3.16,
        "Br" => 2.96,
        "I" => 2.66,
        "Xe" => 2.60,
        "Be" => 1.57,
        _ => 2.50,
    }
}

pub fn compute_vsepr_3d(p: &Value) -> Result<Value, String> {
    let formula = get_str(p, "formula", "");
    let (central, ligand, bp, lp, bond_len) = match formula {
        "H2O" => ("O", "H", 2, 2, 0.96),
        "NH3" => ("N", "H", 3, 1, 1.01),
        "CH4" => ("C", "H", 4, 0, 1.09),
        "CO2" => ("C", "O", 2, 0, 1.16),
        "BF3" => ("B", "F", 3, 0, 1.31),
        "SO2" => ("S", "O", 2, 1, 1.43),
        "SF6" => ("S", "F", 6, 0, 1.56),
        "PCl5" => ("P", "Cl", 5, 0, 2.04),
        "XeF4" => ("Xe", "F", 4, 2, 1.95),
        "SF4" => ("S", "F", 4, 1, 1.59),
        "ClF3" => ("Cl", "F", 3, 2, 1.65),
        _ => (
            get_str(p, "central", "C"),
            get_str(p, "ligand", "H"),
            get_usize(p, "bonding_pairs", 4, 2, 6),
            get_usize(p, "lone_pairs", 0, 0, 3),
            get_f64(p, "bond_length_a", 1.1, 0.7, 3.0),
        ),
    };

    let preset = vsepr_geometry(bp, lp);
    let delta_en = pauling_en(ligand) - pauling_en(central);

    let mut atoms = Vec::with_capacity(1 + preset.ligands.len());
    atoms.push(json!({ "id": 0, "element": central, "role": "central", "x": 0.0, "y": 0.0, "z": 0.0 }));

    let mut bonds = Vec::with_capacity(preset.ligands.len());
    let mut dipole = [0.0f64; 3];

    for (i, dir) in preset.ligands.iter().enumerate() {
        let len = (dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]).sqrt().max(1e-9);
        let ux = dir[0] / len;
        let uy = dir[1] / len;
        let uz = dir[2] / len;
        atoms.push(json!({
            "id": i + 1,
            "element": ligand,
            "role": "ligand",
            "x": round4(ux * bond_len),
            "y": round4(uy * bond_len),
            "z": round4(uz * bond_len)
        }));
        bonds.push(json!({ "from": 0, "to": i + 1, "order": 1, "length_a": round4(bond_len) }));
        dipole[0] += delta_en * ux * bond_len;
        dipole[1] += delta_en * uy * bond_len;
        dipole[2] += delta_en * uz * bond_len;
    }

    let lone_pairs_coords: Vec<Value> = preset
        .lone_dirs
        .iter()
        .map(|d| json!([round4(d[0] * 0.85), round4(d[1] * 0.85), round4(d[2] * 0.85)]))
        .collect();

    let dipole_debye = (dipole[0].powi(2) + dipole[1].powi(2) + dipole[2].powi(2)).sqrt() * 1.6;
    let is_polar = preset.polar_if_symmetric && dipole_debye > 0.08;

    Ok(json!({
        "formula": if formula.is_empty() { format!("{}{}{}", central, ligand, bp) } else { formula.to_string() },
        "steric_number": bp + lp,
        "bonding_pairs": bp,
        "lone_pairs": lp,
        "geometry": preset.geometry,
        "hybridization": preset.hybridization,
        "ideal_angle_deg": preset.ideal_angle_deg,
        "actual_angle_deg": preset.actual_angle_deg,
        "is_polar": is_polar,
        "dipole_debye": round4(dipole_debye),
        "dipole_vector": [round4(dipole[0]), round4(dipole[1]), round4(dipole[2])],
        "atoms": atoms,
        "bonds": bonds,
        "lone_pair_positions": lone_pairs_coords
    }))
}

pub fn eval_f32_vsepr_3d(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_vsepr_3d(p) else {
        return Vec::new();
    };
    let Some(atoms) = val.get("atoms").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut out = Vec::with_capacity(atoms.len() * 3);
    for a in atoms {
        out.push(a["x"].as_f64().unwrap_or(0.0) as f32);
        out.push(a["y"].as_f64().unwrap_or(0.0) as f32);
        out.push(a["z"].as_f64().unwrap_or(0.0) as f32);
    }
    out
}

// ============================================================================
// Kernel 12: `chem_kinetics_ph` (Acid-Base Titration pH + Kinetics/Equilibrium ODE)
// ============================================================================

fn solve_weak_acid_titration_ph(ca: f64, va: f64, cb: f64, vb: f64, ka: f64) -> f64 {
    let kw = 1e-14_f64;
    let v_tot = (va + vb).max(1e-9);
    let c_acid = (ca * va) / v_tot;
    let c_base = (cb * vb) / v_tot;

    // Exact charge balance: [H+] + c_base = Kw/[H+] + c_acid * Ka / ([H+] + Ka)
    // Solve monotonically for x = pH in [0, 14] via bisection (50 iterations -> 1e-14 accuracy!)
    let mut lo = 0.0_f64;
    let mut hi = 14.0_f64;
    for _ in 0..52 {
        let mid = 0.5 * (lo + hi);
        let h = 10.0_f64.powf(-mid);
        let lhs = h + c_base;
        let rhs = kw / h + c_acid * ka / (h + ka);
        if lhs > rhs {
            // [H+] is too large -> increase pH
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}

pub fn compute_kinetics_ph(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "titration");
    match mode {
        "kinetics" => {
            // Reversible reaction A <-> B with Arrhenius k_f(T), k_r(T) and 2nd-order option
            let order = get_usize(p, "order", 1, 0, 2);
            let a0 = get_f64(p, "a0_m", 1.0, 0.01, 20.0);
            let b0 = get_f64(p, "b0_m", 0.0, 0.0, 20.0);
            let kf_base = get_f64(p, "kf", 0.25, 0.001, 50.0);
            let kr_base = get_f64(p, "kr", 0.05, 0.0, 50.0);
            let ea_kj = get_f64(p, "ea_kj", 45.0, 5.0, 200.0);
            let temp_k = get_f64(p, "temp_k", 298.15, 200.0, 1200.0);
            let t_max = get_f64(p, "t_max", 20.0, 0.5, 500.0);
            let steps = get_usize(p, "steps", 120, 10, 500);

            // Arrhenius scaling relative to 298.15 K
            let r_kj = 0.008314462618;
            let arrh = ((ea_kj / r_kj) * (1.0 / 298.15 - 1.0 / temp_k)).clamp(-12.0, 12.0).exp();
            let kf = kf_base * arrh;
            let kr = kr_base * arrh;

            let dt = t_max / (steps - 1) as f64;
            let mut a = a0;
            let mut b = b0;
            let mut series = Vec::with_capacity(steps);

            let rate_fn = |ca: f64, cb: f64| -> f64 {
                let fwd = match order {
                    0 => if ca > 1e-6 { kf } else { 0.0 },
                    2 => kf * ca * ca,
                    _ => kf * ca,
                };
                fwd - kr * cb
            };

            for i in 0..steps {
                let t = i as f64 * dt;
                let rate = rate_fn(a, b);
                series.push(json!({
                    "t": round4(t),
                    "conc_a": round6(a),
                    "conc_b": round6(b),
                    "net_rate": round6(rate)
                }));
                // RK4 integration with mass-conserving intermediate bounds
                let total_m = a0 + b0;
                let k1 = rate_fn(a, b);
                let a2 = (a - 0.5 * dt * k1).clamp(0.0, total_m);
                let b2 = (total_m - a2).max(0.0);
                let k2 = rate_fn(a2, b2);
                let a3 = (a - 0.5 * dt * k2).clamp(0.0, total_m);
                let b3 = (total_m - a3).max(0.0);
                let k3 = rate_fn(a3, b3);
                let a4 = (a - dt * k3).clamp(0.0, total_m);
                let b4 = (total_m - a4).max(0.0);
                let k4 = rate_fn(a4, b4);
                let da = (dt / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
                if da.is_finite() {
                    a = (a - da).clamp(0.0, total_m);
                    b = (total_m - a).max(0.0);
                }
            }

            let k_eq = if kr > 1e-12 { Some(round4(kf / kr)) } else { None };
            let half_life = match order {
                0 => Some(round4(a0 / (2.0 * kf.max(1e-9)))),
                1 => Some(round4(2.0f64.ln() / kf.max(1e-9))),
                2 => Some(round4(1.0 / (kf.max(1e-9) * a0))),
                _ => None,
            };

            Ok(json!({
                "mode": "kinetics",
                "order": order,
                "kf_eff": round6(kf),
                "kr_eff": round6(kr),
                "k_eq": k_eq,
                "half_life": half_life,
                "final_a": round6(a),
                "final_b": round6(b),
                "series": series
            }))
        }
        _ => {
            // Acid-base titration curve (strong or weak monoprotic acid + strong base)
            let ca = get_f64(p, "acid_m", 0.1, 0.001, 5.0);
            let va = get_f64(p, "acid_vol_ml", 25.0, 1.0, 200.0);
            let cb = get_f64(p, "base_m", 0.1, 0.001, 5.0);
            let pka = get_f64(p, "pka", 4.76, -6.0, 12.0);
            let is_strong = get_str(p, "acid_kind", "weak") == "strong";
            let ka = if is_strong { 1e6 } else { 10.0_f64.powf(-pka) };
            let v_eq = (ca * va) / cb;
            let v_max = get_f64(p, "v_max_ml", (v_eq * 2.0).max(50.0), 5.0, 300.0);
            let samples = get_usize(p, "samples", 120, 20, 400);

            let mut curve = Vec::with_capacity(samples);
            for i in 0..samples {
                let vb = v_max * (i as f64 / (samples - 1) as f64);
                let ph = solve_weak_acid_titration_ph(ca, va, cb, vb, ka);
                curve.push(json!({ "v_base_ml": round4(vb), "ph": round4(ph) }));
            }

            let ph_init = solve_weak_acid_titration_ph(ca, va, cb, 0.0, ka);
            let ph_half = solve_weak_acid_titration_ph(ca, va, cb, v_eq * 0.5, ka);
            let ph_eq = solve_weak_acid_titration_ph(ca, va, cb, v_eq, ka);

            let indicator = if ph_eq < 6.0 {
                "Methyl Red (pH 4.4–6.2)"
            } else if ph_eq <= 8.0 {
                "Bromothymol Blue (pH 6.0–7.6)"
            } else {
                "Phenolphthalein (pH 8.2–10.0)"
            };

            Ok(json!({
                "mode": "titration",
                "acid_kind": if is_strong { "strong" } else { "weak" },
                "pka": round4(pka),
                "equivalence_vol_ml": round4(v_eq),
                "ph_initial": round4(ph_init),
                "ph_half_equivalence": round4(ph_half),
                "ph_equivalence": round4(ph_eq),
                "recommended_indicator": indicator,
                "curve": curve
            }))
        }
    }
}

pub fn eval_f32_kinetics_ph(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_kinetics_ph(p) else {
        return Vec::new();
    };
    if let Some(curve) = val.get("curve").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(curve.len() * 2);
        for pt in curve {
            out.push(pt["v_base_ml"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["ph"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    if let Some(ser) = val.get("series").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(ser.len() * 3);
        for pt in ser {
            out.push(pt["t"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["conc_a"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["conc_b"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    Vec::new()
}

// ============================================================================
// Kernel 13: `chem_electrochem` (Nernst Galvanic Cell + Faraday Electrolysis)
// ============================================================================

fn standard_e0(couple: &str) -> (f64, u32, &'static str) {
    match couple {
        "Li+/Li" => (-3.04, 1, "Li"),
        "K+/K" => (-2.93, 1, "K"),
        "Mg2+/Mg" => (-2.37, 2, "Mg"),
        "Al3+/Al" => (-1.66, 3, "Al"),
        "Zn2+/Zn" => (-0.76, 2, "Zn"),
        "Fe2+/Fe" => (-0.44, 2, "Fe"),
        "Ni2+/Ni" => (-0.25, 2, "Ni"),
        "2H+/H2" => (0.00, 2, "H2"),
        "Cu2+/Cu" => (0.34, 2, "Cu"),
        "Fe3+/Fe2+" => (0.77, 1, "Fe"),
        "Ag+/Ag" => (0.80, 1, "Ag"),
        "Cl2/2Cl-" => (1.36, 2, "Cl2"),
        "Au3+/Au" => (1.50, 3, "Au"),
        _ => (0.34, 2, "Cu"),
    }
}

pub fn compute_electrochem(p: &Value) -> Result<Value, String> {
    const F_CONST: f64 = 96_485.332_12;
    const R_GAS: f64 = 8.314_462_618;
    let mode = get_str(p, "mode", "nernst_cell");

    match mode {
        "faraday" => {
            let current_a = get_f64(p, "current_a", 2.0, 0.01, 500.0);
            let time_s = get_f64(p, "time_s", 1800.0, 1.0, 86_400.0);
            let molar_mass = get_f64(p, "molar_mass", 63.546, 1.0, 300.0);
            let n_e = get_usize(p, "n_electrons", 2, 1, 6) as f64;
            let efficiency = get_f64(p, "efficiency", 1.0, 0.1, 1.0);

            let charge_c = current_a * time_s * efficiency;
            let mol_e = charge_c / F_CONST;
            let mol_dep = mol_e / n_e;
            let mass_g = mol_dep * molar_mass;
            let gas_vol_l_stp = mol_dep * 24.79; // 1 bar, 25°C (đkc GDPT 2018)

            let steps = 40usize;
            let mut series = Vec::with_capacity(steps);
            for i in 0..steps {
                let t = time_s * (i as f64 / (steps - 1) as f64);
                let q = current_a * t * efficiency;
                let m = (q / (F_CONST * n_e)) * molar_mass;
                series.push(json!({ "t_s": round4(t), "charge_c": round4(q), "mass_g": round6(m) }));
            }

            Ok(json!({
                "mode": "faraday",
                "charge_c": round4(charge_c),
                "moles_electrons": round6(mol_e),
                "moles_deposited": round6(mol_dep),
                "mass_deposited_g": round6(mass_g),
                "gas_vol_dkc_l": round6(gas_vol_l_stp),
                "series": series
            }))
        }
        _ => {
            // Galvanic cell (e.g. Daniell Zn|Zn2+ || Cu2+|Cu)
            let anode_couple = get_str(p, "anode", "Zn2+/Zn");
            let cathode_couple = get_str(p, "cathode", "Cu2+/Cu");
            let (e0_a, n_a, sym_a) = standard_e0(anode_couple);
            let (e0_c, n_c, sym_c) = standard_e0(cathode_couple);
            let c_anode = get_f64(p, "conc_anode_m", 1.0, 1e-6, 10.0);
            let c_cathode = get_f64(p, "conc_cathode_m", 1.0, 1e-6, 10.0);
            let temp_k = get_f64(p, "temp_k", 298.15, 250.0, 400.0);

            let n_cell = lcm_u32(n_a, n_c).max(1);
            let e0_cell = e0_c - e0_a;
            let raw_q =
                c_anode.powi((n_cell / n_a.max(1)) as i32) / c_cathode.powi((n_cell / n_c.max(1)) as i32);
            let q_rxn = if raw_q.is_finite() {
                raw_q.clamp(1e-30, 1e30)
            } else {
                1.0
            };
            let e_cell = e0_cell - (R_GAS * temp_k / (f64::from(n_cell) * F_CONST)) * q_rxn.ln();
            let delta_g_kj = -f64::from(n_cell) * F_CONST * e_cell / 1000.0;
            let log10_k =
                (f64::from(n_cell) * F_CONST * e0_cell) / (std::f64::consts::LN_10 * R_GAS * temp_k);

            // Sweep reaction progress / log10(Q)
            let mut nernst_curve = Vec::with_capacity(41);
            for i in -20..=20 {
                let logq = f64::from(i) * 0.25;
                let e_val = e0_cell
                    - (std::f64::consts::LN_10 * R_GAS * temp_k / (f64::from(n_cell) * F_CONST))
                        * logq;
                nernst_curve.push(json!({ "log10_q": round4(logq), "e_cell_v": round4(e_val) }));
            }

            Ok(json!({
                "mode": "nernst_cell",
                "anode": anode_couple,
                "cathode": cathode_couple,
                "electron_flow": format!("{} → {}", sym_a, sym_c),
                "n_electrons": n_cell,
                "e0_anode_v": e0_a,
                "e0_cathode_v": e0_c,
                "e0_cell_v": round4(e0_cell),
                "e_cell_v": round4(e_cell),
                "delta_g_kj": round4(delta_g_kj),
                "log10_k_eq": round4(log10_k),
                "spontaneous": e_cell > 0.0,
                "nernst_curve": nernst_curve
            }))
        }
    }
}

fn lcm_u32(a: u32, b: u32) -> u32 {
    let mut x = a;
    let mut y = b;
    while y != 0 {
        let t = y;
        y = x % y;
        x = t;
    }
    a.checked_div(x).map_or(1, |q| q * b)
}

pub fn eval_f32_electrochem(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_electrochem(p) else {
        return Vec::new();
    };
    if let Some(curve) = val.get("nernst_curve").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(curve.len() * 2);
        for pt in curve {
            out.push(pt["log10_q"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["e_cell_v"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    if let Some(ser) = val.get("series").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(ser.len() * 2);
        for pt in ser {
            out.push(pt["t_s"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["mass_g"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    let _ = PI;
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vsepr_h2o_polar_and_co2_nonpolar() {
        let h2o = compute_vsepr_3d(&json!({ "formula": "H2O" })).unwrap();
        assert_eq!(h2o["geometry"], "bent_sp3");
        assert_eq!(h2o["is_polar"], true);
        assert_eq!(h2o["atoms"].as_array().unwrap().len(), 3);

        let co2 = compute_vsepr_3d(&json!({ "formula": "CO2" })).unwrap();
        assert_eq!(co2["geometry"], "linear");
        assert_eq!(co2["is_polar"], false);
        assert!(co2["dipole_debye"].as_f64().unwrap() < 0.01);
    }

    #[test]
    fn titration_half_equivalence_equals_pka_and_daniell_cell() {
        let titr = compute_kinetics_ph(&json!({
            "mode": "titration",
            "acid_kind": "weak",
            "acid_m": 0.1,
            "acid_vol_ml": 25.0,
            "base_m": 0.1,
            "pka": 4.76
        }))
        .unwrap();
        assert!((titr["equivalence_vol_ml"].as_f64().unwrap() - 25.0).abs() < 1e-4);
        assert!((titr["ph_half_equivalence"].as_f64().unwrap() - 4.76).abs() < 0.02);
        assert!(titr["ph_equivalence"].as_f64().unwrap() > 8.0);

        let cell = compute_electrochem(&json!({
            "mode": "nernst_cell",
            "anode": "Zn2+/Zn",
            "cathode": "Cu2+/Cu"
        }))
        .unwrap();
        assert!((cell["e0_cell_v"].as_f64().unwrap() - 1.10).abs() < 1e-4);
        assert_eq!(cell["spontaneous"], true);
    }
}
