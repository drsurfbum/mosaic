// The canvas: a dark wall of approved tiles you drag and pinch. Tapping a tile keeps it
// where it is, darkens the rest and regrows the wall around it, best matches nearest.
// Each tile you tap joins a little strip at the bottom; tap one to jump back there.
//
// Every tile is placed in screen space (its own translate + scale), never inside one big
// moving layer. iPad WebKit (Safari, Brave, Home Screen app) left part of such a layer
// unpainted: a black band at the top that flickered while dragging, which also hid the
// way out. Close sits in the bottom dock too, so leaving never depends on the top bar.
import { rankAround } from '../related.js';

const CW = 150;
const G = 8;
const HC = 10; const HR = 13; // the layout window, repeated beyond its edges
const WC = HC * 2 + 1; const WR = HR * 2 + 1;
const cellHash = (a, b) => ((((a + 101) * 73856093) ^ ((b + 101) * 19349663)) >>> 0) % 1000;

export function makeCanvas({ content, pins, srcOf, focus, onOpen, onBack }) {
  const root = document.createElement('div');
  root.className = 'mz-cv';
  root.tabIndex = 0;
  root.setAttribute('aria-label', 'Canvas. Drag to move around, pinch or use plus and minus to zoom, and tap a tile to grow the wall around it.');
  root.innerHTML = `
    <div class="mz-cv-layer"></div>
    <div class="mz-bar"><button class="mz-ib" data-cv-back aria-label="Back">‹</button>
      <span class="mz-cv-z"><button class="mz-ib" data-cv-out aria-label="Zoom out">−</button><button class="mz-ib" data-cv-in aria-label="Zoom in">+</button></span></div>
    <div class="mz-cv-hint">Drag around · tap a tile to grow around it</div>
    <div class="mz-cv-dock"><button class="mz-cv-close" data-cv-close>✕ Close</button><div class="mz-trail" aria-label="Tiles you tapped"></div></div>`;
  const layer = root.querySelector('.mz-cv-layer');
  const trailEl = root.querySelector('.mz-trail');
  const hint = root.querySelector('.mz-cv-hint');
  const N = pins.length;
  const cam = { x: 0, y: 0, s: matchMedia('(min-width: 900px)').matches ? 0.85 : 0.62 };
  let vel = { x: 0, y: 0 };
  let assign = new Map();
  const ycache = new Map();
  let pool = new Map();
  let cur = focus || null;
  let trail = cur ? [cur] : [];
  let ti = trail.length - 1;

  function build(f) {
    const L = rankAround(content, pins, f);
    const cells = [];
    for (let c = -HC; c <= HC; c++) for (let r = -HR; r <= HR; r++) cells.push([c, r, Math.hypot(c, r * 0.72) + cellHash(c + 50, r + 50) / 4000]);
    cells.sort((a, b) => a[2] - b[2]);
    assign = new Map();
    let k = 0;
    const near = (c, r) => [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1], [c - 1, r - 1], [c + 1, r + 1], [c - 1, r + 1], [c + 1, r - 1]];
    for (const [c, r] of cells) {
      let pick; let tries = 0;
      do { pick = L[(k + tries) % N]; tries++; } while (tries < N && near(c, r).some(([a, b]) => assign.get(`${a},${b}`) === pick));
      assign.set(`${c},${r}`, pick);
      k++;
    }
    ycache.clear();
  }
  const wrapc = (c) => (((c + HC) % WC) + WC) % WC - HC;
  const wrapr = (r) => (((r + HR) % WR) + WR) % WR - HR;
  const tileAt = (c, r) => assign.get(`${wrapc(c)},${wrapr(r)}`);
  const hOf = (c, r) => Math.round(CW * Math.min(1.8, Math.max(0.8, tileAt(c, r).ratio || 1.4)));
  function yAt(c, r) {
    let o = ycache.get(c);
    if (!o) { o = { pos: { 0: -hOf(c, 0) / 2 + (Math.abs(c) % 2 ? 40 : 0) }, lo: 0, hi: 0 }; ycache.set(c, o); }
    while (o.hi < r) { o.pos[o.hi + 1] = o.pos[o.hi] + hOf(c, o.hi) + G; o.hi++; }
    while (o.lo > r) { o.pos[o.lo - 1] = o.pos[o.lo] - hOf(c, o.lo - 1) - G; o.lo--; }
    return o.pos[r];
  }
  function rowsIn(c, y0, y1) {
    let r = 0;
    while (yAt(c, r) > y0) r--;
    while (yAt(c, r) + hOf(c, r) < y0) r++;
    const out = [];
    for (; yAt(c, r) < y1; r++) out.push(r);
    return out;
  }

  function render(ripple) {
    const W = root.clientWidth || 360; const H = root.clientHeight || 700;
    const ox = W / 2 - cam.x * cam.s; const oy = H / 2 - cam.y * cam.s; const s = cam.s;
    root.classList.toggle('is-near', cam.s >= 0.9);
    const x0 = cam.x - W / 2 / cam.s - CW; const x1 = cam.x + W / 2 / cam.s + CW;
    const y0 = cam.y - H / 2 / cam.s - 60; const y1 = cam.y + H / 2 / cam.s + 60;
    const seen = new Set();
    for (let c = Math.floor(x0 / (CW + G)); c <= Math.ceil(x1 / (CW + G)); c++) {
      for (const r of rowsIn(c, y0, y1)) {
        const key = `${c},${r}`; const t = tileAt(c, r);
        seen.add(key);
        let el = pool.get(key);
        if (!el || el._t !== t) {
          if (!el) { el = document.createElement('div'); layer.appendChild(el); pool.set(key, el); }
          el._t = t; el._c = c; el._r = r;
          el.className = 'mz-ct';
          el.style.width = `${CW}px`;
          el.style.height = `${hOf(c, r)}px`;
          el.style.background = t.palette?.[0] || '#2a2533';
          const img = new Image();
          img.alt = '';
          img.decoding = 'async';
          img.draggable = false;
          img.style.transitionDelay = ripple ? `${120 + Math.min(Math.hypot(c, r * 0.72), 9) * 70}ms` : '0ms';
          img.onload = () => el.classList.add('is-in');
          img.src = srcOf(t);
          const open = document.createElement('span');
          open.className = 'mz-ct-open';
          open.textContent = 'Open';
          el.replaceChildren(img, open);
          el.setAttribute('aria-label', t.title);
        }
        const sx = ox + (c * (CW + G) - CW / 2) * s; const sy = oy + yAt(c, r) * s;
        el.style.transform = `translate(${sx.toFixed(2)}px, ${sy.toFixed(2)}px) scale(${s})`;
      }
    }
    for (const [k, el] of pool) if (!seen.has(k)) { el.remove(); pool.delete(k); }
  }

  function drawTrail() {
    trailEl.hidden = !trail.length;
    trailEl.replaceChildren(...trail.map((f, i) => {
      const b = document.createElement('button');
      b.className = `mz-crumb${i === ti ? ' is-on' : ''}`;
      if (f.color) b.style.background = f.color;
      else { const t = pins.find((p) => p.id === f.id); if (t) { b.style.background = t.palette?.[0] || '#444'; const im = new Image(); im.alt = ''; im.src = srcOf(t); b.append(im); } }
      b.setAttribute('aria-label', i === ti ? 'Open this tile' : 'Go back to this tile');
      b.addEventListener('click', () => {
        const t = f.id && pins.find((p) => p.id === f.id);
        if (i === ti) { if (t) onOpen(t); return; }
        ti = i; trail = trail.slice(0, i + 1); restart(f);
      });
      return b;
    }));
    trailEl.querySelector('.is-on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }
  function restart(f) {
    cur = f; build(f);
    pool.forEach((x) => x.remove()); pool = new Map();
    cam.x = 0; cam.y = f?.id ? yAt(0, 0) + hOf(0, 0) / 2 : 0;
    render(true); drawTrail();
  }
  function regrow(el) {
    const f = { id: el._t.id };
    const ox = el._c * (CW + G) - cam.x; const oy = yAt(el._c, el._r) + hOf(el._c, el._r) / 2 - cam.y;
    pool.forEach((x) => { if (x !== el) x.classList.add('is-out'); });
    trail = trail.slice(0, ti + 1); trail.push(f); ti = trail.length - 1; drawTrail();
    setTimeout(() => {
      cur = f; build(f);
      pool.forEach((x) => x.remove()); pool = new Map();
      cam.x = -ox; cam.y = yAt(0, 0) + hOf(0, 0) / 2 - oy;
      render(true);
    }, 380);
  }

  // ---- gestures
  const ptrs = new Map();
  let moved = 0; let pinch = null; let last = null; let downEl = null; let downOpen = false;
  const local = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const hideHint = () => { hint.style.opacity = 0; };
  setTimeout(hideHint, 3500);
  function zoomTo(s, sx, sy) {
    hideHint();
    const W = root.clientWidth; const H = root.clientHeight;
    s = Math.max(0.4, Math.min(1.6, s));
    const wx = cam.x + (sx - W / 2) / cam.s; const wy = cam.y + (sy - H / 2) / cam.s;
    cam.s = s; cam.x = wx - (sx - W / 2) / s; cam.y = wy - (sy - H / 2) / s;
    render();
  }
  root.querySelector('[data-cv-in]').addEventListener('click', () => zoomTo(cam.s * 1.3, root.clientWidth / 2, root.clientHeight / 2));
  root.querySelector('[data-cv-out]').addEventListener('click', () => zoomTo(cam.s / 1.3, root.clientWidth / 2, root.clientHeight / 2));
  root.querySelector('[data-cv-back]').addEventListener('click', () => onBack());
  root.querySelector('[data-cv-close]').addEventListener('click', () => onBack());
  root.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.mz-bar,.mz-cv-dock')) return;
    root.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, local(e));
    vel = { x: 0, y: 0 };
    if (ptrs.size === 1) { moved = 0; last = { p: local(e), t: performance.now() }; downEl = e.target.closest('.mz-ct'); downOpen = !!e.target.closest('.mz-ct-open'); }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: cam.s }; downEl = null; }
  });
  root.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const p = local(e); const prev = ptrs.get(e.pointerId);
    ptrs.set(e.pointerId, p);
    if (ptrs.size === 2 && pinch) {
      const [a, b] = [...ptrs.values()];
      zoomTo(pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      return;
    }
    const dx = p[0] - prev[0]; const dy = p[1] - prev[1];
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 8) hideHint();
    cam.x -= dx / cam.s; cam.y -= dy / cam.s;
    const now = performance.now(); const dt = Math.max(1, now - last.t);
    vel = { x: -(p[0] - last.p[0]) / dt * 16 / cam.s, y: -(p[1] - last.p[1]) / dt * 16 / cam.s };
    last = { p, t: now };
    render();
  });
  const end = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size) return;
    if (moved < 8 && downEl) {
      hideHint();
      if (downOpen || (cur?.id && cur.id === downEl._t.id)) onOpen(downEl._t);
      else regrow(downEl);
    } else if (last && performance.now() - last.t < 80) glide();
    downEl = null;
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  function glide() {
    const step = () => {
      vel.x *= 0.95; vel.y *= 0.95; cam.x += vel.x; cam.y += vel.y; render();
      if (Math.hypot(vel.x, vel.y) > 0.2 && !ptrs.size && root.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  root.addEventListener('wheel', (e) => {
    e.preventDefault(); hideHint();
    const [x, y] = local(e);
    if (e.ctrlKey) zoomTo(cam.s * Math.exp(-e.deltaY / 200), x, y);
    else { cam.x += e.deltaX / cam.s; cam.y += e.deltaY / cam.s; render(); }
  }, { passive: false });
  root.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] }[e.key];
    if (k) { e.preventDefault(); cam.x += k[0] / cam.s; cam.y += k[1] / cam.s; render(); }
    if (e.key === '+' || e.key === '=') zoomTo(cam.s * 1.3, root.clientWidth / 2, root.clientHeight / 2);
    if (e.key === '-') zoomTo(cam.s / 1.3, root.clientWidth / 2, root.clientHeight / 2);
  });
  new ResizeObserver(() => render()).observe(root);

  // Started from: shown once the element is on the page.
  root.start = () => { if (N) restart(cur); };
  return root;
}
