# Design Guidelines, Philosophy & Lessons Learned: Waveform

## 1. Important Mandatory Requirement for Future Redesign

> **CRITICAL ARCHITECTURAL NOTICE:**
> The ongoing development of Waveform is preparing for an **entirely new visual direction** based on an external reference website that will be selected and provided in a subsequent phase.
>
> Therefore:
> 1. **Do not treat the existing visual styling as the final design.**
> 2. **Do not invent or synthesize a new design system at this stage.**
> 3. **Preserve this document strictly as an objective record of existing design decisions, historical context, and technical lessons learned.**
> 4. The future design direction will be established independently after analyzing the reference website.

---

## 2. Existing Visual Philosophy & Aesthetic Direction

The current state of the Waveform interface represents a hybrid of two divergent design philosophies:

### A. The Editorial Brutalist Approach (Hero Section)
- **Mathematical Grid as Scaffold:** The hero section treats the page as an architectural blueprint. Grid lines are explicitly drawn across the viewport, and every visual element (wordmark, title, description, flowers, CTA button) occupies discrete coordinate cells (`--x`, `--y`, `--w`, `--h`).
- **High-Contrast Editorial Typography:** Pairing an elegant, classical serif (`Instrument Serif`) with a dense, bold grotesk sans (`Inter Tight`) evokes luxury print, high-fashion journals, or avant-garde design publications.
- **Dynamic Micro-Interactions:** The headline types out rhythmically like an old terminal or teletypewriter, accompanied by a blinking caret, giving a human, deliberate cadence to speech visualization.
- **Particle & Halftone Aesthetics:** Rather than standard vector graphics, imagery is represented as halftone dot clusters, reinforcing themes of analog signals, frequency sampling, and print production.

### B. The Linear Card Approach (Features Section)
- **Step-by-Step Flow:** Organized as a 3-step vertical wizard:
  - Step 1: Upload Your Voice
  - Step 2: Pick a Look
  - Step 3: Get Your Video
- **Tactile Card Controls:** Large tap targets, rounded container boundaries (`border-radius: 20px`), solid white borders on selection, and high-contrast checkmark badges.
- **Immediate Visual Confirmation:** Instant state transitions (e.g. drop zone transforming from dashed upload prompt to solid "Added and ready" confirmation).

---

## 3. Page-Level Layout Patterns & Conventions

### Structure
1. **Site Header (`<header class="site-header">`):**
   - Height: Fixed `68px` (`--header-h`).
   - Width: Matches the calculated grid width (`calc(var(--cols) * var(--s))`).
   - Alignment: Centered horizontally with `margin: 0 auto`.
   - Content: Single wordmark link (`.wordmark`) positioned flush left with `padding-left: 8px`.
2. **Hero Section (`<section class="hero">`):**
   - Background: Solid white (`var(--paper)`).
   - Container (`#hero-grid`): Dynamically sized matrix with subtle light gray border lines (`#b9b9b9`).
   - Elements: Absolutely positioned `.cell` divs positioned via custom CSS properties.
   - Canvas: Background `#hero-flowers` canvas rendering floating halftone particles behind text.
3. **Features Section (`<section class="features fx-features">`):**
   - Background: Solid black (`#000000`) with a subtle `65px x 65px` grid overlay.
   - Content: Three stacked vertical `.fx-step` panels.
   - Footer (`<footer class="site-footer">`): Displays creator credit and copyright links.

---

## 4. Interaction Patterns & Ergonomics

### A. Drag-and-Drop & File Selection
- **Zone Hover Feedback:** When dragging a file over `#dropZone`, the border transitions to solid white and background illuminates (`#1a1a1a`).
- **Clear Replacement Affordance:** Once a file is loaded, the drop zone changes to show the filename and reveals a dedicated "Replace file" button. The user does not need to refresh the page or manually reset the application to change audio files.
- **Dynamic ARIA Announcements:** `aria-label` dynamically updates between `"Upload audio file"` and `"Replace audio file"`.

### B. Style Selection
- **Immediate Selection Feedback:** Clicking a style card immediately toggles the active selection without requiring a secondary confirmation.
- **Card Preview Animation:** Each style card features a live miniaturized canvas preview demonstrating the style in motion.
- **Radio Input Synchronization:** Hidden radio inputs (`input[name="style-choice"]`) maintain accessible keyboard states while visual cards provide styling.
- **Conditional Sub-Options:** When the `flower` style is active, the flower variation selector (`#flower-options`) expands seamlessly; switching to `lines` or `orb` hides it.

### C. Keyboard Navigation & Accessibility Patterns
- **Full Arrow Key Support:**
  - Flower preview cards support 2D grid navigation: `ArrowRight`/`ArrowLeft` move horizontally, `ArrowUp`/`ArrowDown` move vertically across rows, and `Home`/`End` jump to the first and last flower.
  - Interactive option cards support `Enter` and `Space` activation.
- **Focus Management:**
  - Revealing or advancing sections programmatically moves focus to newly actionable elements (e.g., focusing the download button when rendering finishes).
  - High-visibility focus indicators: `:focus-visible` enforces `3px solid var(--focus)` with a 3px outline offset.
- **Screen Reader Live Regions:**
  - Async operations (decoding audio, rendering video) update live regions (`role="status"`, `aria-live="polite"`) and progress bars (`role="progressbar"`, `aria-valuenow`).

---

## 5. Design Inconsistencies & Pitfalls from Previous Redesigns

To avoid repeating previous mistakes in the upcoming redesign, the following failure modes must be understood:

### Mistake 1: The Rigid Coordinate Grid Trap
- **The Issue:** In Phase 2 & 3, the layout attempted to force all UI components (file uploads, style choices, canvases, and export buttons) into a rigid mathematical coordinate matrix (`--x`, `--y`, `--w`, `--h`).
- **Why It Failed:** Form elements and dynamic user feedback cannot be strictly constrained to rigid square cells. When translated text changed, screen aspect ratios varied, or mobile screens were used, content clipped or overflowed grid boundaries.
- **Lesson:** Grid systems should serve as visual alignment baselines or flexible column systems, not rigid coordinate boxes for complex interactive forms.

### Mistake 2: Fragmenting the Codebase into Dual Layers
- **The Issue:** The Phase 3 redesign introduced an entirely separate `.fx-` prefixed markup layer (`.fx-features`) over top of existing DOM structures, while keeping legacy logic in `script.js`.
- **Why It Failed:**
  - Over 400 lines of CSS in `style.css` became orphaned.
  - `script.js` was left querying DOM elements (`#editSection`, `#overviewCanvas`, `#card16x9`) that no longer existed in `index.html`, requiring defensive null checks throughout.
  - Automated Playwright tests expecting `#features-grid` or legacy IDs failed or became fragile.
- **Lesson:** Redesigns must cleanly replace or refactor underlying components rather than grafting wrapper layers over unmaintained legacy DOM structures.

### Mistake 3: Visual Collision Between Top and Bottom Sections
- **The Issue:** The top half of the page (Hero) is stark white with razor-sharp brutalist 0px radius corners and an editorial serif font. The bottom half (Features) is pitch black with 24px pill-shaped buttons, rounded cards, and a modern sans-serif font (`DM Sans`).
- **Why It Failed:** The website appears as two completely different products stitched together at the fold.
- **Lesson:** A cohesive visual identity requires consistent border radii, harmonious typography scales, and a unified color story across all sections.

### Mistake 4: Unthrottled 60 FPS WebGL Loops
- **The Issue:** The initial flower grid implementation launched five concurrent WebGL animation loops running indefinitely on five preview canvases from the moment the page loaded.
- **Why It Failed:** Generated over 24 seconds of Total Blocking Time (TBT), drained battery, and caused severe input lag during scrolling.
- **Lesson:** All canvas and WebGL preview loops must be lazily initialized or paused using `IntersectionObserver` when offscreen, and reduced-motion preferences must be strictly honored.

---

## 6. Checklists for Future Redesign Implementation

When the third redesign is executed, the following non-negotiable guidelines must be observed:

- [ ] **Preserve Engine Independence:** Keep the core visualizer engines (`drawBars`, `createWebGLRenderer`, `drawOrbFrame`) isolated from DOM layout code.
- [ ] **Unified Type Hierarchy:** Restrict typography to at most two font families (e.g., one display font, one UI font) with unified scale tokens.
- [ ] **Consistent Corner Radii:** Choose a single radii philosophy (either sharp architectural corners or consistent soft radii) and apply it universally.
- [ ] **Single Source of Truth for Styles:** Consolidate styles into a single cohesive stylesheet architecture; do not maintain contradictory legacy stylesheets.
- [ ] **Zero Layout Shift (CLS = 0):** Calculate grid and responsive dimensions synchronously or via standard CSS Flexbox/Grid to prevent layout jump on page load.
- [ ] **Uncompromised Accessibility:** Retain all keyboard shortcuts (`Ctrl+Z`, `Esc`, Arrow keys), focus traps, ARIA roles, and high-contrast focus rings.
