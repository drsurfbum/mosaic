import '../styles.css';
import { loadContent, approvedBoards, feedPins, section } from '../store.js';
import { approvedSrc, approvedPin } from '../images.js';
import {
  esc, icon, appShell, boardCard, masonry, bindOpeners, bindForms, bindSearch, bindPinDetails, setTitle, openModal, loginForm, currentUser,
} from '../ui.js';
import { draftBanner, tabsMore } from './common.js';

const content = await loadContent();
const page = content.pages?.ideas || {};
setTitle(content, 'Explore the best ideas');

const festive = approvedBoards(content, 'ideas-festive');
const featured = approvedBoards(content, 'ideas-featured');
const spot = page.spotlight && approvedPin(content, page.spotlight.pin) ? page.spotlight : null;

const tabs = (content.categories || ['All']).map((c, i) =>
  `<a class="tab ${i === 0 ? 'is-active' : ''}" href="${i === 0 ? '/ideas' : `/homefeed/?q=${encodeURIComponent(c)}`}">${esc(c)}</a>`).join('');

const boardRow = (title, list, more) => `
  <div class="row-head"><h2 class="h-section">${esc(title)}</h2>${more ? '<a class="btn btn-gray" href="/homefeed/">See more</a>' : ''}</div>
  <section class="carousel" aria-label="${esc(title)}"><ul class="boards boards-5">${list.slice(0, 5).map((b) => boardCard(content, b)).join('')}</ul></section>`;

document.getElementById('app').innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${draftBanner()}
  ${appShell(content, 'ideas')}
  <main id="main" class="app-main" role="main">
    <div class="app-col">
      <div class="tabs"><div class="tabs-track">${tabs}</div><button class="tabs-more" aria-label="More topics">${icon.chevronRight}</button></div>
      ${section(content, 'ideas', 'spotlight') ? `
      <div class="ex-hero">
        <div class="ex-text">
          <a class="ex-label" href="/ideas">Explore</a>
          <div class="ex-title" role="heading" aria-level="1">${esc(page.title)}</div>
          <p class="ex-sub">${esc(page.text)}</p>
        </div>
        ${spot ? `<a class="ex-card" href="/homefeed/?q=${encodeURIComponent(spot.title)}">
          <img alt="" src="${approvedSrc(content, spot.pin, 0.5625)}">
          <span class="float-card"><img alt="" src="${approvedSrc(content, spot.pin, 1)}"><span><span class="float-title" style="display:block">${esc(spot.title)}</span><span class="float-sub" style="display:block">${esc(spot.pins)} Pins</span></span></span>
        </a>` : ''}
      </div>` : ''}
      ${section(content, 'ideas', 'festive') && festive.length ? boardRow(page.festiveTitle, festive, true) : ''}
      ${section(content, 'ideas', 'featured') && featured.length ? `<div class="ex-sec">${boardRow(page.featuredTitle, featured, false)}</div>` : ''}
      ${section(content, 'ideas', 'whatsNew') ? `
      <section class="ex-sec ex-sec-new" aria-label="${esc(page.newTitle)}">
        <div class="row-head"><h2 class="h-section">${esc(page.newTitle)}</h2></div>
        <div class="masonry" id="new"></div>
      </section>` : ''}
      <div style="height:48px"></div>
    </div>
  </main>
`;

const newEl = document.getElementById('new');
if (newEl) masonry(newEl, feedPins(content).slice(0, 24));

tabsMore();
bindOpeners(content);
bindForms();
bindSearch(content);
bindPinDetails(content);
if (content.settings?.showLoginPrompt && !currentUser()) openModal(loginForm(content), { cls: 'modal-login' });
