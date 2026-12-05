// /room/ — My Room. Kids get their own room, saved with their account, with their mosaics on
// the walls. Grown-ups (and anyone signed out) get a preview with example boards that saves
// on this device only.
import '../room/room.css';
import { mountRoom, localStore } from '../room/app.js';
import { DEMO_BOARDS } from '../room/demo-boards.js';
import { loadContent, approvedPins } from '../store.js';
import { currentUser } from '../auth.js';
import { api } from '../api.js';
import { screenTimeStatus, finishEarly } from '../screen-time.js';

function roomOff(root, homeHref) {
  root.innerHTML = `<div class="rm-off"><p class="rm-big">🏠</p><h1>My Room is turned off</h1>
    <p>Your grown-up turned My Room off for now. Everything else in Mosaic works the same!</p>
    <a class="rm-btn" href="${homeHref}">Back to Mosaic</a></div>`;
}

async function start() {
  const root = document.getElementById('app');
  const content = await loadContent({ signedOutOk: true });
  const kid = currentUser()?.role === 'kid';
  // A kid whose Mosaic time is used up sees only the lock screen, never the room.
  if (kid && screenTimeStatus()?.locked) return;
  if (!kid) {
    mountRoom(root, { boards: DEMO_BOARDS, homeHref: currentUser() ? '/homefeed/' : '/', store: localStore(DEMO_BOARDS) });
    return;
  }
  let room;
  try {
    room = (await api('/api/me/room')).room;
  } catch (err) {
    if (err.status === 403) { roomOff(root, '/homefeed/'); return; }
    if (err.status === 423) return; // the lock screen takes over
    root.innerHTML = `<div class="rm-off"><h1>My Room didn’t open</h1><p>${String(err.message).replace(/</g, '&lt;')}</p><a class="rm-btn" href="/homefeed/">Back to Mosaic</a></div>`;
    return;
  }
  const pins = new Map(approvedPins(content).map((p) => [p.id, p]));
  const mine = (await api('/api/my/boards').catch(() => ({ boards: [] }))).boards || [];
  const boards = mine.map((b) => ({
    id: b.id,
    title: b.title,
    tiles: b.pins.map((id) => pins.get(id)).filter(Boolean).map((p) => ({ id: p.id, title: p.title, description: p.description, src: p.image || null, palette: p.palette })),
  }));
  const send = (path, body) => api(path, { method: body ? 'POST' : 'GET', body }).then((r) => r.room);
  mountRoom(root, {
    boards,
    homeHref: '/homefeed/',
    tileHref: (t) => `/homefeed/#tile/${encodeURIComponent(t.id)}`,
    store: {
      initial: room,
      save: (patch) => api('/api/me/room', { method: 'PUT', body: patch }).then((r) => r.room),
      claim: (goal) => send('/api/me/room/claim', { goal }),
      ask: (goal) => send('/api/me/room/ask', { goal }),
    },
    screenTime: screenTimeStatus() ? { finishEarly } : null,
  });
}
start();
