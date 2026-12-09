// Only the home page contains the sections. Other pages use ordinary same-site links.
const tabs = [...document.querySelectorAll(".mobile-tabs a")];
const sections = tabs.map(link => document.getElementById(link.hash.slice(1))).filter(Boolean);
if (sections.length && "IntersectionObserver" in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const link = tabs.find(tab => tab.hash === "#" + entry.target.id);
      if (entry.isIntersecting) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }, {rootMargin: "-20% 0px -79% 0px"});
  sections.forEach(section => observer.observe(section));
}
