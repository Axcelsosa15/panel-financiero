# Suscripciones — etapa 2: modelo validado, importación y SQLite local
Estado: candidato apilado sobre el motor de calendario; **sin escritores de
UI, API de CRUD ni sincronización habilitada**. No migración Supabase.

## Riesgo demostrado antes de editar
Con un hogar generado por `initialData` y base SQLite temporal se probó la
implementación original: una colección nueva de nivel superior desaparecía al
normalizar el respaldo; un campo nuevo en Ajustes sobrevivía al importador
web pero desaparecía al guardar y leer SQLite.
Resultado observado en ee4f9cb:
`topLevelPreserved=false; settingsImportExact=true; sqliteRoundTripExact=false`.
Por ello no se habilitan contratos en producción mientras haya clientes
capaces de omitir su evidencia.

## Contrato candidato
- `settings.subscriptionsV1` = {version: 1, contracts: { [creationId]: contract }}.
  Se separa del ledger; usar mapa con identidad global de 32 hex evita que
  IDs numéricos simultáneos representen dos contratos como si fueran uno.
- Calendario/moneda/fechas y centavos reutilizan etapa 1. Nombre requerido,
  proveedor/notas/categoría opcionales, prioridad explícita, cuenta preferida
  por `accountCreationId` estable (no por nombre ni número local).
  Resolver cuenta o fijo en la etapa siguiente: este candidato nunca asigna
  finanzas por parecido y no afecta cálculos existentes.
- Campo ausente significa versión previa; libro presente pero inválido debe
  fallar explícitamente, no convertirse en un conjunto vacío.
- Nuevos precios se anexan con fecha efectiva estrictamente posterior y no
  retroactiva. El ancla y frecuencia de identidad existente permanecen;
  precio, pausa y cancelación históricos no se sustituyen a ciegas.
- La importación valida el campo explícitamente, rechaza top-level mal
  ubicado y bloquea reemplazos que omiten un contrato o reescriben su
  evidencia. SQLite añade una columna JSON local no destructiva y revalida
  dentro de la transacción, antes de borrar tablas.
  Un hogar con sólo contratos (o evidencia ilegible) nunca se considera
  vacío para elección de nube o respaldo diario.
- Los archivos descargados con el campo usan `formatVersion:2`; la versión
  viva del hogar sigue en 1. Los respaldos existentes sin libro siguen
  v1. El nuevo importador exige libro en archivo v2 y lo valida; un cliente
  anterior no admite v2, evitando que SQLite antiguo lo importe y lo pierda.
  Un archivo de recuperación no borra detalles aunque estén dañados.

## Pendiente antes de permitir escrituras
- Guardar y recuperar con sincronización real sólo tras un merge por
  identidad con conflictos explícitos. La unión genérica de settings no
  preserva por sí sola la semántica temporal.
- Una nueva migración aditiva de guardia de compatibilidad de `panel_commit`
  debe rechazar pérdida de libro/evidencia por clientes viejos; test backend
  desechable, RLS, revisión y autorización separada antes de unir.
- Definir restauración, reset, archivo/reanudación, conflictos y rollback
  del libro; una sustitución con datos incompletos está bloqueada hasta tener
  un flujo de inspección específico. El antiguo binario SQLite no debe abrir
  un archivo con contratos, y no se promete compatibilidad de downgrade.
- Todavía no hay UI, API de CRUD, reserva, pago, adopción de fijo, integración
  de pronóstico, alertas ni conciliación. Ningún dato real utilizado.

## Validación sintética
La suite `verify-recurring` ejecuta casos de libro: nuevo precio no muta el
origen, rechazo de entrada inválida/versión, referencia estable, respaldo v1
y v2, bloqueo de respaldo viejo, importaciones/SQLite/cliente en memoria
atómicos y `compute` idéntico al hogar sin suscripciones. No tocar la base real.
