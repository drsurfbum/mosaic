// Two parents sharing a kid. A parent of a kid invites another grown-up by email from
// My family; the email holds a one-time link. Opening it, they either make a parent login
// (with the invited email) or sign in with the parent login they already have, and then
// they have the same controls as the first parent: see everything, time limits, pause,
// password, and their own PIN for unlocking.
//
//   - Only someone who already looks after the kid can invite, so Mosaic stays invite-only.
//   - A link works once, for INVITE_DAYS, and only for the email it was sent to.
//     Only a hash of its secret is stored, and the secret sits after "#" in the link so it
//     never lands in the host's request logs.
//   - The kid's activity log names who added or removed a parent.
//   - The parent who made the kid's account (or the site admin) can remove a co-parent;
//     a co-parent can remove themselves. The parent who made the account can't be removed.
import crypto from 'node:crypto';
import { parentIdsOf, isParentOf } from './accounts.js';

const INVITE_DAYS = 7;
const MAX_PARENTS = 4;
const OPEN_PER_KID = 3;
const SENT_PER_PARENT_PER_DAY = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PARENT_ROLES = ['parent', 'admin'];

const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

export function createCoParents(ctx) {
  const { S, db, str, httpError, hashPassword, checkPassword, readJson, send, needUser, sessionUser, startSession, throttleLogin, failedLogin, mailer, publicUrl, log, logActivity, userView, displayName, accounts } = ctx;
  S.coInvites ||= [];

  const live = () => {
    const now = Date.now();
    S.coInvites = S.coInvites.filter((i) => !i.usedAt && i.expires > now);
    return S.coInvites;
  };
  const findInvite = (token) => {
    const t = str(token, 200);
    if (!/^[a-f0-9]{64}$/.test(t)) return null;
    const h = hashToken(t);
    const inv = live().find((i) => i.hash === h);
    const kid = inv && S.users.find((u) => u.id === inv.kidId && u.role === 'kid');
    const from = inv && S.users.find((u) => u.id === inv.by);
    // The invite dies if the parent who sent it no longer looks after the kid.
    return inv && kid && from && !from.disabled && isParentOf(kid, from) ? { inv, kid, from } : null;
  };
  const inviteView = (i) => ({ id: i.id, email: i.email, created: i.created, expires: i.expires, by: displayName(S.users.find((u) => u.id === i.by)) });
  const siteName = () => S.content?.site?.name || 'Mosaic';
  const myKid = (req, kidId) => {
    const parent = needUser(req);
    if (!PARENT_ROLES.includes(parent.role)) throw httpError(403, 'Your account can’t do that.');
    const kid = S.users.find((u) => u.id === kidId && isParentOf(u, parent));
    if (!kid) throw httpError(404, 'That kid account isn’t in your family.');
    return { parent, kid };
  };
  const parentsInfo = (kid, viewer) => ({
    parents: parentIdsOf(kid).map((id) => S.users.find((u) => u.id === id)).filter(Boolean).map((u) => ({
      id: u.id, displayName: displayName(u), email: u.email || '', creator: u.id === kid.parentId, you: u.id === viewer.id,
      canRemove: u.id !== kid.parentId && (u.id === viewer.id || viewer.id === kid.parentId),
    })),
    invites: live().filter((i) => i.kidId === kid.id).map(inviteView),
    canInvite: parentIdsOf(kid).length < MAX_PARENTS,
    email: mailer.enabled && !!publicUrl,
  });
  function addParent(kid, user, inv) {
    kid.coParentIds = [...new Set([...(kid.coParentIds || []), user.id])];
    inv.usedAt = Date.now();
    inv.usedBy = user.id;
    S.coInvites = S.coInvites.filter((i) => !(i.kidId === kid.id && i.email === inv.email));
    logActivity(kid, 'parent added', { byId: inv.by, parent: displayName(user) });
    logActivity(user, 'joined a kid as their parent', { kid: kid.username });
    db.save();
  }
  function removeParent(kid, userId, byId) {
    const gone = S.users.find((u) => u.id === userId);
    kid.coParentIds = (kid.coParentIds || []).filter((id) => id !== userId);
    logActivity(kid, byId === userId ? 'parent left' : 'parent removed', { byId, parent: displayName(gone) });
    db.save();
  }

  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    let mm;

    // ---------------- a parent managing who else looks after their kid
    if ((mm = p.match(/^\/api\/family\/kids\/([a-z0-9]+)\/parents$/))) {
      const { parent, kid } = myKid(req, mm[1]);
      if (m === 'GET') return send(res, 200, parentsInfo(kid, parent));
      if (m === 'POST') {
        const b = await readJson(req);
        const email = str(b.email, 200).toLowerCase();
        if (!EMAIL.test(email)) throw httpError(400, 'Enter the other parent’s email address.');
        if (parentIdsOf(kid).length >= MAX_PARENTS) throw httpError(400, `A kid can have up to ${MAX_PARENTS} parents on Mosaic.`);
        const existing = S.users.find((u) => u.email === email);
        if (existing && isParentOf(kid, existing)) throw httpError(409, `${displayName(existing)} already looks after ${displayName(kid)}.`);
        if (existing && !PARENT_ROLES.includes(existing.role)) throw httpError(409, 'That email belongs to a Mosaic account that can’t be a parent. Ask the site admin.');
        if (live().filter((i) => i.kidId === kid.id).length >= OPEN_PER_KID) throw httpError(400, 'There are already a few invites waiting. Cancel one first.');
        const day = Date.now() - 864e5;
        if (S.coInvites.filter((i) => i.by === parent.id && i.created > day).length >= SENT_PER_PARENT_PER_DAY) throw httpError(429, 'That’s a lot of invites for one day. Try again tomorrow.');
        const token = crypto.randomBytes(32).toString('hex');
        // A new invite to the same email replaces the old one.
        S.coInvites = live().filter((i) => !(i.kidId === kid.id && i.email === email));
        const inv = { id: crypto.randomBytes(6).toString('hex'), hash: hashToken(token), kidId: kid.id, email, by: parent.id, created: Date.now(), expires: Date.now() + INVITE_DAYS * 864e5 };
        S.coInvites.push(inv);
        logActivity(parent, 'invited a parent', { kid: kid.username, email });
        db.save();
        const path = `/join/#co=${token}`;
        let emailed = false;
        if (mailer.enabled && publicUrl) {
          const name = siteName();
          emailed = await mailer.send({
            to: email,
            subject: `${displayName(parent)} invited you to ${name}`,
            text: `Hi,\n\n${displayName(parent)} invited you to help look after ${displayName(kid)} on ${name}, a kid-safe place for ideas and pictures.\n\nAs one of ${displayName(kid)}'s parents you'll see everything they do there and can set their screen time, unlock it with your own PIN, and pause or change their account.\n\nAccept here (this link works once, for the next ${INVITE_DAYS} days):\n${publicUrl + path}\n\nIf you weren't expecting this, you can ignore this email.\n`,
          });
          if (!emailed) log('A co-parent invite email could not be sent. Check RESEND_API_KEY and MAIL_FROM.');
        }
        // The inviting parent gets the link too, to text it if the email doesn't arrive.
        return send(res, 200, { ...parentsInfo(kid, parent), emailed, link: path });
      }
    }
    if ((mm = p.match(/^\/api\/family\/kids\/([a-z0-9]+)\/parents\/invites\/([a-f0-9]{12})$/)) && m === 'DELETE') {
      const { parent, kid } = myKid(req, mm[1]);
      S.coInvites = S.coInvites.filter((i) => !(i.kidId === kid.id && i.id === mm[2]));
      db.save();
      return send(res, 200, parentsInfo(kid, parent));
    }
    if ((mm = p.match(/^\/api\/family\/kids\/([a-z0-9]+)\/parents\/([a-z0-9]+)$/)) && m === 'DELETE') {
      const { parent, kid } = myKid(req, mm[1]);
      const target = mm[2];
      if (target === kid.parentId) throw httpError(400, 'The parent who made this account can’t be removed. Ask the site admin if this needs to change.');
      if (!(kid.coParentIds || []).includes(target)) throw httpError(404, 'That person isn’t one of this kid’s parents.');
      if (target !== parent.id && parent.id !== kid.parentId) throw httpError(403, 'Only the parent who made this account can remove another parent.');
      removeParent(kid, target, parent.id);
      if (target === parent.id) return send(res, 200, { left: true });
      return send(res, 200, parentsInfo(kid, parent));
    }

    // ---------------- the site admin can remove a co-parent from the Families tab
    if ((mm = p.match(/^\/api\/admin\/kids\/([a-z0-9]+)\/parents\/([a-z0-9]+)$/)) && m === 'DELETE') {
      const admin = needUser(req);
      if (admin.role !== 'admin') throw httpError(403, 'Only the admin can do that.');
      const kid = S.users.find((u) => u.id === mm[1] && u.role === 'kid');
      if (!kid || !(kid.coParentIds || []).includes(mm[2])) throw httpError(404, 'That person isn’t one of this kid’s parents.');
      removeParent(kid, mm[2], admin.id);
      return send(res, 200, { ok: true });
    }

    // ---------------- the invited parent opening their link
    if (p === '/api/co-invite' && m === 'GET') {
      const found = findInvite(url.searchParams.get('token'));
      if (!found) return send(res, 200, { valid: false });
      const { inv, kid, from } = found;
      const me = sessionUser(req);
      return send(res, 200, {
        valid: true,
        email: inv.email,
        kid: displayName(kid),
        from: displayName(from),
        hasAccount: S.users.some((u) => u.email === inv.email),
        signedInAs: me ? { email: me.email || '', role: me.role, match: me.email === inv.email } : null,
      });
    }
    if (p === '/api/co-invite/accept' && m === 'POST') {
      throttleLogin(req);
      const b = await readJson(req);
      const found = findInvite(b.token);
      if (!found) throw failedLogin(req, 'That invite link has expired or was already used. Ask for a new one.');
      const { inv, kid } = found;
      let user = S.users.find((u) => u.email === inv.email);
      const me = sessionUser(req);
      if (user) {
        if (user.disabled) throw httpError(403, 'This account is paused. Contact the site admin.');
        if (!PARENT_ROLES.includes(user.role)) throw httpError(409, 'That email belongs to a Mosaic account that can’t be a parent. Ask the site admin.');
        // Already signed in as the invited parent, or they type that account's password.
        if (me?.id !== user.id) {
          const pw = String(b.password || '');
          if (!checkPassword(pw, user.hash) && !(pw.trim() !== pw && checkPassword(pw.trim(), user.hash))) throw failedLogin(req, 'That password doesn’t match the account for this email.');
        }
      } else {
        // A new parent login for the invited email; the invite stands in for the admin's code.
        user = { id: ctx.newId('u'), role: 'parent', email: inv.email, displayName: str(b.displayName, 40) || inv.email.split('@')[0], hash: hashPassword(accounts.checkNewPassword(b.password)), saved: [], created: Date.now(), invitedBy: inv.by };
        S.users.push(user);
        logActivity(user, 'joined');
      }
      if (!isParentOf(kid, user)) addParent(kid, user, inv);
      user.lastLogin = Date.now();
      if (me?.id !== user.id) startSession(res, req, user);
      else db.save();
      return send(res, 200, { user: userView(user), kid: displayName(kid) });
    }
    return false;
  }

  return { route };
}
