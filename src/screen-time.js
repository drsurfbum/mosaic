// Kids' screen time on their own device: a small timer that's always in the corner, gentle
// "almost time" notes, and a lock screen when time runs out. The server keeps the real
// clock and refuses to send anything while locked; this only shows it.
// A parent can tap the timer, then "Grown-ups", enter their PIN and pick a shorter time
// before handing the device over (or more time, from the lock screen).
import './screen-time.css';
import { api } from './api.js';

const BEAT_MS = 30e3;
const WARN_AT = [5, 1]; // minutes left

let time = null; // the server's last answer
let fetchedAt = 0;
let chip = null;
let panel = null;
let lockEl = null;
let sheet = null;
let warned = new Set();
let tick = 0;
let beatTimer = 0;
let started = false;

const remaining = () => {
  if (!time || time.locked) return 0;
  const since = document.visibilityState === 'visible' ? Date.now() - fetchedAt : 0;
  return Math.max(0, time.remainingMs - since);
};
const mins = (ms) => Math.max(1, Math.ceil(ms / 60e3));
const label = (min) => (min >= 60 ? `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);

// For pages that want to show or use the timer themselves (the 3D room).
export const screenTimeStatus = () => (time ? { ...time, remainingMs: remaining() } : null);
// The kid says "bye for now": the server starts the break right away.
export async function finishEarly() {
  await update((await api('/api/time/done', { method: 'POST' })).time);
}

export async function startScreenTime() {
  if (started) return;
  started = true;
  try { await update((await api('/api/time')).time); } catch (_) { return; }
  if (!time) return;
  beatTimer = setInterval(beat, BEAT_MS);
  tick = setInterval(render, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') beat(); });
  window.addEventListener('mosaic:locked', () => beat());
}

async function beat() {
  if (document.visibilityState !== 'visible' && !time?.locked) return;
  try { await update((await api('/api/time/beat', { method: 'POST' })).time); } catch (_) { /* offline: try again soon */ }
}

async function update(t) {
  const wasLocked = time?.locked;
  time = t;
  fetchedAt = Date.now();
  if (!time) return;
  if (!time.locked && wasLocked) location.reload(); // unlocked: load the tiles again
  render();
}

// ------------------------------------------------------------------ timer chip
function render() {
  if (!time) return;
  if (time.locked) { showLock(); return; }
  if (!document.body) return;
  const left = remaining();
  if (left <= 0) { beat(); return; }
  if (!chip) {
    chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'stc';
    chip.addEventListener('click', togglePanel);
    document.body.appendChild(chip);
  }
  const frac = time.limitMin ? left / (time.limitMin * 60e3) : 0;
  const m = mins(left);
  const level = m <= 1 ? 'is-last' : m <= 5 ? 'is-low' : '';
  chip.className = `stc ${level}`;
  chip.setAttribute('aria-label', `${label(m)} of Mosaic time left. Tap for more.`);
  chip.innerHTML = `${ring(frac)}<span class="stc-t">${m <= 1 && left < 60e3 ? `${Math.ceil(left / 1000)}s` : label(m)}</span>`;
  for (const w of WARN_AT) {
    if (left <= w * 60e3 && !warned.has(w)) {
      warned.add(w);
      if (left > (w - 1) * 60e3 + 5e3 || w === 1) note(w === 1 ? 'One minute left. Time to finish up!' : `${w} minutes left. Start wrapping up.`);
    }
  }
  if (panel) panel.querySelector('.stp-left').textContent = `${label(m)} left`;
}

function ring(frac) {
  const r = 9;
  const c = 2 * Math.PI * r;
  return `<svg class="stc-ring" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".22" stroke-width="3.5"/><circle cx="12" cy="12" r="${r}" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, Math.max(0, frac)))}" transform="rotate(-90 12 12)"/></svg>`;
}

function note(text) {
  const n = document.createElement('div');
  n.className = 'stc-note';
  n.setAttribute('role', 'status');
  n.textContent = text;
  document.body.appendChild(n);
  setTimeout(() => n.classList.add('is-out'), 6000);
  setTimeout(() => n.remove(), 6600);
}

function togglePanel() {
  if (panel) { panel.remove(); panel = null; return; }
  panel = document.createElement('div');
  panel.className = 'stp';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Your Mosaic time');
  panel.innerHTML = `
    <p class="stp-left"></p>
    <p class="stp-sub">${time.handoff ? 'A grown-up set this time for right now.' : `You can use Mosaic for ${label(time.maxMin)} at a time.`} When it runs out, Mosaic takes a break until a grown-up unlocks it.</p>
    <button type="button" class="stp-adult">Grown-ups: set a time</button>`;
  document.body.appendChild(panel);
  panel.querySelector('.stp-adult').addEventListener('click', () => { panel.remove(); panel = null; openSheet('handoff'); });
  render();
  setTimeout(() => document.addEventListener('click', closePanelOutside, { once: true, capture: true }), 0);
}
function closePanelOutside(e) {
  if (panel && !panel.contains(e.target) && !chip?.contains(e.target)) { panel.remove(); panel = null; }
  else if (panel) document.addEventListener('click', closePanelOutside, { once: true, capture: true });
}

// ------------------------------------------------------------------ lock screen
function showLock() {
  chip?.remove(); chip = null;
  panel?.remove(); panel = null;
  if (!document.body) return;
  document.body.classList.add('st-locked');
  // Nothing keeps playing behind the lock screen.
  document.querySelectorAll('video, audio').forEach((v) => v.pause());
  if (!lockEl) window.dispatchEvent(new Event('mosaic:lockscreen'));
  const byParent = time.lockedBy === 'parent';
  const done = time.lockedBy === 'done';
  const html = `
    <div class="stl-art" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <h1 id="stl-title">${done ? 'All done for now!' : byParent ? 'Mosaic is taking a break' : 'Time for a break!'}</h1>
    <p>${done ? `You finished with ${label(mins(time.leftWhenDone || 0))} to spare. Nice job!` : byParent ? 'A grown-up paused Mosaic for now.' : 'You used all your Mosaic time. Nice job!'} Your boards and tiles will be right here next time.</p>
    <p class="stl-ideas">Maybe draw something, go outside, or tell someone about a tile you liked.</p>
    <button type="button" class="btn stl-adult">Grown-ups: unlock</button>
    <button type="button" class="stl-out stl-switch">Switch account</button>
    <button type="button" class="stl-out">Log out</button>`;
  if (!lockEl) {
    lockEl = document.createElement('div');
    lockEl.className = 'stl';
    lockEl.setAttribute('role', 'dialog');
    lockEl.setAttribute('aria-modal', 'true');
    lockEl.setAttribute('aria-labelledby', 'stl-title');
    lockEl.innerHTML = `<div class="stl-in">${html}</div>`;
    document.body.appendChild(lockEl);
    lockEl.querySelector('.stl-adult').addEventListener('click', () => openSheet('unlock'));
    lockEl.querySelector('.stl-switch').addEventListener('click', () => import('./account-switch.js').then((m) => m.openAccountSwitcher()));
    lockEl.querySelector('.stl-out:not(.stl-switch)').addEventListener('click', async () => {
      try { await api('/api/logout', { method: 'POST' }); } catch (_) { /* fine */ }
      location.href = '/';
    });
    lockEl.querySelector('.stl-adult').focus();
  }
}

// ------------------------------------------------------------------ parent PIN sheet
function openSheet(kind) {
  sheet?.remove();
  sheet = document.createElement('div');
  sheet.className = 'sts';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'sts-title');
  const close = () => { sheet?.remove(); sheet = null; };
  if (!time.pinSet) {
    sheet.innerHTML = `<div class="sts-scrim"></div><div class="sts-body">
      <h2 id="sts-title">For grown-ups</h2>
      <p class="sts-sub">There’s no parent PIN yet. A parent can ${kind === 'unlock' ? 'unlock Mosaic' : 'set a time'} from <b>My family</b> on their own phone, and set a PIN there to do it right here next time.</p>
      <div class="sts-actions"><button type="button" class="btn btn-red" data-close>OK</button></div></div>`;
  } else {
    const choices = time.choices || [15];
    const pick = kind === 'handoff' ? choices[0] : choices[choices.length - 1];
    sheet.innerHTML = `<div class="sts-scrim"></div><form class="sts-body" novalidate>
      <h2 id="sts-title">${kind === 'unlock' ? 'Unlock Mosaic' : 'Set a time for right now'}</h2>
      <p class="sts-sub">${kind === 'unlock' ? 'How long can they use Mosaic now?' : `Pick a time for this sitting. Their everyday limit is ${label(time.maxMin)}.`}</p>
      <div class="sts-mins" role="radiogroup" aria-label="Time">${choices.map((m) => `<button type="button" role="radio" class="sts-min ${m === pick ? 'is-on' : ''}" aria-checked="${m === pick}" data-min="${m}">${label(m)}</button>`).join('')}</div>
      <label class="sts-pin-l" for="sts-pin">Parent PIN</label>
      <div class="sts-dots" aria-hidden="true"></div>
      <input id="sts-pin" class="sts-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off">
      <div class="sts-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-key="${n}">${n}</button>`).join('')}<button type="button" data-key="back" aria-label="Delete">⌫</button><button type="button" data-key="0">0</button><button type="submit" class="sts-go" aria-label="Start">OK</button></div>
      <p class="sts-msg" role="status" aria-live="polite"></p>
      <div class="sts-actions"><button type="button" class="btn btn-gray" data-close>Cancel</button></div></form>`;
  }
  document.body.appendChild(sheet);
  sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target.classList.contains('sts-scrim')) close(); });
  sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  const form = sheet.querySelector('form');
  if (!form) { sheet.querySelector('[data-close]').focus(); return; }
  const pin = form.querySelector('#sts-pin');
  const dots = form.querySelector('.sts-dots');
  const msg = form.querySelector('.sts-msg');
  let minutes = Number(form.querySelector('.sts-min.is-on').dataset.min);
  const drawDots = () => { dots.innerHTML = Array.from({ length: Math.max(4, pin.value.length) }, (_, i) => `<i class="${i < pin.value.length ? 'is-on' : ''}"></i>`).join(''); };
  drawDots();
  pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 6); drawDots(); });
  form.querySelectorAll('.sts-min').forEach((b) => b.addEventListener('click', () => {
    minutes = Number(b.dataset.min);
    form.querySelectorAll('.sts-min').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); });
  }));
  form.querySelector('.sts-pad').addEventListener('click', (e) => {
    const k = e.target.closest('[data-key]')?.dataset.key;
    if (!k) return;
    pin.value = k === 'back' ? pin.value.slice(0, -1) : (pin.value + k).slice(0, 6);
    drawDots();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    if (pin.value.length < 4) { msg.textContent = 'Enter the 4 to 6 number PIN.'; return; }
    try {
      const r = await api('/api/time/start', { method: 'POST', body: { pin: pin.value, minutes } });
      close();
      warned = new Set();
      await update(r.time);
      note(`${label(minutes)} on the clock. Have fun!`);
    } catch (err) {
      pin.value = '';
      drawDots();
      msg.textContent = err.message;
      form.classList.remove('is-shake'); void form.offsetWidth; form.classList.add('is-shake');
    }
  });
  pin.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ parent PIN for one thing
// A parent enters their PIN on the kid's device to allow one thing right now, such as
// opening a tile's link to another website. `onPin(pin)` does the asking; if it throws,
// the message shows and the PIN is cleared. Returns false if no PIN has been set.
export function askParentPin({ title, sub, go = 'OK', onPin }) {
  sheet?.remove();
  sheet = document.createElement('div');
  sheet.className = 'sts';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'sts-title');
  const close = () => { sheet?.remove(); sheet = null; };
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  if (time && !time.pinSet) {
    sheet.innerHTML = `<div class="sts-scrim"></div><div class="sts-body">
      <h2 id="sts-title">${esc(title)}</h2>
      <p class="sts-sub">This needs a grown-up’s PIN, and there isn’t one yet. A parent can set one in <b>My family</b> on their own phone.</p>
      <div class="sts-actions"><button type="button" class="btn btn-red" data-close>OK</button></div></div>`;
  } else {
    sheet.innerHTML = `<div class="sts-scrim"></div><form class="sts-body" novalidate>
      <h2 id="sts-title">${esc(title)}</h2>
      <p class="sts-sub">${esc(sub)}</p>
      <label class="sts-pin-l" for="sts-pin">Parent PIN</label>
      <div class="sts-dots" aria-hidden="true"></div>
      <input id="sts-pin" class="sts-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off">
      <div class="sts-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-key="${n}">${n}</button>`).join('')}<button type="button" data-key="back" aria-label="Delete">⌫</button><button type="button" data-key="0">0</button><button type="submit" class="sts-go" aria-label="${esc(go)}">OK</button></div>
      <p class="sts-msg" role="status" aria-live="polite"></p>
      <div class="sts-actions"><button type="button" class="btn btn-gray" data-close>Cancel</button></div></form>`;
  }
  document.body.appendChild(sheet);
  sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target.classList.contains('sts-scrim')) close(); });
  sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  const form = sheet.querySelector('form');
  if (!form) { sheet.querySelector('[data-close]').focus(); return false; }
  const pin = form.querySelector('#sts-pin');
  const dots = form.querySelector('.sts-dots');
  const msg = form.querySelector('.sts-msg');
  const drawDots = () => { dots.innerHTML = Array.from({ length: Math.max(4, pin.value.length) }, (_, i) => `<i class="${i < pin.value.length ? 'is-on' : ''}"></i>`).join(''); };
  drawDots();
  pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 6); drawDots(); });
  form.querySelector('.sts-pad').addEventListener('click', (e) => {
    const k = e.target.closest('[data-key]')?.dataset.key;
    if (!k) return;
    pin.value = k === 'back' ? pin.value.slice(0, -1) : (pin.value + k).slice(0, 6);
    drawDots();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    if (pin.value.length < 4) { msg.textContent = 'Enter the 4 to 6 number PIN.'; return; }
    try {
      await onPin(pin.value);
      close();
    } catch (err) {
      pin.value = '';
      drawDots();
      msg.textContent = err.message;
      form.classList.remove('is-shake'); void form.offsetWidth; form.classList.add('is-shake');
    }
  });
  pin.focus({ preventScroll: true });
  return true;
}
