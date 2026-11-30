/* Radar Sweep — LIVE. Motion · MIT License · © 2026 CSRIFT
 * 사용: <RadarSweep blips={[{ bearing: 45, dist: 0.55, label: "A01" }]} />
 * bearing: 위쪽 0도·시계방향, dist: 0~1
 */
import { useEffect, useRef } from "react";

export default function RadarSweep({ blips = [], color = "60,240,138", period = 4000, rings = 4, style }) {
  const ref = useRef(null);
  const blipsRef = useRef(blips);
  blipsRef.current = blips;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    let raf = 0;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
    const C = (a) => `rgba(${color},${a})`;

    const frame = (t) => {
      const w = canvas.clientWidth, h = canvas.clientHeight, cx = w / 2, cy = h / 2;
      const r = Math.min(w, h) / 2 - 16;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#0B100D"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 1;
      for (let k = 1; k <= rings; k++) {
        ctx.strokeStyle = C(k === rings ? 0.35 : 0.14);
        ctx.beginPath(); ctx.arc(cx, cy, (r * k) / rings, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.strokeStyle = C(0.12);
      ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
      const sweep = ((t % period) / period) * 360;
      const g = ctx.createConicGradient(((sweep - 150) * Math.PI) / 180, cx, cy);
      g.addColorStop(0, C(0)); g.addColorStop(60 / 360, C(0.25)); g.addColorStop(60 / 360 + 0.0001, C(0)); g.addColorStop(1, C(0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.font = "9px ui-monospace, Menlo, Consolas, monospace";
      for (const b of blipsRef.current) {
        const since = ((sweep - b.bearing + 360) % 360) / 360;
        const ang = ((b.bearing - 90) * Math.PI) / 180;
        const x = cx + Math.cos(ang) * b.dist * r, y = cy + Math.sin(ang) * b.dist * r;
        ctx.fillStyle = C(Math.max(0.15, 1 - since * 1.4));
        ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
        if (b.label) ctx.fillText(b.label, x + 6, y - 4);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [color, period, rings]);

  return <canvas ref={ref} role="img" aria-label="레이더" style={{ display: "block", width: "100%", height: "100%", ...style }} />;
}
