// What each kid sees, on top of the site-wide safety rules.
//
//   1. Site-wide rules (safety.js): the fixed bans and the admin's blocked words. Nobody can
//      loosen these, parents included.
//   2. Age bands: the admin picks, for each band, topics and words to hide. Every band
//      starts out hiding nothing.
//   3. Parent filters, per kid: the kid's band, then overrides in either direction (show a
//      topic the band hides, hide one it shows, allow a word the band hides), extra words,
//      and single tiles to hide. Co-parents share one set of filters for each kid.
//
// The server applies all of it to everything it sends a kid (feed, search, boards, saves,
// links, My Room), so a filter works even if a browser runs old page code.
import { filterForVisitors, blockedMatcher } from './safety.js';
import { tileText } from './tile-media.js';
import { isParentOf, displayName } from './accounts.js';

export const AGE_BANDS = [
  { id: 'under9', label: 'Under 9' },
  { id: '9-10', label: '9 to 10' },
  { id: '11-12', label: '11 to 12' },
  { id: '13up', label: '13 and up' },
];
const BAND_IDS = new Set(AGE_BANDS.map((b) => b.id));
const MAX_WORDS = 200;
const MAX_TILES = 2000;

const lc = (s) => String(s || '').trim().toLowerCase();
const uniq = (a) => [...new Set(a)];

function cleanWords(list, str) {
  return uniq((Array.isArray(list) ? list : []).map((w) => str(w, 60).replace(/\s+/g, ' ').trim().toLowerCase()).filter(Boolean)).slice(0, MAX_WORDS);
}
function cleanTopics(list, str) {
  return uniq((Array.isArray(list) ? list : []).map((t) => str(t, 60).trim()).filter(Boolean)).slice(0, 200);
}

const bandOf = (S, id) => {
  const b = S.ageBands?.[id] || {};
  return { hideTopics: b.hideTopics || [], words: b.words || [] };
};

// The rules one kid's account works under, all lower case.
export function rulesFor(S, kid) {
  const f = kid?.filters || {};
  const band = f.band && BAND_IDS.has(f.band) ? bandOf(S, f.band) : { hideTopics: [], words: [] };
  const show = new Set((f.showTopics || []).map(lc));
  const hideTopics = new Set([...band.hideTopics.map(lc).filter((t) => !show.has(t)), ...(f.hideTopics || []).map(lc)]);
  const allow = new Set((f.allowWords || []).map(lc));
  const words = uniq([...band.words.map(lc).filter((w) => !allow.has(w)), ...(f.words || []).map(lc)]);
  return { hideTopics, words, hideTiles: new Set(f.hideTiles || []) };
}

export function isEmptyRules(r) {
  return !r.hideTopics.size && !r.words.length && !r.hideTiles.size;
}

// Why one tile is hidden for a kid ('' = it isn't).
export function hiddenBecause(rules, p, match = blockedMatcher(rules.words)) {
  if (rules.hideTiles.has(p.id)) return 'tile';
  if (rules.hideTopics.has(lc(p.category))) return 'topic';
  if (match(tileText(p)).length) return 'word';
  return '';
}

// What one signed-in person may see. Adults see everything that passes the site rules.
export function filterForViewer(S, user) {
  const all = filterForVisitors(S.content);
  if (user?.role !== 'kid') return all;
  const rules = rulesFor(S, user);
  if (isEmptyRules(rules)) return all;
  const match = blockedMatcher(rules.words);
  const pins = all.pins.filter((p) => !hiddenBecause(rules, p, match));
  const boards = all.boards.filter((b) => !rules.hideTopics.has(lc(b.category)) && !match(`${b.title || ''} ${b.category || ''}`).length);
  return { pins, boards };
}

export function createKidFilters({ S, db, str, httpError, readJson, send, needUser, logActivity }) {
  S.ageBands ||= {};

  const topics = () => (S.content.categories || []).filter((c) => c && c !== 'All');
  const needParentish = (req) => {
    const u = needUser(req);
    if (u.role !== 'parent' && u.role !== 'admin') throw httpError(403, 'Your account can’t do that.');
    return u;
  };
  const kidsOf = (parent) => S.users.filter((u) => isParentOf(u, parent));
  const bandsView = () => AGE_BANDS.map((b) => ({ ...b, ...bandOf(S, b.id) }));

  // How many live tiles a kid's filters hide, and why, so parents see what a switch does.
  function filtersView(kid) {
    const f = kid.filters || {};
    const rules = rulesFor(S, kid);
    const all = filterForVisitors(S.content).pins;
    const match = blockedMatcher(rules.words);
    const counts = { topic: 0, word: 0, tile: 0 };
    for (const p of all) { const why = hiddenBecause(rules, p, match); if (why) counts[why] += 1; }
    const perTopic = {};
    for (const p of all) perTopic[p.category] = (perTopic[p.category] || 0) + 1;
    const byId = new Map(S.content.pins.map((p) => [p.id, p]));
    return {
      kid: { id: kid.id, displayName: displayName(kid), username: kid.username },
      band: f.band || '',
      bands: bandsView(),
      topics: topics().map((t) => ({ name: t, tiles: perTopic[t] || 0 })),
      showTopics: f.showTopics || [],
      hideTopics: f.hideTopics || [],
      words: f.words || [],
      allowWords: f.allowWords || [],
      hiddenTiles: (f.hideTiles || []).map((id) => { const p = byId.get(id); return { id, title: p?.title || '(removed tile)', image: p?.image || '' }; }),
      hidden: { ...counts, total: counts.topic + counts.word + counts.tile },
      live: all.length,
      updated: f.updated || null,
      updatedBy: f.updatedBy ? displayName(S.users.find((u) => u.id === f.updatedBy)) : '',
    };
  }

  function setFilters(kid, parent, b) {
    const f = { ...(kid.filters || {}) };
    if (b.band !== undefined) {
      if (b.band && !BAND_IDS.has(b.band)) throw httpError(400, 'Pick an age band from the list.');
      f.band = b.band || '';
    }
    // Overrides only make sense against the band, so a topic is in at most one list.
    if (b.showTopics !== undefined) f.showTopics = cleanTopics(b.showTopics, str);
    if (b.hideTopics !== undefined) f.hideTopics = cleanTopics(b.hideTopics, str);
    const shown = new Set((f.showTopics || []).map(lc));
    f.hideTopics = (f.hideTopics || []).filter((t) => !shown.has(lc(t)));
    if (b.words !== undefined) f.words = cleanWords(b.words, str);
    if (b.allowWords !== undefined) f.allowWords = cleanWords(b.allowWords, str);
    // Only to show tiles again: hiding a tile goes through hide-tile, one tile at a time.
    if (Array.isArray(b.hideTiles)) { const keep = new Set(b.hideTiles.map(String)); f.hideTiles = (f.hideTiles || []).filter((id) => keep.has(id)); }
    f.updated = Date.now();
    f.updatedBy = parent.id;
    kid.filters = f;
  }

  function hideTile(kid, parent, tileId, hidden) {
    const f = (kid.filters ||= {});
    const list = new Set(f.hideTiles || []);
    if (hidden) list.add(tileId); else list.delete(tileId);
    f.hideTiles = [...list].slice(-MAX_TILES);
    f.updated = Date.now();
    f.updatedBy = parent.id;
  }

  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    let mm;

    // ---- admin: what each age band hides
    if (p === '/api/admin/age-bands' && m === 'GET') {
      const u = needUser(req);
      if (u.role !== 'admin') throw httpError(403, 'Only the admin can do that.');
      const perTopic = {};
      for (const t of filterForVisitors(S.content).pins) perTopic[t.category] = (perTopic[t.category] || 0) + 1;
      const kidsIn = {};
      for (const k of S.users) if (k.role === 'kid' && k.filters?.band) kidsIn[k.filters.band] = (kidsIn[k.filters.band] || 0) + 1;
      return send(res, 200, { bands: bandsView().map((b) => ({ ...b, kids: kidsIn[b.id] || 0 })), topics: topics().map((t) => ({ name: t, tiles: perTopic[t] || 0 })) });
    }
    if ((mm = p.match(/^\/api\/admin\/age-bands\/([a-z0-9-]{1,12})$/)) && m === 'POST') {
      const u = needUser(req);
      if (u.role !== 'admin') throw httpError(403, 'Only the admin can do that.');
      if (!BAND_IDS.has(mm[1])) throw httpError(404, 'There’s no such age band.');
      const b = await readJson(req);
      const cur = bandOf(S, mm[1]);
      S.ageBands[mm[1]] = {
        hideTopics: b.hideTopics !== undefined ? cleanTopics(b.hideTopics, str) : cur.hideTopics,
        words: b.words !== undefined ? cleanWords(b.words, str) : cur.words,
      };
      logActivity(u, 'changed age band filters', { band: AGE_BANDS.find((x) => x.id === mm[1]).label });
      db.save();
      return send(res, 200, { band: { ...AGE_BANDS.find((x) => x.id === mm[1]), ...bandOf(S, mm[1]) } });
    }

    // ---- parents: one kid's filters
    if ((mm = p.match(/^\/api\/family\/kids\/([a-z0-9]+)\/filters$/))) {
      const parent = needParentish(req);
      const kid = kidsOf(parent).find((k) => k.id === mm[1]);
      if (!kid) throw httpError(404, 'That kid account isn’t in your family.');
      if (m === 'GET') return send(res, 200, filtersView(kid));
      if (m === 'POST') {
        const b = await readJson(req);
        const targets = b.allKids ? kidsOf(parent) : [kid];
        for (const k of targets) {
          // Brothers and sisters keep their own age band and hidden tiles; the rest is copied.
          const mine = k === kid;
          setFilters(k, parent, mine ? b : { ...b, band: undefined, hideTiles: undefined });
          logActivity(k, 'filters changed by parent', {
            byId: parent.id,
            ...(mine && b.band !== undefined ? { band: AGE_BANDS.find((x) => x.id === k.filters.band)?.label || 'no age band' } : {}),
          });
        }
        db.save();
        return send(res, 200, { ...filtersView(kid), applied: targets.length });
      }
    }
    // Hide one tile from some of your kids (or show it again).
    if ((mm = p.match(/^\/api\/family\/hide-tile\/([A-Za-z0-9_-]{1,40})$/))) {
      const parent = needParentish(req);
      const kids = kidsOf(parent);
      const tile = S.content.pins.find((x) => x.id === mm[1]);
      if (m === 'GET') {
        return send(res, 200, { kids: kids.map((k) => ({ id: k.id, displayName: displayName(k), hidden: (k.filters?.hideTiles || []).includes(mm[1]) })) });
      }
      if (m === 'POST') {
        if (!tile) throw httpError(404, 'That tile isn’t on Mosaic.');
        const b = await readJson(req);
        if (!Array.isArray(b.kids)) throw httpError(400, 'Say which kids shouldn’t see it.');
        const want = new Set(b.kids);
        const changed = [];
        for (const k of kids) {
          const now = want.has(k.id);
          const was = (k.filters?.hideTiles || []).includes(mm[1]);
          if (now === was) continue;
          hideTile(k, parent, mm[1], now);
          logActivity(k, now ? 'tile hidden by parent' : 'tile shown again by parent', { byId: parent.id, tile: mm[1], title: tile.title });
          changed.push(k.id);
        }
        db.save();
        return send(res, 200, { kids: kids.map((k) => ({ id: k.id, displayName: displayName(k), hidden: (k.filters?.hideTiles || []).includes(mm[1]) })), changed: changed.length });
      }
    }
    return false;
  }

  return { route, filtersView };
}
