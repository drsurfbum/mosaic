// "Switch account": the list of accounts on this device, like a phone app's account sheet.
// A parent taps their kid to hand the device over (and can pick how long this turn is);
// leaving a kid's account always needs a grown-up's PIN or password. The server decides
// who can switch where; this only shows it. Open it with openAccountSwitcher(), or put
// data-switch-account (optionally ="<kid id>") on any button.
import './screen-time.css';
import './account-switch.css';
import { api } from './api.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const label = (min) => (min >= 60 ? `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);
const COLORS = ['#6246ea', '#ff8e3c', '#2cb67d', '#f25f9c', '#3da9fc', '#e0a400'];
const colorOf = (id) => COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const ROLE = { admin: 'Runs this Mosaic', curator: 'Curator', parent: 'Parent', kid: 'Kid' };
const ICON = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/></g></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

let el = null;
let data = null;
let lastFocus = null;

const avatar = (a, big) => `<span class="asw-av${big ? ' is-big' : ''}" style="--c:${colorOf(a.id)}" aria-hidden="true">${esc((a.displayName || '?')[0].toUpperCase())}</span>`;
function timeLine(a) {
  const t = a.time;
  if (!t) return '';
  if (t.locked) return 'Taking a break';
  const left = Math.ceil(t.remainingMs / 60e3);
  return left < t.limitMin ? `${label(Math.max(1, left))} left` : `${label(t.limitMin)} at a time`;
}
function subLine(a) {
  const bits = [a.role === 'kid' ? 'Kid' : ROLE[a.role] || ''];
  if (a.role === 'kid') bits.push(timeLine(a));
  if (!a.current && a.needs !== 'none') bits.push(a.needs === 'password' ? 'needs their password' : a.needs === 'parentPin' ? 'needs a parent’s PIN' : 'needs their PIN');
  return bits.filter(Boolean).join(' · ');
}
function row(a) {
  const right = a.current ? `<span class="asw-check">${ICON.check}</span>` : a.needs !== 'none' ? `<span class="asw-lock">${ICON.lock}</span>` : '';
  const inner = `${avatar(a)}<span class="asw-nm"><b>${esc(a.displayName)}</b><small>${esc(subLine(a))}</small></span>${right}`;
  return a.current
    ? `<div class="asw-row is-current" aria-current="true">${inner}</div>`
    : `<button type="button" class="asw-row" data-pick="${esc(a.id)}" aria-label="Switch to ${esc(a.displayName)}">${inner}</button>`;
}

export async function openAccountSwitcher({ to = null } = {}) {
  lastFocus = document.activeElement;
  if (!el) {
    el = document.createElement('div');
    el.className = 'asw';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'asw-title');
    el.innerHTML = '<div class="asw-scrim"></div><div class="asw-body"><div class="asw-grab" aria-hidden="true"></div><div class="asw-in"></div></div>';
    el.addEventListener('click', (e) => {
      if (e.target.classList.contains('asw-scrim') || e.target.closest('[data-asw-close]')) close();
      else if (e.target.closest('[data-asw-back]')) showList();
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
  document.body.appendChild(el);
  inner().innerHTML = '<p class="asw-wait">Loading…</p>';
  try {
    data = await api('/api/accounts');
  } catch (err) {
    inner().innerHTML = `<h2 id="asw-title">Switch account</h2><p class="asw-err">${esc(err.message)}</p><div class="asw-actions"><button type="button" class="btn btn-gray" data-asw-close>Close</button></div>`;
    return;
  }
  const target = to && all().find((a) => a.id === to && !a.current);
  if (target) pick(target); else showList();
}

const inner = () => el.querySelector('.asw-in');
const all = () => [...data.accounts, ...data.kids];
function close() {
  el?.remove();
  lastFocus?.focus?.({ preventScroll: true });
}

function showList() {
  const me = data.accounts[0];
  const isKid = me.role === 'kid';
  inner().innerHTML = `
    <h2 id="asw-title" class="asw-title">Switch account</h2>
    <div class="asw-group">
      ${data.accounts.map(row).join('')}
      ${data.canAdd ? `<button type="button" class="asw-row" data-add><span class="asw-av is-add" aria-hidden="true">${ICON.plus}</span><span class="asw-nm"><b>Add account</b><small>Keep ${esc(me.displayName)} signed in here too</small></span></button>` : ''}
    </div>
    ${data.kids.length ? `<h3 class="asw-h">Your kids</h3><div class="asw-group">${data.kids.map(row).join('')}</div>` : ''}
    <p class="asw-note">${isKid ? 'Switching to another account needs a grown-up.' : data.kids.length ? 'Tap a kid to hand Mosaic to them. Getting back to your account needs your PIN.' : 'Accounts you switch between stay signed in on this device until you log out.'}</p>
    <div class="asw-actions"><button type="button" class="btn btn-gray" data-asw-close>Close</button></div>`;
  inner().querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => pick(all().find((a) => a.id === b.dataset.pick))));
  inner().querySelector('[data-add]')?.addEventListener('click', showAdd);
  (inner().querySelector('[data-pick], [data-add]') || inner().querySelector('[data-asw-close]')).focus({ preventScroll: true });
}

function pick(a) {
  if (!a) return;
  const me = data.accounts[0];
  if (a.needs === 'none' && a.role === 'kid' && me.role !== 'kid') return showHandoff(a);
  if (a.needs === 'none') return go(a, {});
  if (a.needs === 'password') return showPassword(a);
  return showPin(a);
}

const head = (a, title, sub) => `
  <button type="button" class="asw-back" data-asw-back aria-label="Back to accounts">${ICON.back}</button>
  <div class="asw-who">${avatar(a, true)}<h2 id="asw-title">${esc(title)}</h2>${sub ? `<p class="asw-sub">${sub}</p>` : ''}</div>`;

// A parent handing the device to their kid: pick how long this turn is.
function showHandoff(kid) {
  const t = kid.time;
  const left = t && !t.locked ? Math.ceil(t.remainingMs / 60e3) : 0;
  const keep = left > 0;
  const choices = t?.choices || [];
  inner().innerHTML = `${head(kid, `Switch to ${kid.displayName}`, 'How long is this turn?')}
    <div class="sts-mins asw-mins" role="radiogroup" aria-label="Time for this turn">
      ${keep ? `<button type="button" role="radio" class="sts-min is-on" aria-checked="true" data-min="">Keep timer · ${esc(label(Math.max(1, left)))} left</button>` : ''}
      ${choices.map((m, i) => `<button type="button" role="radio" class="sts-min ${!keep && i === choices.length - 1 ? 'is-on' : ''}" aria-checked="${!keep && i === choices.length - 1}" data-min="${m}">${esc(label(m))}</button>`).join('')}
    </div>
    ${data.pinSet ? `<p class="asw-note">To come back, open <b>Me</b> on ${esc(kid.displayName)}’s account, tap ${esc(kid.displayName)}’s name, and enter your PIN.</p>`
      : `<p class="asw-note is-warn">You haven’t set a parent PIN yet, so you’ll need your password to switch back. You can set a PIN in <a href="/family/#fam-pin-card">My family</a>.</p>`}
    <p class="asw-err" role="status" aria-live="polite"></p>
    <div class="asw-actions"><button type="button" class="btn btn-red btn-block" data-asw-go>Switch to ${esc(kid.displayName)}</button></div>`;
  let minutes = keep ? '' : String(choices[choices.length - 1] || '');
  inner().querySelectorAll('.sts-min').forEach((b) => b.addEventListener('click', () => {
    minutes = b.dataset.min;
    inner().querySelectorAll('.sts-min').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); });
  }));
  inner().querySelector('[data-asw-go]').addEventListener('click', () => go(kid, minutes ? { minutes: Number(minutes) } : {}));
  inner().querySelector('[data-asw-go]').focus({ preventScroll: true });
}

function showPin(a) {
  const forKid = a.needs === 'parentPin';
  inner().innerHTML = `${head(a, `Switch to ${a.displayName}`, forKid ? `A parent of ${esc(a.displayName)} enters their PIN.` : `${esc(a.displayName)}, enter your parent PIN.`)}
    <form class="asw-pinf" novalidate>
      <div class="sts-dots" aria-hidden="true"></div>
      <label class="sts-pin-l" for="asw-pin">Parent PIN</label>
      <input id="asw-pin" class="sts-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off">
      <div class="sts-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-key="${n}">${n}</button>`).join('')}<button type="button" data-key="back" aria-label="Delete">⌫</button><button type="button" data-key="0">0</button><button type="submit" class="sts-go" aria-label="Switch">OK</button></div>
      <p class="asw-err" role="status" aria-live="polite"></p>
    </form>
    ${forKid ? '' : '<div class="asw-actions"><button type="button" class="asw-link" data-pw>Use password instead</button></div>'}`;
  const form = inner().querySelector('form');
  const pin = form.querySelector('#asw-pin');
  const dots = form.querySelector('.sts-dots');
  const draw = () => { dots.innerHTML = Array.from({ length: Math.max(4, pin.value.length) }, (_, i) => `<i class="${i < pin.value.length ? 'is-on' : ''}"></i>`).join(''); };
  draw();
  pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 6); draw(); });
  form.querySelector('.sts-pad').addEventListener('click', (e) => {
    const k = e.target.closest('[data-key]')?.dataset.key;
    if (!k) return;
    pin.value = k === 'back' ? pin.value.slice(0, -1) : (pin.value + k).slice(0, 6);
    draw();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pin.value.length < 4) { err('Enter the 4 to 6 number PIN.'); return; }
    if (!(await go(a, { pin: pin.value }))) { pin.value = ''; draw(); shake(form); }
  });
  inner().querySelector('[data-pw]')?.addEventListener('click', () => showPassword(a));
  pin.focus({ preventScroll: true });
}

function showPassword(a) {
  inner().innerHTML = `${head(a, `Switch to ${a.displayName}`, `${esc(a.displayName)}, enter your password.`)}
    <form class="asw-form" novalidate>
      <input type="text" name="username" autocomplete="username" value="${esc(a.username || '')}" hidden>
      <label class="asw-field"><span>Password</span><input class="field" id="asw-pw" type="password" autocomplete="current-password" required></label>
      <p class="asw-err" role="status" aria-live="polite"></p>
      <button type="submit" class="btn btn-red btn-block">Switch</button>
    </form>`;
  const form = inner().querySelector('form');
  const pw = form.querySelector('#asw-pw');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pw.value) { err('Enter the password.'); return; }
    if (!(await go(a, { password: pw.value }))) { pw.value = ''; shake(form); pw.focus(); }
  });
  pw.focus({ preventScroll: true });
}

// Log in to another grown-up account and keep this one on the device too.
function showAdd() {
  const me = data.accounts[0];
  inner().innerHTML = `
    <button type="button" class="asw-back" data-asw-back aria-label="Back to accounts">${ICON.back}</button>
    <div class="asw-who"><span class="asw-av is-big is-add" aria-hidden="true">${ICON.plus}</span><h2 id="asw-title">Add an account</h2>
    <p class="asw-sub">Log in to another Mosaic account. ${esc(me.displayName)} stays signed in on this device, so you can switch back.</p></div>
    <form class="asw-form" novalidate>
      <label class="asw-field"><span>Email or username</span><input class="field" id="asw-login" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label class="asw-field"><span>Password</span><input class="field" id="asw-pass" type="password" autocomplete="current-password" required></label>
      <p class="asw-err" role="status" aria-live="polite"></p>
      <button type="submit" class="btn btn-red btn-block">Log in</button>
    </form>`;
  const form = inner().querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err('');
    try {
      await api('/api/login', { method: 'POST', body: { login: form.querySelector('#asw-login').value, password: form.querySelector('#asw-pass').value, keep: true } });
      location.href = '/homefeed/';
    } catch (ex) { err(ex.message); shake(form); }
  });
  form.querySelector('#asw-login').focus({ preventScroll: true });
}

const err = (text) => { const m = inner().querySelector('.asw-err'); if (m) m.textContent = text; };
const shake = (f) => { f.classList.remove('is-shake'); void f.offsetWidth; f.classList.add('is-shake'); };

async function go(a, extra) {
  err('');
  inner().querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    await api('/api/accounts/switch', { method: 'POST', body: { userId: a.id, ...extra } });
  } catch (ex) {
    inner().querySelectorAll('button').forEach((b) => { b.disabled = false; });
    err(ex.message);
    return false;
  }
  location.href = '/homefeed/';
  return true;
}
