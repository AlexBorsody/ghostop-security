# GhostOp Security

Preventative cybersecurity for small and midsize businesses and MSPs. The homepage describes the service in three steps. Discover, remediate and verify. The embedded console uses fictional records.

## Security workspace beta

[Open the browser workspace](https://security.ghostop.ai/workspace/). Add a finding or transfer an authorized website check. Assign an owner, document verification and choose a next review date. Filter the queue to see overdue, due today, upcoming and unscheduled items. Dates are local. The queue does not send reminders.

Save a JSON project before leaving the tab. Reopen it to continue. Export a text report for review. Both files are unencrypted. Use sanitized records only. Earlier projects without dates appear as unscheduled.

To check the workflow, add a fictional finding. Choose **In 30 days** and confirm it appears under Upcoming. Mark it verified with an owner and note, save and reopen the project, then check that the report includes both dates.

**Production** [security.ghostop.ai](https://security.ghostop.ai/) · **Parent studio** [ghostop.ai](https://ghostop.ai/)

## Architecture

GitHub Pages serves the root of `main` as static files. The page uses semantic HTML, a responsive stylesheet and native JavaScript modules. Platform marks are local. There is no application server, database, telemetry, build step, paid service or external runtime dependency.

| Path | Responsibility |
| --- | --- |
| `index.html` | Sales content, About section, speaking photos and LinkedIn link, service workflow, readiness descriptions and embedded console |
| `assets/site.css` | Layout, brand, responsive navigation, mobile finding cards and keyboard focus |
| `assets/samples.js` | Fictional business profiles, stable finding IDs, owner actions, inventories and observed controls |
| `assets/console.js` | View selection, scoring, remediation state, scan simulation and text report download |
| `assets/shield.svg`, `assets/logos/` | Site identity and local reference marks |
| `assets/photos/` | Local WebP business photography and two founder-supplied conference photos |
| `build_blog.py`, `blog/`, `feed.xml`, `sitemap.xml`, `robots.txt` | Blog sources and generated output; see Blog below |
| `CNAME`, `.nojekyll` | Custom domain and plain static publishing |
| `tests/responsive.html`, `tests/responsive.js` | Dependency-free browser regression suite |

The original homepage and console were imported from [Ghostops-site/security/index.html](https://github.com/AlexBorsody/Ghostops-site/blob/main/security/index.html). [Import commit](https://github.com/AlexBorsody/ghostop-security/commit/81bb51f8884c6645bd29e0c26fed57267b80c2dd) preserves that version for comparison.

### Demo behavior

- Select Harbor Retail, Bay Imaging or Coastal Studio. Every profile has its own inventory, business context, findings and evidence.
- The exposure score starts at 100. Each unresolved high-priority finding deducts eight points. Each unresolved medium-priority finding deducts four. The minimum is zero. This illustrative score is not a risk measurement or compliance result.
- Marking a finding fixed or reopening it updates the posture score, map, priority list and next exported report. Evidence tables preserve the fictional baseline observed at assessment time.
- A scan simulates an inventory and control review in the selected profile. It records a timestamp and open count in that profile even if the user switches businesses while it runs. It makes no outbound requests.
- Export produces a local UTF-8 executive report with business impact, score, status, next decisions, owners and supporting evidence. Browser memory holds all session state. Reloading resets the demo.

## Local development and browser checks

Run `python3 -m http.server 8000` at the repository root. Open `http://localhost:8000/`. HTTP serves the ES modules with normal browser origin behavior.

Open `/tests/responsive.html` on the same server and choose **Run checks**. The suite drives the actual homepage in 1440, 768, 390 and 320 CSS-pixel viewports. It checks profile data, the overview and all seven areas on the business map, state transitions, scan isolation, downloaded report contents, local logo loading, anchor destinations and page overflow. To check the native download prompt, export from the homepage itself. For a release, repeat the suite on the production domain and open the homepage directly over HTTPS.

The **Browser checks** workflow also runs this suite in headless Chrome on a standard public GitHub runner when frontend files change. It serves the checkout on loopback and has read-only repository permissions. For the same check locally, install matching Chrome and ChromeDriver and run `python3 tests/check.py`.

When extending the console, add fictional fixtures to `samples.js`, keep finding IDs stable within each profile and update the relevant score assertions. Keep marketing copy, simulated observations and current product capability distinct. Avoid adding credentials, intake fields for sensitive data or network scanning to this public demo. Assessment and contact links open an email draft addressed to `leads@ghostop.ai`. The contact section displays the address for visitors using webmail.

## Deployment

1. In **AlexBorsody/ghostop-security → Settings → Pages**, choose **Deploy from a branch**, **main**, **/ (root)** and save.
2. Set **Custom domain** to `security.ghostop.ai`. GitHub creates or updates the root `CNAME` file. Keep the file on `main`.
3. After GitHub has accepted the custom domain, open GoDaddy DNS for `ghostop.ai`. Check every record with the exact name `security`. If the expected CNAME already exists, leave it in place. If a conflicting entry exists, resolve ownership before editing it. For a new entry, add **CNAME** · **security** · **alexborsody.github.io** with the default TTL. No apex, wildcard, mail, leads or other records are involved.
4. Verify the public record with `dig +short security.ghostop.ai CNAME`. The expected answer is `alexborsody.github.io.`. Check **Actions → pages build and deployment** for the release commit.
5. After GitHub issues the certificate, select **Enforce HTTPS** in Pages settings. Open the production URL in a fresh browser session. Verify the expected title, CSS, logos and interactive console. Check that HTTP redirects to HTTPS with `curl -IL http://security.ghostop.ai/`.
6. Subsequent commits to `main` republish the site. To roll back a content change, revert the relevant commit on `main`, preserve `CNAME` and verify the resulting Pages build.

[GitHub Pages custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) · [GitHub Pages HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https)

## Reference material and assets

Platform descriptions use vendor names for identification. Most SVG marks come from [Simple Icons](https://github.com/simple-icons/simple-icons), including the AWS mark from v10. The Azure mark comes from [Devicon](https://github.com/devicons/devicon) under the [included MIT license](assets/logos/DEVICON-LICENSE.txt). The Authorize.net mark comes from [Payment Icons](https://github.com/activemerchant/payment_icons) under its [included license](assets/logos/PAYMENT-ICONS-LICENSE.txt). Brand marks remain their respective owners’ trademarks.

[Stripe card-testing prevention](https://docs.stripe.com/disputes/prevention/card-testing) · [HHS HIPAA Security Rule](https://www.hhs.gov/hipaa/for-professionals/security/index.html) · [PCI Security Standards Council](https://www.pcisecuritystandards.org/standards/pci-dss/)

## Photography and AI tool marks

The hero and coverage images are locally hosted WebP derivatives under the [Pexels license](https://www.pexels.com/license/). Source photographs: [café register](https://www.pexels.com/photo/woman-working-at-cash-register-13736388/), [card terminal](https://www.pexels.com/photo/close-up-of-a-barista-putting-a-card-to-a-payment-terminal-5242829/), [clinical imaging](https://www.pexels.com/photo/magnetic-resonance-imaging-machine-13176358/) and [network patch panel](https://www.pexels.com/photo/cables-plugged-into-patch-panel-5073493/). The ChatGPT, Claude and Microsoft Copilot reference marks are from [Lobe Icons](https://github.com/lobehub/lobe-icons), with its [MIT license](assets/logos/LOBE-ICONS-LICENSE.txt).

### Visual update

The interface uses a navy, slate and cool-white palette, inline decorative SVG icons, a light assessment workspace, and distinct severity colors. Founder photographs remain in place without a visible caption. Demo data, scoring and workflow behavior are unchanged.

### Competitive design references (December 5, 2026)

Guardz (security-control overview and per-client triage), Aikido (searchable issue queue and remediation details), Coro (modular product framing), Defendify (assessment, education and monitoring service groups), Huntress (business outcomes and human support). Original implementation; no competitor artwork, claims or customer logos reused. See https://guardz.com/ , https://www.aikido.dev/ , https://www.coro.net/ , https://www.defendify.com/layered-security/ and https://www.huntress.com/ . All counts are computed from existing fictional fixtures; filters and control tiles are local only.

The current competitive reference list and Alex’s priorities are in the private operations repository at `research/ghostop-security-benchmarks.md`. The public [sample assessment](https://security.ghostop.ai/sample-assessment/) shows a fictional access decision and how to verify it. Each console finding and exported report includes its own verification step. See [Trail of Bits’ report anatomy](https://trailofbits.com/anatomy-of-a-report/) and [ConductorOne’s access review guide](https://info.conductorone.com/hubfs/User-access-review-template-guide.pdf).

### AI security and use cases

The AI section uses risk and outcome framing inspired by Zenity (https://zenity.io/platform) and Guardz (https://guardz.com/). The case studies are expressly fictional, with proposed approaches and target outcomes rather than fabricated client results. Retail, healthcare and web-security case buttons select the corresponding existing demo profile. No new live security integrations were added.

### Competitor-informed service catalog

Guardz https://guardz.com/platform/ (connected controls); Coro https://www.coro.net/platform (modular coverage); Aikido https://www.aikido.dev/ (finding-to-fix workflow); Huntress https://www.huntress.com/pricing (human expertise and scope); Action1 https://www.action1.com/vulnerability-management/ (patch verification); Zenity https://zenity.io/platform (agent governance). Original copy, not competitor claims or results. Nine module buttons open existing simulated views. No backend added.

The homepage pairs an original cutaway illustration with nine service pictograms. The mobile tab bar links to the scan, blind spots, console and contact from the homepage, notes and printable sample. Homepage markup supplies the blog navigation via the existing builder. Small-screen checks cover the tab destinations and all nine service graphics.

### Responsive navigation

Below 1101 CSS pixels the main menu uses an animated hamburger disclosure, closes on link selection, outside click or Escape, and honors reduced-motion preferences. Desktop navigation is unchanged. Browser regression checks cover the disclosure state and horizontal overflow. The location tagline was removed from the hero.

### Blog (December 8, 2026)

Same setup as the Pro Booking Desk sites. Each post is `blog/<slug>/body.html`, starting with a comment header (`title:`, `description:`, `date: YYYY-MM-DD`, `category:`, and comma-separated `tags:`) followed by plain HTML with no `h1`. An optional `blog/<slug>/cover.png` (1200x630) is used for link previews. Run `python3 build_blog.py` at the repository root after adding or editing a post. It wraps each body in the homepage header and footer and rewrites `blog/<slug>/index.html`, `blog/index.html`, `feed.xml` (full-text RSS), `sitemap.xml` and `robots.txt`, with link-preview tags and BlogPosting JSON-LD. Never edit those generated files by hand; the next build overwrites them.

The builder is the one exception to "no build step": it runs before a commit, not on GitHub. The **IndexNow** workflow (`.github/workflows/indexnow.yml`) submits the blog URLs to Bing and other IndexNow search engines whenever `sitemap.xml` changes on `main`, using the key file `509870fb311c807d8824e8b6f26773ba.txt` at the site root. The homepage footer has a Blog link. The two posts first published by hand on December 8 were converted to `body.html` with their text unchanged. The builder updates category archives, RSS categories and article metadata from the same source fields.
