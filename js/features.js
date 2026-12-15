(function () {
  'use strict';

  var FLOWER_KEYS = ['rose', 'hibiscus', 'blue-cosmos', 'sunflower', 'white-daisy'];
  var FLOWER_PATHS = {
    'rose': 'assets/flowers/rose.webp',
    'hibiscus': 'assets/flowers/Hibiscus.webp',
    'blue-cosmos': 'assets/flowers/blue-cosmos.webp',
    'sunflower': 'assets/flowers/sunflower.webp',
    'white-daisy': 'assets/flowers/white daisy.webp'
  };

  var loadedFlowerImages = {};
  var builtHalftones = {};
  var activeStyle = 'lines';
  var animFrameId = null;
  var isHidden = document.hidden;
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // DOM references
  var dropZone = document.getElementById('dropZone');
  var fileInput = document.getElementById('fileInput');
  var replaceFileBtn = document.getElementById('replaceFileBtn');
  var flowerOptions = document.getElementById('flower-options');
  var flowerGrid = document.getElementById('flowerGrid');
  var aspectRatioSection = document.getElementById('aspectRatioSection');
  var card16x9 = document.getElementById('card16x9');
  var card9x16 = document.getElementById('card9x16');
  var previewCell = document.getElementById('preview-cell');
  var exportHint = document.getElementById('exportHint');

  var linesBtn = document.querySelector('.style-card[data-style="lines"]');
  var flowerBtn = document.querySelector('.style-card[data-style="flower"]');
  var orbBtn = document.querySelector('.style-card[data-style="orb"]');

  var styleCardItems = [
    { btn: linesBtn, style: 'lines', canvas: linesBtn ? linesBtn.querySelector('canvas') : null, cx: null },
    { btn: flowerBtn, style: 'flower', canvas: flowerBtn ? flowerBtn.querySelector('canvas') : null, cx: null },
    { btn: orbBtn, style: 'orb', canvas: orbBtn ? orbBtn.querySelector('canvas') : null, cx: null }
  ];
  styleCardItems.forEach(function (item) {
    if (item.canvas) {
      item.cx = item.canvas.getContext('2d');
    }
  });

  var renderBtn = document.getElementById('renderBtn');
  var renderFlowerBtn = document.getElementById('renderFlowerBtn');
  var renderOrbBtn = document.getElementById('renderOrbBtn');

  var linesPreview = document.querySelector('.canvas-container');
  var flowerPreview = document.getElementById('flower-preview-container');
  var flowerStageCanvas = document.getElementById('flowerStageCanvas');
  var flowerStageCtx = flowerStageCanvas ? flowerStageCanvas.getContext('2d') : null;
  var orbPreview = document.getElementById('orb-preview');

  var downloadContainer = document.getElementById('downloadContainer');
  var flowerDownloadContainer = document.getElementById('flowerDownloadContainer');
  var statusLine = document.getElementById('statusLine');
  var flowerStatusLine = document.getElementById('flowerStatusLine');

  function cardLevel(t) {
    return Math.min(1, Math.max(0, Math.sin(t * 2.3) * Math.sin(t * 0.9 + 1)) * 0.7 + 0.18 + 0.06 * Math.sin(t * 9));
  }

  function drawLinesCard(cx, size, t, lvl) {
    var N = 9;
    var gap = size * 0.04;
    var bw = (size * 0.76 - gap * (N - 1)) / N;
    var cy = size * 0.5;
    cx.fillStyle = '#ffffff';
    for (var i = 0; i < N; i++) {
      var u = (i / (N - 1)) * 2 - 1;
      var env = Math.exp(-u * u * 2.1);
      var v = 0.5 + 0.5 * Math.sin(i * 0.9 - t * 4.5 + Math.sin(i * 0.3 + t) * 1.5);
      var bh = size * 0.1 + size * 0.54 * env * lvl * (0.35 + 0.65 * v);
      var rad = Math.max(0, Math.min(bw / 2, bh / 2));
      cx.beginPath();
      if (cx.roundRect) {
        cx.roundRect(size * 0.12 + i * (bw + gap), cy - bh / 2, bw, bh, rad);
      } else {
        cx.rect(size * 0.12 + i * (bw + gap), cy - bh / 2, bw, bh);
      }
      cx.fill();
    }
  }

  function drawOrbCard(cx, size, t, lvl) {
    var R = size * 0.32 * (1 + lvl * 0.06);
    var X = size / 2;
    var Y = size / 2;
    var dots = 36;
    for (var i = 0; i < dots; i++) {
      var y = 1 - (2 * i + 1) / dots;
      var r = Math.sqrt(Math.max(0, 1 - y * y));
      var phi = i * 2.39996 + t * 0.9;
      var z = r * Math.sin(phi);
      var x = r * Math.cos(phi);
      var depth = (z + 1) * 0.5;
      cx.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.75 * depth).toFixed(2) + ')';
      cx.beginPath();
      cx.arc(X + x * R, Y + y * R, (1.1 + depth * 1.2) * (size / 40), 0, Math.PI * 2);
      cx.fill();
    }
  }

  function loadFlowerImages() {
    FLOWER_KEYS.forEach(function (key) {
      var img = new Image();
      img.src = FLOWER_PATHS[key];
      img.onload = function () {
        loadedFlowerImages[key] = img;
      };
    });
  }

  function getSelectedFlowerIndex() {
    if (!flowerGrid) return 0;
    var selected = flowerGrid.querySelector('.flower-preview-card.selected');
    if (selected && selected.dataset && selected.dataset.index !== undefined) {
      var idx = parseInt(selected.dataset.index, 10);
      if (!isNaN(idx) && idx >= 0 && idx < FLOWER_KEYS.length) return idx;
    }
    return 0;
  }

  function renderFlowerStage(t) {
    if (!flowerStageCanvas || !flowerStageCtx || activeStyle !== 'flower') return;
    var w = flowerStageCanvas.width;
    var h = flowerStageCanvas.height;
    var key = FLOWER_KEYS[getSelectedFlowerIndex()];
    var img = loadedFlowerImages[key];

    flowerStageCtx.fillStyle = '#000000';
    flowerStageCtx.fillRect(0, 0, w, h);

    if (img && window.WaveformHalftone) {
      var box = Math.min(w, h) * 0.82;
      var d = 6;
      var cacheKey = 'stage_' + key + '_' + Math.round(box) + '_' + d;
      if (!builtHalftones[cacheKey]) {
        builtHalftones[cacheKey] = window.WaveformHalftone.build(img, box, d);
      }
      var built = builtHalftones[cacheKey];
      if (built) {
        window.WaveformHalftone.draw(flowerStageCtx, built, w / 2, h / 2, t, 0, 0, 0);
      }
    }
  }

  function renderCardFrames(t) {
    var lvl = cardLevel(t);

    styleCardItems.forEach(function (item) {
      if (!item.canvas || !item.cx) return;
      var size = item.canvas.width;
      var cx = item.cx;
      cx.clearRect(0, 0, size, size);

      if (item.style === 'lines') {
        drawLinesCard(cx, size, t, lvl);
      } else if (item.style === 'orb') {
        drawOrbCard(cx, size, t, lvl);
      } else if (item.style === 'flower') {
        var idx = reducedMotion ? 0 : getSelectedFlowerIndex();
        var key = FLOWER_KEYS[idx] || 'rose';
        var img = loadedFlowerImages[key];
        if (img && window.WaveformHalftone) {
          var box = size * 0.82;
          var d = Math.max(3, Math.round(size * 0.055));
          var cacheKey = 'thumb_' + key + '_' + Math.round(box) + '_' + d;
          if (!builtHalftones[cacheKey]) {
            builtHalftones[cacheKey] = window.WaveformHalftone.build(img, box, d);
          }
          var built = builtHalftones[cacheKey];
          if (built) {
            window.WaveformHalftone.draw(cx, built, size / 2, size / 2, t, 0, 0, 0);
          }
        }
      }
    });

    if (activeStyle === 'flower') {
      renderFlowerStage(t);
    }
  }

  function loop(timestamp) {
    if (isHidden) {
      animFrameId = null;
      return;
    }
    renderCardFrames(timestamp / 1000);
    if (!reducedMotion) {
      animFrameId = requestAnimationFrame(loop);
    } else {
      animFrameId = null;
    }
  }

  function startLoop() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    if (reducedMotion) {
      renderCardFrames(2);
      return;
    }
    if (!isHidden) {
      animFrameId = requestAnimationFrame(loop);
    }
  }

  function stopLoop() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function updateStageAspect() {
    if (!previewCell) return;
    previewCell.dataset.style = activeStyle;
    previewCell.classList.remove('is-landscape', 'is-portrait', 'is-square');

    if (activeStyle === 'flower' || activeStyle === 'orb') {
      previewCell.classList.add('is-square');
    } else if (card9x16 && card9x16.classList.contains('selected')) {
      previewCell.classList.add('is-portrait');
    } else {
      previewCell.classList.add('is-landscape');
    }
  }

  function updateExportHint() {
    if (!exportHint) return;
    if (!window.workingAudioBuffer) {
      exportHint.textContent = 'Add an audio file above to enable export.';
      return;
    }
    if (activeStyle === 'flower') {
      exportHint.textContent = 'Exports a 1080×1080 square WebM video with audio.';
    } else if (activeStyle === 'orb') {
      exportHint.textContent = 'Exports a 1080×1080 square MP4 video.';
    } else {
      var ratio = (card9x16 && card9x16.classList.contains('selected')) ? '9:16 vertical' : '16:9 landscape';
      exportHint.textContent = 'Exports a ' + ratio + ' MP4 video with audio.';
    }
  }

  function updateAspectVisibility() {
    if (!aspectRatioSection) return;
    var hasAudio = !!window.workingAudioBuffer;
    var showAspect = (activeStyle === 'lines') && hasAudio;
    aspectRatioSection.classList.toggle('hidden', !showAspect);
  }

  function syncFileUI() {
    var hasFile = !!window.workingAudioBuffer;
    if (dropZone) {
      dropZone.classList.toggle('has-file', hasFile);
    }
    if (previewCell) {
      previewCell.classList.toggle('has-file', hasFile);
    }
    updateAspectVisibility();
    updateStageAspect();
    updateExportHint();
  }

  var continueBtn = document.getElementById('continueBtn');
  if (continueBtn) {
    continueBtn.addEventListener('click', function () {
      setTimeout(function () {
        updateAspectVisibility();
        updateExportHint();
      }, 0);
    });
  }

  function selectStyle(style) {
    activeStyle = style;
    var isFlower = (style === 'flower');

    if (linesBtn) linesBtn.setAttribute('aria-pressed', style === 'lines' ? 'true' : 'false');
    if (flowerBtn) flowerBtn.setAttribute('aria-pressed', style === 'flower' ? 'true' : 'false');
    if (orbBtn) orbBtn.setAttribute('aria-pressed', style === 'orb' ? 'true' : 'false');

    if (renderBtn) renderBtn.hidden = (style !== 'lines');
    if (renderFlowerBtn) renderFlowerBtn.hidden = (style !== 'flower');
    if (renderOrbBtn) renderOrbBtn.hidden = (style !== 'orb');

    if (flowerOptions) {
      flowerOptions.hidden = !isFlower;
    }

    if (linesPreview) linesPreview.classList.toggle('is-inactive', style !== 'lines');
    if (flowerPreview) flowerPreview.classList.toggle('is-inactive', style !== 'flower');
    if (orbPreview) orbPreview.classList.toggle('is-inactive', style !== 'orb');

    // Clear previous download/status banners when switching style
    if (downloadContainer) downloadContainer.classList.add('hidden');
    if (flowerDownloadContainer) flowerDownloadContainer.classList.add('hidden');
    if (statusLine) statusLine.classList.add('hidden');
    if (flowerStatusLine) flowerStatusLine.classList.add('hidden');

    updateAspectVisibility();
    updateStageAspect();
    updateExportHint();

    window.dispatchEvent(new CustomEvent('stylechange', { detail: { style: style } }));

    if (isFlower) {
      renderFlowerStage(performance.now() / 1000);
    }
  }

  // Style switcher interactions
  [linesBtn, flowerBtn, orbBtn].forEach(function (btn) {
    if (!btn) return;
    var style = btn.dataset.style;
    btn.addEventListener('click', function () {
      selectStyle(style);
    });
  });

  // Replace file button outside dropZone (avoids bubbling double-trigger)
  if (replaceFileBtn && fileInput) {
    replaceFileBtn.addEventListener('click', function () {
      fileInput.value = '';
      fileInput.click();
    });
  }

  // Keep stage aspect ratio synced when aspect cards are clicked
  if (card16x9) {
    card16x9.addEventListener('click', function () {
      setTimeout(function () {
        updateStageAspect();
        updateExportHint();
      }, 0);
    });
  }
  if (card9x16) {
    card9x16.addEventListener('click', function () {
      setTimeout(function () {
        updateStageAspect();
        updateExportHint();
      }, 0);
    });
  }

  // Ensure default 16:9 card looks selected when audio finishes loading
  window.addEventListener('audioloaded', function () {
    if (card16x9 && card9x16 && !card9x16.classList.contains('selected')) {
      card16x9.classList.add('selected');
      card16x9.setAttribute('aria-pressed', 'true');
      card9x16.classList.remove('selected');
      card9x16.setAttribute('aria-pressed', 'false');
    }
    syncFileUI();
  });

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      setTimeout(syncFileUI, 60);
    });
  }

  document.addEventListener('visibilitychange', function () {
    isHidden = document.hidden;
    if (isHidden) {
      stopLoop();
    } else {
      startLoop();
    }
  });

  function checkExportSupport() {
    var isSupported = (typeof VideoEncoder !== 'undefined') && (typeof AudioEncoder !== 'undefined');
    if (!isSupported) {
      if (exportHint) {
        exportHint.textContent = 'Video export requires a browser with WebCodecs support, such as Chrome or Edge.';
      }
      [renderBtn, renderFlowerBtn, renderOrbBtn].forEach(function (btn) {
        if (btn) {
          btn.disabled = true;
          btn.setAttribute('aria-disabled', 'true');
          btn.setAttribute('title', 'Video export is not supported in this browser. Try Chrome or Edge.');
        }
      });
    }
  }

  function initFeatures() {
    loadFlowerImages();
    checkExportSupport();
    selectStyle('lines');
    syncFileUI();
    startLoop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFeatures);
  } else {
    initFeatures();
  }

  window.cardLevel = cardLevel;
})();
