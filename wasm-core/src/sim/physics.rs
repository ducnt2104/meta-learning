use super::common::{
    get_f64, get_str, get_usize, round4, round6, solve_linear_real, C64,
};
use serde_json::{json, Value};
use std::f64::consts::PI;

// ============================================================================
// Kernel 6: `phys_mechanics_rk4`
// ============================================================================

fn rk4_step<const N: usize, F: Fn(f64, [f64; N]) -> [f64; N]>(
    t: f64,
    y: [f64; N],
    dt: f64,
    deriv: &F,
) -> [f64; N] {
    let clean = |arr: [f64; N]| -> [f64; N] {
        let mut c = [0.0; N];
        for i in 0..N {
            c[i] = if arr[i].is_finite() {
                arr[i].clamp(-1e7, 1e7)
            } else {
                0.0
            };
        }
        c
    };
    let k1 = clean(deriv(t, y));
    let mut y2 = [0.0; N];
    for i in 0..N {
        y2[i] = (y[i] + 0.5 * dt * k1[i]).clamp(-1e7, 1e7);
    }
    let k2 = clean(deriv(t + 0.5 * dt, y2));
    let mut y3 = [0.0; N];
    for i in 0..N {
        y3[i] = (y[i] + 0.5 * dt * k2[i]).clamp(-1e7, 1e7);
    }
    let k3 = clean(deriv(t + 0.5 * dt, y3));
    let mut y4 = [0.0; N];
    for i in 0..N {
        y4[i] = (y[i] + dt * k3[i]).clamp(-1e7, 1e7);
    }
    let k4 = clean(deriv(t + dt, y4));
    let mut out = [0.0; N];
    for i in 0..N {
        let next = y[i] + (dt / 6.0) * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]);
        out[i] = if next.is_finite() {
            next.clamp(-1e7, 1e7)
        } else {
            y[i]
        };
    }
    out
}

/// Deterministic fixed-substep RK4 integrator: subdivides `dt` into equal RK4 substeps
/// whenever characteristic frequency `char_rate` makes `char_rate * dt > 0.25`, preventing
/// stiffness divergence/NaN on extreme slider parameters while preserving 4th-order accuracy.
fn rk4_advance<const N: usize, F: Fn(f64, [f64; N]) -> [f64; N]>(
    t: f64,
    mut y: [f64; N],
    dt: f64,
    char_rate: f64,
    deriv: &F,
) -> [f64; N] {
    let substeps = if char_rate.is_finite() && char_rate > 0.0 {
        ((char_rate * dt / 0.25).ceil() as usize).clamp(1, 32)
    } else {
        1
    };
    let h = dt / substeps as f64;
    for s in 0..substeps {
        y = rk4_step(t + s as f64 * h, y, h, deriv);
    }
    y
}

pub fn compute_mechanics_rk4(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "projectile");
    match mode {
        "pendulum" => {
            let l = get_f64(p, "length", 1.5, 0.1, 20.0);
            let g = get_f64(p, "g", 9.81, 0.5, 30.0);
            let theta0 = get_f64(p, "theta0_deg", 35.0, -179.0, 179.0).to_radians();
            let omega0 = get_f64(p, "omega0", 0.0, -20.0, 20.0);
            let damping = get_f64(p, "damping", 0.05, 0.0, 5.0);
            let mass = get_f64(p, "mass", 1.0, 0.1, 100.0);
            let dt = get_f64(p, "dt", 0.02, 0.002, 0.1);
            let steps = get_usize(p, "steps", 250, 10, 1000);

            let mut state = [theta0, omega0];
            let mut frames = Vec::with_capacity(steps);
            let deriv = |_t: f64, s: [f64; 2]| [s[1], -(g / l) * s[0].sin() - damping * s[1]];

            for i in 0..steps {
                let t = i as f64 * dt;
                let (th, om) = (state[0], state[1]);
                let x = l * th.sin();
                let y = -l * th.cos();
                let ke = 0.5 * mass * (l * om).powi(2);
                let pe = mass * g * l * (1.0 - th.cos());
                frames.push(json!({
                    "t": round4(t),
                    "theta_deg": round4(th.to_degrees()),
                    "omega": round4(om),
                    "x": round4(x),
                    "y": round4(y),
                    "ke": round4(ke),
                    "pe": round4(pe),
                    "total_e": round4(ke + pe)
                }));
                state = rk4_advance(t, state, dt, (g / l).sqrt().max(damping), &deriv);
            }
            let period_small = 2.0 * PI * (l / g).sqrt();
            Ok(json!({
                "mode": "pendulum",
                "length": l,
                "g": g,
                "period_small_angle_s": round4(period_small),
                "frames": frames
            }))
        }
        "double_pendulum" => {
            let l1 = get_f64(p, "l1", 1.2, 0.2, 10.0);
            let l2 = get_f64(p, "l2", 1.0, 0.2, 10.0);
            let m1 = get_f64(p, "m1", 1.0, 0.1, 20.0);
            let m2 = get_f64(p, "m2", 1.0, 0.1, 20.0);
            let g = get_f64(p, "g", 9.81, 0.5, 30.0);
            let t1 = get_f64(p, "theta1_deg", 120.0, -179.0, 179.0).to_radians();
            let t2 = get_f64(p, "theta2_deg", -30.0, -179.0, 179.0).to_radians();
            let dt = get_f64(p, "dt", 0.015, 0.002, 0.05);
            let steps = get_usize(p, "steps", 300, 10, 1000);

            let deriv = |_t: f64, s: [f64; 4]| -> [f64; 4] {
                let (th1, w1, th2, w2) = (s[0], s[1], s[2], s[3]);
                let delta = th1 - th2;
                let sin_d = delta.sin();
                let cos_d = delta.cos();
                let denom = (2.0 * m1 + m2 - m2 * (2.0 * delta).cos()).max(1e-9);
                let a1 = (-g * (2.0 * m1 + m2) * th1.sin()
                    - m2 * g * (th1 - 2.0 * th2).sin()
                    - 2.0 * sin_d * m2 * (w2 * w2 * l2 + w1 * w1 * l1 * cos_d))
                    / (l1 * denom).max(1e-9);
                let a2 = (2.0
                    * sin_d
                    * (w1 * w1 * l1 * (m1 + m2)
                        + g * (m1 + m2) * th1.cos()
                        + w2 * w2 * l2 * m2 * cos_d))
                    / (l2 * denom).max(1e-9);
                [w1, a1, w2, a2]
            };

            let mut state = [t1, 0.0, t2, 0.0];
            let mut frames = Vec::with_capacity(steps);
            let char_rate = (g / l1.min(l2)).sqrt().max(4.0);
            for i in 0..steps {
                let t = i as f64 * dt;
                let x1 = l1 * state[0].sin();
                let y1 = -l1 * state[0].cos();
                let x2 = x1 + l2 * state[2].sin();
                let y2 = y1 - l2 * state[2].cos();
                frames.push(json!({
                    "t": round4(t),
                    "x1": round4(x1),
                    "y1": round4(y1),
                    "x2": round4(x2),
                    "y2": round4(y2)
                }));
                state = rk4_advance(t, state, dt, char_rate, &deriv);
            }
            Ok(json!({ "mode": "double_pendulum", "frames": frames }))
        }
        "spring" => {
            let k = get_f64(p, "k", 25.0, 0.1, 1000.0);
            let m = get_f64(p, "mass", 1.0, 0.05, 100.0);
            let c = get_f64(p, "damping", 0.4, 0.0, 100.0);
            let x0 = get_f64(p, "x0", 1.0, -50.0, 50.0);
            let v0 = get_f64(p, "v0", 0.0, -100.0, 100.0);
            let dt = get_f64(p, "dt", 0.02, 0.002, 0.1);
            let steps = get_usize(p, "steps", 250, 10, 1000);

            let omega0 = (k / m).sqrt();
            let zeta = c / (2.0 * (k * m).sqrt());
            let regime = if (zeta - 1.0).abs() < 0.02 {
                "critically_damped"
            } else if zeta < 1.0 {
                "underdamped"
            } else {
                "overdamped"
            };
            let deriv = |_t: f64, s: [f64; 2]| [s[1], -(k / m) * s[0] - (c / m) * s[1]];
            let mut state = [x0, v0];
            let mut frames = Vec::with_capacity(steps);
            for i in 0..steps {
                let t = i as f64 * dt;
                let a = -(k / m) * state[0] - (c / m) * state[1];
                let ke = 0.5 * m * state[1] * state[1];
                let pe = 0.5 * k * state[0] * state[0];
                frames.push(json!({
                    "t": round4(t),
                    "x": round4(state[0]),
                    "v": round4(state[1]),
                    "a": round4(a),
                    "ke": round4(ke),
                    "pe": round4(pe)
                }));
                state = rk4_advance(t, state, dt, omega0.max(c / m), &deriv);
            }
            Ok(json!({
                "mode": "spring",
                "omega0": round4(omega0),
                "period_s": round4(2.0 * PI / omega0),
                "damping_ratio_zeta": round4(zeta),
                "regime": regime,
                "frames": frames
            }))
        }
        "collision_2d" => {
            let m1 = get_f64(p, "m1", 2.0, 0.1, 100.0);
            let m2 = get_f64(p, "m2", 3.0, 0.1, 100.0);
            let e = get_f64(p, "restitution", 1.0, 0.0, 1.0);
            let v1x = get_f64(p, "v1x", 5.0, -50.0, 50.0);
            let v1y = get_f64(p, "v1y", 0.0, -50.0, 50.0);
            let v2x = get_f64(p, "v2x", -2.0, -50.0, 50.0);
            let v2y = get_f64(p, "v2y", 0.0, -50.0, 50.0);
            let r1 = get_f64(p, "r1", 0.5, 0.1, 5.0);
            let r2 = get_f64(p, "r2", 0.6, 0.1, 5.0);
            let dt = get_f64(p, "dt", 0.02, 0.005, 0.1);
            let steps = get_usize(p, "steps", 150, 10, 600);

            let mut p1 = [-3.0, 0.0];
            let mut p2 = [3.0, 0.0];
            let mut vel1 = [v1x, v1y];
            let mut vel2 = [v2x, v2y];
            let p_init = [m1 * vel1[0] + m2 * vel2[0], m1 * vel1[1] + m2 * vel2[1]];
            let ke_init = 0.5 * m1 * (vel1[0].powi(2) + vel1[1].powi(2))
                + 0.5 * m2 * (vel2[0].powi(2) + vel2[1].powi(2));

            let mut collided = false;
            let mut frames = Vec::with_capacity(steps);
            for i in 0..steps {
                let t = i as f64 * dt;
                frames.push(json!({
                    "t": round4(t),
                    "x1": round4(p1[0]), "y1": round4(p1[1]),
                    "x2": round4(p2[0]), "y2": round4(p2[1]),
                    "v1x": round4(vel1[0]), "v2x": round4(vel2[0])
                }));
                p1[0] += vel1[0] * dt;
                p1[1] += vel1[1] * dt;
                p2[0] += vel2[0] * dt;
                p2[1] += vel2[1] * dt;

                let dx = p2[0] - p1[0];
                let dy = p2[1] - p1[1];
                let dist = dx.hypot(dy);
                if dist <= r1 + r2 && dist > 1e-9 {
                    let nx = dx / dist;
                    let ny = dy / dist;
                    let rvx = vel2[0] - vel1[0];
                    let rvy = vel2[1] - vel1[1];
                    let vn = rvx * nx + rvy * ny;
                    if vn < 0.0 {
                        let j = -(1.0 + e) * vn / (1.0 / m1 + 1.0 / m2);
                        vel1[0] -= (j / m1) * nx;
                        vel1[1] -= (j / m1) * ny;
                        vel2[0] += (j / m2) * nx;
                        vel2[1] += (j / m2) * ny;
                        collided = true;
                    }
                    let overlap = (r1 + r2 - dist) * 0.5;
                    p1[0] -= overlap * nx;
                    p1[1] -= overlap * ny;
                    p2[0] += overlap * nx;
                    p2[1] += overlap * ny;
                }
            }
            let p_final = [m1 * vel1[0] + m2 * vel2[0], m1 * vel1[1] + m2 * vel2[1]];
            let ke_final = 0.5 * m1 * (vel1[0].powi(2) + vel1[1].powi(2))
                + 0.5 * m2 * (vel2[0].powi(2) + vel2[1].powi(2));

            Ok(json!({
                "mode": "collision_2d",
                "collided": collided,
                "restitution": e,
                "momentum_initial": [round4(p_init[0]), round4(p_init[1])],
                "momentum_final": [round4(p_final[0]), round4(p_final[1])],
                "ke_initial": round4(ke_init),
                "ke_final": round4(ke_final),
                "v1_final": [round4(vel1[0]), round4(vel1[1])],
                "v2_final": [round4(vel2[0]), round4(vel2[1])],
                "frames": frames
            }))
        }
        _ => {
            // Projectile with optional quadratic air drag
            let v0 = get_f64(p, "v0", 25.0, 0.5, 300.0);
            let angle_rad = get_f64(p, "angle_deg", 45.0, 0.0, 89.5).to_radians();
            let y0 = get_f64(p, "y0", 0.0, 0.0, 500.0);
            let g = get_f64(p, "g", 9.81, 0.5, 30.0);
            let drag_k = get_f64(p, "drag_k", 0.0, 0.0, 2.0);
            let mass = get_f64(p, "mass", 1.0, 0.05, 100.0);
            let dt = get_f64(p, "dt", 0.02, 0.002, 0.1);
            let max_steps = get_usize(p, "steps", 600, 10, 2000);

            let deriv = |_t: f64, s: [f64; 4]| -> [f64; 4] {
                let speed = s[2].hypot(s[3]);
                let drag = (drag_k / mass) * speed;
                [s[2], s[3], -drag * s[2], -g - drag * s[3]]
            };

            let mut state = [0.0, y0, v0 * angle_rad.cos(), v0 * angle_rad.sin()];
            let mut frames = Vec::new();
            let mut max_h = y0;
            let mut range_x = 0.0;
            let mut flight_t = 0.0;

            for i in 0..max_steps {
                let t = i as f64 * dt;
                let speed = state[2].hypot(state[3]);
                let ke = 0.5 * mass * speed * speed;
                let pe = mass * g * state[1].max(0.0);
                max_h = max_h.max(state[1]);
                range_x = state[0];
                flight_t = t;
                frames.push(json!({
                    "t": round4(t),
                    "x": round4(state[0]),
                    "y": round4(state[1].max(0.0)),
                    "vx": round4(state[2]),
                    "vy": round4(state[3]),
                    "speed": round4(speed),
                    "ke": round4(ke),
                    "pe": round4(pe)
                }));
                let next = rk4_step(t, state, dt, &deriv);
                if next[1] <= 0.0 && i > 0 {
                    // Linear interpolation to exact ground impact
                    let frac = (state[1] / (state[1] - next[1]).max(1e-9)).clamp(0.0, 1.0);
                    range_x = state[0] + frac * (next[0] - state[0]);
                    flight_t = t + frac * dt;
                    frames.push(json!({
                        "t": round4(flight_t),
                        "x": round4(range_x),
                        "y": 0.0,
                        "vx": round4(next[2]),
                        "vy": round4(next[3]),
                        "speed": round4(next[2].hypot(next[3])),
                        "ke": round4(0.5 * mass * (next[2].powi(2) + next[3].powi(2))),
                        "pe": 0.0
                    }));
                    break;
                }
                state = next;
            }

            let vy0 = v0 * angle_rad.sin();
            let vx0 = v0 * angle_rad.cos();
            let vacuum_t = (vy0 + (vy0 * vy0 + 2.0 * g * y0).sqrt()) / g;
            let vacuum_range = vx0 * vacuum_t;
            let vacuum_max_h = y0 + (vy0 * vy0) / (2.0 * g);

            Ok(json!({
                "mode": "projectile",
                "range_m": round4(range_x),
                "max_height_m": round4(max_h),
                "flight_time_s": round4(flight_t),
                "vacuum_range_m": round4(vacuum_range),
                "vacuum_max_height_m": round4(vacuum_max_h),
                "frames": frames
            }))
        }
    }
}

pub fn eval_f32_mechanics_rk4(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_mechanics_rk4(p) else {
        return Vec::new();
    };
    let Some(frames) = val.get("frames").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mode = get_str(p, "mode", "projectile");
    let mut out = Vec::with_capacity(frames.len() * 5);
    for f in frames {
        match mode {
            "double_pendulum" | "collision_2d" => {
                out.push(f["t"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["x1"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["y1"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["x2"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["y2"].as_f64().unwrap_or(0.0) as f32);
            }
            "spring" => {
                out.push(f["t"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["x"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["v"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["ke"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["pe"].as_f64().unwrap_or(0.0) as f32);
            }
            _ => {
                out.push(f["t"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["x"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["y"].as_f64().unwrap_or(0.0) as f32);
                out.push(f["vx"].as_f64().or_else(|| f["omega"].as_f64()).unwrap_or(0.0) as f32);
                out.push(f["vy"].as_f64().or_else(|| f["theta_deg"].as_f64()).unwrap_or(0.0) as f32);
            }
        }
    }
    out
}

// ============================================================================
// Kernel 7: `phys_circuit_nodal` (DC MNA + AC RLC Complex Impedance)
// ============================================================================

pub fn compute_circuit_nodal(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "ac_rlc");
    match mode {
        "dc_mna" => {
            // Default circuit if components omitted: 12V source + R1=100 ohm + R2=200 ohm divider
            let default_comps = json!([
                { "id": "V1", "kind": "voltage_source", "n1": 1, "n2": 0, "value": 12.0 },
                { "id": "R1", "kind": "resistor", "n1": 1, "n2": 2, "value": 100.0 },
                { "id": "R2", "kind": "resistor", "n1": 2, "n2": 0, "value": 200.0 }
            ]);
            let comps = p
                .get("components")
                .and_then(Value::as_array)
                .unwrap_or_else(|| default_comps.as_array().expect("default array"));

            let mut max_node = 0usize;
            let mut vs_indices = Vec::new();
            for (i, c) in comps.iter().enumerate() {
                let n1 = get_usize(c, "n1", 0, 0, 32);
                let n2 = get_usize(c, "n2", 0, 0, 32);
                max_node = max_node.max(n1).max(n2);
                if get_str(c, "kind", "resistor") == "voltage_source" {
                    vs_indices.push(i);
                }
            }
            if max_node == 0 {
                return Err("Mạch điện cần ít nhất 1 nút khác GND (nút 0).".to_string());
            }

            let m = vs_indices.len();
            let dim = max_node + m;
            let mut a = vec![vec![0.0f64; dim]; dim];
            let mut z = vec![0.0f64; dim];

            let mut vs_k = 0usize;
            for c in comps {
                let kind = get_str(c, "kind", "resistor");
                let n1 = get_usize(c, "n1", 0, 0, 32);
                let n2 = get_usize(c, "n2", 0, 0, 32);
                let val = get_f64(c, "value", 10.0, -1e6, 1e6);
                match kind {
                    "resistor" => {
                        let g = 1.0 / val.abs().max(1e-6);
                        if n1 > 0 {
                            a[n1 - 1][n1 - 1] += g;
                        }
                        if n2 > 0 {
                            a[n2 - 1][n2 - 1] += g;
                        }
                        if n1 > 0 && n2 > 0 {
                            a[n1 - 1][n2 - 1] -= g;
                            a[n2 - 1][n1 - 1] -= g;
                        }
                    }
                    "current_source" => {
                        if n1 > 0 {
                            z[n1 - 1] -= val;
                        }
                        if n2 > 0 {
                            z[n2 - 1] += val;
                        }
                    }
                    "voltage_source" => {
                        let row = max_node + vs_k;
                        if n1 > 0 {
                            a[n1 - 1][row] += 1.0;
                            a[row][n1 - 1] += 1.0;
                        }
                        if n2 > 0 {
                            a[n2 - 1][row] -= 1.0;
                            a[row][n2 - 1] -= 1.0;
                        }
                        z[row] = val;
                        vs_k += 1;
                    }
                    _ => {}
                }
            }

            let sol = solve_linear_real(&mut a, &mut z)
                .ok_or("Mạch điện không giải được (thiếu nối đất GND hoặc ngắn mạch nguồn áp).")?;
            let node_v = |n: usize| if n == 0 { 0.0 } else { sol[n - 1] };

            let mut branches = Vec::with_capacity(comps.len());
            let mut vs_ptr = 0usize;
            for c in comps {
                let id = get_str(c, "id", "C");
                let kind = get_str(c, "kind", "resistor");
                let n1 = get_usize(c, "n1", 0, 0, 32);
                let n2 = get_usize(c, "n2", 0, 0, 32);
                let val = get_f64(c, "value", 10.0, -1e6, 1e6);
                let dv = node_v(n1) - node_v(n2);
                let current = match kind {
                    "resistor" => dv / val.abs().max(1e-6),
                    "current_source" => val,
                    "voltage_source" => {
                        let cur = sol[max_node + vs_ptr];
                        vs_ptr += 1;
                        cur
                    }
                    _ => 0.0,
                };
                branches.push(json!({
                    "id": id,
                    "kind": kind,
                    "voltage_v": round6(dv),
                    "current_a": round6(current),
                    "power_w": round6(dv * current)
                }));
            }

            let node_voltages: Vec<Value> = (0..=max_node)
                .map(|n| json!({ "node": n, "voltage_v": round6(node_v(n)) }))
                .collect();

            Ok(json!({
                "mode": "dc_mna",
                "node_voltages": node_voltages,
                "branches": branches
            }))
        }
        _ => {
            // AC RLC series or parallel complex phasor + Bode sweep
            let topology = get_str(p, "topology", "series");
            let r = get_f64(p, "r_ohm", 100.0, 0.1, 1e6);
            let l = get_f64(p, "l_henry", 0.1, 1e-6, 100.0);
            let c = get_f64(p, "c_farad", 10e-6, 1e-12, 1.0);
            let v_rms = get_f64(p, "v_rms", 220.0, 0.1, 1e4);
            let freq = get_f64(p, "freq_hz", 50.0, 1.0, 1e6);

            let omega = 2.0 * PI * freq;
            let xl = omega * l;
            let xc = 1.0 / (omega * c);
            let f0 = 1.0 / (2.0 * PI * (l * c).sqrt());

            let z_total = if topology == "parallel" {
                let y = C64::new(1.0 / r, omega * c - 1.0 / xl);
                C64::ONE.c_div(y)
            } else {
                C64::new(r, xl - xc)
            };

            let z_mag = z_total.abs().max(1e-9);
            let phase_deg = z_total.arg_deg();
            let phase_rad = phase_deg.to_radians();
            let i_rms = v_rms / z_mag;
            let pf = phase_rad.cos();
            let p_active = v_rms * i_rms * pf;
            let q_reactive = v_rms * i_rms * phase_rad.sin();
            let q_factor = if topology == "parallel" {
                r * (c / l).sqrt()
            } else {
                (1.0 / r) * (l / c).sqrt()
            };

            // Bode frequency sweep around resonance
            let f_min = (f0 * 0.15).max(1.0);
            let f_max = f0 * 3.0;
            let sweep_n = 60usize;
            let mut bode = Vec::with_capacity(sweep_n);
            for i in 0..sweep_n {
                let f = f_min + (f_max - f_min) * (i as f64 / (sweep_n - 1) as f64);
                let w = 2.0 * PI * f;
                let zf = if topology == "parallel" {
                    C64::ONE.c_div(C64::new(1.0 / r, w * c - 1.0 / (w * l)))
                } else {
                    C64::new(r, w * l - 1.0 / (w * c))
                };
                bode.push(json!({
                    "freq_hz": round4(f),
                    "impedance_ohm": round4(zf.abs()),
                    "i_rms": round6(v_rms / zf.abs().max(1e-9)),
                    "phase_deg": round4(zf.arg_deg())
                }));
            }

            // 2 periods of time-domain waveform
            let wave_n = 120usize;
            let t_end = 2.0 / freq;
            let mut waveform = Vec::with_capacity(wave_n);
            for i in 0..wave_n {
                let t = t_end * (i as f64 / (wave_n - 1) as f64);
                let v_t = v_rms * std::f64::consts::SQRT_2 * (omega * t).sin();
                let i_t = i_rms * std::f64::consts::SQRT_2 * (omega * t - phase_rad).sin();
                waveform.push(json!({ "t_ms": round4(t * 1000.0), "v": round4(v_t), "i": round6(i_t) }));
            }

            Ok(json!({
                "mode": "ac_rlc",
                "topology": topology,
                "xl_ohm": round4(xl),
                "xc_ohm": round4(xc),
                "impedance_ohm": round4(z_mag),
                "phase_deg": round4(phase_deg),
                "i_rms_a": round6(i_rms),
                "v_r": round4(if topology == "series" { i_rms * r } else { v_rms }),
                "v_l": round4(if topology == "series" { i_rms * xl } else { v_rms }),
                "v_c": round4(if topology == "series" { i_rms * xc } else { v_rms }),
                "power_factor": round4(pf),
                "active_power_w": round4(p_active),
                "reactive_power_var": round4(q_reactive),
                "resonance_freq_hz": round4(f0),
                "quality_factor": round4(q_factor),
                "bode": bode,
                "waveform": waveform
            }))
        }
    }
}

pub fn eval_f32_circuit_nodal(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_circuit_nodal(p) else {
        return Vec::new();
    };
    if let Some(wave) = val.get("waveform").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(wave.len() * 3);
        for w in wave {
            out.push(w["t_ms"].as_f64().unwrap_or(0.0) as f32);
            out.push(w["v"].as_f64().unwrap_or(0.0) as f32);
            out.push(w["i"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    Vec::new()
}

// ============================================================================
// Kernel 8: `phys_optics_waves`
// ============================================================================

pub fn compute_optics_waves(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "young_interference");
    match mode {
        "snell" => {
            let n1 = get_f64(p, "n1", 1.0, 1.0, 3.0);
            let n2 = get_f64(p, "n2", 1.5, 1.0, 3.0);
            let inc_deg = get_f64(p, "incident_deg", 40.0, 0.0, 89.9);
            let inc_rad = inc_deg.to_radians();
            let sin_t = (n1 / n2) * inc_rad.sin();
            let tir = sin_t.abs() > 1.0;
            let crit_deg = if n1 > n2 {
                Some(round4((n2 / n1).clamp(-1.0, 1.0).asin().to_degrees()))
            } else {
                None
            };
            let refr_deg = if tir {
                None
            } else {
                Some(round4(sin_t.clamp(-1.0, 1.0).asin().to_degrees()))
            };
            let (rs, rp) = if tir {
                (1.0, 1.0)
            } else {
                let cos_i = inc_rad.cos();
                let cos_t = (1.0 - sin_t * sin_t).max(0.0).sqrt();
                let denom_s = (n1 * cos_i + n2 * cos_t).max(1e-12);
                let denom_p = (n1 * cos_t + n2 * cos_i).max(1e-12);
                let r_s = ((n1 * cos_i - n2 * cos_t) / denom_s).powi(2);
                let r_p = ((n1 * cos_t - n2 * cos_i) / denom_p).powi(2);
                (r_s, r_p)
            };
            Ok(json!({
                "mode": "snell",
                "n1": n1,
                "n2": n2,
                "incident_deg": round4(inc_deg),
                "reflected_deg": round4(inc_deg),
                "refracted_deg": refr_deg,
                "total_internal_reflection": tir,
                "critical_angle_deg": crit_deg,
                "fresnel_reflectance": round4(0.5 * (rs + rp))
            }))
        }
        "thin_lens" => {
            let f = get_f64(p, "focal_len", 15.0, -100.0, 100.0);
            let d = get_f64(p, "obj_dist", 25.0, 0.5, 200.0);
            let h = get_f64(p, "obj_height", 5.0, 0.2, 50.0);
            let denom = d - f;
            if denom.abs() < 1e-6 {
                return Ok(json!({
                    "mode": "thin_lens",
                    "focal_len": f,
                    "obj_dist": d,
                    "image_type": "at_infinity",
                    "image_dist": Value::Null,
                    "magnification": Value::Null
                }));
            }
            let d_img = (d * f) / denom;
            let k = -d_img / d;
            let h_img = k * h;
            let image_type = if d_img > 0.0 {
                "real_inverted"
            } else {
                "virtual_upright"
            };
            Ok(json!({
                "mode": "thin_lens",
                "focal_len": round4(f),
                "obj_dist": round4(d),
                "image_dist": round4(d_img),
                "magnification": round4(k),
                "image_height": round4(h_img),
                "image_type": image_type,
                "rays": [
                    [[-d, h], [0.0, h], [d_img, h_img]],
                    [[-d, h], [0.0, 0.0], [d_img, h_img]]
                ]
            }))
        }
        "wave_2d" => {
            let grid = get_usize(p, "grid", 36, 8, 80);
            let wavelength = get_f64(p, "wavelength", 1.5, 0.2, 10.0);
            let sep = get_f64(p, "source_sep", 4.0, 0.2, 20.0);
            let phase = get_f64(p, "phase_diff_rad", 0.0, -2.0 * PI, 2.0 * PI);
            let time = get_f64(p, "t", 0.0, 0.0, 1000.0);
            let extent = get_f64(p, "extent", 10.0, 2.0, 40.0);
            let k = 2.0 * PI / wavelength;
            let omega = 2.0 * PI;

            let mut values = Vec::with_capacity(grid * grid);
            for iy in 0..grid {
                let y = -extent + 2.0 * extent * (iy as f64 / (grid - 1) as f64);
                for ix in 0..grid {
                    let x = -extent + 2.0 * extent * (ix as f64 / (grid - 1) as f64);
                    let r1 = (x + sep * 0.5).hypot(y).max(0.25);
                    let r2 = (x - sep * 0.5).hypot(y).max(0.25);
                    let u = (k * r1 - omega * time).sin() / r1.sqrt()
                        + (k * r2 - omega * time + phase).sin() / r2.sqrt();
                    values.push(round4(u));
                }
            }
            Ok(json!({
                "mode": "wave_2d",
                "grid": grid,
                "wavelength": wavelength,
                "source_sep": sep,
                "field": values
            }))
        }
        _ => {
            // Young double-slit interference + single-slit diffraction envelope
            let lambda_nm = get_f64(p, "wavelength_nm", 550.0, 380.0, 780.0);
            let a_mm = get_f64(p, "slit_sep_mm", 1.0, 0.1, 10.0);
            let d_m = get_f64(p, "screen_dist_m", 2.0, 0.2, 10.0);
            let b_mm = get_f64(p, "slit_width_mm", 0.15, 0.01, a_mm);
            let samples = get_usize(p, "samples", 240, 20, 600);

            let lambda_mm = lambda_nm * 1e-6;
            let d_mm = d_m * 1000.0;
            let fringe_i_mm = (lambda_mm * d_mm) / a_mm;
            let x_max_mm = fringe_i_mm * 6.0;

            let mut profile = Vec::with_capacity(samples);
            for idx in 0..samples {
                let x = -x_max_mm + 2.0 * x_max_mm * (idx as f64 / (samples - 1) as f64);
                let phi = PI * a_mm * x / (lambda_mm * d_mm);
                let beta = PI * b_mm * x / (lambda_mm * d_mm);
                let sinc = if beta.abs() < 1e-8 { 1.0 } else { beta.sin() / beta };
                let intensity = phi.cos().powi(2) * sinc * sinc;
                profile.push(json!({ "x_mm": round4(x), "intensity": round4(intensity) }));
            }

            Ok(json!({
                "mode": "young_interference",
                "wavelength_nm": lambda_nm,
                "fringe_spacing_mm": round4(fringe_i_mm),
                "profile": profile
            }))
        }
    }
}

pub fn eval_f32_optics_waves(p: &Value) -> Vec<f32> {
    let mode = get_str(p, "mode", "young_interference");
    if mode == "wave_2d" {
        let grid = get_usize(p, "grid", 48, 8, 96);
        let wavelength = get_f64(p, "wavelength", 1.5, 0.2, 10.0);
        let sep = get_f64(p, "source_sep", 4.0, 0.2, 20.0);
        let phase = get_f64(p, "phase_diff_rad", 0.0, -2.0 * PI, 2.0 * PI);
        let time = get_f64(p, "t", 0.0, 0.0, 1000.0);
        let extent = get_f64(p, "extent", 10.0, 2.0, 40.0);
        let k = 2.0 * PI / wavelength;
        let omega = 2.0 * PI;
        let mut out = Vec::with_capacity(grid * grid);
        for iy in 0..grid {
            let y = -extent + 2.0 * extent * (iy as f64 / (grid - 1) as f64);
            for ix in 0..grid {
                let x = -extent + 2.0 * extent * (ix as f64 / (grid - 1) as f64);
                let r1 = (x + sep * 0.5).hypot(y).max(0.25);
                let r2 = (x - sep * 0.5).hypot(y).max(0.25);
                let u = (k * r1 - omega * time).sin() / r1.sqrt()
                    + (k * r2 - omega * time + phase).sin() / r2.sqrt();
                out.push(u as f32);
            }
        }
        return out;
    }
    let Ok(val) = compute_optics_waves(p) else {
        return Vec::new();
    };
    if let Some(prof) = val.get("profile").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(prof.len() * 2);
        for pt in prof {
            out.push(pt["x_mm"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["intensity"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    Vec::new()
}

// ============================================================================
// Kernel 9: `phys_em_field_3d`
// ============================================================================

pub fn compute_em_field_3d(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "biot_savart");
    match mode {
        "lorentz_rk4" => {
            let q = get_f64(p, "q", 1.0, -100.0, 100.0);
            let m = get_f64(p, "mass", 1.0, 0.05, 100.0);
            let vx0 = get_f64(p, "vx0", 2.0, -50.0, 50.0);
            let vy0 = get_f64(p, "vy0", 0.0, -50.0, 50.0);
            let vz0 = get_f64(p, "vz0", 0.8, -50.0, 50.0);
            let ex = get_f64(p, "ex", 0.0, -50.0, 50.0);
            let ey = get_f64(p, "ey", 0.0, -50.0, 50.0);
            let ez = get_f64(p, "ez", 0.0, -50.0, 50.0);
            let bx = get_f64(p, "bx", 0.0, -50.0, 50.0);
            let by = get_f64(p, "by", 0.0, -50.0, 50.0);
            let bz = get_f64(p, "bz", 1.5, -50.0, 50.0);
            let dt = get_f64(p, "dt", 0.03, 0.002, 0.1);
            let steps = get_usize(p, "steps", 250, 10, 1000);

            let qm = q / m;
            let deriv = |_t: f64, s: [f64; 6]| -> [f64; 6] {
                let (vx, vy, vz) = (s[3], s[4], s[5]);
                let ax = qm * (ex + vy * bz - vz * by);
                let ay = qm * (ey + vz * bx - vx * bz);
                let az = qm * (ez + vx * by - vy * bx);
                [vx, vy, vz, ax, ay, az]
            };
            let b_mag = (bx * bx + by * by + bz * bz).sqrt();
            let omega_c = qm.abs() * b_mag;
            let mut state = [0.0, 0.0, 0.0, vx0, vy0, vz0];
            let mut trajectory = Vec::with_capacity(steps);
            for i in 0..steps {
                let t = i as f64 * dt;
                trajectory.push(json!({
                    "t": round4(t),
                    "x": round4(state[0]),
                    "y": round4(state[1]),
                    "z": round4(state[2])
                }));
                state = rk4_advance(t, state, dt, omega_c, &deriv);
            }
            let v_perp = vx0.hypot(vy0);
            let cyclotron_r = if (q * b_mag).abs() > 1e-9 {
                (m * v_perp) / (q.abs() * b_mag)
            } else {
                0.0
            };
            Ok(json!({
                "mode": "lorentz_rk4",
                "cyclotron_radius": round4(cyclotron_r),
                "cyclotron_omega": round4(q.abs() * b_mag / m),
                "trajectory": trajectory
            }))
        }
        "coulomb" => {
            let default_charges = json!([
                { "x": -1.5, "y": 0.0, "z": 0.0, "q": 1.0 },
                { "x": 1.5, "y": 0.0, "z": 0.0, "q": -1.0 }
            ]);
            let charges = p
                .get("charges")
                .and_then(Value::as_array)
                .unwrap_or_else(|| default_charges.as_array().expect("charges"));
            let grid = get_usize(p, "grid", 9, 3, 16);
            let extent = get_f64(p, "extent", 3.5, 1.0, 20.0);
            let mut vectors = Vec::with_capacity(grid * grid);
            for iy in 0..grid {
                let y = -extent + 2.0 * extent * (iy as f64 / (grid - 1) as f64);
                for ix in 0..grid {
                    let x = -extent + 2.0 * extent * (ix as f64 / (grid - 1) as f64);
                    let mut ex = 0.0;
                    let mut ey = 0.0;
                    let mut pot = 0.0;
                    for ch in charges {
                        let cx = get_f64(ch, "x", 0.0, -50.0, 50.0);
                        let cy = get_f64(ch, "y", 0.0, -50.0, 50.0);
                        let q = get_f64(ch, "q", 1.0, -100.0, 100.0);
                        let dx = x - cx;
                        let dy = y - cy;
                        let r2 = (dx * dx + dy * dy).max(0.15);
                        let r = r2.sqrt();
                        ex += q * dx / (r2 * r);
                        ey += q * dy / (r2 * r);
                        pot += q / r;
                    }
                    vectors.push(json!({
                        "x": round4(x), "y": round4(y), "z": 0.0,
                        "ex": round4(ex), "ey": round4(ey), "potential": round4(pot)
                    }));
                }
            }
            Ok(json!({ "mode": "coulomb", "grid": grid, "vectors": vectors }))
        }
        _ => {
            // Biot-Savart 3D magnetic field for current loop / straight wire / solenoid
            let shape = get_str(p, "source", "loop");
            let current_a = get_f64(p, "current_a", 5.0, -100.0, 100.0);
            let loop_r = get_f64(p, "radius", 1.5, 0.2, 10.0);
            let grid = get_usize(p, "grid", 7, 3, 12);
            let extent = get_f64(p, "extent", 2.5, 0.5, 15.0);
            let mu0_over_4pi = 1e-7; // T·m/A -> output in microtesla (*1e6)

            // Build current segments (p0, dl)
            let mut segs: Vec<([f64; 3], [f64; 3])> = Vec::new();
            match shape {
                "wire" => {
                    let n = 32usize;
                    let len = extent * 4.0;
                    let dz = len / n as f64;
                    for i in 0..n {
                        let z = -len * 0.5 + (i as f64 + 0.5) * dz;
                        segs.push(([0.0, 0.0, z], [0.0, 0.0, dz]));
                    }
                }
                "solenoid" => {
                    let turns = get_usize(p, "turns", 6, 2, 20);
                    let pts_per_turn = 16usize;
                    let total = turns * pts_per_turn;
                    let sol_len = extent * 1.6;
                    for i in 0..total {
                        let a0 = 2.0 * PI * (i as f64 / pts_per_turn as f64);
                        let a1 = 2.0 * PI * ((i + 1) as f64 / pts_per_turn as f64);
                        let z0 = -sol_len * 0.5 + sol_len * (i as f64 / total as f64);
                        let z1 = -sol_len * 0.5 + sol_len * ((i + 1) as f64 / total as f64);
                        let p0 = [loop_r * a0.cos(), loop_r * a0.sin(), z0];
                        let p1 = [loop_r * a1.cos(), loop_r * a1.sin(), z1];
                        segs.push((
                            [0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1]), 0.5 * (p0[2] + p1[2])],
                            [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]],
                        ));
                    }
                }
                _ => {
                    // Single circular loop in XY plane
                    let n = 36usize;
                    for i in 0..n {
                        let a0 = 2.0 * PI * (i as f64 / n as f64);
                        let a1 = 2.0 * PI * ((i + 1) as f64 / n as f64);
                        let p0 = [loop_r * a0.cos(), loop_r * a0.sin(), 0.0];
                        let p1 = [loop_r * a1.cos(), loop_r * a1.sin(), 0.0];
                        segs.push((
                            [0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1]), 0.0],
                            [p1[0] - p0[0], p1[1] - p0[1], 0.0],
                        ));
                    }
                }
            }

            let mut vectors = Vec::with_capacity(grid * grid * grid);
            for iz in 0..grid {
                let z = -extent + 2.0 * extent * (iz as f64 / (grid - 1) as f64);
                for iy in 0..grid {
                    let y = -extent + 2.0 * extent * (iy as f64 / (grid - 1) as f64);
                    for ix in 0..grid {
                        let x = -extent + 2.0 * extent * (ix as f64 / (grid - 1) as f64);
                        let mut bx = 0.0;
                        let mut by = 0.0;
                        let mut bz = 0.0;
                        for &(sp, dl) in &segs {
                            let rx = x - sp[0];
                            let ry = y - sp[1];
                            let rz = z - sp[2];
                            let r2 = (rx * rx + ry * ry + rz * rz).max(0.08);
                            let inv_r3 = 1.0 / (r2 * r2.sqrt());
                            // dl x r
                            bx += (dl[1] * rz - dl[2] * ry) * inv_r3;
                            by += (dl[2] * rx - dl[0] * rz) * inv_r3;
                            bz += (dl[0] * ry - dl[1] * rx) * inv_r3;
                        }
                        let scale = mu0_over_4pi * current_a * 1e6; // microtesla
                        let (bxu, byu, bzu) = (bx * scale, by * scale, bz * scale);
                        let mag = (bxu * bxu + byu * byu + bzu * bzu).sqrt();
                        vectors.push(json!({
                            "x": round4(x), "y": round4(y), "z": round4(z),
                            "bx": round4(bxu), "by": round4(byu), "bz": round4(bzu),
                            "mag_ut": round4(mag)
                        }));
                    }
                }
            }
            let b_center_ut = (mu0_over_4pi * 2.0 * PI * current_a / loop_r) * 1e6;
            Ok(json!({
                "mode": "biot_savart",
                "source": shape,
                "grid": grid,
                "b_center_ut": round4(b_center_ut),
                "vectors": vectors
            }))
        }
    }
}

pub fn eval_f32_em_field_3d(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_em_field_3d(p) else {
        return Vec::new();
    };
    if let Some(traj) = val.get("trajectory").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(traj.len() * 3);
        for pt in traj {
            out.push(pt["x"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["y"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["z"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    if let Some(vecs) = val.get("vectors").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(vecs.len() * 6);
        for v in vecs {
            out.push(v["x"].as_f64().unwrap_or(0.0) as f32);
            out.push(v["y"].as_f64().unwrap_or(0.0) as f32);
            out.push(v["z"].as_f64().unwrap_or(0.0) as f32);
            out.push(v["bx"].as_f64().or_else(|| v["ex"].as_f64()).unwrap_or(0.0) as f32);
            out.push(v["by"].as_f64().or_else(|| v["ey"].as_f64()).unwrap_or(0.0) as f32);
            out.push(v["bz"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    Vec::new()
}

// ============================================================================
// Kernel 10: `phys_thermo_nuclear`
// ============================================================================

pub fn compute_thermo_nuclear(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "gas_cycle");
    match mode {
        "radioactive_decay" => {
            let n0 = get_f64(p, "n0", 1000.0, 1.0, 1e12);
            let t_half = get_f64(p, "half_life", 5.0, 0.01, 1e9);
            let t_half_d = get_f64(p, "half_life_daughter", 0.0, 0.0, 1e9);
            let t_max = get_f64(p, "t_max", t_half * 5.0, 0.1, 1e10);
            let steps = get_usize(p, "steps", 120, 10, 500);

            let lam1 = 2.0f64.ln() / t_half;
            let lam2 = if t_half_d > 0.0 {
                2.0f64.ln() / t_half_d
            } else {
                0.0
            };

            let mut series = Vec::with_capacity(steps);
            for i in 0..steps {
                let t = t_max * (i as f64 / (steps - 1) as f64);
                let n1 = n0 * (-lam1 * t).exp();
                let n2 = if lam2 > 0.0 {
                    if (lam2 - lam1).abs() < 1e-9 {
                        n0 * lam1 * t * (-lam1 * t).exp()
                    } else {
                        n0 * (lam1 / (lam2 - lam1)) * ((-lam1 * t).exp() - (-lam2 * t).exp())
                    }
                } else {
                    n0 - n1
                };
                let n3 = (n0 - n1 - n2).max(0.0);
                series.push(json!({
                    "t": round4(t),
                    "parent": round4(n1),
                    "daughter": round4(n2.max(0.0)),
                    "stable": round4(n3),
                    "activity": round4(lam1 * n1)
                }));
            }

            Ok(json!({
                "mode": "radioactive_decay",
                "half_life": t_half,
                "decay_constant": round6(lam1),
                "mean_lifetime": round4(1.0 / lam1),
                "series": series
            }))
        }
        "binding_energy" => {
            let z = get_usize(p, "z", 26, 1, 118) as f64;
            let a = get_usize(p, "a", 56, 2, 295).max(z as usize) as f64;
            let n = a - z;
            // Semi-empirical Bethe-Weizsäcker mass formula (MeV)
            let av = 15.75;
            let asurf = 17.8;
            let ac = 0.711;
            let asym = 23.7;
            let ap = 11.18;
            let delta = if (z as usize).is_multiple_of(2) && (n as usize).is_multiple_of(2) {
                ap / a.sqrt()
            } else if !(z as usize).is_multiple_of(2) && !(n as usize).is_multiple_of(2) {
                -ap / a.sqrt()
            } else {
                0.0
            };
            let eb = (av * a
                - asurf * a.powf(2.0 / 3.0)
                - ac * z * (z - 1.0) / a.powf(1.0 / 3.0)
                - asym * (a - 2.0 * z).powi(2) / a
                + delta)
                .max(0.0);
            Ok(json!({
                "mode": "binding_energy",
                "z": z as usize,
                "a": a as usize,
                "n": n as usize,
                "binding_energy_mev": round4(eb),
                "binding_per_nucleon_mev": round4(eb / a),
                "mass_defect_u": round6(eb / 931.494)
            }))
        }
        _ => {
            // Ideal gas Carnot / Isothermal / Adiabatic PV cycle
            const R_GAS: f64 = 8.314462618;
            let cycle = get_str(p, "cycle", "carnot");
            let moles = get_f64(p, "moles", 1.0, 0.1, 100.0);
            let gamma = get_f64(p, "gamma", 1.4, 1.1, 1.67);
            let t_hot = get_f64(p, "t_hot_k", 600.0, 200.0, 3000.0);
            let t_cold = get_f64(p, "t_cold_k", 300.0, 50.0, t_hot - 10.0);
            let v1 = get_f64(p, "v1_l", 2.0, 0.1, 100.0) * 1e-3; // m^3
            let v2 = get_f64(p, "v2_l", 5.0, v1 * 1000.0 + 0.2, 500.0) * 1e-3;

            let nrt_h = moles * R_GAS * t_hot;
            let nrt_c = moles * R_GAS * t_cold;
            let q_in = nrt_h * (v2 / v1).ln();
            let eff = 1.0 - t_cold / t_hot;
            let work_net = q_in * eff;
            let q_out = q_in - work_net;

            let v3 = (v2 * (t_hot / t_cold).powf(1.0 / (gamma - 1.0))).clamp(v2 + 1e-6, 1e4);
            let v4 = (v1 * (t_hot / t_cold).powf(1.0 / (gamma - 1.0))).clamp(v1 + 1e-6, 1e4);
            let seg = 24usize;
            let mut pv_curve = Vec::with_capacity(seg * 4);
            // Leg 1: Isothermal expansion v1 -> v2 at T_hot
            for i in 0..seg {
                let v = v1 + (v2 - v1) * (i as f64 / seg as f64);
                pv_curve.push(json!({ "leg": 1, "v_l": round4(v * 1e3), "p_kpa": round4(nrt_h / v * 1e-3), "t_k": round4(t_hot) }));
            }
            // Leg 2: Adiabatic expansion v2 -> v3
            let p2 = nrt_h / v2;
            for i in 0..seg {
                let v = v2 + (v3 - v2) * (i as f64 / seg as f64);
                let pr = p2 * (v2 / v).powf(gamma);
                let tk = pr * v / (moles * R_GAS);
                pv_curve.push(json!({ "leg": 2, "v_l": round4(v * 1e3), "p_kpa": round4(pr * 1e-3), "t_k": round4(tk) }));
            }
            // Leg 3: Isothermal compression v3 -> v4 at T_cold
            for i in 0..seg {
                let v = v3 + (v4 - v3) * (i as f64 / seg as f64);
                pv_curve.push(json!({ "leg": 3, "v_l": round4(v * 1e3), "p_kpa": round4(nrt_c / v * 1e-3), "t_k": round4(t_cold) }));
            }
            // Leg 4: Adiabatic compression v4 -> v1
            let p4 = nrt_c / v4;
            for i in 0..=seg {
                let v = v4 + (v1 - v4) * (i as f64 / seg as f64);
                let pr = p4 * (v4 / v).powf(gamma);
                let tk = pr * v / (moles * R_GAS);
                pv_curve.push(json!({ "leg": 4, "v_l": round4(v * 1e3), "p_kpa": round4(pr * 1e-3), "t_k": round4(tk) }));
            }

            Ok(json!({
                "mode": "gas_cycle",
                "cycle": cycle,
                "efficiency_percent": round4(eff * 100.0),
                "q_in_j": round4(q_in),
                "q_out_j": round4(q_out),
                "work_net_j": round4(work_net),
                "pv_curve": pv_curve
            }))
        }
    }
}

pub fn eval_f32_thermo_nuclear(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_thermo_nuclear(p) else {
        return Vec::new();
    };
    if let Some(pv) = val.get("pv_curve").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(pv.len() * 2);
        for pt in pv {
            out.push(pt["v_l"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["p_kpa"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    if let Some(ser) = val.get("series").and_then(Value::as_array) {
        let mut out = Vec::with_capacity(ser.len() * 3);
        for pt in ser {
            out.push(pt["t"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["parent"].as_f64().unwrap_or(0.0) as f32);
            out.push(pt["daughter"].as_f64().unwrap_or(0.0) as f32);
        }
        return out;
    }
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn projectile_vacuum_matches_analytical() {
        let res = compute_mechanics_rk4(&json!({
            "mode": "projectile",
            "v0": 20.0,
            "angle_deg": 45.0,
            "g": 10.0,
            "drag_k": 0.0
        }))
        .unwrap();
        // R = v0^2 * sin(90) / g = 40.0 m, H = 10.0 m
        assert!((res["range_m"].as_f64().unwrap() - 40.0).abs() < 0.15);
        assert!((res["max_height_m"].as_f64().unwrap() - 10.0).abs() < 0.05);
    }

    #[test]
    fn dc_mna_divider_and_ac_rlc_resonance() {
        let dc = compute_circuit_nodal(&json!({ "mode": "dc_mna" })).unwrap();
        // 12V -> R1=100, R2=200 -> V(node 2) = 8.0V, I = 0.04A
        assert!((dc["node_voltages"][2]["voltage_v"].as_f64().unwrap() - 8.0).abs() < 1e-4);

        // Series RLC at exact resonance f0 -> phase_deg == 0, Z == R
        let l = 0.1_f64;
        let c = 10e-6_f64;
        let f0 = 1.0 / (2.0 * PI * (l * c).sqrt());
        let ac = compute_circuit_nodal(&json!({
            "mode": "ac_rlc",
            "r_ohm": 50.0,
            "l_henry": l,
            "c_farad": c,
            "v_rms": 100.0,
            "freq_hz": f0
        }))
        .unwrap();
        assert!((ac["impedance_ohm"].as_f64().unwrap() - 50.0).abs() < 0.01);
        assert!(ac["phase_deg"].as_f64().unwrap().abs() < 0.05);
        assert!((ac["i_rms_a"].as_f64().unwrap() - 2.0).abs() < 0.01);
    }

    #[test]
    fn optics_em_and_thermo_verify_laws() {
        let young = compute_optics_waves(&json!({
            "mode": "young_interference",
            "wavelength_nm": 500.0,
            "slit_sep_mm": 1.0,
            "screen_dist_m": 2.0
        }))
        .unwrap();
        // i = 0.5e-3 * 2000 / 1 = 1.0 mm
        assert!((young["fringe_spacing_mm"].as_f64().unwrap() - 1.0).abs() < 1e-4);

        let lorentz = compute_em_field_3d(&json!({
            "mode": "lorentz_rk4",
            "q": 1.0,
            "mass": 1.0,
            "vx0": 3.0,
            "bz": 1.5
        }))
        .unwrap();
        assert!((lorentz["cyclotron_radius"].as_f64().unwrap() - 2.0).abs() < 1e-4);

        let carnot = compute_thermo_nuclear(&json!({
            "mode": "gas_cycle",
            "t_hot_k": 600.0,
            "t_cold_k": 300.0
        }))
        .unwrap();
        assert!((carnot["efficiency_percent"].as_f64().unwrap() - 50.0).abs() < 1e-4);
    }
}
