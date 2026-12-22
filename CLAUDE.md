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
   veredicto sobre el commit que quedó. GitHub Pages (`pages.yml`) no publica en
   el push: espera a que ese `verify` de `main` termine en `success`. Si falla o
   se cancela, el workflow de Pages queda en rojo y el sitio anterior sigue
   publicado. Una publicación manual (`workflow_dispatch`) corre la misma suite
   antes de subir el artefacto.
3. Pasó de verdad en el PR #152: se mergeó con `verify` en `in_progress` y el run se
   quedó ahí para siempre. La suite se corrió a mano en el contenedor, no en CI.
   Con el push a `main` eso ya no deja a `main` sin veredicto.

Si CI tarda, termina el turno y espera el evento; no sondees. Si `verify` sale rojo,
busca la causa raíz antes de decir nada: nunca saltes, desactives ni aísles una prueba
para poner el verde. Subir un techo de rendimiento para que pase cuenta como lo mismo.

`backend` («Backend integrity») sigue las mismas reglas cuando corre.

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
