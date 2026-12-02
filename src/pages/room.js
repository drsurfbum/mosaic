// /room/ — the 3D room prototype. Signed-in kids see their own boards on the walls;
// everyone else sees example boards. Not linked from the menus yet.
import '../room/room.css';
import { mountRoom } from '../room/app.js';
import { DEMO_BOARDS } from '../room/demo-boards.js';
import { loadContent, approvedPins } from '../store.js';
import { currentUser } from '../auth.js';
import { api } from '../api.js';
import { screenTimeStatus, finishEarly } from '../screen-time.js';

async function start() {
  let boards = DEMO_BOARDS;
  const content = await loadContent({ signedOutOk: true });
  const kid = currentUser()?.role === 'kid';
  // A kid whose Mosaic time is used up sees only the lock screen, never the room.
  if (kid && screenTimeStatus()?.locked) return;
  if (currentUser()) {
    try {
      const mine = (await api('/api/my/boards')).boards || [];
      const pins = new Map(approvedPins(content).map((p) => [p.id, p]));
      const real = mine.map((b) => ({
        id: b.id,
        title: b.title,
        tiles: b.pins.map((id) => pins.get(id)).filter(Boolean).map((p) => ({ id: p.id, title: p.title, description: p.description, src: p.image || null, palette: p.palette })),
      }));
      if (real.length) boards = real;
    } catch (_) { /* parents and admins have no boards: show the examples */ }
  }
  mountRoom(document.getElementById('app'), {
    boards,
    homeHref: '/homefeed/',
    demo: true,
    screenTime: kid && screenTimeStatus() ? { finishEarly } : null,
  });
}
start();
