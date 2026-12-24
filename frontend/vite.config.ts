import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        ws: true,
      },
      '/healthz': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react-router-dom/') ||
            id.includes('node_modules/react-router/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'vendor';
          }
          if (id.includes('node_modules/framer-motion/')) return 'motion';
          if (
            id.includes('node_modules/three/') ||
            id.includes('node_modules/@react-three/') ||
            id.includes('node_modules/three-stdlib/') ||
            id.includes('node_modules/troika-')
          ) {
            return 'three';
          }
          if (id.includes('node_modules/recharts/') || id.includes('node_modules/d3-')) return 'charts';
          if (id.includes('node_modules/katex/')) return 'math';
          if (id.includes('node_modules/xlsx/')) return 'xlsx';
          if (/[/\\]src[/\\]catalog[/\\]/.test(id)) return 'shop-catalog';
          if (/[/\\]src[/\\]effects[/\\]/.test(id)) return 'effects-engine';
          if (id.includes('vite/preload-helper')) return 'vendor';
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['wasm_core'],
  },
  worker: {
    format: 'es',
  },
});
