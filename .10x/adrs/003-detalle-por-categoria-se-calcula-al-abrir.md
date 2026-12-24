# ADR-003: El detalle por categoría se calcula al abrirlo

**Estado:** Aceptado · **Fecha:** 2026-12-24 · **Tema:** `detalle-por-categoria`

## Contexto
El historial por categoría ya está en los movimientos (`state.ledger`), pero
nada lo suma por mes.

## Decisión
Una función pura, `src/simple/categoriaDetalle.js`, lo suma desde `state.ledger`
solo cuando se abre una categoría. No se guarda nada. Repite la regla de grupo de
`assignToBudget`, y una prueba exige que coincida con `compute()`.

## Alternativas
| Alternativa | Por qué no |
|---|---|
| Sumarlo en `compute()` para todas las categorías | Cuesta en cada guardado aunque nadie lo mire, y toca el cálculo central |
| Guardar un resumen por mes | Hay que sincronizarlo y se desfasa al editar un gasto viejo |
| Una pestaña nueva | Ya hay 32 pantallas |

## Consecuencias
- Editar un gasto viejo corrige el historial solo.
- La regla de grupo vive en dos sitios. Si `assignToBudget` cambia, la prueba falla.
