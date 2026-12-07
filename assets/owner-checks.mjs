// Summarize owner-supplied evidence locally. No network requests or browser storage.
const sameHost = (a, b) => typeof a === "string" && a.toLowerCase().replace(/\.$/, "") === b.toLowerCase().replace(/\.$/, "");

function countryRules(ruleset) {
  const found = new Map(), names = new Intl.DisplayNames(["en"], {type: "region"});
  let conditional = 0;
  for (const rule of ruleset.rules) {
    if (rule?.enabled === false || !["block", "managed_challenge", "js_challenge", "challenge"].includes(rule?.action)) continue;
    const expression = String(rule.expression || "").trim();
    if (!/\bip\.(?:src|geoip)\.country\b/.test(expression)) continue;
    // Only a complete, positive country predicate can establish what countries this rule targets.
    let predicate = expression;
    while (predicate.startsWith("(") && predicate.endsWith(")")) predicate = predicate.slice(1, -1).trim();
    const match = /^ip\.(?:src|geoip)\.country\s+(?:eq\s+("[A-Z]{2}")|in\s*\{((?:\s*"[A-Z]{2}")+\s*)\})$/.exec(predicate);
    if (!match) { conditional++; continue; }
    for (const [, code] of (match[1] || match[2]).matchAll(/"([A-Z]{2})"/g)) {
      if (!found.has(code)) found.set(code, new Set());
      found.get(code).add(rule.action === "block" ? "block" : "challenge");
    }
  }
  const countries = new Set(["CN", "RU", ...found.keys()]);
  const lines = [...countries].map(c => names.of(c) + " (" + c + "): " +
    (found.has(c) ? [...found.get(c)].join(" and ") + " rule configured." : "no standalone country block or challenge found in this export."));
  if (conditional) lines.push(conditional + " country-based rules have other conditions or exceptions and need review.");
  lines.push("Configuration from the imported zone. Earlier rules, other controls and exceptions can change the outcome.");
  return {kind: "rules", title: "Configured country restrictions", lines};
}

function trafficSummary(rows, host) {
  const countries = new Map([["CN", [0, 0, 0, 0]], ["RU", [0, 0, 0, 0]]]);
  let matched = 0;
  for (const row of rows) {
    if (!sameHost(row?.ClientRequestHost, host)) continue;
    const code = String(row.ClientCountry || "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) continue;
    const counts = countries.get(code) || [0, 0, 0, 0];
    const action = String(row.SecurityAction || "").toLowerCase();
    const status = Number(row.EdgeResponseStatus);
    if (action === "block") counts[0]++;
    else if (["challenge", "jschallenge", "managedchallenge", "js_challenge", "managed_challenge"].includes(action)) counts[1]++;
    else if (status >= 200 && status < 300) counts[2]++;
    else counts[3]++;
    countries.set(code, counts);
    matched++;
  }
  if (!matched) throw new Error("No country traffic for this hostname in the export. Include ClientRequestHost and ClientCountry.");
  const names = new Intl.DisplayNames(["en"], {type: "region"});
  const lines = [...countries].map(([code, counts]) => {
    const country = names.of(code) + " (" + code + ")";
    const [blocked, challenged, served, other] = counts;
    if (!counts.some(Boolean)) return country + ": no requests in this sample.";
    return country + ": " + blocked + " blocked, " + challenged + " challenged, " + served + " HTTP 2xx, " + other + " other or unknown.";
  });
  return {kind: "traffic", title: "Country access", lines: [...lines, "These are observed requests. A block may have matched another firewall rule. A country-wide policy requires confirmation in the firewall."]};
}

function wordpressSummary(entries, host) {
  const outcomes = new Set();
  for (const entry of entries) {
    if (entry?.request?.method !== "GET") continue;
    let url;
    try { url = new URL(entry.request.url); } catch { continue; }
    if (!["https:", "http:"].includes(url.protocol) || !sameHost(url.hostname, host)) continue;
    const login = /\/wp-login\.php$/.test(url.pathname);
    if (!login && !/\/wp-admin(?:\/|\/index\.php)?$/.test(url.pathname)) continue;
    const response = entry.response || {};
    const endpoint = login ? "Sign-in page" : "Dashboard";
    const status = Number(response.status);
    let detail = "inconclusive response";
    if (status === 401 || status === 403) detail = "access denied";
    else if (status === 404 || status === 410) detail = "page not found";
    else if ([301, 302, 303, 307, 308].includes(status)) {
      const headers = Array.isArray(response.headers) ? response.headers : [];
      const location = response.redirectURL || headers.find(h => String(h?.name || "").toLowerCase() === "location")?.value;
      let next;
      try { if (location) next = new URL(location, url); } catch {}
      detail = next && next.origin === url.origin && /\/wp-login\.php$/.test(next.pathname) ? "redirected to WordPress sign-in" : "redirect observed with an unconfirmed destination";
    } else if (status === 200) {
      const content = response.content || {};
      let body = typeof content.text === "string" ? content.text : "";
      if (content.encoding === "base64") { try { body = atob(body); } catch { body = ""; } }
      if (/<form\b[^>]*\bid=["']loginform["']/i.test(body)) detail = "sign-in form displayed";
      else if (!login && /\bid=["']wpbody-content["']/i.test(body) && /\bid=["']adminmenu["']/i.test(body)) detail = "dashboard interface displayed. Confirm this capture was signed out and review access";
      else detail = "HTTP 200 with inconclusive page contents";
    }
    outcomes.add(endpoint + ": " + detail + ".");
  }
  if (!outcomes.size) throw new Error("No matching WordPress dashboard or sign-in page in this capture.");
  return {kind: "wordpress", title: "WordPress access", lines: [...outcomes]};
}

export function readOwnerEvidence(text, host) {
  let data;
  try { data = JSON.parse(text); }
  catch { data = text.trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); }
  const ruleset = data?.result || data;
  if (ruleset?.kind === "zone" && ruleset.phase === "http_request_firewall_custom" && Array.isArray(ruleset.rules)) return countryRules(ruleset);
  if (Array.isArray(data?.log?.entries)) return wordpressSummary(data.log.entries, host);
  if (data?.type === "ghostop-breach-summary-v1") {
    if (!sameHost(data.domain, host.replace(/^www\./i, "")) || !Number.isSafeInteger(data.affectedAddresses) || data.affectedAddresses < 0 ||
        !Number.isSafeInteger(data.breachCount) || data.breachCount < 0 || !Number.isFinite(Date.parse(data.checkedAt))) {
      throw new Error("The breach summary must match this domain and contain valid totals and a check date.");
    }
    return {kind: "staff", title: "Company email exposure", lines: [
      data.affectedAddresses + " addresses across " + data.breachCount + " breaches returned for the verified domain.",
      "Imported Have I Been Pwned summary, checked " + new Date(data.checkedAt).toISOString().slice(0, 10) + ". Coverage depends on the subscription."
    ]};
  }
  if (Array.isArray(data) || data?.ClientRequestHost) return trafficSummary(Array.isArray(data) ? data : [data], host);
  throw new Error("Choose a Cloudflare zone ruleset or HTTP log export, a signed-out HAR, or a GhostOp breach summary.");
}
