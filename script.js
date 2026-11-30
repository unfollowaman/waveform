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
const dropZoneText = document.getElementById("dropZoneText");
const fileInput = document.getElementById("fileInput");
const fileInfoContainer = document.getElementById("fileInfoContainer");
const fileName = document.getElementById("fileName");
const fileDuration = document.getElementById("fileDuration");
const durationWarning = document.getElementById("durationWarning");
const decodeError = document.getElementById("decodeError");
const previewCanvas = document.getElementById("previewCanvas");
const showEditBtn = document.getElementById("showEditBtn");

// Edit UI Elements
const editSection = document.getElementById("editSection");
const originalLengthEl = document.getElementById("originalLength");
const editedLengthEl = document.getElementById("editedLength");
const editDurationWarning = document.getElementById("editDurationWarning");
const editorContainer = document.getElementById("editorContainer");
const overviewCanvas = document.getElementById("overviewCanvas");
const selectionHighlight = document.getElementById("selectionHighlight");
const leftTrimHandle = document.getElementById("leftTrimHandle");
const rightTrimHandle = document.getElementById("rightTrimHandle");
const leftTrimReadout = document.getElementById("leftTrimReadout");
const rightTrimReadout = document.getElementById("rightTrimReadout");
const playheadLine = document.getElementById("playheadLine");
const playheadReadout = document.getElementById("playheadReadout");
const cutSelectedBtn = document.getElementById("cutSelectedBtn");
const undoBtn = document.getElementById("undoBtn");
const resetBtn = document.getElementById("resetBtn");
const continueBtn = document.getElementById("continueBtn");

const ctxOverview = overviewCanvas ? overviewCanvas.getContext("2d") : null;
const playPreviewBtn = document.getElementById("playPreviewBtn");
const renderBtn = document.getElementById("renderBtn");
const progressContainer = document.getElementById("progressContainer");
const progressLabel = document.getElementById("progressLabel");
const progressPercentage = document.getElementById("progressPercentage");
const progressBarFill = document.getElementById("progressBarFill");
const statusLine = document.getElementById("statusLine");
const downloadContainer = document.getElementById("downloadContainer");
const downloadVideo = document.getElementById("downloadVideo");

// Aspect Ratio Cards UI
const aspectRatioSection = document.getElementById("aspectRatioSection");
const card16x9 = document.getElementById("card16x9");
const card9x16 = document.getElementById("card9x16");

// Canvas contexts and configurations
const ctxPreview = previewCanvas.getContext("2d");

// WeakMap cache for mixDownToMono results
const monoCache = new WeakMap();

// Cached Overview waveform amplitudes per AudioBuffer to avoid re-computation during dragging
let cachedOverviewBuffer = null;
let cachedOverviewAmplitudes = null;
let cachedOverviewGlobalMax = 1;
const cachedOverviewBarCenterTimes = new Float32Array(200);

// Cached layout parameters and pre-calculated bar X-positions per canvas dimension for drawOverview
let cachedOverviewCanvasW = 0;
let cachedOverviewCanvasH = 0;
let cachedOverviewMaxBarHeight = 0;
let cachedOverviewMinBarHeight = 0;
let cachedOverviewHalfH = 0;
const cachedOverviewXPositions = new Float32Array(200);

// Reusable rect objects for drawBars and drawOverview to eliminate per-bar heap allocations
const reusableBarRect = { x: 0, y: 0, width: 0, height: 0, radius: 0 };
const reusableOverviewRect = { x: 0, y: 0, width: 0, height: 0, radius: 0 };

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
  btn.disabled = isDisabled;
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

// Draw static overview for edit section (200 bars)
function drawOverview(audioBuffer) {
  if (!audioBuffer || !overviewCanvas) return;

  const w = overviewCanvas.width;
  const h = overviewCanvas.height;

  ctxOverview.fillStyle = "#000000";
  ctxOverview.fillRect(0, 0, w, h);

  const duration = audioBuffer.duration;
  const numBars = 200;

  // Memoize overview 200-bar RMS computation per AudioBuffer
  // During drag moves (handleDragMove), renderEditState triggers drawOverview on every mousemove.
  // Reusing precalculated amplitudes prevents iterating over millions of PCM audio samples on every frame.
  if (cachedOverviewBuffer !== audioBuffer) {
    cachedOverviewBuffer = audioBuffer;
    const totalSamples = audioBuffer.length;
    const monoSamples = mixDownToMono(audioBuffer);
    const samplesPerBar = totalSamples / numBars;
    cachedOverviewAmplitudes = new Float32Array(numBars);
    let globalMax = 0;

    const durationPerBar = duration / numBars;

    for (let i = 0; i < numBars; i++) {
      cachedOverviewBarCenterTimes[i] = (i + 0.5) * durationPerBar;

      const startSample = Math.floor(i * samplesPerBar);
      const endSample = Math.floor((i + 1) * samplesPerBar);
      // Performance optimization: Hoist sample limit and count calculation outside inner loop
      // to eliminate boundary checks and count increments over PCM audio samples.
      const sampleLimit = endSample < totalSamples ? endSample : totalSamples;
      const count = Math.max(0, sampleLimit - startSample);

      let sumSquares = 0;
      for (let s = startSample; s < sampleLimit; s++) {
        const val = monoSamples[s];
        sumSquares += val * val;
      }
      // Performance optimization: Fast path bypass for silent audio frames (sumSquares === 0)
      // Avoids Math.sqrt, division, and max tracking when PCM samples are silent
      let rms = 0;
      if (sumSquares > 0 && count > 0) {
        rms = Math.sqrt(sumSquares / count);
        if (rms > globalMax) globalMax = rms;
      }
      cachedOverviewAmplitudes[i] = rms;
    }

    cachedOverviewGlobalMax = globalMax === 0 ? 1 : globalMax;
  }

  // Performance optimization: Cache overview canvas layout geometry metrics and pre-calculate individual
  // bar X-positions into a Float32Array per canvas dimension (w, h), and reuse pre-calculated bar center
  // times. This eliminates 200 multiplications, additions, and layout recalculations per frame during
  // high-frequency interactive audio trim handle dragging (mousemove/touchmove events).
  if (cachedOverviewCanvasW !== w || cachedOverviewCanvasH !== h) {
    cachedOverviewCanvasW = w;
    cachedOverviewCanvasH = h;
    const gap = w * 0.003;
    const totalGap = gap * (numBars - 1);
    const barWidth = (w - totalGap) / numBars;
    const stepX = barWidth + gap;
    cachedOverviewMaxBarHeight = h * 0.8;
    cachedOverviewMinBarHeight = h * 0.05;
    cachedOverviewHalfH = h * 0.5;

    reusableOverviewRect.width = barWidth;
    reusableOverviewRect.radius = Math.min(barWidth * 0.5, 2);

    for (let i = 0; i < numBars; i++) {
      cachedOverviewXPositions[i] = i * stepX;
    }
  }

  const invOverviewGlobalMax = 1 / cachedOverviewGlobalMax;
  let currentFillColor = null;

  for (let i = 0; i < numBars; i++) {
    const amp = cachedOverviewAmplitudes[i] * invOverviewGlobalMax;
    const barHeight = Math.max(cachedOverviewMinBarHeight, amp * cachedOverviewMaxBarHeight);

    // Check if bar is in kept ranges using pre-calculated bar center time
    const barCenterTime = cachedOverviewBarCenterTimes[i];

    let isKept = false;
    for (const range of keepRanges) {
      if (barCenterTime >= range.start && barCenterTime <= range.end) {
        isKept = true;
        break;
      }
    }

    const targetColor = isKept ? "#ffffff" : "#7a7a76";
    if (currentFillColor !== targetColor) {
      ctxOverview.fillStyle = targetColor;
      currentFillColor = targetColor;
    }

    reusableOverviewRect.x = cachedOverviewXPositions[i];
    reusableOverviewRect.y = cachedOverviewHalfH - barHeight * 0.5;
    reusableOverviewRect.height = barHeight;

    drawRoundedRect(ctxOverview, reusableOverviewRect);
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
  drawBars(ctxPreview, idleAmplitudes, previewCanvas.width, previewCanvas.height);
}

// Set initial size of preview canvas to 1280x720 and draw idle state
previewCanvas.width = 1280;
previewCanvas.height = 720;
drawIdleState();

// Card selection handling
function selectAspectRatio(width, height, cardToSelect, cardToDeselect) {
  if (renderBtn.disabled && decodedAudioBuffer === null) return; // Do not select if rendering or not loaded

  chosenWidth = width;
  chosenHeight = height;

  const selectLabel = cardToSelect === card16x9 ? "16:9 aspect ratio (Landscape)" : "9:16 aspect ratio (Vertical)";
  const deselectLabel = cardToDeselect === card16x9 ? "16:9 aspect ratio (Landscape)" : "9:16 aspect ratio (Vertical)";

  cardToDeselect.classList.remove("selected");
  cardToDeselect.setAttribute("aria-pressed", "false");
  cardToDeselect.setAttribute("aria-label", `Select ${deselectLabel}`);

  cardToSelect.classList.add("selected");
  cardToSelect.setAttribute("aria-pressed", "true");
  cardToSelect.setAttribute("aria-label", `${selectLabel}, selected`);

  // Re-size preview canvas and draw immediately
  previewCanvas.width = chosenWidth;
  previewCanvas.height = chosenHeight;
  drawIdleState();

  // Enable Render Button if we have audio decoded
  if (decodedAudioBuffer) {
    setButtonDisabled(renderBtn, false, "", "Render and download video");
  }
}

const handleAspectKeydown = (e, targetCard, action) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    action();
  } else if (["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    if (targetCard && !targetCard.classList.contains("disabled")) {
      targetCard.focus();
      targetCard.click();
    }
  }
};

if (card16x9) {
  card16x9.addEventListener("click", () => {
    if (card16x9.classList.contains("disabled")) return;
    selectAspectRatio(1280, 720, card16x9, card9x16);
  });
  card16x9.addEventListener("keydown", (e) => {
    if (card16x9.classList.contains("disabled")) return;
    handleAspectKeydown(e, card9x16, () => selectAspectRatio(1280, 720, card16x9, card9x16));
  });
}

if (card9x16) {
  card9x16.addEventListener("click", () => {
    if (card9x16.classList.contains("disabled")) return;
    selectAspectRatio(720, 1280, card9x16, card16x9);
  });
  card9x16.addEventListener("keydown", (e) => {
    if (card9x16.classList.contains("disabled")) return;
    handleAspectKeydown(e, card16x9, () => selectAspectRatio(720, 1280, card9x16, card16x9));
  });
}

// Edit Interaction Logic
let isDraggingLeftHandle = false;
let isDraggingRightHandle = false;
let isDraggingSelection = false;
let dragStartState = null;
let dragTotalDurationWithoutFirst = 0;
let dragTotalDurationWithoutLast = 0;
let selectionStartX = null;
let selectionEndX = null;

// Dimension caching for editorContainer to avoid layout thrashing in event handlers
let cachedEditorRect = null;
let cachedEditorWidth = 0;

function updateEditorDimensions() {
  if (editorContainer) {
    cachedEditorRect = editorContainer.getBoundingClientRect();
    cachedEditorWidth = cachedEditorRect.width || editorContainer.clientWidth;
  }
}

function getEditorWidth() {
  if (!cachedEditorWidth) {
    updateEditorDimensions();
  }
  return cachedEditorWidth;
}

window.addEventListener("resize", updateEditorDimensions);

function updateEditStats() {
  if (!decodedAudioBuffer) return;
  const originalDuration = decodedAudioBuffer.duration;
  let editedDuration = 0;
  for (const range of keepRanges) {
    editedDuration += (range.end - range.start);
  }

  if (originalLengthEl) originalLengthEl.textContent = formatDuration(originalDuration);
  if (editedLengthEl) editedLengthEl.textContent = formatDuration(editedDuration);

  if (editDurationWarning) {
    if (editedDuration > 150) {
      editDurationWarning.classList.remove("hidden");
    } else {
      editDurationWarning.classList.add("hidden");
    }
  }
}

function updateTrimHandles() {
  if (!decodedAudioBuffer || keepRanges.length === 0) return;
  const duration = decodedAudioBuffer.duration;
  const w = getEditorWidth();

  const firstRange = keepRanges[0];
  const lastRange = keepRanges[keepRanges.length - 1];

  const leftPx = (firstRange.start / duration) * w;
  const rightPx = (lastRange.end / duration) * w;

  if (leftTrimHandle) leftTrimHandle.style.left = `${leftPx}px`;
  if (rightTrimHandle) rightTrimHandle.style.left = `${rightPx}px`;

  if (leftTrimReadout) leftTrimReadout.textContent = formatDurationDetailed(firstRange.start);
  if (rightTrimReadout) rightTrimReadout.textContent = formatDurationDetailed(lastRange.end);

  // Update slider ARIA attributes
  if (leftTrimHandle) {
    leftTrimHandle.setAttribute("aria-valuenow", firstRange.start.toFixed(1));
    leftTrimHandle.setAttribute("aria-valuemin", "0");
    const leftMax = firstRange.end - 0.05;
    leftTrimHandle.setAttribute("aria-valuemax", leftMax.toFixed(1));
    leftTrimHandle.setAttribute("aria-valuetext", `${formatDurationDetailed(firstRange.start)} start time`);
  }

  if (rightTrimHandle) {
    rightTrimHandle.setAttribute("aria-valuenow", lastRange.end.toFixed(1));
    const rightMin = lastRange.start + 0.05;
    rightTrimHandle.setAttribute("aria-valuemin", rightMin.toFixed(1));
    rightTrimHandle.setAttribute("aria-valuemax", duration.toFixed(1));
    rightTrimHandle.setAttribute("aria-valuetext", `${formatDurationDetailed(lastRange.end)} end time`);
  }
}

function handleTrimKeydown(e, isLeft) {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
    return;
  }
  if (!decodedAudioBuffer || keepRanges.length === 0) return;

  e.preventDefault();
  const duration = decodedAudioBuffer.duration;
  const step = e.shiftKey ? 1.0 : 0.1;

  saveEditState();

  if (isLeft) {
    let current = keepRanges[0].start;
    let next = current;

    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      next = current - step;
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      next = current + step;
    } else if (e.key === "Home") {
      next = 0;
    } else if (e.key === "End") {
      next = keepRanges[0].end - 0.05;
    }

    const maxStart = Math.max(0, keepRanges[0].end - 0.05);
    keepRanges[0].start = Math.max(0, Math.min(next, maxStart));
  } else {
    const lastIdx = keepRanges.length - 1;
    let current = keepRanges[lastIdx].end;
    let next = current;

    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      next = current - step;
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      next = current + step;
    } else if (e.key === "Home") {
      next = keepRanges[lastIdx].start + 0.05;
    } else if (e.key === "End") {
      next = duration;
    }

    const minEnd = Math.min(duration, keepRanges[lastIdx].start + 0.05);
    keepRanges[lastIdx].end = Math.max(minEnd, Math.min(next, duration));
  }

  renderEditState();
}

if (leftTrimHandle) leftTrimHandle.addEventListener("keydown", (e) => handleTrimKeydown(e, true));
if (rightTrimHandle) rightTrimHandle.addEventListener("keydown", (e) => handleTrimKeydown(e, false));

function renderEditState() {
  updateEditStats();
  updateTrimHandles();
  drawOverview(decodedAudioBuffer);

  setButtonDisabled(undoBtn, editHistory.length === 0, "No edit history to undo", "Undo last audio edit (Ctrl+Z / ⌘Z)");

  const isFull = keepRanges.length === 1 &&
                 keepRanges[0].start === 0 &&
                 keepRanges[0].end === decodedAudioBuffer.duration;
  setButtonDisabled(resetBtn, isFull, "Audio is already at original full length", "Reset audio edits");

  if (decodedAudioBuffer) {
    setButtonDisabled(continueBtn, false, "", "Continue with current audio edits");
    setButtonDisabled(playPreviewBtn, false, "", "Play audio preview");
  }
}

function saveEditState() {
  editHistory.push(JSON.parse(JSON.stringify(keepRanges)));
}

// Mouse / Touch Handlers for Editor
function getCanvasX(e) {
  if (!cachedEditorRect || cachedEditorRect.width === 0) {
    updateEditorDimensions();
  }
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  return Math.max(0, Math.min(clientX - cachedEditorRect.left, cachedEditorRect.width));
}

// Left Handle Drag
if (leftTrimHandle) {
  leftTrimHandle.addEventListener("mousedown", (e) => {
    updateEditorDimensions();
    isDraggingLeftHandle = true;
    dragStartState = JSON.parse(JSON.stringify(keepRanges));
    dragTotalDurationWithoutFirst = 0;
    for (let i = 1; i < keepRanges.length; i++) {
      dragTotalDurationWithoutFirst += keepRanges[i].end - keepRanges[i].start;
    }
    leftTrimHandle.classList.add("dragging");
    e.stopPropagation();
  });
  leftTrimHandle.addEventListener("touchstart", (e) => {
    updateEditorDimensions();
    isDraggingLeftHandle = true;
    dragStartState = JSON.parse(JSON.stringify(keepRanges));
    dragTotalDurationWithoutFirst = 0;
    for (let i = 1; i < keepRanges.length; i++) {
      dragTotalDurationWithoutFirst += keepRanges[i].end - keepRanges[i].start;
    }
    leftTrimHandle.classList.add("dragging");
    e.stopPropagation();
  });
}

if (rightTrimHandle) {
  rightTrimHandle.addEventListener("mousedown", (e) => {
    updateEditorDimensions();
    isDraggingRightHandle = true;
    dragStartState = JSON.parse(JSON.stringify(keepRanges));
    dragTotalDurationWithoutLast = 0;
    for (let i = 0; i < keepRanges.length - 1; i++) {
      dragTotalDurationWithoutLast += keepRanges[i].end - keepRanges[i].start;
    }
    rightTrimHandle.classList.add("dragging");
    e.stopPropagation();
  });
  rightTrimHandle.addEventListener("touchstart", (e) => {
    updateEditorDimensions();
    isDraggingRightHandle = true;
    dragStartState = JSON.parse(JSON.stringify(keepRanges));
    dragTotalDurationWithoutLast = 0;
    for (let i = 0; i < keepRanges.length - 1; i++) {
      dragTotalDurationWithoutLast += keepRanges[i].end - keepRanges[i].start;
    }
    rightTrimHandle.classList.add("dragging");
    e.stopPropagation();
  });
}

if (editorContainer) {
  editorContainer.addEventListener("mousedown", (e) => {
    if (isDraggingLeftHandle || isDraggingRightHandle) return;
    updateEditorDimensions();
    isDraggingSelection = true;
    selectionStartX = getCanvasX(e);
    selectionEndX = selectionStartX;
    updateSelectionHighlight();
  });
  editorContainer.addEventListener("touchstart", (e) => {
    if (isDraggingLeftHandle || isDraggingRightHandle) return;
    updateEditorDimensions();
    isDraggingSelection = true;
    selectionStartX = getCanvasX(e);
    selectionEndX = selectionStartX;
    updateSelectionHighlight();
  });
}

function updateSelectionHighlight() {
  if (selectionStartX === null || selectionEndX === null) {
    selectionHighlight.classList.add("hidden");
    setButtonDisabled(cutSelectedBtn, true, "Drag across waveform timeline to select a region to cut");
    cutSelectedBtn.setAttribute("aria-label", "Cut selected audio range");
    return;
  }

  const minX = Math.min(selectionStartX, selectionEndX);
  const maxX = Math.max(selectionStartX, selectionEndX);
  const width = maxX - minX;

  if (width > 0) {
    selectionHighlight.style.left = `${minX}px`;
    selectionHighlight.style.width = `${width}px`;
    selectionHighlight.classList.remove("hidden");
    setButtonDisabled(cutSelectedBtn, false, "", "Cut selected audio range (Esc to cancel)");
    cutSelectedBtn.setAttribute("aria-label", "Cut selected audio range (Esc to cancel)");
  } else {
    selectionHighlight.classList.add("hidden");
    setButtonDisabled(cutSelectedBtn, true, "Drag across waveform timeline to select a region to cut");
    cutSelectedBtn.setAttribute("aria-label", "Cut selected audio range");
  }
}

function handleDragMove(e) {
  if (!decodedAudioBuffer) return;
  if (!isDraggingLeftHandle && !isDraggingRightHandle && !isDraggingSelection) return;

  const x = getCanvasX(e);

  if (isDraggingLeftHandle) {
    const duration = decodedAudioBuffer.duration;
    const w = getEditorWidth();
    let timePos = (x / w) * duration;
    timePos = Math.max(0, Math.min(timePos, duration));

    let maxStart = keepRanges[0].end - (1 - dragTotalDurationWithoutFirst);
    if (keepRanges.length === 1) {
       maxStart = keepRanges[0].end - 1;
    }
    // Also enforce that the handle doesn't cross the end of its own range
    maxStart = Math.min(maxStart, keepRanges[0].end - 0.05); // ensure start < end
    const newStart = Math.min(timePos, maxStart);
    keepRanges[0].start = Math.max(0, newStart);

    // Auto-update while dragging without saving history
    renderEditState();
  } else if (isDraggingRightHandle) {
    const duration = decodedAudioBuffer.duration;
    const w = getEditorWidth();
    let timePos = (x / w) * duration;
    timePos = Math.max(0, Math.min(timePos, duration));

    let minEnd = keepRanges[keepRanges.length - 1].start + (1 - dragTotalDurationWithoutLast);
    if (keepRanges.length === 1) {
       minEnd = keepRanges[0].start + 1;
    }
    // Also enforce that the handle doesn't cross the start of its own range
    minEnd = Math.max(minEnd, keepRanges[keepRanges.length - 1].start + 0.05); // ensure end > start
    const newEnd = Math.max(timePos, minEnd);
    keepRanges[keepRanges.length - 1].end = Math.min(duration, newEnd);

    // Auto-update while dragging without saving history
    renderEditState();
  } else if (isDraggingSelection) {
    selectionEndX = x;
    updateSelectionHighlight();
  }
}

window.addEventListener("mousemove", handleDragMove);
window.addEventListener("touchmove", handleDragMove, { passive: false });

function stopDragging() {
  if (isDraggingLeftHandle || isDraggingRightHandle) {
    if (dragStartState && JSON.stringify(keepRanges) !== JSON.stringify(dragStartState)) {
      editHistory.push(dragStartState);
    }
    dragStartState = null;
  }

  if (isDraggingLeftHandle) {
    isDraggingLeftHandle = false;
    leftTrimHandle.classList.remove("dragging");
  }
  if (isDraggingRightHandle) {
    isDraggingRightHandle = false;
    rightTrimHandle.classList.remove("dragging");
  }
  if (isDraggingSelection) {
    isDraggingSelection = false;
  }

  renderEditState();
}

window.addEventListener("mouseup", stopDragging);
window.addEventListener("touchend", stopDragging);


// Cut Action
if (cutSelectedBtn) cutSelectedBtn.addEventListener("click", () => {
  if (selectionStartX === null || selectionEndX === null || !decodedAudioBuffer) return;

  saveEditState();

  const w = getEditorWidth();
  const duration = decodedAudioBuffer.duration;

  const minX = Math.min(selectionStartX, selectionEndX);
  const maxX = Math.max(selectionStartX, selectionEndX);

  const selectStart = (minX / w) * duration;
  const selectEnd = (maxX / w) * duration;

  const newRanges = [];

  for (const range of keepRanges) {
    if (selectEnd <= range.start || selectStart >= range.end) {
      // No overlap
      newRanges.push(range);
    } else if (selectStart <= range.start && selectEnd >= range.end) {
      // Fully covered, remove entirely
    } else if (selectStart > range.start && selectEnd < range.end) {
      // Falls entirely inside, split
      newRanges.push({start: range.start, end: selectStart});
      newRanges.push({start: selectEnd, end: range.end});
    } else if (selectStart <= range.start && selectEnd < range.end) {
      // Overlaps beginning, shrink start
      newRanges.push({start: selectEnd, end: range.end});
    } else if (selectStart > range.start && selectEnd >= range.end) {
      // Overlaps end, shrink end
      newRanges.push({start: range.start, end: selectStart});
    }
  }

  // Discard < 0.05s
  keepRanges = newRanges.filter(r => (r.end - r.start) >= 0.05);

  // Clear selection
  selectionStartX = null;
  selectionEndX = null;
  updateSelectionHighlight();

  renderEditState();
});

if (undoBtn) undoBtn.addEventListener("click", () => {
  if (editHistory.length > 0) {
    keepRanges = editHistory.pop();
    selectionStartX = null;
    selectionEndX = null;
    updateSelectionHighlight();
    renderEditState();
  }
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (editSection && !editSection.classList.contains("hidden") && selectionStartX !== null) {
      selectionStartX = null;
      selectionEndX = null;
      updateSelectionHighlight();
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
    const activeEl = document.activeElement;
    const isInput = activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.isContentEditable);
    if (!isInput && editSection && !editSection.classList.contains("hidden") && undoBtn && !undoBtn.disabled) {
      e.preventDefault();
      undoBtn.click();
    }
  }
});

if (resetBtn) resetBtn.addEventListener("click", () => {
  if (decodedAudioBuffer) {
    editHistory = [];
    keepRanges = [{start: 0, end: decodedAudioBuffer.duration}];
    selectionStartX = null;
    selectionEndX = null;
    updateSelectionHighlight();
    renderEditState();
  }
});

if (showEditBtn) showEditBtn.addEventListener("click", () => {
  editSection.classList.remove("hidden");
  showEditBtn.classList.add("hidden");
  showEditBtn.setAttribute("aria-expanded", "true");
  aspectRatioSection.classList.add("hidden"); // Optional, hide aspect ratio while editing
  setButtonDisabled(renderBtn, true, "Finish editing audio and click Continue to render");
  updateEditorDimensions();
  if (playPreviewBtn) {
    playPreviewBtn.focus();
  }
});

// Handle reliable file click and keyboard gestures
dropZone.addEventListener("click", (e) => {
  // Mobile browsers can block file inputs if triggered within async calls
  // Keep this direct synchronous call
  fileInput.click();
});

dropZone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fileInput.click();
  }
});

// Drag and drop events
dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("drag-over");
  if (dropZoneText) {
    dropZoneText.textContent = "DROP AUDIO FILE HERE";
  }
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("drag-over");
  if (dropZoneText) {
    dropZoneText.textContent = decodedAudioBuffer
      ? "DRAG & DROP NEW AUDIO FILE OR CLICK TO REPLACE"
      : "Drag & drop your files here";
  }
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  if (dropZoneText) {
    dropZoneText.textContent = decodedAudioBuffer
      ? "DRAG & DROP NEW AUDIO FILE OR CLICK TO REPLACE"
      : "Drag & drop your files here";
  }

  if (e.dataTransfer.files.length > 0) {
    handleSelectedFile(e.dataTransfer.files[0]);
  }
});

fileInput.addEventListener("change", (e) => {
  if (e.target.files.length > 0) {
    handleSelectedFile(e.target.files[0]);
  }
});

// Process Selected File
function handleSelectedFile(file) {
  // Reset previous state
  stopPreview();
  decodedAudioBuffer = null;
  frameEnvelopeArray = null;
  chosenWidth = null;
  chosenHeight = null;
  if (card16x9) card16x9.classList.remove("selected", "disabled");
  if (card9x16) card9x16.classList.remove("selected", "disabled");
  if (showEditBtn) showEditBtn.classList.add("hidden");
  if (editSection) editSection.classList.add("hidden");

  if (fileInfoContainer) fileInfoContainer.classList.add("hidden");
  if (durationWarning) durationWarning.classList.add("hidden");
  if (decodeError) {
    decodeError.textContent = "Could not decode this audio file. Try MP3 or WAV.";
    decodeError.classList.add("hidden");
  }
  setButtonDisabled(playPreviewBtn, true, "Load an audio file to play preview");
  setButtonDisabled(renderBtn, true, "Select 16:9 or 9:16 aspect ratio format to render");
  const renderFlowerBtnEl = document.getElementById("renderFlowerBtn");
  if (renderFlowerBtnEl) setButtonDisabled(renderFlowerBtnEl, true, "Load an audio file and choose aspect ratio to render flower video");
  const renderOrbBtnEl = document.getElementById("renderOrbBtn");
  if (renderOrbBtnEl) setButtonDisabled(renderOrbBtnEl, true, "Load an audio file and choose aspect ratio to render orb video");

  if (progressContainer) progressContainer.classList.add("hidden");
  if (downloadContainer) downloadContainer.classList.add("hidden");
  if (statusLine) statusLine.classList.add("hidden");
  if (aspectRatioSection) aspectRatioSection.classList.add("hidden");

  if (dropZone) dropZone.setAttribute("aria-label", "Upload audio file");

  // File Validation: Type and Size checks
  const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
  const ALLOWED_EXTENSIONS = [".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".weba", ".opus", ".mp4"];
  const fileNameLower = file && file.name ? file.name.toLowerCase() : "";
  const hasAudioExtension = ALLOWED_EXTENSIONS.some((ext) => fileNameLower.endsWith(ext));
  const isAudioType = (file && file.type && file.type.startsWith("audio/")) || hasAudioExtension;

  if (!isAudioType) {
    if (dropZoneText) dropZoneText.textContent = "Drag & drop your files here";
    if (dropZone) dropZone.setAttribute("aria-label", "Upload audio file");
    if (decodeError) {
      decodeError.textContent = "Please select a valid audio file (MP3, WAV, etc.).";
      decodeError.classList.remove("hidden");
    }
    return;
  }

  if (file.size > MAX_FILE_SIZE) {
    if (dropZoneText) dropZoneText.textContent = "Drag & drop your files here";
    if (dropZone) dropZone.setAttribute("aria-label", "Upload audio file");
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

      // Enable Edit Audio button and move straight to Aspect Ratio Section
      renderEditState();
      if (showEditBtn) showEditBtn.classList.remove("hidden");

      if (dropZoneText) {
        dropZoneText.textContent = "DRAG & DROP NEW AUDIO FILE OR CLICK TO REPLACE";
      }
      if (dropZone) {
        dropZone.setAttribute("aria-label", "Replace audio file");
      }

      window.workingAudioBuffer = buildWorkingAudioBuffer();
      if (aspectRatioSection) aspectRatioSection.classList.remove("hidden");

      // Default aspect ratio / dimensions
      chosenWidth = 1280;
      chosenHeight = 720;

      // Enable render buttons for all visualizer styles
      setButtonDisabled(renderBtn, false, "", "Render and download video");
      if (renderFlowerBtnEl) setButtonDisabled(renderFlowerBtnEl, false, "", "Render flower video and download");
      if (renderOrbBtnEl) setButtonDisabled(renderOrbBtnEl, false, "", "Render orb video and download");

      if (playPreviewBtn) setButtonDisabled(playPreviewBtn, false, "", "Play audio preview");

      window.dispatchEvent(new CustomEvent("audioloaded", { detail: { audioBuffer: window.workingAudioBuffer } }));

      if (showEditBtn) {
        showEditBtn.focus();
      }
    }, (err) => {
      logError("Decode Audio Data Error: ", err);
      if (dropZoneText) dropZoneText.textContent = "Drag & drop your files here";
      if (dropZone) dropZone.setAttribute("aria-label", "Upload audio file");
      if (fileInfoContainer) fileInfoContainer.classList.add("hidden");
      if (decodeError) decodeError.classList.remove("hidden");
    });
  };

  reader.onerror = function (err) {
    logError("FileReader Error: ", err);
    if (dropZoneText) dropZoneText.textContent = "Drag & drop your files here";
    if (dropZone) dropZone.setAttribute("aria-label", "Upload audio file");
    if (fileInfoContainer) fileInfoContainer.classList.add("hidden");
    if (decodeError) decodeError.classList.remove("hidden");
  };

  reader.readAsArrayBuffer(file);
}

// Mix channels to mono and run robust Root Mean Square (RMS) frame extraction
function analyzeAudio(audioBuffer) {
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

      // Performance optimization: Fast path bypass for silent audio segments (sumSquares === 0)
      // Avoids Math.sqrt, division, and max tracking when PCM samples are silent
      let rms = 0;
      if (sumSquares > 0 && count > 0) {
        rms = Math.sqrt(sumSquares / count);
        if (rms > globalMax) {
          globalMax = rms;
        }
      }
      rawBuffer[baseIdx + barIdx] = rms;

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

  return smoothedFrames;
}

// Live Preview Logic
if (playPreviewBtn) {
  playPreviewBtn.addEventListener("click", () => {
    if (isPreviewPlaying) {
      stopPreview();
    } else {
      startPreview();
    }
  });
}

// Custom helper to safely check state
function startPreview() {
  if (!decodedAudioBuffer) return;

  const bufferToPlay = buildWorkingAudioBuffer();

  // Context must be in running state (mobile gesture safety)
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }

  // Set up source node
  activePreviewSource = audioCtx.createBufferSource();
  activePreviewSource.buffer = bufferToPlay;

  // Set up analyser
  activePreviewAnalyser = audioCtx.createAnalyser();
  activePreviewAnalyser.fftSize = 256; // 128 frequency bins

  // Connect components
  activePreviewSource.connect(activePreviewAnalyser);
  activePreviewAnalyser.connect(audioCtx.destination);

  isPreviewPlaying = true;
  if (playPreviewBtn) {
    playPreviewBtn.textContent = "STOP PREVIEW";
    playPreviewBtn.setAttribute("aria-pressed", "true");
    playPreviewBtn.setAttribute("aria-label", "Stop audio preview");
  }

  // Revert preview on natural audio completion
  activePreviewSource.onended = () => {
    if (isPreviewPlaying) {
      stopPreview();
    }
  };

  activePreviewSource.start(0);
  previewStartTime = audioCtx.currentTime;
  runPreviewLoop();
}

function stopPreview() {
  isPreviewPlaying = false;
  if (playPreviewBtn) {
    playPreviewBtn.textContent = "PLAY PREVIEW";
    playPreviewBtn.setAttribute("aria-pressed", "false");
    playPreviewBtn.setAttribute("aria-label", "Play audio preview");
  }
  if (playheadLine) {
    playheadLine.classList.add("hidden");
  }

  if (activePreviewSource) {
    try {
      activePreviewSource.stop();
    } catch (e) {
      // already stopped or not started
    }
    activePreviewSource = null;
  }

  if (activePreviewAnalyser) {
    activePreviewAnalyser = null;
  }

  if (previewAnimationId) {
    cancelAnimationFrame(previewAnimationId);
    previewAnimationId = null;
  }

  drawIdleState();
}

function runPreviewLoop() {
  if (!isPreviewPlaying || !activePreviewAnalyser) return;

  if (audioCtx && activePreviewSource && decodedAudioBuffer) {
    const elapsed = audioCtx.currentTime - previewStartTime;
    let mappedTime = elapsed;

    // Map elapsed time through keepRanges to original timeline position
    let accumulatedDur = 0;
    let found = false;
    for (const range of keepRanges) {
      const rangeDur = range.end - range.start;
      if (mappedTime <= accumulatedDur + rangeDur) {
        mappedTime = range.start + (mappedTime - accumulatedDur);
        found = true;
        break;
      }
      accumulatedDur += rangeDur;
    }
    if (!found) {
      mappedTime = keepRanges[keepRanges.length - 1].end;
    }

    // Position playhead on overview
    const duration = decodedAudioBuffer.duration;
    const w = getEditorWidth();
    const leftPx = (mappedTime / duration) * w;
    playheadLine.style.left = `${leftPx}px`;
    if (playheadReadout) {
      playheadReadout.textContent = formatDurationDetailed(mappedTime);
    }
    playheadLine.classList.remove("hidden");
  }

  // Frequency analysis details: get Byte Frequency Data
  const bufferLength = activePreviewAnalyser.frequencyBinCount; // 128
  if (!previewFreqDataArray || previewFreqDataArray.length !== bufferLength) {
    previewFreqDataArray = new Uint8Array(bufferLength);
    previewBinStarts = new Int32Array(48);
    previewBinEnds = new Int32Array(48);
    previewBinInvCounts = new Float32Array(48);
    const binsPerBar = bufferLength / 48;
    for (let i = 0; i < 48; i++) {
      const start = Math.floor(i * binsPerBar);
      const end = Math.floor((i + 1) * binsPerBar);
      previewBinStarts[i] = start;
      previewBinEnds[i] = end;
      const binCount = end - start;
      previewBinInvCounts[i] = binCount > 0 ? 1 / (binCount * 255) : 0;
    }
  }
  activePreviewAnalyser.getByteFrequencyData(previewFreqDataArray);

  // Performance optimization: Pre-multiply inverse count scaling factor (1 / (binCount * 255))
  // during bin precomputation to eliminate loop counter increments, branch checks, and floating-point divisions
  // in the 60 FPS animation loop.
  for (let i = 0; i < 48; i++) {
    const binStart = previewBinStarts[i];
    const binEnd = previewBinEnds[i];

    let sum = 0;
    for (let b = binStart; b < binEnd; b++) {
      sum += previewFreqDataArray[b];
    }

    previewVisualAmplitudes[i] = sum * previewBinInvCounts[i];
  }

  drawBars(ctxPreview, previewVisualAmplitudes, previewCanvas.width, previewCanvas.height);

  previewAnimationId = requestAnimationFrame(runPreviewLoop);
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
  if (!mp4MuxerPromise) {
    mp4MuxerPromise = import('./mp4-muxer.js');
  }
  const mp4MuxerModule = await mp4MuxerPromise;
  const Mp4Muxer = mp4MuxerModule.Mp4Muxer || mp4MuxerModule.default || window.Mp4Muxer;

  const offscreenCanvas = document.createElement("canvas");
  offscreenCanvas.width = width;
  offscreenCanvas.height = height;
  const offscreenCtx = offscreenCanvas.getContext("2d", { willReadFrequently: true });

  const fps = 60;
  const frameDurationMicros = 1_000_000 / fps;
  const totalFrames = envelope.length;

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
    // Check supported audio codecs (defaulting to AAC, fallback to Opus for headless/unsupported builds)
    const aacConfig = {
      codec: 'mp4a.40.2',
      sampleRate: audioBuffer.sampleRate,
      numberOfChannels: audioBuffer.numberOfChannels,
      bitrate: 128_000
    };

    const aacSupported = await isAACSupported(aacConfig);

    if (aacSupported) {
      selectedAudioCodec = 'aac';
      encoderAudioCodecString = 'mp4a.40.2';
    } else {
      const opusConfig = {
        codec: 'opus',
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: audioBuffer.numberOfChannels,
        bitrate: 128_000
      };
      const opusSupported = await isOpusSupported(opusConfig);
      if (opusSupported) {
        selectedAudioCodec = 'opus';
        encoderAudioCodecString = 'opus';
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

  let muxer = new Mp4Muxer.Muxer(muxerOptions);

  let videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: e => logError("VideoEncoder error:", e)
  });

  const videoConfig = {
    codec: 'avc1.420034', // Baseline profile, level 5.2 to support 1280x720 and 720x1280
    width: width,
    height: height,
    bitrate: 8_000_000,
    framerate: fps,
  };
  videoEncoder.configure(videoConfig);

  let audioEncoder = null;
  if (selectedAudioCodec) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: e => logError("AudioEncoder error:", e)
    });

    audioEncoder.configure({
      codec: encoderAudioCodecString,
      sampleRate: audioBuffer.sampleRate,
      numberOfChannels: audioBuffer.numberOfChannels,
      bitrate: 128_000
    });

    // Encode audio chunks from workingAudioBuffer
    const sampleRate = audioBuffer.sampleRate;
    const numChannels = audioBuffer.numberOfChannels;
    const totalAudioFrames = audioBuffer.length;
    const chunkSize = 16384; // 16384 samples per AudioData object to prevent backpressure thrashing
    const maxPcmSamples = numChannels * chunkSize;
    const pcmDataBuffer = new Float32Array(maxPcmSamples);

    // Performance optimization: Pre-retrieve channel data Float32Array views outside chunk loop
    // to avoid hundreds of redundant C++ Web Audio API getChannelData calls during video export.
    const channelDataList = [];
    for (let c = 0; c < numChannels; c++) {
      channelDataList.push(audioBuffer.getChannelData(c));
    }

    statusLine.textContent = "Encoding audio...";
    statusLine.classList.remove("hidden");

    for (let offset = 0; offset < totalAudioFrames; offset += chunkSize) {
      while (audioEncoder.encodeQueueSize > 2) {
        await new Promise(resolve => {
          audioEncoder.addEventListener("dequeue", resolve, { once: true });
        });
      }

      const numFrames = Math.min(chunkSize, totalAudioFrames - offset);
      const pcmData = (numFrames === chunkSize)
        ? pcmDataBuffer
        : pcmDataBuffer.subarray(0, numChannels * numFrames);

      for (let c = 0; c < numChannels; c++) {
        const channelData = channelDataList[c];
        pcmData.set(channelData.subarray(offset, offset + numFrames), c * numFrames);
      }

      const timestampMicros = Math.round((offset / sampleRate) * 1_000_000);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: sampleRate,
        numberOfFrames: numFrames,
        numberOfChannels: numChannels,
        timestamp: timestampMicros,
        data: pcmData
      });

      audioEncoder.encode(audioData);
      audioData.close();

      const audioProgress = Math.min(20, Math.round(((offset + numFrames) / totalAudioFrames) * 20));
      progressCallback(audioProgress);
    }
  }

  statusLine.classList.add("hidden");

  for (let i = 0; i < totalFrames; i++) {
    // Backpressure handling: wait if queue is too large
    while (videoEncoder.encodeQueueSize > 2) {
      await new Promise(resolve => {
        videoEncoder.addEventListener("dequeue", resolve, { once: true });
      });
    }

    // Render frame on offscreen context
    drawBars(offscreenCtx, envelope[i], width, height);

    // Create VideoFrame and encode
    const frame = new VideoFrame(offscreenCanvas, {
      timestamp: i * frameDurationMicros,
      duration: frameDurationMicros
    });

    videoEncoder.encode(frame);
    frame.close();

    if (i % 30 === 0) { // Update progress UI without blocking CPU forever
      const progress = 20 + Math.min(80, Math.round((i / totalFrames) * 80));
      progressCallback(progress);
    }
  }

  progressCallback(100);

  if (audioEncoder) {
    await audioEncoder.flush();
    audioEncoder.close();
  }

  await videoEncoder.flush();
  videoEncoder.close();
  muxer.finalize();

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

// Continue Button Handler
if (continueBtn) continueBtn.addEventListener("click", () => {
  stopPreview();

  // Build the final working buffer to use downstream
  window.workingAudioBuffer = buildWorkingAudioBuffer();

  // Hide edit section, show next steps
  editSection.classList.add("hidden");
  showEditBtn.classList.remove("hidden");
  showEditBtn.setAttribute("aria-expanded", "false");

  // Aspect ratio section and Preview section are active now
  aspectRatioSection.classList.remove("hidden");

  // The downstream renderBtn is disabled until aspect ratio is selected
  // unless an aspect ratio is already chosen.
  if (chosenWidth && chosenHeight) {
    setButtonDisabled(renderBtn, false, "", "Render and download video");
  } else {
    setButtonDisabled(renderBtn, true, "Select 16:9 or 9:16 aspect ratio format to render");
  }

  if (card16x9) {
    card16x9.focus();
  }
});


// Main Controller Render Trigger
if (renderBtn) renderBtn.addEventListener("click", async () => {
  if (!window.workingAudioBuffer) return;
  if (!chosenWidth || !chosenHeight) {
    chosenWidth = 1280;
    chosenHeight = 720;
  }

  // Stop active preview
  stopPreview();

  // Reset progress, disable buttons and aspect cards during render
  setButtonDisabled(renderBtn, true, "Video rendering in progress...");
  if (playPreviewBtn) setButtonDisabled(playPreviewBtn, true, "Video rendering in progress...");
  if (card16x9) card16x9.classList.add("disabled");
  if (card9x16) card9x16.classList.add("disabled");
  if (progressContainer) progressContainer.classList.remove("hidden");
  if (downloadContainer) downloadContainer.classList.add("hidden");
  if (statusLine) statusLine.classList.add("hidden");

  try {
    const duration = window.workingAudioBuffer.duration;

    // Step 1: Run analytical audio decoder (always re-run to ensure edits are applied)
    statusLine.textContent = "Analyzing audio frequencies...";
    statusLine.classList.remove("hidden");

    // Let layout update before blocking CPU slightly
    await new Promise(r => setTimeout(r, 50));
    frameEnvelopeArray = analyzeAudio(window.workingAudioBuffer);

    const fileExtension = ".mp4";

    const ratioLabel = chosenWidth === 1280 ? "16:9" : "9:16";
    progressLabel.textContent = `RENDERING ${ratioLabel} FORMAT...`;
    progressBarFill.style.width = "0%";
    progressPercentage.textContent = "0%";
    progressContainer.setAttribute("aria-valuenow", "0");
    statusLine.classList.add("hidden");

    // Step 2 & 3: Render only the chosen aspect ratio format
    const blob = await renderFormat(
      frameEnvelopeArray,
      chosenWidth,
      chosenHeight,
      (progress) => {
        progressBarFill.style.width = `${progress}%`;
        progressPercentage.textContent = `${progress}%`;
        progressContainer.setAttribute("aria-valuenow", progress.toString());
      }
    );

    let finalBlob = blob;

    // Safeguard duration check
    checkBlobDuration(finalBlob, duration);

    // Render Completed successfully!
    if (progressContainer) progressContainer.classList.add("hidden");

    // Create Download Link
    const url = URL.createObjectURL(finalBlob);
    const filenameLabel = chosenWidth === 1280 ? "16x9" : "9x16";

    if (downloadVideo) {
      downloadVideo.href = url;
      downloadVideo.download = `visualizer-${filenameLabel}${fileExtension}`;
      downloadVideo.textContent = `DOWNLOAD VIDEO (${fileExtension.substring(1).toUpperCase()})`;
    }

    if (downloadContainer) downloadContainer.classList.remove("hidden");
    if (statusLine) {
      statusLine.textContent = "Rendering completed successfully!";
      statusLine.classList.remove("hidden");
    }
    if (downloadVideo) {
      downloadVideo.focus();
    }
  } catch (err) {
    logError("Export Error: ", err);
    if (statusLine) {
      statusLine.textContent = `Error: ${err.message || err}`;
      statusLine.classList.remove("hidden");
    }
    if (progressContainer) progressContainer.classList.add("hidden");
  } finally {
    // Graceful recovery
    setButtonDisabled(renderBtn, false, "", "Render and download video");
    if (playPreviewBtn) setButtonDisabled(playPreviewBtn, false, "", "Play audio preview");
    if (card16x9) card16x9.classList.remove("disabled");
    if (card9x16) card9x16.classList.remove("disabled");
  }
});

if (downloadVideo) {
  downloadVideo.addEventListener("click", () => {
    statusLine.textContent = "Download started!";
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
          if (txt.toLowerCase().includes("completed") || txt.toLowerCase().includes("completed successfully")) {
            announce("Render finished");
            isRenderingActive = false;
            lastAnnouncedPercent = -1;
          } else if (txt.toLowerCase().includes("error") || txt.toLowerCase().includes("failed")) {
            announce(`Rendering error: ${txt}`);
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
        renderNote.textContent = "Add a voice note in step 1 to unlock this.";
      } else {
        const styleName = getSelectedStyleInfo();
        const checked = document.querySelector('input[name="style-choice"]:checked');
        const val = checked ? checked.value : "lines";
        const formatExt = val === "flower" ? "WebM" : "MP4";
        renderNote.textContent = `${styleName}, saved as a ${formatExt}.`;
      }
    }

    if (fileInput) {
      fileInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) {
          updateFileAddedState(e.target.files[0]);
        }
      });
    }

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
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
          updateFileAddedState(e.dataTransfer.files[0]);
        }
      });
    }

    const radios = document.querySelectorAll('input[name="style-choice"]');
    radios.forEach((radio) => {
      radio.addEventListener("change", (e) => {
        const val = e.target.value;
        const card = document.querySelector(`.style-card[data-style="${val}"]`);
        if (card && card.getAttribute("aria-pressed") !== "true") {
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
      document.getElementById("renderOrbBtn")
    ].filter(Boolean);

    renderBtns.forEach((btn) => {
      observer.observe(btn, { attributes: true, attributeFilter: ["disabled", "hidden"] });
    });

    updateHelperNote();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
// FEATURES:END
