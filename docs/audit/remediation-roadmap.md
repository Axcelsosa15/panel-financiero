# Hoja de ruta de corrección · Sprint I

Orden por impacto financiero, riesgo de pérdida de datos y causas raíz compartidas. Cada tanda es un PR pequeño sobre `main`, en borrador hasta el sí de Axcel. Ids de `master-audit-100.md`.

## Hecho en el bloque 1 (PR en borrador)

| PR | Causa raíz | Hallazgos |
|---|---|---|
| #712 | Fórmulas de deuda sin tope de saldo; comparación fuera de centavos | AUD-002, 003, 007, 008, 010 |
| #713 | Dos cifras de «lo que debes» | AUD-001, 005, 006, 080 |
| #715 | Renombrar sin sección | AUD-031 (P0), 033, 034 |
| #716 | Vínculos a ids que se reutilizan | AUD-037, 064 |
| #717 | Base atrasada tras una respuesta perdida | AUD-048 (P0) |
| #718 | Mes elegido borrado | AUD-062 |
| #719 | «Agregar…» sin cerrojo | AUD-097 |
| #720 | Reemplazo que pisa la copia de hoy | AUD-061 |
| #721 | Topes sin renglón | AUD-042 |
| #722 | Prueba con carrera desde #710 | AUD-098 |

Orden de unión sugerido: #722 primero (desbloquea el shard 2), luego #712 → #713 (mismo archivo, zonas distintas) y el resto en cualquier orden. Ninguno trae migraciones.

## Siguiente (bloque 2), por prioridad

| # | Hallazgos | Por qué ahora | Nota |
|---|---|---|---|
| 1 | AUD-051 + resto de AUD-048 | Dar `creationId` a deudas, renglones y categorías (y su lugar en `merge.js`) cierra la duplicación entre dos aparatos sin conexión | M; toca `src/sync/merge.js`, `migrateModel` |
| 2 | AUD-014 | Un reembolso en cuenta tarjeta aumenta lo que se debe y cuenta como ingreso | P1; `financeBalances.accountEffect` |
| 3 | AUD-058 | Reimportar un extracto que empieza el mismo día duplica | P1; importar banco |
| 4 | AUD-052 | «Reemplazar todo» se une con la nube si el aparato está atrasado | P1; sync |
| 5 | AUD-045 | `windowDays` recorta Hoy, Calendario y Liquidez en silencio | P1 |
| 6 | AUD-063, 066, 067, 055 | Importar JSON: paridad con la escritura en vivo y con SQLite | P2 |
| 7 | AUD-015, 022, 023 | «Disponible» y «presupuesto diario» cuentan lo planeado dos veces o se encogen | P2 |
| 8 | AUD-024, 025, 026 | Metas y etapas: coma flotante, quincenales, meta principal | P2 |
| 9 | AUD-049, 053 | Listas sin id en dos aparatos; cuota llena con la base de sync | P2 |
| 10 | AUD-081, 082, 083 | Suites de navegador fuera de CI; fallo al guardar que se pierde; un solo ErrorBoundary | P2 |

## Necesitan decisión de Axcel (no se tocan sin su sí)

- **AUD-032:** que solo cuenten como pago de deuda los movimientos de la sección «deuda». Cambiaría totales históricos de quien anotó pagos en «fijo».
- **AUD-004 / AUD-036:** si una transferencia a la cuenta-tarjeta cuenta como pago de la deuda del mismo nombre.
- **AUD-009:** si el pronóstico debe apartar el pago extra del Simulador.
- **AUD-038, AUD-040:** recurrentes y suscripciones sin superficie en Próximos (son funciones nuevas a la vista).
- **Total de Pasivos tras #713:** seguir con el saldo guardado o pasar al saldo tras el pago.
- Cualquier cosa en `supabase/migrations/` (AUD-069, 071, 073, 078): cambia su Supabase real al unir.
