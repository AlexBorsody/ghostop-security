// Free website check: sends the address to the scanner Worker (scanner/worker.js) and shows a plain report:
// summary, technology table, findings table. Scanner data comes from third-party sites, so it is only
// ever written with textContent.
const form = document.getElementById("scanForm"), out = document.getElementById("scanResult");
const sevLabel = {high: "High", medium: "Medium", low: "Low", info: "Note"};

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function table(headers, rows) {
  const t = el("table"), head = t.createTHead().insertRow(), body = t.createTBody();
  for (const h of headers) head.append(el("th", h));
  for (const cells of rows) {
    const tr = body.insertRow();
    for (const c of cells) tr.append(c instanceof Node ? (() => { const td = el("td"); td.append(c); return td; })() : el("td", c));
  }
  const wrap = el("div", undefined, "tablewrap");
  wrap.append(t);
  return wrap;
}

function report(r) {
  const counts = ["high", "medium", "low"].map(s => r.findings.filter(f => f.sev === s).length);
  const shareUrl = location.origin + location.pathname + "?scan=" + encodeURIComponent(r.host) + "#site-check";
  const summary = el("p", undefined, "scan-summary");
  summary.append(el("strong", `${r.host}: grade ${r.grade} (${r.score}/100)`), el("span", ` · ${counts[0]} high, ${counts[1]} medium, ${counts[2]} low · checked ${new Date(r.scannedAt).toLocaleString()}`));

  const tech = table(["Technology", "Category", "Version", "Latest"],
    r.tech.map(t => [t.name, t.category, t.version || "Not shown", t.latest || ""]));
  const findings = r.findings.length
    ? table(["Severity", "Finding", "Fix"], r.findings.map(f => [el("span", sevLabel[f.sev], "sev sev-" + f.sev), (() => { const d = el("div"); d.append(el("strong", f.title), el("div", f.detail, "fine")); return d; })(), f.fix]))
    : el("p", "No issues found in the public checks.");
  findings.classList?.add("stack");

  // Share link for outreach, and an assessment request that arrives with the summary.
  const actions = el("div", undefined, "scan-actions");
  const copy = el("button", "Copy report link", "btn");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(shareUrl); copy.textContent = "Link copied"; } catch { prompt("Copy this link:", shareUrl); }
  });
  const ask = el("a", "Request a full assessment", "btn primary");
  const top = r.findings.filter(f => f.sev !== "info").slice(0, 6).map(f => "- " + f.title).join("\n");
  ask.href = "mailto:leads@ghostop.ai?subject=" + encodeURIComponent("Security assessment for " + r.host)
    + "&body=" + encodeURIComponent(`I ran the free check on ${r.host} (grade ${r.grade}, ${r.score}/100). Top items:\n${top}\n\nReport: ${shareUrl}\n\nName:\nPhone:\n`);
  actions.append(ask, copy);

  // Public scans (domains not enrolled) skip version and login checks on the Worker side; say so in one line.
  const scope = r.scope === "public" ? [el("p", "Software version and login checks run for verified domains only.", "fine")] : [];
  out.replaceChildren(summary, ...scope, el("h3", "Findings"), findings, el("h3", "Technology detected"), tech,
    el("p", "This check only covers what's publicly visible. Logins, backups, payments, staff devices and email accounts need a full assessment.", "fine"), actions);
}

async function run(url) {
  const button = form.querySelector("button[type=submit]");
  if (!form.dataset.endpoint) { out.replaceChildren(el("p", "The free scanner is being set up. Check back soon.")); return; }
  button.disabled = true;
  button.textContent = "Scanning…";
  out.replaceChildren(el("p", "Scanning " + url + "…", "fine"));
  try {
    const res = await fetch(form.dataset.endpoint + "/scan?url=" + encodeURIComponent(url));
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    report(data);
  } catch (error) {
    out.replaceChildren(el("p", error.message || "The scan didn't finish. Try again in a minute."));
  } finally {
    button.disabled = false;
    button.textContent = "Scan website";
  }
}

form.addEventListener("submit", event => { event.preventDefault(); run(form.url.value.trim()); });
// Shared report links (?scan=example.com) run the scan on load.
const shared = new URLSearchParams(location.search).get("scan");
if (shared) {
  form.url.value = shared;
  form.ok.checked = true;
  document.getElementById("site-check").scrollIntoView();
  run(shared);
}
