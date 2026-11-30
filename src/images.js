// Picture for a pin: the admin's image address when set, otherwise a soft
// generated illustration (gradient + shapes) so the layout never shows a broken image.
import { approvedPins } from './store.js';

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const cache = new Map();

export function placeholder(seedText, palette = ['#e9e4dc', '#9c8f80', '#f7f4ef'], ratio = 1.4) {
  const key = `${seedText}|${palette.join()}|${ratio}`;
  if (cache.has(key)) return cache.get(key);
  const [a, b, c] = palette;
  const r = rng(hash(seedText));
  const w = 240;
  const h = Math.round(w * ratio);
  const shapes = [];
  const n = 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const cx = Math.round(r() * w);
    const cy = Math.round(r() * h);
    const rad = Math.round(25 + r() * 80);
    const op = (0.18 + r() * 0.35).toFixed(2);
    const fill = i % 2 ? c : b;
    shapes.push(`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${fill}" opacity="${op}"/>`);
  }
  // a simple "object" so tiles read as photos of different things
  const ox = Math.round(w * (0.35 + r() * 0.3));
  const oy = Math.round(h * (0.5 + r() * 0.2));
  const ow = Math.round(w * (0.3 + r() * 0.18));
  const kind = hash(seedText + 'k') % 7;
  const half = ow / 2;
  if (kind === 0) { // cup
    shapes.push(`<rect x="${ox - half}" y="${oy - half}" width="${ow}" height="${Math.round(ow * 1.1)}" rx="${Math.round(ow / 5)}" fill="${b}" opacity="0.88"/>`);
    shapes.push(`<ellipse cx="${ox}" cy="${oy - half}" rx="${half}" ry="${Math.round(ow / 7)}" fill="${c}"/>`);
  } else if (kind === 1) { // plate with food
    shapes.push(`<ellipse cx="${ox}" cy="${oy}" rx="${ow}" ry="${Math.round(ow * 0.62)}" fill="${c}"/>`);
    shapes.push(`<ellipse cx="${ox}" cy="${oy - 4}" rx="${Math.round(ow * 0.6)}" ry="${Math.round(ow * 0.36)}" fill="${b}" opacity="0.85"/>`);
  } else if (kind === 2) { // mountains
    shapes.push(`<path d="M0 ${h} L${w * 0.35} ${h * 0.45} L${w * 0.55} ${h * 0.68} L${w * 0.75} ${h * 0.38} L${w} ${h * 0.7} L${w} ${h} Z" fill="${b}" opacity="0.8"/>`);
    shapes.push(`<circle cx="${w * 0.78}" cy="${h * 0.18}" r="${w * 0.08}" fill="${c}"/>`);
  } else if (kind === 3) { // framed picture
    shapes.push(`<rect x="${ox - ow * 0.7}" y="${oy - ow}" width="${ow * 1.4}" height="${ow * 1.7}" fill="${c}"/>`);
    shapes.push(`<rect x="${ox - ow * 0.55}" y="${oy - ow * 0.85}" width="${ow * 1.1}" height="${ow * 1.4}" fill="${b}" opacity="0.75"/>`);
  } else if (kind === 4) { // dress silhouette
    shapes.push(`<path d="M${ox - ow * 0.25} ${oy - ow} h${ow * 0.5} l${ow * 0.1} ${ow * 0.6} l${ow * 0.45} ${ow * 1.3} h-${ow * 1.6} l${ow * 0.45} -${ow * 1.3} Z" fill="${b}" opacity="0.88"/>`);
  } else if (kind === 5) { // leaf / plant
    shapes.push(`<path d="M${ox} ${oy + ow} C ${ox - ow} ${oy}, ${ox - ow * 0.4} ${oy - ow}, ${ox} ${oy - ow * 1.2} C ${ox + ow * 0.4} ${oy - ow}, ${ox + ow} ${oy}, ${ox} ${oy + ow} Z" fill="${b}" opacity="0.85"/>`);
    shapes.push(`<rect x="${ox - ow * 0.45}" y="${oy + ow * 0.8}" width="${ow * 0.9}" height="${ow * 0.7}" rx="8" fill="${c}"/>`);
  } else { // star ornament
    const pts = Array.from({ length: 10 }, (_, k) => {
      const ang = (Math.PI / 5) * k - Math.PI / 2;
      const rr = k % 2 ? half * 0.45 : half;
      return `${(ox + Math.cos(ang) * rr).toFixed(1)},${(oy + Math.sin(ang) * rr).toFixed(1)}`;
    }).join(' ');
    shapes.push(`<line x1="${ox}" y1="0" x2="${ox}" y2="${oy - half}" stroke="${c}" stroke-width="2"/><polygon points="${pts}" fill="${b}" opacity="0.9"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}" stop-opacity="0.55"/></linearGradient></defs><rect width="${w}" height="${h}" fill="${a}"/><rect width="${w}" height="${h}" fill="url(#g)"/>${shapes.join('')}</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  cache.set(key, url);
  return url;
}

const NEUTRAL = ['#efefef', '#d8d8d2', '#f6f6f3'];

export function pinSrc(pin, ratioOverride) {
  if (!pin) return placeholder('empty', NEUTRAL, ratioOverride || 1);
  if (pin.image) return pin.image;
  return placeholder(pin.id + pin.title, pin.palette, ratioOverride || pin.ratio || 1.4);
}

// Resolve a pin id to a picture only if the admin still allows that pin.
export function approvedSrc(content, id, ratio) {
  const pin = approvedPins(content).find((p) => p.id === id);
  return pinSrc(pin || null, ratio);
}

export function approvedPin(content, id) {
  return approvedPins(content).find((p) => p.id === id) || null;
}
