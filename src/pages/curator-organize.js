// Organizing on the curator page, the same way kids move around Mosaic:
//   - "Goes with": hand-pick up to 12 tiles that show first under a tile (marked Picked).
//     Suggestions come from the same matching the kids' app uses.
//   - Board pages: a board's tiles as a grid, with Similar tiles to add in one tap and a
//     search to find any other tile.
import { api } from '../api.js';
import { esc, safeUrl } from '../ui.js';
import { pinSrc } from '../images.js';
import { relatedTiles, similarToSet, searchTiles } from '../related.js';

const MAX_PICKS = 12;
let catalog = null;
let content = null;

export async function loadCatalog(force = false) {
  if (!catalog || force) {
    catalog = await api('/api/curator/catalog');
    content = { pins: catalog.pins, boards: catalog.boards };
  }
  return catalog;
}
const byId = (id) => catalog?.pins.find((p) => p.id === id);
const srcOf = (p) => safeUrl(p.image) || pinSrc(p);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const live = () => catalog.pins.filter((p) => p.visible);

function thumb(p, { mark = '', act = '', label = '', on = false } = {}) {
  return `<button type="button" class="cu-th${on ? ' is-on' : ''}" data-${act}="${esc(p.id)}" title="${esc(p.title)}" aria-label="${esc(label || p.title)}">
    <img alt="" loading="lazy" src="${esc(srcOf(p))}" style="background:${esc(p.palette?.[0] || '#eee')}">
    ${mark ? `<span class="cu-th-m">${mark}</span>` : ''}
    <span class="cu-th-t">${esc(p.title)}</span>
  </button>`;
}

// ------------------------------------------------------------ "goes with" picks
export async function picksDialog(dialog, id, { status, onDone } = {}) {
  let host = dialog('<p class="ad-empty">Loading tiles…</p>');
  try { await loadCatalog(true); } catch (err) { host.innerHTML = `<p class="ad-err">${esc(err.message)}</p>`; return; }
  const t = byId(id);
  if (!t) return;
  let picks = [...t.goesWith].filter(byId);
  let q = '';
  const draw = () => {
    const pickedTiles = picks.map(byId).filter(Boolean);
    const pool = live().filter((p) => p.id !== t.id && !picks.includes(p.id));
    const suggested = relatedTiles(content, pool.concat([t]), { ...t, goesWith: [] }, { max: 18, min: 12 }).filter((p) => p.id !== t.id);
    const found = q ? searchTiles(content, pool, q).slice(0, 18) : [];
    const full = picks.length >= MAX_PICKS;
    const y = host.querySelector('.modal')?.scrollTop || 0;
    host = dialog(`
      <div class="cu-pk-head">
        <img alt="" src="${esc(srcOf(t))}">
        <div><h2>Goes with “${esc(t.title)}”</h2>
        <p class="ad-small">Kids see these first under this tile, marked “Picked”, before the automatic matches. Picks work both ways.</p></div>
      </div>
      <h3 class="cu-pk-h">Picked <span>${picks.length} of ${MAX_PICKS}</span></h3>
      <div class="cu-thumbs">${pickedTiles.map((p) => thumb(p, { act: 'unpick', mark: '✕', label: `Take ${p.title} off the picks`, on: true })).join('') || '<p class="ad-empty cu-span">Nothing picked yet. Tap a suggestion below.</p>'}</div>
      <h3 class="cu-pk-h">Suggested <span>closest matches first</span></h3>
      <div class="cu-thumbs ${full ? 'is-full' : ''}">${suggested.map((p) => thumb(p, { act: 'pick', mark: '+', label: `Pick ${p.title}` })).join('') || '<p class="ad-empty cu-span">No suggestions yet.</p>'}</div>
      <h3 class="cu-pk-h">Find another tile</h3>
      <input class="field" id="pk-q" placeholder="Search by title, topic or board" value="${esc(q)}" aria-label="Find a tile to pick">
      <div class="cu-thumbs ${full ? 'is-full' : ''}" id="pk-found">${found.map((p) => thumb(p, { act: 'pick', mark: '+', label: `Pick ${p.title}` })).join('') || (q ? '<p class="ad-empty cu-span">No tiles match.</p>' : '')}</div>
      ${full ? '<p class="ad-small">That’s 12. Take one off to pick another.</p>' : ''}
      <p class="ad-err" id="pk-err" role="alert"></p>
      <div class="ad-dlg-actions"><span style="flex:1"></span><button class="btn btn-gray" data-close>Cancel</button><button class="btn btn-red" id="pk-save">Save picks</button></div>`);
    const m = host.querySelector('.modal'); if (m) m.scrollTop = y;
    host.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { if (picks.length < MAX_PICKS) { picks.push(b.dataset.pick); draw(); } }));
    host.querySelectorAll('[data-unpick]').forEach((b) => b.addEventListener('click', () => { picks = picks.filter((x) => x !== b.dataset.unpick); draw(); }));
    const input = host.querySelector('#pk-q');
    let timer = 0;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { q = input.value.trim(); draw(); const i = host.querySelector('#pk-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250);
    });
    host.querySelector('#pk-save').addEventListener('click', async () => {
      try {
        const r = await api(`/api/curator/tiles/${t.id}/goes-with`, { method: 'PUT', body: { ids: picks } });
        t.goesWith = r.goesWith;
        host.innerHTML = '';
        status?.(r.goesWith.length ? `Saved ${plural(r.goesWith.length, 'pick')}` : 'Picks cleared');
        onDone?.();
      } catch (err) { host.querySelector('#pk-err').textContent = err.message; }
    });
  };
  draw();
}

// ------------------------------------------------------------ boards as pages
export function boardCards(boards) {
  return `<div class="cu-bcards">${boards.map((b) => {
    const covers = (b.pins || []).map(byId).filter((p) => p && p.visible).slice(0, 3);
    return `<button type="button" class="cu-bcard${b.visible ? '' : ' is-off'}" data-open-board="${esc(b.id)}">
      <span class="cu-bcover">${[0, 1, 2].map((i) => (covers[i] ? `<img alt="" loading="lazy" src="${esc(srcOf(covers[i]))}">` : '<i></i>')).join('')}</span>
      <b>${esc(b.title)}</b>
      <span>${esc(b.category || 'No topic')} · ${plural((b.pins || []).length, 'tile')}${b.visible ? '' : ' · hidden by admin'}</span>
    </button>`;
  }).join('')}</div>`;
}

export function boardPage(board, { q = '' } = {}) {
  const tiles = (board.pins || []).map(byId).filter(Boolean);
  const pool = live().filter((p) => !board.pins.includes(p.id));
  const similar = tiles.length ? similarToSet(content, pool.concat(tiles), board.pins, { max: 18 }) : pool.slice(0, 18);
  const found = q ? searchTiles(content, pool, q).slice(0, 18) : [];
  return `
    <button type="button" class="ad-link cu-back" data-boards-back>‹ All boards</button>
    <div class="ad-head"><div><h2>${esc(board.title)}</h2>
      <p>${esc(board.category || 'No topic')} · ${plural(tiles.length, 'tile')}${board.owner ? ` · made by ${esc(board.owner)}` : ''}${board.visible ? '' : ' · hidden by the admin'}. Newest first.</p></div></div>
    <section class="ad-card">
      <h3>On this board</h3>
      <div class="cu-thumbs">${tiles.map((p) => thumb(p, { act: 'board-off', mark: '✕', label: `Take ${p.title} off this board`, on: true })).join('') || '<p class="ad-empty cu-span">No tiles yet. Add some from Similar below.</p>'}</div>
    </section>
    <section class="ad-card">
      <h3>${tiles.length ? 'Similar tiles to add' : 'Tiles to add'}</h3>
      <p class="ad-small" style="margin:-6px 0 12px">Matched on topic, colour, title words and the boards they’re already on. Tap to add.</p>
      <div class="cu-thumbs">${similar.map((p) => thumb(p, { act: 'board-on', mark: '+', label: `Add ${p.title}` })).join('') || '<p class="ad-empty cu-span">Nothing similar yet.</p>'}</div>
    </section>
    <section class="ad-card">
      <h3>Find any tile</h3>
      <input class="field" id="bp-q" placeholder="Search by title, topic or board" value="${esc(q)}" aria-label="Find a tile to add">
      <div class="cu-thumbs" style="margin-top:12px">${found.map((p) => thumb(p, { act: 'board-on', mark: '+', label: `Add ${p.title}` })).join('') || (q ? '<p class="ad-empty cu-span">No tiles match.</p>' : '')}</div>
    </section>`;
}

// Wires a board page drawn into `main`. `redraw(q)` draws it again after a change.
export function bindBoardPage(main, board, { redraw, back, status }) {
  main.querySelector('[data-boards-back]').addEventListener('click', back);
  const move = async (pinId, add) => {
    try {
      const r = await api(`/api/curator/boards/${board.id}/tiles`, { method: 'POST', body: { pinId, add } });
      board.pins = r.board.pins;
      status(add ? `Added to ${board.title}` : `Taken off ${board.title}`);
      redraw(main.querySelector('#bp-q')?.value.trim() || '');
    } catch (err) { status(err.message); }
  };
  main.querySelectorAll('[data-board-on]').forEach((b) => b.addEventListener('click', () => move(b.dataset.boardOn, true)));
  main.querySelectorAll('[data-board-off]').forEach((b) => b.addEventListener('click', () => move(b.dataset.boardOff, false)));
  const input = main.querySelector('#bp-q');
  let timer = 0;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { redraw(input.value.trim()); const i = main.querySelector('#bp-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250);
  });
}

export const findBoard = (id) => catalog?.boards.find((b) => b.id === id);
