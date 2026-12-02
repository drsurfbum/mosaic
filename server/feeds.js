// Reads picture feeds for the Import inbox.
//   - Pinterest board addresses become the board's public RSS feed (a feed Pinterest itself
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

// "https://www.pinterest.com/morgan/rainy-day-crafts/" -> feed address, or null if not a board.
export function pinterestFeedUrl(input) {
  let u;
  try { u = new URL(String(input || '').trim()); } catch { return null; }
  if (!/(^|\.)pinterest\.[a-z.]+$/i.test(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length === 2 && parts[1].endsWith('.rss')) return `https://www.pinterest.com/${parts[0]}/${parts[1]}`;
  if (parts.length !== 2 || ['pin', 'ideas', 'search', 'today', 'settings'].includes(parts[0])) return null;
  return `https://www.pinterest.com/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}.rss`;
}

export const isPinterestUrl = (input) => { try { return /(^|\.)pinterest\.[a-z.]+$/i.test(new URL(input).hostname); } catch { return false; } };

// Pinterest feeds point at small thumbnails; the same picture is published in larger sizes.
const bigger = (src) => src.replace(/(\/\/i\.pinimg\.com\/)(\d+x|\d+x\d+)(\/)/, '$1736x$3');

export function parseFeed(xml) {
  const text = String(xml || '');
  if (!/<(rss|rdf:RDF|feed)\b/i.test(text)) throw Object.assign(new Error('That address isn’t a picture feed. For Pinterest, paste the address of a public board.'), { status: 400 });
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
    items.push({
      title: stripTags(tag(b, 'title')).slice(0, 200),
      description: stripTags(html).slice(0, 2000),
      image,
      fallback: fallback !== image ? fallback : '',
      source: /^https?:\/\//i.test(link) ? link.slice(0, 2000) : '',
    });
  }
  return { title: title.slice(0, 200), items };
}
