// Mobile nav toggle + theme toggle — shared across all docs pages.
document.addEventListener('DOMContentLoaded', function () {
  var navToggle = document.querySelector('.nav-toggle');
  var links = document.querySelector('.nav-links');
  if (navToggle && links) {
    navToggle.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
  }

  // Hash-routed show/hide of one visible [data-feature-panel] at a time, no page reload. Drives
  // the features page's left sidebar (.features-sidebar) and any horizontal [data-feature-nav]
  // tab strip (remote-server.html). No-op on pages that have neither.
  var featuresSidebar = document.querySelector('.features-sidebar, [data-feature-nav]');
  if (featuresSidebar) {
    var featureLinks = Array.prototype.slice.call(featuresSidebar.querySelectorAll('[data-feature]'));
    var featurePanels = Array.prototype.slice.call(document.querySelectorAll('[data-feature-panel]'));
    var defaultFeatureId = featurePanels.length ? featurePanels[0].id : null;

    var showFeature = function (id) {
      var target = document.getElementById(id);
      var resolvedId = target && target.hasAttribute('data-feature-panel') ? id : defaultFeatureId;
      featurePanels.forEach(function (panel) {
        panel.hidden = panel.id !== resolvedId;
      });
      featureLinks.forEach(function (link) {
        link.classList.toggle('active', link.getAttribute('data-feature') === resolvedId);
      });
      return resolvedId;
    };

    featureLinks.forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        var id = link.getAttribute('data-feature');
        showFeature(id);
        history.pushState(null, '', '#' + id);
        featuresSidebar.parentElement.scrollIntoView({ block: 'start' });
      });
    });

    window.addEventListener('hashchange', function () {
      if (location.hash) showFeature(location.hash.slice(1));
    });

    showFeature(location.hash ? location.hash.slice(1) : defaultFeatureId);
  }

  // Home hero gallery: the hero screenshot pages through every feature GIF wired into
  // features.html (<section id> > <figure> > <img .gif> + <figcaption>), so a GIF added there
  // appears here with no change to this file. The caption links to that feature's section;
  // the lightbox below enlarges the current slide and keeps the link under it.
  var hero = document.querySelector('.hero-shot');
  if (hero && window.fetch) {
    // Play length of a GIF in ms: the frame delays summed from its Graphic Control Extensions
    // (0/1 cs delays count as 10 cs, as browsers play them). Walks the block structure only.
    var gifDuration = function (buf) {
      var b = new Uint8Array(buf), p = 13, total = 0;
      var skipSubBlocks = function () { while (p < b.length && b[p]) p += b[p] + 1; p++; };
      if (b[10] & 0x80) p += 3 << ((b[10] & 7) + 1);
      while (p < b.length) {
        if (b[p] === 0x21) {
          if (b[p + 1] === 0xf9) { var d = b[p + 4] | (b[p + 5] << 8); total += d <= 1 ? 10 : d; }
          p += 2; skipSubBlocks();
        } else if (b[p] === 0x2c) {
          if (b[p + 9] & 0x80) p += 3 << ((b[p + 9] & 7) + 1);
          p += 11; skipSubBlocks();
        } else break;
      }
      return total * 10;
    };

    // Start on window load, not DOMContentLoaded: the GIF downloads (tens of MB) must not compete
    // with the hero shot and fonts, and the 5 s home view is counted from when the shot is visible.
    window.addEventListener('load', function () { fetch('features.html').then(function (r) { return r.text(); }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var img = hero.querySelector('img');
      var slides = [{ src: img.getAttribute('src'), alt: img.alt, href: 'features.html', title: 'Home', text: img.alt, duration: 5000 }];
      Array.prototype.forEach.call(doc.querySelectorAll('section[id] figure img[src$=".gif"]'), function (g) {
        var section = g.closest('section[id]');
        var h2 = section.querySelector('h2');
        var cap = g.closest('figure').querySelector('figcaption');
        slides.push({
          src: g.getAttribute('src'), alt: g.alt, href: 'features.html#' + section.id,
          title: (h2 ? h2.textContent : section.id).trim(), text: (cap ? cap.textContent : g.alt).trim()
        });
      });
      if (slides.length < 2) return;

      // Load every GIF now, in slide order: the bytes stay in memory (no second download when
      // a slide comes round) and the frame delays give the slide its autoplay length.
      slides.slice(1).reduce(function (chain, s) {
        return chain.then(function () {
          return fetch(s.src).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
            s.duration = gifDuration(buf);
            s.blob = new Blob([buf], { type: 'image/gif' });
          }).catch(function () { /* this one plays from the network for a default 5 s */ });
        });
      }, Promise.resolve());

      var wrap = document.createElement('div');
      wrap.className = 'hero-gallery';
      hero.parentNode.insertBefore(wrap, hero);
      wrap.appendChild(hero);
      hero.insertAdjacentHTML('beforebegin',
        '<button type="button" class="hero-nav hero-nav-prev" aria-label="Previous">' +
        '<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></button>');
      hero.insertAdjacentHTML('afterend',
        '<button type="button" class="hero-nav hero-nav-next" aria-label="Next">' +
        '<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>');
      hero.insertAdjacentHTML('beforeend',
        '<figcaption class="hero-caption" aria-live="polite"><a></a><span class="hero-count"></span></figcaption>');
      var link = hero.querySelector('.hero-caption a');
      var count = hero.querySelector('.hero-count');
      var autoplay = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var i = 0;
      var timer = 0;
      var show = function (n) {
        i = (n + slides.length) % slides.length;
        var s = slides[i];
        if (s.blob) {
          // A fresh object URL each time, so the GIF plays from its first frame — from memory.
          if (s.url) URL.revokeObjectURL(s.url);
          s.url = URL.createObjectURL(s.blob);
        }
        img.src = s.url || s.src;
        img.alt = s.alt;
        link.href = s.href;
        link.textContent = '';
        link.appendChild(document.createElement('strong')).textContent = s.title;
        link.appendChild(document.createTextNode(' \u2014 ' + s.text));
        count.textContent = (i + 1) + ' / ' + slides.length;
        // Autoplay: the home shot for 5 s, then each GIF for exactly one play-through.
        clearTimeout(timer);
        if (autoplay && !document.hidden) timer = setTimeout(function () { show(i + 1); }, s.duration || 5000);
      };
      wrap.querySelector('.hero-nav-prev').addEventListener('click', function () { show(i - 1); });
      wrap.querySelector('.hero-nav-next').addEventListener('click', function () { show(i + 1); });
      wrap.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') show(i - 1);
        else if (e.key === 'ArrowRight') show(i + 1);
      });
      // Hidden tab: stop the clock (the GIF stops animating too); visible again: this slide starts over.
      document.addEventListener('visibilitychange', function () { show(i); });
      show(0);
    }).catch(function () { /* file:// or offline — the static screenshot stays as it was */ }); });
  }

  // Image lightbox: click any screenshot to view it full-size, with its caption (a
  // <figcaption> when the image is wrapped in a <figure>, else its alt text). Every <img>
  // qualifies except the small header logo (.brand-icon) — no per-image opt-in needed.
  var lightboxImages = Array.prototype.filter.call(document.querySelectorAll('img'), function (img) {
    return !img.classList.contains('brand-icon');
  });
  if (lightboxImages.length) {
    var lbOverlay = document.createElement('div');
    lbOverlay.className = 'lightbox-overlay';
    lbOverlay.setAttribute('role', 'dialog');
    lbOverlay.setAttribute('aria-modal', 'true');
    lbOverlay.innerHTML =
      '<button type="button" class="lightbox-close" aria-label="Close">' +
      '<svg class="icon" width="18" height="18"><use href="assets/icons.svg#icon-x"></use></svg>' +
      '</button>' +
      '<img alt="">' +
      '<div class="lightbox-caption"></div>';
    document.body.appendChild(lbOverlay);

    var lbImg = lbOverlay.querySelector('img');
    var lbCaption = lbOverlay.querySelector('.lightbox-caption');
    var lbClose = lbOverlay.querySelector('.lightbox-close');
    var lastFocused = null;

    var closeLightbox = function () {
      lbOverlay.classList.remove('open');
      lbImg.src = '';
      if (lastFocused) lastFocused.focus();
    };

    var openLightbox = function (img) {
      lastFocused = img;
      lbImg.src = img.currentSrc || img.src;
      var figure = img.closest('figure');
      var caption = figure ? figure.querySelector('figcaption') : null;
      var captionLink = caption && caption.querySelector('a');
      lbCaption.textContent = '';
      if (captionLink) lbCaption.appendChild(captionLink.cloneNode(true)); // the hero gallery's hotlink stays clickable enlarged
      else lbCaption.textContent = (caption ? caption.textContent : img.getAttribute('alt') || '').trim();
      lbOverlay.classList.add('open');
      lbClose.focus();
    };

    lightboxImages.forEach(function (img) {
      img.addEventListener('click', function () { openLightbox(img); });
    });

    lbClose.addEventListener('click', closeLightbox);

    // Backdrop click-to-close, mousedown-latched: only closes when BOTH the press AND the
    // release land on the overlay itself (not the image/caption/close button) — a plain
    // click listener would also fire after a drag-select that starts on the image and is
    // released over the backdrop, closing the lightbox out from under an unrelated gesture.
    var backdropPressed = false;
    lbOverlay.addEventListener('mousedown', function (e) { backdropPressed = e.target === lbOverlay; });
    lbOverlay.addEventListener('mouseup', function (e) {
      if (backdropPressed && e.target === lbOverlay) closeLightbox();
      backdropPressed = false;
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && lbOverlay.classList.contains('open')) closeLightbox();
    });
  }

  // Theme: 'light' | 'dark' | null (null = follow system, the default — see assets/style.css).
  // The choice is applied instantly in <head> (before paint, see the inline script in each
  // page) to avoid a flash of the wrong theme; this only handles the click-to-cycle + icon sync.
  var STORAGE_KEY = 'rds-docs-theme';
  var themeBtn = document.querySelector('.theme-toggle');
  if (!themeBtn) return;
  var root = document.documentElement;

  function readTheme() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  }

  function writeTheme(theme) {
    try {
      if (theme === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, theme);
    } catch (e) {
      /* private browsing / storage disabled — theme just won't persist across reloads */
    }
  }

  function updateButton(theme) {
    var iconId = theme === 'light' ? 'icon-sun' : theme === 'dark' ? 'icon-moon' : 'icon-devices';
    var label = theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'System';
    themeBtn.innerHTML = '<svg class="icon" width="16" height="16"><use href="assets/icons.svg#' + iconId + '"></use></svg>';
    themeBtn.title = 'Theme: ' + label + ' (click to change)';
    themeBtn.setAttribute('aria-label', 'Theme: ' + label);
  }

  updateButton(readTheme());

  themeBtn.addEventListener('click', function () {
    // Cycle System -> Light -> Dark -> System ...
    var current = readTheme();
    var next = current === null ? 'light' : current === 'light' ? 'dark' : null;
    if (next === null) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', next);
    writeTheme(next);
    updateButton(next);
  });
});
