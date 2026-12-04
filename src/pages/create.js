import '../styles.css';
import '../create.css';
import { loadContent, approvedPins } from '../store.js';
import { api, uploadPicture } from '../api.js';
import { currentUser } from '../auth.js';
import { esc, safeUrl, appShell, bindOpeners, bindForms, bindSearch, setTitle } from '../ui.js';

const content = await loadContent();
setTitle(content, 'Add a tile');
const user = currentUser();
const topics = [...new Set(approvedPins(content).map((p) => p.category))].sort();

const MAX = 10; // pictures on one tile, the first is the cover

const STATUS = {
  pending: ['Waiting for a grown-up to check it', 'st-wait'],
  approved: ['Approved: everyone can see it', 'st-ok'],
  rejected: ['Not approved', 'st-no'],
};

function body() {
  return `
  <form class="cr-card cr-form" id="cr-form" novalidate aria-label="Add a tile">
    <h1>Add a tile</h1>
    <p class="cr-sub">Only you can see your new tile until a grown-up checks it. Then everyone on Mosaic can see it.</p>
    <div class="cr-grid">
      <div class="cr-left">
      <label class="cr-drop" id="cr-drop">
        <input type="file" id="cr-file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden>
        <img id="cr-preview" alt="" hidden>
        <span id="cr-drop-text"><b>Choose a picture</b><br>or a few, to swipe through (up to ${MAX}).<br>PNG, JPEG, GIF or WebP, up to 8 MB each.</span>
      </label>
      <div class="cr-more" id="cr-more" hidden></div>
      </div>
      <div class="cr-fields">
        <label class="ad-field"><span>Title</span><input class="field" id="cr-title" maxlength="200" required></label>
        <label class="ad-field"><span>Description</span><textarea class="field ad-area" id="cr-desc" rows="3" maxlength="2000"></textarea></label>
        <label class="ad-field"><span>Topic</span><input class="field" id="cr-topic" list="cr-topics" maxlength="60" placeholder="e.g. Food"><datalist id="cr-topics">${topics.map((t) => `<option value="${esc(t)}">`).join('')}</datalist></label>
        <button class="btn btn-red" type="submit" id="cr-send">Send to be checked</button>
        <p class="cr-msg" id="cr-msg" role="status" aria-live="polite"></p>
      </div>
    </div>
  </form>
  <section class="cr-card" aria-label="Your tiles">
    <h2>Your tiles</h2>
    <div id="cr-list" class="cr-list"><p class="cr-empty">Loading…</p></div>
  </section>`;
}

document.getElementById('app').innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${appShell(content, 'create')}
  <main id="main" class="app-main cr-main" role="main">${body()}</main>
`;
bindOpeners(content);
bindForms();
bindSearch(content);

async function loadMine() {
  const el = document.getElementById('cr-list');
  if (!el) return;
  try {
    const { submissions } = await api('/api/submissions/mine');
    el.innerHTML = submissions.length
      ? submissions.map((s) => {
        const [label, cls] = STATUS[s.status] || [s.status, ''];
        return `<article class="cr-item">
          <img alt="" src="${esc(safeUrl(s.pin.image))}">${s.pin.pictures?.length ? `<span class="cr-count">${s.pin.pictures.length + 1}</span>` : ''}
          <div><h3>${esc(s.pin.title)}</h3><span class="cr-status ${cls}">${esc(label)}</span>
          ${s.status === 'rejected' && s.note ? `<p class="cr-reason">${esc(s.note)}</p>` : ''}
          ${s.status === 'pending' ? '<p class="cr-date">Only you (and your parent) can see this for now.</p>' : ''}
          <p class="cr-date">${new Date(s.created).toLocaleDateString()}</p></div></article>`;
      }).join('')
      : '<p class="cr-empty">You haven’t added any tiles yet.</p>';
  } catch (err) {
    el.innerHTML = `<p class="cr-empty">${esc(err.message)}</p>`;
  }
}

const form = document.getElementById('cr-form');
if (form) {
  const file = document.getElementById('cr-file');
  const drop = document.getElementById('cr-drop');
  const preview = document.getElementById('cr-preview');
  const msg = document.getElementById('cr-msg');
  // The pictures picked so far: the first is the cover, the rest are swiped through.
  let chosen = [];
  const more = document.getElementById('cr-more');
  const paint = () => {
    const urls = chosen.map((f) => URL.createObjectURL(f));
    preview.hidden = !chosen.length;
    if (chosen.length) preview.src = urls[0];
    document.getElementById('cr-drop-text').hidden = !!chosen.length;
    more.hidden = !chosen.length;
    more.innerHTML = chosen.length
      ? `${urls.map((u, i) => `<figure class="cr-thumb${i ? '' : ' is-cover'}"><img alt="" src="${u}"><button type="button" data-x="${i}" aria-label="Take out picture ${i + 1}">✕</button>${i ? '' : '<figcaption>Cover</figcaption>'}</figure>`).join('')}
        ${chosen.length < MAX ? '<label class="cr-thumb cr-add">＋<span>More</span><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden data-more></label>' : ''}`
      : '';
    more.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => { chosen.splice(Number(b.dataset.x), 1); paint(); }));
    more.querySelector('[data-more]')?.addEventListener('change', (e) => show([...e.target.files]));
  };
  const show = (files) => {
    const pics = files.filter((f) => f.type.startsWith('image/'));
    if (chosen.length + pics.length > MAX) { msg.textContent = `A tile can have up to ${MAX} pictures.`; msg.classList.add('is-error'); }
    chosen = [...chosen, ...pics].slice(0, MAX);
    paint();
  };
  file.addEventListener('change', () => { show([...file.files]); file.value = ''; });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('is-over');
    show([...e.dataTransfer.files]);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const send = document.getElementById('cr-send');
    msg.className = 'cr-msg';
    const title = document.getElementById('cr-title').value.trim();
    if (!title) { msg.textContent = 'Give your tile a title.'; msg.classList.add('is-error'); return; }
    if (!chosen.length) { msg.textContent = 'Choose a picture for your tile.'; msg.classList.add('is-error'); return; }
    send.disabled = true;
    try {
      const urls = [];
      for (let i = 0; i < chosen.length; i++) {
        msg.textContent = chosen.length > 1 ? `Uploading picture ${i + 1} of ${chosen.length}…` : 'Uploading your picture…';
        urls.push(await uploadPicture(chosen[i]));
      }
      const [image, ...pictures] = urls;
      const { submission } = await api('/api/submissions', {
        method: 'POST',
        body: {
          title,
          image,
          pictures,
          description: document.getElementById('cr-desc').value,
          category: document.getElementById('cr-topic').value,
        },
      });
      form.reset();
      chosen = [];
      paint();
      if (submission.status === 'rejected') {
        msg.textContent = submission.note;
        msg.classList.add('is-error');
      } else {
        msg.textContent = 'Thanks! A grown-up will check your tile soon.';
      }
      loadMine();
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.add('is-error');
    } finally {
      send.disabled = false;
    }
  });
  loadMine();
}
