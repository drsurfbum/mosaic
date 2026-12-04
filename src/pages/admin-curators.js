// "Curators" tab on the admin page: make logins for the grown-ups who add tiles,
// reset their passwords, remove them, and see what they've been adding.
import { api } from '../api.js';
import { esc } from '../ui.js';

export function curatorsView() {
  return `
  <div class="ad-head"><div><h2>Curators</h2>
    <p>Curators are trusted grown-ups who add tiles for the kids at <a class="ad-link" href="/curator/" target="_blank">${esc(location.origin)}/curator/</a>. Pictures they bring in through the Import inbox wait there until a curator approves them; pictures the checks hold back need you. Tiles they add one by one on “Add tiles” go live right away unless the content bans refuse them. You can hide or edit any tile under Tiles.</p></div></div>
  <section class="ad-card">
    <h3>Add a curator</h3>
    <form class="ad-3 cu-admin-form" id="cur-form">
      <label class="ad-field"><span>Their name (shown to other curators)</span><input class="field" id="cur-name" placeholder="e.g. Jenny" required></label>
      <label class="ad-field"><span>Their email (used to log in)</span><input class="field" type="email" id="cur-email" placeholder="jenny@example.com" required></label>
      <div class="ad-field"><span>&nbsp;</span><button class="btn btn-red" type="submit">Make curator login</button></div>
    </form>
    <p class="ad-err" id="cur-err" role="alert"></p>
    <div id="cur-new"></div>
  </section>
  <section class="ad-card">
    <h3>Curators</h3>
    <div id="cur-list"><p class="ad-empty">Loading…</p></div>
  </section>
  <section class="ad-card">
    <h3>Recent curator activity</h3>
    <p class="ad-small">Includes tiles the content bans refused, so you can see what was tried.</p>
    <ul class="ad-log" id="cur-log"></ul>
  </section>`;
}

function showPassword(el, name, email, password) {
  el.innerHTML = `
  <div class="ad-key-new">
    <b>Login for ${esc(name)}</b>. Send them these details yourself (by text or in person). The password is shown only now; they’ll be asked to choose their own the first time they log in.
    <div class="ad-copy"><code>Page: ${esc(location.origin)}/curator/ · Email: ${esc(email)} · Starting password: ${esc(password)}</code><button class="btn btn-gray" type="button" id="cur-copy">Copy</button></div>
  </div>`;
  el.querySelector('#cur-copy').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(el.querySelector('code').textContent); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select and copy it'; }
  });
}

const when = (t) => new Date(t).toLocaleString();
const ACTION = { added: 'added', refused: 'was refused', edited: 'edited', deleted: 'deleted', 'added topic': 'added topic', 'added board': 'made board', 'approved held': 'approved a held-back picture anyway:' };

export async function bindCurators(root = document) {
  const list = root.querySelector('#cur-list');
  const logEl = root.querySelector('#cur-log');
  const fresh = root.querySelector('#cur-new');
  if (!list) return;

  async function load() {
    try {
      const { curators, log } = await api('/api/admin/curators');
      list.innerHTML = curators.length
        ? `<table class="ad-table"><thead><tr><th>Name</th><th>Email</th><th>Tiles added</th><th></th></tr></thead><tbody>
          ${curators.map((c) => `<tr data-id="${esc(c.id)}"><td>${esc(c.name)}${c.mustChangePassword ? ' <span class="ad-small">(hasn’t logged in yet)</span>' : ''}</td><td>${esc(c.email)}</td><td>${c.tiles}</td>
            <td style="text-align:right;white-space:nowrap"><button class="ad-link" data-reset>New password</button> &nbsp; <button class="ad-link ad-danger" data-remove>Remove</button></td></tr>`).join('')}
          </tbody></table>`
        : '<p class="ad-empty">No curators yet. Add one above.</p>';
      logEl.innerHTML = log.length
        ? log.map((e) => `<li><span>${esc(when(e.at))}</span> · <b>${esc(e.name)}</b> ${esc(ACTION[e.action] || e.action)}${e.title ? ` “${esc(e.title)}”` : ''}${e.why ? `. Why: “${esc(e.why)}”.` : ''}${e.reasons?.length ? ` <em>${e.why ? 'The check said: ' : ''}${esc(e.reasons.join(' '))}</em>` : ''}</li>`).join('')
        : '<li class="ad-empty">Nothing yet.</li>';
      list.querySelectorAll('tr[data-id]').forEach((row) => {
        const c = curators.find((x) => x.id === row.dataset.id);
        row.querySelector('[data-reset]').addEventListener('click', async () => {
          if (!confirm(`Make a new starting password for ${c.name}? Their old password stops working and they’re logged out.`)) return;
          try {
            const { password } = await api(`/api/admin/curators/${c.id}/reset`, { method: 'POST' });
            showPassword(fresh, c.name, c.email, password);
            load();
          } catch (err) { alert(err.message); }
        });
        row.querySelector('[data-remove]').addEventListener('click', async () => {
          if (!confirm(`Remove ${c.name}’s curator login? The tiles they added stay on the site.`)) return;
          try { await api(`/api/admin/curators/${c.id}`, { method: 'DELETE' }); load(); } catch (err) { alert(err.message); }
        });
      });
    } catch (err) {
      list.innerHTML = `<p class="ad-empty">${esc(err.message)}</p>`;
    }
  }

  root.querySelector('#cur-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = root.querySelector('#cur-err');
    err.textContent = '';
    const name = root.querySelector('#cur-name').value.trim();
    const email = root.querySelector('#cur-email').value.trim();
    try {
      const r = await api('/api/admin/curators', { method: 'POST', body: { name, email } });
      showPassword(fresh, r.curator.name, r.curator.email, r.password);
      e.target.reset();
      load();
    } catch (ex) { err.textContent = ex.message; }
  });
  load();
}
