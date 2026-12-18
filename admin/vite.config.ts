import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:4000';
const sharedUiDir = path.resolve(__dirname, '../packages/shared-ui/src');

function getAdminVendorChunk(id: string): string | undefined {
  const normalized = id.replace(/\\/g, '/');
  if (!normalized.includes('/node_modules/')) return undefined;

  if (
    normalized.includes('/node_modules/react/') ||
    normalized.includes('/node_modules/react-dom/') ||
    normalized.includes('/node_modules/react-router/') ||
    normalized.includes('/node_modules/react-router-dom/') ||
    normalized.includes('/node_modules/@remix-run/') ||
    normalized.includes('/node_modules/scheduler/')
  ) {
    return 'vendor-react';
  }

  if (normalized.includes('/node_modules/@tanstack/')) {
    return 'vendor-query';
  }

  if (
    normalized.includes('/node_modules/socket.io-client/') ||
    normalized.includes('/node_modules/engine.io-client/') ||
    normalized.includes('/node_modules/socket.io-parser/') ||
    normalized.includes('/node_modules/@socket.io/')
  ) {
    return 'vendor-socket';
  }

  if (normalized.includes('/node_modules/lucide-react/')) {
    return 'vendor-ui';
  }

  if (normalized.includes('/node_modules/axios/')) {
    return 'vendor-http';
  }

  return 'vendor';
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@shared', replacement: sharedUiDir },
      { find: /^react(\/.*)?$/, replacement: `${path.resolve(__dirname, 'node_modules/react')}$1` },
      { find: /^react-dom(\/.*)?$/, replacement: `${path.resolve(__dirname, 'node_modules/react-dom')}$1` },
      { find: /^lucide-react(\/.*)?$/, replacement: `${path.resolve(__dirname, 'node_modules/lucide-react')}$1` },
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          return getAdminVendorChunk(id);
        },
      },
    },
  },
  server: {
    port: 4001,
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
    proxy: {
      '/api': { target: proxyTarget, changeOrigin: true },
      '/socket.io': { target: proxyTarget, ws: true, changeOrigin: true },
    },
  },
});
