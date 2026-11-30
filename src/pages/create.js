import '../styles.css';
import '../create.css';
import { loadContent, hasBackend, approvedPins } from '../store.js';
import { api, uploadPicture } from '../api.js';
import { currentUser } from '../auth.js';
import { esc, safeUrl, appShell, bindOpeners, bindForms, bindSearch, setTitle } from '../ui.js';

const content = await loadContent();
setTitle(content, 'Share an idea');
const user = currentUser();
const topics = [...new Set(approvedPins(content).map((p) => p.category))].sort();

const STATUS = {
  pending: ['Waiting for review', 'st-wait'],
  approved: ['Approved: it’s on the site', 'st-ok'],
  rejected: ['Not approved', 'st-no'],
};

function body() {
  if (!hasBackend()) {
    return `<div class="cr-card cr-note"><h1>Share an idea</h1>
      <p>Sharing ideas needs the site’s server. It isn’t running in this preview, so new ideas can’t be sent for review here.</p></div>`;
  }
  if (!user) {
    return `<div class="cr-card cr-note"><h1>Share an idea</h1>
      <p>Log in or sign up to share an idea. Every idea is reviewed by the site’s admin before it appears for everyone.</p>
      <div class="cr-actions"><button class="btn btn-red" data-open="signup">Sign up</button><button class="btn btn-gray" data-open="login">Log in</button></div></div>`;
  }
  return `
  <form class="cr-card cr-form" id="cr-form" novalidate aria-label="Share an idea">
    <h1>Share an idea</h1>
    <p class="cr-sub">The admin reviews every idea before it appears on the site.</p>
    <div class="cr-grid">
      <label class="cr-drop" id="cr-drop">
        <input type="file" id="cr-file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
        <img id="cr-preview" alt="" hidden>
        <span id="cr-drop-text"><b>Choose a picture</b><br>or drag it here (PNG, JPEG, GIF or WebP, up to 8 MB)</span>
      </label>
      <div class="cr-fields">
        <label class="ad-field"><span>Or paste a picture address</span><input class="field" id="cr-url" placeholder="https://…"></label>
        <label class="ad-field"><span>Title</span><input class="field" id="cr-title" maxlength="200" required></label>
        <label class="ad-field"><span>Description</span><textarea class="field ad-area" id="cr-desc" rows="3" maxlength="2000"></textarea></label>
        <label class="ad-field"><span>Topic</span><input class="field" id="cr-topic" list="cr-topics" maxlength="60" placeholder="e.g. Food"><datalist id="cr-topics">${topics.map((t) => `<option value="${esc(t)}">`).join('')}</datalist></label>
        <label class="ad-field"><span>Link (optional)</span><input class="field" id="cr-link" placeholder="https://"></label>
        <button class="btn btn-red" type="submit" id="cr-send">Send for review</button>
        <p class="cr-msg" id="cr-msg" role="status" aria-live="polite"></p>
      </div>
    </div>
  </form>
  <section class="cr-card" aria-label="Your ideas">
    <h2>Your ideas</h2>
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
          <img alt="" src="${esc(safeUrl(s.pin.image))}">
          <div><h3>${esc(s.pin.title)}</h3><span class="cr-status ${cls}">${esc(label)}</span>
          ${s.status === 'rejected' && s.note ? `<p class="cr-reason">${esc(s.note)}</p>` : ''}
          <p class="cr-date">${new Date(s.created).toLocaleDateString()}</p></div></article>`;
      }).join('')
      : '<p class="cr-empty">You haven’t shared any ideas yet.</p>';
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
  let chosen = null;
  const show = (f) => {
    chosen = f;
    preview.src = URL.createObjectURL(f);
    preview.hidden = false;
    document.getElementById('cr-drop-text').hidden = true;
  };
  file.addEventListener('change', () => file.files[0] && show(file.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('is-over');
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) show(f);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const send = document.getElementById('cr-send');
    msg.className = 'cr-msg';
    const title = document.getElementById('cr-title').value.trim();
    const url = document.getElementById('cr-url').value.trim();
    if (!title) { msg.textContent = 'Give your idea a title.'; msg.classList.add('is-error'); return; }
    if (!chosen && !/^https?:\/\//i.test(url)) { msg.textContent = 'Add a picture: choose a file or paste an https:// address.'; msg.classList.add('is-error'); return; }
    send.disabled = true;
    msg.textContent = chosen ? 'Uploading your picture…' : 'Sending…';
    try {
      const image = chosen ? await uploadPicture(chosen) : url;
      await api('/api/submissions', {
        method: 'POST',
        body: {
          title,
          image,
          description: document.getElementById('cr-desc').value,
          category: document.getElementById('cr-topic').value,
          link: document.getElementById('cr-link').value,
        },
      });
      form.reset();
      chosen = null;
      preview.hidden = true;
      document.getElementById('cr-drop-text').hidden = false;
      msg.textContent = 'Thanks! Your idea was sent for review.';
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
