// Shared helpers for the server checks: a throwaway server, cookie-keeping clients, and a step runner.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../index.js';

export async function startApp(opts = {}) {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'mosaic-test-'));
  const app = createApp({ dataDir, adminEmail: 'admin@test.local', adminPassword: 'admin-pass-123', log: () => {}, autoLocalize: false, ...opts });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  function client() {
    let cookie = '';
    const c = async (p, { method = 'GET', body, raw, type = 'image/png', headers: extra = {} } = {}) => {
      const headers = { 'X-Requested-With': 'mosaic', ...extra };
      if (cookie) headers.Cookie = cookie;
      let payload;
      if (raw) { payload = raw; headers['Content-Type'] = type; } else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
      const res = await fetch(base + p, { method, headers, body: payload, redirect: 'manual' });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not json */ }
      return { status: res.status, json, text, headers: res.headers };
    };
    c.login = (login, password) => c('/api/login', { method: 'POST', body: { email: login, login, password } });
    return c;
  }
  return { ...app, dataDir, base, client };
}

export function steps() {
  const results = [];
  async function step(name, fn) {
    try { await fn(); results.push(`ok   ${name}`); } catch (err) { results.push(`FAIL ${name}: ${err.stack || err.message}`); process.exitCode = 1; }
  }
  function report(label) {
    console.log(results.join('\n'));
    const failed = results.filter((r) => r.startsWith('FAIL')).length;
    console.log(failed ? `\n${failed} of ${results.length} ${label} checks failed.` : `\nAll ${results.length} ${label} checks passed.`);
  }
  return { step, report };
}
