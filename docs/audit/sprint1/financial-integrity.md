# Integridad financiera · Sprint I

Cómo se verifica cada cifra y qué invariantes fija la suite. Base: `main` fdf4976 (con #712, #713, #715 a #722 y #729). Los 24 borradores #723 a #760 se probaron juntos sobre esa base: 243 suites en verde.

## Fuentes de verdad

| Cifra | Fuente | Fórmula | Dónde se muestra |
|---|---|---|---|
| Saldo de una cuenta | `accounts[].openingBalance` + movimientos con `accountId` | `server/financeBalances.js` `accountEffect` | Cuentas, Patrimonio, Cheque |
| Lo que se debe de una deuda | `debts[].currentBalance` (lo escribe la persona) | `owedBalance` = max(0, saldo) | Patrimonio, Pasivos, Simulador |
| Saldo tras el pago del mes | `currentBalance` − pagos confirmados posteriores al ancla | `balanceAfter` (null si el ancla es dudosa) | Pasivos |
| Pagos a una deuda | movimientos sección `deuda` con el mismo nombre + pagos sueltos | `allocateNamedPayments`, `countsTowardDebtPaid` | Pasivos, Próximos, atraso |
| Mínimo del mes (ratios) | mínimos de deudas no saldadas (saldo desconocido cuenta) | `owedMin` (#712) | Movimientos, Detalle, alerta del 36 % |
| Lo que debes, para patrimonio y proyecciones | saldo tras los pagos anotados | `owedAfterPayments` (#713) | Patrimonio, Simulador, interés, plazo |
| Semana base | 1-7, 8-14, 15-21, 22-fin de mes | `src/weekly.js` | Presupuesto, Movimientos |

## Invariantes que ya fija la suite

- Totales del mes, semana, año y presupuesto se suman en centavos (`sumCents`/`centsOf`).
- Transferencias entre cuentas propias no cambian ingreso, gasto ni patrimonio.
- `money()` no muestra «-$0».
- Con #712: atraso y pago sugerido ≤ lo que se debe; la reserva de Cheque por deuda ≤ saldo + interés; gasto == ingreso en centavos no dispara la alerta de ingreso; «Mayor APR» = primera deuda del simulador.

## Incoherencias abiertas de más peso (ids de `hallazgos.md`; el informe unido está en `../master-audit-100.md`)

1. **Dos cifras de «lo que debes»** (AUD-001, 005, 006, 080): corregido en #713 para Patrimonio, Simulador, interés y plazo; el total de Pasivos sigue sumando saldos guardados; Axcel decidió (Dec 30) pasarlo al saldo tras el pago, pendiente para el bloque 2.
2. **Pagos ligados por nombre** (AUD-031, 032, 033, 034, 041): renombres corregidos en #715; AUD-032 (gasto de otra sección con el nombre de la deuda) y AUD-041 (borrar deuda deja previstos) siguen abiertos.
3. **Tarjeta como cuenta y como deuda** (AUD-004, AUD-014): el reembolso en la cuenta tarjeta ya baja lo que se debe (#724); una transferencia a la tarjeta sigue sin contar como pago de la deuda del mismo nombre (AUD-004, decisión de Axcel).
4. **«Semana» con cinco significados** (AUD-019, AUD-030): sin tocar en el bloque 1 (AUD-019 es M y cambia la cifra principal de Hoy).
5. **«Lo próximo» de Hoy** (AUD-044): mostraba lo que falta apartar como monto; corregido en #756.

## Cómo comprobar una cifra

1. Construir un modelo sintético mínimo (ver `server/verify-sprint1-deudas.js`, función `model`).
2. Calcular el valor esperado a mano en centavos enteros.
3. Comparar con `compute(model, today)` y con el módulo de la pantalla (p. ej. `encabezadoDeudas`, `paycheckCashSchedule`).

## Invariantes nuevas del sprint (pruebas `verify-sprint1-*.js`)

- Pagar una deuda (≤ saldo) no cambia el patrimonio neto, al centavo (200 casos).
- La traza del patrimonio cuadra con la tarjeta tras un pago.
- El simulador y el interés arrancan del saldo tras el pago.
- Renombrar deuda, categoría o renglón no mueve pagos ni gastos de otra sección (navegador y servidor dan lo mismo).
- Un id reutilizado no vuelve a pagar un previsto.
- Un ingreso en una cuenta tarjeta baja su saldo adeudado; las tres implementaciones (servidor, mapa financiero, Revisar) dan lo mismo (#724).
- Reimportar un extracto que se solapa un día no duplica el cargo reescrito por el banco (#725).
- Bajar la ventana de Próximos no esconde vencimientos en Hoy, Calendario, Liquidez ni Deudas (#728).
- Un fondo de exactamente 1 o 13 semanas de gasto cumple, al centavo (10,001 casos, #732).
- «¿Alcanza el saldo?» resta lo ya anotado a futuro en la cuenta (#733).
- El diario de Detalle no baja con el gasto de hoy y coincide con Hoy (#736).
- El promedio de Movimientos y el conteo de meses negativos usan solo meses cerrados (#739).
- «Lo próximo» muestra lo que se paga, no lo que falta apartar; lo no apartado va primero (#756).
- Un pago a una tarjeta Chase (Type «Payment», monto positivo) entra como abono, no se descarta (#746).
- Importar JSON: `paid:"0"` no cuenta como pagado; un nombre numérico no rompe el Calendario (#753).
- Un fallo al guardar un cambio de dinero se avisa aunque otra acción espere en la cola (#749).
- «Usar lo descartado» nunca pisa un valor anotado después del aviso (#743).
