// Curator back end: grown-ups the admin trusts (curators) add the source tiles kids see.
//   /api/admin/curators...  the admin creates and removes curator accounts
//   /api/curator/...        curators (and the admin) add tiles, topics and boards
// Every tile a curator adds:
//   - has its picture stored on this server (uploaded, or copied from a web address), so
//     it can't change after it was checked
//   - is checked against the fixed content bans (content-bans.js) and the admin's own
//     blocked words; a match is refused with the reason, nothing is added
//   - goes live right away, and the admin can hide or edit it like any other tile
// Who added which tile is kept on the server only (state.curation), never sent to visitors.
import crypto from 'node:crypto';
import { checkContentBans, describeBans, BAN_CATEGORIES } from './content-bans.js';
import { fetchImageToUploads, storeImage } from './fetch-image.js';
import { blockedMatcher } from './safety.js';

const MAX_BATCH = 100;
const LOG_KEEP = 1000;

export function createCurator(ctx) {
  const {
    S, db, uploadsDir, cleanPin, cleanBoard, httpError, str, readJson, readBody, send, sessionUser, hashPassword, newId,
    imageFetchOptions = {},
  } = ctx;
  S.curation ||= {};
  S.curationLog ||= [];

  const needCurator = (req) => {
    const u = sessionUser(req);
    if (!u) throw httpError(401, 'Please log in first.');
    if (u.role !== 'curator' && u.role !== 'admin') throw httpError(403, 'Only curators can do that.');
    return u;
  };
  const needAdmin = (req) => {
    const u = sessionUser(req);
    if (!u) throw httpError(401, 'Please log in first.');
    if (u.role !== 'admin') throw httpError(403, 'Only the admin can do that.');
    return u;
  };
  const displayName = (u) => (u ? u.name || (u.role === 'admin' ? 'Admin' : 'Curator') : 'Someone');
  const tempPassword = () => {
    // easy to read aloud or type: no 0/O, 1/l/I
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    const b = crypto.randomBytes(12);
    return Array.from(b, (x) => abc[x % abc.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
  };

  function log(user, action, detail) {
    S.curationLog.unshift({ at: Date.now(), by: user.id, name: displayName(user), action, ...detail });
    if (S.curationLog.length > LOG_KEEP) S.curationLog.length = LOG_KEEP;
  }

  // Reasons a piece of text can't be added: fixed bans first, then the admin's blocked words.
  function problems(item) {
    const bans = checkContentBans(item);
    const reasons = [];
    if (bans.blocked) reasons.push(`It mentions ${describeBans(bans.reasons)}, which Mosaic never allows.`);
    const extra = blockedMatcher(S.content.settings?.blockedWords)(
      [item.title, item.description, item.category, item.link].filter(Boolean).join(' \n '),
    );
    if (extra.length) reasons.push(`It uses a blocked word from Feed rules (${extra.join(', ')}).`);
    return reasons;
  }

  const isLocalImage = (u) => /^\/uploads\/[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(u || '');

  async function localImage(image) {
    const s = str(image, 2000);
    if (!s) throw httpError(400, 'Add a picture.');
    if (isLocalImage(s)) return s;
    if (/^https?:\/\//i.test(s)) return fetchImageToUploads(s, uploadsDir, imageFetchOptions);
    throw httpError(400, 'That picture address isn’t a web address.');
  }

  const topics = () => (S.content.categories || []).filter((c) => c && c !== 'All');
  const findBoard = (id) => S.content.boards.find((b) => b.id === id);

  function addToBoard(board, pinId) {
    board.pins = [pinId, ...(board.pins || []).filter((x) => x !== pinId)];
    syncBoard(board);
  }
  function removeFromBoards(pinId) {
    for (const b of S.content.boards) {
      if (b.pins?.includes(pinId)) { b.pins = b.pins.filter((x) => x !== pinId); syncBoard(b); }
      if (b.cover?.includes(pinId)) b.cover = b.cover.filter((x) => x !== pinId);
    }
  }
  function syncBoard(b) {
    b.pinCount = b.pins.length;
    const live = b.pins.filter((id) => S.content.pins.some((p) => p.id === id && p.visible !== false));
    b.cover = live.slice(0, 3);
  }

  function tileView(p, me) {
    const c = S.curation[p.id] || {};
    const by = S.users.find((u) => u.id === c.by);
    return {
      id: p.id, title: p.title, category: p.category, image: p.image, description: p.description, link: p.link,
      ratio: p.ratio, palette: p.palette, visible: p.visible !== false, added: c.at || null, addedBy: c.by ? displayName(by) : 'Starter content',
      mine: !!c.by && c.by === me.id,
      boards: S.content.boards.filter((b) => b.pins?.includes(p.id)).map((b) => b.id),
      goesWith: p.goesWith || [],
    };
  }
  const canEdit = (me, pinId) => me.role === 'admin' || S.curation[pinId]?.by === me.id;

  function overview(me) {
    const mine = Object.values(S.curation).filter((c) => c.by === me.id).length;
    return {
      me: { name: displayName(me), role: me.role, mustChangePassword: !!me.mustChangePassword },
      topics: topics(),
      boards: S.content.boards.map((b) => ({ id: b.id, title: b.title, category: b.category, count: (b.pins || []).length, visible: b.visible !== false })),
      bans: Object.values(BAN_CATEGORIES).map((c) => c.label),
      blockedWords: S.content.settings?.blockedWords || [],
      counts: { mine, curated: Object.keys(S.curation).length, all: S.content.pins.length },
    };
  }

  // Adds one tile. Returns { ok, tile } or { ok: false, reasons }.
  async function addTile(me, raw, i) {
    const title = str(raw?.title, 200);
    if (!title) return { ok: false, reasons: ['Give the tile a title.'] };
    const category = str(raw.category, 60);
    if (!category) return { ok: false, reasons: ['Choose a topic.'] };
    const text = { title, description: str(raw.description, 2000), category, link: str(raw.link, 2000) };
    const why = problems(text);
    if (why.length) {
      log(me, 'refused', { title, reasons: why });
      return { ok: false, reasons: why };
    }
    let image;
    try { image = await localImage(raw.image); } catch (e) { return { ok: false, reasons: [e.message] }; }
    const board = raw.boardId ? findBoard(String(raw.boardId)) : null;
    if (raw.boardId && !board) return { ok: false, reasons: ['That board no longer exists.'] };
    const pin = cleanPin({ ...text, image, ratio: raw.ratio, id: undefined, visible: true }, S.content.pins.length + i);
    if (!pin) return { ok: false, reasons: ['That tile couldn’t be read.'] };
    S.content.pins.unshift(pin);
    S.curation[pin.id] = { by: me.id, at: Date.now() };
    if (!S.content.categories.includes(category)) S.content.categories.push(category);
    if (board) addToBoard(board, pin.id);
    log(me, 'added', { tileId: pin.id, title });
    return { ok: true, tile: tileView(pin, me) };
  }

  function makeBoard(me, title, category) {
    const board = cleanBoard({ title, category, owner: displayName(me), pinCount: 0, age: '', cover: [], places: [], visible: true, pins: [] });
    S.content.boards.push(board);
    if (category && !S.content.categories.includes(category)) S.content.categories.push(category);
    log(me, 'added board', { title });
    return board;
  }

  async function handle(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    let mm;

    // ------------------------------------------------ admin: curator accounts
    if (p === '/api/admin/curators' || p.startsWith('/api/admin/curators/')) {
      needAdmin(req);
      if (m === 'GET' && p === '/api/admin/curators') {
        const counts = {};
        for (const c of Object.values(S.curation)) counts[c.by] = (counts[c.by] || 0) + 1;
        return send(res, 200, {
          curators: S.users.filter((u) => u.role === 'curator').map((u) => ({
            id: u.id, name: displayName(u), email: u.email, created: u.created, tiles: counts[u.id] || 0, mustChangePassword: !!u.mustChangePassword,
          })),
          log: S.curationLog.slice(0, 100),
        });
      }
      if (m === 'POST' && p === '/api/admin/curators') {
        const b = await readJson(req);
        const name = str(b.name, 60);
        const email = str(b.email, 200).toLowerCase();
        if (!name) throw httpError(400, 'Enter the curator’s name.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Enter a valid email address for their login.');
        if (S.users.some((u) => u.email === email)) throw httpError(409, 'Someone already has an account with that email.');
        const password = tempPassword();
        const user = { id: newId('u'), email, name, role: 'curator', hash: hashPassword(password), mustChangePassword: true, saved: [], created: Date.now() };
        S.users.push(user);
        db.save();
        return send(res, 200, { curator: { id: user.id, name, email }, password });
      }
      if (m === 'POST' && (mm = p.match(/^\/api\/admin\/curators\/([a-z0-9]+)\/reset$/))) {
        const u = S.users.find((x) => x.id === mm[1] && x.role === 'curator');
        if (!u) throw httpError(404, 'That curator no longer exists.');
        const password = tempPassword();
        u.hash = hashPassword(password);
        u.mustChangePassword = true;
        for (const [k, v] of Object.entries(S.sessions)) if (v.userId === u.id) delete S.sessions[k];
        db.save();
        return send(res, 200, { password });
      }
      if (m === 'DELETE' && (mm = p.match(/^\/api\/admin\/curators\/([a-z0-9]+)$/))) {
        const u = S.users.find((x) => x.id === mm[1] && x.role === 'curator');
        if (!u) throw httpError(404, 'That curator no longer exists.');
        S.users = S.users.filter((x) => x !== u);
        for (const [k, v] of Object.entries(S.sessions)) if (v.userId === u.id) delete S.sessions[k];
        db.save();
        return send(res, 200, { ok: true });
      }
      throw httpError(404, 'Not found.');
    }

    // ------------------------------------------------ curators
    const me = needCurator(req);
    if (m === 'GET' && p === '/api/curator/overview') return send(res, 200, overview(me));

    if (m === 'GET' && p === '/api/curator/tiles') {
      const who = url.searchParams.get('who') || 'mine'; // mine | curated | all
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const list = S.content.pins
        .filter((x) => (who === 'all' ? true : who === 'curated' ? !!S.curation[x.id] : S.curation[x.id]?.by === me.id))
        .filter((x) => !q || `${x.title} ${x.category} ${x.description}`.toLowerCase().includes(q));
      return send(res, 200, { total: list.length, tiles: list.slice(0, 300).map((x) => tileView(x, me)) });
    }

    // A picture from this computer: the raw bytes are the request body.
    if (m === 'POST' && p === '/api/curator/pictures') {
      const buf = await readBody(req, 8 * 1024 * 1024);
      return send(res, 200, { url: storeImage(buf, uploadsDir) });
    }
    // A picture from a web address: copied here so it can be previewed and can't change.
    if (m === 'POST' && p === '/api/curator/pictures/copy') {
      const b = await readJson(req);
      return send(res, 200, { url: await localImage(b.url) });
    }

    // Check text without adding anything (the page uses this to warn while typing).
    if (m === 'POST' && p === '/api/curator/check') {
      const b = await readJson(req);
      return send(res, 200, { reasons: problems({ title: str(b.title, 200), description: str(b.description, 2000), category: str(b.category, 60), link: str(b.link, 2000) }) });
    }

    if (m === 'POST' && p === '/api/curator/tiles') {
      const b = await readJson(req);
      const list = Array.isArray(b.tiles) ? b.tiles : [b];
      if (!list.length) throw httpError(400, 'Nothing to add.');
      if (list.length > MAX_BATCH) throw httpError(400, `Add up to ${MAX_BATCH} tiles at a time.`);
      const results = [];
      for (let i = 0; i < list.length; i++) results.push(await addTile(me, list[i], i));
      if (results.some((r) => r.ok)) S.rev += 1;
      db.save();
      return send(res, 200, { added: results.filter((r) => r.ok).length, refused: results.filter((r) => !r.ok).length, results, rev: S.rev });
    }

    if ((mm = p.match(/^\/api\/curator\/tiles\/([A-Za-z0-9_-]{1,40})$/))) {
      const pin = S.content.pins.find((x) => x.id === mm[1]);
      if (!pin) throw httpError(404, 'That tile no longer exists.');
      if (!canEdit(me, pin.id)) throw httpError(403, 'You can change only the tiles you added.');
      if (m === 'PATCH') {
        const b = await readJson(req);
        const next = {
          title: b.title !== undefined ? str(b.title, 200) : pin.title,
          category: b.category !== undefined ? str(b.category, 60) : pin.category,
          description: b.description !== undefined ? str(b.description, 2000) : pin.description,
          link: b.link !== undefined ? str(b.link, 2000) : pin.link,
        };
        if (!next.title) throw httpError(400, 'Give the tile a title.');
        if (!next.category) throw httpError(400, 'Choose a topic.');
        const why = problems(next);
        if (why.length) { log(me, 'refused', { tileId: pin.id, title: next.title, reasons: why }); db.save(); throw httpError(422, why.join(' ')); }
        const clean = cleanPin({ ...pin, ...next, visible: b.visible !== undefined ? !!b.visible : pin.visible });
        Object.assign(pin, clean, { id: pin.id });
        if (!S.content.categories.includes(pin.category)) S.content.categories.push(pin.category);
        if (Array.isArray(b.boards)) {
          for (const board of S.content.boards) {
            const want = b.boards.includes(board.id);
            const has = board.pins?.includes(pin.id);
            if (want && !has) addToBoard(board, pin.id);
            else if (!want && has) { board.pins = board.pins.filter((x) => x !== pin.id); syncBoard(board); }
          }
        }
        for (const board of S.content.boards) if (board.pins?.includes(pin.id)) syncBoard(board);
        log(me, 'edited', { tileId: pin.id, title: pin.title });
        S.rev += 1;
        db.save();
        return send(res, 200, { tile: tileView(pin, me), rev: S.rev });
      }
      if (m === 'DELETE') {
        S.content.pins = S.content.pins.filter((x) => x !== pin);
        removeFromBoards(pin.id);
        delete S.curation[pin.id];
        log(me, 'deleted', { tileId: pin.id, title: pin.title });
        S.rev += 1;
        db.save();
        return send(res, 200, { ok: true, rev: S.rev });
      }
    }

    // Everything curators need to organize: every tile (with colours and picks) and every
    // board with its tiles, so the page can suggest matches the same way the kids' app does.
    if (m === 'GET' && p === '/api/curator/catalog') {
      return send(res, 200, {
        pins: S.content.pins.map((x) => ({
          id: x.id, title: x.title, category: x.category, image: x.image, ratio: x.ratio, palette: x.palette,
          description: x.description, goesWith: x.goesWith || [], visible: x.visible !== false,
        })),
        boards: S.content.boards.map((b) => ({ id: b.id, title: b.title, category: b.category, owner: b.owner, pins: b.pins || [], visible: b.visible !== false })),
      });
    }

    // "Goes with" picks: tiles a curator hand-picks to show first under this one. Any
    // curator can pick for any tile; picks only point at tiles already on Mosaic.
    if ((mm = p.match(/^\/api\/curator\/tiles\/([A-Za-z0-9_-]{1,40})\/goes-with$/)) && m === 'PUT') {
      const pin = S.content.pins.find((x) => x.id === mm[1]);
      if (!pin) throw httpError(404, 'That tile no longer exists.');
      const b = await readJson(req);
      if (!Array.isArray(b.ids)) throw httpError(400, 'Send the picked tiles as a list.');
      const ids = [...new Set(b.ids.map((x) => str(x, 40)))].filter((id) => id !== pin.id && S.content.pins.some((x) => x.id === id));
      if (ids.length > 12) throw httpError(400, 'Pick up to 12 tiles.');
      if (ids.length) pin.goesWith = ids; else delete pin.goesWith;
      log(me, 'picked goes-with', { tileId: pin.id, title: pin.title, count: ids.length });
      S.rev += 1;
      db.save();
      return send(res, 200, { goesWith: ids, rev: S.rev });
    }

    // Put a tile on a curator board, or take it off. Any curator can arrange boards.
    if ((mm = p.match(/^\/api\/curator\/boards\/([A-Za-z0-9_-]{1,40})\/tiles$/)) && m === 'POST') {
      const board = findBoard(mm[1]);
      if (!board) throw httpError(404, 'That board no longer exists.');
      const b = await readJson(req);
      const pin = S.content.pins.find((x) => x.id === str(b.pinId, 40));
      if (!pin) throw httpError(404, 'That tile no longer exists.');
      const has = (board.pins || []).includes(pin.id);
      if (b.add !== false && !has) addToBoard(board, pin.id);
      if (b.add === false && has) { board.pins = board.pins.filter((x) => x !== pin.id); syncBoard(board); }
      log(me, b.add === false ? 'took off board' : 'put on board', { tileId: pin.id, title: pin.title, board: board.title });
      S.rev += 1;
      db.save();
      return send(res, 200, { board: { id: board.id, title: board.title, pins: board.pins }, rev: S.rev });
    }

    if (m === 'POST' && p === '/api/curator/topics') {
      const b = await readJson(req);
      const name = str(b.name, 60).replace(/\s+/g, ' ');
      if (!name) throw httpError(400, 'Enter a topic name.');
      const why = problems({ title: name });
      if (why.length) throw httpError(422, why.join(' '));
      const existing = topics().find((t) => t.toLowerCase() === name.toLowerCase());
      if (!existing) {
        S.content.categories.push(name);
        log(me, 'added topic', { title: name });
        S.rev += 1;
        db.save();
      }
      return send(res, 200, { topic: existing || name, topics: topics(), rev: S.rev });
    }

    if (m === 'POST' && p === '/api/curator/boards') {
      const b = await readJson(req);
      const title = str(b.title, 200);
      const category = str(b.category, 60);
      if (!title) throw httpError(400, 'Give the board a name.');
      const why = problems({ title, category });
      if (why.length) throw httpError(422, why.join(' '));
      const board = makeBoard(me, title, category);
      S.rev += 1;
      db.save();
      return send(res, 200, { board: { id: board.id, title: board.title, category: board.category, count: 0, visible: true }, rev: S.rev });
    }

    throw httpError(404, 'Not found.');
  }

  return { handle, problems, addTile, needCurator, needAdmin, findBoard, topics, makeBoard, log, displayName };
}
