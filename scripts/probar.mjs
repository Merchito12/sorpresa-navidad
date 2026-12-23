// Pruebas de extremo a extremo con Chrome. Guarda capturas en pruebas/ (carpeta ignorada por git:
// las capturas de la carta muestran un nombre y un valor reales).
//   npm run probar            -> todo
//   npm run probar -- --solo flujo
import puppeteer from 'puppeteer-core';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { raiz, leerCsv } from './lib.mjs';
import { iniciarServidor } from './servidor.mjs';

const CHROME = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(existsSync);
if (!CHROME) throw new Error('No encontré Google Chrome instalado.');

const filas = leerCsv(join(raiz, 'links.csv'));
if (!filas.length) throw new Error('Primero ejecuta npm run generar.');
const TOKEN = filas[0].token;
const LARGO = filas.reduce((a, b) => (b.nombre.length > a.nombre.length ? b : a));
const BROMA = filas.find((f) => f.broma);
const soloArg = process.argv.includes('--solo') ? process.argv[process.argv.indexOf('--solo') + 1] : null;
const corre = (n) => !soloArg || soloArg.split(',').includes(n);
const salida = join(raiz, 'pruebas');
mkdirSync(salida, { recursive: true });

const resultados = [];
const ok = (nombre, cond, detalle = '') => {
  resultados.push({ prueba: nombre, resultado: cond ? 'OK' : 'FALLA', detalle });
  console.log(`${cond ? '✔' : '✘'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
};

const servidores = {
  normal: await iniciarServidor({ puerto: 8181 }),
  lento: await iniciarServidor({ puerto: 8182, lento: 350 }),
  caido: await iniciarServidor({ puerto: 8183, fallar: -1 }),
  recupera: await iniciarServidor({ puerto: 8184, fallar: 2 }),
  boton: await iniciarServidor({ puerto: 8185, fallar: 3 }),
};
const url = (puerto, hash = TOKEN) => `http://127.0.0.1:${puerto}/${hash === null ? '' : '#' + hash}`;

const navegador = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio'],
});

async function pagina({ ancho = 390, alto = 844, reducido = false } = {}) {
  const p = await navegador.newPage();
  await p.setViewport({ width: ancho, height: alto, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  if (reducido) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', (e) => ok('Sin errores de JavaScript', false, e.message));
  return p;
}
const fase = (p) => p.evaluate(() => window.__bono && window.__bono.fase);
const esperarFase = (p, f, ms = 60000) => p.waitForFunction((f) => window.__bono && window.__bono.fase === f, { timeout: ms, polling: 50 }, f);
const texto = (p, sel) => p.$eval(sel, (e) => e.textContent.trim());
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function pruebasLinks() {
  const p = await pagina();
  await p.goto(url(8181));
  await esperarFase(p, 'listo');
  ok('Link válido: carga y queda listo', true);
  ok('Link válido: muestra el nombre en la carta', (await texto(p, '#nombre')) === filas[0].nombre);
  for (const [desc, hash] of [['token desconocido', 'AAAAAAAAAAAAAAAAAAAAAA'], ['token mal formado', 'hola'], ['sin token', null], ['token alterado', TOKEN.slice(0, -1) + (TOKEN.endsWith('A') ? 'B' : 'A')]]) {
    await p.goto('about:blank');
    await p.goto(url(8181, hash));
    await esperarFase(p, 'invalido', 15000).catch(() => {});
    const titulo = await texto(p, '#aviso-titulo');
    const nombreVisible = await p.$eval('#nombre', (e) => e.textContent);
    ok(`Link inválido (${desc}): "Este link no es válido"`, (await fase(p)) === 'invalido' && titulo === 'Este link no es válido' && nombreVisible === '');
  }
  await p.screenshot({ path: join(salida, 'link-invalido.png') });
  await p.close();
}

async function pruebaRedLenta() {
  const p = await pagina();
  let peticionesVideo = 0;
  p.on('request', (r) => { if (r.url().endsWith('.mp4')) peticionesVideo++; });
  await p.goto(url(8182));
  const muestras = [];
  const inicio = Date.now();
  while ((await fase(p)) !== 'listo' && Date.now() - inicio < 60000) {
    const m = await p.evaluate(() => ({
      deshabilitado: document.getElementById('regalo').disabled,
      mensaje: document.getElementById('mensaje').textContent,
      focos: document.querySelectorAll('.foco.on').length,
      fase: window.__bono.fase,
    }));
    if (m.fase === 'listo') break;
    muestras.push(m);
    if (muestras.length === 8) await p.screenshot({ path: join(salida, 'red-lenta-cargando.png') });
    // Intento de tocar el regalo antes de tiempo
    await p.click('#regalo').catch(() => {});
    await dormir(300);
  }
  const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
  ok('Red lenta: el regalo sigue bloqueado mientras carga', muestras.length > 5 && muestras.every((m) => m.deshabilitado && m.mensaje === 'Strobin viene en camino…' && m.fase === 'cargando'), `${muestras.length} muestras en ${segundos} s`);
  const focos = muestras.map((m) => m.focos);
  ok('Red lenta: las luces se encienden con el progreso', focos.at(-1) > focos[0] && focos.every((f, i) => i === 0 || f >= focos[i - 1]), focos.join(' → '));
  ok('Red lenta: tocar antes de tiempo no inicia nada', (await fase(p)) === 'listo' && !(await p.evaluate(() => document.getElementById('escenario').classList.contains('activo'))));
  ok('Red lenta: al final queda listo para tocar', await p.$eval('#regalo', (b) => !b.disabled && b.getAttribute('aria-label') === 'Abrir el regalo'));
  ok('Red lenta: una sola descarga del video', peticionesVideo === 1, `${peticionesVideo} petición(es)`);
  await p.close();
}

async function pruebasFallo() {
  let p = await pagina();
  let intentos = 0;
  p.on('request', (r) => { if (r.url().endsWith('.mp4')) intentos++; });
  await p.goto(url(8183));
  await esperarFase(p, 'error', 20000).catch(() => {});
  ok('Fallo de descarga: reintenta dos veces (3 intentos)', intentos === 3, `${intentos} intentos`);
  ok('Fallo de descarga: "Se enredó el trineo" + "Intentar otra vez"',
    (await texto(p, '#aviso-titulo')) === 'Se enredó el trineo' && (await p.$eval('#reintentar', (b) => !b.hidden && b.textContent.trim() === 'Intentar otra vez')));
  ok('Fallo de descarga: no aparece invitación a tocar', await p.$eval('#regalo', (b) => b.disabled));
  await p.screenshot({ path: join(salida, 'fallo-descarga.png') });
  await p.close();

  p = await pagina();
  await p.goto(url(8184));
  await esperarFase(p, 'listo', 20000).catch(() => {});
  ok('Fallo temporal: se recupera solo con los reintentos', (await fase(p)) === 'listo');
  await p.close();

  p = await pagina();
  await p.goto(url(8185));
  await esperarFase(p, 'error', 20000).catch(() => {});
  await p.tap('#reintentar');
  await esperarFase(p, 'listo', 20000).catch(() => {});
  ok('"Intentar otra vez" vuelve a cargar y queda listo', (await fase(p)) === 'listo' && (await p.$eval('#aviso', (a) => a.hidden)));
  await p.close();
}

// Lleva todas las animaciones al mismo instante de la secuencia (ms desde que terminó el video)
const irA = (p, ms) => p.evaluate((ms) => {
  for (const a of document.getAnimations()) {
    if (a instanceof CSSAnimation || a.__vieja) continue;
    a.pause();
    a.currentTime = ms;
  }
}, ms);

async function flujoCompleto(ancho, alto, reducido = false, token = TOKEN) {
  const nombre = `${ancho}x${alto}${reducido ? '-reducido' : ''}`;
  const dir = join(salida, nombre);
  mkdirSync(dir, { recursive: true });
  const p = await pagina({ ancho, alto, reducido });
  let peticionesVideo = 0;
  p.on('request', (r) => { if (r.url().endsWith('.mp4')) peticionesVideo++; });
  await p.goto(url(8181, token));
  await esperarFase(p, 'listo');
  await dormir(1600);
  const musicaInicio = await p.evaluate(() => window.__bono.musica);
  ok(`${nombre}: la música suena desde el inicio`, musicaInicio);
  await p.tap('#musica-boton');
  await dormir(150);
  const silenciada = await p.evaluate(() => !window.__bono.musica && document.getElementById('musica-boton').getAttribute('aria-pressed') === 'false');
  await p.tap('#musica-boton');
  await dormir(300);
  ok(`${nombre}: el botón de música silencia y reactiva`, silenciada && (await p.evaluate(() => window.__bono.musica)));
  await p.screenshot({ path: join(dir, '1-regalo.png') });

  // Al terminar el video, congela todo en el instante 0 para revisar cada paso.
  await p.evaluate(() => {
    const v = document.getElementById('video');
    v.addEventListener('ended', () => {
      window.__fin = performance.now();
      setTimeout(() => document.getAnimations().forEach((a) => { if (!(a instanceof CSSAnimation) && !a.__vieja) a.pause(); }), 0);
    }, { once: true });
  });
  await p.tap('#regalo');
  await dormir(700);
  await p.evaluate(() => document.getAnimations().forEach((a) => { a.__vieja = true; }));
  const durante = await p.evaluate(() => ({ t: document.getElementById('video').currentTime, pausado: document.getElementById('video').paused, fase: window.__bono.fase }));
  ok(`${nombre}: el video arranca al tocar`, durante.fase === 'video' && !durante.pausado && durante.t > 0, `t=${durante.t.toFixed(2)} s`);
  ok(`${nombre}: la música se aparta mientras suena el video`, !(await p.evaluate(() => window.__bono.musica)));
  await p.tap('body').catch(() => {});
  await dormir(300);
  ok(`${nombre}: tocar la pantalla no pausa el video`, !(await p.evaluate(() => document.getElementById('video').paused)));
  await p.screenshot({ path: join(dir, '2-video.png') });
  await p.waitForFunction(() => window.__fin, { timeout: 30000, polling: 50 });
  await dormir(80);

  await irA(p, 0);
  await p.screenshot({ path: join(dir, '3-ultimo-fotograma.png') });
  await irA(p, 150); // sobre dibujado al 50% sobre el original
  await p.screenshot({ path: join(dir, '4-sobre-superpuesto-50.png') });
  await irA(p, 300);
  await p.screenshot({ path: join(dir, '5-sobre-encima.png') });
  if (!reducido) {
    await irA(p, 760);
    await p.screenshot({ path: join(dir, '6-sello-partiendose.png') });
    await irA(p, 1250);
    await p.screenshot({ path: join(dir, '7-solapa-abriendose.png') });
  }
  await irA(p, 1600);
  await p.screenshot({ path: join(dir, '8-solapa-abierta.png') });
  await irA(p, 2200);
  await p.screenshot({ path: join(dir, '9-carta-subiendo.png') });
  // Continúa la secuencia real
  await p.evaluate(() => document.getAnimations().forEach((a) => a.play()));
  await esperarFase(p, 'carta', 10000);
  if (BROMA && token === BROMA.token) {
    // Broma: $0 → "¡Mentiris…!" → valor real
    await dormir(700);
    const cero = await p.evaluate(() => ({ v: document.getElementById('valor').textContent, sello: !document.getElementById('mentiris').hidden }));
    ok(`${nombre}: broma — primero muestra $0`, cero.v === '$0' && !cero.sello, cero.v);
    await p.screenshot({ path: join(dir, '10a-broma-cero.png') });
    await p.waitForFunction(() => !document.getElementById('mentiris').hidden, { timeout: 5000, polling: 50 });
    await dormir(1300);
    const sello = await p.evaluate(() => {
      const m = document.getElementById('mentiris'), r = m.getBoundingClientRect(), c = document.getElementById('carta').getBoundingClientRect();
      return { texto: m.textContent, v: document.getElementById('valor').textContent, dentro: r.left >= c.left && r.right <= c.right };
    });
    ok(`${nombre}: broma — luego "¡Mentiris…!" sobre el $0`, sello.texto === '¡Mentiris...' && sello.v === '$0' && sello.dentro, sello.texto);
    await p.screenshot({ path: join(dir, '10b-broma-mentiris.png') });
    await p.waitForFunction(() => document.getElementById('mentiris').hidden, { timeout: 5000, polling: 50 });
  }
  await dormir(reducido ? 600 : 2600);
  ok(`${nombre}: la música vuelve con la carta`, await p.evaluate(() => window.__bono.musica));
  await p.screenshot({ path: join(dir, '10-carta-final.png') });

  const carta = await p.evaluate(() => {
    const r = document.getElementById('carta').getBoundingClientRect();
    const recortes = [...document.querySelectorAll('.carta-papel > *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible');
    const papel = document.querySelector('.carta-papel');
    return {
      izq: r.left, der: r.right, arriba: r.top, abajo: r.bottom, ancho: r.width, vw: innerWidth, vh: innerHeight,
      desborda: papel.scrollHeight > papel.clientHeight + 1, recortes: recortes.length,
      valor: document.getElementById('valor').textContent, hola: document.getElementById('carta-hola').textContent,
    };
  });
  const proporcion = carta.ancho / carta.vw;
  ok(`${nombre}: carta centrada y ~88% del ancho`, Math.abs(proporcion - 0.88) < 0.02 || carta.ancho >= 429, `${(proporcion * 100).toFixed(1)}%`);
  ok(`${nombre}: carta completa dentro de la pantalla`, carta.arriba >= 0 && carta.abajo <= carta.vh && carta.izq >= 0 && carta.der <= carta.vw, `y ${carta.arriba.toFixed(0)}–${carta.abajo.toFixed(0)} de ${carta.vh}`);
  ok(`${nombre}: sin texto cortado en la carta`, !carta.desborda && carta.recortes === 0);
  ok(`${nombre}: valor final con formato $X.XXX COP`, /^\$\d{1,3}(\.\d{3})+$/.test(carta.valor), carta.valor + ' COP');

  // Ver de nuevo: vuelve al regalo listo, sin descargar otra vez
  await p.tap('#otra-vez');
  await esperarFase(p, 'listo', 3000).catch(() => {});
  await dormir(900);
  const reinicio = await p.evaluate(() => ({ habilitado: !document.getElementById('regalo').disabled, mensaje: document.getElementById('mensaje').textContent }));
  ok(`${nombre}: "Ver de nuevo" vuelve al regalo listo`, (await fase(p)) === 'listo' && reinicio.habilitado && reinicio.mensaje === 'Strobin te trajo algo… toca el regalo');
  await p.screenshot({ path: join(dir, '11-ver-de-nuevo.png') });
  ok(`${nombre}: la música sigue al ver de nuevo`, await p.evaluate(() => window.__bono.musica));
  ok(`${nombre}: "Ver de nuevo" no descarga otra vez`, peticionesVideo === 1, `${peticionesVideo} petición(es) del video`);
  await p.close();
}

try {
  if (corre('links')) await pruebasLinks();
  if (corre('lenta')) await pruebaRedLenta();
  if (corre('fallo')) await pruebasFallo();
  if (corre('flujo')) {
    // La pantalla más pequeña se prueba con el nombre más largo
    await flujoCompleto(360, 640, false, LARGO.token);
    for (const [w, h] of [[390, 844], [430, 932]]) await flujoCompleto(w, h);
  }
  if (corre('reducido')) await flujoCompleto(390, 844, true);
} finally {
  await navegador.close();
  Object.values(servidores).forEach((s) => s.close());
}
const fallas = resultados.filter((r) => r.resultado !== 'OK');
console.log(`\n${resultados.length - fallas.length}/${resultados.length} pruebas OK. Capturas en pruebas/`);
process.exit(fallas.length ? 1 : 0);
