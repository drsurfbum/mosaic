// A parent sets up their family with an invite code from the site's admin.
import '../styles.css';
import '../create.css';
import '../welcome.css';
import { loadContent } from '../store.js';
import { currentUser, joinWithInvite } from '../auth.js';
import { api } from '../api.js';
import { esc, mark, icon, bindForms, setTitle } from '../ui.js';

const content = await loadContent({ signedOutOk: true });
setTitle(content, 'Set up your family');
const code = (new URLSearchParams(location.search).get('code') || '').trim();

if (currentUser()) {
  location.replace(currentUser().role === 'parent' ? '/family/' : '/homefeed/');
} else {
  let valid = null;
  if (code) { try { valid = (await api(`/api/join?code=${encodeURIComponent(code)}`)).valid; } catch (_) { valid = null; } }
  document.getElementById('app').innerHTML = `
  <main class="wl" id="main">
    <div class="wl-in">
      <div class="wl-brand">${mark(40)}<span>${esc(content.site?.name || 'Mosaic')}</span></div>
      <div class="lg-card">
        <h1 class="lg-title">Set up your family</h1>
        <div class="lg-sub">Parents only. You’ll make your kids’ accounts on the next page, and you’ll be able to see everything they do here.</div>
        ${valid === false ? '<p class="su-msg is-error" role="alert">That invite code has already been used or has expired. Ask the person who invited you for a new one.</p>' : ''}
        <form class="wl-form" id="join" novalidate>
          <label class="ad-field"><span>Invite code</span><input class="field" id="j-code" value="${esc(code)}" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>
          <label class="ad-field"><span>Your first name</span><input class="field" id="j-name" maxlength="40" autocomplete="given-name"></label>
          <label class="ad-field"><span>Your email</span><input class="field" id="j-email" type="email" autocomplete="email" required></label>
          <label class="ad-field"><span>Choose a password (8 or more characters)</span>
            <div class="field-wrap"><input class="field" id="j-pass" type="password" autocomplete="new-password" required>
            <span class="field-icons"><button type="button" class="fi fi-btn" data-toggle-pass="j-pass" aria-label="Show password">${icon.eye}</button></span></div></label>
          <button class="btn btn-red btn-block" type="submit">Create my parent account</button>
          <p class="wl-note">Your email is only used to log in. It’s never shown to kids or other families.</p>
          <p class="su-msg" id="j-msg" role="status" aria-live="polite"></p>
          <p class="lg-new">Already set up? <a href="/">Log in</a></p>
          <p class="lg-new">New to Mosaic? <a href="/guide/${code ? `?code=${encodeURIComponent(code)}` : ''}">See how it works</a></p>
        </form>
      </div>
    </div>
  </main>`;
  bindForms();
  document.getElementById('join').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('j-msg');
    msg.className = 'su-msg';
    msg.textContent = 'Setting up…';
    try {
      await joinWithInvite({
        code: document.getElementById('j-code').value.trim(),
        displayName: document.getElementById('j-name').value,
        email: document.getElementById('j-email').value,
        password: document.getElementById('j-pass').value,
      });
      location.replace('/family/');
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.add('is-error');
    }
  });
}
