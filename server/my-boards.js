// Boards people make for themselves ("My slime ideas"). In the beta every such board is
// private: only its owner, the owner's parent and the admin can see it. Saving a tile to a
// board also saves the tile. Board names go through the same word filter as shared tiles.
import { autoReview } from './moderation.js';
import { filterForViewer } from './kid-filters.js';

const MAX_BOARDS = 100;
const MAX_TILES = 500;

export function createMyBoards({ S, db, httpError, str, readJson, send, needUser, newId, logActivity }) {
  // Tiles this person may see (a kid's filters leave some out).
  const live = (u) => {
    const pins = filterForViewer(S, u).pins;
    return new Map(pins.map((p) => [p.id, p]));
  };

  function boardView(b, shown) {
    const tiles = b.pins.filter((id) => shown.has(id));
    return {
      id: b.id, title: b.title, created: b.created, updated: b.updated, pins: tiles, count: tiles.length,
      cover: tiles.slice(0, 3).map((id) => shown.get(id).image || ''),
    };
  }
  const list = (u) => { const shown = live(u); return (u.boards || []).map((b) => boardView(b, shown)); };

  function checkTitle(raw) {
    const title = str(raw, 60).replace(/\s+/g, ' ').trim();
    if (!title) throw httpError(400, 'Give your board a name.');
    const auto = autoReview({ title }, S.content.settings);
    if (auto.blocked) throw httpError(422, 'Mosaic can’t use that board name. Try a different one!');
    return title;
  }
  function find(u, id) {
    const b = (u.boards || []).find((x) => x.id === id);
    if (!b) throw httpError(404, 'That board doesn’t exist any more.');
    return b;
  }
  function addTile(u, b, pinId) {
    if (!live(u).has(pinId)) throw httpError(404, 'That tile isn’t on Mosaic.');
    if (!b.pins.includes(pinId)) {
      if (b.pins.length >= MAX_TILES) throw httpError(400, 'That board is full.');
      b.pins.unshift(pinId);
    }
    u.saved ||= [];
    if (!u.saved.includes(pinId)) u.saved.unshift(pinId);
    b.updated = Date.now();
  }

  async function route(req, res, url) {
    const p = url.pathname;
    if (p !== '/api/my/boards' && !p.startsWith('/api/my/boards/')) return false;
    const m = req.method;
    const u = needUser(req);
    u.boards ||= [];

    if (m === 'GET' && p === '/api/my/boards') return send(res, 200, { boards: list(u) });

    if (m === 'POST' && p === '/api/my/boards') {
      const b = await readJson(req);
      const title = checkTitle(b.title);
      if (u.boards.length >= MAX_BOARDS) throw httpError(400, `You can have up to ${MAX_BOARDS} boards.`);
      if (u.boards.some((x) => x.title.toLowerCase() === title.toLowerCase())) throw httpError(409, 'You already have a board with that name.');
      const board = { id: newId('mb'), title, pins: [], created: Date.now(), updated: Date.now() };
      if (b.pinId) addTile(u, board, str(b.pinId, 40));
      u.boards.unshift(board);
      logActivity(u, 'made board', { title });
      if (b.pinId) logActivity(u, 'saved tile to board', { tile: str(b.pinId, 40), title });
      db.save();
      return send(res, 200, { board: boardView(board, live(u)), boards: list(u), saved: u.saved || [] });
    }

    let mm;
    if ((mm = p.match(/^\/api\/my\/boards\/([a-z0-9]+)$/))) {
      const board = find(u, mm[1]);
      if (m === 'PATCH') {
        const b = await readJson(req);
        const title = checkTitle(b.title);
        logActivity(u, 'renamed board', { title, from: board.title });
        board.title = title;
        board.updated = Date.now();
        db.save();
        return send(res, 200, { board: boardView(board, live(u)) });
      }
      if (m === 'DELETE') {
        u.boards = u.boards.filter((x) => x !== board);
        logActivity(u, 'deleted board', { title: board.title });
        db.save();
        return send(res, 200, { boards: list(u) });
      }
    }
    if (m === 'POST' && (mm = p.match(/^\/api\/my\/boards\/([a-z0-9]+)\/tiles$/))) {
      const board = find(u, mm[1]);
      const b = await readJson(req);
      const pinId = str(b.pinId, 40);
      const has = board.pins.includes(pinId);
      if (b.add === false || (b.add === undefined && has)) {
        board.pins = board.pins.filter((x) => x !== pinId);
        board.updated = Date.now();
        logActivity(u, 'removed tile from board', { tile: pinId, title: board.title });
      } else {
        addTile(u, board, pinId);
        logActivity(u, 'saved tile to board', { tile: pinId, title: board.title });
      }
      db.save();
      return send(res, 200, { board: boardView(board, live(u)), saved: u.saved || [] });
    }
    throw httpError(404, 'Not found.');
  }

  // Unsaving a tile takes it off every board it is on. Returns those boards ({ id, title }).
  function takeOffBoards(u, pinId) {
    const hit = (u.boards || []).filter((b) => b.pins.includes(pinId));
    for (const b of hit) {
      b.pins = b.pins.filter((x) => x !== pinId);
      b.updated = Date.now();
    }
    return hit.map((b) => ({ id: b.id, title: b.title }));
  }

  return { route, list, takeOffBoards };
}
