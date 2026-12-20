// How Mosaic works: the first-timer guide at /guide/. Anyone can open it.
// - Invite links from Admin -> Families open this page with ?code=...; every
//   "Set up my family" button then goes to /join/?code=... so the code is filled in.
// - Signed-in people (who reach it from the Help button) get a way back instead of sign-up.
import '../guide.css';
import { initAuth, currentUser } from '../auth.js';

const code = (new URLSearchParams(location.search).get('code') || '').trim();
const goodCode = /^[a-z0-9]{6,64}$/i.test(code) ? code : '';

if (goodCode) {
  const href = `/join/?code=${encodeURIComponent(goodCode)}`;
  document.querySelectorAll('[data-join]').forEach((a) => { a.href = href; });
  const top = document.querySelector('[data-join-top]');
  if (top) { top.href = href; top.textContent = 'Set up my family'; }
  const banner = document.querySelector('[data-invited]');
  if (banner) banner.hidden = false;
}

const C = { kid: ['var(--p)', 'Kids'], par: ['var(--g)', 'Parents'], cur: ['var(--v)', 'Curators'], adm: ['var(--ink)', 'Admin'] };
const Q = [
  ['kid', 'How do I log in?', 'Go to Mosaic and type the username and password your parent made for you. You don’t need an email.'],
  ['kid', 'I forgot my password.', 'Ask your parent. They can set a new one for you from their family page.'],
  ['kid', 'It says my account is paused.', 'Your parent has paused it for now. Ask them about it; only they can turn it back on.'],
  ['kid', 'Who can see my boards?', 'Only you and your grown-up (and the person who runs Mosaic). Your boards are just for you.'],
  ['kid', 'Who can see my new tile?', 'Just you and your parent, until a grown-up checks it. After it’s approved, everyone on Mosaic can see it.'],
  ['kid', 'Can I add a link to a website?', 'No. Kids add pictures from their device, which keeps everyone away from websites nobody has checked.'],
  ['kid', 'Why can’t I upload my picture?', 'Pictures must be PNG, JPEG, GIF or WebP and up to 8 MB. If you’ve shared a lot today, Mosaic asks you to try again tomorrow.'],
  ['par', 'I didn’t get an invite, or it says it expired.', 'Invites work once and only for 14 days. Ask the person who runs Mosaic to make you a new one.'],
  ['par', 'Does my kid need an email address or phone?', 'No. Kids log in with a username and password you choose. No email, no phone number.'],
  ['par', 'Can my kid have private tiles or secret boards?', 'No. Their boards are hidden from other kids, but never from you. You see every tile they save and share, including ones that were turned down.'],
  ['par', 'Can photos of people be on Mosaic?', 'Yes, ordinary photos of kids and grown-ups doing crafts, cooking or playing are fine. Pictures that show where someone lives or goes to school are not.'],
  ['par', 'How many kids can I add?', 'Up to 10 kid accounts per family.'],
  ['par', 'Can other families see my email?', 'No. Your email is only used to log in and is never shown to kids or other families.'],
  ['par', 'How do I stop my kid using Mosaic for a while?', 'Open My family, press See everything next to them, then Pause account. Press Unpause account when you’re ready.'],
  ['par', 'Can I choose what my kid sees?', 'Yes. Open My family, press See everything next to them, and find What they see. Pick their age band to start from the choices made for that age, then tap any topic to show or hide it, add words to hide, or let an age band word through. To hide one tile, open it, tap •••, then Hide from my kids. Mosaic’s safety rules always apply on top and can’t be turned off.'],
  ['par', 'Do both parents share the same filters?', 'Yes. A kid has one set of filters, and either parent can change them. The activity log says who changed what. With more than one kid, Use these topics and words for all my kids copies them across; each kid keeps their own age band and hidden tiles.'],
  ['par', 'Can another parent help look after my kid?', 'Yes. Open My family and press Invite another parent (under your kids), type their email, and tick which kids they can look after. They get an invite link (it works once, for 7 days). You can also invite for one kid from that kid’s See everything page, under Parents. You both see everything, can change screen time and the account, and each unlock with your own PIN.'],
  ['par', 'How do I switch into my kid’s account on our iPad?', 'Tap your name at the top of Me (or the circle at the top right, then Switch account) and tap your kid. You can keep their timer or pick how long this turn is, then hand it over. You can also press Switch to (their name) in My family. To come back, tap their name at the top of Me and enter your parent PIN (or your password). Kids can never switch out on their own. Logging out signs every account on that device out.'],
  ['par', 'We both already have Mosaic logins. How do we link them?', 'Invite the other parent by the email they log in with. When they open the link, Mosaic asks only for their password, then adds your kid to their My family. You each keep your own login and PIN.'],
  ['par', 'The other parent is a Mosaic curator. Can they be a parent too?', 'Yes, on the same login. Invite them by the email they use for curating. When they open the link and type their password, they get My family as well as their curator tools, with their own PIN. Nothing about their curating changes.'],
  ['par', 'We each made a kid account for the same child.', 'Invites don’t merge kid accounts. Keep the one your kid uses, invite the other parent to it, and pause the extra one from the My family page of whoever made it.'],
  ['par', 'How do I see which parent changed something?', 'Each kid’s activity log says who did it: “by you” or the other parent’s name.'],
  ['par', 'Can my kid message other kids?', 'Not at the moment. Mosaic has no messaging; kids see and save tiles that grown-ups have approved.'],
  ['cur', 'I lost my starting password.', 'Ask the admin. They can make a new starting password, and your old one stops working.'],
  ['cur', 'Can I bring in a Cosmos collection?', 'Yes, on a computer. Cosmos doesn’t let other apps read a collection from a pasted link, so open the collection, press the Add to Mosaic bookmark (it scrolls the page itself to find every picture), then press Open in Mosaic and send the pictures to your inbox.'],
  ['cur', 'Why do some Pinterest pictures arrive without words?', 'Pinterest only shares what the pinner typed. When a pin has a caption but no title, Mosaic now makes a short title from the caption. Pins with neither come in blank, so add a title before approving.'],
  ['cur', 'Why did my Pinterest board only bring in some pins?', 'Pinterest often won’t let Mosaic’s server read a whole board, so a pasted link can stop at the newest 25 (Mosaic says so when it does). For every pin, open the board on Pinterest in your browser and press the Add to Mosaic button: it reads the whole board, up to 1,000 pins, from your own browser. It works on an iPad in Safari too; the Import inbox shows how to add it.'],
  ['cur', 'What does “held back” mean?', 'The word filter or the picture check wasn’t sure about that picture. If the word filter caught it, change the words, then approve it. If the picture check held it, look at it yourself: if it’s fine for kids, press Approve anyway and tap why. Your name and reason go in the admin’s activity log. If you’re not sure, skip it.'],
  ['cur', 'Do kids see that I added a tile?', 'No. Who added a tile is kept on the server and never shown to kids.'],
  ['cur', 'Hide or delete?', 'Hide takes a tile off the site but keeps it so you can bring it back. Delete removes it for good.'],
  ['adm', 'A kid tile was turned down by mistake.', 'Review queue → Not approved → find the tile → Approve. It goes live like any approved tile.'],
  ['adm', 'Someone behaves badly.', 'On Families, press Pause next to the kid or Pause family. They can’t log in until you unpause them, and nothing is deleted.'],
  ['adm', 'Why don’t links show on tiles?', 'Links only appear if their site is on Feed rules → Allowed link sites. An empty list means no links at all.'],
  ['adm', 'Too many wrong passwords?', 'After 10 wrong tries, Mosaic makes that visitor wait a few minutes before trying again.'],
];
const list = document.getElementById('faq-list');
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const show = (f) => {
  list.innerHTML = Q.filter((q) => f === 'all' || q[0] === f).map((q) => `<article class="qa" style="--c:${C[q[0]][0]}"><span class="who-t">${C[q[0]][1]}</span><h3>${esc(q[1])}</h3><p>${esc(q[2])}</p></article>`).join('');
};
const btns = [...document.querySelectorAll('.filters button')];
btns.forEach((b) => b.addEventListener('click', () => {
  btns.forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
  show(b.dataset.f);
}));
show('all');

// Signed in (opened from the Help button): swap sign-up for a way back.
initAuth().then(() => {
  const u = currentUser();
  if (!u) return;
  const back = { parent: '/family/', curator: '/curator/', admin: '/admin/' }[u.role] || '/homefeed/';
  document.querySelector('[data-signed-out]').hidden = true;
  const box = document.querySelector('[data-signed-in]');
  box.hidden = false;
  box.querySelector('[data-back]').href = back;
});
