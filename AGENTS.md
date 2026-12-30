# panel-financiero — reglas para agentes (ahorro de tokens)

Panel de finanzas personales en español, Vite + React, pensado para iPhone.
Identidad: crema/verde/lima. No rediseñar sin que Axcel lo pida.

## Mapa (no explores el repo entero)
- `src/simple/` modo simple (Hoy, Presupuesto, Más…), CSS en `src/simple/simple.css`
- `src/pages/` páginas del modo completo · `src/sync/` sincronización Supabase
- `src/styles.css` CSS legacy (3.903 líneas: nunca lo leas entero, busca con grep y lee rangos)
- `server/verify-*.js` pruebas por área · `server/run-verify.js` corre las suites registradas en su lista (y `verify-suites-registradas` vigila que ninguna suite quede fuera de todo runner)
- `CLAUDE.md` regla de merge (abajo resumida) · `docs/` guías puntuales
- Antes de cambiar algo grande lee el documento de su tema: `ARCHITECTURE.md`, `DATABASE.md`, `TESTING.md`, `SECURITY.md`

## Cómo trabajar gastando poco
1. Busca primero (`grep -rn`), lee solo los rangos necesarios. Archivo de >300 líneas: nunca entero.
2. No leas: `README.md`, `package-lock.json`, `dist/`, `qa-screenshots/`, `node_modules/`, `data/`.
3. Un tema por PR, archivos mínimos. No toques cálculos, datos, sincronización ni Supabase en tareas de UI.
4. Reusa clases y patrones existentes antes de crear CSS nuevo.
5. Prueba dirigida primero (`node server/verify-<area>.js`); `npm test` completo una sola vez al final, y `npm run build:pages` solo si tocaste build/UI global.
6. Si un comando falla, lee solo las últimas ~40 líneas de salida.
7. Respuesta final corta: qué cambió, archivos, pruebas corridas y resultado. Sin pegar código ni diffs largos.
8. Una pantalla, un PR a la vez. No abras PR en paralelo que toquen la misma pantalla o el mismo CSS; espera a que el anterior mergee.
   - Antes de empezar, mira qué archivos tocan los PR abiertos: `gh api "repos/{owner}/{repo}/pulls?state=open"` y `gh api repos/{owner}/{repo}/pulls/<n>/files`. Si alguno toca los tuyos, díselo a Axcel antes de editar.
   - Antes de mergear, trae `main` y revisa si cambió lo mismo que tú; si cambió, vuelve a correr la prueba de esa pantalla.
   - Ejemplo (25 dic 2026): el #293 reescribió parte de «Necesita atención» a la hora de publicarse el #291. Salió bien porque una prueba fijaba el resultado.

## Linter y tipos (nivel 5)
- `npm run lint` (ESLint) y `npm run typecheck` (TypeScript sobre el JS) corren en los PR y comparan con main: fallan solo si un archivo tiene **más** problemas de una regla que en main.
- Lo que ya había en main no frena. Si el check marca algo, es tuyo: arréglalo, no lo tapes con un `eslint-disable` ni con `@ts-ignore`.

## Merge
No mergees hasta que `verify` esté en `success` sobre la cabeza actual del PR
(y `backend` cuando corra). Detalle y porqué en `CLAUDE.md`.
Un PR con migración además necesita la etiqueta `migracion-aprobada`, puesta solo con el sí de Axcel (check `migration-guard`).

## Calidad primero (antes que velocidad y que tokens)
Ahorrar tokens nunca justifica bajar el estándar. En conflicto, gana calidad.
1. Verifica antes de afirmar: cada hallazgo se confirma en el código actual
   antes de tocarlo; duplicado no es automáticamente fusionable (compara
   callers y qué resuelve cada nombre).
2. Evidencia, no opinión: UI se mide en móvil (toques ≥44px, contraste,
   sin desborde) y la confirmación final es el iPhone de Axcel; lógica se
   prueba con la suite `verify-<area>` correspondiente.
3. Alcance honesto en el reporte: qué se leyó, qué se probó, qué quedó sin
   verificar. Nunca inflar. Si algo no se pudo correr, se dice.
4. No rompas lo que funciona: sin tocar cálculos/datos/sync/Supabase en
   tareas de UI; sin borrar ni debilitar pruebas; sin aflojar seguridad.
5. Regresión = se corrige en la misma tanda y se re-corre la suite afectada
   antes de entregar.
6. Eficiencia con calidad: grep y rangos en vez de archivos enteros, prueba
   dirigida antes que `npm test`, una tanda coherente por PR, reutilizar
   patrones existentes antes de inventar nuevos.

## Listas de mejoras (25 dic 2026)
- `docs/mejoras-30.md`: 30 mejoras nuevas al flujo, con las bases para escalar y el carril de cada agente.
- `docs/mejoras-existentes-30.md`: 30 arreglos a lo que ya existe, cada uno con evidencia (archivo:línea), cambio exacto, criterios de aceptación y archivos.
- Carriles para no chocar: Codex hace reglas y cálculos (`server/`, `src/clientStore.js`, `src/sync/`, los `.js` de lógica) y no toca `.jsx` ni `.css`; Claude hace pantallas. En «Codex → Claude», la parte de Codex entra primero. Codex abre PRs en borrador y nunca une a main; la unión la hace Claude.
- Un punto por PR, en el orden de la lista de tu carril. Antes de empezar uno, revisa que no haya un PR abierto sobre el mismo archivo.
