const express = require('express');
const compression = require('compression');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const INDEX_PATH = path.join(__dirname, 'index.html');
const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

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
  let html = fs.readFileSync(INDEX_PATH, 'utf8');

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

app.get(['/', '/index.html'], (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(renderIndexHtml(req));
});

app.use(express.static(__dirname, {
  dotfiles: 'ignore',
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (filePath.includes(`${path.sep}assets${path.sep}`) || filePath.endsWith('.min.js')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=604800');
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
