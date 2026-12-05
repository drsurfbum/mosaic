// My Room, saved with each kid's account: their character, furniture, wall and floor, which
// mosaics hang on the walls, and the goals they've earned.
//
// The server decides goals. The app-checked ones are worked out here from what the kid has
// really done (mosaics made, interests picked, tiles saved, finishing early). Only two tiny
// ones ("dressed up", "looked at a board") are claimed by the room itself. Real-world goals
// are given by one of the kid's grown-ups; the kid can only ask. Every goal happens once and
// stays earned. Nothing counts days, streaks or time spent.
//
// A parent can turn the room off for a kid. It is on by default.
import {
  LOOK, DEFAULT_AVATAR, FURNITURE, STARTER_PLACEMENTS, WALLS, FLOORS, GOALS, GOAL_IDS, ROOM_SIZES,
  TILES_TO_COUNT, sizeForMosaics, wallSlots, rewardsFor, unlocked,
} from '../src/room/catalog.js';
import { isParentOf } from './accounts.js';
import { filterForViewer } from './kid-filters.js';

const CLAIMABLE = new Set(['me', 'peek']); // the room notices these by itself
const GROWNUP = new Set(GOALS.filter((g) => g.how === 'grownup').map((g) => g.id));
const CELL = 0.5;

export const roomOn = (kid) => kid?.role === 'kid' && !kid.roomOff;

function blankRoom() {
  return {
    avatar: { ...DEFAULT_AVATAR },
    placements: STARTER_PLACEMENTS.map((p) => ({ ...p })),
    wall: WALLS[0].id,
    floor: FLOORS[0].id,
    hung: null, // null = newest mosaics first
    earned: {}, // goal id -> when
    asks: {}, // goal id -> when the kid asked a grown-up
    celebrated: [], // goals (and 'size:N') the kid has seen the party for
    size: 0,
    moveHintDone: false,
  };
}

export function createRoom({ S, db, str, httpError, readJson, send, needUser, logActivity }) {
  const roomOf = (u) => {
    if (!u.room) u.room = blankRoom();
    const r = u.room;
    r.avatar = { ...DEFAULT_AVATAR, ...(r.avatar || {}) };
    r.earned ||= {};
    r.asks ||= {};
    r.celebrated ||= [];
    r.size ||= 0;
    return r;
  };
  const earnedList = (r) => Object.keys(r.earned);

  // ---- what the kid has really done
  function facts(u) {
    const live = new Map(filterForViewer(S, u).pins.map((p) => [p.id, p]));
    const mosaics = (u.boards || []).filter((b) => b.pins.filter((id) => live.has(id)).length >= TILES_TO_COUNT);
    const topics = new Set((u.saved || []).map((id) => live.get(id)?.category).filter(Boolean));
    return { mosaics: mosaics.length, topics: topics.size, interests: !!u.interestsSet && (u.interests || []).length > 0 };
  }
  function award(u, id, byId) {
    const r = roomOf(u);
    if (!GOAL_IDS.has(id) || r.earned[id]) return false;
    r.earned[id] = Date.now();
    delete r.asks[id];
    const goal = GOALS.find((g) => g.id === id).title;
    if (byId) logActivity(u, 'room goal given by parent', { goal, byId });
    else logActivity(u, 'earned room goal', { goal });
    return true;
  }
  // Goals and room size from facts. Returns true if anything changed.
  function refresh(u) {
    const r = roomOf(u);
    const f = facts(u);
    let changed = false;
    if (f.mosaics >= 1) changed = award(u, 'first') || changed;
    if (f.mosaics >= 3) changed = award(u, 'collector') || changed;
    if (f.mosaics >= 6) changed = award(u, 'bigcollector') || changed;
    if (f.interests) changed = award(u, 'interests') || changed;
    if (f.topics >= 5) changed = award(u, 'explorer') || changed;
    const size = Math.max(r.size, sizeForMosaics(f.mosaics)); // rooms never shrink
    if (size !== r.size) {
      r.size = size;
      logActivity(u, 'room grew', { size: ROOM_SIZES[size].name });
      changed = true;
    }
    return { changed, facts: f };
  }

  function view(u) {
    const { facts: f } = refresh(u);
    const r = roomOf(u);
    const next = ROOM_SIZES[r.size + 1];
    return {
      on: !u.roomOff,
      avatar: r.avatar,
      placements: r.placements,
      wall: r.wall,
      floor: r.floor,
      hung: r.hung,
      size: r.size,
      mosaics: f.mosaics,
      nextSize: next ? { name: next.name, mosaics: next.mosaics } : null,
      earned: earnedList(r),
      asks: Object.keys(r.asks),
      celebrated: r.celebrated,
      moveHintDone: !!r.moveHintDone,
    };
  }

  // ---- checking what the kid sends
  function cleanAvatar(a, earned) {
    const out = { ...DEFAULT_AVATAR };
    if (!a || typeof a !== 'object') return out;
    for (const [key, list] of Object.entries(LOOK)) {
      const v = str(a[key], 30);
      const item = list.find((x) => x.id === v);
      if (item && unlocked(item, earned)) out[key] = v;
    }
    return out;
  }
  function cleanPlacements(list, earned, size) {
    if (!Array.isArray(list)) throw httpError(400, 'Something went wrong saving your room.');
    const { w, d } = ROOM_SIZES[size];
    const nx = Math.round(w / CELL);
    const nz = Math.round(d / CELL);
    const seen = new Set();
    const out = [];
    for (const p of list.slice(0, Object.keys(FURNITURE).length)) {
      const f = FURNITURE[p?.id];
      if (!f || seen.has(p.id) || !unlocked(f, earned)) continue;
      const rot = Number(p.rot) & 3;
      const [fw, fd] = rot % 2 ? [f.fp[1], f.fp[0]] : f.fp;
      const i = Math.round(Number(p.i));
      const j = Math.round(Number(p.j));
      if (!(i >= 0 && j >= 0 && i + fw <= nx && j + fd <= nz)) continue;
      seen.add(p.id);
      out.push({ id: p.id, i, j, rot });
    }
    return out;
  }

  function needKid(req) {
    const u = needUser(req);
    if (u.role !== 'kid') throw httpError(403, 'My Room is for kids’ accounts.');
    if (u.roomOff) throw httpError(403, 'Your grown-up turned My Room off for now.');
    return u;
  }
  const kidsOf = (parent) => S.users.filter((k) => isParentOf(k, parent));
  function needOwnKid(req, id) {
    const parent = needUser(req);
    if (parent.role !== 'parent' && parent.role !== 'admin') throw httpError(403, 'Your account can’t do that.');
    const kid = kidsOf(parent).find((k) => k.id === id);
    if (!kid) throw httpError(404, 'That kid account isn’t in your family.');
    return { parent, kid };
  }

  // What a kid's grown-up sees about their room.
  function parentView(kid) {
    const r = roomOf(kid);
    refresh(kid);
    return {
      on: !kid.roomOff,
      size: ROOM_SIZES[r.size].name,
      goals: GOALS.map((g) => ({
        id: g.id, icon: g.icon, title: g.title, text: g.text, how: g.how,
        earned: r.earned[g.id] || null,
        asked: r.asks[g.id] || null,
        rewards: rewardsFor(g.id).map((x) => x.name),
      })),
    };
  }

  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    let mm;

    if (p === '/api/me/room') {
      const u = needKid(req);
      if (m === 'GET') {
        const before = JSON.stringify(u.room || null);
        const v = view(u);
        if (JSON.stringify(u.room) !== before) db.save();
        return send(res, 200, { room: v });
      }
      if (m === 'PUT') {
        const b = await readJson(req);
        refresh(u);
        const r = roomOf(u);
        const earned = earnedList(r);
        if (b.avatar !== undefined) r.avatar = cleanAvatar(b.avatar, earned);
        if (b.placements !== undefined) r.placements = cleanPlacements(b.placements, earned, r.size);
        if (b.wall !== undefined) { const w = WALLS.find((x) => x.id === b.wall); if (w && unlocked(w, earned)) r.wall = w.id; }
        if (b.floor !== undefined) { const f = FLOORS.find((x) => x.id === b.floor); if (f && unlocked(f, earned)) r.floor = f.id; }
        if (b.hung !== undefined) {
          const mine = new Set((u.boards || []).map((x) => x.id));
          r.hung = Array.isArray(b.hung) ? [...new Set(b.hung.map((x) => str(x, 40)).filter((x) => mine.has(x)))].slice(0, wallSlots(ROOM_SIZES.length - 1).length) : null;
        }
        if (b.celebrated !== undefined && Array.isArray(b.celebrated)) {
          const ok = (x) => GOAL_IDS.has(x) || /^size:\d$/.test(x);
          r.celebrated = [...new Set([...r.celebrated, ...b.celebrated.map((x) => str(x, 20)).filter(ok)])];
        }
        if (b.moveHintDone) r.moveHintDone = true;
        db.save();
        return send(res, 200, { room: view(u) });
      }
      throw httpError(405, 'Not allowed.');
    }
    // The room noticed something small by itself (dressed up, walked up to a board).
    if (p === '/api/me/room/claim' && m === 'POST') {
      const u = needKid(req);
      const b = await readJson(req);
      const id = str(b.goal, 20);
      if (!CLAIMABLE.has(id)) throw httpError(403, 'That goal is checked by Mosaic or a grown-up.');
      if (id === 'peek' && !(u.boards || []).length) throw httpError(400, 'Make a board first.');
      award(u, id);
      db.save();
      return send(res, 200, { room: view(u) });
    }
    // "Tell my grown-up": the kid asks for a real-world goal. No words, just which goal.
    if (p === '/api/me/room/ask' && m === 'POST') {
      const u = needKid(req);
      const b = await readJson(req);
      const id = str(b.goal, 20);
      if (!GROWNUP.has(id)) throw httpError(400, 'Only grown-up goals can be asked for.');
      const r = roomOf(u);
      if (!r.earned[id] && !r.asks[id]) {
        r.asks[id] = Date.now();
        logActivity(u, 'asked for room goal', { goal: GOALS.find((g) => g.id === id).title });
        db.save();
      }
      return send(res, 200, { room: view(u) });
    }

    // ---- grown-ups: one kid's room
    if ((mm = p.match(/^\/api\/family\/kids\/([a-z0-9]+)\/room$/))) {
      const { parent, kid } = needOwnKid(req, mm[1]);
      if (m === 'GET') return send(res, 200, { room: parentView(kid) });
      if (m === 'POST') {
        const b = await readJson(req);
        if (typeof b.on === 'boolean' && b.on === !!kid.roomOff) {
          kid.roomOff = !b.on;
          logActivity(kid, b.on ? 'room turned on by parent' : 'room turned off by parent', { byId: parent.id });
        }
        if (b.give) {
          const id = str(b.give, 20);
          if (!GROWNUP.has(id)) throw httpError(400, 'Mosaic gives that goal by itself.');
          award(kid, id, parent.id);
        }
        if (b.notYet) {
          const r = roomOf(kid);
          const id = str(b.notYet, 20);
          if (r.asks[id]) {
            delete r.asks[id];
            logActivity(kid, 'room goal not yet', { goal: GOALS.find((g) => g.id === id)?.title || id, byId: parent.id });
          }
        }
        db.save();
        return send(res, 200, { room: parentView(kid) });
      }
      throw httpError(405, 'Not allowed.');
    }
    return false;
  }

  // Called when a kid with a time limit says bye before it runs out.
  function finishedEarly(kid, msLeft) {
    if (kid?.role !== 'kid' || !(msLeft >= 60e3)) return;
    award(kid, 'timing');
  }



  return { route, finishedEarly, parentView };
}
