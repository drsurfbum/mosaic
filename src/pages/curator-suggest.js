// Caption and tag ideas on a curator's tile card (Add tiles, Import inbox, Edit tile).
// "Suggest" asks the server for a title, caption, topic and tags from the picture and any
// words with it. Nothing changes until the curator taps an idea; then it lands in the normal
// field, where they can still edit it. Tags are edited here as tappable chips.
import { api } from '../api.js';
import { esc } from '../ui.js';

const results = new Map(); // card key -> last ideas (kept so a redraw doesn't lose them)
const norm = (t) => String(t || '').toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}&' -]+/gu, ' ').replace(/\s+/g, ' ').trim();

export function forgetSuggestion(key) { results.delete(key); }

// The tags field and the Suggest button. `enabled` is whether the picture helper is on.
export function suggestBlock(key, tags = [], { enabled = true } = {}) {
  return `
  <div class="sg" data-sg="${esc(key)}">
    <div class="ad-field"><span>Tags <small class="ad-small">help kids find it</small></span>
      <div class="sg-tags">${tagChips(tags)}<input class="sg-tag-in" maxlength="30" placeholder="${tags.length ? 'Add a tag' : 'Add tags, like slime or ocean'}" aria-label="Add a tag" enterkeyhint="done"></div>
    </div>
    <button type="button" class="btn btn-gray sg-go">${enabled ? '✨ Suggest a caption and tags' : '✨ Suggest tags'}</button>
    <div class="sg-out" aria-live="polite"></div>
  </div>`;
}

const tagChips = (tags) => tags.map((t) => `<span class="sg-tag">${esc(t)}<button type="button" data-untag="${esc(t)}" aria-label="Remove tag ${esc(t)}">✕</button></span>`).join('');

// scope: the element holding suggestBlock(). hooks:
//   read()            -> { image, title, description, category } as the card has them now
//   apply(field, v)   -> put a title / caption / topic idea into the card's own field
//   getTags(), setTags(list)
//   setImage(url)     -> the server stored a web picture while looking; use the stored copy
//   topics            -> the topic names Mosaic has (to show a topic idea only when it's real)
export function bindSuggest(scope, hooks) {
  const box = scope.querySelector('[data-sg]');
  if (!box) return;
  const key = box.dataset.sg;
  const wrap = box.querySelector('.sg-tags');
  const input = box.querySelector('.sg-tag-in');
  const out = box.querySelector('.sg-out');
  const go = box.querySelector('.sg-go');

  const drawTags = () => {
    wrap.querySelectorAll('.sg-tag').forEach((x) => x.remove());
    input.insertAdjacentHTML('beforebegin', tagChips(hooks.getTags()));
    input.placeholder = hooks.getTags().length ? 'Add a tag' : 'Add tags, like slime or ocean';
    wrap.querySelectorAll('[data-untag]').forEach((b) => b.addEventListener('click', () => {
      hooks.setTags(hooks.getTags().filter((t) => t !== b.dataset.untag));
      drawTags();
      drawIdeas();
    }));
  };
  const addTags = (list) => {
    const now = hooks.getTags();
    const next = [...now];
    for (const raw of list) { const t = norm(raw); if (t && t.length <= 30 && !next.includes(t) && next.length < 12) next.push(t); }
    if (next.length !== now.length) { hooks.setTags(next); drawTags(); }
  };
  const takeInput = () => {
    const parts = input.value.split(',');
    const last = input.value.endsWith(',') ? '' : parts.pop();
    addTags(input.value.endsWith(',') ? parts : parts.concat(last));
    input.value = '';
    drawIdeas();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); takeInput(); } });
  input.addEventListener('input', () => { if (input.value.includes(',')) takeInput(); });
  input.addEventListener('blur', () => { if (input.value.trim()) takeInput(); });
  drawTags();

  function drawIdeas() {
    const r = results.get(key);
    if (!r) { out.innerHTML = ''; return; }
    if (r.error) { out.innerHTML = `<p class="sg-note">${esc(r.error)}</p>`; return; }
    if (r.ok === false) {
      out.innerHTML = `<div class="sg-box sg-warn"><b>Take a closer look at this picture.</b><p>${esc(r.concern)}</p><p class="ad-small">The idea helper didn’t suggest words for it. If it’s fine for kids, you can still add it yourself.</p><button type="button" class="ad-link" data-sg-x>OK</button></div>`;
      out.querySelector('[data-sg-x]').addEventListener('click', () => { results.delete(key); drawIdeas(); });
      return;
    }
    const used = r.used || (r.used = {});
    const have = hooks.read();
    const topic = r.topic && (hooks.topics?.() || []).includes(r.topic) ? r.topic : '';
    const row = (field, label, v) => (v ? `
      <div class="sg-row"><span class="sg-k">${label}</span><span class="sg-v">${esc(v)}</span>
        ${used[field] || have[field === 'caption' ? 'description' : field === 'topic' ? 'category' : field] === v
          ? '<span class="sg-used">✓ Used</span>'
          : `<button type="button" class="btn btn-gray sg-use" data-use="${field}">Use</button>`}</div>` : '');
    const tags = hooks.getTags();
    const newTags = r.tags.filter((t) => !tags.includes(t.tag));
    const anyLeft = (r.title && !used.title) || (r.caption && !used.caption) || (topic && !used.topic) || newTags.length;
    out.innerHTML = `
      <div class="sg-box">
        <p class="sg-head">${r.ai ? 'Ideas for this picture. Tap one to use it, then change anything you like.' : r.off ? 'Tag ideas from the words on this tile. (Caption ideas need the picture helper, which isn’t switched on.)' : 'Tag ideas from the words on this tile.'}</p>
        ${row('title', 'Title', r.title)}${row('caption', 'Caption', r.caption)}${row('topic', 'Topic', topic)}
        ${r.tags.length ? `<div class="sg-row sg-row-tags"><span class="sg-k">Tags</span><span class="sg-chips">${r.tags.map((t) => (tags.includes(t.tag)
          ? `<span class="sg-chip is-on">✓ ${esc(t.tag)}</span>`
          : `<button type="button" class="sg-chip" data-addtag="${esc(t.tag)}">+ ${esc(t.tag)}${t.known ? '' : ' <small>new</small>'}</button>`)).join('')}</span></div>` : '<p class="ad-small">No tag ideas this time. Type your own above.</p>'}
        ${r.note ? `<p class="sg-note">${esc(r.note)}</p>` : ''}
        ${r.left?.length ? `<p class="ad-small">An idea for the ${esc(r.left.join(' and '))} was left out because it used words Mosaic doesn’t allow.</p>` : ''}
        <div class="sg-actions">${anyLeft ? '<button type="button" class="btn btn-red sg-all">Use all</button>' : ''}<button type="button" class="ad-link" data-sg-x>Hide ideas</button></div>
      </div>`;
    const use = (field) => {
      if (field === 'title') hooks.apply('title', r.title);
      if (field === 'caption') hooks.apply('caption', r.caption);
      if (field === 'topic') hooks.apply('topic', topic);
      used[field] = true;
    };
    out.querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => { use(b.dataset.use); drawIdeas(); }));
    out.querySelectorAll('[data-addtag]').forEach((b) => b.addEventListener('click', () => { addTags([b.dataset.addtag]); drawIdeas(); }));
    out.querySelector('.sg-all')?.addEventListener('click', () => {
      addTags(r.tags.map((t) => t.tag));
      for (const f of ['title', 'caption']) if (r[f] && !used[f]) use(f);
      // Topic last: picking a topic can redraw the whole card.
      if (topic && !used.topic) use('topic');
      drawIdeas();
    });
    out.querySelector('[data-sg-x]').addEventListener('click', () => { results.delete(key); drawIdeas(); });
  }

  go.addEventListener('click', async () => {
    const have = hooks.read();
    go.disabled = true;
    const label = go.textContent;
    go.textContent = 'Looking at the picture…';
    out.innerHTML = '';
    try {
      const r = await api('/api/curator/suggest', { method: 'POST', body: { image: have.image, title: have.title, description: have.description } });
      if (r.image) hooks.setImage?.(r.image);
      results.set(key, r);
    } catch (err) {
      results.set(key, { error: err.message });
    }
    go.disabled = false;
    go.textContent = label;
    if (box.isConnected) drawIdeas();
    else document.querySelector(`[data-sg="${CSS.escape(key)}"]`)?.dispatchEvent(new Event('sg-redraw'));
  });
  box.addEventListener('sg-redraw', drawIdeas);
  drawIdeas();
}
