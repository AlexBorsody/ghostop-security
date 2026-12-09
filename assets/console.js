// Business-map console: the sample business is drawn as one picture; each system around the
// building is a tappable spot tinted by its worst open finding. All data is fictional (samples.js).
import { samples, evidence } from "./samples.js?v=20261208-recheck";

const byId = id => document.getElementById(id);
const tenant = byId("tenant"), map = byId("map"), panel = byId("panel"), scanButton = byId("scan");

// Spots on the map: finding area, short label, position (% of the map box) and outline icon.
const spots = [
  ["Configuration", "Website", 50, 12, '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'],
  ["Patches", "Computers", 13, 28, '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8m-4-4v4"/>'],
  ["Identity", "Logins", 87, 28, '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-4 4 3 3"/>'],
  ["Payments", "Payments", 13, 62, '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>'],
  ["Awareness", "Staff & email", 87, 62, '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'],
  ["Compliance", "Backups", 30, 86, '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'],
  ["AI", "AI tools", 70, 86, '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v4m4-4v4m-4 10v4m4-4v4M3 10h4m-4 4h4m10-4h4m-4 4h4"/>']
];
const sessions = new Map(Object.keys(samples).map(key => [key, {workflow: new Map(), scanning: false, lastScan: null, notice: ""}]));
let current = "Overview";

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
const state = (issue, session) => session.workflow.get(issue.id) || "Open";
const isOpen = (issue, session) => state(issue, session) !== "Resolved";
const byPriority = (a, b) => Number(b.priority === "High") - Number(a.priority === "High");
function totals(sample, session) {
  const open = sample.findings.filter(issue => isOpen(issue, session));
  const high = open.filter(issue => issue.priority === "High").length;
  return {open: open.length, high, done: sample.findings.length - open.length,
    score: Math.max(0, 100 - high * 8 - (open.length - high) * 4)};
}
// Heat of one area: its worst open finding, or ok/none.
function heat(area, sample, session) {
  const issues = sample.findings.filter(issue => issue.area === area), open = issues.filter(issue => isOpen(issue, session));
  return {open: open.length, level: open.some(i => i.priority === "High") ? "high" : open.length ? "medium" : issues.length ? "ok" : "none"};
}

// Build the spots and the lines that tie them to the building once; render() only restyles them.
const lines = map.querySelector(".bm-lines");
for (const [area, label, x, y, path] of spots) {
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  for (const [k, v] of Object.entries({x1: x, y1: y, x2: 50, y2: 50, "data-area": area})) line.setAttribute(k, v);
  lines.append(line);
  const button = el("button", undefined, "spot");
  button.type = "button";
  button.dataset.view = area;
  button.style.cssText = `--x:${x}%;--y:${y}%;--i:${spots.findIndex(s => s[0] === area)}`;
  button.innerHTML = `<span class="spot-dot"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg><b></b></span>`;
  button.append(el("span", label, "spot-label"));
  button.addEventListener("click", () => select(current === area ? "Overview" : area));
  map.append(button);
}
map.querySelector(".bm-building").addEventListener("click", () => select("Overview"));

function select(view) {
  current = view;
  sessions.get(tenant.value).notice = "";
  render();
  // On phones the details sit under the map: bring them into view inside the console box.
  const body = map.parentElement;
  if (view !== "Overview" && getComputedStyle(body).display === "block") body.scrollTo({top: map.offsetHeight - 8, behavior: "smooth"});
}
function setState(issue, value) {
  const session = sessions.get(tenant.value);
  session.workflow.set(issue.id, value);
  session.notice = issue.title + " · " + (value === "Resolved" ? "fixed" : "reopened") + " in this simulation.";
  render();
}
function findingItem(issue, session, showArea) {
  const item = el("li", undefined, "bm-finding " + (isOpen(issue, session) ? issue.priority.toLowerCase() : "fixed"));
  const head = el("div", undefined, "bm-finding-head");
  head.append(el("span", isOpen(issue, session) ? issue.priority : "Fixed", "pill"), el("strong", issue.title));
  const area = spots.find(s => s[0] === issue.area);
  item.append(head, el("span", issue.platform + " · " + issue.owner + (showArea && area ? " · " + area[1] : ""), "meta"), el("p", issue.action));
  const verification = el("details");
  verification.append(el("summary", "What closes this finding?"), el("p", issue.verification));
  item.append(verification);
  const fixed = !isOpen(issue, session);
  const button = el("button", fixed ? "Reopen" : "Mark fixed", "fix" + (fixed ? " undo" : ""));
  button.type = "button";
  button.id = "fix-" + issue.id;
  button.addEventListener("click", () => setState(issue, fixed ? "Open" : "Resolved"));
  item.append(button);
  return item;
}
function renderPanel(sample, session) {
  const parts = [];
  if (current === "Overview") {
    parts.push(el("h3", sample.name), el("p", sample.context, "context"));
    const next = sample.findings.filter(issue => isOpen(issue, session)).sort(byPriority).slice(0, 3);
    parts.push(el("h4", next.length ? "Fix first" : "All sample findings fixed"));
    const list = el("ol", undefined, "bm-list");
    for (const issue of next) list.append(findingItem(issue, session, true));
    if (next.length) parts.push(list);
    parts.push(el("p", "Tap any spot on the map to inspect it.", "hint"));
  } else {
    const [, label] = spots.find(s => s[0] === current);
    const back = el("button", "← Whole business", "back");
    back.type = "button";
    back.addEventListener("click", () => select("Overview"));
    const {open} = heat(current, sample, session);
    parts.push(back, el("h3", label), el("p", open ? open + " open " + (open === 1 ? "finding" : "findings") : heat(current, sample, session).level === "none" ? "No sample findings for this business" : "Everything here is fixed", "context"));
    const list = el("ol", undefined, "bm-list");
    for (const issue of sample.findings.filter(issue => issue.area === current).sort(byPriority)) list.append(findingItem(issue, session, false));
    parts.push(list);
    const spec = evidence[current];
    if (spec) {
      const [title, description, headers, field] = spec;
      const table = el("table");
      const row = table.createTHead().insertRow();
      for (const h of headers) row.append(el("th", h));
      const body = table.createTBody();
      for (const values of sample[field]) { const r = body.insertRow(); for (const v of values) r.insertCell().textContent = v; }
      parts.push(el("h4", "What we checked · " + title), el("p", description, "hint"), table);
    }
  }
  const last = session.lastScan ? "Last demo scan " + session.lastScan.time.toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"}) + " · " + session.lastScan.open + " open at scan time" : "No simulation run this session";
  parts.push(el("small", last, "scaninfo"));
  panel.replaceChildren(...parts);
}
function render() {
  const sample = samples[tenant.value], session = sessions.get(tenant.value);
  const {score, done} = totals(sample, session);
  const tone = score >= 80 ? "good" : score >= 60 ? "fair" : "poor";
  byId("console").dataset.tone = tone;
  byId("score").textContent = score;
  byId("scoreBand").textContent = {good: "Low risk", fair: "Moderate risk", poor: "Elevated risk"}[tone];
  byId("fixedCount").textContent = done + " of " + sample.findings.length + " fixed";
  byId("fixedBar").style.width = (done / sample.findings.length * 100) + "%";
  for (const [area, label] of spots) {
    const {open, level} = heat(area, sample, session);
    const button = map.querySelector(`.spot[data-view="${area}"]`);
    button.dataset.level = level;
    button.querySelector("b").textContent = open || "✓";
    button.setAttribute("aria-pressed", String(current === area));
    button.setAttribute("aria-label", label + ": " + (open ? open + " open, " + (level === "high" ? "high priority" : "medium priority") : "no open findings"));
    lines.querySelector(`[data-area="${area}"]`).dataset.level = level;
  }
  map.classList.toggle("focused", current !== "Overview");
  map.classList.toggle("scanning", session.scanning);
  renderPanel(sample, session);
  scanButton.disabled = session.scanning;
  scanButton.textContent = session.scanning ? "Scanning…" : "Run demo scan";
  byId("status").textContent = session.scanning ? "Checking the fictional business, one system at a time…" : session.notice;
}

tenant.addEventListener("change", () => { current = "Overview"; render(); });
scanButton.addEventListener("click", () => {
  // Capture the business before the timer starts so switching businesses never mixes results.
  const key = tenant.value, session = sessions.get(key), sample = samples[key];
  if (session.scanning) return;
  session.scanning = true;
  render();
  setTimeout(() => {
    session.lastScan = {time: new Date(), open: totals(sample, session).open};
    session.scanning = false;
    session.notice = "Scan complete for " + sample.name + " · " + sample.inventory.length + " inventory items reviewed · " + session.lastScan.open + " open findings.";
    if (tenant.value === key) render();
  }, 1400);
});
byId("export").addEventListener("click", () => {
  const key = tenant.value, sample = samples[key], session = sessions.get(key);
  const {score, open, high, done} = totals(sample, session);
  const ordered = [...sample.findings].sort(byPriority);
  const priorities = ordered.filter(issue => isOpen(issue, session)).slice(0, 3);
  const lines = [
    "GHOSTOP SECURITY | SIMULATED EXECUTIVE REPORT", sample.name, "Generated " + new Date().toISOString(),
    "Fictional business and example evidence. No real assessment or attestation.", "", "EXECUTIVE SUMMARY",
    sample.context, "Posture " + score + "/100 | Open " + open + " | High priority " + high + " | Resolved " + done,
    "Last simulated scan: " + (session.lastScan ? session.lastScan.time.toISOString() + " | " + session.lastScan.open + " open at scan time" : "Not run"),
    "", "NEXT DECISIONS", ...priorities.map(issue => issue.owner + ": " + issue.action),
    ...(priorities.length ? [] : ["All simulated findings are resolved. Review their evidence before the next assessment."]),
    "", "FINDING REGISTER", "Finding | System | Priority | Status | Owner | Action | Verification", ...ordered.map(issue => [issue.title, issue.platform, issue.priority, state(issue, session), issue.owner, issue.action, issue.verification].join(" | ")),
    "", "BASELINE EVIDENCE"
  ];
  for (const [title,, headers, field] of Object.values(evidence)) lines.push("", title, headers.join(" | "), ...sample[field].map(row => row.join(" | ")));
  const url = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], {type: "text/plain;charset=utf-8"}));
  const link = el("a");
  link.href = url; link.download = "ghostop-" + key + "-simulated-report.txt";
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  session.notice = "Executive report exported for " + sample.name + ".";
  render();
});
render();
