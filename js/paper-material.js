/* ==========================================================================
   WAVEFORM — PROCEDURAL COTTON-RAG PAPER & RESPONSIVE TORN-EDGE ENGINE
   Production material engine extracted from Waveform Handmade Paper Material Lab.
   Generates deterministic prime-tiled cotton fibres, matte tooth micrograin,
   slurry pulp clouding, and responsive torn-perimeter SVG layers.
   ========================================================================== */
(function () {
  "use strict";

  const rootStyle = document.documentElement.style;

  /* ------------------------------------------------------------------------
     1. DETERMINISTIC PRNG (Mulberry32)
     Guarantees reproducible handmade paper grain & torn edges across loads.
     ------------------------------------------------------------------------ */
  function createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------------
     2. LAYER 2 — SEAMLESS VECTOR COTTON FIBRE TILE GENERATOR
     Toroidally wraps every curved cotton strand across all 9 tile offsets
     so zero tile seams ever appear, using non-repeating prime sizes.
     ------------------------------------------------------------------------ */
  function buildFibreTileDataUri(config) {
    const {
      size,
      seed,
      count,
      lenMin,
      lenMax,
      wMin,
      wMax,
      darkOpacity,
      lightOpacity,
      speckCount
    } = config;
    const rand = createRng(seed);
    const paths = [];
    const fmt = (n) => n.toFixed(1);

    const darkPalette = ["#8B7662", "#9D8875", "#7C6855", "#A69381"];
    const lightPalette = ["#FFFDFB", "#FAF4EC", "#F6EFE6"];

    for (let i = 0; i < count; i++) {
      const x0 = rand() * size;
      const y0 = rand() * size;
      const angle = rand() * Math.PI * 2;
      const len = lenMin + Math.pow(rand(), 1.35) * (lenMax - lenMin);
      const x2 = x0 + Math.cos(angle) * len;
      const y2 = y0 + Math.sin(angle) * len;

      const midX = (x0 + x2) * 0.5;
      const midY = (y0 + y2) * 0.5;
      const bend = (rand() - 0.5) * len * 0.48;
      const cx = midX - Math.sin(angle) * bend;
      const cy = midY + Math.cos(angle) * bend;

      const isLight = rand() < 0.44;
      const color = isLight
        ? lightPalette[Math.floor(rand() * lightPalette.length)]
        : darkPalette[Math.floor(rand() * darkPalette.length)];
      const op = (isLight ? lightOpacity : darkOpacity) * (0.48 + rand() * 0.72);
      const sw = wMin + Math.pow(rand(), 1.4) * (wMax - wMin);

      const minX = Math.min(x0, cx, x2);
      const maxX = Math.max(x0, cx, x2);
      const minY = Math.min(y0, cy, y2);
      const maxY = Math.max(y0, cy, y2);

      const oxList = [0];
      if (minX < 0) oxList.push(size);
      if (maxX > size) oxList.push(-size);

      const oyList = [0];
      if (minY < 0) oyList.push(size);
      if (maxY > size) oyList.push(-size);

      for (let a = 0; a < oxList.length; a++) {
        for (let b = 0; b < oyList.length; b++) {
          const dx = oxList[a];
          const dy = oyList[b];
          paths.push(
            `<path d="M${fmt(x0 + dx)} ${fmt(y0 + dy)} Q${fmt(cx + dx)} ${fmt(cy + dy)} ${fmt(x2 + dx)} ${fmt(y2 + dy)}" ` +
            `stroke="${color}" stroke-opacity="${op.toFixed(3)}" stroke-width="${sw.toFixed(2)}"/>`
          );
        }
      }
    }

    for (let i = 0; i < speckCount; i++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const sr = 0.25 + rand() * 0.48;
      const sop = darkOpacity * (0.35 + rand() * 0.55);
      paths.push(
        `<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="${sr.toFixed(2)}" fill="#8A7460" fill-opacity="${sop.toFixed(3)}" stroke="none"/>`
      );
    }

    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
      `<g fill="none" stroke-linecap="round">${paths.join("")}</g></svg>`;

    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  }

  /* ------------------------------------------------------------------------
     3. LAYER 3 & 4 — PERIODIC MATTE TOOTH (MICROGRAIN) & PULP CLOUDING
     ------------------------------------------------------------------------ */
  function makePeriodicNoiseGrid(gridN, seed) {
    const rand = createRng(seed);
    const grid = new Float32Array(gridN * gridN);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();
    return function sample(u, v) {
      const x = ((u % 1) + 1) % 1 * gridN;
      const y = ((v % 1) + 1) % 1 * gridN;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const x1 = (x0 + 1) % gridN;
      const y1 = (y0 + 1) % gridN;
      const fx = x - x0;
      const fy = y - y0;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const n00 = grid[y0 * gridN + x0];
      const n10 = grid[y0 * gridN + x1];
      const n01 = grid[y1 * gridN + x0];
      const n11 = grid[y1 * gridN + x1];
      const nx0 = n00 + (n10 - n00) * sx;
      const nx1 = n01 + (n11 - n01) * sx;
      return nx0 + (nx1 - nx0) * sy;
    };
  }

  function buildMatteToothDataUri(size, seed, strength) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(size, size);
    const data = img.data;

    const gFine = makePeriodicNoiseGrid(Math.round(size / 2.6), seed);
    const gMed = makePeriodicNoiseGrid(Math.round(size / 6.5), seed + 17);
    const gMicro = makePeriodicNoiseGrid(Math.round(size / 1.4), seed + 53);

    const hField = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        hField[y * size + x] =
          gMicro(u, v) * 0.42 +
          gFine(u, v) * 0.36 +
          gMed(u, v) * 0.22;
      }
    }

    for (let y = 0; y < size; y++) {
      const yPrev = (y - 1 + size) % size;
      for (let x = 0; x < size; x++) {
        const xPrev = (x - 1 + size) % size;
        const idx = y * size + x;
        const h = hField[idx];
        const slope = (h - hField[y * size + xPrev]) * 0.6 + (h - hField[yPrev * size + x]) * 0.6;
        const delta = slope * 1.45 + (h - 0.5) * 0.32;

        const p = idx * 4;
        if (delta >= 0) {
          data[p] = 255;
          data[p + 1] = 252;
          data[p + 2] = 247;
          data[p + 3] = Math.min(255, Math.round(delta * 56 * strength));
        } else {
          data[p] = 110;
          data[p + 1] = 90;
          data[p + 2] = 73;
          data[p + 3] = Math.min(255, Math.round(-delta * 46 * strength));
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return `url("${canvas.toDataURL("image/png")}")`;
  }

  function buildPulpCloudDataUri(size, seed, strength) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(size, size);
    const data = img.data;

    const gLow = makePeriodicNoiseGrid(5, seed);
    const gMid = makePeriodicNoiseGrid(11, seed + 31);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const val = gLow(u, v) * 0.62 + gMid(u, v) * 0.38 - 0.5;
        const p = (y * size + x) * 4;
        if (val >= 0) {
          data[p] = 255;
          data[p + 1] = 251;
          data[p + 2] = 246;
          data[p + 3] = Math.min(255, Math.round(val * 34 * strength));
        } else {
          data[p] = 128;
          data[p + 1] = 104;
          data[p + 2] = 84;
          data[p + 3] = Math.min(255, Math.round(-val * 28 * strength));
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return `url("${canvas.toDataURL("image/png")}")`;
  }

  /* ------------------------------------------------------------------------
     4. INITIALIZE ALL SEAMLESS MATERIAL TEXTURE CHANNELS
     ------------------------------------------------------------------------ */
  let currentGrainStrength = 1.0;

  function applyGrainChannels(strength) {
    currentGrainStrength = strength;
    rootStyle.setProperty("--paper-grain-intensity", strength.toFixed(2));
    rootStyle.setProperty("--paper-grain-tile", buildMatteToothDataUri(211, 6101, 0.92 * strength));
    rootStyle.setProperty("--paper-pulp-tile", buildPulpCloudDataUri(196, 8219, 0.85 * strength));
    rootStyle.setProperty("--paper-sheet-grain-tile", buildMatteToothDataUri(211, 6709, 0.54 * strength));
    rootStyle.setProperty("--paper-sheet-pulp-tile", buildPulpCloudDataUri(196, 8831, 0.48 * strength));
  }

  function initMaterialTextures(force) {
    if (!force) {
      // Static default cotton-rag fibre, matte tooth, and pulp tiles are pre-baked
      // into assets/paper/* and loaded via CSS variables for zero-JS First Paint.
      return;
    }

    const pageFibresLg = buildFibreTileDataUri({
      size: 293,
      seed: 1049,
      count: 340,
      lenMin: 6,
      lenMax: 24,
      wMin: 0.34,
      wMax: 0.88,
      darkOpacity: 0.145,
      lightOpacity: 0.28,
      speckCount: 28
    });
    const pageFibresSm = buildFibreTileDataUri({
      size: 197,
      seed: 3371,
      count: 260,
      lenMin: 2.8,
      lenMax: 11,
      wMin: 0.24,
      wMax: 0.56,
      darkOpacity: 0.125,
      lightOpacity: 0.24,
      speckCount: 18
    });

    const sheetFibresLg = buildFibreTileDataUri({
      size: 293,
      seed: 2411,
      count: 290,
      lenMin: 4.5,
      lenMax: 16.5,
      wMin: 0.24,
      wMax: 0.54,
      darkOpacity: 0.075,
      lightOpacity: 0.18,
      speckCount: 14
    });
    const sheetFibresSm = buildFibreTileDataUri({
      size: 197,
      seed: 5119,
      count: 230,
      lenMin: 2.2,
      lenMax: 8.5,
      wMin: 0.2,
      wMax: 0.42,
      darkOpacity: 0.068,
      lightOpacity: 0.16,
      speckCount: 10
    });

    rootStyle.setProperty("--paper-fibres-lg", pageFibresLg);
    rootStyle.setProperty("--paper-fibres-sm", pageFibresSm);
    rootStyle.setProperty("--paper-sheet-fibres-lg", sheetFibresLg);
    rootStyle.setProperty("--paper-sheet-fibres-sm", sheetFibresSm);

    applyGrainChannels(currentGrainStrength);
  }

  /* ------------------------------------------------------------------------
     5. COLOUR HARMONY HELPER (PRESERVES NATURAL WARM IVORY FAMILY)
     ------------------------------------------------------------------------ */
  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n)));
  }

  function shiftHexRgb(hex, dr, dg, db) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    const r = clampByte(((num >> 16) & 255) + dr);
    const g = clampByte(((num >> 8) & 255) + dg);
    const b = clampByte((num & 255) + db);
    return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  let currentEdgeRoughness = 1.0;
  let currentSheetHex = "#f9f4ee";

  function applyPaperColorFamily(sheetHex) {
    const pageBg = shiftHexRgb(sheetHex, -14, -19, -22);
    const insetBg = shiftHexRgb(sheetHex, -6, -8, -10);
    const labelBg = shiftHexRgb(sheetHex, -1, -2, -2);

    rootStyle.setProperty("--paper-sheet-bg", sheetHex);
    rootStyle.setProperty("--paper-page-bg", pageBg);
    rootStyle.setProperty("--paper-inset-bg", insetBg);
    rootStyle.setProperty("--paper-label-bg", labelBg);

    currentSheetHex = sheetHex;
    refreshAllTornEdges(true);
  }

  /* ------------------------------------------------------------------------
     6. PHASE 3 — UPWARD-LIFTED TORN EDGE & EXPOSED FIBRE PHYSICS ENGINE
     ------------------------------------------------------------------------ */
  const edgeScaleMap = [
    { ids: ["disp-sheet-macro", "clip-sheet-macro"], base: 11.5 },
    { ids: ["disp-sheet-micro", "clip-sheet-micro"], base: 4.8 },
    { ids: ["disp-sheet-lip"], base: 3.0 },
    { ids: ["disp-inset-macro", "clip-inset-macro"], base: 7.4 },
    { ids: ["disp-inset-micro", "clip-inset-micro"], base: 3.4 },
    { ids: ["disp-label-macro", "clip-label-macro"], base: 6.4 },
    { ids: ["disp-label-micro", "clip-label-micro"], base: 3.0 }
  ];

  const NATURAL_FIBRE_PALETTE = [
    { color: "#FFFEFC", weight: 0.17, opMin: 0.56, opMax: 0.88, bright: true },
    { color: "#FAF4EC", weight: 0.23, opMin: 0.54, opMax: 0.86, bright: true },
    { color: "#F3EAE0", weight: 0.21, opMin: 0.52, opMax: 0.84, bright: true },
    { color: "#E6DACD", weight: 0.15, opMin: 0.46, opMax: 0.78, bright: false },
    { color: "#C9BFB3", weight: 0.11, opMin: 0.34, opMax: 0.62, bright: false },
    { color: "#AF9E8E", weight: 0.08, opMin: 0.28, opMax: 0.52, bright: false },
    { color: "#8E7A68", weight: 0.05, opMin: 0.24, opMax: 0.42, bright: false }
  ];

  const MUSTARD_FIBRE_PALETTE = [
    { color: "#FFF8E6", weight: 0.16, opMin: 0.54, opMax: 0.84, bright: true },
    { color: "#F8E0A0", weight: 0.26, opMin: 0.55, opMax: 0.86, bright: true },
    { color: "#F0CB74", weight: 0.24, opMin: 0.52, opMax: 0.84, bright: true },
    { color: "#E3B85A", weight: 0.16, opMin: 0.46, opMax: 0.76, bright: false },
    { color: "#CFA14B", weight: 0.10, opMin: 0.36, opMax: 0.62, bright: false },
    { color: "#B3883D", weight: 0.08, opMin: 0.28, opMax: 0.48, bright: false }
  ];

  function pickWeightedTone(palette, rand) {
    let r = rand();
    for (let i = 0; i < palette.length; i++) {
      r -= palette[i].weight;
      if (r <= 0) return palette[i];
    }
    return palette[0];
  }

  function sampleRoundedRectPerimeter(w, h, radius, stepPx) {
    const r = Math.max(2, Math.min(radius, w * 0.42, h * 0.42));
    const topLen = Math.max(0, w - 2 * r);
    const sideLen = Math.max(0, h - 2 * r);
    const arcLen = Math.PI * 0.5 * r;
    const total = 2 * topLen + 2 * sideLen + 4 * arcLen;
    const count = Math.max(48, Math.round(total / stepPx));
    const pts = [];

    const segs = [
      { type: "line", len: topLen, side: "top", x0: r, y0: 0, x1: w - r, y1: 0, nx: 0, ny: -1, tx: 1, ty: 0 },
      { type: "arc", len: arcLen, side: "corner", cx: w - r, cy: r, a0: -Math.PI / 2, a1: 0 },
      { type: "line", len: sideLen, side: "right", x0: w, y0: r, x1: w, y1: h - r, nx: 1, ny: 0, tx: 0, ty: 1 },
      { type: "arc", len: arcLen, side: "corner", cx: w - r, cy: h - r, a0: 0, a1: Math.PI / 2 },
      { type: "line", len: topLen, side: "bottom", x0: w - r, y0: h, x1: r, y1: h, nx: 0, ny: 1, tx: -1, ty: 0 },
      { type: "arc", len: arcLen, side: "corner", cx: r, cy: h - r, a0: Math.PI / 2, a1: Math.PI },
      { type: "line", len: sideLen, side: "left", x0: 0, y0: h - r, x1: 0, y1: r, nx: -1, ny: 0, tx: 0, ty: -1 },
      { type: "arc", len: arcLen, side: "corner", cx: r, cy: r, a0: Math.PI, a1: Math.PI * 1.5 }
    ];

    for (let i = 0; i < count; i++) {
      let dist = (i / count) * total;
      let sIdx = 0;
      while (sIdx < segs.length - 1 && dist > segs[sIdx].len) {
        dist -= segs[sIdx].len;
        sIdx++;
      }
      const seg = segs[sIdx];
      const t = seg.len > 0 ? dist / seg.len : 0;

      if (seg.type === "line") {
        pts.push({
          s: (i / count) * total,
          u: i / count,
          x: seg.x0 + (seg.x1 - seg.x0) * t,
          y: seg.y0 + (seg.y1 - seg.y0) * t,
          nx: seg.nx,
          ny: seg.ny,
          tx: seg.tx,
          ty: seg.ty,
          side: seg.side
        });
      } else {
        const ang = seg.a0 + (seg.a1 - seg.a0) * t;
        const nx = Math.cos(ang);
        const ny = Math.sin(ang);
        pts.push({
          s: (i / count) * total,
          u: i / count,
          x: seg.cx + nx * r,
          y: seg.cy + ny * r,
          nx,
          ny,
          tx: -ny,
          ty: nx,
          side: "corner"
        });
      }
    }

    return { pts, total };
  }

  function createPeriodicWave(rand, harmonicPairs) {
    const terms = harmonicPairs.map(([cycles, amp]) => ({
      k: Math.max(1, Math.round(cycles)),
      amp,
      phase: rand() * Math.PI * 2
    }));
    return function (u) {
      let sum = 0;
      const tau = u * Math.PI * 2;
      for (let i = 0; i < terms.length; i++) {
        sum += Math.sin(tau * terms[i].k + terms[i].phase) * terms[i].amp;
      }
      return sum;
    };
  }

  function buildClosedPathD(points) {
    if (!points.length) return "";
    const fmt = (n) => n.toFixed(2);
    let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
    for (let i = 1; i < points.length; i++) {
      d += ` L ${fmt(points[i].x)} ${fmt(points[i].y)}`;
    }
    return d + " Z";
  }

  function bpDensityStep(side, lift, baseSpacing) {
    const sideFactor = side === "bottom" ? 0.82 : side === "corner" ? 1.15 : 1.0;
    const liftFactor = 1.18 - lift * 0.42;
    return Math.max(0.8, baseSpacing * sideFactor * liftFactor);
  }

  function synthesizeTornEdgeSvgMarkup(w, h, profile, seed, roughness, zoom) {
    const z = zoom || 1;
    const rand = createRng(seed);
    const fmt = (n) => n.toFixed(2);
    const effRough = Math.max(0, Math.min(2.0, roughness));

    const stepPx = profile.step * z;
    const { pts, total } = sampleRoundedRectPerimeter(w, h, profile.radius * z, stepPx);
    const physTotal = total / z;

    const macroWave = createPeriodicWave(rand, [
      [Math.max(2, physTotal / 185), 0.72],
      [Math.max(3, physTotal / 112), 0.56],
      [Math.max(5, physTotal / 64), 0.36]
    ]);
    const microTearWave = createPeriodicWave(rand, [
      [Math.max(8, physTotal / 27), 0.42],
      [Math.max(14, physTotal / 14), 0.3],
      [Math.max(24, physTotal / 8.5), 0.2]
    ]);
    const liftWave = createPeriodicWave(rand, [
      [Math.max(2, physTotal / 210), 0.44],
      [Math.max(4, physTotal / 95), 0.34],
      [Math.max(7, physTotal / 48), 0.22]
    ]);

    const edgePts = [];
    const flangePts = [];

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const sideMult =
        p.side === "bottom" ? 1.24 :
        p.side === "corner" ? 0.78 :
        p.side === "top" ? 0.92 : 1.0;

      const rawLift = 0.46 + liftWave(p.u) * 0.54;
      const bottomBoost = p.side === "bottom" ? 0.14 : (p.side === "corner" ? -0.05 : 0);
      const lift = Math.max(0.06, Math.min(1.0, (rawLift + bottomBoost) * (0.25 + 0.75 * Math.min(1.3, effRough))));

      const microJitter = (rand() - 0.5) * 0.52 * profile.microAmp;
      const disp =
        (macroWave(p.u) * profile.macroAmp + microTearWave(p.u) * profile.microAmp + microJitter) *
        sideMult *
        effRough *
        z;

      const baseOffset = -0.8 * z + disp;
      const ex = p.x + p.nx * baseOffset;
      const ey = p.y + p.ny * baseOffset;

      const flangeGrow =
        (0.42 + lift * profile.flangeMax + rand() * 0.42) *
        sideMult *
        Math.min(1.45, effRough) *
        z;

      const liftY = p.side === "bottom" ? -lift * 0.45 * z * Math.min(1.3, effRough) : 0;

      edgePts.push({
        x: ex,
        y: ey + liftY,
        nx: p.nx,
        ny: p.ny,
        tx: p.tx,
        ty: p.ty,
        side: p.side,
        lift,
        s: p.s
      });

      flangePts.push({
        x: ex + p.nx * flangeGrow,
        y: ey + liftY + p.ny * flangeGrow
      });
    }

    const clipPathD = buildClosedPathD(edgePts);
    const flangePathD = buildClosedPathD(flangePts);

    const liftedShadowPaths = [];
    const liftedRimLightPaths = [];
    const liftedRimSubtlePaths = [];

    let runStart = -1;
    for (let i = 0; i <= edgePts.length; i++) {
      const isLifted = i < edgePts.length && edgePts[i].lift > 0.48 && effRough > 0.08;
      if (isLifted && runStart === -1) {
        runStart = i;
      } else if (!isLifted && runStart !== -1) {
        if (i - runStart >= 3) {
          let segD = "";
          let lipD = "";
          let avgLift = 0;
          let isBottom = false;
          for (let k = runStart; k < i; k++) {
            const pt = edgePts[k];
            const fp = flangePts[k];
            avgLift += pt.lift;
            if (pt.side === "bottom") isBottom = true;
            segD += (k === runStart ? "M " : " L ") + `${fmt(pt.x)} ${fmt(pt.y)}`;
            const hx = pt.x * 0.58 + fp.x * 0.42;
            const hy = pt.y * 0.58 + fp.y * 0.42 - 0.25 * z;
            lipD += (k === runStart ? "M " : " L ") + `${fmt(hx)} ${fmt(hy)}`;
          }
          avgLift /= (i - runStart);

          const dropY = (1.6 + avgLift * (isBottom ? 2.6 : 1.5)) * z * profile.shadowScale;
          const dropX = 0.35 * z;
          const shOpacity = (0.11 + avgLift * (isBottom ? 0.16 : 0.09)) * profile.shadowScale;
          const shWidth = (2.1 + avgLift * 1.8) * z;
          liftedShadowPaths.push(
            `<path d="${segD}" transform="translate(${fmt(dropX)} ${fmt(dropY)})" fill="none" stroke="#66513F" stroke-opacity="${shOpacity.toFixed(3)}" stroke-width="${fmt(shWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`
          );

          const hiOp = (0.34 + avgLift * 0.38) * (profile.isMustard ? 0.72 : 1.0);
          const hiWidth = (1.05 + avgLift * 1.15) * z;
          liftedRimLightPaths.push(
            `<path d="${lipD}" fill="none" stroke="${profile.lipHighlight}" stroke-opacity="${hiOp.toFixed(3)}" stroke-width="${fmt(hiWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`
          );
        }
        runStart = -1;
      }
    }

    liftedRimSubtlePaths.push(
      `<path d="${clipPathD}" fill="none" stroke="${profile.lipHighlight}" stroke-opacity="${profile.isMustard ? "0.26" : "0.42"}" stroke-width="${fmt(1.05 * z)}" stroke-linejoin="round"/>`
    );

    const fibreShadowParts = [];
    const fibreBodyParts = [];
    const fibreHighlightParts = [];
    const palette = profile.isMustard ? MUSTARD_FIBRE_PALETTE : NATURAL_FIBRE_PALETTE;

    if (effRough > 0.04) {
      let cursor = rand() * 3;
      const totalPts = edgePts.length;

      while (cursor < totalPts) {
        const idx = Math.floor(cursor) % totalPts;
        const pt = edgePts[idx];

        const clusterRoll = rand();
        const clusterSize =
          clusterRoll < 0.24 ? (2 + Math.floor(rand() * 3)) :
          clusterRoll < 0.84 ? 1 : 0;

        for (let c = 0; c < clusterSize; c++) {
          const localIdx = (idx + Math.round((rand() - 0.5) * 2) + totalPts) % totalPts;
          const bp = edgePts[localIdx];

          const sideFibreScale =
            bp.side === "bottom" ? 1.18 :
            bp.side === "corner" ? 0.82 : 0.98;

          const lenRoll = rand();
          let physLen;
          if (lenRoll < 0.56) {
            physLen = profile.fibreMin + rand() * (profile.fibreMid - profile.fibreMin);
          } else if (lenRoll < 0.91) {
            physLen = profile.fibreMid + rand() * (profile.fibreMax - profile.fibreMid);
          } else {
            physLen = profile.fibreMax + rand() * (profile.fibreLong - profile.fibreMax);
          }
          const len = physLen * sideFibreScale * (0.68 + bp.lift * 0.52) * Math.min(1.65, effRough) * z;

          const rootInset = (0.7 + rand() * 1.4) * z;
          const jitterT = (rand() - 0.5) * 2.4 * z;
          const rx = bp.x - bp.nx * rootInset + bp.tx * jitterT;
          const ry = bp.y - bp.ny * rootInset + bp.ty * jitterT;

          const baseAngle = Math.atan2(bp.ny, bp.nx);
          const splay = (rand() - 0.5) * 1.65;
          const angle = baseAngle + splay;

          const curlUpY = -(0.22 + bp.lift * 0.72) * (0.4 + rand() * 0.8) * z;
          const tipX = rx + Math.cos(angle) * (len + rootInset * 0.55);
          const tipY = ry + Math.sin(angle) * (len + rootInset * 0.55) + curlUpY;

          const midX = (rx + tipX) * 0.5;
          const midY = (ry + tipY) * 0.5;
          const bow = (rand() - 0.5) * len * 0.58;
          const cx = midX - Math.sin(angle) * bow;
          const cy = midY + Math.cos(angle) * bow + curlUpY * 0.45;

          const strokeW = (profile.wMin + Math.pow(rand(), 1.35) * (profile.wMax - profile.wMin)) * z;
          const tone = pickWeightedTone(palette, rand);
          const opacity = tone.opMin + rand() * (tone.opMax - tone.opMin);

          const pathD = `M ${fmt(rx)} ${fmt(ry)} Q ${fmt(cx)} ${fmt(cy)} ${fmt(tipX)} ${fmt(tipY)}`;

          if (physLen > profile.fibreMin * 1.12 || bp.lift > 0.36) {
            const shDx = (0.22 + rand() * 0.32) * z;
            const shDy = (0.78 + bp.lift * 0.95 + rand() * 0.35) * z;
            const shOp = (0.09 + bp.lift * 0.14) * (0.7 + (strokeW / (profile.wMax * z)) * 0.45) * profile.shadowScale;
            const shW = strokeW * 1.22;
            fibreShadowParts.push(
              `<path d="${pathD}" transform="translate(${fmt(shDx)} ${fmt(shDy)})" stroke="#66503D" stroke-opacity="${shOp.toFixed(3)}" stroke-width="${fmt(shW)}"/>`
            );
          }

          fibreBodyParts.push(
            `<path d="${pathD}" stroke="${tone.color}" stroke-opacity="${opacity.toFixed(3)}" stroke-width="${fmt(strokeW)}"/>`
          );

          if (!profile.isMustard && physLen > profile.fibreMid && rand() < 0.11) {
            const tX0 = rx * 0.12 + cx * 0.48 + tipX * 0.4;
            const tY0 = ry * 0.12 + cy * 0.48 + tipY * 0.4;
            fibreBodyParts.push(
              `<path d="M ${fmt(tX0)} ${fmt(tY0)} L ${fmt(tipX)} ${fmt(tipY)}" stroke="#8C7866" stroke-opacity="${(0.2 + rand() * 0.16).toFixed(3)}" stroke-width="${fmt(strokeW * 0.78)}"/>`
            );
          }

          if ((tone.bright || bp.lift > 0.42) && rand() < 0.62) {
            const hiOp = (0.34 + bp.lift * 0.44) * (profile.isMustard ? 0.68 : 1.0);
            const hiW = Math.max(0.22 * z, strokeW * 0.56);
            fibreHighlightParts.push(
              `<path d="${pathD}" transform="translate(${fmt(-0.22 * z)} ${fmt(-0.34 * z)})" stroke="#FFFDF9" stroke-opacity="${hiOp.toFixed(3)}" stroke-width="${fmt(hiW)}"/>`
            );
          }
        }

        const densityFactor = bpDensityStep(pt.side, pt.lift, profile.spacing);
        cursor += (0.55 + rand() * 1.45) * densityFactor;
      }
    }

    const padUnder = Math.round(34 * z);
    const padOver = Math.round(16 * z);
    const sAmbientY = fmt(profile.ambientY * z);
    const sMidY = fmt(profile.midY * z);
    const sContactY = fmt(profile.contactY * z);
    const fibreFilterId = z > 1.5 ? "paper-shadow-fibre-macro" : "paper-shadow-fibre";

    const underSvg =
      `<svg class="paper-edge-layer paper-edge-under" aria-hidden="true" focusable="false" ` +
      `style="left:${-padUnder}px;top:${-padUnder}px;width:${w + padUnder * 2}px;height:${h + padUnder * 2}px;" ` +
      `viewBox="${-padUnder} ${-padUnder} ${w + padUnder * 2} ${h + padUnder * 2}">` +
        `<g class="paper-edge-shadows">` +
          `<path d="${clipPathD}" transform="translate(0 ${sAmbientY})" fill="#66513F" fill-opacity="${profile.ambientAlpha.toFixed(3)}" filter="url(#paper-shadow-ambient)"/>` +
          `<path d="${clipPathD}" transform="translate(0 ${sMidY})" fill="#66513F" fill-opacity="${profile.midAlpha.toFixed(3)}" filter="url(#paper-shadow-mid)"/>` +
          `<path d="${clipPathD}" transform="translate(0 ${sContactY})" fill="#66513F" fill-opacity="${profile.contactAlpha.toFixed(3)}" filter="url(#paper-shadow-contact)"/>` +
          `<g filter="url(#paper-shadow-lift)">${liftedShadowPaths.join("")}</g>` +
        `</g>` +
        `<g class="paper-fibre-shadows" fill="none" stroke-linecap="round" filter="url(#${fibreFilterId})">${fibreShadowParts.join("")}</g>` +
        `<path d="${flangePathD}" fill="${profile.flangeColor}" fill-opacity="${profile.flangeOpacity.toFixed(2)}" filter="url(#paper-lip-soft)"/>` +
      `</svg>`;

    const overSvg =
      `<svg class="paper-edge-layer paper-edge-over" aria-hidden="true" focusable="false" ` +
      `style="left:${-padOver}px;top:${-padOver}px;width:${w + padOver * 2}px;height:${h + padOver * 2}px;" ` +
      `viewBox="${-padOver} ${-padOver} ${w + padOver * 2} ${h + padOver * 2}">` +
        `<g filter="url(#paper-lip-soft)">${liftedRimSubtlePaths.join("")}${liftedRimLightPaths.join("")}</g>` +
        `<g class="paper-edge-fibres-group" fill="none" stroke-linecap="round">` +
          `${fibreBodyParts.join("")}` +
          `${fibreHighlightParts.join("")}` +
        `</g>` +
      `</svg>`;

    return { clipPathD, underSvg, overSvg };
  }

  function getVariantEdgeProfileFromFlags(flags, measuredH) {
    const isMustard = flags.isMustard;
    const baseLightFlange = isMustard ? "#F5D98E" : shiftHexRgb(currentSheetHex, 2, 1, 0);

    if (flags.isLabel) {
      return {
        radius: flags.isPill ? Math.max(14, Math.round((measuredH || 34) * 0.46)) : 7,
        step: 3.4,
        macroAmp: 0.72,
        microAmp: 0.56,
        flangeMax: 1.25,
        fibreMin: 1.0,
        fibreMid: 2.1,
        fibreMax: 3.1,
        fibreLong: 4.1,
        wMin: 0.25,
        wMax: 0.62,
        spacing: 1.85,
        shadowScale: 0.76,
        ambientY: 6.5,
        ambientAlpha: 0.08,
        midY: 3.2,
        midAlpha: 0.13,
        contactY: 1.2,
        contactAlpha: 0.18,
        isMustard,
        flangeColor: baseLightFlange,
        flangeOpacity: 0.94,
        lipHighlight: isMustard ? "#FFF6DB" : "#FFFDFB"
      };
    }

    if (flags.isInset) {
      const insetFlange = flags.isWarm
        ? "#F5EDE4"
        : shiftHexRgb(currentSheetHex, -2, -3, -4);
      return {
        radius: 10,
        step: 3.8,
        macroAmp: 0.86,
        microAmp: 0.64,
        flangeMax: 1.45,
        fibreMin: 1.1,
        fibreMid: 2.3,
        fibreMax: 3.5,
        fibreLong: 4.6,
        wMin: 0.26,
        wMax: 0.66,
        spacing: 1.9,
        shadowScale: 0.68,
        ambientY: 6.0,
        ambientAlpha: 0.07,
        midY: 3.0,
        midAlpha: 0.11,
        contactY: 1.1,
        contactAlpha: 0.16,
        isMustard,
        flangeColor: insetFlange,
        flangeOpacity: 0.92,
        lipHighlight: "#FFFDFB"
      };
    }

    return {
      radius: 12.5,
      step: 4.0,
      macroAmp: 1.28,
      microAmp: 0.92,
      flangeMax: 2.05,
      fibreMin: 1.4,
      fibreMid: 3.1,
      fibreMax: 5.0,
      fibreLong: 6.8,
      wMin: 0.28,
      wMax: 0.84,
      spacing: 1.65,
      shadowScale: 1.0,
      ambientY: 11.5,
      ambientAlpha: 0.13,
      midY: 5.2,
      midAlpha: 0.17,
      contactY: 1.7,
      contactAlpha: 0.21,
      isMustard,
      flangeColor: baseLightFlange,
      flangeOpacity: 0.96,
      lipHighlight: "#FFFDFB"
    };
  }

  const hydratedEdgeElements = new Map();
  let nextPaperSeedIndex = 1;
  let paperResizeObserver = null;

  function readElementFlags(el) {
    const cl = el.classList;
    return {
      isMustard: cl.contains("paper-tint-mustard"),
      isLabel: cl.contains("paper-label"),
      isInset: cl.contains("paper-inset"),
      isPill: cl.contains("step-pill"),
      isWarm: cl.contains("paper-inset--warm")
    };
  }

  // Strict Read -> Compute -> Write batching eliminates forced synchronous reflows
  function renderElementsBatch(items, force) {
    if (!items || !items.length) return;

    // PHASE 1: READ-ONLY (measure all disconnected-free geometry upfront)
    const pending = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const el = item && item.el ? item.el : item;
      if (!el || !el.isConnected) continue;

      let w, h;
      if (item && item.w !== undefined && item.h !== undefined) {
        w = Math.round(item.w);
        h = Math.round(item.h);
      } else {
        w = Math.round(el.offsetWidth);
        h = Math.round(el.offsetHeight);
      }
      if (w < 8 || h < 8) continue;

      const flags = readElementFlags(el);
      let meta = hydratedEdgeElements.get(el);
      if (!meta) {
        meta = {
          seed: 41209 + nextPaperSeedIndex * 7919,
          w: 0,
          h: 0,
          roughness: -1,
          sheetHex: "",
          isMustard: false
        };
        nextPaperSeedIndex++;
        hydratedEdgeElements.set(el, meta);
      }

      if (
        !force &&
        meta.w === w &&
        meta.h === h &&
        meta.roughness === currentEdgeRoughness &&
        meta.sheetHex === currentSheetHex &&
        meta.isMustard === flags.isMustard
      ) {
        continue;
      }

      pending.push({ el, meta, w, h, flags });
    }

    if (!pending.length) return;

    // PHASE 2: COMPUTE-ONLY (pure SVG synthesis in memory)
    const computed = new Array(pending.length);
    for (let i = 0; i < pending.length; i++) {
      const { el, meta, w, h, flags } = pending[i];
      meta.w = w;
      meta.h = h;
      meta.roughness = currentEdgeRoughness;
      meta.sheetHex = currentSheetHex;
      meta.isMustard = flags.isMustard;

      const profile = getVariantEdgeProfileFromFlags(flags, h);
      const markup = synthesizeTornEdgeSvgMarkup(
        w,
        h,
        profile,
        meta.seed,
        currentEdgeRoughness,
        1
      );
      computed[i] = { el, markup };
    }

    // PHASE 3: WRITE-ONLY (mutate DOM without any subsequent layout reads)
    for (let i = 0; i < computed.length; i++) {
      const { el, markup } = computed[i];
      const existing = el.children;
      for (let c = existing.length - 1; c >= 0; c--) {
        if (existing[c].classList && existing[c].classList.contains("paper-edge-layer")) {
          existing[c].remove();
        }
      }
      el.insertAdjacentHTML("afterbegin", markup.underSvg);
      el.insertAdjacentHTML("beforeend", markup.overSvg);
      el.style.setProperty("--_torn-clip", `path("${markup.clipPathD}")`);
      el.classList.add("paper-torn-hydrated");
    }
  }

  function renderElementTornEdge(el, force) {
    if (!el || !el.isConnected) return;
    renderElementsBatch([el], !!force);
  }

  let edgeRefreshRaf = null;
  function refreshAllTornEdges(force) {
    if (edgeRefreshRaf) cancelAnimationFrame(edgeRefreshRaf);
    edgeRefreshRaf = requestAnimationFrame(() => {
      const targets = Array.from(document.querySelectorAll(".paper-sheet, .paper-inset, .paper-label"));
      renderElementsBatch(targets, !!force);
    });
  }

  function observeMany(elements) {
    if (!elements || !elements.length) return;
    renderElementsBatch(elements, false);
    if (paperResizeObserver) {
      for (let i = 0; i < elements.length; i++) {
        if (elements[i]) paperResizeObserver.observe(elements[i]);
      }
    }
  }

  function observePaperElement(el) {
    if (!el) return;
    observeMany([el]);
  }

  function initResponsiveTornEdges() {
    const allTargets = Array.from(document.querySelectorAll(".paper-sheet, .paper-inset, .paper-label"));

    // Prioritize above-the-fold hero sheet & audio player synchronously for frame-1 LCP fidelity,
    // then schedule remaining workflow elements in small non-blocking frames.
    const priorityTargets = [];
    const deferredTargets = [];
    for (let i = 0; i < allTargets.length; i++) {
      const el = allTargets[i];
      if (el.classList.contains("hero-sheet") || el.classList.contains("hero-player")) {
        priorityTargets.push(el);
      } else {
        deferredTargets.push(el);
      }
    }

    renderElementsBatch(priorityTargets, false);

    if (typeof ResizeObserver !== "undefined") {
      if (paperResizeObserver) {
        paperResizeObserver.disconnect();
      }
      paperResizeObserver = new ResizeObserver((entries) => {
        const batch = [];
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const box = entry.borderBoxSize && entry.borderBoxSize[0];
          if (box) {
            batch.push({ el: entry.target, w: box.inlineSize, h: box.blockSize });
          } else {
            batch.push(entry.target);
          }
        }
        renderElementsBatch(batch, false);
      });
    } else {
      window.addEventListener("resize", () => refreshAllTornEdges(false));
    }

    const observeTargets = (list) => {
      if (!paperResizeObserver) return;
      for (let i = 0; i < list.length; i++) {
        paperResizeObserver.observe(list[i]);
      }
    };

    observeTargets(priorityTargets);

    if (deferredTargets.length) {
      const CHUNK = 4;
      let offset = 0;
      const runChunk = () => {
        const slice = deferredTargets.slice(offset, offset + CHUNK);
        renderElementsBatch(slice, false);
        observeTargets(slice);
        offset += CHUNK;
        if (offset < deferredTargets.length) {
          requestAnimationFrame(runChunk);
        }
      };
      requestAnimationFrame(runChunk);
    }
  }

  function applyEdgeRoughness(multiplier) {
    currentEdgeRoughness = multiplier;
    rootStyle.setProperty("--paper-edge-roughness", multiplier.toFixed(2));
    for (let i = 0; i < edgeScaleMap.length; i++) {
      const item = edgeScaleMap[i];
      const val = (item.base * multiplier).toFixed(2);
      for (let j = 0; j < item.ids.length; j++) {
        const el = document.getElementById(item.ids[j]);
        if (el) el.setAttribute("scale", val);
      }
    }
    refreshAllTornEdges(true);
  }

  function initWaveformPaper() {
    initMaterialTextures(false);
    initResponsiveTornEdges();
  }

  window.WaveformPaper = {
    init: initWaveformPaper,
    refreshAll: refreshAllTornEdges,
    refreshElement: renderElementTornEdge,
    renderBatch: renderElementsBatch,
    observe: observePaperElement,
    observeMany: observeMany,
    applyColorFamily: applyPaperColorFamily,
    applyEdgeRoughness: applyEdgeRoughness,
    applyGrainChannels: applyGrainChannels
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWaveformPaper);
  } else {
    initWaveformPaper();
  }
})();
