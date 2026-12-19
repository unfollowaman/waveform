'use strict';

/* ==========================================================================
   WAVEFORM — DEDICATED OFF-MAIN-THREAD EXPORT WORKER
   Runs OffscreenCanvas rendering, WebCodecs VideoEncoder, concurrent
   AudioEncoder, and MP4/WebM muxing completely off the UI thread for all
   four visualizers: lines, flower, orb, and aura.
   ========================================================================== */

let mp4MuxerModulePromise = null;
let webmMuxerModulePromise = null;

function getMuxerUrl(filename) {
  return new URL('vendor/' + filename, self.location.href).href;
}

async function loadMp4Muxer() {
  if (!mp4MuxerModulePromise) {
    mp4MuxerModulePromise = import(getMuxerUrl('mp4-muxer.js'));
  }
  const mod = await mp4MuxerModulePromise;
  return mod.Mp4Muxer || mod.default;
}

async function loadWebMMuxer() {
  if (!webmMuxerModulePromise) {
    webmMuxerModulePromise = import(getMuxerUrl('webm-muxer.js'));
  }
  const mod = await webmMuxerModulePromise;
  return mod.WebMMuxer || mod.default;
}

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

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

async function selectAudioCodec(audioPayload, preferOpusOnly) {
  if (!audioPayload || !audioPayload.channels || !audioPayload.channels.length) {
    return null;
  }
  if (typeof AudioEncoder === 'undefined' || typeof AudioEncoder.isConfigSupported !== 'function') {
    return null;
  }

  if (!preferOpusOnly) {
    try {
      const aacRes = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate: audioPayload.sampleRate,
        numberOfChannels: audioPayload.numberOfChannels,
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
      sampleRate: audioPayload.sampleRate,
      numberOfChannels: audioPayload.numberOfChannels,
      bitrate: 128_000
    });
    if (opusRes && opusRes.supported) {
      return { muxerCodec: 'opus', encoderCodec: 'opus' };
    }
  } catch (e) { /* no audio codec */ }

  return null;
}

function startConcurrentAudioEncode(audioPayload, encoderCodec, muxer, onError) {
  if (!audioPayload || !encoderCodec || !muxer) {
    return Promise.resolve();
  }

  const audioEncoder = new AudioEncoder({
    output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); },
    error: function (e) { if (onError) onError(e); }
  });

  audioEncoder.configure({
    codec: encoderCodec,
    sampleRate: audioPayload.sampleRate,
    numberOfChannels: audioPayload.numberOfChannels,
    bitrate: 128_000
  });

  return (async function () {
    const sampleRate = audioPayload.sampleRate;
    const numChannels = audioPayload.numberOfChannels;
    const channelDataList = audioPayload.channels;
    const totalAudioFrames = audioPayload.totalFrames;
    const chunkSize = 16384;
    const pcmDataBuffer = new Float32Array(numChannels * chunkSize);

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
    }

    await audioEncoder.flush();
    audioEncoder.close();
  })();
}

function waitForVideoDequeue(videoEncoder) {
  return new Promise(function (resolve) {
    videoEncoder.addEventListener('dequeue', resolve, { once: true });
  });
}

function postProgress(value) {
  self.postMessage({ type: 'progress', value: value });
}

function makeInitError(msg) {
  const err = new Error(msg);
  err.stage = 'init';
  return err;
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw makeInitError(info);
  }
  return shader;
}

/* --------------------------------------------------------------------------
   1. LINES RENDERER (2D OffscreenCanvas)
   -------------------------------------------------------------------------- */
async function exportLines(d) {
  if (typeof OffscreenCanvas === 'undefined' || typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw makeInitError('OffscreenCanvas or WebCodecs unavailable in worker');
  }

  const width = d.width;
  const height = d.height;
  const fps = d.fps || 60;
  const totalFrames = d.totalFrames;
  const envelope = d.envelope;
  const frameDurationMicros = 1_000_000 / fps;

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) || canvas.getContext('2d');
  if (!ctx) {
    throw makeInitError('2D OffscreenCanvas context unavailable');
  }

  const Mp4Muxer = await loadMp4Muxer();
  const audioChoice = await selectAudioCodec(d.audio, false);

  const muxerOptions = {
    target: new Mp4Muxer.ArrayBufferTarget(),
    video: { codec: 'avc', width: width, height: height },
    fastStart: 'in-memory'
  };
  if (audioChoice) {
    muxerOptions.audio = {
      codec: audioChoice.muxerCodec,
      numberOfChannels: d.audio.numberOfChannels,
      sampleRate: d.audio.sampleRate
    };
  }
  const muxer = new Mp4Muxer.Muxer(muxerOptions);

  let fatalError = null;
  const videoEncoder = new VideoEncoder({
    output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
    error: function (e) { fatalError = e; }
  });

  await configureFastVideoEncoder(videoEncoder, {
    codec: 'avc1.420034',
    width: width,
    height: height,
    bitrate: 8_000_000,
    framerate: fps
  });

  const audioPromise = audioChoice
    ? startConcurrentAudioEncode(d.audio, audioChoice.encoderCodec, muxer, function (e) { fatalError = e; })
    : Promise.resolve();

  // Exact bar layout metrics matching script.js drawBars()
  const gap = width * 0.006;
  const totalGap = gap * 47;
  const barWidth = (width * 0.82 - totalGap) / 48;
  const stepX = barWidth + gap;
  const startX = (width - (barWidth * 48 + totalGap)) * 0.5;
  const maxHeight = height * 0.78;
  const minHeight = height * 0.012;
  const halfH = height * 0.5;
  const radius = Math.min(barWidth * 0.5, 6);
  const barX = new Float32Array(48);
  for (let b = 0; b < 48; b++) {
    barX[b] = startX + b * stepX;
  }

  for (let i = 0; i < totalFrames; i++) {
    if (fatalError) throw fatalError;
    while (videoEncoder.encodeQueueSize > 10) {
      await waitForVideoDequeue(videoEncoder);
    }

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff';

    const baseIdx = i * 48;
    for (let b = 0; b < 48; b++) {
      const amp = envelope[baseIdx + b] || 0;
      const clampedAmp = amp < 0 ? 0 : (amp > 1 ? 1 : amp);
      const barHeight = Math.max(minHeight, clampedAmp * maxHeight);
      const x = barX[b];
      const y = halfH - barHeight * 0.5;
      const xR = x + radius;
      const xw = x + barWidth;
      const xwR = xw - radius;
      const yR = y + radius;
      const yh = y + barHeight;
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

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurationMicros,
      duration: frameDurationMicros
    });
    videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
    frame.close();

    if (i % 15 === 0) {
      postProgress(Math.min(96, Math.round((i / Math.max(1, totalFrames)) * 96)));
    }
  }

  if (fatalError) throw fatalError;
  await Promise.all([audioPromise, videoEncoder.flush()]);
  videoEncoder.close();
  if (fatalError) throw fatalError;
  muxer.finalize();
  postProgress(100);

  return {
    buffer: muxer.target.buffer,
    mimeType: 'video/mp4',
    ext: 'MP4'
  };
}

/* --------------------------------------------------------------------------
   2. FLOWER RENDERER (WebGL OffscreenCanvas + MP4/WebM fallback)
   -------------------------------------------------------------------------- */
async function exportFlower(d) {
  if (typeof OffscreenCanvas === 'undefined' || typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw makeInitError('OffscreenCanvas or WebCodecs unavailable in worker');
  }

  const width = d.width;
  const height = d.height;
  const fps = d.fps || 60;
  const totalFrames = d.totalFrames;
  const amplitudes = d.amplitudes;
  const frequencies = d.frequencies;
  const frameDurationMicros = 1_000_000 / fps;
  const bitmap = d.imageBitmap || null;

  const canvas = new OffscreenCanvas(width, height);
  const glOpts = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false
  };
  const gl = canvas.getContext('webgl', glOpts) || canvas.getContext('experimental-webgl', glOpts);
  if (!gl) {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    throw makeInitError('WebGL unavailable in worker');
  }

  let texture = null;
  let positionBuffer = null;
  let program = null;
  let vs = null;
  let fs = null;
  let videoEncoder = null;

  try {
    vs = compileShader(gl, gl.VERTEX_SHADER, d.vsSource);
    fs = compileShader(gl, gl.FRAGMENT_SHADER, d.fsSource);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw makeInitError(gl.getProgramInfoLog(program) || 'Program link error');
    }

    gl.useProgram(program);
    positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const aPosition = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

    const uTexture = gl.getUniformLocation(program, 'uTexture');
    const uResolution = gl.getUniformLocation(program, 'uResolution');
    const uImgSize = gl.getUniformLocation(program, 'uImgSize');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uAmplitude = gl.getUniformLocation(program, 'uAmplitude');
    const uFrequency = gl.getUniformLocation(program, 'uFrequency');
    gl.uniform1i(uTexture, 0);

    let imgW = 1;
    let imgH = 1;
    if (bitmap) {
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      imgW = bitmap.width || 1;
      imgH = bitmap.height || 1;
    }

    let useMp4 = false;
    if (typeof VideoEncoder.isConfigSupported === 'function') {
      try {
        const avcRes = await VideoEncoder.isConfigSupported({
          codec: 'avc1.420034',
          width: width,
          height: height,
          bitrate: 10_000_000,
          framerate: fps
        });
        useMp4 = !!(avcRes && avcRes.supported);
      } catch (e) {
        useMp4 = false;
      }
    }

    const audioChoice = await selectAudioCodec(d.audio, !useMp4);
    let muxer = null;
    if (useMp4) {
      const Mp4Muxer = await loadMp4Muxer();
      const muxerOptions = {
        target: new Mp4Muxer.ArrayBufferTarget(),
        video: { codec: 'avc', width: width, height: height },
        fastStart: 'in-memory'
      };
      if (audioChoice) {
        muxerOptions.audio = {
          codec: audioChoice.muxerCodec,
          numberOfChannels: d.audio.numberOfChannels,
          sampleRate: d.audio.sampleRate
        };
      }
      muxer = new Mp4Muxer.Muxer(muxerOptions);
    } else {
      const WebMMuxer = await loadWebMMuxer();
      const muxerOptions = {
        target: new WebMMuxer.ArrayBufferTarget(),
        video: { codec: 'V_VP9', width: width, height: height }
      };
      if (audioChoice) {
        muxerOptions.audio = {
          codec: 'A_OPUS',
          numberOfChannels: d.audio.numberOfChannels,
          sampleRate: d.audio.sampleRate
        };
      }
      muxer = new WebMMuxer.Muxer(muxerOptions);
    }

    let fatalError = null;
    videoEncoder = new VideoEncoder({
      output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
      error: function (e) { fatalError = e; }
    });

    await configureFastVideoEncoder(videoEncoder, {
      codec: useMp4 ? 'avc1.420034' : 'vp09.00.10.08',
      width: width,
      height: height,
      bitrate: 10_000_000,
      framerate: fps
    });

    const audioPromise = audioChoice
      ? startConcurrentAudioEncode(d.audio, audioChoice.encoderCodec, muxer, function (e) { fatalError = e; })
      : Promise.resolve();

    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    if (texture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    }
    gl.uniform2f(uResolution, width, height);
    gl.uniform2f(uImgSize, imgW, imgH);

    for (let i = 0; i < totalFrames; i++) {
      if (fatalError) throw fatalError;
      while (videoEncoder.encodeQueueSize > 10) {
        await waitForVideoDequeue(videoEncoder);
      }

      const simTimeSec = (i * (1000 / fps)) / 1000;
      gl.uniform1f(uTime, simTimeSec);
      gl.uniform1f(uAmplitude, amplitudes[i] || 0);
      gl.uniform1f(uFrequency, frequencies[i] || 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationMicros,
        duration: frameDurationMicros
      });
      videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
      frame.close();

      if (i % 15 === 0) {
        postProgress(Math.min(96, Math.round((i / Math.max(1, totalFrames)) * 96)));
      }
    }

    if (fatalError) throw fatalError;
    await Promise.all([audioPromise, videoEncoder.flush()]);
    videoEncoder.close();
    videoEncoder = null;
    if (fatalError) throw fatalError;
    muxer.finalize();
    postProgress(100);

    return {
      buffer: muxer.target.buffer,
      mimeType: useMp4 ? 'video/mp4' : 'video/webm',
      ext: useMp4 ? 'MP4' : 'WebM'
    };
  } finally {
    if (videoEncoder) {
      try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch (e) {}
    }
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (texture) gl.deleteTexture(texture);
    if (positionBuffer) gl.deleteBuffer(positionBuffer);
    if (program) gl.deleteProgram(program);
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    if (loseExt) loseExt.loseContext();
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
  }
}

/* --------------------------------------------------------------------------
   3. ORB RENDERER (2D OffscreenCanvas, Silent MP4 matching orb.js)
   -------------------------------------------------------------------------- */
async function exportOrb(d) {
  if (typeof OffscreenCanvas === 'undefined' || typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw makeInitError('OffscreenCanvas or WebCodecs unavailable in worker');
  }

  const width = d.width || 1080;
  const height = d.height || 1080;
  const fps = d.fps || 60;
  const totalFrames = d.totalFrames;
  const pointCount = d.pointCount || 2400;
  const ampArr = d.amp;
  const bassArr = d.bass;
  const midArr = d.mid;
  const trebleArr = d.treble;
  const frameDurationMicros = 1_000_000 / fps;

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) || canvas.getContext('2d');
  if (!ctx) {
    throw makeInitError('2D OffscreenCanvas context unavailable');
  }

  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  const ALPHA_STYLE_LUT = new Array(1001);
  for (let a = 0; a <= 1000; a++) {
    ALPHA_STYLE_LUT[a] = 'rgba(255, 255, 255, ' + (a / 1000).toFixed(3) + ')';
  }

  const fib = new Array(pointCount);
  const renderPoints = new Array(pointCount);
  for (let i = 0; i < pointCount; i++) {
    const y = 1 - (2 * i + 1) / pointCount;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = (i * GOLDEN_ANGLE) % (Math.PI * 2);
    const theta = Math.acos(Math.max(-1, Math.min(1, y)));
    fib[i] = {
      theta: theta,
      phi: phi,
      ux: r * Math.cos(phi),
      uy: y,
      uz: r * Math.sin(phi)
    };
    renderPoints[i] = { x: 0, y: 0, z: 0 };
  }

  const Mp4Muxer = await loadMp4Muxer();
  const muxer = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.ArrayBufferTarget(),
    video: { codec: 'avc', width: width, height: height },
    fastStart: 'in-memory'
  });

  let fatalError = null;
  const videoEncoder = new VideoEncoder({
    output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
    error: function (e) { fatalError = e; }
  });

  await configureFastVideoEncoder(videoEncoder, {
    codec: 'avc1.420034',
    width: width,
    height: height,
    bitrate: 8_000_000,
    framerate: fps
  });

  const baseRadius = 330 * (width / 1080);
  const focalLength = 900 * (width / 1080);
  const cameraDistance = 900 * (width / 1080);
  const tiltX = 0.35;
  const cosTilt = Math.cos(tiltX);
  const sinTilt = Math.sin(tiltX);
  const centerX = width * 0.5;
  const centerY = height * 0.5;
  const scaleRatio = width / 1080;

  let accumulatedRotY = 0;
  let lerpedScale = 1.0;

  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.globalCompositeOperation = 'source-over';

  for (let i = 0; i < totalFrames; i++) {
    if (fatalError) throw fatalError;
    while (videoEncoder.encodeQueueSize > 10) {
      await waitForVideoDequeue(videoEncoder);
    }

    const t = i / fps;
    const amp = clamp01(ampArr[i] || 0);
    const bass = clamp01(bassArr[i] || 0);
    const mid = clamp01(midArr[i] || 0);
    const treble = clamp01(trebleArr[i] || 0);

    if (i > 0) {
      accumulatedRotY += (0.25 + amp * 0.6) * (1 / fps);
      lerpedScale += 0.2 * ((1 + amp * 0.18) - lerpedScale);
    } else {
      accumulatedRotY = 0;
      lerpedScale = 1 + amp * 0.18;
    }

    const cosRotY = Math.cos(accumulatedRotY);
    const sinRotY = Math.sin(accumulatedRotY);

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let p = 0; p < pointCount; p++) {
      const fp = fib[p];
      const disp = 1 + bass * 0.12 * Math.sin(3 * fp.theta + t)
                     + mid * 0.08 * Math.sin(5 * fp.phi - t * 1.3)
                     + treble * 0.05 * Math.sin(9 * (fp.theta + fp.phi) + t * 2.0);
      const R = baseRadius * lerpedScale * disp;
      const x0 = R * fp.ux;
      const y0 = R * fp.uy;
      const z0 = R * fp.uz;

      const x1 = x0 * cosRotY + z0 * sinRotY;
      const z1 = -x0 * sinRotY + z0 * cosRotY;

      const y2 = y0 * cosTilt - z1 * sinTilt;
      const z2 = y0 * sinTilt + z1 * cosTilt;

      if (z2 < minZ) minZ = z2;
      if (z2 > maxZ) maxZ = z2;

      const rp = renderPoints[p];
      rp.x = x1;
      rp.y = y2;
      rp.z = z2;
    }

    const zRange = (maxZ - minZ) || 1;
    renderPoints.sort(function (a, b) { return a.z - b.z; });

    for (let p = 0; p < pointCount; p++) {
      const pt = renderPoints[p];
      const P = focalLength / (cameraDistance + pt.z);
      const sx = centerX + pt.x * P;
      const sy = centerY + pt.y * P;
      const depth = clamp01((pt.z - minZ) / zRange);
      const dotRadius = (1.2 + depth * 2.4) * scaleRatio;
      const alpha = 0.25 + 0.75 * depth;
      const lutIdx = Math.min(1000, Math.max(0, Math.round(alpha * 1000)));

      ctx.fillStyle = ALPHA_STYLE_LUT[lutIdx];
      ctx.beginPath();
      ctx.arc(sx, sy, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurationMicros,
      duration: frameDurationMicros
    });
    videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
    frame.close();

    if (i % 15 === 0) {
      postProgress(Math.min(96, Math.round((i / Math.max(1, totalFrames)) * 96)));
    }
  }

  if (fatalError) throw fatalError;
  postProgress(100);
  await videoEncoder.flush();
  videoEncoder.close();
  if (fatalError) throw fatalError;
  muxer.finalize();

  return {
    buffer: muxer.target.buffer,
    mimeType: 'video/mp4',
    ext: 'MP4'
  };
}

/* --------------------------------------------------------------------------
   4. AURA RENDERER (WebGL OffscreenCanvas + 2D OffscreenCanvas fallback)
   -------------------------------------------------------------------------- */
function createAuraState() {
  return {
    rms: 0.14,
    bass: 0.10,
    lowMid: 0.12,
    mid: 0.16,
    high: 0.12,
    activity: 0.0,
    phase: 0.4,
    flowPhase: 0.0,
    ringAngle: 0.55,
    morphCycle: 0.0,
    ringMix: 0.24,
    ringArc: 0.62,
    coreHeat: 0.42,
    coolShift: 0.28,
    starBias: 0.65
  };
}

function stepAuraState(state, rmsIn, bassIn, lowMidIn, midIn, highIn, dt) {
  const stepDt = Math.min(0.05, Math.max(0.001, dt));
  const fpsFactor = stepDt * 60;

  state.activity += (1.0 - state.activity) * (1 - Math.pow(1 - 0.14, fpsFactor));

  const tRms = clamp01(rmsIn);
  const tBass = clamp01(bassIn);
  const tLowMid = clamp01(lowMidIn);
  const tMid = clamp01(midIn);
  const tHigh = clamp01(highIn);

  const smoothBand = function (cur, tgt, atk, rel) {
    const rate = tgt > cur ? atk : rel;
    return cur + (tgt - cur) * (1 - Math.pow(1 - rate, fpsFactor));
  };

  state.rms = smoothBand(state.rms, tRms, 0.20, 0.065);
  state.bass = smoothBand(state.bass, tBass, 0.24, 0.060);
  state.lowMid = smoothBand(state.lowMid, tLowMid, 0.18, 0.065);
  state.mid = smoothBand(state.mid, tMid, 0.16, 0.060);
  state.high = smoothBand(state.high, tHigh, 0.22, 0.075);

  const drive = 0.34 + 0.86 * state.activity;
  state.phase += stepDt * drive * (0.78 + state.lowMid * 1.15 + state.bass * 0.62);
  state.flowPhase += stepDt * drive * (0.58 + state.mid * 1.10);
  state.ringAngle += stepDt * drive * (0.42 + state.high * 0.85 + state.rms * 0.28);
  state.morphCycle += stepDt * drive * (0.55 + state.rms * 0.65);

  const targetHeat = clamp01(0.18 + state.rms * 0.56 + state.mid * 0.26 - state.ringMix * 0.22);
  state.coreHeat += (targetHeat - state.coreHeat) * (1 - Math.pow(1 - 0.11, fpsFactor));

  const targetCool = clamp01(
    0.24 +
    0.28 * Math.sin(state.flowPhase * 0.72) +
    0.26 * (state.high - state.bass * 0.45)
  );
  state.coolShift += (targetCool - state.coolShift) * (1 - Math.pow(1 - 0.065, fpsFactor));

  const targetStar = clamp01(
    0.40 +
    0.48 * Math.cos(state.morphCycle * 1.05) +
    0.18 * (state.bass - state.lowMid * 0.75)
  );
  state.starBias += (targetStar - state.starBias) * (1 - Math.pow(1 - 0.07, fpsFactor));

  const highLift = clamp01(state.high * 1.25 - state.bass * 0.30);
  const waveRing = 0.5 - 0.5 * Math.cos(state.morphCycle * 0.82);
  const targetRingMix = clamp01(0.16 + highLift * 0.78 + waveRing * 0.36 * (1 - state.bass * 0.35));
  state.ringMix += (targetRingMix - state.ringMix) * (1 - Math.pow(1 - 0.065, fpsFactor));

  const targetArc = clamp01(0.34 + state.high * 0.48 + state.rms * 0.22 + 0.18 * Math.sin(state.morphCycle * 1.25));
  state.ringArc += (targetArc - state.ringArc) * (1 - Math.pow(1 - 0.07, fpsFactor));
}

function renderAura2DFallback(ctx, width, height, state) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const minDim = Math.min(width, height);
  const collapse = clamp01((state.ringMix - 0.6) / 0.36);
  const baseR = minDim * (0.20 + 0.06 * state.rms + 0.06 * state.bass) * (1 - 0.28 * collapse);

  const outerGlow = ctx.createRadialGradient(cx, cy, baseR * 0.35, cx, cy, baseR * 1.9);
  outerGlow.addColorStop(0, 'rgba(255, 72, 24, ' + (0.35 * (1 - 0.7 * collapse)).toFixed(3) + ')');
  outerGlow.addColorStop(0.55, 'rgba(56, 72, 245, 0.28)');
  outerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = outerGlow;
  ctx.fillRect(0, 0, width, height);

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

async function exportAura(d) {
  if (typeof OffscreenCanvas === 'undefined' || typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw makeInitError('OffscreenCanvas or WebCodecs unavailable in worker');
  }

  const width = d.width || 1080;
  const height = d.height || 1080;
  const fps = d.fps || 60;
  const totalFrames = d.totalFrames;
  const rmsArr = d.rms;
  const bassArr = d.bass;
  const lowMidArr = d.lowMid;
  const midArr = d.mid;
  const highArr = d.high;
  const frameDurationMicros = 1_000_000 / fps;
  const dt = 1 / fps;

  const canvas = new OffscreenCanvas(width, height);
  const glOpts = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false
  };
  let gl = null;
  try {
    gl = canvas.getContext('webgl', glOpts) || canvas.getContext('experimental-webgl', glOpts);
  } catch (e) {
    gl = null;
  }

  let program = null;
  let vs = null;
  let fs = null;
  let posBuffer = null;
  let aPosLoc = -1;
  let uniforms = null;
  let fallback2d = null;

  if (gl) {
    try {
      vs = compileShader(gl, gl.VERTEX_SHADER, d.vsSource);
      fs = compileShader(gl, gl.FRAGMENT_SHADER, d.fsSource);
      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        program = null;
        gl = null;
      } else {
        posBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
          gl.STATIC_DRAW
        );
        aPosLoc = gl.getAttribLocation(program, 'aPos');
        uniforms = {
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
      }
    } catch (e) {
      gl = null;
    }
  }

  if (!gl) {
    fallback2d = canvas.getContext('2d', { alpha: false, desynchronized: true }) || canvas.getContext('2d');
    if (!fallback2d) {
      throw makeInitError('Neither WebGL nor 2D OffscreenCanvas available in worker');
    }
  }

  let videoEncoder = null;
  try {
    const Mp4Muxer = await loadMp4Muxer();
    const audioChoice = await selectAudioCodec(d.audio, false);

    const muxerOptions = {
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width: width, height: height },
      fastStart: 'in-memory'
    };
    if (audioChoice) {
      muxerOptions.audio = {
        codec: audioChoice.muxerCodec,
        numberOfChannels: d.audio.numberOfChannels,
        sampleRate: d.audio.sampleRate
      };
    }
    const muxer = new Mp4Muxer.Muxer(muxerOptions);

    let fatalError = null;
    videoEncoder = new VideoEncoder({
      output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
      error: function (e) { fatalError = e; }
    });

    await configureFastVideoEncoder(videoEncoder, {
      codec: 'avc1.420034',
      width: width,
      height: height,
      bitrate: 10_000_000,
      framerate: fps
    });

    const audioPromise = audioChoice
      ? startConcurrentAudioEncode(d.audio, audioChoice.encoderCodec, muxer, function (e) { fatalError = e; })
      : Promise.resolve();

    const state = createAuraState();

    if (gl) {
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.enableVertexAttribArray(aPosLoc);
      gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(uniforms.uResolution, width, height);
    }

    for (let i = 0; i < totalFrames; i++) {
      if (fatalError) throw fatalError;
      while (videoEncoder.encodeQueueSize > 10) {
        await waitForVideoDequeue(videoEncoder);
      }

      const t = i * dt;
      stepAuraState(
        state,
        rmsArr[i] || 0,
        bassArr[i] || 0,
        lowMidArr[i] || 0,
        midArr[i] || 0,
        highArr[i] || 0,
        dt
      );

      if (gl) {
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
      } else {
        renderAura2DFallback(fallback2d, width, height, state);
      }

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationMicros,
        duration: frameDurationMicros
      });
      videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
      frame.close();

      if (i % 15 === 0) {
        postProgress(Math.min(96, Math.round((i / Math.max(1, totalFrames)) * 96)));
      }
    }

    if (fatalError) throw fatalError;
    await Promise.all([audioPromise, videoEncoder.flush()]);
    videoEncoder.close();
    videoEncoder = null;
    if (fatalError) throw fatalError;
    muxer.finalize();
    postProgress(100);

    return {
      buffer: muxer.target.buffer,
      mimeType: 'video/mp4',
      ext: 'MP4'
    };
  } finally {
    if (videoEncoder) {
      try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch (e) {}
    }
    if (gl) {
      const loseExt = gl.getExtension('WEBGL_lose_context');
      if (posBuffer) gl.deleteBuffer(posBuffer);
      if (program) gl.deleteProgram(program);
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (loseExt) loseExt.loseContext();
    }
  }
}

self.onmessage = async function (event) {
  const data = event.data;
  if (!data || !data.mode) {
    self.postMessage({ type: 'error', stage: 'init', message: 'Invalid export worker payload' });
    return;
  }

  try {
    let result;
    if (data.mode === 'lines') {
      result = await exportLines(data);
    } else if (data.mode === 'flower') {
      result = await exportFlower(data);
    } else if (data.mode === 'orb') {
      result = await exportOrb(data);
    } else if (data.mode === 'aura') {
      result = await exportAura(data);
    } else {
      throw makeInitError('Unknown export mode: ' + data.mode);
    }

    self.postMessage(
      { type: 'done', buffer: result.buffer, mimeType: result.mimeType, ext: result.ext },
      [result.buffer]
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      stage: (err && err.stage) ? err.stage : 'encode',
      message: (err && err.message) ? err.message : String(err)
    });
  }
};
