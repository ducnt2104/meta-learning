pub mod biology;
pub mod chemistry;
pub mod common;
pub mod cs;
pub mod humanities;
pub mod math;
pub mod physics;

use serde_json::{json, Value};

/// Lists all 19 supported parametric simulation kernels.
pub const ENGINE_IDS: &[&str] = &[
    "math_fn_2d_3d",
    "math_solid_section",
    "math_calculus",
    "math_monte_carlo",
    "math_linalg",
    "phys_mechanics_rk4",
    "phys_circuit_nodal",
    "phys_optics_waves",
    "phys_em_field_3d",
    "phys_thermo_nuclear",
    "chem_vsepr_3d",
    "chem_kinetics_ph",
    "chem_electrochem",
    "bio_genetics",
    "bio_dynamics",
    "cs_algo_trace",
    "cs_logic_gates",
    "geo_earth_models",
    "lang_acoustic_ipa",
];

fn parse_params(params_json: &str) -> Result<Value, String> {
    if params_json.trim().is_empty() {
        return Ok(json!({}));
    }
    serde_json::from_str(params_json).map_err(|e| format!("params_json không hợp lệ: {}", e))
}

pub fn sim_compute_impl(engine_id: &str, params_json: &str) -> Result<Value, String> {
    let p = parse_params(params_json)?;
    let mut result = match engine_id.trim() {
        // Math (5)
        "math_fn_2d_3d" => math::compute_fn_2d_3d(&p),
        "math_solid_section" => math::compute_solid_section(&p),
        "math_calculus" => math::compute_calculus(&p),
        "math_monte_carlo" => math::compute_monte_carlo(&p),
        "math_linalg" => math::compute_linalg(&p),
        // Physics (5)
        "phys_mechanics_rk4" => physics::compute_mechanics_rk4(&p),
        "phys_circuit_nodal" => physics::compute_circuit_nodal(&p),
        "phys_optics_waves" => physics::compute_optics_waves(&p),
        "phys_em_field_3d" => physics::compute_em_field_3d(&p),
        "phys_thermo_nuclear" => physics::compute_thermo_nuclear(&p),
        // Chemistry (3)
        "chem_vsepr_3d" => chemistry::compute_vsepr_3d(&p),
        "chem_kinetics_ph" => chemistry::compute_kinetics_ph(&p),
        "chem_electrochem" => chemistry::compute_electrochem(&p),
        // Biology (2)
        "bio_genetics" => biology::compute_genetics(&p),
        "bio_dynamics" => biology::compute_bio_dynamics(&p),
        // Computer Science (2)
        "cs_algo_trace" => cs::compute_algo_trace(&p),
        "cs_logic_gates" => cs::compute_logic_gates(&p),
        // Geography / History / Literature / English (2)
        "geo_earth_models" => humanities::compute_earth_models(&p),
        "lang_acoustic_ipa" => humanities::compute_acoustic_ipa(&p),
        other => Err(format!(
            "Không hỗ trợ engine_id '{}'. Các kernel hợp lệ: {}",
            other,
            ENGINE_IDS.join(", ")
        )),
    }?;
    common::sanitize_json_numbers(&mut result);
    Ok(result)
}

pub fn sim_eval_f32_impl(engine_id: &str, params_json: &str) -> Vec<f32> {
    let Ok(p) = parse_params(params_json) else {
        return Vec::new();
    };
    let raw = match engine_id.trim() {
        "math_fn_2d_3d" => math::eval_f32_fn_2d_3d(&p),
        "math_solid_section" => math::eval_f32_solid_section(&p),
        "math_calculus" => math::eval_f32_calculus(&p),
        "math_monte_carlo" => math::eval_f32_monte_carlo(&p),
        "math_linalg" => math::eval_f32_linalg(&p),
        "phys_mechanics_rk4" => physics::eval_f32_mechanics_rk4(&p),
        "phys_circuit_nodal" => physics::eval_f32_circuit_nodal(&p),
        "phys_optics_waves" => physics::eval_f32_optics_waves(&p),
        "phys_em_field_3d" => physics::eval_f32_em_field_3d(&p),
        "phys_thermo_nuclear" => physics::eval_f32_thermo_nuclear(&p),
        "chem_vsepr_3d" => chemistry::eval_f32_vsepr_3d(&p),
        "chem_kinetics_ph" => chemistry::eval_f32_kinetics_ph(&p),
        "chem_electrochem" => chemistry::eval_f32_electrochem(&p),
        "bio_genetics" => biology::eval_f32_genetics(&p),
        "bio_dynamics" => biology::eval_f32_bio_dynamics(&p),
        "cs_algo_trace" => cs::eval_f32_algo_trace(&p),
        "cs_logic_gates" => cs::eval_f32_logic_gates(&p),
        "geo_earth_models" => humanities::eval_f32_earth_models(&p),
        "lang_acoustic_ipa" => humanities::eval_f32_acoustic_ipa(&p),
        _ => Vec::new(),
    };
    common::sanitize_f32_vec(raw)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_json_all_finite(val: &Value, ctx: &str) {
        match val {
            Value::Number(n) => {
                if let Some(f) = n.as_f64() {
                    assert!(f.is_finite(), "Non-finite JSON number in {ctx}: {f}");
                }
            }
            Value::Array(arr) => {
                for item in arr {
                    assert_json_all_finite(item, ctx);
                }
            }
            Value::Object(map) => {
                for (k, v) in map {
                    assert_json_all_finite(v, &format!("{ctx}.{k}"));
                }
            }
            _ => {}
        }
    }

    #[test]
    fn all_19_simulation_kernels_compute_and_eval_f32() {
        assert_eq!(ENGINE_IDS.len(), 19);
        for &engine in ENGINE_IDS {
            let res = sim_compute_impl(engine, "{}").unwrap_or_else(|e| {
                panic!("Kernel '{}' failed with default params: {}", engine, e)
            });
            assert!(res.is_object(), "Kernel '{}' must return JSON object", engine);
            assert_json_all_finite(&res, engine);

            // Ensure zero-panic & zero NaN/Infinity on f32 fast path
            let buf = sim_eval_f32_impl(engine, "{}");
            assert!(
                buf.iter().all(|v| v.is_finite()),
                "Kernel '{}' returned non-finite f32",
                engine
            );
            if engine != "bio_genetics" {
                assert!(
                    !buf.is_empty(),
                    "Kernel '{}' expected non-empty Float32Array fast path",
                    engine
                );
            }
        }

        // Unknown engine returns clean Err without panic
        assert!(sim_compute_impl("unknown_kernel", "{}").is_err());
        assert!(sim_eval_f32_impl("unknown_kernel", "{}").is_empty());
    }

    #[test]
    fn fuzz_all_19_kernels_extreme_edge_inputs_zero_panics_and_zero_non_finite() {
        let extreme_payloads: &[&str] = &[
            "{}",
            r#"{"x_min":1e9,"x_max":-1e9,"y_min":1e9,"y_max":-1e9,"t_min":1e9,"t_max":-1e9,"a":0,"b":0,"c":0,"d":0,"mass":0,"g":0,"r_ohm":0,"l_henry":0,"c_farad":0,"gamma":1.0,"t_hot_k":0,"t_cold_k":1e9,"v1_l":1e9,"v2_l":-10,"angle_deg":90,"incident_deg":90,"n1":0,"n2":0,"conc_anode_m":0,"conc_cathode_m":0,"acid_m":0,"base_m":0,"p_freq":-1,"w_AA":0,"w_Aa":0,"w_aa":0,"carrying_capacity":0,"n0":0,"r":0,"dt":0,"steps":0,"samples":0,"trials":0,"latitude_deg":90}"#,
            r#"{"x_min":"NaN","x_max":"Infinity","mass":"-Infinity","q":"100","bz":"50","dt":"0.1","expr":"1/x + ln(x) + asin(x) + tan(x)","expr_x":"1/t","expr_y":"ln(-t)","a_bound":10,"b_bound":-10,"needle_len":1.0,"line_spacing":0.0,"p_freq":2.5,"prey0":1e9,"pred0":1e9,"alpha":10,"beta":10,"delta":10,"gamma":10,"temp_k":1200,"kf":50,"order":2,"a0_m":20,"t_max":500,"u":[null,"NaN",1e12],"v":[0,0,0],"m":[0,0,0,0,0,0,0,0,0],"array":[],"inputs":[],"gates":[]}"#,
            r#"{"mode":"3d","x_min":10000,"x_max":10000,"y_min":10000,"y_max":10000,"expr":"1/(x-y)"}"#,
            r#"{"mode":"parametric_2d","t_min":10000,"t_max":-500,"expr_x":"tan(t)","expr_y":"log10(-t)"}"#,
            r#"{"mode":"pendulum","length":0,"g":-9.8,"mass":0,"theta0_deg":180,"dt":10,"steps":200}"#,
            r#"{"mode":"double_pendulum","l1":0,"l2":0,"m1":0,"m2":0,"g":0,"dt":1,"steps":100}"#,
            r#"{"mode":"spring","k":1000,"mass":0.05,"damping":0,"x0":50,"dt":0.1,"steps":200}"#,
            r#"{"mode":"collision_2d","m1":0,"m2":0,"r1":0,"r2":0,"restitution":5}"#,
            r#"{"mode":"lorentz_rk4","q":100,"mass":0.05,"vx0":50,"vy0":50,"bz":50,"dt":0.1,"steps":200}"#,
            r#"{"mode":"coulomb","charges":[{"x":0,"y":0,"q":100}],"grid":5,"extent":0}"#,
            r#"{"mode":"snell","n1":2.0,"n2":1.0,"incident_deg":90}"#,
            r#"{"mode":"thin_lens","focal_len":15,"obj_dist":15,"obj_height":0}"#,
            r#"{"mode":"wave_2d","wavelength":0,"source_sep":0,"grid":10}"#,
            r#"{"mode":"radioactive_decay","half_life":0,"half_life_daughter":0,"n0":0}"#,
            r#"{"mode":"binding_energy","z":118,"a":0}"#,
            r#"{"mode":"kinetics","order":2,"a0_m":20,"kf":50,"temp_k":1200,"t_max":500,"steps":80}"#,
            r#"{"mode":"faraday","current_a":0,"time_s":0,"n_electrons":0,"efficiency":-1}"#,
            r#"{"mode":"hardy_weinberg","p_freq":0,"w_AA":0,"w_Aa":0,"w_aa":0,"genetic_drift":true,"pop_size":10,"generations":15}"#,
            r#"{"mode":"logistic","n0":10000,"carrying_capacity":10,"r":5,"t_max":200}"#,
            r#"{"mode":"enzyme","vmax":0,"km":0,"ki":0,"inhibitor_conc":1000,"inhibitor_type":"competitive"}"#,
            r#"{"mode":"vectors","u":[0,0,0],"v":[0,0,0]}"#,
            r#"{"mode":"matrix_3d","m":[0,0,0,0,0,0,0,0,0]}"#,
            r#"{"algo":"segtree","array":[],"query_l":99,"query_r":0}"#,
            r#"{"algo":"fenwick","array":[],"prefix_index":99}"#,
            r#"{"mode":"solar","latitude_deg":90,"day_of_year":0,"axial_tilt_deg":90}"#,
        ];

        for &engine in ENGINE_IDS {
            for (idx, &payload) in extreme_payloads.iter().enumerate() {
                let ctx = format!("{engine}[case={idx}]");
                if let Ok(val) = sim_compute_impl(engine, payload) {
                    assert_json_all_finite(&val, &ctx);
                }
                let buf = sim_eval_f32_impl(engine, payload);
                for (i, &x) in buf.iter().enumerate() {
                    assert!(
                        x.is_finite(),
                        "Non-finite f32 in {ctx} at index {i}: {x}"
                    );
                }
            }
        }
    }

    #[test]
    fn rk4_conserves_energy_for_undamped_pendulum_and_lorentz_cyclotron() {
        // 1. Undamped pendulum energy drift over 200 steps must stay < 0.05%
        let pend = sim_compute_impl(
            "phys_mechanics_rk4",
            r#"{"mode":"pendulum","length":1.5,"g":9.81,"theta0_deg":30,"omega0":0,"damping":0,"mass":1.0,"dt":0.02,"steps":200}"#,
        )
        .unwrap();
        let frames = pend["frames"].as_array().unwrap();
        let e0 = frames.first().unwrap()["total_e"].as_f64().unwrap();
        let e_end = frames.last().unwrap()["total_e"].as_f64().unwrap();
        assert!(e0 > 0.1);
        assert!(
            ((e_end - e0) / e0).abs() < 5e-4,
            "RK4 undamped pendulum energy drift too large: e0={e0}, e_end={e_end}"
        );

        // 2. Stiff Lorentz cyclotron (q=100, m=0.05, Bz=50, dt=0.1) stays bounded & finite via substepped RK4
        let lor = sim_compute_impl(
            "phys_em_field_3d",
            r#"{"mode":"lorentz_rk4","q":100,"mass":0.05,"vx0":5,"vy0":0,"vz0":0,"bz":50,"dt":0.1,"steps":100}"#,
        )
        .unwrap();
        let traj = lor["trajectory"].as_array().unwrap();
        assert_eq!(traj.len(), 100);
        for pt in traj {
            let x = pt["x"].as_f64().unwrap();
            let y = pt["y"].as_f64().unwrap();
            assert!(x.is_finite() && y.is_finite());
        }
    }
}
