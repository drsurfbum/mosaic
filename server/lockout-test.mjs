// Checks the login lockout behind a host's proxy. `npm run test:lockout` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const { step, report } = steps();
const wrong = (c, ip) => c('/api/login', { method: 'POST', body: { login: 'admin@test.local', password: 'nope-nope' }, headers: { 'X-Forwarded-For': ip } });
const right = (c, ip) => c('/api/login', { method: 'POST', body: { login: 'admin@test.local', password: 'admin-pass-123' }, headers: { 'X-Forwarded-For': ip } });

const proxied = await startApp({ trustProxy: 1 });
await step('behind a proxy, one visitor\'s wrong passwords don\'t lock out others', async () => {
  const c = proxied.client();
  for (let i = 0; i < 10; i += 1) assert.equal((await wrong(c, '203.0.113.5')).status, 401);
  assert.equal((await wrong(c, '203.0.113.5')).status, 429, 'the visitor who kept guessing is paused');
  assert.equal((await right(proxied.client(), '198.51.100.7')).status, 200, 'a different visitor can still log in');
});
await step('a typed-in X-Forwarded-For entry can\'t dodge the lockout', async () => {
  const c = proxied.client();
  for (let i = 0; i < 10; i += 1) await wrong(c, `10.0.0.${i}, 192.0.2.9`);
  assert.equal((await wrong(c, '10.0.0.99, 192.0.2.9')).status, 429, 'only the proxy-added (last) entry counts');
});
proxied.server.close();

const direct = await startApp();
await step('without a proxy setting, X-Forwarded-For is ignored', async () => {
  const c = direct.client();
  for (let i = 0; i < 10; i += 1) await wrong(c, `192.0.2.${i}`);
  assert.equal((await wrong(c, '192.0.2.200')).status, 429);
});
direct.server.close();

report('lockout');
