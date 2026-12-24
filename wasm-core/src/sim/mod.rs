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
    match engine_id.trim() {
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
    }
}

pub fn sim_eval_f32_impl(engine_id: &str, params_json: &str) -> Vec<f32> {
    let Ok(p) = parse_params(params_json) else {
        return Vec::new();
    };
    match engine_id.trim() {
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
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_19_simulation_kernels_compute_and_eval_f32() {
        assert_eq!(ENGINE_IDS.len(), 19);
        for &engine in ENGINE_IDS {
            let res = sim_compute_impl(engine, "{}").unwrap_or_else(|e| {
                panic!("Kernel '{}' failed with default params: {}", engine, e)
            });
            assert!(res.is_object(), "Kernel '{}' must return JSON object", engine);

            // Ensure zero-panic on f32 fast path (some discrete kernels like punnett return empty unless history mode)
            let buf = sim_eval_f32_impl(engine, "{}");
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
}
