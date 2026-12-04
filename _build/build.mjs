// Static site generator for the Edison Awards website.
// Reads content.local.json (extracted from the original site) and writes every page.
// Usage: node _build/build.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const data = JSON.parse(fs.readFileSync(path.join(HERE, "content.local.json"), "utf8"));

/* ------------------------------------------------------------------ helpers */
const esc = (s = "") => String(s).replace(/&(?![a-z#0-9]+;)/gi, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const strip = (s = "") => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const thumb = (p) => p.replace(/(\.[a-z]+)$/i, ".thumb$1");
const ordinal = (n) => n + (["th", "st", "nd", "rd"][(n % 100 - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
const slugify = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const truncate = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s);
/* Read intrinsic image size from JPEG/PNG headers (no dependencies). */
const dimCache = new Map();
function imageSize(file) {
  if (dimCache.has(file)) return dimCache.get(file);
  let out = null;
  try {
    const b = fs.readFileSync(file);
    if (b[0] === 0x89 && b[1] === 0x50) out = [b.readUInt32BE(16), b.readUInt32BE(20)];
    else if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { out = [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; break; }
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { /* missing file: leave unsized */ }
  dimCache.set(file, out);
  return out;
}

/* Post-process every page: give each <img> its intrinsic width/height (prevents layout shift)
   and async decoding. */
function sizeImages(rel, html) {
  const dir = path.dirname(path.join(ROOT, rel));
  return html.replace(/<img\b([^>]*?)\s*\/?>/g, (tag, attrs) => {
    const src = (attrs.match(/\ssrc="([^"]+)"/) || [])[1];
    if (!src || /^(https?:|data:)/.test(src)) return tag;
    let extra = "";
    if (!/\swidth=/.test(attrs)) {
      const d = imageSize(path.resolve(dir, decodeURI(src)));
      if (d) extra += ` width="${d[0]}" height="${d[1]}"`;
    }
    if (!/\sdecoding=/.test(attrs)) extra += ' decoding="async"';
    return `<img${attrs}${extra} />`;
  });
}

const write = (rel, html) => {
  const f = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, rel.endsWith(".html") ? sizeImages(rel, html) : html);
};

const EMAIL = "edisonawards.in@gmail.com"; // shown as text with a copy button — never linked
const SITE = (process.env.SITE_URL || "https://pradeeppresidio.github.io/edison-awards").replace(/\/$/, "");
// Hosting options: BASE_PATH = URL path the site is served from (e.g. "/edison-awards/" on GitHub Pages);
// NOINDEX=1 keeps a preview deployment out of search engines.
const BASE_PATH = process.env.BASE_PATH || "/";
const NOINDEX = process.env.NOINDEX === "1";
const TYPE_LABEL = { edison: "Edison Awards", tea: "TEA Awards", nominees: "Nominations" };

/* ------------------------------------------------------------------ events */
function displayTitle(t) {
  let s = t.toLowerCase().replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());
  s = s.replace(/\bTea\b/g, "TEA").replace(/\bAward (\d{4})/, "Awards $1");
  return s;
}
const events = data.events.map((e) => ({ ...e, title: displayTitle(e.title) }));
for (const type of ["edison", "tea"]) {
  events.filter((e) => e.type === type).sort((a, b) => a.year - b.year || a.id - b.id).forEach((e, i) => (e.edition = i + 1));
}
for (const e of events) {
  e.slug = slugify(e.title);
  e.url = `events/${e.slug}.html`;
  e.cover = e.cover || e.photos[0] || "assets/img/logo-transparent.png";
  // first long-ish paragraph as excerpt
  const firstLong = e.paragraphs.map(strip).find((p) => p.length > 70);
  e.excerpt = firstLong ? truncate(firstLong, 170) : `Relive the ${e.edition ? ordinal(e.edition) + " " : ""}${TYPE_LABEL[e.type]} through its moments on stage.`;
  e.editionLabel = e.edition ? `${ordinal(e.edition)} ${e.type === "tea" ? "TEA Awards" : "Edition"}` : "Nominations";
}
// events are sorted newest first already
const latest = events[0];
const photoTotal = events.reduce((n, e) => n + e.photos.length, 0);

const videos = [];
const seenCodes = new Set();
for (const v of data.videos) {
  if (!v.code || seenCodes.has(v.code)) continue;
  seenCodes.add(v.code);
  videos.push({ ...v, title: v.title.replace(/\s+/g, " ").trim() });
}

const P = data.pages;
const ballot = (data.ballot || []).map((c) => ({
  ...c,
  id: slugify(c.category.replace(/['’]/g, "")),
  nominees: c.nominees.map((n) => {
    const [who, ...work] = n.name.split(/\s+[-–]\s+/);
    return { ...n, who: who.trim(), work: work.join(" – ").trim() };
  }),
}));
const nomineeTotal = ballot.reduce((t, c) => t + c.nominees.length, 0);

/* ------------------------------------------------------------------ icons */
const I = {
  arrow: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  chev: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M6 9l6 6 6-6"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 2l3 7h7l-5.5 4.5 2 7.5L12 17l-6.5 4 2-7.5L2 9h7z"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5z"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/></svg>',
  camera: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="4"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" class="i-stroke"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
  tv: '<svg viewBox="0 0 24 24" class="i-stroke"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 2l4 4 4-4"/></svg>',
  plus: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" class="i-stroke"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  news: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M4 4h13v16H6a2 2 0 0 1-2-2zM17 8h3v10a2 2 0 0 1-2 2M8 8h5M8 12h5M8 16h5"/></svg>',
  bus: '<svg viewBox="0 0 24 24" class="i-stroke"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v3M16 18v3M8 15h.01M16 15h.01"/></svg>',
  fuel: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M7 8h5M15 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/></svg>',
  board: '<svg viewBox="0 0 24 24" class="i-stroke"><rect x="2" y="4" width="20" height="11" rx="1"/><path d="M7 15v6M17 15v6M2 9h20"/></svg>',
  megaphone: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M3 11v3a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15 8a5 5 0 0 1 0 8M18 5a9 9 0 0 1 0 14"/></svg>',
  users: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M17 20h5v-2a4 4 0 0 0-5-3.9M9 20H2v-2a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v2zm3-13a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm8 2a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"/></svg>',
  globe: '<svg viewBox="0 0 24 24" class="i-stroke"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  music: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>',
  heart: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M12 21s-8-5.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 11-8 11z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  share: '<svg viewBox="0 0 24 24" class="i-stroke"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
  copy: '<svg viewBox="0 0 24 24" class="i-stroke"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  ext: '<svg viewBox="0 0 24 24" class="i-stroke"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
};

/* ------------------------------------------------------------------ navigation */
const NAV = [
  { label: "Home", href: "index.html", key: "home" },
  { label: "About", key: "about", children: [
    { label: "Who We Are", href: "who-we-are.html", desc: "The passion behind mytamilmovie.com" },
    { label: "About CEO", href: "about-ceo.html", desc: "Selvakumar's journey" },
    { label: "Contact Us", href: "contact.html", desc: "Reach the Edison Awards team" },
  ] },
  { label: "Pompous Occasion", key: "occasion", mega: true, href: "pompous-occasion.html" },
  { label: "Spangled Activities", href: "spangled-activities.html", key: "activities" },
  { label: "Publicity", key: "publicity", children: [
    { label: "Publicity Promotions", href: "publicity-promotions.html", desc: "Our publicity reach with Pink Ads" },
    { label: "Press Releases", href: "press-releases.html", desc: "Announcements & event reports" },
    { label: "Bus Back Panels", href: "bus-back-panels.html", desc: "Campaigns on the move" },
    { label: "Petrol Stations", href: "petrol-stations.html", desc: "Road shows at fuel stations" },
    { label: "Hoardings", href: "hoardings.html", desc: "Larger-than-life billboards" },
  ] },
  { label: "Gallery", key: "gallery", children: [
    { label: "Photo Gallery", href: "photo-gallery.html", desc: `${photoTotal}+ photos across ${events.filter((e) => e.photos.length).length} albums` },
    { label: "Video Gallery", href: "video-gallery.html", desc: `${videos.length} speeches & performances` },
  ] },
];

function navHtml(p, active, current) {
  const cur = (href) => (href === current ? ' aria-current="page"' : "");
  const items = NAV.map((n) => {
    const isActive = n.key === active ? " is-active" : "";
    if (n.mega) {
      const col = (type, title) => `
        <div class="mega__col">
          <p class="mega__heading">${title}</p>
          <ul>${events.filter((e) => (type === "edison" ? e.type === "edison" : e.type !== "edison"))
            .map((e) => `<li><a href="${p}${e.url}"${cur(e.url)}><span>${e.year}</span>${esc(e.title.replace(/\s*\d{4}$/, ""))}</a></li>`).join("")}</ul>
        </div>`;
      return `
      <li class="nav__item has-sub has-mega${isActive}">
        <a href="${p}${n.href}" class="nav__link">${n.label}</a>
        <button class="sub-toggle" aria-label="Show ${n.label} menu" aria-expanded="false">${I.chev}</button>
        <div class="mega">
          <div class="mega__feature">
            <a href="${p}${latest.url}" class="mega__card">
              <img src="${p}${thumb(latest.cover)}" alt="" loading="lazy" />
              <span class="mega__card-body"><small>Latest · ${latest.editionLabel}</small><strong>${esc(latest.title)}</strong></span>
            </a>
            <a href="${p}pompous-occasion.html" class="link-arrow">All ${events.length} editions ${I.arrow}</a>
            <a href="${p}17th-edison-awards.html" class="link-arrow">17th Awards announcement ${I.arrow}</a>
          </div>
          ${col("edison", "Edison Awards")}
          ${col("other", "TEA Awards &amp; Nominations")}
        </div>
      </li>`;
    }
    if (n.children) {
      return `
      <li class="nav__item has-sub${isActive}">
        <button class="nav__link nav__link--btn" aria-expanded="false">${n.label} ${I.chev}</button>
        <button class="sub-toggle" aria-label="Show ${n.label} menu" aria-expanded="false">${I.chev}</button>
        <ul class="dropdown">
          ${n.children.map((c) => `<li><a href="${p}${c.href}"${cur(c.href)}><strong>${c.label}</strong><small>${c.desc}</small></a></li>`).join("")}
        </ul>
      </li>`;
    }
    return `<li class="nav__item${isActive}"><a href="${p}${n.href}" class="nav__link"${cur(n.href)}>${n.label}</a></li>`;
  }).join("");
  return `
  <aside class="topbar" aria-label="Quick contact">
    <div class="container topbar__inner">
      <a href="tel:+914442611500" class="topbar__item">${I.phone}<span>+91 44 42611500</span></a>
      <button type="button" class="topbar__item topbar__item--mail" data-copy="${EMAIL}" aria-label="Copy email address ${EMAIL}">${I.mail}<span>${EMAIL}</span></button>
      <span class="topbar__tag">Celebrating Tamil Cinema since 2008</span>
    </div>
  </aside>
  <header class="nav" id="nav">
    <div class="container nav__inner">
      <a href="${p}index.html" class="nav__brand" aria-label="Edison Awards home"><img src="${p}assets/img/logo-transparent.png" alt="Edison Awards" fetchpriority="high" /></a>
      <nav class="nav__menu" id="navLinks" aria-label="Primary">
        <ul class="nav__list">${items}</ul>
        <a href="${p}voting.html" class="btn btn--gold btn--sm nav__cta magnetic"${cur("voting.html")}>Vote Now</a>
      </nav>
      <div class="nav__tools">
        <button class="search-trigger" data-open-search aria-label="Search the site" aria-keyshortcuts="Control+K Meta+K">
          ${I.search}<span class="search-trigger__label">Search</span><kbd>⌘K</kbd>
        </button>
        <button class="nav__toggle" id="navToggle" aria-label="Open menu" aria-expanded="false" aria-controls="navLinks"><span></span><span></span><span></span></button>
      </div>
    </div>
  </header>`;
}

function footerHtml(p) {
  return `
  <footer class="footer" id="contact">
    <div class="container footer__grid">
      <div class="footer__brand">
        <img src="${p}assets/img/logo-transparent.png" alt="Edison Awards" />
        <p>The grandiloquent epitome of all awards — celebrating the genius of entertainment and vision since 2008.</p>
        <a href="${p}voting.html" class="btn btn--gold btn--sm">Vote Now ${I.arrow}</a>
      </div>
      <div>
        <h2 class="footer__title">Edison Awards</h2>
        <ul>
          <li><a href="${p}who-we-are.html">Who We Are</a></li>
          <li><a href="${p}about-ceo.html">About CEO</a></li>
          <li><a href="${p}pompous-occasion.html">Pompous Occasion</a></li>
          <li><a href="${p}spangled-activities.html">Spangled Activities</a></li>
          <li><a href="${p}17th-edison-awards.html">17th Edison Awards</a></li>
          <li><a href="${p}voting.html">Vote — 18th Awards</a></li>
        </ul>
      </div>
      <div>
        <h2 class="footer__title">Media</h2>
        <ul>
          <li><a href="${p}publicity-promotions.html">Publicity Promotions</a></li>
          <li><a href="${p}press-releases.html">Press Releases</a></li>
          <li><a href="${p}photo-gallery.html">Photo Gallery</a></li>
          <li><a href="${p}video-gallery.html">Video Gallery</a></li>
          <li><a href="${p}contact.html">Contact Us</a></li>
        </ul>
      </div>
      <div>
        <h2 class="footer__title">Contact Us</h2>
        <ul class="footer__contact">
          <li>${I.pin}<span>315 K, Ten Square Mall, 64, Jawaharlal Nehru Road, Koyembedu, Chennai – 600 107, India</span></li>
          <li>${I.phone}<a href="tel:+914442611500">+91 44 42611500</a></li>
          <li>${I.mail}<button type="button" class="copy-inline" data-copy="${EMAIL}" aria-label="Copy email address ${EMAIL}">${EMAIL}</button></li>
        </ul>
      </div>
    </div>
    <div class="container footer__bottom">
      <span>© <span class="js-year">2026</span> Edison Awards. All rights reserved.</span>
  <a href="#top" class="back-top" id="backTop" aria-label="Back to top">
        <svg viewBox="0 0 48 48" class="back-top__ring" aria-hidden="true"><circle cx="24" cy="24" r="21"/><circle cx="24" cy="24" r="21" class="back-top__progress" id="backTopRing"/></svg>
        <svg viewBox="0 0 24 24" class="i-stroke back-top__arrow" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>
      </a>
      <div class="toast" id="toast" role="status" aria-live="polite"></div>
      <a href="#top" class="to-top" aria-label="Back to top"><svg viewBox="0 0 24 24" class="i-stroke"><path d="M6 15l6-6 6 6"/></svg></a>
    </div>
  </footer>`;
}

const overlays = `
  <div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="Image viewer" hidden>
    <div class="lightbox__bar">
      <span class="lightbox__count" id="lbCount" aria-live="polite"></span>
      <div class="lightbox__actions">
        <a class="icon-btn" id="lbOpen" href="#" target="_blank" rel="noopener" aria-label="Open original image">${I.ext}</a>
        <button class="icon-btn" id="lbClose" aria-label="Close viewer">×</button>
      </div>
    </div>
    <button class="lightbox__nav lightbox__nav--prev" id="lbPrev" aria-label="Previous image"><svg viewBox="0 0 24 24" class="i-stroke"><path d="M15 6l-6 6 6 6"/></svg></button>
    <figure class="lightbox__figure"><div class="lightbox__stage"><span class="spinner" aria-hidden="true"></span><img id="lbImg" src="data:," alt="" /></div><figcaption id="lbCap"></figcaption></figure>
    <button class="lightbox__nav lightbox__nav--next" id="lbNext" aria-label="Next image"><svg viewBox="0 0 24 24" class="i-stroke"><path d="M9 6l6 6-6 6"/></svg></button>
    <div class="filmstrip" id="lbStrip" role="listbox" aria-label="All photos in this set"></div>
  </div>
  <div class="vmodal" id="vmodal" role="dialog" aria-modal="true" aria-label="Video player" hidden>
    <button class="icon-btn vmodal__close" id="vmClose" aria-label="Close video">×</button>
    <div class="vmodal__frame"><span class="spinner" aria-hidden="true"></span><div id="vmSlot"></div></div>
    <p class="vmodal__title" id="vmTitle"></p>
  </div>
  <div class="palette" id="palette" role="dialog" aria-modal="true" aria-label="Search the site" hidden>
    <div class="palette__panel">
      <div class="palette__field">
        ${I.search}
        <input id="paletteInput" type="search" placeholder="Search editions, stars, videos, pages…" autocomplete="off" spellcheck="false"
          role="combobox" aria-expanded="true" aria-controls="paletteList" aria-autocomplete="list" />
        <kbd>Esc</kbd>
      </div>
      <ul class="palette__list" id="paletteList" role="listbox" aria-label="Results"></ul>
      <div class="palette__foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
    </div>
  </div>
`;

function layout({ title, desc, depth = 0, active = "", body, home = false, file = "index.html", image = "assets/img/logo-transparent.png", crumbs = [], jsonld = [] }) {
  const p = depth ? "../".repeat(depth) : "";
  const pageName = title.split(" — ")[0].split(" | ")[0];
  if (!crumbs.length && file !== "index.html") {
    crumbs = (file.startsWith("events/") ? [{ name: "Pompous Occasion", item: SITE + "/pompous-occasion.html" }] : []).concat([{ name: pageName, item: `${SITE}/${file}` }]);
  }
  const ld = [
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: (file === "index.html" ? [{ name: "Home", item: SITE + "/" }] : [{ name: "Home", item: SITE + "/" }, ...crumbs]).map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.item })) },
    ...jsonld,
  ];
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <script>document.documentElement.classList.add("js")</script>
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}" />
  <meta name="theme-color" content="#07060a" />
  <meta name="color-scheme" content="dark" />${NOINDEX ? '\n  <meta name="robots" content="noindex, nofollow" />' : ""}${file === "404.html" ? `\n  <base href="${BASE_PATH}" />` : ""}
  <link rel="canonical" href="${SITE}/${file === "index.html" ? "" : file}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Edison Awards" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(desc)}" />
  <meta property="og:image" content="${SITE}/${image}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" href="${p}assets/img/logo-transparent.png" />
  <link rel="apple-touch-icon" href="${p}assets/img/logo-transparent.png" />
  <link rel="manifest" href="${p}site.webmanifest" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700;900&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="${p}assets/css/style.css" />
  <script type="application/ld+json">${JSON.stringify(ld.length === 1 ? ld[0] : ld)}</script>
</head>
<body class="${home ? "page-home" : "page-inner"}" data-root="${p}">
  ${home ? `<div class="preloader" id="preloader" aria-hidden="true">
    <div class="preloader__inner">
      <svg class="preloader__star" viewBox="0 0 100 100"><polygon points="50,4 61,38 97,38 68,59 79,94 50,73 21,94 32,59 3,38 39,38"/></svg>
      <span class="preloader__text">EDISON AWARDS</span>
      <div class="preloader__bar"><span></span></div>
    </div>
  </div>` : ""}
  <div class="page-curtain" aria-hidden="true"></div>
  <div class="scroll-progress" id="scrollProgress" aria-hidden="true"></div>
  <div class="cursor-glow" id="cursorGlow" aria-hidden="true"></div>
  <a class="skip-link" href="#main">Skip to content</a>
  <span id="top"></span>
  ${navHtml(p, active, file)}
  <main id="main" tabindex="-1">
${body}
  </main>
  ${footerHtml(p)}
  ${overlays}
  <script src="${p}assets/js/main.js" defer></script>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ shared blocks */
const beams = `<div class="fx-beams" aria-hidden="true"><span class="beam beam--1"></span><span class="beam beam--2"></span><span class="beam beam--3"></span></div>`;

function pageHero({ p, kicker, title, sub = "", crumbs = [], bg = "", extra = "", compact = false }) {
  const crumbHtml = [`<a href="${p}index.html">Home</a>`, ...crumbs.map((c) => (c.href ? `<a href="${p}${c.href}">${esc(c.label)}</a>` : `<span aria-current="page">${esc(c.label)}</span>`))].join('<i aria-hidden="true">/</i>');
  return `
    <section class="page-hero${compact ? " page-hero--compact" : ""}">
      ${bg ? `<div class="page-hero__bg" style="background-image:url('${bg}')" aria-hidden="true"></div>` : ""}
      <canvas class="fx-canvas" data-particles aria-hidden="true"></canvas>
      ${beams}
      <div class="page-hero__shade" aria-hidden="true"></div>
      <div class="container page-hero__inner">
        <nav class="crumbs reveal" aria-label="Breadcrumb">${crumbHtml}</nav>
        ${kicker ? `<p class="kicker reveal" data-delay="80">${kicker}</p>` : ""}
        <h1 class="page-hero__title split">${title}</h1>
        ${sub ? `<p class="page-hero__sub reveal" data-delay="400">${sub}</p>` : ""}
        ${extra}
      </div>
    </section>`;
}

function ctaBand(p, heading = `The 18th Edison Awards <span class="gold-text shimmer">await your vote</span>`) {
  return `
    <section class="cta">
      <div class="cta__glow" aria-hidden="true"></div>
      <div class="container cta__inner reveal">
        <h2>${heading}</h2>
        <p>Help choose this year's honourees. Every vote lights up a star.</p>
        <div class="cta__actions">
          <a href="${p}voting.html" class="btn btn--gold btn--lg magnetic"><span>Vote Now</span>${I.arrow}</a>
          <a href="${p}contact.html" class="btn btn--ghost btn--lg magnetic"><span>Get in touch</span></a>
        </div>
      </div>
    </section>`;
}

const eventCard = (p, e, i = 0) => `
  <article class="ecard reveal" data-type="${e.type}" data-year="${e.year}" data-delay="${(i % 3) * 90}">
    <a href="${p}${e.url}" class="ecard__link" aria-label="${esc(e.title)}">
      <div class="ecard__img"><img src="${p}${thumb(e.cover)}" alt="${esc(e.title)}" loading="lazy" /></div>
      <span class="ecard__year">${e.year}</span>
      <div class="ecard__body">
        <span class="ecard__tag">${e.editionLabel}</span>
        <h3>${esc(e.title)}</h3>
        <p>${esc(e.excerpt)}</p>
        <div class="ecard__meta">
          <span>${I.camera} ${e.photos.length ? `${e.photos.length} photos` : "Cover"}</span>
          <span class="ecard__go">Read story ${I.arrow}</span>
        </div>
      </div>
    </a>
  </article>`;

const photoItem = (p, src, caption, group, i) => `
  <a class="g-item" href="${p}${src}" data-lightbox="${group}" data-caption="${esc(caption)}" style="--i:${i % 12}">
    <img src="${p}${thumb(src)}" alt="${esc(caption)}" loading="lazy" />
    <span class="g-item__zoom" aria-hidden="true">${I.plus}</span>
  </a>`;

const videoCard = (p, v, i) => `
  <button class="vcard reveal" data-video="${esc(v.code)}" data-title="${esc(v.title)}" data-delay="${(i % 4) * 70}">
    <span class="vcard__thumb">
      <img src="${p}${thumb(v.thumb)}" alt="" loading="lazy" />
      <span class="vcard__play">${I.play}</span>
    </span>
    <span class="vcard__title">${esc(v.title)}</span>
  </button>`;

const filterBar = (target, opts) => `
  <div class="filters reveal" role="tablist" data-filter-target="${target}">
    ${opts.map(([v, l], i) => `<button class="filter${i === 0 ? " is-active" : ""}" data-filter="${v}" role="tab" aria-selected="${i === 0}">${l}</button>`).join("")}
  </div>`;

const prose = (paras) => paras.map((t) => `<p>${t}</p>`).join("\n");

/* ================================================================== PAGES */
const pages = [];

/* ---------- HOME ---------- */
{
  const p = "";
  const timeline = events.filter((e) => e.type !== "nominees").map((e) => `
    <li class="tl-item">
      <a class="tl-card" href="${e.url}" draggable="false">
        <div class="tl-card__img"><img src="${thumb(e.cover)}" alt="${esc(e.title)}" loading="lazy" draggable="false"></div>
        <div class="tl-card__body">
          <div class="tl-card__year">${e.year}</div>
          <h3 class="tl-card__title">${esc(e.title)}</h3>
          <span class="tl-card__tag">${e.editionLabel}</span>
        </div>
      </a>
    </li>`).join("");
  const homePhotos = events.slice(0, 6).flatMap((e) => e.photos.slice(0, 3).map((ph) => [ph, e.title])).slice(0, 12);
  const marqueeNames = ["Simran", "Khushbu", "Venkat Prabhu", "Madonna Sebastian", "Arunraja Kamaraj", "Sam CS", "Leon James", "Shanthanu Bhagyaraj", "Baba Bhaskar", "Redin Kingsley", "Shakthisree Gopalan", "Sathish"];
  const marquee = marqueeNames.map((n) => `<span>${n}</span><i>✦</i>`).join("");
  const body = `
    <section class="hero" id="hero">
      <canvas class="fx-canvas" data-particles="dense" aria-hidden="true"></canvas>
      ${beams}
      <div class="hero__vignette" aria-hidden="true"></div>
      <div class="container hero__content">
        <div class="hero__text">
          <p class="eyebrow reveal" data-delay="0"><span class="eyebrow__dot"></span> 18th Annual Edition · Voting Now Open</p>
          <h1 class="hero__title split">The Grandiloquent <span class="gold-text shimmer">Epitome</span> of All <span class="gold-text shimmer">Awards</span></h1>
          <p class="hero__lead reveal" data-delay="600">Honouring the icon father of cinema — Thomas Alva Edison — the Edison Awards strides with an eternal praise for the genius of entertainment and vision.</p>
          <div class="hero__actions reveal" data-delay="800">
            <a href="${p}voting.html" class="btn btn--gold magnetic"><span>Cast Your Vote</span>${I.arrow}</a>
            <a href="video-gallery.html" class="btn btn--ghost magnetic"><span class="btn__play">${I.play}</span><span>Watch Highlights</span></a>
          </div>
        </div>
        <div class="hero__visual reveal" data-delay="300">
          <div class="trophy-orbit" aria-hidden="true">
            <span class="ring ring--1"></span><span class="ring ring--2"></span><span class="ring ring--3"></span>
            <span class="orbit-dot orbit-dot--1"></span><span class="orbit-dot orbit-dot--2"></span>
          </div>
          <div class="hero__logo tilt" data-tilt-max="10">
            <img src="assets/img/logo-transparent.png" alt="Edison Awards golden trophy logo" />
            <span class="hero__logo-glare"></span>
          </div>
        </div>
      </div>
      <a href="#stats" class="scroll-cue" aria-label="Scroll down"><span class="scroll-cue__mouse"><span></span></span><span>Scroll</span></a>
    </section>

    <div class="marquee" aria-label="Stars who graced the Edison Awards"><div class="marquee__track">${marquee}${marquee}</div></div>

    <section class="stats" id="stats">
      <div class="container stats__grid">
        <div class="stat reveal"><div class="stat__num"><span class="counter" data-target="17">0</span><sup>th</sup></div><div class="stat__label">Annual edition held in 2025</div></div>
        <div class="stat reveal" data-delay="120"><div class="stat__num"><span class="counter" data-target="${events.length}">0</span></div><div class="stat__label">Ceremonies &amp; galas since 2008</div></div>
        <div class="stat reveal" data-delay="240"><div class="stat__num"><span class="counter" data-target="${photoTotal}">0</span><sup>+</sup></div><div class="stat__label">Photos in our archive</div></div>
        <div class="stat reveal" data-delay="360"><div class="stat__num"><span class="counter" data-target="9">0</span></div><div class="stat__label">Countries reached by telecast</div></div>
      </div>
    </section>

    <section class="section section--tight vote-teaser">
      <div class="container vote-teaser__grid glass">
        <div class="vote-teaser__poster reveal-left tilt" data-tilt-max="8">
          <img src="assets/media/pages/18-edison-awards.jpg" alt="18th Annual Edison Awards — nominees revealed" loading="lazy" />
        </div>
        <div class="vote-teaser__text">
          <p class="kicker reveal">18th Annual Edison Awards</p>
          <h2 class="section-title reveal">The nominees are <span class="gold-text">revealed</span></h2>
          <p class="reveal">${ballot.length} categories, ${nomineeTotal} nominees — from People's Hero of the Year to Best Debut Director. Your vote decides who takes home the golden Edison.</p>
          <ul class="vote-teaser__cats reveal">${ballot.slice(0, 8).map((c) => `<li><a href="voting.html#cat-${c.id}">${esc(c.category)}</a></li>`).join("")}<li><a href="voting.html">+${ballot.length - 8} more</a></li></ul>
          <div class="btn-row reveal"><a href="voting.html" class="btn btn--gold magnetic"><span>Vote now</span>${I.arrow}</a></div>
        </div>
      </div>
    </section>

    <section class="section about">
      <div class="container about__grid">
        <div class="about__media reveal-left">
          <div class="frame tilt" data-tilt-max="6">
            <img src="${thumb(events.find((e) => e.id === 40).cover)}" alt="Edison Awards stage moment" loading="lazy" />
            <div class="frame__badge"><span class="frame__badge-num">2008</span><span class="frame__badge-label">The journey began with Thirai Isai Viruthu</span></div>
          </div>
          <div class="about__float glass">${I.star}<div><strong>India · Malaysia</strong><span>Global stages for Tamil talent</span></div></div>
        </div>
        <div class="about__text">
          <p class="kicker reveal">Who We Are</p>
          <h2 class="section-title reveal">A token of dedication from a <span class="gold-text">passionate film buff</span></h2>
          <p class="reveal">Films are the most ecstatic food to Selvakumar. Through <strong>mytamilmovie.com</strong>, he and his team bring audiences sensational updates, flash points of events and scrupulous analysis — an impeccable show in Tamil cinema, incisively unbiased on every quotient.</p>
          <p class="reveal">Gossip never impresses us. As one among the fraternity, our motto is not money-minting, but a passionate endeavour — and Edison Awards is its grandest expression.</p>
          <div class="btn-row reveal">
            <a href="who-we-are.html" class="btn btn--ghost magnetic"><span>Our Story</span>${I.arrow}</a>
            <a href="about-ceo.html" class="link-arrow">Meet the CEO ${I.arrow}</a>
          </div>
        </div>
      </div>
    </section>

    <section class="section feature">
      <div class="feature__bg" aria-hidden="true"></div>
      <div class="container">
        <div class="section-head">
          <p class="kicker reveal">Pompous Occasion · Latest Highlight</p>
          <h2 class="section-title reveal">Record-breaking star presence at the <span class="gold-text">17th Edison Awards</span>, Penang</h2>
        </div>
        <div class="feature__grid">
          <article class="feature__card glass reveal-left">
            <div class="feature__meta"><span class="pill">17 May 2025</span><span class="pill pill--outline">Spice Arena, Penang, Malaysia</span></div>
            <p>The grand 17th Annual Edison Awards welcomed an unprecedented number of Tamil film stars to Malaysian soil — the <strong>largest Tamil celebrity gathering ever hosted in the state</strong>.</p>
            <p>Guest of Honour YAB Chow Kon Yeow, Chief Minister of Penang, inaugurated the ceremony. The night's most talked-about highlight: a surprise dance by <strong>Simran and Baba Bhaskar</strong>, and the one-of-a-kind <em>“Dine with Stars”</em> experience.</p>
            <div class="btn-row">
              <a href="${latest.url}" class="btn btn--gold btn--sm magnetic"><span>Read the full story</span>${I.arrow}</a>
              <a href="${latest.url}#photos" class="link-arrow">${latest.photos.length} photos ${I.arrow}</a>
            </div>
          </article>
          <div class="feature__stack reveal-right">
            ${latest.photos.slice(1, 4).map((ph, i) => `<a href="${latest.url}#photos" class="stack-card stack-card--${i + 1}"><img src="${thumb(ph)}" alt="${esc(latest.title)}" loading="lazy" /></a>`).join("")}
          </div>
        </div>
      </div>
    </section>

    <section class="section editions">
      <div class="container">
        <div class="section-head section-head--row">
          <div>
            <p class="kicker reveal">Our Legacy</p>
            <h2 class="section-title reveal">Seventeen editions of <span class="gold-text">pure grandeur</span></h2>
          </div>
          <div class="editions__controls reveal">
            <a href="pompous-occasion.html" class="link-arrow">All editions ${I.arrow}</a>
            <button class="round-btn" data-tl="prev" aria-label="Previous"><svg viewBox="0 0 24 24" class="i-stroke"><path d="M15 6l-6 6 6 6"/></svg></button>
            <button class="round-btn" data-tl="next" aria-label="Next"><svg viewBox="0 0 24 24" class="i-stroke"><path d="M9 6l6 6-6 6"/></svg></button>
          </div>
        </div>
      </div>
      <div class="timeline">
        <div class="timeline__line" aria-hidden="true"><span class="timeline__fill"></span></div>
        <ol class="timeline__track" id="tlTrack">${timeline}</ol>
        <div class="timeline__more container"><button type="button" class="btn btn--ghost" data-tl-more aria-controls="tlTrack" aria-expanded="false">Show all ${events.filter((e) => e.type !== "nominees").length} editions</button></div>
      </div>
    </section>

    <section class="section activities">
      <div class="container">
        <div class="section-head">
          <p class="kicker reveal">Spangled Activities</p>
          <h2 class="section-title reveal">Far beyond the grandeur of <span class="gold-text">an ordinary award show</span></h2>
          <p class="section-sub reveal">From curating nominees to the final curtain call, every detail is palmed into shape by mytamilmovie.com &amp; Pink Ads.</p>
        </div>
        <div class="cards">
          ${[
            [I.star, "Winner Selection", "Criteria and winners across actors, directors, music, comedy, camera, editing, choreography, singing and lyrics — powered by viewer voting."],
            [I.globe, "Global Telecast", "Edited programmes telecast on popular channels across India, Malaysia, Singapore, Sri Lanka, Canada, UK, Australia, Dubai and Europe."],
            [I.music, "Live Performances", "Five hours of continuous programming — speeches, compering, comedy skits and dance by artists from Malaysia, Singapore and Sri Lanka."],
          ].map(([ic, h, t], i) => `<article class="card tilt reveal" data-delay="${i * 100}" data-tilt-max="8"><div class="card__icon">${ic}</div><h3>${h}</h3><p>${t}</p></article>`).join("")}
        </div>
        <div class="center reveal"><a href="spangled-activities.html" class="btn btn--ghost magnetic"><span>Explore all activities</span>${I.arrow}</a></div>
      </div>
    </section>

    <section class="section gallery">
      <div class="container">
        <div class="section-head section-head--row">
          <div>
            <p class="kicker reveal">Gallery</p>
            <h2 class="section-title reveal">Moments that <span class="gold-text">sparkled</span></h2>
          </div>
          <a href="photo-gallery.html" class="btn btn--ghost btn--sm reveal">View all ${photoTotal} photos ${I.arrow}</a>
        </div>
        <div class="masonry">${homePhotos.map(([ph, t], i) => photoItem(p, ph, t, "home", i)).join("")}</div>
      </div>
    </section>

    <section class="section videos-strip">
      <div class="container">
        <div class="section-head section-head--row">
          <div>
            <p class="kicker reveal">Video Gallery</p>
            <h2 class="section-title reveal">On stage, <span class="gold-text">unscripted</span></h2>
          </div>
          <a href="video-gallery.html" class="btn btn--ghost btn--sm reveal">All ${videos.length} videos ${I.arrow}</a>
        </div>
        <div class="vgrid vgrid--4">${videos.slice(0, 4).map((v, i) => videoCard(p, v, i)).join("")}</div>
      </div>
    </section>

    <section class="section quote">
      <div class="container quote__inner">
        <svg class="quote__mark reveal" viewBox="0 0 48 48" aria-hidden="true"><path d="M8 34c0-8 4-14 12-18l2 3c-5 3-7 6-7 10h6v11H8zm19 0c0-8 4-14 12-18l2 3c-5 3-7 6-7 10h6v11H27z"/></svg>
        <blockquote class="reveal">“Thinking should become your capital asset, no matter whatever ups and downs you come across in your life.”</blockquote>
        <p class="quote__src reveal">— Dr. APJ Abdul Kalam</p>
        <a href="about-ceo.html" class="link-arrow reveal">Why this quote defines our CEO ${I.arrow}</a>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["index.html", layout({ file: "index.html",  title: "Edison Awards — The Grandiloquent Epitome of All Awards", desc: "Edison Awards — celebrating excellence in Tamil cinema since 2008, honouring the icon father of cinema, Thomas Alva Edison.", active: "home", body, home: true, jsonld: [{ "@context": "https://schema.org", "@type": "Organization", name: "Edison Awards", url: SITE, logo: SITE + "/assets/img/logo-transparent.png", email: "edisonawards.in@gmail.com", telephone: "+91-44-42611500", address: { "@type": "PostalAddress", streetAddress: "315 K, Ten Square Mall, 64, Jawaharlal Nehru Road, Koyembedu", addressLocality: "Chennai", postalCode: "600107", addressCountry: "IN" } }] })]);
}

/* ---------- WHO WE ARE ---------- */
{
  const p = "";
  const w = P.who_we_are;
  const body = `
    ${pageHero({ p, kicker: "Who We Are", title: `A token of dedication of a <span class="gold-text shimmer">passionate film buff</span>`, sub: "mytamilmovie.com — the force behind the Edison Awards.", crumbs: [{ label: "About" }, { label: "Who We Are" }], bg: thumb(events.find((e) => e.id === 36).cover) })}
    <section class="section">
      <div class="container split-grid">
        <div class="split-grid__media reveal-left">
          <div class="frame tilt" data-tilt-max="6"><img src="${thumb(events.find((e) => e.id === 39).photos[0] || latest.cover)}" alt="Edison Awards ceremony" loading="lazy" /></div>
          <div class="about__float glass">${I.globe}<div><strong>mytamilmovie.com</strong><span>Tamil cinema, unbiased</span></div></div>
        </div>
        <div class="prose">
          <p class="kicker reveal">Our Story</p>
          <h2 class="section-title reveal">Films — the most ecstatic food</h2>
          ${w.paragraphs.map((t) => `<p class="reveal">${t.replace("mytamilmovie.com", '<a href="http://www.mytamilmovie.com" target="_blank" rel="noopener">mytamilmovie.com</a>')}</p>`).join("")}
        </div>
      </div>
    </section>
    <section class="section section--tight">
      <div class="container">
        <div class="section-head center-head">
          <p class="kicker reveal">What sets us apart</p>
          <h2 class="section-title reveal">Values that run the <span class="gold-text">wheels of our team</span></h2>
        </div>
        <div class="cards">
          ${[
            [I.eye, "Incisively Unbiased", "Scrupulous analysis on films and the latest happenings — unbiased on every quotient."],
            [I.shield, "Never Gossip", "Rumours are clarified straight from the concerned celebrities. We never hurt the fraternity we belong to."],
            [I.heart, "Passion, Not Profit", "Our motto is not money-minting, but a passionate endeavour of film buffs — from portal to awards stage."],
          ].map(([ic, h, t], i) => `<article class="card tilt reveal" data-delay="${i * 100}" data-tilt-max="8"><div class="card__icon">${ic}</div><h3>${h}</h3><p>${t}</p></article>`).join("")}
        </div>
      </div>
    </section>
    <section class="section section--tight">
      <div class="container link-tiles">
        <a href="about-ceo.html" class="link-tile glass reveal-left"><span class="kicker">Leadership</span><strong>About our CEO</strong><span class="link-arrow">Read more ${I.arrow}</span></a>
        <a href="pompous-occasion.html" class="link-tile glass reveal-right"><span class="kicker">Legacy</span><strong>${events.length} editions since 2008</strong><span class="link-arrow">Explore ${I.arrow}</span></a>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["who-we-are.html", layout({ file: "who-we-are.html",  title: "Who We Are — Edison Awards", desc: strip(w.paragraphs[0]).slice(0, 155), active: "about", body })]);
}

/* ---------- ABOUT CEO ---------- */
{
  const p = "";
  const c = P.about_ceo;
  const [quote, ...rest] = c.paragraphs;
  const body = `
    ${pageHero({ p, kicker: "About CEO", title: `Thinking as a <span class="gold-text shimmer">capital asset</span>`, sub: "Selvakumar — founder of mytamilmovie.com and CEO of the Edison Awards.", crumbs: [{ label: "About" }, { label: "About CEO" }], bg: "assets/media/pages/who-we-are.thumb.jpg" })}
    <section class="section">
      <div class="container split-grid split-grid--reverse">
        <div class="split-grid__media reveal-right">
          <div class="frame frame--portrait tilt" data-tilt-max="6"><img src="assets/media/pages/who-we-are.jpg" alt="Edison Awards CEO Selvakumar addressing the audience" loading="lazy" /></div>
          <div class="about__float about__float--left glass">${I.trophy}<div><strong>CEO, Edison Awards</strong><span>Media · Trade · Business</span></div></div>
        </div>
        <div class="prose">
          <figure class="pull-quote reveal">
            <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 34c0-8 4-14 12-18l2 3c-5 3-7 6-7 10h6v11H8zm19 0c0-8 4-14 12-18l2 3c-5 3-7 6-7 10h6v11H27z"/></svg>
            <blockquote>${quote}</blockquote>
            <figcaption>— Dr. APJ Abdul Kalam</figcaption>
          </figure>
          ${rest.map((t) => `<p class="reveal">${t.replace("www.mytamilmovie.com", '<a href="http://www.mytamilmovie.com" target="_blank" rel="noopener">www.mytamilmovie.com</a>')}</p>`).join("")}
          <ul class="facts reveal">
            <li><span>${I.news}</span>Media</li><li><span>${I.users}</span>Service</li><li><span>${I.globe}</span>International Trade</li><li><span>${I.trophy}</span>Business</li>
          </ul>
        </div>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["about-ceo.html", layout({ file: "about-ceo.html",  title: "About CEO — Edison Awards", desc: "Meet Selvakumar, CEO of the Edison Awards and founder of mytamilmovie.com.", active: "about", body })]);
}

/* ---------- POMPOUS OCCASION (all editions) ---------- */
{
  const p = "";
  const po = P.pompous_occasion;
  const years = [...new Set(events.map((e) => e.year))];
  const body = `
    ${pageHero({ p, kicker: "Pompous Occasion", title: `An illustration of <span class="gold-text shimmer">passion for cinema</span>`, sub: "Every edition, every star, every story — since 2008.", crumbs: [{ label: "Pompous Occasion" }], bg: thumb(latest.cover), extra: `
      <div class="hero-stats reveal" data-delay="600">
        <div><strong class="counter" data-target="${events.length}">0</strong><span>Ceremonies</span></div>
        <div><strong class="counter" data-target="${events.filter((e) => e.type === "edison").length}">0</strong><span>Edison editions</span></div>
        <div><strong class="counter" data-target="${events.filter((e) => e.type === "tea").length}">0</strong><span>TEA editions</span></div>
        <div><strong class="counter" data-target="${photoTotal}">0</strong><span>Photos</span></div>
      </div>` })}
    <section class="section section--tight">
      <div class="container split-grid">
        <div class="split-grid__media reveal-left"><div class="frame tilt" data-tilt-max="6"><img src="assets/media/pages/pompous.jpg" alt="Edison Awards ceremony" loading="lazy" /></div></div>
        <div class="prose">
          <p class="kicker reveal">Edison Awards</p>
          <h2 class="section-title reveal">The most sought-after awards ceremony across <span class="gold-text">nine countries</span></h2>
          ${po.paragraphs.map((t) => `<p class="reveal">${t}</p>`).join("")}
          <a href="17th-edison-awards.html" class="announce reveal">
            <img src="assets/media/pages/17th-edison-logo.png" alt="" />
            <span><small>Announcement</small><strong>Penang to host the 17th Annual Edison Awards &amp; Film Festival</strong></span>${I.arrow}
          </a>
        </div>
      </div>
    </section>
    <section class="section" id="editions">
      <div class="container">
        <div class="section-head section-head--row">
          <div>
            <p class="kicker reveal">All Editions</p>
            <h2 class="section-title reveal">Browse the <span class="gold-text">archive</span></h2>
          </div>
          <label class="search reveal">${I.search}<input type="search" placeholder="Search editions or years…" data-search="#ecards" aria-label="Search editions" /></label>
        </div>
        ${filterBar("#ecards", [["all", "All"], ["edison", "Edison Awards"], ["tea", "TEA Awards"], ["nominees", "Nominations"]])}
        <div class="year-rail reveal" data-year-target="#ecards" role="group" aria-label="Filter by year">${years.map((y) => `<button type="button" data-year="${y}" aria-pressed="false">${y}</button>`).join("")}</div>
        <div class="ecards" id="ecards">${events.map((e, i) => eventCard(p, e, i)).join("")}</div>
        <p class="results-live sr-only" aria-live="polite"></p>
        <p class="empty-state" hidden>No editions match. <button type="button" data-reset="#ecards">Clear filters</button></p>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["pompous-occasion.html", layout({ file: "pompous-occasion.html",  title: "Pompous Occasion — All Editions | Edison Awards", desc: strip(po.paragraphs[0]).slice(0, 155), active: "occasion", body })]);
}

/* ---------- EVENT DETAIL PAGES ---------- */
events.forEach((e, idx) => {
  const p = "../";
  const newer = events[idx - 1];
  const older = events[idx + 1];
  let paras = [...e.paragraphs];
  let lead = "";
  if (paras.length && strip(paras[0]).length < 170 && paras.length > 1) lead = paras.shift();
  // promote short all-strong paragraphs to subheadings
  const article = paras.map((t) => {
    const plain = strip(t);
    if (/^<strong>[^]*<\/strong>$/.test(t) && plain.length < 110) return `<h2 class="article__h">${t.replace(/<\/?strong>/g, "")}</h2>`;
    return `<p>${t}</p>`;
  }).join("\n");
  const related = events.filter((x) => x !== e && (x.type === e.type || x.year === e.year)).slice(0, 3);
  const body = `
    ${pageHero({ p, kicker: `${e.editionLabel} · ${e.year}`, title: esc(e.title), sub: lead ? strip(lead) : "", crumbs: [{ label: "Pompous Occasion", href: "pompous-occasion.html" }, { label: e.title }], bg: p + thumb(e.cover), extra: `
      <div class="hero-chips reveal" data-delay="600">
        <span>${I.calendar} ${e.year}</span><span>${I.trophy} ${TYPE_LABEL[e.type]}</span>${e.photos.length ? `<a href="#photos">${I.camera} ${e.photos.length} photos</a>` : ""}<button type="button" data-share data-title="${esc(e.title)}">${I.share} Share</button>
      </div>` })}
    <section class="section section--tight">
      <div class="container article-grid">
        <article class="article prose reveal">
          ${article || `<p class="muted">The story of this edition lives on in its pictures — scroll down to relive the evening.</p>`}
        </article>
        <aside class="article-aside">
          <div class="sticky">
            <a class="aside-cover tilt" data-tilt-max="6" href="${p}${e.cover}" data-lightbox="cover" data-caption="${esc(e.title)}">
              <img src="${p}${thumb(e.cover)}" alt="${esc(e.title)}" />
              <span class="g-item__zoom" aria-hidden="true">${I.plus}</span>
            </a>
            <dl class="facts-list glass">
              <div><dt>Event</dt><dd>${esc(e.title)}</dd></div>
              <div><dt>Year</dt><dd>${e.year}</dd></div>
              <div><dt>Edition</dt><dd>${e.editionLabel}</dd></div>
              <div><dt>Photos</dt><dd>${e.photos.length || "—"}</dd></div>
            </dl>
            <a href="${p}voting.html" class="btn btn--gold btn--block magnetic"><span>Vote for the 18th Awards</span>${I.arrow}</a>
          </div>
        </aside>
      </div>
    </section>
    ${e.photos.length ? `
    <section class="section section--tight" id="photos">
      <div class="container">
        <div class="section-head section-head--row">
          <div>
            <p class="kicker reveal">Photo Gallery</p>
            <h2 class="section-title reveal">${esc(e.title)} <span class="gold-text">in pictures</span></h2>
          </div>
          <span class="count-badge reveal">${e.photos.length} photos</span>
        </div>
        <div class="masonry">${e.photos.map((ph, i) => photoItem(p, ph, `${e.title} — ${i + 1}/${e.photos.length}`, e.slug, i)).join("")}</div>
      </div>
    </section>` : ""}
    <section class="section section--tight">
      <div class="container">
        <nav class="pager" aria-label="More editions">
          ${older ? `<a href="${p}${older.url}" class="pager__card reveal-left"><img src="${p}${thumb(older.cover)}" alt="" loading="lazy" /><span><small>${I.back} Previous edition</small><strong>${esc(older.title)}</strong></span></a>` : "<span></span>"}
          ${newer ? `<a href="${p}${newer.url}" class="pager__card pager__card--next reveal-right"><img src="${p}${thumb(newer.cover)}" alt="" loading="lazy" /><span><small>Next edition ${I.arrow}</small><strong>${esc(newer.title)}</strong></span></a>` : "<span></span>"}
        </nav>
        ${related.length ? `<h3 class="related-title reveal">You may also like</h3><div class="ecards ecards--3">${related.map((r, i) => eventCard(p, r, i)).join("")}</div>` : ""}
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push([e.url, layout({ file: e.url,  title: `${e.title} — Edison Awards`, desc: e.excerpt, depth: 1, active: "occasion", body, image: e.cover, jsonld: [{ "@context": "https://schema.org", "@type": "Event", name: e.title, startDate: e.id === 45 ? "2025-05-17" : String(e.year), eventStatus: "https://schema.org/EventScheduled", image: SITE + "/" + e.cover, description: e.excerpt, organizer: { "@type": "Organization", name: "Edison Awards", url: SITE }, ...(e.id === 45 ? { location: { "@type": "Place", name: "Spice Arena", address: "Penang, Malaysia" } } : {}) }] })]);
});

/* ---------- 17th EDISON AWARDS ANNOUNCEMENT ---------- */
{
  const p = "";
  const n = P.nth_edison_awards;
  const paras = n.paragraphs;
  const highlights = paras.filter((t) => strip(t).startsWith("•")).map((t) => {
    const s = strip(t).replace(/^•\s*/, "");
    const [h, ...r] = s.split(":");
    return [h.trim(), r.join(":").trim()];
  });
  const normal = paras.filter((t) => !strip(t).startsWith("•"));
  const subheads = new Set(["A Dual Celebration: Award Show and Film Festival", "Highlights of the Evening", "A Celebration of Creativity and Vision"]);
  let hlInserted = false;
  const html = normal.map((t) => {
    const s = strip(t);
    if (subheads.has(s)) {
      if (s === "Highlights of the Evening") {
        hlInserted = true;
        return `<h2 class="article__h">${s}</h2><div class="hl-grid">${highlights.map(([h, d], i) => `<div class="hl reveal" data-delay="${i * 80}"><span class="hl__n">0${i + 1}</span><h3 class="hl__title">${esc(h)}</h3><p>${esc(d)}</p></div>`).join("")}</div>`;
      }
      return `<h2 class="article__h">${s}</h2>`;
    }
    return `<p>${t}</p>`;
  }).join("\n");
  const body = `
    ${pageHero({ p, kicker: "Announcement · Penang 2025", title: `Penang to host the <span class="gold-text shimmer">17th Annual Edison Awards</span> &amp; Film Festival`, sub: "A night of cinematic brilliance — 17 May 2025, Spice Arena.", crumbs: [{ label: "Pompous Occasion", href: "pompous-occasion.html" }, { label: "17th Edison Awards" }], bg: thumb(latest.cover), extra: `
      <div class="countdown reveal" data-delay="600">
        <div><strong>17</strong><span>May 2025</span></div><div><strong>10K</strong><span>Expected fans</span></div><div><strong>17th</strong><span>Edition</span></div>
      </div>` })}
    <section class="section section--tight">
      <div class="container article-grid">
        <article class="article prose reveal">${html}</article>
        <aside class="article-aside"><div class="sticky">
          <div class="aside-logo tilt" data-tilt-max="8"><img src="assets/media/pages/17th-edison-logo.png" alt="17th Edison Awards logo" /></div>
          <a class="aside-cover" href="assets/media/pages/17th-voting-closed.jpg" data-lightbox="poster17" data-caption="17th Annual Edison Awards — polls closed, verdict on 17 May 2025 at Spice Arena, Penang">
            <img src="assets/media/pages/17th-voting-closed.jpg" alt="17th Edison Awards poster: polls are now closed, verdict on 17 May 2025, Spice Arena, Penang, Malaysia" loading="lazy" />
            <span class="g-item__zoom" aria-hidden="true">${I.plus}</span>
          </a>
          <a href="${latest.url}" class="announce">
            <img src="${thumb(latest.cover)}" alt="" />
            <span><small>How it went</small><strong>Read the 17th Edison Awards report</strong></span>${I.arrow}
          </a>
        </div></aside>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["17th-edison-awards.html", layout({ file: "17th-edison-awards.html",  title: "17th Annual Edison Awards & Film Festival, Penang — Edison Awards", desc: strip(normal[0]).slice(0, 155), active: "occasion", body })]);
}

/* ---------- SPANGLED ACTIVITIES ---------- */
{
  const p = "";
  const L = P.spangled_activities.list.map(strip);
  const process = [L[0], L[1], L[2], "Arranging telecast of the edited version of the entire programme — three hours on popular private channels"];
  const channels = L.slice(3, 12).map((s) => s.replace(/^Arranging.*channels\s*/, "")).map((s) => s.split(/\s*[-–]\s*/).map((x) => x.trim()));
  const roles = L.slice(14);
  const body = `
    ${pageHero({ p, kicker: "Spangled Activities", title: `Far beyond the grandeur of <span class="gold-text shimmer">any award function</span>`, sub: "A long-running process, palmed into perfect shape — from committee to curtain call.", crumbs: [{ label: "Spangled Activities" }], bg: "assets/media/pages/spangled.thumb.jpg" })}
    <section class="section section--tight">
      <div class="container">
        <div class="section-head center-head">
          <p class="kicker reveal">The Process</p>
          <h2 class="section-title reveal">How an Edison night <span class="gold-text">comes alive</span></h2>
        </div>
        <ol class="steps">
          ${process.map((s, i) => `<li class="step reveal" data-delay="${i * 120}"><span class="step__num">${String(i + 1).padStart(2, "0")}</span><p>${esc(s)}</p></li>`).join("")}
        </ol>
      </div>
    </section>
    <section class="section section--tight">
      <div class="container broadcast glass reveal">
        <div class="broadcast__text">
          <p class="kicker">Global Telecast</p>
          <h2 class="section-title">Broadcast across <span class="gold-text">${channels.length} regions</span></h2>
          <p>An edited three-hour version of the ceremony reaches Tamil audiences worldwide through leading channels.</p>
          <div class="broadcast__stat"><strong class="counter" data-target="5">0</strong><span>hours of continuous programmes — speeches, award distribution, compering, comedy skits and advertisements.</span></div>
        </div>
        <div class="globe-wrap" aria-hidden="true"><div class="globe"><span></span><span></span><span></span></div></div>
        <ul class="channels">
          ${channels.map(([c, r], i) => `<li class="reveal" data-delay="${i * 60}"><span class="channels__icon">${I.tv}</span><strong>${esc(c)}</strong><small>${esc(r || "")}</small></li>`).join("")}
        </ul>
      </div>
    </section>
    <section class="section section--tight">
      <div class="container split-grid">
        <div class="prose">
          <p class="kicker reveal">Our Role</p>
          <h2 class="section-title reveal">mytamilmovie.com &amp; <span class="gold-text">Pink Ads</span></h2>
          <p class="reveal">${P.spangled_activities.paragraphs[2]}</p>
          <p class="reveal muted">${esc(L[13])}</p>
        </div>
        <div class="split-grid__media reveal-right"><div class="frame tilt" data-tilt-max="6"><img src="${thumb(events.find((e) => e.id === 44).photos[2] || latest.cover)}" alt="Edison Awards performance" loading="lazy" /></div></div>
      </div>
      <div class="container">
        <ul class="role-grid">
          ${roles.map((r, i) => `<li class="reveal" data-delay="${(i % 4) * 70}"><span>${String(i + 1).padStart(2, "0")}</span>${esc(r.replace(/mytamilmovie\.com/, "mytamilmovie.com"))}</li>`).join("")}
        </ul>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["spangled-activities.html", layout({ file: "spangled-activities.html",  title: "Spangled Activities — Edison Awards", desc: "From winner selection to global telecast — everything that goes into an Edison Awards night.", active: "activities", body })]);
}

/* ---------- PUBLICITY (5 pages) ---------- */
{
  const p = "";
  const text = P.publicity_promotions.paragraphs[0].replace("www.pinkads.in", '<a href="http://www.pinkads.in" target="_blank" rel="noopener">www.pinkads.in</a>');
  const tabs = [
    ["publicity-promotions.html", "Publicity Promotions", I.megaphone, "Seen across the city, <span class=\"gold-text shimmer\">heard across the airwaves</span>", "Print, electronic, TV, FM and on-ground — the full publicity machine behind every edition."],
    ["press-releases.html", "Press Releases", I.news, "Official word from <span class=\"gold-text shimmer\">the Edison stage</span>", "Announcements and event reports from every edition."],
    ["bus-back-panels.html", "Bus Back Panels", I.bus, "Campaigns that <span class=\"gold-text shimmer\">move with the city</span>", "Bus back panels carry the Edison Awards across Chennai's busiest routes."],
    ["petrol-stations.html", "Petrol Stations", I.fuel, "Road shows <span class=\"gold-text shimmer\">at every pit stop</span>", "Petrol station road shows put the awards right where audiences pause."],
    ["hoardings.html", "Hoardings", I.board, "Larger than life, <span class=\"gold-text shimmer\">just like our stars</span>", "Hoardings that turn the skyline into a celebration of cinema."],
  ];
  const media = [["Print Media", I.news], ["Electronic Media", I.tv], ["TV Channels", I.tv], ["FM Radio", I.music], ["Bunting", I.board], ["Bus Back Panels", I.bus], ["Petrol Station Road Shows", I.fuel], ["Hoardings", I.board]];
  for (const [file, label, icon, title, sub] of tabs) {
    const isPress = file === "press-releases.html";
    const releases = isPress ? [
      { url: "17th-edison-awards.html", img: "assets/media/pages/17th-edison-logo.png", title: "Penang to Host 17th Annual Edison Awards and Film Festival", tag: "Announcement · 2025", ex: strip(P.nth_edison_awards.paragraphs[0]) },
      ...events.filter((e) => e.paragraphs.length > 1).map((e) => ({ url: e.url, img: thumb(e.cover), title: strip(e.paragraphs[0]).length < 170 ? strip(e.paragraphs[0]).replace(/[:;.]$/, "") : e.title, tag: `${e.title}`, ex: e.excerpt })),
    ] : [];
    const body = `
      ${pageHero({ p, kicker: label, title, sub, crumbs: [{ label: "Publicity", href: "publicity-promotions.html" }, { label }], bg: "assets/media/pages/publicity.thumb.jpg" })}
      <div class="tabs-wrap"><nav class="container tabs" aria-label="Publicity sections">
        ${tabs.map(([f, l, ic]) => `<a href="${f}" class="tab${f === file ? " is-active" : ""}"${f === file ? ' aria-current="page"' : ""}>${ic}<span>${l}</span></a>`).join("")}
      </nav></div>
      ${isPress ? `
      <section class="section section--tight">
        <div class="container">
          <div class="press-list">
            ${releases.map((r, i) => `
            <a href="${r.url}" class="press reveal" data-delay="${(i % 3) * 80}">
              <span class="press__img"><img src="${r.img}" alt="" loading="lazy" /></span>
              <span class="press__body"><small>${esc(r.tag)}</small><strong>${esc(r.title)}</strong><span>${esc(truncate(r.ex, 180))}</span></span>
              <span class="press__go">${I.arrow}</span>
            </a>`).join("")}
          </div>
        </div>
      </section>` : `
      <section class="section section--tight">
        <div class="container split-grid">
          <div class="split-grid__media reveal-left">
            <div class="frame tilt" data-tilt-max="6"><img src="assets/media/pages/publicity.jpg" alt="Edison Awards publicity" loading="lazy" /></div>
            <div class="about__float glass">${icon}<div><strong>${label}</strong><span>Powered by Pink Ads</span></div></div>
          </div>
          <div class="prose">
            <p class="kicker reveal">Pink Ads</p>
            <h2 class="section-title reveal">Effective publicity that <span class="gold-text">draws the crowd</span></h2>
            <p class="reveal">${text}</p>
          </div>
        </div>
      </section>
      <section class="section section--tight">
        <div class="container">
          <div class="section-head center-head"><p class="kicker reveal">Channels</p><h2 class="section-title reveal">Every medium, <span class="gold-text">one spotlight</span></h2></div>
          <ul class="media-grid">${media.map(([m, ic], i) => `<li class="card tilt reveal${m === label || (label === "Petrol Stations" && m.startsWith("Petrol")) ? " is-current" : ""}" data-delay="${i * 60}" data-tilt-max="10"><div class="card__icon">${ic}</div><h3>${m}</h3></li>`).join("")}</ul>
        </div>
      </section>`}
      ${ctaBand(p)}`;
    pages.push([file, layout({ file: file,  title: `${label} — Edison Awards`, desc: strip(P.publicity_promotions.paragraphs[0]).slice(0, 155), active: "publicity", body })]);
  }
}

/* ---------- PHOTO GALLERY ---------- */
{
  const p = "";
  const albums = events.filter((e) => e.photos.length);
  const body = `
    ${pageHero({ p, kicker: "Photo Gallery", title: `Every frame, <span class="gold-text shimmer">a memory</span>`, sub: `${photoTotal} photographs across ${albums.length} albums — from 2008 to today.`, crumbs: [{ label: "Gallery" }, { label: "Photo Gallery" }], bg: thumb(albums[1].photos[0]) })}
    <section class="section section--tight">
      <div class="container">
        <div class="section-head section-head--row">
          <div><p class="kicker reveal">Albums</p><h2 class="section-title reveal">Choose an <span class="gold-text">edition</span></h2></div>
          <a href="video-gallery.html" class="btn btn--ghost btn--sm reveal">${I.play} Video Gallery</a>
        </div>
        ${filterBar("#albums", [["all", "All"], ["edison", "Edison Awards"], ["tea", "TEA Awards"], ["nominees", "Nominations"]])}
        <div class="albums" id="albums">
          ${albums.map((e, i) => `
          <a href="${e.url}#photos" class="album reveal" data-type="${e.type}" data-delay="${(i % 4) * 70}">
            <span class="album__stack">
              ${e.photos.slice(0, 3).reverse().map((ph) => `<img src="${thumb(ph)}" alt="" loading="lazy" />`).join("")}
            </span>
            <span class="album__body"><small>${e.year} · ${e.editionLabel}</small><strong>${esc(e.title)}</strong><span class="album__count">${I.camera} ${e.photos.length} photos</span></span>
          </a>`).join("")}
        </div>
      </div>
    </section>
    <section class="section section--tight">
      <div class="container">
        <div class="section-head"><p class="kicker reveal">Highlights</p><h2 class="section-title reveal">Recent <span class="gold-text">moments</span></h2></div>
        <div class="masonry">${albums.slice(0, 4).flatMap((e) => e.photos.slice(0, 6).map((ph) => [ph, e.title])).map(([ph, t], i) => photoItem(p, ph, t, "highlights", i)).join("")}</div>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["photo-gallery.html", layout({ file: "photo-gallery.html",  title: "Photo Gallery — Edison Awards", desc: `${photoTotal} photographs from every Edison Awards and TEA Awards edition.`, active: "gallery", body })]);
}

/* ---------- VIDEO GALLERY ---------- */
{
  const p = "";
  const [feat, ...rest] = videos;
  const body = `
    ${pageHero({ p, kicker: "Video Gallery", title: `Speeches, songs &amp; <span class="gold-text shimmer">stage fire</span>`, sub: `${videos.length} unforgettable moments from the Edison Awards stage.`, crumbs: [{ label: "Gallery" }, { label: "Video Gallery" }], bg: thumb(feat.thumb) })}
    <section class="section section--tight">
      <div class="container">
        <button class="vfeature reveal" data-video="${esc(feat.code)}" data-title="${esc(feat.title)}">
          <img src="${feat.thumb}" alt="" />
          <span class="vfeature__shade"></span>
          <span class="vcard__play vcard__play--lg">${I.play}</span>
          <span class="vfeature__body"><small>Featured</small><strong>${esc(feat.title)}</strong></span>
        </button>
        <div class="section-head section-head--row vhead">
          <div><p class="kicker reveal">All Videos</p><h2 class="section-title reveal">Press play on <span class="gold-text">the stars</span></h2></div>
          <label class="search reveal">${I.search}<input type="search" placeholder="Search by star or moment…" data-search="#vgrid" aria-label="Search videos" /></label>
        </div>
        <div class="vgrid" id="vgrid">${rest.map((v, i) => videoCard(p, v, i)).join("")}</div>
        <p class="results-live sr-only" aria-live="polite"></p>
        <p class="empty-state" hidden>No videos match. <button type="button" data-reset="#vgrid">Clear search</button></p>
        <div class="center reveal"><a href="https://www.youtube.com/results?search_query=edison+awards+tamil" target="_blank" rel="noopener" class="btn btn--ghost">More on YouTube ${I.ext}</a></div>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["video-gallery.html", layout({ file: "video-gallery.html",  title: "Video Gallery — Edison Awards", desc: "Watch speeches, performances and unforgettable moments from the Edison Awards stage.", active: "gallery", body })]);
}

/* ---------- CONTACT (self-contained form; nothing is sent anywhere) ---------- */
{
  const p = "";
  const body = `
    ${pageHero({ p, kicker: "Contact Us", title: `Let's make the next night <span class="gold-text shimmer">unforgettable</span>`, sub: "Sponsorships, partnerships, media and participation enquiries — we'd love to hear from you.", crumbs: [{ label: "About" }, { label: "Contact Us" }], compact: true })}
    <section class="section section--tight">
      <div class="container contact-layout">
        <div class="contact-info">
          <a href="tel:+914442611500" class="contact-card tilt reveal" data-tilt-max="8"><span class="card__icon">${I.phone}</span><small>Call us</small><strong>+91 44 42611500</strong></a>
          <div class="contact-card reveal" data-delay="100"><span class="card__icon">${I.mail}</span><small>Email us</small><strong>${EMAIL}</strong>
            <button type="button" class="copy-btn" data-copy="${EMAIL}">${I.copy}<span>Copy address</span></button></div>
          <div class="contact-card reveal" data-delay="200"><span class="card__icon">${I.pin}</span><small>Visit us</small><strong>315 K, Ten Square Mall, 64, Jawaharlal Nehru Road, Koyembedu, Chennai – 600 107, India</strong>
            <a class="copy-btn" href="https://www.google.com/maps/search/?api=1&query=Ten+Square+Mall+Koyembedu+Chennai" target="_blank" rel="noopener">${I.pin}<span>Open in Maps</span></a></div>
        </div>
        <div class="contact-form-wrap glass reveal" data-delay="150">
          <form class="contact-form" id="contactForm" novalidate>
            <h2 class="contact-form__title">Send us a message</h2>
            <p class="muted contact-form__lead">We usually reply within two working days.</p>
            <div class="field-row">
              <div class="field"><label for="cf-name">Full name</label><input id="cf-name" name="name" type="text" autocomplete="name" required minlength="2" /><span class="field__error" aria-live="polite"></span></div>
              <div class="field"><label for="cf-email">Email</label><input id="cf-email" name="email" type="email" autocomplete="email" required /><span class="field__error" aria-live="polite"></span></div>
            </div>
            <div class="field-row">
              <div class="field"><label for="cf-phone">Phone <span class="opt">(optional)</span></label><input id="cf-phone" name="phone" type="tel" autocomplete="tel" pattern="[0-9+()\\-\\s]{7,}" /><span class="field__error" aria-live="polite"></span></div>
              <div class="field"><label for="cf-topic">Topic</label>
                <select id="cf-topic" name="topic" required>
                  <option value="">Choose a topic…</option>
                  <option>Sponsorship &amp; partnerships</option>
                  <option>Media &amp; press</option>
                  <option>Tickets &amp; attendance</option>
                  <option>Nominations &amp; voting</option>
                  <option>Something else</option>
                </select><span class="field__error" aria-live="polite"></span></div>
            </div>
            <div class="field"><label for="cf-msg">Message</label><textarea id="cf-msg" name="message" rows="5" required minlength="10" maxlength="1500"></textarea><span class="field__count" aria-hidden="true">0 / 1500</span><span class="field__error" aria-live="polite"></span></div>
            <button type="submit" class="btn btn--gold btn--block magnetic"><span>Send message</span>${I.arrow}</button>
            <p class="ballot-note form-note">${I.shield}<span>Preview mode: messages are kept in this browser only and are not sent anywhere.</span></p>
          </form>
          <div class="contact-done" hidden tabindex="-1">
            <div class="done-badge" aria-hidden="true">${I.star}</div>
            <h2 class="section-title">Message received</h2>
            <p class="muted" data-contact-done></p>
            <button type="button" class="btn btn--ghost" data-contact-again>Send another message</button>
          </div>
        </div>
      </div>
      <div class="container map-wrap reveal">
        <iframe title="Map — Ten Square Mall, Koyembedu, Chennai" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://www.google.com/maps?q=Ten+Square+Mall,+Koyembedu,+Chennai&output=embed"></iframe>
      </div>
    </section>
    ${ctaBand(p)}`;
  pages.push(["contact.html", layout({ file: "contact.html", title: "Contact Us — Edison Awards", desc: "Contact the Edison Awards team in Koyembedu, Chennai.", active: "about", body })]);
}

/* ---------- VOTING (18th Edison Awards ballot — demo, stored locally) ---------- */
{
  const p = "";
  const body = `
    ${pageHero({ p, kicker: "18th Annual Edison Awards · Nominees Revealed", title: `Cast your vote for <span class="gold-text shimmer">Tamil cinema's finest</span>`, sub: `${ballot.length} categories · ${nomineeTotal} nominees. Choose one favourite in each category, review your ballot, and submit.`, crumbs: [{ label: "Vote Now" }], bg: "assets/media/pages/18-edison-awards.jpg", extra: `
      <div class="vote-hero reveal" data-delay="600">
        <div class="vote-meter" role="group" aria-label="Ballot progress">
          <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="52" class="vote-meter__arc" data-ballot-arc/></svg>
          <div class="vote-meter__text"><strong data-ballot-count>0</strong><span>of ${ballot.length} voted</span></div>
        </div>
        <div class="btn-row">
          <a href="#ballot" class="btn btn--gold magnetic"><span>Start voting</span>${I.arrow}</a>
          <button type="button" class="btn btn--ghost magnetic" data-ballot-review><span>Review ballot</span></button>
        </div>
      </div>` })}
    <section class="section section--tight ballot-wrap" id="ballot" data-ballot data-total="${ballot.length}">
      <div class="container ballot-grid">
        <aside class="ballot-nav" aria-label="Categories">
          <div class="ballot-nav__inner">
            <p class="ballot-nav__title">Categories</p>
            <ol>
              ${ballot.map((c) => `<li><a href="#cat-${c.id}" data-cat-link="${c.id}"><span class="ballot-nav__tick" aria-hidden="true"></span><span>${esc(c.category)}</span></a></li>`).join("")}
            </ol>
          </div>
        </aside>
        <div class="ballot-main">
          <div class="ballot-tools">
            <label class="search">${I.search}<input type="search" placeholder="Find a nominee or film…" data-ballot-search aria-label="Find a nominee or film" /></label>
            <div class="poster-card">
              <img src="assets/media/pages/18-edison-awards.jpg" alt="18th Annual Edison Awards — nominees revealed, vote here" loading="lazy" />
            </div>
          </div>
          <p class="ballot-note">${I.shield}<span>This is a preview ballot: your choices are saved only in this browser and are not sent anywhere.</span></p>
          <form id="ballotForm" class="ballot-form" onsubmit="return false">
            ${ballot.map((c, ci) => `
            <fieldset class="ballot-cat" id="cat-${c.id}" data-cat="${c.id}">
              <legend class="ballot-cat__head">
                <span class="ballot-cat__num">${String(ci + 1).padStart(2, "0")}</span>
                <span class="ballot-cat__name">${esc(c.category)}</span>
                <span class="ballot-cat__meta">${c.nominees.length} nominees</span>
              </legend>
              <div class="nominees">
                ${c.nominees.map((n, ni) => `
                <label class="nominee" data-search-text="${esc((n.who + " " + n.work + " " + c.category).toLowerCase())}">
                  <input type="radio" name="${c.id}" value="${esc(n.name)}" />
                  <span class="nominee__img">${n.img ? `<img src="${n.img}" alt="" loading="lazy" />` : ""}<span class="nominee__check" aria-hidden="true"><svg viewBox="0 0 24 24" class="i-stroke"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></span>
                  <span class="nominee__body"><strong>${esc(n.who)}</strong>${n.work ? `<small>${esc(n.work)}</small>` : ""}</span>
                </label>`).join("")}
              </div>
            </fieldset>`).join("")}
          </form>
          <p class="empty-state" data-ballot-empty hidden>No nominees match. <button type="button" data-ballot-clear-search>Clear search</button></p>
        </div>
      </div>
    </section>
    <div class="ballot-bar" data-ballot-bar>
      <div class="container ballot-bar__inner">
        <div class="ballot-bar__progress">
          <span><strong data-ballot-count>0</strong> / ${ballot.length} categories voted</span>
          <span class="ballot-bar__track"><span data-ballot-fill></span></span>
        </div>
        <button type="button" class="btn btn--gold btn--sm" data-ballot-review>Review &amp; submit ${I.arrow}</button>
      </div>
    </div>
    <div class="vmodal ballot-review" id="ballotReview" role="dialog" aria-modal="true" aria-labelledby="reviewTitle" hidden>
      <div class="ballot-review__panel">
        <button class="icon-btn ballot-review__close" data-review-close aria-label="Close review">×</button>
        <div class="ballot-review__view" data-view="review">
          <p class="kicker">Your ballot</p>
          <h2 id="reviewTitle" class="section-title">Review your picks</h2>
          <p class="muted" data-review-summary></p>
          <ol class="review-list" data-review-list></ol>
          <div class="btn-row">
            <button type="button" class="btn btn--gold" data-ballot-submit>Submit ballot ${I.arrow}</button>
            <button type="button" class="btn btn--ghost" data-review-close>Keep voting</button>
            <button type="button" class="link-arrow ballot-reset" data-ballot-reset>Clear all picks</button>
          </div>
        </div>
        <div class="ballot-review__view" data-view="done" hidden>
          <div class="done-badge" aria-hidden="true">${I.star}</div>
          <h2 class="section-title">Thank you for voting!</h2>
          <p class="muted" data-done-summary></p>
          <p class="ballot-note">${I.shield}<span>Preview mode: your ballot was saved in this browser only. You can change your picks at any time.</span></p>
          <div class="btn-row center">
            <button type="button" class="btn btn--gold" data-review-close>Done</button>
            <a href="pompous-occasion.html" class="btn btn--ghost">Explore past editions</a>
          </div>
        </div>
      </div>
    </div>`;
  pages.push(["voting.html", layout({ file: "voting.html", title: "Vote Now — 18th Edison Awards", desc: `Vote for the 18th Annual Edison Awards: ${ballot.length} categories and ${nomineeTotal} nominees across Tamil cinema.`, active: "vote", body, image: "assets/media/pages/18-edison-awards.jpg" })]);
}

/* ---------- 404 ---------- */
{
  const body = `
    <section class="hero hero--404">
      <canvas class="fx-canvas" data-particles="dense" aria-hidden="true"></canvas>${beams}
      <div class="container center-404">
        <p class="kicker">Error 404</p>
        <h1 class="big-404 gold-text shimmer">404</h1>
        <p class="hero__lead">This scene didn't make the final cut. Let's get you back to the show.</p>
        <div class="btn-row center"><a href="index.html" class="btn btn--gold magnetic">Back to Home ${I.arrow}</a><a href="pompous-occasion.html" class="btn btn--ghost magnetic">Browse Editions</a></div>
      </div>
    </section>`;
  pages.push(["404.html", layout({ file: "404.html",  title: "Page not found — Edison Awards", desc: "Page not found.", body })]);
}

/* ------------------------------------------------------------------ search index */
const searchIndex = [
  ...pages.filter(([f]) => !f.startsWith("events/") && f !== "404.html").map(([f, html]) => ({
    t: (html.match(/<title>([^<]+)<\/title>/) || [])[1].split(" — ")[0].split(" | ")[0].replace(/&amp;/g, "&"),
    u: f, k: "Page",
    d: (html.match(/<meta name="description" content="([^"]*)"/) || [])[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').slice(0, 110),
  })),
  ...events.map((e) => ({ t: e.title, u: e.url, k: e.editionLabel, d: e.excerpt.slice(0, 110), x: e.paragraphs.map(strip).join(" ").slice(0, 3000), y: e.year, img: thumb(e.cover) })),
  ...videos.map((v) => ({ t: v.title, u: "video-gallery.html", k: "Video", v: v.code, img: thumb(v.thumb) })),
  ...ballot.flatMap((c) => c.nominees.map((n) => ({ t: n.who, u: `voting.html#cat-${c.id}`, k: "Nominee", d: `${c.category}${n.work ? " · " + n.work : ""}`, img: n.img }))),
];

/* ------------------------------------------------------------------ write */
fs.rmSync(path.join(ROOT, "events"), { recursive: true, force: true });
for (const [file, html] of pages) write(file, html);
write("assets/data/search.json", JSON.stringify(searchIndex));
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.filter(([f]) => f !== "404.html").map(([f]) => `  <url><loc>${SITE}/${f === "index.html" ? "" : f}</loc></url>`).join("\n")}
</urlset>
`);
write("robots.txt", NOINDEX ? "User-agent: *\nDisallow: /\n" : `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
write(".nojekyll", "");
write("site.webmanifest", JSON.stringify({ name: "Edison Awards", short_name: "Edison", start_url: "/", display: "standalone", background_color: "#07060a", theme_color: "#07060a", icons: [{ src: "assets/img/logo-transparent.png", sizes: "705x512", type: "image/png" }] }, null, 2));
console.log(`Built ${pages.length} pages (${events.length} events, ${videos.length} videos, ${photoTotal} photos), search index ${searchIndex.length} entries.`);
