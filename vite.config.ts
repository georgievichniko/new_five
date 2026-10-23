import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: mode !== 'production' ? false : false,
    target: 'es2020',
  },
  server: {
    host: '0.0.0.0',
  },
}));
