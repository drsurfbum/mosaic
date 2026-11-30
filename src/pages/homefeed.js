import '../styles.css';
import { loadContent, feedPins, approvedBoards, approvedPins } from '../store.js';
import {
  esc, icon, appShell, masonry, bindOpeners, bindForms, bindSearch, bindPinDetails, setTitle,
} from '../ui.js';
import { draftBanner } from './common.js';
import { currentUser } from '../auth.js';

const content = await loadContent();
const params = new URLSearchParams(location.search);
const q = (params.get('q') || '').trim();
const boardId = params.get('board');
const user = currentUser();
const savedView = params.has('saved');
let cat = params.get('category') || 'All';

const allFeed = feedPins(content);
const board = boardId ? approvedBoards(content).find((b) => b.id === boardId) : null;

function basePins() {
  let pins = allFeed;
  if (savedView) {
    const order = user?.saved || [];
    return order.map((id) => allFeed.find((p) => p.id === id)).filter(Boolean);
  }
  if (board?.pins) {
    // Boards made by curators list their own tiles.
    const shown = approvedPins(content);
    pins = board.pins.map((id) => shown.find((p) => p.id === id)).filter(Boolean);
  } else if (board) {
    const cover = new Set(board.cover || []);
    pins = [...pins.filter((p) => cover.has(p.id)), ...pins.filter((p) => !cover.has(p.id) && p.category === board.category)];
  }
  if (q) {
    const t = q.toLowerCase();
    pins = pins.filter((p) => `${p.title} ${p.category} ${p.description}`.toLowerCase().includes(t));
  }
  return pins;
}

const cats = ['All', ...new Set(basePins().map((p) => p.category))];
if (!cats.includes(cat)) cat = 'All';
const filtered = () => basePins().filter((p) => cat === 'All' || p.category === cat);

setTitle(content, board ? board.title : q ? `${q} ideas` : 'Home feed');

const heading = savedView
  ? `<h1>${user ? 'Your saved ideas' : 'Log in to see your saved ideas'}</h1>${user ? `<span class="feed-chip">${esc(user.email)}</span>` : '<button class="feed-chip" data-open="login">Log in</button>'}<a class="feed-chip" href="/homefeed/">Back to feed</a>`
  : board
  ? `<h1>${esc(board.title)}</h1><span class="feed-chip">${esc(board.pinCount)} Pins · ${esc(board.owner)} ${icon.verified}</span><a class="feed-chip" href="/homefeed/">${icon.close} Clear</a>`
  : q
    ? `<h1>Results for “${esc(q)}”</h1><a class="feed-chip" href="/homefeed/">${icon.close} Clear search</a>`
    : '';

document.getElementById('app').innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${draftBanner()}
  ${appShell(content, 'home')}
  <main id="main" class="app-main feed-wrap" role="main">
    ${heading ? `<div class="feed-head">${heading}</div>` : ''}
    ${cats.length > 2 ? `<div class="chips" role="tablist" aria-label="Filter by topic">${cats.map((c) => `<button class="chip ${c === cat ? 'is-active' : ''}" role="tab" aria-selected="${c === cat}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    <div class="masonry" id="feed" aria-label="Pins"></div>
  </main>
`;

const searchInput = document.querySelector('.top-search input');
if (q && searchInput) searchInput.value = q;

const grid = masonry(document.getElementById('feed'), filtered(), {
  onEmpty: () => `<div class="empty-note"><h2>Nothing here yet</h2><p>${savedView ? 'Press Save on any pin and it will appear here.' : q ?'No approved ideas match this search.' : 'The admin hasn’t added any ideas to the feed yet.'}</p></div>`,
});

document.querySelectorAll('.chip').forEach((b) =>
  b.addEventListener('click', () => {
    cat = b.dataset.cat;
    document.querySelectorAll('.chip').forEach((x) => {
      x.classList.toggle('is-active', x === b);
      x.setAttribute('aria-selected', String(x === b));
    });
    const url = new URL(location.href);
    if (cat === 'All') url.searchParams.delete('category'); else url.searchParams.set('category', cat);
    history.replaceState(null, '', url);
    grid.refresh(filtered());
  }),
);

bindOpeners(content);
bindForms();
bindSearch(content);
bindPinDetails(content);
