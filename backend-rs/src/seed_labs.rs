use crate::models::{now_iso, SharedLabItem};
use uuid::Uuid;

/// Folds Vietnamese diacritics (including đ/Đ -> d) to ASCII lowercase for search indexing.
pub fn normalize_vn(input: &str) -> String {
    input
        .chars()
        .map(|c| match c {
            'à' | 'á' | 'ạ' | 'ả' | 'ã' | 'â' | 'ầ' | 'ấ' | 'ậ' | 'ẩ' | 'ẫ' | 'ă' | 'ằ' | 'ắ'
            | 'ặ' | 'ẳ' | 'ẵ' | 'À' | 'Á' | 'Ạ' | 'Ả' | 'Ã' | 'Â' | 'Ầ' | 'Ấ' | 'Ậ' | 'Ẩ' | 'Ẫ'
            | 'Ă' | 'Ằ' | 'Ắ' | 'Ặ' | 'Ẳ' | 'Ẵ' => 'a',
            'è' | 'é' | 'ẹ' | 'ẻ' | 'ẽ' | 'ê' | 'ề' | 'ế' | 'ệ' | 'ể' | 'ễ' | 'È' | 'É' | 'Ẹ'
            | 'Ẻ' | 'Ẽ' | 'Ê' | 'Ề' | 'Ế' | 'Ệ' | 'Ể' | 'Ễ' => 'e',
            'ì' | 'í' | 'ị' | 'ỉ' | 'ĩ' | 'Ì' | 'Í' | 'Ị' | 'Ỉ' | 'Ĩ' => 'i',
            'ò' | 'ó' | 'ọ' | 'ỏ' | 'õ' | 'ô' | 'ồ' | 'ố' | 'ộ' | 'ổ' | 'ỗ' | 'ơ' | 'ờ' | 'ớ'
            | 'ợ' | 'ở' | 'ỡ' | 'Ò' | 'Ó' | 'Ọ' | 'Ỏ' | 'Õ' | 'Ô' | 'Ồ' | 'Ố' | 'Ộ' | 'Ổ' | 'Ỗ'
            | 'Ơ' | 'Ờ' | 'Ớ' | 'Ợ' | 'Ở' | 'Ỡ' => 'o',
            'ù' | 'ú' | 'ụ' | 'ủ' | 'ũ' | 'ư' | 'ừ' | 'ứ' | 'ự' | 'ử' | 'ữ' | 'Ù' | 'Ú' | 'Ụ'
            | 'Ủ' | 'Ũ' | 'Ư' | 'Ừ' | 'Ứ' | 'Ự' | 'Ử' | 'Ữ' => 'u',
            'ỳ' | 'ý' | 'ỵ' | 'ỷ' | 'ỹ' | 'Ỳ' | 'Ý' | 'Ỵ' | 'Ỷ' | 'Ỹ' => 'y',
            'đ' | 'Đ' => 'd',
            other => other.to_ascii_lowercase(),
        })
        .collect::<String>()
}

fn wrap_lab(title: &str, subtitle: &str, body_html: &str, script_js: &str) -> String {
    format!(
        r#"<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>{title}</title>
<style>
  * {{ box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }}
  html, body {{ margin: 0; padding: 0; background: #090e1a; color: #e2e8f0; min-height: 100%; }}
  .wrap {{ max-width: 860px; margin: 0 auto; padding: 14px; }}
  .card {{ background: #111827; border: 1px solid #263248; border-radius: 14px; padding: 14px; box-shadow: 0 10px 28px rgba(0,0,0,0.35); }}
  .head {{ display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }}
  h1 {{ margin: 0; font-size: 16px; color: #f8fafc; }}
  .sub {{ margin: 2px 0 0; font-size: 12px; color: #94a3b8; }}
  .stage {{ position: relative; width: 100%; background: #060a12; border: 1px solid #1e293b; border-radius: 10px; overflow: hidden; touch-action: none; }}
  canvas {{ display: block; width: 100%; height: 270px; }}
  .btns {{ display: flex; flex-wrap: wrap; gap: 6px; }}
  button {{ background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 8px; padding: 7px 12px; font-size: 12px; font-weight: 600; cursor: pointer; touch-action: manipulation; }}
  button.primary {{ background: #0284c7; border-color: #38bdf8; }}
  button.active {{ background: #4f46e5; border-color: #818cf8; }}
  button:hover {{ filter: brightness(1.12); }}
  .controls {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px; margin-top: 10px; }}
  .ctrl {{ background: #0b1220; border: 1px solid #1e293b; border-radius: 10px; padding: 9px 11px; }}
  .ctrl label {{ display: flex; justify-content: space-between; font-size: 12px; color: #cbd5e1; margin-bottom: 5px; }}
  input[type=range] {{ width: 100%; accent-color: #38bdf8; cursor: pointer; }}
  .metrics {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin-top: 10px; }}
  .m {{ background: #0b1220; border: 1px solid #1e293b; border-radius: 10px; padding: 8px; text-align: center; }}
  .m .v {{ font-size: 15px; font-weight: 700; color: #38bdf8; }}
  .m .k {{ font-size: 11px; color: #94a3b8; margin-top: 2px; }}
  @media (max-width: 520px) {{ canvas {{ height: 225px; }} .wrap {{ padding: 8px; }} .card {{ padding: 10px; }} }}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="head">
      <div><h1>{title}</h1><p class="sub">{subtitle}</p></div>
    </div>
    {body_html}
  </div>
</div>
<script>
function bindResponsiveCanvas(canvas, drawFn) {{
  const resize = () => {{
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width));
    const h = Math.max(190, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawFn(ctx, w, h);
  }};
  if (typeof ResizeObserver !== 'undefined') {{
    new ResizeObserver(resize).observe(canvas);
  }}
  window.addEventListener('resize', resize);
  return resize;
}}
{script_js}
</script>
</body>
</html>"#
    )
}

#[allow(clippy::too_many_arguments)]
fn make_lab(
    slug: &str,
    title: &str,
    subject: &str,
    grade: &str,
    description: &str,
    keywords: &[&str],
    html_content: String,
    usage_count: u64,
    upvotes: u64,
) -> SharedLabItem {
    let kw_vec: Vec<String> = keywords.iter().map(|s| (*s).to_string()).collect();
    let normalized = normalize_vn(&format!("{title} {subject} {grade} {description} {}", kw_vec.join(" ")));
    let now = now_iso();
    SharedLabItem {
        id: Uuid::new_v4().to_string(),
        slug: slug.to_string(),
        title: title.to_string(),
        subject: subject.to_string(),
        grade: grade.to_string(),
        description: description.to_string(),
        keywords: kw_vec,
        normalized_keywords: normalized,
        html_content,
        creator_id: None,
        creator_name: "MetaLearn AI Lab".to_string(),
        is_verified: true,
        usage_count,
        upvotes,
        upvoted_by: vec![],
        flag_count: 0,
        flags: vec![],
        created_at: now.clone(),
        updated_at: now,
    }
}

pub fn build_seed_labs() -> Vec<SharedLabItem> {
    vec![
        // 1. Ohm's Law & Series/Parallel circuits
        make_lab(
            "vat-li-11-dinh-luat-om",
            "Định luật Ôm & Mạch nối tiếp / song song",
            "Vật lí",
            "11",
            "Mô phỏng trực quan dòng electron, độ sáng bóng đèn và so sánh mạch nối tiếp với mạch song song.",
            &["định luật ôm", "ohm", "mạch điện", "nối tiếp", "song song", "cường độ dòng điện", "điện trở", "công suất"],
            wrap_lab(
                "Định luật Ôm & Mạch điện",
                "Chuyển chế độ Nối tiếp / Song song và điều chỉnh U, R₁, R₂ để quan sát cường độ dòng điện.",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="mSeries" class="active">Mắc nối tiếp</button>
  <button id="mParallel">Mắc song song</button>
  <button id="playBtn" class="primary">Tạm dừng</button>
  <button id="resetBtn">Đặt lại</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Điện áp U</span><strong id="uV">12 V</strong></label><input id="u" type="range" min="1" max="24" step="0.5" value="12"></div>
  <div class="ctrl"><label><span>Điện trở R₁</span><strong id="r1V">4 Ω</strong></label><input id="r1" type="range" min="1" max="20" step="0.5" value="4"></div>
  <div class="ctrl"><label><span>Điện trở R₂</span><strong id="r2V">6 Ω</strong></label><input id="r2" type="range" min="1" max="20" step="0.5" value="6"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="reqOut">10.0 Ω</div><div class="k">R tương đương</div></div>
  <div class="m"><div class="v" id="iOut">1.20 A</div><div class="k">Dòng điện chính I</div></div>
  <div class="m"><div class="v" id="pOut">14.4 W</div><div class="k">Công suất P = U·I</div></div>
  <div class="m"><div class="v" id="i12Out">1.20 / 1.20 A</div><div class="k">I₁ / I₂</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const uEl=document.getElementById('u'),r1El=document.getElementById('r1'),r2El=document.getElementById('r2');
let mode='series', running=true, phase=0, W=600, H=270, ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
document.getElementById('mSeries').onclick=(e)=>{mode='series';e.target.classList.add('active');document.getElementById('mParallel').classList.remove('active');};
document.getElementById('mParallel').onclick=(e)=>{mode='parallel';e.target.classList.add('active');document.getElementById('mSeries').classList.remove('active');};
document.getElementById('playBtn').onclick=(e)=>{running=!running;e.target.textContent=running?'Tạm dừng':'Chạy tiếp';};
document.getElementById('resetBtn').onclick=()=>{uEl.value=12;r1El.value=4;r2El.value=6;phase=0;};
function draw(){
  const U=+uEl.value, R1=+r1El.value, R2=+r2El.value;
  const Req = mode==='series' ? R1+R2 : (R1*R2)/(R1+R2);
  const I = U/Req, P = U*I;
  const I1 = mode==='series' ? I : U/R1;
  const I2 = mode==='series' ? I : U/R2;
  document.getElementById('uV').textContent=U.toFixed(1)+' V';
  document.getElementById('r1V').textContent=R1.toFixed(1)+' Ω';
  document.getElementById('r2V').textContent=R2.toFixed(1)+' Ω';
  document.getElementById('reqOut').textContent=Req.toFixed(2)+' Ω';
  document.getElementById('iOut').textContent=I.toFixed(2)+' A';
  document.getElementById('pOut').textContent=P.toFixed(1)+' W';
  document.getElementById('i12Out').textContent=`${I1.toFixed(2)} / ${I2.toFixed(2)} A`;
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const x0=W*0.14, x1=W*0.86, yTop=H*0.24, yBot=H*0.76, yMid=(yTop+yBot)/2;
  ctx.strokeStyle='#64748b'; ctx.lineWidth=3.5;
  ctx.strokeRect(x0,yTop,x1-x0,yBot-yTop);
  if(mode==='parallel'){ctx.beginPath();ctx.moveTo(W*0.32,yTop);ctx.lineTo(W*0.32,yMid);ctx.lineTo(W*0.68,yMid);ctx.lineTo(W*0.68,yTop);ctx.stroke();}
  // Battery
  ctx.fillStyle='#060a12'; ctx.fillRect(x0-16,yMid-18,32,36);
  ctx.strokeStyle='#38bdf8'; ctx.lineWidth=4; ctx.beginPath(); ctx.moveTo(x0-12,yMid-7); ctx.lineTo(x0+12,yMid-7); ctx.stroke();
  ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(x0-6,yMid+7); ctx.lineTo(x0+6,yMid+7); ctx.stroke();
  ctx.fillStyle='#38bdf8'; ctx.font='bold 12px system-ui'; ctx.textAlign='right'; ctx.fillText(U+'V',x0-18,yMid+4);
  // Glow bulbs representing R1, R2
  const drawBulb=(bx,by,label,pw)=>{
    const glow=Math.min(1,pw/28);
    const g=ctx.createRadialGradient(bx,by,4,bx,by,18+glow*32);
    g.addColorStop(0,`rgba(250,204,21,${0.18+glow*0.8})`); g.addColorStop(1,'rgba(250,204,21,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(bx,by,18+glow*32,0,Math.PI*2); ctx.fill();
    ctx.fillStyle=glow<0.08?'#334155':'#fde047'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(bx,by,16,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#0f172a'; ctx.textAlign='center'; ctx.font='bold 11px system-ui'; ctx.fillText(label,bx,by+4);
  };
  if(mode==='series'){drawBulb(W*0.38,yTop,'R₁',I1*I1*R1);drawBulb(W*0.64,yTop,'R₂',I2*I2*R2);}
  else{drawBulb(W*0.5,yTop,'R₁',I1*I1*R1);drawBulb(W*0.5,yMid,'R₂',I2*I2*R2);}
  // Moving electrons
  const perim=2*((x1-x0)+(yBot-yTop));
  ctx.fillStyle='#38bdf8';
  for(let k=0;k<18;k++){
    const d=(phase+k*perim/18)%perim; let ex,ey;
    const w=x1-x0, h=yBot-yTop;
    if(d<w){ex=x0+d;ey=yTop;} else if(d<w+h){ex=x1;ey=yTop+(d-w);} else if(d<2*w+h){ex=x1-(d-w-h);ey=yBot;} else {ex=x0;ey=yBot-(d-2*w-h);}
    ctx.beginPath(); ctx.arc(ex,ey,3.2,0,Math.PI*2); ctx.fill();
  }
}
function loop(){if(running){const U=+uEl.value,R1=+r1El.value,R2=+r2El.value;const Req=mode==='series'?R1+R2:(R1*R2)/(R1+R2);phase+=(U/Req)*1.4;}draw();requestAnimationFrame(loop);}
resize(); loop();"#,
            ),
            142,
            38,
        ),
        // 2. Projectile Motion
        make_lab(
            "vat-li-10-nem-xien",
            "Chuyển động ném xiên",
            "Vật lí",
            "10",
            "Khám phá quỹ đạo parabol của vật ném xiên, so sánh tầm xa L và độ cao cực đại H theo góc α.",
            &["ném xiên", "quỹ đạo parabol", "vận tốc", "tầm xa", "góc ném", "gia tốc trọng trường"],
            wrap_lab(
                "Mô phỏng Chuyển động ném xiên",
                "Điều chỉnh vận tốc ban đầu v₀, góc ném α và trọng trường g.",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="playBtn" class="primary">Phóng lại</button>
  <button id="pauseBtn">Tạm dừng</button>
  <button id="resetBtn">Đặt lại</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Vận tốc v₀</span><strong id="vV">22 m/s</strong></label><input id="v0" type="range" min="8" max="32" value="22"></div>
  <div class="ctrl"><label><span>Góc ném α</span><strong id="aV">45°</strong></label><input id="ang" type="range" min="10" max="80" value="45"></div>
  <div class="ctrl"><label><span>Trọng trường g</span><strong id="gV">9.8 m/s²</strong></label><input id="g" type="range" min="1.6" max="15" step="0.2" value="9.8"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="lOut">0 m</div><div class="k">Tầm xa (L)</div></div>
  <div class="m"><div class="v" id="hOut">0 m</div><div class="k">Độ cao cực đại (H)</div></div>
  <div class="m"><div class="v" id="tOut">0 s</div><div class="k">Thời gian bay (T)</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const vEl=document.getElementById('v0'),aEl=document.getElementById('ang'),gEl=document.getElementById('g');
let t=0,running=true,W=600,H=270,ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
document.getElementById('playBtn').onclick=()=>{t=0;running=true;document.getElementById('pauseBtn').textContent='Tạm dừng';};
document.getElementById('pauseBtn').onclick=(e)=>{running=!running;e.target.textContent=running?'Tạm dừng':'Tiếp tục';};
document.getElementById('resetBtn').onclick=()=>{vEl.value=22;aEl.value=45;gEl.value=9.8;t=0;running=true;};
[vEl,aEl,gEl].forEach(el=>el.oninput=()=>{t=0;});
function draw(){
  const v0=+vEl.value,deg=+aEl.value,g=+gEl.value,rad=deg*Math.PI/180;
  const vx=v0*Math.cos(rad),vy=v0*Math.sin(rad),T=(2*vy)/g,Hmax=(vy*vy)/(2*g),L=vx*T;
  document.getElementById('vV').textContent=v0+' m/s';
  document.getElementById('aV').textContent=deg+'°';
  document.getElementById('gV').textContent=g.toFixed(1)+' m/s²';
  document.getElementById('lOut').textContent=L.toFixed(1)+' m';
  document.getElementById('hOut').textContent=Hmax.toFixed(1)+' m';
  document.getElementById('tOut').textContent=T.toFixed(2)+' s';
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const ox=38, oy=H-30, sx=(W-66)/Math.max(100,L*1.08), sy=(H-56)/Math.max(38,Hmax*1.2);
  const s=Math.min(sx,sy);
  ctx.strokeStyle='#334155'; ctx.lineWidth=1.5;
  ctx.beginPath(); ctx.moveTo(ox,oy); ctx.lineTo(W-16,oy); ctx.moveTo(ox,oy); ctx.lineTo(ox,18); ctx.stroke();
  ctx.strokeStyle='#38bdf8'; ctx.lineWidth=2.5; ctx.setLineDash([5,5]);
  ctx.beginPath();
  for(let i=0;i<=80;i++){const ti=T*i/80;const x=ox+vx*ti*s,y=oy-(vy*ti-0.5*g*ti*ti)*s;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
  ctx.stroke(); ctx.setLineDash([]);
  const tc=Math.min(t,T), px=ox+vx*tc*s, py=oy-(vy*tc-0.5*g*tc*tc)*s;
  ctx.fillStyle='#facc15'; ctx.beginPath(); ctx.arc(px,py,8,0,Math.PI*2); ctx.fill();
  // Velocity vector
  const cvy=vy-g*tc; ctx.strokeStyle='#34d399'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(px+vx*1.4,py-cvy*1.4); ctx.stroke();
}
function loop(){const v0=+vEl.value,rad=+aEl.value*Math.PI/180,T=(2*v0*Math.sin(rad))/(+gEl.value);if(running && t<T){t+=0.04;}draw();requestAnimationFrame(loop);}
resize(); loop();"#,
            ),
            118,
            31,
        ),
        // 3. Simple Pendulum
        make_lab(
            "vat-li-12-con-lac-don",
            "Con lắc đơn & Bảo toàn cơ năng",
            "Vật lí",
            "12",
            "Quan sát dao động điều hòa, chu kỳ T = 2π√(l/g) và biểu đồ thế năng – động năng thời gian thực.",
            &["con lắc đơn", "dao động điều hòa", "chu kỳ", "tần số", "cơ năng", "động năng", "thế năng"],
            wrap_lab(
                "Mô phỏng Con lắc đơn",
                "Thay đổi chiều dài dây l, biên độ góc θ₀ và trọng trường g (hỗ trợ kéo trực tiếp con lắc).",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="playBtn" class="primary">Tạm dừng</button>
  <button id="resetBtn">Đặt lại</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Chiều dài l</span><strong id="lV">1.2 m</strong></label><input id="len" type="range" min="0.4" max="2.5" step="0.1" value="1.2"></div>
  <div class="ctrl"><label><span>Biên độ góc θ₀</span><strong id="aV">30°</strong></label><input id="amp" type="range" min="5" max="60" value="30"></div>
  <div class="ctrl"><label><span>Trọng trường g</span><strong id="gV">9.8 m/s²</strong></label><input id="grav" type="range" min="1.6" max="15" step="0.2" value="9.8"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="tOut">2.20 s</div><div class="k">Chu kỳ T</div></div>
  <div class="m"><div class="v" id="keOut">0%</div><div class="k">Động năng (Wđ)</div></div>
  <div class="m"><div class="v" id="peOut">100%</div><div class="k">Thế năng (Wt)</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const lenEl=document.getElementById('len'),ampEl=document.getElementById('amp'),gEl=document.getElementById('grav');
let theta=0.52,omega=0,running=true,drag=false,W=600,H=270,ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
document.getElementById('playBtn').onclick=(e)=>{running=!running;e.target.textContent=running?'Tạm dừng':'Chạy tiếp';};
document.getElementById('resetBtn').onclick=()=>{lenEl.value=1.2;ampEl.value=30;gEl.value=9.8;theta=30*Math.PI/180;omega=0;running=true;};
ampEl.oninput=()=>{theta=+ampEl.value*Math.PI/180;omega=0;};
c.addEventListener('pointerdown',(e)=>{drag=true;c.setPointerCapture(e.pointerId);updateDrag(e);});
c.addEventListener('pointermove',(e)=>{if(drag)updateDrag(e);});
c.addEventListener('pointerup',()=>{drag=false;omega=0;});
function updateDrag(e){const r=c.getBoundingClientRect();const px=e.clientX-r.left,py=e.clientY-r.top;const ox=W*0.38,oy=34;theta=Math.max(-1.2,Math.min(1.2,Math.atan2(px-ox,py-oy)));}
function draw(){
  const l=+lenEl.value,g=+gEl.value,T=2*Math.PI*Math.sqrt(l/g);
  document.getElementById('lV').textContent=l.toFixed(1)+' m';
  document.getElementById('aV').textContent=(+ampEl.value)+'°';
  document.getElementById('gV').textContent=g.toFixed(1)+' m/s²';
  document.getElementById('tOut').textContent=T.toFixed(2)+' s';
  const E_max=Math.max(0.001,g*l*(1-Math.cos(+ampEl.value*Math.PI/180)));
  const pe=Math.max(0,Math.min(1,(g*l*(1-Math.cos(theta)))/E_max));
  const ke=Math.max(0,1-pe);
  document.getElementById('keOut').textContent=Math.round(ke*100)+'%';
  document.getElementById('peOut').textContent=Math.round(pe*100)+'%';
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const ox=W*0.38,oy=34,pixL=Math.min(H-75,68*l+30);
  const bx=ox+pixL*Math.sin(theta),by=oy+pixL*Math.cos(theta);
  ctx.strokeStyle='#475569'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(ox-44,oy); ctx.lineTo(ox+44,oy); ctx.stroke();
  ctx.strokeStyle='#38bdf8'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.moveTo(ox,oy); ctx.lineTo(bx,by); ctx.stroke();
  ctx.fillStyle='#facc15'; ctx.beginPath(); ctx.arc(bx,by,15,0,Math.PI*2); ctx.fill();
  // Energy bars
  const rx=W*0.72,bw=34,bh=H-88;
  ctx.fillStyle='#1e293b'; ctx.fillRect(rx,42,bw,bh); ctx.fillRect(rx+50,42,bw,bh);
  ctx.fillStyle='#34d399'; ctx.fillRect(rx,42+bh*(1-ke),bw,bh*ke);
  ctx.fillStyle='#f97316'; ctx.fillRect(rx+50,42+bh*(1-pe),bw,bh*pe);
  ctx.fillStyle='#cbd5e1'; ctx.font='11px system-ui'; ctx.textAlign='center';
  ctx.fillText('Wđ',rx+bw/2,H-28); ctx.fillText('Wt',rx+50+bw/2,H-28);
}
function loop(){
  if(running && !drag){const l=+lenEl.value,g=+gEl.value,dt=0.025;const alpha=-(g/l)*Math.sin(theta);omega+=alpha*dt;theta+=omega*dt;}
  draw(); requestAnimationFrame(loop);
}
resize(); loop();"#,
            ),
            96,
            27,
        ),
        // 4. Wave Interference
        make_lab(
            "vat-li-11-song-co-giao-thoa",
            "Sóng cơ & Giao thoa hai nguồn",
            "Vật lí",
            "11",
            "Mô phỏng trực quan vân cực đại – cực tiểu giao thoa từ hai nguồn sóng kết hợp S₁, S₂.",
            &["sóng cơ", "giao thoa sóng", "bước sóng", "tần số", "cực đại", "cực tiểu", "hai nguồn"],
            wrap_lab(
                "Mô phỏng Giao thoa sóng cơ",
                "Thay đổi khoảng cách hai nguồn d và bước sóng λ để quan sát hình ảnh giao thoa.",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="playBtn" class="primary">Tạm dừng</button>
  <button id="resetBtn">Đặt lại</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Bước sóng λ</span><strong id="lamV">36 px</strong></label><input id="lam" type="range" min="18" max="64" value="36"></div>
  <div class="ctrl"><label><span>Khoảng cách d</span><strong id="dV">140 px</strong></label><input id="dist" type="range" min="40" max="240" value="140"></div>
  <div class="ctrl"><label><span>Lệch pha Δφ</span><strong id="pV">0°</strong></label><input id="phi" type="range" min="0" max="180" step="15" value="0"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="nMax">7</div><div class="k">Số vân cực đại</div></div>
  <div class="m"><div class="v" id="ratio">3.89</div><div class="k">Tỉ số d / λ</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const lamEl=document.getElementById('lam'),dEl=document.getElementById('dist'),phiEl=document.getElementById('phi');
let t=0,running=true,W=600,H=270,ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
document.getElementById('playBtn').onclick=(e)=>{running=!running;e.target.textContent=running?'Tạm dừng':'Tiếp tục';};
document.getElementById('resetBtn').onclick=()=>{lamEl.value=36;dEl.value=140;phiEl.value=0;t=0;};
function draw(){
  const lam=+lamEl.value,d=+dEl.value,phi=+phiEl.value*Math.PI/180;
  document.getElementById('lamV').textContent=lam+' px';
  document.getElementById('dV').textContent=d+' px';
  document.getElementById('pV').textContent=(+phiEl.value)+'°';
  document.getElementById('ratio').textContent=(d/lam).toFixed(2);
  document.getElementById('nMax').textContent=Math.max(1,2*Math.floor(d/lam)+1);
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const step=6, s1x=W/2-d/2, s2x=W/2+d/2, sy=H/2;
  const k=(2*Math.PI)/lam;
  for(let y=0;y<H;y+=step){
    for(let x=0;x<W;x+=step){
      const r1=Math.hypot(x-s1x,y-sy), r2=Math.hypot(x-s2x,y-sy);
      const a=Math.sin(k*r1-t)+Math.sin(k*r2-t+phi);
      const norm=(a+2)/4;
      const r=Math.round(12+norm*44), g=Math.round(28+norm*165), b=Math.round(62+norm*190);
      ctx.fillStyle=`rgb(${r},${g},${b})`; ctx.fillRect(x,y,step,step);
    }
  }
  [s1x,s2x].forEach((sx,i)=>{ctx.fillStyle='#facc15';ctx.beginPath();ctx.arc(sx,sy,7,0,Math.PI*2);ctx.fill();ctx.fillStyle='#0f172a';ctx.font='bold 9px system-ui';ctx.textAlign='center';ctx.fillText('S'+(i+1),sx,sy+3);});
}
function loop(){if(running){t+=0.14;}draw();requestAnimationFrame(loop);}
resize(); loop();"#,
            ),
            88,
            24,
        ),
        // 5. Quadratic Parabola
        make_lab(
            "toan-10-parabol",
            "Đồ thị hàm số bậc hai: Parabol y = ax² + bx + c",
            "Toán học",
            "10",
            "Trực quan hóa bề lõm, đỉnh I(-b/2a; -Δ/4a), trục đối xứng và nghiệm thực theo biệt thức Δ.",
            &["parabol", "hàm số bậc hai", "bậc 2", "delta", "đỉnh parabol", "nghiệm thực", "đồ thị"],
            wrap_lab(
                "Khám phá Parabol y = ax² + bx + c",
                "Thay đổi hệ số a, b, c để quan sát nghiệm thực và trục đối xứng.",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="resetBtn" class="primary">Đặt lại (x² - 2)</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Hệ số a</span><strong id="aV">1.00</strong></label><input id="a" type="range" min="-3" max="3" step="0.25" value="1"></div>
  <div class="ctrl"><label><span>Hệ số b</span><strong id="bV">0.0</strong></label><input id="b" type="range" min="-6" max="6" step="0.5" value="0"></div>
  <div class="ctrl"><label><span>Hệ số c</span><strong id="cV">-2.0</strong></label><input id="cc" type="range" min="-5" max="5" step="0.5" value="-2"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="vOut">I(0; -2)</div><div class="k">Tọa độ đỉnh</div></div>
  <div class="m"><div class="v" id="dOut">8.00</div><div class="k">Biệt thức Δ</div></div>
  <div class="m"><div class="v" id="rOut">-1.41; 1.41</div><div class="k">Nghiệm thực</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const aEl=document.getElementById('a'),bEl=document.getElementById('b'),cEl=document.getElementById('cc');
let W=600,H=270,ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
document.getElementById('resetBtn').onclick=()=>{aEl.value=1;bEl.value=0;cEl.value=-2;draw();};
[aEl,bEl,cEl].forEach(el=>el.oninput=draw);
function draw(){
  const a=+aEl.value,b=+bEl.value,cc=+cEl.value;
  document.getElementById('aV').textContent=a.toFixed(2);
  document.getElementById('bV').textContent=b.toFixed(1);
  document.getElementById('cV').textContent=cc.toFixed(1);
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const cx=W/2,cy=H/2,s=28;
  ctx.strokeStyle='#172033'; ctx.lineWidth=1;
  for(let x=cx%s;x<W;x+=s){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
  for(let y=cy%s;y<H;y+=s){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
  ctx.strokeStyle='#64748b'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(0,cy); ctx.lineTo(W,cy); ctx.moveTo(cx,0); ctx.lineTo(cx,H); ctx.stroke();
  ctx.strokeStyle='#818cf8'; ctx.lineWidth=3; ctx.beginPath();
  for(let px=0;px<=W;px+=2){const x=(px-cx)/s,y=a*x*x+b*x+cc,py=cy-y*s;if(px===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}
  ctx.stroke();
  if(Math.abs(a)<0.01){document.getElementById('vOut').textContent='Đường thẳng';document.getElementById('dOut').textContent='—';document.getElementById('rOut').textContent=Math.abs(b)>0.01?(-cc/b).toFixed(2):'—';return;}
  const xv=-b/(2*a),yv=a*xv*xv+b*xv+cc,delta=b*b-4*a*cc;
  ctx.strokeStyle='rgba(56,189,248,0.4)';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(cx+xv*s,0);ctx.lineTo(cx+xv*s,H);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle='#38bdf8';ctx.beginPath();ctx.arc(cx+xv*s,cy-yv*s,6,0,Math.PI*2);ctx.fill();
  document.getElementById('vOut').textContent=`(${xv.toFixed(1)}; ${yv.toFixed(1)})`;
  document.getElementById('dOut').textContent=delta.toFixed(2);
  if(delta>=0){const r1=(-b-Math.sqrt(delta))/(2*a),r2=(-b+Math.sqrt(delta))/(2*a);ctx.fillStyle='#facc15';[r1,r2].forEach(r=>{ctx.beginPath();ctx.arc(cx+r*s,cy,5,0,Math.PI*2);ctx.fill();});document.getElementById('rOut').textContent=`${r1.toFixed(2)}; ${r2.toFixed(2)}`;}
  else{document.getElementById('rOut').textContent='Vô nghiệm';}
}
resize();"#,
            ),
            135,
            42,
        ),
        // 6. Unit Circle Trigonometry
        make_lab(
            "toan-11-vong-tron-luong-giac",
            "Vòng tròn lượng giác (sin, cos, tan, cot)",
            "Toán học",
            "11",
            "Kéo trực tiếp điểm M trên đường tròn đơn vị hoặc kéo thanh trượt góc để xem sin, cos, tan, cot tức thì.",
            &["lượng giác", "vòng tròn lượng giác", "sin", "cos", "tan", "cot", "radian", "độ"],
            wrap_lab(
                "Vòng tròn lượng giác tương tác",
                "Kéo điểm M trên đường tròn hoặc dùng thanh trượt góc α.",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="playBtn" class="primary">Tự quay</button>
  <button id="resetBtn">Đặt lại 45°</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Góc α</span><strong id="angV">45° (0.79 rad)</strong></label><input id="ang" type="range" min="0" max="360" value="45"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="sinOut" style="color:#f87171">0.707</div><div class="k">sin(α)</div></div>
  <div class="m"><div class="v" id="cosOut" style="color:#34d399">0.707</div><div class="k">cos(α)</div></div>
  <div class="m"><div class="v" id="tanOut" style="color:#facc15">1.000</div><div class="k">tan(α)</div></div>
  <div class="m"><div class="v" id="cotOut" style="color:#c084fc">1.000</div><div class="k">cot(α)</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const angEl=document.getElementById('ang');
let deg=45,auto=false,drag=false,W=600,H=270,ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
document.getElementById('playBtn').onclick=(e)=>{auto=!auto;e.target.textContent=auto?'Dừng quay':'Tự quay';};
document.getElementById('resetBtn').onclick=()=>{deg=45;angEl.value=45;auto=false;document.getElementById('playBtn').textContent='Tự quay';draw();};
angEl.oninput=()=>{deg=+angEl.value;draw();};
c.addEventListener('pointerdown',(e)=>{drag=true;c.setPointerCapture(e.pointerId);pick(e);});
c.addEventListener('pointermove',(e)=>{if(drag)pick(e);});
c.addEventListener('pointerup',()=>{drag=false;});
function pick(e){const r=c.getBoundingClientRect();const x=e.clientX-r.left-W/2,y=H/2-(e.clientY-r.top);let d=Math.atan2(y,x)*180/Math.PI;if(d<0)d+=360;deg=Math.round(d);angEl.value=deg;draw();}
function draw(){
  const rad=deg*Math.PI/180,sv=Math.sin(rad),cv=Math.cos(rad);
  document.getElementById('angV').textContent=`${deg}° (${rad.toFixed(2)} rad)`;
  document.getElementById('sinOut').textContent=sv.toFixed(3);
  document.getElementById('cosOut').textContent=cv.toFixed(3);
  document.getElementById('tanOut').textContent=Math.abs(cv)<0.005?'Không xác định':(sv/cv).toFixed(3);
  document.getElementById('cotOut').textContent=Math.abs(sv)<0.005?'Không xác định':(cv/sv).toFixed(3);
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const cx=W/2,cy=H/2,R=Math.min(W,H)*0.36;
  ctx.strokeStyle='#334155';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(cx-R-36,cy);ctx.lineTo(cx+R+36,cy);ctx.moveTo(cx,cy-R-26);ctx.lineTo(cx,cy+R+26);ctx.stroke();
  ctx.strokeStyle='#64748b';ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.stroke();
  const mx=cx+cv*R,my=cy-sv*R;
  ctx.strokeStyle='#34d399';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(mx,cy);ctx.stroke();
  ctx.strokeStyle='#f87171';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(mx,cy);ctx.lineTo(mx,my);ctx.stroke();
  ctx.strokeStyle='#38bdf8';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(mx,my);ctx.stroke();
  ctx.fillStyle='#facc15';ctx.beginPath();ctx.arc(mx,my,8,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#f8fafc';ctx.font='bold 12px system-ui';ctx.fillText('M',mx+12,my-8);
}
function loop(){if(auto && !drag){deg=(deg+0.8)%360;angEl.value=Math.round(deg);draw();}requestAnimationFrame(loop);}
resize(); loop();"#,
            ),
            121,
            35,
        ),
        // 7. Chemical Reaction Rate & Collisions
        make_lab(
            "hoa-10-toc-do-phan-ung",
            "Tốc độ phản ứng & Va chạm phân tử",
            "Hóa học",
            "10",
            "Quan sát chuyển động va chạm giữa phân tử chất phản ứng A và B khi thay đổi nhiệt độ và nồng độ.",
            &["tốc độ phản ứng", "hóa học", "va chạm hiệu quả", "nhiệt độ", "nồng độ", "chất xúc tác"],
            wrap_lab(
                "Tốc độ phản ứng (Thuyết va chạm)",
                "Tăng nhiệt độ hoặc số phân tử để thấy số sản phẩm tạo thành tăng theo thời gian.",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="playBtn" class="primary">Tạm dừng</button>
  <button id="resetBtn">Phản ứng lại</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Nhiệt độ T</span><strong id="tV">40 °C</strong></label><input id="temp" type="range" min="10" max="100" step="5" value="40"></div>
  <div class="ctrl"><label><span>Nồng độ [A]</span><strong id="nV">24 phân tử</strong></label><input id="num" type="range" min="10" max="44" step="2" value="24"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="aOut" style="color:#38bdf8">24</div><div class="k">Chất A còn lại</div></div>
  <div class="m"><div class="v" id="cOut" style="color:#34d399">0</div><div class="k">Sản phẩm C tạo thành</div></div>
  <div class="m"><div class="v" id="kOut">1.0x</div><div class="k">Tốc độ tương đối</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const tempEl=document.getElementById('temp'),numEl=document.getElementById('num');
let parts=[],running=true,W=600,H=270,ctxRef=c.getContext('2d');
function spawn(){parts=[];const n=+numEl.value;for(let i=0;i<n;i++){parts.push({x:20+Math.random()*(W-40),y:20+Math.random()*(H-40),vx:(Math.random()-0.5)*3,vy:(Math.random()-0.5)*3,kind:i%2===0?'A':'B'});}}
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;if(!parts.length)spawn();draw();});
document.getElementById('playBtn').onclick=(e)=>{running=!running;e.target.textContent=running?'Tạm dừng':'Tiếp tục';};
document.getElementById('resetBtn').onclick=spawn;
numEl.oninput=spawn;
function draw(){
  const T=+tempEl.value,spd=0.45+T/35;
  document.getElementById('tV').textContent=T+' °C';
  document.getElementById('nV').textContent=numEl.value+' phân tử';
  document.getElementById('kOut').textContent=spd.toFixed(2)+'x';
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  let aCnt=0,cCnt=0;
  for(const p of parts){
    if(p.kind==='A'||p.kind==='B')aCnt++; else cCnt++;
    ctx.fillStyle=p.kind==='A'?'#38bdf8':p.kind==='B'?'#f97316':'#34d399';
    ctx.beginPath(); ctx.arc(p.x,p.y,p.kind==='C'?8:6,0,Math.PI*2); ctx.fill();
  }
  document.getElementById('aOut').textContent=aCnt;
  document.getElementById('cOut').textContent=cCnt;
}
function loop(){
  if(running){
    const T=+tempEl.value,spd=0.45+T/35,prob=Math.min(0.9,T/110);
    for(const p of parts){p.x+=p.vx*spd;p.y+=p.vy*spd;if(p.x<8||p.x>W-8)p.vx*=-1;if(p.y<8||p.y>H-8)p.vy*=-1;p.x=Math.max(8,Math.min(W-8,p.x));p.y=Math.max(8,Math.min(H-8,p.y));}
    for(let i=0;i<parts.length;i++){
      if(parts[i].kind==='C')continue;
      for(let j=i+1;j<parts.length;j++){
        if(parts[j].kind==='C'||parts[i].kind===parts[j].kind)continue;
        if(Math.hypot(parts[i].x-parts[j].x,parts[i].y-parts[j].y)<13 && Math.random()<prob){
          parts[i].kind='C'; parts[j].kind='C'; break;
        }
      }
    }
  }
  draw(); requestAnimationFrame(loop);
}
resize(); loop();"#,
            ),
            92,
            25,
        ),
        // 8. Acid-Base pH Titration
        make_lab(
            "hoa-11-can-bang-ph",
            "Cân bằng pH & Chuẩn độ Axit – Bazơ",
            "Hóa học",
            "11",
            "Quan sát đường cong chuẩn độ HCl bằng NaOH 0.1M, bước nhảy pH tại điểm tương đương và màu chỉ thị.",
            &["pH", "chuẩn độ", "axit", "bazơ", "HCl", "NaOH", "cân bằng ion", "chỉ thị"],
            wrap_lab(
                "Chuẩn độ Axit mạnh – Bazơ mạnh",
                "Nhỏ từ từ dung dịch NaOH 0.1M vào 25 mL HCl để theo dõi đường cong pH.",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="playBtn" class="primary">Tự động chuẩn độ</button>
  <button id="resetBtn">Đặt lại</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Thể tích NaOH thêm vào</span><strong id="vV">0.0 mL</strong></label><input id="vol" type="range" min="0" max="50" step="0.5" value="0"></div>
  <div class="ctrl"><label><span>Nồng độ HCl ban đầu</span><strong id="cV">0.10 M</strong></label><input id="conc" type="range" min="0.05" max="0.20" step="0.01" value="0.10"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="phOut">1.00</div><div class="k">Giá trị pH</div></div>
  <div class="m"><div class="v" id="eqOut">25.0 mL</div><div class="k">Điểm tương đương</div></div>
  <div class="m"><div class="v" id="indOut">Axit (Đỏ cam)</div><div class="k">Môi trường / Chỉ thị</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const volEl=document.getElementById('vol'),concEl=document.getElementById('conc');
let auto=false,W=600,H=270,ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
document.getElementById('playBtn').onclick=(e)=>{auto=!auto;e.target.textContent=auto?'Tạm dừng':'Tự động chuẩn độ';};
document.getElementById('resetBtn').onclick=()=>{auto=false;volEl.value=0;concEl.value=0.10;document.getElementById('playBtn').textContent='Tự động chuẩn độ';draw();};
[volEl,concEl].forEach(el=>el.oninput=draw);
function calcPH(vNaOH,cHCl){
  const vA=25,cB=0.10,nA=vA*cHCl,nB=vNaOH*cB,vT=vA+vNaOH;
  if(Math.abs(nA-nB)<1e-6)return 7.0;
  if(nA>nB){const h=(nA-nB)/vT;return -Math.log10(h);}
  const oh=(nB-nA)/vT;return 14+Math.log10(oh);
}
function draw(){
  const v=+volEl.value,ca=+concEl.value,ph=calcPH(v,ca),eq=(25*ca)/0.10;
  document.getElementById('vV').textContent=v.toFixed(1)+' mL';
  document.getElementById('cV').textContent=ca.toFixed(2)+' M';
  document.getElementById('phOut').textContent=ph.toFixed(2);
  document.getElementById('eqOut').textContent=eq.toFixed(1)+' mL';
  document.getElementById('indOut').textContent=ph<6.2?'Axit (Hồng/Đỏ)':ph>7.8?'Bazơ (Tím/Xanh)':'Trung tính (pH≈7)';
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const ox=48,oy=H-30,gw=W-170,gh=H-56;
  ctx.strokeStyle='#334155';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(ox,24);ctx.lineTo(ox,oy);ctx.lineTo(ox+gw,oy);ctx.stroke();
  ctx.strokeStyle='rgba(250,204,21,0.35)';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(ox,oy-gh*0.5);ctx.lineTo(ox+gw,oy-gh*0.5);ctx.stroke();ctx.setLineDash([]);
  ctx.strokeStyle='#38bdf8';ctx.lineWidth=2.5;ctx.beginPath();
  for(let i=0;i<=100;i++){const vi=i*0.5,p=calcPH(vi,ca),x=ox+(vi/50)*gw,y=oy-(p/14)*gh;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
  ctx.stroke();
  const px=ox+(v/50)*gw,py=oy-(ph/14)*gh;
  ctx.fillStyle='#facc15';ctx.beginPath();ctx.arc(px,py,6,0,Math.PI*2);ctx.fill();
  // Flask color preview
  const fx=W-72,fy=H/2+18;
  const col=ph<5?'#ef4444':ph<6.5?'#f59e0b':ph<=7.5?'#22c55e':ph<9.5?'#3b82f6':'#a855f7';
  ctx.fillStyle=col;ctx.beginPath();ctx.arc(fx,fy,32,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#e2e8f0';ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle='#fff';ctx.font='bold 12px system-ui';ctx.textAlign='center';ctx.fillText('pH '+ph.toFixed(1),fx,fy+4);
}
function loop(){if(auto){let v=+volEl.value;if(v<50){v+=0.25;volEl.value=v;draw();}else{auto=false;document.getElementById('playBtn').textContent='Tự động chuẩn độ';}}requestAnimationFrame(loop);}
resize(); loop();"#,
            ),
            79,
            21,
        ),
        // 9. Sorting Algorithms (Bubble & Quick Sort)
        make_lab(
            "tin-11-sap-xep",
            "Thuật toán Sắp xếp: Bubble Sort & Quick Sort",
            "Tin học",
            "11",
            "Trực quan hóa từng bước hoán đổi phần tử của Bubble Sort và Quick Sort kèm bộ đếm so sánh & đổi chỗ.",
            &["sắp xếp", "sap xep", "bubble sort", "quick sort", "thuật toán", "độ phức tạp", "hoán đổi"],
            wrap_lab(
                "Trực quan hóa Sắp xếp (Bubble / Quick Sort)",
                "Chọn thuật toán và bấm Bước tiếp hoặc Tự chạy để theo dõi từng phép so sánh.",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="mBubble" class="active">Bubble Sort</button>
  <button id="mQuick">Quick Sort</button>
  <button id="stepBtn">Bước tiếp</button>
  <button id="playBtn" class="primary">Tự chạy</button>
  <button id="resetBtn">Xáo trộn</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Số phần tử</span><strong id="nV">14</strong></label><input id="cnt" type="range" min="8" max="24" value="14"></div>
  <div class="ctrl"><label><span>Tốc độ</span><strong id="sV">240 ms</strong></label><input id="spd" type="range" min="60" max="600" step="20" value="240"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="cmpOut">0</div><div class="k">Phép so sánh</div></div>
  <div class="m"><div class="v" id="swpOut">0</div><div class="k">Phép hoán đổi</div></div>
  <div class="m"><div class="v" id="stOut">Sẵn sàng</div><div class="k">Trạng thái</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const cntEl=document.getElementById('cnt'),spdEl=document.getElementById('spd');
let algo='bubble',arr=[],steps=[],stepIdx=0,timer=null,W=600,H=270,ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
function genSteps(src,kind){
  const a=src.slice(),out=[{a:a.slice(),hi:[],swp:0,cmp:0,msg:'Bắt đầu'}]; let cmp=0,swp=0;
  if(kind==='bubble'){
    for(let i=0;i<a.length;i++){
      for(let j=0;j<a.length-1-i;j++){
        cmp++; out.push({a:a.slice(),hi:[j,j+1],swp,cmp,msg:`So sánh a[${j}] & a[${j+1}]`});
        if(a[j]>a[j+1]){[a[j],a[j+1]]=[a[j+1],a[j]];swp++;out.push({a:a.slice(),hi:[j,j+1],swp,cmp,msg:'Đổi chỗ'});}
      }
    }
  } else {
    const qs=(l,r)=>{
      if(l>=r)return;
      const pv=a[r]; let i=l;
      for(let j=l;j<r;j++){
        cmp++; out.push({a:a.slice(),hi:[j,r],swp,cmp,msg:`Pivot=${pv}`});
        if(a[j]<pv){[a[i],a[j]]=[a[j],a[i]];if(i!==j)swp++;i++;}
      }
      [a[i],a[r]]=[a[r],a[i]]; swp++;
      out.push({a:a.slice(),hi:[i],swp,cmp,msg:`Chốt pivot tại ${i}`});
      qs(l,i-1); qs(i+1,r);
    };
    qs(0,a.length-1);
  }
  out.push({a:a.slice(),hi:[],swp,cmp,msg:'Hoàn thành!'}); return out;
}
function reset(){stop();const n=+cntEl.value;arr=Array.from({length:n},()=>10+Math.floor(Math.random()*85));steps=genSteps(arr,algo);stepIdx=0;draw();}
function stop(){if(timer){clearInterval(timer);timer=null;document.getElementById('playBtn').textContent='Tự chạy';}}
function step(){if(stepIdx<steps.length-1){stepIdx++;draw();}else{stop();}}
document.getElementById('mBubble').onclick=(e)=>{algo='bubble';e.target.classList.add('active');document.getElementById('mQuick').classList.remove('active');reset();};
document.getElementById('mQuick').onclick=(e)=>{algo='quick';e.target.classList.add('active');document.getElementById('mBubble').classList.remove('active');reset();};
document.getElementById('stepBtn').onclick=step;
document.getElementById('resetBtn').onclick=reset;
document.getElementById('playBtn').onclick=()=>{if(timer){stop();return;}document.getElementById('playBtn').textContent='Tạm dừng';timer=setInterval(step,+spdEl.value);};
cntEl.oninput=()=>{document.getElementById('nV').textContent=cntEl.value;reset();};
spdEl.oninput=()=>{document.getElementById('sV').textContent=spdEl.value+' ms';};
function draw(){
  const st=steps[stepIdx]||{a:arr,hi:[],swp:0,cmp:0,msg:'Sẵn sàng'};
  document.getElementById('cmpOut').textContent=st.cmp;
  document.getElementById('swpOut').textContent=st.swp;
  document.getElementById('stOut').textContent=st.msg;
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const n=st.a.length,gap=4,bw=(W-32-(n-1)*gap)/n;
  st.a.forEach((v,i)=>{
    const bh=(v/100)*(H-54),x=16+i*(bw+gap),y=H-26-bh;
    const isHi=st.hi.includes(i);
    ctx.fillStyle=stepIdx===steps.length-1?'#34d399':isHi?'#facc15':'#38bdf8';
    ctx.fillRect(x,y,bw,bh);
    ctx.fillStyle='#cbd5e1';ctx.font='10px system-ui';ctx.textAlign='center';ctx.fillText(v,x+bw/2,H-10);
  });
}
reset(); resize();"#,
            ),
            112,
            34,
        ),
        // 10. Binary Search
        make_lab(
            "tin-11-tim-kiem-nhi-phan",
            "Thuật toán Tìm kiếm nhị phân (Binary Search)",
            "Tin học",
            "11",
            "Thu hẹp khoảng [left, right] theo từng bước chia đôi để thấy tốc độ O(log₂ n) của Tìm kiếm nhị phân.",
            &["tìm kiếm nhị phân", "binary search", "log n", "chia để trị", "mảng đã sắp xếp", "thuật toán"],
            wrap_lab(
                "Tìm kiếm nhị phân từng bước",
                "Chọn giá trị cần tìm X và bấm Bước tiếp để thu hẹp khoảng [L, R].",
                r#"<div class="btns" style="margin-bottom:8px">
  <button id="stepBtn" class="primary">Bước tiếp</button>
  <button id="resetBtn">Mảng mới</button>
</div>
<div class="stage"><canvas id="c"></canvas></div>
<div class="controls">
  <div class="ctrl"><label><span>Giá trị cần tìm X</span><strong id="xV">42</strong></label><input id="target" type="range" min="1" max="99" value="42"></div>
</div>
<div class="metrics">
  <div class="m"><div class="v" id="lrOut">[0, 11]</div><div class="k">Khoảng [L, R]</div></div>
  <div class="m"><div class="v" id="midOut">—</div><div class="k">Mid / Giá trị</div></div>
  <div class="m"><div class="v" id="stOut">0 bước</div><div class="k">Trạng thái</div></div>
</div>"#,
                r#"const c=document.getElementById('c');
const tEl=document.getElementById('target');
let arr=[],L=0,R=0,mid=-1,steps=0,found=false,done=false,W=600,H=270,ctxRef=c.getContext('2d');
const resize=bindResponsiveCanvas(c,(ctx,w,h)=>{ctxRef=ctx;W=w;H=h;draw();});
function newArr(){const s=new Set();while(s.size<12)s.add(4+Math.floor(Math.random()*92));arr=Array.from(s).sort((a,b)=>a-b);tEl.value=arr[Math.floor(Math.random()*arr.length)];restart();}
function restart(){L=0;R=arr.length-1;mid=-1;steps=0;found=false;done=false;draw();}
document.getElementById('resetBtn').onclick=newArr;
tEl.oninput=restart;
document.getElementById('stepBtn').onclick=()=>{
  if(done)return;
  if(L>R){done=true;draw();return;}
  mid=Math.floor((L+R)/2); steps++;
  const x=+tEl.value;
  if(arr[mid]===x){found=true;done=true;}
  else if(arr[mid]<x){L=mid+1;}
  else{R=mid-1;}
  draw();
};
function draw(){
  const x=+tEl.value;
  document.getElementById('xV').textContent=x;
  document.getElementById('lrOut').textContent=done&&!found?'Rỗng':`[${L}, ${R}]`;
  document.getElementById('midOut').textContent=mid>=0?`${mid} → ${arr[mid]}`:'—';
  document.getElementById('stOut').textContent=found?`Tìm thấy (${steps} bước)`:done?`Không có (${steps} bước)`:`${steps} bước`;
  const ctx=ctxRef; ctx.clearRect(0,0,W,H);
  const n=arr.length,gap=6,bw=(W-32-(n-1)*gap)/n,by=H/2-26;
  arr.forEach((v,i)=>{
    const px=16+i*(bw+gap);
    const inRange=i>=L && i<=R;
    ctx.fillStyle=(found&&i===mid)?'#22c55e':(i===mid)?'#facc15':inRange?'#1d4ed8':'#1e293b';
    ctx.strokeStyle=inRange?'#38bdf8':'#334155'; ctx.lineWidth=2;
    ctx.fillRect(px,by,bw,52); ctx.strokeRect(px,by,bw,52);
    ctx.fillStyle=(i===mid||(found&&i===mid))?'#0f172a':'#f8fafc';
    ctx.font='bold 14px system-ui'; ctx.textAlign='center'; ctx.fillText(v,px+bw/2,by+31);
    ctx.fillStyle='#94a3b8'; ctx.font='10px system-ui'; ctx.fillText('['+i+']',px+bw/2,by+70);
    if(i===L&&!done){ctx.fillStyle='#38bdf8';ctx.fillText('L',px+bw/2,by-10);}
    if(i===R&&!done){ctx.fillStyle='#f97316';ctx.fillText('R',px+bw/2,by-24);}
  });
}
newArr(); resize();"#,
            ),
            104,
            29,
        ),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_10_seed_labs_are_self_contained_responsive_and_safe() {
        let labs = build_seed_labs();
        assert_eq!(labs.len(), 10);
        for lab in &labs {
            let lower = lab.html_content.to_ascii_lowercase();
            assert!(!lower.contains("<script src="), "External script in {}", lab.slug);
            assert!(!lower.contains("http://"), "http URL in {}", lab.slug);
            assert!(!lower.contains("https://"), "https URL in {}", lab.slug);
            assert!(!lower.contains("<iframe"), "iframe in {}", lab.slug);
            assert!(!lower.contains("fetch("), "fetch in {}", lab.slug);
            assert!(lower.contains("<canvas") || lower.contains("<svg"), "No canvas/svg in {}", lab.slug);
            assert!(lower.contains("type=\"range\""), "No slider in {}", lab.slug);
            assert!(lower.contains("resizeobserver"), "No ResizeObserver in {}", lab.slug);
            assert!(!lab.normalized_keywords.is_empty());
        }
    }
}
