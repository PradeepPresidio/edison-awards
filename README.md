# Edison Awards — website revamp

A static, dependency-free rebuild of edisonawards.in: every page of the original site, redesigned.

## Preview locally
```sh
python3 -m http.server 4321 --bind 127.0.0.1   # then open http://127.0.0.1:4321/
```

## Structure
| Path | What it is |
|---|---|
| `*.html`, `events/*.html` | Generated pages — **don't edit by hand**, re-run the build |
| `assets/css/style.css` | All styles |
| `assets/js/main.js` | All interactions (menus, reveals, particles, lightbox, video player, filters) |
| `assets/img/` | Logos |
| `assets/media/` | Event covers, galleries, video thumbnails (+ `.thumb` versions for grids) |
| `_build/build.mjs` | Page generator — layout, nav, footer and every page template |
| `_build/content.local.json` | All site content (events, write-ups, photos, videos, page text) |
| `_build/extract.py`, `_build/fetch_assets.py` | One-off scripts used to pull content/images from the old site |

## Updating content
Edit `_build/content.local.json` (e.g. add an event with its paragraphs and photo paths), then:
```sh
node _build/build.mjs
```

## Old → new page map
| Original | New |
|---|---|
| `index.php` | `index.html` |
| `pages/who-we-are.php` | `who-we-are.html` |
| `pages/about-ceo.php` | `about-ceo.html` |
| `pages/pompous-occasion.php` | `pompous-occasion.html` (now also lists all editions) |
| `pages/pompous-occasion-details.php?id=N` + `pages/photo-gallery-inner.php?id=N` | `events/<edition>.html` (story + photo gallery combined) |
| `pages/nth-edison-awards.php` | `17th-edison-awards.html` |
| `pages/spangled-activities.php` | `spangled-activities.html` |
| `pages/publicity-promotions.php`, `press-releases.php`, `bus-back-panels.php`, `perol-stations.php`, `hoardings.php` | same names `.html` (`perol` → `petrol-stations.html`) |
| `pages/photo-gallery.php` | `photo-gallery.html` |
| `pages/video-gallery.php` | `video-gallery.html` |
| `voting/` (index.php?page1=1..3) | `voting.html` — full 18th-edition ballot (30 categories, 194 nominees), saved in the browser only |
| — | `contact.html` (now with a contact form kept in-browser), `404.html` (new) |

## Engineering notes
- **Progressive enhancement** — an inline script adds `html.js`; every hidden-until-animated state is scoped to `.js`, so the site is fully readable without JavaScript.
- **Zero layout shift** — the build stamps every `<img>` with its intrinsic `width`/`height` (read from JPEG/PNG headers) and `decoding="async"`.
- **Site search** — `⌘K` / `Ctrl K` / `/` opens a palette over `assets/data/search.json` (pages, all editions incl. full write-ups, videos). Videos play in place.
- **Accessibility** — axe-core (WCAG 2 A/AA + best practice): 0 violations. Focus is trapped in and restored from every overlay; reduced-motion is respected; skip link; `aria-current` in navigation.
- **SEO** — canonical URLs, Open Graph, JSON-LD (Organization, BreadcrumbList, Event), `sitemap.xml`, `robots.txt`, `site.webmanifest`. Update `SITE` in `_build/build.mjs` if the domain changes.

## Hosting (GitHub Pages)
Live preview: https://pradeeppresidio.github.io/edison-awards/ — served from the `main` branch root.

To publish a change:
```sh
BASE_PATH=/edison-awards/ NOINDEX=1 node _build/build.mjs   # preview build (hidden from search engines)
git add -A && git commit -m "Update site" && git push       # Pages redeploys in ~1 minute
```
When moving to the real domain, build with plain `node _build/build.mjs` (indexable, base `/`)
and add the domain under the repo's Settings → Pages → Custom domain.

## Self-contained by design
This is a mock of the site: **nothing links to, loads from, or submits to edisonawards.in.**
Voting and the contact form are validated and stored in the visitor's browser (`localStorage`) only.
The email address is shown as text with a Copy button (no `mailto:` link). External links go only to
partner sites named in the original content (mytamilmovie.com, pinkads.in), Google Maps and YouTube.
