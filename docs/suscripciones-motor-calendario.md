# Suscripciones — etapa 1: calendario puro
Estado: candidato técnico; **no interfaz, almacenamiento, sincronización, pago ni cambio en producción**.
Se basa en planificación Suscripciones 2.0 y usa las fechas civiles validadas
del proyecto. Las frecuencias comunes se contrastan contra el recurrente
existente; no se altera su comportamiento ni se añade otro libro mayor.

## Contrato de lectura
- `creationId` global estable (32 hex minúsculas), moneda USD explícita.
- `anchorDate` fecha civil e intervalo fijo (`week`, `month`, `year`;
  `intervalCount` entero positivo acotado). El calendario recorta al último
  día del mes: `calendarPolicy: "last-day"` debe venir explícita. 31 enero
  → último de febrero → 31 marzo; anual 29 febrero recupera el ancla en
  el próximo año bisiesto. Nunca 168 horas del reloj local.
- `terms` ordenados por fecha efectiva única; `amountMinor` entero en
  centavos, incluido 0 explícito o `null` desconocido. La ausencia de
  fecha aplicable se presenta como incógnita, no como cero.
- `cancelAt` excluye desde esa fecha; `pauses` intervalos [from,until)
  sin solapamiento, `until:null` pausa abierta. `trialUntil` separa cargos
  potenciales anteriores de obligaciones programadas; ninguno es gasto real.
- Consulta `subscriptionForecast(contract,{from,to})`, intervalo
  [from,to) de hasta 3660 días. Las claves `creationId:cycle` preservan
  identidad sin importar rango, precio, pausas ni cambios de consulta.
  Se informa importe conocido, desconocidos y potencial de prueba por separado.
- `subscriptionReference(contract,asOf)` convierte el término vigente a
  referencia anual (52/semanal, 12/mensual o 1/anual, dividido por intervalo);
  mensual y reserva semanal se redondean independientemente desde una fracción
  exacta mediante BigInt. No es forecast de caja. El pronóstico real cuenta
  53/27 cobros si ocurre, conserva los cambios de precio y nunca disminuye
  obligaciones por falta de ingreso.

## Límites
La etapa no adopta fijos, no asigna pagos, no crea borradores, no confirma
cargos, no modifica `recurring` ni el modelo. Antes de integrar escribir
contratos, validar compatibilidad de clientes y referencias de sync. La
frecuencia/ancla es inmutable para una identidad de calendario; cambios de
frecuencia y reprogramación de ciclo necesitan capa posterior explícita con
identidades estables. No usar estos resultados como obligación real hasta
resolver adopción/reconciliación y duplicados. USD es la única moneda; otras
se rechazan, nunca tipos de cambio ficticios. Pausas y trial se tratan como
fechas efectivas, no como confirmación de un proveedor.

## Pruebas
La suite existente `verify-recurring` invoca casos nuevos aislados: calendario,
límite de rango, precios y centavos, 400 oráculos de barrido por día civil,
paridad de recurrencias antiguas, claves invariantes y ausencia de mutación.
