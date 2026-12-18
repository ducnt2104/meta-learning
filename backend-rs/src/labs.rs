use regex::Regex;
use std::sync::OnceLock;

/// Sanitizes AI-generated or template Virtual Lab HTML lightly for sandboxed iframe rendering:
/// removes external script/link/iframe/object/embed tags, meta refresh, and base hijacks.
pub fn sanitize_virtual_lab_html(raw: &str) -> String {
    static EXT_SCRIPT_RE: OnceLock<Regex> = OnceLock::new();
    static EXT_LINK_RE: OnceLock<Regex> = OnceLock::new();
    static DANGEROUS_TAG_RE: OnceLock<Regex> = OnceLock::new();
    static META_REFRESH_RE: OnceLock<Regex> = OnceLock::new();
    static BASE_TAG_RE: OnceLock<Regex> = OnceLock::new();
    static FETCH_RE: OnceLock<Regex> = OnceLock::new();

    let ext_script_re = EXT_SCRIPT_RE.get_or_init(|| {
        Regex::new(r#"(?is)<script\b[^>]*\bsrc\s*=\s*["']?[^"'\s>]+["']?[^>]*>.*?</script>"#)
            .expect("ext script regex")
    });
    let ext_link_re = EXT_LINK_RE.get_or_init(|| {
        Regex::new(r#"(?is)<link\b[^>]*\bhref\s*=\s*["']?\s*(?:https?:|//)[^"'>]*["']?[^>]*>"#)
            .expect("ext link regex")
    });
    let dangerous_tag_re = DANGEROUS_TAG_RE.get_or_init(|| {
        Regex::new(r#"(?is)<(iframe|object|embed|applet|frame|frameset)\b[^>]*>.*?</(iframe|object|embed|applet|frame|frameset)>|<(iframe|object|embed|applet|frame|frameset)\b[^>]*/?>"#)
            .expect("dangerous tag regex")
    });
    let meta_refresh_re = META_REFRESH_RE.get_or_init(|| {
        Regex::new(r#"(?is)<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>"#)
            .expect("meta refresh regex")
    });
    let base_tag_re = BASE_TAG_RE.get_or_init(|| {
        Regex::new(r#"(?is)<base\b[^>]*>"#).expect("base tag regex")
    });
    let fetch_re = FETCH_RE.get_or_init(|| {
        Regex::new(r#"(?i)\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\("#)
            .expect("network call regex")
    });

    let mut cleaned = strip_html_fences(raw);
    cleaned = ext_script_re.replace_all(&cleaned, "").to_string();
    cleaned = ext_link_re.replace_all(&cleaned, "").to_string();
    cleaned = dangerous_tag_re.replace_all(&cleaned, "").to_string();
    cleaned = meta_refresh_re.replace_all(&cleaned, "").to_string();
    cleaned = base_tag_re.replace_all(&cleaned, "").to_string();
    cleaned = fetch_re.replace_all(&cleaned, "void(/*blocked*/").to_string();

    if !cleaned.to_ascii_lowercase().contains("<html") {
        format!(
            r#"<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; padding: 14px; font-family: system-ui, -apple-system, sans-serif; background: #0b1120; color: #e2e8f0; }}
</style>
</head>
<body>
{cleaned}
</body>
</html>"#
        )
    } else {
        cleaned
    }
}

pub fn strip_html_fences(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("```html") {
        return rest.trim().strip_suffix("```").unwrap_or(rest).trim().to_string();
    }
    if let Some(rest) = trimmed.strip_prefix("```") {
        return rest.trim().strip_suffix("```").unwrap_or(rest).trim().to_string();
    }
    trimmed.to_string()
}

/// Deterministic curated interactive HTML5 Canvas templates when Gemini pool is empty/exhausted.
pub fn curated_virtual_lab(topic: &str, module_title: &str) -> String {
    let key = format!("{} {}", topic, module_title).to_ascii_lowercase();
    if key.contains("ôm") || key.contains("ohm") || key.contains("điện") || key.contains("mạch") || key.contains("circuit") {
        LAB_OHM_LAW.to_string()
    } else if key.contains("ném") || key.contains("parabol") && key.contains("vật") || key.contains("quỹ đạo") || key.contains("projectile") || key.contains("động học") || key.contains("chuyển động") {
        LAB_PROJECTILE.to_string()
    } else if key.contains("hóa") || key.contains("hoa") || key.contains("phản ứng") || key.contains("nồng độ") || key.contains("tốc độ") || key.contains("mol") || key.contains("chem") {
        LAB_CHEMICAL_RATE.to_string()
    } else if key.contains("bậc 2") || key.contains("bậc hai") || key.contains("parabol") || key.contains("hàm số") || key.contains("đồ thị") || key.contains("quadratic") || key.contains("toán") {
        LAB_QUADRATIC.to_string()
    } else {
        LAB_OHM_LAW.to_string()
    }
}

const LAB_OHM_LAW: &str = r#"<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Phòng thí nghiệm Định luật Ôm</title>
<style>
  * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  body { margin: 0; padding: 16px; background: #0f172a; color: #e2e8f0; }
  .card { max-width: 720px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 16px; }
  h2 { margin: 0 0 6px; font-size: 18px; color: #f8fafc; }
  .sub { margin: 0 0 12px; font-size: 13px; color: #94a3b8; }
  canvas { width: 100%; height: 240px; background: #0b1120; border-radius: 10px; border: 1px solid #334155; display: block; }
  .controls { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
  .ctrl { background: #0f172a; padding: 10px 12px; border-radius: 10px; border: 1px solid #334155; }
  label { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px; }
  input[type=range] { width: 100%; accent-color: #38bdf8; }
  .metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
  .m { background: #0f172a; padding: 10px; border-radius: 10px; text-align: center; border: 1px solid #334155; }
  .m .v { font-size: 18px; font-weight: 700; color: #38bdf8; }
  .m .k { font-size: 11px; color: #94a3b8; }
  @media (max-width: 520px) { .controls, .metrics { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<div class="card">
  <h2>Mô phỏng Định luật Ôm: I = U / R</h2>
  <p class="sub">Kéo thanh trượt điện áp U và điện trở R để quan sát độ sáng bóng đèn và tốc độ dòng electron.</p>
  <canvas id="c" width="680" height="240"></canvas>
  <div class="controls">
    <div class="ctrl">
      <label><span>Hiệu điện thế (U)</span><strong id="uVal">12 V</strong></label>
      <input id="u" type="range" min="0" max="24" step="0.5" value="12" />
    </div>
    <div class="ctrl">
      <label><span>Điện trở (R)</span><strong id="rVal">6 Ω</strong></label>
      <input id="r" type="range" min="1" max="24" step="0.5" value="6" />
    </div>
  </div>
  <div class="metrics">
    <div class="m"><div class="v" id="iOut">2.00 A</div><div class="k">Cường độ dòng điện (I)</div></div>
    <div class="m"><div class="v" id="pOut">24.0 W</div><div class="k">Công suất tiêu thụ (P = U·I)</div></div>
    <div class="m"><div class="v" id="sOut">Sáng rõ</div><div class="k">Trạng thái bóng đèn</div></div>
  </div>
</div>
<script>
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const uEl = document.getElementById('u');
const rEl = document.getElementById('r');
let offset = 0;

function draw() {
  const U = parseFloat(uEl.value);
  const R = parseFloat(rEl.value);
  const I = U / R;
  const P = U * I;

  document.getElementById('uVal').textContent = U.toFixed(1) + ' V';
  document.getElementById('rVal').textContent = R.toFixed(1) + ' Ω';
  document.getElementById('iOut').textContent = I.toFixed(2) + ' A';
  document.getElementById('pOut').textContent = P.toFixed(1) + ' W';
  document.getElementById('sOut').textContent = I < 0.2 ? 'Tắt' : I < 1.2 ? 'Sáng nhẹ' : I < 3.5 ? 'Sáng rõ' : 'Quá tải!';

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Wire loop
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 4;
  ctx.strokeRect(110, 48, 460, 144);

  // Glow behind bulb
  const glow = Math.min(1, P / 60);
  const bx = 340, by = 48;
  const grad = ctx.createRadialGradient(bx, by, 6, bx, by, 26 + glow * 58);
  grad.addColorStop(0, `rgba(250, 204, 21, ${0.15 + glow * 0.85})`);
  grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(bx, by, 26 + glow * 58, 0, Math.PI * 2);
  ctx.fill();

  // Bulb
  ctx.fillStyle = I < 0.2 ? '#334155' : (I > 3.5 ? '#f97316' : '#fde047');
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(bx, by, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 12px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText('ĐÈN', bx, by + 4);

  // Battery left
  ctx.fillStyle = '#0b1120';
  ctx.fillRect(92, 100, 36, 40);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(96, 112); ctx.lineTo(124, 112); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(103, 128); ctx.lineTo(117, 128); ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(U.toFixed(0) + 'V', 58, 124);

  // Resistor bottom
  ctx.fillStyle = '#0b1120';
  ctx.fillRect(290, 178, 100, 28);
  ctx.strokeStyle = '#a78bfa';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(290, 192);
  for (let i = 0; i < 6; i++) {
    ctx.lineTo(300 + i * 14, i % 2 === 0 ? 180 : 204);
  }
  ctx.lineTo(390, 192);
  ctx.stroke();
  ctx.fillStyle = '#c4b5fd';
  ctx.fillText('R = ' + R.toFixed(1) + 'Ω', 340, 224);

  // Moving electrons around loop
  offset = (offset + Math.min(8, I * 1.1)) % 1220;
  ctx.fillStyle = '#38bdf8';
  const perim = 2 * (460 + 144);
  for (let i = 0; i < 16; i++) {
    const d = (offset + (i * perim) / 16) % perim;
    let ex, ey;
    if (d < 460) { ex = 110 + d; ey = 48; }
    else if (d < 604) { ex = 570; ey = 48 + (d - 460); }
    else if (d < 1064) { ex = 570 - (d - 604); ey = 192; }
    else { ex = 110; ey = 192 - (d - 1064); }
    ctx.beginPath();
    ctx.arc(ex, ey, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  requestAnimationFrame(draw);
}
draw();
</script>
</body>
</html>"#;

const LAB_PROJECTILE: &str = r#"<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Phòng thí nghiệm Chuyển động ném xiên</title>
<style>
  * { box-sizing: border-box; font-family: system-ui, sans-serif; }
  body { margin: 0; padding: 16px; background: #0f172a; color: #e2e8f0; }
  .card { max-width: 720px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 16px; }
  h2 { margin: 0 0 6px; font-size: 18px; }
  .sub { margin: 0 0 12px; font-size: 13px; color: #94a3b8; }
  canvas { width: 100%; height: 240px; background: #0b1120; border-radius: 10px; border: 1px solid #334155; display: block; }
  .controls { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
  .ctrl { background: #0f172a; padding: 10px 12px; border-radius: 10px; border: 1px solid #334155; }
  label { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px; }
  input[type=range] { width: 100%; accent-color: #22d3ee; }
  button { margin-top: 10px; background: #0ea5e9; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
  .metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
  .m { background: #0f172a; padding: 10px; border-radius: 10px; text-align: center; border: 1px solid #334155; }
  .m .v { font-size: 17px; font-weight: 700; color: #22d3ee; }
  .m .k { font-size: 11px; color: #94a3b8; }
</style>
</head>
<body>
<div class="card">
  <h2>Mô phỏng Ném xiên (g = 9.81 m/s²)</h2>
  <p class="sub">Điều chỉnh vận tốc ban đầu v₀ và góc ném α để tìm tầm xa cực đại.</p>
  <canvas id="c" width="680" height="240"></canvas>
  <div class="controls">
    <div class="ctrl"><label><span>Vận tốc v₀</span><strong id="vVal">22 m/s</strong></label><input id="v" type="range" min="8" max="32" value="22" /></div>
    <div class="ctrl"><label><span>Góc ném α</span><strong id="aVal">45°</strong></label><input id="a" type="range" min="15" max="75" value="45" /></div>
  </div>
  <button id="btn">Phóng lại</button>
  <div class="metrics">
    <div class="m"><div class="v" id="range">0 m</div><div class="k">Tầm xa (L)</div></div>
    <div class="m"><div class="v" id="hmax">0 m</div><div class="k">Độ cao cực đại (H)</div></div>
    <div class="m"><div class="v" id="tflight">0 s</div><div class="k">Thời gian bay (T)</div></div>
  </div>
</div>
<script>
const c = document.getElementById('c'), ctx = c.getContext('2d');
const vEl = document.getElementById('v'), aEl = document.getElementById('a');
const g = 9.81;
let animT = 0;

function render() {
  const v0 = parseFloat(vEl.value), deg = parseFloat(aEl.value), rad = deg * Math.PI / 180;
  const vx = v0 * Math.cos(rad), vy = v0 * Math.sin(rad);
  const T = (2 * vy) / g, H = (vy * vy) / (2 * g), L = vx * T;
  document.getElementById('vVal').textContent = v0 + ' m/s';
  document.getElementById('aVal').textContent = deg + '°';
  document.getElementById('range').textContent = L.toFixed(1) + ' m';
  document.getElementById('hmax').textContent = H.toFixed(1) + ' m';
  document.getElementById('tflight').textContent = T.toFixed(2) + ' s';

  ctx.clearRect(0, 0, c.width, c.height);
  const ox = 40, oy = 210, scale = 5.6;
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(660, oy); ctx.moveTo(ox, oy); ctx.lineTo(ox, 16); ctx.stroke();

  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.5; ctx.setLineDash([5, 5]);
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const t = (T * i) / 80;
    const x = ox + vx * t * scale;
    const y = oy - (vy * t - 0.5 * g * t * t) * scale;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke(); ctx.setLineDash([]);

  const t = Math.min(T, animT);
  const px = ox + vx * t * scale;
  const py = oy - (vy * t - 0.5 * g * t * t) * scale;
  ctx.fillStyle = '#facc15';
  ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fill();

  if (animT < T) { animT += 0.04; }
  requestAnimationFrame(render);
}
document.getElementById('btn').onclick = () => { animT = 0; };
vEl.oninput = () => { animT = 0; };
aEl.oninput = () => { animT = 0; };
render();
</script>
</body>
</html>"#;

const LAB_QUADRATIC: &str = r#"<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Khám phá Parabol y = ax² + bx + c</title>
<style>
  * { box-sizing: border-box; font-family: system-ui, sans-serif; }
  body { margin: 0; padding: 16px; background: #0f172a; color: #e2e8f0; }
  .card { max-width: 720px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 16px; }
  h2 { margin: 0 0 6px; font-size: 18px; }
  .sub { margin: 0 0 12px; font-size: 13px; color: #94a3b8; }
  canvas { width: 100%; height: 260px; background: #0b1120; border-radius: 10px; border: 1px solid #334155; display: block; }
  .controls { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
  .ctrl { background: #0f172a; padding: 10px; border-radius: 10px; border: 1px solid #334155; }
  label { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px; }
  input[type=range] { width: 100%; accent-color: #818cf8; }
  .info { margin-top: 10px; font-size: 13px; color: #cbd5e1; background: #0f172a; padding: 10px; border-radius: 10px; border: 1px solid #334155; }
  @media (max-width: 520px) { .controls { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<div class="card">
  <h2>Đồ thị hàm số bậc hai: y = ax² + bx + c</h2>
  <p class="sub">Thay đổi hệ số a, b, c để quan sát bề lõm, đỉnh parabol và nghiệm thực.</p>
  <canvas id="c" width="680" height="260"></canvas>
  <div class="controls">
    <div class="ctrl"><label><span>a</span><strong id="av">1.0</strong></label><input id="a" type="range" min="-3" max="3" step="0.25" value="1" /></div>
    <div class="ctrl"><label><span>b</span><strong id="bv">0.0</strong></label><input id="b" type="range" min="-6" max="6" step="0.5" value="0" /></div>
    <div class="ctrl"><label><span>c</span><strong id="cv">-2.0</strong></label><input id="cIn" type="range" min="-5" max="5" step="0.5" value="-2" /></div>
  </div>
  <div class="info" id="info"></div>
</div>
<script>
const canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
const aEl = document.getElementById('a'), bEl = document.getElementById('b'), cEl = document.getElementById('cIn');
function draw() {
  let a = parseFloat(aEl.value), b = parseFloat(bEl.value), c = parseFloat(cEl.value);
  document.getElementById('av').textContent = a.toFixed(2);
  document.getElementById('bv').textContent = b.toFixed(1);
  document.getElementById('cv').textContent = c.toFixed(1);
  const w = canvas.width, h = canvas.height, cx = w / 2, cy = h / 2, s = 28;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1;
  for (let x = cx % s; x < w; x += s) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = cy % s; y < h; y += s) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

  ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.moveTo(cx, 0); ctx.lineTo(cx, h); ctx.stroke();

  ctx.strokeStyle = '#818cf8'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let px = 0; px <= w; px += 2) {
    const x = (px - cx) / s;
    const y = a * x * x + b * x + c;
    const py = cy - y * s;
    if (px === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();

  const info = document.getElementById('info');
  if (Math.abs(a) < 0.001) {
    info.textContent = `Khi a = 0, đồ thị là đường thẳng y = ${b}x + ${c}.`;
  } else {
    const xv = -b / (2 * a), yv = a * xv * xv + b * xv + c;
    const delta = b * b - 4 * a * c;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.arc(cx + xv * s, cy - yv * s, 6, 0, Math.PI * 2); ctx.fill();
    let roots = 'Vô nghiệm thực (Δ < 0)';
    if (delta >= 0) {
      const r1 = (-b - Math.sqrt(delta)) / (2 * a);
      const r2 = (-b + Math.sqrt(delta)) / (2 * a);
      ctx.fillStyle = '#facc15';
      [r1, r2].forEach(r => { ctx.beginPath(); ctx.arc(cx + r * s, cy, 5, 0, Math.PI * 2); ctx.fill(); });
      roots = `x₁ = ${r1.toFixed(2)}, x₂ = ${r2.toFixed(2)}`;
    }
    info.textContent = `Đỉnh I(${xv.toFixed(2)}; ${yv.toFixed(2)}) | Δ = ${delta.toFixed(2)} | ${roots}`;
  }
}
[aEl, bEl, cEl].forEach(el => el.oninput = draw);
draw();
</script>
</body>
</html>"#;

const LAB_CHEMICAL_RATE: &str = r#"<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Mô phỏng Tốc độ phản ứng hóa học</title>
<style>
  * { box-sizing: border-box; font-family: system-ui, sans-serif; }
  body { margin: 0; padding: 16px; background: #0f172a; color: #e2e8f0; }
  .card { max-width: 720px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 16px; }
  h2 { margin: 0 0 6px; font-size: 18px; }
  .sub { margin: 0 0 12px; font-size: 13px; color: #94a3b8; }
  canvas { width: 100%; height: 220px; background: #0b1120; border-radius: 10px; border: 1px solid #334155; display: block; }
  .controls { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
  .ctrl { background: #0f172a; padding: 10px 12px; border-radius: 10px; border: 1px solid #334155; }
  label { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px; }
  input[type=range] { width: 100%; accent-color: #34d399; }
  .info { margin-top: 10px; font-size: 13px; color: #cbd5e1; background: #0f172a; padding: 10px; border-radius: 10px; border: 1px solid #334155; }
</style>
</head>
<body>
<div class="card">
  <h2>Tốc độ phản ứng: A + B → C (Thuyết va chạm hiệu quả)</h2>
  <p class="sub">Tăng nồng độ hoặc nhiệt độ để thấy số phân tử sản phẩm C tăng nhanh rõ rệt.</p>
  <canvas id="c" width="680" height="220"></canvas>
  <div class="controls">
    <div class="ctrl"><label><span>Nồng độ ban đầu [A]</span><strong id="cVal">1.0 M</strong></label><input id="conc" type="range" min="0.4" max="2.5" step="0.1" value="1.0" /></div>
    <div class="ctrl"><label><span>Nhiệt độ (T)</span><strong id="tVal">30 °C</strong></label><input id="temp" type="range" min="10" max="80" step="5" value="30" /></div>
  </div>
  <div class="info" id="info"></div>
</div>
<script>
const c = document.getElementById('c'), ctx = c.getContext('2d');
const concEl = document.getElementById('conc'), tempEl = document.getElementById('temp');
function draw() {
  const c0 = parseFloat(concEl.value), T = parseFloat(tempEl.value);
  const k = 0.08 * Math.pow(2, (T - 20) / 15);
  document.getElementById('cVal').textContent = c0.toFixed(1) + ' M';
  document.getElementById('tVal').textContent = T + ' °C';
  ctx.clearRect(0, 0, c.width, c.height);

  const ox = 52, oy = 188, w = 590, h = 158;
  ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ox, 22); ctx.lineTo(ox, oy); ctx.lineTo(ox + w, oy); ctx.stroke();

  // Reactant A curve
  ctx.strokeStyle = '#f87171'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 100; i++) {
    const t = (i / 100) * 10;
    const val = c0 * Math.exp(-k * t);
    const x = ox + (i / 100) * w;
    const y = oy - (val / 2.6) * h;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Product C curve
  ctx.strokeStyle = '#34d399'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 100; i++) {
    const t = (i / 100) * 10;
    const val = c0 * (1 - Math.exp(-k * t));
    const x = ox + (i / 100) * w;
    const y = oy - (val / 2.6) * h;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.font = '12px system-ui';
  ctx.fillStyle = '#f87171'; ctx.fillText('— Chất phản ứng [A]', ox + 16, 36);
  ctx.fillStyle = '#34d399'; ctx.fillText('— Sản phẩm [C]', ox + 170, 36);
  const tHalf = Math.log(2) / k;
  document.getElementById('info').textContent = `Hằng số tốc độ k ≈ ${k.toFixed(3)} s⁻¹ | Thời gian bán phản ứng t½ ≈ ${tHalf.toFixed(2)} s.`;
}
concEl.oninput = draw;
tempEl.oninput = draw;
draw();
</script>
</body>
</html>"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_virtual_lab_html_strips_external_scripts_and_iframes() {
        let dirty = r#"<div>Lab</div><script src="https://evil.example/x.js"></script><iframe src="http://bad"></iframe><meta http-equiv="refresh" content="0;url=http://bad"><script>fetch("https://leak")</script>"#;
        let clean = sanitize_virtual_lab_html(dirty);
        assert!(!clean.contains("evil.example"));
        assert!(!clean.to_ascii_lowercase().contains("<iframe"));
        assert!(!clean.to_ascii_lowercase().contains("http-equiv"));
        assert!(!clean.contains("fetch("));
        assert!(clean.contains("<div>Lab</div>"));
        assert!(clean.to_ascii_lowercase().contains("<!doctype html>"));
    }

    #[test]
    fn curated_templates_cover_all_subjects() {
        assert!(curated_virtual_lab("Định luật Ôm", "Mạch điện").contains("I = U / R"));
        assert!(curated_virtual_lab("Chuyển động ném xiên", "").contains("Ném xiên"));
        assert!(curated_virtual_lab("Hàm số bậc 2", "Parabol").contains("ax² + bx + c"));
        assert!(curated_virtual_lab("Tốc độ phản ứng hóa học", "").contains("Thuyết va chạm"));
    }
}
