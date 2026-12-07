// Tiles that are more than one picture:
//   pictures  extra pictures after the cover, so a tile can be a swipeable carousel
//   steps     how-to steps saved inside Mosaic (text + an optional picture each), so a
//             craft's instructions live here and kids never leave the app to read them
//   credit    where the idea came from, shown to kids as plain text (never a link)
//   video     a short clip a curator uploaded; it waits for the admin to watch it
//   frames    stills taken from the video for the admin's review (never sent to kids)
// Everything a kid can see is stored on this server, like every other picture.
import crypto from 'node:crypto';
import path from 'node:path';
import { createWriteStream, existsSync, renameSync, unlinkSync, openSync, readSync, closeSync, fstatSync } from 'node:fs';

export const LOCAL_IMAGE = /^\/uploads\/[a-f0-9]{32}\.(png|jpg|gif|webp)$/;
export const LOCAL_VIDEO = /^\/uploads\/[a-f0-9]{32}\.(mp4|mov|webm)$/;
export const MAX_PICTURES = 10; // cover included
export const MAX_STEPS = 40;
export const MAX_VIDEO_BYTES = 60 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 90;

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// The extra fields of a tile, cleaned. `picture` turns an address into a stored-picture
// address (or ''), so the caller decides whether web addresses are allowed.
export function cleanMedia(p, picture) {
  const out = {};
  const pics = Array.isArray(p.pictures) ? [...new Set(p.pictures.map(picture).filter(Boolean))].slice(0, MAX_PICTURES - 1) : [];
  if (pics.length) out.pictures = pics;
  const steps = Array.isArray(p.steps)
    ? p.steps.map((s) => {
      if (typeof s === 'string') s = { text: s };
      if (!s || typeof s !== 'object') return null;
      const text = str(s.text, 600);
      const image = picture(s.image);
      return text || image ? { text, ...(image ? { image } : {}) } : null;
    }).filter(Boolean).slice(0, MAX_STEPS)
    : [];
  if (steps.length) out.steps = steps;
  const credit = str(p.credit, 120);
  if (credit) out.credit = credit;
  const video = str(p.video, 80);
  if (LOCAL_VIDEO.test(video)) {
    out.video = video;
    const frames = Array.isArray(p.frames) ? p.frames.map((f) => (LOCAL_IMAGE.test(f || '') ? f : '')).filter(Boolean).slice(0, 8) : [];
    if (frames.length) out.frames = frames;
  }
  return out;
}

// All the words on a tile, for the word filters.
export function tileText(p) {
  return [p.title, p.description, p.category, ...(p.tags || []), p.credit, ...(p.steps || []).map((s) => s.text)].filter(Boolean).join(' \n ');
}

// What kids are sent: only stored pictures and videos, no review stills.
export function mediaForVisitors(p) {
  const out = {};
  const pics = (p.pictures || []).filter((u) => LOCAL_IMAGE.test(u));
  if (pics.length) out.pictures = pics;
  if (p.steps?.length) out.steps = p.steps.map((s) => ({ text: s.text || '', ...(LOCAL_IMAGE.test(s.image || '') ? { image: s.image } : {}) }));
  if (p.credit) out.credit = p.credit;
  if (LOCAL_VIDEO.test(p.video || '')) out.video = p.video;
  return out;
}

// Every picture address on a tile (cover, carousel, steps, video stills).
export function allPictures(p) {
  return [p.image, ...(p.pictures || []), ...(p.steps || []).map((s) => s.image), ...(p.frames || [])].filter(Boolean);
}

// ------------------------------------------------------------------ video files
export function sniffVideo(buf) {
  if (buf.length >= 12 && buf.toString('ascii', 4, 8) === 'ftyp') {
    return buf.toString('ascii', 8, 12) === 'qt  ' ? 'mov' : 'mp4';
  }
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  return null;
}

// Length in seconds of an MP4 or MOV file (from its movie header), or null if unknown.
export function videoSeconds(file) {
  let fd;
  try {
    fd = openSync(file, 'r');
    const size = fstatSync(fd).size;
    const read = (pos, len) => { const b = Buffer.alloc(len); const n = readSync(fd, b, 0, len, pos); return b.subarray(0, n); };
    const findBox = (start, end, type) => {
      let pos = start;
      while (pos + 8 <= end) {
        const h = read(pos, 16);
        if (h.length < 8) return null;
        let len = h.readUInt32BE(0);
        let head = 8;
        if (len === 1) { len = Number(h.readBigUInt64BE(8)); head = 16; } else if (len === 0) len = end - pos;
        if (len < head) return null;
        if (h.toString('ascii', 4, 8) === type) return { start: pos + head, end: pos + len };
        pos += len;
      }
      return null;
    };
    const moov = findBox(0, size, 'moov');
    if (!moov) return null;
    const mvhd = findBox(moov.start, moov.end, 'mvhd');
    if (!mvhd) return null;
    const b = read(mvhd.start, 32);
    const v1 = b[0] === 1;
    const scale = v1 ? b.readUInt32BE(20) : b.readUInt32BE(12);
    const dur = v1 ? Number(b.readBigUInt64BE(24)) : b.readUInt32BE(16);
    return scale ? dur / scale : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function fail(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// Streams an uploaded video to disk (it can be tens of megabytes), checks it really is
// an MP4, MOV or WebM and isn't too long, and names it by its own fingerprint.
export function storeVideo(req, uploadsDir) {
  return new Promise((resolve, reject) => {
    const tmp = path.join(uploadsDir, `.upload-${crypto.randomBytes(8).toString('hex')}`);
    const out = createWriteStream(tmp);
    const hash = crypto.createHash('sha256');
    let size = 0;
    let head = Buffer.alloc(0);
    let done = false;
    const stop = (err) => {
      if (done) return;
      done = true;
      req.unpipe?.(out);
      req.resume();
      out.destroy();
      try { unlinkSync(tmp); } catch { /* not written yet */ }
      reject(err);
    };
    if (Number(req.headers['content-length']) > MAX_VIDEO_BYTES) return stop(fail(413, `Videos can be up to ${MAX_VIDEO_BYTES / 1024 / 1024} MB.`));
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > MAX_VIDEO_BYTES) return stop(fail(413, `Videos can be up to ${MAX_VIDEO_BYTES / 1024 / 1024} MB.`));
      if (head.length < 16) head = Buffer.concat([head, c]).subarray(0, 16);
      hash.update(c);
      out.write(c);
    });
    req.on('error', () => stop(fail(400, 'The video upload was cut off.')));
    req.on('end', () => {
      if (done) return;
      out.end(() => {
        if (done) return;
        done = true;
        const ext = sniffVideo(head);
        if (!ext) { try { unlinkSync(tmp); } catch { /* gone */ } return reject(fail(415, 'That isn’t an MP4, MOV or WebM video.')); }
        const secs = ext === 'webm' ? null : videoSeconds(tmp);
        if (secs != null && secs > MAX_VIDEO_SECONDS + 0.5) {
          try { unlinkSync(tmp); } catch { /* gone */ }
          return reject(fail(422, `That video is ${Math.round(secs)} seconds long. Videos can be up to ${MAX_VIDEO_SECONDS} seconds.`));
        }
        const name = `${hash.digest('hex').slice(0, 32)}.${ext}`;
        const file = path.join(uploadsDir, name);
        if (existsSync(file)) unlinkSync(tmp); else renameSync(tmp, file);
        resolve({ url: `/uploads/${name}`, seconds: secs, bytes: size });
      });
    });
  });
}

// Short words that help kids find a tile (search) and help For you match interests.
// Lower case, one to three words each, no repeats.
export function cleanTags(list) {
  if (!Array.isArray(list)) return {};
  const tags = [...new Set(list.map(normTag).filter(Boolean))].slice(0, 12);
  return tags.length ? { tags } : {};
}
export function normTag(x) {
  const t = String(x ?? '').toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}&' -]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return t && t.length <= 30 && t.split(' ').length <= 3 ? t : '';
}
