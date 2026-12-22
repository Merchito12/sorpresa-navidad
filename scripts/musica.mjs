// Sintetiza la música de fondo: arreglo original tipo caja musical de "Jingle Bells"
// (James Lord Pierpont, 1857, dominio público), con cascabeles, bajo y reverberación.
// Sale en docs/media/musica.m4a y está pensada para sonar en bucle sin cortes.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { raiz } from './lib.mjs';

const SR = 44100;
const BPM = 132;
const BEAT = 60 / BPM;
const COMPASES = 32; // dos vueltas del coro
const DUR = COMPASES * 4 * BEAT;
const COLA = 4; // segundos de reverberación que se envuelven al inicio
const N = Math.ceil((DUR + COLA) * SR);
const L = new Float32Array(N), R = new Float32Array(N);
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Pseudoaleatorio fijo: el archivo sale igual cada vez
let semilla = 12345;
const azar = () => ((semilla = (semilla * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

function sumar(t0, muestras, pan = 0) {
  const i0 = Math.round(t0 * SR);
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < muestras.length && i0 + i < N; i++) { L[i0 + i] += muestras[i] * gl; R[i0 + i] += muestras[i] * gr; }
}

// Caja musical / celesta: parciales con caída exponencial
function cajaMusical(m, t0, vel = 1, pan = 0) {
  const f = hz(m), largo = Math.round(2.2 * SR), s = new Float32Array(largo);
  const parciales = [[1, 1, 1.1], [2, 0.32, 0.5], [3, 0.1, 0.3], [4.17, 0.07, 0.18], [5.4, 0.03, 0.1]];
  for (let i = 0; i < largo; i++) {
    const t = i / SR, ataque = Math.min(1, t / 0.003);
    let v = 0;
    for (const [k, a, tau] of parciales) v += a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * k * t);
    s[i] = v * ataque * 0.16 * vel;
  }
  sumar(t0, s, pan);
}

// Bajo pulsado suave
function bajo(m, t0, vel = 1) {
  const f = hz(m), largo = Math.round(1.0 * SR), s = new Float32Array(largo);
  for (let i = 0; i < largo; i++) {
    const t = i / SR, env = Math.min(1, t / 0.006) * Math.exp(-t / 0.42);
    s[i] = env * (Math.sin(2 * Math.PI * f * t) + 0.28 * Math.sin(4 * Math.PI * f * t) + 0.08 * Math.sin(6 * Math.PI * f * t)) * 0.2 * vel;
  }
  sumar(t0, s, -0.1);
}

// Acordes cortos (tipo piano eléctrico suave)
function acorde(notas, t0, vel = 1) {
  for (const m of notas) {
    const f = hz(m), largo = Math.round(0.7 * SR), s = new Float32Array(largo);
    for (let i = 0; i < largo; i++) {
      const t = i / SR, env = Math.min(1, t / 0.008) * Math.exp(-t / 0.22);
      s[i] = env * (Math.sin(2 * Math.PI * f * t) + 0.12 * Math.sin(6 * Math.PI * f * t)) * 0.055 * vel;
    }
    sumar(t0, s, 0.15);
  }
}

// Cascabeles: ruido agudo + parciales metálicos inarmónicos
function cascabel(t0, vel = 1, pan = 0.35) {
  const largo = Math.round(0.16 * SR), s = new Float32Array(largo);
  const fs = [5200, 6900, 8300, 9700].map((f) => f * (0.97 + azar() * 0.06));
  let previo = 0;
  for (let i = 0; i < largo; i++) {
    const t = i / SR, env = Math.min(1, t / 0.002) * Math.exp(-t / 0.045);
    const ruido = azar() * 2 - 1, agudo = ruido - previo; previo = ruido;
    let metal = 0; for (const f of fs) metal += Math.sin(2 * Math.PI * f * t);
    s[i] = env * (agudo * 0.5 + metal * 0.12) * 0.11 * vel;
  }
  sumar(t0, s, pan);
}

// Partitura: [nota MIDI, tiempos]
const A = [
  [[76, 1], [76, 1], [76, 2]], [[76, 1], [76, 1], [76, 2]], [[76, 1], [79, 1], [72, 1.5], [74, 0.5]], [[76, 4]],
  [[77, 1], [77, 1], [77, 1.5], [77, 0.5]], [[77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5]], [[76, 1], [74, 1], [74, 1], [76, 1]], [[74, 2], [79, 2]],
];
const B = [...A.slice(0, 6), [[79, 1], [79, 1], [77, 1], [74, 1]], [[72, 4]]];
const coro = [...A, ...B];
// Armonía por compás: [bajo, quinta, acorde]
const C = [48, 55, [64, 67, 72]], F = [41, 48, [65, 69, 72]], D7 = [50, 57, [66, 69, 72]], G7 = [43, 50, [65, 71, 74]];
const armonia = [C, C, C, C, F, C, D7, G7, C, C, C, C, F, C, G7, C];
// Segunda voz (una tercera abajo, diatónica) para la segunda vuelta
const tercera = { 79: 76, 77: 74, 76: 72, 74: 71, 72: 69 };

for (let vuelta = 0; vuelta < 2; vuelta++) {
  coro.forEach((compas, c) => {
    const inicio = (vuelta * 16 + c) * 4 * BEAT;
    let t = 0;
    for (const [m, d] of compas) {
      const enTiempo = Number.isInteger(t);
      cajaMusical(m + 12, inicio + t * BEAT, enTiempo ? 1 : 0.85, -0.12);
      if (vuelta === 1) cajaMusical(tercera[m] + 12, inicio + t * BEAT + 0.004, 0.42, 0.35);
      t += d;
    }
    const [raizB, quinta, notas] = armonia[c];
    bajo(raizB, inicio, 1); bajo(quinta, inicio + 2 * BEAT, 0.85);
    acorde(notas, inicio + 1 * BEAT, 0.9); acorde(notas, inicio + 3 * BEAT, 0.8);
    // cascabeles en corcheas, acento en los tiempos
    for (let k = 0; k < 8; k++) cascabel(inicio + k * BEAT / 2, k % 2 ? 0.55 : (vuelta ? 1 : 0.8), k % 2 ? 0.45 : 0.25);
  });
}

// Reverberación de Schroeder
function reverb(x, ajuste) {
  const y = new Float32Array(x.length);
  const combs = [1557, 1617, 1491, 1422].map((d) => ({ d: d + ajuste, buf: new Float32Array(d + ajuste), i: 0 }));
  const alls = [225, 556].map((d) => ({ d, buf: new Float32Array(d), i: 0 }));
  for (let n = 0; n < x.length; n++) {
    let s = 0;
    for (const c of combs) { const o = c.buf[c.i]; c.buf[c.i] = x[n] + o * 0.8; c.i = (c.i + 1) % c.d; s += o; }
    s *= 0.25;
    for (const a of alls) { const o = a.buf[a.i]; const v = s + o * 0.5; a.buf[a.i] = v; a.i = (a.i + 1) % a.d; s = o - v * 0.5; }
    y[n] = s;
  }
  return y;
}
const rL = reverb(L, 0), rR = reverb(R, 23);
const total = Math.round(DUR * SR);
const outL = new Float32Array(total), outR = new Float32Array(total);
for (let i = 0; i < N; i++) {
  const j = i % total; // la cola vuelve al inicio: bucle sin corte
  outL[j] += L[i] * 0.85 + rL[i] * 0.3;
  outR[j] += R[i] * 0.85 + rR[i] * 0.3;
}
let pico = 0;
for (let i = 0; i < total; i++) pico = Math.max(pico, Math.abs(outL[i]), Math.abs(outR[i]));
const g = 0.6 / pico; // pico a -4.4 dBFS

// WAV 16 bits estéreo
const wav = Buffer.alloc(44 + total * 4);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + total * 4, 4); wav.write('WAVE', 8);
wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(total * 4, 40);
for (let i = 0; i < total; i++) {
  wav.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(outL[i] * g * 32767))), 44 + i * 4);
  wav.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(outR[i] * g * 32767))), 46 + i * 4);
}
const tmp = mkdtempSync(join(tmpdir(), 'musica-'));
const wavRuta = join(tmp, 'musica.wav');
writeFileSync(wavRuta, wav);
if (process.argv.includes('--wav')) writeFileSync(join(raiz, 'pruebas', 'musica.wav'), wav);
const salida = join(raiz, 'docs', 'media', 'musica.m4a');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', wavRuta, '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', salida], { stdio: 'inherit' });
rmSync(tmp, { recursive: true, force: true });
console.log(`musica.m4a: ${DUR.toFixed(1)} s, ${(statSync(salida).size / 1024).toFixed(0)} KB`);
