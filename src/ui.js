// Shared building blocks: icons, logo, header, cards, dialogs.
import { approvedSrc, approvedPin, pinSrc } from './images.js';
import { approvedPins } from './store.js';
import { currentUser, logIn, logOut, isSaved, toggleSave } from './auth.js';
import './feedback.js';
import { openPicker, dropTile, addToBoard } from './my-boards.js';

export { currentUser };

function userButtons() {
  const u = currentUser();
  if (!u) return `<a class="btn btn-red" href="/">Log in</a>`;
  const name = u.displayName || u.username || 'You';
  return `${u.role === 'parent' || u.role === 'admin' ? '<a class="btn btn-gray hide-xs" href="/family/">My family</a>' : ''}
    ${u.role === 'admin' ? '<a class="btn btn-gray hide-xs" href="/admin/">Admin</a>' : ''}
    <a class="avatar" href="/homefeed/?saved=1" title="Your boards (${esc(name)})" aria-label="Your boards">${esc(name[0].toUpperCase())}</a>
    <button class="btn btn-gray" data-logout>Log out</button>`;
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const safeUrl = (u) => {
  const s = String(u || '').trim();
  if (!s) return '';
  if (/^(https?:|data:image\/|\/)/i.test(s)) return s;
  return '';
};

export const icon = {
  search: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M10 16a6 6 0 1 1 .01-12.01A6 6 0 0 1 10 16m13.12 2.88-4.26-4.26A9.9 9.9 0 0 0 20 10a10 10 0 1 0-10 10c1.67 0 3.24-.41 4.62-1.14l4.26 4.26a3 3 0 0 0 4.24-4.24"/></svg>',
  compass: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24m0 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m4.6 5.4-6.1 2.6-2.6 6.1c-.2.5.3 1 .8.8l6.1-2.6 2.6-6.1c.2-.5-.3-1-.8-.8M12 13.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3"/></svg>',
  home: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M4.6 22.73A107 107 0 0 0 11 23h2.22c2.43-.04 4.6-.16 6.18-.27A3.9 3.9 0 0 0 23 18.8v-8.46a4 4 0 0 0-1.34-3L14.4.93a3.63 3.63 0 0 0-4.82 0L2.34 7.36A4 4 0 0 0 1 10.35v8.46a3.9 3.9 0 0 0 3.6 3.92M13.08 2.4l7.25 6.44a2 2 0 0 1 .67 1.5v8.46a1.9 1.9 0 0 1-1.74 1.92q-1.39.11-3.26.19V16a4 4 0 0 0-8 0v4.92q-1.87-.08-3.26-.19A1.9 1.9 0 0 1 3 18.81v-8.46a2 2 0 0 1 .67-1.5l7.25-6.44a1.63 1.63 0 0 1 2.16 0M13.12 21h-2.24a1 1 0 0 1-.88-1v-4a2 2 0 1 1 4 0v4a1 1 0 0 1-.88 1"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M11 11H6v2h5v5h2v-5h5v-2h-5V6h-2zM5 1h14a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4m0 2a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z"/></svg>',
  family: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M8 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8m0-2a2 2 0 1 0 0-4 2 2 0 0 0 0 4m9 3a3 3 0 1 1 0-6 3 3 0 0 1 0 6m0-2a1 1 0 1 0 0-2 1 1 0 0 0 0 2M1 20c0-3.9 3.1-7 7-7s7 3.1 7 7v1H1zm2.1-1h9.8a5 5 0 0 0-9.8 0M16 14.1c3.4-.5 7 1.7 7 5.9v1h-6v-2h3.9c-.4-2-2.3-3.2-4.6-3z"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8m0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4m10.4-3.7-1.9-.4a8.7 8.7 0 0 0-.8-1.9l1.1-1.6a1 1 0 0 0-.1-1.3l-1.8-1.8a1 1 0 0 0-1.3-.1l-1.6 1.1a8.7 8.7 0 0 0-1.9-.8l-.4-1.9a1 1 0 0 0-1-.8h-2.5a1 1 0 0 0-1 .8l-.4 1.9c-.7.2-1.3.5-1.9.8L5.3 3.2a1 1 0 0 0-1.3.1L2.2 5.1a1 1 0 0 0-.1 1.3L3.2 8c-.3.6-.6 1.2-.8 1.9l-1.9.4a1 1 0 0 0-.8 1v2.5c0 .5.3.9.8 1l1.9.4c.2.7.5 1.3.8 1.9l-1.1 1.6a1 1 0 0 0 .1 1.3l1.8 1.8c.3.3.9.4 1.3.1l1.6-1.1c.6.3 1.2.6 1.9.8l.4 1.9c.1.5.5.8 1 .8h2.5c.5 0 .9-.3 1-.8l.4-1.9c.7-.2 1.3-.5 1.9-.8l1.6 1.1c.4.3 1 .2 1.3-.1l1.8-1.8c.3-.3.4-.9.1-1.3L20.7 16c.3-.6.6-1.2.8-1.9l1.9-.4c.5-.1.8-.5.8-1v-2.5c0-.5-.3-.9-.8-1m-1.2 2.7-1.6.3a1 1 0 0 0-.8.7 7 7 0 0 1-1 2.4 1 1 0 0 0 0 1.1l.9 1.3-.6.6-1.3-.9a1 1 0 0 0-1.1 0 7 7 0 0 1-2.4 1 1 1 0 0 0-.7.8l-.3 1.6h-.9l-.3-1.6a1 1 0 0 0-.7-.8 7 7 0 0 1-2.4-1 1 1 0 0 0-1.1 0l-1.3.9-.6-.6.9-1.3a1 1 0 0 0 0-1.1 7 7 0 0 1-1-2.4 1 1 0 0 0-.8-.7L2.8 13v-.9l1.6-.3a1 1 0 0 0 .8-.7 7 7 0 0 1 1-2.4 1 1 0 0 0 0-1.1l-.9-1.3.6-.6 1.3.9a1 1 0 0 0 1.1 0 7 7 0 0 1 2.4-1 1 1 0 0 0 .7-.8l.3-1.6h.9l.3 1.6c.1.4.4.7.7.8a7 7 0 0 1 2.4 1 1 1 0 0 0 1.1 0l1.3-.9.6.6-.9 1.3a1 1 0 0 0 0 1.1 7 7 0 0 1 1 2.4c.1.4.4.7.8.7l1.6.3z"/></svg>',
  chevronLeft: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M15.78 24 18 21.85 8.37 12 18 2.15 15.78 0 4 12z"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M8.22 0 6 2.15 15.63 12 6 21.85 8.22 24 20 12z"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M20.16 6.65 12 14.71 3.84 6.65a2.27 2.27 0 0 0-3.18 0 2.2 2.2 0 0 0 0 3.15L12 21 23.34 9.8a2.2 2.2 0 0 0 0-3.15 2.27 2.27 0 0 0-3.18 0"/></svg>',
  eye: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 4.5C6.5 4.5 2 9 1 12c1 3 5.5 7.5 11 7.5S22 15 23 12c-1-3-5.5-7.5-11-7.5m0 12a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9m0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5"/></svg>',
  info: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24m0 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20m-1.25-11h2.5v7h-2.5zm1.25-5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="m15.18 12 7.16-7.16a2.25 2.25 0 1 0-3.18-3.18L12 8.82 4.84 1.66a2.25 2.25 0 1 0-3.18 3.18L8.82 12l-7.16 7.16a2.25 2.25 0 1 0 3.18 3.18L12 15.18l7.16 7.16a2.25 2.25 0 1 0 3.18-3.18z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 2C6.5 2 2 5.9 2 10.7c0 2.6 1.3 5 3.5 6.6L4.6 22l5-2.6c.8.2 1.6.2 2.4.2 5.5 0 10-3.9 10-8.8S17.5 2 12 2m0 15.6c-.8 0-1.6-.1-2.4-.3l-.4-.1-2.5 1.3.4-2.4-.5-.3C4.9 14.5 4 12.7 4 10.7 4 7 7.6 4 12 4s8 3 8 6.7-3.6 6.9-8 6.9M7 9h10v2H7zm0 3h7v2H7z"/></svg>',
  help: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24m0 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20m-1.3-6.5h2.4V18h-2.4zM12 5.5c-2.3 0-4 1.5-4.1 3.7h2.4c.1-.9.8-1.5 1.7-1.5 1 0 1.7.6 1.7 1.5 0 .7-.4 1.1-1.3 1.7-1.2.8-1.9 1.6-1.9 3.1v.4h2.4v-.3c0-.8.3-1.2 1.2-1.8 1.2-.8 2-1.7 2-3.2 0-2.2-1.8-3.6-4.1-3.6"/></svg>',
  arrowLeft: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M8.4 13.5H22v-3H8.4l5.6-5.6L11.9 2.8 2.7 12l9.2 9.2 2.1-2.1z"/></svg>',
  boards: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="8.5" height="11" rx="2.5"/><rect x="13.5" y="2" width="8.5" height="7" rx="2.5"/><rect x="2" y="16" width="8.5" height="6" rx="2.5"/><rect x="13.5" y="12" width="8.5" height="10" rx="2.5"/></g></svg>',
  arrowRight: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M15.6 10.5H2v3h13.6L10 19.1l2.1 2.1 9.2-9.2-9.2-9.2L10 4.9z"/></svg>',
};

// Mosaic mark: four rounded tiles.
export function mark(size = 24) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" class="mark"><rect x="1" y="1" width="10" height="10" rx="3" fill="#6246ea"/><rect x="13" y="1" width="10" height="10" rx="3" fill="#ff8e3c"/><rect x="1" y="13" width="10" height="10" rx="3" fill="#2cb67d"/><rect x="13" y="13" width="10" height="10" rx="3" fill="#f25f9c"/></svg>`;
}

export function logo(content, { color } = {}) {
  const name = esc(content.site?.name || 'Mosaic');
  return `<span class="logo" style="${color ? `color:${color}` : ''}">${mark(18)}<span class="logo-word">${name}</span></span>`;
}

// ------------------------------------------------------------------ header
export function searchBox(cls = '') {
  return `
  <div class="search ${cls}" role="search">
    <span class="search-icon">${icon.search}</span>
    <input class="search-input" id="search-input" name="q" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-autocomplete="list"
      placeholder="Search tiles" aria-label="Search tiles">
    <div class="search-pop" hidden></div>
  </div>`;
}

export function appShell(content, active) {
  const item = (href, key, ico, label) =>
    `<a class="side-item ${active === key ? 'is-active' : ''}" href="${href}" aria-label="${label}" title="${label}">${ico}</a>`;
  return `
  <nav class="side" aria-label="Site"><div class="side-in">
    <a class="side-item side-logo" href="/" aria-label="${esc(content.site?.name)} home" title="Home">${mark(24)}</a>
    ${item('/homefeed/', 'home', icon.home, 'Home feed')}
    ${item('/ideas', 'ideas', icon.compass, 'Explore')}
    ${currentUser() ? item('/homefeed/?saved=1', 'boards', icon.boards, 'My boards') : ''}
    ${item('/create/', 'create', icon.plus, 'Add a tile')}
    ${['parent', 'admin'].includes(currentUser()?.role) ? item('/family/', 'family', icon.family, 'My family') : ''}
    ${currentUser() ? item('/guide/', 'guide', icon.help, 'Help: how Mosaic works') : ''}
    ${currentUser() ? `<button type="button" class="side-item" data-feedback aria-label="Tell us what you think" title="Tell us what you think">${icon.chat}</button>` : ''}
    ${currentUser()?.role === 'admin' ? `<a class="side-item side-bottom" href="/admin/" aria-label="Admin" title="Admin">${icon.gear}</a>` : ''}
  </div></nav>
  <header class="topbar"><div class="topbar-in">
    ${searchBox('top-search')}
    <div class="topbar-right">
      ${userButtons()}
    </div>
  </div></header>`;
}

// ------------------------------------------------------------------ cards
export function boardCard(content, b, { tag = 'li' } = {}) {
  const [a, c, d] = b.cover || [];
  return `
  <${tag} class="board">
    <a class="board-link" href="/homefeed/?board=${encodeURIComponent(b.id)}">
      <div class="board-cover">
        <img class="bc-main" alt="" src="${approvedSrc(content, a, 1)}">
        <img class="bc-top" alt="" src="${approvedSrc(content, c, 1)}">
        <img class="bc-bot" alt="" src="${approvedSrc(content, d, 1)}">
      </div>
      <div class="board-meta">
        <h2 class="board-title">${esc(b.title)}</h2>
        ${b.owner ? `<div class="board-owner">${esc(b.owner)}</div>` : ''}
        <div class="board-count">${esc(b.pinCount)} ${Number(b.pinCount) === 1 ? 'tile' : 'tiles'}</div>
      </div>
    </a>
  </${tag}>`;
}

// boardAdd: the tile can be dragged onto one of your boards, or put on one with its
// "+ Board" button (for phones, where there is no dragging).
export function pinCard(pin, { boardAdd = false } = {}) {
  const src = safeUrl(pin.image) || pinSrc(pin);
  return `
  <div class="pin" data-pin="${esc(pin.id)}" role="listitem"${boardAdd ? ` draggable="true" data-pin-title="${esc(pin.title)}"` : ''}>
    <button class="pin-img-wrap" data-detail="${esc(pin.id)}" aria-label="${esc(pin.title)}">
      <img class="pin-img" alt="${esc(pin.title)}" src="${esc(src)}" loading="lazy" style="aspect-ratio:1/${pin.ratio || 1.4}"${boardAdd ? ' draggable="false"' : ''}>
      <span class="pin-overlay" aria-hidden="true"></span>
    </button>
    ${boardAdd ? `<button class="pin-board btn btn-gray" data-board-add="${esc(pin.id)}" aria-label="Put ${esc(pin.title)} on a board">+ Board</button>` : ''}
    <button class="pin-save btn ${isSaved(pin.id) ? 'is-saved' : 'btn-red'}" data-save="${esc(pin.id)}">${isSaved(pin.id) ? 'Saved' : 'Save'}</button>
    <div class="pin-foot"><span class="pin-title">${esc(pin.title)}</span></div>
  </div>`;
}

// ------------------------------------------------------------------ masonry
export function masonry(container, pins, { minCol = 236, gap = 16, onEmpty, card = {} } = {}) {
  let lastCols = 0;
  function layout(force) {
    const width = container.clientWidth;
    let cols = Math.max(2, Math.floor((width + gap) / (minCol + gap)));
    if (width < 2 * minCol + gap) cols = 2;
    if (!force && cols === lastCols) return;
    lastCols = cols;
    if (!pins.length) {
      container.innerHTML = onEmpty ? onEmpty() : '';
      return;
    }
    const colW = width < 2 * minCol + gap ? (width - gap) / 2 : minCol;
    const colsEls = Array.from({ length: cols }, () => ({ h: 0, html: [] }));
    for (const p of pins) {
      const target = colsEls.reduce((m, c) => (c.h < m.h ? c : m), colsEls[0]);
      target.html.push(pinCard(p, card));
      target.h += colW * (p.ratio || 1.4) + 40;
    }
    container.style.setProperty('--cols', cols);
    container.style.setProperty('--colw', `${colW}px`);
    container.innerHTML = colsEls.map((c) => `<div class="masonry-col" role="list">${c.html.join('')}</div>`).join('');
  }
  layout(true);
  let t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => layout(false), 80);
  });
  return { refresh: (next) => { pins = next; layout(true); } };
}

// ------------------------------------------------------------------ dialogs
// Log in with a username (kids) or an email (parents and the admin). There is no sign-up:
// parents get an invite from the site's admin, and parents make their kids' accounts.
export function loginForm(content, { title = `Welcome to ${content.site?.name || 'Mosaic'}` } = {}) {
  return `
  <div class="lg-card" role="document">
    <div class="lg-mark">${mark(36)}</div>
    <h1 class="lg-title">${esc(title)}</h1>
    <div class="lg-sub">Log in to see your tiles</div>
    <form class="lg-form" method="post" novalidate aria-label="Log in">
      <label class="sr" for="lg-login">Username or email</label>
      <input class="field field-lg" id="lg-login" type="text" placeholder="Username (or parent email)" autocomplete="username" autocapitalize="none" spellcheck="false">
      <div class="field-wrap"><input class="field field-lg" id="lg-pass" type="password" placeholder="Password" aria-label="Password" autocomplete="current-password">
        <span class="field-icons"><button type="button" class="fi fi-btn" data-toggle-pass="lg-pass" aria-label="Show password">${icon.eye}</button></span></div>
      <button class="btn btn-red btn-block" type="submit">Log in</button>
      <p class="lg-help">Forgot your password? Parents, <a href="/reset/">reset it here</a>. Kids, ask your parent.</p>
      <p class="lg-new">Got an invite code? <a href="/join/">Set up your family</a></p>
      <p class="su-msg" role="status" aria-live="polite"></p>
    </form>
  </div>`;
}

let modalEl = null;
export function openModal(html, { dismissible = true, cls = '' } = {}) {
  closeModal();
  modalEl = document.createElement('div');
  modalEl.className = `modal ${cls}`;
  modalEl.setAttribute('role', 'dialog');
  modalEl.setAttribute('aria-modal', 'true');
  modalEl.innerHTML = `<div class="modal-scrim"></div><div class="modal-body">${dismissible ? `<button class="modal-x" aria-label="Close">${icon.close}</button>` : ''}${html}</div>`;
  document.body.appendChild(modalEl);
  document.body.classList.add('has-modal');
  if (dismissible) {
    modalEl.querySelector('.modal-scrim').addEventListener('click', closeModal);
    modalEl.querySelector('.modal-x').addEventListener('click', closeModal);
  }
  bindForms(modalEl);
  return modalEl;
}

export function closeModal() {
  if (modalEl) modalEl.remove();
  modalEl = null;
  document.body.classList.remove('has-modal');
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

// A short note at the bottom of the screen, with an optional button (like Undo).
let toastEl = null;
let toastTimer = 0;
export function toast(text, { action, onAction, ms = 6000 } = {}) {
  toastEl?.remove();
  clearTimeout(toastTimer);
  toastEl = document.createElement('div');
  toastEl.className = 'toast';
  toastEl.setAttribute('role', 'status');
  toastEl.innerHTML = `<span>${esc(text)}</span>${action ? `<button type="button" class="toast-btn">${esc(action)}</button>` : ''}`;
  document.body.appendChild(toastEl);
  const el = toastEl;
  const close = () => { el.remove(); if (toastEl === el) toastEl = null; };
  el.querySelector('.toast-btn')?.addEventListener('click', () => { close(); onAction?.(); });
  toastTimer = setTimeout(close, ms);
}

export function bindForms(root = document, { after } = {}) {
  root.querySelectorAll('[data-toggle-pass]').forEach((b) =>
    b.addEventListener('click', () => {
      const input = document.getElementById(b.dataset.togglePass);
      if (input) input.type = input.type === 'password' ? 'text' : 'password';
    }),
  );
  root.querySelectorAll('form.lg-form').forEach((f) =>
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = f.querySelector('.su-msg');
      try {
        const user = await logIn(f.querySelector('#lg-login').value, f.querySelector('#lg-pass').value);
        if (after) after(user); else location.reload();
      } catch (err) {
        if (msg) { msg.textContent = err.message; msg.classList.add('is-error'); }
      }
    }),
  );
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-logout]')) {
    e.preventDefault();
    Promise.resolve(logOut()).finally(() => location.reload());
  }
});

export function bindOpeners(content) {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-open]');
    if (!t) return;
    e.preventDefault();
    if (t.dataset.open === 'login') openModal(loginForm(content), { cls: 'modal-login' });
  });
}

// Pin close-up dialog.
export function openPin(content, id) {
  const pin = approvedPin(content, id);
  if (!pin) return;
  const src = safeUrl(pin.image) || pinSrc(pin);
  const link = /^https?:\/\//i.test(pin.link || '') ? pin.link : '';
  const related = approvedPins(content).filter((p) => p.category === pin.category && p.id !== pin.id).slice(0, 6);
  openModal(`
    <article class="closeup">
      <div class="cu-img"><img alt="${esc(pin.title)}" src="${esc(src)}"></div>
      <div class="cu-side">
        <div class="cu-bar">${currentUser() ? `<button class="btn btn-gray" data-board-pick="${esc(pin.id)}">Save to a board</button>` : ''}<button class="btn cu-save ${isSaved(pin.id) ? 'is-saved' : 'btn-red'}" data-save="${esc(pin.id)}">${isSaved(pin.id) ? 'Saved' : 'Save'}</button></div>
        <div class="mb-picker" hidden></div>
        ${link ? `<a class="cu-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(link.replace(/^https?:\/\//, '').split('/')[0])}</a>` : ''}
        <h2 class="cu-title">${esc(pin.title)}</h2>
        <p class="cu-desc">${esc(pin.description || '')}</p>
        <p class="cu-cat">${esc(pin.category)}</p>
        ${related.length ? `<h3 class="cu-more">More like this</h3><div class="cu-related">${related.map((r) => `<button class="cu-rel" data-detail="${esc(r.id)}"><img alt="${esc(r.title)}" src="${esc(safeUrl(r.image) || pinSrc(r))}"></button>`).join('')}</div>` : ''}
      </div>
    </article>`, { cls: 'modal-closeup' });
}

export function bindPinDetails(content) {
  document.addEventListener('click', (e) => {
    const d = e.target.closest('[data-detail]');
    if (d) {
      e.preventDefault();
      openPin(content, d.dataset.detail);
      return;
    }
    const bp = e.target.closest('[data-board-pick]');
    if (bp) {
      e.preventDefault();
      const host = bp.closest('.cu-side').querySelector('.mb-picker');
      if (!host.hidden) { host.hidden = true; return; }
      showPicker(host, bp.dataset.boardPick);
      return;
    }
    const s = e.target.closest('[data-save]');
    if (s) {
      e.preventDefault();
      if (!currentUser()) {
        openModal(loginForm(content, { title: 'Log in to save tiles' }), { cls: 'modal-login' });
        return;
      }
      const pinId = s.dataset.save;
      const paint = (saved) => paintSave(pinId, saved);
      const nowSaved = toggleSave(pinId, paint, (r) => {
        if (r.saved) return;
        // Unsaving is real: the tile left your saved tiles and every board it was on.
        const from = r.removedFrom || [];
        if (from.length) dropTile(pinId);
        refreshOpenPicker(pinId);
        const where = from.length === 1 ? ` and from ${from[0].title}` : from.length > 1 ? ` and from ${from.length} boards` : '';
        toast(`Removed from your saved tiles${where}.`, {
          action: 'Undo',
          onAction: async () => {
            try {
              if (from.length) {
                let saved = null;
                for (const b of from) saved = (await addToBoard(b.id, pinId)).saved;
                const me = currentUser();
                if (me && saved) me.saved = saved;
                paintSave(pinId, true);
              } else {
                paint(toggleSave(pinId, paint));
              }
              refreshOpenPicker(pinId);
              toast('Put back!', { ms: 2500 });
            } catch (err) { toast(err.message); }
          },
        });
      });
      paint(nowSaved);
    }
  });

  function paintSave(pinId, saved) {
    document.querySelectorAll(`[data-save="${CSS.escape(pinId)}"]`).forEach((b) => {
      b.textContent = saved ? 'Saved' : 'Save';
      b.classList.toggle('is-saved', saved);
      b.classList.toggle('btn-red', !saved);
      b.title = saved ? 'Press to unsave (takes it off your boards too)' : '';
    });
  }
  function showPicker(host, pinId) {
    openPicker(host, pinId, (saved) => {
      const me = currentUser();
      if (me) me.saved = saved;
      paintSave(pinId, saved.includes(pinId));
    }, (id) => approvedSrc(content, id, 1));
  }
  function refreshOpenPicker(pinId) {
    const host = document.querySelector('.modal-closeup .mb-picker');
    if (host && !host.hidden) showPicker(host, pinId);
  }
}

// Search suggestions drawn only from the admin-approved categories and pins.
export function bindSearch(content) {
  document.querySelectorAll('.search').forEach((form) => {
    const input = form.querySelector('input');
    const pop = form.querySelector('.search-pop');
    const pins = approvedPins(content);
    const cats = [...new Set(pins.map((p) => p.category))];
    const render = () => {
      const q = input.value.trim().toLowerCase();
      const hits = q ? pins.filter((p) => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)).slice(0, 6) : [];
      const ideas = q ? [] : cats.slice(0, 8);
      pop.innerHTML = q
        ? (hits.length
            ? `<ul>${hits.map((p) => `<li><a href="/homefeed/?q=${encodeURIComponent(p.title)}">${icon.search}<span>${esc(p.title)}</span></a></li>`).join('')}</ul>`
            : `<p class="sp-empty">No tiles match “${esc(input.value)}”.</p>`)
        : `<h4>Topics</h4><div class="sp-chips">${ideas.map((c) => `<a class="sp-chip" href="/homefeed/?q=${encodeURIComponent(c)}">${esc(c)}</a>`).join('')}</div>`;
    };
    const open = () => { render(); pop.hidden = false; input.setAttribute('aria-expanded', 'true'); };
    input.addEventListener('focus', open);
    input.addEventListener('click', open);
    input.addEventListener('input', render);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const v = input.value.trim();
        location.href = v ? `/homefeed/?q=${encodeURIComponent(v)}` : '/homefeed/';
      }
      if (e.key === 'Escape') { pop.hidden = true; input.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('click', (e) => {
      if (!form.contains(e.target)) { pop.hidden = true; input.setAttribute('aria-expanded', 'false'); }
    });
  });
}

export function setTitle(content, title) {
  document.title = title ? `${title} | ${content.site?.name}` : content.site?.name;
}
