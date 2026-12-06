// A parent sets up their family with an invite code from the site's admin.
import '../styles.css';
import '../create.css';
import '../welcome.css';
import { loadContent } from '../store.js';
import { currentUser, joinWithInvite, logOut } from '../auth.js';
import { api } from '../api.js';
import { esc, mark, icon, bindForms, setTitle } from '../ui.js';

const content = await loadContent({ signedOutOk: true });
setTitle(content, 'Set up your family');
const code = (new URLSearchParams(location.search).get('code') || '').trim();

// A link from another parent ("help look after Olivia") carries #co=<secret>.
const coToken = (location.hash.match(/co=([a-f0-9]{64})/) || [])[1] || '';

if (coToken) {
  await coParentInvite(coToken);
} else if (currentUser()) {
  const u = currentUser();
  location.replace(u.role === 'parent' || u.role === 'admin' || u.alsoParent ? '/family/' : '/homefeed/');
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

// Joining a kid as their second parent: make a parent login for the invited email, or use
// the one that email already has.
async function coParentInvite(token) {
  const app = document.getElementById('app');
  let info = { valid: false };
  try { info = await api(`/api/co-invite?token=${token}`); } catch (_) { /* shown as not valid */ }
  const wrap = (inner) => `
  <main class="wl" id="main">
    <div class="wl-in">
      <div class="wl-brand">${mark(40)}<span>${esc(content.site?.name || 'Mosaic')}</span></div>
      <div class="lg-card">${inner}</div>
    </div>
  </main>`;
  if (!info.valid) {
    app.innerHTML = wrap(`<h1 class="lg-title">This invite has expired</h1>
      <p class="lg-sub">It was already used, cancelled, or is more than 7 days old. Ask the parent who invited you to send a new one from their My family page.</p>
      <p class="lg-new"><a href="/">Log in</a></p>`);
    return;
  }
  const signedInElse = info.signedInAs && !info.signedInAs.match;
  const skipPassword = info.signedInAs?.match;
  app.innerHTML = wrap(`
    <h1 class="lg-title">Help look after ${esc(info.kid)}</h1>
    <div class="lg-sub">${esc(info.from)} invited you to be one of ${esc(info.kid)}’s parents on Mosaic. You’ll see everything ${esc(info.kid)} does here, and you can set their screen time, unlock it with your own PIN, and pause or change their account. ${esc(info.from)} will see your changes in the activity log, and you’ll see theirs.${info.signedInAs?.match && info.signedInAs.role === 'curator' ? ' Your curator tools stay just as they are; My family joins them on the same login.' : ''}</div>
    ${signedInElse ? `<p class="su-msg">You’re logged in as ${esc(info.signedInAs.email || 'someone else')}. This invite is for ${esc(info.email)}. <button class="ad-link" type="button" id="co-out">Log out first</button></p>` : ''}
    <form class="wl-form" id="co-join" novalidate>
      <label class="ad-field"><span>Email</span><input class="field" value="${esc(info.email)}" readonly></label>
      ${info.hasAccount ? '' : '<label class="ad-field"><span>Your first name</span><input class="field" id="co-name" maxlength="40" autocomplete="given-name"></label>'}
      ${skipPassword ? '' : `<label class="ad-field"><span>${info.hasAccount ? 'Your Mosaic password' : 'Choose a password (8 or more characters)'}</span>
        <div class="field-wrap"><input class="field" id="co-pass" type="password" autocomplete="${info.hasAccount ? 'current-password' : 'new-password'}" required>
        <span class="field-icons"><button type="button" class="fi fi-btn" data-toggle-pass="co-pass" aria-label="Show password">${icon.eye}</button></span></div></label>`}
      <button class="btn btn-red btn-block" type="submit">${info.hasAccount ? `Add ${esc(info.kid)} to my family` : 'Create my parent account'}</button>
      ${info.hasAccount ? `<p class="lg-new">Forgot your password? <a href="/reset/">Reset it</a>, then open this link again.</p>` : '<p class="wl-note">Your email is only used to log in. It’s never shown to kids or other families.</p>'}
      <p class="su-msg" id="co-msg" role="status" aria-live="polite"></p>
    </form>`);
  bindForms();
  document.getElementById('co-out')?.addEventListener('click', async () => { await logOut(); location.reload(); });
  document.getElementById('co-join').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('co-msg');
    msg.className = 'su-msg';
    msg.textContent = 'One moment…';
    try {
      await api('/api/co-invite/accept', {
        method: 'POST',
        body: { token, displayName: document.getElementById('co-name')?.value || '', password: document.getElementById('co-pass')?.value || '' },
      });
      location.replace('/family/');
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.add('is-error');
    }
  });
}
