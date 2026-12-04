// Curator page: where trusted grown-ups add the tiles kids see.
// Pictures are shrunk in the browser (which also drops hidden photo data such as GPS
// location), stored on the Mosaic server, then added as tiles. The server checks every
// tile against the content bans and refuses anything that matches, with the reason.
import '../feedback.js';
import '../styles.css';
import '../admin.css';
import '../curator.css';
import { api } from '../api.js';
import { esc, mark, safeUrl } from '../ui.js';
import { pinSrc } from '../images.js';
import { inboxView, bindInbox } from './curator-inbox.js';
import { loadCatalog, picksDialog, boardCards, boardPage, bindBoardPage, findBoard } from './curator-organize.js';
import { richRow, richDialog, prepareVideo, fetchHowTo, richSummary } from './curator-rich.js';

const app = document.getElementById('app');
const DRAFTS_KEY = 'mosaic.curator.drafts.v1';
const MAX_SIDE = 1600;
const CHUNK = 25;

let me = null;
let info = { topics: [], boards: [], bans: [], blockedWords: [], counts: {} };
let tab = 'inbox';
let drafts = loadDrafts();
let defaults = { category: '', boardId: '' };
let notice = null; // { kind: 'good' | 'bad', text }
let tileWho = 'mine';
let tileQuery = '';
let busy = false;
let openBoard = null; // id of the board page that's open on the Boards tab

// ------------------------------------------------------------ small helpers
function loadDrafts() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]');
    return Array.isArray(d) ? d.filter((x) => x && x.image).map((x) => ({ ...x, status: x.status === 'adding' ? 'draft' : x.status })) : [];
  } catch { return []; }
}
function saveDrafts() {
  try { localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts.filter((d) => d.image))); } catch { /* private window: drafts just aren't remembered */ }
}
const GUIDE = '/curator/help/';
const TIP_KEY = 'mosaic.curator.guideTip.v1';
function tipSeen() { try { return localStorage.getItem(TIP_KEY) === '1'; } catch { return true; } }
function hideTip() { try { localStorage.setItem(TIP_KEY, '1'); } catch { /* private window */ } }
const key = () => Math.random().toString(36).slice(2, 10);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function titleFromFile(name) {
  const base = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Camera and screenshot names ("IMG 2041", "Screenshot 2026 11 30 at 9.41") make poor titles.
  if (!base || /^(img|dsc|pxl|photo|image|screenshot|screen shot|scan)\b/i.test(base) || /^[\d\s.]+$/.test(base)) return '';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That picture couldn’t be opened. Try a JPEG or PNG.'));
    img.src = src;
  });
}
const ratioOf = (w, h) => Math.min(3, Math.max(0.5, Math.round((h / w) * 100) / 100 || 1.4));

async function uploadBlob(blob) {
  const res = await fetch('/api/curator/pictures', {
    method: 'POST', credentials: 'same-origin', body: blob,
    headers: { 'X-Requested-With': 'mosaic', 'Content-Type': blob.type || 'application/octet-stream' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
  return data.url;
}

// Shrinks big photos and re-saves them, which also strips location and camera data.
// Animated GIFs are kept as they are.
async function preparePicture(file) {
  if (file.type === 'image/gif') {
    if (file.size > 8 * 1024 * 1024) throw new Error('That GIF is larger than 8 MB.');
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      return { image: await uploadBlob(file), ratio: ratioOf(img.naturalWidth, img.naturalHeight) };
    } finally { URL.revokeObjectURL(url); }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const w0 = img.naturalWidth;
    const h0 = img.naturalHeight;
    const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.86));
    if (!blob) throw new Error('That picture couldn’t be prepared.');
    return { image: await uploadBlob(blob), ratio: ratioOf(w, h) };
  } finally { URL.revokeObjectURL(url); }
}

const topicOptions = (sel, { blank = 'Choose a topic' } = {}) => `
  <option value="">${esc(blank)}</option>
  ${info.topics.map((t) => `<option value="${esc(t)}" ${t === sel ? 'selected' : ''}>${esc(t)}</option>`).join('')}
  <option value="__new">＋ New topic…</option>`;
const boardOptions = (sel) => `
  <option value="">No board</option>
  ${info.boards.map((b) => `<option value="${esc(b.id)}" ${b.id === sel ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}`;

async function refreshInfo() {
  info = await api('/api/curator/overview');
  me = info.me;
}

async function newTopic() {
  const name = (prompt('Name the new topic (for example: Slime, Horses, Origami)') || '').trim();
  if (!name) return '';
  try {
    const r = await api('/api/curator/topics', { method: 'POST', body: { name } });
    info.topics = r.topics;
    return r.topic;
  } catch (err) {
    alert(err.message);
    return '';
  }
}

// ------------------------------------------------------------ log-in
function gate(error = '') {
  app.innerHTML = `
  <main class="ad-gate">
    <form class="ad-gate-card" id="gate">
      ${mark(40)}
      <h1>Curator log-in</h1>
      <p>Add pictures and ideas for the kids on Mosaic.</p>
      <input class="field" type="email" id="em" placeholder="Email" autocomplete="username" aria-label="Email" required>
      <input class="field" type="password" id="pw" placeholder="Password" autocomplete="current-password" aria-label="Password" required>
      <button class="btn btn-red btn-block" type="submit">Log in</button>
      <p class="ad-err" id="gate-err" role="alert">${esc(error)}</p>
      <p class="ad-small">No account yet? Ask the Mosaic admin to make you a curator login.</p>
    </form>
  </main>`;
  document.getElementById('gate').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('gate-err');
    const email = document.getElementById('em').value.trim();
    const password = document.getElementById('pw').value;
    err.textContent = '';
    try {
      await api('/api/login', { method: 'POST', body: { email, login: email, password } });
      await start();
    } catch (ex) {
      err.textContent = ex.message;
    }
  });
}

async function logOut() {
  try { await api('/api/logout', { method: 'POST' }); } catch { /* signed out anyway */ }
  me = null;
  gate();
}

async function start() {
  try {
    await refreshInfo();
  } catch (err) {
    if (err.status === 403) {
      try { await api('/api/logout', { method: 'POST' }); } catch { /* ignore */ }
      return gate('That account isn’t a curator. Ask the Mosaic admin to add you.');
    }
    return gate(err.status === 401 ? '' : err.message);
  }
  render();
  if (me.mustChangePassword) passwordDialog(true);
}

// ------------------------------------------------------------ shell
function render() {
  const tabs = [
    ['inbox', 'Import inbox'],
    ['add', `Add tiles${drafts.length ? ` (${drafts.length})` : ''}`],
    ['tiles', 'Tiles'],
    ['boards', 'Boards'],
    ['organize', 'Topics'],
    ['rules', 'What’s not allowed'],
  ];
  app.innerHTML = `
  <header class="ad-top cu-top">
    <a href="/curator/" class="ad-brand">${mark(24)}<span>Mosaic curators</span></a>
    <span class="ad-status" id="cu-status" role="status" aria-live="polite"></span>
    <div class="ad-top-r">
      <a class="btn cu-help" href="${GUIDE}" target="_blank" rel="noopener" data-help><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.2 9a3 3 0 0 1 5.6 1c0 2-3 2.6-3 4.4"/><circle cx="12" cy="17.6" r=".6" fill="currentColor"/></svg>Help</a>
      ${me.role === 'admin' ? '<a class="btn btn-gray" href="/admin/">Admin</a>' : ''}
      <div class="cu-me">
        <button class="cu-me-b" type="button" aria-haspopup="menu" aria-expanded="false" data-act="me"><span class="cu-av" aria-hidden="true">${esc((me.name || 'C')[0].toUpperCase())}</span><span class="cu-me-n">${esc(me.name)}</span><span aria-hidden="true">▾</span></button>
        <div class="cu-menu" role="menu" hidden>
          <a class="cu-mi is-pri" role="menuitem" href="${GUIDE}" target="_blank" rel="noopener" data-help><b>How-to guide</b><small>Every step, with pictures</small></a>
          <a class="cu-mi" role="menuitem" href="/homefeed/" target="_blank" rel="noopener">See Mosaic like a kid</a>
          <button class="cu-mi" role="menuitem" type="button" data-act="account">Change password</button>
          <button class="cu-mi" role="menuitem" type="button" data-feedback>Tell us what you think</button>
          <button class="cu-mi" role="menuitem" type="button" data-act="logout">Log out</button>
        </div>
      </div>
    </div>
  </header>
  <nav class="cu-tabs" role="tablist">
    ${tabs.map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" data-tab="${k}">${l}</button>`).join('')}
  </nav>
  ${tipSeen() ? '' : `<aside class="cu-tip" role="note">
    <span class="cu-tip-i" aria-hidden="true">?</span>
    <p><b>New here?</b> The curator guide shows every step with pictures. You can always find it under <b>Help</b> at the top.</p>
    <a class="btn btn-red" href="${GUIDE}" target="_blank" rel="noopener" data-help>Open the guide</a>
    <button class="cu-tip-x" type="button" data-act="tip-x" aria-label="Hide this tip">✕</button>
  </aside>`}
  <main class="cu-main" id="cu-main">${views[tab]()}</main>
  <div id="ad-dialog"></div>`;
  app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; notice = null; openBoard = null; render(); }));
  app.querySelector('[data-act="logout"]').addEventListener('click', logOut);
  // The menu under your name: guide first, then the rest of your account.
  const meBtn = app.querySelector('[data-act="me"]');
  const menu = app.querySelector('.cu-menu');
  const closeMenu = () => { menu.hidden = true; meBtn.setAttribute('aria-expanded', 'false'); };
  meBtn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; meBtn.setAttribute('aria-expanded', String(!menu.hidden)); });
  menu.addEventListener('click', (e) => { if (e.target.closest('a,[data-feedback]')) closeMenu(); });
  document.onclick = (e) => { if (!e.target.closest('.cu-me')) closeMenu(); };
  document.onkeydown = (e) => { if (e.key === 'Escape') closeMenu(); };
  app.querySelector('[data-act="account"]').addEventListener('click', () => { closeMenu(); passwordDialog(false); });
  // Opening the guide or closing the tip hides the tip for good on this device.
  app.querySelectorAll('[data-help], [data-act="tip-x"]').forEach((el) => el.addEventListener('click', () => {
    hideTip();
    app.querySelector('.cu-tip')?.remove();
  }));
  binders[tab]?.();
}
function status(text) {
  const el = document.getElementById('cu-status');
  if (el) { el.textContent = text; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 600); }
}

// ------------------------------------------------------------ views
const inboxCtx = {
  get me() { return me; },
  topicOptions: (sel, opts) => topicOptions(sel, opts),
  boardOptions: (sel) => boardOptions(sel),
  newTopic: () => newTopic(),
  refreshInfo: () => refreshInfo(),
  preparePicture: (f) => preparePicture(f),
  titleFromFile: (n) => titleFromFile(n),
  isActive: () => tab === 'inbox' && !!me,
  rerender: () => { if (tab !== 'inbox' || !me) return; const y = window.scrollY; const main = document.getElementById('cu-main'); if (!main) return; main.innerHTML = inboxView(inboxCtx); bindInbox(inboxCtx); window.scrollTo(0, y); },
};

const views = {
  inbox: () => inboxView(inboxCtx),
  add() {
    const ready = drafts.filter((d) => d.status !== 'adding').length;
    return `
    <div class="ad-head"><div><h2>Add tiles</h2>
      <p>Choose pictures or short videos, give each one a title and a topic, then add them. Picture tiles go live for the kids right away; video tiles wait for the admin to watch them. Anything that mentions banned subjects is refused automatically, and you’ll see why.</p></div></div>
    ${notice ? `<div class="cu-notice cu-${notice.kind}" role="status">${esc(notice.text)}</div>` : ''}
    <section class="ad-card cu-pick">
      <div class="cu-drop" id="cu-drop">
        <p class="cu-drop-t">Drop pictures or videos here</p>
        <p class="ad-small">or</p>
        <label class="btn btn-red ad-upload">Choose pictures or videos…<input type="file" id="cu-files" accept="image/*,video/mp4,video/quicktime,video/webm,.mov,.m4v" multiple hidden></label>
        <p class="ad-small">Photos are made smaller and their hidden location data is removed before they’re saved. Videos can be up to 90 seconds.</p>
        <p class="ad-small">Each tile can also have more pictures to swipe through, and how-to steps: use “＋ More pictures, steps or a video” on the tile.</p>
      </div>
      <details class="cu-urls">
        <summary>Or start a how-to tile from a craft or recipe page</summary>
        <p class="ad-small">Paste the page’s address. Mosaic copies its steps and pictures here so kids never visit the page, then you trim them.</p>
        <div class="cu-rd-fetch"><input class="field" type="url" id="cu-howto-url" placeholder="https://… page with the instructions" aria-label="Page with the instructions"><button class="btn btn-gray" id="cu-howto">Get the steps</button></div>
      </details>
      <details class="cu-urls">
        <summary>Or copy pictures from web addresses</summary>
        <p class="ad-small">Paste picture addresses, one per line. Mosaic saves its own copy, so the picture can’t change later.</p>
        <textarea class="field ad-area" id="cu-url-list" rows="3" placeholder="https://example.com/picture.jpg"></textarea>
        <div class="ad-bar" style="margin:10px 0 0"><button class="btn btn-gray" id="cu-copy">Copy these pictures</button></div>
      </details>
      <p class="ad-small" id="cu-progress" role="status" aria-live="polite"></p>
    </section>
    ${drafts.length ? `
    <section class="cu-batch">
      <div class="cu-batch-bar">
        <label class="ad-field"><span>Topic for all</span><select class="field" id="cu-all-cat">${topicOptions(defaults.category, { blank: 'Choose…' })}</select></label>
        <label class="ad-field"><span>Board for all</span><select class="field" id="cu-all-board">${boardOptions(defaults.boardId)}</select></label>
        <button class="btn btn-gray" id="cu-apply-all">Use for every tile</button>
        <span style="flex:1"></span>
        <button class="btn btn-gray" id="cu-clear">Remove all</button>
        <button class="btn btn-red" id="cu-submit" ${busy ? 'disabled' : ''}>${busy ? 'Adding…' : `Add ${plural(ready, 'tile')} to Mosaic`}</button>
      </div>
      <div class="cu-drafts">${drafts.map(draftCard).join('')}</div>
    </section>` : ''}`;
  },

  tiles() {
    return `
    <div class="ad-head"><div><h2>Tiles</h2><p>Hide a tile to take it off the site without losing it. You can change the tiles you added; the admin can change any tile.</p></div></div>
    <div class="ad-bar">
      <select class="field cu-who" id="cu-who" aria-label="Which tiles">
        <option value="mine" ${tileWho === 'mine' ? 'selected' : ''}>Tiles I added</option>
        <option value="curated" ${tileWho === 'curated' ? 'selected' : ''}>Tiles from all curators</option>
        <option value="all" ${tileWho === 'all' ? 'selected' : ''}>Every tile on Mosaic</option>
      </select>
      <input class="field ad-filter" id="cu-q" placeholder="Find by title or topic" value="${esc(tileQuery)}" aria-label="Find tiles">
    </div>
    <div id="cu-tile-list" class="ad-pins"><p class="ad-empty">Loading…</p></div>`;
  },

  boards() {
    if (openBoard) return '<div id="cu-board-page"><p class="ad-empty">Loading…</p></div>';
    return `
    <div class="ad-head"><div><h2>Boards</h2><p>Boards are collections, like “Rainy day crafts”. Open one to arrange its tiles: Similar suggests tiles that suit it, one tap adds them. The admin chooses which boards appear on the start page.</p></div></div>
    <section class="ad-card">
      <form class="cu-board-form" id="cu-board-form">
        <label class="ad-field"><span>New board</span><input class="field" id="cu-board-title" placeholder="e.g. Rainy day crafts"></label>
        <label class="ad-field"><span>Topic</span><select class="field" id="cu-board-cat">${topicOptions('', { blank: 'No topic' })}</select></label>
        <button class="btn btn-red" type="submit">Make board</button>
      </form>
      <p class="ad-small" id="cu-board-msg" role="status"></p>
    </section>
    <div id="cu-bcards"><p class="ad-empty">Loading…</p></div>`;
  },

  organize() {
    return `
    <div class="ad-head"><div><h2>Topics</h2><p>Topics are how kids browse (Animals, Crafts, Slime…). Every tile has one.</p></div></div>
    <section class="ad-card">
      <div class="cu-chips">${info.topics.map((t) => `<span class="cu-chip">${esc(t)}</span>`).join('') || '<p class="ad-empty">No topics yet.</p>'}</div>
      <form class="ad-bar" id="cu-topic-form" style="margin:16px 0 0">
        <input class="field ad-filter" id="cu-topic" placeholder="New topic, e.g. Horses" aria-label="New topic">
        <button class="btn btn-red" type="submit">Add topic</button>
      </form>
      <p class="ad-small" id="cu-topic-msg" role="status"></p>
    </section>`;
  },

  rules() {
    return `
    <div class="ad-head"><div><h2>What’s not allowed</h2><p>Mosaic refuses tiles that mention these subjects, in the title, description, topic or link. This list is built in and can’t be switched off.</p></div></div>
    <section class="ad-card"><ul class="cu-bans">${info.bans.map((b) => `<li>${esc(b.charAt(0).toUpperCase() + b.slice(1))}</li>`).join('')}</ul></section>
    ${info.blockedWords.length ? `<section class="ad-card"><h3>Extra words the admin has blocked</h3><div class="cu-chips">${info.blockedWords.map((w) => `<span class="cu-chip">${esc(w)}</span>`).join('')}</div></section>` : ''}
    <section class="ad-card">
      <h3>Good tiles</h3>
      <ul class="cu-tips">
        <li>The filter only reads words, not pictures. Please look at every picture yourself before adding it.</li>
        <li>Use pictures you took, or ones from sites you trust. Avoid pictures with people’s faces unless you have permission.</li>
        <li>Short, clear titles help kids find things: “Paper plate jellyfish” beats “Craft idea 3”.</li>
        <li>Only add a link if the page it opens is fine for kids to read, with no ads for grown-up products.</li>
        <li>Steer clear of body image, dieting, makeup “glow-ups” and anything that compares kids’ looks.</li>
      </ul>
    </section>`;
  },
};

function draftCard(d, i) {
  const s = d.status;
  const reasons = s === 'refused' || s === 'error' ? d.reasons || [] : d.warn || [];
  return `
  <article class="cu-draft ${s === 'refused' || s === 'error' ? 'is-bad' : ''} ${reasons.length && s === 'draft' ? 'is-warn' : ''}" data-i="${i}">
    <div class="cu-draft-img"><img alt="" src="${esc(d.image)}">${d.video ? '<span class="cu-badge">▶ Video · admin watches first</span>' : d.pictures?.length ? `<span class="cu-badge">${d.pictures.length + 1} pictures</span>` : ''}<button class="cu-x" data-remove aria-label="Remove this picture">✕</button></div>
    <div class="cu-draft-b">
      <label class="ad-field"><span>Title</span><input class="field" data-f="title" value="${esc(d.title)}" placeholder="What is it?" maxlength="200"></label>
      <label class="ad-field"><span>Topic</span><select class="field" data-f="category">${topicOptions(d.category)}</select></label>
      <label class="ad-field"><span>Board (optional)</span><select class="field" data-f="boardId">${boardOptions(d.boardId)}</select></label>
      <details ${d.description || d.link ? 'open' : ''}><summary class="ad-small">Description and link</summary>
        <label class="ad-field"><span>Description</span><textarea class="field ad-area" data-f="description" rows="2" maxlength="2000">${esc(d.description)}</textarea></label>
        <label class="ad-field"><span>Link (optional)</span><input class="field" data-f="link" value="${esc(d.link)}" placeholder="https://"></label>
      </details>
      ${richRow(d)}
      ${reasons.length ? `<p class="cu-why">${reasons.map(esc).join('<br>')}</p>` : ''}
    </div>
  </article>`;
}

// ------------------------------------------------------------ behaviour per view
const binders = {
  inbox: () => bindInbox(inboxCtx),
  add() {
    const files = document.getElementById('cu-files');
    files.addEventListener('change', () => { addFiles([...files.files]); files.value = ''; });
    const drop = document.getElementById('cu-drop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop.addEventListener('drop', (e) => {
      e.preventDefault();
      drop.classList.remove('is-over');
      addFiles([...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/')));
    });
    document.getElementById('cu-copy').addEventListener('click', copyUrls);
    document.getElementById('cu-howto').addEventListener('click', startHowTo);
    if (!drafts.length) return;

    const allCat = document.getElementById('cu-all-cat');
    allCat.addEventListener('change', async () => {
      if (allCat.value === '__new') { allCat.innerHTML = topicOptions(await newTopic(), { blank: 'Choose…' }); }
      defaults.category = allCat.value;
    });
    document.getElementById('cu-all-board').addEventListener('change', (e) => { defaults.boardId = e.target.value; });
    document.getElementById('cu-apply-all').addEventListener('click', () => {
      for (const d of drafts) {
        if (defaults.category) d.category = defaults.category;
        d.boardId = defaults.boardId;
        if (d.status !== 'draft') d.status = 'draft';
      }
      saveDrafts();
      render();
      drafts.forEach((d, i) => checkDraft(i));
    });
    document.getElementById('cu-clear').addEventListener('click', () => {
      if (!confirm('Remove all of these pictures from the list? Nothing has been added yet.')) return;
      drafts = [];
      saveDrafts();
      render();
    });
    document.getElementById('cu-submit').addEventListener('click', submitDrafts);

    app.querySelectorAll('.cu-draft').forEach((card) => {
      const i = Number(card.dataset.i);
      card.querySelector('[data-remove]').addEventListener('click', () => { drafts.splice(i, 1); saveDrafts(); render(); });
      card.querySelector('[data-rich]').addEventListener('click', () => richDialog(drafts[i], {
        dialog, preparePicture, uploadBlob,
        onSave: (v) => { Object.assign(drafts[i], v, { status: 'draft', reasons: [] }); saveDrafts(); render(); checkDraft(i); },
      }));
      card.querySelectorAll('[data-f]').forEach((el) => {
        const f = el.dataset.f;
        const update = async () => {
          if (f === 'category' && el.value === '__new') {
            const t = await newTopic();
            el.innerHTML = topicOptions(t);
          }
          drafts[i][f] = el.value;
          if (drafts[i].status !== 'draft') { drafts[i].status = 'draft'; drafts[i].reasons = []; }
          saveDrafts();
          if (f !== 'boardId') checkDraftSoon(i, card);
        };
        el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', update);
      });
    });
  },

  tiles() {
    document.getElementById('cu-who').addEventListener('change', (e) => { tileWho = e.target.value; loadTiles(); });
    let t;
    document.getElementById('cu-q').addEventListener('input', (e) => { tileQuery = e.target.value; clearTimeout(t); t = setTimeout(loadTiles, 250); });
    loadTiles();
  },

  async boards() {
    const main = document.getElementById('cu-main');
    try { await loadCatalog(true); } catch (err) { main.innerHTML = `<p class="ad-empty">${esc(err.message)}</p>`; return; }
    if (tab !== 'boards') return;
    if (openBoard) {
      const board = findBoard(openBoard);
      if (!board) { openBoard = null; render(); return; }
      const draw = (q = '') => {
        const y = window.scrollY;
        main.innerHTML = boardPage(board, { q });
        bindBoardPage(main, board, { redraw: draw, back: () => { openBoard = null; render(); window.scrollTo(0, 0); }, status });
        window.scrollTo(0, y);
      };
      draw();
      return;
    }
    const cards = document.getElementById('cu-bcards');
    const { boards } = await loadCatalog();
    cards.innerHTML = boards.length ? boardCards(boards) : '<p class="ad-empty">No boards yet. Make the first one above.</p>';
    cards.querySelectorAll('[data-open-board]').forEach((b) => b.addEventListener('click', () => { openBoard = b.dataset.openBoard; render(); window.scrollTo(0, 0); }));
    document.getElementById('cu-board-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = document.getElementById('cu-board-msg');
      const sel = document.getElementById('cu-board-cat');
      try {
        const r = await api('/api/curator/boards', { method: 'POST', body: { title: document.getElementById('cu-board-title').value, category: sel.value === '__new' ? '' : sel.value } });
        await refreshInfo();
        openBoard = r.board.id;
        render();
        status(`Board “${r.board.title}” made. Add tiles from Similar below.`);
      } catch (err) { msg.textContent = err.message; }
    });
    document.getElementById('cu-board-cat').addEventListener('change', async (e) => {
      if (e.target.value === '__new') e.target.innerHTML = topicOptions(await newTopic(), { blank: 'No topic' });
    });
  },

  organize() {
    document.getElementById('cu-topic-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('cu-topic');
      const msg = document.getElementById('cu-topic-msg');
      try {
        const r = await api('/api/curator/topics', { method: 'POST', body: { name: input.value } });
        info.topics = r.topics;
        render();
        status(`Topic “${r.topic}” is ready`);
      } catch (err) { msg.textContent = err.message; }
    });
  },
};

// ------------------------------------------------------------ adding pictures
async function addFiles(list) {
  if (!list.length) return;
  notice = null;
  const progress = document.getElementById('cu-progress');
  let done = 0;
  const failed = [];
  for (const file of list) {
    if (progress) progress.textContent = `Preparing picture ${done + 1} of ${list.length}…`;
    try {
      if (file.type.startsWith('video/') || /\.(mov|m4v|mp4|webm)$/i.test(file.name)) {
        const v = await prepareVideo(file, { uploadBlob, onStatus: (t) => { if (progress && t) progress.textContent = `Video ${done + 1} of ${list.length}: ${t}`; } });
        drafts.push({ key: key(), image: v.image, ratio: v.ratio, video: v.video, frames: v.frames, title: titleFromFile(file.name), category: defaults.category, boardId: defaults.boardId, description: '', link: '', status: 'draft', reasons: [], warn: [] });
        saveDrafts();
        done += 1;
        continue;
      }
      const { image, ratio } = await preparePicture(file);
      drafts.push({ key: key(), image, ratio, title: titleFromFile(file.name), category: defaults.category, boardId: defaults.boardId, description: '', link: '', status: 'draft', reasons: [], warn: [] });
      saveDrafts();
    } catch (err) {
      failed.push(`${file.name}: ${err.message}`);
    }
    done += 1;
  }
  if (failed.length) notice = { kind: 'bad', text: `${plural(failed.length, 'picture')} couldn’t be used. ${failed.join(' · ')}` };
  render();
  drafts.forEach((d, i) => { if (d.title) checkDraft(i); });
}

async function copyUrls() {
  const lines = document.getElementById('cu-url-list').value.split('\n').map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return;
  const progress = document.getElementById('cu-progress');
  const failed = [];
  for (let n = 0; n < lines.length; n++) {
    progress.textContent = `Copying picture ${n + 1} of ${lines.length}…`;
    try {
      const { url } = await api('/api/curator/pictures/copy', { method: 'POST', body: { url: lines[n] } });
      let ratio = 1.4;
      try { const img = await loadImage(url); ratio = ratioOf(img.naturalWidth, img.naturalHeight); } catch { /* keep default */ }
      drafts.push({ key: key(), image: url, ratio, title: titleFromFile(decodeURIComponent(lines[n].split(/[?#]/)[0].split('/').pop() || '')), category: defaults.category, boardId: defaults.boardId, description: '', link: '', status: 'draft', reasons: [], warn: [] });
      saveDrafts();
    } catch (err) {
      failed.push(`${lines[n]}: ${err.message}`);
    }
  }
  notice = failed.length ? { kind: 'bad', text: `${plural(failed.length, 'address', 'addresses')} didn’t work. ${failed.join(' · ')}` } : null;
  render();
}

// A how-to tile from a craft or recipe page: a new draft with the page's steps, opened
// straight away so the curator can trim them.
async function startHowTo() {
  const input = document.getElementById('cu-howto-url');
  const progress = document.getElementById('cu-progress');
  const address = input.value.trim();
  if (!address) return;
  progress.textContent = 'Reading the page…';
  try {
    const r = await fetchHowTo(address);
    const image = r.image || r.steps.find((s) => s.image)?.image;
    if (!image) throw new Error('That page has steps but no pictures. Add a picture of your own first, then use “＋ More pictures, steps or a video” on it.');
    let ratio = 1.4;
    try { const img = await loadImage(image); ratio = ratioOf(img.naturalWidth, img.naturalHeight); } catch { /* keep default */ }
    drafts.push({ key: key(), image, ratio, title: r.title, category: defaults.category, boardId: defaults.boardId, description: '', link: '', steps: r.steps, credit: r.credit, status: 'draft', reasons: [], warn: r.reasons || [] });
    saveDrafts();
    notice = { kind: 'good', text: `Found ${plural(r.steps.length, 'step')}. Trim them into short, kid-friendly steps, then add the tile.` };
    render();
    const i = drafts.length - 1;
    richDialog(drafts[i], { dialog, preparePicture, uploadBlob, onSave: (v) => { Object.assign(drafts[i], v); saveDrafts(); render(); checkDraft(i); } });
  } catch (err) {
    progress.textContent = err.message;
  }
}

// Warn while typing, before anything is sent for real.
const checkTimers = {};
function checkDraftSoon(i, card) {
  clearTimeout(checkTimers[i]);
  checkTimers[i] = setTimeout(() => checkDraft(i, card), 500);
}
async function checkDraft(i, card) {
  const d = drafts[i];
  if (!d) return;
  try {
    const { reasons } = await api('/api/curator/check', { method: 'POST', body: d });
    d.warn = reasons;
    const el = card || app.querySelector(`.cu-draft[data-i="${i}"]`);
    if (!el) return;
    el.classList.toggle('is-warn', reasons.length > 0);
    let p = el.querySelector('.cu-why');
    if (reasons.length) {
      if (!p) { p = document.createElement('p'); p.className = 'cu-why'; el.querySelector('.cu-draft-b').append(p); }
      p.innerHTML = reasons.map(esc).join('<br>');
    } else if (p && d.status === 'draft') p.remove();
  } catch { /* the real check happens when adding */ }
}

async function submitDrafts() {
  const missing = drafts.filter((d) => !d.title.trim() || !d.category);
  if (missing.length) {
    for (const d of missing) { d.status = 'error'; d.reasons = [!d.title.trim() ? 'Give this tile a title.' : 'Choose a topic for this tile.']; }
    notice = { kind: 'bad', text: `${plural(missing.length, 'tile needs', 'tiles need')} a title or topic first. They’re marked in red.` };
    saveDrafts();
    render();
    return;
  }
  busy = true;
  render();
  let added = 0;
  let refused = 0;
  let held = 0;
  const keep = [];
  try {
    for (let start = 0; start < drafts.length; start += CHUNK) {
      const part = drafts.slice(start, start + CHUNK);
      status(`Adding ${start + 1}–${start + part.length} of ${drafts.length}…`);
      const r = await api('/api/curator/tiles', {
        method: 'POST',
        body: { tiles: part.map((d) => ({ title: d.title, category: d.category, boardId: d.boardId || undefined, description: d.description, link: d.link, image: d.image, ratio: d.ratio, pictures: d.pictures, steps: d.steps, credit: d.credit, video: d.video, frames: d.frames })) },
      });
      r.results.forEach((res, j) => {
        if (res.ok && res.held) { added += 1; held += 1; } else if (res.ok) added += 1;
        else { refused += 1; keep.push({ ...part[j], status: 'refused', reasons: res.reasons }); }
      });
    }
    drafts = keep;
    notice = refused
      ? { kind: added ? 'good' : 'bad', text: `${added ? `${plural(added, 'tile')} added. ` : ''}${plural(refused, 'tile was', 'tiles were')} not added. The reasons are on each one below: change it and try again, or remove it.` }
      : { kind: 'good', text: held ? `${plural(added, 'tile')} added. ${held === added ? (held === 1 ? 'It has a video, so the admin watches it' : 'They have videos, so the admin watches them') : `${plural(held, 'video tile')} wait${held === 1 ? 's' : ''} for the admin to watch ${held === 1 ? 'it' : 'them'}`} before kids can see ${held === 1 ? 'it' : 'them'}. You’ll find ${held === 1 ? 'it' : 'them'} under Tiles.` : `${plural(added, 'tile')} added. The kids can see ${added === 1 ? 'it' : 'them'} now.` };
  } catch (err) {
    notice = { kind: 'bad', text: `Something went wrong: ${err.message}. Nothing you see below was added yet. Please try again.` };
    // drop what did get added before the failure
    drafts = [...keep, ...drafts.slice(added + refused)];
  }
  busy = false;
  saveDrafts();
  try { await refreshInfo(); } catch { /* counts update next time */ }
  render();
}

// ------------------------------------------------------------ tiles list
let tileCache = [];
async function loadTiles() {
  const el = document.getElementById('cu-tile-list');
  if (!el) return;
  try {
    const r = await api(`/api/curator/tiles?who=${tileWho}&q=${encodeURIComponent(tileQuery)}`);
    tileCache = r.tiles;
    const waiting = (r.waiting || []).filter((w) => !tileQuery || w.title.toLowerCase().includes(tileQuery.toLowerCase()));
    const waitHtml = waiting.length ? `<section class="cu-span cu-wait"><h3>Videos for the admin to watch</h3>
      ${waiting.map((w) => `<article class="cu-wait-i"><img alt="" src="${esc(safeUrl(w.image))}"><div><b>${esc(w.title)}</b>
        <p class="ad-small">${w.status === 'pending' ? 'Waiting for the admin to watch it. Kids can’t see it yet.' : `Not approved${w.note ? `: ${esc(w.note)}` : ''}`}${w.mine ? '' : ' · from another curator'}</p></div></article>`).join('')}</section>` : '';
    el.innerHTML = waitHtml + (r.tiles.length
      ? `${r.total > r.tiles.length ? `<p class="ad-small cu-span">Showing ${r.tiles.length} of ${r.total}. Search to find others.</p>` : ''}
        ${r.tiles.map((t) => `
        <article class="ad-pin ${t.visible ? '' : 'is-off'}">
          <img alt="" src="${esc(safeUrl(t.image) || pinSrc(t))}" loading="lazy">
          <div class="ad-pin-b">
            <h3>${esc(t.title)}</h3><span class="ad-tag">${esc(t.category)}</span>${richSummary(t) ? ` <span class="ad-tag cu-tag-rich">${esc(richSummary(t))}</span>` : ''}
            <p class="ad-small cu-by">Added by ${t.mine ? 'you' : esc(t.addedBy)}${t.added ? ` · ${new Date(t.added).toLocaleDateString()}` : ''}</p>
            <button class="ad-link cu-gw" data-picks="${esc(t.id)}">Goes with${t.goesWith?.length ? ` (${t.goesWith.length} picked)` : '…'}</button>
            ${t.mine || me.role === 'admin' ? `
            <div class="ad-pin-row">
              <label class="switch"><input type="checkbox" data-vis="${esc(t.id)}" ${t.visible ? 'checked' : ''}><span></span>${t.visible ? 'Shown' : 'Hidden'}</label>
              <button class="ad-link" data-edit="${esc(t.id)}">Edit</button>
            </div>` : ''}
          </div>
        </article>`).join('')}`
      : `<p class="ad-empty">${tileWho === 'mine' && !tileQuery ? 'You haven’t added any tiles yet. Start on “Add tiles”.' : 'No tiles match.'}</p>`);
    el.querySelectorAll('[data-vis]').forEach((cb) => cb.addEventListener('change', async () => {
      try {
        await api(`/api/curator/tiles/${cb.dataset.vis}`, { method: 'PATCH', body: { visible: cb.checked } });
        status(cb.checked ? 'Tile shown on the site' : 'Tile hidden from the site');
        loadTiles();
      } catch (err) { status(err.message); cb.checked = !cb.checked; }
    }));
    el.querySelectorAll('[data-picks]').forEach((b) => b.addEventListener('click', () => picksDialog(dialog, b.dataset.picks, { status, onDone: loadTiles })));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editDialog(tileCache.find((t) => t.id === b.dataset.edit))));
  } catch (err) {
    el.innerHTML = `<p class="ad-empty">${esc(err.message)}</p>`;
  }
}

// ------------------------------------------------------------ dialogs
function dialog(html, { locked = false } = {}) {
  const host = document.getElementById('ad-dialog');
  host.innerHTML = `<div class="modal"><div class="modal-scrim" ${locked ? '' : 'data-close'}></div><div class="modal-body cu-modal"><div class="ad-dlg">${html}</div></div></div>`;
  host.querySelectorAll('[data-close]').forEach((x) => x.addEventListener('click', () => { host.innerHTML = ''; }));
  return host;
}

function editDialog(t) {
  if (!t) return;
  const host = dialog(`
    <h2>Edit tile</h2>
    <div class="ad-dlg-grid">
      <img alt="" src="${esc(safeUrl(t.image) || pinSrc(t))}">
      <div class="ad-fields">
        <label class="ad-field"><span>Title</span><input class="field" id="e-title" value="${esc(t.title)}" maxlength="200"></label>
        <label class="ad-field"><span>Topic</span><select class="field" id="e-cat">${topicOptions(t.category)}</select></label>
        <label class="ad-field"><span>Description</span><textarea class="field ad-area" id="e-desc" rows="3" maxlength="2000">${esc(t.description)}</textarea></label>
        <label class="ad-field"><span>Link (optional)</span><input class="field" id="e-link" value="${esc(t.link)}" placeholder="https://"></label>
        ${richRow(t, 'id="e-rich"')}
        ${info.boards.length ? `<div class="ad-field"><span>Boards</span><div class="ad-switches">${info.boards.map((b) => `<label class="check"><input type="checkbox" data-board="${esc(b.id)}" ${t.boards.includes(b.id) ? 'checked' : ''}> ${esc(b.title)}</label>`).join('')}</div></div>` : ''}
        <p class="ad-err" id="e-err" role="alert"></p>
      </div>
    </div>
    <div class="ad-dlg-actions">
      <button class="btn btn-gray ad-danger" id="e-del">Delete tile</button>
      <span style="flex:1"></span><button class="btn btn-gray" data-close>Cancel</button><button class="btn btn-red" id="e-save">Save</button>
    </div>`);
  const cat = host.querySelector('#e-cat');
  cat.addEventListener('change', async () => { if (cat.value === '__new') cat.innerHTML = topicOptions(await newTopic() || t.category); });
  // Pictures and steps save straight away (the rest of the form saves with Save).
  host.querySelector('#e-rich').addEventListener('click', () => {
    const keep = { title: host.querySelector('#e-title').value, category: cat.value, description: host.querySelector('#e-desc').value, link: host.querySelector('#e-link').value };
    richDialog(t, {
      dialog, preparePicture, uploadBlob, allowVideo: false,
      onSave: async (v) => {
        const r = await api(`/api/curator/tiles/${t.id}`, { method: 'PATCH', body: { image: v.image, ratio: v.ratio, pictures: v.pictures, steps: v.steps, credit: v.credit } });
        status('Pictures and steps saved');
        Object.assign(t, r.tile);
        setTimeout(() => {
          editDialog(t);
          const h2 = document.getElementById('ad-dialog');
          h2.querySelector('#e-title').value = keep.title;
          h2.querySelector('#e-desc').value = keep.description;
          h2.querySelector('#e-link').value = keep.link;
          if (keep.category && keep.category !== '__new') h2.querySelector('#e-cat').value = keep.category;
        });
        loadTiles();
      },
    });
  });
  host.querySelector('#e-save').addEventListener('click', async () => {
    try {
      await api(`/api/curator/tiles/${t.id}`, {
        method: 'PATCH',
        body: {
          title: host.querySelector('#e-title').value,
          category: cat.value === '__new' ? t.category : cat.value,
          description: host.querySelector('#e-desc').value,
          link: host.querySelector('#e-link').value,
          boards: [...host.querySelectorAll('[data-board]:checked')].map((c) => c.dataset.board),
        },
      });
      host.innerHTML = '';
      status('Tile saved');
      await refreshInfo();
      loadTiles();
    } catch (err) { host.querySelector('#e-err').textContent = err.message; }
  });
  host.querySelector('#e-del').addEventListener('click', async () => {
    if (!confirm(`Delete “${t.title}” for good? Hiding it instead keeps it for later.`)) return;
    try {
      await api(`/api/curator/tiles/${t.id}`, { method: 'DELETE' });
      host.innerHTML = '';
      status('Tile deleted');
      await refreshInfo();
      loadTiles();
    } catch (err) { host.querySelector('#e-err').textContent = err.message; }
  });
}

function passwordDialog(required) {
  const host = dialog(`
    <h2>${required ? 'Choose your own password' : 'Change your password'}</h2>
    ${required ? '<p class="ad-p">You logged in with a starting password from the admin. Please choose your own now.</p>' : ''}
    <form class="ad-fields" id="pw-form">
      <input type="text" autocomplete="username" hidden aria-hidden="true" tabindex="-1">
      <label class="ad-field"><span>${required ? 'Starting password' : 'Current password'}</span><input class="field" type="password" id="pw-cur" autocomplete="current-password" required></label>
      <label class="ad-field"><span>New password (8 or more characters)</span><input class="field" type="password" id="pw-new" autocomplete="new-password" minlength="8" required></label>
      <p class="ad-err" id="pw-err" role="alert"></p>
      <div class="ad-dlg-actions">${required ? '' : '<button class="btn btn-gray" type="button" data-close>Cancel</button>'}<span style="flex:1"></span><button class="btn btn-red" type="submit">Save password</button></div>
    </form>`, { locked: required });
  host.querySelector('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/password', { method: 'POST', body: { current: host.querySelector('#pw-cur').value, next: host.querySelector('#pw-new').value } });
      me.mustChangePassword = false;
      host.innerHTML = '';
      status('Password changed');
    } catch (err) { host.querySelector('#pw-err').textContent = err.message; }
  });
}

start();
