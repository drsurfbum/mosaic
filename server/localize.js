// Keeps every picture on this server.
// A tile whose picture lives on another website could have that picture swapped after it
// was approved. So visitors are only ever sent pictures stored here (/uploads/…), and
// this job copies any web-address picture onto the server in the background. Until a
// copy succeeds, kids see the tile's soft illustration instead.
import { fetchImageToUploads } from './fetch-image.js';

const RETRY_MS = 30 * 60e3;

export function createLocalizer({ S, db, uploadsDir, log = () => {}, allowPrivate = false }) {
  const failed = new Map(); // address -> time of last failure
  let running = null;

  async function runOnce() {
    const remote = S.content.pins.filter((p) => /^https?:\/\//i.test(p.image || ''));
    let changed = 0;
    for (const p of remote) {
      const address = p.image;
      const last = failed.get(address);
      if (last && Date.now() - last < RETRY_MS) continue;
      try {
        const local = await fetchImageToUploads(address, uploadsDir, { allowPrivate });
        // the pin may have been edited while we were downloading
        for (const q of S.content.pins) if (q.image === address) { q.originalImage = address; q.image = local; changed += 1; }
        failed.delete(address);
      } catch (err) {
        failed.set(address, Date.now());
        log(`Couldn’t copy picture ${address}: ${err.message}`);
      }
    }
    if (changed) { S.rev += 1; db.save(); }
    return { copied: changed, waiting: S.content.pins.filter((p) => /^https?:\/\//i.test(p.image || '')).length };
  }

  // Runs one pass at a time; extra requests while running wait for that pass.
  function run() {
    if (!running) running = runOnce().finally(() => { running = null; });
    return running;
  }

  return { run };
}
