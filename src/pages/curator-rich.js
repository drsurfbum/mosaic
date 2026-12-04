// Tiles that are more than one picture, on the curator page:
//   - more pictures, so kids can swipe through them (up to 10 with the cover)
//   - how-to steps saved inside Mosaic, typed in or pulled from a craft or recipe page
//   - a short video (up to 90 seconds); it waits for the admin to watch it first
// Everything is stored on the Mosaic server, like every other picture.
import { api } from '../api.js';
import { esc } from '../ui.js';

export const MAX_PICTURES = 10;
export const MAX_STEPS = 40;
export const MAX_VIDEO_MB = 60;
export const MAX_VIDEO_SECONDS = 90;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// "3 pictures · 5 steps · video", or '' for a plain one-picture tile.
export function richSummary(d) {
  const bits = [];
  if (d.pictures?.length) bits.push(plural(d.pictures.length + 1, 'picture'));
  if (d.steps?.length) bits.push(plural(d.steps.length, 'step'));
  if (d.video) bits.push('video');
  return bits.join(' · ');
}

// The badge row on a draft or tile card, with the button that opens the editor.
export function richRow(d, attr = 'data-rich') {
  const sum = richSummary(d);
  return `<div class="cu-rich">
    ${sum ? `<span class="cu-rich-sum">${esc(sum)}</span>` : ''}
    <button class="ad-link" type="button" ${attr}>${sum ? 'Change pictures, steps…' : '＋ More pictures, steps or a video'}</button>
  </div>`;
}

// ------------------------------------------------------------ video
function uploadWithProgress(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.withCredentials = true;
    x.setRequestHeader('X-Requested-With', 'mosaic');
    x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onload = () => {
      let data = {};
      try { data = JSON.parse(x.responseText); } catch { /* not json */ }
      if (x.status >= 200 && x.status < 300) resolve(data);
      else reject(new Error(data.error || `The server answered ${x.status}.`));
    };
    x.onerror = () => reject(new Error('The upload was cut off. Check the connection and try again.'));
    x.send(file);
  });
}

function once(el, ev, ms = 15000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, ms);
    const ok = () => { cleanup(); resolve(); };
    const bad = () => { cleanup(); reject(new Error('error')); };
    const cleanup = () => { clearTimeout(t); el.removeEventListener(ev, ok); el.removeEventListener('error', bad); };
    el.addEventListener(ev, ok);
    el.addEventListener('error', bad);
  });
}

// Reads a video in the browser: its length, a cover picture and a few stills for the
// admin. Then uploads the video and the pictures. Returns the draft fields.
export async function prepareVideo(file, { uploadBlob, onStatus = () => {} }) {
  if (!/^video\/(mp4|quicktime|webm)$/.test(file.type) && !/\.(mp4|m4v|mov|webm)$/i.test(file.name)) throw new Error('Choose an MP4, MOV or WebM video.');
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`That video is larger than ${MAX_VIDEO_MB} MB. Trim it on your phone first.`);
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  try {
    try { await once(v, 'loadeddata'); } catch { throw new Error('This browser can’t play that video, so Mosaic can’t check it. Try an MP4, or send it from an iPhone or Safari.'); }
    const secs = v.duration;
    if (!Number.isFinite(secs) || secs <= 0) throw new Error('That video couldn’t be read.');
    if (secs > MAX_VIDEO_SECONDS + 0.5) throw new Error(`That video is ${Math.round(secs)} seconds long. Videos can be up to ${MAX_VIDEO_SECONDS} seconds: trim it first.`);
    const w0 = v.videoWidth || 720;
    const h0 = v.videoHeight || 1280;
    const scale = Math.min(1, 1280 / Math.max(w0, h0));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w0 * scale);
    canvas.height = Math.round(h0 * scale);
    const ctx = canvas.getContext('2d');
    const grab = async (t) => {
      v.currentTime = Math.min(Math.max(0, t), Math.max(0, secs - 0.05));
      await once(v, 'seeked');
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.84));
      if (!blob) throw new Error('A still from the video couldn’t be made.');
      return uploadBlob(blob);
    };
    onStatus('Taking stills from the video…');
    const cover = await grab(Math.min(1, secs / 3));
    const frames = [];
    for (const f of [0.15, 0.4, 0.65, 0.9]) frames.push(await grab(secs * f));
    onStatus('Uploading the video… 0%');
    const r = await uploadWithProgress('/api/curator/videos', file, (p) => onStatus(`Uploading the video… ${Math.round(p * 100)}%`));
    onStatus('');
    return { video: r.url, frames, image: cover, ratio: Math.min(3, Math.max(0.5, Math.round((h0 / w0) * 100) / 100)), seconds: Math.round(secs) };
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}

// ------------------------------------------------------------ how-to from a page
export async function fetchHowTo(address) {
  return api('/api/curator/howto', { method: 'POST', body: { url: address } });
}

// ------------------------------------------------------------ the editor
// Opens a dialog for pictures, steps, credit and video. `d` is a draft or tile:
// { image, pictures, steps, credit, video, frames }. `onSave` gets the new values.
export function richDialog(d, { dialog, preparePicture, uploadBlob, onSave, allowVideo = true, title = 'Pictures, steps and video' }) {
  const st = {
    pictures: [...(d.pictures || [])],
    steps: (d.steps || []).map((s) => ({ text: s.text || '', image: s.image || '' })),
    credit: d.credit || '',
    video: d.video || '',
    frames: [...(d.frames || [])],
    image: d.image,
    ratio: d.ratio,
  };
  const host = dialog('<div class="cu-rd"></div>');
  const root = host.querySelector('.cu-rd');
  let msg = '';

  const draw = () => {
    root.innerHTML = `
      <h2>${esc(title)}</h2>
      <section class="cu-rd-s">
        <h3>Pictures <small>${st.pictures.length + 1} of ${MAX_PICTURES}</small></h3>
        <p class="ad-small">Kids swipe through these. The first one is the cover they see in the grid.</p>
        <div class="cu-rd-pics">
          <figure class="cu-rd-pic is-cover"><img alt="" src="${esc(st.image)}"><figcaption>Cover</figcaption></figure>
          ${st.pictures.map((p, i) => `
          <figure class="cu-rd-pic"><img alt="" src="${esc(p)}">
            <div class="cu-rd-pb">
              <button type="button" data-pic-left="${i}" aria-label="Move earlier">‹</button>
              <button type="button" data-pic-cover="${i}" title="Make this the cover">★</button>
              <button type="button" data-pic-x="${i}" aria-label="Remove">✕</button>
              <button type="button" data-pic-right="${i}" aria-label="Move later">›</button>
            </div></figure>`).join('')}
          ${st.pictures.length + 1 < MAX_PICTURES ? '<label class="cu-rd-add">＋<span>Add pictures</span><input type="file" accept="image/*" multiple hidden data-add-pics></label>' : ''}
        </div>
      </section>

      <section class="cu-rd-s">
        <h3>How-to steps <small>${st.steps.length ? plural(st.steps.length, 'step') : 'optional'}</small></h3>
        <p class="ad-small">Saved inside Mosaic, so kids follow the steps here and never visit the other site. Paste a craft or recipe page to start from its steps, then trim them. Short steps in your own words are best.</p>
        <div class="cu-rd-fetch">
          <input class="field" type="url" data-howto-url placeholder="https://… page with the instructions" aria-label="Page with the instructions">
          <button class="btn btn-gray" type="button" data-howto>Get the steps</button>
        </div>
        <ol class="cu-rd-steps">
          ${st.steps.map((s, i) => `
          <li class="cu-rd-step">
            <div class="cu-rd-simg">${s.image ? `<img alt="" src="${esc(s.image)}"><button type="button" class="cu-x" data-step-noimg="${i}" aria-label="Remove the picture">✕</button>` : `<label class="cu-rd-sadd">＋ Picture<input type="file" accept="image/*" hidden data-step-img="${i}"></label>`}</div>
            <textarea class="field ad-area" rows="2" maxlength="600" data-step-text="${i}" placeholder="What to do in this step">${esc(s.text)}</textarea>
            <div class="cu-rd-sb">
              <button type="button" data-step-up="${i}" aria-label="Move up">↑</button>
              <button type="button" data-step-down="${i}" aria-label="Move down">↓</button>
              <button type="button" data-step-x="${i}" aria-label="Remove step">✕</button>
            </div>
          </li>`).join('')}
        </ol>
        ${st.steps.length < MAX_STEPS ? '<button class="btn btn-gray" type="button" data-step-add>＋ Add a step</button>' : ''}
        <label class="ad-field cu-rd-credit"><span>Idea from (shown to kids as plain text, not a link)</span><input class="field" data-credit maxlength="120" value="${esc(st.credit)}" placeholder="e.g. Happy Crafts blog"></label>
      </section>

      ${allowVideo ? `
      <section class="cu-rd-s">
        <h3>Video <small>optional</small></h3>
        ${st.video
          ? `<video class="cu-rd-video" src="${esc(st.video)}" controls playsinline preload="metadata" poster="${esc(st.image)}"></video>
             <p class="ad-small">The admin watches every video, with the sound on, before kids can see it.</p>
             <button class="btn btn-gray" type="button" data-video-x>Remove the video</button>`
          : `<p class="ad-small">Up to ${MAX_VIDEO_SECONDS} seconds and ${MAX_VIDEO_MB} MB. Watch it all the way through with the sound on first. The admin watches it too before kids can see it.</p>
             <label class="btn btn-gray ad-upload">Choose a video…<input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" hidden data-video></label>`}
      </section>` : (d.video ? '<p class="ad-small">This tile’s video can’t be changed. To use a different one, add a new tile.</p>' : '')}

      <p class="ad-small cu-rd-msg" role="status" aria-live="polite">${esc(msg)}</p>
      <div class="ad-dlg-actions"><span style="flex:1"></span><button class="btn btn-gray" type="button" data-close>Cancel</button><button class="btn btn-red" type="button" data-done>Done</button></div>`;
    bind();
  };
  const say = (t) => { msg = t; const el = root.querySelector('.cu-rd-msg'); if (el) el.textContent = t; };
  const keepText = () => {
    root.querySelectorAll('[data-step-text]').forEach((t) => { st.steps[Number(t.dataset.stepText)].text = t.value; });
    const c = root.querySelector('[data-credit]');
    if (c) st.credit = c.value;
  };
  const swap = (a, i, j) => { if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; };
  const on = (sel, fn, ev = 'click') => root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, async (e) => { keepText(); await fn(el, e); }));

  function bind() {
    host.querySelectorAll('[data-close]').forEach((x) => x.addEventListener('click', () => { host.innerHTML = ''; }));
    on('[data-add-pics]', async (el) => {
      const files = [...el.files].slice(0, MAX_PICTURES - 1 - st.pictures.length);
      for (let i = 0; i < files.length; i++) {
        say(`Preparing picture ${i + 1} of ${files.length}…`);
        try { st.pictures.push((await preparePicture(files[i])).image); } catch (err) { say(err.message); return draw(); }
      }
      msg = '';
      draw();
    }, 'change');
    on('[data-pic-left]', (el) => { swap(st.pictures, +el.dataset.picLeft, +el.dataset.picLeft - 1); draw(); });
    on('[data-pic-right]', (el) => { swap(st.pictures, +el.dataset.picRight, +el.dataset.picRight + 1); draw(); });
    on('[data-pic-x]', (el) => { st.pictures.splice(+el.dataset.picX, 1); draw(); });
    on('[data-pic-cover]', (el) => {
      const i = +el.dataset.picCover;
      const old = st.image;
      st.image = st.pictures[i];
      st.pictures[i] = old;
      const img = new Image();
      img.onload = () => { st.ratio = Math.min(3, Math.max(0.5, Math.round((img.naturalHeight / img.naturalWidth) * 100) / 100)); };
      img.src = st.image;
      draw();
    });

    on('[data-howto]', async () => {
      const address = root.querySelector('[data-howto-url]').value.trim();
      if (!address) return say('Paste the address of the page first.');
      say('Reading the page…');
      try {
        const r = await fetchHowTo(address);
        if (st.steps.some((s) => s.text.trim()) && !confirm(`Replace your ${plural(st.steps.length, 'step')} with the ${plural(r.steps.length, 'step')} from that page?`)) return say('');
        st.steps = r.steps.slice(0, MAX_STEPS);
        if (!st.credit) st.credit = r.credit || '';
        msg = `${plural(r.steps.length, 'step')} found${r.reasons?.length ? `. Careful: ${r.reasons.join(' ')}` : '. Trim them into short, kid-friendly steps.'}`;
        draw();
      } catch (err) { say(err.message); }
    });
    on('[data-step-add]', () => { st.steps.push({ text: '', image: '' }); draw(); root.querySelector(`[data-step-text="${st.steps.length - 1}"]`)?.focus(); });
    on('[data-step-up]', (el) => { swap(st.steps, +el.dataset.stepUp, +el.dataset.stepUp - 1); draw(); });
    on('[data-step-down]', (el) => { swap(st.steps, +el.dataset.stepDown, +el.dataset.stepDown + 1); draw(); });
    on('[data-step-x]', (el) => { st.steps.splice(+el.dataset.stepX, 1); draw(); });
    on('[data-step-noimg]', (el) => { st.steps[+el.dataset.stepNoimg].image = ''; draw(); });
    on('[data-step-img]', async (el) => {
      const f = el.files[0];
      if (!f) return;
      say('Preparing the picture…');
      try { st.steps[+el.dataset.stepImg].image = (await preparePicture(f)).image; msg = ''; } catch (err) { msg = err.message; }
      draw();
    }, 'change');

    on('[data-video]', async (el) => {
      const f = el.files[0];
      if (!f) return;
      try {
        const r = await prepareVideo(f, { uploadBlob, onStatus: say });
        st.video = r.video;
        st.frames = r.frames;
        // A tile that's mainly a video gets a still from it as its cover.
        if (confirm('Use a still from the video as the tile’s cover picture?')) {
          if (st.image && st.pictures.length < MAX_PICTURES - 1) st.pictures.unshift(st.image);
          st.image = r.image;
          st.ratio = r.ratio;
        }
        msg = `Video added (${r.seconds} seconds). It goes to the admin to watch before kids see it.`;
        draw();
      } catch (err) { say(err.message); }
    }, 'change');
    on('[data-video-x]', () => { st.video = ''; st.frames = []; draw(); });

    on('[data-done]', async () => {
      const steps = st.steps.map((s) => ({ text: s.text.trim(), image: s.image })).filter((s) => s.text || s.image);
      try {
        await onSave({ image: st.image, ratio: st.ratio, pictures: st.pictures, steps, credit: st.credit.trim(), video: st.video, frames: st.frames });
        host.innerHTML = '';
      } catch (err) { say(err.message); }
    });
  }
  draw();
  return host;
}
