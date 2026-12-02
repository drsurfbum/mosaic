// Talks to the site's own server. Every change carries a header the server requires,
// so other websites can't make changes on a visitor's behalf.
export async function api(path, { method = 'GET', body, file } = {}) {
  const opts = { method, credentials: 'same-origin', headers: { 'X-Requested-With': 'mosaic' } };
  if (file) {
    opts.body = file;
    opts.headers['Content-Type'] = file.type || 'application/octet-stream';
  } else if (body !== undefined) {
    opts.body = JSON.stringify(body);
    opts.headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // A kid's screen time ran out: the timer shows the lock screen.
    if (res.status === 423) window.dispatchEvent(new Event('mosaic:locked'));
    const err = new Error(data.error || `The server answered ${res.status}.`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function uploadPicture(file) {
  if (!file) throw new Error('Choose a picture first.');
  if (file.size > 8 * 1024 * 1024) throw new Error('That picture is larger than 8 MB.');
  const { url } = await api('/api/uploads', { method: 'POST', file });
  return url;
}
