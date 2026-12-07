import {readOwnerEvidence} from "./owner-checks.mjs";

// Free website check: sends the address to the scanner Worker (scanner/worker.js) and draws the report
// on the same business map as the demo console. Scanner data comes from third-party sites, so it is
// only ever written with textContent.
const form = document.getElementById("scanForm"), out = document.getElementById("scanResult");
const steps = ["Loading the homepage", "Identifying the website platform", "Checking security headers", "Checking email spoofing protection"];
const sevLabel = {high: "High", medium: "Medium", low: "Low", info: "Note"};
const sevRank = ["high", "medium", "low"];
// Map spots: [area, label, x%, y%, icon path]. Payments and backups aren't visible from outside: shown as "full assessment".
const spots = [
  ["website", "Website", 50, 12, '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'],
  ["software", "Software", 13, 28, '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8m-4-4v4"/>'],
  ["logins", "Logins", 87, 28, '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-4 4 3 3"/>'],
  ["payments", "Payments", 13, 62, '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>'],
  ["email", "Email", 87, 62, '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'],
  ["server", "Server", 30, 86, '<rect x="4" y="3" width="16" height="7" rx="1.5"/><rect x="4" y="14" width="16" height="7" rx="1.5"/><path d="M8 6.5h.01M8 17.5h.01"/>'],
  ["backups", "Backups", 70, 86, '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>']
];
const alwaysHidden = {payments: "Payment security (fraud alerts, card-testing defenses, who can issue refunds) isn't visible from outside. It's covered in the full assessment.",
  backups: "Whether backups exist and can actually be restored isn't visible from outside. It's covered in the full assessment."};

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function findingItem(f) {
  const li = el("li", undefined, "sev-" + f.sev);
  li.append(el("span", sevLabel[f.sev], "sev"), el("strong", f.title), el("p", f.detail), el("p", "Fix: " + f.fix, "fix"));
  return li;
}

function breachSection(r) {
  const box = el("section", undefined, "scan-evidence");
  const history = r.breachHistory;
  const source = el("a", "Have I Been Pwned");
  source.href = "https://haveibeenpwned.com/";
  const attribution = el("p", "Public breach records from ");
  attribution.append(source, ".");
  box.append(el("h4", "Website breach history"), attribution);
  if (history?.status !== "checked") box.append(el("p", "Public breach history is unavailable for this report."));
  else if (!history.incidents.length) box.append(el("p", "No verified service breach listed for " + history.domain + "."));
  else {
    const list = el("ul");
    for (const item of history.incidents) list.append(el("li", item.date + " · " + item.title));
    box.append(list);
  }
  return box;
}

function ownerSection(host) {
  const box = el("details", undefined, "scan-evidence");
  box.append(el("summary", "Check company email, country traffic, and WordPress access"));
  const provider = el("a", "Verify your domain with Have I Been Pwned");
  provider.href = "https://haveibeenpwned.com/DomainSearch";
  const note = el("p", "To see which company email addresses appeared in third-party breaches, ");
  note.append(provider, ".");
  const instructions = el("p", "For a private review, open the Cloudflare custom ruleset for this zone, HTTP request logs (JSON or NDJSON), a sanitized signed-out WordPress HAR, or a GhostOp breach summary. Files stay in this browser tab. Shared links contain only the public scan.");
  const label = el("label", "Choose an evidence file");
  const input = el("input");
  input.type = "file";
  input.accept = ".json,.ndjson,.jsonl,.har,application/json";
  label.append(input);
  const status = el("p");
  status.setAttribute("role", "status");
  const panels = new Map();
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error("Choose a file smaller than 8 MB.");
      const result = readOwnerEvidence(await file.text(), host);
      const panel = panels.get(result.kind) || el("div");
      const list = el("ul");
      for (const line of result.lines) list.append(el("li", line));
      panel.replaceChildren(el("h4", result.title), list);
      if (!panels.has(result.kind)) { panels.set(result.kind, panel); box.append(panel); }
      status.textContent = "Private review updated.";
    } catch (error) { status.textContent = error instanceof SyntaxError ? "This file is not valid JSON, NDJSON, or HAR." : error.message; }
    finally { input.disabled = false; input.value = ""; }
  });
  box.append(note, instructions, label, status);
  return box;
}

function report(r) {
  // Untested systems get a question mark on the existing report map.
  const hidden = {...alwaysHidden};
  if (r.scope === "public") {
    hidden.software = "Platform names are listed below. Software version checks are available for verified domains.";
    hidden.logins = "Login exposure checks are available for verified domains.";
    hidden.server = "Server software version checks are available for verified domains.";
  }
  const counts = ["high", "medium", "low"].map(s => r.findings.filter(f => f.sev === s).length);
  const shareUrl = location.origin + location.pathname + "?scan=" + encodeURIComponent(r.host) + "#site-check";

  // Header: grade, host, counts, share link.
  const head = el("div", undefined, "scan-head");
  const sum = el("div", undefined, "scan-sum");
  sum.append(el("h3", r.host), el("p", `Score ${r.score}/100 · ${counts[0]} high, ${counts[1]} medium, ${counts[2]} low`), el("small", "Checked " + new Date(r.scannedAt).toLocaleString()));
  const copy = el("button", "Copy report link", "btn");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(shareUrl); copy.textContent = "Link copied"; }
    catch { prompt("Copy this link:", shareUrl); }
  });
  head.append(el("div", r.grade, "scan-grade grade-" + r.grade), sum, copy);

  // Board: the business map, with findings for the tapped system beside it (below it on phones).
  const board = el("div", undefined, "scan-board");
  const map = el("div", undefined, "bm-map scan-map");
  const lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  lines.setAttribute("class", "bm-lines"); lines.setAttribute("viewBox", "0 0 100 100"); lines.setAttribute("preserveAspectRatio", "none");
  const center = el("div", undefined, "bm-building");
  const building = document.querySelector("#map .bm-building svg"); // reuse the console's drawing
  if (building) center.append(building.cloneNode(true));
  map.append(lines, center);
  const panel = el("div", undefined, "scan-panel");
  board.append(map, panel);
  let selected = null;

  for (const [area, label, x, y, path] of spots) {
    const mine = r.findings.filter(f => f.area === area && f.sev !== "info");
    const level = hidden[area] ? "none" : sevRank.find(s => mine.some(f => f.sev === s)) || "ok";
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    for (const [k, v] of Object.entries({x1: x, y1: y, x2: 50, y2: 50, "data-level": level})) line.setAttribute(k, v);
    lines.append(line);
    const spot = el("button", undefined, "spot");
    spot.type = "button";
    spot.dataset.area = area;
    spot.dataset.level = level;
    spot.style.cssText = `--x:${x}%;--y:${y}%`;
    spot.innerHTML = `<span class="spot-dot"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg><b></b></span>`;
    spot.querySelector("b").textContent = hidden[area] ? "?" : mine.length || "✓";
    spot.append(el("span", label, "spot-label"));
    spot.setAttribute("aria-label", label + ": " + (hidden[area] ? "not visible to a free scan" : mine.length ? mine.length + " issues" : "no issues found"));
    spot.addEventListener("click", () => show(selected === area ? null : area));
    map.append(spot);
  }

  function show(area) {
    selected = area;
    for (const s of map.querySelectorAll(".spot")) s.setAttribute("aria-pressed", String(s.dataset.area === area));
    map.classList.toggle("focused", !!area);
    const parts = [];
    if (area) {
      const back = el("button", "← All findings", "back");
      back.type = "button";
      back.addEventListener("click", () => show(null));
      parts.push(back, el("h4", spots.find(p => p[0] === area)[1]));
    } else parts.push(el("h4", "What we found"), el("p", "Tap a spot on the map to see one system.", "hint"));
    if (hidden[area]) {
      const seen = area === "payments" ? r.tech.filter(t => t.category === "Payments").map(t => t.name) : [];
      parts.push(el("p", (seen.length ? "Detected: " + seen.join(", ") + ". " : "") + hidden[area], "hint"));
    } else {
      const list = r.findings.filter(f => !area || f.area === area);
      const main = area ? list : list.filter(f => f.sev === "high" || f.sev === "medium"), minor = list.filter(f => !main.includes(f));
      const ol = el("ol", undefined, "scan-findings");
      ol.append(...main.map(findingItem));
      if (!main.length) ol.append(el("li", area ? "Nothing found here in the public checks." : "No high or medium issues found in the public checks.", "sev-info"));
      parts.push(ol);
      if (minor.length) {
        const more = el("details", undefined, "scan-more"), rest = el("ol", undefined, "scan-findings");
        rest.append(...minor.map(findingItem));
        more.append(el("summary", `${minor.length} lower-priority item${minor.length > 1 ? "s" : ""}`), rest);
        parts.push(more);
      }
    }
    panel.replaceChildren(...parts);
    if (area && matchMedia("(max-width: 760px)").matches) panel.scrollIntoView({behavior: "smooth", block: "start"});
  }
  show(null);

  // Built with: chips grouped by category, amber when a finding names that version.
  const stack = el("div", undefined, "scan-stack");
  const groups = new Map();
  for (const t of r.tech) groups.set(t.category, [...(groups.get(t.category) || []), t]);
  for (const [category, items] of groups) {
    const row = el("div", undefined, "scan-group");
    row.append(el("span", category, "scan-cat"));
    for (const t of items) {
      const old = t.version && r.findings.some(f => f.sev !== "low" && f.title.startsWith(t.name) && f.title.includes(t.version));
      row.append(el("span", t.name + (t.version ? " " + t.version : ""), "chip" + (old ? " old" : "")));
    }
    stack.append(row);
  }

  // Lead: the assessment email arrives with the report summary and link already in it.
  const cta = el("div", undefined, "scan-cta");
  const link = el("a", "Request a full assessment", "btn primary");
  const top = r.findings.filter(f => f.sev !== "info").slice(0, 6).map(f => "- " + f.title).join("\n");
  link.href = "mailto:leads@ghostop.ai?subject=" + encodeURIComponent("Security assessment for " + r.host)
    + "&body=" + encodeURIComponent(`Hi GhostOp,\n\nI ran the free check on ${r.host} (grade ${r.grade}, ${r.score}/100). Top items:\n${top}\n\nReport: ${shareUrl}\n\nName:\nPhone:\n`);
  cta.append(el("p", "This free check only sees what's public. A full assessment also covers logins, backups, payments, staff devices and email accounts."), link);

  out.dataset.tone = r.grade <= "B" ? "good" : r.grade === "C" ? "fair" : "poor";
  out.replaceChildren(head, board, el("h4", "Built with"), stack, breachSection(r), ownerSection(r.host), cta);
}

async function run(url) {
  const button = form.querySelector("button[type=submit]");
  if (!form.dataset.endpoint) { out.replaceChildren(el("p", "The free scanner is being set up. Check back soon.", "scan-msg")); return; }
  button.disabled = true;
  const progress = el("ol", undefined, "scan-progress");
  out.replaceChildren(progress);
  let i = 0;
  const tick = () => { if (i < steps.length) progress.append(el("li", steps[i++])); };
  tick();
  const timer = setInterval(tick, 900);
  try {
    const res = await fetch(form.dataset.endpoint + "/scan?url=" + encodeURIComponent(url));
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    report(data);
    // Keep the address bar shareable after a manual scan as well as on a shared visit.
    history.replaceState(null, "", location.pathname + "?scan=" + encodeURIComponent(data.host) + "#site-check");
  } catch (error) {
    out.replaceChildren(el("p", error.message || "The scan didn't finish. Try again in a minute.", "scan-msg"));
  } finally {
    clearInterval(timer);
    button.disabled = false;
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  const address = new URL(location.href);
  if (address.searchParams.has("scan")) {
    address.searchParams.delete("scan");
    history.replaceState(null, "", address);
  }
  run(form.url.value.trim());
});
// Shared report links (?scan=example.com) open the section and run the scan straight away.
const shared = new URLSearchParams(location.search).get("scan");
if (shared) {
  form.url.value = shared;
  // Opening a shared public report does not record consent for a new form submission.
  document.getElementById("site-check").scrollIntoView();
  run(shared);
}
