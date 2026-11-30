// Visitor accounts.
// With the server running, accounts live on the server (passwords hashed there, sessions
// in a secure cookie) and saved pins follow the person to any device.
// Without it, accounts fall back to this browser only, for trying the site out.
import { api } from './api.js';

const ACCOUNTS = 'mosaic.accounts.v1';
const SESSION = 'mosaic.session.v1';

let live = false;
let me = null;

export async function initAuth(useServer) {
  live = !!useServer;
  if (!live) return;
  try { me = (await api('/api/me')).user; } catch (_) { me = null; }
}

export const accountsAreLive = () => live;

const readAccounts = () => {
  try { return JSON.parse(localStorage.getItem(ACCOUNTS)) || {}; } catch (_) { return {}; }
};
const writeAccounts = (a) => localStorage.setItem(ACCOUNTS, JSON.stringify(a));

async function hash(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function currentUser() {
  if (live) return me;
  const email = localStorage.getItem(SESSION);
  if (!email) return null;
  const acc = readAccounts()[email];
  return acc ? { email, role: 'member', ...acc } : null;
}

export async function signUp(email, password, birthday) {
  if (live) {
    me = (await api('/api/signup', { method: 'POST', body: { email, password, birthday } })).user;
    return;
  }
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  if (String(password || '').length < 8) throw new Error('Use 8 or more letters, numbers and symbols for your password.');
  if (birthday && !/^\d{2}\/\d{2}\/\d{4}$/.test(birthday.trim())) throw new Error('Enter your birthday as mm/dd/yyyy.');
  const accounts = readAccounts();
  if (accounts[email]) throw new Error('That email already has an account. Log in instead.');
  accounts[email] = { hash: await hash(`${email}:${password}`), birthday: (birthday || '').trim(), saved: [], created: Date.now() };
  writeAccounts(accounts);
  localStorage.setItem(SESSION, email);
}

export async function logIn(email, password) {
  if (live) {
    me = (await api('/api/login', { method: 'POST', body: { email, password } })).user;
    return me;
  }
  email = String(email || '').trim().toLowerCase();
  const acc = readAccounts()[email];
  if (!acc || acc.hash !== (await hash(`${email}:${password}`))) throw new Error('That email and password don’t match an account on this browser.');
  localStorage.setItem(SESSION, email);
  return currentUser();
}

export async function logOut() {
  if (live) {
    try { await api('/api/logout', { method: 'POST' }); } catch (_) { /* already logged out */ }
    me = null;
    return;
  }
  localStorage.removeItem(SESSION);
}

export function isSaved(pinId) {
  return (currentUser()?.saved || []).includes(pinId);
}

// Returns the new state at once; with the server it confirms in the background
// and puts the button back if the server refuses.
export function toggleSave(pinId, onRevert) {
  const user = currentUser();
  if (!user) return null;
  if (live) {
    me.saved = me.saved || [];
    const i = me.saved.indexOf(pinId);
    const nowSaved = i < 0;
    if (nowSaved) me.saved.unshift(pinId); else me.saved.splice(i, 1);
    api(`/api/saves/${encodeURIComponent(pinId)}`, { method: 'POST' })
      .then((r) => { me = r.user; })
      .catch(() => {
        if (nowSaved) me.saved = me.saved.filter((x) => x !== pinId); else me.saved.unshift(pinId);
        onRevert?.(!nowSaved);
      });
    return nowSaved;
  }
  const accounts = readAccounts();
  const acc = accounts[user.email];
  acc.saved = acc.saved || [];
  const i = acc.saved.indexOf(pinId);
  if (i >= 0) acc.saved.splice(i, 1); else acc.saved.unshift(pinId);
  writeAccounts(accounts);
  return i < 0;
}
