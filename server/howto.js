// Reads a craft or recipe web page and pulls out its steps, so a curator can save the
// instructions inside Mosaic (kids never visit the page itself). It reads, in order:
//   1. the page's structured data (schema.org HowTo or Recipe), which most craft and
//      recipe sites publish for search engines
//   2. otherwise the longest numbered list on the page
// The result is only a draft: the curator trims it, ideally into their own words.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

export function decodeEntities(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function plainText(html) {
  return decodeEntities(String(html || '')
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

const asList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const typeOf = (o) => asList(o?.['@type']).map(String);
const isType = (o, t) => typeOf(o).some((x) => x.toLowerCase() === t.toLowerCase());

function imageOf(v) {
  for (const x of asList(v)) {
    // Addresses may be relative to the page; the caller makes them whole.
    if (typeof x === 'string' && x.trim() && !/^(data|javascript):/i.test(x.trim())) return x.trim();
    if (x && typeof x === 'object') {
      const u = x.url || x.contentUrl || x['@id'];
      if (typeof u === 'string' && u.trim() && !/^(data|javascript):/i.test(u.trim())) return u.trim();
    }
  }
  return '';
}

// Flattens HowToStep / HowToSection / plain strings into { text, image } steps.
function flattenSteps(v, out = []) {
  for (const s of asList(v)) {
    if (out.length >= 60) break;
    if (typeof s === 'string') {
      const t = plainText(s);
      if (t) out.push({ text: t, image: '' });
    } else if (s && typeof s === 'object') {
      if (isType(s, 'HowToSection') || (s.itemListElement && !s.text)) {
        flattenSteps(s.itemListElement, out);
      } else {
        const t = plainText(s.text || s.description || s.name || '');
        const image = imageOf(s.image);
        if (t || image) out.push({ text: t, image });
      }
    }
  }
  return out;
}

function* walk(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 6) return;
  if (Array.isArray(o)) { for (const x of o) yield* walk(x, depth + 1); return; }
  yield o;
  if (o['@graph']) yield* walk(o['@graph'], depth + 1);
  if (o.mainEntity) yield* walk(o.mainEntity, depth + 1);
}

function meta(html, name) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  const c = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return c ? decodeEntities(c).trim() : '';
}

export function parseHowTo(html, pageUrl = '') {
  html = String(html || '');
  const abs = (u) => { try { return u ? new URL(decodeEntities(u), pageUrl).href : ''; } catch { return ''; } };
  let host = '';
  try { host = new URL(pageUrl).hostname.replace(/^www\./, ''); } catch { /* no address */ }
  const result = {
    title: meta(html, 'og:title') || plainText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''),
    credit: meta(html, 'og:site_name') || host,
    image: abs(meta(html, 'og:image')),
    steps: [],
    found: '',
  };

  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(m[1].trim()); } catch { continue; }
    for (const o of walk(data)) {
      if (!isType(o, 'HowTo') && !isType(o, 'Recipe')) continue;
      const steps = flattenSteps(o.step || o.recipeInstructions);
      if (!steps.length) continue;
      result.steps = steps.map((s) => ({ text: s.text.slice(0, 600), image: abs(s.image) }));
      if (o.name) result.title = plainText(o.name);
      const img = imageOf(o.image);
      if (img) result.image = abs(img);
      result.found = isType(o, 'Recipe') ? 'recipe' : 'howto';
      break;
    }
    if (result.steps.length) break;
  }

  if (!result.steps.length) {
    // The longest numbered list (at least 3 items) is usually the instructions.
    let best = [];
    for (const m of html.matchAll(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi)) {
      const items = [...m[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((li) => ({
        text: plainText(li[1]).slice(0, 600),
        image: abs(li[1].match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] || ''),
      })).filter((s) => s.text.length > 3);
      if (items.length >= 3 && items.length > best.length) best = items;
    }
    if (best.length) { result.steps = best.slice(0, 60); result.found = 'list'; }
  }
  result.title = result.title.slice(0, 200);
  result.credit = result.credit.slice(0, 120);
  return result;
}
