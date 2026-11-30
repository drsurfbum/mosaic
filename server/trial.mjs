// Starts the server with a throwaway database for a limited time, then stops by itself.
// Usage: node server/trial.mjs [port] [seconds]
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from './index.js';

const port = Number(process.argv[2]) || 8099;
const seconds = Number(process.argv[3]) || 240;
const dataDir = mkdtempSync(path.join(tmpdir(), 'mosaic-trial-'));
const { server } = createApp({ dataDir, adminEmail: 'admin@trial.local', adminPassword: 'trial-admin-123', log: () => {} });
server.listen(port, '127.0.0.1', () => console.log(`trial server on http://127.0.0.1:${port} for ${seconds}s`));
setTimeout(() => {
  server.close();
  server.closeAllConnections?.();
  rmSync(dataDir, { recursive: true, force: true });
  console.log('trial server stopped');
  process.exit(0);
}, seconds * 1000);
