# Integridad financiera · Sprint I

Cómo se verifica cada cifra y qué invariantes fija la suite. Base: `main` 8d8fc2f.

## Fuentes de verdad

| Cifra | Fuente | Fórmula | Dónde se muestra |
|---|---|---|---|
| Saldo de una cuenta | `accounts[].openingBalance` + movimientos con `accountId` | `server/financeBalances.js` `accountEffect` | Cuentas, Patrimonio, Cheque |
| Lo que se debe de una deuda | `debts[].currentBalance` (lo escribe la persona) | `owedBalance` = max(0, saldo) | Patrimonio, Pasivos, Simulador |
| Saldo tras el pago del mes | `currentBalance` − pagos confirmados posteriores al ancla | `balanceAfter` (null si el ancla es dudosa) | Pasivos |
| Pagos a una deuda | movimientos sección `deuda` con el mismo nombre + pagos sueltos | `allocateNamedPayments`, `countsTowardDebtPaid` | Pasivos, Próximos, atraso |
| Mínimo del mes (ratios) | mínimos de deudas no saldadas (saldo desconocido cuenta) | `owedMin` (desde #712) | Movimientos, Detalle, alerta del 36 % |
| Semana base | 1-7, 8-14, 15-21, 22-fin de mes | `src/weekly.js` | Presupuesto, Movimientos |

## Invariantes que ya fija la suite

- Totales del mes, semana, año y presupuesto se suman en centavos (`sumCents`/`centsOf`).
- Transferencias entre cuentas propias no cambian ingreso, gasto ni patrimonio.
- `money()` no muestra «-$0».
- Desde #712: atraso y pago sugerido ≤ lo que se debe; la reserva de Cheque por deuda ≤ saldo + interés; gasto == ingreso en centavos no dispara la alerta de ingreso; «Mayor APR» = primera deuda del simulador.

## Incoherencias abiertas de más peso (ver `master-audit-100.md`)

1. **Dos cifras de «lo que debes»** (AUD-001, AUD-005, AUD-006, AUD-080): Patrimonio, Simulador e interés mensual usan `currentBalance`; Pasivos usa `balanceAfter`. Pagar una deuda baja el patrimonio por el monto pagado y no mueve la fecha de salida. La suite (`verify-finance-centavos.js`) fija hoy el valor incoherente.
2. **Pagos ligados por nombre** (AUD-031, AUD-032, AUD-033, AUD-034, AUD-041): renombrar o reutilizar un nombre mueve pagos entre deuda, categoría y renglón.
3. **Tarjeta como cuenta y como deuda** (AUD-004, AUD-014): una transferencia o un reembolso a la tarjeta no se refleja en la deuda.
4. **«Semana» con cinco significados** (AUD-019, AUD-030).

## Cómo comprobar una cifra

1. Construir un modelo sintético mínimo (ver `server/verify-sprint1-deudas.js`, función `model`).
2. Calcular el valor esperado a mano en centavos enteros.
3. Comparar con `compute(model, today)` y con el módulo de la pantalla (p. ej. `encabezadoDeudas`, `paycheckCashSchedule`).
