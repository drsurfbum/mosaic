// Copies a picture from a web address onto this server, so what was approved can't be
// swapped later by whoever runs the other site.
//   - only http(s) addresses on the public internet (no localhost or home/office network
//     addresses, checked on the address actually connected to, every redirect included)
//   - size cap, time limit, and the bytes must really be a PNG, JPEG, GIF or WebP
// Returns the local address, e.g. "/uploads/<32 hex>.jpg". The file name is the picture's
// own fingerprint, so the same picture added twice is stored once.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import crypto from 'node:crypto';
import path from 'node:path';
import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { sniffVideo, videoSeconds, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS } from './tile-media.js';

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 4;

export function sniffImage(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 6 && buf.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// Saves picture bytes under uploads/ and returns the local address.
export function storeImage(buf, uploadsDir) {
  const ext = sniffImage(buf);
  if (!ext) throw fail(415, 'That isn’t a PNG, JPEG, GIF or WebP picture.');
  const name = `${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32)}.${ext}`;
  const file = path.join(uploadsDir, name);
  if (!existsSync(file)) writeFileSync(file, buf);
  return `/uploads/${name}`;
}

export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const s = ip.toLowerCase();
  if (s.startsWith('::ffff:')) return isPrivateAddress(s.slice(7));
  return s === '::' || s === '::1' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe8') || s.startsWith('fe9')
    || s.startsWith('fea') || s.startsWith('feb') || s.startsWith('ff');
}

function fail(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function get(url, allowPrivate, { accept = 'image/*', maxBytes = MAX_BYTES, what = 'picture', userAgent = 'Mosaic-image-copier/1.0' } = {}) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    // Checking inside lookup means the address we check is the one we connect to.
    // Node may ask for one address or a list (when it tries IPv4 and IPv6 in turn).
    const lookup = (host, opts, cb) => dns.lookup(host, opts, (err, address, family) => {
      if (err) return cb(err);
      const list = Array.isArray(address) ? address : [{ address, family }];
      if (!allowPrivate && list.some((a) => isPrivateAddress(a.address))) return cb(fail(400, 'That picture address points to a private network.'));
      return Array.isArray(address) ? cb(null, address) : cb(null, address, family);
    });
    const req = lib.get(url, { lookup, timeout: TIMEOUT_MS, headers: { 'User-Agent': userAgent, Accept: accept } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve({ redirect: new URL(res.headers.location, url) });
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(fail(400, `That ${what} address didn’t work (the other site answered ${res.statusCode}).`));
      }
      if (Number(res.headers['content-length']) > maxBytes) {
        res.destroy();
        return reject(fail(413, `That ${what} is too large.`));
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > maxBytes) { res.destroy(); reject(fail(413, `That ${what} is too large.`)); return; }
        chunks.push(c);
      });
      res.on('end', () => resolve({ body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(fail(504, `That ${what} took too long to download.`)));
    req.on('error', (e) => reject(e.status ? e : fail(400, `That ${what} address couldn’t be reached.`)));
  });
}

async function safeGet(address, allowPrivate, opts) {
  const what = opts.what;
  const stopAt = opts.stopAt;
  let url;
  try { url = new URL(String(address || '').trim()); } catch { throw fail(400, `That ${what} address isn’t a web address.`); }
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    if (!/^https?:$/.test(url.protocol)) throw fail(400, `${what[0].toUpperCase()}${what.slice(1)} addresses must start with https://`);
    if (url.username || url.password) throw fail(400, `That ${what} address isn’t allowed.`);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && !allowPrivate && isPrivateAddress(host)) throw fail(400, `That ${what} address points to a private network.`);
    if (i > 0 && stopAt && stopAt(url)) return { url, body: null };
    const r = await get(url, allowPrivate, opts);
    if (r.redirect) { url = r.redirect; continue; }
    return stopAt ? { url, body: r.body } : r.body;
  }
  throw fail(400, `That ${what} address redirects too many times.`);
}

export async function fetchImageToUploads(address, uploadsDir, { allowPrivate = false } = {}) {
  const body = await safeGet(address, allowPrivate, { what: 'picture' });
  return storeImage(body, uploadsDir);
}

// Copies a short video (such as a Pinterest video pin's MP4) onto this server, with the same
// network rules. It must really be an MP4 or MOV and no longer than a curator's own uploads.
export async function fetchVideoToUploads(address, uploadsDir, { allowPrivate = false } = {}) {
  const body = await safeGet(address, allowPrivate, { what: 'video', accept: 'video/mp4,video/*;q=0.9,*/*;q=0.5', maxBytes: MAX_VIDEO_BYTES });
  const ext = sniffVideo(body.subarray(0, 16));
  if (ext !== 'mp4' && ext !== 'mov') throw fail(415, 'That video isn’t an MP4.');
  const name = `${crypto.createHash('sha256').update(body).digest('hex').slice(0, 32)}.mp4`;
  const file = path.join(uploadsDir, name);
  if (!existsSync(file)) writeFileSync(file, body);
  const secs = videoSeconds(file);
  if (secs != null && secs > MAX_VIDEO_SECONDS + 0.5) {
    try { unlinkSync(file); } catch { /* gone */ }
    throw fail(422, `That video is ${Math.round(secs)} seconds long. Videos can be up to ${MAX_VIDEO_SECONDS} seconds.`);
  }
  return { url: `/uploads/${name}`, seconds: secs };
}

// Reads a small text document (such as a board's RSS feed) with the same network rules.
export async function fetchText(address, { allowPrivate = false, maxBytes = 2 * 1024 * 1024 } = {}) {
  const body = await safeGet(address, allowPrivate, { what: 'feed', accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5', maxBytes });
  return body.toString('utf8');
}

// Reads a web page (such as a craft's instructions) with the same network rules.
export async function fetchPage(address, { allowPrivate = false, maxBytes = 3 * 1024 * 1024 } = {}) {
  const body = await safeGet(address, allowPrivate, { what: 'page', accept: 'text/html, application/xhtml+xml;q=0.9, */*;q=0.5', maxBytes });
  return body.toString('utf8');
}

// Follows a short link (such as a pin.it link from the Pinterest app) to where it leads, with the
// same network rules. Stops as soon as stopAt(url) says the address is the one wanted, without
// loading that page. Returns { url, body } — body is the last page's text if no stop matched.
export async function followLink(address, { allowPrivate = false, stopAt = () => false } = {}) {
  const r = await safeGet(address, allowPrivate, { what: 'link', accept: 'text/html,*/*;q=0.8', maxBytes: 1024 * 1024, stopAt, userAgent: 'Mozilla/5.0 (compatible; Mosaic/1.0; +https://mosaictiles.app)' });
  return { url: r.url.href, body: r.body ? r.body.toString('utf8') : '' };
}
