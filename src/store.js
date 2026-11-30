// Content store. Content comes live from the server and is only sent to signed-in people,
// so a page that needs it sends anyone who isn't signed in to the welcome page.
import { initAuth, currentUser } from './auth.js';

let cached = null;

export async function loadContent({ fresh = false, signedOutOk = false } = {}) {
  if (cached && !fresh) return cached;
  await initAuth();
  if (!currentUser()) {
    if (!signedOutOk) {
      location.replace(`/?next=${encodeURIComponent(location.pathname + location.search)}`);
      await new Promise(() => {}); // stop this page while the browser leaves
    }
    return emptyContent();
  }
  let content = null;
  try {
    const res = await fetch('/api/content', { cache: 'no-store', credentials: 'same-origin' });
    if (res.ok) content = await res.json();
  } catch (_) { /* offline */ }
  cached = content || emptyContent();
  return cached;
}

export function emptyContent() {
  return {
    version: 1,
    site: { name: 'Mosaic', tagline: '' },
    settings: { homefeedCategories: [] },
    categories: ['All'],
    pages: { home: { sections: {} }, ideas: { sections: {} } },
    pins: [],
    boards: [],
  };
}

// The server already removed anything hidden or blocked; these only pick and order.
export function approvedPins(content) {
  return (content.pins || []).filter((p) => p.visible !== false);
}

export function feedPins(content) {
  const cats = content.settings?.homefeedCategories || [];
  const pins = approvedPins(content);
  return cats.length ? pins.filter((p) => cats.includes(p.category)) : pins;
}

export function approvedBoards(content, place) {
  return (content.boards || []).filter((b) => b.visible !== false && (!place || (b.places || []).includes(place)));
}

export function pinById(content, id) {
  return (content.pins || []).find((p) => p.id === id) || null;
}

export function section(content, page, key) {
  const s = content.pages?.[page]?.sections;
  return !s || s[key] !== false;
}
