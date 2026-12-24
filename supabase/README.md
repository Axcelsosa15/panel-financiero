# Supabase — historial de esquema y verificación

`migrations/` contiene las migraciones registradas en el proyecto remoto, en el mismo orden y con el SQL original. No se deben ejecutar otra vez contra un proyecto que ya las tenga aplicadas.

| Versión | Migración | Estado (19 dic 2026) |
| --- | --- | --- |
| 20261216152457 | panel_revisions | aplicada |
| 20261217125615 | panel_state_sync | aplicada |
| 20261217152423 | panel_state_integrity_and_automatic_revisions | aplicada |
| 20261217190000 | panel_backend_foundation | aplicada |
| 20261218094826 | panel_reviewed_duplicate_pairs | aplicada |
| 20261219023130 | panel_duplicates_like_app | aplicada |
| 20261219030000 | panel_revisions_daily_retention | aplicada (por la integración de GitHub al unir #168) |
| 20261219034854 | panel_revisions_daily_retention | aplicada (repetición idempotente de la anterior) |
| 20261220033000 | ritmo_snapshot_push | se aplica al unir el PR que la agrega (tablas de ritmo/push, aditiva) |
| 20261222050000 | panel_data_issues_content_checks | se aplica al unir el PR que la agrega (solo cambia una vista de avisos; no toca datos) |
| 20261223030000 | panel_errors | se aplica al unir el PR que la agrega (tabla nueva para fallos de la app, aditiva) |
| 20261224180000 | panel_reject_invalid_txns | se aplica al unir el PR que la agrega (rechaza montos y fechas inválidos nuevos; no toca datos) |
| 20261224190000 | ritmo_permisos_sin_sesion | se aplica al unir el PR que la agrega (quita permisos de tabla sin sesión en las tablas de ritmo; no toca datos ni la función del widget) |

Para un proyecto nuevo, aplicar las migraciones en orden usando la herramienta oficial de migraciones de Supabase; no usar solo `schema.sql`, que conserva el bootstrap anterior para compatibilidad.

**Ojo:** unir a `main` un PR que agrega un archivo en `migrations/` lo aplica en el proyecto real por la integración de GitHub de Supabase. Una migración que necesita el sí de alguien tiene que esperar ese sí antes de unir el PR, no después.

## Contrato de sincronización

- Una fila de estado privado por usuario; RLS por propietario.
- Escrituras con revisión consecutiva, timestamp del servidor y validación del JSON.
- Se conservan las 20 revisiones más recientes y la última de cada día de los últimos 30 días (desde `panel_revisions_daily_retention`; antes, solo las últimas 10); el cliente autenticado solo puede leer las suyas. Son snapshots en la misma base, no un respaldo externo/PITR.
- `verify_state_integrity.sql` prueba permisos, aislamiento, comparación de revisión, snapshot, timestamp y reversión. Requiere una fila de estado existente. La escritura de prueba se revierte en una subtransacción.

Verificado en el proyecto alojado el 17 de diciembre de 2026: migración registrada, prueba transaccional exitosa y prueba de aislamiento; no se alteraron los registros del usuario.

## Auth

La URL de producción es https://axcelsosa15.github.io/panel-financiero/. Agregarla como Site URL y redirect exacto. Conservar las alternativas que el administrador haya autorizado. El registro público con correo de confirmación necesita un SMTP de producción para entregar correo a usuarios externos.

## Backend Foundation (propuesto)

La siguiente migración pertenece al PR de backend y no debe considerarse aplicada hasta comprobar el registro remoto. Ver contrato, alcance y gates en [BACKEND.md](BACKEND.md). Los archivos `test_*.sql` y `verify_backend_*.sql` se ejecutan exclusivamente en una base descartable.
