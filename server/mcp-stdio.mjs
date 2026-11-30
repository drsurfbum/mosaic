#!/usr/bin/env node
// Bridge for MCP apps that can only start a local program (stdio): it forwards each
// message to the site's built-in admin MCP endpoint.
//   MOSAIC_URL   the site's address, e.g. https://mysite.example (default http://localhost:8080)
//   MOSAIC_KEY   an admin assistant key created on the admin page (msc_…)
import readline from 'node:readline';

const base = (process.env.MOSAIC_URL || 'http://localhost:8080').replace(/\/+$/, '');
const key = process.env.MOSAIC_KEY || '';
if (!/^msc_[a-f0-9]{64}$/.test(key)) {
  process.stderr.write('Set MOSAIC_KEY to an admin assistant key from the admin page (Site & settings).\n');
  process.exit(1);
}

const write = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
const rl = readline.createInterface({ input: process.stdin });
let pending = Promise.resolve();

rl.on('line', (line) => {
  if (!line.trim()) return;
  pending = pending.then(() => forward(line));
});
rl.on('close', () => pending.finally(() => process.exit(0)));

async function forward(line) {
  let id = null;
  try { id = JSON.parse(line).id ?? null; } catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
  try {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${key}` },
      body: line,
    });
    if (res.status === 202) return;
    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = null; }
    if (!res.ok || !body || (!Array.isArray(body) && body.jsonrpc !== '2.0')) {
      if (id !== null) write({ jsonrpc: '2.0', id, error: { code: -32000, message: body?.error || `The site answered ${res.status}.` } });
      return;
    }
    write(body);
  } catch (err) {
    if (id !== null) write({ jsonrpc: '2.0', id, error: { code: -32000, message: `Couldn’t reach ${base}: ${err.message}` } });
  }
}
