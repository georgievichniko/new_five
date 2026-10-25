import { defineConfig, type Plugin } from 'vite';

// SDK Яндекс Игр подключается только в сборке `--mode yandex` (в общую не добавлять).
function yandexSdk(mode: string): Plugin {
  return {
    name: 'yandex-sdk',
    transformIndexHtml: () =>
      mode === 'yandex' ? [{ tag: 'script', attrs: { src: '/sdk.js' }, injectTo: 'head-prepend' }] : [],
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [yandexSdk(mode)],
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
