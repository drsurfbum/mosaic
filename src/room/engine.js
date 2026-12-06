// The 3D room: a small diorama with the kid's boards on two walls, furniture they've earned,
// and their chibi character. Built only from soft rounded boxes so it stays light on tablets.
import * as THREE from 'three';
import { drawTileArt, roundRectPath } from './tile-art.js';
import { FURNITURE, ROOM_SIZES, WALLS, FLOORS, ORIGIN, wallSlots } from './catalog.js';
import { rbox, mat, mesh, canvasTexture, buildAvatar, buildFurniture } from './models.js';

const WALL_H = 4.2;
const CELL = 0.5;
const BOARD_W = 1.7;
const BOARD_H = 1.3;
const BOARD_Y = 2.6;
export const MAX_WALL_BOARDS = wallSlots(ROOM_SIZES.length - 1).length;
export const slotsForSize = (size) => wallSlots(size).length;
const FRAME_COLORS = ['#ffb3c1', '#9fd8b8', '#ffd28a', '#a9c8ff', '#c9b4ff'];

const lerp = (a, b, t) => a + (b - a) * t;
function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
// The back-left corner stays put when the room grows, so floor squares never move.
const cellCenter = (i) => ORIGIN + (i + 0.5) * CELL;
const toCell = (v) => Math.floor((v - ORIGIN) / CELL);

// ---------- textures
const plankTexture = (tones, repeat) => canvasTexture(512, 512, (c, w, h) => {
  const rows = 10;
  for (let r = 0; r < rows; r++) {
    const y = (r * h) / rows;
    let x = r % 2 ? -90 : 0;
    let k = r;
    while (x < w) {
      const len = 200 + ((r * 37 + k * 53) % 120);
      c.fillStyle = tones[(k + r) % tones.length];
      c.fillRect(x, y, len, h / rows);
      c.fillStyle = 'rgba(150,95,50,0.18)';
      c.fillRect(x + len - 3, y, 3, h / rows);
      x += len;
      k++;
    }
    c.fillStyle = 'rgba(150,95,50,0.22)';
    c.fillRect(0, y, w, 3);
  }
}, repeat);
const dotsTexture = (rx, ry, look) => canvasTexture(128, 128, (c, w, h) => {
  c.fillStyle = look.paper;
  c.fillRect(0, 0, w, h);
  c.fillStyle = look.dot;
  for (const [x, y] of [[32, 32], [96, 96]]) { c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.fill(); }
}, [rx, ry]);
const ringTexture = () => canvasTexture(256, 256, (c, w, h) => {
  c.strokeStyle = '#6246ea';
  c.lineWidth = 14;
  c.setLineDash([26, 16]);
  roundRectPath(c, 10, 10, w - 20, h - 20, 40);
  c.stroke();
  c.fillStyle = 'rgba(98,70,234,0.12)';
  c.fill();
});

function boardTexture(board, onReady) {
  const W = 640;
  const H = Math.round((W * BOARD_H) / BOARD_W);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const tiles = (board.tiles || []).slice(0, 6);
  const imgs = new Map();

  function cover(img, x, y, w, h) {
    const s = Math.max(w / img.width, h / img.height);
    const sw = w / s;
    const sh = h / s;
    c.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
  }
  function draw() {
    c.fillStyle = '#fffaf2';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#3b2f63';
    c.font = '800 46px "Plus Jakarta Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let title = board.title || 'My board';
    while (c.measureText(title).width > W - 60 && title.length > 3) title = title.slice(0, -2) + '…';
    c.fillText(title, W / 2, 50);
    if (!tiles.length) {
      c.strokeStyle = '#c9b4ff';
      c.lineWidth = 6;
      c.setLineDash([18, 14]);
      roundRectPath(c, 40, 100, W - 80, H - 130, 28);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = '#8a7bb5';
      c.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
      c.fillText('Save tiles here!', W / 2, H / 2 + 30);
      tex.needsUpdate = true;
      return;
    }
    const n = tiles.length;
    const cols = n <= 2 ? n : n <= 4 ? 2 : 3;
    const rows = Math.ceil(n / cols);
    const x0 = 30; const y0 = 96; const gap = 22;
    const cw = (W - x0 * 2 - gap * (cols - 1)) / cols;
    const ch = (H - y0 - 22 - gap * (rows - 1)) / rows;
    tiles.forEach((t, k) => {
      const col = k % cols;
      const row = Math.floor(k / cols);
      const x = x0 + col * (cw + gap);
      const y = y0 + row * (ch + gap);
      const tilt = ((k * 37) % 7 - 3) * 0.012;
      c.save();
      c.translate(x + cw / 2, y + ch / 2);
      c.rotate(tilt);
      c.shadowColor = 'rgba(60,40,90,0.25)';
      c.shadowBlur = 10;
      c.shadowOffsetY = 4;
      c.fillStyle = '#ffffff';
      roundRectPath(c, -cw / 2, -ch / 2, cw, ch, 14);
      c.fill();
      c.shadowColor = 'transparent';
      const p = 8;
      c.save();
      roundRectPath(c, -cw / 2 + p, -ch / 2 + p, cw - p * 2, ch - p * 2, 9);
      c.clip();
      const img = imgs.get(t.id);
      if (img) cover(img, -cw / 2 + p, -ch / 2 + p, cw - p * 2, ch - p * 2);
      else drawTileArt(c, -cw / 2 + p, -ch / 2 + p, cw - p * 2, ch - p * 2, t);
      c.restore();
      c.restore();
    });
    tex.needsUpdate = true;
    onReady?.();
  }
  for (const t of tiles) {
    if (!t.src) continue;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { imgs.set(t.id, img); draw(); };
    img.src = t.src;
  }
  draw();
  if (document.fonts?.ready) document.fonts.ready.then(draw);
  return tex;
}

// ---------- engine
// The new character's arm bones sit where the old blocky shoulders were (x = 0.378), which is outside
// its slim shoulders, so a sideways arm move (wave, hop) would stretch the shirt. Turning the bone
// about a point further in (x = inX) is the same as turning it about its own spot and then sliding
// the bone, so this moves the bone instead of changing avatar-soft.js.
const _rest = new THREE.Vector3();
const _off = new THREE.Vector3();
function pivotAt(bone, inX) {
  const rest = bone.userData.rest || (bone.userData.rest = bone.position.clone());
  const side = Math.sign(rest.x);
  _off.set(rest.x - side * inX, 0, 0); // from the inner pivot to the bone's rest spot
  _rest.copy(_off).applyEuler(bone.rotation).sub(_off); // how far that spot moves when turned
  bone.position.copy(rest).add(_rest);
}

export function createRoomEngine(canvas, opts = {}) {
  const on = opts.on || {};
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 120);

  scene.add(new THREE.HemisphereLight('#fff7f0', '#cbb8ff', 1.9));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.1);
  sun.position.set(5, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -6; sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 6; sun.shadow.camera.bottom = -6;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  sun.target.position.set(0, 0, 0);
  scene.add(sun.target);

  // room shell: rebuilt when the room grows or gets new walls or floor
  const room = new THREE.Group(); // shell + boards
  scene.add(room);
  const shell = new THREE.Group();
  room.add(shell);
  let size = 0;
  let RW = 7; let RD = 7; let NX = 14; let NZ = 14;
  let slots = wallSlots(0);
  let floor = null;
  const look = { wall: WALLS[0].id, floor: FLOORS[0].id };
  const center = new THREE.Vector3();
  function buildShell() {
    for (const o of [...shell.children]) {
      shell.remove(o);
      if (o.material?.map) o.material.map.dispose();
    }
    const W = WALLS.find((x) => x.id === look.wall) || WALLS[0];
    const F = FLOORS.find((x) => x.id === look.floor) || FLOORS[0];
    const cx = ORIGIN + RW / 2; const cz = ORIGIN + RD / 2;
    center.set(cx, 0, cz);
    shell.add(mesh(rbox(RW + 0.6, 0.5, RD + 0.6, 0.2, 3), mat('#d8c6ff'), cx, -0.25, cz, { cast: false, receive: true }));
    floor = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), new THREE.MeshLambertMaterial({ map: plankTexture(F.tones, [RW / 7, RD / 7]) }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0.003, cz);
    floor.receiveShadow = true;
    shell.add(floor);
    const wallMat = mat('#fff1e4');
    shell.add(mesh(rbox(RW + 0.6, WALL_H, 0.3, 0.12), wallMat, cx, WALL_H / 2, ORIGIN - 0.15, { receive: true }));
    shell.add(mesh(rbox(0.3, WALL_H, RD + 0.3, 0.12), wallMat, ORIGIN - 0.15, WALL_H / 2, cz + 0.15, { receive: true }));
    const upperH = WALL_H - 1.42;
    const backPaper = new THREE.Mesh(new THREE.PlaneGeometry(RW, upperH), new THREE.MeshLambertMaterial({ map: dotsTexture((10 * RW) / 7, 4, W) }));
    backPaper.position.set(cx, 1.42 + upperH / 2, ORIGIN + 0.004);
    backPaper.receiveShadow = true;
    shell.add(backPaper);
    const leftPaper = new THREE.Mesh(new THREE.PlaneGeometry(RD, upperH), new THREE.MeshLambertMaterial({ map: dotsTexture((10 * RD) / 7, 4, W) }));
    leftPaper.rotation.y = Math.PI / 2;
    leftPaper.position.set(ORIGIN + 0.004, 1.42 + upperH / 2, cz);
    leftPaper.receiveShadow = true;
    shell.add(leftPaper);
    shell.add(mesh(rbox(RW, 1.36, 0.06, 0.02), mat(W.low), cx, 0.68, ORIGIN + 0.03, { cast: false, receive: true }));
    shell.add(mesh(rbox(0.06, 1.36, RD, 0.02), mat(W.low), ORIGIN + 0.03, 0.68, cz, { cast: false, receive: true }));
    shell.add(mesh(rbox(RW, 0.1, 0.12, 0.04), mat(W.rail), cx, 1.38, ORIGIN + 0.06, { receive: true }));
    shell.add(mesh(rbox(0.12, 0.1, RD, 0.04), mat(W.rail), ORIGIN + 0.06, 1.38, cz, { receive: true }));
    shell.add(mesh(rbox(RW, 0.14, 0.1, 0.04), mat('#ffffff'), cx, 0.07, ORIGIN + 0.05, { cast: false, receive: true }));
    shell.add(mesh(rbox(0.1, 0.14, RD, 0.04), mat('#ffffff'), ORIGIN + 0.05, 0.07, cz, { cast: false, receive: true }));
    // light and shadows cover the whole room
    const r = Math.max(RW, RD) / 2 + 2;
    sun.position.set(cx + 5, 10, cz + 6);
    sun.target.position.copy(center);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r });
    sun.shadow.camera.updateProjectionMatrix();
  }

  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.visible = false;
  scene.add(ring);

  const tapDot = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.2, 24), new THREE.MeshBasicMaterial({ color: '#6246ea', transparent: true, opacity: 0, depthWrite: false }));
  tapDot.rotation.x = -Math.PI / 2;
  tapDot.position.y = 0.05;
  scene.add(tapDot);
  let tapDotT = 0;

  // first-time "tap here to move it" hint: a glowing spot on the floor plus a label above it
  const glowTex = canvasTexture(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(200,180,255,0.75)');
    g.addColorStop(1, 'rgba(140,110,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  const hint = new THREE.Group();
  const hintGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  hintGlow.rotation.x = -Math.PI / 2;
  const hintRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.48, 40), new THREE.MeshBasicMaterial({ color: '#7a5cff', transparent: true, opacity: 0.9, depthWrite: false }));
  hintRing.rotation.x = -Math.PI / 2;
  hintRing.position.y = 0.01;
  hint.add(hintGlow, hintRing);
  hint.position.y = 0.07;
  hint.visible = false;
  scene.add(hint);
  const hintEl = opts.hintEl || null;
  let hintCand = null;

  // ---------- boards
  let boards = [];
  const boardGroups = [];
  let allBoards = [];
  function setBoards(list) {
    allBoards = list;
    boards = list.slice(0, slots.length);
    for (const g of boardGroups.splice(0)) {
      room.remove(g);
      g.traverse((o) => { if (o.material?.map && o.userData.ownTex) o.material.map.dispose(); });
    }
    boards.forEach((b, i) => {
      const slot = slots[i];
      const g = new THREE.Group();
      g.add(mesh(rbox(BOARD_W + 0.2, BOARD_H + 0.2, 0.12, 0.07), mat(FRAME_COLORS[i % FRAME_COLORS.length]), 0, 0, 0.06));
      const face = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, BOARD_H), new THREE.MeshLambertMaterial({ map: boardTexture(b) }));
      face.position.z = 0.125;
      face.userData.ownTex = true;
      g.add(face);
      for (const s of [-1, 1]) g.add(mesh(rbox(0.1, 0.1, 0.07, 0.04), mat('#ff6f91'), s * (BOARD_W / 2 - 0.05), BOARD_H / 2 - 0.02, 0.15));
      g.position.set(slot.x, BOARD_Y, slot.z);
      if (slot.wall === 'left') g.rotation.y = Math.PI / 2;
      g.traverse((o) => { o.userData.board = i; });
      room.add(g);
      boardGroups.push(g);
    });
  }
  function slotInfo(i) {
    const s = slots[i];
    const normal = s.wall === 'back' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const tangent = s.wall === 'back' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const center = new THREE.Vector3(s.x, BOARD_Y, s.z);
    const stand = center.clone().setY(0).addScaledVector(normal, 1.2).addScaledVector(tangent, s.side * 1.35);
    return { normal, tangent, center, stand };
  }

  // ---------- furniture + walkable grid
  let placements = [];
  const furnGroups = new Map(); // index -> group
  let mode = 'play';
  let selected = -1;

  function footprint(p) {
    const f = FURNITURE[p.id];
    const [w, d] = p.rot % 2 ? [f.fp[1], f.fp[0]] : f.fp;
    return { w, d };
  }
  function centerOf(p) {
    const { w, d } = footprint(p);
    return new THREE.Vector3(ORIGIN + (p.i + w / 2) * CELL, 0, ORIGIN + (p.j + d / 2) * CELL);
  }
  function fits(p, ignore = -1) {
    const { w, d } = footprint(p);
    if (p.i < 0 || p.j < 0 || p.i + w > NX || p.j + d > NZ) return false;
    const walk = !!FURNITURE[p.id].walk;
    return placements.every((q, k) => {
      if (k === ignore || !!FURNITURE[q.id].walk !== walk) return true;
      const b = footprint(q);
      return p.i + w <= q.i || q.i + b.w <= p.i || p.j + d <= q.j || q.j + b.d <= p.j;
    });
  }
  function blockedGrid() {
    const g = new Uint8Array(NX * NZ);
    for (let k = 0; k < NX; k++) g[k] = 1; // squares hugging the walls
    for (let k = 0; k < NZ; k++) g[k * NX] = 1;
    for (const p of placements) {
      if (FURNITURE[p.id].walk) continue;
      const { w, d } = footprint(p);
      for (let i = p.i; i < p.i + w; i++) for (let j = p.j; j < p.j + d; j++) if (i < NX && j < NZ) g[j * NX + i] = 1;
    }
    return g;
  }
  let grid = blockedGrid();

  function layoutFurniture() {
    for (const g of furnGroups.values()) scene.remove(g);
    furnGroups.clear();
    placements.forEach((p, k) => {
      const g = buildFurniture(p.id);
      g.position.copy(centerOf(p));
      g.rotation.y = -p.rot * (Math.PI / 2);
      g.traverse((o) => { o.userData.furn = k; });
      scene.add(g);
      furnGroups.set(k, g);
    });
    grid = blockedGrid();
    updateRing();
    nudgeAvatarOut();
  }
  function setPlacements(list) {
    placements = list.filter((p) => FURNITURE[p.id]).map((p) => ({ ...p }));
    selected = -1;
    layoutFurniture();
  }
  function updateRing() {
    if (mode !== 'decorate' || selected < 0 || !placements[selected]) { ring.visible = false; return; }
    const p = placements[selected];
    const { w, d } = footprint(p);
    ring.visible = true;
    ring.scale.set(w * CELL + 0.2, d * CELL + 0.2, 1);
    ring.position.copy(centerOf(p)).setY(0.06);
  }
  function emitPlacements() { on.placements?.(placements.map((p) => ({ ...p }))); }

  function freeSpotFor(id) {
    const f = FURNITURE[id];
    for (let rot = 0; rot < 2; rot++) {
      const cands = [];
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) cands.push({ id, i, j, rot });
      // prefer spots near the middle of the room so new things are easy to see
      cands.sort((a, b) => centerOf(a).distanceToSquared(center) - centerOf(b).distanceToSquared(center));
      const hit = cands.find((p) => fits(p) && (f.walk || !coversAvatar(p)));
      if (hit) return hit;
    }
    return null;
  }

  // ---------- path finding (A* on the half-unit floor squares)
  const free = (i, j) => i >= 0 && j >= 0 && i < NX && j < NZ && !grid[j * NX + i];
  function nearestFree(i, j) {
    if (free(i, j)) return [i, j];
    for (let r = 1; r < Math.max(NX, NZ); r++) {
      let best = null;
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !free(i + di, j + dj)) continue;
        const dd = di * di + dj * dj;
        if (!best || dd < best[2]) best = [i + di, j + dj, dd];
      }
      if (best) return [best[0], best[1]];
    }
    return null;
  }
  function findPath(from, to) {
    const s = nearestFree(toCell(from.x), toCell(from.z));
    const e = nearestFree(Math.min(NX - 1, Math.max(0, toCell(to.x))), Math.min(NZ - 1, Math.max(0, toCell(to.z))));
    if (!s || !e) return [];
    const key = (i, j) => j * NX + i;
    const g = new Map([[key(...s), 0]]);
    const came = new Map();
    const open = [[...s]];
    const h = (i, j) => Math.hypot(i - e[0], j - e[1]);
    const closed = new Set();
    while (open.length) {
      open.sort((a, b) => (g.get(key(...a)) + h(...a)) - (g.get(key(...b)) + h(...b)));
      const [ci, cj] = open.shift();
      const ck = key(ci, cj);
      if (ci === e[0] && cj === e[1]) break;
      closed.add(ck);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ni = ci + di; const nj = cj + dj;
        if (!free(ni, nj) || (di && dj && (!free(ci + di, cj) || !free(ci, cj + dj)))) continue;
        const nk = key(ni, nj);
        if (closed.has(nk)) continue;
        const ng = g.get(ck) + (di && dj ? 1.414 : 1);
        if (!g.has(nk) || ng < g.get(nk)) {
          g.set(nk, ng);
          came.set(nk, ck);
          if (!open.some(([a, b]) => a === ni && b === nj)) open.push([ni, nj]);
        }
      }
    }
    const ek = key(...e);
    if (!g.has(ek)) return [];
    const cells = [];
    for (let k = ek; k !== undefined; k = came.get(k)) cells.unshift([k % NX, Math.floor(k / NX)]);
    const pts = cells.map(([i, j]) => new THREE.Vector3(cellCenter(i), 0, cellCenter(j)));
    // the exact spot tapped, when it's walkable
    const exact = to.clone().setY(0);
    if (free(toCell(exact.x), toCell(exact.z)) && e[0] === toCell(exact.x) && e[1] === toCell(exact.z)) pts[pts.length - 1] = exact;
    // straighten: skip points we can see past
    const clear = (a, b) => {
      const steps = Math.ceil(a.distanceTo(b) / 0.12);
      for (let k = 1; k < steps; k++) {
        const p = a.clone().lerp(b, k / steps);
        if (!free(toCell(p.x), toCell(p.z))) return false;
      }
      return true;
    };
    const out = [];
    let cur = from.clone().setY(0);
    let k = 0;
    while (k < pts.length) {
      let far = k;
      for (let t = pts.length - 1; t > k; t--) if (clear(cur, pts[t])) { far = t; break; }
      out.push(pts[far]);
      cur = pts[far];
      k = far + 1;
    }
    return out;
  }

  // ---------- the character
  const bubbleEl = opts.bubbleEl || null;
  let av = null;
  const actor = { pos: new THREE.Vector3(1, 0, 1.5), heading: 0.6, faceTo: null, path: [], walk: 0, phase: 0, wave: 0, hop: 0, blink: 2, onArrive: null, say: 0 };
  function setAvatar(cfg) {
    if (av) scene.remove(av.root);
    av = buildAvatar(cfg);
    av.root.position.copy(actor.pos);
    av.root.rotation.y = actor.heading;
    scene.add(av.root);
  }
  function coversAvatar(p) {
    const { w, d } = footprint(p);
    const ai = toCell(actor.pos.x); const aj = toCell(actor.pos.z);
    return ai >= p.i - 1 && ai < p.i + w + 1 && aj >= p.j - 1 && aj < p.j + d + 1;
  }
  function nudgeAvatarOut() {
    const i = toCell(actor.pos.x); const j = toCell(actor.pos.z);
    if (free(i, j)) return;
    const f = nearestFree(i, j);
    if (f) { actor.pos.set(cellCenter(f[0]), 0, cellCenter(f[1])); actor.path = []; }
  }
  function walkTo(target, then) {
    actor.path = findPath(actor.pos, target);
    actor.faceTo = null;
    actor.onArrive = then || null;
    if (!actor.path.length) then?.();
  }
  function say(text, ms = 2600) {
    if (!bubbleEl) return;
    bubbleEl.textContent = text;
    bubbleEl.hidden = false;
    bubbleEl.classList.remove('pop');
    void bubbleEl.offsetWidth;
    bubbleEl.classList.add('pop');
    actor.say = ms / 1000;
  }

  // ---------- camera
  const cam = { target: new THREE.Vector3(-0.3, 1.2, -0.3), yaw: Math.PI / 4, pitch: 0.6, dist: 40 };
  const want = { ...cam, target: cam.target.clone() };
  let view = 'room';
  let wallBoard = 0;
  let userYaw = 0;
  let userPitch = 0;
  let zoom = 1;
  const insets = { right: 0, bottom: 0, top: 0 };
  const curInsets = { right: 0, bottom: 0, top: 0 };
  let view2d = { w: 1, h: 1 };

  function fitDist(worldW, worldH) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const freeW = Math.max(160, view2d.w - curInsets.right);
    const freeH = Math.max(160, view2d.h - curInsets.bottom - curInsets.top);
    const xHalf = tanV * (freeW / view2d.h);
    const yHalf = tanV * (freeH / view2d.h);
    return Math.max(worldW / 2 / xHalf, worldH / 2 / yHalf);
  }
  function computeWant() {
    if (view === 'room') {
      want.target.set(center.x - 0.35, 1.25, center.z - 0.35);
      want.yaw = Math.PI / 4 + userYaw;
      want.pitch = 0.6 + userPitch;
      // tall phone screens can crop the empty corners a little; bigger rooms pull back
      const k = (RW + RD) / 14;
      const crop = view2d.w / view2d.h < 0.75 && size === 0;
      want.dist = (crop ? fitDist(9.2, 9.4) : fitDist(10.6 * k, 9.4 * k)) * zoom;
    } else if (view === 'me') {
      want.target.copy(actor.pos).add(new THREE.Vector3(0, 1.05, 0));
      want.yaw = THREE.MathUtils.clamp(Math.PI / 4 + userYaw, -0.2, Math.PI / 2 + 0.2);
      want.pitch = 0.28 + userPitch * 0.5;
      want.dist = fitDist(3.4, 2.9) * zoom;
    } else if (view === 'wall') {
      const s = slotInfo(wallBoard);
      want.target.copy(s.center).add(new THREE.Vector3(0, -0.75, 0)).addScaledVector(s.tangent, slots[wallBoard].side * 0.6).addScaledVector(s.normal, 0.6);
      want.yaw = Math.atan2(s.normal.x, s.normal.z) + userYaw * 0.4;
      want.pitch = 0.16;
      want.dist = fitDist(4.6, 3.9);
    }
  }
  function applyCamera() {
    const cp = Math.cos(cam.pitch);
    camera.position.set(
      cam.target.x + cam.dist * cp * Math.sin(cam.yaw),
      cam.target.y + cam.dist * Math.sin(cam.pitch),
      cam.target.z + cam.dist * cp * Math.cos(cam.yaw),
    );
    camera.lookAt(cam.target);
    // keep the room centred in the part of the screen that panels don't cover
    camera.setViewOffset(view2d.w, view2d.h, curInsets.right / 2, (curInsets.bottom - curInsets.top) / 2, view2d.w, view2d.h);
  }
  function setView(v, boardIndex) {
    if (v === 'wall') {
      if (!boards.length) return;
      goToBoard(boardIndex ?? wallBoard);
      return;
    }
    const was = view;
    view = v;
    userYaw = 0; userPitch = 0; zoom = 1;
    if (was === 'wall') on.boardClose?.();
    on.view?.(view);
  }
  function goToBoard(i) {
    if (!boards.length) return;
    wallBoard = ((i % boards.length) + boards.length) % boards.length;
    const was = view;
    view = 'wall';
    userYaw = 0; userPitch = 0; zoom = 1;
    const s = slotInfo(wallBoard);
    // stand beside the board, turned mostly toward the camera like showing it off
    walkTo(s.stand, () => { actor.faceTo = s.stand.clone().addScaledVector(s.normal, 1).addScaledVector(s.tangent, -slots[wallBoard].side * 0.7); });
    if (was !== 'wall') on.view?.(view);
    on.boardOpen?.(wallBoard);
  }

  // ---------- input
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pointers = new Map();
  let gesture = null;
  function setNdc(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  function floorPoint(e) {
    setNdc(e);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null;
  }
  function pick(e) {
    setNdc(e);
    const hits = ray.intersectObjects(scene.children, true);
    for (const h of hits) {
      const u = h.object.userData;
      if (u.avatar) return { kind: 'avatar' };
      if (u.board !== undefined) return { kind: 'board', index: u.board };
      if (u.furn !== undefined) return { kind: 'furn', index: u.furn, point: h.point };
      if (h.object === floor) return { kind: 'floor', point: h.point };
    }
    return null;
  }
  function placementUnder(e) {
    const p = floorPoint(e);
    if (!p || selected < 0) return null;
    const cur = placements[selected];
    const { w, d } = footprint(cur);
    return { ...cur, i: Math.round((p.x - ORIGIN) / CELL - w / 2), j: Math.round((p.z - ORIGIN) / CELL - d / 2) };
  }
  function hideMoveHint() {
    hint.visible = false;
    hintCand = null;
    if (hintEl) hintEl.hidden = true;
  }
  // Pick an open spot a few squares from the selected thing, toward the front of the room.
  function showMoveHint() {
    if (selected < 0) return false;
    const p = placements[selected];
    const cands = [];
    for (let di = -6; di <= 6; di++) for (let dj = -6; dj <= 6; dj++) {
      const dist = Math.max(Math.abs(di), Math.abs(dj));
      if (dist < 3 || dist > 6) continue;
      const c = { ...p, i: p.i + di, j: p.j + dj };
      if (!fits(c, selected) || (!FURNITURE[c.id].walk && coversAvatar(c))) continue;
      const at = centerOf(c);
      if (at.distanceTo(actor.pos) < 1.6) continue; // keep clear of the character
      // prefer about 4 squares away, toward the camera, and away from the walls
      const score = Math.abs(dist - 4) * 2 - (di + dj) * 0.3 + (Math.abs(at.x - center.x) + Math.abs(at.z - center.z)) * 0.4;
      cands.push([score, c]);
    }
    if (!cands.length) return false;
    cands.sort((a, b) => a[0] - b[0]);
    hintCand = cands[0][1];
    hint.position.copy(centerOf(hintCand)).setY(0.07);
    hint.visible = true;
    if (hintEl) hintEl.hidden = false;
    return true;
  }
  function moveSelectedTo(cand) {
    if (!cand || !fits(cand, selected)) return false;
    placements[selected] = cand;
    const g = furnGroups.get(selected);
    g.position.copy(centerOf(cand));
    grid = blockedGrid();
    updateRing();
    if (hint.visible) { hideMoveHint(); on.moved?.(); }
    return true;
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: zoom };
      return;
    }
    gesture = { kind: 'maybe-tap' };
    if (mode === 'decorate') {
      const hit = pick(e);
      if (hit?.kind === 'furn') {
        if (hit.index !== selected) hideMoveHint();
        selected = hit.index;
        updateRing();
        on.select?.(placements[selected]?.id || null);
        gesture = { kind: 'furn', moved: false };
      }
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x; const dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (gesture?.kind === 'pinch' && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoom = THREE.MathUtils.clamp(gesture.z0 * (gesture.d0 / Math.max(d, 1)), 0.55, 1.25);
      return;
    }
    if (gesture?.kind === 'furn') {
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 6) gesture.moved = true;
      if (gesture.moved) moveSelectedTo(placementUnder(e));
      return;
    }
    if (gesture?.kind === 'maybe-tap' && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 10) gesture = { kind: 'orbit' };
    if (gesture?.kind === 'orbit') {
      userYaw = THREE.MathUtils.clamp(userYaw - dx * 0.005, -0.45, 0.45);
      userPitch = THREE.MathUtils.clamp(userPitch + dy * 0.003, -0.25, 0.3);
    }
  });
  const endPointer = (e) => {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (!p) return;
    if (gesture?.kind === 'furn') {
      if (gesture.moved) emitPlacements();
      gesture = null;
      return;
    }
    if (gesture?.kind === 'maybe-tap' && e.type === 'pointerup') handleTap(e);
    if (!pointers.size) gesture = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom = THREE.MathUtils.clamp(zoom * (1 + Math.sign(e.deltaY) * 0.08), 0.55, 1.25);
  }, { passive: false });

  function showTapDot(p) {
    tapDot.position.set(p.x, 0.05, p.z);
    tapDotT = 0.6;
  }
  function handleTap(e) {
    const hit = pick(e);
    if (!hit) return;
    if (mode === 'decorate') {
      if (hit.kind === 'floor' && selected >= 0) {
        const nearHint = hint.visible && hit.point.distanceTo(hint.position.clone().setY(hit.point.y)) < 0.9;
        if (moveSelectedTo(nearHint ? hintCand : placementUnder(e))) emitPlacements();
        else on.blocked?.();
      } else if (hit.kind !== 'furn') {
        selected = -1;
        updateRing();
        hideMoveHint();
        on.select?.(null);
      }
      return;
    }
    if (hit.kind === 'avatar') { on.avatarTap?.(); return; }
    if (hit.kind === 'board') { goToBoard(hit.index); return; }
    if (hit.kind === 'furn') {
      const g = furnGroups.get(hit.index);
      const target = g.position.clone();
      walkTo(hit.point.clone().lerp(actor.pos, 0.15), () => { actor.faceTo = target; });
      on.furnTap?.(placements[hit.index].id);
      return;
    }
    if (hit.kind === 'floor') {
      if (view === 'wall') setView('room');
      showTapDot(hit.point);
      walkTo(hit.point);
    }
  }

  // ---------- size + loop
  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    view2d = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    renderer.setSize(view2d.w, view2d.h, false);
    camera.aspect = view2d.w / view2d.h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement);
  resize();

  const clock = new THREE.Clock();
  let running = true;
  let first = true;
  const headPos = new THREE.Vector3();
  // ?fps=1 on the room's address shows frames per second, triangles and draw calls in a corner,
  // for checking the room on a real phone
  const meter = new URLSearchParams(location.search).has('fps') ? Object.assign(document.createElement('div'), {
    style: 'position:fixed;left:8px;bottom:110px;z-index:99;padding:4px 8px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font:12px/1.3 monospace;pointer-events:none',
  }) : null;
  if (meter) document.body.append(meter);
  let meterN = 0;
  let meterT = performance.now();
  function tick() {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    // walking
    let moving = false;
    if (actor.path.length) {
      const next = actor.path[0];
      const to = next.clone().sub(actor.pos);
      const d = to.length();
      const step = 2.3 * dt;
      if (d <= step) {
        actor.pos.copy(next);
        actor.path.shift();
        if (!actor.path.length) { const f = actor.onArrive; actor.onArrive = null; f?.(); }
      } else {
        actor.pos.addScaledVector(to.normalize(), step);
        actor.heading = angleLerp(actor.heading, Math.atan2(to.x, to.z), 1 - Math.exp(-dt * 12));
      }
      moving = true;
    } else if (actor.faceTo) {
      const to = actor.faceTo.clone().sub(actor.pos);
      actor.heading = angleLerp(actor.heading, Math.atan2(to.x, to.z), 1 - Math.exp(-dt * 8));
    }
    actor.walk = lerp(actor.walk, moving ? 1 : 0, 1 - Math.exp(-dt * 10));
    if (moving) actor.phase += dt * 11;
    if (av) {
      av.root.position.copy(actor.pos);
      av.root.rotation.y = actor.heading;
      const w = actor.walk;
      const sw = Math.sin(actor.phase);
      av.legs[0].rotation.x = sw * 0.65 * w;
      av.legs[1].rotation.x = -sw * 0.65 * w;
      av.body.position.y = Math.abs(Math.cos(actor.phase)) * 0.07 * w;
      av.body.rotation.z = sw * 0.06 * w;
      av.head.rotation.z = Math.sin(t * 1.6) * 0.035 * (1 - w);
      av.head.position.y = 0.86 + Math.sin(t * 2.2) * 0.012;
      // arms: swing while walking, wave on request, both up when hopping
      av.arms[0].rotation.set(-sw * 0.5 * w, 0, -0.08);
      av.arms[1].rotation.set(sw * 0.5 * w, 0, 0.08);
      if (actor.wave > 0) {
        actor.wave -= dt;
        av.arms[1].rotation.set(0, 0, (av.waveZ || 2.5) + Math.sin(t * 14) * 0.35);
      }
      if (actor.hop > 0) {
        actor.hop = Math.max(0, actor.hop - dt);
        const k = 1 - actor.hop / 0.7;
        av.body.position.y += Math.sin(Math.PI * k) * 0.6;
        av.arms[0].rotation.z = -(av.hopZ || 2.4); av.arms[1].rotation.z = av.hopZ || 2.4;
      }
      if (av.shoulderX) for (const arm of av.arms) pivotAt(arm, av.shoulderX);
      actor.blink -= dt;
      if (actor.blink < 0) actor.blink = 2.5 + Math.random() * 3;
      av.eyes.scale.y = actor.blink < 0.12 ? 0.15 : 1;
    }

    // little things move: the fish swims, the globe turns, the cat's tail swishes
    for (const g of furnGroups.values()) g.traverse((o) => {
      const u = o.userData;
      if (u.swim) { o.position.x = Math.sin(t * 1.3) * 0.1; o.position.z = Math.cos(t * 1.3) * 0.1; o.rotation.y = t * 1.3 + Math.PI; }
      else if (u.spin) o.rotation.y = t * 0.4;
      else if (u.wag) o.rotation.y = Math.sin(t * 2.2) * 0.5;
    });
    if (av?.wings) for (const w of av.wings) w.rotation.y = w.userData.side * (0.35 + Math.sin(t * (moving ? 9 : 2.5)) * 0.18);
    if (mode === 'decorate' && selected >= 0) {
      const g = furnGroups.get(selected);
      if (g) g.position.y = Math.abs(Math.sin(t * 5)) * 0.06;
    }
    if (tapDotT > 0) {
      tapDotT -= dt;
      tapDot.material.opacity = Math.max(0, tapDotT / 0.6) * 0.8;
      tapDot.scale.setScalar(1 + (0.6 - tapDotT) * 1.2);
    }
    if (hint.visible) {
      const k = (Math.sin(t * 4) + 1) / 2;
      hintGlow.scale.setScalar(0.85 + k * 0.3);
      hintGlow.material.opacity = 0.6 + k * 0.4;
      hintRing.scale.setScalar(1 + ((t * 0.9) % 1) * 0.5);
      hintRing.material.opacity = 0.9 * (1 - ((t * 0.9) % 1));
    }

    // camera follows its target smoothly
    for (const k of ['right', 'bottom', 'top']) curInsets[k] = lerp(curInsets[k], insets[k], first ? 1 : 1 - Math.exp(-dt * 8));
    computeWant();
    const kc = first ? 1 : 1 - Math.exp(-dt * 4.5);
    cam.target.lerp(want.target, kc);
    cam.yaw = lerp(cam.yaw, want.yaw, kc);
    cam.pitch = lerp(cam.pitch, want.pitch, kc);
    cam.dist = lerp(cam.dist, want.dist, kc);
    first = false;
    applyCamera();

    renderer.render(scene, camera);
    if (meter && ++meterN && performance.now() - meterT > 1000) {
      const { triangles, calls } = renderer.info.render;
      meter.textContent = `${Math.round((meterN * 1000) / (performance.now() - meterT))} fps · ${(triangles / 1000).toFixed(1)}k tris · ${calls} draws`;
      meterN = 0;
      meterT = performance.now();
    }

    if (hintEl && hint.visible) {
      const hp = hint.position.clone().setY(0.7).project(camera);
      const r = canvas.getBoundingClientRect();
      hintEl.style.transform = `translate(${((hp.x + 1) / 2) * r.width}px, ${((1 - hp.y) / 2) * r.height}px) translate(-50%, -100%)`;
    }
    // speech bubble follows the head
    if (bubbleEl && !bubbleEl.hidden) {
      actor.say -= dt;
      if (actor.say <= 0) bubbleEl.hidden = true;
      headPos.copy(actor.pos).add(new THREE.Vector3(0, 2.2 + (av?.body.position.y || 0), 0)).project(camera);
      const r = canvas.getBoundingClientRect();
      bubbleEl.style.transform = `translate(${((headPos.x + 1) / 2) * r.width}px, ${((1 - headPos.y) / 2) * r.height}px) translate(-50%, -100%)`;
    }
  }
  const onVis = () => { if (!document.hidden) clock.getDelta(); };
  document.addEventListener('visibilitychange', onVis);

  // Grow the room or change its walls and floor. Furniture keeps its squares.
  function setRoom({ size: sz = size, wall = look.wall, floor: fl = look.floor } = {}) {
    size = Math.max(0, Math.min(ROOM_SIZES.length - 1, sz));
    const R = ROOM_SIZES[size];
    RW = R.w; RD = R.d; NX = Math.round(RW / CELL); NZ = Math.round(RD / CELL);
    slots = wallSlots(size);
    look.wall = wall; look.floor = fl;
    buildShell();
    setBoards(allBoards);
    placements = placements.filter((p) => fits(p, placements.indexOf(p)));
    layoutFurniture();
  }

  // ---------- start
  size = opts.size || 0;
  setRoom({ size, wall: opts.wall || look.wall, floor: opts.floor || look.floor });
  setBoards(opts.boards || []);
  setAvatar(opts.avatar);
  setPlacements(opts.placements || []);
  tick();

  return {
    setBoards,
    setRoom,
    slotCount: () => slots.length,
    setAvatar,
    setPlacements,
    getPlacements: () => placements.map((p) => ({ ...p })),
    setView,
    getView: () => view,
    goToBoard,
    boardCount: () => boards.length,
    currentBoard: () => wallBoard,
    showMoveHint,
    hideMoveHint,
    setMode(m) {
      mode = m;
      selected = -1;
      hideMoveHint();
      updateRing();
      for (const g of furnGroups.values()) g.position.y = 0;
      if (m === 'decorate') setView('room');
    },
    placeItem(id) {
      const spot = freeSpotFor(id);
      if (!spot) return false;
      placements.push(spot);
      layoutFurniture();
      selected = placements.length - 1;
      updateRing();
      on.select?.(id);
      emitPlacements();
      return true;
    },
    rotateSelected() {
      if (selected < 0) return false;
      hideMoveHint();
      const p = placements[selected];
      const { w, d } = footprint(p);
      // turn around the centre, then slide back inside the room if needed
      const turned = { ...p, rot: (p.rot + 1) % 4 };
      const nb = footprint(turned);
      turned.i = Math.round(p.i + (w - nb.w) / 2);
      turned.j = Math.round(p.j + (d - nb.d) / 2);
      turned.i = Math.min(Math.max(turned.i, 0), NX - nb.w);
      turned.j = Math.min(Math.max(turned.j, 0), NZ - nb.d);
      if (!fits(turned, selected)) return false;
      placements[selected] = turned;
      const keep = selected;
      layoutFurniture();
      selected = keep;
      updateRing();
      emitPlacements();
      return true;
    },
    removeSelected() {
      if (selected < 0) return null;
      hideMoveHint();
      const [p] = placements.splice(selected, 1);
      selected = -1;
      layoutFurniture();
      on.select?.(null);
      emitPlacements();
      return p.id;
    },
    selectedId: () => (selected >= 0 ? placements[selected]?.id : null),
    say,
    wave() { actor.wave = 1.4; },
    hop() { actor.hop = 0.7; },
    setInsets(v) { Object.assign(insets, v); },
    dispose() {
      running = false;
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      renderer.dispose();
    },
  };
}
