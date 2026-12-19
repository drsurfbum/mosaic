// The one top bar every grown-up page shares (My family, Curator tools, Admin,
// Add a tile). Same three things in the same places on every page:
//   left  — Home: always goes back to the Mosaic tiles, never opens a new tab
//   middle — where you are (and that page's own status line)
//   right  — your circle: every place your login can go, plus Help, feedback, Log out
// Each place keeps its own context menu (tabs) under the bar.
import './modebar.css';
import { esc, mark } from './ui.js';

const ICON = {
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></g></svg>',
  family: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="7" r="3.2"/><circle cx="17" cy="9" r="2.4"/><path d="M2.5 20c0-3.3 2.5-6 5.5-6s5.5 2.7 5.5 6M15 14.5c3 0 6 2 6 5.5"/></g></svg>',
  curator: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14 7l3 3"/></g></svg>',
  admin: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></g></svg>',
  help: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.4-2.7 4.1"/><circle cx="12" cy="17.4" r=".5" fill="currentColor"/></g></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 5h16v11H9l-5 4z"/></svg>',
  key: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="14" r="4"/><path d="M11 11l9-9M16 6l3 3"/></g></svg>',
  room: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 8.5 12 3l9 5.5v9.5L12 22l-9-4z"/><path d="M3 8.5 12 14l9-5.5M12 14v8"/></g></svg>',
  swap: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/></g></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/></g></svg>',
};

// Every place, in the same order everywhere. Who can go where matches the server's roles.
const PLACES = [
  { key: 'home', label: 'Mosaic', sub: 'The tiles, like the kids see them', href: '/homefeed/', roles: ['kid', 'parent', 'curator', 'admin'] },
  // Kids open their room from the bottom bar; grown-ups get a look at it here.
  { key: 'room', label: 'My Room preview', sub: 'The 3D room kids see, with example boards', href: '/room/', roles: ['parent', 'curator', 'admin'] },
  { key: 'family', label: 'My family', sub: 'Kids’ accounts, time limits, PIN', href: '/family/', roles: ['parent', 'admin'] },
  { key: 'curator', label: 'Curator tools', sub: 'Bring pictures in, boards, picks', href: '/curator/', roles: ['curator', 'admin'] },
  { key: 'admin', label: 'Admin', sub: 'Review queue, families, settings', href: '/admin/', roles: ['admin'] },
];

// A curator who also looks after a kid (they accepted another parent's invite) gets
// My family too, on the same login.
export const canParent = (user) => !!user && (user.role === 'parent' || user.role === 'admin' || (user.role === 'curator' && !!user.alsoParent));

// user: { role, alsoParent } (a plain role string works too)
export function placesFor(user) {
  const u = typeof user === 'string' ? { role: user } : user;
  return PLACES.filter((p) => p.roles.includes(u?.role) || (p.key === 'family' && canParent(u)));
}
export const placeIcon = (key) => ICON[key] || '';

const HELP = { curator: '/curator/help/' };

/**
 * user: { name, role, alsoParent }
 * mode: 'home' | 'family' | 'curator' | 'admin' (which place this page belongs to)
 * title: what this page is called
 * status: optional id for a small status line under the title
 * right: optional extra html before your circle (e.g. the curator Help button)
 * extra: optional menu rows [{ act, label, icon }] that come after Help
 */
export function modeBar({ user, mode, title, status = '', statusText = '', right = '', extra = [] }) {
  return `
  <header class="mb" data-mb>
    <a class="mb-home" href="/homefeed/" aria-label="Home: back to the Mosaic tiles">${mark(22)}<span>Home</span></a>
    <div class="mb-mid">
      <b class="mb-title">${esc(title)}</b>
      ${status ? `<span class="mb-status" id="${esc(status)}" role="status" aria-live="polite">${esc(statusText)}</span>` : ''}
    </div>
    <div class="mb-r">
      ${right}
      ${switcher({ user, mode, extra })}
    </div>
  </header>`;
}

// Just your circle and its menu, for pages with their own top (the tile app's home).
export function switcher({ user, mode, extra = [] }) {
  const name = user?.name || 'You';
  const places = placesFor(user);
  const here = places.find((p) => p.key === mode);
  const help = HELP[mode] || '/guide/';
  const placeRow = (p) => p.key === mode
    ? `<span class="mb-mi is-here" aria-current="page"><i>${ICON[p.key]}</i><span><b>${esc(p.label)}</b><small>You’re here</small></span></span>`
    : `<a class="mb-mi" role="menuitem" href="${p.href}"><i>${ICON[p.key]}</i><span><b>${esc(p.label)}</b><small>${esc(p.sub)}</small></span></a>`;
  return `
  <div class="mb-me">
    <button class="mb-me-b" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Switch place or log out (${esc(name)})">
      <span class="mb-av" aria-hidden="true">${esc(name[0].toUpperCase())}</span><span class="mb-caret" aria-hidden="true">▾</span>
    </button>
    <div class="mb-menu" role="menu" hidden>
      <div class="mb-who"><b>${esc(name)}</b><small>${here ? `In ${esc(here.label)}` : ''}</small></div>
      ${places.length > 1 ? `<div class="mb-h">Go to</div>${places.map(placeRow).join('')}<hr>` : ''}
      <a class="mb-mi is-sm" role="menuitem" href="${help}"><i>${ICON.help}</i><span><b>Help</b></span></a>
      ${extra.map((x) => `<button class="mb-mi is-sm" role="menuitem" type="button" data-mb-act="${esc(x.act)}"><i>${ICON[x.icon] || ''}</i><span><b>${esc(x.label)}</b></span></button>`).join('')}
      <button class="mb-mi is-sm" role="menuitem" type="button" data-feedback><i>${ICON.chat}</i><span><b>Tell us what you think</b></span></button>
      <button class="mb-mi is-sm" role="menuitem" type="button" data-switch-account><i>${ICON.swap}</i><span><b>Switch account</b></span></button>
      <button class="mb-mi is-sm" role="menuitem" type="button" data-logout><i>${ICON.out}</i><span><b>Log out</b></span></button>
    </div>
  </div>`;
}

// One listener for every bar on the page, so re-rendering a page never stacks handlers.
let bound = false;
let onAction = null;
export function bindModeBar(onAct) {
  if (onAct) onAction = onAct;
  if (bound) return;
  bound = true;
  const closeAll = (except) => document.querySelectorAll('.mb-me').forEach((m) => {
    if (m === except) return;
    m.querySelector('.mb-menu').hidden = true;
    m.querySelector('.mb-me-b').setAttribute('aria-expanded', 'false');
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.mb-me-b');
    if (b) {
      const me = b.closest('.mb-me');
      const menu = me.querySelector('.mb-menu');
      closeAll(me);
      menu.hidden = !menu.hidden;
      b.setAttribute('aria-expanded', String(!menu.hidden));
      return;
    }
    const act = e.target.closest('[data-mb-act]');
    if (act) { closeAll(); onAction?.(act.dataset.mbAct); return; }
    if (e.target.closest('.mb-menu a, .mb-menu [data-feedback], .mb-menu [data-switch-account]') || !e.target.closest('.mb-me')) closeAll();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
}
