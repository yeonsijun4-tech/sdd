import { useEffect, useLayoutEffect, useRef, useState } from "react";

const CSS = `
  .pn { --ink: #ECE9E2; --sub: #8F948F; --accent: #8FDCAE; --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; position: relative; display: inline-flex; align-items: center; gap: 4px; padding: 6px; border-radius: 999px; background: rgba(255, 255, 255, .045); border: 1px solid rgba(255, 255, 255, .08); box-shadow: 0 18px 50px rgba(0, 0, 0, .45), inset 0 1px 0 rgba(255, 255, 255, .06); backdrop-filter: blur(16px) saturate(140%); -webkit-backdrop-filter: blur(16px) saturate(140%); font-family: var(--sans); }
  .pn-brand { display: inline-flex; align-items: center; gap: 8px; padding: 0 12px 0 12px; font: 500 16px var(--serif); color: var(--ink); text-decoration: none; white-space: nowrap; }
  .pn-brand i { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 10px var(--accent); }
  .pn-sep { width: 1px; height: 18px; background: rgba(255, 255, 255, .1); margin: 0 4px; }
  .pn-track { position: relative; display: flex; gap: 2px; }
  .pn-hover, .pn-active { position: absolute; top: 0; left: 0; height: 100%; width: 0; border-radius: 999px; pointer-events: none; will-change: transform, width; }
  .pn-hover { background: rgba(255, 255, 255, .08); opacity: 0; transition: opacity .25s; }
  .pn-hover.on { opacity: 1; }
  .pn-active { background: var(--ink); box-shadow: 0 6px 22px rgba(236, 233, 226, .14); }
  .pn-item { position: relative; z-index: 1; padding: 10px 18px; border: 0; border-radius: 999px; background: none; cursor: pointer; font: 500 14px var(--sans); letter-spacing: .01em; color: var(--sub); white-space: nowrap; transition: color .35s; }
  .pn-item:hover { color: var(--ink); }
  .pn-item[aria-current="page"] { color: #0A0B0A; }
  .pn-item:focus-visible, .pn-cta:focus-visible, .pn-brand:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .pn-cta { margin-left: 4px; padding: 10px 16px; border: 0; border-radius: 999px; background: rgba(143, 220, 174, .14); color: var(--accent); font: 500 14px var(--sans); cursor: pointer; white-space: nowrap; transition: background .3s; }
  .pn-cta:hover { background: rgba(143, 220, 174, .22); }
  @media (max-width: 600px) { .pn-cta, .pn-sep { display: none; } .pn-item { padding: 9px 11px; font-size: 13px; } .pn-brand { padding: 0 6px; } }
  @media (prefers-reduced-motion: reduce) { .pn-hover, .pn-item, { transition: none; } }
`;

export default function PillNav({ items = ["Overview", "Motions", "Intros", "Pricing", "About"], active = 0, brand = "LIVE.", cta = "Get started", stiffness = 0.18, damping = 0.72, onChange = () => {}, onCta = () => {} }) {
  const [current, setCurrent] = useState(active);
  const trackRef = useRef(null), hoverRef = useRef(null), activeRef = useRef(null), btns = useRef([]);
  const sim = useRef({ raf: 0, hover: { x: 0, w: 0, tx: 0, tw: 0, vx: 0, vw: 0 }, active: { x: 0, w: 0, tx: 0, tw: 0, vx: 0, vw: 0 } });
  const cfg = useRef({ stiffness, damping });
  cfg.current = { stiffness, damping };

  const els = () => ({ hover: hoverRef.current, active: activeRef.current });
  const paint = (key) => { const s = sim.current[key], el = els()[key]; if (!el) return; el.style.transform = `translateX(${s.x}px)`; el.style.width = s.w + "px"; };
  const step = () => {
    let moving = false;
    for (const key of ["hover", "active"]) {
      const s = sim.current[key], { stiffness: k, damping: d } = cfg.current;
      s.vx = (s.vx + (s.tx - s.x) * k) * d;
      s.vw = (s.vw + (s.tw - s.w) * k) * d;
      s.x += s.vx; s.w += s.vw;
      if (Math.abs(s.tx - s.x) + Math.abs(s.tw - s.w) + Math.abs(s.vx) + Math.abs(s.vw) > 0.2) moving = true;
      else { s.x = s.tx; s.w = s.tw; s.vx = s.vw = 0; }
      paint(key);
    }
    sim.current.raf = moving ? requestAnimationFrame(step) : 0;
  };
  const aim = (key, i, snap) => {
    const b = btns.current[i];
    if (!b) return;
    const s = sim.current[key];
    s.tx = b.offsetLeft; s.tw = b.offsetWidth;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (snap || reduce) { s.x = s.tx; s.w = s.tw; s.vx = s.vw = 0; paint(key); return; }
    if (!sim.current.raf) sim.current.raf = requestAnimationFrame(step);
  };
  const showHover = (i) => { const h = hoverRef.current; aim("hover", i, !h.classList.contains("on")); h.classList.add("on"); };
  const hideHover = () => hoverRef.current && hoverRef.current.classList.remove("on");
  const select = (i) => { setCurrent(i); onChange(i, items[i]); };

  useLayoutEffect(() => { aim("active", current, true); }, []);
  useEffect(() => { aim("active", current, false); }, [current]);
  useEffect(() => {
    const ro = new ResizeObserver(() => aim("active", current, true));
    ro.observe(trackRef.current);
    return () => ro.disconnect();
  }, [current]);
  useEffect(() => () => { cancelAnimationFrame(sim.current.raf); sim.current.raf = 0; }, []);

  const onKey = (e, i) => {
    if (e.key === "Home" || e.key === "End") { e.preventDefault(); btns.current[e.key === "Home" ? 0 : items.length - 1].focus(); return; }
    const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!n) return;
    e.preventDefault();
    btns.current[(i + n + items.length) % items.length].focus();
  };

  return (
    <nav className="pn" aria-label="Main">
      <style>{CSS}</style>
      <a className="pn-brand" href="#"><i />{brand}</a>
      <span className="pn-sep" aria-hidden="true" />
      <div className="pn-track" ref={trackRef} onPointerLeave={hideHover}>
        <span className="pn-hover" ref={hoverRef} aria-hidden="true" />
        <span className="pn-active" ref={activeRef} aria-hidden="true" />
        {items.map((name, i) => (
          <button key={name} ref={(el) => { btns.current[i] = el; }} className="pn-item" type="button" aria-current={i === current ? "page" : undefined} onPointerEnter={() => showHover(i)} onFocus={() => showHover(i)} onBlur={hideHover} onKeyDown={(e) => onKey(e, i)} onClick={() => select(i)}>{name}</button>
        ))}
      </div>
      {cta ? <button className="pn-cta" type="button" onClick={onCta}>{cta}</button> : null}
    </nav>
  );
}
