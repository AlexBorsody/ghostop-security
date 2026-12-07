// Free website check: sends the address to the scanner Worker (scanner/worker.js) and renders its report.
// All scanner data is written with textContent, since it comes from third-party sites.
const form = document.getElementById("scanForm"), out = document.getElementById("scanResult");
const steps = ["Loading the homepage", "Detecting platform and plugins", "Comparing versions with official releases", "Checking security headers", "Checking email spoofing protection"];
const sevLabel = {high: "High", medium: "Medium", low: "Low", info: "Note"};

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function report(r) {
  const head = el("div", undefined, "scan-head");
  const grade = el("div", r.grade, "scan-grade grade-" + r.grade);
  const sum = el("div");
  const counts = ["high", "medium", "low"].map(s => r.findings.filter(f => f.sev === s).length);
  sum.append(el("h3", r.host), el("p", `Score ${r.score}/100 · ${counts[0]} high, ${counts[1]} medium, ${counts[2]} low`), el("small", "Checked " + new Date(r.scannedAt).toLocaleString()));
  head.append(grade, sum);

  // Built with: technologies grouped by category, versions flagged when behind the latest release.
  const stack = el("div", undefined, "scan-stack");
  const groups = new Map();
  for (const t of r.tech) groups.set(t.category, [...(groups.get(t.category) || []), t]);
  for (const [category, items] of groups) {
    const row = el("div", undefined, "scan-group");
    row.append(el("span", category, "scan-cat"));
    for (const t of items) {
      // Amber when a finding names this version as outdated or vulnerable.
      const old = t.version && r.findings.some(f => f.sev !== "low" && f.title.startsWith(t.name) && f.title.includes(t.version));
      row.append(el("span", t.name + (t.version ? " " + t.version : ""), "chip" + (old ? " old" : "")));
    }
    stack.append(row);
  }

  // High and medium shown; low-priority and notes folded behind a tap to keep the report short on phones.
  const item = f => {
    const li = el("li", undefined, "sev-" + f.sev);
    li.append(el("span", sevLabel[f.sev], "sev"), el("strong", f.title), el("p", f.detail), el("p", "Fix: " + f.fix, "fix"));
    return li;
  };
  const main = r.findings.filter(f => f.sev === "high" || f.sev === "medium"), minor = r.findings.filter(f => !main.includes(f));
  const list = el("ol", undefined, "scan-findings");
  list.append(...main.map(item));
  if (!main.length) list.append(el("li", "No high or medium issues found in the public checks.", "sev-info"));
  const more = el("details", undefined, "scan-more");
  if (minor.length) {
    const rest = el("ol", undefined, "scan-findings");
    rest.append(...minor.map(item));
    more.append(el("summary", `${minor.length} lower-priority item${minor.length > 1 ? "s" : ""}`), rest);
  }

  const cta = el("div", undefined, "scan-cta");
  const link = el("a", "Request a full assessment", "btn primary");
  link.href = "mailto:leads@ghostop.ai?subject=" + encodeURIComponent("Security assessment for " + r.host);
  cta.append(el("p", "This free check only sees what's public. A full assessment also covers logins, backups, payments, staff devices and email accounts."), link);

  out.replaceChildren(head, el("h4", "Built with"), stack, el("h4", "What we found"), list, ...(minor.length ? [more] : []), cta);
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const button = form.querySelector("button"), url = form.url.value.trim();
  if (!form.dataset.endpoint) { out.replaceChildren(el("p", "The free scanner is being set up. Check back soon.", "scan-msg")); return; }
  button.disabled = true;
  const progress = el("ol", undefined, "scan-progress");
  out.replaceChildren(progress);
  let i = 0;
  const tick = () => { if (i < steps.length) progress.append(el("li", steps[i++])); };
  tick();
  const timer = setInterval(tick, 1100);
  try {
    const res = await fetch(form.dataset.endpoint + "/scan?url=" + encodeURIComponent(url));
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    report(data);
  } catch (error) {
    out.replaceChildren(el("p", error.message || "The scan didn't finish. Try again in a minute.", "scan-msg"));
  } finally {
    clearInterval(timer);
    button.disabled = false;
  }
});
