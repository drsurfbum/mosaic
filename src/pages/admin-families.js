// Admin "Families" tab: invite parents, see every family, pause an account, make a
// password reset link for a parent.
// Mosaic has no open sign-up. A parent joins with an invite code made here, then makes
// their own kids' accounts and can see everything those kids do.
import { esc } from '../ui.js';
import { api } from '../api.js';

const when = (t) => (t ? new Date(t).toLocaleDateString() : 'never');

export function familiesView() {
  return `
  <div class="ad-head"><div><h2>Families</h2><p>Only invited parents can join. Each parent makes their kids’ accounts and can see everything their kids do. Kids never need an email address.</p></div></div>
  <section class="ad-card">
    <h3>Invite a parent</h3>
    <p class="ad-small">Make a code and send the parent the link. Each code works once, for 14 days.</p>
    <form class="ad-inv" id="inv-form">
      <label class="ad-field"><span>Who it’s for (only you see this)</span><input class="field" id="inv-note" maxlength="120" placeholder="e.g. Maya’s mom"></label>
      <button class="btn btn-red" type="submit">Make invite</button>
    </form>
    <div id="inv-list" style="margin-top:16px"><p class="ad-empty">Loading…</p></div>
  </section>
  <section class="ad-card">
    <h3>Families</h3>
    <div id="fam-list"><p class="ad-empty">Loading…</p></div>
  </section>`;
}

export async function loadFamilies() {
  const invEl = document.getElementById('inv-list');
  const famEl = document.getElementById('fam-list');
  if (!invEl || !famEl) return;
  let data;
  try { data = await api('/api/admin/families'); } catch (err) { famEl.innerHTML = `<p class="ad-empty">${esc(err.message)}</p>`; return; }
  // Invite links open the first-timer guide, which carries the code on to /join/.
  const link = (code) => `${location.origin}/guide/?code=${code}`;
  const open = data.invites.filter((i) => i.status === 'open');
  invEl.innerHTML = open.length
    ? `<table class="ad-table"><thead><tr><th>For</th><th>Link to send</th><th>Expires</th><th></th></tr></thead><tbody>
      ${open.map((i) => `<tr><td>${esc(i.note || '—')}</td><td><span class="ad-code">${esc(link(i.code))}</span> <button class="ad-link" data-copy="${esc(link(i.code))}">Copy</button></td><td>${esc(when(i.expires))}</td><td><button class="ad-link" data-cancel="${esc(i.code)}">Cancel</button></td></tr>`).join('')}
      </tbody></table>`
    : '<p class="ad-small">No open invites.</p>';
  famEl.innerHTML = data.parents.length
    ? data.parents.map((p) => `
      <div class="ad-fam">
        <h4>${esc(p.displayName)} <span class="ad-small">${esc(p.email)} · joined ${esc(when(p.created))} · last log-in ${esc(when(p.lastLogin))}</span>
          ${p.paused ? '<span class="ad-tag">Paused</span>' : ''}
          <button class="ad-link" data-pause="${esc(p.id)}" data-paused="${p.paused ? '1' : ''}">${p.paused ? 'Unpause' : 'Pause family'}</button>
          ${p.paused ? '' : `<button class="ad-link" data-reset-link="${esc(p.id)}">Password reset link</button>`}</h4>
        <div class="ad-small" data-reset-out="${esc(p.id)}" hidden></div>
        ${p.kids.length ? `<ul>${p.kids.map((k) => `<li>${esc(k.displayName)} <span class="ad-small">@${esc(k.username)} · ${k.tiles.approved} approved, ${k.tiles.pending} waiting, ${k.tiles.rejected} not approved${k.paused ? ' · paused' : ''}</span>
          <button class="ad-link" data-pause="${esc(k.id)}" data-paused="${k.paused ? '1' : ''}">${k.paused ? 'Unpause' : 'Pause'}</button>
          ${(k.parents || []).length > 1 ? `<span class="ad-small">· parents: ${esc(k.parents.map((x) => x.displayName).join(', '))}</span>` : ''}
          ${(k.parents || []).some((x) => x.id === p.id && !x.creator) ? `<button class="ad-link" data-unshare="${esc(k.id)}" data-parent="${esc(p.id)}">Remove ${esc(p.displayName)} as a parent</button>` : ''}</li>`).join('')}</ul>` : '<p class="ad-small">No kid accounts yet.</p>'}
      </div>`).join('')
    : '<p class="ad-small">No families yet. Make an invite above.</p>';

  const form = document.getElementById('inv-form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/invites', { method: 'POST', body: { note: document.getElementById('inv-note').value } });
      document.getElementById('inv-note').value = '';
      loadFamilies();
    } catch (err) { alert(err.message); }
  };
  invEl.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch (_) { b.textContent = 'Select and copy'; }
  }));
  invEl.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/admin/invites/${b.dataset.cancel}`, { method: 'DELETE' });
    loadFamilies();
  }));
  // For a parent who forgot their password when reset emails aren't set up (or didn't arrive).
  famEl.querySelectorAll('[data-reset-link]').forEach((b) => b.addEventListener('click', async () => {
    const out = famEl.querySelector(`[data-reset-out="${b.dataset.resetLink}"]`);
    try {
      const { link, hours } = await api(`/api/admin/users/${b.dataset.resetLink}/reset-link`, { method: 'POST' });
      const full = location.origin + link;
      out.hidden = false;
      out.innerHTML = `Send this link to the parent yourself (by text or in person). It works once, for ${hours} hours, and replaces any earlier link: <span class="ad-code">${esc(full)}</span> <button class="ad-link" type="button">Copy</button>`;
      out.querySelector('button').addEventListener('click', async (e) => {
        try { await navigator.clipboard.writeText(full); e.target.textContent = 'Copied'; } catch (_) { e.target.textContent = 'Select and copy'; }
      });
    } catch (err) { alert(err.message); }
  }));
  famEl.querySelectorAll('[data-unshare]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Remove this parent from the kid’s account? They won’t see it any more.')) return;
    try {
      await api(`/api/admin/kids/${b.dataset.unshare}/parents/${b.dataset.parent}`, { method: 'DELETE' });
      loadFamilies();
    } catch (err) { alert(err.message); }
  }));
  famEl.querySelectorAll('[data-pause]').forEach((b) => b.addEventListener('click', async () => {
    try {
      await api(`/api/admin/users/${b.dataset.pause}/pause`, { method: 'POST', body: { paused: !b.dataset.paused } });
      loadFamilies();
    } catch (err) { alert(err.message); }
  }));
}
