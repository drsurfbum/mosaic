// "Feedback" tab on the admin page: notes from families and curators sent with the "Tell us" button.
import { api } from '../api.js';
import { esc } from '../ui.js';

export function feedbackView() {
  return `
  <div class="ad-head"><div><h2>Feedback</h2>
    <p>Notes people sent with the “Tell us” button, newest first. Mark one done once you’ve dealt with it.</p></div></div>
  <section class="ad-card"><ul class="ad-log fb-list" id="fb-list"><li class="ad-empty">Loading…</li></ul></section>`;
}

export async function bindFeedback(root = document) {
  const list = root.querySelector('#fb-list');
  if (!list) return;
  async function load() {
    try {
      const { feedback } = await api('/api/admin/feedback');
      list.innerHTML = feedback.length
        ? feedback.map((f) => `
          <li class="${f.done ? 'is-done' : ''}">
            <div><b>${esc(f.from)}</b> <span class="ad-small">(${esc(f.role)}) · ${esc(new Date(f.at).toLocaleString())}${f.page ? ` · on ${esc(f.page)}` : ''}</span></div>
            <p style="white-space:pre-wrap;margin:6px 0">${esc(f.message)}</p>
            <button class="btn btn-gray" data-fb="${esc(f.id)}">${f.done ? 'Mark not done' : 'Mark done'}</button>
          </li>`).join('')
        : '<li class="ad-empty">No feedback yet.</li>';
    } catch (err) {
      list.innerHTML = `<li class="ad-err">${esc(err.message)}</li>`;
    }
  }
  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-fb]');
    if (!b) return;
    b.disabled = true;
    try { await api(`/api/admin/feedback/${b.dataset.fb}`, { method: 'POST' }); } finally { load(); }
  });
  load();
}
