import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const nativeOnlyAssets = [
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'manifest.webmanifest',
  'sw.js',
];

const trimNativeBundle = () => ({
  name: 'trim-native-bundle',
  transformIndexHtml: (html) =>
    html
      .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '')
      .replace(/\s*<link rel="manifest"[^>]*>/, ''),
  closeBundle() {
    nativeOnlyAssets.forEach((asset) => rmSync(resolve('dist', asset), { force: true }));
  },
});

const landingSite = () => ({
  name: 'landing-site',
  closeBundle() {
    ['manifest.webmanifest', 'sw.js', 'brand-emblem.png'].forEach((asset) =>
      rmSync(resolve('dist', asset), { force: true }),
    );
  },
});

export default defineConfig(({ mode }) => ({
  root: resolve(mode === 'android' ? 'app' : 'website'),
  envDir: resolve('.'),
  publicDir: resolve('app/public'),
  plugins: [
    react(),
    mode === 'android' ? trimNativeBundle() : mode === 'test' ? null : landingSite(),
  ],
  build: {
    outDir: resolve('dist'),
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      input:
        mode === 'android'
          ? resolve('app/index.html')
          : [resolve('website/index.html'), resolve('website/screenshots.html')],
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/firebase/auth/') || id.includes('@firebase/auth'))
            return 'firebase-auth';
          if (id.includes('/firebase/firestore/') || id.includes('@firebase/firestore'))
            return 'firebase-firestore';
          if (id.includes('/firebase/') || id.includes('@firebase')) return 'firebase-core';
          if (id.includes('@capacitor')) return 'capacitor';
          if (id.includes('@dnd-kit')) return 'drag-and-drop';
          if (id.includes('react')) return 'react';
          return 'vendor';
        },
      },
    },
  },
}));
