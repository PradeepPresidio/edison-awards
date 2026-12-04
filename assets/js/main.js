/* Edison Awards — shared interactions for every page.
   Progressive enhancement: all content is readable without this script (see `.js` gating in CSS). */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const root = document.body.dataset.root || "";
  const mq = (q) => window.matchMedia(q);
  const reduceMotion = mq("(prefers-reduced-motion: reduce)").matches;
  const finePointer = mq("(hover: hover) and (pointer: fine)").matches;
  const isMobileNav = () => mq("(max-width: 1080px)").matches;
  const html = document.documentElement;

  /* ---------- Scroll lock & focus trap (shared by every overlay) ---------- */
  let locks = 0;
  const lockScroll = (on) => { locks = Math.max(0, locks + (on ? 1 : -1)); html.classList.toggle("no-scroll", locks > 0); };
  const FOCUSABLE = 'a[href], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])';
  const trap = (container, e) => {
    if (e.key !== "Tab") return;
    const items = $$(FOCUSABLE, container).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  /* ---------- Toast ---------- */
  const toastEl = $("#toast");
  let toastTimer;
  const toast = (msg) => {
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-on"), 2400);
  };

  /* ---------- Split headline words for the staggered reveal ---------- */
  $$(".split").forEach((el) => {
    let n = 0;
    const label = el.textContent.replace(/\s+/g, " ").trim();
    const walk = (node, gold) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === 3) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) return frag.appendChild(document.createTextNode(" "));
            const w = document.createElement("span");
            w.className = "word" + (gold ? " gold-text shimmer" : "");
            w.style.transitionDelay = `${120 + n++ * 70}ms`;
            w.textContent = part;
            w.setAttribute("aria-hidden", "true");
            frag.appendChild(w);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1) {
          const g = gold || child.classList.contains("gold-text");
          child.classList.remove("gold-text", "shimmer");
          walk(child, g);
        }
      });
    };
    walk(el, false);
    el.setAttribute("aria-label", label);
  });

  /* ---------- Preloader (home, once per session) & page ready ---------- */
  const pre = $("#preloader");
  let readyDone = false;
  const ready = () => {
    if (readyDone) return;
    readyDone = true;
    if (pre) { pre.classList.add("is-done"); setTimeout(() => pre.remove(), 900); }
    html.classList.remove("is-loading");
    requestAnimationFrame(() => document.body.classList.add("is-ready"));
    $$(".hero .reveal, .page-hero .reveal").forEach((el) => el.classList.add("is-visible"));
  };
  if (pre && !sessionStorage.getItem("ea-seen") && !reduceMotion) {
    sessionStorage.setItem("ea-seen", "1");
    html.classList.add("is-loading");
    const t0 = performance.now();
    window.addEventListener("load", () => setTimeout(ready, Math.max(0, 1300 - (performance.now() - t0))));
    setTimeout(ready, 3500);
  } else {
    pre && pre.remove();
    requestAnimationFrame(() => requestAnimationFrame(ready));
  }

  /* ---------- Page transition curtain ---------- */
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || reduceMotion || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === "_blank" || a.hasAttribute("download") || a.hasAttribute("data-lightbox")) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
    if (url.pathname === location.pathname) return; // same-page anchors scroll natively
    e.preventDefault();
    document.body.classList.add("is-leaving");
    setTimeout(() => (location.href = a.href), 320);
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) document.body.classList.remove("is-leaving"); });

  $$(".js-year").forEach((el) => (el.textContent = new Date().getFullYear()));

  /* ---------- Header: scroll state, progress, back-to-top ring ---------- */
  const nav = $("#nav");
  const progress = $("#scrollProgress");
  const backTop = $("#backTop");
  const ring = $("#backTopRing");
  const RING = 2 * Math.PI * 21;
  ring.style.strokeDasharray = RING;
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const pct = max > 0 ? y / max : 0;
    nav.classList.toggle("is-scrolled", y > 40);
    progress.style.transform = `scaleX(${pct})`;
    ring.style.strokeDashoffset = RING * (1 - pct);
    backTop.classList.toggle("is-on", y > window.innerHeight * 0.9);
  };
  window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
  backTop.addEventListener("click", (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    $("#main").focus({ preventScroll: true });
  });

  /* ---------- Navigation: mobile menu + dropdowns ---------- */
  const toggle = $("#navToggle");
  const menu = $("#navLinks");
  const setMenu = (open) => {
    if (open === menu.classList.contains("is-open")) return;
    menu.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.body.classList.toggle("menu-open", open);
    lockScroll(open);
    if (open) setTimeout(() => $(".nav__link", menu)?.focus(), 350);
  };
  toggle.addEventListener("click", () => setMenu(!menu.classList.contains("is-open")));
  $("#nav").addEventListener("keydown", (e) => { if (menu.classList.contains("is-open")) trap($("#nav"), e); });
  window.addEventListener("resize", () => { if (!isMobileNav()) setMenu(false); });

  const closeSubs = (except) => $$(".nav__item.has-sub.is-open").forEach((li) => {
    if (li === except) return;
    li.classList.remove("is-open");
    $$("[aria-expanded]", li).forEach((b) => b.setAttribute("aria-expanded", "false"));
  });
  $$(".nav__item.has-sub").forEach((li) => {
    const btns = $$(".sub-toggle, .nav__link--btn", li);
    btns.forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault();
      const open = !li.classList.contains("is-open");
      closeSubs(li);
      li.classList.toggle("is-open", open);
      btns.forEach((x) => x.setAttribute("aria-expanded", String(open)));
    }));
    // Desktop: leaving the item closes a click-opened dropdown
    li.addEventListener("mouseleave", () => { if (!isMobileNav() && li.classList.contains("is-open")) closeSubs(); });
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".nav__item.has-sub") && !isMobileNav()) closeSubs(); });

  /* ---------- Reveal on scroll ---------- */
  const revealObs = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add("is-visible");
      revealObs.unobserve(en.target);
    });
  }, { threshold: 0, rootMargin: "0px 0px -8% 0px" }); // threshold 0: tall elements (long articles) reveal as soon as their top enters
  $$(".reveal, .reveal-left, .reveal-right").forEach((el) => {
    if (el.dataset.delay) el.style.setProperty("--d", `${el.dataset.delay}ms`);
    if (!el.closest(".hero, .page-hero")) revealObs.observe(el);
  });

  const gObs = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add("is-in");
      gObs.unobserve(en.target);
    });
  }, { threshold: 0.05, rootMargin: "0px 0px 120px 0px" });
  $$(".g-item").forEach((g) => gObs.observe(g));

  /* ---------- Counters ---------- */
  const countObs = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      const target = +el.dataset.target;
      const fmt = (n) => n.toLocaleString("en-IN");
      if (reduceMotion) { el.textContent = fmt(target); return countObs.unobserve(el); }
      const start = performance.now() + (el.closest(".page-hero") ? 600 : 0);
      const tick = (now) => {
        const p = Math.max(0, Math.min((now - start) / 1600, 1));
        el.textContent = fmt(Math.round(target * (1 - Math.pow(1 - p, 4))));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      countObs.unobserve(el);
    });
  }, { threshold: 0.6 });
  $$(".counter").forEach((c) => countObs.observe(c));

  /* ---------- Particle canvases (gold dust + sparkles) ---------- */
  if (!reduceMotion) {
    $$("canvas[data-particles]").forEach((canvas) => {
      const host = canvas.parentElement;
      const ctx = canvas.getContext("2d");
      const density = canvas.dataset.particles === "dense" ? 9000 : 16000;
      let w = 0, h = 0, particles = [], inView = false, raf = 0;
      const mouse = { x: -9999, y: -9999 };
      const makeP = (anywhere) => ({
        x: Math.random() * w, y: anywhere ? Math.random() * h : h + 10,
        r: Math.random() * 2.2 + 0.4, vx: (Math.random() - 0.5) * 0.25, vy: -(Math.random() * 0.5 + 0.15),
        a: Math.random() * 0.6 + 0.2, tw: Math.random() * Math.PI * 2, hue: 38 + Math.random() * 14, star: Math.random() < 0.08,
      });
      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const nw = canvas.clientWidth, nh = canvas.clientHeight;
        if (nw === w && nh === h) return;
        w = nw; h = nh;
        canvas.width = w * dpr; canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        particles = Array.from({ length: Math.round(Math.min(140, (w * h) / density)) }, () => makeP(true));
      };
      const drawStar = (x, y, r, alpha) => {
        const s = r * 4;
        ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha; ctx.fillStyle = "#fff6d5";
        ctx.beginPath(); ctx.moveTo(0, -s);
        ctx.quadraticCurveTo(0, 0, s, 0); ctx.quadraticCurveTo(0, 0, 0, s);
        ctx.quadraticCurveTo(0, 0, -s, 0); ctx.quadraticCurveTo(0, 0, 0, -s);
        ctx.fill(); ctx.restore();
      };
      const frame = () => {
        raf = 0;
        if (!inView || document.hidden) return;
        ctx.clearRect(0, 0, w, h);
        ctx.globalCompositeOperation = "lighter";
        for (const p of particles) {
          p.tw += 0.03;
          const dx = p.x - mouse.x, dy = p.y - mouse.y, dist = Math.hypot(dx, dy);
          if (dist < 120 && dist > 0) { p.x += (dx / dist) * 1.2; p.y += (dy / dist) * 1.2; }
          p.x += p.vx; p.y += p.vy;
          if (p.y < -10 || p.x < -10 || p.x > w + 10) Object.assign(p, makeP(false));
          const alpha = p.a * (0.6 + Math.sin(p.tw) * 0.4);
          if (p.star) { drawStar(p.x, p.y, p.r, alpha); continue; }
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
          g.addColorStop(0, `hsla(${p.hue},95%,70%,${alpha})`);
          g.addColorStop(1, `hsla(${p.hue},95%,50%,0)`);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
        raf = requestAnimationFrame(frame);
      };
      const start = () => { if (!raf) raf = requestAnimationFrame(frame); };
      resize();
      new ResizeObserver(resize).observe(canvas);
      host.addEventListener("pointermove", (e) => { const r = canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; });
      host.addEventListener("pointerleave", () => { mouse.x = mouse.y = -9999; });
      new IntersectionObserver(([en]) => { inView = en.isIntersecting; if (inView) start(); }).observe(host);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) start(); });
    });
  }

  /* ---------- Cursor glow, tilt, magnetic (fine pointers only) ---------- */
  if (finePointer && !reduceMotion) {
    const glow = $("#cursorGlow");
    let gx = 0, gy = 0, tx = 0, ty = 0, glowRaf = 0;
    const follow = () => {
      gx += (tx - gx) * 0.14; gy += (ty - gy) * 0.14;
      glow.style.transform = `translate3d(${gx - 260}px, ${gy - 260}px, 0)`;
      glowRaf = Math.abs(tx - gx) + Math.abs(ty - gy) > 0.5 ? requestAnimationFrame(follow) : 0;
    };
    window.addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY; if (!glowRaf) glowRaf = requestAnimationFrame(follow); }, { passive: true });

    $$(".tilt").forEach((el) => {
      const max = +(el.dataset.tiltMax || 8);
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        el.style.transform = `perspective(900px) rotateX(${(0.5 - py) * max}deg) rotateY(${(px - 0.5) * max}deg)`;
        el.style.setProperty("--mx", `${px * 100}%`); el.style.setProperty("--my", `${py * 100}%`);
        el.style.setProperty("--gx", `${px * 100}%`); el.style.setProperty("--gy", `${py * 100}%`);
      });
      el.addEventListener("pointerleave", () => (el.style.transform = ""));
    });
    $$(".magnetic").forEach((btn) => {
      btn.addEventListener("pointermove", (e) => {
        const r = btn.getBoundingClientRect();
        btn.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.2}px, ${(e.clientY - r.top - r.height / 2) * 0.28}px)`;
      });
      btn.addEventListener("pointerleave", () => (btn.style.transform = ""));
    });
  }

  /* ---------- Timeline (home): drag, arrows, progress ---------- */
  $$(".timeline").forEach((tl) => {
    const track = $(".timeline__track", tl);
    const fill = $(".timeline__fill", tl);
    const section = tl.closest("section");
    const prevBtn = $('[data-tl="prev"]', section), nextBtn = $('[data-tl="next"]', section);
    const update = () => {
      const max = track.scrollWidth - track.clientWidth;
      fill.style.width = `${max > 0 ? (track.scrollLeft / max) * 100 : 0}%`;
      prevBtn.disabled = track.scrollLeft < 4;
      nextBtn.disabled = track.scrollLeft > max - 4;
    };
    track.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    const step = () => Math.min(track.clientWidth * 0.8, 900);
    prevBtn.addEventListener("click", () => track.scrollBy({ left: -step() }));
    nextBtn.addEventListener("click", () => track.scrollBy({ left: step() }));
    let down = false, sx = 0, sl = 0, moved = false;
    track.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") return; down = true; moved = false; sx = e.clientX; sl = track.scrollLeft; });
    window.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) > 5) { moved = true; track.classList.add("is-dragging"); }
      if (moved) track.scrollLeft = sl - dx;
    });
    window.addEventListener("pointerup", () => { down = false; track.classList.remove("is-dragging"); });
    track.addEventListener("click", (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
    /* Phones: vertical list, first six editions, "Show all" toggle */
    const more = $("[data-tl-more]", tl);
    if (more) {
      const label = more.textContent;
      more.addEventListener("click", () => {
        const open = !tl.classList.contains("is-expanded");
        tl.classList.toggle("is-expanded", open);
        more.setAttribute("aria-expanded", String(open));
        more.textContent = open ? "Show fewer editions" : label;
        if (!open) section.scrollIntoView({ block: "start" });
        else track.children[6]?.querySelector("a")?.focus({ preventScroll: true });
      });
    }
  });

  /* ---------- Filters, year chips & search ---------- */
  const applyFilters = (target) => {
    const box = $(target);
    if (!box) return;
    const bar = $(`[data-filter-target="${target}"]`);
    const type = bar ? $(".filter.is-active", bar)?.dataset.filter || "all" : "all";
    const yearBtn = $(`[data-year-target="${target}"] [aria-pressed="true"]`);
    const year = yearBtn ? yearBtn.dataset.year : "";
    const input = $(`[data-search="${target}"]`);
    const q = input ? input.value.trim().toLowerCase() : "";
    let shown = 0;
    [...box.children].forEach((item) => {
      const ok = (type === "all" || item.dataset.type === type) && (!year || item.dataset.year === year) && (!q || item.textContent.toLowerCase().includes(q));
      item.classList.toggle("is-hidden", !ok);
      if (ok) {
        shown++;
        item.classList.remove("is-visible");
        item.style.setProperty("--d", `${Math.min(shown, 8) * 40}ms`);
        requestAnimationFrame(() => requestAnimationFrame(() => item.classList.add("is-visible")));
      }
    });
    const empty = box.parentElement.querySelector(".empty-state");
    if (empty) empty.hidden = shown > 0;
    const live = box.parentElement.querySelector(".results-live");
    if (live) live.textContent = `${shown} result${shown === 1 ? "" : "s"}`;
  };
  $$("[data-filter-target]").forEach((bar) => {
    $$(".filter", bar).forEach((btn) => btn.addEventListener("click", () => {
      $$(".filter", bar).forEach((b) => { b.classList.toggle("is-active", b === btn); b.setAttribute("aria-selected", String(b === btn)); });
      applyFilters(bar.dataset.filterTarget);
    }));
  });
  $$("[data-year-target]").forEach((rail) => {
    $$("button", rail).forEach((btn) => btn.addEventListener("click", () => {
      const on = btn.getAttribute("aria-pressed") !== "true";
      $$("button", rail).forEach((b) => b.setAttribute("aria-pressed", "false"));
      btn.setAttribute("aria-pressed", String(on));
      applyFilters(rail.dataset.yearTarget);
    }));
  });
  $$("[data-search]").forEach((input) => {
    let t;
    input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => applyFilters(input.dataset.search), 90); });
  });
  $$("[data-reset]").forEach((b) => b.addEventListener("click", () => {
    const target = b.dataset.reset;
    const input = $(`[data-search="${target}"]`); if (input) input.value = "";
    $$(`[data-year-target="${target}"] button`).forEach((x) => x.setAttribute("aria-pressed", "false"));
    const bar = $(`[data-filter-target="${target}"]`);
    if (bar) $$(".filter", bar).forEach((x, i) => { x.classList.toggle("is-active", i === 0); x.setAttribute("aria-selected", String(i === 0)); });
    applyFilters(target);
  }));

  /* ---------- Share ---------- */
  $$("[data-share]").forEach((b) => b.addEventListener("click", async () => {
    const data = { title: b.dataset.title || document.title, url: location.href.split("#")[0] };
    try {
      if (navigator.share && mq("(pointer: coarse)").matches) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); toast("Link copied to clipboard"); }
    } catch (err) { if (err && err.name !== "AbortError") toast("Couldn't share — copy the address bar link instead"); }
  }));

  /* ---------- Lightbox with filmstrip ---------- */
  const lb = $("#lightbox"), lbImg = $("#lbImg"), lbCap = $("#lbCap"), lbCount = $("#lbCount"), lbStrip = $("#lbStrip"), lbOpen = $("#lbOpen");
  let group = [], idx = 0, lastFocus = null;
  const preload = (a) => { if (a) { const i = new Image(); i.src = a.href; } };
  const show = (i) => {
    idx = (i + group.length) % group.length;
    const a = group[idx];
    lb.classList.add("is-loading");
    const img = new Image();
    img.onload = img.onerror = () => {
      if (group[idx] !== a) return;
      lbImg.src = a.href;
      lb.classList.remove("is-loading");
    };
    img.src = a.href;
    lbImg.alt = a.dataset.caption || "";
    lbCap.textContent = a.dataset.caption || "";
    lbCount.textContent = `${idx + 1} / ${group.length}`;
    lbOpen.href = a.href;
    $$(".filmstrip__item", lbStrip).forEach((t, n) => {
      const on = n === idx;
      t.classList.toggle("is-current", on);
      t.setAttribute("aria-selected", String(on));
      if (on) lbStrip.scrollTo({ left: t.offsetLeft - lbStrip.clientWidth / 2 + t.offsetWidth / 2, behavior: reduceMotion ? "auto" : "smooth" });
    });
    preload(group[idx + 1]); preload(group[idx - 1]);
  };
  const openLb = (a) => {
    lastFocus = a;
    group = $$(`[data-lightbox="${a.dataset.lightbox}"]`).filter((x) => !x.closest(".is-hidden"));
    lb.classList.toggle("is-single", group.length < 2);
    lbStrip.innerHTML = group.length > 1 ? group.map((g, n) => {
      const t = g.querySelector("img");
      return `<button class="filmstrip__item" role="option" data-i="${n}" aria-label="Photo ${n + 1}"><img src="${t ? t.currentSrc || t.src : g.href}" alt="" loading="lazy"></button>`;
    }).join("") : "";
    lb.hidden = false;
    lockScroll(true);
    requestAnimationFrame(() => lb.classList.add("is-open"));
    show(group.indexOf(a));
    $("#lbClose").focus();
  };
  const closeLb = () => {
    lb.classList.remove("is-open");
    lockScroll(false);
    setTimeout(() => { lb.hidden = true; lbImg.src = "data:,"; }, 300);
    lastFocus && lastFocus.focus({ preventScroll: true });
  };
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-lightbox]");
    if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    openLb(a);
  });
  lbStrip.addEventListener("click", (e) => { const b = e.target.closest(".filmstrip__item"); if (b) show(+b.dataset.i); });
  $("#lbClose").addEventListener("click", closeLb);
  $("#lbPrev").addEventListener("click", () => show(idx - 1));
  $("#lbNext").addEventListener("click", () => show(idx + 1));
  lb.addEventListener("click", (e) => { if (e.target === lb || e.target.classList.contains("lightbox__figure") || e.target.classList.contains("lightbox__stage")) closeLb(); });
  let tsx = null, tsy = null;
  lb.addEventListener("touchstart", (e) => { tsx = e.touches[0].clientX; tsy = e.touches[0].clientY; }, { passive: true });
  lb.addEventListener("touchend", (e) => {
    if (tsx === null) return;
    const dx = e.changedTouches[0].clientX - tsx, dy = e.changedTouches[0].clientY - tsy;
    if (e.target.closest(".filmstrip")) { tsx = null; return; }
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) show(idx + (dx < 0 ? 1 : -1));
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) closeLb(); // swipe down to dismiss
    tsx = null;
  });

  /* ---------- Video modal ---------- */
  const vm = $("#vmodal"), vmSlot = $("#vmSlot"), vmTitle = $("#vmTitle");
  let vLast = null;
  const openVideo = (code, title, from) => {
    vLast = from || document.activeElement;
    vm.classList.add("is-loading");
    vmSlot.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(code)}?autoplay=1&rel=0&modestbranding=1" title="${(title || "Video").replace(/"/g, "&quot;")}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    $("iframe", vmSlot).addEventListener("load", () => vm.classList.remove("is-loading"));
    vmTitle.textContent = title || "";
    vm.hidden = false;
    lockScroll(true);
    requestAnimationFrame(() => vm.classList.add("is-open"));
    $("#vmClose").focus();
  };
  const closeVideo = () => {
    vm.classList.remove("is-open");
    lockScroll(false);
    setTimeout(() => { vm.hidden = true; vmSlot.innerHTML = ""; }, 300);
    vLast && vLast.focus && vLast.focus({ preventScroll: true });
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-video]");
    if (b) openVideo(b.dataset.video, b.dataset.title, b);
  });
  $("#vmClose").addEventListener("click", closeVideo);
  vm.addEventListener("click", (e) => e.target === vm && closeVideo());

  /* ---------- Site search palette (⌘K / Ctrl+K / "/") ---------- */
  const pal = $("#palette"), palInput = $("#paletteInput"), palList = $("#paletteList");
  let index = null, results = [], sel = 0, palLast = null;
  const loadIndex = () => index || (index = fetch(`${root}assets/data/search.json`).then((r) => r.json()).catch(() => []));
  const norm = (s) => (s || "").toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, " ");
  const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const mark = (text, terms) => {
    let out = escHtml(text);
    terms.forEach((t) => { if (t.length > 1) out = out.replace(new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"), "<mark>$1</mark>"); });
    return out;
  };
  const SUGGEST = ["Edison Awards 2025", "Penang", "TEA Awards", "Simbu", "Anirudh", "Contact"];
  const render = async () => {
    const data = await loadIndex();
    const q = norm(palInput.value).trim();
    const terms = q.split(/\s+/).filter(Boolean);
    if (!terms.length) {
      results = data.filter((d) => d.k === "Page").slice(0, 6).concat(data.filter((d) => d.y).slice(0, 3));
    } else {
      results = data.map((d) => {
        const t = norm(d.t), body = norm(`${d.d || ""} ${d.x || ""} ${d.k} ${d.y || ""}`);
        let score = 0;
        for (const term of terms) {
          if (t.startsWith(term)) score += 12;
          else if (t.includes(` ${term}`)) score += 9;
          else if (t.includes(term)) score += 6;
          else if (body.includes(term)) score += 2;
          else return null;
        }
        if (d.k === "Page") score += 1;
        return { d, score };
      }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 12).map((r) => r.d);
    }
    sel = 0;
    if (!results.length) {
      palList.innerHTML = `<li class="palette__empty">No matches for “${escHtml(palInput.value)}”. Try ${SUGGEST.slice(0, 3).map((s) => `<button type="button" data-suggest="${s}">${s}</button>`).join(", ")}.</li>`;
      return;
    }
    palList.innerHTML = (terms.length ? "" : `<li class="palette__group">Quick links</li>`) + results.map((d, i) => {
      const icon = d.v ? "▶" : d.y ? "★" : "→";
      const href = d.v ? "#" : root + d.u;
      return `<li role="presentation"><a role="option" id="pal-${i}" class="palette__item" href="${href}" data-i="${i}" aria-selected="${i === 0}">
        ${d.img ? `<img src="${root}${d.img}" alt="" loading="lazy">` : `<span class="palette__icon">${icon}</span>`}
        <span class="palette__text"><strong>${mark(d.t, terms)}</strong>${d.d ? `<small>${mark(d.d, terms)}</small>` : ""}</span>
        <span class="palette__kind">${escHtml(d.k)}</span></a></li>`;
    }).join("");
    palInput.setAttribute("aria-activedescendant", "pal-0");
  };
  const moveSel = (dir) => {
    const items = $$(".palette__item", palList);
    if (!items.length) return;
    sel = (sel + dir + items.length) % items.length;
    items.forEach((it, i) => it.setAttribute("aria-selected", String(i === sel)));
    items[sel].scrollIntoView({ block: "nearest" });
    palInput.setAttribute("aria-activedescendant", items[sel].id);
  };
  const choose = (i, e) => {
    const d = results[i];
    if (!d) return;
    if (d.v) { e && e.preventDefault(); closePalette(true); openVideo(d.v, d.t, palLast); return; }
    if (!e) location.href = root + d.u;
  };
  const openPalette = () => {
    if (!pal.hidden) return;
    palLast = document.activeElement;
    setMenu(false);
    pal.hidden = false;
    lockScroll(true);
    requestAnimationFrame(() => pal.classList.add("is-open"));
    palInput.value = "";
    palInput.focus(); // synchronous so no keystrokes are lost
    render();
  };
  const closePalette = (silent) => {
    if (pal.hidden) return;
    pal.classList.remove("is-open");
    lockScroll(false);
    setTimeout(() => (pal.hidden = true), 200);
    if (!silent) palLast && palLast.focus && palLast.focus({ preventScroll: true });
  };
  $$("[data-open-search]").forEach((b) => b.addEventListener("click", openPalette));
  $$("[data-open-search] kbd").forEach((k) => { if (!/Mac|iPhone|iPad/.test(navigator.platform)) k.textContent = "Ctrl K"; });
  let palT;
  palInput.addEventListener("input", () => { clearTimeout(palT); palT = setTimeout(render, 60); });
  palInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); moveSel(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveSel(-1); }
    else if (e.key === "Enter") { e.preventDefault(); choose(sel); }
  });
  palList.addEventListener("click", (e) => {
    const s = e.target.closest("[data-suggest]");
    if (s) { palInput.value = s.dataset.suggest; render(); palInput.focus(); return; }
    const a = e.target.closest(".palette__item");
    if (a) choose(+a.dataset.i, e);
  });
  palList.addEventListener("mousemove", (e) => {
    const a = e.target.closest(".palette__item");
    if (!a || +a.dataset.i === sel) return;
    sel = +a.dataset.i;
    $$(".palette__item", palList).forEach((it, i) => it.setAttribute("aria-selected", String(i === sel)));
  });
  pal.addEventListener("click", (e) => e.target === pal && closePalette());
  palInput.addEventListener("focus", loadIndex, { once: true });

  /* ---------- Global keyboard ---------- */
  document.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) { e.preventDefault(); openPalette(); return; }
    if (!pal.hidden) { if (e.key === "Escape") closePalette(); else trap(pal, e); return; }
    if (!lb.hidden) {
      if (e.key === "Escape") closeLb();
      else if (e.key === "ArrowLeft") show(idx - 1);
      else if (e.key === "ArrowRight") show(idx + 1);
      else trap(lb, e);
      return;
    }
    if (!vm.hidden) { if (e.key === "Escape") closeVideo(); else trap(vm, e); return; }
    if (e.key === "Escape" && !document.querySelector(".ballot-review.is-open")) { setMenu(false); closeSubs(); }
  });


  /* ---------- Ballot (voting page): local-only demo voting ---------- */
  const ballotEl = $("[data-ballot]");
  if (ballotEl) {
    const KEY = "ea-ballot-18";
    const form = $("#ballotForm");
    const total = +ballotEl.dataset.total;
    const cats = $$(".ballot-cat", form);
    const review = $("#ballotReview");
    const arcs = $$("[data-ballot-arc]");
    const ARC = 2 * Math.PI * 52;
    arcs.forEach((a) => (a.style.strokeDasharray = ARC));
    let picks = {};
    try { picks = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { picks = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch { /* private mode */ } };

    // restore saved picks
    Object.entries(picks).forEach(([cat, val]) => {
      const input = $$(`input[name="${CSS.escape(cat)}"]`, form).find((i) => i.value === val);
      if (input) input.checked = true; else delete picks[cat];
    });

    const update = () => {
      const n = Object.keys(picks).length;
      $$("[data-ballot-count]").forEach((el) => (el.textContent = n));
      $$("[data-ballot-fill]").forEach((el) => (el.style.transform = `scaleX(${n / total})`));
      arcs.forEach((a) => (a.style.strokeDashoffset = ARC * (1 - n / total)));
      cats.forEach((c) => {
        const done = !!picks[c.dataset.cat];
        c.classList.toggle("is-done", done);
        const link = $(`[data-cat-link="${c.dataset.cat}"]`);
        if (link) link.classList.toggle("is-done", done);
      });
      $("[data-ballot-bar]").classList.toggle("is-complete", n === total);
    };
    form.addEventListener("change", (e) => {
      if (e.target.type !== "radio") return;
      picks[e.target.name] = e.target.value;
      save(); update();
      const card = e.target.closest(".nominee");
      card.classList.remove("pop"); void card.offsetWidth; card.classList.add("pop");
      const n = Object.keys(picks).length;
      if (n === total) toast("All categories voted — review & submit when ready");
    });
    update();

    // highlight the category in view
    const navObs = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        $$("[data-cat-link]").forEach((l) => l.classList.toggle("is-current", l.dataset.catLink === en.target.dataset.cat));
        const cur = $(`[data-cat-link="${en.target.dataset.cat}"]`);
        if (cur && isMobileNav()) {
          // scroll only the chip bar horizontally; scrollIntoView would also move the page
          const bar = cur.closest(".ballot-nav__inner");
          bar.scrollTo({ left: cur.offsetLeft - bar.clientWidth / 2 + cur.offsetWidth / 2, behavior: reduceMotion ? "auto" : "smooth" });
        }
      });
    }, { rootMargin: "-35% 0px -60% 0px" });
    cats.forEach((c) => navObs.observe(c));

    // show the sticky bar only while the ballot is on screen
    const bar = $("[data-ballot-bar]");
    new IntersectionObserver(([en]) => bar.classList.toggle("is-on", en.isIntersecting), { rootMargin: "0px 0px -30% 0px" }).observe(ballotEl);

    // nominee search
    const search = $("[data-ballot-search]");
    const empty = $("[data-ballot-empty]");
    const runSearch = () => {
      const q = search.value.trim().toLowerCase();
      let any = 0;
      cats.forEach((c) => {
        let shown = 0;
        $$(".nominee", c).forEach((nm) => {
          const ok = !q || nm.dataset.searchText.includes(q) || c.querySelector(".ballot-cat__name").textContent.toLowerCase().includes(q);
          nm.classList.toggle("is-hidden", !ok);
          if (ok) shown++;
        });
        c.classList.toggle("is-hidden", shown === 0);
        any += shown;
      });
      empty.hidden = any > 0;
    };
    let st; search.addEventListener("input", () => { clearTimeout(st); st = setTimeout(runSearch, 80); });
    $("[data-ballot-clear-search]").addEventListener("click", () => { search.value = ""; runSearch(); search.focus(); });

    // review dialog
    const list = $("[data-review-list]");
    const views = $$(".ballot-review__view", review);
    let reviewLast = null;
    const setView = (v) => views.forEach((el) => (el.hidden = el.dataset.view !== v));
    const renderReview = () => {
      const n = Object.keys(picks).length;
      $("[data-review-summary]").textContent = n === total ? "Every category has a pick. Looks great!" : `${n} of ${total} categories voted. Unvoted categories are skipped — tap one to vote.`;
      list.innerHTML = cats.map((c) => {
        const name = c.querySelector(".ballot-cat__name").textContent;
        const pick = picks[c.dataset.cat];
        const img = pick ? $$(`input[name="${CSS.escape(c.dataset.cat)}"]`, form).find((i) => i.value === pick)?.closest(".nominee").querySelector("img")?.src : "";
        return `<li class="${pick ? "is-done" : ""}"><a href="#cat-${c.dataset.cat}" data-review-jump>
          ${img ? `<img src="${img}" alt="">` : `<span class="review-list__empty">?</span>`}
          <span><small>${name}</small><strong>${pick ? pick.replace(/[<>&]/g, "") : "Not voted yet"}</strong></span></a></li>`;
      }).join("");
    };
    const openReview = () => {
      reviewLast = document.activeElement;
      renderReview(); setView("review");
      review.hidden = false; lockScroll(true);
      requestAnimationFrame(() => review.classList.add("is-open"));
      $(".ballot-review__close", review).focus();
    };
    const closeReview = () => {
      review.classList.remove("is-open"); lockScroll(false);
      setTimeout(() => (review.hidden = true), 250);
      reviewLast && reviewLast.focus && reviewLast.focus({ preventScroll: true });
    };
    $$("[data-ballot-review]").forEach((b) => b.addEventListener("click", openReview));
    $$("[data-review-close]", review).forEach((b) => b.addEventListener("click", closeReview));
    review.addEventListener("click", (e) => { if (e.target === review) closeReview(); });
    review.addEventListener("keydown", (e) => { if (e.key === "Escape") closeReview(); else trap(review, e); });
    list.addEventListener("click", (e) => {
      const a = e.target.closest("[data-review-jump]");
      if (!a) return;
      e.preventDefault();
      closeReview();
      const target = $(a.getAttribute("href"));
      setTimeout(() => { target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }); $("input", target).focus({ preventScroll: true }); }, 260);
    });
    $("[data-ballot-submit]").addEventListener("click", () => {
      const n = Object.keys(picks).length;
      if (!n) { toast("Pick at least one nominee first"); return; }
      try { localStorage.setItem(KEY + "-submitted", new Date().toISOString()); } catch { /* ignore */ }
      $("[data-done-summary]").textContent = `You voted in ${n} of ${total} categories for the 18th Annual Edison Awards.`;
      setView("done");
      $(".done-badge", review).classList.remove("burst"); void review.offsetWidth; $(".done-badge", review).classList.add("burst");
      $("[data-view='done'] .btn--gold", review).focus();
    });
    $("[data-ballot-reset]").addEventListener("click", () => {
      if (!confirm("Clear all your picks?")) return;
      picks = {}; save();
      $$("input[type=radio]", form).forEach((i) => (i.checked = false));
      update(); renderReview();
      toast("Ballot cleared");
    });
  }


  /* ---------- Copy-to-clipboard buttons (email etc.) ---------- */
  const fallbackCopy = (text) => {
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.parentNode.removeChild(ta);
    return ok;
  };
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    const text = b.dataset.copy;
    try { await navigator.clipboard.writeText(text); toast(`Copied ${text}`); }
    catch { toast(fallbackCopy(text) ? `Copied ${text}` : text); }
  });

  /* ---------- Contact form (preview: validated and kept locally, never sent) ---------- */
  const cf = $("#contactForm");
  if (cf) {
    const done = $(".contact-done");
    const msg = $("#cf-msg"), count = $(".field__count", cf);
    const MESSAGES = {
      valueMissing: "This field is required.",
      typeMismatch: "Please enter a valid email address.",
      tooShort: (el) => `Please enter at least ${el.minLength} characters.`,
      patternMismatch: "Please enter a valid phone number.",
    };
    const check = (el) => {
      const err = el.closest(".field").querySelector(".field__error");
      let text = "";
      if (!el.validity.valid) {
        const key = Object.keys(MESSAGES).find((k) => el.validity[k]);
        text = key ? (typeof MESSAGES[key] === "function" ? MESSAGES[key](el) : MESSAGES[key]) : el.validationMessage;
      }
      err.textContent = text;
      if (!err.id) err.id = `${el.id}-err`;
      el.setAttribute("aria-invalid", String(!!text));
      if (text) el.setAttribute("aria-describedby", err.id); else el.removeAttribute("aria-describedby");
      return !text;
    };
    const fields = $$("input, select, textarea", cf);
    fields.forEach((el) => {
      el.addEventListener("blur", () => { if (el.value || el.dataset.touched) check(el); el.dataset.touched = "1"; });
      el.addEventListener("input", () => { if (el.getAttribute("aria-invalid") === "true") check(el); });
    });
    msg.addEventListener("input", () => (count.textContent = `${msg.value.length} / ${msg.maxLength}`));
    cf.addEventListener("submit", (e) => {
      e.preventDefault();
      const bad = fields.filter((el) => !check(el));
      if (bad.length) { bad[0].focus(); return; }
      const data = Object.fromEntries(new FormData(cf));
      try {
        const box = JSON.parse(localStorage.getItem("ea-contact") || "[]");
        box.push({ ...data, at: new Date().toISOString() });
        localStorage.setItem("ea-contact", JSON.stringify(box));
      } catch { /* storage unavailable */ }
      $("[data-contact-done]").textContent = `Thanks, ${data.name.split(" ")[0]}! Your message about “${data.topic}” has been recorded.`;
      cf.hidden = true;
      done.hidden = false;
      $(".done-badge", done).classList.add("burst");
      done.focus();
    });
    $("[data-contact-again]").addEventListener("click", () => {
      cf.reset();
      count.textContent = `0 / ${msg.maxLength}`;
      fields.forEach((el) => { el.removeAttribute("aria-invalid"); delete el.dataset.touched; el.closest(".field").querySelector(".field__error").textContent = ""; });
      done.hidden = true;
      cf.hidden = false;
      $("#cf-name").focus();
    });
  }

  // Prefetch the search index when the browser is idle
  (window.requestIdleCallback || ((f) => setTimeout(f, 2000)))(() => loadIndex());
})();
