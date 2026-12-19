const express = require('express');
const compression = require('compression');
const fs = require('fs');
const path = require('path');

const app = express();
app.disable('x-powered-by');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const DIST_DIR = path.join(__dirname, 'dist');
const INDEX_PATH = path.join(DIST_DIR, 'index.html');
const HERO_AUDIO_PATH = path.join(DIST_DIR, 'assets', 'audio', 'hero-voice-note.mp3');
const MAX_AUDIO_CHUNK = 128 * 1024; // 128 KiB per bounded range response
const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

// In-memory HTML cache (populated at startup and refreshed automatically if dist/index.html changes)
let cachedIndexHtml = '';
let cachedIndexMtimeMs = 0;

function loadIndexCache() {
  try {
    const stat = fs.statSync(INDEX_PATH);
    if (!cachedIndexHtml || stat.mtimeMs !== cachedIndexMtimeMs) {
      cachedIndexHtml = fs.readFileSync(INDEX_PATH, 'utf8');
      cachedIndexMtimeMs = stat.mtimeMs;
    }
  } catch (err) {
    if (!cachedIndexHtml) {
      console.error(`Missing ${INDEX_PATH}. Run "npm run build" before starting the server.`);
    }
  }
}

loadIndexCache();
try {
  fs.watchFile(INDEX_PATH, { interval: 2000 }, () => loadIndexCache());
} catch (_) {
  // Ignore watch errors in read-only environments
}

function resolveOrigin(req) {
  if (process.env.APP_URL) {
    try {
      const parsed = new URL(process.env.APP_URL);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch (_) {
      // Fall through to request headers
    }
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : (req.secure ? 'https' : 'http');
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const host = SAFE_HOST_RE.test(rawHost) ? rawHost : `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function renderIndexHtml(req) {
  const origin = resolveOrigin(req);
  const ogImageUrl = `${origin}/assets/og-image.jpg`;
  const pageUrl = `${origin}/`;
  let html = cachedIndexHtml;

  // Upgrade relative social image URLs to absolute URLs required by Facebook, X, LinkedIn, WhatsApp, Slack, Discord
  html = html.replace(/content="assets\/og-image\.jpg"/g, `content="${ogImageUrl}"`);
  html = html.replace(/"image":\s*"assets\/og-image\.jpg"/g, `"image": "${ogImageUrl}"`);
  html = html.replace(
    /(<meta property="og:site_name" content="Waveform">)/,
    `$1\n  <meta property="og:url" content="${pageUrl}">\n  <link rel="canonical" href="${pageUrl}">`
  );
  if (!/"url":\s*"/.test(html)) {
    html = html.replace(
      /("@type":\s*"WebApplication",)/,
      `$1\n    "url": "${pageUrl}",`
    );
  }
  return html;
}

app.use(compression());

// Bounded progressive byte-range streaming for the hero voice note
app.get('/assets/audio/hero-voice-note.mp3', (req, res) => {
  fs.stat(HERO_AUDIO_PATH, (err, stat) => {
    if (err || !stat.isFile()) {
      return res.status(404).end();
    }

    const totalSize = stat.size;
    const isVersioned = Boolean(req.query && req.query.v);
    res.setHeader(
      'Cache-Control',
      isVersioned ? 'public, max-age=31536000, immutable' : 'public, max-age=3600, must-revalidate'
    );
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'audio/mpeg');

    const rangeHeader = req.headers.range;
    if (!rangeHeader) {
      res.setHeader('Content-Length', totalSize);
      return fs.createReadStream(HERO_AUDIO_PATH).pipe(res);
    }

    const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
    if (!match) {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      return res.status(416).end();
    }

    let start = match[1] === '' ? 0 : Number(match[1]);
    let requestedEnd = match[2] === '' ? totalSize - 1 : Number(match[2]);

    if (Number.isNaN(start) || Number.isNaN(requestedEnd) || start < 0 || start >= totalSize || requestedEnd < start) {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      return res.status(416).end();
    }

    // Cap each chunk so open-ended browser range requests stream progressively
    const end = Math.min(requestedEnd, start + MAX_AUDIO_CHUNK - 1, totalSize - 1);
    const chunkSize = end - start + 1;

    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    res.setHeader('Content-Length', chunkSize);
    fs.createReadStream(HERO_AUDIO_PATH, { start, end }).pipe(res);
  });
});

app.get(['/', '/index.html'], (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(renderIndexHtml(req));
});

// Serve strictly the public runtime bundle from dist/ (never the repo root)
app.use(express.static(DIST_DIR, {
  dotfiles: 'ignore',
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
      return;
    }
    const reqObj = res.req;
    const isVersioned = Boolean(reqObj && reqObj.query && reqObj.query.v);
    if (isVersioned) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (filePath.includes(`${path.sep}vendor${path.sep}`)) {
      res.setHeader('Cache-Control', 'public, max-age=86400, must-revalidate');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
    }
  }
}));

app.use((req, res, next) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    res.setHeader('Cache-Control', 'no-cache');
    return res.type('html').send(renderIndexHtml(req));
  }
  next();
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
