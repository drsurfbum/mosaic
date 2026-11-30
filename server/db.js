// Tiny file-backed database: one JSON file, written atomically (temp file + rename)
// after every change. Enough for thousands of pins on a single small server.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function openDb(dataDir, seedContent) {
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  const file = path.join(dataDir, 'db.json');
  let state;
  if (existsSync(file)) {
    state = JSON.parse(readFileSync(file, 'utf8'));
  } else {
    const content = structuredClone(seedContent || {});
    if (content.settings) delete content.settings.adminPassword;
    state = { content, rev: 1, users: [], sessions: {}, submissions: [] };
  }
  state.users ||= [];
  state.sessions ||= {};
  state.submissions ||= [];
  state.tokens ||= [];
  state.mcpLog ||= [];
  state.rev ||= 1;

  function save() {
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(state));
    renameSync(tmp, file);
  }
  if (!existsSync(file)) save();

  return { state, save, file };
}
