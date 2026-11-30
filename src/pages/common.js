import { readDraft, hasBackend } from '../store.js';

// A slim notice shown only in the admin's browser while they preview unpublished changes
// (static mode only; with the server, changes are live at once).
export function draftBanner() {
  if (hasBackend() || !readDraft()) return '';
  return `<div class="draft-banner" role="status">Previewing your unpublished changes (only you can see them). <a href="/admin/">Open admin</a></div>`;
}

export function bindCarousels() {
  document.querySelectorAll('.carousel').forEach((c) => {
    const track = c.querySelector('.boards');
    if (!track) return;
    const step = () => (track.firstElementChild?.getBoundingClientRect().width || 273) + 16;
    c.querySelector('.car-prev')?.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
    c.querySelector('.car-next')?.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
  });
}

export function tabsMore() {
  document.querySelectorAll('.tabs').forEach((t) => {
    const track = t.querySelector('.tabs-track');
    t.querySelector('.tabs-more')?.addEventListener('click', () => track.scrollBy({ left: 240, behavior: 'smooth' }));
  });
}
