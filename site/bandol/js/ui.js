import { CHAPTERS, SWATCHES } from './config.js';

const $ = (s, el = document) => el.querySelector(s);

export function createUI({ hotspots, onSelect, onOverview, onMode, onClose }) {
  const pinsEl = $('#pins');
  const panel = $('#panel');
  let current = -1;

  // --- Pins ---------------------------------------------------------------------
  const pins = hotspots.map((h, k) => {
    const b = document.createElement('button');
    b.className = 'pin far hidden';
    b.innerHTML = `<span class="pin-dot"></span><span class="pin-label"><span class="mono">${h.n}</span>${h.short}</span>`;
    b.setAttribute('aria-label', `${h.n} ${h.title}`);
    b.addEventListener('click', () => select(k));
    pinsEl.appendChild(b);
    return b;
  });

  // --- Side list: every change, grouped by chapter, as plain buttons --------------------
  const listEl = $('#changes');
  const picker = $('#room-picker');
  picker.addEventListener('change', () => {
    select(Number(picker.value));
    picker.selectedIndex = 0;
  });
  listEl.innerHTML = CHAPTERS.map((c) => {
    const items = hotspots.map((h, k) => [h, k]).filter(([h]) => h.chapter === c.id);
    const group = document.createElement('optgroup');
    group.label = c.label;
    items.forEach(([h, k]) => group.append(new Option(`${h.n} · ${h.title}`, k)));
    picker.append(group);
    return `<h2 id="ch-${c.id}">${c.label}</h2><ol aria-labelledby="ch-${c.id}">` +
      items.map(([h, k]) => `<li><button data-k="${k}" aria-label="${h.n} ${h.title}, ${h.sub}"><span class="mono">${h.n}</span><span class="ch-title">${h.short}</span></button></li>`).join('') +
      '</ol>';
  }).join('');
  listEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]');
    if (b) select(+b.dataset.k);
  });
  const listButtons = [...listEl.querySelectorAll('button[data-k]')];
  const markList = (k) => listButtons.forEach((b) => b.setAttribute('aria-current', String(+b.dataset.k === k)));

  function placePin(k, x, y, visible) {
    const p = pins[k];
    if (!visible && p.classList.contains('hidden')) return;
    p.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    p.classList.toggle('hidden', !visible);
  }

  // --- Capsule ----------------------------------------------------------------------
  const seg = $('#mode');
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    if (b.dataset.mode === 'before' && hotspots[current]?.interior) {
      close();
      onOverview();
      setChapter('overview');
    }
    onMode(b.dataset.mode);
  });
  const chaptersEl = $('#chapters');
  chaptersEl.innerHTML = `<button data-ch="overview" class="active">Vue d’ensemble</button>` +
    CHAPTERS.map((c) => `<button data-ch="${c.id}">${c.label}</button>`).join('');
  chaptersEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-ch]');
    if (!b) return;
    if (b.dataset.ch === 'overview') { close(); onOverview(); setChapter('overview'); return; }
    select(hotspots.findIndex((h) => h.chapter === b.dataset.ch));
  });
  function setChapter(id) {
    chaptersEl.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.ch === id));
  }

  // --- Material callouts ------------------------------------------------------------
  const coEl = $('#callouts');
  let callouts = [], coTimer = 0;
  function showCallouts(h) {
    clearTimeout(coTimer);
    coEl.innerHTML = '';
    callouts = (SWATCHES[h?.id] || []).map((sw, i) => {
      const el = document.createElement('div');
      el.className = 'callout';
      el.style.setProperty('--h', `${56 + i * 28}px`);
      const bg = sw.tex ? `background-image:url(assets/tex/${sw.tex}/diff.jpg);${sw.tint ? `filter:${sw.tint};` : ''}` : `background:${sw.color};`;
      el.innerHTML = `<span class="co-dot"></span><span class="co-line"></span><span class="co-tag"><span class="co-sw" style="${bg}"></span><span class="mono">${sw.label}</span></span>`;
      coEl.appendChild(el);
      return { el, at: sw.at };
    });
    coTimer = setTimeout(() => callouts.forEach((c, i) => setTimeout(() => c.el.classList.add('in'), i * 140)), 1500);
  }

  // --- Panel ---------------------------------------------------------------------------
  // The body scrolls under a fixed head; soft inner shadows show at an edge only while there is more to read past it.
  const body = $('.panel-body', panel);
  const scrollHints = () => {
    const up = body.scrollTop > 2, down = body.scrollTop + body.clientHeight < body.scrollHeight - 2;
    panel.classList.toggle('more-up', up); panel.classList.toggle('more-down', down);
  };
  body.addEventListener('scroll', scrollHints, { passive: true });
  new ResizeObserver(scrollHints).observe(body);
  // On a phone the arrows sit in the card's head; on a desktop at its foot.
  const nav = $('.panel-nav', panel), head = $('.panel-head', panel), narrow = matchMedia('(max-width: 720px)');
  const placeNav = () => { if (narrow.matches) head.insertBefore(nav, $('#panel-close')); else body.appendChild(nav); };
  narrow.addEventListener('change', placeNav); placeNav();
  // On a phone the card opens as a sheet that shows only its head and title, so the model stays in view;
  // pull it up (or tap it) for the photos and details, pull it back down to tuck it away.
  const grab = $('.panel-grab', panel);
  const setPeek = (on) => {
    on = on && narrow.matches;
    panel.classList.toggle('peek', on);
    document.body.classList.toggle('panel-full', !on);
    grab.setAttribute('aria-expanded', String(!on));
    grab.setAttribute('aria-label', on ? 'Afficher le détail' : 'Réduire');
    if (on) body.scrollTop = 0;
    requestAnimationFrame(scrollHints);
  };
  const measurePeek = () => {
    if (!narrow.matches || current < 0) return;
    const top = panel.getBoundingClientRect().top, cap = $('#p-title').getBoundingClientRect().bottom + body.scrollTop;
    panel.style.setProperty('--peek', `${Math.ceil(cap - top + 10)}px`);
  };
  addEventListener('resize', measurePeek);
  narrow.addEventListener('change', () => setPeek(panel.classList.contains('peek')));
  grab.addEventListener('click', (e) => { if (e.detail === 0) setPeek(!panel.classList.contains('peek')); }); // keyboard; touch goes through the drag below
  let drag = null;
  panel.addEventListener('pointerdown', (e) => {
    if (!narrow.matches || e.button > 0 || e.target.closest('button:not(.panel-grab), input, a')) return;
    if (!panel.classList.contains('peek') && !e.target.closest('.panel-grab, .panel-head')) return; // open: dragged by its head only
    drag = { id: e.pointerId, y: e.clientY, h: panel.getBoundingClientRect().height, moved: false, peek: panel.classList.contains('peek'), grab: !!e.target.closest('.panel-grab') };
  });
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) < 6) return;
    if (!drag.moved) { drag.moved = true; panel.classList.add('dragging'); }
    const peekH = parseFloat(getComputedStyle(panel).getPropertyValue('--peek')) || 160;
    panel.style.maxHeight = `${Math.max(peekH * 0.85, Math.min(innerHeight * 0.62, drag.h - dy))}px`;
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { moved, peek, grab: onGrab, y } = drag, dy = e.clientY - y;
    drag = null;
    panel.classList.remove('dragging');
    panel.style.maxHeight = '';
    if (!moved) { if (peek || onGrab) setPeek(!peek); return; }
    setPeek(peek ? dy > -40 : dy > 40);
  };
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);
  const slider = $('#compare-range');
  slider.addEventListener('input', () => panel.style.setProperty('--split', `${slider.value}%`));
  $('#panel-close').addEventListener('click', () => { close(); onClose(); setChapter('overview'); });
  $('#prev').addEventListener('click', () => select((current - 1 + hotspots.length) % hotspots.length));
  $('#next').addEventListener('click', () => select((current + 1) % hotspots.length));
  let photoIdx = 0;
  $('#photo-next').addEventListener('click', () => { photoIdx++; fillMedia(hotspots[current]); });

  let mediaRequest = 0;
  async function fillMedia(h) {
    const request = ++mediaRequest;
    const media = $('#media');
    if (!h.pairs?.length) {
      media.dataset.state = 'empty';
      return;
    }
    const p = h.pairs[photoIdx % h.pairs.length];
    const before = $('#img-before'), after = $('#img-after');
    $('#photo-next').hidden = h.pairs.length < 2;
    media.dataset.state = 'loading';
    media.style.setProperty('--ratio', p.ratio);
    $('#media-tag').textContent = p.label;
    before.src = `assets/pairs/${p.img}-avant.${p.ext}`;
    after.src = `assets/pairs/${p.img}-apres.${p.ext}`;
    try {
      await Promise.all([before.decode(), after.decode()]);
    } catch {
      if (request === mediaRequest) media.dataset.state = 'empty';
      return;
    }
    if (request !== mediaRequest) return;
    media.dataset.state = 'compare';
    slider.value = 50;
    panel.style.setProperty('--split', '50%');
  }

  function select(k, pi = 0) {
    if (!hotspots[k]) return;
    const h = hotspots[k];
    current = k; photoIdx = pi;
    document.body.classList.add('explored', 'panel-open');
    panel.inert = false;
    pins.forEach((p, i) => p.classList.toggle('active', i === k));
    markList(k);
    $('#p-index').textContent = `${h.n} / ${String(hotspots.length).padStart(2, '0')}`;
    $('#p-chapter').textContent = CHAPTERS.find((c) => c.id === h.chapter).label;
    const title = $('#p-title');
    title.textContent = h.title;
    if (h.sub) {
      const area = document.createElement('span');
      area.textContent = ' ' + h.sub;
      title.append(area);
    }
    $('#p-caption').textContent = h.caption;
    $('#p-changes').innerHTML = h.changes.map((c) => `<li>${c}</li>`).join('');
    panel.classList.remove('in'); void panel.offsetWidth; panel.classList.add('in');
    body.scrollTop = 0; requestAnimationFrame(scrollHints);
    if (!narrow.matches) listButtons[k].scrollIntoView({ block: 'nearest' });
    setPeek(true); requestAnimationFrame(measurePeek);
    fillMedia(h);
    setChapter(h.chapter);
    showCallouts(h);
    onSelect(h);
  }
  function close() {
    current = -1;
    panel.inert = true;
    mediaRequest++;
    pins.forEach((p) => p.classList.remove('active'));
    markList(-1);
    panel.classList.remove('in');
    document.body.classList.remove('panel-open', 'panel-full');
    showCallouts(null);
  }

  // --- Capsule outline: the bar, a pinched neck, then the © bubble, as one path ---------------
  const capsule = $('#capsule');
  // Two touching blobs, as in a metaball: the bar's rounded end and the © circle, bridged by two
  // concave fillets tangent to both, so the neck pinches smoothly instead of running as a tube.
  const drawCapsule = () => {
    const W = capsule.offsetWidth, H = capsule.offsetHeight;
    if (!W || !H) { capsule.style.removeProperty('--shape'); return; }
    const r = H / 2, cx = W - r, d = 2.7 * r, Lc = cx - d, rho = 0.7 * r;
    const yf = Math.sqrt((r + rho) ** 2 - (d / 2) ** 2);           // fillet centre, above/below the axis
    const ux = d / 2 / (r + rho), uy = yf / (r + rho);              // unit vector bar end -> fillet centre
    const t1 = [Lc + r * ux, r - r * uy], t2 = [cx - r * ux, r - r * uy]; // tangent points, top
    const f = (v) => v.toFixed(2), P = (p, flip) => `${f(p[0])} ${f(flip ? H - p[1] : p[1])}`;
    capsule.style.setProperty('--shape', `path('M ${f(r)} 0 L ${f(Lc)} 0 `
      + `A ${f(r)} ${f(r)} 0 0 1 ${P(t1)} A ${f(rho)} ${f(rho)} 0 0 0 ${P(t2)} `
      + `A ${f(r)} ${f(r)} 0 1 1 ${P(t2, 1)} A ${f(rho)} ${f(rho)} 0 0 0 ${P(t1, 1)} `
      + `A ${f(r)} ${f(r)} 0 0 1 ${f(Lc)} ${f(H)} L ${f(r)} ${f(H)} A ${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 Z')`);
  };
  new ResizeObserver(drawCapsule).observe(capsule);
  addEventListener('resize', drawCapsule);

  // --- Credits: a small popover above the © at the end of the capsule ---------------------
  const credBtn = $('#credits-btn'), cred = $('#credits');
  let credTimer = 0;
  function setCredits(open) {
    if (open === (credBtn.getAttribute('aria-expanded') === 'true')) return;
    credBtn.setAttribute('aria-expanded', String(open));
    clearTimeout(credTimer);
    if (open) {
      cred.hidden = false;
      const r = credBtn.getBoundingClientRect(), w = cred.offsetWidth;
      cred.style.left = `${Math.min(innerWidth - 16, Math.max(w + 16, r.right + 4))}px`;
      cred.style.bottom = `${innerHeight - r.top + 12}px`;
      cred.classList.add('in');
    } else {
      cred.classList.remove('in');
      credTimer = setTimeout(() => (cred.hidden = true), 160);
    }
  }
  credBtn.addEventListener('click', () => setCredits(credBtn.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('pointerdown', (e) => {
    if (!cred.hidden && !cred.contains(e.target) && !credBtn.contains(e.target)) setCredits(false);
  });

  // --- Avant / Après: every pair of site photos in one gallery ----------------------------
  const PAIRS = [];
  hotspots.forEach((h, k) => (h.pairs || []).forEach((p, pi) => {
    if (!PAIRS.some((q) => q.img === p.img)) PAIRS.push({ ...p, k, pi });
  }));
  const thumb = (img, side) => `assets/pairs/thumbs/${img}-${side}.jpg`;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pairsBtn = $('#pairs-btn'), gal = $('#gallery');
  const gFrame = $('.g-frame', gal), gCard = $('.g-card', gal), gBefore = $('.g-before', gal), gAfter = $('.g-after', gal);
  const gSides = gal.querySelectorAll('.g-side'), gTilt = $('.g-tilt', gal);
  let gi = 0, galOpen = false, lastFocus = null, galTimer = 0, flipTimer = 0;

  if (!PAIRS.length) pairsBtn.hidden = true;
  const fanPairs = [PAIRS[2], PAIRS[5], PAIRS[0]].filter(Boolean); // back left, back right, top
  $('.fan', pairsBtn).innerHTML = fanPairs.map((p, i) => i < fanPairs.length - 1
    ? `<span class="fan-card" style="background-image:url(${thumb(p.img, 'apres')})"></span>`
    : `<span class="fan-card" style="background-image:url(${thumb(p.img, 'avant')})"><span class="after" style="background-image:url(${thumb(p.img, 'apres')})"></span><span class="seam"></span></span>`).join('');
  $('.pairs-count', pairsBtn).textContent = `${String(PAIRS.length).padStart(2, '0')} vues du site`;

  // Every pair, sharp and in order, in a strip under the card: one click to any of them.
  const strip = $('.g-strip', gal);
  strip.innerHTML = PAIRS.map((p, i) => `<button class="g-thumb" data-i="${i}" tabindex="-1" aria-label="${p.label}" title="${p.label}"><img src="${thumb(p.img, 'apres')}" alt="" decoding="async" draggable="false"></button>`).join('');
  const thumbs = [...strip.children];
  function markThumb(smoothly) {
    thumbs.forEach((b, i) => { b.toggleAttribute('aria-current', i === gi); b.tabIndex = i === gi ? 0 : -1; });
    const b = thumbs[gi];
    strip.scrollTo({ left: b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: smoothly && !reduced ? 'smooth' : 'instant' });
    stripEnds();
  }
  // fade only the side that has more pictures to show
  function stripEnds() {
    const max = strip.scrollWidth - strip.clientWidth;
    strip.style.setProperty('--l', strip.scrollLeft > 2 ? '28px' : '0px');
    strip.style.setProperty('--r', strip.scrollLeft < max - 2 ? '28px' : '0px');
  }
  strip.addEventListener('scroll', stripEnds, { passive: true });
  strip.addEventListener('wheel', (e) => { // a mouse wheel moves the strip sideways
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || strip.scrollWidth <= strip.clientWidth) return;
    e.preventDefault(); strip.scrollLeft += e.deltaY;
  }, { passive: false });
  strip.addEventListener('click', (e) => { const b = e.target.closest('.g-thumb'); if (b) bring(+b.dataset.i); });

  // On a wide window six of the pairs also float around the card at different depths, the nearest large and out of focus.
  // Pick one and it comes into the centre while the card that was there drifts out to its place.
  const deck = $('.g-deck', gal);
  deck.innerHTML = PAIRS.map((p, i) => `<button class="g-fly" data-i="${i}" aria-label="${p.label}"><span class="g-bob"><span class="g-blur"><span class="g-mini"><img src="${thumb(p.img, 'apres')}" alt="" decoding="async"></span></span></span></button>`).join('');
  const flies = [...deck.children];
  const slotOf = new Map(); // pair -> slot; the pair in the card has none
  // slot: centre x and y (share of the screen), width (share of the card), turn (deg), blur (px), depth (0 far … 1 near)
  const SLOTS = [[0.13, 0.2, 0.3, -9, 0, 0.3], [0.13, 0.74, 0.5, 6, 0, 0.55], [0.87, 0.19, 0.26, 10, 0, 0.2], [0.88, 0.75, 0.44, -6, 0, 0.5], [0.02, 0.46, 0.6, 5, 5, 1], [0.985, 0.45, 0.56, -8, 4, 0.9]];
  function layoutDeck() {
    const vw = innerWidth, vh = innerHeight;
    deck.hidden = vw / vh < 1.25; // no room beside the card: the strip has them all
    const cw = (vh - 240) * 0.7; // an upright card, whatever is in the middle now
    flies.forEach((f, i) => {
      const s = slotOf.get(i);
      const away = !(s < SLOTS.length); // in the card, or only in the strip
      f.classList.toggle('home', away);
      if (away) return;
      const [x, y, w, r, b, z] = SLOTS[s], W = cw * w * 0.68, H = (W * 4) / 3;
      f.style.cssText = `left:${(x * vw - W / 2).toFixed(1)}px;top:${(y * vh - H / 2).toFixed(1)}px;width:${W.toFixed(1)}px;height:${H.toFixed(1)}px;`
        + `z-index:${z > 0.8 ? 2 : 0};--z:${z};--r:${r}deg;--b:${b}px;--i:${s};--d:${(9.5 - z * 3.5 + ((s * 1.3) % 1.5)).toFixed(1)}s;--ox:${((x - 0.5) * vw * 0.7).toFixed(0)}px;--oy:${((y - 0.5) * vh * 0.7).toFixed(0)}px`;
    });
  }
  addEventListener('resize', () => { if (galOpen) { layoutDeck(); markThumb(false); } });
  const EASE = 'cubic-bezier(.22, 1, .36, 1)';
  const fromTo = (a, b, r = 0) => `translate(${(a.x + a.width / 2 - b.x - b.width / 2).toFixed(1)}px, ${(a.y + a.height / 2 - b.y - b.height / 2).toFixed(1)}px) scale(${(a.width / b.width).toFixed(4)}) rotate(${r}deg)`;
  function bring(j) {
    j = (j + PAIRS.length) % PAIRS.length;
    if (!galOpen || j === gi) return;
    const i = gi, f = flies[j], back = flies[i];
    gFrame.getAnimations().forEach((a) => a.cancel()); // a quick second click: measure the card at rest
    const floats = (el) => !deck.hidden && !el.classList.contains('home'), afloat = floats(f);
    const from = (afloat ? $('.g-mini', f) : thumbs[j]).getBoundingClientRect(), fr = gFrame.getBoundingClientRect();
    const card = { x: fr.x + fr.width * 0.03, y: fr.y + fr.height * 0.03, width: fr.width * 0.94, height: fr.height * 0.94 };
    const slot = slotOf.get(j), r = afloat && parseFloat(f.style.getPropertyValue('--r')) || 0, b = afloat && parseFloat(f.style.getPropertyValue('--b')) || 0;
    slotOf.delete(j); slotOf.set(i, slot);
    layoutDeck();
    showPair(j, true);
    if (reduced) return;
    // the picked card flies in from where it floated, or from the strip...
    gFrame.animate([{ transform: fromTo(from, card, r) }, { transform: 'none' }], { duration: 780, easing: EASE });
    gCard.animate([{ filter: `blur(${b}px)` }, { filter: 'blur(0px)' }], { duration: 500, easing: EASE });
    // ...and the one that was in the card goes out to the spot it left
    if (!floats(back)) return;
    const to = back.getBoundingClientRect();
    back.animate([{ transform: fromTo(card, to), opacity: 1 }, { transform: 'none', opacity: 1 }], { duration: 860, easing: EASE });
    $('.g-blur', back).animate([{ filter: 'blur(0px)' }, { filter: `blur(${b}px)` }], { duration: 860, easing: EASE });
  }
  deck.addEventListener('click', (e) => { const f = e.target.closest('.g-fly'); if (f) bring(+f.dataset.i); });

  // A lenticular card: tilt it one way it's the site today, the other way the project. Between the
  // two, the pictures come through in thin interleaved strips, like a ribbed plastic print.
  const MAX = 22, REST = 13, FLIP = 6; // degrees: furthest tilt, where it rests, half-width of the flip
  let ang = -REST, vel = 0, tgt = -REST, angX = 0, tgtX = 0, raf = 0, last = 0, cardDrag = null, touched = false;
  const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  function paintCard() {
    const t = smooth((ang + FLIP) / (2 * FLIP)), s = ang / MAX;
    gCard.style.transform = `rotateY(${ang.toFixed(2)}deg) rotateX(${angX.toFixed(2)}deg)`;
    gCard.style.setProperty('--t', t.toFixed(3));
    gCard.style.setProperty('--s', s.toFixed(3));
    gCard.style.setProperty('--m', (1 - Math.abs(2 * t - 1)).toFixed(3));
    gCard.classList.toggle('at-0', t < 0.002);
    gCard.classList.toggle('at-1', t > 0.998);
    gTilt.style.setProperty('--s', s.toFixed(3));
    gSides.forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.side === (t >= 0.5 ? 1 : 0))));
  }
  function stepCard(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const k = 180, c = 2 * Math.sqrt(k) * 0.7; // a spring with a little overshoot, like a card let go
    vel += ((tgt - ang) * k - vel * c) * dt; ang += vel * dt;
    angX += (tgtX - angX) * Math.min(1, dt * 10);
    if (Math.abs(tgt - ang) < 0.02 && Math.abs(vel) < 0.02 && Math.abs(tgtX - angX) < 0.02) { ang = tgt; angX = tgtX; vel = 0; raf = 0; paintCard(); return; }
    paintCard();
    raf = requestAnimationFrame(stepCard);
  }
  function tiltTo(a, x = 0, now = false) {
    tgt = Math.max(-MAX, Math.min(MAX, a)); tgtX = x;
    if (now || reduced) { cancelAnimationFrame(raf); raf = 0; ang = tgt; angX = tgtX; vel = 0; paintCard(); return; }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(stepCard); }
  }
  const settle = (side) => tiltTo(side ? REST : -REST);
  const sideNow = () => (ang > 0 ? 1 : 0);
  const hoverable = matchMedia('(hover: hover) and (pointer: fine)').matches;
  gFrame.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && hoverable) return;
    touched = true; clearTimeout(flipTimer);
    cardDrag = { x: e.clientX, a: ang, moved: false };
    try { gFrame.setPointerCapture(e.pointerId); } catch {}
  });
  gFrame.addEventListener('pointermove', (e) => {
    const r = gFrame.getBoundingClientRect();
    if (cardDrag) {
      const dx = e.clientX - cardDrag.x;
      cardDrag.dx = dx;
      if (Math.abs(dx) > 6) cardDrag.moved = true;
      if (cardDrag.moved) tiltTo(cardDrag.a + (dx / (r.width / 2)) * MAX * 1.3);
    } else if (e.pointerType === 'mouse' && hoverable) {
      touched = true; clearTimeout(flipTimer);
      const px = ((e.clientX - r.left) / r.width) * 2 - 1, py = ((e.clientY - r.top) / r.height) * 2 - 1;
      tiltTo(Math.max(-1, Math.min(1, px * 1.15)) * MAX, -py * 5);
    }
  });
  const release = () => {
    if (!cardDrag) return;
    const d = cardDrag; cardDrag = null;
    if (!d.moved) return settle(1 - sideNow()); // a tap flips it
    settle(d.dx > 24 ? 1 : d.dx < -24 ? 0 : sideNow()); // a swipe turns it the way it went
  };
  gFrame.addEventListener('pointerup', release);
  gFrame.addEventListener('pointercancel', release);
  gFrame.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !cardDrag) settle(sideNow()); });
  gSides.forEach((b) => b.addEventListener('click', () => { touched = true; clearTimeout(flipTimer); settle(+b.dataset.side); }));

  async function showPair(i, fromDeck = false) {
    gi = (i + PAIRS.length) % PAIRS.length;
    const p = PAIRS[gi], h = hotspots[p.k];
    $('.g-index', gal).textContent = `${String(gi + 1).padStart(2, '0')} / ${String(PAIRS.length).padStart(2, '0')}`;
    $('.g-title', gal).innerHTML = `${p.label} <span>· ${h.n} ${h.short}</span>`;
    markThumb(fromDeck);
    clearTimeout(flipTimer); touched = false;
    // A card brought in from the deck arrives on the project side, as it floated. On opening, the
    // card shows the site as it is, then turns to the project.
    tiltTo(fromDeck ? REST : -REST, 0, true);
    // the small pictures first (already loaded for the deck), then the full ones once decoded
    gFrame.style.setProperty('--ratio', p.ratio);
    gFrame.classList.toggle('land', p.land);
    gBefore.src = thumb(p.img, 'avant'); gAfter.src = thumb(p.img, 'apres');
    const full = ['avant', 'apres'].map((side) => { const im = new Image(); im.src = `assets/pairs/${p.img}-${side}.${p.ext || 'jpg'}`; return im; });
    if (!fromDeck) {
      if (reduced) settle(1);
      else flipTimer = setTimeout(() => { if (!touched) settle(1); }, 900);
    }
    try { await Promise.all(full.map((im) => im.decode())); } catch { return; }
    if (PAIRS[gi] !== p || !galOpen) return;
    gBefore.src = full[0].src; gAfter.src = full[1].src;
    const n = PAIRS[(gi + 1) % PAIRS.length]; // warm the next pair
    [new Image(), new Image()].forEach((im, j) => (im.src = `assets/pairs/${n.img}-${j ? 'apres' : 'avant'}.${n.ext || 'jpg'}`));
  }
  function openGallery(i = 0) {
    lastFocus = document.activeElement; galOpen = true;
    setCredits(false);
    clearTimeout(galTimer);
    gal.hidden = false;
    slotOf.clear();
    let n = 0;
    PAIRS.forEach((_, k) => { if (k !== i) slotOf.set(k, n++); });
    layoutDeck();
    void gal.offsetWidth; gal.classList.add('in');
    document.body.classList.add('gallery-open');
    showPair(i);
    $('.g-close', gal).focus({ preventScroll: true });
  }
  function closeGallery() {
    if (!galOpen) return;
    galOpen = false; clearTimeout(flipTimer);
    gal.classList.remove('in');
    document.body.classList.remove('gallery-open');
    galTimer = setTimeout(() => (gal.hidden = true), 200);
    lastFocus?.focus?.({ preventScroll: true });
  }
  pairsBtn.addEventListener('click', () => openGallery(0));
  $('.g-close', gal).addEventListener('click', closeGallery);
  $('.g-prev', gal).addEventListener('click', () => bring(gi - 1));
  $('.g-next', gal).addEventListener('click', () => bring(gi + 1));
  $('.g-goto', gal).addEventListener('click', () => { const p = PAIRS[gi]; closeGallery(); select(p.k, p.pi); });
  gal.addEventListener('click', (e) => { if (e.target === gal || e.target.matches('.g-deck, .g-stage, .g-foot, .g-head, .g-sides')) closeGallery(); });

  addEventListener('keydown', (e) => {
    if (e.key.startsWith('Arrow') && e.target.matches?.('input, select')) return;
    if (galOpen) {
      if (e.key === 'Escape') closeGallery();
      if (e.key === 'ArrowRight') bring(gi + 1);
      if (e.key === 'ArrowLeft') bring(gi - 1);
      if (e.key === 'Tab') { // keep focus inside the gallery
        const f = [...gal.querySelectorAll('button, input')].filter((b) => b.tabIndex >= 0 && !b.classList.contains('home') && b.getClientRects().length);
        const at = f.indexOf(document.activeElement);
        if (e.shiftKey ? at <= 0 : at === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      }
      return;
    }
    if (e.key === 'Escape' && !cred.hidden) { setCredits(false); credBtn.focus(); return; }
    if (e.key === 'Escape' && current >= 0) { close(); onClose(); setChapter('overview'); }
    if (e.key === 'ArrowRight' && current >= 0) select((current + 1) % hotspots.length);
    if (e.key === 'ArrowLeft' && current >= 0) select((current - 1 + hotspots.length) % hotspots.length);
  });

  // --- Intro ------------------------------------------------------------------------------
  $('#start').addEventListener('click', () => {
    document.body.classList.add('explored');
    onMode('after');
  });

  const scanEl = $('#scan');
  return {
    placePin,
    get callouts() { return callouts; },
    setMode(m) {
      seg.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === m);
        b.setAttribute('aria-pressed', String(b.dataset.mode === m));
      });
      seg.dataset.mode = m;
      document.body.dataset.mode = m;
    },
    setInterior(on) { document.body.classList.toggle('interior', on); },
    setScan(t, m) {
      scanEl.hidden = t === null;
      if (t === null) return;
      if (scanEl.dataset.to !== m) {
        scanEl.dataset.to = m;
        $('.scan-from', scanEl).textContent = m === 'after' ? 'Existant' : 'Projet';
        $('.scan-to', scanEl).textContent = m === 'after' ? 'Projet' : 'Existant';
      }
      scanEl.style.setProperty('--t', t.toFixed(4));
    },
  };
}
