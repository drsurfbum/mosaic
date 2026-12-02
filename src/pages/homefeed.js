import '../styles.css';
import { loadContent, feedPins, approvedBoards, approvedPins } from '../store.js';
import {
  esc, icon, appShell, masonry, bindOpeners, bindForms, bindSearch, bindPinDetails, setTitle,
} from '../ui.js';
import { currentUser } from '../auth.js';
import { approvedSrc } from '../images.js';
import { loadBoards, boardCards, renameBoard, deleteBoard } from '../my-boards.js';

const content = await loadContent();
const params = new URLSearchParams(location.search);
const q = (params.get('q') || '').trim();
const boardId = params.get('board');
const user = currentUser();
const savedView = params.has('saved');
const myBoardId = params.get('myboard');
const myBoards = user && (savedView || myBoardId) ? await loadBoards() : [];
const myBoard = myBoardId ? myBoards.find((b) => b.id === myBoardId) : null;
let cat = params.get('category') || 'All';

const allFeed = feedPins(content);
const board = boardId ? approvedBoards(content).find((b) => b.id === boardId) : null;

function basePins() {
  let pins = allFeed;
  if (myBoard) return myBoard.pins.map((id) => allFeed.find((p) => p.id === id)).filter(Boolean);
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

setTitle(content, myBoard ? myBoard.title : savedView ? 'Your boards' : board ? board.title : q ? `${q} tiles` : 'Home feed');

const savedPins = () => (user?.saved || []).map((id) => allFeed.find((p) => p.id === id)).filter(Boolean);
const heading = myBoard
  ? `<h1>${esc(myBoard.title)}</h1><span class="feed-chip">${myBoard.count} ${myBoard.count === 1 ? 'tile' : 'tiles'} · only you and your grown-up can see it</span><a class="feed-chip" href="/homefeed/?saved=1">All your boards</a><button class="feed-chip" data-mb-rename>Rename</button><button class="feed-chip" data-mb-delete>Delete board</button>`
  : myBoardId
  ? `<h1>That board is gone</h1><a class="feed-chip" href="/homefeed/?saved=1">All your boards</a>`
  : savedView
  ? `<h1>Your boards</h1><a class="feed-chip" href="/homefeed/">Back to feed</a><button class="feed-chip show-xs" data-feedback>Tell us</button><button class="feed-chip show-xs" data-logout>Log out</button>`
  : board
  ? `<h1>${esc(board.title)}</h1><span class="feed-chip">${esc(board.pinCount)} tiles${board.owner ? ` · ${esc(board.owner)}` : ''}</span><a class="feed-chip" href="/homefeed/">${icon.close} Clear</a>`
  : q
    ? `<h1>Results for “${esc(q)}”</h1><a class="feed-chip" href="/homefeed/">${icon.close} Clear search</a>`
    : '';

document.getElementById('app').innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${appShell(content, 'home')}
  <main id="main" class="app-main feed-wrap" role="main">
    ${heading ? `<div class="feed-head">${heading}</div>` : ''}
    ${savedView && user ? `${boardCards(myBoards, savedPins().length, savedPins().slice(0, 3).map((p) => p.id), (id) => approvedSrc(content, id, 1))}<h2 class="mb-sub">All saved tiles</h2>` : ''}
    ${cats.length > 2 ? `<div class="chips" role="tablist" aria-label="Filter by topic">${cats.map((c) => `<button class="chip ${c === cat ? 'is-active' : ''}" role="tab" aria-selected="${c === cat}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    <div class="masonry" id="feed" aria-label="Tiles"></div>
  </main>
`;

const searchInput = document.querySelector('.top-search input');
if (q && searchInput) searchInput.value = q;

const grid = masonry(document.getElementById('feed'), filtered(), {
  onEmpty: () => `<div class="empty-note"><h2>Nothing here yet</h2><p>${myBoard ? 'Open any tile and press “Save to a board” to add it here.' : savedView ? 'Press Save on any tile and it will appear here.' : q ? 'No tiles match this search.' : 'No tiles here yet. Check back soon!'}</p></div>`,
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

document.querySelector('[data-mb-rename]')?.addEventListener('click', async () => {
  const title = (prompt('New name for this board', myBoard.title) || '').trim();
  if (!title) return;
  try { await renameBoard(myBoard.id, title); location.reload(); } catch (err) { alert(err.message); }
});
document.querySelector('[data-mb-delete]')?.addEventListener('click', async () => {
  if (!confirm(`Delete “${myBoard.title}”? The tiles stay in your saved tiles.`)) return;
  try { await deleteBoard(myBoard.id); location.href = '/homefeed/?saved=1'; } catch (err) { alert(err.message); }
});

bindOpeners(content);
bindForms();
bindSearch(content);
bindPinDetails(content);
