/* One fade per section. Opacity changes on the wrapper leave its layout and scroll position stable. */
(() => {
  if (!('IntersectionObserver' in window)) return;
  const blocks = document.querySelectorAll('main > :is(section, .hero) > .wrap');
  if (!blocks.length) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.remove('section-pending');
      observer.unobserve(entry.target);
    }
  }, {rootMargin: '0px 0px -24px 0px'});

  function configure() {
    observer.disconnect();
    // Read all geometry before applying styles. Content already on screen stays visible.
    const offscreen = reduced.matches ? [] : [...blocks].filter(block => {
      const rect = block.getBoundingClientRect();
      return rect.bottom <= 0 || rect.top >= window.innerHeight;
    });
    for (const block of blocks) block.classList.remove('section-pending');
    for (const block of offscreen) {
      block.classList.add('section-pending');
      observer.observe(block);
    }
  }

  configure();
  reduced.addEventListener('change', configure);
})();
