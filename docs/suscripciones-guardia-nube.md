# Suscripciones — guardia de compatibilidad en la nube (candidato separado)
No aplicada a la nube real. Este PR es independiente de las funciones/UI de
Suscripciones; prepara un límite aditivo para una futura activación.

- Trigger BEFORE INSERT/UPDATE del JSON en `panel_state`: sólo observa
  OLD/NEW de la misma fila, no otras cuentas. Ausencia de namespace en un
  hogar legado sigue siendo válida.
- Si existe `settings.subscriptionsV1`, rechaza un modelo que lo omite,
  elimina contratos, altera el ancla/frecuencia, elimina o reescribe precios
  anteriores, borra pausas/cancelación/prueba o usa un libro inválido.
- Formato versionado, identidades de 128 bits, USD, fechas gregorianas,
  montos en centavos enteros o desconocido explícito; límites de contratos,
  términos, pausas y tamaño del texto. El cliente tiene un límite de
  caracteres más estricto, pues JSONB no representa exactamente el JSON
  serializado de JavaScript.
- SECURITY INVOKER, search_path fijo y sin nuevos permisos públicos. No crea
  tabla ni índice, no borra, no hace backfill, no altera RLS ni la comparación
  de revisión optimista. No cambia hogares v1 que no tengan el namespace.
- Un archivo/backup viejo no vuelve segura la eliminación del libro. El
  flujo de restauración/borrado intencional de contratos requerirá una
  confirmación específica y copia inspeccionada antes de habilitar CRUD.

## Verificación y aprobación
La migración fue creada con CLI local; SQL ensayado en PostgreSQL embebido
aislado con los roles/RPC/RLS y migraciones del repo, no con Supabase real.
CI debe aplicar **toda la cadena** en PostgreSQL desechable y ejecutar
`verify_subscription_book_guard.sql`. La nueva prueba comprueba inserción
legada, precio anexo válido, rechazo atómico de modelos incompletos o
historial modificado, rev antigua y autorización entre propietarios.
No poner etiqueta de migración aprobada ni unir hasta el sí expreso de
Axcel informado de que el trigger se aplicaría a su Supabase real.
Rollback no elimina datos; cualquier ajuste futuro será otra migración
hacia adelante. No habilitar interfaz/cargos/CRUD por este PR.

### Paridad de evidencia (revisión)
Los prefijos de precio y pausa conservan exactamente el orden histórico. La prueba inicial, incluida una ausencia explícita, y la fecha de archivo ya registrada no pueden reescribirse. La validación de texto usa los caracteres de borde de ECMAScript y longitud de valores escalares Unicode, igual que la versión local; nombres legítimos acentuados y emoji pasan. Se verifican intentos de insertar una pausa anterior, introducir una prueba retroactiva, borrar un archivo y nombres malformados sin alterar revisión del hogar. La migración sigue siendo aditiva y no está aplicada a la base real.
