# Pruebas del panel financiero

- **Actualizado:** 25 dic 2026, sobre `main` `3fa3daa`.
- **Regla de merge:** no se une un PR hasta que `verify` esté en verde sobre su cabeza actual, y `backend` cuando corre (detalle y porqué en `CLAUDE.md`).
- **Nunca** se salta, desactiva o aísla una prueba para poner el verde. Subir un techo de rendimiento cuenta igual.

## 1. Qué corre y dónde

| Capa | Comando | Qué cubre | Dónde corre |
|---|---|---|---|
| Lógica y reglas | `npm test` | 152 suites de `server/verify-*.js`: cálculos, validación, guardado, unión, importar, rutas, CSS clave | `verify`, en cada PR y cada push a `main` |
| Almacén del navegador | `npm run test:client` | `verify-client.js` y la importación en el navegador | `verify` |
| Build | `npm run build:pages` | Que la app compila para Pages | `verify` |
| Navegador | `bash .github/scripts/browser-verify.sh` | Unas 90 suites con Playwright en escritorio y móvil (390 px) contra la build de Pages | `verify` |
| Teléfono | `MOBILE_STRICT=1 node server/verify-mobile-audit-browser.mjs` | Toques, contraste y desborde en tamaño iPhone | `verify` |
| Rendimiento | `npm run test:perf` | Abrir Hoy, guardar en un mes de 360 movimientos, layout al recorrer. Techos fijos en el encabezado de `server/verify-perf-browser.mjs` | `verify` |
| Base de datos | `.github/workflows/backend-check.yml` | Aplica las 13 migraciones a un PostgreSQL 17 desechable y corre `supabase/verify_*.sql`: RLS con dos usuarios inventados, concurrencia, retención, validación | `backend`, en cada PR |
| Migraciones | `node server/migration-guard.js` | Que un PR con migración tenga la etiqueta `migracion-aprobada` y no edite una ya aplicada | `migration-guard` |

Ninguna prueba usa datos reales: las semillas son inventadas (`server/initial.js`, `server/seed-data.json`).

## 2. Correr en local

```sh
npm ci
npm test                       # todas las suites de lógica (~40 s)
node server/run-verify.js mes  # solo las que tengan «mes» en el nombre
node server/verify-<area>.js   # una sola
```

Pruebas de navegador (Playwright no viene en `package.json`):

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.52.0
npx playwright install chromium
npm run build:pages
VITE_BASE=/panel-financiero/ npx vite preview --host 127.0.0.1 --port 4173 &
node server/verify-<area>-browser.mjs
```

## 3. Agregar una prueba

1. **Lógica:** crea `server/verify-<area>.js` con `node:assert/strict`, que imprima `ok …` por bloque y termine en `PASS <area>`. Agrégala con **una línea** a `SUITES` en `server/run-verify.js`.
2. **Navegador:** crea `server/verify-<area>-browser.mjs` (importa `./browserFailureAnnotation.mjs` primero) y agrégala con una línea a `.github/scripts/browser-verify.sh`.
3. **Base de datos:** crea `supabase/verify_<area>.sql` y agrégalo a `backend-check.yml`.
4. Un arreglo trae una prueba que falla antes y pasa después.

## 4. Qué no cubren las pruebas

- El iPhone real de Axcel: la confirmación final de un cambio visual es en su teléfono.
- El Supabase real: las pruebas SQL corren en una base desechable, nunca en el proyecto alojado.
- Restaurar con un respaldo real: es un paso de Axcel con `node server/ensayo-restauracion.js` (ver [`docs/RESTAURAR.md`](docs/RESTAURAR.md)).
