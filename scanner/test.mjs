// Offline test for the scanner: fake responses for a dated WordPress site, then check the report.
// Run: node scanner/test.mjs
import assert from "node:assert/strict";
import worker, { scan, target } from "./worker.js";
import {readOwnerEvidence} from "../assets/owner-checks.mjs";
import {breachSummary} from "./breach-summary.mjs";

const page = `<html><head><meta name="generator" content="WordPress 6.1.1">
<link rel="stylesheet" href="https://shop.test/wp-includes/css/dist/block-library/style.min.css?ver=6.1.1">
<script src="https://shop.test/wp-includes/js/jquery/jquery.min.js?ver=3.4.1"></script>
<link rel="stylesheet" href="https://shop.test/wp-content/plugins/contact-form-7/includes/css/styles.css?ver=5.6">
<link rel="stylesheet" href="https://shop.test/wp-content/plugins/woocommerce/assets/css/woocommerce.css?ver=7.0">
<script src="https://js.stripe.com/v3/"></script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-TEST"></script></head><body class="woocommerce-no-js"></body></html>`;
const routes = {
  "https://shop.test/": [200, page, {server: "Apache/2.4.41 (Ubuntu)", "x-powered-by": "PHP/7.4.3"}],
  "http://shop.test/": [200, "plain page"],
  "https://api.wordpress.org/core/version-check/1.7/": [200, {offers: [{version: "6.9"}]}],
  "https://shop.test/wp-content/plugins/contact-form-7/readme.txt": [200, "=== Contact Form 7 ===\nStable tag: 5.6\n"],
  "https://shop.test/wp-content/plugins/woocommerce/readme.txt": [200, "Stable tag: 9.9.0\n"],
  "https://shop.test/wp-json/wp/v2/users": [200, [{slug: "admin"}, {slug: "editor"}]],
  "https://shop.test/xmlrpc.php": [405, "XML-RPC server accepts POST requests only."],
  "https://endoflife.date/api/php.json": [200, [{cycle: "8.4", eol: "2028-12-31"}, {cycle: "7.4", eol: "2022-11-28"}]],
  "https://cloudflare-dns.com/dns-query?name=shop.test&type=TXT": [200, {Answer: [{data: '"v=spf1 include:_spf.google.com ~all"'}]}],
  "https://cloudflare-dns.com/dns-query?name=_dmarc.shop.test&type=TXT": [200, {}]
};
const catalogue = "https://haveibeenpwned.com/api/v3/breaches?domain=shop.test";
const incident = {Domain: "shop.test", IsVerified: true, Title: "Shop", BreachDate: "2024-01-15"};
routes[catalogue] = [200, [incident, {...incident, Domain: "other.test"}, {...incident, IsVerified: false}, {...incident, IsFabricated: true}]];
const requested = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url); requested.push([url, init.headers?.["user-agent"]]);
  const plugin = url.match(/plugin_information&request\[slug\]=([a-z0-9-]+)/);
  const [status, body, headers] = plugin ? [200, {name: plugin[1] === "woocommerce" ? "WooCommerce" : "Contact Form 7", version: plugin[1] === "woocommerce" ? "9.9.0" : "6.1.3"}] : routes[url] || [404, "not found"];
  const res = new Response(typeof body === "string" ? body : JSON.stringify(body), {status, headers});
  Object.defineProperty(res, "url", {value: url});
  return res;
};

// Address handling: public hosts only.
assert.equal(target("https://Shop.test/about?x=1"), "shop.test");
assert.equal(target("shop.test"), "shop.test");
for (const bad of ["localhost", "http://127.0.0.1", "10.0.0.5", "https://shop.test:8443", "printer.local", "nonsense"]) assert.equal(target(bad), null, bad);

const r = await scan("shop.test", ["shop.test"]);
const names = r.tech.map(t => t.name);
for (const n of ["WordPress", "WooCommerce", "jQuery", "Stripe", "Google Analytics", "Apache", "PHP", "Contact Form 7"]) assert.ok(names.includes(n), "missing tech " + n);
assert.equal(r.tech.find(t => t.name === "WordPress").version, "6.1.1");
const titles = r.findings.map(f => f.title).join("\n");
for (const t of ["WordPress 6.1.1 is out of date", "Contact Form 7 plugin 5.6 is out of date", "jQuery 3.4.1", "PHP 7.4.3 no longer gets security fixes",
  "Usernames are publicly listed", "XML-RPC is enabled", "HTTP doesn't redirect to HTTPS", "No DMARC policy", "Server software versions are advertised", "No HSTS header"])
  assert.ok(titles.includes(t), "missing finding " + t);
assert.ok(!titles.includes("WooCommerce plugin"), "current plugin flagged as outdated");
assert.ok(!titles.includes("No SPF record"), "SPF present but flagged");
assert.equal(r.findings[0].sev, "high", "findings not sorted by severity");
assert.ok(r.findings.every(f => ["website", "software", "logins", "email", "server"].includes(f.area)), "finding without a map area");
assert.ok(r.score < 40 && r.grade === "F", "score " + r.score);
const verifiedRequestCount = requested.length;
assert.ok(verifiedRequestCount <= 50, "over the free-plan subrequest budget: " + requested.length);
assert.ok(requested.every(([, ua]) => ua?.startsWith("GhostOpSiteCheck/")), "requests must identify the scanner");

// Bot-protection page is reported, not scanned.
routes["https://guarded.test/"] = [403, "<title>Just a moment...</title>", {"cf-mitigated": "challenge"}];
assert.match((await scan("guarded.test")).error, /bot protection/);

// HTTP handler: bad input, CORS for the allowed site.
const env = {ALLOWED_ORIGINS: "https://security.ghostop.ai"};
let res = await worker.fetch(new Request("https://w.test/scan?url=localhost"), env, {});
assert.equal(res.status, 400);
res = await worker.fetch(new Request("https://w.test/scan?url=shop.test", {headers: {origin: "https://security.ghostop.ai"}}), env, {waitUntil() {}});
assert.equal(res.status, 200);
assert.equal(res.headers.get("access-control-allow-origin"), "https://security.ghostop.ai");
// The public handler uses only homepage, email DNS and the public breach catalogue, even when a caller claims verification.
const publicResult = await res.json();
assert.equal(publicResult.scope, "public");
assert.ok(publicResult.tech.some(t => t.name === "WordPress"));
assert.ok(publicResult.tech.every(t => t.version === null));
requested.length = 0;
await worker.fetch(new Request("https://w.test/scan?url=shop.test&verified=true"), env, {});
const publicRequestCount = requested.length;
assert.ok(requested.every(([url]) => ["https://shop.test/", "http://shop.test/"].includes(url)
  || url === catalogue || url.startsWith("https://cloudflare-dns.com/dns-query?")));
assert.deepEqual(publicResult.breachHistory, {domain: "shop.test", status: "checked", incidents: [{title: "Shop", date: "2024-01-15"}]});
routes[catalogue] = [429, "rate limit"];
const unavailable = await scan("shop.test");
assert.equal(unavailable.breachHistory.status, "unavailable");
assert.equal(unavailable.score, publicResult.score);
routes[catalogue] = [200, []];
routes["https://shop.test/"][2]["strict-transport-security"] = "max-age=0; includeSubDomains";
const noIncidents = await scan("shop.test");
assert.equal(noIncidents.breachHistory.status, "checked");
assert.equal(noIncidents.breachHistory.incidents.length, 0);
assert.ok(noIncidents.findings.some(f => f.title === "HSTS is disabled"));
routes["https://redirect.test/"] = [302, "", {location: "https://shop.test/"}];
assert.ok((await scan("redirect.test", ["redirect.test"])).error);
routes["https://www.shop.test/"] = [301, "", {location: "https://shop.test/"}];
assert.equal((await scan("www.shop.test", ["www.shop.test"])).scope, "public");
assert.equal((await scan("www.shop.test", ["www.shop.test", "shop.test"])).scope, "verified");
// Private imports describe only the supplied evidence for this hostname.
const evidence = input => readOwnerEvidence(JSON.stringify(input), "shop.test");
const rule = (expression, action = "block") => ({expression, action});
const rules = evidence({result: {kind: "zone", phase: "http_request_firewall_custom", rules: [
  rule('(ip.src.country in {"CN" "RU"})'), rule('ip.src.country eq "RU"', "managed_challenge"),
  rule('not (ip.src.country eq "US")'), {...rule('ip.src.country eq "CA"'), enabled: false}
]}});
assert.ok(rules.lines.some(line => line.includes("China (CN): block rule")));
assert.ok(rules.lines.some(line => line.includes("Russia (RU): block and challenge")));
assert.ok(rules.lines.some(line => line.includes("1 country-based rule")));
assert.ok(!rules.lines.some(line => line.includes("(US)") || line.includes("(CA)")));
const log = {ClientRequestHost: "shop.test", ClientCountry: "CN", EdgeResponseStatus: 403, SecurityAction: "block"};
const ndjson = [log, {...log, SecurityAction: "managedChallenge"}, {...log, SecurityAction: "", EdgeResponseStatus: 200},
  {...log, ClientRequestHost: "www.shop.test"}].map(row => JSON.stringify(row)).join("\n");
const traffic = readOwnerEvidence(ndjson, "shop.test");
assert.match(traffic.lines[0], /1 blocked, 1 challenged, 1 HTTP 2xx/);
assert.match(traffic.lines[1], /no requests/);
assert.throws(() => readOwnerEvidence(ndjson, "other.test"), /No country traffic/);
const entry = (path, response) => ({request: {method: "GET", url: "https://shop.test" + path}, response});
const har = evidence({log: {entries: [
  entry("/wp-admin/", {status: 302, headers: [null, {name: "Location", value: "/wp-login.php"}]}),
  entry("/wp-admin/", {status: 200, content: {text: "Plain page"}}),
  entry("/wp-admin/", {status: 200, content: {text: '<div id="wpbody-content"><div id="adminmenu"></div></div>'}}),
  entry("/wp-login.php", {status: 200, content: {text: '<form id="loginform"></form>'}})
]}});
for (const outcome of ["redirected to WordPress sign-in", "inconclusive", "dashboard interface displayed", "sign-in form displayed"])
  assert.ok(har.lines.some(line => line.includes(outcome)));
const privateSummary = await breachSummary("shop.test", "dummy", async (url, init) => {
  assert.equal(url, "https://haveibeenpwned.com/api/v3/breacheddomain/shop.test");
  assert.equal(init.redirect, "error");
  return Response.json({"example-user": ["A", "B"], "another-user": ["B"]});
});
assert.equal(privateSummary.affectedAddresses, 2);
assert.equal(privateSummary.breachCount, 2);
assert.ok(!JSON.stringify(privateSummary).includes("example-user"));
assert.equal(evidence(privateSummary).kind, "staff");
assert.throws(() => readOwnerEvidence(JSON.stringify(privateSummary), "other.test"), /must match/);
assert.equal((await breachSummary("shop.test", "dummy", async () => new Response(null, {status: 404}))).affectedAddresses, 0);
await assert.rejects(breachSummary("shop.test", "dummy", async () => new Response(null, {status: 403})), /HTTP 403/);
if (process.env.OUT) (await import("node:fs")).writeFileSync(process.env.OUT, JSON.stringify(r));
console.log(`PASS · ${r.tech.length} technologies, ${r.findings.length} findings, score ${r.score} (${r.grade}), ${verifiedRequestCount} verified requests, ${publicRequestCount} public requests`);
