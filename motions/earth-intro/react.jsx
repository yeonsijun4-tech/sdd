/* Earth Intro — LIVE. Motion · MIT License · © 2026 CSRIFT
 * 사용:
 *   <EarthIntro onDone={() => console.log("done")}>
 *     <YourFirstScreen />
 *   </EarthIntro>
 * 인트로가 끝나면 children이 그대로 남아요. 화면을 누르면 건너뛰어요.
 */
import { useEffect, useRef, useState } from "react";

// ── 지구 데이터: 2도 간격(가로 180 × 세로 90) 육지 지도. 칸마다 1비트, 줄마다 23바이트 ──
const LAND_B64 = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAf/3///AAAAAAAAAAAAAAAAAAAAAAAAAA////+AAAAAAAAAAAAAAAAAAAAAAH/gC////4AAAAAAAAA8AAAAAAAAAAAH///gB///gAAAAAAAA/+AAAAAAAAAAA///+AD//+AAAAAAAf///4AAAAAAAAAAAAAPgP//wAAAAAAH//////4AAAAf//4AAD/wf/+AAAf4AD/////////8AH/////4P/h/8AAAH/////////////wA//////gf+D/A/AA//////////////AB/////+A4AHwD4AP/////////////4AH/////8B4APAAAD/////////////+AAP/////wH+AAAAAP/////////////gAA/AH///gf8AAAAYH//////////wHwAABAAP///7/wAAADw///////////AOAAAAAAP/////wAAAfn//////////4AwAAAAAAf/////AAAB////////////wCAAAAAAB/////8AAAAf///////////AAAAAAAAD/////gAAAD///////////8AAAAAAAAP////4AAAAH///////////uAAAAAAAA////+AAAAD///////////84AAAAAAAD////gAAAAfgz/////////CAAAAAAAAP///8AAAAB+Av////////8IAAAAAAAAf///gAAAAHzgX///////5hgAAAAAAAB///+AAAAAP/AH///////G+AAAAAAAAD///wAAAAA/8AH//////+HAAAAAAAAAD//8AAAAAH///f//////4QAAAAAAAAAH//wAAAAAf//////////gAAAAAAAAAAf+BgAAAAD//////////+AAAAAAAAAAA/wEAAAAAf//////////4AAAAAAAAAAB/AAAAAAD/////+D///+gAAAAAAAAAAB8bwAAAAP/////8H///AAAAAAAAAAAAD7g8AAAB////7/gP4fwAAAAAAAAAAAAD+AAAAAH/////8A/B/AwAAAAAAAAAAAD8AAAAAf////fAB4B8DAAAAAAAAAAAAD4AAAAA/////wAHgH4OAAAAAAAAAAAABgwAAAB/////wAOAfg4AAAAAAAAAAAADv4AAAH/////AA4BIDgAAAAAAAAAAAAH/8AAAP////4ABgGAHAAAAAAAAAAAAAH/8AAAP////gAABMCAAAAAAAAAAAAAAf/4AAAAP//8AAADwcAAAAAAAAAAAAAD//gAAAA///AAAAGHyAAAAAAAAAAAAAP//gAAAD//4AAAAMfwAAAAAAAAAAAAA///wAAAH//gAAAAZ7DwAAAAAAAAAAAD///wAAAP/8AAAABgIH4AAAAAAAAAAAP///gAAA//wAAAAB4APwAAAAAAAAAAA///+AAAD//gAAAAAAAfgAAAAAAAAAAB///wAAAP/+AAAAAAAAAAAAAAAAAAAAD///AAAA//4gAAAAAB5AAAAAAAAAAAAP//4AAAD//mAAAAAAfuAAAAAAAAAAAAP//gAAAP/88AAAAAH/4AAAAAAAAAAAAf/+AAAA//jgAAAAA//wAAAAAAAAAAAB//wAAAD/8OAAAAAH//gAAAAAAAAAAAP/+AAAAH/w4AAAAB///AAAAAAAAAAAA//wAAAAf/DAAAAAH//+AAAAAAAAAAAD/+AAAAB/4AAAAAAf//4AAAAAAAAAAAP/wAAAAD/gAAAAAB///gAAAAAAAAAAA/+AAAAAP8AAAAAAH//+AAAAAAAAAAAD/4AAAAAfAAAAAAAf//4AAAAAAAAAAAP/AAAAAB4AAAAAAA8H/ACAAAAAAAAAA/wAAAAAAAAAAAAAAAH8AOAAAAAAAAAH/AAAAAAAAAAAAAAAAPAAYAAAAAAAAAfgAAAAAAAAAAAAAAAAEADAAAAAAAAAB8AAAAAAAAAAAAAAAAAwAYAAAAAAAAAHwAAAAAAAAAAAAAAAAAADAAAAAAAAAAfAAAAAAAAAAAAAAAAAAAQAAAAAAAAAD4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgAAAAAAAAA//////wAAAAAAAAAAAAA+AAAAAAAf///////////8AAAAAAAAD/4AAAB///////////////wAAAAAAP///+AAH////////////////AAAAH/////////////////////////8AD////////////////////////////w//////////////////////////////D/////////////////////////////8P/////////////////////////////w//////////////////////////////D/////////////////////////////8P/////////////////////////////w";
const LAND = Uint8Array.from(atob(LAND_B64), (c) => c.charCodeAt(0));
function isLand(lat, lon) {
  const i = Math.min(179, Math.max(0, Math.floor(((lon + 180) / 360) * 180)));
  const j = Math.min(89, Math.max(0, Math.floor(((90 - lat) / 180) * 90)));
  return (LAND[j * 23 + (i >> 3)] >> (7 - (i & 7))) & 1;
}
// 구 위에 고르게 뿌린 점(피보나치 배치)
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
// 위도·경도 → 단위 구 좌표
function sphere(lat, lon) {
  const a = (lat * Math.PI) / 180, b = (lon * Math.PI) / 180;
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
}
// 회전(yaw: 세로축, pitch: 가로축) + 원근 투영 → [화면 x, 화면 y, 앞쪽 깊이]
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


const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const lerp = (a, b, t) => a + (b - a) * t;

export default function EarthIntro({ children, onDone, total = 4700, pass: passAt = 3900, color = "#3CF08A", points = 4800 }) {
  const canvasRef = useRef(null);
  const appRef = useRef(null);
  const skipRef = useRef(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const app = appRef.current;
    const ctx = canvas.getContext("2d");
    const pts = earthPoints(points);
    let target = [0, 0];
    for (let k = 0; k < 40; k++) {
      const la = Math.random() * 110 - 50, lo = Math.random() * 360 - 180;
      target = [la, lo];
      if (isLand(la, lo)) break;
    }
    const dir = Math.random() < 0.5 ? 1 : -1;
    const yaw0 = Math.random() * Math.PI * 2;
    let start = 0, raf = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const frame = (now) => {
      if (!start) start = now;
      let t = now - start;
      if (skipRef.current && t < passAt) { start = now - passAt; t = passAt; }
      const w = canvas.clientWidth, h = canvas.clientHeight, cx = w / 2, cy = h / 2;

      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);

      const fade = 1 - Math.pow(1 - seg(t, 0, 700), 3);
      const align = ease(seg(t, 1100, 2500));
      const spinAt = yaw0 + dir * 1.1 * 0.55;
      const want = (-target[1] * Math.PI) / 180;
      const tgt = want + 2 * Math.PI * Math.round((spinAt - want) / (2 * Math.PI));
      const yaw = lerp(yaw0 + ((dir * t) / 1000) * 0.55, tgt, align);
      const pitch = lerp(0.32, (target[0] * Math.PI) / 180, align);
      const zoom = ease(seg(t, 2100, 4200));
      const dist = lerp(3.4, 1.035, zoom);
      const r = Math.min(w, h) * 0.36;
      const v = makeView(yaw, pitch, dist, cx, cy, r * 2.4);
      const digital = seg(t, 2300, 3600);

      const sr = (r * 2.4) / Math.sqrt(Math.max(0.0004, dist * dist - 1));
      if (sr < Math.max(w, h) * 3) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, sr);
        g.addColorStop(0, `rgba(12,42,51,${fade * (1 - digital)})`);
        g.addColorStop(1, `rgba(3,9,11,${fade})`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, sr, 0, Math.PI * 2); ctx.fill();
      }

      const dot = 2.4 * (1 + zoom * 2.2);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!p.land && i % 3) continue;
        const s = project(p.x, p.y, p.z, v);
        if (s[2] < v.horizon || s[0] < -20 || s[0] > w + 20 || s[1] < -20 || s[1] > h + 20) continue;
        let col;
        if (!p.land) col = digital > 0.5 ? "24,74,46" : "28,74,88";
        else if (digital > 0.5) col = "60,240,138";
        else { const la = Math.abs(p.lat); col = la > 62 ? "221,231,234" : la >= 14 && la <= 34 ? "181,154,98" : "79,154,94"; }
        ctx.globalAlpha = p.land ? fade : fade * 0.55;
        ctx.fillStyle = `rgb(${col})`;
        ctx.fillRect(s[0] - dot / 2, s[1] - dot / 2, dot, dot);
      }
      ctx.globalAlpha = 1;

      if (digital > 0) {
        ctx.fillStyle = color;
        for (let i = 0; i < 90; i++) {
          const a = (i * 2.399963) % (Math.PI * 2);
          const ph = ((t / 1000) * (0.35 + (i % 7) * 0.09) + i * 0.137) % 1;
          const rr = ph * Math.max(w, h) * 0.75;
          ctx.globalAlpha = digital * (1 - ph) * 0.8;
          ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1.4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      const typing = seg(t, 1500, 2600);
      if (typing > 0) {
        const [la, lo] = target;
        const label = `TARGET  ${Math.abs(la).toFixed(2)}${la >= 0 ? "N" : "S"}  ${Math.abs(lo).toFixed(2)}${lo >= 0 ? "E" : "W"}`;
        ctx.font = "11px ui-monospace, Menlo, Consolas, monospace";
        ctx.fillStyle = color;
        ctx.globalAlpha = fade * (1 - seg(t, 3900, 4300));
        ctx.fillText(label.slice(0, Math.floor(label.length * typing)), cx - ctx.measureText(label).width / 2, h * 0.82);
        ctx.globalAlpha = 1;
      }

      const pass = ease(seg(t, passAt, total));
      if (pass > 0) {
        const ir = (pass * Math.hypot(w, h)) / 2 * 1.04;
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath(); ctx.arc(cx, cy, ir, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = color; ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.85 * (1 - pass);
        ctx.beginPath(); ctx.arc(cx, cy, ir, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (app) {
        app.style.transform = `scale(${1.12 - 0.12 * pass})`;
        app.style.opacity = String(0.35 + 0.65 * pass);
      }

      if (t >= total) { setDone(true); onDone && onDone(); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: "#050706" }}>
      <div ref={appRef} style={{ position: "absolute", inset: 0, transform: done ? "none" : "scale(1.12)", opacity: done ? 1 : 0.35 }}>
        {children}
      </div>
      {!done && (
        <canvas
          ref={canvasRef}
          onClick={() => { skipRef.current = true; }}
          aria-label="인트로, 누르면 건너뛰어요"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", cursor: "pointer" }}
        />
      )}
    </div>
  );
}
