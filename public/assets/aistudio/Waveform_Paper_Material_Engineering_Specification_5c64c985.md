# WAVEFORM — Handmade Cotton-Rag Paper Material Engineering Specification

**Document Type:** Authoritative Frontend Material Architecture & Integration Specification  
**Authoritative Source Inspected (Read-Only):** `waveform-paper-lab.html`  
**Target Visual System:** Waveform Website — Handmade Ivory Cotton-Rag Paper Material  
**Status:** Finalized Production Specification (Phase 1–3 Complete)

---

## 1. Project Overview

The Waveform Paper Material System is a self-contained, content-independent digital material library built exclusively with native HTML, CSS custom properties, inline SVG filters/paths, and lightweight deterministic JavaScript (Canvas 2D + SVG path synthesis). It requires **zero external image assets** and **zero runtime framework or CSS library dependencies** for the material itself.

The system renders four physically related applications of a single warm-ivory handmade cotton-rag paper stock:

1. **Variant A (`.paper-page`)** — Continuous full-viewport (or scoped container) warm-ivory cotton-rag page background with fuller natural cotton fibres and subtle uncoated tooth.
2. **Variant B (`.paper-sheet`)** — Primary raised paper sheet with a slightly brighter, cleaner ivory face, finer cotton fibres, smoother matte tooth, upward-lifted torn perimeter, 7-tone exposed torn cotton fibres, and multi-stage warm shadows.
3. **Variant C (`.paper-inset` / `.paper-inset--warm`)** — Secondary nested paper slip designed to rest inside a `.paper-sheet` with restrained depth, closer contact shadows, and a subtle tonal step.
4. **Variant D (`.paper-label` / `.paper-tint-mustard`)** — Compact paper slip for section headers, metadata pills, and footer badges, supporting an optional absorbed mustard-ochre pigment wash without changing the underlying paper stock.

In the reference file `waveform-paper-lab.html`, the production material code coexists with a non-production Test Lab UI (Tailwind CDN layout, editorial fonts, Optical Loupe close-up viewer, and collapsible Dev Inspector). When integrating into another frontend project, **only the production CSS, inline SVG `<defs>`, and procedural texture/torn-edge JavaScript engine are extracted**; the Test Lab UI is omitted.

---

## 2. Material Design Philosophy

### 2.1 Physical Reference Model

The material represents **premium, warm-ivory, uncoated handmade cotton-rag paper (~300 gsm)** rather than parchment, kraft paper, cardboard, crumpled paper, or generic beige cards with uniform digital noise.

Key tactile characteristics engineered into the system:

- **Shared Paper Family with Physical Separation:** Variant A (`.paper-page`) and Variant B (`.paper-sheet`) belong to the same warm cotton-rag family, but Variant B is subtly lighter (`#f9f4ee` vs. `#ebe1d8`), smoother in micrograin (`0.54` vs. `0.92` tooth strength), and finer in surface fibres (`0.20px–0.54px` vs. `0.24px–0.88px`), recreating the visual impression of a clean sheet of handmade paper resting physically atop a slightly toothier backing sheet.
- **Matte, Uncoated Finish:** Achieved through low-contrast periodic heightmap slope lighting (`buildMatteToothDataUri`) and gentle slurry pulp clouding (`buildPulpCloudDataUri`), completely avoiding glossy highlights, specular glare, or heavy vintage staining.
- **Upward-Lifted Torn Perimeter:** Hand-torn cotton paper does not terminate in a recessed dark border or a mathematically smooth rounded rectangle. Instead, irregular sections of the torn lip lift slightly upward toward the viewer, catching overhead light on upper-facing bevels and fibre tops while casting soft, warm brown-grey shadows beneath the lifted boundary and underneath individual protruding fibres.
- **Organic 7-Tone Exposed Fibres:** Torn cellulose strands vary naturally in length, stroke weight, curvature, splay angle, clustering, opacity, and natural cotton-rag tone (ranging from luminous neutral white `#FFFEFC` to muted taupe `#AF9E8E` and rare `#8E7A68` filaments).
- **Content Independence & Scale Invariance:** All surface textures use non-repeating prime-number pixel tile sizes (`293px`, `197px`, `211px`, `389px`), and all torn perimeter geometry is computed in exact 1:1 CSS pixels via `ResizeObserver`. Resizing an element never stretches fibres, grain, or edge geometry, and interior HTML typography is never distorted by filters or clipping.

### 2.2 Strict Anti-Patterns (What Must Never Be Introduced)

- **Do not** replace the material with flat beige rounded cards and a single `box-shadow`.
- **Do not** make the raised sheet pure white (`#ffffff`) or introduce yellow, orange, grey, or distressed parchment discolouration.
- **Do not** introduce heavy 3D bevels, recessed dark outlines, black shadows, or dramatic floating-card elevation.
- **Do not** replace the vector fibre tiles with generic high-contrast SVG `feTurbulence` speckle noise.
- **Do not** turn exposed torn fibres into uniform, evenly spaced decorative white outlines or exaggerated ripped-paper cutouts.
- **Do not** apply SVG displacement filters directly to the host element containing text (which blurs typography).

---

## 3. Technical Architecture

The material operates as a **hybrid multi-layer rendering pipeline** combining four subsystems inside `waveform-paper-lab.html`:

1. **CSS Custom Property Token & Substrate Layer (`<style id="waveform-paper-material-css">`)**
   - Defines all colour tokens, global tuning multipliers, prime tile sizes, `.paper-page` styling, shared `.paper-sheet` / `.paper-inset` / `.paper-label` pseudo-element substrates (`::before`, `::after`), hydrated exact-contour overrides (`.paper-torn-hydrated`), and variant overrides.
2. **Inline SVG Filter Definitions (`<svg id="waveform-paper-svg-defs">`)**
   - Provides 7 shared Gaussian blur filters used by the hydrated Phase 3 shadow and torn-lip SVG layers (`#paper-shadow-ambient`, `#paper-shadow-mid`, `#paper-shadow-contact`, `#paper-shadow-lift`, `#paper-shadow-fibre`, `#paper-shadow-fibre-macro`, `#paper-lip-soft`).
   - Provides 3 fallback deckle/clip filter pairs (`#paper-deckle-sheet` / `#paper-clip-sheet`, `#paper-deckle-inset` / `#paper-clip-inset`, `#paper-deckle-label` / `#paper-clip-label`) active before JavaScript hydration or in static CSS-only fallback scenarios.
3. **Procedural Seamless Surface Texture Engine (Inline `<script>`, Sections 1–4)**
   - Uses a deterministic Mulberry32 PRNG (`createRng(seed)`) so textures are identical across sessions and devices.
   - Generates 4 toroidally wrapped SVG fibre tile Data URIs (`--paper-fibres-lg`, `--paper-fibres-sm`, `--paper-sheet-fibres-lg`, `--paper-sheet-fibres-sm`) and 4 periodic Canvas 2D PNG Data URIs (`--paper-grain-tile`, `--paper-pulp-tile`, `--paper-sheet-grain-tile`, `--paper-sheet-pulp-tile`), injecting them directly onto `document.documentElement.style`.
4. **Responsive Torn-Edge & Exposed Fibre Physics Engine (Inline `<script>`, Section 6)**
   - For every `.paper-sheet`, `.paper-inset`, and `.paper-label`, measures `offsetWidth` and `offsetHeight`, computes a closed organic torn polygon (`clipPathD`) and outward cotton flange (`flangePathD`), generates localized upward-lifted lip shadows/highlights and individually varied 7-tone exposed fibres, sets `--_torn-clip: path("...")` to lock `::before` and `::after` to the exact silhouette, injects non-interactive `.paper-edge-under` (`z-index: -3`) and `.paper-edge-over` (`z-index: 0`) SVGs, and binds a `ResizeObserver` (with `window.resize` fallback) to re-synthesize geometry cleanly on dimension changes.

### External Dependencies Audit

| Asset / Dependency | Presence in `waveform-paper-lab.html` | Required for Production Material? |
| :--- | :--- | :--- |
| External raster images (`.png`, `.jpg`, `.webp`) | None | **No** |
| Tailwind CSS (`https://cdn.tailwindcss.com`) | Used for Test Lab layout & Dev Inspector only | **No** |
| Google Fonts (`Inter`, `Newsreader`, `JetBrains Mono`) | Used for Test Lab typography only | **No** |
| Browser APIs: HTML5 Canvas 2D, Inline SVG, CSS Custom Properties, `clip-path: path()`, `ResizeObserver` | Used by production JS/CSS | **Yes** (`ResizeObserver` has `window.resize` fallback) |

---

## 4. Colour System

Every colour value below is extracted verbatim from `waveform-paper-lab.html`.

### 4.1 Core Paper Surface & Typography Tokens (`:root`)

| Token / Source | Exact Value | Material Layer / Selector | Visual Purpose |
| :--- | :--- | :--- | :--- |
| `--paper-page-bg` | `#ebe1d8` | `.paper-page` (Layer 1) | Continuous warm-ivory handmade cotton-rag page background |
| `--paper-sheet-bg` | `#f9f4ee` | `.paper-sheet` (Layer 1) | Lighter, cleaner warm-ivory face for raised sheets |
| `--paper-inset-bg` | `#f3ece4` | `.paper-inset` (Layer 1) | Subtle tonal step down for nested surfaces inside a sheet |
| `--paper-inset-warm-bg` | `#efe5dc` | `.paper-inset--warm` (Layer 1) | Warmer cotton-ivory nested slip for secondary containers |
| `--paper-label-bg` | `#f8f2ec` | `.paper-label` (Layer 1) | Compact neutral ivory paper slip |
| `--paper-highlight` | `#fffdfb` | `:root` token | Luminous warm paper highlight reference |
| `--paper-ink` | `#211f1d` | `.paper-page`, `.paper-sheet`, `.paper-inset`, `.paper-label` | Primary warm charcoal ink typography |
| `--paper-ink-muted` | `#5e544c` | `:root` token / Test Lab copy | Secondary muted warm-grey ink |
| `--paper-shadow-rgb` | `102, 81, 63` | CSS `rgba()` fallback shadows | Warm brown-grey base RGB (matches `#66513F`) |
| `--paper-mustard` | `#ecc05b` | `.paper-tint-mustard` (Layer 1) | Optional absorbed mustard-ochre wash on paper stock |
| `--paper-mustard-deep` | `#ddb04a` | `:root` token (currently unreferenced in CSS selectors) | Reserved deeper mustard tone |

> **Dynamic Colour Harmony Rule (`applyPaperColorFamily(sheetHex)`):** If the sheet colour is tuned dynamically, the engine computes sibling stock colours via clamped RGB channel offsets from `sheetHex`: `--paper-page-bg` = $(-14, -19, -22)$, `--paper-inset-bg` = $(-6, -8, -10)$, `--paper-label-bg` = $(-1, -2, -2)$. `--paper-inset-warm-bg` (`#efe5dc`) is not dynamically shifted.

### 4.2 Surface Directional Tonal Gradients (Layer 1 / Layer 4)

| Selector / Token | Exact Value | Visual Purpose |
| :--- | :--- | :--- |
| `.paper-page` gradient | `linear-gradient(178deg, rgba(255, 252, 247, 0.24) 0%, transparent 38%, rgba(112, 91, 73, 0.045) 100%)` | Ultra-gentle overhead studio illumination across page canvas |
| Shared `--_tone-top` (`.paper-sheet`, `.paper-label`) | `rgba(255, 254, 251, 0.52)` (`0%` to `transparent 34%` at `177deg`) | Soft bright top-face light reception |
| Shared `--_tone-bottom` (`.paper-sheet`, `.paper-label`) | `rgba(122, 100, 81, 0.042)` (`100%` at `177deg`) | Imperceptible warm lower-face tonal roll-off |
| Shared overhead radial sheen (`::before`) | `radial-gradient(92% 72% at 24% 12%, rgba(255, 253, 250, 0.3) 0%, transparent 64%)` | Soft upper-left diffused directional light pool |
| `.paper-inset` `--_tone-top` | `rgba(255, 253, 249, 0.36)` | Restrained top sheen for nested slip |
| `.paper-inset` `--_tone-bottom` | `rgba(112, 91, 73, 0.055)` | Slightly deeper bottom grounding tone for nested slip |
| `.paper-tint-mustard` `--_tone-top` | `rgba(255, 247, 224, 0.42)` | Warm cream light wash over mustard dye |
| `.paper-tint-mustard` `--_tone-bottom` | `rgba(154, 108, 28, 0.14)` | Warm ochre depth toward bottom of dyed label |

### 4.3 Surface Fibre, Micrograin & Pulp Clouding Colours (Layers 2, 3, 4)

| Subsystem | Exact Colours | Opacity / Alpha Formula | Visual Purpose |
| :--- | :--- | :--- | :--- |
| Surface dark cotton fibres (`buildFibreTileDataUri`) | `#8B7662`, `#9D8875`, `#7C6855`, `#A69381` | `darkOpacity * (0.48 + rand() * 0.72)` | Subtle recessed cellulose strands |
| Surface light cotton fibres (`buildFibreTileDataUri`) | `#FFFDFB`, `#FAF4EC`, `#F6EFE6` | `lightOpacity * (0.48 + rand() * 0.72)` | Light-catching raised cellulose strands (`44%` of strands) |
| Natural pulp flecks (`<circle>`) | `#8A7460` | `darkOpacity * (0.35 + rand() * 0.55)` | Tiny mineral/cellulose pulp inclusions |
| Matte tooth highlights (`buildMatteToothDataUri`) | `rgb(255, 252, 247)` | $\alpha = \min(255, \operatorname{round}(\Delta \cdot 56 \cdot \text{strength}))$ for $\Delta \ge 0$ | Soft light-catching matte paper tooth micro-peaks |
| Matte tooth micro-pockets (`buildMatteToothDataUri`) | `rgb(110, 90, 73)` | $\alpha = \min(255, \operatorname{round}(-\Delta \cdot 46 \cdot \text{strength}))$ for $\Delta < 0$ | Soft warm-taupe matte micro-valleys |
| Pulp clouding brights (`buildPulpCloudDataUri`) | `rgb(255, 251, 246)` | $\alpha = \min(255, \operatorname{round}(v \cdot 34 \cdot \text{strength}))$ for $v \ge 0$ | Gentle pale cotton-slurry thickness variations |
| Pulp clouding warms (`buildPulpCloudDataUri`) | `rgb(128, 104, 84)` | $\alpha = \min(255, \operatorname{round}(-v \cdot 28 \cdot \text{strength}))$ for $v < 0$ | Gentle warm cotton-slurry variations |

### 4.4 Torn Perimeter, Flange, Exposed Fibres & Shadow Colours (Layers 5 & 6)

| Element | Exact Value(s) | Implementation Location | Visual Purpose |
| :--- | :--- | :--- | :--- |
| Raised sheet & neutral label flange | `shiftHexRgb(currentSheetHex, 2, 1, 0)` (default `#fbf5ee`), opacity `0.96` (sheet) / `0.94` (label) | `getVariantEdgeProfile()` -> `underSvg` | Exposed torn cotton-rag margin catching overhead light |
| `.paper-inset` flange | `shiftHexRgb(currentSheetHex, -2, -3, -4)` (default `#f7f1ea`), opacity `0.92` | `getVariantEdgeProfile()` -> `underSvg` | Harmonized torn margin for nested surface |
| `.paper-inset--warm` flange | `#F5EDE4`, opacity `0.92` | `getVariantEdgeProfile()` -> `underSvg` | Harmonized torn margin for warm nested surface |
| `.paper-tint-mustard` flange | `#F5D98E`, opacity `0.94` | `getVariantEdgeProfile()` -> `underSvg` | Pale dyed cotton margin for mustard label |
| Upper-facing rim highlight (`lipHighlight`) | `#FFFDFB` (natural), `#FFF6DB` (mustard) | `overSvg` (`liftedRimSubtlePaths`, `liftedRimLightPaths`) | Bright light catch on upward-lifted torn lip |
| Individual fibre upper highlight | `#FFFDF9` | `overSvg` (`fibreHighlightParts`) | Micro top-surface light catch on lifted fibres |
| Exposed natural fibres (`NATURAL_FIBRE_PALETTE`) | `#FFFEFC` (17%), `#FAF4EC` (23%), `#F3EAE0` (21%), `#E6DACD` (15%), `#C9BFB3` (11%), `#AF9E8E` (8%), `#8E7A68` (5%) | `NATURAL_FIBRE_PALETTE` -> `overSvg` | 7-tone natural cotton-rag variation along torn boundary |
| Occasional darker fibre tips | `#8C7866`, opacity `0.20`–`0.36` | `synthesizeTornEdgeSvgMarkup()` -> `fibreBodyParts` | Subtle dark tip on 11% of medium/long natural fibres |
| Exposed mustard fibres (`MUSTARD_FIBRE_PALETTE`) | `#FFF8E6` (16%), `#F8E0A0` (26%), `#F0CB74` (24%), `#E3B85A` (16%), `#CFA14B` (10%), `#B3883D` (8%) | `MUSTARD_FIBRE_PALETTE` -> `overSvg` | 6-tone dyed cotton variation on `.paper-tint-mustard` |
| Sheet ambient, mid, contact & lifted-lip shadows | `#66513F` | `underSvg` (`.paper-edge-shadows`) | Warm neutral brown-grey separation & lift occlusion shadows |
| Underside fibre shadows | `#66503D` | `underSvg` (`.paper-fibre-shadows`) | Tiny warm underside shadows cast beneath lifted fibres |
| Fallback SVG filter flange & rim highlights | `#FBF6EF` (`0.96`), `#FFFDFB` (`0.76` sheet / `0.65` inset), `#FFFDF8` (`0.58` label) | `<svg id="waveform-paper-svg-defs">` | Pre-hydration fallback lifted rim and flange |

---

## 5. Paper Surface Construction

### 5.1 Continuous Page Surface (`.paper-page`)

- Sets `position: relative; isolation: isolate;` and `background-color: var(--paper-page-bg)`.
- Applies three stacked `background-image` layers directly on the element:
  1. `var(--paper-grain-tile)` tiled at `211px 211px` (`repeat`).
  2. `var(--paper-pulp-tile)` tiled at `389px 389px` (`repeat`).
  3. `linear-gradient(178deg, rgba(255, 252, 247, 0.24) 0%, transparent 38%, rgba(112, 91, 73, 0.045) 100%)` stretched `100% 100%` (`no-repeat`).
- Isolates the vector cotton fibres onto `.paper-page::before` (`position: fixed; inset: 0; z-index: -1; pointer-events: none;`) with `background-image: var(--paper-fibres-lg), var(--paper-fibres-sm)` tiled at `293px 293px` and `197px 197px`, governed cleanly by `opacity: var(--paper-fibre-opacity)`.
- When `.paper-page` is used inside a bounded card or scroll container instead of `<body>`, add `.paper-page--local`, which switches `::before` to `position: absolute; z-index: 0;` and elevates direct children (`.paper-page--local > *`) to `position: relative; z-index: 1;`.

### 5.2 Individual Raised Surfaces (`.paper-sheet`, `.paper-inset`, `.paper-label`)

All three bounded variants share a unified pseudo-element substrate architecture so that content inside the element is **never** clipped, filtered, or blurred:

- **`::before` (Base + Tooth + Pulp + Directional Tone):**
  - Renders `background-color: var(--_bg)` plus four background images:
    1. `var(--_grain-layer)` (`211px 211px`, `repeat`)
    2. `var(--_pulp-layer)` (`389px 389px`, `repeat`)
    3. `linear-gradient(177deg, var(--_tone-top) 0%, transparent 34%, var(--_tone-bottom) 100%)` (`100% 100%`, `no-repeat`)
    4. `radial-gradient(92% 72% at 24% 12%, rgba(255, 253, 250, 0.3) 0%, transparent 64%)` (`100% 100%`, `no-repeat`)
- **`::after` (Fine Cotton Fibres Overlay):**
  - Renders `background-image: var(--_fibres-lg-layer), var(--_fibres-sm-layer)` tiled at `293px 293px` and `197px 197px`, with `opacity: calc(var(--paper-fibre-opacity) * var(--_fibre-scale))`.
- **Pre-Hydration vs. Hydrated Geometry:**
  - Before JS runs, `::before` and `::after` expand outward by `inset: calc(var(--_bleed) * -1)` (`9px` sheet, `7px` inset, `6px` label) with `border-radius: calc(var(--_radius) + var(--_bleed))` so the SVG `feMorphology` erosion (`radius="8"` / `"6"` / `"5"`) and displacement filters have clean bleed room without clipping at the bounding box.
  - Once JS hydrates the element (`.paper-torn-hydrated`), both `::before` and `::after` snap to `inset: 0; border-radius: 0; filter: none; will-change: auto;` and are clipped pixel-for-pixel to the synthesized torn polygon via `clip-path: var(--_torn-clip)` (`-webkit-clip-path: var(--_torn-clip)`).

---

## 6. Fibre and Grain Engineering

### 6.1 Deterministic PRNG (`createRng`)

All procedural randomness uses a 32-bit **Mulberry32** generator seeded with fixed prime integers:

$$s_{n+1} = (s_n + \text{0x6D2B79F5}) \bmod 2^{32}$$

Because every tile and element uses deterministic seeds, visual rendering is 100% repeatable across reloads and browsers.

### 6.2 Prime-Number Multi-Tile Anti-Repetition Strategy

To prevent recognizable tiling grids across large surfaces, each texture channel uses a distinct prime tile size:

- Large cotton fibres: `293px` $\times$ `293px`
- Small micro-fibrils: `197px` $\times$ `197px`
- Matte tooth micrograin: `211px` $\times$ `211px`
- Slurry pulp clouding: `389px` $\times$ `389px` (CSS render size of a `196x196` periodic PNG)

Because $293$, $197$, $211$, and $389$ are coprime, the composite pattern never repeats identically across any practical web viewport.

### 6.3 Seamless Vector Cotton Fibres (`buildFibreTileDataUri`)

Each fibre tile is an inline SVG encoded with `encodeURIComponent()` into a UTF-8 Data URI (`<g fill="none" stroke-linecap="round">`).

**Strand Geometry:**
- Start point $(x_0, y_0)$ sampled uniformly in $[0, \text{size})$.
- Angle $\theta \sim \mathcal{U}(0, 2\pi)$ (isotropic natural cellulose scatter).
- Length $L = L_{\min} + u^{1.35}(L_{\max} - L_{\min})$ (power-law bias toward shorter strands).
- Stroke width $w = w_{\min} + v^{1.4}(w_{\max} - w_{\min})$ (bias toward finer hair-like filaments).
- Quadratic Bézier control point displaced perpendicular to the strand midpoint by $\text{bend} = (r - 0.5) \cdot 0.48 L$.
- **Toroidal Seamless Wrapping:** If any strand's bounding box ($\min/\max$ of $x_0, c_x, x_2$ or $y_0, c_y, y_2$) crosses $0$ or $\text{size}$, identical translated `<path>` clones are emitted at $\pm\text{size}$ along X, Y, and diagonal corners.
- **Colour & Opacity Distribution:** `44%` of strands (`rand() < 0.44`) pick from the light palette (`#FFFDFB`, `#FAF4EC`, `#F6EFE6`); `56%` pick from the dark palette (`#8B7662`, `#9D8875`, `#7C6855`, `#A69381`). Individual stroke opacity is `(isLight ? lightOpacity : darkOpacity) * (0.48 + rand() * 0.72)`.
- **Cotton Pulp Flecks:** `speckCount` tiny `<circle>` inclusions (`#8A7460`, radius $0.25\text{–}0.73\text{ px}$, opacity `darkOpacity * (0.35 + rand() * 0.55)`).

**Exact Variant A vs. Variant B/C/D Fibre Parameter Comparison:**

| Channel | Seed | Tile Size | Strand Count | Length Range (px) | Width Range (px) | Dark Opacity Base | Light Opacity Base | Pulp Flecks |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `--paper-fibres-lg` (Page A) | `1049` | `293px` | `340` | `6.0 – 24.0` | `0.34 – 0.88` | `0.145` | `0.280` | `28` |
| `--paper-fibres-sm` (Page A) | `3371` | `197px` | `260` | `2.8 – 11.0` | `0.24 – 0.56` | `0.125` | `0.240` | `18` |
| `--paper-sheet-fibres-lg` (Sheet B/C/D) | `2411` | `293px` | `290` | `4.5 – 16.5` | `0.24 – 0.54` | `0.075` | `0.180` | `14` |
| `--paper-sheet-fibres-sm` (Sheet B/C/D) | `5119` | `197px` | `230` | `2.2 – 8.5` | `0.20 – 0.42` | `0.068` | `0.160` | `10` |

Additionally, `.paper-sheet`, `.paper-inset`, and `.paper-label` scale their `::after` opacity via `--_fibre-scale` (`0.90`, `0.86`, `0.85`, and `0.78` on `.paper-tint-mustard`).

### 6.4 Periodic Matte Tooth Micrograin (`buildMatteToothDataUri`)

Rather than raw uncorrelated pixel noise or SVG `feTurbulence` surface overlays, matte tooth is synthesized on an offscreen `211x211` HTML5 Canvas using three modulo-wrapped periodic value-noise grids interpolated with cubic Hermite smoothstep $s(t) = 3t^2 - 2t^3$:

- `gMicro`: grid resolution $\operatorname{round}(211 / 1.4) = 151$, seed `seed + 53`, weight `0.42`
- `gFine`: grid resolution $\operatorname{round}(211 / 2.6) = 81$, seed `seed`, weight `0.36`
- `gMed`: grid resolution $\operatorname{round}(211 / 6.5) = 32$, seed `seed + 17`, weight `0.22`

For every pixel $(x, y)$, top-left grazing slope embossing computes:

$$\text{slope}(x, y) = 0.6\big(h(x, y) - h((x - 1) \bmod N, y)\big) + 0.6\big(h(x, y) - h(x, (y - 1) \bmod N)\big)$$

$$\Delta(x, y) = 1.45 \cdot \text{slope}(x, y) + 0.32 \cdot \big(h(x, y) - 0.5\big)$$

- **Variant A (`--paper-grain-tile`):** `size = 211`, `seed = 6101`, `strength = 0.92 * currentGrainStrength`.
- **Variant B/C/D (`--paper-sheet-grain-tile`):** `size = 211`, `seed = 6709`, `strength = 0.54 * currentGrainStrength`.

### 6.5 Slurry Pulp-Formation Clouding (`buildPulpCloudDataUri`)

Synthesizes low-frequency organic sheet density variation on a `196x196` Canvas (tiled at `389px 389px` in CSS for ultra-soft optical interpolation):

- `gLow`: grid resolution `5`, seed `seed`, weight `0.62`
- `gMid`: grid resolution `11`, seed `seed + 31`, weight `0.38`
- Centered value $v = 0.62 \cdot g_{\text{Low}} + 0.38 \cdot g_{\text{Mid}} - 0.5$.
- **Variant A (`--paper-pulp-tile`):** `size = 196`, `seed = 8219`, `strength = 0.85 * currentGrainStrength`.
- **Variant B/C/D (`--paper-sheet-pulp-tile`):** `size = 196`, `seed = 8831`, `strength = 0.48 * currentGrainStrength`.

### 6.6 Blending Modes

**No CSS `mix-blend-mode` or `background-blend-mode` is used anywhere in the system.** All layers use standard alpha compositing (`source-over`) inside isolated stacking contexts (`isolation: isolate`), ensuring predictable colour fidelity and avoiding GPU compositing glitches across Safari, Chrome, and Firefox.

---

## 7. Raised Torn-Edge Construction

### 7.1 Dual-Stage Strategy (Hydrated Exact Contour + SVG Filter Fallback)

1. **Primary Production Mode (Hydrated Exact Contour — `.paper-torn-hydrated`):**
   - `renderElementTornEdge(el)` assigns each element a deterministic unique seed (`41209 + nextPaperSeedIndex * 7919`) stored in `hydratedEdgeElements` (`Map`), ensuring sibling paper sheets never share identical perimeters while retaining consistent edges across resizes.
   - `sampleRoundedRectPerimeter(w, h, radius * z, step * z)` traverses the top, right, bottom, left segments and four quarter-circle corner arcs, emitting at least 48 evenly spaced boundary samples with unit outward normals $(n_x, n_y)$, tangents $(t_x, t_y)$, normalized perimeter coordinate $u \in [0, 1)$, and side tags (`"top"`, `"right"`, `"bottom"`, `"left"`, `"corner"`).
2. **Closed-Loop Periodic Wave Deformation:**
   - Three integer-harmonic periodic sine-sum fields (`createPeriodicWave`) guarantee zero seam discontinuity between $u = 0$ and $u = 1$:
     - **Macro undulation (`macroWave`):** approximate physical wavelengths `185px` (amp `0.72`), `112px` (amp `0.56`), `64px` (amp `0.36`).
     - **Micro tear irregularity (`microTearWave`):** approximate physical wavelengths `27px` (amp `0.42`), `14px` (amp `0.30`), `8.5px` (amp `0.20`).
     - **Organic lift field (`liftWave`):** approximate physical wavelengths `210px` (amp `0.44`), `95px` (amp `0.34`), `48px` (amp `0.22`).
   - Side multipliers modulate torn character naturally: `bottom = 1.24`, `corner = 0.78`, `top = 0.92`, `left/right = 1.0`.
   - Each vertex is displaced along its outward normal by:
     $$\text{baseOffset} = -0.8 z + \big(\text{macroWave}(u) \cdot A_{\text{macro}} + \text{microTearWave}(u) \cdot A_{\text{micro}} + \text{jitter}\big) \cdot M_{\text{side}} \cdot R_{\text{eff}} \cdot z$$
     where $\text{jitter} = (\text{rand}() - 0.5) \cdot 0.52 \cdot A_{\text{micro}}$, $R_{\text{eff}} = \operatorname{clamp}(\text{roughness}, 0, 2)$, and $z$ is magnification (`1` in production, `1.8 / 3.2 / 4.6` in the Optical Loupe).
   - **Torn Cotton Flange (`flangePathD`):** A second closed polygon expands outward from `edgePts` by:
     $$\text{flangeGrow} = \big(0.42 + \text{lift} \cdot F_{\max} + 0.42 \cdot \text{rand}()\big) \cdot M_{\text{side}} \cdot \min(1.45, R_{\text{eff}}) \cdot z$$
     This sits behind the clipped main face (`paper-edge-under`) with a `0.45px` Gaussian blur (`#paper-lip-soft`) to simulate the slightly brighter, feathered deckled pulp margin exposed during hand tearing.

### 7.2 Exposed Torn Fibre Construction

When $R_{\text{eff}} > 0.04$, a cursor walks the perimeter (`edgePts`), advancing by:

$$\Delta\text{cursor} = (0.55 + 1.45 \cdot \text{rand}()) \cdot \text{bpDensityStep}(\text{side}, \text{lift}, \text{spacing})$$

where `bpDensityStep` computes $\max(0.8, \text{spacing} \cdot M_{\text{density}} \cdot (1.18 - 0.42 \cdot \text{lift}))$ with $M_{\text{density}} = 0.82$ (bottom), $1.15$ (corner), and $1.0$ (top/left/right). Thus, lifted regions and the bottom edge naturally expose denser cotton fibres while corners remain restrained.

- **Clustering Distribution:** `24%` micro-cluster of 2–4 overlapping fibres (`2 + Math.floor(rand() * 3)`), `60%` single isolated fibre, `16%` clean bare gap.
- **Root Anchoring:** Each fibre originates slightly *inside* the torn silhouette (`rootInset = (0.7 + rand() * 1.4) * z`) with tangential jitter `(rand() - 0.5) * 2.4 * z` so fibres visibly emerge from the paper body rather than floating detached outside it.
- **Direction & Curvature:** Base outward normal angle $\operatorname{atan2}(n_y, n_x)$ splayed by `(rand() - 0.5) * 1.65` radians ($\pm 47.3^\circ$), curved via quadratic Bézier control-point bow `(rand() - 0.5) * len * 0.58`.
- **3-Tier Length Distribution:**
  - `56%` short fine fuzz: `fibreMin` to `fibreMid`
  - `35%` medium torn fibres: `fibreMid` to `fibreMax`
  - `9%` occasional longer wispy filaments: `fibreMax` to `fibreLong`
  - Scaled by `sideFibreScale` (`1.18` bottom, `0.82` corner, `0.98` top/sides), lift (`0.68 + lift * 0.52`), and `min(1.65, effRough) * z`.
- **Thickness Distribution:** $w = (w_{\min} + r^{1.35}(w_{\max} - w_{\min})) \cdot z$, biasing toward delicate sub-pixel filaments.
- **7-Tone Colour & Dark Tip Variation:** Weighted draw from `NATURAL_FIBRE_PALETTE` (or 6-tone `MUSTARD_FIBRE_PALETTE` on `.paper-tint-mustard`). On `11%` of natural fibres longer than `fibreMid`, a short terminal tip segment (`#8C7866`, opacity `0.20–0.36`, width `0.78 * strokeW`) is drawn over the outer half to mimic natural shadowed fibre ends.

### 7.3 Pre-Hydration SVG Filter Fallback (`#paper-deckle-*` & `#paper-clip-*`)

Before JavaScript hydrates (or if JS is disabled), `::before` uses `#paper-deckle-sheet` / `#paper-deckle-inset` / `#paper-deckle-label` and `::after` uses matching `#paper-clip-*` filters:

- Erodes `SourceAlpha` (`radius="8"` sheet, `"6"` inset, `"5"` label) inside the `--_bleed` margin.
- Displaces **only the alpha silhouette** (never `SourceGraphic` text or textures) through two cascaded `feTurbulence` (`fractalNoise`, `numOctaves="3"`) + `feDisplacementMap` stages, softens with `feGaussianBlur`, and tightens edge contrast via `feComponentTransfer` linear alpha ramp.
- Composites `SourceGraphic` (`operator="in"`) against `deckleAlpha`, merges an upward-lit rim highlight band (`erode` + `out` + `feGaussianBlur` + `#FFFDFB` flood), and on `#paper-deckle-sheet` adds a dilated, displaced `#FBF6EF` cotton flange behind the cut face.

---

## 8. Directional Lighting and Edge Physics

To make the torn perimeter appear to **lift upward toward the viewer** rather than sink or recess into the page below, the engine enforces a strict overhead top-left directional lighting model across five coordinated cues:

1. **No Recessed Dark Perimeter Outline:** Unlike recessed/pressed cards, there is zero dark inner shadow or dark border stroke around the sheet face.
2. **Physical Upward Lip Offset on Bottom Edge:** Along the bottom edge (`p.side === "bottom"`), vertices are shifted slightly upward in Y by:
   $$\text{liftY} = -\text{lift} \cdot 0.45 \cdot z \cdot \min(1.3, R_{\text{eff}})$$
   creating gentle organic undulation where torn lips curl upward away from the underlying sheet.
3. **Upward-Curled Exposed Fibre Tips:** Every exposed fibre tip receives a negative Y curl offset:
   $$\text{curlUpY} = -(0.22 + 0.72 \cdot \text{lift}) \cdot (0.4 + 0.8 \cdot \text{rand}()) \cdot z$$
   with its Bézier midpoint lifted by `0.45 * curlUpY`, bending fibres softly upward toward the light.
4. **Upper-Facing Light Catch Above the Torn Lip & Fibres (`paper-edge-over`):**
   - Contiguous lifted stretches (`lift > 0.48`, length $\ge 3$ points) receive a luminous `#FFFDFB` (`#FFF6DB` mustard) upper-facing rim highlight interpolated `58%` edge / `42%` flange and shifted upward by `-0.25 * z`, with opacity `0.34 + 0.38 * lift` and stroke width `(1.05 + 1.15 * lift) * z`.
   - `62%` of bright or lifted exposed fibres (`(tone.bright || lift > 0.42) && rand() < 0.62`) receive a dedicated `#FFFDF9` micro-highlight shifted up-left by `(-0.22 * z, -0.34 * z)` at width `max(0.22 * z, 0.56 * strokeW)`.
5. **Localized Underside Separation Shadows Below Lifted Regions (`paper-edge-under`):**
   - Beneath those exact same lifted stretches (`lift > 0.48`), a warm `#66513F` shadow stroke is offset downward `dy = (1.6 + avgLift * (isBottom ? 2.6 : 1.5)) * z * shadowScale` and blurred with `#paper-shadow-lift` (`stdDeviation="3.1"`).
   - Beneath individual protruding fibres (`physLen > fibreMin * 1.12 || lift > 0.36`), a tiny `#66503D` underside shadow is offset down-right `dx = (0.22..0.54) * z`, `dy = (0.78 + lift * 0.95 + 0..0.35) * z` and softened via `#paper-shadow-fibre` (`stdDeviation="0.65"`).

Because highlights always sit *above/up-left* on the exposed margin and fibres while soft warm occlusion shadows always sit *below/down-right* underneath them, the eye unambiguously reads the torn edge as physically lifted off the page.

---

## 9. Shadow Architecture

All shadows are warm neutral brown-grey (`#66513F` / `rgb(102, 81, 63)` and `#66503D` for fibres) and scale dynamically with `--paper-shadow-intensity` (`0` to `2`).

### 9.1 Hydrated Production Shadows (Active on `.paper-torn-hydrated`)

Rendered inside `<svg class="paper-edge-layer paper-edge-under">` (`z-index: -3`), following the exact irregular torn polygon `clipPathD`:

| Shadow Tier | Technique / SVG Filter | Colour | Offset $(x, y)$ | Blur (`stdDeviation`) | Opacity (Sheet / Inset / Label) | Physical Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Ambient Shadow** | SVG `<path>` fill + `#paper-shadow-ambient` | `#66513F` | `(0, 11.5px)` sheet<br>`(0, 6.0px)` inset<br>`(0, 6.5px)` label | `11.5` | `0.13` / `0.07` / `0.08` | Wide diffuse overhead light falloff separating sheet from page |
| **2. Mid Grounding Shadow** | SVG `<path>` fill + `#paper-shadow-mid` | `#66513F` | `(0, 5.2px)` sheet<br>`(0, 3.0px)` inset<br>`(0, 3.2px)` label | `5.2` | `0.17` / `0.11` / `0.13` | Directional downward seating presence beneath the sheet |
| **3. Contact Shadow** | SVG `<path>` fill + `#paper-shadow-contact` | `#66513F` | `(0, 1.7px)` sheet<br>`(0, 1.1px)` inset<br>`(0, 1.2px)` label | `1.6` | `0.21` / `0.16` / `0.18` | Tight contact crease directly where paper meets underlying stock |
| **4. Lifted-Edge Occlusion Shadow** | SVG `<path>` strokes along runs with `lift > 0.48` + `#paper-shadow-lift` | `#66513F` | `dx = 0.35px`<br>`dy = (1.6 + avgLift * (2.6 bottom / 1.5 other)) * shadowScale` | `3.1` | `(0.11 + avgLift * (0.16 bottom / 0.09 other)) * shadowScale` (stroke width `2.1 + 1.8 * avgLift`) | Irregular localized pocket shadow strictly beneath upward-lifted torn lips |
| **5. Underside Fibre Shadow** | SVG `<path>` strokes for protruding/lifted fibres + `#paper-shadow-fibre` | `#66503D` | `dx = 0.22–0.54px`<br>`dy = 0.78 + 0.95*lift + (0..0.35)px` | `0.65` (`1.65` in macro loupe) | `(0.09 + 0.14*lift) * (0.7 + 0.45*w/wMax) * shadowScale` (stroke width `1.22 * strokeW`) | Microscopic shadow showing individual fibres hovering slightly off the page |

*Note:* Spread is `0` on all SVG blur shadows (stroke width controls spread on tiers 4 and 5). Group opacity is bound in CSS via `.paper-edge-shadows { opacity: clamp(0, var(--paper-shadow-intensity), 2); }` and `.paper-fibre-shadows { opacity: clamp(0, var(--paper-shadow-intensity), 2); }`.

### 9.2 Pre-Hydration CSS Fallback Shadows (Before `.paper-torn-hydrated`)

Applied via chained CSS `filter: drop-shadow(...)` on `::before` after `var(--_edge-filter)` using `rgba(var(--paper-shadow-rgb), calc(alpha * var(--paper-shadow-intensity)))`:

| Fallback Tier | `.paper-sheet` $(x, y, \text{blur}, \alpha)$ | `.paper-inset` $(x, y, \text{blur}, \alpha)$ | `.paper-label` $(x, y, \text{blur}, \alpha)$ |
| :--- | :--- | :--- | :--- |
| Edge Occlusion | `(0, 0.6px, 1.2px, 0.14)` | `(0, 0.4px, 0.9px, 0.11)` | `(0, 0.4px, 0.9px, 0.11)` |
| Contact Shadow | `(0, 2.2px, 3px, 0.17)` | `(0, 1.4px, 2.2px, 0.13)` | `(0, 1.5px, 2.2px, 0.15)` |
| Mid Shadow | `(0, 6.5px, 11px, 0.12)` | `(0, 4px, 7px, 0.08)` | `(0, 4px, 7px, 0.09)` |
| Ambient Shadow | `(0, 14px, 24px, 0.08)` | `(0, 8px, 14px, 0.05)` | `(0, 7px, 12px, 0.055)` |

### 9.3 Inset Shadows & Highlights

- **Inset shadows:** None are used on the paper material variants (only the non-production Test Lab `.macro-viewport` uses `box-shadow: inset 0 1px 6px rgba(102, 81, 63, 0.12)` to frame its loupe lens).
- **Raised-edge highlights:** Rendered inside `.paper-edge-over` (`z-index: 0`) via full-perimeter subtle rim (`1.05px`, `#FFFDFB` at `0.42` / `#FFF6DB` at `0.26`), lifted-segment highlights (`#paper-lip-soft`), and per-fibre `#FFFDF9` top catches.

---

## 10. Material Layer Stack

Every paper container establishes an isolated stacking context (`position: relative; isolation: isolate;`). All texture and edge layers set `pointer-events: none;` (and `user-select: none;` on SVG edge layers) so they never intercept clicks, text selection, or form focus.

### 10.1 Variant A (`.paper-page`) Stacking Order (Back to Front)

```text
[Bottom] 1. .paper-page element background
            - Solid warm ivory (#ebe1d8)
            - Matte tooth micrograin (--paper-grain-tile, 211px repeat)
            - Slurry pulp clouding (--paper-pulp-tile, 389px repeat)
            - Subtle 178deg overhead linear tonal gradient
         2. .paper-page::before  [position: fixed; inset: 0; z-index: -1; pointer-events: none]
            (or position: absolute; z-index: 0 under .paper-page--local)
            - Seamless vector cotton fibres (--paper-fibres-lg 293px + --paper-fibres-sm 197px)
            - Opacity controlled by --paper-fibre-opacity
[Top]    3. Page DOM children (e.g., <main>, .paper-sheet, .paper-label, text)
```

### 10.2 Hydrated Bounded Variants (`.paper-sheet`, `.paper-inset`, `.paper-label`) Stacking Order (Back to Front)

```text
[Bottom] 1. <svg class="paper-edge-layer paper-edge-under">  [position: absolute; z-index: -3; pad: -34px]
            a. Ambient sheet shadow (path fill, #66513F, #paper-shadow-ambient)
            b. Mid grounding shadow (path fill, #66513F, #paper-shadow-mid)
            c. Contact shadow (path fill, #66513F, #paper-shadow-contact)
            d. Localized lifted-lip occlusion shadows (strokes, #66513F, #paper-shadow-lift)
            e. Individual exposed fibre underside shadows (strokes, #66503D, #paper-shadow-fibre)
            f. Outward feathered torn cotton flange (flangePathD, #paper-lip-soft)

         2. ::before pseudo-element  [position: absolute; inset: 0; z-index: -2; clip-path: var(--_torn-clip)]
            - Base paper colour (--_bg)
            - Finer matte tooth (--_grain-layer, 211px repeat)
            - Subtle slurry clouding (--_pulp-layer, 389px repeat)
            - 177deg directional top/bottom linear gradient
            - Upper-left radial studio sheen

         3. ::after pseudo-element  [position: absolute; inset: 0; z-index: -1; clip-path: var(--_torn-clip)]
            - Finer seamless vector cotton fibres (--_fibres-lg-layer 293px + --_fibres-sm-layer 197px)
            - Opacity: calc(var(--paper-fibre-opacity) * var(--_fibre-scale))

         4. <svg class="paper-edge-layer paper-edge-over">  [position: absolute; z-index: 0; pad: -16px]
            a. Continuous subtle upper rim highlight (clipPathD stroke, #paper-lip-soft)
            b. Lifted-section directional upper-facing rim highlights (#paper-lip-soft)
            c. 7-tone (or 6-tone mustard) exposed cotton fibre bodies (+ 11% dark tips)
            d. Individual exposed fibre upper-facing #FFFDF9 micro-highlights

[Top]    5. Direct non-edge child elements  [> :not(.paper-edge-layer) { position: relative; z-index: 1; }]
            - Crisp user HTML content, typography, controls, or nested .paper-inset / .paper-label elements
```

---

## 11. Reusable Material Variants

| Variant | Exact Class(es) | Inherits From | Key Overrides | Shadow & Edge Behaviour | Intended Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Variant A: Page Paper** | `.paper-page`<br>Optional modifier: `.paper-page--local` | `:root` tokens | `--paper-page-bg` (`#ebe1d8`), fuller page fibre & grain channels (`0.92` tooth, `0.85` pulp) | No card boundary, no shadows, seamless continuous surface | `<body>` canvas or full-bleed page background section |
| **Variant B: Raised Paper Sheet** | `.paper-sheet` | Shared substrate (`.paper-sheet, .paper-inset, .paper-label`) | `--_bg: #f9f4ee`, `--_radius: 12px` (`12.5px` hydrated), `--_bleed: 9px`, `--_fibre-scale: 0.90`, `macroAmp: 1.28`, `microAmp: 0.92`, `fibreLong: 6.8` | Fullest lifted torn perimeter, strongest 5-tier warm shadows (`shadowScale: 1.0`), richer bottom edge (`1.24x`) | Hero sections, workflow steps, upload panels, main content containers |
| **Variant C: Nested Paper Surface** | `.paper-inset`<br>Optional modifier: `.paper-inset--warm` | Shared substrate | `--_bg: #f3ece4` (`#efe5dc` warm), `--_radius: 10px`, `--_bleed: 7px`, `--_fibre-scale: 0.86`, muted top/bottom tones, `macroAmp: 0.86`, `fibreLong: 4.6` | Closer physical contact (`shadowScale: 0.68`, `ambientY: 6px`), gentler torn edge & shorter exposed fibres | Secondary panels, audio player wells, upload dropzones, form groups inside `.paper-sheet` |
| **Variant D: Small Paper Label** | `.paper-label`<br>Optional wash: `.paper-tint-mustard` | Shared substrate | `display: inline-flex; align-items: center; gap: 0.375rem;`, `--_bg: #f8f2ec` (`#ecc05b` mustard), `--_radius: 7px`, `--_bleed: 6px`, `--_fibre-scale: 0.85` (`0.78` mustard), `macroAmp: 0.72`, `fibreLong: 4.1` | Compact restrained deckle, light contact depth (`shadowScale: 0.76`, `ambientY: 6.5px`), dyed 6-tone ochre fibres when `.paper-tint-mustard` is applied | Step headings (`1. Add audio`), metadata pills, compact footer badges |

---

## 12. Component Integration Guide

### 12.1 Required Production Assets to Copy from `waveform-paper-lab.html`

Extract the following **three exact blocks** into the target application without altering their values:

1. **Production CSS:** From `<style id="waveform-paper-material-css">`, copy `:root` through `.paper-tint-mustard` (omit the `TEST LAB PRESENTATION & OPTICAL LOUPE STYLES` and `.dev-panel` sections at the bottom of the style tag).
2. **Inline SVG Definitions:** Copy the entire `<svg id="waveform-paper-svg-defs">...</svg>` element once near the top of `<body>` (hidden with `position: absolute; width: 0; height: 0; overflow: hidden; pointer-events: none;`).
3. **Production Material Engine JavaScript:** Extract from `<script>` sections `1` through `6` (`createRng` through `applyEdgeRoughness`), calling `initMaterialTextures()` and `initResponsiveTornEdges()` on DOM ready (omit section `7`, `wireTestLabControls()`, and `renderMacroTornEdge()`).

### 12.2 Applying Material Classes to New HTML Elements

Apply `.paper-page` to `<body>` (or a full-height root wrapper), then apply the variant classes directly to semantic HTML containers. Layout spacing (`padding`, `max-width`, `margin`, flex/grid) is completely independent of the material.

```html
<body class="paper-page">
  <!-- Include <svg id="waveform-paper-svg-defs">...</svg> once here -->

  <!-- 1. Large Hero Sheet (Variant B) -->
  <section class="paper-sheet" style="max-width: 820px; margin: 2rem auto; padding: 2.5rem;">
    <!-- Optional Mustard Section Label (Variant D + Pigment Wash) -->
    <span class="paper-label paper-tint-mustard" style="padding: 0.375rem 0.875rem;">
      1. Add audio
    </span>

    <h1>Turn a voice note into a moving video.</h1>

    <!-- 2. Nested Paper Surface (Variant C) inside Variant B -->
    <div class="paper-inset" style="margin-top: 1.5rem; padding: 1.25rem;">
      <p>Audio waveform player or upload dropzone content goes here.</p>
    </div>
  </section>

  <!-- 3. Standard Workflow Sheet with Warm Nested Slip -->
  <section class="paper-sheet" style="max-width: 820px; margin: 2rem auto; padding: 2rem;">
    <div class="paper-inset paper-inset--warm" style="padding: 1.25rem;">
      <p>Warm secondary nested container.</p>
    </div>
  </section>

  <!-- 4. Compact Neutral Paper Label (Variant D) -->
  <footer style="text-align: center; margin: 3rem 0;">
    <span class="paper-label" style="padding: 0.375rem 1rem;">
      Made by Waveform
    </span>
  </footer>
</body>
```

### 12.3 Content Integration Rules

- **Arbitrary Content Safety:** All direct children matching `:not(.paper-edge-layer)` automatically receive `position: relative; z-index: 1;`, ensuring text, buttons, inputs, canvases, and SVGs sit crisply above `::before`, `::after`, `.paper-edge-under`, and `.paper-edge-over` with zero pointer interference.
- **Never Set `overflow: hidden` on the Paper Host Element:** The outward shadow and exposed-fibre SVG layers extend `-34px` (`.paper-edge-under`) and `-16px` (`.paper-edge-over`) beyond the element box. Setting `overflow: hidden` directly on `.paper-sheet`, `.paper-inset`, or `.paper-label` will chop off the shadows and fibres. If interior content requires clipping or scrolling, wrap that content in an inner `<div style="overflow: hidden;">` child.
- **Keep `.paper-edge-layer` Children Untouched:** In SPA frameworks (React/Vue/Svelte), avoid clearing `innerHTML` of the paper container after hydration, or attach a dedicated inner wrapper for framework-managed children while invoking `renderElementTornEdge(ref.current)` and `ResizeObserver` on mount/unmount.
- **Ensure Ambient Margin Around Raised Sheets:** Give `.paper-sheet` containers at least `16px–24px` of breathing room inside page wrappers so the ambient shadow (`11.5px` offset + `11.5` blur) is not clipped by ancestor `overflow: hidden` containers.

---

## 13. Responsive Behaviour

### 13.1 Implemented Breakpoints & Layout Behaviour

The **core paper material CSS itself contains zero media queries**—it adapts continuously to any width and height. The only `@media` rules in `waveform-paper-lab.html` belong to the non-production Test Lab Optical Loupe (`@media (min-width: 640px)` adjusting `.macro-viewport` height from `290px` to `330px` and `.macro-sheet-stage` insets from `32px/52px` to `36px/48px/56px`), plus Tailwind `sm:` (`640px`) and `md:` (`768px`) layout spacing classes on the demo page.

### 13.2 Scale Invariance & Aspect-Ratio Handling

- **Surface Textures:** `background-size` uses fixed CSS pixel tile dimensions (`293px`, `197px`, `211px`, `389px`), never percentages. Narrow mobile sheets (`320px`) and wide desktop sheets (`1200px`) display identical fibre size and tooth grain density.
- **Torn Perimeter & Exposed Fibres:** `synthesizeTornEdgeSvgMarkup(w, h, profile, seed, roughness, 1)` samples the perimeter at constant physical step spacing (`4.0px` sheet, `3.8px` inset, `3.4px` label) and constant physical harmonic wavelengths (`185px`, `112px`, `64px`, etc.). `ResizeObserver` observes every `.paper-sheet`, `.paper-inset`, and `.paper-label` and re-synthesizes exact-pixel SVG `viewBox` geometry whenever width or height changes (tested via the Test Lab's `100%` / `72%` / `48%` width toggle).
- **Horizontal Overflow Protection:** `body` sets `overflow-x: hidden;` so outward-padded SVG shadow/fibre layers (`-34px`) near narrow mobile viewport edges never trigger horizontal scrollbars.

---

## 14. Performance Considerations

- **Zero Continuous Animation Loops:** Once textures and torn edges hydrate, the material is 100% static with zero `requestAnimationFrame` loops or continuously animated SVG filters.
- **One-Time Texture Initialization:** The 4 vector SVG fibre tiles and 4 small Canvas PNG tiles (`211x211` and `196x196`) are synthesized once on startup and shared across every paper element via CSS custom properties on `:root`.
- **Hydrated GPU Efficiency:** Hydrated elements remove CSS `filter` and `will-change: filter` from `::before` and `::after` (`filter: none; will-change: auto;`), substituting static CSS `clip-path: path(...)` and cached SVG shadow/edge layers.
- **Resize Batching:** Manual/global edge refreshes (`refreshAllTornEdges()`) are coalesced via `requestAnimationFrame`. Grain slider changes in the Dev Inspector are debounced by `50ms`.
- **Reduced Motion:** The core paper material contains no animations or transitions. (Only the Test Lab's `.sheet-width-btn` container applies `transition-[max-width] duration-300`.)

---

## 15. Visual Fidelity and Preservation Rules

These rules are mandatory for any downstream developer or AI coding agent integrating this material into Waveform or another frontend project:

1. **Treat `waveform-paper-lab.html` as the Single Source of Truth.** Copy its production CSS, inline SVG `<defs>`, and procedural JS functions verbatim; do not re-approximate textures from prose descriptions.
2. **Preserve Exact Colour Tokens.** Keep `#ebe1d8` (page), `#f9f4ee` (sheet), `#f3ece4` (inset), `#efe5dc` (warm inset), `#f8f2ec` (label), `#ecc05b` (mustard), `#211f1d` (ink), `#66513F` / `#66503D` (shadows), and the exact 7-tone `NATURAL_FIBRE_PALETTE` and 6-tone `MUSTARD_FIBRE_PALETTE`.
3. **Preserve Prime Tile Sizes & Separate Page vs. Sheet Channels.** Never collapse `--paper-sheet-fibres-*` / `--paper-sheet-grain-tile` back into the heavier `--paper-fibres-*` / `--paper-grain-tile` channels; the smoother raised-sheet surface is essential to visual separation.
4. **Preserve Upward-Lifted Edge Lighting.** Never add dark inset borders, dark perimeter strokes, or symmetrical uniform outlines around `.paper-sheet`. Keep upper-facing highlights in `.paper-edge-over` (`z-index: 0`) and shadows/flange in `.paper-edge-under` (`z-index: -3`).
5. **Preserve the 5-Tier Warm Shadow Stack.** Do not replace the contour-following SVG shadows with generic dark CSS `box-shadow` declarations.
6. **Preserve Exact Layer Stacking & `isolation: isolate`.** Do not flatten `::before`, `::after`, `.paper-edge-under`, and `.paper-edge-over` into a single layer, and do not apply `overflow: hidden` to paper host elements.
7. **Preserve Scale Invariance.** Never stretch surface textures to `100% 100%` or stretch a fixed torn-edge SVG with `preserveAspectRatio="none"`.
8. **Adapt Only Integration Plumbing.** If adapting to React/Vue/Next.js, wrap only the lifecycle invocation (`initMaterialTextures()`, `renderElementTornEdge(el)`, `ResizeObserver` cleanup) — never alter the mathematical formulas, seeds, palettes, or CSS values.

---

## 16. Complete Technical Parameter Reference

| Property | Actual value | Implementation location | Purpose |
| :--- | :--- | :--- | :--- |
| `--paper-page-bg` | `#ebe1d8` | `:root` (`<style id="waveform-paper-material-css">`) | Variant A warm-ivory page stock colour |
| `--paper-sheet-bg` | `#f9f4ee` | `:root` | Variant B lighter clean-ivory raised sheet colour |
| `--paper-inset-bg` | `#f3ece4` | `:root` | Variant C nested surface colour |
| `--paper-inset-warm-bg` | `#efe5dc` | `:root` | Variant C warm nested surface colour |
| `--paper-label-bg` | `#f8f2ec` | `:root` | Variant D compact paper label colour |
| `--paper-highlight` | `#fffdfb` | `:root` | Primary warm highlight token |
| `--paper-ink` / `--paper-ink-muted` | `#211f1d` / `#5e544c` | `:root` | Warm charcoal primary / muted typography colours |
| `--paper-shadow-rgb` | `102, 81, 63` | `:root` | Base RGB for fallback warm brown-grey CSS shadows |
| `--paper-mustard` / `--paper-mustard-deep` | `#ecc05b` / `#ddb04a` | `:root` | Optional absorbed mustard wash (deep token reserved) |
| `--paper-fibre-opacity` | `1` (default) | `:root` | Global multiplier for surface & exposed fibre visibility |
| `--paper-grain-intensity` | `1` (default) | `:root` | Global multiplier for matte tooth & pulp clouding |
| `--paper-shadow-intensity` | `1` (default) | `:root` | Global multiplier for fallback & hydrated shadow opacity |
| `--paper-edge-roughness` | `1` (default) | `:root` | Global multiplier for torn displacement & fibre protrusion |
| `--paper-tile-fibres-lg` / `-sm` | `293px` / `197px` | `:root` | Coprime tile sizes for seamless vector cotton fibres |
| `--paper-tile-grain` / `-pulp` | `211px` / `389px` | `:root` | Coprime tile sizes for matte tooth (`211px`) & pulp (`196px` PNG scaled to `389px`) |
| Page large fibres (`--paper-fibres-lg`) | `size:293, seed:1049, count:340, len:6–24, w:0.34–0.88, darkOp:0.145, lightOp:0.28, specks:28` | `initMaterialTextures()` -> `buildFibreTileDataUri()` | Primary visible cotton fibres on `.paper-page` |
| Page small fibres (`--paper-fibres-sm`) | `size:197, seed:3371, count:260, len:2.8–11, w:0.24–0.56, darkOp:0.125, lightOp:0.24, specks:18` | `initMaterialTextures()` -> `buildFibreTileDataUri()` | Fine micro-fibrils on `.paper-page` |
| Sheet large fibres (`--paper-sheet-fibres-lg`) | `size:293, seed:2411, count:290, len:4.5–16.5, w:0.24–0.54, darkOp:0.075, lightOp:0.18, specks:14` | `initMaterialTextures()` -> `buildFibreTileDataUri()` | Finer delicate cotton fibres on `.paper-sheet`, `.paper-inset`, `.paper-label` |
| Sheet small fibres (`--paper-sheet-fibres-sm`) | `size:197, seed:5119, count:230, len:2.2–8.5, w:0.20–0.42, darkOp:0.068, lightOp:0.16, specks:10` | `initMaterialTextures()` -> `buildFibreTileDataUri()` | Ultra-fine micro-fibrils on bounded paper variants |
| Matte tooth (`--paper-grain-tile` / `--paper-sheet-grain-tile`) | `211x211` PNG; Page `seed:6101, strength:0.92`; Sheet `seed:6709, strength:0.54`; grids `151/81/32` (`0.42/0.36/0.22`) | `applyGrainChannels()` -> `buildMatteToothDataUri()` | Periodic top-left grazing matte paper tooth relief |
| Pulp clouding (`--paper-pulp-tile` / `--paper-sheet-pulp-tile`) | `196x196` PNG (tiled `389px`); Page `seed:8219, strength:0.85`; Sheet `seed:8831, strength:0.48`; grids `5/11` (`0.62/0.38`) | `applyGrainChannels()` -> `buildPulpCloudDataUri()` | Gentle low-frequency cotton-slurry tonal variation |
| `--_fibre-scale` | `0.90` (sheet), `0.86` (inset), `0.85` (label), `0.78` (mustard) | Variant CSS selectors | Per-variant surface fibre opacity attenuation |
| `--_radius` / `--_bleed` | Sheet `12px`/`9px`; Inset `10px`/`7px`; Label `7px`/`6px` | Variant CSS selectors | Fallback corner radius and filter bleed expansion |
| Hydrated sheet edge profile | `radius:12.5, step:4.0, macroAmp:1.28, microAmp:0.92, flangeMax:2.05, fibres:1.4/3.1/5.0/6.8, w:0.28–0.84, spacing:1.65, shadowScale:1.0` | `getVariantEdgeProfile()` | Phase 3 torn perimeter & exposed fibre geometry for `.paper-sheet` |
| Hydrated inset edge profile | `radius:10, step:3.8, macroAmp:0.86, microAmp:0.64, flangeMax:1.45, fibres:1.1/2.3/3.5/4.6, w:0.26–0.66, spacing:1.9, shadowScale:0.68` | `getVariantEdgeProfile()` | Phase 3 torn perimeter & exposed fibre geometry for `.paper-inset` |
| Hydrated label edge profile | `radius:7, step:3.4, macroAmp:0.72, microAmp:0.56, flangeMax:1.25, fibres:1.0/2.1/3.1/4.1, w:0.25–0.62, spacing:1.85, shadowScale:0.76` | `getVariantEdgeProfile()` | Phase 3 torn perimeter & exposed fibre geometry for `.paper-label` |
| Element deterministic seed | `41209 + nextPaperSeedIndex * 7919` (computed dynamically per DOM element) | `renderElementTornEdge()` | Unique reproducible torn outline per component instance |
| Hydrated clip mask | `clip-path: var(--_torn-clip)` = `path("M ... L ... Z")` (computed dynamically) | `.paper-torn-hydrated::before` & `::after` | Locks surface & fibres pixel-for-pixel to exact torn contour |
| SVG Shadow Blur Filters | `stdDeviation`: ambient `11.5`, mid `5.2`, contact `1.6`, lift `3.1`, fibre `0.65`, fibre-macro `1.65`, lip-soft `0.45` | `<svg id="waveform-paper-svg-defs">` | Soft warm shadow diffusion & feathered torn lip smoothing |
| Fallback Deckle SVG Filters | Sheet `erode:8, baseFreq:0.0105/0.012 (scale 11.5), 0.095/0.105 (scale 4.8)`; Inset `erode:6, scale 7.4/3.4`; Label `erode:5, scale 6.4/3.0` | `#paper-deckle-*` & `#paper-clip-*` | Pre-hydration CSS-only deckled silhouette & rim highlight |
| Stacking `z-index` values | `.paper-page::before`: `-1` (`0` if `--local`); `.paper-edge-under`: `-3`; `::before`: `-2`; `::after`: `-1`; `.paper-edge-over`: `0`; content children: `1` | `<style id="waveform-paper-material-css">` | Strict non-interfering back-to-front physical material stack |
| Exposed fibre group opacity | `clamp(0.15, calc(0.45 + var(--paper-fibre-opacity) * 0.55), 1.45)` | `.paper-edge-fibres-group` | Links perimeter fibre visibility smoothly to `--paper-fibre-opacity` |
| Responsive breakpoints | Core material: **None** (fluid `ResizeObserver` 1:1 px). Test Lab only: `640px` (`sm:`) and `768px` (`md:`). | CSS & Test Lab HTML | Continuous aspect-ratio & width-independent rendering |

---

## 17. Known Limitations

The following constraints were identified directly from inspecting `waveform-paper-lab.html`:

1. **Static Initial DOM Hydration:** `initResponsiveTornEdges()` scans `.paper-sheet, .paper-inset, .paper-label` once on `DOMContentLoaded`. Dynamically mounted components (SPAs, modals, conditionally rendered panels) will fall back to the CSS/SVG filter silhouette until `renderElementTornEdge(el)` and `ResizeObserver.observe(el)` are explicitly called for the new node.
2. **Host `overflow: hidden` Incompatibility:** Applying `overflow: hidden` directly to `.paper-sheet`, `.paper-inset`, or `.paper-label` clips `.paper-edge-under` (`-34px`) and `.paper-edge-over` (`-16px`). Inner scrolling or clipping must occur on a child wrapper.
3. **Browser Dependency on `clip-path: path()` & Canvas 2D:** Hydrated exact-contour clipping requires CSS `clip-path: path("...")` support. Matte tooth and pulp clouding require HTML5 Canvas 2D `toDataURL("image/png")` readback; strict canvas-blocking privacy extensions may suppress PNG micrograin while keeping SVG cotton fibres intact.
4. **Resize Re-Synthesis Overhead:** Because `ResizeObserver` calls `renderElementTornEdge(el)` synchronously on every size mutation (removing and reinserting two SVG DOM nodes), animating width or height continuously on many paper sheets simultaneously can trigger frequent DOM mutations.
5. **Fixed SVG Filter `stdDeviation` & Bounding-Box Margins:** The shared shadow filters (`#paper-shadow-ambient` through `#paper-shadow-fibre`) use fixed `stdDeviation` values and `objectBoundingBox` filter regions (`x="-14%" y="-14%" width="128%" height="136%"` on `#paper-shadow-ambient`). On extremely small or narrow labels, percentage-based filter bounds can slightly clip the faintest outer edge of the `11.5`-radius ambient blur.
6. **Fixed-Position Page Fibre Layer on Mobile / Scroll Containers:** `.paper-page::before` uses `position: fixed; inset: 0;`, which binds fibres to the viewport rather than scrolling with content. Use `.paper-page.paper-page--local` when applying page paper inside a bounded or independently scrolling container.
7. **Static Warm Inset & Unused Token:** `--paper-mustard-deep` (`#ddb04a`) is defined in `:root` but not referenced by any CSS selector, and `--paper-inset-warm-bg` (`#efe5dc`) does not dynamically shift when `applyPaperColorFamily()` updates the palette.

---

## 18. Integration Checklist

Use this checklist before shipping the Waveform paper material inside a target frontend codebase:

- [ ] Copied exact production CSS (`:root` through `.paper-tint-mustard`) from `<style id="waveform-paper-material-css">` without altering colours, prime tile sizes, or `z-index` values.
- [ ] Excluded non-production Test Lab CSS (`.macro-*`, `.dev-panel`, `.compare-*`) and excluded the Tailwind CDN / Google Fonts unless independently needed by the host site.
- [ ] Mounted `<svg id="waveform-paper-svg-defs">` once in the document `<body>` with `aria-hidden="true"` and zero visual footprint.
- [ ] Initialized `initMaterialTextures()` once on application startup to hydrate all 8 `--paper-*` Data URI channels on `document.documentElement.style`.
- [ ] Connected `initResponsiveTornEdges()` (or per-component `renderElementTornEdge(el)` + `ResizeObserver` lifecycle hook for SPA frameworks) to every `.paper-sheet`, `.paper-inset`, and `.paper-label`.
- [ ] Verified `body` (or root page container) carries `.paper-page` and `overflow-x: hidden` to prevent outward SVG edge padding from causing horizontal scrollbars on narrow viewports.
- [ ] Verified no `.paper-sheet`, `.paper-inset`, or `.paper-label` host element has `overflow: hidden` applied directly to it.
- [ ] Verified interactive elements (links, buttons, `<input>`, `<audio>`) inside paper containers remain 100% clickable and selectable (`pointer-events: none` intact on all texture/edge layers).
- [ ] Visually compared rendered Variant A (`.paper-page`) vs. Variant B (`.paper-sheet`) at both desktop and mobile widths to confirm subtle ivory separation, finer sheet fibres, upward-lifted luminous torn edges, 7-tone exposed fibres, and warm diffuse shadows.