(function () {
  'use strict';

  /* ==========================================================================
     WAVEFORM — AURA VISUALIZER (LUMINOUS LIQUID ENERGY + NEON ENERGY RING)
     Real-time audio-reactive WebGL fragment shader renderer with 2D fallback,
     shared hero-player live sync, animated miniature thumbnail, and 1080x1080
     60 FPS H.264 + AAC/Opus WebCodecs MP4 export.
     ========================================================================== */

  const GOLDEN_INV = 1 / 2048;

  // Radix-2 Cooley-Tukey FFT (in-place)
  function fftRadix2(re, im) {
    const n = re.length;
    let j = 0;
    for (let i = 0; i < n - 1; i++) {
      if (i < j) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr;
        const ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
      let k = n >> 1;
      while (k <= j) { j -= k; k >>= 1; }
      j += k;
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const angle = (-2 * Math.PI) / len;
      const wStepR = Math.cos(angle);
      const wStepI = Math.sin(angle);
      for (let i = 0; i < n; i += len) {
        let wR = 1;
        let wI = 0;
        for (let k = 0; k < half; k++) {
          const pos = i + k;
          const match = pos + half;
          const uR = re[pos];
          const uI = im[pos];
          const vR = re[match] * wR - im[match] * wI;
          const vI = re[match] * wI + im[match] * wR;
          re[pos] = uR + vR;
          im[pos] = uI + vI;
          re[match] = uR - vR;
          im[match] = uI - vI;
          const nextWR = wR * wStepR - wI * wStepI;
          const nextWI = wR * wStepI + wI * wStepR;
          wR = nextWR;
          wI = nextWI;
        }
      }
    }
  }

  function yieldToMain() {
    if (typeof requestIdleCallback === 'function') {
      return new Promise(function (resolve) {
        requestIdleCallback(function () { resolve(); }, { timeout: 50 });
      });
    }
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  /* --------------------------------------------------------------------------
     1. OFFLINE AUDIO FEATURE ANALYSIS (5 BANDS + ATTACK/RELEASE SMOOTHING)
     -------------------------------------------------------------------------- */
  const auraAnalysisCache = new WeakMap();

  async function extractAuraMetrics(audioBuffer, totalFrames, fps) {
    if (!audioBuffer || totalFrames <= 0) {
      return [];
    }

    const sampleRate = audioBuffer.sampleRate;
    const totalSamples = audioBuffer.length;
    const samplesPerFrame = sampleRate / fps;

    let mono;
    if (typeof window.mixDownToMono === 'function') {
      mono = window.mixDownToMono(audioBuffer);
    } else if (audioBuffer.numberOfChannels === 1) {
      mono = audioBuffer.getChannelData(0);
    } else {
      mono = new Float32Array(totalSamples);
      const c0 = audioBuffer.getChannelData(0);
      const c1 = audioBuffer.getChannelData(1);
      for (let i = 0; i < totalSamples; i++) {
        mono[i] = (c0[i] + c1[i]) * 0.5;
      }
    }

    // Offload heavy 2048-point FFT extraction to a Web Worker when available
    if (window.WaveformExport && typeof window.WaveformExport.runFftWorker === 'function') {
      try {
        const wRes = await window.WaveformExport.runFftWorker('aura', mono, sampleRate, totalFrames, fps);
        const wFrames = new Array(totalFrames);
        for (let f = 0; f < totalFrames; f++) {
          wFrames[f] = {
            rms: wRes.rms[f],
            bass: wRes.bass[f],
            lowMid: wRes.lowMid[f],
            mid: wRes.mid[f],
            high: wRes.high[f]
          };
        }
        return wFrames;
      } catch (workerErr) {
        // Fallback silently to local loop
      }
    }

    const fftSize = 2048;
    const re = new Float32Array(fftSize);
    const im = new Float32Array(fftSize);
    const hann = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / fftSize));
    }

    const bassLo = Math.max(1, Math.floor((20 * fftSize) / sampleRate));
    const bassHi = Math.min(fftSize / 2, Math.ceil((250 * fftSize) / sampleRate));
    const lowMidLo = Math.max(bassHi + 1, Math.floor((250 * fftSize) / sampleRate));
    const lowMidHi = Math.min(fftSize / 2, Math.ceil((650 * fftSize) / sampleRate));
    const midLo = Math.max(lowMidHi + 1, Math.floor((650 * fftSize) / sampleRate));
    const midHi = Math.min(fftSize / 2, Math.ceil((2500 * fftSize) / sampleRate));
    const highLo = Math.max(midHi + 1, Math.floor((2500 * fftSize) / sampleRate));
    const highHi = Math.min(fftSize / 2, Math.ceil((9000 * fftSize) / sampleRate));

    const rawRms = new Float32Array(totalFrames);
    const rawBass = new Float32Array(totalFrames);
    const rawLowMid = new Float32Array(totalFrames);
    const rawMid = new Float32Array(totalFrames);
    const rawHigh = new Float32Array(totalFrames);

    let maxRms = 1e-4;
    let maxBass = 1e-4;
    let maxLowMid = 1e-4;
    let maxMid = 1e-4;
    let maxHigh = 1e-4;

    let lastYield = performance.now();

    for (let f = 0; f < totalFrames; f++) {
      if ((f & 15) === 0 && performance.now() - lastYield > 22) {
        await yieldToMain();
        lastYield = performance.now();
      }

      const center = Math.floor(f * samplesPerFrame);
      const start = center - (fftSize >> 1);
      let sumSq = 0;

      for (let k = 0; k < fftSize; k++) {
        const sIdx = start + k;
        const val = (sIdx >= 0 && sIdx < totalSamples) ? mono[sIdx] : 0;
        sumSq += val * val;
        re[k] = val * hann[k];
        im[k] = 0;
      }

      const rms = Math.sqrt(sumSq / fftSize);
      rawRms[f] = rms;
      if (rms > maxRms) maxRms = rms;

      fftRadix2(re, im);

      let bSum = 0;
      for (let b = bassLo; b <= bassHi; b++) {
        bSum += Math.sqrt(re[b] * re[b] + im[b] * im[b]) * GOLDEN_INV;
      }
      const bVal = bSum / Math.max(1, bassHi - bassLo + 1);
      rawBass[f] = bVal;
      if (bVal > maxBass) maxBass = bVal;

      let lmSum = 0;
      for (let lm = lowMidLo; lm <= lowMidHi; lm++) {
        lmSum += Math.sqrt(re[lm] * re[lm] + im[lm] * im[lm]) * GOLDEN_INV;
      }
      const lmVal = lmSum / Math.max(1, lowMidHi - lowMidLo + 1);
      rawLowMid[f] = lmVal;
      if (lmVal > maxLowMid) maxLowMid = lmVal;

      let mSum = 0;
      for (let m = midLo; m <= midHi; m++) {
        mSum += Math.sqrt(re[m] * re[m] + im[m] * im[m]) * GOLDEN_INV;
      }
      const mVal = mSum / Math.max(1, midHi - midLo + 1);
      rawMid[f] = mVal;
      if (mVal > maxMid) maxMid = mVal;

      let hSum = 0;
      for (let h = highLo; h <= highHi; h++) {
        hSum += Math.sqrt(re[h] * re[h] + im[h] * im[h]) * GOLDEN_INV;
      }
      const hVal = hSum / Math.max(1, highHi - highLo + 1);
      rawHigh[f] = hVal;
      if (hVal > maxHigh) maxHigh = hVal;
    }

    // Perceptual compression + asymmetrical attack/release smoothing with balanced cross-band floors
    const frames = new Array(totalFrames);
    let sRms = 0;
    let sBass = 0;
    let sLowMid = 0;
    let sMid = 0;
    let sHigh = 0;

    // Preserve dynamic head-room for quiet tracks while preventing ultra-quiet noise floor inflation
    const refRms = Math.max(maxRms, 0.015);
    const refBass = Math.max(maxBass, maxRms * 0.08, 0.004);
    const refLowMid = Math.max(maxLowMid, maxRms * 0.05, 0.003);
    const refMid = Math.max(maxMid, maxRms * 0.035, 0.002);
    const refHigh = Math.max(maxHigh, maxRms * 0.025, 0.0012);

    const comp = function (val, refVal, gamma) {
      const norm = clamp01(val / refVal);
      return Math.pow(norm, gamma);
    };

    for (let f = 0; f < totalFrames; f++) {
      const tRms = comp(rawRms[f], refRms, 0.68);
      const tBass = comp(rawBass[f], refBass, 0.72);
      const tLowMid = comp(rawLowMid[f], refLowMid, 0.74);
      const tMid = comp(rawMid[f], refMid, 0.76);
      const tHigh = comp(rawHigh[f], refHigh, 0.68);

      sRms += (tRms - sRms) * (tRms > sRms ? 0.24 : 0.085);
      sBass += (tBass - sBass) * (tBass > sBass ? 0.28 : 0.080);
      sLowMid += (tLowMid - sLowMid) * (tLowMid > sLowMid ? 0.22 : 0.085);
      sMid += (tMid - sMid) * (tMid > sMid ? 0.20 : 0.075);
      sHigh += (tHigh - sHigh) * (tHigh > sHigh ? 0.26 : 0.100);

      frames[f] = {
        rms: sRms,
        bass: sBass,
        lowMid: sLowMid,
        mid: sMid,
        high: sHigh
      };
    }

    return frames;
  }

  async function analyzeAuraAudio(audioBuffer) {
    if (!audioBuffer) return null;
    if (auraAnalysisCache.has(audioBuffer)) {
      return auraAnalysisCache.get(audioBuffer);
    }

    const fps = 60;
    const duration = audioBuffer.duration;
    const totalFrames = Math.max(1, Math.ceil(duration * fps));
    const metrics = await extractAuraMetrics(audioBuffer, totalFrames, fps);

    function features(t) {
      if (!metrics.length) {
        return { rms: 0, bass: 0, lowMid: 0, mid: 0, high: 0 };
      }
      const fFloat = t * fps;
      const idx0 = Math.max(0, Math.min(metrics.length - 1, Math.floor(fFloat)));
      const idx1 = Math.max(0, Math.min(metrics.length - 1, idx0 + 1));
      const frac = fFloat - Math.floor(fFloat);
      const a = metrics[idx0];
      const b = metrics[idx1];
      return {
        rms: lerp(a.rms, b.rms, frac),
        bass: lerp(a.bass, b.bass, frac),
        lowMid: lerp(a.lowMid, b.lowMid, frac),
        mid: lerp(a.mid, b.mid, frac),
        high: lerp(a.high, b.high, frac)
      };
    }

    const result = {
      fps: fps,
      duration: duration,
      totalFrames: totalFrames,
      metrics: metrics,
      features: features
    };
    auraAnalysisCache.set(audioBuffer, result);
    return result;
  }

  window.analyzeAuraAudio = analyzeAuraAudio;

  /* --------------------------------------------------------------------------
     2. CONTINUOUS STATE ENGINE (IDLE / PLAYBACK / PAUSE / DETERMINISTIC EXPORT)
     -------------------------------------------------------------------------- */
  function createAuraState() {
    return {
      rms: 0.14,
      bass: 0.10,
      lowMid: 0.12,
      mid: 0.16,
      high: 0.12,
      activity: 0.0,       // 0 = idle/paused, 1 = active audio reactivity
      phase: 0.4,          // fluid contour evolution phase
      flowPhase: 0.0,      // internal gradient drift phase
      ringAngle: 0.55,     // subtle ring rotation angle
      morphCycle: 0.0,     // smooth cycle across star -> diamond -> orb -> multi-lobe -> ring
      ringMix: 0.24,       // current ring prominence
      ringArc: 0.62,       // current arc coverage (0.24 .. 1.0)
      coreHeat: 0.42,      // inner white/gold intensity
      coolShift: 0.28,     // indigo/lavender shift on core
      starBias: 0.65       // 4-pointed star emphasis (high early / gentle return)
    };
  }

  function computeIdleBandTarget(t) {
    const breath = 0.5 + 0.5 * Math.sin(t * 0.85);
    return {
      rms: 0.11 + 0.05 * breath,
      bass: 0.07 + 0.05 * Math.sin(t * 0.72 + 0.4),
      lowMid: 0.10 + 0.06 * Math.cos(t * 0.58 + 1.1),
      mid: 0.14 + 0.07 * Math.sin(t * 0.49 + 2.0),
      high: 0.10 + 0.06 * Math.sin(t * 0.93 + 0.8)
    };
  }

  function stepAuraState(state, bandInput, dt, isAudioActive, animateMotion) {
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    const fpsFactor = stepDt * 60;

    // Smoothly blend audio activity when starting/pausing
    const targetActivity = isAudioActive ? 1.0 : 0.0;
    const actRate = isAudioActive ? 0.14 : 0.065;
    state.activity += (targetActivity - state.activity) * (1 - Math.pow(1 - actRate, fpsFactor));

    // Target smoothed frequency bands
    const tRms = clamp01(bandInput.rms);
    const tBass = clamp01(bandInput.bass);
    const tLowMid = clamp01(bandInput.lowMid);
    const tMid = clamp01(bandInput.mid);
    const tHigh = clamp01(bandInput.high);

    const smoothBand = function (cur, tgt, atk, rel) {
      const rate = tgt > cur ? atk : rel;
      return cur + (tgt - cur) * (1 - Math.pow(1 - rate, fpsFactor));
    };

    state.rms = smoothBand(state.rms, tRms, 0.20, 0.065);
    state.bass = smoothBand(state.bass, tBass, 0.24, 0.060);
    state.lowMid = smoothBand(state.lowMid, tLowMid, 0.18, 0.065);
    state.mid = smoothBand(state.mid, tMid, 0.16, 0.060);
    state.high = smoothBand(state.high, tHigh, 0.22, 0.075);

    if (animateMotion) {
      const drive = 0.34 + 0.86 * state.activity;
      state.phase += stepDt * drive * (0.78 + state.lowMid * 1.15 + state.bass * 0.62);
      state.flowPhase += stepDt * drive * (0.58 + state.mid * 1.10);
      state.ringAngle += stepDt * drive * (0.42 + state.high * 0.85 + state.rms * 0.28);
      state.morphCycle += stepDt * drive * (0.55 + state.rms * 0.65);
    }

    // Core illumination responds smoothly to RMS + mid energy without clipping blowouts
    const targetHeat = clamp01(0.18 + state.rms * 0.56 + state.mid * 0.26 - state.ringMix * 0.22);
    state.coreHeat += (targetHeat - state.coreHeat) * (1 - Math.pow(1 - 0.11, fpsFactor));

    // Subtle oscillation between molten gold-orange and cool ice-lavender interior highlight
    const targetCool = clamp01(
      0.24 +
      0.28 * Math.sin(state.flowPhase * 0.72) +
      0.26 * (state.high - state.bass * 0.45)
    );
    state.coolShift += (targetCool - state.coolShift) * (1 - Math.pow(1 - 0.065, fpsFactor));

    // Star/diamond bias morphs organically across 4-point star -> diamond -> round orb -> multi-lobed organic liquid
    const targetStar = clamp01(
      0.40 +
      0.48 * Math.cos(state.morphCycle * 1.05) +
      0.18 * (state.bass - state.lowMid * 0.75)
    );
    state.starBias += (targetStar - state.starBias) * (1 - Math.pow(1 - 0.07, fpsFactor));

    // Ring prominence surges clearly when airy/high frequencies shine or during cyclic halo phases
    const highLift = clamp01(state.high * 1.25 - state.bass * 0.30);
    const waveRing = 0.5 - 0.5 * Math.cos(state.morphCycle * 0.82);
    const targetRingMix = isAudioActive
      ? clamp01(0.16 + highLift * 0.78 + waveRing * 0.36 * (1 - state.bass * 0.35))
      : clamp01(0.24 + 0.20 * waveRing);
    state.ringMix += (targetRingMix - state.ringMix) * (1 - Math.pow(1 - 0.065, fpsFactor));

    // Arc length evolves smoothly from delicate sweeping filament (~30%) to closed glowing ring (~99%)
    const targetArc = isAudioActive
      ? clamp01(0.34 + state.high * 0.48 + state.rms * 0.22 + 0.18 * Math.sin(state.morphCycle * 1.25))
      : 0.74;
    state.ringArc += (targetArc - state.ringArc) * (1 - Math.pow(1 - 0.07, fpsFactor));

    return state;
  }

  /* --------------------------------------------------------------------------
     3. WEBGL SHADER RENDERER (EXACT SDF CONTOUR, PLASMA FIELD & ENERGY RING)
     -------------------------------------------------------------------------- */
  const VERTEX_SHADER = [
    'attribute vec2 aPos;',
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = aPos;',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}'
  ].join('\n');

  const FRAGMENT_SHADER = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform vec2 uResolution;',
    'uniform float uTime;',
    'uniform float uPhase;',
    'uniform float uFlowPhase;',
    'uniform float uRms;',
    'uniform float uBass;',
    'uniform float uLowMid;',
    'uniform float uMid;',
    'uniform float uHigh;',
    'uniform float uCoreHeat;',
    'uniform float uCoolShift;',
    'uniform float uStarBias;',
    'uniform float uRingMix;',
    'uniform float uRingArc;',
    'uniform float uRingAngle;',
    '',
    '#define PI 3.14159265359',
    '#define TAU 6.28318530718',
    '',
    'float smoothHash(vec2 p) {',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',
    '',
    'float valueNoise(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = smoothHash(i);',
    '  float b = smoothHash(i + vec2(1.0, 0.0));',
    '  float c = smoothHash(i + vec2(0.0, 1.0));',
    '  float d = smoothHash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    '',
    'float fbm(vec2 p) {',
    '  float v = 0.0;',
    '  float a = 0.5;',
    '  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);',
    '  for (int i = 0; i < 3; i++) {',
    '    v += a * valueNoise(p);',
    '    p = rot * p * 2.03 + vec2(1.7, 9.2);',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',
    '',
    '// Computes radius R(theta) and analytical dR/dtheta for gradient-corrected SDF',
    'void evalContour(float theta, float baseR, out float R, out float dR) {',
    '  float p = uPhase;',
    '  // State A & diamond: smooth 4-fold contour centered around N/E/S/W',
    '  float starRot = 0.04 * sin(p * 0.45);',
    '  float a4 = mix(0.025, 0.21 + 0.055 * uBass, uStarBias);',
    '  float t4 = 4.0 * (theta - starRot);',
    '  float c4 = cos(t4);',
    '  float s4 = sin(t4);',
    '  // Concave valley pinch for authentic 4-pointed soft star geometry',
    '  float starExtra = 0.16 * uStarBias;',
    '  float h4 = a4 * (c4 + starExtra * cos(2.0 * t4));',
    '  float dh4 = -a4 * (4.0 * s4 + starExtra * 8.0 * sin(2.0 * t4));',
    '',
    '  // Smooth organic oval + asymmetrical multi-lobed liquid blob deformation',
    '  float lobeGain = (1.0 - 0.50 * uStarBias) * (0.52 + 0.95 * uLowMid + 0.48 * uBass);',
    '  float a2 = 0.082 * lobeGain * (0.55 + 0.45 * sin(p * 0.78));',
    '  float p2 = p * 0.92 + 0.4;',
    '  float a3 = 0.095 * lobeGain * (0.50 + 0.50 * cos(p * 0.68 + 1.1));',
    '  float p3 = -p * 0.98 + 1.7;',
    '  float a5 = 0.048 * (0.40 + uLowMid * 0.85 + uHigh * 0.35) * (0.5 + 0.5 * sin(p * 1.2));',
    '  float p5 = p * 1.32 - 0.8;',
    '',
    '  float h2 = a2 * cos(2.0 * theta + p2);',
    '  float dh2 = -2.0 * a2 * sin(2.0 * theta + p2);',
    '  float h3 = a3 * cos(3.0 * theta + p3);',
    '  float dh3 = -3.0 * a3 * sin(3.0 * theta + p3);',
    '  float h5 = a5 * cos(5.0 * theta + p5);',
    '  float dh5 = -5.0 * a5 * sin(5.0 * theta + p5);',
    '',
    '  // Subtle high-frequency contour silk ripple (strictly restrained so contour stays silky)',
    '  float a6 = 0.008 * uHigh * sin(p * 1.7);',
    '  float h6 = a6 * cos(6.0 * theta - p * 1.4);',
    '  float dh6 = -6.0 * a6 * sin(6.0 * theta - p * 1.4);',
    '',
    '  float modSum = 1.0 + h4 + h2 + h3 + h5 + h6;',
    '  float dModSum = dh4 + dh2 + dh3 + dh5 + dh6;',
    '  R = baseR * modSum;',
    '  dR = baseR * dModSum;',
    '}',
    '',
    'float angleDiff(float a, float b) {',
    '  float d = mod(a - b + PI, TAU) - PI;',
    '  return d;',
    '}',
    '',
    'void main() {',
    '  float minDim = min(uResolution.x, uResolution.y);',
    '  vec2 uv = (2.0 * gl_FragCoord.xy - uResolution) / minDim;',
    '',
    '  // Subtle breathing centroid drift',
    '  vec2 centerOffset = vec2(',
    '    0.014 * sin(uFlowPhase * 0.52),',
    '    0.016 * cos(uFlowPhase * 0.44)',
    '  ) * (0.4 + 0.6 * uLowMid);',
    '  vec2 p = uv - centerOffset;',
    '  float r = length(p);',
    '  float theta = atan(p.y, p.x);',
    '',
    '  // Ring-prominent states slightly contract the central plasma into a dark ember core',
    '  float ringStateCollapse = smoothstep(0.66, 0.98, uRingMix);',
    '  float baseR = (0.385 + 0.105 * uRms + 0.115 * uBass) * mix(1.0, 0.72, ringStateCollapse);',
    '',
    '  float R, dR;',
    '  evalContour(theta, baseR, R, dR);',
    '  float invGrad = inversesqrt(1.0 + (dR * dR) / max(r * r, 0.012));',
    '  float d = (r - R) * invGrad;',
    '',
    '  // Smooth organic domain warp for flowing internal liquid gradient',
    '  vec2 q = p / max(baseR, 0.15);',
    '  float n1 = fbm(q * 1.55 + vec2(uFlowPhase * 0.30, -uFlowPhase * 0.22));',
    '  float n2 = fbm(q * 2.25 + vec2(-uFlowPhase * 0.21, uFlowPhase * 0.33) + n1 * 0.75);',
    '',
    '  // Light orientation drifts smoothly inside form (upper red-orange vs lower deep indigo)',
    '  float lightAngle = 1.28 + 0.54 * sin(uFlowPhase * 0.48 + 0.45 * uMid);',
    '  vec2 lightDir = vec2(cos(lightAngle), sin(lightAngle));',
    '  float gradAxis = dot(q, lightDir) + (n2 - 0.5) * (0.62 + 0.38 * uMid);',
    '',
    '  // Deep saturated plasma palette matching reference video',
    '  vec3 colIndigo  = vec3(0.05, 0.07, 0.44);',
    '  vec3 colBlue    = vec3(0.14, 0.28, 0.98);',
    '  vec3 colViolet  = vec3(0.42, 0.15, 0.86);',
    '  vec3 colScarlet = vec3(0.95, 0.13, 0.04);',
    '  vec3 colCoral   = vec3(1.00, 0.35, 0.10);',
    '  vec3 colGold    = vec3(1.00, 0.74, 0.20);',
    '  vec3 colYellow  = vec3(1.00, 0.92, 0.50);',
    '  vec3 colWhite   = vec3(1.00, 0.98, 0.95);',
    '  vec3 colIce     = vec3(0.86, 0.90, 1.00);',
    '',
    '  // Rich warm-to-cool body transition with deep cobalt shadow & fiery vermilion glow',
    '  float warmField = smoothstep(-0.56, 0.68, gradAxis);',
    '  vec3 coolMix = mix(colIndigo, mix(colBlue, colViolet, n1 * 0.72), smoothstep(-0.92, 0.28, gradAxis + 0.28));',
    '  vec3 warmMix = mix(colScarlet, mix(colCoral, colGold, smoothstep(0.24, 0.92, gradAxis + n2 * 0.24)), warmField);',
    '  vec3 plasmaBody = mix(coolMix, warmMix, warmField);',
    '',
    '  // Volumetric localized inner hot core (avoids washing out entire body)',
    '  vec2 hotCenter = lightDir * (0.28 * (1.0 - 0.38 * uCoreHeat));',
    '  float hotDist = length(q - hotCenter + (n2 - 0.5) * 0.22);',
    '  float hotMask = exp(-hotDist * hotDist * mix(4.2, 2.0, uCoreHeat)) * smoothstep(0.06, 0.92, uCoreHeat);',
    '  vec3 hotCoreColor = mix(mix(colGold, colYellow, 0.58), mix(colWhite, colIce, uCoolShift), clamp(uCoreHeat * 1.1, 0.0, 1.0));',
    '  plasmaBody = mix(plasmaBody, hotCoreColor, clamp(hotMask * (0.48 + 0.45 * uCoreHeat), 0.0, 0.92));',
    '',
    '  // Inside vs contour mask (soft glowing edge transition)',
    '  float inside = smoothstep(0.012, -0.014, d);',
    '  float coreOpacity = mix(1.0, 0.16, ringStateCollapse);',
    '',
    '  // Smooth singularity-free vector for rim hue orientation (zero bowtie crease at center)',
    '  vec2 dirSafe = p / max(r, 0.16);',
    '  float rimWarmBias = smoothstep(-0.45, 0.55, dot(dirSafe, lightDir) + (n1 - 0.5) * 0.28);',
    '  vec3 rimColor = mix(mix(colBlue, colViolet, 0.45), mix(colCoral, colWhite, 0.22 * uCoreHeat), rimWarmBias);',
    '  float innerRidge = exp(-pow((d + 0.012) / 0.020, 2.0));',
    '  // Strictly localized contour edge line (zero interior clamping bleed!)',
    '  float outerEdgeLine = exp(-pow(d / 0.014, 2.0));',
    '',
    '  // Controlled 4-tier outer glow halos around contour (d > 0)',
    '  float outD = max(d, 0.0);',
    '  float glowTight   = exp(-outD / (0.020 + 0.010 * uHigh));',
    '  float glowHalo    = exp(-outD / (0.072 + 0.032 * uRms));',
    '  float glowDiffuse = exp(-outD / (0.185 + 0.055 * uRms));',
    '  float glowBlue    = exp(-outD / (0.290 + 0.075 * uBass));',
    '',
    '  vec3 haloColor = mix(mix(colBlue, colViolet, 0.55), mix(colCoral, colScarlet, 0.42), rimWarmBias * (0.65 + 0.35 * uCoreHeat));',
    '  vec3 outerBlueAura = mix(colBlue * 0.9, colViolet * 0.95, 0.45 + 0.35 * n1);',
    '  // Subtle bottom amber whisper on quiet warm-cool states',
    '  float lowerWarmMist = smoothstep(0.3, -0.9, dirSafe.y) * (1.0 - ringStateCollapse) * 0.28;',
    '',
    '  vec3 orbCol = vec3(0.0);',
    '  orbCol += plasmaBody * inside * (0.94 + 0.22 * uRms);',
    '  orbCol += rimColor * innerRidge * (0.62 + 0.42 * uHigh) * (0.35 + 0.65 * inside);',
    '  orbCol += rimColor * outerEdgeLine * (0.55 + 0.32 * uRms);',
    '  orbCol += mix(haloColor, colCoral, 0.28 * uCoreHeat) * glowTight * 0.50;',
    '  orbCol += haloColor * glowHalo * (0.38 + 0.20 * uRms);',
    '  orbCol += mix(outerBlueAura, haloColor, 0.35) * glowDiffuse * 0.22;',
    '  orbCol += outerBlueAura * glowBlue * (0.20 + 0.12 * uBass);',
    '  orbCol += vec3(0.95, 0.45, 0.14) * glowBlue * lowerWarmMist * 0.35;',
    '  orbCol *= coreOpacity;',
    '',
    '  // ------------------------------------------------------------------------',
    '  // NEON ENERGY RING & VARIABLE ARC (Visual Section C coherence)',
    '  // ------------------------------------------------------------------------',
    '  float ringR = (0.53 + 0.045 * uRms + 0.03 * uHigh) * (1.0 + 0.011 * uLowMid * cos(2.0 * theta - 1.3 * uFlowPhase));',
    '  float dRing = abs(r - ringR);',
    '',
    '  // Arc mask: evolves between partial sweeping crescent and near-full ring with subtle top pinch',
    '  float angDist = abs(angleDiff(theta, uRingAngle));',
    '  float halfSpan = PI * clamp(uRingArc, 0.20, 1.0);',
    '  float feather = mix(0.42, 0.15, smoothstep(0.62, 1.0, uRingArc));',
    '  float arcVis = 1.0 - smoothstep(halfSpan - feather, halfSpan + 0.02, angDist);',
    '  // Characteristic top pinch gap when nearly complete (matches 00:24 - 00:27)',
    '  float topPinch = 1.0 - 0.72 * smoothstep(0.84, 1.0, uRingArc) * exp(-pow(angleDiff(theta, uRingAngle + PI) / 0.16, 2.0));',
    '  arcVis *= topPinch;',
    '',
    '  // Dual-hue circumferential transition (warm orange-coral opposite violet-electric-blue)',
    '  float ringPhase = 0.5 + 0.5 * sin(theta - uRingAngle * 0.65 + 0.45 * sin(uFlowPhase * 0.5));',
    '  vec3 ringWarmCol = mix(colCoral, colGold, 0.38 + 0.35 * uHigh);',
    '  vec3 ringCoolCol = mix(colBlue * 1.15, colViolet * 1.1, 0.5);',
    '  vec3 ringCol = mix(ringCoolCol, ringWarmCol, ringPhase);',
    '  vec3 ringAltCol = mix(ringWarmCol, ringCoolCol, ringPhase);',
    '',
    '  // Ultra-thin luminous filament + delicate prismatic double-strand & outer bloom',
    '  float ringFilament = exp(-pow(dRing / (0.0072 + 0.0022 * uHigh), 2.0));',
    '  float ringSecondStrand = exp(-pow(abs(dRing - 0.0075 * sin(theta * 1.0 + uRingAngle)) / 0.0062, 2.0));',
    '  float ringBloomTight = exp(-dRing / 0.026);',
    '  float ringBloomWide = exp(-dRing / (0.105 + 0.032 * uHigh));',
    '',
    '  float ringStrength = smoothstep(0.06, 0.88, uRingMix) * (0.48 + 0.65 * uHigh + 0.32 * uRms);',
    '  vec3 ringTotal = vec3(0.0);',
    '  ringTotal += mix(ringCol, colWhite, 0.52) * ringFilament * 1.35;',
    '  ringTotal += ringAltCol * ringSecondStrand * 0.48;',
    '  ringTotal += ringCol * ringBloomTight * 0.52;',
    '  ringTotal += ringCol * ringBloomWide * (0.30 + 0.18 * uHigh);',
    '  ringTotal *= arcVis * ringStrength;',
    '',
    '  // Combine energy orb + coherent neon ring over deep black void',
    '  vec3 color = orbCol + ringTotal;',
    '',
    '  // Filmic soft shoulder preserves white core highlights while avoiding muddy banding',
    '  color = color / (1.0 + 0.38 * color);',
    '  color = pow(clamp(color, 0.0, 1.0), vec3(0.95));',
    '',
    '  gl_FragColor = vec4(color, 1.0);',
    '}'
  ].join('\n');

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function createWebGLRenderer(canvas, preserveDrawingBuffer) {
    let gl = null;
    const opts = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: !!preserveDrawingBuffer
    };
    try {
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    } catch (e) {
      gl = null;
    }
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return null;

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPosLoc = gl.getAttribLocation(program, 'aPos');
    const uniforms = {
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uPhase: gl.getUniformLocation(program, 'uPhase'),
      uFlowPhase: gl.getUniformLocation(program, 'uFlowPhase'),
      uRms: gl.getUniformLocation(program, 'uRms'),
      uBass: gl.getUniformLocation(program, 'uBass'),
      uLowMid: gl.getUniformLocation(program, 'uLowMid'),
      uMid: gl.getUniformLocation(program, 'uMid'),
      uHigh: gl.getUniformLocation(program, 'uHigh'),
      uCoreHeat: gl.getUniformLocation(program, 'uCoreHeat'),
      uCoolShift: gl.getUniformLocation(program, 'uCoolShift'),
      uStarBias: gl.getUniformLocation(program, 'uStarBias'),
      uRingMix: gl.getUniformLocation(program, 'uRingMix'),
      uRingArc: gl.getUniformLocation(program, 'uRingArc'),
      uRingAngle: gl.getUniformLocation(program, 'uRingAngle')
    };

    function draw(width, height, t, state) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.enableVertexAttribArray(aPosLoc);
      gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

      gl.uniform2f(uniforms.uResolution, width, height);
      gl.uniform1f(uniforms.uTime, t);
      gl.uniform1f(uniforms.uPhase, state.phase);
      gl.uniform1f(uniforms.uFlowPhase, state.flowPhase);
      gl.uniform1f(uniforms.uRms, state.rms);
      gl.uniform1f(uniforms.uBass, state.bass);
      gl.uniform1f(uniforms.uLowMid, state.lowMid);
      gl.uniform1f(uniforms.uMid, state.mid);
      gl.uniform1f(uniforms.uHigh, state.high);
      gl.uniform1f(uniforms.uCoreHeat, state.coreHeat);
      gl.uniform1f(uniforms.uCoolShift, state.coolShift);
      gl.uniform1f(uniforms.uStarBias, state.starBias);
      gl.uniform1f(uniforms.uRingMix, state.ringMix);
      gl.uniform1f(uniforms.uRingArc, state.ringArc);
      gl.uniform1f(uniforms.uRingAngle, state.ringAngle);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    function destroy() {
      const loseExt = gl.getExtension('WEBGL_lose_context');
      gl.deleteBuffer(posBuffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (loseExt) loseExt.loseContext();
    }

    return {
      canvas: canvas,
      draw: draw,
      destroy: destroy
    };
  }

  /* --------------------------------------------------------------------------
     4. CANVAS 2D FALLBACK RENDERER (IF WEBGL IS UNAVAILABLE)
     -------------------------------------------------------------------------- */
  function renderAura2DFallback(ctx, width, height, state) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const minDim = Math.min(width, height);
    const collapse = clamp01((state.ringMix - 0.6) / 0.36);
    const baseR = minDim * (0.20 + 0.06 * state.rms + 0.06 * state.bass) * (1 - 0.28 * collapse);

    // Outer ambient blue-purple glow
    const outerGlow = ctx.createRadialGradient(cx, cy, baseR * 0.35, cx, cy, baseR * 1.9);
    outerGlow.addColorStop(0, 'rgba(255, 72, 24, ' + (0.35 * (1 - 0.7 * collapse)).toFixed(3) + ')');
    outerGlow.addColorStop(0.55, 'rgba(56, 72, 245, 0.28)');
    outerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = outerGlow;
    ctx.fillRect(0, 0, width, height);

    // Closed multi-harmonic organic contour path
    const pts = 72;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= pts; i++) {
      const th = (i / pts) * Math.PI * 2;
      const a4 = lerp(0.025, 0.21 + 0.05 * state.bass, state.starBias);
      const rMod = 1 +
        a4 * Math.cos(4 * th) +
        0.05 * (1 - 0.5 * state.starBias) * (0.4 + state.lowMid) * Math.cos(3 * th - state.phase) +
        0.04 * (0.4 + state.lowMid) * Math.cos(2 * th + state.phase * 0.8);
      const rr = baseR * rMod;
      const x = cx + Math.cos(th) * rr;
      const y = cy + Math.sin(th) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();

    const grad = ctx.createLinearGradient(cx, cy - baseR, cx, cy + baseR);
    grad.addColorStop(0, state.coreHeat > 0.5 ? '#fff7d4' : '#ff4d1a');
    grad.addColorStop(0.5, '#ff5f1f');
    grad.addColorStop(1, '#2634ec');
    ctx.globalAlpha = 1 - 0.8 * collapse;
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = Math.max(2, minDim * 0.012);
    ctx.strokeStyle = 'rgba(255, 110, 60, 0.8)';
    ctx.stroke();
    ctx.restore();

    // Neon energy ring
    if (state.ringMix > 0.1) {
      const ringR = minDim * (0.265 + 0.025 * state.rms);
      const span = Math.PI * 2 * clamp01(state.ringArc);
      const startA = state.ringAngle - span * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, startA, startA + span);
      const rGrad = ctx.createLinearGradient(cx - ringR, cy, cx + ringR, cy);
      rGrad.addColorStop(0, '#ff4d1c');
      rGrad.addColorStop(0.5, '#a878ff');
      rGrad.addColorStop(1, '#4c6cff');
      ctx.globalAlpha = clamp01(state.ringMix * 0.9);
      ctx.strokeStyle = rGrad;
      ctx.lineWidth = Math.max(1.5, minDim * 0.005);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* --------------------------------------------------------------------------
     5. LIVE INTERACTIVE CONTROLLER + SHARED STAGE / THUMBNAIL ENGINE
     -------------------------------------------------------------------------- */
  const auraCanvas = document.getElementById('aura-preview');
  const auraThumbCard = document.querySelector('.style-card[data-style="aura"]');
  const auraThumbCanvas = auraThumbCard ? auraThumbCard.querySelector('.style-thumb-canvas') : null;
  const auraThumbCtx = auraThumbCanvas ? auraThumbCanvas.getContext('2d') : null;
  const renderAuraBtn = document.getElementById('renderAuraBtn');

  let liveRenderer = null;
  let webglAttempted = false;
  let fallback2DCtx = null;

  let isAuraSelected = false;
  let isAuraVisible = true;
  let isPageHidden = document.hidden;
  let animFrameId = null;
  let lastTimestamp = performance.now();
  let lastThumbDrawMs = 0;

  let currentAnalysis = null;
  let liveAnalyserFreq = null;
  const liveState = createAuraState();

  function getLiveRenderer() {
    if (!auraCanvas) return null;
    if (!webglAttempted) {
      webglAttempted = true;
      liveRenderer = createWebGLRenderer(auraCanvas, true);
      if (!liveRenderer) {
        fallback2DCtx = auraCanvas.getContext('2d');
      }
    }
    return liveRenderer;
  }

  function extractLiveAnalyserBands(analyser) {
    if (!analyser) return null;
    const bins = analyser.frequencyBinCount;
    if (!liveAnalyserFreq || liveAnalyserFreq.length !== bins) {
      liveAnalyserFreq = new Uint8Array(bins);
    }
    analyser.getByteFrequencyData(liveAnalyserFreq);
    const sampleRate = analyser.context ? analyser.context.sampleRate : 44100;
    const nyquist = sampleRate * 0.5;
    const hzPerBin = nyquist / bins;

    const avgBand = function (hzLo, hzHi) {
      const s = Math.max(0, Math.floor(hzLo / hzPerBin));
      const e = Math.min(bins - 1, Math.ceil(hzHi / hzPerBin));
      let sum = 0;
      let count = 0;
      for (let i = s; i <= e; i++) {
        sum += liveAnalyserFreq[i];
        count++;
      }
      return count > 0 ? (sum / (count * 255)) : 0;
    };

    const bass = Math.pow(avgBand(20, 250), 0.85);
    const lowMid = Math.pow(avgBand(250, 650), 0.85);
    const mid = Math.pow(avgBand(650, 2500), 0.88);
    const high = Math.pow(avgBand(2500, 9000), 0.82);
    const rms = clamp01(bass * 0.36 + lowMid * 0.28 + mid * 0.24 + high * 0.16);
    return { rms: rms, bass: bass, lowMid: lowMid, mid: mid, high: high };
  }

  function readPlaybackBands(t) {
    const playback = (typeof window.getWaveformPlaybackState === 'function')
      ? window.getWaveformPlaybackState()
      : null;

    if (playback && playback.hasBuffer && playback.isPlaying) {
      let offline = currentAnalysis ? currentAnalysis.features(playback.currentTime) : null;
      let live = playback.analyserNode ? extractLiveAnalyserBands(playback.analyserNode) : null;
      if (offline && live) {
        return {
          active: true,
          bands: {
            rms: lerp(offline.rms, live.rms, 0.42),
            bass: lerp(offline.bass, live.bass, 0.42),
            lowMid: lerp(offline.lowMid, live.lowMid, 0.40),
            mid: lerp(offline.mid, live.mid, 0.40),
            high: lerp(offline.high, live.high, 0.45)
          }
        };
      }
      if (offline || live) {
        return { active: true, bands: offline || live };
      }
    }

    return {
      active: false,
      bands: computeIdleBandTarget(t)
    };
  }

  function renderToSurface(width, height, t, state) {
    const renderer = getLiveRenderer();
    if (renderer) {
      renderer.draw(width, height, t, state);
    } else if (fallback2DCtx && auraCanvas) {
      if (auraCanvas.width !== width || auraCanvas.height !== height) {
        auraCanvas.width = width;
        auraCanvas.height = height;
      }
      renderAura2DFallback(fallback2DCtx, width, height, state);
    }
  }

  function renderLiveStageOrThumb(timestamp, force) {
    if (!auraCanvas) return;
    const motionPaused = document.documentElement.dataset.motion === 'paused';
    const dt = force ? (1 / 60) : Math.min(0.05, Math.max(0.001, (timestamp - lastTimestamp) / 1000));
    lastTimestamp = timestamp;
    const t = timestamp * 0.001;

    const sample = readPlaybackBands(t);
    const hasFile = !!window.workingAudioBuffer;

    // When a file is loaded but paused, gently settle back toward calm posture without jitter
    const animateMotion = !motionPaused && (!hasFile || sample.active || liveState.activity > 0.02);
    stepAuraState(liveState, sample.bands, dt, sample.active, animateMotion);

    if (isAuraSelected) {
      const rect = auraCanvas.parentElement ? auraCanvas.parentElement.getBoundingClientRect() : null;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetSize = rect && rect.width > 0
        ? Math.max(240, Math.min(960, Math.round(Math.max(rect.width, rect.height) * dpr)))
        : 720;
      renderToSurface(targetSize, targetSize, t, liveState);
    } else if (auraThumbCanvas && auraThumbCtx) {
      if (!force && timestamp - lastThumbDrawMs < 38) return; // cap unselected miniature to ~26 FPS
      lastThumbDrawMs = timestamp;
      const tw = auraThumbCanvas.width || 240;
      const th = auraThumbCanvas.height || 180;
      renderToSurface(tw, th, t, liveState);
      auraThumbCtx.save();
      auraThumbCtx.setTransform(1, 0, 0, 1, 0, 0);
      auraThumbCtx.drawImage(auraCanvas, 0, 0, tw, th);
      auraThumbCtx.restore();
    }
  }

  function loop(timestamp) {
    if (isPageHidden || !isAuraVisible) {
      animFrameId = null;
      return;
    }
    if (document.documentElement.dataset.motion === 'paused') {
      renderLiveStageOrThumb(timestamp, true);
      animFrameId = null;
      return;
    }
    renderLiveStageOrThumb(timestamp, false);
    animFrameId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function startLoop() {
    stopLoop();
    if (document.documentElement.dataset.motion === 'paused') {
      renderLiveStageOrThumb(performance.now(), true);
      return;
    }
    if (!isPageHidden && isAuraVisible) {
      lastTimestamp = performance.now();
      animFrameId = requestAnimationFrame(loop);
    }
  }

  function setButtonDisabled(btn, isDisabled, disabledTitle, enabledTitle) {
    if (!btn) return;
    btn.disabled = isDisabled;
    btn.setAttribute('aria-disabled', isDisabled ? 'true' : 'false');
    const title = isDisabled ? disabledTitle : enabledTitle;
    if (title) btn.setAttribute('title', title);
    else btn.removeAttribute('title');
  }

  function syncAuraRenderBtn() {
    if (window.workingAudioBuffer && renderAuraBtn) {
      setButtonDisabled(renderAuraBtn, false, '', 'Render aura video and download');
    }
  }

  async function updateAudioAnalysis() {
    const audioBuffer = window.workingAudioBuffer;
    if (audioBuffer) {
      currentAnalysis = await analyzeAuraAudio(audioBuffer);
    } else {
      currentAnalysis = null;
    }
    if (document.documentElement.dataset.motion === 'paused') {
      renderLiveStageOrThumb(performance.now(), true);
    }
  }

  // Global entry points for preview thumbnail & external consumers
  window.renderAuraThumb = function (cx, w, h) {
    if (!cx || !auraCanvas) return;
    const canvasEl = cx.canvas;
    const pxW = canvasEl ? canvasEl.width : Math.max(120, Math.round(w));
    const pxH = canvasEl ? canvasEl.height : Math.max(90, Math.round(h));
    renderToSurface(Math.max(120, pxW), Math.max(90, pxH), performance.now() * 0.001, liveState);
    cx.save();
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.drawImage(auraCanvas, 0, 0, pxW, pxH);
    cx.restore();
  };

  window.addEventListener('stylechange', function (e) {
    const style = e && e.detail ? e.detail.style : null;
    isAuraSelected = (style === 'aura');
    syncAuraRenderBtn();
    startLoop();
  });

  window.addEventListener('audioloaded', function () {
    updateAudioAnalysis();
    syncAuraRenderBtn();
    startLoop();
  });

  window.addEventListener('waveformplayback', function () {
    startLoop();
  });

  window.addEventListener('waveformseek', function () {
    renderLiveStageOrThumb(performance.now(), true);
  });

  window.addEventListener('motionchange', function () {
    startLoop();
  });

  document.addEventListener('visibilitychange', function () {
    isPageHidden = document.hidden;
    if (isPageHidden) stopLoop();
    else startLoop();
  });

  const observeTarget = auraThumbCard || auraCanvas;
  if (observeTarget && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        isAuraVisible = entry.isIntersecting;
        if (isAuraVisible) startLoop();
        else stopLoop();
      });
    }, { threshold: 0.05 });
    io.observe(observeTarget);
  }

  /* --------------------------------------------------------------------------
     6. MP4 VIDEO EXPORT ENGINE (1080x1080 @ 60 FPS, SYNCHRONIZED AAC/OPUS AUDIO)
     -------------------------------------------------------------------------- */
  let auraMp4MuxerPromise = null;

  async function isCodecSupported(config) {
    try {
      if (typeof AudioEncoder !== 'undefined' && AudioEncoder.isConfigSupported) {
        const res = await AudioEncoder.isConfigSupported(config);
        return !!res.supported;
      }
    } catch (e) {
      return false;
    }
    return false;
  }

  async function renderAuraFormat(analysisData, width, height, progressCallback, audioBuffer) {
    const exportUtils = window.WaveformExport;
    const exportW = width || 1080;
    const exportH = height || 1080;
    const fps = 60;
    const totalFrames = analysisData.totalFrames;

    // Primary path: Off-main-thread WebGL OffscreenCanvas + VideoEncoder in dedicated Web Worker
    if (exportUtils && typeof exportUtils.canUseExportWorker === 'function' && exportUtils.canUseExportWorker()) {
      try {
        const rmsArr = new Float32Array(totalFrames);
        const bassArr = new Float32Array(totalFrames);
        const lowMidArr = new Float32Array(totalFrames);
        const midArr = new Float32Array(totalFrames);
        const highArr = new Float32Array(totalFrames);
        const invFps = 1 / fps;
        for (let i = 0; i < totalFrames; i++) {
          const bands = (analysisData.metrics && analysisData.metrics[i]) || analysisData.features(i * invFps);
          rmsArr[i] = (bands && bands.rms) || 0;
          bassArr[i] = (bands && bands.bass) || 0;
          lowMidArr[i] = (bands && bands.lowMid) || 0;
          midArr[i] = (bands && bands.mid) || 0;
          highArr[i] = (bands && bands.high) || 0;
        }

        const audioPacked = exportUtils.extractAudioChannelsCopy(audioBuffer);
        const transferables = [
          rmsArr.buffer,
          bassArr.buffer,
          lowMidArr.buffer,
          midArr.buffer,
          highArr.buffer
        ].concat(audioPacked.transferables);

        const workerResult = await exportUtils.runExportWorker(
          {
            mode: 'aura',
            width: exportW,
            height: exportH,
            fps: fps,
            totalFrames: totalFrames,
            rms: rmsArr,
            bass: bassArr,
            lowMid: lowMidArr,
            mid: midArr,
            high: highArr,
            vsSource: VERTEX_SHADER,
            fsSource: FRAGMENT_SHADER,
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
        console.warn('Export worker unavailable for Aura, falling back to main thread:', workerErr);
      }
    }

    if (!auraMp4MuxerPromise) {
      auraMp4MuxerPromise = import('./vendor/mp4-muxer.js');
    }
    const mp4MuxerModule = await auraMp4MuxerPromise;
    const Mp4Muxer = mp4MuxerModule.Mp4Muxer || mp4MuxerModule.default || window.Mp4Muxer;

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = exportW;
    exportCanvas.height = exportH;
    // Disable preserveDrawingBuffer on dedicated export surface for faster GPU frame capture
    const exportGl = createWebGLRenderer(exportCanvas, false);
    const export2d = exportGl ? null : (exportCanvas.getContext('2d', { alpha: false, desynchronized: true }) || exportCanvas.getContext('2d'));

    const frameDurationMicros = 1_000_000 / fps;

    const muxerOptions = {
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: {
        codec: 'avc',
        width: exportW,
        height: exportH
      },
      fastStart: 'in-memory'
    };

    let selectedAudioCodec = null;
    let encoderAudioCodecString = null;

    if (audioBuffer) {
      if (exportUtils && typeof exportUtils.selectAudioCodec === 'function') {
        const audioChoice = await exportUtils.selectAudioCodec(audioBuffer, false);
        if (audioChoice) {
          selectedAudioCodec = audioChoice.muxerCodec;
          encoderAudioCodecString = audioChoice.encoderCodec;
        }
      } else {
        const aacCfg = {
          codec: 'mp4a.40.2',
          sampleRate: audioBuffer.sampleRate,
          numberOfChannels: audioBuffer.numberOfChannels,
          bitrate: 128_000
        };
        if (await isCodecSupported(aacCfg)) {
          selectedAudioCodec = 'aac';
          encoderAudioCodecString = 'mp4a.40.2';
        } else {
          const opusCfg = {
            codec: 'opus',
            sampleRate: audioBuffer.sampleRate,
            numberOfChannels: audioBuffer.numberOfChannels,
            bitrate: 128_000
          };
          if (await isCodecSupported(opusCfg)) {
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
      output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
      error: function (e) { console.error('Aura VideoEncoder error:', e); }
    });

    const videoOpts = {
      codec: 'avc1.420034',
      width: exportW,
      height: exportH,
      bitrate: 10_000_000,
      framerate: fps
    };
    if (exportUtils && typeof exportUtils.configureFastVideoEncoder === 'function') {
      await exportUtils.configureFastVideoEncoder(videoEncoder, videoOpts);
    } else {
      videoEncoder.configure(videoOpts);
    }

    let audioPromise = Promise.resolve();
    if (selectedAudioCodec && audioBuffer && exportUtils && typeof exportUtils.startConcurrentAudioEncode === 'function') {
      audioPromise = exportUtils.startConcurrentAudioEncode(audioBuffer, encoderAudioCodecString, muxer, function (e) {
        console.error('Aura AudioEncoder error:', e);
      });
    } else if (selectedAudioCodec && audioBuffer) {
      const audioEncoder = new AudioEncoder({
        output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); },
        error: function (e) { console.error('Aura AudioEncoder error:', e); }
      });
      audioEncoder.configure({
        codec: encoderAudioCodecString,
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: audioBuffer.numberOfChannels,
        bitrate: 128_000
      });
      audioPromise = (async function () {
        const sampleRate = audioBuffer.sampleRate;
        const numChannels = audioBuffer.numberOfChannels;
        const totalAudioFrames = audioBuffer.length;
        const chunkSize = 16384;
        const pcmDataBuffer = new Float32Array(numChannels * chunkSize);
        const channelDataList = [];
        for (let c = 0; c < numChannels; c++) channelDataList.push(audioBuffer.getChannelData(c));
        for (let offset = 0; offset < totalAudioFrames; offset += chunkSize) {
          while (audioEncoder.encodeQueueSize > 8) {
            await new Promise(function (resolve) { audioEncoder.addEventListener('dequeue', resolve, { once: true }); });
          }
          const numFrames = Math.min(chunkSize, totalAudioFrames - offset);
          const pcmData = (numFrames === chunkSize) ? pcmDataBuffer : pcmDataBuffer.subarray(0, numChannels * numFrames);
          for (let c = 0; c < numChannels; c++) pcmData.set(channelDataList[c].subarray(offset, offset + numFrames), c * numFrames);
          const audioData = new AudioData({
            format: 'f32-planar',
            sampleRate: sampleRate,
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

    const exportState = createAuraState();
    const dt = 1 / fps;
    let lastYieldTime = performance.now();

    try {
      for (let i = 0; i < totalFrames; i++) {
        while (videoEncoder.encodeQueueSize > 10) {
          await new Promise(function (resolve) {
            videoEncoder.addEventListener('dequeue', resolve, { once: true });
          });
        }

        const t = i * dt;
        const bands = (analysisData.metrics && analysisData.metrics[i]) || analysisData.features(t);
        stepAuraState(exportState, bands, dt, true, true);

        if (exportGl) {
          exportGl.draw(exportW, exportH, t, exportState);
        } else if (export2d) {
          renderAura2DFallback(export2d, exportW, exportH, exportState);
        }

        const frame = new VideoFrame(exportCanvas, {
          timestamp: i * frameDurationMicros,
          duration: frameDurationMicros
        });
        videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
        frame.close();

        if (i % 15 === 0 && progressCallback) {
          progressCallback(Math.min(96, Math.round((i / Math.max(1, totalFrames)) * 96)));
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
      if (progressCallback) progressCallback(100);
    } finally {
      if (exportGl) exportGl.destroy();
    }

    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  }

  window.renderAuraFormat = renderAuraFormat;

  if (renderAuraBtn) {
    renderAuraBtn.addEventListener('click', async function () {
      const audioBuffer = window.workingAudioBuffer;
      if (!audioBuffer || renderAuraBtn.disabled) return;

      stopLoop();
      setButtonDisabled(renderAuraBtn, true, 'Aura video rendering in progress...');

      const progressContainer = document.getElementById('progressContainer');
      const progressLabel = document.getElementById('progressLabel');
      const progressPercentage = document.getElementById('progressPercentage');
      const progressBarFill = document.getElementById('progressBarFill');
      const statusLine = document.getElementById('statusLine');
      const downloadContainer = document.getElementById('downloadContainer');
      const downloadVideo = document.getElementById('downloadVideo');

      if (progressContainer) progressContainer.classList.remove('hidden');
      if (downloadContainer) downloadContainer.classList.add('hidden');

      const alreadyCached = auraAnalysisCache.has(audioBuffer);
      if (statusLine && !alreadyCached) {
        statusLine.textContent = 'Analyzing audio frequencies...';
        statusLine.classList.remove('hidden');
      } else if (statusLine) {
        statusLine.classList.add('hidden');
      }

      if (progressLabel) progressLabel.textContent = 'Creating video...';
      if (progressBarFill) progressBarFill.style.width = '0%';
      if (progressPercentage) progressPercentage.textContent = '0%';
      if (progressContainer) progressContainer.setAttribute('aria-valuenow', '0');

      try {
        if (!alreadyCached) {
          await new Promise(function (resolve) { setTimeout(resolve, 16); });
        }
        const analysis = await analyzeAuraAudio(audioBuffer);
        if (statusLine) statusLine.classList.add('hidden');

        const blob = await renderAuraFormat(
          analysis,
          1080,
          1080,
          function (progress) {
            if (progressBarFill) progressBarFill.style.width = progress + '%';
            if (progressPercentage) progressPercentage.textContent = progress + '%';
            if (progressContainer) progressContainer.setAttribute('aria-valuenow', String(progress));
          },
          audioBuffer
        );

        if (typeof window.checkBlobDuration === 'function') {
          window.checkBlobDuration(blob, audioBuffer.duration);
        }

        if (progressContainer) progressContainer.classList.add('hidden');

        if (downloadVideo) {
          if (window.WaveformExport && typeof window.WaveformExport.setDownloadBlobUrl === 'function') {
            window.WaveformExport.setDownloadBlobUrl(downloadVideo, blob, 'aura-1x1.mp4', 'Download MP4');
          } else {
            downloadVideo.href = URL.createObjectURL(blob);
            downloadVideo.download = 'aura-1x1.mp4';
            downloadVideo.textContent = 'Download MP4';
          }
        }

        if (downloadContainer) downloadContainer.classList.remove('hidden');
        if (statusLine) {
          statusLine.textContent = 'Video ready.';
          statusLine.classList.remove('hidden');
        }
        if (downloadVideo) downloadVideo.focus();
      } catch (err) {
        console.error('Aura Export Error:', err);
        if (statusLine) {
          statusLine.textContent = 'Export failed: ' + (err && err.message ? err.message : 'Try another audio file or browser.');
          statusLine.classList.remove('hidden');
        }
        if (progressContainer) progressContainer.classList.add('hidden');
      } finally {
        setButtonDisabled(renderAuraBtn, false, '', 'Create video');
        startLoop();
      }
    });
  }

  // Initialize cleanly against active style & loaded buffer when loaded lazily or directly
  const checkedRadio = document.querySelector('input[name="style-choice"]:checked');
  isAuraSelected = !!(checkedRadio && checkedRadio.value === 'aura');
  if (window.workingAudioBuffer) {
    updateAudioAnalysis();
    syncAuraRenderBtn();
  }
  startLoop();
})();
