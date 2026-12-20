// "Import inbox" tab on the curator page. Pictures come in from a Pinterest board's public
// feed, the "Add to Mosaic" browser button, picture files or picture addresses. They wait
// here until a curator approves them; nothing reaches kids before that.
import { api } from '../api.js';
import { suggestBlock, sparkButton, bindSuggest, forgetSuggestion } from './curator-suggest.js';
import { esc } from '../ui.js';
import { bookmarkletCode, MAX_COLLECT } from './collect-button.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const COLLECT_KEY = 'mosaic.collect.v1';

let state = { status: 'waiting', items: [], counts: {}, imports: [], screening: false, loaded: false };
let selected = new Set();
let edits = {};
let message = null; // { kind, text }
let barMessage = null; // { kind, text }: what Approve/Skip said, shown in the bar the curator is looking at
let needs = {}; // id -> ['title' | 'topic']: chosen pictures that can't be approved yet
let overriding = null; // the held picture whose "Why is it OK?" choices are open
// Quick reasons for approving a picture the check held back. One tap approves it.
const WHY = ['It’s fine for kids', 'The check misread it'];
// Reasons already given for held pictures that still need a title or topic, so pressing
// Approve once those are filled in finishes the job.
let pendingWhy = {};
// The bar's choices. Kept here because the page redraws each time a picture is ticked, and the
// dropdowns used to jump back to "No board" / "Keep each one's topic" when it did.
let bar = { topic: '', boardId: '', newBoard: '' };
let collected = readCollected();
// A Pinterest username's public boards, once looked up: { user, boards: [{ id, name, path, pins, cover, pick }] }
let pinUser = null;
let pinName = '';
let pollTimer = null;

// The browser button opens /curator/#collect=<data>. Keep it until it's sent or dismissed.
function readCollected() {
  try {
    const m = /^#collect=(.+)$/.exec(location.hash);
    if (m) {
      const data = JSON.parse(decodeURIComponent(m[1]));
      history.replaceState(null, '', location.pathname);
      try { sessionStorage.setItem(COLLECT_KEY, JSON.stringify(data)); } catch { /* fine */ }
      return clean(data);
    }
    return clean(JSON.parse(sessionStorage.getItem(COLLECT_KEY) || 'null'));
  } catch { return null; }
}
function clean(d) {
  if (!d || !Array.isArray(d.items)) return null;
  const items = d.items.filter((x) => x && /^https?:\/\//.test(x.image)).slice(0, MAX_COLLECT).map((x) => ({ image: String(x.image), title: String(x.title || '').slice(0, 200), source: /^https:\/\/[^\s]+$/.test(x.source || '') ? String(x.source).slice(0, 500) : '', video: typeof x.video === 'string' && /^https:\/\/[^\s]+\.mp4(\?[^\s]*)?$/i.test(x.video) ? x.video.slice(0, 2000) : !!x.video, pick: true }));
  return items.length ? { page: String(d.page || ''), pageTitle: String(d.pageTitle || '').slice(0, 200), items } : null;
}
function dropCollected() {
  collected = null;
  try { sessionStorage.removeItem(COLLECT_KEY); } catch { /* fine */ }
}
export const hasCollected = () => !!collected;
// Safari on a Mac (not Chrome, Edge or Firefox, which also say "Safari" in their user agent).
const isSafari = () => /Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|FxiOS|Edg\//.test(navigator.userAgent);

// A bookmark whose address is a small script (collect-button.js). On any web page it scrolls
// through the page, gathers the pictures that are big enough to be tiles and opens them on this
// page, where nothing is sent until the curator chooses.
export function bookmarklet() {
  return `javascript:${encodeURIComponent(bookmarkletCode(location.origin))}`;
}

function screenBadge(it) {
  if (it.wordReasons.length || (it.screen.state === 'done' && !it.screen.ok)) {
    const reasons = [...it.wordReasons, ...(it.screen.reasons || [])];
    const by = it.wordReasons.length && it.pictureHeld ? 'the word filter and the picture check' : it.pictureHeld ? 'the picture check' : 'the word filter';
    const fix = it.status === 'waiting' && it.wordReasons.length ? ' Change the words above, or if it’s fine as it is, press Approve anyway.' : '';
    return `<p class="cu-why"><b>Held back by ${by}.</b> ${reasons.map(esc).join(' ')}${fix}</p>`;
  }
  if (it.screen.state === 'pending') return '<p class="ib-badge">Checking the picture…</p>';
  if (it.screen.state === 'done') return '<p class="ib-badge ib-ok">Picture checked</p>';
  if (it.screen.state === 'error') return '<p class="ib-badge ib-warn">The picture check didn’t work. Look closely.</p>';
  return '';
}

const NEED_TEXT = { title: 'Add a title', topic: 'Choose a topic' };

// A trusted person can overrule the picture check or the word filter: look, then say why it's fine.
function overrideBox(it) {
  if (it.status !== 'waiting' || !it.held) return '';
  const id = esc(it.id);
  if (pendingWhy[it.id]) return `<p class="ib-badge ib-ok">Approving anyway: “${esc(pendingWhy[it.id])}”. Press Approve once it has a title and topic.</p>`;
  if (overriding !== it.id) return `<button class="btn ib-anyway" data-anyway="${id}">Approve anyway</button>`;
  return `
  <div class="ib-why" role="group" aria-label="Why is it OK?">
    <b>You looked, and it’s OK? Tap why:</b>
    <div class="ib-why-chips">${WHY.map((w) => `<button class="ib-why-chip" data-why="${esc(w)}" data-for="${id}">${esc(w)}</button>`).join('')}</div>
    <form class="ib-why-own" data-for="${id}"><input class="field" maxlength="300" placeholder="Or type why" aria-label="Why it’s OK"><button class="btn btn-gray" type="submit">Approve</button></form>
    <button class="ad-link ib-why-x" data-anyway-cancel>Cancel</button>
    <p class="ad-small">Your name and reason are saved in the activity log the admin sees.</p>
  </div>`;
}
const overruled = (it) => (it.override ? `<p class="ib-badge ib-ok">Approved anyway by ${esc(it.override.name)}: “${esc(it.override.why)}”</p>` : '');

function card(it, ctx) {
  const e = edits[it.id] || {};
  const waiting = it.status === 'waiting';
  const need = selected.has(it.id) ? needs[it.id] || [] : [];
  return `
  <article class="cu-draft ib-card ${it.held ? 'is-bad' : ''} ${selected.has(it.id) ? 'is-picked' : ''} ${need.length ? 'is-needs' : ''}" data-id="${esc(it.id)}">
    <label class="ib-pick">
      <div class="cu-draft-img"><img src="${esc(it.image)}" alt="" loading="lazy">${it.video || it.videoPin ? `<span class="cu-badge">▶ Video${waiting ? ' · admin watches first' : ''}</span>` : ''}</div>
      ${waiting ? `<input type="checkbox" class="ib-check" data-pick="${esc(it.id)}" ${selected.has(it.id) ? 'checked' : ''} aria-label="Choose ${esc(it.title || 'this picture')}">` : ''}
    </label>
    ${waiting ? sparkButton(`i${it.id}`, { enabled: ctx.suggestOn?.() }) : ''}
    <div class="cu-draft-b">
      ${need.length ? `<p class="ib-need" role="alert">${need.map((n) => NEED_TEXT[n]).join(' and ')} to approve this one.</p>` : ''}
      ${waiting
        ? `<label class="ad-field"><span>Title</span><input class="field" data-title="${esc(it.id)}" value="${esc(e.title ?? it.title)}" maxlength="200" placeholder="Give it a short title"></label>
           <label class="ad-field"><span>Caption</span><textarea class="field ib-desc" data-desc="${esc(it.id)}" rows="2" maxlength="2000" placeholder="Optional words under the picture">${esc(e.description ?? it.description ?? '')}</textarea></label>
           <label class="ad-field"><span>Topic</span><select class="field" data-topic="${esc(it.id)}">${ctx.topicOptions(e.topic ?? it.topic)}</select></label>
           ${suggestBlock(`i${it.id}`, e.tags ?? it.tags ?? [])}`
        : `<b>${esc(it.title)}</b>${it.description ? `<span class="ad-small ib-cap">${esc(it.description)}</span>` : ''}<span class="ad-small">${esc(it.topic || '')}</span>`}
      ${screenBadge(it)}
      ${overrideBox(it)}${overruled(it)}
      <p class="ad-small">From ${it.source ? `<a class="ad-link" href="${esc(it.source)}" target="_blank" rel="noopener noreferrer">${esc(it.sourceName || 'the web')}</a>` : esc(it.sourceName || 'an upload')}</p>
    </div>
  </article>`;
}

export function inboxView(ctx) {
  const c = state.counts;
  const chips = [['waiting', `Waiting (${c.waiting ?? 0})`], ...(c.held || state.status === 'held' ? [['held', `Held back (${c.held ?? 0})`]] : []), ['approved', 'Approved'], ['skipped', 'Skipped']];
  const shown = state.items;
  const nSel = [...selected].filter((id) => shown.some((x) => x.id === id)).length;
  const hasBar = (state.status === 'waiting' || state.status === 'held') && shown.length > 0;
  const notice = (m) => (m ? `<div class="cu-notice cu-${m.kind}" role="status">${esc(m.text)}</div>` : '');
  return `
  ${notice(message)}
  ${collected ? `
  <section class="ad-card ib-collect">
    <h3>From the Add to Mosaic button</h3>
    <p class="ad-small">${plural(collected.items.length, 'picture')} from <b>${esc(collected.pageTitle || collected.page)}</b>. Untick any you don’t want, then send the rest to the inbox. Nothing is added to Mosaic yet.</p>
    <div class="ib-mini">${collected.items.map((x, i) => `
      <label class="ib-mini-i ${x.pick ? 'is-picked' : ''}"><img src="${esc(x.image)}" alt="" referrerpolicy="no-referrer" loading="lazy"><input type="checkbox" data-cpick="${i}" ${x.pick ? 'checked' : ''} aria-label="Choose picture ${i + 1}"></label>`).join('')}</div>
    <div class="ad-bar" style="margin-top:12px">
      <button class="btn btn-red" data-act="collect-send">Send ${collected.items.filter((x) => x.pick).length} to the inbox</button>
      <button class="btn btn-gray" data-act="collect-all">${collected.items.every((x) => x.pick) ? 'Untick all' : 'Tick all'}</button>
      <button class="btn btn-gray" data-act="collect-drop">Dismiss</button>
    </div>
  </section>` : ''}
  ${pinUser ? `
  <section class="ad-card ib-collect">
    <h3>Pinterest boards from ${esc(pinUser.user)}</h3>
    ${pinUser.boards.length ? `
    <p class="ad-small">Untick any you don’t want. Every pin goes to the inbox to be checked, and nothing is added to Mosaic until you approve it. Pins already on Mosaic are skipped.</p>
    <div class="ib-boards">${pinUser.boards.map((b, i) => `
      <label class="ib-board ${b.pick ? 'is-picked' : ''}">
        <input type="checkbox" data-bpick="${i}" ${b.pick ? 'checked' : ''}>
        ${b.cover ? `<img src="${esc(b.cover)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : '<span class="ib-board-blank"></span>'}
        <span><b>${esc(b.name)}</b><span class="ad-small">${plural(b.pins, 'pin')}</span></span>
      </label>`).join('')}</div>
    <div class="ad-bar" style="margin-top:12px">
      <button class="btn btn-red" data-act="boards-import" ${pinUser.boards.some((b) => b.pick) ? '' : 'disabled'}>Import ${plural(pinUser.boards.filter((b) => b.pick).length, 'board')}</button>
      <button class="btn btn-gray" data-act="boards-all">${pinUser.boards.every((b) => b.pick) ? 'Untick all' : 'Tick all'}</button>
      <button class="btn btn-gray" data-act="boards-drop">Close</button>
    </div>` : `<p class="ad-small">${esc(pinUser.user)} has no public boards.</p><button class="btn btn-gray" data-act="boards-drop">Close</button>`}
  </section>` : ''}
  <section class="ad-card">
    <h3>Bring pictures in</h3>
    <p class="ad-small">Pictures you bring in wait here until you approve them. Each one is copied onto Mosaic, and the word filter reads its title.${state.screening ? ' The picture check also looks at the picture itself.' : ''}</p>
    <div class="ib-sources">
      <form class="ib-src" id="ib-feed">
        <b>A Pinterest board or pin</b>
        <p class="ad-small">In the Pinterest app, open a public board (or one of its sections, or a single pin), press Share, then Copy link, and paste it here. On a computer you can paste the address from the top of the browser instead. A board comes in whole (up to 1,000 pins). Video pins bring their video.</p>
        <input class="field" id="ib-feed-url" type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://pin.it/… or a board or pin address" required>
        <button class="btn btn-red" type="submit">Import</button>
      </form>
      <form class="ib-src" id="ib-user">
        <b>Whole boards from a Pinterest username</b>
        <p class="ad-small">Type the name after pinterest.com/ to see that person’s public boards, then import whole boards at once. Secret boards don’t show.</p>
        <input class="field" id="ib-user-name" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Pinterest username" value="${esc(pinName)}" required>
        <button class="btn btn-red" type="submit">Find boards</button>
      </form>
      <div class="ib-src">
        <b>Any website: the Add to Mosaic button</b>
        <p class="ad-small">A button for your browser’s bookmarks. On a Pinterest board, press it and it reads the whole board (up to 1,000 pins, sections and videos too) from your own browser. On a craft blog, a Cosmos collection or any other site, it scrolls through the page and picks up every picture. If you already had the button, add the new one again.</p>
        <div class="ib-touch-only">
          <ol class="ad-small ib-steps">
            <li>Press <button class="btn btn-gray btn-sm" type="button" data-act="bm-copy">Copy the button</button>.</li>
            <li>In Safari, press Share (the square with the arrow), then <b>Add Bookmark</b>, choose <b>Favorites</b> and Save.</li>
            <li>Open Bookmarks (the book icon), press <b>Edit</b>, tap that bookmark, name it <b>Add to Mosaic</b>, then clear its address and paste.</li>
            <li>On a Pinterest board in Safari (not the Pinterest app), tap the address bar and choose <b>Add to Mosaic</b> from Favorites.</li>
          </ol>
        </div>
        <div class="ib-desk-only">
        <p class="ad-small">Drag this button to your browser’s bookmarks bar.</p>
        <a class="btn btn-gray ib-bm" href="${esc(bookmarklet())}" data-act="bm-help">＋ Add to Mosaic</a>
        <div class="ib-safari" ${isSafari() ? '' : 'hidden'}>
          <p class="ad-small"><b>In Safari:</b></p>
          <ol class="ad-small ib-steps">
            <li>Press <kbd>⇧</kbd> <kbd>⌘</kbd> <kbd>B</kbd> to show the Favorites bar.</li>
            <li>Drag the button above into that bar.</li>
          </ol>
          <details><summary class="ad-small">Didn’t stick?</summary>
            <p class="ad-small">Press <button class="btn btn-gray btn-sm" type="button" data-act="bm-copy">Copy the button</button>, bookmark this page with <kbd>⌘</kbd> <kbd>D</kbd> into Favorites, then right-click that bookmark in the Favorites bar, choose <b>Edit Address</b>, and paste.</p>
          </details>
        </div>
        </div>
      </div>
      <div class="ib-src">
        <b>Picture files</b>
        <p class="ad-small">Photos are shrunk and their hidden location data removed before they’re saved.</p>
        <label class="btn btn-gray">Choose pictures…<input type="file" id="ib-files" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden></label>
        <details><summary class="ad-small">Or paste picture addresses</summary>
          <textarea class="field" id="ib-urls" rows="4" placeholder="One picture address per line"></textarea>
          <button class="btn btn-gray" data-act="urls" style="margin-top:8px">Copy these pictures</button>
        </details>
      </div>
    </div>
    <p class="ad-small" id="ib-progress" role="status"></p>
  </section>

  <div class="cu-chips ib-tabs" role="tablist">${chips.map(([k, l]) => `<button class="cu-chip ${state.status === k ? 'is-on' : ''}" role="tab" aria-selected="${state.status === k}" data-status="${k}">${l}</button>`).join('')}
    ${c.held && state.status !== 'held' ? `<span class="ad-small ib-heldnote">${plural(c.held, 'picture')} held back. If one is fine, press Approve anyway on it.</span>` : ''}
  </div>

  ${hasBar ? '' : notice(barMessage)}
  ${hasBar ? `
  <div class="cu-batch-bar ib-bar">
    <label class="ib-all"><input type="checkbox" id="ib-all" ${nSel && shown.some((x) => !x.held) && nSel >= shown.filter((x) => !x.held).length ? 'checked' : ''}> Select all</label>
    <label class="ad-field"><span>Topic for chosen (optional)</span><select class="field" id="ib-topic">${ctx.topicOptions(bar.topic, { blank: 'Keep each one’s topic' })}</select></label>
    <label class="ad-field"><span>Add to board</span><select class="field" id="ib-board">${ctx.boardOptions(bar.newBoard ? '' : bar.boardId)}${bar.newBoard ? `<option value="__named" selected>New: ${esc(bar.newBoard)}</option>` : ''}<option value="__new">＋ New board…</option></select></label>
    <button class="btn btn-red" data-act="approve" ${nSel ? '' : 'disabled'}>Approve ${nSel || ''}</button>
    <button class="btn btn-gray" data-act="skip" ${nSel ? '' : 'disabled'}>Skip ${nSel || ''}</button>
    ${barMessage ? `<div class="ib-bar-msg cu-${barMessage.kind}" role="status"><span>${esc(barMessage.text)}</span>${Object.keys(needs).some((id) => selected.has(id)) ? '<button class="ib-showme" data-act="show-need">Show me</button>' : ''}<button class="ib-bar-x" data-act="bar-x" aria-label="Close">×</button></div>` : ''}
  </div>` : ''}

  <div class="cu-drafts ib-grid">${state.loaded ? (shown.map((it) => card(it, ctx)).join('') || `<p class="ad-empty cu-span">${state.status === 'waiting' ? 'Nothing waiting. Bring some pictures in above.' : state.status === 'held' ? 'Nothing held back.' : 'Nothing here yet.'}</p>`) : '<p class="ad-empty cu-span">Loading…</p>'}</div>

  ${state.imports.length ? `<section class="ad-card" style="margin-top:24px"><h3>Recent imports</h3><ul class="ad-log">${state.imports.slice(0, 10).map((i) => `<li>${esc(new Date(i.at).toLocaleString())} · <b>${esc(i.label)}</b> by ${esc(i.name)}: ${plural(i.added, 'new picture')}${i.duplicates ? `, ${i.duplicates} already on Mosaic` : ''}${i.failed ? `, ${i.failed} couldn’t be copied` : ''}${i.held ? `, ${i.held} held back` : ''}</li>`).join('')}</ul></section>` : ''}`;
}

async function load(ctx) {
  try {
    const r = await api(`/api/curator/inbox?status=${state.status}`);
    state = { ...state, ...r, loaded: true };
    const ids = new Set(r.items.map((x) => x.id));
    selected = new Set([...selected].filter((id) => ids.has(id)));
  } catch (err) {
    message = { kind: 'bad', text: err.message };
  }
  ctx.rerender();
  clearTimeout(pollTimer);
  // While pictures are being checked, look again shortly.
  if (state.items.some((x) => x.screen.state === 'pending')) pollTimer = setTimeout(() => { if (ctx.isActive()) load(ctx); }, 4000);
}

// Video pins wait for the admin to watch them; the rest go live at once.
function approvedText(r) {
  const v = r.videos || 0;
  const live = r.approved - v;
  const parts = [];
  if (live) parts.push(`${plural(live, 'tile')} added to Mosaic. Kids can see ${live === 1 ? 'it' : 'them'} now.`);
  if (v) parts.push(`${plural(v, 'video tile')} went to the admin to watch with the sound on before kids can see ${v === 1 ? 'it' : 'them'}.`);
  return parts.join(' ') || `${plural(r.approved, 'tile')} added to Mosaic.`;
}

function summary(r) {
  const i = r.import;
  const parts = [i.added ? `${plural(i.added, 'new picture')} from ${i.label} ${i.added === 1 ? 'is' : 'are'} waiting below` : `Nothing new from ${i.label}`];
  if (r.partial) parts.push('Pinterest only let Mosaic’s server see the newest 25 pins. For the whole board, open it on Pinterest and press the Add to Mosaic button there');
  if (i.duplicates) parts.push(`${i.duplicates} ${i.duplicates === 1 ? 'was' : 'were'} already on Mosaic`);
  if (i.failed) parts.push(`${i.failed} couldn’t be copied`);
  if (i.held) parts.push(`${i.held} ${i.held === 1 ? 'was' : 'were'} held back by the word filter`);
  return `${parts.join('; ')}.`;
}

export function bindInbox(ctx) {
  const root = document.getElementById('cu-main');
  if (!state.loaded) load(ctx);
  const progress = document.getElementById('ib-progress');
  const busy = (text) => { if (progress) progress.textContent = text; root.querySelectorAll('button').forEach((b) => { b.disabled = !!text; }); };
  async function run(text, fn, inBar = false) {
    busy(text);
    message = null;
    barMessage = null;
    needs = {};
    try { await fn(); } catch (err) { if (inBar) barMessage = { kind: 'bad', text: err.message }; else message = { kind: 'bad', text: err.message }; }
    busy('');
    // Bringing pictures in shows the waiting list; approving keeps the "Held back" list open.
    if (!(inBar && state.status === 'held')) state.status = 'waiting';
    await load(ctx);
  }

  document.getElementById('ib-feed').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = document.getElementById('ib-feed-url').value.trim();
    run('Reading Pinterest and copying the pictures. A big board can take a few minutes…', async () => {
      const r = await api('/api/curator/inbox/feed', { method: 'POST', body: { url } });
      message = { kind: 'good', text: summary(r) };
    });
  });

  document.getElementById('ib-user').addEventListener('submit', (e) => {
    e.preventDefault();
    pinName = document.getElementById('ib-user-name').value.trim();
    run('Looking up that person’s boards…', async () => {
      const r = await api(`/api/curator/inbox/pinterest-user?name=${encodeURIComponent(pinName)}`);
      pinUser = { user: r.user, boards: r.boards.map((b) => ({ ...b, pick: true })) };
    });
  });
  if (pinUser) {
    root.querySelectorAll('[data-bpick]').forEach((b) => b.addEventListener('change', () => { pinUser.boards[Number(b.dataset.bpick)].pick = b.checked; ctx.rerender(); }));
    root.querySelector('[data-act="boards-all"]')?.addEventListener('click', () => { const on = !pinUser.boards.every((b) => b.pick); pinUser.boards.forEach((b) => { b.pick = on; }); ctx.rerender(); });
    root.querySelectorAll('[data-act="boards-drop"]').forEach((x) => x.addEventListener('click', () => { pinUser = null; ctx.rerender(); }));
    root.querySelector('[data-act="boards-import"]')?.addEventListener('click', () => {
      const picked = pinUser.boards.filter((b) => b.pick);
      run('Reading the boards…', async () => {
        const done = [];
        const problems = [];
        let added = 0;
        let dupes = 0;
        for (const [i, b] of picked.entries()) {
          if (progress) progress.textContent = `Board ${i + 1} of ${picked.length}: copying ${plural(b.pins, 'pin')} from “${b.name}”. Big boards take a few minutes, so keep this page open…`;
          try {
            const r = await api('/api/curator/inbox/pinterest-board', { method: 'POST', body: { id: b.id, path: b.path, name: b.name } });
            added += r.import.added;
            dupes += r.import.duplicates;
            done.push(b);
          } catch (err) { problems.push(`${b.name}: ${err.message}`); }
        }
        pinUser.boards = pinUser.boards.filter((b) => !done.includes(b));
        if (!pinUser.boards.length || !problems.length) pinUser = null;
        const parts = [`${plural(added, 'new picture')} from ${plural(done.length, 'board')} ${added === 1 ? 'is' : 'are'} waiting below`];
        if (dupes) parts.push(`${dupes} ${dupes === 1 ? 'was' : 'were'} already on Mosaic`);
        if (problems.length) parts.push(`these didn’t work: ${problems.join('; ')}`);
        message = { kind: problems.length && !done.length ? 'bad' : 'good', text: `${parts.join('; ')}.` };
      });
    });
  }

  root.querySelector('[data-act="bm-help"]').addEventListener('click', (e) => {
    e.preventDefault();
    message = { kind: 'good', text: isSafari()
      ? 'Pressing it here does nothing. Press ⇧⌘B to show the Favorites bar, then drag the button into it.'
      : 'Drag the “Add to Mosaic” button up to your bookmarks bar (pressing it here does nothing).' };
    ctx.rerender();
  });
  root.querySelectorAll('[data-act="bm-copy"]').forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault();
    const code = bookmarklet();
    let ok = false;
    try { await navigator.clipboard.writeText(code); ok = true; } catch {
      const t = document.createElement('textarea');
      t.value = code; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch { /* fine */ }
      t.remove();
    }
    const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
    message = ok
      ? { kind: 'good', text: touch ? 'Copied. Now add a bookmark to Favorites, edit it, and paste this as its address (steps 2 and 3).' : 'Copied. Now bookmark this page into Favorites, right-click the bookmark, choose Edit Address, and paste.' }
      : { kind: 'bad', text: 'Your browser wouldn’t copy it. Try again, or set it up on a computer.' };
    ctx.rerender();
  }));

  document.getElementById('ib-files').addEventListener('change', (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    run('', async () => {
      const items = [];
      const failed = [];
      for (let n = 0; n < files.length; n++) {
        busy(`Preparing picture ${n + 1} of ${files.length}…`);
        try { const { image } = await ctx.preparePicture(files[n]); items.push({ image, title: ctx.titleFromFile(files[n].name) }); } catch (err) { failed.push(`${files[n].name}: ${err.message}`); }
      }
      if (items.length) {
        const r = await api('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'files', items } });
        message = { kind: failed.length ? 'bad' : 'good', text: `${summary(r)}${failed.length ? ` ${failed.join(' · ')}` : ''}` };
      } else if (failed.length) message = { kind: 'bad', text: failed.join(' · ') };
    });
  });

  root.querySelector('[data-act="urls"]').addEventListener('click', () => {
    const lines = document.getElementById('ib-urls').value.split('\n').map((s) => s.trim()).filter(Boolean);
    if (!lines.length) return;
    run(`Copying ${plural(lines.length, 'picture')}…`, async () => {
      const r = await api('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'addresses', items: lines.map((image) => ({ image, title: ctx.titleFromFile(decodeURIComponent(image.split(/[?#]/)[0].split('/').pop() || '')) })) } });
      message = { kind: 'good', text: summary(r) };
    });
  });

  if (collected) {
    root.querySelectorAll('[data-cpick]').forEach((b) => b.addEventListener('change', () => { collected.items[Number(b.dataset.cpick)].pick = b.checked; ctx.rerender(); }));
    root.querySelector('[data-act="collect-all"]').addEventListener('click', () => { const on = !collected.items.every((x) => x.pick); collected.items.forEach((x) => { x.pick = on; }); ctx.rerender(); });
    root.querySelector('[data-act="collect-drop"]').addEventListener('click', () => { dropCollected(); ctx.rerender(); });
    root.querySelector('[data-act="collect-send"]').addEventListener('click', () => {
      const items = collected.items.filter((x) => x.pick).map((x) => ({ image: x.image, title: x.title, source: x.source || collected.page, video: x.video }));
      if (!items.length) return;
      const c = collected;
      run(`Copying ${plural(items.length, 'picture')}…`, async () => {
        // The server copies up to 100 pictures a request, so a big board goes in batches.
        const label = c.pageTitle || new URL(c.page).hostname;
        const all = { import: { label, added: 0, duplicates: 0, failed: 0, held: 0 }, failures: [] };
        for (let i = 0; i < items.length; i += 50) {
          const r = await api('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'button', label, url: c.page, items: items.slice(i, i + 50) } });
          for (const k of Object.keys(r.import || {})) if (typeof r.import[k] === 'number') all.import[k] = (all.import[k] || 0) + r.import[k];
          all.failures.push(...(r.failures || []));
        }
        dropCollected();
        message = { kind: 'good', text: summary(all) };
      });
    });
  }

  root.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => { state.status = b.dataset.status; selected.clear(); overriding = null; state.loaded = false; ctx.rerender(); load(ctx); }));
  root.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('change', () => { if (b.checked) selected.add(b.dataset.pick); else { selected.delete(b.dataset.pick); delete pendingWhy[b.dataset.pick]; } ctx.rerender(); }));
  root.querySelectorAll('[data-title]').forEach((b) => b.addEventListener('input', () => {
    (edits[b.dataset.title] ||= {}).title = b.value;
    // Once a marked picture has its title, take the title mark off without redrawing (that
    // would close the phone keyboard).
    const id = b.dataset.title;
    if (needs[id] && b.value.trim()) {
      needs[id] = needs[id].filter((n) => n !== 'title');
      const art = b.closest('.ib-card');
      const note = art?.querySelector('.ib-need');
      if (!needs[id].length) { delete needs[id]; art?.classList.remove('is-needs'); note?.remove(); }
      else if (note) note.textContent = `${needs[id].map((n) => NEED_TEXT[n]).join(' and ')} to approve this one.`;
    }
  }));
  root.querySelectorAll('[data-desc]').forEach((b) => b.addEventListener('input', () => { (edits[b.dataset.desc] ||= {}).description = b.value; }));
  root.querySelectorAll('.ib-card').forEach((art) => {
    const id = art.dataset.id;
    const it = state.items.find((x) => x.id === id);
    if (!it || it.status !== 'waiting') return;
    bindSuggest(art, {
      read: () => ({ image: it.image, title: edits[id]?.title ?? it.title, description: edits[id]?.description ?? it.description, category: edits[id]?.topic ?? it.topic }),
      field: (f) => art.querySelector(f === 'caption' ? '[data-desc]' : f === 'topic' ? '[data-topic]' : '[data-title]'),
      getTags: () => edits[id]?.tags ?? it.tags ?? [],
      setTags: (list) => { (edits[id] ||= {}).tags = list; },
      topics: () => ctx.topics?.() || [],
    });
  });
  root.querySelectorAll('[data-topic]').forEach((b) => b.addEventListener('change', async () => {
    let v = b.value;
    if (v === '__new') { v = await ctx.newTopic(); }
    (edits[b.dataset.topic] ||= {}).topic = v;
    if (needs[b.dataset.topic] && v) { needs[b.dataset.topic] = needs[b.dataset.topic].filter((n) => n !== 'topic'); if (!needs[b.dataset.topic].length) delete needs[b.dataset.topic]; }
    ctx.rerender();
  }));
  const all = document.getElementById('ib-all');
  // "Select all" leaves held pictures out: each of those needs its own look (Approve anyway).
  if (all) all.addEventListener('change', () => {
    selected = all.checked ? new Set(state.items.filter((x) => !x.held).map((x) => x.id)) : new Set();
    ctx.rerender();
  });
  const topicSel = document.getElementById('ib-topic');
  if (topicSel) topicSel.addEventListener('change', async () => {
    if (topicSel.value === '__new') topicSel.innerHTML = ctx.topicOptions(await ctx.newTopic(), { blank: 'Keep each one’s topic' });
    bar.topic = topicSel.value === '__new' ? '' : topicSel.value;
    // One topic for all of them settles every "needs a topic" mark.
    if (topicSel.value && topicSel.value !== '__new' && Object.keys(needs).length) {
      for (const id of Object.keys(needs)) { needs[id] = needs[id].filter((n) => n !== 'topic'); if (!needs[id].length) delete needs[id]; }
      ctx.rerender();
    }
  });

  // Picking "New board…" asks for its name straight away; the board is made when the
  // pictures are approved, and they go straight onto it.
  const boardSel = document.getElementById('ib-board');
  if (boardSel) boardSel.addEventListener('change', () => {
    if (boardSel.value === '__new') {
      const name = (prompt('Name the new board (for example: Rainy day crafts)') || '').trim().slice(0, 80);
      if (name) bar = { ...bar, boardId: '', newBoard: name };
      ctx.rerender();
      return;
    }
    if (boardSel.value !== '__named') bar = { ...bar, boardId: boardSel.value, newBoard: '' };
  });

  function findNeeds(ids, topic) {
    const out = {};
    for (const id of ids) {
      const it = state.items.find((x) => x.id === id);
      const need = [];
      if (!((edits[id]?.title ?? it?.title) || '').trim()) need.push('title');
      if (!topic && !((edits[id]?.topic ?? it?.topic) || '')) need.push('topic');
      if (need.length) out[id] = need;
    }
    return out;
  }
  // Scroll to the first marked picture, below the sticky bars, and put the cursor in its title.
  function showNeed() {
    const id = state.items.map((x) => x.id).find((x) => needs[x] && selected.has(x));
    const art = id && root.querySelector(`.ib-card[data-id="${CSS.escape(id)}"]`);
    if (!art) return;
    const bar = root.querySelector('.ib-bar');
    const top = bar ? bar.getBoundingClientRect().bottom : 0;
    window.scrollTo({ top: window.scrollY + art.getBoundingClientRect().top - top - 12, behavior: 'smooth' });
    if (needs[id].includes('title')) art.querySelector('[data-title]')?.focus({ preventScroll: true });
  }

  const barTopic = () => (topicSel?.value && topicSel.value !== '__new' ? topicSel.value : '');

  // Approve these pictures with the bar's topic and board. `overrides` is id -> why, for
  // pictures the check held back that a person looked at and says are fine.
  function approveIds(ids, given = {}) {
    const topic = barTopic();
    const overrides = { ...Object.fromEntries(ids.filter((id) => pendingWhy[id]).map((id) => [id, pendingWhy[id]])), ...given };
    // Find every chosen picture that still needs something, mark it, and say so right here in
    // the bar (the curator is usually scrolled far from the top of the page on a phone).
    needs = findNeeds(ids, topic);
    const flagged = Object.keys(needs);
    if (flagged.length) {
      for (const id of flagged) selected.add(id);
      Object.assign(pendingWhy, overrides);
      const nTitle = flagged.filter((id) => needs[id].includes('title')).length;
      const nTopic = flagged.filter((id) => needs[id].includes('topic')).length;
      const parts = [];
      if (nTitle) parts.push(`${plural(nTitle, 'picture')} ${nTitle === 1 ? 'needs' : 'need'} a title`);
      if (nTopic) parts.push(`${plural(nTopic, 'picture')} ${nTopic === 1 ? 'needs' : 'need'} a topic`);
      barMessage = { kind: 'bad', text: `Almost there: ${parts.join(' and ')}. They’re marked in red.${nTopic > 1 ? ' Tip: a topic chosen up here sets it for all of them.' : ''}` };
      ctx.rerender();
      showNeed();
      return;
    }
    needs = {};
    const boardId = bar.newBoard ? '' : bar.boardId;
    const newBoard = bar.newBoard;
    run(`Approving ${plural(ids.length, 'picture')}…`, async () => {
      // Any number at once: they go to the server 100 at a time (videos take a while to copy).
      const r = { approved: 0, videos: 0, notes: [], results: [], boardId: '' };
      let board = boardId;
      let fresh = newBoard;
      for (let n = 0; n < ids.length; n += 100) {
        const part = ids.slice(n, n + 100);
        if (ids.length > 100) busy(`Approving ${Math.min(n + 100, ids.length)} of ${ids.length}…`);
        const got = await api('/api/curator/inbox/approve', { method: 'POST', body: { ids: part, topic, boardId: board, newBoard: fresh, overrides, edits: Object.fromEntries(part.map((id) => [id, edits[id] || {}])) } });
        r.approved += got.approved; r.videos += got.videos || 0; r.notes.push(...(got.notes || [])); r.results.push(...got.results);
        // A new board is made with the first part; the rest go onto it.
        if (got.boardId) { r.boardId = got.boardId; board = got.boardId; fresh = ''; }
      }
      const failed = r.results.filter((x) => !x.ok);
      for (const x of r.results) if (x.ok) { selected.delete(x.id); delete edits[x.id]; forgetSuggestion(`i${x.id}`); if (overriding === x.id) overriding = null; delete pendingWhy[x.id]; }
      barMessage = failed.length
        ? { kind: 'bad', text: `${plural(r.approved, 'tile')} added to Mosaic. ${plural(failed.length, 'picture')} weren’t: ${[...new Set(failed.flatMap((x) => x.reasons || []))].join(' ')}` }
        : { kind: 'good', text: approvedText(r) };
      if (r.notes?.length) barMessage = { ...barMessage, text: `${barMessage.text} ${[...new Set(r.notes)].join(' ')}` };
      if (newBoard) {
        await ctx.refreshInfo();
        // Keep adding to the board just made, not make a second one with the same name.
        const made = r.boardId;
        bar = { ...bar, boardId: made || '', newBoard: made ? '' : bar.newBoard };
        if (made && r.approved) barMessage = { ...barMessage, text: `${barMessage.text} They’re on your new board “${newBoard}”.` };
      }
    }, true);
  }

  const approveBtn = root.querySelector('[data-act="approve"]');
  if (approveBtn) approveBtn.addEventListener('click', () => approveIds([...selected]));

  root.querySelectorAll('[data-anyway]').forEach((b) => b.addEventListener('click', () => { overriding = b.dataset.anyway; ctx.rerender(); }));
  root.querySelector('[data-anyway-cancel]')?.addEventListener('click', () => { overriding = null; ctx.rerender(); });
  root.querySelectorAll('[data-why]').forEach((b) => b.addEventListener('click', () => approveIds([b.dataset.for], { [b.dataset.for]: b.dataset.why })));
  root.querySelector('.ib-why-own')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = e.target.querySelector('input');
    const why = input.value.trim();
    if (!why) { input.focus(); return; }
    approveIds([e.target.dataset.for], { [e.target.dataset.for]: why });
  });
  root.querySelector('[data-act="show-need"]')?.addEventListener('click', showNeed);
  root.querySelector('[data-act="bar-x"]')?.addEventListener('click', () => { barMessage = null; ctx.rerender(); });

  const skipBtn = root.querySelector('[data-act="skip"]');
  if (skipBtn) skipBtn.addEventListener('click', () => {
    const ids = [...selected];
    run('', async () => {
      const r = await api('/api/curator/inbox/skip', { method: 'POST', body: { ids } });
      selected.clear();
      barMessage = { kind: 'good', text: `${plural(r.skipped, 'picture')} skipped.` };
    }, true);
  });
}
