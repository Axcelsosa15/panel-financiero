# Plan de corrección · Panel Financiero

- **Commit auditado:** `main` `a8a6fb86b0ffdd4f01b08573503414f7c6066248` (30 dic 2026).
- **De dónde sale:** los 114 hallazgos de [`master-audit-100.md`](master-audit-100.md). Cada fila enlaza por ID al detalle, con su arreglo, sus criterios de aceptación y la prueba que lo cierra.
- **Cómo se ordenó:** primero lo que cambia el dinero, luego lo que daña datos, y al final lo de forma. Dentro de cada fase cuentan las dependencias, luego la severidad y luego la puntuación. Un hallazgo fácil no sube por ser fácil.
- **Esfuerzo:** S = una tarde · M = uno o dos días · L = una semana o más. Hay 80 de esfuerzo S y 34 de esfuerzo M. Ninguno salió L por separado; el único que se vuelve L es ligar por id en la fase 3, si decides hacerlo.

## Reglas para ejecutar este plan

Son las reglas que ya tiene el repo (`AGENTS.md`, `CLAUDE.md`), aplicadas a esta lista:

1. **Un hallazgo por PR**, con su prueba en la suite `server/verify-<area>.js` que nombra el detalle. La prueba se escribe primero y tiene que fallar antes del arreglo.
2. **Nunca se debilita una prueba para que pase.** La única prueba que hay que cambiar a propósito es la de PF-AUDIT-022, y va en el mismo PR que PF-AUDIT-001, con el valor correcto calculado a mano.
3. **Carriles:** según `AGENTS.md`, lo de reglas y cálculos (`server/`, `src/clientStore.js`, `src/sync/`, los `.js` de lógica) es de Codex en borrador. Las pantallas (`.jsx`, `.css`) son de Claude. Las fases 1 a 5 son casi todas de cálculo.
4. **Migraciones:** ningún arreglo de las fases 1 a 7 necesita una migración de Supabase. En la fase 8, PF-AUDIT-057, PF-AUDIT-079 y PF-AUDIT-082 cambian funciones o reglas de la base y sí la necesitan, y PF-AUDIT-049 solo si eliges ampliar la regla en vez de corregir el cliente. Recuerda que unir una migración a `main` la aplica sola a tu Supabase real: cada una va sola, con la etiqueta `migracion-aprobada` puesta solo con tu sí.
5. **No se quita ninguna pestaña ni función, y no se cambia el diseño.** Ningún arreglo de esta lista lo pide.
6. **Antes de cada fase**, vuelve a correr `npm test` completo, y cada PR espera su `verify` en verde.

## Pasos que son tuyos, fuera de este plan

- **Proteger `main`** exigiendo `verify`, `backend` y `migration-guard` (TD2, abierto desde el 21 dic). Hoy un PR puede unirse con el CI en rojo, y PF-AUDIT-048 muestra que la etiqueta de migración no se ata a un contenido.
- **Cerrar el registro de cuentas en Supabase** (A13). Hace inofensivo PF-AUDIT-079.
- **Decidir si las categorías, los renglones y las deudas se ligan por id** (TD21). Cambia la fase 3 de varios arreglos S a una sola tarea grande.
- **Decidir si la versión local con SQLite sigue viva** (TD8). Si no, PF-AUDIT-071 se cierra solo.
- **Probar en tu iPhone** los 8 hallazgos marcados Sospecha y la fase 7.

## Resumen por fase

| Fase | Hallazgos | P0 | P1 | P2 | P3 | Qué consigue |
|---|---:|---:|---:|---:|---:|---|
| Fase 1 · Una sola cifra de lo que debes y lo que tienes | 8 | 1 | 4 | 3 | 0 | El patrimonio y el saldo de las deudas cuadran después de cada pago |
| Fase 2 · Lo que se aparta y lo que se proyecta | 11 | 0 | 1 | 7 | 3 | Cheque, Disponible y el pronóstico apartan lo justo |
| Fase 3 · Vínculos por nombre | 7 | 0 | 3 | 4 | 0 | Renombrar o borrar ya no mueve dinero de lugar |
| Fase 4 · Integridad, importación y sincronización | 24 | 0 | 2 | 14 | 8 | Sin duplicados al importar ni al sincronizar |
| Fase 5 · Coherencia entre pantallas | 23 | 0 | 1 | 10 | 12 | La misma cifra en todas las pantallas |
| Fase 6 · Pruebas y errores | 6 | 0 | 0 | 3 | 3 | El CI ve lo que hoy no ve |
| Fase 7 · iPhone y pantallas | 19 | 0 | 0 | 4 | 15 | El iPhone sin fricciones |
| Fase 8 · Backend, seguridad y privacidad | 10 | 0 | 0 | 2 | 8 | Backend más cerrado y registros sin datos |
| Fase 9 · Rendimiento, arquitectura y documentos | 6 | 0 | 0 | 2 | 4 | Menos costo por guardado y documentos al día |
| **Total** | **114** | **1** | **11** | **49** | **53** | |

## Fase 1 · Una sola cifra de lo que debes y lo que tienes

Arregla el P0 y los errores que cambian el patrimonio o el saldo de una deuda. Va primero porque PF-AUDIT-004, 005, 008 y 093 se apoyan en la misma regla, y porque la prueba PF-AUDIT-022 tiene que cambiar en el mismo PR que PF-AUDIT-001.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-001 | Pagar una deuda baja el patrimonio y el Simulador sigue usando el saldo de antes del pago | P0 | 76.2 | M | Medio | — |
| 2 | PF-AUDIT-022 | La suite verde exige el patrimonio neto con el pago de deuda restado dos veces | P2 | 40.8 | S | Bajo | va en el mismo PR que PF-AUDIT-001 |
| 3 | PF-AUDIT-004 | Pagar la tarjeta con «Transferir» no cuenta como pago: la deuda sale atrasada y el patrimonio baja | P1 | 60.8 | M | Medio | PF-AUDIT-001 |
| 4 | PF-AUDIT-008 | Un ingreso (reembolso) anotado en una tarjeta sube lo que se debe en vez de bajarlo | P1 | 53.0 | S | Bajo | PF-AUDIT-001 (misma regla de saldo de tarjeta) |
| 5 | PF-AUDIT-005 | Anotar un ahorro baja el patrimonio neto en el monto ahorrado | P1 | 57.5 | S | Bajo | PF-AUDIT-001 |
| 6 | PF-AUDIT-024 | Los mínimos de deudas ya saldadas siguen inflando el ratio deuda/ingreso y la alerta del 36 % | P2 | 40.0 | S | Bajo | — |
| 7 | PF-AUDIT-106 | Pagar una deuda atrasada resta el pago dos veces: paga $300 de $600 atrasados y queda «atrasada · $0» | P1 | 64.5 | M | Medio | — |
| 8 | PF-AUDIT-093 | Cambiar el «Tipo» de una tarjeta en Cuentas desliga su deuda y pasa lo que se debe a dinero, sin confirmar | P2 | 52.0 | S | Bajo | PF-AUDIT-004 |


## Fase 2 · Lo que se aparta y lo que se proyecta

Cheque, Disponible y pronóstico. Depende de la fase 1 porque todos leen el saldo de la deuda.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-011 | Una deuda con cuotas a medida y meses de atraso no aparta el atraso en Cheque ni en Para gastar | P1 | 50.8 | S | Medio | — |
| 2 | PF-AUDIT-023 | Cheque y el pronóstico reservan el mínimo de cada deuda 13 meses aunque la deuda se liquide antes | P2 | 40.2 | M | Medio | PF-AUDIT-001 |
| 3 | PF-AUDIT-028 | Atraso, pago sugerido y reserva de Cheque no se limitan al saldo de la deuda | P2 | 37.5 | S | Bajo | PF-AUDIT-001 |
| 4 | PF-AUDIT-026 | El pronóstico 30/60/90 y Cheque no apartan el pago extra mensual que el Simulador da por hecho | P2 | 39.0 | M | Medio | PF-AUDIT-001 |
| 5 | PF-AUDIT-018 | «Disponible» resta los gastos guardados hasta el cobro y también cada gasto que ya anotas | P2 | 42.2 | M | Medio | — |
| 6 | PF-AUDIT-027 | Dos fórmulas de plazo de deuda: Pasivos usa el pago del mes como cuota fija y no coincide con el Simulador | P2 | 38.0 | S | Bajo | PF-AUDIT-001 |
| 7 | PF-AUDIT-056 | Simulador: cuando un mínimo no cubre el interés, «Solo mínimo» y «Ahorro» dan una razón equivocada | P3 | 17.5 | S | Bajo | PF-AUDIT-027 |
| 8 | PF-AUDIT-059 | Con APR empatado, «Mayor APR · conviene pagarla primero» señala otra deuda que la que ataca el Simulador | P3 | 16.5 | S | Bajo | PF-AUDIT-038 |
| 9 | PF-AUDIT-038 | Con «Bola de nieve» guardada, la señal «Avance en la deuda» sigue diciendo «Foco <mayor APR>» | P2 | 31.5 | S | Bajo | — |
| 10 | PF-AUDIT-030 | «Meses que cubre el fondo» usa el gasto de pocos días como si fuera un mes completo | P2 | 36.8 | S | Medio | — |
| 11 | PF-AUDIT-108 | Conciliación: «El disponible es provisional … ($X)» suma ingresos y gastos sin cuenta como si tuvieran el mismo signo | P3 | 18.2 | S | Bajo | — |


## Fase 3 · Vínculos por nombre

Primero el freno barato: filtrar por sección al renombrar y al contar pagos (S). El arreglo de fondo, ligar por id, es TD21: necesita una migración del modelo y tu decisión, y entonces este bloque se vuelve una sola tarea M o L.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-003 | Renombrar una categoría o una deuda arrastra movimientos de otra sección con el mismo nombre | P1 | 62.0 | S | Medio | decisión TD21 |
| 2 | PF-AUDIT-010 | Un gasto variable, fijo o de ahorro con el nombre de una deuda cuenta como pago de esa deuda | P1 | 52.0 | M | Medio | cambia `verify-ledger-rules.js:161-177` |
| 3 | PF-AUDIT-009 | Renombrar un renglón de Límites deja sus gastos «sin línea» y el renglón en $0 | P1 | 52.2 | M | Medio | decisión TD21 |
| 4 | PF-AUDIT-020 | Borrar una deuda deja vivos sus previstos y pagos; una deuda nueva con el mismo nombre hereda el historial | P2 | 41.5 | M | Medio | PF-AUDIT-003 |
| 5 | PF-AUDIT-025 | Topes de día/semana huérfanos al borrar el renglón o la categoría: siguen en Hoy y bloquean borrar la cuenta | P2 | 39.2 | S | Bajo | PF-AUDIT-009 |
| 6 | PF-AUDIT-033 | Renombrar una categoría en un aparato y anotar con el nombre viejo en otro deja gastos huérfanos sin aviso | P2 | 35.0 | M | Medio | PF-AUDIT-003 |
| 7 | PF-AUDIT-016 | Quitar una cuenta de inversión cambia sus metas a «todo el portafolio» sin avisar | P2 | 44.0 | S | Medio | — |




## Fase 4 · Integridad, importación y sincronización

Evita duplicados y pérdidas. Cada uno va en su PR y con su prueba de unión.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-002 | Subida confirmada con respuesta perdida y una edición después duplican deudas, renglones y categorías | P1 | 62.8 | M | Alto | — |
| 2 | PF-AUDIT-006 | Reimportar un extracto que empieza o termina el mismo día que el anterior duplica el cargo que el banco reescribió | P1 | 55.0 | S | Bajo | — |
| 3 | PF-AUDIT-012 | Extracto de tarjeta Chase: todos los pagos a la tarjeta se descartan por «el signo contradice el tipo» | P2 | 50.8 | S | Medio | — |
| 4 | PF-AUDIT-013 | «Reemplazar todo» (importar JSON) se une con la nube en vez de reemplazarla si el aparato está atrasado | P2 | 47.2 | M | Medio | — |
| 5 | PF-AUDIT-014 | Borrar el pago de un previsto y anotar otro gasto lo vuelve a marcar pagado (id reutilizado) | P2 | 46.8 | S | Bajo | — |
| 6 | PF-AUDIT-032 | Reglas del banco y topes editados en dos aparatos: se descarta la lista entera de uno de los dos | P2 | 35.2 | M | Medio | — |
| 7 | PF-AUDIT-040 | Con el almacenamiento casi lleno, guardar falla aunque se podría soltar la base de sincronización; el mensaje pide borrar movimientos | P2 | 30.5 | S | Bajo | — |
| 8 | PF-AUDIT-037 | Borrar algo que ya no existe «funciona», dice «Se quitó…» y pisa el Deshacer del borrado real | P2 | 32.2 | S | Bajo | — |
| 9 | PF-AUDIT-052 | «Usar lo descartado» pisa un valor editado después del choque y el aviso sigue mostrando el valor viejo | P3 | 22.5 | S | Bajo | — |
| 10 | PF-AUDIT-058 | Crear la misma categoría en dos aparatos sin conexión deja dos categorías iguales | P3 | 17.0 | S | Bajo | — |
| 11 | PF-AUDIT-050 | Tipos sin normalizar al cargar, restaurar o importar: montos en texto y nombres no textuales dan cifras distintas o rompen pantallas | P3 | 26.8 | M | Medio | — |
| 12 | PF-AUDIT-039 | Semana/Día «Agregar movimiento» repite la hora de cuando se abrió la pantalla | P2 | 31.5 | S | Bajo | — |
| 13 | PF-AUDIT-041 | Fechas y horas se guardan en cada tecla y aceptan años intermedios como 0202 | P2 | 30.0 | M | Medio | — |
| 14 | PF-AUDIT-067 | El CSV exportado no lleva BOM y Excel muestra las tildes rotas | P3 | 11.8 | S | Bajo | — |
| 15 | PF-AUDIT-085 | Importar el banco: un cargo asentado 4 días o más después de anotarlo a mano entra como nuevo y queda duplicado | P2 | 47.0 | M | Medio | PF-AUDIT-006 |
| 16 | PF-AUDIT-086 | Copias del día en IndexedDB: tras el tope de 10 s una escritura tardía sobrevive al cierre de sesión y pisa una copia más nueva | P3 | 23.0 | M | Medio | — |
| 17 | PF-AUDIT-087 | Un 401 «JWT expired» al subir no intenta renovar la sesión y manda a salir de la cuenta | P3 | 14.0 | S | Bajo | — |
| 18 | PF-AUDIT-104 | «Quitar» y «Marcar pagado» en lote se aplican a medias si falla una fila, y el reintento falla siempre | P2 | 45.0 | M | Medio | — |
| 19 | PF-AUDIT-105 | Captura rápida y Gasto rápido crean un mes plan duplicado de un mes que ya existe como «Hist …» | P2 | 44.5 | M | Medio | — |
| 20 | PF-AUDIT-095 | Borrar en Mes el mes elegido en «Mes a ver» deja el panel sin mes activo y todo en $0 | P2 | 41.5 | S | Bajo | — |
| 21 | PF-AUDIT-100 | Categorías: renombrar acepta un nombre que solo cambia mayúsculas, y el uso mezcla nombres que Presupuesto separa | P2 | 36.0 | S | Medio | PF-AUDIT-058 |
| 22 | PF-AUDIT-103 | Renombrar un método de pago no actualiza las vistas guardadas que filtran por él: la vista queda vacía en silencio | P3 | 27.5 | S | Bajo | — |
| 23 | PF-AUDIT-101 | «Borrar todos los datos» también borra el nombre del hogar, las categorías propias y los ajustes, y el aviso no lo dice | P3 | 17.8 | S | Bajo | — |
| 24 | PF-AUDIT-109 | La actualización automática recarga sola y borra formularios a medio llenar que no avisan de su borrador (Capital, Retos, Reglas, Horario de cierre…) | P2 | 34.2 | M | Bajo | — |

## Fase 5 · Coherencia entre pantallas

El mismo dato con la misma cifra en Hoy, Próximos, avisos, widget, Etapas, Fondeo y Anual.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-007 | Fondeo: marcar «Quemada» una cuenta que ya cobró borra su pago del neto y la cuenta como fallida | P1 | 53.5 | S | Bajo | — |
| 2 | PF-AUDIT-015 | Widget y push «deuda vence en 3 días» avisan de una deuda ya pagada y tapan la que sigue pendiente | P2 | 44.2 | S | Bajo | PF-AUDIT-001 |
| 3 | PF-AUDIT-031 | «Semana: Lunes a domingo» no cambia la semana de Hoy ni del widget: tres cifras de semana el mismo día | P2 | 36.0 | M | Medio | — |
| 4 | PF-AUDIT-021 | «Promedio de N meses» de Movimientos incluye el mes en curso y no cuadra con Anual | P2 | 41.0 | S | Bajo | — |
| 5 | PF-AUDIT-019 | Los recurrentes («Repetir cada mes») no aparecen en Próximos, Pagos fijos, Calendario ni Liquidez | P2 | 42.0 | M | Medio | — |
| 6 | PF-AUDIT-034 | Hoy «Lo próximo» muestra $0 para un previsto ya apartado y lo pone delante de un pago real | P2 | 34.2 | S | Bajo | — |
| 7 | PF-AUDIT-029 | El ajuste «Próximos N días» recorta en silencio Hoy, Calendario, Liquidez 14 días y Deudas | P2 | 37.2 | M | Medio | — |
| 8 | PF-AUDIT-042 | «Ocultar 24 h» y «Marcar leído» se pierden a medianoche en avisos cuyo texto no cambió | P2 | 25.0 | S | Medio | — |
| 9 | PF-AUDIT-036 | Etapas › Protección manda a Ahorros, pero su criterio no lee Ahorros | P2 | 33.5 | S | Bajo | — |
| 10 | PF-AUDIT-053 | Etapas «4 semanas sin déficit» falla siempre en la semana de la renta con cobro semanal | P3 | 22.5 | S | Bajo | — |
| 11 | PF-AUDIT-051 | Dos reglas distintas de «día impulsivo»: Patrones y Hábito no cuadran con los gastos con emoción | P3 | 22.8 | S | Bajo | — |
| 12 | PF-AUDIT-055 | Futuro › Planificar: «Previsto», «Ya apartado» y «Falta apartar» no cuadran entre sí | P3 | 17.8 | S | Bajo | — |
| 13 | PF-AUDIT-060 | Capital › Cuentas de inversión: la fila «Total» no suma las posiciones sin cuenta | P3 | 16.5 | S | Bajo | — |
| 14 | PF-AUDIT-054 | Anual: la gráfica «Gastos» no incluye los pagos de deuda y no cuadra con el flujo | P3 | 20.5 | S | Bajo | — |
| 15 | PF-AUDIT-064 | Alerta «Gasto del mes por encima del ingreso» cuando el gasto es exactamente igual al ingreso | P3 | 14.0 | S | Bajo | — |
| 16 | PF-AUDIT-062 | Hoy › Cierre: el día propuesto no cambia al pasar el corte de las 5 AM | P3 | 16.0 | S | Bajo | — |
| 17 | PF-AUDIT-089 | Movimientos «Esta semana» solo mira el mes activo: los días 1–6 pierde los gastos del mes anterior | P2 | 29.4 | M | Medio | — |
| 18 | PF-AUDIT-092 | Un reto por categoría da «logrado» sin avisar que hay gastos sin categoría en su ventana | P3 | 27.0 | S | Bajo | — |
| 19 | PF-AUDIT-099 | Presupuesto › Mes: «Lo que más se pasó» ignora las líneas por semana aunque el total del mes sí las cuenta | P2 | 34.0 | S | Bajo | — |
| 20 | PF-AUDIT-098 | Semana 4 clásica dice «$300 más que la semana 3» con el mismo gasto diario: compara 10 días contra 7 | P3 | 21.0 | S | Bajo | — |
| 21 | PF-AUDIT-096 | Balance › Composición: con sobregiro la leyenda dice «Líquido $0» mientras la tarjeta de arriba dice −$200 | P3 | 20.5 | S | Bajo | — |
| 22 | PF-AUDIT-107 | Salud de los datos cuenta como «Deuda incompleta» una deuda ya saldada que solo no tiene APR o día límite | P3 | 21.5 | S | Bajo | — |
| 23 | PF-AUDIT-110 | Widget «Tu meta»: una meta al 99.5 %–99.99 % se da por cumplida y el widget muestra otra | P3 | 19.8 | S | Bajo | — |

## Fase 6 · Pruebas y errores

Que el CI vea lo que hoy no ve, y que ningún fallo se pierda en silencio.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-035 | 21 suites de navegador nunca corren en CI y la guardia de registro las da por registradas | P2 | 34.0 | M | Medio | — |
| 2 | PF-AUDIT-017 | Un fallo al guardar se pierde sin aviso si otra acción entra en la cola antes de mostrarse | P2 | 43.2 | S | Medio | — |
| 3 | PF-AUDIT-043 | Si una pantalla falla en Hoy, el único ErrorBoundary deja la app sin salida a otra pestaña ni al respaldo | P2 | 24.8 | M | Medio | necesita navegador para confirmarse |
| 4 | PF-AUDIT-077 | Prueba que no puede fallar: «client requires replace» lanza y atrapa su propio error | P3 | 6.5 | S | Bajo | — |
| 5 | PF-AUDIT-068 | El chequeo de tipos no mira los 139 archivos .jsx ni los nulos | P3 | 11.2 | M | Bajo | — |
| 6 | PF-AUDIT-065 | Los errores de la nube llegan en inglés crudo a la tarjeta de sincronización | P3 | 12.0 | S | Bajo | — |




## Fase 7 · iPhone y pantallas

Casi todo es de esfuerzo S. Hay que confirmarlo en tu iPhone: aquí no hubo navegador.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-044 | Falta `viewport-fit=cover` y en el iPhone las zonas seguras del CSS valen 0 | P2 | 23.5 | S | Medio | confirmar en el iPhone |
| 2 | PF-AUDIT-045 | Excel y CSV sueltan el archivo enseguida y en iPhone la descarga puede salir vacía | P2 | 23.0 | S | Bajo | confirmar en el iPhone |
| 3 | PF-AUDIT-072 | Tres campos de dinero abren el teclado equivocado en el iPhone | P3 | 10.0 | S | Bajo | — |
| 4 | PF-AUDIT-075 | Centro de avisos muestra la hora de regreso en formato de 24 horas | P3 | 7.0 | S | Bajo | — |
| 5 | PF-AUDIT-070 | Letra de 10 a 11 px y botones de 40 px en el teléfono | P3 | 11.0 | S | Bajo | — |
| 6 | PF-AUDIT-061 | Doble toque en «Agregar ingreso» o «+ Agregar a …» crea dos filas vacías | P3 | 16.0 | S | Bajo | — |
| 7 | PF-AUDIT-076 | «Registrar varios gastos» declara una tabla sin celdas para el lector de pantalla | P3 | 7.0 | S | Medio | — |
| 8 | PF-AUDIT-063 | El aviso para «0.005» sugiere escribir «0005», es decir $5.00 | P3 | 15.0 | S | Bajo | — |
| 9 | PF-AUDIT-081 | Los 6 errores `exhaustive-deps` de la línea base: uno hace saltar Capital tras cada guardado | P3 | 5.5 | S | Bajo | — |
| 10 | PF-AUDIT-090 | Metas › Próximos e Ideas: con `#plan-N` en la dirección, cada guardado reabre ese previsto y cierra el que estás editando | P2 | 24.0 | S | Bajo | — |
| 11 | PF-AUDIT-091 | Organizar › Movimientos: con `#mov-N` en la dirección, cada guardado devuelve el filtro a «Todo el mes» | P3 | 15.0 | S | Bajo | — |
| 12 | PF-AUDIT-088 | «Tus datos» mide el espacio contra la cuota del navegador en GB, no contra los ~5 MB de localStorage donde vive el hogar | P3 | 13.5 | S | Bajo | — |
| 13 | PF-AUDIT-102 | Cancelar la confirmación de un renombre deja la celda en rojo con «No guardado. cancelado» y un borrador sucio | P2 | 21.8 | S | Bajo | — |
| 14 | PF-AUDIT-094 | Cuentas › «Detalle de actividad por cuenta» muestra la hora en 24 h («14:30») y no en AM/PM | P3 | 12.5 | S | Bajo | — |
| 15 | PF-AUDIT-097 | Día clásico: el filtro «Transferencias» siempre da «Sin coincidencias» aunque haya una transferencia ese día | P3 | 11.0 | S | Bajo | — |
| 16 | PF-AUDIT-111 | Excel exportado: el APR sale como fracción (0.2499), la hora en 24 h y la fecha de cada exclusión en UTC | P3 | 15.0 | S | Bajo | — |
| 17 | PF-AUDIT-112 | Vistas guardadas no guardan ni restablecen los widgets ocultos de Cuentas ni los grupos cerrados de Estructura | P3 | 13.8 | S | Bajo | — |
| 18 | PF-AUDIT-113 | El historial de cambios de pagos dice «Se guarda solo en este navegador», pero se sincroniza con el hogar | P3 | 8.2 | S | Bajo | — |
| 19 | PF-AUDIT-114 | Estructura de cuentas: tocar una cuenta con identidad por confirmar dice que la tabla de Cuentas está quitada, aunque esté visible | P3 | 9.8 | S | Bajo | — |

## Fase 8 · Backend, seguridad y privacidad

Nada de esto expone tus datos a otras personas. Algunos tocan migraciones: cada una necesita la etiqueta `migracion-aprobada` con tu sí.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-049 | Un fallo con origen «trazabilidad» bloquea la subida de todo el registro de fallos a la nube | P2 | 17.5 | S | Bajo | — |
| 2 | PF-AUDIT-048 | La guardia de migraciones acepta commits nuevos tras el sí y no detecta UPDATE masivo ni aflojar RLS | P2 | 20.0 | M | Bajo | TD2 (proteger main) |
| 3 | PF-AUDIT-074 | La redacción de fallos deja pasar montos enteros, nombres y tokens no JWT; en `pila` el mensaje va sin tapar | P3 | 7.8 | S | Bajo | — |
| 4 | PF-AUDIT-073 | Al salir de la cuenta el aparato sigue recibiendo los avisos push de esa cuenta | P3 | 8.0 | S | Bajo | — |
| 5 | PF-AUDIT-082 | El token del widget expone nombre y saldo de la próxima deuda y de la meta, aunque la migración dice «solo totales» | P3 | 4.5 | S | Bajo | — |
| 6 | PF-AUDIT-079 | Con el registro abierto, cualquier cuenta puede usar `ritmo-push` para hacer POST a cualquier URL y llenar `ritmo_snapshot` | P3 | 5.8 | S | Bajo | A13 (registro abierto) |
| 7 | PF-AUDIT-069 | `ritmo-push` lee el rol del JWT sin verificar la firma y no reconoce las claves `sb_secret_…` | P3 | 11.0 | M | Medio | ajuste de despliegue de `ritmo-push` |
| 8 | PF-AUDIT-083 | La CSP deja enviar datos a cualquier proyecto `*.supabase.co`, no solo al del panel | P3 | 2.0 | S | Bajo | — |
| 9 | PF-AUDIT-057 | Volver a una versión guardada anterior al libro de Suscripciones o a un pago parcial vinculado falla siempre | P3 | 17.5 | M | Medio | pantalla futura de Suscripciones |
| 10 | PF-AUDIT-066 | Un hogar grande choca con el tope de 4 MB de la nube antes que con el del navegador, sin aviso previo | P3 | 12.0 | S | Bajo | — |




## Fase 9 · Rendimiento, arquitectura y documentos

Mejoras de fondo que no cambian cifras.

| Orden | ID | Qué arreglar | Sev. | Punt. | Esfuerzo | Riesgo | Depende de |
|---:|---|---|---|---:|---|---|---|
| 1 | PF-AUDIT-046 | Cada guardado relee, re-serializa y recalcula el hogar entero | P2 | 21.2 | M | Medio | — |
| 2 | PF-AUDIT-047 | El arranque carga 1.59 MB de JavaScript y 461 KB de CSS en un solo bloque | P2 | 20.5 | M | Medio | — |
| 3 | PF-AUDIT-071 | Los dos almacenes ya divergen: el servidor local crea movimientos sin `creationId` | P3 | 10.5 | M | Medio | decisión TD8 |
| 4 | PF-AUDIT-080 | Los colores del diseño nuevo se definen tres veces con valores distintos | P3 | 5.5 | M | Medio | — |
| 5 | PF-AUDIT-084 | Código muerto con prueba propia: `src/strategicScenarios.js` y exportaciones sin uso | P3 | 1.8 | S | Bajo | — |
| 6 | PF-AUDIT-078 | Documentación desactualizada: cifras viejas, deuda ya pagada, migraciones sin registrar y botones que no existen | P3 | 6.0 | S | Bajo | — |
