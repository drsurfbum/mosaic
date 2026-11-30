import '../styles.css';
import '../admin.css';
import { loadPublished, readDraft, saveDraft, clearDraft, hasBackend } from '../store.js';
import { pinSrc } from '../images.js';
import { esc, mark, safeUrl } from '../ui.js';
import { api, uploadPicture } from '../api.js';
import { currentUser, logIn, logOut } from '../auth.js';
import { curatorsView, bindCurators } from './admin-curators.js';

// Two modes: with the server (LIVE) every change is saved for everyone at once;
// without it, changes are a draft in this browser until the content file is published.
let published = await loadPublished();
const LIVE = hasBackend();
let data = structuredClone(LIVE ? published : readDraft() || published);
const app = document.getElementById('app');
const SESSION = 'mosaic.admin.ok';
let queueCounts = { pending: 0 };
let queueStatus = 'pending';

const PLACES = [
  ['home', 'Start page'],
  ['ideas-festive', 'Explore: first row'],
  ['ideas-featured', 'Explore: featured row'],
];
const SECTION_LABELS = {
  home: { hero: 'Welcome banner', spotlight: 'Seasonal spotlight', boards: 'Board row', features: 'Feature highlights', signup: 'Sign-up band' },
  ideas: { spotlight: 'Spotlight', festive: 'First board row', featured: 'Featured board row', whatsNew: 'Latest pins grid' },

};
const PALETTES = [
  ['#f3c9a0', '#b5452b', '#fff1dc'], ['#dfe6e9', '#46607a', '#f4f7f9'], ['#f2d1d1', '#9e3b4a', '#fff0f0'],
  ['#dcebd2', '#3f7a2f', '#f2f8ee'], ['#e3dcd2', '#3d3a36', '#f7f3ee'], ['#cfe6f2', '#1f6f9c', '#eef7fb'],
];

let tab = 'pins';
let pinFilter = '';
let editing = null;

let saveTimer = null;
let saving = Promise.resolve();
function persist(note = 'Saved as draft') {
  if (!LIVE) {
    saveDraft(data);
    status(note);
    return;
  }
  status('Saving…');
  clearTimeout(saveTimer);
  const label = note.replace('as draft', '').replace('(draft)', '').trim();
  saveTimer = setTimeout(() => { saving = saving.then(() => pushToServer(label)); }, 400);
}
async function pushToServer(note) {
  try {
    const fresh = await api('/api/admin/content', { method: 'PUT', body: data });
    // keep any edits made while this save was on its way; only take the new version number
    data.rev = fresh.rev;
    published = structuredClone(fresh);
    status(`${note || 'Saved'}: live for everyone`);
  } catch (err) {
    if (err.status === 409) {
      await reloadFromServer();
      status(err.message);
      render();
      return;
    }
    status(`Not saved: ${err.message}`);
  }
}
async function reloadFromServer() {
  data = await api('/api/admin/content');
  published = structuredClone(data);
}
function status(text) {
  const el = document.getElementById('ad-status');
  if (el) { el.textContent = text; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 600); }
}
const changed = () => JSON.stringify(data) !== JSON.stringify(published);
const cats = () => [...new Set(data.pins.map((p) => p.category))].sort();
const nextId = (prefix, list) => {
  let n = list.length + 1;
  while (list.some((x) => x.id === `${prefix}${n}`)) n++;
  return `${prefix}${n}`;
};

// ------------------------------------------------------------ gate
function gate() {
  if (LIVE) return liveGate();
  app.innerHTML = `
  <main class="ad-gate">
    <form class="ad-gate-card" id="gate">
      ${mark(40)}
      <h1>Admin</h1>
      <p>Enter the admin password to choose what visitors see.</p>
      <input class="field" type="password" id="pw" placeholder="Password" autocomplete="current-password" aria-label="Password">
      <button class="btn btn-red btn-block" type="submit">Open admin</button>
      <p class="ad-err" id="gate-err" role="alert"></p>
      <p class="ad-small">The starting password is <b>admin</b>. Change it under Site &amp; publish.</p>
      <a class="ad-small" href="/">← Back to the site</a>
    </form>
  </main>`;
  document.getElementById('gate').addEventListener('submit', (e) => {
    e.preventDefault();
    const pw = document.getElementById('pw').value;
    if (pw === (data.settings?.adminPassword || 'admin')) {
      sessionStorage.setItem(SESSION, '1');
      render();
    } else {
      document.getElementById('gate-err').textContent = 'That password isn’t right.';
    }
  });
}

// The server version: a real admin account.
function liveGate(error = '') {
  app.innerHTML = `
  <main class="ad-gate">
    <form class="ad-gate-card" id="gate">
      ${mark(40)}
      <h1>Admin</h1>
      <p>Log in with the admin account to choose what visitors see.</p>
      <input class="field" type="email" id="em" placeholder="Admin email" autocomplete="username" aria-label="Admin email">
      <input class="field" type="password" id="pw" placeholder="Password" autocomplete="current-password" aria-label="Password">
      <button class="btn btn-red btn-block" type="submit">Log in</button>
      <p class="ad-err" id="gate-err" role="alert">${esc(error)}</p>
      <p class="ad-small">The first admin login is in the file <b>data/admin-login.txt</b> next to the server.</p>
      <a class="ad-small" href="/">← Back to the site</a>
    </form>
  </main>`;
  document.getElementById('gate').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('gate-err');
    try {
      const u = await logIn(document.getElementById('em').value, document.getElementById('pw').value);
      if (u?.role !== 'admin') { await logOut(); err.textContent = 'That account isn’t the admin.'; return; }
      await startLive();
    } catch (ex) {
      err.textContent = ex.message;
    }
  });
}

async function startLive() {
  await reloadFromServer();
  await refreshQueueCount();
  render();
}

async function refreshQueueCount() {
  try { queueCounts = (await api('/api/admin/submissions?status=pending')).counts; } catch (_) { /* shown on the tab */ }
}

// ------------------------------------------------------------ shell
function render() {
  const tabs = [['pins', 'Pins'], ['boards', 'Boards'], ['bulk', 'Add many'], ...(LIVE ? [['queue', `Review queue${queueCounts.pending ? ` (${queueCounts.pending})` : ''}`], ['curators', 'Curators']] : []), ['pages', 'Page sections'], ['feed', 'Feed rules'], ['site', LIVE ? 'Site & settings' : 'Site & publish']];
  app.innerHTML = `
  <header class="ad-top">
    <a href="/" class="ad-brand">${mark(24)}<span>${esc(data.site.name)} admin</span></a>
    <span class="ad-status" id="ad-status">${LIVE ? 'Changes save automatically and are live for everyone' : changed() ? 'Unpublished changes (previewing in this browser)' : 'Everything matches the published site'}</span>
    <div class="ad-top-r">
      <a class="btn btn-gray" href="/homefeed/" target="_blank">View site</a>
      ${LIVE ? '<button class="btn btn-gray" data-act="logout">Log out</button>' : '<button class="btn btn-red" data-act="publish">Publish…</button>'}
    </div>
  </header>
  <div class="ad-layout">
    <nav class="ad-tabs" role="tablist">
      ${tabs.map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" data-tab="${k}">${l}</button>`).join('')}
    </nav>
    <main class="ad-main" id="ad-main">${views[tab]()}</main>
  </div>
  <div id="ad-dialog"></div>`;
  bind();
}

// ------------------------------------------------------------ views
const views = {
  curators: curatorsView,

  pins() {
    const f = pinFilter.toLowerCase();
    const list = data.pins.filter((p) => !f || `${p.title} ${p.category}`.toLowerCase().includes(f));
    const shown = data.pins.filter((p) => p.visible !== false).length;
    return `
    <div class="ad-head"><div><h2>Pins</h2><p>${shown} of ${data.pins.length} pins are shown to visitors. Hidden pins disappear everywhere: the home feed, boards, search and page pictures.</p></div>
      <button class="btn btn-red" data-act="add-pin">Add pin</button></div>
    <div class="ad-bar">
      <input class="field ad-filter" id="pin-filter" placeholder="Filter pins by title or topic" value="${esc(pinFilter)}" aria-label="Filter pins">
      <button class="btn btn-gray" data-act="show-all">Show all</button>
      <button class="btn btn-gray" data-act="hide-all">Hide all</button>
    </div>
    ${list.length > 300 ? `<p class="ad-small" style="margin-bottom:12px">Showing the first 300 of ${list.length} matching pins. Use the filter to find others.</p>` : ''}
    <div class="ad-pins">
      ${list.slice(0, 300).map((p) => `
        <article class="ad-pin ${p.visible === false ? 'is-off' : ''}">
          <img alt="" src="${esc(safeUrl(p.image) || pinSrc(p))}">
          <div class="ad-pin-b">
            <h3>${esc(p.title)}</h3><span class="ad-tag">${esc(p.category)}</span>
            <div class="ad-pin-row">
              <label class="switch"><input type="checkbox" data-pin-vis="${esc(p.id)}" ${p.visible !== false ? 'checked' : ''}><span></span>${p.visible !== false ? 'Shown' : 'Hidden'}</label>
              <button class="ad-link" data-edit-pin="${esc(p.id)}">Edit</button>
            </div>
          </div>
        </article>`).join('') || '<p class="ad-empty">No pins match.</p>'}
    </div>`;
  },

  boards() {
    return `
    <div class="ad-head"><div><h2>Boards</h2><p>Choose which boards appear, where, and the three pins on each cover.</p></div>
      <button class="btn btn-red" data-act="add-board">Add board</button></div>
    <div class="ad-boards">
      ${data.boards.map((b) => `
        <article class="ad-board ${b.visible === false ? 'is-off' : ''}">
          <div class="ad-board-cover">${(b.cover || []).map((id) => { const p = data.pins.find((x) => x.id === id); return `<img alt="" src="${esc(p ? safeUrl(p.image) || pinSrc(p) : pinSrc(null))}">`; }).join('')}</div>
          <div class="ad-board-b">
            <h3>${esc(b.title)}</h3>
            <p class="ad-small">${esc(b.owner)} · ${esc(b.pinCount)} Pins · ${(b.places || []).map((pl) => PLACES.find((x) => x[0] === pl)?.[1]).filter(Boolean).join(', ') || 'Not placed on a page'}</p>
            <div class="ad-pin-row">
              <label class="switch"><input type="checkbox" data-board-vis="${esc(b.id)}" ${b.visible !== false ? 'checked' : ''}><span></span>${b.visible !== false ? 'Shown' : 'Hidden'}</label>
              <button class="ad-link" data-edit-board="${esc(b.id)}">Edit</button>
            </div>
          </div>
        </article>`).join('')}
    </div>`;
  },

  pages() {
    const block = (pageKey, title, fields) => {
      const pg = data.pages[pageKey] || {};
      const s = pg.sections || {};
      return `
      <section class="ad-card">
        <h3>${title}</h3>
        <div class="ad-switches">
          ${Object.entries(SECTION_LABELS[pageKey]).map(([k, l]) => `<label class="switch"><input type="checkbox" data-sec="${pageKey}.${k}" ${s[k] !== false ? 'checked' : ''}><span></span>${l}</label>`).join('')}
        </div>
        <div class="ad-fields">
          ${fields.map(([k, l]) => `<label class="ad-field"><span>${l}</span><input class="field" data-pagefield="${pageKey}.${k}" value="${esc(pg[k] || '')}"></label>`).join('')}
        </div>
      </section>`;
    };
    return `
    <div class="ad-head"><div><h2>Page sections</h2><p>Turn whole sections on or off and change their headings.</p></div></div>
    ${block('home', 'Start page', [['heroTitle', 'Main headline'], ['heroPrimary', 'Main button'], ['spotlightTitle', 'Spotlight heading'], ['spotlightText', 'Spotlight text'], ['boardsTitle', 'Board row heading'], ['featuresTitle', 'Highlights heading'], ['featuresText', 'Highlights text'], ['signupTitle', 'Sign-up band heading']])}
    ${block('ideas', 'Explore', [['title', 'Headline'], ['text', 'Text'], ['festiveTitle', 'First row heading'], ['featuredTitle', 'Featured row heading'], ['newTitle', 'Latest pins heading']])}
`;
  },

  feed() {
    const chosen = data.settings.homefeedCategories || [];
    return `
    <div class="ad-head"><div><h2>Feed rules</h2><p>Rules that apply across the whole site, on top of each pin’s Shown/Hidden switch.</p></div></div>
    <section class="ad-card">
      <h3>Topics in the home feed</h3>
      <p class="ad-small">Leave all unticked to show every topic. Tick some to show only those in the home feed.</p>
      <div class="ad-switches">${cats().map((c) => `<label class="check"><input type="checkbox" data-feedcat="${esc(c)}" ${chosen.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>
    </section>
    <section class="ad-card">
      <h3>Blocked words</h3>
      <p class="ad-small">Any pin or board whose title, description or topic contains one of these words is never shown. One word or phrase per line.</p>
      <textarea class="field ad-area" id="blocked" rows="5" placeholder="e.g. alcohol">${esc((data.settings.blockedWords || []).join('\n'))}</textarea>
    </section>
    <section class="ad-card">
      <h3>Allowed link sites</h3>
      <p class="ad-small">If you list any sites here, pins can only link to them (and their subdomains); other links are removed before kids see them. One site per line, e.g. pbskids.org. Leave empty to allow any link.</p>
      <textarea class="field ad-area" id="link-domains" rows="4" placeholder="e.g. pbskids.org">${esc((data.settings.allowedLinkDomains || []).join('\n'))}</textarea>
    </section>
    <section class="ad-card">
      <h3>Sign-in prompt</h3>
      <label class="switch"><input type="checkbox" id="login-prompt" ${data.settings.showLoginPrompt ? 'checked' : ''}><span></span>Show the log-in box when visitors open Explore (they can close it)</label>
    </section>`;
  },

  bulk() {
    return `
    <div class="ad-head"><div><h2>Add many</h2><p>Add lots of real content at once. New pins go to the top of the list${LIVE ? ' and appear on the site right away' : ' of your draft'}.</p></div></div>
    ${LIVE ? `
    <section class="ad-card">
      <h3>Upload pictures</h3>
      <p class="ad-small">Each picture becomes a pin, titled from its file name (you can edit titles afterwards). PNG, JPEG, GIF or WebP, up to 8 MB each.</p>
      <div class="ad-fields" style="margin-top:12px">
        <label class="ad-field"><span>Topic for these pins</span><input class="field" id="bu-cat" list="bu-cats" placeholder="e.g. Food"><datalist id="bu-cats">${cats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
        <label class="switch"><input type="checkbox" id="bu-visible" checked><span></span>Show them to visitors right away</label>
        <div class="ad-bar"><label class="btn btn-red ad-upload">Choose pictures…<input type="file" id="bu-files" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden></label></div>
        <p class="ad-small" id="bu-progress" role="status" aria-live="polite"></p>
      </div>
    </section>` : ''}
    <section class="ad-card">
      <h3>Paste a list</h3>
      <p class="ad-small">One pin per line, with the parts separated by a vertical bar <b>|</b>: <br><b>Title | picture address | topic | link | description</b><br>Only the title is required. Example:<br><code>Lemon olive oil cake | https://example.com/cake.jpg | Food | https://example.com/recipe | Bright and moist</code></p>
      <textarea class="field ad-area" id="bu-list" rows="8" placeholder="Title | https://… | Topic | https://… | Description"></textarea>
      <div class="ad-bar" style="margin-top:12px"><button class="btn btn-red" data-act="paste-import">Add these pins</button></div>
      <p class="ad-small" id="bu-list-msg" role="status" aria-live="polite"></p>
    </section>`;
  },

  queue() {
    return `
    <div class="ad-head"><div><h2>Review queue</h2><p>Ideas shared by visitors. Nothing appears on the site until you approve it.</p></div></div>
    <div class="ad-bar">${[['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Not approved']].map(([k, l]) => `<button class="btn ${queueStatus === k ? 'btn-red' : 'btn-gray'}" data-qstatus="${k}">${l}${queueCounts[k] ? ` (${queueCounts[k]})` : ''}</button>`).join('')}</div>
    <div id="queue-list" class="ad-queue"><p class="ad-empty">Loading…</p></div>`;
  },

  site() {
    if (LIVE) {
      return `
    <div class="ad-head"><div><h2>Site &amp; settings</h2><p>Changes save automatically and are live for everyone.</p></div></div>
    <section class="ad-card">
      <h3>Site</h3>
      <div class="ad-fields">
        <label class="ad-field"><span>Site name</span><input class="field" id="site-name" value="${esc(data.site.name)}"></label>
        <label class="ad-field"><span>Short description</span><input class="field" id="site-tag" value="${esc(data.site.tagline || '')}"></label>
      </div>
    </section>
    <section class="ad-card">
      <h3>Change your admin password</h3>
      <form class="ad-fields" id="pw-form">
        <input type="text" autocomplete="username" value="${esc(currentUser()?.email || '')}" hidden aria-hidden="true" tabindex="-1">
        <label class="ad-field"><span>Current password</span><input class="field" type="password" id="pw-cur" autocomplete="current-password"></label>
        <label class="ad-field"><span>New password (8 or more characters)</span><input class="field" type="password" id="pw-new" autocomplete="new-password"></label>
        <div class="ad-bar"><button class="btn btn-red" type="submit">Change password</button></div>
        <p class="ad-small" id="pw-msg" role="status" aria-live="polite"></p>
      </form>
    </section>
    <section class="ad-card">
      <h3>Backup</h3>
      <p class="ad-small">Download everything visitors see (pins, boards, page text, rules) as one file. Loading a file replaces the current content for everyone.</p>
      <div class="ad-bar" style="margin-top:12px"><button class="btn btn-gray" data-act="download">Download backup</button>
        <label class="btn btn-gray ad-upload">Load a backup file<input type="file" id="import" accept="application/json,.json" hidden></label></div>
    </section>
    <section class="ad-card">
      <h3>AI assistant access (MCP)</h3>
      <p class="ad-small">Connect an AI assistant (for example Claude) to run the site for you: it can do everything on this page except change your password or manage these keys. Each key works until you revoke it, and every action it takes is listed below.</p>
      <div id="mcp-body" style="margin-top:12px"><p class="ad-empty">Loading…</p></div>
    </section>`;
    }
    return `
    <div class="ad-head"><div><h2>Site &amp; publish</h2><p>Your changes save automatically as a draft in this browser and preview on every page here. Visitors only see them after you publish.</p></div></div>
    <section class="ad-card">
      <h3>Site</h3>
      <div class="ad-fields">
        <label class="ad-field"><span>Site name</span><input class="field" id="site-name" value="${esc(data.site.name)}"></label>
        <label class="ad-field"><span>Short description</span><input class="field" id="site-tag" value="${esc(data.site.tagline || '')}"></label>
        <label class="ad-field"><span>Admin password</span><input class="field" id="site-pw" type="text" value="${esc(data.settings.adminPassword || '')}"></label>
      </div>
      <p class="ad-small">This password keeps casual visitors out of this page. It is not strong security, because the site has no server.</p>
    </section>
    <section class="ad-card">
      <h3>Publish</h3>
      <ol class="ad-steps">
        <li>Download the content file below.</li>
        <li>Replace the file named <b>content.json</b> at the top of your published site with it (no rebuild needed).</li>
        <li>Reload the site: every visitor now sees exactly this content.</li>
      </ol>
      <div class="ad-bar"><button class="btn btn-red" data-act="download">Download content file</button>
        <label class="btn btn-gray ad-upload">Load a content file<input type="file" id="import" accept="application/json,.json" hidden></label></div>
    </section>
    <section class="ad-card">
      <h3>Undo</h3>
      <div class="ad-bar"><button class="btn btn-gray" data-act="discard">Discard draft (go back to published)</button>
        <button class="btn btn-gray" data-act="logout">Lock admin</button></div>
    </section>`;
  },
};

// ------------------------------------------------------------ dialogs
function dialog(html) {
  const host = document.getElementById('ad-dialog');
  host.innerHTML = `<div class="modal"><div class="modal-scrim" data-close></div><div class="modal-body"><div class="ad-dlg">${html}</div></div></div>`;
  host.querySelectorAll('[data-close]').forEach((x) => x.addEventListener('click', () => { host.innerHTML = ''; editing = null; }));
  return host;
}

function pinDialog(pin) {
  editing = pin;
  const host = dialog(`
    <h2>${data.pins.includes(pin) ? 'Edit pin' : 'New pin'}</h2>
    <div class="ad-dlg-grid">
      <img id="dlg-prev" alt="" src="${esc(safeUrl(pin.image) || pinSrc(pin))}">
      <div class="ad-fields">
        <label class="ad-field"><span>Title</span><input class="field" id="f-title" value="${esc(pin.title)}"></label>
        <label class="ad-field"><span>Picture address (https://…). Leave empty for a soft illustration.</span><input class="field" id="f-image" value="${esc(pin.image)}" placeholder="https://example.com/photo.jpg"></label>
        ${LIVE ? '<div class="ad-bar" style="margin:0"><label class="btn btn-gray ad-upload">Upload a picture<input type="file" id="f-file" accept="image/png,image/jpeg,image/gif,image/webp" hidden></label><span class="ad-small" id="f-up-msg" role="status"></span></div>' : ''}
        <label class="ad-field"><span>Topic</span><input class="field" id="f-cat" list="cat-list" value="${esc(pin.category)}"><datalist id="cat-list">${cats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
        <label class="ad-field"><span>Description</span><textarea class="field ad-area" id="f-desc" rows="3">${esc(pin.description)}</textarea></label>
        <label class="ad-field"><span>Link (optional)</span><input class="field" id="f-link" value="${esc(pin.link)}" placeholder="https://"></label>
        <label class="ad-field"><span>Shape</span><select class="field" id="f-ratio">${[[1, 'Square'], [1.25, 'Slightly tall'], [1.5, 'Tall'], [1.78, 'Very tall']].map(([v, l]) => `<option value="${v}" ${Math.abs((pin.ratio || 1.5) - v) < 0.13 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
    </div>
    <div class="ad-dlg-actions">
      ${data.pins.includes(pin) ? '<button class="btn btn-gray ad-danger" id="f-del">Delete pin</button>' : ''}
      <span style="flex:1"></span><button class="btn btn-gray" data-close>Cancel</button><button class="btn btn-red" id="f-save">Save</button>
    </div>`);
  const imgIn = host.querySelector('#f-image');
  imgIn.addEventListener('input', () => {
    const u = safeUrl(imgIn.value);
    host.querySelector('#dlg-prev').src = u || pinSrc(pin);
  });
  host.querySelector('#f-file')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    const msg = host.querySelector('#f-up-msg');
    if (!f) return;
    msg.textContent = 'Uploading…';
    try {
      imgIn.value = await uploadPicture(f);
      host.querySelector('#dlg-prev').src = imgIn.value;
      msg.textContent = 'Uploaded.';
    } catch (err) {
      msg.textContent = err.message;
    }
  });
  host.querySelector('#f-save').addEventListener('click', () => {
    const title = host.querySelector('#f-title').value.trim();
    if (!title) { host.querySelector('#f-title').focus(); return; }
    const image = imgIn.value.trim();
    if (image && !safeUrl(image)) { alert('The picture address should start with https://'); return; }
    Object.assign(pin, {
      title,
      image,
      category: host.querySelector('#f-cat').value.trim() || 'General',
      description: host.querySelector('#f-desc').value.trim(),
      link: host.querySelector('#f-link').value.trim(),
      ratio: Number(host.querySelector('#f-ratio').value),
    });
    if (!data.pins.includes(pin)) data.pins.unshift(pin);
    host.innerHTML = '';
    persist('Pin saved as draft');
    render();
  });
  host.querySelector('#f-del')?.addEventListener('click', () => {
    if (!confirm(LIVE ? `Delete “${pin.title}” for good? (Hiding it instead keeps it for later.)` : `Delete “${pin.title}”? You can still discard the draft to get it back.`)) return;
    data.pins = data.pins.filter((p) => p !== pin);
    host.innerHTML = '';
    persist('Pin deleted (draft)');
    render();
  });
}

function boardDialog(board) {
  const choices = [...data.pins.filter((p) => (board.cover || []).includes(p.id)), ...data.pins.filter((p) => !(board.cover || []).includes(p.id)).slice(0, 600)];
  const opts = (sel) => choices.map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.title)}${p.visible === false ? ' (hidden)' : ''}</option>`).join('');
  const host = dialog(`
    <h2>${data.boards.includes(board) ? 'Edit board' : 'New board'}</h2>
    <div class="ad-fields">
      <label class="ad-field"><span>Title</span><input class="field" id="b-title" value="${esc(board.title)}"></label>
      <div class="ad-3">
        <label class="ad-field"><span>Shown as made by</span><input class="field" id="b-owner" value="${esc(board.owner)}"></label>
        <label class="ad-field"><span>Pin count shown</span><input class="field" id="b-count" type="number" min="0" value="${esc(board.pinCount)}"></label>
        <label class="ad-field"><span>Age shown</span><input class="field" id="b-age" value="${esc(board.age)}"></label>
      </div>
      <label class="ad-field"><span>Topic (the board page lists approved pins of this topic)</span><input class="field" id="b-cat" list="cat-list2" value="${esc(board.category)}"><datalist id="cat-list2">${cats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <div class="ad-3">${[0, 1, 2].map((i) => `<label class="ad-field"><span>Cover pin ${i + 1}</span><select class="field" data-cover="${i}">${opts((board.cover || [])[i])}</select></label>`).join('')}</div>
      <div class="ad-field"><span>Show on</span><div class="ad-switches">${PLACES.map(([k, l]) => `<label class="check"><input type="checkbox" data-place="${k}" ${(board.places || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
    </div>
    <div class="ad-dlg-actions">
      ${data.boards.includes(board) ? '<button class="btn btn-gray ad-danger" id="b-del">Delete board</button>' : ''}
      <span style="flex:1"></span><button class="btn btn-gray" data-close>Cancel</button><button class="btn btn-red" id="b-save">Save</button>
    </div>`);
  host.querySelector('#b-save').addEventListener('click', () => {
    const title = host.querySelector('#b-title').value.trim();
    if (!title) { host.querySelector('#b-title').focus(); return; }
    Object.assign(board, {
      title,
      owner: host.querySelector('#b-owner').value.trim(),
      pinCount: Number(host.querySelector('#b-count').value) || 0,
      age: host.querySelector('#b-age').value.trim(),
      category: host.querySelector('#b-cat').value.trim(),
      cover: [...host.querySelectorAll('[data-cover]')].map((s) => s.value),
      places: [...host.querySelectorAll('[data-place]:checked')].map((c) => c.dataset.place),
    });
    if (!data.boards.includes(board)) data.boards.push(board);
    host.innerHTML = '';
    persist('Board saved as draft');
    render();
  });
  host.querySelector('#b-del')?.addEventListener('click', () => {
    if (!confirm(`Delete board “${board.title}”?`)) return;
    data.boards = data.boards.filter((b) => b !== board);
    host.innerHTML = '';
    persist('Board deleted (draft)');
    render();
  });
}

function publishDialog() {
  const host = dialog(`
    <h2>Publish your changes</h2>
    <p class="ad-p">This site has no server, so publishing is one file swap:</p>
    <ol class="ad-steps"><li>Download the content file.</li><li>Replace <b>content.json</b> at the top of your published site with it.</li><li>Reload: every visitor now sees exactly what you chose.</li></ol>
    <div class="ad-dlg-actions"><span style="flex:1"></span><button class="btn btn-gray" data-close>Close</button><button class="btn btn-red" id="dl">Download content file</button></div>`);
  host.querySelector('#dl').addEventListener('click', download);
}

function download() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = LIVE ? `mosaic-backup-${new Date().toISOString().slice(0, 10)}.json` : 'content.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  status(LIVE ? 'Backup downloaded' : 'Downloaded content.json');
}

// ------------------------------------------------------------ review queue
async function loadQueue() {
  const el = document.getElementById('queue-list');
  if (!el) return;
  try {
    const { submissions, counts } = await api(`/api/admin/submissions?status=${queueStatus}`);
    queueCounts = counts;
    el.innerHTML = submissions.length
      ? submissions.map((s) => `
        <article class="ad-q" data-sub="${esc(s.id)}">
          <img alt="" src="${esc(safeUrl(s.pin.image))}">
          <div class="ad-q-b">
            ${s.status === 'pending'
              ? `<label class="ad-field"><span>Title</span><input class="field" data-q-title value="${esc(s.pin.title)}"></label>
                 <label class="ad-field"><span>Topic</span><input class="field" data-q-cat list="q-cats" value="${esc(s.pin.category)}"></label>`
              : `<h3>${esc(s.pin.title)}</h3><span class="ad-tag">${esc(s.pin.category)}</span>`}
            ${s.pin.description ? `<p class="ad-q-desc">${esc(s.pin.description)}</p>` : ''}
            ${s.pin.link ? `<p class="ad-small">Link: <a href="${esc(safeUrl(s.pin.link))}" target="_blank" rel="noopener noreferrer">${esc(s.pin.link)}</a></p>` : ''}
            <p class="ad-small">Shared by ${esc(s.email)} on ${new Date(s.created).toLocaleString()}</p>
            ${s.status === 'pending'
              ? `<div class="ad-bar" style="margin:8px 0 0"><button class="btn btn-red" data-approve>Approve</button><button class="btn btn-gray" data-reject>Don’t approve</button></div>`
              : `<p class="ad-small">${s.status === 'approved' ? 'Approved: on the site' : `Not approved${s.note ? `: ${esc(s.note)}` : ''}`}</p>`}
          </div>
        </article>`).join('') + `<datalist id="q-cats">${cats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`
      : `<p class="ad-empty">${queueStatus === 'pending' ? 'Nothing waiting for review.' : 'Nothing here yet.'}</p>`;
    el.querySelectorAll('[data-sub]').forEach((card) => {
      const id = card.dataset.sub;
      card.querySelector('[data-approve]')?.addEventListener('click', async () => {
        try {
          await saving;
          await api(`/api/admin/submissions/${id}/approve`, { method: 'POST', body: { title: card.querySelector('[data-q-title]').value, category: card.querySelector('[data-q-cat]').value } });
          await reloadFromServer();
          status('Idea approved: it’s on the site');
          await refreshQueueCount();
          render();
        } catch (err) { status(err.message); }
      });
      card.querySelector('[data-reject]')?.addEventListener('click', async () => {
        const note = prompt('Optional: a short reason the person will see (or leave empty).') ?? null;
        if (note === null) return;
        try {
          await api(`/api/admin/submissions/${id}/reject`, { method: 'POST', body: { note } });
          status('Idea not approved');
          await refreshQueueCount();
          render();
        } catch (err) { status(err.message); }
      });
    });
  } catch (err) {
    el.innerHTML = `<p class="ad-empty">${esc(err.message)}</p>`;
  }
}

// ------------------------------------------------------------ assistant keys (MCP)
async function loadMcp(justCreated = null) {
  const el = document.getElementById('mcp-body');
  if (!el) return;
  const endpoint = `${location.origin}/mcp`;
  try {
    const { tokens, log } = await api('/api/admin/tokens');
    el.innerHTML = `
      ${justCreated ? `
      <div class="ad-key-new" role="status">
        <p><b>Your new key for “${esc(justCreated.name)}”.</b> Copy it now: it won’t be shown again.</p>
        <div class="ad-copy"><code id="mcp-key">${esc(justCreated.token)}</code><button class="btn btn-gray" data-copy="mcp-key">Copy</button></div>
        <p class="ad-small" style="margin-top:12px"><b>Claude Code:</b> run this in a terminal</p>
        <div class="ad-copy"><code id="mcp-cmd">claude mcp add --transport http mosaic-admin ${esc(endpoint)} --header "Authorization: Bearer ${esc(justCreated.token)}"</code><button class="btn btn-gray" data-copy="mcp-cmd">Copy</button></div>
        <p class="ad-small" style="margin-top:12px"><b>Other assistants:</b> add a remote MCP server with the address <code>${esc(endpoint)}</code> and the header <code>Authorization: Bearer</code> followed by the key. Apps that only run local programs can use the bridge described in the site’s guide.</p>
      </div>` : ''}
      <form class="ad-bar" id="mcp-new">
        <input class="field ad-filter" id="mcp-name" maxlength="60" placeholder="Name this key, e.g. “Claude on my laptop”" aria-label="Key name">
        <button class="btn btn-red" type="submit">Create key</button>
      </form>
      ${tokens.length ? `<table class="ad-table"><thead><tr><th>Key</th><th>Created</th><th>Last used</th><th></th></tr></thead><tbody>
        ${tokens.map((t) => `<tr><td>${esc(t.name)}</td><td>${new Date(t.created).toLocaleDateString()}</td><td>${t.lastUsed ? new Date(t.lastUsed).toLocaleString() : 'Never'}</td><td><button class="ad-link ad-danger" data-revoke="${esc(t.id)}">Revoke</button></td></tr>`).join('')}
      </tbody></table>` : '<p class="ad-small">No keys yet.</p>'}
      <h4 class="ad-sub">Recent assistant actions</h4>
      ${log.length ? `<ul class="ad-log">${log.map((l) => `<li><span>${new Date(l.time).toLocaleString()}</span> <b>${esc(l.key)}</b> ${esc(l.tool.replace(/_/g, ' '))}${l.detail ? `: ${esc(l.detail)}` : ''} ${l.ok ? '' : '<em>(refused)</em>'}</li>`).join('')}</ul>` : '<p class="ad-small">Nothing yet.</p>'}`;
    el.querySelector('#mcp-new').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const created = await api('/api/admin/tokens', { method: 'POST', body: { name: el.querySelector('#mcp-name').value } });
        loadMcp(created);
      } catch (err) { status(err.message); }
    });
    el.querySelectorAll('[data-revoke]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Revoke this key? Any assistant using it stops working at once.')) return;
      await api(`/api/admin/tokens/${b.dataset.revoke}`, { method: 'DELETE' });
      loadMcp();
    }));
    el.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      const text = document.getElementById(b.dataset.copy).textContent;
      try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch (_) { b.textContent = 'Select and copy'; }
    }));
  } catch (err) {
    el.innerHTML = `<p class="ad-empty">${esc(err.message)}</p>`;
  }
}

// ------------------------------------------------------------ bulk adding
function parseList(text) {
  return text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [title = '', image = '', category = '', link = '', ...rest] = line.split('|').map((x) => x.trim());
    return { title, image, category, link, description: rest.join(' | ') };
  }).filter((p) => p.title);
}

async function addPins(pins) {
  if (LIVE) {
    await saving;
    const r = await api('/api/admin/import', { method: 'POST', body: { pins } });
    await reloadFromServer();
    return r;
  }
  const fresh = pins.map((p, i) => ({
    id: nextId('p', data.pins), title: p.title.slice(0, 200), category: p.category || 'General',
    image: safeUrl(p.image) ? p.image : '', palette: PALETTES[(data.pins.length + i) % PALETTES.length],
    ratio: 1.5, link: /^https?:\/\//i.test(p.link || '') ? p.link : '', description: p.description || '', visible: p.visible !== false,
  }));
  fresh.reverse().forEach((p) => data.pins.unshift(p));
  persist('Pins added as draft');
  return { added: fresh.length, skipped: 0 };
}

const titleFromFile = (name) => name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase()) || 'Untitled';

// ------------------------------------------------------------ events
function bind() {
  app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
  app.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => actions[b.dataset.act]?.()));
  const filter = document.getElementById('pin-filter');
  filter?.addEventListener('input', () => {
    pinFilter = filter.value;
    const pos = filter.selectionStart;
    render();
    const f2 = document.getElementById('pin-filter');
    f2.focus();
    f2.setSelectionRange(pos, pos);
  });
  app.querySelectorAll('[data-pin-vis]').forEach((c) => c.addEventListener('change', () => {
    const p = data.pins.find((x) => x.id === c.dataset.pinVis);
    p.visible = c.checked;
    persist(c.checked ? `“${p.title}” is shown` : `“${p.title}” is hidden`);
    render();
  }));
  app.querySelectorAll('[data-edit-pin]').forEach((b) => b.addEventListener('click', () => pinDialog(data.pins.find((x) => x.id === b.dataset.editPin))));
  app.querySelectorAll('[data-board-vis]').forEach((c) => c.addEventListener('change', () => {
    const bd = data.boards.find((x) => x.id === c.dataset.boardVis);
    bd.visible = c.checked;
    persist();
    render();
  }));
  app.querySelectorAll('[data-edit-board]').forEach((b) => b.addEventListener('click', () => boardDialog(data.boards.find((x) => x.id === b.dataset.editBoard))));
  app.querySelectorAll('[data-sec]').forEach((c) => c.addEventListener('change', () => {
    const [pg, k] = c.dataset.sec.split('.');
    data.pages[pg].sections = { ...(data.pages[pg].sections || {}), [k]: c.checked };
    persist();
  }));
  app.querySelectorAll('[data-pagefield]').forEach((i) => i.addEventListener('change', () => {
    const [pg, k] = i.dataset.pagefield.split('.');
    data.pages[pg][k] = i.value;
    persist();
  }));
  app.querySelectorAll('[data-feedcat]').forEach((c) => c.addEventListener('change', () => {
    data.settings.homefeedCategories = [...app.querySelectorAll('[data-feedcat]:checked')].map((x) => x.dataset.feedcat);
    persist();
  }));
  document.getElementById('blocked')?.addEventListener('change', (e) => {
    data.settings.blockedWords = e.target.value.split('\n').map((w) => w.trim()).filter(Boolean);
    persist();
  });
  document.getElementById('link-domains')?.addEventListener('change', (e) => {
    data.settings.allowedLinkDomains = e.target.value.split('\n').map((w) => w.trim()).filter(Boolean);
    persist();
  });
  document.getElementById('login-prompt')?.addEventListener('change', (e) => { data.settings.showLoginPrompt = e.target.checked; persist(); });
  document.getElementById('site-name')?.addEventListener('change', (e) => { data.site.name = e.target.value.trim() || 'Mosaic'; persist(); render(); });
  document.getElementById('site-tag')?.addEventListener('change', (e) => { data.site.tagline = e.target.value; persist(); });
  document.getElementById('site-pw')?.addEventListener('change', (e) => { data.settings.adminPassword = e.target.value || 'admin'; persist('Password changed (publish to apply it everywhere)'); });
  document.getElementById('import')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const next = JSON.parse(await file.text());
      if (!Array.isArray(next.pins) || !Array.isArray(next.boards)) throw new Error('missing pins or boards');
      if (LIVE && !confirm('Replace everything visitors see with this file?')) return;
      data = { ...next, rev: data.rev };
      persist(LIVE ? 'Backup loaded' : 'Content file loaded as draft');
      render();
    } catch (err) {
      alert(`That file couldn’t be read as content (${err.message}).`);
    }
  });
  document.getElementById('pw-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('pw-msg');
    try {
      await api('/api/password', { method: 'POST', body: { current: document.getElementById('pw-cur').value, next: document.getElementById('pw-new').value } });
      msg.textContent = 'Password changed. You can now delete the admin-login.txt file.';
      e.target.reset();
    } catch (err) { msg.textContent = err.message; }
  });
  app.querySelectorAll('[data-qstatus]').forEach((b) => b.addEventListener('click', () => { queueStatus = b.dataset.qstatus; render(); }));
  if (tab === 'queue') loadQueue();
  if (tab === 'curators') bindCurators(app);
  if (tab === 'site' && LIVE) loadMcp();
  document.getElementById('bu-files')?.addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    const prog = document.getElementById('bu-progress');
    const category = document.getElementById('bu-cat').value.trim() || 'General';
    const visible = document.getElementById('bu-visible').checked;
    const pins = [];
    const failed = [];
    for (const [i, f] of files.entries()) {
      prog.textContent = `Uploading ${i + 1} of ${files.length}: ${f.name}`;
      try { pins.push({ title: titleFromFile(f.name), image: await uploadPicture(f), category, visible }); }
      catch (err) { failed.push(`${f.name} (${err.message})`); }
    }
    if (pins.length) {
      try {
        const r = await addPins(pins);
        status(`${r.added} pins added`);
      } catch (err) { failed.push(err.message); }
    }
    render();
    const p2 = document.getElementById('bu-progress');
    if (p2) p2.textContent = `${pins.length} added.${failed.length ? ` Not added: ${failed.join('; ')}` : ''}`;
  });
}

const actions = {
  'add-pin': () => pinDialog({ id: nextId('p', data.pins), title: '', category: cats()[0] || 'General', image: '', palette: PALETTES[data.pins.length % PALETTES.length], ratio: 1.5, link: '', description: '', visible: true }),
  'add-board': () => boardDialog({ id: nextId('b', data.boards), title: '', category: cats()[0] || 'General', owner: data.site.name, pinCount: 0, age: 'new', cover: data.pins.slice(0, 3).map((p) => p.id), places: ['home'], visible: true }),
  'show-all': () => { data.pins.forEach((p) => { p.visible = true; }); persist('All pins shown'); render(); },
  'hide-all': () => { if (confirm('Hide every pin? Visitors will see empty spaces until you show some again.')) { data.pins.forEach((p) => { p.visible = false; }); persist('All pins hidden'); render(); } },
  publish: publishDialog,
  download,
  discard: () => { if (confirm('Throw away all unpublished changes?')) { clearDraft(); data = structuredClone(published); render(); status('Draft discarded'); } },
  logout: async () => {
    if (LIVE) { await saving; await logOut(); liveGate(); return; }
    sessionStorage.removeItem(SESSION);
    gate();
  },
  'paste-import': async () => {
    const box = document.getElementById('bu-list');
    const msg = document.getElementById('bu-list-msg');
    const pins = parseList(box.value);
    if (!pins.length) { msg.textContent = 'Nothing to add yet: put one pin per line, starting with its title.'; return; }
    try {
      const r = await addPins(pins);
      render();
      const m2 = document.getElementById('bu-list-msg');
      if (m2) m2.textContent = `${r.added} pins added${r.skipped ? `, ${r.skipped} skipped` : ''}.`;
    } catch (err) { msg.textContent = err.message; }
  },
};

if (LIVE) {
  if (currentUser()?.role === 'admin') startLive().catch((err) => liveGate(err.message));
  else liveGate();
} else if (sessionStorage.getItem(SESSION)) render(); else gate();
