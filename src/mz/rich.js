// The parts of a tile page beyond one picture: a swipeable carousel (pictures and a
// video), how-to steps saved in Mosaic, and where the idea came from (plain text).
// Kids never leave Mosaic from here: there are no links out, and videos can't be
// downloaded, cast or popped out.
import { safeUrl } from '../ui.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const local = (u) => (/^\/uploads\/[a-f0-9]{32}\.[a-z0-9]{3,4}$/.test(u || '') ? u : '');

// A small badge for grid tiles: "▶", "▣ 4", "Steps".
export function tileBadge(p) {
  if (p.video) return h('span', 'mz-badge', '▶');
  if (p.pictures?.length) return h('span', 'mz-badge', `▣ ${p.pictures.length + 1}`);
  if (p.steps?.length) return h('span', 'mz-badge', 'Steps');
  return null;
}

function videoEl(src, poster, title) {
  const v = document.createElement('video');
  v.className = 'mz-video';
  v.src = src;
  if (poster) v.poster = poster;
  v.controls = true;
  v.playsInline = true;
  v.preload = 'metadata';
  v.disablePictureInPicture = true;
  v.disableRemotePlayback = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('controlslist', 'nodownload noremoteplayback noplaybackrate');
  v.setAttribute('aria-label', title);
  v.addEventListener('contextmenu', (e) => e.preventDefault());
  return v;
}

// The top of a tile page. One picture stays a plain picture; more become a carousel.
export function heroMedia(t, coverSrc) {
  const slides = [];
  if (local(t.video)) slides.push({ video: t.video });
  else slides.push({ image: coverSrc });
  for (const p of t.pictures || []) if (local(p)) slides.push({ image: p });

  if (slides.length === 1 && slides[0].image) {
    const big = new Image(); big.alt = t.title; big.src = coverSrc;
    return { el: big };
  }
  const wrap = h('div', 'mz-car');
  const track = h('div', 'mz-car-track');
  track.setAttribute('aria-roledescription', 'carousel');
  track.tabIndex = 0;
  const videos = [];
  slides.forEach((s, i) => {
    const slide = h('div', 'mz-car-slide');
    slide.setAttribute('aria-label', `${i + 1} of ${slides.length}`);
    if (s.video) { const v = videoEl(s.video, coverSrc, t.title); videos.push(v); slide.append(v); } else {
      const img = new Image(); img.alt = i ? `${t.title}, picture ${i + 1}` : t.title; img.src = safeUrl(s.image) || ''; img.loading = i > 1 ? 'lazy' : 'eager'; img.decoding = 'async';
      slide.append(img);
    }
    track.append(slide);
  });
  wrap.append(track);
  if (slides.length > 1) {
    const count = h('span', 'mz-car-count', `1 / ${slides.length}`);
    const dots = h('div', 'mz-car-dots');
    const dotEls = slides.map((_, i) => {
      const d = h('button', 'mz-car-dot');
      d.type = 'button';
      d.setAttribute('aria-label', `Show ${i + 1} of ${slides.length}`);
      d.addEventListener('click', () => go(i));
      dots.append(d);
      return d;
    });
    const prev = h('button', 'mz-car-arrow is-prev', '‹'); prev.type = 'button'; prev.setAttribute('aria-label', 'Previous');
    const next = h('button', 'mz-car-arrow is-next', '›'); next.type = 'button'; next.setAttribute('aria-label', 'Next');
    let at = 0;
    const go = (i) => track.scrollTo({ left: Math.max(0, Math.min(slides.length - 1, i)) * track.clientWidth, behavior: 'smooth' });
    prev.addEventListener('click', () => go(at - 1));
    next.addEventListener('click', () => go(at + 1));
    const paint = () => {
      const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      if (i !== at) videos.forEach((v) => v.pause());
      at = i;
      count.textContent = `${i + 1} / ${slides.length}`;
      dotEls.forEach((d, k) => d.classList.toggle('is-on', k === i));
      prev.disabled = i === 0;
      next.disabled = i === slides.length - 1;
    };
    track.addEventListener('scroll', paint, { passive: true });
    track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') go(at + 1); if (e.key === 'ArrowLeft') go(at - 1); });
    wrap.append(count, dots, prev, next);
    requestAnimationFrame(paint);
  }
  return { el: wrap, stop: () => videos.forEach((v) => v.pause()) };
}

// "How to make it": numbered steps, each with its picture, and a tick-off for each one.
export function stepsBlock(t) {
  if (!t.steps?.length) return null;
  const sec = h('section', 'mz-steps');
  sec.append(h('h2', 'mz-sub', 'How to make it'));
  const done = new Set();
  const list = h('ol', 'mz-step-list');
  t.steps.forEach((s, i) => {
    const li = h('li', 'mz-step');
    const n = h('button', 'mz-step-n', String(i + 1));
    n.type = 'button';
    n.setAttribute('aria-label', `Step ${i + 1}: tap when done`);
    n.addEventListener('click', () => {
      if (done.has(i)) done.delete(i); else done.add(i);
      li.classList.toggle('is-done', done.has(i));
      n.textContent = done.has(i) ? '✓' : String(i + 1);
      n.setAttribute('aria-pressed', String(done.has(i)));
    });
    li.append(n);
    const body = h('div', 'mz-step-b');
    if (s.text) body.append(h('p', null, s.text));
    if (local(s.image)) { const img = new Image(); img.src = s.image; img.alt = `Step ${i + 1}`; img.loading = 'lazy'; img.decoding = 'async'; body.append(img); }
    li.append(body);
    list.append(li);
  });
  sec.append(list);
  if (t.credit) sec.append(h('p', 'mz-credit', `Idea from ${t.credit}`));
  return sec;
}
