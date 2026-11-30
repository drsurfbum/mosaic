import '../styles.css';
import { loadContent, approvedBoards, approvedPins, section } from '../store.js';
import { approvedSrc, approvedPin } from '../images.js';
import {
  esc, icon, landingHeader, darkFooter, boardCard, signupForm, bindOpeners, bindForms, bindSearch, setTitle,
} from '../ui.js';
import { draftBanner, bindCarousels } from './common.js';

const content = await loadContent();
const page = content.pages?.home || {};
setTitle(content, '');

function hero() {
  const ids = page.heroPins || [];
  const imgs = ids.slice(0, 6).map((id, i) => `<img class="ha${i + 1}" alt="" src="${approvedSrc(content, id, 1.2)}">`).join('');
  return `
  <section class="hero" aria-label="Welcome">
    <div class="hero-inner">
      <div class="hero-text">
        <div class="hero-title" role="heading" aria-level="2">${esc(page.heroTitle)}</div>
        <div class="hero-actions">
          <button class="btn btn-red" data-open="signup">${esc(page.heroPrimary)}</button>
          <button class="btn btn-gray" data-open="login">${esc(page.heroSecondary)}</button>
        </div>
      </div>
      <div class="hero-art" aria-hidden="true">${imgs}</div>
    </div>
  </section>`;
}

function spotlight() {
  const slides = (page.spotlightSlides || []).filter((s) => approvedPin(content, s.pin));
  const boards = approvedBoards(content, 'home');
  const showSpot = slides.length > 0;
  const showBoards = section(content, 'home', 'boards') && boards.length > 0;
  if (!showSpot && !showBoards) return '';
  return `
  <div class="spot">
    <div class="wrap">
      <div class="spot-head">
        <div class="h-display" role="heading" aria-level="2">${esc(page.spotlightTitle)}</div>
        <div class="spot-sub">${esc(page.spotlightText)}</div>
      </div>
      ${showSpot ? `
      <div class="spot-card" aria-roledescription="carousel">
        ${slides.map((s, i) => `
          <a class="spot-slide ${i === 0 ? 'is-on' : ''}" href="/homefeed/?q=${encodeURIComponent(s.title)}" aria-hidden="${i !== 0}">
            <img alt="" src="${approvedSrc(content, s.pin, 0.55)}">
            <span class="float-card"><img alt="" src="${approvedSrc(content, s.pin, 1)}">
              <span><span class="float-title" style="display:block">${esc(s.title)}</span><span class="float-sub" style="display:block">${esc(s.pins)} Pins</span></span></span>
          </a>`).join('')}
        ${slides.length > 1 ? `<button class="spot-pause" aria-label="Pause">${icon.pause}</button>` : ''}
      </div>` : ''}
      ${showBoards ? `
      <div class="row-head"><div class="h-section" role="heading" aria-level="2">${esc(page.boardsTitle)}</div><a class="btn btn-gray" href="/ideas">See more</a></div>
      <section class="carousel" aria-label="${esc(page.boardsTitle)}">
        <button class="car-btn car-prev" aria-label="Previous">${icon.chevronLeft}</button>
        <ul class="boards">${boards.slice(0, 8).map((b) => boardCard(content, b)).join('')}</ul>
        <button class="car-btn car-next" aria-label="Next">${icon.chevronRight}</button>
      </section>` : ''}
    </div>
  </div>`;
}

function featureArt(f, i) {
  const p = f.pins || [];
  if (i === 0) {
    return `<div class="mock-phone"><div class="mock-bar">${icon.chevronLeft}</div>
      <div class="mock-swatches"><i style="background:#f3d4c4"></i><i style="background:#d9a088"></i><i style="background:#a4664a"></i><i style="background:#5c3324"></i></div>
      <div class="mock-grid">${p.slice(0, 4).map((id) => `<img alt="" src="${approvedSrc(content, id, 1.2)}">`).join('')}</div></div>`;
  }
  if (i === 1) {
    return `<div class="mock-board"><div class="mb-grid">${[p[0], p[1], p[2]].map((id) => `<img alt="" src="${approvedSrc(content, id, 1)}">`).join('')}</div>
      <p class="mb-title">Holiday wishlist</p><p class="mb-sub">80 Pins</p>
      <div class="mb-faces"><i style="background:#3b5a7a"></i><i style="background:#c0392b"></i></div></div>`;
  }
  return `<img class="mock-photo" alt="" src="${approvedSrc(content, p[0], 1.5)}">
    <span class="mock-tag" style="left:330px;top:120px"><i></i>Cherry red</span>
    <span class="mock-tag" style="left:40px;top:250px">${icon.tag}Pleated knit</span>
    <span class="mock-tag" style="left:280px;top:390px">${icon.plusSmall}Holiday look</span>`;
}

function features() {
  const feats = page.features || [];
  return `
  <div class="feat">
    <div class="feat-head">
      <div class="h-50" role="heading" aria-level="2">${esc(page.featuresTitle)}</div>
      <div class="feat-sub">${esc(page.featuresText)}</div>
    </div>
    <div class="feat-rows">
      ${feats.map((f, i) => {
        const b = i % 2 === 1;
        const art = `<div class="frow-art" aria-hidden="true"><div class="art-stage">${featureArt(f, i)}</div></div>`;
        const text = `<div class="frow-text"><div class="h-38" role="heading" aria-level="3">${esc(f.title)}</div><div class="frow-p">${esc(f.text)}</div><button class="btn btn-red" data-open="signup">${esc(f.button)}</button></div>`;
        return `<div class="frow ${b ? 'frow-b' : 'frow-a'}">${b ? text + art : art + text}</div>`;
      }).join('')}
    </div>
  </div>`;
}

function band() {
  const pins = approvedPins(content);
  const cols = Array.from({ length: 8 }, (_, c) =>
    `<div class="bcol">${[0, 1, 2, 3].map((r) => {
      const p = pins.length ? pins[(c * 4 + r) % pins.length] : null;
      return `<img alt="" src="${p ? approvedSrc(content, p.id, r % 2 ? 1.25 : 1.5) : approvedSrc(content, '', 1.4)}" style="aspect-ratio:1/${r % 2 ? 1.25 : 1.5}">`;
    }).join('')}</div>`).join('');
  return `
  <div class="band" role="region" aria-label="Sign up">
    <div class="band-bg" aria-hidden="true">${cols}</div>
    <div class="band-shade"></div>
    <div class="band-inner">
      <h2 class="band-title">${esc(page.signupTitle)}</h2>
      <div class="band-card">${signupForm(content)}</div>
    </div>
  </div>`;
}

document.getElementById('app').innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${draftBanner()}
  ${landingHeader(content)}
  <main id="main" role="main">
    ${section(content, 'home', 'hero') ? hero() : ''}
    ${section(content, 'home', 'spotlight') ? spotlight() : ''}
    ${section(content, 'home', 'features') ? features() : ''}
    ${section(content, 'home', 'signup') ? band() : ''}
  </main>
  ${darkFooter(content)}
`;

bindOpeners(content);
bindForms();
bindSearch(content);
bindCarousels();

// keep each feature illustration's proportions at any width
const ro = new ResizeObserver((entries) => {
  for (const e of entries) {
    const stage = e.target.querySelector('.art-stage');
    if (stage) stage.style.transform = `scale(${e.contentRect.width / 550})`;
  }
});
document.querySelectorAll('.frow-art').forEach((el) => ro.observe(el));

// spotlight carousel: cross-fade every 5s with a pause control
const slides = [...document.querySelectorAll('.spot-slide')];
const pauseBtn = document.querySelector('.spot-pause');
let idx = 0;
let timer = null;
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function go(n) {
  slides[idx]?.classList.remove('is-on');
  slides[idx]?.setAttribute('aria-hidden', 'true');
  idx = (n + slides.length) % slides.length;
  slides[idx].classList.add('is-on');
  slides[idx].setAttribute('aria-hidden', 'false');
}
function play() { timer = setInterval(() => go(idx + 1), 5000); }
if (slides.length > 1 && !reduce) play();
pauseBtn?.addEventListener('click', () => {
  if (timer) { clearInterval(timer); timer = null; pauseBtn.innerHTML = icon.play; pauseBtn.setAttribute('aria-label', 'Play'); }
  else { play(); pauseBtn.innerHTML = icon.pause; pauseBtn.setAttribute('aria-label', 'Pause'); }
});
