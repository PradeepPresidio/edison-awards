"""Extract content from the crawled original edisonawards.in pages into content.json.
Usage: python3 extract.py <crawl_dir> <out_json>"""
import re, json, sys, html, os
src, out = sys.argv[1], sys.argv[2]
rd = lambda f: open(os.path.join(src, f), encoding="utf-8").read()
main = lambda h: re.search(r"<main.*?</main>", h, re.S).group(0)

def clean_inline(s):
    s = re.sub(r"<\s*(b|strong)\s*>", "\x01", s, flags=re.I)
    s = re.sub(r"<\s*/\s*(b|strong)\s*>", "\x02", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = html.escape(s, quote=False).replace("\x01", "<strong>").replace("\x02", "</strong>")
    s = re.sub(r"\s+", " ", s).strip()
    # balance strong tags
    if s.count("<strong>") > s.count("</strong>"): s += "</strong>" * (s.count("<strong>") - s.count("</strong>"))
    s = re.sub(r"<strong>\s*</strong>", "", s)
    return s

def paragraphs(block):
    block = re.sub(r"<\s*/?\s*(p|center|div)[^>]*>", "<br>", block, flags=re.I)
    parts = re.split(r"(?:<br\s*/?>\s*){1,}", block, flags=re.I)
    paras = [clean_inline(p) for p in parts]
    return [p for p in paras if re.sub(r"<[^>]+>", "", p).strip()]

def asset(u):  # original relative url -> absolute url on old site
    u = u.replace("../", "")
    return "http://edisonawards.in/" + u

# ---- Events ----
events = []
for f in sorted(os.listdir(src)):
    m = re.match(r"pages_pompous_occasion_details_php_id_(\d+)\.html", f)
    if not m: continue
    i = int(m.group(1)); h = main(rd(f))
    title = clean_inline(re.search(r"<h1>(.*?)</h1>", h, re.S).group(1))
    img = re.search(r'<img[^>]*src="([^"]+)"', h)
    body = re.search(r"<p>(.*)</p>\s*</div>\s*<div class=\"content\">", h, re.S)
    paras = paragraphs(body.group(1)) if body else []
    g = rd(f"pages_photo_gallery_inner_php_id_{i}.html") if os.path.exists(os.path.join(src, f"pages_photo_gallery_inner_php_id_{i}.html")) else ""
    photos = []
    for u in re.findall(r'<a class="group1" href="([^"]+)"', g):
        if u.lower().endswith((".jpg", ".jpeg", ".png", ".gif", ".webp")) and asset(u) not in photos:
            photos.append(asset(u))
    yr = re.search(r"(20\d\d)", title)
    t = title.lower()
    kind = "nominees" if ("nomin" in t) else ("tea" if "tea" in t else "edison")
    events.append({"id": i, "title": re.sub(r"\s+", " ", title).strip(), "year": int(yr.group(1)) if yr else None,
                   "type": kind, "cover": asset(img.group(1)) if img else None, "paragraphs": paras, "photos": photos})
events.sort(key=lambda e: (-(e["year"] or 0), -e["id"]))

# ---- Videos ----
v = main(rd("pages_video_gallery_php.html"))
videos = [{"code": c.strip(), "thumb": asset(t), "title": html.unescape(a).strip()}
          for c, t, a in re.findall(r'data-code\s*=\s*"([^"]*)"><img src="([^"]+)" alt="([^"]*)"', v)]

# ---- Static pages ----
def page(f):
    h = main(rd(f))
    heading = re.search(r"<(h1|header)[^>]*>(.*?)</\1>", h, re.S)
    lis = [clean_inline(x) for x in re.findall(r"<li[^>]*>(.*?)</li>", h, re.S)]
    body = re.sub(r"<(ul|ol)[^>]*>.*?</\1>", "", h, flags=re.S)
    body = re.sub(r"<(h1|header)[^>]*>.*?</\1>", "", body, flags=re.S)
    return {"heading": clean_inline(heading.group(2)) if heading else "", "paragraphs": paragraphs(body), "list": lis}

pages = {k: page(f"pages_{k}_php.html") for k in ["who_we_are", "about_ceo", "pompous_occasion", "spangled_activities",
         "publicity_promotions", "press_releases", "bus_back_panels", "perol_stations", "hoardings", "nth_edison_awards"]}
json.dump({"events": events, "videos": videos, "pages": pages}, open(out, "w"), ensure_ascii=False, indent=1)
print(len(events), "events,", sum(len(e["photos"]) for e in events), "photos,", len(videos), "videos")
