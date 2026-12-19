'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const checkOnly = process.argv.includes('--check');

const BUNDLED_JS_FILES = [
  { src: 'js/export-utils.js', out: 'js/export-utils.min.js', format: 'iife' },
  { src: 'js/export-worker.js', out: 'js/export-worker.min.js', format: 'esm' }
];

const TRANSFORM_JS_FILES = [
  { src: 'js/paper-material.js', out: 'js/paper-material.min.js' },
  { src: 'js/halftone.js', out: 'js/halftone.min.js' },
  { src: 'js/features.js', out: 'js/features.min.js' },
  { src: 'js/hero-player.js', out: 'js/hero-player.min.js' },
  { src: 'js/orb.js', out: 'js/orb.min.js' },
  { src: 'js/aura.js', out: 'js/aura.min.js' },
  { src: 'js/script.js', out: 'js/script.min.js' },
  { src: 'js/flower.js', out: 'js/flower.min.js' }
];

const LAZY_VERSIONED_SCRIPTS = [
  'js/flower.min.js',
  'js/orb.min.js',
  'js/aura.min.js',
  'js/export-worker.min.js'
];

const VENDOR_JS_FILES = [
  'js/vendor/mp4-muxer.js',
  'js/vendor/webm-muxer.js'
];

const PUBLIC_ASSET_DIRS = [
  'assets/audio',
  'assets/flowers',
  'assets/fonts',
  'assets/hero',
  'assets/paper'
];

const PUBLIC_ROOT_FILES = [
  'favicon.ico',
  'robots.txt'
];

const PUBLIC_ROOT_DIRS = [
  'favicons'
];

const PUBLIC_ASSET_FILES = [
  'assets/og-image.jpg'
];

const CSS_FILES = [
  'css/paper-material.css',
  'css/site.css'
];

function shortHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 8);
}

function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function addAssetVersionParams(html, hashes) {
  // Append ?v=<hash> to static js/ and assets/ references (except OG/social metadata, which use canonical clean URLs)
  return html.replace(
    /((?:src|href|imagesrcset|srcset)="|url\()([^"')]*(?:assets|js)\/[^"')?\s,]+(?:(?:\s+\d+w,\s*|\s*,\s*)[^"')?\s,]+)*)/g,
    (fullMatch, prefix, value) => {
      // Never rewrite social/canonical image tags (absolute URLs are managed by server.js)
      if (value === 'assets/og-image.jpg') return fullMatch;

      const updated = value.replace(/((?:assets|js)\/[^"')?\s,]+)/g, (assetPath) => {
        const key = assetPath;
        const hash = hashes.get(key);
        return hash ? `${assetPath}?v=${hash}` : assetPath;
      });
      return `${prefix}${updated}`;
    }
  );
}

async function run() {
  let totalRawJs = 0;
  let totalMinJs = 0;
  const builtJsOutputs = new Map();
  const assetHashes = new Map();

  for (const entry of BUNDLED_JS_FILES) {
    const srcPath = path.join(ROOT, entry.src);
    const rawCode = fs.readFileSync(srcPath, 'utf8');
    const result = await esbuild.build({
      entryPoints: [srcPath],
      bundle: true,
      minify: true,
      write: false,
      format: entry.format,
      target: 'es2020',
      legalComments: 'none'
    });
    const outCode = result.outputFiles[0].text;
    totalRawJs += Buffer.byteLength(rawCode, 'utf8');
    totalMinJs += Buffer.byteLength(outCode, 'utf8');
    builtJsOutputs.set(entry.out, outCode);
    assetHashes.set(entry.out, shortHash(Buffer.from(outCode, 'utf8')));
  }

  for (const entry of TRANSFORM_JS_FILES) {
    const srcPath = path.join(ROOT, entry.src);
    const code = fs.readFileSync(srcPath, 'utf8');
    const result = await esbuild.transform(code, {
      loader: 'js',
      minify: true,
      target: 'es2020',
      legalComments: 'none'
    });
    totalRawJs += Buffer.byteLength(code, 'utf8');
    totalMinJs += Buffer.byteLength(result.code, 'utf8');
    builtJsOutputs.set(entry.out, result.code);
    assetHashes.set(entry.out, shortHash(Buffer.from(result.code, 'utf8')));
  }

  // Hash vendor and static asset files referenced from HTML/CSS
  for (const rel of VENDOR_JS_FILES) {
    const full = path.join(ROOT, rel);
    if (fs.existsSync(full)) {
      assetHashes.set(rel, shortHash(fs.readFileSync(full)));
    }
  }
  for (const dirRel of PUBLIC_ASSET_DIRS) {
    const fullDir = path.join(ROOT, dirRel);
    if (!fs.existsSync(fullDir)) continue;
    const stack = [fullDir];
    while (stack.length) {
      const cur = stack.pop();
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        const p = path.join(cur, entry.name);
        if (entry.isDirectory()) {
          stack.push(p);
        } else if (entry.isFile()) {
          const rel = path.relative(ROOT, p).split(path.sep).join('/');
          assetHashes.set(rel, shortHash(fs.readFileSync(p)));
        }
      }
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
    // 1. Keep source js/*.min.js and source index.html inline CSS up to date
    for (const [outRel, outCode] of builtJsOutputs.entries()) {
      fs.writeFileSync(path.join(ROOT, outRel), outCode, 'utf8');
    }
    const before = html.slice(0, startIdx + startMarker.length);
    const after = html.slice(endIdx);
    const updatedSourceHtml = `${before}\n  <style id="waveform-styles">${cssResult.code.trim()}</style>\n  ${after}`;
    fs.writeFileSync(htmlPath, updatedSourceHtml, 'utf8');

    // 2. Build clean public-only dist/ directory
    fs.rmSync(DIST, { recursive: true, force: true });
    fs.mkdirSync(path.join(DIST, 'js', 'vendor'), { recursive: true });

    for (const [outRel, outCode] of builtJsOutputs.entries()) {
      const dest = path.join(DIST, outRel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, outCode, 'utf8');
    }
    for (const rel of VENDOR_JS_FILES) {
      fs.copyFileSync(path.join(ROOT, rel), path.join(DIST, rel));
    }
    for (const dirRel of PUBLIC_ASSET_DIRS) {
      const srcDir = path.join(ROOT, dirRel);
      if (fs.existsSync(srcDir)) {
        copyDirRecursive(srcDir, path.join(DIST, dirRel));
      }
    }
    for (const fileRel of PUBLIC_ASSET_FILES) {
      const srcFile = path.join(ROOT, fileRel);
      if (fs.existsSync(srcFile)) {
        const destFile = path.join(DIST, fileRel);
        fs.mkdirSync(path.dirname(destFile), { recursive: true });
        fs.copyFileSync(srcFile, destFile);
      }
    }
    for (const fileRel of PUBLIC_ROOT_FILES) {
      const srcFile = path.join(ROOT, fileRel);
      if (fs.existsSync(srcFile)) {
        fs.copyFileSync(srcFile, path.join(DIST, fileRel));
      }
    }
    for (const dirRel of PUBLIC_ROOT_DIRS) {
      const srcDir = path.join(ROOT, dirRel);
      if (fs.existsSync(srcDir)) {
        copyDirRecursive(srcDir, path.join(DIST, dirRel));
      }
    }

    // 3. Emit dist/index.html with content-hashed asset URLs and lazy-script version map
    const lazyVersionMap = {};
    for (const scriptRel of LAZY_VERSIONED_SCRIPTS) {
      if (assetHashes.has(scriptRel)) {
        lazyVersionMap[scriptRel] = assetHashes.get(scriptRel);
      }
    }
    const versionScriptTag = `<script>window.__WF_ASSET_V=${JSON.stringify(lazyVersionMap)};</script>`;
    let distHtml = addAssetVersionParams(updatedSourceHtml, assetHashes);
    distHtml = distHtml.replace(
      /(<script src="js\/paper-material\.min\.js)/,
      `${versionScriptTag}\n  $1`
    );
    fs.writeFileSync(path.join(DIST, 'index.html'), distHtml, 'utf8');
  }

  const rawCssBytes = Buffer.byteLength(combinedCss, 'utf8');
  const minCssBytes = Buffer.byteLength(cssResult.code, 'utf8');
  console.log(
    `[build${checkOnly ? ':check' : ''}] JS: ${(totalRawJs / 1024).toFixed(1)} KiB -> ${(totalMinJs / 1024).toFixed(1)} KiB | ` +
    `CSS: ${(rawCssBytes / 1024).toFixed(1)} KiB -> ${(minCssBytes / 1024).toFixed(1)} KiB` +
    (checkOnly ? '' : ` | dist: ${assetHashes.size} hashed assets`)
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
