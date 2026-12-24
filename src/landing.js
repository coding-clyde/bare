import { icons } from './util.js';
icons();
// Demo de la portada: el deslizador va quitando las etiquetas de la foto
const range = document.getElementById('peel');
const demo = document.getElementById('demo');
const count = document.getElementById('left');
const tags = [...demo.querySelectorAll('.tag')];
function paint() {
  const gone = Math.round(range.value / 100 * tags.length);
  tags.forEach((t, i) => t.classList.toggle('off', i < gone));
  const left = tags.length - gone;
  count.textContent = left ? `${left} ${left === 1 ? 'dato oculto' : 'datos ocultos'}` : 'Solo píxeles';
  demo.classList.toggle('clean', !left);
}
range.addEventListener('input', paint);
paint();
