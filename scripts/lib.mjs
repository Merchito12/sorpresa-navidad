// Utilidades compartidas: CSV, tokens y cifrado.
// El navegador (docs/app.js) repite exactamente la misma derivación con Web Crypto.
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
export const sitio = JSON.parse(readFileSync(join(raiz, 'sitio.json'), 'utf8'));

// Prefijos distintos para que la clave y el nombre del archivo no se puedan relacionar.
const PREFIJO_CLAVE = 'ingeslingas/bono/clave/v1:';
const PREFIJO_ARCHIVO = 'ingeslingas/bono/archivo/v1:';
const AAD = Buffer.from('ingeslingas/bono/v1');
const TAM_TEXTO = 256; // todos los archivos miden lo mismo: no se puede adivinar el largo del nombre

const b64url = (buf) => Buffer.from(buf).toString('base64url');
export const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;

export function nuevoToken() {
  return b64url(randomBytes(16)); // 128 bits
}

function sha256(prefijo, tokenBytes) {
  return createHash('sha256').update(Buffer.concat([Buffer.from(prefijo, 'utf8'), tokenBytes])).digest();
}

export function derivar(token) {
  if (!TOKEN_RE.test(token)) throw new Error('Token con formato inválido');
  const bytes = Buffer.from(token, 'base64url');
  if (bytes.length !== 16) throw new Error('Token con longitud inválida');
  return {
    clave: sha256(PREFIJO_CLAVE, bytes),
    archivo: sha256(PREFIJO_ARCHIVO, bytes).toString('hex').slice(0, 32) + '.bin',
  };
}

export function cifrar(token, datos) {
  const { clave, archivo } = derivar(token);
  let texto = Buffer.from(JSON.stringify(datos), 'utf8');
  if (texto.length > TAM_TEXTO) throw new Error('Nombre demasiado largo');
  texto = Buffer.concat([texto, Buffer.alloc(TAM_TEXTO - texto.length, 0x20)]);
  const iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', clave, iv);
  cifrador.setAAD(AAD);
  const cuerpo = Buffer.concat([cifrador.update(texto), cifrador.final(), cifrador.getAuthTag()]);
  return { archivo, contenido: Buffer.concat([iv, cuerpo]) };
}

export function descifrar(token, contenido) {
  try {
    const { clave } = derivar(token);
    const d = createDecipheriv('aes-256-gcm', clave, contenido.subarray(0, 12));
    d.setAAD(AAD);
    d.setAuthTag(contenido.subarray(contenido.length - 16));
    const plano = Buffer.concat([d.update(contenido.subarray(12, contenido.length - 16)), d.final()]);
    return JSON.parse(plano.toString('utf8').trim());
  } catch { return null; }
}

// CSV mínimo con soporte de comillas.
export function leerCsv(ruta) {
  if (!existsSync(ruta)) return [];
  const texto = readFileSync(ruta, 'utf8').replace(/^﻿/, '');
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',' || c === ';') { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some((f) => f.trim() !== '')) filas.push(fila);
      fila = [];
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some((f) => f.trim() !== '')) filas.push(fila);
  if (!filas.length) return [];
  const cab = filas[0].map((h) => h.trim().toLowerCase());
  return filas.slice(1).map((f) => Object.fromEntries(cab.map((h, i) => [h, (f[i] ?? '').trim()])));
}

const celda = (v) => (/[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function escribirCsv(columnas, filas) {
  return [columnas.join(','), ...filas.map((f) => columnas.map((c) => celda(f[c] ?? '')).join(','))].join('\n') + '\n';
}

export const pesos = (v) => '$' + Number(v).toLocaleString('es-CO', { maximumFractionDigits: 0 }).replace(/,/g, '.') + ' COP';

export function leerEmpleados() {
  const filas = leerCsv(join(raiz, 'empleados.csv'));
  if (!filas.length) throw new Error('empleados.csv está vacío o no existe (columnas: nombre,valor y, opcional, broma).');
  const vistos = new Set();
  return filas.map((f, i) => {
    const nombre = (f.nombre ?? '').replace(/\s+/g, ' ').trim();
    const valor = Number(String(f.valor ?? '').replace(/[^\d]/g, ''));
    if (!nombre) throw new Error(`Fila ${i + 2}: falta el nombre.`);
    if (!Number.isSafeInteger(valor) || valor <= 0) throw new Error(`Fila ${i + 2} (${nombre}): el valor no es un número válido.`);
    const clave = nombre.toLocaleLowerCase('es');
    if (vistos.has(clave)) throw new Error(`"${nombre}" aparece dos veces en empleados.csv; usa nombres distintos.`);
    vistos.add(clave);
    // Columna opcional "broma": si dice sí/1/x, la carta muestra $0, luego "¡Mentiris!" y después el valor real.
    const broma = /^(s[ií]|si|1|x|true)$/i.test(String(f.broma ?? '').trim());
    return { nombre, valor, broma };
  });
}
