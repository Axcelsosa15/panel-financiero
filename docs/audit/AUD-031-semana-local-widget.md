# AUD-031 · Semana local y snapshot v2

## Comportamiento explícito, sin cambio de importes

Hoy y Anotar usan el mismo cálculo de semana del dispositivo: próxima ventana desde hoy o lunes–domingo. El selector ya aclara «Semana en este dispositivo»; cuando se usa calendario, se muestra una sola nota contextual sobre el widget. Los widgets y el snapshot v2 conservan el disponible de los próximos siete días, limitado al mes en curso. El script nuevo del widget de bloqueo dice «7 días» en lugar de «Semana». No cambia la forma ni la semántica del snapshot para las instalaciones existentes.

Al cruzar un mes, el porcentaje de la semana calendario necesita el libro del mes del lunes. Si no existe un mes en plan con un registro de movimientos, o sólo existe un cierre histórico, el porcentaje es provisional. Un libro en plan que existe y no tiene gastos es válido. El saldo y los importes desde hoy permanecen iguales.

## Pendiente de decisión y compatibilidad

- `panel-control-diario` vive en localStorage sin dueño ni orden de actualización. Dos dispositivos pueden tener selecciones legítimas distintas. No promover una al hogar automáticamente.
- Pages/Supabase guarda el modelo JSON, pero SQLite usa columnas de settings explícitas. Una preferencia del hogar debe tener contrato de escritura/importación, paridad y pruebas de conflicto antes de introducirla.
- El snapshot v2 no identifica el modo semanal y Scriptable instalado puede rotular sus números «7 días». No sustituir esos números por lunes–domingo sin un consumidor y contrato compatibles.
- Una futura preferencia compartida requiere una elección explícita del usuario, conservar las demás preferencias locales y no inferir qué dispositivo gana. El cambio del contrato del widget requiere revisión separada. No se realizó migración, envío push ni modificación de modelo en esta corrección.
