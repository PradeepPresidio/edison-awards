"""Download every remote image referenced in content.json, store web-sized copies + thumbnails,
and write content.local.json with local paths. Usage: python3 fetch_assets.py <site_root>"""
import json, shutil, os, re, sys, subprocess, urllib.request, urllib.parse, concurrent.futures as cf, hashlib
root = sys.argv[1]; here = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(here, "content.json")))
jobs = {}
def slug(s): return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
def plan(url, folder):
    name = urllib.parse.unquote(url.rsplit("/", 1)[1])
    base, ext = os.path.splitext(name); ext = ext.lower().replace(".jpeg", ".jpg")
    if ext == ".png" and "logo" not in base.lower(): ext = ".jpg"
    rel = f"assets/media/{folder}/{slug(base) or hashlib.md5(url.encode()).hexdigest()[:8]}{ext}"
    jobs[rel] = url; return rel
for e in d["events"]:
    if e["cover"]: e["cover"] = plan(e["cover"], f"events/{e['id']}")
    e["photos"] = [plan(u, f"events/{e['id']}/gallery") for u in e["photos"]]
for v in d["videos"]: v["thumb"] = plan(v["thumb"], "videos")
extra = {"assets/media/pages/who-we-are.jpg": "http://edisonawards.in/images/demo/1.jpg",
         "assets/media/pages/publicity.jpg": "http://edisonawards.in/images/demo/3.jpg",
         "assets/media/pages/17th-edison-logo.png": "http://edisonawards.in/images/17th-edison-logo.png",
         "assets/media/pages/pompous.jpg": "http://edisonawards.in/images/prompos.jpg",
         "assets/media/pages/spangled.jpg": "http://edisonawards.in/images/spangled.jpg"}
jobs.update(extra)

def get(item):
    rel, url = item; dst = os.path.join(root, rel)
    if os.path.exists(dst) and os.path.getsize(dst) > 0: return rel, True
    if dst.endswith(".jpg") and not url.lower().endswith((".jpg", ".jpeg")): dst = dst[:-4] + ".png"
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    try:
        q = urllib.parse.quote(url, safe=":/")
        data = urllib.request.urlopen(urllib.request.Request(q, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()
        if data[:15].lower().startswith((b"<!doctype", b"<html")) or len(data) < 200: return rel, False
        open(dst, "wb").write(data)
        # convert photo PNGs to JPEG, shrink (never enlarge) to max 1600px, make <=640px thumb
        if dst.endswith(".png") and "logo" not in dst:
            jpg = dst[:-4] + ".jpg"
            subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "78", dst, "--out", jpg], capture_output=True)
            os.remove(dst); dst = jpg
        def dims(f):
            o = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", f], capture_output=True, text=True).stdout
            return max(int(x) for x in re.findall(r"pixel(?:Width|Height): (\d+)", o))
        big = dims(dst)
        th = re.sub(r"(\.[a-z]+)$", r".thumb\1", dst)
        if big > 1600: subprocess.run(["sips", "-Z", "1600", "-s", "formatOptions", "76", dst], capture_output=True)
        if big > 640: subprocess.run(["sips", "-Z", "640", "-s", "formatOptions", "70", dst, "--out", th], capture_output=True)
        else: shutil.copyfile(dst, th)
        return rel, True
    except Exception as ex:
        return rel, False
with cf.ThreadPoolExecutor(10) as ex:
    res = dict(ex.map(get, jobs.items()))
bad = {k for k, ok in res.items() if not ok}
print("downloaded", len(res) - len(bad), "failed", len(bad)); [print("  FAIL", k, jobs[k]) for k in sorted(bad)]
for e in d["events"]:
    if e["cover"] in bad: e["cover"] = None
    e["photos"] = [p for p in e["photos"] if p not in bad]
d["videos"] = [v for v in d["videos"] if v["thumb"] not in bad]
json.dump(d, open(os.path.join(here, "content.local.json"), "w"), ensure_ascii=False, indent=1)
