# panel-financiero — reglas para agentes (ahorro de tokens)

Panel de finanzas personales en español, Vite + React, pensado para iPhone.
Identidad: crema/verde/lima. No rediseñar sin que Axcel lo pida.

## Mapa (no explores el repo entero)
- `src/simple/` modo simple (Hoy, Presupuesto, Más…), CSS en `src/simple/simple.css`
- `src/pages/` páginas del modo completo · `src/sync/` sincronización Supabase
- `src/styles.css` CSS legacy (3.903 líneas: nunca lo leas entero, busca con grep y lee rangos)
- `server/verify-*.js` pruebas por área · `server/run-verify.js` corre las 80 suites
- `CLAUDE.md` regla de merge (abajo resumida) · `docs/` guías puntuales

## Cómo trabajar gastando poco
1. Busca primero (`grep -rn`), lee solo los rangos necesarios. Archivo de >300 líneas: nunca entero.
2. No leas: `README.md`, `package-lock.json`, `dist/`, `qa-screenshots/`, `node_modules/`, `data/`.
3. Un tema por PR, archivos mínimos. No toques cálculos, datos, sincronización ni Supabase en tareas de UI.
4. Reusa clases y patrones existentes antes de crear CSS nuevo.
5. Prueba dirigida primero (`node server/verify-<area>.js`); `npm test` completo una sola vez al final, y `npm run build:pages` solo si tocaste build/UI global.
6. Si un comando falla, lee solo las últimas ~40 líneas de salida.
7. Respuesta final corta: qué cambió, archivos, pruebas corridas y resultado. Sin pegar código ni diffs largos.
8. No abras PR en paralelo que toquen el mismo CSS; espera a que el anterior mergee.

## Merge
No mergees hasta que `verify` esté en `success` sobre la cabeza actual del PR
(y `backend` cuando corra). Detalle y porqué en `CLAUDE.md`.
Un PR con migración además necesita la etiqueta `migracion-aprobada`, puesta solo con el sí de Axcel (check `migration-guard`).
