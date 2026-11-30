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

export default function EarthLink() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const CONFIG = { color: "#3CF08A", points: 3400, speed: 0.1, tilt: 0.38, size: 0.38, lift: 0.18, packet: 0.2 };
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
    const city = [[37.57,126.98],[35.68,139.69],[1.35,103.82],[-33.87,151.21],[19.08,72.88],[25.2,55.27],[55.76,37.62],[51.51,-0.13],[6.52,3.38],[30.04,31.24],[40.71,-74],[37.77,-122.42],[19.43,-99.13],[-23.55,-46.63],[-26.2,28.05],[64.15,-21.94]].map((c) => sphere(c[0], c[1]));
    const pairs = [[0,1],[0,2],[2,3],[2,4],[4,5],[5,6],[6,7],[7,10],[10,11],[11,1],[10,13],[13,8],[8,9],[9,5],[14,9],[12,10],[7,15],[15,10],[3,1]];
    const arcs = pairs.map(([i, j]) => {
      const p = city[i], q = city[j], om = Math.acos(Math.max(-1, Math.min(1, dot(p, q)))), out = [];
      for (let k = 0; k <= 32; k++) {
        const s = k / 32, k1 = Math.sin((1 - s) * om) / Math.sin(om), k2 = Math.sin(s * om) / Math.sin(om), hh = 1 + CONFIG.lift * om * Math.sin(Math.PI * s);
        out.push([0, 1, 2].map((m) => (p[m] * k1 + q[m] * k2) * hh));
      }
      return out;
    });
    const frame = (t) => {
      raf = requestAnimationFrame(frame);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      const r = Math.min(w, h) * CONFIG.size, dist = 4, ct = t / 1000;
      const v = makeView(ct * CONFIG.speed + drag, CONFIG.tilt, dist, w / 2, h / 2, r * (dist - 1));
      const sr = (r * (dist - 1)) / Math.sqrt(dist * dist - 1);
      ctx.fillStyle = "#030604"; ctx.beginPath(); ctx.arc(w / 2, h / 2, sr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = CONFIG.color; ctx.lineWidth = 1; ctx.globalAlpha = 0.08;
      for (let la = -60; la <= 60; la += 30) ring(v, (a) => sphere(la, (a * 180) / Math.PI));
      for (let lo = -180; lo < 180; lo += 30) ring(v, (a) => sphere((a * 180) / Math.PI / 2, lo));
      ctx.fillStyle = CONFIG.color;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!p.land && i % 4) continue;
        const s = project(p.x, p.y, p.z, v);
        if (s[2] < v.horizon) continue;
        ctx.globalAlpha = p.land ? 0.18 + 0.4 * Math.max(0, s[2]) : 0.06;
        ctx.fillRect(s[0] - 1, s[1] - 1, 2, 2);
      }
      ctx.strokeStyle = CONFIG.color; ctx.lineWidth = 1;
      arcs.forEach((arc, ai) => {
        let prev = null;
        ctx.globalAlpha = 0.3; ctx.beginPath();
        arc.forEach((q) => {
          const s = project(q[0], q[1], q[2], v);
          if (s[2] > v.horizon * 0.6) { if (prev) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); prev = s; } else prev = null;
        });
        ctx.stroke();
        const ph = (((ct * CONFIG.packet + ai * 0.173) % 1) + 1) % 1;
        const idx = ph * (arc.length - 1), k = Math.floor(idx), f = idx - k, a = arc[k], b = arc[Math.min(k + 1, arc.length - 1)];
        const s = project(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, v);
        if (s[2] > v.horizon * 0.6) { ctx.globalAlpha = 1; ctx.fillStyle = "#c9ffe0"; ctx.beginPath(); ctx.arc(s[0], s[1], 2.2, 0, Math.PI * 2); ctx.fill(); }
      });
      city.forEach((c, i) => {
        const s = project(c[0], c[1], c[2], v);
        if (s[2] < v.horizon) return;
        const pulse = (ct * 0.6 + i * 0.13) % 1;
        ctx.fillStyle = CONFIG.color; ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(s[0], s[1], 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = CONFIG.color; ctx.globalAlpha = 0.5 * (1 - pulse);
        ctx.beginPath(); ctx.arc(s[0], s[1], 3 + pulse * 9, 0, Math.PI * 2); ctx.stroke();
      });
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);

    return () => { cancelAnimationFrame(raf); ro.disconnect(); AC.abort(); };
  }, []);
  return <canvas ref={ref} style={{ display: "block", width: "100%", height: "100%", touchAction: "none", cursor: "grab" }} />;
}
