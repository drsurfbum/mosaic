// Content store.
// With the server running (npm start), content comes live from /api/content and the
// admin's changes are saved there for everyone at once.
// Without it (plain static hosting), content comes from /content.json and the admin's
// unpublished draft is kept in this browser's localStorage until they publish the file.
import { initAuth } from './auth.js';

const DRAFT_KEY = 'mosaic.contentDraft.v1';
let cached = null;
let backend = null;

export function hasBackend() {
  return backend === true;
}

async function detectBackend() {
  if (backend !== null) return backend;
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    backend = res.ok && (res.headers.get('content-type') || '').includes('json');
  } catch (_) {
    backend = false;
  }
  return backend;
}

export async function loadContent({ ignoreDraft = false } = {}) {
  if (cached && !ignoreDraft) return cached;
  const live = await detectBackend();
  await initAuth(live);
  let published = null;
  try {
    const res = await fetch(live ? '/api/content' : '/content.json', { cache: 'no-store' });
    if (res.ok) published = await res.json();
  } catch (_) { /* offline or missing */ }
  const draft = ignoreDraft || live ? null : readDraft();
  const content = draft || published || emptyContent();
  if (!ignoreDraft) cached = content;
  return content;
}

export async function loadPublished() {
  return loadContent({ ignoreDraft: true });
}

export function readDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function saveDraft(content) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify(content));
  cached = content;
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
  cached = null;
}

export function emptyContent() {
  return {
    version: 1,
    site: { name: 'Mosaic', tagline: '' },
    settings: { showLoginPrompt: false, homefeedCategories: [], blockedWords: [], adminPassword: 'admin' },
    categories: ['All'],
    pages: { home: { sections: {} }, ideas: { sections: {} }, shopping: { sections: {} } },
    pins: [],
    boards: [],
  };
}

// Only what the admin allows: visible, not matching a blocked word.
function blocked(content, text) {
  const words = (content.settings?.blockedWords || []).map((w) => w.trim().toLowerCase()).filter(Boolean);
  if (!words.length) return false;
  // Whole words only, so "art" doesn't hide "party" (same rule as the server).
  const t = text || '';
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return words.some((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(w)}($|[^\\p{L}\\p{N}])`, 'iu').test(t));
}

export function approvedPins(content) {
  return (content.pins || []).filter((p) => p.visible !== false && !blocked(content, `${p.title} ${p.description} ${p.category}`));
}

export function feedPins(content) {
  const cats = content.settings?.homefeedCategories || [];
  const pins = approvedPins(content);
  return cats.length ? pins.filter((p) => cats.includes(p.category)) : pins;
}

export function approvedBoards(content, place) {
  return (content.boards || []).filter(
    (b) => b.visible !== false && !blocked(content, `${b.title} ${b.category || ''} ${b.owner || ''}`) && (!place || (b.places || []).includes(place)),
  );
}

export function pinById(content, id) {
  return (content.pins || []).find((p) => p.id === id) || null;
}

export function section(content, page, key) {
  const s = content.pages?.[page]?.sections;
  return !s || s[key] !== false;
}
