import { $, $$, icons } from './util.js';
import { initImages, IMAGE_RE } from './images.js';
import { initVideos, VIDEO_RE } from './videos.js';

const panels = { imagenes: $('#imagenes-panel'), videos: $('#videos-panel') };
const tools = { imagenes: initImages(panels.imagenes), videos: initVideos(panels.videos) };
const isVideo = f => f.type.startsWith('video/') || VIDEO_RE.test(f.name);
const isImage = f => !isVideo(f) && (f.type.startsWith('image/') || IMAGE_RE.test(f.name));
let tab = 'imagenes';

function show(name) {
  tab = name in panels ? name : 'imagenes';
  for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== tab;
  $$('[data-tab]').forEach(a => a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.title = (tab === 'videos' ? 'Vídeos' : 'Imágenes') + ' · Bare';
}
addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1));

// Cada archivo va a su sección, se suelte donde se suelte
function route(files) {
  const images = files.filter(isImage), videos = files.filter(isVideo);
  if (images.length) tools.imagenes.add(images);
  if (videos.length) tools.videos.add(videos);
  const target = tab === 'imagenes' && !images.length && videos.length ? 'videos'
    : tab === 'videos' && !videos.length && images.length ? 'imagenes' : tab;
  if (target !== tab) location.hash = target;
  $('#live').textContent = images.length + videos.length ? '' : 'Ese archivo no es una imagen ni un vídeo compatible';
  $$('.drop-note').forEach(n => n.textContent = images.length + videos.length ? '' : 'Ese archivo no es una imagen ni un vídeo compatible.');
}

for (const panel of Object.values(panels)) {
  const drop = $('.drop', panel), input = $('input[type=file]', panel);
  drop.addEventListener('click', () => input.click());
  input.addEventListener('click', e => e.stopPropagation());
  input.addEventListener('change', () => { route([...input.files]); input.value = ''; });
}

let depth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
const over = on => $$('.drop').forEach(d => d.classList.toggle('over', on));
addEventListener('dragenter', e => { if (hasFiles(e)) { e.preventDefault(); depth++; over(true); } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; over(false); } });
addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault(); depth = 0; over(false);
  route([...e.dataTransfer.files]);
});
addEventListener('paste', e => {
  const files = [...(e.clipboardData?.items || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean);
  if (files.length) { e.preventDefault(); route(files); }
});
icons();
