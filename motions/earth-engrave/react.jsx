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

export default function EarthEngrave() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const CONFIG = { color: "#8FDCAE", ink: "#ECE9E2", bg: "#0A0B0A", speed: 0.06, tilt: 0.34, size: 0.32, step: 1.8, weight: 1 };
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
    const runs = [];
    for (let lat = -78; lat <= 80; lat += CONFIG.step) {
      let start = null;
      for (let lon = -180; lon <= 180; lon += 1.5) {
        const on = lon < 180 && isLand(lat, lon);
        if (on && start === null) start = lon;
        if (!on && start !== null) { runs.push([lat, start, lon]); start = null; }
      }
    }
    const ALPHA = [0.16, 0.34, 0.55, 0.8];
    const draw = () => {
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * CONFIG.size;
      ctx.fillStyle = CONFIG.bg; ctx.fillRect(0, 0, W, H);
      const v = viewR(spin, CONFIG.tilt, R, cx, cy);
      const dg = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, 0, cx, cy, R);
      dg.addColorStop(0, "#131614"); dg.addColorStop(1, "#0B0C0B");
      ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      const grat = new Path2D();
      const line = (fn, n) => {
        let prev = false;
        for (let i = 0; i <= n; i++) {
          const q = fn(i / n), s = project(q[0], q[1], q[2], v), on = s[2] >= v.horizon;
          if (on && prev) grat.lineTo(s[0], s[1]); else if (on) grat.moveTo(s[0], s[1]);
          prev = on;
        }
      };
      for (let lo = 0; lo < 360; lo += 15) line((u) => sphere(lerp(-90, 90, u), lo), 72);
      for (let la = -75; la <= 75; la += 15) line((u) => sphere(la, u * 360), 120);
      ctx.lineWidth = 0.8; ctx.strokeStyle = rgba(CONFIG.color, 0.13); ctx.stroke(grat);
      const B = ALPHA.map(() => new Path2D());
      for (const [lat, a, b] of runs) {
        let prev = null;
        for (let lon = a; lon <= b + 0.01; lon += 1.5) {
          const q = sphere(lat, Math.min(lon, b)), s = project(q[0], q[1], q[2], v);
          if (s[2] < v.horizon) { prev = null; continue; }
          if (prev) {
            const d = ((s[2] + prev[2]) / 2 - v.horizon) / (1 - v.horizon), P = B[Math.min(3, Math.floor(d * 4))];
            P.moveTo(prev[0], prev[1]); P.lineTo(s[0], s[1]);
          }
          prev = s;
        }
      }
      ctx.lineWidth = CONFIG.weight; ctx.lineCap = "round";
      B.forEach((P, i) => { ctx.strokeStyle = rgba(CONFIG.ink, ALPHA[i]); ctx.stroke(P); });
      ctx.lineCap = "butt"; ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(CONFIG.ink, 0.3); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = rgba(CONFIG.ink, 0.08); ctx.beginPath(); ctx.arc(cx, cy, R * 1.06, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2, l = i % 6 ? 3 : 7;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 1.06, cy + Math.sin(a) * R * 1.06); ctx.lineTo(cx + Math.cos(a) * (R * 1.06 + l), cy + Math.sin(a) * (R * 1.06 + l)); ctx.stroke();
      }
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
