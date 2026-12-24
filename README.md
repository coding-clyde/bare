# Bare

Convierte, comprime y limpia los metadatos de imágenes y vídeos dentro del navegador, sin subir archivos.

## Publicar en Vercel
Importa este repositorio en https://vercel.com/new y pulsa **Deploy**. El dominio se rellena solo (`dominio.mjs`).

Variables de entorno opcionales (después de añadirlas hay que volver a desplegar):
- `GOOGLE_SITE_VERIFICATION`: el código de la etiqueta HTML de Google Search Console.
- `SITE_URL`: solo si quieres forzar un dominio concreto.

## Cambiar la app
El código está en `src/`. Para regenerar `assets/`: `cd src && npm install && npm run build`.

Licencias de terceros en `assets/licencias.txt`.
