// Beta helpers: feedback from families and curators, and daily database backups.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const KEEP_BACKUPS = 14;

export function createBeta({ S, db, dataDir, str, httpError, readJson, send, needUser, newId, log = () => {} }) {
  S.feedback ||= [];

  // Copy db.json to data/backups/db-YYYY-MM-DD.json once a day, keeping the last two weeks.
  function backup(now = new Date()) {
    const dir = path.join(dataDir, 'backups');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `db-${now.toISOString().slice(0, 10)}.json`);
    if (existsSync(file)) return null;
    db.save();
    copyFileSync(path.join(dataDir, 'db.json'), file);
    const old = readdirSync(dir).filter((f) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -KEEP_BACKUPS);
    for (const f of old) rmSync(path.join(dir, f));
    log(`Backup saved: ${file}`);
    return file;
  }

  async function route(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    if (m === 'POST' && p === '/api/feedback') {
      const u = needUser(req);
      const b = await readJson(req);
      const message = str(b.message, 2000).trim();
      if (!message) throw httpError(400, 'Type a message first.');
      const recent = S.feedback.filter((f) => f.userId === u.id && f.at > Date.now() - 3600e3).length;
      if (recent >= 10) throw httpError(429, 'Thanks! That’s a lot of messages for one hour. Try again later.');
      S.feedback.unshift({ id: newId('f'), userId: u.id, role: u.role, page: str(b.page, 200), message, at: Date.now() });
      S.feedback.length = Math.min(S.feedback.length, 1000);
      db.save();
      return send(res, 200, { ok: true });
    }
    if (p === '/api/admin/feedback' || p.startsWith('/api/admin/feedback/')) {
      const u = needUser(req);
      if (u.role !== 'admin') throw httpError(403, 'Only the admin can do that.');
      if (m === 'GET') {
        const name = (id) => {
          const x = S.users.find((y) => y.id === id);
          return x ? (x.displayName || x.name || x.username || x.email || 'someone') : 'someone (account removed)';
        };
        return send(res, 200, { feedback: S.feedback.map((f) => ({ ...f, from: name(f.userId) })) });
      }
      const mm = p.match(/^\/api\/admin\/feedback\/([a-z0-9]+)$/);
      if (m === 'POST' && mm) {
        const f = S.feedback.find((x) => x.id === mm[1]);
        if (!f) throw httpError(404, 'That message is gone.');
        f.done = !f.done;
        db.save();
        return send(res, 200, { ok: true, done: f.done });
      }
    }
    return false;
  }

  return { route, backup };
}
