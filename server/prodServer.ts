import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createFarmRealtimeRuntime } from './apiHandler.ts';

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = process.cwd();
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const DB_PATH = path.resolve(
  ROOT_DIR,
  process.env.PELAGIC_DB_PATH || path.join('data', 'pelagic_grove.sqlite')
);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const runtime = createFarmRealtimeRuntime(DB_PATH);

const server = http.createServer((req, res) => {
  void (async () => {
    const handled = await runtime.handleRequest(req, res);
    if (handled) return;

    const rawPath = (req.url || '/').split('?')[0];
    const cleanPath = decodeURIComponent(rawPath === '/' ? '/index.html' : rawPath);
    const resolved = path.resolve(DIST_DIR, `.${cleanPath}`);

    const sendFile = (filePath: string) => {
      const ext = path.extname(filePath).toLowerCase();
      res.statusCode = 200;
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'no-cache');
      }
      fs.createReadStream(filePath).pipe(res);
    };

    if (resolved.startsWith(DIST_DIR) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      sendFile(resolved);
      return;
    }

    const indexFallback = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexFallback)) {
      sendFile(indexFallback);
      return;
    }

    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Production bundle not built yet. Run "npm run build" first.');
  })();
});

runtime.attachUpgrade(server);

server.listen(PORT, HOST, () => {
  console.log(`Pelagic Grove production server listening on http://${HOST}:${PORT}`);
  console.log(`SQLite DB: ${DB_PATH}`);
});
