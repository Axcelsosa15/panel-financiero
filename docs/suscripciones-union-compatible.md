# Suscripciones — etapa 3a: unión y guardia en el cliente
Candidato apilado, sin nuevas escrituras en producción. Completar la guardia
de la base antes de habilitar contratos o API/UI. No hay migración remota en
esta etapa.

La unión genérica de ajustes no decide el historial de un contrato. Se aísla
el libro antes de unir el resto del hogar:
- Distintas identidades en aparatos distintos se conservan en ambos órdenes;
  reintentar no crea duplicados. Claves globales inmutables no dependen del
  número local de cuenta.
- Cambios de campos independientes en el mismo contrato se unen; dos versiones
  incompatibles de precio, pausa, cancelación o metadato no se resuelven
  por el reloj ni a favor de un aparato. Se detiene la sincronización con
  explicación y se conservan ambos datos. Nunca se elimina un contrato
  porque falta en un dispositivo anterior, ni se cambia evidencia histórica.
- En la ruta rápida de mismo rev y en una descarga de dispositivo limpio del
  mismo dueño se comprueba preservación aun si no se llama a `mergeModels`.
  El rechazo no cambia la copia local ni escribe sobre la nube.
- No se altera la adopción de cuenta nueva o decisión explícita entre
  hogares distintos; no se mezclan identidades de propietarios.
- Cota del libro: 250.000 caracteres JSON, además del límite de contratos,
  términos y pausas. El previo se conserva si el libro crece demasiado.

## Pruebas
80 combinaciones de colisiones independientes, orden inverso/reintento,
conflictos atómicos, invalidación de evidencia y uniones de metadatos;
el modelo financiero no cambia. Caso Playwright con Supabase completamente
falso: un cliente anterior omite el libro en una revisión posterior y un
aparato limpio se niega a sobrescribirlo; una revisión válida se adopta;
una escritura local obsoleta en la misma revisión no borra el libro remoto.

## Siguiente guardia (no implementada aquí)
La RPC/trigger de `panel_state` debe preservar el libro frente a un cliente
antiguo y validar la creación de este namespace sin afectar hogares v1.
Hace falta prueba PostgreSQL desechable para INSERT/UPDATE, competencia de
revisión y RLS. No se cambia la base real ni se habilitan escrituras de UI
hasta autorización expresa de la nueva migración y comprobación de recuperación.
