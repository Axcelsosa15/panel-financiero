# Supabase — historial de esquema y verificación

`migrations/` contiene las tres migraciones que están registradas en el proyecto remoto, en el mismo orden y con el SQL original. No se deben ejecutar otra vez contra un proyecto que ya las tenga aplicadas.

| Versión | Migración |
| --- | --- |
| 20261216152457 | panel_revisions |
| 20261217125615 | panel_state_sync |
| 20261217152423 | panel_state_integrity_and_automatic_revisions |

Para un proyecto nuevo, aplicar las migraciones en orden usando la herramienta oficial de migraciones de Supabase; no usar solo `schema.sql`, que conserva el bootstrap anterior para compatibilidad.

## Contrato de sincronización

- Una fila de estado privado por usuario; RLS por propietario.
- Escrituras con revisión consecutiva, timestamp del servidor y validación del JSON.
- Las últimas 10 revisiones se conservan en la base; el cliente autenticado solo puede leer las suyas. Son snapshots en la misma base, no un respaldo externo/PITR.
- `verify_state_integrity.sql` prueba permisos, aislamiento, comparación de revisión, snapshot, timestamp y reversión. Requiere una fila de estado existente. La escritura de prueba se revierte en una subtransacción.

Verificado en el proyecto alojado el 17 de diciembre de 2026: migración registrada, prueba transaccional exitosa y prueba de aislamiento; no se alteraron los registros del usuario.

## Auth

La URL de producción es https://axcelsosa15.github.io/panel-financiero/. Agregarla como Site URL y redirect exacto. Conservar las alternativas que el administrador haya autorizado. El registro público con correo de confirmación necesita un SMTP de producción para entregar correo a usuarios externos.

## Backend Foundation (propuesto)

La siguiente migración pertenece al PR de backend y no debe considerarse aplicada hasta comprobar el registro remoto. Ver contrato, alcance y gates en [BACKEND.md](BACKEND.md). Los archivos `test_*.sql` y `verify_backend_*.sql` se ejecutan exclusivamente en una base descartable.
