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

export default function IntroHorizon() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const CONFIG = { color: "#8FDCAE", ink: "#ECE9E2", bg: "#0A0B0A", points: 7000, total: 9500, still: 7800, loop: true, titleAt: 6000, title: "LIVE.", caption: "OPEN MOTION LIBRARY" };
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
    const pts = earthPoints(CONFIG.points);
    const dot = sprite(CONFIG.color), star = sprite(CONFIG.ink);
    const stars = Array.from({ length: 160 }, () => [Math.random(), Math.random(), 0.3 + Math.random() * 0.7, Math.random() * 6.28]);
    const draw = (t) => {
      const end = 1 - seg(t, 8700, 9400);
      ctx.fillStyle = CONFIG.bg; ctx.fillRect(0, 0, W, H);
      const k = ease(seg(t, 1200, 6400));
      const Rf = Math.min(W, H) * 0.25, F = Rf * Math.sqrt(15);
      const dist = 1 + 0.03 * Math.pow(100, k);
      const sr = F / Math.sqrt(dist * dist - 1);
      const cx = W / 2, cy = lerp(H * 0.66, H * 0.45 - Rf, k) + sr;
      const fade = easeOut(seg(t, 0, 1200)) * end;
      for (const s of stars) {
        const z = 0.6 + s[2];
        ctx.globalAlpha = Math.max(0, (0.25 + 0.35 * Math.sin(t * 0.0012 + s[3])) * s[2] * fade * (0.35 + 0.65 * k));
        ctx.drawImage(star, s[0] * W - z, s[1] * H - z, z * 2, z * 2);
      }
      ctx.globalAlpha = 1;
      const sunA = (1 - seg(t, 3600, 6200)) * fade;
      const sa = -Math.PI / 2 + Math.asin(Math.min(1, (Rf * 0.9) / sr));
      const lift = Rf * lerp(-0.06, 0.22, easeOut(seg(t, 200, 2800)));
      const sx = cx + Math.cos(sa) * (sr + lift), sy = cy + Math.sin(sa) * (sr + lift);
      ctx.globalCompositeOperation = "lighter";
      glow(sx, sy, Rf * 1.6, CONFIG.color, 0.16 * sunA);
      glow(sx, sy, Rf * 0.5, CONFIG.ink, 0.55 * sunA);
      glow(sx, sy, Rf * 0.09, "#FFFFFF", 0.95 * sunA);
      const ag = ctx.createRadialGradient(cx, cy, sr, cx, cy, sr + Rf * 0.16);
      ag.addColorStop(0, rgba(CONFIG.color, 0.32 * fade)); ag.addColorStop(0.45, rgba(CONFIG.color, 0.08 * fade)); ag.addColorStop(1, rgba(CONFIG.color, 0));
      ctx.fillStyle = ag; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#0C0E0D"; ctx.beginPath(); ctx.arc(cx, cy, sr, 0, Math.PI * 2); ctx.fill();
      const v = makeView(0.9 + t * 0.00005, 0.35, dist, cx, cy, F);
      const zs = clamp(1.3 * Math.sqrt(sr / Rf), 1.3, 4.2);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!p.land && i % 2) continue;
        const s = project(p.x, p.y, p.z, v);
        if (s[2] < v.horizon || s[0] < -10 || s[0] > W + 10 || s[1] < -10 || s[1] > H + 10) continue;
        const d = Math.sqrt(clamp((s[2] - v.horizon) / (1 - v.horizon), 0, 1));
        const z = zs * (0.6 + 0.4 * d);
        ctx.globalAlpha = fade * (p.land ? 0.18 + 0.7 * d : 0.05 + 0.1 * d);
        ctx.drawImage(dot, s[0] - z, s[1] - z, z * 2, z * 2);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = rgba(CONFIG.ink, 0.28 * fade); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, sr, 0, Math.PI * 2); ctx.stroke();
      ctx.globalCompositeOperation = "lighter";
      glow(cx + Math.cos(sa) * sr, cy + Math.sin(sa) * sr, Rf * 0.9, CONFIG.ink, 0.22 * sunA);
      ctx.globalCompositeOperation = "source-over";
      title(t, W / 2, H * 0.45 + Rf, Rf, end);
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
