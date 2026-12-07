# Finish the free website check (handoff)

Repo: `AlexBorsody/ghostop-security` · Branch: `free-site-scanner` · PR: #2
Goal: deploy the scanner Worker to Cloudflare, point the homepage form at it, verify, merge after Alex approves.

Deployed Worker for PR #2: `https://ghostop-public-scanner.asborsody.workers.dev`. Its name is separate from the plain-report Worker.

## What's already built (don't rebuild)
- `scanner/worker.js`: Cloudflare Worker. `GET /scan?url=example.com` returns JSON `{host, score, grade, tech[], findings[]}`. Passive only.
- `scanner/wrangler.toml`: Worker name `ghostop-public-scanner`, `ALLOWED_ORIGINS=https://security.ghostop.ai`, per-IP rate limit binding `LIMITER`.
- `scanner/test.mjs` (offline test) and `scanner/smoke.mjs` (live test on real sites).
- `assets/scan.js` + `#site-check` section in `index.html`: the form and the map-style report.
- `.github/workflows/deploy-scanner.yml`: runs the test, then deploys when the repo has Cloudflare secrets. Runs on push to `main` or `free-site-scanner` when `scanner/**` changes.

## Step 1. Cloudflare token (Alex does this in the Cloudflare dashboard, works on a phone)
1. dash.cloudflare.com → person icon (top right) → Profile → API Tokens → Create Token → template **Edit Cloudflare Workers** → Use template.
2. Account Resources: Include → Alex's account. Zone Resources: All zones. Continue to summary → Create Token. Copy the token (shown once).
3. Account ID: ☰ menu → Workers & Pages → "Account details" box → copy Account ID.
4. If Workers & Pages asks to pick a `workers.dev` subdomain, pick one (for example `ghostop`). Deploys fail until this is set.

No domain is needed. Skip "Add a domain".

## Step 2. Deploy (pick A or B)
**A. GitHub Actions (no computer needed).**
- GitHub → repo → Settings → Secrets and variables → Actions → New repository secret:
  `CLOUDFLARE_API_TOKEN` = token, `CLOUDFLARE_ACCOUNT_ID` = account ID.
- Trigger a deploy: Actions tab → "Deploy scanner" → Run workflow (branch `free-site-scanner`), or push any small change under `scanner/` to the branch.
- Open the run log, step "Deploy to Cloudflare Workers". Copy the URL it prints: `https://ghostop-public-scanner.<subdomain>.workers.dev`.

**B. Shell with Node 22.**
```
cd scanner
export CLOUDFLARE_API_TOKEN=...  CLOUDFLARE_ACCOUNT_ID=...
node test.mjs
npx wrangler@4 deploy
```

**If the deploy fails:**
- Error about `ratelimits` / rate limiting: delete the `[[ratelimits]]` block in `scanner/wrangler.toml` and redeploy. The code works without it.
- Error about `workers.dev` subdomain: do Step 1.4, then redeploy.
- Auth error: the token needs the "Edit Cloudflare Workers" template, scoped to the right account.

## Step 3. Verify the Worker
Open in a browser: `https://ghostop-public-scanner.<subdomain>.workers.dev/scan?url=wordpress.org`
Expect JSON with `"grade"`, a `tech` list including WordPress, and `findings`. Also try `url=localhost` and expect a 400 error message.

## Step 4. Point the homepage form at it
In `index.html`, find `<form id="scanForm" class="scan-form" data-endpoint="">` and set
`data-endpoint="https://ghostop-public-scanner.<subdomain>.workers.dev"` (no trailing slash).
Bump the cache version on the `assets/scan.js?v=` tag in `index.html`. Commit to `free-site-scanner`.

## Step 5. Test before merging
- `node scanner/test.mjs` must print PASS.
- The homepage browser suite (`tests/responsive.html`, also run by the "Browser checks" workflow) must pass.
- Preview the branch (or the merged site) at `?scan=wordpress.org#site-check`: the report should draw on the map, spots should be tappable, "Copy report link" should work.
- If the browser console shows a CORS error, the page origin isn't in `ALLOWED_ORIGINS` in `scanner/wrangler.toml`. Add it (comma separated), redeploy.

## Step 6. Merge
Ask Alex before merging PR #2 (it changes the live homepage). After merging, open `https://security.ghostop.ai/?scan=wordpress.org` and confirm the report loads.

## Rules for this site
- No em dashes anywhere on the site.
- Don't change marketing copy or layout without asking Alex.
- Keep the scanner passive: no login attempts, exploit payloads, port scans or hidden-file guessing. Keep the "I own this website or have permission" checkbox.
- Less code is better. Leave a comment on each change.

## Also open (Alex's own sites, found by the scanner)
- ghostop.ai and probookingdesk.com don't force HTTPS: repo Settings → Pages → tick **Enforce HTTPS**.
- probookingdesk.com has no SPF record. If it never sends email, add DNS TXT `v=spf1 -all`; if it does, list the email provider.

## Later (version 2)
Known-vulnerability lookups per plugin version via the Wordfence Intelligence v3 feed (needs a free Wordfence.com API key). The feed is large: build a slim index in a scheduled GitHub Action, not per scan.

## Breach history and private owner checks

The public report looks up verified service breaches for the exact scanned hostname (ignoring a leading www) in the [Have I Been Pwned catalogue](https://haveibeenpwned.com/). Historical incidents do not affect the website grade. Staff accounts can be exposed in breaches of unrelated services.

Domain owners can verify their email domain in the [HIBP dashboard](https://haveibeenpwned.com/DomainSearch). To import a private employee exposure count, use a verified domain and an appropriately licensed HIBP API key in the local environment. For customer-domain monitoring, HIBP offers MSP access on Pro and Enterprise. Run this outside the site repository so customer reports are never accidentally published:

```sh
node /path/to/ghostop-security/scanner/breach-summary.mjs yourdomain.com > owner-summary.json
```

Set `HIBP_API_KEY` via your secret manager. The command writes totals only. The scanner's private review accepts the summary, a Cloudflare zone custom WAF ruleset export (phase `http_request_firewall_custom`), Cloudflare HTTP logs (fields `ClientRequestHost`, `ClientCountry`, `SecurityAction`, `EdgeResponseStatus`), or a sanitized HAR from a signed-out WordPress visit. Load one file at a time. Country-only rules are distinguished from compound rules; traffic counts show observed actions. A HAR can distinguish a sign-in redirect from a dashboard-shaped response, but its status alone cannot prove access. The browser keeps these imports in memory. The share URL only reruns the public scan.
