# Reglas de este repo para Claude

## Antes de mergear: espera el verde de `verify`

**No mergees un PR hasta que el check `verify` («PR quality check») esté en `success`
sobre la cabeza actual del PR.** Vale para cualquier PR, incluso uno que solo toque
`docs/`. Lo pidió Axcel el 18 dic 2026.

Por qué es fácil saltárselo sin querer, que es lo que hace falta saber:

1. **`verify` no es un check requerido.** GitHub devuelve `mergeable_state: clean`
   con `verify` sin correr, y la API acepta el merge igual. Que el PR se deje mergear
   no dice nada sobre si las pruebas pasaron.
2. **`verify` solo se dispara en `pull_request`** (`.github/workflows/ui-check.yml`,
   `on: pull_request: branches: [main]`). En un `push` a `main` no corre. Así que si
   mergeas con el run a medias, ese run queda abandonado y **ya no hay quien dé
   veredicto**: ni el PR ni `main`.
3. Pasó de verdad en el PR #152: se mergeó con `verify` en `in_progress` y el run se
   quedó ahí para siempre. La suite se corrió a mano en el contenedor, no en CI.

Si CI tarda, termina el turno y espera el evento; no sondees. Si `verify` sale rojo,
busca la causa raíz antes de decir nada: nunca saltes, desactives ni aísles una prueba
para poner el verde.

`backend` («Backend integrity») sigue las mismas reglas cuando corre.
