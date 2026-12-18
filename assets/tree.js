// A Christmas tree made of light. Thousands of particles on a turning cone (it reads as real 3D:
// the far side is dimmer and smaller, the garland passes behind and in front), two garlands with
// lights that chase upward, a few ornaments, a snowy ground ring, a star, falling snow, and a soft
// glow over everything. The intro draws it from the bottom up; afterwards it lives in the background.
// Plain canvas, no libraries; the same file runs in the app and on the website.
const Tree = (() => {
  const PINES = [[52, 190, 130], [38, 158, 108], [96, 224, 164], [28, 128, 92], [70, 205, 150]];
  const FROST = [238, 241, 246];
  const ICE = [185, 204, 255];
  const BERRY = [255, 93, 115];
  let canvas, ctx, bloom, bctx, dpr = 1, W = 0, H = 0;
  let pts = [];
  let snow = [];
  let raf = 0, last = 0, angle = 0, running = false, still = false;
  let mouse = { x: 0.5, y: 0.5 }, tilt = { x: 0, y: 0 };
  const lay = { cx: 0.5, top: 0.12, h: 0.6, alpha: 1 };
  let from = { ...lay }, to = { ...lay }, layT0 = 0, layDur = 0;
  let drawT0 = -1, drawDur = 1;   // intro: drawing from the bottom up
  let starT0 = -1;
  const LAYOUTS = {
    intro: { cx: 0.5, top: 0.08, h: 0.55, alpha: 1 },
    bg: { cx: 0.84, top: 0.2, h: 0.72, alpha: 0.72 },
    hero: { cx: 0.5, top: 0.08, h: 0.42, alpha: 1 },
  };
  const R = 0.36;          // radius at the bottom, in tree heights
  const SPIN = 0.42;       // radians per second

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const ease = (k) => 1 - Math.pow(1 - clamp(k), 3);
  const easeIO = (k) => { k = clamp(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
  const pop = (k) => { k = clamp(k); const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };

  function build() {
    pts = [];
    const add = (o) => pts.push({ ph: Math.random() * Math.PI * 2, ...o });
    const onCone = (y, r, a) => ({ x: Math.cos(a) * r, y, z: Math.sin(a) * r });
    // needles: tiers of branches, denser near the surface
    for (let i = 0; i < 2300; i++) {
      const y = Math.pow(Math.random(), 0.8);
      const tier = (y * 7) % 1;
      const rMax = (R * y + 0.012) * (0.86 + 0.14 * tier);
      const r = rMax * Math.sqrt(rand(0.3, 1));
      add({ type: 'pine', ...onCone(y + tier * 0.012, r, y * 30 + rand(-0.7, 0.7) + (i % 9) * 0.7), rgb: PINES[i % PINES.length], size: rand(1.1, 2.1), base: rand(0.5, 1) });
    }
    // frost on the tips
    for (let i = 0; i < 340; i++) {
      const y = Math.random();
      add({ type: 'frost', ...onCone(y, (R * y + 0.01) * rand(0.92, 1.05), rand(0, Math.PI * 2)), rgb: FROST, size: rand(1, 1.7), base: rand(0.55, 1) });
    }
    // two garlands spiralling up; u is the position along the garland, 0 at the bottom
    for (let g = 0; g < 2; g++) {
      for (let i = 0; i < 260; i++) {
        const u = i / 259;
        const y = 1 - u * 0.95 - 0.015;
        add({ type: 'garland', ...onCone(y, (R * y + 0.022) * 1.02, u * Math.PI * 2 * 4.3 + g * Math.PI), rgb: g ? FROST : ICE, size: rand(1.4, 2), base: 1, u, halo: i % 4 === 0 });
      }
    }
    // ornaments
    for (let i = 0; i < 34; i++) {
      const y = rand(0.16, 0.96);
      add({ type: 'orn', ...onCone(y, (R * y + 0.012) * rand(0.88, 1.0), rand(0, Math.PI * 2)), rgb: i % 3 === 0 ? ICE : BERRY, size: rand(2.8, 3.8), base: 1 });
    }
    // snow on the ground around the trunk
    for (let i = 0; i < 380; i++) {
      const r = 0.06 + Math.sqrt(Math.random()) * 0.5;
      add({ type: 'ground', ...onCone(1.015 + rand(-0.006, 0.006), r, rand(0, Math.PI * 2)), rgb: FROST, size: rand(0.8, 1.6), base: rand(0.12, 0.42) * (1 - r * 0.9) });
    }
  }

  function makeSnow() {
    snow = [];
    for (let i = 0; i < 160; i++) snow.push({ x: Math.random(), y: Math.random(), z: rand(0.15, 1), ph: Math.random() * 6.28, sp: rand(0.012, 0.04) });
  }

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    bloom.width = Math.max(1, Math.round(W / 4));
    bloom.height = Math.max(1, Math.round(H / 4));
    if (still) frame(performance.now());
  }

  function currentLayout(now) {
    if (layDur <= 0) return to;
    const k = easeIO((now - layT0) / layDur);
    if (k >= 1) { layDur = 0; Object.assign(lay, to); return to; }
    for (const key of ['cx', 'top', 'h', 'alpha']) lay[key] = from[key] + (to[key] - from[key]) * k;
    return lay;
  }

  function dot(x, y, size, rgb, a) {
    if (a <= 0.01) return;
    ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a > 1 ? 1 : a.toFixed(3)})`;
    if (size > 2.3) { ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
  }

  function drawStar(x, y, k, flare, t) {
    if (k <= 0.01) return;
    const r = 8 * k * (1 + 0.6 * flare) + 1.2 * Math.sin(t / 420);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, k)})`;
    ctx.lineCap = 'round';
    const spin = t / 5000;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + spin; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 2, y + Math.sin(a) * r * 2); }
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + Math.PI / 4 + spin; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9); }
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, 2.6 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(220,232,255,${0.18 * k})`;
    ctx.beginPath(); ctx.arc(x, y, 9 * k * (1 + flare), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawSnow(dt, L, zMin, zMax) {
    for (const f of snow) {
      if (f.z < zMin || f.z >= zMax) continue;
      if (!still) {
        f.y += f.sp * dt * (0.6 + f.z);
        f.x += Math.sin(last / 1800 + f.ph) * 0.00035 * f.z;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      }
      dot(f.x * W, f.y * H, 0.9 + f.z * 2.1, FROST, (0.1 + 0.5 * f.z * f.z) * Math.max(0.55, L.alpha));
    }
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (!still) angle += dt * SPIN;
    tilt.x += ((mouse.x - 0.5) * 0.6 - tilt.x) * 0.05;
    tilt.y += ((mouse.y - 0.5) * 0.1 - tilt.y) * 0.05;
    const L = currentLayout(now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    const size = L.h * H;
    const cx = L.cx * W;
    const top = L.top * H;
    const a = angle + tilt.x;
    const ca = Math.cos(a), sa = Math.sin(a);
    const t = now;
    // drawing progress (intro): a line sweeps from the ground (y = 1) up to the tip (y = 0)
    const A = drawT0 < 0 ? 1.2 : clamp((now - drawT0) / drawDur, 0, 1.2);
    const sweep = 1.04 - A * 1.1;
    const chase = A >= 1;

    drawSnow(dt, L, 0, 0.5);

    for (const p of pts) {
      const xr = p.x * ca + p.z * sa;
      const zr = -p.x * sa + p.z * ca;                 // negative = towards us
      const persp = 3 / (3 + zr * 1.4);
      const front = clamp(0.5 - zr / (2 * R + 0.02));  // 1 at the front, 0 at the back
      const X = cx + xr * size * persp;
      const Y = top + (p.y + tilt.y * zr) * size;
      let alpha = p.base * (0.28 + 0.72 * front);
      let s = p.size * (0.72 + 0.6 * front) * Math.max(0.65, L.h / 0.6);
      let rgb = p.rgb;
      let vis = 1;
      if (p.type === 'garland') {
        // a pen draws each garland upward; once drawn, lights chase up it
        vis = clamp((A * 1.04 - p.u) * 30);
        if (vis <= 0) continue;
        const head = vis < 1 ? 1 - vis : 0;
        let pulse = 0;
        if (chase) { const ph = (((p.u * 5 - t / 1700) % 1) + 1) % 1; pulse = ph < 0.07 ? 1 - ph / 0.07 : 0; }
        alpha = (0.6 + 0.18 * Math.sin(t / 500 + p.ph) + pulse * 0.9 + head * 2) * (0.3 + 0.7 * front);
        s *= 1 + pulse * 0.9 + head * 2.2;
        if (head > 0.3 || pulse > 0.5) rgb = FROST;
        if (p.halo || head > 0 || pulse > 0.3) dot(X, Y, s * 3.4, rgb, alpha * 0.14 * vis * L.alpha);
      } else {
        // everything else appears as the sweep passes it, with a brief bright edge like fresh ink
        vis = clamp((p.y - sweep) / 0.045);
        if (vis <= 0) continue;
        if (vis < 1) { alpha *= 1 + 1.6 * (1 - vis); s *= 1 + 0.8 * (1 - vis); rgb = FROST; }
        if (p.type === 'orn') {
          s *= Math.max(0, pop((p.y - sweep) / 0.12));
          alpha = (0.6 + 0.4 * Math.sin(t / 650 + p.ph)) * (0.35 + 0.65 * front);
          dot(X, Y, s * 2.8, rgb, alpha * 0.16 * L.alpha);
        } else if (p.type === 'frost') {
          alpha *= 0.55 + 0.45 * Math.sin(t / 280 + p.ph * 3);
        }
      }
      dot(X, Y, s, rgb, alpha * vis * L.alpha);
    }

    // the star
    const starK = starT0 < 0 ? (drawT0 < 0 ? 1 : 0) : ease((now - starT0) / 450);
    const flare = starT0 < 0 ? 0 : clamp(1 - (now - starT0) / 900);
    drawStar(cx, top - size * 0.035, starK * L.alpha, flare, t);

    drawSnow(dt, L, 0.5, 1.01);

    // soft glow: a blurred, smaller copy of the frame added on top
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, bloom.width, bloom.height);
    bctx.filter = 'blur(3px)';
    bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
    bctx.filter = 'none';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(bloom, 0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function loop(now) {
    if (!running) return;
    frame(now);
    raf = requestAnimationFrame(loop);
  }

  const api = {
    off: false,
    init(el, { layout = 'bg', reduced = false } = {}) {
      canvas = el;
      ctx = canvas.getContext('2d');
      bloom = document.createElement('canvas');
      bctx = bloom.getContext('2d');
      still = reduced;
      build();
      makeSnow();
      Object.assign(lay, LAYOUTS[layout]); to = { ...lay };
      resize();
      addEventListener('resize', resize);
      addEventListener('mousemove', (e) => { mouse = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }; }, { passive: true });
      document.addEventListener('visibilitychange', () => { if (document.hidden) { running = false; cancelAnimationFrame(raf); } else if (!api.off) api.play(); });
      api.play();
    },
    play() { api.off = false; if (still) { frame(performance.now()); return; } if (running) return; running = true; last = 0; raf = requestAnimationFrame(loop); },
    pause() { api.off = true; running = false; cancelAnimationFrame(raf); },
    layout(name, ms = 0) {
      const target = LAYOUTS[name];
      if (!target) return;
      from = { ...lay }; to = { ...target }; layT0 = performance.now(); layDur = ms;
      if (!ms) { Object.assign(lay, target); layDur = 0; }
      if (still) frame(performance.now());
    },
    // Intro: nothing drawn yet...
    prepare() { drawT0 = 1e15; drawDur = 1; starT0 = -1; },
    // ...then draw the tree from the ground up over `ms`.
    draw(ms) { drawT0 = performance.now(); drawDur = ms; starT0 = -1; },
    star() { starT0 = performance.now(); },
    finish() { drawT0 = -1; starT0 = -1; },
  };
  return api;
})();
if (typeof module !== 'undefined') module.exports = Tree;
