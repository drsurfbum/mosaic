// "Tell us" button: anyone signed in can send a note to the admin during the beta.
import { api } from './api.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function feedbackButton(cls = 'btn btn-gray') {
  return `<button class="${cls}" type="button" data-feedback title="Tell the grown-ups who run Mosaic what you think">Tell us</button>`;
}

function open() {
  const wrap = document.createElement('div');
  wrap.className = 'fb-modal';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-labelledby', 'fb-title');
  wrap.innerHTML = `
  <div class="fb-scrim" data-fb-close></div>
  <form class="fb-body">
    <h2 id="fb-title">Tell us what you think</h2>
    <p>Something you love, something that’s broken, or an idea for Mosaic. The people who run Mosaic read every note.</p>
    <textarea class="field" id="fb-text" rows="5" maxlength="2000" required placeholder="I wish Mosaic had…"></textarea>
    <p class="fb-msg" role="status"></p>
    <div class="fb-actions"><button class="btn btn-gray" type="button" data-fb-close>Cancel</button><button class="btn btn-red" type="submit">Send</button></div>
  </form>`;
  document.body.appendChild(wrap);
  const text = wrap.querySelector('#fb-text');
  const msg = wrap.querySelector('.fb-msg');
  text.focus();
  const close = () => wrap.remove();
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-fb-close]')) close(); });
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  wrap.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = 'Sending…';
    try {
      await api('/api/feedback', { method: 'POST', body: { message: text.value, page: location.pathname } });
      wrap.querySelector('form').innerHTML = `<h2 id="fb-title">Thank you!</h2><p>Your note was sent.</p><div class="fb-actions"><button class="btn btn-red" type="button" data-fb-close>Done</button></div>`;
      wrap.querySelector('[data-fb-close].btn').focus();
    } catch (err) {
      msg.textContent = esc(err.message);
    }
  });
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-feedback]')) { e.preventDefault(); open(); }
});

const css = `
.fb-modal{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px}
.fb-scrim{position:absolute;inset:0;background:rgba(0,0,0,.45)}
.fb-body{position:relative;background:#fff;color:#111;border-radius:24px;padding:24px;width:min(460px,100%);box-shadow:0 8px 32px rgba(0,0,0,.25)}
.fb-body h2{margin:0 0 8px;font-size:22px}
.fb-body p{margin:0 0 12px;color:#444}
.fb-body textarea{width:100%;box-sizing:border-box;resize:vertical;font:inherit}
.fb-msg{min-height:1.2em;font-size:14px}
.fb-actions{display:flex;gap:8px;justify-content:flex-end}`;
const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);
