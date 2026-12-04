// Kid-safety rules shared by the public site and the admin assistant (MCP).
//   - blocked words: whole-word, case-insensitive ("art" does not match "party")
//   - allowed link domains: a tile may only link to those sites (or their subdomains);
//     other links are removed before kids see them. An empty list means no links at all.
//   - pictures: kids are only sent pictures stored on this server (/uploads/…), so a
//     picture can't be swapped on another website after it was approved
//   - who shared a tile is never sent to visitors
//   - a link to any other site is never sent either: visitors only learn which site it
//     goes to (linkSite), and the address itself is handed out by /api/tiles/:id/link,
//     which asks a kid for their parent's PIN (index.js)
// The same goes for carousel pictures, step pictures and videos (tile-media.js).
// The server applies these to everything it sends visitors, so a rule works even if a
// browser runs old or modified page code.
import { tileText, mediaForVisitors } from './tile-media.js';

// A gentle starting point for a site used by children. Parents should review and extend it.
export const KID_SAFE_PRESET = {
  topics: ['Animals', 'Art', 'Crafts', 'Food', 'Garden', 'Nature', 'Science', 'Space', 'Sports', 'Books', 'Games', 'Travel', 'Holidays'],
  blockedWords: [
    'alcohol', 'beer', 'wine', 'cocktail', 'cocktails', 'vodka', 'whiskey', 'tequila', 'champagne', 'hangover',
    'cigarette', 'cigarettes', 'vape', 'vaping', 'smoking', 'cannabis', 'weed', 'drugs',
    'gambling', 'casino', 'betting', 'lottery',
    'gun', 'guns', 'rifle', 'weapon', 'weapons', 'knife fight',
    'gore', 'horror', 'blood', 'murder', 'kill', 'killing',
    'sexy', 'lingerie', 'nude', 'naked', 'dating', 'hookup',
    'tattoo', 'tattoos', 'diet pills', 'weight loss',
  ],
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function blockedMatcher(words) {
  const list = (words || []).map((w) => String(w).trim().toLowerCase()).filter(Boolean);
  if (!list.length) return () => [];
  const res = list.map((w) => [w, new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(w)}($|[^\\p{L}\\p{N}])`, 'iu')]);
  return (text) => {
    const t = String(text || '');
    return res.filter(([, re]) => re.test(t)).map(([w]) => w);
  };
}

export function normalizeDomain(d) {
  let s = String(d || '').trim().toLowerCase();
  if (!s) return '';
  try { if (/^https?:\/\//.test(s)) s = new URL(s).hostname; } catch { return ''; }
  s = s.replace(/^\*?\./, '').replace(/\/.*$/, '');
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s) ? s : '';
}

export function linkAllowed(url, domains) {
  if (!url) return true;
  const list = (domains || []).map(normalizeDomain).filter(Boolean);
  if (!list.length) return false;
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return list.some((d) => host === d || host.endsWith(`.${d}`));
}

const pinText = tileText;
const boardText = (b) => `${b.title || ''} ${b.category || ''} ${b.owner || ''}`;

// Reasons one pin breaks the site's rules (empty list = fine).
export function pinIssues(p, settings, { topics } = {}) {
  const match = blockedMatcher(settings?.blockedWords);
  const reasons = [];
  const words = match(pinText(p));
  if (words.length) reasons.push(`blocked words: ${words.join(', ')}`);
  if (p.link && !linkAllowed(p.link, settings?.allowedLinkDomains)) reasons.push(`link to a site not on the allowed list (${safeHost(p.link)})`);
  if (topics && topics.length && !topics.some((t) => t.toLowerCase() === String(p.category || '').toLowerCase())) reasons.push(`topic "${p.category}" is not a kid topic`);
  return reasons;
}

export function boardIssues(b, settings) {
  const words = blockedMatcher(settings?.blockedWords)(boardText(b));
  return words.length ? [`blocked words: ${words.join(', ')}`] : [];
}

function safeHost(u) {
  try { return new URL(u).hostname; } catch { return 'unreadable address'; }
}

const LOCAL_IMAGE = /^\/uploads\/[a-f0-9]{32}\.(png|jpg|gif|webp)$/;

// What visitors receive: visible items that pass the rules, with disallowed links removed,
// pictures from other websites left out, and no trace of who shared each tile.
export function filterForVisitors(content) {
  const settings = content.settings || {};
  const match = blockedMatcher(settings.blockedWords);
  const pins = (content.pins || [])
    .filter((p) => p.visible !== false && !match(pinText(p)).length)
    .map(({ submittedBy, originalImage, pictures, steps, credit, video, frames, ...p }) => ({
      ...p,
      ...mediaForVisitors({ pictures, steps, credit, video }),
      image: LOCAL_IMAGE.test(p.image || '') ? p.image : '',
      link: p.link && linkAllowed(p.link, settings.allowedLinkDomains) ? p.link : '',
      ...(p.link && !linkAllowed(p.link, settings.allowedLinkDomains) && safeHost(p.link) !== 'unreadable address' ? { linkSite: safeHost(p.link).replace(/^www\./, '') } : {}),
    }));
  const boards = (content.boards || []).filter((b) => b.visible !== false && !match(boardText(b)).length);
  return { pins, boards };
}
