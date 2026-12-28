import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base ensures assets resolve cleanly inside Capacitor Android WebView
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
