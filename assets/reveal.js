/* Reveal editorial content as it enters the viewport. Interactive panels stay intact. */
(() => {
  const main = document.querySelector('main');
  if (!main || !main.querySelector(':scope > section') || !('IntersectionObserver' in window)) return;

  const targets = [];
  const groups = [
    'article', 'figure', 'details', '.tabs', '.scan-form', '.bizmap', '.product-view',
    '.studio-art', '.studio-wave', '.studio-calendar', '.hero-photo', '.actions',
    '.feature-intro', '.service-list > li', '.readiness-list', 'iframe'
  ].join(',');
  const copy = 'h1,h2,h3,p,blockquote,.kicker,.desk-btn,.contact-email,.text-link';
  const candidates = main.querySelectorAll(groups + ',' + copy);
  const selected = new Set();
  for (const element of candidates) {
    if (element.closest('.scan-result, [hidden]')) continue;
    let parent = element.parentElement;
    while (parent && !selected.has(parent) && parent !== main) parent = parent.parentElement;
    if (selected.has(parent)) continue;
    selected.add(element);
    targets.push(element);
  }

  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const waiting = 'scroll-waiting';
  const playing = 'scroll-playing';
  function arm(element) {
    element.classList.remove(playing);
    element.classList.add(waiting);
  }
  function show(element, delay = 0) {
    if (!element.classList.contains(waiting)) return;
    element.style.setProperty('--reveal-delay', delay + 'ms');
    element.classList.replace(waiting, playing);
  }

  const entrance = new IntersectionObserver(entries => {
    if (preference.matches) return;
    const rows = new Map();
    for (const entry of entries) {
      if (!entry.isIntersecting || !entry.target.classList.contains(waiting)) continue;
      const element = entry.target;
      const row = rows.get(element.parentElement);
      const top = entry.boundingClientRect.top;
      const step = row && Math.abs(top - row.top) < 12 ? Math.min(2, row.step + 1) : 0;
      rows.set(element.parentElement, {top, step});
      show(element, step * 95);
    }
  }, {rootMargin: '0px 0px -40px 0px'});

  // Only replay after a block is well off screen. Tiny reversals should never flash.
  const reset = new IntersectionObserver(entries => {
    if (preference.matches) return;
    for (const entry of entries) {
      if (!entry.isIntersecting && !entry.target.matches(':focus-within')) arm(entry.target);
    }
  }, {rootMargin: '160px 0px'});

  function configure() {
    entrance.disconnect();
    reset.disconnect();
    for (const element of targets) {
      element.classList.remove(waiting, playing);
      if (preference.matches) continue;
      arm(element);
      entrance.observe(element);
      reset.observe(element);
    }
  }
  main.addEventListener('focusin', event => {
    const block = event.target.closest('.' + waiting);
    if (block) show(block);
  });
  configure();
  preference.addEventListener('change', configure);
})();
