# Waveform — Performance Optimization Results & Verification

**Audit & Verification Date:** December 17, 2026  
**Benchmark Tooling:** Lighthouse `13.8.0` (3x Mobile + 3x Desktop passes, median values reported), Chromium Headless Shell, Playwright + `pixelmatch` visual diffing

---

## 1. Summary Comparison (Before vs. After)

### 1.1 Mobile (Simulated Moto G Power, Slow 4G, 4x CPU Slowdown)

| Category / Metric | PSI Production Baseline (`github.io`) | Local Baseline (Single Run) | Local Final (Median of 3 Runs) | Delta vs. Local Baseline |
|---|---:|---:|---:|---|
| **Performance** | 49 | 45 | **100** | **+55 pts** (Runs: 100, 99, 100) |
| **Accessibility** | 94 | 94 | **100** | **+6 pts** |
| **Best Practices** | 100 | 100 | **100** | Preserved |
| **SEO** | 100 | 100 | **100** | Preserved |
| **Agentic Browsing** | 1 / 2 (50) | 1 / 2 (50) | **2 / 2 (100)** | **+50 pts** |
| **First Contentful Paint (FCP)** | 1.7 s | 2.7 s (2,700 ms) | **0.89 s (885 ms)** | **-67.2%** |
| **Largest Contentful Paint (LCP)** | 9.1 s | 8.5 s (8,500 ms) | **1.58 s (1,578 ms)** | **-81.4%** |
| **Total Blocking Time (TBT)** | 830 ms | 1,600 ms | **56 ms** | **-96.5%** |
| **Cumulative Layout Shift (CLS)** | 0 | 0 | **0.0024** | Passing ($\le 0.1$) |
| **Speed Index (SI)** | 6.3 s | 2.7 s (2,700 ms) | **1.26 s (1,256 ms)** | **-53.5%** |
| **Time to Interactive (TTI)** | — | 8.7 s (8,700 ms) | **2.01 s (2,011 ms)** | **-76.9%** |

### 1.2 Desktop (Median of 3 Runs)

| Category / Metric | Local Baseline | Local Final (Median of 3 Runs) | Delta |
|---|---:|---:|---|
| **Performance** | 94 | **100** | **+6 pts** (Runs: 100, 100, 100) |
| **Accessibility** | 94 | **100** | **+6 pts** |
| **Best Practices** | 100 | **100** | Preserved |
| **SEO** | 100 | **100** | Preserved |
| **Agentic Browsing** | 50 (1 / 2) | **100 (2 / 2)** | **+50 pts** |
| **First Contentful Paint (FCP)** | 721 ms | **261 ms** | **-63.8%** |
| **Largest Contentful Paint (LCP)** | 1,533 ms | **381 ms** | **-75.1%** |
| **Total Blocking Time (TBT)** | 71 ms | **1 ms** | **-98.6%** |
| **Cumulative Layout Shift (CLS)** | 0.0059 | **0.0021** | Passing ($\le 0.1$) |
| **Speed Index (SI)** | 1,036 ms | **463 ms** | **-55.3%** |
| **Time to Interactive (TTI)** | 1,569 ms | **460 ms** | **-70.7%** |

---

## 2. Resource Payload & Main-Thread Breakdown (Mobile Lab Audit)

| Metric | Local Baseline | Local Final | Reduction |
|---|---:|---:|---|
| **Total Transfer Size** | 1,834,031 B (~1,791 KiB) | **238,959 B (~233 KiB)** | **-87.0%** |
| **Image Transfer** | 1,493,997 B (~1,459 KiB) | **125,495 B (~123 KiB)** | **-91.6%** |
| **Script Transfer** | 190,722 B (~186 KiB) | **21,088 B (~20.6 KiB)** | **-88.9%** |
| **External Render-Blocking Stylesheets** | 3 (34,378 B) | **0** (inlined minified CSS in compressed HTML) | **-100%** |
| **Document HTML Transfer** | 33,633 B | **11,315 B** (gzipped, includes inline CSS) | **-66.4%** |
| **Third-Party Requests** | 2 (Google Fonts CDN) | **0** (local `dm-sans-latin.woff2`) | **-100%** |
| **Main-Thread Work Breakdown** | 4,809 ms | **1,286 ms** | **-73.3%** |
| **JS Bootup Time** | 2,130 ms | **219 ms** | **-89.7%** |

---

## 3. Audit-by-Audit Resolution Status

| Baseline Failed / Flagged Audit | Baseline State | Final Status |
|---|---|---|
| `aria-allowed-attr` | Failed (`aria-pressed` on `<label class="style-card">`) | **Passed** |
| `agent-accessibility-tree` | Failed (1 / 2 Agentic Browsing) | **Passed (2 / 2)** |
| `label-content-name-mismatch` | Failed (`#dropZone` `aria-label`) | **Passed** |
| `forced-reflow-insight` | Failed (`458 ms` forced reflow) | **Passed** (`0` forced reflows) |
| `render-blocking-insight` | Failed (`450 ms` savings) | **Passed** |
| `unminified-css` | Failed (`11 KiB` savings) | **Passed** |
| `unminified-javascript` | Failed (`49 KiB` savings) | **Passed** |
| `unused-javascript` | Failed (`74 KiB` savings) | **Passed** |
| `network-dependency-tree-insight` | Failed (Google Fonts chain) | **Passed** |
| `document-latency-insight` | Failed (`22 KiB` savings, uncompressed) | **Passed** (`compression` gzip enabled) |
| `cache-insight` | Flagged on local server | **Passed** (`1y immutable` for `/assets/` & `.min.js`) |
| `image-delivery-insight` | Failed (`504–580 KiB` savings) | **Improved (`41 KiB` remaining)** on paper grain tile (`29K` + `24K` WebP left near-lossless to preserve exact surface tooth) |
| `lcp-discovery-insight` | Not applicable / Failed | Informational (`fetchpriority` warning triggers because Lighthouse selects `section.intro` CSS background `sheet-grain-tile.webp` as LCP element rather than HTML `<img>`; already preloaded with `fetchpriority="high"`) |

---

## 4. Visual Regression & Functional Verification

### 4.1 Visual Pixel Diff (`pixelmatch`, threshold `0.12`)
- **Desktop (`1280×1256` full-page):** `306` pixels changed out of `1,607,680` (**0.019% diff**). Warm-ivory cotton-rag paper surface, multi-layer fibres, slurry clouding, lifted torn edges, 7-tone exposed cellulose fibres, brass paperclip, transparent hero microphone + masking tape + radiate ticks, mustard step pills, audio player, and 3 style cards are visually preserved.
- **Flower Picker Open (`1280×1393` full-page):** `12,412` pixels changed (**0.696% diff**, minor WebGL subpixel dot sampling shift from `256px` preview WebPs while preserving crisp rose/hibiscus/blue-cosmos/sunflower/white-daisy halftone renders).
- **Direct Visual Inspection:** Pre- vs. post-optimization desktop, mobile, and flower-picker screenshots verified visually; WebP alpha transparency (`srgba`) confirmed cleanly against the paper background.

### 4.2 Functional End-to-End Verification (Chromium Headless)
- Console errors: **`0`**
- Failed / 4xx–5xx network requests: **`0`**
- `test.wav` upload, Web Audio decoding, duration display, and button activation: **Passed**
- Hero player play/pause state (`aria-pressed` transitions + waveform render): **Passed**
- Lazy loading & canvas rendering across `Lines`, `Flower` (all 5 WebGL flower sub-cards populated and non-blank), and `Orb`: **Passed**
- Browser WebCodecs exports:
  - `Lines` export: **`visualizer-16x9.mp4`** (Passed)
  - `Flower` export: **`flower-1x1.webm`** (Passed)
  - `Orb` export: **`orb-1x1.mp4`** (Passed)
