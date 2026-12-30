# Hallazgos — integration2 (ronda 2, main a8a6fb8)

### Topes de día/semana huérfanos al borrar el renglón (o la categoría): siguen en Hoy, no se pueden quitar y bloquean borrar la cuenta
- Categoría: Integración entre módulos
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: src/clientEntityApi.js:216-220 (deleteBudget), :159-163 (deleteCategory); server/index.js:607-614, 547-554; src/simple/Organizar.jsx:403,420-422,451-457 (el editor solo ofrece topes para `categoryBars` = renglones); src/simple/topes.js:220-227 (topesHoy pinta todo tope guardado); src/clientEntityApi.js:261 / server/index.js:723 (guardia de deleteAccount)
- Evidencia: `node /tmp/audit-integration2/scripts/t1.mjs` (store real del navegador): crear cuenta Efectivo, categoría+renglón «Antojos» $100, topes `[{Antojos, dia 10, semana 40, cuentaId: Efectivo}]`, borrar el renglón y la categoría →
  `bars after: []  settings.topes: [{"categoria":"Antojos","seccion":"variable","dia":10,"semana":40,"cuentaId":1}]`
  `Hoy topes rows: [["Antojos",10,40]]`
  `deleteAccount FAIL: Desvincula la cuenta de las categorías en Presupuesto antes de borrarla`
- Actual vs esperado: Hoy sigue mostrando «Topes de hoy/semana: Antojos» y el enlace «Cambiar topes →» lleva a Presupuesto, donde ya no hay fila de Antojos para vaciar el tope ni desvincular la cuenta. Borrar la cuenta queda bloqueado con un mensaje que manda a un lugar donde no hay nada que tocar. Esperado: al borrar el renglón (o la categoría) se borra o se ofrece borrar su tope; o el editor lista también los topes sin renglón.
- Causa raíz: deleteBudget/deleteCategory solo filtran su tabla; `settings.topes` se limpia solo en renameUses. El editor de topes itera renglones, no topes guardados.
- Impacto: aviso diario falso en Hoy; cuenta imposible de borrar sin reimportar JSON. Condiciones: borrar un renglón o categoría que tenía tope de día/semana o cuenta ligada.
- Arreglo recomendado: en ambos runtimes, deleteBudget (si no queda otro renglón con ese nombre/sección) quita el tope de `settings.topes`; o en Organizar añadir filas «Topes sin renglón» con botón Quitar. Igual en el mensaje de deleteAccount nombrar la categoría huérfana.
- Dependencias / riesgo / esfuerzo: S. Tocar clientEntityApi, server/index.js y merge de topes (lista sin id, ver findings-sync).
- Criterio de aceptación: tras borrar el renglón con tope, `settings.topes` no contiene la categoría (o Presupuesto la muestra con Quitar) y `deleteAccount` funciona.
- Puntuación: financiero 30, integridad 60, funcional 70, frecuencia 40, UX 70

### «Ocultar 24 h» y «Marcar leído» se pierden a medianoche en avisos cuyo texto no cambió (Cobro, Semana, Liquidez)
- Categoría: UI/UX y calidad visual
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/noticeCenter.js:19-23 (evidence de `payday`, `semana`, `liquidez` incluye `state.today` y `upcoming(state)` con `r.days`); src/noticeStore.js:122-135 (`reconcile` borra la pausa y la marca de leído si cambia la revisión); src/simple/DailyNoticeTray.jsx:65,42 (botón «Ocultar durante 24 horas»)
- Evidencia: `node /tmp/audit-integration2/scripts/t3.mjs` (mismo modelo, sin tocar datos; solo cambia el reloj de 29-dic 23:00 a 30-dic 00:30):
  `signal:payday compact CHANGED | 1 pago · $60 · Datos incompletos => 1 pago · $60 · Datos incompletos`
  `signal:semana compact CHANGED | 1 pago en 7 días · Datos incompletos => 1 pago en 7 días · Datos incompletos`
  `signal:liquidez compact CHANGED | Mínimo proyectado: $150 el 29 dic … => … el 30 dic …`
  (atraso, avalanche, buffer, habit, upcoming:incomplete: SAME)
- Actual vs esperado: el botón promete «Ocultar durante 24 horas»; si se oculta a las 23:00, el aviso de Cobro/Semana vuelve a las 00:00 con el mismo texto, y su «Leído» vuelve a «Sin leer». Esperado: la pausa dura lo prometido salvo que cambie lo que el aviso dice (monto, número de pagos, nivel).
- Causa raíz: la huella de evidencia incluye datos que cambian solos cada día (fecha de hoy, días restantes de cada vencimiento) en vez de solo los hechos que el aviso comunica.
- Impacto: sin efecto en dinero; avisos «vuelven» sin razón, el usuario pierde confianza en la bandeja y se entrena a ignorarla. Condiciones: diario, para cualquiera que use Ocultar o Leído en esos tres avisos.
- Arreglo recomendado: quitar `state.today` y `days` de la evidencia de `payday`/`semana`/`liquidez`; usar fechas absolutas (`date`, `remaining`, `status`) y el `value/status` de la señal. Para Liquidez, la fecha del mínimo ya está en `status`.
- Dependencias / riesgo / esfuerzo: S; revisar verify-daily-notice-tray-browser.mjs y pruebas de noticeStore que fijan revisiones.
- Criterio de aceptación: mismo modelo evaluado con `today` = D y D+1 (sin vencimientos que crucen) da la misma `revision` para los tres avisos; un cambio real (nuevo pago, monto) sí la cambia.
- Puntuación: financiero 0, integridad 10, funcional 40, frecuencia 80, UX 55

### Hoy «Lo próximo» muestra $0 (o solo lo que falta apartar) para un previsto ya apartado, y lo pone delante de un pago real de la semana
- Categoría: Integración entre módulos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/simple/Hoy.jsx:934-941 (`amount: plan.missing ?? plan.amount`), :427-434 (render «{money(amount)} · en N días · gasto planeado»); server/plansJournal.js:236-246 (`missing` = monto − apartado)
- Evidencia: `node /tmp/audit-integration2/scripts/t5.mjs` (copia literal de `nextThing`): previsto «Seguro carro» $480, vence 2-ene-2027, apartado $480 →
  `[{"name":"Seguro carro","amount":0,"date":"2027-01-02","days":3,"origen":"plan","status":"listo"}]`
  mientras `plans.dated` dice `amount:480, saved:480, missing:0, status:"listo"`.
- Actual vs esperado: la tarjeta dice «Seguro carro · $0 · en 3 días · gasto planeado»; con apartado parcial de $300 diría $180 aunque el cargo sea $480. Metas/Próximos muestran $480 «listo». Esperado: mostrar el monto del pago ($480) y, aparte, «apartado ✓» o «faltan $180 por apartar». Un previsto ya cubierto no debería ganarle el único hueco de la tarjeta a un mínimo de deuda que vence en la misma semana y aún no tiene dinero reservado (la lista se ordena solo por `days`).
- Causa raíz: se mezclan dos magnitudes («cuánto falta apartar» y «cuánto se paga») en un solo campo `amount`.
- Impacto: cifra engañosa en la pantalla principal; el usuario puede creer que ese pago ya no cuesta nada o pasar por alto el pago de deuda que venía después. Condiciones: cualquier previsto con algo apartado y vencimiento ≤ 7 días.
- Arreglo recomendado: `amount: plan.amount`, añadir `pendienteApartar: plan.missing` y mostrarlo en la línea; ordenar con desempate que priorice lo no cubierto (`status!=="listo"`), o saltar los `listo` si hay otra obligación en 7 días.
- Dependencias / riesgo / esfuerzo: S. Revisar pruebas de Hoy (verify-hoy*, verify-dia-a-dia-browser.mjs) que fijen el texto.
- Criterio de aceptación: con el caso de arriba la tarjeta muestra «$480 · en 3 días · apartado»; con un mínimo de deuda a 5 días sin cubrir, la tarjeta prioriza ese mínimo o muestra ambos.
- Puntuación: financiero 40, integridad 10, funcional 50, frecuencia 50, UX 60

### La ventana de «Próximos N días» (ajuste `windowDays`) recorta en silencio Hoy, el Calendario, la Liquidez de 14 días y «próximo pago» de Deudas
- Categoría: Integración entre módulos
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: server/finance.js:841,893,897 (`upcoming.rows` = ventana del ajuste; `horizonRows` = 30 días fijos); consumidores de `rows`: src/simple/simpleModel.js:221 (Hoy «Lo próximo» vía `upcomingBills(state,7)`), src/financialMap.js:123 (Calendario/Mapa financiero), src/liquidityTimeline.js:82 (avisos «vencimientos no proyectados» de la liquidez), src/DueCalendar.jsx:5, src/simple/AssistedPlanner.jsx:32, src/simple/Pasivos.jsx:291, src/pages/Deudas.jsx:179,244, src/master/PatrimonialOverview.jsx:15; señales usan `horizonRows` (src/simple/senales.js:179,343). El ajuste se cambia en src/pages/Proximos.jsx:65-69 (1–366 días).
- Evidencia: `node /tmp/audit-integration2/scripts/t6.mjs` (deuda Visa, mínimo $45, vence en 6 días):
  `windowDays=30 | upcoming.rows: Visa,2027-01-05,6 | horizonRows: Visa,6 | Hoy upcomingBills(7): Visa | señal semana: 1 pago en 7 días`
  `windowDays=5 | upcoming.rows:  | horizonRows: Visa,6 | Hoy upcomingBills(7): (vacío) | señal semana: 1 pago en 7 días`
  `windowDays=30 liquidez14 excluded: {… "due":1,"dueOut":45 …} | calendar due events: Visa@2027-01-05`
  `windowDays=5 liquidez14 excluded: {… "due":0,"dueOut":0 …} | calendar due events:`
- Actual vs esperado: con la ventana en 5 días, Hoy dice a la vez «1 pago en 7 días» (señal) y «Lo próximo: Nada en los próximos 7 días» (tarjeta); el Calendario no pinta el vencimiento del día 6; la Liquidez de 14 días deja de advertir que hay $45 de vencimientos sin proyectar (parece completa); Deudas pierde «próximo pago». Esperado: el ajuste solo cambia la lista de la pestaña Próximos; las demás vistas usan su propio horizonte (7, 14, mes del calendario) sobre una fuente común.
- Causa raíz: `upcoming.rows` sirve a la vez de «lista filtrada para Próximos» y de «fuente de vencimientos» para otras vistas; solo las señales migraron a `horizonRows`.
- Impacto: pagos que no aparecen en Hoy/Calendario y una liquidez que oculta salidas; con ventana < 14 días un usuario puede gastar dinero ya comprometido. Condiciones: el usuario baja la ventana de Próximos por debajo de 7/14/30 días (o la sube: entonces el calendario sí ve más allá, también inconsistente).
- Arreglo recomendado: exponer en compute() una lista de vencimientos con horizonte fijo amplio (p.ej. 45–60 días, o `max(windowDays, 45)`) y hacer que Hoy, Calendario, Liquidez, Deudas y Planificador filtren por su propio horizonte; dejar `rows` solo para Próximos.
- Dependencias / riesgo / esfuerzo: M (varios consumidores). Riesgo: rendimiento de `upcomingForWindow` con más días; tests golden de Próximos.
- Criterio de aceptación: con `windowDays=5` y un pago a 6 días, Hoy «Lo próximo», el Calendario y `buildLiquidityTimeline(s,14).excluded.due` siguen viéndolo; la pestaña Próximos sí se limita a 5 días.
- Puntuación: financiero 55, integridad 30, funcional 70, frecuencia 30, UX 60

### Con estrategia «Bola de nieve» guardada, la señal «Avance en la deuda» sigue diciendo «Foco <mayor APR>» (y se llama «Avalancha») mientras su fecha de salida es la de Bola de nieve
- Categoría: Integración entre módulos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/panoramaSignals.js:203-250 (`avalancheProgress` usa siempre `debts.highest`, label "Avalancha"; `meta` usa `state.dashboard.freeLabel`); server/finance.js:764 (`highest` = avalancheRank 1), :908-1164 (simulador con `settings.strategy`); src/simple/deudasEncabezado.js:41-75 (encabezado sí respeta la estrategia); ajuste guardado por Simulador/Deudas (`settings.strategy`).
- Evidencia: `node /tmp/audit-integration2/scripts/t7.mjs` — Tarjeta A $3000 APR 25%, Préstamo B $200 APR 10%, `strategy: "Bola de nieve"`, extra $100:
  `signal: Avalancha | Foco Tarjeta A · sin pago este mes | level caution`
  `Deudas header estrategia: Bola de nieve libre: May-2028`
  `state.debts.highest: {"name":"Tarjeta A",…} | smallest: {"name":"Préstamo B","balance":200}`
  `dashboard.freeLabel: May-2028 | simulator strategy: Bola de nieve`
- Actual vs esperado: Metas/centro de avisos dicen «Foco Tarjeta A» y «Estimado May-2028»; el plan que produce esa fecha ataca primero Préstamo B. Esperado: el foco de la señal sigue la estrategia guardada (Bola de nieve → menor saldo; Híbrida → la regla del simulador) o la señal dice explícitamente que es la vista Avalancha.
- Causa raíz: la señal se escribió para Avalancha y no lee `settings.strategy`; `debts.smallest` existe pero no se usa.
- Impacto: el usuario recibe dos consejos contradictorios sobre a qué deuda mandar el extra; con Bola de nieve el aviso «sin pago este mes» empuja a pagar la deuda que su plan deja para después. Condiciones: estrategia ≠ Avalancha (Ajustes de Simulador/Deudas).
- Arreglo recomendado: elegir el foco con `normalizeDebtStrategy(state.settings?.strategy)` (`smallest` para Bola de nieve; para Híbrida, el primer objetivo de `simulate`), y etiquetar con el nombre de la estrategia.
- Dependencias / riesgo / esfuerzo: S. Relacionado (no igual) con el hallazgo de ronda 1 «APR empatado» (findings-math-debt), que es otra causa de foco distinto.
- Criterio de aceptación: con el caso de arriba la señal dice «Foco Préstamo B» (o «Bola de nieve · foco Préstamo B»); con Avalancha no cambia.
- Puntuación: financiero 45, integridad 10, funcional 50, frecuencia 35, UX 50

### Borrar (en el navegador) una deuda/renglón/categoría/mes/pago suelto que ya no existe «funciona», dice «Se quitó…» y pisa el Deshacer del borrado real
- Categoría: Persistencia, sincronización y offline
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/clientEntityApi.js:110-114 (deleteDebt), :159-163 (deleteCategory), :216-220 (deleteBudget); src/clientStore.js:982-996 (deleteMonth), deletePayment; src/clientStore.js:469-481 (`mutateDestructive` solo revierte el registro de deshacer si `fn` lanza — su propio comentario dice «p. ej. un id que ya no existe»). Contraste: server/index.js:496-499, 547-550, 607-610, 636-639 responden 404; en el cliente deleteAccount/deleteTxn/deletePlan sí fallan.
- Evidencia: `node /tmp/audit-integration2/scripts/t8.mjs` (ids 999 inexistentes): `deleteDebt → OK (sin error) undo:{"label":"el pasivo"…}`, igual deleteCategory, deleteBudget, deleteMonth, deletePayment; `deleteAccount → error: No encontré esa cuenta`, `deleteTxn → error…`, `deletePlan → error…`.
  `node /tmp/audit-integration2/scripts/t9.mjs`: borrar «Visa» y repetir el mismo borrado →
  `2º borrado (no-op) → debts: 0 undo: {"label":"el pasivo",… "13:53:11.401Z"}` · `Deshacer → debts: 0 []` · `Deshacer otra vez → error: No hay nada que deshacer`
- Actual vs esperado: la segunda llamada no borra nada pero guarda una foto nueva (ya sin la deuda) como «deshacer»; al pulsar Deshacer no vuelve la deuda y el deshacer real se perdió. Esperado (como el servidor y como deleteTxn): «No encontré esa deuda», sin tocar el deshacer.
- Causa raíz: esos cinco `delete*` filtran sin comprobar que el id existía, así que `mutateDestructive` nunca hace rollback.
- Impacto: pérdida del único deshacer de un borrado destructivo (deuda con su configuración, mes con todos sus movimientos). Condiciones: vista desactualizada que vuelve a borrar algo ya borrado (otra pestaña, otro aparato tras sincronizar, reintento de la cola de guardado) — además divergencia de comportamiento con el servidor SQLite.
- Arreglo recomendado: en los cinco, `if (!model.X.some(r => r.id === Number(id))) fail("No encontré …")` antes de filtrar, igual que deleteAccount.
- Dependencias / riesgo / esfuerzo: S. Revisar verify-client.js / verify-api-guards.js (ya fijan el 404 del servidor; añadir el caso del cliente).
- Criterio de aceptación: `deleteDebt(999)` lanza «No encontré esa deuda» y `undo()` tras el doble borrado devuelve la deuda.
- Puntuación: financiero 20, integridad 55, funcional 40, frecuencia 20, UX 45

## Cobertura
- Leído (rangos): src/debtBalanceAnchor.js (completo); server/index.js 180-262 (renameUses), 382-500 (patchDebt/deleteDebt), 505-640 (categorías, presupuesto, meses), 680-740 (cuentas), 1054-1092 (createTxn); src/clientEntityApi.js 16-280; src/clientStore.js 112-131, 469-481, 886-912, 982-996, 1050-1110; src/clientModel.js 214-260; server/txnWriteRules.js; server/fieldParsers.js 100-140; server/topesSettings.js; server/retosSettings.js; src/simple/topes.js 55-277; src/simple/TopesWidget.jsx; src/simple/Organizar.jsx 403-505; src/simple/Retos.jsx (grep); src/noticeStore.js; src/noticeCenter.js; src/simple/DailyNoticeTray.jsx 1-120; src/routeAliases.js, src/hashRoute.js, src/navGroups.js, src/simple/routes.js, src/master/immersiveRoutes.js, src/commandItems.js 29-200, src/App.jsx 323-352 (pageFor); src/pages/Paycheck.jsx; src/PaycheckGap.jsx; src/simple/Cheque.jsx 1-80; src/paycheck.js 20-290; src/paycheckScenario.js 1-100; src/simple/Hoy.jsx (grep + 420-445, 930-941); src/simple/simpleModel.js (simpleSummary, categoryBars, upcomingBills); server/plansJournal.js 225-262; src/panoramaSignals.js 203-250; src/simple/deudasEncabezado.js; src/pages/Ajustes.jsx 1-60; src/simple/VidrioAjuste.jsx.
- Escenarios ejecutados (store real del navegador con polyfill de localStorage, scripts en /tmp/audit-integration2/scripts): t1 topes huérfanos; t2/t3 revisiones de avisos ante gasto nuevo y cruce de medianoche; t4 escaneo de 62 rutas literales del código contra simpleRoute/pageFor/alias (todas resuelven; sin pantallas huérfanas en src/pages); t5 «Lo próximo» de Hoy; t6 ventana de Próximos vs Hoy/Calendario/Liquidez; t7 señal Avalancha con Bola de nieve; t8/t9 borrados de ids inexistentes y deshacer; t10 héroe de Hoy vs Presupuesto (coinciden; el héroe incluye gasto sin renglón a propósito).
- Revisado sin hallazgo: ancla de saldo de deuda (las claves con creationId y huellas v2 hacen que el `maxId` sea de respaldo; el id reutilizado solo colisiona en SQLite con misma fecha+monto+deuda, ambigüedad aceptada y documentada); paridad servidor/cliente en patchDebt (incluido renombrar+saldo en el mismo PATCH), patchCategory, renameUses (topes/reglas/retos/recurrentes/planes), deleteAccount, createTxn (mismas reglas compartidas en txnWriteRules/fieldParsers); Retos tras borrar categoría (se conserva como «(guardada)»); escenario de Cheque compartido entre la vista clásica, la nueva y el centro de avisos (mismas claves PAYCHECK_KEYS); navegación/alias (sin bucles: los alias apuntan a rutas canónicas que no son alias).
- No verificado: paridad ejecutando el servidor SQLite real (no arranqué server/index.js; comparé por código); comportamiento en navegador real de la bandeja de avisos entre pestañas (`storage` event); Ajustes de apariencia/vidrio (solo presentación, no cambian cálculos); Hoy.jsx completo (1103 líneas, solo las partes de datos citadas); deleteMonth del servidor no marca `automaticPlanMonth` como el cliente, pero el servidor no crea meses automáticos, así que no tiene efecto visible.
