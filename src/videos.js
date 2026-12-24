import { Input, Output, Conversion, ALL_FORMATS, BlobSource, BufferTarget, CanvasSink,
  Mp4OutputFormat, MovOutputFormat, WebMOutputFormat, MkvOutputFormat, WavOutputFormat } from 'mediabunny';
import { $ } from './util.js';
import { createList } from './list.js';
import { GIFEncoder, gifFrame } from './formats.js';

export const VIDEO_RE = /\.(mp4|m4v|mov|webm|mkv|ts|m2ts)$/i;
const OUT = { mp4: Mp4OutputFormat, mov: MovOutputFormat, webm: WebMOutputFormat, mkv: MkvOutputFormat, wav: WavOutputFormat };
const RATIO = { high: 0.7, medium: 0.45, low: 0.25 };
const GIF_SECONDS = 15, GIF_FPS = 10;

const open = file => new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });

async function inspect(item) {
  const input = open(item.file);
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error('sin vídeo');
    const duration = await input.computeDuration();
    const width = await video.getDisplayWidth(), height = await video.getDisplayHeight();
    const tags = await input.getMetadataTags();
    const raw = Object.keys(tags.raw || {}).join(' ').toLowerCase();
    const meta = [];
    if (/©xyz|location|gps|loci/.test(raw)) meta.push('ubicación');
    if (tags.date || /creationdate|©day/.test(raw)) meta.push('fecha');
    if (/model|make|©mak|©mod/.test(raw)) meta.push('dispositivo');
    if (tags.title || tags.artist || tags.comment || tags.description) meta.push('título o comentarios');
    Object.assign(item, { duration, width, height, meta, codec: await video.getCodec() });
    if (await video.canDecode()) {
      const sink = new CanvasSink(video, { width: 128, height: 128, fit: 'cover' });
      const frame = await sink.getCanvas(Math.min(0.5, duration / 2));
      if (frame) item.poster = frame.canvas.toDataURL('image/jpeg', 0.7);
    }
    const s = Math.round(duration);
    item.msg = `${width} × ${height} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · listo para convertir`;
    item.ready = true;
  } finally { input.dispose(); }
}

async function toGif(item, opts, onProgress, signal) {
  const input = open(item.file);
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!(await video.canDecode())) throw new Error('decode');
    const width = Math.min(opts.height || 480, 640, item.width);
    const height = Math.max(1, Math.round(width * item.height / item.width));
    const start = await video.getFirstTimestamp();
    const seconds = Math.min(item.duration, GIF_SECONDS);
    const times = Array.from({ length: Math.max(1, Math.floor(seconds * GIF_FPS)) }, (_, i) => start + i / GIF_FPS);
    const sink = new CanvasSink(video, { width, height, fit: 'fill' });
    const gif = GIFEncoder();
    let n = 0;
    for await (const frame of sink.canvasesAtTimestamps(times)) {
      if (signal.cancelled) return null;
      if (frame) gifFrame(gif, frame.canvas.getContext('2d').getImageData(0, 0, width, height), 1000 / GIF_FPS);
      onProgress(++n / times.length);
      await new Promise(r => setTimeout(r));
    }
    gif.finish();
    return new Blob([gif.bytes()], { type: 'image/gif' });
  } finally { input.dispose(); }
}

async function convert(item, opts, onProgress, signal) {
  if (opts.format === 'gif') return { blob: await toGif(item, opts, onProgress, signal), warnings: [] };
  const input = open(item.file);
  try {
    const audioOnly = opts.format === 'wav';
    const video = {}, audio = {};
    if (audioOnly) video.discard = true;
    else {
      const smaller = opts.height && opts.height < Math.min(item.width, item.height);
      if (smaller) item.width >= item.height ? (video.height = opts.height) : (video.width = opts.height);
      // VP8/VP9 dentro de MP4 o MOV no lo abren muchos reproductores: pasar a H.264
      if (['mp4', 'mov'].includes(opts.format) && /^vp[89]$/.test(item.codec)) video.codec = 'avc';
      if (opts.mode === 'compress') {
        const scale = smaller ? (opts.height / Math.min(item.width, item.height)) ** 1.5 : 1;
        const source = (item.file.size * 8) / Math.max(item.duration, 0.1);
        video.bitrate = Math.round(Math.max(150000, source * RATIO[opts.quality] * scale));
        video.forceTranscode = true;
      }
    }
    if (opts.mute && !audioOnly) audio.discard = true;

    const target = new BufferTarget();
    const format = new OUT[opts.format]();
    const conversion = await Conversion.init({
      input, output: new Output({ format, target }), tracks: 'primary',
      video, audio,
      tags: {},              // sin título, fecha, ubicación ni carátulas
      showWarnings: false,
    });
    const lost = conversion.discardedTracks.filter(d => d.reason !== 'discarded_by_user' && d.reason !== 'max_track_count_of_type_reached');
    const videoLost = !audioOnly && lost.some(d => d.track.isVideoTrack());
    if (!conversion.isValid || videoLost) throw new Error(audioOnly ? 'noaudio' : 'codec');
    conversion.onProgress = onProgress;
    signal.cancel = () => conversion.cancel();
    if (signal.cancelled) return { blob: null, warnings: [] };
    await conversion.execute();
    const warnings = lost.some(d => d.track.isAudioTrack()) ? ['el audio no se pudo incluir en este formato'] : [];
    return { blob: new Blob([target.buffer], { type: format.mimeType }), warnings };
  } finally { input.dispose(); }
}

export function initVideos(root) {
  const go = $('#vgo', root), stop = $('#vstop', root), format = $('#vformat', root);
  const fields = { mode: $('#vmode', root), quality: $('#vquality', root), height: $('#vheight', root), mute: $('#vmute', root) };
  let current = null, running = false, halted = false;
  const list = createList(root, { noun: 'vídeos', zipName: 'bare-videos.zip', onRemove: item => cancel(item) });

  const settings = () => ({ format: format.value, mode: fields.mode.value, quality: fields.quality.value,
    height: +fields.height.value, mute: fields.mute.checked });

  function cancel(item) {
    if (current?.item !== item) return;
    current.signal.cancelled = true;
    current.signal.cancel?.();
  }

  function sync() {
    const f = format.value, gif = f === 'gif', wav = f === 'wav';
    fields.mode.disabled = gif || wav;
    fields.quality.disabled = gif || wav || fields.mode.value !== 'compress';
    fields.height.disabled = wav;
    fields.mute.disabled = gif || wav;
    $('#vhint', root).textContent =
      gif ? `El GIF usa los primeros ${GIF_SECONDS} segundos, a ${GIF_FPS} imágenes por segundo y sin sonido.`
      : wav ? 'Extrae solo el audio, sin comprimir.'
      : fields.mode.value === 'clean' ? 'Quita los metadatos sin recomprimir cuando el formato lo permite.'
      : 'Vuelve a codificar el vídeo para que pese menos.';
  }

  function refresh() {
    go.disabled = running || !list.items.some(i => i.ready && !i.blob);
    stop.hidden = !running;
  }
  root.addEventListener('listchange', refresh);

  function reset() {
    sync();
    list.items.forEach(i => {
      if (!i.ready) return;
      cancel(i); i.version++; list.release(i);
      Object.assign(i, { busy: false, error: '', outName: '', msg: 'Listo para convertir' });
      list.render(i);
    });
    list.update();
  }
  [format, ...Object.values(fields)].forEach(f => f.addEventListener('change', reset));

  async function run() {
    if (running) return;
    running = true; halted = false; refresh();
    const failed = new Set();
    let item;
    while (!halted && (item = list.items.find(i => i.ready && !i.blob && !failed.has(i)))) {
      const opts = settings(), version = ++item.version, signal = {};
      const stale = () => item.removed || version !== item.version || signal.cancelled;
      current = { item, signal };
      Object.assign(item, { busy: true, error: '', msg: 'Convirtiendo…', progress: 0 });
      list.render(item); list.update();
      try {
        const { blob, warnings } = await convert(item, opts, p => {
          item.progress = p;
          const bar = item.node.querySelector('progress');
          if (bar) bar.value = p;
        }, signal);
        if (!stale() && blob) {
          list.setResult(item, blob, opts.format);
          item.kind = opts.format === 'gif' ? 'image' : opts.format === 'wav' ? 'audio' : 'video';
          item.msg = [item.meta.length ? 'Eliminado: ' + item.meta.join(', ') : 'Copia limpia, sin metadatos', ...warnings].join(' · ');
        }
      } catch (e) {
        if (!stale()) {
          failed.add(item);
          item.msg = ''; item.progress = null;
          item.error = e.message === 'noaudio' ? 'Este vídeo no tiene audio que se pueda extraer.'
            : 'Tu navegador no puede convertir este vídeo a ese formato. Prueba con WebM o con Chrome o Edge.';
        }
      }
      if (signal.cancelled && !item.removed && version === item.version) { item.msg = 'Cancelado'; item.progress = null; }
      item.busy = false; current = null;
      if (!item.removed) list.render(item);
      list.update();
    }
    running = false; refresh();
  }
  go.onclick = run;
  stop.onclick = () => { halted = true; if (current) cancel(current.item); };

  async function add(files) {
    for (const file of files) {
      const item = list.add(file, 'video');
      item.msg = 'Leyendo…'; list.render(item);
      try { await inspect(item); }
      catch { item.msg = ''; item.error = 'No puedo leer este vídeo. Admito MP4, MOV, WebM, MKV y TS.'; }
      if (!item.removed) { list.render(item); list.update(); }
    }
  }

  sync(); refresh();
  if (!('VideoEncoder' in window)) $('#vsupport', root).hidden = false;
  return { add };
}
