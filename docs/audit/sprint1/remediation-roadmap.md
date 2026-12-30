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

Los borradores se unen limpios sobre `main` d2066ba y no chocan entre sí. Ninguno trae migraciones. Antes de unir varios seguidos, `npm test` sobre la unión: así se habría visto lo de las 15:37.

## Siguiente (bloque 2), por prioridad

| # | Hallazgos | Por qué ahora | Nota |
|---|---|---|---|
| 1 | AUD-051 + resto de AUD-048 | Dar `creationId` a deudas, renglones y categorías (y su lugar en `merge.js`) cierra la duplicación entre dos aparatos sin conexión | M; toca `src/sync/merge.js`, `migrateModel` |
| 2 | AUD-063, 066, 067, 055 | Importar JSON: paridad con la escritura en vivo y con SQLite | P2 |
| 3 | AUD-015 | «Disponible» cuenta lo planeado dos veces (022 y 023 ya en #736 y #733) | P2 |
| 4 | AUD-025 | Etapas con cobro quincenal (024 y 026 ya en #732 y #730); cambia la regla de Etapas, mejor con el sí de Axcel | P2 |
| 5 | AUD-049, 053 | Listas sin id en dos aparatos; cuota llena con la base de sync | P2 |
| 6 | AUD-081, 082, 083 | Suites de navegador fuera de CI; fallo al guardar que se pierde; un solo ErrorBoundary | P2 |

**Coordinación:** otra sesión ejecuta el plan del informe unido (`docs/audit/remediation-roadmap.md`, fase 1: #731 y #734). Antes de tomar un hallazgo, mira su PF-AUDIT en `hallazgos.md` y si ya hay un PR abierto para él.

## Necesitan decisión de Axcel (no se tocan sin su sí)

- **AUD-032:** que solo cuenten como pago de deuda los movimientos de la sección «deuda». Cambiaría totales históricos de quien anotó pagos en «fijo».
- **AUD-004 / AUD-036:** si una transferencia a la cuenta-tarjeta cuenta como pago de la deuda del mismo nombre. La otra sesión ya abrió #734 para esto (PF-AUDIT-004).
- **AUD-009:** si el pronóstico debe apartar el pago extra del Simulador.
- **AUD-027:** un solo umbral de aviso para Presupuesto (90 %) y Topes (80 %): hay que elegir cuál.
- **AUD-038, AUD-040:** recurrentes y suscripciones sin superficie en Próximos (son funciones nuevas a la vista).
- **Total de Pasivos tras #713:** seguir con el saldo guardado o pasar al saldo tras el pago.
- Cualquier cosa en `supabase/migrations/` (AUD-069, 071, 073, 078): cambia su Supabase real al unir.
