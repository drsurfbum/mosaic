// Home: the calm grid with your mosaics across the top, tile pages where related tiles flow
// on underneath, search, the canvas and your own page. Built for fingers first.
// Pages stack on top of home and follow the address (#tile/p1, #mosaic/mb…, #search, …),
// so the phone's back gesture steps back one page.
import '../styles.css';
import '../mz/mz.css';
import { loadContent, feedPins, approvedBoards, approvedPins } from '../store.js';
import { esc, safeUrl, mark, setTitle } from '../ui.js';
import { switcher, bindModeBar, placesFor, placeIcon, canParent } from '../modebar.js';
import { currentUser, isSaved, toggleSave } from '../auth.js';
import { pinSrc } from '../images.js';
import { api } from '../api.js';
import { loadBoards, myBoards, addToBoard, dropTile, renameBoard, deleteBoard } from '../my-boards.js';
import { relatedTiles, similarToSet, searchTiles, tilesInColor, isPick, curatorBoardsOf } from '../related.js';
import { makeCanvas } from '../mz/canvas.js';
import { heroMedia, stepsBlock, tileBadge } from '../mz/rich.js';
import { rankForYou } from '../interests.js';
import { isEggWord } from '../egg-word.js';

const content = await loadContent();
const user = currentUser();
const isKid = user?.role === 'kid';
await loadBoards();
document.documentElement.classList.add('mz-on');

const pins = approvedPins(content);
const byId = new Map(pins.map((p) => [p.id, p]));
const srcOf = (p) => safeUrl(p.image) || pinSrc(p);
const COLORS = [['Pink', '#e8a0b4'], ['Red', '#c0392b'], ['Orange', '#e07b2c'], ['Yellow', '#e6c12e'], ['Green', '#4f9a4a'], ['Blue', '#2e6fb0'], ['Purple', '#6246ea']];

// Tiles this person asked to see less of, or flagged, stay out of their grids on this device.
const HIDE_KEY = 'mz-hidden';
const hidden = new Set((() => { try { return JSON.parse(localStorage.getItem(HIDE_KEY) || '[]'); } catch { return []; } })());
const hideTile = (id) => { hidden.add(id); try { localStorage.setItem(HIDE_KEY, JSON.stringify([...hidden])); } catch { /* private mode */ } };
const shown = (list) => list.filter((p) => p && !hidden.has(p.id));
const tilesOf = (ids) => shown(ids.map((id) => byId.get(id)));

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text, on, label) => { const b = h('button', cls, text); b.type = 'button'; if (label) b.setAttribute('aria-label', label); if (on) b.addEventListener('click', on); return b; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ------------------------------------------------------------------ shell
const app = document.getElementById('app');
app.innerHTML = `
  <a class="skip" href="#mz-home">Skip to tiles</a>
  <main class="mz-home" id="mz-home"></main>
  <nav class="mz-nav" aria-label="Mosaic">
    <button type="button" data-go="home" class="is-on"><i aria-hidden="true">${mark(20)}</i>Home</button>
    <button type="button" data-go="search"><i aria-hidden="true">⌕</i>Search</button>
    ${user ? '<button type="button" data-go="add" class="mz-nav-add" aria-label="Add a tile"><i aria-hidden="true">+</i>Add</button>' : ''}
    <button type="button" data-go="mosaics"><i aria-hidden="true">▤</i>Mosaics</button>
    ${isKid && currentUser()?.room !== false ? `<button type="button" data-go="room"><i aria-hidden="true">${placeIcon('room')}</i>My room</button>` : ''}
    <button type="button" data-go="me"><i aria-hidden="true" class="mz-av-s">${esc((user?.displayName || user?.username || 'M')[0].toUpperCase())}</i>Me</button>
  </nav>
  <div class="mz-pill mz-mbar" hidden></div>
  <div class="mz-pages"></div>
  <div class="mz-dim"></div>
  <div class="mz-sheet" role="dialog" aria-modal="true"></div>
  <div class="mz-toast" role="status" aria-live="polite"></div>`;
const homeEl = app.querySelector('.mz-home');
const nav = app.querySelector('.mz-nav');
const mbar = app.querySelector('.mz-mbar');
const pagesEl = app.querySelector('.mz-pages');

nav.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  const go = b.dataset.go;
  if (go === 'home') { homeTab = 'for'; drawHome(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  if (go === 'search') goTo('#search');
  if (go === 'mosaics') mosaicsSheet();
  if (go === 'add') addSheet();
  if (go === 'me') goTo('#me');
  if (go === 'room') location.href = '/room/';
});

// ------------------------------------------------------------------ grids
function grid(list, { picks = [], loading = false } = {}) {
  const wrap = h('div', 'mz-grid');
  const cols = Math.max(2, Math.min(6, Math.floor((Math.min(window.innerWidth, 1200) - 16) / 190)));
  const colEls = Array.from({ length: cols }, () => h('div', 'mz-col'));
  const heights = new Array(cols).fill(0);
  wrap.append(...colEls);
  list.forEach((p, i) => {
    const b = h('a', `mz-t${loading ? ' is-wait' : ''}`);
    b.href = `#tile/${encodeURIComponent(p.id)}`;
    b.style.aspectRatio = `1 / ${Math.min(2, Math.max(0.6, p.ratio || 1.4))}`;
    b.style.background = p.palette?.[0] || '';
    const img = new Image();
    img.alt = p.title;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = srcOf(p);
    b.append(img);
    if (picks.includes(p.id)) b.append(h('span', 'mz-pick', 'Picked'));
    const badge = tileBadge(p);
    if (badge) b.append(badge);
    if (loading) setTimeout(() => b.classList.remove('is-wait'), 300 + i * 40);
    const k = heights.indexOf(Math.min(...heights));
    colEls[k].append(b);
    heights[k] += p.ratio || 1.4;
  });
  return wrap;
}
function endCard(title, text, action) {
  const c = h('div', 'mz-end');
  c.append(h('b', null, title), h('p', null, text));
  if (action) c.append(btn('mz-btn', action[0], action[1]));
  return c;
}

// ------------------------------------------------------------------ home
const params = new URLSearchParams(location.search);
let homeTab = params.has('myboard') ? params.get('myboard') : params.has('saved') ? 'saved' : 'for';

function drawHome() {
  const list = myBoards();
  if (homeTab !== 'for' && homeTab !== 'saved' && !list.some((b) => b.id === homeTab)) homeTab = 'for';
  const tabs = h('div', 'mz-tabs');
  tabs.setAttribute('role', 'tablist');
  const tab = (id, label) => {
    const b = btn(`mz-tab${homeTab === id ? ' is-on' : ''}`, label, () => { homeTab = id; drawHome(); window.scrollTo({ top: 0 }); });
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(homeTab === id));
    return b;
  };
  tabs.append(tab('for', 'For you'));
  if (user) tabs.append(tab('saved', 'Saved'), ...list.map((b) => tab(b.id, b.title)), btn('mz-tab mz-tab-add', '+ New mosaic', () => newMosaicSheet()));
  // Grown-ups get the same circle as on every grown-up page, top right, to switch places.
  let top = tabs;
  if (user && user.role !== 'kid') {
    top = h('div', 'mz-topline');
    const sw = h('div', 'mz-switch');
    sw.innerHTML = switcher({ user: { name: user.displayName || user.username, role: user.role, alsoParent: user.alsoParent }, mode: 'home' });
    top.append(tabs, sw);
    bindModeBar();
  }
  const nodes = [top];
  if (homeTab === 'for') {
    setTitle(content, 'Home');
    const feed = shown(feedPins(content));
    const likes = myInterests();
    const { mine, rest } = rankForYou(feed, likes);
    const head = h('div', 'mz-head');
    head.append(h('h1', null, 'For you'), h('p', null, mine.length ? 'Your interests first, and every tile was checked by a grown-up.' : 'New from the curators, and every tile was checked by a grown-up.'));
    if (user) head.append(interestChips(likes));
    nodes.push(head);
    if (!feed.length) nodes.push(endCard('No tiles yet', 'The curators are adding the first ones. Check back soon!'));
    else if (!mine.length) nodes.push(grid(feed));
    else {
      nodes.push(grid(mine));
      if (rest.length) {
        const sub = h('h2', 'mz-sub', 'Something different');
        sub.append(h('small', null, 'More from the curators, outside your interests'));
        nodes.push(sub, grid(rest));
      }
    }
    if (feed.length) nodes.push(endCard('You’re all caught up', 'That’s every tile for now. Tap one you like and Mosaic finds more like it.'));
  } else if (homeTab === 'saved') {
    setTitle(content, 'Saved');
    const saved = tilesOf(user?.saved || []);
    const head = h('div', 'mz-head');
    head.append(h('h1', null, 'Saved'), h('p', null, `${plural(saved.length, 'tile')} · only you and your grown-up can see these`));
    nodes.push(head, saved.length ? grid(saved) : endCard('Nothing saved yet', 'Press Save on any tile and it shows up here.'));
  } else {
    const b = list.find((x) => x.id === homeTab);
    setTitle(content, b.title);
    nodes.push(...mosaicBody(b));
  }
  homeEl.replaceChildren(...nodes);
  tabs.querySelector('.is-on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  const inMosaic = homeTab !== 'for' && homeTab !== 'saved';
  if (inMosaic) {
    const b = list.find((x) => x.id === homeTab);
    mbar.replaceChildren(btn('mz-pb', '⌂', () => { homeTab = 'for'; drawHome(); }, 'Back to For you'), ...mosaicTools(b));
  }
  mbar.hidden = !inMosaic;
  nav.hidden = inMosaic;
  nav.querySelectorAll('[data-go]').forEach((x) => x.classList.toggle('is-on', x.dataset.go === 'home'));
}
document.addEventListener('mosaic:boards-changed', () => { if (!stack.length) drawHome(); });

// ---- interests: topics a person picked, shown first on For you
// Only topics this person can see count (the server already took out anything hidden).
function myInterests() {
  const live = new Map(pins.map((p) => [String(p.category || '').toLowerCase(), p.category]));
  return (user?.interests || []).map((t) => live.get(String(t).toLowerCase())).filter(Boolean);
}
function interestChips(likes) {
  const box = h('div', 'mz-likes');
  if (!likes.length) {
    box.append(btn('mz-chip mz-chip-v', '+ Pick your interests', () => goTo('#interests')));
    return box;
  }
  for (const t of likes.slice(0, 6)) { const a = h('a', 'mz-chip', t); a.href = `#search/q/${encodeURIComponent(t)}`; box.append(a); }
  if (likes.length > 6) box.append(h('span', 'mz-chip is-more', `+${likes.length - 6}`));
  box.append(btn('mz-chip mz-chip-v', 'Change', () => goTo('#interests'), 'Change your interests'));
  return box;
}
function interestsPage(first) {
  setTitle(content, 'Your interests');
  const pg = h('div', 'mz-likes-pg'); const sc = h('div', 'mz-scroll');
  const body = h('div', 'mz-likes-body');
  const picked = new Set(myInterests());
  const head = h('div', 'mz-likes-head');
  head.append(h('h1', null, first ? `Hi ${user?.displayName || user?.username || 'there'}! What do you like?` : 'What do you like?'),
    h('p', null, 'Pick as many as you want. Your For you page shows these first, and you can change them any time from Me.'));
  const cards = h('div', 'mz-likes-grid');
  cards.append(h('p', 'mz-sheet-note', 'Getting the topics…'));
  const msg = h('p', 'mz-sheet-note');
  msg.setAttribute('role', 'status');
  body.append(head, cards, msg);
  const done = btn('mz-btn', first ? 'Show me tiles' : 'Save', () => save([...picked]));
  const bar = h('div', 'mz-likes-bar');
  if (first) bar.append(btn('mz-btn mz-btn-soft', 'Skip for now', () => save([], true)));
  bar.append(done);
  const count = () => { done.textContent = picked.size ? `${first ? 'Show me tiles' : 'Save'} (${picked.size})` : first ? 'Show me tiles' : 'Save'; };
  async function save(list, skip) {
    done.disabled = true;
    try {
      const r = await api('/api/me/interests', { method: 'POST', body: { topics: list } });
      if (user) { user.interests = r.interests; user.interestsChosen = true; }
      homeTab = 'for';
      if (first) { history.replaceState(null, '', location.pathname + location.search); route(); } else closeAll();
      drawHome();
      window.scrollTo({ top: 0 });
      toast(skip ? 'You can pick interests any time from Me' : r.interests.length ? 'For you now starts with your interests' : 'For you shows everything again');
    } catch (err) { msg.textContent = err.message; done.disabled = false; }
  }
  api('/api/me/interests').then((r) => {
    for (const t of [...picked]) if (!r.topics.some((x) => x.name === t)) picked.delete(t);
    if (!r.topics.length) { cards.replaceChildren(h('p', 'mz-sheet-note', 'There are no topics yet. The curators are adding the first tiles.')); return; }
    cards.replaceChildren(...r.topics.map((t) => {
      const c = btn(`mz-like${picked.has(t.name) ? ' is-on' : ''}`, null, () => {
        if (picked.has(t.name)) picked.delete(t.name); else picked.add(t.name);
        c.classList.toggle('is-on', picked.has(t.name));
        c.setAttribute('aria-pressed', String(picked.has(t.name)));
        count();
      });
      c.setAttribute('aria-pressed', String(picked.has(t.name)));
      const cover = t.cover && (byId.get(t.cover.id) || t.cover);
      const img = new Image(); img.alt = ''; img.loading = 'lazy'; if (cover) img.src = srcOf(cover);
      if (cover?.palette?.[0]) c.style.background = cover.palette[0];
      const label = h('span', 'mz-like-nm', t.name);
      label.append(h('small', null, plural(t.tiles, 'tile')));
      c.append(img, label, h('i', 'mz-like-ok', '✓'));
      return c;
    }));
    count();
  }).catch((err) => { cards.replaceChildren(h('p', 'mz-sheet-note', err.message)); });
  sc.append(first ? h('div', 'mz-likes-top') : pageBar({ title: 'Your interests' }), body);
  pg.append(sc, bar);
  return pg;
}

function mosaicBody(b, { page = false } = {}) {
  const tiles = tilesOf(b.pins);
  const head = h('div', 'mz-head mz-head-row');
  const t = h('div');
  t.append(h('h1', null, b.title), h('p', null, `${plural(tiles.length, 'tile')} · only you and your grown-up can see it`));
  head.append(t, btn('mz-ib mz-ib-soft', '•••', () => mosaicMenu(b, page), `Rename or delete ${b.title}`));
  const nodes = [head, tiles.length ? grid(tiles) : endCard('This mosaic is empty', 'Open any tile and press Save to put it here.', ['Find tiles', () => goTo('#search')])];
  if (tiles.length) nodes.push(endCard('Want more like these?', 'Similar finds tiles that suit this whole mosaic.', ['See similar', () => goTo(`#similar/mosaic/${b.id}`)]));
  return nodes;
}
function mosaicTools(b) {
  return [
    btn('mz-pb', 'Canvas', () => (b.pins[0] ? goTo(`#canvas/${b.pins[0]}`) : toast('Save a tile here first, then the canvas grows from it'))),
    btn('mz-pb', 'Add', () => openSheet([h('h2', null, `Add to “${b.title}”`),
      row({ name: 'Find tiles', small: 'Search, then press Save on a tile', icon: '⌕' }, () => { closeSheet(); goTo('#search'); }),
      row({ name: 'Add your own picture', small: 'A grown-up checks it before anyone else sees it', icon: '+' }, () => { location.href = '/create/'; })])),
    btn('mz-pb mz-pb-pri', 'Similar', () => goTo(`#similar/mosaic/${b.id}`)),
    btn('mz-pb', 'Share', () => openSheet([h('h2', null, `Share “${b.title}”`),
      h('p', 'mz-sheet-note', 'Your grown-up can already see all your mosaics, any time.'),
      row({ name: 'Send to a friend', small: 'Coming after the beta, only to friends your grown-up says yes to', icon: '›' }, () => { closeSheet(); toast('Sharing with friends is coming after the beta'); })])),
  ];
}
// The + in the bottom bar. Everyone's own tiles are checked by a person before anyone else sees
// them; curators can also add straight from Curator tools, where their tiles go live.
function addSheet() {
  const curatorish = user && (user.role === 'curator' || user.role === 'admin');
  openSheet([h('h2', null, 'Add a tile'),
    row({ name: 'Add your own picture', small: 'Only you can see it until a grown-up checks it', icon: '+' }, () => { location.href = '/create/'; }),
    ...(curatorish ? [row({ name: 'Add in Curator tools', small: 'Pictures, videos and how-tos that go live for kids', icon: '✎' }, () => { location.href = '/curator/'; })] : []),
    row({ name: 'Save a tile you found', small: 'Search, then press Save on a tile', icon: '⌕' }, () => { closeSheet(); goTo('#search'); })]);
}
function mosaicMenu(b, page) {
  openSheet([h('h2', null, b.title),
    row({ name: 'Rename', icon: '✎' }, () => newMosaicSheet({ rename: b })),
    row({ name: 'Delete this mosaic', small: 'The tiles stay in Saved', icon: '!', red: true }, () => openSheet([
      h('h2', null, `Delete “${b.title}”?`), h('p', 'mz-sheet-note', 'The tiles stay in Saved. This can’t be undone.'),
      row({ name: 'Yes, delete it', icon: '!', red: true }, async () => {
        try { await deleteBoard(b.id); closeSheet(); toast(`Deleted ${b.title}`); if (page) goBack(); homeTab = 'for'; drawHome(); } catch (err) { toast(err.message); }
      }),
      row({ name: 'Keep it', icon: '‹' }, closeSheet)]))]);
}

// ------------------------------------------------------------------ page stack + routes
const stack = []; // { hash, el }
let pushes = 0;
function goTo(hash) { pushes++; location.hash = hash; }
function goBack() {
  if (pushes > 0) { pushes--; history.back(); } else { history.replaceState(null, '', location.pathname + location.search); route(); }
}
function closeAll() {
  if (pushes > 0) { const n = pushes; pushes = 0; history.go(-n); } else { history.replaceState(null, '', location.pathname + location.search); route(); }
}
// Videos stop when their page is covered or closed, and when screen time runs out.
const pauseVideos = (root = document) => root.querySelectorAll('video').forEach((v) => v.pause());
window.addEventListener('mosaic:lockscreen', () => pauseVideos());
function pushPage(hash, el) {
  pauseVideos(pagesEl);
  el.classList.add('mz-pg');
  pagesEl.append(el);
  stack.push({ hash, el });
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-on')));
  document.documentElement.classList.add('mz-paged');
  el.start?.();
}
function popPage() {
  const top = stack.pop();
  if (!top) return;
  pauseVideos(top.el);
  top.el.classList.remove('is-on');
  setTimeout(() => top.el.remove(), 320);
  if (!stack.length) { document.documentElement.classList.remove('mz-paged'); drawHome(); }
}
function route() {
  closeSheet();
  const hash = location.hash.length > 1 ? location.hash : '';
  if (!hash) { while (stack.length) popPage(); return; }
  if (stack.length && stack[stack.length - 1].hash === hash) return;
  const at = stack.findIndex((s) => s.hash === hash);
  if (at >= 0) { while (stack.length > at + 1) popPage(); return; }
  const el = build(hash);
  if (el) pushPage(hash, el);
  else { history.replaceState(null, '', location.pathname + location.search); while (stack.length) popPage(); }
}
window.addEventListener('hashchange', route);

function build(hash) {
  const [kind, a, b] = hash.slice(1).split('/').map(decodeURIComponent);
  if (kind === 'tile' && byId.has(a)) return tilePage(byId.get(a));
  if (kind === 'mosaic') { const m = myBoards().find((x) => x.id === a); return m ? mosaicPage(m) : null; }
  if (kind === 'board') { const cb = approvedBoards(content).find((x) => x.id === a); return cb ? curatorBoardPage(cb) : null; }
  if (kind === 'similar') return similarPage(a, b);
  if (kind === 'search') return a === 'q' ? resultsPage(b) : searchPage();
  if (kind === 'color') return resultsPage(null, `#${a}`);
  if (kind === 'canvas') return canvasPage(a && byId.has(a) ? { id: a } : a?.startsWith('c-') ? { color: `#${a.slice(2)}` } : null);
  if (kind === 'me') return mePage();
  if (kind === 'interests' && user) return interestsPage(a === 'start');
  return null;
}

function pageBar({ title, plain = true, close = false } = {}) {
  const bar = h('div', `mz-bar${plain ? ' is-plain' : ''}`);
  bar.append(btn('mz-ib', '‹', goBack, 'Back'));
  const mid = h('div', 'mz-bar-title');
  if (title) mid.append(...[].concat(title));
  bar.append(mid);
  bar.append(close ? btn('mz-ib', '✕', closeAll, 'Close') : h('span', 'mz-ib-gap'));
  return bar;
}

// ---- tile page
function tilePage(t) {
  setTitle(content, t.title);
  const pg = h('div');
  const sc = h('div', 'mz-scroll');
  const bar = pageBar({ plain: false, close: true });
  const mini = new Image(); mini.className = 'mz-mini'; mini.alt = ''; mini.src = srcOf(t);
  bar.querySelector('.mz-bar-title').append(mini);
  const hero = h('div', 'mz-hero');
  // One picture, or a carousel of pictures and a video kids swipe through.
  const media = heroMedia(t, srcOf(t));
  hero.style.background = t.palette?.[0] || '';
  hero.append(media.el);
  const cap = h('div', 'mz-cap');
  cap.append(h('h1', null, t.title));
  if (t.description) cap.append(h('p', null, t.description));
  if (t.credit && !t.steps?.length) cap.append(h('p', 'mz-credit', `Idea from ${t.credit}`));
  const chips = h('div', 'mz-chips');
  const topic = h('a', 'mz-chip', t.category); topic.href = `#search/q/${encodeURIComponent(t.category)}`;
  chips.append(topic);
  for (const cb of curatorBoardsOf(content, t.id).filter((x) => x.visible !== false)) {
    const c = h('a', 'mz-chip', `From “${cb.title}”`); c.href = `#board/${encodeURIComponent(cb.id)}`; chips.append(c);
  }
  if (/^https?:\/\//i.test(t.link || '') || t.linkSite) chips.append(linkChip(t));
  cap.append(chips);
  const rel = shown(relatedTiles(content, pins, t));
  const picks = rel.filter((p) => isPick(t, p)).map((p) => p.id);
  const sub = h('h2', 'mz-sub', 'More like this');
  sub.append(h('small', null, picks.length ? `${picks.length} picked by a curator, then ${plural(rel.length - picks.length, 'close match', 'close matches')}` : plural(rel.length, 'close match', 'close matches')));
  sc.append(hero, cap);
  const how = stepsBlock(t);
  if (how) sc.append(how);
  if (rel.length) sc.append(sub, grid(rel, { picks }));
  sc.append(endCard(rel.length ? 'That’s all the tiles like this one' : 'Nothing like this one yet', 'Want to wander around it?', ['Open the canvas', () => goTo(`#canvas/${t.id}`)]));
  const up = btn('mz-ib mz-up', '↑', () => sc.scrollTo({ top: 0, behavior: 'smooth' }), 'Back to the top');
  sc.addEventListener('scroll', () => {
    const past = sc.scrollTop > hero.offsetHeight * 0.7;
    bar.classList.toggle('is-solid', past); mini.classList.toggle('is-on', past); up.classList.toggle('is-on', past);
  }, { passive: true });
  const pill = h('div', 'mz-pill');
  const save = btn('mz-pb mz-pb-pri', '', () => saveSheet(t, paintSave));
  const paintSave = () => { save.textContent = isSaved(t.id) ? '✓ Saved' : 'Save'; };
  paintSave();
  pill.append(btn('mz-pb', 'Canvas', () => goTo(`#canvas/${t.id}`)), save, btn('mz-pb', '•••', () => tileMenu(t), 'More'));
  pg.append(sc, bar, up, pill);
  return pg;
}
// A tile's link to another website. The address comes from the server when tapped:
// for a kid, a site that isn't on the admin's allowed list needs a parent's PIN first,
// and the parent sees every link opened in the kid's activity.
function linkChip(t) {
  const site = t.linkSite || t.link.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
  const locked = !t.link && isKid;
  const b = btn('mz-chip', `${locked ? '🔒 ' : ''}${site} ↗`, () => {
    if (!locked) return openLink(t, '');
    import('../screen-time.js').then(({ askParentPin }) => askParentPin({
      title: `Open ${site}?`,
      sub: `This leaves Mosaic and opens ${site} in a new tab. A grown-up needs to say yes with their PIN.`,
      go: 'Open',
      onPin: (pin) => openLink(t, pin),
    }));
  }, locked ? `Open ${site}: a grown-up enters their PIN first` : `Open ${site} in a new tab`);
  return b;
}
async function openLink(t, pin) {
  // Open the tab during the tap (phones block tabs opened later), then send it on.
  const w = window.open('', '_blank');
  try {
    const r = await api(`/api/tiles/${encodeURIComponent(t.id)}/link`, { method: 'POST', body: pin ? { pin } : {} });
    if (w) { w.opener = null; w.location.href = r.url; } else location.href = r.url;
    if (pin) toast(`Opened ${r.site}. Your grown-up can see this in your activity.`);
  } catch (err) {
    w?.close();
    if (pin) throw err;
    toast(err.message);
  }
}

function tileMenu(t) {
  const parentish = canParent(user);
  openSheet([
    row({ name: 'See the canvas around this', icon: '▦' }, () => { closeSheet(); goTo(`#canvas/${t.id}`); }),
    ...(parentish ? [row({ name: 'Hide from my kids', small: 'Pick which of your kids won’t see it', icon: '⊘' }, () => hideFromKidsSheet(t))] : []),
    row({ name: 'Show me fewer like this', small: 'Hides this tile for you', icon: '−' }, () => { hideTile(t.id); closeSheet(); toast('Got it. You won’t see that one again.'); goBack(); }),
    row({ name: 'Something feels wrong', small: 'Hides it and tells the grown-ups who run Mosaic', icon: '!', red: true }, async () => {
      hideTile(t.id); closeSheet();
      try { await api('/api/feedback', { method: 'POST', body: { message: `Something feels wrong with the tile “${t.title}” (${t.id}).`, page: `/homefeed/#tile/${t.id}` } }); } catch { /* still hidden here */ }
      toast('Hidden. A grown-up will take a look.'); goBack();
    }),
  ]);
}

// A parent hides one tile from some of their kids. The server stops sending it to them;
// it comes back from My family > What they see.
async function hideFromKidsSheet(t) {
  let kids;
  try { kids = (await api(`/api/family/hide-tile/${encodeURIComponent(t.id)}`)).kids; } catch (err) { closeSheet(); toast(err.message); return; }
  if (!kids.length) { closeSheet(); toast('Add a kid account on My family first.'); return; }
  const pick = new Set(kids.filter((k) => k.hidden).map((k) => k.id));
  const draw = () => {
    const done = btn('mz-btn mz-sheet-go', 'Done', async () => {
      try {
        const r = await api(`/api/family/hide-tile/${encodeURIComponent(t.id)}`, { method: 'POST', body: { kids: [...pick] } });
        closeSheet();
        const n = r.kids.filter((k) => k.hidden).length;
        toast(n ? `Hidden from ${n === r.kids.length && n > 1 ? 'all your kids' : r.kids.filter((k) => k.hidden).map((k) => k.displayName).join(' and ')}.` : 'Your kids can see it.', { thumb: srcOf(t) });
      } catch (err) { toast(err.message); }
    });
    sheet.replaceChildren(
      h('h2', null, 'Hide from'),
      ...kids.map((k) => row({ name: k.displayName, small: pick.has(k.id) ? 'Won’t see this tile' : 'Can see this tile', icon: k.displayName[0].toUpperCase(), right: pick.has(k.id) ? '✓' : '+', on: pick.has(k.id) }, () => {
        if (pick.has(k.id)) pick.delete(k.id); else pick.add(k.id);
        draw();
      })),
      done,
    );
  };
  draw();
}

// ---- mosaic pages
function mosaicPage(b) {
  setTitle(content, b.title);
  const pg = h('div'); const sc = h('div', 'mz-scroll');
  sc.append(pageBar(), ...mosaicBody(b, { page: true }));
  const pill = h('div', 'mz-pill'); pill.append(...mosaicTools(b));
  pg.append(sc, pill);
  return pg;
}
function curatorBoardPage(cb) {
  setTitle(content, cb.title);
  const tiles = tilesOf(cb.pins || []);
  const pg = h('div'); const sc = h('div', 'mz-scroll');
  const head = h('div', 'mz-head');
  head.append(h('h1', null, cb.title), h('p', null, `${plural(tiles.length, 'tile')}${cb.owner ? ` · picked by ${cb.owner}` : ' · picked by the curators'}`));
  sc.append(pageBar(), head, grid(tiles), endCard('Want more like these?', 'Similar finds tiles that suit this whole set.', ['See similar', () => goTo(`#similar/board/${cb.id}`)]));
  const pill = h('div', 'mz-pill');
  pill.append(btn('mz-pb', 'Canvas', () => tiles[0] && goTo(`#canvas/${tiles[0].id}`)), btn('mz-pb mz-pb-pri', 'Similar', () => goTo(`#similar/board/${cb.id}`)));
  pg.append(sc, pill);
  return pg;
}
function similarPage(kind, id) {
  const set = kind === 'mosaic' ? myBoards().find((x) => x.id === id) : approvedBoards(content).find((x) => x.id === id);
  if (!set) return null;
  const ids = set.pins || [];
  const list = shown(similarToSet(content, pins, ids));
  const sw = new Image(); sw.className = 'mz-sw-img'; sw.alt = '';
  if (byId.get(ids[0])) sw.src = srcOf(byId.get(ids[0]));
  const pg = h('div'); const sc = h('div', 'mz-scroll');
  sc.append(pageBar({ title: ['Similar to', sw, set.title] }));
  sc.append(list.length ? grid(list, { loading: true }) : endCard('Nothing similar yet', 'New tiles show up here as the curators add them.'));
  if (list.length) sc.append(endCard('That’s all for now', 'New tiles show up here as the curators add them.'));
  pg.append(sc);
  return pg;
}

// ---- search
function searchPage() {
  setTitle(content, 'Search');
  const pg = h('div'); const sc = h('div', 'mz-scroll');
  const body = h('div', 'mz-search');
  const form = h('form', 'mz-sbar');
  form.innerHTML = '<span aria-hidden="true">⌕</span><input id="mz-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="Search tiles" aria-label="Search tiles">';
  const input = form.querySelector('input');
  const closeBtn = btn('mz-ib', '✕', goBack, 'Close search');
  const barWrap = h('div', 'mz-sbar-wrap'); barWrap.append(form, closeBtn);
  const cats = [...new Set(pins.map((p) => p.category))].slice(0, 12);
  const boards = approvedBoards(content).filter((b) => (b.pins || []).length).slice(0, 5);
  const idle = () => {
    const nodes = [h('h1', null, 'Find your next idea')];
    if (boards.length) {
      nodes.push(h('h2', 'mz-lbl', 'Picked by the curators'));
      for (const b of boards) {
        const first = byId.get(b.pins[0]);
        nodes.push(row({ name: b.title, small: plural(tilesOf(b.pins).length, 'tile'), thumb: first && srcOf(first) }, () => goTo(`#board/${encodeURIComponent(b.id)}`)));
      }
    }
    nodes.push(h('h2', 'mz-lbl', 'Topics'));
    const chips = h('div', 'mz-chips');
    for (const c of cats) { const a = h('a', 'mz-chip', c); a.href = `#search/q/${encodeURIComponent(c)}`; chips.append(a); }
    nodes.push(chips, h('h2', 'mz-lbl', 'Search by colour'));
    const sws = h('div', 'mz-swatches');
    for (const [name, c] of COLORS) { const a = h('a', 'mz-swatch'); a.href = `#color/${c.slice(1)}`; a.style.background = c; a.setAttribute('aria-label', `${name} tiles`); sws.append(a); }
    nodes.push(sws);
    body.replaceChildren(...nodes);
  };
  input.addEventListener('input', () => {
    const q = input.value.trim();
    if (!q) return idle();
    const ql = q.toLowerCase();
    const hits = [...new Set([...cats.filter((c) => c.toLowerCase().includes(ql)), ...searchTiles(content, pins, q).slice(0, 6).map((p) => p.title)])].slice(0, 7);
    const nodes = [h('h2', 'mz-lbl', 'Suggestions')];
    for (const s of hits) nodes.push(row({ name: s, icon: '⌕' }, () => goTo(`#search/q/${encodeURIComponent(s)}`)));
    if (!hits.length) nodes.push(h('p', 'mz-sheet-note', `Press search to look for “${q}”.`));
    body.replaceChildren(...nodes);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (isEggWord(q)) { location.href = '/egg/'; return; } // River's secret game
    if (q) goTo(`#search/q/${encodeURIComponent(q)}`);
  });
  idle();
  sc.append(body);
  pg.append(sc, barWrap);
  pg.start = () => setTimeout(() => input.focus({ preventScroll: true }), 350);
  return pg;
}
function resultsPage(q, color) {
  if (isEggWord(q)) { location.replace('/egg/'); return h('div'); } // a typed #search/q/<secret word>
  setTitle(content, q || 'Colour');
  const list = shown(color ? tilesInColor(pins, color) : searchTiles(content, pins, q));
  let title = [`“${q}”`];
  if (color) { const dot = h('span', 'mz-dot'); dot.style.background = color; title = [dot, 'Tiles in this colour']; }
  const pg = h('div'); const sc = h('div', 'mz-scroll');
  sc.append(pageBar({ title }));
  if (!list.length) sc.append(endCard('No tiles for that yet', 'Try another word, or a topic like crafts, animals or baking. The curators add new tiles every week.', ['Search again', goBack]));
  else sc.append(grid(list, { loading: true }), endCard(`That’s all ${plural(list.length, 'tile')}`, 'Only tiles a grown-up has checked show up here.'));
  pg.append(sc);
  return pg;
}

// ---- canvas
function canvasPage(focus) {
  if (!pins.length) return null;
  setTitle(content, 'Canvas');
  // Leaving must always work, even in a Home Screen app with no browser back button: if
  // going back in history doesn't take the canvas away, close every page instead.
  const leave = () => {
    const was = location.hash;
    goBack();
    setTimeout(() => { if (location.hash === was && cv.isConnected) { pushes = 0; history.replaceState(null, '', location.pathname + location.search); route(); } }, 450);
  };
  const cv = makeCanvas({ content, pins: shown(pins), srcOf, focus, onOpen: (t) => goTo(`#tile/${t.id}`), onBack: leave });
  return cv;
}

// ---- me
function mePage() {
  setTitle(content, 'Me');
  const pg = h('div'); const sc = h('div', 'mz-scroll');
  const box = h('div', 'mz-me');
  const name = user?.displayName || user?.username || 'You';
  const top = h('div', 'mz-me-head');
  const av = h('div', 'mz-av', name[0].toUpperCase());
  const who = h('div');
  // Tapping your name opens the account list, like a phone app's account switcher.
  const nameEl = user ? h('button', 'mz-me-name', null) : h('b', null, name);
  if (user) {
    nameEl.type = 'button';
    nameEl.setAttribute('data-switch-account', '');
    nameEl.setAttribute('aria-label', `${name}. Switch account`);
    nameEl.append(h('b', null, name), h('i', 'mz-me-caret', '▾'));
  }
  who.append(nameEl, h('span', null, isKid ? 'Kid account · set up by your grown-up' : user?.role === 'parent' ? 'Parent account' : user?.role === 'admin' ? 'Runs this Mosaic' : user?.alsoParent ? 'Curator and parent' : 'Curator'));
  top.append(av, who);
  box.append(top);
  if (isKid) {
    const time = h('div', 'mz-time');
    time.append(h('b', null, 'Checking your time…'));
    box.append(time);
    import('../screen-time.js').then(({ screenTimeStatus }) => {
      const s = screenTimeStatus();
      if (!s || !s.limitMin) { time.remove(); return; }
      const left = Math.max(0, Math.ceil(s.remainingMs / 60e3));
      const bar = h('div', 'mz-time-bar'); bar.style.setProperty('--f', `${Math.min(100, (left / s.limitMin) * 100)}%`);
      time.replaceChildren(h('b', null, `${plural(left, 'minute')} left`), bar, h('span', null, `Your grown-up set ${s.limitMin >= 60 ? `${s.limitMin / 60} hour${s.limitMin === 60 ? '' : 's'}` : `${s.limitMin} minutes`} at a time. Tap the timer to see more.`));
    }).catch(() => time.remove());
  }
  const list = myBoards();
  const firstThumb = (b) => { const p = byId.get(b?.pins?.[0]); return p && srcOf(p); };
  if (!user) {
    box.append(row({ name: 'Log in', small: 'To save tiles and make mosaics', icon: '→' }, () => { location.href = '/'; }));
    sc.append(pageBar({ title: 'Me' }), box);
    pg.append(sc);
    return pg;
  }
  if (isKid) box.append(row({ name: 'My room', small: 'Your little 3D room with your mosaics on the walls', icon: '⌂' }, () => { location.href = '/room/'; }));
  box.append(
    row({ name: 'My mosaics', small: plural(list.length, 'mosaic'), thumb: firstThumb(list[0]) }, () => mosaicsSheet()),
    row({ name: 'Saved', small: plural(tilesOf(user?.saved || []).length, 'tile'), icon: '♡' }, () => { homeTab = 'saved'; closeAll(); }),
    row({ name: 'My interests', small: myInterests().join(', ') || 'Pick topics to see first on For you', icon: '★' }, () => goTo('#interests')),
    row({ name: 'Tiles I added', small: 'Including ones waiting for a grown-up to check', icon: '+' }, () => { location.href = '/create/'; }),
  );
  // Grown-up places: the same list, order and words as the circle menu on their pages.
  const places = placesFor(user).filter((p) => p.key !== 'home');
  if (places.length) {
    box.append(h('h2', 'mz-lbl', 'Grown-up places'));
    for (const p of places) {
      const r = row({ name: p.label, small: p.sub }, () => { location.href = p.href; });
      r.querySelector('.mz-row-th').innerHTML = placeIcon(p.key);
      box.append(r);
    }
  }
  const fb = row({ name: 'Tell us what you think', icon: '✉' }, () => {}); fb.setAttribute('data-feedback', '');
  const out = row({ name: 'Log out', icon: '→' }, () => {}); out.setAttribute('data-logout', '');
  const swap = row({ name: 'Switch account', small: isKid ? 'A grown-up’s PIN is needed' : 'Hand Mosaic to your kid, or use another login', icon: '⇄' }, () => {}); swap.setAttribute('data-switch-account', '');
  box.append(row({ name: 'Help', small: 'How Mosaic works', icon: '?' }, () => { location.href = '/guide/'; }), fb, swap, out);
  if (isKid) box.append(h('p', 'mz-sheet-note', 'Your grown-up looks after your password and your time limit.'));
  sc.append(pageBar({ title: 'Me' }), box);
  pg.append(sc);
  return pg;
}

// ------------------------------------------------------------------ sheets + toast
const sheet = app.querySelector('.mz-sheet');
const dim = app.querySelector('.mz-dim');
function openSheet(nodes) {
  sheet.replaceChildren(...nodes);
  sheet.classList.add('is-on'); dim.classList.add('is-on');
  sheet.querySelector('input, button')?.focus({ preventScroll: true });
}
function closeSheet() { sheet.classList.remove('is-on'); dim.classList.remove('is-on'); }
dim.addEventListener('click', closeSheet);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (sheet.classList.contains('is-on')) closeSheet(); else if (stack.length) goBack(); } });

function row({ name, small, icon, thumb, right, red, on }, fn) {
  const r = btn(`mz-row${red ? ' is-red' : ''}`, null, fn);
  const th = h('span', 'mz-row-th');
  if (thumb) { const im = new Image(); im.alt = ''; im.src = thumb; th.append(im); } else if (icon) th.textContent = icon;
  const nm = h('span', 'mz-row-nm', name);
  if (small) nm.append(h('small', null, small));
  r.append(th, nm);
  if (right) r.append(h('span', `mz-row-r${on ? ' is-on' : ''}`, right));
  return r;
}

const toastEl = app.querySelector('.mz-toast');
let toastT = 0;
function toast(text, { thumb, action, onAction, ms = 3000 } = {}) {
  const nodes = [];
  if (thumb) { const im = new Image(); im.alt = ''; im.src = thumb; nodes.push(im); }
  nodes.push(h('span', null, text));
  if (action) nodes.push(btn(null, action, () => { toastEl.classList.remove('is-on'); onAction(); }));
  toastEl.replaceChildren(...nodes);
  toastEl.classList.add('is-on');
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove('is-on'), action ? Math.max(ms, 5000) : ms);
}

function saveSheet(t, repaint) {
  const draw = () => {
    const saved = isSaved(t.id);
    const nodes = [h('h2', null, 'Save to'),
      row({ name: 'Saved', small: 'All your saved tiles', icon: '♡', right: saved ? '✓' : '+', on: saved }, () => {
        if (!saved) {
          toggleSave(t.id, () => { repaint(); draw(); });
          repaint(); closeSheet(); toast('Saved', { thumb: srcOf(t), action: 'View', onAction: () => { homeTab = 'saved'; closeAll(); } });
        } else unsave(t, () => { repaint(); draw(); });
      }),
      ...myBoards().map((b) => {
        const on = b.pins.includes(t.id);
        return row({ name: b.title, small: plural(b.count ?? b.pins.length, 'tile'), thumb: byId.get(b.pins[0]) && srcOf(byId.get(b.pins[0])), right: on ? '✓' : '+', on }, async () => {
          try {
            const r = await api(`/api/my/boards/${b.id}/tiles`, { method: 'POST', body: { pinId: t.id } });
            await loadBoards(true);
            if (user && r.saved) user.saved = r.saved;
            repaint();
            if (r.board.pins.includes(t.id)) { closeSheet(); toast(`Saved to ${b.title}`, { thumb: srcOf(t), action: 'View', onAction: () => goTo(`#mosaic/${b.id}`) }); } else { toast(`Taken off ${b.title}`); draw(); }
          } catch (err) { toast(err.message); }
        });
      }),
      row({ name: 'New mosaic', small: 'Give it a name', icon: '+' }, () => newMosaicSheet({ pin: t, after: repaint })),
    ];
    openSheet(nodes);
  };
  draw();
}

// Unsaving takes the tile off every mosaic too, so offer Undo.
function unsave(t, repaint) {
  toggleSave(t.id, repaint, (r) => {
    if (r.saved) return;
    const from = r.removedFrom || [];
    if (from.length) dropTile(t.id);
    repaint();
    const where = from.length === 1 ? ` and from ${from[0].title}` : from.length > 1 ? ` and from ${from.length} mosaics` : '';
    toast(`Removed from Saved${where}`, {
      action: 'Undo',
      onAction: async () => {
        try {
          if (from.length) { let saved = null; for (const b of from) saved = (await addToBoard(b.id, t.id)).saved; if (user && saved) user.saved = saved; }
          else toggleSave(t.id, repaint);
          repaint(); toast('Put back!');
        } catch (err) { toast(err.message); }
      },
    });
  });
  repaint();
}

function newMosaicSheet({ pin, after, rename } = {}) {
  const form = h('form', 'mz-newform');
  form.innerHTML = `<input class="field" name="title" maxlength="60" required placeholder="Like “Slime ideas”" aria-label="Mosaic name"><button class="mz-btn" type="submit">${rename ? 'Rename' : 'Make it'}</button>`;
  const msg = h('p', 'mz-sheet-note');
  if (rename) form.title.value = rename.title;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = form.title.value.trim();
    if (!title) return;
    try {
      if (rename) { await renameBoard(rename.id, title); await loadBoards(true); closeSheet(); toast(`Renamed to ${title}`); drawHome(); if (stack.length) closeAll(); return; }
      const r = await api('/api/my/boards', { method: 'POST', body: { title, ...(pin ? { pinId: pin.id } : {}) } });
      await loadBoards(true);
      if (user && r.saved) user.saved = r.saved;
      after?.();
      closeSheet();
      toast(pin ? `Made ${r.board.title} and saved this tile to it` : `Made ${r.board.title}`, { action: 'View', onAction: () => goTo(`#mosaic/${r.board.id}`) });
      if (!stack.length) drawHome();
    } catch (err) { msg.textContent = err.message; }
  });
  openSheet([h('h2', null, rename ? 'Rename mosaic' : 'New mosaic'), form, msg, h('p', 'mz-sheet-note', 'Only you and your grown-up can see your mosaics.')]);
}

function mosaicsSheet() {
  const list = myBoards();
  openSheet([h('h2', null, 'Your mosaics'),
    ...list.map((b) => row({ name: b.title, small: `${plural(b.count ?? b.pins.length, 'tile')} · only you and your grown-up`, thumb: byId.get(b.pins[0]) && srcOf(byId.get(b.pins[0])), right: '›' }, () => goTo(`#mosaic/${b.id}`))),
    row({ name: 'Saved', small: plural(tilesOf(user?.saved || []).length, 'tile'), icon: '♡', right: '›' }, () => { closeSheet(); homeTab = 'saved'; closeAll(); drawHome(); }),
    row({ name: 'New mosaic', small: 'Give it a name', icon: '+' }, () => newMosaicSheet())]);
}

// ------------------------------------------------------------------ start
// Old addresses from other pages still land in the right place.
const oldQ = params.get('q') || params.get('category');
const oldBoard = params.get('board');
if (oldQ || oldBoard) {
  history.replaceState(null, '', location.pathname);
  location.hash = oldBoard ? `#board/${encodeURIComponent(oldBoard)}` : `#search/q/${encodeURIComponent(oldQ)}`;
} else if (params.has('saved') || params.has('myboard')) history.replaceState(null, '', location.pathname + location.hash);
drawHome();
// The first time a kid opens Home, they pick what they like (they can skip).
if (isKid && !user.interestsChosen && !location.hash && pins.length) { history.replaceState(null, '', `${location.pathname}${location.search}#interests/start`); }
route();
