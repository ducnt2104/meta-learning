use serde_json::Value;
use std::f64::consts::PI;

pub fn get_f64(v: &Value, key: &str, default: f64, min: f64, max: f64) -> f64 {
    let lo = if min.is_finite() { min } else { -1e6 };
    let hi = if max.is_finite() { max.max(lo) } else { lo.max(1e6) };
    let safe_default = if default.is_finite() {
        default.clamp(lo, hi)
    } else {
        lo
    };
    let raw = v
        .get(key)
        .and_then(|x| {
            x.as_f64()
                .or_else(|| x.as_str().and_then(|s| s.trim().parse::<f64>().ok()))
        })
        .unwrap_or(safe_default);
    if raw.is_finite() {
        raw.clamp(lo, hi)
    } else {
        safe_default
    }
}

pub fn get_usize(v: &Value, key: &str, default: usize, min: usize, max: usize) -> usize {
    let hi = max.max(min);
    let safe_default = default.clamp(min, hi);
    let raw = v
        .get(key)
        .and_then(|x| {
            x.as_u64()
                .map(|u| u as usize)
                .or_else(|| {
                    x.as_f64()
                        .filter(|f| f.is_finite() && *f >= 0.0)
                        .map(|f| f.min(hi as f64).round() as usize)
                })
        })
        .unwrap_or(safe_default);
    raw.clamp(min, hi)
}

/// Finite-safe division returning `fallback` whenever denominator is zero/tiny or result is non-finite.
pub fn safe_div(num: f64, den: f64, fallback: f64) -> f64 {
    if !num.is_finite() || !den.is_finite() || den.abs() < 1e-12 {
        return fallback;
    }
    let res = num / den;
    if res.is_finite() { res } else { fallback }
}

/// Converts `f64` to finite `f32`, replacing `NaN`/`±Infinity` with `0.0` and clamping overflow.
pub fn sanitize_f32(v: f64) -> f32 {
    if !v.is_finite() {
        return 0.0;
    }
    let clamped = v.clamp(-1e6, 1e6) as f32;
    if clamped.is_finite() { clamped } else { 0.0 }
}

/// Guarantees zero `NaN` or `±Infinity` values in any `Float32Array` buffer returned across WASM.
pub fn sanitize_f32_vec(mut buf: Vec<f32>) -> Vec<f32> {
    for x in &mut buf {
        if !x.is_finite() {
            *x = 0.0;
        }
    }
    buf
}

/// Recursively sanitizes any non-finite numbers inside a JSON `Value` tree (defensive boundary guard).
pub fn sanitize_json_numbers(v: &mut Value) {
    match v {
        Value::Number(n) => {
            if let Some(f) = n.as_f64() {
                if !f.is_finite() {
                    *v = Value::from(0.0);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr {
                sanitize_json_numbers(item);
            }
        }
        Value::Object(map) => {
            for val in map.values_mut() {
                sanitize_json_numbers(val);
            }
        }
        _ => {}
    }
}

pub fn get_str<'a>(v: &'a Value, key: &str, default: &'a str) -> &'a str {
    v.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default)
}

pub fn get_bool(v: &Value, key: &str, default: bool) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(default)
}

pub fn round4(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 10_000.0).round() / 10_000.0
}

pub fn round6(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 1_000_000.0).round() / 1_000_000.0
}

/// Deterministic fast xorshift64* PRNG for reproducible Monte Carlo / genetic drift simulations.
pub struct Xorshift64 {
    state: u64,
}

impl Xorshift64 {
    pub fn new(seed: u64) -> Self {
        let s = if seed == 0 {
            0x9E37_79B9_7F4A_7C15
        } else {
            seed
        };
        Self { state: s }
    }

    pub fn next_u64(&mut self) -> u64 {
        let mut x = self.state;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.state = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    /// Uniform in `[0.0, 1.0)`.
    pub fn next_f64(&mut self) -> f64 {
        ((self.next_u64() >> 11) as f64) * (1.0 / ((1u64 << 53) as f64))
    }

    /// Standard Normal `N(0, 1)` via Box-Muller transform.
    pub fn next_normal(&mut self) -> f64 {
        let u1 = self.next_f64().max(1e-12);
        let u2 = self.next_f64();
        (-2.0 * u1.ln()).sqrt() * (2.0 * PI * u2).cos()
    }
}

/// Lightweight complex f64 for AC MNA circuits and radix-2 FFT.
#[derive(Debug, Clone, Copy, Default)]
pub struct C64 {
    pub re: f64,
    pub im: f64,
}

impl C64 {
    pub const ZERO: Self = Self { re: 0.0, im: 0.0 };
    pub const ONE: Self = Self { re: 1.0, im: 0.0 };

    pub fn new(re: f64, im: f64) -> Self {
        Self { re, im }
    }

    pub fn c_add(self, o: Self) -> Self {
        Self::new(self.re + o.re, self.im + o.im)
    }

    pub fn c_sub(self, o: Self) -> Self {
        Self::new(self.re - o.re, self.im - o.im)
    }

    pub fn c_mul(self, o: Self) -> Self {
        Self::new(self.re * o.re - self.im * o.im, self.re * o.im + self.im * o.re)
    }

    pub fn c_div(self, o: Self) -> Self {
        let denom = o.re * o.re + o.im * o.im;
        if denom < 1e-30 {
            return Self::ZERO;
        }
        Self::new(
            (self.re * o.re + self.im * o.im) / denom,
            (self.im * o.re - self.re * o.im) / denom,
        )
    }

    pub fn abs(self) -> f64 {
        self.re.hypot(self.im)
    }

    pub fn arg_deg(self) -> f64 {
        self.im.atan2(self.re).to_degrees()
    }
}

/// Gaussian elimination with partial pivoting for real linear systems `A x = b`.
pub fn solve_linear_real(a: &mut [Vec<f64>], b: &mut [f64]) -> Option<Vec<f64>> {
    let n = b.len();
    if n == 0 || a.len() != n || a.iter().any(|r| r.len() != n) {
        return None;
    }

    for col in 0..n {
        let mut pivot_row = col;
        let mut max_val = a[col][col].abs();
        for (r, row) in a.iter().enumerate().skip(col + 1) {
            let v = row[col].abs();
            if v > max_val {
                max_val = v;
                pivot_row = r;
            }
        }
        if max_val < 1e-12 || !max_val.is_finite() {
            return None;
        }
        if pivot_row != col {
            a.swap(col, pivot_row);
            b.swap(col, pivot_row);
        }

        let pivot = a[col][col];
        for r in (col + 1)..n {
            let factor = a[r][col] / pivot;
            if factor.abs() < 1e-15 {
                continue;
            }
            a[r][col] = 0.0;
            let (head, tail) = a.split_at_mut(r);
            let pivot_slice = &head[col][(col + 1)..n];
            for (dst, &src) in tail[0][(col + 1)..n].iter_mut().zip(pivot_slice) {
                *dst -= factor * src;
            }
            b[r] -= factor * b[col];
        }
    }

    let mut x = vec![0.0; n];
    for i in (0..n).rev() {
        let mut sum = b[i];
        for c in (i + 1)..n {
            sum -= a[i][c] * x[c];
        }
        x[i] = sum / a[i][i];
        if !x[i].is_finite() {
            return None;
        }
    }
    Some(x)
}

/// Gaussian elimination with partial pivoting for complex linear systems `A x = b`.
pub fn solve_linear_complex(a: &mut [Vec<C64>], b: &mut [C64]) -> Option<Vec<C64>> {
    let n = b.len();
    if n == 0 || a.len() != n || a.iter().any(|r| r.len() != n) {
        return None;
    }

    for col in 0..n {
        let mut pivot_row = col;
        let mut max_val = a[col][col].abs();
        for (r, row) in a.iter().enumerate().skip(col + 1) {
            let v = row[col].abs();
            if v > max_val {
                max_val = v;
                pivot_row = r;
            }
        }
        if max_val < 1e-12 || !max_val.is_finite() {
            return None;
        }
        if pivot_row != col {
            a.swap(col, pivot_row);
            b.swap(col, pivot_row);
        }

        let pivot = a[col][col];
        for r in (col + 1)..n {
            let factor = a[r][col].c_div(pivot);
            if factor.abs() < 1e-15 {
                continue;
            }
            a[r][col] = C64::ZERO;
            let (head, tail) = a.split_at_mut(r);
            let pivot_slice = &head[col][(col + 1)..n];
            for (dst, &src) in tail[0][(col + 1)..n].iter_mut().zip(pivot_slice) {
                *dst = dst.c_sub(factor.c_mul(src));
            }
            b[r] = b[r].c_sub(factor.c_mul(b[col]));
        }
    }

    let mut x = vec![C64::ZERO; n];
    for i in (0..n).rev() {
        let mut sum = b[i];
        for c in (i + 1)..n {
            sum = sum.c_sub(a[i][c].c_mul(x[c]));
        }
        x[i] = sum.c_div(a[i][i]);
        if !x[i].re.is_finite() || !x[i].im.is_finite() {
            return None;
        }
    }
    Some(x)
}

/// Iterative radix-2 Cooley-Tukey FFT returning normalized half-spectrum magnitudes.
pub fn fft_half_magnitude(samples: &[f64]) -> Vec<f64> {
    if samples.is_empty() {
        return Vec::new();
    }
    let mut n = 1usize;
    while n < samples.len() && n < 2048 {
        n <<= 1;
    }
    let mut buf = vec![C64::ZERO; n];
    let limit = samples.len().min(n);
    for (i, &s) in samples.iter().take(limit).enumerate() {
        // Hann window for clean spectral peaks
        let w = if limit > 1 {
            0.5 * (1.0 - (2.0 * PI * i as f64 / (limit - 1) as f64).cos())
        } else {
            1.0
        };
        buf[i] = C64::new(s * w, 0.0);
    }

    // Bit-reversal permutation
    let mut j = 0usize;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            buf.swap(i, j);
        }
    }

    let mut len = 2usize;
    while len <= n {
        let half = len >> 1;
        let angle = -2.0 * PI / len as f64;
        let wlen = C64::new(angle.cos(), angle.sin());
        for start in (0..n).step_by(len) {
            let mut w = C64::ONE;
            for k in 0..half {
                let u = buf[start + k];
                let t = w.c_mul(buf[start + k + half]);
                buf[start + k] = u.c_add(t);
                buf[start + k + half] = u.c_sub(t);
                w = w.c_mul(wlen);
            }
        }
        len <<= 1;
    }

    let scale = 2.0 / n as f64;
    buf.iter()
        .take(n / 2)
        .map(|c| c.abs() * scale)
        .collect()
}
