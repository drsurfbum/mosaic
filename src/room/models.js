// The look of the room's things: the chibi character (with hair, hats, glasses and things on
// their back) and every piece of furniture. Everything is built from soft rounded boxes with
// shared materials, so it stays light on phones and tablets.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildAvatar as buildSoftAvatar, buildHair } from './avatar-soft.js';
import { FIGURES, HAIR_STYLES } from './catalog.js';
// ---------- small helpers
const geoCache = new Map();
export function rbox(w, h, d, r = 0.08, seg = 2) {
  const key = `${w}|${h}|${d}|${r}|${seg}`;
  if (!geoCache.has(key)) {
    const rr = Math.min(r, Math.min(w, h, d) / 2 - 0.002);
    geoCache.set(key, new RoundedBoxGeometry(w, h, d, seg, Math.max(rr, 0.001)));
  }
  return geoCache.get(key);
}
const matCache = new Map();
export function mat(color, extra) {
  const key = color + (extra ? JSON.stringify(extra) : '');
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...extra }));
  return matCache.get(key);
}
export function mesh(geo, material, x = 0, y = 0, z = 0, { cast = true, receive = false } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

export function canvasTexture(w, h, draw, repeat) {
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

// ---------- character
// The character comes from avatar-soft.js (girl / boy figures, made upstream: don't edit it here).
// Until the new one is approved, the old blocky one is still reachable: add ?character=blocky to
// the room's address, or set localStorage 'mosaic-room-character' to 'blocky'.
export function useBlockyCharacter() {
  try {
    const q = new URLSearchParams(location.search).get('character');
    if (q) localStorage.setItem('mosaic-room-character', q);
    return localStorage.getItem('mosaic-room-character') === 'blocky';
  } catch { return false; }
}
export function buildAvatar(cfg) {
  if (useBlockyCharacter()) return buildBlockyAvatar(cfg);
  const av = buildSoftAvatar(cfg);
  av.wings = addSoftExtras(av, cfg);
  av.shoulderX = 0.2; // where sideways arm moves turn (see pivotAt in engine.js); README: BONE_AT
  // the big head hides an arm raised as high as the old one, so wave and cheer a little lower
  av.waveZ = 1.85;
  av.hopZ = 1.9;
  return av;
}

// Each figure's body is worked out the first time it is built (about half a second on a slow phone)
// and each hairstyle the first time it is used; both are kept after that. Do it ahead of time, one
// piece per quiet moment, so tapping Boy or a new hairstyle doesn't stall the room.
const warmed = new Set();
const warmJobs = [];
const whenIdle = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 120));
function pumpWarm() {
  if (!warmJobs.length) return;
  whenIdle(() => {
    const job = warmJobs.shift();
    try { job(); } catch (e) { console.warn('warm-up', e); }
    pumpWarm();
  });
}
export function warmCharacter(cfg, { hair = false } = {}) {
  if (useBlockyCharacter()) return;
  const was = warmJobs.length;
  const queue = (key, job) => { if (!warmed.has(key)) { warmed.add(key); warmJobs.push(job); } };
  warmed.add(`fig|${cfg.figure || 'girl'}`); // the room just built this one
  for (const f of FIGURES) queue(`fig|${f.id}`, () => buildSoftAvatar({ ...cfg, figure: f.id, hat: 'none' }));
  if (hair) for (const h of HAIR_STYLES) queue(`hair|${h.id}`, () => buildHair(h.id, cfg.hairColor, cfg.figure || 'girl'));
  if (!was) pumpWarm();
}

// Stopgap: looks the room has that avatar-soft.js doesn't make yet (shoe colours, glasses, things on
// the back, and the cap, sun hat and bunny ears). They are fitted to the new figure here until they
// arrive upstream. Hoodie / stripes tops and pants / skirt bottoms need the body itself, so the new
// figure shows its T-shirt and shorts for now.
const shoeMats = new Map();
function addSoftExtras(av, cfg) {
  const fig = cfg.figure === 'boy' ? 'boy' : 'girl';
  if (cfg.shoes && cfg.shoes !== '#fdfdfd') {
    // each leg bone carries its shoe, then its sole
    for (const leg of av.legs) {
      const shoe = leg.children.find((o) => o.isMesh);
      if (!shoe) continue;
      if (!shoeMats.has(cfg.shoes)) { const m = shoe.material.clone(); m.color.set(cfg.shoes); shoeMats.set(cfg.shoes, m); }
      shoe.material = shoeMats.get(cfg.shoes);
    }
  }
  if (['cap', 'sunhat', 'bunny'].includes(cfg.hat)) addSoftHat(av.head, cfg.hat);
  if (cfg.glasses && cfg.glasses !== 'none') {
    const g = new THREE.Group();
    g.position.set(0, 0.39 - 0.41 * 1.18, 0); // lenses over the new eyes (y 0.39, 0.47 apart)
    g.scale.set(1.18, 1.18, 1);
    av.head.add(g);
    addGlasses(g, cfg.glasses, 0.47);
  }
  let wings = null;
  if (cfg.back && cfg.back !== 'none') {
    // the new torso is much slimmer: about 0.36 wide (girl) and its back at z = -0.13
    const backZ = fig === 'boy' ? -0.15 : -0.13;
    const frontZ = fig === 'boy' ? 0.16 : 0.1;
    const add = (o) => { av.body.add(o); return o; };
    if (cfg.back === 'backpack') {
      const m = mat('#ff8fa3');
      add(mesh(rbox(0.36, 0.36, 0.18, 0.08, 3), m, 0, 0.62, backZ - 0.09));
      add(mesh(rbox(0.26, 0.13, 0.06, 0.03), mat('#ffb3c1'), 0, 0.53, backZ - 0.2));
      for (const s of [-1, 1]) add(mesh(rbox(0.05, 0.3, 0.025, 0.012), m, s * 0.09, 0.66, frontZ, { cast: false }));
    } else if (cfg.back === 'cape') {
      const cape = add(mesh(rbox(0.48, 0.56, 0.04, 0.02), mat('#ff6f91'), 0, 0.52, backZ - 0.04));
      cape.rotation.x = 0.1;
      add(mesh(rbox(0.42, 0.05, (frontZ - backZ) + 0.06, 0.02), mat('#ff6f91'), 0, 0.8, (frontZ + backZ) / 2, { cast: false }));
    } else if (cfg.back === 'wings') {
      const m = new THREE.MeshLambertMaterial({ color: '#d9c8ff', transparent: true, opacity: 0.85 });
      wings = [-1, 1].map((s) => {
        const pivot = new THREE.Group();
        pivot.position.set(s * 0.1, 0.62, backZ - 0.04); // low and wide enough to show past long hair
        pivot.scale.setScalar(1.1);
        pivot.add(mesh(rbox(0.46, 0.42, 0.03, 0.14), m, s * 0.24, 0.1, 0, { cast: false }));
        pivot.add(mesh(rbox(0.3, 0.28, 0.03, 0.1), mat('#ffc8dd'), s * 0.18, -0.2, 0, { cast: false }));
        pivot.userData.side = s;
        av.body.add(pivot);
        return pivot;
      });
    }
  }
  av.root.traverse((o) => { if (o.isMesh) o.userData.avatar = true; });
  return wings;
}

// The new hair reaches about 0.92 up the head, 0.65 out to the sides and 0.6 back (head space), so
// these hats are sized to sit over it, like avatar-soft.js's own beanie.
function addSoftHat(head, hat) {
  const add = (o) => { head.add(o); return o; };
  if (hat === 'cap') {
    add(mesh(rbox(1.36, 0.36, 1.26, 0.18, 3), mat('#ff8fa3'), 0, 0.88, -0.03));
    add(mesh(rbox(0.86, 0.06, 0.44, 0.03), mat('#ff6f91'), 0, 0.75, 0.7));
    add(mesh(rbox(0.13, 0.08, 0.13, 0.04), mat('#ffffff'), 0, 1.07, -0.03));
  } else if (hat === 'sunhat') {
    add(mesh(rbox(1.95, 0.06, 1.85, 0.03, 1), mat('#ffe2a8'), 0, 0.8, -0.03));
    add(mesh(rbox(1.36, 0.36, 1.26, 0.18, 3), mat('#ffe2a8'), 0, 0.97, -0.03));
    add(mesh(rbox(1.39, 0.09, 1.29, 0.05), mat('#ff8fa3'), 0, 0.86, -0.03, { cast: false }));
  } else if (hat === 'bunny') {
    for (const s of [-1, 1]) {
      const e = add(mesh(rbox(0.19, 0.52, 0.1, 0.09), mat('#ffffff'), s * 0.24, 1.14, -0.04));
      e.rotation.z = -s * 0.15;
      const inner = add(mesh(rbox(0.09, 0.36, 0.03, 0.04), mat('#ffb3c6'), s * 0.24, 1.12, 0.02, { cast: false }));
      inner.rotation.z = -s * 0.15;
    }
  }
}

function buildBlockyAvatar(cfg) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = mat(cfg.skin);
  const top = mat(cfg.top);
  const bottom = mat(cfg.bottom);
  const hair = mat(cfg.hairColor);
  const dark = mat('#2b2340');
  const shoe = mat(cfg.shoes || '#fdfdfd');
  const bStyle = cfg.bottomStyle || 'pants';

  const legs = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.14, 0.38, 0);
    if (bStyle === 'shorts') {
      pivot.add(mesh(rbox(0.21, 0.13, 0.23, 0.06), bottom, 0, -0.06, 0));
      pivot.add(mesh(rbox(0.17, 0.2, 0.19, 0.07), skin, 0, -0.18, 0));
    } else if (bStyle === 'skirt') {
      pivot.add(mesh(rbox(0.17, 0.3, 0.19, 0.07), skin, 0, -0.14, 0));
    } else {
      pivot.add(mesh(rbox(0.21, 0.3, 0.23, 0.08), bottom, 0, -0.15, 0));
    }
    pivot.add(mesh(rbox(0.25, 0.13, 0.31, 0.06), shoe, 0, -0.31, 0.03));
    body.add(pivot);
    return pivot;
  });
  body.add(mesh(rbox(0.64, 0.52, 0.45, 0.16, 3), top, 0, 0.62, 0));
  if (bStyle === 'skirt') body.add(mesh(rbox(0.74, 0.24, 0.55, 0.1, 3), bottom, 0, 0.38, 0));
  else body.add(mesh(rbox(0.6, 0.12, 0.43, 0.05), bottom, 0, 0.42, 0));
  if (cfg.topStyle === 'stripes') {
    const band = mat(cfg.top === '#ffffff' ? '#b49cff' : '#ffffff');
    for (const y of [0.56, 0.72]) body.add(mesh(rbox(0.655, 0.065, 0.462, 0.03), band, 0, y, 0, { cast: false }));
  } else if (cfg.topStyle === 'hoodie') {
    body.add(mesh(rbox(0.6, 0.24, 0.2, 0.1), top, 0, 0.86, -0.25));
    body.add(mesh(rbox(0.34, 0.14, 0.04, 0.04), top, 0, 0.5, 0.235, { cast: false }));
    for (const s of [-1, 1]) body.add(mesh(rbox(0.03, 0.16, 0.02, 0.01), mat('#ffffff'), s * 0.08, 0.76, 0.232, { cast: false }));
  }
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.39, 0.82, 0);
    pivot.add(mesh(rbox(0.18, 0.34, 0.2, 0.08), top, 0, -0.14, 0));
    pivot.add(mesh(rbox(0.17, 0.14, 0.18, 0.07), skin, 0, -0.35, 0));
    body.add(pivot);
    return pivot;
  });
  const wings = addBack(body, cfg.back);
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

  addHair(head, cfg.hair, hair, cfg.hat);
  addHat(head, cfg.hat, hair);
  addGlasses(head, cfg.glasses);

  root.traverse((o) => { if (o.isMesh) o.userData.avatar = true; });
  return { root, body, legs, arms, head, eyes, wings };
}

// Glasses are a see-through picture in front of the eyes, plus little arms back to the ears.
const glassesTex = new Map();
function glassesTexture(style) {
  if (glassesTex.has(style)) return glassesTex.get(style);
  const t = canvasTexture(256, 112, (c, w, h) => {
    const look = {
      round: { line: '#3f3a52', lens: 'rgba(200,230,255,0.25)' },
      star: { line: '#ffbf3c', lens: 'rgba(255,236,170,0.35)' },
      heart: { line: '#ff5c8a', lens: 'rgba(255,170,200,0.35)' },
      sun: { line: '#2b2340', lens: 'rgba(43,35,64,0.88)' },
    }[style];
    c.lineWidth = 12;
    c.lineJoin = 'round';
    c.strokeStyle = look.line;
    c.fillStyle = look.lens;
    const shape = (cx, cy, r) => {
      c.beginPath();
      if (style === 'star') {
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const rr = k % 2 ? r * 0.55 : r * 1.12;
          c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        c.closePath();
      } else if (style === 'heart') {
        c.moveTo(cx, cy + r * 0.95);
        c.bezierCurveTo(cx - r * 1.5, cy - r * 0.1, cx - r * 0.9, cy - r * 1.25, cx, cy - r * 0.45);
        c.bezierCurveTo(cx + r * 0.9, cy - r * 1.25, cx + r * 1.5, cy - r * 0.1, cx, cy + r * 0.95);
      } else if (style === 'sun') {
        c.roundRect(cx - r * 1.1, cy - r * 0.75, r * 2.2, r * 1.5, r * 0.5);
      } else {
        c.arc(cx, cy, r, 0, Math.PI * 2);
      }
      c.fill();
      c.stroke();
    };
    shape(w * 0.27, h / 2, 40);
    shape(w * 0.73, h / 2, 40);
    c.beginPath();
    c.moveTo(w * 0.27 + 44, h / 2 - 6);
    c.quadraticCurveTo(w / 2, h / 2 - 22, w * 0.73 - 44, h / 2 - 6);
    c.stroke();
  });
  glassesTex.set(style, t);
  return t;
}
function addGlasses(head, style, faceZ = 0.43) {
  if (!style || style === 'none') return;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.35), new THREE.MeshLambertMaterial({ map: glassesTexture(style), transparent: true, depthWrite: false }));
  face.position.set(0, 0.41, faceZ + 0.022);
  head.add(face);
  const arm = mat(style === 'star' ? '#ffbf3c' : style === 'heart' ? '#ff5c8a' : '#3f3a52');
  for (const s of [-1, 1]) head.add(mesh(rbox(0.03, 0.035, 0.42, 0.012), arm, s * 0.5, 0.44, faceZ - 0.21, { cast: false }));
}

// Things worn on the back. Wings come back so the room can flutter them.
function addBack(body, back) {
  if (back === 'backpack') {
    const m = mat('#ff8fa3');
    body.add(mesh(rbox(0.5, 0.5, 0.24, 0.1, 3), m, 0, 0.62, -0.34));
    body.add(mesh(rbox(0.36, 0.18, 0.07, 0.04), mat('#ffb3c1'), 0, 0.5, -0.47));
    for (const s of [-1, 1]) body.add(mesh(rbox(0.07, 0.44, 0.03, 0.015), m, s * 0.17, 0.64, 0.232, { cast: false }));
  } else if (back === 'cape') {
    const cape = mesh(rbox(0.72, 0.66, 0.05, 0.02), mat('#ff6f91'), 0, 0.5, -0.27);
    cape.rotation.x = 0.12;
    body.add(cape);
    body.add(mesh(rbox(0.7, 0.07, 0.5, 0.03), mat('#ff6f91'), 0, 0.84, -0.02, { cast: false }));
  } else if (back === 'wings') {
    const m = new THREE.MeshLambertMaterial({ color: '#d9c8ff', transparent: true, opacity: 0.85 });
    const wings = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.08, 0.7, -0.24);
      const up = mesh(rbox(0.46, 0.42, 0.03, 0.14), m, s * 0.24, 0.1, 0, { cast: false });
      const low = mesh(rbox(0.3, 0.28, 0.03, 0.1), mat('#ffc8dd'), s * 0.18, -0.2, 0, { cast: false });
      pivot.add(up, low);
      pivot.userData.side = s;
      body.add(pivot);
      return pivot;
    });
    return wings;
  }
  return null;
}

function addHair(head, style, m, hat) {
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
    if (!['cap', 'beanie', 'sunhat'].includes(hat)) add(rbox(0.22, 0.22, 0.24, 0.1), -0.12, 0.96, 0.18, 0.5); // tuft, unless a hat covers it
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
  } else if (hat === 'cap') {
    head.add(mesh(rbox(1.06, 0.3, 0.96, 0.15, 3), mat('#ff8fa3'), 0, 0.88, -0.02));
    head.add(mesh(rbox(0.8, 0.06, 0.42, 0.03), mat('#ff6f91'), 0, 0.76, 0.58));
    head.add(mesh(rbox(0.12, 0.08, 0.12, 0.04), mat('#ffffff'), 0, 1.05, -0.02));
  } else if (hat === 'sunhat') {
    head.add(mesh(rbox(1.62, 0.06, 1.52, 0.03, 1), mat('#ffe2a8'), 0, 0.8, 0));
    head.add(mesh(rbox(1.04, 0.34, 0.94, 0.16, 3), mat('#ffe2a8'), 0, 0.97, -0.02));
    head.add(mesh(rbox(1.07, 0.09, 0.97, 0.04), mat('#ff8fa3'), 0, 0.86, -0.02, { cast: false }));
  } else if (hat === 'bunny') {
    for (const s of [-1, 1]) {
      const e = mesh(rbox(0.19, 0.52, 0.1, 0.09), mat('#ffffff'), s * 0.22, 1.12, -0.04);
      e.rotation.z = -s * 0.15;
      head.add(e);
      const inner = mesh(rbox(0.09, 0.36, 0.03, 0.04), mat('#ffb3c6'), s * 0.22, 1.1, 0.02, { cast: false });
      inner.rotation.z = -s * 0.15;
      head.add(inner);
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
export function buildFurniture(id) {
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
    case 'desk': {
      add(rbox(1.42, 0.08, 0.86, 0.03), wood, 0, 0.74, 0, { receive: true });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(rbox(0.07, 0.7, 0.07, 0.02), wood, sx * 0.63, 0.35, sz * 0.36);
      add(rbox(0.42, 0.34, 0.76, 0.05), mat('#f3d2b1'), 0.45, 0.5, 0);
      add(rbox(0.16, 0.04, 0.04, 0.02), mat('#ffffff'), 0.45, 0.5, 0.39, { cast: false });
      add(rbox(0.42, 0.04, 0.3, 0.02), mat('#7cc4ff'), -0.3, 0.8, 0.06, { cast: false });
      add(rbox(0.38, 0.03, 0.27, 0.02), mat('#ffffff'), -0.3, 0.825, 0.06, { cast: false });
      add(new THREE.CylinderGeometry(0.07, 0.06, 0.18, 10), mat('#ffd36b'), 0.4, 0.87, -0.2);
      for (const [x, c] of [[-0.02, '#ff8fa3'], [0.03, '#8fd6a8']]) add(rbox(0.025, 0.22, 0.025, 0.01), mat(c), 0.4 + x, 0.98, -0.2, { cast: false });
      break;
    }
    case 'chair': {
      const c = mat('#8fd6a8');
      add(rbox(0.58, 0.1, 0.56, 0.05), c, 0, 0.45, 0.02);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(rbox(0.06, 0.42, 0.06, 0.02), wood, sx * 0.23, 0.2, sz * 0.21);
      add(rbox(0.58, 0.5, 0.08, 0.06), c, 0, 0.78, -0.25);
      add(rbox(0.46, 0.08, 0.44, 0.04), mat('#c7f0d8'), 0, 0.52, 0.03, { cast: false });
      break;
    }
    case 'nightstand':
      add(rbox(0.78, 0.6, 0.7, 0.07), wood, 0, 0.3, 0);
      add(rbox(0.66, 0.22, 0.04, 0.04), mat('#f3d2b1'), 0, 0.38, 0.35, { cast: false });
      add(rbox(0.1, 0.06, 0.05, 0.02), mat('#ffffff'), 0, 0.38, 0.38, { cast: false });
      add(rbox(0.3, 0.3, 0.14, 0.07), mat('#b49cff'), -0.12, 0.75, -0.05);
      add(rbox(0.22, 0.22, 0.02, 0.1), mat('#ffffff'), -0.12, 0.76, 0.025, { cast: false });
      add(rbox(0.26, 0.06, 0.2, 0.02), mat('#ff8fa3'), 0.2, 0.63, 0.05);
      add(rbox(0.24, 0.06, 0.19, 0.02), mat('#ffd36b'), 0.2, 0.69, 0.05);
      break;
    case 'cushion':
      add(rbox(0.86, 0.22, 0.86, 0.11, 3), mat('#b49cff'), 0, 0.11, 0);
      add(rbox(0.1, 0.04, 0.1, 0.03), mat('#8c6cff'), 0, 0.225, 0, { cast: false });
      break;
    case 'teddy': {
      const fur = mat('#c98a5c');
      const light = mat('#f0c79b');
      add(rbox(0.3, 0.26, 0.24, 0.1), fur, 0, 0.14, 0);
      add(rbox(0.3, 0.26, 0.26, 0.1), fur, 0, 0.38, 0);
      for (const s of [-1, 1]) {
        add(rbox(0.1, 0.1, 0.06, 0.04), fur, s * 0.12, 0.53, -0.02);
        add(rbox(0.09, 0.14, 0.09, 0.04), fur, s * 0.17, 0.14, 0.08);
        add(rbox(0.04, 0.05, 0.02, 0.015), mat('#2b2340'), s * 0.065, 0.41, 0.13, { cast: false });
      }
      add(rbox(0.13, 0.08, 0.06, 0.03), light, 0, 0.34, 0.13, { cast: false });
      add(rbox(0.16, 0.06, 0.03, 0.02), mat('#ff6f91'), 0, 0.27, 0.12, { cast: false });
      break;
    }
    case 'globe': {
      add(rbox(0.3, 0.05, 0.3, 0.02), wood, 0, 0.025, 0);
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.3, 6), wood, 0, 0.18, 0);
      const ball = new THREE.Group();
      ball.add(mesh(new THREE.SphereGeometry(0.2, 18, 12), mat('#7cc4ff'), 0, 0, 0));
      for (const [a, b, w, h] of [[0.4, 0.3, 0.12, 0.1], [2.2, -0.2, 0.16, 0.12], [3.9, 0.5, 0.1, 0.08], [5.1, -0.4, 0.12, 0.09]]) {
        const land = mesh(rbox(w, h, 0.04, 0.02), mat('#8fd6a8'), Math.sin(a) * Math.cos(b) * 0.19, Math.sin(b) * 0.19, Math.cos(a) * Math.cos(b) * 0.19, { cast: false });
        land.lookAt(0, 0, 0);
        ball.add(land);
      }
      ball.position.y = 0.52;
      ball.rotation.z = 0.35;
      ball.userData.spin = true;
      g.add(ball);
      break;
    }
    case 'sofa': {
      const c = mat('#7cc4ff');
      add(rbox(1.9, 0.36, 0.86, 0.1), c, 0, 0.26, 0.02);
      add(rbox(1.9, 0.56, 0.24, 0.1), c, 0, 0.6, -0.32);
      for (const s of [-1, 1]) {
        add(rbox(0.24, 0.52, 0.86, 0.1), c, s * 0.83, 0.36, 0.02);
        add(rbox(0.66, 0.14, 0.6, 0.07), mat('#a9d6ff'), s * 0.35, 0.5, 0.06, { receive: true });
      }
      add(rbox(0.34, 0.3, 0.12, 0.08), mat('#ffd36b'), -0.5, 0.68, -0.16).rotation.z = 0.2;
      for (const sx of [-1, 1]) add(rbox(0.08, 0.08, 0.08, 0.03), wood, sx * 0.86, 0.04, 0.34);
      break;
    }
    case 'cactus': {
      add(rbox(0.34, 0.3, 0.34, 0.08), mat('#ffd36b'), 0, 0.15, 0);
      const c = mat('#6cc28a');
      add(rbox(0.18, 0.5, 0.18, 0.09), c, 0, 0.52, 0);
      add(rbox(0.12, 0.08, 0.1, 0.04), c, -0.13, 0.5, 0);
      add(rbox(0.1, 0.18, 0.1, 0.05), c, -0.18, 0.6, 0);
      add(rbox(0.12, 0.08, 0.1, 0.04), c, 0.13, 0.62, 0);
      add(rbox(0.1, 0.14, 0.1, 0.05), c, 0.18, 0.7, 0);
      add(rbox(0.08, 0.06, 0.08, 0.03), mat('#ff8fb0'), 0, 0.8, 0, { cast: false });
      break;
    }
    case 'telescope': {
      const leg = mat('#3f3a52');
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const l = add(rbox(0.05, 0.9, 0.05, 0.02), leg, Math.sin(a) * 0.18, 0.43, Math.cos(a) * 0.18);
        l.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
      }
      const tube = new THREE.Group();
      tube.add(mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.95, 16), mat('#b49cff'), 0, 0.1, 0));
      tube.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 16), mat('#ffd36b'), 0, 0.56, 0));
      tube.add(mesh(rbox(0.16, 0.16, 0.16, 0.06), mat('#3f3a52'), 0, -0.2, 0));
      tube.position.set(0, 0.92, -0.05);
      tube.rotation.x = -0.9;
      g.add(tube);
      break;
    }
    case 'catbed': {
      add(rbox(0.86, 0.2, 0.86, 0.1, 3), mat('#ff9fb4'), 0, 0.1, 0);
      add(rbox(0.66, 0.06, 0.66, 0.06), mat('#ffe3ea'), 0, 0.2, 0, { receive: true });
      const cat = mat('#ffb067');
      add(rbox(0.42, 0.22, 0.28, 0.1), cat, 0, 0.32, 0);
      add(rbox(0.28, 0.24, 0.24, 0.09), cat, 0.22, 0.46, 0.06);
      for (const s of [-1, 1]) {
        const e = add(rbox(0.09, 0.09, 0.05, 0.02), cat, 0.22 + s * 0.08, 0.6, 0.06);
        e.rotation.z = Math.PI / 4;
        add(rbox(0.035, 0.02, 0.02, 0.008), mat('#2b2340'), 0.22 + s * 0.06, 0.48, 0.185, { cast: false });
      }
      add(rbox(0.06, 0.03, 0.02, 0.01), mat('#ff8fb0'), 0.22, 0.44, 0.185, { cast: false });
      const tail = new THREE.Group();
      tail.add(mesh(rbox(0.06, 0.06, 0.3, 0.03), cat, 0, 0, -0.15));
      tail.position.set(-0.2, 0.3, -0.06);
      tail.userData.wag = true;
      g.add(tail);
      break;
    }
    case 'tent': {
      const a = mat('#ffd36b');
      const b = mat('#ff8fa3');
      for (const s of [-1, 1]) {
        const panel = add(rbox(0.06, 1.15, 1.3, 0.03), s < 0 ? a : b, s * 0.36, 0.52, 0);
        panel.rotation.z = s * 0.58;
      }
      add(rbox(0.06, 0.06, 1.4, 0.02), wood, 0, 1.02, 0);
      add(rbox(1.3, 0.04, 1.3, 0.02, 1), mat('#fff5fa'), 0, 0.02, 0, { cast: false, receive: true });
      add(rbox(0.04, 0.3, 0.04, 0.01), wood, 0, 1.2, 0.6);
      add(rbox(0.2, 0.13, 0.02, 0.02), mat('#8fd6a8'), 0.1, 1.28, 0.6);
      break;
    }
    default:
      add(rbox(0.4, 0.4, 0.4, 0.1), mat('#cccccc'), 0, 0.2, 0);
  }
  return g;
}

