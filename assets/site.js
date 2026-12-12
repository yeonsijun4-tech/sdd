// voltheme site: the opening (two hairlines, the word, a bolt through the v),
// a strike for every section as it scrolls in, the visor that watches the pointer, and the photo demo.
(() => {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const rand = (a, b) => a + Math.random() * (b - a);
  const later = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------------------ canvas for lightning
  const sky = $('#sky');
  const ctx = sky.getContext('2d');
  let dpr = 1;
  const fit = () => { dpr = devicePixelRatio || 1; sky.width = innerWidth * dpr; sky.height = innerHeight * dpr; };
  fit();
  addEventListener('resize', fit);

  function jag(a, b, rough, minLen = 6) {
    const out = [a];
    (function rec(p, q, d) {
      const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
      if (len < minLen || d > 10) { out.push(q); return; }
      const off = (Math.random() - 0.5) * len * rough;
      const m = [(p[0] + q[0]) / 2 - (dy / len) * off, (p[1] + q[1]) / 2 + (dx / len) * off];
      rec(p, m, d + 1); rec(m, q, d + 1);
    })(a, b, 0);
    return out;
  }
  function stroke(pts, width, alpha) {
    if (alpha < 0.01 || pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts) ctx.lineTo(p[0], p[1]);
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = `rgba(150,180,255,${alpha})`;
    ctx.shadowBlur = 16 * dpr;
    ctx.strokeStyle = `rgba(150,180,255,${alpha * 0.3})`;
    ctx.lineWidth = width * 4.5;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }
  // A bolt with forks; it flickers twice and fades. `path()` gives fresh anchors each flicker.
  function strike(path, { flash = 0.14 } = {}) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      let shape = null, gen = -1;
      const make = () => {
        const anchors = path();
        let main = [];
        for (let i = 1; i < anchors.length; i++) { const s = jag(anchors[i - 1], anchors[i], anchors[i][2] ?? 0.42); main = main.concat(i === 1 ? s : s.slice(1)); }
        const forks = [];
        for (let i = 0; i < 4; i++) {
          const p = main[Math.floor(rand(0.15, 0.85) * main.length)];
          const a = Math.PI / 2 + (Math.random() < 0.5 ? -1 : 1) * rand(0.4, 1.0);
          const len = rand(30, 90);
          forks.push(jag(p, [p[0] + Math.cos(a) * len, p[1] + Math.sin(a) * len], 0.55, 4));
        }
        return { main, forks };
      };
      const frame = (now) => {
        const t = now - t0;
        const g = t < 70 ? 0 : t < 150 ? 1 : 2;
        if (g !== gen) { gen = g; shape = make(); }
        const lv = t < 55 ? 1 : t < 75 ? 0.22 : t < 130 ? 0.85 : t < 155 ? 0.3 : 0.72 * Math.exp(-(t - 155) / 170);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        stroke(shape.main, 1.7, lv);
        for (const f of shape.forks) stroke(f, 0.9, lv * 0.6);
        const fl = (t < 200 ? flash * Math.exp(-t / 60) : 0) + (t > 75 && t < 260 ? flash * 0.35 * Math.exp(-(t - 75) / 50) : 0);
        if (fl > 0.004) { ctx.fillStyle = `rgba(214,226,255,${fl})`; ctx.fillRect(0, 0, innerWidth, innerHeight); }
        if (t < 900) requestAnimationFrame(frame); else { ctx.clearRect(0, 0, innerWidth, innerHeight); resolve(); }
      };
      requestAnimationFrame(frame);
    });
  }

  // ------------------------------------------------------------ opening
  async function opening() {
    const word = $('.word');
    const anim = (el, kf, o) => el.animate(kf, { fill: 'both', easing: 'cubic-bezier(.22,1,.36,1)', ...o });
    anim($('.rule.top'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 1000, delay: 200 });
    anim($('.rule.bottom'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 1000, delay: 330 });
    anim(word, [{ opacity: 0, filter: 'blur(12px)', transform: 'translateY(0.1em)', letterSpacing: '0.02em' }, { opacity: 1, filter: 'blur(0)', transform: 'none', letterSpacing: '-0.045em' }], { duration: 1300, delay: 900 });
    anim($('small', word), [{ opacity: 0, letterSpacing: '0.4em' }, { opacity: 1, letterSpacing: '0.06em' }], { duration: 900, delay: 2000 });
    await later(1650);
    const v = $('.v', word).getBoundingClientRect();
    const P = [[72, 2], [24, 30], [38, 30], [-8, 58]].map(([x, y]) => [v.left + (x * v.width) / 60, v.top + (y * v.height) / 56]);
    const h = P[3][1] - P[0][1];
    strike(() => [[P[0][0] + h * 0.8, P[0][1] - h * 1.6], [P[0][0], P[0][1], 0.4], [P[1][0], P[1][1], 0.04], [P[2][0], P[2][1], 0.04], [P[3][0], P[3][1], 0.04], [P[3][0] - h * 0.7, P[3][1] + h * 1.2, 0.4]], { flash: 0.12 });
    word.classList.add('cut');
    await later(450);
    anim($('.lead'), [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 900 });
    anim($('.cta'), [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 120 });
    anim($('.scroll-hint'), [{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: 600 });
    root.classList.add('ready');
  }

  // ------------------------------------------------------------ a strike for each section as it arrives
  let busy = Promise.resolve();
  function arm() {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const sec = e.target;
        const line = $('.strike-line', sec);
        // Sections already scrolled past (e.g. a jump to #download) just appear.
        if (sec.getBoundingClientRect().top < 0 || reduce) { sec.classList.add('lit'); continue; }
        busy = busy.then(async () => {
          const r = line.getBoundingClientRect();
          const hit = rand(0.25, 0.75);
          sec.style.setProperty('--hit', `${hit * 100}%`);
          const x = r.left + r.width * hit;
          const y = Math.max(40, Math.min(innerHeight - 40, r.top));
          const s = strike(() => [[x + rand(-120, 120), -20], [x + rand(-50, 50), y * 0.45, 0.45], [x, y, 0.4]]);
          await later(60);
          sec.classList.add('lit');
          await s;
        });
      }
    }, { threshold: 0.28 });
    $$('.act, .download').forEach((s) => io.observe(s));
  }

  // ------------------------------------------------------------ the visor's eyes follow the pointer and blink
  function eyes() {
    const el = $('#eyes');
    if (!el) return;
    let tx = 0, ty = 0, x = 0, y = 0;
    addEventListener('mousemove', (e) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 280);
      tx = (dx / d) * m * 9; ty = (dy / d) * m * 6;
    }, { passive: true });
    let blinkAt = performance.now() + 2500, blink = 0;
    const tick = (now) => {
      x += (tx - x) * 0.15; y += (ty - y) * 0.15;
      if (now > blinkAt) { blink = 1; blinkAt = now + 2600 + Math.random() * 3600; }
      const open = blink > 0 ? Math.max(0.08, Math.abs(1 - blink * 2)) : 1;
      if (blink > 0) blink = Math.max(0, blink - 0.12);
      el.style.setProperty('--lx', `${x.toFixed(2)}px`);
      el.style.setProperty('--ly', `${y.toFixed(2)}px`);
      el.style.setProperty('--open', open.toFixed(2));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ------------------------------------------------------------ drop a photo on the demo window
  function demo() {
    const box = $('#demo');
    const bg = $('#demoBg');
    const note = $('#dropNote');
    const pick = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
    box.append(pick);
    const take = (file) => {
      if (!file || !/^image\//.test(file.type)) { note.textContent = 'That isn’t a picture'; return; }
      const fr = new FileReader();
      fr.onload = () => { bg.style.backgroundImage = `url("${fr.result}")`; box.classList.add('has'); note.textContent = 'Drop another picture'; };
      fr.readAsDataURL(file);
    };
    let depth = 0;
    box.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; box.classList.add('dragging'); });
    box.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; box.classList.remove('dragging'); } });
    box.addEventListener('dragover', (e) => e.preventDefault());
    box.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; box.classList.remove('dragging'); take(e.dataTransfer.files[0]); });
    box.addEventListener('click', () => pick.click());
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.click(); } });
    pick.addEventListener('change', () => take(pick.files[0]));
    addEventListener('dragover', (e) => e.preventDefault());
    addEventListener('drop', (e) => e.preventDefault());
  }

  demo();
  eyes();
  if (reduce) { root.classList.add('ready'); $('.word').classList.add('cut'); $$('.act, .download').forEach((s) => s.classList.add('lit')); }
  else { arm(); opening(); }
})();
