// Accounts for a kids' site: nobody can sign up on their own.
//   admin   - runs the site; creates invite codes for parents
//   parent  - joins with an invite code (email + password); creates and audits their kids
//   kid     - created by their parent; logs in with a username (no email needed)
//   curator - adults who add approved content (created by the admin)
// A parent can see everything their kid does on the site: saved tiles, every tile they
// shared (including ones the filter turned down), and a log of their activity.
import crypto from 'node:crypto';
import { AGE_BANDS } from './kid-filters.js';
import { interestsFor } from './interests.js';

export const ROLES = ['admin', 'curator', 'parent', 'kid'];
const USERNAME = /^[a-z0-9][a-z0-9_.-]{2,23}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KIDS_PER_PARENT = 10;
const INVITE_DAYS = 14;
const ACTIVITY_MAX = 20000;

// What a signed-in person learns about themselves.
export function userView(u) {
  if (!u) return null;
  return {
    id: u.id,
    role: u.role,
    ...(u.email ? { email: u.email } : {}),
    ...(u.username ? { username: u.username } : {}),
    displayName: displayName(u),
    saved: u.saved || [],
    interests: u.interests || [],
    interestsChosen: !!u.interestsSet,
    ...(u.role === 'kid' ? { room: !u.roomOff } : {}),
    ...(u.role === 'curator' && u.alsoParent ? { alsoParent: true } : {}),
  };
}

// Who can look after kids (My family, time limits, PIN). Parents and the admin always can.
// A curator can too once they accept another parent's invite, so one grown-up keeps one
// login for both jobs (their curator tools stay as they are).
export const canParent = (u) => !!u && (u.role === 'parent' || u.role === 'admin' || (u.role === 'curator' && !!u.alsoParent));

// A kid can have more than one parent (two parents sharing one kid). `parentId` is the
// parent who made the account; `coParentIds` are parents who joined it later with an invite.
// Every one of them has the same controls.
export const parentIdsOf = (kid) => [...new Set([kid.parentId, ...(kid.coParentIds || [])].filter(Boolean))];
export const isParentOf = (kid, user) => !!user && kid?.role === 'kid' && parentIdsOf(kid).includes(user.id);
// Things a parent does to a kid's account; the log names which parent did each one.
const PARENT_ACTIONS = new Set(['password changed by parent', 'paused by parent', 'unpaused by parent', 'locked by parent', 'unlocked by parent', 'unlocked with parent PIN', 'time limit set by parent', 'time limit set with parent PIN', 'time limit changed by parent', 'parent added', 'parent removed', 'parent left', 'filters changed by parent', 'tile hidden by parent', 'tile shown again by parent', 'room goal given by parent', 'room goal not yet', 'room turned on by parent', 'room turned off by parent', 'switched in by parent', 'switched out with a grown-up']);

export const displayName = (u) => (u ? u.displayName || u.name || u.username || (u.email ? u.email.split('@')[0] : 'Someone') : 'Someone');

export function createAccounts(ctx) {
  const { S, db, str, httpError, hashPassword, checkPassword, readJson, send, needUser, startSession, throttleLogin, failedLogin, sessionUser, parkCurrent } = ctx;
  S.invites ||= [];
  S.activity ||= [];

  // Record something a person did, so their parent (and the admin) can see it.
  function logActivity(user, type, detail = {}) {
    if (!user) return;
    S.activity.unshift({ at: Date.now(), userId: user.id, type, ...detail });
    if (S.activity.length > ACTIVITY_MAX) S.activity.length = ACTIVITY_MAX;
  }

  const findLogin = (login) => {
    const l = str(login, 200).toLowerCase();
    if (!l) return null;
    return S.users.find((u) => (l.includes('@') ? u.email === l : u.username === l)) || null;
  };
  const kidsOf = (parent) => S.users.filter((u) => isParentOf(u, parent));
  const parentsView = (kid) => parentIdsOf(kid).map((id) => S.users.find((u) => u.id === id)).filter(Boolean)
    .map((u) => ({ id: u.id, displayName: displayName(u), email: u.email || '', creator: u.id === kid.parentId }));
  const needRole = (req, ...roles) => {
    const u = needUser(req);
    if (!roles.includes(u.role)) throw httpError(403, 'Your account can’t do that.');
    return u;
  };
  const needParent = (req) => {
    const u = needUser(req);
    if (!canParent(u)) throw httpError(403, 'Your account can’t do that.');
    return u;
  };
  const checkNewPassword = (pw) => {
    if (typeof pw !== 'string' || pw.length < 8 || pw.length > 200) throw httpError(400, 'Use 8 or more letters, numbers and symbols for the password.');
    return pw;
  };
  const endSessionsFor = (userId) => {
    for (const [k, v] of Object.entries(S.sessions)) if (v.userId === userId) delete S.sessions[k];
  };
  const inviteView = (i) => ({
    code: i.code,
    note: i.note || '',
    created: i.created,
    expires: i.expires,
    usedAt: i.usedAt || null,
    usedBy: i.usedBy ? displayName(S.users.find((u) => u.id === i.usedBy)) : null,
    status: i.usedAt ? 'used' : i.expires < Date.now() ? 'expired' : 'open',
  });
  const kidSummary = (k) => {
    const subs = S.submissions.filter((s) => s.userId === k.id);
    return {
      id: k.id,
      username: k.username,
      displayName: displayName(k),
      created: k.created,
      paused: !!k.disabled,
      lastLogin: k.lastLogin || null,
      saved: (k.saved || []).length,
      tiles: { pending: subs.filter((s) => s.status === 'pending').length, approved: subs.filter((s) => s.status === 'approved').length, rejected: subs.filter((s) => s.status === 'rejected').length },
      parents: parentsView(k),
      band: AGE_BANDS.find((x) => x.id === k.filters?.band)?.label || '',
      room: !k.roomOff,
      roomAsks: Object.keys(k.room?.asks || {}).filter((id) => !k.room.earned?.[id]).length,
    };
  };
  const tileTitle = (id) => S.content.pins.find((p) => p.id === id)?.title || null;

  // Everything a parent can see about one kid.
  // `viewer` is the parent looking: their own changes read "you", the other parent's show a name.
  const whoDid = (kid, a, viewer) => {
    if (!PARENT_ACTIONS.has(a.type)) return null;
    const id = a.byId || kid.parentId; // before co-parents, only the kid's one parent could do these
    if (viewer && id === viewer.id) return 'you';
    return displayName(S.users.find((u) => u.id === id)) || 'a parent';
  };
  function kidAudit(kid, viewer) {
    return {
      kid: kidSummary(kid),
      interests: interestsFor(S, kid),
      interestsChosen: !!kid.interestsSet,
      saved: (kid.saved || []).map((id) => {
        const p = S.content.pins.find((x) => x.id === id);
        return p ? { id, title: p.title, category: p.category, image: p.image || '', shown: p.visible !== false } : { id, title: '(removed tile)', category: '', image: '', shown: false };
      }),
      tiles: S.submissions.filter((s) => s.userId === kid.id).map(submissionForOwner),
      boards: (kid.boards || []).map((b) => ({ title: b.title, created: b.created, tiles: b.pins.map((id) => tileTitle(id) || '(removed tile)') })),
      activity: S.activity.filter((a) => a.userId === kid.id).slice(0, 300).map(({ userId, byId, ...a }) => {
        const by = whoDid(kid, { ...a, byId }, viewer);
        return by ? { ...a, by } : a;
      }),
    };
  }

  // A submission as its owner (or their parent) sees it.
  function submissionForOwner(s) {
    return {
      id: s.id,
      status: s.status,
      created: s.created,
      reviewed: s.reviewed || null,
      note: s.note || '',
      autoRejected: !!s.auto?.blocked,
      reasons: s.auto?.blocked ? [...new Set(s.auto.reasons.map((r) => r.category))] : [],
      pin: { title: s.pin.title, image: s.pin.image, pictures: s.pin.pictures || [], description: s.pin.description, category: s.pin.category, link: s.pin.link },
    };
  }

  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    let mm;

    if (m === 'POST' && p === '/api/login') {
      throttleLogin(req);
      const b = await readJson(req);
      const user = findLogin(b.login ?? b.email);
      // Phones often add a space when a password is pasted or autofilled, so a password with
      // spaces around it also counts if it matches without them.
      const pw = String(b.password || '');
      if (!user || !(checkPassword(pw, user.hash) || (pw.trim() !== pw && checkPassword(pw.trim(), user.hash)))) throw failedLogin(req, 'That name and password don’t match an account.');
      if (user.disabled) throw httpError(403, user.role === 'kid' ? 'Your account is paused. Ask your parent.' : 'This account is paused. Contact the site admin.');
      user.lastLogin = Date.now();
      logActivity(user, 'login');
      // "Add account": keep the account already signed in here, to switch back to later.
      const keepOthers = b.keep && sessionUser?.(req) && sessionUser(req).id !== user.id;
      startSession(res, req, user, keepOthers ? { others: parkCurrent(req) } : {});
      return send(res, 200, { user: userView(user) });
    }

    // Anyone can check an invite code before filling in the form.
    if (m === 'GET' && p === '/api/join') {
      const inv = S.invites.find((i) => i.code === str(url.searchParams.get('code'), 40));
      return send(res, 200, { valid: !!inv && !inv.usedAt && inv.expires > Date.now() });
    }
    // A parent joins with an invite code from the admin.
    if (m === 'POST' && p === '/api/join') {
      throttleLogin(req);
      const b = await readJson(req);
      const inv = S.invites.find((i) => i.code === str(b.code, 40));
      if (!inv || inv.usedAt || inv.expires < Date.now()) throw failedLogin(req, 'That invite code isn’t valid. Ask the site admin for a new one.');
      const email = str(b.email, 200).toLowerCase();
      if (!EMAIL.test(email)) throw httpError(400, 'Enter a valid email address.');
      if (S.users.some((u) => u.email === email)) throw httpError(409, 'That email already has an account. Log in instead.');
      const user = { id: ctx.newId('u'), role: 'parent', email, displayName: str(b.displayName, 40) || email.split('@')[0], hash: hashPassword(checkNewPassword(b.password)), saved: [], created: Date.now() };
      S.users.push(user);
      inv.usedAt = Date.now();
      inv.usedBy = user.id;
      logActivity(user, 'joined');
      startSession(res, req, user);
      return send(res, 200, { user: userView(user) });
    }

    if (m === 'POST' && p === '/api/password') {
      const u = needUser(req);
      if (u.role === 'kid') throw httpError(403, 'Ask your parent to change your password.');
      throttleLogin(req);
      const b = await readJson(req);
      if (!checkPassword(String(b.current || ''), u.hash)) throw failedLogin(req, 'Your current password isn’t right.');
      u.hash = hashPassword(checkNewPassword(b.next));
      delete u.mustChangePassword;
      endSessionsFor(u.id);
      startSession(res, req, u);
      return send(res, 200, { ok: true });
    }

    // ---------------- parents
    if (p === '/api/family' && m === 'GET') {
      const parent = needParent(req);
      return send(res, 200, { kids: kidsOf(parent).map(kidSummary) });
    }
    if (p === '/api/family/kids' && m === 'POST') {
      const parent = needParent(req);
      const b = await readJson(req);
      if (kidsOf(parent).length >= KIDS_PER_PARENT) throw httpError(400, `A family can have up to ${KIDS_PER_PARENT} kid accounts.`);
      const username = str(b.username, 24).toLowerCase();
      if (!USERNAME.test(username)) throw httpError(400, 'Usernames are 3 to 24 letters or numbers (dots, dashes and underscores are OK). Don’t use their full name.');
      if (S.users.some((u) => u.username === username)) throw httpError(409, 'That username is taken. Try another.');
      if (b.band && !AGE_BANDS.some((x) => x.id === b.band)) throw httpError(400, 'Pick an age band from the list.');
      const kid = { id: ctx.newId('u'), role: 'kid', username, displayName: str(b.displayName, 40) || username, parentId: parent.id, hash: hashPassword(checkNewPassword(b.password)), saved: [], created: Date.now(), ...(b.band ? { filters: { band: b.band, updated: Date.now(), updatedBy: parent.id } } : {}) };
      S.users.push(kid);
      logActivity(parent, 'created kid account', { kid: kid.username });
      db.save();
      return send(res, 200, { kid: kidSummary(kid) });
    }
    if ((mm = p.match(/^\/api\/family\/kids\/([a-z0-9]+)(?:\/(password|pause))?$/))) {
      const parent = needParent(req);
      const kid = kidsOf(parent).find((k) => k.id === mm[1]);
      if (!kid) throw httpError(404, 'That kid account isn’t in your family.');
      if (m === 'GET' && !mm[2]) return send(res, 200, kidAudit(kid, parent));
      if (m === 'POST' && mm[2] === 'password') {
        const b = await readJson(req);
        kid.hash = hashPassword(checkNewPassword(b.password));
        endSessionsFor(kid.id);
        logActivity(kid, 'password changed by parent', { byId: parent.id });
        db.save();
        return send(res, 200, { ok: true });
      }
      if (m === 'POST' && mm[2] === 'pause') {
        const b = await readJson(req);
        kid.disabled = !!b.paused;
        if (kid.disabled) endSessionsFor(kid.id);
        logActivity(kid, kid.disabled ? 'paused by parent' : 'unpaused by parent', { byId: parent.id });
        db.save();
        return send(res, 200, { kid: kidSummary(kid) });
      }
    }

    // ---------------- admin: invites and families
    if (p === '/api/admin/families' && m === 'GET') {
      needRole(req, 'admin');
      const parents = S.users.filter((u) => u.role === 'parent' || (canParent(u) && kidsOf(u).length)).map((par) => ({
        id: par.id, email: par.email, displayName: displayName(par), created: par.created, paused: !!par.disabled, lastLogin: par.lastLogin || null,
        kids: kidsOf(par).map(kidSummary),
      }));
      return send(res, 200, { parents, invites: S.invites.map(inviteView) });
    }
    if (p === '/api/admin/invites' && m === 'POST') {
      const admin = needRole(req, 'admin');
      const b = await readJson(req);
      const inv = { code: crypto.randomBytes(6).toString('hex'), note: str(b.note, 120), created: Date.now(), expires: Date.now() + INVITE_DAYS * 864e5, by: admin.id };
      S.invites.unshift(inv);
      db.save();
      return send(res, 200, { invite: inviteView(inv) });
    }
    if ((mm = p.match(/^\/api\/admin\/invites\/([a-f0-9]{12})$/)) && m === 'DELETE') {
      needRole(req, 'admin');
      S.invites = S.invites.filter((i) => i.code !== mm[1]);
      db.save();
      return send(res, 200, { ok: true });
    }
    if ((mm = p.match(/^\/api\/admin\/users\/([a-z0-9]+)\/pause$/)) && m === 'POST') {
      needRole(req, 'admin');
      const u = S.users.find((x) => x.id === mm[1]);
      if (!u || u.role === 'admin') throw httpError(404, 'No such account.');
      const b = await readJson(req);
      u.disabled = !!b.paused;
      if (u.disabled) {
        endSessionsFor(u.id);
        // Pausing a parent pauses their kids too, unless another parent who isn't paused
        // shares the kid (that parent still looks after them).
        if (canParent(u)) {
          for (const k of kidsOf(u)) {
            const others = parentIdsOf(k).filter((id) => id !== u.id).map((id) => S.users.find((x) => x.id === id));
            if (others.some((o) => o && !o.disabled)) continue;
            k.disabled = true;
            endSessionsFor(k.id);
          }
        }
      }
      db.save();
      return send(res, 200, { ok: true });
    }
    return false;
  }

  return { route, logActivity, submissionForOwner, displayName, kidsOf, endSessionsFor, checkNewPassword, findLogin };
}
