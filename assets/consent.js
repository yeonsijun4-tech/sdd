(function () {
  var KEY = 'live-consent';
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  if (saved) return;
  function remember(v) {
    try {
      localStorage.setItem(KEY, v);
      if (v === 'accepted') sessionStorage.setItem('live-intro', '1'); else sessionStorage.removeItem('live-intro');
    } catch (e) {}
  }
  function start() {
    var root = document.createElement('div');
    root.id = 'consent';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Storage notice');
    root.innerHTML = "<div class=\"banner\" id=\"ck-banner\" role=\"region\" aria-label=\"Cookie consent\">\n  <div class=\"body\" id=\"ck-body\">\n    <div class=\"top\">\n      <div class=\"plate\">\n        <svg class=\"cookie\" id=\"ck-cookie\" viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n          <defs>\n            <radialGradient id=\"ck-bc-dough\" cx=\".34\" cy=\".26\" r=\".86\"><stop class=\"d0\" offset=\"0\"/><stop class=\"d1\" offset=\".5\"/><stop class=\"d2\" offset=\"1\"/></radialGradient>\n            <radialGradient id=\"ck-bc-chip\" cx=\".36\" cy=\".3\" r=\".8\"><stop class=\"c0\" offset=\"0\"/><stop class=\"c1\" offset=\"1\"/></radialGradient>\n            <radialGradient id=\"ck-bc-dent\" cx=\".5\" cy=\".62\" r=\".6\"><stop class=\"n0\" offset=\"0\"/><stop class=\"n1\" offset=\"1\"/></radialGradient>\n            <mask id=\"ck-bc-bites\" maskUnits=\"userSpaceOnUse\" x=\"-8\" y=\"-8\" width=\"80\" height=\"80\"><rect class=\"keep\" x=\"-8\" y=\"-8\" width=\"80\" height=\"80\"/><g id=\"ck-bites\"></g></mask>\n          </defs>\n          <g mask=\"url(#ck-bc-bites)\">\n            <circle class=\"edge\" cx=\"32\" cy=\"32\" r=\"30\"/>\n            <circle class=\"dough\" cx=\"32\" cy=\"31.2\" r=\"29\"/>\n            <ellipse class=\"dent\" cx=\"14\" cy=\"27\" rx=\"3.2\" ry=\"2.4\"/><ellipse class=\"dent\" cx=\"34\" cy=\"26\" rx=\"2.6\" ry=\"2\"/><ellipse class=\"dent\" cx=\"50\" cy=\"42\" rx=\"2.8\" ry=\"2.2\"/><ellipse class=\"dent\" cx=\"27\" cy=\"43\" rx=\"2.2\" ry=\"1.7\"/>\n            <g class=\"chips\">\n              <circle cx=\"22\" cy=\"19\" r=\"4.4\"/><circle cx=\"41\" cy=\"16\" r=\"3.3\"/><circle cx=\"46\" cy=\"31\" r=\"4.2\"/>\n              <circle cx=\"30\" cy=\"34\" r=\"3.5\"/><circle cx=\"17\" cy=\"38\" r=\"3.1\"/><circle cx=\"38\" cy=\"48\" r=\"4.4\"/><circle cx=\"24\" cy=\"51\" r=\"2.7\"/>\n            </g>\n          </g>\n        </svg>\n        <i class=\"crumbs\" id=\"ck-crumbs\"></i>\n        <i class=\"worm\" id=\"ck-worm\" aria-hidden=\"true\"></i>\n      </div>\n      <div class=\"copy\"><div class=\"tag\">&gt; STORAGE</div><h3>No tracking cookies</h3><p>We only keep a small flag in your browser so the intro plays once.</p></div>\n    </div>\n    <div class=\"row\">\n      <button class=\"btn no\" id=\"ck-no\">DECLINE</button>\n      <button class=\"btn yes\" id=\"ck-yes\">ACCEPT</button>\n    </div>\n  </div>\n  <div class=\"done\" id=\"ck-done\" aria-live=\"polite\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path id=\"ck-tick\" pathLength=\"1\" d=\"M6 12.5l4 4 8-9\"/></svg><span id=\"ck-msg\">Saved</span></div>\n</div>";
    document.body.appendChild(root);
    var Live = (() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const S = (x, k = 400, c = 30) => ({ x, v: 0, t: x, k, c });
  const tune = (s, k, c) => { s.k = k; s.c = reduce ? 2 * Math.sqrt(k) : c; };
  const step = (s, dt) => { const a = -s.k * (s.x - s.t) - s.c * s.v; s.v += a * dt; s.x += s.v * dt; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const SPRING = { pop: [520, 16], settle: [280, 22], soft: [260, 24], fade: [420, 32] };
  const timers = [], parts = [];
  let running = true;
  const after = (sec, fn) => { const t = { t: sec, fn }; timers.push(t); return t; };
  let last = performance.now();
  (function loop(now) {
    const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
    for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].fn();
    for (let k = 0; k < 4; k++) parts.forEach(c => c.frame(dt / 4));
    parts.forEach(c => c.render());
    if (running) requestAnimationFrame(loop);
  })(last);
  return { S, tune, step, clamp, after, SPRING, register: c => parts.push(c), stop: () => { running = false; } };
})();
    (() => {
  const { S, tune, step, clamp, after, SPRING } = Live;
  const $ = id => document.getElementById(id);
  const wormEl = $('ck-worm'), banner = $('ck-banner'), body = $('ck-body'), cookie = $('ck-cookie'), bitesG = $('ck-bites'), crumbsEl = $('ck-crumbs');
  const yes = $('ck-yes'), no = $('ck-no'), done = $('ck-done'), msg = $('ck-msg'), tick = $('ck-tick');
  const NS = 'http://www.w3.org/2000/svg';

  const T = SPRING;

  const BITES = [-140, -90, -40].map(a => {
    const r = a * Math.PI / 180, cx = 32 + Math.cos(r) * 30, cy = 32 + Math.sin(r) * 30;
    const parts = [[cx, cy, 13]];
    [-52, 0, 52].forEach(t => { const q = r + Math.PI + t * Math.PI / 180; parts.push([cx + Math.cos(q) * 11.5, cy + Math.sin(q) * 11.5, 5.2]); });
    const els = parts.map(() => bitesG.appendChild(document.createElementNS(NS, 'circle')));
    const s = S(0, 700, 22); tune(s, 700, 22);
    return { parts, els, s, x: cx, y: cy, a: r };
  });
  const crumbs = Array.from({ length: 18 }, () => ({ el: crumbsEl.appendChild(document.createElement('i')), life: 0, x: 0, y: 0, vx: 0, vy: 0, r: 0, vr: 0 }));
  let ci = 0;
  const GLYPHS = '0123456789abcdef{}[]()<>=+-*/;:#$%&';
  const pick = () => GLYPHS[(Math.random() * GLYPHS.length) | 0];
  const GAP = 11, START = [-30, -150], EXIT = [90, -170];
  const worm = Array.from({ length: 13 }, (_, i) => {
    const el = wormEl.appendChild(document.createElement('b'));
    el.textContent = i ? pick() : '<';
    return { el, x: START[0], y: START[1] };
  });
  const HX = S(START[0], 210, 20), HY = S(START[1], 210, 20);
  tune(HX, 210, 20); tune(HY, 210, 20);
  let wormOn = 0, wormA = 0, chomp = false;
  const crawl = (x, y) => { HX.t = x; HY.t = y; };
  const mouth = (i, d) => { const b = BITES[i]; return [b.x + Math.cos(b.a) * d, b.y + Math.sin(b.a) * d]; };

  const M = S(0, ...T.soft);
  const WW = S(0, ...T.soft), HH = S(0, 230, 22);
  const CS = S(1, ...T.pop);
  const CR = S(0, 190, 9);
  const CY = S(0, ...T.settle);
  const PY = S(1, ...T.pop), PN = S(1, ...T.pop);
  const TK = S(0, 160, 20);
  [[M, T.soft], [WW, T.soft], [HH, [230, 22]], [CS, T.pop], [CR, [190, 9]], [CY, T.settle], [PY, T.pop], [PN, T.pop], [TK, [160, 20]]].forEach(([s, t]) => tune(s, ...t));

  let W0 = 0, H0 = 0, W1 = 0, busy = false, flick = null, clock = 0, userUntil = 0, turn = 0;

  function measure() {
    W0 = Math.min(360, document.documentElement.clientWidth - 32);
    body.style.width = W0 + 'px';
    H0 = body.offsetHeight; W1 = done.offsetWidth;
    WW.t = M.t ? W1 : W0; HH.t = M.t ? 44 : H0;
    if (!WW.x) { WW.x = WW.t; HH.x = HH.t; }
  }
  measure();
  addEventListener('resize', measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  function spray(x, y, n, power) {
    for (let i = 0; i < n; i++) {
      const c = crumbs[ci++ % crumbs.length], a = Math.random() * Math.PI * 2;
      c.life = .75 + Math.random() * .35; c.x = x - 32; c.y = y - 32;
      c.vx = Math.cos(a) * power * (.4 + Math.random()); c.vy = -Math.abs(Math.sin(a)) * power * (.6 + Math.random()) - 40;
      c.r = 0; c.vr = (Math.random() - .5) * 900;
    }
  }
  function bite(i) {
    const b = BITES[i];
    b.s.t = 1; CR.v += (i % 2 ? -1 : 1) * 520; CS.x = .86;
    spray(b.x, b.y, 5, 150);
  }
  function fold(text, ok) {
    msg.textContent = text; done.classList.toggle('is-yes', ok);
    W1 = done.offsetWidth;
    M.t = 1; WW.t = W1; HH.t = 44; TK.x = 0; TK.t = 0;
    after(.28, () => { TK.t = 1; });
    after(1.8, close);
  }
  function close() {
    root.classList.add('out');
    after(.45, () => { root.remove(); Live.stop(); });
  }
  function open() {
    BITES.forEach(b => { b.s.x = b.s.t = 0; b.s.v = 0; });
    flick = null; CS.x = .4; CS.t = 1; CS.v = 0; CR.x = CR.v = 0; CY.x = -46; CY.v = 0; CY.t = 0;
    M.t = 0; WW.t = W0; HH.t = H0;
    after(.5, () => { busy = false; });
  }
  function accept() {
    if (busy) return; busy = true; PY.x = .92;
    worm.forEach(w => { w.x = START[0]; w.y = START[1]; });
    HX.x = START[0]; HY.x = START[1]; HX.v = HY.v = 0; wormOn = 1;
    crawl(...mouth(0, 22));
    [0, 1, 2].forEach(i => {
      const t0 = .55 + i * .42;
      after(t0, () => { crawl(...mouth(i, 6)); chomp = true; });
      after(t0 + .13, () => { bite(i); chomp = false; crawl(...mouth(i < 2 ? i + 1 : 2, 22)); });
    });
    after(1.9, () => { crawl(36, 30); chomp = true; });
    after(2.05, () => { tune(CS, 600, 34); CS.t = 0; spray(32, 32, 6, 110); chomp = false; });
    after(2.3, () => crawl(...EXIT));
    after(2.6, () => { wormOn = 0; });
    after(2.95, () => { tune(CS, ...T.pop); fold('Intro plays once', true); });
  }
  function decline() {
    if (busy) return; busy = true; PN.x = .92;
    flick = { x: 0, y: 0, vx: -60, vy: 0 };
    after(.8, () => fold('Nothing stored', false));
  }
  yes.addEventListener('click', () => { remember('accepted'); accept(); });
  no.addEventListener('click', () => { remember('declined'); decline(); });

  Live.register({
    frame(dt) {
      clock += dt;
      [M, WW, HH, CS, CR, CY, PY, PN, TK].forEach(s => step(s, dt));
      BITES.forEach(b => step(b.s, dt));
      if (flick) {
        flick.vx -= 620 * dt; flick.x += flick.vx * dt;
        if (flick.x < -46) { flick.vy += 1500 * dt; flick.y += flick.vy * dt; }
      }
      step(HX, dt); step(HY, dt);
      wormA += ((wormOn ? 1 : 0) - wormA) * Math.min(1, dt * 9);
      worm[0].x = HX.x; worm[0].y = HY.x;
      for (let i = 1; i < worm.length; i++) {
        const p = worm[i - 1], w = worm[i], dx = w.x - p.x, dy = w.y - p.y, d = Math.hypot(dx, dy);
        if (d > GAP) { w.x = p.x + dx / d * GAP; w.y = p.y + dy / d * GAP; }
      }
      crumbs.forEach(c => {
        if (c.life <= 0) return;
        c.life -= dt; c.vy += 900 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.r += c.vr * dt;
      });
    },
    render() {
      const m = clamp(M.x, 0, 1);
      banner.style.width = WW.x.toFixed(1) + 'px'; banner.style.height = HH.x.toFixed(1) + 'px';
      banner.style.transform = `translate(${(-WW.x / 2).toFixed(1)}px,${(-HH.x / 2).toFixed(1)}px)`;
      banner.style.borderRadius = Math.min(14, HH.x / 2).toFixed(1) + 'px';
      body.style.opacity = clamp(1 - m * 2.2, 0, 1).toFixed(3);
      body.style.transform = `translate(${((WW.x - W0) / 2).toFixed(1)}px,${((HH.x - H0) / 2).toFixed(1)}px)`;
      body.style.pointerEvents = m > .1 ? 'none' : 'auto';
      banner.style.overflow = M.t || m > .01 ? 'hidden' : 'visible';
      const d = clamp(m * 2.2 - 1.2, 0, 1);
      done.style.opacity = d.toFixed(3);
      done.style.transform = `translate(-50%,-50%) translateY(${((1 - d) * 8).toFixed(2)}px)`;
      tick.style.strokeDashoffset = (1 - clamp(TK.x, 0, 1)).toFixed(4);
      BITES.forEach(b => b.parts.forEach((p, i) => {
        const k = Math.max(0, b.s.x);
        b.els[i].setAttribute('cx', p[0].toFixed(2)); b.els[i].setAttribute('cy', p[1].toFixed(2)); b.els[i].setAttribute('r', (p[2] * k).toFixed(2));
      }));
      const fx = flick ? flick.x : 0, fy = flick ? flick.y : 0;
      cookie.style.transform = `translate(${fx.toFixed(1)}px,${(fy + CY.x).toFixed(1)}px) rotate(${(CR.x * .012 + fx / 28).toFixed(4)}rad) scale(${Math.max(0, CS.x).toFixed(4)})`;
      crumbs.forEach(c => {
        const o = c.life <= 0 ? 0 : Math.min(1, c.life * 3);
        c.el.style.opacity = o.toFixed(2);
        if (o) c.el.style.transform = `translate(${(32 + c.x).toFixed(1)}px,${(32 + c.y).toFixed(1)}px) rotate(${c.r.toFixed(0)}deg)`;
      });
      if (wormA > .01 && Math.random() < .5) worm[1 + ((Math.random() * (worm.length - 1)) | 0)].el.textContent = pick();
      const ha = Math.atan2(worm[0].y - worm[1].y, worm[0].x - worm[1].x) || Math.PI;
      worm[0].el.textContent = chomp ? '=' : '<';
      worm.forEach((w, i) => {
        const sc = 1 - i * .04, rot = i ? 0 : ha;
        w.el.style.opacity = (wormA * (1 - i * .05)).toFixed(3);
        w.el.style.transform = `translate(${w.x.toFixed(1)}px,${w.y.toFixed(1)}px) rotate(${rot.toFixed(3)}rad) scale(${sc.toFixed(3)})`;
      });
      yes.style.transform = `scale(${PY.x.toFixed(4)})`; no.style.transform = `scale(${PN.x.toFixed(4)})`;
    },
  });
})();
  }
  function wait() {
    if (document.getElementById('intro')) setTimeout(wait, 300); else setTimeout(start, 900);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wait); else wait();
})();
