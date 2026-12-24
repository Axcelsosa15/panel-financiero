# ADR-002: El valor descartado al unir se guarda dentro del hogar

**Estado:** Aceptado · **Fecha:** 2026-12-24 · **Tema:** `datos-que-se-pierden`

## Contexto
Si dos aparatos cambian el mismo dato, gana el que une y el otro valor
desaparece sin aviso.

## Decisión
`mergeModels` acepta una lista donde anota lo descartado. `cloud.js` la guarda
en `settings.syncConflicts` y un aviso lo enseña hasta que la persona elige.
La regla de quién gana no cambia.

## Alternativas
| Alternativa | Por qué no |
|---|---|
| Guardarlo solo en el aparato que unió | Quien perdió el dato suele estar en el otro aparato y no se enteraría |
| Preguntar antes de unir | Detiene la sincronización por un dato; ya pasa al elegir hogar y es molesto |

## Consecuencias
- Viaja por la nube como un ajuste más, sin migración.
- Máximo 50 avisos; los más viejos se sueltan.
