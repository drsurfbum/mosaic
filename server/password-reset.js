// Forgotten passwords for grown-ups. A parent (or curator) types their email on /reset/;
// if it belongs to an account, Mosaic emails a one-time link that lets them choose a new
// password. Kids have no email and can't reset their own password: their parent does it
// from the Family page. The admin's password is changed from Site & settings, not by email.
//
//   - The answer is the same whether or not the email has an account, so the form can't be
//     used to find out who's on the site.
//   - Links work once, for an hour (admin-made links: a day), and only the newest one counts.
//     Only a hash of each link's secret is stored.
//   - The secret is in the part of the link after "#", which browsers never send to servers,
//     so it doesn't land in the host's request logs.
//   - Using a link signs the account out everywhere else, and the person gets an email saying
//     their password was changed.
//   - When email isn't set up, the admin can make a reset link from the Families tab and
//     pass it on by text.
import crypto from 'node:crypto';

const SELF_MINUTES = 60;
const ADMIN_HOURS = 24;
const PER_EMAIL_PER_HOUR = 3;
const PER_VISITOR_PER_15_MIN = 10;
// Admins with a real email can reset too (the built-in admin@mosaic.local can't get mail).
const RESETTABLE = ['parent', 'curator', 'admin'];

const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

export function createPasswordReset(ctx) {
  const { S, db, str, httpError, hashPassword, readJson, send, needUser, startSession, throttleLogin, failedLogin, clientIp, mailer, publicUrl, logActivity, userView, log } = ctx;
  S.resets ||= [];
  const recent = new Map(); // email -> times it was asked for in the last hour
  const asks = new Map(); // visitor address -> times they asked in the last 15 minutes
  function throttleAsks(req) {
    const now = Date.now();
    if (asks.size > 10000) for (const [k, v] of asks) if (!v.some((t) => t > now - 15 * 60e3)) asks.delete(k);
    const ip = clientIp(req);
    const times = (asks.get(ip) || []).filter((t) => t > now - 15 * 60e3);
    if (times.length >= PER_VISITOR_PER_15_MIN) throw httpError(429, 'Too many tries. Please wait a few minutes.');
    times.push(now);
    asks.set(ip, times);
  }

  const live = () => {
    const now = Date.now();
    S.resets = S.resets.filter((r) => r.expires > now);
    return S.resets;
  };
  const findReset = (token) => {
    const t = str(token, 200);
    if (!/^[a-f0-9]{64}$/.test(t)) return null;
    const h = hashToken(t);
    const r = live().find((x) => x.hash === h);
    const user = r && S.users.find((u) => u.id === r.userId);
    return user && RESETTABLE.includes(user.role) && !user.disabled ? { r, user } : null;
  };
  function makeLink(user, { minutes, by }) {
    const token = crypto.randomBytes(32).toString('hex');
    S.resets = live().filter((r) => r.userId !== user.id); // only the newest link works
    S.resets.push({ hash: hashToken(token), userId: user.id, expires: Date.now() + minutes * 60e3, by, created: Date.now() });
    db.save();
    return `/reset/#t=${token}`;
  }
  const siteName = () => S.content?.site?.name || 'Mosaic';

  async function emailLink(user, path) {
    const link = publicUrl + path;
    const name = siteName();
    const sent = await mailer.send({
      to: user.email,
      subject: `Reset your ${name} password`,
      text: `Hi ${user.displayName || ''},\n\nSomeone (hopefully you) asked to reset the password for your ${name} account.\n\nChoose a new password here (this link works once, for the next hour):\n${link}\n\nIf you didn't ask for this, you can ignore this email. Your password won't change.\n`,
    });
    if (!sent) log('A password reset email could not be sent. Check RESEND_API_KEY and MAIL_FROM, or make a reset link from the admin Families tab.');
  }
  function emailChanged(user) {
    if (!mailer.enabled || !user.email) return;
    const name = siteName();
    mailer.send({
      to: user.email,
      subject: `Your ${name} password was changed`,
      text: `Hi ${user.displayName || ''},\n\nThe password for your ${name} account was just changed with a reset link.\n\nIf that wasn't you, contact the site's admin right away.\n`,
    });
  }

  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    let mm;

    // Is email set up? (The reset page says so if it isn't.)
    if (m === 'GET' && p === '/api/password-reset') {
      const token = url.searchParams.get('token');
      if (token) return send(res, 200, { valid: !!findReset(token) });
      return send(res, 200, { email: mailer.enabled && !!publicUrl });
    }

    // Ask for a link. Always the same answer.
    if (m === 'POST' && p === '/api/password-reset') {
      throttleAsks(req);
      const b = await readJson(req);
      const email = str(b.email, 200).toLowerCase();
      if (!email.includes('@')) throw httpError(400, 'Enter the email you log in with.');
      const now = Date.now();
      const times = (recent.get(email) || []).filter((t) => t > now - 3600e3);
      if (recent.size > 5000) for (const [k, v] of recent) if (!v.some((t) => t > now - 3600e3)) recent.delete(k);
      const user = S.users.find((u) => u.email === email && RESETTABLE.includes(u.role) && !u.disabled);
      if (user && times.length < PER_EMAIL_PER_HOUR && mailer.enabled && publicUrl) {
        times.push(now);
        const path = makeLink(user, { minutes: SELF_MINUTES, by: 'self' });
        logActivity(user, 'asked for a password reset link');
        emailLink(user, path); // not awaited, so the answer takes the same time either way
      }
      recent.set(email, times);
      return send(res, 200, { ok: true });
    }

    // Use a link to choose a new password.
    if (m === 'POST' && p === '/api/password-reset/confirm') {
      throttleLogin(req);
      const b = await readJson(req);
      const found = findReset(b.token);
      if (!found) throw failedLogin(req, 'That reset link has expired or was already used. Ask for a new one.');
      const pw = b.password;
      if (typeof pw !== 'string' || pw.length < 8 || pw.length > 200) throw httpError(400, 'Use 8 or more letters, numbers and symbols for the password.');
      const { user } = found;
      user.hash = hashPassword(pw);
      delete user.mustChangePassword;
      S.resets = S.resets.filter((r) => r.userId !== user.id);
      for (const [k, v] of Object.entries(S.sessions)) if (v.userId === user.id) delete S.sessions[k];
      logActivity(user, found.r.by === 'admin' ? 'password reset with a link from the admin' : 'password reset by email');
      user.lastLogin = Date.now();
      startSession(res, req, user);
      emailChanged(user);
      return send(res, 200, { user: userView(user) });
    }

    // The admin makes a reset link for a parent or curator, to pass on another way.
    if ((mm = p.match(/^\/api\/admin\/users\/([a-z0-9]+)\/reset-link$/)) && m === 'POST') {
      const admin = needUser(req);
      if (admin.role !== 'admin') throw httpError(403, 'Only the admin can do that.');
      const user = S.users.find((u) => u.id === mm[1]);
      if (!user || user.role === 'admin' || !RESETTABLE.includes(user.role)) throw httpError(404, 'Reset links are for parent and curator accounts. Kids’ passwords are changed by their parent.');
      if (user.disabled) throw httpError(400, 'That account is paused. Unpause it first.');
      const path = makeLink(user, { minutes: ADMIN_HOURS * 60, by: 'admin' });
      logActivity(user, 'admin made a password reset link');
      return send(res, 200, { link: path, hours: ADMIN_HOURS });
    }
    return false;
  }

  return { route };
}
