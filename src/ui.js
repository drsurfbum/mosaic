// Shared building blocks: icons, logo, headers, footers, cards, dialogs.
import { approvedSrc, approvedPin, pinSrc } from './images.js';
import { approvedPins } from './store.js';
import { currentUser, signUp, logIn, logOut, isSaved, toggleSave, accountsAreLive } from './auth.js';

export { currentUser };

function userButtons(cls = '') {
  const u = currentUser();
  if (!u) return null;
  const initial = esc(u.email[0].toUpperCase());
  return `<a class="avatar ${cls}" href="/homefeed/?saved=1" title="Your saved ideas (${esc(u.email)})" aria-label="Your saved ideas">${initial}</a>
    <button class="btn btn-gray ${cls === 'lh-btn' ? 'lh-btn' : ''}" data-logout>Log out</button>`;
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
  bag: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M7 6V5a5 5 0 0 1 10 0v1h3.5c.8 0 1.5.7 1.5 1.5v13a3.5 3.5 0 0 1-3.5 3.5h-13A3.5 3.5 0 0 1 2 20.5v-13C2 6.7 2.7 6 3.5 6zm2 0h6V5a3 3 0 0 0-6 0zm-2 3v1a1 1 0 0 0 2 0V9zm8 0v1a1 1 0 0 0 2 0V9z"/></svg>',
  home: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M4.6 22.73A107 107 0 0 0 11 23h2.22c2.43-.04 4.6-.16 6.18-.27A3.9 3.9 0 0 0 23 18.8v-8.46a4 4 0 0 0-1.34-3L14.4.93a3.63 3.63 0 0 0-4.82 0L2.34 7.36A4 4 0 0 0 1 10.35v8.46a3.9 3.9 0 0 0 3.6 3.92M13.08 2.4l7.25 6.44a2 2 0 0 1 .67 1.5v8.46a1.9 1.9 0 0 1-1.74 1.92q-1.39.11-3.26.19V16a4 4 0 0 0-8 0v4.92q-1.87-.08-3.26-.19A1.9 1.9 0 0 1 3 18.81v-8.46a2 2 0 0 1 .67-1.5l7.25-6.44a1.63 1.63 0 0 1 2.16 0M13.12 21h-2.24a1 1 0 0 1-.88-1v-4a2 2 0 1 1 4 0v4a1 1 0 0 1-.88 1"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M11 11H6v2h5v5h2v-5h5v-2h-5V6h-2zM5 1h14a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4m0 2a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8m0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4m10.4-3.7-1.9-.4a8.7 8.7 0 0 0-.8-1.9l1.1-1.6a1 1 0 0 0-.1-1.3l-1.8-1.8a1 1 0 0 0-1.3-.1l-1.6 1.1a8.7 8.7 0 0 0-1.9-.8l-.4-1.9a1 1 0 0 0-1-.8h-2.5a1 1 0 0 0-1 .8l-.4 1.9c-.7.2-1.3.5-1.9.8L5.3 3.2a1 1 0 0 0-1.3.1L2.2 5.1a1 1 0 0 0-.1 1.3L3.2 8c-.3.6-.6 1.2-.8 1.9l-1.9.4a1 1 0 0 0-.8 1v2.5c0 .5.3.9.8 1l1.9.4c.2.7.5 1.3.8 1.9l-1.1 1.6a1 1 0 0 0 .1 1.3l1.8 1.8c.3.3.9.4 1.3.1l1.6-1.1c.6.3 1.2.6 1.9.8l.4 1.9c.1.5.5.8 1 .8h2.5c.5 0 .9-.3 1-.8l.4-1.9c.7-.2 1.3-.5 1.9-.8l1.6 1.1c.4.3 1 .2 1.3-.1l1.8-1.8c.3-.3.4-.9.1-1.3L20.7 16c.3-.6.6-1.2.8-1.9l1.9-.4c.5-.1.8-.5.8-1v-2.5c0-.5-.3-.9-.8-1m-1.2 2.7-1.6.3a1 1 0 0 0-.8.7 7 7 0 0 1-1 2.4 1 1 0 0 0 0 1.1l.9 1.3-.6.6-1.3-.9a1 1 0 0 0-1.1 0 7 7 0 0 1-2.4 1 1 1 0 0 0-.7.8l-.3 1.6h-.9l-.3-1.6a1 1 0 0 0-.7-.8 7 7 0 0 1-2.4-1 1 1 0 0 0-1.1 0l-1.3.9-.6-.6.9-1.3a1 1 0 0 0 0-1.1 7 7 0 0 1-1-2.4 1 1 0 0 0-.8-.7L2.8 13v-.9l1.6-.3a1 1 0 0 0 .8-.7 7 7 0 0 1 1-2.4 1 1 0 0 0 0-1.1l-.9-1.3.6-.6 1.3.9a1 1 0 0 0 1.1 0 7 7 0 0 1 2.4-1 1 1 0 0 0 .7-.8l.3-1.6h.9l.3 1.6c.1.4.4.7.7.8a7 7 0 0 1 2.4 1 1 1 0 0 0 1.1 0l1.3-.9.6.6-.9 1.3a1 1 0 0 0 0 1.1 7 7 0 0 1 1 2.4c.1.4.4.7.8.7l1.6.3z"/></svg>',
  chevronLeft: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M15.78 24 18 21.85 8.37 12 18 2.15 15.78 0 4 12z"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M8.22 0 6 2.15 15.63 12 6 21.85 8.22 24 20 12z"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M20.16 6.65 12 14.71 3.84 6.65a2.27 2.27 0 0 0-3.18 0 2.2 2.2 0 0 0 0 3.15L12 21 23.34 9.8a2.2 2.2 0 0 0 0-3.15 2.27 2.27 0 0 0-3.18 0"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M7 3h3v18H7zm7 0h3v18h-3z"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M6 3.5v17a1 1 0 0 0 1.5.86l14-8.5a1 1 0 0 0 0-1.72l-14-8.5A1 1 0 0 0 6 3.5"/></svg>',
  verified: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="#dd0e0e" d="M12 0 15 2.6l4-.4.8 3.9 3.4 2-1.6 3.7 1.6 3.7-3.4 2-.8 3.9-4-.4L12 24l-3-2.6-4 .4-.8-3.9-3.4-2L2.4 12 .8 8.1l3.4-2L5 2.2l4 .4z"/><path fill="#fff" d="m10.5 16.5-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 4.5C6.5 4.5 2 9 1 12c1 3 5.5 7.5 11 7.5S22 15 23 12c-1-3-5.5-7.5-11-7.5m0 12a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9m0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5"/></svg>',
  info: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24m0 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20m-1.25-11h2.5v7h-2.5zm1.25-5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M7 0v2H4a3 3 0 0 0-3 3v16a3 3 0 0 0 3 3h16a3 3 0 0 0 3-3V5a3 3 0 0 0-3-3h-3V0h-2v2H9V0zM3 9h18v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="m15.18 12 7.16-7.16a2.25 2.25 0 1 0-3.18-3.18L12 8.82 4.84 1.66a2.25 2.25 0 1 0-3.18 3.18L8.82 12l-7.16 7.16a2.25 2.25 0 1 0 3.18 3.18L12 15.18l7.16 7.16a2.25 2.25 0 1 0 3.18-3.18z"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M7.44 5.44a1.5 1.5 0 1 0 2.12 2.12l.94-.94v6.88a1.5 1.5 0 0 0 3 0V6.62l.94.94a1.5 1.5 0 0 0 2.12-2.12l-4.5-4.5a1.5 1.5 0 0 0-2.12 0zM3 14.5a1.5 1.5 0 0 1 3 0V19h12v-4.5a1.5 1.5 0 0 1 3 0V20a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  dots: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6M3 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6m18 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6"/></svg>',
  google: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.2 3.5-8.8"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.1-4 1.1-3.1 0-5.7-2.1-6.7-4.9h-4v3.1A12 12 0 0 0 12 24"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8"/></svg>',
  qr: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M2 2h8v8H2zm2 2v4h4V4zm10-2h8v8h-8zm2 2v4h4V4zM2 14h8v8H2zm2 2v4h4v-4zm10-2h3v3h-3zm5 0h3v3h-3zm-5 5h3v3h-3zm5 0h3v3h-3zm-2.5-2.5h2v2h-2z"/></svg>',
  globe: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24m7.9 7h-3.3a17 17 0 0 0-1.4-4.4A10 10 0 0 1 19.9 7M12 2c.9 1.2 1.7 3 2.1 5H9.9c.4-2 1.2-3.8 2.1-5M2.3 14a10 10 0 0 1 0-4h3.6a20 20 0 0 0 0 4zm1.8 3h3.3c.3 1.6.8 3.1 1.4 4.4A10 10 0 0 1 4.1 17M7.4 7H4.1a10 10 0 0 1 4.7-4.4C8.2 3.9 7.7 5.4 7.4 7M12 22c-.9-1.2-1.7-3-2.1-5h4.2c-.4 2-1.2 3.8-2.1 5m2.5-7h-5a18 18 0 0 1 0-4h5a18 18 0 0 1 0 4m.7 6.4c.6-1.3 1.1-2.8 1.4-4.4h3.3a10 10 0 0 1-4.7 4.4m3-6.4a20 20 0 0 0 0-4h3.6a10 10 0 0 1 0 4z"/></svg>',
  arrowLeft: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M8.4 13.5H22v-3H8.4l5.6-5.6L11.9 2.8 2.7 12l9.2 9.2 2.1-2.1z"/></svg>',
  arrowRight: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M15.6 10.5H2v3h13.6L10 19.1l2.1 2.1 9.2-9.2-9.2-9.2L10 4.9z"/></svg>',
  plusSmall: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M13.5 10.5V2h-3v8.5H2v3h8.5V22h3v-8.5H22v-3z"/></svg>',
  tag: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M2 2h9l11 11-9 9L2 11zm5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4"/></svg>',
};

// Neutral brand mark: red rounded badge with a white dot-and-stem "pin" shape.
export function mark(size = 24) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" class="mark"><circle cx="12" cy="12" r="12" fill="#e60023"/><circle cx="12" cy="9.5" r="4.6" fill="#fff"/><circle cx="12" cy="9.5" r="1.9" fill="#e60023"/><path d="M11 13h2l-.6 6.5h-.8z" fill="#fff"/></svg>`;
}

export function logo(content, { color } = {}) {
  const name = esc(content.site?.name || 'Mosaic');
  return `<span class="logo" style="${color ? `color:${color}` : ''}">${mark(18)}<span class="logo-word">${name}</span></span>`;
}

// ------------------------------------------------------------------ headers
export function landingHeader(content) {
  return `
  <header class="lh" role="banner">
    <nav class="lh-nav" aria-label="Main">
      <a class="lh-logo" href="/" aria-label="${esc(content.site?.name)} home">${logo(content)}</a>
      <a class="lh-link" href="/ideas">Explore</a>
      <a class="lh-link" href="/homefeed/">Home</a>
      ${searchBox('lh-search')}
      <div class="lh-right">
        <a class="lh-link" href="/_/_/about/">About</a>
        <a class="lh-link hide-sm" href="/create/">Create</a>
        <a class="lh-link hide-sm" href="/homefeed/">News</a>
        ${userButtons('lh-btn') || `<button class="btn btn-red lh-btn hide-xs" data-open="login">Log in</button>
        <button class="btn btn-gray lh-btn hide-md" data-open="signup">Sign up</button>`}
      </div>
    </nav>
  </header>`;
}

export function searchBox(cls = '') {
  return `
  <div class="search ${cls}" role="search">
    <span class="search-icon">${icon.search}</span>
    <input class="search-input" id="search-input" name="q" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-autocomplete="list"
      placeholder="Search for easy dinners, fashion, etc." aria-label="Search">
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
    ${item('/create/', 'create', icon.plus, 'Share an idea')}
    <a class="side-item side-bottom" href="/admin/" aria-label="Admin settings" title="Admin">${icon.gear}</a>
  </div></nav>
  <header class="topbar"><div class="topbar-in">
    ${searchBox('top-search')}
    <div class="topbar-right">
      ${userButtons() || `<button class="btn btn-gray" data-open="login">Log in</button>
      <button class="btn btn-red" data-open="signup">Sign up</button>`}
    </div>
  </div></header>`;
}

// Floating pill navigation used on the About page.
export function pillNav(content) {
  const name = esc(content.site?.name);
  return `
  <header class="pill-wrap"><nav class="pill-nav" aria-label="About">
    <button class="pill-brand pill-menu" aria-expanded="false" aria-controls="pill-drop">${mark(16)}<span>About</span><span class="burger" aria-hidden="true"><i></i><i></i><i></i></span></button>
    <div class="pill-right">
      <a class="pill-plain" href="#" data-open="login">Log in</a>
      <a class="pill-cta" href="#" data-open="signup">Sign up</a>
    </div>
    <div class="pill-drop" id="pill-drop" hidden>
      <div class="pill-col pill-col-main"><a href="/homefeed/">Home feed</a><a href="/ideas">Explore</a><a href="/create/">Share an idea</a></div>
      <div class="pill-col"><h4>More</h4><a href="/">Start page</a><a href="/homefeed/?saved=1">Your saved ideas</a><a href="/admin/">Admin</a></div>
    </div>
  </nav></header>`;
}

export function bindPillMenu() {
  const btn = document.querySelector('.pill-menu');
  const drop = document.getElementById('pill-drop');
  if (!btn || !drop) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = drop.hidden;
    drop.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (!drop.hidden && !drop.contains(e.target)) {
      drop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  });
}

// ------------------------------------------------------------------ footers
export function darkFooter(content) {
  return `
  <footer class="dark-footer"><div class="df-pad"><div class="df-col-wrap">
    <div class="df-inner">
      <a class="df-logo" href="/" aria-label="${esc(content.site?.name)} home"><span class="df-word">${esc(content.site?.name)}</span></a>
      <div class="df-cols">
        <div class="df-col"><h3>Get the app</h3><a href="#">iOS</a><a href="#">Android</a></div>
        <div class="df-col"><h3>Quick links</h3><a href="/ideas">Explore</a><a href="/create/">Share an idea</a><a href="/_/_/about/">About</a></div>
        <div class="df-col"><h3>Policies</h3><a href="#">Terms of service</a><a href="#">Privacy policy</a><a href="#">Non-user notice</a></div>
      </div>
    </div>
    <div class="df-copy">© 2026 ${esc(content.site?.name)}</div></div>
  </div></footer>`;
}

export function lightFooter(content) {
  const name = esc(content.site?.name);
  const cols = `<div class="lf-col"><h4>Quick links</h4><a href="/homefeed/">Visit ${name}</a><a href="/ideas">Explore</a><a href="/create/">Share an idea</a></div>
       <div class="lf-col"><h4>Your account</h4><a href="/homefeed/?saved=1">Saved ideas</a><a href="#" data-open="login">Log in</a><a href="#" data-open="signup">Sign up</a></div>
       <div class="lf-col"><h4>More</h4><a href="/_/_/about/">About</a><a href="/admin/">Admin</a></div>`;
  return `
  <footer class="light-footer">
    <div class="lf-top">
      <div class="lf-brand"><span class="lf-word">${name}</span><button class="lf-lang">${icon.globe} English (US)</button></div>
      <div class="lf-cols">${cols}</div>
    </div>
    <div class="lf-bottom">
      <span>© 2026 ${name}</span>
      <nav class="lf-legal"><a href="#">Terms of service</a><a href="#">Privacy</a><a href="#">Cookies</a></nav>
      <span class="lf-follow">Follow ${name}</span>
    </div>
  </footer>`;
}

export function bindFootnotes() {
  document.querySelectorAll('.fn-toggle').forEach((b) =>
    b.addEventListener('click', () => {
      const body = b.nextElementSibling;
      body.hidden = !body.hidden;
      b.setAttribute('aria-expanded', String(!body.hidden));
    }),
  );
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
        <div class="board-owner">${esc(b.owner)} ${icon.verified}</div>
        <div class="board-count">${esc(b.pinCount)} Pins · ${esc(b.age)}</div>
      </div>
    </a>
  </${tag}>`;
}

export function pinCard(pin) {
  const src = safeUrl(pin.image) || pinSrc(pin);
  return `
  <div class="pin" data-pin="${esc(pin.id)}" role="listitem">
    <button class="pin-img-wrap" data-detail="${esc(pin.id)}" aria-label="${esc(pin.title)}">
      <img class="pin-img" alt="${esc(pin.title)}" src="${esc(src)}" loading="lazy" style="aspect-ratio:1/${pin.ratio || 1.4}">
      <span class="pin-overlay" aria-hidden="true"></span>
    </button>
    <button class="pin-save btn ${isSaved(pin.id) ? 'is-saved' : 'btn-red'}" data-save="${esc(pin.id)}">${isSaved(pin.id) ? 'Saved' : 'Save'}</button>
    <div class="pin-actions" aria-hidden="true"><span class="pin-round">${icon.share}</span><span class="pin-round">${icon.dots}</span></div>
    <div class="pin-foot"><span class="pin-title">${esc(pin.title)}</span></div>
  </div>`;
}

// ------------------------------------------------------------------ masonry
export function masonry(container, pins, { minCol = 236, gap = 16, onEmpty } = {}) {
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
      target.html.push(pinCard(p));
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
export function signupForm(content, { title = `Welcome to ${content.site?.name}` } = {}) {
  const name = esc(content.site?.name);
  return `
  <div class="su-card">
    <div class="su-mark">${mark(36)}</div>
    <h1 class="su-title">${esc(title)}</h1>
    <div class="su-sub">Join ${name} for free to discover more ideas</div>
    <form class="su-form" method="post" novalidate aria-label="Sign up">
      <label class="sr" for="su-email">Email</label>
      <input class="field" id="su-email" type="email" placeholder="Enter your email" autocomplete="email">
      <label class="sr" for="su-pass">Password</label>
      <div class="field-wrap"><input class="field" id="su-pass" type="password" placeholder="Create a password" autocomplete="new-password">
        <span class="field-icons"><span class="fi">${icon.info}</span><button type="button" class="fi fi-btn" data-toggle-pass="su-pass" aria-label="Show password">${icon.eye}</button></span></div>
      <div class="su-hint">Use 8 or more letters, numbers and symbols</div>
      <label class="sr" for="su-bday">Birthday</label>
      <div class="field-wrap"><input class="field" id="su-bday" type="text" inputmode="numeric" placeholder="Enter your birthday (mm/dd/yyyy)">
        <span class="field-icons"><span class="fi">${icon.info}</span><span class="fi">${icon.calendar}</span></span></div>
      <button class="btn btn-red btn-block" type="submit">Continue</button>
      <p class="su-or">OR</p>
      <button class="btn-social" type="button"><span class="soc-ico">${icon.google}</span>Continue with Google</button>
      <div class="su-alt">Already have an account? <a href="#" data-open="login">Log in</a></div>
      <div class="su-fine">You must be at least 13 years old to use ${name}. By continuing, you agree to ${name}'s <a href="#">Terms of Service</a> and acknowledge you've read our <a href="#">Privacy Policy</a>. <a href="#">Notice at collection</a>.</div>
      <p class="su-msg" role="status" aria-live="polite"></p>
    </form>
  </div>`;
}

export function loginForm(content) {
  const name = esc(content.site?.name);
  return `
  <div class="lg-card" role="document">
    <div class="lg-mark">${mark(36)}</div>
    <h1 class="lg-title">Welcome to ${name}</h1>
    <div class="lg-sub">Log in to discover more ideas just for you</div>
    <form class="lg-form" method="post" novalidate aria-label="Log in">
      <input class="field field-lg" type="email" placeholder="Email" aria-label="Email" autocomplete="email">
      <div class="field-wrap"><input class="field field-lg" id="lg-pass" type="password" placeholder="Password" aria-label="Password" autocomplete="current-password">
        <span class="field-icons"><button type="button" class="fi fi-btn" data-toggle-pass="lg-pass" aria-label="Show password">${icon.eye}</button></span></div>
      <a class="lg-forgot" href="#">Forgot password?</a>
      <button class="btn btn-red btn-block" type="submit">Log in</button>
      <p class="su-or">OR</p>
      <button class="btn-social" type="button"><span class="soc-ico">${icon.google}</span>Continue with Google</button>
      <button class="btn-social" type="button"><span class="soc-ico">${icon.qr}</span>Continue with QR code</button>
      <div class="lg-new">New to ${name}? <a href="#" data-open="signup">Join for free</a></div>
      <div class="lg-legal"><a href="#">Terms of Service</a> · <a href="#">Privacy Policy</a> · <a href="#">Notice at Collection</a></div>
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

export function bindForms(root = document) {
  root.querySelectorAll('[data-toggle-pass]').forEach((b) =>
    b.addEventListener('click', () => {
      const input = document.getElementById(b.dataset.togglePass);
      if (input) input.type = input.type === 'password' ? 'text' : 'password';
    }),
  );
  root.querySelectorAll('form.su-form, form.lg-form').forEach((f) =>
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = f.querySelector('.su-msg');
      const email = f.querySelector('input[type="email"]').value;
      const pass = f.querySelector('input[type="password"], input[autocomplete$="password"]').value;
      try {
        if (f.classList.contains('su-form')) await signUp(email, pass, f.querySelector('#su-bday')?.value);
        else await logIn(email, pass);
        location.reload();
      } catch (err) {
        if (msg) { msg.textContent = err.message; msg.classList.add('is-error'); }
      }
    }),
  );
  root.querySelectorAll('.lg-forgot').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const msg = a.closest('form')?.querySelector('.su-msg');
      if (msg) {
        msg.textContent = accountsAreLive()
          ? 'Password reset by email isn’t set up yet. Please contact the site’s admin for help.'
          : 'Password reset isn’t available yet: accounts are kept only in this browser. Sign up again with a new password if you need to.';
        msg.classList.remove('is-error');
      }
    }),
  );
  root.querySelectorAll('.btn-social').forEach((b) =>
    b.addEventListener('click', () => {
      const msg = b.closest('form')?.querySelector('.su-msg');
      if (msg) { msg.textContent = 'Use your email and a password for now. Other sign-in options aren’t set up on this site.'; msg.classList.remove('is-error'); }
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
    const which = t.dataset.open;
    if (which === 'login') openModal(loginForm(content), { cls: 'modal-login' });
    if (which === 'signup') openModal(signupForm(content), { cls: 'modal-signup' });
  });
}

// Pin close-up dialog.
export function openPin(content, id) {
  const pin = approvedPin(content, id);
  if (!pin) return;
  const src = safeUrl(pin.image) || pinSrc(pin);
  const link = safeUrl(pin.link);
  const related = approvedPins(content).filter((p) => p.category === pin.category && p.id !== pin.id).slice(0, 6);
  openModal(`
    <article class="closeup">
      <div class="cu-img"><img alt="${esc(pin.title)}" src="${esc(src)}"></div>
      <div class="cu-side">
        <div class="cu-bar"><span class="pin-round">${icon.share}</span><span class="pin-round">${icon.dots}</span><button class="btn cu-save ${isSaved(pin.id) ? 'is-saved' : 'btn-red'}" data-save="${esc(pin.id)}">${isSaved(pin.id) ? 'Saved' : 'Save'}</button></div>
        ${link ? `<a class="cu-link" href="${esc(link)}" target="_blank" rel="noopener">${esc(link.replace(/^https?:\/\//, '').split('/')[0])}</a>` : ''}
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
    const s = e.target.closest('[data-save]');
    if (s) {
      e.preventDefault();
      if (!currentUser()) {
        openModal(signupForm(content, { title: 'Sign up to save ideas' }), { cls: 'modal-signup' });
        return;
      }
      const paint = (saved) => document.querySelectorAll(`[data-save="${CSS.escape(s.dataset.save)}"]`).forEach((b) => {
        b.textContent = saved ? 'Saved' : 'Save';
        b.classList.toggle('is-saved', saved);
        b.classList.toggle('btn-red', !saved);
      });
      paint(toggleSave(s.dataset.save, paint));
    }
  });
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
            : `<p class="sp-empty">No ideas match “${esc(input.value)}”.</p>`)
        : `<h4>Ideas for you</h4><div class="sp-chips">${ideas.map((c) => `<a class="sp-chip" href="/homefeed/?q=${encodeURIComponent(c)}">${esc(c)}</a>`).join('')}</div>`;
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
