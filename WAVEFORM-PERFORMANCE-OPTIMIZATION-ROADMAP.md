# Waveform — Performance Optimization Roadmap

This roadmap sequences every optimization into verifiable phases that maximize mobile and desktop Lighthouse scores while **strictly preserving 100% of the approved handmade cotton-rag paper design and audio-visualizer functionality**.

---

## Optimization Principles
1. **Zero Visual Compromise:** Never remove or degrade fibres, micrograin, slurry clouding, torn edges, exposed cellulose fibres, shadows, typography, hero mic blend, or flower sub-cards.
2. **Zero Functional Regressions:** Keep all 3 styles (`Lines`, `Flower`, `Orb`), audio preview player, drag-and-drop/file upload, WebCodecs MP4/WebM exports, keyboard navigation, and mobile tap-highlight suppression intact.
3. **Measure Before & After:** Validate every major phase against Lighthouse Mobile/Desktop, pixel-diff screenshots, and interactive smoke tests.

---

## Phased Execution Plan

### Phase 1 — Accessibility (`94 -> 100`) & Agentic Browsing (`1/2 -> 2/2`)
- **Target:** `js/features.js`, `index.html`, `script.js`, `css/site.css`
- **Changes:**
  - Remove invalid `aria-pressed` attributes from `<label class="style-card">` elements (`js/features.js`); rely on the native `<input type="radio" name="style-choice">` `.checked` state (which already drives both the accessibility tree and `.style-card input:checked + .style-surface` styling).
  - Clean up redundant `.style-card[aria-pressed="true"]` CSS hooks (keep `:checked`) and update `#dropZone` `aria-label` to match its visible primary text (`"Drop an audio file, or browse"` initially, `"Replace audio file"` once loaded) to resolve `label-content-name-mismatch`.
- **Expected Impact:** Accessibility `94 -> 100`, Agentic Browsing `1/2 -> 2/2`.
- **Visual / Functional Risk:** None.

---

### Phase 2 — Image & Flower Asset Optimization (LCP `8.5s / 9.1s -> <= 1.8s`, Transfer `-1.9 MB`)
- **Target:** `assets/hero-microphone.*`, `assets/flowers/thumb/*.webp`, `index.html`, `css/site.css`, `js/features.js`, `flower.js`
- **Changes:**
  - Generate retina-crisp `assets/hero-microphone.avif` and `assets/hero-microphone.webp` (`360×775`, preserving alpha transparency, proportions, tape, and radiate marks) — cutting hero image weight from `598 KB` down to `~35–55 KB` (~90% reduction).
  - Render hero mic via `<picture>` (`.avif` source + `.webp` fallback `<img>` with `fetchpriority="high"` + `decoding="async"` + explicit `width`/`height`) AND add `<link rel="preload" as="image" ...>` in `<head>`.
  - Eliminate the duplicate `hero-microphone.png` CSS `mask-image` network request in `css/site.css`: bind `--hero-mic-mask` dynamically from the already-loaded `img.currentSrc` (or reuse the single preloaded image from browser cache), resulting in **1 image download instead of 2**.
  - Generate `256×256` preview WebPs (`assets/flowers/thumb/*.webp`, `~6–10 KB` each) for preview rendering (`rose-256.webp` for the `Flower` style card thumbnail, plus the 5 flower selector sub-cards), while retaining the full `1080×1080` WebPs lazily for WebGL video export.
  - Defer loading the other 4 flower thumbnails and creating the 5 flower WebGL contexts in `flower.js` until the user selects the `Flower` style (or hovers/focuses the `Flower` card for instant perception), and ensure `renderer.render(0, 0, 0)` paints an immediate crisp frame upon load.
- **Expected Impact:** Eliminates `~1.0–1.9 MB` initial payload, cuts `1,208 ms` 4x-CPU WebGL/texture upload off startup, drops Mobile LCP by `~5–6+ seconds`.
- **Visual / Functional Risk:** Low; verify hero mic and flower halftone/WebGL previews visually against baseline screenshots.

---

### Phase 3 — Eliminate Forced Reflows & Optimize Paper Material Engine (`TBT 1,600ms -> <= 100ms`)
- **Target:** `js/paper-material.js`, `js/features.js`
- **Changes:**
  - Refactor `js/paper-material.js` torn-edge hydration into a **strict batched Read $\rightarrow$ Compute $\rightarrow$ Write pipeline**:
    - Phase 1 (Read): Measure all `.paper-sheet`, `.paper-inset`, `.paper-label` geometry (`offsetWidth`, `offsetHeight`, pill classes) in a single pass with zero DOM writes.
    - Phase 2 (Compute): Synthesize SVG markup & clip paths purely in memory.
    - Phase 3 (Write): Apply all DOM insertions (`DocumentFragment` / batched `insertAdjacentHTML`), `--_torn-clip`, and `.paper-torn-hydrated` together without touching layout properties.
    - Use `ResizeObserver` `borderBoxSize`/`contentRect` (or batched read-then-write) to avoid layout thrashing on subsequent frames.
  - Eliminate the synchronous `~375 ms` pixel-by-pixel PNG/SVG generation on startup:
    - Pre-bake the exact deterministic default cotton-rag textures (`grain.webp`, `pulp.webp`, `sheet-grain.webp`, `sheet-pulp.webp`, and compact SVG fibre tiles) as lightweight static assets in `assets/paper/` referenced directly by CSS defaults — while preserving `buildMatteToothDataUri`, `buildPulpCloudDataUri`, `buildFibreTileDataUri`, `applyGrainChannels`, `applyPaperColorFamily`, and `applyEdgeRoughness` cleanly for dynamic customization!
    - Bonus: cotton-rag texture renders immediately on First Paint with zero JS blocking and zero `477 KB` `:root` string reallocation!
  - Fix `renderStyleThumbnails()` in `js/features.js`: batch all `getBoundingClientRect()` reads before mutating `canvas.width`/`canvas.height`, and redraw only the `flower` thumbnail canvas on `rose` load instead of redrawing `lines` and `orb` redundantly.
- **Expected Impact:** Forced reflow `458 ms -> 0 ms`; main-thread `Script Evaluation` and `Style & Layout` drop by `> 60–75%`; Mobile TBT drops dramatically.
- **Visual / Functional Risk:** Medium-low; verify pixel-by-pixel equivalence of every paper layer, torn edge, fibre, and shadow.

---

### Phase 4 — Critical Rendering Path, CSS/JS Minification, Lazy Loading & Compression
- **Target:** `index.html`, `css/`, `js/`, `script.js`, `server.js`, `package.json`
- **Changes:**
  - **Self-host `DM Sans` woff2 (latin subset)** or load cleanly from `assets/fonts/` with `font-display: swap` + preload critical display font (`Instrument Serif` regular + italic), eliminating the `1,334 ms` third-party Google Fonts stylesheet chain completely while keeping `CLS = 0`.
  - **Eliminate render-blocking CSS:** Inline minified critical CSS (`paper-material` + `site` styles are only `~5.5 KB` gzipped total!) or inline above-the-fold CSS cleanly in `<head>`, achieving `0 ms` render-blocking requests!
  - **Lazy-load non-active visualizers (`orb.js`, `orb-export.js`)** on `Orb` selection (`style === 'orb'`) or idle interaction, removing `~31 KB` unused JS from initial parse/compile/execution.
  - **Clean dead DOM listeners in `script.js`** only where verified safe, and generate production minified `.min.js` bundles via `esbuild` in `npm run build` (keeping readable source `.js`/`.css` files intact alongside `.min.js` for GitHub Pages + local serving).
  - **Server Optimization (`server.js`):** Enable gzip/brotli compression (`compression`) and sensible `Cache-Control` `maxAge` headers (`1y` immutable for `/assets/*` and versioned/hashed assets, `1d`/`1h` for HTML/JS/CSS) so static delivery passes cache & compression checks cleanly.
- **Expected Impact:** `0 ms` render-blocking requests, `0 KiB` unminified CSS/JS, minimal unused JS, faster FCP/LCP/SI.
- **Visual / Functional Risk:** Low; verify zero FOUC, zero CLS, and full functionality across all 3 visualizers and exports.

---

### Phase 5 — Multi-Run Benchmarking, Visual Diff Verification & Final Reporting
- Run 3x Lighthouse Mobile + 3x Lighthouse Desktop benchmarks and compute medians.
- Capture post-optimization desktop + mobile + flower-open screenshots and compare against pre-optimization baseline screenshots (`pixelmatch` + manual visual review).
- Run live interactive Playwright E2E smoke tests (`test.wav` upload, hero audio player, `Lines`/`Flower`/`Orb` switching, exports).
- Write `/WAVEFORM-PERFORMANCE-RESULTS.md` and `/WAVEFORM-PERFORMANCE-FINAL-REPORT.md`.
