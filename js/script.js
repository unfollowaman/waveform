// Logging Utilities
function logError(...args) {
  console.error(...args);
}

function logWarn(...args) {
  console.warn(...args);
}

// Web Audio context management
let audioCtx = null;
let decodedAudioBuffer = null;
let frameEnvelopeArray = null; // cached analysis results
let activePreviewSource = null;
let activePreviewAnalyser = null;
let isPreviewPlaying = false;
let previewAnimationId = null;
let previewStartTime = 0;
let previewFreqDataArray = null;
let previewBinStarts = null;
let previewBinEnds = null;
let previewBinInvCounts = null;
let previewVisualAmplitudes = new Float32Array(48);

// Edit State
window.workingAudioBuffer = null;
let keepRanges = []; // Array of {start: 0, end: 0}
let editHistory = [];

// Aspect Ratio Config
let chosenWidth = null;
let chosenHeight = null;

let mp4MuxerPromise = null;

// UI Elements
const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");
const fileInfoContainer = document.getElementById("fileInfoContainer");
const fileName = document.getElementById("fileName");
const fileDuration = document.getElementById("fileDuration");
const durationWarning = document.getElementById("durationWarning");
const decodeError = document.getElementById("decodeError");
const previewCanvas = document.getElementById("previewCanvas");
const renderBtn = document.getElementById("renderBtn");
const progressContainer = document.getElementById("progressContainer");
const progressLabel = document.getElementById("progressLabel");
const progressPercentage = document.getElementById("progressPercentage");
const progressBarFill = document.getElementById("progressBarFill");
const statusLine = document.getElementById("statusLine");
const downloadContainer = document.getElementById("downloadContainer");
const downloadVideo = document.getElementById("downloadVideo");

// Canvas contexts and configurations
const ctxPreview = previewCanvas ? previewCanvas.getContext("2d") : null;

// WeakMap cache for mixDownToMono and analyzeAudio results
const monoCache = new WeakMap();
const linesAnalysisCache = new WeakMap();

// Reusable rect object for drawBars to eliminate per-bar heap allocations
const reusableBarRect = { x: 0, y: 0, width: 0, height: 0, radius: 0 };

// Cached layout parameters and pre-calculated bar X-positions per canvas dimension for drawBars
let cachedBarCanvasW = 0;
let cachedBarCanvasH = 0;
let cachedBarMaxHeight = 0;
let cachedBarMinHeight = 0;
let cachedBarHalfH = 0;
const cachedBarXPositions = new Float32Array(48);

// Helper to mix down audio channels to a single mono Float32Array
function mixDownToMono(audioBuffer) {
  if (!audioBuffer) return new Float32Array(0);

  if (monoCache.has(audioBuffer)) {
    return monoCache.get(audioBuffer);
  }

  const numChannels = audioBuffer.numberOfChannels;
  const totalSamples = audioBuffer.length;

  if (numChannels === 1) {
    const mono = audioBuffer.getChannelData(0);
    monoCache.set(audioBuffer, mono);
    return mono;
  }

  const monoSamples = new Float32Array(totalSamples);
  const channels = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  if (numChannels === 2) {
    const c0 = channels[0];
    const c1 = channels[1];
    for (let s = 0; s < totalSamples; s++) {
      monoSamples[s] = (c0[s] + c1[s]) * 0.5;
    }
  } else {
    const invNumChannels = 1 / numChannels;
    const c0 = channels[0];
    for (let s = 0; s < totalSamples; s++) {
      monoSamples[s] = c0[s];
    }
    for (let c = 1; c < numChannels; c++) {
      const channel = channels[c];
      for (let s = 0; s < totalSamples; s++) {
        monoSamples[s] += channel[s];
      }
    }
    for (let s = 0; s < totalSamples; s++) {
      monoSamples[s] *= invNumChannels;
    }
  }

  monoCache.set(audioBuffer, monoSamples);
  return monoSamples;
}

// Helper to update button disabled state, aria-disabled attribute, and tooltip
function setButtonDisabled(btn, isDisabled, disabledTitle = "", enabledTitle = "") {
  if (!btn) return;
  // When no audio is loaded, keep the button clickable (aria-disabled only) so
  // tapping it can smoothly scroll users back up to the upload section.
  const keepClickable = isDisabled && !window.workingAudioBuffer;
  btn.disabled = keepClickable ? false : isDisabled;
  btn.setAttribute("aria-disabled", isDisabled ? "true" : "false");
  const title = isDisabled ? disabledTitle : enabledTitle;
  if (title) {
    btn.setAttribute("title", title);
  } else {
    btn.removeAttribute("title");
  }
}

// Helper to format duration in mm:ss
function formatDuration(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

// Helper to format duration in mm:ss.s for trim handles
function formatDurationDetailed(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  const ms = Math.floor((seconds % 1) * 10).toString();
  return `${m}:${s}.${ms}`;
}

// Build the working audio buffer from decodedAudioBuffer based on keepRanges
function buildWorkingAudioBuffer() {
  if (!decodedAudioBuffer) return null;
  if (
    keepRanges.length === 0 ||
    (keepRanges.length === 1 &&
      keepRanges[0].start === 0 &&
      keepRanges[0].end === decodedAudioBuffer.duration)
  ) {
    return decodedAudioBuffer;
  }

  const sampleRate = decodedAudioBuffer.sampleRate;
  const numChannels = decodedAudioBuffer.numberOfChannels;

  // Calculate total samples needed
  let totalKeptSamples = 0;
  for (const range of keepRanges) {
    const rangeDuration = range.end - range.start;
    totalKeptSamples += Math.floor(rangeDuration * sampleRate);
  }

  // Create new AudioBuffer
  const newBuffer = audioCtx.createBuffer(numChannels, totalKeptSamples, sampleRate);
  const fadeDuration = 0.008; // 8ms fade
  const fadeSamples = Math.floor(fadeDuration * sampleRate);

  // Performance optimization: Instead of iterating per-sample and executing applyFade()
  // over millions of samples in JS, use bulk TypedArray.prototype.set() for unfaded middle samples
  // and process only the short ~8ms boundary samples for fade-in and fade-out.
  for (let c = 0; c < numChannels; c++) {
    const channelData = decodedAudioBuffer.getChannelData(c);
    const newChannelData = newBuffer.getChannelData(c);

    let destOffset = 0;
    for (const range of keepRanges) {
      const startSample = Math.floor(range.start * sampleRate);
      const endSample = Math.floor(range.end * sampleRate);
      const rangeSamples = endSample - startSample;

      if (rangeSamples <= 0) continue;

      const actualFadeSamples = Math.min(fadeSamples, Math.floor(rangeSamples / 2));

      // 1. Process fade-in boundary samples
      for (let i = 0; i < actualFadeSamples; i++) {
        const sample = channelData[startSample + i];
        newChannelData[destOffset + i] = sample * (i / actualFadeSamples);
      }

      // 2. Bulk memory copy unfaded inner samples using native TypedArray method
      const middleSamplesCount = rangeSamples - 2 * actualFadeSamples;
      if (middleSamplesCount > 0) {
        const middleSrc = channelData.subarray(
          startSample + actualFadeSamples,
          startSample + actualFadeSamples + middleSamplesCount
        );
        newChannelData.set(middleSrc, destOffset + actualFadeSamples);
      }

      // 3. Process fade-out boundary samples
      for (let i = rangeSamples - actualFadeSamples; i < rangeSamples; i++) {
        const sample = channelData[startSample + i];
        const fadeIndex = rangeSamples - 1 - i;
        newChannelData[destOffset + i] = sample * (fadeIndex / actualFadeSamples);
      }

      destOffset += rangeSamples;
    }
  }

  return newBuffer;
}

// Draw symmetric rounded bars matching the equalizer spec
function drawBars(ctx, amplitudes, w, h) {
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, w, h);

  // Performance optimization: Cache canvas layout geometry metrics and pre-calculate individual
  // bar X-positions into a Float32Array per canvas dimension (w, h). This skips redundant floating-point
  // additions, multiplications, and layout recalculations across all 48 bars on every frame during
  // 60 FPS live preview playback and video export rendering (over 500,000 arithmetic operations saved for 3-minute videos).
  if (cachedBarCanvasW !== w || cachedBarCanvasH !== h) {
    cachedBarCanvasW = w;
    cachedBarCanvasH = h;
    const gap = w * 0.006;
    const totalGap = gap * 47;
    const barWidth = (w * 0.82 - totalGap) / 48;
    const stepX = barWidth + gap;
    const startX = (w - (barWidth * 48 + totalGap)) * 0.5;

    cachedBarMaxHeight = h * 0.78;
    cachedBarMinHeight = h * 0.012;
    cachedBarHalfH = h * 0.5;

    reusableBarRect.width = barWidth;
    reusableBarRect.radius = Math.min(barWidth * 0.5, 6);

    for (let i = 0; i < 48; i++) {
      cachedBarXPositions[i] = startX + i * stepX;
    }
  }

  ctx.fillStyle = "#ffffff";

  for (let i = 0; i < 48; i++) {
    const amp = amplitudes[i] || 0;
    const clampedAmp = amp < 0 ? 0 : (amp > 1 ? 1 : amp);
    const barHeight = Math.max(cachedBarMinHeight, clampedAmp * cachedBarMaxHeight);

    reusableBarRect.x = cachedBarXPositions[i];
    reusableBarRect.y = cachedBarHalfH - barHeight * 0.5;
    reusableBarRect.height = barHeight;

    drawRoundedRect(ctx, reusableBarRect);
  }
}



// Helper to draw a rounded rectangle
// Performance optimization: Pre-calculate boundary coordinates once per call
// to eliminate repetitive arithmetic operations in high-frequency frame drawing loops (248 bars rendered per frame across preview, overview, and video export loops).
function drawRoundedRect(ctx, rect) {
  const { x, y, width, height, radius } = rect;
  const xR = x + radius;
  const xw = x + width;
  const xwR = xw - radius;
  const yR = y + radius;
  const yh = y + height;
  const yhR = yh - radius;

  ctx.beginPath();
  ctx.moveTo(xR, y);
  ctx.lineTo(xwR, y);
  ctx.quadraticCurveTo(xw, y, xw, yR);
  ctx.lineTo(xw, yhR);
  ctx.quadraticCurveTo(xw, yh, xwR, yh);
  ctx.lineTo(xR, yh);
  ctx.quadraticCurveTo(x, yh, x, yhR);
  ctx.lineTo(x, yR);
  ctx.quadraticCurveTo(x, y, xR, y);
  ctx.closePath();
  ctx.fill();
}

// Precomputed static idle bars for the preview canvas on start/stop
const idleAmplitudes = new Float32Array(48);
for (let i = 0; i < 48; i++) {
  // Generate a beautiful, symmetric aesthetic wave shape
  const distanceToCenter = Math.abs(i - 23.5) / 24;
  idleAmplitudes[i] = 0.15 + 0.45 * Math.cos(distanceToCenter * Math.PI);
}

function drawIdleState() {
  if (!ctxPreview || !previewCanvas) return;
  drawBars(ctxPreview, idleAmplitudes, previewCanvas.width, previewCanvas.height);
}

// Defer off-opacity 1280x720 idle canvas paint until idle or audio load
if (previewCanvas) {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(drawIdleState, { timeout: 1500 });
  } else {
    setTimeout(drawIdleState, 200);
  }
}

// Handle reliable file click and keyboard gestures
if (dropZone && fileInput) {
  dropZone.addEventListener("click", () => {
    fileInput.click();
  });

  dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("drag-over");
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    if (e.dataTransfer.files.length > 0) {
      handleSelectedFile(e.dataTransfer.files[0]);
    }
  });

  fileInput.addEventListener("change", (e) => {
    if (e.target.files.length > 0) {
      handleSelectedFile(e.target.files[0]);
    }
  });
}

// Process Selected File
function handleSelectedFile(file) {
  decodedAudioBuffer = null;
  frameEnvelopeArray = null;
  chosenWidth = 1280;
  chosenHeight = 720;

  if (fileInfoContainer) fileInfoContainer.classList.add("hidden");
  if (durationWarning) durationWarning.classList.add("hidden");
  if (decodeError) {
    decodeError.textContent = "Could not decode this audio file. Try MP3 or WAV.";
    decodeError.classList.add("hidden");
  }
  setButtonDisabled(renderBtn, true, "Add an audio file to create a video");
  const renderFlowerBtnEl = document.getElementById("renderFlowerBtn");
  if (renderFlowerBtnEl) setButtonDisabled(renderFlowerBtnEl, true, "Add an audio file to create a flower video");
  const renderOrbBtnEl = document.getElementById("renderOrbBtn");
  if (renderOrbBtnEl) setButtonDisabled(renderOrbBtnEl, true, "Add an audio file to create an orb video");
  const renderAuraBtnEl = document.getElementById("renderAuraBtn");
  if (renderAuraBtnEl) setButtonDisabled(renderAuraBtnEl, true, "Add an audio file to create an aura video");

  if (progressContainer) progressContainer.classList.add("hidden");
  if (downloadContainer) downloadContainer.classList.add("hidden");
  if (statusLine) statusLine.classList.add("hidden");

  const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
  const ALLOWED_EXTENSIONS = [".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".weba", ".opus", ".mp4"];
  const fileNameLower = file && file.name ? file.name.toLowerCase() : "";
  const hasAudioExtension = ALLOWED_EXTENSIONS.some((ext) => fileNameLower.endsWith(ext));
  const isAudioType = (file && file.type && file.type.startsWith("audio/")) || hasAudioExtension;

  if (!isAudioType) {
    if (decodeError) {
      decodeError.textContent = "Please select a valid audio file (MP3, WAV, etc.).";
      decodeError.classList.remove("hidden");
    }
    return;
  }

  if (file.size > MAX_FILE_SIZE) {
    if (decodeError) {
      decodeError.textContent = "File size exceeds the 50MB limit.";
      decodeError.classList.remove("hidden");
    }
    return;
  }

  // Show selected info placeholder
  if (fileName) fileName.textContent = file.name;
  if (fileDuration) fileDuration.textContent = "Decoding...";
  if (fileInfoContainer) fileInfoContainer.classList.remove("hidden");

  // Read as ArrayBuffer
  const reader = new FileReader();
  reader.onload = function (e) {
    const arrayBuffer = e.target.result;

    // Create AudioContext lazily
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }

    audioCtx.decodeAudioData(arrayBuffer, (audioBuffer) => {
      decodedAudioBuffer = audioBuffer;
      window.workingAudioBuffer = null;
      keepRanges = [{start: 0, end: audioBuffer.duration}];
      editHistory = [];

      const duration = audioBuffer.duration;
      if (fileDuration) fileDuration.textContent = formatDuration(duration);

      // Warn if duration is > 150 seconds
      if (duration > 150) {
        if (durationWarning) durationWarning.classList.remove("hidden");
      } else {
        if (durationWarning) durationWarning.classList.add("hidden");
      }

      window.workingAudioBuffer = buildWorkingAudioBuffer();
      drawIdleState();

      // Default aspect ratio / dimensions
      chosenWidth = 1280;
      chosenHeight = 720;

      // Enable render buttons for all visualizer styles
      setButtonDisabled(renderBtn, false, "", "Create video");
      if (renderFlowerBtnEl) setButtonDisabled(renderFlowerBtnEl, false, "", "Create video");
      if (renderOrbBtnEl) setButtonDisabled(renderOrbBtnEl, false, "", "Create video");
      if (renderAuraBtnEl) setButtonDisabled(renderAuraBtnEl, false, "", "Create video");

      window.dispatchEvent(new CustomEvent("audioloaded", { detail: { audioBuffer: window.workingAudioBuffer } }));

      // Idle pre-warm Lines audio envelope so Create Video starts immediately
      const bufToWarm = window.workingAudioBuffer;
      if (bufToWarm && !linesAnalysisCache.has(bufToWarm)) {
        const warmTask = () => {
          if (window.workingAudioBuffer === bufToWarm && !linesAnalysisCache.has(bufToWarm)) {
            try {
              analyzeAudio(bufToWarm);
            } catch (err) { /* ignore background warm error */ }
          }
        };
        if (typeof requestIdleCallback === "function") {
          requestIdleCallback(warmTask, { timeout: 1200 });
        } else {
          setTimeout(warmTask, 120);
        }
      }
    }, (err) => {
      logError("Decode Audio Data Error: ", err);
      if (dropZone) {
        dropZone.classList.remove("fx-has-file", "has-file");
      }
      if (fileInfoContainer) fileInfoContainer.classList.add("hidden");
      if (decodeError) decodeError.classList.remove("hidden");
    });
  };

  reader.onerror = function (err) {
    logError("FileReader Error: ", err);
    if (dropZone) {
      dropZone.classList.remove("fx-has-file", "has-file");
    }
    if (fileInfoContainer) fileInfoContainer.classList.add("hidden");
    if (decodeError) decodeError.classList.remove("hidden");
  };

  reader.readAsArrayBuffer(file);
}

// Mix channels to mono and run robust Root Mean Square (RMS) frame extraction
function analyzeAudio(audioBuffer) {
  if (audioBuffer && linesAnalysisCache.has(audioBuffer)) {
    return linesAnalysisCache.get(audioBuffer);
  }
  const duration = audioBuffer.duration;
  const sampleRate = audioBuffer.sampleRate;
  const totalSamples = audioBuffer.length;
  const monoSamples = mixDownToMono(audioBuffer);

  // 60 frames per second logic
  const fps = 60;
  const totalFrames = Math.ceil(duration * fps);
  const samplesPerFrame = sampleRate / fps;

  // Step 1: Compute raw RMS values for 48 bars per frame into a single contiguous Float32Array
  const rawBuffer = new Float32Array(totalFrames * 48);
  let globalMax = 0;

  for (let f = 0; f < totalFrames; f++) {
    const frameStartSample = Math.floor(f * samplesPerFrame);
    const nextFrameStartSample = Math.floor((f + 1) * samplesPerFrame);
    const frameSamplesCount = nextFrameStartSample - frameStartSample;

    // Split the slice into 48 equal segments
    const segmentLength = frameSamplesCount / 48;
    const baseIdx = f * 48;

    let segStart = frameStartSample;
    for (let barIdx = 0; barIdx < 48; barIdx++) {
      const segEnd = Math.floor(frameStartSample + (barIdx + 1) * segmentLength);

      let sumSquares = 0;
      // Performance optimization: Hoist sample count calculation outside inner sample loop.
      // Eliminates millions of redundant count++ operations across PCM audio samples.
      const sampleLimit = segEnd < totalSamples ? segEnd : totalSamples;
      const count = Math.max(0, sampleLimit - segStart);
      for (let s = segStart; s < sampleLimit; s++) {
        const val = monoSamples[s];
        sumSquares += val * val;
      }

      // Root Mean Square
      const rms = count > 0 ? Math.sqrt(sumSquares / count) : 0;
      rawBuffer[baseIdx + barIdx] = rms;

      if (rms > globalMax) {
        globalMax = rms;
      }

      segStart = segEnd;
    }
  }

  const invGlobalMax = globalMax === 0 ? 1 : 1 / globalMax;

  // Step 2: Temporal smoothing window: [f-2, f-1, f, f+1, f+2] per bar, normalized by invGlobalMax
  const smoothedFrames = new Array(totalFrames);
  const flatSmoothed = new Float32Array(totalFrames * 48);

  for (let f = 0; f < totalFrames; f++) {
    const baseIdx = f * 48;
    const minF = Math.max(0, f - 2);
    const maxF = Math.min(totalFrames - 1, f + 2);
    const invCount = 1 / (maxF - minF + 1);
    // Performance optimization: Pre-calculate combined scale factor outside 48-bar loop
    // to reduce 500,000+ per-bar multiplications down to 1 composite multiplication per bar.
    const scaleFactor = invCount * invGlobalMax;

    const startOffset = minF * 48;
    const endOffset = maxF * 48;

    for (let barIdx = 0; barIdx < 48; barIdx++) {
      let sum = 0;
      for (let tfOffset = startOffset; tfOffset <= endOffset; tfOffset += 48) {
        sum += rawBuffer[tfOffset + barIdx];
      }

      flatSmoothed[baseIdx + barIdx] = sum * scaleFactor;
    }
    smoothedFrames[f] = flatSmoothed.subarray(baseIdx, baseIdx + 48);
  }

  if (audioBuffer) {
    linesAnalysisCache.set(audioBuffer, smoothedFrames);
  }
  return smoothedFrames;
}



// Helper to check if AAC audio encoding is supported by the browser WebCodecs API
async function isAACSupported(aacConfig) {
  try {
    if (typeof AudioEncoder !== "undefined" && AudioEncoder.isConfigSupported) {
      const support = await AudioEncoder.isConfigSupported(aacConfig);
      return !!support.supported;
    }
  } catch (e) {
    return false;
  }
  return false;
}

// Helper to check if Opus audio encoding is supported by the browser WebCodecs API
async function isOpusSupported(opusConfig) {
  try {
    if (typeof AudioEncoder !== "undefined" && AudioEncoder.isConfigSupported) {
      const support = await AudioEncoder.isConfigSupported(opusConfig);
      return !!support.supported;
    }
  } catch (e) {
    return false;
  }
  return false;
}

// Render loop that executes fast canvas capture using WebCodecs
async function renderFormat(envelope, width, height, progressCallback, audioBuffer = window.workingAudioBuffer) {
  const exportUtils = window.WaveformExport;
  const fps = 60;
  const totalFrames = envelope.length;

  // Primary path: Off-main-thread OffscreenCanvas + VideoEncoder in dedicated Web Worker
  if (exportUtils && typeof exportUtils.canUseExportWorker === 'function' && exportUtils.canUseExportWorker()) {
    try {
      let flatEnvelope;
      if (totalFrames > 0 && envelope[0] && envelope[0].buffer && envelope[0].buffer.byteLength === totalFrames * 48 * 4) {
        flatEnvelope = new Float32Array(envelope[0].buffer.slice(0));
      } else {
        flatEnvelope = new Float32Array(totalFrames * 48);
        for (let i = 0; i < totalFrames; i++) {
          const row = envelope[i];
          if (row) flatEnvelope.set(row, i * 48);
        }
      }
      const audioPacked = exportUtils.extractAudioChannelsCopy(audioBuffer);
      const transferables = [flatEnvelope.buffer].concat(audioPacked.transferables);
      const workerResult = await exportUtils.runExportWorker(
        {
          mode: 'lines',
          width: width,
          height: height,
          fps: fps,
          totalFrames: totalFrames,
          envelope: flatEnvelope,
          audio: audioPacked.payload
        },
        transferables,
        progressCallback
      );
      return workerResult.blob;
    } catch (workerErr) {
      if (workerErr && workerErr.stage !== 'init') {
        throw workerErr;
      }
      logWarn("Export worker unavailable for Lines, falling back to main thread:", workerErr);
    }
  }

  if (!mp4MuxerPromise) {
    mp4MuxerPromise = import('./vendor/mp4-muxer.js');
  }
  const mp4MuxerModule = await mp4MuxerPromise;
  const Mp4Muxer = mp4MuxerModule.Mp4Muxer || mp4MuxerModule.default || window.Mp4Muxer;

  const offscreenCanvas = document.createElement("canvas");
  offscreenCanvas.width = width;
  offscreenCanvas.height = height;
  const offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false, desynchronized: true }) ||
                       offscreenCanvas.getContext("2d");

  const frameDurationMicros = 1_000_000 / fps;

  const muxerOptions = {
    target: new Mp4Muxer.ArrayBufferTarget(),
    video: {
      codec: 'avc',
      width: width,
      height: height
    },
    fastStart: 'in-memory'
  };

  let selectedAudioCodec = null; // 'aac' or 'opus'
  let encoderAudioCodecString = null; // 'mp4a.40.2' or 'opus'

  if (audioBuffer) {
    if (exportUtils && typeof exportUtils.selectAudioCodec === 'function') {
      const audioChoice = await exportUtils.selectAudioCodec(audioBuffer, false);
      if (audioChoice) {
        selectedAudioCodec = audioChoice.muxerCodec;
        encoderAudioCodecString = audioChoice.encoderCodec;
      }
    } else {
      const aacConfig = {
        codec: 'mp4a.40.2',
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: audioBuffer.numberOfChannels,
        bitrate: 128_000
      };
      if (await isAACSupported(aacConfig)) {
        selectedAudioCodec = 'aac';
        encoderAudioCodecString = 'mp4a.40.2';
      } else {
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
  }

  if (selectedAudioCodec) {
    muxerOptions.audio = {
      codec: selectedAudioCodec,
      numberOfChannels: audioBuffer.numberOfChannels,
      sampleRate: audioBuffer.sampleRate
    };
  }

  const muxer = new Mp4Muxer.Muxer(muxerOptions);

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: e => logError("VideoEncoder error:", e)
  });

  const videoOpts = {
    codec: 'avc1.420034', // Baseline profile, level 5.2 to support 1280x720 and 720x1280
    width: width,
    height: height,
    bitrate: 8_000_000,
    framerate: fps
  };
  if (exportUtils && typeof exportUtils.configureFastVideoEncoder === 'function') {
    await exportUtils.configureFastVideoEncoder(videoEncoder, videoOpts);
  } else {
    videoEncoder.configure(videoOpts);
  }

  // Run audio encoding concurrently with video rendering loop
  let audioPromise = Promise.resolve();
  if (selectedAudioCodec && audioBuffer && exportUtils && typeof exportUtils.startConcurrentAudioEncode === 'function') {
    audioPromise = exportUtils.startConcurrentAudioEncode(audioBuffer, encoderAudioCodecString, muxer, (e) => logError("AudioEncoder error:", e));
  } else if (selectedAudioCodec && audioBuffer) {
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: e => logError("AudioEncoder error:", e)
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

    drawBars(offscreenCtx, envelope[i], width, height);

    const frame = new VideoFrame(offscreenCanvas, {
      timestamp: i * frameDurationMicros,
      duration: frameDurationMicros
    });

    videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
    frame.close();

    if (i % 15 === 0) {
      const progress = Math.min(96, Math.round((i / Math.max(1, totalFrames)) * 96));
      progressCallback(progress);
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
  progressCallback(100);

  const buffer = muxer.target.buffer;
  return new Blob([buffer], { type: 'video/mp4' });
}

// Diagnostic duration safeguard helper
function checkBlobDuration(blob, expectedDurationSec) {
  const videoEl = document.createElement("video");
  videoEl.preload = "metadata";
  videoEl.muted = true;
  videoEl.playsInline = true;

  videoEl.onloadedmetadata = () => {
    const actualDuration = videoEl.duration;
    if (isNaN(actualDuration) || Math.abs(actualDuration - expectedDurationSec) > 0.5) {
      const actualStr = isNaN(actualDuration) ? "NaN" : actualDuration.toFixed(2);
      logWarn(
        `Safeguard warning: Exported video duration (${actualStr}s) differs from source audio duration (${expectedDurationSec.toFixed(2)}s) by more than 0.5s.`
      );
    }
    // Cleanup URL
    URL.revokeObjectURL(videoEl.src);
  };

  videoEl.onerror = () => {
    logWarn("Safeguard warning: Could not load metadata to check video duration.");
    URL.revokeObjectURL(videoEl.src);
  };

  videoEl.src = URL.createObjectURL(blob);
}

// Main Controller Render Trigger
if (renderBtn) renderBtn.addEventListener("click", async () => {
  if (!window.workingAudioBuffer) return;
  if (!chosenWidth || !chosenHeight) {
    chosenWidth = 1280;
    chosenHeight = 720;
  }

  // Reset progress and disable button during render
  setButtonDisabled(renderBtn, true, "Video rendering in progress...");
  if (progressContainer) progressContainer.classList.remove("hidden");
  if (downloadContainer) downloadContainer.classList.add("hidden");
  if (statusLine) statusLine.classList.add("hidden");

  try {
    const duration = window.workingAudioBuffer.duration;

    // Step 1: Run analytical audio decoder (instant when pre-warmed)
    if (!linesAnalysisCache.has(window.workingAudioBuffer)) {
      if (statusLine) {
        statusLine.textContent = "Analyzing audio frequencies...";
        statusLine.classList.remove("hidden");
      }
      await new Promise(r => setTimeout(r, 16));
    }
    frameEnvelopeArray = analyzeAudio(window.workingAudioBuffer);

    const fileExtension = ".mp4";

    if (progressLabel) progressLabel.textContent = "Creating video...";
    if (progressBarFill) progressBarFill.style.width = "0%";
    if (progressPercentage) progressPercentage.textContent = "0%";
    if (progressContainer) progressContainer.setAttribute("aria-valuenow", "0");
    if (statusLine) statusLine.classList.add("hidden");

    const blob = await renderFormat(
      frameEnvelopeArray,
      chosenWidth,
      chosenHeight,
      (progress) => {
        if (progressBarFill) progressBarFill.style.width = `${progress}%`;
        if (progressPercentage) progressPercentage.textContent = `${progress}%`;
        if (progressContainer) progressContainer.setAttribute("aria-valuenow", progress.toString());
      }
    );

    checkBlobDuration(blob, duration);

    if (progressContainer) progressContainer.classList.add("hidden");

    const filenameLabel = chosenWidth === 1280 ? "16x9" : "9x16";

    if (downloadVideo) {
      const targetName = `visualizer-${filenameLabel}${fileExtension}`;
      if (window.WaveformExport && typeof window.WaveformExport.setDownloadBlobUrl === 'function') {
        window.WaveformExport.setDownloadBlobUrl(downloadVideo, blob, targetName, "Download MP4");
      } else {
        downloadVideo.href = URL.createObjectURL(blob);
        downloadVideo.download = targetName;
        downloadVideo.textContent = "Download MP4";
      }
    }

    if (downloadContainer) downloadContainer.classList.remove("hidden");
    if (statusLine) {
      statusLine.textContent = "Video ready.";
      statusLine.classList.remove("hidden");
    }
    if (downloadVideo) {
      downloadVideo.focus();
    }
  } catch (err) {
    logError("Export Error: ", err);
    if (statusLine) {
      statusLine.textContent = `Export failed: ${err.message || "Try another audio file or browser."}`;
      statusLine.classList.remove("hidden");
    }
    if (progressContainer) progressContainer.classList.add("hidden");
  } finally {
    setButtonDisabled(renderBtn, false, "", "Create video");
  }
});

if (downloadVideo) {
  downloadVideo.addEventListener("click", () => {
    statusLine.textContent = "Download started.";
    statusLine.classList.remove("hidden");
  });
}

// Accessibility Live Announcements Observer
(function setupLiveAnnouncements() {
  function init() {
    const liveStatus = document.getElementById("live-status");
    if (!liveStatus) return;

    let lastAnnouncedPercent = -1;
    let isRenderingActive = false;

    function announce(msg) {
      liveStatus.textContent = "";
      setTimeout(() => {
        liveStatus.textContent = msg;
      }, 50);
    }

    const fileNameEl = document.getElementById("fileName");
    if (fileNameEl) {
      const fileObserver = new MutationObserver(() => {
        const name = fileNameEl.textContent.trim();
        if (name && name !== "filename.mp3") {
          announce(`Loaded audio file: ${name}`);
        }
      });
      fileObserver.observe(fileNameEl, { childList: true, characterData: true, subtree: true });
    }

    const progressPercents = [
      document.getElementById("progressPercentage"),
      document.getElementById("flowerProgressPercentage")
    ].filter(Boolean);

    progressPercents.forEach((el) => {
      const progObserver = new MutationObserver(() => {
        const text = el.textContent.trim();
        const match = text.match(/(\d+)%/);
        if (match) {
          const val = parseInt(match[1], 10);
          if (val === 0 && !isRenderingActive) {
            isRenderingActive = true;
            lastAnnouncedPercent = 0;
            announce("Rendering started");
          } else if (isRenderingActive && val > lastAnnouncedPercent) {
            const quarter = Math.floor(val / 25) * 25;
            if (quarter > lastAnnouncedPercent && quarter < 100) {
              lastAnnouncedPercent = quarter;
              announce(`Rendering ${quarter} percent`);
            } else if (val === 100 && lastAnnouncedPercent < 100) {
              lastAnnouncedPercent = 100;
              announce("Rendering 100 percent");
            }
          }
        }
      });
      progObserver.observe(el, { childList: true, characterData: true, subtree: true });
    });

    const statusLines = [
      document.getElementById("statusLine"),
      document.getElementById("flowerStatusLine")
    ].filter(Boolean);

    statusLines.forEach((s) => {
      const statusObserver = new MutationObserver(() => {
        const txt = s.textContent.trim();
        if (txt && !s.classList.contains("hidden")) {
          if (txt.toLowerCase().includes("video ready") || txt.toLowerCase().includes("completed")) {
            announce("Video ready");
            isRenderingActive = false;
            lastAnnouncedPercent = -1;
          } else if (txt.toLowerCase().includes("error") || txt.toLowerCase().includes("failed")) {
            announce(`Export error: ${txt}`);
            isRenderingActive = false;
            lastAnnouncedPercent = -1;
          }
        }
      });
      statusObserver.observe(s, { childList: true, characterData: true, subtree: true, attributes: true });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

// FEATURES:START
(function setupFeaturesGlue() {
  function init() {
    const fileInput = document.getElementById("fileInput");
    const dropZone = document.getElementById("dropZone");
    const renderNote = document.getElementById("fx-render-note");

    function getSelectedStyleInfo() {
      const checked = document.querySelector('input[name="style-choice"]:checked');
      const val = checked ? checked.value : "lines";
      if (val === "flower") return "Flower style";
      if (val === "orb") return "Orb style";
      if (val === "aura") return "Aura style";
      return "Lines style";
    }

    function updateFileAddedState(file) {
      if (!dropZone) return;
      const initialView = dropZone.querySelector(".fx-drop-initial");
      const addedView = dropZone.querySelector(".fx-drop-added");
      const nameEl = dropZone.querySelector(".fx-file-name");

      if (file || window.workingAudioBuffer) {
        dropZone.classList.add("fx-has-file");
        if (initialView) initialView.style.display = "none";
        if (addedView) addedView.style.display = "flex";
        if (nameEl) {
          nameEl.textContent = file ? file.name : (nameEl.textContent || "Audio file loaded");
        }
      } else {
        dropZone.classList.remove("fx-has-file");
        if (initialView) initialView.style.display = "flex";
        if (addedView) addedView.style.display = "none";
        if (nameEl) nameEl.textContent = "";
      }
    }

    function updateHelperNote() {
      if (!renderNote) return;
      if (!window.workingAudioBuffer) {
        renderNote.textContent = "Add an audio file in step 1 to begin.";
      } else {
        const styleName = getSelectedStyleInfo();
        const checked = document.querySelector('input[name="style-choice"]:checked');
        const val = checked ? checked.value : "lines";
        const flowerExt = window.__waveformFlowerExt || "WebM";
        const formatExt = val === "flower" ? flowerExt : "MP4";
        renderNote.textContent = `${styleName}, saved as ${formatExt}.`;
      }
    }

    // Async capability probe so Flower shows accurate MP4 vs WebM container label
    if (typeof window.__waveformFlowerExt === "undefined" && typeof VideoEncoder !== "undefined" && typeof VideoEncoder.isConfigSupported === "function") {
      VideoEncoder.isConfigSupported({
        codec: "avc1.420034",
        width: 1080,
        height: 1080,
        bitrate: 10_000_000,
        framerate: 60
      }).then((res) => {
        window.__waveformFlowerExt = (res && res.supported) ? "MP4" : "WebM";
        updateHelperNote();
      }).catch(() => {
        window.__waveformFlowerExt = "WebM";
      });
    }

    let pendingFile = null;

    if (fileInput) {
      fileInput.addEventListener("change", (e) => {
        pendingFile = (e.target.files && e.target.files[0]) || null;
        if (!pendingFile) updateFileAddedState(null);
      });
    }

    window.addEventListener("audioloaded", () => {
      updateFileAddedState(pendingFile);
      updateHelperNote();
    });

    if (dropZone) {
      dropZone.addEventListener("dragenter", (e) => {
        e.preventDefault();
        dropZone.classList.add("fx-over");
      });
      dropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropZone.classList.add("fx-over");
      });
      dropZone.addEventListener("dragleave", () => {
        dropZone.classList.remove("fx-over");
      });
      dropZone.addEventListener("drop", (e) => {
        dropZone.classList.remove("fx-over");
        pendingFile = (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) || null;
      });
    }

    const radios = document.querySelectorAll('input[name="style-choice"]');
    radios.forEach((radio) => {
      radio.addEventListener("change", (e) => {
        const val = e.target.value;
        const card = document.querySelector(`.style-card[data-style="${val}"]`);
        if (card) {
          card.click();
        }
        updateHelperNote();
      });
    });

    window.addEventListener("stylechange", (e) => {
      const selectedStyle = e.detail && e.detail.style;
      if (selectedStyle) {
        const matchingRadio = document.querySelector(`input[name="style-choice"][value="${selectedStyle}"]`);
        if (matchingRadio && !matchingRadio.checked) {
          matchingRadio.checked = true;
        }
      }
      updateHelperNote();
    });

    const observer = new MutationObserver(() => {
      updateHelperNote();
    });

    const renderBtns = [
      document.getElementById("renderBtn"),
      document.getElementById("renderFlowerBtn"),
      document.getElementById("renderOrbBtn"),
      document.getElementById("renderAuraBtn")
    ].filter(Boolean);

    const uploadBadge = dropZone ? dropZone.querySelector(".drop-icon-badge") : null;
    let scrollFallbackTimer = null;
    let scrollRafId = null;
    let scrollEndHandler = null;

    function cancelPendingGuide() {
      if (scrollFallbackTimer) {
        window.clearTimeout(scrollFallbackTimer);
        scrollFallbackTimer = null;
      }
      if (scrollRafId) {
        window.cancelAnimationFrame(scrollRafId);
        scrollRafId = null;
      }
      if (scrollEndHandler) {
        window.removeEventListener("scrollend", scrollEndHandler);
        scrollEndHandler = null;
      }
    }

    function triggerUploadBadgeWriggle() {
      if (!uploadBadge || window.workingAudioBuffer) return;
      uploadBadge.classList.remove("is-wriggling");
      void uploadBadge.offsetWidth;
      uploadBadge.classList.add("is-wriggling");
    }

    function guideToAudioUpload() {
      const uploadSection = document.getElementById("step-audio");
      const target = uploadSection || dropZone;
      if (!target) return;

      cancelPendingGuide();

      const startY = window.scrollY;
      const rect = target.getBoundingClientRect();
      const rawTargetTop = startY + rect.top - (window.innerHeight - rect.height) * 0.5;
      const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const targetTop = Math.max(0, Math.min(maxScrollY, rawTargetTop));
      const distance = Math.abs(startY - targetTop);

      if (distance <= 4) {
        triggerUploadBadgeWriggle();
        return;
      }

      const finishScroll = () => {
        cancelPendingGuide();
        triggerUploadBadgeWriggle();
      };

      const prefersReducedMotion =
        window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (prefersReducedMotion) {
        window.scrollTo({ top: targetTop, behavior: "auto" });
        triggerUploadBadgeWriggle();
        return;
      }

      if ("onscrollend" in window) {
        scrollEndHandler = () => finishScroll();
        window.addEventListener("scrollend", scrollEndHandler, { once: true });
        scrollFallbackTimer = window.setTimeout(() => {
          finishScroll();
        }, Math.min(2200, Math.max(900, Math.round(distance * 1.4))));
      } else {
        let lastY = startY;
        let stableFrames = 0;
        let startedMoving = false;
        const startedAt = performance.now();

        const checkScroll = () => {
          const curY = window.scrollY;
          if (Math.abs(curY - startY) > 1) startedMoving = true;
          if (Math.abs(curY - lastY) < 0.5) {
            stableFrames++;
          } else {
            stableFrames = 0;
          }
          lastY = curY;

          const elapsed = performance.now() - startedAt;
          if ((startedMoving && stableFrames >= 4) || elapsed >= 1800) {
            finishScroll();
            return;
          }
          scrollRafId = window.requestAnimationFrame(checkScroll);
        };
        scrollRafId = window.requestAnimationFrame(checkScroll);
      }

      window.scrollTo({
        top: targetTop,
        behavior: "smooth"
      });
    }

    if (uploadBadge) {
      uploadBadge.addEventListener("animationend", (e) => {
        if (e.animationName === "upload-wriggle") {
          uploadBadge.classList.remove("is-wriggling");
        }
      });
    }

    renderBtns.forEach((btn) => {
      observer.observe(btn, { attributes: true, attributeFilter: ["disabled", "aria-disabled", "hidden"] });
      btn.addEventListener("click", () => {
        if (!window.workingAudioBuffer && !btn.disabled) {
          guideToAudioUpload();
        }
      });
    });

    const renderStarContainer = document.getElementById("renderStarContainer");
    const githubStarBtn = document.getElementById("githubStarBtn");
    const githubStarThanks = document.getElementById("githubStarThanks");
    const STAR_STORAGE_KEY = "waveform_github_starred";
    const progressTargets = [
      document.getElementById("progressContainer"),
      document.getElementById("flowerProgressContainer")
    ].filter(Boolean);

    function showStarThankYou(persist) {
      if (githubStarBtn) githubStarBtn.classList.add("hidden");
      if (githubStarThanks) githubStarThanks.classList.remove("hidden");
      if (persist) {
        try {
          localStorage.setItem(STAR_STORAGE_KEY, "1");
        } catch (e) { /* ignore storage restrictions */ }
      }
    }

    let hasStarred = false;
    try {
      hasStarred = localStorage.getItem(STAR_STORAGE_KEY) === "1";
    } catch (e) { /* ignore storage restrictions */ }
    if (hasStarred) {
      showStarThankYou(false);
    } else if (githubStarBtn && githubStarThanks) {
      let awaitingStarReturn = false;
      let leftPageAfterStar = false;

      const handleLeave = () => {
        if (awaitingStarReturn) leftPageAfterStar = true;
      };

      const handleReturn = () => {
        if (awaitingStarReturn && leftPageAfterStar) {
          awaitingStarReturn = false;
          leftPageAfterStar = false;
          hasStarred = true;
          showStarThankYou(true);
        }
      };

      githubStarBtn.addEventListener("click", () => {
        if (hasStarred) return;
        awaitingStarReturn = true;
        leftPageAfterStar = false;
      });

      window.addEventListener("blur", handleLeave);
      window.addEventListener("focus", handleReturn);
      window.addEventListener("pageshow", handleReturn);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) handleLeave();
        else handleReturn();
      });
    }

    function syncStarVisibility() {
      if (!renderStarContainer) return;
      const isRendering = progressTargets.some((el) => !el.classList.contains("hidden"));
      renderStarContainer.classList.toggle("hidden", !isRendering);
    }

    if (renderStarContainer && progressTargets.length) {
      const progressObserver = new MutationObserver(syncStarVisibility);
      progressTargets.forEach((el) => {
        progressObserver.observe(el, { attributes: true, attributeFilter: ["class"] });
      });
      syncStarVisibility();
    }

    updateHelperNote();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
// FEATURES:END
