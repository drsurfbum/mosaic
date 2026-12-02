import '../styles.css';
import { loadContent, feedPins, approvedBoards, approvedPins } from '../store.js';
import {
  esc, icon, appShell, masonry, bindOpeners, bindForms, bindSearch, bindPinDetails, setTitle, toast,
} from '../ui.js';
import { currentUser } from '../auth.js';
import { approvedSrc } from '../images.js';
import { loadBoards, myBoards as cachedBoards, boardCards, renameBoard, deleteBoard, addToBoard } from '../my-boards.js';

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

const savedPins = () => (currentUser()?.saved || []).map((id) => allFeed.find((p) => p.id === id)).filter(Boolean);
// The boards page: your boards in a row on top, all your saved tiles below.
const boardRow = savedView && user && !myBoardId;
const srcFor = (id) => approvedSrc(content, id, 1);
const boardRowHtml = () => boardCards(cachedBoards(), savedPins().length, savedPins().slice(0, 3).map((p) => p.id), srcFor);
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
  ${appShell(content, savedView || myBoardId ? 'boards' : 'home')}
  <main id="main" class="app-main feed-wrap" role="main">
    ${heading ? `<div class="feed-head">${heading}</div>` : ''}
    ${boardRow ? `<div id="mb-row">${boardRowHtml()}</div><div class="mb-pick" hidden role="status"></div><h2 class="mb-sub">All saved tiles</h2>${myBoards.length ? '<p class="mb-hint">Drag a tile onto a board to add it, or press “+ Board” on the tile.</p>' : ''}` : ''}
    ${cats.length > 2 ? `<div class="chips" role="tablist" aria-label="Filter by topic">${cats.map((c) => `<button class="chip ${c === cat ? 'is-active' : ''}" role="tab" aria-selected="${c === cat}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    <div class="masonry" id="feed" aria-label="Tiles"></div>
  </main>
`;

const searchInput = document.querySelector('.top-search input');
if (q && searchInput) searchInput.value = q;

const grid = masonry(document.getElementById('feed'), filtered(), {
  card: { boardAdd: boardRow && myBoards.length > 0 },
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

// ------------------------------------------------------------ saved tile -> board
// Drag a saved tile onto one of your boards (mouse), or press its "+ Board" button and then
// tap a board (phones, keyboards).
if (boardRow) {
  const row = document.getElementById('mb-row');
  const pick = document.querySelector('.mb-pick');
  let picking = null; // { id, title } while choosing a board for a tile

  const redraw = () => { row.innerHTML = boardRowHtml(); };
  document.addEventListener('mosaic:boards-changed', redraw);

  async function put(boardId, pinId) {
    const board = cachedBoards().find((b) => b.id === boardId);
    try {
      const r = await addToBoard(boardId, pinId);
      if (user) user.saved = r.saved;
      toast(r.already ? `That tile is already on ${r.board.title}.` : `Added to ${r.board.title}!`, { ms: 3000 });
    } catch (err) {
      toast(err.message || `Couldn’t add it to ${board?.title || 'that board'}.`);
    }
  }

  function stopPicking() {
    picking = null;
    pick.hidden = true;
    document.body.classList.remove('is-picking-board');
  }
  function startPicking(pinId) {
    const card = document.querySelector(`.pin[data-pin="${CSS.escape(pinId)}"]`);
    picking = { id: pinId, title: card?.dataset.pinTitle || 'this tile' };
    pick.innerHTML = `<span>Tap a board to add “${esc(picking.title)}”</span><button type="button" class="feed-chip" data-pick-cancel>Cancel</button>`;
    pick.hidden = false;
    document.body.classList.add('is-picking-board');
    row.scrollIntoView({ behavior: 'smooth', block: 'start' });
    row.querySelector('[data-mb-drop] a')?.focus({ preventScroll: true });
  }

  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-board-add]');
    if (add) { e.preventDefault(); startPicking(add.dataset.boardAdd); return; }
    if (e.target.closest('[data-pick-cancel]')) { stopPicking(); return; }
    if (!picking) return;
    const target = e.target.closest('[data-mb-drop]');
    if (target) {
      e.preventDefault();
      const id = picking.id;
      stopPicking();
      put(target.dataset.mbDrop, id);
    }
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picking) stopPicking(); });

  const TYPE = 'application/x-mosaic-tile';
  const dragging = (e) => [...(e.dataTransfer?.types || [])].includes(TYPE);
  const clearHover = () => row.querySelectorAll('.is-drop-hover').forEach((x) => x.classList.remove('is-drop-hover'));

  document.addEventListener('dragstart', (e) => {
    const card = e.target.closest?.('.pin[draggable="true"]');
    if (!card) return;
    e.dataTransfer.setData(TYPE, card.dataset.pin);
    e.dataTransfer.effectAllowed = 'copy';
    const img = card.querySelector('.pin-img');
    if (img) e.dataTransfer.setDragImage(img, img.width / 2, Math.min(img.height / 2, 80));
    stopPicking();
    document.body.classList.add('is-dragging-tile');
  });
  document.addEventListener('dragend', () => {
    document.body.classList.remove('is-dragging-tile');
    clearHover();
  });
  row.addEventListener('dragover', (e) => {
    const target = e.target.closest('[data-mb-drop]');
    if (!target || !dragging(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!target.classList.contains('is-drop-hover')) { clearHover(); target.classList.add('is-drop-hover'); }
  });
  row.addEventListener('dragleave', (e) => {
    const target = e.target.closest('[data-mb-drop]');
    if (target && !target.contains(e.relatedTarget)) target.classList.remove('is-drop-hover');
  });
  row.addEventListener('drop', (e) => {
    const target = e.target.closest('[data-mb-drop]');
    if (!target || !dragging(e)) return;
    e.preventDefault();
    clearHover();
    document.body.classList.remove('is-dragging-tile');
    put(target.dataset.mbDrop, e.dataTransfer.getData(TYPE));
  });
}

bindOpeners(content);
bindForms();
bindSearch(content);
bindPinDetails(content);
