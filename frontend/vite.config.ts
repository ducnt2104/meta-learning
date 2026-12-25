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
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('node_modules/react/') ||
            normalized.includes('node_modules/react-dom/') ||
            normalized.includes('node_modules/react-router-dom/') ||
            normalized.includes('node_modules/react-router/') ||
            normalized.includes('node_modules/scheduler/') ||
            normalized.includes('vite/preload-helper')
          ) {
            return 'vendor';
          }
          if (normalized.includes('node_modules/lucide-react/')) return 'icons';
          if (normalized.includes('node_modules/framer-motion/')) return 'motion';
          if (
            normalized.includes('node_modules/three/') ||
            normalized.includes('node_modules/@react-three/') ||
            normalized.includes('node_modules/three-stdlib/') ||
            normalized.includes('node_modules/troika-')
          ) {
            return 'three';
          }
          if (normalized.includes('node_modules/jsxgraph/')) return 'jsxgraph';
          if (normalized.includes('node_modules/mathlive/')) return 'mathlive';
          if (normalized.includes('node_modules/mermaid/')) return 'mermaid';
          if (
            normalized.includes('node_modules/recharts/') ||
            normalized.includes('node_modules/d3-') ||
            normalized.includes('node_modules/victory-vendor/')
          ) {
            return 'charts';
          }
          if (normalized.includes('node_modules/katex/')) return 'math';
          if (normalized.includes('node_modules/xlsx/')) return 'xlsx';
          if (normalized.includes('node_modules/pdfjs-dist/')) return 'pdfjs';
          if (normalized.includes('node_modules/tesseract.js/')) return 'tesseract';
          if (normalized.includes('/src/catalog/phase2Expansion.ts')) return 'shop-catalog-p2';
          if (normalized.includes('/src/catalog/')) return 'shop-catalog';
          if (normalized.includes('/src/effects/')) return 'effects-engine';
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
