// How many tiles Mosaic has, for the admin page and the server's log.
//   live:    what kids can be shown: switched on and free of blocked words (one kid may see
//            fewer, because of their age band and their parents' filters)
//   waiting: nobody has decided yet, and no check has a worry about it
//   held:    nobody has decided yet, and the word filter or the picture check held it back
// Waiting and held each cover the Import inbox and the Review queue. A tile is only ever
// counted once. Shared tiles the filter turned down are already decided, so they're in neither.
import { filterForVisitors } from './safety.js';

export const pictureHeld = (x) => x.screen?.state === 'done' && !x.screen.ok;
export const inboxHeld = (it) => it.wordReasons.length > 0 || pictureHeld(it);

export function tileCounts(S) {
  const live = filterForVisitors(S.content).pins.length;
  const waiting = { inbox: 0, queue: 0 };
  const held = { inbox: 0, queue: 0 };
  for (const it of S.inbox || []) if (it.status === 'waiting') (inboxHeld(it) ? held : waiting).inbox += 1;
  for (const s of S.submissions) if (s.status === 'pending') (pictureHeld(s) ? held : waiting).queue += 1;
  const sum = (c) => ({ ...c, total: c.inbox + c.queue });
  return { live, hidden: S.content.pins.length - live, waiting: sum(waiting), held: sum(held) };
}

export function tileCountsLine(c) {
  return `Tile counts: ${c.live} live, ${c.waiting.total} waiting for review, ${c.held.total} held by the filter`;
}
