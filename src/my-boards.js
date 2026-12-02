// Your own boards ("My slime ideas"): pick a board when saving a tile, and list your boards
// on the saved-tiles page. Boards are private: only you, your parent and the admin see them.
import { api } from './api.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let boards = null;

export async function loadBoards(force = false) {
  if (boards && !force) return boards;
  try { boards = (await api('/api/my/boards')).boards; } catch { boards = []; }
  return boards;
}
export const myBoards = () => boards || [];

// Pages that show board cards listen for this and redraw them.
const changed = () => document.dispatchEvent(new CustomEvent('mosaic:boards-changed'));

// After an unsave: the server took the tile off these boards, so do the same here.
export function dropTile(pinId) {
  if (!boards) return;
  boards = boards.map((b) => {
    if (!b.pins.includes(pinId)) return b;
    const pins = b.pins.filter((x) => x !== pinId);
    return { ...b, pins, count: pins.length };
  });
  changed();
}

// Puts a tile on a board (never takes it off). Returns { board, saved, already }.
export async function addToBoard(boardId, pinId) {
  const before = myBoards().find((b) => b.id === boardId);
  const already = !!before?.pins.includes(pinId);
  const r = await api(`/api/my/boards/${boardId}/tiles`, { method: 'POST', body: { pinId, add: true } });
  boards = myBoards().map((x) => (x.id === r.board.id ? r.board : x));
  changed();
  return { ...r, already };
}

function pickerHtml(pinId, msg = '', srcFor = () => '') {
  const list = myBoards();
  return `
    <p class="mb-head">Save to a board</p>
    ${list.length ? `<ul class="mb-list">${list.map((b) => {
      const on = b.pins.includes(pinId);
      return `<li><button type="button" class="mb-item ${on ? 'is-on' : ''}" data-mb-toggle="${esc(b.id)}" aria-pressed="${on}"><span class="mb-thumb">${b.pins[0] ? `<img alt="" src="${esc(srcFor(b.pins[0]))}">` : ''}</span><span class="mb-name">${esc(b.title)}</span><span class="mb-state">${on ? 'Saved ✓' : 'Save'}</span></button></li>`;
    }).join('')}</ul>` : '<p class="mb-empty">You don’t have any boards yet. Make your first one!</p>'}
    <form class="mb-new" data-mb-new>
      <input class="field" name="title" maxlength="60" placeholder="New board name, like “Slime ideas”" aria-label="New board name" required>
      <button class="btn btn-red" type="submit">Make board</button>
    </form>
    <p class="mb-msg" role="status">${esc(msg)}</p>
    <p class="mb-note">Only you and your grown-up can see your boards.</p>`;
}

// Opens the board picker inside a tile's close-up. onSaved(saved[]) keeps Save buttons in step.
export async function openPicker(host, pinId, onSaved, srcFor) {
  host.hidden = false;
  host.innerHTML = '<p class="mb-head">Loading your boards…</p>';
  await loadBoards();
  const paint = (msg) => { host.innerHTML = pickerHtml(pinId, msg, srcFor); bind(); };
  function bind() {
    host.querySelectorAll('[data-mb-toggle]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const r = await api(`/api/my/boards/${b.dataset.mbToggle}/tiles`, { method: 'POST', body: { pinId } });
        boards = boards.map((x) => (x.id === r.board.id ? r.board : x));
        changed();
        onSaved?.(r.saved);
        paint(r.board.pins.includes(pinId) ? `Saved to ${r.board.title}!` : `Taken off ${r.board.title}.`);
      } catch (err) { paint(err.message); }
    }));
    host.querySelector('[data-mb-new]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = e.target.title.value;
      try {
        const r = await api('/api/my/boards', { method: 'POST', body: { title, pinId } });
        boards = r.boards;
        changed();
        onSaved?.(r.saved);
        paint(`Made ${r.board.title} and saved this tile to it!`);
      } catch (err) { paint(err.message); }
    });
  }
  paint('');
}

// Board cards for the saved-tiles page.
// cover lists are tile ids; srcFor turns an id into its picture address.
// Your own boards carry data-mb-drop so a saved tile can be dropped (or tapped) onto them.
export function boardCards(list, savedCount, savedCover, srcFor) {
  const card = (href, title, count, cover, id) => `
    <li class="board"${id ? ` data-mb-drop="${esc(id)}" data-mb-title="${esc(title)}"` : ''}><a class="board-link" href="${href}">
      <div class="board-cover mb-cover">${[0, 1, 2].map((i) => (cover[i] ? `<img class="${['bc-main', 'bc-top', 'bc-bot'][i]}" alt="" src="${esc(srcFor(cover[i]))}">` : `<span class="${['bc-main', 'bc-top', 'bc-bot'][i]} mb-blank"></span>`)).join('')}</div>
      <div class="board-meta"><h2 class="board-title">${esc(title)}</h2><div class="board-count">${count} ${count === 1 ? 'tile' : 'tiles'}</div></div>
    </a></li>`;
  return `<ul class="mb-boards">${card('/homefeed/?saved=1&all=1', 'All saved tiles', savedCount, savedCover)}${list.map((b) => card(`/homefeed/?myboard=${encodeURIComponent(b.id)}`, b.title, b.count, b.pins.slice(0, 3), b.id)).join('')}</ul>`;
}

export async function renameBoard(id, title) {
  const r = await api(`/api/my/boards/${id}`, { method: 'PATCH', body: { title } });
  boards = myBoards().map((x) => (x.id === id ? r.board : x));
  return r.board;
}
export async function deleteBoard(id) {
  boards = (await api(`/api/my/boards/${id}`, { method: 'DELETE' })).boards;
}
