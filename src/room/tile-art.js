// Soft generated pictures for tiles that have no photo yet, drawn straight onto a canvas
// (so WebGL textures never get "tainted" by SVG pictures on older iPads).

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

const FALLBACK = ['#efe6ff', '#b49cff', '#ffffff'];

export function drawTileArt(ctx, x, y, w, h, tile) {
  const [a, b, c] = tile.palette && tile.palette.length >= 3 ? tile.palette : FALLBACK;
  const r = rng(hash(String(tile.id) + (tile.title || '')));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = a;
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i < 4; i++) {
    ctx.globalAlpha = 0.22 + r() * 0.35;
    ctx.fillStyle = i % 2 ? c : b;
    ctx.beginPath();
    ctx.arc(x + r() * w, y + r() * h, (0.18 + r() * 0.4) * w, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // one simple "thing" so tiles read as pictures of different stuff
  const kind = hash(String(tile.id) + 'k') % 4;
  const cx = x + w * (0.4 + r() * 0.2);
  const cy = y + h * (0.55 + r() * 0.1);
  const s = Math.min(w, h) * 0.32;
  ctx.fillStyle = b;
  if (kind === 0) { roundRectPath(ctx, cx - s * 0.6, cy - s * 0.6, s * 1.2, s * 1.3, s * 0.25); ctx.fill(); }
  else if (kind === 1) { ctx.beginPath(); ctx.arc(cx, cy, s * 0.7, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx - s * 0.2, cy - s * 0.2, s * 0.22, 0, Math.PI * 2); ctx.fill(); }
  else if (kind === 2) { ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x + w * 0.35, y + h * 0.5); ctx.lineTo(x + w * 0.6, y + h * 0.72); ctx.lineTo(x + w * 0.8, y + h * 0.45); ctx.lineTo(x + w, y + h * 0.7); ctx.lineTo(x + w, y + h); ctx.fill(); }
  else { // star
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 ? s * 0.32 : s * 0.75;
      ctx.lineTo(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

const urlCache = new Map();
export function tileDataUrl(tile, w = 240, ratio = 1.25) {
  const key = `${tile.id}|${w}|${ratio}`;
  if (urlCache.has(key)) return urlCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = Math.round(w * ratio);
  drawTileArt(cv.getContext('2d'), 0, 0, cv.width, cv.height, tile);
  const url = cv.toDataURL('image/png');
  urlCache.set(key, url);
  return url;
}

export const tileSrc = (tile) => tile.src || tileDataUrl(tile);
