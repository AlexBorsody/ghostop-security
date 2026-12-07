// GhostOp free website check (Cloudflare Worker).
// Passive by design: it requests only what any visitor's browser can load (the homepage, public
// WordPress readme/API endpoints) plus public DNS. No logins, no exploit payloads, no hidden-file guessing.
// GET /scan?url=example.com -> JSON {host, score, grade, tech[], findings[]}.

const UA = "GhostOpSiteCheck/1.0 (+https://security.ghostop.ai/#site-check)";
const TIMEOUT = 8000, MAX_HTML = 600000, MAX_PLUGINS = 8;

// Tech fingerprints: [name, category, regex tested against "headers\n\nhtml"]. Group 1, if any, is the version.
const RULES = [
  ["WordPress", "CMS", /<meta name="generator" content="WordPress ([\d.]+)|\/wp-(?:content|includes)\//i],
  ["Shopify", "Ecommerce", /cdn\.shopify\.com|^x-shopid:/im],
  ["WooCommerce", "Ecommerce", /\/plugins\/woocommerce\/|woocommerce-no-js/i],
  ["BigCommerce", "Ecommerce", /cdn\d*\.bigcommerce\.com/i],
  ["Magento", "Ecommerce", /Mage\.Cookies|\/static\/version\d+\/frontend\//i],
  ["Squarespace", "Website builder", /static1\.squarespace\.com/i],
  ["Wix", "Website builder", /static\.wixstatic\.com|^x-wix-request-id:/im],
  ["Webflow", "Website builder", /data-wf-page|website-files\.com/i],
  ["GoDaddy Website Builder", "Website builder", /img1\.wsimg\.com/i],
  ["Drupal", "CMS", /^x-generator: Drupal (\d+)|drupal-settings-json|\/sites\/default\/files\//im],
  ["Joomla", "CMS", /<meta name="generator" content="Joomla/i],
  ["Ghost", "CMS", /<meta name="generator" content="Ghost ([\d.]+)/i],
  ["HubSpot CMS", "CMS", /^x-hs-hub-id:/im],
  ["Elementor", "Page builder", /elementor-(?:kit|widget|element)/i],
  ["Divi", "Page builder", /et_pb_|\/themes\/Divi\//],
  ["WPBakery", "Page builder", /js_composer|vc_row/i],
  ["Yoast SEO", "SEO", /yoast-schema-graph|Yoast SEO plugin/i],
  ["jQuery", "JavaScript library", /jquery(?:\.min)?\.js\?ver=([\d.]+)|jquery[-.]([\d.]+)(?:\.min)?\.js|jquery\/([\d.]+)\/jquery/i],
  ["Bootstrap", "JavaScript library", /bootstrap(?:\.bundle)?(?:\.min)?\.(?:css|js)|bootstrap\/([\d.]+)\//i],
  ["React", "JavaScript framework", /data-reactroot|react-dom(?:\.production)?(?:\.min)?\.js/i],
  ["Next.js", "JavaScript framework", /__NEXT_DATA__|\/_next\/static\//],
  ["Nuxt", "JavaScript framework", /__NUXT__|\/_nuxt\//],
  ["Angular", "JavaScript framework", /ng-version="([\d.]+)"/],
  ["Gatsby", "JavaScript framework", /___gatsby/],
  ["Google Analytics", "Analytics", /googletagmanager\.com\/gtag\/js|google-analytics\.com\/(?:analytics|ga)\.js/i],
  ["Google Tag Manager", "Analytics", /googletagmanager\.com\/gtm\.js/i],
  ["Meta Pixel", "Marketing", /connect\.facebook\.net\/[^"']+\/fbevents\.js/i],
  ["HubSpot", "Marketing", /js\.hs-scripts\.com|js\.hsforms\.net/i],
  ["Hotjar", "Analytics", /static\.hotjar\.com/i],
  ["Mailchimp", "Marketing", /chimpstatic\.com|list-manage\.com/i],
  ["Klaviyo", "Marketing", /static\.klaviyo\.com/i],
  ["Stripe", "Payments", /js\.stripe\.com/i],
  ["PayPal", "Payments", /paypal\.com\/sdk|paypalobjects\.com/i],
  ["Square", "Payments", /squarecdn\.com|squareup\.com/i],
  ["Calendly", "Booking", /calendly\.com/i],
  ["Acuity Scheduling", "Booking", /acuityscheduling\.com/i],
  ["Google reCAPTCHA", "Security", /google\.com\/recaptcha|recaptcha\/api\.js/i],
  ["Cloudflare", "CDN & security", /^cf-ray:/im],
  ["Sucuri", "CDN & security", /^x-sucuri-id:/im],
  ["Nginx", "Web server", /^server: nginx(?:\/([\d.]+))?/im],
  ["Apache", "Web server", /^server: apache(?:\/([\d.]+))?/im],
  ["Microsoft IIS", "Web server", /^server: microsoft-iis(?:\/([\d.]+))?/im],
  ["LiteSpeed", "Web server", /^server: litespeed/im],
  ["PHP", "Language", /^x-powered-by: php\/([\d.]+)/im],
  ["ASP.NET", "Language", /^x-aspnet-version: ([\d.]+)|^x-powered-by: asp\.net/im],
  ["Express", "Language", /^x-powered-by: express/im],
  ["WP Engine", "Hosting", /^x-powered-by: wp engine|wpengine/im],
  ["Kinsta", "Hosting", /^x-kinsta-cache:/im],
  ["Vercel", "Hosting", /^x-vercel-id:/im],
  ["Netlify", "Hosting", /^x-nf-request-id:|^server: netlify/im],
  ["GitHub Pages", "Hosting", /^server: github\.com/im]
];

const get = (url, init = {}) => fetch(url, {redirect: "manual", ...init, headers: {"user-agent": UA, ...init.headers}, signal: AbortSignal.timeout(TIMEOUT)});
const json = async url => { try { const r = await get(url); return r.ok ? await r.json() : null; } catch { return null; } };
const text = async url => { try { const r = await get(url); return r.ok ? (await r.text()).slice(0, 50000) : null; } catch { return null; } };
// Numeric version compare: -1, 0, 1.
function cmp(a, b) {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); }
  return 0;
}
// Accept "example.com", "https://example.com/page"; refuse IPs, localhost and odd ports.
export function target(raw) {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw.trim() : "https://" + raw.trim());
    const h = u.hostname.toLowerCase().replace(/\.$/, "");
    if (u.username || u.password || u.port || !h.includes(".") || /^[\d.]+$|:|localhost$|\.(local|internal|lan|home|arpa)$/.test(h)) return null;
    return h;
  } catch { return null; }
}

// TXT records over DNS-over-HTTPS; long records arrive as quoted chunks, so join them.
async function dnsTxt(name) {
  try {
    const r = await get(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`, {headers: {accept: "application/dns-json"}});
    return ((await r.json()).Answer || []).map(a => a.data.replace(/^"|"$/g, "").replace(/" "/g, ""));
  } catch { return []; }
}

// Follow ordinary HTTPS homepage redirects and keep every hop on the submitted site.
async function homepage(host) {
  let url = new URL("https://" + host + "/");
  for (let hop = 0; hop <= 5; hop++) {
    const response = await get(url.href);
    if (![301, 302, 303, 307, 308].includes(response.status)) return {response, host: url.hostname};
    const location = response.headers.get("location");
    if (!location) break;
    url = new URL(location, url);
    const nextHost = target(url.href);
    if (url.protocol !== "https:" || !nextHost || nextHost.replace(/^www\./, "") !== host.replace(/^www\./, "")) break;
  }
  throw new Error("Homepage redirect leaves site or exceeds limit");
}

// Public catalogue records describe the breached service. They do not identify staff accounts.
async function publicBreachHistory(domain) {
  const records = await json("https://haveibeenpwned.com/api/v3/breaches?domain=" + encodeURIComponent(domain));
  if (!Array.isArray(records)) return {domain, status: "unavailable", incidents: []};
  const incidents = records.filter(b => b?.IsVerified === true && !b.IsFabricated && !b.IsRetired && !b.IsSpamList &&
    !b.IsMalware && typeof b.Domain === "string" && b.Domain.toLowerCase() === domain &&
    typeof b.Title === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.BreachDate))
    .map(b => ({title: b.Title, date: b.BreachDate})).sort((a, b) => b.date.localeCompare(a.date));
  return {domain, status: "checked", incidents};
}

export async function scan(host, verifiedHosts = []) {
  const findings = [], tech = [];
  // area = which system on the report map the finding belongs to (website, software, logins, email, server).
  const add = (sev, area, title, detail, fix) => findings.push({sev, area, title, detail, fix});

  // 1. Homepage over HTTPS, and whether plain HTTP redirects to it.
  let res, finalHost, html = "";
  try {
    ({response: res, host: finalHost} = await homepage(host));
    html = (await res.text()).slice(0, MAX_HTML);
  }
  catch { return {host, error: "We couldn't load https://" + host + ". Check the address, or the site may not support HTTPS."}; }
  if ((res.status === 403 || res.status === 503 || res.status === 429) && (res.headers.get("cf-mitigated") === "challenge" || /just a moment|attention required|captcha|access denied/i.test(html)))
    return {host, error: host + " blocks automated checks (bot protection), so a free scan can't see it. A full assessment works with the owner's approval."};
  if (res.status >= 400) return {host, error: "https://" + host + " answered with an error (" + res.status + "), so there was nothing to scan."};
  // Only exact hosts enrolled by the operator may receive the additional WordPress requests.
  const verified = verifiedHosts.includes(host) && verifiedHosts.includes(finalHost);
  try {
    const plain = await get("http://" + host + "/", {redirect: "manual"});
    if (!(plain.status >= 300 && plain.status < 400 && /^https:/i.test(plain.headers.get("location") || "")))
      add("medium", "website", "HTTP doesn't redirect to HTTPS", "Visitors who type the address without https can land on an unencrypted page.", "Redirect all http:// requests to https:// at the host or CDN.");
  } catch {}

  // 2. Fingerprint the stack from headers + HTML.
  const headerText = [...res.headers].map(([k, v]) => k + ": " + v).join("\n");
  const blob = headerText + "\n\n" + html;
  for (const [name, category, re] of RULES) {
    const m = blob.match(re);
    if (m) tech.push({name, category, version: verified ? m.slice(1).find(Boolean) || null : null});
  }
  const has = name => tech.find(t => t.name === name);

  // 3. WordPress: core and plugin versions against WordPress.org, plus two common exposures.
  const wp = has("WordPress");
  if (wp && verified) {
    // Version: generator tag, else the ?ver= on core wp-includes assets.
    wp.version ||= html.match(/content="WordPress ([\d.]+)/i)?.[1] || html.match(/\/wp-includes\/[^"']*\?ver=(\d+\.\d+(?:\.\d+)?)/)?.[1] || null;
    const core = await json("https://api.wordpress.org/core/version-check/1.7/");
    const latest = core?.offers?.[0]?.version;
    if (wp.version && latest && cmp(wp.version, latest) < 0) {
      wp.latest = latest;
      // Older branches still get security backports, so only call it high when 3+ major releases behind (about a year).
      const major = v => { const [a, b = 0] = v.split(".").map(Number); return a * 10 + b; };
      const behind = major(latest) - major(wp.version);
      add(behind >= 3 ? "high" : "medium", "software", `WordPress ${wp.version} is out of date`, `The latest release is ${latest}${behind ? `, ${behind} major release${behind > 1 ? "s" : ""} ahead` : ""}. Older versions miss fixes and new protections.`, "Back up the site, then update WordPress core from the dashboard.");
    } else if (!wp.version && latest) add("info", "software", "WordPress version hidden", "The site doesn't advertise its WordPress version, which is good practice.", "Keep core updated; hiding the version is not a substitute.");
    const slugs = [...new Set([...html.matchAll(/\/wp-content\/plugins\/([a-z0-9-]+)\//g)].map(m => m[1]))].slice(0, MAX_PLUGINS);
    await Promise.all(slugs.map(async slug => {
      const [readme, info] = await Promise.all([
        text(`https://${finalHost}/wp-content/plugins/${slug}/readme.txt`),
        json(`https://api.wordpress.org/plugins/info/1.2/?action=plugin_information&request[slug]=${slug}&request[fields][sections]=0`)
      ]);
      const version = readme?.match(/^stable tag:\s*([\d.]+)/im)?.[1] || null;
      // WordPress.org names are marketing titles with entities ("Foo &#8211; Bar for WordPress"): decode, keep the part before the dash.
      const name = info?.name ? info.name.replace(/&amp;/g, "&").replace(/&#8211;|&#8212;/g, " – ").replace(/<[^>]+>|&[a-z#0-9]+;/g, "").split(/ [–|:-] /)[0].trim().replace(/^(.{36}\S*)\s.+$/, "$1…")
        : slug.replace(/-/g, " ").replace(/^./, c => c.toUpperCase());
      // Merge with a page-level detection of the same product (e.g. WooCommerce) instead of listing it twice.
      const plugin = Object.assign(has(name) || tech[tech.push({name, category: "WordPress plugin"}) - 1], {version, latest: info?.version || null});
      if (version && plugin.latest && cmp(version, plugin.latest) < 0)
        add("medium", "software", `${plugin.name} plugin ${version} is out of date`, `The latest release is ${plugin.latest}. Outdated plugins are the most common way WordPress sites get hacked.`, "Update the plugin after a backup; remove it if it's no longer used.");
    }));
    const users = await json(`https://${finalHost}/wp-json/wp/v2/users`);
    if (Array.isArray(users) && users.length)
      add("medium", "logins", "Usernames are publicly listed", `The WordPress REST API lists ${users.length} account name${users.length > 1 ? "s" : ""}, which gives password-guessing attacks a head start.`, "Restrict the users endpoint to logged-in users, and enforce MFA on admin accounts.");
    try {
      const r = await get(`https://${finalHost}/xmlrpc.php`);
      if (r.status === 405 || /XML-RPC server accepts POST/i.test(await r.text()))
        add("low", "logins", "XML-RPC is enabled", "xmlrpc.php accepts requests; attackers use it for password guessing at scale.", "Disable XML-RPC unless the Jetpack app or a remote publisher needs it.");
    } catch {}
  }

  // 4. Libraries and server software with known end-of-life or vulnerable versions.
  const jq = has("jQuery");
  if (jq?.version && cmp(jq.version, "3.5.0") < 0)
    add("medium", "software", `jQuery ${jq.version} has known XSS vulnerabilities`, "Versions before 3.5.0 are affected by CVE-2020-11022 and CVE-2020-11023.", "Update jQuery to the current 3.x release, or update the theme/plugins that bundle it.");
  const php = has("PHP");
  if (php?.version) {
    const cycles = await json("https://endoflife.date/api/php.json");
    const cycle = cycles?.find(c => php.version.startsWith(c.cycle + "."));
    if (cycle && cycle.eol && new Date(cycle.eol) < new Date())
      add("high", "server", `PHP ${php.version} no longer gets security fixes`, `PHP ${cycle.cycle} reached end of life on ${cycle.eol}.`, "Ask the host to move the site to a supported PHP version, after testing on staging.");
  }
  const leaky = tech.filter(t => ["Web server", "Language"].includes(t.category) && t.version);
  if (leaky.length)
    add("low", "server", "Server software versions are advertised", leaky.map(t => t.name + " " + t.version).join(", ") + " is visible in response headers.", "Hide version numbers in the server and PHP configuration.");

  // 5. Browser security headers.
  const hdr = n => res.headers.get(n);
  if (!hdr("strict-transport-security")) add("low", "website", "No HSTS header", "Browsers aren't told to always use HTTPS for this site.", "Add Strict-Transport-Security: max-age=31536000; includeSubDomains.");
  else if (/(?:^|;)\s*max-age\s*=\s*"?0+"?\s*(?:;|$)/i.test(hdr("strict-transport-security")))
    add("low", "website", "HSTS is disabled", "The HTTPS response sets max-age to zero, which clears this site's HSTS policy.", "After confirming HTTPS works, configure a positive HSTS max-age.");
  if (!hdr("content-security-policy")) add("low", "website", "No Content Security Policy", "A CSP limits what an injected script can do, such as card skimming.", "Start with a report-only CSP, review reports, then enforce it.");
  if (!hdr("x-frame-options") && !/frame-ancestors/i.test(hdr("content-security-policy") || "")) add("low", "website", "Pages can be framed by other sites", "Without frame protection, the site can be embedded for clickjacking.", "Add X-Frame-Options: SAMEORIGIN or a CSP frame-ancestors rule.");
  if (!hdr("x-content-type-options")) add("low", "website", "No X-Content-Type-Options header", "Browsers may guess file types, which can turn uploads into scripts.", "Add X-Content-Type-Options: nosniff.");

  // 6. Email spoofing protection for the domain.
  const domain = finalHost.replace(/^www\./, "");
  const [txt, dmarcRecords, breachHistory] = await Promise.all([
    dnsTxt(domain), dnsTxt("_dmarc." + domain), publicBreachHistory(domain)
  ]);
  const dmarc = dmarcRecords.find(t => /^v=DMARC1/i.test(t));
  if (!txt.some(t => /^v=spf1/i.test(t))) add("medium", "email", "No SPF record", "Nothing tells mail servers which services may send email as " + domain + ".", "Publish an SPF record listing your email providers. If the domain never sends email, publish v=spf1 -all.");
  if (!dmarc) add("medium", "email", "No DMARC policy", "Anyone can send email that appears to come from " + domain + ", a common invoice-fraud trick.", "Publish a DMARC record, start with p=none and reports, then move to quarantine.");
  else if (/p=none/i.test(dmarc)) add("low", "email", "DMARC is in monitor-only mode", "Spoofed email is reported but still delivered.", "Review DMARC reports, then move the policy to quarantine or reject.");

  const weight = {high: 15, medium: 7, low: 2, info: 0};
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + weight[f.sev], 0));
  const grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 65 ? "C" : score >= 50 ? "D" : "F";
  const order = ["high", "medium", "low", "info"];
  findings.sort((a, b) => order.indexOf(a.sev) - order.indexOf(b.sev));
  return {host: finalHost, breachHistory, scope: verified ? "verified" : "public", scannedAt: new Date().toISOString(), score, grade, tech, findings};
}

export default {
  async fetch(request, env, ctx) {
    const origins = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim());
    const origin = request.headers.get("origin");
    const cors = {"access-control-allow-origin": origins.includes(origin) ? origin : origins[0] || "*", "vary": "origin", "content-type": "application/json"};
    const reply = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {status, headers: {...cors, ...extra}});
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, {headers: {...cors, "access-control-allow-methods": "GET"}});
    if (url.pathname !== "/scan") return reply({error: "Not found"}, 404);
    const host = target(url.searchParams.get("url") || "");
    if (!host) return reply({error: "Enter a public website address, like yourbusiness.com."}, 400);
    // Optional rate limit (Workers Rate Limiting binding named LIMITER in wrangler.toml).
    if (env.LIMITER) {
      const {success} = await env.LIMITER.limit({key: request.headers.get("cf-connecting-ip") || "anon"});
      if (!success) return reply({error: "Too many scans from your network. Try again in a minute."}, 429);
    }
    // Cache each host's result for an hour so repeat scans don't hit the site again.
    const verifiedHosts = (env.VERIFIED_HOSTS || "").split(",").map(h => h.trim().toLowerCase()).filter(Boolean);
    // A configuration change must not serve a report cached under the previous verification scope.
    const cache = globalThis.caches?.default;
    const key = new Request("https://cache.local/v3/" + host + "?enrolled=" + encodeURIComponent(verifiedHosts.join(",")));
    const hit = cache && await cache.match(key);
    if (hit) return reply(await hit.json());
    const result = await scan(host, verifiedHosts);
    if (cache && !result.error) {
      const ttl = result.breachHistory.status === "checked" ? 3600 : 60;
      ctx.waitUntil(cache.put(key, new Response(JSON.stringify(result), {headers: {"cache-control": "max-age=" + ttl}})));
    }
    return reply(result, result.error ? 502 : 200);
  }
};
