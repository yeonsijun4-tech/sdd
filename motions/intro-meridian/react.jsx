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

export default function IntroMeridian() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const CONFIG = { color: "#8FDCAE", ink: "#ECE9E2", bg: "#0A0B0A", points: 4600, total: 9000, still: 7200, loop: true, meridians: 12, parallels: 7, titleAt: 5600, title: "LIVE.", caption: "OPEN MOTION LIBRARY" };
    const ctx = canvas.getContext("2d");
    const AC = new AbortController();
    const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
    const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);
    const lerp = (a, b, t) => a + (b - a) * t;
    const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${clamp(a, 0, 1)})`;
    const viewR = (yaw, pitch, R, cx, cy, dist = 4) => makeView(yaw, pitch, dist, cx, cy, R * Math.sqrt(dist * dist - 1));
    const shade = (s, cx, cy, R) => { const nx = (s[0] - cx) / R, ny = (s[1] - cy) / R; return [nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))]; };
    const sprite = (hex) => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d"), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      r.addColorStop(0, rgba(hex, 1)); r.addColorStop(0.3, rgba(hex, 0.8)); r.addColorStop(1, rgba(hex, 0));
      g.fillStyle = r; g.fillRect(0, 0, 32, 32);
      return c;
    };
    const glow = (x, y, r, hex, a) => {
      if (r <= 0 || a <= 0) return;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(hex, a)); g.addColorStop(1, rgba(hex, 0));
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    const spaced = (text, x, y, gap, style) => {
      const cs = [...text], ws = cs.map((c) => ctx.measureText(c).width);
      let at = x - (ws.reduce((a, b) => a + b, 0) + gap * (cs.length - 1)) / 2;
      ctx.fillStyle = style; ctx.textAlign = "left";
      cs.forEach((c, i) => { ctx.fillText(c, at, y); at += ws[i] + gap; });
    };
    let W = 0, H = 0, DPR = 1;
    const resize = () => { const dpr = Math.min(2, window.devicePixelRatio || 1); DPR = dpr; W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = Math.max(1, W * dpr); canvas.height = Math.max(1, H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
    const title = (t, x, y, R, end) => {
      const k = easeOut(seg(t, CONFIG.titleAt, CONFIG.titleAt + 1500)) * end;
      if (k <= 0) return;
      const fs = Math.max(22, R * 0.34);
      ctx.textBaseline = "middle";
      ctx.font = `400 ${fs}px ${SERIF}`;
      spaced(CONFIG.title, x, y + fs + (1 - k) * 8, lerp(fs * 0.45, fs * 0.06, k), rgba(CONFIG.ink, k));
      const c = easeOut(seg(t, CONFIG.titleAt + 700, CONFIG.titleAt + 1900)) * end;
      if (c <= 0) return;
      ctx.font = `500 ${Math.max(9, fs * 0.16)}px ${SANS}`;
      spaced(CONFIG.caption, x, y + fs * 1.75, fs * 0.09, rgba(CONFIG.color, 0.85 * c));
    };
    const land = earthPoints(CONFIG.points).filter((p) => p.land).map((p) => ({ ...p, u: (Math.atan2(p.x, p.z) + Math.PI) / (Math.PI * 2) }));
    const ink = sprite(CONFIG.ink), tip = sprite(CONFIG.color);
    const trace = (v, fn, prog, front, back, n = 120) => {
      const m = Math.floor(n * clamp(prog, 0, 1));
      if (m < 1) return null;
      let prev = null;
      for (let i = 0; i <= m; i++) {
        const q = fn(i / n), s = project(q[0], q[1], q[2], v), on = s[2] >= v.horizon;
        if (prev) { const path = on && prev[3] ? front : back; path.moveTo(prev[0], prev[1]); path.lineTo(s[0], s[1]); }
        prev = [s[0], s[1], s[2], on];
      }
      return prog < 1 ? prev : null;
    };
    const draw = (t) => {
      const cx = W / 2, cy = H * 0.43, R = Math.min(W, H) * 0.27;
      const end = 1 - seg(t, 8300, 8950);
      ctx.fillStyle = CONFIG.bg; ctx.fillRect(0, 0, W, H);
      const v = viewR(0.4 + t * 0.00011, 0.32, R, cx, cy);
      const settle = ease(seg(t, 4200, 5800));
      const front = new Path2D(), back = new Path2D(), tips = [];
      for (let i = 0; i < CONFIG.meridians; i++) {
        const lon = (i * 360) / CONFIG.meridians, dir = i % 2 ? 1 : -1;
        const tp = trace(v, (u) => sphere(dir * lerp(-90, 90, u), lon), seg(t, 250 + i * 110, 1350 + i * 110), front, back);
        if (tp) tips.push(tp);
      }
      for (let j = 0; j < CONFIG.parallels; j++) {
        const lat = -60 + (j * 120) / (CONFIG.parallels - 1);
        const tp = trace(v, (u) => sphere(lat, -180 + 360 * u), seg(t, 1500 + j * 140, 2900 + j * 140), front, back, 160);
        if (tp) tips.push(tp);
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(CONFIG.ink, lerp(0.1, 0.035, settle) * end); ctx.stroke(back);
      ctx.strokeStyle = rgba(CONFIG.ink, lerp(0.55, 0.14, settle) * end); ctx.stroke(front);
      ctx.globalCompositeOperation = "lighter";
      for (const s of tips) { const z = s[3] ? 7 : 4; ctx.globalAlpha = (s[3] ? 0.9 : 0.35) * end; ctx.drawImage(tip, s[0] - z, s[1] - z, z * 2, z * 2); }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      const ring = seg(t, 2600, 3800) * end;
      if (ring > 0) { ctx.strokeStyle = rgba(CONFIG.ink, 0.4 * ring); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke(); }
      const sweep = seg(t, 2900, 5000);
      if (sweep > 0) {
        for (const p of land) {
          const a = seg(sweep, p.u * 0.8, p.u * 0.8 + 0.2) * end;
          if (a <= 0) continue;
          const s = project(p.x, p.y, p.z, v);
          if (s[2] < v.horizon) continue;
          ctx.globalAlpha = a * (0.25 + 0.65 * ((s[2] - v.horizon) / (1 - v.horizon)));
          ctx.drawImage(ink, s[0] - 1.6, s[1] - 1.6, 3.2, 3.2);
        }
        ctx.globalAlpha = 1;
      }
      title(t, cx, cy + R, R, end);
    };
    let raf = 0, t0 = null;
    canvas.addEventListener("click", () => { t0 = null; }, { signal: AC.signal });
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (t0 === null) t0 = now;
      const e = now - t0;
      const t = reduce ? CONFIG.still : CONFIG.loop ? e % CONFIG.total : Math.min(e, CONFIG.still);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.filter = "none";
      draw(t);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); AC.abort(); };
  }, []);
  return <canvas ref={ref} style={{ display: "block", width: "100%", height: "100%", touchAction: "none", cursor: "pointer" }} />;
}
