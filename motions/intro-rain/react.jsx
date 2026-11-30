import { useEffect, useRef } from "react";

const LAND_B64 = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAf/3///AAAAAAAAAAAAAAAAAAAAAAAAAA////+AAAAAAAAAAAAAAAAAAAAAAH/gC////4AAAAAAAAA8AAAAAAAAAAAH///gB///gAAAAAAAA/+AAAAAAAAAAA///+AD//+AAAAAAAf///4AAAAAAAAAAAAAPgP//wAAAAAAH//////4AAAAf//4AAD/wf/+AAAf4AD/////////8AH/////4P/h/8AAAH/////////////wA//////gf+D/A/AA//////////////AB/////+A4AHwD4AP/////////////4AH/////8B4APAAAD/////////////+AAP/////wH+AAAAAP/////////////gAA/AH///gf8AAAAYH//////////wHwAABAAP///7/wAAADw///////////AOAAAAAAP/////wAAAfn//////////4AwAAAAAAf/////AAAB////////////wCAAAAAAB/////8AAAAf///////////AAAAAAAAD/////gAAAD///////////8AAAAAAAAP////4AAAAH///////////uAAAAAAAA////+AAAAD///////////84AAAAAAAD////gAAAAfgz/////////CAAAAAAAAP///8AAAAB+Av////////8IAAAAAAAAf///gAAAAHzgX///////5hgAAAAAAAB///+AAAAAP/AH///////G+AAAAAAAAD///wAAAAA/8AH//////+HAAAAAAAAAD//8AAAAAH///f//////4QAAAAAAAAAH//wAAAAAf//////////gAAAAAAAAAAf+BgAAAAD//////////+AAAAAAAAAAA/wEAAAAAf//////////4AAAAAAAAAAB/AAAAAAD/////+D///+gAAAAAAAAAAB8bwAAAAP/////8H///AAAAAAAAAAAAD7g8AAAB////7/gP4fwAAAAAAAAAAAAD+AAAAAH/////8A/B/AwAAAAAAAAAAAD8AAAAAf////fAB4B8DAAAAAAAAAAAAD4AAAAA/////wAHgH4OAAAAAAAAAAAABgwAAAB/////wAOAfg4AAAAAAAAAAAADv4AAAH/////AA4BIDgAAAAAAAAAAAAH/8AAAP////4ABgGAHAAAAAAAAAAAAAH/8AAAP////gAABMCAAAAAAAAAAAAAAf/4AAAAP//8AAADwcAAAAAAAAAAAAAD//gAAAA///AAAAGHyAAAAAAAAAAAAAP//gAAAD//4AAAAMfwAAAAAAAAAAAAA///wAAAH//gAAAAZ7DwAAAAAAAAAAAD///wAAAP/8AAAABgIH4AAAAAAAAAAAP///gAAA//wAAAAB4APwAAAAAAAAAAA///+AAAD//gAAAAAAAfgAAAAAAAAAAB///wAAAP/+AAAAAAAAAAAAAAAAAAAAD///AAAA//4gAAAAAB5AAAAAAAAAAAAP//4AAAD//mAAAAAAfuAAAAAAAAAAAAP//gAAAP/88AAAAAH/4AAAAAAAAAAAAf/+AAAA//jgAAAAA//wAAAAAAAAAAAB//wAAAD/8OAAAAAH//gAAAAAAAAAAAP/+AAAAH/w4AAAAB///AAAAAAAAAAAA//wAAAAf/DAAAAAH//+AAAAAAAAAAAD/+AAAAB/4AAAAAAf//4AAAAAAAAAAAP/wAAAAD/gAAAAAB///gAAAAAAAAAAA/+AAAAAP8AAAAAAH//+AAAAAAAAAAAD/4AAAAAfAAAAAAAf//4AAAAAAAAAAAP/AAAAAB4AAAAAAA8H/ACAAAAAAAAAA/wAAAAAAAAAAAAAAAH8AOAAAAAAAAAH/AAAAAAAAAAAAAAAAPAAYAAAAAAAAAfgAAAAAAAAAAAAAAAAEADAAAAAAAAAB8AAAAAAAAAAAAAAAAAwAYAAAAAAAAAHwAAAAAAAAAAAAAAAAAADAAAAAAAAAAfAAAAAAAAAAAAAAAAAAAQAAAAAAAAAD4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgAAAAAAAAA//////wAAAAAAAAAAAAA+AAAAAAAf///////////8AAAAAAAAD/4AAAB///////////////wAAAAAAP///+AAH////////////////AAAAH/////////////////////////8AD////////////////////////////w//////////////////////////////D/////////////////////////////8P/////////////////////////////w//////////////////////////////D/////////////////////////////8P/////////////////////////////w";
const LAND = Uint8Array.from(atob(LAND_B64), (c) => c.charCodeAt(0));
function isLand(lat, lon) {
  const i = Math.min(179, Math.max(0, Math.floor(((lon + 180) / 360) * 180)));
  const j = Math.min(89, Math.max(0, Math.floor(((90 - lat) / 180) * 90)));
  return (LAND[j * 23 + (i >> 3)] >> (7 - (i & 7))) & 1;
}

function earthPoints(n) {
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    const lat = (Math.asin(y) * 180) / Math.PI;
    const lon = (Math.atan2(x, z) * 180) / Math.PI;
    pts.push({ x, y, z, lat, land: isLand(lat, lon) });
  }
  return pts;
}

function sphere(lat, lon) {
  const a = (lat * Math.PI) / 180, b = (lon * Math.PI) / 180;
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
}

function project(x, y, z, v) {
  const x1 = x * v.cy + z * v.sy;
  const z1 = -x * v.sy + z * v.cy;
  const y2 = y * v.cp - z1 * v.sp;
  const z2 = y * v.sp + z1 * v.cp;
  const s = v.focal / Math.max(0.02, v.dist - z2);
  return [v.cx + x1 * s, v.cyy - y2 * s, z2];
}
function makeView(yaw, pitch, dist, cx, cy, focal) {
  return { cy: Math.cos(yaw), sy: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch), dist, cx, cyy: cy, focal, horizon: 1 / dist };
}

export default function IntroRain() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const CONFIG = { color: "#3CF08A", points: 3400, total: 9000, cell: 13, word: "LIVE." };
    const ctx = canvas.getContext("2d");
    const AC = new AbortController();
    let raf = 0, t0 = null, onSize = () => {};
    const GL = "01{}[]()<>=+-*/;:#$%&";
    const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const lerp = (a, b, t) => a + (b - a) * t;
    const resize = () => { const dpr = window.devicePixelRatio || 1; canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); onSize(); };
    const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
    canvas.addEventListener("click", () => { t0 = null; }, { signal: AC.signal });
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (t0 === null) t0 = now;
      const t = (now - t0) % CONFIG.total;
      draw(t, canvas.clientWidth, canvas.clientHeight);
    };
    const pts = earthPoints(CONFIG.points);
    let cols = 0, rows = 0, mask = [], cols_ = [], seed = [];
    onSize = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      cols = Math.max(1, Math.ceil(w / CONFIG.cell)); rows = Math.max(1, Math.ceil(h / CONFIG.cell));
      const m = document.createElement("canvas"); m.width = cols; m.height = rows;
      const c = m.getContext("2d");
      c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = "800 " + Math.min(rows * 0.5, (cols / CONFIG.word.length) * 1.5) + "px ui-monospace, Menlo, Consolas, monospace";
      c.fillText(CONFIG.word, cols / 2, rows / 2);
      const d = c.getImageData(0, 0, cols, rows).data;
      mask = new Uint8Array(cols * rows);
      for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] > 110 ? 1 : 0;
      cols_ = Array.from({ length: cols }, () => ({ delay: Math.random() * 1500, dur: 2000 + Math.random() * 1400 }));
      seed = Array.from({ length: cols * rows }, () => (Math.random() * GL.length) | 0);
    };
    onSize();
    const draw = (t, w, h) => {
      const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.34;
      ctx.fillStyle = "#050706"; ctx.fillRect(0, 0, w, h);
      const out = 1 - seg(t, 8200, 8900);
      const zoom = ease(seg(t, 200, 2800));
      const gfade = 1 - seg(t, 1800, 3000);
      if (gfade > 0) {
        const dist = lerp(4, 1.12, zoom), v = makeView(t * 0.0006, 0.38 - zoom * 0.2, dist, cx, cy, r * 3);
        ctx.fillStyle = CONFIG.color;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (!p.land && i % 3) continue;
          const s = project(p.x, p.y, p.z, v);
          if (s[2] < v.horizon) continue;
          ctx.globalAlpha = gfade * (p.land ? 0.3 + 0.5 * Math.max(0, s[2]) : 0.08);
          const z = 2 + zoom * 4;
          ctx.fillRect(s[0] - z / 2, s[1] - z / 2, z, z);
        }
      }
      const cs = CONFIG.cell, rs = seg(t, 2300, 7000);
      ctx.font = cs * 0.9 + "px ui-monospace, Menlo, Consolas, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const bucket = Math.floor(t / 90);
      for (let c = 0; c < cols; c++) {
        const col = cols_[c], head = ((t - 2300 - col.delay) / col.dur) * (rows + 18);
        if (head < 0) continue;
        const lo = Math.max(0, Math.floor(head - 16)), hi = Math.min(rows - 1, Math.floor(head));
        for (let r2 = lo; r2 <= hi; r2++) {
          const k = 1 - (head - r2) / 16, lit = mask[r2 * cols + c];
          ctx.fillStyle = lit ? "#c9ffe0" : CONFIG.color;
          ctx.globalAlpha = out * (lit ? 1 : k * k * 0.55);
          ctx.fillText(GL[(seed[r2 * cols + c] + bucket * (lit ? 0 : 1)) % GL.length], c * cs + cs / 2, r2 * cs + cs / 2);
        }
        if (head > rows) {
          for (let r2 = 0; r2 < rows; r2++) if (mask[r2 * cols + c]) {
            ctx.fillStyle = "#c9ffe0"; ctx.globalAlpha = out * Math.min(1, (head - rows) / 6);
            ctx.fillText(GL[seed[r2 * cols + c]], c * cs + cs / 2, r2 * cs + cs / 2);
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);

    return () => { cancelAnimationFrame(raf); ro.disconnect(); AC.abort(); };
  }, []);
  return <canvas ref={ref} style={{ display: "block", width: "100%", height: "100%", cursor: "pointer" }} />;
}
