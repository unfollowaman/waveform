# Waveform — Performance Baseline & Root-Cause Analysis

**Audit Date:** December 16, 2026  
**Target Site:** Waveform (`index.html`, static production build + Express server on port `3000` / GitHub Pages `https://unfollowaman.github.io/waveform/`)  
**Visual Mandate:** Preserve 100% of the approved warm-ivory handmade cotton-rag paper aesthetic (multi-layer fibres, matte tooth micrograin, slurry pulp clouding, lifted torn edges, exposed 7-tone cellulose fibres, localized shadows, vintage microphone + masking tape + radiate marks, brass paperclip, mustard step pills, audio transport, and flower sub-cards).

---

## 1. Attached PageSpeed Insights Report (Production Mobile Baseline)

Extracted directly from the supplied PageSpeed Insights report screenshot (`https://unfollowaman.github.io/waveform/`, captured Dec 16, 2026 at 11:36:22 PM, Emulated Moto G Power, Slow 4G throttling, Lighthouse `13.0.0`):

### 1.1 Field Data (CrUX — Real-User Experience)
- **Status:** `No Data` (Origin / URL lacks sufficient CrUX telemetry). All baseline measurements below are **Lab Data**.

### 1.2 Category Scores (PSI Mobile)
| Category | Score | Status |
|---|---:|---|
| Performance | **49 / 100** | Poor |
| Accessibility | **94 / 100** | Needs Improvement |
| Best Practices | **100 / 100** | Pass |
| SEO | **100 / 100** | Pass |
| Agentic Browsing | **1 / 2** | Failed 1 check |

### 1.3 Core & Lab Performance Metrics (PSI Mobile)
| Metric | Value | Threshold Status |
|---|---:|---|
| First Contentful Paint (FCP) | **1.7 s** | Good ($\le 1.8\text{ s}$) |
| Largest Contentful Paint (LCP) | **9.1 s** | Poor ($> 4.0\text{ s}$) |
| Total Blocking Time (TBT) | **830 ms** | Poor ($> 600\text{ ms}$) |
| Cumulative Layout Shift (CLS) | **0** | Good ($\le 0.1$) |
| Speed Index (SI) | **6.3 s** | Poor ($> 5.8\text{ s}$) |

### 1.4 Opportunities, Diagnostics & Failed Audits (PSI Mobile)
1. **Improve image delivery — Est. savings: `1,007 KiB`** (`1,168.5 KiB` flagged for `/assets/hero-microphone.png` referenced twice: `584.2 KiB` HTML `<img>` + `584.2 KiB` CSS `mask-image`).
2. **Use efficient cache lifetimes — Est. savings: `1,816 KiB`** (`2,104 KiB` total across images, fonts, JS, CSS on GitHub Pages short TTL `10m` / `None`).
3. **Render-blocking requests — Est. savings: `130 ms`**:
   - `/css/paper-material.css` (`3.8 KiB`, `750 ms`)
   - `/css/site.css` (`6.0 KiB`, `750 ms`)
   - `https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap` (`1.3 KiB`, `750 ms`)
4. **Forced reflow**:
   - `js/paper-material.js:830:28` — `648 ms`
   - `js/features.js:158:33` — `83 ms`
   - `js/paper-material.js:910:48` — `31 ms`
5. **Network dependency tree — Max critical path latency: `1,334 ms`** (chains through `index.html` $\rightarrow$ Google Fonts stylesheet $\rightarrow$ `woff2` + `paper-material.css` + `site.css`).
6. **Minimize main-thread work — `2.5 s`** (`Script Evaluation: 1,023 ms`, `Style & Layout: 892 ms`, `Other: 348 ms`, `Parse HTML & CSS: 78 ms`, `Rendering: 68 ms`, `Script Parsing & Compilation: 50 ms`, `Garbage Collection: 11 ms`).
7. **Minify JavaScript — Est. savings: `16 KiB`** (`script.js`, `js/paper-material.js`, `js/orb.js`, `flower.js`).
8. **Avoid long main-thread tasks — `7 long tasks found`**.
9. **Accessibility (`94 / 100`) — Failed Audit**:
   - `aria-allowed-attr`: `[aria-*]` attributes do not match their roles on all 3 `<label class="style-card" aria-pressed="...">` elements (`lines`, `flower`, `orb`).
10. **Agentic Browsing (`1 / 2`) — Failed Audit**:
    - `agent-accessibility-tree`: "Accessibility tree is not well-formed" caused by the same unsupported `aria-pressed` attribute on `<label class="style-card">`.

---

## 2. Local Baseline Audit (Measured Against Live Local Server `http://127.0.0.1:3000/`)

Executed locally with **Lighthouse `13.8.0`** against Chromium Headless Shell (`/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell`):

### 2.1 Category Scores & Metrics (Local Lab Baseline)
| Metric / Category | Local Mobile (Moto G4, 4x CPU, Slow 4G) | Local Desktop |
|---|---:|---:|
| **Performance Score** | **45 / 100** | **94 / 100** |
| **Accessibility Score** | **94 / 100** | **94 / 100** |
| **Best Practices Score** | **100 / 100** | **100 / 100** |
| **SEO Score** | **100 / 100** | **100 / 100** |
| **Agentic Browsing** | **50 / 100 (`1/2`)** | **50 / 100 (`1/2`)** |
| **First Contentful Paint (FCP)** | **2.7 s** (`2,728 ms`) | **0.7 s** (`721 ms`) |
| **Largest Contentful Paint (LCP)** | **8.5 s** (`8,486 ms`) | **1.5 s** (`1,533 ms`) |
| **Total Blocking Time (TBT)** | **1,600 ms** (`1,596 ms`) | **70 ms** (`71 ms`) |
| **Cumulative Layout Shift (CLS)** | **0** | **0.006** |
| **Speed Index (SI)** | **2.7 s** (`2,728 ms`) | **1.0 s** (`1,036 ms`) |
| **Time to Interactive (TTI)** | **8.7 s** (`8,733 ms`) | **1.6 s** (`1,569 ms`) |

### 2.2 Local Audits & Main-Thread Breakdown
- **Mobile Main-Thread Work (`4.81 s`)**:
  - `Script Evaluation`: `2,081 ms`
  - `Style & Layout`: `1,886 ms`
  - `Other`: `429 ms`
  - `Rendering`: `193 ms`
  - `Parse HTML & CSS`: `147 ms`
  - `Script Parsing & Compilation`: `71 ms`
- **Forced Reflow (Local Mobile / Desktop)**:
  - `js/paper-material.js:829:28` (`renderElementTornEdge`): `425 ms` mobile / `468 ms` desktop
  - `js/features.js:157:33` (`renderStyleThumbnails`): `33 ms` mobile / `32 ms` desktop
  - `js/paper-material.js:909:48` (`ResizeObserver`): `35 ms` desktop
- **Additional Local Failed Audits**:
  - `label-content-name-mismatch`: `<div id="dropZone" role="button" aria-label="Add audio file">` does not contain its visible text (`"Drop an audio file, or browse"`).
  - `unminified-css`: `11 KiB` estimated savings (`css/paper-material.css`, `css/site.css`).
  - `unminified-javascript`: `49 KiB` estimated savings (`script.js`, `js/paper-material.js`, `js/orb.js`, `flower.js`, etc.).
  - `unused-javascript`: `74 KiB` estimated savings (`script.js`: `54.6 KiB` unused, `js/orb.js`: `21.4 KiB` unused on initial load).
  - `render-blocking-insight`: `450 ms` mobile / `80 ms` desktop.
  - `image-delivery-insight`: `504 KiB` mobile / `580 KiB` desktop (`/assets/hero-microphone.png`).

---

## 3. Codebase & CDP Profiler Root-Cause Findings

A live 4x-CPU-throttled Chrome DevTools Profiler (`Profiler.start`) + network trace on initial load revealed the exact bottlenecks:

1. **Duplicate Uncompressed Hero Image Fetch (`1,196,506 bytes` = `1.14 MiB` transferred)**:
   - `/assets/hero-microphone.png` (`480×1033`, `598,253 B`) is requested by `<img class="hero-mic-img" src="assets/hero-microphone.png">` AND referenced a second time in `css/site.css:267-268` (`mask-image: url("../assets/hero-microphone.png")`).
   - Displayed width is `112px` on desktop and `92px` on mobile, so `480×1033` in raw PNG format is ~8–10x larger than an optimal AVIF/WebP asset.

2. **Paper Torn-Edge Layout Thrashing (`2,021.8 ms` self-time under 4x CPU throttle)**:
   - `js/paper-material.js` (`initResponsiveTornEdges` -> `renderElementTornEdge`) iterates across all 13 `.paper-sheet`, `.paper-inset`, and `.paper-label` elements synchronously on `DOMContentLoaded`.
   - For each element it reads `el.offsetWidth` / `el.offsetHeight`, then immediately writes DOM (`remove()`, `insertAdjacentHTML("afterbegin", underSvg)`, `insertAdjacentHTML("beforeend", overSvg)`), inline CSS properties (`--_torn-clip`), and classes (`paper-torn-hydrated`). Because cards/pills/insets are nested, every write invalidates layout for subsequent reads (`13+` back-to-back forced synchronous reflows).
   - `ResizeObserver` immediately triggers another unbatched pass reading `el.offsetWidth`/`el.offsetHeight` instead of `entry.borderBoxSize`.

3. **Eager Off-Screen Flower Asset & WebGL Startup (`893.6 KB` + `1,208 ms` 4x CPU)**:
   - `#flower-options` starts `hidden` (`display: none`), yet `flower.js` immediately creates **5 WebGL contexts**, compiles **5 GLSL shader programs** (`96.9 ms` + `13.9 ms`), and downloads/uploads **all 5 full `1080×1080` WebP flower textures** (`893.6 KB` total; `setTexture`: `1,097.6 ms` 4x CPU self-time!).
   - Simultaneously, `js/features.js` (`loadFlowerImages`) downloads the same 5 `1080×1080` WebPs again (`rose.webp` is downscaled on CPU inside `halftone.js:build()` to `128×128`, costing `146.5 ms`).
   - `renderStyleThumbnails()` in `js/features.js` also runs twice on boot and interleaves `getBoundingClientRect()` reads with `canvas.width`/`canvas.height` mutations (`33 ms` forced reflow).

4. **Synchronous Procedural Paper Texture Synthesis on Main Thread (`~375 ms` 4x CPU)**:
   - `initMaterialTextures()` synchronously executes pixel loops (`makePeriodicNoiseGrid`, `buildMatteToothDataUri`, `buildPulpCloudDataUri`) and PNG `canvas.toDataURL("image/png")` encoding (`~280 KB` data URIs) + 4 complex SVG `encodeURIComponent` data URIs (`~194 KB`), writing `~477 KB` of CSS custom properties onto `:root` before textures even appear.

5. **Render-Blocking Stylesheets & External Google Font Chain**:
   - `css/paper-material.css`, `css/site.css`, and `https://fonts.googleapis.com/css2?family=DM+Sans...` block first paint (`450 ms` local / `130–750 ms` PSI; `1,334 ms` critical path latency).

6. **Unminified & Unused Initial JavaScript + Dead Legacy Code + No HTTP Compression**:
   - `script.js` (`68.9 KB`) contains ~400+ lines of dead DOM handlers targeting removed legacy IDs (`#editSection`, `#showEditBtn`, `#aspectRatioSection`, `#card16x9`, `#card9x16`, `#overviewCanvas`), contributing `54.6 KB` unused JS.
   - `js/orb.js` (`24.7 KB`) executes Fibonacci sphere generation (`2400` points) and registers export/preview code upfront even though `Lines` is active (`21.4 KB` unused JS).
   - `server.js` serves raw uncompressed JS/CSS/HTML without `compression` (`gzip`/`brotli`) or `Cache-Control` headers.

7. **Accessibility & Agentic Tree Attributes**:
   - `aria-pressed` on `<label class="style-card">` in `js/features.js:266-268` breaks both Lighthouse Accessibility (`94`) and Agentic Browsing (`1/2`), while `#dropZone` `aria-label="Add audio file"` triggers `label-content-name-mismatch`.
