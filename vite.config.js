import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // On GitHub Pages the site is served from /<repo>/ — the deploy workflow sets VITE_BASE.
  // Local dev and the real backend deploy keep '/'.
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:4000', changeOrigin: false } },
  },
  build: { chunkSizeWarningLimit: 1500 },
});
