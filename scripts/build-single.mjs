// Сборка одной страницы dist/index.html (JS и CSS внутри) для проверки в браузере.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
const res = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  write: false,
  outdir: 'dist',
  format: 'iife',
  target: 'es2020',
  minify: true,
  define: { 'import.meta.env.MODE': JSON.stringify(process.env.MODE || 'production') },
  loader: { '.html': 'text', '.json': 'json', '.svg': 'dataurl', '.webp': 'dataurl' },
  plugins: [{ name: 'raw-suffix', setup(b) { b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: new URL(a.path.replace(/\?raw$/, ''), 'file://' + a.resolveDir + '/').pathname })); } }],
  logLevel: 'error',
});
let js = '';
let css = '';
for (const f of res.outputFiles) {
  if (f.path.endsWith('.js')) js = f.text;
  if (f.path.endsWith('.css')) css = f.text;
}
const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Пять без края</title>
<style>html,body{margin:0;height:100%}#app{height:100%}${css}</style></head>
<body><div id="app"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
writeFileSync('dist/index.html', html);
console.log('dist/index.html', Math.round(readFileSync('dist/index.html').length / 1024), 'KB');
