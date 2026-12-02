// The 3D room: a small diorama with the kid's boards on two walls, furniture they've earned,
// and their chibi character. Built only from soft rounded boxes so it stays light on tablets.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { drawTileArt, roundRectPath } from './tile-art.js';
import { FURNITURE } from './catalog.js';

const ROOM = 7;
const HALF = ROOM / 2;
const WALL_H = 4.2;
const CELL = 0.5;
const N = ROOM / CELL; // 14 x 14 floor squares
const BOARD_W = 1.7;
const BOARD_H = 1.3;
const BOARD_Y = 2.6;

// Where boards hang. side = which way the character steps so it doesn't block the board.
const SLOTS = [
  { wall: 'back', x: -2.2, z: -HALF, side: 1 },
  { wall: 'back', x: 0, z: -HALF, side: 1 },
  { wall: 'back', x: 2.2, z: -HALF, side: -1 },
  { wall: 'left', x: -HALF, z: -1.25, side: 1 },
  { wall: 'left', x: -HALF, z: 1.35, side: -1 },
];
export const MAX_WALL_BOARDS = SLOTS.length;
const FRAME_COLORS = ['#ffb3c1', '#9fd8b8', '#ffd28a', '#a9c8ff', '#c9b4ff'];

// ---------- small helpers
const geoCache = new Map();
function rbox(w, h, d, r = 0.08, seg = 2) {
  const key = `${w}|${h}|${d}|${r}|${seg}`;
  if (!geoCache.has(key)) {
    const rr = Math.min(r, Math.min(w, h, d) / 2 - 0.002);
    geoCache.set(key, new RoundedBoxGeometry(w, h, d, seg, Math.max(rr, 0.001)));
  }
  return geoCache.get(key);
}
const matCache = new Map();
function mat(color, extra) {
  const key = color + (extra ? JSON.stringify(extra) : '');
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...extra }));
  return matCache.get(key);
}
function mesh(geo, material, x = 0, y = 0, z = 0, { cast = true, receive = false } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}
const lerp = (a, b, t) => a + (b - a) * t;
function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
const cellCenter = (i) => -HALF + (i + 0.5) * CELL;
const toCell = (v) => Math.floor((v + HALF) / CELL);

// ---------- textures
function canvasTexture(w, h, draw, repeat) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const plankTexture = () => canvasTexture(512, 512, (c, w, h) => {
  const tones = ['#f0c79b', '#ebbd8e', '#f3cfa6', '#e8b887'];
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
});
const dotsTexture = (rx, ry) => canvasTexture(128, 128, (c, w, h) => {
  c.fillStyle = '#fff4e8';
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(190,160,255,0.35)';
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

// ---------- character
function buildAvatar(cfg) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = mat(cfg.skin);
  const top = mat(cfg.top);
  const bottom = mat(cfg.bottom);
  const hair = mat(cfg.hairColor);
  const dark = mat('#2b2340');
  const shoe = mat('#fdfdfd');

  const legs = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.14, 0.38, 0);
    pivot.add(mesh(rbox(0.21, 0.3, 0.23, 0.08), bottom, 0, -0.15, 0));
    pivot.add(mesh(rbox(0.25, 0.13, 0.31, 0.06), shoe, 0, -0.31, 0.03));
    body.add(pivot);
    return pivot;
  });
  body.add(mesh(rbox(0.64, 0.52, 0.45, 0.16, 3), top, 0, 0.62, 0));
  body.add(mesh(rbox(0.6, 0.12, 0.43, 0.05), bottom, 0, 0.42, 0));
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.39, 0.82, 0);
    pivot.add(mesh(rbox(0.18, 0.34, 0.2, 0.08), top, 0, -0.14, 0));
    pivot.add(mesh(rbox(0.17, 0.14, 0.18, 0.07), skin, 0, -0.35, 0));
    body.add(pivot);
    return pivot;
  });
  const head = new THREE.Group();
  head.position.set(0, 0.86, 0);
  body.add(head);
  head.add(mesh(rbox(0.98, 0.86, 0.86, 0.28, 3), skin, 0, 0.43, 0));
  const eyes = new THREE.Group();
  eyes.position.set(0, 0.4, 0.43);
  head.add(eyes);
  for (const s of [-1, 1]) {
    eyes.add(mesh(rbox(0.12, 0.18, 0.04, 0.05), dark, s * 0.2, 0, 0, { cast: false }));
    eyes.add(mesh(rbox(0.045, 0.055, 0.02, 0.015), mat('#ffffff'), s * 0.2 + 0.025, 0.04, 0.022, { cast: false }));
    head.add(mesh(rbox(0.15, 0.075, 0.02, 0.03), mat('#ff9fb4'), s * 0.32, 0.26, 0.432, { cast: false }));
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.017, 6, 14, Math.PI), dark);
  smile.rotation.z = Math.PI;
  smile.position.set(0, 0.27, 0.435);
  head.add(smile);

  addHair(head, cfg.hair, hair);
  addHat(head, cfg.hat, hair);

  root.traverse((o) => { if (o.isMesh) o.userData.avatar = true; });
  return { root, body, legs, arms, head, eyes };
}

function addHair(head, style, m) {
  const add = (g, x, y, z, rz = 0) => { const o = mesh(g, m, x, y, z); o.rotation.z = rz; head.add(o); return o; };
  if (style === 'cloud') {
    add(rbox(1.2, 0.66, 1.06, 0.3, 3), 0, 0.86, -0.1);
    add(rbox(0.5, 0.4, 0.5, 0.2), -0.38, 1.08, -0.18);
    add(rbox(0.46, 0.38, 0.46, 0.2), 0.36, 1.1, -0.12);
    return;
  }
  const cap = style === 'short' ? rbox(1.03, 0.32, 0.92, 0.15, 3) : rbox(1.05, 0.38, 0.94, 0.17, 3);
  add(cap, 0, 0.76, -0.02);
  add(rbox(0.5, 0.15, 0.1, 0.05), 0.2, 0.65, 0.39, -0.12); // side-swept fringe
  if (style === 'bob') {
    for (const s of [-1, 1]) add(rbox(0.17, 0.58, 0.8, 0.08), s * 0.5, 0.47, -0.04);
    add(rbox(1.04, 0.64, 0.18, 0.09), 0, 0.48, -0.43);
  } else if (style === 'long') {
    for (const s of [-1, 1]) add(rbox(0.17, 0.86, 0.72, 0.08), s * 0.5, 0.34, -0.08);
    add(rbox(1.04, 1.08, 0.18, 0.09), 0, 0.28, -0.44);
  } else if (style === 'pigtails') {
    add(rbox(1.02, 0.42, 0.16, 0.07), 0, 0.62, -0.43);
    for (const s of [-1, 1]) {
      add(rbox(0.36, 0.4, 0.36, 0.17, 3), s * 0.66, 0.56, -0.12);
      head.add(mesh(rbox(0.1, 0.16, 0.16, 0.04), mat('#ff8fb0'), s * 0.5, 0.6, -0.12));
    }
  } else if (style === 'bun') {
    add(rbox(1.02, 0.4, 0.16, 0.07), 0, 0.62, -0.43);
    add(rbox(0.42, 0.36, 0.42, 0.18, 3), 0, 1.04, -0.14);
  } else if (style === 'short') {
    add(rbox(1.0, 0.36, 0.15, 0.06), 0, 0.64, -0.43);
    add(rbox(0.22, 0.22, 0.24, 0.1), -0.12, 0.96, 0.18, 0.5);
  }
}

function addHat(head, hat, hairMat) {
  if (hat === 'bow') {
    const g = new THREE.Group();
    const m = mat('#ff6f91');
    g.add(mesh(rbox(0.13, 0.13, 0.1, 0.04), m));
    for (const s of [-1, 1]) { const l = mesh(rbox(0.22, 0.2, 0.08, 0.08), m, s * 0.15, 0, 0); l.rotation.z = s * 0.3; g.add(l); }
    g.position.set(0.3, 0.98, 0.18);
    g.rotation.z = -0.3;
    head.add(g);
  } else if (hat === 'beanie') {
    head.add(mesh(rbox(1.1, 0.36, 0.98, 0.18, 3), mat('#7cc4ff'), 0, 0.9, -0.02));
    head.add(mesh(rbox(1.12, 0.13, 1.0, 0.06), mat('#5aa8ef'), 0, 0.75, -0.02));
    head.add(mesh(rbox(0.22, 0.22, 0.22, 0.11), mat('#ffffff'), 0, 1.13, -0.02));
  } else if (hat === 'catears') {
    for (const s of [-1, 1]) {
      const e = mesh(rbox(0.26, 0.26, 0.12, 0.05), hairMat, s * 0.3, 0.98, -0.02);
      e.rotation.z = Math.PI / 4;
      head.add(e);
      const inner = mesh(rbox(0.14, 0.14, 0.04, 0.03), mat('#ffb3c6'), s * 0.3, 0.99, 0.045, { cast: false });
      inner.rotation.z = Math.PI / 4;
      head.add(inner);
    }
  } else if (hat === 'flowers') {
    const colors = ['#ff8fb0', '#ffd36b', '#ffffff', '#b49cff', '#8fd6a8'];
    for (let k = 0; k < 9; k++) {
      const ang = -Math.PI * 0.62 + (k / 8) * Math.PI * 1.24;
      const f = mesh(rbox(0.15, 0.15, 0.15, 0.06), mat(colors[k % colors.length]), Math.sin(ang) * 0.53, 0.88, Math.cos(ang) * 0.48 - 0.02);
      f.rotation.set(0.4, ang, 0.6);
      head.add(f);
    }
  } else if (hat === 'headphones') {
    const m = mat('#b49cff');
    head.add(mesh(rbox(1.14, 0.12, 0.16, 0.05), m, 0, 0.98, 0));
    for (const s of [-1, 1]) {
      head.add(mesh(rbox(0.1, 0.42, 0.14, 0.04), m, s * 0.56, 0.75, 0));
      head.add(mesh(rbox(0.18, 0.32, 0.32, 0.09), mat('#ff9fb4'), s * 0.56, 0.44, 0));
    }
  }
}

// ---------- furniture
function buildFurniture(id) {
  const g = new THREE.Group();
  const wood = mat('#e6aa72');
  const add = (geo, m, x, y, z, opts) => { const o = mesh(geo, m, x, y, z, opts); g.add(o); return o; };
  switch (id) {
    case 'bed':
      add(rbox(1.5, 0.34, 2.0, 0.1), wood, 0, 0.17, 0, { receive: true });
      add(rbox(1.38, 0.22, 1.86, 0.1), mat('#ffffff'), 0, 0.44, 0.04, { receive: true });
      add(rbox(1.44, 0.14, 1.2, 0.07), mat('#b9a2ff'), 0, 0.56, 0.38, { receive: true });
      add(rbox(1.46, 0.06, 0.12, 0.03), mat('#ffffff'), 0, 0.6, -0.2);
      add(rbox(0.86, 0.18, 0.42, 0.09), mat('#fff3f6'), 0, 0.62, -0.62);
      add(rbox(1.5, 1.0, 0.16, 0.08), wood, 0, 0.6, -0.94);
      break;
    case 'rug':
      add(rbox(2.4, 0.04, 1.9, 0.02, 1), mat('#a8e6cf'), 0, 0.02, 0, { cast: false, receive: true });
      add(rbox(1.9, 0.045, 1.4, 0.02, 1), mat('#ffd6e3'), 0, 0.025, 0, { cast: false, receive: true });
      add(rbox(1.3, 0.05, 0.8, 0.02, 1), mat('#fff5fa'), 0, 0.03, 0, { cast: false, receive: true });
      break;
    case 'plant': {
      add(rbox(0.4, 0.38, 0.4, 0.09), mat('#ec8f6c'), 0, 0.19, 0);
      add(rbox(0.34, 0.04, 0.34, 0.02), mat('#7a5236'), 0, 0.38, 0);
      const leaf = mat('#6cc28a');
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        const l = add(rbox(0.16, 0.5, 0.08, 0.06), k % 2 ? leaf : mat('#4fae75'), Math.sin(a) * 0.1, 0.62, Math.cos(a) * 0.1);
        l.rotation.set(Math.cos(a) * 0.45, a, -Math.sin(a) * 0.45);
      }
      break;
    }
    case 'lamp':
      add(rbox(0.36, 0.08, 0.36, 0.04), mat('#fff7ef'), 0, 0.04, 0);
      add(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 8), mat('#fff7ef'), 0, 0.7, 0);
      add(rbox(0.54, 0.4, 0.54, 0.15), mat('#fff0b3', { emissive: '#ffe28a', emissiveIntensity: 0.55 }), 0, 1.45, 0);
      break;
    case 'bookshelf': {
      // open-front case: sides, top, bottom and a darker back, so the books show
      for (const sx of [-1, 1]) add(rbox(0.08, 1.6, 0.44, 0.03), wood, sx * 0.67, 0.8, 0);
      add(rbox(1.42, 0.08, 0.44, 0.03), wood, 0, 1.56, 0);
      add(rbox(1.42, 0.1, 0.44, 0.03), wood, 0, 0.05, 0);
      add(rbox(1.3, 1.5, 0.04, 0.02), mat('#c98e5a'), 0, 0.8, -0.2, { cast: false });
      const colors = ['#ff8fa3', '#7cc4ff', '#ffd36b', '#8fd6a8', '#b49cff', '#ffffff'];
      for (let shelf = 0; shelf < 3; shelf++) {
        const y = 0.22 + shelf * 0.5;
        add(rbox(1.3, 0.04, 0.36, 0.01), wood, 0, y - 0.04, 0.02, { cast: false });
        let x = -0.56;
        let k = shelf * 2;
        while (x < 0.5) {
          const w = 0.09 + ((k * 7) % 4) * 0.02;
          const h = 0.3 + ((k * 5) % 3) * 0.04;
          add(rbox(w, h, 0.28, 0.02), mat(colors[k % colors.length]), x + w / 2, y + h / 2, 0.02, { cast: false });
          x += w + 0.015;
          k++;
        }
      }
      break;
    }
    case 'beanbag':
      add(rbox(0.96, 0.5, 0.96, 0.24, 3), mat('#ff9fb4'), 0, 0.25, 0);
      add(rbox(0.66, 0.2, 0.66, 0.1, 3), mat('#ffb8c8'), 0, 0.48, 0.06);
      break;
    case 'fishbowl': {
      add(rbox(0.44, 0.56, 0.44, 0.07), mat('#ffffff'), 0, 0.28, 0);
      add(new THREE.SphereGeometry(0.25, 20, 14), new THREE.MeshLambertMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.5 }), 0, 0.8, 0, { cast: false });
      const fish = add(rbox(0.13, 0.08, 0.05, 0.03), mat('#ff9a3c'), 0.06, 0.78, 0, { cast: false });
      fish.userData.swim = true;
      break;
    }
    case 'easel': {
      for (const s of [-1, 1]) { const l = add(rbox(0.06, 1.3, 0.06, 0.02), wood, s * 0.3, 0.62, 0); l.rotation.z = s * -0.18; }
      const back = add(rbox(0.06, 1.2, 0.06, 0.02), wood, 0, 0.58, -0.25); back.rotation.x = -0.3;
      add(rbox(0.9, 0.06, 0.12, 0.02), wood, 0, 0.55, 0.04);
      add(rbox(0.8, 0.62, 0.04, 0.02), mat('#ffffff'), 0, 0.92, 0.05);
      add(rbox(0.3, 0.3, 0.02, 0.1), mat('#ffd36b'), -0.15, 1.0, 0.075, { cast: false });
      add(rbox(0.5, 0.14, 0.02, 0.05), mat('#8fd6a8'), 0.08, 0.72, 0.075, { cast: false });
      add(rbox(0.16, 0.16, 0.02, 0.08), mat('#ff8fa3'), 0.2, 1.06, 0.075, { cast: false });
      break;
    }
    case 'toybox':
      add(rbox(0.92, 0.5, 0.48, 0.07), mat('#7cc4ff'), 0, 0.25, 0);
      add(rbox(0.96, 0.1, 0.52, 0.04), mat('#ffd36b'), 0, 0.53, 0);
      add(rbox(0.2, 0.2, 0.2, 0.09), mat('#ff8fa3'), -0.2, 0.68, 0);
      add(rbox(0.16, 0.24, 0.16, 0.06), mat('#8fd6a8'), 0.18, 0.7, 0.04);
      break;
    default:
      add(rbox(0.4, 0.4, 0.4, 0.1), mat('#cccccc'), 0, 0.2, 0);
  }
  return g;
}

// ---------- engine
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

  // room shell
  const room = new THREE.Group();
  scene.add(room);
  room.add(mesh(rbox(ROOM + 0.6, 0.5, ROOM + 0.6, 0.2, 3), mat('#d8c6ff'), 0, -0.25, 0, { cast: false, receive: true }));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, ROOM), new THREE.MeshLambertMaterial({ map: plankTexture() }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.003;
  floor.receiveShadow = true;
  room.add(floor);
  const wallMat = mat('#fff1e4');
  room.add(mesh(rbox(ROOM + 0.6, WALL_H, 0.3, 0.12), wallMat, 0, WALL_H / 2, -HALF - 0.15, { receive: true }));
  room.add(mesh(rbox(0.3, WALL_H, ROOM + 0.3, 0.12), wallMat, -HALF - 0.15, WALL_H / 2, 0.15, { receive: true }));
  const upperH = WALL_H - 1.42;
  const backPaper = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, upperH), new THREE.MeshLambertMaterial({ map: dotsTexture(10, 4) }));
  backPaper.position.set(0, 1.42 + upperH / 2, -HALF + 0.004);
  backPaper.receiveShadow = true;
  room.add(backPaper);
  const leftPaper = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, upperH), new THREE.MeshLambertMaterial({ map: dotsTexture(10, 4) }));
  leftPaper.rotation.y = Math.PI / 2;
  leftPaper.position.set(-HALF + 0.004, 1.42 + upperH / 2, 0);
  leftPaper.receiveShadow = true;
  room.add(leftPaper);
  room.add(mesh(rbox(ROOM, 1.36, 0.06, 0.02), mat('#eadfff'), 0, 0.68, -HALF + 0.03, { cast: false, receive: true }));
  room.add(mesh(rbox(0.06, 1.36, ROOM, 0.02), mat('#eadfff'), -HALF + 0.03, 0.68, 0, { cast: false, receive: true }));
  room.add(mesh(rbox(ROOM, 0.1, 0.12, 0.04), mat('#c3adff'), 0, 1.38, -HALF + 0.06, { receive: true }));
  room.add(mesh(rbox(0.12, 0.1, ROOM, 0.04), mat('#c3adff'), -HALF + 0.06, 1.38, 0, { receive: true }));
  room.add(mesh(rbox(ROOM, 0.14, 0.1, 0.04), mat('#ffffff'), 0, 0.07, -HALF + 0.05, { cast: false, receive: true }));
  room.add(mesh(rbox(0.1, 0.14, ROOM, 0.04), mat('#ffffff'), -HALF + 0.05, 0.07, 0, { cast: false, receive: true }));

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
  function setBoards(list) {
    boards = list.slice(0, SLOTS.length);
    for (const g of boardGroups.splice(0)) {
      room.remove(g);
      g.traverse((o) => { if (o.material?.map && o.userData.ownTex) o.material.map.dispose(); });
    }
    boards.forEach((b, i) => {
      const slot = SLOTS[i];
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
    const s = SLOTS[i];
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
    return new THREE.Vector3(-HALF + (p.i + w / 2) * CELL, 0, -HALF + (p.j + d / 2) * CELL);
  }
  function fits(p, ignore = -1) {
    const { w, d } = footprint(p);
    if (p.i < 0 || p.j < 0 || p.i + w > N || p.j + d > N) return false;
    const walk = !!FURNITURE[p.id].walk;
    return placements.every((q, k) => {
      if (k === ignore || !!FURNITURE[q.id].walk !== walk) return true;
      const b = footprint(q);
      return p.i + w <= q.i || q.i + b.w <= p.i || p.j + d <= q.j || q.j + b.d <= p.j;
    });
  }
  function blockedGrid() {
    const g = new Uint8Array(N * N);
    for (let k = 0; k < N; k++) { g[k] = 1; g[k * N] = 1; } // squares hugging the walls
    for (const p of placements) {
      if (FURNITURE[p.id].walk) continue;
      const { w, d } = footprint(p);
      for (let i = p.i; i < p.i + w; i++) for (let j = p.j; j < p.j + d; j++) if (i < N && j < N) g[j * N + i] = 1;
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
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cands.push({ id, i, j, rot });
      // prefer spots near the middle of the room so new things are easy to see
      cands.sort((a, b) => centerOf(a).lengthSq() - centerOf(b).lengthSq());
      const hit = cands.find((p) => fits(p) && (f.walk || !coversAvatar(p)));
      if (hit) return hit;
    }
    return null;
  }

  // ---------- path finding (A* on the half-unit floor squares)
  const free = (i, j) => i >= 0 && j >= 0 && i < N && j < N && !grid[j * N + i];
  function nearestFree(i, j) {
    if (free(i, j)) return [i, j];
    for (let r = 1; r < N; r++) {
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
    const e = nearestFree(Math.min(N - 1, Math.max(0, toCell(to.x))), Math.min(N - 1, Math.max(0, toCell(to.z))));
    if (!s || !e) return [];
    const key = (i, j) => j * N + i;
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
    for (let k = ek; k !== undefined; k = came.get(k)) cells.unshift([k % N, Math.floor(k / N)]);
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
  let size = { w: 1, h: 1 };

  function fitDist(worldW, worldH) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const freeW = Math.max(160, size.w - curInsets.right);
    const freeH = Math.max(160, size.h - curInsets.bottom - curInsets.top);
    const xHalf = tanV * (freeW / size.h);
    const yHalf = tanV * (freeH / size.h);
    return Math.max(worldW / 2 / xHalf, worldH / 2 / yHalf);
  }
  function computeWant() {
    if (view === 'room') {
      want.target.set(-0.35, 1.25, -0.35);
      want.yaw = Math.PI / 4 + userYaw;
      want.pitch = 0.6 + userPitch;
      // tall phone screens can crop the empty corners a little
      want.dist = (size.w / size.h < 0.75 ? fitDist(9.2, 9.4) : fitDist(10.6, 9.4)) * zoom;
    } else if (view === 'me') {
      want.target.copy(actor.pos).add(new THREE.Vector3(0, 1.05, 0));
      want.yaw = THREE.MathUtils.clamp(Math.PI / 4 + userYaw, -0.2, Math.PI / 2 + 0.2);
      want.pitch = 0.28 + userPitch * 0.5;
      want.dist = fitDist(3.4, 2.9) * zoom;
    } else if (view === 'wall') {
      const s = slotInfo(wallBoard);
      want.target.copy(s.center).add(new THREE.Vector3(0, -0.75, 0)).addScaledVector(s.tangent, SLOTS[wallBoard].side * 0.6).addScaledVector(s.normal, 0.6);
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
    camera.setViewOffset(size.w, size.h, curInsets.right / 2, (curInsets.bottom - curInsets.top) / 2, size.w, size.h);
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
    walkTo(s.stand, () => { actor.faceTo = s.stand.clone().addScaledVector(s.normal, 1).addScaledVector(s.tangent, -SLOTS[wallBoard].side * 0.7); });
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
    return { ...cur, i: Math.round((p.x + HALF) / CELL - w / 2), j: Math.round((p.z + HALF) / CELL - d / 2) };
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
      const score = Math.abs(dist - 4) * 2 - (di + dj) * 0.3 + (Math.abs(at.x) + Math.abs(at.z)) * 0.4;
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
    size = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    renderer.setSize(size.w, size.h, false);
    camera.aspect = size.w / size.h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement);
  resize();

  const clock = new THREE.Clock();
  let running = true;
  let first = true;
  const headPos = new THREE.Vector3();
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
        av.arms[1].rotation.set(0, 0, 2.5 + Math.sin(t * 14) * 0.35);
      }
      if (actor.hop > 0) {
        actor.hop = Math.max(0, actor.hop - dt);
        const k = 1 - actor.hop / 0.7;
        av.body.position.y += Math.sin(Math.PI * k) * 0.6;
        av.arms[0].rotation.z = -2.4; av.arms[1].rotation.z = 2.4;
      }
      actor.blink -= dt;
      if (actor.blink < 0) actor.blink = 2.5 + Math.random() * 3;
      av.eyes.scale.y = actor.blink < 0.12 ? 0.15 : 1;
    }

    // fish swims in the bowl
    for (const g of furnGroups.values()) g.traverse((o) => {
      if (o.userData.swim) { o.position.x = Math.sin(t * 1.3) * 0.1; o.position.z = Math.cos(t * 1.3) * 0.1; o.rotation.y = t * 1.3 + Math.PI; }
    });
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

  // ---------- start
  setBoards(opts.boards || []);
  setAvatar(opts.avatar);
  setPlacements(opts.placements || []);
  tick();

  return {
    setBoards,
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
      turned.i = Math.min(Math.max(turned.i, 0), N - nb.w);
      turned.j = Math.min(Math.max(turned.j, 0), N - nb.d);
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
