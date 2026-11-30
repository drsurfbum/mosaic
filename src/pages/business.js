import '../styles.css';
import { loadContent } from '../store.js';
import { approvedSrc } from '../images.js';
import {
  esc, icon, pillNav, lightFooter, bindFootnotes, bindOpeners, bindForms, setTitle,
} from '../ui.js';
import { draftBanner } from './common.js';

const content = await loadContent();
const name = esc(content.site?.name);
setTitle(content, `Marketing on ${content.site?.name}`);
const img = (id, r) => approvedSrc(content, id, r);

const goals = {
  Awareness: ['Build awareness', 'Grow your reach and build brand or product awareness. Image, idea and video formats help tell your story to new customers.', ['p30', 'p17', 'p26']],
  Consideration: ['Drive consideration', 'Reach people while they’re exploring and planning, and send them to your site to learn more.', ['p12', 'p40', 'p2']],
  'Leads + Sales': ['Increase leads and sales', 'Connect with ready-to-act audiences and turn their interest into results with shopping formats.', ['p33', 'p22', 'p38']],
};

const slides = [
  ['Featured event', 'Catch up on what you missed at our biggest marketing event of the year', 'Watch now', 'p3'],
  ['Plan ahead for Q4', 'Your 2026 holiday marketing toolkit', 'Explore resources', 'p18'],
  ['Shopping spotlight', 'Drive real results with enhanced shopping tools', 'Learn more', 'p26'],
];

const faqs = [
  ['How do I use this site for business?', 'First, get a free business account. Then check out the getting-started guide for tips about business tools and features.'],
  ['What is a business account?', 'People come here to discover new brands and shop their products. A business account gives you more tools to reach these audiences, such as ads, analytics and audience insights. Business accounts are free.'],
  ['Should I have a separate account for my business?', 'Business tools like ads and analytics aren’t available on a personal account, so use a business account for marketing goals. You can convert a personal account or create a new one.'],
  ['What are the benefits for my business?', 'People arrive with an open mind and are excited to find new brands and products. A business account helps you reach them at any stage of that journey.'],
  ['Is it easy to sell here?', 'Shopping features are built into many parts of the site, so your products fit naturally into people’s experience.'],
];

const panel = (key) => {
  const [t, d, ids] = goals[key];
  return `<div class="bz-panel-inner">
    <div class="bz-panel-art">
      <img alt="" src="${img(ids[0], 1.3)}" style="left:40px;top:20px;width:230px;height:300px">
      <img alt="" src="${img(ids[1], 1)}" style="left:290px;top:60px;width:200px;height:200px">
      <img alt="" src="${img(ids[2], 1)}" style="left:180px;top:280px;width:160px;height:150px">
    </div>
    <div class="mk-copy" style="flex:0 1 547px"><h4 class="h-32">${esc(t)}</h4><p>${esc(d)}</p></div></div>`;
};

document.getElementById('app').innerHTML = `
  <a class="skip" href="#main">Skip to content</a>
  ${draftBanner()}
  ${pillNav(content, 'business')}
  <main id="main" class="mk" role="main">
    <section class="bz-hero">
      <h1>Grow your business on ${name}</h1>
      <p>${name} is where people discover new ideas, plan and shop. Reach your audience at every stage of their journey with a free business account.</p>
      <div class="mk-actions"><a class="pill-btn" href="#" data-open="signup">Sign up</a><a class="pill-btn ghost" href="#">Request meeting</a></div>
      <div class="bz-hero-art" aria-hidden="true">
        <img alt="" src="${img('p17', 1.3)}" style="left:40px;top:120px;width:280px;height:380px">
        <img alt="" src="${img('p33', 1)}" style="left:360px;top:20px;width:240px;height:240px">
        <img alt="" src="${img('p12', 1.2)}" style="left:640px;top:180px;width:260px;height:320px">
        <img alt="" src="${img('p26', 1)}" style="left:940px;top:60px;width:230px;height:230px">
        <img alt="" src="${img('p40', 1)}" style="left:360px;top:300px;width:240px;height:300px">
        <img alt="" src="${img('p22', 1.3)}" style="left:940px;top:330px;width:230px;height:300px">
      </div>
    </section>

    <section class="bz-reason">
      <h3 class="h-48">The #1 reason people visit is to find new products and brands</h3>
    </section>
    <section class="mk-split rev" style="min-height:565px">
      <div class="mk-copy">
        <h4 class="h-32">A place where ads don’t feel like ads</h4>
        <p>People here are planning and ready to act, so relevant ads add to their experience instead of distracting from it.</p>
        <div class="mk-actions"><a class="pill-btn" href="#">How it works</a><a class="pill-btn ghost" href="#">Learn about ads</a></div>
      </div>
      <div class="mk-art"><img alt="" src="${img('p38', 1)}" style="left:0;top:0;width:486px;height:437px"></div>
    </section>

    <section class="bz-solutions" id="advertise">
      <h3 class="h-48 mk-centerh">Effective solutions for every goal</h3>
      <div style="margin-top:142px"><div class="tabs-pill" role="tablist">
        ${Object.keys(goals).map((k, i) => `<button role="tab" aria-selected="${i === 0}" data-goal="${esc(k)}">${esc(k)}</button>`).join('')}
      </div></div>
      <div class="bz-panel" id="goal-panel" role="tabpanel">${panel('Awareness')}</div>
    </section>

    <section class="bz-brands">
      <h3 class="h-48">Brands win big with ${name} ads</h3>
      <p>Businesses of every size use ${name} to reach their goals. Explore success stories to see results across many objectives.</p>
      <div class="mk-actions"><a class="pill-btn" href="#">Read success stories</a><a class="pill-btn ghost" href="#" data-open="signup">Sign up</a></div>
      <div class="bz-logos" aria-label="Sample partner names"><div class="bz-logos-track">
        ${Array.from({ length: 2 }, () => ['NORTHWIND', 'Fabrikam', 'CONTOSO', 'Tailspin', 'LITWARE', 'Adventure Co', 'WINGTIP', 'Lucerne'].map((n) => `<span>${n}</span>`).join('')).join('')}
      </div></div>
    </section>

    <section class="bz-presents" aria-roledescription="carousel">
      <div class="bz-presents-copy">
        <p class="kicker" id="pr-kicker">${esc(slides[0][0])}</p>
        <h3 id="pr-title">${esc(slides[0][1])}</h3>
        <a class="pill-btn" id="pr-cta" href="#">${esc(slides[0][2])}</a>
        <div class="bz-dots">${slides.map((s, i) => `<button aria-label="Slide ${i + 1}" aria-current="${i === 0}" data-slide="${i}"></button>`).join('')}</div>
      </div>
      <div class="bz-presents-art"><img id="pr-img" alt="" src="${img(slides[0][3], 1)}"></div>
    </section>

    <section class="mk-split rev" style="min-height:584px">
      <div class="mk-copy">
        <h3 class="h-48">It all starts with a business account</h3>
        <p>A business account unlocks the full suite of business tools, like ads and analytics. It’s free to sign up and easy to get started.</p>
        <div class="mk-actions"><a class="pill-btn" href="#" data-open="signup">Sign up</a><a class="pill-btn ghost" href="#">Create ad</a></div>
      </div>
      <div class="mk-art" style="flex-basis:546px;height:364px"><img alt="" src="${img('p11', 0.67)}" style="left:0;top:0;width:546px;height:364px"></div>
    </section>

    <section id="resources" style="padding-top:57px">
      <h3 class="h-48 mk-centerh">Resources to guide you</h3>
      <div class="bz-res">
        <div><span class="ic" style="background:#c9e6a3">${icon.search}</span><h4>Get a free ads consultation</h4><p>New to ads or hoping to improve existing campaigns? Talk to the team for personalized tips and campaign ideas.</p><a class="mk-go" href="#">Request meeting →</a></div>
        <div><span class="ic" style="background:#bfd8f5">${icon.share}</span><h4>Join our newsletter</h4><p>Receive regular updates about products, insights and programming.</p><a class="mk-go" href="#">Subscribe →</a></div>
        <div><span class="ic" style="background:#f8c9c4">${icon.dots}</span><h4>Explore our free learning platform</h4><p>Take courses, watch webinars or earn badges with tactical, in-depth training from in-house experts.</p><a class="mk-go" href="#">Enroll now ↗</a></div>
      </div>
    </section>

    <section class="bz-cta"><h3 class="h-48">Get started today</h3><a class="pill-btn" href="#" data-open="signup">Sign up</a></section>

    <section class="faq">
      <h4 class="h-32">Frequently asked questions</h4>
      ${faqs.map(([qq, a], i) => `<div class="faq-item"><button class="faq-q" aria-expanded="false" aria-controls="faq-${i}">${esc(qq)}${icon.plusSmall}</button><p class="faq-a" id="faq-${i}" hidden>${esc(a)}</p></div>`).join('')}
    </section>
  </main>
  ${lightFooter(content, 'business')}
`;

document.querySelectorAll('[data-goal]').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('[data-goal]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    document.getElementById('goal-panel').innerHTML = panel(b.dataset.goal);
  }));

document.querySelectorAll('.faq-q').forEach((b) =>
  b.addEventListener('click', () => {
    const a = document.getElementById(b.getAttribute('aria-controls'));
    a.hidden = !a.hidden;
    b.setAttribute('aria-expanded', String(!a.hidden));
  }));

let cur = 0;
function show(i) {
  cur = i;
  const [k, t, c, id] = slides[i];
  document.getElementById('pr-kicker').textContent = k;
  document.getElementById('pr-title').textContent = t;
  document.getElementById('pr-cta').textContent = c;
  document.getElementById('pr-img').src = img(id, 1);
  document.querySelectorAll('[data-slide]').forEach((d) => d.setAttribute('aria-current', String(Number(d.dataset.slide) === i)));
}
document.querySelectorAll('[data-slide]').forEach((d) => d.addEventListener('click', () => show(Number(d.dataset.slide))));
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => show((cur + 1) % slides.length), 7000);

bindFootnotes();
bindOpeners(content);
bindForms();
