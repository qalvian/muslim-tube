import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig(({ mode }) => {
  const envDir = path.resolve(import.meta.dirname, '../..');
  const fileEnv = loadEnv(mode, envDir, '');
  const apiProxyTarget = (fileEnv.VITE_API_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

  return {
    envDir,
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              if (apiProxyTarget.startsWith('https://')) {
                proxyReq.setHeader('origin', apiProxyTarget);
              }
            });
          },
        },
        '/p': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@muslimtube/shared': path.resolve(import.meta.dirname, '../../packages/shared/src'),
    },
  },
  esbuild: {
    drop: mode === 'production' ? ['console', 'debugger'] : [],
  },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    sourcemap: false,
    cssCodeSplit: true,
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@firebase/database') || id.includes('firebase/database')) {
            return 'vendor-firebase-rtdb';
          }
          if (id.includes('node_modules/@firebase/firestore') || id.includes('firebase/firestore')) {
            return 'vendor-firebase-firestore';
          }
          if (id.includes('node_modules/@firebase/auth') || id.includes('firebase/auth')) {
            return 'vendor-firebase-auth';
          }
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'vendor-firebase-core';
          }
          if (id.includes('node_modules/motion') || id.includes('node_modules/framer-motion')) {
            return 'vendor-motion';
          }
        },
      },
    },
    },
  };
});
