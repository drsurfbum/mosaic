// Curator guide at /curator/help/ (opened from the Help button on /curator/).
// Plays the short how-to videos only while they're on screen, and keeps them still for
// people who ask their device for less motion (they can still tap to play).
import '../curator-help.css';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const videos = [...document.querySelectorAll('video')];
for (const v of videos) {
  if (still) { v.removeAttribute('autoplay'); v.controls = true; v.pause(); }
  v.addEventListener('click', () => (v.paused ? v.play() : v.pause()));
}
if (!still && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) e.target.play().catch(() => { /* autoplay refused: the poster shows */ });
      else e.target.pause();
    }
  }, { threshold: 0.25 });
  videos.forEach((v) => io.observe(v));
}
