// "My room": the screens around the 3D room (views, dress up, decorate, goals, boards).
// Prototype: the kid's choices are kept in this browser only. The real version stores them
// on the server with the kid's account so their grown-up can see them.
import { createRoomEngine, MAX_WALL_BOARDS } from './engine.js';
import { SKIN, HAIR_COLORS, HAIR_STYLES, TOPS, BOTTOMS, HATS, DEFAULT_AVATAR, FURNITURE, STARTER_FURNITURE, STARTER_PLACEMENTS, GOALS, rewardsFor } from './catalog.js';
import { tileSrc } from './tile-art.js';

const KEY = 'mosaic-room-proto-v1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.avatar) return s;
  } catch (_) { /* private mode */ }
  return { avatar: { ...DEFAULT_AVATAR }, placements: STARTER_PLACEMENTS.map((p) => ({ ...p })), earned: [], dressed: false };
}
function saveState(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { /* fine */ } }

const ICON = {
  room: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" fill="currentColor"/></svg>',
  wall: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="6.5" y="7.5" width="4.5" height="4.5" rx="1" fill="currentColor"/><rect x="13" y="7.5" width="4.5" height="7" rx="1" fill="currentColor"/></svg>',
  me: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2.5" width="14" height="12" rx="5" fill="currentColor"/><rect x="7.5" y="15.5" width="9" height="6" rx="2.5" fill="currentColor"/></svg>',
  shirt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8l5 4-3 3.5-2-1.5V21H8V9l-2 1.5L3 7z" fill="currentColor"/></svg>',
  sofa: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="6" width="14" height="8" rx="3" fill="currentColor"/><rect x="2.5" y="10" width="19" height="7" rx="3" fill="currentColor" opacity=".7"/><rect x="5" y="17" width="2" height="3" rx="1" fill="currentColor"/><rect x="17" y="17" width="2" height="3" rx="1" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" fill="currentColor"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3" fill="currentColor"/><path d="M8 10V8a4 4 0 0 1 8 0v2" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
};

const HELLOS = ['Hi there!', 'I love my room!', 'Look at my boards!', 'What should we make?', 'Hee hee!'];

/**
 * mountRoom(root, { boards, homeHref, tileHref, demo })
 * boards: [{ id, title, tiles: [{ id, title, description, src, palette }] }]
 */
export function mountRoom(root, { boards = [], homeHref = '/', tileHref = null, demo = true, sessionMinutes = 15, screenTime = null } = {}) {
  // screenTime: the real Mosaic timer for signed-in kids ({ finishEarly }). Without it the
  // room shows a pretend 15-minute timer, for trying the room out.
  const state = loadState();
  const owned = () => new Set([...STARTER_FURNITURE, ...state.earned.flatMap((g) => rewardsFor(g).filter((r) => r.kind === 'furniture').map((r) => r.id))]);
  const hatUnlocked = (h) => !h.goal || state.earned.includes(h.goal);
  const wallBoards = boards.slice(0, MAX_WALL_BOARDS);

  root.innerHTML = `
    <div class="rm-stage">
      <canvas class="rm-canvas" aria-label="Your 3D room. Tap the floor to walk, tap a board to look at it."></canvas>
      <div class="rm-bubble" hidden></div>
      <div class="rm-hint" hidden>Tap here to move it</div>
    </div>
    <header class="rm-top">
      <a class="rm-chip rm-home" href="${esc(homeHref)}">${ICON.back}<span>Mosaic</span></a>
      <div class="rm-top-right">
        <div class="rm-chip rm-timer" title="Time left today (set by your grown-up)">⏰ <span data-timer>15:00</span></div>
        <button class="rm-chip rm-bye" type="button" data-bye>Bye for now 👋</button>
      </div>
    </header>
    <nav class="rm-bar" aria-label="Room">
      <div class="rm-seg" role="tablist" aria-label="View">
        <button type="button" data-view="room" class="is-on">${ICON.room}<span>Room</span></button>
        <button type="button" data-view="wall">${ICON.wall}<span>Walls</span></button>
        <button type="button" data-view="me">${ICON.me}<span>Me</span></button>
      </div>
      <div class="rm-actions">
        <button type="button" data-panel="dress">${ICON.shirt}<span>Dress up</span></button>
        <button type="button" data-panel="decorate">${ICON.sofa}<span>Decorate</span></button>
        <button type="button" data-panel="goals">${ICON.star}<span>Goals</span><i class="rm-badge" hidden></i></button>
      </div>
    </nav>
    <section class="rm-sheet" hidden aria-live="polite"></section>
    <div class="rm-toast" hidden role="status"></div>
    <div class="rm-modal" hidden></div>
    ${demo ? '<p class="rm-proto">Prototype · saved on this device only</p>' : ''}
  `;
  const $ = (s) => root.querySelector(s);
  const sheet = $('.rm-sheet');
  const bar = $('.rm-bar');
  let panel = null; // 'dress' | 'decorate' | 'goals' | 'board'
  let dressTab = 'hair';
  let changedLook = false;

  const engine = createRoomEngine($('.rm-canvas'), {
    boards: wallBoards,
    avatar: state.avatar,
    placements: state.placements,
    bubbleEl: $('.rm-bubble'),
    hintEl: $('.rm-hint'),
    on: {
      view: (v) => {
        root.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('is-on', b.dataset.view === v));
        if (v !== 'wall' && panel === 'board') closePanel();
      },
      boardOpen: (i) => { openPanel('board', i); earn('peek'); },
      boardClose: () => { if (panel === 'board') closePanel(); },
      avatarTap: () => { engine.wave(); engine.say(HELLOS[Math.floor(Math.random() * HELLOS.length)]); },
      placements: (list) => { state.placements = list; saveState(state); if (panel === 'decorate') renderDecorate(); },
      select: (id) => {
        if (panel === 'decorate') renderDecorate();
        if (id && !state.moveHintDone) engine.showMoveHint();
      },
      moved: () => { state.moveHintDone = true; saveState(state); },
      blocked: () => toastQuick('That spot is taken. Try somewhere else!'),
    },
  });

  // ---------- panels
  function layoutInsets() {
    const side = sheet.classList.contains('is-side') && !sheet.hidden;
    const r = sheet.getBoundingClientRect();
    const barH = bar.getBoundingClientRect().height + 16;
    engine.setInsets({
      right: side ? r.width + 16 : 0,
      bottom: sheet.hidden || side ? barH : Math.max(barH, window.innerHeight - r.top + 8),
      top: 64,
    });
  }
  const mqSide = window.matchMedia('(min-width: 900px) and (orientation: landscape)');
  function placeSheet() {
    sheet.classList.toggle('is-side', mqSide.matches);
    root.classList.toggle('has-side', mqSide.matches && !sheet.hidden);
    layoutInsets();
  }
  mqSide.addEventListener?.('change', placeSheet);
  new ResizeObserver(layoutInsets).observe(sheet);
  window.addEventListener('resize', layoutInsets);

  function openPanel(name, arg) {
    if (panel === 'decorate' && name !== 'decorate') engine.setMode('play');
    panel = name;
    root.querySelectorAll('[data-panel]').forEach((b) => b.classList.toggle('is-on', b.dataset.panel === name));
    sheet.hidden = false;
    sheet.dataset.panel = name;
    if (name === 'dress') { engine.setView('me'); renderDress(); }
    if (name === 'decorate') { engine.setMode('decorate'); renderDecorate(); }
    if (name === 'goals') renderGoals();
    if (name === 'board') renderBoard(arg);
    placeSheet();
  }
  function closePanel() {
    const was = panel;
    panel = null;
    sheet.hidden = true;
    root.querySelectorAll('[data-panel]').forEach((b) => b.classList.remove('is-on'));
    if (was === 'decorate') engine.setMode('play');
    if (was === 'dress') {
      engine.setView('room');
      if (changedLook) { state.dressed = true; saveState(state); earn('me'); }
    }
    if (was === 'board' && engine.getView() === 'wall') engine.setView('room');
    placeSheet();
  }
  const head = (title, sub = '') => `
    <div class="rm-sheet-head">
      <div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
      <button type="button" class="rm-round" data-close aria-label="Close">${ICON.close}</button>
    </div>`;
  sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closePanel(); });

  // dress up
  const TABS = [
    { id: 'hair', name: 'Hair' },
    { id: 'hairColor', name: 'Hair color' },
    { id: 'skin', name: 'Skin' },
    { id: 'top', name: 'Top' },
    { id: 'bottom', name: 'Bottoms' },
    { id: 'hat', name: 'Hats' },
  ];
  function renderDress() {
    const a = state.avatar;
    let opts = '';
    const sw = (key, color) => `<button type="button" class="rm-swatch ${a[key] === color ? 'is-on' : ''}" style="--c:${color}" data-set="${key}" data-val="${color}" aria-label="${key} ${color}"></button>`;
    if (dressTab === 'hair') opts = HAIR_STYLES.map((h) => `<button type="button" class="rm-pill ${a.hair === h.id ? 'is-on' : ''}" data-set="hair" data-val="${h.id}">${h.name}</button>`).join('');
    if (dressTab === 'hairColor') opts = HAIR_COLORS.map((c) => sw('hairColor', c)).join('');
    if (dressTab === 'skin') opts = SKIN.map((c) => sw('skin', c)).join('');
    if (dressTab === 'top') opts = TOPS.map((c) => sw('top', c)).join('');
    if (dressTab === 'bottom') opts = BOTTOMS.map((c) => sw('bottom', c)).join('');
    if (dressTab === 'hat') {
      opts = HATS.map((h) => {
        const open = hatUnlocked(h);
        const goal = GOALS.find((g) => g.id === h.goal);
        return `<button type="button" class="rm-pill ${a.hat === h.id ? 'is-on' : ''} ${open ? '' : 'is-locked'}" data-set="hat" data-val="${h.id}" ${open ? '' : `data-locked="${esc(goal?.title || '')}"`}>${open ? '' : ICON.lock}${h.name}</button>`;
      }).join('');
    }
    sheet.innerHTML = `${head('Dress up', 'Make your character look like you.')}
      <div class="rm-tabs" role="tablist">${TABS.map((t) => `<button type="button" role="tab" aria-selected="${t.id === dressTab}" data-tab="${t.id}">${t.name}</button>`).join('')}</div>
      <div class="rm-opts ${['hair', 'hat'].includes(dressTab) ? 'is-pills' : ''}">${opts}</div>`;
    sheet.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { dressTab = b.dataset.tab; renderDress(); }));
    sheet.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.locked) { toastQuick(`Earn “${b.dataset.locked}” in Goals to unlock this!`); return; }
      state.avatar = { ...state.avatar, [b.dataset.set]: b.dataset.val };
      changedLook = true;
      saveState(state);
      engine.setAvatar(state.avatar);
      renderDress();
    }));
  }

  // decorate
  function renderDecorate() {
    const placed = new Set(engine.getPlacements().map((p) => p.id));
    const mine = owned();
    const sel = engine.selectedId();
    const items = Object.entries(FURNITURE).map(([id, f]) => {
      const have = mine.has(id);
      const goal = GOALS.find((g) => g.id === f.goal);
      const state = !have ? `<span class="rm-item-note">${ICON.lock} ${esc(goal?.title || '')}</span>` : placed.has(id) ? '<span class="rm-item-note is-in">In your room</span>' : '<span class="rm-item-note is-new">Tap to place</span>';
      return `<button type="button" class="rm-item ${have ? '' : 'is-locked'} ${sel === id ? 'is-on' : ''}" data-item="${id}" ${have ? '' : 'aria-disabled="true"'}>
        <span class="rm-item-icon">${f.icon}</span><span class="rm-item-name">${esc(f.name)}</span>${state}</button>`;
    }).join('');
    sheet.innerHTML = `${head('Decorate', sel ? `Drag the ${esc(FURNITURE[sel].name.toLowerCase())} to move it, or tap the floor.` : 'Tap something in your room to move it.')}
      ${sel ? `<div class="rm-sel"><button type="button" class="rm-btn" data-rot>↻ Turn</button><button type="button" class="rm-btn rm-btn-soft" data-away>Put away</button></div>` : ''}
      <div class="rm-items">${items}</div>`;
    sheet.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.item;
      if (!mine.has(id)) { const g = GOALS.find((x) => x.id === FURNITURE[id].goal); toastQuick(`Earn “${g?.title}” in Goals to get this!`); return; }
      if (placed.has(id)) return;
      if (!engine.placeItem(id)) toastQuick('Your room is full! Put something away first.');
    }));
    sheet.querySelector('[data-rot]')?.addEventListener('click', () => { if (!engine.rotateSelected()) toastQuick('No room to turn it here.'); });
    sheet.querySelector('[data-away]')?.addEventListener('click', () => engine.removeSelected());
  }

  // goals
  function renderGoals() {
    const rows = GOALS.map((g) => {
      const done = state.earned.includes(g.id);
      const rewards = rewardsFor(g.id).map((r) => `<span class="rm-reward">${r.icon} ${esc(r.name)}</span>`).join('');
      const action = done ? '<span class="rm-done">Earned ✓</span>'
        : g.how === 'pretend' && demo ? `<button type="button" class="rm-btn rm-btn-soft rm-btn-sm" data-pretend="${g.id}">Pretend I did it</button>` : '';
      return `<li class="rm-goal ${done ? 'is-done' : ''}"><span class="rm-goal-icon">${g.icon}</span>
        <div class="rm-goal-body"><h3>${esc(g.title)}</h3><p>${esc(g.text)}</p><div class="rm-rewards">${rewards}</div></div>${action}</li>`;
    }).join('');
    sheet.innerHTML = `${head('Goals', 'Earn new things for your room. No hurry: goals never run out.')}
      <ul class="rm-goals">${rows}</ul>
      ${demo ? '<p class="rm-fine">“Pretend” buttons are only in this prototype, for goals that need friends or a grown-up. <button type="button" class="rm-link" data-reset>Start the room over</button></p>' : ''}`;
    sheet.querySelectorAll('[data-pretend]').forEach((b) => b.addEventListener('click', () => { earn(b.dataset.pretend); renderGoals(); }));
    sheet.querySelector('[data-reset]')?.addEventListener('click', () => {
      try { localStorage.removeItem(KEY); } catch (_) { /* fine */ }
      location.reload();
    });
    markSeen();
  }

  // a board up close
  function renderBoard(i) {
    const b = wallBoards[i];
    if (!b) return;
    const many = wallBoards.length > 1;
    const tiles = b.tiles.length ? b.tiles.map((t) => `<li><button type="button" class="rm-tile" data-tile="${esc(t.id)}"><img alt="" src="${esc(tileSrc(t))}" loading="lazy"><span>${esc(t.title)}</span></button></li>`).join('')
      : '<li class="rm-empty">No tiles yet. Save some from the feed!</li>';
    sheet.innerHTML = `
      <div class="rm-sheet-head">
        ${many ? `<button type="button" class="rm-round" data-prev aria-label="Previous board">${ICON.back}</button>` : ''}
        <div class="rm-board-title"><h2>${esc(b.title)}</h2><p>${b.tiles.length} ${b.tiles.length === 1 ? 'tile' : 'tiles'} · board ${i + 1} of ${wallBoards.length}</p></div>
        ${many ? `<button type="button" class="rm-round" data-next aria-label="Next board">${ICON.next}</button>` : ''}
        <button type="button" class="rm-round" data-close aria-label="Back to room">${ICON.close}</button>
      </div>
      <ul class="rm-strip">${tiles}</ul>`;
    sheet.querySelector('[data-prev]')?.addEventListener('click', () => engine.goToBoard(i - 1));
    sheet.querySelector('[data-next]')?.addEventListener('click', () => engine.goToBoard(i + 1));
    sheet.querySelectorAll('[data-tile]').forEach((el) => el.addEventListener('click', () => openTile(b.tiles.find((t) => t.id === el.dataset.tile))));
  }

  // swipe left/right on the stage while looking at a wall moves between boards
  let swipe = null;
  $('.rm-stage').addEventListener('pointerdown', (e) => { swipe = engine.getView() === 'wall' ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
  $('.rm-stage').addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x; const dy = e.clientY - swipe.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5 && performance.now() - swipe.t < 600) engine.goToBoard(engine.currentBoard() + (dx < 0 ? 1 : -1));
    swipe = null;
  });

  const modal = $('.rm-modal');
  function openTile(t) {
    if (!t) return;
    modal.innerHTML = `<div class="rm-modal-card" role="dialog" aria-label="${esc(t.title)}">
      <img alt="" src="${esc(tileSrc(t))}">
      <div class="rm-modal-body"><h2>${esc(t.title)}</h2>${t.description ? `<p>${esc(t.description)}</p>` : ''}
      <div class="rm-modal-actions">${tileHref ? `<a class="rm-btn" href="${esc(tileHref(t))}">See it in Mosaic</a>` : ''}<button type="button" class="rm-btn rm-btn-soft" data-x>Back to my room</button></div></div></div>`;
    modal.hidden = false;
    modal.querySelector('[data-x]').addEventListener('click', () => { modal.hidden = true; });
  }
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });

  // ---------- goals + rewards
  const queue = [];
  let showing = false;
  function earn(id, { later = false } = {}) {
    if (state.earned.includes(id)) return;
    state.earned.push(id);
    if (later) { state.toastLater = [...(state.toastLater || []), id]; saveState(state); updateBadge(); return; }
    saveState(state);
    queue.push(id);
    updateBadge();
    if (panel === 'decorate') renderDecorate();
    if (panel === 'dress') renderDress();
    nextToast();
  }
  function nextToast() {
    if (showing || !queue.length) return;
    showing = true;
    const next = queue.shift();
    const g = GOALS.find((x) => x.id === next);
    const rewards = rewardsFor(g.id);
    const toast = $('.rm-toast');
    toast.innerHTML = `<div class="rm-confetti" aria-hidden="true">${Array.from({ length: 14 }, (_, k) => `<i style="--k:${k}"></i>`).join('')}</div>
      <span class="rm-toast-icon">${g.icon}</span>
      <div><p class="rm-toast-kicker">Goal earned!</p><h3>${esc(g.title)}</h3>
      <p>New for you: ${rewards.map((r) => `<b>${esc(r.name)}</b>`).join(' and ')}</p></div>
      <button type="button" class="rm-btn" data-ok>Yay!</button>`;
    toast.hidden = false;
    engine.hop();
    toast.querySelector('[data-ok]').addEventListener('click', () => {
      toast.hidden = true;
      showing = false;
      setTimeout(nextToast, 250);
    });
  }
  let quickTimer = 0;
  function toastQuick(msg) {
    let el = root.querySelector('.rm-quick');
    if (!el) { el = document.createElement('div'); el.className = 'rm-quick'; el.setAttribute('role', 'status'); root.appendChild(el); }
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(quickTimer);
    quickTimer = setTimeout(() => el.classList.remove('is-on'), 2400);
  }
  const SEEN = () => state.seen || [];
  function updateBadge() {
    const n = state.earned.filter((g) => !SEEN().includes(g)).length;
    const b = $('.rm-badge');
    b.hidden = !n;
    b.textContent = n;
  }
  function markSeen() { state.seen = [...state.earned]; saveState(state); updateBadge(); }

  // ---------- toolbar
  root.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.view;
    if (v === 'wall' && !wallBoards.length) { toastQuick('Make a board first, then it hangs on your wall!'); return; }
    if (panel && panel !== 'board' && !(panel === 'dress' && v === 'me')) closePanel();
    engine.setView(v);
  }));
  root.querySelectorAll('[data-panel]').forEach((b) => b.addEventListener('click', () => {
    if (panel === b.dataset.panel) closePanel(); else openPanel(b.dataset.panel);
  }));

  // ---------- session timer
  // Signed-in kids: the real Mosaic timer chip shows instead, and "Bye for now" really ends
  // the sitting (Mosaic takes its break until a grown-up unlocks it).
  const endsAt = Date.now() + sessionMinutes * 60000;
  const timerEl = $('[data-timer]');
  const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  let timerIv = 0;
  if (screenTime) {
    root.classList.add('has-real-timer');
    $('.rm-timer').hidden = true;
  } else {
    timerIv = setInterval(() => { timerEl.textContent = fmt(endsAt - Date.now()); }, 1000);
    timerEl.textContent = fmt(endsAt - Date.now());
  }
  function realBye() {
    modal.innerHTML = `<div class="rm-modal-card rm-bye-card" role="dialog" aria-label="Done for now?">
      <div class="rm-modal-body"><p class="rm-big">👋</p><h2>All done for now?</h2>
      <p>Mosaic will take a break until a grown-up unlocks it. You’ll earn <b>Good timing</b> for finishing early!</p>
      <div class="rm-modal-actions"><button type="button" class="rm-btn" data-yes>Yes, bye!</button><button type="button" class="rm-btn rm-btn-soft" data-x>Keep playing</button></div></div></div>`;
    modal.hidden = false;
    modal.querySelector('[data-x]').addEventListener('click', () => { modal.hidden = true; });
    modal.querySelector('[data-yes]').addEventListener('click', () => {
      modal.hidden = true;
      closePanel();
      engine.setView('me');
      engine.wave();
      engine.say('Bye! See you later!', 3000);
      earn('timing', { later: true });
      setTimeout(() => screenTime.finishEarly().catch((err) => toastQuick(err.message)), 1800);
    });
  }
  $('[data-bye]').addEventListener('click', () => {
    if (screenTime) { realBye(); return; }
    const left = endsAt - Date.now();
    closePanel();
    engine.setView('me');
    engine.wave();
    engine.say('Bye! See you later!', 3000);
    setTimeout(() => {
      modal.innerHTML = `<div class="rm-modal-card rm-bye-card" role="dialog" aria-label="All done">
        <div class="rm-modal-body"><p class="rm-big">👋</p><h2>All done for now!</h2>
        <p>You finished with <b>${Math.max(1, Math.floor(left / 60000))} minutes</b> to spare. Nice job!</p>
        <p class="rm-fine">In the real app, this ends your turn and your grown-up gets the device back.</p>
        <div class="rm-modal-actions"><button type="button" class="rm-btn" data-x>Back to my room (prototype)</button></div></div></div>`;
      modal.hidden = false;
      modal.querySelector('[data-x]').addEventListener('click', () => { modal.hidden = true; engine.setView('room'); earn('timing'); });
    }, 1600);
  });

  // ---------- start
  placeSheet();
  updateBadge();
  // goals earned just before a break show their celebration next time
  if (state.toastLater?.length) {
    queue.push(...state.toastLater);
    state.toastLater = [];
    saveState(state);
    setTimeout(nextToast, 1500);
  }
  if (boards.length >= 3) setTimeout(() => earn('collector'), 1200);
  setTimeout(() => {
    engine.wave();
    engine.say(state.dressed ? 'Welcome back!' : 'Hi! This is my room!');
  }, 700);

  const destroy = () => { clearInterval(timerIv); engine.dispose(); };
  // Mosaic's lock screen covers everything when time is up: stop the room underneath.
  window.addEventListener('mosaic:lockscreen', () => { destroy(); root.hidden = true; }, { once: true });
  return { engine, destroy };
}
