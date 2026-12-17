# Waveform — Final Performance Engineering Report

**Project:** Waveform (Browser-Native Audio-to-Video Visualizer)  
**Date:** December 17, 2026  
**Objective:** Maximize mobile and desktop PageSpeed Insights / Lighthouse scores, pass Core Web Vitals and Agentic Browsing checks, and eliminate main-thread & payload bottlenecks while maintaining **100% visual and functional fidelity** to the handmade cotton-rag paper design.

---

## 1. Executive Outcomes

- **Mobile Lighthouse Scores (3-run median, local Express server):**
  - Performance: **45 → 100** (vs. **49** on production PageSpeed Insights)
  - Accessibility: **94 → 100**
  - Best Practices: **100 → 100**
  - SEO: **100 → 100**
  - Agentic Browsing: **1/2 (50) → 2/2 (100)**
  - Core Web Vitals & Key Metrics: **FCP `885 ms`** (`-67%`), **LCP `1.58 s`** (`-81%`), **TBT `56 ms`** (`-96.5%`), **CLS `0.0024`**.
- **Desktop Lighthouse Scores (3-run median):**
  - Performance **100**, Accessibility **100**, Best Practices **100**, SEO **100**, Agentic Browsing **100 (2/2)**, **FCP `261 ms`**, **LCP `381 ms`**, **TBT `1 ms`**, **CLS `0.0021`**.
- **Payload & CPU Efficiency:**
  - Total initial network transfer dropped **87.0%** (`1,834 KiB → 239 KiB`), image transfer dropped **91.6%** (`1,494 KiB → 125 KiB`), and mobile 4x-CPU JS bootup dropped **89.7%** (`2,130 ms → 219 ms`).
- **Visual Fidelity:** Full-page desktop pixel comparison measured **0.019% diff**; all handmade paper layers, torn perimeters, cellulose fibres, typography, shadows, hero microphone alpha blend, and flower sub-cards remain visually intact.
- **Note on CrUX & Production Deployment:** Production CrUX real-user telemetry shows **No Data** due to insufficient field volume; all performance metrics here are Lighthouse Lab Data. On GitHub Pages (`github.io`), static CDN `Cache-Control` TTL remains governed by GitHub Pages infrastructure (`~10 min`), whereas `server.js` configures compression and `1y immutable` headers for Node/Express deployments.

---

## 2. Key Architectural & Engineering Changes

### 2.1 Zero-Reflow Paper Material Engine & Pre-Baked Texture Assets
- **Strict Read → Compute → Write Batching (`js/paper-material.js`):** Replaced interleaved per-element `offsetWidth`/`offsetHeight` reads and SVG writes with batched geometry measurement (`renderElementsBatch`), `ResizeObserver` `borderBoxSize` fast paths, and chunked `requestAnimationFrame` hydration that prioritizes `.hero-sheet` and `.hero-player` first, eliminating all `458–680 ms` forced reflows.
- **Static Deterministic Texture Assets (`assets/paper/*`, `css/paper-material.css`):** Extracted the exact seamless fibre SVG tiles and matte grain / slurry pulp WebP tiles so CSS renders the cotton-rag surface cleanly on First Paint without blocking startup with pixel-by-pixel procedural PNG canvas synthesis (`~375 ms` saved on mobile), while retaining `applyGrainChannels()`, `applyPaperColorFamily()`, and `applyEdgeRoughness()` for dynamic runtime overrides.
- **Trimmed Redundant SVG Filter DOM:** Removed unreferenced `#paper-deckle-*` / `#paper-clip-*` `<filter>` definitions from `index.html` while keeping all active blur shadow/lip filters intact.

### 2.2 Image, Font & Critical Rendering Path Optimization
- **Responsive Alpha-Preserved WebP Hero Microphone (`assets/hero-microphone-224.webp`, `assets/hero-microphone.webp`):** Replaced the `585 KiB` PNG with responsive transparent (`srgba`) WebPs (`22 KiB` for `224w`, `63 KiB` for `360w`) using `srcset`, `sizes`, and `<link rel="preload" imagesrcset ... fetchpriority="high">`.
- **Single-Download Silhouette Mask (`js/features.js`, `css/site.css`):** Synced `--hero-mic-mask` dynamically from `img.currentSrc` instead of declaring a second CSS URL, eliminating duplicate `hero-microphone` image requests.
- **Flower Thumbnail Splitting & Lazy WebGL (`assets/flowers/thumb/*.webp`, `flower.js`):** Added `256×256` WebP thumbnails (`~10–15 KiB` each) for UI cards/grid previews (eliminating loading 5× `142–224 KiB` 1080px textures up front), initialized the 5 WebGL sub-cards lazily via `DocumentFragment` when switching to or hovering `Flower`, painted `renderer.render()` immediately upon image load, and loaded full `1080px` assets on demand only during WebM export.
- **Self-Hosted Variable Font (`assets/fonts/dm-sans-latin.woff2`):** Eliminated third-party Google Fonts stylesheet chaining (`0` external requests).
- **Minified Build & Critical CSS Inlining (`scripts/build.js`, `package.json`, `index.html`):** Added an `esbuild`-based build script that produces minified JS bundles (`77.0 KiB` vs. `161.0 KiB` raw) and minifies/inlines `css/paper-material.css` + `css/site.css` (`21.8 KiB` raw / `11.3 KiB` total compressed HTML) with `assets/...` relative paths compatible with both root and GitHub Pages `/waveform/` subpaths.

### 2.3 On-Demand Module Splitting & Clean Exports
- **Lazy Visualizer Loading (`index.html`, `js/features.js`):** Deferred `flower.min.js`, `js/orb.min.js`, and `js/orb-export.min.js` out of startup so they load only when the user selects or hovers `Flower` or `Orb`.
- **Clean Muxer Resolution (`js/orb.js`):** Ordered `import('../mp4-muxer.js')` first to eliminate spurious `404 /js/mp4-muxer.js` requests during Orb MP4 export.
- **Idle-Deferred Initial Canvas Draw (`script.js`):** Deferred non-critical idle lines waveform paint and pruned obsolete legacy handlers for removed UI sections.

### 2.4 Accessibility & Agentic Browsing Fixes
- **Native Radio Semantics (`js/features.js`, `css/site.css`):** Removed invalid `aria-pressed` attributes from `<label class="style-card">` elements and wired keyboard radio change events alongside click handlers, fixing both `aria-allowed-attr` and `agent-accessibility-tree`.
- **Label-in-Name Alignment (`index.html`, `script.js`):** Removed mismatched `aria-label` overrides on `#dropZone` so its accessible name directly matches its visible dropzone text (`label-content-name-mismatch` resolved).

### 2.5 Express Server Delivery (`server.js`)
- Enabled `compression` (gzip) middleware and tiered `Cache-Control` headers (`no-cache` for HTML documents; `public, max-age=31536000, immutable` for `/assets/*` and `.min.js` bundles).

---

## 3. Verification Summary

- Build & Syntax Checks: `npm run build` and `npm run lint` pass with exit code `0`.
- Browser Functional Smoke Tests: Audio upload (`WAV`), hero player transport, `Lines` / `Flower` / `Orb` live switching, all 5 WebGL flower sub-cards, and all three WebCodecs exports (`visualizer-16x9.mp4`, `flower-1x1.webm`, `orb-1x1.mp4`) succeeded with **0 console errors** and **0 failed network requests**.
- Visual Regression: Desktop (`0.019%` pixel diff) and Flower Open (`0.696%` pixel diff) verified visually against baseline captures; all temporary test files removed.
