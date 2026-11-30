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

export default function EarthOrbit() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const CONFIG = { color: "#3CF08A", points: 3200, speed: 0.12, tilt: 0.38, size: 0.34, orbit: 1.55, inc: 0.55, period: 16, trail: 3.2 };
    const ctx = canvas.getContext("2d");
    const pts = earthPoints(CONFIG.points);
    const AC = new AbortController();
    let drag = 0, dragging = false, lastX = 0, raf = 0;
    const resize = () => { const dpr = window.devicePixelRatio || 1; canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
    canvas.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); }, { signal: AC.signal });
    canvas.addEventListener("pointermove", (e) => { if (!dragging) return; drag += ((e.clientX - lastX) / canvas.clientWidth) * 3; lastX = e.clientX; }, { signal: AC.signal });
    canvas.addEventListener("pointerup", () => { dragging = false; }, { signal: AC.signal });
    const ring = (v, fn, n = 96) => { ctx.beginPath(); let prev = false; for (let i = 0; i <= n; i++) { const p = fn((i / n) * Math.PI * 2); const s = project(p[0], p[1], p[2], v); const ok = s[2] >= v.horizon; if (ok && prev) ctx.lineTo(s[0], s[1]); else if (ok) ctx.moveTo(s[0], s[1]); prev = ok; } ctx.stroke(); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const trail = [];
    const orb = (a) => [CONFIG.orbit * Math.cos(a), CONFIG.orbit * Math.sin(a) * Math.sin(CONFIG.inc), CONFIG.orbit * Math.sin(a) * Math.cos(CONFIG.inc)];
    const frame = (t) => {
      raf = requestAnimationFrame(frame);
      const w = canvas.clientWidth, h = canvas.clientHeight, cx = w / 2, cy = h / 2;
      ctx.clearRect(0, 0, w, h);
      const r = Math.min(w, h) * CONFIG.size, dist = 4, ct = t / 1000;
      const f = r * (dist - 1), sr = f / Math.sqrt(dist * dist - 1);
      const v = makeView(ct * CONFIG.speed + drag, CONFIG.tilt, dist, cx, cy, f);
      const vo = makeView(0, CONFIG.tilt, dist, cx, cy, f);
      const hidden = (s) => s[2] < 0 && Math.hypot(s[0] - cx, s[1] - cy) < sr;
      ctx.fillStyle = "#030604"; ctx.beginPath(); ctx.arc(cx, cy, sr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = CONFIG.color; ctx.lineWidth = 1; ctx.globalAlpha = 0.09;
      for (let la = -60; la <= 60; la += 30) ring(v, (a) => sphere(la, (a * 180) / Math.PI));
      for (let lo = -180; lo < 180; lo += 30) ring(v, (a) => sphere((a * 180) / Math.PI / 2, lo));
      ctx.fillStyle = CONFIG.color;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!p.land && i % 4) continue;
        const s = project(p.x, p.y, p.z, v);
        if (s[2] < v.horizon) continue;
        ctx.globalAlpha = p.land ? 0.28 + 0.55 * Math.max(0, s[2]) : 0.08;
        ctx.fillRect(s[0] - 1, s[1] - 1, 2, 2);
      }
      ctx.strokeStyle = CONFIG.color; ctx.lineWidth = 1;
      let prev = project(...orb(0), vo);
      for (let i = 1; i <= 240; i++) {
        const s = project(...orb((i / 240) * Math.PI * 2), vo);
        ctx.globalAlpha = hidden(s) ? 0.03 : 0.14;
        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(s[0], s[1]); ctx.stroke();
        prev = s;
      }
      const a = (ct / CONFIG.period) * Math.PI * 2;
      const head = orb(a);
      trail.push({ p: head, t: ct });
      while (trail.length && ct - trail[0].t > CONFIG.trail) trail.shift();
      let last = null;
      for (const q of trail) {
        const s = project(q.p[0], q.p[1], q.p[2], vo);
        const k = 1 - (ct - q.t) / CONFIG.trail;
        if (last) {
          ctx.globalAlpha = (hidden(s) ? 0.1 : 0.85) * k * k;
          ctx.lineWidth = 0.6 + 1.8 * k;
          ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(s[0], s[1]); ctx.stroke();
        }
        last = s;
      }
      const hs = project(head[0], head[1], head[2], vo);
      const behind = hidden(hs);
      const dx = hs[0] - last[0], dy = hs[1] - last[1], dl = Math.hypot(dx, dy) || 1;
      const nx = -dy / dl, ny = dx / dl;
      const g = ctx.createRadialGradient(hs[0], hs[1], 0, hs[0], hs[1], 14);
      g.addColorStop(0, "rgba(60,240,138,0.5)"); g.addColorStop(1, "rgba(60,240,138,0)");
      ctx.globalAlpha = behind ? 0.12 : 1;
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hs[0], hs[1], 14, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#c9ffe0"; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(hs[0] + nx * 5, hs[1] + ny * 5); ctx.lineTo(hs[0] - nx * 5, hs[1] - ny * 5); ctx.stroke();
      ctx.fillStyle = "#c9ffe0"; ctx.fillRect(hs[0] - 1.5, hs[1] - 1.5, 3, 3);
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);

    return () => { cancelAnimationFrame(raf); ro.disconnect(); AC.abort(); };
  }, []);
  return <canvas ref={ref} style={{ display: "block", width: "100%", height: "100%", touchAction: "none", cursor: "grab" }} />;
}
