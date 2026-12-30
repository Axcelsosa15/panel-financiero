# Auditoría profunda · Panel Financiero

- **Commit auditado:** `main` `a8a6fb86b0ffdd4f01b08573503414f7c6066248` (30 dic 2026, 12:50 PM UTC, merge del #705). Todo número de línea de este informe se refiere a ese commit.
- **Fecha de la auditoría:** 30 dic 2026.
- **Modo:** solo auditoría. No se cambió código, no se tocó el Supabase real ni ningún dato real, no se unió ningún PR. Todas las pruebas usaron datos inventados, sobre copias desechables del repo y, para la base de datos, sobre un PostgreSQL 16 local y desechable con las 17 migraciones aplicadas.
- **Documentos de esta auditoría:** este informe (`master-audit-100.md`), [`financial-integrity.md`](financial-integrity.md), [`remediation-roadmap.md`](remediation-roadmap.md), [`quality-scorecard.md`](quality-scorecard.md) y [`audit-coverage.md`](audit-coverage.md).

## Resumen ejecutivo

**Se encontraron 114 problemas reales y distintos, y ninguno se agregó para llegar a 100.** De 95 candidatos en bruto de las rondas 1 a 3, la revalidación independiente rechazó 2 por ser comportamiento a propósito, y 11 se unieron con otros porque repetían la misma causa raíz. Eso dejó 84. La cuarta ronda cerró huecos de cobertura y agregó 8. La quinta revisó las páginas del panel clásico y los componentes sueltos, que nadie había auditado, y agregó 16; un candidato más de esa ronda se unió a PF-AUDIT-041 por tener la misma causa. La sexta leyó las últimas piezas sin revisar y agregó 6.

| Medida | Valor |
|---|---|
| Problemas confirmados (reproducidos o inequívocos en el código) | **104** |
| Sospechas pendientes de verificar (necesitan navegador o iPhone, o un ajuste de despliegue que no está en el repo) | **8** |
| Oportunidades de optimización | **2** |
| Por severidad | **P0: 1 · P1: 11 · P2: 49 · P3: 53** |
| Pruebas existentes en `main` | 210 suites en verde (`npm test`, 61.3 s). Una de ellas exige hoy un valor de patrimonio equivocado (PF-AUDIT-022). |
| Preparación para producción | **No está listo para que confíes en el patrimonio ni en las cifras de deudas.** Guardado, validación y acceso a la nube están bien. El riesgo está en las cuentas de dinero alrededor de las deudas y en el vínculo por nombre entre deudas, categorías y movimientos. Ver [`quality-scorecard.md`](quality-scorecard.md). |

**Por categoría**

| Categoría | Objetivo | Encontrados | P0 | P1 | P2 | P3 |
|---|---:|---:|---:|---:|---:|---:|
| Matemática y cálculos financieros | 15 | 21 | 1 | 4 | 8 | 8 |
| Lógica de negocio | 10 | 13 | 0 | 4 | 3 | 6 |
| Integridad y consistencia de datos | 10 | 18 | 0 | 1 | 13 | 4 |
| Backend y Supabase | 10 | 3 | 0 | 0 | 1 | 2 |
| UI/UX y calidad visual | 10 | 17 | 0 | 0 | 3 | 14 |
| Responsive y móvil | 8 | 4 | 0 | 0 | 2 | 2 |
| Rendimiento | 8 | 2 | 0 | 0 | 2 | 0 |
| Integración entre módulos | 8 | 7 | 0 | 1 | 6 | 0 |
| Persistencia, sincronización y offline | 7 | 11 | 0 | 1 | 6 | 4 |
| Arquitectura y deuda técnica | 5 | 6 | 0 | 0 | 0 | 6 |
| Seguridad y privacidad | 5 | 7 | 0 | 0 | 1 | 6 |
| Testing y manejo de errores | 4 | 5 | 0 | 0 | 4 | 1 |
| **Total** | **100** | **114** | **1** | **11** | **49** | **53** |

Matemática, Lógica, Integridad y UI superan su objetivo, porque es donde estaban los problemas. Backend, móvil y Rendimiento quedan por debajo por razones distintas. En Backend la revisión encontró poco: las políticas de acceso cubren todas las tablas, las migraciones aplican limpias y dos guardados a la vez dejan exactamente uno. En UI, móvil y rendimiento no se pudo abrir la app en un navegador, porque este entorno bloquea la descarga de Chromium. Esas categorías se revisaron leyendo el código y la build, y es probable que una revisión en el iPhone encuentre más. Ver [`audit-coverage.md`](audit-coverage.md).

**Módulos más problemáticos**

1. **Deudas** (Pasivos, Simulador, Cheque, pronóstico): 16 hallazgos, incluido el único P0 (PF-AUDIT-001, 004, 010, 011, 015, 020, 023, 024, 026, 027, 028, 038, 056, 059, 093, 106). El saldo de la deuda es un dato escrito a mano que los pagos no tocan, y cada pantalla lo corrige, o no, a su manera.
2. **Vínculos por nombre** (categorías, renglones de Límites, topes, deudas): 6 hallazgos (PF-AUDIT-003, 009, 010, 020, 025, 033). Renombrar o borrar algo arrastra o deja huérfanos otros registros. Es la deuda B7/TD21 de las auditorías anteriores, ahora con rutas concretas que mueven dinero.
3. **Sincronización entre aparatos**: 7 hallazgos (PF-AUDIT-002, 013, 032, 033, 040, 052, 058). La unión de tres vías funciona en lo que tiene `creationId` y falla en lo que no lo tiene: deudas, renglones, categorías y listas de ajustes.
4. **Hoy, Próximos, avisos y widget**: 6 hallazgos de cifras que no coinciden entre pantallas el mismo día (PF-AUDIT-015, 018, 029, 031, 034, 042).

**Riesgos financieros** (cifras que pueden llevarte a una mala decisión)

- El patrimonio baja con cada pago de deuda registrado, y el Simulador proyecta desde el saldo de antes del pago (PF-AUDIT-001). En el ejemplo: $650.00 en vez de $800.00, y 26 meses en vez de unos 3.
- Pagar la tarjeta con «Transferir» no cuenta como pago, y la deuda sale atrasada (PF-AUDIT-004). Cambiar el tipo de una tarjeta en Cuentas desliga su deuda sin preguntar y sin Deshacer (PF-AUDIT-093).
- Un reembolso en la tarjeta sube lo que debes (PF-AUDIT-008), y anotar un ahorro baja el patrimonio (PF-AUDIT-005).
- Pagar la mitad de un atraso lo deja en $0 y Cheque deja de apartar lo que falta (PF-AUDIT-106). Cheque tampoco aparta el atraso de una deuda con cuotas (PF-AUDIT-011), y en cambio reserva de más en deudas casi liquidadas (PF-AUDIT-023, PF-AUDIT-028).
- «Disponible» cuenta dos veces lo planeado (PF-AUDIT-018), y el mismo día salen tres cifras distintas de «semana» (PF-AUDIT-031).
- Fondeo pierde un pago ya cobrado si la cuenta se quema después (PF-AUDIT-007).

**Riesgos de pérdida o daño de información**

- Una subida confirmada cuya respuesta se pierde, más una edición después, duplica deudas, renglones y categorías (PF-AUDIT-002).
- Reimportar un extracto que se solapa en un día duplica un cargo (PF-AUDIT-006), y un cargo que el banco asienta 4 días o más después de anotarlo entra otra vez como nuevo (PF-AUDIT-085).
- «Reemplazar todo» se une con la nube en vez de reemplazarla si el aparato va atrasado (PF-AUDIT-013).
- Si editas las reglas del banco o los topes en dos aparatos, se pierde la lista de uno (PF-AUDIT-032).
- Un fallo al guardar puede desaparecer sin aviso (PF-AUDIT-017), y quitar o marcar pagados varios movimientos a la vez se aplica a medias si falla uno (PF-AUDIT-104).
- Si sale una versión nueva mientras llenas un formulario de Capital, Retos, Reglas u otros que no guardan borrador, la app se recarga sola y pierdes lo escrito (PF-AUDIT-109).
- Anotar con Gasto rápido en un mes que ya existe como «Hist» crea otro mes y el mismo mes queda partido en dos libros (PF-AUDIT-105).
- Si IndexedDB tarda más de 10 s, la copia del día de quien salió de la cuenta puede sobrevivir al borrado (PF-AUDIT-086, sospecha).

**Dependencias y bloqueos**

- PF-AUDIT-001 tiene que ir junto con PF-AUDIT-022, la prueba que hoy exige el valor equivocado. Si no, el arreglo sale rojo.
- PF-AUDIT-004, PF-AUDIT-005 y PF-AUDIT-008 dependen de la misma decisión que PF-AUDIT-001: una sola cifra de «lo que debes» y de «lo que tienes».
- Los vínculos por nombre se pueden frenar con un filtro por sección (esfuerzo S). El arreglo de fondo, ligar por id, es la deuda TD21 y necesita una migración del modelo. Esa decisión es tuya.
- Siguen abiertos de antes, fuera del alcance de esta auditoría: proteger `main` exigiendo `verify`, `backend` y `migration-guard` (TD2), y cerrar el registro de cuentas (A13). PF-AUDIT-048 y PF-AUDIT-079 dependen de eso.
- De las 8 sospechas, 6 necesitan un iPhone o un navegador con Chromium para cerrarse, y 2 (PF-AUDIT-069 y PF-AUDIT-087) dependen de cómo está desplegado tu Supabase.

**Evidencia de las pruebas realizadas**

- `npm test` completo en `a8a6fb8`: 210 suites en verde (61.3 s).
- Más de 140 archivos de prueba propios (escenarios y ayudantes) que ejecutan en Node los módulos reales con datos inventados: `server/finance.js`, `src/clientStore.js`, `src/sync/merge.js` y otros. Cada hallazgo confirmado trae en «Evidencia verificable» su entrada mínima y su salida real, para que se pueda repetir sin esos archivos.
- Base de datos: las 17 migraciones aplicadas en orden a un PostgreSQL 16 desechable. Los 12 `supabase/verify_*.sql` y los 2 scripts de concurrencia pasan. Encima, pruebas propias de restauración, registro de fallos y concurrencia.
- `npm run build:pages`, `npm run lint` (línea base: 84 errores) y `npm run typecheck` (148 errores), solo para medir.
- Revalidación: dos revisores independientes volvieron a correr las pruebas e intentaron tumbar cada hallazgo de las rondas 1 y 2. Rechazaron 2, bajaron la severidad de 15 y corrigieron números de línea. Las rondas 3 y 6 las revalidé yo, volviendo a correr sus pruebas. Las rondas 4 y 5 pasaron además por un tercer revisor independiente, que escribió sus propias pruebas: no rechazó ninguno y bajó la severidad de 2 (PF-AUDIT-086 y PF-AUDIT-093). Yo bajé una más (PF-AUDIT-092). Subí la severidad de 2: PF-AUDIT-001 (a P0) y la parte de PF-AUDIT-004 que venía como P2.

## Las 20 correcciones de mayor impacto

Ordenadas por severidad y luego por puntuación. El orden de trabajo, con dependencias, está en [`remediation-roadmap.md`](remediation-roadmap.md).

| # | ID | Qué arreglar | Sev. | Punt. |
|---:|---|---|---|---:|
| 1 | PF-AUDIT-001 | Pagar una deuda baja el patrimonio y el Simulador sigue usando el saldo de antes del pago | P0 | 76.2 |
| 2 | PF-AUDIT-106 | Pagar una deuda atrasada resta el pago dos veces: paga $300 de $600 atrasados y queda «atrasada · $0» | P1 | 64.5 |
| 3 | PF-AUDIT-002 | Subida confirmada con respuesta perdida y una edición después duplican deudas, renglones y categorías | P1 | 62.8 |
| 4 | PF-AUDIT-003 | Renombrar una categoría o una deuda arrastra movimientos de otra sección con el mismo nombre | P1 | 62.0 |
| 5 | PF-AUDIT-004 | Pagar la tarjeta con «Transferir» no cuenta como pago: la deuda sale atrasada y el patrimonio baja | P1 | 60.8 |
| 6 | PF-AUDIT-005 | Anotar un ahorro baja el patrimonio neto en el monto ahorrado | P1 | 57.5 |
| 7 | PF-AUDIT-006 | Reimportar un extracto que empieza o termina el mismo día que el anterior duplica el cargo que el banco reescribió | P1 | 55.0 |
| 8 | PF-AUDIT-007 | Fondeo: marcar «Quemada» una cuenta que ya cobró borra su pago del neto y la cuenta como fallida | P1 | 53.5 |
| 9 | PF-AUDIT-008 | Un ingreso (reembolso) anotado en una tarjeta sube lo que se debe en vez de bajarlo | P1 | 53.0 |
| 10 | PF-AUDIT-009 | Renombrar un renglón de Límites deja sus gastos «sin línea» y el renglón en $0 | P1 | 52.2 |
| 11 | PF-AUDIT-010 | Un gasto variable, fijo o de ahorro con el nombre de una deuda cuenta como pago de esa deuda | P1 | 52.0 |
| 12 | PF-AUDIT-011 | Una deuda con cuotas a medida y meses de atraso no aparta el atraso en Cheque ni en Para gastar | P1 | 50.8 |
| 13 | PF-AUDIT-093 | Cambiar el «Tipo» de una tarjeta en Cuentas desliga su deuda y pasa lo que se debe a dinero, sin confirmar | P2 | 52.0 |
| 14 | PF-AUDIT-012 | Extracto de tarjeta Chase: todos los pagos a la tarjeta se descartan por «el signo contradice el tipo» | P2 | 50.8 |
| 15 | PF-AUDIT-013 | «Reemplazar todo» (importar JSON) se une con la nube en vez de reemplazarla si el aparato está atrasado | P2 | 47.2 |
| 16 | PF-AUDIT-085 | Importar el banco: un cargo asentado 4 días o más después de anotarlo a mano entra como nuevo y queda duplicado | P2 | 47.0 |
| 17 | PF-AUDIT-014 | Borrar el pago de un previsto y anotar otro gasto lo vuelve a marcar pagado (id reutilizado) | P2 | 46.8 |
| 18 | PF-AUDIT-104 | «Quitar» y «Marcar pagado» en lote se aplican a medias si falla una fila, y el reintento falla siempre | P2 | 45.0 |
| 19 | PF-AUDIT-105 | Captura rápida y Gasto rápido crean un mes plan duplicado de un mes que ya existe como «Hist …» | P2 | 44.5 |
| 20 | PF-AUDIT-015 | Widget y push «deuda vence en 3 días» avisan de una deuda ya pagada y tapan la que sigue pendiente | P2 | 44.2 |

## Cómo leer este informe

- **Severidad:** P0 crítico (pérdida de datos o cifras de dinero equivocadas en un flujo central) · P1 alto · P2 medio · P3 bajo.
- **Estado:** Confirmado (reproducido con datos inventados sobre el código real, o inequívoco al leerlo) · Sospecha (falta navegador, iPhone o un ajuste de despliegue para cerrarlo) · Optimización (no es un error, es costo evitable).
- **Puntuación (0 a 100):** impacto financiero 30 % · integridad de datos 25 % · impacto funcional 20 % · frecuencia 15 % · experiencia 10 %. Cada dimensión se califica de 0 a 100, y el total es el promedio ponderado. El método está en [`quality-scorecard.md`](quality-scorecard.md).
- **Orden:** por severidad y, dentro de cada severidad, por puntuación. Los ID 001 a 084 siguen ese orden. Los ID 085 a 092 (cuarta ronda), 093 a 108 (quinta ronda) y 109 a 114 (sexta ronda) se agregaron al final para no renumerar los anteriores. El índice de abajo los ordena todos por severidad y puntuación.
- **Antecedente:** id de una auditoría anterior (AUDITORIA.md, TECH_DEBT.md, docs/mejoras-existentes-30.md) cuando el hallazgo ya estaba registrado y sigue vigente.

## Índice

| ID | Título | Categoría | Sev. | Estado | Punt. |
|---|---|---|---|---|---:|
| PF-AUDIT-001 | Pagar una deuda baja el patrimonio y el Simulador sigue usando el saldo de antes del pago | Matemática y cálculos financieros | P0 | Confirmado | 76.2 |
| PF-AUDIT-106 | Pagar una deuda atrasada resta el pago dos veces: paga $300 de $600 atrasados y queda «atrasada · $0» | Matemática y cálculos financieros | P1 | Confirmado | 64.5 |
| PF-AUDIT-002 | Subida confirmada con respuesta perdida y una edición después duplican deudas, renglones y categorías | Persistencia, sincronización y offline | P1 | Confirmado | 62.8 |
| PF-AUDIT-003 | Renombrar una categoría o una deuda arrastra movimientos de otra sección con el mismo nombre | Lógica de negocio | P1 | Confirmado | 62.0 |
| PF-AUDIT-004 | Pagar la tarjeta con «Transferir» no cuenta como pago: la deuda sale atrasada y el patrimonio baja | Integración entre módulos | P1 | Confirmado | 60.8 |
| PF-AUDIT-005 | Anotar un ahorro baja el patrimonio neto en el monto ahorrado | Matemática y cálculos financieros | P1 | Confirmado | 57.5 |
| PF-AUDIT-006 | Reimportar un extracto que empieza o termina el mismo día que el anterior duplica el cargo que el banco reescribió | Integridad y consistencia de datos | P1 | Confirmado | 55.0 |
| PF-AUDIT-007 | Fondeo: marcar «Quemada» una cuenta que ya cobró borra su pago del neto y la cuenta como fallida | Matemática y cálculos financieros | P1 | Confirmado | 53.5 |
| PF-AUDIT-008 | Un ingreso (reembolso) anotado en una tarjeta sube lo que se debe en vez de bajarlo | Matemática y cálculos financieros | P1 | Confirmado | 53.0 |
| PF-AUDIT-009 | Renombrar un renglón de Límites deja sus gastos «sin línea» y el renglón en $0 | Lógica de negocio | P1 | Confirmado | 52.2 |
| PF-AUDIT-010 | Un gasto variable, fijo o de ahorro con el nombre de una deuda cuenta como pago de esa deuda | Lógica de negocio | P1 | Confirmado | 52.0 |
| PF-AUDIT-011 | Una deuda con cuotas a medida y meses de atraso no aparta el atraso en Cheque ni en Para gastar | Lógica de negocio | P1 | Confirmado | 50.8 |
| PF-AUDIT-093 | Cambiar el «Tipo» de una tarjeta en Cuentas desliga su deuda y pasa lo que se debe a dinero, sin confirmar | Integridad y consistencia de datos | P2 | Confirmado | 52.0 |
| PF-AUDIT-012 | Extracto de tarjeta Chase: todos los pagos a la tarjeta se descartan por «el signo contradice el tipo» | Integridad y consistencia de datos | P2 | Confirmado | 50.8 |
| PF-AUDIT-013 | «Reemplazar todo» (importar JSON) se une con la nube en vez de reemplazarla si el aparato está atrasado | Persistencia, sincronización y offline | P2 | Confirmado | 47.2 |
| PF-AUDIT-085 | Importar el banco: un cargo asentado 4 días o más después de anotarlo a mano entra como nuevo y queda duplicado | Integridad y consistencia de datos | P2 | Confirmado | 47.0 |
| PF-AUDIT-014 | Borrar el pago de un previsto y anotar otro gasto lo vuelve a marcar pagado (id reutilizado) | Integridad y consistencia de datos | P2 | Confirmado | 46.8 |
| PF-AUDIT-104 | «Quitar» y «Marcar pagado» en lote se aplican a medias si falla una fila, y el reintento falla siempre | Integridad y consistencia de datos | P2 | Confirmado | 45.0 |
| PF-AUDIT-105 | Captura rápida y Gasto rápido crean un mes plan duplicado de un mes que ya existe como «Hist …» | Integridad y consistencia de datos | P2 | Confirmado | 44.5 |
| PF-AUDIT-015 | Widget y push «deuda vence en 3 días» avisan de una deuda ya pagada y tapan la que sigue pendiente | Integración entre módulos | P2 | Confirmado | 44.2 |
| PF-AUDIT-016 | Quitar una cuenta de inversión cambia sus metas a «todo el portafolio» sin avisar | Integridad y consistencia de datos | P2 | Confirmado | 44.0 |
| PF-AUDIT-017 | Un fallo al guardar se pierde sin aviso si otra acción entra en la cola antes de mostrarse | Testing y manejo de errores | P2 | Confirmado | 43.2 |
| PF-AUDIT-018 | «Disponible» resta los gastos guardados hasta el cobro y también cada gasto que ya anotas | Matemática y cálculos financieros | P2 | Confirmado | 42.2 |
| PF-AUDIT-019 | Los recurrentes («Repetir cada mes») no aparecen en Próximos, Pagos fijos, Calendario ni Liquidez | Integración entre módulos | P2 | Confirmado | 42.0 |
| PF-AUDIT-020 | Borrar una deuda deja vivos sus previstos y pagos; una deuda nueva con el mismo nombre hereda el historial | Integridad y consistencia de datos | P2 | Confirmado | 41.5 |
| PF-AUDIT-095 | Borrar en Mes el mes elegido en «Mes a ver» deja el panel sin mes activo y todo en $0 | Integridad y consistencia de datos | P2 | Confirmado | 41.5 |
| PF-AUDIT-021 | «Promedio de N meses» de Movimientos incluye el mes en curso y no cuadra con Anual | Matemática y cálculos financieros | P2 | Confirmado | 41.0 |
| PF-AUDIT-022 | La suite verde exige el patrimonio neto con el pago de deuda restado dos veces | Testing y manejo de errores | P2 | Confirmado | 40.8 |
| PF-AUDIT-023 | Cheque y el pronóstico reservan el mínimo de cada deuda 13 meses aunque la deuda se liquide antes | Matemática y cálculos financieros | P2 | Confirmado | 40.2 |
| PF-AUDIT-024 | Los mínimos de deudas ya saldadas siguen inflando el ratio deuda/ingreso y la alerta del 36 % | Matemática y cálculos financieros | P2 | Confirmado | 40.0 |
| PF-AUDIT-025 | Topes de día/semana huérfanos al borrar el renglón o la categoría: siguen en Hoy y bloquean borrar la cuenta | Integridad y consistencia de datos | P2 | Confirmado | 39.2 |
| PF-AUDIT-026 | El pronóstico 30/60/90 y Cheque no apartan el pago extra mensual que el Simulador da por hecho | Integración entre módulos | P2 | Confirmado | 39.0 |
| PF-AUDIT-027 | Dos fórmulas de plazo de deuda: Pasivos usa el pago del mes como cuota fija y no coincide con el Simulador | Matemática y cálculos financieros | P2 | Confirmado | 38.0 |
| PF-AUDIT-028 | Atraso, pago sugerido y reserva de Cheque no se limitan al saldo de la deuda | Matemática y cálculos financieros | P2 | Confirmado | 37.5 |
| PF-AUDIT-029 | El ajuste «Próximos N días» recorta en silencio Hoy, Calendario, Liquidez 14 días y Deudas | Integración entre módulos | P2 | Confirmado | 37.2 |
| PF-AUDIT-030 | «Meses que cubre el fondo» usa el gasto de pocos días como si fuera un mes completo | Matemática y cálculos financieros | P2 | Confirmado | 36.8 |
| PF-AUDIT-031 | «Semana: Lunes a domingo» no cambia la semana de Hoy ni del widget: tres cifras de semana el mismo día | Matemática y cálculos financieros | P2 | Confirmado | 36.0 |
| PF-AUDIT-100 | Categorías: renombrar acepta un nombre que solo cambia mayúsculas, y el uso mezcla nombres que Presupuesto separa | Integridad y consistencia de datos | P2 | Confirmado | 36.0 |
| PF-AUDIT-032 | Reglas del banco y topes editados en dos aparatos: se descarta la lista entera de uno de los dos | Persistencia, sincronización y offline | P2 | Confirmado | 35.2 |
| PF-AUDIT-033 | Renombrar una categoría en un aparato y anotar con el nombre viejo en otro deja gastos huérfanos sin aviso | Persistencia, sincronización y offline | P2 | Confirmado | 35.0 |
| PF-AUDIT-034 | Hoy «Lo próximo» muestra $0 para un previsto ya apartado y lo pone delante de un pago real | Integración entre módulos | P2 | Confirmado | 34.2 |
| PF-AUDIT-109 | La actualización automática recarga sola y borra formularios a medio llenar que no avisan de su borrador (Capital, Retos, Reglas, Horario de cierre…) | Persistencia, sincronización y offline | P2 | Confirmado | 34.2 |
| PF-AUDIT-035 | 21 suites de navegador nunca corren en CI y la guardia de registro las da por registradas | Testing y manejo de errores | P2 | Confirmado | 34.0 |
| PF-AUDIT-099 | Presupuesto › Mes: «Lo que más se pasó» ignora las líneas por semana aunque el total del mes sí las cuenta | Lógica de negocio | P2 | Confirmado | 34.0 |
| PF-AUDIT-036 | Etapas › Protección manda a Ahorros, pero su criterio no lee Ahorros | Integración entre módulos | P2 | Confirmado | 33.5 |
| PF-AUDIT-037 | Borrar algo que ya no existe «funciona», dice «Se quitó…» y pisa el Deshacer del borrado real | Integridad y consistencia de datos | P2 | Confirmado | 32.2 |
| PF-AUDIT-038 | Con «Bola de nieve» guardada, la señal «Avance en la deuda» sigue diciendo «Foco <mayor APR>» | Lógica de negocio | P2 | Confirmado | 31.5 |
| PF-AUDIT-039 | Semana/Día «Agregar movimiento» repite la hora de cuando se abrió la pantalla | Integridad y consistencia de datos | P2 | Confirmado | 31.5 |
| PF-AUDIT-040 | Con el almacenamiento casi lleno, guardar falla aunque se podría soltar la base de sincronización; el mensaje pide borrar movimientos | Persistencia, sincronización y offline | P2 | Confirmado | 30.5 |
| PF-AUDIT-041 | Fechas y horas se guardan en cada tecla y aceptan años intermedios como 0202 | Persistencia, sincronización y offline | P2 | Sospecha | 30.0 |
| PF-AUDIT-089 | Movimientos «Esta semana» solo mira el mes activo: los días 1–6 pierde los gastos del mes anterior | Lógica de negocio | P2 | Confirmado | 29.4 |
| PF-AUDIT-042 | «Ocultar 24 h» y «Marcar leído» se pierden a medianoche en avisos cuyo texto no cambió | UI/UX y calidad visual | P2 | Confirmado | 25.0 |
| PF-AUDIT-043 | Si una pantalla falla en Hoy, el único ErrorBoundary deja la app sin salida a otra pestaña ni al respaldo | Testing y manejo de errores | P2 | Sospecha | 24.8 |
| PF-AUDIT-090 | Metas › Próximos e Ideas: con `#plan-N` en la dirección, cada guardado reabre ese previsto y cierra el que estás editando | UI/UX y calidad visual | P2 | Confirmado | 24.0 |
| PF-AUDIT-044 | Falta `viewport-fit=cover` y en el iPhone las zonas seguras del CSS valen 0 | Responsive y móvil | P2 | Sospecha | 23.5 |
| PF-AUDIT-045 | Excel y CSV sueltan el archivo enseguida y en iPhone la descarga puede salir vacía | Responsive y móvil | P2 | Sospecha | 23.0 |
| PF-AUDIT-102 | Cancelar la confirmación de un renombre deja la celda en rojo con «No guardado. cancelado» y un borrador sucio | UI/UX y calidad visual | P2 | Confirmado | 21.8 |
| PF-AUDIT-046 | Cada guardado relee, re-serializa y recalcula el hogar entero | Rendimiento | P2 | Optimización | 21.2 |
| PF-AUDIT-047 | El arranque carga 1.59 MB de JavaScript y 461 KB de CSS en un solo bloque | Rendimiento | P2 | Optimización | 20.5 |
| PF-AUDIT-048 | La guardia de migraciones acepta commits nuevos tras el sí y no detecta UPDATE masivo ni aflojar RLS | Seguridad y privacidad | P2 | Confirmado | 20.0 |
| PF-AUDIT-049 | Un fallo con origen «trazabilidad» bloquea la subida de todo el registro de fallos a la nube | Backend y Supabase | P2 | Confirmado | 17.5 |
| PF-AUDIT-103 | Renombrar un método de pago no actualiza las vistas guardadas que filtran por él: la vista queda vacía en silencio | Integridad y consistencia de datos | P3 | Confirmado | 27.5 |
| PF-AUDIT-092 | Un reto por categoría da «logrado» sin avisar que hay gastos sin categoría en su ventana | Lógica de negocio | P3 | Confirmado | 27.0 |
| PF-AUDIT-050 | Tipos sin normalizar al cargar, restaurar o importar: montos en texto y nombres no textuales dan cifras distintas o rompen pantallas | Integridad y consistencia de datos | P3 | Confirmado | 26.8 |
| PF-AUDIT-086 | Copias del día en IndexedDB: tras el tope de 10 s una escritura tardía sobrevive al cierre de sesión y pisa una copia más nueva | Persistencia, sincronización y offline | P3 | Sospecha | 23.0 |
| PF-AUDIT-051 | Dos reglas distintas de «día impulsivo»: Patrones y Hábito no cuadran con los gastos con emoción | Lógica de negocio | P3 | Confirmado | 22.8 |
| PF-AUDIT-052 | «Usar lo descartado» pisa un valor editado después del choque y el aviso sigue mostrando el valor viejo | Persistencia, sincronización y offline | P3 | Confirmado | 22.5 |
| PF-AUDIT-053 | Etapas «4 semanas sin déficit» falla siempre en la semana de la renta con cobro semanal | Lógica de negocio | P3 | Confirmado | 22.5 |
| PF-AUDIT-107 | Salud de los datos cuenta como «Deuda incompleta» una deuda ya saldada que solo no tiene APR o día límite | Lógica de negocio | P3 | Confirmado | 21.5 |
| PF-AUDIT-098 | Semana 4 clásica dice «$300 más que la semana 3» con el mismo gasto diario: compara 10 días contra 7 | Matemática y cálculos financieros | P3 | Confirmado | 21.0 |
| PF-AUDIT-054 | Anual: la gráfica «Gastos» no incluye los pagos de deuda y no cuadra con el flujo | Matemática y cálculos financieros | P3 | Confirmado | 20.5 |
| PF-AUDIT-096 | Balance › Composición: con sobregiro la leyenda dice «Líquido $0» mientras la tarjeta de arriba dice −$200 | Matemática y cálculos financieros | P3 | Confirmado | 20.5 |
| PF-AUDIT-110 | Widget «Tu meta»: una meta al 99.5 %–99.99 % se da por cumplida y el widget muestra otra | Matemática y cálculos financieros | P3 | Confirmado | 19.8 |
| PF-AUDIT-108 | Conciliación: «El disponible es provisional … ($X)» suma ingresos y gastos sin cuenta como si tuvieran el mismo signo | Matemática y cálculos financieros | P3 | Confirmado | 18.2 |
| PF-AUDIT-055 | Futuro › Planificar: «Previsto», «Ya apartado» y «Falta apartar» no cuadran entre sí | Matemática y cálculos financieros | P3 | Confirmado | 17.8 |
| PF-AUDIT-101 | «Borrar todos los datos» también borra el nombre del hogar, las categorías propias y los ajustes, y el aviso no lo dice | Integridad y consistencia de datos | P3 | Confirmado | 17.8 |
| PF-AUDIT-056 | Simulador: cuando un mínimo no cubre el interés, «Solo mínimo» y «Ahorro» dan una razón equivocada | UI/UX y calidad visual | P3 | Confirmado | 17.5 |
| PF-AUDIT-057 | Volver a una versión guardada anterior al libro de Suscripciones o a un pago parcial vinculado falla siempre | Backend y Supabase | P3 | Confirmado | 17.5 |
| PF-AUDIT-058 | Crear la misma categoría en dos aparatos sin conexión deja dos categorías iguales | Persistencia, sincronización y offline | P3 | Confirmado | 17.0 |
| PF-AUDIT-059 | Con APR empatado, «Mayor APR · conviene pagarla primero» señala otra deuda que la que ataca el Simulador | Lógica de negocio | P3 | Confirmado | 16.5 |
| PF-AUDIT-060 | Capital › Cuentas de inversión: la fila «Total» no suma las posiciones sin cuenta | Matemática y cálculos financieros | P3 | Confirmado | 16.5 |
| PF-AUDIT-061 | Doble toque en «Agregar ingreso» o «+ Agregar a …» crea dos filas vacías | UI/UX y calidad visual | P3 | Confirmado | 16.0 |
| PF-AUDIT-062 | Hoy › Cierre: el día propuesto no cambia al pasar el corte de las 5 AM | Lógica de negocio | P3 | Sospecha | 16.0 |
| PF-AUDIT-063 | El aviso para «0.005» sugiere escribir «0005», es decir $5.00 | UI/UX y calidad visual | P3 | Confirmado | 15.0 |
| PF-AUDIT-091 | Organizar › Movimientos: con `#mov-N` en la dirección, cada guardado devuelve el filtro a «Todo el mes» | UI/UX y calidad visual | P3 | Confirmado | 15.0 |
| PF-AUDIT-111 | Excel exportado: el APR sale como fracción (0.2499), la hora en 24 h y la fecha de cada exclusión en UTC | UI/UX y calidad visual | P3 | Confirmado | 15.0 |
| PF-AUDIT-064 | Alerta «Gasto del mes por encima del ingreso» cuando el gasto es exactamente igual al ingreso | Matemática y cálculos financieros | P3 | Confirmado | 14.0 |
| PF-AUDIT-087 | Un 401 «JWT expired» al subir no intenta renovar la sesión y manda a salir de la cuenta | Persistencia, sincronización y offline | P3 | Sospecha | 14.0 |
| PF-AUDIT-112 | Vistas guardadas no guardan ni restablecen los widgets ocultos de Cuentas ni los grupos cerrados de Estructura | UI/UX y calidad visual | P3 | Confirmado | 13.8 |
| PF-AUDIT-088 | «Tus datos» mide el espacio contra la cuota del navegador en GB, no contra los ~5 MB de localStorage donde vive el hogar | UI/UX y calidad visual | P3 | Confirmado | 13.5 |
| PF-AUDIT-094 | Cuentas › «Detalle de actividad por cuenta» muestra la hora en 24 h («14:30») y no en AM/PM | UI/UX y calidad visual | P3 | Confirmado | 12.5 |
| PF-AUDIT-065 | Los errores de la nube llegan en inglés crudo a la tarjeta de sincronización | UI/UX y calidad visual | P3 | Confirmado | 12.0 |
| PF-AUDIT-066 | Un hogar grande choca con el tope de 4 MB de la nube antes que con el del navegador, sin aviso previo | Backend y Supabase | P3 | Confirmado | 12.0 |
| PF-AUDIT-067 | El CSV exportado no lleva BOM y Excel muestra las tildes rotas | Integridad y consistencia de datos | P3 | Confirmado | 11.8 |
| PF-AUDIT-068 | El chequeo de tipos no mira los 139 archivos .jsx ni los nulos | Arquitectura y deuda técnica | P3 | Confirmado | 11.2 |
| PF-AUDIT-069 | `ritmo-push` lee el rol del JWT sin verificar la firma y no reconoce las claves `sb_secret_…` | Seguridad y privacidad | P3 | Sospecha | 11.0 |
| PF-AUDIT-070 | Letra de 10 a 11 px y botones de 40 px en el teléfono | Responsive y móvil | P3 | Confirmado | 11.0 |
| PF-AUDIT-097 | Día clásico: el filtro «Transferencias» siempre da «Sin coincidencias» aunque haya una transferencia ese día | UI/UX y calidad visual | P3 | Confirmado | 11.0 |
| PF-AUDIT-071 | Los dos almacenes ya divergen: el servidor local crea movimientos sin `creationId` | Arquitectura y deuda técnica | P3 | Confirmado | 10.5 |
| PF-AUDIT-072 | Tres campos de dinero abren el teclado equivocado en el iPhone | Responsive y móvil | P3 | Confirmado | 10.0 |
| PF-AUDIT-114 | Estructura de cuentas: tocar una cuenta con identidad por confirmar dice que la tabla de Cuentas está quitada, aunque esté visible | UI/UX y calidad visual | P3 | Confirmado | 9.8 |
| PF-AUDIT-113 | El historial de cambios de pagos dice «Se guarda solo en este navegador», pero se sincroniza con el hogar | UI/UX y calidad visual | P3 | Confirmado | 8.2 |
| PF-AUDIT-073 | Al salir de la cuenta el aparato sigue recibiendo los avisos push de esa cuenta | Seguridad y privacidad | P3 | Confirmado | 8.0 |
| PF-AUDIT-074 | La redacción de fallos deja pasar montos enteros, nombres y tokens no JWT; en `pila` el mensaje va sin tapar | Seguridad y privacidad | P3 | Confirmado | 7.8 |
| PF-AUDIT-075 | Centro de avisos muestra la hora de regreso en formato de 24 horas | UI/UX y calidad visual | P3 | Confirmado | 7.0 |
| PF-AUDIT-076 | «Registrar varios gastos» declara una tabla sin celdas para el lector de pantalla | UI/UX y calidad visual | P3 | Confirmado | 7.0 |
| PF-AUDIT-077 | Prueba que no puede fallar: «client requires replace» lanza y atrapa su propio error | Testing y manejo de errores | P3 | Confirmado | 6.5 |
| PF-AUDIT-078 | Documentación desactualizada: cifras viejas, deuda ya pagada, migraciones sin registrar y botones que no existen | Arquitectura y deuda técnica | P3 | Confirmado | 6.0 |
| PF-AUDIT-079 | Con el registro abierto, cualquier cuenta puede usar `ritmo-push` para hacer POST a cualquier URL y llenar `ritmo_snapshot` | Seguridad y privacidad | P3 | Confirmado | 5.8 |
| PF-AUDIT-080 | Los colores del diseño nuevo se definen tres veces con valores distintos | Arquitectura y deuda técnica | P3 | Confirmado | 5.5 |
| PF-AUDIT-081 | Los 6 errores `exhaustive-deps` de la línea base: uno hace saltar Capital tras cada guardado | Arquitectura y deuda técnica | P3 | Confirmado | 5.5 |
| PF-AUDIT-082 | El token del widget expone nombre y saldo de la próxima deuda y de la meta, aunque la migración dice «solo totales» | Seguridad y privacidad | P3 | Confirmado | 4.5 |
| PF-AUDIT-083 | La CSP deja enviar datos a cualquier proyecto `*.supabase.co`, no solo al del panel | Seguridad y privacidad | P3 | Confirmado | 2.0 |
| PF-AUDIT-084 | Código muerto con prueba propia: `src/strategicScenarios.js` y exportaciones sin uso | Arquitectura y deuda técnica | P3 | Confirmado | 1.8 |

## Descartados en la revalidación

| Candidato | Por qué se descartó |
|---|---|
| El día de cobro sugerido cae en feriado bancario (vie 1 ene 2027) | `src/paydayReference.js` solo propone un valor por defecto que se puede editar en Cheque («Próximo cobro»). Un depósito que cae en feriado suele llegar antes, así que el error va del lado prudente. Un calendario de feriados sería una función nueva. |
| Suscripciones (PRs #700 a #705) no tienen pantalla y no se enteran de cambios en cuentas y categorías | No tener pantalla es a propósito y está escrito: `docs/suscripciones-contrato-persistencia.md` y `docs/suscripciones-guardia-nube.md` («No habilitar interfaz/cargos/CRUD»). Hoy nadie puede crear contratos, así que los efectos son latentes. Quedan como requisito para la fase con pantalla, junto con PF-AUDIT-057. |

## Hallazgos de auditorías anteriores revisados

- **B7 / TD21 (categorías ligadas por nombre):** sigue abierto y es la causa de PF-AUDIT-003, 009, 010, 020, 025 y 033.
- **TD8 (dos almacenes con las mismas reglas):** sigue abierto, ahora con una divergencia medida (PF-AUDIT-071).
- **TD10 (CSS que se redefine):** sigue abierto (PF-AUDIT-080).
- **TD11 (sin linter ni tipos):** ya no es cierto: hay ESLint y `tsc` en CI desde el nivel 5. El documento sigue diciéndolo (PF-AUDIT-078), y el chequeo de tipos no cubre `.jsx` (PF-AUDIT-068).
- **M8 (unión sin base):** arreglado en #244. PF-AUDIT-002 es otra ruta distinta que sigue abierta.
- **M11 (4 filas vacías en dic 2026):** PF-AUDIT-061 explica una forma de crearlas.
- **B1 / TD9 (borrar sin preguntar):** en las pantallas revisadas, todos los botones de borrar ya preguntan.
- **B9 / TD20 (sumas con decimales):** los totales de mes, semana, año y presupuesto suman en centavos. Quedan comparaciones sueltas en coma flotante (PF-AUDIT-064).

## Detalle de cada hallazgo

### PF-AUDIT-001 · Pagar una deuda baja el patrimonio y el Simulador sigue usando el saldo de antes del pago
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P0
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (scripts t2.mjs, s2.mjs y pay2.mjs, re-ejecutados el 30 dic 2026).
- **Archivo y línea:** `server/finance.js:363-366`, `server/finance.js:605-619`, `server/finance.js:633-634`, `server/finance.js:751`, `server/finance.js:908-913`, `server/finance.js:1315-1319`, `src/debtPayment.js:13-16`, `src/master/patrimonialSummary.js:61`, `src/trazaCuentas.js:323-325`, `src/simuladorScenarios.js:40`, `src/simuladorEscenarios.js:170`, `src/simple/deudasEncabezado.js:61`, `src/etapas.js:105`
- **Página o módulo afectado:** Patrimonio, Balance, Etapas, Pasivos (encabezado y detalle), Simulador, Escenarios
- **Descripción:** Registrar un pago de deuda baja el efectivo, pero «Deudas» en Patrimonio y Balance sigue leyendo el saldo escrito a mano (`currentBalance`). Pasivos sí calcula el «saldo tras el pago» (`balanceAfter`), pero el Simulador, el encabezado de Pasivos, el interés mensual y el plazo parten del saldo previo. Al cambiar de mes, el pago deja de restarse en todas las vistas si la persona no confirmó el saldo sugerido.
- **Evidencia verificable:** Banco con apertura $1,000.00; deuda «Préstamo» con saldo $200.00 y sin ancla; movimiento de sección deuda por $150.00 el 5 dic 2026 desde Banco; hoy 20 dic 2026 → `net 650 debt 200 balanceAfter 50`. Segundo caso: Visa con saldo $1,000.00, APR 24 %, mínimo $50.00 y pago de $900.00 el 10 dic 2026. El 16 dic → `balanceAfter 100`, Simulador `26 meses, interés $289.88, Feb-2029, rows[0].balance 1000`. El 5 ene 2027 → `actualPaymentThisMonth 0, balanceAfter 1000`.
- **Comportamiento actual:** El patrimonio baja $150.00 ($800.00 → $650.00) por un pago que solo mueve dinero de una cuenta a una deuda. El Simulador proyecta 26 meses cuando quedan $100.00. En enero el pago de $900.00 desaparece de todo cálculo.
- **Comportamiento esperado:** Pagar una deuda no cambia el patrimonio (neto $800.00). El Simulador y el plazo parten de $100.00 (unos 3 meses, interés ≈ $3.03). El pago sigue descontado después de cambiar de mes, hasta que la persona actualice el saldo.
- **Causa raíz:** El saldo de la deuda es un dato del usuario que los pagos no tocan (decisión documentada en `src/debtPayment.js:13-16`). Solo `balanceAfter` resta los pagos, y solo los del mes activo (`confirmedMonthRows`, línea 602). `balance.debts`, `simulate()` y `monthlyInterest` leen `currentBalance`.
- **Impacto:** Financiero: patrimonio subestimado en la suma de pagos del mes (en el ejemplo −$150.00); fecha de salida e interés total inflados ($289.88 vs ≈ $3.03). Funcional: hitos de Etapas y cierres de patrimonio mensual pueden congelar la cifra mala.
- **Condiciones en las que ocurre:** Cualquier pago de deuda registrado y no seguido de una edición manual del saldo. Es el flujo central de Pasivos.
- **Solución recomendada:** Usar una sola cifra «lo que debes»: `balanceAfter` cuando no es null (con piso 0) y `owedBalance` solo como respaldo marcado «provisional». Aplicarla en `balance.debts` (finance.js:1315), en la copia de deudas que reciben `simulate()` (finance.js:908, simuladorScenarios.js:40, simuladorEscenarios.js:170, deudasEncabezado.js:61) y en `monthlyInterest`/`monthsToPayoff`. Calcular los pagos pendientes desde la fecha del ancla (`leerAncla`) y no solo los del mes activo, para que no desaparezcan en enero.
- **Dependencias afectadas:** Patrimonio, Balance, Etapas, patrimonioMensual, Pasivos, Simulador, Escenarios; pruebas `verify-finance-centavos.js:22` (fija hoy el valor malo, ver PF-AUDIT-022), `verify-simulador.js`, `verify-deudas-encabezado-vivo.js`, `verify-patrimonio-hoy.js`, `verify-saldo-sugerido.js`. Relacionado con PF-AUDIT-004, PF-AUDIT-005 y PF-AUDIT-027.
- **Riesgo de regresión:** Medio: hay que no restar dos veces cuando el saldo ya incluye el pago (reglas de ancla de `debtBalanceAnchor`) y revisar los cierres mensuales ya guardados.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con el primer caso, `balance.netWorthToday === 800` y `balance.debts === 50` · Con el segundo caso el 16 dic 2026, `simulator.rows[0].balance === 100` y `simulator.months === 3` · El 5 ene 2027, `balanceAfter === 100` mientras no se edite el saldo · Si se usa el saldo guardado, la cifra sale marcada «provisional».
- **Prueba para verificar la corrección:** Extender `server/verify-patrimonio-hoy.js` con el caso Banco $1,000.00 / deuda $200.00 / pago $150.00 (neto 800) y `server/verify-simulador.js` con Visa $1,000.00 / pago $900.00 (3 meses el 16 dic 2026 y saldo 100 el 5 ene 2027); corregir el valor de `verify-finance-centavos.js:22`.
- **Antecedente:** —
- **Puntuación:** financiero 85 · integridad 70 · funcional 70 · frecuencia 85 · experiencia 65 → **76.2**


### PF-AUDIT-002 · Subida confirmada con respuesta perdida y una edición después duplican deudas, renglones y categorías
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P1
- **Estado de verificación:** Confirmado; unión reproducida con datos inventados sobre el código real (p3-ambiguous.mjs) y camino de `cloud.js` leído; falta probar la pérdida de respuesta en un iPhone real.
- **Archivo y línea:** `src/sync/cloud.js:564-567`, `src/sync/cloud.js:652-656`, `src/sync/cloud.js:658-665`, `src/sync/cloud.js:714-716`, `src/sync/merge.js:167-176`, `src/sync/merge.js:338`, `src/clientEntityApi.js:24`, `src/clientEntityApi.js:116`, `src/clientEntityApi.js:165`
- **Página o módulo afectado:** Sincronización con Supabase; Deudas, Presupuesto, Categorías en todos los aparatos
- **Descripción:** Si la subida (`panel_commit`) se aplica en la nube pero la respuesta se pierde, el aparato cae en el error de red y no actualiza su base. Si luego se edita la fila recién creada, la siguiente sincronización une con una base vieja. Deudas, renglones y categorías no tienen `creationId`, así que la unión las toma por dos filas nuevas distintas y conserva las dos. Los movimientos (con `creationId`) no se duplican.
- **Evidencia verificable:** Crear deuda «Visa» $500.00 → la nube aplica la subida y la respuesta se pierde → bajar el saldo a $400.00 sin conexión → sincronizar. Resultado: `debts [[1,"Visa",400],[2,"Visa",500]]`, `budgetLines [[1,"Renta",850],[2,"Renta",800]]`, `categories [[1,"Comida"],[2,"Cine y series"],[3,"Cine"]]`, `total debt 900 expected 400`, `monthly fixed budget 1650 expected 850`, `choques 0`. Control con movimientos: `[[1,12]]` correcto.
- **Comportamiento actual:** La deuda, el renglón y la categoría quedan dos veces, sin aviso de choque, y se suben a la nube y al otro aparato.
- **Comportamiento esperado:** Una sola fila con la edición local, como ya pasa con los movimientos.
- **Causa raíz:** `distinctNewRows` distingue «la misma fila» de «dos filas nuevas» por `creationId`; sin él compara todo el contenido. `createDebt`, `createCategory` y `createBudget` no asignan `creationId`, y esas colecciones no están en `tracksCreation` (merge.js:338).
- **Impacto:** Financiero: total de deudas y presupuesto mensual inflados ($900.00 vs $400.00; $1,650.00 vs $850.00); orden de Avalancha/Bola de nieve alterado. El duplicado se ve y se puede borrar.
- **Condiciones en las que ocurre:** Respuesta perdida justo después del commit (red móvil, app suspendida al salir; la subida se lanza en `pagehide`/`visibilitychange`) y edición de esa fila antes de la siguiente sincronización buena.
- **Solución recomendada:** Asignar `creationId` a deudas, renglones y categorías al crearlos y en `migrateModel` para las existentes, y añadirlas a `tracksCreation`. Además, guardar en la meta una huella de lo que se intenta subir antes del RPC; tras un error de red, si `row.model` coincide con esa huella, tomarlo como base en vez de unir.
- **Dependencias afectadas:** Sincronización de todos los aparatos, importar/exportar, respaldo; pruebas `verify-sync-merge.js`, `verify-sync-generated.js`, `verify-three-device-generated.js`, `verify-sync-offline.js`.
- **Riesgo de regresión:** Alto: toca la identidad de filas en la unión y migra datos existentes; un aparato viejo sin `creationId` debe unirse bien con uno nuevo.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** El escenario da 1 deuda ($400.00), 1 renglón ($850.00) y 2 categorías · Un aparato sin `creationId` y otro con él no duplican filas · Los movimientos siguen igual.
- **Prueba para verificar la corrección:** Extender `server/verify-sync-merge.js` con base anterior a la propia subida del aparato para deudas, renglones y categorías (crear, perder respuesta, editar, unir) y esperar una sola fila.
- **Antecedente:** Distinto de AUDITORIA M8 (#244, base perdida por almacenamiento lleno)
- **Puntuación:** financiero 70 · integridad 85 · funcional 60 · frecuencia 20 · experiencia 55 → **62.8**


### PF-AUDIT-003 · Renombrar una categoría o una deuda arrastra movimientos de otra sección con el mismo nombre
- **Categoría:** Lógica de negocio
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (s9.mjs y s7.mjs).
- **Archivo y línea:** `src/clientEntityApi.js:143-152`, `src/clientEntityApi.js:79`, `src/clientModel.js:251-262`, `server/index.js:478`, `server/index.js:536-539`, `server/verify-recurring.js:233`
- **Página o módulo afectado:** Categorías, Pasivos, Presupuesto/Límites, Próximos, Pagos fijos, Mes
- **Descripción:** Al renombrar una categoría de gastos, el renombre «cruzado» también cambia los movimientos de sección «deuda» que tengan ese nombre, y la deuda pierde sus pagos. En sentido contrario, renombrar una deuda llama a `renameUses` sin sección y renombra categorías, renglones y gastos de cualquier sección. La ruta del servidor local repite los dos fallos.
- **Evidencia verificable:** Deuda «Carro» con saldo $5,000.00, mínimo $300.00 y día 31; categoría variable «Carro»; movimientos deuda «Carro» $300.00 y variable «Carro» $40.00. Renombrar la categoría variable a «Gasolina» → antes `totalPaid 340, balanceAfter 4660, status "Pagado ✓"`; después `txns ["deuda:Gasolina:300","variable:Gasolina:40"], totalPaid 0, balanceAfter 5000, status "Pendiente", upcoming [Carro, 31 dic, 300]`. Renombrar la deuda «Carro» a «Préstamo auto» → `categories ["Alimentos","Préstamo auto"], budget ["variable:Préstamo auto"], txns ["variable:Préstamo auto"]`.
- **Comportamiento actual:** El pago de $300.00 del préstamo pasa a llamarse «Gasolina» y la deuda vuelve a «Pendiente». Renombrar la deuda renombra la categoría de gasolina, su límite y sus gastos.
- **Comportamiento esperado:** Renombrar una categoría no toca movimientos de sección «deuda». Renombrar una deuda solo toca la sección «deuda» (movimientos, renglones, previstos y pagos sueltos).
- **Causa raíz:** El vínculo deuda↔movimiento es solo por nombre. `ownName` protege una sección solo si tiene categoría o renglón con el nombre viejo, nunca mira `model.debts`; `patchDebt` llama a `renameUses(model, debt.name, name)` sin `{ section }`, que cae en la rama global.
- **Impacto:** Financiero: Próximos vuelve a pedir $300.00 ya pagados; el saldo tras pago sube de $4,660.00 a $5,000.00. Datos: la deuda pierde su historial de pagos y la categoría de otra sección cambia de nombre.
- **Condiciones en las que ocurre:** Una deuda y una categoría o renglón de otra sección con el mismo nombre exacto (por ejemplo «Carro», «Casa», «Celular»), y se renombra cualquiera de los dos. Renombrar de vuelta lo deshace; no se pierden filas.
- **Solución recomendada:** En el bucle cruzado de `patchCategory` excluir `txn.section === "deuda"`, igual que ya se excluye «transferencia», y añadir `AND section <> 'deuda'` en el `UPDATE` de server/index.js:536. En `patchDebt` (cliente y server/index.js:478) usar `renameUses(..., { section: "deuda" })` y renombrar también `manualPayments.debtName`, que la rama con sección no toca hoy. Corregir `verify-recurring.js:233`, que pasa "deuda" como 4.º argumento posicional y no surte efecto.
- **Dependencias afectadas:** Categorías, Pasivos, Límites, Próximos, topes y reglas por nombre; pruebas `verify-categorias.js`, `verify-recurring.js`, `verify-ledger-rules.js`. Misma familia que PF-AUDIT-010 y PF-AUDIT-009.
- **Riesgo de regresión:** Medio: la rama con sección de `renameUses` no renombra pagos sueltos; hay que añadirlo sin romper el renombre de recurrentes y previstos.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Tras renombrar la categoría variable, sigue `deuda:Carro:300` y la deuda «Pagado ✓» · Tras renombrar la deuda, `categories ["Alimentos","Carro"]`, `budget ["variable:Carro"]`, `txns ["variable:Carro"]` · Los pagos sueltos de la deuda pasan al nombre nuevo · El servidor local da el mismo resultado.
- **Prueba para verificar la corrección:** Extender `server/verify-categorias.js` con el caso «Carro» (deuda + categoría variable) para los dos renombres, en el almacén del navegador y en el servidor local.
- **Antecedente:** AUDITORIA B7 / TECH_DEBT TD21 (abierto; estas rutas concretas no estaban listadas)
- **Puntuación:** financiero 70 · integridad 75 · funcional 65 · frecuencia 25 · experiencia 55 → **62.0**


### PF-AUDIT-004 · Pagar la tarjeta con «Transferir» no cuenta como pago: la deuda sale atrasada y el patrimonio baja
- **Categoría:** Integración entre módulos
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (t7.mjs, t8.mjs y s10.mjs).
- **Archivo y línea:** `server/financeBalances.js:21-25`, `server/ledgerRules.js:50-54`, `server/ledgerRules.js:107`, `server/finance.js:147`, `server/finance.js:499`, `server/finance.js:1315-1319`, `src/master/patrimonialSummary.js:41`, `src/etapas.js:150`
- **Página o módulo afectado:** Cuentas › Transferir, Pasivos, Próximos, Pagos fijos, Patrimonio, Etapas
- **Descripción:** Una transferencia de Banco a la cuenta-tarjeta baja lo que debe esa cuenta en Cuentas. La deuda del mismo nombre no se entera: las transferencias nunca cuentan como pago. Pasivos la marca atrasada y Próximos vuelve a pedir el mínimo. Si la persona además registra el pago por «Pagar deuda», el efectivo baja dos veces.
- **Evidencia verificable:** Banco $1,000.00; cuenta tarjeta «Visa» que debe $200.00; deuda «Visa» con saldo $200.00, mínimo $25.00 y día 15; transferencia Banco→Visa de $150.00 el 5 dic 2026; hoy 20 dic 2026 → deuda `status 'Pendiente', overdue true, overdueAmount 25, paid 0, balanceAfter 200`; cuenta Visa debe 50; `net 650, debt 200`; único aviso «tarjetas por conciliar con acreedores». Con Banco $2,000.00 y transferencia de $200.00, más un pago «deuda» de $200.00: Banco 1600, `nw 600`.
- **Comportamiento actual:** Cuentas dice que Visa debe $50.00; Pasivos dice $200.00, $0.00 pagado y $25.00 atrasado; el neto es $650.00.
- **Comportamiento esperado:** La transferencia a la tarjeta ligada cuenta una sola vez como pago de su deuda: `paid 150`, sin atraso, `balanceAfter 50`, neto $800.00. Si además existe un pago «deuda» por lo mismo, se avisa y se cuenta una vez.
- **Causa raíz:** La misma tarjeta vive en dos modelos sin puente: una cuenta tipo «tarjeta» con saldo derivado de movimientos y una deuda con saldo escrito. `countsTowardDebtPaid` descarta toda transferencia (ledgerRules.js:51) y el neto usa la deuda escrita.
- **Impacto:** Financiero: invita a pagar otra vez el mínimo ($25.00 en el ejemplo) y baja el neto en lo pagado ($150.00). Funcional: atraso falso, contador de atrasos y criterio «Sin atrasos» de Etapas fallan.
- **Condiciones en las que ocurre:** Tarjeta registrada a la vez como cuenta y como deuda, pagada con «Transferir» (el camino que `accountEffect` documenta como «transfer in decreases owed»).
- **Solución recomendada:** En `countsTowardDebtPaid`/`allocateNamedPayments`, aceptar la pata `in` de una transferencia cuya cuenta destino es la tarjeta ligada a la deuda (`debt.accountId`, o la única cuenta tarjeta con ese nombre). Contarla solo si no hay un pago «deuda» que ya cubra ese monto en el ciclo; si hay ambos, mantener el aviso `transferPayoffRisks` y contar uno.
- **Dependencias afectadas:** Pasivos, Próximos, Pagos fijos, Patrimonio, Etapas, trazaCuentas; pruebas `verify-deuda-tarjeta.js`, `verify-ledger-rules.js`, `verify-traza-cuentas.js`. Relacionado con PF-AUDIT-001 (el neto usa el saldo escrito).
- **Riesgo de regresión:** Medio: cambia la asignación de pagos a ciclos y hay que evitar el doble conteo cuando la persona usó los dos caminos.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con el caso de $150.00, la deuda sale `overdue false`, `paid 150` y `balanceAfter 50` · Próximos no pide el mínimo del ciclo ya cubierto · Con transferencia y pago «deuda» del mismo monto se cuenta una sola vez y sale el aviso.
- **Prueba para verificar la corrección:** Extender `server/verify-deuda-tarjeta.js` con Banco $1,000.00, tarjeta y deuda «Visa» $200.00, transferencia de $150.00 el 5 dic 2026 y hoy 20 dic 2026; comprobar estado, pagado y saldo tras pago.
- **Antecedente:** —
- **Puntuación:** financiero 65 · integridad 60 · funcional 65 · frecuencia 45 · experiencia 65 → **60.8**


### PF-AUDIT-005 · Anotar un ahorro baja el patrimonio neto en el monto ahorrado
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (t9.mjs, confirmado por el coordinador).
- **Archivo y línea:** `server/financeBalances.js:21-31`, `server/financeBalances.js:180`, `server/finance.js:1315-1319`
- **Página o módulo afectado:** Balance, Patrimonio, Etapas, Patrimonio mensual
- **Descripción:** Un movimiento de sección «Ahorro» desde una cuenta líquida resta de esa cuenta. El saldo de Ahorros (`savings[].balance`) es un número escrito a mano sin vínculo con esos movimientos. El dinero sale del activo líquido y no entra en ningún otro, así que el neto baja. Si la persona modela el ahorro como transferencia a una cuenta, no pasa; con la sección «Ahorro», sí.
- **Evidencia verificable:** Banco $2,000.00; Ahorro «HYSA» $5,000.00 → `liquidToday 2000, savings 5000, netWorthToday 7000`. `createTxn({section:"ahorro", name:"HYSA", amount:500, accountId:Banco})` → `liquidToday 1500, savings 5000, netWorthToday 6500, monthAhorro 500`.
- **Comportamiento actual:** Apartar $500.00 deja el patrimonio en $6,500.00, sin aviso, hasta que se reescriba el saldo de HYSA.
- **Comportamiento esperado:** El patrimonio sigue en $7,000.00, o la cifra sale marcada «provisional» con el aviso de que hay ahorro anotado que no figura en Ahorros.
- **Causa raíz:** Mismo patrón que PF-AUDIT-001: el activo de origen se mueve con el movimiento, pero el destino es un saldo manual. `accountEffect` trata «ahorro» como salida (línea 31) y `buildSavings` solo lee el saldo escrito.
- **Impacto:** Financiero: patrimonio subestimado en todo lo ahorrado desde la última actualización manual ($500.00 en el ejemplo); Patrimonio mensual muestra caída justo en los meses en que más se ahorra.
- **Condiciones en las que ocurre:** Cada movimiento de sección «Ahorro» desde banco o efectivo, sin editar después el saldo de la cubeta de Ahorros.
- **Solución recomendada:** Mínimo sin función nueva: en `patrimonialSummary`/`balance`, contar los movimientos «ahorro» del mes posteriores a la última edición del saldo de Ahorros y marcar el patrimonio «provisional» con el aviso «$500.00 apartados este mes no figuran en Ahorros; actualiza el saldo». No sumar el movimiento al saldo automáticamente: si la persona luego reescribe el saldo, se contaría dos veces.
- **Dependencias afectadas:** Balance, Patrimonio, Etapas («Patrimonio neto positivo»), patrimonioMensual; pruebas `verify-finance-centavos.js`, `verify-patrimonio-hoy.js`, `verify-patrimonial-summary.js`, `verify-etapas.js`. Relacionado con PF-AUDIT-001.
- **Riesgo de regresión:** Bajo para el aviso; Medio si se decide cambiar la cifra, porque las pruebas de patrimonio fijan el comportamiento actual.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de t9, el patrimonio sale «provisional» con el aviso de $500.00, o `netWorthToday === 7000` · Al editar el saldo de HYSA después del movimiento, el aviso desaparece · Sin movimientos de ahorro no hay aviso.
- **Prueba para verificar la corrección:** Extender `server/verify-patrimonial-summary.js` con Banco $2,000.00, Ahorros $5,000.00 y un movimiento «ahorro» de $500.00; esperar el aviso o el neto 7000.
- **Antecedente:** —
- **Puntuación:** financiero 65 · integridad 55 · funcional 55 · frecuencia 55 · experiencia 50 → **57.5**


### PF-AUDIT-006 · Reimportar un extracto que empieza o termina el mismo día que el anterior duplica el cargo que el banco reescribió
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (reimport.mjs).
- **Archivo y línea:** `src/banco/clasificar.js:185-186`, `src/banco/clasificar.js:206`, `src/banco/clasificar.js:222`
- **Página o módulo afectado:** Importar banco
- **Descripción:** Para detectar que el banco cambió el texto de un cargo ya importado, la regla exige que su fecha esté estrictamente dentro del rango del archivo nuevo. Si el cargo cae en el primer o el último día del archivo, no se marca como «reescrito» y queda excluido como candidato. La fila sale «nueva» y al aprobar la tanda se guarda dos veces.
- **Evidencia verificable:** Archivo A (18–20 dic 2026) con `12/20/2026,AMAZON MKTP PENDING,-25.10`. Archivo B con el mismo cargo asentado `12/20/2026,AMAZON MKTP US*1A2B AMZN.COM,-25.10`. Si B empieza el 20 dic → `→ nuevo`. Si B empieza el 19 dic → `→ revisar | Se parece a uno ya importado; el banco pudo cambiar el texto`. Código:
  ```js
  const reescritos = new Set(txns.filter((txn) => txn.bank && txn.accountId === cuentaId && !enArchivo.has(txn.bank.ref)
    && txn.date > fechas[0] && txn.date < fechas.at(-1)).map((txn) => txn.id));
  ```
- **Comportamiento actual:** El cargo de $25.10 se propone como nuevo y queda duplicado.
- **Comportamiento esperado:** Va a «revisar» como en el caso interior.
- **Causa raíz:** Desigualdad estricta (`>`, `<`) en el rango del archivo.
- **Impacto:** Financiero: gasto y saldo de la cuenta contados dos veces ($25.10 de más en el ejemplo).
- **Condiciones en las que ocurre:** Bajar el extracto cada semana con un día de solapamiento; el día frontera es donde suelen estar los cargos pendientes que el banco reescribe.
- **Solución recomendada:** Usar `>=` y `<=`. Un falso positivo solo cuesta un toque en «revisar»; un falso negativo cuesta un duplicado.
- **Dependencias afectadas:** Importar banco; pruebas `verify-importar-banco.js`, `verify-bank-flow.js`, `verify-bank-statement-review.js`.
- **Riesgo de regresión:** Bajo: solo amplía qué filas van a «revisar».
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** El caso «B empieza el 20 dic» da `revisar | Se parece a uno ya importado` · El caso interior sigue igual · Un cargo idéntico (misma huella) sigue como «ya importado».
- **Prueba para verificar la corrección:** Extender `server/verify-importar-banco.js` con los archivos A y B del ejemplo, B empezando en el día frontera; esperar grupo «revisar».
- **Antecedente:** —
- **Puntuación:** financiero 60 · integridad 65 · funcional 50 · frecuencia 45 · experiencia 40 → **55.0**


### PF-AUDIT-007 · Fondeo: marcar «Quemada» una cuenta que ya cobró borra su pago del neto y la cuenta como fallida
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (t10.mjs, confirmado por el coordinador).
- **Archivo y línea:** `src/propFirmsStats.js:46-51`, `src/propFirmsStats.js:67-75`, `src/propFirmsStats.js:78-80`, `server/financeBalances.js:246`, `src/simple/patrimonioResumen.js:51`, `src/pages/Balance.jsx:79`
- **Página o módulo afectado:** Fondeo, tarjeta «Fondeo (neto)» de Patrimonio y Balance
- **Descripción:** Un solo campo `status` mezcla el resultado de la evaluación y si hubo retiro. El pago solo suma cuando el estado es «pagada». Si una cuenta fondeada cobra y después se quema, al marcarla «Quemada» el cobro desaparece, la tasa de aprobación cae y la cuenta aparece como «pago anotado que todavía no cuenta».
- **Evidencia verificable:** Dos evaluaciones Lucid de $150.00; #1 «pagada» con pago $1,200.00 el 20 nov 2026; #2 «quemada» → `spent 300, payouts 1200, net 900, passRate 0.5`. Pasar #1 a «Quemada» → `spent 300, payouts 0, net -300, passRate 0, pendientes ['50K #1']`.
- **Comportamiento actual:** El neto de Fondeo pasa de $900.00 a −$300.00 y la aprobación de 50 % a 0 %.
- **Comportamiento esperado:** El pago con fecha pasada sigue contando (neto $900.00), la evaluación sigue aprobada (50 %) y #1 no aparece como pago pendiente.
- **Causa raíz:** `if (row.status === "pagada")` es la única puerta para `payoutAmount`; `passRate` cuenta «quemada» como fallida; el estado final pisa los anteriores.
- **Impacto:** Financiero: el neto de Fondeo muestra pérdida donde hubo ganancia ($1,200.00 menos en el ejemplo); no entra en el patrimonio neto, pero sí en la tarjeta «Fondeo (neto)». Funcional: invita a volver a marcar «Pagada», lo que borra que se quemó.
- **Condiciones en las que ocurre:** Cualquier evaluación con pago registrado que luego se marque «Quemada»; es el ciclo normal de una cuenta fondeada.
- **Solución recomendada:** Contar `payoutAmount` cuando el estado es «pagada» o cuando es «quemada» con `payoutDate` válida y pasada. En `passRate`, tratar como aprobada una «quemada» con pago mayor que 0. En `unpaidPayouts`, excluir las «quemada» con pago ya fechado. Así se mantiene la regla de `verify-prop-firms.js:22` (una «aprobada» no cuenta hasta marcarla pagada).
- **Dependencias afectadas:** Fondeo, Patrimonio, Balance; pruebas `server/verify.js:202-206`, `verify-prop-firms.js`.
- **Riesgo de regresión:** Bajo: regla aditiva para un estado; no cambia las cuentas «pagada» ni «aprobada».
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Tras quemar #1, `payouts 1200`, `net 900` y `passRate 0.5` · #1 fuera de `unpaidPayouts` · Una «aprobada» con pago sigue sin contar.
- **Prueba para verificar la corrección:** Extender `server/verify-prop-firms.js` con dos evaluaciones de $150.00, la primera «quemada» con pago $1,200.00 el 20 nov 2026; esperar `payouts 1200`, `net 900`, `passRate 0.5`.
- **Antecedente:** — (relacionado: mejoras-existentes-30 n.º 17, fecha de pago al marcar «Pagada»)
- **Puntuación:** financiero 60 · integridad 45 · funcional 65 · frecuencia 35 · experiencia 60 → **53.5**


### PF-AUDIT-008 · Un ingreso (reembolso) anotado en una tarjeta sube lo que se debe en vez de bajarlo
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (s1.mjs).
- **Archivo y línea:** `server/financeBalances.js:28`, `src/financialMap.js:190`, `src/Review.jsx:272`, `server/verify-household-lifecycle-scale.js:53`, `src/TxnAccountField.jsx:10-12`, `src/banco/clasificar.js:225`
- **Página o módulo afectado:** Cuentas, Mapa financiero, Liquidez, Balance/Patrimonio, Movimientos
- **Descripción:** En una tarjeta el saldo es «lo que debes». Un movimiento de sección «ingreso» en esa tarjeta (reembolso, devolución, cashback) suma al saldo, así que la deuda de la tarjeta sube. La regla está igual en el motor, en el Mapa, en la revisión de duplicados y en el ayudante de una prueba.
- **Evidencia verificable:** Banco $1,000.00; tarjeta «Visa» que debe $200.00; ingreso «Reembolso tienda» de $50.00 en Visa el 10 dic 2026 → `cuentas: [Visa, tarjeta, 250]`, `projectAccounts: [Visa, 250]`, `flow: 50`. Código:
  ```js
  if (txn.section === "ingreso") return amount;
  if (!FLOW_SECTIONS.has(txn.section)) return 0;
  if (card && (txn.section === "fijo" || txn.section === "variable")) return amount;
  ```
- **Comportamiento actual:** Visa pasa a deber $250.00.
- **Comportamiento esperado:** Visa pasa a deber $150.00, como con una transferencia de entrada o un pago de deuda.
- **Causa raíz:** La rama `ingreso` devuelve `+amount` antes de mirar si la cuenta es tarjeta, y en tarjeta `+` significa más deuda.
- **Impacto:** Financiero: el pasivo queda $100.00 por encima de lo correcto por cada $50.00 de reembolso (el doble del monto) y el patrimonio baja lo mismo.
- **Condiciones en las que ocurre:** Anotación manual de un ingreso en una cuenta tarjeta; el selector `TxnAccountField` lo permite. La importación bancaria ya manda los reembolsos a «revisar» (clasificar.js:225).
- **Solución recomendada:** En `accountEffect` y `accountDelta`, devolver `card ? -amount : amount` para la sección «ingreso». Cambiar igual la regla de exclusión en `Review.jsx:272` y el ayudante `shift` de `verify-household-lifecycle-scale.js:53`. No tocar cómo cuenta en el flujo del mes.
- **Dependencias afectadas:** Cuentas, Mapa, Liquidez, Patrimonio, revisión de duplicados; pruebas `verify-cuentas.js`, `verify-financial-map.js`, `verify-household-lifecycle-scale.js`, `verify-bank-flow.js`.
- **Riesgo de regresión:** Bajo: cambio de signo localizado; cambia saldos mostrados solo para quien ya tenga ingresos en tarjetas, y es cálculo, no dato guardado.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de s1, `Visa.balance === 150` en Cuentas y en `projectAccounts` · Excluir ese ingreso en Review devuelve Visa a $200.00 · Banco no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-cuentas.js` con tarjeta que debe $200.00 e ingreso de $50.00 en ella; esperar saldo 150 en `buildAccounts` y en `projectAccounts`.
- **Antecedente:** —
- **Puntuación:** financiero 65 · integridad 55 · funcional 55 · frecuencia 25 · experiencia 50 → **53.0**


### PF-AUDIT-009 · Renombrar un renglón de Límites deja sus gastos «sin línea» y el renglón en $0
- **Categoría:** Lógica de negocio
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (s3.mjs).
- **Archivo y línea:** `src/presupuestoRename.js:25-43`, `src/clientEntityApi.js:192-208`, `server/index.js:580-605`, `src/simple/PresupuestoCompleto.jsx:202`, `src/pages/Presupuesto.jsx:272`
- **Página o módulo afectado:** Presupuesto/Límites, Hoy, Retos, Mes
- **Descripción:** Editar el nombre de un renglón en la tabla de Límites solo cambia `line.name`. Los gastos, la categoría, los topes de día/semana y las reglas siguen con el nombre viejo. El renglón renombrado queda en $0 gastado y aparece «gastaste sin línea». Renombrar desde Categorías sí arrastra todo: dos caminos con reglas distintas.
- **Evidencia verificable:** Renglón variable «Alimentos» de $300.00 con gasto «Alimentos» $120.00; renombrar el renglón a «Supermercado» → antes `line ["Alimentos",120], unplanned 0`; después `line ["Supermercado",0], unplanned {total 120, rows [Alimentos 120]}, cats ["Alimentos"], txns ["Alimentos"]`.
- **Comportamiento actual:** «Supermercado» dice $0.00 gastado y sale el aviso de $120.00 sin línea; la categoría «Alimentos» sigue en los selectores, así que los gastos nuevos tampoco caen en «Supermercado».
- **Comportamiento esperado:** El renombre del renglón se comporta como el de la categoría (arrastra gastos del grupo, categoría, topes, reglas, retos y previstos), o la pantalla avisa y manda a Categorías.
- **Causa raíz:** `patchBudget` no llama a `renameUses` ni a `patchCategory`; el vínculo renglón↔gasto es por nombre.
- **Impacto:** Funcional: Límites, Hoy y Retos muestran margen falso (renglón a $0 → «te queda todo», $120.00 de más en el ejemplo).
- **Condiciones en las que ocurre:** Editar el nombre de un renglón en Límites (diseño nuevo o clásico).
- **Solución recomendada:** En `patchBudget` (cliente y server/index.js:580), si cambia `name` y existe una categoría del mismo grupo con el nombre viejo y ningún otro renglón del grupo lo usa, aplicar el mismo renombre que `patchCategory`. Si otro renglón (otra semana) comparte el nombre, pedir confirmación antes de arrastrar.
- **Dependencias afectadas:** Límites, Hoy (topes), Retos, Mes; pruebas `verify-presupuesto.js`, `verify-categorias.js`, `verify-topes.js`. Relacionado con PF-AUDIT-003 (mismo mecanismo de renombre) y con los topes huérfanos de integration2.
- **Riesgo de regresión:** Medio: los renglones son por periodo y pueden repetirse por semana; hay que decidir qué pasa cuando varios comparten nombre.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Tras renombrar, la fila muestra `["Supermercado",120]` · `budgetUnplanned.total === 0` · La categoría y los topes pasan a «Supermercado» · El servidor local da lo mismo.
- **Prueba para verificar la corrección:** Extender `server/verify-presupuesto.js` con renglón variable «Alimentos» $300.00 y gasto $120.00; renombrar a «Supermercado» y comprobar gastado 120 y sin gasto fuera de línea.
- **Antecedente:** AUDITORIA B7 / TECH_DEBT TD21 (abierto; esta ruta no estaba listada)
- **Puntuación:** financiero 45 · integridad 55 · funcional 65 · frecuencia 40 · experiencia 60 → **52.2**


### PF-AUDIT-010 · Un gasto variable, fijo o de ahorro con el nombre de una deuda cuenta como pago de esa deuda
- **Categoría:** Lógica de negocio
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (s9.mjs, estado «antes»).
- **Archivo y línea:** `server/ledgerRules.js:50-54`, `server/finance.js:499`, `server/finance.js:256-266`, `src/deudasStats.js:286`, `server/verify-ledger-rules.js:161-177`
- **Página o módulo afectado:** Pasivos, Deudas, Simulador, plan de salida
- **Descripción:** `recordedDebtTxns` toma como pago cualquier movimiento cuyo nombre coincida con una deuda, de cualquier sección salvo ingreso, transferencia o compra con tarjeta. Un gasto de gasolina «Carro» suma a «Pagado» y baja el saldo tras pago del préstamo «Carro». En cambio Próximos (`allocateNamedPayments`) solo acepta otra sección con monto exacto y fecha a ±3 días: dos reglas para el mismo pago. La prueba `verify-ledger-rules.js:161-177` fija hoy este comportamiento como herencia de la hoja de cálculo («existing SUMIF behavior»).
- **Evidencia verificable:** Deuda «Carro» con saldo $5,000.00; pago de sección deuda «Carro» $300.00 y gasto variable «Carro» $40.00 → `totalPaid 340, balanceAfter 4660`. Código:
  ```js
  export function countsTowardDebtPaid(txn, byId) {
    if (!txn || isTransfer(txn) || txn.section === "ingreso") return false;
    if (isCardPurchase(txn, byId)) return false;
    return true;
  }
  ```
- **Comportamiento actual:** Pagado $340.00 y saldo tras pago $4,660.00.
- **Comportamiento esperado:** Pagado $300.00 y saldo tras pago $4,700.00; el gasto de $40.00 queda como gasto variable.
- **Causa raíz:** El vínculo deuda↔movimiento es solo por nombre en todas las secciones de gasto, heredado de la suma por nombre de la hoja original.
- **Impacto:** Financiero: saldo de deuda subestimado en cada gasto homónimo ($40.00 en el ejemplo) y Simulador con base equivocada.
- **Condiciones en las que ocurre:** Una categoría o concepto de gasto con el mismo nombre que una deuda (nombres genéricos como «Carro», «Casa», «Teléfono»).
- **Solución recomendada:** En `recordedDebtTxns` (finance.js:499) y en `src/deudasStats.js:286` exigir `txn.section === "deuda"`, o aplicar la misma regla cruzada estricta de `allocateNamedPayments` (monto exacto y fecha a ±3 días de un vencimiento). Cambiar el caso «cash same-name still pays debt» de `verify-ledger-rules.js:177`.
- **Dependencias afectadas:** Pasivos, Deudas, Simulador, «cubre interés»; pruebas `verify-ledger-rules.js`, `verify-deudas-detalle.js`. Misma familia que PF-AUDIT-003.
- **Riesgo de regresión:** Medio: cambia totales pagados de hogares que anotaron pagos de deuda en «fijo»; conviene un aviso para esas filas.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con el caso de s9, `totalPaid === 300` y `balanceAfter === 4700` · Un fijo homónimo con monto exacto el día del vencimiento sigue contando, igual que en Próximos · La prueba de verify-ledger-rules refleja la regla nueva.
- **Prueba para verificar la corrección:** Extender `server/verify-ledger-rules.js` con deuda «Carro», pago deuda $300.00 y gasto variable «Carro» $40.00; esperar `totalPaid 300`.
- **Antecedente:** AUDITORIA B7 / TECH_DEBT TD21 (vínculo por nombre)
- **Puntuación:** financiero 60 · integridad 55 · funcional 55 · frecuencia 35 · experiencia 40 → **52.0**


### PF-AUDIT-011 · Una deuda con cuotas a medida y meses de atraso no aparta el atraso en Cheque ni en Para gastar
- **Categoría:** Lógica de negocio
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (t4.mjs, confirmado por el coordinador).
- **Archivo y línea:** `src/paycheck.js:166-170`, `src/paycheck.js:172-183`, `src/disponibilidad.js:228`
- **Página o módulo afectado:** Cheque («Este cheque va así»), Hoy/Para gastar, pronóstico de caja
- **Descripción:** En `obligations()`, una deuda con plan de cuotas válido entra por una rama que termina en `continue`. El bloque que aparta el atraso queda después y nunca se ejecuta. Pasivos sigue diciendo que la deuda está atrasada, pero Cheque solo reserva las cuotas del mes y no muestra el aviso de atraso.
- **Evidencia verificable:** «Auto» con saldo $5,000.00, mínimo $300.00, día 25, `overdueMonths 2`; hoy 5 dic 2026. Sin plan → `overdueAmount 600`; Cheque reserva $900.00 (600 el 5 dic + 300 el 25 dic) y avisa «Auto lleva 2 meses atrasado». Con plan de 2 cuotas de $150.00 (10 y 25 dic) → `overdueAmount 600`; Cheque reserva $300.00; `warnings []`.
- **Comportamiento actual:** Cheque y Para gastar reservan $300.00 y no avisan del atraso.
- **Comportamiento esperado:** Se reservan los $600.00 de atraso más las cuotas del ciclo ($900.00) y sale el aviso, igual que sin plan.
- **Causa raíz:** El `continue` de la rama de plan (paycheck.js:166-170) se salta el bloque `if (d.overdue && …)` (línea 172). Ninguna prueba combina plan y atraso.
- **Impacto:** Financiero: «Para gastar» sobrestima el dinero libre justo en el atraso ($600.00 en el ejemplo), en la situación más delicada.
- **Condiciones en las que ocurre:** Deuda con plan de cuotas válido y `overdueMonths ≥ 1` (o atraso del ciclo).
- **Solución recomendada:** Evaluar el bloque de atraso antes de la rama de plan, o repetirlo dentro de ella, y conservar las cuotas del ciclo actual. Comprobar que los pagos del mes ya asignados por `allocateNamedPayments` no se resten dos veces.
- **Dependencias afectadas:** Cheque, Disponibilidad, pronóstico de caja, avisos; pruebas `verify-overdue-months.js`, `verify-paycheck.js`, `verify-disponibilidad.js`.
- **Riesgo de regresión:** Medio: puede duplicar la reserva si el atraso y la cuota del ciclo se solapan.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con plan y 2 meses de atraso, Cheque reserva $900.00 hasta el 31 dic 2026 · Sale el aviso «Auto lleva 2 meses atrasado» · Sin atraso, el plan reserva solo sus cuotas, como hoy.
- **Prueba para verificar la corrección:** Extender `server/verify-overdue-months.js` con «Auto» $5,000.00, mínimo $300.00, `overdueMonths 2` y plan de 2 cuotas de $150.00; esperar reserva 900 y el aviso.
- **Antecedente:** —
- **Puntuación:** financiero 70 · integridad 30 · funcional 65 · frecuencia 25 · experiencia 55 → **50.8**


### PF-AUDIT-012 · Extracto de tarjeta Chase: todos los pagos a la tarjeta se descartan por «el signo contradice el tipo»
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con bank1.mjs sobre el lector real de CSV, con encabezados de Chase y montos inventados.
- **Archivo y línea:** `src/banco/csv.js:370-376`, `src/banco/csv.js:435`, `src/banco/csv.js:440`, `src/banco/csv.js:446-449`, `src/simple/ImportarBanco.jsx:172`, `src/simple/ImportarBanco.jsx:489-498`
- **Página o módulo afectado:** Importar banco (lectura del CSV y lista «No se importan»).
- **Descripción:** `sentidoTipo` clasifica por palabras: `payment|pago|debit|fee` cuentan como salida. Se aplica también cuando el archivo ya trae signo, y si el signo no coincide la fila se descarta. En un extracto de tarjeta, «Payment» con monto positivo es dinero que entra (baja lo que debes), así que el pago mensual siempre queda fuera. En Chase cuenta corriente, `CREDIT` con `DEBIT_CARD` también se descarta porque «debit» gana.
- **Evidencia verificable:** encabezado `Transaction Date,Post Date,Description,Category,Type,Amount,Memo` con filas `Sale,-25.10` / `Payment,500.00` / `Return,10.00` →
  ```
  filas: [["2026-12-20",-2510,"AMAZON MKTP"],["2026-12-23",1000,"AMAZON REFUND"]]
  malas: [{"linea":3,"motivo":"el signo del monto contradice el tipo de cargo o abono"}]
  ```
  ```js
  const SALE = /debit|debito|cargo|retiro|withdraw|compra|purchase|payment|pago|fee|comision|^dr$/i;
  ```
- **Comportamiento actual:** el pago de $500.00 a la tarjeta no se importa ni se concilia; aparece solo en «No se importan».
- **Comportamiento esperado:** las 3 filas se importan como `[-2510, 50000, 1000]` y 0 malas; con signo explícito, el tipo solo veta cuando es inequívoco (`debit`/`credit` exactos, `DR`/`CR`).
- **Causa raíz:** lista de palabras genérica aplicada también a archivos con signo; la contradicción descarta la fila en vez de avisar.
- **Impacto:** financiero: el movimiento más grande del mes en la tarjeta (en el ejemplo, $500.00) queda fuera; el saldo de la cuenta-tarjeta queda alto por ese monto si no se revisa la lista de descartadas.
- **Condiciones en las que ocurre:** extractos con columna Type/Tipo y montos con signo (Chase tarjeta y corriente, y cualquier banco que use «Payment» para abonos). Paliativo: quitar a mano la columna «Cargo o abono» en «Columnas».
- **Solución recomendada:** cuando `sinSignoArchivo` es falso, usar el tipo solo si es inequívoco (`debit`, `credit`, `dr`, `cr` exactos) y no vetar por palabras de negocio (`payment`, `pago`, `DEBIT_CARD`, `fee`); o convertir la contradicción en aviso por fila.
- **Dependencias afectadas:** `src/banco/csv.js`, `server/verify-bank-single-row-sign.js` (los casos `+0.29,Debit` y `Credit Card Payment` sin signo deben seguir igual), `server/verify-importar-banco.js`.
- **Riesgo de regresión:** Medio: cambia qué filas se aceptan en todos los bancos; un archivo con signo invertido podría entrar sin aviso.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** el CSV Chase tarjeta de arriba da 3 filas `[-2510, 50000, 1000]` y 0 malas · `CREDIT,…,5.00,DEBIT_CARD` entra como +500 centavos · `+0.29,Debit` sigue en malas.
- **Prueba para verificar la corrección:** extender `server/verify-bank-single-row-sign.js` con los dos CSV de Chase (tarjeta y corriente) y las salidas esperadas.
- **Antecedente:** —
- **Puntuación:** financiero 55 · integridad 45 · funcional 60 · frecuencia 40 · experiencia 50 → **50.8**


### PF-AUDIT-013 · «Reemplazar todo» (importar JSON) se une con la nube en vez de reemplazarla si el aparato está atrasado
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P2
- **Estado de verificación:** Confirmado; unión real reproducida con Supabase falso y datos inventados; el camino de la pantalla se leyó en el código.
- **Archivo y línea:** `src/TusDatos.jsx:322`, `src/clientStore.js:548-570`, `src/clientStore.js:684`, `src/clientStore.js:704`, `src/sync/cloud.js:665`, `src/sync/cloud.js:812-823`, `src/sync/cloud.js:968-982`
- **Página o módulo afectado:** Tus datos › Importar JSON («Reemplazar todo») y «Empezar de cero».
- **Descripción:** La pantalla promete que «Reemplazar todo borra lo actual, también en la nube y en tus otros aparatos». Pero la importación solo marca el aparato como «pendiente»; al sincronizar, si la nube va por delante, se une con `mergeModels(base, importado, nube)`. `restoreCloudVersion` sí sincroniza y bloquea antes; la importación no.
- **Evidencia verificable:** Computadora con base rev N; el móvil ya subió rev N+1 (agregó «Uber» $15.00, cambió «Gas» a $45.00, deuda Visa $850.00). La computadora importa un JSON con solo `[Comida $10.00]` y sin deudas → tras sincronizar: `[[1,"Comida",10],[2,"Gas",45],[3,"Uber",15]]`, `debts [Visa 850]`, `choques 0`. Esperado: `[[1,"Comida",10]]`, sin deudas.
- **Comportamiento actual:** El hogar resultante no es el JSON importado y no hay aviso; vuelven datos que se querían quitar y se suben a todos los aparatos.
- **Comportamiento esperado:** La importación sincroniza y bloquea antes (como `restoreCloudVersion`), o se sube como reemplazo explícito contra la versión actual de la nube, sin unir.
- **Causa raíz:** `markHouseholdReplacement` solo se usa localmente; `cloud.js` no distingue un reemplazo de hogar de una edición normal.
- **Impacto:** Integridad: restaurar un respaldo tras un error grave puede dejar movimientos y saldos de deuda que se querían borrar. Vuelven datos de más, no se pierden.
- **Condiciones en las que ocurre:** Importar o «Empezar de cero» sin conexión o antes de la primera sincronización del aparato, con otro aparato que ya subió cambios. Con red, la sincronización al abrir suele poner la base al día antes.
- **Solución recomendada:** Antes de `importModel`/`resetToSeed` con nube activa, `await syncNow()` y bloquear si queda algo pendiente (reutilizar `restoreBlocker`). Tras reemplazar, marcar la meta como reemplazo y, en `runOnce`, subir el modelo local con la versión actual de la nube sin unir (con respaldo local previo).
- **Dependencias afectadas:** `src/sync/cloud.js` (`runOnce`, `onLocalWrite`), `src/clientStore.js`, `src/TusDatos.jsx`, `server/verify-sync-offline.js`, `server/verify-tus-datos.js`.
- **Riesgo de regresión:** Medio: toca el ciclo de sincronización; un reemplazo mal marcado podría pisar cambios legítimos de otro aparato.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con base rev 3 y nube rev 4 con filas extra, tras importar y sincronizar la nube y el aparato son exactamente el JSON importado · O la importación se rechaza con un mensaje claro · Con base al día no cambia nada
- **Prueba para verificar la corrección:** Ampliar `server/verify-sync-offline.js` (Supabase falso) con el caso «base atrasada + Reemplazar todo».
- **Antecedente:** AUDITORIA.md A2 (el aviso de reemplazo pasó a decir que también afecta la nube, arreglado #158; este camino sigue abierto).
- **Puntuación:** financiero 45 · integridad 65 · funcional 55 · frecuencia 10 · experiencia 50 → **47.2**


### PF-AUDIT-014 · Borrar el pago de un previsto y anotar otro gasto lo vuelve a marcar pagado (id reutilizado)
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real. Con la sincronización activa los ids nuevos parten de la hora y no se reutilizan, así que pasa sin nube o en el servidor SQLite local.
- **Archivo y línea:** `src/clientStore.js:1189-1205`, `src/clientStore.js:125-131`, `server/plansJournal.js:18-30`, `server/plansJournal.js:183`, `server/finance.js:1221`, `src/sync/cloud.js:391`, `src/sync/cloud.js:935`, `server/index.js:1161-1181`, `server/db.js:91`
- **Página o módulo afectado:** Futuro › Planificar, Próximos, Liquidez, Mes.
- **Descripción:** Al borrar un movimiento, `deleteTxn` no limpia `plan.paidTxnId`. Sin nube, el siguiente id es `max + 1`, así que el próximo gasto cualquiera recibe el mismo id. El previsto vuelve a «pagado», ligado a un gasto que no tiene nada que ver, y desaparece del radar.
- **Evidencia verificable:** Previsto «Seguro carro» $300.00 pagado con el movimiento id 1 → borrar ese movimiento → `pending [Seguro carro por_apartar]`, `stored paidTxnId 1` → anotar «Alimentos» $12.50 (recibe id 1) → `pending []`, `paid [Seguro carro, 1, 2026-12-30]`.
- **Comportamiento actual:** El previsto de $300.00 vuelve a pagado y sale de Futuro, Próximos y del pronóstico de caja.
- **Comportamiento esperado:** El previsto sigue pendiente; el vínculo se borra al borrar el movimiento.
- **Causa raíz:** El vínculo plan → movimiento es un id numérico reutilizable y `unlinkDeletedTxns` solo se aplica al leer, no se guarda al borrar el movimiento ni el mes. SQLite usa `INTEGER PRIMARY KEY` sin AUTOINCREMENT y también reutiliza el id máximo.
- **Impacto:** Financiero: una obligación real ($300.00) desaparece sin aviso.
- **Condiciones en las que ocurre:** Sin nube activa o con el servidor SQLite local; borrar el movimiento con el id más alto (lo normal: el último anotado) o borrar un mes; luego anotar cualquier cosa.
- **Solución recomendada:** En `deleteTxn`, `deleteTransfer` y `deleteMonth` (cliente y servidor) aplicar `model.plans = unlinkDeletedTxns(...)` y guardarlo. Opcional más firme: guardar también el `creationId` del movimiento en el plan y exigir que coincida.
- **Dependencias afectadas:** `src/clientStore.js`, `server/index.js`, `server/plansJournal.js`; relacionado con PF-AUDIT-020 (vínculos que sobreviven al borrar).
- **Riesgo de regresión:** Bajo: la limpieza ya existe y se usa al leer; solo se persiste antes.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Tras borrar el pago, `paidTxnId` guardado es null · Un gasto nuevo con el mismo id no reactiva el previsto · Igual en el servidor SQLite
- **Prueba para verificar la corrección:** Ampliar `server/verify-plan-reservations.js` con el caso «pagar previsto → borrar pago → anotar gasto nuevo» sin `idFloor`, y el mismo caso por HTTP contra el servidor local.
- **Antecedente:** —
- **Puntuación:** financiero 50 · integridad 60 · funcional 50 · frecuencia 15 · experiencia 45 → **46.8**


### PF-AUDIT-015 · Widget y push «deuda vence en 3 días» avisan de una deuda ya pagada y tapan la que sigue pendiente
- **Categoría:** Integración entre módulos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/ritmoSnapshot.js:131-137`, `src/ritmoSnapshot.js:224`, `supabase/functions/ritmo-push/reglas.js:122-131`
- **Página o módulo afectado:** Widget de iPhone (Scriptable) y aviso push de las 8 AM; contraste con Hoy y Próximos.
- **Descripción:** `deudaProxima` elige la deuda con saldo cuya fecha viene primero y no mira si ya se pagó este ciclo. Próximos y Hoy sí marcan «Pagado ✓». El widget y el push avisan de una deuda pagada, y la que sigue pendiente puede no recibir nunca su aviso de 3 días ese mes.
- **Evidencia verificable:** Visa (mínimo $50.00, vence el 20) pagada con $50.00 el 10 dic 2026; Préstamo (mínimo $120.00, vence el 28) sin pagar; hoy 16 dic → Próximos `[Visa 2026-12-20 «Pagado ✓» 0], [Prestamo 2026-12-28 «Pendiente» 120]`; widget `deudaProxima {"nombre":"Visa","fecha":"2026-12-20","dias":4,"minimo":50,"balance":1000}`.
- **Comportamiento actual:** El widget dice «Visa vence en 4 días · mínimo $50.00» y el 17 dic el push dirá «Visa vence en 3 días. Mínimo $50.00.» aunque ya se pagó. Hoy dice que lo próximo es Préstamo $120.00.
- **Comportamiento esperado:** `deudaProxima` toma la primera fila de `state.upcoming` con fuente deuda, estado distinto de «Pagado ✓» y `remaining > 0`, con `minimo = remaining` y saldo tras pagos.
- **Causa raíz:** El snapshot recalcula «la próxima deuda» desde `debts.rows` con su propia regla en vez de usar el motor de vencimientos, aunque el propio archivo dice que el panel es la única fuente de verdad (ritmoSnapshot.js:5).
- **Impacto:** Financiero/funcional: recordatorio falso que puede llevar a pagar dos veces ($50.00 en el ejemplo) y recordatorio perdido para el pago real ($120.00).
- **Condiciones en las que ocurre:** Cualquier deuda pagada antes de su fecha, que es lo habitual.
- **Solución recomendada:** Construir `deudaProxima` desde las filas de vencimientos (`upcoming.horizonRows`/`rows`) con el filtro de arriba y mandar `remaining` y el saldo tras pagos. El contrato v2 del snapshot no cambia de forma.
- **Dependencias afectadas:** `src/ritmoSnapshot.js`, función `ritmo-push` (lee el mismo objeto), `server/verify-ritmo-snapshot.js`, `server/verify-ritmo-push.js`.
- **Riesgo de regresión:** Bajo: un solo campo del snapshot; la forma no cambia.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de arriba, `deudaProxima` es Préstamo 2026-12-28 con mínimo $120.00 · Con todas las deudas pagadas, `deudaProxima` es null · `reglaDeudaVence` no avisa de una deuda «Pagado ✓»
- **Prueba para verificar la corrección:** Ampliar `server/verify-ritmo-snapshot.js` con el caso «Visa pagada antes de vencer + Préstamo pendiente».
- **Antecedente:** —
- **Puntuación:** financiero 40 · integridad 30 · funcional 55 · frecuencia 55 · experiencia 55 → **44.2**


### PF-AUDIT-016 · Quitar una cuenta de inversión cambia sus metas a «todo el portafolio» sin avisar
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (clientApi).
- **Archivo y línea:** `src/clientEntityApi.js:359-371`, `server/index.js:833-845`, `server/financeBalances.js:130-140`, `server/financeBalances.js:229`, `src/pages/Equity.jsx:337-343`
- **Página o módulo afectado:** Capital › Cuentas de inversión y Metas de inversión; «Metas cumplidas».
- **Descripción:** Al borrar una cuenta de inversión, sus metas quedan con `investmentAccountId = null`. Para el cálculo, null significa «todo el portafolio», así que la meta pasa a medir otro dinero. El aviso de borrado solo habla de las posiciones, no de las metas. Pasa igual en la versión local (SQLite).
- **Evidencia verificable:** Cuentas «Roth IRA» ($1,000.00 en VTI) y «Brokerage» ($9,000.00 en QQQ); meta «Llenar Roth 2027» de $7,000.00 sobre Roth IRA. Antes: `scope 1 Roth IRA actual 1000 progreso 0.1428 falta 6000`. Tras `deleteInvestmentAccount(Roth)`: `scope null actual 10000 progreso 1.4286 falta -3000`.
- **Comportamiento actual:** Una meta al 14% pasa a 143% y «¡Listo!», y cuenta en «Metas cumplidas».
- **Comportamiento esperado:** No dejar borrar la cuenta mientras tenga metas ligadas, o avisarlo en el confirm y dejar la meta sin alcance (progreso null), nunca leerla como «todo».
- **Causa raíz:** `null` significa a la vez «todo el portafolio» (elegido) y «la cuenta ya no existe».
- **Impacto:** Financiero e integridad: avance de meta falso (+$3,000.00 de sobra en el ejemplo); la persona puede dar por cumplida una meta de retiro.
- **Condiciones en las que ocurre:** Borrar una cuenta de inversión que tiene metas ligadas, también si el borrado llega por sincronización desde otro aparato.
- **Solución recomendada:** En `deleteInvestmentAccount` (cliente y servidor local), si hay metas con ese id, fallar con «Cambia antes el alcance de N metas», o marcarlas `scopeMissing` y dar progreso null; que el confirm de Equity.jsx nombre las metas afectadas.
- **Dependencias afectadas:** Capital (Equity), `buildInvestments` y `goalsOnTrack`, unión de `investmentGoals` en la sincronización, `server/index.js`. Relacionado con PF-AUDIT-060 (misma pantalla).
- **Riesgo de regresión:** Medio: cambia una regla de borrado que ya prueba `verify-patrimony-identities.js` (línea 69).
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Borrar una cuenta con metas falla con mensaje, o la meta queda con progreso null · la meta no entra en «Metas cumplidas» · el confirm nombra las metas afectadas.
- **Prueba para verificar la corrección:** Extender `server/verify-goal-progress.js` con el caso Roth IRA $1,000.00 + Brokerage $9,000.00 y meta $7,000.00: tras borrar Roth IRA, `progressPct` no es 1.4286 y `goalsOnTrack` no sube.
- **Antecedente:** —
- **Puntuación:** financiero 45 · integridad 60 · funcional 45 · frecuencia 10 · experiencia 50 → **44.0**


### PF-AUDIT-017 · Un fallo al guardar se pierde sin aviso si otra acción entra en la cola antes de mostrarse
- **Categoría:** Testing y manejo de errores
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con save-gen.mjs (copia fiel de `save()` sobre el `createSaveQueue` real). Falta probarlo en navegador.
- **Archivo y línea:** `src/App.jsx:670-694`, `src/App.jsx:673`, `src/App.jsx:688-690`, `src/saveQueue.js:10-12`, `src/simple/DeudasEncabezado.jsx:131-141`, `src/simple/DeudasEncabezado.jsx:220`, `src/simple/DeudasEncabezado.jsx:241`, `src/simple/DeudasEncabezado.jsx:266`
- **Página o módulo afectado:** aviso global de error; Deudas (estrategia, pago extra), editores de movimiento, Mes, Futuro, Revisión, Ciclos.
- **Descripción:** `save()` pinta el error en un `setTimeout(…, 0)` y solo si `saveGeneration.current === generation`. La siguiente acción de la cola arranca en una microtarea (antes del `setTimeout`), sube la generación y además hace `setError("")`. Si la primera falla y la segunda ya estaba en cola, el error de la primera no se muestra nunca. Varios llamadores hacen `.catch(() => {})` y dependen solo de ese aviso.
- **Evidencia verificable:** acción 1 rechaza con «El almacenamiento del navegador está lleno…», acción 2 en cola resuelve → `errores mostrados: []`; control con una sola acción → `["solo"]`.
  ```js
  setTimeout(() => {
    if(saveGeneration.current===generation&&!isInlineError(saveError))setError(saveError?.message||"No se pudo guardar");
  },0);
  ```
- **Comportamiento actual:** se toca «Avalancha» (falla) y enseguida «+$50» (se guarda): no aparece nada y parece que ambos quedaron.
- **Comportamiento esperado:** el error de la primera acción sigue visible hasta que esa acción (o un reintento) termine bien.
- **Causa raíz:** la regla «solo el último guardado pinta» se aplica también a errores; el retraso de un tick para dejar actuar a los editores en línea abre la ventana.
- **Impacto:** financiero: un cambio de dinero (estrategia, pago extra, fecha, borrado) no guardado sin aviso.
- **Condiciones en las que ocurre:** dos acciones seguidas con la primera fallando (doble toque, dos selectores, o una acción interna encolada justo después).
- **Solución recomendada:** no descartar errores por generación: guardar el último error no-inline y limpiarlo solo cuando la acción que lo causó (o la que la reintenta) termine bien; quitar el `setError("")` incondicional al inicio de cada acción.
- **Dependencias afectadas:** `src/App.jsx` (aviso global), suites `verify-errores-visibles.js`, `verify-inline-*-browser.mjs`, `verify-quick-error-visibility-browser.mjs`.
- **Riesgo de regresión:** Medio: toca el aviso global; un error inline podría mostrarse dos veces.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** con la primera acción fallando y la segunda bien, el error de la primera queda visible · con una sola acción el comportamiento no cambia · un error inline no aparece también arriba.
- **Prueba para verificar la corrección:** extender `server/verify-save-queue.js` (o `server/verify-errores-visibles.js`) con el caso de save-gen.mjs: dos acciones en cola, la primera rechaza, se exige ver su mensaje.
- **Antecedente:** M18 (errores tragados al guardar, ya arreglado en otra forma)
- **Puntuación:** financiero 40 · integridad 50 · funcional 45 · frecuencia 25 · experiencia 60 → **43.2**


### PF-AUDIT-018 · «Disponible» resta los gastos guardados hasta el cobro y también cada gasto que ya anotas
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (s2.mjs).
- **Archivo y línea:** `src/disponibilidad.js:231-232`, `server/paycheckSettings.js:7`, `src/simple/Cheque.jsx:48`
- **Página o módulo afectado:** Hoy y Para gastar (Disponible hoy/semana), Cheque
- **Descripción:** «Gastos hasta cobrar» se guarda con el hogar como valor que se repite cada cobro. `disponibilidad()` resta ese monto del saldo de hoy, que ya bajó por los gastos anotados. Cada gasto del súper que ya estaba dentro de esa reserva se cuenta dos veces, y la cifra guardada nunca caduca.
- **Evidencia verificable:** Banco $1,000.00, cheque neto $800.00, «Gastos hasta cobrar» $300.00 guardado, cobro el vie 18 dic 2026. Mié 16 sin gastos → `hoy 350, semana 700` (saldo 1000, gastos 300). Mié 16 tras anotar «Súper» $100.00 → `hoy 250, semana 600` (saldo 900, gastos 300). Jue 17 → `semana 600`.
- **Comportamiento actual:** Disponible de la semana baja de $700.00 a $600.00 por un gasto ya previsto.
- **Comportamiento esperado:** Semana sigue en $700.00 y el desglose dice «Gastos hasta cobrar $300.00 − $100.00 ya anotados», o aparece un aviso de que el monto guardado está desactualizado.
- **Causa raíz:** El campo es un escenario para teclear «lo que falta por registrar» en el momento (texto de Cheque.jsx:48), pero se lee días después junto con un saldo que sí se mueve.
- **Impacto:** Financiero: Disponible subestimado hasta por todo lo anotado de la semana ($100.00 de $700.00 en el ejemplo, 14 %).
- **Condiciones en las que ocurre:** Cualquier semana en que se anoten gastos que ya estaban dentro de «Gastos hasta cobrar».
- **Solución recomendada:** Guardar la fecha del escenario (`essentialsAsOf`) y descontar de `essentials` los gastos variables líquidos anotados desde esa fecha, sin bajar de 0; mostrar el descuento en el desglose. Alternativa mínima: aviso en Disponible cuando hay gastos variables posteriores al guardado.
- **Dependencias afectadas:** Disponibilidad, Cheque, PaycheckPeek, trazabilidad del desglose; pruebas `verify-disponibilidad.js`, `verify-paycheck.js`.
- **Riesgo de regresión:** Medio: cambia una cifra que ven tres pantallas y hay que no descontar gastos de otros ciclos.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con el caso de s2, tras anotar $100.00 el 16 dic, `semana` sigue en 700 y el desglose dice gastos 200 · Un gasto anterior a la fecha del escenario no descuenta · El valor nunca baja de 0.
- **Prueba para verificar la corrección:** Extender `server/verify-disponibilidad.js` con banco $1,000.00, cheque $800.00, gastos hasta cobrar $300.00 y un gasto variable de $100.00 el 16 dic 2026; esperar semana 700.
- **Antecedente:** —
- **Puntuación:** financiero 40 · integridad 20 · funcional 50 · frecuencia 65 · experiencia 55 → **42.2**


### PF-AUDIT-019 · Los recurrentes («Repetir cada mes») no aparecen en Próximos, Pagos fijos, Calendario ni Liquidez
- **Categoría:** Integración entre módulos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real y comprobado con grep.
- **Archivo y línea:** `server/recurring.js:259`, `server/recurring.js:285`, `src/simple/MesPlan.jsx:341-342`, `server/finance.js:893`, `src/cashForecast.js`, `src/liquidityTimeline.js:82`, `src/simple/pagosFijos.js`, `src/proximosStats.js`
- **Página o módulo afectado:** Próximos, Pagos fijos, Calendario, Liquidez, pronóstico de caja.
- **Descripción:** Las reglas de recurrentes y sus borradores solo los lee Mes. Ningún cálculo de vencimientos ni de caja los mira. Un cargo que el usuario declaró «se repite cada mes» no existe para el resto del panel hasta que se crea el mes siguiente.
- **Evidencia verificable:** Gasto fijo «Vivienda» $450.00 el 5 dic 2026 con «Repetir cada mes»; hoy 30 dic → `rules [Vivienda monthly 450]`, `drafts [2026-12-05 confirmed]`, `upcoming []`, `plansPending 0`. El cargo del 5 ene 2027 no está en ninguna lista. `grep -l recurring` en server/finance.js, src/cashForecast.js, src/liquidityTimeline.js, src/financialMap.js, src/simple/pagosFijos.js, src/proximosStats.js no devuelve nada.
- **Comportamiento actual:** Próximos dice que no hay nada que pagar; Calendario vacío; Liquidez no descuenta los $450.00.
- **Comportamiento esperado:** La próxima ocurrencia de cada regla activa aparece «por confirmar» en Próximos, Calendario y Liquidez, sin duplicar si ya hay un renglón fijo con día de pago o un previsto del mismo nombre.
- **Causa raíz:** El motor de recurrentes vive aparte; sus borradores solo se crean al abrir o crear el mes y solo Mes los lee.
- **Impacto:** Financiero: pronóstico de caja optimista por la suma de los recurrentes del horizonte ($450.00 en el ejemplo).
- **Condiciones en las que ocurre:** Recurrentes sin renglón fijo con día de pago equivalente, en los días antes de que exista el mes siguiente.
- **Solución recomendada:** Exponer en el estado las ocurrencias de `occurrencesInMonth` dentro del horizonte de Próximos y sumarlas en `upcoming` y en el pronóstico de caja, con la misma deduplicación por nombre que usa `subscriptionPlanBridge`.
- **Dependencias afectadas:** `server/finance.js` (upcoming), `src/cashForecast.js`, `src/liquidityTimeline.js`, `src/financialMap.js`, Pagos fijos; relacionado con PF-AUDIT-029 (fuente común de vencimientos).
- **Riesgo de regresión:** Medio: riesgo de contar dos veces un recurrente que ya tiene renglón fijo o previsto.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con el caso de arriba, Próximos contiene «Vivienda 2027-01-05 $450.00» por confirmar · Liquidez lo descuenta · Con un renglón fijo «Vivienda» con día 5 no se duplica
- **Prueba para verificar la corrección:** Ampliar `server/verify-recurring.js` (y `server/verify-proximos.js`) con una regla mensual y hoy 30 dic, comprobando la ocurrencia del 5 ene y la ausencia de duplicado.
- **Antecedente:** —
- **Puntuación:** financiero 45 · integridad 25 · funcional 55 · frecuencia 45 · experiencia 45 → **42.0**


### PF-AUDIT-020 · Borrar una deuda deja vivos sus previstos y pagos; una deuda nueva con el mismo nombre hereda el historial
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/clientEntityApi.js:110-114`, `server/finance.js:471`, `server/finance.js:499-500`, `server/finance.js:584-590`, `src/clientEntityApi.js:257-264`
- **Página o módulo afectado:** Pasivos → Futuro, Liquidez, Pagos sueltos, Presupuesto («sin línea»).
- **Descripción:** `deleteDebt` solo quita la fila de `model.debts`. Los previstos de tipo deuda, los pagos sueltos y los movimientos de pago quedan vivos, ligados por nombre. Si luego se crea otra deuda con el mismo nombre, hereda todos esos pagos.
- **Evidencia verificable:** Deuda «Visa» con un pago de $200.00, un pago suelto de $100.00 y un previsto «Abono Visa» $150.00 en enero. Tras borrarla → `debts 0, plansPending [Abono Visa deuda Visa], manual 1, unplanned total 200 [Visa]`. Nueva «Visa» con saldo y original $300.00 → `totalPaid 300, percentPaid 1`.
- **Comportamiento actual:** El previsto de $150.00 a una deuda que ya no existe sigue restando en Futuro y Liquidez; el pago de diciembre pasa a «Gastaste $200.00 sin línea»; la tarjeta nueva nace 100% pagada.
- **Comportamiento esperado:** Al borrar, avisar y ofrecer qué hacer con previstos y pagos (borrar o conservar como historial cerrado), como ya hace `deleteAccount`; una deuda nueva no hereda pagos anteriores a su alta, o se pide otro nombre.
- **Causa raíz:** No hay clave de deuda en txns, manualPayments ni plans (se liga por nombre), y el borrado no tiene cascada ni guardia.
- **Impacto:** Financiero/integridad: salida fantasma de $150.00 en el pronóstico; % pagado y plan de salida falsos para la deuda nueva ($300.00 contados como pagados).
- **Condiciones en las que ocurre:** Cerrar una deuda borrándola y luego abrir otra con el mismo nombre («Visa», «Préstamo»).
- **Solución recomendada:** Guardia en `deleteDebt` (cliente y servidor) que cuente previstos y pagos y pida decidir. Al crear una deuda con nombre ya usado, ignorar pagos anteriores a su fecha de alta o exigir un nombre distinto.
- **Dependencias afectadas:** `src/clientEntityApi.js`, `server/index.js` (DELETE /api/debts), `server/finance.js`; mismo origen «identidad por nombre» que los hallazgos de renombrar deuda/categoría; relacionado con PF-AUDIT-037 (borrado que no comprueba nada).
- **Riesgo de regresión:** Medio: cambia el flujo de borrar en Pasivos y la cuenta de pagos de deudas nuevas.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Borrar una deuda con previstos o pagos pide confirmación o retira los previstos · Una deuda nueva homónima tiene `totalPaid 0` · El pago viejo no aparece como «sin línea» sin explicación
- **Prueba para verificar la corrección:** Ampliar `server/verify-deudas-saldadas.js` (o `server/verify-client.js`) con el caso «borrar Visa con pagos y previsto → crear Visa nueva».
- **Antecedente:** AUDITORIA.md B7 / TECH_DEBT TD21 (entidades ligadas por nombre).
- **Puntuación:** financiero 40 · integridad 55 · funcional 45 · frecuencia 15 · experiencia 45 → **41.5**


### PF-AUDIT-021 · «Promedio de N meses» de Movimientos incluye el mes en curso y no cuadra con Anual
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/movimientosStats.js:20-26`, `src/pages/Detalle.jsx:59`, `src/pages/Detalle.jsx:294`, `src/pages/Detalle.jsx:316`, `server/finance.js:948-957`, `server/finance.js:1274-1284`, `src/pages/Anual.jsx:28-31`, `src/pages/Anual.jsx:70-72`
- **Página o módulo afectado:** Movimientos (Detalle) › tabla de tendencia; Anual.
- **Descripción:** `trendTotals` promedia toda fila con datos, incluido el mes que no ha cerrado y meses con movimientos por confirmar. Anual promedia solo meses cerrados y verificados. La misma tabla de meses da dos promedios distintos, y un mes a medias se anuncia como «cerró con flujo negativo».
- **Evidencia verificable:** Oct y nov: ingreso $2,000.00, gasto $1,500.00. Dic (hoy 16 dic 2026, en curso): ingreso $1,000.00, gasto $1,200.00. Anual → `average flow 500, months 2, closed 2`. Movimientos → `months 3, average.flow 266.67, average.ingreso 1666.67, negative 1`.
- **Comportamiento actual:** Anual dice «Sobrante promedio $500.00 (2 meses cerrados)». Movimientos dice «Promedio de 3 meses: $266.67» y «1 mes cerró con flujo negativo», aunque diciembre no ha cerrado.
- **Comportamiento esperado:** Movimientos usa el mismo criterio que Anual (meses cerrados sin filas por confirmar) o directamente `state.annual.average`, y solo dice «cerró» de meses cerrados.
- **Causa raíz:** Helper de página con su propia regla (`rows.filter(r => r.hasData)`) en vez del promedio del servidor, que ya excluye el mes actual y los pendientes.
- **Impacto:** Financiero/funcional: el sobrante promedio sale 47% más bajo en el ejemplo ($266.67 frente a $500.00) y cae cada inicio de mes; aviso falso de mes negativo.
- **Condiciones en las que ocurre:** Siempre que el mes actual tenga movimientos (casi siempre), sobre todo en la primera quincena; también con meses futuros que ya tengan movimientos del plan.
- **Solución recomendada:** En Detalle.jsx mostrar `state.annual.average` (con `months`/`closed`) en la fila de promedio; contar negativos solo entre meses cerrados, o cambiar el texto a «en negativo».
- **Dependencias afectadas:** `src/movimientosStats.js`, `src/pages/Detalle.jsx`, `server/verify-movimientos.js`, `server/verify-proyeccion-anual.js`.
- **Riesgo de regresión:** Bajo: solo lectura en una pantalla; el promedio del servidor ya está probado.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de arriba, Movimientos muestra flujo promedio $500.00 de 2 meses · El aviso de flujo negativo no menciona diciembre · Anual y Movimientos dan la misma cifra
- **Prueba para verificar la corrección:** Ampliar `server/verify-movimientos.js` con el caso oct/nov cerrados + dic en curso y comparar contra `state.annual.average` calculado por `server/finance.js`.
- **Antecedente:** AUDITORIA.md B15 (los promedios del año pasaron a usar solo meses cerrados; Movimientos quedó fuera).
- **Puntuación:** financiero 30 · integridad 30 · funcional 40 · frecuencia 80 · experiencia 45 → **41.0**


### PF-AUDIT-022 · La suite verde exige el patrimonio neto con el pago de deuda restado dos veces
- **Categoría:** Testing y manejo de errores
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el motor real (nw.mjs).
- **Archivo y línea:** `server/verify-finance-centavos.js:22`, `server/verify-finance-centavos.js:23-30`, `server/finance.js:1315-1319`, `server/finance.js:605`, `src/debtBalanceAnchor.js:1-4`
- **Página o módulo afectado:** `npm test` (suite `verify-finance-centavos`); indirectamente Patrimonio y Cuentas.
- **Descripción:** la suite fija como correcto un patrimonio que resta la deuda a su saldo antes del pago mientras el efectivo ya bajó por ese pago. Son 257 aserciones: una en la línea 22 y 256 en el bucle (línea 30). Cualquier arreglo de PF-AUDIT-001 pone la suite en rojo y empuja a «arreglar la prueba» volviendo al bug.
- **Evidencia verificable:** modelo de la línea 22 (deuda de $1,000.01, pago de $0.80 = 0.1+0.7): `{cash: 9.21, debtCurrentBalance: 1000.01, balanceAfter: 999.21, paid: 0.8, netWorth: -990.8}`. La prueba exige `-990.8` (9.21 − 1,000.01); lo correcto es 9.21 − 999.21 = −990.00.
  ```js
  assert.equal(s.accounts.rows[0].balance,9.21);assert.equal(s.balance.netWorth,-990.8);
  assert.equal(out.balance.netWorth,-900);
  ```
- **Comportamiento actual:** la suite pasa solo si el neto cuenta dos veces cada pago.
- **Comportamiento esperado:** −$990.00 en la línea 22 y `100.01 − (1000.01 − sum)` en el bucle.
- **Causa raíz:** las expectativas se copiaron de la salida del motor, no se derivaron a mano; nadie comparó `balance.debts` con la suma de `balanceAfter`.
- **Impacto:** confianza falsa sobre la cifra más visible (Patrimonio); bloquea el arreglo de PF-AUDIT-001. En el ejemplo, $0.80 de diferencia; en el bucle, el monto entero pagado.
- **Condiciones en las que ocurre:** cada `npm test` y cada PR.
- **Solución recomendada:** en el mismo PR que PF-AUDIT-001, cambiar las dos expectativas a valores derivados a mano (−990.00 y `(10001-(100001-sum))/100`) y añadir la aserción cruzada `balance.debts === Σ balanceAfter` cuando no hay ancla posterior.
- **Dependencias afectadas:** PF-AUDIT-001 (mismo PR, obligatorio); `server/finance.js` bloque `balance`.
- **Riesgo de regresión:** Bajo: solo pruebas; el riesgo está en PF-AUDIT-001.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** con el modelo de nw.mjs `netWorth === -990` y la suite verde · revertir el arreglo de PF-AUDIT-001 pone la suite en rojo · la aserción cruzada pasa en los 256 casos.
- **Prueba para verificar la corrección:** corregir y ampliar `server/verify-finance-centavos.js` (líneas 22 y 30) con la aserción cruzada de deudas.
- **Antecedente:** — (prueba ligada a PF-AUDIT-001)
- **Puntuación:** financiero 40 · integridad 35 · funcional 30 · frecuencia 80 · experiencia 20 → **40.8**


### PF-AUDIT-023 · Cheque y el pronóstico reservan el mínimo de cada deuda 13 meses aunque la deuda se liquide antes
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (pc1.mjs).
- **Archivo y línea:** `src/paycheck.js:185-193`, `src/paycheck.js:291`, `src/paycheck.js:312`
- **Página o módulo afectado:** Cheque (horizontes 30/90/365 días), pronóstico de caja, Liquidez
- **Descripción:** Cada deuda entra en `obligations()` como factura mensual por el mínimo, y `expandBillSlots` repite toda factura no puntual 13 veces (i = 0..12). No se mira el saldo, así que una deuda de $60.00 reserva $650.00 en el año.
- **Evidencia verificable:** «Tienda» con saldo $60.00, mínimo $50.00 y APR 20 % → reserva 65000 centavos ($650.00 = 13 × $50.00); lo real es ≈ $61.18 (pago 1 de $50.00 + pago 2 de $11.18). «Vieja» ($30.00) reserva $850.00. Con caja $1,000.00 y sin otros gastos, horizonte 365 días → −$400.00 (lo correcto ≈ +$909.00).
- **Comportamiento actual:** El margen a 365 días sale −$400.00.
- **Comportamiento esperado:** La reserva de cada deuda se detiene al liquidarse (saldo + interés estimado); margen ≈ +$909.00.
- **Causa raíz:** Las deudas se tratan como gastos fijos perpetuos; el bucle de 13 meses no recibe el saldo.
- **Impacto:** Financiero: margen y «primer faltante» falsamente negativos en horizontes largos (en el ejemplo $1,309.00 de diferencia a 365 días); error conservador.
- **Condiciones en las que ocurre:** Horizontes de más de un ciclo y deudas con saldo menor que 13 mínimos (justo quien está por terminar de pagar).
- **Solución recomendada:** Pasar a cada slot de deuda un tope con el saldo; en `expandBillSlots`, cortar los slots cuando lo reservado alcance saldo + interés estimado, y que el último slot sea por el resto.
- **Dependencias afectadas:** Cheque, pronóstico de caja, Liquidez; pruebas `verify-paycheck.js`, `verify-cash-forecast.js`, `verify-liquidity-timeline.js`. Relacionado con PF-AUDIT-028.
- **Riesgo de regresión:** Medio: cambia la serie de eventos que usan tres módulos.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Para «Tienda» lo reservado es ≤ $61.18 · El horizonte de 365 días con el caso de pc1 es ≥ $900.00 · Una deuda con saldo mayor que 13 mínimos se reserva igual que hoy.
- **Prueba para verificar la corrección:** Extender `server/verify-paycheck.js` con «Tienda» (saldo $60.00, mínimo $50.00, APR 20 %) y caja $1,000.00; comprobar el total reservado y el horizonte de 365 días.
- **Antecedente:** —
- **Puntuación:** financiero 45 · integridad 25 · funcional 50 · frecuencia 40 · experiencia 45 → **40.2**


### PF-AUDIT-024 · Los mínimos de deudas ya saldadas siguen inflando el ratio deuda/ingreso y la alerta del 36 %
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (t3.mjs).
- **Archivo y línea:** `server/finance.js:752-753`, `server/finance.js:1009-1010`, `server/finance.js:1014`, `server/finance.js:1087`, `server/finance.js:1160`, `src/pages/Detalle.jsx:213`, `src/pages/Detalle.jsx:253-255`
- **Página o módulo afectado:** Detalle/Movimientos (ratios), Hoy (sugerencias y semáforo «saludable»)
- **Descripción:** `totalMin` suma el mínimo de todas las deudas, también las saldadas. Ese total alimenta el ratio deuda/ingreso, la sugerencia del 36 %, el semáforo `healthy`, el KPI «Mínimos del ingreso promedio» y `dashboard.totalMin`. Pasivos ya usa `activeDebt.totalMin` (solo deudas con saldo), que se calcula en la línea siguiente.
- **Evidencia verificable:** Ingreso $1,000.00; deuda «Saldada» con saldo $0.00 y mínimo $320.00; deuda «Viva» con saldo $500.00 y mínimo $50.00 → `dash.totalMin 370, activeTotalMin 50`, sugerencia «Tu deuda consume más del 36% de tu ingreso…», `healthy false`, `kpi minVsAvg 0.37`.
- **Comportamiento actual:** Detalle dice 37 % y alerta de riesgo; Pasivos dice $50.00 de mínimos.
- **Comportamiento esperado:** Carga real de 5 % ($50.00), sin sugerencia del 36 % y semáforo según las deudas vivas.
- **Causa raíz:** Dos fórmulas para «mínimos al mes»; el arreglo de mejoras n.º 23 creó `activeDebtSummary` para el encabezado de Pasivos pero no cambió los ratios.
- **Impacto:** Funcional: alerta falsa y semáforo equivocado; una deuda ya pagada decide si el mes es «saludable».
- **Condiciones en las que ocurre:** Una deuda liquidada que conserva su mínimo anotado, lo normal tras liquidar.
- **Solución recomendada:** Usar `activeDebt.totalMin` en `debtRatio`, `healthy`, `kpis.minVsAverageIncome` y en los «Mínimos» de Detalle; dejar `debts.totalMin` solo para la fila «todas las deudas» de la tabla.
- **Dependencias afectadas:** Detalle, Hoy, Pasivos (fila de todas); pruebas `verify-deudas-saldadas.js`, `verify-dashboard-layout.js` y cualquiera que compare `dashboard.totalMin`.
- **Riesgo de regresión:** Bajo: el valor activo ya existe y se usa en Pasivos.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de t3, `kpis.minVsAverageIncome === 0.05` · Sin sugerencia del 36 % · Detalle muestra $50.00 de mínimos · La tabla de Pasivos sigue mostrando el total de todas.
- **Prueba para verificar la corrección:** Extender `server/verify-deudas-saldadas.js` con ingreso $1,000.00, deuda saldada con mínimo $320.00 y deuda viva con mínimo $50.00; esperar ratio 0.05 y ninguna sugerencia del 36 %.
- **Antecedente:** mejoras-existentes-30 n.º 23 (resuelto solo en el encabezado de Pasivos)
- **Puntuación:** financiero 40 · integridad 25 · funcional 45 · frecuencia 55 · experiencia 45 → **40.0**


### PF-AUDIT-025 · Topes de día/semana huérfanos al borrar el renglón o la categoría: siguen en Hoy y bloquean borrar la cuenta
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real. Hay rodeo: recrear el renglón, vaciar el tope y borrarlo.
- **Archivo y línea:** `src/clientEntityApi.js:159-163`, `src/clientEntityApi.js:216-220`, `src/clientEntityApi.js:261`, `server/index.js:547`, `server/index.js:607`, `server/index.js:723`, `src/simple/topes.js:210-217`, `src/simple/Organizar.jsx:403`, `src/simple/Organizar.jsx:617-625`
- **Página o módulo afectado:** Hoy › Topes, Presupuesto/Organizar (editor de topes), Cuentas (borrar cuenta).
- **Descripción:** Borrar un renglón o una categoría no toca `settings.topes`. Hoy sigue pintando el tope. El editor de topes solo lista renglones, así que el tope ya no se puede quitar. Si el tope tenía cuenta ligada, borrar esa cuenta falla con un mensaje que manda a un lugar donde no hay nada que tocar.
- **Evidencia verificable:** Cuenta «Efectivo», categoría y renglón «Antojos» $100.00, tope `{Antojos, día $10.00, semana $40.00, cuentaId Efectivo}`; borrar renglón y categoría → `bars after: []`, `settings.topes [{"categoria":"Antojos","seccion":"variable","dia":10,"semana":40,"cuentaId":1}]`, Hoy `[Antojos 10 40]`, `deleteAccount FAIL: Desvincula la cuenta de las categorías en Presupuesto antes de borrarla`.
- **Comportamiento actual:** Aviso diario falso de «Antojos» en Hoy; la cuenta no se puede borrar y la pantalla indicada no muestra la fila.
- **Comportamiento esperado:** Al borrar el último renglón (o la categoría) con ese nombre y sección se borra su tope, o el editor lista también «topes sin renglón» con botón Quitar.
- **Causa raíz:** `deleteBudget` y `deleteCategory` solo filtran su tabla; `settings.topes` se limpia solo en `renameUses`. El editor recorre renglones, no topes guardados.
- **Impacto:** Funcional/integridad: un tope fantasma diario y una cuenta imposible de borrar sin un rodeo poco obvio. Sin pérdida de dinero.
- **Condiciones en las que ocurre:** Borrar un renglón o una categoría que tenía tope de día/semana o cuenta ligada.
- **Solución recomendada:** En ambos almacenes, `deleteBudget` (si no queda otro renglón con ese nombre y sección) y `deleteCategory` quitan el tope de `settings.topes`. Mejorar el mensaje de `deleteAccount` para nombrar la categoría huérfana.
- **Dependencias afectadas:** `src/clientEntityApi.js`, `server/index.js`, `src/simple/Organizar.jsx`, unión de topes en sync (ver PF-AUDIT-032); relacionado con el hallazgo de renombrar renglón (topes por nombre).
- **Riesgo de regresión:** Bajo: solo limpia una lista de ajustes cuando su renglón desaparece.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Tras borrar el renglón con tope, `settings.topes` no contiene «Antojos» · Hoy no lo pinta · `deleteAccount` de Efectivo funciona
- **Prueba para verificar la corrección:** Ampliar `server/verify-topes.js` (o `server/verify-topes-sync-accounts.js`) con «crear tope con cuenta → borrar renglón y categoría → borrar cuenta».
- **Antecedente:** AUDITORIA.md B7 / TECH_DEBT TD21 (ligado por nombre).
- **Puntuación:** financiero 20 · integridad 50 · funcional 55 · frecuencia 25 · experiencia 60 → **39.2**


### PF-AUDIT-026 · El pronóstico 30/60/90 y Cheque no apartan el pago extra mensual que el Simulador da por hecho
- **Categoría:** Integración entre módulos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (cf1.mjs) y búsqueda de `extraPayment` en el código.
- **Archivo y línea:** `src/cashForecast.js:175`, `src/cashForecast.js:192`, `src/cashForecast.js:285`, `src/paycheck.js:387`, `src/simple/Cheque.jsx:34`, `src/simuladorEscenarios.js:131`
- **Página o módulo afectado:** Pronóstico de caja, Cheque, Liquidez frente a Simulador y Pasivos (encabezado)
- **Descripción:** El Simulador y el encabezado de Pasivos proyectan la fecha de salida con mínimos + `settings.extraPayment`. El pronóstico de caja y Cheque solo descuentan los mínimos. Cheque tiene su propio campo «Pago extra hoy», pero no se llena con el extra del plan, así que las dos pestañas no cuadran.
- **Evidencia verificable:** Visa $4,200.00 al 26.99 %, mínimo $120.00, banco $3,000.00: con `extraPayment 0` → Simulador 70 meses, pronóstico a 90 días cierra en $7,840.00; con `extraPayment 200` → Simulador 16 meses, pronóstico a 90 días cierra en $7,840.00 (idéntico). `grep extraPayment` no aparece en `cashForecast.js`, `paycheck.js` ni `liquidityTimeline.js`.
- **Comportamiento actual:** El pronóstico muestra $600.00 más de efectivo libre en 90 días que el plan de deudas ya comprometió.
- **Comportamiento esperado:** Con un extra guardado, el pronóstico baja $200.00 por mes (como ya hace `salidasDelExtra` en Escenarios), o avisa «no incluye el pago extra de $200.00/mes».
- **Causa raíz:** El extra vive solo en el motor de deudas; los motores de efectivo no lo leen.
- **Impacto:** Financiero: margen sobrestimado en el extra mensual ($200.00/mes en el ejemplo).
- **Condiciones en las que ocurre:** `settings.extraPayment > 0`.
- **Solución recomendada:** En `paycheckCashSchedule`/`buildCashForecast`, añadir el evento «Pago extra a deudas» cada mes mientras dure el plan, reutilizando `salidasDelExtra`. En Cheque, proponer como valor inicial de «Pago extra hoy» el extra del plan cuando el cobro cae en el mes del pago, sin sumarlo dos veces.
- **Dependencias afectadas:** Pronóstico, Cheque, Liquidez, Escenarios; pruebas `verify-cash-forecast.js`, `verify-paycheck.js`, `verify-simulador-escenarios.js`.
- **Riesgo de regresión:** Medio: hay que decidir en qué día cae el extra y no restarlo dos veces con el campo de Cheque.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con extra $200.00, el pronóstico a 30 días baja $200.00 respecto a extra $0.00 · Con extra $0.00 nada cambia · Cheque no resta el extra dos veces.
- **Prueba para verificar la corrección:** Extender `server/verify-cash-forecast.js` con el caso Visa $4,200.00 / banco $3,000.00, comparando `extraPayment` 0 y 200.
- **Antecedente:** —
- **Puntuación:** financiero 50 · integridad 20 · funcional 45 · frecuencia 40 · experiencia 40 → **39.0**


### PF-AUDIT-027 · Dos fórmulas de plazo de deuda: Pasivos usa el pago del mes como cuota fija y no coincide con el Simulador
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (pay2.mjs, sim1.mjs y llamada directa a `monthsIfConstantPayment`).
- **Archivo y línea:** `server/finance.js:56-67`, `server/finance.js:633-638`, `server/finance.js:694`, `server/finance.js:1018`, `src/deudasStats.js:297`, `src/ui.jsx:393-396`, `server/financeSimulator.js:141`
- **Página o módulo afectado:** Pasivos (plazo, interés proyectado, «cubre interés»), alerta «pago no cubre interés», Simulador
- **Descripción:** «Meses para liquidar» usa el pago de este mes como si se repitiera cada mes, sobre el saldo previo. Un abono puntual grande da un plazo de un mes; un pago parcial menor que el mínimo marca la deuda «pago no cubre interés» y enciende la alerta, aunque el mínimo sí cubre. Además la fórmula es continua (meses con decimales) y no coincide con los pagos enteros del Simulador. El uso del pago del mes es intencional según el comentario de la línea 633; el defecto claro es el pago parcial y la diferencia entre pestañas.
- **Evidencia verificable:** Saldo $1,000.00, APR 24 %, mínimo $50.00 (interés $20.00/mes): `monthsIfConstantPayment(1000, .24, 5)` → «pago no cubre interés»; con 50 → 25.8. Con abono de $900.00 → `monthsToPayoff 1.13, payoffBasis "pago del mes", projectedInterest 21.36`. Saldo $5,000.00, APR 24.99 %, mínimo $150.00 → Pasivos 57.5 meses (`closedForm 57.479`), Simulador 58 meses; interés $3,621.91 vs $3,622.26.
- **Comportamiento actual:** Un pago de $5.00 marca «no cubre interés»; un abono puntual de $900.00 da 1.1 meses; la misma deuda da 57.5 y 58 meses en dos pestañas.
- **Comportamiento esperado:** Cuota recurrente = máximo entre el mínimo y el pago del mes; con $5.00 pagados el plazo sale ≈ 25.8 meses; el plazo es un número entero de pagos igual al del Simulador.
- **Causa raíz:** Se reutiliza el monto del mes como cuota constante en una fórmula cerrada continua, distinta de la del Simulador.
- **Impacto:** Funcional: plazo e interés por deuda engañosos y alerta roja falsa de «no cubre interés».
- **Condiciones en las que ocurre:** Cualquier mes con un pago distinto del mínimo; la diferencia 57.5/58 en toda deuda con APR > 0.
- **Solución recomendada:** En finance.js:634 y deudasStats.js:297 usar `Math.max(mínimo, pago del mes)` como cuota. Redondear hacia arriba los meses en `monthsIfConstantPayment` (o calcular la fila con `simulate` de una sola deuda) para que coincida con el Simulador.
- **Dependencias afectadas:** Pasivos, alertas, Panorama; pruebas `verify-deudas-detalle.js`, `verify-simulador.js`. Relacionado con PF-AUDIT-001 (el saldo base es el previo al pago) y PF-AUDIT-056.
- **Riesgo de regresión:** Bajo: cálculo de presentación; revisar pruebas que fijan meses con decimales.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Saldo $1,000.00 / 24 % / mínimo $50.00 / pago del mes $5.00 da un número de meses, nunca «pago no cubre interés» · La alerta `uncovered` no se enciende en ese caso · Saldo $5,000.00 / 24.99 % / $150.00 da 58 meses en Pasivos y en el Simulador.
- **Prueba para verificar la corrección:** Extender `server/verify-deudas-detalle.js` con los dos casos (pago parcial $5.00 y deuda $5,000.00 a 24.99 % con $150.00).
- **Antecedente:** —
- **Puntuación:** financiero 40 · integridad 20 · funcional 45 · frecuencia 50 · experiencia 45 → **38.0**


### PF-AUDIT-028 · Atraso, pago sugerido y reserva de Cheque no se limitan al saldo de la deuda
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (od1.mjs y pc1.mjs).
- **Archivo y línea:** `server/finance.js:124`, `server/finance.js:605`, `src/debtPayment.js:54-59`, `src/paycheck.js:172-181`
- **Página o módulo afectado:** Pasivos › Pagar, Cheque, Hoy/Para gastar
- **Descripción:** El monto atrasado es mínimo × meses − pagado, sin tope por saldo. El pago sugerido devuelve ese monto o el mínimo, también sin tope, y Cheque reserva lo mismo. Con una deuda casi liquidada se sugiere pagar varias veces el saldo y el «saldo tras pago» queda negativo.
- **Evidencia verificable:** «Vieja» con saldo $30.00, mínimo $50.00 y 4 meses de atraso; «Casi» con saldo $30.00 y mínimo $50.00 → `montoSugerido(Vieja) "200"`, `montoSugerido(Casi) "50"`. Tras registrar $200.00 → `balanceAfter -170`. Cheque con cobro el 18 dic 2026 → `due 200, available 800`. Código:
  ```js
  overdueAmount: min === null ? null : Math.max(0, centsOf(min)*months-centsOf(paid))/100,
  ```
- **Comportamiento actual:** Sugiere $200.00 para una deuda de $30.00 y Cheque aparta $200.00.
- **Comportamiento esperado:** Atraso, sugerido y reserva ≤ saldo (+ interés del ciclo): $30.00; saldo tras pago con piso $0.00 y el exceso mostrado como saldo a favor.
- **Causa raíz:** Ninguna de las tres fórmulas mira `currentBalance`; `balanceAfter` no tiene piso.
- **Impacto:** Financiero: dinero de más enviado al acreedor si se sigue la sugerencia ($170.00 en el ejemplo); Cheque sobre-reserva (error conservador, no hace perder dinero).
- **Condiciones en las que ocurre:** Deuda casi liquidada con mínimo ≥ saldo, sobre todo con meses de atraso anotados.
- **Solución recomendada:** En `debtOverdue` acotar `overdueAmount` a lo que se debe; en `montoSugerido` acotar al saldo; en `obligations()` usar el `overdueAmount` ya acotado en vez de `minPayment × meses`; mostrar `balanceAfter` con piso 0.
- **Dependencias afectadas:** Pasivos, Cheque, Disponibilidad; pruebas `verify-pago-deuda.js`, `verify-paycheck.js`, `verify-overdue-months.js`. Relacionado con PF-AUDIT-023.
- **Riesgo de regresión:** Bajo: topes locales; cuidar el caso de saldo desconocido (sin tope).
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `montoSugerido` da "30" para «Vieja» y «Casi» · `overdueAmount` de «Vieja» es 30 · Cheque reserva ≤ $30.00 para esa deuda · Con saldo desconocido el cálculo no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-pago-deuda.js` con «Vieja» (saldo $30.00, mínimo $50.00, 4 meses) y `server/verify-paycheck.js` con la misma deuda y cobro el 18 dic 2026.
- **Antecedente:** —
- **Puntuación:** financiero 45 · integridad 30 · funcional 45 · frecuencia 20 · experiencia 45 → **37.5**


### PF-AUDIT-029 · El ajuste «Próximos N días» recorta en silencio Hoy, Calendario, Liquidez 14 días y Deudas
- **Categoría:** Integración entre módulos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real. Solo pasa si se baja el ajuste (por defecto 30 días).
- **Archivo y línea:** `server/finance.js:841`, `server/finance.js:893`, `server/finance.js:897`, `src/simple/simpleModel.js:220-221`, `src/financialMap.js:123`, `src/liquidityTimeline.js:82`, `src/pages/Proximos.jsx:65-69`, `src/simple/senales.js:179`
- **Página o módulo afectado:** Hoy «Lo próximo», Calendario/Mapa financiero, Liquidez 14 días, Deudas «próximo pago», Planificador; el ajuste está en Próximos (vista clásica).
- **Descripción:** `upcoming.rows` sirve a la vez de lista filtrada de la pestaña Próximos y de fuente de vencimientos para otras vistas. Si se baja la ventana, esas vistas pierden pagos. Las señales ya usan `horizonRows` (ventana fija de 30 días cortada a 15), así que Hoy se contradice a sí mismo.
- **Evidencia verificable:** Deuda Visa, mínimo $45.00, vence en 6 días. `windowDays=30` → rows `Visa`, Hoy `Visa`, Liquidez 14 `due 1, dueOut 45`, Calendario `Visa@2027-01-05`. `windowDays=5` → rows vacío, Hoy vacío, Liquidez 14 `due 0, dueOut 0`, Calendario sin evento; la señal sigue «1 pago en 7 días».
- **Comportamiento actual:** Hoy dice a la vez «1 pago en 7 días» y «Nada en los próximos 7 días»; la Liquidez de 14 días parece completa y no advierte de los $45.00.
- **Comportamiento esperado:** El ajuste solo cambia la lista de la pestaña Próximos; las demás vistas filtran con su propio horizonte sobre una fuente común.
- **Causa raíz:** Una sola lista con dos usos; solo las señales migraron a `horizonRows`.
- **Impacto:** Financiero: pagos que no salen en Hoy ni en el Calendario y una liquidez que oculta salidas ($45.00 en el ejemplo).
- **Condiciones en las que ocurre:** El usuario baja la ventana de Próximos por debajo de 7, 14 o 30 días (subirla también deja el Calendario inconsistente).
- **Solución recomendada:** Exponer en `compute()` una lista de vencimientos con horizonte fijo amplio (p. ej. `max(windowDays, 45)`) y que Hoy, Calendario, Liquidez, Deudas y Planificador filtren por su horizonte; dejar `rows` solo para Próximos.
- **Dependencias afectadas:** `server/finance.js`, `src/simple/simpleModel.js`, `src/financialMap.js`, `src/liquidityTimeline.js`, `src/DueCalendar.jsx`, `src/simple/AssistedPlanner.jsx`, `src/simple/Pasivos.jsx`, `src/pages/Deudas.jsx`, `server/verify-upcoming-horizon.js`; relacionado con PF-AUDIT-019.
- **Riesgo de regresión:** Medio: varios consumidores y pruebas de Próximos que fijan resultados.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con `windowDays=5` y un pago a 6 días, Hoy, Calendario y `buildLiquidityTimeline(s,14).excluded.due` lo siguen viendo · La pestaña Próximos sí se limita a 5 días · Con `windowDays=30` nada cambia
- **Prueba para verificar la corrección:** Ampliar `server/verify-upcoming-horizon.js` con el caso `windowDays=5` y un vencimiento a 6 días, comprobando `upcomingBills(state,7)`, el calendario y la liquidez.
- **Antecedente:** —
- **Puntuación:** financiero 45 · integridad 25 · funcional 55 · frecuencia 10 · experiencia 50 → **37.2**


### PF-AUDIT-030 · «Meses que cubre el fondo» usa el gasto de pocos días como si fuera un mes completo
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `server/finance.js:948-957`, `server/finance.js:1079`, `server/finance.js:1091-1092`, `src/pages/Detalle.jsx:270`, `src/panoramaSignals.js:256-280`
- **Página o módulo afectado:** Movimientos/Detalle › «Meses que cubre el fondo»; señal de colchón en Panorama (`bufferHealth`).
- **Descripción:** Si no hay ningún mes cerrado con datos, el promedio de gasto se toma de los movimientos del mes en curso, aunque solo hayan pasado unos días. `average()` lo trata como un mes completo y `averageProvisional` queda en false, así que la cifra no sale «Por confirmar». El fondo se divide entre ese gasto parcial.
- **Evidencia verificable:** Solo existe dic 2026; hoy 3 dic 2026; ingreso $700.00 (3 dic), gasto $50.00 (2 dic), fondo de emergencia $1,000.00 → `avgSpend 50 emergencyMonths 20 provisional false`. Mismo hogar con noviembre cerrado y renta $2,000.00 → `avgSpend 2000 emergencyMonths 0.5`.
- **Comportamiento actual:** El día 3 un fondo de $1,000.00 «cubre 20 meses» y la señal de colchón lo marca sano (3 meses o más).
- **Comportamiento esperado:** Sin un mes completo, mostrar «Por confirmar» (null), o proyectar el mes en curso (gasto ÷ días transcurridos × días del mes).
- **Causa raíz:** El respaldo a `currentRows` en `baseRows` se pensó para tener algo que mostrar, pero `average()` lo cuenta como un mes cerrado.
- **Impacto:** Financiero: el colchón sale sobrestimado de 10 a 30 veces los primeros días (20 meses frente a 0.5 en el ejemplo).
- **Condiciones en las que ocurre:** Hogar nuevo, o meses anteriores sin movimientos con fecha (`hasClosedEvidence` false), durante todo el primer mes.
- **Solución recomendada:** En `kpis.emergencyMonths`, si `!hasClosedEvidence` devolver null y marcar el promedio como parcial para que Detalle diga «Se calcula al cerrar el primer mes»; o proyectar `spent / díasTranscurridos × díasDelMes`. Lo mismo para `averageSpend`.
- **Dependencias afectadas:** Detalle, Panorama (`bufferHealth`); pruebas que fijan promedios (`server/verify-senales.js`, `server/verify-proyeccion-anual.js`). Etapas no cambia: calcula su gasto semanal aparte. Relacionado con PF-AUDIT-036.
- **Riesgo de regresión:** Medio: otras cifras que usan `average()` (tasas de ingreso, deuda) pueden cambiar en hogares nuevos.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con solo el mes en curso y 3 días pasados, `kpis.emergencyMonths` es null o ≈ fondo ÷ (gasto ÷ 3 × 31) · la señal de colchón no dice «sano» · con un mes cerrado el resultado no cambia (0.5).
- **Prueba para verificar la corrección:** Extender `server/verify-senales.js` con el caso del 3 dic 2026 (gasto $50.00, fondo $1,000.00, sin meses cerrados) y exigir que `emergencyMonths` no sea 20.
- **Antecedente:** —
- **Puntuación:** financiero 50 · integridad 15 · funcional 45 · frecuencia 30 · experiencia 45 → **36.8**


### PF-AUDIT-031 · «Semana: Lunes a domingo» no cambia la semana de Hoy ni del widget: tres cifras de semana el mismo día
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/simple/Hoy.jsx:152`, `src/simple/Hoy.jsx:301-304`, `src/simple/Hoy.jsx:325-330`, `src/simple/controlDiario.js:23`, `src/simple/controlDiario.js:40-53`, `src/simple/controlDiario.js:109-123`, `src/ritmoSnapshot.js:91`, `src/ritmoSnapshot.js:103`
- **Página o módulo afectado:** Hoy (héroe «Presupuesto por semana» y «Ajustes del ritmo»), Gasto rápido, widget de iPhone y aviso push.
- **Descripción:** El selector «Semana» está justo debajo de «Presupuesto por semana», pero esa cifra no lo usa: el héroe llama a `presupuestoRitmo` sin ventana. Solo Gasto rápido aplica la preferencia. El widget y el push siempre usan 7 días, y la preferencia vive solo en el aparato (localStorage).
- **Evidencia verificable:** Límite variable $1,500.00, hoy jue 17 dic 2026, gastos lun $200.00, mar $100.00, mié $100.00, hoy $20.00, «Lunes a domingo» elegido → héroe `porSemana 513.33` (no cambia); Gasto rápido `quedaSemana 273.33, diasSemana 4`; widget/push `{ presupuesto: 513.33, queda: 493.33 }`.
- **Comportamiento actual:** El mismo día hay tres cifras de semana: $513.33 (héroe), $273.33 restantes (Gasto rápido) y $493.33 restantes (widget).
- **Comportamiento esperado:** El ajuste cambia la cifra que está encima y la que va al widget, o el selector se mueve a Gasto rápido y dice que solo aplica ahí.
- **Causa raíz:** Héroe y snapshot llaman a `presupuestoRitmo(..., dias, gastadoHoy)` con la ventana por defecto; solo `baseRitmo` usa `diasVentanaSemana`. La preferencia no está en `settings`, así que no viaja al snapshot.
- **Impacto:** Decisiones de gasto con cifras semanales contradictorias: $240.00 de diferencia en el ejemplo. La semana es la unidad base del proyecto.
- **Condiciones en las que ocurre:** Quien elija «Lunes a domingo», cualquier día que no sea lunes.
- **Solución recomendada:** En Hoy.jsx mostrar `presupuestoSemana` de `baseRitmo` (una sola fuente). Guardar `semana` en `settings` (sincronizado) y usarlo en `ritmoSnapshotDeEstado`. El contrato v2 del snapshot no cambia de forma.
- **Dependencias afectadas:** `src/simple/Hoy.jsx`, `src/simple/controlDiario.js`, `src/ritmoSnapshot.js`, widget Scriptable, `server/verify-control-diario.js`, `server/verify-ritmo-snapshot.js`.
- **Riesgo de regresión:** Medio: toca la cifra principal de Hoy y el snapshot que lee el widget.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con el caso de arriba y «Lunes a domingo», héroe, Gasto rápido y snapshot dan la misma semana ($273.33 restantes) · Con «Próximos 7 días» las tres coinciden también · La preferencia se ve igual en iPhone y computadora
- **Prueba para verificar la corrección:** Ampliar `server/verify-control-diario.js` y `server/verify-ritmo-snapshot.js` con el caso jue 17 dic y ambos modos de semana.
- **Antecedente:** AUDITORIA.md B17 / TECH_DEBT TD23 (preferencias solo por aparato).
- **Puntuación:** financiero 30 · integridad 25 · funcional 50 · frecuencia 35 · experiencia 55 → **36.0**


### PF-AUDIT-032 · Reglas del banco y topes editados en dos aparatos: se descarta la lista entera de uno de los dos
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con la unión real (`mergeModels`) y datos inventados.
- **Archivo y línea:** `src/sync/merge.js:56-58`, `src/sync/merge.js:78-100`, `server/reglasSettings.js:55`, `server/topesSettings.js:69`, `src/clientStore.js:491`
- **Página o módulo afectado:** Ajustes › Reglas del banco, Presupuesto › Topes, aviso «Cambiaste lo mismo en dos aparatos».
- **Descripción:** Las filas de reglas (`{texto, seccion, categoria}`) y de topes (`{categoria, seccion, dia, semana, cuentaId}`) no tienen `id`. La unión solo une filas de listas con `id`; si ambos lados cambiaron la lista, anota un choque y se queda con la lista local entera. «Usar lo descartado» solo cambia una lista por la otra.
- **Evidencia verificable:** Caso A: base `[uber]`, móvil agrega «walmart», computadora agrega «shell» → `reglas [uber, walmart]`, choque `settings.reglas`. Caso B: un aparato cambia el tope diario de Comida a $30.00 y el otro agrega tope a Transporte → `topes [Comida dia 30]`, choque `settings.topes`: el tope de Transporte desaparece.
- **Comportamiento actual:** Cambios en filas distintas se tratan como un solo choque y se pierde lo hecho en un aparato.
- **Comportamiento esperado:** Unir por clave natural (reglas: sección + texto normalizado; topes: `seccion:categoria` en minúsculas, la clave de `normalizeTopes`) y chocar solo si la misma clave cambió distinto en ambos lados.
- **Causa raíz:** La unión genérica (`isIdList`) exige `id` en cada fila.
- **Impacto:** Integridad: reglas de categorización y topes perdidos; la categorización bancaria siguiente sale mal.
- **Condiciones en las que ocurre:** Los dos aparatos tocan la misma lista entre sincronizaciones (por ejemplo, uno sin conexión).
- **Solución recomendada:** Unión por clave natural para `settings.reglas` y `settings.topes` en `unirHogares`, como ya se hace con `mergeCycleHistory`. Cuidar `renameTopes`/`renameReglas`, que cambian la clave.
- **Dependencias afectadas:** `src/sync/merge.js`, `server/topesSettings.js`, `server/reglasSettings.js`, `server/verify-sync-merge.js`; relacionado con PF-AUDIT-025 y PF-AUDIT-033.
- **Riesgo de regresión:** Medio: la unión corre en cada sincronización; un error de clave podría duplicar reglas.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Caso A da 3 reglas sin choque · Caso B da 2 topes sin choque · Solo hay choque si la misma clave cambió distinto en ambos lados
- **Prueba para verificar la corrección:** Ampliar `server/verify-sync-merge.js` con los casos A y B.
- **Antecedente:** —
- **Puntuación:** financiero 20 · integridad 50 · funcional 45 · frecuencia 25 · experiencia 40 → **35.2**


### PF-AUDIT-033 · Renombrar una categoría en un aparato y anotar con el nombre viejo en otro deja gastos huérfanos sin aviso
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con la unión real (`mergeModels`) y datos inventados, en las dos direcciones.
- **Archivo y línea:** `src/clientEntityApi.js:128-157`, `src/clientEntityApi.js:143`, `src/sync/merge.js:432`
- **Página o módulo afectado:** Presupuesto/Categorías, Topes, Patrones, Retos.
- **Descripción:** El renombre de una categoría reescribe por nombre los movimientos, topes y reglas, pero solo en el aparato donde se hace. Si el otro aparato anota con el nombre viejo antes de sincronizar, la unión por fila no sabe del renombre. Solo existe reconciliación de renombres para borradores recurrentes.
- **Evidencia verificable:** Base: categoría «Comida»; aparato 1 la renombra a «Super» y anota $10.00; aparato 2, sin conexión, anota «Comida» $42.00 → tras unir: `categories [Super, Transporte]`, `txns [1:Super:10, 2:Comida:42]`, `topes [Super]`, `choques 0`.
- **Comportamiento actual:** El gasto de $42.00 queda en «Comida», que ya no existe; no cuenta contra el presupuesto ni el tope de «Super»; no hay aviso.
- **Comportamiento esperado:** Al unir, aplicar el renombre (misma categoría por id con nombre distinto en un lado) a las filas nuevas del otro lado: movimientos, planes, topes, reglas y retos.
- **Causa raíz:** Las referencias a categoría van por nombre y el renombre es una operación sobre muchas filas que la unión por fila no ve.
- **Impacto:** Financiero/integridad: presupuesto y topes subestimados ($42.00 fuera en el ejemplo); Patrones y Retos mal contados.
- **Condiciones en las que ocurre:** Renombre en un aparato y anotación sin conexión con el nombre viejo en el otro antes de sincronizar.
- **Solución recomendada:** En `unirHogares`, detectar `base.categories[id].name` distinto del de un lado y aplicar `renameUses` sobre las filas nuevas del otro lado antes de unir, como `reconcileRecurringDraftRenames`.
- **Dependencias afectadas:** `src/sync/merge.js`, `src/sync/recurringRenames.js`, `src/clientModel.js` (`renameUses`), `server/verify-sync-merge.js`; relacionado con PF-AUDIT-032 y PF-AUDIT-058.
- **Riesgo de regresión:** Medio: aplicar renombres en la unión puede tocar filas que el usuario no quería cambiar si dos categorías comparten nombre.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** El caso de arriba da `txns [1:Super:10, 2:Super:42]` · Funciona en las dos direcciones · Sin renombre, la unión no cambia nada
- **Prueba para verificar la corrección:** Ampliar `server/verify-sync-merge.js` con el caso «renombre en un lado + alta con nombre viejo en el otro», en ambos sentidos.
- **Antecedente:** AUDITORIA.md B7 / TECH_DEBT TD21 (categorías ligadas por nombre).
- **Puntuación:** financiero 30 · integridad 50 · funcional 35 · frecuencia 20 · experiencia 35 → **35.0**


### PF-AUDIT-034 · Hoy «Lo próximo» muestra $0 para un previsto ya apartado y lo pone delante de un pago real
- **Categoría:** Integración entre módulos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con una copia literal de `nextThing` sobre el estado real.
- **Archivo y línea:** `src/simple/Hoy.jsx:934-941`, `src/simple/Hoy.jsx:427-434`, `server/plansJournal.js:240`
- **Página o módulo afectado:** Hoy › tarjeta «Lo próximo».
- **Descripción:** `nextThing` toma `plan.missing ?? plan.amount` como monto, o sea lo que falta apartar y no lo que se paga. Un previsto ya cubierto sale como «$0», y como la lista se ordena solo por días, le gana el único hueco a un mínimo de deuda de la misma semana sin dinero reservado.
- **Evidencia verificable:** Previsto «Seguro carro» $480.00, vence 2 ene 2027, apartado $480.00 → `{"name":"Seguro carro","amount":0,"days":3,"status":"listo"}`, mientras el plan dice `amount 480, saved 480, missing 0`. Con $300.00 apartados diría $180.00.
- **Comportamiento actual:** «Seguro carro · $0 · en 3 días · gasto planeado».
- **Comportamiento esperado:** «$480.00 · en 3 días · apartado» (o «faltan $180.00 por apartar»), y que lo no cubierto tenga prioridad sobre lo ya apartado.
- **Causa raíz:** Un solo campo `amount` mezcla «cuánto falta apartar» y «cuánto se paga».
- **Impacto:** Financiero/funcional: cifra engañosa en la pantalla principal y un pago de deuda que puede pasarse por alto.
- **Condiciones en las que ocurre:** Cualquier previsto con algo apartado y vencimiento en 7 días o menos.
- **Solución recomendada:** `amount: plan.amount` y un campo aparte `pendienteApartar: plan.missing` mostrado en la línea; desempatar poniendo primero lo que no está «listo».
- **Dependencias afectadas:** `src/simple/Hoy.jsx` (función interna, no exportada); `server/verify-hoy-resumen.js`, `server/verify-dia-a-dia-browser.mjs`.
- **Riesgo de regresión:** Bajo: una tarjeta; el texto puede estar fijado en alguna prueba de navegador.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de arriba la tarjeta muestra $480.00 y «apartado» · Con apartado parcial muestra $480.00 y «faltan $180.00» · Con un mínimo de deuda a 5 días sin cubrir, la tarjeta prioriza ese mínimo
- **Prueba para verificar la corrección:** Mover `nextThing` a `src/simple/hoyResumen.js`, exportarla y ampliar `server/verify-hoy-resumen.js` con los tres casos.
- **Antecedente:** —
- **Puntuación:** financiero 35 · integridad 10 · funcional 45 · frecuencia 45 · experiencia 55 → **34.2**


### PF-AUDIT-035 · 21 suites de navegador nunca corren en CI y la guardia de registro las da por registradas
- **Categoría:** Testing y manejo de errores
- **Severidad:** P2
- **Estado de verificación:** Confirmado; comparando los `server/verify-*-browser.mjs` con `browser-verify.sh`, `browser-shard-costs.json`, los workflows y `run-verify.js`. No se pudieron correr (no hay navegador).
- **Archivo y línea:** `.github/scripts/patrimonial-release.sh:2-3`, `.github/scripts/patrimonial-release.sh:26`, `server/verify-suites-registradas.js:40-50`, `server/verify-suites-registradas.js:68-83`, `package.json:26`, `package.json:29`
- **Página o módulo afectado:** CI (`verify`, `browser`); suites de guardado con cuota llena, varias pestañas, borradores y captura atómica.
- **Descripción:** `verify-suites-registradas.js` cuenta como «registrada» cualquier suite que aparezca en `package.json` o en `patrimonial-release.sh`, que es un gate manual que ningún workflow llama. Así quedan fuera de CI 21 suites, varias de rutas de pérdida de datos. `verify-client.js` y `verify-import-client.js` solo están en scripts de `package.json`.
- **Evidencia verificable:** `grep -rn patrimonial-release .github/workflows` → vacío. Suites sin ningún gate automático: `patrimonial-nav patrimonial-overview patrimonial-selector patrimony-quality simulator-quality search-keyboard paycheck-forward installment-draft inline-draft inline-retry focus-draft-race capture-atomicity auto-update-draft calendar-move xlsx storage-quota accessibility multitab weekly-workflow cross-product v3-scroll` (todas `verify-<x>-browser.mjs`).
  ```bash
  # Local / manual release gate for optional Patrimonial + V3. …
  ```
- **Comportamiento actual:** una regresión en guardado con cuota llena, multi-pestaña o captura atómica pasa CI en verde; nadie sabe si esas 21 siguen pasando.
- **Comportamiento esperado:** «registrada» significa que la corre `npm test` o un workflow; las manuales van en `EXCEPCIONES` con su motivo.
- **Causa raíz:** `textosRunner()` mezcla gates automáticos y manuales; `nombresDelBuclePatrimonial()` sintetiza a propósito los nombres del bucle manual.
- **Impacto:** integridad: rutas de pérdida de datos sin vigilancia automática. Sin número de dinero directo.
- **Condiciones en las que ocurre:** cada PR que toque guardado, pestañas o borradores.
- **Solución recomendada:** separar en la guardia «automático» (`run-verify.js`, workflows, `browser-verify.sh`) de «manual»; mover a `browser-verify.sh` al menos `storage-quota`, `multitab`, `capture-atomicity`, `inline-retry`, `focus-draft-race` y `cross-product`; dejar las demás en `EXCEPCIONES` con motivo; añadir `verify-client.js` y `verify-import-client.js` a `run-verify.js`.
- **Dependencias afectadas:** `server/verify-suites-registradas.js`, `.github/scripts/browser-verify.sh`, `browser-shard-costs.json`, `run-verify.js`; PF-AUDIT-046 (multitab), PF-AUDIT-077 (verify-import-client).
- **Riesgo de regresión:** Medio: suites que hoy no corren pueden salir rojas o inestables al entrar en CI.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** la guardia falla si una suite solo aparece en `patrimonial-release.sh` o `package.json` y no está en `EXCEPCIONES` · `npm test` incluye `verify-client.js` · las 6 suites de datos corren en un shard de `browser`.
- **Prueba para verificar la corrección:** extender `server/verify-suites-registradas.js` con un caso que meta una suite falsa solo en `patrimonial-release.sh` y exija que la guardia la reporte.
- **Antecedente:** — (relacionado: M20 / TD2)
- **Puntuación:** financiero 20 · integridad 50 · funcional 40 · frecuencia 40 · experiencia 15 → **34.0**


### PF-AUDIT-036 · Etapas › Protección manda a Ahorros, pero su criterio no lee Ahorros
- **Categoría:** Integración entre módulos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/etapas.js:15-17`, `src/etapas.js:139-145`, `src/etapas.js:128`, `server/financeBalances.js:179-222`, `src/pages/Detalle.jsx:264-265`, `src/simple/ResumenMetas.jsx:213-214`
- **Página o módulo afectado:** Herramientas › Etapas (etapa Protección y Estabilidad); Capital › Ahorros; Detalle y Resumen de metas.
- **Descripción:** El botón de la etapa Protección («Separar y verificar el fondo de emergencia») lleva a `#/equity#ahorros`. El criterio de la etapa solo lee `settings.emergencyFund`, que se edita en Detalle o en Resumen de metas. Anotar el fondo en Ahorros no mueve el criterio.
- **Evidencia verificable:** Banco $2,000.00 y un Ahorro «Fondo de emergencia HYSA» de $10,000.00, sin `emergencyFund` → `Protección action href: #/equity#ahorros` · criterio `{"label":"Fondo equivalente a 13 semanas de gasto","result":"unknown","detail":"Sin datos","href":"#/detalle"}` · `reserve null savings.totalBalance 10000`.
- **Comportamiento actual:** Con $10,000.00 en Ahorros, la etapa dice «Sin datos» y queda bloqueada.
- **Comportamiento esperado:** El botón de la etapa lleva al campo que mueve el criterio, o el criterio puede leer una cubeta de Ahorros marcada como fondo de emergencia.
- **Causa raíz:** Dos modelos del mismo concepto (cifra a mano en settings y cubetas de Ahorros) sin enlace; el `href` de la etapa apunta al otro.
- **Impacto:** Funcional: la etapa no avanza aunque la persona hizo lo que se le pidió; riesgo de anotar el mismo dinero dos veces.
- **Condiciones en las que ocurre:** Fondo anotado solo en Capital › Ahorros.
- **Solución recomendada:** Corto plazo: `href` de la etapa Protección igual al del criterio (Detalle o Resumen de metas) y texto «Anota el saldo del fondo». Medio plazo: opción «Este ahorro es mi fondo de emergencia» que alimente `emergencyFund`.
- **Dependencias afectadas:** Etapas, Detalle, Resumen de metas, Capital › Ahorros; relacionado con PF-AUDIT-030 (misma cifra de fondo).
- **Riesgo de regresión:** Bajo para el cambio de enlace; Medio para el vínculo con Ahorros.
- **Esfuerzo estimado:** S (una tarde) para el enlace; M (uno o dos días) para el vínculo.
- **Criterios de aceptación:** Desde la etapa Protección se llega al campo que cambia el criterio · tras anotar el fondo ahí, el criterio deja de decir «Sin datos» · el dinero no queda contado dos veces.
- **Prueba para verificar la corrección:** Extender `server/verify-etapas.js` con un caso que exija que el `href` de la acción de Protección sea el mismo que el de su criterio.
- **Antecedente:** AUDITORIA A11 (fondo de emergencia lejos de su dato; arreglado #167, este enlace quedó fuera).
- **Puntuación:** financiero 20 · integridad 30 · funcional 50 · frecuencia 30 · experiencia 55 → **33.5**


### PF-AUDIT-037 · Borrar algo que ya no existe «funciona», dice «Se quitó…» y pisa el Deshacer del borrado real
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (almacén del navegador).
- **Archivo y línea:** `src/clientEntityApi.js:110-114`, `src/clientEntityApi.js:159-163`, `src/clientEntityApi.js:216-220`, `src/clientStore.js:982-996`, `src/clientStore.js:1233-1237`, `src/clientStore.js:469-481`, `server/undoHistory.js:79`, `server/index.js:496-499`
- **Página o módulo afectado:** Deshacer tras borrar deuda, categoría, renglón, mes o pago suelto.
- **Descripción:** `mutateDestructive` solo revierte la foto de deshacer si la función lanza, y su comentario cuenta con que un id inexistente lance. Cinco funciones de borrar solo filtran y nunca lanzan. Un segundo borrado del mismo id guarda una foto nueva (ya sin la fila) y el deshacer, que es de una sola entrada, pierde el borrado real.
- **Evidencia verificable:** Con id 999 inexistente: `deleteDebt`, `deleteCategory`, `deleteBudget`, `deleteMonth`, `deletePayment` → OK y nuevo «deshacer»; `deleteAccount`, `deleteTxn`, `deletePlan` → error «No encontré…». Borrar «Visa» y repetir el mismo borrado → `debts 0`, undo nuevo; Deshacer → `debts 0`; Deshacer otra vez → «No hay nada que deshacer».
- **Comportamiento actual:** La deuda borrada no vuelve con Deshacer; la barra dice «Se quitó el pasivo» de algo que ya no estaba.
- **Comportamiento esperado:** Como el servidor (404) y como `deleteTxn`: «No encontré esa deuda» y el deshacer intacto.
- **Causa raíz:** Esos cinco `delete*` no comprueban que el id exista antes de filtrar.
- **Impacto:** Integridad: se pierde el único deshacer de un borrado destructivo (una deuda con su configuración o un mes con todos sus movimientos).
- **Condiciones en las que ocurre:** Vista desactualizada que vuelve a borrar algo ya borrado: otra pestaña, otro aparato tras sincronizar, doble toque o reintento de la cola de guardado.
- **Solución recomendada:** En los cinco, `if (!model.X.some(r => r.id === Number(id))) fail("No encontré …")` antes de filtrar, igual que `deleteAccount`.
- **Dependencias afectadas:** `src/clientEntityApi.js`, `src/clientStore.js`; relacionado con PF-AUDIT-020 (borrado de deuda sin guardia).
- **Riesgo de regresión:** Bajo: el servidor ya se comporta así y las demás funciones de borrar también.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `deleteDebt(999)` lanza «No encontré esa deuda» · Tras un doble borrado, Deshacer devuelve la deuda · Lo mismo para categoría, renglón, mes y pago suelto
- **Prueba para verificar la corrección:** Ampliar `server/verify-client.js` (o `server/verify-undo.js`) con los cinco borrados de id inexistente y el doble borrado + Deshacer.
- **Antecedente:** AUDITORIA.md B1 / TECH_DEBT TD9 (borrar sin preguntar; Deshacer como red de seguridad) y M6.
- **Puntuación:** financiero 20 · integridad 50 · funcional 35 · frecuencia 15 · experiencia 45 → **32.2**


### PF-AUDIT-038 · Con «Bola de nieve» guardada, la señal «Avance en la deuda» sigue diciendo «Foco <mayor APR>»
- **Categoría:** Lógica de negocio
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/panoramaSignals.js:203-247`, `server/finance.js:764-765`, `server/finance.js:1200-1201`, `src/simple/deudasEncabezado.js:33`, `src/simple/deudasEncabezado.js:60-63`
- **Página o módulo afectado:** Señal «Avalancha» en Resumen, Metas y centro de avisos (src/simple/senales.js, src/pages/Resumen.jsx); contraste con el encabezado de Deudas y el Simulador.
- **Descripción:** `avalancheProgress` usa siempre `debts.highest` (mayor APR) y se rotula «Avalancha», pero toma la fecha de salida de `dashboard.freeLabel`, que sale del plan con la estrategia guardada. Con Bola de nieve, una sola tarjeta mezcla el foco de un plan y la fecha de otro.
- **Evidencia verificable:** Tarjeta A $3,000.00 APR 25%, Préstamo B $200.00 APR 10%, estrategia «Bola de nieve», extra $100.00 → señal `Avalancha | Foco Tarjeta A · sin pago este mes`; encabezado de Deudas `Bola de nieve, libre May-2028`; `debts.smallest Préstamo B`; `dashboard.freeLabel May-2028`.
- **Comportamiento actual:** «Foco Tarjeta A» con «Estimado May-2028», cuando el plan que da esa fecha ataca primero Préstamo B.
- **Comportamiento esperado:** El foco sigue la estrategia guardada (Bola de nieve → menor saldo; Híbrida → primer objetivo del simulador) y la etiqueta nombra esa estrategia; con Avalancha no cambia nada.
- **Causa raíz:** La señal se escribió para Avalancha y no lee `settings.strategy`; `debts.smallest` existe pero no se usa.
- **Impacto:** Financiero/funcional: dos consejos opuestos sobre a qué deuda mandar el extra; «sin pago este mes» empuja a pagar la deuda que el plan deja para después.
- **Condiciones en las que ocurre:** Estrategia guardada distinta de Avalancha.
- **Solución recomendada:** Elegir el foco con `normalizeDebtStrategy(state.settings?.strategy)`: `smallest` para Bola de nieve, primer objetivo de `simulate` para Híbrida; etiquetar con el nombre de la estrategia.
- **Dependencias afectadas:** `src/panoramaSignals.js`, `src/simple/senales.js`, `src/pages/Resumen.jsx`, avisos (cambia la evidencia de `signal:avalanche`), `server/verify-panorama.js`, `server/verify-senales.js`.
- **Riesgo de regresión:** Bajo: solo cambia texto y foco de una señal.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de arriba, la señal dice «Bola de nieve · foco Préstamo B» · Con Avalancha el texto actual no cambia · Etiqueta y fecha vienen de la misma estrategia
- **Prueba para verificar la corrección:** Ampliar `server/verify-panorama.js` con el caso de dos deudas y `strategy: "Bola de nieve"`.
- **Antecedente:** —
- **Puntuación:** financiero 35 · integridad 10 · funcional 45 · frecuencia 30 · experiencia 50 → **31.5**


### PF-AUDIT-039 · Semana/Día «Agregar movimiento» repite la hora de cuando se abrió la pantalla
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; lectura de código, ruta sin guardia.
- **Archivo y línea:** `src/simple/SemanaDia.jsx:183-184`, `src/simple/SemanaDia.jsx:213-232`, `src/simple/SemanaDia.jsx:257`, `src/simple/SemanaDia.jsx:395-396`, `src/simple/SemanaDia.jsx:499-500`, `src/simple/GastoRapido.jsx:198-202`, `src/simple/GastoRapido.jsx:318`
- **Página o módulo afectado:** Plan › Mes › Semana y Día (formulario «Agregar movimiento»).
- **Descripción:** La hora por defecto se calcula una sola vez al montar el formulario. Después de guardar solo se limpian nombre y monto, y el formulario no se vuelve a montar (su `key` no cambia). Cada alta siguiente lleva la misma hora. Gasto rápido sí sigue el reloj cada 20 s y relee la hora al guardar.
- **Evidencia verificable:**
  ```js
  // src/simple/SemanaDia.jsx:184
  const [time, setTime] = useState(() => startDate === state.today ? localTime() : "");
  // tras guardar (:230-231)
  setName("");
  setAmount("");
  ```
  Ejemplo: abrir Semana a las 9:05 AM y agregar gastos a la 1:40 PM y a las 8:15 PM → ambos quedan con 9:05 AM.
- **Comportamiento actual:** Todos los movimientos de una misma visita quedan con la hora de apertura; la fecha tampoco sigue al día nuevo si la pantalla queda abierta pasada la medianoche.
- **Comportamiento esperado:** Si la persona no tocó Hora, usar la hora del momento de guardar y reponerla después de cada alta.
- **Causa raíz:** Hora por defecto congelada en el estado inicial; el formulario no distingue «hora tocada» de «hora por defecto».
- **Impacto:** Integridad: horas falsas que alimentan «A qué hora gastas», los patrones por franja (madrugada, mañana, tarde, noche) y el orden de los movimientos dentro del día.
- **Condiciones en las que ocurre:** Varias altas en la misma visita a Semana o Día, el flujo de quien anota al final del turno.
- **Solución recomendada:** Añadir un indicador `horaTocada` (como `fechaTocada` en GastoRapido). Si no se tocó, enviar `localTime()` al guardar y reponer la hora después; si la fecha por defecto era hoy y `state.today` cambió, seguir al día nuevo.
- **Dependencias afectadas:** SemanaDia (Semana y Día), hábitos y conducta por franja horaria, línea de liquidez del día.
- **Riesgo de regresión:** Bajo: solo cambia el valor por defecto; una hora escrita a mano se respeta.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Montar a las 9:00 AM y guardar a la 1:00 PM da 1:00 PM · un segundo alta a las 2:00 PM da 2:00 PM · una hora escrita a mano se guarda tal cual.
- **Prueba para verificar la corrección:** Extender `server/verify-controles-guardan-browser.mjs` con reloj falso: abrir la Semana a las 9:00 AM, avanzar a la 1:00 PM, agregar un gasto y exigir `time` 13:00:00.
- **Antecedente:** —
- **Puntuación:** financiero 5 · integridad 45 · funcional 35 · frecuencia 55 · experiencia 35 → **31.5**


### PF-AUDIT-040 · Con el almacenamiento casi lleno, guardar falla aunque se podría soltar la base de sincronización; el mensaje pide borrar movimientos
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con localStorage falso de cuota limitada sobre el código real.
- **Archivo y línea:** `src/storageSafety.js:58-80`, `src/sync/cloud.js:150-157`, `src/sync/cloud.js:240-249`, `src/sync/cloud.js:812-823`
- **Página o módulo afectado:** Toda escritura con la nube activa (Gasto rápido, Presupuesto, etc.).
- **Descripción:** La meta de sincronización guarda en localStorage una «base» que es el hogar completo, así que ocupa casi lo mismo que el modelo. Cuando la cuota se llena, `writeModel` lanza «cuota» sin intentar liberar nada, y el mensaje sugiere borrar movimientos viejos. `writeMeta` solo suelta la base cuando falla su propia escritura, y el segundo intento no está protegido.
- **Evidencia verificable:** Hogar sintético: modelo 316,747 caracteres, meta 316,795 caracteres, límite 633,617 → `createCategory FAILED: El almacenamiento del navegador está lleno. Lo último no se guardó: descarga el JSON y borra movimientos viejos o datos de otros sitios.`; espacio libre si se suelta la base: 316,815 caracteres.
- **Comportamiento actual:** El usuario no puede anotar y se le aconseja borrar datos reales.
- **Comportamiento esperado:** Ante «cuota», soltar primero la base de sincronización (`base: null`, que la unión ya recupera de `panel_revisions`) y reintentar una vez; solo después mostrar el error.
- **Causa raíz:** `storageSafety` no conoce la meta de `cloud.js`, y `cloud.js` solo degrada la base en su propio `setItem`.
- **Impacto:** Funcional: bloqueo de anotar gastos y consejo de borrar datos. Sin pérdida si el usuario no sigue el consejo.
- **Condiciones en las que ocurre:** Hogares grandes (modelo de unos 2.5 MB con nube activa) o navegadores con cuota baja (Safari privado/iOS).
- **Solución recomendada:** Un gancho `onQuota` en `persist()`: si la sincronización está activa, suelta la base y reintenta `writeModel`. Envolver en try el segundo `setItem` de `writeMeta` y no relanzar.
- **Dependencias afectadas:** `src/storageSafety.js`, `src/sync/cloud.js`, `server/verify-storage-safety.js`, `server/verify-storage-quota-browser.mjs`, `server/verify-sync-offline.js`.
- **Riesgo de regresión:** Bajo: el camino `base: null` ya existe y está probado (AUDITORIA M8, #244).
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de arriba, `createCategory` funciona y la meta queda con `base: null` · La siguiente sincronización usa `recoverBase` · Si ni así cabe, el mensaje sigue saliendo
- **Prueba para verificar la corrección:** Ampliar `server/verify-storage-safety.js` con un almacenamiento falso de cuota fija y meta de sync con base llena.
- **Antecedente:** AUDITORIA.md M8 (base perdida al llenarse el almacenamiento; arreglado #244 con `recoverBase`); docs/auditoria-r6-detalles-ix.md (cuota de metadatos).
- **Puntuación:** financiero 10 · integridad 40 · funcional 55 · frecuencia 10 · experiencia 50 → **30.5**


### PF-AUDIT-041 · Fechas y horas se guardan en cada tecla y aceptan años intermedios como 0202
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P2
- **Estado de verificación:** Sospecha; el patrón está en el código y el validador real acepta 0202 en node, pero falta navegador para ver la reversión del campo al teclear.
- **Archivo y línea:** `src/simple/Futuro.jsx:218`, `src/simple/Futuro.jsx:220`, `src/simple/Pasivos.jsx:210`, `src/simple/Pasivos.jsx:265`, `src/simple/TxnEdit.jsx:215`, `src/simple/MesPlan.jsx:204`, `src/pages/Dia.jsx:307`, `src/App.jsx:671`, `server/fieldParsers.js:169`, `src/ui.jsx:120`
- **Página o módulo afectado:** Metas › previstos (fecha y hora); Deudas › fecha límite de oferta y fecha del pago suelto; edición de movimiento, Mes y Día (hora).
- **Descripción:** Estos campos usan como `value` el dato guardado y llaman a `save` (asíncrono) en cada `onChange`. Cada segmento tecleado lanza un guardado completo, un paso de Deshacer y una subida a la nube. Al escribir el año, los pasos intermedios dan «Fecha no válida» o se guardan de verdad (0202). `DateEdit` ya resuelve esto con un borrador que se guarda al salir del campo.
- **Evidencia verificable:**
  ```jsx
  // src/simple/Futuro.jsx:218
  <input type="date" aria-label="Fecha" value={plan.dueDate || ""} onChange={(event) => patch({ dueDate: event.target.value || null })} />
  ```
  `optionalDate` real: `0002-03-15 -> error: Fecha no válida` · `0020-03-15 -> error: Fecha no válida` · `0202-03-15 -> 0202-03-15` · `2027-03-15 -> 2027-03-15`.
- **Comportamiento actual:** Errores falsos en la barra al teclear, fechas basura guardadas un instante (año 0202) y varios pasos de Deshacer por una sola edición; el campo puede volver al valor viejo mientras se guarda.
- **Comportamiento esperado:** Un borrador local que se guarda una vez al salir del campo o con Enter, como `DateEdit`.
- **Causa raíz:** Campo controlado por el valor guardado con guardado asíncrono en `onChange`, en vez del borrador que ya existe.
- **Impacto:** Integridad: una fecha de año 0202 puede quedar guardada si la persona sale a mitad; ruido en Deshacer y en la sincronización.
- **Condiciones en las que ocurre:** Teclear la fecha u hora en escritorio o iPad con teclado; en la rueda del iPhone, un guardado por cada giro.
- **Solución recomendada:** Usar `DateEdit` (con `required={false}` donde vaciar es válido) para `dueDate`, `settlementDeadline` y la fecha del pago suelto; crear un `TimeEdit` igual para las cinco horas; añadir `.catch` donde quede un `save` suelto.
- **Dependencias afectadas:** Futuro, Pasivos, TxnEdit, MesPlan, Dia; Deshacer y sincronización.
- **Riesgo de regresión:** Medio: hay que mantener que vaciar la fecha del previsto (null) siga funcionando.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Escribir «2027» en el año de un previsto produce un solo guardado con 2027 · no aparece «Fecha no válida» al teclear · la hora «10:30» produce un solo guardado · vaciar la fecha sigue guardando null.
- **Prueba para verificar la corrección:** Extender `server/verify-controles-guardan-browser.mjs` con un caso que teclee el año de un previsto y cuente las llamadas a `patchPlan` (debe ser 1, con 2027).
- **Antecedente:** —
- **Otra ubicación (ronda 5):** En Fondeo, los campos «Fecha de compra» (`src/pages/PropFirms.jsx:85-91`, `onChange` en :90) y «Fecha de pago» (`src/pages/PropFirms.jsx:110-116`, `onChange` en :115) son `<input type="date">` que llaman a `cambiar(row, …)` → `api.patchPropEval` en cada cambio, en lugar de usar `DateEdit` (`src/ui.jsx:120`), que guarda al salir del campo. Al teclear el año en escritorio, `optionalDate` rechaza 0002-12-05 y 0020-12-05 con «Fecha no válida» mientras la persona escribe, y acepta y guarda 0202-12-05 antes de llegar a 2026-12-05. Si se sale del campo justo en 0202, la evaluación queda con una fecha absurda y su gasto sale de «Gastado» por fecha inválida. El arreglo es el mismo: `<DateEdit required={false} … onSave={v => save(() => api.patchPropEval(row.id, { purchaseDate: v }))} />` (igual con `payoutDate`).
- **Puntuación:** financiero 10 · integridad 30 · funcional 40 · frecuencia 40 · experiencia 55 → **30.0**


### PF-AUDIT-042 · «Ocultar 24 h» y «Marcar leído» se pierden a medianoche en avisos cuyo texto no cambió
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (solo cambia el reloj).
- **Archivo y línea:** `src/noticeCenter.js:16`, `src/noticeCenter.js:22-24`, `src/noticeStore.js:132-147`, `src/simple/DailyNoticeTray.jsx:44-45`
- **Página o módulo afectado:** Bandeja de avisos del día (Cobro, Semana, Liquidez).
- **Descripción:** La huella de evidencia de los avisos `payday`, `semana` y `liquidez` incluye `state.today` y los días restantes de cada vencimiento. A medianoche la huella cambia aunque el aviso diga lo mismo, y `reconcile` borra la pausa y la marca de leído. El botón promete 24 horas.
- **Evidencia verificable:** Mismo modelo, reloj de 29 dic 2026 11:00 PM a 30 dic 2026 12:30 AM → `signal:payday CHANGED «1 pago · $60 · Datos incompletos» => mismo texto`; `signal:semana CHANGED «1 pago en 7 días» => mismo texto`; `signal:liquidez CHANGED` (solo cambia «el 29 dic» por «el 30 dic»). Atraso, avalancha, colchón y hábito: `SAME`.
- **Comportamiento actual:** Un aviso ocultado a las 11:00 PM vuelve a las 12:00 AM con el mismo texto, y su «Leído» vuelve a «Sin leer».
- **Comportamiento esperado:** La pausa dura lo prometido salvo que cambie lo que el aviso comunica (monto, número de pagos, nivel).
- **Causa raíz:** La evidencia mezcla datos que cambian solos cada día (fecha de hoy, `r.days`) con los hechos del aviso.
- **Impacto:** Experiencia: avisos que «vuelven» sin razón; el usuario aprende a ignorar la bandeja. Sin efecto en dinero.
- **Condiciones en las que ocurre:** Cada día, a quien use Ocultar o Leído en esos tres avisos; más con turno de noche (6:30 PM a 5 AM).
- **Solución recomendada:** Quitar `state.today` y `days` de la evidencia de `payday`, `semana` y `liquidez`; usar fechas absolutas (`date`, `remaining`, `status`) y el `value`/`status` de la señal.
- **Dependencias afectadas:** `src/noticeCenter.js`, `server/verify-payday-notice-context.mjs`, `server/verify-notice-adversarial.mjs`, `server/verify-daily-notice-tray-browser.mjs`.
- **Riesgo de regresión:** Medio: si se quita demasiado, un cambio real podría no reactivar el aviso.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Mismo modelo con hoy D y D+1 (sin vencimientos que crucen) da la misma `revision` en los tres avisos · Un pago nuevo o un monto distinto sí la cambia · Una pausa de 24 h sobrevive a la medianoche
- **Prueba para verificar la corrección:** Ampliar `server/verify-payday-notice-context.mjs` con el par de relojes 11:00 PM / 12:30 AM comparando `noticeForSignal(...).revision`.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 5 · funcional 35 · frecuencia 75 · experiencia 55 → **25.0**


### PF-AUDIT-043 · Si una pantalla falla en Hoy, el único ErrorBoundary deja la app sin salida a otra pestaña ni al respaldo
- **Categoría:** Testing y manejo de errores
- **Severidad:** P2
- **Estado de verificación:** Sospecha; lectura de código. Falta navegador y un dato real que haga fallar una tarjeta de Hoy.
- **Archivo y línea:** `src/main.jsx:46-48`, `src/ErrorBoundary.jsx:29`, `src/ErrorBoundary.jsx:33-35`, `src/ErrorBoundary.jsx:57-68`, `src/ErrorBoundary.jsx:64`, `src/TrazaHoja.jsx:34`
- **Página o módulo afectado:** toda la app instalada (iPhone en modo standalone), en especial Hoy (`#/hoy`).
- **Descripción:** hay un solo borde alrededor de `<App/>`; la barra de pestañas, el aviso de sincronización y «Descargar JSON» viven dentro y desaparecen con el error. Si falla Hoy, «Ir a Hoy» pone el mismo hash y llama a `reset()`, que vuelve a pintar Hoy con el mismo error; «Recargar» abre otra vez Hoy. En la app instalada no hay barra de direcciones para ir a otro `#/`.
- **Evidencia verificable:** `grep -rn getDerivedStateFromError src` → solo `ErrorBoundary.jsx:33` y `TrazaHoja.jsx:34`.
  ```jsx
  <button type="button" onClick={() => { window.location.hash = "#/hoy"; this.reset(); }}>Ir a Hoy</button>
  <button type="button" onClick={() => window.location.reload()}>Recargar la app</button>
  ```
- **Comportamiento actual:** un dato raro en una tarjeta de Hoy deja toda la app inservible hasta que salga un arreglo; el texto dice «puedes ir a otra pestaña» pero no hay pestañas visibles.
- **Comportamiento esperado:** el fallo se queda en la tarjeta o en la pantalla; la navegación, el aviso de sync y la descarga del respaldo siguen disponibles.
- **Causa raíz:** granularidad del borde (decisión documentada en `main.jsx:46-47`); la pantalla de error no ofrece Ajustes ni exportar.
- **Impacto:** funcional: sin acceso a ninguna función, incluido el respaldo, mientras persista el dato. No pierde datos guardados.
- **Condiciones en las que ocurre:** una excepción al pintar Hoy o el shell (por ejemplo, el nombre numérico importado que ya rompe Calendario/Mapa en otro hallazgo).
- **Solución recomendada:** un borde por pantalla dentro del shell (pestañas fuera) y uno por tarjeta en Hoy; en la pantalla de error añadir «Ir a Ajustes» y «Descargar respaldo JSON» (`clientApi.exportModel` no depende del render).
- **Dependencias afectadas:** `src/main.jsx`, `src/App.jsx` (shell), `src/ErrorBoundary.jsx`, `src/simple/Hoy.jsx`; suites `verify-errores-browser.mjs`, `verify-fallos-browser.mjs`.
- **Riesgo de regresión:** Medio: cambia dónde se atrapan los errores de render; AutoUpdate debe seguir fuera del borde.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** disparar `PROBAR_ERROR_EVENT` en `#/hoy` deja visible la barra de pestañas · hay un botón que descarga el JSON · desde ahí se abre `#/ajustes` sin recargar.
- **Prueba para verificar la corrección:** extender `server/verify-errores-browser.mjs` (ya usa `PROBAR_ERROR_EVENT`) con el caso en `#/hoy` y los dos botones nuevos.
- **Antecedente:** M18 (no había ErrorBoundary; se añadió uno solo)
- **Puntuación:** financiero 5 · integridad 15 · funcional 60 · frecuencia 10 · experiencia 60 → **24.8**


### PF-AUDIT-044 · Falta `viewport-fit=cover` y en el iPhone las zonas seguras del CSS valen 0
- **Categoría:** Responsive y móvil
- **Severidad:** P2
- **Estado de verificación:** Sospecha; confirmado que index.html no lo pide, el efecto necesita un iPhone con la app instalada.
- **Archivo y línea:** `index.html:5`, `index.html:12`, `public/manifest.webmanifest:8`, `src/simple/simple.css:28`, `src/simple/simple.css:679`, `src/simple/simple.css:755`
- **Página o módulo afectado:** Toda la app instalada en el iPhone: barra de pestañas de abajo y hoja de Gasto rápido.
- **Descripción:** La meta viewport no pide `viewport-fit=cover`, y nunca lo pidió. WebKit solo da a `env(safe-area-inset-*)` un valor distinto de 0 con ese ajuste. El CSS usa ese valor 55 veces (por ejemplo, el relleno de la barra de abajo y el de la hoja de Gasto rápido) dando por hecho que llega.
- **Evidencia verificable:**
  ```html
  <!-- index.html:5 -->
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ```
  ```css
  /* src/simple/simple.css:679 */ padding: 8px 12px calc(8px + env(safe-area-inset-bottom));
  ```
  `grep -rn viewport-fit` en el repo no da nada; `grep -rc "env(safe-area-inset" src` suma 55.
- **Comportamiento actual:** Según la especificación de WebKit, los rellenos de zona segura quedan en 0 y la barra y el botón Guardar se pegan al indicador de inicio.
- **Comportamiento esperado:** Rellenos reales por encima del indicador de inicio.
- **Causa raíz:** Falta el ajuste `viewport-fit=cover` en la meta viewport.
- **Impacto:** Funcional: toques fallidos en las pestañas y en Guardar en el aparato principal del usuario.
- **Condiciones en las que ocurre:** iPhone con Face ID, app instalada (standalone), en vertical.
- **Solución recomendada:** `content="width=device-width, initial-scale=1, viewport-fit=cover"`. Luego revisar en horizontal, porque el CSS no usa `safe-area-inset-left/right`.
- **Dependencias afectadas:** Barra de abajo, hoja de Gasto rápido, botones flotantes de Hoy, cabecera fija.
- **Riesgo de regresión:** Medio: en horizontal el contenido puede quedar bajo la muesca a los lados.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** index.html pide `viewport-fit=cover` · en iPhone instalado la etiqueta de las pestañas queda al menos 8 px por encima del indicador · en horizontal nada queda bajo la muesca.
- **Prueba para verificar la corrección:** Extender `server/verify-security-headers.js` (ya lee index.html) con un caso que exija `viewport-fit=cover` mientras el CSS use `env(safe-area-inset-*)`; prueba manual en iPhone.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 35 · frecuencia 70 · experiencia 60 → **23.5**


### PF-AUDIT-045 · Excel y CSV sueltan el archivo enseguida y en iPhone la descarga puede salir vacía
- **Categoría:** Responsive y móvil
- **Severidad:** P2
- **Estado de verificación:** Sospecha; lectura de código y del arreglo que el propio repo ya aplicó al JSON, falta Safari de iPhone para ver el fallo.
- **Archivo y línea:** `src/TusDatos.jsx:45-46`, `src/csv.js:41`, `src/downloadBackup.js:31-34`
- **Página o módulo afectado:** Tus datos › Descargar Excel; Mes › Exportar CSV (diseño nuevo y clásico); Balance › CSV de cuentas e inversiones.
- **Descripción:** La descarga de Excel suelta la URL del archivo en la misma línea del clic, y la de CSV lo hace a los 0 ms. La descarga del respaldo JSON ya espera 60 s, con un comentario que dice que en iPhone soltarla antes deja el archivo vacío. Hay tres copias de «descargar un archivo» y el arreglo de iPhone solo está en una.
- **Evidencia verificable:**
  ```js
  // src/TusDatos.jsx:45-46
  link.click();
  URL.revokeObjectURL(url);
  // src/csv.js:41
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  // src/downloadBackup.js:33-34
  // iPhone pregunta antes de descargar: soltarlo ya dejaría el archivo vacío.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  ```
  `grep -rn revokeObjectURL src` da exactamente estas tres líneas.
- **Comportamiento actual:** En iPhone, Safari muestra «¿Descargar…?» y lee el archivo después de que la persona acepta; para Excel y CSV la URL ya no existe y el archivo puede salir vacío o fallar.
- **Comportamiento esperado:** Las tres descargas esperan lo mismo que el JSON (60 s) antes de soltar el archivo.
- **Causa raíz:** Tres implementaciones duplicadas de la descarga; el arreglo de iPhone se puso solo en `downloadBackup.js`.
- **Impacto:** Funcional: la persona cree que tiene su Excel o CSV y no lo tiene. No cambia ningún dato guardado.
- **Condiciones en las que ocurre:** Safari o la app instalada en iPhone, al exportar Excel o CSV.
- **Solución recomendada:** Exportar la función `descargar(text|buffer, filename, type)` de `src/downloadBackup.js` y usarla en `src/csv.js` y `src/TusDatos.jsx`, con la espera de 60 s y el `appendChild`/`remove` que hoy solo hace `csv.js`.
- **Dependencias afectadas:** Tus datos, Mes (MesPlan.jsx:422, pages/Mes.jsx:340), Balance (Balance.jsx:138, :150). Relacionado con PF-AUDIT-067 (misma función de CSV).
- **Riesgo de regresión:** Bajo: solo cambia cuándo se suelta la URL; el contenido del archivo no cambia.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `grep -rn revokeObjectURL src` muestra un solo sitio · Excel y CSV usan la misma función que el JSON · en iPhone, Exportar CSV y Descargar Excel abren archivos con contenido.
- **Prueba para verificar la corrección:** Extender `server/verify-csv.js` con un caso que simule `URL.createObjectURL`/`revokeObjectURL` y compruebe que `downloadCsv` no revoca antes de 60 s; prueba manual en iPhone.
- **Antecedente:** —
- **Puntuación:** financiero 5 · integridad 15 · funcional 45 · frecuencia 25 · experiencia 50 → **23.0**


### PF-AUDIT-046 · Cada guardado relee, re-serializa y recalcula el hogar entero
- **Categoría:** Rendimiento
- **Severidad:** P2
- **Estado de verificación:** Optimización; medido en Node con localStorage simulado y el fixture real (bench-mutate.mjs). Falta medir en un iPhone.
- **Archivo y línea:** `src/clientStore.js:450-461`, `src/clientStore.js:229`, `src/clientStore.js:273`, `src/clientStore.js:458`, `src/sync/cloud.js:142`, `src/sync/cloud.js:812-828`, `src/noticeCenter.js:122`, `server/verify-perf-browser.mjs:63`, `server/verify-fluidez-browser.mjs:16`
- **Página o módulo afectado:** todo guardado (Gasto rápido, editores de movimiento, Mes, Futuro, Deudas).
- **Descripción:** `mutate()` vuelve a leer y parsear el modelo de localStorage, lo guarda y relee para confirmar, lo serializa otra vez para Deshacer y recalcula todo con `compute()`. La nube vuelve a parsear su copia `base` en cada escritura y el centro de avisos recalcula con cada estado nuevo. El costo crece lineal con el historial y los techos de rendimiento solo miden un hogar de 360 movimientos.
- **Evidencia verificable:** una llamada real a `clientApi.createTxn`:
  ```
  N=360   12-15 ms  stringify 2×0.23 MB  parse 3×0.35 MB
  N=5000  67-106 ms stringify 2×2.51 MB  parse 3×3.76 MB  setItem 2.51 MB
  N=5000  state() 57 ms · compute() 79 ms · modelo 1.25 MB
  ```
  Sin crecimiento cuadrático (≤4.3× para 4× datos).
- **Comportamiento actual:** con 5,000 movimientos (≈1.5 años a 10 por día) el trabajo por guardado es 6-8 veces el de hoy; en un teléfono de gama media se estima 0.5-0.8 s. Ninguna prueba lo vigila.
- **Comportamiento esperado:** un parse y un stringify como máximo por acción, y un techo de rendimiento medido con un hogar de 1-2 años.
- **Causa raíz:** el almacén no conserva el modelo en memoria entre acciones, confirma releyendo, serializa dos veces, y la nube guarda la copia `base` completa en la misma clave de metadatos.
- **Impacto:** experiencia: tirones crecientes al guardar (y en campos de fecha/hora que guardan en cada cambio) y más batería. Sin error de dinero.
- **Condiciones en las que ocurre:** cada guardado; se nota a partir de unos miles de movimientos.
- **Solución recomendada:** (1) caché en memoria del modelo con el último texto guardado, releyendo solo con el evento `storage` o si `getItem` cambió; (2) reutilizar el texto de `persist` para `undoExpectedRaw`; (3) guardar `dirty` de la nube en una clave pequeña aparte de `base`; (4) subir `ROWS` de los techos a un hogar de 12 meses × 400.
- **Dependencias afectadas:** `src/clientStore.js`, `src/storageSafety.js`, `src/sync/cloud.js`; detección de cambios de otra pestaña (`verify-multitab-*`, fuera de CI, ver PF-AUDIT-035); PF-AUDIT-066.
- **Riesgo de regresión:** Medio: la caché puede ocultar escrituras de otra pestaña si la invalidación falla.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** con 5,000 movimientos cada acción hace ≤1 stringify y ≤1 parse · las pruebas de varias pestañas siguen pasando · el techo de rendimiento usa al menos 4,800 movimientos.
- **Prueba para verificar la corrección:** extender `server/verify-perf-model.mjs` con el caso de bench-mutate a 5,000 movimientos que cuente llamadas a `JSON.stringify`/`JSON.parse` por `createTxn`, y subir `ROWS` en `server/verify-perf-browser.mjs`.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 5 · funcional 30 · frecuencia 60 · experiencia 50 → **21.2**


### PF-AUDIT-047 · El arranque carga 1.59 MB de JavaScript y 461 KB de CSS en un solo bloque
- **Categoría:** Rendimiento
- **Severidad:** P2
- **Estado de verificación:** Optimización; medido con `npm run build:pages` sobre una copia del código real, sin medir el tiempo en un iPhone.
- **Archivo y línea:** `src/simple/SimpleApp.jsx:16-26`, `src/simple/SimpleApp.jsx:40-43`, `src/App.jsx:1-3`, `src/App.jsx:70`, `src/App.jsx:46-83`, `src/main.jsx:9-19`
- **Página o módulo afectado:** Arranque de toda la app (diseño nuevo y clásico).
- **Descripción:** SimpleApp importa de forma estática pantallas poco usadas (Organizar, Pagos fijos, Cierres de patrimonio, Patrones, Retos, Presupuesto completo, Rutina, Herramientas, Reglas, Flujo, editor de pestañas, Vidrio, Relieve). App.jsx importa Immersive y Master de forma estática. Las páginas clásicas sí usan `lazy()`, y Supabase y exceljs ya van en bloques aparte, así que el bloque grande es código propio más React.
- **Evidencia verificable:** Salida del build: `index-BRMo3O2W.js 1,593.75 kB │ gzip: 507.30 kB` y `index-CPWyfaS5.css 461.27 kB │ gzip: 80.75 kB`, con el aviso de Vite «Some chunks are larger than 500 kB». `grep -n "lazy(" src/simple/SimpleApp.jsx` no da nada.
- **Comportamiento actual:** Cada apertura en frío analiza y compila ~1.6 MB de JS aunque solo se abra Hoy.
- **Comportamiento esperado:** Hoy, Plan y Gasto rápido en el bloque inicial; las sub-pantallas poco usadas cargadas con `lazy()`, como ya pasa con las clásicas.
- **Causa raíz:** Importaciones estáticas en SimpleApp y App; CSS de todas las pantallas importado de forma global en main.jsx.
- **Impacto:** Técnico: tiempo de arranque y batería en el teléfono. El service worker guarda la descarga, pero no evita el análisis ni la compilación.
- **Condiciones en las que ocurre:** Cada apertura en frío y después de cada actualización.
- **Solución recomendada:** `lazy()` + `Suspense` (ya existe LoadingSkeleton) para las sub-rutas del diseño nuevo que no son Hoy, Immersive incluido; mover el CSS de cada pantalla a su componente diferido. Sin cambiar pestañas ni funciones.
- **Dependencias afectadas:** Precarga del service worker y modo sin internet; rutas de SimpleApp; pruebas de rendimiento y offline.
- **Riesgo de regresión:** Medio: un bloque diferido que no está en la caché del service worker puede fallar sin internet, y aparece un instante de esqueleto.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** `index-*.js` por debajo de 900 kB en build:pages · cada pantalla diferida abre sin internet después de una primera visita · ninguna pestaña desaparece.
- **Prueba para verificar la corrección:** Extender `server/verify-perf-browser.mjs` con un tope al tamaño del bloque inicial y correr `server/verify-sync-offline.js` para las rutas diferidas.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 15 · frecuencia 90 · experiencia 40 → **20.5**


### PF-AUDIT-048 · La guardia de migraciones acepta commits nuevos tras el sí y no detecta UPDATE masivo ni aflojar RLS
- **Categoría:** Seguridad y privacidad
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con guard.mjs llamando a las funciones reales de `server/migration-guard.js`.
- **Archivo y línea:** `server/migration-guard.js:81-93`, `server/migration-guard.js:101-142`, `server/migration-guard.js:138-140`, `.github/workflows/migration-guard.yml:9-11`, `.github/workflows/migration-guard.yml:33-38`
- **Página o módulo afectado:** CI de GitHub (check `migration-guard`); base real de Supabase (cada migración unida a `main` se aplica sola).
- **Descripción:** `revisarMigraciones` solo mira si el PR tiene la etiqueta `migracion-aprobada`; no compara cuándo se puso con el último commit que toca migraciones. Un commit nuevo al PR ya aprobado vuelve a pasar. Además `sentenciasDestructivas` solo marca `drop table/schema`, `drop column`, `truncate`, `delete` sin `where` y `alter … type`.
- **Evidencia verificable:** salida de guard.mjs:
  ```
  pass  update public.panel_state set model = '{}'::jsonb;
  pass  delete from public.panel_state where 1=1;
  pass  alter table public.panel_state disable row level security;
  pass  grant all on public.panel_state to anon;
  pass  drop function public.panel_commit(uuid,bigint,jsonb,text);
  FLAG  drop table public.x;
  ```
- **Comportamiento actual:** una migración que vacía el hogar de todos los usuarios o abre RLS a `anon` no pide `migracion-destructiva-ok`; y un push posterior al sí sale «Aprobada para unir».
- **Comportamiento esperado:** la aprobación caduca si cambia un `.sql` después de poner la etiqueta, y el filtro marca `update` sin `where` o con `where` trivial, `delete … where true|1=1`, `disable row level security`, `drop policy`, `grant … to anon|public`, `drop function|view|trigger` y `rename`.
- **Causa raíz:** aprobación por estado (etiqueta presente) y no por contenido; lista de patrones centrada en borrar tablas.
- **Impacto:** integridad: el único freno antes de cambiar la base real se puede saltar sin querer cuando un agente sigue empujando commits a un PR aprobado. Sin número de dinero directo.
- **Condiciones en las que ocurre:** PR con migración que recibe commits después del sí, o migración con una de las sentencias no detectadas.
- **Solución recomendada:** en el workflow, con `synchronize` y cambios en `supabase/migrations`, fallar si la fecha del evento `labeled` es anterior al último commit que toca migraciones (API de eventos del PR con `pull-requests: read`); ampliar `sentenciasDestructivas` con los patrones de arriba.
- **Dependencias afectadas:** `.github/workflows/migration-guard.yml`, `server/migration-guard.js`, `server/verify-migration-guard.js`; afecta el flujo de cualquier migración futura (PF-AUDIT-057, PF-AUDIT-079).
- **Riesgo de regresión:** Bajo: solo CI; puede marcar como destructiva una migración legítima, que se desbloquea con la etiqueta.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** las 8 sentencias de arriba salen como destructivas o sensibles · con la etiqueta puesta antes del último commit a migraciones `main()` sale con código 1 · un PR sin cambios nuevos tras el sí sigue pasando.
- **Prueba para verificar la corrección:** extender `server/verify-migration-guard.js` con los 8 casos destructivos y un caso de `main()` con fecha de etiqueta anterior al último commit de migraciones → exit 1.
- **Antecedente:** M16 / TD1 (la guardia nació de ahí); relacionado TD2 (`main` sin protección).
- **Puntuación:** financiero 10 · integridad 45 · funcional 15 · frecuencia 15 · experiencia 5 → **20.0**


### PF-AUDIT-049 · Un fallo con origen «trazabilidad» bloquea la subida de todo el registro de fallos a la nube
- **Categoría:** Backend y Supabase
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido en un PostgreSQL 16 local con las migraciones reales, y comprobado en el código del cliente.
- **Archivo y línea:** `src/CifraTraza.jsx:22`, `src/TrazaHoja.jsx:39`, `src/Disponibilidad.jsx:21`, `supabase/migrations/20261223030000_panel_errors.sql:9`, `src/registroErrores.js:56`, `src/registroErrores.js:79`, `src/registroErrores.js:90-97`
- **Página o módulo afectado:** Registro de fallos (`panel_errors`) y Más › fallos recientes de la nube.
- **Descripción:** Tres pantallas anotan fallos con origen «trazabilidad», pero la tabla solo acepta 'pantalla', 'codigo', 'promesa' y 'sync'. `subirErrores` manda toda la cola en un solo insert y, si falla, sale sin quitar nada. Una sola fila con «trazabilidad» bloquea la subida de todos los fallos hasta que entren 20 distintos más nuevos.
- **Evidencia verificable:**
  ```sql
  insert into public.panel_errors(ocurrio_at,origen,mensaje,veces)
  values (now(),'sync','fallo real de sync',1),(now(),'trazabilidad','fallo traza',1);
  -- ERROR: new row for relation "panel_errors" violates check constraint "panel_errors_origen_check"
  ```
- **Comportamiento actual:** Tras el primer fallo de trazabilidad no llega ningún fallo a la nube, tampoco los de sync o pantalla.
- **Comportamiento esperado:** El origen se acepta o se normaliza en el cliente, y una fila inválida no bloquea a las demás.
- **Causa raíz:** Valor nuevo de `origen` en el cliente sin migración ni normalización; subida todo o nada.
- **Impacto:** Técnico: se pierde la observabilidad remota justo cuando fallan las cifras. Sin datos financieros afectados.
- **Condiciones en las que ocurre:** Cualquier excepción dentro de una traza de cifra (CifraTraza, TrazaHoja, Disponibilidad).
- **Solución recomendada:** En `anotarError`, mapear un origen desconocido a 'codigo' (no requiere migración). Si se prefiere conservar el valor, migración aditiva que amplíe el check, con la etiqueta `migracion-aprobada`. En `subirErrores`, ante error 23514, reintentar fila por fila y descartar la inválida.
- **Dependencias afectadas:** `src/registroErrores.js`, opcionalmente `supabase/migrations/`, `supabase/verify_panel_errors.sql`, `server/verify-registro-errores.js`; relacionado con PF-AUDIT-074.
- **Riesgo de regresión:** Bajo: solo afecta al registro de fallos.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `anotarError(e, "trazabilidad")` produce un origen permitido · Un lote con un fallo de trazabilidad y uno de sync sube los dos · Una fila inválida no deja la cola atascada
- **Prueba para verificar la corrección:** Ampliar `server/verify-registro-errores.js` con origen «trazabilidad» y una subida con Supabase falso que rechace una fila; y `supabase/verify_panel_errors.sql` con el lote mixto.
- **Antecedente:** AUDITORIA.md M19 (creación de `panel_errors`, #246).
- **Puntuación:** financiero 0 · integridad 15 · funcional 35 · frecuencia 35 · experiencia 15 → **17.5**


### PF-AUDIT-050 · Tipos sin normalizar al cargar, restaurar o importar: montos en texto y nombres no textuales dan cifras distintas o rompen pantallas
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real. Exige un JSON editado a mano o datos de una versión vieja: la app siempre escribe números y texto.
- **Archivo y línea:** `src/clientModel.js:130`, `src/clientStore.js:232`, `src/clientStore.js:605`, `src/clientStore.js:721`, `src/clientStore.js:770`, `src/clientStore.js:785`, `server/financePrimitives.js:64`, `server/finance.js:629-635`, `server/finance.js:758`, `server/importModel.js:191`, `server/importModel.js:364`, `server/importModel.js:369-371`, `src/financialMap.js:131`, `src/clientModel.js:325`
- **Página o módulo afectado:** Resumen, Pasivos, Simulador (deudas en texto); Calendario/Mapa financiero y Revisión de duplicados (nombres no textuales); Tus datos › Importar JSON.
- **Descripción:** `migrateModel`, que se usa al cargar, al aplicar la nube y al restaurar copias, no convierte tipos. La importación JSON sí convierte montos y APR, pero copia `name`, `notes` y `method` de cualquier tipo y tamaño, y lee `paid:"0"` como pagado. Cada módulo lee esos valores a su manera.
- **Evidencia verificable:** Deuda Visa con `currentBalance:"1000", apr:"0.24", minPayment:"50"` pasada por `migrateModel` y `compute` → fila `monthlyInterest null, months null, incomplete false`; bloque `totalMin 0` pero `activeTotalMin 50`, `weightedApr 0` con `weightedAprMissing 0`; Simulador `months null`. Con números: `monthlyInterest 20, months 26, interés 289.88`. Importar con «Reemplazar todo» un movimiento con `name:123` y otro `name:456` el mismo día → se guardan; `buildCalendarEvents` lanza `a.name.localeCompare is not a function` y `findDuplicates` lanza `t.name.trim is not a function`. `paid:"0"` se guarda como `1`; `method:{x:1}` se guarda tal cual.
- **Comportamiento actual:** Una misma deuda tiene mínimo $0.00 y $50.00 a la vez y APR promedio 0% «sin faltantes»; la fila no se marca incompleta. Con nombres numéricos, Calendario/Mapa cae en el ErrorBoundary sin decir qué fila es.
- **Comportamiento esperado:** Al cargar, aplicar, restaurar e importar, coaccionar o rechazar los campos numéricos y de texto igual que el alta manual (`optionalText`, `optionalNumber`), con tope de longitud, `paid` solo 0/1/true/false y aviso si algo no se puede leer.
- **Causa raíz:** La normalización de tipos solo existe, incompleta, en la ruta de importar archivo; el resto confía en que el modelo ya viene tipado, y `num()` convierte texto a 0 en silencio.
- **Impacto:** Integridad: cifras contradictorias de deuda sin aviso; una pantalla entera inutilizable; gastos fijos marcados como pagados. Se guarda respaldo antes de reemplazar, así que no hay pérdida.
- **Condiciones en las que ocurre:** JSON que no salió del propio panel (editado a mano o convertido desde una hoja) o datos heredados de una versión vieja.
- **Solución recomendada:** Un normalizador de tipos compartido (reutilizar los parsers de `server/importModel.js`) llamado desde `migrateModel` y desde `normalizeImportModel` para deudas, cuentas, renglones y movimientos: texto con `String()` y tope (p. ej. 500), rechazo de objetos y arrays, `paid` con lista cerrada.
- **Dependencias afectadas:** `src/clientModel.js`, `server/importModel.js`, `server/verify-import-integridad.js`, `server/verify-import-atomicity.js`, `server/verify-ensayo-restauracion.js`, `server/verify-sync-merge.js`.
- **Riesgo de regresión:** Medio: `migrateModel` corre en cada carga; un respaldo viejo con un campo raro podría pasar a rechazarse.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** La deuda con texto da exactamente las cifras de la deuda con números · `name:123` se guarda como `"123"` y `buildCalendarEvents` no lanza · `name:{x:1}` y `paid:"0"` dan un error legible al importar
- **Prueba para verificar la corrección:** Ampliar `server/verify-import-integridad.js` con los casos de nombre numérico, objeto, `paid:"0"` y deuda en texto pasada por `migrateModel` + `compute`.
- **Antecedente:** AUDITORIA.md A8 (monto en texto que se concatenaba) y M9 (la nube acepta montos en texto, arreglado en parte); TECH_DEBT TD11.
- **Puntuación:** financiero 25 · integridad 40 · funcional 30 · frecuencia 5 · experiencia 25 → **26.8**


### PF-AUDIT-051 · Dos reglas distintas de «día impulsivo»: Patrones y Hábito no cuadran con los gastos con emoción
- **Categoría:** Lógica de negocio
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (dos guiones, mismo resultado al re-correrlos).
- **Archivo y línea:** `src/simple/conducta.js:154-169`, `src/simple/conducta.js:175-186`, `src/simple/conducta.js:194-196`, `src/simple/conducta.js:230-235`, `src/simple/conducta.js:254-268`, `src/simple/Patrones.jsx:14-15`
- **Página o módulo afectado:** Hoy › Patrones (tarjetas «Patrones» y «Hábito»).
- **Descripción:** Patrones cuenta como impulso cada gasto con emoción (Feliz incluida), pero el día sigue «planeado» si tiene marca de Cierre. Hábito solo mira las marcas de Cierre y no ve ningún gasto con emoción. En la misma pantalla salen cifras que se contradicen. La marca del día manda a propósito (comentario en conducta.js:156-158), así que el problema es de coherencia, no de cálculo.
- **Evidencia verificable:** Caso 1: 14 días cerrados «planeado», un gasto «Ropa» $80.00 con emoción «feliz» el 20 dic 2026 y «Super» $10.00 los demás días → Patrones `diasImpulsivos 0`, `categorias [Ropa $80.00]`, `promedio { impulsivo: null, planeado: 15 }`; Hábito `{ registrados: 14, impulsivos: 0, planeados: 14 }`. Caso 2: 14 cierres «planeado» (1-14 dic), un gasto «Feliz» el 20 dic sin cierre y otro el 10 dic con cierre → Patrones `dias 15, impulsoDias 1, emociones feliz $90.00 (2)`; Hábito `registrados 14, impulsivos 0`.
- **Comportamiento actual:** «0 días impulsivos» y, a la vez, «Ropa $80.00» como gasto de impulso. El promedio de días planeados ($15.00) incluye el gasto con emoción. Hábito dice 14/14 planeados mientras Patrones cuenta 15 días y 1 impulsivo.
- **Comportamiento esperado:** Una sola definición de día registrado/impulsivo para las dos tarjetas, que respete la regla del 18 dic 2026 (toda emoción en un gasto, Feliz incluida, cuenta como impulso). Si se mantiene que la marca de Cierre manda, al menos Hábito debe contar los días con emoción y sin Cierre, y el promedio planeado no debe incluir gastos con emoción.
- **Causa raíz:** `patrones` construye su mapa `estado` (marcas + emoción solo en días sin marca) y `habito` recorre solo `marcas(state)`. Dos funciones del mismo archivo con reglas propias.
- **Impacto:** Funcional y de confianza: la comparación impulsivo/planeado queda sesgada a favor de «planeado» y el peor día no aparece. Sin efecto en saldos.
- **Condiciones en las que ocurre:** Anotar emoción en un gasto y cerrar ese día como «planeado», o anotar emoción sin cerrar el día.
- **Solución recomendada:** Sacar la construcción de `estado` a una función compartida y usarla en `patrones` y `habito`. Decidir y documentar si un día «planeado» con un gasto con emoción pasa a «ambos»; si no, excluir esos gastos de `total(planeados)`.
- **Dependencias afectadas:** `src/simple/conducta.js`, tarjetas de Patrones.jsx, `server/verify-conducta.js` (sus asserts de 131-136 y 158-159 fijan el comportamiento actual).
- **Riesgo de regresión:** Bajo: solo cambian conteos de conducta; las pruebas existentes señalan cualquier cambio no buscado.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso 2, Hábito da `registrados 15` e `impulsivos ≥ 1` · Patrones y Hábito dan el mismo número de días impulsivos para el mismo rango · Con el caso 1, el promedio planeado no incluye los $80.00
- **Prueba para verificar la corrección:** Ampliar `server/verify-conducta.js` con el caso «planeado + Feliz» y el caso «Feliz sin cierre», comparando `patrones()` y `habito()`.
- **Antecedente:** mejoras-existentes-30 #21 (ya señalaba que dos tarjetas de la misma pantalla no cuadran; luego la regla del 18 dic decidió que Feliz cuenta).
- **Puntuación:** financiero 5 · integridad 20 · funcional 30 · frecuencia 45 · experiencia 35 → **22.8**


### PF-AUDIT-052 · «Usar lo descartado» pisa un valor editado después del choque y el aviso sigue mostrando el valor viejo
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con choque1.mjs sobre el almacén real.
- **Archivo y línea:** `src/clientStore.js:491-534`, `src/clientStore.js:492-495`, `src/clientStore.js:506`, `src/clientStore.js:513-534`, `src/clientStore.js:850-855`, `src/sync/AvisoChoques.jsx:25-31`
- **Página o módulo afectado:** aviso «Cambiaste lo mismo en dos aparatos» (movimientos, deudas, presupuesto, cuentas, ajustes).
- **Descripción:** las ramas de `settings.bankDirectory` y `settings.ledgerViews` comparan el valor actual con `queda` y se niegan si cambió. La rama general no compara nada: aplica `descartado` sobre lo que haya. El aviso pinta `choque.queda`, no el valor actual, así que sigue diciendo «Quedó $10.00» aunque el dato ya vale $30.00.
- **Evidencia verificable:** choque con queda $10.00 / descartado $20.00; luego se edita el monto a $30.00:
  ```
  aviso: Quedó 10 Se descartó 20
  after user edit amount = 30 aviso sigue: 1
  after "Usar 20": amount = 20
  ```
- **Comportamiento actual:** al tocar «Usar 20» el $30.00 se pierde sin aviso.
- **Comportamiento esperado:** si el valor actual no es `queda`, no aplicar y decir «Ese dato cambió desde este aviso. Revísalo antes de resolverlo», igual que en el mapa bancario y las vistas.
- **Causa raíz:** falta la comprobación de frescura `sameValue(actual, queda)` en la rama general; el aviso usa el valor guardado en el choque.
- **Impacto:** financiero e integridad: un monto, fecha o saldo corregido después del choque se reemplaza por uno viejo (en el ejemplo, $30.00 → $20.00). Es una acción explícita sobre un valor que el aviso muestra.
- **Condiciones en las que ocurre:** dos aparatos editan el mismo campo y la persona lo vuelve a editar antes de resolver el aviso (los avisos quedan hasta resolverse, hasta 50).
- **Solución recomendada:** al inicio de la rama general, leer `valor(enSitio(loadModel()))` y si `!sameValue(actual, queda)` → `fail("Ese dato cambió desde este aviso. Revísalo antes de resolverlo.")`; cuidar `journal` (ruta vacía) y valores que el editor normaliza.
- **Dependencias afectadas:** `src/clientStore.js` (`usarDescartado`), `src/sync/AvisoChoques.jsx`; suites `verify-datos-perdidos.js`, `verify-sync-parent-conflicts.js`.
- **Riesgo de regresión:** Bajo: añade un rechazo en un caso que hoy sobrescribe.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** el escenario de choque1.mjs termina con el error «cambió desde este aviso» y `amount = 30` · sin edición posterior, «Usar 20» sigue dejando 20 · el aviso de `journal` sigue funcionando.
- **Prueba para verificar la corrección:** extender `server/verify-datos-perdidos.js` (ya usa `resolveSyncConflict`) con el caso de choque1.mjs.
- **Antecedente:** —
- **Puntuación:** financiero 20 · integridad 30 · funcional 20 · frecuencia 10 · experiencia 35 → **22.5**

### PF-AUDIT-053 · Etapas «4 semanas sin déficit» falla siempre en la semana de la renta con cobro semanal
- **Categoría:** Lógica de negocio
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/etapas.js:22-57`, `src/etapas.js:67`, `src/etapas.js:127`
- **Página o módulo afectado:** Herramientas › Etapas › Estabilidad.
- **Descripción:** El criterio cuenta cada semana (viernes a jueves) por separado y pide las 4 con flujo ≥ 0. Con cobro semanal, la semana en que cae un pago mensual mayor que un cheque siempre sale negativa, aunque las 4 semanas dejen sobrante. No hay arrastre de caja entre semanas.
- **Evidencia verificable:** Cobro $700.00 cada viernes, comida $150.00 por semana, renta $900.00 el día 1, hoy 31 dic 2026 → semanas: 27 nov–3 dic `flow -350`, luego `+550 +550 +550`. 4 semanas: ingreso $2,800.00, salidas $1,500.00, sobrante $1,300.00. Resultado: `4 semanas sin déficit registrado: pending (3 / 4)`.
- **Comportamiento actual:** La etapa Estabilidad queda bloqueada aunque el mes deja $1,300.00 de sobrante.
- **Comportamiento esperado:** Medir el flujo acumulado de las 4 semanas (≥ 0, sin saldo acumulado negativo), o dejar que el sobrante anterior cubra la semana del pago.
- **Causa raíz:** `positive` evalúa cada semana sin arrastre.
- **Impacto:** Funcional: etapa bloqueada de forma estructural y mensaje de «déficit» injusto.
- **Condiciones en las que ocurre:** Cobro semanal y cualquier pago mensual (renta, carro, tarjeta) mayor que un cheque dentro de la ventana de 28 días.
- **Solución recomendada:** Cambiar `positive` a «suma de flujo de las 4 semanas ≥ 0 y ningún saldo semanal acumulado < 0», y mostrar «Sobrante 4 semanas: $1,300.00».
- **Dependencias afectadas:** Etapas (criterio de Estabilidad); decisión de producto sobre qué es «sin déficit».
- **Riesgo de regresión:** Bajo: solo cambia este criterio.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** El caso del ejemplo da «ok» · 4 semanas con flujo acumulado negativo siguen en «pending» · el detalle muestra el sobrante acumulado.
- **Prueba para verificar la corrección:** Extender `server/verify-etapas.js` con el caso de cobro $700.00 semanal y renta $900.00 el día 1, y exigir «ok».
- **Antecedente:** —
- **Puntuación:** financiero 10 · integridad 10 · funcional 35 · frecuencia 40 · experiencia 40 → **22.5**


### PF-AUDIT-054 · Anual: la gráfica «Gastos» no incluye los pagos de deuda y no cuadra con el flujo
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/pages/Anual.jsx:16-20`, `src/pages/Anual.jsx:185`, `src/pages/Anual.jsx:194`, `server/finance.js:345-346`
- **Página o módulo afectado:** Metas › Anual (/metas/anual, /anual): gráfica del año y tabla de historial.
- **Descripción:** La serie «Gastos» de la gráfica se calcula en la vista como fijo + variable. La tabla «Gastado» usa `row.spent`, que suma también la deuda. El flujo neto dibujado al lado resta además deuda y ahorro, así que Ingreso − Gastos no da el flujo de la gráfica.
- **Evidencia verificable:** Nov 2026 con ingreso $3,000.00, renta $1,000.00, variables $430.00, deuda $500.00 y ahorro $200.00 → `serie Gastos (fijo+variable)= 1430 spent= 1930 ingreso 3000 flow 870`. La gráfica dibuja 3000, 1430 y 870 (3000 − 1430 ≠ 870).
- **Comportamiento actual:** Gráfica «Gastos» $1,430.00; tabla «Gastado» $1,930.00 para el mismo mes.
- **Comportamiento esperado:** Serie «Gastos» = `row.spent` ($1,930.00), o renombrarla «Fijos + variables».
- **Causa raíz:** La serie se calcula a mano en la vista en vez de usar `spent`.
- **Impacto:** Lectura equivocada del año: en el ejemplo la gráfica muestra $500.00 menos de gasto que la tabla.
- **Condiciones en las que ocurre:** Cualquier mes con movimientos en la sección deuda.
- **Solución recomendada:** Usar `row.spent` en la serie, o cambiar la leyenda a «Fijos + variables».
- **Dependencias afectadas:** Anual; pruebas de gráficas.
- **Riesgo de regresión:** Bajo: solo cambia una serie de la gráfica.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** En un mes con deuda, la serie «Gastos» es igual a `annual.rows[i].spent` · la tabla y la gráfica muestran el mismo gasto · los meses sin deuda no cambian.
- **Prueba para verificar la corrección:** Extender `server/verify-anual-mes.js` con el mes del ejemplo y exigir que el valor de la serie «Gastos» sea $1,930.00 (sacando la construcción de series a una función probable).
- **Antecedente:** —
- **Puntuación:** financiero 15 · integridad 10 · funcional 20 · frecuencia 40 · experiencia 35 → **20.5**


### PF-AUDIT-055 · Futuro › Planificar: «Previsto», «Ya apartado» y «Falta apartar» no cuadran entre sí
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (s3.mjs).
- **Archivo y línea:** `server/plansJournal.js:274-276`, `src/simple/Futuro.jsx:319-331`
- **Página o módulo afectado:** Futuro › Planificar (tarjetas de resumen)
- **Descripción:** «Previsto» y «Falta apartar» suman solo los previstos con fecha. «Ya apartado» suma todos los salientes, también los sin fecha, y sin acotar lo apartado al monto de cada previsto. Las tres cifras parecen decir que todo está cubierto y a la vez que falta dinero.
- **Evidencia verificable:** Regalos $100.00 (24 dic 2026, apartado $150.00), Viaje $500.00 sin fecha (apartado $200.00), Llantas $300.00 (10 ene 2027, apartado $50.00) → `Previsto 400, YaApartado 400, FaltaApartar 250`. Código:
  ```js
  totalPlanned: sum(dated, "amount"),
  totalSaved: sum(outgoing, "saved"),
  totalMissing: sum(dated, "missing"),
  ```
- **Comportamiento actual:** «Previsto $400 · Ya apartado $400 · Falta apartar $250».
- **Comportamiento esperado:** Las tres cifras sobre el mismo conjunto: Ya apartado $150.00 (Regalos acotado a $100.00 + Llantas $50.00), de modo que Previsto − Ya apartado = Falta apartar; lo de más y lo de previstos sin fecha, aparte.
- **Causa raíz:** `totalSaved` usa otro universo (`outgoing`) y no aplica `min(saved, amount)`, mientras `missing` sí se acota por fila.
- **Impacto:** Experiencia: lectura equivocada del avance de lo apartado; sin efecto en saldos.
- **Condiciones en las que ocurre:** Un previsto sin fecha con algo apartado, o un apartado mayor que su monto.
- **Solución recomendada:** `totalSaved: sum(dated, min(saved, amount))`, y mostrar en el detalle `savedUndated` y el exceso por separado.
- **Dependencias afectadas:** Futuro; prueba `verify-plan-reservations.js`.
- **Riesgo de regresión:** Bajo: cambia solo una suma de presentación.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de s3, Previsto − Ya apartado = Falta apartar (400 − 150 = 250) · Lo apartado de Viaje aparece aparte · El exceso de Regalos ($50.00) aparece aparte.
- **Prueba para verificar la corrección:** Extender `server/verify-plan-reservations.js` con los tres previstos del ejemplo; esperar `totalSaved 150` y `totalPlanned − totalSaved === totalMissing`.
- **Antecedente:** —
- **Puntuación:** financiero 10 · integridad 10 · funcional 25 · frecuencia 25 · experiencia 35 → **17.8**

### PF-AUDIT-056 · Simulador: cuando un mínimo no cubre el interés, «Solo mínimo» y «Ahorro» dan una razón equivocada
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (msg.mjs) y lectura del componente, falta navegador.
- **Archivo y línea:** `src/pages/Simulador.jsx:173-175`, `src/pages/Simulador.jsx:184`, `server/financeSimulator.js:141-142`
- **Página o módulo afectado:** Simulador (tarjetas «Solo mínimo» y «Ahorro estimado en interés»)
- **Descripción:** Si una deuda tiene mínimo pero ese mínimo no cubre su interés, el escenario de solo mínimos nunca termina (`minimumMonths null`). La pantalla solo distingue «sin mínimo», así que dice «No se puede calcular el interés total» y «Se compara cuando todas las deudas tengan pago mínimo», aunque todas lo tienen.
- **Evidencia verificable:** «Usura» $3,000.00 al 30 % (interés $75.00/mes) con mínimo $60.00; «Auto» $2,000.00 al 7 % con mínimo $100.00 → `minimumMonths null`, `label 'No se liquida (30+ años)'`, `noMinimum []`; con el plan sale en 53 meses. Código:
  ```js
  ? (noMinimum.length ? `${listaNombres(noMinimum)} … no tiene pago mínimo…` : "No se puede calcular el interés total")
  ```
- **Comportamiento actual:** Texto genérico que culpa a la falta de mínimo.
- **Comportamiento esperado:** «El mínimo de Usura ($60.00) no cubre su interés (~$75.00): con solo mínimos nunca se paga».
- **Causa raíz:** No hay caso para mínimo ≤ interés en los textos, aunque `finance.js` ya lo detecta como «pago no cubre interés».
- **Impacto:** Experiencia: la persona no entiende por qué falta la comparación, justo en la deuda que crece. Pasivos sí lo marca.
- **Condiciones en las que ocurre:** Algún mínimo ≤ saldo × APR / 12.
- **Solución recomendada:** En `simulationDataQuality`, calcular las deudas cuyo mínimo no cubre `monthlyDebtInterest(saldo, apr)` y usar esa lista en los dos textos.
- **Dependencias afectadas:** Simulador; pruebas `verify-simulador.js`, `verify-simulator-quality-browser.mjs`. Relacionado con PF-AUDIT-027.
- **Riesgo de regresión:** Bajo: solo textos.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de msg, el texto de «Solo mínimo» nombra «Usura» y dice «no cubre su interés» · El texto de «Ahorro» da la misma razón · Con una deuda sin mínimo el texto actual se mantiene.
- **Prueba para verificar la corrección:** Extender `server/verify-simulador.js` con «Usura» $3,000.00 / 30 % / $60.00 y «Auto» $2,000.00 / 7 % / $100.00; esperar «Usura» en la lista de mínimos que no cubren interés.
- **Antecedente:** —
- **Puntuación:** financiero 15 · integridad 5 · funcional 25 · frecuencia 15 · experiencia 45 → **17.5**


### PF-AUDIT-057 · Volver a una versión guardada anterior al libro de Suscripciones o a un pago parcial vinculado falla siempre
- **Categoría:** Backend y Supabase
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados en un PostgreSQL 16 local con las 17 migraciones reales (restore_test.sql). Latente: hoy ninguna pantalla crea `settings.subscriptionsV1`.
- **Archivo y línea:** `supabase/migrations/20261229173607_panel_protect_subscription_book.sql:36-38`, `supabase/migrations/20261229173607_panel_protect_subscription_book.sql:175-201`, `supabase/migrations/20261229085000_panel_protect_partial_evidence.sql:48-60`, `supabase/migrations/20261217190000_panel_backend_foundation.sql:146`, `src/sync/cloud.js:968-1013`, `src/sync/cloud.js:544`, `src/sync/CloudVersions.jsx:82`
- **Página o módulo afectado:** Más › Versiones guardadas («Volver a esta»); RPC `panel_restore_revision`.
- **Descripción:** Las guardas de «solo crecer» del libro de Suscripciones y de `partialLinks` se disparan también al restaurar, porque `panel_restore_revision` pasa por `panel_commit` y el UPDATE activa los triggers. Una versión guardada antes del primer contrato (o vínculo parcial) se ofrece en la lista pero nunca se puede restaurar. El mensaje manda a «actualizar P. Finance», que no lo arregla.
- **Evidencia verificable:** commit rev 1 sin `settings.subscriptionsV1`; commit rev 2 con un contrato; `select panel_restore_revision(owner, 2, 1);` → `ERROR: panel_subscription_book_update_required … protect_subscription_book_on_write() line 33`. El estado queda en rev 2.
  ```sql
  if old_book is not null and new_book is null then
    raise exception 'panel_subscription_book_update_required' using errcode='23514';
  end if;
  ```
- **Comportamiento actual:** la versión aparece con «Volver a esta»; al tocarla, la sincronización pasa a «error» con «La nube protegió el historial de Suscripciones. Actualiza P. Finance…».
- **Comportamiento esperado:** restaurar todo menos el libro de Suscripciones y los `partialLinks` actuales (se injertan en el modelo restaurado), o marcar esa versión como no restaurable con un mensaje honesto.
- **Causa raíz:** las guardas se pensaron para clientes viejos que escriben a ciegas; la ruta deliberada de restaurar no tiene excepción ni fusión.
- **Impacto:** funcional: se pierde la red «volver a una versión de hace días» para todo lo anterior al primer contrato o vínculo. Sin pérdida de datos (el estado no cambia).
- **Condiciones en las que ocurre:** haber guardado al menos un contrato de suscripción o un vínculo parcial después de la versión elegida. Hoy no pasa en el navegador (no hay pantalla que los cree); pasa a P2 cuando exista la pantalla de Suscripciones.
- **Solución recomendada:** en `panel_restore_revision`, antes de `panel_commit`, copiar con `jsonb_set` el `settings.subscriptionsV1` actual y los `partialLinks` actuales de los planes con la misma identidad dentro de `saved_model` (migración aditiva `create or replace`, con etiqueta `migracion-aprobada`); ajustar el texto de `cloud.js:544` para la ruta de restaurar.
- **Dependencias afectadas:** `CloudVersions.jsx`, `restoreCloudVersion`, docs/RESTAURAR.md y supabase/BACKEND.md (describen restaurar como siempre posible); guardia de migraciones (PF-AUDIT-048).
- **Riesgo de regresión:** Medio: toca una RPC de la nube real; un injerto mal hecho podría dejar pasar un libro inválido.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** restaurar rev 1 tras crear un contrato en rev 2 devuelve `applied = true` · el contrato sigue en el estado restaurado · el resto del modelo es el de rev 1 · el mensaje de error de restaurar no menciona «actualizar».
- **Prueba para verificar la corrección:** extender `server/verify-cloud-versions.js` con el caso «versión anterior al libro se restaura conservando el libro», y `supabase/verify_subscription_book_guard.sql` con rev1 sin libro → rev2 con contrato → `panel_restore_revision(…,1)` aplicado.
- **Antecedente:** —
- **Puntuación:** financiero 5 · integridad 25 · funcional 30 · frecuencia 5 · experiencia 30 → **17.5**


### PF-AUDIT-058 · Crear la misma categoría en dos aparatos sin conexión deja dos categorías iguales
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con la unión real (`mergeModels`) y datos inventados.
- **Archivo y línea:** `src/sync/merge.js:178`, `src/sync/merge.js:434`, `src/clientEntityApi.js:116-125`
- **Página o módulo afectado:** Presupuesto/Categorías y todos los selectores de categoría.
- **Descripción:** La unicidad grupo + nombre solo se valida al crear en un aparato. La unión de categorías va por id, sin clave natural, y después solo se deduplican meses y filas del banco.
- **Evidencia verificable:** Base `[Comida, Transporte]`; los dos aparatos crean «Cine» (variable) sin conexión y uno además «Gym» → `categories [1:Comida, 2:Transporte, 3:Cine, 4:Cine, 5:Gym]`.
- **Comportamiento actual:** Dos «Cine» en variable. Renombrar una mueve todos los movimientos «Cine» (el renombre es por nombre) y la otra queda vacía.
- **Comportamiento esperado:** Tras unir, una sola «Cine» por grupo, conservando la de menor id.
- **Causa raíz:** Sin clave natural en la unión de categorías.
- **Impacto:** Funcional: listas duplicadas y confusión al renombrar. Sin efecto en cifras.
- **Condiciones en las que ocurre:** La misma categoría creada en ambos aparatos sin conexión.
- **Solución recomendada:** `dedupeCategories(model)` después de unir, junto a `dedupeMonths`, conservando la de menor id y reasignando referencias por id si las hay.
- **Dependencias afectadas:** `src/sync/merge.js`, `server/verify-sync-merge.js`; relacionado con PF-AUDIT-033.
- **Riesgo de regresión:** Bajo: solo junta filas idénticas en grupo y nombre.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** El caso de arriba da una sola «Cine» · No se pierde «Gym» · Categorías de grupos distintos con el mismo nombre se conservan
- **Prueba para verificar la corrección:** Ampliar `server/verify-sync-merge.js` con el caso «misma categoría creada en dos aparatos».
- **Antecedente:** AUDITORIA.md B7 / TECH_DEBT TD21.
- **Puntuación:** financiero 5 · integridad 30 · funcional 20 · frecuencia 10 · experiencia 25 → **17.0**


### PF-AUDIT-059 · Con APR empatado, «Mayor APR · conviene pagarla primero» señala otra deuda que la que ataca el Simulador
- **Categoría:** Lógica de negocio
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (tie.mjs).
- **Archivo y línea:** `server/finance.js:129-139`, `server/finance.js:764`, `server/financeSimulator.js:26-32`, `src/pages/Deudas.jsx:469-470`, `src/panoramaSignals.js:212`
- **Página o módulo afectado:** Pasivos/Deudas («Mayor APR»), Panorama, Simulador
- **Descripción:** `ranks` da el mismo rango a las deudas empatadas y `highest` toma la primera con rango 1. El Simulador desempata por menor saldo. Con dos deudas al mismo APR, Pasivos dice pagar una y el Simulador manda el extra a la otra.
- **Evidencia verificable:** «Grande» $5,000.00 y «Chica» $300.00, ambas al 25 % → `highest: Grande`, `ranks [Grande 1, Chica 1]`, `sim first: Chica` (Chica se liquida en el mes 3, Grande en el 33).
- **Comportamiento actual:** Pasivos y Panorama dicen «Grande»; el Simulador ataca «Chica».
- **Comportamiento esperado:** El mismo desempate en las dos: «Chica».
- **Causa raíz:** Dos implementaciones del orden Avalancha con reglas de empate distintas.
- **Impacto:** Funcional: mensaje contradictorio sobre a quién pagar el extra; sin efecto en saldos.
- **Condiciones en las que ocurre:** Dos o más deudas con el mismo APR máximo.
- **Solución recomendada:** Tomar `highest` de `orderDebts(deudas con APR conocido, "Avalancha")[0]`.
- **Dependencias afectadas:** Pasivos, Panorama; pruebas `verify-simulador.js`, `verify-panorama.js`. Relacionado con PF-AUDIT-038 (misma señal, causa distinta).
- **Riesgo de regresión:** Bajo: cambia solo el desempate.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el caso de tie, `highest.name === "Chica"` · Sin empate, el resultado no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-simulador.js` con «Grande» $5,000.00 y «Chica» $300.00 al 25 %; comparar `debts.highest` con la primera deuda del Simulador.
- **Antecedente:** —
- **Puntuación:** financiero 15 · integridad 5 · funcional 25 · frecuencia 15 · experiencia 35 → **16.5**


### PF-AUDIT-060 · Capital › Cuentas de inversión: la fila «Total» no suma las posiciones sin cuenta
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real.
- **Archivo y línea:** `src/pages/Equity.jsx:352-361`, `server/financeBalances.js:114-124`
- **Página o módulo afectado:** Capital › Cuentas de inversión.
- **Descripción:** La fila «Total» suma solo `account.totalValue` de cada cuenta. Las posiciones sin cuenta se cuentan («· 1 sin cuenta») pero su valor no entra. La fila aparece justamente cuando hay posiciones sin cuenta, y no cuadra con el valor del portafolio.
- **Evidencia verificable:** Tras quitar «Roth IRA» ($1,000.00 en VTI queda sin cuenta) y con «Brokerage» $9,000.00 → `tabla Cuentas › Total = 9000 posiciones sin cuenta: 1 | portafolio totalValue = 10000`.
- **Comportamiento actual:** «Total $9,000.00 · 1 sin cuenta».
- **Comportamiento esperado:** Fila «Sin cuenta $1,000.00» y Total $10,000.00 (o rotular «Total en cuentas»).
- **Causa raíz:** El total se arma en la vista solo con las filas de cuentas.
- **Impacto:** Financiero menor: una fila llamada «Total» que difiere $1,000.00 del portafolio y de Patrimonio; no cambia ningún cálculo.
- **Condiciones en las que ocurre:** Alguna posición sin cuenta de inversión.
- **Solución recomendada:** Exponer el valor sin cuenta en `buildInvestments` y mostrarlo como fila; Total = `inv.totalValue`.
- **Dependencias afectadas:** Capital (Equity), `buildInvestments`; relacionado con PF-AUDIT-016 (borrar una cuenta deja posiciones sin cuenta).
- **Riesgo de regresión:** Bajo: solo cambia la tabla.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con una posición sin cuenta, el Total de la tabla es igual a `investments.totalValue` · aparece la fila «Sin cuenta» con su valor · sin posiciones sueltas la tabla no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-patrimony-identities.js` con un caso que compare la suma de cuentas más el valor sin cuenta con `investments.totalValue`.
- **Antecedente:** —
- **Puntuación:** financiero 15 · integridad 10 · funcional 15 · frecuencia 20 · experiencia 35 → **16.5**


### PF-AUDIT-061 · Doble toque en «Agregar ingreso» o «+ Agregar a …» crea dos filas vacías
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura del camino de código, sin clics reales por falta de navegador.
- **Archivo y línea:** `src/simple/MesPlan.jsx:432`, `src/simple/MesPlan.jsx:659`, `src/simple/MesPlan.jsx:690`, `src/simple/MesPlan.jsx:713`, `src/pages/Mes.jsx:430`, `src/pages/Mes.jsx:464`, `src/pages/Mes.jsx:516`, `src/simple/Pasivos.jsx:245`, `src/pages/Deudas.jsx:508`, `src/saveQueue.js:3-15`, `src/clientStore.js:1068`
- **Página o módulo afectado:** Plan › Mes (/plan/mes) y Mes clásico; «Agregar pago suelto» en Deudas (nuevo y clásico).
- **Descripción:** Estos botones llaman `save(() => api.createTxn(…))` o `save(() => api.createPayment({}))` sin `disabled` ni `useSubmitLock`. La cola de guardado solo pone las acciones en fila: la segunda también corre. `createTxn` siempre agrega una fila nueva. Las filas quedan con monto null, así que no cambian cifras.
- **Evidencia verificable:**
  ```js
  // src/simple/MesPlan.jsx:432
  const add = (weekNum, section) => save(() => api.createTxn({ monthId: current.id, week: weekNum, section }));
  // src/saveQueue.js:10
  const result = tail.then(action);
  ```
  SemanaDia.jsx:213 sí usa `lock.run(…)`.
- **Comportamiento actual:** Dos toques rápidos crean dos movimientos vacíos en esa semana y sección (o dos pagos vacíos), que se sincronizan a la nube.
- **Comportamiento esperado:** Una sola fila por toque mientras se guarda.
- **Causa raíz:** Acciones de creación sin cerrojo de envío; la cola de guardado no evita repetir.
- **Impacto:** Filas vacías de basura y ruido en «datos incompletos»; montos sin cambio. Puede explicar las filas vacías de diciembre que registró M11.
- **Condiciones en las que ocurre:** Doble toque, o un toque repetido cuando el guardado tarda.
- **Solución recomendada:** Envolver `add` y los botones de pago suelto con `useSubmitLock` (`lock.run(() => save(…))`) y `disabled={lock.busy}`, igual en pages/Mes.jsx y pages/Deudas.jsx. Mismos textos.
- **Dependencias afectadas:** Mes (nuevo y clásico), Deudas (nuevo y clásico).
- **Riesgo de regresión:** Bajo: solo bloquea el botón mientras guarda.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Doble clic en «Agregar ingreso» suma 1 movimiento, no 2 · lo mismo en «+ Agregar a …» y «Agregar pago suelto» · el botón se ve ocupado mientras guarda.
- **Prueba para verificar la corrección:** Extender `server/verify-capture-atomicity-browser.mjs` con un `dblclick()` en «Agregar ingreso» de /plan/mes y comprobar que `txns` de esa semana y sección crece en 1.
- **Antecedente:** AUDITORIA M11 (filas vacías en datos reales); mejoras-existentes-30 n.º 10 y 12 (mismo patrón en otros botones).
- **Puntuación:** financiero 0 · integridad 25 · funcional 15 · frecuencia 25 · experiencia 30 → **16.0**


### PF-AUDIT-062 · Hoy › Cierre: el día propuesto no cambia al pasar el corte de las 5 AM
- **Categoría:** Lógica de negocio
- **Severidad:** P3
- **Estado de verificación:** Sospecha; la ruta está en el código, depende de que la pestaña Cierre siga abierta al pasar el corte (sin navegador).
- **Archivo y línea:** `src/simple/Hoy.jsx:102-104`, `src/simple/Hoy.jsx:974`, `src/simple/Hoy.jsx:998-1000`, `src/simple/cierreDia.js:24-27`
- **Página o módulo afectado:** Hoy › Cierre.
- **Descripción:** El día del cierre se calcula una sola vez al montar, con `cierreDefault`, que antes de las 5:00 AM propone el día anterior. La `key` del componente no incluye la fecha ni la hora, así que no se vuelve a montar. Si se abre a las 2:00 AM y sigue abierto a las 9:00 AM, sigue propuesto el día anterior y la nota que lo explicaba desaparece.
- **Evidencia verificable:**
  ```js
  // src/simple/cierreDia.js:25
  if (today && dayKey(now) === today && now.getHours() < CORTE_HORA) return diaAnterior(today);
  // src/simple/Hoy.jsx:974
  const [day, setDay] = useState(() => initialDay || cierreDefault(state.today));
  ```
  Abierto el 30 dic 2026 a las 2:00 AM → `day` = 29 dic; a las 9:00 AM `cierreDefault` ya da 30 dic, pero `day` sigue en 29 dic y la nota de :998 no se muestra.
- **Comportamiento actual:** «Guardar cierre» guarda el día anterior sin explicar por qué está elegido.
- **Comportamiento esperado:** Mientras la persona no elija un día a mano, seguir a `cierreDefault(state.today)`.
- **Causa raíz:** Estado derivado congelado al montar; no se distingue día elegido de día por defecto.
- **Impacto:** Integridad: un cierre en el día equivocado, que puede sobrescribir el de ayer y cambiar la racha y los patrones planeado/impulsivo.
- **Condiciones en las que ocurre:** Turno nocturno con la pestaña Cierre abierta antes y después de las 5:00 AM.
- **Solución recomendada:** Guardar `elegido` (null por defecto) y calcular `day = elegido ?? initialDay ?? cierreDefault(state.today)`, volviendo a evaluarlo con el reloj; o incluir la fecha propuesta en la `key` cuando no hay `initialDay`.
- **Dependencias afectadas:** Cierre, racha, patrones de día planeado/impulsivo; guardia de borradores al remontar.
- **Riesgo de regresión:** Bajo: un día elegido a mano no cambia.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Abierto a las 2:00 AM propone ayer · a las 9:00 AM, sin tocar, propone hoy · un día elegido a mano se mantiene.
- **Prueba para verificar la corrección:** Extender `server/verify-horario-cierre.js` con un caso que compruebe el día propuesto antes y después de las 5:00 AM sin cambiar `state.today`.
- **Antecedente:** AUDITORIA M1 (corte de las 5 AM, arreglado #159; este caso quedó fuera).
- **Puntuación:** financiero 0 · integridad 20 · funcional 25 · frecuencia 20 · experiencia 30 → **16.0**


### PF-AUDIT-063 · El aviso para «0.005» sugiere escribir «0005», es decir $5.00
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con el validador real en node.
- **Archivo y línea:** `server/fieldParsers.js:112`, `server/fieldParsers.js:114-118`
- **Página o módulo afectado:** Todo campo de monto que usa `leerMonto`/`decimalInputProblem`: Gasto rápido, Varios gastos, edición de montos.
- **Descripción:** `ambiguousDot` trata cualquier número con un grupo de 3 decimales como «punto de miles», también cuando la parte entera es 0. El aviso propone quitar el punto: para 0.005 sugiere 0005 ($5.00) y para 0.125 sugiere 0125 ($125.00).
- **Evidencia verificable:** `leerMonto("0.005")` → `{"value":null,"error":"«0.005» no queda claro. Escríbelo sin punto de miles: 0005. O usa máximo 2 decimales."}`; `leerMonto("0.125")` → «… sin punto de miles: 0125 …».
- **Comportamiento actual:** Con entero 0, el aviso propone un monto 1,000 veces mayor.
- **Comportamiento esperado:** Con entero 0, decir solo «Usa máximo 2 decimales»; la sugerencia de quitar el punto solo para casos como 1.250 o 12.500.
- **Causa raíz:** La regex `^\d{1,3}(\.\d{3})+$` no excluye los números que empiezan por `0.`.
- **Impacto:** Si la persona sigue el consejo al pie de la letra, guarda $5.00 en vez de medio centavo. Poco frecuente.
- **Condiciones en las que ocurre:** Escribir un monto con entero 0 y 3 decimales.
- **Solución recomendada:** En `decimalInputProblem`, si la parte entera es 0, devolver solo «Usa máximo 2 decimales»; mantener el aviso actual para 1.250.
- **Dependencias afectadas:** Todos los campos de monto; pruebas que fijan el texto del aviso.
- **Riesgo de regresión:** Bajo: solo cambia el texto del aviso en ese caso.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `leerMonto("0.005").error` no contiene «0005» · `leerMonto("0.125").error` no contiene «0125» · `leerMonto("1.250")` sigue sugiriendo 1250.
- **Prueba para verificar la corrección:** Extender `server/verify-regla-montos.js` con los casos «0.005», «0.125» y «1.250».
- **Antecedente:** —
- **Puntuación:** financiero 20 · integridad 10 · funcional 10 · frecuencia 10 · experiencia 30 → **15.0**


### PF-AUDIT-064 · Alerta «Gasto del mes por encima del ingreso» cuando el gasto es exactamente igual al ingreso
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (t4.mjs).
- **Archivo y línea:** `server/finance.js:1022`, `server/finance.js:1070-1074`, `server/finance.js:1325-1329`
- **Página o módulo afectado:** Hoy/Detalle (alertas)
- **Descripción:** La comparación de la alerta suma los totales en dólares con coma flotante, no en centavos. Cuando el gasto es igual al ingreso, la suma puede salir una fracción mayor y la alerta se enciende. A la vez el semáforo, que sí usa centavos, dice «Justo — entra lo mismo que sale». El detalle redondea a dólares y muestra dos cifras iguales.
- **Evidencia verificable:** Ingreso $1,500.11, fijo $1,000.00, variable $500.11 → `1000 + 500.11 = 1500.1100000000001 > 1500.11`, `count 1`, `detail 'Gastos $1,500 vs ingreso $1,500'`, `traffic 'Justo — entra lo mismo que sale'`. Código:
  ```js
  const overIncome = activeTotals.fijo + activeTotals.variable + activeTotals.deuda > income ? 1 : 0;
  ```
- **Comportamiento actual:** 1 alerta con «Gastos $1,500 vs ingreso $1,500».
- **Comportamiento esperado:** 0 alertas cuando gasto e ingreso son iguales al centavo.
- **Causa raíz:** Única comparación del bloque que no pasa por `centsOf`.
- **Impacto:** Funcional: un aviso contradictorio y el contador de alertas +1; sin efecto en saldos.
- **Condiciones en las que ocurre:** Gasto del mes exactamente igual al ingreso real, con decimales no exactos en binario. Caso raro.
- **Solución recomendada:** Comparar en centavos: `centsOf(fijo) + centsOf(variable) + centsOf(deuda) > centsOf(income)`. En el detalle, mostrar centavos cuando la diferencia es menor de $1.00.
- **Dependencias afectadas:** Alertas de Hoy y Detalle; prueba `verify-finance-centavos.js`.
- **Riesgo de regresión:** Bajo: cambio de una línea.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** (1500.11, 1000, 500.11) da `count 0` · (0.3, 0.1, 0.2) da `count 0` · (1500.11, 1000, 500.12) da `count 1` con centavos en el detalle.
- **Prueba para verificar la corrección:** Extender `server/verify-finance-centavos.js` con ingreso $1,500.11, fijo $1,000.00 y variable $500.11; esperar la alerta en 0.
- **Antecedente:** AUDITORIA B9 / TECH_DEBT TD20 (parcial: faltaban sumas sueltas)
- **Puntuación:** financiero 10 · integridad 10 · funcional 20 · frecuencia 10 · experiencia 30 → **14.0**


### PF-AUDIT-065 · Los errores de la nube llegan en inglés crudo a la tarjeta de sincronización
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con syncmsg.mjs, que importa el `syncErrorMessage` real.
- **Archivo y línea:** `src/sync/cloud.js:534-549`, `src/sync/cloud.js:548`, `src/sync/cloud.js:386`, `src/sync/cloud.js:931`, `src/sync/cloud.js:1011`, `supabase/migrations/20261228013000_panel_recurring.sql:15`
- **Página o módulo afectado:** tarjeta de sincronización (Más, aviso global), salir, entrar y Versiones guardadas.
- **Descripción:** `syncErrorMessage` traduce tablas faltantes, RLS, sesión vencida y dos guardas; todo lo demás cae en `return text`. Los `raise exception` de las migraciones (id duplicado, revisión, dueño, colección inválida, modelo de más de 4 MB) y los fallos de red al entrar, salir o restaurar se muestran tal cual. Al restaurar no se pasa por `isNetworkFailure`. Incluye el mensaje del tope de 4 MB de PF-AUDIT-066.
- **Evidencia verificable:** salida de syncmsg.mjs:
  ```
  "Failed to fetch" -> "Failed to fetch"
  "Load failed" -> "Load failed"
  "Invalid or duplicate record id: 42" -> "Invalid or duplicate record id: 42"
  "Revision must advance by exactly one" -> "Revision must advance by exactly one"
  "Panel owner mismatch" -> "Panel owner mismatch"
  "Invalid panel collection: txns" -> "Invalid panel collection: txns"
  ```
- **Comportamiento actual:** se ve texto técnico en inglés sin decir qué hacer.
- **Comportamiento esperado:** una frase en español con la acción, por ejemplo «Hay dos registros con el mismo número; abre Tus datos › Revisar», «Sin conexión; vuelve a intentar con internet» o «Tu hogar pesa X MB; la nube acepta hasta 4 MB».
- **Causa raíz:** lista de traducciones incompleta, sin prueba que recorra los `raise exception` de las migraciones; restaurar, entrar y salir no separan los fallos de red.
- **Impacto:** experiencia y diagnóstico; el mensaje de id duplicado es el que verá quien sufra el bug de duplicados de sync. No toca dinero.
- **Condiciones en las que ocurre:** cualquier rechazo de la nube no traducido, o un fallo de red al entrar, salir o restaurar.
- **Solución recomendada:** mapear por prefijo cada `raise exception` conocido (`Invalid or duplicate record id`, `Revision must advance`, `Panel owner mismatch`, `Panel owner cannot be changed`, `Invalid panel collection`, `Invalid panel model root`, `Invalid expected revision`, `Initial revision must be 1`, `Invalid restore revision`) y los `TypeError` de red; en las rutas de `:931` y `:1011` usar `isNetworkFailure` como en `:716`.
- **Dependencias afectadas:** `src/sync/cloud.js`, `src/sync/authMessages.js`; PF-AUDIT-066 (mensaje del tope de 4 MB).
- **Riesgo de regresión:** Bajo: solo textos; el estado de sync no cambia.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** ninguno de los 7 casos de syncmsg.mjs devuelve su texto de entrada · cada literal de `raise exception` de `supabase/migrations` tiene traducción · un fallo de red al restaurar muestra el mensaje de sin conexión.
- **Prueba para verificar la corrección:** extender `server/verify-rechazo-nube.js` (ya usa `syncErrorMessage`) con un caso que extraiga los literales de `raise exception` de `supabase/migrations` y exija para cada uno un texto distinto en español.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 5 · funcional 20 · frecuencia 15 · experiencia 45 → **12.0**


### PF-AUDIT-066 · Un hogar grande choca con el tope de 4 MB de la nube antes que con el del navegador, sin aviso previo
- **Categoría:** Backend y Supabase
- **Severidad:** P3
- **Estado de verificación:** Confirmado; medido con un modelo inventado de 12,000 movimientos en PostgreSQL local. El tamaño real del hogar no se pudo ver.
- **Archivo y línea:** `supabase/migrations/20261228013000_panel_recurring.sql:11-15`, `supabase/migrations/20261217190000_panel_backend_foundation.sql:10`, `supabase/migrations/20261216152457_panel_revisions.sql:6`, `supabase/migrations/20261217152423_panel_state_integrity_and_automatic_revisions.sql:8`, `src/sync/cloud.js:548`
- **Página o módulo afectado:** sincronización con la nube (`panel_commit` → `validate_model`).
- **Descripción:** `validate_model` rechaza el modelo si `octet_length(p_model::text) > 4000000`. El texto de `jsonb` lleva espacios tras `:` y `,`, así que mide unos 11 % más que el `JSON.stringify` del navegador. El cliente no mide el tamaño antes de subir y cada intento falla con el mismo error. Las revisiones guardan el modelo entero cada vez, así que el uso de la base también crece.
- **Evidencia verificable:** 12,000 movimientos → `JSON.stringify` = 2,317,911 bytes; `octet_length(m::jsonb::text)` = 2,581,926 bytes (+11 %). Con unos 18,500 movimientos (≈3.6 MB en el navegador, todavía bajo el límite de localStorage) la nube rechaza cada subida con `Invalid panel model root`.
  ```sql
  if jsonb_typeof(p_model) is distinct from 'object'
     or octet_length(p_model::text) > 4000000
  ```
- **Comportamiento actual:** la sincronización se detiene; los cambios quedan solo en el aparato y el mensaje no explica la causa (el texto está cubierto en PF-AUDIT-065).
- **Comportamiento esperado:** el cliente mide antes de subir y avisa cuando se acerca al tope; el límite documentado coincide con lo que mide el cliente.
- **Causa raíz:** el límite se mide sobre una serialización distinta a la del cliente, y el cliente no lo comprueba.
- **Impacto:** funcional: la nube deja de recibir cambios sin explicación. No hay pérdida local.
- **Condiciones en las que ocurre:** hogares con muchos años de movimientos o importes bancarios grandes; lejano con el historial de hoy.
- **Solución recomendada:** en `src/sync/cloud.js`, antes de `commitPanelModel`, si `new Blob([JSON.stringify(model)]).size * 1.15 > 4e6`, no subir y mostrar el aviso con el tamaño; no reintentar en bucle. El texto del error va en PF-AUDIT-065.
- **Dependencias afectadas:** `src/sync/cloud.js`; PF-AUDIT-065 (mensaje); PF-AUDIT-046 (tamaño del modelo y costo por guardado).
- **Riesgo de regresión:** Bajo: solo añade una comprobación antes de subir.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** un modelo de 4.2 MB deja el estado en «error» con el mensaje en español y sin reintento en bucle · un modelo de 1 MB sube igual que antes.
- **Prueba para verificar la corrección:** extender `server/verify-sync-offline.js` con un modelo de 4.2 MB: no se llama a `commitPanelModel`, estado «error», mensaje en español.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 15 · funcional 25 · frecuencia 5 · experiencia 25 → **12.0**


### PF-AUDIT-067 · El CSV exportado no lleva BOM y Excel muestra las tildes rotas
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (el efecto en Excel es su comportamiento conocido con UTF-8 sin BOM).
- **Archivo y línea:** `src/csv.js:23-29`, `src/csv.js:31-32`, `src/banco/csv.js:84`
- **Página o módulo afectado:** Mes › Exportar CSV (src/simple/MesPlan.jsx:422, src/pages/Mes.jsx:340); Balance › CSV (src/pages/Balance.jsx:138, :150).
- **Descripción:** `rowsToCsv` y `downloadCsv` escriben el texto en UTF-8 sin la marca BOM al inicio. Al abrir el archivo con doble clic, Excel lo lee con la página de códigos local y rompe «Sección», «Método», «Préstamo», «Débito». El importador del banco sí quita el BOM al leer, así que el repo ya conoce el caso.
- **Evidencia verificable:** `rowsToCsv(["Semana","Sección","Método"], [[1,"Préstamo","Débito"]])` → `"Semana,Sección,Método\n1,Préstamo,Débito\n"`, primer carácter ≠ U+FEFF (`BOM? false`). Leído como Latin-1: `Semana,SecciÃ³n,MÃ©todo` / `1,PrÃ©stamo,DÃ©bito`.
- **Comportamiento actual:** Encabezados y nombres con tilde o ñ salen ilegibles en Excel; Sheets y Numbers los leen bien.
- **Comportamiento esperado:** El archivo empieza con `\uFEFF` y Excel muestra «Sección».
- **Causa raíz:** Falta anteponer el BOM UTF-8 en la exportación; el `charset` del tipo MIME se pierde al guardar el archivo.
- **Impacto:** Solo presentación del archivo exportado; ninguna cifra del panel cambia.
- **Condiciones en las que ocurre:** Abrir con Excel (Windows o Mac) cualquier CSV exportado que tenga tildes o ñ.
- **Solución recomendada:** En `downloadCsv` crear el Blob con `["\uFEFF", csvText]` (o que `rowsToCsv` lo anteponga) y ajustar las pruebas que comparan el texto exacto.
- **Dependencias afectadas:** `server/verify-csv.js` (compara textos exactos de `rowsToCsv`); misma función que PF-AUDIT-045.
- **Riesgo de regresión:** Bajo: si el BOM va en `downloadCsv`, `rowsToCsv` y sus pruebas no cambian.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** El archivo descargado empieza por U+FEFF · Excel muestra «Sección» y «Préstamo» · reimportar el CSV sigue funcionando (el importador ya quita el BOM).
- **Prueba para verificar la corrección:** Extender `server/verify-csv.js` con un caso que capture el Blob de `downloadCsv` y compruebe que su primer carácter es U+FEFF.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 5 · funcional 20 · frecuencia 20 · experiencia 35 → **11.8**


### PF-AUDIT-068 · El chequeo de tipos no mira los 139 archivos .jsx ni los nulos
- **Categoría:** Arquitectura y deuda técnica
- **Severidad:** P3
- **Estado de verificación:** Confirmado; configuración leída y `tsc`/`eslint` corridos por el trabajador sobre la misma base (148 y 84 errores).
- **Archivo y línea:** `tsconfig.check.json:3-14`, `tsconfig.check.json:14`, `server/calidad.js:37-38`, `server/calidad.js:53-56`, `server/calidad.js:62-72`
- **Página o módulo afectado:** `npm run typecheck` y `npm run lint` (nivel 5 de calidad); componentes que arman montos (`TxnEdit.jsx`, `GastoRapido.jsx`, `MesPlan.jsx`).
- **Descripción:** `tsconfig.check.json` incluye solo `src/**/*.js` y `server/*.js`, sin `strict` ni `strictNullChecks`. Quedan fuera los 139 `.jsx` y todo `.mjs`. `calidad.js` compara por cuenta de «archivo|regla», así que quitar un error y meter otro de la misma regla en el mismo archivo pasa.
- **Evidencia verificable:**
  ```json
  "include": ["src/**/*.js", "server/*.js"],
  "exclude": ["server/verify-*", "node_modules", "dist"]
  ```
  `find src -name "*.jsx" | wc -l` → 139. Línea base: 148 errores de tsc (TS2339 73, TS2353 15, TS2345 15, TS2554 11…) y 84 de ESLint (no-unused-vars 41, no-useless-assignment 19, no-empty 12, react-hooks/exhaustive-deps 6…).
- **Comportamiento actual:** el «nivel 5» no puede atrapar un acceso a `undefined` en código de dinero ni un tipo malo en los formularios que guardan montos.
- **Comportamiento esperado:** `.jsx` y `.mjs` dentro del chequeo y `strictNullChecks` al menos en `server/finance*.js`, `src/clientStore.js` y `src/sync/`; comparación que no deje cambiar un error por otro.
- **Causa raíz:** alcance y modo no estricto elegidos para tener una línea base pequeña.
- **Impacto:** técnico (prevención); no hay fallo visible hoy.
- **Condiciones en las que ocurre:** cada PR que toque componentes o código con posibles nulos.
- **Solución recomendada:** añadir `src/**/*.jsx` (con `"jsx": "react-jsx"`) y `server/*.mjs` al `include`; activar `strictNullChecks` primero en los módulos de dinero con `@ts-expect-error` para la base vieja; arreglar los 11 TS2554 de JSDoc; comparar por mensaje normalizado además de la cuenta.
- **Dependencias afectadas:** `tsconfig.check.json`, `server/calidad.js`, `server/typecheck.js`; PF-AUDIT-078 (TD11).
- **Riesgo de regresión:** Bajo: no cambia el código de la app; sube la línea base y `calidad.js` ya tolera lo viejo.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** `npm run typecheck` reporta archivos `.jsx` · un `txn.amount.toFixed()` sobre un `amount` posiblemente null en `finance.js` sale como error nuevo · cambiar un error por otro de la misma regla en un archivo hace fallar `calidad.js`.
- **Prueba para verificar la corrección:** extender `server/verify-calidad.js` con un caso de `comparar()` donde un archivo cambia un error por otro distinto de la misma regla y debe salir como nuevo.
- **Antecedente:** TD11
- **Puntuación:** financiero 15 · integridad 10 · funcional 10 · frecuencia 15 · experiencia 0 → **11.2**


### PF-AUDIT-069 · `ritmo-push` lee el rol del JWT sin verificar la firma y no reconoce las claves `sb_secret_…`
- **Categoría:** Seguridad y privacidad
- **Severidad:** P3
- **Estado de verificación:** Sospecha; lectura de código y réplica de `llamante()` en Node. Falta ver cómo está desplegada la función (`verify_jwt`) y qué clave guarda el cron.
- **Archivo y línea:** `supabase/functions/ritmo-push/index.ts:80-91`, `supabase/functions/ritmo-push/index.ts:202`, `supabase/functions/ritmo-push/index.ts:285-286`, `docs/notificaciones-ritmo.md:104-105`, `docs/notificaciones-ritmo.md:136-137`
- **Página o módulo afectado:** Edge Function `ritmo-push` (modos `reloj`, `cruces`, `prueba`); cron `pg_net` de avisos.
- **Descripción:** `llamante()` decodifica el payload del token con `atob` sin comprobar la firma y confía en que la plataforma ya lo verificó. No hay `supabase/config.toml` con `verify_jwt` en el repo. Si el cron guarda una clave nueva `sb_secret_…` (no es JWT), el rol sale `null` y `reloj` responde 403; si la función se despliega sin «Verify JWT», un token sin firmar con `role: service_role` pasa.
- **Evidencia verificable:** réplica de la función: `llamante("Bearer sb_secret_AbCd…")` → `{sub:null, role:null}`; `llamante("Bearer x.<base64 {"role":"service_role"}>.sig")` → `{role:"service_role"}`.
  ```ts
  /** Quién llama, según el JWT ya verificado por la plataforma. */
  const payload = JSON.parse(atob(token.split(".")[1]…));
  const esServicio = quien.role === "service_role";
  if (!esServicio) return responderJson({ error: "no-autorizado" }, 403);
  ```
- **Comportamiento actual:** según el despliegue, o los avisos programados (mañana, deuda a 3 días, cierre) no llegan nunca sin ningún aviso, o cualquiera puede disparar `reloj`/`prueba` para cualquier `user_id`.
- **Comportamiento esperado:** la función verifica la identidad ella misma: `auth.getUser(token)` para usuarios y un secreto propio del cron en una cabecera, comparado en tiempo constante.
- **Causa raíz:** autorización delegada a un ajuste de plataforma no versionado y a un formato de clave que está cambiando.
- **Impacto:** funcional (avisos que no llegan) o, en el peor despliegue, avisos enviados a cuentas ajenas. No lee datos ajenos hacia quien llama.
- **Condiciones en las que ocurre:** el cron usa una clave `sb_secret_…`, o la función se despliega con «Verify JWT» apagado.
- **Solución recomendada:** validar dentro de la función: usuarios con `createClient(url, anon, {global:{headers:{Authorization}}}).auth.getUser()`; cron con cabecera `x-ritmo-cron` comparada contra `Deno.env.get("RITMO_CRON_SECRET")`; versionar `supabase/config.toml` con `verify_jwt = true`; actualizar `docs/notificaciones-ritmo.md` con la clave que hay que guardar.
- **Dependencias afectadas:** `ritmo-push/index.ts`, el job de `pg_cron`/Vault, `docs/notificaciones-ritmo.md`; relacionado PF-AUDIT-079.
- **Riesgo de regresión:** Medio: hay que volver a desplegar la función y actualizar el cron a la vez, o los avisos se cortan.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** token sin firmar con `role: service_role` → 403 · cabecera de cron correcta → 200 · `sb_secret_…` sin cabecera → 403 con motivo explícito.
- **Prueba para verificar la corrección:** extender `server/verify-ritmo-push-funcion.js` con los tres casos de arriba.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 5 · funcional 30 · frecuencia 15 · experiencia 15 → **11.0**


### PF-AUDIT-070 · Letra de 10 a 11 px y botones de 40 px en el teléfono
- **Categoría:** Responsive y móvil
- **Severidad:** P3
- **Estado de verificación:** Confirmado en el CSS; tamaño real en pantalla sin medir (sin navegador).
- **Archivo y línea:** `src/simple/daily-notices.css:132`, `src/simple/daily-notices.css:149`, `src/simple/simple.css:1834-1835`, `src/master/master.css:116`, `src/master/master.css:182`, `src/master/master.css:298`, `src/master/patrimonial.css:23`, `src/master/patrimonial.css:25`
- **Página o módulo afectado:** Barra de arriba con vidrio (etiqueta «Vista» del selector de densidad); Hoy › Retos; menú lateral del diseño clásico.
- **Descripción:** La etiqueta «Vista» usa `font-size:.64rem` (unos 10 px), también en la regla para vidrio en pantallas estrechas. Los botones del formulario de Retos tienen `min-height:40px` sin regla móvil que lo suba. El menú clásico usa .62 a .69 rem (10 a 11 px). El resto del diseño nuevo ya usa 44 px (daily-notices.css:10, presupuesto.css:186).
- **Evidencia verificable:**
  ```css
  /* src/simple/daily-notices.css:149 */
  … .s-v3-density span::before{content:"Vista";font-size:.64rem;line-height:1.1}
  /* src/simple/simple.css:1834-1835 */
  .s-reto-form .s-seg button { min-height: 40px; }
  .s-reto-dejar { min-height: 40px; }
  ```
- **Comportamiento actual:** Texto por debajo de 12 px y zonas de toque por debajo de 44 px.
- **Comportamiento esperado:** Texto de 12 px o más y zonas de toque de 44 px o más.
- **Causa raíz:** Reglas de compactación puntuales añadidas al final de los CSS.
- **Impacto:** Legibilidad y toque en el teléfono; menor. Sin efecto en datos.
- **Condiciones en las que ocurre:** iPhone de 390 px con vidrio activo, o en la pantalla Retos.
- **Solución recomendada:** «Vista» a .75rem o más (o solo el icono con el `aria-label` que ya tiene); Retos a `min-height:44px`; el menú clásico a .75rem o más.
- **Dependencias afectadas:** Barra de arriba del diseño nuevo, Retos, menú clásico; prueba de móvil con umbrales de 11 px y 32 px (más laxos que 12/44).
- **Riesgo de regresión:** Bajo: cambios de tamaño puntuales; vigilar que «Vista» quepa en 44 px de ancho.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Ningún texto visible en /hoy (con vidrio) ni en /hoy/retos por debajo de 12 px · botones de Retos de 44 px de alto · la barra de arriba no se desborda a 390 px.
- **Prueba para verificar la corrección:** Extender `server/verify-mobile-audit-browser.mjs`: subir los umbrales de la línea 81 (11 px) y 87 (32 px) a 12 px y 44 px, y añadir /hoy/retos y /hoy con vidrio.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 5 · frecuencia 50 · experiencia 25 → **11.0**


### PF-AUDIT-071 · Los dos almacenes ya divergen: el servidor local crea movimientos sin `creationId`
- **Categoría:** Arquitectura y deuda técnica
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con creation.mjs (servidor real sobre SQLite temporal y `clientApi` real, mismo cuerpo).
- **Archivo y línea:** `server/index.js:1054-1091`, `server/index.js:1063`, `server/index.js:252-254`, `src/clientStore.js:1068-1080`, `server/verify-suites-registradas.js:31`, `server/verify-http-year-parity.js`
- **Página o módulo afectado:** versión local (Node + SQLite) y la importación de su JSON en Pages; protección de duplicados por identidad de operación.
- **Descripción:** `POST /api/txns` inserta sin la columna `creation_id`; el almacén del navegador asigna `creationId: newCreationId()` a cada movimiento nuevo. Un hogar creado en la versión local llega a Pages con todos sus movimientos «legacy», sin la protección de duplicados por identidad. La suite de paridad está en `EXCEPCIONES` como «QA opt-in» y no compara identidades.
- **Evidencia verificable:** salida de creation.mjs:
  ```
  server POST 200
  server txn creationId: undefined
  client txn creationId: af32b1ca4ded35f1f2178c7344b57257
  ```
  `QA_HTTP_PARITY_PORT=8811 node server/verify-http-year-parity.js` pasa (437 acciones), pero solo compara saldos, libro y deudas.
- **Comportamiento actual:** la misma acción produce filas distintas según el almacén.
- **Comportamiento esperado:** ambos almacenes asignan la misma identidad, o la construcción de filas nuevas vive en un solo módulo.
- **Causa raíz:** TD8: reglas de escritura repetidas a mano en `server/index.js` (1,607 líneas) y `src/clientStore.js` (1,468).
- **Impacto:** integridad: bajo hoy (la versión local casi no se usa); crece con cada regla nueva escrita en un solo lado.
- **Condiciones en las que ocurre:** usar la versión local y luego importar ese hogar en Pages.
- **Solución recomendada:** extraer la construcción de movimientos, cuentas, deudas y transferencias nuevas a un módulo puro compartido (como `newTxnPlacement`/`txnWriteRules`) que incluya `creationId`; correr la paridad en `npm test` con `QA_HTTP_YEARS=1` y comparar también `creationId != null`.
- **Dependencias afectadas:** `server/index.js`, `src/clientStore.js`, `src/clientEntityApi.js`, `server/verify-http-year-parity.js`, `server/verify-suites-registradas.js`; PF-AUDIT-078 (cifras de TD8).
- **Riesgo de regresión:** Medio: toca la escritura de la versión local y su esquema SQLite.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** creation.mjs imprime un `creationId` de 32 hex también para el servidor · la paridad corre en CI · la paridad falla si un lado deja `creationId` vacío.
- **Prueba para verificar la corrección:** extender `server/verify-http-year-parity.js` para comparar `creationId != null` en ambos lados, y sacarla de `EXCEPCIONES` con un modo corto en `npm test`.
- **Antecedente:** TD8 (y TD12)
- **Puntuación:** financiero 5 · integridad 25 · funcional 10 · frecuencia 5 · experiencia 0 → **10.5**


### PF-AUDIT-072 · Tres campos de dinero abren el teclado equivocado en el iPhone
- **Categoría:** Responsive y móvil
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código con un script que lista los campos de dinero sin `inputMode`, falta iPhone para ver el teclado.
- **Archivo y línea:** `src/Weekly.jsx:26`, `src/pages/Paycheck.jsx:55`, `src/SinglePart.jsx:77`, `src/simple/Cheque.jsx:176-177`, `src/simple/Cheque.jsx:247`
- **Página o módulo afectado:** Cheque › «Simular una compra» (diseño nuevo, Cheque.jsx:247 monta `Purchase`); Plan semanal clásico; «Saldo asignado ($)» en Próximos y el calendario de pagos.
- **Descripción:** Estos tres `<input type="number">` no llevan `inputMode="decimal"`. En iOS eso abre el teclado completo en modo números y símbolos, no el teclado decimal. El formulario del mismo Cheque sí lo lleva (Cheque.jsx:176-177), y el resto de campos de dinero del repo también.
- **Evidencia verificable:**
  ```jsx
  // src/Weekly.jsx:26
  <input className="edit" type="number" min=".01" step=".01" value={price} …/>
  // src/simple/Cheque.jsx:176-177
  type={key === "payday" ? "date" : "number"}
  inputMode={key === "payday" ? undefined : "decimal"}
  ```
- **Comportamiento actual:** Teclado de números y símbolos en esos tres campos.
- **Comportamiento esperado:** Teclado decimal, igual que en el resto de la app.
- **Causa raíz:** Campos escritos antes de la regla de `inputMode`; no hay un componente único de campo de dinero.
- **Impacto:** Fricción al escribir montos en el teléfono; no cambia cifras.
- **Condiciones en las que ocurre:** iPhone o Android, al escribir en esos tres campos.
- **Solución recomendada:** Añadir `inputMode="decimal"` a los tres.
- **Dependencias afectadas:** Cheque (simulador), Plan semanal clásico, Próximos y DueCalendar (SinglePart).
- **Riesgo de regresión:** Bajo: solo cambia el teclado.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Los tres campos llevan `inputMode="decimal"` · en iPhone abren el teclado decimal · ningún `<input type="number">` con `step` 0.01 queda sin `inputMode`.
- **Prueba para verificar la corrección:** Extender `server/verify-mobile-critical-controls-browser.mjs` con un caso que recorra los `input[type=number]` visibles en /plan/cheque y exija `inputmode="decimal"`.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 10 · frecuencia 30 · experiencia 35 → **10.0**


### PF-AUDIT-073 · Al salir de la cuenta el aparato sigue recibiendo los avisos push de esa cuenta
- **Categoría:** Seguridad y privacidad
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido en PostgreSQL local con las políticas reales y dos usuarios inventados; el envío push no se probó en un aparato.
- **Archivo y línea:** `src/sync/cloud.js:365-405`, `src/sync/cloud.js:393`, `src/pushClient.js:176-197`, `src/pushClient.js:202-208`, `supabase/migrations/20261220033000_ritmo_snapshot_push.sql:41`, `supabase/migrations/20261220033000_ritmo_snapshot_push.sql:58-68`
- **Página o módulo afectado:** Más › Salir; Ajustes › Avisos (alta de notificaciones); Edge Function `ritmo-push` (modo `reloj`).
- **Descripción:** `signOut` solo hace `auth.signOut({scope:"local"})`; no llama a `desactivarNotificaciones` ni borra la fila de `push_subscriptions`. El cron sigue mandando a ese navegador los avisos de la cuenta anterior, con montos y nombres de deudas. Como `endpoint` es único en toda la tabla y RLS oculta las filas ajenas, otra cuenta en el mismo navegador no puede activar avisos.
- **Evidencia verificable:** como usuario A: `insert into push_subscriptions(user_id,endpoint,…) values (A,'https://fcm.googleapis.com/fcm/send/E1',…)` → `INSERT 0 1`. Como usuario B: `select count(*) … where endpoint='…E1'` → `0`; `insert … values (B,'…E1',…) on conflict (endpoint) do update …` → `ERROR: new row violates row-level security policy (USING expression) for table "push_subscriptions"`.
- **Comportamiento actual:** tras «Salir», la pantalla de bloqueo de ese aparato sigue mostrando avisos como «<deuda> vence en 3 días… Mínimo $50.00»; la segunda cuenta ve «base-sin-respuesta» al activar avisos.
- **Comportamiento esperado:** al salir se borra la suscripción de ese endpoint y se hace `unsubscribe()`; el alta de otra cuenta funciona.
- **Causa raíz:** el ciclo de vida de la suscripción push no está ligado a la sesión; unicidad global del endpoint más RLS por dueño.
- **Impacto:** privacidad (cifras de una cuenta visibles en un aparato ajeno) y función (la segunda cuenta no recibe avisos). Sin efecto en datos guardados.
- **Condiciones en las que ocurre:** «Salir» en un aparato prestado o compartido, o dos cuentas en el mismo navegador. Con un solo usuario en sus propios aparatos casi no pasa.
- **Solución recomendada:** en `signOut`, antes de `auth.signOut`, `await desactivarNotificaciones(supabase).catch(() => {})`; en `activarNotificaciones`, si el upsert devuelve 42501, hacer `unsubscribe()` y suscribir de nuevo para obtener un endpoint nuevo.
- **Dependencias afectadas:** `src/sync/cloud.js` (salir), `src/pushClient.js`, tarjeta de Avisos; relacionado con PF-AUDIT-079 y PF-AUDIT-069 (misma función push).
- **Riesgo de regresión:** Bajo: añade una baja antes de salir; si falla se ignora.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** tras `signOut` se pidió `delete … eq("endpoint", …)` y `unsubscribe()` · una segunda cuenta en el mismo navegador activa avisos con `ok: true` · salir sin conexión no se bloquea.
- **Prueba para verificar la corrección:** extender `server/verify-avisos-reglas.js` (ya usa `activarNotificaciones`/`desactivarNotificaciones`) con un Supabase falso: activar como A, salir, comprobar la baja; activar como B termina en ok.
- **Antecedente:** — (relacionado: M17, lo que queda en el aparato al salir)
- **Puntuación:** financiero 0 · integridad 5 · funcional 20 · frecuencia 5 · experiencia 20 → **8.0**


### PF-AUDIT-074 · La redacción de fallos deja pasar montos enteros, nombres y tokens no JWT; en `pila` el mensaje va sin tapar
- **Categoría:** Seguridad y privacidad
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido importando el módulo real con textos inventados. Queda en la tabla del propio dueño con RLS; incumple lo que promete SECURITY.md.
- **Archivo y línea:** `src/registroErrores.js:20-27`, `src/registroErrores.js:63-65`, `SECURITY.md:16`, `server/verify-registro-errores.js:17-22`
- **Página o módulo afectado:** Registro de fallos (`panel_errors`) y logs del proveedor.
- **Descripción:** `limpiar` solo tapa montos con `$`, con coma de miles o con 1-2 decimales, correos y JWT. Montos enteros, nombres de cuentas, hex largos, `refresh_token` y fragmentos `#access_token=` pasan sin cambio. El reemplazo de números de 3+ cifras se aplica a `mensaje` pero no a `pila`, y la primera línea de la pila repite el mensaje.
- **Evidencia verificable:** `"No alcanza: saldo 3400 y pago 1250"` → sin cambios; `"pago de 45 a Chase Sapphire"` → sin cambios; token de 64 hex → sin cambios; URL con `#access_token=abc.def&refresh_token=xyz` → sin cambios. Con un `Error` real en V8: `mensaje: No alcanza: saldo [n] y pago [n] a Chase Sapphire` pero `pila: Error: No alcanza: saldo 3400 y pago 1250 a Chase Sapphire`.
- **Comportamiento actual:** Montos y nombres de cuentas o deudas quedan en `panel_errors.pila` y en logs de PostgREST.
- **Comportamiento esperado:** La pila con la misma limpieza que el mensaje (o sin la línea del mensaje), y patrones para enteros de 3+ cifras fuera de `archivo:línea:columna`, hex/base64 largos y `#…token=`.
- **Causa raíz:** Lista de patrones incompleta y dos limpiezas distintas para mensaje y pila.
- **Impacto:** Privacidad: datos financieros propios en una tabla y en logs; RLS limita la lectura al dueño, así que no hay fuga a terceros.
- **Condiciones en las que ocurre:** Cualquier excepción cuyo texto incluya cifras o nombres.
- **Solución recomendada:** En `anotarError`, quitar la primera línea de `error.stack` y aplicar a `pila` el mismo reemplazo de números que a `mensaje`, sin tocar `archivo:línea:columna`. Ampliar `limpiar` con hex de 32+ caracteres y `[#&](access|refresh)_token=…`. Opción más segura: subir solo el nombre del error y las posiciones de la pila.
- **Dependencias afectadas:** `src/registroErrores.js`, `server/verify-registro-errores.js`, `SECURITY.md`; relacionado con PF-AUDIT-049.
- **Riesgo de regresión:** Bajo: un patrón demasiado amplio podría tapar nombres de archivo; la prueba de `at f (index-AbC.js:12:3450)` lo vigila.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Los casos de arriba salen tapados en mensaje y en pila · `at f (index-AbC.js:12:3450)` sigue intacto · SECURITY.md describe lo que de verdad se tapa
- **Prueba para verificar la corrección:** Ampliar `server/verify-registro-errores.js` con los textos de arriba y un `Error` real comprobando `pila`.
- **Antecedente:** AUDITORIA.md M19 (registro de fallos, #246).
- **Puntuación:** financiero 0 · integridad 5 · funcional 5 · frecuencia 30 · experiencia 10 → **7.8**

### PF-AUDIT-075 · Centro de avisos muestra la hora de regreso en formato de 24 horas
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido en node con el mismo formateador del código.
- **Archivo y línea:** `src/pages/CentroAvisos.jsx:30-35`, `src/pages/CentroAvisos.jsx:54`, `src/pages/CentroAvisos.jsx:128`, `src/format.js:64`
- **Página o módulo afectado:** Avisos (/avisos, /herramientas/avisos): línea «Oculto · Hasta …» y «Próximo regreso».
- **Descripción:** `untilLabel` arma la hora con `Intl.DateTimeFormat("es", {hour:"numeric", minute:"2-digit"})` sin `hour12` ni el helper `amPm`. La regla del proyecto es mostrar horas en AM/PM, y el resto de la app ya usa `amPm()` (por ejemplo CloudVersions.jsx:9 y UpdateCheck.jsx:33).
- **Evidencia verificable:** Aviso oculto hasta el 30 dic 2026 a las 9:05 PM → el formateador actual da `30 dic, 21:05`. Con `hour12:true` y `amPm()` da `30 dic, 9:05 PM`.
- **Comportamiento actual:** «Hasta 30 dic, 21:05».
- **Comportamiento esperado:** «Hasta 30 dic, 9:05 PM».
- **Causa raíz:** Formateador local sin la opción de 12 h ni `amPm`.
- **Impacto:** Inconsistencia visible; no afecta datos ni cifras.
- **Condiciones en las que ocurre:** Cualquier aviso ocultado por un tiempo.
- **Solución recomendada:** `amPm(new Intl.DateTimeFormat("es",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).format(until))`.
- **Dependencias afectadas:** Solo la página Avisos.
- **Riesgo de regresión:** Bajo: cambia solo el texto mostrado.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Un aviso oculto hasta las 9:05 PM muestra «9:05 PM» · el texto no contiene «21:» · «Próximo regreso» usa el mismo formato.
- **Prueba para verificar la corrección:** Extender `server/verify-avisos-reglas.js` con un caso que formatee `hiddenUntil` a las 9:05 PM local y exija «9:05 PM» (exportando `untilLabel` o moviéndolo a un módulo sin JSX).
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 5 · frecuencia 20 · experiencia 30 → **7.0**


### PF-AUDIT-076 · «Registrar varios gastos» declara una tabla sin celdas para el lector de pantalla
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura del marcado y de la especificación ARIA, sin correr axe por falta de navegador.
- **Archivo y línea:** `src/simple/Organizar.jsx:244-251`, `src/simple/Organizar.jsx:254-279`, `src/simple/simple.css:476-481`, `src/simple/presupuesto.css:180-186`, `server/verify-accessibility-browser.mjs:35`
- **Página o módulo afectado:** Plan › Varios gastos (/plan, pestaña por defecto de Organizar).
- **Descripción:** La lista declara `role="table"` y cada fila `role="row"`, pero los `<input>`, `<select>` y el botón son hijos directos de la fila, sin `role="cell"`. ARIA exige que un `row` contenga celdas; la cabecera sí usa `columnheader`. La tabla del Mes sí marca cada hijo con `role="cell"` (MesPlan.jsx:738-740).
- **Evidencia verificable:**
  ```jsx
  // src/simple/Organizar.jsx:254-257
  <div className="s-tr" role="row" key={row.key}>
    <input disabled={busy} aria-label={`Concepto, fila ${index + 1}`} …/>
    <input disabled={busy} aria-label={`Monto, fila ${index + 1}`} inputMode="decimal" …/>
    <select disabled={busy} aria-label={`Categoría, fila ${index + 1}`} …>
  ```
- **Comportamiento actual:** VoiceOver anuncia una tabla con la estructura rota; axe lo marca como `aria-required-children`.
- **Comportamiento esperado:** Una tabla válida (cada control dentro de un `role="cell"`) o sin roles de tabla; las etiquetas «Monto, fila N» ya bastan.
- **Causa raíz:** Se pusieron roles de tabla a una rejilla CSS de formularios sin envolver las celdas.
- **Impacto:** Accesibilidad con lector de pantalla en la captura en lote; sin efecto en datos.
- **Condiciones en las que ocurre:** Siempre que se abre el formulario con un lector de pantalla.
- **Solución recomendada:** Quitar `role="table"`/`role="row"` y la cabecera de roles, o envolver cada control en `<span role="cell">` y ajustar los selectores `.s-tr > :nth-child(n)` y `.s-tr > input`.
- **Dependencias afectadas:** CSS por posición de hijos en simple.css y presupuesto.css (diseño en el teléfono).
- **Riesgo de regresión:** Medio si se envuelven celdas (el diseño móvil depende de `:nth-child`); Bajo si solo se quitan los roles.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** axe sin `aria-required-children` en /plan · el árbol de accesibilidad muestra cada control con su etiqueta · el diseño a 390 px no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-accessibility-browser.mjs`: añadir /plan a la lista de rutas de la línea 35 y un chequeo de que todo `role=row` solo tiene hijos `cell`, `gridcell`, `columnheader` o `rowheader`.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 10 · frecuencia 20 · experiencia 20 → **7.0**


### PF-AUDIT-077 · Prueba que no puede fallar: «client requires replace» lanza y atrapa su propio error
- **Categoría:** Testing y manejo de errores
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código (ESLint lo marca con `no-constant-condition`).
- **Archivo y línea:** `server/verify-import-client.js:124-131`, `src/clientStore.js:685`, `server/verify-import-atomicity.js:65`, `server/verify-check.js:8-11`
- **Página o módulo afectado:** suite `verify-import-client` (Importar JSON › «Reemplazar todo»).
- **Descripción:** el caso imita la regla en vez de llamar al almacén: lanza un error con «Reemplazar» y luego comprueba que lo atrapó. Borrar la guardia real de `clientStore.js:685` deja la prueba en verde. La regla sí la cubre `verify-import-atomicity.js:65`, así que hoy no hay hueco funcional. Aparte, `makeCheck` acepta diferencias menores a 1e-6, así que `0.1+0.7` pasa como `0.8`.
- **Evidencia verificable:**
  ```js
  try {
    // Mimic clientApi.importModel without replace
    if (!false) throw new Error("Marca «Reemplazar todo» para restaurar el JSON");
  } catch (error) { blocked = error.message.includes("Reemplazar"); }
  check("client requires replace", blocked, true);
  ```
- **Comportamiento actual:** siempre imprime `ok  client requires replace`.
- **Comportamiento esperado:** la prueba llama `clientApi.importModel(model)` sin `replace` y espera el rechazo.
- **Causa raíz:** se copió el comportamiento en lugar de invocarlo.
- **Impacto:** técnico: confianza falsa; bajo.
- **Condiciones en las que ocurre:** siempre; además esta suite solo corre desde `package.json` (PF-AUDIT-035).
- **Solución recomendada:** reemplazar el bloque por `assert.throws(() => clientApi.importModel(model), /Reemplazar todo/)` con localStorage simulado, como en `verify-import-atomicity.js`; en montos que ya vienen en centavos, comparar con tolerancia 0.
- **Dependencias afectadas:** `server/verify-import-client.js`; PF-AUDIT-035 (registrar la suite en `run-verify.js`).
- **Riesgo de regresión:** Bajo: solo prueba.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** quitar temporalmente `src/clientStore.js:685` pone la suite en rojo · con la guardia la suite pasa.
- **Prueba para verificar la corrección:** corregir el caso en `server/verify-import-client.js` para que llame a `clientApi.importModel` sin `replace`.
- **Antecedente:** — (la nota de tolerancia toca TD20 / B9)
- **Puntuación:** financiero 5 · integridad 10 · funcional 5 · frecuencia 10 · experiencia 0 → **6.5**


### PF-AUDIT-078 · Documentación desactualizada: cifras viejas, deuda ya pagada, migraciones sin registrar y botones que no existen
- **Categoría:** Arquitectura y deuda técnica
- **Severidad:** P3
- **Estado de verificación:** Confirmado; comparando cada documento con `wc -l`, `ls supabase/migrations`, `run-verify.js` y `grep` en `src`.
- **Archivo y línea:** `TECH_DEBT.md:22`, `TECH_DEBT.md:24`, `TECH_DEBT.md:25`, `ARCHITECTURE.md:54-60`, `DATABASE.md:3`, `TESTING.md:12`, `TESTING.md:19`, `AUDITORIA.md:109`, `supabase/README.md:5-19`, `docs/RESTAURAR.md:3`, `docs/RESTAURAR.md:34`, `src/TusDatos.jsx:240`, `src/simple/Hoy.jsx:762`
- **Página o módulo afectado:** documentos base que AGENTS.md manda leer; guía de emergencia «Cómo restaurar el panel».
- **Descripción:** varios documentos dan cifras y estados viejos. TD11 dice «Sin linter, formateador ni tipos» aunque ESLint y TypeScript corren en `server/calidad.js`. `supabase/README.md` no registra las 4 últimas migraciones, y `syncErrorMessage` manda justo ahí cuando falta una tabla. `docs/RESTAURAR.md` dice «tres copias» y lista cuatro, y cita un botón «Descargar respaldo JSON» que no existe.
- **Evidencia verificable:**
  ```
  index.js 1607 (TD8 dice 1241, ARCHITECTURE 1.308) · clientStore.js 1468 (1443 / 1.160)
  finance.js 1329 (1422 / 1.159) · styles.css 4008 (TD10: 3907) · simple.css 2778 (2246)
  supabase/migrations: 17 (DATABASE.md:3 y TESTING.md:19: 13; supabase/README: 13 filas)
  run-verify.js: 210 suites (TESTING.md:12: 154)
  grep -rn "Descargar respaldo JSON" src → nada; botón real: «Descargar JSON» (TusDatos.jsx:240)
  ```
  Faltan en `supabase/README.md`: 20261228013000, 20261229085000, 20261229090000, 20261229173607.
- **Comportamiento actual:** agentes y la persona priorizan deuda con datos falsos; la guía de emergencia manda a buscar un texto que no está en pantalla.
- **Comportamiento esperado:** cifras del commit en que se editan, TD11 movida a arreglada (o reescrita como «tipos sin modo estricto», ver PF-AUDIT-068), las 17 migraciones en la tabla y los nombres exactos de los botones.
- **Causa raíz:** cifras y etiquetas escritas a mano, sin prueba que las compare con el repo.
- **Impacto:** técnico: diagnóstico más lento ante un rechazo de la nube; confusión en el peor momento. Sin efecto en datos.
- **Condiciones en las que ocurre:** siempre que alguien lee esos documentos.
- **Solución recomendada:** un solo PR de docs: actualizar las cifras (o cambiarlas por «ver `wc -l`»), TD11, las 4 filas de `supabase/README.md` con su estado real, y en RESTAURAR.md «Hay cuatro formas…» y «Ajustes › Datos y respaldo › «Descargar JSON»».
- **Dependencias afectadas:** solo documentos; PF-AUDIT-068 (redacción de TD11), PF-AUDIT-071 (cifras de TD8).
- **Riesgo de regresión:** Bajo: solo texto.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** las cifras de los cuatro documentos coinciden con `wc -l`/`ls` del commit · cada archivo de `supabase/migrations` aparece en `supabase/README.md` · cada etiqueta entre comillas de RESTAURAR.md aparece en `src`.
- **Prueba para verificar la corrección:** extender `server/verify-suites-registradas.js` con dos casos: cada archivo de `supabase/migrations` aparece en la tabla de `supabase/README.md`, y el número de migraciones de `DATABASE.md` coincide con el directorio.
- **Antecedente:** TD24 / B18 (documentos base), TD8, TD10, TD11
- **Puntuación:** financiero 0 · integridad 0 · funcional 10 · frecuencia 20 · experiencia 10 → **6.0**


### PF-AUDIT-079 · Con el registro abierto, cualquier cuenta puede usar `ritmo-push` para hacer POST a cualquier URL y llenar `ritmo_snapshot`
- **Categoría:** Seguridad y privacidad
- **Severidad:** P3
- **Estado de verificación:** Confirmado en código y esquema; no se probó contra el proyecto real. Depende de A13 (registro abierto).
- **Archivo y línea:** `supabase/functions/ritmo-push/index.ts:218-252`, `supabase/functions/ritmo-push/index.ts:285-290`, `supabase/migrations/20261220033000_ritmo_snapshot_push.sql:15`, `supabase/migrations/20261220033000_ritmo_snapshot_push.sql:41`, `SECURITY.md:27`
- **Página o módulo afectado:** Edge Function `ritmo-push` (modos `prueba` y `reloj`); tablas `push_subscriptions` y `ritmo_snapshot`.
- **Descripción:** `push_subscriptions.endpoint` es `text not null unique` sin chequeo de host, y el modo `prueba` manda a todos los endpoints del usuario sin anti-spam. `web-push` hace POST a esa URL con la cabecera VAPID firmada con la clave del proyecto. `ritmo_snapshot.snapshot` es `jsonb` sin tope de tamaño y `reloj` lee todas las filas sin paginar.
- **Evidencia verificable:**
  ```sql
  snapshot jsonb not null,          -- ritmo_snapshot: sin check de tamaño
  endpoint text not null unique,    -- push_subscriptions: cualquier URL
  ```
  Con una cuenta nueva: `insert into push_subscriptions(endpoint,…) values ('http://cualquier-host/ruta',…)` se acepta; luego «Enviar prueba» hace POST a ese host.
- **Comportamiento actual:** un desconocido con la clave publishable (pública en el build) puede usar la función como relay de POST ciego y engordar la tabla que el cron recorre cada hora.
- **Comportamiento esperado:** endpoint limitado a `https://` y a los servicios push conocidos; snapshot con tope (por ejemplo 64 KB); `prueba` con un límite mínimo de frecuencia.
- **Causa raíz:** se asume que solo existe la cuenta del dueño mientras el registro sigue abierto.
- **Impacto:** técnico: gasto de cuota de invocaciones y egreso, SSRF ciego hacia Internet. No expone datos del dueño (RLS).
- **Condiciones en las que ocurre:** registro de cuentas abierto en Supabase.
- **Solución recomendada:** cerrar A13; además `check (endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]*push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]*notify\.windows\.com)/')` en `push_subscriptions` (verificar antes las filas actuales), `check (octet_length(snapshot::text) <= 65536)` en `ritmo_snapshot`, y la misma lista de hosts en la función antes de enviar.
- **Dependencias afectadas:** `ritmo-push/index.ts`, `src/pushClient.js`, `supabase/verify_ritmo.sql`; migración con etiqueta (PF-AUDIT-048); relacionado PF-AUDIT-069.
- **Riesgo de regresión:** Bajo: un endpoint legítimo de otro servicio push quedaría fuera; se comprueba con las filas actuales antes de aplicar.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** insertar `endpoint = 'http://example.com'` como authenticated da 23514 · un snapshot de 1 MB da 23514 · los endpoints actuales del dueño siguen válidos.
- **Prueba para verificar la corrección:** extender `server/verify-ritmo-push-funcion.js` con «endpoint fuera de la lista no se envía», y `supabase/verify_ritmo.sql` con los dos inserts que deben fallar con 23514.
- **Antecedente:** A13 / TD6 (registro abierto)
- **Puntuación:** financiero 5 · integridad 10 · funcional 5 · frecuencia 5 · experiencia 0 → **5.8**


### PF-AUDIT-080 · Los colores del diseño nuevo se definen tres veces con valores distintos
- **Categoría:** Arquitectura y deuda técnica
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura del CSS con grep.
- **Archivo y línea:** `src/simple/simple.css:11`, `src/simple/simple.css:947`, `src/simple/pfinance-v3.css:9`, `src/simple/daily-notices.css:3`, `src/simple/daily-notices.css:7`, `src/simple/daily-notices.css:15`, `src/simple/simple.css:7`, `src/simple/pfinance-v3.css:5`
- **Página o módulo afectado:** Todo el diseño nuevo (src/simple).
- **Descripción:** `--s-line` vale `#e3e6de` en simple.css:11, `#dde1d6` en simple.css:947 (mismo selector, pisa al primero) y `#dce5d7` en pfinance-v3.css:9; daily-notices.css usa además `#dce3d8` como respaldo y `#ccd7cd` suelto. `--s-bg` también se define dos veces. Fuera de las definiciones de tokens hay colores escritos a mano: 138 en simple.css, 58 en daily-notices.css, 31 en pfinance-v3.css, 8 en flujo.css y 8 en vidrio.css.
- **Evidencia verificable:**
  ```css
  /* src/simple/simple.css:11 */   --s-line: #e3e6de;
  /* src/simple/simple.css:947 */  --s-line: #dde1d6;
  /* src/simple/pfinance-v3.css:9 */ --s-line: #dce5d7;
  /* src/simple/daily-notices.css:3 */ border:1px solid #ccd7cd;
  /* src/simple/daily-notices.css:7 */ border-top:1px solid var(--s-line,#dce3d8)
  ```
- **Comportamiento actual:** Cuatro grises de borde casi iguales en la misma pantalla; el color depende de qué capa del CSS gane.
- **Comportamiento esperado:** Un solo juego de tokens `--s-*` y colores escritos solo en su definición, con la misma paleta.
- **Causa raíz:** Cada PR agrega su bloque al final del CSS (patrón descrito en TD10).
- **Impacto:** Técnico: diferencias visuales sutiles y arreglos que se pisan; sin efecto en datos.
- **Condiciones en las que ocurre:** Siempre, en el diseño nuevo.
- **Solución recomendada:** Consolidar `--s-*` en un bloque o archivo de tokens y reemplazar los literales repetidos (#fff, #dce3d8, #536b5e, #8b2924…) por tokens existentes, sin cambiar la paleta.
- **Dependencias afectadas:** Todas las pantallas de src/simple; pruebas de contraste de paletas.
- **Riesgo de regresión:** Medio: cambiar valores de borde y fondo puede mover el contraste en alguna paleta.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** `--s-line` definido una vez por capa · menos de 10 colores sueltos en daily-notices.css · capturas antes y después iguales a ojo · contraste sin cambios.
- **Prueba para verificar la corrección:** Extender `server/verify-color-palettes.js` con un caso que lea los CSS de src/simple y falle si `--s-line` o `--s-bg` se definen más de una vez para el mismo selector.
- **Antecedente:** TECH_DEBT TD10 (sigue vigente).
- **Puntuación:** financiero 0 · integridad 0 · funcional 5 · frecuencia 20 · experiencia 15 → **5.5**


### PF-AUDIT-081 · Los 6 errores `exhaustive-deps` de la línea base: uno hace saltar Capital tras cada guardado
- **Categoría:** Arquitectura y deuda técnica
- **Severidad:** P3
- **Estado de verificación:** Confirmado que hay 6 errores y que 5 son intencionales (con `npx eslint src` y lectura de código); el salto en Equity es Sospecha (falta navegador).
- **Archivo y línea:** `src/pages/Equity.jsx:59-67`, `src/App.jsx:289`, `src/App.jsx:400`, `src/Review.jsx:38`, `src/noticeCenter.js:127`, `src/noticeCenter.js:137`, `eslint.config.js:25`, `src/simple/TxnEdit.jsx:47`, `src/simple/TxnEdit.jsx:87-88`
- **Página o módulo afectado:** Capital (Equity) al llegar por un enlace a una meta; calidad del lint.
- **Descripción:** `goals` se crea de nuevo en cada estado (`inv.goals?.rows || []`), y el efecto que desplaza la página a la meta del enlace depende de `[goals]`. Con `#goal-<id>` en la dirección, cada guardado en Capital vuelve a desplazar la página a esa meta. Los otros cinco avisos son intencionales (listener de montaje, `draftScope` que ya codifica sus datos, un `useMemo` que recalcula, `version` a propósito, registro de aviso por campos), pero siguen contando como errores en la línea base.
- **Evidencia verificable:**
  ```js
  // src/pages/Equity.jsx:59-67
  const goals = inv.goals?.rows || [];
  useEffect(() => {
    const id = anchorRecordId("goal");
    …document.getElementById(`goal-${id}`)?.scrollIntoView({ block: "center" });
  }, [goals]);
  ```
  `npx eslint src` → 6 errores `react-hooks/exhaustive-deps`: App.jsx:289, App.jsx:400, Review.jsx:38, noticeCenter.js:127, noticeCenter.js:137, Equity.jsx:59.
- **Comportamiento actual:** Con el ancla en la URL, cada guardado en Capital devuelve la vista a la meta; la línea base del lint tiene 6 errores que tapan uno nuevo.
- **Comportamiento esperado:** Desplazar una sola vez por llegada al ancla (como hace TxnEdit con `openedAnchor`); línea base en 0, con los cinco intencionales marcados con su motivo.
- **Causa raíz:** Dependencia en un arreglo derivado sin memo y sin recordar el ancla ya atendida.
- **Impacto:** Experiencia: salto de desplazamiento molesto en Capital; técnico: un error de hooks nuevo no se nota en la línea base.
- **Condiciones en las que ocurre:** URL con ancla de meta y cualquier guardado en esa página.
- **Solución recomendada:** En Equity, un `useRef` con el ancla ya atendida y dependencia en el id; marcar los cinco intencionales con `// eslint-disable-next-line react-hooks/exhaustive-deps -- motivo`.
- **Dependencias afectadas:** Capital (Equity); `server/calidad.js` (compara con la base de main); relacionado con PF-AUDIT-016 y PF-AUDIT-060 (misma pantalla).
- **Riesgo de regresión:** Bajo: el desplazamiento inicial se mantiene; los comentarios no cambian código.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `npx eslint src` sin errores `exhaustive-deps` · abrir `#/equity#goal-1`, crear una cuenta y la vista no vuelve a la meta · la primera llegada al ancla sí desplaza.
- **Prueba para verificar la corrección:** Extender `server/verify-calidad.js` con un caso que exija 0 errores `react-hooks/exhaustive-deps` en src; prueba de navegador del ancla en `server/verify-goal-progress-browser.mjs`.
- **Antecedente:** TECH_DEBT TD11 (linter añadido después; esta es su línea base).
- **Puntuación:** financiero 0 · integridad 0 · funcional 10 · frecuencia 10 · experiencia 20 → **5.5**

### PF-AUDIT-082 · El token del widget expone nombre y saldo de la próxima deuda y de la meta, aunque la migración dice «solo totales»
- **Categoría:** Seguridad y privacidad
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código.
- **Archivo y línea:** `src/ritmoSnapshot.js:124`, `src/ritmoSnapshot.js:136`, `src/ritmoSnapshot.js:223-224`, `supabase/migrations/20261220033000_ritmo_snapshot_push.sql:84-86`, `supabase/migrations/20261220033000_ritmo_snapshot_push.sql:110-114`, `scriptable/PanelRitmoWidget.js:20`, `scriptable/PanelMetaWidget.js:10`, `scriptable/PanelHoyWidget.js:10`, `scriptable/PanelBloqueoWidget.js:10`
- **Página o módulo afectado:** widgets de Scriptable (iPhone); RPC `ritmo_snapshot_con_token`.
- **Descripción:** el snapshot que devuelve el token incluye `meta {nombre, actual, objetivo, falta}` y `deudaProxima {nombre, fecha, minimo, balance}`. El comentario de la migración dice que «solo lleva totales de ritmo: ni conceptos, ni cuentas, ni movimientos» y que el token «vive en el llavero de Scriptable», pero los cuatro scripts lo piden pegado en el código (`const TOKEN_WIDGET = "TU-TOKEN"`), que iCloud Drive sincroniza.
- **Evidencia verificable:**
  ```js
  return {nombre:String(d.name||"Deuda"),fecha:d.nextDue,…,minimo:…,balance:cents(d.currentBalance)};
  ```
  ```sql
  -- … El snapshot solo lleva totales de ritmo: ni
  -- conceptos, ni cuentas, ni movimientos.
  ```
- **Comportamiento actual:** quien tenga el token o el archivo `.js` lee el nombre y saldo de la próxima deuda y de la meta principal, además de los totales.
- **Comportamiento esperado:** la doc dice exactamente qué expone el token, o el RPC quita `deudaProxima.balance` (y `deudaProxima` entera si ningún widget la usa); el token se guarda con `Keychain.set` en el primer uso.
- **Causa raíz:** el snapshot creció (meta, deuda) después de escribir la garantía de privacidad.
- **Impacto:** privacidad moderada; el token es de 256 bits y revocable. Sin efecto en datos.
- **Condiciones en las que ocurre:** token filtrado o script compartido.
- **Solución recomendada:** `create or replace function ritmo_snapshot_con_token` que devuelva `s.snapshot - 'deudaProxima'` (los widgets no la leen; `PanelMetaWidget.js` sí usa `meta`, que se queda), actualizar el comentario y `scriptable/README.md`; en los widgets leer el token de `Keychain` y pedirlo una vez.
- **Dependencias afectadas:** `ritmo_snapshot_con_token`, los 4 scripts de `scriptable/`, `supabase/verify_ritmo.sql`; la Edge Function lee la tabla con service role y no cambia. Relacionado con el hallazgo «widget señala deuda ya pagada» (otra clave).
- **Riesgo de regresión:** Bajo: hay que confirmar qué claves lee cada widget antes de quitarlas.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `ritmo_snapshot_con_token` no devuelve claves fuera de la lista documentada · los 4 widgets siguen mostrando lo mismo · el comentario de la migración coincide con lo que devuelve.
- **Prueba para verificar la corrección:** extender `server/verify-ritmo-snapshot.js` con la lista de claves permitidas para el widget, y `supabase/verify_ritmo.sql` con «el RPC con token no trae `deudaProxima`».
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 10 · funcional 0 · frecuencia 10 · experiencia 5 → **4.5**


### PF-AUDIT-083 · La CSP deja enviar datos a cualquier proyecto `*.supabase.co`, no solo al del panel
- **Categoría:** Seguridad y privacidad
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código.
- **Archivo y línea:** `vite.config.js:29`, `vercel.json:17`, `SECURITY.md:14`, `server/verify-security-headers.js:24-27`, `.github/workflows/pages.yml:115`
- **Página o módulo afectado:** toda la app (cabecera CSP en Vercel y `<meta>` en Pages).
- **Descripción:** `connect-src` usa el comodín `https://*.supabase.co wss://*.supabase.co`, que incluye proyectos de terceros. El build de Pages solo habla con un proyecto (`mdskrjjchejkifjvcdgr.supabase.co`). SECURITY.md promete «solo código propio y Supabase» y la prueba dice «no deja mandar datos a otros sitios».
- **Evidencia verificable:**
  ```js
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  ```
  `verify-security-headers.js:25` solo exige que el comodín esté presente.
- **Comportamiento actual:** un script ajeno que llegue a ejecutarse (dependencia comprometida, XSS) puede mandar el hogar completo a `https://<otro-proyecto>.supabase.co` sin que la CSP lo frene.
- **Comportamiento esperado:** el build con credenciales fija el host exacto del proyecto en `connect-src`; el comodín queda solo para builds sin proyecto.
- **Causa raíz:** una CSP genérica para builds con y sin proyecto.
- **Impacto:** defensa en profundidad para datos financieros completos; sin efecto mientras no haya script ajeno.
- **Condiciones en las que ocurre:** solo si ya hay ejecución de código ajeno en la página.
- **Solución recomendada:** en `vite.config.js` construir `connect-src` con `new URL(process.env.VITE_SUPABASE_URL).host` cuando exista (`https://<host> wss://<host>`); en `vercel.json`, el host que use esa variante; ajustar la prueba.
- **Dependencias afectadas:** `vite.config.js`, `vercel.json`, `server/verify-security-headers.js`; Edge Functions usan el mismo host, no se rompen.
- **Riesgo de regresión:** Bajo: si la variable falta, se mantiene el comodín.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `npm run build:pages` con la URL real produce una CSP con el host exacto y sin `*.supabase.co` · la app sincroniza y llama a `ritmo-push` igual que antes.
- **Prueba para verificar la corrección:** extender `server/verify-security-headers.js` con «con VITE_SUPABASE_URL definida, connect-src contiene ese host y no el comodín».
- **Antecedente:** B12 (CSP añadida en #139 y #142)
- **Puntuación:** financiero 0 · integridad 5 · funcional 0 · frecuencia 5 · experiencia 0 → **2.0**


### PF-AUDIT-084 · Código muerto con prueba propia: `src/strategicScenarios.js` y exportaciones sin uso
- **Categoría:** Arquitectura y deuda técnica
- **Severidad:** P3
- **Estado de verificación:** Confirmado; grafo de imports estáticos y dinámicos más `grep` de cada nombre.
- **Archivo y línea:** `src/strategicScenarios.js:1-101`, `server/verify-strategic-scenarios.js`, `server/run-verify.js:98`, `src/sync/backend.js:95`, `src/format.js:78`, `src/herramientas/catalogo.js:75`, `src/simple/controlDiario.js:21`
- **Página o módulo afectado:** ninguna pantalla (código sin usuario en producción).
- **Descripción:** `src/strategicScenarios.js` (101 líneas) solo lo importa su propia suite, que corre en cada `npm test`. `listPanelRecords`, `hoy` (format.js) y `plano` (catalogo.js) no tienen usuarios; `PREFS_CONTROL_DEFECTO` solo se usa dentro de su archivo. No hay ciclos de imports.
- **Evidencia verificable:** `grep -rln strategicScenarios src server scriptable supabase` → solo `server/verify-strategic-scenarios.js`. `grep -rn listPanelRecords src` → solo la definición en `backend.js:95`.
- **Comportamiento actual:** la suite mantiene verde un módulo que nadie usa.
- **Comportamiento esperado:** borrarlo junto con su suite, o conectarlo a una pantalla.
- **Causa raíz:** funciones preparadas para pantallas que no llegaron o que se reemplazaron por `cashForecast`/`analyzeStrategicRecovery`.
- **Impacto:** técnico: costo de mantenimiento y confusión para agentes (dos «escenarios» más). Bajo.
- **Condiciones en las que ocurre:** siempre.
- **Solución recomendada:** preguntar a Axcel si «comparar variantes de recuperación» se va a usar; si no, quitar `strategicScenarios.js`, su suite y su línea en `run-verify.js`, y las 3 exportaciones sueltas (dejar `PREFS_CONTROL_DEFECTO` como constante interna).
- **Dependencias afectadas:** `server/run-verify.js`, `server/verify-suites-registradas.js`.
- **Riesgo de regresión:** Bajo: nada de producción lo importa.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** el grafo de imports no lista exportaciones de producción sin usuario · `npm test` sigue verde · `verify-suites-registradas.js` no reporta la suite borrada.
- **Prueba para verificar la corrección:** tras borrar, correr `server/verify-suites-registradas.js` y `npm test`; no hace falta suite nueva.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 5 · frecuencia 5 · experiencia 0 → **1.8**

## Agregados en la cuarta ronda

### PF-AUDIT-085 · Importar el banco: un cargo asentado 4 días o más después de anotarlo a mano entra como nuevo y queda duplicado
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`clasificar` y `reconciliationIndex`).
- **Archivo y línea:** `src/banco/clasificar.js:13`, `src/banco/clasificar.js:49-53`, `src/banco/clasificar.js:63-73`, `src/banco/clasificar.js:206-209`, `src/banco/clasificar.js:240`, `server/reconciliationReviews.js:33`, `server/reconciliationReviews.js:38-40`, `src/reconciliation.js:75-84`, `src/banco/csv.js:121`
- **Página o módulo afectado:** Banco › Importar extracto; Revisar › Conciliación.
- **Descripción:** El importador solo busca un movimiento ya anotado si la fecha del banco está a 3 días corridos o menos (`DIAS_CERCA = 3`). Muchos extractos fechan por día de asiento, y con un fin de semana o feriado por medio el desfase es de 4 o 5 días. La fila sale en «nuevo», sin aviso de «¿ya lo anotaste?». Después, Conciliación tampoco lo ve, porque su clave exige la misma fecha y el mismo nombre.
- **Evidencia verificable:** Gasto manual «Gasolina» $45.20 el 24 dic 2026 en la cuenta 1; fila del banco −4520 ¢ «SHELL OIL 57444 HAZLETON PA» en la cuenta 1; hoy 30 dic 2026.
  ```
  fila 26 dic (2 d) -> grupo "revisar", candidatos [10]
  fila 27 dic (3 d) -> grupo "revisar", candidatos [10]
  fila 28 dic (4 d) -> grupo "nuevo", candidatos [], sugerida "nuevo:variable:"
  fila 29 dic (5 d) -> grupo "nuevo", candidatos []
  Conciliación tras guardarla: duplicateCount 0 (también 0 si se renombra «Gasolina»)
  ```
- **Comportamiento actual:** Con 4 o más días de diferencia la fila se propone como gasto nuevo; al guardar, el gasto queda dos veces y ninguna pantalla lo señala.
- **Comportamiento esperado:** Un cargo del mismo monto, sentido y cuenta dentro de una ventana razonable de asiento (por ejemplo 7 días) va a «revisar» como posible ya anotado; y Conciliación señala el par importado/manual.
- **Causa raíz:** La ventana de 3 días corridos (diseño en `.10x/specs/2026-12-24-importar-banco-design.md:29`) no cubre el asiento tras fin de semana o feriado, ni los extractos que solo traen «Posting Date» (`csv.js:121` cae en esa columna). Conciliación usa `baseKey = [fecha, sección, nombre, monto]` exactos, así que no hay segundo filtro.
- **Impacto:** Financiero: el gasto cuenta dos veces ($45.20 de más en el ejemplo); sube el variable del mes, el saldo de la cuenta baja dos veces y «Disponible» queda menor. Integridad: duplicado silencioso.
- **Condiciones en las que ocurre:** Anotar a mano el día de la compra e importar un extracto que fecha por asiento, con 4 o más días entre ambos (compra el jueves 24 dic 2026, asiento el lunes 28 dic 2026).
- **Solución recomendada:** Usar una ventana más ancha (7 días) solo para proponer revisión, nunca para enlazar solo, y ordenar los candidatos por `dias`. En `reconciliationIndex`, añadir un bloque «importado vs manual»: mismo monto, cuenta y sentido, uno con `bank` y otro sin él, a 7 días o menos.
- **Dependencias afectadas:** Importar extracto (grupos «revisar»/«nuevo»), Conciliación (conteo de duplicados), saldos de Cuentas. Relacionado con PF-AUDIT-006 (borde del día al reimportar), que es otro caso; este es la ventana de ±3 días.
- **Riesgo de regresión:** Medio: más filas en «revisar» con cargos recurrentes del mismo monto (ruido), y el bloque nuevo de Conciliación cambia conteos y páginas.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con 4 y 5 días de desfase la fila sale en «revisar» con el candidato manual · nunca se enlaza sola fuera de 3 días · Conciliación cuenta 1 posible duplicado para el par importado/manual a 4 días · sin desfase el resultado no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-importar-banco.js` con el caso jueves 24 dic / lunes 28 dic 2026 (esperar `grupo: "revisar"` y candidato 10), y `server/verify-reconciliation.js` con el par importado/manual a 4 días (esperar `duplicateCount: 1`).
- **Antecedente:** —
- **Puntuación:** financiero 55 · integridad 50 · funcional 40 · frecuencia 40 · experiencia 40 → **47.0**


### PF-AUDIT-086 · Copias del día en IndexedDB: tras el tope de 10 s una escritura tardía sobrevive al cierre de sesión y pisa una copia más nueva
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P3
- **Estado de verificación:** Sospecha; carrera reproducida con un almacén falso lento sobre el código real (tope acortado a 100 ms); falta probarlo en Safari iOS real. Bajado P2→P3 por la revisión independiente (revisión independiente): necesita que IndexedDB se trabe más de 10 s y luego termine; con un solo usuario, el caso de otra cuenta en el mismo aparato no aplica.
- **Archivo y línea:** `src/copiasDb.js:15`, `src/copiasDb.js:95-101`, `src/copiasDb.js:104-115`, `src/copiasDb.js:129-139`, `src/copiasDb.js:142-153`, `src/copiasDb.js:165-173`, `src/clientStore.js:173-194`, `src/clientStore.js:657`
- **Página o módulo afectado:** Guía › Historial de copias; cierre de sesión en un aparato compartido.
- **Descripción:** `conLimite` rechaza la operación a los 10 s, pero no la cancela: `hacer(db)` sigue corriendo. Como `cola = turno.catch(() => {})`, la fila se suelta y la siguiente operación corre a la vez que la que «falló». Si la tardía es una copia del día, puede escribir después del borrado al salir de la cuenta, o después de una copia más nueva del mismo día.
- **Evidencia verificable:** Almacén falso que tarda más que el tope en la primera escritura.
  ```
  A) log: op1 rejected: IndexedDB no contestó · del · del · put dia:2026-12-30 (10:00 AM)
  A) marca BORRAR: null · días visibles para la siguiente cuenta: [2026-12-30, 5 movimientos] owner 'A'
  B) log: op1 rejected · put dia:2026-12-30 (11:00 AM) · put dia:2026-12-30 (10:00 AM)
  B) copia guardada del día: savedAt 10:00 AM
  ```
- **Comportamiento actual:** (A) Al salir, el borrado corre, confirma 0 días y quita la marca `historial-por-borrar`; luego aterriza la copia del hogar que salía, sin marca que la limpie. La ve la siguiente cuenta en Guía y la puede restaurar. (B) La copia de las 10:00 AM retrasada pisa la de las 11:00 AM del mismo día.
- **Comportamiento esperado:** Una operación vencida no escribe después; la fila no se suelta hasta que la operación termina de verdad.
- **Causa raíz:** El tope convierte «no contestó» en «terminó» para la fila, sin abortar la transacción ni marcar la operación como anulada. `guardarCopiaDelDia` compara `savedAt` antes del `poner` y no tiene comprobación de vigencia (`vigente()`/generación) como `guardarRespaldo`.
- **Impacto:** Privacidad e integridad: copia completa de otro hogar en un aparato compartido, que podría subir a la nube de la cuenta nueva si se restaura; copia del día desactualizada. Sin efecto en cifras mientras no se restaure.
- **Condiciones en las que ocurre:** Una transacción de IndexedDB que tarda más de 10 s y luego termina (iOS al pasar a fondo, disco lleno), justo antes de salir de la cuenta o de otra copia del mismo día.
- **Solución recomendada:** Pasar una señal `vencida` a `hacer(db)` y comprobarla antes de cada `poner`/`quitar`; en `transaccion`, llamar a `tx.abort()` al vencer. Encadenar `cola` a la promesa real, no a la carrera. En `guardarCopiaDelDia`, aceptar `vigente()` (generación del hogar, como en `copiarDiaAhora`).
- **Dependencias afectadas:** `copiasDb.js`, `copiarDiaAhora` y el cierre de sesión en `clientStore.js`, Historial de copias en Guía. Relacionado con PF-AUDIT-040 (almacenamiento casi lleno), que hace más probable una IndexedDB lenta.
- **Riesgo de regresión:** Medio: si la fila espera a la operación real, una IndexedDB colgada bloquea las copias siguientes; hay que conservar el aviso de 10 s sin soltar la fila.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Caso A: tras salir, la lista de días está vacía y no queda texto del hogar anterior · caso B: queda la copia de las 11:00 AM · una IndexedDB que contesta a tiempo se comporta igual que hoy.
- **Prueba para verificar la corrección:** Extender `server/verify-datos-perdidos.js` (ya usa `usarAlmacenDeCopias`) con un almacén falso cuyo primer `poner` tarda más que el tope: casos A (borrado al salir) y B (copia de 11:00 AM tras una de 10:00 AM retrasada).
- **Antecedente:** —
- **Puntuación:** financiero 5 · integridad 48 · funcional 25 · frecuencia 10 · experiencia 30 → **23.0**


### PF-AUDIT-087 · Un 401 «JWT expired» al subir no intenta renovar la sesión y manda a salir de la cuenta
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P3
- **Estado de verificación:** Sospecha; camino del cliente reproducido con supabase-js 2.121 real y `fetch` falso; falta saber qué código devuelve hoy Supabase (PGRST301 o PGRST303). No se pierden datos.
- **Archivo y línea:** `src/sync/cloud.js:534-549`, `src/sync/cloud.js:681-728`, `src/sync/backend.js:12-24`, `node_modules/@supabase/auth-js/dist/main/GoTrueClient.js:2540-2541`, `node_modules/@supabase/auth-js/dist/main/GoTrueClient.js:5242-5243`
- **Página o módulo afectado:** Tarjeta de sincronización.
- **Descripción:** Con el reloj del aparato atrasado, supabase-js cree que el token vale más tiempo del real y no lo renueva. En esa ventana el servidor contesta 401 «JWT expired». `syncNow` no reintenta: el texto casa con `/jwt|refresh token|not authenticated/` y la tarjeta pide «Sal y vuelve a entrar», aunque un `refreshSession()` lo arreglaría.
- **Evidencia verificable:** Sesión que localmente vence en 50 min; el RPC contesta `401 {"code":"PGRST301","message":"JWT expired"}`.
  ```
  [jwt]  state=error pending=true msg=«Tu sesión venció. Sal y vuelve a entrar.»
         calls=[GET /ritmo_snapshot, GET /panel_state, POST /ritmo_snapshot, POST /rpc/panel_commit, POST /functions/v1/ritmo-push]
  (ninguna llamada a /auth/v1/token)
  [rls]  state=error pending=true msg=«Supabase no dejó guardar: verifica tu sesión y las reglas de acceso.»
  [race] state=error pending=true msg=«La nube cambió varias veces seguidas. Vuelve a intentar.» commits=4
  ```
- **Comportamiento actual:** Cada subida falla con 401 mientras dure el desfase; la tarjeta manda a cerrar sesión, lo que dispara otra subida fallida y aparta los datos en `pendiente.<id>`.
- **Comportamiento esperado:** Ante PGRST301, PGRST303 o «JWT expired», llamar una vez a `supabase.auth.refreshSession()` y repetir `runOnce`; pedir volver a entrar solo si la renovación falla.
- **Causa raíz:** El cliente confía en la renovación automática por reloj local y trata cualquier 401 de JWT como sesión perdida.
- **Impacto:** Funcional: subidas paradas durante el desfase en cada sesión y un consejo que no sirve. Sin pérdida de datos: todo queda pendiente (`pending=true`).
- **Condiciones en las que ocurre:** Reloj del aparato atrasado más de 90 s (el margen de supabase-js) o sesión cortada en el servidor.
- **Solución recomendada:** En el `catch` de `syncNow`, si `error.code` es PGRST301/PGRST303 o el texto dice «JWT expired», hacer `await supabase.auth.refreshSession()` y un solo `runOnce` más; si vuelve a fallar, el mensaje actual.
- **Dependencias afectadas:** `syncNow` y `syncErrorMessage` en `cloud.js`; tarjeta de sincronización. Relacionado con PF-AUDIT-002 (respuesta perdida tras un commit aplicado): el reintento debe respetar la misma guardia de revisión esperada.
- **Riesgo de regresión:** Bajo: un solo reintento, solo para ese código.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con un 401 PGRST301 aparece una llamada a `/auth/v1/token`, un segundo `panel_commit` y `state=ok` · si la renovación falla, sigue el mensaje «Sal y vuelve a entrar» · 403/42501 sin cambios.
- **Prueba para verificar la corrección:** Extender `server/verify-datos-perdidos.js` (ya llama a `cloud.syncNow()` con cliente falso) con un `panel_commit` que contesta 401 PGRST301 la primera vez y aplica la segunda.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 10 · funcional 30 · frecuencia 10 · experiencia 40 → **14.0**


### PF-AUDIT-088 · «Tus datos» mide el espacio contra la cuota del navegador en GB, no contra los ~5 MB de localStorage donde vive el hogar
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; texto reproducido con `storageStatusCopy` real y un `estimate()` falso.
- **Archivo y línea:** `src/persistentStorage.js:94-105`, `src/persistentStorage.js:137-143`, `src/TusDatos.jsx:121-131`, `src/TusDatos.jsx:196-201`, `src/copiasDb.js:4-6`
- **Página o módulo afectado:** Más › Tus datos › Almacenamiento de este navegador.
- **Descripción:** La única pantalla que habla de espacio usa `navigator.storage.estimate()`, que cuenta IndexedDB y caché contra la cuota del origen (cientos de GB). El hogar vivo y su base de sincronización están en localStorage, que tiene su propio tope de ~5 MB que la API no muestra. En `src` no hay ninguna medición del tamaño de localStorage.
- **Evidencia verificable:** `storageStatusCopy({ supported: true, persisted: true, canEstimate: true, usage: 1.2 MB, quota: 275.7 GB })` →
  ```
  usage: 'Espacio usado: 1,2 MB de 275,7 GB.'
  ```
  `src/copiasDb.js:4-5`: «localStorage da ~5 MB para todo. El hogar vivo y la base de la sincronización se quedan ahí».
- **Comportamiento actual:** La pantalla dice que sobra espacio mientras el hogar y su base de sincronización (dos copias completas) se acercan al tope que hace fallar el guardado.
- **Comportamiento esperado:** Mostrar también «Hogar en este aparato: X MB de ~5 MB (incluye la copia de sincronización)», calculado con las claves `panel-financiero*`, y avisar desde ~70 %.
- **Causa raíz:** Se usa la única API de cuota disponible, que no cubre localStorage.
- **Impacto:** Experiencia: confianza falsa; la persona no ve venir el «no cabe» que bloquea anotar (PF-AUDIT-040). Sin efecto directo en cifras.
- **Condiciones en las que ocurre:** Siempre que se abre Tus datos; importa con hogares grandes (años de movimientos).
- **Solución recomendada:** Añadir `localStorageUsage()` que sume `(clave.length + valor.length) × 2` bytes de las claves del panel, y mostrarlo junto al uso de IndexedDB con el tope aproximado; aviso en Hoy al pasar 70–80 %.
- **Dependencias afectadas:** `persistentStorage.js`, `TusDatos.jsx`, avisos de Hoy. Relacionado con PF-AUDIT-040 (almacenamiento casi lleno) y PF-AUDIT-066 (tope de 4 MB en la nube): esto es solo el aviso previo.
- **Riesgo de regresión:** Bajo: solo texto y una medición de lectura.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con 3 MB en `panel-financiero*` el texto dice «≈3 MB de ~5 MB» · desde ~3.5 MB aparece el aviso · el texto de cuota del origen se mantiene aparte.
- **Prueba para verificar la corrección:** Extender `server/verify-storage-safety.js` con un almacén falso de 3 MB en claves `panel-financiero*` y comprobar el texto de `storageStatusCopy` y el umbral del aviso.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 16 · funcional 15 · frecuencia 20 · experiencia 35 → **13.5**


### PF-AUDIT-089 · Movimientos «Esta semana» solo mira el mes activo: los días 1–6 pierde los gastos del mes anterior
- **Categoría:** Lógica de negocio
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre `compute` y `activeLedger` reales.
- **Archivo y línea:** `src/simple/Organizar.jsx:311-312`, `src/simple/Organizar.jsx:319-330`, `src/simple/Organizar.jsx:385`, `src/simple/simpleModel.js:59-62`, `src/simple/simpleModel.js:91-95`, `server/finance.js:445-452`, `src/pages/Resumen.jsx:257-258`
- **Página o módulo afectado:** Plan › Movimientos (filtros «Hoy» y «Esta semana»; «Esta semana» es el filtro por defecto).
- **Descripción:** El filtro calcula los últimos 7 días por fecha, pero solo sobre `activeLedger(state)`, que es un solo mes. Los primeros 6 días de cada mes, los gastos del final del mes anterior no salen. Si en Resumen se eligió otro mes (`monthChoice`), «Hoy» y «Esta semana» quedan vacíos aunque hoy haya gastos; en cambio «Lo de hoy» en Hoy (`todayTxns`) mira todos los meses del plan.
- **Evidencia verificable:** Hoy 3 ene 2027; gasto $40.00 el 30 dic 2026 y $25.00 el 2 ene 2027.
  ```
  today 2027-01-03 weekStart 2026-12-28 activeMonth Ene-2027
  Movimientos «Esta semana»: [ '2027-01-02 $25' ]
  Movimientos de verdad en los últimos 7 días: [ '2026-12-30 $40', '2027-01-02 $25' ]
  ```
- **Comportamiento actual:** La línea de alcance dice «1–1 de 1 movimientos · Esta semana» y omite el gasto de $40.00 del 30 dic.
- **Comportamiento esperado:** «Esta semana» muestra los 7 días reales, con los movimientos de todos los meses que cubre; «Hoy» muestra lo de hoy aunque el mes elegido sea otro.
- **Causa raíz:** El rango es por fechas, pero la fuente es un solo mes (`activeLedger`).
- **Impacto:** Funcional: la revisión semanal de movimientos queda incompleta y no se pueden corregir ni categorizar desde aquí los gastos de fin de mes ($40.00 de $65.00 en el ejemplo). No cambia totales.
- **Condiciones en las que ocurre:** Días 1–6 de cada mes (≈20 % de los días), o siempre que el mes activo no sea el de hoy.
- **Solución recomendada:** Para «hoy» y «semana», tomar los movimientos de todos los meses del plan (como `todayTxns`) y pasar a `TxnEditList` el mes de cada fila; dejar `activeLedger` solo para «Todo el mes».
- **Dependencias afectadas:** `Movimientos` en Organizar, `TxnEditList` y la edición en grupo (hoy reciben un solo `month`), paginación de 40 filas. Relacionado con PF-AUDIT-091 (mismo componente).
- **Riesgo de regresión:** Medio: la edición en grupo y la paginación asumen un mes; hay que mantener el tope de una página por lote.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Hoy 3 ene 2027 y gasto el 30 dic 2026: «Esta semana» lo lista y deja editarlo · con `monthChoice` = Noviembre, «Hoy» muestra los gastos de hoy · «Todo el mes» no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-organizar-browser.mjs` con reloj fijo en 3 ene 2027, un gasto el 30 dic 2026 y otro el 2 ene 2027: «Esta semana» debe mostrar 2 filas.
- **Antecedente:** —
- **Puntuación:** financiero 10 · integridad 20 · funcional 50 · frecuencia 46 · experiencia 45 → **29.4**


### PF-AUDIT-090 · Metas › Próximos e Ideas: con `#plan-N` en la dirección, cada guardado reabre ese previsto y cierra el que estás editando
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P2
- **Estado de verificación:** Confirmado por lectura de código (efecto con dependencia `[plans]`); no se ejecutó React ni navegador.
- **Archivo y línea:** `src/simple/Futuro.jsx:30-52`, `src/simple/Futuro.jsx:255-258`, `src/simple/Futuro.jsx:588`, `src/simple/Futuro.jsx:358`, `src/simple/buscador.js:378`, `src/dataHealth.js:192`, `src/dataHealth.js:205`, `src/accountActivityDetails.js:81`, `src/simple/GoalHistoryPanel.jsx:100`, `src/simple/AssistedPlanner.jsx:308`, `src/pages/Cuentas.jsx:114`, `src/App.jsx:93-98`
- **Página o módulo afectado:** Metas › Próximos y Metas › Ideas, al llegar por un enlace a un previsto.
- **Descripción:** `usePlanFocus` abre el previsto del ancla y desplaza la pantalla en un efecto que depende de `plans`. Cada guardado devuelve un estado recalculado, así que `plans` es un objeto nuevo y el efecto vuelve a correr. Mientras el ancla siga en la URL (nada la quita), cualquier guardado vuelve a poner `editId` en ese previsto y salta hasta él.
- **Evidencia verificable:**
  ```js
  // src/simple/Futuro.jsx:36-50
  useEffect(() => {
    const openFromHash = () => { const id = anchorRecordId("plan"); if (id == null) return;
      setEditId(id); /* … */ document.getElementById(`plan-${id}`)?.scrollIntoView({ block: "center" }); };
    openFromHash(); window.addEventListener("hashchange", openFromHash);
  }, [plans]);
  ```
  Secuencia: abrir `#/metas#plan-5` → «Listo» → «Editar» en el previsto 8 → guardar un cambio → `editId` vuelve a 5.
- **Comportamiento actual:** El editor del previsto 8 se cierra (se pierde lo que se tecleaba en otro campo) y la pantalla salta al 5. Igual al pulsar «Pagado», «×» o «Ponerle fecha» en otra fila.
- **Comportamiento esperado:** Abrir y desplazar una sola vez por llegada (al montar o en `hashchange`), como hace TxnEdit con `openedAnchor`.
- **Causa raíz:** Dependencia `[plans]` en el efecto del ancla, sin recordar que esa ancla ya se atendió.
- **Impacto:** Funcional y de experiencia: ediciones que se cierran solas, saltos de desplazamiento y sensación de que «Listo» no cierra. Sin efecto en cifras.
- **Condiciones en las que ocurre:** Haber entrado a Metas desde el buscador, Salud de datos, Cuentas, el historial de metas, el planificador o «Completar previsto», y luego guardar cualquier cosa en esa pantalla.
- **Solución recomendada:** Un `useRef` con el id ya atendido; abrir y desplazar solo cuando cambia el id del ancla (montaje o `hashchange`). Mantener un efecto con `[plans]` que solo haga `setShowPaid(true)` si el id pendiente aparece por primera vez (enlace a un previsto recién creado).
- **Dependencias afectadas:** `usePlanFocus` en Próximos e Ideas. Mismo patrón que PF-AUDIT-081 (Capital) y PF-AUDIT-091 (Movimientos). Si sigue PF-AUDIT-041 (fecha y hora se guardan en cada tecla), cada tecla es un guardado y el salto es más frecuente. No caer en el caso inverso de PF-AUDIT-062 (valor fijado al montar).
- **Riesgo de regresión:** Bajo: la primera llegada al ancla sigue abriendo y desplazando.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con `#/metas#plan-1`, cerrar el editor, abrir el del plan 2 y guardar → el editor del 2 sigue abierto y no hay `scrollIntoView` extra · la primera llegada abre y desplaza al plan 1 · un `hashchange` a `#plan-3` abre el 3.
- **Prueba para verificar la corrección:** Extender `server/verify-anchor-continuity-browser.mjs` con la ruta `/metas#plan-1`: contar llamadas a `scrollIntoView` sobre `plan-1` antes y después de guardar otro previsto (esperar 1).
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 20 · funcional 45 · frecuencia 30 · experiencia 55 → **24.0**


### PF-AUDIT-091 · Organizar › Movimientos: con `#mov-N` en la dirección, cada guardado devuelve el filtro a «Todo el mes»
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado por lectura de código; no se ejecutó React ni navegador.
- **Archivo y línea:** `src/simple/Organizar.jsx:311-318`, `src/simple/Organizar.jsx:335-341`, `src/simple/Organizar.jsx:342-347`, `src/simple/Organizar.jsx:376`
- **Página o módulo afectado:** Plan › Movimientos, al llegar por un enlace a un movimiento (buscador o aviso).
- **Descripción:** El efecto que atiende el ancla `#mov-N` depende de `ledger`, que es un objeto nuevo tras cada guardado. Cada vez que corre pone `range = "mes"`. Ese cambio no pasa por `prepareScopeChange()`, la guardia que sí usan los botones del filtro. Además, la fila enlazada se queda pegada arriba de la página 0 mientras el ancla siga.
- **Evidencia verificable:**
  ```js
  // src/simple/Organizar.jsx:312-318
  const ledger = activeLedger(state);
  useEffect(() => {
    const id = anchorRecordId("mov");
    if (id == null) return;
    const inMonth = (ledger?.transactions || []).some((txn) => txn.id === id);
    if (inMonth) setRange("mes");
  }, [ledger]);
  ```
  Secuencia: abrir `…#mov-41` → elegir «Hoy» → asignar una categoría → el filtro vuelve a «Todo el mes».
- **Comportamiento actual:** El filtro elegido no se respeta mientras el ancla siga en la URL; la vista salta a decenas de filas y el movimiento editado cambia de sitio.
- **Comportamiento esperado:** El ancla fuerza «Todo el mes» una sola vez por llegada.
- **Causa raíz:** Efecto de ancla con dependencia en datos derivados, sin recordar que ya se atendió (mismo patrón que PF-AUDIT-090).
- **Impacto:** Experiencia: la persona pierde su lugar en la lista. Sin efecto en cifras.
- **Condiciones en las que ocurre:** Ancla `#mov-` en la URL, otro filtro elegido y cualquier guardado en la pantalla.
- **Solución recomendada:** Un `useRef` con el id atendido; aplicar `setRange("mes")` solo cuando cambia el id del ancla (montaje o `hashchange`), como TxnEdit con `openedAnchor` (`src/simple/TxnEdit.jsx:47`, `:87-88`).
- **Dependencias afectadas:** `Movimientos` en Organizar; PF-AUDIT-089 (mismo componente); mismo patrón que PF-AUDIT-081 y PF-AUDIT-090.
- **Riesgo de regresión:** Bajo: la llegada por enlace sigue abriendo en «Todo el mes».
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con `#mov-1`, elegir «Hoy» y guardar un cambio → el filtro sigue en «Hoy» · la primera llegada abre en «Todo el mes» · un `hashchange` a otro `#mov-N` vuelve a «Todo el mes».
- **Prueba para verificar la corrección:** Extender `server/verify-anchor-continuity-browser.mjs` con la ruta `/plan/movimientos#mov-1`: elegir «Hoy», editar el movimiento y comprobar que el filtro activo sigue siendo «Hoy».
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 5 · funcional 30 · frecuencia 25 · experiencia 40 → **15.0**


### PF-AUDIT-092 · Un reto por categoría da «logrado» sin avisar que hay gastos sin categoría en su ventana
- **Categoría:** Lógica de negocio
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre `progresoReto` y `topesSinCategoria` reales.
- **Archivo y línea:** `src/simple/conducta.js:285-315`, `src/simple/conducta.js:349-358`, `src/simple/Retos.jsx:42-47`, `src/simple/TopesWidget.jsx:24-30`
- **Página o módulo afectado:** Hoy › Retos (retos de tipo categoría).
- **Descripción:** `evidenciaGasto` salta todo gasto cuyo nombre no es la categoría del reto, también los que no tienen nombre (`key(txn.name) !== k`). Un gasto de la misma sección sin categoría, dentro de la ventana, no cuenta ni como incompleto. El reto dice «logrado» y «te quedan $X», mientras Topes, con el mismo dato, sí muestra «+ $X sin categoría · Asignar →». No se puede saber si ese gasto era de la categoría; el problema es declarar el resultado sin avisar.
- **Evidencia verificable:** Reto «Comida» con tope $50.00, 7 días desde 21 dic 2026; gasto «Comida» $30.00 el 21 dic y un gasto variable sin nombre de $40.00 el 22 dic (lo que deja Anotar en 2 toques).
  ```
  sin el pendiente:  {"gastado":30,"limite":50,"restante":20,"incompletos":0,"estado":"logrado"}
  con $40 sin categ: {"gastado":30,"limite":50,"restante":20,"incompletos":0,"estado":"logrado"}
  topesSinCategoria: {"dia":40,"semana":40,"mes":40}
  hoy 29 dic (terminado): "estado":"logrado"
  ```
- **Comportamiento actual:** El reto se da por cumplido con $20.00 de margen aunque hay $40.00 sin asignar que, si eran de Comida, lo rompen ($70.00 > $50.00).
- **Comportamiento esperado:** Con gastos de la misma sección sin categoría en la ventana, el restante queda «por confirmar» y el reto terminado no pasa a «logrado» (salvo que ya esté roto); junto al reto sale «+ $X sin categoría · Asignar →».
- **Causa raíz:** La mejora #4 de `docs/mejoras-existentes-30.md` («Los topes cuentan lo que no tiene categoría») solo cambió `topes.js` y `TopesWidget`; el doc ya decía que los retos tenían el mismo hueco, pero esa parte no tenía criterio de aceptación.
- **Impacto:** Funcional y de hábito, no de saldo: el reto premia justo el atajo de no categorizar y contradice a Topes en la misma pantalla ($40.00 sin contar en el ejemplo).
- **Condiciones en las que ocurre:** Reto de categoría activo y al menos un gasto de esa sección sin categoría dentro de su ventana (común con Anotar en 2 toques).
- **Solución recomendada:** En `evidenciaGasto`, contar aparte (`sinCategoria`, en centavos) las filas de la misma sección, con fecha en la ventana, monto positivo, nombre vacío y que no sean transferencia. En `progresoReto`, tratarlas como `incompletos` para `restante` y para el estado final («sin-datos», motivo «gastos-sin-categoria») salvo que `total` ya supere el límite. En `Retos.jsx`, reusar `SinCategoria` de `TopesWidget.jsx`.
- **Dependencias afectadas:** `conducta.js` (también lo usan las sugerencias en `:501` y los días del reto en `:580`: decidir si allí cuentan), `Retos.jsx`, Topes de Hoy.
- **Riesgo de regresión:** Bajo: solo cambia el resultado cuando hay gastos sin nombre en la ventana.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el gasto sin categoría de $40.00 → `restante === null` y, terminado, `estado !== "logrado"` · al ponerle «Comida» → `estado === "roto"` · sin gastos sin categoría → `logrado` con `restante` 20 · el texto muestra «+ $40.00 sin categoría · Asignar →».
- **Prueba para verificar la corrección:** Extender `server/verify-conducta.js` con el estado del ejemplo (reto `tipo: "categoria"` de $50.00 desde 21 dic 2026, gasto sin nombre de $40.00 el 22 dic) y los tres casos de los criterios.
- **Antecedente:** mejoras-existentes-30 #4.
- **Puntuación:** financiero 10 · integridad 25 · funcional 35 · frecuencia 45 · experiencia 40 → **27.0**

## Agregados en la quinta ronda

### PF-AUDIT-093 · Cambiar el «Tipo» de una tarjeta en Cuentas desliga su deuda y pasa lo que se debe a dinero, sin confirmar
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`clientStore` + `finance.js` en Node). Bajado P1→P2 por la revisión independiente (revisión independiente): desligar la deuda al cambiar el tipo es a propósito (comentario en clientEntityApi.js:249); lo que falla es que no pregunta, no se puede deshacer y volver a «Tarjeta» no repara el vínculo.
- **Archivo y línea:** `src/pages/Cuentas.jsx:310-316`, `src/clientEntityApi.js:247-251`, `server/financeBalances.js:22-33`, `server/financeBalances.js:68-73`
- **Página o módulo afectado:** Cuentas (tabla de cuentas, columna «Tipo»); Pasivos, Mapa bancario y Estructura de cuentas (liga deuda–tarjeta).
- **Descripción:** El select «Tipo de …» guarda en cuanto cambia, sin preguntar. Si la cuenta era tarjeta, la tienda borra `debt.accountId` de su deuda. El saldo cambia de signo: lo que se debía pasa a contar como dinero. Volver a «Tarjeta» repone el saldo, pero la deuda sigue sin tarjeta.
- **Evidencia verificable:** Tarjeta «Visa QA» con saldo inicial $300.00, deuda ligada y un gasto de $50.00 en la tarjeta.
  ```
  linked: debt.accountId= 1 visa balance= 350 kind= tarjeta
  after kind->banco: debt.accountId= null visa balance= 250 kind= banco
  after kind->tarjeta again: debt.accountId= null visa balance= 350 kind= tarjeta
  ```
- **Comportamiento actual:** Un toque en el select (o la rueda del ratón sobre el select enfocado) convierte $350.00 que se deben en +$250.00 de «Saldo sin tarjetas», un giro de $600.00 en esa cuenta. La liga con la deuda se pierde en silencio y no vuelve al deshacer el cambio a mano.
- **Comportamiento esperado:** Antes de cambiar el tipo de una tarjeta con deuda ligada, pedir confirmación que nombre la deuda y el saldo que cambia de lado. Si se cancela, el select vuelve a «Tarjeta» y la deuda queda ligada.
- **Causa raíz:** El `onChange` llama a `api.patchAccount(id, { kind })` sin guarda, y `patchAccount` llama a `unlinkDebtsFromAccount` siempre que el tipo nuevo no es tarjeta. El efecto de cada movimiento en el saldo depende de `kind` (`accountEffect`).
- **Impacto:** Financiero: disponible y patrimonio inflados ($250.00 de más en «Saldo sin tarjetas» en el ejemplo). Integridad: se pierde la liga deuda–tarjeta. Funcional: Mapa bancario y Estructura dejan de mostrar la deuda junto a su tarjeta.
- **Condiciones en las que ocurre:** Cambiar el tipo de una cuenta tarjeta que tiene deuda ligada (o pasar un banco a tarjeta, que invierte el signo del saldo).
- **Solución recomendada:** En Cuentas.jsx, antes de `patchAccount({ kind })`, buscar la deuda ligada (`state.debts.rows.find(d => d.accountId === id)`) y pedir `window.confirm` con su nombre y el saldo que cambia de lado; si se cancela, reponer el valor del select. Guardar la liga previa en el registro de deshacer para que «Deshacer» la recupere.
- **Dependencias afectadas:** Cuentas, Pasivos, Mapa bancario, Estructura de cuentas, `server/verify-deuda-tarjeta.js` (la regla de desligar debe seguir igual cuando se confirma).
- **Riesgo de regresión:** Bajo: solo añade una confirmación en un único llamador; la regla de la tienda no cambia.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con deuda ligada, cambiar «Tipo» a Banco muestra una confirmación con el nombre de la deuda · cancelar deja `kind: "tarjeta"` y `debt.accountId` intacto · confirmar desliga como hoy · «Deshacer» tras confirmar repone la liga.
- **Prueba para verificar la corrección:** Extender `server/verify-cuentas.js` con el caso tarjeta $300.00 + gasto $50.00 + deuda ligada: el guardia de Cuentas devuelve que hace falta confirmar, y tras deshacer el cambio a Banco `debt.accountId` vuelve a ser la tarjeta.
- **Antecedente:** —
- **Puntuación:** financiero 60 · integridad 65 · funcional 50 · frecuencia 15 · experiencia 55 → **52.0**


### PF-AUDIT-094 · Cuentas › «Detalle de actividad por cuenta» muestra la hora en 24 h («14:30») y no en AM/PM
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código y grep (único sitio con `time.slice(0,5)`).
- **Archivo y línea:** `src/pages/AccountActivityDetails.jsx:31`, `src/format.js:68-76`
- **Página o módulo afectado:** Cuentas › widget «Detalle de actividad por cuenta».
- **Descripción:** La fila corta la hora con `row.time.slice(0,5)`. El resto de la app usa `hora12` y muestra «2:30 PM». La regla del proyecto es mostrar horas en AM/PM.
- **Evidencia verificable:**
  ```
  <span className="aw-detail-date">{dateLabel(row.date)}{row.time?<small>{row.time.slice(0,5)}</small>:null}</span>
  ```
  Un gasto de hoy con `time: "14:30:00"` se lee «14:30» en este widget y «2:30 PM» en Plan › Mes.
- **Comportamiento actual:** Horas como «14:30» o «20:15».
- **Comportamiento esperado:** «2:30 PM», «8:15 PM», igual que MesPlan, TxnEdit, Futuro y Review.
- **Causa raíz:** Formato a mano en lugar del helper común `hora12`.
- **Impacto:** Funcional/visual: formato de hora inconsistente; sin efecto en cifras.
- **Condiciones en las que ocurre:** Movimientos, previstos o transferencias con hora en los últimos 7 días o los próximos 14.
- **Solución recomendada:** `import { hora12 } from "../format"` y mostrar `{row.time ? <small>{hora12(row.time)}</small> : null}`.
- **Dependencias afectadas:** Widget de actividad de Cuentas; pruebas que fijen «14:30». Mismo tipo de problema que PF-AUDIT-075 (Centro de avisos), en otro sitio.
- **Riesgo de regresión:** Bajo: cambio de una línea de presentación.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con `time: "14:30:00"` la fila muestra «2:30 PM» · con `time: "09:05"` muestra «9:05 AM» · sin hora no muestra nada.
- **Prueba para verificar la corrección:** Extender `server/verify-account-activity-details.js` con un movimiento `time: "14:30:00"` y comprobar que el texto formateado es «2:30 PM».
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 10 · frecuencia 50 · experiencia 30 → **12.5**


### PF-AUDIT-095 · Borrar en Mes el mes elegido en «Mes a ver» deja el panel sin mes activo y todo en $0
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`clientStore.deleteMonth` + `compute`).
- **Archivo y línea:** `src/clientStore.js:982-997`, `server/finance.js:445-452`, `src/pages/Resumen.jsx:252-263`, `src/pages/Mes.jsx:566-574`, `src/simple/MesPlan.jsx:425-428`, `src/simple/simpleModel.js:59-62`
- **Página o módulo afectado:** Mes clásico y Plan › Mes («Eliminar este mes»); Panorama («Mes a ver»), Hoy, Movimientos, Presupuesto.
- **Descripción:** `deleteMonth` no toca `settings.monthChoice`. Si la etiqueta guardada ya no existe, `compute` no cae al mes de hoy: la caída solo corre con «AUTO». El panel queda sin `activeMonth` aunque existan otros meses, y el selector «Mes a ver» queda en blanco.
- **Evidencia verificable:** Doce meses plan desde Dic-2026; elegir «Ene-2027» en «Mes a ver» y borrarlo.
  ```
  activeMonth after choosing Ene-2027: Ene-2027
  after deleting Ene-2027: settings.monthChoice= Ene-2027 | activeMonth= null | dashboard.flow= 0 | months still: [ 'Dic-2026', 'Feb-2027', 'Mar-2027' ]
  ```
- **Comportamiento actual:** Hoy, Panorama, Movimientos y Presupuesto leen «sin mes»: flujo $0.00, presupuesto vacío. El select apunta a un mes que no existe y nada explica por qué.
- **Comportamiento esperado:** Al borrar el mes elegido, `monthChoice` vuelve a «AUTO» en la misma mutación y el panel muestra el mes de hoy (Dic-2026).
- **Causa raíz:** La preferencia guarda una etiqueta que nadie invalida al borrar, y `compute` no trata una etiqueta huérfana como «AUTO». También pasa si otro aparato borra el mes y llega por sincronización.
- **Impacto:** Funcional: las cifras centrales quedan en $0.00 o vacías hasta volver a elegir mes en Panorama. Financiero: se lee un flujo y un presupuesto que no son los reales.
- **Condiciones en las que ocurre:** Haber elegido un mes concreto en «Mes a ver» y luego borrarlo, en este aparato o en otro.
- **Solución recomendada:** En `deleteMonth`, `if (model.settings.monthChoice === deleted?.label) model.settings.monthChoice = "AUTO";`. En `compute`, si la etiqueta no existe entre los meses plan, usar la rama de «AUTO». En Resumen, si el valor no está entre las opciones, mostrar «Mes actual (auto)».
- **Dependencias afectadas:** Mes, Plan › Mes, Panorama, Hoy (`activeLedger`), Movimientos, Presupuesto; mezcla de sincronización de `settings`.
- **Riesgo de regresión:** Bajo: la caída solo cambia el caso hoy roto (etiqueta inexistente).
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Tras borrar el mes elegido, `monthChoice === "AUTO"` · `activeMonth` es Dic-2026 · con una etiqueta huérfana llegada por sincronización, `compute` también da Dic-2026 · el select muestra «Mes actual (auto)».
- **Prueba para verificar la corrección:** Extender `server/verify-fechas-mes.js` con el caso: elegir «Ene-2027», borrarlo y esperar `settings.monthChoice === "AUTO"` y `activeMonth.label === "Dic-2026"`; y un segundo caso con `monthChoice: "Ene-2027"` inexistente puesto a mano.
- **Antecedente:** —
- **Puntuación:** financiero 40 · integridad 35 · funcional 65 · frecuencia 15 · experiencia 55 → **41.5**


### PF-AUDIT-096 · Balance › Composición: con sobregiro la leyenda dice «Líquido $0» mientras la tarjeta de arriba dice −$200
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código y cálculo directo, falta navegador.
- **Archivo y línea:** `src/pages/Balance.jsx:96-102`, `src/pages/Balance.jsx:257-270`, `src/pages/Balance.jsx:195`, `src/master/PatrimonialOverview.jsx:14`, `src/master/PatrimonialOverview.jsx:34`, `src/clientEntityApi.js:234`
- **Página o módulo afectado:** Balance clásico › panel «Composición».
- **Descripción:** Cada parte de la composición se recorta con `Math.max(0, …)`. El mismo valor recortado sirve para el ancho de la barra y para el texto de la leyenda. Con el líquido en negativo la leyenda dice $0.00, mientras la tarjeta «Líquido» de la misma página y Panorama muestran el valor real.
- **Evidencia verificable:** Cuenta banco con saldo inicial −$200.00 (permitido: `allowNegative: true`) y una deuda de $1,000.00.
  ```
  { id: "liquid", label: "Líquido", value: Math.max(0, Number(bal.liquidToday ?? bal.liquid) || 0), ... }
  ...
  <strong>{money(part.value)}</strong>
  ```
  Resultado: leyenda «Líquido $0.00» y «Pasivos $1,000.00 · 100%»; tarjeta «Líquido» −$200.00; Panorama «Saldo sin tarjetas» −$200.00.
- **Comportamiento actual:** La leyenda esconde el sobregiro.
- **Comportamiento esperado:** La barra recorta a 0, pero la leyenda muestra «Líquido −$200.00» sin porcentaje, como hace la vista nueva (PatrimonialOverview solo recorta la barra).
- **Causa raíz:** Un solo campo `value` para el ancho y para el texto.
- **Impacto:** Financiero: cifra de dinero equivocada en pantalla ($200.00 en el ejemplo) justo en el caso de estrés. Sin efecto en datos.
- **Condiciones en las que ocurre:** Suma de cuentas no tarjeta menor que 0 (o inversiones/ahorros negativos).
- **Solución recomendada:** Guardar `raw` y `bar = Math.max(0, raw)` por parte; usar `bar` en `width` y en `compositionTotal`, y `money(raw)` en la leyenda y el `title`; porcentaje solo si `raw > 0`.
- **Dependencias afectadas:** Solo Balance.jsx (panel Composición).
- **Riesgo de regresión:** Bajo: cambio local de presentación.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con `liquidToday = -200` la leyenda dice «Líquido −$200.00» · la barra no tiene segmento de líquido · el porcentaje de Pasivos se calcula sobre las partes positivas · con valores positivos nada cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-patrimonio-hoy.js` con un hogar de banco −$200.00 y deuda $1,000.00, sacando el cálculo de partes a una función pura y esperando `raw: -200, bar: 0` para «Líquido».
- **Antecedente:** —
- **Puntuación:** financiero 30 · integridad 10 · funcional 20 · frecuencia 10 · experiencia 35 → **20.5**


### PF-AUDIT-097 · Día clásico: el filtro «Transferencias» siempre da «Sin coincidencias» aunque haya una transferencia ese día
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código, falta navegador.
- **Archivo y línea:** `src/pages/Dia.jsx:37-46`, `src/pages/Dia.jsx:262-280`, `src/LedgerTools.jsx:5`, `src/simple/SemanaDia.jsx:65`
- **Página o módulo afectado:** Día clásico › «De este día».
- **Descripción:** Día quita las transferencias antes de filtrar (`!isTransfer(txn)`). Pero LedgerTools siempre ofrece el chip «Transferencias». Ese chip nunca puede dar resultado. La vista nueva sí esconde el chip cuando no muestra transferencias.
- **Evidencia verificable:**
  ```
  const dayItems = useMemo(
    () => allTxns.filter(
      (txn) => txn.date === day && !isTransfer(txn),
  ...
  const SECTION_CHIPS = [{ id: "all", title: "Todas" }, ...SECTIONS, TRANSFER_SECTION];
  ```
  Con solo una transferencia Banco→Efectivo hoy: `dayItems = []`, la página dice «Día vacío. Agrega un movimiento arriba.» y el chip «Transferencias» da «Sin coincidencias.»
- **Comportamiento actual:** Un filtro que nunca encuentra nada, y un día con movimiento de dinero que se lee vacío.
- **Comportamiento esperado:** Sin chip «Transferencias» en Día (como Plan › Mes › Día), o las transferencias del día listadas aparte como «No suman al flujo», como hace Semana.
- **Causa raíz:** LedgerTools no recibe qué secciones aplican, y Día excluye transferencias antes de filtrar.
- **Impacto:** Funcional: confusión al buscar una transferencia por día. Sin efecto en cifras.
- **Condiciones en las que ocurre:** Siempre en Día clásico.
- **Solución recomendada:** Añadir a LedgerTools una prop `showTransfers` (o `sections`) y pasar `false` desde Dia.jsx, igual que SemanaDia.jsx:65.
- **Dependencias afectadas:** LedgerTools (Mes, Semana, Día); Mes y Semana deben seguir mostrando el chip.
- **Riesgo de regresión:** Bajo: prop nueva con valor por defecto igual al de hoy.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** En Día clásico no aparece el chip «Transferencias» · Mes y Semana lo siguen mostrando · el resto de filtros de Día no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-ledger-filter.js` con la lista de chips que LedgerTools arma con `showTransfers: false` (sin «transferencia») y con el valor por defecto (con «transferencia»).
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 0 · funcional 25 · frecuencia 20 · experiencia 30 → **11.0**


### PF-AUDIT-098 · Semana 4 clásica dice «$300 más que la semana 3» con el mismo gasto diario: compara 10 días contra 7
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`weekRange` y la resta de Semana.jsx).
- **Archivo y línea:** `src/pages/Semana.jsx:133-138`, `src/pages/Semana.jsx:185-189`, `server/financePrimitives.js:68-74`
- **Página o módulo afectado:** Semana clásica › tarjeta «Gastos».
- **Descripción:** La comparación resta el total de la semana anterior al de la semana actual. La semana 4 va del 22 al último día del mes, de 7 a 10 días. En meses de 29 a 31 días la semana 4 siempre «sale peor», aunque el ritmo sea igual. El proyecto trata la semana como unidad base de 7 días.
- **Evidencia verificable:** Gasto de $100.00 cada día del 15 al 31 dic 2026.
  ```
  w3 2026-12-15 → 2026-12-21 spent 700 | w4 2026-12-22 → 2026-12-31 spent 1000 | delta shown by Semana 4: 300 más que la semana 3
  ```
- **Comportamiento actual:** «$300.00 más que la semana 3» con $100.00 por día en ambas semanas.
- **Comportamiento esperado:** Comparar por día («Igual ritmo que la semana 3») o decir los días («10 días vs 7»).
- **Causa raíz:** Resta directa de totales de rangos de distinto largo.
- **Impacto:** Funcional: señal de conducta falsa cada fin de mes de 29–31 días (+43 % de días en un mes de 31). Sin efecto en datos.
- **Condiciones en las que ocurre:** Semana 4 en meses de más de 28 días.
- **Solución recomendada:** Calcular los días de cada semana (`to − from + 1`); si difieren, comparar `spent / días` y decirlo («$X/día más que la semana 3, 10 días vs 7»).
- **Dependencias afectadas:** Solo el texto de Semana.jsx.
- **Riesgo de regresión:** Bajo: las semanas 1–3 tienen 7 días y no cambian.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con el escenario del ejemplo, Semana 4 dice «Igual ritmo que la semana 3» o muestra los días · semanas 2 y 3 siguen comparando totales · febrero de 28 días no cambia.
- **Prueba para verificar la corrección:** Extender `server/verify-weekly-ui.js` con $100.00 diarios del 15 al 31 dic 2026, sacando el texto de comparación a una función pura, y esperar diferencia por día 0.
- **Antecedente:** —
- **Puntuación:** financiero 15 · integridad 5 · funcional 25 · frecuencia 45 · experiencia 35 → **21.0**


### PF-AUDIT-099 · Presupuesto › Mes: «Lo que más se pasó» ignora las líneas por semana aunque el total del mes sí las cuenta
- **Categoría:** Lógica de negocio
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`compute` + `biggestOverrun`).
- **Archivo y línea:** `src/pages/Presupuesto.jsx:69`, `src/pages/Presupuesto.jsx:74-75`, `src/pages/Presupuesto.jsx:96`, `src/pages/Presupuesto.jsx:168-176`, `server/finance.js:818-825`
- **Página o módulo afectado:** Presupuesto clásico, vista «Mes».
- **Descripción:** En la vista Mes, Plan y Gastado usan `state.budgetTotal` y `state.budgetSpent`, que cuentan todas las líneas. Pero «Lo que más se pasó» usa el grupo `week: null` de `budgetWeeks`, que solo tiene las líneas sin semana. El peor desvío del mes puede quedar fuera.
- **Evidencia verificable:** Línea «Gas» mensual: plan $100.00, gastado $110.00. Línea «Comida» de la semana 2: plan $50.00, gastado $300.00.
  ```
  active 1 budgetTotal 150 spent 410
  Mes bucket lines [ [ 'Gas', null, -10 ] ]
  Mes view worst (as page computes): { id: 2, name: 'Gas', group: 'variable', over: 10 }
  Over whole month budget: { id: 1, name: 'Comida', group: 'variable', over: 250 }
  ```
- **Comportamiento actual:** La tarjeta dice «Gas · $10.00 sobre el plan» y esconde «Comida» con $250.00. Si solo se pasan líneas semanales, dice «Nada» y «Ninguna línea de gasto registrada supera su plan.»
- **Comportamiento esperado:** En la vista Mes, «Comida · $250.00 sobre el plan», con enlace a la semana 2.
- **Causa raíz:** El grupo `week == null` de `budgetWeeks` significa «líneas sin semana», no «todo el mes»; la página lo usa como si fuera el mes entero.
- **Impacto:** Financiero/funcional: avisa del desvío equivocado y esconde el mayor ($250.00 frente a $10.00 en el ejemplo).
- **Condiciones en las que ocurre:** Usar líneas por semana y abrir Presupuesto › Mes.
- **Solución recomendada:** En la vista Mes, `biggestOverrun(selectedWeek == null ? state.budget : weekBucket.groups)`; el enlace va a `/<semana>#budget-<grupo>` cuando la línea es semanal.
- **Dependencias afectadas:** Presupuesto clásico (tarjeta resumen y su enlace); `presupuestoStats.biggestOverrun`.
- **Riesgo de regresión:** Bajo: solo cambia la fuente en la vista Mes; las vistas por semana siguen igual.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con los datos del ejemplo, la vista Mes muestra «Comida · $250.00» · el enlace abre la semana 2 · la vista Semana 2 sigue mostrando «Comida» · sin líneas pasadas sigue diciendo «Nada».
- **Prueba para verificar la corrección:** Extender `server/verify-presupuesto.js` con las dos líneas del ejemplo y esperar que el peor desvío de la vista Mes sea «Comida», 250, semana 2.
- **Antecedente:** —
- **Puntuación:** financiero 35 · integridad 10 · funcional 50 · frecuencia 40 · experiencia 50 → **34.0**


### PF-AUDIT-100 · Categorías: renombrar acepta un nombre que solo cambia mayúsculas, y el uso mezcla nombres que Presupuesto separa
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`clientEntityApi`, `categoriasStats`, `compute`).
- **Archivo y línea:** `src/pages/Categorias.jsx:164`, `src/pages/Categorias.jsx:178`, `src/clientEntityApi.js:122`, `src/clientEntityApi.js:135`, `src/categoriasStats.js:7`
- **Página o módulo afectado:** Categorías (alta y renombre); Presupuesto (emparejar gasto con línea).
- **Descripción:** El formulario de alta bloquea «comida» si existe «Comida». El campo de renombrar no valida, y la tienda compara con `===`, así que lo acepta. El conteo de uso pasa a minúsculas y suma las dos. Presupuesto empareja por nombre exacto y deja el gasto «comida» como «sin plan».
- **Evidencia verificable:** Categorías «Comida» y «Gym», un gasto de $40.00 «Comida» y uno de $30.00 «Gym»; renombrar Gym → «comida»; línea de presupuesto «Comida» $100.00.
  ```
  UI create check (isDuplicateName 'comida'): true
  rename Gym->comida ACCEPTED
  usage Comida {"txns":2,...}   usage comida {"txns":2,...}
  after budget line Comida: [ [ 'Comida', 40, 60 ] ] unplanned {"total":30,"rows":[{"name":"comida","amount":30}]}
  ```
- **Comportamiento actual:** Quedan «Comida» y «comida» en el selector, cada una «Usada en 2 movimientos». Los $30.00 de «comida» no bajan la línea «Comida» y salen como gasto sin plan.
- **Comportamiento esperado:** Renombrar rechaza un nombre que ya existe sin importar mayúsculas («Esa categoría ya existe»), igual que el alta. El conteo de uso sigue la misma regla que Presupuesto.
- **Causa raíz:** Tres reglas de igualdad: la UI de alta ignora mayúsculas; la tienda y Presupuesto exigen el texto exacto; el conteo de uso ignora mayúsculas.
- **Impacto:** Financiero: gasto que no baja su línea ($30.00 en el ejemplo). Integridad: dos categorías casi iguales y conteo de uso falso (también en el aviso de borrado).
- **Condiciones en las que ocurre:** Renombrar en Categorías a un nombre que solo cambia mayúsculas, o anotar/importar con otras mayúsculas.
- **Solución recomendada:** Pasar a `Edit` una validación con `isDuplicateName(state.categories, group, value, category.id)`; en `createCategory`/`patchCategory` comparar con `trim().toLowerCase()`. Contar el uso por nombre exacto y listar aparte las variantes de mayúsculas. No fusionar datos ya guardados en silencio.
- **Dependencias afectadas:** Categorías, Presupuesto, borrado de categoría. Relacionado con PF-AUDIT-058 (categorías duplicadas entre aparatos), causa distinta; y con PF-AUDIT-003 (renombrar arrastra otras secciones).
- **Riesgo de regresión:** Medio: hogares que ya tengan variantes de mayúsculas verán rechazos o avisos nuevos.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Renombrar Gym → «comida» falla con «Esa categoría ya existe» · `createCategory` en la tienda también lo rechaza · el conteo de uso de «Comida» no suma movimientos «comida» · Presupuesto no cambia para nombres exactos.
- **Prueba para verificar la corrección:** Extender `server/verify-categorias.js` con el caso del ejemplo: `patchCategory(gym, { name: "comida" })` rechaza, y `categoryUsage` da 1 movimiento por nombre exacto.
- **Antecedente:** —
- **Puntuación:** financiero 30 · integridad 45 · funcional 40 · frecuencia 25 · experiencia 40 → **36.0**


### PF-AUDIT-101 · «Borrar todos los datos» también borra el nombre del hogar, las categorías propias y los ajustes, y el aviso no lo dice
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`resetToSeed`).
- **Archivo y línea:** `src/pages/ResetHousehold.jsx:91`, `src/clientStore.js:704-706`
- **Página o módulo afectado:** Ajustes › Zona de riesgo.
- **Descripción:** El texto lista solo datos financieros y dice que conserva «las categorías iniciales». `resetToSeed` reemplaza el modelo entero con `seedToModel(initialData())`. Vuelve «Mi hogar», se pierden las categorías propias y todo `settings`: horario de cierre, ventana de Próximos, fondo de emergencia, reglas, topes, retos, vistas y mapa bancario.
- **Evidencia verificable:** Hogar «Casa QA», categoría «Mi categoria», cierre a las 10 PM, ventana 45 días, fondo $500.00.
  ```
  settings keys before: cierrePorDia,emergencyFund,extraPayment,monthChoice,patrimonioMensual,paycheck,strategy,windowDays
  household: {"id":1,"name":"Mi hogar"}
  settings after: {"monthChoice":"AUTO","extraPayment":null,"strategy":"Avalancha","windowDays":30,"emergencyFund":null,"paycheck":null}
  custom cat kept? false
  ```
- **Comportamiento actual:** Tras el reinicio el hogar se llama «Mi hogar», el aviso de cierre vuelve a las 9 PM y las reglas del banco desaparecen, sin que la confirmación lo diga.
- **Comportamiento esperado:** El texto nombra todo lo que se pierde (nombre del hogar, categorías propias, reglas, topes, retos, vistas guardadas, mapa bancario, horario de avisos) y dice «Vuelven las categorías iniciales»; o el reinicio conserva el nombre del hogar y el horario.
- **Causa raíz:** El texto se escribió pensando en datos financieros; el reinicio reemplaza también `household.name` y `settings`.
- **Impacto:** Integridad/UX: ajustes perdidos que la persona descubre después. No se pierde dinero (hay respaldo previo).
- **Condiciones en las que ocurre:** Cada uso de «Borrar todos los datos».
- **Solución recomendada:** Cambiar el texto de ResetHousehold.jsx para enumerar lo que se pierde. Si se prefiere conservar, copiar `household.name` (y `cierrePorDia`) en `resetToSeed`.
- **Dependencias afectadas:** Zona de riesgo; pruebas de reinicio que fijan el hogar vacío.
- **Riesgo de regresión:** Bajo para el texto; Medio si se cambia lo que conserva el reinicio.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** El texto nombra el hogar, las categorías propias y los ajustes · no dice «Conserva las categorías iniciales» · si se conserva el nombre, tras el reinicio sigue «Casa QA».
- **Prueba para verificar la corrección:** Extender `server/verify-guia-respaldo.js` con el caso del ejemplo: comparar el modelo antes y después de `resetToSeed` y fijar qué claves de `settings` y `household` se pierden o se conservan.
- **Antecedente:** AUDITORIA.md A2 (alcance del aviso de «Empezar de cero»; otro aspecto, ya arreglado en #158).
- **Puntuación:** financiero 5 · integridad 25 · funcional 20 · frecuencia 10 · experiencia 45 → **17.8**


### PF-AUDIT-102 · Cancelar la confirmación de un renombre deja la celda en rojo con «No guardado. cancelado» y un borrador sucio
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P2
- **Estado de verificación:** Confirmado; la función se reprodujo en Node con datos inventados; el aspecto de la celda se deduce del código de `Edit`.
- **Archivo y línea:** `src/presupuestoRename.js:36-41`, `src/ui.jsx:50`, `src/ui.jsx:51-57`, `src/ui.jsx:69`, `src/ui.jsx:78`, `src/pages/Presupuesto.jsx:272`, `src/simple/PresupuestoCompleto.jsx:202`, `src/pages/Mes.jsx:69`, `src/pages/Dia.jsx:302`, `src/pages/Semana.jsx:311`, `src/pages/Deudas.jsx:520`, `src/simple/Pasivos.jsx:261`, `src/simple/MesPlan.jsx:149`
- **Página o módulo afectado:** Presupuesto clásico y Presupuesto completo (renombrar línea); mismo patrón en Mes, Semana, Día, Deudas, Pasivos y Plan › Mes.
- **Descripción:** `Edit` solo entiende «cancelar» si `onSave` devuelve `false`. Los llamadores lanzan `new Error("cancelado")` cuando la persona contesta «Cancelar». `Edit` lo trata como fallo de guardado: deja el texto, marca la celda sin guardar, muestra el error y marca borrador pendiente.
- **Evidencia verificable:** Líneas «Comida» y «Gas»; renombrar Gas → «Comida» y contestar Cancelar.
  ```
  confirm(): Ya existe «Comida» en este periodo. ¿Guardar de todos modos?
  onSave THREW: cancelado | saved: false
  ```
  ```
  try{const result=await onSave(parsed.value);cancelled=result===false;success=!cancelled;}
  ```
- **Comportamiento actual:** La celda queda con «Comida», en rojo, «No guardado. cancelado», botones Reintentar/Descartar, y la guardia de borradores avisa de cambios sin guardar al salir.
- **Comportamiento esperado:** Tras «Cancelar», la celda vuelve a «Gas» sin error ni borrador.
- **Causa raíz:** El contrato de `Edit` (devolver `false` = cancelar) y los llamadores (lanzar un `Error`) no coinciden.
- **Impacto:** Funcional/UX: parece un fallo, invita a «Reintentar» lo rechazado y deja la página «sucia». No se pierden datos.
- **Condiciones en las que ocurre:** Contestar «Cancelar» a una confirmación dentro de un `Edit`: renombre duplicado en Presupuesto, avisos de doble conteo en Mes, Semana, Día, Deudas, Pasivos y Plan › Mes.
- **Solución recomendada:** En los 8 sitios, `return false;` en lugar de `throw new Error("cancelado")`.
- **Dependencias afectadas:** `Edit` (ui.jsx) y sus 8 llamadores; revisar que ningún llamador dependa de que la promesa rechace.
- **Riesgo de regresión:** Bajo: usa el camino de cancelar que `Edit` ya tiene.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `renameBudgetLine(...)("Comida")` con Cancelar resuelve a `false` · la celda muestra «Gas» sin `.is-unsaved` · `hasDrafts()` es false · contestar «Aceptar» sigue guardando.
- **Prueba para verificar la corrección:** Extender `server/verify-presupuesto.js` con el renombre Gas → «Comida» y `confirm` que devuelve false: esperar que `onSave` resuelva a `false` sin lanzar; y `server/verify-inline-edit-feedback-browser.mjs` con la celda sin estado de error tras cancelar.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 10 · funcional 40 · frecuencia 35 · experiencia 60 → **21.8**


### PF-AUDIT-103 · Renombrar un método de pago no actualiza las vistas guardadas que filtran por él: la vista queda vacía en silencio
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`patchCategory` + `ledgerFilter`).
- **Archivo y línea:** `src/clientEntityApi.js:138-143`, `server/ledgerViewsSettings.js:115-127`, `src/ledgerFilter.js:122`, `src/pages/Categorias.jsx:132`
- **Página o módulo afectado:** Categorías › Métodos de pago; Movimientos y Detalle (vistas guardadas).
- **Descripción:** En el grupo `metodo`, `patchCategory` solo reescribe `txn.method`. No llama a `renameUses` ni toca `settings.ledgerViews`. La vista guardada sigue filtrando por el nombre viejo. La página promete «Cambiar un nombre aquí también lo cambia en tus movimientos».
- **Evidencia verificable:** Método «Visa», un gasto con método Visa y vista «Solo Visa» (`filter.method: "Visa"`); renombrar a «Visa Chase».
  ```
  txn.method after rename: [ 'Visa Chase' ]
  saved view filter.method after rename: Visa
  txns matching saved view 'Solo Visa' after rename: 0 of 1
  ```
- **Comportamiento actual:** La vista «Solo Visa» muestra 0 movimientos y $0.00 sin aviso.
- **Comportamiento esperado:** El renombre también cambia `filter.method` en las vistas que lo usan (salvo `methodLiteral`), y la vista encuentra 1 de 1.
- **Causa raíz:** La rama `metodo` de `patchCategory` es un caso aparte, y la propagación de renombres no conoce `ledgerViews`.
- **Impacto:** Financiero/funcional: totales de la vista en $0.00; la persona puede creer que no gastó con esa tarjeta.
- **Condiciones en las que ocurre:** Tener vistas guardadas por método y renombrar (o borrar) el método.
- **Solución recomendada:** En la rama `metodo`, recorrer `model.settings.ledgerViews` y cambiar `filter.method === viejo` por el nombre nuevo, con `normalizeLedgerViews`; mismo cambio en `server/index.js` para paridad. Al borrar un método usado por una vista, decirlo en la confirmación.
- **Dependencias afectadas:** Categorías, vistas guardadas de Movimientos/Detalle, mezcla de sincronización de `ledgerViews`. Relacionado con PF-AUDIT-033 (renombres que dejan referencias viejas), otro caso.
- **Riesgo de regresión:** Bajo: solo reescribe vistas que apuntaban al nombre viejo.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Tras renombrar, `filter.method === "Visa Chase"` · la vista encuentra 1 de 1 · una vista con `methodLiteral` no cambia · borrar el método avisa de la vista afectada.
- **Prueba para verificar la corrección:** Extender `server/verify-ledger-filter.js` con el caso del ejemplo: tras `patchCategory`, la vista «Solo Visa» tiene `filter.method: "Visa Chase"` y filtra 1 movimiento.
- **Antecedente:** —
- **Puntuación:** financiero 20 · integridad 35 · funcional 35 · frecuencia 15 · experiencia 35 → **27.5**


### PF-AUDIT-104 · «Quitar» y «Marcar pagado» en lote se aplican a medias si falla una fila, y el reintento falla siempre
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (bucle de `deleteTxn` del `clientStore`).
- **Archivo y línea:** `src/pages/Mes.jsx:258-283`, `src/pages/Semana.jsx:103-127`, `src/pages/Dia.jsx:104-128`, `src/simple/SemanaDia.jsx:71-88`, `src/simple/MesPlan.jsx:398-418`, `src/LedgerTools.jsx:201-220`, `src/App.jsx:671-695`, `src/clientStore.js:1189-1192`
- **Página o módulo afectado:** Barra de acciones en lote de Mes, Semana y Día (clásicas y Plan).
- **Descripción:** El lote es un `for` de `await api.deleteTxn(id)` (o `patchTxn`) dentro de un solo `save`, y cada llamada guarda por separado. Si una fila falla, las anteriores ya quedaron hechas. `save` solo actualiza el estado si todo va bien, así que la lista sigue mostrando las filas ya borradas. La selección conserva IDs que ya no existen.
- **Evidencia verificable:** Filas A, B y C seleccionadas; B ya no existe (quitada en otro aparato).
  ```
  bulk 1: error: No encontré ese movimiento remaining [ 'C' ]
  bulk 2 (retry same selection): error: No encontré ese movimiento remaining [ 'C' ]
  ```
  A se borró, C no; el reintento tropieza con A y nunca llega a C.
- **Comportamiento actual:** Un «¿Quitar 3 movimientos?» confirmado queda aplicado en parte; la vista muestra A como presente y seleccionada; el aviso solo dice «No encontré ese movimiento»; reintentar no sirve. `bulkMarkPaid` marca las primeras fijas y no las demás.
- **Comportamiento esperado:** Todo o nada (como `batchAccount`/`applyBatchMethod`, que validan antes de mutar); o, como mínimo, recargar el estado tras el fallo, quitar de la selección los IDs inexistentes y decir «Se quitaron N de M».
- **Causa raíz:** Secuencia de mutaciones independientes sin validación previa ni recarga en el error.
- **Impacto:** Integridad: borrados o pagos parciales que no se ven; totales viejos en pantalla hasta recargar. Funcional: el reintento prometido por el comentario nunca funciona.
- **Condiciones en las que ocurre:** Cualquier fallo a mitad del lote: fila quitada por sincronización o en otra pestaña, error de guardado o almacenamiento lleno.
- **Solución recomendada:** Añadir `deleteTxns(ids)` y `patchTxns(ids, { paid })` en clientStore (y `server/index.js`) que validen todas las filas y apliquen en una sola `mutateDestructive`, dentro del mismo grupo de deshacer. Mientras tanto, en el `catch` recargar con `api.state()` y limpiar la selección.
- **Dependencias afectadas:** Mes, Semana, Día, SemanaDia, MesPlan, LedgerTools, deshacer agrupado (`beginUndoGroup`).
- **Riesgo de regresión:** Medio: cambia la forma de guardar de cinco pantallas; el deshacer en grupo debe seguir cubriendo el lote.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con 3 filas y la 2.ª inexistente, o bien las 3 siguen (atómico), o el estado recargado ya no tiene la 1.ª y la selección solo tiene la 3.ª · reintentar quita la 3.ª · un «Deshacer» repone todo el lote.
- **Prueba para verificar la corrección:** Extender `server/verify-fechas-mes.js` (ya usa `deletableIds`) con el lote A, B, C donde B no existe, y esperar que nada se borre o que el reintento termine con 0 filas.
- **Antecedente:** —
- **Puntuación:** financiero 35 · integridad 60 · funcional 55 · frecuencia 20 · experiencia 55 → **45.0**


### PF-AUDIT-105 · Captura rápida y Gasto rápido crean un mes plan duplicado de un mes que ya existe como «Hist …»
- **Categoría:** Integridad y consistencia de datos
- **Severidad:** P2
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`clientStore` + `mesDeFecha`).
- **Archivo y línea:** `src/QuickAddFab.jsx:46-51`, `src/QuickAddFab.jsx:87`, `src/QuickAddFab.jsx:128`, `src/simple/GastoRapido.jsx:26-31`, `src/simple/GastoRapido.jsx:62-73`, `src/debtPayment.js:44-49`, `src/PagoDeuda.jsx:67`, `src/clientStore.js:949-950`
- **Página o módulo afectado:** Captura rápida (FAB), Gasto rápido, Pagar deuda; Mes, Anual y reportes.
- **Descripción:** FAB y Gasto rápido buscan el mes solo entre los meses plan. Si el mes existe como «Hist Oct-2026», no lo ven y crean «Oct-2026» plan. `createMonth` no lo impide porque compara etiquetas. Pagar deuda sí mira el historial, y tras crearse el plan cambia de libro. El mismo mes queda partido en dos.
- **Evidencia verificable:** «Hist Oct-2026» con un gasto de $40.00; hoy 30 dic 2026; captura de $25.00 del 20 oct 2026.
  ```
  PagoDeuda mesDeFecha -> Hist Oct-2026
  FAB/GastoRapido monthForDate -> null mesCreable true
  months now: ... [13,"Hist Oct-2026","history"],[14,"Oct-2026","plan"]
  ledger months for Oct: [["Hist Oct-2026",[40]],["Oct-2026",[25]]]
  PagoDeuda now -> Oct-2026
  ```
- **Comportamiento actual:** Un gasto atrasado de octubre abre un «Oct-2026» nuevo; el aviso dice «se crea en tu plan al guardar». Desde entonces, los pagos de deuda de octubre van al mes nuevo y los anteriores quedan en el Hist.
- **Comportamiento esperado:** Las tres capturas resuelven el mes con la misma regla (plan o historial del mismo año y mes), y nunca se crea un segundo libro para un mes que ya existe.
- **Causa raíz:** Tres resolutores de mes distintos y una deduplicación por etiqueta, no por (año, mes).
- **Impacto:** Integridad: movimientos de un mes repartidos en dos libros. Financiero: Mes, Anual, promedios y reportes ven dos «octubres» ($40.00 y $25.00 separados en el ejemplo).
- **Condiciones en las que ocurre:** Hogar con meses «Hist» (`server/seed-data.json` trae «Hist Sep-2026» y «Hist Oct-2026») y una captura fechada en uno de ellos dentro del último año.
- **Solución recomendada:** Un único resolutor (plan o history) compartido por QuickAddFab, GastoRapido y PagoDeuda; en `createMonth`, rechazar un (año, mes) que ya exista con cualquier `kind`. Si los Hist deben ser de solo lectura, que el FAB avise en vez de crear y que PagoDeuda los excluya.
- **Dependencias afectadas:** QuickAddFab, GastoRapido, PagoDeuda, `createMonth`, Mes, Anual, reportes.
- **Riesgo de regresión:** Medio: hay que decidir si los Hist reciben capturas nuevas.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con «Hist Oct-2026», guardar desde FAB, Gasto rápido y Pagar un movimiento del 20 oct 2026 deja un solo mes de oct 2026 · los tres caen en el mismo `monthId` · `createMonth({ year: 2026, month: 10, kind: "plan" })` falla con «Ese mes ya existe».
- **Prueba para verificar la corrección:** Extender `server/verify-txn-capture.js` con el caso del ejemplo y esperar un solo mes de oct 2026; y `server/verify-pago-deuda.js` con `mesDeFecha` igual al resolutor del FAB.
- **Antecedente:** —
- **Puntuación:** financiero 35 · integridad 60 · funcional 50 · frecuencia 30 · experiencia 45 → **44.5**


### PF-AUDIT-106 · Pagar una deuda atrasada resta el pago dos veces: paga $300 de $600 atrasados y queda «atrasada · $0»
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P1
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`mesesTrasPago` + `submitDebtPayment` + `compute` + `paycheck`).
- **Archivo y línea:** `src/PagoDeuda.jsx:75`, `src/PagoDeuda.jsx:104`, `src/debtPayment.js:28-41`, `src/debtPayment.js:54-58`, `server/finance.js:105-127`, `src/paycheck.js:172`
- **Página o módulo afectado:** Hoja «Pagar» de una deuda; Pasivos, Cheque, «Para gastar».
- **Descripción:** Al pagar, la hoja baja `overdueMonths` según cuántos mínimos cubre el pago. El motor, además, resta el mismo pago como `paidInCycle` del atraso. Con día de pago definido, un abono parcial deja el atraso en $0.00 aunque sigue «atrasada».
- **Evidencia verificable:** Saldo $4,800.00, mínimo $150.00, 4 meses atrasados, día 20; pago de $300.00 hoy.
  ```
  dueDay=20 antes: overdue=true months=4 overdueAmount=600 paidInCycle=0 sugerido="600"
  dueDay=20 tras pagar $300 (overdueMonths 4→2): overdue=true months=2 overdueAmount=0 paidInCycle=300 sugerido=""
  dueDay=null tras pagar $300 (overdueMonths 4→2): overdue=true months=2 overdueAmount=300 paidInCycle=null sugerido="300"
  tras pago $300 + overdueMonths 2: [] overdueAmount 0      (Cheque: sin debt-od)
  ```
- **Comportamiento actual:** «Atrasada · 2 meses» con «Dinero atrasado $0.00»; Pagar no propone monto; Cheque y «Para gastar» no apartan los $300.00 que siguen vencidos.
- **Comportamiento esperado:** $300.00 atrasados, pago sugerido «300» y reserva `debt-od` de $300.00 en Cheque.
- **Causa raíz:** Dos mecanismos reconocen el mismo pago: el ajuste de `overdueMonths` que escribe la hoja (`mesesTrasPago`) y el `paidInCycle` que `debtOverdue` resta (`centsOf(min)*months - centsOf(paid)`).
- **Impacto:** Financiero: el atraso real desaparece de Pasivos, del pago sugerido y de la reserva de Cheque; «Para gastar» sobrestima el disponible en $300.00 en el ejemplo, justo en una deuda vencida.
- **Condiciones en las que ocurre:** Deuda con `overdueMonths ≥ 2`, `dueDay` y mínimo definidos; pago parcial de al menos un mínimo y menor que el atraso, fechado dentro del ciclo.
- **Solución recomendada:** Que un pago cuente una sola vez: o la hoja no toca `overdueMonths` y el motor deriva los meses de lo pagado, o se guarda junto a `overdueMonths` el id del pago que ya lo descontó y `debtOverdue` lo excluye de `paid`.
- **Dependencias afectadas:** PagoDeuda, `debtOverdue`, Pasivos, Cheque, «Para gastar», avisos de atraso, `server/verify-overdue-months.js`. Relacionado con PF-AUDIT-028 (atraso sin tope al saldo) y PF-AUDIT-011 (atraso no apartado con cuotas a medida); causa distinta.
- **Riesgo de regresión:** Medio: toca el motor de atraso que usan varias pantallas.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con mínimo $150.00, 4 meses, día 20 y pago de $300.00 hoy: `overdueAmount === 300` · `montoSugerido === "300"` · `paycheck` incluye `debt-od` de $300.00 · el pago total (4→0) sigue limpiando el atraso.
- **Prueba para verificar la corrección:** Extender `server/verify-pago-deuda.js` (hoy solo cubre el pago total y una deuda sin `dueDay`) con el pago parcial de $300.00 y `dueDay: 20`, esperando los tres valores de arriba.
- **Antecedente:** —
- **Puntuación:** financiero 80 · integridad 55 · funcional 70 · frecuencia 45 · experiencia 60 → **64.5**


### PF-AUDIT-107 · Salud de los datos cuenta como «Deuda incompleta» una deuda ya saldada que solo no tiene APR o día límite
- **Categoría:** Lógica de negocio
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`compute`, `dataHealth`, `obligacionesIncompletas`).
- **Archivo y línea:** `server/finance.js:640`, `server/finance.js:1020`, `server/finance.js:1062`, `src/dataHealth.js:75-80`, `src/obligacionesIncompletas.js:41-42`
- **Página o módulo afectado:** Guía › Salud de los datos; aviso de Panorama; Etapas.
- **Descripción:** `incomplete` es verdadero si falta saldo, APR, mínimo o día, sin mirar si el saldo es 0. «Por completar» sí salta las deudas con saldo ≤ 0 («certainly closed»). Hay dos definiciones de «incompleta» para la misma deuda.
- **Evidencia verificable:** Deuda «Tienda (saldada)», saldo $0.00, mínimo $0.00, sin APR ni día.
  ```
  DataHealth: [["deudas-incompletas",1,["Tienda (saldada)"]]] total 1
  Por completar: []
  dashboard incomplete: 1
  ```
- **Comportamiento actual:** Salud de los datos nunca llega a «No hay problemas» y dice «el plan de deudas queda a medias»; Panorama pide «Completa en Pasivos lo que falta de 1 deuda».
- **Comportamiento esperado:** Una deuda con saldo ≤ 0 no cuenta como incompleta, igual que en «Por completar».
- **Causa raíz:** La regla de `finance.js:640` no excluye deudas saldadas.
- **Impacto:** Funcional/UX: aviso permanente que empuja a inventar un APR para una deuda cerrada. Sin efecto en totales.
- **Condiciones en las que ocurre:** Deuda saldada con APR o día vacío.
- **Solución recomendada:** En `finance.js:640`, `incomplete` falso si el saldo no está vacío y es ≤ 0 (salvo `paymentAllocationAmbiguous`).
- **Dependencias afectadas:** Salud de los datos, Panorama, Etapas, pruebas que cuenten `debts.incomplete`.
- **Riesgo de regresión:** Bajo: solo deja de contar deudas saldadas.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con la deuda del ejemplo, Salud de los datos da 0 y `incomplete` da 0 · una deuda con saldo $100.00 sin APR sigue contando · `paymentAllocationAmbiguous` sigue contando.
- **Prueba para verificar la corrección:** Extender `server/verify-data-health.js` con la deuda saldada sin APR ni día (esperar grupo «deudas-incompletas» ausente) y una con saldo $100.00 sin APR (esperar 1).
- **Antecedente:** —
- **Puntuación:** financiero 5 · integridad 25 · funcional 25 · frecuencia 35 · experiencia 35 → **21.5**


### PF-AUDIT-108 · Conciliación: «El disponible es provisional … ($X)» suma ingresos y gastos sin cuenta como si tuvieran el mismo signo
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código inequívoca.
- **Archivo y línea:** `src/Review.jsx:297`, `src/reconciliation.js:72`, `server/financeBalances.js:22-33`
- **Página o módulo afectado:** Revisar › Conciliación.
- **Descripción:** La cifra entre paréntesis suma `Number(t.amount)` de todos los movimientos sin cuenta. `withoutAccount` mezcla ingresos, gastos, ahorro y deuda. El total no es el efecto en el disponible ni otra cifra con sentido.
- **Evidencia verificable:**
  ```
  ({money(withoutAccount.reduce((s,t)=>s+(Number(t.amount)||0),0))})
  ```
  Ingreso sin cuenta de $1,000.00 y gasto sin cuenta de $200.00: el aviso dice «… a 2 movimientos ($1,200.00)»; asignados a una cuenta líquida, el saldo cambia +$800.00 (`accountEffect`: ingreso +, gasto −).
- **Comportamiento actual:** Muestra $1,200.00.
- **Comportamiento esperado:** Mostrar el neto (+$800.00) o separar «entran $1,000.00 · salen $200.00».
- **Causa raíz:** Suma sin signo por sección.
- **Impacto:** Financiero (lectura): se sobrestima cuánto cambia el disponible ($400.00 de diferencia en el ejemplo). Sin efecto en datos.
- **Condiciones en las que ocurre:** Movimientos sin cuenta de secciones distintas.
- **Solución recomendada:** Calcular el neto con `accountEffect(t, false)` o mostrar dos cifras por signo.
- **Dependencias afectadas:** Solo el aviso de Review.jsx.
- **Riesgo de regresión:** Bajo: cambio de una cifra de texto.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con ingreso $1,000.00 y gasto $200.00 sin cuenta, el aviso muestra +$800.00 (o «entran $1,000.00 · salen $200.00») · con solo gastos, muestra el total en negativo o como «salen».
- **Prueba para verificar la corrección:** Extender `server/verify-reconciliation.js` con los dos movimientos del ejemplo, sacando el cálculo del aviso a una función pura y esperando 800 de neto.
- **Antecedente:** —
- **Puntuación:** financiero 20 · integridad 5 · funcional 15 · frecuencia 30 · experiencia 35 → **18.2**

## Agregados en la sexta ronda

### PF-AUDIT-109 · La actualización automática recarga sola y borra formularios a medio llenar que no avisan de su borrador (Capital, Retos, Reglas, Horario de cierre…)
- **Categoría:** Persistencia, sincronización y offline
- **Severidad:** P2
- **Estado de verificación:** Confirmado; lectura de código con un camino sin ambigüedad (`AutoUpdate.jsx` + `draftGuard.js`) y grep de los formularios sin guardia. Falta probar en un iPhone real que el campo ya perdió el foco al volver de otra app.
- **Archivo y línea:** `src/AutoUpdate.jsx:35-43`, `src/AutoUpdate.jsx:72-77`, `src/AutoUpdate.jsx:101-122`, `src/AutoUpdate.jsx:127-141`, `src/AutoUpdate.jsx:163-175`, `src/appUpdate.js:50-56`, `src/draftGuard.js:49-51`, `src/pages/Equity.jsx:70-85`, `src/pages/Equity.jsx:146-148`, `src/pages/Equity.jsx:277-279`, `src/pages/Equity.jsx:371-373`, `src/pages/Equity.jsx:499-501`, `src/simple/Retos.jsx:223`, `src/simple/Retos.jsx:280`, `src/simple/Reglas.jsx:83`, `src/pages/HorarioCierre.jsx:56`, `src/simple/Pasivos.jsx:464`, `src/pages/Deudas.jsx:303`, `src/pages/Mes.jsx:248`, `src/pages/Mes.jsx:564`, `src/simple/MesPlan.jsx:121`, `src/simple/FondeoRapido.jsx:56`, `src/pages/PropFirms.jsx:213-215`, `src/simple/BankStatementCheck.jsx:33`
- **Página o módulo afectado:** Actualización automática del panel publicado; formularios en línea de Capital (ahorro, cuenta de inversión, posición, meta), Retos, Reglas, Ajustes › Horario de cierre, Pasivos y Deudas (crear acreedor), Mes y Plan del mes (crear mes), Fondeo rápido, Prop firms y revisión de estado de cuenta.
- **Descripción:** La regla «no recargar con algo a medio escribir» tiene dos patas: el registro de borradores (`hasUnsaved()`) y el foco en un campo (`hasInteractionSurface()`). Los formularios de la lista nunca llaman `useDraftGuard` ni `setDraft`, así que para la app no tienen borrador. Si además el campo ya no tiene el foco, la recarga va directa con `window.location.reload()`, sin `confirm`, y lo escrito se pierde.
- **Evidencia verificable:** En Capital › Metas escribe nombre y monto meta, toca fuera (el foco pasa a `body`), cambia a otra app más de 60 s y vuelve con una versión nueva publicada. `pageshow`/`focus` llama a `check()`; `autoUpdateDecision({ draft: false })` devuelve `"reload"`; a los 900 ms `defer()` devuelve `false` y:
  ```
  const discardApproved=hasUnsaved();          // false: el formulario no se registró
  if(discardApproved&&!window.confirm(...)) {…} // no pregunta
  window.location.reload();
  ```
  El grep `for f in $(grep -rl "onSubmit\|<form" src --include=*.jsx); do grep -q "useDraftGuard\|setDraft" $f || echo $f; done` lista 13 archivos; quitando `LoginPage` y `ResetHousehold` quedan los 11 de arriba.
- **Comportamiento actual:** La página se recarga sola y los campos vuelven vacíos. Tampoco salta el aviso del navegador al salir, porque `installDraftUnloadGuard` solo escucha cuando hay borrador.
- **Comportamiento esperado:** Igual que Gasto rápido o Captura rápida: mientras un formulario tenga algo escrito, mostrar «Hay una versión nueva… Actualiza cuando termines» (fase `offer`) y no recargar.
- **Causa raíz:** La protección depende de que cada formulario se registre en `draftGuard`; los formularios en línea más viejos no lo hacen. El respaldo por foco solo cubre el campo que sigue enfocado.
- **Impacto:** Funcional: se pierde la captura (no datos ya guardados) de formularios con varias cifras, como valor actual y costo base de una inversión, que justo obligan a ir a la app del bróker a buscarlas. Sin efecto en saldos.
- **Condiciones en las que ocurre:** Panel publicado (no localhost), una versión nueva publicada, formulario en línea con texto, el campo sin foco y una revisión disparada (a los 3 s, al volver visible tras 5 min, con `focus`/`pageshow` tras 60 s o con `online`).
- **Solución recomendada:** Añadir `useDraftGuard(Boolean(campo1 || campo2 || …))` en cada formulario de la lista, como `src/QuickAddFab.jsx:42`. Como red de seguridad, que `AutoUpdate` trate como borrador cualquier `input`/`textarea` visible dentro de un `form` cuyo `value` no esté vacío antes de recargar.
- **Dependencias afectadas:** `AutoUpdate`, `useDayRollover` (también lee `draftGuard`: el cambio de día a las 12:00 AM dejará de remontar esos formularios, efecto deseado), los 11 formularios citados, `server/verify-app-update.js`, `server/verify-auto-update-draft-browser.mjs`, `server/verify-inline-draft-browser.mjs`.
- **Riesgo de regresión:** Bajo: el hook ya existe y está probado; el riesgo es marcar un formulario como sucio cuando solo tiene valores por defecto (por ejemplo, el select de clase de activo) y dejar la actualización en «ofrecer» para siempre.
- **Esfuerzo estimado:** M (uno o dos días)
- **Criterios de aceptación:** Con texto en «Nueva meta» y el foco fuera, una versión nueva muestra el botón «Actualizar» y no recarga · un formulario vacío o recién guardado no frena la recarga · cada archivo con `onSubmit` llama `useDraftGuard` o está en una lista de excepciones justificada (login, reinicio).
- **Prueba para verificar la corrección:** Extender `server/verify-inline-draft-browser.mjs`: abrir Capital, escribir nombre y monto de una meta, `document.activeElement.blur()`, servir HTML con otra huella de assets y disparar `pageshow`; comprobar que aparece el botón «Actualizar» y que no hubo navegación. Añadir en `server/verify-app-update.js` la comprobación por grep de que ningún `.jsx` con `onSubmit` queda sin guardia fuera de la lista de excepciones.
- **Antecedente:** mejoras-existentes-30 #9 y #12 (mismo patrón: formularios sin guardia de borrador en Límites y en Semana y Día).
- **Puntuación:** financiero 15 · integridad 30 · funcional 55 · frecuencia 35 · experiencia 60 → **34.2**


### PF-AUDIT-110 · Widget «Tu meta»: una meta al 99.5 %–99.99 % se da por cumplida y el widget muestra otra
- **Categoría:** Matemática y cálculos financieros
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`metaPrincipal` en Node).
- **Archivo y línea:** `src/ritmoSnapshot.js:116-128`, `src/simple/controlDiario.js:196`, `src/simple/Hoy.jsx:312-313`, `scriptable/PanelMetaWidget.js:44-58`, `scriptable/PanelRitmoWidget.js:148-150`, `server/financeBalances.js:140-141`
- **Página o módulo afectado:** Widget de iPhone «Tu meta», línea de meta del widget «Mi ritmo» y, con el ajuste de sobrante «a la meta», la frase de sobrante en Hoy.
- **Descripción:** `metaPrincipal` promete elegir «la incompleta más cerca de cumplirse». Primero redondea el progreso a entero y después descarta las de 100 %. Una meta al 99.6 % redondea a 100 y se descarta aunque le falte dinero.
- **Evidencia verificable:** Metas «Fondo de emergencia» $996.00 de $1,000.00 (`progressPct` 0.996) y «Laptop» $200.00 de $2,000.00 (0.1):
  ```
  {"nombre":"Laptop","actual":200,"objetivo":2000,"pct":10,"falta":1800,"fecha":null}
  ```
  El código: `pct=Math.min(100,Math.max(0,Math.round(pctRaw*100)))` y luego `.filter(m=>m.pct<100)`.
- **Comportamiento actual:** El widget dice «Laptop 10 % · Faltan $1,800.00 de $2,000.00». Hoy sugiere mandar el sobrante a «Laptop».
- **Comportamiento esperado:** «Fondo de emergencia 99 % · Faltan $4.00 de $1,000.00». El 100 % solo cuando `falta` es $0.00, igual que la app (`progressPct < 1` y `remaining > 0` en `financeBalances.js`).
- **Causa raíz:** El filtro usa el porcentaje redondeado en vez del progreso real.
- **Impacto:** Funcional y de motivación: se esconde justo la meta a punto de lograrse (los últimos $5.00 de cada $1,000.00) y el sobrante del día se sugiere para otra meta. No cambia saldos.
- **Condiciones en las que ocurre:** Una meta con progreso de 99.5 % o más y menos de 100 %.
- **Solución recomendada:** Filtrar por `pctRaw < 1` (o `falta > 0`) y mostrar `Math.min(99, Math.floor(pctRaw * 100))` mientras falte dinero.
- **Dependencias afectadas:** `ritmoSnapshot` (snapshot que lee Scriptable y la notificación inteligente), `controlDiario.sobranteHoy`, Hoy, `server/verify-ritmo-snapshot.js`, `server/verify-ritmo-push.js` (cambio material de la meta). Otro fallo de widget, de causa distinta: PF-AUDIT-015.
- **Riesgo de regresión:** Bajo: un solo filtro y un redondeo; las metas cumplidas siguen fuera.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** El caso de arriba devuelve «Fondo de emergencia», `pct` 99 y `falta` 4 · una meta con $1,000.00 de $1,000.00 sigue fuera · una meta al 99.4 % sigue mostrando 99 %.
- **Prueba para verificar la corrección:** Extender `server/verify-ritmo-snapshot.js` con `metaPrincipal` sobre las dos metas del ejemplo y una tercera cumplida; esperar «Fondo de emergencia», `pct` 99, `falta` 4.
- **Antecedente:** —
- **Puntuación:** financiero 15 · integridad 10 · funcional 35 · frecuencia 15 · experiencia 35 → **19.8**


### PF-AUDIT-111 · Excel exportado: el APR sale como fracción (0.2499), la hora en 24 h y la fecha de cada exclusión en UTC
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`buildWorkbook` en Node y lectura del libro con ExcelJS).
- **Archivo y línea:** `server/export.js:3-17`, `server/export.js:34`, `server/export.js:47`, `server/export.js:63`, `server/export.js:69-71`, `server/export.js:73-77`, `src/TusDatos.jsx:35-37`, `src/format.js:64-76`
- **Página o módulo afectado:** Ajustes › Datos y respaldo y Guía › «Descargar Excel» (hojas Resumen, Deudas, Movimientos, Revisión exclusiones y Simulador).
- **Descripción:** El libro copia los valores internos tal cual. `addSheet` no fija `numFmt` en ninguna columna. El APR se guarda como fracción, así que en Excel se lee 0.2499. La hora sale «14:30:00» y el «Registro de decisión» de cada exclusión sale en ISO UTC.
- **Evidencia verificable:** Deuda «Visa» con saldo $1,000.00 y APR 24.99 %, un gasto con hora 14:30 y una exclusión de duplicado:
  ```
  ["APR promedio",0.2499]
  ["Visa",null,null,1000,0.2499,50,15,0,20.83,"Pendiente",0,1,1,"2027-01-15"]
  [1,"Visa",1000,0.2499,50,27,"Mar-2029",306.93,27,"Mar-2029",306.93]
  ["Dic-2026","plan",4,"variable","Comida","2026-12-28",20,null,"",null,"14:30:00",""]
  ["Excluido de los totales",1,2,"Comida","2026-12-28",20,"dup","2026-12-30T15:22:27.564Z",""]
  ```
- **Comportamiento actual:** En Excel aparece «0.2499» (parece 0.25 %) en Resumen, Deudas y Simulador; la hora «14:30:00»; y una exclusión hecha a las 10:22 AM en Pensilvania se lee «15:22».
- **Comportamiento esperado:** APR con formato `0.00%` («24.99 %»), hora «2:30 PM» y fecha y hora locales legibles, como en el panel.
- **Causa raíz:** El export no aplica presentación: ni formato de porcentaje ni `hora12` ni conversión de la marca UTC a la hora local.
- **Impacto:** Lectura equivocada del APR y de la hora al revisar o compartir el Excel. No cambia ningún dato.
- **Condiciones en las que ocurre:** Siempre que se descarga el Excel con deudas, movimientos con hora o exclusiones.
- **Solución recomendada:** En `export.js`, fijar `numFmt = "0.00%"` en la celda «APR promedio» y en las columnas APR de Deudas y Simulador. Pasar `txn.time` por `hora12` y `e.at` a texto local con «AM/PM» (o a celda Date con `numFmt "d mmm yyyy h:mm AM/PM"`).
- **Dependencias afectadas:** `server/export.js` (lo usan `/api/export.xlsx` y `TusDatos.jsx` en el navegador). Mismo tema de hora que PF-AUDIT-075 y PF-AUDIT-094; otros fallos del export: PF-AUDIT-045 y PF-AUDIT-067.
- **Riesgo de regresión:** Bajo: solo cambia formato y texto de celdas; quien lea el número del APR con fórmulas sigue viendo 0.2499 como valor.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Las celdas de APR tienen `numFmt` `0.00%` · la columna Hora dice «2:30 PM» · «Registro de decisión» muestra la hora local con AM/PM · los montos no cambian.
- **Prueba para verificar la corrección:** Extender `server/verify-tus-datos.js` (o un caso nuevo junto a `server/verify-csv.js`): generar el libro con la deuda y el gasto del ejemplo, releerlo con ExcelJS y comprobar `numFmt` de las columnas APR, la hora «2:30 PM» y que «Registro de decisión» no termine en «Z».
- **Antecedente:** —
- **Puntuación:** financiero 10 · integridad 5 · funcional 25 · frecuencia 15 · experiencia 35 → **15.0**


### PF-AUDIT-112 · Vistas guardadas no guardan ni restablecen los widgets ocultos de Cuentas ni los grupos cerrados de Estructura
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; reproducido con datos inventados sobre el código real (`capture`/`restore` de `views.js` en Node).
- **Archivo y línea:** `src/views.js:7-8`, `src/views.js:17-22`, `src/views.js:38-53`, `src/accountWidgetPrefs.js:5`, `src/pages/estructuraCuentas.js:218`, `src/Views.jsx:46`, `src/Views.jsx:60`
- **Página o módulo afectado:** Ajustes › Vistas guardadas (Guardar, Aplicar, «Restablecer presentación actual»); Cuentas (widgets) y Estructura de cuentas (grupos cerrados).
- **Descripción:** El texto dice «Incluye paneles, columnas, colores y densidad». Pero la lista blanca `allowed` solo acepta el acomodo del tablero, las prefs de UI y los prefijos de paneles y tablas. Las claves de widgets de Cuentas y de grupos cerrados de Estructura quedan fuera. Una vista no las guarda y «Restablecer» no las toca.
- **Evidencia verificable:** Almacenamiento con `panel-financiero-account-widgets-v1 = {"hidden":["cash-today","distribution"]}` y prefs de UI:
  ```
  captured keys: [ 'panel-financiero-ui-prefs-v1' ]
  after 'Restablecer presentación': {"hidden":["cash-today","distribution"]} null
  ```
- **Comportamiento actual:** Aplicar una vista o «Restablecer presentación actual» deja «Efectivo y banco hoy» y «Distribución por tipo» ocultos.
- **Comportamiento esperado:** La vista incluye y restablece los widgets de Cuentas y los grupos cerrados de Estructura, o el texto dice qué no incluye.
- **Causa raíz:** La lista blanca de `views.js` se escribió antes de que existieran esas dos preferencias.
- **Impacto:** Funcional menor: un widget ocultado no vuelve con «Restablecer», y la vista guardada no reproduce Cuentas. Sin pérdida de datos.
- **Condiciones en las que ocurre:** Quien oculta widgets de Cuentas o cierra grupos en Estructura y luego usa Vistas guardadas.
- **Solución recomendada:** Añadir `ACCOUNT_WIDGET_PREFS_KEY` y `CERRADOS_KEY` a `allowed` en `views.js`, y comprobar que el ámbito patrimonial las lee con `presentationKey` como las demás.
- **Dependencias afectadas:** `views.js`, `Views.jsx`, `accountWidgetPrefs.js`, `estructuraCuentas.js`, `server/verify-presentation-scope.js`, `server/verify-account-widget-prefs.js`.
- **Riesgo de regresión:** Bajo: al aplicar una vista vieja sin esas claves, la preferencia actual se borra (el «reemplazar» ya funciona así) y los widgets vuelven a verse.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** `capture` devuelve las claves de widgets de Cuentas y de grupos cerrados · «Restablecer presentación actual» deja `hidden: []` · el ámbito patrimonial sigue separado del actual.
- **Prueba para verificar la corrección:** Extender `server/verify-presentation-scope.js` con el almacenamiento del ejemplo: `capture` incluye `panel-financiero-account-widgets-v1` y `panel-financiero-estructura-cerrados-v1`, y tras `restore(store, {})` ninguna de las dos queda.
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 10 · funcional 30 · frecuencia 15 · experiencia 30 → **13.8**


### PF-AUDIT-113 · El historial de cambios de pagos dice «Se guarda solo en este navegador», pero se sincroniza con el hogar
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código (texto del componente y fusión de `cycleHistory` en la sincronización).
- **Archivo y línea:** `src/CycleLog.jsx:13`, `src/sync/merge.js:509-523`, `src/clientModel.js:266`, `src/clientStore.js:301`
- **Página o módulo afectado:** Ajustes › «Últimos 30 cambios que hiciste a mano en pagos».
- **Descripción:** El texto afirma que el historial es local. Pero `cycleHistory` es parte del modelo del hogar: cuenta como dato del hogar y la sincronización la fusiona entre aparatos, con tope de 30 entradas. Un cambio de fechas hecho en el iPhone aparece, y se puede revertir, en la computadora.
- **Evidencia verificable:**
  ```
  <p>Se guarda solo en este navegador. Si importas un archivo JSON, esta lista se reemplaza.</p>
  ...
  const theirs = Array.isArray(remote?.cycleHistory) ? remote.cycleHistory : null;
  return { ...merged, cycleHistory: all.slice(0, 30) };
  ```
- **Comportamiento actual:** La pantalla dice que el historial vive solo en este navegador.
- **Comportamiento esperado:** «Se sincroniza con tu hogar y guarda los últimos 30 cambios. Si importas un archivo JSON, esta lista se reemplaza.»
- **Causa raíz:** Texto de cuando el historial vivía solo en localStorage; #173 lo pasó a la nube y no se actualizó.
- **Impacto:** De confianza: la persona puede creer que no puede revertir desde otro aparato, o que borrar los datos del navegador borra el historial.
- **Condiciones en las que ocurre:** Siempre que se abre la sección.
- **Solución recomendada:** Corregir el texto de `CycleLog.jsx:13`.
- **Dependencias afectadas:** Solo `CycleLog.jsx`. Relacionado con la documentación desactualizada de PF-AUDIT-078 (otro texto viejo).
- **Riesgo de regresión:** Bajo: solo texto.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** El texto ya no dice «solo en este navegador» · dice que se sincroniza y el tope de 30 · se conserva la advertencia de importar JSON.
- **Prueba para verificar la corrección:** Extender `server/verify-tus-datos.js` (prueba de textos de Ajustes) con una lectura de `src/CycleLog.jsx` que no contenga «solo en este navegador» y sí «sincroniza».
- **Antecedente:** AUDITORIA.md B8 y B10 (arreglados en #173: desde entonces `cycleHistory` viaja con la nube y con el JSON; el texto quedó viejo).
- **Puntuación:** financiero 0 · integridad 5 · funcional 10 · frecuencia 20 · experiencia 20 → **8.2**


### PF-AUDIT-114 · Estructura de cuentas: tocar una cuenta con identidad por confirmar dice que la tabla de Cuentas está quitada, aunque esté visible
- **Categoría:** UI/UX y calidad visual
- **Severidad:** P3
- **Estado de verificación:** Confirmado; lectura de código (ancla de la fila, `onJump` y mensaje de Estructura).
- **Archivo y línea:** `src/pages/Cuentas.jsx:73-81`, `src/pages/Cuentas.jsx:207-213`, `src/pages/Cuentas.jsx:305`, `src/pages/EstructuraCuentas.jsx:162-168`
- **Página o módulo afectado:** Cuentas › Estructura de cuentas (enlace del nombre de cada cuenta).
- **Descripción:** La fila de la tabla solo lleva `id="cuenta-N"` si su id es único (`accountIdentity.anchor`). Una cuenta con id repetido se pinta en Estructura con «Identidad por confirmar · banco bloqueado». Al tocar su nombre, `onJump` no encuentra la fila, devuelve `false` y Estructura muestra el único mensaje que tiene para ese caso.
- **Evidencia verificable:** Dos cuentas con `id: 3`. En Estructura, tocar la primera:
  ```
  <tr ... id={accountIdentity.anchor(account)?`cuenta-${account.id}`:undefined} ...>
  const row = mainRef.current?.querySelector(`#cuenta-${accountId}`);  // null
  if (!row) return false;
  if (!onJump(account.id)) { setUndo(null); setStatus("La tabla de Cuentas está quitada de la vista. Agrégala desde Distribución de paneles para ver esta cuenta."); }
  ```
- **Comportamiento actual:** Manda a «Distribución de paneles» a reponer una tabla que ya está en pantalla.
- **Comportamiento esperado:** Bajar a la fila (marcada con `data-account-identity-uncertain`) o decir «Esta cuenta tiene la identidad por confirmar; revísala en la tabla de Cuentas».
- **Causa raíz:** `onJump` devuelve `false` por dos causas distintas (no hay tabla o la fila no tiene ancla) y Estructura solo conoce la primera.
- **Impacto:** Instrucción equivocada justo cuando hay un problema de datos que revisar. Sin efecto en saldos.
- **Condiciones en las que ocurre:** Cuentas con id repetido o sin id, típicamente tras importar o tras choques de sincronización.
- **Solución recomendada:** Que `onJump` devuelva un motivo (`"sin-tabla"` o `"sin-ancla"`) y que el mensaje dependa de él; o dar a la fila ambigua un id propio (por índice) y saltar a ella.
- **Dependencias afectadas:** `Cuentas.jsx`, `EstructuraCuentas.jsx`, `server/verify-estructura-cuentas.js`.
- **Riesgo de regresión:** Bajo: solo cambia el valor de retorno de un callback local y el texto del aviso.
- **Esfuerzo estimado:** S (una tarde)
- **Criterios de aceptación:** Con dos cuentas `id: 3`, tocar su nombre en Estructura no menciona «quitada de la vista» · con la tabla quitada de verdad, el mensaje actual sigue saliendo · una cuenta normal sigue bajando a su fila.
- **Prueba para verificar la corrección:** Extender `server/verify-estructura-cuentas.js` con el caso de dos cuentas `id: 3`: el motivo de `onJump` es «sin-ancla» y el texto elegido no contiene «quitada de la vista».
- **Antecedente:** —
- **Puntuación:** financiero 0 · integridad 10 · funcional 20 · frecuencia 5 · experiencia 25 → **9.8**
