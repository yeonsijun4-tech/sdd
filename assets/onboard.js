(function () {
  var me = document.currentScript, gate = me && me.dataset.mode === "gate", base = (me && me.dataset.base) || "";
  var LS = null, SS = null;
  try { LS = window.localStorage; SS = window.sessionStorage; } catch (e) {}
  var agreed = false, seen = false;
  try { agreed = LS.getItem("live-consent") === "agreed"; seen = !!SS.getItem("live-intro"); } catch (e) {}
  if (agreed && (seen || gate)) return;
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (agreed && reduce) return;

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


  var GREEN = "#3cf08a";
  var GLYPHS = "0123456789abcdef{}[]()<>=+-*/;:#$%&!?";
  function pick() { return GLYPHS[(Math.random() * GLYPHS.length) | 0]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function seg(t, a, b) { return clamp((t - a) / (b - a), 0, 1); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function outCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function outBack(t) { var c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }

  var scenes = reduce || gate ? ["consent", "home"] : agreed ? ["intro", "earth", "credit", "home"] : ["intro", "consent", "earth", "credit", "home"];
  var IDX = {}; scenes.forEach(function (s, i) { IDX[s] = i; });
  var HOME = IDX.home;

  var root = document.createElement("div");
  root.id = "ob";
  root.innerHTML =
    '<canvas id="ob-cv" aria-hidden="true"></canvas>' +
    '<section class="ob-panel" data-scene="consent" aria-labelledby="ob-c-title">' +
      '<div class="ob-card" id="ob-card">' +
        '<svg class="ob-doc" viewBox="0 0 48 60" aria-hidden="true"><rect x="1" y="1" width="46" height="58" rx="5"/><path class="ob-lines" d="M10 14h28M10 22h28M10 30h20M10 46h14"/><circle class="ob-seal" cx="34" cy="45" r="9"/><path class="ob-tick" pathLength="1" d="M29.5 45l3 3 6-6.5"/></svg>' +
        '<p class="ob-tag">Before you start</p>' +
        '<h2 id="ob-c-title">Agree to continue</h2>' +
        '<p class="ob-text">To use LIVE. you need to agree to our <a href="' + base + 'terms.html" target="_blank" rel="noopener">Terms of Use</a> and <a href="' + base + 'privacy.html" target="_blank" rel="noopener">Privacy Policy</a>. No tracking cookies. Your answer stays in this browser.</p>' +
        '<p class="ob-warn" id="ob-warn" role="alert"></p>' +
        '<div class="ob-row"><button type="button" class="ob-btn ob-no" id="ob-no">DECLINE</button><button type="button" class="ob-btn ob-yes" id="ob-yes">AGREE</button></div>' +
      '</div>' +
    '</section>' +
    '<section class="ob-panel" data-scene="credit" aria-labelledby="ob-r-title">' +
      '<div class="ob-card">' +
        '<p class="ob-tag">One more thing</p>' +
        '<h2 id="ob-r-title">Credit is welcome</h2>' +
        '<p class="ob-text">If you use our motions, we\'d appreciate a credit. It\'s not required.</p>' +
        '<div class="ob-code"><code id="ob-credit">Motion by LIVE. (csrift.xyz)</code><button type="button" class="ob-copy" id="ob-copy">COPY</button></div>' +
        '<div class="ob-row"><button type="button" class="ob-btn ob-yes" id="ob-enter">ENTER LIVE. &rarr;</button></div>' +
      '</div>' +
    '</section>' +
    '<button type="button" class="ob-skip" id="ob-skip">SKIP</button>';
  document.documentElement.classList.add("ob-lock");
  document.body.appendChild(root);

  var cv = document.getElementById("ob-cv"), ctx = cv.getContext("2d");
  var panels = Array.prototype.slice.call(root.querySelectorAll(".ob-panel"));
  panels.forEach(function (p) { if (IDX[p.dataset.scene] === undefined) p.remove(); });
  panels = panels.filter(function (p) { return IDX[p.dataset.scene] !== undefined; });
  var skipBtn = document.getElementById("ob-skip");
  var W = 0, H = 0, dpr = 1;
  function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
  addEventListener("resize", resize); resize();

  var cam = { x: 0, v: 0, t: 0, free: true };
  var cur = 0, arrivedAt = 0, now0 = performance.now(), clock = 0, done = false;
  var sceneT0 = {};
  function go(i) {
    if (i === cur && cam.t === i) return;
    cur = i; cam.t = i; cam.free = true; cam.v = Math.min(cam.v, -0.35);
    sceneT0[scenes[i]] = null;
  }
  function stepCam(dt) {
    if (!cam.free) return;
    var k = 95, c = 15, a = -k * (cam.x - cam.t) - c * cam.v;
    cam.v += a * dt; cam.x += cam.v * dt;
  }
  function arrived() { return Math.abs(cam.x - cam.t) < 0.004 && Math.abs(cam.v) < 0.05; }

  function finish() {
    if (done) return; done = true;
    try { if (!gate && LS.getItem("live-consent") === "agreed") SS.setItem("live-intro", "1"); } catch (e) {}
    root.remove();
    document.documentElement.classList.remove("ob-lock");
  }
  function skip() {
    if (!agreed && IDX.consent !== undefined) { if (cur < IDX.consent) { cam.x = IDX.consent - 0.25; cam.v = 0; go(IDX.consent); } return; }
    root.classList.add("ob-out");
    setTimeout(finish, 380);
  }
  skipBtn.addEventListener("click", skip);
  addEventListener("keydown", function (e) { if (e.key === "Escape" && !done) skip(); });

  var yes = document.getElementById("ob-yes"), no = document.getElementById("ob-no");
  if (yes) {
    var card = document.getElementById("ob-card"), warn = document.getElementById("ob-warn");
    no.addEventListener("click", function () {
      warn.textContent = "You need to agree to use LIVE.";
      card.classList.remove("ob-shake"); void card.offsetWidth; card.classList.add("ob-shake");
    });
    yes.addEventListener("click", function () {
      try { LS.setItem("live-consent", "agreed"); } catch (e) {}
      agreed = true; warn.textContent = "";
      card.classList.add("ob-signed");
      yes.disabled = true; no.disabled = true;
      if (!reduce) startWorm();
      setTimeout(function () { if (reduce) finish(); else go(IDX.consent + 1); }, reduce ? 500 : gate ? 1700 : 1800);
    });
  }
  var copyBtn = document.getElementById("ob-copy");
  if (copyBtn) copyBtn.addEventListener("click", function () {
    var txt = document.getElementById("ob-credit").textContent;
    var ok = function () { copyBtn.textContent = "COPIED"; setTimeout(function () { copyBtn.textContent = "COPY"; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(ok, function () {}); else ok();
  });
  var enter = document.getElementById("ob-enter");
  if (enter) enter.addEventListener("click", function () { go(HOME); });

  var INTRO = { build: 2600, fly: 900, zoomA: 3400, zoomB: 5000, word: 5000, wordOut: 6900, end: 7600 };
  var IG = earthPoints(4200).filter(function (p, i) { return p.land || i % 3 === 0; }).map(function (p) {
    var d = 2 + Math.random() * 7;
    return { x: p.x, y: p.y, z: p.z, land: p.land, sx: p.x * d + (Math.random() - 0.5) * 4, sy: p.y * d + (Math.random() - 0.5) * 4, sz: p.z * d + (Math.random() - 0.5) * 4, at: INTRO.build * Math.pow(Math.random(), 0.55), ch: pick() };
  });
  var tla = 20, tlo = 0;
  for (var k = 0; k < 60; k++) { var la = Math.random() * 90 - 40, lo = Math.random() * 360 - 180; if (isLand(la, lo) && isLand(la + 6, lo) && isLand(la, lo + 6)) { tla = la; tlo = lo; break; } }
  var yawEnd = -tlo * Math.PI / 180, latR = tla * Math.PI / 180;
  var WORD = "WELCOME TO LIVE.";

  function glyph(ch, x, y, sc, a) {
    ctx.globalAlpha = a;
    ctx.setTransform(sc * dpr, 0, 0, sc * dpr, x * dpr, y * dpr);
    ctx.fillText(ch, 0, 0);
  }

  function drawIntro(t, ox) {
    var cx = ox + W / 2, cy = H / 2;
    var zoom = ease(seg(t, INTRO.zoomA, INTRO.zoomB));
    var dist = lerp(3.6, 1.22, zoom), r = Math.min(W, H) * 0.34, focal = r * 2.6, base = focal / 2.6;
    var v = makeView(yawEnd - ((INTRO.zoomB - Math.min(t, INTRO.zoomB)) / 1000) * 0.22, lerp(0.32, latR, zoom), dist, cx, cy, focal);
    var sr = focal / Math.sqrt(Math.max(0.0004, dist * dist - 1));
    var dim = lerp(1, 0.16, ease(seg(t, INTRO.word - 200, INTRO.word + 500))) * (1 - seg(t, INTRO.wordOut, INTRO.end - 150));
    if (t > INTRO.build * 0.6 && sr < Math.max(W, H) * 4) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = seg(t, INTRO.build * 0.6, INTRO.build + INTRO.fly) * dim;
      ctx.fillStyle = "#030604"; ctx.beginPath(); ctx.arc(cx, cy, sr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(60,240,138,.18)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = GREEN;
    }
    ctx.font = (r * 0.036).toFixed(1) + "px ui-monospace, Menlo, Consolas, monospace";
    for (var m = 0; m < 50; m++) IG[(Math.random() * IG.length) | 0].ch = pick();
    for (var i = 0; i < IG.length; i++) {
      var g = IG[i], kk = seg(t, g.at, g.at + INTRO.fly);
      if (kk <= 0) continue;
      var e = outCubic(kk), x = lerp(g.sx, g.x, e), y = lerp(g.sy, g.y, e), z = lerp(g.sz, g.z, e);
      var x1 = x * v.cy + z * v.sy, z1 = -x * v.sy + z * v.cy, y2 = y * v.cp - z1 * v.sp, z2 = y * v.sp + z1 * v.cp;
      var dz = dist - z2; if (dz < 0.08) continue;
      var s = focal / dz, px = cx + x1 * s, py = cy - y2 * s;
      if (px < -60 || px > W + 60 || py < -60 || py > H + 60) continue;
      var on = kk >= 1;
      if (on && z2 < v.horizon) continue;
      if (!on && z2 < 0 && Math.hypot(px - cx, py - cy) < sr && t > INTRO.build * 0.6) continue;
      var depth = on ? Math.max(0.35, (z2 - v.horizon) / (1 - v.horizon)) : 1;
      var sc = Math.min(5, Math.max(on ? 0 : 0.6, (s / base) * (0.55 + 0.45 * depth)));
      var a = on ? (g.land ? 0.25 + 0.65 * depth : 0.06 + 0.12 * depth) : Math.min(1, kk * 3) * (g.land ? 0.9 : 0.35);
      glyph(g.ch, px, py, sc, a * dim);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var w = seg(t, INTRO.word, INTRO.word + 900), wa = seg(t, INTRO.word, INTRO.word + 250) * (1 - seg(t, INTRO.wordOut, INTRO.end - 200));
    if (wa > 0) {
      var fs = Math.min(W * 0.075, 68), out = "";
      var settled = Math.floor(w * (WORD.length + 4));
      for (var j = 0; j < WORD.length; j++) out += WORD[j] === " " || j < settled - 3 ? WORD[j] : j < settled ? pick() : " ";
      ctx.font = "500 " + fs.toFixed(1) + "px \"Iowan Old Style\", \"Palatino Linotype\", Palatino, \"Book Antiqua\", Georgia, serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.globalAlpha = wa; ctx.fillStyle = "#e6efe9";
      ctx.fillText(out, cx, cy);
      if (w >= 1) { ctx.fillStyle = GREEN; ctx.beginPath(); ctx.arc(cx + ctx.measureText(WORD).width / 2 + fs * 0.45, cy, fs * 0.13, 0, 7); ctx.fill(); }
      ctx.fillStyle = GREEN;
    }
    ctx.globalAlpha = 1;
  }

  var EG = earthPoints(1500).filter(function (p, i) { return p.land || i % 3 === 0; }).map(function (p) {
    var a = Math.random() * Math.PI * 2, d = 0.6 + Math.random() * 0.9;
    return { x: p.x, y: p.y, z: p.z, land: p.land, sx: Math.cos(a) * d, sy: Math.sin(a) * d, at: 250 + Math.random() * 900, ch: pick() };
  });
  var EARTH = { text: 0, limbs: 1500, reach: 2300, grab: 3050, pull: 3300, release: 4500 };
  var LOVE = "We love the Earth.";
  var pull = { comp: 0, edge: 1, held: false, frozen: null };

  function noodle(x0, y0, x1, y1, sag, w) {
    var mx = (x0 + x1) / 2, my = (y0 + y1) / 2 + sag;
    ctx.lineWidth = w; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
  }
  function hand(x, y, open, dir) {
    ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill();
    if (open > 0.05) {
      ctx.lineWidth = 2.6;
      for (var f = -1; f <= 1; f++) {
        var ang = dir + f * 0.55 * open, len = 6 + 5 * open;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
      }
    }
  }

  function drawEarth(t, ox) {
    var r = Math.min(W, H) * 0.17;
    var baseX = W * 0.36, cy = H * 0.56;
    var grabbing = t >= EARTH.grab && t < EARTH.release;
    var lean = grabbing ? ease(seg(t, EARTH.grab, EARTH.pull + 300)) : t >= EARTH.release ? 1 - ease(seg(t, EARTH.release, EARTH.release + 500)) : 0;
    var comp = pull.frozen !== null ? pull.frozen : pull.comp;
    var ex = ox + baseX + comp * W - lean * r * 0.25, ey = cy + Math.sin(t / 260) * (t > EARTH.limbs ? 2 : 0);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var tt = seg(t, EARTH.text, EARTH.text + 900), n = Math.floor(tt * LOVE.length);
    ctx.font = "500 " + Math.min(W * 0.06, 40).toFixed(1) + "px \"Iowan Old Style\", \"Palatino Linotype\", Palatino, \"Book Antiqua\", Georgia, serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#e6efe9"; ctx.globalAlpha = 1;
    ctx.fillText(LOVE.slice(0, n) + (n < LOVE.length && Math.floor(t / 300) % 2 ? "_" : ""), ox + W / 2, H * 0.2);

    var limb = outBack(seg(t, EARTH.limbs, EARTH.limbs + 450));
    ctx.strokeStyle = GREEN; ctx.fillStyle = GREEN;
    if (limb > 0.01) {
      ctx.globalAlpha = 0.95;
      var step = Math.sin(t / 140) * (t > EARTH.limbs + 450 && t < EARTH.reach ? 1 : 0);
      for (var s = -1; s <= 1; s += 2) {
        var hx = ex + s * r * 0.42, hy = ey + r * 0.9;
        var brace = grabbing ? (s < 0 ? -r * 0.35 : r * 0.1) * lean : 0;
        var fx = hx + s * r * 0.14 * limb + brace + step * s * 4, fy = hy + r * 0.75 * limb;
        noodle(hx, hy, fx, fy, 0, 4);
        ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(fx - (s < 0 ? 10 : 2) * limb, fy); ctx.lineTo(fx + (s > 0 ? 10 : 2) * limb, fy); ctx.stroke();
      }
      var lsx = ex - r * 0.97, lsy = ey + r * 0.05;
      var wave = t < EARTH.reach ? Math.sin(t / 120) * 0.5 : -0.3 * lean;
      var lhx = lsx - r * 0.55 * limb, lhy = lsy - r * (0.45 + wave * 0.3) * limb;
      noodle(lsx, lsy, lhx, lhy, r * 0.12, 4); hand(lhx, lhy, 1, Math.atan2(lhy - lsy, lhx - lsx));

      var rsx = ex + r * 0.97, rsy = ey + r * 0.05;
      var restX = rsx + r * 0.55 * limb, restY = lsy - r * 0.45 * limb;
      var edgeX = ox + W * pull.edge;
      var reach = ease(seg(t, EARTH.reach, EARTH.grab));
      var rhx, rhy;
      if (t < EARTH.release) { rhx = lerp(restX, edgeX - 4, reach); rhy = lerp(restY, ey, reach); }
      else { var back = outBack(seg(t, EARTH.release, EARTH.release + 500)); rhx = lerp(edgeX - 4, restX, back); rhy = lerp(ey, restY, back); }
      var tension = grabbing ? 1 : reach;
      noodle(rsx, rsy, rhx, rhy, r * 0.35 * (1 - tension) + 6, 4);
      hand(rhx, rhy, grabbing ? 0 : 1, Math.atan2(rhy - rsy, rhx - rsx));
      if (grabbing) { ctx.globalAlpha = 0.35; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(edgeX, 0); ctx.lineTo(edgeX, H); ctx.stroke(); }
    }

    ctx.globalAlpha = 1;
    ctx.font = (r * 0.12).toFixed(1) + "px \"Iowan Old Style\", \"Palatino Linotype\", Palatino, \"Book Antiqua\", Georgia, serif";
    ctx.fillStyle = "#030604"; ctx.globalAlpha = seg(t, 900, 1500);
    ctx.beginPath(); ctx.arc(ex, ey, r, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(60,240,138,.25)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = GREEN;
    var yaw = t / 1000 * 0.5, cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(0.35), sp = Math.sin(0.35);
    for (var m = 0; m < 12; m++) EG[(Math.random() * EG.length) | 0].ch = pick();
    for (var i = 0; i < EG.length; i++) {
      var g = EG[i], kk = seg(t, g.at, g.at + 650); if (kk <= 0) continue;
      var x1 = g.x * cyw + g.z * syw, z1 = -g.x * syw + g.z * cyw, y2 = g.y * cp - z1 * sp, z2 = g.y * sp + z1 * cp;
      if (kk >= 1 && z2 < 0.05) continue;
      var e = outCubic(kk), px = ex + lerp(g.sx * W * 0.5, x1 * r, e), py = ey + lerp(g.sy * H * 0.5, -y2 * r, e);
      var depth = kk >= 1 ? Math.max(0.3, z2) : 1;
      glyph(g.ch, px, py, 0.6 + 0.4 * depth, (g.land ? 0.3 + 0.65 * depth : 0.08 + 0.12 * depth) * Math.min(1, kk * 2));
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1;
  }

  function earthScene(t) {
    var e = IDX.earth;
    if (t >= EARTH.pull && t < EARTH.release) {
      var p = ease(seg(t, EARTH.pull, EARTH.release - 100));
      cam.free = false; cam.x = e + p * 0.5; cam.v = 0;
      pull.comp = cam.x - e; pull.edge = 1;
    } else if (t >= EARTH.release && cam.t === e) {
      pull.frozen = pull.comp; cam.free = true; cam.v = 0.4; go(e + 1); cam.v = 0.6;
    }
  }

  var worm = { t: -1, hist: [], spans: [], box: null, x0: 0, x1: 0, y0: 0 };
  function startWorm() {
    var cr = document.getElementById("ob-card").getBoundingClientRect();
    worm.x0 = W + 60; worm.x1 = -60; worm.y0 = cr.top + cr.height * 0.62;
    worm.box = document.createElement("div"); worm.box.className = "ob-worm";
    worm.spans = [];
    for (var i = 0; i < 13; i++) {
      var b = document.createElement("b"); b.textContent = i ? pick() : "<";
      worm.box.appendChild(b); worm.spans.push(b);
    }
    root.appendChild(worm.box);
    worm.t = 0; worm.hist = [];
  }
  function updateWorm(dt) {
    worm.t += dt;
    var e = seg(worm.t, 0, 1.5);
    var x = lerp(worm.x0, worm.x1, e), y = worm.y0 + Math.sin(worm.t * 10) * 14;
    worm.hist.unshift({ x: x, y: y });
    if (worm.hist.length > 200) worm.hist.length = 200;
    var fade = 1 - seg(worm.t, 1.35, 1.6);
    for (var i = 0; i < worm.spans.length; i++) {
      var p = worm.hist[Math.min(worm.hist.length - 1, i * 2)], sp = worm.spans[i];
      sp.style.transform = "translate(" + (p.x - 9).toFixed(1) + "px," + (p.y - 9).toFixed(1) + "px)";
      sp.style.opacity = fade.toFixed(3);
      if (i === 0) sp.textContent = Math.floor(worm.t * 8) % 2 ? "<" : ">";
      else if (Math.random() < 0.25) sp.textContent = pick();
    }
    if (worm.t >= 1.6) { worm.box.remove(); worm.t = -1; }
  }

  var last = performance.now();
  function frame(nowT) {
    if (done) return;
    var dt = Math.min(0.05, (nowT - last) / 1000); last = nowT;
    clock += dt * 1000;
    stepCam(dt);
    var name = scenes[cur];
    if (sceneT0[name] == null && arrived()) sceneT0[name] = clock;
    if (name === "intro" && sceneT0.intro == null) sceneT0.intro = clock;
    var lt = sceneT0[name] == null ? -1 : clock - sceneT0[name];

    if (name === "intro" && lt >= INTRO.end) go(cur + 1);
    if (name === "earth" && lt >= 0) earthScene(lt);
    if (name === "home" && arrived()) { finish(); return; }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    var bgL = (0 - cam.x) * W, bgR = (HOME - cam.x) * W;
    ctx.fillStyle = "#030504"; ctx.fillRect(Math.max(0, bgL), 0, Math.min(W, bgR) - Math.max(0, bgL), H);
    ctx.fillStyle = GREEN; ctx.textAlign = "center"; ctx.textBaseline = "middle";

    if (IDX.intro !== undefined) {
      var oi = (IDX.intro - cam.x) * W;
      if (oi > -W && oi < W) drawIntro(sceneT0.intro == null ? 0 : clock - sceneT0.intro, oi);
    }
    if (IDX.earth !== undefined) {
      var oe = (IDX.earth - cam.x) * W;
      if (oe > -W * 1.2 && oe < W) drawEarth(sceneT0.earth == null ? 0 : clock - sceneT0.earth, oe);
    }
    panels.forEach(function (p) {
      var o = (IDX[p.dataset.scene] - cam.x) * W;
      p.style.transform = "translate3d(" + o.toFixed(1) + "px,0,0)";
      p.style.visibility = Math.abs(o) > W * 1.05 ? "hidden" : "visible";
    });
    var locked = !agreed && IDX.consent !== undefined && cur === IDX.consent;
    skipBtn.style.display = locked || name === "home" ? "none" : "";
    if (worm.t >= 0) updateWorm(dt);
    requestAnimationFrame(frame);
  }
  if (reduce || gate) { cam.x = cam.t = IDX.consent; }
  requestAnimationFrame(frame);
})();
