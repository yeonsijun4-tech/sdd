// voltheme site (Christmas): the tree is drawn from the ground up in the hero, then steps aside to
// the right as you scroll and stays there while the sections rise in. Plus the photo demo.
(() => {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const later = (ms) => new Promise((r) => setTimeout(r, ms));
  const SPRING = 'linear(0, 0.006, 0.025 2.8%, 0.101 6.1%, 0.539 18.9%, 0.721 25.3%, 0.849 31.5%, 0.937 38.1%, 0.968 41.8%, 0.991 45.7%, 1.006 50.1%, 1.015 55%, 1.017 63.9%, 1.001 85.9%, 1)';

  Tree.init($('#tree'), { layout: 'hero', reduced: reduce });

  // ------------------------------------------------------------ hero
  async function opening() {
    const anim = (el, kf, o) => el && el.animate(kf, { fill: 'both', easing: 'cubic-bezier(.22,1,.36,1)', ...o });
    Tree.prepare();
    await later(250);
    Tree.draw(2400);
    await later(2450);
    Tree.star();
    const word = $('.word');
    anim(word, [{ opacity: 0, filter: 'blur(12px)', transform: 'translateY(0.12em)', letterSpacing: '0.02em' }, { opacity: 1, filter: 'blur(0)', transform: 'none', letterSpacing: '-0.04em' }], { duration: 1300 });
    anim($('small', word), [{ opacity: 0, letterSpacing: '0.4em' }, { opacity: 1, letterSpacing: '0.06em' }], { duration: 900, delay: 400 });
    anim($('.greet'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 500 });
    anim($('.lead'), [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 750 });
    anim($('.cta'), [{ opacity: 0, transform: 'translateY(14px) scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 880, easing: SPRING });
    anim($('.scroll-hint'), [{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: 1400 });
    root.classList.add('ready');
  }

  // ------------------------------------------------------------ the tree steps aside once you scroll past the hero
  let place = 'hero';
  const hero = $('.hero');
  const watchTree = new IntersectionObserver(([e]) => {
    const next = e.intersectionRatio > 0.45 ? 'hero' : 'bg';
    if (next !== place) { place = next; Tree.layout(next, reduce ? 0 : 1200); }
  }, { threshold: [0, 0.45, 1] });
  watchTree.observe(hero);

  // ------------------------------------------------------------ sections rise in as they arrive
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('lit'); io.unobserve(e.target); }
  }, { threshold: 0.22 });
  $$('.act, .download').forEach((s) => io.observe(s));

  // ------------------------------------------------------------ drop a photo on the demo window
  function demo() {
    const box = $('#demo');
    if (!box) return;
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
  if (reduce) { root.classList.add('ready'); $$('.act, .download').forEach((s) => s.classList.add('lit')); }
  else opening();
})();
