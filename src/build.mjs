// Genera ../assets a partir de src. Uso: npm install && npm run build
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

const out = '../assets';
mkdirSync(`${out}/js`, { recursive: true });
mkdirSync(`${out}/fonts`, { recursive: true });

const common = { bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'linked',
  external: ['module', 'fs', 'path'], logLevel: 'warning' };
await build({ ...common, entryPoints: ['app.js', 'landing.js'], outdir: `${out}/js`, splitting: true, chunkNames: '[name]-[hash]' });
await build({ ...common, entryPoints: ['codec-worker.js'], outdir: `${out}/js` });

for (const [pkg, file] of [['inter', 'inter'], ['plus-jakarta-sans', 'jakarta'], ['jetbrains-mono', 'mono']])
  copyFileSync(`node_modules/@fontsource-variable/${pkg}/files/${pkg}-latin-wght-normal.woff2`, `${out}/fonts/${file}.woff2`);
copyFileSync('node_modules/@jsquash/avif/codec/enc/avif_enc.wasm', `${out}/js/avif_enc.wasm`);
copyFileSync('node_modules/@jsquash/webp/codec/enc/webp_enc_simd.wasm', `${out}/js/webp_enc_simd.wasm`);
