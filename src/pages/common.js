// Small helpers shared by the site's pages.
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
