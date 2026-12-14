import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { pelagicFarmRealtimePlugin } from './server/viteRealtimePlugin.ts';

function pelagicPwaPrecachePlugin(): Plugin {
  return {
    name: 'pelagic-pwa-precache-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = new Set<string>([
        './',
        './index.html',
        './favicon.svg',
        './icon-192.png',
        './icon-512.png',
        './icon-maskable-512.png',
        './apple-touch-icon.png',
        './manifest.webmanifest',
      ]);
      for (const fileName of Object.keys(bundle)) {
        if (!fileName.endsWith('.map')) {
          assets.add(`./${fileName}`);
        }
      }
      this.emitFile({
        type: 'asset',
        fileName: 'precache-manifest.json',
        source: JSON.stringify(
          {
            version: `pelagic-v4-${Date.now()}`,
            assets: [...assets],
          },
          null,
          2
        ),
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), pelagicFarmRealtimePlugin(), pelagicPwaPrecachePlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
});
