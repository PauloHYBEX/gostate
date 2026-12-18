import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

function getVendorChunkName(id: string): string | undefined {
  const normalized = id.replace(/\\/g, '/');
  const marker = '/node_modules/';
  const index = normalized.lastIndexOf(marker);
  if (index === -1) return undefined;
  const modulePath = normalized.slice(index + marker.length);
  const parts = modulePath.split('/');
  const firstPart = parts[0] || '';
  const packageName = firstPart.startsWith('@')
    ? `${parts[0]}/${parts[1] || 'pkg'}`
    : firstPart;
  if (!packageName) return 'vendor';

  if (
    packageName === 'react' ||
    packageName === 'react-dom' ||
    packageName === 'scheduler' ||
    packageName === 'react-router' ||
    packageName === 'react-router-dom' ||
    packageName === '@remix-run/router'
  ) {
    return 'vendor-react';
  }
  if (packageName.startsWith('@tanstack/')) {
    return 'vendor-query';
  }
  if (
    packageName === 'socket.io-client' ||
    packageName === 'engine.io-client' ||
    packageName === 'socket.io-parser' ||
    packageName === '@socket.io/component-emitter'
  ) {
    return 'vendor-socket';
  }
  if (packageName === 'reactflow' || packageName.startsWith('@reactflow/') || packageName === 'zustand' || packageName.startsWith('d3-')) {
    return 'vendor-flow';
  }
  if (packageName === 'recharts' || packageName.startsWith('victory-')) {
    return 'vendor-charts';
  }
  if (
    packageName === 'jspdf' ||
    packageName === 'jspdf-autotable' ||
    packageName === 'html2canvas' ||
    packageName === 'canvg' ||
    packageName === 'fflate' ||
    packageName === 'dompurify'
  ) {
    return 'vendor-pdf';
  }
  if (packageName === 'xlsx') {
    return 'vendor-xlsx';
  }
  if (
    packageName === 'lucide-react' ||
    packageName === 'clsx' ||
    packageName === 'tailwind-merge'
  ) {
    return 'vendor-ui';
  }

  return 'vendor';
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, './src') },
      { find: '@shared', replacement: path.resolve(__dirname, '../packages/shared-ui/src') },
      { find: /^react(\/.*)?$/, replacement: `${path.resolve(__dirname, 'node_modules/react')}$1` },
      { find: /^react-dom(\/.*)?$/, replacement: `${path.resolve(__dirname, 'node_modules/react-dom')}$1` },
      { find: /^lucide-react(\/.*)?$/, replacement: `${path.resolve(__dirname, 'node_modules/lucide-react')}$1` },
    ],
  },
  build: {
    modulePreload: {
      resolveDependencies: (_filename, deps) =>
        deps.filter(
          (d) =>
            !d.includes('vendor-pdf') &&
            !d.includes('vendor-xlsx') &&
            !d.includes('vendor-charts') &&
            !d.includes('vendor-flow')
        ),
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          return getVendorChunkName(id);
        },
      },
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/socket.io': { target: 'http://localhost:4000', ws: true, changeOrigin: true },
    },
  },
});
