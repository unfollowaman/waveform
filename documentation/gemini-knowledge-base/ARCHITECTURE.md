# Technical Architecture Specification: Waveform

This document provides a comprehensive, source-code-grounded technical architecture reference for the Waveform web application. It maps subsystems, data flows, audio signal analysis pipelines, video rendering engines, and identified architectural debt.

---

## 1. System Architecture Overview

Waveform is a client-side Single Page Application (SPA) with zero server-side processing dependencies. All operations—including audio decoding, PCM analysis, WebGL/Canvas rendering, video encoding, and container muxing—run inside the browser sandbox.

```mermaid
flowchart TD
    subgraph Browser Client
        UserAudio[Audio File Input\nMP3, WAV, M4A] --> FileReader[FileReader API]
        FileReader --> AudioContext[Web Audio API\nAudioContext.decodeAudioData]
        AudioContext --> MonoMix[mixDownToMono\nFloat32Array]

        MonoMix --> StyleRouter{Active Visualizer Style}

        %% Style 1: Lines
        StyleRouter -->|Lines Style| LinesEngine[Lines Engine\nscript.js]
        LinesEngine --> LinesAnalysis[analyzeAudio\n48-Bin RMS + Temporal Smoothing]
        LinesAnalysis --> Canvas2DLines[Canvas 2D Renderer\n1280x720 / 720x1280]
        Canvas2DLines --> WebCodecsAVC[WebCodecs VideoEncoder\nH.264 / AVC]
        AudioContext --> WebCodecsAAC[WebCodecs AudioEncoder\nAAC / Opus]
        WebCodecsAVC --> MP4Mux[mp4-muxer.js]
        WebCodecsAAC --> MP4Mux
        MP4Mux --> MP4Download[Exported MP4 Video]

        %% Style 2: Flower
        StyleRouter -->|Flower Style| FlowerEngine[Flower Engine\nflower.js]
        FlowerEngine --> FlowerAnalysis[extractAudioMetrics\nRMS Amplitude + Zero-Crossing Freq]
        FlowerAnalysis --> WebGLFlower[WebGL Fragment Shader\n1080x1080 WebP Texture]
        WebGLFlower --> WebCodecsVP9[WebCodecs VideoEncoder\nVP9 (vp09.00.10.08)]
        AudioContext --> WebCodecsOpus[WebCodecs AudioEncoder\nOpus (A_OPUS)]
        WebCodecsVP9 --> WebMMux[webm-muxer.js]
        WebCodecsOpus --> WebMMux
        WebMMux --> WebMDownload[Exported WebM Video]

        %% Style 3: Orb
        StyleRouter -->|Orb Style| OrbEngine[Orb Engine\norb.js / js/orb.js]
        OrbEngine --> OrbAnalysis[extractOrbAudioMetrics\n2048-pt FFT Radix-2 + Bands]
        OrbAnalysis --> Canvas2DOrb[Canvas 2D Perspective Projection\nFibonacci Sphere 1080x1080]
        Canvas2DOrb --> WebCodecsOrb[WebCodecs VideoEncoder\nH.264 / AVC]
        WebCodecsOrb --> MP4MuxOrb[mp4-muxer.js\nSilent Video]
        MP4MuxOrb --> OrbDownload[Exported Silent MP4 Video]
    end
```

---

## 2. Repository Structure & File Map

```
/
├── index.html                   # Primary application entry point HTML
├── style.css                    # Legacy utilitarian dark mode stylesheet
├── css/
│   └── site.css                 # Redesign stylesheet (fonts, grid engine, hero, fx-features)
├── js/
│   ├── grid.js                  # Viewport layout engine & CSS custom property calculator
│   ├── grid-intro.js            # Initial hero grid line-drawing animation controller
│   ├── hero-type.js             # Looping headline typing sequence & caret controller
│   ├── hero-flowers.js          # Hero canvas halftone flower background particle loop
│   ├── halftone.js              # Core halftone dot construction & Path2D drawing engine
│   ├── features.js              # Grid features section layout, style toggles & card previews
│   ├── orb.js                   # Orb 3D Fibonacci sphere engine (preview & analysis)
│   └── orb-export.js            # Orb WebCodecs MP4 video export pipeline
├── script.js                    # Core application script (upload, Lines engine, legacy editor)
├── flower.js                    # Flower WebGL visualizer engine & WebM export pipeline
├── orb.js                       # Standalone copy of Orb engine (root directory)
├── mp4-muxer.js                 # MP4 container muxer library (ArrayBufferTarget, in-memory)
├── webm-muxer.js                # WebM container muxer library (ArrayBufferTarget)
├── webm-muxer.mjs               # ES module variant of WebM muxer
├── assets/
│   ├── fonts/                   # Self-hosted WOFF2 font files
│   │   ├── instrument-serif-v5-latin-regular.woff2
│   │   ├── instrument-serif-v5-latin-italic.woff2
│   │   ├── inter-tight-v9-latin-700.woff2
│   │   └── inter-tight-v9-latin-800.woff2
│   └── flowers/                 # Halftone flower source assets (WebP optimized + PNG originals)
│       ├── rose.webp / rose.png
│       ├── Hibiscus.webp / Hibiscus.png
│       ├── blue-cosmos.webp / blue-cosmos.png
│       ├── sunflower.webp / sunflower.png
│       └── white daisy.webp / white daisy.png
├── favicons/                    # Application web manifests, touch icons, and SVGs
├── screenshots/before/          # Baseline regression screenshots for visual regression tests
├── tests/                       # Automated Playwright test suite (39 spec files, 176 tests)
├── package.json                 # Project configuration and test runner scripts
├── playwright.config.js         # Playwright test harness configuration
└── PERFORMANCE_AUDIT.md         # Lighthouse performance audit and optimization report
```

---

## 3. Core Subsystems & File Responsibilities

### A. Viewport Grid Engine (`js/grid.js`)
- **Responsibilities:**
  - Manages motion preferences (`document.documentElement.dataset.motion = 'paused' | 'on'`).
  - Measures viewport width (`w`) and height (`h`).
  - Computes cell size `S`:
    $$\text{cols} = \begin{cases} 6 & \text{if } w < 760 \\ 10 & \text{if } 760 \le w < 1100 \\ 14 & \text{if } w \ge 1100 \end{cases}$$
    $$S = \min\left(\left\lfloor \frac{w - 2 \cdot \text{pad}}{\text{cols}} \right\rfloor, 112\right)$$
  - Sets CSS custom properties `--s`, `--cols`, `--rows`, `--gutter` on `document.documentElement`.
  - Dispatches `window.dispatchEvent(new CustomEvent('gridchange', { detail: g }))`.

### B. Halftone Engine (`js/halftone.js`)
- **Responsibilities:**
  - Exposes `window.WaveformHalftone = { build, draw }`.
  - `build(img, box, d)`: Samples pixel luminance from an image and generates an array of dot coordinates and target radii.
  - `draw(cx, built, cxCenter, cyCenter, t, pulse, near, phaseOffset)`: Renders dots using `Path2D` bucket batches for high 60 FPS performance.

### C. Hero Presentation Engine (`js/hero-type.js`, `js/hero-flowers.js`, `js/grid-intro.js`)
- **Responsibilities:**
  - `js/grid-intro.js`: Generates `.hl` and `.vl` DOM lines that trace grid borders on initial page load.
  - `js/hero-type.js`: Manages the typewriter effect on `#hero-typed`, typing headline words sequentially.
  - `js/hero-flowers.js`: Renders floating halftone flowers on `#hero-flowers` canvas behind the hero text.

### D. Primary Controller & Lines Visualizer (`script.js`)
- **Responsibilities:**
  - File upload, type validation, size clamping (<50MB), and `AudioContext.decodeAudioData()`.
  - Global audio state management (`window.workingAudioBuffer`).
  - Legacy audio trimmer (overview waveform, trim handles, boundary fade-in/fade-out).
  - Lines visualizer frame rendering (`drawBars`).
  - Live audio playback preview (`startPreview`, `runPreviewLoop`, `stopPreview`).
  - MP4 video export pipeline (`renderFormat`) using WebCodecs and `mp4-muxer.js`.
  - Glue layer (`setupFeaturesGlue`) synchronizing style radio inputs and feature helper notes.

### E. Flower Visualizer Engine (`flower.js`)
- **Responsibilities:**
  - Renders interactive flower previews on five WebGL canvases (`initFlowerGrid`).
  - WebGL shader pipeline (`FS_SOURCE`): Implements halftone radial deformation, rotation, and color tinting.
  - Audio feature extraction (`extractAudioMetrics`): Computes frame RMS volume and zero-crossing pitch.
  - WebM video export (`renderAndExportFlowerVideo`): WebCodecs VP9 (`vp09.00.10.08`) and Opus audio encoding via `webm-muxer.js`.

### F. Orb Visualizer Engine (`orb.js` / `js/orb.js` / `js/orb-export.js`)
- **Responsibilities:**
  - Generates 3D Fibonacci sphere vertices (`generateFibonacciSphere`).
  - Real-time perspective projection onto 2D canvas (`drawOrbFrame`).
  - Spectral audio analysis (`extractOrbAudioMetrics`): 2048-point Radix-2 FFT computing bass, mid, and treble energies.
  - Silent MP4 export (`renderOrbFormat`): WebCodecs AVC/H.264 export at 1080x1080 via `mp4-muxer.js`.

---

## 4. End-to-End Audio Processing & Video Pipelines

### A. The Lines Video Export Pipeline (`script.js`)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Browser UI (script.js)
    participant Audio as Web Audio API
    participant Analysis as analyzeAudio()
    participant VideoEnc as WebCodecs VideoEncoder
    participant AudioEnc as WebCodecs AudioEncoder
    participant Muxer as mp4-muxer.js
    participant File as Download Blob

    User->>UI: Click "Render and download"
    UI->>Analysis: analyzeAudio(workingAudioBuffer)
    Note over Analysis: Mix to mono<br/>Compute 48-bin RMS per frame<br/>Apply temporal smoothing window
    Analysis-->>UI: frameEnvelopeArray (totalFrames x 48)

    UI->>Muxer: Initialize Mp4Muxer.Muxer({ video: 'avc', audio: 'aac' })
    UI->>VideoEnc: Configure AVC (avc1.420034, 1280x720, 8Mbps)
    UI->>AudioEnc: Configure AAC (sampleRate, 2-ch, 128kbps)

    loop Every Audio Chunk
        UI->>AudioEnc: encode(AudioData)
        AudioEnc->>Muxer: addAudioChunk(chunk, meta)
    end

    loop Every Video Frame (0 to totalFrames - 1)
        UI->>UI: drawBars(offscreenCtx, frameAmplitudes, width, height)
        UI->>VideoEnc: encode(new VideoFrame(offscreenCanvas))
        VideoEnc->>Muxer: addVideoChunk(chunk, meta)
        Note over UI: Yield if encodeQueueSize > 2
    end

    UI->>VideoEnc: flush() & close()
    UI->>AudioEnc: flush() & close()
    UI->>Muxer: finalize()
    Muxer-->>UI: ArrayBuffer
    UI->>File: Create Blob('video/mp4') & trigger download
    UI-->>User: Show download link & focus
```

#### Detailed Mathematical Audio Analysis (`analyzeAudio` in `script.js`):
1. **Sample Partitioning:** Total audio samples are divided into frame windows matching the framerate (default 60 FPS: $S_f = \text{sampleRate} / 60$).
2. **Frequency Binning:** Each frame is segmented into 48 discrete frequency bars.
3. **RMS Calculation:** For each bar $b$, Root Mean Square is computed:
   $$\text{RMS}_b = \sqrt{\frac{1}{N} \sum_{i=1}^N x[i]^2}$$
4. **Temporal Smoothing:** To avoid abrupt bar jumping, a 3-frame moving average window ($f - 2$ to $f + 2$) smooths amplitudes over time.

---

### B. The Flower WebM Export Pipeline (`flower.js`)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Flower UI (flower.js)
    participant Analysis as extractAudioMetrics()
    participant WebGL as WebGL Fragment Shader
    participant VideoEnc as WebCodecs VideoEncoder (VP9)
    participant AudioEnc as WebCodecs AudioEncoder (Opus)
    participant Muxer as webm-muxer.js
    participant File as Download Blob

    User->>UI: Click "Render flower video"
    UI->>Analysis: extractAudioMetrics(workingAudioBuffer, totalFrames, 60fps)
    Note over Analysis: Chunked async loop (yield every 25ms)<br/>RMS volume + Zero-crossing frequency
    Analysis-->>UI: Array of { amplitude, frequency }

    UI->>Muxer: Initialize WebMMuxer.Muxer({ video: 'V_VP9', audio: 'A_OPUS' })
    UI->>VideoEnc: Configure VP9 (vp09.00.10.08, 1080x1080, 8Mbps)
    UI->>AudioEnc: Configure Opus (128kbps)

    loop Every Video Frame
        UI->>WebGL: render(simulationTime, amplitude, frequency)
        UI->>VideoEnc: encode(new VideoFrame(exportCanvas))
        VideoEnc->>Muxer: addVideoChunk(chunk, meta)
    end

    UI->>VideoEnc: flush() & close()
    UI->>AudioEnc: flush() & close()
    UI->>Muxer: finalize()
    Muxer-->>UI: ArrayBuffer
    UI->>File: Create Blob('video/webm')
    UI-->>User: Download flower-1x1.webm
```

#### Flower Shader Signal Mapping (`FS_SOURCE` in `flower.js`):
- **Amplitude Response:** Displaces halftone dot radii outward:
  $$\text{dotRadius} = R_{\text{base}} \cdot \left(1.0 + \text{amplitude} \cdot 1.8\right)$$
- **Frequency Response:** Modulates angular rotation and high-frequency wave ripple across the petals:
  $$\theta' = \theta + \sin(r \cdot 12.0 - t \cdot 4.0) \cdot (\text{frequency} \cdot 0.35)$$

---

### C. The Orb Silent MP4 Export Pipeline (`orb.js` / `js/orb.js`)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Orb UI
    participant FFT as extractOrbAudioMetrics()
    participant Canvas as Canvas 2D 3D-Engine
    participant VideoEnc as WebCodecs VideoEncoder (AVC)
    participant Muxer as mp4-muxer.js
    participant File as Download Blob

    User->>UI: Click "Render orb video"
    UI->>FFT: extractOrbAudioMetrics(workingAudioBuffer, totalFrames)
    Note over FFT: 2048-point Hann window + FFT<br/>Bins: Bass (20-250Hz), Mid (250-2000Hz), Treble (2-10kHz)
    FFT-->>UI: Array of { amplitude, bass, mid, treble }

    UI->>Muxer: Initialize Mp4Muxer.Muxer({ video: 'avc' }) [NO audio track]
    UI->>VideoEnc: Configure AVC (avc1.420034, 1080x1080, 8Mbps)

    loop Every Video Frame
        UI->>Canvas: drawOrbFrame(ctx, 1080, 1080, t, metrics, rotY)
        Note over Canvas: 3D perspective projection<br/>Focal length: 900, Dist: 900
        UI->>VideoEnc: encode(new VideoFrame(exportCanvas))
        VideoEnc->>Muxer: addVideoChunk(chunk, meta)
    end

    UI->>VideoEnc: flush() & close()
    UI->>Muxer: finalize()
    Muxer-->>UI: ArrayBuffer
    UI->>File: Create Blob('video/mp4')
    UI-->>User: Download visualizer-orb.mp4
```

---

## 5. Technical Debt, Duplications & Known Limitations

### A. Duplicate Implementations
1. **`orb.js` vs `js/orb.js` vs `js/orb-export.js`:**
   - The repository contains three implementations of the Orb visualizer.
   - `orb.js` in the root and `js/orb.js` are nearly identical (780 lines vs 796 lines). `js/orb.js` includes reduced-motion listeners.
   - `js/orb-export.js` contains a duplicate export function (`renderOrbFormat`).
   - `index.html` loads both `js/orb-export.js` and `js/orb.js` sequentially via `<script defer>`, resulting in `window.renderOrbFormat` being defined and immediately overwritten.

### B. Missing DOM Elements & Defensive Null Checks
- In `index.html`, the Phase 3 `.fx-features` overlay omitted legacy audio editing elements (`#editSection`, `#overviewCanvas`, `#leftTrimHandle`, `#rightTrimHandle`, `#card16x9`, `#card9x16`, `#showEditBtn`).
- In `script.js`, dozens of DOM lookups return `null`. The code only executes without crashing because of defensive guards (`if (editSection) ...`, `if (overviewCanvas) ...`).
- In `tests/featuresRedesign.spec.js`, tests expecting `#features-grid` and `.feat-title` fail because `#features-grid` was replaced by `.fx-features`.

### C. Unreferenced Assets & Storage Waste
- **PNG Flower Source Files:** `assets/flowers/*.png` and root `flower-*.png` files total over 9 MB of uncompressed raster assets. The WebGL and halftone shaders only require the WebP files (`assets/flowers/*.webp`, ~890 KB total).
- **Redundant Muxers:** Both `webm-muxer.js` and `webm-muxer.mjs` exist in the root directory. Only `webm-muxer.js` is imported.
- **Local Dev Artifacts:** `test.wav` and `test.js` remain in the repository root.

### D. Architectural Inconsistencies Across Visualizer Formats
- **Container Inconsistency:**
  - `lines` exports `.mp4` (H.264 + AAC).
  - `flower` exports `.webm` (VP9 + Opus).
  - `orb` exports silent `.mp4` (H.264 without audio track).
- **Resolution Inconsistency:**
  - `lines` supports 16:9 (1280x720) and 9:16 (720x1280).
  - `flower` is hardcoded to 1:1 (1080x1080).
  - `orb` is hardcoded to 1:1 (1080x1080).

---

## 6. Build, Testing & Deployment Architecture

### A. Build Setup
- **No Build Step:** The application is 100% vanilla JavaScript, HTML, and CSS. It requires no bundler (webpack, Vite, Rollup) and no compiler (Babel, TypeScript).
- **Package Manager:** `pnpm` is configured via `pnpm-lock.yaml` (also compatible with `npm`).
- **Dependencies (`package.json`):**
  - Production Dependencies: None (zero runtime npm packages; `playwright` is listed under dependencies, but used only for testing).
  - Dev Dependencies: `@playwright/test`, `pixelmatch`, `pngjs`.

### B. Automated Testing Harness
- **Framework:** Playwright (`@playwright/test`).
- **Coverage:** 39 test specifications covering:
  - Audio decoding and mono mixdown (`mixDownToMono.spec.js`, `analyzeAudio.spec.js`).
  - WebCodecs codec negotiation (`isAACSupported.spec.js`, `isOpusSupported.spec.js`).
  - Accessibility & ARIA semantics (`ariaProgressStatus.spec.js`, `buttonAriaDisabled.spec.js`, `trimHandleKeyboard.spec.js`).
  - Visual regression and pixel matching (`gridIntro.spec.js`).
  - Audio trimming history and undo shortcuts (`trimHandleHistory.spec.js`).
  - Orb engine determinism and performance budgets (`orb.spec.js`).

### C. Deployment Target
- **Hosting:** Static file host (GitHub Pages).
- **Environment Variables:** None required.
- **Security Headers:** `<meta name="referrer" content="no-referrer">` enforced in `<head>`.
