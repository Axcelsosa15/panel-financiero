# ADR-004: El patrimonio de cada mes se guarda al cerrarse, dentro del hogar

**Estado:** Aceptado · **Fecha:** 2026-12-24 · **Tema:** `historial-de-patrimonio`

## Contexto
Balance enseña el patrimonio de hoy, no si sube o baja. El pasado no se puede
reconstruir: el efectivo sí sale de los movimientos, pero el saldo de deudas,
inversiones y ahorros se sobrescribe al editarlo. La nube guarda una copia por
día, solo de los últimos 30 días.

## Decisión
Al abrir la app en un mes nuevo, y siempre **antes** de aplicar un cambio, el
panel guarda los saldos con que cerró el mes anterior en
`settings.patrimonioMensual`:

`{ mes: "2027-01", meses: { "2026-12": { deudas, inversiones, ahorro, provisional, corregido? } } }`

- **Solo se guarda lo que no se puede reconstruir.** El efectivo se calcula al
  mirar, desde los movimientos: un gasto de diciembre anotado en enero cuenta en
  diciembre.
- **Basta con abrir la app.** `mes` es el último mes en que se abrió o se guardó.
  Al estrenarlo no se inventan puntos anteriores.
- **La persona puede corregir** los tres saldos de un mes cerrado, en
  Patrimonio › Cuentas. La app no los reescribe sola: no puede saber si un saldo
  cambió en enero o ya estaba mal en diciembre.
- Si faltan varios meses, se cierran todos con el último estado conocido, 24 como
  mucho. Si `mes` queda en el futuro (reloj mal puesto), esos cierres se quitan.
- Las cifras salen de `patrimonialSummary`, igual que Balance. Si allí salen
  provisionales, el punto también.
- Entre dos aparatos gana lo corregido por la persona; si no, la nube, sin
  preguntar. Si solo lo cerró este aparato y la nube tenía cambios que él no había
  visto, se calcula otra vez con todo unido.

## Alternativas
| Alternativa | Complejidad | Por qué no |
|---|---|---|
| Reconstruirlo desde los movimientos | Baja | Falso para deudas, inversiones y ahorros |
| Actualizar el punto del mes en cada guardado | Media | Un choque entre aparatos en casi cada edición |
| Guardar también el efectivo | Baja | Un gasto atrasado dejaría el punto mal para siempre |
| Tabla nueva en Supabase | Alta | Migración sobre la base real; no funciona sin conexión ni entra en los respaldos |
| Leer las copias diarias de la nube | Media | Se borran a los 30 días. Sirven de rescate, no de historial |

## Consecuencias
- Sin migración. Se sincroniza y se respalda con el resto del hogar.
- Una escritura y un cálculo extra al mes, al abrir; ninguno en los demás guardados.
- La gráfica empieza vacía: con dos meses cerrados ya se ve una dirección.
- Deudas, inversiones y ahorros valen lo que se haya anotado. Si estaban viejos, hay
  que corregir el cierre a mano.
- Un pago de deuda de diciembre anotado en enero baja el efectivo de diciembre, pero
  no la deuda guardada: también se corrige a mano.
- Si los dos aparatos corrigen el mismo mes con cifras distintas, queda la de la nube.
- Solo cubre el almacén del navegador, no el servidor local (TD8).

## Pasos
1. Hecho en el PR 270: guardar el cierre en el primer cambio del mes.
2. Hecho en el PR siguiente: cerrar al abrir, efectivo calculado y corrección a mano.
3. Pendiente: la gráfica, cuando haya al menos un mes cerrado.
