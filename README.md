# Sorpresa de Navidad · Ingeslingas

Web estática (GitHub Pages, sin backend) que entrega a cada persona del equipo su bono navideño:
un regalo que Strobin trae, un video y una carta personalizada.

## Uso

1. Edita `empleados.csv` (columnas `nombre,valor`, valor en pesos sin puntos).
2. Ejecuta:

   ```bash
   npm run publicar
   ```

   Regenera los datos cifrados, revisa que no se suba nada privado, sube los cambios,
   espera el despliegue, comprueba cada link y muestra la tabla de links.
   Los links también quedan en `links.csv`.

Quien ya tenía link lo conserva. Quien sale de `empleados.csv` deja de tener link válido.

## Privacidad

- `empleados.csv` y `links.csv` nunca se suben (están en `.gitignore`).
- Cada persona tiene un token aleatorio de 128 bits que solo viaja en el `#` del link (el navegador no lo envía al servidor).
- Del token se derivan con SHA-256 y prefijos distintos la clave AES-256-GCM y el nombre del archivo de datos (`docs/d/*.bin`).
  Todos los archivos miden lo mismo, así que tampoco revelan el largo del nombre.
- El navegador descifra con Web Crypto. Sin un token válido solo se ve "Este link no es válido".
- `npm run privacidad` busca nombres, valores y tokens en claro en lo que se sube y en el historial.

## Otros comandos

| Comando | Qué hace |
| --- | --- |
| `npm run generar` | Solo regenera `docs/d/` y `links.csv` |
| `npm run medios` | Reoptimiza `strobin.mp4` y genera `final.webp`, fuentes y vista previa (requiere ffmpeg) |
| `npm run servir` | Sirve `docs/` en http://127.0.0.1:8080 (`-- --lento 120` o `-- --fallar` para simular red) |
| `npm run probar` | Pruebas con Chrome y capturas en `pruebas/` (carpeta privada) |
