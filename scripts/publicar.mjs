// npm run publicar
// 1. Regenera los datos cifrados desde empleados.csv (conserva los tokens existentes)
// 2. Revisa que nada privado se vaya a subir
// 3. Sube a GitHub (crea el repositorio y activa Pages la primera vez)
// 4. Espera el despliegue, comprueba el sitio y cada link, y muestra la tabla de links
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { raiz, sitio, leerCsv, derivar } from './lib.mjs';

const correr = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const intentar = (cmd, args) => { try { return correr(cmd, args); } catch { return null; } };
const paso = (t) => console.log(`\n▸ ${t}`);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const [duenoRepo] = sitio.repo.split('/');

// 0. Cuenta de GitHub correcta
paso('Comprobando la cuenta de GitHub');
const cuenta = intentar('gh', ['api', 'user', '--jq', '.login']);
if (!cuenta) { console.error('No hay sesión de GitHub CLI. Ejecuta: gh auth login'); process.exit(1); }
if (cuenta.toLowerCase() !== duenoRepo.toLowerCase()) {
  console.error(`La cuenta activa de gh es "${cuenta}", pero el sitio es de "${duenoRepo}". Ejecuta: gh auth switch --user ${duenoRepo}`);
  process.exit(1);
}
console.log(`Cuenta activa: ${cuenta}`);

// 1. Datos
paso('Generando los datos cifrados');
execFileSync('node', [join(raiz, 'scripts', 'generar.mjs')], { cwd: raiz, stdio: ['ignore', 'ignore', 'inherit'] });

// 2. Privacidad
paso('Revisando privacidad');
execFileSync('node', [join(raiz, 'scripts', 'privacidad.mjs')], { cwd: raiz, stdio: 'inherit' });

// 3. Subir
paso('Subiendo a GitHub');
// git usa la cuenta activa de gh solo en este repositorio
correr('git', ['config', '--local', '--replace-all', 'credential.https://github.com.helper', '']);
correr('git', ['config', '--local', '--add', 'credential.https://github.com.helper', '!gh auth git-credential']);
correr('git', ['add', '-A']);
const hayCambios = intentar('git', ['diff', '--cached', '--quiet']) === null;
if (hayCambios) {
  const fecha = new Date().toISOString().slice(0, 16).replace('T', ' ');
  correr('git', ['commit', '-m', `Actualiza los bonos (${fecha})`]);
  console.log('Cambios guardados en un commit nuevo.');
} else {
  console.log('No hay cambios nuevos.');
}
// Revisión final del historial completo antes de enviarlo
execFileSync('node', [join(raiz, 'scripts', 'privacidad.mjs')], { cwd: raiz, stdio: 'inherit' });

const existeRepo = intentar('gh', ['repo', 'view', sitio.repo, '--json', 'name']) !== null;
if (!existeRepo) {
  console.log(`Creando el repositorio público ${sitio.repo}…`);
  correr('gh', ['repo', 'create', sitio.repo, '--public', '--description', 'Sorpresa navideña de Strobin para el equipo de Ingeslingas']);
}
const remoto = `https://github.com/${sitio.repo}.git`;
if (intentar('git', ['remote', 'get-url', 'origin']) === null) correr('git', ['remote', 'add', 'origin', remoto]);
else correr('git', ['remote', 'set-url', 'origin', remoto]);
correr('git', ['push', '-u', 'origin', 'main']);
const sha = correr('git', ['rev-parse', 'HEAD']);
console.log(`Subido ${sha.slice(0, 7)}.`);

// GitHub Pages desde main /docs
if (intentar('gh', ['api', `repos/${sitio.repo}/pages`]) === null) {
  console.log('Activando GitHub Pages (rama main, carpeta /docs)…');
  correr('gh', ['api', '-X', 'POST', `repos/${sitio.repo}/pages`, '-f', 'build_type=legacy', '-f', 'source[branch]=main', '-f', 'source[path]=/docs']);
}

// 4. Esperar el despliegue
paso('Esperando el despliegue de GitHub Pages');
const inicio = Date.now();
let estado = '';
while (Date.now() - inicio < 10 * 60 * 1000) {
  const r = intentar('gh', ['api', `repos/${sitio.repo}/pages/builds/latest`, '--jq', '[.status, .commit] | @tsv']);
  if (r) {
    const [st, commit] = r.split('\t');
    if (st !== estado) { estado = st; console.log(`  estado: ${st}${commit ? ' (' + commit.slice(0, 7) + ')' : ''}`); }
    if (st === 'built' && commit === sha) break;
    if (st === 'errored' && commit === sha) { console.error('El despliegue falló. Revisa la pestaña Actions del repositorio.'); process.exit(1); }
  }
  await dormir(5000);
}

paso('Comprobando el sitio publicado');
const filas = leerCsv(join(raiz, 'links.csv'));
const marca = '?v=' + sha.slice(0, 7);
async function comprobar(url, esperado) {
  for (let i = 0; i < 24; i++) {
    try {
      const r = await fetch(url + marca, { cache: 'no-store' });
      if (r.ok) {
        const b = Buffer.from(await r.arrayBuffer());
        if (!esperado || b.equals(esperado)) return true;
      }
    } catch { /* aún no está */ }
    await dormir(5000);
  }
  return false;
}
const portada = await comprobar(sitio.url);
console.log(`${portada ? '✔' : '✘'} ${sitio.url}`);
let fallos = portada ? 0 : 1;
for (const f of filas) {
  const { archivo } = derivar(f.token);
  const okLink = await comprobar(sitio.url + 'd/' + archivo, readFileSync(join(raiz, 'docs', 'd', archivo)));
  if (!okLink) { fallos++; console.log(`✘ El link de ${f.nombre} aún no responde con sus datos`); }
}
const sobrantes = readdirSync(join(raiz, 'docs', 'd')).length - filas.length;
if (sobrantes) console.log(`(hay ${sobrantes} archivo(s) de datos de más en docs/d)`);
console.log(fallos ? `✘ ${fallos} comprobación(es) fallaron` : `✔ Los ${filas.length} links responden con sus datos cifrados`);

paso('Links');
console.table(filas.map((f) => ({ nombre: f.nombre, valor: f.valor_cop, link: f.link })));
console.log('Los links también quedaron en links.csv (privado, no se sube).');
process.exit(fallos ? 1 : 0);
