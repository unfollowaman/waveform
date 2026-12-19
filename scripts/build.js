'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const checkOnly = process.argv.includes('--check');

const JS_FILES = [
  { src: 'js/paper-material.js', out: 'js/paper-material.min.js' },
  { src: 'js/halftone.js', out: 'js/halftone.min.js' },
  { src: 'js/export-utils.js', out: 'js/export-utils.min.js' },
  { src: 'js/export-worker.js', out: 'js/export-worker.min.js' },
  { src: 'js/features.js', out: 'js/features.min.js' },
  { src: 'js/hero-player.js', out: 'js/hero-player.min.js' },
  { src: 'js/orb.js', out: 'js/orb.min.js' },
  { src: 'js/orb-export.js', out: 'js/orb-export.min.js' },
  { src: 'js/aura.js', out: 'js/aura.min.js' },
  { src: 'js/script.js', out: 'js/script.min.js' },
  { src: 'js/flower.js', out: 'js/flower.min.js' }
];

const CSS_FILES = [
  'css/paper-material.css',
  'css/site.css'
];

async function run() {
  let totalRawJs = 0;
  let totalMinJs = 0;

  for (const entry of JS_FILES) {
    const srcPath = path.join(ROOT, entry.src);
    const outPath = path.join(ROOT, entry.out);
    const code = fs.readFileSync(srcPath, 'utf8');
    const result = await esbuild.transform(code, {
      loader: 'js',
      minify: true,
      target: 'es2020',
      legalComments: 'none'
    });
    totalRawJs += Buffer.byteLength(code, 'utf8');
    totalMinJs += Buffer.byteLength(result.code, 'utf8');
    if (!checkOnly) {
      fs.writeFileSync(outPath, result.code, 'utf8');
    }
  }

  const combinedCss = CSS_FILES
    .map((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8'))
    .join('\n')
    .replace(/\.\.\/assets\//g, 'assets/');

  const cssResult = await esbuild.transform(combinedCss, {
    loader: 'css',
    minify: true,
    legalComments: 'none'
  });

  const htmlPath = path.join(ROOT, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const startMarker = '<!-- WAVEFORM-INLINE-CSS-START -->';
  const endMarker = '<!-- WAVEFORM-INLINE-CSS-END -->';
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error('Missing WAVEFORM-INLINE-CSS-START / END markers in index.html');
  }

  if (!checkOnly) {
    const before = html.slice(0, startIdx + startMarker.length);
    const after = html.slice(endIdx);
    const updatedHtml = `${before}\n  <style id="waveform-styles">${cssResult.code.trim()}</style>\n  ${after}`;
    fs.writeFileSync(htmlPath, updatedHtml, 'utf8');
  }

  const rawCssBytes = Buffer.byteLength(combinedCss, 'utf8');
  const minCssBytes = Buffer.byteLength(cssResult.code, 'utf8');
  console.log(
    `[build${checkOnly ? ':check' : ''}] JS: ${(totalRawJs / 1024).toFixed(1)} KiB -> ${(totalMinJs / 1024).toFixed(1)} KiB | ` +
    `CSS: ${(rawCssBytes / 1024).toFixed(1)} KiB -> ${(minCssBytes / 1024).toFixed(1)} KiB`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
