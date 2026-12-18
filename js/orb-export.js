(function () {
  'use strict';

  var orbMp4MuxerPromise = null;

  async function isAACSupported(aacConfig) {
    try {
      if (typeof AudioEncoder !== "undefined" && AudioEncoder.isConfigSupported) {
        var support = await AudioEncoder.isConfigSupported(aacConfig);
        return !!support.supported;
      }
    } catch (e) {
      return false;
    }
    return false;
  }

  async function isOpusSupported(opusConfig) {
    try {
      if (typeof AudioEncoder !== "undefined" && AudioEncoder.isConfigSupported) {
        var support = await AudioEncoder.isConfigSupported(opusConfig);
        return !!support.supported;
      }
    } catch (e) {
      return false;
    }
    return false;
  }

  async function renderOrbFormat(analysisData, width, height, progressCallback, audioBuffer) {
    if (!orbMp4MuxerPromise) {
      orbMp4MuxerPromise = import('../mp4-muxer.js').catch(function () {
        return import('./mp4-muxer.js');
      });
    }
    var mp4MuxerModule = await orbMp4MuxerPromise;
    var Mp4Muxer = mp4MuxerModule.Mp4Muxer || mp4MuxerModule.default || window.Mp4Muxer;

    var exportUtils = window.WaveformExport;
    var offscreenCanvas = document.createElement("canvas");
    offscreenCanvas.width = width;
    offscreenCanvas.height = height;
    var offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false, desynchronized: true }) ||
                       offscreenCanvas.getContext("2d");

    var fps = 60;
    var frameDurationMicros = 1_000_000 / fps;
    var totalFrames = analysisData.totalFrames;

    var muxerOptions = {
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: {
        codec: 'avc',
        width: width,
        height: height
      },
      fastStart: 'in-memory'
    };

    var selectedAudioCodec = null;
    var encoderAudioCodecString = null;

    if (audioBuffer) {
      if (exportUtils && typeof exportUtils.selectAudioCodec === 'function') {
        var audioChoice = await exportUtils.selectAudioCodec(audioBuffer, false);
        if (audioChoice) {
          selectedAudioCodec = audioChoice.muxerCodec;
          encoderAudioCodecString = audioChoice.encoderCodec;
        }
      } else {
        var aacConfig = {
          codec: 'mp4a.40.2',
          sampleRate: audioBuffer.sampleRate,
          numberOfChannels: audioBuffer.numberOfChannels,
          bitrate: 128_000
        };
        if (await isAACSupported(aacConfig)) {
          selectedAudioCodec = 'aac';
          encoderAudioCodecString = 'mp4a.40.2';
        } else {
          var opusConfig = {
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

    var muxer = new Mp4Muxer.Muxer(muxerOptions);

    var videoEncoder = new VideoEncoder({
      output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
      error: function (e) { console.error("Orb VideoEncoder error:", e); }
    });

    var videoConfig = {
      codec: 'avc1.420034',
      width: width,
      height: height,
      bitrate: 8_000_000,
      framerate: fps
    };
    if (exportUtils && typeof exportUtils.configureFastVideoEncoder === 'function') {
      await exportUtils.configureFastVideoEncoder(videoEncoder, videoConfig);
    } else {
      videoEncoder.configure(videoConfig);
    }

    var audioPromise = Promise.resolve();
    if (selectedAudioCodec && audioBuffer && exportUtils && typeof exportUtils.startConcurrentAudioEncode === 'function') {
      audioPromise = exportUtils.startConcurrentAudioEncode(audioBuffer, encoderAudioCodecString, muxer, function (e) {
        console.error("Orb AudioEncoder error:", e);
      });
    } else if (selectedAudioCodec && audioBuffer) {
      var audioEncoder = new AudioEncoder({
        output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); },
        error: function (e) { console.error("Orb AudioEncoder error:", e); }
      });
      audioEncoder.configure({
        codec: encoderAudioCodecString,
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: audioBuffer.numberOfChannels,
        bitrate: 128_000
      });
      audioPromise = (async function () {
        var sampleRate = audioBuffer.sampleRate;
        var numChannels = audioBuffer.numberOfChannels;
        var totalAudioFrames = audioBuffer.length;
        var chunkSize = 16384;
        var pcmDataBuffer = new Float32Array(numChannels * chunkSize);
        var channelDataList = [];
        for (var c = 0; c < numChannels; c++) channelDataList.push(audioBuffer.getChannelData(c));
        for (var offset = 0; offset < totalAudioFrames; offset += chunkSize) {
          while (audioEncoder.encodeQueueSize > 8) {
            await new Promise(function (resolve) { audioEncoder.addEventListener("dequeue", resolve, { once: true }); });
          }
          var numFrames = Math.min(chunkSize, totalAudioFrames - offset);
          var pcmData = (numFrames === chunkSize) ? pcmDataBuffer : pcmDataBuffer.subarray(0, numChannels * numFrames);
          for (var ch = 0; ch < numChannels; ch++) pcmData.set(channelDataList[ch].subarray(offset, offset + numFrames), ch * numFrames);
          var audioData = new AudioData({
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

    var exportSize = Math.min(width, height);
    var lastYieldTime = performance.now();

    for (var i = 0; i < totalFrames; i++) {
      while (videoEncoder.encodeQueueSize > 10) {
        await new Promise(function (resolve) {
          videoEncoder.addEventListener("dequeue", resolve, { once: true });
        });
      }

      var t = i / fps;
      var f = analysisData.features(t);
      if (window.drawOrbFrame) {
        window.drawOrbFrame(offscreenCtx, exportSize, t, f, analysisData.onsets);
      }

      var frame = new VideoFrame(offscreenCanvas, {
        timestamp: i * frameDurationMicros,
        duration: frameDurationMicros
      });

      videoEncoder.encode(frame, { keyFrame: i % 120 === 0 });
      frame.close();

      if (i % 15 === 0) {
        var progress = Math.min(96, Math.round((i / Math.max(1, totalFrames)) * 96));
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

    var buffer = muxer.target.buffer;
    return new Blob([buffer], { type: 'video/mp4' });
  }

  window.renderOrbFormat = renderOrbFormat;
})();
