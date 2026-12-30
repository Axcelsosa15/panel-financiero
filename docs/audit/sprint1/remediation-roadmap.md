# Hoja de ruta de corrección · Sprint I

Orden por impacto financiero, riesgo de pérdida de datos y causas raíz compartidas. Cada tanda es un PR pequeño sobre `main`, en borrador hasta el sí de Axcel. Ids de `hallazgos.md` (cada uno trae su PF-AUDIT del informe unido en #714).

## Hecho en el bloque 1

| PR | Causa raíz | Hallazgos | Estado |
|---|---|---|---|
| #712 | Fórmulas de deuda sin tope de saldo; comparación fuera de centavos | AUD-002, 003, 007, 008, 010 | unido |
| #713 | Dos cifras de «lo que debes» | AUD-001, 005, 006, 080 | unido |
| #715 | Renombrar sin sección | AUD-031 (P0), 033, 034 | unido |
| #716 | Vínculos a ids que se reutilizan | AUD-037, 064 | unido |
| #717 | Base atrasada tras una respuesta perdida | AUD-048 (P0) | unido |
| #718 | Mes elegido borrado | AUD-062 | unido |
| #719 | «Agregar…» sin cerrojo | AUD-097 | unido |
| #720 | Reemplazo que pisa la copia de hoy | AUD-061 | unido |
| #721 | Topes sin renglón | AUD-042 | unido |
| #722 | Prueba con carrera desde #710 | AUD-098 | unido |
| #729 | Unión en cadena que duplicó una función | `main` roto | unido |
| #724 | Ingreso en tarjeta tratado como cargo | AUD-014 | borrador |
| #725 | Rango del extracto sin sus extremos | AUD-058 | borrador |
| #727 | El reemplazo se unía con la nube atrasada | AUD-052 | borrador |
| #728 | Una lista sirve a Próximos y a todas las demás | AUD-045 | borrador |
| #730 | El snapshot recalcula deuda y meta con reglas propias | AUD-021, 026 | borrador |
| #732 | Fondo en dólares con coma flotante | AUD-024 | borrador |
| #733 | Lo anotado a futuro no sale del saldo de hoy | AUD-023 | borrador |
| #736 | El diario resta el gasto de hoy y sigue contando hoy | AUD-022 | borrador |
| #737 | Editar la regla no toca sus borradores | AUD-029 | borrador |
| #738 | Bajas que no limpian las vistas guardadas | AUD-065 | borrador |
| #739 | El promedio incluye el mes en curso | AUD-018 | borrador |
| #740 | El enlace del archivo se suelta antes de bajar; CSV sin BOM | AUD-057, 059 | borrador |
| #741 | La huella del aviso lleva la fecha de hoy | AUD-043 | borrador |
| #742 | Borrar lo que no existe guarda igual y pisa el Deshacer | AUD-047 | borrador |
| #743 | «Usar» no mira si el dato cambió después del aviso | AUD-056 | borrador |
| #744 | Rechazos de la nube sin traducir; aserciones tras `process.exit(0)` | AUD-084, parte de 078 | borrador |
| #746 | «Payment» leído como cargo en una tarjeta | AUD-054 | borrador |
| #749 | El aviso de error solo pinta si es la última acción | AUD-082 | borrador |
| #753 | Importar copia textos de cualquier tipo y lee «"0"» como pagado | AUD-055 | borrador |
| #756 | Un campo mezcla «cuánto falta apartar» y «cuánto se paga» | AUD-044 | borrador |
| #757 | La pila repite el mensaje sin tapar | parte de AUD-070 | borrador |
| #759 | La suscripción push no está ligada a la sesión | AUD-072 | borrador |
| #760 | «Ir a Hoy» desde Hoy vuelve a la pantalla rota | parte de AUD-083 | borrador |

Todos los borradores juntos sobre `main` fdf4976: 243 suites en verde (17:40). Ninguno trae migraciones. #723 a #740 están encadenados (se unen en orden); #741 a #757 son sueltos. Antes de unir varios seguidos, `npm test` sobre la unión: así se habría visto lo de las 15:37.

## Decididas por Axcel (Dec 30, 3:31 PM ET; van primero en el bloque 2)

Axcel eligió las 5 tal como se le propusieron («Las 5 como sugieres»). Se revisaron contra `main` dcfa628 antes de anotarlas; ninguna está implementada todavía.

| # | Hallazgo | Decisión | Dónde cae en el código | Ojo al implementar |
|---|---|---|---|---|
| 0a | AUD-032 | Solo cuentan como pago de deuda los movimientos de la sección «deuda» | `server/ledgerRules.js` `countsTowardDebtPaid` (hoy acepta toda sección salvo ingreso, transferencia y compra con tarjeta); `allocateNamedPayments` ya pide «deuda» o monto exacto ±3 días | Un pago anotado en «fijo» con el nombre de la deuda deja de restar. Antes de cambiarlo, avisar en Pasivos de esos movimientos en vez de ignorarlos en silencio. Ajustar `verify-ledger-rules` |
| 0b | AUD-027 | Un solo umbral de aviso: 80 % | `server/finance.js` `budgetStatus` («Cuidado» ≥ 90 %) y `src/simple/topes.js` `nivelBarra` (≥ 80 %) | Queda abierto qué pasa con los fijos: Presupuesto los avisa y Topes no. Propuesta: los fijos solo avisan cuando se pasan |
| 0c | AUD-025 | Cada cheque quincenal se reparte en sus dos semanas | `src/etapas.js:69` (`weeklySpend` exige 4 semanas con ingreso) y `src/simple/metasResumen.js` | `server/verify-etapas.js:66` fija el acoplamiento actual como intencional: esa prueba cambia a propósito. Relacionado con AUD-030 |
| 0d | AUD-009 | El pronóstico no aparta el pago extra mientras sea un «qué pasaría si»; solo si se convierte en plan | `src/cashForecast.js`, `src/paycheck.js` | **Choca con el código:** el borrador del Simulador no se guarda, pero «Aplicar» escribe `settings.extraPayment` («Cambios aplicados a tu plan real») y Pasivos ya da la fecha de salida con ese extra. Con la regla elegida, el extra aplicado sí es plan y el pronóstico debería apartarlo. Pendiente de que Axcel lo confirme |
| 0e | Total de Pasivos | Usa el saldo tras el pago, como el patrimonio desde #713 | `activeDebtSummary().totalBalance` (Pasivos) frente a `owedAfterPayments` en `server/finance.js` (patrimonio) | Una sola cifra para «lo que debes»; marcar provisional cuando el ancla es dudosa, como `balanceAfter` |

## Siguiente (bloque 2), por prioridad

| # | Hallazgos | Por qué ahora | Nota |
|---|---|---|---|
| 1 | AUD-051 + resto de AUD-048 | Dar `creationId` a deudas, renglones y categorías (y su lugar en `merge.js`) cierra la duplicación entre dos aparatos sin conexión | M; toca `src/sync/merge.js`, `migrateModel` |
| 2 | AUD-063, 066, 067 | Importar JSON: paridad con la escritura en vivo y con SQLite (#753 ya hizo textos y «pagado») | P2 |
| 3 | AUD-015 | «Disponible» cuenta lo planeado dos veces (022 y 023 ya en #736 y #733) | P2 |
| 4 | AUD-025 | Ver 0c arriba: ya decidido | P2 |
| 5 | AUD-049, 053 | Listas sin id en dos aparatos; cuota llena con la base de sync | P2 |
| 6 | AUD-081, resto de 083 | Suites de navegador fuera de CI; bordes de error por pantalla para que la navegación siga visible (082 ya en #749; la salida desde Hoy en #760) | P2 |
| 7 | AUD-019 | Semana «lunes a domingo» en la cifra de Hoy y el widget; guardar la preferencia en `settings` | M; toca la cifra principal de Hoy |
| 8 | Resto de AUD-070 y AUD-078 | Tapar nombres de cuentas en los fallos; avisar antes de llegar al tope de 4 MB de la nube | diseño |

**Coordinación:** otra sesión ejecuta el plan del informe unido (`docs/audit/remediation-roadmap.md`, fase 1: #731 y #734). Antes de tomar un hallazgo, mira su PF-AUDIT en `hallazgos.md` y si ya hay un PR abierto para él.

## Necesitan decisión de Axcel (no se tocan sin su sí)

- **AUD-004 / AUD-036:** si una transferencia a la cuenta-tarjeta cuenta como pago de la deuda del mismo nombre. La otra sesión ya abrió #734 para esto (PF-AUDIT-004).
- **AUD-038, AUD-040:** recurrentes y suscripciones sin superficie en Próximos (son funciones nuevas a la vista).
- Cualquier cosa en `supabase/migrations/` (AUD-071, 073; AUD-069 ya está arreglado en el cliente): cambia su Supabase real al unir.
- **Cadena #723–#740:** unirla en orden tal como la dejó la otra sesión, o pedir que se deshaga para revisar cada PR suelto.
