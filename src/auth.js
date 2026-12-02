// Accounts. Mosaic is invite-only: parents join with a code from the admin and create
// their kids' accounts; kids log in with a username. Everything lives on the server
// (passwords hashed there, sessions in a secure cookie).
import { api } from './api.js';

let me = null;

export async function initAuth() {
  try { me = (await api('/api/me')).user; } catch (_) { me = null; }
  // Kids see their screen time on every page (and the lock screen when it's used up).
  if (me?.role === 'kid') await import('./screen-time.js').then((m) => m.startScreenTime()).catch(() => {});
}

export function currentUser() {
  return me;
}

// `login` is a parent's email or a kid's username.
export async function logIn(login, password) {
  me = (await api('/api/login', { method: 'POST', body: { login, password } })).user;
  return me;
}

export async function joinWithInvite({ code, email, password, displayName }) {
  me = (await api('/api/join', { method: 'POST', body: { code, email, password, displayName } })).user;
  return me;
}

export async function logOut() {
  try { await api('/api/logout', { method: 'POST' }); } catch (_) { /* already logged out */ }
  me = null;
}

export function isSaved(pinId) {
  return (me?.saved || []).includes(pinId);
}

// Returns the new state at once; confirms in the background and puts the button back if
// the server refuses. onDone gets the server's answer (it lists any boards an unsave took
// the tile off).
export function toggleSave(pinId, onRevert, onDone) {
  if (!me) return null;
  me.saved = me.saved || [];
  const i = me.saved.indexOf(pinId);
  const nowSaved = i < 0;
  if (nowSaved) me.saved.unshift(pinId); else me.saved.splice(i, 1);
  api(`/api/saves/${encodeURIComponent(pinId)}`, { method: 'POST' })
    .then((r) => { me = r.user; onDone?.(r); })
    .catch(() => {
      if (nowSaved) me.saved = me.saved.filter((x) => x !== pinId); else me.saved.unshift(pinId);
      onRevert?.(!nowSaved);
    });
  return nowSaved;
}
