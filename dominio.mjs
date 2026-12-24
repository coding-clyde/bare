// Vercel ejecuta esto al desplegar: copia la web a public/ y pone tu dominio real.
// Orden: variable SITE_URL (opcional) y, si no, el dominio de producción que da Vercel.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const host = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
if (!host) throw new Error('Falta el dominio: activa "System Environment Variables" en Vercel o define SITE_URL.');
const url = 'https://' + host.replace(/^https?:\/\//, '').replace(/\/+$/, '');
const token = (process.env.GOOGLE_SITE_VERIFICATION || '').replace(/[^\w-]/g, '');

rmSync('public', { recursive: true, force: true });
mkdirSync('public');
cpSync('assets', 'public/assets', { recursive: true });
for (const file of ['index.html', 'app.html', 'robots.txt', 'sitemap.xml']) {
  let text = readFileSync(file, 'utf8').replaceAll('https://vercel.app', url);
  if (token && file === 'index.html')
    text = text.replace('<head>', `<head>\n<meta name="google-site-verification" content="${token}">`);
  writeFileSync(`public/${file}`, text);
}
console.log('Web preparada para ' + url);
