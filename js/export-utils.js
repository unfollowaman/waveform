(function () {
  'use strict';

  /* ==========================================================================
     WAVEFORM — SHARED FAST WEBCODECS EXPORT UTILITIES
     Zero-quality-loss acceleration primitives shared across Lines, Flower,
     Orb, and Aura exporters:
       - Unclamped MessageChannel macrotask yield (eliminates 4ms setTimeout clamp)
       - Hardware GPU VideoEncoder selection ('prefer-hardware' + graceful fallback)
       - Concurrent audio encoding alongside video frame loop
       - Shared Blob Web Worker FFT / DSP offloading (with fallback)
     ========================================================================== */

  // Unclamped zero-delay yield via MessageChannel (avoids browser 4ms setTimeout clamp)
  let fastYieldChannel = null;
  const yieldQueue = [];

  function yieldFast() {
    if (typeof MessageChannel === 'undefined') {
      return new Promise(function (resolve) { setTimeout(resolve, 0); });
    }
    if (!fastYieldChannel) {
      fastYieldChannel = new MessageChannel();
      fastYieldChannel.port1.onmessage = function () {
        const batch = yieldQueue.splice(0, yieldQueue.length);
        for (let i = 0; i < batch.length; i++) {
          batch[i]();
        }
      };
    }
    return new Promise(function (resolve) {
      yieldQueue.push(resolve);
      fastYieldChannel.port2.postMessage(null);
    });
  }

  // Probe hardware-accelerated VideoEncoder configuration with graceful fallback
  async function configureFastVideoEncoder(videoEncoder, opts) {
    const base = {
      codec: opts.codec || 'avc1.420034',
      width: opts.width,
      height: opts.height,
      bitrate: opts.bitrate || 8_000_000,
      framerate: opts.framerate || 60
    };

    const candidates = [
      Object.assign({}, base, { hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality' }),
      Object.assign({}, base, { hardwareAcceleration: 'prefer-hardware' }),
      Object.assign({}, base, { latencyMode: 'quality' }),
      base
    ];

    if (typeof VideoEncoder !== 'undefined' && typeof VideoEncoder.isConfigSupported === 'function') {
      for (let i = 0; i < candidates.length; i++) {
        try {
          const res = await VideoEncoder.isConfigSupported(candidates[i]);
          if (res && res.supported) {
            videoEncoder.configure(res.config || candidates[i]);
            return res.config || candidates[i];
          }
        } catch (e) {
          // Try next candidate
        }
      }
    }

    videoEncoder.configure(base);
    return base;
  }

  // Select best supported AudioEncoder config (AAC primary for MP4, Opus fallback/WebM)
  async function selectAudioCodec(audioBuffer, preferOpusOnly) {
    if (!audioBuffer || typeof AudioEncoder === 'undefined' || !AudioEncoder.isConfigSupported) {
      return null;
    }

    if (!preferOpusOnly) {
      const aacCfg = {
        codec: 'mp4a.40.2',
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: audioBuffer.numberOfChannels,
        bitrate: 128_000
      };
      try {
        const res = await AudioEncoder.isConfigSupported(aacCfg);
        if (res && res.supported) {
          return { muxerCodec: 'aac', encoderCodec: 'mp4a.40.2' };
        }
      } catch (e) { /* try opus */ }
    }

    const opusCfg = {
      codec: 'opus',
      sampleRate: audioBuffer.sampleRate,
      numberOfChannels: audioBuffer.numberOfChannels,
      bitrate: 128_000
    };
    try {
      const res = await AudioEncoder.isConfigSupported(opusCfg);
      if (res && res.supported) {
        return { muxerCodec: 'opus', encoderCodec: 'opus' };
      }
    } catch (e) { /* no supported codec */ }

    return null;
  }

  // Concurrent audio track encoding (runs in parallel with video frame rendering)
  function startConcurrentAudioEncode(audioBuffer, encoderCodec, muxer, onError) {
    if (!audioBuffer || !encoderCodec || !muxer) {
      return Promise.resolve();
    }

    const audioEncoder = new AudioEncoder({
      output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); },
      error: function (e) {
        if (onError) onError(e);
        else console.error('AudioEncoder error:', e);
      }
    });

    audioEncoder.configure({
      codec: encoderCodec,
      sampleRate: audioBuffer.sampleRate,
      numberOfChannels: audioBuffer.numberOfChannels,
      bitrate: 128_000
    });

    return (async function () {
      const sampleRate = audioBuffer.sampleRate;
      const numChannels = audioBuffer.numberOfChannels;
      const totalAudioFrames = audioBuffer.length;
      const chunkSize = 16384;
      const pcmDataBuffer = new Float32Array(numChannels * chunkSize);

      const channelDataList = new Array(numChannels);
      for (let c = 0; c < numChannels; c++) {
        channelDataList[c] = audioBuffer.getChannelData(c);
      }

      let lastYield = performance.now();

      for (let offset = 0; offset < totalAudioFrames; offset += chunkSize) {
        while (audioEncoder.encodeQueueSize > 8) {
          await new Promise(function (resolve) {
            audioEncoder.addEventListener('dequeue', resolve, { once: true });
          });
        }

        const numFrames = Math.min(chunkSize, totalAudioFrames - offset);
        const pcmData = (numFrames === chunkSize)
          ? pcmDataBuffer
          : pcmDataBuffer.subarray(0, numChannels * numFrames);

        for (let c = 0; c < numChannels; c++) {
          pcmData.set(channelDataList[c].subarray(offset, offset + numFrames), c * numFrames);
        }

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

        if (performance.now() - lastYield > 16) {
          await yieldFast();
          lastYield = performance.now();
        }
      }

      await audioEncoder.flush();
      audioEncoder.close();
    })();
  }

  // Reusable Blob Worker runner for off-main-thread FFT spectral analysis
  let analysisWorkerUrl = null;

  function getAnalysisWorkerCode() {
    return [
      'self.onmessage = function(e) {',
      '  var d = e.data;',
      '  var mode = d.mode;',
      '  var mono = d.mono;',
      '  var sampleRate = d.sampleRate;',
      '  var totalSamples = mono.length;',
      '  var fps = d.fps || 60;',
      '  var totalFrames = d.totalFrames;',
      '  var samplesPerFrame = sampleRate / fps;',
      '  var fftSize = 2048;',
      '  var re = new Float32Array(fftSize);',
      '  var im = new Float32Array(fftSize);',
      '  var hann = new Float32Array(fftSize);',
      '  for (var i = 0; i < fftSize; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / fftSize));',
      '  function fft(r, imA) {',
      '    var n = r.length, j = 0;',
      '    for (var i = 0; i < n - 1; i++) {',
      '      if (i < j) { var tr = r[i]; r[i] = r[j]; r[j] = tr; var ti = imA[i]; imA[i] = imA[j]; imA[j] = ti; }',
      '      var k = n >> 1; while (k <= j) { j -= k; k >>= 1; } j += k;',
      '    }',
      '    for (var len = 2; len <= n; len <<= 1) {',
      '      var half = len >> 1, ang = -6.283185307179586 / len;',
      '      var wsr = Math.cos(ang), wsi = Math.sin(ang);',
      '      for (var ii = 0; ii < n; ii += len) {',
      '        var wr = 1, wi = 0;',
      '        for (var kk = 0; kk < half; kk++) {',
      '          var p = ii + kk, m = p + half;',
      '          var ur = r[p], ui = imA[p];',
      '          var vr = r[m] * wr - imA[m] * wi;',
      '          var vi = r[m] * wi + imA[m] * wr;',
      '          r[p] = ur + vr; imA[p] = ui + vi;',
      '          r[m] = ur - vr; imA[m] = ui - vi;',
      '          var nwr = wr * wsr - wi * wsi; wi = wr * wsi + wi * wsr; wr = nwr;',
      '        }',
      '      }',
      '    }',
      '  }',
      '  if (mode === "orb") {',
      '    var rawAmp = new Float32Array(totalFrames);',
      '    var rawBass = new Float32Array(totalFrames);',
      '    var rawMid = new Float32Array(totalFrames);',
      '    var rawTreble = new Float32Array(totalFrames);',
      '    var maxAmp = 0.0001, maxBass = 0.0001, maxMid = 0.0001, maxTreble = 0.0001;',
      '    var minB = Math.max(0, Math.floor(20 * fftSize / sampleRate)), maxB = Math.min(fftSize / 2, Math.ceil(250 * fftSize / sampleRate));',
      '    var minM = Math.max(0, Math.floor(250 * fftSize / sampleRate)), maxM = Math.min(fftSize / 2, Math.ceil(2000 * fftSize / sampleRate));',
      '    var minT = Math.max(0, Math.floor(2000 * fftSize / sampleRate)), maxT = Math.min(fftSize / 2, Math.ceil(8000 * fftSize / sampleRate));',
      '    var invFft = 1 / fftSize;',
      '    for (var f = 0; f < totalFrames; f++) {',
      '      var startSample = Math.floor(f * samplesPerFrame) - (fftSize >> 1);',
      '      var sumSq = 0;',
      '      for (var k = 0; k < fftSize; k++) {',
      '        var idx = startSample + k;',
      '        var val = (idx >= 0 && idx < totalSamples) ? mono[idx] : 0;',
      '        sumSq += val * val; re[k] = val * hann[k]; im[k] = 0;',
      '      }',
      '      var rms = Math.sqrt(sumSq * invFft); rawAmp[f] = rms; if (rms > maxAmp) maxAmp = rms;',
      '      fft(re, im);',
      '      var bS = 0, bC = 0; for (var b = minB; b <= maxB; b++) { bS += Math.sqrt(re[b]*re[b] + im[b]*im[b]) * invFft; bC++; }',
      '      var bV = bC > 0 ? bS / bC : 0; rawBass[f] = bV; if (bV > maxBass) maxBass = bV;',
      '      var mS = 0, mC = 0; for (var m = minM; m <= maxM; m++) { mS += Math.sqrt(re[m]*re[m] + im[m]*im[m]) * invFft; mC++; }',
      '      var mV = mC > 0 ? mS / mC : 0; rawMid[f] = mV; if (mV > maxMid) maxMid = mV;',
      '      var tS = 0, tC = 0; for (var tr = minT; tr <= maxT; tr++) { tS += Math.sqrt(re[tr]*re[tr] + im[tr]*im[tr]) * invFft; tC++; }',
      '      var tV = tC > 0 ? tS / tC : 0; rawTreble[f] = tV; if (tV > maxTreble) maxTreble = tV;',
      '    }',
      '    for (var f2 = 0; f2 < totalFrames; f2++) {',
      '      rawAmp[f2] = Math.min(1, rawAmp[f2] / maxAmp);',
      '      rawBass[f2] = Math.min(1, rawBass[f2] / maxBass);',
      '      rawMid[f2] = Math.min(1, rawMid[f2] / maxMid);',
      '      rawTreble[f2] = Math.min(1, rawTreble[f2] / maxTreble);',
      '    }',
      '    self.postMessage({ id: d.id, amp: rawAmp, bass: rawBass, mid: rawMid, treble: rawTreble }, [rawAmp.buffer, rawBass.buffer, rawMid.buffer, rawTreble.buffer]);',
      '  } else if (mode === "aura") {',
      '    var bassLo = Math.max(1, Math.floor((20 * fftSize) / sampleRate)), bassHi = Math.min(fftSize / 2, Math.ceil((250 * fftSize) / sampleRate));',
      '    var lowMidLo = Math.max(bassHi + 1, Math.floor((250 * fftSize) / sampleRate)), lowMidHi = Math.min(fftSize / 2, Math.ceil((650 * fftSize) / sampleRate));',
      '    var midLo = Math.max(lowMidHi + 1, Math.floor((650 * fftSize) / sampleRate)), midHi = Math.min(fftSize / 2, Math.ceil((2500 * fftSize) / sampleRate));',
      '    var highLo = Math.max(midHi + 1, Math.floor((2500 * fftSize) / sampleRate)), highHi = Math.min(fftSize / 2, Math.ceil((9000 * fftSize) / sampleRate));',
      '    var outRms = new Float32Array(totalFrames), outBass = new Float32Array(totalFrames), outLm = new Float32Array(totalFrames), outMid = new Float32Array(totalFrames), outHigh = new Float32Array(totalFrames);',
      '    var mxR = 1e-4, mxB = 1e-4, mxLm = 1e-4, mxM = 1e-4, mxH = 1e-4, gInv = 1 / 2048;',
      '    for (var f = 0; f < totalFrames; f++) {',
      '      var st = Math.floor(f * samplesPerFrame) - (fftSize >> 1), sSq = 0;',
      '      for (var k = 0; k < fftSize; k++) {',
      '        var sI = st + k; var v = (sI >= 0 && sI < totalSamples) ? mono[sI] : 0;',
      '        sSq += v * v; re[k] = v * hann[k]; im[k] = 0;',
      '      }',
      '      var rm = Math.sqrt(sSq / fftSize); outRms[f] = rm; if (rm > mxR) mxR = rm;',
      '      fft(re, im);',
      '      var bSum = 0; for (var b = bassLo; b <= bassHi; b++) bSum += Math.sqrt(re[b]*re[b] + im[b]*im[b]) * gInv;',
      '      var bv = bSum / Math.max(1, bassHi - bassLo + 1); outBass[f] = bv; if (bv > mxB) mxB = bv;',
      '      var lmSum = 0; for (var lm = lowMidLo; lm <= lowMidHi; lm++) lmSum += Math.sqrt(re[lm]*re[lm] + im[lm]*im[lm]) * gInv;',
      '      var lmv = lmSum / Math.max(1, lowMidHi - lowMidLo + 1); outLm[f] = lmv; if (lmv > mxLm) mxLm = lmv;',
      '      var mSum = 0; for (var m = midLo; m <= midHi; m++) mSum += Math.sqrt(re[m]*re[m] + im[m]*im[m]) * gInv;',
      '      var mv = mSum / Math.max(1, midHi - midLo + 1); outMid[f] = mv; if (mv > mxM) mxM = mv;',
      '      var hSum = 0; for (var h = highLo; h <= highHi; h++) hSum += Math.sqrt(re[h]*re[h] + im[h]*im[h]) * gInv;',
      '      var hv = hSum / Math.max(1, highHi - highLo + 1); outHigh[f] = hv; if (hv > mxH) mxH = hv;',
      '    }',
      '    var refRms = Math.max(mxR, 0.015), refBass = Math.max(mxB, mxR * 0.08, 0.004), refLm = Math.max(mxLm, mxR * 0.05, 0.003), refMid = Math.max(mxM, mxR * 0.035, 0.002), refHigh = Math.max(mxH, mxR * 0.025, 0.0012);',
      '    var sR = 0, sB = 0, sLm = 0, sM = 0, sH = 0;',
      '    function c01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }',
      '    for (var f2 = 0; f2 < totalFrames; f2++) {',
      '      var tR = Math.pow(c01(outRms[f2] / refRms), 0.68);',
      '      var tB = Math.pow(c01(outBass[f2] / refBass), 0.72);',
      '      var tLm = Math.pow(c01(outLm[f2] / refLm), 0.74);',
      '      var tM = Math.pow(c01(outMid[f2] / refMid), 0.76);',
      '      var tH = Math.pow(c01(outHigh[f2] / refHigh), 0.68);',
      '      sR += (tR - sR) * (tR > sR ? 0.24 : 0.085);',
      '      sB += (tB - sB) * (tB > sB ? 0.28 : 0.080);',
      '      sLm += (tLm - sLm) * (tLm > sLm ? 0.22 : 0.085);',
      '      sM += (tM - sM) * (tM > sM ? 0.20 : 0.075);',
      '      sH += (tH - sH) * (tH > sH ? 0.26 : 0.100);',
      '      outRms[f2] = sR; outBass[f2] = sB; outLm[f2] = sLm; outMid[f2] = sM; outHigh[f2] = sH;',
      '    }',
      '    self.postMessage({ id: d.id, rms: outRms, bass: outBass, lowMid: outLm, mid: outMid, high: outHigh }, [outRms.buffer, outBass.buffer, outLm.buffer, outMid.buffer, outHigh.buffer]);',
      '  }',
      '};'
    ].join('\n');
  }

  let nextWorkerJobId = 1;

  function runFftWorker(mode, monoSamples, sampleRate, totalFrames, fps) {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      return Promise.reject(new Error('Worker unsupported'));
    }
    if (!analysisWorkerUrl) {
      const blob = new Blob([getAnalysisWorkerCode()], { type: 'application/javascript' });
      analysisWorkerUrl = URL.createObjectURL(blob);
    }

    return new Promise(function (resolve, reject) {
      let worker;
      try {
        worker = new Worker(analysisWorkerUrl);
      } catch (err) {
        reject(err);
        return;
      }
      const id = nextWorkerJobId++;
      // Copy mono samples into a transferable buffer so original AudioBuffer channel remains intact
      const copy = new Float32Array(monoSamples);
      worker.onmessage = function (ev) {
        worker.terminate();
        resolve(ev.data);
      };
      worker.onerror = function (err) {
        worker.terminate();
        reject(err);
      };
      worker.postMessage({
        id: id,
        mode: mode,
        mono: copy,
        sampleRate: sampleRate,
        totalFrames: totalFrames,
        fps: fps
      }, [copy.buffer]);
    });
  }

  function canUseExportWorker() {
    return (
      typeof Worker !== 'undefined' &&
      typeof OffscreenCanvas !== 'undefined' &&
      typeof VideoEncoder !== 'undefined' &&
      typeof VideoFrame !== 'undefined'
    );
  }

  function extractAudioChannelsCopy(audioBuffer) {
    if (!audioBuffer) return { payload: null, transferables: [] };
    const numChannels = audioBuffer.numberOfChannels;
    const channels = new Array(numChannels);
    const transferables = new Array(numChannels);
    for (let c = 0; c < numChannels; c++) {
      const copy = new Float32Array(audioBuffer.getChannelData(c));
      channels[c] = copy;
      transferables[c] = copy.buffer;
    }
    return {
      payload: {
        channels: channels,
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: numChannels,
        totalFrames: audioBuffer.length
      },
      transferables: transferables
    };
  }

  function getExportWorkerUrl() {
    // Match minified bundle when loaded from index.html (export-utils.min.js), else dev file
    const scripts = document.querySelectorAll('script[src*="export-utils"]');
    const isMin = scripts.length > 0 && scripts[0].getAttribute('src').indexOf('.min.js') !== -1;
    return isMin ? 'js/export-worker.min.js' : 'js/export-worker.js';
  }

  function runExportWorker(payload, transferables, onProgress) {
    if (!canUseExportWorker()) {
      const err = new Error('Export worker unsupported');
      err.stage = 'init';
      return Promise.reject(err);
    }

    return new Promise(function (resolve, reject) {
      let worker = null;
      let settled = false;

      function finishError(err) {
        if (settled) return;
        settled = true;
        if (worker) {
          try { worker.terminate(); } catch (e) {}
          worker = null;
        }
        reject(err);
      }

      try {
        worker = new Worker(getExportWorkerUrl(), { type: 'module' });
      } catch (e) {
        const initErr = new Error((e && e.message) ? e.message : 'Failed to start export worker');
        initErr.stage = 'init';
        finishError(initErr);
        return;
      }

      worker.onmessage = function (ev) {
        const msg = ev.data;
        if (!msg) return;
        if (msg.type === 'progress') {
          if (onProgress) onProgress(msg.value);
        } else if (msg.type === 'done') {
          if (settled) return;
          settled = true;
          try { worker.terminate(); } catch (e) {}
          worker = null;
          const mimeType = msg.mimeType || 'video/mp4';
          resolve({
            blob: new Blob([msg.buffer], { type: mimeType }),
            mimeType: mimeType,
            ext: msg.ext || 'MP4'
          });
        } else if (msg.type === 'error') {
          const err = new Error(msg.message || 'Export worker failed');
          err.stage = msg.stage || 'encode';
          finishError(err);
        }
      };

      worker.onerror = function (ev) {
        const err = new Error((ev && ev.message) ? ev.message : 'Export worker runtime error');
        err.stage = 'init';
        finishError(err);
      };

      try {
        worker.postMessage(payload, transferables || []);
      } catch (e) {
        const postErr = new Error((e && e.message) ? e.message : 'Failed to transfer data to export worker');
        postErr.stage = 'init';
        finishError(postErr);
      }
    });
  }

  window.WaveformExport = {
    yieldFast: yieldFast,
    configureFastVideoEncoder: configureFastVideoEncoder,
    selectAudioCodec: selectAudioCodec,
    startConcurrentAudioEncode: startConcurrentAudioEncode,
    runFftWorker: runFftWorker,
    canUseExportWorker: canUseExportWorker,
    extractAudioChannelsCopy: extractAudioChannelsCopy,
    runExportWorker: runExportWorker
  };
})();
