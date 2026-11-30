import { useEffect, useRef, useState } from "react";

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

const TAU = Math.PI * 2;
const hexA = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
const ribbonSprite = (a, b) => {
  const c = document.createElement("canvas");
  c.width = 4; c.height = 256;
  const g = c.getContext("2d"), v = g.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, hexA(b, 0)); v.addColorStop(0.35, hexA(b, 0.16)); v.addColorStop(0.62, hexA(a, 0.45)); v.addColorStop(0.9, hexA(a, 0.95)); v.addColorStop(1, hexA(a, 0.25));
  g.fillStyle = v; g.fillRect(0, 0, 4, 256);
  return c;
};
const auroraRing = (g, dpr, spr, v, T, amt, front, n, lat, gl) => {
  g.globalCompositeOperation = "lighter";
  [[0, 1, 1, 0], [4.5, 0.7, 0.6, 2.1]].forEach(([dl, hh, aa, P], li) => {
    let pb = null, pt = null, pf = false;
    for (let i = 0; i <= n; i++) {
      const L = (i / n) * TAU;
      const la = lat + dl + 3.2 * Math.sin(L * 3 + T * 0.42 + P) + 1.6 * Math.sin(L * 7 - T * 0.77 + P);
      const b = sphere(la, (L * 180) / Math.PI + 6 * Math.sin(L * 5 + T * 0.55 + P));
      const sb = project(b[0] * 1.01, b[1] * 1.01, b[2] * 1.01, v);
      const e = 1.01 + (0.12 + 0.3 * (0.5 + 0.5 * Math.sin(L * 4 - T * 0.9 + P))) * hh * amt;
      const st = project(b[0] * e, b[1] * e, b[2] * e, v), f = sb[2] >= v.horizon;
      if (pb && f === front && pf === front) {
        g.globalAlpha = Math.min(1, gl * aa * (0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(L * 3 - T * 1.1 + P), 2)) * (0.6 + 0.4 * Math.sin(i * 12.9898 + li * 78.233) ** 2));
        g.setTransform(dpr * (st[0] - pt[0]), dpr * (st[1] - pt[1]), dpr * (pb[0] - pt[0]), dpr * (pb[1] - pt[1]), dpr * pt[0], dpr * pt[1]);
        g.drawImage(spr, 0, 0, 1.15, 1);
      }
      pb = sb; pt = st; pf = f;
    }
  });
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
};
const drawLumi = (g, dpr, spr, pts, S, T, wake, color) => {
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, S, S);
  const R = S * 0.29, cx = S / 2, cy = S * 0.6, v = makeView(T * (0.2 + 0.5 * wake), 0.42, 4, cx, cy, R * Math.sqrt(15));
  const amt = 0.45 + 0.55 * wake, gl = 0.7 + 0.6 * wake;
  auroraRing(g, dpr, spr, v, T, amt, false, 72, 57, gl);
  g.fillStyle = "#0E1210"; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
  g.strokeStyle = hexA(color, 0.35); g.lineWidth = 0.8; g.stroke();
  g.fillStyle = color;
  for (const p of pts) {
    const s = project(p.x, p.y, p.z, v);
    if (s[2] < v.horizon) continue;
    g.globalAlpha = 0.35 + 0.6 * ((s[2] - v.horizon) / (1 - v.horizon));
    g.fillRect(s[0] - 0.6, s[1] - 0.6, 1.2, 1.2);
  }
  g.globalAlpha = 1;
  auroraRing(g, dpr, spr, v, T, amt, true, 72, 57, gl);
};
const drawSky = (g, dpr, spr, w, h, T, motes, color) => {
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  g.globalCompositeOperation = "lighter";
  [[0, 1, 1], [1.7, 0.7, 0.55]].forEach(([P, hh, aa]) => {
    let pb = null, pt = null;
    const n = Math.max(20, Math.round(w / 5));
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * w, base = h * 0.88 + 7 * Math.sin(x * 0.02 + T * 0.8 + P) + 3 * Math.sin(x * 0.07 - T * 1.4 + P);
      const top = base - h * hh * (0.42 + 0.35 * (0.5 + 0.5 * Math.sin(x * 0.013 - T * 0.6 + P)));
      if (pb) {
        g.globalAlpha = aa * (0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(x * 0.03 - T * 1.2 + P), 2)) * (0.6 + 0.4 * Math.sin(i * 12.9898 + P * 7) ** 2);
        g.setTransform(dpr * (x - pt[0]), dpr * (top - pt[1]), dpr * (pb[0] - pt[0]), dpr * (pb[1] - pt[1]), dpr * pt[0], dpr * pt[1]);
        g.drawImage(spr, 0, 0, 1.15, 1);
      }
      pb = [x, base]; pt = [x, top];
    }
  });
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1;
  g.fillStyle = color;
  for (const m of motes) {
    const x = ((m[0] * w + T * m[2] * 12) % (w + 10)) - 5, y = m[1] * h + Math.sin(T * 0.9 + m[3]) * 4;
    g.globalAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(T * 2 + m[3]));
    g.beginPath(); g.arc(x, y, m[4], 0, TAU); g.fill();
  }
  g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
};

const CSS = `
  .lm { --ink: #ECE9E2; --sub: #8F948F; --accent: #8FDCAE; --line: rgba(255, 255, 255, .08); --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; --ease: cubic-bezier(.76, 0, .24, 1); position: fixed; right: 28px; bottom: 28px; z-index: 20; color: var(--ink); font-family: var(--sans); }
  .lm-fab { position: relative; display: block; width: 76px; height: 76px; padding: 0; border-radius: 50%; border: 1px solid var(--line); background: #0B0D0C; box-shadow: 0 16px 40px rgba(0, 0, 0, .5); cursor: pointer; transition: transform .5s cubic-bezier(.2, .8, .2, 1), border-color .3s; }
  .lm-fab:hover { transform: translateY(-2px) scale(1.04); border-color: rgba(143, 220, 174, .35); }
  .lm-open .lm-fab { border-color: rgba(143, 220, 174, .55); }
  .lm-fab canvas { display: block; width: 100%; height: 100%; border-radius: 50%; }
  .lm-fab:focus-visible, .lm-link:focus-visible, .lm-foot a:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .lm-bubble { position: absolute; right: 90px; bottom: 22px; padding: 10px 15px; border-radius: 16px 16px 4px 16px; background: var(--ink); color: #0A0B0A; font: 500 14px var(--sans); white-space: nowrap; opacity: 0; transform: translateX(8px) scale(.96); transform-origin: right bottom; pointer-events: none; transition: opacity .35s, transform .5s cubic-bezier(.2, .8, .2, 1); }
  .lm-bubble.on { opacity: 1; transform: none; }
  .lm-panel { position: absolute; right: 0; bottom: 92px; width: min(300px, calc(100vw - 40px)); overflow: hidden; border-radius: 24px; border: 1px solid var(--line); background: #0E100F; box-shadow: 0 30px 70px rgba(0, 0, 0, .55); clip-path: circle(0px at calc(100% - 38px) calc(100% + 54px)); visibility: hidden; transition: clip-path .7s var(--ease), visibility 0s .7s; }
  .lm-open .lm-panel { clip-path: circle(160% at calc(100% - 38px) calc(100% + 54px)); visibility: visible; transition: clip-path .7s var(--ease), visibility 0s; }
  .lm-sky { display: block; width: 100%; height: 118px; }
  .lm-head { position: absolute; top: 18px; left: 22px; display: grid; gap: 2px; }
  .lm-head b { font: 500 22px var(--serif); }
  .lm-head span { font: 500 10px var(--sans); letter-spacing: .2em; text-transform: uppercase; color: var(--sub); }
  .lm-list { margin: 0; padding: 4px 10px 8px; list-style: none; }
  .lm-link { display: flex; align-items: center; justify-content: space-between; padding: 9px 12px; border-radius: 14px; color: var(--ink); text-decoration: none; font: 400 24px/1.2 var(--serif); letter-spacing: -.01em; opacity: 0; transform: translateY(12px); transition: opacity .45s, transform .6s cubic-bezier(.2, .8, .2, 1), background .25s; }
  .lm-open .lm-link { opacity: 1; transform: none; transition-delay: calc(.2s + var(--i) * .05s), calc(.2s + var(--i) * .05s), 0s; }
  .lm-link:hover { background: rgba(255, 255, 255, .04); }
  .lm-link i { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); transform: scale(0); transition: transform .4s cubic-bezier(.2, .8, .2, 1); }
  .lm-link:hover i, .lm-link:focus-visible i, .lm-link[aria-current="page"] i { transform: scale(1); }
  .lm-foot { display: flex; justify-content: space-between; padding: 12px 22px 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--sub); }
  .lm-foot a { color: var(--accent); text-decoration: none; }
  @media (prefers-reduced-motion: reduce) { .lm-panel, .lm-link, .lm-bubble, .lm-fab { transition: none !important; } }
`;

export default function LumiMenu({ items = ["Home", "Motions", "Intros", "Menus", "Contact"], active = 0, color = "#8FDCAE", alt = "#A99BFF", greeting = "Need a hand?", email = "hello@example.com", onSelect = () => {} }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(active);
  const [bubble, setBubble] = useState(false);
  const panelRef = useRef(null), fabRef = useRef(null), faceRef = useRef(null), skyRef = useRef(null), linksRef = useRef([]), rootRef = useRef(null);
  const state = useRef({ open: false, hover: false });

  useEffect(() => {
    state.current.open = open;
    if (panelRef.current) panelRef.current.inert = !open;
    if (open) setBubble(false);
  }, [open]);

  useEffect(() => {
    if (!greeting) return undefined;
    const a = setTimeout(() => setBubble(true), 700), b = setTimeout(() => setBubble(false), 5200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [greeting]);

  useEffect(() => {
    const onKey = (e) => {
      if (!state.current.open) return;
      if (e.key === "Escape") { setOpen(false); fabRef.current.focus(); return; }
      if (e.key !== "Tab") return;
      const f = [...panelRef.current.querySelectorAll("a"), fabRef.current], i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    };
    const onDown = (e) => { if (state.current.open && rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, []);

  useEffect(() => {
    const face = faceRef.current, sky = skyRef.current, fg = face.getContext("2d"), sg = sky.getContext("2d");
    const spr = ribbonSprite(color, alt), pts = earthPoints(900).filter((p) => p.land);
    const motes = Array.from({ length: 26 }, () => [Math.random(), 0.15 + Math.random() * 0.7, 0.3 + Math.random(), Math.random() * 6.28, 0.6 + Math.random() * 1.1]);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dpr = 1, T = 0, last = 0, wake = 0.3, raf = 0;
    const fit = () => { dpr = Math.min(2, window.devicePixelRatio || 1); for (const c of [face, sky]) { c.width = Math.max(1, c.clientWidth * dpr); c.height = Math.max(1, c.clientHeight * dpr); } };
    const ro = new ResizeObserver(fit); ro.observe(face); ro.observe(sky); fit();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      if (!reduce) T += dt;
      wake += ((state.current.open || state.current.hover ? 1 : 0.3) - wake) * Math.min(1, dt * 5);
      drawLumi(fg, dpr, spr, pts, face.clientWidth, T, wake, color);
      if (state.current.open) drawSky(sg, dpr, spr, sky.clientWidth, sky.clientHeight, T, motes, color);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [color, alt]);

  const toggle = () => {
    setOpen((o) => {
      const n = !o;
      if (n) setTimeout(() => { const l = linksRef.current[current]; if (l) l.focus({ preventScroll: true }); }, 320);
      return n;
    });
  };
  const pick = (e, i, name) => {
    e.preventDefault();
    setCurrent(i);
    onSelect(i, name);
    setTimeout(() => { setOpen(false); fabRef.current.focus({ preventScroll: true }); }, 220);
  };

  return (
    <div ref={rootRef} className={"lm" + (open ? " lm-open" : "")} style={{ "--accent": color }}>
      <style>{CSS}</style>
      <div className={"lm-bubble" + (bubble && !open ? " on" : "")} role="status">{greeting}</div>
      <nav ref={panelRef} className="lm-panel" id="lm-panel" aria-label="Main">
        <canvas ref={skyRef} className="lm-sky" aria-hidden="true" />
        <div className="lm-head"><b>Lumi</b><span>LIVE. guide</span></div>
        <ul className="lm-list">
          {items.map((name, i) => (
            <li key={name}>
              <a ref={(el) => { linksRef.current[i] = el; }} className="lm-link" href="#" style={{ "--i": i }} aria-current={i === current ? "page" : undefined} onClick={(e) => pick(e, i, name)}>
                <span>{name}</span><i aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        <div className="lm-foot"><span>© 2026 CSRIFT</span><a href={"mailto:" + email}>Say hi</a></div>
      </nav>
      <button ref={fabRef} className="lm-fab" type="button" aria-expanded={open} aria-controls="lm-panel" aria-label={open ? "Close menu" : "Open menu"} onClick={toggle} onPointerEnter={() => { state.current.hover = true; }} onPointerLeave={() => { state.current.hover = false; }}>
        <canvas ref={faceRef} aria-hidden="true" />
      </button>
    </div>
  );
}
