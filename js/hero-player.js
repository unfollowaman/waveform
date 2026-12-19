/* ==========================================================================
   WAVEFORM — HERO AUDIO PLAYER CONTROLLER
   Drives the nested .paper-inset audio transport inside the Hero sheet:
     - Renders the crisp dark-brown symmetrical bar silhouette pre-upload
     - Computes real 38-bar waveform & formatted duration on audioloaded
     - Plays / pauses / seeks window.workingAudioBuffer via Web Audio API
     - Feeds real-time frequency bins to Lines #previewCanvas during playback
   ========================================================================== */
(function () {
  "use strict";

  const HERO_AUDIO_URL = "public/assets/aistudio/hero_section_voice_note_dfc83af3.mp3";
  const HERO_AUDIO_DURATION = 63;

  const BAR_COUNT = 37;
  // Calibrated default waveform shape matching the Waveform reference composition
  const DEFAULT_BARS = [
    0.08, 0.08, 0.08, 0.14, 0.14, 0.30, 0.18, 0.44, 0.56, 0.36,
    0.20, 0.14, 0.24, 0.42, 0.62, 0.78, 0.90, 1.00, 0.88, 0.72,
    0.58, 0.38, 0.22, 0.16, 0.26, 0.34, 0.30, 0.44, 0.36, 0.28,
    0.16, 0.14, 0.10, 0.08, 0.08, 0.08, 0.08
  ];

  let currentBars = DEFAULT_BARS.slice();
  let audioCtx = null;
  let sourceNode = null;
  let analyserNode = null;
  let freqData = null;
  let binStarts = null;
  let binEnds = null;
  let binInv = null;
  let liveBarAmps = new Float32Array(48);

  let isPlaying = false;
  let pauseOffset = 0;
  let playStartTime = 0;
  let rafId = null;
  let activeBuffer = null;

  let sampleAudio = null;
  let samplePlaying = false;
  let sampleRafId = null;

  const playBtn = document.getElementById("heroPlayBtn");
  const playIcon = document.getElementById("heroPlayIcon");
  const pauseIcon = document.getElementById("heroPauseIcon");
  const timeCurrentEl = document.getElementById("heroTimeCurrent");
  const timeTotalEl = document.getElementById("heroTimeTotal");
  const waveformEl = document.getElementById("heroWaveformBars");

  function formatMMSS(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const whole = Math.floor(sec);
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function updateAmbientState() {
    if (!waveformEl) return;
    const hasSampleProgress = !!(sampleAudio && sampleAudio.currentTime > 0);
    waveformEl.classList.toggle("is-ambient", !activeBuffer && !isPlaying && !samplePlaying && !hasSampleProgress);
  }

  function renderWaveformDOM(bars, progressRatio) {
    if (!waveformEl) return;
    const isFresh = waveformEl.children.length !== bars.length;
    if (isFresh) {
      waveformEl.innerHTML = "";
      for (let i = 0; i < bars.length; i++) {
        const bar = document.createElement("span");
        bar.className = "hero-wave-bar";
        waveformEl.appendChild(bar);
      }
    }

    const clampedRatio = Math.max(0, Math.min(1, progressRatio || 0));
    const maxPx = 28;
    const minPx = 3;

    for (let i = 0; i < bars.length; i++) {
      const bar = waveformEl.children[i];
      const amp = Math.max(0.06, Math.min(1, bars[i]));
      const h = Math.round(minPx + amp * (maxPx - minPx));
      bar.style.height = h + "px";

      if (isFresh || !activeBuffer) {
        const maxScale = Math.min(1.65, maxPx / h);
        const low = h > 10 ? 0.42 : 0.65;
        const mid = Math.min(maxScale, 0.78 + ((i * 37) % 29) / 100);
        const high = Math.min(maxScale, h > 16 ? 1.0 : 1.0 + (1 - amp) * 0.62);
        const dur = (1.15 + ((i * 19) % 13) * 0.06).toFixed(2) + "s";
        const delay = (-((i * 0.14) % 1.8)).toFixed(2) + "s";
        bar.style.setProperty("--wave-low", low.toFixed(2));
        bar.style.setProperty("--wave-mid", mid.toFixed(2));
        bar.style.setProperty("--wave-high", high.toFixed(2));
        bar.style.setProperty("--wave-dur", dur);
        bar.style.setProperty("--wave-delay", delay);
      }

      const barPos = (i + 0.5) / bars.length;
      if (clampedRatio > 0 && barPos <= clampedRatio) {
        bar.classList.add("is-played");
      } else {
        bar.classList.remove("is-played");
      }
    }

    updateAmbientState();
  }

  function computeBarsFromBuffer(audioBuffer) {
    if (!audioBuffer || audioBuffer.length === 0) return DEFAULT_BARS.slice();
    const len = audioBuffer.length;
    const channels = audioBuffer.numberOfChannels;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = channels > 1 ? audioBuffer.getChannelData(1) : null;
    const segSize = len / BAR_COUNT;
    const raw = new Float32Array(BAR_COUNT);
    let maxVal = 0;

    for (let i = 0; i < BAR_COUNT; i++) {
      const start = Math.floor(i * segSize);
      const end = Math.min(len, Math.floor((i + 1) * segSize));
      const step = Math.max(1, Math.floor((end - start) / 160));
      let sum = 0;
      let count = 0;
      for (let s = start; s < end; s += step) {
        const v = ch1 ? (ch0[s] + ch1[s]) * 0.5 : ch0[s];
        sum += v * v;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sum / count) : 0;
      raw[i] = rms;
      if (rms > maxVal) maxVal = rms;
    }

    const scale = maxVal > 0 ? 1 / maxVal : 1;
    const out = new Array(BAR_COUNT);
    for (let i = 0; i < BAR_COUNT; i++) {
      out[i] = Math.max(0.08, Math.pow(raw[i] * scale, 0.85));
    }
    return out;
  }

  function setPlayButtonVisual(playing) {
    if (!playBtn) return;
    playBtn.setAttribute("aria-pressed", playing ? "true" : "false");
    playBtn.setAttribute("aria-label", playing ? "Pause audio preview" : "Play audio preview");
    if (playIcon) playIcon.classList.toggle("hidden", playing);
    if (pauseIcon) pauseIcon.classList.toggle("hidden", !playing);
    window.dispatchEvent(new CustomEvent("waveformplayback", { detail: { isPlaying: playing } }));
  }

  function drawLinesLiveFrame() {
    if (!analyserNode) return;
    const previewCanvas = document.getElementById("previewCanvas");
    const linesContainer = document.querySelector(".canvas-container");
    if (!previewCanvas || !linesContainer || linesContainer.classList.contains("is-inactive")) return;
    if (typeof window.drawBars !== "function") return;

    const bins = analyserNode.frequencyBinCount;
    if (!freqData || freqData.length !== bins) {
      freqData = new Uint8Array(bins);
      binStarts = new Int32Array(48);
      binEnds = new Int32Array(48);
      binInv = new Float32Array(48);
      const step = bins / 48;
      for (let i = 0; i < 48; i++) {
        const s = Math.floor(i * step);
        const e = Math.floor((i + 1) * step);
        binStarts[i] = s;
        binEnds[i] = e;
        binInv[i] = e > s ? 1 / ((e - s) * 255) : 0;
      }
    }

    analyserNode.getByteFrequencyData(freqData);
    for (let i = 0; i < 48; i++) {
      let sum = 0;
      for (let b = binStarts[i]; b < binEnds[i]; b++) {
        sum += freqData[b];
      }
      liveBarAmps[i] = sum * binInv[i];
    }

    const cx = previewCanvas.getContext("2d");
    if (cx) {
      window.drawBars(cx, liveBarAmps, previewCanvas.width, previewCanvas.height);
    }
  }

  function stopPlayback(resetOffset) {
    isPlaying = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (sourceNode) {
      try {
        sourceNode.onended = null;
        sourceNode.stop();
      } catch (e) {
        // Ignore already stopped source
      }
      sourceNode.disconnect();
      sourceNode = null;
    }
    if (analyserNode) {
      analyserNode.disconnect();
      analyserNode = null;
    }

    if (resetOffset) {
      pauseOffset = 0;
    }

    const duration = activeBuffer ? activeBuffer.duration : HERO_AUDIO_DURATION;
    const ratio = activeBuffer && duration > 0 ? pauseOffset / duration : 0;
    if (timeCurrentEl) timeCurrentEl.textContent = formatMMSS(pauseOffset);
    renderWaveformDOM(currentBars, ratio);
    setPlayButtonVisual(false);

    if (typeof window.drawIdleState === "function") {
      window.drawIdleState();
    }
  }

  function tickPlayback() {
    if (!isPlaying || !audioCtx || !activeBuffer) return;

    const elapsed = audioCtx.currentTime - playStartTime;
    const currentPos = Math.min(activeBuffer.duration, pauseOffset + elapsed);
    const ratio = activeBuffer.duration > 0 ? currentPos / activeBuffer.duration : 0;

    if (timeCurrentEl) timeCurrentEl.textContent = formatMMSS(currentPos);
    renderWaveformDOM(currentBars, ratio);
    drawLinesLiveFrame();

    if (currentPos >= activeBuffer.duration) {
      stopPlayback(true);
      return;
    }
    rafId = requestAnimationFrame(tickPlayback);
  }

  function startPlayback() {
    const buf = window.workingAudioBuffer;
    if (!buf) {
      const dropZone = document.getElementById("dropZone");
      if (dropZone) {
        dropZone.scrollIntoView({ behavior: "smooth", block: "center" });
        dropZone.focus();
      }
      return;
    }

    activeBuffer = buf;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    if (pauseOffset >= buf.duration) {
      pauseOffset = 0;
    }

    sourceNode = audioCtx.createBufferSource();
    sourceNode.buffer = buf;

    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 256;

    sourceNode.connect(analyserNode);
    analyserNode.connect(audioCtx.destination);

    sourceNode.onended = () => {
      if (isPlaying) {
        stopPlayback(true);
      }
    };

    isPlaying = true;
    playStartTime = audioCtx.currentTime;
    sourceNode.start(0, pauseOffset);
    setPlayButtonVisual(true);
    tickPlayback();
  }

  function pausePlayback() {
    if (!isPlaying || !audioCtx || !activeBuffer) return;
    pauseOffset = Math.min(activeBuffer.duration, pauseOffset + (audioCtx.currentTime - playStartTime));
    stopPlayback(false);
  }

  function getSampleDuration() {
    if (sampleAudio && isFinite(sampleAudio.duration) && sampleAudio.duration > 0) {
      return sampleAudio.duration;
    }
    return HERO_AUDIO_DURATION;
  }

  function tickSamplePlayback() {
    if (!sampleAudio || !samplePlaying) return;
    const dur = getSampleDuration();
    const cur = Math.min(dur, sampleAudio.currentTime || 0);
    const ratio = dur > 0 ? cur / dur : 0;
    if (timeCurrentEl) timeCurrentEl.textContent = formatMMSS(cur);
    renderWaveformDOM(currentBars, ratio);
    sampleRafId = requestAnimationFrame(tickSamplePlayback);
  }

  function stopSamplePlayback(resetPosition) {
    samplePlaying = false;
    if (sampleRafId) {
      cancelAnimationFrame(sampleRafId);
      sampleRafId = null;
    }
    if (sampleAudio) {
      try {
        sampleAudio.pause();
      } catch (e) {
        // Ignore pause error
      }
      if (resetPosition) {
        try {
          sampleAudio.currentTime = 0;
        } catch (e) {
          // Ignore seek before metadata
        }
      }
    }
    if (!activeBuffer) {
      const pos = sampleAudio && !resetPosition ? sampleAudio.currentTime || 0 : 0;
      const dur = getSampleDuration();
      if (timeCurrentEl) timeCurrentEl.textContent = formatMMSS(pos);
      if (timeTotalEl) timeTotalEl.textContent = formatMMSS(dur);
      renderWaveformDOM(currentBars, dur > 0 ? pos / dur : 0);
      setPlayButtonVisual(false);
    }
  }

  function ensureSampleAudio() {
    if (sampleAudio) return sampleAudio;
    // Lazily create HTMLAudioElement only on user gesture; browser streams via HTTP Range chunks (206)
    const audio = new Audio();
    audio.preload = "none";
    audio.src = HERO_AUDIO_URL;

    audio.addEventListener("loadedmetadata", () => {
      if (!activeBuffer && isFinite(audio.duration) && audio.duration > 0 && timeTotalEl) {
        timeTotalEl.textContent = formatMMSS(audio.duration);
      }
    });

    audio.addEventListener("play", () => {
      if (activeBuffer) {
        audio.pause();
        return;
      }
      samplePlaying = true;
      setPlayButtonVisual(true);
      updateAmbientState();
      if (sampleRafId) cancelAnimationFrame(sampleRafId);
      tickSamplePlayback();
    });

    audio.addEventListener("pause", () => {
      if (audio.ended) return;
      samplePlaying = false;
      if (sampleRafId) {
        cancelAnimationFrame(sampleRafId);
        sampleRafId = null;
      }
      if (!activeBuffer) {
        const dur = getSampleDuration();
        const cur = Math.min(dur, audio.currentTime || 0);
        if (timeCurrentEl) timeCurrentEl.textContent = formatMMSS(cur);
        renderWaveformDOM(currentBars, dur > 0 ? cur / dur : 0);
        setPlayButtonVisual(false);
      }
    });

    audio.addEventListener("ended", () => {
      stopSamplePlayback(true);
    });

    audio.addEventListener("error", () => {
      stopSamplePlayback(true);
    });

    sampleAudio = audio;
    return audio;
  }

  function toggleSamplePlayback() {
    const audio = ensureSampleAudio();
    if (samplePlaying || !audio.paused) {
      audio.pause();
      return;
    }
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        stopSamplePlayback(false);
      });
    }
  }

  if (playBtn) {
    playBtn.addEventListener("click", () => {
      if (window.workingAudioBuffer) {
        if (isPlaying) {
          pausePlayback();
        } else {
          startPlayback();
        }
      } else {
        toggleSamplePlayback();
      }
    });
  }

  if (waveformEl) {
    waveformEl.addEventListener("click", (e) => {
      const rect = waveformEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

      if (window.workingAudioBuffer) {
        const wasPlaying = isPlaying;
        stopPlayback(false);
        pauseOffset = frac * window.workingAudioBuffer.duration;
        if (timeCurrentEl) timeCurrentEl.textContent = formatMMSS(pauseOffset);
        renderWaveformDOM(currentBars, frac);
        window.dispatchEvent(new CustomEvent("waveformseek", { detail: { currentTime: pauseOffset } }));
        if (wasPlaying) {
          startPlayback();
        }
        return;
      }

      if (!sampleAudio) return;
      const dur = getSampleDuration();
      const targetTime = frac * dur;
      try {
        sampleAudio.currentTime = targetTime;
      } catch (err) {
        // Ignore seek before metadata ready
      }
      if (timeCurrentEl) timeCurrentEl.textContent = formatMMSS(targetTime);
      renderWaveformDOM(currentBars, frac);
    });
  }

  window.getWaveformPlaybackState = function () {
    let currentTime = pauseOffset;
    if (isPlaying && audioCtx && activeBuffer) {
      currentTime = Math.min(activeBuffer.duration, pauseOffset + (audioCtx.currentTime - playStartTime));
    } else if (!activeBuffer && sampleAudio) {
      currentTime = sampleAudio.currentTime || 0;
    }
    return {
      isPlaying: isPlaying || samplePlaying,
      currentTime: currentTime,
      duration: activeBuffer ? activeBuffer.duration : getSampleDuration(),
      analyserNode: analyserNode,
      hasBuffer: !!window.workingAudioBuffer
    };
  };

  window.addEventListener("audioloaded", (e) => {
    stopSamplePlayback(true);
    stopPlayback(true);
    const buf = (e && e.detail && e.detail.audioBuffer) || window.workingAudioBuffer;
    activeBuffer = buf || null;
    if (activeBuffer) {
      currentBars = computeBarsFromBuffer(activeBuffer);
      if (timeCurrentEl) timeCurrentEl.textContent = "00:00";
      if (timeTotalEl) timeTotalEl.textContent = formatMMSS(activeBuffer.duration);
      renderWaveformDOM(currentBars, 0);
    }
  });

  // Initial decorative waveform state matching the hero voice note (zero audio fetched until Play)
  renderWaveformDOM(currentBars, 0);
  if (timeCurrentEl) timeCurrentEl.textContent = "00:00";
  if (timeTotalEl) timeTotalEl.textContent = formatMMSS(HERO_AUDIO_DURATION);
})();
