# Hoja de ruta de corrección · Sprint I

Orden por impacto financiero, riesgo de pérdida de datos y causas raíz compartidas. Cada tanda es un PR pequeño, rebasado sobre `main`, en borrador hasta el sí de Axcel.

| Tanda | Causa raíz | Hallazgos | Estado |
|---|---|---|---|
| 1 | Fórmulas de deuda sin tope de saldo y comparaciones fuera de centavos | AUD-002, 003, 007, 008, 010 | PR #712 |
| 2 | Dos cifras de «lo que debes» (saldo guardado vs saldo tras el pago) | AUD-001, 005, 006, 080 | Pendiente |
| 3 | Renombrar sin sección (`renameUses`) | AUD-031, 033, 034 | Pendiente |
| 4 | Ids que se reutilizan tras borrar | AUD-035, 064, 065 | Pendiente |
| 5 | Subida con respuesta perdida duplica (sync) | AUD-048 | Pendiente (choca con #711 en `src/sync/cloud.js`) |
| 6 | Botones sin bloqueo de doble toque en Mes | AUD-097 | Pendiente |
| 7 | Respaldo del día pisado por dos reemplazos | AUD-061 | Pendiente |
| 8 | Mes elegido borrado | AUD-062 | Pendiente |

Fuera de alcance de este sprint sin sí de Axcel: cualquier cosa en `supabase/migrations/` (AUD-069, 071, 073, 078), decisiones de producto (AUD-040 suscripciones sin superficie, AUD-038 recurrentes en Próximos, AUD-009 pago extra en el pronóstico).
