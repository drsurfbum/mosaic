// "What Olive sees" on My family: the kid's age band, then the parent's own choices on top.
// The age band (set up by the admin) hides some topics and words; a parent can show a topic
// the band hides, hide one it shows, let a word through, add words, and show hidden tiles
// again. The server does the filtering; this page only edits the choices.
import './kid-filters.css';
import { api } from './api.js';
import { esc } from './ui.js';
import { pinSrc } from './images.js';

const lc = (s) => String(s || '').toLowerCase();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function filtersBox(box, kid, { kidsCount = 1, onChange } = {}) {
  if (!box) return;
  let f;
  try { f = await api(`/api/family/kids/${encodeURIComponent(kid.id)}/filters`); } catch (err) { box.innerHTML = `<p class="cr-msg is-error">${esc(err.message)}</p>`; return; }
  let note = '';
  let busy = false;

  const band = () => f.bands.find((b) => b.id === f.band) || { label: '', hideTopics: [], words: [] };
  const bandHides = (t) => band().hideTopics.some((x) => lc(x) === lc(t));
  const has = (list, t) => list.some((x) => lc(x) === lc(t));
  const hiddenTopic = (t) => (bandHides(t) && !has(f.showTopics, t)) || has(f.hideTopics, t);

  async function save(body, done) {
    if (busy) return;
    busy = true;
    try {
      f = await api(`/api/family/kids/${encodeURIComponent(kid.id)}/filters`, { method: 'POST', body });
      note = done || 'Saved. It takes effect the next time a page opens on their device.';
      onChange?.(f);
    } catch (err) { note = `!${err.message}`; }
    busy = false;
    draw();
  }

  function draw() {
    const name = kid.displayName;
    const b = band();
    const topicChip = (t) => {
      const off = hiddenTopic(t.name);
      const why = off ? (has(f.hideTopics, t.name) ? 'you hid it' : 'age band') : (bandHides(t.name) ? 'you allowed it' : '');
      return `<button type="button" class="kf-chip ${off ? 'is-off' : 'is-on'}" data-topic="${esc(t.name)}" aria-pressed="${off ? 'false' : 'true'}">
        <i aria-hidden="true">${off ? '✕' : '✓'}</i><span><b>${esc(t.name)}</b>${why ? `<small>${esc(why)}</small>` : ''}</span></button>`;
    };
    const bandWord = (w) => {
      const allowed = has(f.allowWords, w);
      return `<button type="button" class="kf-chip kf-word ${allowed ? 'is-on' : 'is-off'}" data-band-word="${esc(w)}" aria-pressed="${allowed ? 'true' : 'false'}">
        <i aria-hidden="true">${allowed ? '✓' : '✕'}</i><span><b>${esc(w)}</b><small>${allowed ? 'you allowed it' : 'age band'}</small></span></button>`;
    };
    box.innerHTML = `
      <h3 class="fam-h">What ${esc(name)} sees</h3>
      <p class="kf-sum"><b>${f.hidden.total ? `${plural(f.hidden.total, 'tile')} hidden` : 'Nothing hidden'}</b> of ${plural(f.live, 'tile')} on Mosaic${f.hidden.total ? ` (${[f.hidden.topic && `${f.hidden.topic} by topic`, f.hidden.word && `${f.hidden.word} by word`, f.hidden.tile && `${f.hidden.tile} one by one`].filter(Boolean).join(', ')})` : ''}.</p>
      <p class="cr-sub">These are on top of Mosaic’s safety rules, which always apply and can’t be turned off.</p>

      <label class="ad-field kf-band"><span>Age band</span>
        <select class="field" data-band>
          <option value="" ${!f.band ? 'selected' : ''}>No age band</option>
          ${f.bands.map((x) => `<option value="${esc(x.id)}" ${x.id === f.band ? 'selected' : ''}>${esc(x.label)}${x.hideTopics.length || x.words.length ? '' : ' (hides nothing yet)'}</option>`).join('')}
        </select></label>
      <p class="cr-sub">${f.band ? (b.hideTopics.length || b.words.length ? `The ${esc(b.label)} band hides ${[b.hideTopics.length && plural(b.hideTopics.length, 'topic'), b.words.length && plural(b.words.length, 'word')].filter(Boolean).join(' and ')}. You can change any of it below.` : `The ${esc(b.label)} band doesn’t hide anything yet.`) : 'Pick a band to start from the choices Mosaic made for that age.'}</p>

      <h4 class="kf-h">Topics</h4>
      <p class="cr-sub">Tap a topic to show or hide it for ${esc(name)}.</p>
      <div class="kf-chips">${f.topics.length ? f.topics.map(topicChip).join('') : '<p class="cr-empty">No topics yet.</p>'}</div>

      <h4 class="kf-h">Words</h4>
      <p class="cr-sub">Tiles with these words in the title, description or steps are hidden.${b.words.length ? ' Tap an age band word to let it through.' : ''}</p>
      ${b.words.length ? `<div class="kf-chips">${b.words.map(bandWord).join('')}</div>` : ''}
      <div class="kf-chips">${f.words.map((w) => `<span class="kf-chip is-off kf-mine"><i aria-hidden="true">✕</i><span>${esc(w)}</span><button type="button" data-drop-word="${esc(w)}" aria-label="Stop hiding ${esc(w)}">Remove</button></span>`).join('')}</div>
      <form class="kf-add" data-add-word novalidate>
        <label class="ad-field"><span>Hide another word</span><input class="field" maxlength="60" autocomplete="off" autocapitalize="none" placeholder="e.g. spiders"></label>
        <button class="btn btn-gray" type="submit">Hide word</button>
      </form>

      <h4 class="kf-h">Tiles you hid (${f.hiddenTiles.length})</h4>
      ${f.hiddenTiles.length ? `<ul class="kf-tiles">${f.hiddenTiles.map((t) => `<li><img alt="" src="${esc(/^\/uploads\//.test(t.image) ? t.image : pinSrc({ id: t.id, title: t.title, ratio: 1 }))}" loading="lazy"><span>${esc(t.title)}</span><button type="button" class="btn btn-gray btn-sm" data-unhide="${esc(t.id)}">Show again</button></li>`).join('')}</ul>`
        : `<p class="cr-sub">To hide a single tile, open it, tap <b>•••</b>, then <b>Hide from my kids</b>.</p>`}

      ${kidsCount > 1 ? `<div class="kf-all"><button type="button" class="btn btn-gray" data-all>Use these topics and words for all my kids</button><span class="cr-sub">Each kid keeps their own age band and hidden tiles.</span></div>` : ''}
      <p class="cr-msg ${note.startsWith('!') ? 'is-error' : ''}" role="status" aria-live="polite">${esc(note.replace(/^!/, ''))}${f.updatedBy && !note ? `Last changed by ${esc(f.updatedBy)}.` : ''}</p>`;
    note = '';

    box.querySelector('[data-band]').addEventListener('change', (e) => {
      const pick = f.bands.find((x) => x.id === e.target.value);
      save({ band: e.target.value }, pick ? `${name} is in the ${pick.label} band now.` : 'Age band taken off.');
    });
    box.querySelectorAll('[data-topic]').forEach((el) => el.addEventListener('click', () => {
      const t = el.dataset.topic;
      let show = f.showTopics.filter((x) => lc(x) !== lc(t));
      let hide = f.hideTopics.filter((x) => lc(x) !== lc(t));
      if (hiddenTopic(t)) { if (bandHides(t)) show = [...show, t]; } else if (!has(f.showTopics, t)) hide = [...hide, t];
      save({ showTopics: show, hideTopics: hide }, hiddenTopic(t) ? `${t} is shown to ${name} now.` : `${t} is hidden from ${name} now.`);
    }));
    box.querySelectorAll('[data-band-word]').forEach((el) => el.addEventListener('click', () => {
      const w = el.dataset.bandWord;
      const allow = has(f.allowWords, w) ? f.allowWords.filter((x) => lc(x) !== lc(w)) : [...f.allowWords, w];
      save({ allowWords: allow });
    }));
    box.querySelectorAll('[data-drop-word]').forEach((el) => el.addEventListener('click', () => save({ words: f.words.filter((x) => x !== el.dataset.dropWord) })));
    box.querySelector('[data-add-word]').addEventListener('submit', (e) => {
      e.preventDefault();
      const w = e.target.querySelector('input').value.trim();
      if (!w) return;
      save({ words: [...f.words, w] }, `Tiles with “${w}” are hidden from ${name} now.`);
    });
    box.querySelectorAll('[data-unhide]').forEach((el) => el.addEventListener('click', () => save({ hideTiles: f.hiddenTiles.map((t) => t.id).filter((id) => id !== el.dataset.unhide) }, 'That tile is back.')));
    box.querySelector('[data-all]')?.addEventListener('click', () => save({ showTopics: f.showTopics, hideTopics: f.hideTopics, words: f.words, allowWords: f.allowWords, allKids: true }, 'Copied to all your kids.'));
  }
  draw();
}
