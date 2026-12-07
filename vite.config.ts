import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: {
    format: 'es',
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (
            norm.includes('/node_modules/react/') ||
            norm.includes('/node_modules/react-dom/') ||
            norm.includes('/node_modules/scheduler/') ||
            norm.includes('/node_modules/zustand/')
          ) {
            return 'vendor-react';
          }
          if (
            norm.includes('/node_modules/pixi.js/lib/color/') ||
            norm.includes('/node_modules/pixi.js/lib/extensions/') ||
            norm.includes('/node_modules/pixi.js/lib/ticker/') ||
            norm.includes('/node_modules/earcut/') ||
            norm.includes('/node_modules/eventemitter3/') ||
            norm.includes('/node_modules/@xmldom/') ||
            norm.includes('/node_modules/parse-svg-path/') ||
            norm.includes('/node_modules/colord/') ||
            norm.includes('/node_modules/ismobilejs/') ||
            norm.includes('/node_modules/gifuct-js/') ||
            norm.includes('/node_modules/tiny-lru/')
          ) {
            return 'pixi-foundation';
          }
          if (norm.includes('/src/audio/')) {
            return 'audio-director';
          }
          if (norm.includes('/src/core/')) {
            return 'core-engine';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
