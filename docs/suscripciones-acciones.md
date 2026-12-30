# Suscripciones: acciones explícitas, sin segundo libro mayor

Borrador sobre calendario, respaldo y unión de contratos. No modifica la contabilidad ni autoriza uso en producción. La migración de protección #702 es independiente; antes de publicar la edición debe estar revisada, aprobada y aplicada, y deben verificarse las integraciones.

* Alta por identidad estable; un reintento idéntico no crea otro contrato. Precio inicial conocido (centavos exactos) o explícitamente desconocido. Nunca se deduce desde el nombre ni desde la cuenta.
* Precio efectivo posterior y no retroactivo; pausa finita sin solapamiento; cancelación futura anotada localmente (no cancela al proveedor); archivo tras la fecha efectiva. No borrado físico ni cambio del ancla/cadencia.
* Metadatos con comparación del contrato previamente revisado. Cambios incompatibles de otro dispositivo bloquean la edición y conservan ambos datos. Reintentos de precio/pausa/cancelación ya registrados son no-op.
* Una cuenta solo se enlaza mediante identidad de creación inequívoca, incluido rechazo de colisiones de mayúsculas. El runtime SQLite actual no conserva ese identificador en cuentas ordinarias, por lo que bloquea el vínculo y permite un contrato intencionalmente sin cuenta. No usar id numérico, nombre ni coincidencias de monto como sustituto.
* ClientStore persiste únicamente el namespace; no cierra meses automáticamente para la operación. HTTP actualiza una columna JSON dentro de la transacción. No se crean movimientos, gastos fijos, reservas, pagos ni cargos de terceros.
* El API genérico de ajustes rechaza escritura directa en el namespace. Importación y sincronización mantienen sus protecciones anteriores. El mecanismo global Deshacer no puede restaurar snapshots que preceden a un nuevo contrato.

Pruebas sintéticas de acciones, ClientStore, SQLite y HTTP, incluidas colisiones, exactitud, intentos obsoletos, importes inválidos, reintentos y modelo restante idéntico.
