// Servidor estático local para probar docs/ sin publicar.
//   npm run servir                         -> http://127.0.0.1:8080
//   node scripts/servidor.mjs --lento 120  -> el video baja a ~120 KB/s
//   node scripts/servidor.mjs --fallar     -> el video siempre responde 503
//   node scripts/servidor.mjs --fallar 2   -> el video falla 2 veces y luego funciona
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raizSitio = join(fileURLToPath(new URL('..', import.meta.url)), 'docs');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.mp4': 'video/mp4', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8',
};

export function iniciarServidor({ puerto = 8080, lento = 0, fallar = 0 } = {}) {
  let fallosRestantes = fallar;
  const servidor = createServer(async (req, res) => {
    const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let archivo = normalize(join(raizSitio, ruta));
    if (!archivo.startsWith(raizSitio)) { res.writeHead(403).end(); return; }
    try {
      if ((await stat(archivo)).isDirectory()) archivo = join(archivo, 'index.html');
      const esVideo = archivo.endsWith('.mp4');
      if (esVideo && fallosRestantes !== 0) {
        if (fallosRestantes > 0) fallosRestantes--;
        res.writeHead(503, { 'Content-Type': 'text/plain' }).end('Servicio no disponible (simulado)');
        return;
      }
      const datos = await readFile(archivo);
      res.writeHead(200, {
        'Content-Type': TIPOS[extname(archivo)] || 'application/octet-stream',
        'Content-Length': datos.length,
        'Cache-Control': 'no-store',
      });
      if (!(esVideo && lento > 0)) { res.end(datos); return; }
      // Red lenta: trozos de 16 KB al ritmo pedido
      const trozo = 16 * 1024;
      const pausa = (trozo / (lento * 1024)) * 1000;
      for (let i = 0; i < datos.length; i += trozo) {
        if (res.destroyed) return;
        res.write(datos.subarray(i, i + trozo));
        await new Promise((r) => setTimeout(r, pausa));
      }
      res.end();
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('No encontrado');
    }
  });
  return new Promise((r) => servidor.listen(puerto, '127.0.0.1', () => r(servidor)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : (process.argv[i + 1] ?? ''); };
  const puerto = Number(arg('--puerto') || 8080);
  const lento = Number(arg('--lento') || 0);
  const f = arg('--fallar');
  const fallar = f === null ? 0 : (Number(f) || -1);
  await iniciarServidor({ puerto, lento, fallar });
  console.log(`Sirviendo docs/ en http://127.0.0.1:${puerto}/${lento ? ` (video a ${lento} KB/s)` : ''}${fallar ? ' (video falla)' : ''}`);
}
