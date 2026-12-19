// Switching accounts on one device, like a phone app's account list.
//
// A parent signed in on the family iPad can hop into a kid's account and hand it over, then
// come back later; a grown-up with two logins (curator and parent) can keep both on one
// phone. The safety rule: getting INTO a kid's account is easy for that kid's parent, and
// getting OUT of a kid's account always needs a grown-up (their PIN or password), so a kid
// can never switch to a parent's account or a sibling's on their own.
//
// How it's kept: the browser only ever holds one session cookie. The other accounts on the
// device are "parked" sessions that the current session lists by their stored key. A parked
// session can't be used as a cookie (sessionUser refuses it), and switching back to one
// makes a fresh session, so nothing a kid could copy out of the browser opens a grown-up's
// account.
import { canParent, isParentOf, displayName } from './accounts.js';

const MAX_OTHERS = 6;
const PIN = /^\d{4,6}$/;

export function createSwitcher(ctx) {
  const { S, db, str, httpError, checkPassword, readJson, send, currentSession, startSession, throttleLogin, failedLogin, logActivity, screenTime } = ctx;

  const userOf = (id) => S.users.find((u) => u.id === id) || null;
  const usable = (u) => !!u && !u.disabled;

  // The accounts parked on this device, newest first, dropping any that have expired,
  // been ended (a password change, a pause) or belong to the account in use.
  function othersOf(cur) {
    const out = [];
    const seen = new Set([cur.rec.userId]);
    for (const h of cur.rec.others || []) {
      const s = S.sessions[h];
      if (!s || !s.parked || s.expires < Date.now()) continue;
      const u = userOf(s.userId);
      if (!usable(u) || seen.has(u.id)) continue;
      seen.add(u.id);
      out.push({ hash: h, user: u });
    }
    return out;
  }

  // Parks the session in use (for logging in to another account on top of it). Returns the
  // list the new session should carry.
  function parkCurrent(req) {
    const cur = currentSession(req);
    if (!cur) return [];
    const others = othersOf(cur).map((o) => o.hash);
    cur.rec.parked = true;
    delete cur.rec.others;
    return [cur.hash, ...others].slice(0, MAX_OTHERS);
  }

  // What it takes to switch from `me` to `to`.
  //   none     - nothing: a parent going into their own kid, or a grown-up to another
  //              account already on this device
  //   pin      - that grown-up's own parent PIN (their password also works)
  //   password - their password (a grown-up with no PIN yet)
  //   parentPin - a PIN of one of that kid's parents (leaving one kid for a brother or sister)
  function needs(me, to) {
    if (me.role !== 'kid') return 'none';
    if (to.role === 'kid') return 'parentPin';
    return canParent(to) && to.pinHash ? 'pin' : 'password';
  }

  function timeOf(kid) {
    const t = screenTime.status(kid);
    return { locked: t.locked, remainingMs: t.remainingMs, limitMin: t.limitMin, maxMin: t.maxMin, choices: t.choices };
  }
  const view = (u, me, extra = {}) => ({
    id: u.id,
    displayName: displayName(u),
    role: u.role,
    ...(u.username ? { username: u.username } : {}),
    ...(u.role === 'kid' ? { time: timeOf(u) } : {}),
    needs: u.id === me.id ? 'none' : needs(me, u),
    ...extra,
  });

  // Everyone this device can switch to: the accounts signed in here, then (for a parent)
  // their kids who aren't signed in here yet.
  function list(cur, me) {
    const others = othersOf(cur);
    const here = new Set([me.id, ...others.map((o) => o.user.id)]);
    const kids = canParent(me) ? S.users.filter((k) => isParentOf(k, me) && usable(k) && !here.has(k.id)) : [];
    return {
      accounts: [view(me, me, { current: true }), ...others.map((o) => view(o.user, me))],
      kids: kids.map((k) => view(k, me)),
      canAdd: me.role !== 'kid',
      pinSet: !!me.pinHash,
    };
  }

  // Checks the grown-up's answer for a switch that needs one. Returns who it proved is here.
  function prove(req, me, to, b) {
    const pin = String(b.pin || '');
    const password = String(b.password || '');
    if (to.role === 'kid') {
      // A brother or sister: one of that kid's parents (a parent of the kid leaving works too).
      if (!pin) throw httpError(400, 'A grown-up needs to enter their PIN.');
      try { return screenTime.checkPin(to, pin); } catch (err) {
        if (err.status === 409 || err.status === 401) {
          try { return screenTime.checkPin(me, pin); } catch (_) { /* fall through to the first error */ }
        }
        throw err;
      }
    }
    // A grown-up's own account: their PIN, or their password.
    throttleLogin(req);
    if (pin && to.pinHash && PIN.test(pin) && checkPassword(pin, to.pinHash)) return to;
    if (password && (checkPassword(password, to.hash) || (password.trim() !== password && checkPassword(password.trim(), to.hash)))) return to;
    throw failedLogin(req, pin ? 'That PIN isn’t right.' : 'That password isn’t right.');
  }
  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    if (p !== '/api/accounts' && p !== '/api/accounts/switch') return false;
    const cur = currentSession(req);
    const me = cur && userOf(cur.rec.userId);
    if (!usable(me)) throw httpError(401, 'Please log in first.');

    if (m === 'GET' && p === '/api/accounts') return send(res, 200, list(cur, me));

    if (m === 'POST' && p === '/api/accounts/switch') {
      const b = await readJson(req);
      const id = str(b.userId, 40);
      if (id === me.id) return send(res, 200, { user: { id: me.id, role: me.role } });
      const others = othersOf(cur);
      const parked = others.find((o) => o.user.id === id);
      const to = parked?.user || S.users.find((k) => k.id === id && canParent(me) && isParentOf(k, me) && usable(k));
      if (!to) throw httpError(404, 'That account isn’t on this device.');
      const need = needs(me, to);
      const by = need === 'none' ? me : prove(req, me, to, b);

      // A parent handing the device to their kid can set how long this sitting is.
      if (to.role === 'kid' && b.minutes != null && isParentOf(to, by)) screenTime.startSitting(to, Number(b.minutes), by);

      // Park the account being left, take the new one out of the parked list.
      if (parked) delete S.sessions[parked.hash];
      cur.rec.parked = true;
      delete cur.rec.others;
      const keep = [cur.hash, ...others.filter((o) => o !== parked).map((o) => o.hash)].slice(0, MAX_OTHERS);
      to.lastLogin = Date.now();
      if (to.role === 'kid') logActivity(to, isParentOf(to, by) ? 'switched in by parent' : 'switched in', isParentOf(to, by) ? { byId: by.id } : { from: displayName(me) });
      if (me.role === 'kid') logActivity(me, 'switched out with a grown-up', { to: displayName(to), byId: by.id });
      startSession(res, req, to, { others: keep });
      db.save();
      return send(res, 200, { user: { id: to.id, role: to.role } });
    }
    return false;
  }

  return { route, parkCurrent };
}
