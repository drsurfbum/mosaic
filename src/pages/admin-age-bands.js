// Admin "Age bands" tab: what each age band hides. A parent puts each kid in a band, then
// can override any of it for their own kid. Mosaic's safety rules apply to every band and
// can't be loosened here or by parents.
import '../kid-filters.css';
import { esc } from '../ui.js';
import { api } from '../api.js';

const lc = (s) => String(s || '').toLowerCase();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function ageBandsView() {
  return `
  <div class="ad-head"><div><h2>Age bands</h2><p>Each kid is in an age band their parent picks. Choose what each band hides here. Parents can change any of it for their own kid, both ways. Every band starts out hiding nothing, and the site’s blocked words and safety rules always apply on top.</p></div></div>
  <div id="ab-list"><p class="ad-empty">Loading…</p></div>`;
}

export async function loadAgeBands() {
  const el = document.getElementById('ab-list');
  if (!el) return;
  let data;
  try { data = await api('/api/admin/age-bands'); } catch (err) { el.innerHTML = `<p class="ad-empty">${esc(err.message)}</p>`; return; }
  const notes = {};

  async function save(id, body, note) {
    try {
      const r = await api(`/api/admin/age-bands/${id}`, { method: 'POST', body });
      data.bands = data.bands.map((b) => (b.id === id ? { ...b, ...r.band } : b));
      notes[id] = note || 'Saved.';
    } catch (err) { notes[id] = `!${err.message}`; }
    draw();
  }

  function card(b) {
    const hides = (t) => b.hideTopics.some((x) => lc(x) === lc(t));
    const note = notes[b.id] || '';
    return `
    <section class="ad-card ab-card" data-band="${esc(b.id)}">
      <h3>${esc(b.label)} <span class="ad-small">· ${plural(b.kids, 'kid')}</span></h3>
      <p class="ad-small">Tap a topic to hide it from kids in this band.</p>
      <div class="kf-chips">${data.topics.map((t) => `<button type="button" class="kf-chip ${hides(t.name) ? 'is-off' : 'is-on'}" data-topic="${esc(t.name)}" aria-pressed="${hides(t.name) ? 'false' : 'true'}"><i aria-hidden="true">${hides(t.name) ? '✕' : '✓'}</i><span><b>${esc(t.name)}</b><small>${plural(t.tiles, 'tile')}</small></span></button>`).join('')}</div>
      <p class="ad-small" style="margin-top:14px">Words to hide (in a tile’s title, description or steps)</p>
      <div class="kf-chips">${b.words.map((w) => `<span class="kf-chip is-off kf-mine"><i aria-hidden="true">✕</i><span>${esc(w)}</span><button type="button" data-drop-word="${esc(w)}" aria-label="Stop hiding ${esc(w)}">Remove</button></span>`).join('')}</div>
      <form class="kf-add" data-add-word novalidate>
        <label class="ad-field"><span>Hide a word</span><input class="field" maxlength="60" autocomplete="off" autocapitalize="none" placeholder="e.g. makeup"></label>
        <button class="btn btn-gray" type="submit">Hide word</button>
      </form>
      <p class="cr-msg ${note.startsWith('!') ? 'is-error' : ''}" role="status" aria-live="polite">${esc(note.replace(/^!/, ''))}</p>
    </section>`;
  }

  function draw() {
    el.innerHTML = data.bands.map(card).join('');
    for (const k of Object.keys(notes)) delete notes[k];
    el.querySelectorAll('.ab-card').forEach((c) => {
      const b = data.bands.find((x) => x.id === c.dataset.band);
      c.querySelectorAll('[data-topic]').forEach((x) => x.addEventListener('click', () => {
        const t = x.dataset.topic;
        const on = b.hideTopics.some((y) => lc(y) === lc(t));
        save(b.id, { hideTopics: on ? b.hideTopics.filter((y) => lc(y) !== lc(t)) : [...b.hideTopics, t] }, on ? `${t} is shown to ${b.label} now.` : `${t} is hidden from ${b.label} now.`);
      }));
      c.querySelectorAll('[data-drop-word]').forEach((x) => x.addEventListener('click', () => save(b.id, { words: b.words.filter((w) => w !== x.dataset.dropWord) })));
      c.querySelector('[data-add-word]').addEventListener('submit', (e) => {
        e.preventDefault();
        const w = e.target.querySelector('input').value.trim();
        if (w) save(b.id, { words: [...b.words, w] }, `Tiles with “${w}” are hidden from ${b.label} now.`);
      });
    });
  }
  draw();
}
