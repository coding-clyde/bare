// Codificadores WebAssembly (AVIF, y WebP para navegadores que no lo crean, como Safari)
import avifFactory from '@jsquash/avif/codec/enc/avif_enc.js';
import webpFactory from '@jsquash/webp/codec/enc/webp_enc_simd.js';
import { defaultOptions as avifDefaults } from '@jsquash/avif/meta.js';
import { defaultOptions as webpDefaults } from '@jsquash/webp/meta.js';

const load = (factory, wasm) => factory({ noInitialRun: true, locateFile: () => new URL(wasm, import.meta.url).href });
let avif, webp;

self.onmessage = async ({ data: { id, format, pixels, width, height, quality } }) => {
  try {
    let out;
    if (format === 'avif') {
      avif ??= load(avifFactory, './avif_enc.wasm');
      out = (await avif).encode(new Uint8Array(pixels), width, height, { ...avifDefaults, quality, speed: 8 });
    } else {
      webp ??= load(webpFactory, './webp_enc_simd.wasm');
      out = (await webp).encode(new Uint8Array(pixels), width, height, { ...webpDefaults, quality });
    }
    if (!out) throw new Error('encode');
    const buffer = out.slice().buffer;
    self.postMessage({ id, buffer }, [buffer]);
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
