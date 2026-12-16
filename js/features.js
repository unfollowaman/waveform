(function () {
  'use strict';

  var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.documentElement.dataset.motion) {
    document.documentElement.dataset.motion = prefersReduced ? 'paused' : 'on';
  }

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
  var activeFlowerIdx = 0;

  var flowerStageAnimId = null;
  var isPageHidden = document.hidden;

  var dropZone = document.getElementById('dropZone');
  var fileInput = document.getElementById('fileInput');
  var flowerOptions = document.getElementById('flower-options');
  var flowerGrid = document.getElementById('flowerGrid');
  var previewCell = document.getElementById('preview-cell');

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

  function cardLevel(t) {
    return Math.min(1, Math.max(0, Math.sin(t * 2.3) * Math.sin(t * 0.9 + 1)) * 0.7 + 0.18 + 0.06 * Math.sin(t * 9));
  }

  // Honest monochrome thumbnail previews matching actual video output
  function drawLinesThumb(cx, w, h) {
    cx.fillStyle = '#000000';
    cx.fillRect(0, 0, w, h);

    var size = Math.min(w, h);
    var count = 17;
    var gap = w * 0.022;
    var totalW = w * 0.72;
    var barW = (totalW - gap * (count - 1)) / count;
    var startX = (w - totalW) / 2;
    var midY = h / 2;

    cx.fillStyle = '#ffffff';
    for (var i = 0; i < count; i++) {
      var dist = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2);
      var wave = 0.08 + 0.62 * Math.pow(Math.cos(dist * Math.PI * 0.5), 1.35) * (0.65 + 0.35 * Math.cos(i * 1.45));
      var barH = Math.max(barW * 1.15, size * 0.68 * wave);
      var r = Math.min(barW / 2, barH / 2);
      cx.beginPath();
      if (cx.roundRect) {
        cx.roundRect(startX + i * (barW + gap), midY - barH / 2, barW, barH, r);
      } else {
        cx.rect(startX + i * (barW + gap), midY - barH / 2, barW, barH);
      }
      cx.fill();
    }
  }

  function drawOrbThumb(cx, w, h) {
    cx.fillStyle = '#000000';
    cx.fillRect(0, 0, w, h);

    var size = Math.min(w, h);
    var count = 240;
    var golden = Math.PI * (3 - Math.sqrt(5));
    var radius = size * 0.37;
    var centerX = w / 2;
    var centerY = h / 2;
    var tilt = 0.35;
    var cosT = Math.cos(tilt);
    var sinT = Math.sin(tilt);
    var pts = [];

    for (var i = 0; i < count; i++) {
      var y = 1 - (2 * i + 1) / count;
      var r = Math.sqrt(Math.max(0, 1 - y * y));
      var phi = i * golden;
      var x0 = r * Math.cos(phi) * radius;
      var y0 = y * radius;
      var z0 = r * Math.sin(phi) * radius;
      var y1 = y0 * cosT - z0 * sinT;
      var z1 = y0 * sinT + z0 * cosT;
      pts.push({ x: x0, y: y1, z: z1 });
    }

    pts.sort(function (a, b) { return a.z - b.z; });

    for (var j = 0; j < pts.length; j++) {
      var pt = pts[j];
      var depth = (pt.z + radius) / (2 * radius);
      var dotR = Math.max(0.65, (0.009 + depth * 0.015) * size);
      var alpha = 0.22 + 0.78 * depth;
      cx.fillStyle = 'rgba(255,255,255,' + alpha.toFixed(3) + ')';
      cx.beginPath();
      cx.arc(centerX + pt.x, centerY + pt.y, dotR, 0, Math.PI * 2);
      cx.fill();
    }
  }

  function drawFlowerThumb(cx, w, h) {
    cx.fillStyle = '#000000';
    cx.fillRect(0, 0, w, h);

    var size = Math.min(w, h);
    var img = loadedFlowerImages['rose'];
    if (img && window.WaveformHalftone) {
      var box = size * 0.84;
      var d = Math.max(2, Math.round(size * 0.038));
      var cacheKey = 'thumb_rose_' + Math.round(box) + '_' + d;
      if (!builtHalftones[cacheKey]) {
        builtHalftones[cacheKey] = window.WaveformHalftone.build(img, box, d);
      }
      var built = builtHalftones[cacheKey];
      if (built) {
        window.WaveformHalftone.draw(cx, built, w / 2, h / 2, 1.8, 0, 0, 0);
      }
    }
  }

  function renderStyleThumbnails() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    styleCardItems.forEach(function (item) {
      if (!item.canvas || !item.cx) return;
      var parent = item.canvas.parentElement;
      var rect = parent ? parent.getBoundingClientRect() : item.canvas.getBoundingClientRect();
      var w = Math.max(80, Math.round(rect.width || 160));
      var h = Math.max(60, Math.round(rect.height || 120));
      var pxW = Math.round(w * dpr);
      var pxH = Math.round(h * dpr);

      if (item.canvas.width !== pxW || item.canvas.height !== pxH) {
        item.canvas.width = pxW;
        item.canvas.height = pxH;
      }

      item.cx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (item.style === 'lines') {
        drawLinesThumb(item.cx, w, h);
      } else if (item.style === 'orb') {
        drawOrbThumb(item.cx, w, h);
      } else if (item.style === 'flower') {
        drawFlowerThumb(item.cx, w, h);
      }
    });
  }

  // Focal Stage Flower Preview
  function renderFlowerStageFrame(t) {
    if (!flowerStageCanvas || !flowerStageCtx) return;
    var w = flowerStageCanvas.width;
    var h = flowerStageCanvas.height;

    flowerStageCtx.fillStyle = '#000000';
    flowerStageCtx.fillRect(0, 0, w, h);

    var key = FLOWER_KEYS[activeFlowerIdx] || 'rose';
    var img = loadedFlowerImages[key];
    if (!img || !window.WaveformHalftone) return;

    var box = Math.min(w, h) * 0.8;
    var d = Math.max(5, Math.round(box * 0.015));
    var cacheKey = 'stage_' + key + '_' + Math.round(box) + '_' + d;

    if (!builtHalftones[cacheKey]) {
      builtHalftones[cacheKey] = window.WaveformHalftone.build(img, box, d);
    }

    var built = builtHalftones[cacheKey];
    if (built) {
      window.WaveformHalftone.draw(flowerStageCtx, built, w / 2, h / 2, t, 0, 0, activeFlowerIdx * 1.1);
    }
  }

  function stopFlowerStageLoop() {
    if (flowerStageAnimId) {
      cancelAnimationFrame(flowerStageAnimId);
      flowerStageAnimId = null;
    }
  }

  function startFlowerStageLoop() {
    stopFlowerStageLoop();
    if (activeStyle !== 'flower') return;
    if (document.documentElement.dataset.motion === 'paused') {
      renderFlowerStageFrame(2);
      return;
    }
    if (isPageHidden) return;

    function tick(ts) {
      if (activeStyle !== 'flower' || isPageHidden) {
        flowerStageAnimId = null;
        return;
      }
      renderFlowerStageFrame(ts / 1000);
      flowerStageAnimId = requestAnimationFrame(tick);
    }

    flowerStageAnimId = requestAnimationFrame(tick);
  }

  function loadFlowerImages() {
    FLOWER_KEYS.forEach(function (key) {
      var img = new Image();
      img.src = FLOWER_PATHS[key];
      img.onload = function () {
        loadedFlowerImages[key] = img;
        if (key === 'rose') {
          renderStyleThumbnails();
        }
        if (activeStyle === 'flower' && FLOWER_KEYS[activeFlowerIdx] === key) {
          startFlowerStageLoop();
        }
      };
    });
  }

  function checkFileState() {
    var hasFile = !!window.workingAudioBuffer;
    if (dropZone) {
      dropZone.classList.toggle('has-file', hasFile);
    }
    if (previewCell) {
      previewCell.classList.toggle('has-file', hasFile);
    }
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

    if (isFlower) {
      startFlowerStageLoop();
    } else {
      stopFlowerStageLoop();
    }

    window.dispatchEvent(new CustomEvent('stylechange', { detail: { style: style } }));
  }

  // Sync stage preview when a flower pattern card is selected
  if (flowerGrid) {
    flowerGrid.addEventListener('click', function (e) {
      var card = e.target.closest('.flower-preview-card');
      if (!card) return;
      var idx = Number(card.dataset.index);
      if (!isNaN(idx)) {
        activeFlowerIdx = idx;
        startFlowerStageLoop();
      }
    });
    flowerGrid.addEventListener('keydown', function (e) {
      if (['Enter', ' ', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(e.key) !== -1) {
        setTimeout(function () {
          var selected = flowerGrid.querySelector('.flower-preview-card.selected');
          if (selected) {
            var idx = Number(selected.dataset.index);
            if (!isNaN(idx)) {
              activeFlowerIdx = idx;
              startFlowerStageLoop();
            }
          }
        }, 0);
      }
    });
  }

  [linesBtn, flowerBtn, orbBtn].forEach(function (card) {
    if (!card) return;
    var style = card.dataset.style;
    card.addEventListener('click', function () {
      selectStyle(style);
    });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectStyle(style);
      }
    });
  });

  if (fileInput) {
    fileInput.addEventListener('change', checkFileState);
  }
  window.addEventListener('audioloaded', checkFileState);

  window.addEventListener('resize', renderStyleThumbnails);
  document.addEventListener('visibilitychange', function () {
    isPageHidden = document.hidden;
    if (isPageHidden) {
      stopFlowerStageLoop();
    } else if (activeStyle === 'flower') {
      startFlowerStageLoop();
    }
  });

  function checkExportSupport() {
    var isSupported = (typeof VideoEncoder !== 'undefined') && (typeof AudioEncoder !== 'undefined');
    if (!isSupported) {
      var warning = document.getElementById('export-warning');
      if (warning) {
        warning.textContent = 'Video export requires Chrome, Edge, or another browser with WebCodecs support.';
        warning.classList.remove('hidden');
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
    checkFileState();
    checkExportSupport();
    selectStyle('lines');
    renderStyleThumbnails();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFeatures);
  } else {
    initFeatures();
  }

  window.cardLevel = cardLevel;
})();
