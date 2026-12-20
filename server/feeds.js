// Reads picture feeds for the Import inbox.
//   - Pinterest board addresses (pin.it share links too) become the board's public RSS feed (a feed Pinterest itself
//     publishes for every public board). Mosaic never reads Pinterest's web pages.
//   - Any other RSS 2.0 / RSS 1.0 / Atom feed address is read as-is.
// Returns { title, items: [{ title, description, image, source }] }.

const decode = (s) => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');
const stripTags = (html) => decode(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (xml, name) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  return m ? m[1] : '';
};
const attr = (xml, el, name) => {
  const m = new RegExp(`<${el}\\b[^>]*\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(xml);
  return m ? decode(m[1]) : '';
};

const PIN_HOST = /(^|\.)pinterest\.[a-z.]+$/i;
const SHORT_HOST = /^(www\.)?pin\.it$/i;
// First path parts that are Pinterest pages, not people.
const NOT_PEOPLE = new Set(['pin', 'ideas', 'search', 'today', 'settings', 'explore', 'business', 'url_shortener', 'categories',
  'topics', 'shopping', 'login', 'signup', 'password', 'about', 'homefeed', 'news_hub', 'notifications', 'videos', 'invite', 'oauth', 'resource']);
// Last path parts that are tabs on a board page, not sections.
const BOARD_TABS = new Set(['more_ideas', 'more-ideas', 'shop', 'organize', 'pins', 'organise', 'collage', 'collages']);

const hostOf = (input) => { try { return new URL(input).hostname; } catch { return ''; } };
export const isPinterestUrl = (input) => PIN_HOST.test(hostOf(input));
// pin.it links are what the Pinterest phone app's Share > Copy link gives you.
export const isPinterestShortLink = (input) => SHORT_HOST.test(hostOf(input));
// Cosmos (cosmos.so) has no public feed or API, and its terms don't allow other apps to read it
// automatically, so Mosaic never fetches Cosmos pages. Curators use the Add to Mosaic button there.
export const isCosmosUrl = (input) => /(^|\.)cosmos\.so$/i.test(hostOf(input));

// Many pins have a caption (description) but no title. Make a short title from the caption's first
// sentence, so the picture arrives with words instead of a blank title box.
export function titleFrom(title, description) {
  const t = String(title || '').replace(/\s+/g, ' ').trim();
  if (t) return t.slice(0, 200);
  const d = String(description || '').replace(/\s+/g, ' ').replace(/(^|\s)#\S+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!d) return '';
  let s = (/^(.{8,}?[.!?])(\s|$)/.exec(d) || [, d])[1];
  if (s.length > 80) s = `${s.slice(0, 80).replace(/\s+\S*$/, '')}…`;
  return s.replace(/^[\s\-–—:|]+/, '').trim();
}

// People paste from a phone's share sheet ("Check out this board on Pinterest! https://pin.it/…"),
// or an address without https://. Pull out the web address.
export function pickAddress(text) {
  const t = String(text || '').trim();
  const m = /https?:\/\/[^\s<>"']+/i.exec(t);
  if (m) return m[0].replace(/[).,;:!?»”’]+$/, '');
  const bare = /(?:^|\s)((?:[a-z0-9-]+\.)*(?:pinterest\.[a-z.]+|pin\.it|cosmos\.so)\/[^\s<>"']*)/i.exec(t);
  return bare ? `https://${bare[1].replace(/[).,;:!?»”’]+$/, '')}` : t;
}

const part = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// Reads a Pinterest address. Returns { user, board, section } for a board or a board section,
// { pin: true } for a single pin, or null for anything else (a profile, search, the home feed…).
export function pinterestBoard(input) {
  let u;
  try { u = new URL(String(input || '').trim()); } catch { return null; }
  if (!PIN_HOST.test(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean).map(part);
  if (parts[0] === 'pin') return { pin: true, id: /^[A-Za-z0-9_-]{1,40}$/.test(parts[1] || '') ? parts[1] : '' };
  if (parts.length < 2 || NOT_PEOPLE.has(parts[0].toLowerCase())) return null;
  let [user, board, section] = parts;
  if (board.endsWith('.rss')) board = board.slice(0, -4);
  // A person's tabs (/name/_saved/, /name/_created/, /name/boards/) aren't boards.
  if (board.startsWith('_') || board === 'boards' || board === 'pins') return null;
  if (section && (section.startsWith('_') || BOARD_TABS.has(section.toLowerCase()))) section = '';
  if (section && section.endsWith('.rss')) section = section.slice(0, -4);
  return { user, board, section: section || '' };
}

// The public feed Pinterest publishes for a board (or one of its sections).
export function pinterestFeedUrl(input, { section = false } = {}) {
  const b = pinterestBoard(input);
  if (!b || b.pin) return null;
  const e = encodeURIComponent;
  if (section && b.section) return `https://www.pinterest.com/${e(b.user)}/${e(b.board)}/${e(b.section)}.rss`;
  return `https://www.pinterest.com/${e(b.user)}/${e(b.board)}.rss`;
}

// When a short link lands on a page instead of redirecting, the page still names its real address.
export function canonicalFromHtml(html) {
  const s = String(html || '').slice(0, 512 * 1024);
  const m = /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i.exec(s)
    || /<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i.exec(s)
    || /<meta[^>]+property=["']og:url["'][^>]*content=["']([^"']+)["']/i.exec(s)
    || /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:url["']/i.exec(s);
  return m ? decode(m[1]) : '';
}

// Pinterest feeds point at small thumbnails; the same picture is published in larger sizes.
const bigger = (src) => src.replace(/(\/\/i\.pinimg\.com\/)(\d+x|\d+x\d+)(\/)/, '$1736x$3');

export function parseFeed(xml) {
  const text = String(xml || '');
  if (!/<(rss|rdf:RDF|feed)\b/i.test(text)) throw Object.assign(new Error('That address isn’t a picture feed. For Pinterest, paste the link to a board (in the Pinterest app: Share, then Copy link).'), { status: 400 });
  const channel = tag(text, 'channel') || text;
  const title = stripTags(tag(channel.replace(/<item[\s\S]*$/i, ''), 'title'));
  const blocks = text.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  const items = [];
  for (const b of blocks) {
    const desc = tag(b, 'description') || tag(b, 'content:encoded') || tag(b, 'content') || tag(b, 'summary');
    const html = decode(desc);
    let image = attr(b, 'media:content', 'url') || attr(b, 'media:thumbnail', 'url') || attr(b, 'enclosure', 'url') || attr(html, 'img', 'src');
    if (!image || !/^https?:\/\//i.test(image)) continue;
    const fallback = image;
    image = bigger(image);
    const link = stripTags(tag(b, 'link')) || attr(b, 'link', 'href');
    const description = stripTags(html).slice(0, 2000);
    const rawTitle = stripTags(tag(b, 'title'));
    items.push({
      // Pinterest repeats the caption as the title, or leaves the title empty, for many pins.
      title: titleFrom(rawTitle, description),
      description: rawTitle && rawTitle === description ? '' : description,
      image,
      fallback: fallback !== image ? fallback : '',
      source: /^https?:\/\//i.test(link) ? link.slice(0, 2000) : '',
    });
  }
  return { title: title.slice(0, 200), items };
}
