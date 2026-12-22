// Revisa que nada privado (nombres, valores, tokens) quede sin cifrar en lo que se va a subir
// ni en el historial de git. Sale con código 1 si encuentra algo.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { raiz, leerCsv, leerEmpleados } from './lib.mjs';

const git = (...a) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const empleados = leerEmpleados();
const tokens = leerCsv(join(raiz, 'links.csv')).map((f) => f.token).filter(Boolean);
const valores = [...new Set(empleados.map((e) => String(e.valor)))];
const buscar = [
  ...empleados.map((e) => ({ tipo: 'nombre', re: new RegExp(`(^|[^a-z0-9])${sinTildes(e.nombre).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`) })),
  ...valores.flatMap((v) => [
    { tipo: 'valor', re: new RegExp(`(^|[^0-9.])${v}([^0-9]|$)`) },
    { tipo: 'valor', re: new RegExp(`(^|[^0-9.])${v.replace(/\B(?=(\d{3})+(?!\d))/g, '\\.')}([^0-9]|$)`) },
  ]),
  ...tokens.map((t) => ({ tipo: 'token', re: new RegExp(t.replace(/[-]/g, '\\-')) })),
];

const hallazgos = [];

// 1. Los archivos privados deben estar ignorados
for (const f of ['empleados.csv', 'links.csv', 'pruebas/x.png']) {
  try { git('check-ignore', '-q', f); } catch { hallazgos.push(`${f} NO está en .gitignore`); }
}

// 2. Todo lo que se subiría (versionado + nuevo no ignorado)
const TEXTO = new Set(['.html', '.css', '.js', '.mjs', '.json', '.md', '.txt', '.csv', '.svg', '.yml', '.yaml', '']);
const archivos = git('ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean);
for (const rel of archivos) {
  const ruta = join(raiz, rel);
  let datos;
  try { if (!statSync(ruta).isFile()) continue; datos = readFileSync(ruta); } catch { continue; }
  if (/\.csv$/i.test(rel)) hallazgos.push(`${rel}: un CSV se subiría`);
  if (rel.startsWith('docs/d/')) {
    if (!/^docs\/d\/[0-9a-f]{32}\.bin$/.test(rel) || datos.length !== 12 + 256 + 16) hallazgos.push(`${rel}: archivo de datos con forma inesperada`);
    continue; // cifrado
  }
  const crudo = datos.toString('latin1');
  const texto = TEXTO.has(extname(rel).toLowerCase()) ? sinTildes(datos.toString('utf8')) : null;
  for (const b of buscar) {
    // los tokens distinguen mayúsculas y se buscan también dentro de archivos binarios
    const hay = b.tipo === 'token' ? b.re.test(crudo) : texto !== null && b.re.test(texto);
    if (hay) hallazgos.push(`${rel}: contiene un ${b.tipo} de empleado`);
  }
}

// 3. Historial de git (si ya hay commits)
let hayHistorial = true;
try { git('rev-parse', '--verify', 'HEAD'); } catch { hayHistorial = false; }
if (hayHistorial) {
  const nombres = git('log', '--all', '--name-only', '--format=');
  for (const f of ['empleados.csv', 'links.csv']) if (nombres.split('\n').includes(f)) hallazgos.push(`historial: ${f} aparece en algún commit`);
  if (/^pruebas\//m.test(nombres)) hallazgos.push('historial: hay capturas de pruebas en algún commit');
  const parches = git('log', '--all', '-p', '--text', '--format=%an %ae %s', '--', '.', ':(exclude)docs/d', ':(exclude)package-lock.json');
  const parchesNorm = sinTildes(parches);
  for (const b of buscar) if (b.re.test(b.tipo === 'token' ? parches : parchesNorm)) hallazgos.push(`historial: un commit contiene un ${b.tipo} de empleado`);
}

if (hallazgos.length) {
  console.error('\n✘ Revisión de privacidad: hay datos privados que no deben subirse:');
  for (const h of [...new Set(hallazgos)]) console.error('  - ' + h);
  process.exit(1);
}
console.log(`✔ Revisión de privacidad: ${archivos.length} archivos${hayHistorial ? ' y el historial' : ''} sin nombres, valores ni tokens en claro.`);
