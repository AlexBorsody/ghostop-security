(() => {
  const root = document.querySelector(".journal");
  if (!root) return;
  const chooser = root.querySelector("[data-appearance]");
  const applySkin = (value) => {
    const skin = ["paper", "night"].includes(value) ? value : "edition";
    root.dataset.skin = skin;
    chooser.value = skin;
  };
  try { applySkin(localStorage.getItem("journal-appearance")); } catch { applySkin("edition"); }
  chooser.addEventListener("change", () => {
    applySkin(chooser.value);
    try { localStorage.setItem("journal-appearance", chooser.value); } catch {}
  });

  const params = new URLSearchParams(location.search);
  // Only campaign labels from incoming links belong on a first-party pilot link.
  root.querySelectorAll("a.pilot-link").forEach((anchor) => {
    const url = new URL(anchor.href);
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
      const value = params.get(key);
      if (value) url.searchParams.set(key, value.slice(0, 150));
    }
    anchor.href = url.href;
  });

  const form = root.querySelector(".journal-filter");
  if (!form) return;
  const facets = form.querySelector("details");
  document.addEventListener("click", (event) => {
    if (!facets.contains(event.target)) facets.open = false;
  });
  facets.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      facets.open = false;
      facets.querySelector("summary").focus();
    }
  });
  const cards = [...root.querySelectorAll(".journal-layout .journal-card")];
  const status = root.querySelector(".result-note");
  const clear = root.querySelector(".reset-search");
  const inputs = [...form.querySelectorAll("[name]")];
  const fold = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
  const catalog = cards.map((card) => {
    const [category, tags, month] = JSON.parse(card.dataset.facets);
    return {card,category,tags,month,text:fold([card.textContent,card.dataset.search,category,...tags].join(" "))};
  });
  function render() {
    const {q,category,tag,month} = Object.fromEntries(new FormData(form));
    const terms = fold(q.trim()).split(/\s+/).filter(Boolean);
    const filtered = Boolean(terms.length || category || tag || month);
    let count = 0;
    for (const item of catalog) {
      const show = terms.every((word) => item.text.includes(word)) &&
        (!category || item.category === category) && (!tag || item.tags.includes(tag)) && (!month || item.month === month);
      item.card.hidden = !show;
      if (show) count++;
    }
    status.hidden = clear.hidden = !filtered;
    status.textContent = count ? count + (count === 1 ? " article" : " articles") : "No articles match these filters.";
  }
  function readLocation() {
    const current = new URLSearchParams(location.search);
    for (const input of inputs) input.value = current.get(input.name) || "";
    render();
  }
  function save(replace) {
    const url = new URL(location.href);
    for (const input of inputs) {
      if (input.value.trim()) url.searchParams.set(input.name,input.value.trim());
      else url.searchParams.delete(input.name);
    }
    if (url.href !== location.href) history[replace ? "replaceState" : "pushState"](null,"",url);
    render();
  }
  form.addEventListener("input", (ev) => { if (ev.target.name === "q") save(true); });
  form.addEventListener("change", () => save(false));
  form.addEventListener("submit", (ev) => { ev.preventDefault(); save(false); });
  window.addEventListener("popstate",readLocation);
  readLocation();
})();
