// Mosaic back end: serves the built site and a small JSON API.
//   - content the admin controls (pins, boards, page text, rules)
//   - invite-only accounts: parents join with an admin's invite code and create their
//     kids' accounts (scrypt-hashed passwords, HttpOnly session cookies); see accounts.js
//   - nothing is shown to anyone who isn't signed in
//   - picture uploads (PNG, JPEG, GIF, WebP; checked by their bytes)
//   - tiles kids share: checked by the content filter, then by a person (moderation.js)
// Run with `npm start` (PORT, DATA_DIR, ADMIN_EMAIL, ADMIN_PASSWORD are optional;
// RESEND_API_KEY + MAIL_FROM turn on password reset emails).
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createMcp } from './mcp.js';
import { normalizeDomain, linkAllowed } from './safety.js';
import { filterForViewer, createKidFilters } from './kid-filters.js';
import { createInterests } from './interests.js';
import { createRoom } from './room.js';
import { createAccounts, userView, displayName } from './accounts.js';
import { createScreenTime } from './screen-time.js';
import { createCoParents } from './coparents.js';
import { autoReview, kidNote } from './moderation.js';
import { createLocalizer } from './localize.js';
import { createCurator } from './curator.js';
import { createBeta } from './beta.js';
import { createMyBoards } from './my-boards.js';
import { createInbox } from './inbox.js';
import { createScreener } from './screen.js';
import { createSuggester } from './suggest.js';
import { createMailer } from './mailer.js';
import { createPasswordReset } from './password-reset.js';
import { cleanMedia, cleanTags, tileText, LOCAL_IMAGE, LOCAL_VIDEO, MAX_PICTURES } from './tile-media.js';
import { createSwitcher } from './switch.js';
import { tileCounts, tileCountsLine } from './tile-counts.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const LIMITS = { json: 2 * 1024 * 1024, upload: 8 * 1024 * 1024, submissionsPerDay: 30, loginTries: 10 };
const SESSION_DAYS = 30;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

// ------------------------------------------------------------------ helpers
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isHttp = (u) => /^https?:\/\/[^\s"'<>]+$/i.test(u);
const imageUrl = (u) => {
  const s = str(u, 2000);
  return isHttp(s) || /^\/uploads\/[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(s) ? s : '';
};
const linkUrl = (u) => (isHttp(str(u, 2000)) ? str(u, 2000) : '');
const hex = /^#[0-9a-f]{6}$/i;
const PALETTES = [
  ['#f3c9a0', '#b5452b', '#fff1dc'], ['#dfe6e9', '#46607a', '#f4f7f9'], ['#f2d1d1', '#9e3b4a', '#fff0f0'],
  ['#dcebd2', '#3f7a2f', '#f2f8ee'], ['#e3dcd2', '#3d3a36', '#f7f3ee'], ['#cfe6f2', '#1f6f9c', '#eef7fb'],
];
const newId = (prefix) => `${prefix}${crypto.randomBytes(5).toString('hex')}`;

export function cleanPin(p, i = 0) {
  if (!p || typeof p !== 'object') return null;
  const title = str(p.title, 200);
  if (!title) return null;
  const ratio = Number(p.ratio);
  return {
    id: /^[a-z0-9_-]{1,40}$/i.test(p.id || '') ? p.id : newId('p'),
    title,
    category: str(p.category, 60) || 'General',
    image: imageUrl(p.image),
    palette: Array.isArray(p.palette) && p.palette.length === 3 && p.palette.every((c) => hex.test(c)) ? p.palette : PALETTES[i % PALETTES.length],
    ratio: ratio >= 0.5 && ratio <= 3 ? ratio : 1.5,
    link: linkUrl(p.link),
    description: str(p.description, 2000),
    visible: p.visible !== false,
    ...(p.submittedBy ? { submittedBy: str(p.submittedBy, 40) } : {}),
    ...goesWith(p.goesWith),
    ...cleanTags(p.tags),
    // carousel pictures, how-to steps, credit and video (tile-media.js)
    ...cleanMedia(p, imageUrl),
  };
}

// Tiles a curator picked to go with this one; they show first under it.
function goesWith(list) {
  if (!Array.isArray(list)) return {};
  const ids = [...new Set(list.map((x) => str(x, 40)).filter((x) => /^[a-z0-9_-]{1,40}$/i.test(x)))].slice(0, 12);
  return ids.length ? { goesWith: ids } : {};
}

function cleanBoard(b) {
  if (!b || typeof b !== 'object' || !str(b.title, 200)) return null;
  const places = ['home', 'ideas-festive', 'ideas-featured'];
  return {
    id: /^[a-z0-9_-]{1,40}$/i.test(b.id || '') ? b.id : newId('b'),
    title: str(b.title, 200),
    category: str(b.category, 60),
    owner: str(b.owner, 80),
    pinCount: Math.max(0, Math.min(1e6, Number(b.pinCount) || 0)),
    age: str(b.age, 20),
    cover: (Array.isArray(b.cover) ? b.cover : []).slice(0, 3).map((x) => str(x, 40)),
    places: (Array.isArray(b.places) ? b.places : []).filter((x) => places.includes(x)),
    visible: b.visible !== false,
    // Tiles on a board, newest first (boards made by curators). Older boards have none
    // and show their cover tiles plus tiles of the same topic.
    ...(Array.isArray(b.pins) ? { pins: b.pins.map((x) => str(x, 40)).filter(Boolean).slice(0, 5000) } : {}),
  };
}

const strList = (a, max, n) => (Array.isArray(a) ? a.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);

function cleanContent(c, prev) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.pins) || !Array.isArray(c.boards)) throw httpError(400, 'Content needs pins and boards lists.');
  return {
    version: 1,
    site: { name: str(c.site?.name, 60) || 'Mosaic', tagline: str(c.site?.tagline, 300) },
    settings: {
      showLoginPrompt: !!c.settings?.showLoginPrompt,
      homefeedCategories: strList(c.settings?.homefeedCategories, 60, 200),
      blockedWords: strList(c.settings?.blockedWords, 80, 500),
      allowedLinkDomains: strList(c.settings?.allowedLinkDomains, 253, 500).map(normalizeDomain).filter(Boolean),
    },
    categories: strList(c.categories, 60, 100),
    // Page text is shown escaped by the site; keep its shape, cap its size.
    pages: c.pages && typeof c.pages === 'object' && JSON.stringify(c.pages).length < 200000 ? c.pages : prev.pages,
    pins: c.pins.map(cleanPin).filter(Boolean).slice(0, 50000),
    boards: c.boards.map(cleanBoard).filter(Boolean).slice(0, 5000),
  };
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [, saltHex, hashHex] = String(stored).split('$');
  if (!saltHex || !hashHex) return false;
  const want = Buffer.from(hashHex, 'hex');
  const got = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), want.length);
  return crypto.timingSafeEqual(want, got);
}
const tokenHash = (t) => crypto.createHash('sha256').update(t).digest('hex');

function sniffImage(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 6 && buf.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(httpError(413, 'That is too large.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req, LIMITS.json);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch { throw httpError(400, 'The request was not valid JSON.'); }
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(data);
}

// ------------------------------------------------------------------ server
export function createApp({ dataDir = path.join(here, '..', 'data'), distDir = path.join(here, '..', 'dist'), adminEmail, adminPassword, log = console.log, allowPrivateImages = false, autoLocalize = true, autoBackup = true, trustProxy = 0, extraAdmins = [], imageFetchOptions, screener: screenerOpt, suggester: suggesterOpt, mailer: mailerOpt, publicUrl = '' } = {}) {
  const seedFile = [path.join(distDir, 'content.json'), path.join(here, '..', 'public', 'content.json')].find((f) => existsSync(f));
  const seed = seedFile ? JSON.parse(readFileSync(seedFile, 'utf8')) : { site: { name: 'Mosaic' }, settings: {}, categories: [], pages: {}, pins: [], boards: [] };
  const db = openDb(dataDir, seed);
  const S = db.state;
  const uploadsDir = path.join(dataDir, 'uploads');

  // Make sure an admin account exists.
  if (!S.users.some((u) => u.role === 'admin')) {
    const email = (adminEmail || 'admin@example.com').toLowerCase();
    const pw = adminPassword || crypto.randomBytes(9).toString('base64url');
    const existing = S.users.find((u) => u.email === email);
    if (existing) { existing.role = 'admin'; existing.hash = hashPassword(pw); }
    else S.users.push({ id: newId('u'), email, displayName: 'Admin', hash: hashPassword(pw), role: 'admin', saved: [], created: Date.now() });
    db.save();
    if (!adminPassword) {
      const note = path.join(dataDir, 'admin-login.txt');
      writeFileSync(note, `Admin login for your site\nEmail: ${email}\nPassword: ${pw}\n\nLog in at /admin/, then change this password under "Site & settings" and delete this file.\n`, { mode: 0o600 });
      log(`Admin account created. Login details are in ${note}`);
    }
  }

  // Personal admin accounts named in EXTRA_ADMINS (emails). They start with no usable
  // password: the owner sets one from the "Forgot password" email. An email that already
  // belongs to another kind of account is left alone, so a parent never becomes an admin by accident.
  for (const raw of extraAdmins) {
    const email = String(raw || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
    const existing = S.users.find((u) => u.email === email);
    if (existing) {
      if (existing.role !== 'admin') log(`EXTRA_ADMINS: ${email} is already a ${existing.role} account, so it was not made an admin.`);
      continue;
    }
    S.users.push({ id: newId('u'), email, displayName: 'Admin', hash: hashPassword(crypto.randomBytes(24).toString('base64url')), role: 'admin', saved: [], created: Date.now() });
    db.save();
    log(`Admin account added for ${email}. Set its password with "Forgot password" on the login page.`);
  }

  // Older databases: open sign-up "members" become paused accounts until the admin
  // decides about them, and approved tiles stop carrying the sharer's email.
  {
    let touched = false;
    for (const u of S.users) {
      if (u.role === 'member') { u.role = 'parent'; u.disabled = true; touched = true; }
    }
    for (const p of S.content.pins) {
      if (p.submittedBy && p.submittedBy.includes('@')) {
        p.submittedBy = S.users.find((u) => u.email === p.submittedBy)?.id || '';
        if (!p.submittedBy) delete p.submittedBy;
        touched = true;
      }
    }
    if (S.content.settings && 'adminPassword' in S.content.settings) { delete S.content.settings.adminPassword; touched = true; }
    if (touched) db.save();
  }

  const loginTries = new Map();
  // `viewer` is the signed-in person: a kid gets only what their age band and parents allow.
  const publicContent = (viewer) => {
    const { settings = {}, ...c } = S.content;
    // visitors get only the settings the pages use
    return { ...c, settings: { homefeedCategories: settings.homefeedCategories || [] }, rev: S.rev, ...filterForViewer(S, viewer) };
  };
  const sharedBy = (userId) => {
    const u = S.users.find((x) => x.id === userId);
    return u ? `${displayName(u)} (${u.role}${u.username ? `, @${u.username}` : ''})` : 'unknown';
  };

  function sessionUser(req) {
    const t = parseCookies(req).sid;
    if (!t) return null;
    const s = S.sessions[tokenHash(t)];
    // A parked session (another account kept on this device) only opens through a switch.
    if (!s || s.parked || s.expires < Date.now()) return null;
    const u = S.users.find((x) => x.id === s.userId);
    return u && !u.disabled ? u : null;
  }
  // The session record behind this request's cookie (parked or not), for account switching.
  function currentSession(req) {
    const t = parseCookies(req).sid;
    if (!t) return null;
    const hash = tokenHash(t);
    const rec = S.sessions[hash];
    if (!rec || rec.parked || rec.expires < Date.now()) return null;
    return { hash, rec };
  }
  // `others`: sessions of other accounts kept on this device (see switch.js).
  function startSession(res, req, user, { others } = {}) {
    const token = crypto.randomBytes(32).toString('hex');
    S.sessions[tokenHash(token)] = { userId: user.id, expires: Date.now() + SESSION_DAYS * 864e5, ...(others?.length ? { others } : {}) };
    // drop expired sessions now and then
    for (const [k, v] of Object.entries(S.sessions)) if (v.expires < Date.now()) delete S.sessions[k];
    db.save();
    const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted ? '; Secure' : '';
    res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
  }
  const needUser = (req) => {
    const u = sessionUser(req);
    if (!u) throw httpError(401, 'Please log in first.');
    return u;
  };
  const needAdmin = (req) => {
    const u = needUser(req);
    if (u.role !== 'admin') throw httpError(403, 'Only the admin can do that.');
    return u;
  };
  // The visitor's address. Behind a host's proxy (Render) every connection comes from the
  // proxy, so with trustProxy = N we read the address that the Nth proxy from us appended to
  // X-Forwarded-For. Entries further left are typed by the visitor and can't be trusted.
  function clientIp(req) {
    const socketIp = req.socket.remoteAddress || 'x';
    if (!trustProxy) return socketIp;
    const hops = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
    return hops[hops.length - trustProxy] || socketIp;
  }
  // Counts failed password attempts per address; too many in 15 minutes pauses logins from it.
  function tries(req) {
    const ip = clientIp(req);
    const now = Date.now();
    if (loginTries.size > 10000) for (const [k, v] of loginTries) if (now > v.reset) loginTries.delete(k);
    const t = loginTries.get(ip) || { n: 0, reset: now + 15 * 60e3 };
    if (now > t.reset) { t.n = 0; t.reset = now + 15 * 60e3; }
    loginTries.set(ip, t);
    return t;
  }
  function throttleLogin(req) {
    if (tries(req).n >= LIMITS.loginTries) throw httpError(429, 'Too many tries. Please wait a few minutes.');
  }
  function failedLogin(req, message) {
    tries(req).n += 1;
    return httpError(401, message);
  }

  const accounts = createAccounts({
    S, db, str, httpError, hashPassword, checkPassword, readJson, send, needUser, startSession, throttleLogin, failedLogin, newId,
    sessionUser, parkCurrent: (req) => switcher.parkCurrent(req),
  });
  const mailer = mailerOpt || createMailer({ log });
  const passwordReset = createPasswordReset({
    S, db, str, httpError, hashPassword, readJson, send, needUser, startSession, throttleLogin, failedLogin, mailer, log, userView,
    clientIp,
    publicUrl: String(publicUrl || '').replace(/\/+$/, ''),
    logActivity: (...a) => accounts.logActivity(...a),
  });
  const coParents = createCoParents({
    S, db, str, httpError, hashPassword, checkPassword, readJson, send, needUser, sessionUser, startSession, throttleLogin, failedLogin, mailer, log, userView, displayName, newId,
    publicUrl: String(publicUrl || '').replace(/\/+$/, ''),
    logActivity: (...a) => accounts.logActivity(...a),
    accounts,
  });
  const myBoards = createMyBoards({ S, db, httpError, str, readJson, send, needUser, newId, logActivity: (...a) => accounts.logActivity(...a) });
  const kidFilters = createKidFilters({ S, db, str, httpError, readJson, send, needUser, logActivity: (...a) => accounts.logActivity(...a) });
  const interests = createInterests({ S, db, str, httpError, readJson, send, needUser, userView, logActivity: (...a) => accounts.logActivity(...a) });
  const beta = createBeta({ S, db, dataDir, str, httpError, readJson, send, needUser, newId, log });
  const localizer = createLocalizer({ S, db, uploadsDir, log, allowPrivate: allowPrivateImages });
  const copyPictures = () => { if (autoLocalize) localizer.run(); };
  // Kids' screen time: a locked kid gets no tiles or pictures until a parent unlocks it.
  const room = createRoom({ S, db, str, httpError, readJson, send, needUser, logActivity: (...a) => accounts.logActivity(...a) });
  const screenTime = createScreenTime({
    S, db, str, httpError, hashPassword, checkPassword, readJson, send, needUser, logActivity: (...a) => accounts.logActivity(...a),
    finishedEarly: (kid, msLeft) => room.finishedEarly(kid, msLeft),
  });
  const switcher = createSwitcher({
    S, db, str, httpError, checkPassword, readJson, send, currentSession, startSession, throttleLogin, failedLogin, screenTime,
    logActivity: (...a) => accounts.logActivity(...a),
  });
  const kidLocked = (req) => {
    const u = sessionUser(req);
    if (u?.role !== 'kid') return false;
    try { screenTime.guard(u, '/uploads/'); return false; } catch { return true; }
  };

  async function api(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    // Simple cross-site guard: changes must come from this site's own script.
    if (m !== 'GET' && req.headers['x-requested-with'] !== 'mosaic') throw httpError(403, 'Request refused.');
    screenTime.guard(sessionUser(req), p);
    if ((await screenTime.route(req, res, url)) !== false) return;

    if (m === 'GET' && p === '/api/health') return send(res, 200, { ok: true });
    if (m === 'GET' && p === '/api/content') return send(res, 200, publicContent(needUser(req)));
    if (m === 'GET' && p === '/api/me') return send(res, 200, { user: userView(sessionUser(req)) });
    if (m === 'POST' && p === '/api/logout') {
      const t = parseCookies(req).sid;
      if (t) {
        // Logging out also forgets the other accounts kept on this device.
        const rec = S.sessions[tokenHash(t)];
        for (const h of rec?.others || []) if (S.sessions[h]?.parked) delete S.sessions[h];
        delete S.sessions[tokenHash(t)];
        db.save();
      }
      res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
      return send(res, 200, { ok: true });
    }
    if ((await switcher.route(req, res, url)) !== false) return;
    if ((await accounts.route(req, res, url)) !== false) return;
    if ((await coParents.route(req, res, url)) !== false) return;
    if ((await passwordReset.route(req, res, url)) !== false) return;
    if ((await beta.route(req, res, url)) !== false) return;
    if ((await myBoards.route(req, res, url)) !== false) return;
    if ((await kidFilters.route(req, res, url)) !== false) return;
    if ((await interests.route(req, res, url)) !== false) return;
    if ((await room.route(req, res, url)) !== false) return;

    if (p === '/api/curator/inbox' || p.startsWith('/api/curator/inbox/')) return inbox.handle(req, res, url);
    if (p.startsWith('/api/curator/') || p === '/api/admin/curators' || p.startsWith('/api/admin/curators/')) return curator.handle(req, res, url);

    let mm;
    // A tile's link to another website. Sites on the admin's allowed list open straight
    // away. Any other site opens for a kid only after a parent enters their PIN on the
    // kid's device, and every opening is written to the kid's activity for the parent.
    if (m === 'POST' && (mm = p.match(/^\/api\/tiles\/([A-Za-z0-9_-]{1,40})\/link$/))) {
      const u = needUser(req);
      const pin = filterForViewer(S, u).pins.find((x) => x.id === mm[1]);
      const raw = S.content.pins.find((x) => x.id === mm[1])?.link;
      if (!pin || !raw) throw httpError(404, 'That tile has no link.');
      const allowed = linkAllowed(raw, S.content.settings?.allowedLinkDomains);
      let site = '';
      try { site = new URL(raw).hostname.replace(/^www\./, ''); } catch { throw httpError(404, 'That tile has no link.'); }
      if (u.role === 'kid') {
        const b = await readJson(req);
        const byParent = allowed ? null : screenTime.checkPin(u, b.pin);
        accounts.logActivity(u, allowed ? 'opened link' : 'opened link with parent PIN', { tile: pin.id, title: pin.title, site, url: raw, ...(byParent ? { byId: byParent.id } : {}) });
        db.save();
      }
      return send(res, 200, { url: raw, site });
    }
    if (m === 'POST' && (mm = p.match(/^\/api\/saves\/([A-Za-z0-9_-]{1,40})$/))) {
      const u = needUser(req);
      u.saved ||= [];
      const i = u.saved.indexOf(mm[1]);
      if (i < 0 && !filterForViewer(S, u).pins.some((x) => x.id === mm[1])) throw httpError(404, 'That tile isn’t on Mosaic.');
      if (i >= 0) u.saved.splice(i, 1); else u.saved.unshift(mm[1]);
      // A tile on one of your boards counts as saved, so unsaving takes it off those boards too.
      const removedFrom = i >= 0 ? myBoards.takeOffBoards(u, mm[1]) : [];
      accounts.logActivity(u, i >= 0 ? 'unsaved tile' : 'saved tile', { tile: mm[1], ...(removedFrom.length ? { boards: removedFrom.map((b) => b.title) } : {}) });
      db.save();
      return send(res, 200, { saved: i < 0, removedFrom, user: userView(u) });
    }

    if (m === 'POST' && p === '/api/uploads') {
      const u = needUser(req);
      const recent = S.activity.filter((a) => a.userId === u.id && a.type === 'uploaded picture' && a.at > Date.now() - 864e5).length;
      if (recent >= LIMITS.submissionsPerDay * 2 && u.role !== 'admin') throw httpError(429, 'That’s a lot of pictures today. Please try again tomorrow.');
      const buf = await readBody(req, LIMITS.upload);
      const ext = sniffImage(buf);
      if (!ext) throw httpError(415, 'Please upload a PNG, JPEG, GIF or WebP picture.');
      const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
      writeFileSync(path.join(uploadsDir, name), buf);
      accounts.logActivity(u, 'uploaded picture', { image: `/uploads/${name}` });
      db.save();
      return send(res, 200, { url: `/uploads/${name}` });
    }

    // A tile someone shares. Only they (and their parent, and the admin) can see it until
    // a person approves it. The content filter turns the obvious things down at once.
    if (m === 'POST' && p === '/api/submissions') {
      const u = needUser(req);
      const today = S.submissions.filter((s) => s.userId === u.id && s.created > Date.now() - 864e5).length;
      if (today >= LIMITS.submissionsPerDay && u.role !== 'admin') throw httpError(429, 'You’ve shared a lot today. Please try again tomorrow.');
      const b = await readJson(req);
      // Kids can share a picture or a few (a carousel); steps and videos are for curators.
      const pin = cleanPin({ ...b, id: undefined, palette: undefined, visible: true, steps: undefined, video: undefined, frames: undefined, credit: undefined });
      if (!pin) throw httpError(400, 'Give your tile a title.');
      // Pictures must be uploaded here, so what gets approved is exactly what kids see.
      if (!LOCAL_IMAGE.test(pin.image)) throw httpError(400, 'Add a picture by uploading one.');
      if (Array.isArray(b.pictures) && b.pictures.length > MAX_PICTURES - 1) throw httpError(400, `A tile can have up to ${MAX_PICTURES} pictures.`);
      if ((pin.pictures || []).some((x) => !LOCAL_IMAGE.test(x))) throw httpError(400, 'Add every picture by uploading it.');
      const links = S.content.settings?.allowedLinkDomains || [];
      if (pin.link && !linkAllowed(pin.link, links)) {
        throw httpError(400, links.length ? `Links can only go to: ${links.join(', ')}.` : 'Links aren’t allowed on tiles yet. Remove the link and try again.');
      }
      const auto = autoReview(pin, S.content.settings);
      const sub = { id: newId('s'), userId: u.id, status: auto.blocked ? 'rejected' : 'pending', note: auto.blocked ? kidNote(auto.reasons) : '', created: Date.now(), pin, auto };
      if (auto.blocked) sub.reviewed = Date.now();
      S.submissions.unshift(sub);
      if (!auto.blocked) screenSubmission(sub);
      accounts.logActivity(u, auto.blocked ? 'tile turned down by filter' : 'shared tile', { title: pin.title, submission: sub.id, ...(auto.blocked ? { reasons: auto.reasons.map((r) => r.label) } : {}) });
      db.save();
      return send(res, 200, { submission: accounts.submissionForOwner(sub) });
    }
    if (m === 'GET' && p === '/api/submissions/mine') {
      const u = needUser(req);
      return send(res, 200, { submissions: S.submissions.filter((s) => s.userId === u.id).map(accounts.submissionForOwner) });
    }

    // ---------------- admin
    if (p.startsWith('/api/admin/')) {
      needAdmin(req);
      if (m === 'GET' && p === '/api/admin/content') return send(res, 200, { ...S.content, rev: S.rev });
      if (m === 'GET' && p === '/api/admin/tile-counts') return send(res, 200, tileCounts(S));
      if (m === 'PUT' && p === '/api/admin/content') {
        const b = await readJson(req);
        if (Number(b.rev) !== S.rev) throw httpError(409, 'The content changed somewhere else (for example an approved idea). Reloading the latest version.');
        S.content = cleanContent(b, S.content);
        S.rev += 1;
        db.save();
        copyPictures();
        return send(res, 200, { ...S.content, rev: S.rev });
      }
      if (m === 'POST' && p === '/api/admin/import') {
        const b = await readJson(req);
        const list = Array.isArray(b.pins) ? b.pins : [];
        const offset = S.content.pins.length;
        const pins = list.map((x, i) => cleanPin({ ...x, id: undefined }, offset + i)).filter(Boolean);
        if (!pins.length) throw httpError(400, 'Nothing to add: each idea needs at least a title.');
        S.content.pins = [...pins, ...S.content.pins];
        S.rev += 1;
        db.save();
        copyPictures();
        return send(res, 200, { added: pins.length, skipped: list.length - pins.length, rev: S.rev });
      }
      if (m === 'GET' && p === '/api/admin/submissions') {
        const status = url.searchParams.get('status') || 'pending';
        const list = S.submissions.filter((s) => status === 'all' || s.status === status);
        const counts = { pending: 0, approved: 0, rejected: 0 };
        for (const s of S.submissions) counts[s.status] = (counts[s.status] || 0) + 1;
        return send(res, 200, { submissions: list.slice(0, 500).map((s) => ({ ...s, sharedBy: sharedBy(s.userId) })), counts });
      }
      if (m === 'POST' && (mm = p.match(/^\/api\/admin\/submissions\/([a-z0-9]+)\/(approve|reject)$/))) {
        const b = await readJson(req);
        const sub = reviewSubmission(mm[1], mm[2], b);
        copyPictures();
        return send(res, 200, { submission: sub, rev: S.rev });
      }
      // Keys for the admin assistant connection (MCP). The key itself is shown once.
      if (m === 'GET' && p === '/api/admin/tokens') {
        return send(res, 200, {
          tokens: S.tokens.map(({ id, name, created, lastUsed }) => ({ id, name, created, lastUsed })),
          log: S.mcpLog.slice(0, 50),
        });
      }
      if (m === 'POST' && p === '/api/admin/tokens') {
        const b = await readJson(req);
        const name = str(b.name, 60) || 'Assistant';
        const token = `msc_${crypto.randomBytes(32).toString('hex')}`;
        const entry = { id: newId('t'), name, hash: tokenHash(token), created: Date.now(), lastUsed: null };
        S.tokens.unshift(entry);
        db.save();
        return send(res, 200, { token, id: entry.id, name });
      }
      if (m === 'DELETE' && (mm = p.match(/^\/api\/admin\/tokens\/([a-z0-9]+)$/))) {
        S.tokens = S.tokens.filter((t) => t.id !== mm[1]);
        db.save();
        return send(res, 200, { ok: true });
      }
    }
    throw httpError(404, 'Not found.');
  }

  // The picture check looks at every picture on the tile (and the stills from a video).
  // One worry about any of them is shown to the admin; nothing is approved by it alone.
  function screenSubmission(sub) {
    if (!screener.enabled) return;
    const list = [...new Set([sub.pin.image, ...(sub.pin.pictures || []), ...(sub.pin.steps || []).map((s) => s.image), ...(sub.pin.frames || [])].filter(Boolean))];
    sub.screen = { state: 'pending' };
    Promise.all(list.map((img, i) => screener.screen(img, { title: `${sub.pin.title}${list.length > 1 ? ` (picture ${i + 1} of ${list.length})` : ''}` }).catch(() => ({ checked: false, ok: false, reasons: [] }))))
      .then((rs) => {
        const reasons = [...new Set(rs.flatMap((r) => r.reasons || []))];
        sub.screen = rs.every((r) => r.checked) ? { state: 'done', ok: rs.every((r) => r.ok), reasons } : { state: 'error', ok: false, reasons };
      })
      .catch(() => { sub.screen = { state: 'error', ok: false, reasons: [] }; })
      .finally(() => db.save());
  }

  function reviewSubmission(id, action, { title, category, note } = {}) {
    const sub = S.submissions.find((s) => s.id === id);
    if (!sub) throw httpError(404, 'That submission no longer exists.');
    // A tile the filter turned down can still be approved by a person (filters make mistakes).
    if (sub.status !== 'pending' && !(sub.status === 'rejected' && sub.auto?.blocked && action === 'approve')) throw httpError(409, 'That submission was already reviewed.');
    if (action === 'approve') {
      const pin = cleanPin({ ...sub.pin, ...(title ? { title } : {}), ...(category ? { category } : {}), submittedBy: sub.userId, visible: true }, S.content.pins.length);
      S.content.pins.unshift(pin);
      sub.status = 'approved';
      sub.note = '';
      sub.pinId = pin.id;
      // A curator's video tile counts as theirs, and goes on the board they chose.
      if (sub.curator) curator.approvedVideo(sub, pin);
      S.rev += 1;
    } else if (action === 'reject') {
      sub.status = 'rejected';
      sub.note = str(note, 500);
    } else {
      throw httpError(400, 'Unknown review action.');
    }
    sub.reviewed = Date.now();
    const owner = S.users.find((u) => u.id === sub.userId);
    accounts.logActivity(owner, sub.status === 'approved' ? 'tile approved' : 'tile not approved', { title: sub.pin.title, submission: sub.id });
    db.save();
    return sub;
  }

  function tokenFor(req) {
    const m = String(req.headers.authorization || '').match(/^Bearer\s+(msc_[a-f0-9]{64})$/);
    if (!m) return null;
    const h = tokenHash(m[1]);
    return S.tokens.find((t) => t.hash.length === h.length && crypto.timingSafeEqual(Buffer.from(t.hash), Buffer.from(h))) || null;
  }

  const suggester = suggesterOpt || createSuggester({ uploadsDir, log });
  const curator = createCurator({
    S, db, uploadsDir, cleanPin, cleanBoard, httpError, str, readJson, readBody, send, sessionUser, hashPassword, newId, imageFetchOptions, screenSubmission, suggester,
  });
  const screener = screenerOpt || createScreener({ uploadsDir, log });
  const inbox = createInbox({ S, db, uploadsDir, curator, screener, httpError, str, readJson, send, newId, imageFetchOptions, log });

  const mcp = createMcp({
    S, db, uploadsDir, cleanPin, cleanBoard, cleanContent, sniffImage, httpError, str, reviewSubmission, publicContent, sharedBy,
  });

  async function mcpEndpoint(req, res) {
    // DNS-rebinding guard from the MCP spec: browsers must come from this same site.
    const origin = req.headers.origin;
    if (origin) {
      let ok = false;
      try { ok = new URL(origin).host === req.headers.host; } catch { ok = false; }
      if (!ok) return send(res, 403, { error: 'Origin not allowed.' });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST for MCP messages.' }, { Allow: 'POST' });
    const token = tokenFor(req);
    if (!token) return send(res, 401, { error: 'An admin assistant key is required. Create one on the admin page.' }, { 'WWW-Authenticate': 'Bearer' });
    token.lastUsed = Date.now();
    let msg;
    try { msg = JSON.parse((await readBody(req, LIMITS.upload * 1.4)).toString('utf8')); } catch (e) {
      if (e.status) throw e;
      return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    const reply = await mcp.handle(msg, { tokenName: token.name, protocolHeader: req.headers['mcp-protocol-version'] });
    copyPictures();
    if (reply === null) { db.save(); res.writeHead(202); return res.end(); }
    return send(res, 200, reply);
  }

  function serveFile(res, file, cache) {
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff',
    });
    createReadStream(file).pipe(res);
  }

  function serveVideo(req, res, file, cache = 'private, max-age=31536000, immutable') {
    const size = statSync(file).size;
    const head = {
      // iPhone videos are .mov files, but they're the same H.264 inside as an MP4. Calling them
      // MP4 lets Chrome, Android and Firefox play them too (they refuse "video/quicktime").
      'Content-Type': path.extname(file).toLowerCase() === '.mov' ? 'video/mp4' : MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': cache,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
    };
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
    if (m && (m[1] || m[2])) {
      let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start >= size || start > end) {
        res.writeHead(416, { ...head, 'Content-Range': `bytes */${size}` });
        return res.end();
      }
      start = Math.max(0, start); end = Math.max(start, end);
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
      if (req.method === 'HEAD') return res.end();
      return createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...head, 'Content-Length': size });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(file).pipe(res);
  }

  function staticFiles(req, res, url) {
    let p;
    try { p = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad address'); }
    if (p.includes('\0')) return send(res, 400, 'Bad address');
    // The hidden game (/egg/) is only for signed-in people, and never under a kid's lock screen.
    if (p === '/egg' || p.startsWith('/egg/')) {
      if (!sessionUser(req)) { res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' }); return res.end(); }
      if (kidLocked(req)) { res.writeHead(302, { Location: '/homefeed/', 'Cache-Control': 'no-store' }); return res.end(); }
    }
    // The seed file from the build is never served as-is: content needs a signed-in person.
    if ((p === '/content.json' || p.startsWith('/uploads/')) && kidLocked(req)) return send(res, 423, { error: 'Time’s up for now.' });
    if (p === '/content.json') return sessionUser(req) ? send(res, 200, publicContent(sessionUser(req))) : send(res, 401, { error: 'Please log in first.' });
    // Pictures shared by kids are only served to signed-in people.
    if (p.startsWith('/uploads/') && !sessionUser(req)) return send(res, 401, 'Please log in first.');
    if (p.startsWith('/uploads/')) {
      const name = path.basename(p);
      const file = path.join(uploadsDir, name);
      if (/^[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(name) && existsSync(file)) return serveFile(res, file, 'private, max-age=31536000, immutable');
      // Videos are sent in pieces when asked (phones, Safari above all, won't play them otherwise).
      if (/^[a-f0-9]{32}\.(mp4|mov|webm)$/.test(name) && existsSync(file)) return serveVideo(req, res, file);
      return send(res, 404, 'Not found');
    }
    const root = path.resolve(distDir);
    let file = path.resolve(root, `.${p}`);
    if (!file.startsWith(root)) return send(res, 403, 'Forbidden');
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    else if (!existsSync(file) && existsSync(path.join(file, 'index.html'))) file = path.join(file, 'index.html');
    if (!existsSync(file)) {
      const notFound = path.join(root, '404.html');
      if (existsSync(notFound)) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        return createReadStream(notFound).pipe(res);
      }
      return send(res, 404, 'Not found');
    }
    const cache = file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
    // Sound and video go out in pieces when asked: Safari won't play them otherwise (the game's theme song).
    if (/\.(mp3|mp4|webm)$/i.test(file)) return serveVideo(req, res, file, cache);
    return serveFile(res, file, cache);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    // Mosaic is never shown inside another site, and never tells other sites where kids came from.
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    try {
      if (url.pathname === '/mcp') await mcpEndpoint(req, res);
      else if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (req.method === 'GET' || req.method === 'HEAD') staticFiles(req, res, url);
      else send(res, 405, 'Method not allowed');
    } catch (err) {
      const status = err.status || 500;
      if (status === 500) log(err);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Something went wrong on the server.' : err.message });
    }
  });
  // Copy pictures from other websites onto this server, now and every few minutes.
  const timer = setInterval(copyPictures, 5 * 60e3);
  timer.unref();
  // Daily backup of the database (checked every hour; one file per day, two weeks kept).
  const backupTimer = autoBackup ? setInterval(() => { try { beta.backup(); } catch (e) { log(e); } }, 3600e3) : null;
  backupTimer?.unref();
  if (autoBackup) setImmediate(() => { try { beta.backup(); } catch (e) { log(e); } });
  // Tile totals in the log when the server starts and once a day after that.
  const logTileCounts = () => { try { log(tileCountsLine(tileCounts(S))); } catch (e) { log(e); } };
  const countsTimer = setInterval(logTileCounts, 864e5);
  countsTimer.unref();
  setImmediate(logTileCounts);
  server.on('close', () => { clearInterval(timer); clearInterval(backupTimer); clearInterval(countsTimer); });
  setImmediate(copyPictures);
  return { server, db, localizer, beta, inbox, screenTime };
}

// Started directly: `node server/index.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  const { server } = createApp({
    dataDir: process.env.DATA_DIR || undefined,
    adminEmail: process.env.ADMIN_EMAIL,
    adminPassword: process.env.ADMIN_PASSWORD,
    extraAdmins: String(process.env.EXTRA_ADMINS || '').split(','),
    trustProxy: Math.max(0, Number(process.env.TRUST_PROXY) || 0),
    // Password reset emails: see server/mailer.js. Render sets RENDER_EXTERNAL_URL itself.
    mailer: createMailer({ apiKey: process.env.RESEND_API_KEY, from: process.env.MAIL_FROM }),
    publicUrl: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '',
  });
  server.listen(port, () => console.log(`Mosaic is running at http://localhost:${port}`));
}
