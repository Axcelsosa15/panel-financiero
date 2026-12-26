# Trazabilidad de cifras: «¿de dónde sale?»

Pedido de Axcel (25 dic 2026): tocar cualquier cifra y ver exactamente qué
cuentas, pagos y fechas la componen. Este documento es la especificación de la
primera parte. El simulador de escenarios y el pulido móvil van en PR aparte.

## Alcance de este PR

Las tres cifras de **Para gastar** (hoy, esta semana y este mes), en los cuatro
diseños que usan la tarjeta: Hoy (Actual y V3) y Panorama (Actual y Patrimonial).

## Cuentas y presupuesto del mes

La misma hoja se abre también (`src/trazaCuentas.js`, `src/CifraTraza.jsx`) en:

- **Saldo de cada cuenta** (Patrimonio y Cuentas): saldo inicial y movimientos por
  mes. Los que tienen fecha futura no cuentan aún, y la hoja lo dice.
- **Saldo sin tarjetas**: cada cuenta, por tipo.
- **Lo que queda del presupuesto del mes** (Hoy y Límites): los límites que escribiste
  menos lo gastado en cada categoría, con fecha y cuenta. Por semana la cifra es
  otra y no se abre.

## Patrimonio neto (dic 26)

En Patrimonio › Cuentas, el patrimonio neto y el saldo sin tarjetas también se
tocan. El neto se abre en cuentas sin tarjeta (cada cuenta), inversiones (valor
de hoy de cada una), ahorro registrado (cada uno) y «Menos lo que debes» (cada
deuda, con su flecha; nunca menos de cero). Es la misma regla que
`state.balance.netWorthToday`. Una inversión sin valor, un ahorro sin saldo o
una deuda sin saldo no se vuelven cero en silencio: la hoja dice qué falta y no
da el visto. `server/verify-traza-patrimonio.js` lo compara al centavo con la
cifra de la tarjeta en 300 hogares al azar.

«Inversiones y ahorro» y «Deudas» también se tocan (dic 26): la primera se abre
en cada inversión y cada ahorro; la segunda en cada deuda, con su flecha. Las
dos cuadran con su tarjeta en los mismos 300 hogares.

## Qué ve Axcel

1. Toca una cifra de Para gastar. Sube una hoja con la cifra arriba.
2. Debajo, los renglones que la forman, en el mismo orden que «Cómo sale»:
   saldo real hoy, por cobrar (solo el mes), compromisos, gastos reservados,
   saldo protegido y lo reservado para pagos de después.
3. Cada renglón dice de dónde viene: *De tus cuentas*, *Pagos con fecha*,
   *Escrito por ti en Cheque*, *Tu cheque en Cheque* o *Calculado*.
4. Los renglones con partes se abren: cada cuenta con su saldo de hoy, cada pago
   con su fecha, y cada cobro con su fecha. Cada parte con origen lleva →
   a su cuenta, deuda, gasto fijo o movimiento.
5. Abajo: «✓ Cuadra al centavo», o la diferencia en rojo si algo no cuadra.
6. Hoy no es una resta sino un reparto: se explica en pasos (la semana, lo que ya
   gastaste hoy vuelve, entre los días hasta el cobro, menos lo gastado hoy), con
   el centavo de redondeo dicho cuando sobra.
7. Si los importes están ocultos con el ojo, la hoja también los oculta.
8. En la hoja de Hoy, cuando cuadra y quedan 2 días o más hasta el cobro:
   «Mañana, si hoy no gastas más y nada cambia: $X para el día». Es la semana
   repartida entre un día menos. Con los mismos datos, es exactamente lo que dirá
   la tarjeta mañana (la prueba lo compara en todos los hogares al azar). El
   último día antes del cobro, o con la semana en cero, no se dice nada.
9. Si una cifra no cuadra con sus partes, la tarjeta lo dice sin abrirla: la
   pista cambia de «De dónde sale ›» a «No cuadra · revisar ›», en el color de
   aviso. Un gasto de hoy cuyo importe no se puede leer ya no deja Hoy sin
   cifra: no cuenta (igual que en el saldo), Hoy pide revisar y la hoja lo pone
   aparte, «Un gasto de hoy no cuenta», con su flecha al movimiento.
10. Cuadrar al centavo no hace firme una cifra provisional. Si la tarjeta dice
    «Provisional», la hoja lo repite al lado del «✓»: «Cuadra con lo que hay,
    pero la cifra es provisional:», con los mismos motivos que «Por revisar».
    Esos motivos dicen qué falta: «Renta: falta su monto o su fecha; no se
    reserva», en vez de «Renta» a secas.

## Reglas

- **Ninguna fórmula nueva.** Las partes salen del mismo cálculo que la cifra:
  `planPaycheck` marca cada salida con su origen (`ref`) y `disponibilidad`
  entrega esas filas junto al desglose. `src/trazabilidad.js` solo las ordena
  y comprueba.
- **Nada se inventa.** Lo que escribiste a mano (gastos hasta cobrar, saldo
  protegido) se dice como tuyo, sin desglose. Si cambiaste el saldo en Cheque,
  la diferencia con tus cuentas sale como «Cambiado a mano en Cheque».
- **Lo que no cuadra se ve.** Una diferencia sin explicar es un renglón propio,
  y `server/verify-trazabilidad.js` falla si aparece en sus hogares de prueba
  (casos a mano y 300 al azar), así que no se puede publicar.
- **Nunca se cae.** Un importe que no es número, una lista que falta o tiene
  otra forma, un nombre vacío o una fecha rara se leen como «dato ilegible»:
  ese renglón se marca, la hoja dice que no cuadra y nada suma NaN. Si la
  traza lanzara un error igual, la cifra queda como texto y el error se anota
  en el registro de fallos; si la hoja falla al pintarse, se cierra sola y la
  tarjeta sigue igual. Si los datos cambian con la hoja abierta y ese periodo
  se queda sin cifra, la hoja se cierra.
- **La hoja y la tarjeta dicen lo mismo.** Además de sumar, la traza comprueba
  que su total sea la cifra que enseña la tarjeta; si no, no cuadra.
- **Sin cambios de datos.** No toca Supabase, sincronización ni migraciones, y
  ninguna cifra cambia (las suites de Cheque y Para gastar siguen iguales).
- **Móvil primero.** Cifras como botones de al menos 44 px, hoja que sube desde
  abajo en el teléfono, se cierra con Esc, con el botón o tocando fuera, y
  devuelve el foco a la cifra.

## Pruebas

- `node server/verify-trazabilidad.js`: sumas al centavo, enlaces, saldo
  cambiado a mano, pago parcial, transferencias, hoy en pasos, datos rotos
  (nueve formas), fin de mes y cobro en el mes siguiente, sobregiro y nombres
  vacíos, que mirar no cambie ninguna cifra, y 300 hogares al azar, algunos con
  movimientos sin monto, sin fecha, sin cuenta o negativos.
- `server/verify-disponibilidad-browser.mjs`: abre la hoja de cada periodo en
  los cuatro diseños, en 320/390/430 y escritorio, sin desbordes, y comprueba
  que oculta importes con el ojo cerrado.
