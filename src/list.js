// Lista de archivos, tarjetas, dock y ZIP: lo comparten imágenes y vídeos
import JSZip from 'jszip';
import { $, el, fmtSize, cleanName, saveBlob, icons } from './util.js';

export function createList(root, { noun, zipName, onRemove }) {
  const ul = $('.list', root), head = $('.results', root), dock = $('.dock', root),
        zipBtn = $('.zip', root), info = $('.dock-info', root), live = $('#live');
  let items = [];

  function uniqueName(item, ext) {
    const base = cleanName(item.file.name);
    const taken = new Set(items.filter(i => i !== item && i.outName).map(i => i.outName.toLowerCase()));
    let name = `${base}.${ext}`, n = 2;
    while (taken.has(name.toLowerCase())) name = `${base}-${n++}.${ext}`;
    return name;
  }

  function render(item) {
    const li = item.node;
    li.className = 'item' + (item.error ? ' error' : '');
    li.replaceChildren();

    let thumb;
    if (item.url && item.kind === 'image') { thumb = el('img', 'thumb'); thumb.src = item.url; thumb.alt = ''; }
    else if (item.url && item.kind === 'video') { thumb = el('video', 'thumb'); thumb.src = item.url + '#t=0.1'; thumb.muted = true; thumb.preload = 'metadata'; thumb.controls = false; }
    else if (item.poster) { thumb = el('img', 'thumb'); thumb.src = item.poster; thumb.alt = ''; }
    else thumb = el('div', 'thumb', item.ext || '');

    const body = el('div', 'body');
    const name = el('div', 'name', item.outName || item.file.name);
    name.title = name.textContent;
    const sizes = el('div', 'sizes');
    sizes.append(el('span', '', fmtSize(item.file.size)));
    if (item.blob) {
      const diff = Math.round((item.blob.size / item.file.size - 1) * 100);
      sizes.append(el('span', '', '→'), el('b', '', fmtSize(item.blob.size)),
        el('span', 'delta' + (diff > 0 ? ' up' : ''), (diff > 0 ? '+' : '') + diff + ' %'));
    }
    body.append(name, sizes);
    if (item.progress != null) {
      const bar = el('progress'); bar.max = 1; bar.value = item.progress;
      bar.setAttribute('aria-label', 'Progreso de ' + item.file.name);
      body.append(bar);
    }
    body.append(el('div', 'msg', item.error || item.msg || ''));

    const actions = el('div', 'actions');
    if (item.blob) {
      const a = el('a', 'btn sm');
      a.href = item.url; a.download = item.outName;
      a.setAttribute('aria-label', 'Descargar ' + item.outName);
      a.innerHTML = '<i data-lucide="download"></i>Descargar';
      actions.append(a);
    }
    const del = el('button', 'icon-btn');
    del.type = 'button';
    del.setAttribute('aria-label', 'Quitar ' + item.file.name);
    del.innerHTML = '<i data-lucide="x"></i>';
    del.onclick = () => remove(item);
    actions.append(del);
    li.append(thumb, body, actions);
    icons();
  }

  function update() {
    head.hidden = !items.length;
    const done = items.filter(i => i.blob);
    dock.hidden = done.length < 2;
    if (!dock.hidden) {
      const sum = f => done.reduce((s, i) => s + f(i), 0);
      info.textContent = `${done.length} ${noun} · ${fmtSize(sum(i => i.file.size))} → ${fmtSize(sum(i => i.blob.size))}`;
      zipBtn.disabled = items.some(i => i.busy);
    }
    root.dispatchEvent(new CustomEvent('listchange'));
  }

  function release(item) {
    if (item.url) URL.revokeObjectURL(item.url);
    item.url = item.blob = null;
    item.progress = null;
  }

  function setResult(item, blob, ext) {
    release(item);
    item.blob = blob;
    item.url = URL.createObjectURL(blob);
    item.outName = uniqueName(item, ext);
    live.textContent = item.outName + ' lista para descargar';
  }

  function remove(item) {
    item.removed = true;
    onRemove?.(item);
    release(item);
    item.node.remove();
    items = items.filter(i => i !== item);
    update();
  }

  function add(file, kind) {
    const ext = (file.name.split('.').pop() || '').slice(0, 4).toUpperCase();
    const item = { file, kind, ext, version: 0, node: el('li'), msg: '' };
    items.push(item);
    ul.append(item.node);
    render(item); update();
    return item;
  }

  $('.clear', root).onclick = () => [...items].forEach(remove);
  zipBtn.onclick = async () => {
    zipBtn.disabled = true;
    try {
      const zip = new JSZip();
      items.filter(i => i.blob).forEach(i => zip.file(i.outName, i.blob));
      saveBlob(await zip.generateAsync({ type: 'blob', compression: 'STORE' }), zipName);
    } finally { update(); }
  };

  return { add, render, update, release, setResult, get items() { return items; } };
}
