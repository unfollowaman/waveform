# Waveform — Complete Visual Revamp Roadmap & Engineering Audit

**Status:** Active Execution (`Phase 1 → Phase 12`)
**Authoritative Visual Target:** Reference Image (`file_00000000907481fa9b2f42483f7c67f8_91c302c7.png`)
**Authoritative Material Implementation:** `public/assets/aistudio/Waveform_Handmade_Paper_Material_Lab_00a0fbdf.html`
**Authoritative Engineering Spec:** `public/assets/aistudio/Waveform_Paper_Material_Engineering_Specification_5c64c985.md`

---

## Part 3 — Pre-Implementation Engineering Audit

### A. Material Integration Blockers

| ID | Severity | Blocker Description | Affected Targets | Resolution |
|---|---|---|---|---|
| **M-1** | **Critical** | **Host `overflow: hidden` / `border-radius` clipping:** `.paper-sheet`, `.paper-inset`, and `.paper-label` render `.paper-edge-under` (`-34px` bleed) and `.paper-edge-over` (`-16px` bleed) with ambient shadows (`y: 11.5px`, `blur: 11.5px`). Any `overflow: hidden` on a paper host chops shadows, lifted lips, and protruding cotton fibres. | `.paper-sheet`, `.paper-inset`, `.paper-label`, `.dropzone`, `.style-surface` | Never put `overflow: hidden` on paper hosts. Keep outer `body` `overflow-x: hidden` and give `.page` `>= 24px` desktop (`>= 16px` mobile) inline padding so shadows breathe without horizontal scrollbars. Isolate `overflow: hidden` strictly to inner non-paper frames (such as `#000000` canvas thumbnails). |
| **M-2** | **Critical** | **Hidden / collapsed dynamic containers skip torn-edge synthesis:** `renderElementTornEdge(el)` aborts when `w < 8 \|\| h < 8`. Elements starting hidden (`#flower-options`, `.drop-loaded`, `#progressContainer`, `#downloadContainer`) or containers resizing when children expand (`#step-style` when Flower grid opens, `#step-export` when progress/download reveals) would show un-torn edges or stale SVG silhouettes unless observed. | `#step-audio`, `#step-style`, `#step-export`, `#flower-options`, `#dropZone`, `#downloadContainer` | Observe ALL `.paper-sheet`, `.paper-inset`, `.paper-label` nodes (including hidden ones) on init with `ResizeObserver` inside `js/paper-material.js`, plus expose `window.WaveformPaper.refreshElement(el)` / `observe(el)` and run edge refresh after layout-affecting state transitions (`audioloaded`, `stylechange`, export start/complete). |
| **M-3** | **High** | **Potential `ResizeObserver` DOM mutation churn:** Re-inserting `<svg>` `.paper-edge-layer` nodes unconditionally in `ResizeObserver` callbacks when pixel dimensions did not change can trigger redundant SVG DOM serialization and layout thrashing. | `js/paper-material.js` (`renderElementTornEdge`) | Memoize `(el._paperLastW, el._paperLastH, el._paperLastRoughness, el._paperLastBg)` on each element and skip re-synthesis when rounded `offsetWidth` × `offsetHeight` and material parameters are unchanged (while allowing `force = true` on theme/roughness updates). |
| **M-4** | **High** | **Tailwind utility dependency mismatch:** The Material Lab HTML loads CDN Tailwind for Test Lab framing, while production Waveform uses plain modular CSS (`css/site.css`) with no build step or Tailwind runtime. | `index.html`, `css/paper-material.css` | Extract ONLY the pure CSS material block (`#waveform-paper-material-css` lines 31–358: `:root` through `.paper-tint-mustard`) into standalone `css/paper-material.css`. Exclude all `.dev-panel`, `.macro-*`, `.compare-*`, `.lab-*`, and Tailwind references. |
| **M-5** | **Medium** | **Missing Italic & Headline Font Weights:** Currently `css/site.css` only loads regular `Instrument Serif` (`400 normal`). The reference hero headline relies on `Instrument Serif` **italic** for *"moving video."* and footer credit *"Made by @unfollowaman"*, plus `Instrument Serif` regular for headings and labels. | `/assets/fonts/instrument-serif-v5-latin-italic.woff2`, `index.html`, `css/site.css` | Preload and register `@font-face` for `Instrument Serif` (`font-style: italic; font-weight: 400`) pointing to `../assets/fonts/instrument-serif-v5-latin-italic.woff2`, alongside regular `Instrument Serif` and `DM Sans` (`400`, `500`, `600`, `700`). |
| **M-6** | **Medium** | **Fixed `.paper-page::before` stacking & z-index:** `.paper-page::before` uses `position: fixed; inset: 0; z-index: -1` inside `.paper-page` (`isolation: isolate`). Adding positive-z or negative-z backgrounds on `html` or `.page` wrapper could accidentally cover the full-page cotton-rag fibre layer. | `html`, `body.paper-page`, `.page` | Apply `.paper-page` directly on `<body>` (never `background` on `.page`), keep `.page` `position: relative; z-index: 1; background: transparent`, and set `html { background-color: var(--paper-page-bg); }` as seamless overscroll match. |

### B. Browser & Rendering Compatibility

| ID | Severity | Compatibility Issue | Details & Mitigation |
|---|---|---|---|
| **C-1** | **High** | **CSS `clip-path: path(...)` + `feGaussianBlur` fallback:** Safari/Chromium modern engines support `clip-path: path(...)` + `-webkit-clip-path: path(...)`. Pre-hydration CSS fallback filters (`#paper-deckle-*`, `#paper-clip-*`) are retained in `#waveform-paper-svg-defs` (zero visual footprint) so surfaces render deckled before/if hydration fails. | Embed `#waveform-paper-svg-defs` directly at top of `<body>` and verify Safari `-webkit-clip-path` property setting alongside `--_torn-clip`. |
| **C-2** | **High** | **WebCodecs (`VideoEncoder` / `AudioEncoder`) availability:** `js/features.js` checks `(typeof VideoEncoder !== 'undefined') && (typeof AudioEncoder !== 'undefined')` and reveals `#export-warning`. Export error/warning states must stay accessible and legible on `.paper-sheet`. | Preserve `#export-warning`, disable export buttons gracefully when unsupported, and style alert typography in deep readable warm crimson (`#9e2a20`) on `#f9f4ee`. |
| **C-3** | **Medium** | **Canvas Purity vs Paper Material:** Visualizing canvases (`#previewCanvas`, `#flowerStageCanvas`, `#orb-preview`, `.style-thumb canvas`, `.flower-preview-card canvas`) encode video frames and preview output; applying grain/paper overlays inside `#000000` regions would corrupt contrast and pixel output. | Strictly keep `#000000` canvas backgrounds inside crisp rounded containers (`border-radius: 8px; overflow: hidden`) framed *by* `.paper-inset`, never textured on top of `<canvas>`. |
| **C-4** | **Medium** | **Container Playwright binary mismatch:** Installed `playwright@1.62.1` expects `chromium_headless_shell-1259`, whereas the environment supplies `/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell` (`1247`). | Do not mutate `package.json` or test files; execute headless verification against the container's `/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell` executable and document clearly in the report. |

### C. Visual Fidelity Gaps (Current UI vs. Reference Screenshot)

1. **Global Substrate:** Cold `#fafafa` minimalist surface -> Warm ivory 6-layer handmade cotton-rag `.paper-page` (`#ebe1d8`) with seamless prime-tiled fibres (`293px`, `197px`), matte tooth (`211px`), and slurry pulp clouding (`389px`).
2. **Site Header:** Plain left wordmark with full bottom border -> Terracotta/brown vertical bar waveform SVG icon + `"Waveform"` serif wordmark on left, plus a slim horizontal hairline rule extending across to the right margin.
3. **Hero Presentation:** Unboxed plain `<h1>` + paragraph -> Focal raised `.paper-sheet` featuring:
   - Brass/warm metallic wire **paperclip** overlapping the top-right torn edge.
   - Internal header strip: waveform icon + `"Waveform"` serif on left, uppercase `"VOICE VISUALIZER"` (`letter-spacing: 0.14em`) on right.
   - Split 2-column interior separated by a vertical hairline:
     - Left column: Hand-crafted vintage silver condenser studio microphone SVG illustration tilted slightly right, 4 ochre radiate sound strokes top-left, ribbed grille, swivel yoke, vertical stand shaft, and translucent **masking tape** strip across the base.
     - Right column: Display headline `"Turn a voice note into a"` / *"moving video."* (`Instrument Serif` italic) with a hand-drawn mustard highlighter brush underline SVG + 3 ochre radial tick marks to its right; muted warm-charcoal lead copy; and nested `.paper-inset` **Audio Player** bar (`▶` brown circular button, `00:00`, symmetrical warm-brown waveform bars, `00:24`).
4. **Layout Architecture:** Asymmetric 2-column sticky black stage + white rail -> Single centered vertical editorial stack (`max-width: 760px`) matching the reference composition: Header -> Hero `.paper-sheet` -> Step 1 `.paper-sheet` -> Step 2 `.paper-sheet` -> Step 3 `.paper-sheet` -> Footer `.paper-label`.
5. **Step Section Headers:** Small sans `1. Add audio` headings -> `.paper-label.paper-tint-mustard` torn dyed-cotton pill badges seated near top-left inside each `.paper-sheet` (`"1. Add audio"`, `"2. Choose a style"`, `"3. Export video"`).
6. **Step 1 (`1. Add audio`):** Plain bordered rectangle -> Warm dashed boundary (`1.5px dashed rgba(94, 84, 76, 0.34)`), centered `.paper-label` upload-icon chip, `"Drop an audio file, or browse"` (`browse` underlined in warm amber/brown), `"MP3, M4A, or WAV up to 50 MB"`, seamlessly transitioning to loaded state (`.fx-drop-added` + `#fileName` + `#fileDuration` + Replace button) on upload.
7. **Step 2 (`2. Choose a style`):** Flat bordered squares -> Three `.paper-inset` paper cards (`Lines`, `Flower`, `Orb`) framing rounded `#000000` preview canvases above centered `Instrument Serif` labels. Selected card shows a crisp mustard-gold perimeter frame (`#ecc05b`/`#dfa840`) and top-right circular mustard checkmark badge (`✓`). Live preview stage (`#preview-cell` wrapping `#previewCanvas`, `#flowerStageCanvas`, `#orb-preview`) integrates cleanly so active styles preview live without breaking initial composition; `#flower-options` reveals the 5 flower sub-cards styled cohesively on warm paper when `Flower` is selected.
8. **Step 3 (`3. Export video`):** Full-width flat black button -> Centered wide warm-umber textured pill CTA (`▶ Create video` with white triangle play glyph + serif-leaning label), centered supporting text below (`#fx-render-note`), plus warm paper-styled progress bar, status messages, and download button.
9. **Footer:** Plain flex footer -> Horizontal hairline rules on left and right flanking a centered torn `.paper-label` slip reading italic *"Made by @unfollowaman"*.

### D. Existing Implementation & Script Conflicts

1. **Unguarded `playheadLine` reference in `script.js`:** Line 1355 (`playheadLine.style.left = ...` inside `runPreviewLoop()`) executes whenever `startPreview()` runs, even though `#playheadLine` is not in `index.html`, causing a `TypeError` if `startPreview()` is called. **Fix:** Guard `if (playheadLine)` in `script.js` AND wire the new interactive Hero Audio Player cleanly with `window.workingAudioBuffer` playback + real-time progress bar & waveform readout.
2. **Event & Selector Contract Preservation:** `script.js`, `js/features.js`, `js/orb.js`, `js/orb-export.js`, and `flower.js` bind tightly to: `#dropZone`, `#fileInput`, `#fileName`, `#fileDuration`, `#decodeError`, `#durationWarning`, `.fx-drop-initial`, `.fx-drop-added`, `.fx-file-name`, `#fx-render-note`, `#preview-cell`, `.canvas-container`, `#previewCanvas`, `#flower-preview-container`, `#flowerStageCanvas`, `#orb-preview`, `.style-card[data-style]`, `input[name="style-choice"]`, `#flower-options`, `#flowerGrid`, `#renderBtn`, `#renderFlowerBtn`, `#renderOrbBtn`, `#progressContainer`, `#progressLabel`, `#progressPercentage`, `#progressBarFill`, `#flowerProgressContainer`, `#flowerProgressPercentage`, `#flowerProgressBarFill`, `#statusLine`, `#flowerStatusLine`, `#downloadContainer`, `#downloadVideo`, `#flowerDownloadContainer`, `#flowerDownloadVideo`, `#export-warning`, `#live-status`. **Every single ID/class/event hook will remain intact.**
3. **Interactive Live Preview Integration (`tests/orb.spec.js`):** `orb.spec.js` requires `#orb-preview` (`1080×1080`) to be laid out with non-zero bounding rect and `IntersectionObserver`-visible when `.style-card[data-style="orb"]` is clicked (even before upload). Mounting `.canvas-container` (`#previewCanvas`), `#flower-preview-container` (`#flowerStageCanvas`), and `#orb-preview` inside their respective `.style-card`'s `.style-thumb` container (stacked over static fallback canvases and hidden via `.is-inactive { visibility: hidden }` when inactive) preserves BOTH exact screenshot aesthetics when idle AND live real-time audio reactivity + full `orb.spec.js` compliance when selected or playing!
4. **Legacy Test Suite Awareness:** ~30 pre-existing Playwright specs in `/tests/` target deprecated 2026-era editor elements (`#showEditBtn`, `#aspectRatioSection`, `#hero-grid`). Those tests will NOT be altered or forged; we will document current pass/fail vs active functional specs honestly.

---

## Part 4 — Blocker Resolution & Implementation Strategy

1. **Pure Material Extraction:** Place `:root` tokens and `.paper-*` classes in `/css/paper-material.css`, SVG `<defs>` (`#waveform-paper-svg-defs`) at top of `<body>` in `/index.html`, and Sections 1–6 procedural JS + hardened `ResizeObserver` lifecycle into `/js/paper-material.js` (loaded cleanly before `site.css` / deferred scripts, with immediate `DOMContentLoaded` init).
2. **Hero Player Engine (`/js/hero-player.js`):** Provide real Web Audio playback for loaded files (`window.workingAudioBuffer`), waveform amplitude extraction mapped cleanly onto the Hero player's warm-brown vertical bars (showing a clean default reference waveform + `00:00` / `00:24` pre-upload, and the loaded clip's real waveform + duration post-upload), playhead bar tint progression, and live driving of the active visualizer (`#previewCanvas`, `#flowerStageCanvas`, `#orb-preview`) during playback!
3. **Guarding Legacy Null Refs:** Patch lines 1303, 1355–1359 in `script.js` with `if (playheadLine)` null checks so preview playback never throws when audio trims UI is absent.

---

## Part 5 — Detailed Multi-Phase Roadmap

### Phase 1 — Engineering Audit & Architecture Mapping *(Completed)*
- **Objective:** Inspect visual reference, Material Lab, Engineering Spec, existing HTML/CSS/JS/tests, and record every blocker before writing styling code.
- **Files:** `/WAVEFORM-VISUAL-REVAMP-ROADMAP.md`
- **Dependencies:** Visual reference, Lab HTML, Spec MD, codebase source files.
- **Validation:** Every ID/event dependency verified (`grep`); zero unverified assumptions.
- **Status:** **Done**

### Phase 2 — Extract & Harden Production Paper Material System
- **Objective:** Stand up the exact 6-layer handmade paper material system in production without Test Lab chrome or Tailwind dependencies.
- **Files:** `/css/paper-material.css`, `/js/paper-material.js`, `/index.html` (`#waveform-paper-svg-defs`)
- **Dependencies:** Phase 1
- **Tasks:**
  1. Copy verbatim production CSS variables & `.paper-page`, `.paper-sheet`, `.paper-inset`, `.paper-inset--warm`, `.paper-label`, `.paper-tint-mustard`, `.paper-edge-*` rules into `/css/paper-material.css`.
  2. Extract Sections 1–6 from Material Lab into `/js/paper-material.js` (omitting Section 7 Dev Inspector and `renderMacroTornEdge`).
  3. Add dimension memoization (`_paperLastW`, `_paperLastH`) inside `renderElementTornEdge` and `window.WaveformPaper` API (`init`, `refreshAll`, `refreshElement`, `observe`).
  4. Embed `#waveform-paper-svg-defs` once inside `<body>`.
- **Expected Visual Result:** Continuous warm ivory cotton-rag `.paper-page` substrate with authentic fibres, matte tooth, and slurry clouding ready for component placement.
- **Validation Criteria:** Zero JS errors, CSS custom properties `--paper-fibres-lg`, `--paper-grain-tile`, `--paper-pulp-tile` populated with valid Data URIs on DOMContentLoaded.
- **Status:** **Done**

### Phase 3 — Typography, Global `.paper-page` Shell & Top Header
- **Objective:** Establish `Instrument Serif` (regular + italic) & `DM Sans` typographic hierarchy, centered editorial column container, and top header bar.
- **Files:** `/index.html`, `/css/site.css`
- **Dependencies:** Phase 2
- **Tasks:**
  1. Register `Instrument Serif` `normal` + `italic` (`@font-face`) and preload both `.woff2` assets.
  2. Configure `<body class="paper-page">` with `overflow-x: hidden` and `.page` centered column (`max-width: 740px`, generous edge padding so shadows never clip).
  3. Build `<header class="site-header">` with terracotta/brown waveform vertical bar SVG logo + `"Waveform"` serif wordmark + horizontal hairline rule (`1px` warm muted brown) extending rightward.
- **Expected Visual Result:** Matches top bar of reference image closely.
- **Validation Criteria:** Fonts render cleanly (zero fallback serif/sans), horizontal rule aligns with wordmark baseline/center, zero horizontal overflow.
- **Status:** **Pending**

### Phase 4 — Hero `.paper-sheet` Shell, Paperclip & Editorial Typography
- **Objective:** Reconstruct the upper focal Hero `.paper-sheet` framing, brass paperclip, internal bar, two-column split, headline with italic emphasis + mustard brush underline, and lead copy.
- **Files:** `/index.html`, `/css/site.css`
- **Dependencies:** Phase 3
- **Tasks:**
  1. Add `.hero-sheet.paper-sheet` with internal top row (`Waveform` + small glyph left, tracked uppercase `VOICE VISUALIZER` right) and 2-column interior split by subtle vertical hairline.
  2. Craft metallic wire **paperclip** SVG clipped over top-right torn edge (behind front loop / over sheet corner authentically with soft shadow).
  3. Set hero `<h1>`: `"Turn a voice note into a"` + `<br><em>moving video.</em>` with custom hand-drawn mustard highlighter underline SVG + 3 ochre radiate tick strokes to right.
  4. Style `.intro-lead` copy underneath in `#5e544c` matching exact width/wrapping.
- **Expected Visual Result:** Torn cotton-rag hero card with crisp upward-lifted rim, realistic paperclip, balanced 2-column editorial layout, unmistakable italic *"moving video."* + mustard brush underline.
- **Validation Criteria:** Torn-edge SVGs hydrate cleanly around hero sheet without clipping paperclip or shadows.
- **Status:** **Done**

### Phase 5 — Vintage Studio Microphone Illustration & Masking Tape SVG
- **Objective:** Create a high-craft, hand-illustrated vintage condenser studio microphone SVG with metallic crosshatch shading, swivel yoke, stand stem, angled masking tape, and 4 upper-left radiate marks.
- **Files:** `/index.html`, `/css/site.css`
- **Dependencies:** Phase 4
- **Tasks:**
  1. Author rich multi-layered inline SVG for the vintage condenser microphone (tilted ~14°, metallic warm-silver gradients, slotted oval grille openings, engraved shading strokes, swivel bracket bolts, tapered stem).
  2. Add translucent beige masking tape SVG strip across the base of the stem with torn serrated short ends and subtle adhesive shadow.
  3. Add 4 hand-drawn warm-amber/ochre radiate marks at upper-left of the mic grille.
  4. Ensure responsive scaling so the microphone remains attractively visible on both desktop and mobile viewports.
- **Expected Visual Result:** Matches reference screenshot's tactile engraved studio microphone aesthetic on the left column of the Hero sheet.
- **Validation Criteria:** Crisp vector rendering at 1x and 2x DPR, proper proportions (~130px–165px height on desktop), `aria-hidden="true"`.
- **Status:** **Done**

### Phase 6 — Interactive Hero Audio Player (`.paper-inset`) & Real Audio Integration
- **Objective:** Build the nested `.paper-inset` Hero audio player bar and connect real Web Audio playback + real loaded waveform rendering without breaking `script.js`.
- **Files:** `/index.html`, `/css/site.css`, `/js/hero-player.js`, `/script.js` (null guard only)
- **Dependencies:** Phase 4
- **Tasks:**
  1. Build `.hero-player.paper-inset` inside right Hero column: circular warm-brown Play/Pause button (`▶`/`⏸` with tactile raised shadow), `#heroTimeCurrent` (`00:00`), `#heroWaveformBars` (36–40 centered symmetrical rounded vertical bars in dark brown `#4e3929`), `#heroTimeTotal` (`00:24`).
  2. Guard `playheadLine` in `/script.js` so `startPreview()`/`stopPreview()` never throw on null DOM references.
  3. Implement `/js/hero-player.js`:
     - Idle state displays signature symmetrical reference bar silhouette and `00:00` / `00:24`; clicking Play when no file is uploaded focuses `#dropZone` and gently highlights Step 1.
     - On `audioloaded`: computes real 38-bar RMS envelope from `window.workingAudioBuffer`, renders true audio duration (`MM:SS`), resets timer to `00:00`, and refreshes `.hero-player` torn edge if needed.
     - During Play: plays `window.workingAudioBuffer` via Web Audio `AudioContext` + `AnalyserNode`, animates progress tint across the brown waveform bars, updates `MM:SS` live, and updates `#previewCanvas` / `#flowerStageCanvas` / `#orb-preview` amplitude reactivity smoothly!
- **Expected Visual Result:** Recessed warm `.paper-inset` audio bar matching the reference player visually while operating as a real interactive audio transport.
- **Validation Criteria:** Zero console errors clicking Play pre-upload or post-upload; time advances accurately and audio stops cleanly on Pause, track end, or new file upload.
- **Status:** **Done**

### Phase 7 — Step 1 (`1. Add audio`) `.paper-sheet`, Dropzone & Loaded States
- **Objective:** Reconstruct Step 1 sheet with mustard label pill, dashed dropzone, centered torn upload icon chip, drag/hover/loaded/error states.
- **Files:** `/index.html`, `/css/site.css`
- **Dependencies:** Phase 2, Phase 3
- **Tasks:**
  1. Wrap Step 1 in `.step-sheet.paper-sheet` with `.step-label.paper-label.paper-tint-mustard` (`"1. Add audio"`).
  2. Style `#dropZone` with warm dashed border (`1.5px dashed rgba(94, 84, 76, 0.34)`), centered `.drop-icon-chip.paper-label` enclosing crisp tray+arrow SVG, `"Drop an audio file, or "` + amber-underlined `"browse"`, and `"MP3, M4A, or WAV up to 50 MB"`.
  3. Style `.fx-drop-added` / `#fileName` / `#fileDuration` / `.btn-ghost` (`Replace`) / `#decodeError` / `#durationWarning` harmoniously on warm cotton-rag paper and trigger `WaveformPaper.refreshElement` on dropzone state change.
- **Expected Visual Result:** Matches Step 1 in reference image identically; drag-over highlights warmly; loaded file summary + Replace button look intentional and refined.
- **Validation Criteria:** Uploading `test.wav` switches `.fx-drop-initial` -> `.fx-drop-added`, populates `#fileName` and `#fileDuration`, and refreshes torn edges cleanly.
- **Status:** **Done**

### Phase 8 — Step 2 (`2. Choose a style`) `.paper-sheet`, Style Cards, Live Previews & Flower Grid
- **Objective:** Reconstruct Step 2 sheet with mustard pill, three `.paper-inset` style cards (`Lines`, `Flower`, `Orb`), selected mustard rim + check badge, live canvas preservation, and Flower sub-picker.
- **Files:** `/index.html`, `/css/site.css`, `/js/features.js` (if needed for thumb aspect matching)
- **Dependencies:** Phase 2, Phase 3
- **Tasks:**
  1. Wrap Step 2 in `.step-sheet.paper-sheet` (`id="preview-cell"` or wrapping `#preview-cell`) with `.step-label.paper-label.paper-tint-mustard` (`"2. Choose a style"`).
  2. Build `.style-grid` (3 equal columns on desktop, graceful responsive grid on mobile) where each `.style-card` wraps `.style-surface.paper-inset`:
     - Top: `.style-thumb` (`border-radius: 8px; overflow: hidden; background: #000000; aspect-ratio: 4 / 3`) containing fallback thumb `<canvas>` AND its live `.stage-layer` (`.canvas-container` > `#previewCanvas`, `#flower-preview-container` > `#flowerStageCanvas`, `#orb-preview`).
     - Bottom: centered `Instrument Serif` title (`Lines`, `Flower`, `Orb`).
     - Selected overlay: crisp warm mustard border (`#e0a93f` / `#ecc05b`) + floating circular mustard checkmark badge (`✓`) at top-right!
  3. Update `drawLinesThumb` / `drawIdleState` / `style-thumb` ratio sizing cleanly so the black canvases match the crisp balanced aspect and proportions in the reference screenshot without distorting Orb (`1080×1080`), Flower (`720×720`), or Lines (`1280×720`).
  4. Style `#flower-options` / `#flowerGrid` (`5` cards on desktop, `3/2` on narrow mobile) cleanly inside Step 2 when `Flower` is active, refreshing Step 2's `.paper-sheet` torn edge via `ResizeObserver` when height expands!
- **Expected Visual Result:** Matches Step 2 in reference image cleanly: `Lines` selected with mustard frame + checkmark, `Flower` halftone rose & `Orb` dot sphere framed inside `.paper-inset` cards on pure `#000000` rounded boxes.
- **Validation Criteria:** Clicking `Lines`/`Flower`/`Orb` updates `aria-pressed`, `input[name="style-choice"]`, `.is-inactive` classes, shows `#flower-options` ONLY for `Flower`, renders `#orb-preview` non-black pixels, and maintains smooth frame timing.
- **Status:** **Done**

### Phase 9 — Step 3 (`3. Export video`) `.paper-sheet`, Textured CTA & Progress/Download States
- **Objective:** Reconstruct Step 3 sheet with mustard pill, warm dark umber textured `"Create video"` button, supporting helper note, progress indicators, and download button.
- **Files:** `/index.html`, `/css/site.css`
- **Dependencies:** Phase 2, Phase 3
- **Tasks:**
  1. Wrap Step 3 in `.step-sheet.paper-sheet` with `.step-label.paper-label.paper-tint-mustard` (`"3. Export video"`).
  2. Build `.export-actions` housing centered `#renderBtn`, `#renderFlowerBtn`, `#renderOrbBtn` styled as warm dark-brown textured pill buttons (`linear-gradient` + subtle paper tooth feel, white play triangle SVG icon before `"Create video"`, warm accessible focus & disabled states — keeping enabled/disabled contrast legible and clearly communicating ready vs waiting states!).
  3. Style `#fx-render-note` centered directly beneath (`"Add an audio file in step 1 to begin."`, updating dynamically on `audioloaded` / `stylechange`).
  4. Style `#progressContainer`, `#flowerProgressContainer`, `#statusLine`, `#flowerStatusLine`, `#downloadContainer` (`Download MP4` / `Download WebM`), and `#export-warning` cleanly inside Step 3 with warm umber progress track and accessible contrast.
- **Expected Visual Result:** Matches Step 3 in reference image cleanly in idle state and delivers refined warm paper feedback during/after video export.
- **Validation Criteria:** Pre-upload button stays `disabled` (`aria-disabled="true"`), enables immediately on `audioloaded`, exports MP4 (Lines & Orb) and WebM (Flower) cleanly, reveals download link.
- **Status:** **Done**

### Phase 10 — Footer `.paper-label` & Hairline Rules
- **Objective:** Build the bottom footer bar matching the reference composition.
- **Files:** `/index.html`, `/css/site.css`
- **Dependencies:** Phase 2, Phase 3
- **Tasks:**
  1. Style `.site-footer` as centered horizontal flex row with left & right hairline rules (`flex: 1; height: 1px; background: rgba(94, 84, 76, 0.25)`) flanking `.footer-credit.paper-label` reading italic *"Made by @unfollowaman"*.
- **Expected Visual Result:** Compact torn ivory paper badge centered between two slim rules on the `.paper-page` background.
- **Validation Criteria:** Torn edge & ambient shadow hydrate cleanly on `.footer-credit`.
- **Status:** **Done**

### Phase 11 — Responsive Calibration & Detail Polish
- **Objective:** Calibrate desktop (`1280×900` / `1440×900`) and mobile (`390×844`) spacing, shadow clearance, font sizing, and torn-edge responsiveness.
- **Files:** `/css/site.css`
- **Dependencies:** Phases 4–10
- **Tasks:**
  1. Fine-tune vertical spacing (`gap`, padding, pill offsets), typography scale (`clamp(...)`), and 2-col -> 1-col Hero breakpoint (`<= 680px`) so mobile preserves the microphone, headline, and audio player gracefully with zero horizontal overflow.
  2. Verify `.style-grid` stays readable on mobile (3-up or clean responsive sizing without cramped labels) and `.flower-grid` wraps cleanly (`repeat(5, 1fr)` desktop -> `repeat(3, 1fr)` mobile).
  3. Verify `prefers-reduced-motion` safety.
- **Validation Criteria:** Zero horizontal scrollbar at `390px`, `768px`, `1280px`, `1440px`; legible tap targets (`>= 44px`).
- **Status:** **Done**

### Phase 12 — Visual Screenshot Validation, E2E Functional Verification & Final Report
- **Objective:** Render the production site in headless Chromium, visually diff against the reference screenshot, run E2E audio upload + playback + style switching + export tests, verify build/lint, and write the final completion report.
- **Files:** `/WAVEFORM-VISUAL-REVAMP-REPORT.md`, updated `/WAVEFORM-VISUAL-REVAMP-ROADMAP.md`
- **Dependencies:** Phase 11
- **Tasks:**
  1. Capture desktop and mobile screenshots in headless Chromium via `/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell`, inspect with `view_file`, compare side-by-side against reference image, and fix any visual discrepancies.
  2. Run full E2E checks (`test.wav` upload, Hero player playback, Lines/Flower/Orb selection + live rendering, MP4/WebM export).
  3. Run `compile_applet` and `lint_applet` together, plus syntax checks on all modified JS files and inspect existing `/tests/` results.
  4. Document complete audit, file list, visual comparison, and verification results in `/WAVEFORM-VISUAL-REVAMP-REPORT.md`.
- **Status:** **Done**
