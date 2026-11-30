import '../styles.css';
import { loadContent } from '../store.js';
import { approvedSrc } from '../images.js';
import {
  esc, icon, mark, pillNav, lightFooter, bindPillMenu, bindFootnotes, bindOpeners, bindForms, setTitle,
} from '../ui.js';
import { draftBanner } from './common.js';

const content = await loadContent();
const name = esc(content.site?.name);
setTitle(content, `About ${content.site?.name}`);
const img = (id, r) => approvedSrc(content, id, r);

const slides = [
  ['Inspiration for every body', 'Find ideas that reflect your style, with filters that help you discover outfits and projects that feel true to you.', 'p3'],
  ['Wellbeing online and off', 'We support community programs that help people feel good, both on screen and away from it.', 'p32'],
  ['Teen safety tools', 'Families choose who can contact them or see their content, with age checks and parental passcodes.', 'p27'],
  ['See yourself in search', 'Tailor results by skin tone range and hair type, so you can picture how a look might suit you.', 'p11'],
  ['A kinder, safer internet', 'We’re working to build a more positive place online for young people everywhere.', 'p20'],
  ['Mindful of the planet', 'Our offices run on renewable electricity, keeping our footprint lighter on the planet.', 'p8'],
];

document.getElementById('app').innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${draftBanner()}
  ${pillNav(content, 'about')}
  <main id="main" class="mk" role="main">
    <section class="mk-hero">
      <h2 class="mk-statement">${mark(86).replace('class="mark"', 'class="mark ib" style="width:86px;height:86px"')} ${name} is your space to find and
        <span class="ib-search">Search image ${icon.search}</span> explore what you actually like, not just what gets likes. Save
        <img class="ib" alt="" src="${img('p17', 1.2)}" style="width:60px;height:86px"> Pins,
        <img class="ib" alt="" src="${img('p30', 1)}" style="width:86px;height:86px"> shop what you love and follow your taste wherever it takes you.</h2>
      <a class="pill-btn" href="#" data-open="signup">Sign up</a>
    </section>

    <section class="mk-split left">
      <div class="mk-copy">
        <h3 class="h-48">Find what inspires you</h3>
        <p>Browse visual ideas (Pins) and boards that gather them together. Get a steady stream of fresh inspiration, curated for this site.</p>
        <a class="pill-btn" href="/ideas">Discover new ideas</a>
      </div>
      <div class="mk-art"><div class="mk-boardcard">
        <div class="mb-grid"><img alt="" src="${img('p10', 1)}"><img alt="" src="${img('p20', 1)}"><img alt="" src="${img('p29', 1)}"></div>
        <p class="mb-title" style="font-size:22px">Pattern play</p><p class="mb-sub">Home Decor · 45 Pins</p>
      </div></div>
    </section>

    <section class="mk-split rev">
      <div class="mk-copy">
        <h3 class="h-48">Tune your taste</h3>
        <p>See more of what you love and discover ideas that match your style, even when you don’t have the words yet. Save favorites to boards to plan your next project.</p>
        <a class="pill-btn" href="/homefeed/">Try visual search</a>
      </div>
      <div class="mk-art">
        <img alt="" src="${img('p2', 1.4)}" style="left:40px;top:20px;width:200px;height:280px">
        <img alt="" src="${img('p12', 1)}" style="left:260px;top:80px;width:190px;height:190px">
        <img alt="" src="${img('p40', 1)}" style="left:150px;top:290px;width:160px;height:140px">
      </div>
    </section>

    <section class="mk-split left">
      <div class="mk-copy">
        <h3 class="h-48">Bring your ideas to life</h3>
        <p>Save what you love to your boards, and share your own ideas. Every new idea is reviewed before it appears for everyone.</p>
        <a class="pill-btn" href="/create/">Share an idea</a>
      </div>
      <div class="mk-art">
        <img alt="" src="${img('p22', 1.4)}" style="left:60px;top:30px;width:220px;height:330px">
        <img alt="" src="${img('p38', 1)}" style="left:300px;top:120px;width:170px;height:200px">
      </div>
    </section>

    <section class="mk-soft">
      <h3 class="h-48 mk-centerh">All in a more positive place online</h3>
      <div class="mk-carousel" id="mk-car">
        ${slides.map(([t, d, id]) => `<article class="mk-slide"><img alt="" src="${img(id, 1)}"><h4>${esc(t)}</h4><p>${esc(d)}</p></article>`).join('')}
      </div>
      <div class="mk-arrows"><button class="mk-arrow" data-dir="-1" aria-label="Previous">${icon.arrowLeft}</button><button class="mk-arrow" data-dir="1" aria-label="Next">${icon.arrowRight}</button></div>
    </section>

    <section class="mk-app">
      <div class="mk-phone l" aria-hidden="true"><div>${['p16', 'p5', 'p26', 'p34'].map((i) => `<img alt="" src="${img(i, 1)}">`).join('')}</div></div>
      <div><h3>Download the app to start creating a life you love.</h3>
        <div class="mk-actions"><a class="pill-btn" href="#">Download on iOS</a><a class="pill-btn" href="#">Download on Android</a></div></div>
      <div class="mk-phone r" aria-hidden="true"><div>${['p3', 'p17', 'p38', 'p30'].map((i) => `<img alt="" src="${img(i, 1)}">`).join('')}</div></div>
    </section>

    <section class="mk-section-title">
      <h3 class="h-48 mk-centerh">Join the ${name} community</h3>
      <div class="mk-cards">
        <div><span class="ic">${icon.compass}</span><h4>Explore ideas</h4><p>Browse boards and pins chosen for this site, and find something new to try.</p><a class="mk-go" href="/ideas">Start exploring ↗</a></div>
        <div><span class="ic">${icon.plus}</span><h4>Create on ${name}</h4><p>Go from camera roll to can’t-miss Pins with easy tips, tools and creative ideas.</p><a class="mk-go" href="/homefeed/">Start creating ↗</a></div>
        <div><span class="ic">${icon.home}</span><h4>Join our team</h4><p>Help people turn their ideas into real-life plans, in a more positive place online.</p><a class="mk-go" href="#">Explore jobs ↗</a></div>
      </div>
    </section>
    <div style="height:120px"></div>
  </main>
  ${lightFooter(content, 'about')}
`;

const car = document.getElementById('mk-car');
document.querySelectorAll('.mk-arrow').forEach((b) =>
  b.addEventListener('click', () => car.scrollBy({ left: Number(b.dataset.dir) * 420, behavior: 'smooth' })));

bindPillMenu();
bindFootnotes();
bindOpeners(content);
bindForms();
