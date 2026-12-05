import { samples, views, evidence } from "./samples.js";

const byId = id => document.getElementById(id);
const tenant = byId("tenant");
const tabBar = byId("tabs");
const scanButton = byId("scan");
const states = ["Open", "In progress", "Resolved"];
const sessions = new Map(Object.keys(samples).map(key => [key, {
  workflow: new Map(), scanning: false, lastScan: null, notice: ""
}]));
let current = "Overview";

/* Local outline icons: adjacent text remains the accessible label. */
const iconPaths = {
 Overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 Patches: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4M9 10l2 2 4-4"/>',
 Configuration: '<path d="M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7l-9-4Z"/><path d="M12 8v5m0 3h.01"/>',
 Identity: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-12 2 2 3-3"/>',
 Payments: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
 Awareness: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
 Compliance: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 11l2 2 4-4m-6 8h6"/>',
 AI: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v4m4-4v4m-4 10v4m4-4v4M3 10h4m-4 4h4m10-4h4m-4 4h4"/>',
 Remediation: '<path d="M14 6a5 5 0 0 0-6 6l-5 5 4 4 5-5a5 5 0 0 0 6-6l-3 3-4-4 3-3Z"/>',
 scan: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M5 12h14"/>',
 export: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
 score: '<path d="M4 19a9 9 0 1 1 16 0M12 12l4-4"/><circle cx="12" cy="12" r="1"/>',
 open: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8m-8 6h8"/>',
 alert: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v4m0 3h.01"/>',
 done: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 medium: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>'
};
function icon(name) {
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 for(const [key,value] of Object.entries({viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"1.7","stroke-linecap":"round","stroke-linejoin":"round",class:"ui-icon","aria-hidden":"true",focusable:"false"})) svg.setAttribute(key,value);
 svg.innerHTML=iconPaths[name] || iconPaths.Overview;
 return svg;
}
function iconLabel(node,name,label) { node.replaceChildren(icon(name),document.createTextNode(label)); }


function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function workflow(issue, session) {
  return session.workflow.get(issue.id) || "Open";
}
function totals(sample, session) {
  const open = sample.findings.filter(issue => workflow(issue, session) !== "Resolved");
  const high = open.filter(issue => issue.priority === "High").length;
  return {open: open.length, high, done: sample.findings.length - open.length,
    score: Math.max(0, 100 - high * 8 - (open.length - high) * 4)};
}
function metric(label, number, className) {
  const box = element("div", undefined, "metric");
  const heading = element("span", undefined, "metric-label");
  iconLabel(heading, {"Posture score":"score","Open findings":"open","High priority":"alert","Resolved":"done"}[label], label);
  box.append(heading, element("strong", String(number), className));
  return box;
}
function renderMetrics(sample, session) {
  const {score, open, high, done} = totals(sample, session);
  const posture = metric("Posture score", score);
  const bar = element("div", undefined, "bar");
  const fill = element("i");
  fill.style.width = score + "%";
  bar.append(fill);
  posture.append(bar);
  byId("metrics").replaceChildren(posture, metric("Open findings", open), metric("High priority", high, "high"), metric("Resolved", done, "ok"));
}
function evidenceTable(headers, rows) {
  const wrap = element("div", undefined, "tablewrap");
  const table = element("table");
  const header = table.createTHead().insertRow();
  for (const title of headers) {
    const th = element("th", title);
    th.scope = "col";
    header.append(th);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  wrap.append(table);
  return wrap;
}
function renderEvidence(sample, session) {
  const box = element("div", undefined, "evidence");
  const spec = evidence[current];
  if (spec) {
    const [title, description, headers, field] = spec;
    box.append(element("h3", title), element("p", description + " Baseline snapshot."), evidenceTable(headers, sample[field]));
  } else if (current === "Remediation") {
    box.append(element("h3", "Owner work queue"), element("p", "Review the assigned owner and next step. Update each finding below as work progresses."));
    box.append(evidenceTable(["Finding", "Owner", "Next step"], sample.findings.filter(issue => workflow(issue,session) !== "Resolved").map(issue => [issue.title, issue.owner, issue.action])));
  } else if (current === "Configuration") {
    box.append(element("h3", "Vulnerability review"), element("p", "This view includes patch and configuration findings. Each proposed fix has an owner in the remediation queue."));
  } else {
    box.append(element("h3", sample.name), element("p", sample.context));
    const {open, high, done} = totals(sample, session);
    const medium = open - high;
    const band = element("div", undefined, "issue-band");
    band.setAttribute("aria-hidden", "true");
    for (const [count, className] of [[high, "high-band"], [medium, "medium-band"], [done, "fixed-band"]]) {
      if (count === 0) continue;
      const segment = element("span", undefined, className);
      segment.style.flexGrow = count;
      band.append(segment);
    }
    box.append(band, element("small", high + " high priority · " + medium + " medium · " + done + " resolved", "issue-legend"));
    const last = session.lastScan ? session.lastScan.time.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) + " · " + session.lastScan.open + " open at scan time" : "No simulation run this session";
    box.append(element("small", "Last simulated scan · " + last));
  }
  byId("detail").replaceChildren(box);
}
function matchesView(issue) {
  if (current === "Overview" || current === "Remediation") return true;
  if (current === "Configuration") return ["Patches","Configuration"].includes(issue.area);
  return current === issue.area;
}
function renderFindings(sample, session) {
  const body = byId("findings");
  const restoreFocus = body.contains(document.activeElement) ? document.activeElement.id : null;
  body.replaceChildren();
  const filtered = sample.findings.filter(matchesView).sort((a,b) => Number(b.priority === "High") - Number(a.priority === "High"));
  for (const issue of filtered) {
    const row = body.insertRow();
    row.insertCell().textContent = issue.title;
    row.insertCell().textContent = issue.platform;
    const priority = row.insertCell();
    const severity = element("span", undefined, "severity " + issue.priority.toLowerCase());
    iconLabel(severity,issue.priority === "High" ? "alert" : "medium",issue.priority);
    priority.append(severity);
    const select = element("select");
    select.id = "workflow-" + issue.id;
    select.setAttribute("aria-label", "Workflow for " + issue.title);
    for (const state of states) select.add(new Option(state, state));
    select.value = workflow(issue, session);
    select.addEventListener("change", () => {
      session.workflow.set(issue.id, select.value);
      session.notice = issue.title + " · " + select.value + " in this simulation.";
      render();
    });
    row.insertCell().append(select);
  }
  if (!filtered.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 4;
    cell.textContent = "No sample findings for this business in this view.";
  }
  if (restoreFocus) byId(restoreFocus)?.focus({preventScroll: true});
}
const mobileLabel = element("label", "Console view", "mobile-view");
const mobileView = element("select");
mobileLabel.append(mobileView);
tabBar.append(mobileLabel);
function setView(id) {
  current = id;
  sessions.get(tenant.value).notice = "";
  render();
}
for (const [id, label] of views) {
  const button = element("button");
  iconLabel(button,id,label);
  button.dataset.view = id;
  button.addEventListener("click", () => setView(id));
  tabBar.append(button);
  mobileView.add(new Option(label, id));
}
mobileView.addEventListener("change", () => setView(mobileView.value));
function render() {
  const sample = samples[tenant.value], session = sessions.get(tenant.value);
  const title = views.find(([id]) => id === current)[1];
  iconLabel(byId("viewTitle"),current,title);
  byId("tableTitle").textContent = current === "Overview" ? "Prioritized findings" : "Related findings";
  mobileView.value = current;
  for (const button of tabBar.querySelectorAll("button")) {
    const active = button.dataset.view === current;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  renderMetrics(sample,session);
  renderEvidence(sample,session);
  renderFindings(sample,session);
  scanButton.disabled = session.scanning;
  iconLabel(scanButton,"scan",session.scanning ? "Simulating…" : "Run demo scan");
  byId("status").textContent = session.scanning ? "Checking the fictional inventory and sample controls…" : session.notice;
}
tenant.addEventListener("change",render);
scanButton.addEventListener("click", () => {
  // Capture the business before the timer starts. Switching profiles never mixes results.
  const key = tenant.value, session = sessions.get(key), sample = samples[key];
  if (session.scanning) return;
  session.scanning = true;
  render();
  setTimeout(() => {
    const {open} = totals(sample,session);
    session.lastScan = {time:new Date(),open};
    session.scanning = false;
    session.notice = "Simulation complete for " + sample.name + " · " + sample.inventory.length + " inventory items reviewed · " + open + " open findings.";
    if (tenant.value === key) render();
  }, 850);
});
byId("export").addEventListener("click", () => {
  const key = tenant.value, sample = samples[key], session = sessions.get(key);
  const {score,open,high,done} = totals(sample,session);
  const ordered = [...sample.findings].sort((a,b) => Number(b.priority === "High") - Number(a.priority === "High"));
  const priorities = ordered.filter(issue => workflow(issue,session) !== "Resolved").slice(0,3);
  const lines = [
    "GHOSTOP SECURITY | SIMULATED EXECUTIVE REPORT", sample.name, "Generated " + new Date().toISOString(),
    "Fictional business and example evidence. No real assessment or attestation.", "", "EXECUTIVE SUMMARY",
    sample.context, "Posture " + score + "/100 | Open " + open + " | High priority " + high + " | Resolved " + done,
    "Last simulated scan: " + (session.lastScan ? session.lastScan.time.toISOString() + " | " + session.lastScan.open + " open at scan time" : "Not run"),
    "", "NEXT DECISIONS", ...priorities.map(issue => issue.owner + " — " + issue.action),
    ...(priorities.length ? [] : ["All simulated findings are resolved. Review their evidence before the next assessment."]),
    "", "FINDING REGISTER", ...ordered.map(issue => [issue.title, issue.platform, issue.priority, workflow(issue,session), issue.owner, issue.action].join(" | ")),
    "", "BASELINE EVIDENCE"
  ];
  for (const [title,,headers,field] of Object.values(evidence)) {
    lines.push("", title, headers.join(" | "), ...sample[field].map(row => row.join(" | ")));
  }
  const url = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], {type:"text/plain;charset=utf-8"}));
  const link = element("a");
  link.href = url; link.download = "ghostop-" + key + "-simulated-report.txt";
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  session.notice = "Executive report exported for " + sample.name + ".";
  render();
});
iconLabel(byId("export"),"export","Export sample report");
iconLabel(document.querySelector(".dashhead strong"),"Configuration","Assessment workspace");
render();
