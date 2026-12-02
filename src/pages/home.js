// Welcome page: the only page anyone can see without signing in.
// Mosaic is invite-only, so this is a log-in box and a way in for invited parents.
import '../styles.css';
import '../welcome.css';
import { loadContent } from '../store.js';
import { currentUser } from '../auth.js';
import { placeholder } from '../images.js';
import { esc, mark, loginForm, bindForms, setTitle } from '../ui.js';

const content = await loadContent({ signedOutOk: true });
const params = new URLSearchParams(location.search);

// Only send people on to a page of this site.
const next = (() => {
  const n = params.get('next') || '';
  return /^\/(?!\/)[^\s\\]*$/.test(n) && !n.startsWith('/?') ? n : '';
})();
const home = (u) => next || (u?.role === 'parent' ? '/family/' : '/homefeed/');

if (currentUser()) {
  location.replace(home(currentUser()));
} else {
  setTitle(content, '');
  const palettes = [
    ['#e8e2ff', '#6246ea', '#f6f3ff'], ['#ffe9d6', '#ff8e3c', '#fff6ee'], ['#dcf5e9', '#2cb67d', '#f1fbf6'],
    ['#ffe0ee', '#f25f9c', '#fff3f8'], ['#dff1ff', '#3da9fc', '#f2f9ff'], ['#fff6cc', '#e0b000', '#fffbea'],
  ];
  const tiles = Array.from({ length: 18 }, (_, i) => {
    const ratio = [1.3, 1, 1.5, 1.2][i % 4];
    return `<img alt="" src="${placeholder(`welcome${i}`, palettes[i % palettes.length], ratio)}" style="aspect-ratio:1/${ratio}">`;
  }).join('');

  document.getElementById('app').innerHTML = `
  <main class="wl" id="main">
    <div class="wl-bg" aria-hidden="true">${tiles}</div>
    <div class="wl-in">
      <div class="wl-brand">${mark(40)}<span>${esc(content.site?.name || 'Mosaic')}</span></div>
      <p class="wl-tag">A safe place for kids to collect and share ideas. Every tile is checked by a grown-up before anyone sees it.</p>
      ${loginForm(content, { title: 'Welcome back' })}
      <a class="wl-tour" href="/guide/">New to Mosaic? See how it works</a>
    </div>
  </main>`;
  bindForms(document, { after: (u) => location.replace(home(u)) });
  document.getElementById('lg-login')?.focus();
}
