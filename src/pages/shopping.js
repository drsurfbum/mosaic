import '../styles.css';
import { loadContent, feedPins, section } from '../store.js';
import { approvedSrc, approvedPin } from '../images.js';
import {
  esc, icon, appShell, masonry, bindOpeners, bindForms, bindSearch, bindPinDetails, setTitle, openModal, loginForm, currentUser,
} from '../ui.js';
import { draftBanner } from './common.js';

const content = await loadContent();
const page = content.pages?.shopping || {};
setTitle(content, 'Discover shopping inspiration');

const ok = (x) => approvedPin(content, x.pin);
const collections = (page.collections || []).filter(ok);
const trends = (page.trends || []).filter(ok);
const interests = (page.interests || []).filter(ok);
const link = (t) => `/homefeed/?q=${encodeURIComponent(t)}`;

document.getElementById('app').innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${draftBanner()}
  ${appShell(content, 'shop')}
  <main id="main" class="app-main" role="main">
    <div class="app-col" style="max-width:1248px">
      ${section(content, 'shopping', 'collections') ? `
      <h1 class="sh-title">${esc(page.title)}</h1>
      <div class="sh-cards">
        ${collections.map((c) => `
          <a class="sh-card" href="${link(c.title)}">
            <img alt="" src="${approvedSrc(content, c.pin, 0.76)}">
            <span class="sh-bag" aria-hidden="true">${icon.bag}</span>
            <span class="sh-text"><span class="sh-kicker" style="display:block">${esc(c.kicker)}</span><h2 class="sh-name">${esc(c.title)}</h2></span>
          </a>`).join('')}
      </div>
      <div class="sh-more"><a class="btn btn-gray" href="/homefeed/">See more</a></div>` : ''}
      ${section(content, 'shopping', 'trends') && trends.length ? `
      <div class="sh-sec">
        <div class="row-head" style="margin:0 0 15px"><h2 class="h-section">${esc(page.trendsTitle)}</h2></div>
        <section class="trend-grid" aria-label="${esc(page.trendsTitle)}">
          ${trends.map((t) => `<a class="trend" href="${link(t.title)}"><img alt="" src="${approvedSrc(content, t.pin, 0.5)}"><span>${esc(t.title)}</span></a>`).join('')}
        </section>
      </div>` : ''}
      ${section(content, 'shopping', 'explore') ? `
      <section class="sh-sec" aria-label="${esc(page.exploreTitle)}">
        <div class="row-head" style="margin:0 0 16px"><h2 class="h-section">${esc(page.exploreTitle)}</h2></div>
        <div class="masonry" id="shop-pins"></div>
      </section>` : ''}
      ${section(content, 'shopping', 'interests') && interests.length ? `
      <div class="sh-sec">
        <div class="row-head" style="margin:0 0 16px"><h2 class="h-section">${esc(page.interestsTitle)}</h2></div>
        <section class="interest-row" aria-label="${esc(page.interestsTitle)}">
          ${interests.map((t) => `<a class="interest" href="${link(t.title)}"><img alt="" src="${approvedSrc(content, t.pin, 0.85)}"><span>${esc(t.title)}</span></a>`).join('')}
        </section>
      </div>` : ''}
      <div style="height:60px"></div>
    </div>
  </main>
`;

const el = document.getElementById('shop-pins');
if (el) {
  const all = feedPins(content);
  const shopish = all.filter((p) => ['Fashion', 'Home', 'Beauty'].includes(p.category));
  const n = innerWidth >= 1100 ? 10 : innerWidth >= 576 ? 20 : 6;
  masonry(el, (shopish.length ? shopish : all).concat(shopish.length ? all.filter((p) => !shopish.includes(p)) : []).slice(0, n));
}

bindOpeners(content);
bindForms();
bindSearch(content);
bindPinDetails(content);
if (content.settings?.showLoginPrompt && !currentUser()) openModal(loginForm(content), { cls: 'modal-login' });
