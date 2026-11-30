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

export default function EarthTilt() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const CONFIG = { color: "#8FDCAE", ink: "#ECE9E2", bg: "#0A0B0A", points: 5200, speed: 0.08, tilt: 0.34, size: 0.3, follow: 0.06, depth: 0.5 };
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
    let raf = 0, t0 = null, last = 0, spin = 0, vel = 0, dragging = false, lastX = 0, downX = 0, downY = 0, px = -1e4, py = -1e4, inside = false, onTap = () => {};
    const aim = (e) => { const b = canvas.getBoundingClientRect(); px = e.clientX - b.left; py = e.clientY - b.top; };
    canvas.addEventListener("pointerdown", (e) => { dragging = true; lastX = downX = e.clientX; downY = e.clientY; vel = 0; aim(e); canvas.setPointerCapture(e.pointerId); }, { signal: AC.signal });
    canvas.addEventListener("pointermove", (e) => { aim(e); inside = true; if (!dragging) return; const d = ((e.clientX - lastX) / Math.max(1, W)) * 3.2; spin += d; vel = d; lastX = e.clientX; }, { signal: AC.signal });
    canvas.addEventListener("pointerup", (e) => { dragging = false; if (Math.abs(e.clientX - downX) < 5 && Math.abs(e.clientY - downY) < 5) onTap(px, py); }, { signal: AC.signal });
    canvas.addEventListener("pointerleave", () => { inside = false; }, { signal: AC.signal });
    const pts = earthPoints(CONFIG.points);
    const dot = sprite(CONFIG.color), star = sprite(CONFIG.ink);
    const layers = [0.15, 0.4, 0.8].map((depth) => ({ depth, s: Array.from({ length: 70 }, () => [Math.random() * 1.2 - 0.1, Math.random() * 1.2 - 0.1, 0.3 + Math.random() * 0.7, Math.random() * 6.28]) }));
    let tx = 0, ty = 0;
    const draw = (t, dt) => {
      const R = Math.min(W, H) * CONFIG.size, k = clamp(dt / 16.7, 0.2, 3);
      const gx = inside ? clamp((px / W) * 2 - 1, -1, 1) : Math.sin(t * 0.0004) * 0.35;
      const gy = inside ? clamp((py / H) * 2 - 1, -1, 1) : Math.cos(t * 0.0003) * 0.2;
      tx += (gx - tx) * CONFIG.follow * k; ty += (gy - ty) * CONFIG.follow * k;
      const cx = W / 2 + tx * R * 0.14, cy = H / 2 + ty * R * 0.14;
      ctx.fillStyle = CONFIG.bg; ctx.fillRect(0, 0, W, H);
      for (const L of layers) {
        for (const s of L.s) {
          const z = 0.4 + s[2] * L.depth * 1.4;
          ctx.globalAlpha = (0.1 + 0.25 * (0.5 + 0.5 * Math.sin(t * 0.0012 + s[3]))) * s[2];
          ctx.drawImage(star, s[0] * W - tx * 40 * L.depth - z, s[1] * H - ty * 40 * L.depth - z, z * 2, z * 2);
        }
      }
      ctx.globalAlpha = 1;
      const lx = -0.35 + tx * 0.75, ly = -0.45 + ty * 0.75, ll = Math.hypot(lx, ly, 0.75);
      ctx.globalCompositeOperation = "lighter";
      glow(cx, cy, R * 1.9, CONFIG.color, 0.07);
      const ag = ctx.createRadialGradient(cx, cy, R * 0.97, cx, cy, R * 1.18);
      ag.addColorStop(0, rgba(CONFIG.color, 0.26)); ag.addColorStop(1, rgba(CONFIG.color, 0));
      ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(cx, cy, R * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#0B0D0C"; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      const v = viewR(spin + tx * CONFIG.depth, CONFIG.tilt + ty * CONFIG.depth * 0.6, R, cx, cy);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!p.land && i % 3) continue;
        const s = project(p.x, p.y, p.z, v);
        if (s[2] < v.horizon) continue;
        const n = shade(s, cx, cy, R), lit = clamp((n[0] * lx + n[1] * ly + n[2] * 0.75) / ll, 0, 1);
        const z = p.land ? 2.1 : 1.4;
        ctx.globalAlpha = p.land ? 0.08 + 0.85 * Math.pow(lit, 1.5) : 0.03 + 0.12 * lit;
        ctx.drawImage(dot, s[0] - z, s[1] - z, z * 2, z * 2);
      }
      ctx.globalAlpha = 1;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
      glow(cx + (lx / ll) * R * 0.55, cy + (ly / ll) * R * 0.55, R * 0.7, CONFIG.ink, 0.08);
      ctx.restore();
      ctx.strokeStyle = rgba(CONFIG.ink, 0.14); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (t0 === null) { t0 = now; last = now; }
      const dt = Math.min(48, now - last); last = now;
      if (!dragging) { spin += vel; vel *= 0.94; }
      if (!reduce) spin += (dt / 1000) * CONFIG.speed;
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      draw(reduce ? 0 : now - t0, dt || 16);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); AC.abort(); };
  }, []);
  return <canvas ref={ref} style={{ display: "block", width: "100%", height: "100%", touchAction: "none", cursor: "grab" }} />;
}
