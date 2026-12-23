'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const movimientoReducido = matchMedia('(prefers-reduced-motion: reduce)');
  const reducido = () => movimientoReducido.matches;
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));

  const RUTAS = { video: 'media/strobin.mp4', fotograma: 'media/final.webp', strobin: 'media/strobin.webp' };
  const FUENTES = ['400 1em "Nunito"', '800 1em "Nunito"', '700 1em "Dancing Script"', '800 1em "Fraunces"'];
  const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
  // Mismos prefijos que scripts/lib.mjs
  const PREFIJO_CLAVE = 'ingeslingas/bono/clave/v1:';
  const PREFIJO_ARCHIVO = 'ingeslingas/bono/archivo/v1:';
  const AAD = new TextEncoder().encode('ingeslingas/bono/v1');

  const el = {
    portada: $('portada'), regalo: $('regalo'), tapa: $('tapa'), mensaje: $('mensaje'), progreso: $('progreso'),
    focos: $('focos'), aviso: $('aviso'), avisoTitulo: $('aviso-titulo'), avisoTexto: $('aviso-texto'),
    reintentar: $('reintentar'), escenario: $('escenario'), video: $('video'), fotograma: $('fotograma'),
    velo: $('velo'), velo2: $('velo2'), solapa: $('solapa'), sello: $('sello'), manga: $('manga'),
    carta: $('carta'), nombre: $('nombre'), valor: $('valor'), valorLector: $('valor-lector'), mentiris: $('mentiris'),
    strobin: $('carta-strobin'), otraVez: $('otra-vez'), destello: $('destello'),
    nieve: $('nieve'), confeti: $('confeti'), musica: $('musica'), musicaBoton: $('musica-boton'),
  };
  const interior = document.querySelector('.sobre-interior');
  const bolsillo = document.querySelector('.sobre-bolsillo');
  const caraFrente = el.solapa.querySelector('.frente');
  const caraDorso = el.solapa.querySelector('.dorso');
  const selloEntero = el.sello.querySelector('.sello-entero');
  const selloIzq = el.sello.querySelector('.sello-izq');
  const selloDer = el.sello.querySelector('.sello-der');
  const selloBrillo = el.sello.querySelector('.sello-brillo');

  let fase = 'cargando'; // cargando | listo | video | sobre | carta | invalido | error
  const cache = { datos: null, video: null, fotograma: null, strobin: null, fuentes: false };
  window.__bono = { get fase() { return fase; }, get musica() { return musica.sonando; } }; // solo lectura, para pruebas

  // ---------------------------------------------------------------- Nieve
  const nieve = (() => {
    const c = el.nieve, ctx = c.getContext('2d');
    let w = 0, h = 0, dpr = 1, copos = [], ultimo = 0;
    const crear = (enCualquierAltura) => ({
      x: Math.random() * w, y: enCualquierAltura ? Math.random() * h : -10,
      r: 0.8 + Math.random() * 2.6, v: 18 + Math.random() * 42, f: Math.random() * Math.PI * 2,
      a: 0.45 + Math.random() * 0.5, o: 0.4 + Math.random() * 1.2,
    });
    function medir() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      const meta = Math.max(40, Math.min(150, Math.round((w * h) / 6500)));
      while (copos.length < meta) copos.push(crear(true));
      if (copos.length > meta) copos.length = meta;
    }
    function cuadro(t) {
      const dt = Math.min(0.05, (t - (ultimo || t)) / 1000);
      ultimo = t;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const quieto = reducido();
      for (const p of copos) {
        if (!quieto) {
          p.f += dt * p.o;
          p.y += p.v * dt;
          p.x += Math.sin(p.f) * 14 * dt;
          if (p.y > h + 6) Object.assign(p, crear(false), { x: Math.random() * w });
          if (p.x < -6) p.x = w + 6; else if (p.x > w + 6) p.x = -6;
        }
        // con movimiento reducido los copos no caen: solo titilan suavemente
        const alfa = quieto ? p.a * (0.65 + 0.35 * Math.sin(t / 1400 + p.f)) : p.a;
        ctx.globalAlpha = alfa;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      }
      requestAnimationFrame(cuadro);
    }
    addEventListener('resize', medir);
    medir();
    requestAnimationFrame(cuadro);
    return { tenue(si) { c.style.transition = 'opacity .8s ease'; c.style.opacity = si ? '.55' : '1'; } };
  })();

  // ---------------------------------------------------------------- Música
  // Suena desde el inicio si el navegador lo permite; si no, con el primer toque en cualquier parte.
  // Baja durante el video (que tiene su propio sonido) y vuelve con el sobre y la carta.
  const musica = (() => {
    const a = el.musica, VOL = 0.55;
    let quiere = true, bajada = false, desbloqueada = false, fundido = 0;
    a.src = 'media/musica.m4a';
    a.volume = VOL;
    function boton() {
      const suena = !a.paused && !a.muted;
      el.musicaBoton.setAttribute('aria-pressed', String(quiere && (suena || bajada)));
      el.musicaBoton.setAttribute('aria-label', quiere && (suena || bajada) ? 'Silenciar música' : 'Activar música');
    }
    function fundir(meta, ms, alTerminar) {
      cancelAnimationFrame(fundido);
      const desde = a.volume, t0 = performance.now();
      const paso = (t) => {
        const p = Math.min(1, (t - t0) / ms);
        try { a.volume = desde + (meta - desde) * p; } catch { /* iOS no deja cambiar el volumen */ }
        if (p < 1) fundido = requestAnimationFrame(paso); else if (alTerminar) alTerminar();
      };
      fundido = requestAnimationFrame(paso);
    }
    function sonar() {
      if (!quiere || bajada || document.hidden || !a.paused) { boton(); return; }
      a.muted = false;
      const p = a.play();
      if (p && p.then) p.then(() => { desbloqueada = true; boton(); }, boton); else boton();
    }
    a.addEventListener('play', boton);
    a.addEventListener('pause', boton);
    a.addEventListener('volumechange', boton);
    return {
      iniciar: sonar,
      gesto: sonar,
      // Dentro del toque del regalo: baja la música y, si nunca sonó, la deja autorizada para después.
      bajarParaVideo() {
        bajada = true;
        if (!a.paused) fundir(0, 350, () => a.pause());
        else if (!desbloqueada) {
          a.muted = true;
          const p = a.play();
          if (p && p.then) p.then(() => { a.pause(); a.muted = false; desbloqueada = true; }, () => { a.muted = false; });
        }
        boton();
      },
      subir() {
        bajada = false;
        try { a.volume = 0; } catch { /* iOS */ }
        sonar();
        fundir(VOL, 1400);
      },
      alternar() {
        quiere = !quiere;
        if (quiere) { try { a.volume = VOL; } catch { /* iOS */ } sonar(); } else { cancelAnimationFrame(fundido); a.pause(); }
        boton();
      },
      pausarPorOcultar() { if (!a.paused) { a.pause(); return true; } return false; },
      get sonando() { return !a.paused && !a.muted; },
    };
  })();

  // ---------------------------------------------------------------- Guirnalda
  const NFOCOS = 16;
  const COLORES = ['#ff3b4a', '#ffd23f', '#3ddc84', '#4fa8ff'];
  const focos = [];
  (() => {
    const ns = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(ns, 'defs');
    defs.innerHTML = '<filter id="f-halo" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5"/></filter>';
    el.focos.parentNode.insertBefore(defs, el.focos);
    for (let i = 0; i < NFOCOS; i++) {
      const ang = -90 + (i * 360) / NFOCOS;
      const rad = (ang * Math.PI) / 180;
      const x = 150 + 128 * Math.cos(rad), y = 150 + 128 * Math.sin(rad);
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'foco');
      g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${ang + 90 + (i % 2 ? 14 : -14)})`);
      g.style.setProperty('--c', COLORES[i % COLORES.length]);
      g.style.setProperty('--i', i);
      g.innerHTML =
        `<circle class="halo" cx="0" cy="-13" r="13" fill="${COLORES[i % COLORES.length]}" filter="url(#f-halo)"/>` +
        '<rect class="casquillo" x="-4" y="-5" width="8" height="7" rx="1.5"/>' +
        '<path class="vidrio" d="M-5 -5 C -9 -12, -6 -22, 0 -23 C 6 -22, 9 -12, 5 -5 Z"/>';
      el.focos.appendChild(g);
      focos.push(g);
    }
  })();

  // ---------------------------------------------------------------- Progreso
  const PESOS = { datos: 0.03, video: 0.85, fotograma: 0.05, strobin: 0.03, fuentes: 0.04 };
  const avance = { datos: 0, video: 0, fotograma: 0, strobin: 0, fuentes: 0 };
  function progreso(parte, valor) {
    avance[parte] = Math.max(avance[parte], Math.min(1, valor));
    let total = 0;
    for (const k in PESOS) total += PESOS[k] * avance[k];
    const encendidos = Math.min(NFOCOS, Math.floor(total * NFOCOS + 1e-6));
    focos.forEach((f, i) => f.classList.toggle('on', i < encendidos));
    el.progreso.setAttribute('aria-valuenow', String(Math.round(total * 100)));
  }
  function reiniciarProgresoDe(parte) { avance[parte] = 0; progreso(parte, 0); }

  // ---------------------------------------------------------------- Cripto
  function deBase64Url(s) {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - (s.length % 4)) % 4));
    return Uint8Array.from(b, (ch) => ch.charCodeAt(0));
  }
  async function sha256(prefijo, bytes) {
    const p = new TextEncoder().encode(prefijo);
    const todo = new Uint8Array(p.length + bytes.length);
    todo.set(p); todo.set(bytes, p.length);
    return new Uint8Array(await crypto.subtle.digest('SHA-256', todo));
  }
  const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
  const INVALIDO = Object.freeze({ invalido: true });

  async function obtenerDatos(token) {
    const bytes = deBase64Url(token);
    if (bytes.length !== 16) throw INVALIDO;
    if (!window.crypto || !crypto.subtle) throw new Error('Web Crypto no disponible');
    const clave = await sha256(PREFIJO_CLAVE, bytes);
    const archivo = hex(await sha256(PREFIJO_ARCHIVO, bytes)).slice(0, 32) + '.bin';
    const r = await fetch('d/' + archivo, { cache: 'no-cache' });
    if (r.status === 404) throw INVALIDO;
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length < 12 + 16) throw INVALIDO;
    let plano;
    try {
      const k = await crypto.subtle.importKey('raw', clave, 'AES-GCM', false, ['decrypt']);
      plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12), additionalData: AAD }, k, buf.slice(12));
    } catch { throw INVALIDO; }
    let obj;
    try { obj = JSON.parse(new TextDecoder().decode(plano).trim()); } catch { throw INVALIDO; }
    if (!obj || typeof obj.n !== 'string' || !Number.isFinite(obj.v)) throw INVALIDO;
    return { nombre: obj.n, valor: obj.v, broma: obj.b === 1 };
  }

  // ---------------------------------------------------------------- Descargas
  async function conReintentos(fn, intentos = 3) {
    let ultimo;
    for (let i = 0; i < intentos; i++) {
      try { return await fn(i); } catch (e) {
        if (e && e.invalido) throw e;
        ultimo = e;
        if (i < intentos - 1) await espera(700 * (i + 1));
      }
    }
    throw ultimo;
  }

  async function descargarVideo() {
    reiniciarProgresoDe('video');
    const r = await fetch(RUTAS.video, { cache: 'default' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const total = Number(r.headers.get('content-length')) || 0;
    let recibido = 0;
    const partes = [];
    if (r.body && r.body.getReader) {
      const lector = r.body.getReader();
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        partes.push(value);
        recibido += value.length;
        // sin Content-Length el avance se acerca a 1 sin llegar nunca
        progreso('video', total ? (recibido / total) * 0.999 : 1 - Math.exp(-recibido / 2.5e6));
      }
    } else {
      partes.push(await r.arrayBuffer());
    }
    if (total && recibido && recibido < total) throw new Error('Descarga incompleta');
    const blob = new Blob(partes, { type: 'video/mp4' });
    progreso('video', 1);
    return URL.createObjectURL(blob);
  }

  async function descargarImagen(ruta, parte) {
    const r = await fetch(ruta, { cache: 'default' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const url = URL.createObjectURL(await r.blob());
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('Imagen dañada: ' + ruta); }
    progreso(parte, 1);
    return url;
  }

  async function cargarFuentes() {
    if (!document.fonts || !document.fonts.load) { progreso('fuentes', 1); return true; }
    await Promise.all(FUENTES.map((f) => document.fonts.load(f, 'Á$0')));
    if (!FUENTES.every((f) => document.fonts.check(f, 'Á$0'))) throw new Error('Fuentes');
    progreso('fuentes', 1);
    return true;
  }

  function prepararVideo() {
    const v = el.video;
    if (v.dataset.src === cache.video) return Promise.resolve();
    v.dataset.src = cache.video;
    v.muted = false;
    v.src = cache.video;
    v.load();
    // iOS no carga metadatos sin gesto: no bloqueamos más de 2.5 s por esto.
    return new Promise((res) => {
      const fin = () => { v.removeEventListener('loadedmetadata', fin); res(); };
      v.addEventListener('loadedmetadata', fin);
      setTimeout(fin, 2500);
    });
  }

  // ---------------------------------------------------------------- Pantallas
  function leerToken() {
    const t = decodeURIComponent(location.hash.replace(/^#/, '')).trim();
    return TOKEN_RE.test(t) ? t : null;
  }

  function mostrarAviso(titulo, texto, conBoton) {
    el.avisoTitulo.textContent = titulo;
    el.avisoTexto.textContent = texto || '';
    el.reintentar.hidden = !conBoton;
    el.aviso.hidden = false;
    el.portada.querySelector('.centro').style.visibility = 'hidden';
    if (conBoton) el.reintentar.focus({ preventScroll: true });
  }
  function ocultarAviso() {
    el.aviso.hidden = true;
    el.portada.querySelector('.centro').style.visibility = '';
  }
  function mostrarInvalido() {
    fase = 'invalido';
    el.regalo.disabled = true;
    mostrarAviso('Este link no es válido', 'Revisa que lo hayas abierto completo, tal como te llegó.', false);
  }
  function mostrarFallo() {
    fase = 'error';
    el.regalo.disabled = true;
    mostrarAviso('Se enredó el trineo', 'No pudimos traer tu sorpresa. Revisa tu conexión.', true);
  }

  async function cargar() {
    fase = 'cargando';
    ocultarAviso();
    el.portada.classList.remove('lista', 'recien');
    el.regalo.disabled = true;
    el.mensaje.textContent = 'Strobin viene en camino…';

    const token = leerToken();
    if (!token) return mostrarInvalido();

    try {
      if (!cache.datos) cache.datos = await conReintentos(() => obtenerDatos(token));
      progreso('datos', 1);
    } catch (e) {
      return e && e.invalido ? mostrarInvalido() : mostrarFallo();
    }
    rellenarCarta(cache.datos);

    try {
      await Promise.all([
        cache.video || conReintentos(descargarVideo).then((u) => (cache.video = u)),
        cache.fotograma || conReintentos(() => descargarImagen(RUTAS.fotograma, 'fotograma')).then((u) => (cache.fotograma = u)),
        cache.strobin || conReintentos(() => descargarImagen(RUTAS.strobin, 'strobin')).then((u) => (cache.strobin = u)),
        cache.fuentes || conReintentos(cargarFuentes).then(() => (cache.fuentes = true)),
      ]);
    } catch {
      return mostrarFallo();
    }
    el.fotograma.src = cache.fotograma;
    el.strobin.src = cache.strobin;
    await prepararVideo();
    for (const k in avance) progreso(k, 1);
    await espera(reducido() ? 150 : 450);
    listo(true);
  }

  function listo(recien) {
    fase = 'listo';
    el.portada.classList.add('lista');
    if (recien) {
      el.portada.classList.add('recien');
      setTimeout(() => el.portada.classList.remove('recien'), 1300);
    }
    el.mensaje.textContent = 'Strobin te trajo algo… toca el regalo';
    el.regalo.disabled = false;
  }

  // ---------------------------------------------------------------- Carta
  const formatoPesos = (n) => '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  function rellenarCarta({ nombre, valor }) {
    el.nombre.textContent = nombre;
    el.valor.textContent = formatoPesos(0);
    el.valorLector.textContent = formatoPesos(valor) + ' COP';
  }

  // Espera que se detiene si la pestaña se oculta (requestAnimationFrame no corre en segundo plano)
  // y que se corta si la persona sale de la carta.
  let vueltaCarta = 0;
  function esperarEnCarta(ms) {
    const vuelta = vueltaCarta;
    return new Promise((listo) => {
      let t = 0, previo = 0;
      const paso = (ahora) => {
        if (fase !== 'carta' || vuelta !== vueltaCarta) return listo(false);
        t += previo ? Math.min(50, ahora - previo) : 0;
        previo = ahora;
        if (t >= ms) return listo(true);
        requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    });
  }

  // Broma: primero $0, luego "¡Mentiris…!" y después el valor real.
  async function bromaValor() {
    const cifras = [el.valor, el.carta.querySelector('.carta-valor .moneda')];
    const sello = el.mentiris;
    const base = 'translate(-50%, -50%) rotate(-7deg)';
    if (!(await esperarEnCarta(1400))) return false;
    if (!reducido()) {
      cifras.forEach((c) => animar(c, [
        { transform: 'rotate(0)' }, { transform: 'rotate(-9deg)' }, { transform: 'rotate(8deg)' },
        { transform: 'rotate(-6deg)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(0)' },
      ], { duration: 520, easing: 'ease-in-out', fill: 'none' }));
      if (!(await esperarEnCarta(520))) return false;
    }
    cifras.forEach((c) => animar(c, [{ opacity: 1 }, { opacity: 0.12 }], { duration: 220, easing: 'ease-out' }));
    sello.hidden = false;
    sello.classList.add('puntos');
    if (reducido()) animar(sello, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    else animar(sello, [
      { transform: base + ' scale(.2)', opacity: 0 },
      { transform: base + ' scale(1.18)', opacity: 1, offset: 0.6 },
      { transform: base + ' scale(1)', opacity: 1 },
    ], { duration: 460, easing: 'cubic-bezier(.3,1.4,.5,1)' });
    if (!(await esperarEnCarta(1900))) return false;
    animar(sello, reducido() ? [{ opacity: 1 }, { opacity: 0 }]
      : [{ transform: base + ' scale(1)', opacity: 1 }, { transform: base + ' scale(1.35)', opacity: 0 }],
    { duration: 300, easing: 'ease-in' });
    cifras.forEach((c) => animar(c, [{ opacity: 0.12 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }));
    if (!(await esperarEnCarta(300))) return false;
    sello.hidden = true;
    sello.classList.remove('puntos');
    return true;
  }

  function contarValor() {
    const meta = cache.datos.valor;
    if (reducido()) { el.valor.textContent = formatoPesos(meta); return; }
    const dur = 1700;
    let t = 0, previo = 0;
    const paso = (ahora) => {
      t += previo ? Math.min(50, ahora - previo) : 0;
      previo = ahora;
      const p = Math.min(1, t / dur);
      const e = 1 - Math.pow(1 - p, 3);
      el.valor.textContent = formatoPesos(p < 1 ? Math.round((meta * e) / 1000) * 1000 : meta);
      if (p < 1 && fase === 'carta') requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }

  // ---------------------------------------------------------------- Confeti
  const confeti = (() => {
    const c = el.confeti, ctx = c.getContext('2d');
    let piezas = [], activo = false, previo = 0;
    const colores = ['#c8102e', '#f6c343', '#2f9a5e', '#ffd860', '#e3263e', '#1f7a4d', '#fff3c4'];
    function lanzar(rect) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = innerWidth * dpr; c.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height * 0.32;
      piezas = Array.from({ length: 150 }, (_, i) => {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
        const v = 260 + Math.random() * 420;
        return {
          x: cx + (Math.random() - 0.5) * rect.width * 0.5, y: cy,
          vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 6 + Math.random() * 6, h: 3 + Math.random() * 4,
          r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, c: colores[i % colores.length], vida: 0,
        };
      });
      if (!activo) { activo = true; previo = 0; requestAnimationFrame(cuadro); }
    }
    function cuadro(t) {
      const dt = previo ? Math.min(0.05, (t - previo) / 1000) : 0;
      previo = t;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      let vivas = 0;
      for (const p of piezas) {
        p.vida += dt;
        p.vy += 900 * dt; p.vx *= 1 - 1.6 * dt; p.vy *= 1 - 0.9 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
        const alfa = Math.max(0, 1 - Math.max(0, p.vida - 2.2) / 0.8);
        if (alfa <= 0 || p.y > innerHeight + 20) continue;
        vivas++;
        ctx.save(); ctx.globalAlpha = alfa; ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.scale(1, Math.cos(p.r * 1.7)); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (vivas) requestAnimationFrame(cuadro); else { activo = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
    }
    return { lanzar, parar() { piezas = []; } };
  })();

  // ---------------------------------------------------------------- Abrir el regalo
  const animaciones = new Set();
  function animar(nodo, cuadros, opciones) {
    const a = nodo.animate(cuadros, { fill: 'both', ...opciones });
    animaciones.add(a);
    return a;
  }

  function reanudarVideo() {
    const v = el.video;
    const p = v.play();
    if (p && p.catch) p.catch(() => { v.muted = true; v.play().catch(() => {}); });
  }

  function abrir() {
    if (fase !== 'listo') return;
    fase = 'video';
    const v = el.video;
    // play() directamente dentro del toque, con sonido; si lo bloquean, en silencio.
    v.muted = false;
    v.volume = 1;
    let p;
    try { p = v.play(); } catch (e) { p = Promise.reject(e); }
    if (p && p.catch) {
      // NotAllowedError: el navegador no deja sonar el audio; se intenta sin sonido.
      p.catch(() => { if (fase === 'video') { v.muted = true; v.play().catch(() => {}); } });
    }

    musica.bajarParaVideo();
    el.musicaBoton.classList.add('oculto');
    el.regalo.disabled = true;
    el.escenario.classList.add('activo');
    nieve.tenue(true);

    if (reducido()) {
      animar(el.destello, [{ opacity: 0 }, { opacity: 0.85, offset: 0.4 }, { opacity: 0 }], { duration: 500, easing: 'ease-in-out', fill: 'none' });
      animar(el.portada, [{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out' });
    } else {
      animar(el.tapa, [
        { transform: 'translate(0, 0) rotate(0deg)' },
        { transform: 'translate(-18%, -160%) rotate(-28deg)', offset: 0.45 },
        { transform: 'translate(-40%, -420%) rotate(-70deg)' },
      ], { duration: 420, easing: 'cubic-bezier(.2,.7,.3,1)' });
      animar(el.destello, [
        { opacity: 0 }, { opacity: 1, offset: 0.36 }, { opacity: 1, offset: 0.44 }, { opacity: 0 },
      ], { duration: 500, easing: 'ease-out', fill: 'none' });
      animar(el.portada, [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 200 });
    }
    setTimeout(() => { if (fase === 'video') el.portada.hidden = true; }, 240);
  }

  // Se reanuda si algo lo pausa (no hay pausa al tocar) y continúa al volver a la app.
  let pausadoPorOcultar = false;
  let musicaPausada = false;
  let pausadas = [];
  el.video.addEventListener('pause', () => {
    if (fase === 'video' && !el.video.ended && !document.hidden && !pausadoPorOcultar) reanudarVideo();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      musicaPausada = musica.pausarPorOcultar();
      if (fase === 'video' && !el.video.ended) { pausadoPorOcultar = true; el.video.pause(); }
      pausadas = document.getAnimations().filter((a) => a.playState === 'running');
      pausadas.forEach((a) => a.pause());
    } else {
      pausadas.forEach((a) => { try { a.play(); } catch { /* animación ya cancelada */ } });
      pausadas = [];
      if (musicaPausada) { musicaPausada = false; musica.iniciar(); }
      if (pausadoPorOcultar) {
        pausadoPorOcultar = false;
        if (fase === 'video' && !el.video.ended) reanudarVideo();
      }
    }
  });
  el.video.addEventListener('ended', () => { if (fase === 'video') secuenciaSobre(); });
  // El último fotograma queda debajo del video, pero solo una vez que el video ya se ve.
  el.video.addEventListener('playing', () => el.fotograma.classList.add('visible'));
  el.video.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------------------------------------------------------------- Del video a la carta
  async function secuenciaSobre() {
    fase = 'sobre';
    musica.subir();
    el.musicaBoton.classList.remove('oculto');
    const W = el.escenario.offsetWidth, H = el.escenario.offsetHeight;
    // Geometría del sobre en píxeles del escenario (fotograma de 720x1280)
    const fx = (x) => (x / 720) * W, fy = (y) => (y / 1280) * H;
    const sobreIzq = fx(77), sobreDer = fx(641), sobreAlto = fy(516.5);
    const anchoSobre = sobreDer - sobreIzq, centroX = (sobreIzq + sobreDer) / 2;
    const pendienteBoca = (650 - 517) / (360 - 77); // borde en V de la boca del sobre

    // Zona visible del escenario (se recorta centrado)
    const visArriba = Math.max(0, (H - innerHeight) / 2);

    el.carta.classList.add('visible');
    const Wc = el.carta.offsetWidth, Hc = el.carta.offsetHeight;
    let s0 = (0.5 * anchoSobre) / Wc;
    // al terminar de subir, la carta queda completa por encima de la boca y dentro de la pantalla
    const fondoSalida = (s) => fy(650) - ((s * Wc) / 2 / (W / 720)) * pendienteBoca * (H / 1280) - fy(5);
    s0 = Math.min(s0, (fondoSalida(s0) - visArriba - fy(14)) / Hc);
    const x0 = centroX - (Wc * s0) / 2;
    const yIni = fy(662);
    const yFin = fondoSalida(s0) - Hc * s0;
    const xF = W / 2 - Wc / 2, yF = H / 2 - Hc / 2;
    const tr = (x, y, s) => `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${s.toFixed(4)})`;
    const persp = `perspective(${Math.round(W * 1.8)}px)`;

    const partes = [interior, bolsillo, el.solapa, el.sello];

    if (reducido()) {
      [interior, bolsillo, el.solapa].forEach((p) => animar(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 }));
      animar(el.sello, [{ opacity: 0 }, { opacity: 1, offset: 1 / 3 }, { opacity: 0 }], { duration: 900 });
      animar(caraFrente, [{ opacity: 1 }, { opacity: 0 }], { delay: 900, duration: 700 });
      animar(el.velo, [{ opacity: 0 }, { opacity: 1 }], { delay: 1600, duration: 1000 });
      await espera(0);
      el.manga.classList.add('al-frente');
      el.carta.classList.add('final');
      const ap = animar(el.carta, [{ opacity: 0 }, { opacity: 1 }], { delay: 2600, duration: 800 });
      animar(el.velo2, [{ opacity: 0 }, { opacity: 1 }], { delay: 2600, duration: 800 });
      await ap.finished.catch(() => {});
    } else {
      // 0 – 0.3 s: el sobre dibujado aparece justo encima del original
      partes.forEach((p) => animar(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'linear' }));
      // 0.3 – 0.9 s: el sello brilla, vibra y se parte en dos
      animar(selloBrillo, [
        { opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)', offset: 0.55 }, { opacity: 0, transform: 'scale(1.35)' },
      ], { delay: 300, duration: 650, easing: 'ease-out' });
      animar(el.sello, [
        { transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-5deg) scale(1.04)' }, { transform: 'rotate(5deg) scale(1.06)' },
        { transform: 'rotate(-4deg) scale(1.06)' }, { transform: 'rotate(3deg) scale(1.05)' }, { transform: 'rotate(0) scale(1.05)' },
      ], { delay: 420, duration: 320, easing: 'linear' });
      // El sello entero se cambia por sus dos mitades justo al partirse (así no se ve la costura antes)
      animar(selloEntero, [{ opacity: 1 }, { opacity: 0 }], { delay: 740, duration: 1 });
      const partir = { delay: 740, duration: 360, easing: 'cubic-bezier(.3,0,.8,.6)', fill: 'forwards' };
      animar(selloIzq, [
        { transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: 'translate(-12%, 3%) rotate(-12deg)', opacity: 1, offset: 0.3 },
        { transform: 'translate(-30%, 75%) rotate(-40deg)', opacity: 0 },
      ], partir);
      animar(selloDer, [
        { transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: 'translate(12%, 2%) rotate(12deg)', opacity: 1, offset: 0.3 },
        { transform: 'translate(32%, 70%) rotate(38deg)', opacity: 0 },
      ], partir);
      // 0.9 – 1.6 s: la solapa se abre hacia arriba en 3D; el cuerpo no se mueve
      const abrirSolapa = { delay: 900, duration: 700, easing: 'cubic-bezier(.5,0,.35,1)' };
      animar(el.solapa, [
        { transform: `${persp} rotateX(0deg)`, zIndex: 14 },
        { transform: `${persp} rotateX(90deg)`, zIndex: 14, offset: 0.5 },
        { transform: `${persp} rotateX(90deg)`, zIndex: 11, offset: 0.5001 },
        { transform: `${persp} rotateX(180deg)`, zIndex: 11 },
      ], abrirSolapa);
      animar(caraFrente, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5001 }, { opacity: 0 }], abrirSolapa);
      animar(caraDorso, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.5001 }, { opacity: 1 }], abrirSolapa);
      // La carta solo existe cuando el sobre dibujado ya tapa al original
      animar(el.carta, [{ opacity: 0 }, { opacity: 1 }], { delay: 300, duration: 1 });
      // 1.6 – 2.6 s: la carta sube desde dentro, detrás de la cara frontal; el fondo se desenfoca
      const subir = animar(el.carta, [{ transform: tr(x0, yIni, s0) }, { transform: tr(x0, yFin, s0) }],
        { delay: 1600, duration: 1000, easing: 'cubic-bezier(.4,0,.25,1)' });
      animar(el.velo, [{ opacity: 0 }, { opacity: 1 }], { delay: 1600, duration: 1000, easing: 'ease-in-out' });
      await subir.finished.catch(() => {});
      if (fase !== 'sobre') return;
      // 2.6 – 3.4 s: la carta pasa al frente y crece hasta ~88% del ancho visible
      el.manga.classList.add('al-frente');
      const crecer = animar(el.carta, [{ transform: tr(x0, yFin, s0) }, { transform: tr(xF, yF, 1) }],
        { duration: 800, easing: 'cubic-bezier(.2,.75,.25,1)' });
      animar(el.velo2, [{ opacity: 0 }, { opacity: 1 }], { duration: 800, easing: 'ease-out' });
      await crecer.finished.catch(() => {});
      if (fase !== 'sobre') return;
      el.carta.classList.add('final');
      crecer.cancel(); subir.cancel();
    }
    if (fase !== 'sobre') return;
    fase = 'carta';
    vueltaCarta++;
    el.carta.focus({ preventScroll: true });
    if (cache.datos.broma && !(await bromaValor())) return;
    contarValor();
    if (!reducido()) confeti.lanzar(el.carta.getBoundingClientRect());
  }

  // ---------------------------------------------------------------- Ver de nuevo
  function verDeNuevo() {
    fase = 'reinicio';
    animaciones.forEach((a) => a.cancel());
    animaciones.clear();
    confeti.parar();
    el.carta.classList.remove('final', 'visible');
    el.manga.classList.remove('al-frente');
    el.valor.textContent = formatoPesos(0);
    el.mentiris.hidden = true;
    el.mentiris.classList.remove('puntos');
    const v = el.video;
    v.pause();
    try { v.currentTime = 0; } catch { /* sin datos todavía */ }
    el.escenario.classList.remove('activo');
    el.fotograma.classList.remove('visible');
    el.portada.hidden = false;
    nieve.tenue(false);
    animar(el.portada, [{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-out', fill: 'none' });
    listo(true);
    el.regalo.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- Inicio
  el.musicaBoton.addEventListener('click', (e) => { e.stopPropagation(); musica.alternar(); });
  // El primer toque en cualquier parte enciende la música (salvo el toque al regalo, que la deja para después del video)
  const primerGesto = (e) => {
    if (e.target.closest && (e.target.closest('#musica-boton') || (e.target.closest('#regalo') && fase === 'listo'))) return;
    if (fase !== 'video') musica.gesto();
  };
  document.addEventListener('pointerdown', primerGesto, true);
  document.addEventListener('keydown', primerGesto, true);
  el.regalo.addEventListener('click', abrir);
  el.otraVez.addEventListener('click', verDeNuevo);
  el.reintentar.addEventListener('click', () => cargar());
  addEventListener('hashchange', () => location.reload());
  musica.iniciar();
  cargar();
})();
