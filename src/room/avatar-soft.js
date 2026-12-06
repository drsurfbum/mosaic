// Mosaic "My Room" character, soft vinyl-toy pass.
// Drop-in for buildAvatar / addHair / addHat in src/room/engine.js:
// same palettes, same cfg, same pivots (legs 0.38, arms 0.82, head 0.86), same size (~1.4 tall),
// same return value { root, body, legs, arms, head, eyes } so walking, blinking and recoloring keep working.
//
// What changed, in short:
//  - Proportions of a vinyl figure: head half the height, a rounded cube; small slim body.
//  - Face: big glossy domed eyes with catchlights, a lash flick, thin brows, a button nose,
//    soft fading blush and a rounded smile. Each one is moulded onto the head's curve.
//  - Hair: a sculpted shell per style (soft dome, vertical locks, a side part, scalloped ends), plus a kit
//    of chunky pieces for the newer styles: tufts, flat locks, round curls, a plait, and a see-through fade
//    instead of stacked boxes. Puffs, bun and cloud use lumpy spheres.
//  - Body ('girl' and 'boy'): one smooth surface drawn in code (see CLEAN below): torso, neck, arms,
//    mitten hands and legs melt into each other; T-shirt and shorts are cut into it along clean lines.
//    Six bones on the app's pivots bend it. 'soft' is the earlier, squatter body.
//  - Materials: satin MeshStandardMaterial (roughness per part) instead of matte Lambert.
// Units: 1 = the room's floor unit.

import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SKIN = ['#ffe3cc', '#f7cfa8', '#e5ad82', '#c98a5c', '#91603f', '#5f3c27'];
export const HAIR_COLORS = ['#2e211b', '#5b3b24', '#a86a2c', '#ecc777', '#d9582f', '#f4a7c8', '#8fb8ff', '#b9a2ff'];
// `set` says which reference sheet a style came from; every style fits every figure.
export const HAIR_STYLES = [
  { id: 'bob', name: 'Bob', set: 'girl' },
  { id: 'long', name: 'Long', set: 'girl' },
  { id: 'pigtails', name: 'Puffs', set: 'girl' },
  { id: 'bun', name: 'Bun', set: 'girl' },
  { id: 'pixie', name: 'Pixie', set: 'girl' },
  { id: 'curtain', name: 'Curtain bangs', set: 'girl' },
  { id: 'bangs', name: 'Front bangs', set: 'girl' },
  { id: 'wavy', name: 'Wavy', set: 'girl' },
  { id: 'curly', name: 'Curly', set: 'girl' },
  { id: 'shag', name: 'Shag', set: 'girl' },
  { id: 'halfup', name: 'Half up', set: 'girl' },
  { id: 'braid', name: 'Braid', set: 'girl' },
  { id: 'cloud', name: 'Cloud', set: 'girl' },
  { id: 'short', name: 'Short', set: 'boy' },
  { id: 'crop', name: 'Textured crop', set: 'boy' },
  { id: 'sweep', name: 'Side sweep', set: 'boy' },
  { id: 'slick', name: 'Slick back', set: 'boy' },
  { id: 'quiff', name: 'Quiff', set: 'boy' },
  { id: 'curlytop', name: 'Curly top', set: 'boy' },
  { id: 'flow', name: 'Flow', set: 'boy' },
  { id: 'mop', name: 'Mop top', set: 'boy' },
  { id: 'buzz', name: 'Buzz cut', set: 'boy' },
];
export const TOPS = ['#ff8fa3', '#ffc46b', '#8fd6a8', '#7cc4ff', '#b49cff', '#ffffff', '#3f3a52'];
export const BOTTOMS = ['#5566d9', '#3f3a52', '#f4a7c8', '#8fd6a8', '#ffc46b', '#ffffff'];
export const HATS = [
  { id: 'none', name: 'None' },
  { id: 'bow', name: 'Bow' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'headphones', name: 'Headphones', goal: 'timing' },
  { id: 'catears', name: 'Cat ears', goal: 'friend' },
  { id: 'flowers', name: 'Flower crown', goal: 'real' },
];
// Body shapes. 'girl' and 'boy' are drawn in code: clean round shapes with a vinyl figure's proportions.
// 'soft' is the earlier, squatter code-built body. The sculpted figures made from the bought STLs are
// optional: load figures-data.js and pass it to addSculptFigures() to get 'girl-sculpt' and 'boy-sculpt'.
export const FIGURES = [
  { id: 'girl', name: 'Girl' },
  { id: 'boy', name: 'Boy' },
  { id: 'soft', name: 'Soft' },
];
const SCULPTS = {};
export function addSculptFigures(data) {
  for (const [k, d] of Object.entries(data)) {
    const id = k + '-sculpt';
    if (!SCULPTS[id]) FIGURES.push({ id, name: k[0].toUpperCase() + k.slice(1) + ' (sculpt)' });
    SCULPTS[id] = d;
  }
}
export const DEFAULT_AVATAR = { figure: 'girl', skin: SKIN[1], hair: 'bob', hairColor: HAIR_COLORS[1], top: TOPS[4], bottom: BOTTOMS[0], hat: 'none' };

// ---------- tuning knobs (everything soft-specific lives here)
export const SOFT = {
  // Vinyl-figure proportions: the head is half the height and about 1.4x as wide as it is tall.
  head: { a: 0.59, b: 0.43, c: 0.49, p: 3.9, jaw: 0.04, cy: 0.43 }, // half-width, half-height, half-depth, squareness (2 = egg, 4 = box), jaw taper
  eye: { x: 0.25, y: 0.39, rx: 0.085, ry: 0.108, dome: 0.024, color: '#1d1a2b' },
  lashes: true,
  brow: { y: 0.565, w: 0.075, lift: 0.012, r: 0.011 },
  nose: { y: 0.325, rx: 0.03, ry: 0.022, dome: 0.02 },
  smile: { y: 0.262, w: 0.05, depth: 0.03, r: 0.012 },
  blush: { x: 0.36, y: 0.28, rx: 0.092, ry: 0.054, color: '#ff7f9c', alpha: 0.68 },
  // Torso + hips in one piece: a slim pear, [y, half-width, half-depth] from the crotch up to under the chin.
  body: {
    z: -0.05, q: 2.6, waist: 0.45,
    profile: [
      [0.25, 0, 0], [0.256, 0.09, 0.055], [0.276, 0.17, 0.1], [0.315, 0.228, 0.128], [0.37, 0.248, 0.138],
      [0.44, 0.232, 0.132], [0.52, 0.2, 0.122], [0.61, 0.188, 0.118], [0.7, 0.2, 0.12], [0.78, 0.222, 0.12],
      [0.85, 0.205, 0.108], [0.9, 0.13, 0.075], [0.915, 0, 0],
    ],
  },
  // Long thin arms that hang away from the body, fists at hip height. Points are world [x (right side), y, z];
  // the first one sits inside the torso under the shoulder so the arm grows out of the body.
  arm: { path: [[0.15, 0.83, -0.05], [0.24, 0.785, -0.04], [0.335, 0.63, -0.005], [0.425, 0.49, 0.045]], r0: 0.07, r1: 0.05, fist: [0.455, 0.42, 0.065] },
  leg: { x: 0.165, r: 0.078 },
  shoe: { x: 0.215, w: 0.17, h: 0.085, l: 0.255, z: 0.05 },
  rough: { skin: 0.55, hair: 0.42, cloth: 0.75, shoe: 0.6, eye: 0.12 },
  figureHairRoom: 1.06, // boy/girl: hair and hats a little wider than the head, to clear the ears
  figureMouth: true, // boy/girl: add the small painted smile (the sculpts have none)
};

// ---------- small math
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smoothstep = (a, b, t) => { const u = clamp01((t - a) / (b - a)); return u * u * (3 - 2 * u); };
const PI = Math.PI;

// Radially project a direction onto a superellipsoid |x/a|^p + |y/b|^p + |z/c|^p = 1.
function sePoint(dx, dy, dz, a, b, c, p) {
  const s = Math.pow(Math.pow(Math.abs(dx) / a, p) + Math.pow(Math.abs(dy) / b, p) + Math.pow(Math.abs(dz) / c, p), -1 / p);
  return [dx * s, dy * s, dz * s];
}

// Weld seams and give smooth normals.
function finish(geo) {
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const g = mergeVertices(geo, 1e-5);
  g.computeVertexNormals();
  return g;
}

// Make sure triangles face outward (positive signed volume).
function orient(geo) {
  const p = geo.attributes.position, ix = geo.index.array;
  let v = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2]);
    v += a.dot(b.cross(c));
  }
  if (v < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  return geo;
}

const geoCache = new Map();
const cached = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };

// A soft pillow: superellipsoid with optional taper at the bottom (jaw) or top (shoulders),
// and an optional lumpiness function for puffs and clouds.
function blob(a, b, c, p = 2.6, { jaw = 0, top = 0, bumps = null, ws = Math.max(a, c) < 0.15 ? 16 : 24, hs = Math.max(a, c) < 0.15 ? 12 : 16, key = '' } = {}) {
  return cached(`blob|${a}|${b}|${c}|${p}|${jaw}|${top}|${ws}|${hs}|${key}`, () => {
    const geo = new THREE.SphereGeometry(1, ws, hs);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const d = new THREE.Vector3().fromBufferAttribute(pos, i).normalize();
      let [x, y, z] = sePoint(d.x, d.y, d.z, a, b, c, p);
      const kx = taperAt(y, b, jaw, top);
      x *= kx; z *= 1 - (1 - kx) * 0.5;
      if (bumps) { const m = 1 + bumps(d); x *= m; y *= m; z *= m; }
      pos.setXYZ(i, x, y, z);
    }
    return finish(geo);
  });
}
function taperAt(y, b, jaw, top) {
  const t = y / b;
  if (t < 0) return 1 - jaw * t * t;
  return 1 - top * t * t;
}

// Lumpy sphere for puffs, buns and clouds. lobes: number of bumps around, amp: how lumpy.
function puff(r, { lobes = 5, amp = 0.07, squash = 1, seed = 0 } = {}) {
  return blob(r, r * squash, r, 2, {
    key: `puff${lobes}|${amp}|${seed}`, ws: r < 0.15 ? 18 : 26, hs: r < 0.15 ? 14 : 18,
    bumps: (d) => amp * (Math.sin(lobes * Math.atan2(d.z, d.x) + seed) * 0.6 + Math.sin(lobes * 1.3 * d.y + seed * 2) * 0.4) * (1 - Math.abs(d.y) * 0.5),
  });
}

// ---------- the head surface, analytically, so face parts can sit exactly on it
let H = SOFT.head, HKEY = 'soft'; // the head being built; HKEY keeps cached face parts apart per head
function headK(yy) { return taperAt(yy, H.b, H.jaw, 0); }
function headF(x, y, z) {
  const yy = y - H.cy, kx = headK(yy), kz = 1 - (1 - kx) * 0.5;
  return Math.pow(Math.abs(x / (H.a * kx)), H.p) + Math.pow(Math.abs(yy / H.b), H.p) + Math.pow(Math.abs(z / (H.c * kz)), H.p);
}
function faceZ(x, y) { // front surface z at head-local (x, y)
  const yy = y - H.cy, kx = headK(yy), kz = 1 - (1 - kx) * 0.5;
  const inner = 1 - Math.pow(Math.abs(x / (H.a * kx)), H.p) - Math.pow(Math.abs(yy / H.b), H.p);
  return inner <= 0 ? 0 : H.c * kz * Math.pow(inner, 1 / H.p);
}
function faceNormal(x, y, z) {
  const e = 1e-3;
  return new THREE.Vector3(
    headF(x + e, y, z) - headF(x - e, y, z),
    headF(x, y + e, z) - headF(x, y - e, z),
    headF(x, y, z + e) - headF(x, y, z - e),
  ).normalize();
}
function onFace(x, y, lift) {
  const z = faceZ(x, y);
  const n = faceNormal(x, y, z);
  return new THREE.Vector3(x, y, z).addScaledVector(n, lift);
}

// A patch moulded onto the face: ellipse at (cx, cy), radii rx/ry, raised by `lift`, domed by `dome`.
// alpha(r) adds a per-vertex fade (r = 0 centre .. 1 edge), used for blush.
function facePatch(cx, cy, rx, ry, { lift = 0.006, dome = 0, rot = 0, alpha = null, rings = Math.max(rx, ry) < 0.04 ? 2 : 5, segs = Math.max(rx, ry) < 0.04 ? 14 : 24 } = {}) {
  return cached(`patch|${HKEY}|${cx}|${cy}|${rx}|${ry}|${lift}|${dome}|${rot}|${!!alpha}`, () => {
    const verts = [], cols = [], idx = [];
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const push = (u, v) => {
      const r = Math.min(1, Math.hypot(u, v));
      const x = cx + (u * rx) * cr - (v * ry) * sr;
      const y = cy + (u * rx) * sr + (v * ry) * cr;
      const p = onFace(x, y, lift + dome * Math.sqrt(Math.max(0, 1 - r * r)));
      verts.push(p.x, p.y, p.z);
      if (alpha) cols.push(1, 1, 1, alpha(r));
    };
    push(0, 0);
    for (let i = 1; i <= rings; i++) {
      const r = i / rings;
      for (let j = 0; j < segs; j++) { const a = (j / segs) * 2 * PI; push(Math.cos(a) * r, Math.sin(a) * r); }
    }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + j, 1 + ((j + 1) % segs));
    for (let i = 1; i < rings; i++) {
      const a0 = 1 + (i - 1) * segs, a1 = 1 + i * segs;
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        idx.push(a0 + j, a1 + j, a1 + j1, a0 + j, a1 + j1, a0 + j1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    if (alpha) g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

// A tube that follows the face (smile, brows, lashes). pts: [[x, y], ...] in head space.
// shape(t, len) returns the radius multiplier along the tube.
const roundEnds = (r) => (t, len) => { const e = Math.min(0.5, r / len); const u = Math.max(0, (Math.abs(2 * t - 1) - (1 - 2 * e)) / (2 * e)); return Math.sqrt(Math.max(0, 1 - u * u)); };
const pointyEnd = (t) => Math.pow(Math.sin(PI * t), 0.6); // thin at both ends (brows)
const taperTip = (t) => Math.sqrt(Math.max(0, 1 - t)) * Math.min(1, 0.5 + t * 5); // thick root, sharp tip (lashes)
function faceTube(pts, radius, { lift = 0.006, shape = null, segs = 18, radial = 7, key = '' } = {}) {
  return cached(`tube|${HKEY}|${key}|${JSON.stringify(pts)}|${radius}|${lift}`, () => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => onFace(x, y, lift)));
    const len = curve.getLength();
    const frames = curve.computeFrenetFrames(segs, false);
    const verts = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, P = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i];
      const r = radius * (shape ? shape(t, len) : 1);
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * 2 * PI, c = Math.cos(a) * r, s = Math.sin(a) * r;
        verts.push(P.x + N.x * c + B.x * s, P.y + N.y * c + B.y * s, P.z + N.z * c + B.z * s);
      }
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
      const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = a + radial, d = b + radial;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    return finish(orient(g));
  });
}

// ---------- hair: one sculpted shell
// Hair is a thick dome around the head that drops straight down as a "skirt" and is cut at a hairline.
// hairline(theta) gives the local y where the hair ends at each angle around the head
// (theta = atan2(x, z): 0 = front centre, +PI/2 = the character's left side, +-PI = back).
// skirt(depthBelowEquator, theta) scales the skirt outwards (>1) or inwards (<1).
function ringSpline(points) { // periodic Catmull-Rom over [-PI, PI)
  const n = points.length;
  const P = (k) => { const m = ((k % n) + n) % n; return [points[m][0] + Math.floor(k / n) * 2 * PI, points[m][1]]; };
  return (t) => {
    t = ((((t + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI;
    let i = n - 1;
    for (let k = 0; k < n; k++) if (points[k][0] <= t) i = k;
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    let tt = t; if (tt < p1[0]) tt += 2 * PI;
    const u = (tt - p1[0]) / (p2[0] - p1[0]);
    const u2 = u * u, u3 = u2 * u;
    return 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);
  };
}
// Mirror [theta >= 0, y] points onto both sides; extra asymmetric points can be added.
const mirror = (pts) => {
  const all = [];
  for (const [t, y] of pts) { all.push([t, y]); if (t > 0 && t < PI) all.push([-t, y]); }
  return all.sort((a, b) => a[0] - b[0]);
};

// The head the hair is sculpted on, with a little room (see FIT_A / FIT_C further down).
const HUG = { a: 0.506, b: 0.446, c: 0.446, p: 3.7, cy: 0.43 };
function hugged(q, f) { // draw a point in toward the head's surface at its height, by fraction f
  if (!(f > 0)) return q;
  const r = Math.hypot(q[0], q[2]) || 1, sx = Math.abs(q[0] / r), sz = Math.abs(q[2] / r);
  const up = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(q[1] - HUG.cy) / HUG.b), HUG.p));
  const rh = Math.pow(up / (Math.pow(sx / HUG.a, HUG.p) + Math.pow(sz / HUG.c, HUG.p)), 1 / HUG.p);
  if (rh >= r) return q;
  const k = (r + (rh - r) * f) / r;
  return [q[0] * k, q[1], q[2] * k];
}
function hairShell(o) {
  const {
    key, A = 0.545, B = 0.475, C = 0.5, p = 3.0, cy = 0.45, cz = -0.015,
    hairline, skirt = () => 1, thick = 0.045, locks = 15, groove = 0.013, scallop = 0.017,
    part = { x: 0.13, w: 0.04, depth: 0.022 }, bumps = null, cols = 72, rowsOut = 20, rowsIn = 5,
    sweep = null, // (theta, s) -> how far the locks turn around the head on their way down (radians)
    lift = null, // (theta, u, s) -> extra height off the head, u = 0 at the crown .. 1 at the ends (s = the same as a distance)
    ends = null, // (theta) -> replaces the regular scallop: how far each spot hangs below the hairline
    twist = null, // (theta, s) -> turns the whole lock (surface, grooves and ends) around the head: waves
    hug = null, // (theta, h) -> 0..1, h = height above the hairline: draws the surface in onto the head, so an edge tapers away
  } = o;
  return cached(`hair|${key}`, () => {
    const verts = [];
    const perCol = rowsOut + 1 + 1 + rowsIn + 1;
    for (let j = 0; j < cols; j++) {
      const th = -PI + (j / cols) * 2 * PI;
      // dense outer profile at an angle: dome then skirt
      const profile = (t) => {
        const sx = Math.sin(t), sz = Math.cos(t), D = [];
        for (let k = 0; k <= 40; k++) {
          const ph = (k / 40) * PI / 2;
          const q = sePoint(Math.sin(ph) * sx, Math.cos(ph), Math.sin(ph) * sz, A, B, C, p);
          D.push([q[0], cy + q[1], cz + q[2]]);
        }
        const E = D[D.length - 1];
        for (let d = 0.02; d <= 1.6; d += 0.02) {
          const m = skirt(d, t);
          D.push([E[0] * m, cy - d, cz + (E[2] - cz) * m]);
        }
        return D;
      };
      const dense = profile(th);
      // cut at the (scalloped) hairline
      const hl = hairline(th) - (ends ? ends(th) : scallop * (0.35 + 0.65 * smoothstep(0.55, 1.1, Math.abs(th))) * Math.cos(locks * th));
      const cum = [0];
      let cut = dense.length - 1, cutFrac = 0;
      for (let k = 1; k < dense.length; k++) {
        cum.push(cum[k - 1] + Math.hypot(dense[k][0] - dense[k - 1][0], dense[k][1] - dense[k - 1][1], dense[k][2] - dense[k - 1][2]));
        if (dense[k][1] <= hl) { cut = k; cutFrac = (dense[k - 1][1] - hl) / (dense[k - 1][1] - dense[k][1]); break; }
      }
      const L = cum[cut - 1] + (cum[cut] - cum[cut - 1]) * cutFrac;
      const straight = (s) => { // point at arclength s
        let k = 1; while (k < cut && cum[k] < s) k++;
        const f = (s - cum[k - 1]) / Math.max(1e-9, cum[k] - cum[k - 1]);
        const a = dense[k - 1], b = dense[k];
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      };
      const turned = (s) => { // the same distance down the profile of a neighbouring angle
        const D = profile(th + twist(th, s));
        let acc = 0;
        for (let k = 1; k < D.length; k++) {
          const a = D[k - 1], b = D[k], seg = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
          if (acc + seg >= s) { const f = (s - acc) / Math.max(1e-9, seg); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
          acc += seg;
        }
        return D[D.length - 1];
      };
      const at = twist ? turned : straight;
      const shrink = (q, by) => { // move toward the shell centre by `by`
        const dx = q[0], dy = q[1] - cy, dz = q[2] - cz, l = Math.hypot(dx, dy, dz) || 1;
        return [q[0] - (dx / l) * by, q[1] - (dy / l) * by, q[2] - (dz / l) * by];
      };
      const col = [];
      for (let r = 0; r <= rowsOut; r++) {
        const s = (r / rowsOut) * L;
        let q = at(s);
        const down = smoothstep(0.08, 0.45, s);
        // locks: vertical grooves that grow in below the crown
        const hx = q[0], hz = q[2] - cz, hl2 = Math.hypot(hx, hz) || 1;
        const g = groove * down * Math.cos(locks * (th + (sweep ? sweep(th, s) : 0)));
        q = [q[0] + (hx / hl2) * g, q[1], q[2] + (hz / hl2) * g];
        if (lift) q = shrink(q, -lift(th, s / Math.max(L, 1e-6), s));
        // side part: a soft crease on top, front half only
        if (part) {
          const w = Math.exp(-Math.pow((q[0] - part.x) / part.w, 2)) * smoothstep(-0.25, 0.15, q[2] - cz) * (1 - smoothstep(0.25, 0.6, s / Math.max(L, 1e-6)));
          q = shrink(q, part.depth * w);
        }
        if (bumps) { const m = bumps(th, q[1] - cy); q = [q[0] * m, cy + (q[1] - cy) * m, cz + (q[2] - cz) * m]; }
        if (hug) q = hugged(q, hug(th, q[1] - hairline(th)));
        col.push(q);
      }
      // rounded rim, then the inner wall back up to the crown
      const last = col[rowsOut];
      const inner = (s) => { const q = shrink(at(s), thick); return hug ? hugged(q, hug(th, q[1] - hairline(th))) : q; };
      const inEnd = inner(L);
      col.push([(last[0] + inEnd[0]) / 2, (last[1] + inEnd[1]) / 2 - thick * 0.4 * (hug ? 1 - hug(th, 0) : 1), (last[2] + inEnd[2]) / 2]);
      for (let r = rowsIn; r >= 0; r--) col.push(inner((r / rowsIn) * L));
      for (const q of col) verts.push(q[0], q[1], q[2]);
    }
    const idx = [];
    for (let j = 0; j < cols; j++) {
      const j1 = (j + 1) % cols;
      for (let r = 0; r < perCol - 1; r++) {
        const a = j * perCol + r, b = j1 * perCol + r;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    return finish(orient(g));
  });
}

// ---------- the body: one surface built in horizontal rings from a side profile, so the waist split is a clean line
const catmull = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
function bodyProfile(u) { // u 0 (crotch) .. 1 (under the chin) -> [y, halfWidth, halfDepth]
  const P = SOFT.body.profile, n = P.length - 1;
  const f = u * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
  const g = (k) => P[Math.max(0, Math.min(n, k))];
  return [0, 1, 2].map((c) => catmull(g(i - 1)[c], g(i)[c], g(i + 1)[c], g(i + 2)[c], t));
}
function bodyShell(part) {
  return cached('body|' + part, () => {
    const Bd = SOFT.body, K = 36;
    let uw = 0.5;
    for (let k = 0; k <= 400; k++) if (bodyProfile(k / 400)[0] >= Bd.waist) { uw = k / 400; break; }
    const isTop = part === 'top';
    const lip = isTop ? 1.012 : 1; // shirt sits a touch proud of the shorts
    const u0 = isTop ? uw - 0.02 : 0, u1 = isTop ? 1 : uw;
    const rows = isTop ? 26 : 12;
    const verts = [], idx = [];
    for (let r = 0; r <= rows; r++) {
      const [y, w0, d0] = bodyProfile(u0 + (u1 - u0) * (r / rows));
      const w = Math.max(0, w0) * lip, d = Math.max(0, d0) * lip;
      for (let k = 0; k < K; k++) {
        const a = (k / K) * 2 * PI, sa = Math.sin(a), ca = Math.cos(a);
        verts.push(w * Math.sign(sa) * Math.pow(Math.abs(sa), 2 / Bd.q), y, Bd.z + d * Math.sign(ca) * Math.pow(Math.abs(ca), 2 / Bd.q));
      }
    }
    for (let r = 0; r < rows; r++) for (let k = 0; k < K; k++) {
      const a = r * K + k, b = r * K + ((k + 1) % K);
      idx.push(a, a + K, b, b, a + K, b + K);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    // orient() needs a closed shape; these pieces are open at the waist, so check one face instead
    const n = finish(g);
    const pos = n.attributes.position, nor = n.attributes.normal;
    let i = 0, best = -1;
    for (let j = 0; j < pos.count; j++) if (pos.getZ(j) > best) { best = pos.getZ(j); i = j; }
    if (nor.getZ(i) < 0) {
      const ix = n.index.array;
      for (let j = 0; j < ix.length; j += 3) { const tmp = ix[j + 1]; ix[j + 1] = ix[j + 2]; ix[j + 2] = tmp; }
      n.computeVertexNormals();
    }
    return n;
  });
}

// A tapered limb along a smooth curve (radius r0 at the start to r1 at the end, closed round at both ends).
function limbTube(key, pts, r0, r1) {
  return cached('limb|' + key, () => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const T = 18, R = 12;
    const g = new THREE.TubeGeometry(curve, T, 1, R, false);
    const pos = g.attributes.position, len = curve.getLength(), c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= T; i++) {
      const t = i / T;
      curve.getPointAt(t, c);
      const r = r0 + (r1 - r0) * t;
      const cap = roundEnds(r)(t, len);
      for (let j = 0; j <= R; j++) {
        const k = i * (R + 1) + j;
        v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r * Math.max(cap, 0.0)).add(c);
        pos.setXYZ(k, v.x, v.y, v.z);
      }
    }
    return finish(orient(g));
  });
}

// ---------- materials and meshes
const matCache = new Map();
function mat(color, rough = 0.6, extra) {
  const key = color + '|' + rough + (extra ? JSON.stringify(extra) : '');
  if (!matCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
    m.name = color;
    matCache.set(key, m);
  }
  return matCache.get(key);
}
function mesh(geo, material, x = 0, y = 0, z = 0, { cast = true, receive = false, name } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  if (name) m.name = name;
  return m;
}
const capsule = (r, len) => cached(`cap|${r}|${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 12));

// The face, moulded onto the current head (H): glossy eyes with catchlights, lash flick, brows,
// button nose, blush and smile. F holds the sizes and spots (SOFT, or a figure's version of it).
// Returns the Eyes group (the app squashes it to blink).
function addFace(head, skin, hair, F) {
  const R = SOFT.rough, E = F.eye;
  const eyes = new THREE.Group();
  eyes.name = 'Eyes';
  eyes.position.set(0, E.y, H.c);
  head.add(eyes);
  const eyeMat = mat(E.color, R.eye);
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  shine.name = '#ffffff';
  const inEyes = (geo, m) => mesh(geo, m, 0, -E.y, -H.c, { cast: false });
  for (const s of [-1, 1]) {
    const ex = s * E.x;
    eyes.add(inEyes(facePatch(ex, E.y, E.rx, E.ry, { lift: 0.004, dome: E.dome, rot: s * 0.06 }), eyeMat));
    // catchlights sit up and to the viewer's right on both eyes, like one light source
    eyes.add(inEyes(facePatch(ex + 0.028, E.y + 0.036, 0.024, 0.03, { lift: 0.004 + E.dome * 0.85, dome: 0.002, rot: 0.3 }), shine));
    eyes.add(inEyes(facePatch(ex - 0.03, E.y - 0.048, 0.011, 0.011, { lift: 0.004 + E.dome * 0.7, dome: 0.001 }), shine));
    if (F.lashes) {
      const ox = ex + s * E.rx * 0.78, oy = E.y + E.ry * 0.55;
      eyes.add(inEyes(faceTube([[ox, oy], [ox + s * 0.028, oy + 0.022], [ox + s * 0.048, oy + 0.034]], 0.011, { lift: 0.008, shape: taperTip, segs: 12, radial: 6, key: 'lash' }), eyeMat));
    }
    const Bw = F.brow;
    head.add(mesh(faceTube([[ex - Bw.w, Bw.y - 0.006], [ex, Bw.y + Bw.lift * 0.6], [ex + Bw.w, Bw.y - 0.002 + s * 0.006]], Bw.r, { lift: 0.006, shape: pointyEnd, segs: 14, radial: 6, key: 'brow' + s }), hair, 0, 0, 0, { cast: false }));
    const Bl = F.blush;
    const blushMat = mat(Bl.color, 0.8, { transparent: true, vertexColors: true, depthWrite: false, opacity: 1 });
    const b = mesh(facePatch(s * Bl.x, Bl.y, Bl.rx, Bl.ry, { lift: 0.003, alpha: (r) => Bl.alpha * Math.pow(1 - r, 1.6), rings: 4, segs: 20 }), blushMat, 0, 0, 0, { cast: false });
    b.renderOrder = 1;
    head.add(b);
  }
  const N = F.nose;
  head.add(mesh(facePatch(0, N.y, N.rx, N.ry, { lift: 0.002, dome: N.dome }), skin, 0, 0, 0, { cast: false }));
  const S = F.smile;
  const smilePts = [];
  for (let k = 0; k <= 6; k++) { const u = -1 + (2 * k) / 6; smilePts.push([u * S.w, S.y - S.depth * (1 - u * u)]); }
  head.add(mesh(faceTube(smilePts, S.r, { lift: 0.006, shape: roundEnds(S.r), key: 'smile' }), mat('#2b2340', 0.5), 0, 0, 0, { cast: false }));
  return eyes;
}

// ---------- the character
export function buildAvatar(cfg) {
  const figId = cfg.figure || DEFAULT_AVATAR.figure;
  if (CLEAN[figId]) return buildClean(cfg, figId);
  if (SCULPTS[figId]) return buildFigure(cfg, figId, SCULPTS[figId]);
  H = SOFT.head; HKEY = 'soft';
  FIT_TO = H;
  const R = SOFT.rough;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'Body';
  root.add(body);
  const skin = mat(cfg.skin, R.skin);
  const top = mat(cfg.top, R.cloth);
  const bottom = mat(cfg.bottom, R.cloth);
  const hair = mat(cfg.hairColor, R.hair);
  const shoe = mat('#fdfdfd', R.shoe);
  const sole = mat('#e4def0', R.shoe);

  const legs = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.name = s < 0 ? 'Leg_R' : 'Leg_L';
    pivot.position.set(s * 0.14, 0.38, 0);
    // Thin legs set wide, on big flat round shoes. Meshes move only in x/z inside the pivot,
    // so the walk swing (about x through the pivot) is unchanged.
    const L = SOFT.leg, Sh = SOFT.shoe;
    pivot.add(mesh(capsule(L.r, 0.15), bottom, s * (L.x - 0.14), -0.14, -0.04));
    pivot.add(mesh(blob(Sh.w, Sh.h, Sh.l, 2.4), shoe, s * (Sh.x - 0.14), Sh.h - 0.38, Sh.z));
    pivot.add(mesh(blob(Sh.w + 0.003, 0.022, Sh.l + 0.003, 3), sole, s * (Sh.x - 0.14), 0.022 - 0.38, Sh.z));
    body.add(pivot);
    return pivot;
  });
  // One continuous pear-shaped body. The shirt and shorts are the same surface split at the waist
  // (like paint on a vinyl toy), with the shirt a hair proud of it so it reads as a hem.
  body.add(mesh(bodyShell('top'), top));
  body.add(mesh(bodyShell('bottom'), bottom));
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.name = s < 0 ? 'Arm_R' : 'Arm_L';
    pivot.position.set(s * 0.378, 0.82, 0);
    // The arm grows out of the body: its root sits inside the torso just under the shoulder curve,
    // then it hangs down and away from the body, tapering to a round fist at hip height.
    // The pivot (and so the walk swing) is unchanged; only the shape inside it moved.
    const A = SOFT.arm, px = s * 0.378, py = 0.82;
    const local = ([x, y, z]) => [s * x - px, y - py, z];
    pivot.add(mesh(limbTube('arm' + s, A.path.map(local), A.r0, A.r1), top));
    const fist = mesh(blob(0.088, 0.1, 0.092, 2.3), skin, ...local(A.fist));
    fist.rotation.z = s * 0.35;
    pivot.add(fist);
    body.add(pivot);
    return pivot;
  });

  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 0.86, 0);
  body.add(head);
  head.add(mesh(blob(H.a, H.b, H.c, H.p, { jaw: H.jaw, ws: 36, hs: 26 }), skin, 0, H.cy, 0));

  const eyes = addFace(head, skin, hair, SOFT);

  addHair(head, cfg.hair, hair, cfg.hat);
  addHat(head, cfg.hat, hair, cfg.hair);

  root.traverse((o) => { if (o.isMesh) o.userData.avatar = true; });
  return { root, body, legs, arms, head, eyes };
}

// ---------- hair styles
// Hairlines are local y (head pivot = 0, chin ~0, crown ~0.93). Eyes reach up to ~0.5, brows ~0.57.
const FRINGE = [[-0.5, 0.7], [-0.2, 0.66], [0.1, 0.6], [0.4, 0.57]]; // side-swept, lower on the left
const withFringe = (sides) => ringSpline([...mirror(sides).filter(([t]) => Math.abs(t) > 0.62), ...FRINGE].sort((a, b) => a[0] - b[0]));

export const HAIR_SHAPES = {
  bob: () => hairShell({
    key: 'bob',
    hairline: withFringe([[0.68, 0.5], [0.95, 0.24], [1.3, 0.17], [2.2, 0.17], [PI, 0.16]]),
    skirt: (d) => 1 + 0.035 * smoothstep(0, 0.12, d) - 0.03 * smoothstep(0.2, 0.3, d),
  }),
  long: () => hairShell({
    key: 'long',
    hairline: withFringe([[0.68, 0.5], [0.95, 0.15], [1.3, -0.2], [2.2, -0.26], [PI, -0.28]]),
    skirt: (d, th) => {
      const back = smoothstep(1.7, 2.6, Math.abs(th)); // pull the back hair in toward the shoulders
      return 1 + 0.03 * smoothstep(0, 0.15, d) + 0.05 * smoothstep(0.35, 0.7, d) * (1 - back) - 0.16 * back * smoothstep(0.35, 0.6, d);
    },
    rowsOut: 26,
  }),
  pigtails: () => hairShell({
    key: 'pig', locks: 18, groove: 0.008, scallop: 0.01, part: { x: 0, w: 0.03, depth: 0.02 },
    hairline: ringSpline(mirror([[0, 0.67], [0.35, 0.64], [0.75, 0.56], [1.2, 0.42], [2.0, 0.28], [PI, 0.24]])),
  }),
  bun: () => hairShell({
    key: 'bun', locks: 20, groove: 0.007, scallop: 0.008, part: null,
    hairline: ringSpline(mirror([[0, 0.68], [0.4, 0.66], [0.8, 0.56], [1.2, 0.42], [2.0, 0.28], [PI, 0.24]])),
  }),
  short: () => hairShell({
    key: 'short', A: 0.535, B: 0.465, C: 0.49, locks: 17, groove: 0.009, scallop: 0.014,
    hairline: ringSpline(mirror([[0, 0.66], [0.4, 0.64], [0.8, 0.56], [1.2, 0.44], [2.0, 0.27], [PI, 0.22]])),
  }),
  cloud: () => hairShell({
    key: 'cloud', A: 0.6, B: 0.5, C: 0.55, cy: 0.48, cz: -0.06, locks: 9, groove: 0.0, scallop: 0.03, part: null,
    hairline: ringSpline(mirror([[0, 0.64], [0.45, 0.62], [0.85, 0.5], [1.3, 0.38], [2.0, 0.28], [PI, 0.26]])),
    bumps: (th, y) => 1 + 0.045 * Math.cos(9 * th) * smoothstep(-0.1, 0.25, y) + 0.03 * Math.sin(5 * th + 1),
  }),
};

// ---------- hair kit: pieces for the styles below
// Everything here is in hair space (the 0.98-wide head the shells were sculpted on). A style made of
// several pieces is merged into one mesh, so it costs one draw call however many locks it has.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const DOME = { A: 0.545, B: 0.475, C: 0.5, p: 3.0, cy: 0.45, cz: -0.015 }; // the standard hair shell
// Point on a hair shell at angle th around the head and height y, pushed outward by `out`.
function domeAt(th, y, out = 0, D = DOME) {
  const yy = Math.max(0, y - D.cy);
  const top = Math.max(1e-4, 1 - Math.pow(Math.min(1, yy / D.B), D.p));
  const sx = Math.sin(th), sz = Math.cos(th);
  const r = Math.pow(top / (Math.pow(Math.abs(sx) / D.A, D.p) + Math.pow(Math.abs(sz) / D.C, D.p)), 1 / D.p) + out;
  return V(r * sx, y, D.cz + r * sz);
}
// Point on top of a hair shell above (x, z), raised by `up`.
function domeTop(x, z, up = 0, D = DOME) {
  const inner = Math.max(0, 1 - Math.pow(Math.abs(x) / D.A, D.p) - Math.pow(Math.abs(z - D.cz) / D.C, D.p));
  return V(x, D.cy + D.B * Math.pow(inner, 1 / D.p) + up, z);
}

// A lock of hair: a flat tapered tube through the given points ([theta, y, out] on the standard shell, or
// Vector3). w = half-width, t = half-thickness. shape(u) scales both along the lock (0 root .. 1 tip).
// `thin` does the same for the thickness alone. `flat` is the direction the thin side faces; left out, it
// faces away from the head.
const leaf = (u) => Math.pow(Math.max(0, 1 - Math.pow(u, 1.5)), 0.75); // full at the root, tapering to a soft point
const round = (u) => Math.pow(Math.max(0, 1 - Math.pow(u, 2.2)), 0.6); // full at the root, blunt round tip
const tucked = (u) => Math.min(1, 0.3 + u * 2.4) * leaf(u); // slim where it leaves the parting, then like leaf
const strand = (u) => Math.pow(Math.sin(PI * (0.14 + u * 0.86)), 0.6); // slim root, full middle, pointed tip
const sausage = (u) => Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), 4))); // round at both ends
function lock(pts, w, t, { shape = leaf, thin = shape, segs = 6, radial = 7, flat = null } = {}) {
  const P = pts.map((q) => (q.isVector3 ? q : domeAt(q[0], q[1], q[2] || 0)));
  const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
  const verts = [], idx = [];
  const c = V(0, 0, 0), T = V(0, 0, 0), N = V(0, 0, 0), B = V(0, 0, 0);
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPoint(u, c);
    curve.getTangent(u, T);
    if (flat) N.copy(flat); else N.set(c.x, (c.y - 0.45) * 0.5, c.z);
    N.addScaledVector(T, -N.dot(T));
    if (N.lengthSq() < 0.01) N.set(0, 0, 1).addScaledVector(T, -T.z);
    N.normalize();
    B.crossVectors(T, N);
    const kw = Math.max(0, shape(u)), kt = Math.max(0, thin(u));
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * 2 * PI, cn = Math.cos(a) * t * kt, cb = Math.sin(a) * w * kw;
      verts.push(c.x + N.x * cn + B.x * cb, c.y + N.y * cn + B.y * cb, c.z + N.z * cn + B.z * cb);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + ((j + 1) % radial), d = a + radial, e = b + radial;
    idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  return finish(g);
}

// Rows of chunky tufts on top of the head. Each row: z (front is +), n across, span (half-width),
// len, pitch (0 = lying forward, PI/2 = straight up, more = leaning back), fan (how far the outer
// ones turn sideways), arch (+ bows up and back, - bows forward so the tip curls back).
function tufts(rows, { w = 0.085, t = 0.05, sink = 0.03, segs = 5, radial = 7, shape = leaf } = {}) {
  const out = [];
  rows.forEach((R, ri) => {
    for (let i = 0; i < R.n; i++) {
      const f = R.n === 1 ? 0 : (i / (R.n - 1)) * 2 - 1, j = rnd(ri * 17 + i + (R.seed || 0));
      const yaw = f * (R.fan ?? 0.5) + (R.yaw || 0), pitch = R.pitch + (j - 0.5) * 0.24, len = R.len * (0.88 + 0.24 * j);
      const h = V(Math.sin(yaw), 0, Math.cos(yaw));
      const dir = h.clone().multiplyScalar(Math.cos(pitch)).add(V(0, Math.sin(pitch), 0));
      const perp = h.clone().multiplyScalar(-Math.sin(pitch)).add(V(0, Math.cos(pitch), 0));
      const root = domeTop(f * R.span + (R.x || 0), R.z, -sink);
      const mid = root.clone().addScaledVector(dir, len * 0.5).addScaledVector(perp, len * (R.arch ?? 0.14));
      out.push(lock([root, mid, root.clone().addScaledVector(dir, len)], (R.w || w), (R.t || t), { segs, radial, shape, flat: perp }));
    }
  });
  return out;
}
// A small round curl.
const curl = (r, at, sy = 0.92) => blob(r, r * sy, r, 2, { ws: 9, hs: 6, key: 'curl' }).clone().translate(at.x, at.y, at.z);
// A plait along a path: overlapping beads leaning left and right, getting smaller.
function plait(pts, n, r0, r1) {
  const curve = new THREE.CatmullRomCurve3(pts), out = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), T = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, r = r0 + (r1 - r0) * u, c = curve.getPointAt(u);
    curve.getTangentAt(u, T);
    q.setFromUnitVectors(V(0, -1, 0), T).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), i % 2 ? 0.55 : -0.55));
    m.compose(c, q, V(1, 1, 1));
    out.push(blob(r, r * 0.78, r * 0.86, 2.2, { ws: 9, hs: 6, key: 'plait' }).clone().applyMatrix4(m));
  }
  return out;
}
// Merge a style's pieces into one mesh.
const fuse = (key, make) => cached('hairset|' + key, () => mergeGeometries(make()));
const line = (pts) => ringSpline(mirror(pts));

// Short back and sides: a thin layer that hugs the head and fades out toward its lower edge (per-vertex
// alpha, like the blush), so it melts into whatever skin colour is underneath. It is its own mesh.
function fadeShell(key, pts, { band = 0.24, room = 0.007, ...o } = {}) {
  // match the head being dressed where its shape is known (squareness, jaw taper); otherwise leave more room
  const known = FIT_TO.p !== undefined, pw = known ? FIT_TO.p : 3.5, jaw = known ? FIT_TO.jaw || 0 : 0, gap = known ? room : room + 0.01;
  return cached(`fadeshell|${key}|${pw}|${jaw}|${gap}`, () => {
    const hl = line(pts);
    const g = hairShell({
      key: `fade|${key}|${pw}|${jaw}|${gap}`, A: FIT_A + gap, B: 0.43 + gap, C: FIT_C + gap, p: pw, cy: 0.43, cz: 0, thick: 0.02, groove: 0, scallop: 0, part: null,
      cols: 40, rowsOut: 13, rowsIn: 1, hairline: hl, skirt: (d) => 1 - jaw * Math.pow(d / 0.43, 2), ...o,
    }).clone();
    const pos = g.attributes.position, cols = [];
    for (let i = 0; i < pos.count; i++) {
      const th = Math.atan2(pos.getX(i), pos.getZ(i));
      const side = smoothstep(0.7, 1.0, Math.abs(th)); // the front hairline stays crisp
      cols.push(1, 1, 1, 1 - side * (1 - smoothstep(0, band, pos.getY(i) - hl(th))));
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 4));
    return g;
  });
}
const HAIR_FADES = {
  std: () => fadeShell('std', [[0, 0.7], [0.5, 0.69], [0.85, 0.6], [1.05, 0.4], [1.3, 0.3], [2.0, 0.24], [PI, 0.2]]),
  buzz: () => fadeShell('buzz', [[0, 0.69], [0.55, 0.69], [0.8, 0.64], [0.95, 0.45], [1.15, 0.33], [2.0, 0.24], [PI, 0.2]], { band: 0.2, room: 0.012, thick: 0.025, cols: 56, rowsOut: 16 }),
};
const HAIR_FADE = { crop: 'std', sweep: 'std', slick: 'std', quiff: 'std', curlytop: 'std', buzz: 'buzz' };
// The fuller top that sits on a fade: full over the forehead, tapering away onto the head round the sides and back.
const TOP_LINE = [[0, 0.67], [0.5, 0.66], [0.85, 0.63], [1.3, 0.6], [2.2, 0.56], [PI, 0.53]];
const taper = (th, h) => 0.94 * smoothstep(0.7, 1.05, Math.abs(th)) * (1 - smoothstep(0, 0.2, h));
const top = (key, o = {}) => hairShell({ key: 'top|' + key, cols: 52, rowsOut: 12, rowsIn: 1, part: null, locks: 13, groove: 0.01, scallop: 0.003, hairline: line(TOP_LINE), hug: taper, ...o });
// Long hair drawn in toward the shoulders at the back.
const longSkirt = (d, th) => {
  const back = smoothstep(1.7, 2.6, Math.abs(th));
  return 1 + 0.03 * smoothstep(0, 0.15, d) + 0.05 * smoothstep(0.35, 0.7, d) * (1 - back) - 0.16 * back * smoothstep(0.35, 0.6, d);
};
// Point on hair that hangs below the dome (a shell with this skirt), pushed outward by `out`.
function hang(th, y, out = 0, skirt = longSkirt) {
  const P = domeAt(th, y, 0), m = skirt(Math.max(0, DOME.cy - y), th);
  P.x *= m; P.z = DOME.cz + (P.z - DOME.cz) * m;
  const r = Math.hypot(P.x, P.z - DOME.cz) || 1;
  P.x += (P.x / r) * out; P.z += ((P.z - DOME.cz) / r) * out;
  return P;
}
const fullSkirt = (d, th) => longSkirt(d, th) + 0.05 * smoothstep(0.1, 0.5, d);
// Pointed lock ends instead of round ones: k locks around, `amp` deep.
const points = (k, amp, phase = 0) => (th) => amp * (2 * Math.pow((1 + Math.cos(k * th + phase)) / 2, 2.2) - 1);

Object.assign(HAIR_SHAPES, {
  // ----- boys
  // Short top brushed forward into a choppy fringe: two rows of short pointed locks over the forehead.
  crop: ({ flat } = {}) => fuse('crop' + (flat ? '|flat' : ''), () => [
    top('crop', { groove: 0.014, hairline: line([[0, 0.66], [0.5, 0.655], [0.85, 0.63], [1.3, 0.6], [2.2, 0.56], [PI, 0.53]]) }),
    ...[-0.62, -0.37, -0.12, 0.13, 0.38, 0.63].map((th, i) => {
      const j = rnd(i + 21), lean = (j - 0.5) * 0.16;
      return lock([[th, 0.83, -0.035], [th + lean * 0.5, 0.72, 0.028], [th + lean, 0.6 + 0.045 * rnd(i + 5), 0.034]], 0.1, 0.046, { segs: 6, shape: (u) => Math.min(1, 0.5 + u * 2.5) * leaf(u), thin: tucked });
    }),
    ...(flat ? [] : [-0.5, -0.17, 0.17, 0.5].map((th, i) => {
      const lean = (rnd(i + 33) - 0.5) * 0.2;
      return lock([[th * 1.15, 0.918, -0.03], [th + lean * 0.5, 0.875, 0.034], [th + lean, 0.775 + 0.03 * rnd(i + 9), 0.042]], 0.105, 0.046, { segs: 6, shape: (u) => Math.min(1, 0.5 + u * 2.5) * leaf(u), thin: tucked });
    })),
  ]),
  // Longer top combed across the forehead to one side.
  sweep: () => fuse('sweep', () => [
    top('sweep', { A: 0.555, B: 0.49, C: 0.51, part: { x: 0.3, w: 0.03, depth: 0.03 }, groove: 0.012, sweep: (th, s) => 0.5 * s * smoothstep(1.6, 0.6, Math.abs(th)),
      hairline: line([[0, 0.7], [0.5, 0.69], [0.85, 0.64], [1.3, 0.6], [2.2, 0.56], [PI, 0.53]]) }),
    lock([[0.5, 0.8, -0.03], [0.02, 0.68, 0.03], [-0.48, 0.52, 0.03]], 0.115, 0.055, { segs: 8, shape: tucked }),
    lock([[0.58, 0.86, -0.03], [-0.02, 0.78, 0.035], [-0.68, 0.57, 0.025]], 0.12, 0.06, { segs: 8, shape: tucked }),
    lock([[0.72, 0.88, -0.03], [-0.1, 0.85, 0.025], [-0.86, 0.64, 0.02]], 0.115, 0.055, { segs: 8, shape: tucked }),
    lock([[0.45, 0.82, -0.03], [0.72, 0.72, 0.025], [0.9, 0.61, 0.02]], 0.09, 0.05, { segs: 6, shape: tucked }),
  ]),
  // Combed up and back off the forehead, with a sharp side parting.
  slick: () => fuse('slick', () => [
    top('slick', { A: 0.535, cols: 64, rowsOut: 15, locks: 16, groove: 0.018, part: { x: -0.3, w: 0.022, depth: 0.035 },
      lift: (th, u) => 0.1 * smoothstep(1.5, 0.4, Math.abs(th)) * Math.exp(-Math.pow((u - 0.62) / 0.26, 2)) + 0.02 * smoothstep(1.5, 0.4, Math.abs(th)),
      hairline: line([[0, 0.72], [0.5, 0.71], [0.85, 0.65], [1.3, 0.6], [2.2, 0.56], [PI, 0.52]]) }),
  ]),
  // The front stands tall off the forehead and rolls back, a little off centre.
  quiff: ({ flat } = {}) => fuse('quiff' + (flat ? '|flat' : ''), () => [
    top('quiff' + (flat ? '|flat' : ''), { cols: 66, rowsOut: 16, locks: 11, groove: 0.024,
      lift: flat ? null : (th, u) => { const f = smoothstep(1.45, 0.3, Math.abs(th - 0.12)); return 0.18 * f * Math.exp(-Math.pow((u - 0.76) / 0.2, 2)) + 0.02 * f; },
      hairline: line([[0, 0.72], [0.5, 0.71], [0.85, 0.65], [1.3, 0.6], [2.2, 0.56], [PI, 0.53]]) }),
  ]),
  // A pile of round curls on top, short back and sides.
  curlytop: ({ flat } = {}) => (flat ? null : fuse('curlytop', () => {
    const out = [];
    const rows = [[0.43, 4, 0.25], [0.29, 5, 0.4], [0.1, 5, 0.42], [-0.1, 5, 0.42], [-0.28, 5, 0.4], [-0.43, 4, 0.3]];
    rows.forEach(([z, n, span], ri) => {
      for (let i = 0; i < n; i++) {
        const j = rnd(ri * 13 + i), x = ((i / (n - 1)) * 2 - 1) * span + (ri % 2 ? 0.03 : -0.03);
        out.push(curl(0.115 + 0.03 * j, domeTop(x + (j - 0.5) * 0.04, z, -0.045 + 0.03 * rnd(ri * 7 + i + 3))));
      }
    });
    return out;
  })),
  // Medium length, parted near the middle, swept off the face and flicking out at the neck.
  flow: () => fuse('flow', () => [
    hairShell({
      key: 'flow', A: 0.555, C: 0.51, cols: 64, rowsOut: 18, rowsIn: 2, locks: 13, groove: 0.013, scallop: 0.016, part: { x: 0.07, w: 0.03, depth: 0.03 },
      hairline: ringSpline([...mirror([[0.62, 0.52], [0.84, 0.3], [1.15, 0.2], [2.0, 0.13], [PI, 0.1]]), [-0.25, 0.63], [0.07, 0.72], [0.35, 0.64]].sort((a, b) => a[0] - b[0])),
      skirt: (d) => 1 + 0.03 * smoothstep(0, 0.12, d) + 0.09 * smoothstep(0.18, 0.36, d),
      sweep: (th, s) => 0.06 * Math.sin(s * 9),
    }),
    ...[-1, 1].map((s) => lock([[0.07 + s * 0.06, 0.85, -0.03], [0.07 + s * 0.42, 0.73, 0.025], [s * 0.82, 0.5, 0.035], [s * 1.02, 0.3, 0.05]], 0.095, 0.05, { segs: 9, shape: strand })),
  ]),
  // A heavy fringe brushed forward from the crown.
  mop: () => fuse('mop', () => [
    hairShell({
      key: 'mop', A: 0.56, B: 0.485, C: 0.515, cols: 64, rowsOut: 16, rowsIn: 2, locks: 12, groove: 0.014, part: null,
      hairline: line([[0, 0.57], [0.45, 0.56], [0.75, 0.5], [1.05, 0.38], [1.4, 0.34], [2.1, 0.27], [PI, 0.24]]),
      ends: points(12, 0.03),
      sweep: (th, s) => 0.6 * (1 - smoothstep(0, 0.7, s)),
    }),
  ]),
  // Clipped short all over, with a shaved line.
  buzz: () => null,

  // ----- girls
  // Short crop with a side-swept fringe and little points in front of the ears.
  pixie: () => fuse('pixie', () => [
    hairShell({
      key: 'pixie', cols: 64, rowsOut: 16, rowsIn: 2, locks: 15, groove: 0.011, part: { x: 0.2, w: 0.035, depth: 0.025 },
      hairline: ringSpline([...mirror([[0.72, 0.5], [0.92, 0.3], [1.15, 0.4], [1.6, 0.33], [2.3, 0.24], [PI, 0.21]]), [-0.45, 0.6], [0, 0.66], [0.4, 0.68]].sort((a, b) => a[0] - b[0])),
      ends: points(15, 0.012),
      lift: (th, u) => 0.02 * smoothstep(0.2, 0.6, u) * (1 - smoothstep(0.75, 1, u)),
      sweep: (th, s) => 0.35 * s * smoothstep(1.4, 0.5, Math.abs(th)),
    }),
    lock([[0.42, 0.8, -0.03], [0.0, 0.68, 0.03], [-0.5, 0.52, 0.025]], 0.105, 0.05, { segs: 8, shape: tucked }),
    lock([[0.5, 0.86, -0.03], [-0.05, 0.77, 0.03], [-0.72, 0.56, 0.02]], 0.105, 0.05, { segs: 8, shape: tucked }),
  ]),
  // Shoulder length with a middle parting; the front pieces sweep out to each side.
  curtain: () => fuse('curtain', () => [
    hairShell({
      key: 'curtain', cols: 72, rowsOut: 22, rowsIn: 2, locks: 15, groove: 0.012, part: { x: 0, w: 0.03, depth: 0.032 },
      hairline: line([[0, 0.74], [0.3, 0.68], [0.6, 0.5], [0.8, 0.2], [1.0, -0.04], [1.5, -0.1], [PI, -0.12]]),
      skirt: (d) => 1 + 0.035 * smoothstep(0, 0.14, d) - 0.07 * smoothstep(0.4, 0.56, d),
    }),
    ...[-1, 1].map((s) => lock([[s * 0.05, 0.85, -0.03], [s * 0.4, 0.74, 0.025], [s * 0.74, 0.52, 0.035], [s * 0.9, 0.32, 0.06]], 0.075, 0.045, { segs: 9, shape: strand })),
  ]),
  // Long and straight with a full fringe cut straight across.
  bangs: () => fuse('bangs', () => [
    hairShell({
      key: 'bangs', cols: 72, rowsOut: 25, rowsIn: 2, locks: 19, groove: 0.01, part: null,
      hairline: line([[0, 0.565], [0.4, 0.565], [0.62, 0.565], [0.73, 0.3], [0.95, 0.05], [1.3, -0.22], [2.2, -0.28], [PI, -0.3]]),
      ends: (th) => 0.008 * Math.cos(19 * th),
      skirt: longSkirt,
    }),
  ]),
  // Long with a side parting. Thick locks hang all the way round and snake from side to side: waves.
  wavy: () => fuse('wavy', () => {
    const n = 12, a0 = 0.84, step = (2 * PI - 2 * a0) / (n - 1);
    return [
      hairShell({
        key: 'wavy', cols: 56, rowsOut: 16, rowsIn: 1, locks: 13, groove: 0.008, scallop: 0.012, part: { x: -0.13, w: 0.04, depth: 0.025 },
        hairline: ringSpline([...mirror([[0.68, 0.5], [0.95, 0.15], [1.3, -0.14], [2.2, -0.2], [PI, -0.22]]), [0.5, 0.7], [0.2, 0.66], [-0.1, 0.6], [-0.4, 0.57]].sort((a, b) => a[0] - b[0])),
        skirt: fullSkirt,
      }),
      ...Array.from({ length: n }, (_, i) => {
        const th = a0 + i * step, front = 1 - smoothstep(0.9, 1.4, Math.min(th, 2 * PI - th));
        const y1 = -0.25 + 0.18 * front + 0.04 * (rnd(i + 3) - 0.5), ph = 0.5 * rnd(i + 11);
        const path = Array.from({ length: 9 }, (_, k) => {
          const f = k / 8;
          return hang(th + 0.1 * Math.sin(f * 9.4 + ph) * smoothstep(0, 0.3, f), 0.74 + (y1 - 0.74) * f, -0.07 + 0.115 * smoothstep(0, 0.28, f), fullSkirt);
        });
        return lock(path, 0.122, 0.05, { segs: 14, radial: 8, shape: (u) => Math.min(1, 0.5 + u * 3) * (1 - 0.4 * Math.pow(u, 3)), thin: (u) => Math.min(1, 0.2 + u * 2.6) * Math.sqrt(Math.max(0, 1 - Math.pow(u, 4))) });
      }),
    ];
  }),
  // Smooth on top, falling into big round curls all the way round.
  curly: () => fuse('curly', () => {
    const out = [hairShell({
      key: 'curly', cols: 70, rowsOut: 15, rowsIn: 1, locks: 10, groove: 0, scallop: 0.012, part: null,
      hairline: withFringe([[0.68, 0.5], [0.95, 0.36], [1.3, 0.3], [2.2, 0.28], [PI, 0.28]]),
      // rows of soft pillows, each row half a step round from the last, so the top reads as curls too
      lift: (th, u, s) => { const v = Math.max(0, s - 0.2) * 12.6; return 0.03 * Math.sqrt(Math.abs(Math.sin(5 * th + (Math.floor(v / PI) % 2) * PI / 2) * Math.sin(v))) * smoothstep(0.2, 0.3, s); },
    })];
    const a0 = 0.84;
    [[0.41, 9, 0.135, -0.035], [0.2, 10, 0.145, -0.02], [0.0, 9, 0.135, -0.045]].forEach(([y, n, r, o], row) => {
      for (let i = 0; i < n; i++) {
        const th = a0 + ((i + (row % 2 ? 0 : 0.5)) / (n - (row % 2 ? 1 : 0))) * (2 * PI - 2 * a0);
        out.push(curl(r + 0.012 * rnd(row * 31 + i), domeAt(th, y + 0.03 * (rnd(row * 5 + i) - 0.5), o)));
      }
    });
    return out;
  }),
  // Choppy layers: a shoulder-length cut with pointed ends, a ring of shorter locks that flick out over it,
  // and a wispy fringe.
  shag: () => fuse('shag', () => {
    const n = 11, a0 = 0.88, step = (2 * PI - 2 * a0) / (n - 1);
    return [
      hairShell({
        key: 'shag', cols: 66, rowsOut: 20, rowsIn: 2, locks: 11, groove: 0.013, part: null, B: 0.485,
        hairline: line([[0, 0.62], [0.35, 0.6], [0.62, 0.5], [0.8, 0.22], [1.0, -0.02], [1.4, -0.11], [2.2, -0.14], [PI, -0.15]]),
        ends: (th) => points(11, 0.034, PI)(th) * (0.35 + 0.65 * smoothstep(0.6, 1.0, Math.abs(th))),
        skirt: (d) => 1 + 0.03 * smoothstep(0, 0.12, d) + 0.07 * smoothstep(0.4, 0.6, d),
      }),
      ...Array.from({ length: n }, (_, i) => {
        const th = a0 + i * step, j = rnd(i + 40), lean = (j - 0.5) * 0.12, low = 0.1 + 0.07 * rnd(i + 7);
        return lock([[th, 0.74, -0.075], [th, 0.6, -0.005], [th, 0.44, 0.03], [th + lean, low + 0.12, 0.058], [th + lean * 1.6, low, 0.11]], 0.128, 0.042, { segs: 9, radial: 8, shape: (u) => Math.min(1, 0.5 + u * 2.5) * leaf(u), thin: (u) => Math.min(1, 0.4 + u * 2) * leaf(u) });
      }),
    ];
  }),
  // Long hair down, with the top section tied into a short ponytail at the back of the crown.
  halfup: ({ flat } = {}) => fuse('halfup' + (flat ? '|flat' : ''), () => [
    hairShell({
      key: 'halfup', cols: 72, rowsOut: 24, rowsIn: 2, locks: 15, groove: 0.012, part: null,
      hairline: line([[0, 0.7], [0.4, 0.68], [0.68, 0.56], [0.86, 0.22], [1.05, -0.05], [1.4, -0.22], [2.2, -0.27], [PI, -0.28]]),
      skirt: longSkirt,
    }),
    ...(flat ? [] : [[0, 1, 0.2], [-0.055, 0.86, 0.29], [0.055, 0.86, 0.29]].map(([x, k, end]) => lock(
      [V(x * 0.3, 0.79, -0.42), V(x * 0.6, 0.89, -0.55), V(x, 0.83, -0.68), V(x * 1.35, 0.62, -0.7), V(x * 1.35, 0.42, -0.655), V(x, end + 0.04, -0.61)],
      0.118 * k, 0.092 * k, { segs: 12, radial: 8, shape: (u) => Math.min(1, 0.5 + u * 2.2) * Math.sqrt(Math.max(0, 1 - Math.pow(u, 3))) }))),
  ]),
  // Side-swept fringe and one thick plait over the shoulder.
  braid: () => fuse('braid', () => [
    hairShell({
      key: 'braid', cols: 64, rowsOut: 16, rowsIn: 2, locks: 15, groove: 0.011, scallop: 0.01,
      hairline: withFringe([[0.68, 0.5], [0.95, 0.26], [1.3, 0.18], [2.2, 0.16], [PI, 0.15]]),
      skirt: (d) => 1 + 0.02 * smoothstep(0, 0.12, d) - 0.05 * smoothstep(0.16, 0.3, d),
    }),
    ...plait(BRAID_PATH, 6, 0.088, 0.066),
    lock([BRAID_END, BRAID_END.clone().add(V(-0.01, -0.07, 0.01)), BRAID_END.clone().add(V(-0.015, -0.15, 0.015))], 0.05, 0.05, { segs: 5, shape: (u) => Math.min(1, 0.5 + u * 4) * round(u) }),
  ]),
});
const BRAID_PATH = [V(0.52, 0.22, 0.02), V(0.49, 0.08, 0.07), V(0.43, -0.08, 0.1), V(0.385, -0.25, 0.1)];
const BRAID_END = V(0.385, -0.25, 0.1);
// Hair ties, in their own colour: [x, y, z, ring radius, thickness, tilt about x, turn about y].
const HAIR_TIES = {
  halfup: [[0, 0.85, -0.5, 0.078, 0.03, PI / 4, 0]],
  braid: [[0.385, -0.27, 0.1, 0.045, 0.024, PI / 2, 0]],
};
// Styles with a piece that would poke through a beanie have a flatter version for under it.
const HAIR_FLAT_UNDER = { beanie: ['quiff', 'halfup', 'crop', 'curlytop'] };
// Hats that perch on top (bow, cat ears) sit this much lower on styles that add almost no height, and
// higher (a negative drop) on ones that add a lot.
const HAT_DROP = { buzz: 0.06, quiff: -0.07 };

// Hair and hats were sculpted around a 0.98-wide, 0.86-deep head. They sit in a group stretched to the
// current head size; small solid pieces (puffs, bows, flowers, ties) are un-stretched so they stay round.
const FIT_A = 0.49, FIT_C = 0.43;
let FIT_TO = SOFT.head; // the head being dressed: { a: half-width, c: half-depth }
function fitGroup(head) {
  const g = new THREE.Group();
  g.scale.set(FIT_TO.a / FIT_A, 1, FIT_TO.c / FIT_C);
  head.add(g);
  return g;
}
const keepShape = (o) => { o.scale.set(FIT_A / FIT_TO.a, 1, FIT_C / FIT_TO.c); return o; };
function addHair(headGroup, style, m, hat) {
  const head = fitGroup(headGroup);
  const add = (g, x = 0, y = 0, z = 0) => { const o = mesh(g, m, x, y, z); head.add(o); return o; };
  const shape = HAIR_SHAPES[style];
  if (!shape) return;
  const flat = (HAIR_FLAT_UNDER[hat] || []).includes(style);
  const main = shape({ flat });
  if (main) add(main);
  if (HAIR_FADE[style]) {
    const f = mesh(HAIR_FADES[HAIR_FADE[style]](), mat(m.name, SOFT.rough.hair, { transparent: true, vertexColors: true, depthWrite: false }), 0, 0, 0, { cast: false, name: 'Hair_Fade' });
    head.add(f);
  }
  if (!flat) for (const [x, y, z, R, r, rx, ry] of HAIR_TIES[style] || []) {
    const tie = mesh(cached(`tie|${R}|${r}`, () => new THREE.TorusGeometry(R, r, 8, 18)), mat('#ff8fb0', 0.5), x, y, z);
    tie.rotation.set(rx, ry, 0);
    head.add(keepShape(tie));
  }
  if (style === 'pigtails') {
    for (const s of [-1, 1]) {
      const p = keepShape(add(puff(0.19, { lobes: 6, amp: 0.06, seed: s }), s * 0.62, 0.56, -0.1));
      p.rotation.z = s * 0.2;
      const tie = mesh(cached('tie', () => new THREE.TorusGeometry(0.085, 0.032, 10, 22)), mat('#ff8fb0', 0.5), s * 0.5, 0.58, -0.1);
      tie.rotation.y = PI / 2;
      head.add(keepShape(tie));
    }
  } else if (style === 'bun') {
    const b = keepShape(add(puff(0.2, { lobes: 7, amp: 0.05, squash: 0.85, seed: 2 }), 0, 1.03, -0.16));
    b.rotation.x = -0.35;
  } else if (style === 'short') {
    const tuft = keepShape(add(blob(0.1, 0.13, 0.11, 2.2, { top: 0.6 }), -0.1, 0.95, 0.2));
    tuft.rotation.set(0.5, 0, 0.55);
  } else if (style === 'cloud') {
    keepShape(add(puff(0.25, { lobes: 5, amp: 0.06, seed: 1 }), -0.36, 1.03, -0.16));
    keepShape(add(puff(0.23, { lobes: 5, amp: 0.06, seed: 3 }), 0.34, 1.05, -0.12));
  }
}

// ---------- hats (same set and spots as before, softer shapes)
function addHat(headGroup, hat, hairMat, style) {
  if (!hat || hat === 'none') return;
  const head = fitGroup(headGroup);
  if (hat === 'bow' || hat === 'catears') head.position.y = -(HAT_DROP[style] || 0);
  if (hat === 'bow') {
    const g = new THREE.Group();
    const m = mat('#ff6f91', 0.45);
    g.add(mesh(blob(0.06, 0.06, 0.05, 2.4), m));
    for (const s of [-1, 1]) {
      const l = mesh(blob(0.11, 0.09, 0.045, 2.2, { jaw: 0.3, top: 0.3 }), m, s * 0.13, 0, 0);
      l.rotation.z = s * 0.25;
      g.add(l);
    }
    g.position.set(0.3, 0.97, 0.2);
    g.rotation.set(-0.35, 0, -0.3);
    head.add(keepShape(g));
  } else if (hat === 'beanie') {
    const knit = hairShell({
      key: 'beanie', A: 0.58, B: 0.53, C: 0.545, p: 3.0, cy: 0.62, cz: -0.02, thick: 0.04,
      locks: 30, groove: 0.008, scallop: 0, part: null, hairline: () => 0.62,
    });
    head.add(mesh(knit, mat('#7cc4ff', 0.85)));
    // rolled cuff: a tube that follows the hat's squarish outline
    const cuffGeo = cached('cuff', () => {
      const pts = [];
      for (let k = 0; k < 64; k++) {
        const t = (k / 64) * 2 * PI;
        const q = sePoint(Math.sin(t), 0, Math.cos(t), 0.585, 1, 0.55, 3.0);
        pts.push(new THREE.Vector3(q[0], 0, q[2]));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.06, 10, true);
    });
    const cuff = mesh(cuffGeo, mat('#5aa8ef', 0.85), 0, 0.645, -0.02);
    cuff.scale.y = 1.25;
    head.add(cuff);
    head.add(keepShape(mesh(puff(0.11, { lobes: 6, amp: 0.08 }), mat('#ffffff', 0.9), 0, 1.18, -0.02)));
  } else if (hat === 'catears') {
    for (const s of [-1, 1]) {
      const e = mesh(blob(0.13, 0.15, 0.06, 2.2, { top: 0.75 }), hairMat, s * 0.3, 0.97, -0.02);
      e.rotation.z = -s * 0.25;
      head.add(keepShape(e));
      const inner = mesh(blob(0.075, 0.09, 0.02, 2.2, { top: 0.75 }), mat('#ffb3c6', 0.6), s * 0.3, 0.965, 0.03, { cast: false });
      inner.rotation.z = -s * 0.25;
      head.add(keepShape(inner));
    }
  } else if (hat === 'flowers') {
    const colors = ['#ff8fb0', '#ffd36b', '#ffffff', '#b49cff', '#8fd6a8'];
    const petals = cached('flower', () => {
      const ps = [];
      for (let k = 0; k < 5; k++) {
        const g = blob(0.045, 0.03, 0.06, 2, { key: 'petal' }).clone();
        g.translate(0, 0, 0.045);
        g.rotateY((k / 5) * 2 * PI);
        ps.push(g);
      }
      return mergeGeometries(ps);
    });
    for (let k = 0; k < 9; k++) {
      const ang = -PI * 0.62 + (k / 8) * PI * 1.24;
      const f = new THREE.Group();
      f.position.set(Math.sin(ang) * 0.47, 0.83, Math.cos(ang) * 0.44 - 0.02);
      f.rotation.set(0.95, ang, 0, 'YXZ');
      f.add(mesh(petals, mat(colors[k % colors.length], 0.6)));
      f.add(mesh(blob(0.03, 0.025, 0.03, 2), mat('#ffd36b', 0.6), 0, 0.015, 0));
      head.add(keepShape(f));
    }
  } else if (hat === 'headphones') {
    const m = mat('#b49cff', 0.4);
    const band = mesh(cached('band', () => new THREE.TorusGeometry(0.575, 0.04, 10, 40, PI)), m, 0, 0.45, -0.01);
    head.add(band);
    for (const s of [-1, 1]) head.add(keepShape(mesh(blob(0.085, 0.15, 0.15, 2.6), mat('#ff9fb4', 0.5), s * 0.585, 0.45, -0.01)));
  }
}

// One hairstyle on its own, placed at the head's height (for exporting single hair files).
export function buildHair(style, hairColor = DEFAULT_AVATAR.hairColor, figure = DEFAULT_AVATAR.figure) {
  FIT_TO = CLEAN[figure] ? CLEAN[figure].head : SCULPTS[figure] ? figureFit(SCULPTS[figure]) : SOFT.head;
  const g = new THREE.Group();
  g.name = 'Hair_' + style;
  g.position.set(0, 0.86, 0);
  addHair(g, style, mat(hairColor, SOFT.rough.hair));
  return g;
}

// ---------- the clean boy / girl bodies
// One smooth surface per figure, drawn in code. Torso, neck, arms, mitten hands and legs are simple
// round shapes melted into each other, sized to a vinyl figure's proportions (slim body, narrow
// shoulders, arms hanging a little forward). Clothes are the same surface raised a touch and cut along
// clean lines: collar, sleeve, waist and shorts hem. Six bones on the app's pivots bend it.
// Everything is in world units; x values are for the character's left side (mirrored for the right).
export const CLEAN = {
  girl: {
    head: { a: 0.55, b: 0.43, c: 0.47, p: 3.7, jaw: 0.05, cy: 0.43 },
    lashes: true, brow: {},
    // torso, from the hips up to the shoulders: [y, half-width, half-depth, z of the centre];
    // it is closed by a round cap below the first row and above the last one (cap: their heights)
    torso: [
      [0.47, 0.17, 0.112, -0.019], [0.51, 0.168, 0.112, -0.018], [0.56, 0.156, 0.108, -0.014], [0.62, 0.138, 0.103, -0.008],
      [0.67, 0.132, 0.1, -0.006], [0.72, 0.136, 0.098, -0.007],
    ],
    cap: [0.082, 0.125],
    neck: { y0: 0.78, y1: 0.9, z: -0.005, r: 0.07 },
    // shoulder (inside the torso), elbow, wrist, with the arm's radius at each; then the hand
    arm: { s: [0.138, 0.768, -0.005], e: [0.246, 0.62, 0.015], w: [0.282, 0.495, 0.08], rs: 0.054, re: 0.046, rw: 0.035, hand: [0.29, 0.445, 0.1], handR: [0.048, 0.062, 0.056] },
    leg: { h: [0.105, 0.44, -0.015], a: [0.12, 0.09, -0.015], rh: 0.072, ra: 0.06 },
    waist: 0.565, hem: 0.318, sleeve: 0.15, collar: { y: 0.86, z: 0.008, r: 0.104 },
    shoe: { x: 0.155, y: 0.06, z: 0.04, w: 0.15, h: 0.078, l: 0.21, p: 3 },
  },
  boy: {
    head: { a: 0.55, b: 0.43, c: 0.47, p: 3.7, jaw: 0.05, cy: 0.43 },
    lashes: false, brow: { r: 0.014, w: 0.082 },
    torso: [
      [0.43, 0.183, 0.129, 0.014], [0.47, 0.184, 0.133, 0.016], [0.53, 0.18, 0.135, 0.017], [0.6, 0.187, 0.14, 0.018],
      [0.66, 0.198, 0.143, 0.014], [0.71, 0.204, 0.142, 0.01],
    ],
    cap: [0.082, 0.14],
    neck: { y0: 0.78, y1: 0.9, z: -0.005, r: 0.08 },
    arm: { s: [0.2, 0.775, 0], e: [0.286, 0.6, 0.03], w: [0.316, 0.48, 0.08], rs: 0.064, re: 0.054, rw: 0.04, hand: [0.324, 0.428, 0.098], handR: [0.053, 0.066, 0.06] },
    leg: { h: [0.112, 0.42, 0.005], a: [0.128, 0.09, 0.005], rh: 0.082, ra: 0.068 },
    waist: 0.513, hem: 0.28, sleeve: 0.16, collar: { y: 0.86, z: 0.008, r: 0.114 },
    shoe: { x: 0.175, y: 0.065, z: 0.07, w: 0.17, h: 0.085, l: 0.235, p: 3 },
  },
};
// shared settings for the clean bodies
export const CLEAN_FIT = {
  cell: 0.022, // mesh detail: size of one surface square (smaller = more triangles)
  melt: { neck: 0.03, shoulder: 0.045, hip: 0.04, elbow: 0.025, wrist: 0.03 }, // how softly the shapes run into each other
  cloth: { top: 0.011, bottom: 0.008, lip: 0.013 }, // how far the shirt and shorts stand off the skin, and how wide the rounded hem is
};

// smooth "or" of two distances: the shapes melt together over a width k
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
// distance to a tapered capsule from a (radius ra) to b (radius rb); CONE_T is how far along it the nearest point is
let CONE_T = 0;
function cone(x, y, z, a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp01((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  CONE_T = t;
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// The body as a function of space: field(x, y, z) is negative inside, positive outside.
// It also fills E with what a point belongs to (for colours and bone weights).
function bodyField(S) {
  const C = CLEAN_FIT, M = C.melt, T = S.torso, n = T.length;
  // torso profile, resampled evenly in y (smooth curve through the rows)
  const N = 240, y0 = T[0][0], y1 = T[n - 1][0], tab = new Float32Array((N + 1) * 3);
  const slope = (i, c) => (i === 0 || i === n - 1 ? 0 : (T[i + 1][c] - T[i - 1][c]) / (T[i + 1][0] - T[i - 1][0])); // level at both ends, where the caps take over
  for (let k = 0, i = 0; k <= N; k++) {
    const y = y0 + (y1 - y0) * (k / N);
    while (i < n - 2 && y > T[i + 1][0]) i++;
    const h = T[i + 1][0] - T[i][0], t = (y - T[i][0]) / h, t2 = t * t, t3 = t2 * t;
    for (let c = 1; c <= 3; c++) {
      const v = (2 * t3 - 3 * t2 + 1) * T[i][c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (-2 * t3 + 3 * t2) * T[i + 1][c] + (t3 - t2) * h * slope(i + 1, c);
      tab[k * 3 + c - 1] = c < 3 ? Math.max(0.004, v) : v;
    }
  }
  const A = S.arm, L = S.leg, Nk = S.neck, K = S.collar;
  const lenU = dist3(A.s, A.e), lenF = dist3(A.e, A.w), e = C.cloth.lip;
  const E = { dB: 0, dA: 0, arm: 0, top: 0, bottom: 0 }; // dB: distance to torso, neck and legs; dA: to the arm
  const neckA = [0, Nk.y0, Nk.z], neckB = [0, Nk.y1, Nk.z];
  function field(x, y, z) {
    const ax = Math.abs(x);
    // torso
    const yc = Math.min(y1, Math.max(y0, y)), u = ((yc - y0) / (y1 - y0)) * N, i = Math.min(N - 1, Math.floor(u)), fr = u - i;
    const w = tab[i * 3] + (tab[i * 3 + 3] - tab[i * 3]) * fr, d = tab[i * 3 + 1] + (tab[i * 3 + 4] - tab[i * 3 + 1]) * fr, zc = tab[i * 3 + 2] + (tab[i * 3 + 5] - tab[i * 3 + 2]) * fr;
    const capY = y < y0 ? (y - y0) / S.cap[0] : y > y1 ? (y - y1) / S.cap[1] : 0; // inside a cap: how far into it
    const dT = (Math.hypot(ax / w, (z - zc) / d, capY) - 1) * Math.min(w, d);
    const dB = smin(dT, cone(ax, y, z, neckA, neckB, Nk.r, Nk.r), M.neck);
    // arm and hand
    const dU = cone(ax, y, z, A.s, A.e, A.rs, A.re), tU = CONE_T;
    const dF = cone(ax, y, z, A.e, A.w, A.re, A.rw), tF = CONE_T;
    const hx = (ax - A.hand[0]) / A.handR[0], hy = (y - A.hand[1]) / A.handR[1], hz = (z - A.hand[2]) / A.handR[2];
    const k0 = Math.hypot(hx, hy, hz), k1 = Math.hypot(hx / A.handR[0], hy / A.handR[1], hz / A.handR[2]);
    const dH = k1 > 1e-6 ? (k0 * (k0 - 1)) / k1 : -Math.min(...A.handR);
    const dA = smin(smin(dU, dF, M.elbow), dH, M.wrist);
    // leg
    const dL = cone(ax, y, z, L.h, L.a, L.rh, L.ra);
    // the arm melts into the torso only around the shoulder, so the hanging arm stays clear of the body
    const kS = Math.max(0.006, M.shoulder * (1 - smoothstep(0.08, 0.17, Math.hypot(ax - A.s[0], y - A.s[1], z - A.s[2]))));
    let f = smin(smin(dB, dA, kS), dL, M.hip);
    // clothes: each value is 1 where that cloth is, 0 where it is not, and passes 0.5 on the cut line
    const rest = Math.min(dB, dL); // everything that is not the arm
    const arm = smoothstep(-0.006, 0.006, rest - dA);
    const along = tU < 1 ? tU * lenU : lenU + tF * lenF; // distance down the arm from the shoulder
    const sleeve = 1 - smoothstep(S.sleeve - e, S.sleeve + e, along);
    const up = smoothstep(S.waist - e, S.waist + e, y);
    const collar = smoothstep(K.r - e, K.r + e, Math.hypot(ax, y - K.y, z - K.z));
    const top = collar * (up + (sleeve - up) * arm);
    const bottom = smoothstep(S.hem - e, S.hem + e, y) * (1 - up) * (1 - arm);
    // the cloth's thickness fades more gently between arm and body than the colour does, so the armpit stays smooth
    const armSoft = smoothstep(-0.02, 0.02, rest - dA);
    f -= C.cloth.top * collar * (up + (sleeve - up) * armSoft) + C.cloth.bottom * (bottom / (1 - arm + 1e-6)) * (1 - armSoft);
    E.dB = rest; E.dA = dA; E.arm = arm; E.top = top; E.bottom = bottom;
    return f;
  }
  // the grid is centred so one sheet of samples lies exactly on x = 0, between the legs
  const half = Math.ceil((A.hand[0] + A.handR[0] + 0.04) / C.cell) * C.cell;
  const lo = [-half, L.a[1] - L.ra - 0.03, -0.24], hi = [half, Nk.y1 + Nk.r + 0.03, 0.24];
  return { field, E, lo, hi };
}

// Surface nets: a regular, mostly-square mesh of the surface where field = 0.
function surfaceNets(f, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const V = new Float32Array(nx * ny * nz);
  for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[q++] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const sx = 1, sy = nx, sz = nx * ny, id = new Int32Array(nx * ny * nz).fill(-1), P = [], T = [];
  const off = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = i + nx * (j + ny * k);
    let m = 0, px = 0, py = 0, pz = 0;
    for (const [a, b] of edges) {
      const va = V[c + off[a]], vb = V[c + off[b]];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      px += (a & 1) + ((b & 1) - (a & 1)) * t; py += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; pz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
      m++;
    }
    if (m) { id[c] = P.length / 3; P.push(lo[0] + (i + px / m) * h, lo[1] + (j + py / m) * h, lo[2] + (k + pz / m) * h); }
  }
  const d2 = (a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
  // two triangles per square, split along the shorter diagonal; `flip` keeps every triangle facing outwards
  const quad = (flip, a, b, c, d) => { if (flip) [b, d] = [d, b]; if (d2(a, c) <= d2(b, d)) T.push(a, b, c, a, c, d); else T.push(a, b, d, b, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const c = i + nx * (j + ny * k), v = V[c] < 0;
    if (v !== V[c + sx] < 0) quad(!v, id[c - sy - sz], id[c - sz], id[c], id[c - sy]);
    if (v !== V[c + sy] < 0) quad(v, id[c - sx - sz], id[c - sz], id[c], id[c - sx]);
    if (v !== V[c + sz] < 0) quad(!v, id[c - sx - sy], id[c - sy], id[c], id[c - sx]);
  }
  return { P, T };
}

// Cut every triangle that crosses g = 0, so the line between two colours follows g exactly.
function cutAlong(P, T, g, settle) {
  const val = [];
  for (let i = 0; i < P.length; i += 3) val.push(g(P[i], P[i + 1], P[i + 2]));
  const made = new Map(), out = [];
  const split = (a, b) => {
    const key = a < b ? a * 100000 + b : b * 100000 + a;
    if (made.has(key)) return made.get(key);
    let t0 = 0, t1 = 1;
    const at = (t) => [P[a * 3] + (P[b * 3] - P[a * 3]) * t, P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t, P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t];
    for (let k = 0; k < 12; k++) { const t = (t0 + t1) / 2, q = at(t); if ((g(q[0], q[1], q[2]) > 0) === (val[a] > 0)) t0 = t; else t1 = t; }
    const q = settle(at((t0 + t1) / 2)), i = P.length / 3;
    P.push(q[0], q[1], q[2]); val.push(0);
    made.set(key, i);
    return i;
  };
  const sign = (v) => (v > 0.03 ? 1 : v < -0.03 ? -1 : 0); // 0 = already on the line
  for (let i = 0; i < T.length; i += 3) {
    let a = T[i], b = T[i + 1], c = T[i + 2];
    const sa = sign(val[a]), sb = sign(val[b]), sc = sign(val[c]);
    const plus = (sa > 0) + (sb > 0) + (sc > 0), minus = (sa < 0) + (sb < 0) + (sc < 0);
    if (!plus || !minus) { out.push(a, b, c); continue; }
    if (plus + minus === 2) { // one corner is on the line: cut the opposite edge
      if (sb === 0) [a, b, c] = [b, c, a]; else if (sc === 0) [a, b, c] = [c, a, b];
      const m = split(b, c);
      out.push(a, b, m, a, m, c);
      continue;
    }
    if (sa === sb) [a, b, c] = [c, a, b]; else if (sa === sc) [a, b, c] = [b, c, a]; // a is the odd one out
    const ab = split(a, b), ac = split(a, c);
    out.push(a, ab, ac, ab, b, c, ab, c, ac);
  }
  return out;
}

function cleanBody(id) {
  const S = CLEAN[id];
  return cached('clean|' + JSON.stringify([S, CLEAN_FIT]), () => { // keyed by the numbers, so edited settings rebuild
    const { field, E, lo, hi } = bodyField(S);
    // A tight corner (the armpit) can come out pinched if it falls badly on the grid; if so, nudge the grid and retry.
    let P, T;
    for (const nudge of [0, 0.5, 0.25, 0.75]) {
      ({ P, T } = surfaceNets(field, [lo[0], lo[1] - nudge * CLEAN_FIT.cell, lo[2] - nudge * CLEAN_FIT.cell], hi, CLEAN_FIT.cell));
      const uses = new Map();
      for (let i = 0; i < T.length; i += 3) for (let e = 0; e < 3; e++) {
        const a = T[i + e], b = T[i + ((e + 1) % 3)], key = a < b ? a * 100000 + b : b * 100000 + a;
        uses.set(key, (uses.get(key) || 0) + 1);
      }
      let pinched = false;
      for (const n of uses.values()) if (n !== 2) { pinched = true; break; }
      if (!pinched) break;
    }
    const grad = (x, y, z) => { const d = 1e-3; return [field(x + d, y, z) - field(x - d, y, z), field(x, y + d, z) - field(x, y - d, z), field(x, y, z + d) - field(x, y, z - d)]; };
    // move a point onto the surface exactly
    const settle = (q, steps = 3) => {
      for (let s = 0; s < steps; s++) {
        const g = grad(q[0], q[1], q[2]), v = field(q[0], q[1], q[2]), k = (v * 2e-3) / (g[0] * g[0] + g[1] * g[1] + g[2] * g[2] + 1e-12);
        q[0] -= g[0] * k; q[1] -= g[1] * k; q[2] -= g[2] * k;
      }
      return q;
    };
    // (a point in a tight corner such as the armpit can be pulled to the wrong side; those few stay where they are)
    const reach = (CLEAN_FIT.cell * 0.6) ** 2;
    for (let i = 0; i < P.length; i += 3) {
      const q = settle([P[i], P[i + 1], P[i + 2]], 4);
      if ((q[0] - P[i]) ** 2 + (q[1] - P[i + 1]) ** 2 + (q[2] - P[i + 2]) ** 2 < reach) { P[i] = q[0]; P[i + 1] = q[1]; P[i + 2] = q[2]; }
    }
    // clean colour lines: shirt first, then shorts
    let tris = cutAlong(P, T, (x, y, z) => (field(x, y, z), E.top - 0.5), settle);
    tris = cutAlong(P, tris, (x, y, z) => (field(x, y, z), Math.min(E.bottom, 1 - E.top) - 0.5), settle);
    // per point: outward direction and the two bones that move it
    const nv = P.length / 3, Nn = new Float32Array(nv * 3), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4);
    const hipY = S.leg.h[1];
    for (let v = 0; v < nv; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], g = grad(x, y, z), l = Math.hypot(g[0], g[1], g[2]) || 1;
      Nn[v * 3] = g[0] / l; Nn[v * 3 + 1] = g[1] / l; Nn[v * 3 + 2] = g[2] / l;
      field(x, y, z);
      const wa = smoothstep(-0.035, 0.035, E.dB - E.dA);
      const [bone, w] = wa > 0 ? [x < 0 ? 3 : 4, wa] : [x < 0 ? 1 : 2, 1 - smoothstep(hipY - 0.07, hipY + 0.04, y)];
      SI[v * 4] = bone; SW[v * 4] = w; SW[v * 4 + 1] = 1 - w; // the second bone is the torso (index 0)
    }
    // split into skin / top / bottom
    const lists = { skin: [], top: [], bottom: [] };
    for (let i = 0; i < tris.length; i += 3) {
      const a = tris[i], b = tris[i + 1], c = tris[i + 2];
      field((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3);
      lists[E.top > 0.5 ? 'top' : E.bottom > 0.5 ? 'bottom' : 'skin'].push(a, b, c);
    }
    const out = {};
    for (const [name, list] of Object.entries(lists)) {
      const map = new Map(), pos = [], nor = [], si = [], sw = [], idx = [];
      for (const v of list) {
        if (!map.has(v)) {
          map.set(v, pos.length / 3);
          pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nor.push(Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2]);
          si.push(SI[v * 4], 0, 0, 0); sw.push(SW[v * 4], SW[v * 4 + 1], 0, 0);
        }
        idx.push(map.get(v));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      g.setIndex(idx);
      g.computeBoundingSphere();
      out[name] = g;
    }
    return out;
  });
}

// six bones on the app's pivots: legs 0.38, arms 0.82, head 0.86
function addBones(body) {
  return BONE_NAMES.map((name, i) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...BONE_AT[i]);
    body.add(b);
    return b;
  });
}

function buildClean(cfg, figId) {
  const S = CLEAN[figId], R = SOFT.rough;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'Body';
  root.add(body);
  const skin = mat(cfg.skin, R.skin);
  const hair = mat(cfg.hairColor, R.hair);
  const bones = addBones(body);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const parts = cleanBody(figId);
  for (const [key, m, name] of [['skin', skin, 'Skin'], ['top', mat(cfg.top, R.cloth), 'Top'], ['bottom', mat(cfg.bottom, R.cloth), 'Bottom']]) {
    const sm = new THREE.SkinnedMesh(parts[key], m);
    sm.name = name;
    sm.castShadow = true;
    body.add(sm);
    sm.bind(skeleton);
  }
  const legs = [bones[1], bones[2]], arms = [bones[3], bones[4]], head = bones[5];

  // round shoes ride on the leg bones
  const Sh = S.shoe;
  legs.forEach((leg, i) => {
    const s = i === 0 ? -1 : 1;
    leg.add(mesh(blob(Sh.w, Sh.h, Sh.l, Sh.p, { ws: 20, hs: 12 }), mat('#fdfdfd', R.shoe), s * Sh.x - leg.position.x, Sh.y - leg.position.y, Sh.z));
    leg.add(mesh(blob(Sh.w + 0.004, 0.022, Sh.l + 0.004, 3, { ws: 20, hs: 6 }), mat('#e4def0', R.shoe), s * Sh.x - leg.position.x, 0.022 - leg.position.y, Sh.z));
  });

  // the head is the soft rounded cube, with the same moulded face (button nose included)
  H = S.head; HKEY = figId;
  head.add(mesh(blob(H.a, H.b, H.c, H.p, { jaw: H.jaw, ws: 36, hs: 26 }), skin, 0, H.cy, 0, { name: 'Head_Skin' }));
  const k = H.a / SOFT.head.a; // face parts keep their size; their sideways spots follow the head's width
  const eyes = addFace(head, skin, hair, {
    eye: { ...SOFT.eye, x: SOFT.eye.x * k }, lashes: S.lashes, brow: { ...SOFT.brow, ...S.brow },
    nose: SOFT.nose, smile: SOFT.smile, blush: { ...SOFT.blush, x: SOFT.blush.x * k },
  });
  FIT_TO = H;
  addHair(head, cfg.hair, hair, cfg.hat);
  addHat(head, cfg.hat, hair, cfg.hair);

  root.traverse((o) => { if (o.isMesh) o.userData.avatar = true; });
  return { root, body, legs, arms, head, eyes };
}

// ---------- the vinyl-figure bodies (boy / girl)
// Each figure is one skinned surface (skin, top and bottom as separate meshes so they recolour
// independently) driven by six bones that sit exactly on the app's pivots, so walking bends the
// hips and shoulders smoothly instead of splitting at seams. Eyes are a separate copy in the Eyes
// group so blinking works; brows, blush and smile are moulded onto the head.
const QMIN = [-0.8, -0.6, -0.8], QSPAN = [1.6, 2.6, 1.6];
const BONE_NAMES = ['Torso', 'Leg_R', 'Leg_L', 'Arm_R', 'Arm_L', 'Head'];
const BONE_AT = [[0, 0, 0], [-0.14, 0.38, 0], [0.14, 0.38, 0], [-0.378, 0.82, 0], [0.378, 0.82, 0], [0, 0.86, 0]];
const unb64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
// hair shells were sculpted for a 0.98 x 0.86 head; these figures' ears stick out, so give the hair a little room
const figureFit = (F) => ({ a: F.meta.head.a * SOFT.figureHairRoom, c: F.meta.head.c * SOFT.figureHairRoom });

function figurePart(figId, key, p) {
  return cached(`fig|${figId}|${key}`, () => {
    const q = new Uint16Array(unb64(p.pos).buffer), nn = new Int8Array(unb64(p.nrm).buffer);
    const pos = new Float32Array(p.n * 3), nrm = new Float32Array(p.n * 3);
    for (let i = 0; i < p.n * 3; i++) { const c = i % 3; pos[i] = QMIN[c] + (q[i] / 65535) * QSPAN[c]; nrm[i] = nn[i] / 127; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    const ib = unb64(p.idx).buffer;
    g.setIndex(new THREE.BufferAttribute(p.idx32 ? new Uint32Array(ib) : new Uint16Array(ib), 1));
    if (p.bw) {
      const bw = unb64(p.bw), si = new Uint16Array(p.n * 4), sw = new Float32Array(p.n * 4);
      for (let v = 0; v < p.n; v++) { si[v * 4] = bw[v * 3]; si[v * 4 + 1] = bw[v * 3 + 1]; sw[v * 4] = bw[v * 3 + 2] / 255; sw[v * 4 + 1] = 1 - bw[v * 3 + 2] / 255; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    if (p.al) {
      const al = unb64(p.al), col = new Float32Array(p.n * 4);
      for (let v = 0; v < p.n; v++) col.set([1, 1, 1, al[v] / 255], v * 4);
      g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    }
    g.computeBoundingSphere();
    return g;
  });
}

function buildFigure(cfg, figId, F) {
  const R = SOFT.rough, P = F.packed;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'Body';
  root.add(body);
  const skin = mat(cfg.skin, R.skin);
  const top = mat(cfg.top, R.cloth);
  const bottom = mat(cfg.bottom, R.cloth);
  const hair = mat(cfg.hairColor, R.hair);
  const shoe = mat('#fdfdfd', R.shoe);
  const sole = mat('#e4def0', R.shoe);

  // bones on the app's pivots: legs 0.38, arms 0.82, head 0.86
  const bones = BONE_NAMES.map((name, i) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...BONE_AT[i]);
    body.add(b);
    return b;
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const [key, m, name] of [['skin', skin, 'Skin'], ['top', top, 'Top'], ['bottom', bottom, 'Bottom']]) {
    const sm = new THREE.SkinnedMesh(figurePart(figId, key, P[key]), m);
    sm.name = name;
    sm.castShadow = true;
    body.add(sm);
    sm.bind(skeleton);
  }
  const legs = [bones[1], bones[2]], arms = [bones[3], bones[4]], head = bones[5];

  // shoes ride on the leg bones (the sculpted feet inside them were removed)
  const S = F.meta.shoe;
  legs.forEach((leg, i) => {
    const s = i === 0 ? -1 : 1;
    leg.add(mesh(blob(S.w, S.h, S.l, S.p, { ws: 20, hs: 12 }), shoe, s * S.x - leg.position.x, S.y - leg.position.y, S.z));
    leg.add(mesh(blob(S.w + 0.004, 0.022, S.l + 0.004, 3, { ws: 20, hs: 6 }), sole, s * S.x - leg.position.x, 0.022 - leg.position.y, S.z));
  });

  // face: eye copies in the Eyes group (blink squashes them onto the skin-coloured eye shapes beneath)
  const eyes = new THREE.Group();
  eyes.name = 'Eyes';
  eyes.position.set(...F.meta.eyes);
  head.add(eyes);
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  shine.name = '#ffffff';
  eyes.add(mesh(figurePart(figId, 'eyes', P.eyes), mat(SOFT.eye.color, R.eye), 0, 0, 0, { cast: false }));
  eyes.add(mesh(figurePart(figId, 'shine', P.shine), shine, 0, 0, 0, { cast: false }));
  head.add(mesh(figurePart(figId, 'brow', P.brow), hair, 0, 0, 0, { cast: false }));
  const blush = mesh(figurePart(figId, 'blush', P.blush), mat(SOFT.blush.color, 0.8, { transparent: true, vertexColors: true, depthWrite: false, opacity: 1 }), 0, 0, 0, { cast: false });
  blush.renderOrder = 1;
  head.add(blush);
  if (SOFT.figureMouth) head.add(mesh(figurePart(figId, 'smile', P.smile), mat('#2b2340', 0.5), 0, 0, 0, { cast: false }));

  FIT_TO = figureFit(F);
  addHair(head, cfg.hair, hair, cfg.hat);
  addHat(head, cfg.hat, hair, cfg.hair);

  root.traverse((o) => { if (o.isMesh) o.userData.avatar = true; });
  return { root, body, legs, arms, head, eyes };
}
