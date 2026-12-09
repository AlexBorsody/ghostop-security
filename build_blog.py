"""Blog builder (owner, 2026-12-08). Run from the repo root: python3 build_blog.py
Adapted from the Pro Booking Desk sites' build_blog.py; same inputs and outputs. Only the page wrapper differs,
because this homepage uses relative asset paths, in-page nav anchors and homepage-only scripts.
Each post lives in blog/<slug>/body.html and starts with a header comment:
<!--
title: Post title
description: One-sentence summary under 160 characters
date: YYYY-MM-DD
-->
For a copyable takeaway, add a figure.copy-note with a figcaption and a .copy-body (paragraphs or an ordered list).
The script wraps each body in this site's header and footer (taken from index.html), and rebuilds blog/<slug>/index.html,
blog/index.html, feed.xml (full-text RSS), sitemap.xml and robots.txt. It adds link-preview tags and BlogPosting JSON-LD.
An optional blog/<slug>/cover.png (1200x630) becomes the post's link-preview image."""
import html, json, pathlib, re, subprocess
from email.utils import format_datetime
from datetime import datetime, timezone

ROOT = pathlib.Path(".")
BASE = "https://" + (ROOT / "CNAME").read_text().strip()
SITE = "GhostOp Security"
MAIL = "mailto:leads@ghostop.ai?subject=GhostOp%20Security%20free%2015-minute%20check"
home = (ROOT / "index.html").read_text(encoding="utf-8")
top, rest = home.split('<main id="main">', 1)
bottom = rest.split("</main>", 1)[1]
# Make the homepage header and footer work one or two folders down: root-relative assets, nav anchors that point back
# to the homepage, and no homepage canonical, description or console/scanner scripts (those need homepage elements).
def rebase(s): return s.replace('="assets/', '="/assets/').replace('href="#', 'href="/#')
top = re.sub(r'\s*<(link rel="canonical"|meta name="description"|script type="module")[^>]*>(</script>)?', "", rebase(top))
top = top.replace('class="skip" href="/#main"', 'class="skip" href="#main"').replace('class="brand" href="/#main"', 'class="brand" href="/"')
bottom = rebase(bottom)
# Plain reading layout for posts. Scoped to .post so nothing on the homepage or in assets/site.css changes.
CSS = ("<style>.post{max-width:760px}.post h1{font-size:clamp(32px,4.4vw,48px);line-height:1.08;letter-spacing:-.03em}"
       ".post h2{font-size:clamp(22px,2.4vw,28px);letter-spacing:-.02em;margin:34px 0 10px}.post h2 a{text-decoration:none}"
       ".post p,.post ul,.post ol,.post figure{margin:0 0 16px;color:var(--muted)}.post li{margin:0 0 6px}"
       ".post a{color:var(--mint);text-decoration:underline;text-underline-offset:3px}.post a.btn{text-decoration:none}.post a.btn.primary{color:#06121f}.post .entry h2{margin:6px 0 8px}"
       ".post img{max-width:100%;height:auto}.post figcaption,.post time{font-size:14px}.post .entry{border-top:1px solid var(--edge);padding-top:18px}"
       # Blog index header (owner request, 2026-12-08): one faint circuit-trace texture, full width, fading out downward.
       "html{overflow-x:clip}.blog-head{position:relative;padding:8px 0 4px}.blog-head>*{position:relative}"
       ".blog-head:before{content:'';position:absolute;top:-80px;bottom:-24px;left:calc(50% - 50vw);right:calc(50% - 50vw);"
       "background:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' fill='none' stroke='%23a8c9ff' stroke-opacity='.22' stroke-width='1.2'%3E"
       "%3Cpath d='M0 40h46l14 14h40M100 54v46l20 20h40M20 160v-40l14-14h26M60 0v22l18 18M120 0v18M160 90h-24l-10 10'/%3E"
       "%3Cg fill='%23a8c9ff' fill-opacity='.35' stroke='none'%3E%3Ccircle cx='100' cy='54' r='2.5'/%3E%3Ccircle cx='60' cy='106' r='2.5'/%3E%3Ccircle cx='78' cy='40' r='2.5'/%3E%3Ccircle cx='126' cy='100' r='2.5'/%3E%3C/g%3E%3C/svg%3E\");"
       "-webkit-mask-image:linear-gradient(#000 30%,transparent);mask-image:linear-gradient(#000 30%,transparent);pointer-events:none}</style>")

def page(title, desc, url, body, extra=""):
    head = re.sub(r"<title>[^<]*</title>", f"<title>{html.escape(title)} | {SITE}</title>", top, count=1)
    head = head.replace("</head>", f'<meta name="description" content="{html.escape(desc)}"><link rel="canonical" href="{url}">'
                        f'<meta property="og:site_name" content="{SITE}"><meta property="og:title" content="{html.escape(title)}">'
                        f'<meta property="og:description" content="{html.escape(desc)}"><meta property="og:url" content="{url}">{extra}{CSS}</head>', 1)
    return head + f'<main id="main"><section><div class="wrap post">{body}</div></section></main>' + bottom

def meta(text, key):
    m = re.search(rf"^{key}:\s*(.+)$", text, re.M)
    return m.group(1).strip() if m else ""

def category_path(label):
    return "/blog/category/" + re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-") + "/"

posts = []
for d in sorted((ROOT / "blog").glob("*/")):
    if not (d / "body.html").exists():
        continue
    url = f"{BASE}/blog/{d.name}/"
    head, body = (d / "body.html").read_text(encoding="utf-8").split("-->", 1)
    p = dict(title=meta(head, "title"), desc=meta(head, "description"), date=meta(head, "date"), url=url, slug=d.name, body=body.strip())
    category = meta(head, "category")
    tags = [tag.strip() for tag in meta(head, "tags").split(",") if tag.strip()]
    p.update(category=category, tags=tags)
    category_link = f' · <a href="{category_path(category)}">{html.escape(category)}</a>' if category else ""
    # Link previews: the post's cover.png when it has one, otherwise a small text card (the site has no PNG logo).
    img = url + "cover.png" if (d / "cover.png").exists() else ""
    org = {"@type": "Organization", "name": SITE, "url": BASE + "/", "logo": {"@type": "ImageObject", "url": BASE + "/assets/shield.svg"}}
    ld = {"@context": "https://schema.org", "@type": "BlogPosting", "headline": p["title"], "description": p["desc"],
          "datePublished": p["date"], "dateModified": p["date"], "mainEntityOfPage": url, "author": org, "publisher": org}
    if category: ld["articleSection"] = category
    if tags: ld["keywords"] = tags
    if img: ld["image"] = img
    extra = (f'<meta property="og:type" content="article"><meta property="article:published_time" content="{p["date"]}">'
             + (f'<meta property="og:image" content="{img}">' if img else "")
             + f'<meta name="twitter:card" content="{"summary_large_image" if img else "summary"}">'
             + f'<script type="application/ld+json">{json.dumps(ld).replace("</", "<\\/")}</script>')
    if '<figure class="copy-note">' in body:
        extra += '<link rel="stylesheet" href="/blog/copy-note.css"><script defer src="/blog/copy-note.js"></script>'
    article = (f'<p class="kicker"><a href="/blog/">Blog</a> · <time datetime="{p["date"]}">{p["date"]}</time>{category_link}</p>'
               f'<h1>{html.escape(p["title"])}</h1><article>{p["body"]}</article>'
               f'<p><a class="btn primary" href="{MAIL}">Ask for a free 15-minute check</a></p>')
    (d / "index.html").write_text(page(p["title"], p["desc"], url, article, extra), encoding="utf-8")
    posts.append(p)
posts.sort(key=lambda p: p["date"], reverse=True)

def render_cards(posts):
    return "".join(f'<div class="entry"><time datetime="{p["date"]}">{p["date"]}</time><h2><a href="/blog/{p["slug"]}/">{html.escape(p["title"])}</a></h2>'
                f'<p>{html.escape(p["desc"])}</p></div>' for p in posts)
categories = sorted({p["category"] for p in posts if p["category"]})
category_nav = " · ".join(f'<a href="{category_path(c)}">{html.escape(c)}</a>' for c in categories)
category_files = set()
for category in categories:
    route = category_path(category)
    file = ROOT / route.strip("/") / "index.html"
    file.parent.mkdir(parents=True, exist_ok=True)
    matching = [p for p in posts if p["category"] == category]
    content = f'<p><a href="/blog/">Blog</a></p><h1>{html.escape(category)}</h1>{render_cards(matching)}'
    file.write_text(page(category, f"{category} articles from {SITE}.", BASE + route, content), encoding="utf-8")
    category_files.add(str(file))
cards = render_cards(posts)
listing = (f'<div class="blog-head"><p class="kicker">Blog</p><h1>GhostSec blog</h1></div>'
           f'<p>How small businesses actually get hacked, and what to fix first. <a href="/feed.xml">RSS feed</a> · {category_nav}</p>{cards or "<p>First post coming soon.</p>"}')
(ROOT / "blog/index.html").write_text(page("Blog", "Plain-English security notes for small businesses and practices.", f"{BASE}/blog/", listing), encoding="utf-8")

def rfc(d): return format_datetime(datetime.fromisoformat(d).replace(hour=12, tzinfo=timezone.utc))
items = "".join(f"<item><title>{html.escape(p['title'])}</title><link>{p['url']}</link><guid>{p['url']}</guid>"
                f"<pubDate>{rfc(p['date'])}</pubDate><description>{html.escape(p['desc'])}</description>"
                 + "".join(f"<category>{html.escape(label)}</category>" for label in [p["category"], *p["tags"]] if label)
                + f"<content:encoded><![CDATA[{p['body']}]]></content:encoded></item>" for p in posts[:50])
(ROOT / "feed.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>'
                               f'<atom:link href="{BASE}/feed.xml" rel="self" type="application/rss+xml"/><language>en-us</language><title>GhostSec blog</title>'
                               f"<link>{BASE}/blog/</link><description>Articles from {SITE}.</description>{items}</channel></rss>\n", encoding="utf-8")

# Sitemap: every tracked index.html plus the posts just built; lastmod tells crawlers which posts are new.
pages = subprocess.run(["git", "ls-files", "*index.html"], capture_output=True, text=True).stdout.split()
pages = sorted(set(pages) | {f"blog/{p['slug']}/index.html" for p in posts} | {"blog/index.html"} | category_files)
dates = {f"blog/{p['slug']}/index.html": p["date"] for p in posts}
urls = "".join(f"<url><loc>{BASE}/{f[:-len('index.html')]}</loc>" + (f"<lastmod>{dates[f]}</lastmod>" if f in dates else "") + "</url>" for f in pages)
(ROOT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n', encoding="utf-8")
(ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {BASE}/sitemap.xml\n")
print(f"{len(posts)} posts, {urls.count('<url>')} sitemap URLs")
