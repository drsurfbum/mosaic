// The "Add to Mosaic" browser button (a bookmarklet). Its address is this function's source, so
// it must not use anything from outside itself: everything it needs is passed in or written
// inside it.
//
// Why it scrolls: Pinterest (and other "masonry" sites) only keep the pins near the screen in
// the page. Pins you scrolled past are taken out again, so reading the page once found a
// different 30 or 40 of a 75-pin board every time. The button now scrolls the page from top to
// bottom itself, picks up pictures as they appear, counts each pin once, and then waits for the
// curator to press "Open in Mosaic" (a real tap, so the browser doesn't block the new tab).
export const MAX_COLLECT = 300;

/* eslint-disable */
export function collectPictures(origin, max) {
  if (window.__mosaicCollect) return;
  window.__mosaicCollect = true;
  const seen = new Set(), found = [];
  const unwrap = (u) => {
    try {
      const x = new URL(u, location.href);
      const q = x.searchParams.get('url');
      if (/\/_next\/image\/?$/.test(x.pathname) && q) return new URL(q, location.href).href;
      return x.href;
    } catch (e) { return ''; }
  };
  const best = (i) => {
    let b = '', w = 0;
    (i.getAttribute('srcset') || i.getAttribute('data-srcset') || '').split(/,\s+/).forEach((p) => {
      const [u, d] = p.trim().split(/\s+/);
      const n = parseFloat(d) || 1;
      if (u && n >= w) { w = n; b = u; }
    });
    return b || i.currentSrc || i.src || i.getAttribute('data-src') || '';
  };
  // Pinterest shows "More ideas" (pins that aren't on the board) under some boards. Leave those out.
  const moreIdeas = () => {
    for (const h of document.querySelectorAll('h1,h2,h3,h4,[role="heading"]')) {
      if (!h.getClientRects().length) continue;
      if (/^\s*(more ideas|more like this|find (some )?more ideas|ideas you might love)/i.test(h.textContent || '')) return h;
    }
    return null;
  };
  const add = (u, t, key, extra) => {
    u = unwrap(u);
    if (!u || !/^https?:/.test(u)) return;
    key = key || u;
    if (seen.has(key) || seen.has(u)) return;
    seen.add(key); seen.add(u);
    found.push(Object.assign({ image: u, title: String(t || '').replace(/\s+/g, ' ').trim().slice(0, 140) }, extra || {}));
  };
  // On Pinterest, keep only pictures that are pins (not section covers, avatars or ads), and stop at
  // the board's own pin count, shown near the top ("75 Pins"), in case "More ideas" has no heading.
  // A board with sections also shows each section's count ("25 pins") under its cover, and those can
  // come first on the page, so use the biggest count: the board's own includes its sections.
  const onPinterest = /(^|\.)pinterest\.[a-z.]+$/i.test(location.hostname);
  if (onPinterest) {
    let most = 0;
    for (const el of document.querySelectorAll('div,span,h2,h3')) {
      if (el.children.length > 2) continue;
      const m = /^\s*([\d,.]+)\s*(k)?\s+pins?\b/i.exec(el.textContent || '');
      if (m) { const n = m[2] ? Math.round(parseFloat(m[1].replace(/,/g, '')) * 1000) : parseInt(m[1].replace(/[,.]/g, ''), 10); if (n > most) most = n; }
    }
    if (most > 0) max = Math.min(max, most);
  }
  const grab = () => {
    const stop = moreIdeas();
    for (const i of document.images) {
      if (found.length >= max) return;
      if (onPinterest && !i.closest('a[href*="/pin/"]')) continue;
      if (stop && stop.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING) continue;
      if (i.closest('#mosaic-collect')) continue;
      const r = i.getBoundingClientRect();
      if ((i.naturalWidth || r.width) < 200 || (i.naturalHeight || r.height) < 200) continue;
      const f = i.closest('figure');
      const c = f && f.querySelector('figcaption');
      const pin = i.closest('a[href*="/pin/"]');
      const id = pin && /\/pin\/([^/?#]+)/.exec(pin.getAttribute('href') || '');
      // A video pin: Mosaic fetches its clip from Pinterest when a curator approves it.
      const card = pin && (pin.closest('[data-test-id="pin"],[data-grid-item]') || pin.parentElement);
      const isVideo = !!(card && (card.querySelector('video') || /\b\d{1,2}:\d{2}\b/.test((card.querySelector('[data-test-id*="duration"],[data-test-id*="video"]') || {}).textContent || '')));
      add(best(i), i.alt || (c && c.textContent) || i.title, id ? 'pin:' + id[1] : '', id ? { source: 'https://www.pinterest.com/pin/' + id[1] + '/', video: isVideo } : null);
    }
  };

  // The page itself usually scrolls; some sites scroll a box inside it instead.
  const page = document.scrollingElement || document.documentElement;
  let box = page;
  if (page.scrollHeight <= innerHeight + 50) {
    let big = 0;
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el).overflowY;
      if ((s === 'auto' || s === 'scroll') && el.scrollHeight > el.clientHeight + 50 && el.scrollHeight > big) { big = el.scrollHeight; box = el; }
    }
  }
  const view = () => (box === page ? innerHeight : box.clientHeight);
  const startAt = box.scrollTop;

  const ui = document.createElement('div');
  ui.id = 'mosaic-collect';
  ui.setAttribute('style', 'position:fixed;z-index:2147483647;left:50%;top:16px;transform:translateX(-50%);background:#fff;color:#222;font:15px/1.35 -apple-system,system-ui,sans-serif;padding:14px 16px;border-radius:16px;box-shadow:0 6px 30px rgba(0,0,0,.25);display:flex;gap:10px;align-items:center;max-width:92vw');
  const msg = document.createElement('span');
  const btn = (label, bg, fg) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.setAttribute('style', 'border:0;border-radius:999px;padding:8px 14px;font:600 14px -apple-system,system-ui,sans-serif;cursor:pointer;background:' + bg + ';color:' + fg);
    return b;
  };
  const main = btn('Stop here', '#eee', '#222');
  const cancel = btn('Cancel', 'transparent', '#666');
  ui.append(msg, main, cancel);
  document.body.appendChild(ui);
  const close = () => { ui.remove(); window.__mosaicCollect = false; };
  cancel.onclick = () => { stopped = true; box.scrollTop = startAt; close(); };

  let stopped = false;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const show = () => { msg.textContent = 'Scrolling to find every picture… ' + found.length + ' found'; };

  const finish = () => {
    box.scrollTop = startAt;
    if (!found.length) {
      msg.textContent = 'No big pictures found on this page.';
      main.textContent = 'Close';
      main.onclick = close;
      return;
    }
    msg.textContent = 'Found ' + found.length + (found.length === 1 ? ' picture' : ' pictures') + (found.length >= max && !onPinterest ? ' (the most at once)' : '') + '.';
    main.textContent = 'Open in Mosaic';
    main.setAttribute('style', main.getAttribute('style').replace('background:#eee;color:#222', 'background:#e60023;color:#fff'));
    main.onclick = () => {
      const L = origin + '/curator/#collect=' + encodeURIComponent(JSON.stringify({ page: location.href, pageTitle: document.title, items: found }));
      close();
      if (!window.open(L, '_blank')) location.href = L;
    };
  };
  main.onclick = () => { stopped = true; };

  (async () => {
    const og = document.querySelector('meta[property="og:image"]');
    if (og && !/pinterest\./.test(location.hostname)) add(og.content, document.title);
    box.scrollTop = 0;
    await wait(400);
    const t0 = Date.now();
    let still = 0;
    while (!stopped && found.length < max && Date.now() - t0 < 120000) {
      grab(); show();
      const stop = moreIdeas();
      if (stop && stop.getBoundingClientRect().top < view()) break;
      const before = box.scrollTop, height = box.scrollHeight;
      box.scrollTop = before + Math.round(view() * 0.6);
      await wait(450);
      if (box.scrollTop <= before + 1 && box.scrollHeight <= height) {
        // At the bottom. Give the site a moment to load more before deciding it's the end.
        if (++still >= 4) break;
        await wait(600);
      } else still = 0;
    }
    grab();
    finish();
  })();
}
/* eslint-enable */

export function bookmarkletCode(origin, max = MAX_COLLECT) {
  return `(${collectPictures.toString()})(${JSON.stringify(origin)},${max})`;
}
