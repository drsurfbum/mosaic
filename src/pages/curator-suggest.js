// Caption and tag ideas on a curator's tile card (Add tiles, Import inbox, Edit tile).
// A ✨ button on the picture opens a sheet of ideas for the title, caption, topic and tags,
// made from the picture and any words with it. Everything is ticked, except ideas that
// would replace words the curator already wrote; they untick what they don't want and tap
// "Use these". Used ideas land in the card's own fields (marked "✨ filled in"), with Undo.
// Nothing is saved or published here: the curator still edits, adds or approves as usual.
import { api } from '../api.js';
import { esc } from '../ui.js';

const state = new Map(); // card key -> { filled: { field: value }, undo, note } (survives a redraw)
const norm = (t) => String(t || '').toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}&' -]+/gu, ' ').replace(/\s+/g, ' ').trim();
// Titles that came from a file name or a pin number, not from a person.
const madeUp = (t) => !String(t || '').trim() || /^(img|dsc|dscn|pxl|photo|image|pic|pin|screenshot|untitled|picture)?[\s_-]*\d[\d\s_-]*$/i.test(String(t).trim());
const FIELD = { title: 'title', caption: 'description', topic: 'category' };
const NAMES = { title: 'Title', caption: 'Caption', topic: 'Topic' };

export function forgetSuggestion(key) { state.delete(key); }

// The ✨ button that sits on the card's picture.
export function sparkButton(key, { enabled = true } = {}) {
  return `<button type="button" class="sg-spark" data-sg-spark="${esc(key)}" aria-label="${enabled ? 'Ideas for the title, caption and tags' : 'Tag ideas'}">✨</button>`;
}

// The card's Tags row.
export function suggestBlock(key, tags = []) {
  return `
  <div class="sg" data-sg="${esc(key)}">
    <span class="sg-label">Tags</span>
    <div class="sg-tags">${tagChips(tags)}<button type="button" class="sg-plus">+ Add</button><input class="sg-tag-in" maxlength="30" placeholder="Type a tag" aria-label="Add a tag" enterkeyhint="done" hidden></div>
    <div class="sg-out" aria-live="polite"></div>
  </div>`;
}

const tagChips = (tags) => tags.map((t) => `<span class="sg-tag">${esc(t)}<button type="button" data-untag="${esc(t)}" aria-label="Remove tag ${esc(t)}">✕</button></span>`).join('');

// scope: the element holding sparkButton() and suggestBlock(). hooks:
//   read()          -> { image, title, description, category } as the card has them now
//   field(name)     -> the card's own input for 'title' | 'caption' | 'topic'
//   getTags(), setTags(list)
//   setImage(url)   -> the server stored a web picture while looking; use the stored copy
//   topics()        -> the topic names Mosaic has
export function bindSuggest(scope, hooks) {
  const box = scope.querySelector('[data-sg]');
  if (!box) return;
  const key = box.dataset.sg;
  const spark = scope.querySelector(`[data-sg-spark="${CSS.escape(key)}"]`);
  const wrap = box.querySelector('.sg-tags');
  const input = box.querySelector('.sg-tag-in');
  const plus = box.querySelector('.sg-plus');
  const out = box.querySelector('.sg-out');

  // ---- the Tags row
  const drawTags = () => {
    wrap.querySelectorAll('.sg-tag').forEach((x) => x.remove());
    plus.insertAdjacentHTML('beforebegin', tagChips(hooks.getTags()));
    wrap.querySelectorAll('[data-untag]').forEach((b) => b.addEventListener('click', () => {
      hooks.setTags(hooks.getTags().filter((t) => t !== b.dataset.untag));
      drawTags();
    }));
  };
  const addTags = (list) => {
    const next = [...hooks.getTags()];
    const added = [];
    for (const raw of list) { const t = norm(raw); if (t && t.length <= 30 && !next.includes(t) && next.length < 12) { next.push(t); added.push(t); } }
    if (added.length) { hooks.setTags(next); drawTags(); }
    return added;
  };
  const takeInput = () => { addTags(input.value.split(',')); input.value = ''; };
  plus.addEventListener('click', () => { plus.hidden = true; input.hidden = false; input.focus(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); takeInput(); } });
  input.addEventListener('input', () => { if (input.value.includes(',')) takeInput(); });
  input.addEventListener('blur', () => { if (input.value.trim()) takeInput(); input.hidden = true; plus.hidden = false; });
  drawTags();

  // ---- putting ideas into the card's fields
  const label = (f) => hooks.field(f)?.closest('.ad-field');
  const put = (f, v) => {
    const el = hooks.field(f);
    if (!el) return;
    el.closest('details')?.setAttribute('open', '');
    el.value = v;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
  };
  // "✨ filled in" stays on a field while it still holds the idea that was used.
  const mark = () => {
    const s = state.get(key);
    for (const f of Object.keys(FIELD)) {
      const el = hooks.field(f);
      label(f)?.classList.toggle('sg-filled', !!(s?.filled && f in s.filled && el && el.value === s.filled[f]));
      if (el && !el.dataset.sgWatch) {
        el.dataset.sgWatch = '1';
        el.addEventListener('input', (e) => { if (e.isTrusted) label(f)?.classList.remove('sg-filled'); });
      }
    }
  };
  function draw() {
    const s = state.get(key);
    if (!s) { out.innerHTML = ''; return; }
    out.innerHTML = `<p class="sg-line">✨ ${esc(s.note)} <button type="button" class="sg-link" data-sg-undo>Undo</button></p>`;
    out.querySelector('[data-sg-undo]').addEventListener('click', () => {
      state.delete(key);
      hooks.setTags(s.undo.tags);
      drawTags();
      for (const f of ['title', 'caption', 'topic']) if (f in s.undo.values) put(f, s.undo.values[f]);
      refresh();
    });
  }
  // A topic change redraws inbox cards: update whichever copy of this card is showing.
  function refresh() {
    const live = document.querySelector(`[data-sg="${CSS.escape(key)}"]`);
    if (live && live !== box) live.dispatchEvent(new Event('sg-redraw'));
    else { mark(); draw(); }
  }
  box.addEventListener('sg-redraw', () => { mark(); draw(); });
  mark();
  draw();

  function use(picks) {
    const have = hooks.read();
    const s = { filled: {}, undo: { values: {}, tags: [...hooks.getTags()] } };
    for (const [f, v] of Object.entries(picks.fields)) {
      s.undo.values[f] = have[FIELD[f]] || '';
      s.filled[f] = v;
    }
    const added = addTags(picks.tags);
    const parts = [...Object.keys(s.filled), ...(added.length ? [added.length === 1 ? '1 tag' : `${added.length} tags`] : [])];
    if (!parts.length) return;
    s.note = `Used ideas for ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.`;
    state.set(key, s);
    // Topic last: picking a topic can redraw the whole card.
    for (const f of ['title', 'caption', 'topic']) if (f in s.filled) put(f, s.filled[f]);
    refresh();
  }

  // ---- the sheet
  spark?.addEventListener('click', async () => {
    const have = hooks.read();
    const sheet = openSheet('<p class="sg-wait">✨ Looking at the picture…</p>');
    let r;
    try {
      r = await api('/api/curator/suggest', { method: 'POST', body: { image: have.image, title: have.title, description: have.description } });
      if (r.image) hooks.setImage?.(r.image);
    } catch (err) {
      sheet.body(`<p class="sg-note">${esc(err.message)}</p><div class="sg-btns"><button type="button" class="btn btn-gray" data-close>OK</button></div>`);
      return;
    }
    if (r.ok === false) {
      sheet.body(`<div class="sg-warn"><b>Take a closer look at this picture.</b><p>${esc(r.concern)}</p><p class="ad-small">No ideas for this one. If it’s fine for kids, you can still add it with your own words.</p></div><div class="sg-btns"><button type="button" class="btn btn-gray" data-close>OK</button></div>`);
      return;
    }
    const now = hooks.read();
    const topic = r.topic && (hooks.topics?.() || []).includes(r.topic) ? r.topic : '';
    const ideas = { title: r.title, caption: r.caption, topic };
    const rows = [];
    const on = {};
    for (const f of ['title', 'caption', 'topic']) {
      const v = ideas[f];
      const cur = now[FIELD[f]] || '';
      if (!v || cur === v) continue;
      const mine = f === 'title' ? !madeUp(cur) : !!String(cur).trim();
      on[f] = !mine;
      rows.push(`<button type="button" class="sg-opt" data-pick="${f}" aria-pressed="${on[f]}"><span class="sg-box" aria-hidden="true"></span><span class="sg-k">${NAMES[f]}</span><span class="sg-v">${esc(v)}${mine ? '<small>Replaces what’s there now</small>' : ''}</span></button>`);
    }
    const tagIdeas = r.tags.map((t) => t.tag).filter((t) => !hooks.getTags().includes(t));
    const tagOn = new Set(tagIdeas);
    if (tagIdeas.length) {
      rows.push(`<div class="sg-opt sg-opt-tags"><span class="sg-k">Tags</span><span class="sg-chips">${tagIdeas.map((t) => `<button type="button" class="sg-chip" data-tag="${esc(t)}" aria-pressed="true">${esc(t)}</button>`).join('')}</span></div>`);
    }
    const left = r.left?.length ? `<p class="ad-small">An idea for the ${esc(r.left.join(' and '))} was left out because it used words Mosaic doesn’t allow.</p>` : '';
    const note = r.note || (r.off ? 'Title and caption ideas need the picture helper, which isn’t switched on. These tag ideas come from the words on the tile.' : '');
    if (!rows.length) {
      sheet.body(`<p class="sg-note">${esc(note || 'No new ideas for this one. It already has what the helper would suggest.')}</p>${left}<div class="sg-btns"><button type="button" class="btn btn-gray" data-close>OK</button></div>`);
      return;
    }
    sheet.body(`
      ${rows.join('')}
      ${note ? `<p class="sg-note">${esc(note)}</p>` : ''}${left}
      <div class="sg-btns"><button type="button" class="btn btn-gray" data-close>Not now</button><button type="button" class="btn btn-red sg-use">Use these</button></div>`);
    const useBtn = sheet.el.querySelector('.sg-use');
    const count = () => {
      const n = Object.values(on).filter(Boolean).length + tagOn.size;
      useBtn.disabled = !n;
      useBtn.textContent = n ? 'Use these' : 'Nothing ticked';
    };
    sheet.el.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      on[b.dataset.pick] = !on[b.dataset.pick];
      b.setAttribute('aria-pressed', String(on[b.dataset.pick]));
      count();
    }));
    sheet.el.querySelectorAll('[data-tag]').forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.tag;
      if (tagOn.has(t)) tagOn.delete(t); else tagOn.add(t);
      b.setAttribute('aria-pressed', String(tagOn.has(t)));
      count();
    }));
    count();
    useBtn.addEventListener('click', () => {
      sheet.close();
      use({ fields: Object.fromEntries(Object.entries(ideas).filter(([f]) => on[f])), tags: tagIdeas.filter((t) => tagOn.has(t)) });
    });
  });
}

// A bottom sheet over everything (also over the Edit tile dialog).
function openSheet(html) {
  document.querySelector('.sg-sheet-host')?.remove();
  const host = document.createElement('div');
  host.className = 'sg-sheet-host';
  host.innerHTML = `<div class="sg-dim" data-close></div><div class="sg-sheet" role="dialog" aria-modal="true" aria-label="Ideas for this picture"><div class="sg-grab" aria-hidden="true"></div><h3>✨ Ideas for this picture</h3><div class="sg-sheet-b"></div></div>`;
  document.body.append(host);
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { host.remove(); document.removeEventListener('keydown', onKey); };
  document.addEventListener('keydown', onKey);
  const b = host.querySelector('.sg-sheet-b');
  const body = (h) => {
    b.innerHTML = h;
    host.querySelectorAll('[data-close]').forEach((x) => x.addEventListener('click', close));
  };
  body(html);
  requestAnimationFrame(() => host.classList.add('is-open'));
  return { el: host, body, close };
}
