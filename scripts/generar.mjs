// Genera un token por empleado (conserva los que ya existen en links.csv),
// cifra nombre y valor en docs/d/<archivo>.bin y escribe links.csv.
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { raiz, sitio, leerCsv, escribirCsv, leerEmpleados, nuevoToken, cifrar, descifrar, derivar, pesos, TOKEN_RE } from './lib.mjs';

const empleados = leerEmpleados();
const previos = new Map(
  leerCsv(join(raiz, 'links.csv'))
    .filter((f) => TOKEN_RE.test(f.token ?? ''))
    .map((f) => [f.nombre.replace(/\s+/g, ' ').trim().toLocaleLowerCase('es'), f.token]),
);

const carpeta = join(raiz, 'docs', 'd');
mkdirSync(carpeta, { recursive: true });

const filas = [];
const archivos = new Set();
let nuevos = 0;
for (const { nombre, valor, broma } of empleados) {
  let token = previos.get(nombre.toLocaleLowerCase('es'));
  if (!token) { token = nuevoToken(); nuevos++; }
  // Solo se vuelve a cifrar si el contenido cambió (así no hay commits sin cambios reales)
  const { archivo } = derivar(token);
  const ruta = join(carpeta, archivo);
  const actual = existsSync(ruta) ? descifrar(token, readFileSync(ruta)) : null;
  const datos = broma ? { n: nombre, v: valor, b: 1 } : { n: nombre, v: valor };
  if (!actual || actual.n !== nombre || actual.v !== valor || (actual.b === 1) !== broma) writeFileSync(ruta, cifrar(token, datos).contenido);
  archivos.add(archivo);
  filas.push({ nombre, valor, valor_cop: pesos(valor), broma: broma ? 'sí' : '', token, link: sitio.url + '#' + token });
}

// Quien ya no está en empleados.csv pierde su archivo (su link deja de funcionar).
let borrados = 0;
for (const f of readdirSync(carpeta)) {
  if (f.endsWith('.bin') && !archivos.has(f)) { unlinkSync(join(carpeta, f)); borrados++; }
}

// La vista previa (og:url, og:image) sigue la URL de sitio.json
const indice = join(raiz, 'docs', 'index.html');
const html = readFileSync(indice, 'utf8')
  .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${sitio.url}$2`)
  .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${sitio.url}media/vista-previa.jpg$2`);
writeFileSync(indice, html);

writeFileSync(join(raiz, 'links.csv'), escribirCsv(['nombre', 'valor', 'valor_cop', 'broma', 'token', 'link'], filas));

console.log(`\n${filas.length} empleados · ${nuevos} tokens nuevos · ${filas.length - nuevos} conservados · ${borrados} archivos retirados\n`);
console.table(filas.map(({ nombre, valor_cop, broma, link }) => ({ nombre, valor: valor_cop, ...(broma && { broma }), link })));
