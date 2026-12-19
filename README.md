<div align="center">

<br />

<img src="assets/readme/hero-desktop.png" alt="Waveform — Turn a voice note into a moving video" width="900" />

<br />
<br />

# Waveform

### *Turn a voice note into a moving video.*

A tactile, print-inspired voice visualizer designed to feel like warm handmade stationery — with living micro-interactions in every corner and zero audio ever leaving your device.

<br />

<a href="https://github.com/unfollowaman/visualiser">
  <img src="https://img.shields.io/badge/aesthetic-handmade%20paper%20%26%20ink-6d5844?style=flat-square&labelColor=ebe1d8" alt="Aesthetic: Handmade paper & ink" />
</a>
<img src="https://img.shields.io/badge/type-Instrument%20Serif%20%2B%20DM%20Sans-211f1d?style=flat-square&labelColor=f0bd4d" alt="Typography" />
<img src="https://img.shields.io/badge/processing-100%25%20in--browser-584534?style=flat-square&labelColor=ebe1d8" alt="100% in-browser" />
<img src="https://img.shields.io/badge/export-Web%20Worker%20%2B%20VideoEncoder-9a661a?style=flat-square&labelColor=ebe1d8" alt="Web Worker + VideoEncoder" />

<br />

</div>

---

## Look & Feel — *Alive on First Frame*

Most audio tools look like dark, cold studio dashboards. **Waveform** leans the opposite way: warm cotton-rag paper, torn deckle edges, a taped vintage studio microphone, a clipped brass paperclip, and quiet motion that rewards you for pausing on the page.

<p align="center">
  <img src="assets/readme/hero-motion.gif" alt="Live hero card showing rotating flower emblem, slow feathered highlighter wipe under moving video, breathing waveform bars, and diagonal sheen across the play button" width="840" />
</p>

<p align="center">
  <sub><i>Full 8.4s seamless loop of the hero card in its resting state — no interaction required.</i></sub>
</p>

---

## The Micro-Interaction Craft

Every animation is calm, intentional, GPU-composited, and automatically disabled under `prefers-reduced-motion: reduce`. Nothing flashes. Nothing begs for attention.

| Detail | Motion Capture | Art Direction & Timing |
| :--- | :---: | :--- |
| **Highlighter Wipe**<br /><sub>Yellow brush stroke beneath *moving video.*</sub> | *Visible in hero loop above* | Hand-drawn pace: **2.2s** wipe-in with a soft, feathered blur edge → **3.0s** resting hold → **2.2s** wipe-out → **1.0s** quiet pause (**8.4s** loop). |
| **Card Emblem Spin**<br /><sub>6-petal mark inside the hero sheet</sub> | *Visible in hero loop above* | Slow, steady clockwise rotation at **16s** per full turn around its exact center. Top header mark stays still for calm visual anchoring. |
| **Play Button Sheen**<br /><sub>Hero audio preview transport</sub> | <img src="assets/readme/play-shine.gif" alt="Diagonal shine gliding across the bronze play button next to breathing waveform bars" width="420" /> | Glossy warm-ivory sweep gliding diagonally from **bottom-left → top-right** in **1.1s**, repeating every **3.0s**, beside **37** gently breathing waveform bars. |
| **Footer Handle Gleam**<br /><sub>`@unfollowaman` credit label</sub> | <img src="assets/readme/footer-shimmer.gif" alt="Warm brushed-gold shine sweeping across @unfollowaman" width="320" /> | Matched **1.1s / 3.0s** diagonal sheen clipped strictly to the italic serif handle in brushed gold so every character remains crisp on cream paper. |
| **Guided Empty-State Flow**<br /><sub>Tapping *Create video* before adding audio</sub> | <img src="assets/readme/scroll-wriggle.gif" alt="Smooth scroll up to center Add audio card followed by only the small paper upload button wriggling" width="420" /> | No red borders. No popups. Smoothly scrolls **Add audio** to the exact vertical center, waits for scrolling to finish, then gives **only** the small paper upload badge a gentle wriggle. |

---

## Design System & Material Palette

Built on real print cues rather than flat shadows and neon gradients.

### Color & Surface Tokens

| Swatch | Role | Hex | Notes |
| :---: | :--- | :--- | :--- |
| ![#ebe1d8](https://placehold.co/18x18/ebe1d8/ebe1d8.png) | Desk / Page Backdrop | `#ebe1d8` | Warm linen paper canvas with subtle organic fibers |
| ![#f9f4ee](https://placehold.co/18x18/f9f4ee/f9f4ee.png) | Deckle Sheet Surface | `#f9f4ee` | Torn-edge cards and nested preview trays |
| ![#211f1d](https://placehold.co/18x18/211f1d/211f1d.png) | Primary Ink | `#211f1d` | Deep charcoal-espresso serif & UI copy |
| ![#5e544c](https://placehold.co/18x18/5e544c/5e544c.png) | Muted Ink | `#5e544c` | Captions, metadata, helper notes |
| ![#6d5844](https://placehold.co/18x18/6d5844/6d5844.png) | Espresso Action | `#6d5844 → #584534` | Tactile primary CTA with soft top specular highlight |
| ![#f0bd4d](https://placehold.co/18x18/f0bd4d/f0bd4d.png) | Highlighter Mustard | `#f0bd4d / #e4a838` | Hand-painted brush underline & active selection ring |
| ![#9a661a](https://placehold.co/18x18/9a661a/9a661a.png) | Aged Bronze | `#9a661a` | Focus rings, accent ticks, and warm metallic shine |

### Typography

- **Display / Editorial:** `Instrument Serif` (regular & italic) — self-hosted WOFF2 for crisp headlines, visualizer titles, and footer signature.
- **Interface / Body:** `DM Sans` (variable 400–700) — balanced, legible controls, timestamps (`tabular-nums`), and form guidance.

---

## Four Living Visualizers

Inside the warm paper frame sits a stark `#000000` stage — letting light, rhythm, and halftone texture take center stage.

<p align="center">
  <img src="assets/readme/styles-live.gif" alt="Switching live between Lines, Flower, Orb, and Aura visualizers" width="760" />
</p>

<p align="center">
  <img src="assets/readme/styles-showcase.png" alt="Choose a style sheet with Flower selected revealing Rose, Hibiscus, Blue Cosmos, Sunflower, and White Daisy" width="760" />
</p>

- **Lines** — Crisp minimal symmetrical frequency bars with clean audio reactivity.
- **Flower** — Halftone botanical blooms crafted from **Rose**, **Hibiscus**, **Blue Cosmos**, **Sunflower**, and **White Daisy**.
- **Orb** — 3D Fibonacci-sphere dot cluster that pulses and breathes with amplitude.
- **Aura** — Smooth, luminous organic blob with layered harmonic color bloom.

---

## Desktop & Mobile Craft

Every card reflows effortlessly from wide editorial monitors down to compact `320px–390px` phones — preserving deckle edges, balanced typography, and a collision-free hero waveform player.

<table>
  <tr>
    <td width="64%" valign="top" align="center">
      <img src="assets/readme/full-page-desktop.png" alt="Full-page desktop layout of Waveform" width="100%" />
      <br /><sub><b>Full Desktop Stack</b> — Header → Hero → Add audio → Choose a style → Export video → Footer</sub>
    </td>
    <td width="36%" valign="top" align="center">
      <img src="assets/readme/mobile-hero.png" alt="Mobile hero card layout at 390px width" width="100%" />
      <br /><sub><b>Mobile (390px)</b> — Stacked taped mic, crisp italic underline, zero-overlap waveform transport</sub>
    </td>
  </tr>
</table>

---

## What It Does (The Utility Beneath the Craft)

<p align="center">
  <img src="assets/readme/export-sheet.png" alt="Export video card with warm espresso Create video button" width="760" />
</p>

Beneath the tactile aesthetic is a fast, private, zero-backend video generator:

1. **Add audio** — Drop or browse an `MP3`, `M4A`, or `WAV` file (up to 50 MB). Your audio is decoded locally and **never uploaded anywhere**.
2. **Choose a style** — Pick **Lines**, **Flower** (5 botanical patterns), **Orb**, or **Aura**. Preview your track directly from the hero player bar.
3. **Export video** — Renders and muxes off the main thread using a dedicated **`OffscreenCanvas` + `VideoEncoder` Web Worker** (with automatic main-thread fallback) so the UI stays silky responsive while your video exports to downloadable **MP4 / WebM**.
   - While rendering, a subtle **Star it on GitHub** action appears directly beneath the progress bar — and swaps into a warm thank-you note once you return.

---

## Quick Start

```bash
# Install dependencies
npm install

# Build minified JS bundles and inline optimized CSS into index.html
npm run build

# Start local server (http://localhost:3000)
npm start

# Verify build output & syntax
npm run lint
```

### Project Layout

```text
├── index.html            # Main editorial sheet layout (with inlined minified CSS)
├── css/site.css          # Design tokens, typography, paper layout & all micro-interactions
├── js/
│   ├── hero-player.js    # Hero transport, ambient idle bars & Web Audio playback
│   ├── export-worker.js  # Off-main-thread OffscreenCanvas + VideoEncoder export pipeline
│   ├── export-utils.js   # Shared encoding/muxing utilities
│   ├── halftone.js       # Halftone botanical particle engine
│   ├── paper-material.js # Procedural handmade paper edge & fiber texture system
│   ├── orb.js            # 3D Fibonacci sphere visualizer
│   ├── aura.js           # Luminous organic Aura visualizer
│   └── features.js       # Style switcher & live preview orchestration
├── script.js             # Upload flow, Lines engine, guided scroll-to-upload & star state
├── flower.js             # Flower visualizer & 5 botanical pattern picker
├── scripts/build.js      # esbuild minifier & CSS inliner
└── assets/readme/        # High-DPI screenshots & seamless GIF motion captures
```

---

## Accessibility & Performance Notes

- **Reduced Motion:** Global `@media (prefers-reduced-motion: reduce)` pauses every ambient loop (flower rotation, highlighter wipe, play sheen, waveform pulse, upload wriggle, footer gleam) while preserving full legibility and layout.
- **Keyboard & Screen Readers:** Semantic landmarks, skip link, clear focus rings (`#9a661a`), `aria-disabled` pre-upload button guidance so taps work seamlessly across mouse, touch, and keyboard.
- **Zero-Lag Exports:** Off-main-thread rendering keeps progress updates smooth across all four visualizers while preserving full output fidelity.

---

<div align="center">

<br />

*Crafted with paper texture, serif ink, and quiet obsession by **[@unfollowaman](https://github.com/unfollowaman/visualiser)**.*

<br />

</div>
