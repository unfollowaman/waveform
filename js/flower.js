// Configuration
const FLOWERS = [
  { name: 'Rose', path: 'assets/flowers/rose.webp', thumbPath: 'assets/flowers/thumb/rose.webp' },
  { name: 'Hibiscus', path: 'assets/flowers/Hibiscus.webp', thumbPath: 'assets/flowers/thumb/hibiscus.webp' },
  { name: 'Blue Cosmos', path: 'assets/flowers/blue-cosmos.webp', thumbPath: 'assets/flowers/thumb/blue-cosmos.webp' },
  { name: 'Sunflower', path: 'assets/flowers/sunflower.webp', thumbPath: 'assets/flowers/thumb/sunflower.webp' },
  { name: 'White Daisy', path: 'assets/flowers/white daisy.webp', thumbPath: 'assets/flowers/thumb/white-daisy.webp' }
];

let selectedFlowerIndex = 0;
let previewAnimationIds = [];
let flowerBaseImages = [];
let flowerFullResImages = [];
let flowerCanvases = [];
let flowerRenderers = [];
let flowerCards = [];
let cardVisibility = [];
let flowerCardObserver = null;
let flowerMuxerPromise = null;
let flowerMp4MuxerPromise = null;
let flowerGridInitialized = false;
const flowerMetricsCache = new WeakMap();

// Immutable frozen zero metric object reused for silent frames to avoid heap allocation churn
const ZERO_METRIC = Object.freeze({ amplitude: 0, frequency: 0 });

// DOM Elements
const flowerGrid = document.getElementById("flowerGrid");
const renderFlowerBtn = document.getElementById("renderFlowerBtn");

// Helper to retrieve export DOM elements dynamically
function getFlowerExportDOMElements() {
  return {
    flowerProgressContainer: document.getElementById("flowerProgressContainer"),
    flowerProgressPercentage: document.getElementById("flowerProgressPercentage"),
    flowerProgressBarFill: document.getElementById("flowerProgressBarFill"),
    flowerStatusLine: document.getElementById("flowerStatusLine"),
    flowerDownloadContainer: document.getElementById("flowerDownloadContainer"),
    flowerDownloadVideo: document.getElementById("flowerDownloadVideo")
  };
}

// GLSL Shader Sources for WebGL Halftone Dot Pipeline
const VS_SOURCE = `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FS_SOURCE = `
precision mediump float;
varying vec2 vUv;

uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform vec2 uImgSize;
uniform float uTime;
uniform float uAmplitude;
uniform float uFrequency;

#define PI 3.141592653589793

void main() {
  float width = uResolution.x;
  float height = uResolution.y;

  float canvasX = vUv.x * width;
  float canvasY = (1.0 - vUv.y) * height;

  float baseSpacing = 7.6;
  float spacing = max(2.0, floor(baseSpacing * (height / 1080.0) + 0.5));
  float halfSpacing = spacing * 0.5;

  float gx = floor(canvasX / spacing);
  float gy = floor(canvasY / spacing);

  float cx = (gx + 0.5) * spacing;
  float cy = (gy + 0.5) * spacing;

  if (cx >= width || cy >= height) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float normX = cx / width;
  float normY = cy / height;
  float edgeFalloff = sin(normX * PI) * sin(normY * PI);

  float t = uTime;
  float dx = sin(t * 0.8 + normY * 3.1) * 0.5 +
             sin(t * 1.3 + normX * 2.5 + normY * 1.1) * 0.3 +
             sin(t * 0.5 - normX * 4.0) * 0.2;

  float dy = cos(t * 0.9 - normX * 3.5) * 0.5 +
             sin(t * 1.1 + normY * 2.8 - normX * 1.5) * 0.3 +
             cos(t * 0.6 + normY * 4.2) * 0.2;

  float maxDisplacement = width * 0.015;
  float offsetX = dx * maxDisplacement * edgeFalloff;
  float offsetY = dy * maxDisplacement * edgeFalloff;

  float sx = cx - offsetX;
  float sy = cy - offsetY;

  float targetSize = min(width, height) * 0.825;
  float imgRatio = uImgSize.x / uImgSize.y;

  float drawW = targetSize;
  float drawH = targetSize;

  if (imgRatio > 1.0) {
    drawH = targetSize / imgRatio;
  } else {
    drawW = targetSize * imgRatio;
  }

  float imgOffsetX = (width - drawW) * 0.5;
  float imgOffsetY = (height - drawH) * 0.5;

  float texU = (sx - imgOffsetX) / drawW;
  float texV = (sy - imgOffsetY) / drawH;

  if (texU < 0.0 || texU > 1.0 || texV < 0.0 || texV > 1.0) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec4 texColor = texture2D(uTexture, vec2(texU, texV));

  if (texColor.a < 0.04) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float brightness = max(max(texColor.r, texColor.g), texColor.b);
  float baseRadius = halfSpacing * pow(brightness, 0.8) * 1.25;

  if (baseRadius < 0.1) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float audioMod = 1.0 + uAmplitude * 0.35 + uFrequency * 0.15;
  float radius = min(baseRadius * audioMod, halfSpacing);

  float dist = length(vec2(canvasX, canvasY) - vec2(cx, cy));

  if (dist > radius + 0.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float delta = max(0.5, halfSpacing * 0.12);
  float alpha = smoothstep(radius + 0.5, radius - delta, dist) * texColor.a;

  vec3 col = texColor.rgb * alpha;
  gl_FragColor = vec4(col, 1.0);
}
`;

function createWebGLRenderer(canvas, preserveDrawingBuffer = true) {
  const glOpts = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: !!preserveDrawingBuffer
  };
  const gl = canvas.getContext("webgl", glOpts) ||
             canvas.getContext("experimental-webgl", glOpts);
  if (!gl) {
    logError("WebGL not supported");
    return null;
  }

  function createShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      logError("Shader compile error:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  const vs = createShader(gl, gl.VERTEX_SHADER, VS_SOURCE);
  const fs = createShader(gl, gl.FRAGMENT_SHADER, FS_SOURCE);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    logError("Program link error:", gl.getProgramInfoLog(program));
    return null;
  }

  gl.useProgram(program);

  const positionBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1,
     1, -1,
    -1,  1,
     1,  1,
  ]), gl.STATIC_DRAW);

  const aPosition = gl.getAttribLocation(program, "aPosition");
  gl.enableVertexAttribArray(aPosition);
  gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

  const uTexture = gl.getUniformLocation(program, "uTexture");
  const uResolution = gl.getUniformLocation(program, "uResolution");
  const uImgSize = gl.getUniformLocation(program, "uImgSize");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uAmplitude = gl.getUniformLocation(program, "uAmplitude");
  const uFrequency = gl.getUniformLocation(program, "uFrequency");

  gl.uniform1i(uTexture, 0);

  let currentTexture = null;
  let currentImgSize = { x: 1, y: 1 };

  function setTexture(img) {
    if (!img) return;
    if (currentTexture) {
      gl.deleteTexture(currentTexture);
    }
    currentTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, currentTexture);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    currentImgSize = { x: img.width, y: img.height };
  }

  function render(timeSec, amplitude = 0, frequency = 0) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program);

    if (currentTexture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, currentTexture);
    }

    gl.uniform2f(uResolution, canvas.width, canvas.height);
    gl.uniform2f(uImgSize, currentImgSize.x, currentImgSize.y);
    gl.uniform1f(uTime, timeSec);
    gl.uniform1f(uAmplitude, amplitude);
    gl.uniform1f(uFrequency, frequency);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function destroy() {
    const loseExt = gl.getExtension("WEBGL_lose_context");
    if (currentTexture) {
      gl.deleteTexture(currentTexture);
      currentTexture = null;
    }
    gl.deleteBuffer(positionBuffer);
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (loseExt) loseExt.loseContext();
  }

  return { gl, setTexture, render, destroy };
}

function initFlowerGrid() {
  if (flowerGridInitialized || !flowerGrid) return;
  flowerGridInitialized = true;
  cardVisibility = new Array(FLOWERS.length).fill(false);

  if ("IntersectionObserver" in window) {
    flowerCardObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        const idx = Number(entry.target.dataset.index);
        if (isNaN(idx)) return;

        if (entry.isIntersecting) {
          cardVisibility[idx] = true;
          startPreviewLoop(idx);
        } else {
          cardVisibility[idx] = false;
          stopPreviewLoop(idx);
        }
      });
    }, {
      root: null,
      threshold: 0
    });
  }

  const fragment = document.createDocumentFragment();

  FLOWERS.forEach((flower, idx) => {
    const card = document.createElement("div");
    card.classList.add("flower-preview-card", "paper-inset");
    card.dataset.index = idx;
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.setAttribute("aria-label", idx === 0 ? `${flower.name} flower pattern, selected` : `Select ${flower.name} flower pattern`);
    card.setAttribute("aria-pressed", idx === 0 ? "true" : "false");
    card.setAttribute("title", flower.name);
    if (idx === 0) card.classList.add("selected");

    const canvas = document.createElement("canvas");
    const PREVIEW_SIZE = 256;
    canvas.width = PREVIEW_SIZE;
    canvas.height = PREVIEW_SIZE;

    const label = document.createElement("span");
    label.classList.add("flower-card-label");
    label.textContent = flower.name;

    card.appendChild(canvas);
    card.appendChild(label);
    fragment.appendChild(card);

    flowerCards.push(card);
    flowerCanvases.push(canvas);
  });

  flowerGrid.appendChild(fragment);

  if (window.WaveformPaper && typeof window.WaveformPaper.observeMany === "function") {
    window.WaveformPaper.observeMany(flowerCards);
  } else if (window.WaveformPaper && typeof window.WaveformPaper.observe === "function") {
    flowerCards.forEach((card) => window.WaveformPaper.observe(card));
  }

  FLOWERS.forEach((flower, idx) => {
    const card = flowerCards[idx];
    const canvas = flowerCanvases[idx];

    const renderer = createWebGLRenderer(canvas);
    flowerRenderers.push(renderer);

    if (flowerCardObserver) {
      flowerCardObserver.observe(card);
    } else {
      cardVisibility[idx] = true;
    }

    const selectCard = (cardIdx = idx) => {
      const prevIdx = selectedFlowerIndex;
      if (prevIdx !== cardIdx && flowerCards[prevIdx]) {
        flowerCards[prevIdx].classList.remove("selected");
        flowerCards[prevIdx].setAttribute("aria-pressed", "false");
        flowerCards[prevIdx].setAttribute("aria-label", `Select ${FLOWERS[prevIdx].name} flower pattern`);
      }
      const targetCard = flowerCards[cardIdx];
      if (targetCard) {
        targetCard.classList.add("selected");
        targetCard.setAttribute("aria-pressed", "true");
        targetCard.setAttribute("aria-label", `${FLOWERS[cardIdx].name} flower pattern, selected`);
        selectedFlowerIndex = cardIdx;
      }
    };

    card.addEventListener("click", () => selectCard(idx));
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectCard(idx);
        return;
      }

      if (["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        let targetIdx = idx;
        const total = FLOWERS.length;

        if (e.key === "ArrowRight") {
          targetIdx = (idx + 1) % total;
        } else if (e.key === "ArrowLeft") {
          targetIdx = (idx - 1 + total) % total;
        } else if (e.key === "ArrowDown") {
          targetIdx = Math.min(total - 1, idx + 3);
        } else if (e.key === "ArrowUp") {
          targetIdx = Math.max(0, idx - 3);
        } else if (e.key === "Home") {
          targetIdx = 0;
        } else if (e.key === "End") {
          targetIdx = total - 1;
        }

        if (targetIdx !== idx && flowerCards[targetIdx]) {
          selectCard(targetIdx);
          flowerCards[targetIdx].focus();
        }
      }
    });

    const img = new Image();
    img.onload = () => {
      flowerBaseImages[idx] = img;
      if (renderer) {
        renderer.setTexture(img);
        renderer.render(0.4, 0, 0);
      }
      if (cardVisibility[idx]) {
        startPreviewLoop(idx);
      }
    };
    img.onerror = () => {
      logError(`Failed to load flower image: ${flower.thumbPath || flower.path}`);
    };
    img.src = flower.thumbPath || flower.path;
  });
}

function stopPreviewLoop(idx) {
  if (previewAnimationIds[idx]) {
    cancelAnimationFrame(previewAnimationIds[idx]);
    previewAnimationIds[idx] = null;
  }
}

function startPreviewLoop(idx) {
  stopPreviewLoop(idx);

  if (!cardVisibility[idx]) return;

  const renderer = flowerRenderers[idx];
  const baseImage = flowerBaseImages[idx];

  function loop(timestamp) {
    if (!cardVisibility[idx] || !baseImage || !renderer) {
      stopPreviewLoop(idx);
      return;
    }

    renderer.render(timestamp / 1000, 0, 0);

    previewAnimationIds[idx] = requestAnimationFrame(loop);
  }

  previewAnimationIds[idx] = requestAnimationFrame(loop);
}

function stopAllPreviews() {
  for (let i = 0; i < FLOWERS.length; i++) {
    stopPreviewLoop(i);
  }
}

function startAllPreviews() {
  for (let i = 0; i < FLOWERS.length; i++) {
    if (cardVisibility[i]) {
      startPreviewLoop(i);
    }
  }
}

function yieldToMain() {
  if (typeof requestIdleCallback === "function") {
    return new Promise((resolve) => {
      requestIdleCallback(() => resolve(), { timeout: 50 });
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function extractAudioMetrics(audioBuffer, totalFrames, fps = 60) {
  if (!audioBuffer) {
    return new Array(totalFrames).fill(ZERO_METRIC);
  }

  const isStandard60Fps = (fps === 60 && totalFrames === Math.ceil(audioBuffer.duration * 60));
  if (isStandard60Fps && flowerMetricsCache.has(audioBuffer)) {
    return flowerMetricsCache.get(audioBuffer);
  }

  const sampleRate = audioBuffer.sampleRate;
  const totalSamples = audioBuffer.length;
  const samplesPerFrame = sampleRate / fps;

  const mono = mixDownToMono(audioBuffer);

  const rawAmplitude = new Float32Array(totalFrames);
  const rawFrequency = new Float32Array(totalFrames);

  let maxRms = 0.0001;
  let maxFreq = 0.0001;

  let startSample = 0;
  let lastYield = performance.now();

  for (let f = 0; f < totalFrames; f++) {
    if ((f & 31) === 0 && performance.now() - lastYield > 25) {
      await yieldToMain();
      lastYield = performance.now();
    }

    const endSample = Math.min(totalSamples, Math.floor((f + 1) * samplesPerFrame));
    const count = endSample - startSample;

    if (count <= 0) {
      rawAmplitude[f] = 0;
      rawFrequency[f] = 0;
      startSample = endSample;
      continue;
    }

    // Hoist initial sample to eliminate branch check and redundant array indexing in inner loop
    const firstVal = mono[startSample];
    let sumSq = firstVal * firstVal;
    let diffSum = 0;
    let prevVal = firstVal;

    for (let s = startSample + 1; s < endSample; s++) {
      const val = mono[s];
      sumSq += val * val;
      diffSum += Math.abs(val - prevVal);
      prevVal = val;
    }

    // Performance optimization: Fast path bypass for silent audio frames (sumSq === 0)
    // Avoids Math.sqrt, division, and max metrics checks when PCM samples are silent
    if (sumSq === 0) {
      rawAmplitude[f] = 0;
      rawFrequency[f] = 0;
      startSample = endSample;
      continue;
    }

    const rms = Math.sqrt(sumSq / count);
    const freqMetric = count > 1 ? diffSum / (count - 1) : 0;

    rawAmplitude[f] = rms;
    rawFrequency[f] = freqMetric;

    if (rms > maxRms) maxRms = rms;
    if (freqMetric > maxFreq) maxFreq = freqMetric;

    startSample = endSample;
  }

  const metrics = new Array(totalFrames);
  const smoothWindow = 2;
  const invMaxRms = 1.0 / maxRms;
  const invMaxFreq = 1.0 / maxFreq;

  for (let f = 0; f < totalFrames; f++) {
    if ((f & 63) === 0 && performance.now() - lastYield > 25) {
      await yieldToMain();
      lastYield = performance.now();
    }

    // Performance optimization: Hoist frame window boundaries and pre-calculate composite amplitude/frequency
    // scale factors outside loop to eliminate per-frame floating point operations.
    const minF = Math.max(0, f - smoothWindow);
    const maxF = Math.min(totalFrames - 1, f + smoothWindow);
    const invCount = 1.0 / (maxF - minF + 1);
    const ampScale = invCount * invMaxRms;
    const freqScale = invCount * invMaxFreq;

    let ampSum = 0;
    let freqSum = 0;

    for (let tf = minF; tf <= maxF; tf++) {
      ampSum += rawAmplitude[tf];
      freqSum += rawFrequency[tf];
    }

    const normAmp = Math.min(1.0, ampSum * ampScale);
    const normFreq = Math.min(1.0, freqSum * freqScale);

    // Reuse frozen ZERO_METRIC object for silent frames to eliminate per-frame object allocation overhead
    metrics[f] = (normAmp === 0 && normFreq === 0)
      ? ZERO_METRIC
      : { amplitude: normAmp, frequency: normFreq };
  }

  if (isStandard60Fps) {
    flowerMetricsCache.set(audioBuffer, metrics);
  }
  return metrics;
}

function prewarmFlowerMetrics() {
  const buf = window.workingAudioBuffer;
  if (!buf || flowerMetricsCache.has(buf)) return;
  const totalFrames = Math.ceil(buf.duration * 60);
  const run = () => {
    if (window.workingAudioBuffer === buf && !flowerMetricsCache.has(buf)) {
      extractAudioMetrics(buf, totalFrames, 60).catch(() => {});
    }
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(run, { timeout: 1200 });
  } else {
    setTimeout(run, 150);
  }
}

// Helper to update button disabled state, aria-disabled attribute, and tooltip
function setButtonDisabled(btn, isDisabled, disabledTitle = "", enabledTitle = "") {
  if (!btn) return;
  btn.disabled = isDisabled;
  btn.setAttribute("aria-disabled", isDisabled ? "true" : "false");
  const title = isDisabled ? disabledTitle : enabledTitle;
  if (title) {
    btn.setAttribute("title", title);
  } else {
    btn.removeAttribute("title");
  }
}

// Ensure renderFlowerBtn is enabled when file is loaded
function syncFlowerRenderBtn() {
  if (window.workingAudioBuffer && renderFlowerBtn) {
    setButtonDisabled(renderFlowerBtn, false, "", "Render flower video and download");
  }
}

const aspectRatioSectionEl = document.getElementById("aspectRatioSection");
if (aspectRatioSectionEl) {
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.attributeName === "class") {
         if (!aspectRatioSectionEl.classList.contains("hidden")) {
            syncFlowerRenderBtn();
         }
      }
    });
  });
  observer.observe(aspectRatioSectionEl, { attributes: true });
}

window.addEventListener("audioloaded", () => {
  syncFlowerRenderBtn();
  prewarmFlowerMetrics();
});
window.addEventListener("stylechange", (e) => {
  syncFlowerRenderBtn();
  if (e && e.detail && e.detail.style === "flower") {
    prewarmFlowerMetrics();
  }
});

// Render Export
async function renderAndExportFlowerVideo() {
  if (renderFlowerBtn.disabled || !window.workingAudioBuffer) return;

  stopAllPreviews();

  const {
    flowerProgressContainer,
    flowerProgressPercentage,
    flowerProgressBarFill,
    flowerStatusLine,
    flowerDownloadContainer,
    flowerDownloadVideo
  } = getFlowerExportDOMElements();

  setButtonDisabled(renderFlowerBtn, true, "Flower video rendering in progress...");
  if (flowerProgressContainer) flowerProgressContainer.classList.remove("hidden");
  if (flowerDownloadContainer) flowerDownloadContainer.classList.add("hidden");
  if (flowerStatusLine) flowerStatusLine.classList.add("hidden");
  if (flowerProgressBarFill) flowerProgressBarFill.style.width = "0%";
  if (flowerProgressPercentage) flowerProgressPercentage.textContent = "0%";
  if (flowerProgressContainer) flowerProgressContainer.setAttribute("aria-valuenow", "0");

  let exportRenderer = null;

  try {
    const fps = 60;
    const width = 1080;
    const height = 1080;
    const exportUtils = window.WaveformExport;
    const audioBuffer = window.workingAudioBuffer;

    const effectiveDuration = audioBuffer.duration;
    const totalFrames = Math.ceil(effectiveDuration * fps);
    const frameDurationMicros = 1_000_000 / fps;

    // Fetch hi-res flower texture and check H.264 AVC hardware support in parallel with audio analysis
    const flowerIdxSnapshot = selectedFlowerIndex;
    const hiResPromise = flowerFullResImages[flowerIdxSnapshot]
      ? Promise.resolve(flowerFullResImages[flowerIdxSnapshot])
      : (FLOWERS[flowerIdxSnapshot]
        ? new Promise((resolve) => {
            const hiImg = new Image();
            hiImg.onload = () => {
              flowerFullResImages[flowerIdxSnapshot] = hiImg;
              resolve(hiImg);
            };
            hiImg.onerror = () => resolve(flowerBaseImages[flowerIdxSnapshot] || null);
            hiImg.src = FLOWERS[flowerIdxSnapshot].path;
          })
        : Promise.resolve(null));

    const canTryWorker = !!(exportUtils && typeof exportUtils.canUseExportWorker === 'function' && exportUtils.canUseExportWorker());

    const avcProbePromise = (!canTryWorker && typeof VideoEncoder !== "undefined" && typeof VideoEncoder.isConfigSupported === "function")
      ? VideoEncoder.isConfigSupported({
          codec: "avc1.420034",
          width: width,
          height: height,
          bitrate: 10_000_000,
          framerate: fps
        }).then((res) => !!(res && res.supported)).catch(() => false)
      : Promise.resolve(false);

    const [audioMetrics, baseImage, initialUseMp4] = await Promise.all([
      extractAudioMetrics(audioBuffer, totalFrames, fps),
      hiResPromise,
      avcProbePromise
    ]);

    const updateFlowerProgress = (progress) => {
      if (flowerProgressBarFill) flowerProgressBarFill.style.width = `${progress}%`;
      if (flowerProgressPercentage) flowerProgressPercentage.textContent = `${progress}%`;
      if (flowerProgressContainer) flowerProgressContainer.setAttribute("aria-valuenow", progress.toString());
    };

    // Primary path: Off-main-thread WebGL OffscreenCanvas + VideoEncoder in dedicated Web Worker
    if (canTryWorker) {
      let imageBitmap = null;
      try {
        if (baseImage && typeof createImageBitmap === 'function') {
          imageBitmap = await createImageBitmap(baseImage);
        }
        const amplitudes = new Float32Array(totalFrames);
        const frequencies = new Float32Array(totalFrames);
        for (let i = 0; i < totalFrames; i++) {
          const m = audioMetrics[i];
          if (m) {
            amplitudes[i] = m.amplitude || 0;
            frequencies[i] = m.frequency || 0;
          }
        }
        const audioPacked = exportUtils.extractAudioChannelsCopy(audioBuffer);
        const transferables = [amplitudes.buffer, frequencies.buffer].concat(audioPacked.transferables);
        if (imageBitmap) transferables.push(imageBitmap);

        const workerResult = await exportUtils.runExportWorker(
          {
            mode: 'flower',
            width: width,
            height: height,
            fps: fps,
            totalFrames: totalFrames,
            amplitudes: amplitudes,
            frequencies: frequencies,
            imageBitmap: imageBitmap,
            vsSource: VS_SOURCE,
            fsSource: FS_SOURCE,
            audio: audioPacked.payload
          },
          transferables,
          updateFlowerProgress
        );
        // Ownership transferred to worker
        imageBitmap = null;

        const isMp4Result = workerResult.ext === 'MP4';
        window.__waveformFlowerExt = isMp4Result ? 'MP4' : 'WebM';
        if (flowerDownloadVideo) {
          const targetName = isMp4Result ? 'flower-1x1.mp4' : 'flower-1x1.webm';
          const targetLabel = isMp4Result ? 'Download MP4' : 'Download WebM';
          if (window.WaveformExport && typeof window.WaveformExport.setDownloadBlobUrl === 'function') {
            window.WaveformExport.setDownloadBlobUrl(flowerDownloadVideo, workerResult.blob, targetName, targetLabel);
          } else {
            flowerDownloadVideo.href = URL.createObjectURL(workerResult.blob);
            flowerDownloadVideo.download = targetName;
            flowerDownloadVideo.textContent = targetLabel;
          }
        }

        if (flowerProgressContainer) flowerProgressContainer.classList.add("hidden");
        if (flowerDownloadContainer) flowerDownloadContainer.classList.remove("hidden");
        if (flowerStatusLine) {
          flowerStatusLine.textContent = "Video ready.";
          flowerStatusLine.classList.remove("hidden");
        }
        if (flowerDownloadVideo) {
          flowerDownloadVideo.focus();
        }
        return;
      } catch (workerErr) {
        if (imageBitmap && typeof imageBitmap.close === 'function') {
          try { imageBitmap.close(); } catch (e) {}
        }
        if (workerErr && workerErr.stage !== 'init') {
          throw workerErr;
        }
        logWarn("Export worker unavailable for Flower, falling back to main thread:", workerErr);
      }
    }

    const useMp4 = canTryWorker && typeof VideoEncoder !== "undefined" && typeof VideoEncoder.isConfigSupported === "function"
      ? await VideoEncoder.isConfigSupported({
          codec: "avc1.420034",
          width: width,
          height: height,
          bitrate: 10_000_000,
          framerate: fps
        }).then((res) => !!(res && res.supported)).catch(() => false)
      : initialUseMp4;

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = width;
    exportCanvas.height = height;

    // Disable preserveDrawingBuffer on dedicated export context for immediate GPU swap speed
    exportRenderer = createWebGLRenderer(exportCanvas, false);

    if (exportRenderer && baseImage) {
      exportRenderer.setTexture(baseImage);
    }

    let muxer = null;
    let selectedAudioCodec = null;
    let encoderAudioCodecString = null;
    let videoCodecTarget = useMp4 ? 'avc1.420034' : 'vp09.00.10.08';

    if (audioBuffer) {
      if (exportUtils && typeof exportUtils.selectAudioCodec === 'function') {
        const audioChoice = await exportUtils.selectAudioCodec(audioBuffer, !useMp4);
        if (audioChoice) {
          selectedAudioCodec = audioChoice.muxerCodec;
          encoderAudioCodecString = audioChoice.encoderCodec;
        }
      } else if (typeof isOpusSupported === "function") {
        const opusConfig = {
          codec: 'opus',
          sampleRate: audioBuffer.sampleRate,
          numberOfChannels: audioBuffer.numberOfChannels,
          bitrate: 128_000
        };
        if (await isOpusSupported(opusConfig)) {
          selectedAudioCodec = 'opus';
          encoderAudioCodecString = 'opus';
        }
      }
    }

    if (useMp4) {
      if (!flowerMp4MuxerPromise) {
        flowerMp4MuxerPromise = import('./vendor/mp4-muxer.js');
      }
      const mp4MuxerModule = await flowerMp4MuxerPromise;
      const Mp4Muxer = mp4MuxerModule.Mp4Muxer || mp4MuxerModule.default || window.Mp4Muxer;
      const muxerOptions = {
        target: new Mp4Muxer.ArrayBufferTarget(),
        video: { codec: 'avc', width: width, height: height },
        fastStart: 'in-memory'
      };
      if (selectedAudioCodec) {
        muxerOptions.audio = {
          codec: selectedAudioCodec,
          numberOfChannels: audioBuffer.numberOfChannels,
          sampleRate: audioBuffer.sampleRate
        };
      }
      muxer = new Mp4Muxer.Muxer(muxerOptions);
    } else {
      if (!flowerMuxerPromise) {
        flowerMuxerPromise = import('./vendor/webm-muxer.js');
      }
      const webmMuxerModule = await flowerMuxerPromise;
      const WebMMuxer = webmMuxerModule.WebMMuxer || webmMuxerModule.default || window.WebMMuxer;
      const muxerOptions = {
        target: new WebMMuxer.ArrayBufferTarget(),
        video: { codec: 'V_VP9', width: width, height: height }
      };
      if (selectedAudioCodec) {
        muxerOptions.audio = {
          codec: 'A_OPUS',
          numberOfChannels: audioBuffer.numberOfChannels,
          sampleRate: audioBuffer.sampleRate
        };
      }
      muxer = new WebMMuxer.Muxer(muxerOptions);
    }

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: e => logError("VideoEncoder Error:", e)
    });

    const videoOpts = {
      codec: videoCodecTarget,
      width: width,
      height: height,
      bitrate: 10_000_000,
      framerate: fps
    };
    if (exportUtils && typeof exportUtils.configureFastVideoEncoder === 'function') {
      await exportUtils.configureFastVideoEncoder(videoEncoder, videoOpts);
    } else {
      videoEncoder.configure(videoOpts);
    }

    // Encode audio concurrently with WebGL frame rendering
    let audioPromise = Promise.resolve();
    if (selectedAudioCodec && audioBuffer && exportUtils && typeof exportUtils.startConcurrentAudioEncode === 'function') {
      audioPromise = exportUtils.startConcurrentAudioEncode(audioBuffer, encoderAudioCodecString, muxer, (e) => logError("AudioEncoder Error:", e));
    } else if (selectedAudioCodec && audioBuffer) {
      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: e => logError("AudioEncoder Error:", e)
      });
      audioEncoder.configure({
        codec: encoderAudioCodecString,
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: audioBuffer.numberOfChannels,
        bitrate: 128_000
      });
      audioPromise = (async () => {
        const sampleRate = audioBuffer.sampleRate;
        const numChannels = audioBuffer.numberOfChannels;
        const totalAudioFrames = audioBuffer.length;
        const chunkSize = 16384;
        const pcmDataBuffer = new Float32Array(numChannels * chunkSize);
        const channelDataList = [];
        for (let c = 0; c < numChannels; c++) channelDataList.push(audioBuffer.getChannelData(c));
        for (let offset = 0; offset < totalAudioFrames; offset += chunkSize) {
          while (audioEncoder.encodeQueueSize > 8) {
            await new Promise(resolve => audioEncoder.addEventListener("dequeue", resolve, { once: true }));
          }
          const numFrames = Math.min(chunkSize, totalAudioFrames - offset);
          const pcmData = (numFrames === chunkSize) ? pcmDataBuffer : pcmDataBuffer.subarray(0, numChannels * numFrames);
          for (let c = 0; c < numChannels; c++) pcmData.set(channelDataList[c].subarray(offset, offset + numFrames), c * numFrames);
          const audioData = new AudioData({
            format: 'f32-planar',
            sampleRate,
            numberOfFrames: numFrames,
            numberOfChannels: numChannels,
            timestamp: Math.round((offset / sampleRate) * 1_000_000),
            data: pcmData
          });
          audioEncoder.encode(audioData);
          audioData.close();
        }
        await audioEncoder.flush();
        audioEncoder.close();
      })();
    }

    let lastYieldTime = performance.now();

    for (let i = 0; i < totalFrames; i++) {
      while (videoEncoder.encodeQueueSize > 10) {
        await new Promise(resolve => {
          videoEncoder.addEventListener("dequeue", resolve, { once: true });
        });
      }

      const simulationTimeMs = i * (1000 / fps);
      const { amplitude, frequency } = audioMetrics[i];

      if (exportRenderer) {
        exportRenderer.render(simulationTimeMs / 1000, amplitude, frequency);
      }

      const frame = new VideoFrame(exportCanvas, {
        timestamp: i * frameDurationMicros,
        duration: frameDurationMicros
      });

      videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
      frame.close();

      if (i % 15 === 0) {
        const progress = Math.min(96, Math.round((i / Math.max(1, totalFrames)) * 96));
        if (flowerProgressBarFill) flowerProgressBarFill.style.width = `${progress}%`;
        if (flowerProgressPercentage) flowerProgressPercentage.textContent = `${progress}%`;
        if (flowerProgressContainer) flowerProgressContainer.setAttribute("aria-valuenow", progress.toString());
      }

      if (performance.now() - lastYieldTime > 16) {
        if (exportUtils && typeof exportUtils.yieldFast === 'function') {
          await exportUtils.yieldFast();
        }
        lastYieldTime = performance.now();
      }
    }

    await Promise.all([audioPromise, videoEncoder.flush()]);
    videoEncoder.close();
    muxer.finalize();

    if (flowerProgressBarFill) flowerProgressBarFill.style.width = "100%";
    if (flowerProgressPercentage) flowerProgressPercentage.textContent = "100%";
    if (flowerProgressContainer) flowerProgressContainer.setAttribute("aria-valuenow", "100");

    const buffer = muxer.target.buffer;
    const blob = new Blob([buffer], { type: useMp4 ? 'video/mp4' : 'video/webm' });

    window.__waveformFlowerExt = useMp4 ? 'MP4' : 'WebM';
    if (flowerDownloadVideo) {
      const targetName = useMp4 ? 'flower-1x1.mp4' : 'flower-1x1.webm';
      const targetLabel = useMp4 ? 'Download MP4' : 'Download WebM';
      if (window.WaveformExport && typeof window.WaveformExport.setDownloadBlobUrl === 'function') {
        window.WaveformExport.setDownloadBlobUrl(flowerDownloadVideo, blob, targetName, targetLabel);
      } else {
        flowerDownloadVideo.href = URL.createObjectURL(blob);
        flowerDownloadVideo.download = targetName;
        flowerDownloadVideo.textContent = targetLabel;
      }
    }

    if (flowerProgressContainer) flowerProgressContainer.classList.add("hidden");
    if (flowerDownloadContainer) flowerDownloadContainer.classList.remove("hidden");
    if (flowerStatusLine) {
      flowerStatusLine.textContent = "Video ready.";
      flowerStatusLine.classList.remove("hidden");
    }
    if (flowerDownloadVideo) {
      flowerDownloadVideo.focus();
    }

  } catch (err) {
    logError("Export Error:", err);
    if (flowerStatusLine) {
      flowerStatusLine.textContent = `Export failed: ${err.message || "Try another audio file or browser."}`;
      flowerStatusLine.classList.remove("hidden");
    }
    if (flowerProgressContainer) flowerProgressContainer.classList.add("hidden");
  } finally {
    if (exportRenderer && typeof exportRenderer.destroy === 'function') {
      exportRenderer.destroy();
    }
    setButtonDisabled(renderFlowerBtn, false, "", "Create video");
    startAllPreviews();
  }
}

if (renderFlowerBtn) {
  renderFlowerBtn.addEventListener("click", renderAndExportFlowerVideo);
}

if (flowerDownloadVideo) {
  flowerDownloadVideo.addEventListener("click", () => {
    flowerStatusLine.textContent = "Download started.";
    flowerStatusLine.classList.remove("hidden");
  });
}

window.initWaveformFlowerGrid = initFlowerGrid;

const flowerOptionsEl = document.getElementById("flower-options");
if (flowerOptionsEl && !flowerOptionsEl.hidden) {
  initFlowerGrid();
}

window.addEventListener("stylechange", (e) => {
  if (e && e.detail && e.detail.style === "flower") {
    initFlowerGrid();
  }
});
