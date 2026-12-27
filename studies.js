// Emphasise one phrase in each chapter as the reader reaches it. The state
// belongs to the paragraph, so a language switch never replays the effect.
const phrases = document.querySelectorAll('.words .key-phrase');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
if (!reduced.matches && 'IntersectionObserver' in window) {
  const once = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.remove('awaiting-ink');
      once.unobserve(entry.target);
    }
  }, {rootMargin: '0px 0px -6% 0px'});
  for (const phrase of phrases) {
    const p = phrase.closest('p');
    p.classList.add('awaiting-ink');
    once.observe(p);
  }
}

// Only the selected film loads. The six posters remain ordinary links,
// including on touch devices and when motion or data use is restricted.
const mouse = matchMedia('(hover: hover) and (pointer: fine)');
let current, wait, clip;
function stopPreview() {
  clearTimeout(wait);
  current = null;
  if (clip) {
    clip.pause();
    clip.removeAttribute('src');
    clip.load();
    clip.remove();
    clip = null;
  }
}
function preview(link) {
  if (current === link || reduced.matches || navigator.connection?.saveData || document.hidden) return;
  stopPreview();
  current = link;
  wait = setTimeout(() => {
    const still = link.querySelector('.still');
    const movie = document.createElement('video');
    clip = movie;
    movie.className = 'film-preview';
    movie.muted = true;
    movie.playsInline = true;
    movie.disablePictureInPicture = true;
    movie.setAttribute('aria-hidden', 'true');
    movie.src = still.querySelector("img").src.replace(/\.webp($|\?)/, ".mp4$1");
    still.insertBefore(movie, still.querySelector('.duration'));
    movie.addEventListener('playing', () => movie.classList.add('is-visible'), {once:true});
    movie.play().catch(() => { if (movie === clip) stopPreview(); });
  }, 160);
}
for (const link of document.querySelectorAll('#films .film-link')) {
  link.addEventListener('pointerenter', e => { if (mouse.matches && e.pointerType !== 'touch') preview(link); });
  link.addEventListener('focus', () => { if (link.matches(':focus-visible')) preview(link); });
  for (const event of ['pointerleave','blur']) link.addEventListener(event, () => { if (current === link) stopPreview(); });
}
document.addEventListener('visibilitychange', stopPreview);
reduced.addEventListener('change', stopPreview);

import './pothole.js?v=1';
