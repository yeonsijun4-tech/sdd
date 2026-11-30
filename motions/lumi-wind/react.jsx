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

export default function LumiWind() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const CONFIG = { color: "#8FDCAE", alt: "#A99BFF", ink: "#ECE9E2", bg: "#0A0B0A", points: 4000, speed: 0.08, tilt: 0.42, size: 0.24, lat: 57, rays: 240, glow: 0.85, motes: 0, flow: 700, wind: 2.2, capture: 0.16, damping: 0.86, spring: 0.045 };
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
    const TAU = Math.PI * 2;
    const RAYN = Array.from({ length: 997 }, () => 0.4 + 0.6 * Math.pow(Math.random(), 0.6));
    const dotS = sprite(CONFIG.color), inkS = sprite(CONFIG.ink), altS = sprite(CONFIG.alt);
    const STARS = Array.from({ length: 110 }, () => [Math.random(), Math.random(), 0.3 + Math.random() * 0.7, Math.random() * 6.28]);
    const drawStars = (T, a = 1) => {
      for (const s of STARS) {
        const z = 0.5 + s[2];
        ctx.globalAlpha = Math.max(0, a * (0.1 + 0.2 * (0.5 + 0.5 * Math.sin(T * 1.3 + s[3]))) * s[2]);
        ctx.drawImage(inkS, s[0] * W - z, s[1] * H - z, z * 2, z * 2);
      }
      ctx.globalAlpha = 1;
    };
    const RIB = (() => {
      const c = document.createElement("canvas");
      c.width = 4; c.height = 256;
      const g = c.getContext("2d"), v = g.createLinearGradient(0, 0, 0, 256);
      v.addColorStop(0, rgba(CONFIG.alt, 0)); v.addColorStop(0.35, rgba(CONFIG.alt, 0.16)); v.addColorStop(0.62, rgba(CONFIG.color, 0.45)); v.addColorStop(0.9, rgba(CONFIG.color, 0.95)); v.addColorStop(1, rgba(CONFIG.color, 0.25));
      g.fillStyle = v; g.fillRect(0, 0, 4, 256);
      return c;
    })();
    const LAYERS = [{ dl: 0, h: 1, a: 1, ph: 0 }, { dl: 4.5, h: 0.72, a: 0.6, ph: 2.1 }, { dl: -4, h: 0.55, a: 0.42, ph: 4.2 }];
    const drawAurora = (v, R, T, amt, front, hemi = 1, gain = 1) => {
      if (amt <= 0.001 || gain <= 0.001) return;
      const n = CONFIG.rays;
      ctx.globalCompositeOperation = "lighter";
      LAYERS.forEach((Ly, li) => {
        let pb = null, pt = null, pf = false;
        for (let i = 0; i <= n; i++) {
          const L = (i / n) * TAU, P = Ly.ph;
          const lat = hemi * (CONFIG.lat + Ly.dl + 3.2 * Math.sin(L * 3 + T * 0.42 + P) + 1.6 * Math.sin(L * 7 - T * 0.77 + P) + 0.6 * Math.sin(L * 13 + T * 1.6));
          const lon = (L * 180) / Math.PI + 6 * Math.sin(L * 5 + T * 0.55 + P);
          const b = sphere(lat, lon), sb = project(b[0] * 1.01, b[1] * 1.01, b[2] * 1.01, v);
          const e = 1.01 + (0.12 + 0.3 * (0.5 + 0.5 * Math.sin(L * 4 - T * 0.9 + P))) * Ly.h * amt;
          const st = project(b[0] * e, b[1] * e, b[2] * e, v), f = sb[2] >= v.horizon;
          if (pb && f === front && pf === front) {
            const br = 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(L * 3 - T * 1.1 + P), 2);
            const a = CONFIG.glow * gain * Ly.a * br * RAYN[(i * 7 + li * 131) % RAYN.length] * Math.min(1, amt * 1.5);
            if (a > 0.003) {
              ctx.globalAlpha = Math.min(1, a);
              ctx.setTransform(DPR * (st[0] - pt[0]), DPR * (st[1] - pt[1]), DPR * (pb[0] - pt[0]), DPR * (pb[1] - pt[1]), DPR * pt[0], DPR * pt[1]);
              ctx.drawImage(RIB, 0, 0, 1.15, 1);
            }
          }
          pb = sb; pt = st; pf = f;
        }
      });
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    };
    const drawGlobe = (cx, cy, R, a = 1) => {
      if (R <= 0 || a <= 0) return;
      ctx.globalCompositeOperation = "lighter";
      const ag = ctx.createRadialGradient(cx, cy, R * 0.97, cx, cy, R * 1.16);
      ag.addColorStop(0, rgba(CONFIG.color, 0.22 * a)); ag.addColorStop(1, rgba(CONFIG.color, 0));
      ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(cx, cy, R * 1.17, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      const dg = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
      dg.addColorStop(0, "#131815"); dg.addColorStop(1, "#08090A");
      ctx.globalAlpha = a; ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    };
    const poleGlow = (v, cx, cy, R, amt) => {
      if (amt <= 0) return;
      const p = project(0, 1, 0, v);
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
      ctx.globalCompositeOperation = "lighter";
      glow(p[0], p[1], R * 0.9, CONFIG.color, 0.13 * Math.min(1.6, amt));
      glow(p[0], p[1], R * 0.5, CONFIG.color, 0.04 * Math.min(1.6, amt));
      ctx.restore();
    };
    const DUST = earthPoints(CONFIG.points).filter((p, i) => p.land || i % 4 === 0).map((p, i) => ({ p, i, ox: 0, oy: 0, vx: 0, vy: 0, sx: 0, sy: 0, on: false, fx: Math.random(), fy: Math.random(), u: (Math.atan2(p.x, p.z) + Math.PI) / TAU }));
    const drawDust = (v, R, alpha = 1, place = null) => {
      const sc = Math.pow(R / 160, 0.35);
      for (const q of DUST) {
        const p = q.p, s = project(p.x, p.y, p.z, v);
        q.on = s[2] >= v.horizon;
        let x = s[0] + q.ox, y = s[1] + q.oy, a = 1, extra = 0, flat = 0;
        if (place) { const r = place(q, s); if (!r) continue; x = r[0]; y = r[1]; a = r[2]; extra = r[3] || 0; flat = r[4] || 0; }
        else if (!q.on) continue;
        q.sx = x; q.sy = y;
        const d = clamp((s[2] - v.horizon) / (1 - v.horizon), 0, 1), m = Math.min(1, Math.hypot(q.ox, q.oy) / 16);
        const depth = p.land ? 0.32 + 0.68 * d : 0.05 + 0.14 * d;
        const z = (p.land ? 2.2 : 1.4) * sc + m * 1.2 + extra;
        ctx.globalAlpha = Math.min(1, alpha * a * (lerp(depth, 0.8, flat) + m * 0.4));
        ctx.drawImage(m > 0.3 ? inkS : dotS, x - z, y - z, z * 2, z * 2);
      }
      ctx.globalAlpha = 1;
    };
    const MOTES = Array.from({ length: CONFIG.motes }, () => ({ r: 1.14 + Math.pow(Math.random(), 1.6) * 0.75, la: Math.asin(Math.random() * 2 - 1), lo: Math.random() * TAU, sp: (0.05 + Math.random() * 0.14) * (Math.random() < 0.5 ? -1 : 1), ph: Math.random() * TAU, size: 0.6 + Math.random(), ox: 0, oy: 0, vx: 0, vy: 0, sx: -1e4, sy: -1e4 }));
    const drawMotes = (v, cx, cy, R, T, front, alpha = 1, spread = 1) => {
      if (alpha <= 0.001) return;
      const sc = Math.pow(R / 160, 0.4);
      for (const m of MOTES) {
        const lo = m.lo + T * m.sp, la = m.la + 0.12 * Math.sin(T * 0.6 + m.ph), r = 1 + (m.r - 1) * spread;
        const s = project(r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), r * Math.cos(la) * Math.cos(lo), v);
        if ((s[2] >= 0) !== front) continue;
        const x = s[0] + m.ox, y = s[1] + m.oy, z = m.size * (1.4 + 1.1 * (s[2] + 1) / 2) * sc;
        m.sx = x; m.sy = y;
        ctx.globalAlpha = alpha * (0.55 + 0.45 * Math.sin(T * 2.2 + m.ph * 3)) * (front ? 0.9 : 0.45);
        ctx.drawImage(m.size > 1.3 ? altS : inkS, x - z, y - z, z * 2, z * 2);
      }
      ctx.globalAlpha = 1;
    };
    const physics = (arr, k, x, y, active, rad, force, springMul = 1) => {
      const damp = Math.pow(CONFIG.damping, k);
      for (const q of arr) {
        if (active) {
          const dx = q.sx - x, dy = q.sy - y, d = Math.hypot(dx, dy);
          if (d < rad && d > 0.01) { const f = Math.pow(1 - d / rad, 2) * force * k; q.vx += (dx / d) * f; q.vy += (dy / d) * f; }
        }
        q.vx = (q.vx - q.ox * CONFIG.spring * springMul * k) * damp; q.vy = (q.vy - q.oy * CONFIG.spring * springMul * k) * damp;
        q.ox += q.vx * k; q.oy += q.vy * k;
      }
    };
    const impulse = (x, y, reach, power) => {
      for (const arr of [DUST, MOTES]) for (const q of arr) {
        const dx = q.sx - x, dy = q.sy - y, d = Math.hypot(dx, dy) || 1;
        if (d > reach) continue;
        const f = (1 - d / reach) * power; q.vx += (dx / d) * f; q.vy += (dy / d) * f;
      }
    };
    const FLOW = Array.from({ length: CONFIG.flow }, () => ({ x: 0, y: 0, lx: 0, ly: 0, cap: false, fresh: true }));
    let feed = 0, lastW = 0;
    const spawn = (f, anyX) => { f.x = anyX ? Math.random() * W : -10 - Math.random() * W * 0.15; f.y = Math.random() * H; f.lx = f.x; f.ly = f.y; f.cap = Math.random() < CONFIG.capture; f.fresh = false; };
    const draw = (t, dt) => {
      const T = t / 1000, k = clamp(dt / 16.7, 0.2, 3), cx = W * 0.56, cy = H * 0.57, R = Math.min(W, H) * CONFIG.size, Rm = R * 1.45, U = ((CONFIG.wind * Math.max(W, 400)) / 900) * k;
      if (lastW !== W) { FLOW.forEach((f) => spawn(f, true)); lastW = W; }
      const v = viewR(spin, CONFIG.tilt, R, cx, cy), pole = project(0, 1.08, 0, v);
      for (const f of FLOW) {
        f.lx = f.x; f.ly = f.y;
        const rx = f.x - cx, ry = f.y - cy, r2 = Math.max(rx * rx + ry * ry, Rm * Rm * 0.6), r4 = r2 * r2, m2 = Rm * Rm;
        let vx = U * (1 - (m2 * (rx * rx - ry * ry)) / r4), vy = U * ((-2 * m2 * rx * ry) / r4) + U * 0.18 * Math.sin(f.x * 0.012 + T * 0.8 + f.y * 0.004);
        if (f.cap && rx > -R * 1.7 && rx < R * 0.3 && ry < 0) {
          const dx = pole[0] - f.x, dy = pole[1] - f.y, d = Math.hypot(dx, dy) || 1, pull = clamp(1 - d / (R * 2), 0, 1) * 0.9;
          vx = lerp(vx, (dx / d) * U * 1.6, pull); vy = lerp(vy, (dy / d) * U * 1.6, pull);
          if (d < 10) { feed = Math.min(1.4, feed + 0.035); spawn(f, false); continue; }
        }
        if (inside) { const dx = f.x - px, dy = f.y - py, d = Math.hypot(dx, dy); if (d < 150 && d > 0.1) { const s = (1 - d / 150) * U * 3; vx += (dx / d) * s; vy += (dy / d) * s; } }
        f.x += vx; f.y += vy;
        if (f.x > W + 20 || f.y < -40 || f.y > H + 40 || Math.hypot(f.x - cx, f.y - cy) < R) spawn(f, false);
      }
      feed *= Math.pow(0.985, k);
      ctx.fillStyle = CONFIG.bg; ctx.fillRect(0, 0, W, H);
      drawStars(T, 0.7);
      ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
      const pA = new Path2D(), pB = new Path2D();
      for (const f of FLOW) { const P = f.cap ? pB : pA; P.moveTo(f.lx - (f.x - f.lx) * 3, f.ly - (f.y - f.ly) * 3); P.lineTo(f.x, f.y); }
      ctx.lineWidth = 1.2; ctx.strokeStyle = rgba(CONFIG.ink, 0.2); ctx.stroke(pA);
      ctx.lineWidth = 1.6; ctx.strokeStyle = rgba(CONFIG.color, 0.55); ctx.stroke(pB);
      ctx.globalCompositeOperation = "source-over"; ctx.lineCap = "butt";
      const f1 = Math.min(1, feed), amt = 0.55 + 0.45 * f1, gain = 0.75 + 0.75 * f1;
      drawAurora(v, R, T, amt, false, 1, gain);
      drawGlobe(cx, cy, R);
      drawDust(v, R, 0.85);
      poleGlow(v, cx, cy, R, amt * gain);
      drawAurora(v, R, T, amt, true, 1, gain);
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
