# ADR-005: El CSV del banco se lee en el aparato y cada fila guarda su huella

**Estado:** Aceptado · **Fecha:** 2026-12-24 · **Tema:** `importar-banco`

## Contexto
Importar dos veces el mismo archivo, o en dos aparatos, no puede duplicar
movimientos. La regla de duplicados que ya existe pide nombre idéntico y el mismo
día: no reconoce el texto de un banco. La unión entre aparatos solo mira ids.

## Decisión
- Cada movimiento importado o enlazado lleva `bank: { ref, text }`. `ref` es una
  huella de fecha, monto con signo, texto original y número de repetición dentro
  del archivo. Se compara dentro de la misma cuenta. `text` es el texto sin
  números largos y sirve para recordar la categoría de cada comercio.
- Sin tabla ni ajuste nuevos: la memoria de categorías sale de los propios
  movimientos.
- `api.importBank()` aplica todo en un solo `mutate` con foto de deshacer, y
  vuelve a comprobar cada fila contra el hogar de ese momento.
- Al unir dos aparatos, dos movimientos con la misma cuenta y `ref` quedan en uno.

## Alternativas
| Alternativa | Por qué no |
|---|---|
| Plaid u otra conexión directa | Un servidor con acceso al banco: riesgo y costo altos para un hogar |
| Un formato fijo por banco | Hay cuatro cuentas; un cambio de formato lo rompe |
| Lista de huellas en `settings` | Borrar un movimiento la dejaría desfasada; choca entre aparatos |
| `createTxn` por fila | Muchos guardados: a medias si falla, y sin un solo Deshacer |

## Consecuencias
- Sin migración: el servidor ya acepta campos que no conoce.
- Un movimiento borrado vuelve a salir como nuevo si se importa el mismo archivo.
- Si el banco reescribe la descripción de una fila, su huella cambia. Si la vieja
  ya no está en un archivo que cubre esa fecha, la fila va a «Por revisar».
- El saldo inicial no tiene fecha: importar meses viejos mueve el saldo de hoy. Por
  eso se enseña antes y después, y se ofrece ajustarlo.
- El servidor local no guarda `bank` (TD8); la opción no sale ahí.
