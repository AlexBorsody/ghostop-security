/* Play each reveal once and keep all content available when motion is disabled. */
(() => {
  if (!('IntersectionObserver' in window)) return;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const elements = document.querySelectorAll('[data-reveal]');
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('reveal-enter');
      observer.unobserve(entry.target);
    }
  });
  function configure() {
    observer.disconnect();
    if (!preference.matches) {
      for (const element of elements) {
        if (!element.classList.contains('reveal-enter')) observer.observe(element);
      }
    }
  }
  configure();
  preference.addEventListener('change', configure);
})();
