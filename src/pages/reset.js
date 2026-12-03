// A parent (or curator) who forgot their password asks for a reset link by email, then
// opens the link to choose a new one. Kids ask their parent instead.
import '../styles.css';
import '../create.css';
import '../welcome.css';
import { loadContent } from '../store.js';
import { api } from '../api.js';
import { esc, mark, icon, bindForms, setTitle } from '../ui.js';

const content = await loadContent({ signedOutOk: true });
setTitle(content, 'Reset your password');
const token = (new URLSearchParams(location.hash.slice(1)).get('t') || '').trim();
// Keep the secret out of the address bar (and browser history) once it's read.
if (token) history.replaceState(null, '', location.pathname);
// A link pasted into this same tab only changes the part after "#"; start over with it.
window.addEventListener('hashchange', () => location.reload());

const shell = (inner) => `
  <main class="wl" id="main">
    <div class="wl-in">
      <div class="wl-brand">${mark(40)}<span>${esc(content.site?.name || 'Mosaic')}</span></div>
      <div class="lg-card">${inner}</div>
    </div>
  </main>`;
const app = document.getElementById('app');

if (token) {
  let valid = false;
  try { valid = (await api(`/api/password-reset?token=${encodeURIComponent(token)}`)).valid; } catch (_) { valid = false; }
  if (!valid) {
    app.innerHTML = shell(`
      <h1 class="lg-title">This link has expired</h1>
      <div class="lg-sub">Reset links work once, for an hour. Ask for a new one and use the newest email.</div>
      <a class="btn btn-red btn-block" href="/reset/">Send me a new link</a>
      <p class="lg-new"><a href="/">Back to log in</a></p>`);
  } else {
    app.innerHTML = shell(`
      <h1 class="lg-title">Choose a new password</h1>
      <div class="lg-sub">You’ll be signed out everywhere else.</div>
      <form class="wl-form" id="rs-new" novalidate>
        <label class="ad-field"><span>New password (8 or more characters)</span>
          <div class="field-wrap"><input class="field" id="rs-pass" type="password" autocomplete="new-password" required>
          <span class="field-icons"><button type="button" class="fi fi-btn" data-toggle-pass="rs-pass" aria-label="Show password">${icon.eye}</button></span></div></label>
        <button class="btn btn-red btn-block" type="submit">Save new password</button>
        <p class="su-msg" id="rs-msg" role="status" aria-live="polite"></p>
      </form>`);
    bindForms();
    document.getElementById('rs-pass').focus();
    document.getElementById('rs-new').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = document.getElementById('rs-msg');
      msg.className = 'su-msg';
      msg.textContent = 'Saving…';
      try {
        const { user } = await api('/api/password-reset/confirm', { method: 'POST', body: { token, password: document.getElementById('rs-pass').value } });
        msg.textContent = 'Saved. Taking you in…';
        location.replace(user.role === 'parent' ? '/family/' : user.role === 'curator' ? '/curator/' : user.role === 'admin' ? '/admin/' : '/homefeed/');
      } catch (err) {
        msg.textContent = err.message;
        msg.classList.add('is-error');
      }
    });
  }
} else {
  let emailOn = true;
  try { emailOn = (await api('/api/password-reset')).email; } catch (_) { emailOn = true; }
  app.innerHTML = shell(`
    <h1 class="lg-title">Forgot your password?</h1>
    <div class="lg-sub">For parents. Enter the email you log in with and we’ll send you a link to choose a new password.</div>
    ${emailOn ? '' : '<p class="su-msg is-error" role="alert">Reset emails aren’t turned on for this site yet. Ask the person who invited you; they can send you a reset link.</p>'}
    <form class="wl-form" id="rs-ask" novalidate>
      <label class="ad-field"><span>Your email</span><input class="field" id="rs-email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" required></label>
      <button class="btn btn-red btn-block" type="submit"${emailOn ? '' : ' disabled'}>Email me a reset link</button>
      <p class="su-msg" id="rs-msg" role="status" aria-live="polite"></p>
      <p class="wl-note">Kids: your parent can change your password from their Family page.</p>
      <p class="lg-new"><a href="/">Back to log in</a></p>
    </form>`);
  document.getElementById('rs-email').focus();
  document.getElementById('rs-ask').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('rs-msg');
    const email = document.getElementById('rs-email').value.trim();
    msg.className = 'su-msg';
    msg.textContent = 'Sending…';
    try {
      await api('/api/password-reset', { method: 'POST', body: { email } });
      msg.textContent = `If ${email} has a parent account here, a reset link is on its way. It works for an hour. Check your spam folder if it doesn’t show up in a few minutes.`;
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.add('is-error');
    }
  });
}
