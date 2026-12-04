// Interests: the curator topics a person likes, picked the first time a kid opens Home and
// changed any time from Me. They only reorder For You (picked topics first), so they can
// never show a tile that the site rules, the kid's age band or their parents hide: the
// picker only offers topics the person can already see, and the feed is built from tiles
// the server already filtered.
//
// A kid's parents can see the picks (My family → See everything) and every change is in the
// kid's activity log.
import { filterForViewer } from './kid-filters.js';

const MAX = 30;
const lc = (s) => String(s || '').trim().toLowerCase();

// The topics this person can see right now, with a tile count and a cover picture.
export function topicsFor(S, user) {
  const { pins } = filterForViewer(S, user);
  const by = new Map();
  for (const p of pins) {
    if (p.visible === false || !p.category) continue;
    const t = by.get(p.category) || { name: p.category, tiles: 0, cover: null };
    t.tiles += 1;
    if (!t.cover || (!t.cover.image && p.image)) t.cover = { id: p.id, title: p.title, image: p.image || '', palette: p.palette || [], ratio: p.ratio || 1.4 };
    by.set(p.category, t);
  }
  // Curators' topic order first, then any topic only a tile uses.
  const order = (S.content.categories || []).filter((c) => c && c !== 'All');
  const known = order.filter((c) => by.has(c)).map((c) => by.get(c));
  const extra = [...by.values()].filter((t) => !order.includes(t.name));
  return [...known, ...extra];
}

// A person's picks, minus any topic they can't see (a filter may have changed since).
export function interestsFor(S, user) {
  const live = new Map(topicsFor(S, user).map((t) => [lc(t.name), t.name]));
  return (user?.interests || []).map((t) => live.get(lc(t))).filter(Boolean);
}

export function createInterests({ S, db, str, httpError, readJson, send, needUser, logActivity, userView }) {
  const view = (u) => ({
    interests: interestsFor(S, u),
    chosen: !!u.interestsSet,
    topics: topicsFor(S, u),
  });

  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    if (p !== '/api/me/interests') return false;
    const u = needUser(req);
    if (m === 'GET') return send(res, 200, view(u));
    if (m === 'POST') {
      const b = await readJson(req);
      if (!Array.isArray(b.topics)) throw httpError(400, 'Say which topics you like.');
      const live = new Map(topicsFor(S, u).map((t) => [lc(t.name), t.name]));
      const picked = [...new Set(b.topics.map((t) => live.get(lc(str(t, 60)))).filter(Boolean))].slice(0, MAX);
      const before = interestsFor(S, u);
      u.interests = picked;
      const first = !u.interestsSet;
      u.interestsSet = Date.now();
      const same = before.length === picked.length && before.every((t, i) => t === picked[i]);
      if (!same || first) {
        logActivity(u, picked.length ? 'picked interests' : 'cleared interests', { topics: picked });
      }
      db.save();
      return send(res, 200, { ...view(u), user: userView(u) });
    }
    throw httpError(405, 'Not allowed.');
  }

  return { route };
}
