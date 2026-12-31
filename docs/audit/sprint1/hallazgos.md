# Auditoría maestra · Sprint autónomo I (30 dic 2026)

- **Base:** `main` 8d8fc2f (210 suites en verde, 84 s). **Hallazgos confirmados: 96** (más 2 ids que quedan como duplicados para no renumerar) (no se inventó ninguno para llegar a 100).
- **Fuentes:** 80 hallazgos de la auditoría paralela «Auditoría profunda del panel financiero» (rama `claude/auditoria-profunda-100`, borradores en `docs/audit/_borrador/` de esa rama; su informe final está en `docs/audit/master-audit-100.md` con ids PF-AUDIT, sobre a8a6fb8) y 18 de este sprint (17 de dos investigaciones nuevas, matemática II e integridad de datos, y 1 encontrado al corregir). Un duplicado se fusionó antes de numerar; otros dos quedan marcados «Duplicado de» para no cambiar ids ya citados en PR. Cada fila nombra su borrador de origen; ahí están los scripts y salidas completas.
- **Navegador:** este entorno no tiene Chromium; lo visual y lo móvil se revisó leyendo código. Está marcado así en cada hallazgo de UI.
- **Estado de sprint:** `Abierto`, `Corregido (#PR)` con prueba que falla en main, o `Parcial`.

## Distribución

| Severidad | Cantidad |
|---|---|
| P0 | 2 |
| P1 | 17 |
| P2 | 43 |
| P3 | 34 |

| Área | Cantidad |
|---|---|
| Integridad de datos | 15 |
| Integración | 14 |
| Lógica de negocio | 13 |
| Matemática | 11 |
| Persistencia y sincronización | 11 |
| Testing | 8 |
| Arquitectura | 7 |
| UI/UX | 5 |
| Defensivo y privacidad | 5 |
| Responsive | 3 |
| Backend | 2 |
| Rendimiento | 2 |

## Índice

«Informe unido» es el id del mismo problema en `docs/audit/master-audit-100.md` (unido en #714). Vacío: hallazgo que ese informe no tiene.

| ID | Informe unido | Sev | Área | Hallazgo | Estado |
|---|---|---|---|---|---|
| AUD-031 | PF-AUDIT-003 | P0 | Integración | Renombrar una categoría de gastos renombra también los pagos de deuda con ese nombre y los despega de la deuda | Corregido (#715, unido) |
| AUD-048 | PF-AUDIT-002 | P0 | Persistencia y sincronización | Subida confirmada en el servidor pero con respuesta perdida + edición posterior duplica deudas, renglones d… | Corregido (#717, unido); sin creationId en deudas/renglones sigue abierto (AUD-051) |
| AUD-001 | PF-AUDIT-001 | P1 | Matemática | Pagar una deuda baja el patrimonio neto por el monto pagado (doble conteo hasta que el usuario reescribe el… | Corregido (#713, unido); el total de Pasivos sigue con el saldo guardado |
| AUD-004 | PF-AUDIT-004 | P1 | Integración | Pagar la tarjeta con una transferencia (Cuentas) baja lo que debe la cuenta-tarjeta pero la deuda del mismo… | Abierto |
| AUD-005 | PF-AUDIT-001 | P1 | Integración | Simulador y plazos proyectan desde el saldo antes del pago del mes: un pago registrado no cambia la fecha d… | Corregido (#713, unido) |
| AUD-007 | PF-AUDIT-028 | P1 | Matemática | Atraso, pago sugerido y reserva de Cheque no se limitan al saldo: sugiere pagar $200 de una deuda de $30 y … | Corregido (#712, unido) |
| AUD-008 | PF-AUDIT-023 | P1 | Matemática | Cheque/pronóstico reservan el mínimo de cada deuda 13 meses seguidos aunque la deuda se liquide antes | Corregido (#712, unido) |
| AUD-014 | PF-AUDIT-008 | P1 | Matemática | Un ingreso (reembolso/abono) anotado en una cuenta tarjeta AUMENTA lo que se debe y cuenta como ingreso del… | Corregido (#724) |
| AUD-032 | PF-AUDIT-010 | P1 | Lógica de negocio | Un gasto variable/fijo/ahorro con el mismo nombre que una deuda cuenta como pago de esa deuda | Decidido, bloque 2 |
| AUD-033 | PF-AUDIT-003 | P1 | Integridad de datos | Renombrar una deuda renombra categorías, renglones de presupuesto y gastos de OTRAS secciones con el mismo … | Corregido (#715, unido) |
| AUD-034 | PF-AUDIT-009 | P1 | Integración | Renombrar un renglón de Presupuesto/Límites deja sus gastos huérfanos («sin línea») y el renglón en $0 | Corregido (#715, unido) |
| AUD-035 | PF-AUDIT-001 | P1 | Integración | Pagar una deuda baja el Patrimonio neto: el efectivo baja pero «Deudas» no | Duplicado de AUD-001 |
| AUD-037 | PF-AUDIT-014 | P1 | Integridad de datos | Borrar el pago de un previsto y anotar otro gasto vuelve a marcar el previsto como pagado (id reutilizado) | Corregido (#716, unido) |
| AUD-042 | PF-AUDIT-025 | P1 | Integración | Topes de día/semana huérfanos al borrar el renglón (o la categoría): siguen en Hoy, no se pueden quitar y b… | Corregido (#721, unido) |
| AUD-045 | PF-AUDIT-029 | P1 | Integración | La ventana de «Próximos N días» (ajuste `windowDays`) recorta en silencio Hoy, el Calendario, la Liquidez d… | Corregido (#728) |
| AUD-052 | PF-AUDIT-013 | P1 | Persistencia y sincronización | «Reemplazar todo» (importar JSON) se une con la nube en vez de reemplazarla cuando el aparato está atrasado | Corregido (#727) |
| AUD-058 | PF-AUDIT-006 | P1 | Integridad de datos | Reimportar un extracto que empieza (o termina) el mismo día que el anterior duplica el movimiento cuyo text… | Corregido (#725) |
| AUD-061 |  | P1 | Persistencia y sincronización | Dos reemplazos seguidos (restaurar copia o importar JSON) borran para siempre el trabajo de hoy | Corregido (#720, unido) |
| AUD-062 |  | P1 | Integridad de datos | Borrar el mes elegido en «Mes» deja el panel sin mes activo y hace que el JSON descargado ya no se pueda im… | Corregido (#718, unido) |
| AUD-080 | PF-AUDIT-022 | P1 | Testing | La suite verde fija el patrimonio neto equivocado: 257 aserciones de verify-finance-centavos codifican el d… | Corregido (#713, unido) |
| AUD-002 | PF-AUDIT-024 | P2 | Matemática | «Mínimos» de deudas saldadas siguen contando en el ratio deuda/ingreso, la alerta del 36% y Detalle | Corregido (#712, unido) |
| AUD-003 | PF-AUDIT-064 | P2 | Matemática | Alerta «Gasto del mes por encima del ingreso» se dispara con gasto == ingreso (suma en coma flotante) | Corregido (#712, unido) |
| AUD-006 | PF-AUDIT-027 | P2 | Matemática | «Meses para liquidar» de Pasivos usa el pago de este mes como si se repitiera cada mes (abono puntual o pag… | Corregido (#713, unido) |
| AUD-009 | PF-AUDIT-026 | P2 | Integración | Pronóstico 30/60/90 y Cheque no apartan el pago extra mensual que el Simulador da por hecho | Decidido, bloque 2 |
| AUD-015 | PF-AUDIT-018 | P2 | Lógica de negocio | «Disponible» (Hoy/Para gastar) resta «Gastos hasta cobrar» guardado y también cada gasto que ya anotas: lo … | Abierto |
| AUD-017 | PF-AUDIT-051 | P2 | Lógica de negocio | Patrones: un gasto con emoción (p. ej. Feliz) en un día marcado «planeado» cuenta como impulso en categoría… | Abierto |
| AUD-018 | PF-AUDIT-021 | P2 | Integración | Movimientos/Detalle «Promedio de N meses» y «N meses cerraron con flujo negativo» incluyen el mes en curso:… | Corregido (#739) |
| AUD-019 | PF-AUDIT-031 | P2 | Integración | «Semana: Lunes a domingo» (Ajustes del ritmo) no cambia el «Presupuesto por semana» de Hoy ni el del widget… | Bloque 2 (esfuerzo M, toca la cifra principal de Hoy) |
| AUD-021 | PF-AUDIT-015 | P2 | Integración | Widget y aviso push «deuda vence en 3 días» señalan una deuda ya pagada este ciclo (y tapan la que sí está … | Corregido (#730) |
| AUD-022 |  | P2 | Matemática | «Presupuesto diario del plan» (Detalle) baja con cada gasto de hoy; Hoy usa otra fórmula y no | Corregido (#736) |
| AUD-023 |  | P2 | Lógica de negocio | «¿Alcanza el saldo?» (Presupuesto por cuenta) da «sí» aunque un gasto ya anotado con fecha futura vaya a de… | Corregido (#733) |
| AUD-024 |  | P2 | Matemática | Fondo de exactamente 13 semanas sale «13.0 / 13 semanas · pendiente» (coma flotante) y el objetivo del fond… | Corregido (#732) |
| AUD-025 |  | P2 | Lógica de negocio | Etapas: el gasto semanal (y con él las semanas de fondo) se anula si alguna de las 4 semanas no tiene ingre… | Decidido, bloque 2 |
| AUD-026 |  | P2 | Lógica de negocio | «Meta principal» (widget, notificaciones y sobrante «a tu meta») elige metas pausadas o provisionales, y de… | Corregido (#730) |
| AUD-036 | PF-AUDIT-004 | P2 | Integración | Transferir a la tarjeta ligada a una deuda no cuenta como pago: Próximos sigue cobrando y el patrimonio baja | Duplicado de AUD-004 |
| AUD-038 | PF-AUDIT-019 | P2 | Integración | Los recurrentes («Repetir cada mes») no aparecen en Próximos, Pagos fijos, Calendario ni Liquidez | Abierto |
| AUD-041 | PF-AUDIT-020 | P2 | Integridad de datos | Borrar una deuda deja sus previstos y pagos sueltos vivos; una deuda nueva con el mismo nombre hereda todo … | Abierto |
| AUD-043 | PF-AUDIT-042 | P2 | UI/UX | «Ocultar 24 h» y «Marcar leído» se pierden a medianoche en avisos cuyo texto no cambió (Cobro, Semana, Liqu… | Corregido (#741) |
| AUD-044 | PF-AUDIT-034 | P2 | Integración | Hoy «Lo próximo» muestra $0 (o solo lo que falta apartar) para un previsto ya apartado, y lo pone delante d… | Corregido (#756) |
| AUD-046 | PF-AUDIT-038 | P2 | Integración | Con estrategia «Bola de nieve» guardada, la señal «Avance en la deuda» sigue diciendo «Foco <mayor APR>» (y… | Abierto |
| AUD-047 | PF-AUDIT-037 | P2 | Persistencia y sincronización | Borrar (en el navegador) una deuda/renglón/categoría/mes/pago suelto que ya no existe «funciona», dice «Se … | Corregido (#742) |
| AUD-049 | PF-AUDIT-032 | P2 | Persistencia y sincronización | Reglas del banco y topes (listas sin id) editados en dos aparatos: se descarta toda la lista de la nube | Abierto |
| AUD-050 | PF-AUDIT-033 | P2 | Integridad de datos | Renombrar una categoría en un aparato y anotar con el nombre viejo en el otro deja movimientos huérfanos si… | Abierto |
| AUD-053 | PF-AUDIT-040 | P2 | Persistencia y sincronización | Con el almacenamiento casi lleno, guardar falla aunque la copia «base» de sincronización (otro hogar entero… | Abierto |
| AUD-054 | PF-AUDIT-012 | P2 | Lógica de negocio | Extracto de tarjeta Chase (columna «Type»): todos los pagos a la tarjeta se descartan como «el signo contra… | Corregido (#746) |
| AUD-055 | PF-AUDIT-050 | P2 | Integridad de datos | Importar JSON acepta `name`/`notes`/`method` de movimientos con cualquier tipo y tamaño; un nombre numérico… | Corregido (#753) |
| AUD-056 | PF-AUDIT-052 | P2 | Persistencia y sincronización | «Usar lo descartado» pisa un valor más nuevo: el aviso sigue diciendo «Quedó $10» aunque el dato ya vale $30 | Corregido (#743) |
| AUD-057 | PF-AUDIT-045 | P2 | Responsive | Excel y CSV sueltan el archivo (revokeObjectURL) enseguida; en iPhone la descarga puede salir vacía o falla… | Corregido (#740) |
| AUD-063 |  | P2 | Persistencia y sincronización | El servidor (SQLite) pierde en silencio los cierres de patrimonio, el horario de cierre, el historial de cu… | Abierto |
| AUD-064 |  | P2 | Integridad de datos | Se puede borrar una cuenta que usa una transferencia prevista, y la cuenta nueva siguiente hereda ese previ… | Corregido (#716, unido) |
| AUD-066 |  | P2 | Integridad de datos | Importar JSON acepta transferencias rotas: una sola pata (dinero que aparece), patas con montos distintos, … | Abierto |
| AUD-067 |  | P2 | Integridad de datos | Importar JSON acepta valores que la app rechaza al escribir (nombres de deuda repetidos, negativos, fechas … | Abierto |
| AUD-069 | PF-AUDIT-049 | P2 | Testing | Un fallo con origen «trazabilidad» bloquea la subida de TODO el registro de fallos a la nube | Ya corregido en main (0e39726) |
| AUD-070 | PF-AUDIT-074 | P2 | Defensivo y privacidad | La redacción de fallos deja pasar montos enteros, nombres y tokens no-JWT; en `pila` el mensaje va casi sin… | Parcial (#757: pila y tokens; faltan nombres) |
| AUD-071 | PF-AUDIT-057 | P2 | Persistencia y sincronización | Restaurar una versión guardada anterior a una suscripción (o a un pago parcial vinculado) falla siempre, co… | Abierto |
| AUD-072 | PF-AUDIT-073 | P2 | Defensivo y privacidad | Al cerrar sesión el aparato sigue suscrito a los avisos push de la cuenta anterior, y otra cuenta no puede … | Corregido (#759) |
| AUD-073 | PF-AUDIT-048 | P2 | Backend | La guardia de migraciones no ata el sí a un contenido: tras poner «migracion-aprobada», commits nuevos al m… | Abierto |
| AUD-081 | PF-AUDIT-035 | P2 | Testing | 21 suites de navegador (cuota llena, varias pestañas, atomicidad de captura, accesibilidad…) nunca corren e… | Abierto |
| AUD-082 | PF-AUDIT-017 | P2 | Testing | Un fallo al guardar se pierde sin aviso si otra acción entra en la cola antes de que se muestre | Corregido (#749) |
| AUD-083 | PF-AUDIT-043 | P2 | Testing | Un solo ErrorBoundary para toda la app: si falla un widget de Hoy (pantalla de inicio), en el iPhone instal… | Parcial (#760: salida desde Hoy; faltan bordes por pantalla) |
| AUD-085 | PF-AUDIT-046 | P2 | Rendimiento | Cada guardado relee, re-serializa y recalcula el hogar entero: el costo crece lineal con el historial y los… | Abierto |
| AUD-092 | PF-AUDIT-047 | P2 | Rendimiento | El arranque carga 1.59 MB de JS (507 KB gzip) y 461 KB de CSS en un solo bloque, incluidas pantallas raras … | Abierto |
| AUD-097 | PF-AUDIT-061 | P2 | Integridad de datos | Doble toque en «Agregar ingreso» / «+ Agregar a …» del Mes crea dos filas vacías (botones sin bloqueo) | Corregido (#719, unido) |
| AUD-098 |  | P2 | Testing | La prueba de actualización real falla por carrera desde #710: cuenta archivos que la app precarga en segund… | Corregido (#722, unido) |
| AUD-010 | PF-AUDIT-059 | P3 | Lógica de negocio | Con APR empatado, «Mayor APR · conviene pagarla primero» señala otra deuda distinta de la que ataca el Simu… | Corregido (#712, unido) |
| AUD-011 | PF-AUDIT-027 | P3 | Matemática | Plazo de Pasivos (57.5 meses) y del Simulador (58 meses) no coinciden para la misma deuda con solo el mínimo | Abierto |
| AUD-012 | PF-AUDIT-056 | P3 | UI/UX | Simulador: cuando un mínimo no cubre el interés, «Solo mínimo» y «Ahorro» dan una razón equivocada | Abierto |
| AUD-013 |  | P3 | Lógica de negocio | Día de cobro sugerido cae en feriado bancario (vie 1-ene-2027, vie 25-dic-2026) sin ajuste ni aviso | Abierto |
| AUD-016 | PF-AUDIT-055 | P3 | Matemática | Futuro › Planificar: «Previsto», «Ya apartado» y «Falta apartar» no cuadran entre sí (distinto universo y s… | Abierto |
| AUD-020 | PF-AUDIT-050 | P3 | Integridad de datos | Montos y APR guardados como texto (restaurar copia/nube sin normalizar) se leen distinto en cada módulo: in… | Abierto |
| AUD-027 |  | P3 | Lógica de negocio | Mismo renglón, dos semáforos: Presupuesto avisa al 90 % (y también en fijos); Organizar/Topes avisa al 80 %… | Decidido, bloque 2 |
| AUD-028 |  | P3 | Lógica de negocio | Tope de día/semana y tope del mes cuentan distinto el mismo gasto cuando la sección no coincide | Abierto |
| AUD-029 |  | P3 | Integridad de datos | Cambiar la cadencia o el monto de un recurrente deja los borradores pendientes de la regla vieja (5 «semana… | Corregido (#737) |
| AUD-030 |  | P3 | Lógica de negocio | «Semana» significa cinco cosas distintas; solo Presupuesto/Movimientos usa la unidad base 1-7/8-14/15-21/22… | Abierto |
| AUD-039 | PF-AUDIT-051 | P3 | Lógica de negocio | Hábito (Hoy) ignora las emociones de los gastos; Patrones sí las cuenta como impulso | Abierto |
| AUD-040 |  | P3 | Integración | Suscripciones (PRs #700-#705) no tienen ninguna superficie y no se enteran de cambios en cuentas/categorías | Abierto |
| AUD-051 | PF-AUDIT-058 | P3 | Integridad de datos | Crear la misma categoría en dos aparatos sin conexión deja dos categorías con el mismo nombre y grupo | Abierto |
| AUD-059 | PF-AUDIT-067 | P3 | UI/UX | El CSV exportado no lleva BOM: Excel muestra «SecciÃ³n», «MÃ©todo» y nombres con tildes/ñ rotos | Corregido (#740) |
| AUD-060 | PF-AUDIT-078 | P3 | Arquitectura | docs/RESTAURAR.md: dice «tres copias» y lista cuatro, y nombra un botón que no existe («Descargar respaldo … | Abierto |
| AUD-065 |  | P3 | Integridad de datos | Las vistas guardadas de Movimientos se re-enganchan a otra cuenta u otro mes después de borrar y crear | Corregido (#738) |
| AUD-068 |  | P3 | Persistencia y sincronización | Sin IndexedDB, un hogar de más de ~1.5 MB se queda sin copias automáticas, sin aviso | Abierto |
| AUD-074 | PF-AUDIT-079 | P3 | Defensivo y privacidad | Cualquier cuenta (registro abierto, A13) puede hacer que la Edge Function `ritmo-push` haga POST a una URL … | Abierto |
| AUD-075 | PF-AUDIT-069 | P3 | Backend | `ritmo-push` decide el rol leyendo el JWT sin verificarlo, y no reconoce las claves nuevas `sb_secret_…`: o… | Abierto |
| AUD-076 | PF-AUDIT-083 | P3 | Defensivo y privacidad | La CSP deja conectar a cualquier proyecto `*.supabase.co`, no solo al del panel | Abierto |
| AUD-077 | PF-AUDIT-082 | P3 | Defensivo y privacidad | El token del widget revela nombres y saldos de deudas y metas, aunque la migración y la doc dicen «solo tot… | Abierto |
| AUD-078 | PF-AUDIT-066 | P3 | Persistencia y sincronización | Un hogar grande choca con el tope de 4 MB de la nube antes que con el del navegador, sin aviso previo y con… | Parcial (#744: mensaje; falta aviso previo) |
| AUD-079 | PF-AUDIT-078 | P3 | Arquitectura | supabase/README.md no registra las 4 últimas migraciones | Abierto |
| AUD-084 | PF-AUDIT-065 | P3 | Testing | Mensajes de la nube en inglés crudo: 7 errores del RPC y los fallos de red al restaurar llegan tal cual a l… | Corregido (#744) |
| AUD-086 | PF-AUDIT-078 | P3 | Arquitectura | TECH_DEBT/ARCHITECTURE/DATABASE/TESTING dicen cosas que ya no son ciertas (TD11 «sin linter ni tipos», tama… | Abierto |
| AUD-087 | PF-AUDIT-068 | P3 | Arquitectura | El chequeo de tipos no mira la UI ni los nulos: 139 archivos .jsx y todo .mjs quedan fuera, sin strictNullC… | Abierto |
| AUD-088 | PF-AUDIT-077 | P3 | Testing | Prueba que no puede fallar: «client requires replace» lanza y atrapa su propio error sin llamar al almacén | Abierto |
| AUD-089 | PF-AUDIT-084 | P3 | Arquitectura | Código muerto con pruebas propias: src/strategicScenarios.js (101 líneas) y otras exportaciones sin ningún … | Abierto |
| AUD-090 | PF-AUDIT-071 | P3 | Arquitectura | (prior TD8, sigue vigente) Los dos almacenes ya divergen: el servidor local crea movimientos, cuentas, deud… | Abierto |
| AUD-091 | PF-AUDIT-075 | P3 | UI/UX | Centro de avisos muestra la hora de regreso de un aviso oculto en formato 24 h | Abierto |
| AUD-093 | PF-AUDIT-072 | P3 | Responsive | Tres campos de dinero abren el teclado equivocado en el iPhone (sin inputMode="decimal") | Abierto |
| AUD-094 | PF-AUDIT-076 | P3 | UI/UX | «Registrar varios gastos» declara role="table"/"row" pero las filas contienen campos sueltos (sin role="cell") | Abierto |
| AUD-095 | PF-AUDIT-070 | P3 | Responsive | Letra de 10–11 px y botones de 40 px por debajo del mínimo en el teléfono | Abierto |
| AUD-096 | PF-AUDIT-080 | P3 | Arquitectura | (prior TD10, sigue vigente) Los tokens del diseño nuevo se redefinen 3 veces con valores distintos y hay ~2… | Abierto |

## Detalle

### AUD-001 · Pagar una deuda baja el patrimonio neto por el monto pagado (doble conteo hasta que el usuario reescribe el saldo)
- **Severidad:** P1 · **Área:** Matemática · **Informe unido:** PF-AUDIT-001 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#713, unido); el total de Pasivos sigue con el saldo guardado
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-core.md`
- **Archivo:** server/finance.js:1314-1319 (`balance.debts`/`netWorth*` usan `owedBalance(row)` = `currentBalance`); server/finance.js:583-602 (`balanceAfter` sí resta los pagos confirmados del mes); src/master/patrimonialSummary.js:51-61; src/trazaCuentas.js:323-345 («Lo que debes hoy» = currentBalance). Páginas: Patrimonio / Balance / Etapas vs Pasivos.
- **Evidencia:** `node /tmp/audit-math-core/scripts/t2.mjs` — modelo: Banco apertura $1000, deuda «Prestamo» currentBalance $200 (sin ancla), movimiento sección deuda $150 el 2026-12-05 desde Banco, hoy 2026-12-20. Salida: `net 650 debt 200 warnings [] balanceAfter 50 totalBalance 200`.
- **Actual vs esperado:** antes del pago el neto es $800 (1000−200). Tras pagar $150 el motor muestra $650 (850−200) sin ningún aviso, mientras Pasivos muestra «Saldo tras el pago del mes $50». Esperado: neto $800 (850−50) — pagar deuda es neutro para el patrimonio — o, como mínimo, el neto marcado «provisional: hay pagos sin aplicar al saldo».
- **Causa raíz:** el activo (cuenta) se actualiza solo con el movimiento, pero el pasivo es el número escrito a mano; el motor ya sabe que `currentBalance` es pre-pago (lo usa para `balanceAfter`) pero el neto y «Deudas» no aplican la misma regla. La misma cifra «lo que debes» sale con dos fórmulas: `currentBalance` (Patrimonio, trazaDeudas, totalBalance) y `currentBalance − pagos confirmados` (Pasivos detalle).
- **Impacto:** cada pago de deuda subestima el patrimonio neto en el monto pagado (y los hitos de Etapas que usan netWorthToday) hasta que el usuario toca «saldo sugerido»/reescribe el saldo. Condición: cualquier deuda sin ancla (o con pagos posteriores al ancla) con pagos del mes.
- **Solución:** calcular `debtTotal` en `balance` con la misma regla que `balanceAfter` cuando es no-null (pagos confirmados posteriores al ancla), y usar `currentBalance` solo cuando `balanceAfter` es null, marcando esa fila como provisional en patrimonialSummary/trazaPatrimonio. Alternativa mínima: añadir warning «N deudas con pagos sin aplicar al saldo» en patrimonialSummary.
- **Dependencias, riesgo y esfuerzo:** M — verify-finance-centavos.js:21 asserta hoy `netWorth −990.8` (codifica el doble conteo; habría que cambiarlo a −990.0 o al warning). Revisar etapas.js y patrimonioMensual (cierres).
- **Criterios de aceptación:** con el modelo de t2.mjs, `balance.netWorthToday === 800` (o warning presente) y `trazaDeudas` total === balanceAfter cuando aplica.

### AUD-002 · «Mínimos» de deudas saldadas siguen contando en el ratio deuda/ingreso, la alerta del 36% y Detalle
- **Severidad:** P2 · **Área:** Matemática · **Informe unido:** PF-AUDIT-024 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#712, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-core.md`
- **Archivo:** server/finance.js:752 (`totalMin = sumCents(debtRows, minPayment)` incluye saldadas), :1009-1010 (debtRatio + sugerencia 36%), :1016 (`healthy`), :1087 (`kpis.minVsAverageIncome`), :1160 (`dashboard.totalMin`); src/pages/Detalle.jsx:213 y :255 («Mínimo», «Mínimos del ingreso del mes»). En cambio Pasivos (src/simple/Pasivos.jsx:380-384, src/pages/Deudas.jsx:284) y emergencyPlan (src/financialHealth.js:27-29) usan solo deudas con saldo>0.
- **Evidencia:** `node /tmp/audit-math-core/scripts/t3.mjs` — ingreso $1000, deuda «Saldada» saldo 0 mínimo $320, deuda «Viva» saldo $500 mínimo $50. Salida: `dash.totalMin 370 activeTotalMin 50` y sugerencia «Tu deuda consume más del 36% de tu ingreso…», `healthy false`, `kpi minVsAvg 0.37`. Con mínimo 300 en la saldada: `healthy true` → el semáforo depende de una deuda ya pagada.
- **Actual vs esperado:** la carga real de mínimos es $50 (5%); el panel dice 37% y alerta de riesgo. La misma cifra «mínimos al mes» vale $370 en Detalle y $50 en Pasivos.
- **Causa raíz:** dos fórmulas para el mismo concepto; `activeDebtSummary` se creó para Pasivos pero `totalMin` sigue alimentando ratios y alertas.
- **Impacto:** alertas falsas / semáforo «saludable» incorrecto, ratio de Detalle inflado. Condición: cualquier deuda liquidada que conserve su mínimo anotado (lo normal tras liquidar).
- **Solución:** usar `activeDebt.totalMin` en debtRatio, healthy, kpis.minVsAverageIncome y dashboard.totalMin (dejar `debts.totalMin` solo para la fila «todas» de la tabla).
- **Dependencias, riesgo y esfuerzo:** S; revisar verify-* que asserten `dashboard.totalMin`.
- **Criterios de aceptación:** con t3.mjs, `dashboard.totalMin===50`, `kpis.minVsAverageIncome===0.05`, sin sugerencia del 36%.

### AUD-003 · Alerta «Gasto del mes por encima del ingreso» se dispara con gasto == ingreso (suma en coma flotante)
- **Severidad:** P2 · **Área:** Matemática · **Informe unido:** PF-AUDIT-064 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#712, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-core.md`
- **Archivo:** server/finance.js:1018 (`overIncome = activeTotals.fijo + activeTotals.variable + activeTotals.deuda > income ? 1 : 0`), detalle en :1067-1069 con `moneyPlain` (redondea a dólar entero, :1325-1329). Página: Hoy/Detalle (alerts).
- **Evidencia:** `node /tmp/audit-math-core/scripts/t4.mjs` — ingreso $1500.11, fijo $1000, variable $500.11: `flow: 0, count: 1, detail: 'Gastos $1,500 vs ingreso $1,500', traffic: 'Justo — entra lo mismo que sale'`. También 0.3 vs 0.1+0.2 → count 1, «Gastos $0 vs ingreso $0». Mismo resultado con 1500.36/500.36, 1500.61/500.61.
- **Actual vs esperado:** el mismo estado dice a la vez «Justo — entra lo mismo que sale» (traffic, calculado en centavos) y «Gasto del mes por encima del ingreso» (1 alerta). Esperado: 0 alertas cuando gasto == ingreso en centavos. Además el detalle con dólares enteros muestra «$1,500 vs $1,500», contradictorio incluso cuando el exceso real es <$0.50.
- **Causa raíz:** única comparación del bloque que no pasa por `centsOf` (las demás usan `activeTotals.flow`, ya en centavos). `dashboard.expenses` (:1153) sí suma en centavos.
- **Impacto:** alerta falsa y contador de alertas inflado en el caso «mes cuadrado» exacto. Condición: gastos que suman exactamente el ingreso con decimales que no son exactos en binario (frecuente con centavos).
- **Solución:** `overIncome = activeTotals.flow + activeTotals.ahorro < 0` en centavos, o `centsOf(fijo)+centsOf(variable)+centsOf(deuda) > centsOf(income)`; en el detalle usar `money(..., {digits:2})` cuando la diferencia es < $1.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** t4.mjs → count 0 para (1500.11, 1000, 500.11) y (0.3,0.1,0.2); count 1 para (1500.11,1000,500.12) con detalle que muestre los centavos.

### AUD-004 · Pagar la tarjeta con una transferencia (Cuentas) baja lo que debe la cuenta-tarjeta pero la deuda del mismo nombre queda «Pendiente/atrasada» y el neto cae
- **Severidad:** P1 · **Área:** Integración · **Informe unido:** PF-AUDIT-004 · **Estado de verificación:** Confirmado (motor); el aviso genérico existe · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-core.md`
- **Archivo:** server/financeBalances.js:21-31 (`accountEffect`: transfer «in» en tarjeta resta lo debido); server/finance.js:142-156 y :502 (`sumNamed`/`recordedDebtTxns` saltan `isTransfer`, así que la transferencia nunca es pago de la deuda); server/finance.js:1316-1319 (neto usa la deuda escrita, ignora la cuenta-tarjeta); server/ledgerRules.js:107-140 (`transferPayoffRisks` solo avisa si ADEMÁS hay un pago «deuda» del mismo nombre). Páginas: Cuentas vs Pasivos vs Patrimonio.
- **Evidencia:** `node /tmp/audit-math-core/scripts/t8.mjs` — Banco $1000, cuenta tarjeta «Visa» debía $200, deuda «Visa» saldo $200 mín $25 día 15; transferencia Banco→Visa $150 el 2026-12-05; hoy 2026-12-20. Salida: `status 'Pendiente', overdue true, overdueAmount 25, paid 0, balanceAfter 200, overdueCount 1`. `t7.mjs`: misma situación → `card owed 50, net 650, debt 200`, warnings `['tarjetas por conciliar con acreedores']`.
- **Actual vs esperado:** Cuentas dice que la Visa debe $50; Pasivos dice que la Visa debe $200, no se pagó nada este mes y está ATRASADA $25; el neto es $650 (real 850−50 = $800). Esperado: o la transferencia a una cuenta-tarjeta con deuda homónima cuenta como pago de esa deuda (una sola vez), o el formulario de transferencia a tarjeta obliga/ofrece registrar el pago para que ambos lados cuadren; el atraso no debería afirmarse con evidencia de pago en la propia tarjeta.
- **Causa raíz:** dos modelos de la misma tarjeta (cuenta «tarjeta» con saldo debido derivado de movimientos y deuda con saldo escrito) sin puente; la regla anti-doble-conteo excluye transferencias de lo pagado pero no las reconcilia.
- **Impacto:** atraso falso (alerta, contador «atrasos», Etapas «Sin atrasos» falla), neto subestimado por lo pagado. Condición: usuario con tarjeta como cuenta y como deuda que paga con «Transferir» (flujo que el propio accountEffect documenta: «pago deuda / transfer in decreases owed»). Solo se muestra el aviso genérico «tarjetas por conciliar».
- **Solución:** cuando una transferencia «in» llega a una cuenta-tarjeta cuyo nombre coincide con exactamente una deuda y no hay pago «deuda» homónimo en el mes, contarla en `actualPaymentThisMonth/paidInCycle` de esa deuda (y no al revés para evitar doble conteo); o, mínimo, que `debtOverdue` no marque atraso y muestre «pago por transferencia sin confirmar» en esa fila.
- **Dependencias, riesgo y esfuerzo:** M — tocar asignación de pagos (assignment/earlyPayments) y verify-ledger-rules / verify-deuda-tarjeta.
- **Criterios de aceptación:** t8.mjs → `overdue false`, `paid 150` (o estado explícito «por confirmar»), `balanceAfter 50`; con transferencia + pago «deuda» homónimo sigue saliendo transferPayoffRisks y se cuenta una sola vez.

### AUD-005 · Simulador y plazos proyectan desde el saldo antes del pago del mes: un pago registrado no cambia la fecha de salida
- **Severidad:** P1 · **Área:** Integración · **Informe unido:** PF-AUDIT-001 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#713, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** server/finance.js:907-912 (simulate con `model.debts` crudos), server/finance.js:605-619 (balanceAfter), src/debtPayment.js:13-16 (el pago no toca currentBalance), src/simuladorScenarios.js:37-40, src/simple/deudasEncabezado.js:61, src/simuladorEscenarios.js:170; páginas Simulador, Pasivos (encabezado), Escenarios
- **Evidencia:** script /tmp/audit-math-debt/scripts/pay2.mjs (deuda Visa saldo 1000, APR 24%, mínimo 50, día 20; movimiento «deuda» de $900 el 2026-12-10).
  - hoy 2026-12-16 → `balanceAfter: 100` pero `simulator.months: 26`, `interest: 289.88`, `freeLabel: Feb-2029`, `rows[0].balance: 1000`.
  - Independiente: saldo 100 desde Ene-2027 con 50/mes a 2%/mes → 3 meses (Mar-2027), interés ≈ $3.03.
  - hoy 2027-01-05 (mismo modelo, mes siguiente) → `balanceAfter: 1000`, `actualPaymentThisMonth: 0`, `monthsToPayoff: 25.8`: el pago de $900 deja de restarse en cualquier vista hasta que la persona edite el saldo a mano (DeudaSaldoSugerido solo lo sugiere y con ancla implícita pide confirmar primero).
- **Actual vs esperado:** Pasivos dice «balance después $100» y el Simulador/encabezado dicen «26 meses, Feb-2029, $289.88 de interés» a la vez. Esperado: la proyección arranca del saldo tras los pagos efectivos ya registrados (el mismo `balanceAfter` cuando es conocido), o avisa explícitamente que usa el saldo sin el pago del mes.
- **Causa raíz:** `currentBalance` es del usuario y los pagos no lo bajan (decisión de diseño), pero `simulate()` y todos sus llamadores reciben `model.debts`/`state.debts.rows` y leen `currentBalance`, no `balanceAfter`.
- **Impacto:** fecha de salida, interés total, «ahorro» y comparación de estrategias inflados después de cualquier abono grande; y al cambiar de mes el abono desaparece de todo cálculo. Además `monthlyInterest` (server/finance.js:632) y por tanto «Interés mensual» y cubreInteres se calculan sobre el saldo previo: en el ejemplo muestran $20/mes cuando sobre $100 serían $2. Condiciones: cualquier pago registrado sin editar luego el saldo.
- **Solución:** pasar a simulate una copia de las deudas con `currentBalance = balanceAfter` cuando `balanceAfter != null` (en computeState, previewSimulation, extraScenarios, encabezadoDeudas, simuladorEscenarios); o, si se quiere conservar la regla, mostrar en el Simulador «saldo sin el pago de $X de este mes» y el botón de usar saldo sugerido.
- **Dependencias, riesgo y esfuerzo:** toca verify-simulador / verify-deudas-encabezado; hay que no duplicar si el usuario ya bajó el saldo (ancla). M.
- **Criterios de aceptación:** con el modelo del script, `simulator.rows[0].balance === 100` y `simulator.months === 3` el 2026-12-16; prueba unitaria nueva en verify-simulador.js.

### AUD-006 · «Meses para liquidar» de Pasivos usa el pago de este mes como si se repitiera cada mes (abono puntual o pago parcial)
- **Severidad:** P2 · **Área:** Matemática · **Informe unido:** PF-AUDIT-027 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#713, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** server/finance.js:633-639 (`payoffPayment = actualPaymentThisMonth > 0 ? actualPaymentThisMonth : minPayment`), server/finance.js:56-67; también cubreInteres src/deudasStats.js:289 (`expected = paid > 0 ? paid : min`)
- **Evidencia:** mismo modelo de pay2.mjs: saldo 1000, abono único $900 → `monthsToPayoff: 1.13`, `payoffBasis: "pago del mes"`, `projectedInterest: 21.36` (supone $900 todos los meses sobre $1000). Con pago parcial $5 y mínimo $50 (interés $20): `monthsIfConstantPayment(1000,.24,5)` → `"pago no cubre interés"` aunque el mínimo sí lo cubre (fórmula independiente n = −ln(1−P·r/A)/ln(1+r) con A=50 → 25.8 meses).
- **Actual vs esperado:** un abono extra de una vez se proyecta como pago permanente (plazo 1.1 meses en vez de ~3 tras el abono); un pago parcial menor que el mínimo hace que la deuda aparezca como «no cubre interés». Esperado: proyectar desde el saldo tras el pago con el mínimo como cuota recurrente (o max(min, pago)), o calcularlo con simulate.
- **Causa raíz:** se reutiliza el monto del mes como cuota constante en la fórmula cerrada, con el saldo previo al pago.
- **Impacto:** plazo/interés por deuda engañosos en Pasivos y aviso rojo falso de «no cubre interés». Condiciones: cualquier mes con un pago distinto al mínimo.
- **Solución:** `monthsIfConstantPayment(balanceAfter ?? owedNow, apr, minPayment)` + contar el pago del mes aparte; o usar `Math.max(min, pagoDelMes)` como mínimo razonable.
- **Dependencias, riesgo y esfuerzo:** verify-deudas-detalle; S.
- **Criterios de aceptación:** saldo 1000, APR .24, mínimo 50, pago del mes 5 → monthsToPayoff numérico ≈ 25.8 (o el plazo tras el pago), nunca «pago no cubre interés».

### AUD-007 · Atraso, pago sugerido y reserva de Cheque no se limitan al saldo: sugiere pagar $200 de una deuda de $30 y deja «balance después» negativo
- **Severidad:** P1 · **Área:** Matemática · **Informe unido:** PF-AUDIT-028 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#712, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** server/finance.js:113-128 (`overdueAmount = min×meses − pagado`, sin tope por saldo), src/debtPayment.js:54-69 (`montoSugerido` devuelve overdueAmount o mínimo sin tope), src/paycheck.js:174-183 (`overdueAmt = minPayment × monthsOverdue`), server/finance.js:605 (balanceAfter sin piso); Pasivos › Pagar, Cheque, Hoy
- **Evidencia:** /tmp/audit-math-debt/scripts/od1.mjs — deuda «Vieja» saldo $30, mínimo $50, 4 meses de atraso; deuda «Casi» saldo $30, mínimo $50:
  - `montoSugerido(Vieja) → "200"`, `montoSugerido(Casi) → "50"`.
  - Tras registrar el pago sugerido de $200: `balanceAfter: -170`.
  - /tmp/audit-math-debt/scripts/pc1.mjs: Cheque con cobro 2026-12-18 → `due: 200`, `available: 800` (lo realmente exigible antes del cobro es como mucho $30 + interés).
- **Actual vs esperado:** el monto atrasado, el pago propuesto y la reserva deberían ser `min(saldo + interés del ciclo, mínimo×meses − pagado)`; nunca más de lo que se debe. Hoy propone pagar 6.7× el saldo y Cheque aparta $170 de más.
- **Causa raíz:** ninguna de las tres fórmulas mira `currentBalance`; balanceAfter tampoco se acota en 0 (owedBalance sí lo hace en otras rutas).
- **Impacto:** dinero de más enviado a un acreedor (crédito a favor inmovilizado), margen de Cheque/Para gastar subestimado. Condiciones: deuda casi liquidada con mínimo ≥ saldo, sobre todo con meses de atraso anotados.
- **Solución:** tope `Math.min(overdueAmount, owedNow)` en debtOverdue; en montoSugerido limitar a `currentBalance`; en obligations() usar el overdueAmount ya acotado; mostrar balanceAfter con piso 0 y «saldo a favor» aparte.
- **Dependencias, riesgo y esfuerzo:** verify-pago-deuda, verify-paycheck; S.
- **Criterios de aceptación:** con el fixture de od1.mjs, `montoSugerido` = "30" para ambas, `overdueAmount` = 30, Cheque `due` ≤ 30.

### AUD-008 · Cheque/pronóstico reservan el mínimo de cada deuda 13 meses seguidos aunque la deuda se liquide antes
- **Severidad:** P1 · **Área:** Matemática · **Informe unido:** PF-AUDIT-023 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#712, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** src/paycheck.js:291-334 (`expandBillSlots`: i = 0..12 para toda factura no `once`), src/paycheck.js:185-193 (slot de deuda con `amount: minPayment`); afecta planPaycheck horizontes 30/90/365, src/cashForecast.js y src/liquidityTimeline.js (consumen paycheckCashSchedule)
- **Evidencia:** /tmp/audit-math-debt/scripts/pc1.mjs — «Tienda» saldo $60, mínimo $50, APR 20%: eventos reservados para Tienda = 65000 centavos ($650 = 13 × $50). Independiente: $60 → pago 1 $50 (+$1.00 interés) → pago 2 $11.18 ≈ $61.18 en total. Con «Vieja» ($30 saldo) se reservan $850. Horizonte 365 días de planPaycheck: `-400` con caja inicial $1000 y sin otros gastos; lo correcto ≈ +$909.
- **Actual vs esperado:** la reserva por deuda debería parar al liquidarse (saldo + interés) — por ejemplo usando el mismo calendario de `payoffCalendar`/simulate con extra 0 — en vez de repetirse 13 veces.
- **Causa raíz:** las deudas se tratan como gastos fijos perpetuos; no se usa el saldo.
- **Impacto:** margen a 30/90/365 días, «primer faltante» y avisos de liquidez falsamente negativos para quien está por terminar deudas (justo el caso de Pasivos con pago extra). Condiciones: cualquier deuda cuyo saldo/mínimo < 13 meses.
- **Solución:** en obligations() pasar un tope `remainingCents = saldo proyectado` y en expandBillSlots cortar slots cuando la suma reservada ≥ saldo + interés estimado (o usar las cuotas por mes de payoffCalendar con extra 0).
- **Dependencias, riesgo y esfuerzo:** verify-paycheck, verify-cash-forecast; M.
- **Criterios de aceptación:** fixture pc1.mjs → total reservado para Tienda ≤ $61.18, horizonte 365 ≥ $900.

### AUD-009 · Pronóstico 30/60/90 y Cheque no apartan el pago extra mensual que el Simulador da por hecho
- **Severidad:** P2 · **Área:** Integración · **Informe unido:** PF-AUDIT-026 · **Estado de verificación:** Confirmado · **Sprint:** Decidido por Axcel (Dec 30), bloque 2
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** src/cashForecast.js:179-330 (buildCashForecast: solo `paycheckCashSchedule`, planes, ingresos; ninguna referencia a `settings.extraPayment`), src/paycheck.js:109-193 (obligations reserva solo el mínimo); frente a server/finance.js:907-912 y src/simple/deudasEncabezado.js:46-61 que proyectan la fecha de salida con mínimos + extra; únicamente src/simuladorEscenarios.js:131-136 (`salidasDelExtra`) lo trata como salida
- **Evidencia:** `grep -rn extraPayment src` → solo aparece en Simulador, Pasivos (encabezado), DebtExitPlan, simuladorEscenarios y clientStore; nunca en cashForecast.js, liquidityTimeline.js ni paycheck.js. Con extraPayment = $200 y mínimos $545 (fixture de /tmp/audit-math-debt/scripts/sim2.mjs) el Simulador promete salir en 25 meses (vs 37) pagando $745/mes, mientras el pronóstico de liquidez descuenta $545/mes: sobrestima el efectivo libre en $200 cada mes. Reproducción directa /tmp/audit-math-debt/scripts/cf1.mjs (Visa $4200, 26.99%, mínimo $120, banco $3000): `extra 0 → sim months 70, forecast 90d closing 7840`; `extra 200 → sim months 16, forecast 90d closing 7840` (idéntico; con cheque neto $500 y gasto semanal $100 guardados. Solo descuenta 3 × $120 de mínimo; con el plan del Simulador saldrían $600 más en 90 días).
- **Actual vs esperado:** un plan de pago extra guardado debería aparecer como salida mensual en el pronóstico (como ya hace `salidasDelExtra` en Escenarios), o el pronóstico debería avisar «no incluye el pago extra de $X/mes».
- **Causa raíz:** el extra vive solo en el motor de deudas; los motores de efectivo no lo leen.
- **Impacto:** la persona ve margen positivo para gastar el mismo dinero que el plan de deudas ya comprometió. Condiciones: extraPayment > 0.
- **Solución:** en paycheckCashSchedule/buildCashForecast añadir eventos «Pago extra a deudas» el día 1 de cada mes mientras `simulate().months` no termine (reutilizar `salidasDelExtra`).
- **Dependencias, riesgo y esfuerzo:** verify-cash-forecast, verify-paycheck (Cheque debe decidir si el extra cae antes del cobro); M.
- **Criterios de aceptación:** con extraPayment 200 el pronóstico a 30 días baja 200 respecto a extraPayment 0.

### AUD-010 · Con APR empatado, «Mayor APR · conviene pagarla primero» señala otra deuda distinta de la que ataca el Simulador
- **Severidad:** P3 · **Área:** Lógica de negocio · **Informe unido:** PF-AUDIT-059 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#712, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** server/finance.js:129-139 (`ranks`: empate = mismo rango), server/finance.js:764 (`highest = first with avalancheRank===1`), server/financeSimulator.js:30-33 (desempate por menor saldo); src/pages/Deudas.jsx:469-470, src/panoramaSignals.js:212-231
- **Evidencia:** /tmp/audit-math-debt/scripts/tie.mjs — «Grande» $5000 y «Chica» $300, ambas 25%: `highest: Grande`, ranks ambos 1, `sim first: Chica` (Chica liquida en mes 3, Grande en 33).
- **Actual vs esperado:** Pasivos/Panorama dicen «Foco Grande» mientras el Simulador manda el extra a Chica. Esperado: mismo desempate (saldo, luego fila) en `ranks`/`highest` que en `orderDebts`, o tomar `highest` de `orderDebts(...,"Avalancha")[0]`.
- **Causa raíz:** dos implementaciones del orden avalancha con reglas de empate distintas.
- **Impacto:** mensaje contradictorio sobre a quién pagar el extra. Condiciones: dos o más deudas con el mismo APR máximo.
- **Solución:** `highest = orderDebts(model.debts,"Avalancha")[0]` (con APR conocido).
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** fixture tie.mjs → highest.name === "Chica".

### AUD-011 · Plazo de Pasivos (57.5 meses) y del Simulador (58 meses) no coinciden para la misma deuda con solo el mínimo
- **Severidad:** P3 · **Área:** Matemática · **Informe unido:** PF-AUDIT-027 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** server/finance.js:56-67 (fórmula cerrada continua n = −ln(1−P·r/A)/ln(1+r), devuelve meses fraccionarios), src/ui.jsx:393-396 (redondea a 1 decimal), frente a server/financeSimulator.js (cuenta pagos enteros con interés redondeado al centavo)
- **Evidencia:** /tmp/audit-math-debt/scripts/sim1.mjs — saldo 5000, APR 24.99%, mínimo 150: `closedForm: 57.479` (Pasivos muestra «57.5 meses»), `simMonths: 58`, `minimumMonths: 58`; amortización independiente a centavos: 58 pagos, $3,622.26 de interés (Pasivos `projectedInterest` = 3,621.91). APR 0%: 1000/30 → Pasivos «33.4 meses», Simulador 34.
- **Actual vs esperado:** mismo escenario (solo mínimo) da dos plazos distintos en dos pestañas. Esperado: número entero de pagos (ceil) o usar `simulate` para la fila.
- **Causa raíz:** dos fórmulas para el mismo plazo.
- **Impacto:** menor, confusión; el interés difiere centavos.
- **Solución:** `Math.ceil(months)` en monthsIfConstantPayment o calcular la fila con simulate de una sola deuda.
- **Dependencias, riesgo y esfuerzo:** verify-deudas-detalle; S.
- **Criterios de aceptación:** saldo 5000/24.99%/150 → Pasivos 58 meses = Simulador «Solo mínimo».

### AUD-012 · Simulador: cuando un mínimo no cubre el interés, «Solo mínimo» y «Ahorro» dan una razón equivocada
- **Severidad:** P3 · **Área:** UI/UX · **Informe unido:** PF-AUDIT-056 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** src/pages/Simulador.jsx:171-176 y :184-185; server/financeSimulator.js:128-130
- **Evidencia:** /tmp/audit-math-debt/scripts/msg.mjs — «Usura» $3000, 30% APR (interés $75/mes), mínimo $60; «Auto» $2000, 7%, $100. `minimumMonths: null`, `noMinimum: []`. La tarjeta muestra «No se puede calcular el interés total» y la de ahorro «Se compara cuando todas las deudas tengan pago mínimo», aunque ambas tienen mínimo; la causa real es que $60 < $75 de interés (con el plan + rollover sí sale en 53 meses).
- **Actual vs esperado:** mensaje explícito «El mínimo de Usura ($60) no cubre su interés (~$75): con solo mínimos nunca se paga», y el ahorro podría compararse contra «nunca» o explicarlo.
- **Causa raíz:** el texto solo distingue «sin mínimo»; no hay caso para mínimo < interés (finance.js sí lo calcula como «pago no cubre interés»).
- **Impacto:** la persona no entiende por qué falta la comparación; justo el caso más peligroso (deuda que crece) queda sin aviso claro. Condiciones: algún mínimo ≤ saldo × APR/12.
- **Solución:** calcular `noCubre = rows con minPayment ≤ monthlyDebtInterest(balance, apr)` en simulationDataQuality y usarlo en ambos textos.
- **Dependencias, riesgo y esfuerzo:** verify-simulator-quality-browser; S.
- **Criterios de aceptación:** fixture msg.mjs → texto menciona «Usura» y «no cubre el interés».

### AUD-013 · Día de cobro sugerido cae en feriado bancario (vie 1-ene-2027, vie 25-dic-2026) sin ajuste ni aviso
- **Severidad:** P3 · **Área:** Lógica de negocio · **Informe unido:** no está · **Estado de verificación:** Sospecha · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math-debt.md`
- **Archivo:** src/paydayReference.js:5-9 («strictly the next Friday»), usado por src/paycheck.js:74-85, src/cashForecast.js:124-133 y :195 (serie semanal +7 desde ese viernes), src/liquidityTimeline.js:123
- **Evidencia:** hoy 2026-12-30 → `nextPaydayReference("2026-12-30") = "2027-01-01"` (feriado federal, sin ACH). Para 2026-12-21 → "2026-12-25". No hay calendario de feriados en el repo (`grep -rni "feriado\|holiday" src server` sin resultados de cálculo).
- **Actual vs esperado:** si el depósito llega el día hábil siguiente (lunes 4-ene), el pronóstico cuenta el cheque 3 días antes y puede ocultar un faltante en esos días; si llega antes (jueves), es solo conservador. Esperado: al menos un aviso «tu cobro cae en feriado, confirma la fecha», o mover al día hábil anterior/siguiente según una preferencia.
- **Causa raíz:** la referencia es un viernes calendario fijo.
- **Impacto:** menor; afecta 2-3 semanas al año. Condiciones: viernes feriado y depósito que se retrasa.
- **Solución:** lista corta de feriados bancarios de EE. UU. (Fed) y aviso en Cheque/pronóstico; la persona ya puede editar la fecha.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** hoy 2026-12-30 → aviso visible o fecha sugerida 2026-12-31/2027-01-04 según preferencia.

### AUD-014 · Un ingreso (reembolso/abono) anotado en una cuenta tarjeta AUMENTA lo que se debe y cuenta como ingreso del mes
- **Severidad:** P1 · **Área:** Matemática · **Informe unido:** PF-AUDIT-008 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#724)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math2.md`
- **Archivo:** server/financeBalances.js:22-32 (`accountEffect`: `if (txn.section === "ingreso") return amount;` antes de mirar `card`), src/financialMap.js:184-193 (`accountDelta`, misma regla, usada por Mapa, Liquidez y projectAccounts), src/Review.jsx:272 (la revisión asume lo mismo); el test server/verify-household-lifecycle-scale.js:53 copia la regla. Páginas Cuentas, Mapa financiero, Liquidez, Balance/Patrimonio, Movimientos (flujo del mes).
- **Evidencia:** `node /tmp/audit-math2/scripts/s1.mjs` — Visa (tarjeta) con saldo inicial adeudado $200, un movimiento `ingreso` «Reembolso tienda» $50 en Visa el 2026-12-10:
  `cuentas: [ [ 'Banco', 'banco', 1000, 1000 ], [ 'Visa', 'tarjeta', 250, 250 ] ]` · `ledger ingreso mes: 50 flow: 50` · `projectAccounts: [ [ 'Banco', 1000 ], [ 'Visa', 250 ] ]`.
- **Actual vs esperado:** lo adeudado en Visa sube a $250 y el flujo del mes gana +$50. Esperado: un abono a la tarjeta baja lo adeudado a $150 (como hace `transferLeg:"in"` o una sección `deuda` en la misma función) y, si se considera ingreso, no puede a la vez subir el pasivo.
- **Causa raíz:** en las dos funciones de efecto por cuenta la rama `ingreso` devuelve `+amount` sin distinguir tarjeta; para una tarjeta el saldo es «lo que debes», así que el signo queda invertido. El comentario de cabecera (financeBalances.js:12-15) no lista el caso.
- **Impacto:** pasivo de tarjeta inflado por 2× el reembolso respecto a lo correcto ($250 vs $150), patrimonio neto más bajo y flujo del mes más alto a la vez (el dinero no entró a banco). Condiciones: cualquier ingreso con cuenta tarjeta (reembolso, cashback, devolución); el selector de cuenta de Gasto rápido (TxnAccountField) no impide elegir la tarjeta para un ingreso y el import de banco no aplica (rechaza tarjetas), así que solo pasa con anotación manual.
- **Solución:** en `accountEffect` y `accountDelta`, para `card && section==="ingreso"` devolver `-amount` (abono); o impedir ingreso en tarjeta en la escritura (txnWriteRules) y ofrecer «abono/reembolso a tarjeta». Ajustar Review.jsx:272 y el helper del test.
- **Dependencias, riesgo y esfuerzo:** cambia saldos guardados de quien ya tenga ese caso (migración no necesaria, es cálculo). Tocar verify-household-lifecycle-scale, verify-bank-flow. S.
- **Criterios de aceptación:** con el modelo de s1.mjs, `Visa.balance === 150` y `projectAccounts` Visa 150; prueba nueva en verify-account-*.

### AUD-015 · «Disponible» (Hoy/Para gastar) resta «Gastos hasta cobrar» guardado y también cada gasto que ya anotas: lo planeado se cuenta dos veces
- **Severidad:** P2 · **Área:** Lógica de negocio · **Informe unido:** PF-AUDIT-018 · **Estado de verificación:** Confirmado (cálculo); la intención está en el texto del campo · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math2.md`
- **Archivo:** src/disponibilidad.js:228-236 (`cash` = saldo de hoy ya rebajado por los gastos anotados; `gastos = essentials + extra` fijo), server/paycheckSettings.js:7 (`essentials` se guarda en `settings.paycheck` y se reutiliza cada semana), src/paycheckScenario.js:83-89, src/Disponibilidad.jsx:55; texto del campo en src/simple/Cheque.jsx:48 («aún sin registrar»)
- **Evidencia:** `node /tmp/audit-math2/scripts/s2.mjs` — banco $1000, cheque neto $800, gastos hasta cobrar $300 (guardado), cobro vie 18:
  - mié 16 sin gastos → `hoy 350 semana 700`, desglose `saldo 1000, gastos 300, neto 700`.
  - mié 16 tras anotar «Súper» $100 (parte de esos $300) → `hoy 250 semana 600`, desglose `saldo 900, gastos 300, neto 600`.
  - jue 17 → `semana 600`. El renglón «Gastos hasta cobrar» sigue en $300 aunque ya se anotaron $100 de ellos.
- **Actual vs esperado:** cada gasto planeado que se anota baja el disponible de la semana además de seguir reservado dentro de «Gastos hasta cobrar». Esperado: o bien la reserva se consume con los gastos variables anotados desde el último cobro (p. ej. `max(0, essentials − variable anotado desde el cobro anterior)`), o la tarjeta Disponible avisa que la cifra usa el monto guardado del día X y pide actualizarlo. Hoy nada caduca: el valor guardado vale para todas las semanas siguientes.
- **Causa raíz:** `essentials` es un escenario de Cheque pensado para teclear «lo que falta por registrar» en el momento, pero `disponibilidad()` lo lee de `settings.paycheck` días después, junto con un saldo que sí se mueve.
- **Impacto:** «Disponible hoy/semana» subestimado hasta por el total de lo ya anotado de la semana (en el ejemplo $100 de $700, 14%); la persona ve que «gastar lo planeado» le quita dinero libre. Condiciones: cualquier semana en que se anoten los gastos del súper/transporte que ya estaban en «Gastos hasta cobrar».
- **Solución:** guardar con el escenario la fecha (`essentialsAsOf`) y descontar de `essentials` los gastos variables líquidos anotados desde esa fecha (sin bajar de 0); mostrar «Gastos hasta cobrar: $300 − $100 ya anotados». Alternativa mínima: aviso en Disponible cuando hay gastos variables anotados después de guardar el escenario.
- **Dependencias, riesgo y esfuerzo:** verify-disponibilidad, Cheque/PaycheckPeek/trazabilidad muestran el mismo desglose. M.
- **Criterios de aceptación:** con s2.mjs, tras anotar $100 de súper el 16, `semana.monto` sigue en 700 y el desglose dice gastos 200 (o aparece el aviso).

### AUD-016 · Futuro › Planificar: «Previsto», «Ya apartado» y «Falta apartar» no cuadran entre sí (distinto universo y sobre-apartado)
- **Severidad:** P3 · **Área:** Matemática · **Informe unido:** PF-AUDIT-055 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math2.md`
- **Archivo:** server/plansJournal.js:271-274 (`totalPlanned: sum(dated,"amount")`, `totalSaved: sum(outgoing,"saved")`, `totalMissing: sum(dated,"missing")`), src/simple/Futuro.jsx:317-335
- **Evidencia:** `node /tmp/audit-math2/scripts/s3.mjs` con Regalos $100 (24-dic, apartado $150), Viaje $500 sin fecha (apartado $200), Llantas $300 (10-ene, apartado $50) → `{ Previsto: 400, YaApartado: 400, FaltaApartar: 250 }`.
- **Actual vs esperado:** las tarjetas dicen «Previsto $400 · Ya apartado $400 · Falta apartar $250»: parece que todo está cubierto y a la vez faltan $250. Esperado: las tres cifras sobre el mismo conjunto (con fecha) y el apartado de cada previsto acotado a su monto en la suma (`min(saved, amount)`), con lo de más y lo de previstos sin fecha mostrado aparte.
- **Causa raíz:** `totalSaved` suma también los previstos sin fecha y el exceso apartado; `missing` sí se acota por fila.
- **Impacto:** lectura equivocada del avance del ahorro para previstos; sin efecto en saldos. Condiciones: un previsto sin fecha con apartado, o un apartado mayor que su monto.
- **Solución:** `totalSaved: sum(dated, min(saved, amount))` + `savedUndated` y `savedExtra` separados en el detalle.
- **Dependencias, riesgo y esfuerzo:** verify-plan-reservations. S.
- **Criterios de aceptación:** con s3.mjs, Previsto − Ya apartado = Falta apartar (400 − 150 = 250).

### AUD-017 · Patrones: un gasto con emoción (p. ej. Feliz) en un día marcado «planeado» cuenta como impulso en categorías, pero el día sigue «planeado» y su gasto entra en el promedio de días planeados
- **Severidad:** P2 · **Área:** Lógica de negocio · **Informe unido:** PF-AUDIT-051 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math2.md`
- **Archivo:** src/simple/conducta.js:165-169 (la emoción solo marca el día si no tiene marca de Cierre), 174-186 (días impulsivos/peor día solo por la marca del día), 194-196 (gastos de impulso = todos los que tienen emoción), 232-235 (promedio por día impulsivo/planeado usa el conjunto de días); página Hoy/Mes › Patrones
- **Evidencia:** `node /tmp/audit-math2/scripts/s4.mjs` — 14 días cerrados como «planeado», un gasto «Ropa» $80 con emoción `feliz` el 20-dic y «Super» $10 los demás días:
  `{ dias: 14, diasImpulsivos: 0, peorDia: null, categorias: [ { name: 'Ropa', total: 80, count: 1 } ], conEmocion: 1, promedio: { impulsivo: null, planeado: 15 } }`
- **Actual vs esperado:** la misma pantalla dice «0 días impulsivos», no da promedio de días impulsivos y a la vez lista «Ropa $80» como gasto de impulso; el promedio de días planeados ($15 = (13×10+80)/14) incluye ese gasto. Regla del proyecto (18-dic): toda emoción anotada, Feliz incluida, cuenta como impulso. Esperado: un día con algún gasto con emoción cuenta como impulsivo (o «ambos») en días/peor día/promedios, igual que ya cuenta su gasto; el promedio planeado no incluye gastos con emoción.
- **Causa raíz:** la marca de Cierre «manda sobre el día entero» (comentario 157-158) y solo los días sin marca heredan la emoción; las métricas por gasto sí usan la emoción. Dos reglas distintas en la misma tarjeta.
- **Impacto:** la comparación «días impulsivos vs planeados» queda sesgada a favor de planeado justo cuando la persona sí anota sus emociones; el peor día de la semana no aparece. Sin efecto en saldos. Condiciones: cerrar el día como «planeado» y haber anotado una emoción en algún gasto de ese día (lo normal si el cierre se hace rápido).
- **Solución:** al construir `estado`, si el día tiene marca «planeado» y algún gasto con `mood`, tratarlo como «ambos» (impulsivo para el conteo); o excluir los gastos con emoción de `total(planeados)`. Ajustar el comentario y verify-conducta (caso nuevo: planeado + feliz).
- **Dependencias, riesgo y esfuerzo:** verify-conducta.js:131-136 fija el comportamiento actual para gastos sin emoción; S.
- **Criterios de aceptación:** con s4.mjs, `impulsivos === 1`, `promedio.impulsivo === 80`, `promedio.planeado === 10`.

### AUD-018 · Movimientos/Detalle «Promedio de N meses» y «N meses cerraron con flujo negativo» incluyen el mes en curso: no cuadran con Anual
- **Severidad:** P2 · **Área:** Integración · **Informe unido:** PF-AUDIT-021 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#739)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math2.md`
- **Archivo:** src/movimientosStats.js:20-27 (`trendTotals`: promedia toda fila `hasData`, sin mirar si el mes cerró ni `pending`), src/pages/Detalle.jsx:59, 293-300, 316; frente a server/finance.js:944-957 y 1274-1284 (promedio de Anual: solo meses cerrados y verificados) y src/pages/Anual.jsx:70-76
- **Evidencia:** `node /tmp/audit-math2/scripts/s6.mjs` — Oct y Nov: ingreso 2000, gasto 1500; Dic (hoy 16-dic, en curso): ingreso 1000, gasto 1200:
  `Anual (servidor) average: {"ingreso":2000,…,"flow":500,"months":2,"closed":2}` · `Movimientos/Detalle trendTotals: {"months":3,"average":{"ingreso":1666.67,…,"flow":266.67},"negative":1}`
- **Actual vs esperado:** Anual dice «Sobrante promedio $500 (2 meses cerrados)»; Movimientos dice «Promedio de 3 meses: $266.67» y «1 mes cerró con flujo negativo» cuando diciembre no ha cerrado. Esperado: la fila de promedio de Movimientos usa `state.annual.average` (o el mismo criterio: meses cerrados, sin filas por confirmar) y el texto dice «cerró» solo de meses cerrados; el mes actual se muestra aparte.
- **Causa raíz:** dos promedios distintos para la misma tabla de meses: el servidor excluye el mes en curso y los meses con evidencia pendiente; el helper de la página no.
- **Impacto:** el promedio mensual de ingreso/flujo cambia según la pantalla (−47% de sobrante en el ejemplo) y cae artificialmente cada inicio de mes; un mes a medias se anuncia como «cerró en negativo». Condiciones: siempre que el mes actual tenga movimientos (casi siempre), y más en la primera quincena; también meses futuros con movimientos fechados del plan.
- **Solución:** en Detalle mostrar `state.annual.average` (y `months`/`closed`) en vez de `trendTotals`; contar negativos solo entre `closedRows`, o cambiar el texto a «en negativo» como Anual.
- **Dependencias, riesgo y esfuerzo:** verify de Detalle/tendencia si existe; S.
- **Criterios de aceptación:** con s6.mjs, el promedio mostrado en Movimientos es 500 de flujo y el aviso no habla de diciembre.

### AUD-019 · «Semana: Lunes a domingo» (Ajustes del ritmo) no cambia el «Presupuesto por semana» de Hoy ni el del widget; solo Gasto rápido lo usa: tres cifras de semana distintas el mismo día
- **Severidad:** P2 · **Área:** Integración · **Informe unido:** PF-AUDIT-031 · **Estado de verificación:** Confirmado · **Sprint:** Bloque 2 (esfuerzo M, toca la cifra principal de Hoy)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math2.md`
- **Archivo:** src/simple/Hoy.jsx:152 (`presupuestoRitmo(..., contextoMesHoy.dias, datosRitmo.gastadoHoy)` sin `diasVentana`), 301-304 y 325-330 (el selector está debajo de esa cifra), src/simple/controlDiario.js:109-123 (Gasto rápido sí usa `diasVentanaSemana` y lo ya gastado lun–ayer), src/ritmoSnapshot.js:91 y 103 (widget/push: siempre 7 días; las preferencias viven solo en localStorage, controlDiario.js:40-53)
- **Evidencia:** `node /tmp/audit-math2/scripts/s7.mjs` — límite variable $1500, hoy jue 17-dic, gastos lun 200, mar 100, mié 100, hoy 20:
  - Hoy héroe: `porSemana 513.33` (con «Lunes a domingo» elegido no cambia).
  - Gasto rápido «Próximos 7 días»: `quedaSemana 493.33`; «Lunes a domingo»: `quedaSemana 273.33, diasSemana 4, barra 62%`.
  - widget/push: `{"presupuesto":513.33,"queda":493.33}`.
- **Actual vs esperado:** con la semana lun–dom elegida, el héroe dice $513.33 para la semana, Gasto rápido dice que quedan $273.33 esta semana y el widget dice que quedan $493.33. Esperado: el ajuste cambia la cifra que está justo encima (héroe) y la que se manda al widget, o el selector se mueve a Gasto rápido y dice que solo aplica ahí.
- **Causa raíz:** el héroe y el snapshot llaman a `presupuestoRitmo` con la ventana por defecto (7); solo `baseRitmo` aplica la preferencia, y la preferencia no se sincroniza ni entra en el snapshot.
- **Impacto:** decisiones de gasto con cifras semanales contradictorias (diferencia de $240 en el ejemplo). Condiciones: quien elija «Lunes a domingo» (cualquier día que no sea lunes).
- **Solución:** pasar `diasVentanaSemana(state.today, prefsControl.semana, dias)` en Hoy.jsx y mostrar `presupuestoSemana` de `baseRitmo` (una sola fuente); guardar `semana` en settings (sincronizado) y usarlo en `ritmoSnapshotDeEstado`.
- **Dependencias, riesgo y esfuerzo:** verify-ritmo-snapshot, verify-control-diario; el contrato v2 del snapshot no cambia de forma. M.
- **Criterios de aceptación:** con s7.mjs y «Lunes a domingo», héroe, Gasto rápido y snapshot dan la misma semana (273.33 restante / 693.33 de la semana lun–dom).

### AUD-020 · Montos y APR guardados como texto (restaurar copia/nube sin normalizar) se leen distinto en cada módulo: interés 0, mínimo total 0 y simulador vacío, sin marcar la deuda incompleta
- **Severidad:** P3 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-050 · **Estado de verificación:** Sospecha (el cálculo está reproducido; falta un camino real que escriba texto: la app escribe números, la importación JSON sí normaliza) · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math2.md`
- **Archivo:** src/clientModel.js:130-150 (`migrateModel`, usado al cargar, al aplicar la nube —src/clientStore.js:605— y al restaurar copias —:721, 770, 785— no convierte tipos), server/financePrimitives.js:64-66 (`num("0.24") → 0`), server/finance.js:629-640 (`knownApr` exige number; `incomplete` usa `isBlank` y no lo marca), server/finance.js:756-758 (weightedApr), src/paycheck.js:158-160 (`"50" > 0` sí reserva); frente a server/importModel.js:191 (importar JSON sí convierte).
- **Evidencia:** `node /tmp/audit-math2/scripts/s5.mjs` — misma deuda Visa con números vs con texto (`currentBalance:"1000", apr:"0.24", minPayment:"50", dueDay:"20"`) pasada por `migrateModel` y `compute`:
  - números: `monthlyInterest 20, months 25.8`, simulador `months 26, interest 289.88`.
  - texto: fila `monthlyInterest null, months null, incomplete:false`; bloque `totalMin 0` pero `activeTotalMin 50`, `weightedApr 0` con `weightedAprMissing 0`, `interestMonth 0` con `interestMonthMissing 1`; simulador `months null, interest 0`; `balance.debts 1000`.
  - `normalizeImportModel` con el mismo objeto → `apr` number 0.24.
- **Actual vs esperado:** una misma deuda tiene mínimo 0 y 50 a la vez, APR promedio 0% «sin faltantes», y la fila no se marca incompleta. Esperado: al cargar/aplicar/restaurar, coaccionar o rechazar campos numéricos igual que la importación (`optionalNumber`), o que el motor trate un texto numérico de forma única y marque la fila como por confirmar.
- **Causa raíz:** la normalización de tipos solo existe en la ruta de importar archivo; las demás entradas confían en que el modelo ya viene tipado, y `num()` convierte en silencio a 0.
- **Impacto:** si alguna versión/cliente/edición manual en la nube deja un número como texto, Resumen, Pasivos y Simulador dan cifras contradictorias sin aviso. Condiciones: datos externos o heredados; no reproducido desde la UI.
- **Solución:** llamar a un normalizador numérico de deudas/cuentas/líneas en `migrateModel` (reutilizar los parsers de importModel), con aviso si algo no se puede leer.
- **Dependencias, riesgo y esfuerzo:** verify-import-atomicity, verify-sync-merge; S-M.
- **Criterios de aceptación:** s5.mjs con texto da exactamente las cifras del caso con números.

### AUD-021 · Widget y aviso push «deuda vence en 3 días» señalan una deuda ya pagada este ciclo (y tapan la que sí está pendiente)
- **Severidad:** P2 · **Área:** Integración · **Informe unido:** PF-AUDIT-015 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#730)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-math2.md`
- **Archivo:** src/ritmoSnapshot.js:130-137 (`deudaProxima`: filtra solo `currentBalance > 0` y `nextDue >= hoy`, ignora el estado de pago y `balanceAfter`), supabase/functions/ritmo-push/reglas.js:121-131 (`reglaDeudaVence` avisa con ese objeto); frente a `state.upcoming.rows` (Próximos/Hoy), que ya marca «Pagado ✓»
- **Evidencia:** `node /tmp/audit-math2/scripts/s8.mjs` — Visa (mín. $50, vence día 20) pagada con $50 el 10-dic; Préstamo (mín. $120, vence día 28) sin pagar; hoy 16-dic:
  `upcoming (Próximos/Hoy): [ [ 'Visa', '2026-12-20', 'Pagado ✓', 0 ], [ 'Prestamo', '2026-12-28', 'Pendiente', 120 ] ]`
  `widget deudaProxima: {"nombre":"Visa","fecha":"2026-12-20","dias":4,"minimo":50,"balance":1000}`
- **Actual vs esperado:** el widget muestra «Visa vence en 4 días · mínimo $50 · saldo $1000» y el 17-dic el push dirá «Visa vence en 3 días. Mínimo $50.» aunque ya se pagó; Hoy/Próximos dicen que lo próximo es Préstamo $120. Si la deuda pagada vence justo antes que otra (p. ej. días 27 y 28), la pendiente no recibe nunca su aviso de 3 días ese mes. Esperado: `deudaProxima` toma la primera fila de `state.upcoming.rows` con fuente deuda y `remaining > 0` (mismo criterio que Próximos), con `minimo = remaining` y saldo tras pagos.
- **Causa raíz:** el snapshot recalcula «la próxima deuda» desde `debts.rows` con su propia regla en vez de usar el motor de vencimientos.
- **Impacto:** recordatorio falso (puede llevar a pagar dos veces) y recordatorio perdido para la deuda que sí vence; contradice la promesa del archivo («el panel es la única fuente de verdad»). Condiciones: cualquier deuda pagada antes de su fecha (pago anticipado habitual).
- **Solución:** construir `deudaProxima` desde `state.upcoming.rows` (source `deuda`, status distinto de «Pagado ✓», remaining > 0) y mandar `remaining`/`balanceAfter`; prueba nueva en verify-ritmo-snapshot.
- **Dependencias, riesgo y esfuerzo:** contrato v2 del snapshot no cambia de forma; S.
- **Criterios de aceptación:** con s8.mjs, `deudaProxima` = Préstamo 2026-12-28, mínimo 120.

### AUD-022 · «Presupuesto diario del plan» (Detalle) baja con cada gasto de hoy; Hoy usa otra fórmula y no
- **Severidad:** P2 · **Área:** Matemática · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#736)
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** server/finance.js:997-1001 y 1100-1101 (dailyBudget/dailyFree); fórmula correcta en src/simple/hoyResumen.js:186-200 (presupuestoRitmo, «lo que había al amanecer»)
- **Evidencia:** `node /tmp/aud-a/scripts/p3-diario.mjs`. Límite 3100, gastado 1000 hasta ayer, 16-dic (quedan 16 días contando hoy). Luego un gasto de $100 hoy:
  ```
  Hoy · por día: 131.25 (dias 16 )
  Detalle · Presupuesto diario del plan (antes del gasto de hoy): 131.25 remaining 16
  Detalle · Presupuesto diario del plan (después): 125
  Esperado misma regla que Hoy: (3100-1000)/16 = 131.25
  ```
- **Causa raíz:** `dailyBudget = budgetLeft / remaining`. `budgetLeft` ya restó lo gastado hoy, pero `remaining` sigue contando hoy. Es justo el error que `presupuestoRitmo` documenta y corrige («Sin eso… el día se encogía con cada gasto»). Detalle tampoco aparta los fijos pendientes (`reservado`) como hace Hoy. `dailyFree` tiene el mismo problema.
- **Impacto:** dos «presupuesto por día» distintos para el mismo día. El de Detalle castiga dos veces el gasto de hoy.
- **Solución:** que `compute` exponga el ritmo con la misma función (`presupuestoRitmo` con `left + gastadoHoy`), o que Detalle lea el ritmo de Hoy. Si hace falta conservar el «sin reservas», etiquetarlo así.
- **Esfuerzo:** S
- **Criterios de aceptación:** después de anotar un gasto variable con fecha de hoy, Detalle y Hoy muestran el mismo presupuesto diario. Una prueba fija el escenario del script.

### AUD-023 · «¿Alcanza el saldo?» (Presupuesto por cuenta) da «sí» aunque un gasto ya anotado con fecha futura vaya a dejar la cuenta en negativo
- **Severidad:** P2 · **Área:** Lógica de negocio · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#733)
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** src/simple/topes.js:307-317 (saldoCuentaHoy usa balanceToday), 347 (gastado incluye lo anotado a futuro), 356 (alcanza); UI src/simple/Organizar.jsx:704-705
- **Evidencia:** `node /tmp/aud-a/scripts/p11-alcanza.mjs` (el estado lleva `settings`, como hace `statePayload`). Banco con apertura $500 y renta de $1000 anotada para el 28-dic, ligada al banco. Hoy es 16-dic:
  ```
  Banco: balanceToday 500 previsto -500
  { nombre: 'Banco', saldo: 500, limite: 1000, gastado: 1000, queda: 0, alcanza: true }
  ```
- **Causa raíz:** `queda = límite − gastado`, donde `gastado` ya incluye la renta con fecha futura. `saldo` es el de hoy, que todavía no la descontó. Se compara `saldo ≥ queda` (500 ≥ 0) y el compromiso futuro se cae de las dos partes.
- **Impacto:** no aparece el aviso «no alcanza» justo cuando la cuenta va a quedar en −$500 (saldo previsto). Da una falsa seguridad sobre el dinero disponible.
- **Solución:** comparar `saldo_hoy ≥ queda + (gastado con fecha > hoy cargado a esa cuenta)`, o usar el saldo previsto (`balance`) contra `queda`. Mostrar aparte «comprometido con fecha futura».
- **Esfuerzo:** M
- **Criterios de aceptación:** con el escenario del script, `alcanza === false` y la fila dice «no alcanza». Sin gastos a futuro, el resultado no cambia.

### AUD-024 · Fondo de exactamente 13 semanas sale «13.0 / 13 semanas · pendiente» (coma flotante) y el objetivo del fondo no está en centavos
- **Severidad:** P2 · **Área:** Matemática · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#732)
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** src/etapas.js:69, 72, 128, 143; src/simple/metasResumen.js:108, 116-117; prueba que fija la fórmula en flotante: server/verify-resumen-metas.js:123
- **Evidencia:** `node /tmp/aud-a/scripts/p8-fondo13.mjs` usa `financialStages` y `resumenMetas` reales. Son 4 semanas vie–jue de $500.05 de gasto y un fondo de $6500.65 (= 13 × 500.05):
  ```
  semanas de gasto $300-$1000: 11413/70000 casos con reserva EXACTA de 13 semanas dan <13
  gasto semanal 500.05 reserva 6500.65 = 13 × 500.05 → reserveWeeks 12.999999999999998 criterio: pending · 13.0 / 13 semanas
  Resumen de metas: objetivo 6500.650000000001 falta 9.094947017729282e-13 progreso 0.9999999999999999
  ```
- **Causa raíz:** `reserveWeeks = reserve / weeklySpend` y `target = weeklySpend * 13` se calculan en dólares flotantes y se comparan con `>= 13` sin tolerancia ni centavos. Rompe la regla del repo de manejar el dinero en centavos.
- **Impacto:** en ~16 % de los importes semanales realistas, quien tiene justo 13 semanas no pasa la etapa «Protección». El detalle dice «13.0 / 13» y el criterio sigue pendiente. Resumen de metas no llega al 100 %.
- **Solución:** comparar en centavos enteros: `reserveCents * 400 >= 13 * spendingCents` (y `>= spendingCents` para 1 semana). El objetivo se calcula como `ceil(13 * spendingCents / 4)` centavos. Hay que cambiar la aserción de verify-resumen-metas:123 para que compare centavos.
- **Esfuerzo:** S
- **Criterios de aceptación:** con 500.05/6500.65 el criterio queda «ok» y el progreso en 1. Una prueba recorre los k de 30000 a 100000 centavos sin fallos.

### AUD-025 · Etapas: el gasto semanal (y con él las semanas de fondo) se anula si alguna de las 4 semanas no tiene ingreso; quien cobra quincenal o mensual nunca tiene «Fondo equivalente a N semanas»
- **Severidad:** P2 · **Área:** Lógica de negocio · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Decidido por Axcel (Dec 30), bloque 2
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** src/etapas.js:69 (`weeklySpend` exige `recorded === 4`), 126-128, 143; src/simple/metasResumen.js:105-123 (hereda el null); la prueba server/verify-etapas.js:66 fija este acoplamiento como intencional
- **Evidencia:** `node /tmp/aud-a/scripts/p12-quincenal.mjs`. Sueldo cada dos viernes, gasto de $400 todas las semanas, fondo de $5200:
  ```
  cobro quincenal: semanas con ingreso 2 /4 · gasto semanal null · semanas de fondo null
    Estabilidad · Fondo equivalente a 1 semana de gasto → unknown · Sin datos
    Protección · Fondo equivalente a 13 semanas de gasto → unknown · Sin datos
  Resumen de metas · fondo: objetivo null días null progreso null
  ```
- **Causa raíz:** el promedio de gasto, que solo necesita gastos verificados, depende de que haya ingreso en cada semana. Además, «4 semanas completas con ingreso» y «4 semanas sin déficit» nunca se cumplen con cobro quincenal o mensual: la semana sin cobro siempre sale en déficit.
- **Impacto:** para cobros no semanales, la hoja de ruta se queda para siempre en «Estabilidad». La cobertura del fondo (Etapas, Resumen de metas y días de fondo) sale «Sin datos» aunque los gastos estén completos.
- **Solución:** calcular `weeklySpend` con `unverified === 0` y 4 semanas transcurridas, sin exigir ingreso. Evaluar el «sin déficit» sobre la ventana completa (suma de las 4 semanas) o según la frecuencia de cobro. Hay que actualizar verify-etapas:66 con la nueva regla.
- **Esfuerzo:** M
- **Criterios de aceptación:** con cobro quincenal y gastos verificados, `weeklySpend = 400` y `reserveWeeks = 13`. Con cobro semanal, las pruebas actuales siguen en verde.

### AUD-026 · «Meta principal» (widget, notificaciones y sobrante «a tu meta») elige metas pausadas o provisionales, y descarta una meta al 99.6 %
- **Severidad:** P2 · **Área:** Lógica de negocio · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#730)
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** src/ritmoSnapshot.js:117-127 (metaPrincipal); la usan src/ritmoSnapshot.js:223 (snapshot del widget/push) y src/simple/controlDiario.js:196 → Hoy.jsx:312-313. Las reglas buenas están en src/simple/metasResumen.js:182-205
- **Evidencia:** `node /tmp/aud-a/scripts/p4-meta-principal.mjs`
  ```
  metaPrincipal (widget / sobrante «meta»): { nombre: 'Carro (pausada)', pct: 90, falta: 100 }
  Resumen: scopeIncomplete true progress null | metaPrincipal: { nombre: 'Viaje', pct: 40, falta: 600 }
  Laptop 996/1000 → Resumen done: false | metaPrincipal: null
  ```
- **Causa raíz:** `metaPrincipal` usa su propio filtro. No mira `paused`, ni `scopeIncomplete`/`targetInvalid` (valoraciones por confirmar), y descarta con `pct<100` después de redondear (0.996 → 100).
- **Impacto:** el widget y Hoy dicen «sobran $X para tu meta Carro (90 %)» con una meta que la persona pausó. Muestran un % que Resumen de metas no confirma. Una meta a $4 de cumplirse desaparece como meta principal.
- **Solución:** sacar la meta principal de `resumenMetas(state).metas.rows`, excluyendo `paused`, `pauseUnknown`, `done`, `progress == null` y `scopeIncomplete`. Filtrar por `remaining > 0` y no por el % redondeado.
- **Esfuerzo:** S
- **Criterios de aceptación:** los tres casos del script devuelven, en ese orden, «Fondo hijo», null (o la marca de provisional) y «Laptop». Una prueba en verify-control-diario o en la del snapshot lo fija.

### AUD-027 · Mismo renglón, dos semáforos: Presupuesto avisa al 90 % (y también en fijos); Organizar/Topes avisa al 80 % (y nunca en fijos)
- **Severidad:** P3 · **Área:** Lógica de negocio · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Decidido por Axcel (Dec 30), bloque 2
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** server/finance.js:404-409 (budgetStatus, «Cuidado» ≥ 90 %); src/simple/topes.js:277-282 (nivelBarra, «apretado» ≥ 80 %, fijo solo «pasado»/«bien»)
- **Evidencia:** `node /tmp/aud-a/scripts/p7-umbral.mjs`
  ```
  variable Comida gastado 85 de 100 → Presupuesto: "OK" | Organizar/Topes: apretado
  fijo Luz gastado 95 de 100 → Presupuesto: "Cuidado" | Organizar/Topes: bien
  ```
- **Causa raíz:** hay dos clasificadores para el mismo dato. El comentario de `nivelBarra` dice «igual que los topes de Hoy», pero Presupuesto usa otro umbral.
- **Impacto:** la misma categoría sale «OK» en Presupuesto y «apretado» en Hoy/Organizar. Un fijo sale «Cuidado» en una pantalla y «bien» en la otra.
- **Solución:** un solo clasificador compartido (umbral y regla de fijos), usado por `compute` y por `nivelBarra`.
- **Esfuerzo:** S
- **Criterios de aceptación:** para 85/100 y 95/100, en variable y en fijo, ambas pantallas dan el mismo nivel. Una prueba recorre los umbrales.

### AUD-028 · Tope de día/semana y tope del mes cuentan distinto el mismo gasto cuando la sección no coincide
- **Severidad:** P3 · **Área:** Lógica de negocio · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** src/simple/topes.js:62 y 87 (día/semana por `section:nombre` exactos); server/finance.js:185 (el mes reasigna a otra sección con el mismo nombre)
- **Evidencia:** `node /tmp/aud-a/scripts/p13-topes-grupo.mjs`. Línea fija «Luz» con tope de día $20; se anota «Luz» $30 como variable hoy:
  ```
  Presupuesto línea fijo Luz gastado: 30
  Topes Luz · mes 30 / 100 | día 0 / 20 over false | semana 0 / 50
  ```
- **Causa raíz:** `assignToBudget` asigna el gasto a la línea fija si no hay línea variable con ese nombre. `gastosPorCategoria` solo suma cuando `txn.section === tope.seccion`.
- **Impacto:** el mismo gasto de $30 cuenta en el tope del mes y no en el de día (que debería marcar «pasado»).
- **Solución:** que día y semana usen la misma asignación que el mes (la línea que recibió el gasto en `assignToBudget`), o marcar el periodo como provisional cuando hay gastos con ese nombre en otra sección.
- **Esfuerzo:** M
- **Criterios de aceptación:** en el escenario, día = 30/20 con `over: true` (o provisional), igual que el mes.

### AUD-029 · Cambiar la cadencia o el monto de un recurrente deja los borradores pendientes de la regla vieja (5 «semanales» en una regla mensual)
- **Severidad:** P3 · **Área:** Integridad de datos · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#737)
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** server/recurring.js:223-249 (updateRecurring no toca `recurringDrafts`), 285-334 (proposeDrafts no retira los que ya no corresponden); src/clientStore.js:1427-1431
- **Evidencia:** `node /tmp/aud-a/scripts/p2-recurrente-cadencia.mjs`
  ```
  semanal propone: 5
  mensual propone: 0
  pendientes en Dic para una regla MENSUAL: 5 2026-12-01, 2026-12-08, 2026-12-15, 2026-12-22, 2026-12-29 total $ 200
  ocurrencias reales de la regla en Dic: [ '2026-12-01' ]
  regla ahora $ 950 → borrador pendiente de Dic: $ [ 900 ]
  ```
- **Causa raíz:** los borradores pendientes quedan congelados con la fecha y el monto de cuando se propusieron. Ninguna edición de la regla los vuelve a reconciliar.
- **Impacto:** al confirmar quedan $200 de borradores en vez de $40, o la renta con el monto viejo. Es fácil confirmar ocurrencias que ya no existen.
- **Solución:** en `updateRecurring` (o en su llamador), cuando cambian cadencia, monto o `active`, quitar o recalcular los borradores `pending` de esa regla que no coincidan con `occurrencesInMonth`. Nunca tocar los confirmados ni los saltados.
- **Esfuerzo:** S
- **Criterios de aceptación:** tras pasar de semanal a mensual, Dic tiene 1 pendiente. Tras cambiar el monto, el pendiente lleva el monto nuevo. Los confirmados no cambian.

### AUD-030 · «Semana» significa cinco cosas distintas; solo Presupuesto/Movimientos usa la unidad base 1-7/8-14/15-21/22-fin
- **Severidad:** P3 · **Área:** Lógica de negocio · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `docs/audit/sprint1/fuentes/agent-a.md`
- **Archivo:** server/financePrimitives.js:68-83 (unidad base); src/simple/topes.js:45-52 (Topes: lunes–domingo); src/etapas.js:22-28 (viernes–jueves); src/simple/Organizar.jsx:322-327 («Esta semana» = últimos 7 días, cortados al mes activo); src/simple/controlDiario.js:58-67 (próximos 7 o lun–dom)
- **Evidencia:** `node /tmp/aud-a/scripts/p9-semanas.mjs` para el 16-dic-2026:
  ```
  Presupuesto/Movimientos (unidad base): semana 3 2026-12-15 → 2026-12-21
  Topes de la semana (Hoy): { desde: '2026-12-14', hasta: '2026-12-20' }
  Etapas (4 semanas cerradas): 2026-11-13→2026-11-19 | ... | 2026-12-04→2026-12-10
  ```
  En Organizar, «Esta semana» el 2-dic muestra solo el 1 y el 2 de dic: filtra `ledger` del mes activo con `txn.date >= hoy-6`.
- **Causa raíz:** cada vista define su propia semana. AGENTS fija la semana 1-7/8-14/15-21/22-fin como unidad financiera base.
- **Impacto:** un «Límite por semana» de Presupuesto (semana 3) y un «Tope de semana» de Organizar para la misma categoría miden periodos distintos. Lo gastado el lunes 14 cuenta en el tope semanal pero en la semana 2 del presupuesto. «Esta semana» de Movimientos pierde los días del mes anterior.
- **Solución:** decidir (con Axcel) cuáles deben ser la unidad base. Como mínimo, que Topes de semana y «Esta semana» usen `weekOf`/`weekRange`, y que la etiqueta de cada vista diga el rango. Etapas puede quedarse en vie–jue si es «semana de cobro», pero con su propio nombre.
- **Esfuerzo:** M
- **Criterios de aceptación:** para una misma fecha, el tope semanal y el límite semanal de Presupuesto cubren el mismo rango (o la UI dice explícitamente que son distintos). Hay una prueba por vista.

### AUD-031 · Renombrar una categoría de gastos renombra también los pagos de deuda con ese nombre y los despega de la deuda
- **Severidad:** P0 · **Área:** Integración · **Informe unido:** PF-AUDIT-003 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#715, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** src/clientEntityApi.js:131-153 (patchCategory, bucle `for (const txn of model.txns)` + `ownName`); server/finance.js:499-503 (pagos de deuda = mismo nombre); Categorías / Presupuesto → Pasivos, Próximos, Pagos fijos, Calendario
- **Evidencia:** `node /tmp/audit-integration/scripts/s9.mjs` — deuda «Carro» (saldo 5000, mínimo 300, día 31), categoría variable «Carro», mov. deuda «Carro» 300 y variable «Carro» 40. Renombrar la categoría VARIABLE «Carro»→«Gasolina»:
  `before {"totalPaid":340,"balanceAfter":4660,"paidInDueMonth":300,"status":"Pagado ✓","upcoming":[["Carro","2026-12-31",0,"Pagado ✓"]],"txns":["deuda:Carro:300","variable:Carro:40"]}`
  `after  {"totalPaid":0,"balanceAfter":5000,"paidInDueMonth":0,"status":"Pendiente","upcoming":[["Carro","2026-12-31",300,"Pendiente"]],"txns":["deuda:Gasolina:300","variable:Gasolina:40"]}`
- **Actual vs esperado:** el pago de $300 del préstamo pasa a llamarse «Gasolina» y la deuda vuelve a «Pendiente», Próximos vuelve a pedir $300 mañana y el saldo tras pago sube a 5000. Esperado: renombrar una categoría variable no toca movimientos de la sección `deuda` (el nombre ahí es el acreedor).
- **Causa raíz:** el renombrado «cruzado» solo protege secciones que tengan categoría o renglón de presupuesto con el nombre viejo (`ownName`), no mira `model.debts`; la sección `deuda` se identifica por `debt.name`.
- **Impacto:** dinero: invita a pagar dos veces una cuota ya pagada; la deuda pierde su historial de pagos (totalPaid, % pagado, estado). Condiciones: una categoría de gasto con el mismo nombre que una deuda (p. ej. «Carro», «Casa», «Celular»), y se renombra la categoría.
- **Solución:** en `ownName(section)` (cliente) y en el `UPDATE txn` de server/index.js:536-539 (servidor, mismo fallo) tratar `section==="deuda"` como propia si existe `model.debts.some(d=>d.name===category.name)`; o directamente excluir `txn.section==="deuda"` del renombrado cruzado (como ya se excluye `transferencia`). Mismo cambio en la ruta del servidor si existe equivalente.
- **Dependencias, riesgo y esfuerzo:** S; riesgo bajo; revisar server/index.js patch de categoría para paridad.
- **Criterios de aceptación:** s9.mjs tras el cambio deja `deuda:Carro:300` y la deuda sigue «Pagado ✓»; añadir caso a verify-recurring/verify de categorías.

### AUD-032 · Un gasto variable/fijo/ahorro con el mismo nombre que una deuda cuenta como pago de esa deuda
- **Severidad:** P1 · **Área:** Lógica de negocio · **Informe unido:** PF-AUDIT-010 · **Estado de verificación:** Confirmado · **Sprint:** Decidido por Axcel (Dec 30), bloque 2
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** server/ledgerRules.js:50-54 (`countsTowardDebtPaid` acepta cualquier sección salvo ingreso/transferencia/compra con tarjeta); server/finance.js:499-503, 586-619 (totalPaid, balanceAfter); Pasivos / Deudas
- **Evidencia:** mismo s9.mjs, estado «before»: deuda «Carro» con un pago real de $300 (sección deuda) y un gasto variable «Carro» de $40 (gasolina): `totalPaid: 340, balanceAfter: 4660` (5000-340).
- **Actual vs esperado:** el gasto de gasolina reduce el «Saldo tras el pago del mes» y suma a «Pagado» y % pagado de la deuda. Esperado: solo movimientos de la sección `deuda` (o enlazados explícitamente) cuentan como abono; el vencimiento (allocateNamedPayments, finance.js:262-271) ya exige `section==="deuda"` o monto exacto ±3 días, así que Pasivos y Próximos usan reglas distintas para el mismo pago.
- **Causa raíz:** el vínculo deuda↔movimiento es solo por nombre en todas las secciones de gasto.
- **Impacto:** saldo de deuda subestimado, plan de salida/simulador con base equivocada. Condiciones: categorías o conceptos que coinciden con el nombre de una deuda (frecuente con nombres genéricos: «Carro», «Casa», «Teléfono»).
- **Solución:** en `recordedDebtTxns` exigir `txn.section==="deuda"` (o aplicar el mismo criterio cruzado estricto que allocateNamedPayments: monto exacto y fecha cercana a un vencimiento). Ajustar verify-ledger-rules.
- **Dependencias, riesgo y esfuerzo:** M; puede cambiar totales históricos de hogares que anotaron pagos en `fijo`; ofrecer aviso.
- **Criterios de aceptación:** con s9 «before», totalPaid=300 y balanceAfter=4700.

### AUD-033 · Renombrar una deuda renombra categorías, renglones de presupuesto y gastos de OTRAS secciones con el mismo nombre
- **Severidad:** P1 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-003 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#715, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** src/clientEntityApi.js:75-80 (patchDebt → `renameUses(model, debt.name, name)` sin `section`); src/clientModel.js:251-262 (rama sin sección: todos los txns, budgetLines y categories de cualquier grupo); Pasivos → Categorías, Presupuesto/Límites, Mes
- **Evidencia:** `node /tmp/audit-integration/scripts/s7.mjs` — deuda «Carro», categoría variable «Carro», renglón variable «Carro» $150, gasto variable «Carro» $40; renombrar la DEUDA a «Préstamo auto»:
  `{"categories":["Alimentos","Préstamo auto"],"budget":["variable:Préstamo auto"],"txns":["variable:Préstamo auto"]}`
- **Actual vs esperado:** la categoría de gasolina, su límite y sus gastos pasan a llamarse como el préstamo. Esperado: renombrar la deuda solo toca la sección `deuda` (txns deuda, renglones deuda, planes deuda, manualPayments).
- **Causa raíz:** renameUses sin `section` es global por nombre.
- **Impacto:** la categoría variable desaparece de los selectores con su nombre real; combinado con el hallazgo anterior, sus gastos quedan sumando a la deuda. Condiciones: nombre de deuda = nombre de categoría/renglón de otra sección.
- **Solución:** llamar `renameUses(model, old, new, { section: "deuda" })` y, aparte, renombrar `manualPayments.debtName` (la rama con sección no lo hace hoy). Revisar la ruta de servidor equivalente.
- **Dependencias, riesgo y esfuerzo:** S; verify-recurring.js:233 usa la firma con "deuda" como 4º arg posicional (no surte efecto: renameUses espera un objeto) — corregir también la prueba.
- **Criterios de aceptación:** s7.mjs deja `categories:["Alimentos","Carro"]`, `budget:["variable:Carro"]`, `txns:["variable:Carro"]`.

### AUD-034 · Renombrar un renglón de Presupuesto/Límites deja sus gastos huérfanos («sin línea») y el renglón en $0
- **Severidad:** P1 · **Área:** Integración · **Informe unido:** PF-AUDIT-009 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#715, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** src/presupuestoRename.js:25-45 (renameBudgetLine, usado en src/simple/PresupuestoCompleto.jsx:202 y src/pages/Presupuesto.jsx:272) → src/clientEntityApi.js:192-215 (patchBudget solo cambia `line.name`); server/index.js:580-605 igual
- **Evidencia:** `node /tmp/audit-integration/scripts/s3.mjs` — renglón variable «Alimentos» $300 con gasto «Alimentos» $120; renombrar el renglón a «Supermercado»:
  `before {"line":["Alimentos",120,"OK"],"unplanned":{"total":0,"rows":[]}}`
  `after  {"line":["Supermercado",0,"OK"],"unplanned":{"total":120,"rows":[{"name":"Alimentos","amount":120}]},"cats":["Alimentos"],"txns":["Alimentos"]}`
- **Actual vs esperado:** el límite renombrado dice $0 gastado y el aviso «Gastaste $120 sin línea» aparece; la categoría «Alimentos» sigue en los selectores, así que los gastos nuevos tampoco caen en «Supermercado». Topes de día/semana (settings.topes, por nombre) siguen en «Alimentos». Esperado: el renombre del renglón se comporta como el de la categoría (arrastra txns del grupo, categoría, topes, reglas, retos, planes) o la UI avisa/impide y manda a Categorías.
- **Causa raíz:** dos caminos de renombre con reglas distintas (patchCategory usa renameUses; patchBudget no). Relacionado con prior B7/TD21 («ligadas por nombre»), que sigue abierto; este camino concreto no está listado.
- **Impacto:** Límites/Hoy/Retos muestran margen falso (renglón a $0 → «te queda todo»). Condiciones: editar el nombre en la tabla de Límites.
- **Solución:** en patchBudget, si cambia `name` y existe categoría del mismo grupo con el nombre viejo, aplicar el mismo renombre que patchCategory (o llamar a patchCategory); si hay otros renglones con el nombre viejo, preguntar.
- **Dependencias, riesgo y esfuerzo:** M; paridad servidor.
- **Criterios de aceptación:** s3.mjs «after» muestra `["Supermercado",120,...]` y unplanned 0.

### AUD-035 · Pagar una deuda baja el Patrimonio neto: el efectivo baja pero «Deudas» no
- **Severidad:** P1 · **Área:** Integración · **Informe unido:** PF-AUDIT-001 · **Estado de verificación:** Confirmado · **Sprint:** Duplicado de AUD-001
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** server/finance.js:1314-1320 (balance.debts usa `owedBalance(row)` = currentBalance guardado) vs server/finance.js:605-619 (Pasivos calcula `balanceAfter`); consumidores src/simple/patrimonioResumen.js:42, src/master/patrimonialSummary.js:51-61, src/trazaCuentas.js:330, src/etapas.js:105
- **Evidencia:** `node /tmp/audit-integration/scripts/s2.mjs` — Banco 2000, deuda Visa 1000 (saldo confirmado hoy). Pago deuda «Visa» $100 hoy desde Banco:
  `before    {"liquidToday":2000,"debts":1000,"netWorthToday":1000,"balanceAfter":1000}`
  `after txn {"liquidToday":1900,"debts":1000,"netWorthToday":900,"balanceAfter":900,"totalPaid":100}`
- **Actual vs esperado:** Pasivos dice «Saldo tras el pago 900», pero Patrimonio/Balance suman deuda 1000 y el patrimonio cae $100 por un movimiento que solo pasa dinero de una cuenta a una deuda. Esperado: patrimonio 1000 (usar balanceAfter cuando no es null, o mostrar explícitamente «deuda pendiente de actualizar»).
- **Causa raíz:** Balance/Patrimonio leen el saldo de estado de cuenta; los pagos posteriores al ancla solo se descuentan en Pasivos.
- **Impacto:** cifra principal de Patrimonio subestimada en la suma de pagos del mes hasta que la persona reescribe el saldo; cierres de patrimonio mensual (patrimonioMensual.js) pueden congelar el número malo. Condiciones: cualquier pago de deuda después de confirmar el saldo.
- **Solución:** en `balance.debts` usar `row.balanceAfter ?? owedBalance(row)` (con max 0) y exponer un flag cuando se usa el saldo guardado; mismo criterio en patrimonialSummary.
- **Dependencias, riesgo y esfuerzo:** S-M; revisar goldens de patrimonio y cierres.
- **Criterios de aceptación:** s2.mjs «after» netWorthToday=1000, debts=900.

### AUD-036 · Transferir a la tarjeta ligada a una deuda no cuenta como pago: Próximos sigue cobrando y el patrimonio baja
- **Severidad:** P2 · **Área:** Integración · **Informe unido:** PF-AUDIT-004 · **Estado de verificación:** Confirmado · **Sprint:** Duplicado de AUD-004
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** server/ledgerRules.js:50-53 (transferencias nunca cuentan); server/debtAccountLink.js (la liga deuda↔tarjeta es solo visual, src/pages/Cuentas.jsx:372); Cuentas › Transferir → Pasivos, Próximos, Patrimonio
- **Evidencia:** `node /tmp/audit-integration/scripts/s10.mjs` — Banco 2000, cuenta tarjeta «Visa card» ligada a deuda «Visa» 1000 (mín. 50, día 31). Transferir Banco→Visa card $200:
  `after transfer {"accts":[["Banco",1800],["Visa card",-200]],"liquid":1800,"debts":1000,"nw":800,"totalPaid":0,"status":"Pendiente","up":[["2026-12-31",50,"Pendiente"]]}`
  Si además se anota el pago por «Pagar deuda» (deuda txn desde Banco) el banco baja otros $200 (1600) y nw 600.
- **Actual vs esperado:** la tarjeta muestra -200 (abono) en Cuentas, pero la deuda ligada no se entera; Próximos y Pagos fijos piden el mínimo de mañana. Esperado: un abono a la cuenta tarjeta ligada se reconoce como pago de su deuda (o la transferencia a una tarjeta ligada se bloquea/redirige a «Pagar deuda»).
- **Causa raíz:** dos representaciones de la misma tarjeta (cuenta tipo tarjeta + deuda) sin regla que las concilie.
- **Impacto:** riesgo de doble pago o de doble registro que duplica la salida de efectivo. Condiciones: la persona paga la tarjeta con «Transferir» (camino natural en Cuentas).
- **Solución:** en countsTowardDebtPaid/allocateNamedPayments aceptar la pata `in` de una transferencia cuya cuenta destino es `debt.accountId`; o en Transferir detectar tarjeta ligada y ofrecer «Registrar como pago de Visa».
- **Dependencias, riesgo y esfuerzo:** M.
- **Criterios de aceptación:** s10.mjs tras transferencia → status «Pagado ✓», upcoming remaining 0.

### AUD-037 · Borrar el pago de un previsto y anotar otro gasto vuelve a marcar el previsto como pagado (id reutilizado)
- **Severidad:** P1 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-014 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#716, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** src/clientStore.js:1189-1205 (deleteTxn no limpia `plan.paidTxnId`), src/clientStore.js:125-131 (nextId = max+1; sin nube `idFloor` es 0, src/sync/cloud.js:391/935), server/finance.js:1221 (unlinkDeletedTxns solo al calcular, no se persiste); server/index.js:1161-1181 + server/db.js:90-91 (`id INTEGER PRIMARY KEY` sin AUTOINCREMENT: SQLite también reutiliza el rowid máximo); Futuro / Próximos / Liquidez / Mes
- **Evidencia:** `node /tmp/audit-integration/scripts/s13.mjs`
  `paid: plan.paidTxnId 1 txn 1`
  `after delete txn: pending [ [ 'Seguro carro', 'por_apartar' ] ] stored paidTxnId 1`
  `after new unrelated txn id 1 pending [] paid [ [ 'Seguro carro', 1, '2026-12-30' ] ]`
- **Actual vs esperado:** tras borrar el pago, el previsto vuelve a pendiente (bien), pero el siguiente gasto cualquiera (Alimentos $12.50) recibe el mismo id y el previsto «Seguro carro $300» vuelve a «pagado», enlazado a ese gasto, y desaparece de Futuro, Próximos y del pronóstico de caja. Esperado: el previsto sigue pendiente.
- **Causa raíz:** el vínculo plan→movimiento es un id numérico reutilizable y la limpieza (`unlinkDeletedTxns`) solo se aplica en lectura o en la siguiente mutación de planes, no al borrar el movimiento ni el mes.
- **Impacto:** obligación real ($300) desaparece del radar sin aviso. Condiciones: hogar local o servidor SQLite (sin nube activa); borrar el movimiento con el id más alto (lo normal: el último anotado) o borrar un mes; luego anotar cualquier cosa.
- **Solución:** en deleteTxn, deleteTransfer, deleteMonth (cliente y servidor) aplicar `model.plans = unlinkDeletedTxns(...)` y persistirlo; mejor aún, guardar en el plan también el `creationId` del movimiento y exigir que coincida (unlinkDeletedTxns/buildPlans). Para SQLite, AUTOINCREMENT o comprobar identidad.
- **Dependencias, riesgo y esfuerzo:** S para la limpieza; M para enlazar por creationId (migración de planes ya pagados).
- **Criterios de aceptación:** s13.mjs termina con el previsto en `pending` y `stored paidTxnId null`.

### AUD-038 · Los recurrentes («Repetir cada mes») no aparecen en Próximos, Pagos fijos, Calendario ni Liquidez
- **Severidad:** P2 · **Área:** Integración · **Informe unido:** PF-AUDIT-019 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** server/recurring.js (reglas + borradores) solo se leen en src/simple/MesPlan.jsx:341-490; `grep -l recurring` sobre server/finance.js, src/cashForecast.js, src/liquidityTimeline.js, src/financialMap.js, src/simple/pagosFijos.js, src/proximosStats.js → sin resultados
- **Evidencia:** `node /tmp/audit-integration/scripts/s12.mjs` — fijo «Vivienda» $450 el 5-dic con repeatMode "monthly":
  `{"rules":[["Vivienda","monthly",450]],"drafts":[["2026-12-05","confirmed",1]],"upcoming":[],"plansPending":0}` (hoy 30-dic; el cargo del 5-ene no está en ninguna lista de próximos).
- **Actual vs esperado:** la persona declaró que se repite, pero Próximos dice «Nada que pagar», el calendario está vacío y Liquidez no lo descuenta. Esperado: la próxima ocurrencia de cada regla activa aparece (como «por confirmar») en Próximos/Calendario/Liquidez, sin duplicar si ya hay renglón fijo con día o previsto del mismo nombre.
- **Causa raíz:** el motor de recurrentes vive aparte; sus borradores solo se crean al abrir/crear el mes y solo Mes los lee.
- **Impacto:** pronóstico de caja optimista en la suma de los recurrentes del horizonte. Condiciones: recurrentes sin renglón fijo con día de pago equivalente.
- **Solución:** exponer en el estado las ocurrencias de `occurrencesInMonth` para el horizonte de Próximos (30 días) y sumarlas en upcoming/cashForecast con la misma deduplicación por nombre que usa subscriptionPlanBridge.candidates.
- **Dependencias, riesgo y esfuerzo:** M.
- **Criterios de aceptación:** s12.mjs → upcoming contiene «Vivienda 2027-01-05 450».

### AUD-039 · Hábito (Hoy) ignora las emociones de los gastos; Patrones sí las cuenta como impulso
- **Severidad:** P3 · **Área:** Lógica de negocio · **Informe unido:** PF-AUDIT-051 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** src/simple/conducta.js:254-268 (`habito` solo lee marcas de Cierre) vs 160-196 (`patrones`: un día con emoción y sin Cierre = impulsivo); regla del proyecto: toda emoción etiquetada, Feliz incluida, cuenta como impulso
- **Evidencia:** `node /tmp/audit-integration/scripts/s11.mjs` — 14 cierres «planeado» (1-14 dic), gasto «Feliz» el 20-dic sin cierre y otro «Feliz» el 10-dic (cierre planeado):
  `patrones {"dias":15,"impulsoDias":1,"emociones":[{"id":"feliz","total":90,"count":2}]}`
  `habito {"registrados":14,"impulsivos":0,"planeados":14}`
- **Actual vs esperado:** la tarjeta Hábito dice 14/14 planeados y 0 impulsivos en 30 días; Patrones del mismo periodo cuenta 15 días y 1 impulsivo, y $90 de gasto con emoción. Esperado: misma definición de «día registrado/impulsivo» en ambas (al menos sumar a Hábito los días con gasto etiquetado y sin Cierre). Además el 10-dic (Cierre «planeado» + gasto Feliz) queda como día planeado en ambas: el Cierre pisa la etiqueta del gasto, lo que choca con la regla «Feliz sí cuenta» a nivel de día.
- **Causa raíz:** dos funciones con reglas propias en el mismo archivo.
- **Impacto:** mensaje de progreso más optimista que los datos. Condiciones: anotar emoción en gastos sin cerrar el día.
- **Solución:** extraer la construcción de `estado` (marcas + respaldo por emoción) de `patrones` y reutilizarla en `habito`; decidir y documentar si un gasto con emoción convierte un día «planeado» en «ambos».
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** s11.mjs → habito.registrados=15, impulsivos≥1.

### AUD-040 · Suscripciones (PRs #700-#705) no tienen ninguna superficie y no se enteran de cambios en cuentas/categorías
- **Severidad:** P3 · **Área:** Integración · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** src/api.js:105-107 y src/clientStore.js:1384-1418 (changeSubscription, previewSubscriptionPlan, createSubscriptionPlan) — `grep -rn "changeSubscription\|previewSubscriptionPlan\|createSubscriptionPlan\|subscriptionsV1" src --include=*.jsx` no devuelve nada; solo sync/merge.js y cloud.js tocan el libro. src/clientEntityApi.js:271-288 (deleteAccount) y :131-153 (patchCategory) no tocan `settings.subscriptionsV1`; server/subscriptionPlanBridge.js:40-46, 141-143 (cuenta por `accountCreationId`), 162 (`blocked` excluye el solapamiento con renglones de presupuesto)
- **Evidencia:** código citado. Escenarios derivados: (1) borrar la cuenta del contrato → `actualAccount` devuelve `{ok:false}` y todo ciclo queda «La cuenta del contrato no tiene una identidad confirmada» para siempre; (2) renombrar la categoría «Streaming» → el contrato sigue con `category:"Streaming"`, el previsto nace con esa categoría y al pagarlo (planPayment usa `plan.category` como nombre) el gasto cae «sin línea»; (3) un renglón fijo «Netflix» con día de pago (ya es vencimiento en Próximos) no bloquea crear el previsto «Netflix» → aparece en Próximos como gasto fijo y en Futuro como previsto.
- **Actual vs esperado:** la función existe solo como API y en la sincronización; nadie puede crear ni ver contratos. Esperado: o bien una pestaña/entrada (regla: no quitar features, así que añadir acceso) o marcarla explícitamente como inacabada; y que borrar cuenta / renombrar categoría actualicen o avisen en los contratos.
- **Causa raíz:** integración backend sin cableado a la UI ni a los flujos de renombre/borrado.
- **Impacto:** hoy ninguno en dinero (inalcanzable); deuda técnica que se convertirá en inconsistencias cuando se exponga. Condiciones: —
- **Solución:** añadir `subscriptionsV1` a renameUses (category) y a deleteAccount (bloquear o desvincular con aviso); tratar renglones `fijo` con `dueDay` como cobertura bloqueante en previewSubscriptionPlan; exponer una vista mínima.
- **Dependencias, riesgo y esfuerzo:** S para los enganches; M para la vista.
- **Criterios de aceptación:** caso en server/subscriptionPlanBridgeCases.js: tras deleteAccount, el contrato queda sin cuenta (o la baja se bloquea); tras patchCategory, contract.category = nuevo nombre.

### AUD-041 · Borrar una deuda deja sus previstos y pagos sueltos vivos; una deuda nueva con el mismo nombre hereda todo el historial
- **Severidad:** P2 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-020 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration.md`
- **Archivo:** src/clientEntityApi.js:100-104 (deleteDebt solo filtra `model.debts`); server/finance.js:499-503, 586-591 (pagos ligados por nombre); Pasivos → Futuro, Liquidez, Pagos sueltos
- **Evidencia:** `node /tmp/audit-integration/scripts/s14.mjs` — deuda «Visa» con pago deuda $200, pago suelto $100 y previsto deuda «Abono Visa» $150 (ene). Tras borrarla:
  `after deleteDebt {"debts":0,"plansPending":[["Abono Visa","deuda","Visa"]],"manual":1,"unplanned":{"total":200,"rows":[{"name":"Visa","amount":200}]}}`
  Crear otra «Visa» (saldo y original 300): `{"totalPaid":300,"percentPaid":1}`
- **Actual vs esperado:** el previsto de $150 a una deuda que ya no existe sigue restando en Futuro/Liquidez; el pago de diciembre pasa a «Gastaste $200 sin línea»; y una tarjeta nueva con el mismo nombre nace «100% pagada» con $300 de pagos de la vieja. Esperado: al borrar, avisar/ofrecer qué hacer con previstos y pagos (borrar, conservar como historial cerrado), y que una deuda nueva no herede pagos anteriores a su creación (o pedir otro nombre).
- **Causa raíz:** sin clave de deuda en txns/manualPayments/plans; borrado sin cascada ni guardia (a diferencia de deleteAccount, que bloquea).
- **Impacto:** pronóstico de caja con salida fantasma; % pagado y plan de salida falsos para la deuda nueva. Condiciones: cerrar una deuda borrándola y luego abrir otra con el mismo nombre («Visa», «Préstamo»).
- **Solución:** guardia como deleteAccount («Tiene N previstos y M pagos: ¿archivar?»); al crear una deuda con nombre usado, filtrar pagos anteriores a su fecha de alta o exigir nombre distinto.
- **Dependencias, riesgo y esfuerzo:** S-M.
- **Criterios de aceptación:** s14.mjs → deleteDebt pide confirmación o retira el previsto; deuda nueva totalPaid 0.

### AUD-042 · Topes de día/semana huérfanos al borrar el renglón (o la categoría): siguen en Hoy, no se pueden quitar y bloquean borrar la cuenta
- **Severidad:** P1 · **Área:** Integración · **Informe unido:** PF-AUDIT-025 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#721, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration2.md`
- **Archivo:** src/clientEntityApi.js:216-220 (deleteBudget), :159-163 (deleteCategory); server/index.js:607-614, 547-554; src/simple/Organizar.jsx:403,420-422,451-457 (el editor solo ofrece topes para `categoryBars` = renglones); src/simple/topes.js:220-227 (topesHoy pinta todo tope guardado); src/clientEntityApi.js:261 / server/index.js:723 (guardia de deleteAccount)
- **Evidencia:** `node /tmp/audit-integration2/scripts/t1.mjs` (store real del navegador): crear cuenta Efectivo, categoría+renglón «Antojos» $100, topes `[{Antojos, dia 10, semana 40, cuentaId: Efectivo}]`, borrar el renglón y la categoría →
  `bars after: []  settings.topes: [{"categoria":"Antojos","seccion":"variable","dia":10,"semana":40,"cuentaId":1}]`
  `Hoy topes rows: [["Antojos",10,40]]`
  `deleteAccount FAIL: Desvincula la cuenta de las categorías en Presupuesto antes de borrarla`
- **Actual vs esperado:** Hoy sigue mostrando «Topes de hoy/semana: Antojos» y el enlace «Cambiar topes →» lleva a Presupuesto, donde ya no hay fila de Antojos para vaciar el tope ni desvincular la cuenta. Borrar la cuenta queda bloqueado con un mensaje que manda a un lugar donde no hay nada que tocar. Esperado: al borrar el renglón (o la categoría) se borra o se ofrece borrar su tope; o el editor lista también los topes sin renglón.
- **Causa raíz:** deleteBudget/deleteCategory solo filtran su tabla; `settings.topes` se limpia solo en renameUses. El editor de topes itera renglones, no topes guardados.
- **Impacto:** aviso diario falso en Hoy; cuenta imposible de borrar sin reimportar JSON. Condiciones: borrar un renglón o categoría que tenía tope de día/semana o cuenta ligada.
- **Solución:** en ambos runtimes, deleteBudget (si no queda otro renglón con ese nombre/sección) quita el tope de `settings.topes`; o en Organizar añadir filas «Topes sin renglón» con botón Quitar. Igual en el mensaje de deleteAccount nombrar la categoría huérfana.
- **Dependencias, riesgo y esfuerzo:** S. Tocar clientEntityApi, server/index.js y merge de topes (lista sin id, ver findings-sync).
- **Criterios de aceptación:** tras borrar el renglón con tope, `settings.topes` no contiene la categoría (o Presupuesto la muestra con Quitar) y `deleteAccount` funciona.

### AUD-043 · «Ocultar 24 h» y «Marcar leído» se pierden a medianoche en avisos cuyo texto no cambió (Cobro, Semana, Liquidez)
- **Severidad:** P2 · **Área:** UI/UX · **Informe unido:** PF-AUDIT-042 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#741)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration2.md`
- **Archivo:** src/noticeCenter.js:19-23 (evidence de `payday`, `semana`, `liquidez` incluye `state.today` y `upcoming(state)` con `r.days`); src/noticeStore.js:122-135 (`reconcile` borra la pausa y la marca de leído si cambia la revisión); src/simple/DailyNoticeTray.jsx:65,42 (botón «Ocultar durante 24 horas»)
- **Evidencia:** `node /tmp/audit-integration2/scripts/t3.mjs` (mismo modelo, sin tocar datos; solo cambia el reloj de 29-dic 23:00 a 30-dic 00:30):
  `signal:payday compact CHANGED | 1 pago · $60 · Datos incompletos => 1 pago · $60 · Datos incompletos`
  `signal:semana compact CHANGED | 1 pago en 7 días · Datos incompletos => 1 pago en 7 días · Datos incompletos`
  `signal:liquidez compact CHANGED | Mínimo proyectado: $150 el 29 dic … => … el 30 dic …`
  (atraso, avalanche, buffer, habit, upcoming:incomplete: SAME)
- **Actual vs esperado:** el botón promete «Ocultar durante 24 horas»; si se oculta a las 23:00, el aviso de Cobro/Semana vuelve a las 00:00 con el mismo texto, y su «Leído» vuelve a «Sin leer». Esperado: la pausa dura lo prometido salvo que cambie lo que el aviso dice (monto, número de pagos, nivel).
- **Causa raíz:** la huella de evidencia incluye datos que cambian solos cada día (fecha de hoy, días restantes de cada vencimiento) en vez de solo los hechos que el aviso comunica.
- **Impacto:** sin efecto en dinero; avisos «vuelven» sin razón, el usuario pierde confianza en la bandeja y se entrena a ignorarla. Condiciones: diario, para cualquiera que use Ocultar o Leído en esos tres avisos.
- **Solución:** quitar `state.today` y `days` de la evidencia de `payday`/`semana`/`liquidez`; usar fechas absolutas (`date`, `remaining`, `status`) y el `value/status` de la señal. Para Liquidez, la fecha del mínimo ya está en `status`.
- **Dependencias, riesgo y esfuerzo:** S; revisar verify-daily-notice-tray-browser.mjs y pruebas de noticeStore que fijan revisiones.
- **Criterios de aceptación:** mismo modelo evaluado con `today` = D y D+1 (sin vencimientos que crucen) da la misma `revision` para los tres avisos; un cambio real (nuevo pago, monto) sí la cambia.

### AUD-044 · Hoy «Lo próximo» muestra $0 (o solo lo que falta apartar) para un previsto ya apartado, y lo pone delante de un pago real de la semana
- **Severidad:** P2 · **Área:** Integración · **Informe unido:** PF-AUDIT-034 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#756)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration2.md`
- **Archivo:** src/simple/Hoy.jsx:934-941 (`amount: plan.missing ?? plan.amount`), :427-434 (render «{money(amount)} · en N días · gasto planeado»); server/plansJournal.js:236-246 (`missing` = monto − apartado)
- **Evidencia:** `node /tmp/audit-integration2/scripts/t5.mjs` (copia literal de `nextThing`): previsto «Seguro carro» $480, vence 2-ene-2027, apartado $480 →
  `[{"name":"Seguro carro","amount":0,"date":"2027-01-02","days":3,"origen":"plan","status":"listo"}]`
  mientras `plans.dated` dice `amount:480, saved:480, missing:0, status:"listo"`.
- **Actual vs esperado:** la tarjeta dice «Seguro carro · $0 · en 3 días · gasto planeado»; con apartado parcial de $300 diría $180 aunque el cargo sea $480. Metas/Próximos muestran $480 «listo». Esperado: mostrar el monto del pago ($480) y, aparte, «apartado ✓» o «faltan $180 por apartar». Un previsto ya cubierto no debería ganarle el único hueco de la tarjeta a un mínimo de deuda que vence en la misma semana y aún no tiene dinero reservado (la lista se ordena solo por `days`).
- **Causa raíz:** se mezclan dos magnitudes («cuánto falta apartar» y «cuánto se paga») en un solo campo `amount`.
- **Impacto:** cifra engañosa en la pantalla principal; el usuario puede creer que ese pago ya no cuesta nada o pasar por alto el pago de deuda que venía después. Condiciones: cualquier previsto con algo apartado y vencimiento ≤ 7 días.
- **Solución:** `amount: plan.amount`, añadir `pendienteApartar: plan.missing` y mostrarlo en la línea; ordenar con desempate que priorice lo no cubierto (`status!=="listo"`), o saltar los `listo` si hay otra obligación en 7 días.
- **Dependencias, riesgo y esfuerzo:** S. Revisar pruebas de Hoy (verify-hoy*, verify-dia-a-dia-browser.mjs) que fijen el texto.
- **Criterios de aceptación:** con el caso de arriba la tarjeta muestra «$480 · en 3 días · apartado»; con un mínimo de deuda a 5 días sin cubrir, la tarjeta prioriza ese mínimo o muestra ambos.

### AUD-045 · La ventana de «Próximos N días» (ajuste `windowDays`) recorta en silencio Hoy, el Calendario, la Liquidez de 14 días y «próximo pago» de Deudas
- **Severidad:** P1 · **Área:** Integración · **Informe unido:** PF-AUDIT-029 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#728)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration2.md`
- **Archivo:** server/finance.js:841,893,897 (`upcoming.rows` = ventana del ajuste; `horizonRows` = 30 días fijos); consumidores de `rows`: src/simple/simpleModel.js:221 (Hoy «Lo próximo» vía `upcomingBills(state,7)`), src/financialMap.js:123 (Calendario/Mapa financiero), src/liquidityTimeline.js:82 (avisos «vencimientos no proyectados» de la liquidez), src/DueCalendar.jsx:5, src/simple/AssistedPlanner.jsx:32, src/simple/Pasivos.jsx:291, src/pages/Deudas.jsx:179,244, src/master/PatrimonialOverview.jsx:15; señales usan `horizonRows` (src/simple/senales.js:179,343). El ajuste se cambia en src/pages/Proximos.jsx:65-69 (1–366 días).
- **Evidencia:** `node /tmp/audit-integration2/scripts/t6.mjs` (deuda Visa, mínimo $45, vence en 6 días):
  `windowDays=30 | upcoming.rows: Visa,2027-01-05,6 | horizonRows: Visa,6 | Hoy upcomingBills(7): Visa | señal semana: 1 pago en 7 días`
  `windowDays=5 | upcoming.rows:  | horizonRows: Visa,6 | Hoy upcomingBills(7): (vacío) | señal semana: 1 pago en 7 días`
  `windowDays=30 liquidez14 excluded: {… "due":1,"dueOut":45 …} | calendar due events: Visa@2027-01-05`
  `windowDays=5 liquidez14 excluded: {… "due":0,"dueOut":0 …} | calendar due events:`
- **Actual vs esperado:** con la ventana en 5 días, Hoy dice a la vez «1 pago en 7 días» (señal) y «Lo próximo: Nada en los próximos 7 días» (tarjeta); el Calendario no pinta el vencimiento del día 6; la Liquidez de 14 días deja de advertir que hay $45 de vencimientos sin proyectar (parece completa); Deudas pierde «próximo pago». Esperado: el ajuste solo cambia la lista de la pestaña Próximos; las demás vistas usan su propio horizonte (7, 14, mes del calendario) sobre una fuente común.
- **Causa raíz:** `upcoming.rows` sirve a la vez de «lista filtrada para Próximos» y de «fuente de vencimientos» para otras vistas; solo las señales migraron a `horizonRows`.
- **Impacto:** pagos que no aparecen en Hoy/Calendario y una liquidez que oculta salidas; con ventana < 14 días un usuario puede gastar dinero ya comprometido. Condiciones: el usuario baja la ventana de Próximos por debajo de 7/14/30 días (o la sube: entonces el calendario sí ve más allá, también inconsistente).
- **Solución:** exponer en compute() una lista de vencimientos con horizonte fijo amplio (p.ej. 45–60 días, o `max(windowDays, 45)`) y hacer que Hoy, Calendario, Liquidez, Deudas y Planificador filtren por su propio horizonte; dejar `rows` solo para Próximos.
- **Dependencias, riesgo y esfuerzo:** M (varios consumidores). Riesgo: rendimiento de `upcomingForWindow` con más días; tests golden de Próximos.
- **Criterios de aceptación:** con `windowDays=5` y un pago a 6 días, Hoy «Lo próximo», el Calendario y `buildLiquidityTimeline(s,14).excluded.due` siguen viéndolo; la pestaña Próximos sí se limita a 5 días.

### AUD-046 · Con estrategia «Bola de nieve» guardada, la señal «Avance en la deuda» sigue diciendo «Foco <mayor APR>» (y se llama «Avalancha») mientras su fecha de salida es la de Bola de nieve
- **Severidad:** P2 · **Área:** Integración · **Informe unido:** PF-AUDIT-038 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration2.md`
- **Archivo:** src/panoramaSignals.js:203-250 (`avalancheProgress` usa siempre `debts.highest`, label "Avalancha"; `meta` usa `state.dashboard.freeLabel`); server/finance.js:764 (`highest` = avalancheRank 1), :908-1164 (simulador con `settings.strategy`); src/simple/deudasEncabezado.js:41-75 (encabezado sí respeta la estrategia); ajuste guardado por Simulador/Deudas (`settings.strategy`).
- **Evidencia:** `node /tmp/audit-integration2/scripts/t7.mjs` — Tarjeta A $3000 APR 25%, Préstamo B $200 APR 10%, `strategy: "Bola de nieve"`, extra $100:
  `signal: Avalancha | Foco Tarjeta A · sin pago este mes | level caution`
  `Deudas header estrategia: Bola de nieve libre: May-2028`
  `state.debts.highest: {"name":"Tarjeta A",…} | smallest: {"name":"Préstamo B","balance":200}`
  `dashboard.freeLabel: May-2028 | simulator strategy: Bola de nieve`
- **Actual vs esperado:** Metas/centro de avisos dicen «Foco Tarjeta A» y «Estimado May-2028»; el plan que produce esa fecha ataca primero Préstamo B. Esperado: el foco de la señal sigue la estrategia guardada (Bola de nieve → menor saldo; Híbrida → la regla del simulador) o la señal dice explícitamente que es la vista Avalancha.
- **Causa raíz:** la señal se escribió para Avalancha y no lee `settings.strategy`; `debts.smallest` existe pero no se usa.
- **Impacto:** el usuario recibe dos consejos contradictorios sobre a qué deuda mandar el extra; con Bola de nieve el aviso «sin pago este mes» empuja a pagar la deuda que su plan deja para después. Condiciones: estrategia ≠ Avalancha (Ajustes de Simulador/Deudas).
- **Solución:** elegir el foco con `normalizeDebtStrategy(state.settings?.strategy)` (`smallest` para Bola de nieve; para Híbrida, el primer objetivo de `simulate`), y etiquetar con el nombre de la estrategia.
- **Dependencias, riesgo y esfuerzo:** S. Relacionado (no igual) con el hallazgo de ronda 1 «APR empatado» (findings-math-debt), que es otra causa de foco distinto.
- **Criterios de aceptación:** con el caso de arriba la señal dice «Foco Préstamo B» (o «Bola de nieve · foco Préstamo B»); con Avalancha no cambia.

### AUD-047 · Borrar (en el navegador) una deuda/renglón/categoría/mes/pago suelto que ya no existe «funciona», dice «Se quitó…» y pisa el Deshacer del borrado real
- **Severidad:** P2 · **Área:** Persistencia y sincronización · **Informe unido:** PF-AUDIT-037 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#742)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-integration2.md`
- **Archivo:** src/clientEntityApi.js:110-114 (deleteDebt), :159-163 (deleteCategory), :216-220 (deleteBudget); src/clientStore.js:982-996 (deleteMonth), deletePayment; src/clientStore.js:469-481 (`mutateDestructive` solo revierte el registro de deshacer si `fn` lanza — su propio comentario dice «p. ej. un id que ya no existe»). Contraste: server/index.js:496-499, 547-550, 607-610, 636-639 responden 404; en el cliente deleteAccount/deleteTxn/deletePlan sí fallan.
- **Evidencia:** `node /tmp/audit-integration2/scripts/t8.mjs` (ids 999 inexistentes): `deleteDebt → OK (sin error) undo:{"label":"el pasivo"…}`, igual deleteCategory, deleteBudget, deleteMonth, deletePayment; `deleteAccount → error: No encontré esa cuenta`, `deleteTxn → error…`, `deletePlan → error…`.
  `node /tmp/audit-integration2/scripts/t9.mjs`: borrar «Visa» y repetir el mismo borrado →
  `2º borrado (no-op) → debts: 0 undo: {"label":"el pasivo",… "13:53:11.401Z"}` · `Deshacer → debts: 0 []` · `Deshacer otra vez → error: No hay nada que deshacer`
- **Actual vs esperado:** la segunda llamada no borra nada pero guarda una foto nueva (ya sin la deuda) como «deshacer»; al pulsar Deshacer no vuelve la deuda y el deshacer real se perdió. Esperado (como el servidor y como deleteTxn): «No encontré esa deuda», sin tocar el deshacer.
- **Causa raíz:** esos cinco `delete*` filtran sin comprobar que el id existía, así que `mutateDestructive` nunca hace rollback.
- **Impacto:** pérdida del único deshacer de un borrado destructivo (deuda con su configuración, mes con todos sus movimientos). Condiciones: vista desactualizada que vuelve a borrar algo ya borrado (otra pestaña, otro aparato tras sincronizar, reintento de la cola de guardado) — además divergencia de comportamiento con el servidor SQLite.
- **Solución:** en los cinco, `if (!model.X.some(r => r.id === Number(id))) fail("No encontré …")` antes de filtrar, igual que deleteAccount.
- **Dependencias, riesgo y esfuerzo:** S. Revisar verify-client.js / verify-api-guards.js (ya fijan el 404 del servidor; añadir el caso del cliente).
- **Criterios de aceptación:** `deleteDebt(999)` lanza «No encontré esa deuda» y `undo()` tras el doble borrado devuelve la deuda.

### AUD-048 · Subida confirmada en el servidor pero con respuesta perdida + edición posterior duplica deudas, renglones de presupuesto y categorías
- **Severidad:** P0 · **Área:** Persistencia y sincronización · **Informe unido:** PF-AUDIT-002 · **Estado de verificación:** Confirmado (unión real reproducida; camino de cloud.js leído) · **Sprint:** Corregido (#717, unido); sin creationId en deudas/renglones sigue abierto (AUD-051)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-sync.md`
- **Archivo:** src/sync/cloud.js:564-571 (pushModel), 594-678 (runOnce: `row.rev !== meta.baseRev` → `mergeModels(meta.base, local, row.model)`), 712-718 (catch de red sin tocar meta); src/sync/merge.js:167-176 (distinctNewRows), 222-227 (reId), 316-329 (specs: debts/budgetLines/categories no están y no tienen creationId); src/clientEntityApi.js:31-50 (deuda sin creationId), 179-188 (budgetLine sin creationId), 124 (categoría sin creationId). Deudas, Presupuesto, Categorías.
- **Evidencia:** `node /tmp/audit-sync/scripts/p3-ambiguous.mjs /tmp/audit-sync/repo` →
  `debts: [[1,"Visa",400],[2,"Visa",500]]`, `budgetLines: [[1,"Renta",850],[2,"Renta",800]]`, `categories: [[1,"Comida"],[2,"Cine y series"],[3,"Cine"]]`, `total debt: 900 expected 400`, `monthly fixed budget: 1650 expected 850`, `choques: 0`. Control con txns (tienen creationId): `[[1,12]]` correcto.
  Secuencia real: crear deuda «Visa» 500 → la subida `panel_commit` llega y se aplica (rev N+1) pero la respuesta se pierde (red móvil cae / app se suspende) → `syncNow` cae en el catch de red y NO escribe meta (sigue base=B0, baseRev=N) → la persona baja el saldo a 400 sin conexión → al volver: fetchRev=N+1≠N → fetchRow → base=B0, local=L2, nube=L1 → la deuda es «nueva en los dos lados» con campos distintos → `distinctNewRows` → la de la nube recibe id 2.
- **Actual vs esperado:** queda la deuda dos veces (400 y 500), el renglón fijo dos veces (850 y 800), la categoría dos veces; sin aviso de choque. Esperado: una sola fila con la edición local (como pasa con txns gracias a creationId).
- **Causa raíz:** la unión distingue «la misma fila» de «dos filas nuevas con el mismo id» por `creationId`; sin él compara todo el contenido. Las colecciones creadas sin `creationId` (debts, budgetLines, categories, journal, months) no sobreviven a una base atrasada respecto a la propia subida del aparato.
- **Impacto:** total de deudas y presupuesto mensual inflados (dinero), prioridad Avalancha/Bola de nieve alterada, duplicado persiste y se sube a la nube y al otro aparato. Condiciones: respuesta perdida tras commit (frecuente en móvil: `pagehide`/`visibilitychange` lanza la subida justo al salir, cloud.js:805-833) o meta que no se pudo escribir por cuota (cloud.js:150-157 lanza en el segundo setItem) y luego edición de la fila recién creada antes de que la siguiente sincronización termine.
- **Solución:** dar `creationId` a deudas, budgetLines, categorías (y meses/diario) al crearlas y en `migrateModel` para filas existentes; añadirlas a `tracksCreation`/specs en unirHogares. Además, ante error de red en `pushModel`, antes de unir comprobar si `row.model` es igual a lo que este aparato intentó subir (guardar en meta un hash/`pendingPush` antes del RPC) y tratarlo como base.
- **Dependencias, riesgo y esfuerzo:** M. Toca merge.js (specs), clientEntityApi, migrateModel; regresión en verify-sync-merge/verify-sync-generated.
- **Criterios de aceptación:** p3-ambiguous.mjs da 1 deuda (400), 1 renglón (850), 2 categorías; prueba en verify-sync-merge con base anterior a la propia subida para cada colección.

### AUD-049 · Reglas del banco y topes (listas sin id) editados en dos aparatos: se descarta toda la lista de la nube
- **Severidad:** P2 · **Área:** Persistencia y sincronización · **Informe unido:** PF-AUDIT-032 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-sync.md`
- **Archivo:** src/sync/merge.js:56-59 (isIdList exige `id`), 87-100 (mergeValue: lista sin id con cambios en ambos lados → `anotarChoque` y gana local entera); server/reglasSettings.js:61-73 y server/topesSettings.js:69 (filas `{texto,seccion,categoria}` / `{categoria,seccion,dia,semana,cuentaId}` sin id). Ajustes → Reglas, Presupuesto → Topes.
- **Evidencia:** `node /tmp/audit-sync/scripts/p2-merge.mjs /tmp/audit-sync/repo` → caso A (móvil agrega regla «walmart», compu agrega «shell»): `A reglas: [ 'uber', 'walmart' ] choques: [ 'settings.reglas' ]`; caso B (uno cambia el tope diario de Comida, otro agrega tope a Transporte): `B topes: [{"categoria":"Comida",...,"dia":30,...}] choques: [ 'settings.topes' ]` — el tope de Transporte desaparece.
- **Actual vs esperado:** cambios a filas distintas se tratan como un solo choque de la lista completa; el aviso solo permite elegir una lista u otra (usarDescartado reemplaza), así que no hay forma de quedarse con ambas. Esperado: unir por clave natural (reglas: `seccion+textoRegla(texto)`; topes: `seccion:categoria` minúsculas, la misma clave que ya usa normalizeTopes) y solo chocar si la misma clave cambió en ambos lados.
- **Causa raíz:** la unión genérica solo une filas de listas con `id`.
- **Impacto:** reglas de categorización y topes/cuenta sugerida perdidos tras trabajar offline en dos aparatos; categorización bancaria posterior incorrecta. Condiciones: ambos aparatos tocan la misma lista entre sincronizaciones.
- **Solución:** merge por clave natural para settings.reglas y settings.topes (y retos si aplica) en unirHogares, igual que mergeCycleHistory.
- **Dependencias, riesgo y esfuerzo:** S-M; ojo con renameTopes/renameReglas (renombres cambian la clave).
- **Criterios de aceptación:** casos A y B de p2-merge.mjs devuelven 3 reglas y 2 topes sin choque; un choque solo si la misma clave cambió distinto.

### AUD-050 · Renombrar una categoría en un aparato y anotar con el nombre viejo en el otro deja movimientos huérfanos sin aviso
- **Severidad:** P2 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-033 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-sync.md`
- **Archivo:** src/clientEntityApi.js:128-157 (patchCategory renombra en txns vía renameUses solo en este aparato); src/sync/merge.js:405-406 (solo hay reconciliación de renombres para recurringDrafts). Presupuesto/Categorías, Patrones, Topes.
- **Evidencia:** p2-merge.mjs casos C y C2 → `C categories: [ 'Super', 'Transporte' ] txns: [ '1:Super:10', '2:Comida:42' ] topes: [ 'Super' ] choques: 0` (igual en la dirección inversa).
- **Actual vs esperado:** el gasto de 42 queda con categoría «Comida», que ya no existe; no cuenta contra el presupuesto/tope de «Super» y no hay aviso. Esperado: al unir, aplicar el renombre (categoría con mismo id cuyo nombre cambió en un lado) a las filas nuevas del otro lado (txns.name, plans, topes, reglas, retos), como reconcileRecurringDraftRenames.
- **Causa raíz:** las referencias a categoría son por nombre, y el renombre es una operación sobre muchas filas que la unión por fila no conoce.
- **Impacto:** gastos fuera de su categoría → presupuesto y topes subestimados; Patrones/Retos mal contados. Condiciones: renombre en un aparato + anotación offline con el nombre viejo en otro antes de sincronizar.
- **Solución:** en unirHogares detectar `base.categories[id].name !== lado.categories[id].name` y llamar a renameUses sobre las filas del otro lado antes de unir.
- **Dependencias, riesgo y esfuerzo:** M.
- **Criterios de aceptación:** caso C da txns `2:Super:42`.

### AUD-051 · Crear la misma categoría en dos aparatos sin conexión deja dos categorías con el mismo nombre y grupo
- **Severidad:** P3 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-058 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-sync.md`
- **Archivo:** src/sync/merge.js:178-233 (categories por id, sin clave natural); src/clientEntityApi.js:121 (la unicidad grupo+nombre solo se valida al crear); migrateModel no deduplica (p3b.mjs).
- **Evidencia:** p2-merge.mjs caso F → `F categories: [ '1:Comida', '2:Transporte', '3:Cine', '4:Cine', '5:Gym' ]`.
- **Actual vs esperado:** dos «Cine» en variable; renombrar una mueve todos los movimientos «Cine» (renameUses es por nombre) y la otra queda vacía. Esperado: deduplicar categorías por (group,name) tras unir, como dedupeMonths.
- **Causa raíz:** sin clave natural en la unión de categorías.
- **Impacto:** listas duplicadas en selects/presupuesto; confusión. Condiciones: misma categoría creada en ambos aparatos offline.
- **Solución:** dedupeCategories(model) post-merge conservando la de menor id.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** caso F da una sola «Cine».

### AUD-052 · «Reemplazar todo» (importar JSON) se une con la nube en vez de reemplazarla cuando el aparato está atrasado
- **Severidad:** P1 · **Área:** Persistencia y sincronización · **Informe unido:** PF-AUDIT-013 · **Estado de verificación:** Confirmado (unión real reproducida; camino leído) · **Sprint:** Corregido (#727)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-sync.md`
- **Archivo:** src/TusDatos.jsx:141-157 y 322 (texto: «Reemplazar todo borra lo actual, también en la nube y en tus otros aparatos»); src/clientStore.js:684-702 (importModel → reemplazarHogar → persist → onLocalWrite solo marca dirty); src/sync/cloud.js:812-823 (onLocalWrite), 630-678 (runOnce: rev de la nube ≠ baseRev → `mergeModels(meta.base, importado, nube)`). Contraste: restoreCloudVersion (cloud.js:968-982) sí sincroniza primero y se niega con cambios sin subir; la importación no.
- **Evidencia:** `node /tmp/audit-sync/scripts/p4-import.mjs /tmp/audit-sync/repo` →
  `after 'Reemplazar todo' + sync: [[1,"Comida",10],[2,"Gas",45],[3,"Uber",15]] debts: [["Visa",850]] choques: 0` vs `expected (imported): [[1,"Comida",10]] debts: []`.
  Secuencia: la compu abre sin conexión o antes de su primera sincronización (base rev N) mientras el móvil ya subió rev N+1 (agregó «Uber», cambió «Gas», bajó la deuda) → en la compu se importa un respaldo con «Reemplazar todo» → al subir, la importación se trata como «cambios de este aparato» y se une: lo que el móvil agregó/cambió reaparece, lo borrado por la importación revive si el otro lado lo tocó.
- **Actual vs esperado:** el hogar resultante no es el JSON importado ni se avisa; se mezcla con datos que la persona quería reemplazar. Esperado: o bien la importación sincroniza/bloquea antes (como restoreCloudVersion), o bien se sube como reemplazo explícito (subir el modelo importado contra la rev actual de la nube sin unir, p. ej. marcando en meta `replaceAtRev` / generación del hogar).
- **Causa raíz:** markHouseholdReplacement (clientStore.js:548-566) solo se usa localmente; cloud.js no distingue un reemplazo de hogar de una edición normal.
- **Impacto:** restaurar un respaldo (caso típico tras un error grave) puede dejar movimientos y saldos de deuda que la persona quería quitar, y subirlos a todos los aparatos. Condiciones: importar/«Empezar de cero» (resetToSeed, mismo camino) con la base local por detrás de la nube.
- **Solución:** antes de importModel/resetToSeed con nube activa, `await syncNow()` y bloquear si queda pendiente (reutilizar restoreBlocker); tras reemplazar, escribir meta con flag de reemplazo y en runOnce, si está, empujar el modelo local con `expectedRev = row.rev` sin mergeModels (tras respaldo local).
- **Dependencias, riesgo y esfuerzo:** M; tocar cloud.js runOnce y TusDatos.
- **Criterios de aceptación:** prueba de cloud.js con supabase falso (como verify-sync-offline.js): base rev 3, nube rev 4 con fila extra, importar JSON → tras sync la nube y el aparato son exactamente el JSON importado (o la importación se rechaza con mensaje).

### AUD-053 · Con el almacenamiento casi lleno, guardar falla aunque la copia «base» de sincronización (otro hogar entero) se podría soltar; el mensaje pide borrar movimientos
- **Severidad:** P2 · **Área:** Persistencia y sincronización · **Informe unido:** PF-AUDIT-040 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-sync.md`
- **Archivo:** src/storageSafety.js:58-80 (writeModel lanza `cuota` sin intentar liberar nada); src/sync/cloud.js:150-157 (writeMeta guarda `base` = modelo completo en `<STORAGE_KEY>.sync`; solo la suelta cuando falla la meta, no cuando falla el modelo; si el segundo setItem también falla, la excepción sale sin capturar desde commitLocalBase:240-249 después de un push ya confirmado), 812-823 (onLocalWrite reescribe la meta con la base en cada primera escritura). Toda escritura en Pages con nube activa.
- **Evidencia:** `node /tmp/audit-sync/scripts/p5-quota.mjs /tmp/audit-sync/repo` →
  `model chars 316747 sync meta chars 316795 limit 633617` / `createCategory FAILED: El almacenamiento del navegador está lleno. Lo último no se guardó: descarga el JSON y borra movimientos viejos o datos de otros sitios.` / `free if base dropped: 316815`.
- **Actual vs esperado:** la base duplica el tamaño del hogar en localStorage (≈ la mitad de la cuota útil); al llenarse, el guardado del usuario falla y se le sugiere borrar movimientos. Esperado: ante `cuota` en writeModel, soltar primero la base de sincronización (writeMeta con `base:null`, que la unión ya sabe recuperar con recoverBase/panel_revisions) y reintentar una vez; solo entonces mostrar el error.
- **Causa raíz:** storageSafety no conoce la meta de cloud.js y cloud.js solo degrada la base en su propio setItem.
- **Impacto:** bloqueo de anotar gastos en hogares grandes o navegadores con cuota baja (Safari privado/iOS), y consejo de borrar datos reales. Condiciones: modelo ≳ 2,5 MB con nube activa (o menos si también hay respaldo en localStorage sin IndexedDB).
- **Solución:** hook `onQuota` en persist(): si hay listener de sync, que suelte `base` y reintente writeModel; envolver writeMeta del fallback en try y no relanzar.
- **Dependencias, riesgo y esfuerzo:** S; verificar verify-storage-quota-browser y verify-sync-offline.
- **Criterios de aceptación:** p5-quota.mjs → createCategory OK y meta queda con `base:null`; la siguiente sincronización usa recoverBase.

### AUD-054 · Extracto de tarjeta Chase (columna «Type»): todos los pagos a la tarjeta se descartan como «el signo contradice el tipo»
- **Severidad:** P2 · **Área:** Lógica de negocio · **Informe unido:** PF-AUDIT-012 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#746)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-edge.md`
- **Archivo:** src/banco/csv.js:399-400 (SALE incluye `payment|pago`), :441-445 (rechazo por contradicción); src/simple/ImportarBanco.jsx:172; página Importar banco
- **Evidencia:** `node /tmp/audit-edge/scripts/bank1.mjs` con el encabezado real de Chase tarjeta `Transaction Date,Post Date,Description,Category,Type,Amount,Memo` y filas `Sale,-25.10` / `Payment,500.00` / `Return,10.00` →
  `chase-cc {"cols":{"fecha":0,"texto":2,"tipo":4,"monto":5},"filas":[["2026-12-20",-2510,...],["2026-12-23",1000,...]],"malas":[{"linea":3,"motivo":"el signo del monto contradice el tipo de cargo o abono"}]}`.
  Lo mismo en Chase cuenta corriente con un reembolso a tarjeta de débito (`CREDIT,...,5.00,DEBIT_CARD`): la palabra «debit» de `DEBIT_CARD` gana y la fila se descarta.
- **Actual vs esperado:** en un archivo CON signo, la columna de tipo se usa para vetar la fila; «Payment» en un extracto de tarjeta es dinero que ENTRA a la tarjeta (baja lo que debes), pero la regex lo clasifica como salida → cada pago mensual a la tarjeta queda en «No se importan». Esperado: en archivos con signo explícito el signo manda (o el tipo solo avisa), o «payment» no cuenta como salida cuando el archivo ya trae signo.
- **Causa raíz:** `sentidoTipo` es una lista de palabras genérica (`payment|pago` → sale; `DEBIT_CARD` → sale) aplicada también cuando `sinSignoArchivo` es falso; la contradicción descarta la fila.
- **Impacto:** el pago de la tarjeta (el movimiento más grande del mes) nunca se importa ni se concilia; el saldo de la cuenta-tarjeta queda alto por ese monto si el usuario no lo nota en la lista de descartadas. Condiciones: extracto con columna Type/Tipo y montos con signo (Chase tarjeta y corriente; cualquier banco que use «Payment» para abonos). Paliativo existente: quitar a mano la columna «Cargo o abono» en «Columnas».
- **Solución:** con signo explícito en el archivo, usar el tipo solo cuando sea inequívoco (`debit`/`credit` exactos, `DR`/`CR`) y no vetar por palabras de negocio (`payment`, `pago`, `DEBIT_CARD`, `fee`); o convertir la contradicción en aviso por fila en vez de descarte.
- **Dependencias, riesgo y esfuerzo:** toca server/verify-bank-single-row-sign.js (los casos `+0.29,Debit` deben seguir contradiciendo). S.
- **Criterios de aceptación:** el CSV Chase tarjeta de arriba da 3 filas `[-2510, 50000, 1000]` y 0 malas; el caso `+0.29,Debit` sigue en malas.

### AUD-055 · Importar JSON acepta `name`/`notes`/`method` de movimientos con cualquier tipo y tamaño; un nombre numérico rompe el Calendario/Mapa
- **Severidad:** P2 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-050 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#753)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-edge.md`
- **Archivo:** server/importModel.js:364,369,371 (`name: item.name ?? null`, `notes: item.notes ?? null`, `method: item.method ?? null`, y lo mismo en :196,274,285,299,314,333,389 para `notes`); comparar con el alta manual src/clientStore.js:1084 (`optionalText` → `String(...)`); falla en src/financialMap.js:131 (`a.name.localeCompare`) y src/clientModel.js:325 (`t.name.trim()`)
- **Evidencia:** `cd /tmp/audit-edge/repo && node /tmp/audit-edge/scripts/import1.mjs` (localStorage falso, hogar sintético). Importar con «Reemplazar todo» un JSON cuyo movimiento trae `name:{x:1}`, `name:123`, `name:"A"×200000`, `notes:{a:[1]}`, `method:{x:1}` → todos `OK` (se guardan tal cual). Con dos movimientos del mismo día `name:123` y `name:456`: `buildCalendarEvents ERR(2 nums) a.name.localeCompare is not a function` (es lo que usa src/pages/FinancialMap.jsx:195). `findDuplicates` también lanza `t.name.trim is not a function`. Además `paid:"0"` se guarda como `1` (pagado) y `id:"0x10"` como `16`.
- **Actual vs esperado:** el alta a mano convierte a texto y valida; la importación guarda objetos, números y textos de 200 KB, y luego una pantalla entera revienta (ErrorBoundary) sin decir qué fila es. Esperado: la importación rechaza o convierte a texto con tope de longitud (igual que `optionalText`), y `paid` acepta solo 0/1/true/false.
- **Causa raíz:** normalizeImportModel valida montos, fechas, ids y secciones pero copia los campos de texto sin tipo ni tope.
- **Impacto:** tras «Reemplazar todo» con un JSON editado a mano o convertido desde una hoja (donde «123» o «7-Eleven»→número), el Calendario/Mapa queda inutilizable; un `paid:"0"` marca como pagados gastos fijos. Hay copia de respaldo previa, así que no hay pérdida, pero sí datos raros que viajan a la nube. Condiciones: JSON que no salió del propio panel.
- **Solución:** en importModel usar un `text(value,label,max)` que acepte string/number→String, rechace objetos/arrays, recorte espacios y limite (p. ej. 500 como batchMethod.js:41); `paid` con lista cerrada; `optionalId` exigir `/^\d+$/` cuando venga como texto.
- **Dependencias, riesgo y esfuerzo:** verify-import*.js y ensayo-restauracion.js usan el normalizador; respaldos viejos solo traen strings, así que el riesgo es bajo. S.
- **Criterios de aceptación:** el script de arriba da ERR legible para `name:{x:1}`/`notes:{}`/`paid:"0"`, guarda `"123"` como texto y `buildCalendarEvents` no lanza.

### AUD-056 · «Usar lo descartado» pisa un valor más nuevo: el aviso sigue diciendo «Quedó $10» aunque el dato ya vale $30
- **Severidad:** P2 · **Área:** Persistencia y sincronización · **Informe unido:** PF-AUDIT-052 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#743)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-edge.md`
- **Archivo:** src/clientStore.js:491-532 (`usarDescartado`, ruta general) y :850-855; src/sync/AvisoChoques.jsx:24-31 (muestra `choque.queda`, no el valor actual); página: aviso «Cambiaste lo mismo en dos aparatos»
- **Evidencia:** `cd /tmp/audit-edge/repo && node /tmp/audit-edge/scripts/choque1.mjs` →
  `aviso: Quedó 10 Se descartó 20` / `after user edit amount = 30 aviso sigue: 1` / `after "Usar 20": amount = 20`.
  Las rutas de `settings.bankDirectory` (:492-495) y `settings.ledgerViews` (:504-506) sí comparan el valor actual con `queda` y fallan con «cambió desde este aviso»; la ruta general (txns, deudas, presupuesto, cuentas, ajustes) no compara nada.
- **Actual vs esperado:** tras el choque la persona corrige el monto (30); el aviso sigue mostrando «Quedó 10» y, si toca «Usar 20», el 30 se pierde sin aviso. Esperado: igual que en las vistas/mapa bancario, si el valor actual ≠ `queda`, no aplicar y decir que el dato cambió desde el aviso (o mostrar el valor actual en el aviso).
- **Causa raíz:** falta la comprobación de frescura (`sameValue(actual, queda)`) en la rama general de `usarDescartado`; el aviso se pinta con el valor guardado en el choque, no con el actual.
- **Impacto:** un monto, fecha, saldo o nombre corregido después del choque se reemplaza por uno viejo. Condiciones: dos aparatos editan el mismo campo, y la persona vuelve a editarlo antes de resolver el aviso (los avisos quedan visibles hasta resolverse, hasta 50).
- **Solución:** al principio de la rama general, leer `valor(enSitio(loadModel()))` y si `!sameValue(actual, queda)` → `fail("Ese dato cambió desde este aviso. Revísalo antes de resolverlo.")`; opcionalmente en AvisoChoques pintar el valor actual y marcar el aviso como «ya cambiaste esto».
- **Dependencias, riesgo y esfuerzo:** verify de choques/sync; cuidado con `journal` (ruta vacía) y con valores normalizados por el editor. S.
- **Criterios de aceptación:** el script termina con error «cambió desde este aviso» y `amount = 30`.

### AUD-057 · Excel y CSV sueltan el archivo (revokeObjectURL) enseguida; en iPhone la descarga puede salir vacía o fallar — el JSON ya espera 60 s por eso mismo
- **Severidad:** P2 · **Área:** Responsive · **Informe unido:** PF-AUDIT-045 · **Estado de verificación:** Sospecha (necesita Safari iOS real; el propio código documenta el fallo) · **Sprint:** Corregido (#740)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-edge.md`
- **Archivo:** src/TusDatos.jsx:41-46 (`link.click(); URL.revokeObjectURL(url);` en la misma vuelta), src/csv.js:41 (`setTimeout(revoke, 0)`); contraste: src/downloadBackup.js:31-34 («iPhone pregunta antes de descargar: soltarlo ya dejaría el archivo vacío» → 60 000 ms). Pantallas: Tus datos › Descargar Excel; Mes › Exportar CSV; Balance › CSV de cuentas/inversiones
- **Evidencia:** `grep -rn revokeObjectURL src` → `src/csv.js:41 ...0)`, `src/downloadBackup.js:34 ...60_000)`, `src/TusDatos.jsx:46 URL.revokeObjectURL(url);`. Safari iOS muestra la hoja «¿Descargar…?» y lee el blob después de que el usuario acepta; con la URL ya revocada da «WebKitBlobResource error 1» o un archivo de 0 bytes (es exactamente la razón del arreglo del JSON).
- **Actual vs esperado:** dos de las tres descargas no tienen el arreglo que ya tiene la tercera. Esperado: una sola función `descargar()` compartida con la espera de 60 s.
- **Causa raíz:** tres implementaciones duplicadas de «descargar un Blob»; el arreglo de iPhone se aplicó solo a una.
- **Impacto:** el usuario (que usa iPhone) cree tener su Excel/CSV y no lo tiene; no afecta los datos guardados. Condiciones: Safari/PWA en iOS.
- **Solución:** exportar `descargar(text|buffer, filename, type)` desde downloadBackup.js y usarla en csv.js y TusDatos.jsx (también añade `link.rel="noopener"` y el append/remove al body que hoy solo hace csv.js).
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** `grep -rn revokeObjectURL src` muestra un único sitio; prueba manual en iPhone: Exportar CSV y Excel abren archivos con contenido.

### AUD-058 · Reimportar un extracto que empieza (o termina) el mismo día que el anterior duplica el movimiento cuyo texto cambió el banco
- **Severidad:** P1 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-006 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#725)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-edge.md`
- **Archivo:** src/banco/clasificar.js:184-186 (`txn.date > fechas[0] && txn.date < fechas.at(-1)`, desigualdad estricta) y :206 (`(!txn.bank || reescritos.has(txn.id)) && enlazable(...)`); Importar banco
- **Evidencia:** `cd /tmp/audit-edge/repo && node /tmp/audit-edge/scripts/reimport.mjs`. Archivo A (18–20 dic) importado con `12/20/2026,AMAZON MKTP PENDING,-25.10`. Archivo B con el mismo cargo ya asentado y otro texto `12/20/2026,AMAZON MKTP US*1A2B AMZN.COM,-25.10`:
  `B starts on 12/20 (boundary)` → `2026-12-20 -2510 AMAZON MKTP US*1A2B AMZN.COM → nuevo` (sin aviso)
  `B starts on 12/19 (inside)` → `→ revisar | Se parece a uno ya importado; el banco pudo cambiar el texto`.
- **Actual vs esperado:** el mismo cargo sale como «nuevo» (propuesto para guardar) solo porque cae en el primer o el último día del archivo; al aprobar la tanda queda un gasto duplicado y el saldo de la cuenta baja $25.10 de más. Esperado: con `>=`/`<=` (o, mejor, cualquier importado de la misma cuenta dentro de ±DIAS_CERCA cuya huella no esté en el archivo) la fila va a «revisar» como en el caso interior.
- **Causa raíz:** la regla «el banco lo reescribió» exige que la fecha esté estrictamente dentro del rango del archivo; un importado fuera de esa lista queda excluido como candidato por `!txn.bank`.
- **Impacto:** dinero contado dos veces (gasto y saldo) en el flujo normal de bajar el extracto cada semana con un día de solapamiento; justo el día frontera es donde viven los cargos pendientes que el banco reescribe. Condiciones: el día límite del archivo nuevo coincide con un importado anterior cuyo texto/fecha cambió.
- **Solución:** incluir los extremos (`>=`, `<=`); como solo sirve para proponer «revisar», un falso positivo cuesta un toque y un falso negativo cuesta un duplicado. Añadir caso al verify de importar banco.
- **Dependencias, riesgo y esfuerzo:** verify-importar-banco.js / verify-bank-flow.js. S.
- **Criterios de aceptación:** en el script, el caso «boundary» da `revisar | Se parece a uno ya importado`.

### AUD-059 · El CSV exportado no lleva BOM: Excel muestra «SecciÃ³n», «MÃ©todo» y nombres con tildes/ñ rotos
- **Severidad:** P3 · **Área:** UI/UX · **Informe unido:** PF-AUDIT-067 · **Estado de verificación:** Confirmado (salida del código); el efecto en Excel es su comportamiento conocido con UTF-8 sin BOM · **Sprint:** Corregido (#740)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-edge.md`
- **Archivo:** src/csv.js:23-29 (`rowsToCsv`) y :31-32 (`Blob([csvText], {type:"text/csv;charset=utf-8"})`); Mes › Exportar CSV (src/simple/MesPlan.jsx:420-423, src/pages/Mes.jsx:338-340), Balance › CSV
- **Evidencia:** `node -e 'import("/tmp/audit-edge/repo/src/csv.js").then(({rowsToCsv})=>{...})'` → `BOM? false` y leído como Windows-1252: `Semana,SecciÃ³n,MÃ©todo`. El `charset` del tipo MIME se pierde al guardar el archivo; Excel (Windows y Mac) abre por doble clic un CSV UTF-8 sin BOM con la página de códigos local.
- **Actual vs esperado:** encabezados y nombres en español («Préstamo», «Niño», «Débito») salen ilegibles en Excel; Sheets/Numbers sí lo leen bien. Esperado: anteponer `\uFEFF` al texto del CSV.
- **Causa raíz:** falta el BOM UTF-8 en la exportación (el importador de banco sí lo quita al leer, src/banco/csv.js:84).
- **Impacto:** solo presentación del archivo exportado; ningún dato del panel cambia. Condiciones: abrir el CSV con Excel.
- **Solución:** `downloadCsv` (o `rowsToCsv`) devuelve `"\uFEFF" + ...`; actualizar server/verify-csv.js.
- **Dependencias, riesgo y esfuerzo:** S; ojo si alguna prueba compara el texto exacto.
- **Criterios de aceptación:** `rowsToCsv(...)`/`downloadCsv` produce un archivo cuyo primer carácter es U+FEFF; abrirlo en Excel muestra «Sección».

### AUD-060 · docs/RESTAURAR.md: dice «tres copias» y lista cuatro, y nombra un botón que no existe («Descargar respaldo JSON»)
- **Severidad:** P3 · **Área:** Arquitectura · **Informe unido:** PF-AUDIT-078 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-edge.md`
- **Archivo:** docs/RESTAURAR.md:3 («Hay tres copias…», luego secciones 1–4) y :36 («Ajustes › Datos y respaldo › «Descargar respaldo JSON»»); el botón real es «Descargar JSON» (src/TusDatos.jsx:240) y en Hoy «Descargar respaldo» (src/simple/Hoy.jsx:762)
- **Evidencia:** `grep -rn "Descargar respaldo JSON" src` → sin resultados; `grep -n "Descargar JSON" src/TusDatos.jsx` → :240.
- **Actual vs esperado:** la guía de emergencia (la que se lee cuando algo salió mal) cuenta mal las copias y manda a buscar un texto que no está en pantalla. Esperado: «Hay cuatro formas…» y los nombres exactos de los botones/secciones («Descargar JSON», Guía › Respaldos, Guía › Importar JSON).
- **Causa raíz:** el doc no se actualizó al añadir la sección 4 / renombrar el botón.
- **Impacto:** confusión en el peor momento; sin efecto en datos. Condiciones: siempre.
- **Solución:** corregir el conteo y las etiquetas; opcional: un verify que compruebe que cada «texto entre comillas» del doc aparece en src.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** cada etiqueta citada en RESTAURAR.md aparece con `grep -rn` en src.

### AUD-061 · Dos reemplazos seguidos (restaurar copia o importar JSON) borran para siempre el trabajo de hoy
- **Severidad:** P1 · **Área:** Persistencia y sincronización · **Informe unido:** no está · **Estado de verificación:** Confirmado (camino localStorage); IndexedDB por lectura de código · **Sprint:** Corregido (#720, unido)
- **Origen:** `docs/audit/sprint1/fuentes/agent-b.md`
- **Archivo:** src/backupHistory.js:155-170 (`recordDailyCopy` pisa la copia del día con `byDay.set(day, entry)`); src/clientStore.js:321-357 (`snapshotCurrent`/`conRespaldo`, un solo hueco de respaldo), 568-575 (`reemplazarHogar` → `persist` → copia del día), 779-793 (`restoreBackupCopy`), 684-701 (`importModel`); src/copiasDb.js:142-153 (mismo pisado por día en IndexedDB)
- **Evidencia:** `node /tmp/aud-b/scripts/t11-restore-chain.mjs` y `t11b-import-chain.mjs`
  ```
  copias: 2026-12-30:6, 2026-12-29:2, 2026-12-28:1
  antes: {"vivo":true,"copiaHoy":true,"respaldo":false}
  tras restaurar ayer: {"vivo":false,"copiaHoy":false,"respaldo":true}
  tras restaurar anteayer: {"vivo":false,"copiaHoy":false,"respaldo":false}
  copias ahora: 2026-12-30:1, 2026-12-29:2, 2026-12-28:1
  ¿queda SOLO-HOY-QA en algún lugar del almacenamiento? false
  ---
  tras importar JSON 1: respaldo = antes de importar JSON · tiene SOLO-HOY-QA: true
  tras importar JSON 2: tiene SOLO-HOY-QA en algún lado: false
  ```
- **Causa raíz:** cada reemplazo de hogar hace `persist()`, y `persist()` reescribe la copia automática de HOY con el hogar recién puesto. El estado de hoy anterior queda solo en el respaldo, que tiene un único hueco; el segundo reemplazo pone ahí el resultado del primero. La lista además rotula como «30-dic» una copia que en realidad tiene los datos del 28.
- **Impacto:** probar dos copias del historial para «buscar la buena», o importar dos JSON equivocados, borra sin aviso todo lo anotado hoy. No queda en el hogar vivo, ni en la copia del día, ni en el respaldo. El servidor Node no tiene este problema: `writeImportBackup` (server/index.js:1545) escribe un archivo nuevo con fecha y hora en cada importación o restauración.
- **Solución:** (1) no escribir la copia automática del día cuando el guardado viene de `reemplazarHogar` (o guardarla con otra clave, como «restaurado desde 28-dic»); (2) si la copia de hoy ya existe y difiere del hogar que se va a pisar, guardarla aparte antes del reemplazo (por ejemplo una segunda ranura «antes del primer reemplazo de hoy», que el segundo reemplazo no pisa); (3) rotular en la lista la copia de hoy como «restaurada de …».
- **Esfuerzo:** M
- **Criterios de aceptación:** con el script t11 y t11b, tras dos restauraciones o dos importaciones seguidas, el movimiento `SOLO-HOY-QA` sigue recuperable desde Copias o desde Respaldo. La copia del día nunca muestra con fecha de hoy datos de otro día.

### AUD-062 · Borrar el mes elegido en «Mes» deja el panel sin mes activo y hace que el JSON descargado ya no se pueda importar
- **Severidad:** P1 · **Área:** Integridad de datos · **Informe unido:** no está · **Estado de verificación:** Confirmado (cliente y servidor) · **Sprint:** Corregido (#718, unido)
- **Origen:** `docs/audit/sprint1/fuentes/agent-b.md`
- **Archivo:** src/clientStore.js:982-997 (`deleteMonth` no toca `settings.monthChoice`); server/index.js:636-651 (igual); server/importModel.js:464-466 (rechaza `monthChoice` que no esté en el plan); server/finance.js:445-452 (si la elección no existe, no cae en AUTO)
- **Evidencia:** `node t06-monthchoice.mjs` (cliente) y `node t09-monthchoice-server.mjs` (servidor)
  ```
  elijo mes: Ene-2027
  monthChoice tras borrar el mes: Ene-2027 · mes activo: null
  IMPORTAR LA COPIA DESCARGADA FALLA: Ese mes no está en el plan
  clientApi.importModel: Ese mes no está en el plan
  tras volver a AUTO: import OK
  ---
  server monthChoice after delete: Ene-2027
  re-import server's own export.json: 400 Ese mes no está en el plan
  ```
- **Causa raíz:** `monthChoice` guarda la etiqueta del mes elegido. Borrar ese mes no la limpia. El cálculo no vuelve a AUTO cuando la etiqueta no existe, y el importador sí la valida, así que se rompe la ida y vuelta de exportar e importar.
- **Impacto:** el panel queda con `activeMonth: null` (KPIs del mes en cero) hasta que la persona cambia el mes a mano. Peor: todos los JSON que descargue mientras tanto quedan inservibles, y solo lo descubre al intentar restaurar, que es justo cuando lo necesita.
- **Solución:** en `deleteMonth` (los dos runtimes), si el mes borrado es `monthChoice`, ponerlo en `"AUTO"`. Además, en `compute`, caer en AUTO si la etiqueta no existe. En el importador, normalizar un `monthChoice` inexistente a `"AUTO"` con aviso en vez de rechazar todo el respaldo.
- **Esfuerzo:** S
- **Criterios de aceptación:** tras elegir un mes y borrarlo, `settings.monthChoice === "AUTO"`, hay un mes activo, y `normalizeImportModel(exportModel())` no lanza. Se prueba igual por HTTP (`DELETE /api/months/:id` y luego `POST /api/import` con `export.json`).

### AUD-063 · El servidor (SQLite) pierde en silencio los cierres de patrimonio, el horario de cierre, el historial de cuotas y los creationId al importar un JSON del navegador
- **Severidad:** P2 · **Área:** Persistencia y sincronización · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `docs/audit/sprint1/fuentes/agent-b.md`
- **Archivo:** server/db.js:403-495 (`loadModel`) y 512-686 (`replaceModel`): no hay columna ni escritura para `settings.patrimonioMensual`, `settings.cierrePorDia`, `settings.planConfirmationConflicts` ni `cycleHistory`, ni para `creationId` de cuentas, pagos sueltos, ahorros, inversiones, cuentas de inversión y evaluaciones; server/index.js:301-378 (`PATCH /api/settings` ignora `cierrePorDia` sin error); no existe ruta para `corregirCierre`
- **Evidencia:** `node t03-sqlite-settings.mjs`, `node t15-sqlite-extra.mjs`, `node t12-parity-fields.mjs`
  ```
  after correction: {"mes":"2026-12","meses":{"2026-11":{"deudas":480,...,"corregido":true}}}
  client export->import diffs: (none)
  SQLite replaceModel->loadModel diffs:
  .settings.patrimonioMensual: {...,"corregido":true}}} -> undefined
  .settings.cierrePorDia: [21,21,22,21,23,20,21] -> undefined
  .accounts.0.creationId: "9252…" -> undefined   (igual en propEvals, investmentAccounts, investments, savings, manualPayments)
  reimport into browser keeps patrimonioMensual? undefined
  servidor tras importar: cycleHistory = null
  cierrePorDia → cliente: [21,21,22,21,23,20,21] | servidor: 200 undefined
  cierrePorDia inválido → servidor: 200 (cliente rechaza)
  ruta para corregir cierre en servidor: 404
  ```
- **Causa raíz:** `normalizeImportModel` conserva estos campos (conserva los ajustes desconocidos), pero el esquema SQLite no tiene dónde guardarlos, y `replaceModel` solo escribe las columnas que conoce. La API de ajustes del servidor no conoce `cierrePorDia` y responde 200 de todas formas.
- **Impacto:** pasar el hogar del navegador al servidor local (o volver de él con `export.json`) borra el historial de patrimonio mes a mes, incluidas las correcciones a mano de la persona. Esos cierres no se pueden recalcular después, porque los saldos ya cambiaron. También se pierden el horario de cierre del día y el historial de cambios de cuotas. Sin `creationId`, las cuentas y los pagos pierden la identidad estable que usan la unión entre aparatos y las anclas de saldo de deuda (estas tienen un respaldo `v2:` por id, pero los id sí se reutilizan).
- **Solución:** añadir una columna `extra_settings_json` (o columnas por clave) para `patrimonioMensual`, `cierrePorDia`, `planConfirmationConflicts` y `automaticPlanMonth`, una tabla o columna para `cycleHistory`, y `creation_id` en las tablas que faltan, con migración aditiva. Hacer que `PATCH /api/settings` rechace claves que no sabe guardar (o que las guarde validadas con `normalizarHorarioCierre`). Añadir una prueba de ida y vuelta cliente → SQLite → cliente que compare los modelos completos.
- **Esfuerzo:** M
- **Criterios de aceptación:** con t03 y t15, `diff(normalizado, loadModel(db))` vacío. `PATCH /api/settings {cierrePorDia:[99]}` responde 400, y uno válido se guarda.

### AUD-064 · Se puede borrar una cuenta que usa una transferencia prevista, y la cuenta nueva siguiente hereda ese previsto (id reutilizado)
- **Severidad:** P2 · **Área:** Integridad de datos · **Informe unido:** no está · **Estado de verificación:** Confirmado (cliente y servidor) · **Sprint:** Corregido (#716, unido)
- **Origen:** `docs/audit/sprint1/fuentes/agent-b.md`
- **Archivo:** src/clientEntityApi.js:257-274 (`deleteAccount` revisa `txns` y `plans.accountId`, pero no `settings.assistedPlanning.transfers[*].accountId/toAccountId`); server/index.js:716-737 (igual); src/clientStore.js:125-131 y la tabla `account` sin AUTOINCREMENT (id = máximo + 1)
- **Evidencia:** `node t07-assisted-account.mjs` (cliente) y `node t16-assisted-server.mjs` (servidor)
  ```
  previsto: [{"name":"Traspaso QA","from":1,"to":3,"liquidDelta":0,"pending":1}]
  cuenta 3 borrada sin queja. assistedPlanning.transfers apunta a: [[1,3]]
  tras borrar: [{"name":"Traspaso QA","from":1,"to":3,"liquidDelta":null,"pending":1}]
  nueva cuenta id: 3
  tras crear otra cuenta: [{"name":"Traspaso QA","from":1,"to":3,"liquidDelta":0,"pending":1}]
  --- servidor
  cuentas: [[1,"Banco QA"],[2,"Efectivo QA"],[3,"Cuenta nueva sin relación"]] · previsto apunta a: [[1,3]]
  ```
- **Causa raíz:** la guarda de `deleteAccount` no conoce las transferencias previstas de la planificación asistida, que viven en `settings.assistedPlanning`. Sin sincronización, los id son máximo + 1, así que la siguiente cuenta recibe el id borrado.
- **Impacto:** un traspaso previsto «Banco → Ahorro» queda apuntando a nada (liquidez de ese previsto desconocida). Al crear cualquier cuenta nueva, el previsto pasa a mover dinero hacia esa cuenta, que no tiene nada que ver, y vuelve a contar como neutro en la liquidez proyectada sin que nadie lo haya confirmado.
- **Solución:** en los dos runtimes, bloquear el borrado («Quita o cambia las transferencias previstas de esa cuenta») o marcar esos previstos como `invalidated`, igual que `invalidateAssistedTransferLinks`. Para los id, no reutilizar el máximo borrado: guardar un `settings.idHighWater` por lista, o usar AUTOINCREMENT en SQLite.
- **Esfuerzo:** S (guarda) / M (marca de agua de ids)
- **Criterios de aceptación:** t07 y t16: `deleteAccount(3)` falla con un mensaje claro, o el previsto queda invalidado; una cuenta creada después nunca aparece en un previsto que no se creó para ella.

### AUD-065 · Las vistas guardadas de Movimientos se re-enganchan a otra cuenta u otro mes después de borrar y crear
- **Severidad:** P3 · **Área:** Integridad de datos · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#738)
- **Origen:** `docs/audit/sprint1/fuentes/agent-b.md`
- **Archivo:** src/clientEntityApi.js:257-274 (`deleteAccount`) y src/clientStore.js:982-997 (`deleteMonth`): no limpian `settings.ledgerViews[*].filter.accountId/fromMonthId/toMonthId`; server/index.js:636-651 y 716-737 (igual, por lectura de código)
- **Evidencia:** `node t08-ledgerviews.mjs`
  ```
  vista tras borrar cuenta y mes: {...,"fromMonthId":12,"toMonthId":12,"accountId":3,...}
  cuenta nueva: 3 Tarjeta de mi pareja · mes nuevo: 12 Hist May-2030
  la vista «Solo temporal» ahora filtra cuenta 3 y mes 12
  ```
- **Causa raíz:** las bajas no recorren las referencias numéricas que guardan los ajustes, y los id se reutilizan.
- **Impacto:** una vista guardada «Solo efectivo de viaje» pasa a mostrar los movimientos de otra cuenta u otro mes sin aviso. Solo afecta lo que se ve (no hay cálculo), pero puede llevar a revisar o editar en masa las filas equivocadas.
- **Solución:** al borrar una cuenta o un mes, poner esos filtros en `"all"`/`null` (o quitar la vista) en los dos runtimes. Existe `moves` en ledgerViewsSettings.js:300-335 para remapear; reutilizarlo con un mapeo a «borrado».
- **Esfuerzo:** S
- **Criterios de aceptación:** t08: tras borrar, `filter.accountId === "all"` y `fromMonthId/toMonthId === null`; la vista no apunta a la cuenta ni al mes nuevos.

### AUD-066 · Importar JSON acepta transferencias rotas: una sola pata (dinero que aparece), patas con montos distintos, o dos transferencias con el mismo grupo (borrar una borra las dos)
- **Severidad:** P2 · **Área:** Integridad de datos · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `docs/audit/sprint1/fuentes/agent-b.md`
- **Archivo:** server/importModel.js:338-375 (valida `transferLeg` ∈ {out,in} pero no que cada `transferGroupId` tenga exactamente una pata out y una in, del mismo monto > 0 y en cuentas distintas); src/clientStore.js:1189-1205 (`deleteTxn` borra todo el grupo); src/dataHealth.js no detecta patas huérfanas
- **Evidencia:** `node t05-transfer-import.mjs`
  ```
  ORIGINAL        {"liquid":1013.16,"netWorth":813.16,"accounts":[["Banco A",1013.16],["Tarjeta B",-70]]}
  solo pata 'in'  {"liquid":1063.16,"netWorth":863.16,...}
  patas 50/5000   {...,"accounts":[["Banco A",1013.16],["Tarjeta B",-5020]]}
  live patch of one leg keeps both equal: [ 5000, 5000 ]
  grupo compartido: patas antes 4 → después de borrar UNA transferencia de $30: 0
  ```
  (t02 también muestra aceptado: monto 0 en las dos patas y `section:"transferencia"` sin grupo.)
- **Causa raíz:** la escritura en vivo garantiza las dos patas (`createTransfer`, `patchTxn` y `deleteTxn` las tratan juntas), pero el importador valida cada fila por separado y no la invariante del grupo.
- **Impacto:** un respaldo combinado a mano o hecho por otra herramienta entra sin error y descuadra los saldos: +$50 de patrimonio que no existen, o una tarjeta que debe $5,000 de más. Borrar una transferencia de un grupo compartido borra también la otra.
- **Solución:** en `normalizeImportModel`, agrupar por `transferGroupId` y exigir exactamente {out, in}, el mismo `amount` > 0, `accountId` distintos y no nulos, y el mismo mes. Rechazar `section:"transferencia"` sin grupo, y un grupo en una sección que no sea transferencia. Añadir el mismo chequeo a `dataHealth` para hogares que ya lo tengan.
- **Esfuerzo:** S
- **Criterios de aceptación:** los cinco casos de t05/t02 se rechazan con un mensaje que nombra el grupo; el respaldo exportado por la app sigue entrando.

### AUD-067 · Importar JSON acepta valores que la app rechaza al escribir (nombres de deuda repetidos, negativos, fechas imposibles, tipos inventados) y descarta en silencio previstos sin nombre
- **Severidad:** P2 · **Área:** Integridad de datos · **Informe unido:** no está · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `docs/audit/sprint1/fuentes/agent-b.md`
- **Archivo:** server/importModel.js:164-171 (`extraPayment`/`emergencyFund` con `Number()`: aceptan negativos y 3 decimales), 174-181 (categorías: grupo y nombre sin validar), 183-211 (deudas: nombre vacío o repetido; `collectionDate`, `settlementDeadline`, `status` e `inCollection` tal cual), 226-237 (meses: `kind` libre, etiqueta repetida), 239-249 (cuentas: `kind` y nombre libres, repetidos), 259-273 (prop: `status` y fechas libres), 287-318 (inversiones: `assetClass` libre; metas: `targetDate` libre), 405 (`.filter((plan) => plan.name)`: descarta sin aviso)
- **Evidencia:** `node t02-import-accepts.mjs` (30 de 31 casos «ACEPTADO») y `node t14-import-impact.mjs` / `t18-monthkind.mjs`
  ```
  base: {"totalPaid":35,"totalBalance":500,"rows":[["Visa QA",35]],...}
  deuda con nombre repetido importada: {"totalPaid":0,"totalBalance":1000,"rows":[["Visa QA",0],["Visa QA",0]],...}
  extraPayment=-20 importado: settings -20      | la escritura en vivo lo rechaza: El monto no puede ser negativo
  fechas imposibles guardadas tal cual: 2026-02-30 ayer   | en vivo: Fecha no válida
  kind 'Plan' (mayúscula): {"activo":null,...}   (el mes de diciembre deja de existir como mes del plan)
  ```
  Prueba de paridad en vivo, cliente contra servidor, `t10-parity.mjs`: 71 operaciones y 0 diferencias. La escritura en vivo es coherente en los dos runtimes; el hueco está solo en la importación.
- **Causa raíz:** `normalizeImportModel` usa sus propias lecturas tolerantes (`?? null`, `String(...)`) en vez de los mismos parsers y enums que usa la escritura (`optionalDate`, `ACCOUNT_KINDS`, `GROUPS`, `PROP_STATUSES`, `ASSET_CLASSES`, `optionalUserAmount`, unicidad de nombre de deuda).
- **Impacto:** un JSON editado a mano o hecho por otra herramienta (por ejemplo `kind:"Plan"` con mayúscula) entra sin error y deja datos que la app nunca habría escrito. Dos deudas con el mismo nombre hacen que sus pagos dejen de contar (`totalPaid` de 35 a 0) y duplican el saldo. Un mes con `kind` mal escrito deja el panel sin mes activo. Las fechas imposibles quedan guardadas y luego fallan al editar. Un previsto sin nombre desaparece del respaldo sin avisar.
- **Solución:** reutilizar en `normalizeImportModel` los mismos parsers y enums de server/fieldParsers.js. Rechazar con un mensaje por fila (o normalizar con aviso, por ejemplo `kind` en minúsculas). Exigir nombres de deuda únicos, como `createDebt`. Cambiar el `.filter(plan => plan.name)` por un error («Previsto sin nombre en la fila N»).
- **Esfuerzo:** M
- **Criterios de aceptación:** t02 rechaza todos los casos menos los legítimos; t14 rechaza la deuda repetida. Las suites de importación (`verify-import*.js`) y el respaldo real exportado siguen entrando.

### AUD-068 · Sin IndexedDB, un hogar de más de ~1.5 MB se queda sin copias automáticas, sin aviso
- **Severidad:** P3 · **Área:** Persistencia y sincronización · **Informe unido:** no está · **Estado de verificación:** Confirmado (camino localStorage; el camino IndexedDB no tiene este tope) · **Sprint:** Abierto
- **Origen:** `docs/audit/sprint1/fuentes/agent-b.md`
- **Archivo:** src/backupHistory.js:8 (`HISTORY_MAX_CHARS = 1_500_000`), 175-180 (devuelve `too-large` sin escribir); src/clientStore.js:273-291 y 186-193 (`persist` y el respaldo de `copiarDiaAhora` ignoran ese estado); nadie consume `too-large` (grep vacío)
- **Evidencia:** `node t19-bigcopy.mjs`
  ```
  tamaño del hogar: 2.22 MB
  copias automáticas: [] · clave historial: false
  ```
- **Causa raíz:** el tope protege la cuota del hogar vivo, pero cuando una sola copia lo supera no se guarda ninguna y el resultado no llega a la interfaz.
- **Impacto:** en navegadores o modos sin IndexedDB (o cuando IndexedDB falla y se usa el respaldo en localStorage), un hogar con varios años de movimientos no tiene historial de copias, y Copias se ve vacío sin explicación.
- **Solución:** propagar `too-large` a `storageStatus()` y mostrar «Tu hogar es muy grande para copias automáticas en este navegador: descarga el JSON». Opcionalmente, guardar una copia comprimida, o solo la de la semana.
- **Esfuerzo:** S
- **Criterios de aceptación:** con t19, el estado expone que no hay copias por tamaño y la pantalla de copias lo dice.
---

### AUD-069 · Un fallo con origen «trazabilidad» bloquea la subida de TODO el registro de fallos a la nube
- **Severidad:** P2 · **Área:** Testing · **Informe unido:** PF-AUDIT-049 · **Estado de verificación:** Confirmado · **Sprint:** Ya corregido en main (0e39726)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** src/CifraTraza.jsx:22, src/TrazaHoja.jsx:39, src/Disponibilidad.jsx:21 (anotarError(error,"trazabilidad")); supabase/migrations/20261223030000_panel_errors.sql:9 (check origen in ('pantalla','codigo','promesa','sync')); src/registroErrores.js:90-105 (subirErrores inserta la cola entera en un solo insert y, si falla, `return` sin quitar nada)
- **Evidencia:** en la base local, como authenticated:
  `insert into public.panel_errors(ocurrio_at,origen,mensaje,veces) values (now(),'sync','fallo real de sync',1),(now(),'trazabilidad','fallo traza',1);`
  → `ERROR: new row for relation "panel_errors" violates check constraint "panel_errors_origen_check"`. PostgREST manda el array como un solo INSERT, así que se rechaza el lote completo. El JSDoc de anotarError declara `"pantalla"|"codigo"|"promesa"|"sync"`, pero tres llamadores pasan "trazabilidad".
- **Actual vs esperado:** actual — tras el primer fallo de trazabilidad, cada subirErrores() falla y ningún fallo (tampoco los de sync o pantalla) llega a panel_errors; la fila mala no sale de la cola hasta que entren 20 fallos distintos más nuevos (MAX_COLA) — repetirla solo suma `veces`. Esperado: o el origen se acepta, o se normaliza/descarta en el cliente, y una fila inválida no bloquea a las demás.
- **Causa raíz:** valor nuevo de `origen` añadido en el cliente sin migración ni normalización; subida todo-o-nada sin aislar filas inválidas.
- **Impacto:** se pierde la observabilidad remota (Más › fallos recientes de la nube y la tabla) justo cuando hay fallos de cifras; sin pérdida de datos financieros. Condiciones: cualquier excepción dentro de una traza de cifra (CifraTraza/TrazaHoja/Disponibilidad).
- **Solución:** en anotarError mapear origen desconocido a "codigo" (o agregar 'trazabilidad' con una migración aditiva `alter table ... drop constraint ...; add constraint ... check (origen in (...,'trazabilidad'))`); en subirErrores, si el insert devuelve 23514, reintentar fila por fila y descartar la inválida.
- **Dependencias, riesgo y esfuerzo:** S; la opción migración requiere la etiqueta migracion-aprobada.
- **Criterios de aceptación:** verify_panel_errors.sql inserta un lote con un fallo de trazabilidad y uno de sync y ambos quedan (o el cliente lo normaliza); verify-registro-errores.js comprueba que anotarError(e,"trazabilidad") produce un origen permitido.

### AUD-070 · La redacción de fallos deja pasar montos enteros, nombres y tokens no-JWT; en `pila` el mensaje va casi sin tapar
- **Severidad:** P2 · **Área:** Defensivo y privacidad · **Informe unido:** PF-AUDIT-074 · **Estado de verificación:** Confirmado · **Sprint:** Parcial (#757: pila y tokens; faltan nombres)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** src/registroErrores.js:20-27 (limpiar), :63-64 (el `\d{3,}`→[n] solo se aplica a `mensaje`, no a `pila`)
- **Evidencia:** `node /tmp/audit-backend/scripts/redact.mjs` importando el módulo real:
  - "No alcanza: saldo 3400 y pago 1250" → sin cambios
  - "pago de 45 a Chase Sapphire" → sin cambios (nombre de cuenta/deuda y monto)
  - "monto 1.234,56 no válido" → sin cambios; "1250.505 excede" → sin cambios
  - token de 64 hex (formato del token de Scriptable) → sin cambios; "refresh_token v1.MjAy…" → sin cambios; "sb_publishable_…" → sin cambios
  - URL con `#access_token=abc.def&refresh_token=xyz` → sin cambios (solo se quita lo que va tras «?»)
  Y con un Error real en V8 (Chrome/Android, que es donde corre la app): `mensaje: No alcanza: saldo [n] y pago [n] a Chase Sapphire` pero `pila: Error: No alcanza: saldo 3400 y pago 1250 a Chase Sapphire` — la primera línea de `error.stack` repite el mensaje y en `pila` no se aplica `\d{3,}`.
- **Actual vs esperado:** SECURITY.md:16 promete que se «tapan montos, correos, claves»; en la práctica se tapan solo montos con `$`, con coma de miles o con 1–2 decimales, emails y JWT. Esperado: pila con la misma limpieza que mensaje (o pila sin la línea del mensaje), y patrones para enteros ≥3 cifras fuera de `file:line:col`, hex/base64 largos y fragmentos `#…token=`.
- **Causa raíz:** lista negra de patrones incompleta; dos limpiezas distintas para mensaje y pila.
- **Impacto:** datos financieros de la persona (montos, nombres de cuentas/deudas que aparecen en mensajes de error) quedan en panel_errors y en logs de PostgREST; RLS solo deja verlos al dueño, así que el riesgo es moderado (soporte/capturas, logs del proveedor). Condiciones: cualquier excepción cuyo texto incluya cifras o nombres.
- **Solución:** en anotarError: `pila: limpiar(quitarPrimeraLinea(stack)).replace(/(?<![:\w])\d{3,}(?![\d:)])/g,"[n]")`; ampliar limpiar con `/\b[a-f0-9]{32,}\b/gi`, `/\b[A-Za-z0-9_-]{24,}\b/` (con cuidado de no comerse nombres de archivo), `/[#&](access|refresh)_token=[^&\s]*/`, y `/\b\d+([.,]\d+)+\b/`. Opción más segura: subir solo nombre del error + `file:line:col` de la pila, nunca texto libre.
- **Dependencias, riesgo y esfuerzo:** S; ajustar server/verify-registro-errores.js:17-21.
- **Criterios de aceptación:** casos de arriba agregados a verify-registro-errores.js dan "[monto]/[n]/[clave]" tanto en mensaje como en pila, y "at f (index-AbC.js:12:3450)" sigue intacto.

### AUD-071 · Restaurar una versión guardada anterior a una suscripción (o a un pago parcial vinculado) falla siempre, con un mensaje que manda a «actualizar»
- **Severidad:** P2 · **Área:** Persistencia y sincronización · **Informe unido:** PF-AUDIT-057 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** supabase/migrations/20261229173607_panel_protect_subscription_book.sql:33-35 y :172-193 (libro de suscripciones solo-crece: no puede desaparecer ni perder contratos); supabase/migrations/20261229085000_panel_protect_partial_evidence.sql:43-56 (partialLinks solo-crece); public.panel_restore_revision → panel_commit (UPDATE dispara los triggers); src/sync/cloud.js:967-1013 (restoreCloudVersion) y :544 (mensaje)
- **Evidencia:** script /tmp/audit-backend/scripts/restore_test.sql en la base local: commit rev1 sin `settings.subscriptionsV1`, commit rev2 con un contrato, `panel_restore_revision(owner,2,1)` → `ERROR: panel_subscription_book_update_required … protect_subscription_book_on_write() line 33`. El estado queda en rev 2 (no hay daño), pero la versión listada en «Versiones guardadas › Volver a esta» no se puede restaurar nunca. Lo mismo pasa con cualquier versión cuyo plan aún no tenía partialLinks que hoy sí tiene (prior→entry null → raise).
- **Actual vs esperado:** actual — la lista (listPanelSnapshots, hasta 60) ofrece versiones irrestaurables; al elegir una, la sincronización pasa a estado "error" con «La nube protegió el historial de Suscripciones. Actualiza P. Finance…», que sugiere que actualizar la app lo arregla (no lo arregla). Esperado: el cliente marca/deshabilita esas versiones o restaura «todo menos el libro de suscripciones/evidencia» (fusionando el libro actual en el modelo restaurado), con un mensaje honesto.
- **Causa raíz:** las guardas de solo-crecer se añadieron para clientes viejos, sin excepción ni fusión para la ruta deliberada de restauración; docs/RESTAURAR.md y BACKEND.md:45 describen la restauración como siempre posible.
- **Impacto:** la red de seguridad «volver a una versión de hace días» deja de existir para todo lo anterior al primer contrato o pago parcial vinculado; el usuario queda con solo el respaldo JSON local (que tampoco puede reimportar si omite el libro: clientStore.js:694 lo rechaza). Sin pérdida de datos. Condiciones: haber creado al menos una suscripción o un vínculo parcial después de la versión elegida.
- **Solución:** en panel_restore_revision, antes de llamar a panel_commit, injertar en saved_model el `settings.subscriptionsV1` actual y los partialLinks actuales de los planes con la misma identidad (jsonb_set), o hacerlo en el cliente con subscriptionBookMerge antes de un commit normal; y en la UI filtrar/avisar. Ajustar el texto de cloud.js:544 para la ruta de restaurar.
- **Dependencias, riesgo y esfuerzo:** M; migración aditiva (create or replace) con etiqueta migracion-aprobada, o cambio solo-cliente.
- **Criterios de aceptación:** nuevo verify_restore_after_subscription.sql: rev1 sin libro, rev2 con contrato, restore(1) aplicado = true y el contrato sigue en el estado; prueba de navegador: la versión irrestaurable se muestra deshabilitada o se restaura conservando el libro.

### AUD-072 · Al cerrar sesión el aparato sigue suscrito a los avisos push de la cuenta anterior, y otra cuenta no puede activar avisos en ese aparato
- **Severidad:** P2 · **Área:** Defensivo y privacidad · **Informe unido:** PF-AUDIT-073 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#759)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** src/sync/cloud.js:365-404 (signOut no llama a desactivarNotificaciones ni borra la fila de push_subscriptions); src/pushClient.js:175-195 (select por endpoint + upsert onConflict "endpoint"); supabase/migrations/20261220033000_ritmo_snapshot_push.sql (endpoint `unique` global + políticas «solo lo mío»)
- **Evidencia:** en la base local:
  1) como usuario A: `insert into push_subscriptions(user_id,endpoint,...) values (A,'https://fcm.googleapis.com/fcm/send/E1',...)` → INSERT 0 1
  2) como usuario B (mismo navegador → mismo endpoint, mismo VAPID): `select count(*) … where endpoint=E1` → 0 (RLS lo oculta, así que pushClient cree que no existe)
  3) `insert … values (B,E1,…) on conflict (endpoint) do update …` (lo que hace supabase-js upsert) → `ERROR: new row violates row-level security policy (USING expression) for table "push_subscriptions"`.
  Como signOut solo hace `auth.signOut({scope:"local"})`, la fila de A sigue apuntando a ese navegador y el cron `reloj` (ritmo-push/index.ts:268-302) sigue enviando a ese aparato los avisos de A, cuyo cuerpo lleva montos y nombres (reglas.js:76-147: «Te quedan $X…», «<deuda> vence en 3 días… Mínimo $Y»).
- **Actual vs esperado:** actual — tras «Salir» en un aparato prestado o compartido, ese aparato sigue mostrando en la pantalla de bloqueo los totales y deudas de la cuenta anterior; si otra persona entra y activa avisos, falla con «base-sin-respuesta». Esperado: al salir se borra la suscripción de ese endpoint (y/o se hace `unsubscribe()`), y el alta resuelve un endpoint ya tomado por otra cuenta (por ejemplo con una RPC security definer que reasigne el endpoint al que presenta la suscripción viva, o borrando y volviendo a suscribir).
- **Causa raíz:** el ciclo de vida de la suscripción push no está ligado a la sesión; unicidad global del endpoint más RLS por dueño.
- **Impacto:** privacidad (cifras de una cuenta visibles en el aparato de otra) y función (la segunda cuenta no puede tener avisos). Condiciones: aparato usado por dos cuentas, o «Salir» en un aparato que no es tuyo — justo el caso que el mensaje de signOut prevé («Si este aparato no es tuyo…»).
- **Solución:** en signOut, antes de auth.signOut, `await desactivarNotificaciones(supabase).catch(()=>{})` (borra la fila por endpoint y hace unsubscribe); en activarNotificaciones, si el upsert devuelve 42501, `unsubscribe()` y suscribir de nuevo (endpoint nuevo).
- **Dependencias, riesgo y esfuerzo:** S; prueba de navegador de cierre de sesión.
- **Criterios de aceptación:** prueba con supabase falso: activar avisos como A, signOut, comprobar que se pidió `delete … eq(endpoint)` y `unsubscribe()`; activar como B en el mismo navegador termina en ok.

### AUD-073 · La guardia de migraciones no ata el sí a un contenido: tras poner «migracion-aprobada», commits nuevos al mismo PR pasan sin nueva revisión; y el filtro de destructivas no ve UPDATE masivo, DELETE con WHERE trivial, ni aflojar RLS
- **Severidad:** P2 · **Área:** Backend · **Informe unido:** PF-AUDIT-048 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** server/migration-guard.js:106-145 (revisarMigraciones solo mira si la etiqueta existe), :86-99 (sentenciasDestructivas); .github/workflows/migration-guard.yml:9-11 (re-corre en `synchronize`, pero la etiqueta sigue puesta)
- **Evidencia:** `node /tmp/audit-backend/scripts/guard.mjs` con la función real:
  `pass update public.panel_state set model = '{}'::jsonb;` · `pass delete from public.panel_revisions where true;` · `pass delete from public.panel_state where 1=1;` · `pass alter table public.panel_state disable row level security;` · `pass drop policy … ; create policy x … using (true);` · `pass grant all on public.panel_state to anon;` · `pass drop function public.panel_commit(...)` · `pass alter table public.panel_state rename to panel_state_old;` (solo `drop table`, `truncate`, `delete` sin where y `alter … type` se marcan). Y main() no compara HEAD_SHA con el commit en que se puso la etiqueta: cualquier push posterior al PR etiquetado vuelve a dar «Aprobada para unir».
- **Actual vs esperado:** la etiqueta, que según el propio archivo «se pone solo cuando Axcel dice que sí en palabras», aprueba cualquier SQL futuro de ese PR; y una migración que vacía el hogar de todos los usuarios o abre RLS a anon no pide «migracion-destructiva-ok». Esperado: la aprobación se invalida con cada cambio en supabase/migrations (p. ej. el job quita la etiqueta en `synchronize` si cambió un .sql, o exige que la etiqueta se haya puesto después del último commit que toca migraciones), y el filtro marca `update` sin where o con where trivial, `delete … where true|1=1`, `disable row level security`, `drop policy`, `grant … to anon|public`, `drop function|view|trigger`, `rename`.
- **Causa raíz:** aprobación por estado (etiqueta) y no por contenido; lista de patrones centrada en borrar tablas.
- **Impacto:** el único freno antes de que una migración cambie la base REAL (integración GitHub→Supabase) puede saltarse sin querer cuando un agente sigue empujando commits al PR ya aprobado. También: la guardia solo compara la fecha con la base del PR; dos PR abiertos a la vez pueden quedar fuera de orden al unirse si nadie re-ejecuta el check (main sin protección, TD2). Condiciones: PR con migración que recibe commits tras el sí.
- **Solución:** en el workflow, en `synchronize` con cambios en supabase/migrations, fallar con «la aprobación quedó vieja: vuelve a poner la etiqueta» (usar la API de eventos del PR para la fecha de `labeled` vs. la fecha del último commit que toca migraciones; con `pull-requests: read` basta); ampliar sentenciasDestructivas con los patrones de arriba y casos en verify-migration-guard.js.
- **Dependencias, riesgo y esfuerzo:** M; solo CI.
- **Criterios de aceptación:** verify-migration-guard.js incluye los 8 casos de arriba como destructivos/sensibles; prueba de main(): con etiqueta puesta antes del último commit a migraciones → exit 1.

### AUD-074 · Cualquier cuenta (registro abierto, A13) puede hacer que la Edge Function `ritmo-push` haga POST a una URL arbitraria y almacenar JSON sin tope en ritmo_snapshot
- **Severidad:** P3 · **Área:** Defensivo y privacidad · **Informe unido:** PF-AUDIT-079 · **Estado de verificación:** Confirmado (código); el alcance real depende de A13 · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** supabase/functions/ritmo-push/index.ts:198-235 (modo «prueba»: envía a todo `endpoint` guardado por el usuario, sin validar host); supabase/migrations/20261220033000_ritmo_snapshot_push.sql (push_subscriptions.endpoint text sin check; ritmo_snapshot.snapshot jsonb sin tope de tamaño); index.ts:268-272 (`reloj` lee todas las filas de ritmo_snapshot sin paginar); SECURITY.md:27 (registro abierto)
- **Evidencia:** la tabla acepta `endpoint='http://cualquier-host/ruta'` (solo `not null unique`); web-push.sendNotification hace POST a esa URL con cabecera Authorization VAPID firmada con la clave privada del proyecto. `prueba` no tiene límite de frecuencia (no pasa por notificaciones_enviadas). ritmo_snapshot: authenticated tiene insert/update y no hay check de octet_length.
- **Actual vs esperado:** esperado — endpoint limitado a https y a los servicios push conocidos (fcm.googleapis.com, *.push.services.mozilla.com, web.push.apple.com, *.notify.windows.com); snapshot con check de tamaño (p. ej. ≤ 64 KB); `prueba` con anti-spam mínimo.
- **Causa raíz:** confianza en que solo existe la cuenta del dueño, mientras el registro sigue abierto.
- **Impacto:** un desconocido con la clave publishable (pública en el build) puede usar la función como relay de POST (SSRF ciego hacia Internet), gastar la cuota de invocaciones/egreso del proyecto y engordar la tabla que el cron recorre cada hora. No expone datos del dueño. Condiciones: registro abierto.
- **Solución:** cerrar A13; además `alter table push_subscriptions add constraint push_endpoint_https check (endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]*push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]*notify\.windows\.com)/')` (verificar antes que las filas actuales cumplen) y `check (octet_length(snapshot::text) <= 65536)` en ritmo_snapshot; misma lista en la función antes de enviar.
- **Dependencias, riesgo y esfuerzo:** S; migración con etiqueta migracion-aprobada.
- **Criterios de aceptación:** verify_ritmo.sql: insertar endpoint http://example.com como authenticated → 23514; snapshot de 1 MB → 23514.

### AUD-075 · `ritmo-push` decide el rol leyendo el JWT sin verificarlo, y no reconoce las claves nuevas `sb_secret_…`: o el reloj queda en 403, o todo depende de un ajuste de despliegue que no está en el repo
- **Severidad:** P3 · **Área:** Backend · **Informe unido:** PF-AUDIT-069 · **Estado de verificación:** Sospecha (depende de cómo esté desplegada la función y qué clave guarde el cron) · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** supabase/functions/ritmo-push/index.ts:80-91 (llamante: `JSON.parse(atob(token.split(".")[1]))`, sin firma), :186 (`esServicio = role === "service_role"`), :266-267 (reloj exige esServicio); docs/notificaciones-ritmo.md:104-105 y :137 («pegar la service role key de Settings → API»); no hay supabase/config.toml con `verify_jwt` en el repo
- **Evidencia:** reproduciendo la función en node: `llamante("Bearer sb_secret_AbCd…")` → `{sub:null, role:null}`; `llamante("Bearer x.<base64 {"role":"service_role"}>.sig")` → `{role:"service_role"}`. El proyecto ya usa el formato nuevo de claves (pages.yml: `VITE_SUPABASE_ANON_KEY: sb_publishable_…`), así que la «service role key» que muestra Settings → API puede ser `sb_secret_…`, que no es un JWT.
- **Actual vs esperado:** si el cron guarda una `sb_secret_…`, cada llamada horaria devuelve 403 «no-autorizado» y nunca llegan el resumen de la mañana, la deuda a 3 días ni el cierre (fallo silencioso: pg_net no avisa). Si alguien despliega sin «Verify JWT» (por ejemplo para aceptar claves nuevas, que es lo que Supabase recomienda con ellas), un token sin firmar con `role: service_role` pasa el chequeo y puede disparar `reloj` o `cruces/prueba` para cualquier `user_id`. Esperado: la función verifica la identidad ella misma (`supabase.auth.getUser(token)` para usuarios; comparar con un secreto propio `RITMO_CRON_SECRET` en una cabecera para el cron) y no depende de `verify_jwt`.
- **Causa raíz:** autorización delegada a un ajuste de plataforma no versionado y a un formato de clave que está cambiando.
- **Impacto:** avisos programados que no llegan (función), o, en el peor despliegue, avisos enviados a cuentas ajenas (no lee datos ajenos hacia quien llama). Condiciones: claves nuevas o verify_jwt apagado.
- **Solución:** añadir supabase/functions/ritmo-push con `config.toml` (`[functions.ritmo-push] verify_jwt = true`) o, mejor, validar dentro: usuarios con `createClient(url, anon, {global:{headers:{Authorization}}}).auth.getUser()`; cron con cabecera `x-ritmo-cron: <secreto>` comparada en tiempo constante contra `Deno.env.get("RITMO_CRON_SECRET")`; documentar en notificaciones-ritmo.md qué clave guardar.
- **Dependencias, riesgo y esfuerzo:** S–M; volver a desplegar la función y actualizar el cron.
- **Criterios de aceptación:** verify-ritmo-push-funcion.js: token sin firmar con role service_role → 403; cabecera de cron correcta → 200; `sb_secret_` sin cabecera → 403 explícito.

### AUD-076 · La CSP deja conectar a cualquier proyecto `*.supabase.co`, no solo al del panel
- **Severidad:** P3 · **Área:** Defensivo y privacidad · **Informe unido:** PF-AUDIT-083 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** vercel.json:15 y vite.config.js:17-41 (CONTENT_SECURITY_POLICY: `connect-src 'self' https://*.supabase.co wss://*.supabase.co`); SECURITY.md:13 («solo código propio y Supabase») y server/verify-security-headers.js:27 («no deja … mandar datos a otros sitios»)
- **Evidencia:** el comodín incluye cualquier proyecto Supabase, incluido uno de un tercero; el build de Pages solo habla con `https://mdskrjjchejkifjvcdgr.supabase.co` (pages.yml).
- **Actual vs esperado:** si algún día entra un script malicioso (dependencia comprometida, XSS), la CSP no frena el envío del hogar a `https://<proyecto-del-atacante>.supabase.co`. Esperado: fijar el host del proyecto en el build (`connect-src 'self' https://${host} wss://${host}`, derivado de VITE_SUPABASE_URL) y mantener el comodín solo para el build sin credenciales/preview.
- **Causa raíz:** CSP genérica para builds con y sin proyecto.
- **Impacto:** defensa en profundidad para datos financieros completos. Condiciones: solo si ya hay ejecución de script ajeno.
- **Solución:** en vite.config.js construir la CSP con `new URL(process.env.VITE_SUPABASE_URL).host` cuando exista; en vercel.json, el host de preview si aplica; ajustar verify-security-headers.js para comprobar que el build de Pages no lleva `*.supabase.co`.
- **Dependencias, riesgo y esfuerzo:** S; Edge Functions (`/functions/v1`) usan el mismo host, así que no se rompen.
- **Criterios de aceptación:** `npm run build:pages` con la URL real → la meta CSP contiene el host exacto y no `*.supabase.co`.

### AUD-077 · El token del widget revela nombres y saldos de deudas y metas, aunque la migración y la doc dicen «solo totales»; y el token vive en texto plano en el script, no en el llavero
- **Severidad:** P3 · **Área:** Defensivo y privacidad · **Informe unido:** PF-AUDIT-082 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** src/ritmoSnapshot.js:124 (`meta: {nombre, actual, objetivo, falta…}`), :136 (`deuda: {nombre, fecha, minimo, balance}`); supabase/migrations/20261220033000_ritmo_snapshot_push.sql comentario de ritmo_snapshot_con_token («El snapshot solo lleva totales de ritmo: ni conceptos, ni cuentas, ni movimientos») y comentario de ritmo_tokens («vive en el llavero de Scriptable»); scriptable/PanelRitmoWidget.js:18-20 (`const TOKEN_WIDGET = "…"` pegado en el código, que Scriptable sincroniza por iCloud Drive)
- **Evidencia:** las líneas citadas; reglas.js:127-130 usa `deuda.nombre` y `deuda.minimo` del mismo snapshot.
- **Actual vs esperado:** quien tenga el token (o el archivo .js del widget) lee el nombre y saldo de la próxima deuda y de la meta, además de los totales de presupuesto. Esperado: o la doc dice exactamente qué expone el token, o el snapshot que devuelve ritmo_snapshot_con_token omite `deuda`/`meta` (la Edge Function los lee con service role directamente de la tabla), y el widget guarda el token con `Keychain.set` en el primer uso.
- **Causa raíz:** el snapshot creció (meta, deuda) después de escribir la garantía de privacidad.
- **Impacto:** privacidad moderada; el token es de 256 bits y revocable. Condiciones: token filtrado o script compartido.
- **Solución:** `create or replace function ritmo_snapshot_con_token … select s.snapshot - 'deuda' - 'meta'` si el widget no las usa (comprobar scriptable/PanelMetaWidget.js, que sí usa meta: entonces solo quitar `deuda.balance`), y actualizar el comentario y scriptable/README.md; widget con Keychain.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** verify_ritmo.sql: ritmo_snapshot_con_token no devuelve claves fuera de la lista documentada.

### AUD-078 · Un hogar grande choca con el tope de 4 MB de la nube antes que con el del navegador, sin aviso previo y con un error en inglés
- **Severidad:** P3 · **Área:** Persistencia y sincronización · **Informe unido:** PF-AUDIT-066 · **Estado de verificación:** Confirmado (medido); el tamaño real del hogar no lo pude ver · **Sprint:** Parcial (#744: mensaje; falta aviso previo)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** supabase/migrations/20261228013000_panel_recurring.sql (validate_model: `octet_length(p_model::text) > 4000000` → 'Invalid panel model root'); src/sync/cloud.js:534-549 (syncErrorMessage devuelve el texto crudo)
- **Evidencia:** modelo sintético con 12 000 movimientos: `JSON.stringify` = 2 317 911 bytes; en la base local `octet_length(m::jsonb::text)` = 2 581 926 (+11 %, porque jsonb::text pone espacios tras `:` y `,`). Con ~18 500 movimientos de ese tamaño (≈3,6 MB en el navegador, todavía bajo el límite de localStorage) la nube rechaza cada subida con «Invalid panel model root» y el mismo mensaje del panel. Las revisiones guardan el modelo entero cada vez (hasta 20 + 30 diarias por usuario), así que el uso de la base crece también.
- **Actual vs esperado:** esperado — el cliente mide el tamaño antes de subir y avisa en español («Tu hogar pesa X MB; la nube acepta hasta 4 MB…»), y la regla de la nube mide el tamaño de verdad (`pg_column_size` o `octet_length(p_model::text)` con un margen documentado) igual que el cliente.
- **Causa raíz:** límite medido sobre una serialización distinta a la del cliente; sin mapeo del error.
- **Impacto:** la sincronización se detiene sin explicación (los cambios quedan locales). Condiciones: hogares con muchos años de movimientos o importes bancarios grandes.
- **Solución:** en cloud.js, antes de commitPanelModel, si `new Blob([JSON.stringify(model)]).size * 1.15 > 4e6` mostrar el aviso; mapear 'Invalid panel model root' en syncErrorMessage.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** verify-sync-offline.js con un modelo de 4,2 MB: mensaje en español y estado «error» sin reintento en bucle.

### AUD-079 · supabase/README.md no registra las 4 últimas migraciones
- **Severidad:** P3 · **Área:** Arquitectura · **Informe unido:** PF-AUDIT-078 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-backend.md`
- **Archivo:** supabase/README.md:5-19 (tabla «Estado (19 dic 2026)» termina en 20261224190000); faltan 20261228013000_panel_recurring, 20261229085000_panel_protect_partial_evidence, 20261229090000_ritmo_claim_aparato, 20261229173607_panel_protect_subscription_book
- **Evidencia:** `ls supabase/migrations` lista 17; la tabla, 13. El propio syncErrorMessage manda a «verifica las migraciones registradas en supabase/README.md» cuando falta una tabla.
- **Actual vs esperado:** la tabla de referencia para saber qué está aplicado en el proyecto real está desfasada justo en las migraciones que añaden guardas que rechazan guardados.
- **Causa raíz:** actualización manual.
- **Impacto:** diagnóstico más lento ante un rechazo de la nube. Condiciones: siempre.
- **Solución:** añadir las 4 filas con su estado real (confirmado con list_migrations por quien tenga acceso), o que server/verify-suites-registradas.js compare la tabla con el directorio.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** una prueba que falle si un archivo de supabase/migrations no aparece en la tabla.

### AUD-080 · La suite verde fija el patrimonio neto equivocado: 257 aserciones de verify-finance-centavos codifican el doble conteo de pagos de deuda
- **Severidad:** P1 · **Área:** Testing · **Informe unido:** PF-AUDIT-022 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#713, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** server/verify-finance-centavos.js:22 (`assert.equal(s.balance.netWorth,-990.8)`) y :30 (`assert.equal(out.balance.netWorth,-900)`, dentro del bucle de 256 casos); server/finance.js:1315-1319. Relacionado: findings-math-core «Pagar una deuda baja el patrimonio neto…» (no se re-reporta el bug, sí la prueba).
- **Evidencia:** `node /tmp/audit-quality/scripts/nw.mjs /tmp/audit-quality/repo` (mismo modelo que la línea 22) → `{cash: 9.21, debtCurrentBalance: 1000.01, balanceAfter: 999.21, paid: 0.8, balanceDebts: 1000.01, netWorth: -990.8}`. El efectivo ya bajó los $0.80 pagados, pero la deuda sigue en 1000.01; la prueba exige −990.8 (=9.21−1000.01). En el bucle: apertura = suma+100.01, se paga `sum`, saldo 100.01, deuda 1000.01 → la prueba exige −900 en vez de 100.01−(1000.01−sum).
- **Actual vs esperado:** la prueba pasa solo si el neto resta dos veces cada pago; esperado: −990.00 (o el neto con aviso de «saldo sin actualizar»), y en el bucle `100.01 − (1000.01 − sum)`.
- **Causa raíz:** la expectativa se escribió leyendo la salida del motor, no derivándola; nadie comparó `balance.debts` con `debts.rows[].balanceAfter`.
- **Impacto:** cualquier arreglo del P0 de math-core rompe 257 aserciones de `npm test`, y la suite empuja a «arreglar la prueba» volviendo al bug. Hoy la suite da confianza falsa sobre el número más visible (Patrimonio).
- **Solución:** cambiar las dos expectativas a valores derivados a mano (−990.0 y `(10001-(100001-sum))/100`), en el mismo PR que corrija `balance.debts`; añadir una aserción cruzada `balance.debts === Σ balanceAfter` cuando no hay ancla posterior.
- **Dependencias, riesgo y esfuerzo:** depende del arreglo de math-core; S.
- **Criterios de aceptación:** con el modelo de nw.mjs, `netWorth === -990` y la suite verde; revertir el arreglo del motor debe poner la suite en rojo.

### AUD-081 · 21 suites de navegador (cuota llena, varias pestañas, atomicidad de captura, accesibilidad…) nunca corren en CI, y la guardia de registro las da por «registradas»
- **Severidad:** P2 · **Área:** Testing · **Informe unido:** PF-AUDIT-035 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** .github/scripts/patrimonial-release.sh:1-3,26 (cabecera «Local / manual release gate»; ningún workflow lo llama: `grep -rn patrimonial-release .github/workflows` → vacío); server/verify-suites-registradas.js:40-75 (cuenta como registrada cualquier suite nombrada en ese .sh o en package.json); package.json:26,29 (`test:import`, `test:client`).
- **Evidencia:** script en la línea 26 del .sh contra browser-verify.sh + workflows: no aparecen en ningún gate de CI `patrimonial-nav patrimonial-overview patrimonial-selector patrimony-quality simulator-quality search-keyboard paycheck-forward installment-draft inline-draft inline-retry focus-draft-race capture-atomicity auto-update-draft calendar-move xlsx storage-quota accessibility multitab weekly-workflow cross-product v3-scroll` (21 suites `verify-<x>-browser.mjs`). Además `server/verify-client.js` (golden $745 / Jul-2029) y `server/verify-import-client.js` solo están en scripts de package.json: no están en run-verify.js ni en CI (hoy pasan: `node server/verify-client.js` → exit 0).
- **Actual vs esperado:** la guardia nació para que «ninguna suite exista sin correr en algún sitio», pero acepta como sitio un script manual y package.json; esperado: «registrada» = la corre `npm test` o un workflow, y las manuales en EXCEPCIONES con motivo.
- **Causa raíz:** `textosRunner()` mezcla gates automáticos y manuales; `nombresDelBuclePatrimonial()` sintetiza los nombres del bucle manual a propósito.
- **Impacto:** regresiones en guardado con cuota llena, multi-pestaña, borradores en línea y la captura atómica (rutas de pérdida de datos) pasan CI en verde; nadie sabe si esas 21 suites siguen pasando hoy (no se pudieron correr aquí: no hay navegador).
- **Solución:** separar en la guardia «automático» (run-verify, workflows, browser-verify.sh) de «manual»; mover las suites de datos (storage-quota, multitab, capture-atomicity, inline-retry, focus-draft-race, cross-product) a browser-verify.sh (ya hay sharding por costo) y dejar las otras en EXCEPCIONES con su motivo; añadir verify-client.js y verify-import-client.js a run-verify.js.
- **Dependencias, riesgo y esfuerzo:** S para la guardia y las 2 node; M para estabilizar las de navegador en CI.
- **Criterios de aceptación:** verify-suites-registradas falla si una suite solo aparece en patrimonial-release.sh o package.json y no está en EXCEPCIONES; `npm test` incluye verify-client.js.

### AUD-082 · Un fallo al guardar se pierde sin aviso si otra acción entra en la cola antes de que se muestre
- **Severidad:** P2 · **Área:** Testing · **Informe unido:** PF-AUDIT-017 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#749)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** src/App.jsx:670-695 (`save`: el aviso se pinta en `setTimeout(...,0)` solo si `saveGeneration.current===generation`; la acción siguiente empieza con `setError("")`); src/saveQueue.js:7-13 (la siguiente acción arranca en una microtarea, antes del setTimeout). Llamadores que dependen solo de ese aviso: src/simple/DeudasEncabezado.jsx:131-141,220,241,266 (`cambiar(...).catch(()=>{})`), src/simple/TxnEdit.jsx:215,242,261, src/simple/MesPlan.jsx:204, src/simple/Futuro.jsx:220, src/Review.jsx:192, src/CycleLog.jsx:24.
- **Evidencia:** copia fiel de `save()` sobre el `createSaveQueue` real (`node /tmp/audit-quality/scripts/save-gen.mjs /tmp/audit-quality/repo`): primera acción rechaza con «El almacenamiento del navegador está lleno…», segunda acción encolada resuelve → `errores mostrados: []`; control con una sola acción → `["solo"]`.
- **Actual vs esperado:** el usuario toca «Avalancha» (falla) y enseguida «+$50» (se guarda): no ve nada y cree que ambas quedaron; esperado: el error de la primera queda visible (o se muestra una lista breve de lo que no se guardó).
- **Causa raíz:** la regla «solo el último guardado pinta su error» se aplica también a errores, no solo al mensaje de éxito; el retraso de un tick para dejar actuar a los editores en línea abre la ventana.
- **Impacto:** un cambio de dinero (estrategia, pago extra, fecha, borrado) no guardado sin ningún aviso; condición: dos acciones seguidas (doble toque, cambiar dos selectores, o una acción interna como `clearUndo` encolada justo después).
- **Solución:** no descartar errores por generación; acumular el último error no-inline y solo limpiar `error` cuando la acción que lo causó (o una que la reintente) termina bien; o mostrar el error sin setTimeout cuando `isInlineError` ya es conocible.
- **Dependencias, riesgo y esfuerzo:** toca el aviso global; revisar verify-errores-visibles.js y las suites inline-*; S.
- **Criterios de aceptación:** prueba unitaria con save-gen.mjs que exige ver el error de la primera acción cuando la segunda tiene éxito; suite de navegador: dos `patchSettings` seguidos con el primero forzado a fallar muestran el aviso.

### AUD-083 · Un solo ErrorBoundary para toda la app: si falla un widget de Hoy (pantalla de inicio), en el iPhone instalado no hay salida a otra pestaña ni a descargar el respaldo
- **Severidad:** P2 · **Área:** Testing · **Informe unido:** PF-AUDIT-043 · **Estado de verificación:** Sospecha (por código; falta un dato real que haga fallar un widget) · **Sprint:** Parcial (#760: salida desde Hoy; faltan bordes por pantalla)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** src/main.jsx:46-48 (único borde, alrededor de `<App/>`); src/ErrorBoundary.jsx:30,55-68 (se limpia solo con `hashchange`; botones «Volver a intentar», «Ir a Hoy» = `location.hash="#/hoy"`, «Recargar»); único otro borde: src/TrazaHoja.jsx:34-38.
- **Evidencia:** `grep -rn "getDerivedStateFromError" src` → solo ErrorBoundary.jsx y TrazaHoja.jsx. La barra de pestañas, el aviso de sincronización y Ajustes (descargar JSON) viven dentro de `<App/>`, así que el borde los reemplaza todos por la pantalla de error. Si la ruta que falla es #/hoy: «Ir a Hoy» no cambia el hash (no hay hashchange) y `reset()` vuelve a pintar Hoy → mismo error; «Recargar» abre otra vez Hoy. En la app instalada (standalone) no hay barra de direcciones para escribir otro #/.
- **Actual vs esperado:** un widget roto (p. ej. un dato importado raro en una tarjeta de Hoy) deja toda la app inservible hasta que salga un arreglo; esperado: el fallo se contiene en la tarjeta/pantalla y la navegación, el aviso de sync y «Descargar respaldo» siguen disponibles.
- **Causa raíz:** granularidad del borde; la pantalla de error no ofrece rutas alternativas (Ajustes / Tus datos) ni exportar.
- **Impacto:** pérdida de acceso a todas las funciones (incluido el respaldo) mientras persista el dato que dispara el fallo; no pierde datos guardados. Condición: excepción de render en Hoy o en el shell.
- **Solución:** un borde por pantalla dentro del shell (las pestañas quedan fuera) y otro por tarjeta en Hoy; en la pantalla de error añadir «Ir a Ajustes» y «Descargar respaldo JSON» (clientApi.exportModel no depende del render).
- **Dependencias, riesgo y esfuerzo:** S–M; la prueba de navegador del borde (PROBAR_ERROR_EVENT) ya existe y se puede extender.
- **Criterios de aceptación:** disparar PROBAR_ERROR_EVENT estando en #/hoy deja visible la barra de pestañas y un botón que descarga el JSON; desde ahí se abre #/ajustes.

### AUD-084 · Mensajes de la nube en inglés crudo: 7 errores del RPC y los fallos de red al restaurar llegan tal cual a la tarjeta de sincronización
- **Severidad:** P3 · **Área:** Testing · **Informe unido:** PF-AUDIT-065 · **Estado de verificación:** Confirmado · **Sprint:** Corregido (#744)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** src/sync/cloud.js:534-549 (`syncErrorMessage`, cae en `return text`); usos sin `isNetworkFailure`: :386 (salir), :931 (entrar), :1011 (restaurar versión). Excepciones del servidor: supabase/migrations/* (`raise exception 'Invalid or duplicate record id: %'`, `'Revision must advance by exactly one'`, `'Panel owner mismatch'`, `'Invalid panel collection: %'`, `'Invalid panel model root'`, `'Invalid expected revision'`, `'Initial revision must be 1'`).
- **Evidencia:** `node /tmp/audit-quality/scripts/syncmsg.mjs /tmp/audit-quality/repo` (importa el syncErrorMessage real): `"Failed to fetch" -> "Failed to fetch"`, `"Load failed" -> "Load failed"`, `"Invalid or duplicate record id: 42" -> igual`, `"Revision must advance by exactly one" -> igual`, `"canceling statement due to statement timeout" -> igual`, `"Panel owner mismatch" -> igual`.
- **Actual vs esperado:** la persona ve texto técnico en inglés sin qué hacer; esperado: frase en español con acción (p. ej. «Hay dos registros con el mismo número; abre Tus datos › Revisar» / «Sin conexión; vuelve a intentar al tener internet»). El caso del 4 MB ya lo reportó findings-backend; esto cubre los demás.
- **Causa raíz:** lista de traducciones incompleta y sin prueba que recorra las `raise exception` de las migraciones; restaurar no pasa por `isNetworkFailure`.
- **Impacto:** UX y diagnóstico (el mensaje de id duplicado es justo el que verá quien sufra el bug de duplicados de findings-sync). No toca dinero.
- **Solución:** mapear cada `raise exception` conocido (por prefijo) y los TypeError de red en `syncErrorMessage`; prueba que extraiga los literales de supabase/migrations y exija una traducción para cada uno.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** syncmsg.mjs no devuelve ningún texto igual a su entrada para esos 7 casos.

### AUD-085 · Cada guardado relee, re-serializa y recalcula el hogar entero: el costo crece lineal con el historial y los techos de rendimiento solo miden un hogar de 360 movimientos
- **Severidad:** P2 · **Área:** Rendimiento · **Informe unido:** PF-AUDIT-046 · **Estado de verificación:** Optimización (medido en Node; falta medir en un iPhone) · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** src/clientStore.js:450-461 (`mutate`: `loadModel()` = getItem+JSON.parse+migrate, `persist()` = JSON.stringify+setItem+getItem de confirmación (src/storageSafety.js:58-95), `undoExpectedRaw = JSON.stringify(model)` otra vez, `statePayload()` → `compute()` completo); src/sync/cloud.js:812-816 (`onLocalWrite` → `readMeta()` hace JSON.parse de `META_KEY`, que guarda una copia completa `base` del hogar); src/noticeCenter.js:122 (`buildFinancialNoticeSnapshot(state)` en cada estado nuevo); techos: server/verify-perf-browser.mjs:63 y server/verify-fluidez-browser.mjs:16 (`ROWS = 360`, en un solo mes). Inputs que guardan en cada `onChange`: src/simple/Futuro.jsx:218,220, src/simple/TxnEdit.jsx:215, src/simple/MesPlan.jsx:204.
- **Evidencia:** `node /tmp/audit-quality/scripts/bench-mutate.mjs /tmp/audit-quality/repo <N>` (localStorage simulado, fixture real `finance-volume-fixture.mjs`, mide una llamada real a `clientApi.createTxn`):
  - N=360 → 12 ms, 0.23 MB serializados
  - N=2 000 → 53 ms, 1.04 MB serializados + 1.55 MB parseados
  - N=5 000 → 60–102 ms, 2 `JSON.stringify` (2.51 MB) + 3 `JSON.parse` (3.76 MB) + 2.51 MB escritos; `state()` solo: 55 ms; `compute()` solo: 74 ms; modelo 1.25 MB
  - N=15 000 → 181–240 ms, 11.2 MB serializados; `compute()` 200 ms; modelo 3.72 MB
  Encima, por estado nuevo: avisos financieros 49 ms y `noticeRevision` 88 ms a 6 000 movimientos (`node /tmp/audit-quality/scripts/bench-stats.mjs …`, todas las funciones de src/*.js y src/simple/*.js crecen ~lineal: razón ≤4.3× para 4× datos; no se encontró O(n²)). Sin cuello cuadrático: el costo es el trabajo «todo el hogar por cada toque».
- **Actual vs esperado:** el propio verify-perf-browser documenta ~80 ms por guardado con 360 filas y ~1.0 s a CPU 1/8; con 5 000 movimientos (≈1,5 años a 10 por día) el trabajo de JS por guardado es ~6–8× mayor (≈0.5–0.8 s estimado en un teléfono de gama media), y ninguna prueba lo vigila; esperado: techo medido con un hogar de 1–2 años y guardado que no repita parse/stringify.
- **Causa raíz:** el almacén no conserva el modelo en memoria entre acciones (relee y parsea cada vez), confirma la escritura releyendo, serializa dos veces y la nube vuelve a parsear su copia base en cada escritura.
- **Impacto:** tirones crecientes al guardar (y en campos de fecha/hora que guardan en cada cambio, varias veces por edición) a medida que crece el historial; batería. No hay error de dinero.
- **Solución:** (1) caché en memoria del modelo con el texto guardado (`lastRaw`) y releer solo si `storage` event o `getItem !== lastRaw` (comparación por longitud+hash barato); (2) reutilizar el texto de `persist` para `undoExpectedRaw`; (3) guardar `dirty` de la nube en una clave pequeña aparte de `base`; (4) fecha/hora: guardar en `blur`/`change` confirmado, no en cada `onChange`; (5) subir `ROWS` del presupuesto de rendimiento a un hogar de 12 meses × 400.
- **Dependencias, riesgo y esfuerzo:** (1) toca la detección de cambios de otra pestaña (verify-multitab*, que hoy no corre en CI — ver hallazgo anterior); M.
- **Criterios de aceptación:** bench-mutate.mjs a N=5 000 hace ≤1 stringify y ≤1 parse por acción; nueva variante de verify-perf-browser con 5 000 movimientos y techo fijo.

### AUD-086 · TECH_DEBT/ARCHITECTURE/DATABASE/TESTING dicen cosas que ya no son ciertas (TD11 «sin linter ni tipos», tamaños de archivo, nº de migraciones y de suites)
- **Severidad:** P3 · **Área:** Arquitectura · **Informe unido:** PF-AUDIT-078 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** TECH_DEBT.md TD8 (index.js 1241 / finance.js 1422 / clientStore.js 1443), TD10 (styles.css 3907, simple.css 2246), TD11 («Sin linter, formateador ni tipos»); ARCHITECTURE.md:54-60 (tabla «Líneas (25 dic)»); DATABASE.md:3 («13 migraciones»); TESTING.md:12 («154 suites»); AUDITORIA.md:109 («no hay linter»).
- **Evidencia:** `wc -l` → server/index.js 1607, src/clientStore.js 1468, server/finance.js 1329, src/styles.css 4008, src/simple/simple.css 2778; `ls supabase/migrations | wc -l` → 17; run-verify.js lista 209 suites; ESLint (eslint.config.js) y TypeScript (tsconfig.check.json) corren desde server/calidad.js y TESTING.md:13 ya lo describe, pero TD11 sigue «abierta» con prioridad media.
- **Actual vs esperado:** los documentos base que AGENTS.md manda leer antes de tocar código dan cifras viejas y una deuda ya pagada; esperado: TD11 movida a «arreglado» (o reescrita como «linter sin reglas de tipos estrictas», ver hallazgo siguiente), tablas con la fecha y cifras de hoy. ARCHITECTURE.md §5 subestima index.js en ~300 líneas: el archivo más grande del repo crece y la doc dice lo contrario.
- **Causa raíz:** cifras escritas a mano en cada doc, sin prueba que las compare (sí existe esa práctica para otras cosas, p. ej. verify-suites-registradas).
- **Impacto:** agentes y la persona priorizan deuda con datos falsos; bajo.
- **Solución:** actualizar las cifras y TD11; o sustituir números por «ver `wc -l`»; opcional: una prueba que compare «N migraciones» de DATABASE.md con `supabase/migrations`.
- **Dependencias, riesgo y esfuerzo:** S, solo docs.
- **Criterios de aceptación:** los números de los cuatro documentos coinciden con `wc -l` / `ls` del commit en que se editan.

### AUD-087 · El chequeo de tipos no mira la UI ni los nulos: 139 archivos .jsx y todo .mjs quedan fuera, sin strictNullChecks, y la línea base son 148 errores de tipos y 84 de lint
- **Severidad:** P3 · **Área:** Arquitectura · **Informe unido:** PF-AUDIT-068 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** tsconfig.check.json:12-13 (`"include": ["src/**/*.js", "server/*.js"]`, sin `strict`/`strictNullChecks`); server/calidad.js:30-41,60-72 (cuenta solo `severity===2` y compara por par archivo|regla).
- **Evidencia:** `find src -name "*.jsx" | wc -l` → 139 (App.jsx 1009 líneas, Hoy.jsx 1103, Organizar.jsx 864… ninguno se tipa). `tsc -p tsconfig.check.json` en la copia → 148 errores: TS2339 73, TS2353 15, TS2345 15, TS2554 11, TS2322 8, TS2362/2363 13, TS2538 5, otros 8; casi todos JSDoc desalineado (p. ej. `fail` tipado como `(m:string)=>never` en src/clientStore.js:122,904,909,1105) o tuplas inferidas como arrays (src/sync/merge.js:457-475, falso positivo comprobado). ESLint → 84 errores: no-unused-vars 41, no-useless-assignment 19, no-empty 12 (todos en bucles de arranque de servidor de pruebas), react-hooks/exhaustive-deps 6 (src/App.jsx:289,400; src/noticeCenter.js:127,137; src/pages/Equity.jsx:59; src/Review.jsx:38), preserve-caught-error 3, otros 3. La categoría «posible acceso a undefined en código de dinero» no puede aparecer: sin strictNullChecks tsc no la busca.
- **Actual vs esperado:** «nivel 5» promete atrapar errores de tipo como «el monto en texto que se concatenaba» (TD11), pero los componentes que arman los montos para guardar (TxnEdit.jsx, GastoRapido.jsx, MesPlan.jsx) no se revisan; y como la comparación es por cuenta archivo|regla, un PR que quita un error y mete otro de la misma regla en el mismo archivo pasa.
- **Causa raíz:** alcance del tsconfig y modo no estricto elegidos para tener línea base pequeña.
- **Impacto:** deuda/prevención, no un fallo visible hoy.
- **Solución:** añadir `src/**/*.jsx` (con `"jsx":"react-jsx"`) y `server/*.mjs` al include; activar `strictNullChecks` primero solo en server/finance*.js, src/clientStore.js y src/sync/ vía `// @ts-check` + `@ts-expect-error` en la base; arreglar los 11 TS2554 (JSDoc de funciones que sí reciben argumento) para bajar ruido; comparar por mensaje+línea normalizada, no solo por cuenta.
- **Dependencias, riesgo y esfuerzo:** M (sube la línea base; calidad.js ya tolera lo viejo).
- **Criterios de aceptación:** `npm run typecheck` reporta archivos .jsx; un `txn.amount.toFixed()` sobre `amount` posiblemente null en finance.js aparece como error nuevo.

### AUD-088 · Prueba que no puede fallar: «client requires replace» lanza y atrapa su propio error sin llamar al almacén
- **Severidad:** P3 · **Área:** Testing · **Informe unido:** PF-AUDIT-077 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** server/verify-import-client.js:124-131 (marcado por ESLint `no-constant-condition` en :127).
- **Evidencia:**
  ```js
  try { // Mimic clientApi.importModel without replace
    if (!false) throw new Error("Marca «Reemplazar todo» para restaurar el JSON");
  } catch (error) { blocked = error.message.includes("Reemplazar"); }
  check("client requires replace", blocked, true);
  ```
  Borrar la guardia real (src/clientStore.js:685 `if (!replace) fail(...)`) deja esta prueba en verde. La regla sí está cubierta por otra suite (server/verify-import-atomicity.js:65 «no replacement consent»), así que hoy no hay hueco real, pero el «ok client requires replace» es falso. Además la suite solo corre desde package.json (ver hallazgo de suites sin CI). Nota menor: `makeCheck` (server/verify-check.js:8-11, usado por los 136 checks de server/verify.js) acepta diferencias <1e-6, o sea `0.1+0.7` pasa como `0.8`: esas suites no pueden atrapar regresiones del tipo B9/TD20 (sumas no exactas en centavos) que otras suites sí exigen exactas.
- **Actual vs esperado:** la prueba debería llamar `clientApi.importModel(model)` sin `replace` y esperar el rechazo.
- **Causa raíz:** se copió el comportamiento en vez de invocarlo.
- **Impacto:** confianza falsa; bajo.
- **Solución:** reemplazar el bloque por `assert.throws(() => clientApi.importModel(model), /Reemplazar todo/)` con localStorage simulado (como verify-import-atomicity.js); para montos, usar comparación en centavos (`Math.round(x*100)`) o tolerancia 0 cuando el valor esperado ya está en centavos.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** quitar temporalmente la línea 685 de clientStore.js pone verify-import-client.js en rojo.

### AUD-089 · Código muerto con pruebas propias: src/strategicScenarios.js (101 líneas) y otras exportaciones sin ningún uso en la app
- **Severidad:** P3 · **Área:** Arquitectura · **Informe unido:** PF-AUDIT-084 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** src/strategicScenarios.js (solo lo importa server/verify-strategic-scenarios.js); src/sync/backend.js:95 `listPanelRecords`; src/format.js `hoy`; src/herramientas/catalogo.js `plano`; src/simple/controlDiario.js:21 `PREFS_CONTROL_DEFECTO` (solo uso interno, no hace falta exportarlo).
- **Evidencia:** grafo de imports estáticos y dinámicos de src/, server/, supabase/, scriptable/ (`node /tmp/audit-quality/scripts/graph.mjs /tmp/audit-quality/repo unused`) + `grep -rn` de cada nombre fuera de server/verify-*: sin usuarios de producción. Sin ciclos de imports (`… cycles` → ninguno). La regla de ARCHITECTURE.md:41 se cumple: financePrimitives/financeBalances/financeSimulator no alcanzan server/finance.js ni de forma transitiva (financeBalances sí depende de 3 módulos de src/: propFirmsStats, transferEvidence, financialMap). src/simuladorEscenarios.js y src/simuladorScenarios.js NO son duplicados divergentes: el primero importa `parseExtra`/`simulationDataQuality` del segundo y ambos usan el mismo `simulate` de finance.js.
- **Actual vs esperado:** módulos que la suite mantiene verdes (verify-strategic-scenarios.js corre en cada `npm test`) pero ninguna pantalla usa: costo de mantenimiento sin valor; esperado: borrarlos o conectarlos.
- **Causa raíz:** funciones preparadas para pantallas que no llegaron (o reemplazadas por cashForecast/analyzeStrategicRecovery, que sí se usa vía src/cashForecast.js:365).
- **Impacto:** bajo; confusión para agentes (dos «escenarios» más en el repo).
- **Solución:** decidir con Axcel si «comparar variantes de recuperación» se va a usar; si no, quitar strategicScenarios.js y su suite, y las 3 exportaciones sueltas.
- **Dependencias, riesgo y esfuerzo:** S.
- **Criterios de aceptación:** graph.mjs unused no lista exportaciones de producción sin usuario.

### AUD-090 · (prior TD8, sigue vigente) Los dos almacenes ya divergen: el servidor local crea movimientos, cuentas, deudas y transferencias sin `creationId`; la paridad solo se prueba en una suite opt-in
- **Severidad:** P3 · **Área:** Arquitectura · **Informe unido:** PF-AUDIT-071 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-quality.md`
- **Archivo:** server/index.js:1054-1090 (`POST /api/txns`, INSERT sin `creation_id`; solo goals :855-898, planes :1235 y la importación de banco :1220 lo ponen); src/clientStore.js:1068-1101 (`createTxn` con `creationId: newCreationId()`, 19 sitios en clientStore/clientEntityApi); suite de paridad server/verify-http-year-parity.js en EXCEPCIONES («QA opt-in», server/verify-suites-registradas.js:30) y su `view()` no compara identidades.
- **Evidencia:** `node /tmp/audit-quality/scripts/creation.mjs /tmp/audit-quality/repo` (servidor real sobre SQLite temporal + clientApi real, mismo body) → `server POST 200`, `server txn creationId: undefined`, `client txn creationId: 0dee9c3d…`. La paridad opt-in sí pasa hoy (`QA_HTTP_PARITY_PORT=8811 node server/verify-http-year-parity.js` → «PASS … 437 paired actions»), pero solo compara saldos/ledger/deudas.
- **Actual vs esperado:** el comentario de clientStore.js:1076-1077 explica que el id numérico no basta para identificar una operación entre aparatos; un hogar que nació en la versión local y luego se importa en Pages llega con todos sus movimientos «legacy», sin la protección de duplicados por identidad de operación (src/transferEvidence.js `duplicateCreationIdentity`, unión de sync). Esperado: ambos almacenes asignan la misma identidad o la regla vive en un solo módulo.
- **Causa raíz:** TD8 — reglas de escritura repetidas a mano en server/index.js (1607 líneas) y src/clientStore.js (1468).
- **Impacto:** bajo hoy (la versión local se usa poco); crece con cada regla nueva que se escriba solo en un lado.
- **Solución:** extraer la construcción de filas nuevas (`buildNewTxn`, cuentas, transferencias) a un módulo puro compartido (como ya se hizo con newTxnPlacement / txnWriteRules) que incluya `creationId`; mover verify-http-year-parity a `npm test` con QA_HTTP_YEARS=1 (tarda segundos) y comparar también `creationId != null`.
- **Dependencias, riesgo y esfuerzo:** M.
- **Criterios de aceptación:** creation.mjs imprime un creationId de 32 hex también para el servidor; la paridad corre en CI.

### AUD-091 · Centro de avisos muestra la hora de regreso de un aviso oculto en formato 24 h
- **Severidad:** P3 · **Área:** UI/UX · **Informe unido:** PF-AUDIT-075 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-ui.md`
- **Archivo:** src/pages/CentroAvisos.jsx:30-35 (untilLabel), usado en :54 («Oculto · Hasta …») y :128 («Próximo regreso»); página Avisos (/avisos, /herramientas/avisos)
- **Evidencia:** `return \`Hasta ${new Intl.DateTimeFormat("es",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(until)}\`` sin `hour12:true` ni `amPm()`. `node -e 'console.log(new Intl.DateTimeFormat("es",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(2026,11,30,21,5)))'` → `30 dic, 21:05`
- **Actual vs esperado:** «Hasta 30 dic, 21:05» vs «Hasta 30 dic, 9:05 PM» (regla del proyecto: horas en AM/PM; el resto del código usa `hour12:true` + `amPm()` de src/format.js:64, p. ej. src/sync/CloudVersions.jsx:9, src/UpdateCheck.jsx:33).
- **Causa raíz:** formateador local sin la opción de 12 h ni el helper `amPm`.
- **Impacto:** inconsistencia visible; la misma app muestra 9:05 PM en el reloj y 21:05 aquí. Condiciones: cualquier aviso ocultado «por un tiempo».
- **Solución:** `amPm(new Intl.DateTimeFormat("es",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).format(until))`. Revisar también src/SinglePart.jsx:61, que muestra la hora en UTC («… UTC») en vez de hora local.
- **Dependencias, riesgo y esfuerzo:** ninguno / bajo / S
- **Criterios de aceptación:** prueba unitaria de untilLabel con hiddenUntil 21:05 local → contiene «9:05 PM» y no «21:».

### AUD-092 · El arranque carga 1.59 MB de JS (507 KB gzip) y 461 KB de CSS en un solo bloque, incluidas pantallas raras del diseño nuevo
- **Severidad:** P2 · **Área:** Rendimiento · **Informe unido:** PF-AUDIT-047 · **Estado de verificación:** Optimización · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-ui.md`
- **Archivo:** src/simple/SimpleApp.jsx:1-54 (importa de forma estática Herramientas, Reglas, PresupuestoCompleto, Patrones, Retos, Rutina, CierresPatrimonio, FlujoDinero, Organizar, PagosFijos, TabOrderEditor, Relieve, VidrioAjuste…), src/App.jsx:1 y :71 (Immersive/Master y SimpleApp estáticos), src/main.jsx:9-19 (13 hojas CSS globales)
- **Evidencia:** `npm run build:pages` (copia) → `dist/assets/index-BRMo3O2W.js 1,593.75 kB │ gzip: 507.30 kB`, `dist/assets/index-CPWyfaS5.css 461.27 kB │ gzip: 80.75 kB`, y la advertencia de Vite «Some chunks are larger than 500 kB». Las páginas clásicas sí son `lazy()` (App.jsx:46-66) y supabase/exceljs ya van aparte (`dist-*.js` 234 kB, `export-*.js` 944 kB), así que todo el bloque de 1.59 MB es código propio + React.
- **Actual vs esperado:** cada apertura en frío del iPhone parsea/compila ~1.6 MB de JS aunque se abra solo «Hoy»; esperado: Hoy/Plan/GastoRapido en el bloque inicial y las sub-pantallas poco usadas (Herramientas, Reglas, Presupuesto completo, Patrones, Retos, Rutina, Cierres de patrimonio, Flujo, Organizar, Immersive) con `lazy()` como ya se hace con las clásicas.
- **Causa raíz:** importaciones estáticas en SimpleApp/App; CSS de todas las pantallas importado globalmente en main.jsx/SimpleApp.
- **Impacto:** tiempo de arranque y batería en el teléfono (el service worker cachea la descarga, pero no el parseo/compilación). Condiciones: cada apertura en frío / tras cada actualización.
- **Solución:** `lazy()` + `Suspense` (ya existe LoadingSkeleton) para las sub-rutas del diseño nuevo que no son Hoy; mover el CSS de cada pantalla a su componente lazy. No cambia funciones ni pestañas.
- **Dependencias, riesgo y esfuerzo:** verify-perf-browser.mjs y las pruebas offline (precarga SW) deben seguir en verde / medio (flash de skeleton) / M
- **Criterios de aceptación:** `index-*.js` < 900 kB minificado en build:pages; verify-perf-browser y verify-sync-offline en verde.

### AUD-093 · Tres campos de dinero abren el teclado equivocado en el iPhone (sin inputMode="decimal")
- **Severidad:** P3 · **Área:** Responsive · **Informe unido:** PF-AUDIT-072 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-ui.md`
- **Archivo:** src/Weekly.jsx:26 («Precio USD» de «Simular una compra», que se muestra en el diseño nuevo: src/simple/Cheque.jsx:247 y en Immersive); src/pages/Paycheck.jsx:55 (Plan semanal clásico: saldo, cheque, gastos…); src/SinglePart.jsx:77 («Saldo asignado ($)», usado en Próximos y DueCalendar)
- **Evidencia:** script /tmp/audit-ui/scripts/inputs.mjs (lista `<input>` con contexto de dinero sin `inputMode`) → `Weekly.jsx:26 type="number" min=".01" step=".01"`, `pages/Paycheck.jsx:55 type={…"number"} step="0.01"`, `SinglePart.jsx:77 type="number" step="0.01"`. El mismo formulario en el diseño nuevo sí lo tiene: src/simple/Cheque.jsx:176-177 `type="number" inputMode="decimal"`. Los otros 44 campos de dinero del repo ya usan `inputMode`.
- **Actual vs esperado:** en iOS `type="number"` sin `inputmode` abre el teclado completo en modo números/símbolos (sin tecla decimal grande); esperado: teclado decimal como en el resto de la app.
- **Causa raíz:** campos escritos antes de la regla de inputMode; no hay un componente único de campo monetario.
- **Impacto:** fricción al escribir montos en el teléfono; inconsistencia entre Cheque (nuevo) y su propio simulador de compra en la misma pantalla. Condiciones: iPhone/Android.
- **Solución:** añadir `inputMode="decimal"` a los tres; opcional: prueba estática que falle si un `<input type="number">` con step 0.01 no lleva inputMode.
- **Dependencias, riesgo y esfuerzo:** ninguno / nulo / S
- **Criterios de aceptación:** re-ejecutar inputs.mjs → 0 campos de dinero sin inputMode.

### AUD-094 · «Registrar varios gastos» declara role="table"/"row" pero las filas contienen campos sueltos (sin role="cell")
- **Severidad:** P3 · **Área:** UI/UX · **Informe unido:** PF-AUDIT-076 · **Estado de verificación:** Confirmado (por marcado + especificación ARIA; sin ejecutar axe por falta de navegador) · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-ui.md`
- **Archivo:** src/simple/Organizar.jsx:244-279 (componente Varios, ruta /plan y /plan/movimientos del diseño nuevo)
- **Evidencia:** `<div className="s-table" role="table" …><div className="s-tr" role="row" key={row.key}><input …/><input …/><select …/><input type="date" …/><select …/><button …>×</button></div>`. Script /tmp/audit-ui/scripts/rows.mjs → `simple/Organizar.jsx:254 -> input,input,select,input`. ARIA 1.2: `row` debe contener `cell | gridcell | columnheader | rowheader`; axe lo reporta como `aria-required-children` (crítico). Compárese con src/simple/MesPlan.jsx:728-749, que sí marca cada hijo con `role="cell"`. La prueba server/verify-accessibility-browser.mjs:35 no visita /plan ni /plan/movimientos y no revisa roles requeridos.
- **Actual vs esperado:** lector de pantalla (VoiceOver) anuncia una tabla con filas «vacías» / estructura rota; esperado: o bien una tabla válida (cada control dentro de `<div role="cell">`) o quitar role=table/row y usar una lista/fieldset por fila (las etiquetas `aria-label="Monto, fila N"` ya bastan).
- **Causa raíz:** se añadieron roles de tabla a una rejilla CSS de formularios sin envolver las celdas.
- **Impacto:** accesibilidad con VoiceOver en el flujo de captura en lote; sin efecto en datos. Condiciones: siempre que se abra el formulario.
- **Solución:** envolver cada control en `<span role="cell">` (ajustando los selectores `.s-tr > :nth-child(n)` de simple.css:476-481 y presupuesto.css:180-193) o eliminar los roles de tabla. Añadir /plan/movimientos a verify-accessibility-browser y una comprobación de `aria-required-children`.
- **Dependencias, riesgo y esfuerzo:** CSS por posición de hijos / medio (layout móvil depende de :nth-child) / S
- **Criterios de aceptación:** axe-core en /plan/movimientos a 390 px sin `aria-required-children`; árbol AX muestra 6 celdas por fila.

### AUD-095 · Letra de 10–11 px y botones de 40 px por debajo del mínimo en el teléfono
- **Severidad:** P3 · **Área:** Responsive · **Informe unido:** PF-AUDIT-070 · **Estado de verificación:** Confirmado (CSS); tamaño real en pantalla = Sospecha hasta medirlo en Chromium/iPhone · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-ui.md`
- **Archivo:** src/simple/daily-notices.css:132 y :149 (etiqueta «Vista» del selector de densidad, `font-size:.64rem` ≈ 10.2 px; la regla de :149 aplica con vidrio a ≤410 px, es decir en el iPhone de 390 px); src/simple/simple.css:1834-1835 (`.s-reto-form .s-seg button {min-height:40px}`, `.s-reto-dejar {min-height:40px}` en Hoy › Retos, sin regla móvil que lo suba); clásico: src/master/master.css:116,182,298 y src/master/patrimonial.css:23,25 (`.62–.69rem` ≈ 10–11 px en el menú lateral «Clásico»)
- **Evidencia:** `grep -rn -E 'font-size:\s*(([0-9]|1[01])(\.[0-9]+)?px|0?\.[0-6][0-9]*r?em)' src --include=*.css` → las 10 líneas citadas (raíz del documento sin cambiar: 1rem = 16 px). `.s-reto-form .s-seg button { min-height: 40px; }`.
- **Actual vs esperado:** texto < 12 px y objetivos de toque < 44 px (HIG de Apple) vs ≥ 12 px y ≥ 44 px, que es lo que el resto del diseño nuevo ya usa (p. ej. daily-notices.css:10 `min-height:44px`, presupuesto.css:186).
- **Causa raíz:** reglas de compactación puntuales añadidas al final de los CSS.
- **Impacto:** legibilidad/toque en el aparato principal; menor. Condiciones: iPhone 390 px, modo vidrio (etiqueta «Vista») o pantalla Retos.
- **Solución:** «Vista» a ≥ .75rem (o solo icono + aria-label que ya existe en el botón); Retos a `min-height:44px`. Subir las del menú clásico a ≥ .75rem.
- **Dependencias, riesgo y esfuerzo:** verify-mobile-audit-browser (umbral actual: 11 px y 32 px de alto, más laxo que 12/44) / bajo / S
- **Criterios de aceptación:** verify-mobile-audit-browser con umbrales 12 px / 44 px sin hallazgos en /hoy/retos y en /hoy con vidrio.

### AUD-096 · (prior TD10, sigue vigente) Los tokens del diseño nuevo se redefinen 3 veces con valores distintos y hay ~240 colores sueltos en src/simple
- **Severidad:** P3 · **Área:** Arquitectura · **Informe unido:** PF-AUDIT-080 · **Estado de verificación:** Confirmado · **Sprint:** Abierto
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-ui.md`
- **Archivo:** `--s-line` en src/simple/simple.css:11 (`#e3e6de`), simple.css:947 (`#dde1d6`, mismo selector `.simple`, pisa la primera), src/simple/pfinance-v3.css:9 (`#dce5d7` bajo `.simple.s-v3-layout`), y como respaldo `var(--s-line,#dce3d8)` en daily-notices.css:7; `--s-bg` en simple.css:7 y pfinance-v3.css:5. Colores literales fuera de definiciones de token (excluyendo `--x:` y `var(--x,#…)`): simple.css 138, daily-notices.css 58, pfinance-v3.css 31, flujo.css 8, vidrio.css 8.
- **Evidencia:** `grep -n -E '#[0-9a-fA-F]{3,8}\b|rgba?\(' src/simple/daily-notices.css | grep -v -E '^\s*[0-9]+:\s*--' | grep -v 'var(--[a-z-]*, *#' | wc -l` → 58. Ejemplo: daily-notices.css:3 `border:1px solid #ccd7cd` junto a :7 `border-top:1px solid var(--s-line,#dce3d8)` en la misma tarjeta; :15 `.pf-daily-notice{…border:1px solid #dce3d8;…background:#fff;color:#1b3228}` en vez de `--s-line/--s-card/--s-ink`.
- **Actual vs esperado:** 4 grises de borde casi iguales en la misma pantalla y un color de borde que cambia según qué capa del CSS gane; esperado: un único juego de tokens `--s-*` (identidad crema/verde/lima sin cambios) y literales solo en su definición.
- **Causa raíz:** el patrón «cada PR agrega su bloque al final» descrito en TECH_DEBT.md TD10.
- **Impacto:** inconsistencias visuales sutiles y arreglos que se pisan; sin efecto en datos.
- **Solución:** consolidar `--s-*` en un bloque (un archivo de tokens), reemplazar literales repetidos (#fff, #dce3d8, #536b5e, #8b2924…) por tokens existentes. No cambia la paleta.
- **Dependencias, riesgo y esfuerzo:** pruebas de contraste (verify-palette-contrast-matrix) / medio / M
- **Criterios de aceptación:** `--s-line` definido una vez por capa; conteo de literales en daily-notices.css < 10; capturas antes/después idénticas a ojo.

### AUD-097 · Doble toque en «Agregar ingreso» / «+ Agregar a …» del Mes crea dos filas vacías (botones sin bloqueo)
- **Severidad:** P2 · **Área:** Integridad de datos · **Informe unido:** PF-AUDIT-061 · **Estado de verificación:** Confirmado (camino de código; no se pudo reproducir con clics reales por falta de navegador) · **Sprint:** Corregido (#719, unido)
- **Origen:** `rama claude/auditoria-profunda-100 · docs/audit/_borrador/findings-ui.md`
- **Archivo:** diseño nuevo src/simple/MesPlan.jsx:432 (`const add = (weekNum, section) => save(() => api.createTxn({ monthId: current.id, week: weekNum, section }));`) usado por los botones :659 «Agregar ingreso», :690 «+ Agregar a …», :713 chips de sección (ruta /plan/mes); clásico src/pages/Mes.jsx:430, :464, :516 (mismo patrón, `onClick={() => save(() => api.createTxn(…))}`). Mismo patrón con pagos: src/simple/Pasivos.jsx:245 y src/pages/Deudas.jsx:508 «Agregar pago suelto» → `onClick={() => save(() => api.createPayment({}))}` (doble toque = dos pagos vacíos)
- **Evidencia:** ninguno de esos botones tiene `disabled` ni usa `useSubmitLock` (src/useSubmitLock.js), a diferencia de SemanaDia.jsx:213 (`lock.run(…)`), GastoRapido y Organizar. `save` (src/App.jsx:671) solo serializa con `createSaveQueue` (src/saveQueue.js:7-18): la segunda acción se encola y también se ejecuta. `clientApi.createTxn` (src/clientStore.js:1068-1099) siempre hace `model.txns.push(txn)` con id y `creationId` nuevos, sin deduplicar filas vacías. Ningún test de navegador hace doble clic en estos botones (`grep -rn "Agregar ingreso\|dblclick" server/*.mjs` → vacío).
- **Actual vs esperado:** dos toques rápidos (o el doble toque típico del iPhone cuando la respuesta tarda) → 2 movimientos vacíos en esa semana/sección, que además se sincronizan a la nube y a los otros aparatos; esperado: una sola fila (botón ocupado mientras guarda).
- **Causa raíz:** acciones de creación sin cerrojo de envío; la cola de guardado no es un cerrojo idempotente.
- **Impacto:** filas vacías basura (AUDITORIA M11 ya registró «4 filas vacías en dic 2026» en los datos reales, consistente con este camino), ruido en Revisión/«datos incompletos»; no cambia montos (amount null). Condiciones: doble toque o red/almacenamiento lento.
- **Solución:** envolver `add` con `useSubmitLock` (`lock.run(() => save(…))`) y `disabled={lock.busy}` en los tres grupos de botones; lo mismo en pages/Mes.jsx. Mantener las funciones y textos.
- **Dependencias, riesgo y esfuerzo:** ninguna / bajo / S
- **Criterios de aceptación:** prueba Playwright: en /plan/mes con semana vacía, `dblclick()` en «Agregar ingreso» → `model.txns` de esa semana/sección crece en 1, no en 2; igual en /mes clásico.

### AUD-098 · La prueba de actualización real falla por carrera desde #710: cuenta archivos que la app precarga en segundo plano
- **Severidad:** P2 · **Área:** Testing · **Informe unido:** no está · **Estado de verificación:** Confirmado (CI de #717, shard 2) · **Sprint:** Corregido (#722, unido)
- **Origen:** `docs/audit/sprint1/fuentes/sprint-extra.md`
- **Archivo:** server/verify-auto-update-real-browser.mjs:83 (`fingerprintPage` cuenta todo `<script>`/`<link>` de assets); src/paginasDiferidas.js:19-21 (precarga en `requestIdleCallback`)
- **Evidencia:** job 163343777895 de #717: `actual 'assets/EmptyState-…|assets/PanelWorkspace-…|assets/Resumen-…|…|assets/index-….css|assets/index-….js'` vs `expected 'assets/index-….css|assets/index-….js'` en la línea 122. `main` 8d8fc2f y los demás PR pasaron la misma prueba.
- **Causa raíz:** la huella de la página incluye los `<link>` que Vite añade al precargar las pestañas diferidas; su orden frente a la medición depende del tiempo libre del navegador.
- **Impacto:** `verify` puede salir rojo en cualquier PR sin relación con el cambio; tienta a relanzar o a saltar la prueba.
- **Solución:** contar solo los archivos de entrada de A o B (los de su index.html).
- **Esfuerzo:** S
- **Criterios de aceptación:** la prueba compara solo entradas; sigue fallando si la página corre la build equivocada. PR #722.
