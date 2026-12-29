import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base ensures assets resolve cleanly inside Capacitor Android WebView
  base: './',
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
