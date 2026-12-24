import { createIcons, ImagePlus, Film, Upload, Download, X, Archive, Image, Video, BookOpen, Trash2, Play, Square } from 'lucide';

export const icons = () => createIcons({ icons: { ImagePlus, Film, Upload, Download, X, Archive, Image, Video, BookOpen, Trash2, Play, Square } });
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const fmtSize = b => b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB'
  : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB'
  : b >= 1024 ? Math.round(b / 1024) + ' KB' : b + ' B';

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function cleanName(name) {
  const base = (name || '').replace(/\.[^.]+$/, '').normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim().replace(/\s+/g, '-');
  return base.slice(0, 80) || 'archivo';
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = el('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
