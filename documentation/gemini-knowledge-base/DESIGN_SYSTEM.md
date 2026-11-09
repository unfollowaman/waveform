# Design System Specification: Waveform

This document provides a concrete, source-code-grounded audit of the design system currently present in the Waveform codebase. It details tokens, typography, colors, layout dimensions, components, and existing stylistic inconsistencies across the stylesheet architecture.

---

## 1. Stylesheet Architecture & Layering

The codebase contains two primary stylesheets that represent two different design phases, plus an embedded section for the Phase 3 `fx-features` overlay:

1. **`style.css` (580 lines):**
   - Originally the sole stylesheet for the application.
   - Implements a utilitarian dark mode interface (`#0a0a0a` background, `#121212` panels, `#232323` borders).
   - Contains rules for legacy elements: `#legacy-tool`, `.container`, `.app-header`, `.drop-zone`, `.file-info-container`, `.editor-container`, `#overviewCanvas`, `.trim-handle`, `.handle-readout`, `.aspect-card`, `.progress-bar-bg`, and `.btn`.
2. **`css/site.css` (349 lines):**
   - Introduced during Phase 1 & 2 redesign to create an editorial grid-based aesthetic.
   - Declares `@font-face` rules for self-hosted fonts (`Instrument Serif` and `Inter Tight`).
   - Defines CSS custom properties (`:root`) for color palette and dynamic grid variables.
   - Contains styles for the site header, wordmark, hero grid (`.grid--light`), typing cursor (`.type-caret`), buttons (`.btn-solid`), and footer.
3. **`/* FEATURES:START */ ... /* FEATURES:END */` (embedded in `css/site.css`, lines 315–349):**
   - A scoped overlay that overrides the lower section of `index.html`.
   - Uses `.fx-` prefixed classes (`.fx-features`, `.fx-step`, `.fx-drop`, `.fx-btn`, `.fx-styles`, `.fx-c`, `.fx-k`).
   - Introduces its own typography (`'DM Sans', sans-serif`), card border styles, and button heights.

---

## 2. Color Palette & Tokens

### CSS Root Custom Properties (`css/site.css`)
```css
:root {
  /* Editorial Palette */
  --paper: #ffffff;         /* Clean white background for header & hero */
  --ink: #0a0a0a;           /* Deep black for text, lines, and solid buttons */
  --night: #000000;         /* True black for features background and canvas */
  --snow: #ffffff;          /* Pure white for dark-section text and borders */
  --focus: #3F78E8;         /* High-contrast blue focus ring outline */

  /* Grid Line Gradients */
  --line-light: #7d7d7d;    /* Medium gray grid line */
  --line-light-2: #b9b9b9;  /* Light gray grid border */
  --line-dark: #9a9a9a;     /* Features section grid line */
  --line-dark-2: #6e6e6e;   /* Features section outer border */

  /* Layout Constants */
  --header-h: 68px;         /* Fixed site header height */
  --s: 60px;                /* Dynamic grid cell size in pixels (computed by JS) */
  --cols: 6;                /* Active grid column count (6, 10, or 14) */
  --rows: 12;               /* Active hero grid row count (min 8 or 12) */
  --gutter: 4px;            /* Grid border offset gutter (Math.round(S * 0.07)) */
}
```

### Color Token Reference Table

| Role / Intent | Hex / RGB Code | Token / Source | Applied Context |
| :--- | :--- | :--- | :--- |
| **Page Background (Light)** | `#ffffff` | `var(--paper)` | `html`, `body`, `.hero` background |
| **Page Background (Dark)** | `#000000` | `var(--night)` / `.fx-features` | `.features`, `.fx-step`, card backgrounds |
| **Legacy Background** | `#0a0a0a` | `style.css:9` | `#legacy-tool`, base dark container |
| **Legacy Surface / Panel** | `#121212` | `style.css:44` | `.panel`, `.aspect-card:not(.selected)` |
| **Text Primary (on Light)** | `#0a0a0a` | `var(--ink)` | `.wordmark`, `.hero-title`, `.hero-desc`, `.btn-solid` |
| **Text Primary (on Dark)** | `#ffffff` | `var(--snow)` / `.fx-title` | `.feat-title`, `.fx-title`, `.credit` |
| **Text Secondary / Muted** | `#c4c4c4` | `.fx-sub`, `.fx-note` | Step descriptions, feature helper notes |
| **Text Tertiary / Disabled**| `#7a7a76` / `#9a9a9a` | `style.css:40` / `site.css:88` | Unselected timestamps, trimmed overview bars |
| **Border (Light Grid)** | `#b9b9b9` | `var(--line-light-2)` | Light hero grid lines and double-border `::after` |
| **Border (Dark Grid)** | `#ffffff` | `var(--snow)` / `.grid--dark` | Dark features grid lines and double-border `::after` |
| **Border (Card Inactive)** | `#777777` / `#3a3a3a` | `site.css:331` / `site.css:318`| `.fx-k` border, `.fx-step` outer border |
| **Border (Card Selected)** | `#ffffff` | `site.css:334` | `.fx-c input:checked + .fx-k` (4px solid white) |
| **Focus Indicator** | `#3F78E8` | `var(--focus)` | `:focus-visible` global outline (3px solid, offset 3px) |
| **Focus Highlight (Cards)** | `#ffd84d` | `site.css:335` | `.fx-c input:focus-visible + .fx-k` outline |
| **Error / Alert** | `#ff4444` | `style.css:574` | `.error-message`, `#decodeError` |
| **Warning Notice** | `#d4a373` | `style.css:126` | `.duration-warning` text |

---

## 3. Typography & Font Specifications

The project incorporates four distinct font families across its styles:

### Font Families
1. **`Instrument Serif` (Display Serif):**
   - Loaded via local WOFF2 in `assets/fonts/` (`instrument-serif-v5-latin-regular.woff2`, `instrument-serif-v5-latin-italic.woff2`).
   - Also imported in `index.html` via Google Fonts (`family=Instrument+Serif:ital@0;1`).
   - Used for the brand wordmark (`.wordmark`), hero title (`.hero-title`), hero description (`.hero-desc`), and step titles (`.fx-title`).
2. **`Inter Tight` (Condensed UI Sans):**
   - Loaded via local WOFF2 in `assets/fonts/` (`inter-tight-v9-latin-700.woff2`, `inter-tight-v9-latin-800.woff2`).
   - Used for UI buttons (`.btn-solid`), grid titles (`.feat-title`), labels, and accessibility notices.
3. **`DM Sans` (Feature Section Sans):**
   - Imported via Google Fonts (`family=DM+Sans:wght@400;500;700`).
   - Used throughout `.fx-features` for step subtitles, drop zone text, style card labels, and buttons (`.fx-btn`).
4. **`Playfair Display` (Legacy Serif):**
   - Declared in `style.css` (`font-family: 'Playfair Display', serif;`) as the legacy body and title font.

### Type Scale & Hierarchy

| Element / Class | Font Family | Weight | Size | Line Height | Tracking | Case |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Wordmark** (`.wordmark`) | `Instrument Serif` | 400 | `32px` | `1.0` | Normal | Title case |
| **Hero Title** (`.hero-title`) | `Instrument Serif` | 400 | `calc(var(--s) * 0.84)` (min `50px`, max `94px`) | `var(--s)` | `-0.02em` | Sentence case |
| **Hero Description** (`.hero-desc`)| `Instrument Serif`| 400 | `max(19px, calc(var(--s) * 0.3))` | `1.25` | Normal | Sentence case |
| **Step Title** (`.fx-title`) | `Instrument Serif` | 400 | `34px` | `1.1` | Normal | Sentence case |
| **Grid Title** (`.feat-title`) | `Inter Tight` | 800 | `calc(var(--s) * 0.84)` | `var(--s)` | `-0.045em`| None |
| **Solid Button** (`.btn-solid`)| `Inter Tight` | 700 | `0.95rem` (~`15.2px`) | `1.0` | Normal | None |
| **Action Button** (`.fx-btn`) | `DM Sans` | 700 | `17px` | `1.0` | Normal | None |
| **Secondary Button** (`.fx-sec`)| `DM Sans` | 700 | `16px` | `1.0` | Normal | None |
| **Style Card Title** (`.fx-k b`)| `DM Sans` | 700 | `17px` | `1.2` | Normal | None |
| **Style Card Subtitle** (`.fx-k i`)| `DM Sans` | 400 | `14px` | `1.2` | Normal | None |
| **Helper Note** (`.fx-note`) | `DM Sans` | 400 | `15px` | `1.4` | Normal | None |
| **Legacy Eyebrow** (`.eyebrow`)| Sans / Fallback | 600 | `11px` | `1.0` | `0.15em` | UPPERCASE |
| **Legacy Title** (`.title`)| `Instrument Serif` | 400 | `36px` | `1.2` | `0.02em` | UPPERCASE |

---

## 4. Layout Dimensions & Dynamic Grid System

The responsive layout engine (`js/grid.js`) calculates dynamic CSS custom properties on window resize and initial load:

### Viewport Breakpoints & Formulas
- **Narrow Layout (`w < 760px`):**
  - Columns: `--cols: 6`
  - Horizontal Padding (`pad`): `14px` (if `w < 640px`) or `28px` (if `w >= 640px`)
  - Cell Size ($S$): `S = Math.min(Math.floor((w - 2 * pad) / 6), 112)`
  - Rows (`--rows`): `Math.max(12, Math.floor((h - 68) / S))`
- **Medium Layout (`760px <= w < 1100px`):**
  - Columns: `--cols: 10`
  - Horizontal Padding: `28px`
  - Cell Size ($S$): `S = Math.min(Math.floor((w - 56) / 10), 112)`
  - Rows (`--rows`): `Math.max(8, Math.floor((h - 68) / S))`
- **Wide Layout (`w >= 1100px`):**
  - Columns: `--cols: 14`
  - Horizontal Padding: `28px`
  - Cell Size ($S$): `S = Math.min(Math.floor((w - 56) / 14), 112)` (Capped at `112px`)
  - Rows (`--rows`): `Math.max(8, Math.floor((h - 68) / S))`

### Outer Gutter & Container Math
- **Grid Gutter:** `--gutter: Math.max(3, Math.round(S * 0.07))px` (typically `4px` to `8px`).
- **Container Total Width:** Calculated as `calc(var(--cols) * var(--s))`.
- **Hero Section Height:** `calc(var(--rows) * var(--s))`.
- **Max Width Constraint:** With 14 columns capped at 112px per cell, maximum grid width is `1568px`.

### Cell Placement System
Elements using class `.cell` are absolutely positioned on the grid using CSS variables:
```css
.cell {
  position: absolute;
  left: calc(var(--x) * var(--s));
  top: calc(var(--y) * var(--s));
  width: calc(var(--w) * var(--s));
  height: calc(var(--h) * var(--s));
  box-sizing: border-box;
}
```

---

## 5. Component Specifications

### A. Drop Zone (`#dropZone` / `.fx-drop`)
- **Container Styling:**
  - Default: `border: 3px dashed #9a9a9a; border-radius: 20px; padding: 28px 16px; background: #000000; text-align: center;`
  - Drag Over (`.fx-over`): `border-color: #ffffff; background: #1a1a1a;`
  - Loaded Audio (`.fx-has-file`): `border: 3px solid #ffffff; flex-direction: row; text-align: left; padding: 16px;`
- **Interactive State Changes:**
  - Initial view (`.fx-drop-initial`) shows upload SVG icon, instruction text, and "Choose audio file" button (`.fx-btn.fx-on`).
  - Loaded view (`.fx-drop-added`) reveals green check icon, file name (`.fx-file-name`), and "Replace file" button (`.fx-sec`).
- **Accessibility:** Configured with `role="button"`, `tabindex="0"`, dynamic `aria-label` ("Upload audio file" / "Replace audio file"), and keyboard activation (`Enter` / `Space`).

### B. Style Selection Cards (`.fx-styles` / `.fx-c` / `.style-card`)
- **Layout Structure:** 3-column CSS Grid (`grid-template-columns: repeat(3, 1fr); gap: 10px;`).
- **Card Box (`.fx-k`):**
  - Height: `150px` on mobile, `170px` on desktop (`min-width: 768px`).
  - Border: `2px solid #777777`, `border-radius: 18px`.
  - Background: Solid black `#000000`.
  - Contents: 64x64 preview canvas, bold title (`<b>Lines</b>`), italic subtitle (`<i>Bars</i>`).
- **Selected State (`input:checked + .fx-k`):**
  - Border: `4px solid #ffffff`.
  - Background: `#1a1a1a`.
  - Checkmark Badge (`.fx-t`): Absolute top-right (`8px`), 24x24 white circular badge containing black checkmark icon (`display: flex`).
- **Focus Indicator:** Yellow focus ring outline `3px solid #ffd84d`, offset `3px`.

### C. Flower Variation Grid (`#flowerGrid` / `.flower-preview-card`)
- **Layout:** Horizontal flex row (`display: flex; gap: min(8px, calc(var(--s) * 0.15)); align-items: center; justify-content: center;`).
- **Cards:** 1:1 aspect ratio square preview canvases rendering real-time WebGL flower shaders at 256x256 resolution.
- **Selection State:** White border outline (`border: 2px solid #ffffff`), `aria-pressed="true"`, and descriptive `aria-label` (`"[Flower] flower pattern, selected"`).

### D. Action Buttons
- **Primary Action Button (`.fx-btn.fx-on`):**
  - Height: `56px`.
  - Radius: `16px`.
  - Background: Solid white `#ffffff`.
  - Text: Solid black `#000000`, 17px bold `DM Sans`.
  - Disabled State: Background `#2b2b2b`, text `#a6a6a6`, cursor `not-allowed`.
- **Secondary Action Button (`.fx-btn.fx-sec`):**
  - Height: `48px`.
  - Radius: `16px`.
  - Background: Transparent.
  - Border: `2px solid #ffffff`.
  - Text: Solid white `#ffffff`, 16px bold `DM Sans`.
- **Hero CTA Button (`.btn-solid`):**
  - Height: Min `48px`.
  - Radius: `0px` (sharp rectangular corners).
  - Background: Solid black `var(--ink)`.
  - Text: Solid white `var(--paper)`, 0.95rem bold `Inter Tight`.

### E. Progress Bars & Live Region Feedback
- **Progress Bar Container (`#progressContainer` / `#flowerProgressContainer`):**
  - Role: `role="progressbar"`, `aria-valuemin="0"`, `aria-valuemax="100"`, `aria-valuenow="0"`.
  - Background Track (`.progress-bar-bg`): Height `8px` (or `6px` in legacy), background `#232323`, border radius `4px`.
  - Fill Element (`.progress-bar-fill`): Background `#ffffff` (or `#7a7a76` in legacy), smooth transition on width.
- **Status Announcements (`#statusLine` / `#flowerStatusLine` / `#live-status`):**
  - Attributes: `role="status"`, `aria-live="polite"`.
  - Text updates announce frame analysis ("Analyzing audio frequencies..."), percentage thresholds, and export completion ("Rendering completed successfully!").

---

## 6. Borders, Radii, Shadows & Gradients

| Component Category | Border Style | Border Radius | Shadow | Gradient Treatment |
| :--- | :--- | :--- | :--- | :--- |
| **Hero Grid Background** | `1px solid var(--line-light-2)` | None (0px) | None | Linear gradient (horizontal & vertical lines every `--s` pixels) |
| **Hero Grid ::after** | `1px solid var(--line-light-2)` | None (0px) | None | Symmetrical double-border offset by `var(--gutter)` |
| **Features Section Steps** | `1px solid #3a3a3a` | `24px` | None | Background grid pattern (`65px x 65px` linear gradient, `rgba(255,255,255,0.10)`) |
| **Drop Zone (`.fx-drop`)** | `3px dashed #9a9a9a` | `20px` | None | None |
| **Style Cards (`.fx-k`)** | `2px solid #777777` (unselected) / `4px solid #ffffff` (selected) | `18px` | None | None |
| **Action Buttons (`.fx-btn`)**| None (or `2px solid #ffffff`) | `16px` | None | None |
| **Hero CTA (`.btn-solid`)** | None | Sharp (`0px`) | None | None |
| **Preview Canvas Containers** | None | `calc(var(--s) * 0.2)` | None | Solid black `#000000` |
| **Legacy Panels (`.panel`)** | `1px solid #232323` | Sharp (`0px`) | None | None |

---

## 7. Responsive Breakpoints & Sizing Behavior

```
     320px         640px         760px                1100px        1568px+
-------|-------------|-------------|--------------------|--------------|----->
  [ 6 Cols, Pad 14 ]   [ 6 Cols, Pad 28 ]  [ 10 Cols, Pad 28 ]   [ 14 Cols, Pad 28 ]  [ Max Width ]
  Mobile Portrait      Large Phone         Tablet / Laptop       Desktop / Wide       Ultra-wide
```

- **320px Viewport (Strict Minimum):**
  - No horizontal scrollbars. Verified by Playwright test `heroRedesign.spec.js:122` and `featuresRedesign.spec.js:238`.
  - Headline word "Articulated" and long buttons scale cleanly without clipping.
- **640px Breakpoint:**
  - Shifts padding from `14px` to `28px`.
- **768px Breakpoint (`@media (min-width: 768px)`):**
  - `.fx-features` padding increases from `24px 20px` to `40px`.
  - `.fx-k` card height expands from `150px` to `170px`.
- **1100px Breakpoint:**
  - Expands column count from 10 to 14.
- **Max Width Limiter:**
  - Formula `S = Math.min(Math.floor((w - 2 * pad) / cols), 112)` caps cell dimension at `112px`.
  - Even on 4K or ultra-wide displays (e.g. 2560px or 3840px), `--s` never exceeds 112px.

---

## 8. Animations, Transitions & Reduced Motion

### Animations Present
1. **Hero Grid Intro (`js/grid-intro.js`):**
   - On page load, a line-tracing animation draws horizontal lines (`.hl`) and vertical lines (`.vl`) using `requestAnimationFrame`.
   - Lifecycle stages: `delay (200ms) -> top (650ms) -> vert (800ms) -> fade (160ms) -> done`.
   - Once completed, sets `dataset.gridIntro = 'done'` and clears `will-change`.
2. **Hero Looping Headline Typing (`js/hero-type.js`):**
   - Cycles through words character-by-character: "Voices", "in", "My", "Head", "Needs", "to", "be", "Articulated".
   - Flashes typing cursor (`.type-caret`, `caret-blink 1s steps(1) infinite`).
3. **Hero Halftone Flowers Canvas (`js/hero-flowers.js`):**
   - Canvas background particle dots rendered at 60 FPS that gently pulse and float.
4. **Style Card Canvases (`js/features.js`):**
   - Animated miniature previews running inside the style cards:
     - Lines: 5 bouncing waveform bars.
     - Flower: Rotating and pulsating halftone rose dot matrix.
     - Orb: 3D rotating particle sphere.
5. **Main Preview & Export Canvases:**
   - 60 FPS audio-reactive rendering loops.

### Accessibility: Reduced Motion (`prefers-reduced-motion: reduce`)
- Implemented via `js/grid.js` and global `document.documentElement.dataset.motion` ('paused' or 'on').
- When `prefers-reduced-motion: reduce` is detected:
  - Grid intro completes immediately with 0 animation delay.
  - Looping headline displays static headline without typing delay.
  - `.type-caret` animation is disabled (`animation: none; opacity: 0;`).
  - Card previews render static reference frames rather than continuous animation loops.
  - Video exports and audio-reactive functionality remain completely intact and unaffected.

---

## 9. Identified Design Inconsistencies & Collisions

1. **Font Stack Multiplicity:**
   - The codebase loads four distinct font families: `Instrument Serif`, `Inter Tight`, `DM Sans`, and references `Playfair Display`.
   - `index.html` loads Google Fonts via `<link>` tags, while `css/site.css` defines `@font-face` rules for local WOFF2 files.
2. **Sharp vs. Curved Radii Clashes:**
   - Phase 1 & 2 hero section employs strict, sharp, brutalist geometry: 0px border radius on buttons (`.btn-solid`) and rigid square grid lines.
   - Phase 3 `.fx-features` overlay introduces pill buttons (`border-radius: 16px`), rounded cards (`border-radius: 18px`), and rounded steps (`border-radius: 24px`), creating a sharp visual conflict between the top and bottom of the page.
3. **Color Value Variations:**
   - White is defined alternately as `#ffffff`, `var(--snow)`, `var(--paper)`, and `rgb(255, 255, 255)`.
   - Grays are fragmented across `#121212`, `#1a1a1a`, `#232323`, `#2b2b2b`, `#3a3a3a`, `#6a6a6a`, `#777777`, `#7a7a76`, `#8e8e8a`, `#9a9a9a`, `#a6a6a6`, `#b9b9b9`, `#c4c4c4`, and `#f2f2f0`.
4. **Orphaned Legacy Styles:**
   - `style.css` contains over 400 lines of CSS for `#legacy-tool`, `.panel`, `#editSection`, `#overviewCanvas`, `.trim-handle`, and `#aspectRatioSection`. None of these DOM nodes currently exist in `index.html`.
