import { useCallback, useEffect, useRef, useState } from "react";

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

const CSS = `
  .gm { --bg: #0A0B0A; --panel: #0E100F; --ink: #ECE9E2; --sub: #8F948F; --accent: #8FDCAE; --line: rgba(255, 255, 255, .08); --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; --ease: cubic-bezier(.76, 0, .24, 1); color: var(--ink); font-family: var(--sans); }
  * { box-sizing: border-box; }
  .gm-bar { position: fixed; inset: 0 0 auto 0; z-index: 3; display: flex; align-items: center; justify-content: space-between; padding: 22px clamp(20px, 4vw, 44px); pointer-events: none; }
  .gm-bar > * { pointer-events: auto; }
  .gm-brand { display: inline-flex; align-items: center; gap: 10px; font: 500 20px var(--serif); letter-spacing: .01em; color: var(--ink); text-decoration: none; }
  .gm-brand i { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 12px var(--accent); }
  .gm-btn { position: relative; display: grid; place-items: center; width: 52px; height: 52px; padding: 0; border-radius: 50%; border: 1px solid var(--line); background: rgba(255, 255, 255, .03); cursor: pointer; transition: border-color .3s, background .45s var(--ease); }
  .gm-btn:hover { border-color: rgba(255, 255, 255, .26); }
  .gm-btn span { position: absolute; width: 18px; height: 1.5px; border-radius: 2px; background: var(--ink); transition: transform .6s var(--ease), background .45s; }
  .gm-btn span:first-child { transform: translateY(-4px); }
  .gm-btn span:last-child { transform: translateY(4px); }
  .gm-open .gm-btn { background: var(--ink); border-color: var(--ink); }
  .gm-open .gm-btn span { background: var(--bg); }
  .gm-open .gm-btn span:first-child { transform: rotate(45deg); }
  .gm-open .gm-btn span:last-child { transform: rotate(-45deg); }
  .gm-btn:focus-visible, .gm-link:focus-visible, .gm-foot a:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
  .gm-panel { position: fixed; inset: 0; z-index: 2; display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); align-items: center; padding: 96px clamp(20px, 6vw, 80px) 84px; background: radial-gradient(70% 80% at 80% 50%, rgba(143, 220, 174, .06), transparent 70%), var(--panel); clip-path: circle(0px at var(--x, 100%) var(--y, 0%)); visibility: hidden; transition: clip-path .9s var(--ease), visibility 0s .9s; }
  .gm-open .gm-panel { clip-path: circle(150vmax at var(--x, 100%) var(--y, 0%)); visibility: visible; transition: clip-path .9s var(--ease), visibility 0s; }
  .gm-list { margin: 0; padding: 0; list-style: none; }
  .gm-list li { overflow: hidden; }
  .gm-link { display: inline-flex; align-items: baseline; gap: 18px; padding: 2px 0; color: var(--ink); text-decoration: none; font: 400 clamp(32px, 7.4vh, 76px)/1.1 var(--serif); letter-spacing: -.02em; transform: translateY(110%); transition: transform .9s var(--ease), opacity .35s, color .35s; }
  .gm-link small { font: 500 11px var(--sans); letter-spacing: .18em; color: var(--sub); transform: translateY(-1.3em); }
  .gm-link::after { content: ""; align-self: center; width: 8px; height: 8px; margin-left: 4px; border-radius: 50%; background: var(--accent); transform: scale(0); transition: transform .45s var(--ease); }
  .gm-link:hover::after, .gm-link:focus-visible::after, .gm-link[aria-current="page"]::after { transform: scale(1); }
  .gm-open .gm-link { transform: none; transition-delay: calc(.28s + var(--i) * .07s), 0s, 0s; }
  .gm-list:hover .gm-link { opacity: .3; }
  .gm-list .gm-link:hover { opacity: 1; font-style: italic; }
  .gm-side { justify-self: center; display: grid; justify-items: center; gap: 18px; opacity: 0; transform: translateY(24px) scale(.96); transition: opacity .5s, transform .9s var(--ease); }
  .gm-open .gm-side { opacity: 1; transform: none; transition-delay: .45s; }
  .gm-side canvas { display: block; width: min(30vw, 46vh, 300px); aspect-ratio: 1; }
  .gm-side p { margin: 0; font: 500 11px var(--sans); letter-spacing: .22em; text-transform: uppercase; color: var(--sub); }
  .gm-foot { position: absolute; left: clamp(20px, 6vw, 80px); right: clamp(20px, 6vw, 80px); bottom: 26px; display: flex; justify-content: space-between; gap: 16px; padding-top: 18px; border-top: 1px solid var(--line); font-size: 13px; color: var(--sub); opacity: 0; transition: opacity .5s; }
  .gm-open .gm-foot { opacity: 1; transition-delay: .6s; }
  .gm-foot a { color: var(--ink); text-decoration: none; }
  @media (max-width: 720px) { .gm-panel { grid-template-columns: 1fr; } .gm-side { display: none; } }
  @media (prefers-reduced-motion: reduce) { .gm-panel, .gm-link, .gm-side, .gm-foot, .gm-btn, .gm-btn span { transition: none !important; } }
`;

export default function GlobeMenu({ items = ["Home", "Motions", "Intros", "Journal", "Contact"], active = 0, brand = "LIVE.", color = "#8FDCAE", email = "hello@example.com", points = 2600, onSelect = () => {} }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(active);
  const rootRef = useRef(null), btnRef = useRef(null), panelRef = useRef(null), cvRef = useRef(null), linksRef = useRef([]), openRef = useRef(false);

  const toggle = useCallback((next) => {
    const b = btnRef.current.getBoundingClientRect();
    rootRef.current.style.setProperty("--x", b.left + b.width / 2 + "px");
    rootRef.current.style.setProperty("--y", b.top + b.height / 2 + "px");
    setOpen((o) => (typeof next === "boolean" ? next : !o));
  }, []);

  useEffect(() => {
    openRef.current = open;
    if (panelRef.current) panelRef.current.inert = !open;
    if (!open) return undefined;
    const id = setTimeout(() => { const l = linksRef.current[current]; if (l) l.focus({ preventScroll: true }); }, 380);
    return () => clearTimeout(id);
  }, [open]);

  useEffect(() => {
    const onKey = (e) => {
      if (!openRef.current) return;
      if (e.key === "Escape") { toggle(false); btnRef.current.focus(); return; }
      if (e.key !== "Tab") return;
      const f = [btnRef.current, ...panelRef.current.querySelectorAll("a")], i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggle]);

  useEffect(() => {
    const cv = cvRef.current, g = cv.getContext("2d"), pts = earthPoints(points);
    let size = 0, raf = 0;
    const fit = () => { const dpr = Math.min(2, window.devicePixelRatio || 1); size = cv.clientWidth; cv.width = cv.height = Math.max(1, size * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const ro = new ResizeObserver(fit); ro.observe(cv); fit();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (!openRef.current || !size) return;
      const r = size * 0.42, c = size / 2, v = makeView(now * 0.00018, 0.38, 4, c, c, r * Math.sqrt(15));
      g.clearRect(0, 0, size, size);
      const halo = g.createRadialGradient(c, c, r * 0.96, c, c, r * 1.18);
      halo.addColorStop(0, "rgba(143,220,174,.22)"); halo.addColorStop(1, "rgba(143,220,174,0)");
      g.fillStyle = halo; g.beginPath(); g.arc(c, c, r * 1.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#0B0D0C"; g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = color;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!p.land && i % 4) continue;
        const s = project(p.x, p.y, p.z, v);
        if (s[2] < v.horizon) continue;
        g.globalAlpha = p.land ? 0.25 + 0.7 * ((s[2] - v.horizon) / (1 - v.horizon)) : 0.07;
        g.fillRect(s[0] - 0.9, s[1] - 0.9, 1.8, 1.8);
      }
      g.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [color, points]);

  const pick = (e, i, name) => {
    e.preventDefault();
    setCurrent(i);
    onSelect(i, name);
    setTimeout(() => { toggle(false); btnRef.current.focus({ preventScroll: true }); }, 240);
  };

  return (
    <div ref={rootRef} className={"gm" + (open ? " gm-open" : "")} style={{ "--accent": color }}>
      <style>{CSS}</style>
      <header className="gm-bar">
        <a className="gm-brand" href="#"><i />{brand}</a>
        <button ref={btnRef} className="gm-btn" type="button" aria-expanded={open} aria-controls="gm-panel" aria-label={open ? "Close menu" : "Open menu"} onClick={() => toggle()}><span /><span /></button>
      </header>
      <nav ref={panelRef} className="gm-panel" id="gm-panel" aria-label="Main">
        <ul className="gm-list">
          {items.map((name, i) => (
            <li key={name}>
              <a ref={(el) => { linksRef.current[i] = el; }} className="gm-link" href="#" style={{ "--i": i }} aria-current={i === current ? "page" : undefined} onClick={(e) => pick(e, i, name)}>
                <small>{String(i + 1).padStart(2, "0")}</small>{name}
              </a>
            </li>
          ))}
        </ul>
        <div className="gm-side" aria-hidden="true"><canvas ref={cvRef} /><p>Open motion library</p></div>
        <div className="gm-foot"><span>© 2026 CSRIFT</span><a href={"mailto:" + email}>{email}</a></div>
      </nav>
    </div>
  );
}
