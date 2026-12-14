import path from 'node:path';
import type { Plugin } from 'vite';
import { createFarmRealtimeRuntime } from './apiHandler.ts';

export function pelagicFarmRealtimePlugin(): Plugin {
  return {
    name: 'pelagic-farm-realtime-sync',
    configureServer(server) {
      const dbPath = path.resolve(process.cwd(), 'data', 'pelagic_grove.sqlite');
      const runtime = createFarmRealtimeRuntime(dbPath);
      runtime.attachUpgrade(server.httpServer);

      server.middlewares.use((req, res, next) => {
        void runtime.handleRequest(req, res).then((handled) => {
          if (!handled) next();
        });
      });
    },
  };
}
