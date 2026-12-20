// Screen time for kids. A parent sets each kid's longest sitting (15 minutes to 2.5 hours,
// in 15-minute steps) and a parent PIN. When the time is used up, Mosaic locks for that kid
// on every device: the server stops sending tiles and pictures until a parent unlocks it,
// with the PIN on the kid's device or from their own account on /family/.
// A parent handing over a device can also start a shorter sitting with the PIN ("15 minutes
// at the dentist"), from the timer on the kid's screen.
//
// Time counts while Mosaic is open: the kid's pages check in every 30 seconds, and every
// request a kid's device makes counts too, so a refresh or a new tab can't reset anything.
// Gaps longer than GAP_MS (the app closed or the screen off) don't count. After BREAK_MS away
// from Mosaic, a sitting that didn't lock starts over; a lock stays until a parent lifts it.
// Admins can also be parents: they run the site and may have kids on it too.
import { parentIdsOf, isParentOf, canParent } from './accounts.js';


export const STEP_MIN = 15;
export const MIN_MIN = 15;
export const MAX_MIN = 150;
export const DEFAULT_MIN = 60;
const GAP_MS = 90e3;
const BREAK_MS = 60 * 60e3;
const PIN = /^\d{4,6}$/;
const PIN_TRIES = 5;
const PIN_WAIT_MS = 5 * 60e3;

export const validMinutes = (m) => Number.isInteger(m) && m >= MIN_MIN && m <= MAX_MIN && m % STEP_MIN === 0;

// What a locked kid's device may still ask for: who am I, the timer itself, and logging out.
const OPEN_WHILE_LOCKED = new Set(['/api/me', '/api/logout', '/api/login', '/api/time', '/api/time/beat', '/api/time/start', '/api/accounts', '/api/accounts/switch']);

export function createScreenTime(ctx) {
  const { S, db, str, httpError, hashPassword, checkPassword, readJson, send, needUser, logActivity, finishedEarly } = ctx;
  const pinTries = new Map();
  const st = {
    now: () => Date.now(),
    route,
    guard,
    touch,
    status,
    checkPin,
    startSitting,
  };

  // All of a kid's parents (two parents can share a kid). Each has their own PIN; any of them unlocks.
  const parentsOf = (kid) => parentIdsOf(kid).map((id) => S.users.find((u) => u.id === id && canParent(u) && !u.disabled)).filter(Boolean);
  const maxOf = (kid) => (validMinutes(kid.screenTime?.maxMin) ? kid.screenTime.maxMin : DEFAULT_MIN);
  const choices = (kid) => Array.from({ length: maxOf(kid) / STEP_MIN }, (_, i) => (i + 1) * STEP_MIN);
  const timer = (kid) => (kid.timer ||= { used: 0, limitMin: maxOf(kid), handoff: false, lastSeen: 0, locked: false });

  function newSitting(kid, minutes, { handoff = false } = {}) {
    kid.timer = { used: 0, limitMin: minutes, handoff, lastSeen: st.now(), locked: false, started: st.now() };
  }
  // A parent switching into their kid's account on this device picks how long this sitting is.
  function startSitting(kid, minutes, parent) {
    if (!validMinutes(minutes) || minutes > maxOf(kid)) throw httpError(400, `Pick ${MIN_MIN} minutes to ${maxOf(kid)} minutes, in ${STEP_MIN}-minute steps.`);
    const wasLocked = !!timer(kid).locked;
    newSitting(kid, minutes, { handoff: minutes < maxOf(kid) });
    logActivity(kid, wasLocked ? 'unlocked by parent' : 'time limit set by parent', { minutes, byId: parent.id });
  }
  function lock(kid, why, byId) {
    const t = timer(kid);
    if (t.locked) return;
    t.locked = true;
    t.lockedAt = st.now();
    t.why = why;
    const left = Math.max(0, Math.round((t.limitMin * 60e3 - t.used) / 60e3));
    logActivity(kid, why === 'parent' ? 'locked by parent' : why === 'done' ? 'finished early' : 'time limit reached', why === 'done' ? { minutes: t.limitMin, minutesLeft: left } : { minutes: t.limitMin, ...(byId ? { byId } : {}) });
  }

  // Count time since this kid's device last checked in. Returns the kid's timer.
  function touch(kid) {
    const t = timer(kid);
    const now = st.now();
    if (t.locked) return t;
    const gap = t.lastSeen ? now - t.lastSeen : 0;
    if (t.lastSeen && gap >= BREAK_MS) {
      // Back after a real break: a fresh sitting at the everyday limit.
      newSitting(kid, maxOf(kid));
      return kid.timer;
    }
    if (gap > 0 && gap <= GAP_MS) t.used += gap;
    t.lastSeen = now;
    if (t.used >= t.limitMin * 60e3) lock(kid, 'time');
    return t;
  }

  function status(kid) {
    const t = timer(kid);
    const limitMs = t.limitMin * 60e3;
    return {
      locked: !!t.locked,
      lockedAt: t.lockedAt || null,
      lockedBy: t.locked ? (t.why === 'parent' || t.why === 'done' ? t.why : 'time') : null,
      leftWhenDone: t.locked && t.why === 'done' ? Math.max(0, t.limitMin * 60e3 - t.used) : null,
      limitMin: t.limitMin,
      usedMs: Math.min(t.used, limitMs),
      remainingMs: t.locked ? 0 : Math.max(0, limitMs - t.used),
      handoff: !!t.handoff,
      maxMin: maxOf(kid),
      choices: choices(kid),
      pinSet: parentsOf(kid).some((u) => u.pinHash),
      active: !t.locked && !!t.lastSeen && st.now() - t.lastSeen <= GAP_MS,
    };
  }

  // Called for every request from a signed-in kid. Throws 423 while locked, except for the
  // few requests the lock screen needs.
  function guard(kid, pathname) {
    if (!kid || kid.role !== 'kid') return;
    const t = touch(kid);
    if (t.locked && !OPEN_WHILE_LOCKED.has(pathname)) {
      const e = httpError(423, 'Time’s up for now. Ask a grown-up to unlock Mosaic.');
      e.locked = true;
      throw e;
    }
  }

  function checkPin(kid, pin) {
    const key = kid.id;
    const now = st.now();
    const t = pinTries.get(key) || { n: 0, until: 0 };
    if (t.until > now) throw httpError(429, 'Too many wrong PINs. Wait a few minutes and try again.');
    const withPin = parentsOf(kid).filter((u) => u.pinHash);
    if (!withPin.length) throw httpError(409, 'No parent PIN is set yet. A parent can set one in My family.');
    const parent = PIN.test(String(pin || '')) ? withPin.find((u) => checkPassword(String(pin), u.pinHash)) : null;
    if (!parent) {
      t.n += 1;
      if (t.n >= PIN_TRIES) { t.n = 0; t.until = now + PIN_WAIT_MS; }
      pinTries.set(key, t);
      logActivity(kid, 'wrong parent PIN');
      throw httpError(401, 'That PIN isn’t right.');
    }
    pinTries.delete(key);
    return parent;
  }

  const minutesFrom = (b, kid) => {
    const m = Number(b.minutes);
    if (!validMinutes(m) || m > maxOf(kid)) throw httpError(400, `Pick ${MIN_MIN} minutes to ${maxOf(kid)} minutes, in ${STEP_MIN}-minute steps.`);
    return m;
  };

  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    let mm;

    // ---------------- the kid's own device
    if (p === '/api/time' && m === 'GET') {
      const u = needUser(req);
      if (u.role !== 'kid') return send(res, 200, { time: null });
      return send(res, 200, { time: status(u) });
    }
    if (p === '/api/time/beat' && m === 'POST') {
      const u = needUser(req);
      if (u.role !== 'kid') return send(res, 200, { time: null });
      db.save();
      return send(res, 200, { time: status(u) });
    }
    // The kid says "bye for now" before the time is up: Mosaic takes its break right away,
    // like when time runs out, so finishing early can never be used to get more time.
    if (p === '/api/time/done' && m === 'POST') {
      const u = needUser(req);
      if (u.role !== 'kid') throw httpError(403, 'This is for kids’ accounts.');
      touch(u);
      const t = timer(u);
      const msLeft = t.locked ? 0 : t.limitMin * 60e3 - t.used;
      lock(u, 'done');
      finishedEarly?.(u, msLeft);
      db.save();
      return send(res, 200, { time: status(u) });
    }
    // A parent, on the kid's device, enters the PIN to unlock or to start a sitting of a
    // chosen length (shorter than usual when handing the device over).
    if (p === '/api/time/start' && m === 'POST') {
      const u = needUser(req);
      if (u.role !== 'kid') throw httpError(403, 'This is for kids’ accounts.');
      const b = await readJson(req);
      const minutes = minutesFrom(b, u);
      const byParent = checkPin(u, b.pin);
      const wasLocked = !!timer(u).locked;
      newSitting(u, minutes, { handoff: minutes < maxOf(u) });
      logActivity(u, wasLocked ? 'unlocked with parent PIN' : 'time limit set with parent PIN', { minutes, byId: byParent.id });
      db.save();
      return send(res, 200, { time: status(u) });
    }

    // ---------------- the parent's own account
    if (p === '/api/family/pin' && m === 'GET') {
      const u = needUser(req);
      if (!canParent(u)) throw httpError(403, 'Your account can’t do that.');
      return send(res, 200, { pinSet: !!u.pinHash });
    }
    if (p === '/api/family/pin' && m === 'POST') {
      const u = needUser(req);
      if (!canParent(u)) throw httpError(403, 'Your account can’t do that.');
      const b = await readJson(req);
      // Asking for the password keeps a kid on a parent's signed-in phone from changing it.
      if (!checkPassword(String(b.password || ''), u.hash)) throw httpError(401, 'Your password isn’t right.');
      const pin = String(b.pin || '');
      if (!PIN.test(pin)) throw httpError(400, 'Use 4 to 6 numbers for the PIN.');
      u.pinHash = hashPassword(pin);
      logActivity(u, 'set parent PIN');
      db.save();
      return send(res, 200, { pinSet: true });
    }
    if (p === '/api/family/time' && m === 'GET') {
      const u = needUser(req);
      if (!canParent(u)) throw httpError(403, 'Your account can’t do that.');
      const kids = S.users.filter((k) => isParentOf(k, u));
      return send(res, 200, { pinSet: !!u.pinHash, kids: Object.fromEntries(kids.map((k) => [k.id, status(k)])) });
    }
    if ((mm = p.match(/^\/api\/family\/kids\/([a-z0-9]+)\/time$/)) && m === 'POST') {
      const parent = needUser(req);
      if (!canParent(parent)) throw httpError(403, 'Your account can’t do that.');
      const kid = S.users.find((k) => k.id === mm[1] && isParentOf(k, parent));
      if (!kid) throw httpError(404, 'That kid account isn’t in your family.');
      const b = await readJson(req);
      const action = str(b.action, 20);
      if (action === 'max') {
        const minutes = Number(b.minutes);
        if (!validMinutes(minutes)) throw httpError(400, `Pick ${MIN_MIN} minutes to 2½ hours, in ${STEP_MIN}-minute steps.`);
        kid.screenTime = { ...(kid.screenTime || {}), maxMin: minutes };
        // A sitting already running never gets longer than the new limit.
        const t = timer(kid);
        if (!t.locked) t.limitMin = t.handoff ? Math.min(t.limitMin, minutes) : minutes;
        if (!t.locked && t.used >= t.limitMin * 60e3) lock(kid, 'time');
        logActivity(kid, 'time limit changed by parent', { minutes, byId: parent.id });
      } else if (action === 'start') {
        const minutes = minutesFrom(b, kid);
        const wasLocked = !!timer(kid).locked;
        newSitting(kid, minutes, { handoff: minutes < maxOf(kid) });
        kid.timer.lastSeen = 0; // the clock starts when they open Mosaic
        logActivity(kid, wasLocked ? 'unlocked by parent' : 'time limit set by parent', { minutes, byId: parent.id });
      } else if (action === 'lock') {
        lock(kid, 'parent', parent.id);
      } else {
        throw httpError(400, 'Unknown screen time action.');
      }
      db.save();
      return send(res, 200, { time: status(kid) });
    }
    return false;
  }

  return st;
}
