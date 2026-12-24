# ADR-001: Copias en IndexedDB; el hogar vivo sigue en localStorage

**Estado:** Aceptado · **Fecha:** 2026-12-24 · **Tema:** `datos-que-se-pierden`

## Contexto
localStorage da unos 5 MB para todo. Ahí viven el hogar, la base de la
sincronización, el respaldo y el historial diario: cuatro copias del mismo
hogar. Con unos 4,300 movimientos (~1.1 M caracteres cada una) rozan el límite.

## Decisión
- El historial diario y el respaldo pasan a IndexedDB (`src/copiasDb.js`).
- El hogar vivo y la base se quedan en localStorage: toda la app los lee de
  forma síncrona.
- En `….respaldo` queda solo una ficha `{savedAt, label, db}`.
- Si IndexedDB no existe o falla, se usa el camino de antes.

## Alternativas
| Alternativa | Por qué no |
|---|---|
| Mover también el hogar vivo | `loadModel()` es síncrono en ~60 funciones; mucho riesgo para lo que falta |
| Comprimir en localStorage | Gana 3-5 veces, pero bloquea la pantalla en cada guardado y no quita el límite |

## Consecuencias
- Reemplazar el hogar espera a que el respaldo esté escrito; si algo cambió
  mientras tanto, se vuelve a respaldar.
- Al salir de la cuenta hay que borrar en dos sitios. Una marca en
  localStorage hace que el borrado se termine aunque se cierre la app.
