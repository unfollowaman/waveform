/* ==========================================================================
   WAVEFORM — SHARED EXPORT & WEBCODECS CORE
   Single source of truth bundled into both main-thread export-utils and
   off-main-thread export-worker via esbuild.
   ========================================================================== */

export function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Unclamped zero-delay yield via MessageChannel (avoids browser 4ms setTimeout clamp)
let fastYieldChannel = null;
const yieldQueue = [];

export function yieldFast() {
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
export async function configureFastVideoEncoder(videoEncoder, opts) {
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

function normalizeAudioInput(audioInput) {
  if (!audioInput) return null;
  // Worker payload: { channels: Float32Array[], sampleRate, numberOfChannels, totalFrames }
  if (Array.isArray(audioInput.channels) && audioInput.channels.length > 0) {
    return {
      channels: audioInput.channels,
      sampleRate: audioInput.sampleRate,
      numberOfChannels: audioInput.numberOfChannels,
      totalFrames: audioInput.totalFrames
    };
  }
  // Main-thread AudioBuffer
  if (typeof audioInput.getChannelData === 'function' && audioInput.numberOfChannels > 0) {
    const channels = new Array(audioInput.numberOfChannels);
    for (let c = 0; c < audioInput.numberOfChannels; c++) {
      channels[c] = audioInput.getChannelData(c);
    }
    return {
      channels: channels,
      sampleRate: audioInput.sampleRate,
      numberOfChannels: audioInput.numberOfChannels,
      totalFrames: audioInput.length
    };
  }
  return null;
}

// Select best supported AudioEncoder config (AAC primary for MP4, Opus fallback/WebM)
export async function selectAudioCodec(audioInput, preferOpusOnly) {
  const normalized = normalizeAudioInput(audioInput);
  if (!normalized || typeof AudioEncoder === 'undefined' || typeof AudioEncoder.isConfigSupported !== 'function') {
    return null;
  }

  if (!preferOpusOnly) {
    try {
      const aacRes = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate: normalized.sampleRate,
        numberOfChannels: normalized.numberOfChannels,
        bitrate: 128_000
      });
      if (aacRes && aacRes.supported) {
        return { muxerCodec: 'aac', encoderCodec: 'mp4a.40.2' };
      }
    } catch (e) { /* try opus */ }
  }

  try {
    const opusRes = await AudioEncoder.isConfigSupported({
      codec: 'opus',
      sampleRate: normalized.sampleRate,
      numberOfChannels: normalized.numberOfChannels,
      bitrate: 128_000
    });
    if (opusRes && opusRes.supported) {
      return { muxerCodec: 'opus', encoderCodec: 'opus' };
    }
  } catch (e) { /* no supported codec */ }

  return null;
}

// Concurrent audio track encoding (runs in parallel with video frame loop)
export function startConcurrentAudioEncode(audioInput, encoderCodec, muxer, onError, opts) {
  const normalized = normalizeAudioInput(audioInput);
  if (!normalized || !encoderCodec || !muxer) {
    return Promise.resolve();
  }

  const shouldYield = !!(opts && opts.yieldToMain);
  const audioEncoder = new AudioEncoder({
    output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); },
    error: function (e) {
      if (onError) onError(e);
      else console.error('AudioEncoder error:', e);
    }
  });

  audioEncoder.configure({
    codec: encoderCodec,
    sampleRate: normalized.sampleRate,
    numberOfChannels: normalized.numberOfChannels,
    bitrate: 128_000
  });

  return (async function () {
    const sampleRate = normalized.sampleRate;
    const numChannels = normalized.numberOfChannels;
    const channelDataList = normalized.channels;
    const totalAudioFrames = normalized.totalFrames;
    const chunkSize = 16384;
    const pcmDataBuffer = new Float32Array(numChannels * chunkSize);
    let lastYield = shouldYield ? performance.now() : 0;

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

      if (shouldYield && (performance.now() - lastYield > 16)) {
        await yieldFast();
        lastYield = performance.now();
      }
    }

    await audioEncoder.flush();
    audioEncoder.close();
  })();
}

// Track active Blob URLs per download anchor and revoke prior URL to prevent RAM leaks
const activeDownloadUrls = new WeakMap();

export function setDownloadBlobUrl(anchorEl, blob, filename, labelText) {
  const url = URL.createObjectURL(blob);
  if (anchorEl) {
    const prevUrl = activeDownloadUrls.get(anchorEl);
    if (prevUrl) {
      try { URL.revokeObjectURL(prevUrl); } catch (e) {}
    }
    activeDownloadUrls.set(anchorEl, url);
    anchorEl.href = url;
    if (typeof filename === 'string') anchorEl.download = filename;
    if (typeof labelText === 'string') anchorEl.textContent = labelText;
  }
  return url;
}
