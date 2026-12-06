// "My room": the screens around the 3D room (views, dress up, decorate, goals, boards).
// Kids' rooms are saved with their account (see server/room.js); the server decides goals.
// Grown-ups and signed-out visitors get a preview that saves on this device only.
import { createRoomEngine } from './engine.js';
import {
  FIGURES, SKIN, HAIR_COLORS, HAIR_STYLES, TOPS, BOTTOMS, SHOES, TOP_STYLES, BOTTOM_STYLES, HATS, GLASSES, BACKS,
  DEFAULT_AVATAR, FURNITURE, STARTER_PLACEMENTS, WALLS, FLOORS, GOALS, ROOM_SIZES, TILES_TO_COUNT,
  sizeForMosaics, rewardsFor, unlocked,
} from './catalog.js';
import { tileSrc } from './tile-art.js';
import { useBlockyCharacter, warmCharacter } from './models.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- the preview's store: this device only, and every goal can be pretended
const KEY = 'mosaic-room-preview-v2';
export function localStore(boards) {
  let st;
  try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { st = null; }
  if (!st?.avatar) st = { avatar: { ...DEFAULT_AVATAR }, placements: STARTER_PLACEMENTS.map((p) => ({ ...p })), wall: 'cream', floor: 'honey', hung: null, earned: [], asks: [], celebrated: [], moveHintDone: false, size: 0 };
  st.avatar = { ...DEFAULT_AVATAR, ...st.avatar };
  const counted = boards.filter((b) => b.tiles.length >= TILES_TO_COUNT).length;
  const view = () => {
    st.size = Math.max(st.size || 0, sizeForMosaics(counted));
    const next = ROOM_SIZES[st.size + 1];
    return { ...structuredClone(st), on: true, mosaics: counted, nextSize: next ? { name: next.name, mosaics: next.mosaics } : null };
  };
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (_) { /* private mode */ } };
  const earn = (id) => { if (!st.earned.includes(id)) st.earned.push(id); st.asks = st.asks.filter((x) => x !== id); };
  return {
    preview: true,
    initial: view(),
    async save(patch) {
      const { celebrated, ...rest } = patch;
      Object.assign(st, rest);
      if (celebrated) st.celebrated = [...new Set([...st.celebrated, ...celebrated])];
      keep();
      return view();
    },
    async claim(id) { earn(id); keep(); return view(); },
    async ask(id) { if (!st.asks.includes(id)) st.asks.push(id); keep(); return view(); },
    async pretend(id) { earn(id); keep(); return view(); },
    async grow() { st.size = Math.min(ROOM_SIZES.length - 1, (st.size || 0) + 1); keep(); return view(); },
    reset() { try { localStorage.removeItem(KEY); } catch (_) { /* fine */ } },
  };
}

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
const goalOf = (id) => GOALS.find((g) => g.id === id);

/**
 * mountRoom(root, { boards, homeHref, tileHref, store, screenTime })
 * boards: [{ id, title, tiles: [{ id, title, description, src, palette }] }], newest first
 * store: where the room is kept ({ initial, save, claim, ask }); localStore() for the preview
 */
export function mountRoom(root, { boards = [], homeHref = '/', tileHref = null, store = localStore(boards), sessionMinutes = 15, screenTime = null } = {}) {
  // screenTime: the real Mosaic timer for signed-in kids ({ finishEarly }). Without it the
  // room shows a pretend 15-minute timer, for trying the room out.
  const preview = !!store.preview;
  let state = store.initial;
  const earned = () => state.earned;
  const open = (item) => unlocked(item, earned());
  const owned = () => new Set(Object.entries(FURNITURE).filter(([, f]) => open(f)).map(([id]) => id));

  // Which mosaics hang: the ones the kid picked first, then the newest.
  const byId = new Map(boards.map((b) => [b.id, b]));
  const hungOrder = () => {
    const picked = (state.hung || []).map((id) => byId.get(id)).filter(Boolean);
    return state.hung ? picked : boards;
  };
  let wallBoards = [];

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
    ${preview ? '<p class="rm-proto">Preview · saved on this device only</p>' : ''}
  `;
  const $ = (s) => root.querySelector(s);
  const sheet = $('.rm-sheet');
  const bar = $('.rm-bar');
  let panel = null; // 'dress' | 'decorate' | 'goals' | 'board'
  let dressTab = 'hair';
  let decoTab = 'things';
  let changedLook = false;

  const engine = createRoomEngine($('.rm-canvas'), {
    boards: [],
    avatar: state.avatar,
    placements: state.placements,
    size: state.size,
    wall: state.wall,
    floor: state.floor,
    bubbleEl: $('.rm-bubble'),
    hintEl: $('.rm-hint'),
    on: {
      view: (v) => {
        root.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('is-on', b.dataset.view === v));
        if (v !== 'wall' && panel === 'board') closePanel();
      },
      boardOpen: (i) => { openPanel('board', i); if (!earned().includes('peek')) claim('peek'); },
      boardClose: () => { if (panel === 'board') closePanel(); },
      avatarTap: () => { engine.wave(); engine.say(HELLOS[Math.floor(Math.random() * HELLOS.length)]); },
      placements: (list) => { state.placements = list; saveSoon({ placements: list }); if (panel === 'decorate') renderDecorate(); },
      select: (id) => {
        if (panel === 'decorate') renderDecorate();
        if (id && !state.moveHintDone) engine.showMoveHint();
      },
      moved: () => { state.moveHintDone = true; save({ moveHintDone: true }); },
      blocked: () => toastQuick('That spot is taken. Try somewhere else!'),
    },
  });
  function hangBoards() {
    wallBoards = hungOrder().slice(0, engine.slotCount());
    engine.setBoards(wallBoards);
  }
  hangBoards();
  // the other figure's body takes a moment to work out the first time: do it while nothing happens
  warmCharacter(state.avatar);

  // ---------- saving
  let pending = {};
  let saveTimer = 0;
  function apply(next) {
    const before = new Set(state.earned);
    const grewFrom = state.size;
    // keep what the kid is in the middle of changing on this screen
    state = { ...next, avatar: state.avatar, placements: engine.getPlacements() };
    const fresh = state.earned.filter((g) => !before.has(g));
    if (fresh.length) {
      updateBadge();
      if (panel === 'decorate') renderDecorate();
      if (panel === 'dress') renderDress();
      if (panel === 'goals') renderGoals();
      celebrate();
    }
    if (state.size !== grewFrom) { engine.setRoom({ size: state.size }); hangBoards(); celebrate(); }
  }
  async function save(patch) {
    try { apply(await store.save(patch)); } catch (err) { toastQuick(err.message || 'Couldn’t save your room just now.'); }
  }
  function saveSoon(patch) {
    Object.assign(pending, patch);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { const p = pending; pending = {}; save(p); }, 700);
  }
  async function claim(id) {
    try { apply(await store.claim(id)); } catch (_) { /* goals are a nice extra; never get in the way */ }
  }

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
    if (panel === 'dress' && name !== 'dress') finishDress();
    panel = name;
    root.querySelectorAll('[data-panel]').forEach((b) => b.classList.toggle('is-on', b.dataset.panel === name));
    sheet.hidden = false;
    sheet.dataset.panel = name;
    if (name === 'dress') { engine.setView('me'); renderDress(); warmCharacter(state.avatar, { hair: true }); }
    if (name === 'decorate') { engine.setMode('decorate'); renderDecorate(); }
    if (name === 'goals') renderGoals();
    if (name === 'board') renderBoard(arg);
    placeSheet();
  }
  function finishDress() {
    if (changedLook) {
      changedLook = false;
      clearTimeout(saveTimer);
      const p = { ...pending, avatar: state.avatar };
      pending = {};
      save(p).then(() => { if (!earned().includes('me')) claim('me'); });
    }
  }
  function closePanel() {
    const was = panel;
    panel = null;
    sheet.hidden = true;
    root.querySelectorAll('[data-panel]').forEach((b) => b.classList.remove('is-on'));
    if (was === 'decorate') engine.setMode('play');
    if (was === 'dress') { engine.setView('room'); finishDress(); }
    if (was === 'board' && engine.getView() === 'wall') engine.setView('room');
    placeSheet();
  }
  const head = (title, sub = '') => `
    <div class="rm-sheet-head">
      <div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
      <button type="button" class="rm-round" data-close aria-label="Close">${ICON.close}</button>
    </div>`;
  sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closePanel(); });
  const lockNote = (item) => `Earn “${goalOf(item.goal)?.title || ''}” in Goals to unlock this!`;

  // dress up
  // The new character (avatar-soft.js) can't show hoodie / stripes or pants / skirt yet, so those
  // pills only show with the old blocky one. A saved pick is kept either way.
  const blocky = useBlockyCharacter();
  const hairBy = (set) => HAIR_STYLES.filter((h) => h.set === set);
  const TABS = [
    { id: 'body', name: 'Body', pills: blocky ? [] : [['figure', FIGURES]], swatches: [['skin', SKIN]] },
    { id: 'hair', name: 'Hair', pills: [['hair', hairBy('girl'), 'Girl styles'], ['hair', hairBy('boy'), 'Boy styles']], swatches: [['hairColor', HAIR_COLORS]] },
    { id: 'top', name: 'Top', pills: blocky ? [['topStyle', TOP_STYLES]] : [], swatches: [['top', TOPS]] },
    { id: 'bottom', name: 'Bottoms', pills: blocky ? [['bottomStyle', BOTTOM_STYLES]] : [], swatches: [['bottom', BOTTOMS]] },
    { id: 'shoes', name: 'Shoes', swatches: [['shoes', SHOES]] },
    { id: 'hat', name: 'Hats', pills: [['hat', HATS]] },
    { id: 'glasses', name: 'Glasses', pills: [['glasses', GLASSES]] },
    { id: 'back', name: 'On my back', pills: [['back', BACKS]] },
  ];
  function renderDress() {
    const a = state.avatar;
    const tab = TABS.find((t) => t.id === dressTab);
    const pills = (tab.pills || []).map(([key, list, title]) => `${title ? `<h3 class="rm-sub">${esc(title)}</h3>` : ''}<div class="rm-opts is-pills">${list.map((item) => {
      const ok = open(item);
      return `<button type="button" class="rm-pill ${a[key] === item.id ? 'is-on' : ''} ${ok ? '' : 'is-locked'}" data-set="${key}" data-val="${item.id}" ${ok ? '' : `data-locked="${esc(lockNote(item))}"`}>${ok ? '' : ICON.lock}${esc(item.name)}</button>`;
    }).join('')}</div>`).join('');
    const swatches = (tab.swatches || []).map(([key, list]) => `<div class="rm-opts">${list.map((c) => `<button type="button" class="rm-swatch ${a[key] === c ? 'is-on' : ''}" style="--c:${c}" data-set="${key}" data-val="${c}" aria-label="${esc(tab.name)} color ${c}"></button>`).join('')}</div>`).join('');
    sheet.innerHTML = `${head('Dress up', 'Make your character look like you.')}
      <div class="rm-tabs" role="tablist">${TABS.map((t) => `<button type="button" role="tab" aria-selected="${t.id === dressTab}" data-tab="${t.id}">${t.name}</button>`).join('')}</div>
      <div class="rm-dress">${pills}${swatches}</div>`;
    sheet.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { dressTab = b.dataset.tab; renderDress(); }));
    sheet.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.locked) { toastQuick(b.dataset.locked); return; }
      state.avatar = { ...state.avatar, [b.dataset.set]: b.dataset.val };
      changedLook = true;
      engine.setAvatar(state.avatar);
      saveSoon({ avatar: state.avatar });
      renderDress();
    }));
  }

  // decorate
  function renderDecorate() {
    const sel = engine.selectedId();
    const tabs = [['things', 'Things'], ['style', 'Walls & floor'], ['boards', 'Mosaics']];
    let body = '';
    if (decoTab === 'things') {
      const placed = new Set(engine.getPlacements().map((p) => p.id));
      const mine = owned();
      body = `<div class="rm-items">${Object.entries(FURNITURE).map(([id, f]) => {
        const have = mine.has(id);
        const note = !have ? `<span class="rm-item-note">${ICON.lock} ${esc(goalOf(f.goal)?.title || '')}</span>` : placed.has(id) ? '<span class="rm-item-note is-in">In your room</span>' : '<span class="rm-item-note is-new">Tap to place</span>';
        return `<button type="button" class="rm-item ${have ? '' : 'is-locked'} ${sel === id ? 'is-on' : ''}" data-item="${id}" ${have ? '' : 'aria-disabled="true"'}>
          <span class="rm-item-icon">${f.icon}</span><span class="rm-item-name">${esc(f.name)}</span>${note}</button>`;
      }).join('')}</div>`;
    } else if (decoTab === 'style') {
      const pill = (key, item) => `<button type="button" class="rm-pill ${state[key] === item.id ? 'is-on' : ''} ${open(item) ? '' : 'is-locked'}" data-look="${key}" data-val="${item.id}" ${open(item) ? '' : `data-locked="${esc(lockNote(item))}"`}>${open(item) ? '' : ICON.lock}${esc(item.name)}</button>`;
      body = `<h3 class="rm-sub">Walls</h3><div class="rm-opts is-pills">${WALLS.map((w) => pill('wall', w)).join('')}</div>
        <h3 class="rm-sub">Floor</h3><div class="rm-opts is-pills">${FLOORS.map((f) => pill('floor', f)).join('')}</div>`;
    } else {
      const spots = engine.slotCount();
      const hung = new Set(wallBoards.map((b) => b.id));
      body = boards.length ? `<p class="rm-fine rm-fine-top">Your walls have room for ${spots} mosaics. Tap one to hang it or take it down.</p>
        <ul class="rm-hang">${boards.map((b) => `<li><button type="button" class="rm-hang-row ${hung.has(b.id) ? 'is-on' : ''}" data-hang="${esc(b.id)}">
          <span class="rm-hang-pic">${b.tiles[0] ? `<img alt="" src="${esc(tileSrc(b.tiles[0]))}" loading="lazy">` : ''}</span>
          <span class="rm-hang-name">${esc(b.title)}<small>${b.tiles.length} ${b.tiles.length === 1 ? 'tile' : 'tiles'}</small></span>
          <span class="rm-hang-state">${hung.has(b.id) ? 'On the wall ✓' : 'Hang it'}</span></button></li>`).join('')}</ul>`
        : '<p class="rm-fine">Make a mosaic in Mosaic, and it hangs on your wall here!</p>';
    }
    sheet.innerHTML = `${head('Decorate', decoTab === 'things' ? (sel ? `Drag the ${esc(FURNITURE[sel].name.toLowerCase())} to move it, or tap the floor.` : 'Tap something in your room to move it.') : decoTab === 'style' ? 'Pick colors for your room.' : 'Pick the mosaics on your walls.')}
      <div class="rm-tabs" role="tablist">${tabs.map(([id, name]) => `<button type="button" role="tab" aria-selected="${id === decoTab}" data-dtab="${id}">${name}</button>`).join('')}</div>
      ${decoTab === 'things' && sel ? '<div class="rm-sel"><button type="button" class="rm-btn" data-rot>↻ Turn</button><button type="button" class="rm-btn rm-btn-soft" data-away>Put away</button></div>' : ''}
      ${body}`;
    sheet.querySelectorAll('[data-dtab]').forEach((b) => b.addEventListener('click', () => {
      decoTab = b.dataset.dtab;
      if (decoTab !== 'things') engine.setMode('decorate'); // drops the selection and its hint
      renderDecorate();
    }));
    sheet.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.item;
      if (!owned().has(id)) { toastQuick(lockNote(FURNITURE[id]).replace('unlock this', 'get this')); return; }
      if (engine.getPlacements().some((p) => p.id === id)) return;
      if (!engine.placeItem(id)) toastQuick('Your room is full! Put something away first.');
    }));
    sheet.querySelectorAll('[data-look]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.locked) { toastQuick(b.dataset.locked); return; }
      const key = b.dataset.look;
      state[key] = b.dataset.val;
      engine.setRoom({ [key]: b.dataset.val });
      save({ [key]: b.dataset.val });
      renderDecorate();
    }));
    sheet.querySelectorAll('[data-hang]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.hang;
      let list = wallBoards.map((x) => x.id);
      if (list.includes(id)) list = list.filter((x) => x !== id);
      else {
        if (list.length >= engine.slotCount()) { toastQuick('Your walls are full. Take one down first!'); return; }
        list.push(id);
      }
      state.hung = list;
      hangBoards();
      save({ hung: list });
      renderDecorate();
    }));
    sheet.querySelector('[data-rot]')?.addEventListener('click', () => { if (!engine.rotateSelected()) toastQuick('No room to turn it here.'); });
    sheet.querySelector('[data-away]')?.addEventListener('click', () => engine.removeSelected());
  }

  // goals
  function sizeCard() {
    const now = ROOM_SIZES[state.size];
    const next = state.nextSize;
    if (!next) return `<div class="rm-grow"><span class="rm-grow-icon">🏰</span><div><h3>${esc(now.name)}</h3><p>Your room is as big as it gets!</p></div></div>`;
    const need = Math.max(0, next.mosaics - state.mosaics);
    const pct = Math.min(100, Math.round((state.mosaics / next.mosaics) * 100));
    return `<div class="rm-grow"><span class="rm-grow-icon">🏠</span><div><h3>${esc(now.name)}</h3>
      <p>Make ${need} more ${need === 1 ? 'mosaic' : 'mosaics'} with ${TILES_TO_COUNT}+ tiles to grow into a <b>${esc(next.name.toLowerCase())}</b>.</p>
      <div class="rm-meter" role="img" aria-label="${state.mosaics} of ${next.mosaics} mosaics"><i style="width:${pct}%"></i></div></div>
      ${preview ? '<button type="button" class="rm-btn rm-btn-soft rm-btn-sm" data-grow>Pretend</button>' : ''}</div>`;
  }
  function renderGoals() {
    const row = (g) => {
      const done = earned().includes(g.id);
      const asked = (state.asks || []).includes(g.id);
      const rewards = rewardsFor(g.id).map((r) => `<span class="rm-reward">${r.icon} ${esc(r.name)}</span>`).join('');
      let action = '';
      if (done) action = '<span class="rm-done">Earned ✓</span>';
      else if (g.how === 'grownup') action = asked ? '<span class="rm-waiting">Waiting for your grown-up 💌</span>' : `<button type="button" class="rm-btn rm-btn-soft rm-btn-sm" data-ask="${g.id}">Tell my grown-up</button>`;
      if (!done && preview) action += `<button type="button" class="rm-link" data-pretend="${g.id}">Pretend</button>`;
      return `<li class="rm-goal ${done ? 'is-done' : ''}"><span class="rm-goal-icon">${g.icon}</span>
        <div class="rm-goal-body"><h3>${esc(g.title)}</h3><p>${esc(g.text)}</p><div class="rm-rewards">${rewards}</div></div><div class="rm-goal-act">${action}</div></li>`;
    };
    sheet.innerHTML = `${head('Goals', 'Earn new things for your room. No hurry: goals never run out.')}
      ${sizeCard()}
      <h3 class="rm-sub">Mosaic notices these</h3>
      <ul class="rm-goals">${GOALS.filter((g) => g.how === 'app').map(row).join('')}</ul>
      <h3 class="rm-sub">Your grown-up says yes to these</h3>
      <ul class="rm-goals">${GOALS.filter((g) => g.how === 'grownup').map(row).join('')}</ul>
      ${preview ? '<p class="rm-fine">This is a preview. “Pretend” buttons are only here, so you can try every goal. <button type="button" class="rm-link" data-reset>Start the room over</button></p>' : ''}`;
    sheet.querySelectorAll('[data-ask]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        apply(await store.ask(b.dataset.ask));
        engine.wave();
        engine.say('I told my grown-up!');
        renderGoals();
      } catch (err) { toastQuick(err.message); b.disabled = false; }
    }));
    sheet.querySelectorAll('[data-pretend]').forEach((b) => b.addEventListener('click', async () => { apply(await store.pretend(b.dataset.pretend)); renderGoals(); }));
    sheet.querySelector('[data-grow]')?.addEventListener('click', async () => { apply(await store.grow()); renderGoals(); });
    sheet.querySelector('[data-reset]')?.addEventListener('click', () => { store.reset(); location.reload(); });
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

  // ---------- celebrations: each goal (and each bigger room) gets its party once
  let showing = false;
  function nextParty() {
    const done = new Set(state.celebrated || []);
    const goal = state.earned.find((g) => !done.has(g));
    if (goal) return { key: goal, goal: goalOf(goal) };
    if (state.size > 0 && !done.has(`size:${state.size}`)) return { key: `size:${state.size}`, size: ROOM_SIZES[state.size] };
    return null;
  }
  function celebrate() {
    if (showing) return;
    const party = nextParty();
    if (!party) return;
    showing = true;
    const toast = $('.rm-toast');
    const confetti = `<div class="rm-confetti" aria-hidden="true">${Array.from({ length: 14 }, (_, k) => `<i style="--k:${k}"></i>`).join('')}</div>`;
    if (party.goal) {
      const rewards = rewardsFor(party.goal.id);
      toast.innerHTML = `${confetti}<span class="rm-toast-icon">${party.goal.icon}</span>
        <div><p class="rm-toast-kicker">Goal earned!</p><h3>${esc(party.goal.title)}</h3>
        <p>New for you: ${rewards.map((r) => `<b>${esc(r.name)}</b>`).join(' and ')}</p></div>
        <button type="button" class="rm-btn" data-ok>Yay!</button>`;
    } else {
      toast.innerHTML = `${confetti}<span class="rm-toast-icon">🏠</span>
        <div><p class="rm-toast-kicker">Your room grew!</p><h3>${esc(party.size.name)}</h3>
        <p>More floor for your things, and wall space for <b>${engine.slotCount()} mosaics</b>.</p></div>
        <button type="button" class="rm-btn" data-ok>Yay!</button>`;
    }
    toast.hidden = false;
    engine.hop();
    toast.querySelector('[data-ok]').addEventListener('click', () => {
      toast.hidden = true;
      showing = false;
      state.celebrated = [...(state.celebrated || []), party.key];
      save({ celebrated: [party.key] });
      setTimeout(celebrate, 250);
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
  // Goals badge: earned goals the kid hasn't looked at in the Goals panel yet.
  let seen = new Set(state.earned);
  function updateBadge() {
    const n = state.earned.filter((g) => !seen.has(g)).length;
    const b = $('.rm-badge');
    b.hidden = !n;
    b.textContent = n;
  }
  function markSeen() { seen = new Set(state.earned); updateBadge(); }

  // ---------- toolbar
  root.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.view;
    if (v === 'wall' && !wallBoards.length) { toastQuick(boards.length ? 'Pick mosaics for your walls in Decorate!' : 'Make a mosaic first, then it hangs on your wall!'); return; }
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
    const already = earned().includes('timing');
    modal.innerHTML = `<div class="rm-modal-card rm-bye-card" role="dialog" aria-label="Done for now?">
      <div class="rm-modal-body"><p class="rm-big">👋</p><h2>All done for now?</h2>
      <p>Mosaic will take a break until a grown-up unlocks it.${already ? '' : ' You’ll earn <b>Good timing</b> for finishing early!'}</p>
      <div class="rm-modal-actions"><button type="button" class="rm-btn" data-yes>Yes, bye!</button><button type="button" class="rm-btn rm-btn-soft" data-x>Keep playing</button></div></div></div>`;
    modal.hidden = false;
    modal.querySelector('[data-x]').addEventListener('click', () => { modal.hidden = true; });
    modal.querySelector('[data-yes]').addEventListener('click', async () => {
      modal.hidden = true;
      closePanel();
      clearTimeout(saveTimer);
      if (Object.keys(pending).length) { const p = pending; pending = {}; await save(p); }
      engine.setView('me');
      engine.wave();
      engine.say('Bye! See you later!', 3000);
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
        <p class="rm-fine">For kids, this ends their turn and their grown-up gets the device back.</p>
        <div class="rm-modal-actions"><button type="button" class="rm-btn" data-x>Back to the room (preview)</button></div></div></div>`;
      modal.hidden = false;
      modal.querySelector('[data-x]').addEventListener('click', async () => { modal.hidden = true; engine.setView('room'); apply(await store.pretend('timing')); });
    }, 1600);
  });

  // ---------- start
  placeSheet();
  updateBadge();
  setTimeout(celebrate, 1500);
  setTimeout(() => {
    engine.wave();
    engine.say(state.earned.includes('me') ? 'Welcome back!' : 'Hi! This is my room!');
  }, 700);

  const destroy = () => { clearInterval(timerIv); engine.dispose(); };
  // Mosaic's lock screen covers everything when time is up: stop the room underneath.
  window.addEventListener('mosaic:lockscreen', () => { destroy(); root.hidden = true; }, { once: true });
  // Save anything still waiting if the kid leaves the page.
  window.addEventListener('pagehide', () => { if (Object.keys(pending).length) store.save(pending).catch(() => {}); });
  return { engine, destroy };
}
