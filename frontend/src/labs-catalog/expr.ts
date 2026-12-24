/**
 * Safe recursive-descent mathematical expression evaluator for lab readouts & live charts.
 * Zero `eval` / `new Function` — deterministic, pure, and fast enough for 60FPS charting.
 */

type Token =
  | { type: 'num'; val: number }
  | { type: 'id'; name: string }
  | { type: 'op'; op: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const FUNCS: Record<string, (...args: number[]) => number> = {
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(Math.max(-1, Math.min(1, x))),
  acos: (x) => Math.acos(Math.max(-1, Math.min(1, x))),
  atan: (x) => Math.atan(x),
  atan2: (y, x) => Math.atan2(y, x),
  sinh: (x) => Math.sinh(x),
  cosh: (x) => Math.cosh(x),
  tanh: (x) => Math.tanh(x),
  sqrt: (x) => (x < 0 ? NaN : Math.sqrt(x)),
  cbrt: (x) => Math.cbrt(x),
  abs: (x) => Math.abs(x),
  exp: (x) => Math.exp(x),
  ln: (x) => (x <= 0 ? NaN : Math.log(x)),
  log: (x) => (x <= 0 ? NaN : Math.log(x)),
  log10: (x) => (x <= 0 ? NaN : Math.log10(x)),
  log2: (x) => (x <= 0 ? NaN : Math.log2(x)),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  sign: (x) => Math.sign(x),
  pow: (a, b) => Math.pow(a, b),
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
  clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
  deg: (r) => (r * 180) / Math.PI,
  rad: (d) => (d * Math.PI) / 180,
  step: (x) => (x >= 0 ? 1 : 0),
};

const CONSTS: Record<string, number> = {
  pi: Math.PI,
  PI: Math.PI,
  e: Math.E,
  E: Math.E,
};

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch <= ' ') {
      i += 1;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < n && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      let j = i;
      while (j < n && ((src[j] >= '0' && src[j] <= '9') || src[j] === '.')) j += 1;
      if (j < n && (src[j] === 'e' || src[j] === 'E')) {
        let k = j + 1;
        if (k < n && (src[k] === '+' || src[k] === '-')) k += 1;
        if (k < n && src[k] >= '0' && src[k] <= '9') {
          while (k < n && src[k] >= '0' && src[k] <= '9') k += 1;
          j = k;
        }
      }
      tokens.push({ type: 'num', val: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let j = i + 1;
      while (
        j < n &&
        ((src[j] >= 'a' && src[j] <= 'z') ||
          (src[j] >= 'A' && src[j] <= 'Z') ||
          (src[j] >= '0' && src[j] <= '9') ||
          src[j] === '_')
      ) {
        j += 1;
      }
      tokens.push({ type: 'id', name: src.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === '*' && src[i + 1] === '*') {
      tokens.push({ type: 'op', op: '^' });
      i += 2;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '%') {
      tokens.push({ type: 'op', op: ch });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    i += 1;
  }
  return tokens;
}

const TOKEN_CACHE = new Map<string, Token[]>();

export function evalLabExpr(expr: string | number, vars: Record<string, number>): number {
  if (typeof expr === 'number') return expr;
  const trimmed = expr.trim();
  if (!trimmed) return NaN;

  let tokens = TOKEN_CACHE.get(trimmed);
  if (!tokens) {
    tokens = tokenize(trimmed);
    if (TOKEN_CACHE.size > 1500) TOKEN_CACHE.clear();
    TOKEN_CACHE.set(trimmed, tokens);
  }
  if (tokens.length === 0) return NaN;

  let pos = 0;

  function peek(): Token | undefined {
    return tokens![pos];
  }

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (true) {
      const tk = peek();
      if (tk && tk.type === 'op' && (tk.op === '+' || tk.op === '-')) {
        pos += 1;
        const right = parseMulDiv();
        left = tk.op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parseUnary();
    while (true) {
      const tk = peek();
      if (tk && tk.type === 'op' && (tk.op === '*' || tk.op === '/' || tk.op === '%')) {
        pos += 1;
        const right = parseUnary();
        if (tk.op === '*') left *= right;
        else if (tk.op === '/') left = Math.abs(right) < 1e-12 ? NaN : left / right;
        else left = Math.abs(right) < 1e-12 ? NaN : left % right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): number {
    const tk = peek();
    if (tk && tk.type === 'op' && (tk.op === '+' || tk.op === '-')) {
      pos += 1;
      const v = parseUnary();
      return tk.op === '-' ? -v : v;
    }
    return parsePow();
  }

  function parsePow(): number {
    const base = parsePrimary();
    const tk = peek();
    if (tk && tk.type === 'op' && tk.op === '^') {
      pos += 1;
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePrimary(): number {
    const tk = peek();
    if (!tk) return NaN;
    if (tk.type === 'num') {
      pos += 1;
      return tk.val;
    }
    if (tk.type === 'id') {
      pos += 1;
      const next = peek();
      if (next && next.type === 'lparen') {
        pos += 1;
        const args: number[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseAddSub());
          while (peek()?.type === 'comma') {
            pos += 1;
            args.push(parseAddSub());
          }
        }
        if (peek()?.type === 'rparen') pos += 1;
        const fn = FUNCS[tk.name] ?? FUNCS[tk.name.toLowerCase()];
        return fn ? fn(...args) : NaN;
      }
      if (tk.name in vars) return vars[tk.name];
      if (tk.name in CONSTS) return CONSTS[tk.name];
      return NaN;
    }
    if (tk.type === 'lparen') {
      pos += 1;
      const v = parseAddSub();
      if (peek()?.type === 'rparen') pos += 1;
      return v;
    }
    return NaN;
  }

  const out = parseAddSub();
  return Number.isFinite(out) ? out : NaN;
}

export function formatLabNumber(val: number, precision = 2): string {
  if (!Number.isFinite(val)) return '—';
  if (Math.abs(val) >= 1e5 || (Math.abs(val) > 0 && Math.abs(val) < 1e-3)) {
    return val.toExponential(Math.max(1, precision));
  }
  const rounded = Number(val.toFixed(precision));
  return Object.is(rounded, -0) ? '0' : rounded.toString();
}
