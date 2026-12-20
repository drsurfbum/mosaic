// The parent's page: make kid accounts, and see everything each kid does on Mosaic.
// Nothing a kid does here is hidden from their parent: saved tiles, every tile they
// shared (including ones the filter turned down), and a log of their activity.
import '../styles.css';
import '../create.css';
import '../family.css';
import { loadContent } from '../store.js';
import { currentUser } from '../auth.js';
import { api } from '../api.js';
import { pinSrc } from '../images.js';
import { filtersBox } from '../kid-filters-ui.js';
import { esc, icon, appShell, bindOpeners, bindForms, bindSearch, setTitle } from '../ui.js';
import { canParent } from '../modebar.js';

const content = await loadContent();
setTitle(content, 'My family');
const me = currentUser();
const app = document.getElementById('app');
let kids = [];
let time = { pinSet: false, kids: {} }; // screen time, from /api/family/time
let openKid = new URLSearchParams(location.search).get('kid') || '';

const STATUS = {
  pending: ['Waiting for review', 'st-wait'],
  approved: ['Approved', 'st-ok'],
  rejected: ['Not approved', 'st-no'],
};
const when = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'never');
const ACTIVITY = {
  login: 'Logged in',
  'saved tile': 'Saved a tile',
  'unsaved tile': 'Removed a saved tile',
  'made board': 'Made a board',
  'renamed board': 'Renamed a board',
  'deleted board': 'Deleted a board',
  'saved tile to board': 'Saved a tile to a board',
  'removed tile from board': 'Took a tile off a board',
  'uploaded picture': 'Uploaded a picture',
  'shared tile': 'Shared a tile for review',
  'tile turned down by filter': 'A tile was turned down by the filter',
  'tile approved': 'A tile was approved',
  'tile not approved': 'A tile was not approved',
  // {by} is "you" or the other parent's name; {whose} is "your" or "Sam’s".
  'password changed by parent': 'Password changed by {by}',
  'paused by parent': 'Account paused by {by}',
  'unpaused by parent': 'Account unpaused by {by}',
  'time limit reached': 'Screen time ran out; Mosaic locked',
  'locked by parent': 'Mosaic locked by {by}',
  'unlocked by parent': 'Unlocked by {by}',
  'unlocked with parent PIN': 'Unlocked with {whose} PIN',
  'time limit set by parent': 'Time for this sitting set by {by}',
  'time limit set with parent PIN': 'Time for this sitting set with {whose} PIN',
  'time limit changed by parent': 'Everyday time limit changed by {by}',
  'wrong parent PIN': 'Someone typed a wrong parent PIN',
  'opened link': 'Opened a link to an allowed site',
  'opened link with parent PIN': 'Opened a link with {whose} PIN',
  'parent added': '{parent} joined as a parent (invited by {by})',
  'parent removed': '{parent} was removed as a parent by {by}',
  'parent left': '{parent} stopped being a parent here',
  'filters changed by parent': 'What they see was changed by {by}',
  'tile hidden by parent': 'A tile was hidden from them by {by}',
  'tile shown again by parent': 'A hidden tile was shown again by {by}',
  'picked interests': 'Picked their interests',
  'cleared interests': 'Cleared their interests (For you shows everything)',
  'earned room goal': 'Earned a My Room goal',
  'asked for room goal': 'Asked you to say yes to a My Room goal',
  'room goal given by parent': 'My Room goal given by {by}',
  'room goal not yet': 'My Room goal marked “not yet” by {by}',
  'room grew': 'Their room grew',
  'room turned off by parent': 'My Room turned off by {by}',
  'room turned on by parent': 'My Room turned on by {by}',
};
const activityText = (x) => {
  const by = x.by || 'a parent';
  return (ACTIVITY[x.type] || x.type)
    .replace('{by}', by)
    .replace('{whose}', by === 'you' ? 'your' : `${by}’s`)
    .replace('{parent}', x.parent || 'A parent');
};
const otherParents = (k) => (k.parents || []).filter((p) => p.id !== me.id);
const STEPS = Array.from({ length: 10 }, (_, i) => (i + 1) * 15);
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
function timeLine(t) {
  if (!t) return '';
  if (t.locked) return `<span class="cr-status st-no">Locked</span>`;
  const left = Math.ceil(t.remainingMs / 60e3);
  return t.active ? `<span class="cr-status st-ok">On now · ${esc(dur(left))} left</span>` : '';
}
const tileName = (id) => content.pins.find((p) => p.id === id)?.title;

function shell(inner) {
  app.innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${appShell(content, 'family')}
  <main id="main" class="app-main cr-main fam" role="main">${inner}</main>`;
  bindOpeners(content);
  bindForms();
  bindSearch(content);
}

if (!canParent(me)) {
  shell(`<div class="cr-card cr-note"><h1>My family</h1><p>This page is for parents. ${me.role === 'kid' ? 'Ask your parent if you need help with your account.' : ''}</p></div>`);
} else {
  await load();
}

async function load() {
  try {
    [{ kids }, time] = await Promise.all([api('/api/family'), api('/api/family/time')]);
  } catch (err) {
    shell(`<div class="cr-card"><p class="cr-msg is-error">${esc(err.message)}</p></div>`);
    return;
  }
  render();
}

function kidRow(k) {
  return `
  <article class="fam-kid ${k.paused ? 'is-paused' : ''}">
    <div class="fam-avatar" aria-hidden="true">${esc(k.displayName[0].toUpperCase())}</div>
    <div class="fam-kid-b">
      <h3>${esc(k.displayName)} <span class="fam-user">@${esc(k.username)}</span>${k.paused ? ' <span class="cr-status st-no">Paused</span>' : ''} ${timeLine(time.kids[k.id])}${k.roomAsks ? ` <span class="cr-status st-wait">${k.roomAsks} My Room ${k.roomAsks === 1 ? 'goal' : 'goals'} to check</span>` : ''}</h3>
      ${otherParents(k).length ? `<p class="fam-meta">Shared with ${esc(otherParents(k).map((p) => p.displayName).join(', '))}</p>` : ''}
      <p class="fam-meta">${k.band ? `Age band: ${esc(k.band)} · ` : ''}Screen time: ${esc(dur(time.kids[k.id]?.maxMin || 60))} at a time · Last log-in: ${esc(when(k.lastLogin))} · ${k.saved} saved · ${k.tiles.approved} approved, ${k.tiles.pending} waiting, ${k.tiles.rejected} not approved</p>
    </div>
    <div class="fam-kid-acts">
      ${k.paused ? '' : `<button class="btn btn-gray" type="button" data-switch-account="${esc(k.id)}" title="Hand this device to ${esc(k.displayName)}">Switch to ${esc(k.displayName)}</button>`}
      <button class="btn ${openKid === k.id ? 'btn-red' : 'btn-gray'}" data-open-kid="${esc(k.id)}">${openKid === k.id ? 'Hide' : 'See everything'}</button>
    </div>
  </article>`;
}

function render() {
  shell(`
  <section class="cr-card">
    <h1>${esc(me.displayName)}’s family</h1>
    <p class="cr-sub">You can see everything your kids do on Mosaic: the tiles they save, the boards they make, every tile they share (even ones that weren’t approved), and when they log in. There are no hidden or private tiles.</p>
    <div class="fam-kids">${kids.length ? kids.map(kidRow).join('') : '<p class="cr-empty">No kid accounts yet. Add one below.</p>'}</div>
    ${kids.length ? partnerInvite() : ''}
  </section>
  ${openKid && kids.some((k) => k.id === openKid) ? '<section class="cr-card" id="fam-audit" aria-live="polite"><p class="cr-empty">Loading…</p></section>' : ''}
  <section class="cr-card" id="fam-pin-card">
    <h2>Parent PIN</h2>
    <p class="cr-sub">${time.pinSet ? 'Your PIN is set.' : 'Set a 4 to 6 number PIN.'} When screen time runs out, Mosaic locks on your kid’s device until you enter it. You also use it to set a shorter time before handing a device over: tap the timer in the corner of their screen, then “Grown-ups”. Don’t share it with your kids.</p>
    <button class="btn btn-gray" id="pin-open" type="button">${time.pinSet ? 'Change PIN' : 'Set PIN'}</button>
    <form class="fam-form" id="pin-form" hidden novalidate>
      <label class="ad-field"><span>New PIN (4 to 6 numbers)</span><input class="field" id="pin-new" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></label>
      <label class="ad-field"><span>Your password (to confirm it’s you)</span><input class="field" id="pin-pass" type="password" autocomplete="current-password"></label>
      <div><button class="btn btn-red" type="submit">Save PIN</button></div>
    </form>
    <p class="cr-msg" id="pin-msg" role="status" aria-live="polite"></p>
  </section>
  <section class="cr-card">
    <h2>Add a kid</h2>
    <p class="cr-sub">Kids log in with a username and password you choose. No email needed. Pick a username that isn’t their full name.</p>
    <form class="fam-form" id="add-kid" novalidate>
      <label class="ad-field"><span>First name or nickname (shown to them)</span><input class="field" id="k-name" maxlength="40" required></label>
      <label class="ad-field"><span>Username (for logging in)</span><input class="field" id="k-user" maxlength="24" autocapitalize="none" spellcheck="false" autocomplete="off" placeholder="e.g. sunny.day" required></label>
      <label class="ad-field"><span>Password (8 or more characters)</span><input class="field" id="k-pass" type="text" autocomplete="off" required></label>
      <label class="ad-field"><span>Age (picks what they see; you can change it)</span><select class="field" id="k-band">
        <option value="">Choose later</option><option value="under9">Under 9</option><option value="9-10">9 to 10</option><option value="11-12">11 to 12</option><option value="13up">13 and up</option></select></label>
      <div><button class="btn btn-red" type="submit">Add kid account</button></div>
      <p class="cr-msg" id="k-msg" role="status" aria-live="polite"></p>
    </form>
  </section>`);

  app.querySelectorAll('[data-open-kid]').forEach((b) => b.addEventListener('click', () => {
    openKid = openKid === b.dataset.openKid ? '' : b.dataset.openKid;
    const url = new URL(location.href);
    if (openKid) url.searchParams.set('kid', openKid); else url.searchParams.delete('kid');
    history.replaceState(null, '', url);
    render();
  }));
  bindPartnerInvite();
  document.getElementById('add-kid').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('k-msg');
    msg.className = 'cr-msg';
    try {
      const { kid } = await api('/api/family/kids', {
        method: 'POST',
        body: { displayName: document.getElementById('k-name').value, username: document.getElementById('k-user').value, password: document.getElementById('k-pass').value, band: document.getElementById('k-band').value },
      });
      kids.push(kid);
      openKid = kid.id;
      const url = new URL(location.href);
      url.searchParams.set('kid', kid.id);
      history.replaceState(null, '', url);
      render();
      const m2 = document.getElementById('k-msg');
      m2.textContent = `${kid.displayName} can now log in as “${kid.username}” with the password you chose.`;
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.add('is-error');
    }
  });
  document.getElementById('pin-open').addEventListener('click', () => {
    const f = document.getElementById('pin-form');
    f.hidden = !f.hidden;
    if (!f.hidden) document.getElementById('pin-new').focus();
  });
  document.getElementById('pin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('pin-msg');
    msg.className = 'cr-msg';
    try {
      await api('/api/family/pin', { method: 'POST', body: { pin: document.getElementById('pin-new').value, password: document.getElementById('pin-pass').value } });
      time.pinSet = true;
      render();
      document.getElementById('pin-msg').textContent = 'PIN saved. Use it on your kid’s device to unlock Mosaic or set a time.';
    } catch (err) { msg.textContent = err.message; msg.classList.add('is-error'); }
  });
  if (openKid) loadAudit(openKid);
}

// Screen time controls for one kid, inside "See everything".
function timeBox(k, t) {
  if (!t) return '';
  const left = Math.ceil(t.remainingMs / 60e3);
  const now = t.locked
    ? `Mosaic is locked${t.lockedAt ? ` since ${esc(when(t.lockedAt))}` : ''}${t.lockedBy === 'parent' ? ' (a parent locked it)' : ' because time ran out'}.`
    : `${t.active ? 'On Mosaic now' : 'Not on right now'}: ${esc(dur(left))} left of ${esc(dur(t.limitMin))}${t.handoff ? ' (a shorter time you set)' : ''}.`;
  return `
    <div class="fam-time">
      <h3 class="fam-h">Screen time</h3>
      <p class="fam-time-now">${now}</p>
      <label class="ad-field fam-time-max"><span>Longest time at once</span>
        <select class="field" data-time-max>${STEPS.map((m) => `<option value="${m}" ${m === t.maxMin ? 'selected' : ''}>${dur(m)}</option>`).join('')}</select></label>
      <p class="cr-sub">When it runs out, Mosaic locks on every device until you unlock it here or with your PIN on theirs. If they stop before then, the clock starts over after an hour away.</p>
      <div class="fam-time-start">
        <label class="ad-field"><span>${t.locked ? 'Unlock for' : 'Start a new sitting of'}</span>
          <select class="field" data-time-min>${STEPS.filter((m) => m <= t.maxMin).map((m) => `<option value="${m}" ${m === t.maxMin ? 'selected' : ''}>${dur(m)}</option>`).join('')}</select></label>
        <button class="btn btn-red" type="button" data-time-act="start">${t.locked ? 'Unlock' : 'Start'}</button>
        ${t.locked ? '' : '<button class="btn btn-gray" type="button" data-time-act="lock">Lock now</button>'}
      </div>
    </div>`;
}

async function loadAudit(id) {
  const el = document.getElementById('fam-audit');
  if (!el) return;
  let a;
  try { a = await api(`/api/family/kids/${encodeURIComponent(id)}`); } catch (err) { el.innerHTML = `<p class="cr-msg is-error">${esc(err.message)}</p>`; return; }
  const k = a.kid;
  const img = (src, title) => `<img alt="${esc(title)}" src="${esc(/^\/uploads\//.test(src || '') ? src : pinSrc({ id: title, title, ratio: 1.3 }))}" loading="lazy">`;
  el.innerHTML = `
    <div class="fam-audit-head">
      <h2>${esc(k.displayName)} <span class="fam-user">@${esc(k.username)}</span></h2>
      <div class="cr-actions">
        <button class="btn btn-gray" data-act="password">Change password</button>
        <button class="btn btn-gray" data-act="pause">${k.paused ? 'Unpause account' : 'Pause account'}</button>
      </div>
    </div>
    <form class="fam-pw" id="fam-pw" hidden novalidate>
      <label class="ad-field"><span>New password for ${esc(k.displayName)}</span><input class="field" id="fam-pw-new" type="text" autocomplete="off"></label>
      <button class="btn btn-red" type="submit">Save password</button>
    </form>
    <p class="cr-msg" id="fam-msg" role="status" aria-live="polite"></p>
    ${timeBox(k, time.kids[k.id])}
    <h3 class="fam-h">Interests</h3>
    <p class="fam-likes">${(a.interests || []).length ? a.interests.map((t) => `<span class="fam-like">${esc(t)}</span>`).join('') : `<span class="cr-empty">${a.interestsChosen ? 'None picked, so For you shows everything.' : 'Not picked yet. Mosaic asks the first time they open Home.'}</span>`}</p>
    <p class="cr-sub">${esc(k.displayName)} picks these, and can change them from Me. They only change the order of For you: tiles from these topics come first. They never show anything your filters below hide.</p>
    <div class="fam-room" id="fam-room"></div>
    <div class="fam-filters" id="fam-filters"></div>
    <div class="fam-parents" id="fam-parents"></div>

    <h3 class="fam-h">Tiles ${esc(k.displayName)} shared (${a.tiles.length})</h3>
    ${a.tiles.length ? `<div class="cr-list">${a.tiles.map((t) => {
      const [label, cls] = STATUS[t.status] || [t.status, ''];
      return `<article class="cr-item">${img(t.pin.image, t.pin.title)}
        <div><h3>${esc(t.pin.title)}</h3><span class="cr-status ${cls}">${esc(label)}${t.autoRejected ? ' by the filter' : ''}</span>
        ${t.autoRejected ? `<p class="cr-reason">Looked like: ${esc(t.reasons.map((r) => r.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', '))}</p>` : ''}
        ${t.pin.description ? `<p class="cr-date">${esc(t.pin.description)}</p>` : ''}
        ${t.status === 'rejected' && !t.autoRejected && t.note ? `<p class="cr-reason">Reviewer’s note: ${esc(t.note)}</p>` : ''}
        <p class="cr-date">${esc(when(t.created))}</p></div></article>`;
    }).join('')}</div>` : '<p class="cr-empty">None yet.</p>'}

    <h3 class="fam-h">Saved tiles (${a.saved.length})</h3>
    ${a.saved.length ? `<div class="fam-saved">${a.saved.map((s) => `<figure>${img(s.image, s.title)}<figcaption>${esc(s.title)}</figcaption></figure>`).join('')}</div>` : '<p class="cr-empty">None yet.</p>'}

    <h3 class="fam-h">Boards (${(a.boards || []).length})</h3>
    ${(a.boards || []).length ? `<ul class="fam-boards">${a.boards.map((b) => `<li><b>${esc(b.title)}</b> <span class="cr-date">${b.tiles.length} ${b.tiles.length === 1 ? 'tile' : 'tiles'}</span>${b.tiles.length ? `<br><span class="cr-date">${b.tiles.slice(0, 12).map(esc).join(' · ')}${b.tiles.length > 12 ? ' …' : ''}</span>` : ''}</li>`).join('')}</ul>` : '<p class="cr-empty">None yet.</p>'}

    <h3 class="fam-h">Activity</h3>
    ${a.activity.length ? `<ol class="fam-log">${a.activity.map((x) => {
      const what = activityText(x);
      const detail = x.title || x.goal || x.size || (x.tile && tileName(x.tile)) || (x.topics?.length ? x.topics.join(', ') : '');
      return `<li><time>${esc(when(x.at))}</time><span>${esc(what)}${detail ? `: <b>${esc(detail)}</b>` : ''}${x.site ? ` → ${esc(x.site)}` : ''}${x.reasons ? ` (${esc(x.reasons.join(', '))})` : ''}</span></li>`;
    }).join('')}</ol>` : '<p class="cr-empty">Nothing yet.</p>'}`;

  const msg = el.querySelector('#fam-msg');
  el.querySelector('[data-act="password"]').addEventListener('click', () => {
    const f = el.querySelector('#fam-pw');
    f.hidden = !f.hidden;
    if (!f.hidden) f.querySelector('input').focus();
  });
  el.querySelector('#fam-pw').addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.className = 'cr-msg';
    try {
      await api(`/api/family/kids/${encodeURIComponent(id)}/password`, { method: 'POST', body: { password: el.querySelector('#fam-pw-new').value } });
      el.querySelector('#fam-pw').hidden = true;
      msg.textContent = `Password changed. ${k.displayName} was logged out everywhere and can log in with the new one.`;
    } catch (err) { msg.textContent = err.message; msg.classList.add('is-error'); }
  });
  const setTime = async (body) => {
    msg.className = 'cr-msg';
    try {
      const r = await api(`/api/family/kids/${encodeURIComponent(id)}/time`, { method: 'POST', body });
      time.kids[id] = r.time;
      render();
    } catch (err) { msg.textContent = err.message; msg.classList.add('is-error'); }
  };
  el.querySelector('[data-time-max]')?.addEventListener('change', (e) => setTime({ action: 'max', minutes: Number(e.target.value) }));
  el.querySelector('[data-time-act="start"]')?.addEventListener('click', () => setTime({ action: 'start', minutes: Number(el.querySelector('[data-time-min]').value) }));
  el.querySelector('[data-time-act="lock"]')?.addEventListener('click', () => setTime({ action: 'lock' }));
  loadParents(k);
  roomBox(document.getElementById('fam-room'), k);
  filtersBox(document.getElementById('fam-filters'), k, {
    kidsCount: kids.length,
    onChange: (nf) => { kids = kids.map((x) => (x.id === k.id ? { ...x, band: nf.bands.find((b) => b.id === nf.band)?.label || '' } : x)); },
  });
  el.querySelector('[data-act="pause"]').addEventListener('click', async () => {
    try {
      const { kid } = await api(`/api/family/kids/${encodeURIComponent(id)}/pause`, { method: 'POST', body: { paused: !k.paused } });
      kids = kids.map((x) => (x.id === kid.id ? kid : x));
      render();
    } catch (err) { msg.textContent = err.message; msg.classList.add('is-error'); }
  });
}

// My Room: on/off, goals earned, and the "Tell my grown-up" asks waiting for a yes.
async function roomBox(el, k) {
  if (!el) return;
  const url = `/api/family/kids/${encodeURIComponent(k.id)}/room`;
  let room;
  let note = '';
  const draw = () => {
    const asks = room.goals.filter((g) => g.asked && !g.earned);
    const grown = room.goals.filter((g) => g.how === 'grownup' && !g.earned && !g.asked);
    const earned = room.goals.filter((g) => g.earned);
    el.innerHTML = `
      <h3 class="fam-h">My Room</h3>
      <label class="fam-switch"><input type="checkbox" data-room-on ${room.on ? 'checked' : ''}>
        <span><b>${room.on ? 'On' : 'Off'}</b>: ${esc(k.displayName)}’s 3D room with their mosaics on the walls. Room time counts toward screen time. Turning it off keeps everything for later.</span></label>
      ${room.on ? `<p class="cr-sub">Room size: ${esc(room.size)}. It grows as they make mosaics.</p>` : ''}
      ${asks.length ? `<div class="fam-asks">${asks.map((g) => `<div class="fam-ask"><span class="fam-ask-icon">${g.icon}</span>
        <div><b>${esc(k.displayName)} says they did this: ${esc(g.text)}</b><span class="cr-date">${esc(g.title)} · asked ${esc(when(g.asked))}</span></div>
        <button class="btn btn-red" data-give="${g.id}">Yes, they did!</button><button class="btn btn-gray" data-notyet="${g.id}">Not yet</button></div>`).join('')}</div>` : ''}
      ${grown.length ? `<p class="fam-meta">Give a goal for something they did off screen: ${grown.map((g) => `<button class="btn btn-gray btn-sm" data-give="${g.id}">${g.icon} ${esc(g.title)}</button>`).join(' ')}</p>` : ''}
      <p class="fam-meta">Goals earned (${earned.length} of ${room.goals.length}): ${earned.length ? earned.map((g) => `${g.icon} ${esc(g.title)}`).join(' · ') : 'none yet'}</p>
      ${note ? `<p class="cr-msg">${esc(note)}</p>` : ''}`;
    el.querySelector('[data-room-on]').addEventListener('change', (e) => post({ on: e.target.checked }));
    el.querySelectorAll('[data-give]').forEach((b) => b.addEventListener('click', () => post({ give: b.dataset.give }, `${room.goals.find((g) => g.id === b.dataset.give).title} given. ${k.displayName} will see a celebration next time they open My Room.`)));
    el.querySelectorAll('[data-notyet]').forEach((b) => b.addEventListener('click', () => post({ notYet: b.dataset.notyet }, `Okay. ${k.displayName} can ask again any time.`)));
  };
  const post = async (body, after = '') => {
    try {
      room = (await api(url, { method: 'POST', body })).room;
      note = after;
      kids = kids.map((x) => (x.id === k.id ? { ...x, room: room.on, roomAsks: room.goals.filter((g) => g.asked && !g.earned).length } : x));
      draw();
    } catch (err) { note = err.message; draw(); }
  };
  try { room = (await api(url)).room; } catch (err) { el.innerHTML = `<p class="cr-msg is-error">${esc(err.message)}</p>`; return; }
  draw();
}

// Who looks after this kid: both parents get the same controls. A parent invites another
// by email; the invite link lets them make a parent login or use the one they have.
async function loadParents(k) {
  const box = document.getElementById('fam-parents');
  if (!box) return;
  let info;
  try { info = await api(`/api/family/kids/${encodeURIComponent(k.id)}/parents`); } catch (err) { box.innerHTML = `<p class="cr-msg is-error">${esc(err.message)}</p>`; return; }
  drawParents(k, info);
}

function drawParents(k, info, note = '') {
  const box = document.getElementById('fam-parents');
  if (!box) return;
  const base = `/api/family/kids/${encodeURIComponent(k.id)}/parents`;
  box.innerHTML = `
    <h3 class="fam-h">Parents</h3>
    <p class="cr-sub">Everyone here can see everything ${esc(k.displayName)} does, change their screen time and account, and unlock Mosaic with their own PIN. The activity log shows who changed what.</p>
    <ul class="fam-plist">
      ${info.parents.map((p) => `<li><span><b>${esc(p.you ? 'You' : p.displayName)}</b>${p.email && !p.you ? ` <span class="cr-date">${esc(p.email)}</span>` : ''}${p.creator ? ' <span class="cr-date">· made this account</span>' : ''}</span>
        ${p.canRemove ? `<button class="btn btn-gray btn-sm" type="button" data-rm-parent="${esc(p.id)}">${p.you ? 'Stop being a parent here' : 'Remove'}</button>` : ''}</li>`).join('')}
      ${info.invites.map((i) => `<li><span>${esc(i.email)} <span class="cr-date">· invited, waiting until ${esc(when(i.expires))}</span></span>
        <button class="btn btn-gray btn-sm" type="button" data-rm-invite="${esc(i.id)}">Cancel invite</button></li>`).join('')}
    </ul>
    ${info.canInvite ? `
    <form class="fam-form fam-coinvite" id="co-form" novalidate>
      <label class="ad-field"><span>Add another parent (their email)</span><input class="field" id="co-email" type="email" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="name@example.com"></label>
      <div><button class="btn btn-red" type="submit">Send invite</button></div>
    </form>` : ''}
    <div class="cr-msg" id="co-msg" role="status" aria-live="polite">${note}</div>`;

  const msg = box.querySelector('#co-msg');
  const fail = (err) => { msg.className = 'cr-msg is-error'; msg.textContent = err.message; };
  box.querySelector('#co-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = box.querySelector('#co-email').value.trim();
    try {
      const r = await api(base, { method: 'POST', body: { email } });
      const full = location.origin + r.link;
      drawParents(k, r, `${r.emailed ? `Invite emailed to <b>${esc(email)}</b>. ` : ''}You can also send them this link yourself (it works once, for 7 days, and only for that email): <span class="ad-code">${esc(full)}</span> <button class="btn btn-gray btn-sm" type="button" data-copy-co>Copy link</button>`);
      document.querySelector('[data-copy-co]')?.addEventListener('click', async (ev) => {
        try { await navigator.clipboard.writeText(full); ev.target.textContent = 'Copied'; } catch (_) { ev.target.textContent = 'Select and copy'; }
      });
    } catch (err) { fail(err); }
  });
  box.querySelectorAll('[data-rm-invite]').forEach((b) => b.addEventListener('click', async () => {
    try { drawParents(k, await api(`${base}/invites/${b.dataset.rmInvite}`, { method: 'DELETE' })); } catch (err) { fail(err); }
  }));
  box.querySelectorAll('[data-rm-parent]').forEach((b) => b.addEventListener('click', async () => {
    const leaving = b.dataset.rmParent === me.id;
    const who = info.parents.find((p) => p.id === b.dataset.rmParent);
    const sure = leaving
      ? `Stop being ${k.displayName}’s parent on Mosaic? You won’t see their account any more.`
      : `Remove ${who?.displayName || 'this parent'}? They won’t see ${k.displayName}’s account any more.`;
    if (!confirm(sure)) return;
    try {
      const r = await api(`${base}/${b.dataset.rmParent}`, { method: 'DELETE' });
      if (r.left) { location.href = '/family/'; return; }
      drawParents(k, r);
    } catch (err) { fail(err); }
  }));
}

// "Invite another parent" at the top of My family: one email covers the kids you tick.
// (Each kid's See everything page has the same thing for just that kid.)
function partnerInvite() {
  const many = kids.length > 1;
  return `
    <div class="fam-partner">
      <button class="btn btn-red" type="button" id="pi-open">Invite another parent</button>
      <span class="cr-sub fam-partner-why">Your partner or another grown-up gets their own login with the same controls${many ? ' for the kids you pick' : ''}.</span>
      <form class="fam-partner-form" id="pi-form" hidden novalidate>
        <label class="ad-field"><span>Their email</span><input class="field" id="pi-email" type="email" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="name@example.com"></label>
        ${many ? `<fieldset class="fam-pick"><legend>Which kids can they look after?</legend>
          ${kids.map((k) => `<label><input type="checkbox" value="${esc(k.id)}" checked> ${esc(k.displayName)}</label>`).join('')}</fieldset>` : ''}
        <p class="cr-sub">They get an email with a link that works once, for 7 days. If they already have a Mosaic login, they just type its password. You’ll both see everything, change screen time and accounts, and unlock with your own PIN. The activity log shows who changed what.</p>
        <div><button class="btn btn-red" type="submit">Send invite</button></div>
      </form>
      <div class="cr-msg" id="pi-msg" role="status" aria-live="polite"></div>
    </div>`;
}

function bindPartnerInvite() {
  const open = document.getElementById('pi-open');
  if (!open) return;
  const form = document.getElementById('pi-form');
  const msg = document.getElementById('pi-msg');
  open.addEventListener('click', () => {
    form.hidden = !form.hidden;
    if (!form.hidden) document.getElementById('pi-email').focus();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.className = 'cr-msg';
    const email = document.getElementById('pi-email').value.trim();
    const picked = kids.length > 1 ? [...form.querySelectorAll('.fam-pick input:checked')].map((x) => x.value) : kids.map((k) => k.id);
    try {
      const r = await api('/api/family/parents', { method: 'POST', body: { email, kidIds: picked } });
      const full = location.origin + r.link;
      form.hidden = true;
      form.reset();
      msg.innerHTML = `${r.emailed ? `Invite emailed to <b>${esc(email)}</b>. ` : ''}You can also send them this link yourself (it works once, for 7 days, and only for that email): <span class="ad-code">${esc(full)}</span> <button class="btn btn-gray btn-sm" type="button" data-copy-pi>Copy link</button>`;
      msg.querySelector('[data-copy-pi]').addEventListener('click', async (ev) => {
        try { await navigator.clipboard.writeText(full); ev.target.textContent = 'Copied'; } catch (_) { ev.target.textContent = 'Select and copy'; }
      });
      if (openKid) loadAudit(openKid);
    } catch (err) { msg.textContent = err.message; msg.classList.add('is-error'); }
  });
}
