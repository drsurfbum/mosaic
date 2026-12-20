// Import a person's public Pinterest boards from just their username (the way Cosmos does it).
// Austin chose this on Dec 13, 2026, knowing it reads the JSON that Pinterest's own website loads
// (pinterest.com/resource/...) rather than Pinterest's official developer API, which can't look up
// someone else's boards. Pinterest can change or block this at any time; when it does, the curator
// is told to use the Add to Mosaic button instead. Only public boards are visible this way.
// Nothing found here goes to kids: every pin lands in the Import inbox for a curator to review.

const BASE = 'https://www.pinterest.com';
const TIMEOUT_MS = 20000;
const MAX_PAGES = 60; // 25 pins a page
export const MAX_BOARD_PINS = 1000;

const fail = (status, message) => Object.assign(new Error(message), { status });
const BLOCKED = 'Pinterest wouldn’t let Mosaic’s server read that. Open the board on Pinterest and press the Add to Mosaic button there instead: it reads the whole board from your own browser.';

// "@name", "name", or a profile address (pinterest.com/name/, /name/_saved/, pin.it profile pages).
export function pinterestUsername(input) {
  let t = String(input || '').trim();
  const m = /pinterest\.[a-z.]+\/([^/?#\s]+)/i.exec(t);
  if (m) t = m[1];
  t = t.replace(/^@/, '').trim();
  try { t = decodeURIComponent(t); } catch { /* keep */ }
  return /^[A-Za-z0-9_.-]{1,60}$/.test(t) ? t : '';
}

export function createPinterestReader({ base = BASE, fetchImpl = fetch, log = () => {} } = {}) {
  async function resource(name, sourceUrl, options) {
    const u = new URL(`/resource/${name}/get/`, base);
    u.searchParams.set('source_url', sourceUrl);
    u.searchParams.set('data', JSON.stringify({ options, context: {} }));
    let r;
    try {
      r = await fetchImpl(u, {
        headers: {
          Accept: 'application/json, text/javascript, */*; q=0.01',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Pinterest-AppState': 'active',
          'X-Pinterest-Source-Url': sourceUrl,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      log(`pinterest ${name}: ${e.message}`);
      throw fail(502, 'Mosaic couldn’t reach Pinterest. Try again in a minute.');
    }
    if (r.status === 404) return null;
    let raw = '';
    try { raw = await r.text(); } catch { /* empty */ }
    let body;
    try { body = JSON.parse(raw); } catch { body = null; }
    const rr = body && body.resource_response;
    if (!r.ok || !rr) {
      log(`pinterest ${name}: HTTP ${r.status} ${raw.replace(/\s+/g, ' ').slice(0, 200)}`);
      if (r.status === 404 || (rr && rr.status === 'failure' && /not found|404/i.test(JSON.stringify(rr.error || '')))) return null;
      throw fail(502, BLOCKED);
    }
    return { data: rr.data, bookmark: rr.bookmark || (body.resource && body.resource.options && body.resource.options.bookmarks && body.resource.options.bookmarks[0]) || '' };
  }

  async function pages(name, sourceUrl, options, max) {
    const out = [];
    let bookmark = '';
    for (let i = 0; i < MAX_PAGES && out.length < max; i++) {
      const r = await resource(name, sourceUrl, bookmark ? { ...options, bookmarks: [bookmark] } : options);
      if (!r) return i === 0 ? null : out;
      if (Array.isArray(r.data)) out.push(...r.data);
      bookmark = r.bookmark;
      if (!bookmark || bookmark === '-end-' || !Array.isArray(r.data) || !r.data.length) break;
    }
    return out;
  }

  const cover = (b) => {
    const im = b.image_cover_hd_url || b.image_cover_url || (b.images && (b.images['170x'] || b.images['236x'] || [])[0]?.url) || '';
    return /^https:\/\//.test(im) ? im : '';
  };

  async function listBoards(username) {
    const list = await pages('BoardsResource', `/${username}/boards/`, {
      username, page_size: 50, privacy_filter: 'all', sort: 'custom', field_set_key: 'profile_grid_item', include_archived: true,
    }, 500);
    if (list === null) throw fail(404, `Pinterest has no one called “${username}”. Check the spelling (it’s the name after pinterest.com/).`);
    const seen = new Set();
    return list
      .filter((b) => b && b.id && b.url && (b.privacy || 'public') === 'public' && !seen.has(b.id) && seen.add(b.id))
      .map((b) => ({
        id: String(b.id),
        name: String(b.name || '').slice(0, 200),
        url: `https://www.pinterest.com${String(b.url).startsWith('/') ? b.url : `/${b.url}`}`,
        path: String(b.url),
        pins: Number(b.pin_count) || 0,
        sections: Number(b.section_count) || 0,
        cover: cover(b),
      }));
  }

  const pinImage = (p) => {
    const im = p.images || {};
    const pick = im.orig || im['736x'] || im['564x'] || im['474x'] || im['236x'];
    return pick && /^https?:\/\//.test(pick.url) ? pick.url : '';
  };
  const smaller = (p) => {
    const im = p.images || {};
    const s = im['736x'] || im['474x'] || im['236x'];
    return s && /^https?:\/\//.test(s.url) ? s.url : '';
  };

  // A video pin's clip as a plain MP4 (Pinterest also offers HLS streams, which Mosaic can't store).
  // Idea pins keep their clip inside their first page.
  const pinVideo = (p) => {
    const lists = [p.videos && p.videos.video_list];
    for (const pg of (p.story_pin_data && p.story_pin_data.pages) || []) {
      for (const bl of (pg && pg.blocks) || []) if (bl && bl.video && bl.video.video_list) lists.push(bl.video.video_list);
    }
    for (const list of lists) {
      if (!list || typeof list !== 'object') continue;
      const mp4 = Object.entries(list)
        .map(([k, v]) => ({ k, url: v && v.url, w: Number(v && v.width) || 0 }))
        .filter((v) => /^https?:\/\/[^\s]+\.mp4(\?|$)/i.test(v.url || ''));
      if (!mp4.length) continue;
      // The 720p copy is plenty for a phone and much smaller than the original.
      mp4.sort((a, b) => Math.abs(a.w - 720) - Math.abs(b.w - 720));
      return mp4[0].url;
    }
    return '';
  };
  const isVideoPin = (p) => !!(pinVideo(p) || (p.videos && p.videos.video_list) || p.is_video || (p.story_pin_data && JSON.stringify(p.story_pin_data.pages || []).includes('"video"')));

  function pinItem(p) {
    const image = pinImage(p) || (() => {
      // Idea pins sometimes keep their picture on the first page only.
      const pg = p.story_pin_data && p.story_pin_data.pages && p.story_pin_data.pages[0];
      const bl = pg && (pg.blocks || []).find((b) => b && (b.image || (b.video && b.video.video_list)));
      const im = bl && bl.image && bl.image.images;
      const pick = im && (im.originals || im['736x'] || im['474x']);
      return pick && /^https?:\/\//.test(pick.url) ? pick.url : '';
    })();
    if (!image) return null;
    const fallback = smaller(p);
    const out = {
      title: String(p.title || p.grid_title || '').trim().slice(0, 200),
      description: String(p.description || p.closeup_unified_description || '').trim().slice(0, 2000),
      image,
      fallback: fallback && fallback !== image ? fallback : '',
      source: `https://www.pinterest.com/pin/${encodeURIComponent(p.id)}/`,
    };
    const video = pinVideo(p);
    if (video) out.video = video;
    else if (isVideoPin(p)) out.videoPin = String(p.id);
    return out;
  }

  // Every pin from a list of resources, each once, in order.
  function toItems(raw, max) {
    const seen = new Set();
    const out = [];
    for (const p of raw) {
      if (!p || p.type !== 'pin' || !p.id || seen.has(p.id)) continue;
      seen.add(p.id);
      const it = pinItem(p);
      if (!it) continue;
      out.push(it);
      if (out.length >= max) break;
    }
    return out;
  }

  // Every pin on a board, including the ones filed in its sections, each once.
  async function boardPins({ id, path: boardPath }, max = MAX_BOARD_PINS) {
    const src = String(boardPath || '/');
    const raw = (await pages('BoardFeedResource', src, { board_id: id, board_url: src, page_size: 25, field_set_key: 'react_grid_pin', filter_section_pins: false, layout: 'default', add_vase: true }, max)) || [];
    let sections = [];
    try { sections = (await pages('BoardSectionsResource', src, { board_id: id, page_size: 25 }, 200)) || []; } catch { /* sections are a bonus */ }
    for (const s of sections) {
      if (raw.length >= max || !s || !s.id) continue;
      try { raw.push(...((await pages('BoardSectionPinsResource', src, { section_id: String(s.id), page_size: 25 }, max - raw.length)) || [])); } catch { /* keep the rest */ }
    }
    return toItems(raw, max);
  }

  // A board from its address (pinterest.com/<user>/<board>/), so a pasted link brings in the
  // whole board instead of the 25 newest pins its RSS feed holds. Returns null if there's no such board.
  async function boardByAddress(user, slug) {
    const src = `/${user}/${slug}/`;
    const r = await resource('BoardResource', src, { username: user, slug, field_set_key: 'detailed' });
    const b = r && r.data;
    if (!b || !b.id) return null;
    if (b.privacy && b.privacy !== 'public') return null;
    return { id: String(b.id), name: String(b.name || slug).slice(0, 200), path: String(b.url || src), pins: Number(b.pin_count) || 0 };
  }

  // Just one section of a board, found by the name in its address.
  async function sectionPins(board, sectionSlug, max = MAX_BOARD_PINS) {
    const src = board.path;
    const list = (await pages('BoardSectionsResource', src, { board_id: board.id, page_size: 25 }, 200)) || [];
    const want = String(sectionSlug).toLowerCase();
    const s = list.find((x) => x && x.id && (String(x.slug || '').toLowerCase() === want || String(x.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') === want));
    if (!s) return null;
    const raw = (await pages('BoardSectionPinsResource', src, { section_id: String(s.id), page_size: 25 }, max)) || [];
    return { name: String(s.title || sectionSlug).slice(0, 200), pins: toItems(raw, max) };
  }

  // One pin, from a pin's address (what Pinterest's Share > Copy link gives for a single pin).
  async function onePin(pinId) {
    const id = String(pinId || '');
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
    const r = await resource('PinResource', `/pin/${id}/`, { id, field_set_key: 'detailed' });
    const p = r && r.data;
    if (!p || !p.id) return null;
    return pinItem({ ...p, type: 'pin' });
  }

  return { listBoards, boardPins, boardByAddress, sectionPins, onePin };
}
