import UTIF from 'utif2';
import { $ } from './util.js';
import { createList } from './list.js';
import { bmp, tiff, ico, pdf, gif } from './formats.js';

const EXT = { webp: 'webp', jpeg: 'jpg', png: 'png', avif: 'avif', gif: 'gif', tiff: 'tiff', bmp: 'bmp', ico: 'ico', pdf: 'pdf' };
const LOSSY = ['webp', 'jpeg', 'avif', 'pdf'];
const NEEDS_WHITE = ['jpeg', 'bmp', 'pdf'];
export const IMAGE_RE = /\.(jpe?g|jfif|png|webp|gif|bmp|avif|heic|heif|tiff?|svg|ico)$/i;

/* ---- Lectura informativa del EXIF del original ---- */
function readTiff(view, start) {
  const out = [];
  try {
    const le = view.getUint16(start) === 0x4949;
    const u16 = o => view.getUint16(start + o, le), u32 = o => view.getUint32(start + o, le);
    const ifd = u32(4), n = u16(ifd), tags = new Set();
    for (let i = 0; i < n; i++) tags.add(u16(ifd + 2 + i * 12));
    if (tags.has(0x8825)) out.push('ubicación GPS');
    if (tags.has(0x010F) || tags.has(0x0110)) out.push('modelo de cámara');
    if (tags.has(0x0132) || tags.has(0x8769)) out.push('datos de captura');
  } catch { /* EXIF dañado */ }
  return out.length ? out : ['datos EXIF'];
}

async function detectMeta(file) {
  try {
    if (file.size > 60e6) return [];
    const view = new DataView(await file.arrayBuffer()), len = view.byteLength;
    const tag = (o, n) => String.fromCharCode(...new Uint8Array(view.buffer, o, n));
    if (len < 16) return [];
    if (view.getUint16(0) === 0xFFD8) {
      for (let o = 2; o + 4 < len && view.getUint8(o) === 0xFF;) {
        const marker = view.getUint8(o + 1), size = view.getUint16(o + 2);
        if (marker === 0xDA) break;
        if (marker === 0xE1 && tag(o + 4, 4) === 'Exif') return readTiff(view, o + 10);
        o += 2 + size;
      }
    } else if (view.getUint32(0) === 0x89504E47) {
      for (let o = 8; o + 8 <= len;) {
        if (tag(o + 4, 4) === 'eXIf') return readTiff(view, o + 8);
        o += 12 + view.getUint32(o);
      }
    } else if (tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP') {
      for (let o = 12; o + 8 <= len;) {
        const size = view.getUint32(o + 4, true);
        if (tag(o, 4) === 'EXIF') return readTiff(view, o + 8 + (tag(o + 8, 4) === 'Exif' ? 6 : 0));
        o += 8 + size + (size & 1);
      }
    }
  } catch { /* archivo raro: no se informa */ }
  return [];
}

/* ---- Decodificar ---- */
async function decode(file) {
  const name = file.name.toLowerCase();
  if (/\.(heic|heif)$/.test(name) || /hei[cf]/.test(file.type)) {
    try { return await createImageBitmap(file); } catch { /* sin soporte nativo */ }
    const { heicTo } = await import('heic-to/csp');
    return heicTo({ blob: file, type: 'bitmap' });
  }
  if (/\.tiff?$/.test(name) || file.type === 'image/tiff') {
    const buf = await file.arrayBuffer(), ifds = UTIF.decode(buf), page = ifds[0];
    UTIF.decodeImage(buf, page, ifds);
    const rgba = new Uint8ClampedArray(UTIF.toRGBA8(page).buffer);
    const bitmap = await createImageBitmap(new ImageData(rgba, page.width, page.height));
    const turn = page.t274?.[0];
    return Object.assign(bitmap, { turn });
  }
  const svg = file.type === 'image/svg+xml' || name.endsWith('.svg');
  if (!svg) try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* probar con <img> */ }
  const url = URL.createObjectURL(svg ? new Blob([file], { type: 'image/svg+xml' }) : file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth) img.width = img.height = 1024;
    return img;
  } finally { URL.revokeObjectURL(url); }
}

// Dibuja en un canvas nuevo: aquí se quedan fuera todos los metadatos
function draw(src, maxSide, white) {
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
  const k = maxSide ? Math.min(1, maxSide / Math.max(sw, sh)) : 1;
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  const turn = src.turn > 1 ? src.turn : 1, swap = turn >= 5;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? h : w; canvas.height = swap ? w : h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (white) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  const m = { 2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h], 5: [0, 1, 1, 0, 0, 0],
    6: [0, 1, -1, 0, h, 0], 7: [0, -1, -1, 0, h, w], 8: [0, -1, 1, 0, 0, w] }[turn];
  if (m) ctx.setTransform(...m);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { canvas, ctx };
}

let worker, seq = 0;
const jobs = new Map();
function wasm(format, imageData, quality) {
  if (!worker) {
    worker = new Worker('/assets/js/codec-worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => {
      const job = jobs.get(data.id); jobs.delete(data.id);
      data.error ? job.reject(new Error(data.error)) : job.resolve(new Blob([data.buffer], { type: job.type }));
    };
    worker.onerror = () => { jobs.forEach(j => j.reject(new Error('worker'))); jobs.clear(); worker = null; };
  }
  return new Promise((resolve, reject) => {
    const id = ++seq, pixels = imageData.data.slice().buffer;
    jobs.set(id, { resolve, reject, type: 'image/' + format });
    worker.postMessage({ id, format, pixels, width: imageData.width, height: imageData.height, quality }, [pixels]);
  });
}

const toBlob = (canvas, type, q) => new Promise(r => canvas.toBlob(r, type, q));

async function encode(file, { format, quality, maxSide }) {
  const src = await decode(file);
  const { canvas, ctx } = draw(src, maxSide, NEEDS_WHITE.includes(format));
  try {
    const pixels = () => ctx.getImageData(0, 0, canvas.width, canvas.height);
    let blob;
    if (format === 'png') blob = await toBlob(canvas, 'image/png');
    else if (format === 'jpeg') blob = await toBlob(canvas, 'image/jpeg', quality / 100);
    else if (format === 'webp') {
      blob = await toBlob(canvas, 'image/webp', quality / 100);
      if (blob?.type !== 'image/webp') blob = await wasm('webp', pixels(), quality);
    }
    else if (format === 'avif') blob = await wasm('avif', pixels(), quality);
    else if (format === 'bmp') blob = bmp(pixels());
    else if (format === 'tiff') blob = tiff(pixels());
    else if (format === 'gif') blob = gif(pixels());
    else if (format === 'ico') blob = await ico(canvas);
    else if (format === 'pdf') blob = pdf(await toBlob(canvas, 'image/jpeg', quality / 100), canvas.width, canvas.height);
    if (!blob) throw new Error('encode');
    return blob;
  } finally {
    src.close?.();
    canvas.width = canvas.height = 0;
  }
}

export function initImages(root) {
  const list = createList(root, { noun: 'imágenes', zipName: 'bare-imagenes.zip' });
  const q = $('#iq', root), out = $('#iqout', root), format = $('#iformat', root), size = $('#isize', root);
  let queue = Promise.resolve(), timer;
  const settings = () => ({ format: format.value, quality: +q.value, maxSide: +size.value });

  function sync() {
    const lossy = LOSSY.includes(format.value);
    q.disabled = !lossy;
    out.textContent = lossy ? q.value + ' %' : 'no se aplica';
  }

  function schedule(item) {
    const version = ++item.version, opts = settings();
    const stale = () => item.removed || version !== item.version;
    list.release(item);
    Object.assign(item, { error: '', msg: 'Procesando…', busy: true });
    list.render(item); list.update();
    queue = queue.then(async () => {
      if (stale()) return;
      try {
        const blob = await encode(item.file, opts);
        if (stale()) return;
        list.setResult(item, blob, EXT[opts.format]);
        item.kind = ['tiff', 'pdf'].includes(opts.format) ? 'file' : 'image';
        item.ext = EXT[opts.format].toUpperCase();
        item.msg = item.meta.length ? 'Eliminado: ' + item.meta.join(', ') : 'Copia limpia, sin metadatos';
        if (/\.gif$/i.test(item.file.name)) item.msg += ' · solo el primer fotograma';
      } catch {
        if (stale()) return;
        item.msg = '';
        item.error = 'No se pudo convertir. El archivo puede estar dañado o ser demasiado grande.';
      }
      item.busy = false;
      list.render(item); list.update();
    });
  }

  async function add(files) {
    for (const file of files) {
      const item = list.add(file, 'image');
      item.meta = await detectMeta(file);
      if (!item.removed) schedule(item);
    }
  }

  function reprocess() {
    sync();
    clearTimeout(timer);
    list.items.forEach(i => { i.version++; list.release(i); i.busy = true; list.render(i); });
    list.update();
    timer = setTimeout(() => list.items.forEach(schedule), 300);
  }
  format.addEventListener('change', reprocess);
  size.addEventListener('change', reprocess);
  q.addEventListener('input', reprocess);
  sync();
  return { add };
}
