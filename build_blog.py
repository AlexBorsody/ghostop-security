"""Build the blog from blog/<slug>/body.html and its front-matter comment.

Each article uses cover.webp (1200 x 740), thumb.webp (480 x 296), photo-alt
and photo-source. Preserve published dates and URLs when revising a story.
"""
import html
import json
import re
import subprocess
from datetime import date, datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from urllib.parse import quote, urlencode

ROOT = Path(__file__).resolve().parent
BLOG = ROOT / "blog"
HOST = (ROOT / "CNAME").read_text().strip()
BASE = "https://" + HOST
EDITIONS = {
    "security.ghostop.ai": ("GhostSec Blog", "GhostOp Security", "security", "/assets/shield.svg", "/"),
    "probookingdesk.com": ("Owner’s Journal", "Pro Booking Desk", "owners", "/icon-512.png", "/book/"),
    "contractors.probookingdesk.com": ("Contractor Journal", "Pro Booking Desk", "trades", "/icon-512.png", "/book/"),
    "wellness.probookingdesk.com": ("Practice Journal", "Pro Booking Desk", "wellness", "/icon-512.png", "/book/"),
}
NAME, PUBLISHER, THEME, LOGO, CTA = EDITIONS[HOST]
IS_SECURITY = THEME == "security"
home = (ROOT / "index.html").read_text()
opening = '<main id="main">' if IS_SECURITY else "<main>"
top, remainder = home.split(opening, 1)
bottom = remainder.split("</main>", 1)[1]
if IS_SECURITY:
    def rebase(markup):
        return markup.replace('="assets/', '="/assets/').replace('href="#', 'href="/#')
    top, bottom = rebase(top), rebase(bottom)
    top = top.replace('class="skip" href="/#main"', 'class="skip" href="#main"').replace('class="brand" href="/#main"', 'class="brand" href="/"')
# The journal supplies its own document metadata, while site navigation stays shared.
top = re.sub(r'<link\b[^>]*rel="(?:canonical|alternate)"[^>]*>|<meta\b[^>]*(?:name="(?:description|twitter:[^"]*)"|property="og:[^"]*")[^>]*>|<script type="module"[^>]*></script>', '', top)
top = re.sub(r"(?m)^[ \t]+$", "", top)
e = html.escape

def slugify(value):
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")

def written(day):
    d = date.fromisoformat(day)
    return f"{d:%B} {d.day}, {d.year}"

def strip_markup(markup):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", markup)).split())

def absolute_links(markup):
    return re.sub(r' (href|src)="(/[^"]*)"', lambda m: f' {m[1]}="{BASE}{m[2]}"', markup)

def route(kind, value):
    return f"/blog/{kind}/{slugify(value)}/"

def link(url, label, cls=""):
    return f'<a class="{cls}" href="{e(url)}">{e(label)}</a>'

def article_share(path, title):
    canonical = BASE + path

    def tagged(source, medium):
        return canonical + "?" + urlencode({"utm_source": source, "utm_medium": medium, "utm_campaign": "article_share"})

    def composer(endpoint, **params):
        return endpoint + "?" + urlencode(params, quote_via=quote)

    links = [
        ("LinkedIn", composer("https://www.linkedin.com/sharing/share-offsite/", url=tagged("linkedin", "social"))),
        ("Facebook", composer("https://www.facebook.com/sharer/sharer.php", u=tagged("facebook", "social"))),
        ("X", composer("https://x.com/intent/tweet", text=title, url=tagged("x", "social"))),
        ("Email", composer("mailto:", subject=title, body=tagged("email", "email"))),
    ]
    options = "".join(
        f'<a href="{e(url)}" aria-label="Share by email">Email</a>' if label == "Email"
        else f'<a href="{e(url)}" aria-label="Share on {label}" target="_blank" rel="noopener noreferrer">{label}</a>'
        for label, url in links
    )
    return f'<nav class="journal-share" aria-label="Share article"><span>Share</span>{options}</nav>'


def pill(kind, value):
    return link(route(kind, value), value, "journal-pill")

def schema(data):
    encoded = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    return f'<script type="application/ld+json">{encoded}</script>'

def rss_icon():
    return '<a class="journal-rss" href="/feed.xml" aria-label="RSS feed" title="RSS feed"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="19" r="1.5" fill="currentColor"/><path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/></svg></a>'

def page(path, title, desc, content, structured, image="", article=None, thin=False):
    url = BASE + path
    display = title if title == NAME else f"{title} | {NAME}"
    head = re.sub(r"<title>.*?</title>", lambda _: f"<title>{e(display)}</title>", top, count=1, flags=re.S)
    metadata = [
        f'<meta name="description" content="{e(desc)}"><link rel="canonical" href="{e(url)}">',
        f'<link rel="alternate" type="application/rss+xml" title="{e(NAME)}" href="{BASE}/feed.xml">',
        f'<meta property="og:type" content="{"article" if article else "website"}"><meta property="og:site_name" content="{e(NAME)}">',
        f'<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{e(url)}">',
        '<link rel="stylesheet" href="/blog/journal.css"><script defer src="/blog/journal.js"></script>', schema(structured)
    ]
    if thin:
        metadata.append('<meta name="robots" content="noindex,follow">')
    if image:
        metadata.append(f'<meta property="og:image" content="{e(image)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{e(image)}">')
    if article:
        metadata.append(f'<meta property="article:published_time" content="{article["date"]}"><meta property="article:modified_time" content="{article["modified"]}"><meta property="og:image:alt" content="{e(article["alt"])}">')
        if 'class="copy-note"' in article["body"]:
            metadata.append('<link rel="stylesheet" href="/blog/copy-note.css"><script defer src="/blog/copy-note.js"></script>')
    head = head.replace("</head>", "".join(metadata) + "</head>", 1)
    controls = f'<div class="journal-foot"><label>Appearance <select data-appearance><option value="edition">Edition</option><option value="paper">Paper</option><option value="night">Night</option></select></label>{rss_icon()}</div>'
    out = ROOT / path.strip("/") / "index.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(head + f'<main id="main" class="journal journal-{THEME}"><div class="journal-shell">{content}{controls}</div></main>' + bottom)
    return out

def load_post(source):
    header, body = source.read_text().split("-->", 1)
    fields = dict(re.findall(r"^([\w-]+):[ \t]*(.+)$", header, re.M))
    path = f"/blog/{source.parent.name}/"
    for file in ("cover.webp", "thumb.webp"):
        if not (source.parent / file).is_file():
            raise ValueError(f"{path} needs {file}")
    return dict(slug=source.parent.name, path=path, title=fields["title"], desc=fields["description"],
                date=fields["date"], modified=fields.get("modified", fields["date"]), category=fields["category"],
                tags=[x.strip() for x in fields.get("tags", "").split(",") if x.strip()], body=body.strip(),
                alt=fields["photo-alt"], credit=fields["photo-source"], month=fields["date"][:7])

posts = sorted((load_post(p) for p in BLOG.glob("*/body.html")), key=lambda p: (p["date"], p["slug"]), reverse=True)
categories = sorted({p["category"] for p in posts})
tags = sorted({t for p in posts for t in p["tags"]}, key=str.casefold)
months = sorted({p["month"] for p in posts}, reverse=True)
def month_label(value):
    return date.fromisoformat(value + "-01").strftime("%B %Y")

def card(post, featured=False):
    path, title = post["path"], post["title"]
    attrs = e(json.dumps([post["category"], post["tags"], post["month"]], ensure_ascii=False))
    keywords = strip_markup(post["body"])
    photo = "cover.webp" if featured else "thumb.webp"
    load = 'fetchpriority="high"' if featured else 'loading="lazy"'
    return (f'<article class="journal-card{" lead-card" if featured else ""}" data-facets="{attrs}" data-search="{e(keywords)}">'
            f'<a class="story-photo" href="{path}" aria-hidden="true" tabindex="-1"><img src="{path}{photo}" width="{1200 if featured else 480}" height="{740 if featured else 296}" alt="" {load}></a>'
            f'<div class="story-copy"><div class="journal-meta">{pill("category",post["category"])}<time datetime="{post["date"]}">{written(post["date"])}</time></div>'
            f'<h2>{link(path,title)}</h2><p>{e(post["desc"])}</p></div></article>')

def filter_form():
    def select(name, label, values):
        opts = "".join(f'<option value="{e(v)}">{e(t)}</option>' for v,t in values)
        return f'<label>{label}<select name="{name}"><option value="">All</option>{opts}</select></label>'
    return ('<form class="journal-filter" role="search" method="get" action="/blog/">'
            '<label class="search-box">Search articles<input type="search" name="q" placeholder="Search this journal" maxlength="140"></label>'
            + '<details class="journal-facets"><summary>Filters</summary><div class="facet-fields">'
            + select("category","Category",[(v,v) for v in categories]) + select("tag","Tag",[(v,v) for v in tags])
            + select("month","Month",[(v,month_label(v)) for v in months]) + '</div></details><button type="submit">Search</button></form>')

def rail():
    recent = ''.join(f'<li>{link(p["path"],p["title"])}</li>' for p in posts[:3])
    catlinks = "".join(f'<a class="journal-pill" id="{slugify(c)}" href="{route("category",c)}">{e(c)}</a>' for c in categories)
    monthly = " ".join(link(route("archive",m),month_label(m)) for m in months)
    return f'<aside class="journal-rail"><h2>Recent posts</h2><ul>{recent}</ul><h2>Categories</h2><div class="journal-pills">{catlinks}</div><h2>Archive</h2><div class="journal-months">{monthly}</div></aside>'

def crumbs(pairs):
    return {"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":i,"name":name,"item":BASE+path} for i,(name,path) in enumerate(pairs,1)]}

dates = {}
def listing(path, title, selected, main=False):
    desc = f"{NAME} from {PUBLISHER}." if main else f"{title} articles in {NAME}."
    pathlinks = '' if main else f'<nav aria-label="Breadcrumb">{link("/blog/",NAME)} / {e(title)}</nav>'
    topcopy = f'{pathlinks}<h1 class="journal-mast">{e(title)}</h1>'
    filters = filter_form() if main else link("/blog/","Search all articles","journal-pill")
    entries = "".join(card(p,featured=(i==0 and main)) for i,p in enumerate(selected))
    content = (topcopy + filters + '<div class="journal-layout"><div><p class="result-note" role="status" hidden></p>'
               + f'<div class="journal-cards">{entries}</div><a class="reset-search" href="/blog/" hidden>Clear filters</a></div>{rail()}</div>')
    graph = [{"@type":"Blog" if main else "CollectionPage","name":title,"description":desc,"url":BASE+path,
              "mainEntity":{"@type":"ItemList","itemListElement":[{"@type":"ListItem","position":i,"url":BASE+p["path"],"name":p["title"]} for i,p in enumerate(selected,1)]}}]
    if not main: graph.append(crumbs([(NAME,"/blog/"),(title,path)]))
    thin = not main and not path.startswith("/blog/category/") and len(selected)<2
    page(path,title,desc,content,{"@context":"https://schema.org","@graph":graph},BASE+selected[0]["path"]+"cover.webp",thin=thin)
    if not thin: dates[path]=max(p["modified"] for p in selected)

# Editorial pairings cover small archives where a broad category would give weak matches.
pairs = {
    "google-account-connections":"who-can-renew-your-domain", "restore-one-file":"who-can-renew-your-domain", "missing-invoice-reply":"google-account-connections",
    "patient-photos-written-permission":"measure-campaigns-without-patient-uploads", "rent-the-laser-by-the-day":"did-the-waitlist-add-a-visit",
    "ad-leads-go-cold":"answer-how-much-does-it-cost", "reduce-consultation-no-shows":"did-the-waitlist-add-a-visit",
    "project-pages-that-win-estimates":"first-call-questions-before-estimate", "price-the-return-trip":"last-open-crew-week",
    "ads-that-bring-signed-jobs":"local-services-wrong-job-type", "local-services-ads-moving-to-google-ads":"local-services-wrong-job-type",
    "ask-for-google-reviews":"whos-taking-bookings-on-your-google-profile", "write-the-invoice-before-building":"test-a-booking-twice",
    "old-quotes-reactivation-playbook":"missed-call-cost-hvac", "pay-per-lead-vs-pay-per-appointment":"cost-per-booked-customer",
    "stop-paying-for-wrong-searches":"buy-your-own-brand-name","cost-per-booked-customer":"buy-your-own-brand-name",
}
def related(p):
    def score(other):
        a,b = p["slug"],other["slug"]
        return (5*(pairs.get(a)==b or pairs.get(b)==a) + 2*(p["category"]==other["category"]) + len(set(p["tags"]) & set(other["tags"])))
    return sorted((o for o in posts if o!=p and score(o)),key=score,reverse=True)[:2]

def photo(p):
    path=p["path"]
    return (f'<figure class="journal-photo"><img src="{path}cover.webp" srcset="{path}thumb.webp 480w, {path}cover.webp 1200w" sizes="(max-width: 640px) 96vw, 820px" alt="{e(p["alt"])}" width="1200" height="740" fetchpriority="high">'
            f'<figcaption>{link(p["credit"],"Photo · Pexels")}</figcaption></figure>')

for p in posts:
    path=p["path"]
    byline = f'<div class="journal-meta">{pill("category",p["category"])}<time datetime="{p["date"]}">{written(p["date"])}</time></div>'
    heading = f'<nav aria-label="Breadcrumb">{link("/blog/",NAME)}</nav><header class="story-head">{byline}<h1>{e(p["title"])}</h1></header>'
    body = p["body"].replace("</p>", "</p>"+photo(p), 1)
    topics=''.join(pill("tag",t) for t in p["tags"])
    recs=related(p)
    after = f'<section class="journal-related"><h2>Related posts</h2><div class="journal-cards">{"".join(card(x) for x in recs)}</div></section>' if recs else ""
    action = link("mailto:leads@ghostop.ai?subject=GhostOp%20Security%20check","Ask GhostOp about a security check") if IS_SECURITY else link(CTA,"Book a pilot call","pilot-link")
    content=heading+f'<div class="journal-read"><article class="journal-body">{body}</article>{article_share(path, p["title"])}<div class="journal-pills" aria-label="Article tags">{topics}</div><p class="story-action">{action}</p></div>'+after
    org={"@type":"Organization","name":PUBLISHER,"url":BASE+"/","logo":{"@type":"ImageObject","url":BASE+LOGO}}
    posting={"@type":"BlogPosting","headline":p["title"],"description":p["desc"],"url":BASE+path,"mainEntityOfPage":BASE+path,"datePublished":p["date"],"dateModified":p["modified"],"image":BASE+path+"cover.webp","author":org,"publisher":org,"articleSection":p["category"],"keywords":p["tags"],"inLanguage":"en-US"}
    page(path,p["title"],p["desc"],content,{"@context":"https://schema.org","@graph":[posting,crumbs([(NAME,"/blog/"),(p["category"],route("category",p["category"])),(p["title"],path)])]},BASE+path+"cover.webp",p)
    dates[path]=p["modified"]
listing("/blog/",NAME,posts,True)
for cat in categories: listing(route("category",cat),cat,[p for p in posts if p["category"]==cat])
for tag in tags: listing(route("tag",tag),tag,[p for p in posts if tag in p["tags"]])
for month in months: listing(route("archive",month),month_label(month),[p for p in posts if p["month"]==month])

items=[]
for p in posts[:50]:
    url=BASE+p["path"]
    published=format_datetime(datetime.fromisoformat(p["date"]).replace(hour=12,tzinfo=timezone.utc))
    labels="".join(f"<category>{e(t)}</category>" for t in [p["category"],*p["tags"]])
    body=absolute_links(p["body"].replace("</p>", "</p>"+photo(p),1))
    body=re.sub(r' srcset="[^"]*"| sizes="[^"]*"', '', body)
    items.append(f'<item><title>{e(p["title"])}</title><link>{url}</link><guid>{url}</guid><pubDate>{published}</pubDate><description>{e(p["desc"])}</description>{labels}<content:encoded><![CDATA[{body}]]></content:encoded></item>')
(ROOT/"feed.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><atom:link href="{BASE}/feed.xml" rel="self" type="application/rss+xml"/><language>en-us</language><title>{e(NAME)}</title><link>{BASE}/blog/</link><description>Articles from {e(PUBLISHER)}.</description>{"".join(items)}</channel></rss>\n')
files=subprocess.check_output(["git","ls-files","*index.html"],cwd=ROOT,text=True).splitlines()
other={"/"+f.removesuffix("index.html") for f in files if not f.startswith(("blog/","assets/","templates/","content/")) and (ROOT/f).exists() and "noindex" not in (ROOT/f).read_text()}
urls=[]
for path in sorted(other | set(dates)):
    lastmod=f"<lastmod>{dates[path]}</lastmod>" if path in dates else ""
    urls.append(f"<url><loc>{e(BASE+path)}</loc>{lastmod}</url>")
(ROOT/"sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{"".join(urls)}</urlset>\n')
# llms.txt (llmstxt.org, also published by Trail of Bits): a plain list AI assistants read to find and cite the articles.
summary=re.search(r'<meta name="description" content="([^"]*)"',home)[1]
guide="".join(f"- [{p['title']}]({BASE}{p['path']}): {p['desc']}\n" for p in posts)
(ROOT/"llms.txt").write_text(f"# {PUBLISHER}\n\n> {html.unescape(summary)}\n\n## {NAME}\n\n{guide}")
print(f"{NAME}: {len(posts)} articles, {len(urls)} sitemap entries")
