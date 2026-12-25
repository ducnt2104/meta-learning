use super::common::{
    get_f64, get_str, get_usize, round4, round6, sanitize_f32, solve_linear_real, Xorshift64,
};
use serde_json::{json, Value};
use std::f64::consts::{E, PI};

// ============================================================================
// Safe Recursive-Descent Math Expression AST Parser & Evaluator
// ============================================================================

#[derive(Debug, Clone)]
enum Expr {
    Num(f64),
    Var(String),
    Neg(Box<Expr>),
    BinOp {
        op: char,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    Call {
        name: String,
        args: Vec<Expr>,
    },
}

#[derive(Debug, Clone, PartialEq)]
enum Tok {
    Num(f64),
    Ident(String),
    Op(char),
    LParen,
    RParen,
    Comma,
}

fn tokenize_expr(input: &str) -> Result<Vec<Tok>, String> {
    let chars: Vec<char> = input.chars().collect();
    let mut toks = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let ch = chars[i];
        if ch.is_whitespace() {
            i += 1;
            continue;
        }
        if ch.is_ascii_digit() || ch == '.' {
            let start = i;
            let mut seen_dot = ch == '.';
            i += 1;
            while i < chars.len() {
                let c = chars[i];
                if c.is_ascii_digit() {
                    i += 1;
                } else if c == '.' && !seen_dot {
                    seen_dot = true;
                    i += 1;
                } else if (c == 'e' || c == 'E') && i + 1 < chars.len() {
                    let next = chars[i + 1];
                    if next.is_ascii_digit() || next == '+' || next == '-' {
                        i += 2;
                    } else {
                        break;
                    }
                } else {
                    break;
                }
            }
            let s: String = chars[start..i].iter().collect();
            let val = s
                .parse::<f64>()
                .map_err(|_| format!("Số không hợp lệ trong biểu thức: '{}'", s))?;
            toks.push(Tok::Num(val));
            continue;
        }
        if ch.is_ascii_alphabetic() || ch == '_' {
            let start = i;
            i += 1;
            while i < chars.len() && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            let ident: String = chars[start..i].iter().collect();
            toks.push(Tok::Ident(ident.to_ascii_lowercase()));
            continue;
        }
        match ch {
            '+' | '-' | '*' | '/' | '^' => {
                toks.push(Tok::Op(ch));
                i += 1;
            }
            '−' | '–' => {
                toks.push(Tok::Op('-'));
                i += 1;
            }
            '×' => {
                toks.push(Tok::Op('*'));
                i += 1;
            }
            '(' => {
                toks.push(Tok::LParen);
                i += 1;
            }
            ')' => {
                toks.push(Tok::RParen);
                i += 1;
            }
            ',' => {
                toks.push(Tok::Comma);
                i += 1;
            }
            other => {
                return Err(format!("Ký tự không hợp lệ '{}' trong biểu thức toán học.", other));
            }
        }
    }

    // Insert implicit multiplication (e.g. `2x`, `3sin(x)`, `(x+1)(x-1)`, `2(x+1)`)
    let mut out = Vec::with_capacity(toks.len() + 8);
    for tok in toks {
        if let Some(prev) = out.last() {
            let prev_ends_val = matches!(prev, Tok::Num(_) | Tok::RParen | Tok::Ident(_));
            let next_starts_val = matches!(tok, Tok::Ident(_) | Tok::LParen | Tok::Num(_));
            let is_fn_call = matches!(prev, Tok::Ident(_)) && matches!(tok, Tok::LParen);
            if prev_ends_val && next_starts_val && !is_fn_call {
                out.push(Tok::Op('*'));
            }
        }
        out.push(tok);
    }
    Ok(out)
}

struct Parser<'a> {
    toks: &'a [Tok],
    pos: usize,
}

impl<'a> Parser<'a> {
    fn peek(&self) -> Option<&Tok> {
        self.toks.get(self.pos)
    }

    fn next(&mut self) -> Option<Tok> {
        let t = self.toks.get(self.pos).cloned();
        if t.is_some() {
            self.pos += 1;
        }
        t
    }

    fn parse_add(&mut self) -> Result<Expr, String> {
        let mut node = self.parse_mul()?;
        while let Some(Tok::Op(op @ ('+' | '-'))) = self.peek().cloned() {
            self.pos += 1;
            let rhs = self.parse_mul()?;
            node = Expr::BinOp {
                op,
                left: Box::new(node),
                right: Box::new(rhs),
            };
        }
        Ok(node)
    }

    fn parse_mul(&mut self) -> Result<Expr, String> {
        let mut node = self.parse_unary()?;
        while let Some(Tok::Op(op @ ('*' | '/'))) = self.peek().cloned() {
            self.pos += 1;
            let rhs = self.parse_unary()?;
            node = Expr::BinOp {
                op,
                left: Box::new(node),
                right: Box::new(rhs),
            };
        }
        Ok(node)
    }

    fn parse_unary(&mut self) -> Result<Expr, String> {
        if let Some(Tok::Op('-')) = self.peek() {
            self.pos += 1;
            let inner = self.parse_unary()?;
            return Ok(Expr::Neg(Box::new(inner)));
        }
        if let Some(Tok::Op('+')) = self.peek() {
            self.pos += 1;
            return self.parse_unary();
        }
        self.parse_pow()
    }

    fn parse_pow(&mut self) -> Result<Expr, String> {
        let base = self.parse_primary()?;
        if let Some(Tok::Op('^')) = self.peek() {
            self.pos += 1;
            let exp = self.parse_unary()?;
            return Ok(Expr::BinOp {
                op: '^',
                left: Box::new(base),
                right: Box::new(exp),
            });
        }
        Ok(base)
    }

    fn parse_primary(&mut self) -> Result<Expr, String> {
        match self.next() {
            Some(Tok::Num(n)) => Ok(Expr::Num(n)),
            Some(Tok::Ident(name)) => {
                if matches!(self.peek(), Some(Tok::LParen)) {
                    self.pos += 1;
                    let mut args = Vec::new();
                    if !matches!(self.peek(), Some(Tok::RParen)) {
                        loop {
                            args.push(self.parse_add()?);
                            if matches!(self.peek(), Some(Tok::Comma)) {
                                self.pos += 1;
                            } else {
                                break;
                            }
                        }
                    }
                    if !matches!(self.next(), Some(Tok::RParen)) {
                        return Err(format!("Thiếu dấu ')' cho hàm '{}'.", name));
                    }
                    Ok(Expr::Call { name, args })
                } else {
                    Ok(Expr::Var(name))
                }
            }
            Some(Tok::LParen) => {
                let inner = self.parse_add()?;
                if !matches!(self.next(), Some(Tok::RParen)) {
                    return Err("Thiếu dấu ngoặc đóng ')'.".to_string());
                }
                Ok(inner)
            }
            _ => Err("Biểu thức toán học không đầy đủ.".to_string()),
        }
    }
}

fn parse_expr(input: &str) -> Result<Expr, String> {
    let toks = tokenize_expr(input)?;
    if toks.is_empty() {
        return Err("Biểu thức toán học trống.".to_string());
    }
    let mut p = Parser {
        toks: &toks,
        pos: 0,
    };
    let ast = p.parse_add()?;
    if p.pos != toks.len() {
        return Err("Cú pháp biểu thức còn ký tự thừa ở cuối.".to_string());
    }
    Ok(ast)
}

#[derive(Clone, Copy)]
struct EvalEnv {
    x: f64,
    y: f64,
    t: f64,
    a: f64,
    b: f64,
    c: f64,
    d: f64,
    k: f64,
}

fn eval_expr(expr: &Expr, env: &EvalEnv) -> f64 {
    match expr {
        Expr::Num(n) => *n,
        Expr::Var(name) => match name.as_str() {
            "x" => env.x,
            "y" => env.y,
            "t" => env.t,
            "a" => env.a,
            "b" => env.b,
            "c" => env.c,
            "d" => env.d,
            "k" => env.k,
            "pi" => PI,
            "e" => E,
            _ => f64::NAN,
        },
        Expr::Neg(inner) => -eval_expr(inner, env),
        Expr::BinOp { op, left, right } => {
            let l = eval_expr(left, env);
            let r = eval_expr(right, env);
            match op {
                '+' => l + r,
                '-' => l - r,
                '*' => l * r,
                '/' => {
                    if r.abs() < 1e-15 {
                        f64::NAN
                    } else {
                        l / r
                    }
                }
                '^' => l.powf(r),
                _ => f64::NAN,
            }
        }
        Expr::Call { name, args } => {
            let a0 = args.first().map(|e| eval_expr(e, env)).unwrap_or(f64::NAN);
            let a1 = args.get(1).map(|e| eval_expr(e, env)).unwrap_or(f64::NAN);
            match name.as_str() {
                "sin" => a0.sin(),
                "cos" => a0.cos(),
                "tan" => {
                    let c = a0.cos();
                    if c.abs() < 1e-9 {
                        f64::NAN
                    } else {
                        a0.sin() / c
                    }
                }
                "asin" => a0.asin(),
                "acos" => a0.acos(),
                "atan" => a0.atan(),
                "sinh" => a0.sinh(),
                "cosh" => a0.cosh(),
                "tanh" => a0.tanh(),
                "exp" => a0.exp(),
                "ln" | "log" => {
                    if a0 > 0.0 {
                        a0.ln()
                    } else {
                        f64::NAN
                    }
                }
                "log10" => {
                    if a0 > 0.0 {
                        a0.log10()
                    } else {
                        f64::NAN
                    }
                }
                "sqrt" => {
                    if a0 >= 0.0 {
                        a0.sqrt()
                    } else {
                        f64::NAN
                    }
                }
                "abs" => a0.abs(),
                "floor" => a0.floor(),
                "ceil" => a0.ceil(),
                "sign" => {
                    if a0 > 0.0 {
                        1.0
                    } else if a0 < 0.0 {
                        -1.0
                    } else {
                        0.0
                    }
                }
                "pow" => a0.powf(a1),
                "min" => a0.min(a1),
                "max" => a0.max(a1),
                _ => f64::NAN,
            }
        }
    }
}

fn env_from_params(p: &Value) -> EvalEnv {
    EvalEnv {
        x: 0.0,
        y: 0.0,
        t: get_f64(p, "t", 0.0, -1e6, 1e6),
        a: get_f64(p, "a", 1.0, -1e4, 1e4),
        b: get_f64(p, "b", 0.0, -1e4, 1e4),
        c: get_f64(p, "c", 0.0, -1e4, 1e4),
        d: get_f64(p, "d", 0.0, -1e4, 1e4),
        k: get_f64(p, "k", 1.0, -1e4, 1e4),
    }
}

// ============================================================================
// Kernel 1: `math_fn_2d_3d`
// ============================================================================

pub fn compute_fn_2d_3d(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "2d");
    let base_env = env_from_params(p);

    match mode {
        "3d" => {
            let expr_str = get_str(p, "expr", "sin(sqrt(x^2 + y^2)) * a");
            let ast = parse_expr(expr_str)?;
            let x_min = get_f64(p, "x_min", -5.0, -1e4, 9999.0);
            let x_max = get_f64(p, "x_max", 5.0, x_min + 1e-2, 1e4);
            let y_min = get_f64(p, "y_min", -5.0, -1e4, 9999.0);
            let y_max = get_f64(p, "y_max", 5.0, y_min + 1e-2, 1e4);
            let gx = get_usize(p, "grid_x", 24, 4, 96);
            let gy = get_usize(p, "grid_y", 24, 4, 96);

            let dx = (x_max - x_min) / (gx - 1) as f64;
            let dy = (y_max - y_min) / (gy - 1) as f64;
            let mut z_grid = vec![vec![0.0f64; gx]; gy];
            let mut z_min = f64::INFINITY;
            let mut z_max = f64::NEG_INFINITY;

            for (iy, row) in z_grid.iter_mut().enumerate() {
                let y = y_min + iy as f64 * dy;
                for (ix, cell) in row.iter_mut().enumerate() {
                    let x = x_min + ix as f64 * dx;
                    let mut env = base_env;
                    env.x = x;
                    env.y = y;
                    let z = eval_expr(&ast, &env);
                    let safe_z = if z.is_finite() { z.clamp(-1e4, 1e4) } else { 0.0 };
                    *cell = safe_z;
                    z_min = z_min.min(safe_z);
                    z_max = z_max.max(safe_z);
                }
            }

            let mut vertices = Vec::with_capacity(gx * gy);
            for iy in 0..gy {
                let y = y_min + iy as f64 * dy;
                let iy_prev = iy.saturating_sub(1);
                let iy_next = (iy + 1).min(gy - 1);
                for ix in 0..gx {
                    let x = x_min + ix as f64 * dx;
                    let ix_prev = ix.saturating_sub(1);
                    let ix_next = (ix + 1).min(gx - 1);
                    let dz_dx = (z_grid[iy][ix_next] - z_grid[iy][ix_prev])
                        / (((ix_next - ix_prev).max(1) as f64) * dx);
                    let dz_dy = (z_grid[iy_next][ix] - z_grid[iy_prev][ix])
                        / (((iy_next - iy_prev).max(1) as f64) * dy);
                    let norm_len = (dz_dx * dz_dx + dz_dy * dz_dy + 1.0).sqrt();
                    vertices.push(json!({
                        "x": round4(x),
                        "y": round4(y),
                        "z": round4(z_grid[iy][ix]),
                        "nx": round4(-dz_dx / norm_len),
                        "ny": round4(-dz_dy / norm_len),
                        "nz": round4(1.0 / norm_len),
                    }));
                }
            }

            Ok(json!({
                "mode": "3d",
                "expr": expr_str,
                "grid_x": gx,
                "grid_y": gy,
                "z_min": round4(if z_min.is_finite() { z_min } else { 0.0 }),
                "z_max": round4(if z_max.is_finite() { z_max } else { 0.0 }),
                "vertices": vertices
            }))
        }
        "parametric_2d" => {
            let expr_x = get_str(p, "expr_x", "a * cos(k * t)");
            let expr_y = get_str(p, "expr_y", "b * sin(c * t)");
            let ast_x = parse_expr(expr_x)?;
            let ast_y = parse_expr(expr_y)?;
            let t_min = get_f64(p, "t_min", 0.0, -1e4, 9999.0);
            let t_max = get_f64(p, "t_max", 2.0 * PI, t_min + 1e-2, 1e4);
            let samples = get_usize(p, "samples", 240, 8, 1024);

            let mut points = Vec::with_capacity(samples);
            for i in 0..samples {
                let t = t_min + (t_max - t_min) * (i as f64 / (samples - 1) as f64);
                let mut env = base_env;
                env.t = t;
                let x = eval_expr(&ast_x, &env);
                let y = eval_expr(&ast_y, &env);
                if x.is_finite() && y.is_finite() {
                    points.push(json!({ "t": round4(t), "x": round4(x), "y": round4(y) }));
                }
            }
            Ok(json!({
                "mode": "parametric_2d",
                "expr_x": expr_x,
                "expr_y": expr_y,
                "points": points
            }))
        }
        _ => {
            let expr_str = get_str(p, "expr", "a*x^3 + b*x^2 + c*x + d");
            let ast = parse_expr(expr_str)?;
            let x_min = get_f64(p, "x_min", -6.0, -1e4, 9999.0);
            let x_max = get_f64(p, "x_max", 6.0, x_min + 1e-2, 1e4);
            let samples = get_usize(p, "samples", 240, 10, 1024);

            let eval_at = |x: f64| {
                let mut env = base_env;
                env.x = x;
                eval_expr(&ast, &env)
            };

            let mut points = Vec::with_capacity(samples);
            let mut xs = Vec::with_capacity(samples);
            let mut ys = Vec::with_capacity(samples);
            let mut y_min = f64::INFINITY;
            let mut y_max = f64::NEG_INFINITY;

            for i in 0..samples {
                let x = x_min + (x_max - x_min) * (i as f64 / (samples - 1) as f64);
                let y = eval_at(x);
                xs.push(x);
                ys.push(y);
                if y.is_finite() && y.abs() < 1e5 {
                    y_min = y_min.min(y);
                    y_max = y_max.max(y);
                    points.push(json!({ "x": round4(x), "y": round4(y) }));
                } else {
                    points.push(json!({ "x": round4(x), "y": Value::Null }));
                }
            }

            // Detect real roots via sign change + bisection
            let mut roots = Vec::new();
            for i in 0..(samples - 1) {
                let (y0, y1) = (ys[i], ys[i + 1]);
                if y0.is_finite() && y1.is_finite() && y0.abs() < 1e4 && y1.abs() < 1e4 {
                    if y0.abs() < 1e-7 {
                        roots.push(round4(xs[i]));
                    } else if y0 * y1 < 0.0 {
                        let mut lo = xs[i];
                        let mut hi = xs[i + 1];
                        let mut flo = y0;
                        for _ in 0..24 {
                            let mid = 0.5 * (lo + hi);
                            let fmid = eval_at(mid);
                            if !fmid.is_finite() {
                                break;
                            }
                            if flo * fmid <= 0.0 {
                                hi = mid;
                            } else {
                                lo = mid;
                                flo = fmid;
                            }
                        }
                        let r = round4(0.5 * (lo + hi));
                        if roots.last().is_none_or(|&prev: &f64| (prev - r).abs() > 1e-3) {
                            roots.push(r);
                        }
                    }
                }
            }

            // Detect local extrema
            let mut extrema = Vec::new();
            for i in 1..(samples - 1) {
                let (a, m, b) = (ys[i - 1], ys[i], ys[i + 1]);
                if a.is_finite() && m.is_finite() && b.is_finite() {
                    if m > a && m >= b && (m - a) > 1e-6 {
                        extrema.push(json!({ "kind": "local_max", "x": round4(xs[i]), "y": round4(m) }));
                    } else if m < a && m <= b && (a - m) > 1e-6 {
                        extrema.push(json!({ "kind": "local_min", "x": round4(xs[i]), "y": round4(m) }));
                    }
                }
            }

            let y_intercept = eval_at(0.0);
            Ok(json!({
                "mode": "2d",
                "expr": expr_str,
                "points": points,
                "roots": roots,
                "extrema": extrema,
                "y_intercept": if y_intercept.is_finite() { json!(round4(y_intercept)) } else { Value::Null },
                "y_min": round4(if y_min.is_finite() { y_min } else { 0.0 }),
                "y_max": round4(if y_max.is_finite() { y_max } else { 0.0 })
            }))
        }
    }
}

pub fn eval_f32_fn_2d_3d(p: &Value) -> Vec<f32> {
    let mode = get_str(p, "mode", "2d");
    let base_env = env_from_params(p);
    match mode {
        "3d" => {
            let Ok(ast) = parse_expr(get_str(p, "expr", "sin(sqrt(x^2 + y^2)) * a")) else {
                return Vec::new();
            };
            let x_min = get_f64(p, "x_min", -5.0, -1e4, 9999.0);
            let x_max = get_f64(p, "x_max", 5.0, x_min + 1e-2, 1e4);
            let y_min = get_f64(p, "y_min", -5.0, -1e4, 9999.0);
            let y_max = get_f64(p, "y_max", 5.0, y_min + 1e-2, 1e4);
            let gx = get_usize(p, "grid_x", 32, 4, 96);
            let gy = get_usize(p, "grid_y", 32, 4, 96);
            let dx = (x_max - x_min) / (gx - 1) as f64;
            let dy = (y_max - y_min) / (gy - 1) as f64;
            let mut z_grid = vec![0.0f64; gx * gy];
            for iy in 0..gy {
                let y = y_min + iy as f64 * dy;
                for ix in 0..gx {
                    let x = x_min + ix as f64 * dx;
                    let mut env = base_env;
                    env.x = x;
                    env.y = y;
                    let z = eval_expr(&ast, &env);
                    z_grid[iy * gx + ix] = if z.is_finite() { z.clamp(-1e4, 1e4) } else { 0.0 };
                }
            }
            let mut out = Vec::with_capacity(gx * gy * 6);
            for iy in 0..gy {
                let y = y_min + iy as f64 * dy;
                let iyp = iy.saturating_sub(1);
                let iyn = (iy + 1).min(gy - 1);
                for ix in 0..gx {
                    let x = x_min + ix as f64 * dx;
                    let ixp = ix.saturating_sub(1);
                    let ixn = (ix + 1).min(gx - 1);
                    let dz_dx = (z_grid[iy * gx + ixn] - z_grid[iy * gx + ixp])
                        / (((ixn - ixp).max(1) as f64) * dx);
                    let dz_dy = (z_grid[iyn * gx + ix] - z_grid[iyp * gx + ix])
                        / (((iyn - iyp).max(1) as f64) * dy);
                    let nl = (dz_dx * dz_dx + dz_dy * dz_dy + 1.0).sqrt();
                    out.extend_from_slice(&[
                        x as f32,
                        y as f32,
                        z_grid[iy * gx + ix] as f32,
                        (-dz_dx / nl) as f32,
                        (-dz_dy / nl) as f32,
                        (1.0 / nl) as f32,
                    ]);
                }
            }
            out
        }
        "parametric_2d" => {
            let Ok(ast_x) = parse_expr(get_str(p, "expr_x", "a * cos(k * t)")) else {
                return Vec::new();
            };
            let Ok(ast_y) = parse_expr(get_str(p, "expr_y", "b * sin(c * t)")) else {
                return Vec::new();
            };
            let t_min = get_f64(p, "t_min", 0.0, -1e4, 9999.0);
            let t_max = get_f64(p, "t_max", 2.0 * PI, t_min + 1e-2, 1e4);
            let samples = get_usize(p, "samples", 240, 8, 1024);
            let mut out = Vec::with_capacity(samples * 2);
            for i in 0..samples {
                let t = t_min + (t_max - t_min) * (i as f64 / (samples - 1) as f64);
                let mut env = base_env;
                env.t = t;
                out.push(sanitize_f32(eval_expr(&ast_x, &env)));
                out.push(sanitize_f32(eval_expr(&ast_y, &env)));
            }
            out
        }
        _ => {
            let Ok(ast) = parse_expr(get_str(p, "expr", "a*x^3 + b*x^2 + c*x + d")) else {
                return Vec::new();
            };
            let x_min = get_f64(p, "x_min", -6.0, -1e4, 9999.0);
            let x_max = get_f64(p, "x_max", 6.0, x_min + 1e-2, 1e4);
            let samples = get_usize(p, "samples", 240, 10, 1024);
            let mut out = Vec::with_capacity(samples * 2);
            for i in 0..samples {
                let x = x_min + (x_max - x_min) * (i as f64 / (samples - 1) as f64);
                let mut env = base_env;
                env.x = x;
                let y = eval_expr(&ast, &env);
                out.push(x as f32);
                out.push(if y.is_finite() { y as f32 } else { f32::NAN });
            }
            out
        }
    }
}

// ============================================================================
// Kernel 2: `math_solid_section`
// ============================================================================

fn v3_sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn v3_dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn v3_cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn v3_norm(a: [f64; 3]) -> [f64; 3] {
    let l = v3_dot(a, a).sqrt();
    if l < 1e-12 {
        [0.0, 1.0, 0.0]
    } else {
        [a[0] / l, a[1] / l, a[2] / l]
    }
}

fn plane_basis(n: [f64; 3]) -> ([f64; 3], [f64; 3]) {
    let helper = if n[1].abs() < 0.9 {
        [0.0, 1.0, 0.0]
    } else {
        [1.0, 0.0, 0.0]
    };
    let u = v3_norm(v3_cross(helper, n));
    let v = v3_norm(v3_cross(n, u));
    (u, v)
}

fn slice_edges_with_plane(
    verts: &[[f64; 3]],
    edges: &[(usize, usize)],
    normal: [f64; 3],
    plane_d: f64,
) -> (Vec<[f64; 3]>, f64, f64) {
    let mut pts: Vec<[f64; 3]> = Vec::new();
    let eps = 1e-7;

    for &(i0, i1) in edges {
        let p0 = verts[i0];
        let p1 = verts[i1];
        let d0 = v3_dot(normal, p0) - plane_d;
        let d1 = v3_dot(normal, p1) - plane_d;
        let candidate = if d0.abs() <= eps {
            Some(p0)
        } else if d1.abs() <= eps {
            Some(p1)
        } else if d0 * d1 < 0.0 {
            let t = d0 / (d0 - d1);
            Some([
                p0[0] + t * (p1[0] - p0[0]),
                p0[1] + t * (p1[1] - p0[1]),
                p0[2] + t * (p1[2] - p0[2]),
            ])
        } else {
            None
        };
        if let Some(pt) = candidate {
            let dup = pts
                .iter()
                .any(|q| v3_dot(v3_sub(*q, pt), v3_sub(*q, pt)) < 1e-8);
            if !dup {
                pts.push(pt);
            }
        }
    }

    if pts.len() < 3 {
        return (pts, 0.0, 0.0);
    }

    let mut c = [0.0; 3];
    for p in &pts {
        c[0] += p[0];
        c[1] += p[1];
        c[2] += p[2];
    }
    let inv = 1.0 / pts.len() as f64;
    c[0] *= inv;
    c[1] *= inv;
    c[2] *= inv;

    let (u, v) = plane_basis(normal);
    let mut with_angle: Vec<([f64; 3], f64, f64, f64)> = pts
        .into_iter()
        .map(|p| {
            let rel = v3_sub(p, c);
            let pu = v3_dot(rel, u);
            let pv = v3_dot(rel, v);
            (p, pu, pv, pv.atan2(pu))
        })
        .collect();
    with_angle.sort_by(|a, b| a.3.total_cmp(&b.3));

    let mut area2 = 0.0;
    let mut perim = 0.0;
    let m = with_angle.len();
    for i in 0..m {
        let j = (i + 1) % m;
        area2 += with_angle[i].1 * with_angle[j].2 - with_angle[j].1 * with_angle[i].2;
        let d = v3_sub(with_angle[j].0, with_angle[i].0);
        perim += v3_dot(d, d).sqrt();
    }
    let ordered = with_angle.into_iter().map(|x| x.0).collect();
    (ordered, 0.5 * area2.abs(), perim)
}

fn solid_section_geometry(p: &Value) -> (String, String, Vec<[f64; 3]>, f64, f64, f64, f64) {
    let solid = get_str(p, "solid", "cube");
    let radius = get_f64(p, "radius", 2.0, 0.1, 100.0);
    let height = get_f64(p, "height", 4.0, 0.1, 100.0);
    let size = get_f64(p, "size", 3.0, 0.1, 100.0);
    let tilt_rad = get_f64(p, "tilt_deg", 25.0, -89.0, 89.0).to_radians();
    let az_rad = get_f64(p, "azimuth_deg", 0.0, -360.0, 360.0).to_radians();
    let plane_d = get_f64(p, "plane_d", 0.0, -100.0, 100.0);

    let normal = if p.get("nx").is_some() || p.get("ny").is_some() || p.get("nz").is_some() {
        v3_norm([
            get_f64(p, "nx", 0.0, -10.0, 10.0),
            get_f64(p, "ny", 1.0, -10.0, 10.0),
            get_f64(p, "nz", 0.0, -10.0, 10.0),
        ])
    } else {
        v3_norm([
            tilt_rad.sin() * az_rad.cos(),
            tilt_rad.cos(),
            tilt_rad.sin() * az_rad.sin(),
        ])
    };

    match solid {
        "sphere" => {
            let vol = (4.0 / 3.0) * PI * radius.powi(3);
            let sa = 4.0 * PI * radius * radius;
            let dist = plane_d.abs();
            if dist >= radius {
                return ("sphere".to_string(), "none".to_string(), Vec::new(), 0.0, 0.0, vol, sa);
            }
            let r_sec = (radius * radius - dist * dist).sqrt();
            let center = [normal[0] * plane_d, normal[1] * plane_d, normal[2] * plane_d];
            let (u, v) = plane_basis(normal);
            let segs = 48usize;
            let mut pts = Vec::with_capacity(segs);
            for i in 0..segs {
                let a = 2.0 * PI * (i as f64 / segs as f64);
                let (ca, sa_a) = (a.cos(), a.sin());
                pts.push([
                    center[0] + r_sec * (ca * u[0] + sa_a * v[0]),
                    center[1] + r_sec * (ca * u[1] + sa_a * v[1]),
                    center[2] + r_sec * (ca * u[2] + sa_a * v[2]),
                ]);
            }
            (
                "sphere".to_string(),
                "circle".to_string(),
                pts,
                PI * r_sec * r_sec,
                2.0 * PI * r_sec,
                vol,
                sa,
            )
        }
        "cylinder" => {
            let vol = PI * radius * radius * height;
            let sa = 2.0 * PI * radius * (radius + height);
            let half_h = height * 0.5;
            let segs = 48usize;
            let mut pts = Vec::new();
            let ny = normal[1];
            if ny.abs() > 1e-4 {
                for i in 0..segs {
                    let a = 2.0 * PI * (i as f64 / segs as f64);
                    let x = radius * a.cos();
                    let z = radius * a.sin();
                    let y = (plane_d - normal[0] * x - normal[2] * z) / ny;
                    if y >= -half_h - 1e-6 && y <= half_h + 1e-6 {
                        pts.push([x, y.clamp(-half_h, half_h), z]);
                    }
                }
            }
            let shape = if pts.len() == segs {
                if tilt_rad.abs() < 1e-3 {
                    "circle"
                } else {
                    "ellipse"
                }
            } else if pts.len() >= 3 {
                "truncated_ellipse"
            } else {
                "none"
            };
            let area = if shape == "circle" {
                PI * radius * radius
            } else if shape == "ellipse" {
                PI * radius * (radius / ny.abs().max(1e-3))
            } else {
                0.0
            };
            let perim = if pts.len() >= 2 {
                let mut per = 0.0;
                for i in 0..pts.len() {
                    let j = (i + 1) % pts.len();
                    let d = v3_sub(pts[j], pts[i]);
                    per += v3_dot(d, d).sqrt();
                }
                per
            } else {
                0.0
            };
            ("cylinder".to_string(), shape.to_string(), pts, area, perim, vol, sa)
        }
        "cone" => {
            let vol = (1.0 / 3.0) * PI * radius * radius * height;
            let slant = radius.hypot(height);
            let sa = PI * radius * (radius + slant);
            // Approximate cone as 36-sided pyramid for robust general plane slicing
            let sides = 36usize;
            let half_h = height * 0.5;
            let mut verts = Vec::with_capacity(sides + 1);
            let mut edges = Vec::with_capacity(sides * 2);
            for i in 0..sides {
                let a = 2.0 * PI * (i as f64 / sides as f64);
                verts.push([radius * a.cos(), -half_h, radius * a.sin()]);
            }
            verts.push([0.0, half_h, 0.0]);
            for i in 0..sides {
                edges.push((i, (i + 1) % sides));
                edges.push((i, sides));
            }
            let (pts, area, perim) = slice_edges_with_plane(&verts, &edges, normal, plane_d);
            let cone_angle = (radius / height).atan();
            let shape = if pts.len() < 3 {
                "none"
            } else if tilt_rad.abs() < 1e-3 {
                "circle"
            } else if tilt_rad.abs() < (PI * 0.5 - cone_angle - 0.02) {
                "ellipse"
            } else if (tilt_rad.abs() - (PI * 0.5 - cone_angle)).abs() <= 0.04 {
                "parabola"
            } else {
                "hyperbola"
            };
            ("cone".to_string(), shape.to_string(), pts, area, perim, vol, sa)
        }
        "pyramid" => {
            let sides = get_usize(p, "sides", 4, 3, 12);
            let half_h = height * 0.5;
            let mut verts = Vec::with_capacity(sides + 1);
            let mut edges = Vec::with_capacity(sides * 2);
            for i in 0..sides {
                let a = 2.0 * PI * (i as f64 / sides as f64) + PI / sides as f64;
                verts.push([radius * a.cos(), -half_h, radius * a.sin()]);
            }
            verts.push([0.0, half_h, 0.0]);
            for i in 0..sides {
                edges.push((i, (i + 1) % sides));
                edges.push((i, sides));
            }
            let base_area = 0.5 * (sides as f64) * radius * radius * (2.0 * PI / sides as f64).sin();
            let vol = base_area * height / 3.0;
            let apothem = radius * (PI / sides as f64).cos();
            let side_len = 2.0 * radius * (PI / sides as f64).sin();
            let slant = apothem.hypot(height);
            let sa = base_area + 0.5 * (sides as f64) * side_len * slant;
            let (pts, area, perim) = slice_edges_with_plane(&verts, &edges, normal, plane_d);
            let shape = polygon_name(pts.len());
            ("pyramid".to_string(), shape.to_string(), pts, area, perim, vol, sa)
        }
        "prism" => {
            let sides = get_usize(p, "sides", 6, 3, 12);
            let half_h = height * 0.5;
            let mut verts = Vec::with_capacity(sides * 2);
            let mut edges = Vec::with_capacity(sides * 3);
            for i in 0..sides {
                let a = 2.0 * PI * (i as f64 / sides as f64);
                verts.push([radius * a.cos(), -half_h, radius * a.sin()]);
            }
            for i in 0..sides {
                let a = 2.0 * PI * (i as f64 / sides as f64);
                verts.push([radius * a.cos(), half_h, radius * a.sin()]);
            }
            for i in 0..sides {
                let nxt = (i + 1) % sides;
                edges.push((i, nxt));
                edges.push((sides + i, sides + nxt));
                edges.push((i, sides + i));
            }
            let base_area = 0.5 * (sides as f64) * radius * radius * (2.0 * PI / sides as f64).sin();
            let side_len = 2.0 * radius * (PI / sides as f64).sin();
            let vol = base_area * height;
            let sa = 2.0 * base_area + (sides as f64) * side_len * height;
            let (pts, area, perim) = slice_edges_with_plane(&verts, &edges, normal, plane_d);
            ("prism".to_string(), polygon_name(pts.len()).to_string(), pts, area, perim, vol, sa)
        }
        _ => {
            // Cube centered at origin
            let h = size * 0.5;
            let verts = [
                [-h, -h, -h],
                [h, -h, -h],
                [h, -h, h],
                [-h, -h, h],
                [-h, h, -h],
                [h, h, -h],
                [h, h, h],
                [-h, h, h],
            ];
            let edges = [
                (0, 1), (1, 2), (2, 3), (3, 0),
                (4, 5), (5, 6), (6, 7), (7, 4),
                (0, 4), (1, 5), (2, 6), (3, 7),
            ];
            let (pts, area, perim) = slice_edges_with_plane(&verts, &edges, normal, plane_d);
            (
                "cube".to_string(),
                polygon_name(pts.len()).to_string(),
                pts,
                area,
                perim,
                size.powi(3),
                6.0 * size * size,
            )
        }
    }
}

fn polygon_name(n: usize) -> &'static str {
    match n {
        0..=2 => "none",
        3 => "triangle",
        4 => "quadrilateral",
        5 => "pentagon",
        6 => "hexagon",
        _ => "polygon",
    }
}

pub fn compute_solid_section(p: &Value) -> Result<Value, String> {
    let (solid, shape, pts, area, perim, vol, sa) = solid_section_geometry(p);
    let vertices: Vec<Value> = pts
        .iter()
        .map(|pt| json!([round4(pt[0]), round4(pt[1]), round4(pt[2])]))
        .collect();
    Ok(json!({
        "solid": solid,
        "section_shape": shape,
        "vertex_count": vertices.len(),
        "vertices": vertices,
        "section_area": round4(area),
        "section_perimeter": round4(perim),
        "solid_volume": round4(vol),
        "solid_surface_area": round4(sa)
    }))
}

pub fn eval_f32_solid_section(p: &Value) -> Vec<f32> {
    let (_, _, pts, _, _, _, _) = solid_section_geometry(p);
    let mut out = Vec::with_capacity(pts.len() * 3);
    for pt in pts {
        out.push(pt[0] as f32);
        out.push(pt[1] as f32);
        out.push(pt[2] as f32);
    }
    out
}

// ============================================================================
// Kernel 3: `math_calculus`
// ============================================================================

pub fn compute_calculus(p: &Value) -> Result<Value, String> {
    let expr_str = get_str(p, "expr", "x^3 - 3*x + 1");
    let ast = parse_expr(expr_str)?;
    let base_env = env_from_params(p);
    let x0 = get_f64(p, "x0", 1.0, -1e4, 1e4);
    let a = get_f64(p, "a_bound", -2.0, -1e4, 1e4);
    let b = get_f64(p, "b_bound", 2.0, -1e4, 1e4);
    let n_raw = get_usize(p, "subintervals", 20, 2, 400);
    let n = if n_raw.is_multiple_of(2) { n_raw } else { n_raw + 1 };
    let samples = get_usize(p, "samples", 120, 10, 512);

    let f = |x: f64| {
        let mut env = base_env;
        env.x = x;
        eval_expr(&ast, &env)
    };

    let h = 1e-4;
    let fx0 = f(x0);
    // 5-point central difference stencil for high accuracy
    let df1 = (-f(x0 + 2.0 * h) + 8.0 * f(x0 + h) - 8.0 * f(x0 - h) + f(x0 - 2.0 * h)) / (12.0 * h);
    let df2 = (-f(x0 + 2.0 * h) + 16.0 * f(x0 + h) - 30.0 * fx0 + 16.0 * f(x0 - h) - f(x0 - 2.0 * h))
        / (12.0 * h * h);
    let curvature = if df1.is_finite() && df2.is_finite() {
        df2.abs() / (1.0 + df1 * df1).powf(1.5)
    } else {
        0.0
    };

    let dx = (b - a) / n as f64;
    let mut left_sum = 0.0;
    let mut right_sum = 0.0;
    let mut mid_sum = 0.0;
    let mut trap_sum = 0.0;
    let mut simp_sum = 0.0;
    let mut bars = Vec::with_capacity(n.min(60));

    for i in 0..n {
        let xl = a + i as f64 * dx;
        let xr = xl + dx;
        let xm = 0.5 * (xl + xr);
        let fl = f(xl);
        let fr = f(xr);
        let fm = f(xm);
        if fl.is_finite() && fr.is_finite() && fm.is_finite() {
            left_sum += fl * dx;
            right_sum += fr * dx;
            mid_sum += fm * dx;
            trap_sum += 0.5 * (fl + fr) * dx;
            simp_sum += (fl + 4.0 * fm + fr) * dx / 6.0;
            if n <= 60 {
                bars.push(json!({ "x_left": round4(xl), "x_right": round4(xr), "y_mid": round4(fm) }));
            }
        }
    }

    let x_lo = a.min(b).min(x0 - 2.0);
    let x_hi = a.max(b).max(x0 + 2.0);
    let mut curve = Vec::with_capacity(samples);
    for i in 0..samples {
        let x = x_lo + (x_hi - x_lo) * (i as f64 / (samples - 1) as f64);
        let y = f(x);
        let yp = (f(x + h) - f(x - h)) / (2.0 * h);
        let tan_y = fx0 + df1 * (x - x0);
        curve.push(json!({
            "x": round4(x),
            "y": if y.is_finite() { json!(round4(y)) } else { Value::Null },
            "dy": if yp.is_finite() { json!(round4(yp)) } else { Value::Null },
            "tangent": if tan_y.is_finite() { json!(round4(tan_y)) } else { Value::Null }
        }));
    }

    Ok(json!({
        "expr": expr_str,
        "x0": round4(x0),
        "f_x0": round6(fx0),
        "f_prime_x0": round6(df1),
        "f_double_prime_x0": round6(df2),
        "curvature": round6(curvature),
        "tangent_intercept": round6(fx0 - df1 * x0),
        "integral": {
            "a": round4(a),
            "b": round4(b),
            "subintervals": n,
            "left_riemann": round6(left_sum),
            "right_riemann": round6(right_sum),
            "midpoint": round6(mid_sum),
            "trapezoid": round6(trap_sum),
            "simpson": round6(simp_sum),
            "est_error": round6((simp_sum - trap_sum).abs())
        },
        "bars": bars,
        "curve": curve
    }))
}

pub fn eval_f32_calculus(p: &Value) -> Vec<f32> {
    let Ok(ast) = parse_expr(get_str(p, "expr", "x^3 - 3*x + 1")) else {
        return Vec::new();
    };
    let base_env = env_from_params(p);
    let x0 = get_f64(p, "x0", 1.0, -1e4, 1e4);
    let x_lo = get_f64(p, "a_bound", -2.0, -1e4, 1e4).min(x0 - 2.0);
    let x_hi = get_f64(p, "b_bound", 2.0, -1e4, 1e4).max(x0 + 2.0);
    let samples = get_usize(p, "samples", 160, 10, 512);
    let f = |x: f64| {
        let mut env = base_env;
        env.x = x;
        eval_expr(&ast, &env)
    };
    let h = 1e-4;
    let fx0 = f(x0);
    let df1 = (f(x0 + h) - f(x0 - h)) / (2.0 * h);
    let mut out = Vec::with_capacity(samples * 4);
    for i in 0..samples {
        let x = x_lo + (x_hi - x_lo) * (i as f64 / (samples - 1) as f64);
        let y = f(x);
        let yp = (f(x + h) - f(x - h)) / (2.0 * h);
        let ty = fx0 + df1 * (x - x0);
        out.extend_from_slice(&[
            sanitize_f32(x),
            sanitize_f32(y),
            sanitize_f32(yp),
            sanitize_f32(ty),
        ]);
    }
    out
}

// ============================================================================
// Kernel 4: `math_monte_carlo`
// ============================================================================

pub fn compute_monte_carlo(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "pi_circle");
    let seed = get_usize(p, "seed", 42, 1, 10_000_000) as u64;
    let mut rng = Xorshift64::new(seed);

    match mode {
        "buffon" => {
            let n = get_usize(p, "trials", 5000, 10, 50_000);
            let needle_l = get_f64(p, "needle_len", 0.8, 0.1, 1.0);
            let spacing_d = get_f64(p, "line_spacing", 1.0, needle_l, 10.0);
            let mut hits = 0usize;
            let mut samples = Vec::new();
            for i in 0..n {
                let y = rng.next_f64() * (spacing_d * 0.5);
                let theta = rng.next_f64() * PI;
                let crosses = y <= 0.5 * needle_l * theta.sin();
                if crosses {
                    hits += 1;
                }
                if i < 200 {
                    samples.push(json!({ "y": round4(y), "theta": round4(theta), "crosses": crosses }));
                }
            }
            let pi_est = if hits > 0 {
                (2.0 * needle_l * n as f64) / (spacing_d * hits as f64)
            } else {
                0.0
            };
            Ok(json!({
                "mode": "buffon",
                "trials": n,
                "crossings": hits,
                "pi_estimate": round6(pi_est),
                "abs_error": round6((pi_est - PI).abs()),
                "samples": samples
            }))
        }
        "clt" => {
            let dist = get_str(p, "distribution", "uniform");
            let trials = get_usize(p, "trials", 2000, 50, 20_000);
            let sample_size = get_usize(p, "sample_size", 16, 1, 200);
            let bins = get_usize(p, "bins", 20, 5, 50);

            let mut means = Vec::with_capacity(trials);
            let (theo_mu, theo_var) = match dist {
                "exponential" => (1.0, 1.0),
                "bernoulli" => (0.5, 0.25),
                "dice" => (3.5, 35.0 / 12.0),
                _ => (0.5, 1.0 / 12.0),
            };

            for _ in 0..trials {
                let mut sum = 0.0;
                for _ in 0..sample_size {
                    let draw = match dist {
                        "exponential" => -(1.0 - rng.next_f64().min(0.999_999)).ln(),
                        "bernoulli" => {
                            if rng.next_f64() < 0.5 {
                                1.0
                            } else {
                                0.0
                            }
                        }
                        "dice" => (rng.next_f64() * 6.0).floor() + 1.0,
                        _ => rng.next_f64(),
                    };
                    sum += draw;
                }
                means.push(sum / sample_size as f64);
            }

            let emp_mean = means.iter().sum::<f64>() / trials as f64;
            let emp_var = means.iter().map(|m| (m - emp_mean).powi(2)).sum::<f64>() / trials as f64;
            let min_v = means.iter().copied().fold(f64::INFINITY, f64::min);
            let max_v = means.iter().copied().fold(f64::NEG_INFINITY, f64::max);
            let span = (max_v - min_v).max(1e-6);
            let bin_w = span / bins as f64;
            let mut counts = vec![0usize; bins];
            for &m in &means {
                let idx = (((m - min_v) / bin_w).floor() as usize).min(bins - 1);
                counts[idx] += 1;
            }
            let sigma_mean = (theo_var / sample_size as f64).sqrt();
            let histogram: Vec<Value> = counts
                .iter()
                .enumerate()
                .map(|(i, &cnt)| {
                    let center = min_v + (i as f64 + 0.5) * bin_w;
                    let emp_density = cnt as f64 / (trials as f64 * bin_w);
                    let theo_pdf = (-0.5 * ((center - theo_mu) / sigma_mean).powi(2)).exp()
                        / (sigma_mean * (2.0 * PI).sqrt());
                    json!({
                        "bin_center": round4(center),
                        "count": cnt,
                        "empirical_density": round4(emp_density),
                        "normal_pdf": round4(theo_pdf)
                    })
                })
                .collect();

            Ok(json!({
                "mode": "clt",
                "distribution": dist,
                "trials": trials,
                "sample_size": sample_size,
                "empirical_mean": round6(emp_mean),
                "empirical_std": round6(emp_var.sqrt()),
                "theoretical_mean": round6(theo_mu),
                "theoretical_std": round6(sigma_mean),
                "histogram": histogram
            }))
        }
        "distribution" => {
            let kind = get_str(p, "distribution", "binomial");
            let n_param = get_usize(p, "n", 20, 1, 100);
            let prob = get_f64(p, "p", 0.5, 0.01, 0.99);
            let mu = get_f64(p, "mu", 0.0, -100.0, 100.0);
            let sigma = get_f64(p, "sigma", 1.0, 0.1, 50.0);
            let lambda = get_f64(p, "lambda", 4.0, 0.1, 40.0);

            match kind {
                "normal" => {
                    let bins = 41usize;
                    let mut points = Vec::with_capacity(bins);
                    let mut cdf = 0.0;
                    let dx = (8.0 * sigma) / (bins - 1) as f64;
                    for i in 0..bins {
                        let x = mu - 4.0 * sigma + i as f64 * dx;
                        let pdf = (-0.5 * ((x - mu) / sigma).powi(2)).exp()
                            / (sigma * (2.0 * PI).sqrt());
                        if i > 0 {
                            cdf = (cdf + pdf * dx).min(1.0);
                        }
                        points.push(json!({ "x": round4(x), "pdf": round6(pdf), "cdf": round6(cdf) }));
                    }
                    Ok(json!({
                        "mode": "distribution",
                        "distribution": "normal",
                        "mean": round4(mu),
                        "variance": round4(sigma * sigma),
                        "ci_95": [round4(mu - 1.96 * sigma), round4(mu + 1.96 * sigma)],
                        "points": points
                    }))
                }
                "poisson" => {
                    let k_max = ((lambda + 4.0 * lambda.sqrt()).ceil() as usize).clamp(10, 60);
                    let mut points = Vec::with_capacity(k_max + 1);
                    let mut pmf = (-lambda).exp();
                    let mut cdf = 0.0;
                    for k in 0..=k_max {
                        if k > 0 {
                            pmf *= lambda / k as f64;
                        }
                        cdf = (cdf + pmf).min(1.0);
                        points.push(json!({ "k": k, "pmf": round6(pmf), "cdf": round6(cdf) }));
                    }
                    Ok(json!({
                        "mode": "distribution",
                        "distribution": "poisson",
                        "mean": round4(lambda),
                        "variance": round4(lambda),
                        "points": points
                    }))
                }
                _ => {
                    // Binomial (n, p)
                    let mut points = Vec::with_capacity(n_param + 1);
                    let mut pmf = (1.0 - prob).powi(n_param as i32);
                    let mut cdf = 0.0;
                    for k in 0..=n_param {
                        if k > 0 {
                            pmf *= ((n_param - k + 1) as f64 / k as f64) * (prob / (1.0 - prob));
                        }
                        cdf = (cdf + pmf).min(1.0);
                        points.push(json!({ "k": k, "pmf": round6(pmf), "cdf": round6(cdf) }));
                    }
                    let mean = n_param as f64 * prob;
                    let var = mean * (1.0 - prob);
                    Ok(json!({
                        "mode": "distribution",
                        "distribution": "binomial",
                        "n": n_param,
                        "p": round4(prob),
                        "mean": round4(mean),
                        "variance": round4(var),
                        "points": points
                    }))
                }
            }
        }
        _ => {
            // Pi circle estimation
            let n = get_usize(p, "trials", 4000, 10, 50_000);
            let mut inside = 0usize;
            let mut samples = Vec::new();
            let mut convergence = Vec::new();
            let conv_step = (n / 40).max(1);
            for i in 1..=n {
                let x = rng.next_f64();
                let y = rng.next_f64();
                let ok = x * x + y * y <= 1.0;
                if ok {
                    inside += 1;
                }
                if i <= 600 {
                    samples.push(json!({ "x": round4(x), "y": round4(y), "inside": ok }));
                }
                if i % conv_step == 0 || i == n {
                    convergence.push(json!({ "n": i, "pi": round6(4.0 * inside as f64 / i as f64) }));
                }
            }
            let pi_est = 4.0 * inside as f64 / n as f64;
            Ok(json!({
                "mode": "pi_circle",
                "trials": n,
                "inside_count": inside,
                "pi_estimate": round6(pi_est),
                "abs_error": round6((pi_est - PI).abs()),
                "convergence": convergence,
                "samples": samples
            }))
        }
    }
}

pub fn eval_f32_monte_carlo(p: &Value) -> Vec<f32> {
    let seed = get_usize(p, "seed", 42, 1, 10_000_000) as u64;
    let n = get_usize(p, "trials", 2000, 10, 8000);
    let mut rng = Xorshift64::new(seed);
    let mut out = Vec::with_capacity(n * 3);
    for _ in 0..n {
        let x = rng.next_f64();
        let y = rng.next_f64();
        let ok = if x * x + y * y <= 1.0 { 1.0f32 } else { 0.0f32 };
        out.extend_from_slice(&[x as f32, y as f32, ok]);
    }
    out
}

// ============================================================================
// Kernel 5: `math_linalg`
// ============================================================================

pub fn compute_linalg(p: &Value) -> Result<Value, String> {
    let mode = get_str(p, "mode", "matrix_2d");
    match mode {
        "vectors" => {
            let read_v3 = |key: &str, def: [f64; 3]| -> [f64; 3] {
                p.get(key)
                    .and_then(Value::as_array)
                    .map(|arr| {
                        [
                            arr.first()
                                .and_then(Value::as_f64)
                                .filter(|x| x.is_finite())
                                .unwrap_or(def[0])
                                .clamp(-1e6, 1e6),
                            arr.get(1)
                                .and_then(Value::as_f64)
                                .filter(|x| x.is_finite())
                                .unwrap_or(def[1])
                                .clamp(-1e6, 1e6),
                            arr.get(2)
                                .and_then(Value::as_f64)
                                .filter(|x| x.is_finite())
                                .unwrap_or(def[2])
                                .clamp(-1e6, 1e6),
                        ]
                    })
                    .unwrap_or(def)
            };
            let u = read_v3("u", [3.0, 2.0, 1.0]);
            let v = read_v3("v", [1.0, 4.0, -1.0]);
            let dot = v3_dot(u, v);
            let cross = v3_cross(u, v);
            let nu = v3_dot(u, u).sqrt();
            let nv = v3_dot(v, v).sqrt();
            let cos_a = if nu > 1e-12 && nv > 1e-12 {
                (dot / (nu * nv)).clamp(-1.0, 1.0)
            } else {
                1.0
            };
            let proj_scale = if nv > 1e-12 { dot / (nv * nv) } else { 0.0 };
            let proj = [v[0] * proj_scale, v[1] * proj_scale, v[2] * proj_scale];
            Ok(json!({
                "mode": "vectors",
                "u": u,
                "v": v,
                "sum": [round4(u[0] + v[0]), round4(u[1] + v[1]), round4(u[2] + v[2])],
                "diff": [round4(u[0] - v[0]), round4(u[1] - v[1]), round4(u[2] - v[2])],
                "dot": round6(dot),
                "cross": [round4(cross[0]), round4(cross[1]), round4(cross[2])],
                "norm_u": round6(nu),
                "norm_v": round6(nv),
                "angle_deg": round4(cos_a.acos().to_degrees()),
                "parallelogram_area": round6(v3_dot(cross, cross).sqrt()),
                "proj_u_on_v": [round4(proj[0]), round4(proj[1]), round4(proj[2])]
            }))
        }
        "solve" => {
            let a_raw = p
                .get("matrix")
                .and_then(Value::as_array)
                .ok_or("Thiếu trường 'matrix' (mảng 2 chiều NxN).")?;
            let b_raw = p
                .get("rhs")
                .and_then(Value::as_array)
                .ok_or("Thiếu trường 'rhs' (vector b).")?;
            let n = a_raw.len();
            if n == 0 || n > 8 || b_raw.len() != n {
                return Err("Hệ phương trình phải có kích thước 1..8 và khớp vector rhs.".to_string());
            }
            let mut a: Vec<Vec<f64>> = Vec::with_capacity(n);
            for row in a_raw {
                let r: Vec<f64> = row
                    .as_array()
                    .ok_or("Hàng ma trận không hợp lệ.")?
                    .iter()
                    .map(|v| {
                        v.as_f64()
                            .filter(|x| x.is_finite())
                            .unwrap_or(0.0)
                            .clamp(-1e6, 1e6)
                    })
                    .collect();
                if r.len() != n {
                    return Err("Ma trận phải là ma trận vuông NxN.".to_string());
                }
                a.push(r);
            }
            let mut b: Vec<f64> = b_raw
                .iter()
                .map(|v| {
                    v.as_f64()
                        .filter(|x| x.is_finite())
                        .unwrap_or(0.0)
                        .clamp(-1e6, 1e6)
                })
                .collect();
            let orig_a = a.clone();
            let orig_b = b.clone();
            if let Some(sol) = solve_linear_real(&mut a, &mut b) {
                let mut res_sq = 0.0;
                for i in 0..n {
                    let ax: f64 = orig_a[i].iter().zip(&sol).map(|(c, x)| c * x).sum();
                    res_sq += (ax - orig_b[i]).powi(2);
                }
                Ok(json!({
                    "mode": "solve",
                    "solvable": true,
                    "solution": sol.into_iter().map(round6).collect::<Vec<_>>(),
                    "residual_norm": round6(res_sq.sqrt())
                }))
            } else {
                Ok(json!({
                    "mode": "solve",
                    "solvable": false,
                    "solution": [],
                    "message": "Ma trận suy biến (det = 0), hệ vô nghiệm hoặc vô số nghiệm."
                }))
            }
        }
        "matrix_3d" => {
            let m = p
                .get("m")
                .and_then(Value::as_array)
                .map(|arr| {
                    let mut out = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0];
                    for (i, v) in arr.iter().take(9).enumerate() {
                        out[i] = v
                            .as_f64()
                            .filter(|x| x.is_finite())
                            .unwrap_or(out[i])
                            .clamp(-1e6, 1e6);
                    }
                    out
                })
                .unwrap_or([1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]);
            let det = m[0] * (m[4] * m[8] - m[5] * m[7])
                - m[1] * (m[3] * m[8] - m[5] * m[6])
                + m[2] * (m[3] * m[7] - m[4] * m[6]);
            let trace = m[0] + m[4] + m[8];
            let inverse = if det.abs() > 1e-10 {
                let inv_d = 1.0 / det;
                let inv = [
                    (m[4] * m[8] - m[5] * m[7]) * inv_d,
                    (m[2] * m[7] - m[1] * m[8]) * inv_d,
                    (m[1] * m[5] - m[2] * m[4]) * inv_d,
                    (m[5] * m[6] - m[3] * m[8]) * inv_d,
                    (m[0] * m[8] - m[2] * m[6]) * inv_d,
                    (m[2] * m[3] - m[0] * m[5]) * inv_d,
                    (m[3] * m[7] - m[4] * m[6]) * inv_d,
                    (m[1] * m[6] - m[0] * m[7]) * inv_d,
                    (m[0] * m[4] - m[1] * m[3]) * inv_d,
                ];
                Some(inv.into_iter().map(round6).collect::<Vec<_>>())
            } else {
                None
            };
            Ok(json!({
                "mode": "matrix_3d",
                "det": round6(det),
                "trace": round6(trace),
                "invertible": inverse.is_some(),
                "inverse": inverse,
                "basis": {
                    "e1": [round4(m[0]), round4(m[3]), round4(m[6])],
                    "e2": [round4(m[1]), round4(m[4]), round4(m[7])],
                    "e3": [round4(m[2]), round4(m[5]), round4(m[8])]
                }
            }))
        }
        _ => {
            // matrix_2d: [[a, b], [c, d]]
            let a = get_f64(p, "a", 1.5, -100.0, 100.0);
            let b = get_f64(p, "b", 0.5, -100.0, 100.0);
            let c = get_f64(p, "c", 0.0, -100.0, 100.0);
            let d = get_f64(p, "d", 1.0, -100.0, 100.0);
            let det = a * d - b * c;
            let trace = a + d;
            let disc = trace * trace - 4.0 * det;
            let eigenvalues = if disc >= 0.0 {
                let s = disc.sqrt();
                json!({
                    "real": true,
                    "values": [round6(0.5 * (trace + s)), round6(0.5 * (trace - s))]
                })
            } else {
                let im = (-disc).sqrt() * 0.5;
                json!({
                    "real": false,
                    "re": round6(0.5 * trace),
                    "im": round6(im)
                })
            };
            let inverse = if det.abs() > 1e-10 {
                Some([round6(d / det), round6(-b / det), round6(-c / det), round6(a / det)])
            } else {
                None
            };
            let square = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
            let transformed: Vec<Value> = square
                .iter()
                .map(|&[x, y]| json!([round4(a * x + b * y), round4(c * x + d * y)]))
                .collect();
            Ok(json!({
                "mode": "matrix_2d",
                "matrix": [a, b, c, d],
                "det": round6(det),
                "area_scale": round6(det.abs()),
                "trace": round6(trace),
                "invertible": inverse.is_some(),
                "inverse": inverse,
                "eigenvalues": eigenvalues,
                "transformed_unit_square": transformed
            }))
        }
    }
}

pub fn eval_f32_linalg(p: &Value) -> Vec<f32> {
    let a = get_f64(p, "a", 1.5, -100.0, 100.0);
    let b = get_f64(p, "b", 0.5, -100.0, 100.0);
    let c = get_f64(p, "c", 0.0, -100.0, 100.0);
    let d = get_f64(p, "d", 1.0, -100.0, 100.0);
    let n = get_usize(p, "grid", 9, 3, 21);
    let half = (n / 2) as i32;
    let mut out = Vec::with_capacity(n * n * 2);
    for iy in -half..=half {
        for ix in -half..=half {
            let x = f64::from(ix);
            let y = f64::from(iy);
            out.push((a * x + b * y) as f32);
            out.push((c * x + d * y) as f32);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn math_fn_2d_3d_roots_and_heightfield() {
        let r2 = compute_fn_2d_3d(&json!({
            "mode": "2d",
            "expr": "x^2 - 4",
            "x_min": -5.0,
            "x_max": 5.0,
            "samples": 200
        }))
        .unwrap();
        let roots: Vec<f64> = r2["roots"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_f64().unwrap())
            .collect();
        assert_eq!(roots.len(), 2);
        assert!((roots[0] + 2.0).abs() < 0.01);
        assert!((roots[1] - 2.0).abs() < 0.01);

        let f32_3d = eval_f32_fn_2d_3d(&json!({ "mode": "3d", "grid_x": 8, "grid_y": 8 }));
        assert_eq!(f32_3d.len(), 8 * 8 * 6);
    }

    #[test]
    fn math_solid_section_sphere_and_cube() {
        let sp = compute_solid_section(&json!({
            "solid": "sphere",
            "radius": 5.0,
            "plane_d": 3.0
        }))
        .unwrap();
        assert_eq!(sp["section_shape"], "circle");
        // Radius of slice = sqrt(25 - 9) = 4 -> Area = 16*pi
        assert!((sp["section_area"].as_f64().unwrap() - 16.0 * PI).abs() < 0.05);

        // Cube sliced horizontally at d=0 -> square of area size^2 = 9
        let cb = compute_solid_section(&json!({
            "solid": "cube",
            "size": 3.0,
            "tilt_deg": 0.0,
            "plane_d": 0.0
        }))
        .unwrap();
        assert_eq!(cb["section_shape"], "quadrilateral");
        assert!((cb["section_area"].as_f64().unwrap() - 9.0).abs() < 0.01);
    }

    #[test]
    fn math_calculus_exact_derivative_and_simpson() {
        // f(x) = x^3 -> f'(2) = 12, f''(2) = 12, integral_0^2 x^3 dx = 4.0
        let res = compute_calculus(&json!({
            "expr": "x^3",
            "x0": 2.0,
            "a_bound": 0.0,
            "b_bound": 2.0,
            "subintervals": 20
        }))
        .unwrap();
        assert!((res["f_prime_x0"].as_f64().unwrap() - 12.0).abs() < 1e-3);
        assert!((res["f_double_prime_x0"].as_f64().unwrap() - 12.0).abs() < 1e-2);
        assert!((res["integral"]["simpson"].as_f64().unwrap() - 4.0).abs() < 1e-4);
    }

    #[test]
    fn math_monte_carlo_and_linalg() {
        let mc = compute_monte_carlo(&json!({ "mode": "pi_circle", "trials": 10000, "seed": 7 })).unwrap();
        let pi_est = mc["pi_estimate"].as_f64().unwrap();
        assert!((pi_est - PI).abs() < 0.15);

        let la = compute_linalg(&json!({
            "mode": "solve",
            "matrix": [[2.0, 1.0], [1.0, 3.0]],
            "rhs": [5.0, 10.0]
        }))
        .unwrap();
        assert_eq!(la["solvable"], true);
        assert!((la["solution"][0].as_f64().unwrap() - 1.0).abs() < 1e-5);
        assert!((la["solution"][1].as_f64().unwrap() - 3.0).abs() < 1e-5);
    }
}
