// Escritores propios para BMP, TIFF, ICO, PDF y GIF
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export function bmp({ data, width, height }) {
  const row = (width * 3 + 3) & ~3, size = 54 + row * height;
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  out.set([0x42, 0x4D]);
  v.setUint32(2, size, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true);
  v.setInt32(18, width, true); v.setInt32(22, height, true);
  v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * height, true);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4, d = 54 + (height - 1 - y) * row + x * 3;
      out[d] = data[s + 2]; out[d + 1] = data[s + 1]; out[d + 2] = data[s];
    }
  return new Blob([out], { type: 'image/bmp' });
}

export function tiff({ data, width, height }) {
  const n = 11, ifd = 8, bitsAt = ifd + 2 + n * 12 + 4, pixelsAt = bitsAt + 8;
  const head = new Uint8Array(pixelsAt), v = new DataView(head.buffer);
  head.set([0x49, 0x49, 42, 0]);
  v.setUint32(4, ifd, true); v.setUint16(ifd, n, true);
  const tags = [[256, 4, 1, width], [257, 4, 1, height], [258, 3, 4, bitsAt], [259, 3, 1, 1], [262, 3, 1, 2],
    [273, 4, 1, pixelsAt], [277, 3, 1, 4], [278, 4, 1, height], [279, 4, 1, data.length], [284, 3, 1, 1], [338, 3, 1, 2]];
  tags.forEach(([tag, type, count, value], i) => {
    const o = ifd + 2 + i * 12;
    v.setUint16(o, tag, true); v.setUint16(o + 2, type, true); v.setUint32(o + 4, count, true);
    if (type === 3 && count === 1) v.setUint16(o + 8, value, true); else v.setUint32(o + 8, value, true);
  });
  for (let i = 0; i < 4; i++) v.setUint16(bitsAt + i * 2, 8, true);
  return new Blob([head, data], { type: 'image/tiff' });
}

export async function ico(canvas) {
  const sizes = [16, 32, 48, 256];
  const pngs = await Promise.all(sizes.map(s => {
    const c = document.createElement('canvas'); c.width = c.height = s;
    const k = Math.min(s / canvas.width, s / canvas.height), w = canvas.width * k, h = canvas.height * k;
    const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, (s - w) / 2, (s - h) / 2, w, h);
    return new Promise(r => c.toBlob(r, 'image/png'));
  }));
  const head = new Uint8Array(6 + 16 * sizes.length), v = new DataView(head.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, sizes.length, true);
  let offset = head.length;
  sizes.forEach((s, i) => {
    const o = 6 + 16 * i;
    head[o] = head[o + 1] = s % 256;
    v.setUint16(o + 4, 1, true); v.setUint16(o + 6, 32, true);
    v.setUint32(o + 8, pngs[i].size, true); v.setUint32(o + 12, offset, true);
    offset += pngs[i].size;
  });
  return new Blob([head, ...pngs], { type: 'image/x-icon' });
}

// PDF de una página con la imagen como JPEG, sin metadatos del documento
export function pdf(jpeg, width, height) {
  const k = Math.min(0.75, 14400 / Math.max(width, height)), w = +(width * k).toFixed(2), h = +(height * k).toFixed(2);
  const enc = new TextEncoder(), parts = [], offsets = [];
  let length = 0;
  const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); length += b.length ?? b.size; };
  const obj = (n, ...body) => { offsets[n] = length; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };
  const content = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  push('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>');
  obj(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`);
  obj(4, `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.size}>>\nstream\n`, jpeg, '\nendstream');
  obj(5, `<</Length ${content.length}>>\nstream\n${content}\nendstream`);
  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n` + [1, 2, 3, 4, 5].map(n => String(offsets[n]).padStart(10, '0') + ' 00000 n \n').join(''));
  push(`trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

export function gifFrame(gif, { data, width, height }, delay) {
  let alpha = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) { alpha = true; break; }
  const format = alpha ? 'rgba4444' : 'rgb565';
  const palette = quantize(data, 256, { format, oneBitAlpha: alpha });
  const index = applyPalette(data, palette, format);
  const transparentIndex = alpha ? palette.findIndex(c => c[3] === 0) : -1;
  gif.writeFrame(index, width, height, { palette, delay, transparent: transparentIndex >= 0, transparentIndex: Math.max(transparentIndex, 0) });
}

export function gif(imageData) {
  const enc = GIFEncoder();
  gifFrame(enc, imageData);
  enc.finish();
  return new Blob([enc.bytes()], { type: 'image/gif' });
}
export { GIFEncoder };
