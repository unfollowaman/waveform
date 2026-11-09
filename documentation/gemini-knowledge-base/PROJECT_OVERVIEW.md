# Project Overview: Waveform (Voice-to-Video Web Platform)

## 1. Project Purpose and Vision

**Waveform** is a client-side web application designed to turn spoken voice recordings, voice memos, and audio tracks into engaging, audio-reactive visualizer videos directly in the browser.

The core philosophy of the application is **zero-backend privacy and instant generation**:
- **Privacy First:** Audio processing, analysis, animation, and video rendering happen entirely locally on the client device using Web Audio API, Canvas 2D / WebGL, and WebCodecs. The user's audio never leaves their browser or gets uploaded to an external server.
- **Frictionless Creation:** No user accounts, logins, subscriptions, or server queues are required. Users drop an audio file, choose a visual style, preview the reactivity in real-time, and download an exported video file (.mp4 or .webm).
- **Audio Expressiveness:** The visualizers respond dynamically to the frequency, pitch, and amplitude of speech. Louder or more intense vocal delivery triggers larger geometric displacement and bloom, while softer or quiet pauses yield gentle, subtle resting motions.

---

## 2. Target Audience and Problem Solved

### Target Audience
1. **Podcasters & Creators:** Looking to generate promotional snippets (audiograms) for social platforms (TikTok, Instagram Reels, YouTube Shorts, X/Twitter) from recorded audio snippets.
2. **Musicians & Voice Actors:** Wanting a rapid, lightweight way to showcase vocal tracks, hooks, or voiceover samples with visual motion without firing up complex video editing suites like After Effects or Premiere Pro.
3. **Everyday Communicators:** Users wanting to share WhatsApp, iMessage, or Telegram voice notes visually on visual-first social networks.

### Problem Solved
Traditional audiogram generators and video creation platforms require server-side rendering, costly monthly subscriptions, watermarking on free tiers, and slow cloud processing queues. Furthermore, uploading private voice notes to third-party cloud servers poses privacy risks. Waveform eliminates all server costs, queues, and privacy concerns by rendering high-definition video directly on the user's GPU and CPU using modern web standards.

---

## 3. Core Concept & Visualizer Variations

Waveform offers three distinct audio-reactive visualization styles, allowing the same voice note to be transformed into different aesthetic presentations:

| Style Key | Display Name | Underlying Technology | Visual Description | Export Format |
| :--- | :--- | :--- | :--- | :--- |
| **`lines`** | **Lines (Bars)** | Canvas 2D (`script.js`) | 48 symmetric vertical rounded audio bars expanding dynamically from a horizontal centerline. The amplitude and height of each bar correspond to specific frequency bands and speech intensity, rendered over a solid black background. | MP4 (H.264 / AVC + AAC or Opus) via `mp4-muxer.js` |
| **`flower`** | **Flower (Halftone)** | WebGL Fragment Shader (`flower.js`) / Canvas2D Halftone (`js/halftone.js`) | Organic halftone dot patterns representing floral species (Rose, Hibiscus, Blue Cosmos, Sunflower, White Daisy). The dots scale and distort radially in response to overall RMS volume and audio frequency. | WebM (VP9 + Opus) via `webm-muxer.js` |
| **`orb`** | **Orb (Glow)** | Canvas 2D Perspective 3D (`orb.js` / `js/orb.js`) | A 3D Fibonacci sphere composed of points projected with 3D-to-2D perspective math. The sphere rotates continuously, pulsating in radius with speech volume, and displaces individual points across bass, mid, and treble frequency bands with glowing trail effects. | Silent MP4 (H.264 / AVC) via `mp4-muxer.js` |

---

## 4. Key User Journeys

The primary end-to-end user journey consists of three streamlined steps:

```
[1. Upload Voice] ---> [2. Pick a Look] ---> [3. Get Your Video]
      |                       |                       |
Select MP3/WAV/M4A       Choose Style:           Preview Reactivity
Validate (< 50MB)        - Lines (Bars)          Click "Render and Download"
Decode Audio Buffer      - Flower (5 variants)   WebCodecs Frame Rendering
Mix Down to Mono         - Orb (3D Sphere)       Download MP4 / WebM File
```

1. **Step 1: Upload Your Voice**
   - User drags and drops an audio file onto the drop zone, or clicks to trigger the native file picker.
   - The file is validated (supported formats: MP3, WAV, M4A, AAC, FLAC, OGG, WEBA; max size: 50MB).
   - The file is read via `FileReader` as an `ArrayBuffer` and decoded asynchronously via `AudioContext.decodeAudioData()`.
   - The UI transitions the drop zone to show the loaded file name, an "Added and ready" badge, and a "Replace file" trigger.
   - An `audioloaded` custom event is broadcast globally to synchronize all visualizer engines.

2. **Step 2: Pick a Look**
   - User selects one of the three style cards (`lines`, `flower`, or `orb`).
   - Selecting a style highlights the card with a checkmark badge, updates radio button state, and displays style-specific options (e.g. the 5-flower thumbnail selector if `flower` is chosen).
   - Interactive preview loops update in real-time, showing the visualizer animating in its idle or audio-reactive state.

3. **Step 3: Get Your Video**
   - User initiates rendering by clicking the "Render and download" button.
   - The active visualizer analyzes the audio buffer (calculating RMS envelope, zero-crossing frequencies, or FFT spectrum bins).
   - A deterministic frame-by-frame rendering loop drives WebCodecs `VideoEncoder` (and `AudioEncoder` where supported) alongside an in-browser muxer (`mp4-muxer.js` or `webm-muxer.js`).
   - A real-time progress bar shows rendering completion from 0% to 100%.
   - Upon completion, the progress bar hides, and a direct download link is revealed and focused, allowing the user to save the video locally.

---

## 5. Product Terminology

- **Working Audio Buffer (`window.workingAudioBuffer`):** The primary `AudioBuffer` instance passed to preview loops and export encoders. Represents the active audio track.
- **Decoded Audio Buffer (`decodedAudioBuffer`):** The raw, unedited `AudioBuffer` produced directly by `AudioContext.decodeAudioData()`.
- **Keep Ranges (`keepRanges`):** An array of `{ start: number, end: number }` time slices defining the un-trimmed portions of audio in the legacy editor.
- **Mix Down to Mono (`mixDownToMono`):** A performance utility that blends multi-channel stereo or surround PCM data into a single `Float32Array` mono channel using a `WeakMap` cache (`monoCache`).
- **WebCodecs:** Modern browser API (`VideoEncoder`, `AudioEncoder`, `VideoFrame`) providing hardware-accelerated, frame-accurate video encoding without server-side FFmpeg.
- **Muxer (`mp4-muxer.js` / `webm-muxer.js`):** Lightweight client-side libraries that package raw encoded H.264/VP9 video chunks and AAC/Opus audio chunks into standard `.mp4` and `.webm` container files.
- **Grid Engine (`js/grid.js`):** A custom viewport-driven dynamic CSS variable layout system calculating cell size `--s`, column counts `--cols`, and row counts `--rows` to form a geometric layout matrix.
- **Halftone Dot Matrix (`js/halftone.js`):** Particle construction utility that samples raster image textures and renders them as variable-radius geometric dots using `Path2D`.
- **Fibonacci Sphere:** A mathematical distribution algorithm that spaces vertices evenly on a 3D sphere surface using the golden ratio spiral, forming the geometry of the Orb visualizer.

---

## 6. Development History and Redesign Attempts

Understanding the repository's history is essential for evaluating current code artifacts, duplicate files, and architectural inconsistencies:

### Iteration 1: The Original Implementation (Feature-Rich, Utility Design)
- **Focus:** Functionality over visual identity.
- **UI Structure:** Single-column layout with dark gray panels (`#121212`, `#232323` borders, styled in `style.css`).
- **Features Included:**
  - Drag-and-drop zone (`#dropZone`).
  - File information readout (file name, duration, 150-second duration warning).
  - Audio waveform editing section (`#editSection`): interactive 200-bar overview canvas (`#overviewCanvas`), draggable dual trim handles (`#leftTrimHandle`, `#rightTrimHandle`), click-and-drag range selection (`#selectionHighlight`), cut selected range (`#cutSelectedBtn`), undo history stack with keyboard shortcuts (`#undoBtn`, `Ctrl+Z`), and full reset (`#resetBtn`).
  - Audio playback preview toggle (`#playPreviewBtn`) with moving playhead readout.
  - Aspect ratio selection cards (`#aspectRatioSection`, `#card16x9`, `#card9x16`).
  - Export progress bar, percentage readout, live status announcements, and download container.
- **Status:** Fully functional, highly optimized, and thoroughly tested, but possessed a plain, generic utility appearance.

### Iteration 2: The Grid Redesign Attempt (Aesthetic Overhaul & Structural Regressions)
- **Focus:** Introducing a radical editorial and brutalist aesthetic centered around a mathematical grid matrix.
- **Design Concepts Introduced:**
  - Dynamic viewport grid (`js/grid.js`) computing `--s`, `--cols`, `--rows`, and `--gutter`.
  - Editorial typography: `Instrument Serif` (display serif) paired with `Inter Tight` (condensed sans).
  - Animated hero section with line-drawing intro (`js/grid-intro.js`), looping typed headline ("Voices in my head. Needs to be articulated.", `js/hero-type.js`), and floating halftone flowers (`js/hero-flowers.js`).
  - Features section (`#features-grid` in `js/features.js`) attempting to map upload, style cards, preview canvas, and render buttons into rigid grid cells using CSS coordinates (`--x`, `--y`, `--w`, `--h`).
- **The Problem / Regressions:**
  - The rigid grid layout forced fixed aspect ratios on containers, breaking flexible forms and mobile usability.
  - The feature section rewrite removed or hid the audio trimming editor (`#editSection`), duration readouts, aspect ratio toggles, and playback controls from `index.html`.
  - Several automated tests expecting the original DOM elements broke or had to be bypassed.
  - Fragile JavaScript bindings and DOM element query dependencies were created between `js/features.js`, `script.js`, `flower.js`, and `orb.js`.

### Iteration 3: The Intermediate Fix (`fx-features` Overlay & Glue Layer)
- **Focus:** Quick recovery to restore end-to-end functionality within the redesigned shell.
- **Modifications Made:**
  - Replaced `#features-grid` in `index.html` with a linear 3-step vertical section (`.features.fx-features`) containing Steps 1, 2, and 3.
  - Added a "glue" script (`setupFeaturesGlue` in `script.js`, lines 1861–1983) that bridges native radio inputs (`input[name="style-choice"]`) with visual style cards and synchronizes `audioloaded` / `stylechange` custom events.
  - Preserved legacy functions and variables in `script.js` with defensive null checks (`if (editSection) ...`, `if (overviewCanvas) ...`) so scripts do not crash in the absence of legacy DOM elements.
  - Result: The application functions, but the codebase contains significant dead code, duplicated logic (e.g., `orb.js` vs `js/orb.js` and `js/orb-export.js`), orphaned styles in `style.css`, and a fragmented UI that combines parts of three different visual iterations.

---

## 7. Current Redesign Objective (Iteration 4)

We are now preparing for a **comprehensive third redesign attempt**.

**Core Mandates for the Redesign:**
1. **Preserve and Restore Core Functionality:**
   - Maintain client-side audio decoding, analysis, and WebCodecs export for all three styles (Lines, Flower, Orb).
   - Re-integrate or cleanly architect audio trimming, waveform inspection, aspect ratio options (16:9, 9:16, 1:1), and audio preview playback.
2. **Establish an Entirely New Visual Direction:**
   - The upcoming visual direction will be modeled after a separate reference website (which has not yet been selected).
   - Neither the original utilitarian design nor the rigid grid/halftone redesign represents the target aesthetic.
   - The existing design must be documented as technical and historical reference, not as the template for future work.
3. **Clean Architectural Separation:**
   - Decouple audio analysis and video export engines from UI DOM manipulation.
   - Eliminate duplicated files (`orb.js` vs `js/orb.js`).
   - Clean up CSS namespace collisions between `style.css` and `css/site.css`.

---

## 8. Important Project Constraints

1. **Client-Side Only (No Server-Side Processing):**
   - The platform is deployed as a static site (GitHub Pages compatible).
   - There is no Node.js backend, Python server, database, or cloud storage.
   - All processing relies on standard Web APIs (`AudioContext`, `OfflineAudioContext`, `VideoEncoder`, `AudioEncoder`, `VideoFrame`, `CanvasRenderingContext2D`, `WebGLRenderingContext`).
2. **Browser Compatibility & Fallbacks:**
   - WebCodecs video encoding requires modern Chromium-based browsers (Google Chrome, Microsoft Edge, Opera, Brave).
   - Non-supporting browsers (such as Firefox or Safari without WebCodecs experimental flags) must display informative, graceful fallback notices (`export-unsupported-msg`).
3. **Performance & Frame Budget:**
   - Preview animations and interactive scrubbing must maintain 60 FPS without memory leaks or garbage collection stutter.
   - Video export must manage backpressure (`videoEncoder.encodeQueueSize`) and yield to the main thread via `requestIdleCallback` / `setTimeout` to prevent browser tab crashes during long exports.
4. **Zero External Runtime Dependencies:**
   - No heavyweight frontend frameworks (no React, Vue, Angular, or Svelte).
   - No external CDNs or external font dependencies at runtime; font files (WOFF2) and images (WebP) are self-hosted in `assets/`.
   - Vanilla ES6+ JavaScript modules.
