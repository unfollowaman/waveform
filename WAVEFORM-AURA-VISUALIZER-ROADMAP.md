# Waveform — Aura Visualizer Implementation Roadmap

**Target Style:** Aura — Luminous Liquid Energy (`data-style="aura"`)  
**Primary Visual Reference:** Attached `720×1280` 30 FPS luminous plasma + energy ring video  
**Scope Constraint:** Additive integration only — preserve 100% of Waveform's handmade cotton-rag paper aesthetic, layout system, and existing `Lines`, `Flower`, and `Orb` visualizers.

---

## 1. Reference Video Visual & Motion Analysis

Inspecting the complete 30-second video reveals three distinct yet cohesive visual idioms linked by a unified plasma color/lighting grammar (without any of the video's promotional text cards or full-screen blurred title transitions):

1. **Section A — Soft 4-Pointed Luminous Star:**
   - Rounded four-pointed silhouette with smooth concave valleys between the points.
   - Deep indigo/violet core contrasted against a fiery red-orange upper boundary, bright core surges (warm white → yellow → golden orange), and diffused blue-purple outer bloom.
2. **Section B — Morphing Liquid Plasma Orb:**
   - Continuous organic morphing across rounded diamonds, spheres, soft cushions, and multi-lobed flowing blobs.
   - Flowing internal gradient transitions between white-gold core highlights, fiery coral-red rim illumination, and deep violet/electric-blue edges, enclosed by a multi-layered glowing perimeter (tight rim + soft halo + wide atmospheric aura).
3. **Section C — Neon Energy Ring:**
   - Ultra-thin prismatic circular arc / closed ring splitting cleanly between warm coral-orange-white and electric blue-violet around the circumference, leaving dark negative space inside with subtle ambient bloom and gentle angular rotation.

---

## 2. Architecture Audit Findings

- **Style Selection & Lazy Loading (`index.html`, `js/features.js`, `css/site.css`):**
  - Styles use semantic `<label class="style-card" data-style="...">` radio cards inside `#style-cards.style-grid` (`paper-inset` frames + `paper-torn-hydrated` edges + dark `4:3` stage window).
  - Unselected cards display `.style-thumb-canvas`; active cards reveal `.stage-layer` (`#previewCanvas`, `#flowerStageCanvas`, `#orb-preview`).
  - Heavy modules (`flower.js`, `js/orb.js`) are lazy-loaded on pointer hover or style selection via `ensureLazyScript()`.
- **Audio Pipeline (`script.js`, `js/hero-player.js`, `js/orb.js`):**
  - `window.workingAudioBuffer` holds the active `AudioBuffer` once decoded (`audioloaded` event fires).
  - `js/hero-player.js` owns the live `AudioContext`, `BufferSource`, and `AnalyserNode` for interactive preview playback (note: `script.js` legacy `window.isPreviewPlaying` vars were unpopulated; exposing a lightweight read-only snapshot getter on `js/hero-player.js` enables clean zero-duplicate-`AudioContext` real-time sync).
  - MP4 export uses `WebCodecs` (`VideoEncoder` + `AudioEncoder`) and dynamic `import('../mp4-muxer.js')` (as in `script.js` and `js/orb-export.js`).
- **Build System (`scripts/build.js`):**
  - Uses `esbuild` to generate `*.min.js` files and inline minified CSS into `index.html`.

---

## 3. Phased Execution Plan

### Phase 1 — Shared Playback Hook & Build Manifest Prep
- Add a minimal read-only `window.getWaveformPlaybackState()` helper inside `js/hero-player.js` (exposing `isPlaying`, `currentTime`, `duration`, `analyserNode`, `hasBuffer`) plus lightweight `playbackstatechange` custom event when playing/pausing/seeking — zero impact on existing visualizers.
- Register `js/aura.js` → `js/aura.min.js` in `scripts/build.js`.

### Phase 2 — Audio-Reactive Signal Engine (`js/aura.js`)
- Implement offline 60 FPS Radix-2 FFT + RMS analyzer (`analyzeAuraAudio(audioBuffer)`) with `WeakMap` caching and idle yielding:
  - **RMS / Overall Energy:** Overall scale breathing, core illumination, glow radius & brightness.
  - **Bass (`20–250 Hz`):** Primary radial expansion, 4-pointed star/diamond/lobe extrusion, energetic pulses.
  - **Low-Mid (`250–650 Hz`):** Secondary liquid undulation and asymmetrical harmonic lobes.
  - **Mid (`650–2500 Hz`):** Swirling internal gradient migration and warm-core vs. cool-indigo chromatic shifts.
  - **High (`2500–9000 Hz`):** Crisp rim shimmer, fine highlights, energy ring arc sweep & prominence.
- Apply asymmetrical attack/release smoothing, dynamic normalization, and gentle quiet-audio noise floor so loud music, conversational speech, quiet audio, and paused states all behave smoothly without jitter or abrupt freezes.

### Phase 3 — WebGL Fragment Shader Engine: Organic Contours, Plasma Lighting & Energy Ring (`js/aura.js`)
- Build a high-efficiency WebGL shader pipeline (with Canvas 2D fallback) implementing:
  - Multi-harmonic continuous closed SDF contour morphing smoothly through star, rounded diamond, plasma orb, multi-lobed clover, and organic blob states.
  - Multi-stop swirling internal illumination (fiery red, coral, burnt orange, golden yellow, warm luminous white ↔ deep indigo, violet, electric blue).
  - Analytical Fresnel rim ridge + 4-tier controlled outer glow layers (tight rim, soft rim halo, diffused atmospheric bloom, secondary blue-purple aura).
  - Integrated Neon Energy Ring / sweeping arc layer driven smoothly by high-frequency activity and energy balance (emerging during delicate/airy passages or framing the energy core cleanly without hard cuts or promotional text).

### Phase 4 — Style Selector, Animated Thumbnail, Stage Preview & Export Integration
- Update `index.html`, `css/site.css`, `js/features.js`, and `script.js`:
  - Add 4th `Aura` style card (`Lines`, `Flower`, `Orb`, `Aura`) using existing `paper-inset` card anatomy (`4×1` grid on desktop, crisp `2×2` grid on mobile).
  - Render a real animated miniature on Aura's `.style-thumb-canvas` (reacting to loaded audio when available, gentle organic motion when idle, paused cleanly under `prefers-reduced-motion`).
  - Wire `#aura-preview` full stage preview with smooth pause-to-idle settling and visibility/intersection pausing.
  - Wire `#renderAuraBtn` and `renderAuraFormat` producing `aura-1x1.mp4` (`1080×1080`, 60 FPS, H.264 + AAC/Opus audio via `WebCodecs` + `mp4-muxer.js`, validated with `checkBlobDuration`).

### Phase 5 — Multi-Audio Validation, Visual Verification & Final Reporting
- Rebuild assets (`npm run build`), verify `compile_applet` & `lint_applet`.
- Test in headless Chromium with Playwright across:
  1. Bass-heavy music track
  2. Speech / voice recording
  3. Quiet low-amplitude track
  4. Play / Pause / Seek transitions
  5. Full MP4 video export & audio duration sync check
- Compare live & exported frames visually against reference video styling, verify existing `Lines`, `Flower`, `Orb` regress zero, remove temporary scratch artifacts, and publish `WAVEFORM-AURA-VISUALIZER-REPORT.md`.
