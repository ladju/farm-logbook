import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { SyncMutationEnvelope } from '../src/types/farm.ts';
import { FarmSqliteStore } from './sqliteStore.ts';

export interface UpgradeCapableServer {
  on(
    event: 'upgrade',
    listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
  ): unknown;
}

function readJsonBody(req: IncomingMessage, maxBytes = 6 * 1024 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

const IMAGE_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export interface FarmRealtimeRuntime {
  store: FarmSqliteStore;
  wss: WebSocketServer;
  attachUpgrade: (httpServer: UpgradeCapableServer | null | undefined) => void;
  handleRequest: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;
}

export function createFarmRealtimeRuntime(dbPath: string): FarmRealtimeRuntime {
  const store = new FarmSqliteStore(dbPath);
  const wss = new WebSocketServer({ noServer: true });
  const requiredToken = process.env.PELAGIC_API_TOKEN?.trim() || '';

  // Lightweight sliding-window rate limiter per IP (300 req / 60s)
  const ipBuckets = new Map<string, { count: number; resetAt: number }>();
  const isRateLimited = (req: IncomingMessage): boolean => {
    const ip = req.socket?.remoteAddress || 'local';
    const now = Date.now();
    const entry = ipBuckets.get(ip);
    if (!entry || now > entry.resetAt) {
      ipBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
      return false;
    }
    entry.count += 1;
    return entry.count > 600;
  };

  const isAuthorized = (req: IncomingMessage): boolean => {
    if (!requiredToken) return true;
    const authHeader = req.headers.authorization || '';
    if (authHeader === `Bearer ${requiredToken}`) return true;
    try {
      const u = new URL(req.url || '/', 'http://localhost');
      if (u.searchParams.get('token') === requiredToken) return true;
    } catch {
      // ignore
    }
    return false;
  };

  const broadcast = (message: unknown, excludeSocket?: WebSocket) => {
    const encoded = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client !== excludeSocket && client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  };

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'SNAPSHOT_SYNC',
        snapshot: store.getSnapshot(),
        connectedPeers: wss.clients.size,
      })
    );

    broadcast({
      type: 'PEERS_COUNT',
      connectedPeers: wss.clients.size,
    });

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as {
          type?: string;
          mutations?: SyncMutationEnvelope[];
        };
        if (parsed.type === 'PUSH_MUTATIONS' && Array.isArray(parsed.mutations)) {
          const { snapshot, appliedIds } = store.applyMutations(parsed.mutations);
          const ackedIds = parsed.mutations.map((m) => m.id);
          ws.send(
            JSON.stringify({
              type: 'MUTATIONS_ACK',
              appliedIds,
              ackedIds,
              snapshot,
            })
          );
          if (appliedIds.length > 0) {
            broadcast(
              {
                type: 'SNAPSHOT_SYNC',
                snapshot,
                connectedPeers: wss.clients.size,
              },
              ws
            );
          }
        }
      } catch (err) {
        console.error('[ws-sync] mutation error:', err);
      }
    });

    ws.on('close', () => {
      broadcast({
        type: 'PEERS_COUNT',
        connectedPeers: wss.clients.size,
      });
    });
  });

  const attachUpgrade = (httpServer: UpgradeCapableServer | null | undefined) => {
    httpServer?.on('upgrade', (req, socket, head) => {
      if (req.url?.startsWith('/ws-sync')) {
        if (!isAuthorized(req)) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    });
  };

  const handleRequest = async (
    req: IncomingMessage,
    res: ServerResponse
  ): Promise<boolean> => {
    const urlPath = (req.url || '').split('?')[0];

    // Static serving for uploaded field photos under /uploads/<filename>
    if (req.method === 'GET' && urlPath.startsWith('/uploads/')) {
      const safeName = path.basename(urlPath.slice('/uploads/'.length));
      const fullPath = path.join(store.uploadsDir, safeName);
      if (
        !safeName ||
        !fullPath.startsWith(store.uploadsDir) ||
        !fs.existsSync(fullPath)
      ) {
        sendJson(res, 404, { error: 'Upload not found' });
        return true;
      }
      const ext = path.extname(safeName).toLowerCase();
      res.statusCode = 200;
      res.setHeader('Content-Type', IMAGE_MIME[ext] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      fs.createReadStream(fullPath).pipe(res);
      return true;
    }

    if (!urlPath.startsWith('/api/')) {
      return false;
    }

    if (isRateLimited(req)) {
      sendJson(res, 429, { error: 'Too many requests' });
      return true;
    }

    if (urlPath === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        connectedPeers: wss.clients.size,
        timestamp: new Date().toISOString(),
      });
      return true;
    }

    if (!isAuthorized(req)) {
      sendJson(res, 401, { error: 'Unauthorized' });
      return true;
    }

    try {
      if (req.method === 'GET' && urlPath === '/api/snapshot') {
        sendJson(res, 200, {
          snapshot: store.getSnapshot(),
          connectedPeers: wss.clients.size,
        });
        return true;
      }

      if (req.method === 'POST' && urlPath === '/api/uploads') {
        const body = (await readJsonBody(req)) as { dataUrl?: string };
        if (!body || typeof body.dataUrl !== 'string') {
          sendJson(res, 400, { error: 'Expected { dataUrl: string }' });
          return true;
        }
        const storedUrl = store.externalizePhotoDataUrl(body.dataUrl);
        sendJson(res, 200, { url: storedUrl });
        return true;
      }

      if (req.method === 'POST' && urlPath === '/api/mutations') {
        const body = (await readJsonBody(req)) as {
          mutations?: SyncMutationEnvelope[];
        };
        if (!body || !Array.isArray(body.mutations)) {
          sendJson(res, 400, { error: 'Expected { mutations: SyncMutationEnvelope[] }' });
          return true;
        }
        for (const m of body.mutations) {
          if (
            !m ||
            typeof m.id !== 'string' ||
            typeof m.clientId !== 'string' ||
            typeof m.operatorId !== 'string' ||
            typeof m.farmId !== 'string' ||
            !m.payload ||
            typeof m.payload.type !== 'string'
          ) {
            sendJson(res, 400, { error: 'Invalid SyncMutationEnvelope' });
            return true;
          }
        }
        const { snapshot, appliedIds } = store.applyMutations(body.mutations);
        if (appliedIds.length > 0) {
          broadcast({
            type: 'SNAPSHOT_SYNC',
            snapshot,
            connectedPeers: wss.clients.size,
          });
        }
        sendJson(res, 200, {
          appliedIds,
          snapshot,
          connectedPeers: wss.clients.size,
        });
        return true;
      }

      if (req.method === 'POST' && urlPath === '/api/reset') {
        const snapshot = store.resetToSeed();
        broadcast({
          type: 'SNAPSHOT_SYNC',
          snapshot,
          connectedPeers: wss.clients.size,
        });
        sendJson(res, 200, { snapshot });
        return true;
      }

      sendJson(res, 404, { error: 'Not found' });
      return true;
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Internal error',
      });
      return true;
    }
  };

  return { store, wss, attachUpgrade, handleRequest };
}
