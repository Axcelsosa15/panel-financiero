# ADR-004: El patrimonio de cada mes se guarda al cerrarse, dentro del hogar

**Estado:** Aceptado · **Fecha:** 2026-12-24 · **Tema:** `historial-de-patrimonio`

## Contexto
Balance enseña el patrimonio de hoy, no si sube o baja. El pasado no se puede
reconstruir: el efectivo sí sale de los movimientos, pero el saldo de deudas,
inversiones y ahorros se sobrescribe al editarlo. La nube guarda una copia por
día, solo de los últimos 30 días.

## Decisión
La primera vez que se guarda algo en un mes nuevo, y **antes** de aplicar ese
cambio, el panel calcula el patrimonio al último día del mes anterior y lo guarda
en `settings.patrimonioMensual`:

`{ mes: "2027-01", meses: { "2026-12": { neto, liquido, inversiones, ahorro, deudas, provisional } } }`

- El mes en curso no se guarda: se enseña en vivo.
- `mes` es el último mes en que se guardó algo. Al estrenarlo no se inventan
  puntos anteriores.
- Un mes cerrado no se reescribe solo. Si faltan varios, se cierran todos con el
  último estado conocido, 24 como mucho. Si `mes` queda en el futuro (reloj mal
  puesto), esos cierres se quitan.
- Las cifras salen de `patrimonialSummary`, igual que Balance. Si allí salen
  provisionales, el punto también.
- Si dos aparatos cierran el mismo mes con cifras distintas, queda el de la nube,
  sin preguntar: es un dato calculado, no algo que la persona escribió.
- Si solo lo cerró este aparato y la nube tenía cambios que él no había visto, su
  punto salió de saldos viejos: se calcula otra vez con todo unido y queda
  provisional.

## Alternativas
| Alternativa | Complejidad | Por qué no |
|---|---|---|
| Reconstruirlo desde los movimientos | Baja | Falso para deudas, inversiones y ahorros |
| Actualizar el punto del mes en cada guardado | Media | Un choque entre aparatos en casi cada edición |
| Tabla nueva en Supabase | Alta | Migración sobre la base real; no funciona sin conexión ni entra en los respaldos |
| Leer las copias diarias de la nube | Media | Se borran a los 30 días. Sirven de rescate, no de historial |

## Consecuencias
- Sin migración. Se sincroniza y se respalda con el resto del hogar.
- Un cálculo extra al mes; ninguno en los demás guardados.
- La gráfica empieza vacía: con dos meses cerrados ya se ve una dirección.
- Cada punto vale lo que valgan los saldos ese día. Una deuda sin actualizar da un
  punto equivocado, y corregirla después no lo cambia.
- Solo cubre el almacén del navegador, no el servidor local (TD8).

## Pasos
1. Hecho en el PR 270, sin pantalla: cierre en `mutate()` de `clientStore.js`, lectura
   validada del ajuste, regla de unión en `sync/merge.js` y pruebas (cambio de año,
   meses saltados, dos aparatos, deshacer, restaurar un respaldo).
2. PR de pantalla en Patrimonio › Balance, cuando haya al menos un mes cerrado.
