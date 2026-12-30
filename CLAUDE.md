# Reglas de este repo para Claude

## Antes de mergear: espera el verde de `verify`

**No mergees un PR hasta que el check `verify` («PR quality check») esté en `success`
sobre la cabeza actual del PR.** Vale para cualquier PR, incluso uno que solo toque
`docs/`. Lo pidió Axcel el 18 dic 2026.

Por qué es fácil saltárselo sin querer, que es lo que hace falta saber:

1. **`verify` no es un check requerido.** GitHub devuelve `mergeable_state: clean`
   con `verify` sin correr, y la API acepta el merge igual. Que el PR se deje mergear
   no dice nada sobre si las pruebas pasaron.
2. **`verify` corre en el PR y también en cada `push` a `main`**
   (`.github/workflows/ui-check.yml`). Si mergeas con el run del PR a medias, ese
   run queda abandonado, pero el push a `main` vuelve a correr la suite y deja
   veredicto sobre el commit que quedó. En `main` hay como mucho un `verify`
   corriendo y otro esperando: el que corre termina, y si entra otra fusión el que
   espera se cancela y lo sustituye el del commit más nuevo. GitHub Pages (`pages.yml`) no publica en
   el push: espera a que ese `verify` de `main` termine en `success`. Si falla, o
   si se cancela el del último commit, el workflow de Pages queda en rojo y el
   sitio anterior sigue publicado. Si se cancela el de un commit ya superado,
   Pages lo omite sin error. Una publicación manual (`workflow_dispatch`) corre la misma suite
   antes de subir el artefacto.
3. Pasó de verdad en el PR #152: se mergeó con `verify` en `in_progress` y el run se
   quedó ahí para siempre. La suite se corrió a mano en el contenedor, no en CI.
   Con el push a `main` eso ya no deja a `main` sin veredicto: puede faltarle a un
   commit intermedio de una tanda, pero no al último.

Si CI tarda, termina el turno y espera el evento; no sondees. Si `verify` sale rojo,
busca la causa raíz antes de decir nada: nunca saltes, desactives ni aísles una prueba
para poner el verde. Subir un techo de rendimiento para que pase cuenta como lo mismo.

`backend` («Backend integrity») sigue las mismas reglas cuando corre.

## Varios PR a la vez: fusionar por tandas

Axcel trabaja rápido y fusiona muchos PR seguidos. Lo pidió el 25 dic 2026. El
ritmo lo pone Axcel: no le pidas que deje de fusionar ni que espere a que se publique.

1. **Un sí puede cubrir varios PR, y puede ser por adelantado.** «Fusiona el 307,
   el 308 y el 310 cuando estén en verde» vale para esos tres, sin volver a
   preguntar. No vale para un PR que no nombró, ni si después de su sí el PR
   cambió de alcance.
2. **La tanda no afloja el verde.** Cada PR necesita su `verify` en `success` sobre
   su cabeza actual. El que siga corriendo o salga rojo se queda fuera y no frena
   a los demás.
3. **Antes de cada fusión, mira qué entró en `main` desde que se probó el PR.** Si
   hay conflicto o cambió algún archivo que el PR también toca, trae `main` a la
   rama y espera el `verify` nuevo. Si no, basta el verde que ya tiene.
4. **Fusiona seguidos los que estén listos.** Pages solo publica si, al terminar
   `verify` en `main`, ese commit sigue siendo el último. Una fusión mientras corre
   hace que se salte la publicación anterior (el run sale en `success`, pero el paso
   `actions/deploy-pages` queda en `skipped`). No se pierde nada: esos cambios
   salen con la siguiente publicación. El gate omite antes del build los SHA
   ya superados y vuelve a leer main inmediatamente antes del deploy, también
   para publicación manual (que solo admite main). Los checks de cada PR y del
   main vigente no se acortan. La concurrencia de Pages se serializa con
   `queue: max`: una verificación vieja que llega tarde no sustituye una
   publicación nueva que ya espera (GitHub Actions, [control de concurrencia](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)).
5. **«Fusionado» no es «publicado».** Di «publicado» solo cuando ese paso haya
   corrido en `success` para un commit que contenga el PR. Avisa una vez por tanda,
   no una por PR.
6. **Si `verify` sale rojo en `main`, para la tanda.** Pages no publica y el sitio
   se queda como estaba. Ese `verify` puede cubrir varias fusiones seguidas: mira
   todas las que entraron desde el último `verify` verde de `main`. Busca qué PR,
   o qué combinación, lo rompió y arréglalo antes de fusionar otro. Si el
   `verify` del último commit salió cancelado, vuelve a correrlo: nadie más lo
   prueba.
7. **Un PR con migración va solo**, nunca en una tanda: necesita su propio sí y su
   etiqueta (abajo).

## Rendimiento

`server/verify-perf-browser.mjs` corre dentro de `verify`. Mide, contra la build de
Pages, la apertura de Hoy, el guardado de un monto en un mes de 360 movimientos y
los objetos de layout al abrir y al recorrer ese mes. Los techos son fijos y están
en el encabezado del archivo, junto a lo medido en `main`.

Hace falta la preview, igual que el resto de las pruebas de navegador:

```sh
npm run build:pages
VITE_BASE=/panel-financiero/ npx vite preview --host 127.0.0.1 --port 4173
npm run test:perf
```

En local, Playwright no viene en `package.json`: `npm install --no-save --package-lock=false --ignore-scripts playwright@1.52.0`.
Si `CHROME_BIN` no está definido, el script usa el Chromium de Playwright.

## Migraciones: etiqueta `migracion-aprobada`

El proyecto de Supabase está ligado a GitHub: **cada migración que llega a `main`
se aplica sola a la base real**. El check `migration-guard`
(`.github/workflows/migration-guard.yml`, reglas en `server/migration-guard.js`)
falla en todo PR que traiga algo en `supabase/migrations/` hasta que tenga la
etiqueta `migracion-aprobada`. Esa etiqueta se pone **solo cuando Axcel dice que sí
en palabras**, después de decirle que unir cambia su Supabase real. Si la
migración borra datos o estructura (DROP, TRUNCATE, DELETE sin WHERE, cambio de
tipo), además hace falta `migracion-destructiva-ok`, también con su sí.

La guardia también falla si un PR cambia o borra una migración que ya está en
`main` (ya se aplicó: se corrige con una nueva) o si la fecha del nombre no es
posterior a la última de `main`. Antes de pedir el sí, el job `backend` tiene
que haber aplicado todas las migraciones en un PostgreSQL desechable.
