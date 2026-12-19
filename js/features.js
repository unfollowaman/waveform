(function () {
  'use strict';

  var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.documentElement.dataset.motion) {
    document.documentElement.dataset.motion = prefersReduced ? 'paused' : 'on';
  }

  var FLOWER_KEYS = ['rose', 'hibiscus', 'blue-cosmos', 'sunflower', 'white-daisy'];
  var FLOWER_PATHS = {
    'rose': 'assets/flowers/thumb/rose.webp',
    'hibiscus': 'assets/flowers/thumb/hibiscus.webp',
    'blue-cosmos': 'assets/flowers/thumb/blue-cosmos.webp',
    'sunflower': 'assets/flowers/thumb/sunflower.webp',
    'white-daisy': 'assets/flowers/thumb/white-daisy.webp'
  };

  var loadedFlowerImages = {};
  var requestedFlowerImages = {};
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
  var auraBtn = document.querySelector('.style-card[data-style="aura"]');

  var styleCardItems = [
    { btn: linesBtn, style: 'lines', radio: linesBtn ? linesBtn.querySelector('input[type="radio"]') : null, canvas: linesBtn ? linesBtn.querySelector('canvas') : null, cx: null },
    { btn: flowerBtn, style: 'flower', radio: flowerBtn ? flowerBtn.querySelector('input[type="radio"]') : null, canvas: flowerBtn ? flowerBtn.querySelector('canvas') : null, cx: null },
    { btn: orbBtn, style: 'orb', radio: orbBtn ? orbBtn.querySelector('input[type="radio"]') : null, canvas: orbBtn ? orbBtn.querySelector('canvas') : null, cx: null },
    { btn: auraBtn, style: 'aura', radio: auraBtn ? auraBtn.querySelector('input[type="radio"]') : null, canvas: auraBtn ? auraBtn.querySelector('canvas') : null, cx: null }
  ];

  styleCardItems.forEach(function (item) {
    if (item.canvas) {
      item.cx = item.canvas.getContext('2d');
    }
  });

  var renderBtn = document.getElementById('renderBtn');
  var renderFlowerBtn = document.getElementById('renderFlowerBtn');
  var renderOrbBtn = document.getElementById('renderOrbBtn');
  var renderAuraBtn = document.getElementById('renderAuraBtn');

  var linesPreview = document.querySelector('.canvas-container');
  var flowerPreview = document.getElementById('flower-preview-container');
  var flowerStageCanvas = document.getElementById('flowerStageCanvas');
  var flowerStageCtx = flowerStageCanvas ? flowerStageCanvas.getContext('2d') : null;
  var orbPreview = document.getElementById('orb-preview');
  var auraPreview = document.getElementById('aura-preview');

  var useMinAssets = !!document.querySelector('script[src*=".min.js"]');
  var loadedModules = {};
  function ensureLazyScript(key, devSrc, minSrc, cb) {
    if (loadedModules[key] === 'loaded') {
      if (cb) cb();
      return;
    }
    if (loadedModules[key]) {
      if (cb) loadedModules[key].push(cb);
      return;
    }
    loadedModules[key] = cb ? [cb] : [];
    var s = document.createElement('script');
    s.src = useMinAssets ? minSrc : devSrc;
    s.defer = true;
    s.onload = function () {
      var queue = loadedModules[key];
      loadedModules[key] = 'loaded';
      if (Array.isArray(queue)) {
        queue.forEach(function (fn) { fn(); });
      }
    };
    document.body.appendChild(s);
  }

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

  function drawAuraThumb(cx, w, h) {
    if (typeof window.renderAuraThumb === 'function') {
      window.renderAuraThumb(cx, w, h);
      return;
    }
    cx.fillStyle = '#000000';
    cx.fillRect(0, 0, w, h);

    var centerX = w / 2;
    var centerY = h / 2;
    var size = Math.min(w, h);
    var r = size * 0.27;

    var halo = cx.createRadialGradient(centerX, centerY, r * 0.25, centerX, centerY, size * 0.48);
    halo.addColorStop(0, 'rgba(255, 86, 36, 0.65)');
    halo.addColorStop(0.55, 'rgba(65, 72, 238, 0.34)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    cx.fillStyle = halo;
    cx.fillRect(0, 0, w, h);

    cx.save();
    cx.beginPath();
    for (var i = 0; i <= 64; i++) {
      var th = (i / 64) * Math.PI * 2;
      var mod = 1 + 0.22 * (Math.cos(4 * th) + 0.16 * Math.cos(8 * th));
      var rr = r * mod;
      var px = centerX + Math.cos(th) * rr;
      var py = centerY + Math.sin(th) * rr;
      if (i === 0) cx.moveTo(px, py);
      else cx.lineTo(px, py);
    }
    cx.closePath();
    var bodyGrad = cx.createLinearGradient(centerX, centerY - r, centerX, centerY + r);
    bodyGrad.addColorStop(0, '#ffd478');
    bodyGrad.addColorStop(0.45, '#ff4d1c');
    bodyGrad.addColorStop(1, '#2634ec');
    cx.fillStyle = bodyGrad;
    cx.fill();

    // Subtle dual-hue neon energy ring accent matching Section C
    cx.beginPath();
    cx.arc(centerX, centerY, size * 0.365, -0.45, Math.PI * 1.45);
    var ringGrad = cx.createLinearGradient(centerX - size * 0.36, centerY - size * 0.36, centerX + size * 0.36, centerY + size * 0.36);
    ringGrad.addColorStop(0, 'rgba(255, 118, 64, 0.72)');
    ringGrad.addColorStop(1, 'rgba(92, 114, 255, 0.68)');
    cx.strokeStyle = ringGrad;
    cx.lineWidth = Math.max(1, size * 0.012);
    cx.stroke();
    cx.restore();
  }

  function renderStyleThumbnails(onlyStyle) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Phase 1: Batch-read all target dimensions before mutating any canvas attributes (zero forced reflow)
    var measurements = [];
    styleCardItems.forEach(function (item) {
      if (!item.canvas || !item.cx) return;
      if (onlyStyle && item.style !== onlyStyle) return;
      var parent = item.canvas.parentElement;
      var rect = parent ? parent.getBoundingClientRect() : item.canvas.getBoundingClientRect();
      var w = Math.max(80, Math.round(rect.width || 160));
      var h = Math.max(60, Math.round(rect.height || 120));
      measurements.push({ item: item, w: w, h: h, pxW: Math.round(w * dpr), pxH: Math.round(h * dpr) });
    });

    // Phase 2: Resize & draw
    measurements.forEach(function (m) {
      var item = m.item;
      if (item.canvas.width !== m.pxW || item.canvas.height !== m.pxH) {
        item.canvas.width = m.pxW;
        item.canvas.height = m.pxH;
      }
      item.cx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (item.style === 'lines') {
        drawLinesThumb(item.cx, m.w, m.h);
      } else if (item.style === 'orb') {
        drawOrbThumb(item.cx, m.w, m.h);
      } else if (item.style === 'flower') {
        drawFlowerThumb(item.cx, m.w, m.h);
      } else if (item.style === 'aura') {
        drawAuraThumb(item.cx, m.w, m.h);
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

  function loadFlowerImage(key) {
    if (requestedFlowerImages[key]) return;
    requestedFlowerImages[key] = true;
    var img = new Image();
    img.src = FLOWER_PATHS[key];
    img.onload = function () {
      loadedFlowerImages[key] = img;
      if (key === 'rose') {
        renderStyleThumbnails('flower');
      }
      if (activeStyle === 'flower' && FLOWER_KEYS[activeFlowerIdx] === key) {
        startFlowerStageLoop();
      }
    };
  }

  function loadAllFlowerImages() {
    FLOWER_KEYS.forEach(loadFlowerImage);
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

    styleCardItems.forEach(function (item) {
      if (item.radio) {
        item.radio.checked = (item.style === style);
      }
    });

    if (renderBtn) renderBtn.hidden = (style !== 'lines');
    if (renderFlowerBtn) renderFlowerBtn.hidden = (style !== 'flower');
    if (renderOrbBtn) renderOrbBtn.hidden = (style !== 'orb');
    if (renderAuraBtn) renderAuraBtn.hidden = (style !== 'aura');

    if (flowerOptions) {
      flowerOptions.hidden = !isFlower;
    }

    if (linesPreview) linesPreview.classList.toggle('is-inactive', style !== 'lines');
    if (flowerPreview) flowerPreview.classList.toggle('is-inactive', style !== 'flower');
    if (orbPreview) orbPreview.classList.toggle('is-inactive', style !== 'orb');
    if (auraPreview) auraPreview.classList.toggle('is-inactive', style !== 'aura');

    if (isFlower) {
      loadAllFlowerImages();
      if (typeof window.initWaveformFlowerGrid === 'function') {
        window.initWaveformFlowerGrid();
      } else {
        ensureLazyScript('flower', 'js/flower.js', 'js/flower.min.js', function () {
          if (typeof window.initWaveformFlowerGrid === 'function') {
            window.initWaveformFlowerGrid();
          }
          window.dispatchEvent(new CustomEvent('stylechange', { detail: { style: 'flower' } }));
        });
      }
      startFlowerStageLoop();
    } else {
      stopFlowerStageLoop();
    }

    if (style === 'orb' && typeof window.drawOrbFrame !== 'function') {
      ensureLazyScript('orb-export', 'js/orb-export.js', 'js/orb-export.min.js');
      ensureLazyScript('orb', 'js/orb.js', 'js/orb.min.js', function () {
        window.dispatchEvent(new CustomEvent('stylechange', { detail: { style: 'orb' } }));
      });
    }

    if (style === 'aura' && typeof window.renderAuraFormat !== 'function') {
      ensureLazyScript('aura', 'js/aura.js', 'js/aura.min.js', function () {
        window.dispatchEvent(new CustomEvent('stylechange', { detail: { style: 'aura' } }));
      });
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

  styleCardItems.forEach(function (item) {
    var card = item.btn;
    if (!card) return;
    var style = item.style;
    if (item.radio) {
      item.radio.addEventListener('change', function () {
        if (item.radio.checked && activeStyle !== style) {
          selectStyle(style);
        }
      });
    }
    card.addEventListener('click', function () {
      if (activeStyle !== style) {
        selectStyle(style);
      }
    });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectStyle(style);
      }
    });
    if (style === 'flower') {
      card.addEventListener('pointerenter', function () {
        loadAllFlowerImages();
        if (typeof window.initWaveformFlowerGrid !== 'function') {
          ensureLazyScript('flower', 'js/flower.js', 'js/flower.min.js');
        }
      }, { once: true });
    } else if (style === 'orb') {
      card.addEventListener('pointerenter', function () {
        if (typeof window.drawOrbFrame !== 'function') {
          ensureLazyScript('orb-export', 'js/orb-export.js', 'js/orb-export.min.js');
          ensureLazyScript('orb', 'js/orb.js', 'js/orb.min.js');
        }
      }, { once: true });
    } else if (style === 'aura') {
      var warmAura = function () {
        if (typeof window.renderAuraFormat !== 'function') {
          ensureLazyScript('aura', 'js/aura.js', 'js/aura.min.js');
        }
      };
      card.addEventListener('pointerenter', warmAura, { once: true });
      card.addEventListener('focusin', warmAura, { once: true });
    }
  });

  if (fileInput) {
    fileInput.addEventListener('change', checkFileState);
  }
  window.addEventListener('audioloaded', function () {
    checkFileState();
    if (typeof window.renderAuraFormat !== 'function') {
      ensureLazyScript('aura', 'js/aura.js', 'js/aura.min.js');
    }
  });

  window.addEventListener('resize', function () { renderStyleThumbnails(); });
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
      [renderBtn, renderFlowerBtn, renderOrbBtn, renderAuraBtn].forEach(function (btn) {
        if (btn) {
          btn.disabled = true;
          btn.setAttribute('aria-disabled', 'true');
          btn.setAttribute('title', 'Video export is not supported in this browser. Try Chrome or Edge.');
        }
      });
    }
  }

  function bindHeroMicMaskSync() {
    var img = document.querySelector('.hero-mic-img');
    var wrap = document.querySelector('.hero-mic-wrap');
    if (!img || !wrap) return;
    var applyMask = function () {
      var src = img.currentSrc || img.src;
      if (src) {
        wrap.style.setProperty('--hero-mic-mask', 'url("' + src + '")');
      }
    };
    if (img.complete && img.naturalWidth > 0) {
      applyMask();
    } else {
      img.addEventListener('load', applyMask, { once: true });
    }
  }

  function scheduleAuraThumbBoot() {
    if (typeof window.renderAuraFormat === 'function') return;
    var trigger = function () {
      setTimeout(function () {
        if (typeof window.renderAuraFormat !== 'function') {
          ensureLazyScript('aura', 'js/aura.js', 'js/aura.min.js');
        }
      }, 3200);
    };
    if (document.readyState === 'complete') {
      trigger();
    } else {
      window.addEventListener('load', trigger, { once: true });
    }
  }

  function initFeatures() {
    bindHeroMicMaskSync();
    loadFlowerImage('rose');
    checkFileState();
    checkExportSupport();
    selectStyle('lines');
    renderStyleThumbnails();
    scheduleAuraThumbBoot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFeatures);
  } else {
    initFeatures();
  }

  window.cardLevel = cardLevel;
})();
