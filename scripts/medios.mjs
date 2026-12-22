// Prepara los medios del sitio a partir de los originales de la carpeta:
//   strobin.mp4  -> docs/media/strobin.mp4 (H.264, yuv420p, AAC, faststart, <= 1080x1920)
//               -> docs/media/final.webp  (último fotograma del video optimizado)
//   strobin.png  -> docs/media/strobin.webp (personaje para la carta)
//   fuentes      -> docs/fonts/*.woff2
//   vista previa -> docs/media/vista-previa.jpg (genérica, para WhatsApp)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, copyFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const media = join(raiz, 'docs', 'media');
const fuentes = join(raiz, 'docs', 'fonts');
mkdirSync(media, { recursive: true });
mkdirSync(fuentes, { recursive: true });

const videoOrigen = join(raiz, 'strobin.mp4');
const videoSalida = join(media, 'strobin.mp4');
const personaje = ['strobin.png', 'Unknown-9.png'].map((f) => join(raiz, f)).find(existsSync);

if (!existsSync(videoOrigen)) throw new Error('Falta strobin.mp4 en la carpeta del proyecto.');
if (!personaje) throw new Error('Falta strobin.png en la carpeta del proyecto.');

const mb = (b) => (b / 1024 / 1024).toFixed(2) + ' MB';

// 1. Video optimizado. Se prueba de mejor a menor calidad hasta quedar por debajo de 8 MB.
const forzar = process.argv.includes('--forzar');
if (forzar || !existsSync(videoSalida) || statSync(videoSalida).mtimeMs < statSync(videoOrigen).mtimeMs) {
  for (const crf of [21, 23, 25, 27]) {
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-i', videoOrigen,
      '-vf', "scale='min(1080,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-c:v', 'libx264', '-preset', 'veryslow', '-crf', String(crf),
      '-profile:v', 'high', '-level', '4.0', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
      videoSalida,
    ], { stdio: 'inherit' });
    const tam = statSync(videoSalida).size;
    console.log(`Video optimizado (CRF ${crf}): ${mb(tam)}`);
    if (tam < 8 * 1024 * 1024) break;
  }
} else {
  console.log(`Video ya optimizado: ${mb(statSync(videoSalida).size)}`);
}

// 2. Último fotograma exacto del video optimizado.
const cuadros = Number(execFileSync('ffprobe', [
  '-v', 'error', '-select_streams', 'v:0', '-count_frames',
  '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', videoSalida,
]).toString().trim());
const png = execFileSync('ffmpeg', [
  '-v', 'error', '-i', videoSalida,
  '-vf', `select='eq(n\\,${cuadros - 1})'`, '-fps_mode', 'passthrough',
  '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-',
], { maxBuffer: 64 * 1024 * 1024 });
await sharp(png).webp({ quality: 92, effort: 6 }).toFile(join(media, 'final.webp'));
console.log(`final.webp: fotograma ${cuadros} de ${cuadros}, ${mb(statSync(join(media, 'final.webp')).size)}`);

// 3. Personaje para la carta.
await sharp(personaje).resize({ height: 600 }).webp({ quality: 88, alphaQuality: 90 }).toFile(join(media, 'strobin.webp'));

// 4. Fuentes (licencia OFL), solo el subconjunto latino.
const fs = join(raiz, 'node_modules', '@fontsource');
for (const [pkg, archivo] of [
  ['dancing-script', 'dancing-script-latin-700-normal.woff2'],
  ['nunito', 'nunito-latin-400-normal.woff2'],
  ['nunito', 'nunito-latin-800-normal.woff2'],
  ['fraunces', 'fraunces-latin-800-normal.woff2'],
]) copyFileSync(join(fs, pkg, 'files', archivo), join(fuentes, archivo));

// 5. Vista previa genérica para WhatsApp (1200x630), sin datos de nadie.
const copos = Array.from({ length: 90 }, (_, i) => {
  const x = (i * 137.5) % 1200, y = (i * 71.3) % 630, r = 1.5 + (i % 4);
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="#fff" opacity="${0.35 + (i % 5) / 10}"/>`;
}).join('');
const fondo = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>
    <radialGradient id="g" cx="35%" cy="40%" r="80%"><stop offset="0" stop-color="#23406e"/><stop offset="1" stop-color="#0a1430"/></radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#g)"/>${copos}
  <g transform="translate(60 175)">
    <rect x="20" y="120" width="300" height="230" rx="14" fill="#c8102e"/>
    <rect x="0" y="70" width="340" height="70" rx="12" fill="#e0243f"/>
    <rect x="150" y="70" width="40" height="280" fill="#f6c343"/>
    <path d="M170 72 C 110 -10, 60 40, 165 72 Z M170 72 C 230 -10, 280 40, 175 72 Z" fill="#f6c343"/>
  </g>
  <text x="440" y="270" font-family="Georgia, serif" font-size="58" font-weight="700" fill="#fff6e0">Strobin te trajo</text>
  <text x="440" y="345" font-family="Georgia, serif" font-size="58" font-weight="700" fill="#f6c343">una sorpresa</text>
  <text x="442" y="410" font-family="Helvetica, Arial, sans-serif" font-size="28" fill="#cfe0ff">Navidad Ingeslingas</text>
</svg>`);
const strobin = await sharp(personaje).resize({ height: 540 }).toBuffer();
await sharp(fondo).composite([{ input: strobin, left: 840, top: 45 }]).jpeg({ quality: 84 }).toFile(join(media, 'vista-previa.jpg'));

console.log('Medios listos en docs/media y docs/fonts.');
