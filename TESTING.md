# Pruebas del panel financiero

- **Actualizado:** 25 dic 2026, sobre `main` `0d2337d`.
- **Regla de merge:** no se une un PR hasta que `verify` esté en verde sobre su cabeza actual, y `backend` cuando corre (detalle, porqué y cómo unir por tandas en `CLAUDE.md`).
- **Cómo está armado `verify`:** desde #304 es un check que junta dos trabajos: `logic` (lógica y almacén del navegador) y `browser (shard 0–3)` (las pruebas de navegador repartidas en 4). Sale en verde solo si los dos salen en verde.
- **Varias a la vez:** cada shard corre 3 suites de navegador en paralelo (`BROWSER_JOBS` en `ui-check.yml`, corredor en `.github/scripts/browser-pool.mjs`). Las que miden milisegundos, cuadros o la velocidad de un gesto están en `exclusive` de `.github/scripts/browser-shard-costs.json` y corren solas. En local va de una en una salvo que pongas `BROWSER_JOBS=3`.
- **En `main`, tras varias fusiones seguidas:** corre un `verify` y espera otro, el del último commit. Los intermedios que aún no habían empezado se cancelan. Por eso las dos pruebas condicionales (actualización sin conexión y orden de guardado) corren siempre en `main`: comparar con el commit anterior dejaría fuera los cambios de uno cancelado.
- **Nunca** se salta, desactiva o aísla una prueba para poner el verde. Subir un techo de rendimiento cuenta igual.

## 1. Qué corre y dónde

| Capa | Comando | Qué cubre | Dónde corre |
|---|---|---|---|
| Lógica y reglas | `npm test` | 154 suites de `server/verify-*.js`: cálculos, validación, guardado, unión, importar, rutas, CSS clave | `logic` (dentro de `verify`), en cada PR y cada push a `main` |
| Linter y tipos | `npm run calidad` (o `npm run lint`, `npm run typecheck`) | ESLint y TypeScript sobre el JS, comparados con main: falla si un archivo tiene más problemas de una regla que en main | `logic`, solo en PRs |
| Almacén del navegador | `npm run test:client` | `verify-client.js` y la importación en el navegador | `logic` |
| Build | `npm run build:pages` | Que la app compila para Pages | Cada shard de `browser`, antes de sus pruebas |
| Navegador | `bash .github/scripts/browser-verify.sh` | 127 suites con Playwright en escritorio y móvil (390 px) contra la build de Pages | `browser (shard 0–3)`: cada línea de `browser-verify.sh` cae en un shard |
| Teléfono | `MOBILE_STRICT=1 node server/verify-mobile-audit-browser.mjs` | Toques, contraste y desborde en tamaño iPhone | `browser (shard 0)` |
| Safari (WebKit) | `node server/iphone-webkit-audit.mjs` | Cada pantalla con el motor de Safari en los anchos de iPhone de 320 a 440 px (375, 390, 393, 402, 430, 440; oscuro a 390): desborde, texto cortado, toques de menos de 44 px, zoom en campos, errores, la barra de abajo al cambiar de pestaña y la hoja de Gasto rápido. No bloquea la unión | Cada PR a main: workflow `iphone-webkit-pr.yml` (check «Safari (iPhone)»), que sale en rojo solo con lo grave (`IPHONE_STRICT=graves`): desborde, texto cortado, zoom, errores de verdad, toques de menos de 44 px del modo simple de 375 a 440 px. No es parte de `verify`. También `iphone-webkit.yml` en ramas `claude/iphone-*` y a mano. Capturas en el artefacto y en el log (tar en base64) |
| Safari (WebKit), Hoy | `QA_ENGINE=webkit QA_HOY_QUIETA_ONLY=1 node server/verify-sync-browser.mjs` y `QA_ENGINE=webkit UPDATE_FORCE=1 bash .github/scripts/verify-update-upgrade.sh` | Con el motor de Safari: Hoy no se mueve al sincronizar y una publicación nueva no la recarga de más. Solo informa | Job `hoy` de `iphone-webkit.yml`, en los PR que tocan Hoy, la actualización o el respaldo |
| Rendimiento | `npm run test:perf` | Abrir Hoy, guardar en un mes de 360 movimientos, layout al recorrer. Techos fijos en el encabezado de `server/verify-perf-browser.mjs` | Un shard de `browser` |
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
2. **Navegador:** crea `server/verify-<area>-browser.mjs` (importa `./browserFailureAnnotation.mjs` primero) y agrégala con una línea `suite node server/verify-<area>-browser.mjs` a `.github/scripts/browser-verify.sh`; el reparto entre shards es automático. Si la suite mide tiempo real, añádela también a `exclusive` en `.github/scripts/browser-shard-costs.json`: junto a otro navegador la medición no vale.
3. **Base de datos:** crea `supabase/verify_<area>.sql` y agrégalo a `backend-check.yml`.
4. Un arreglo trae una prueba que falla antes y pasa después.

## 4. Qué no cubren las pruebas

- El iPhone real de Axcel: la confirmación final de un cambio visual es en su teléfono.
- El Supabase real: las pruebas SQL corren en una base desechable, nunca en el proyecto alojado.
- Restaurar con un respaldo real: es un paso de Axcel con `node server/ensayo-restauracion.js` (ver [`docs/RESTAURAR.md`](docs/RESTAURAR.md)).

### Preflight de revisión local

Antes de abrir/pushear un PR, con un candidato limpio: `npm run review:preflight -- --base origin/main`. Informa SHA, árbol, alcance UI/backend/CI/migraciones sin exponer el contenido de posibles credenciales; bloquea diff inválido y rutas privadas. Luego ejecuta las pruebas dirigidas, calidad, lógica, cliente y build sobre el mismo árbol, más navegador/backend según el alcance. No sustituye los checks de GitHub ni autoriza migraciones o publicación.
