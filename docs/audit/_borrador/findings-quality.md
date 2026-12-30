# Hallazgos — worker «quality» (pruebas, manejo de errores, arquitectura/deuda, rendimiento estático)

Base: código = main a8a6fb8 (copia en /tmp/audit-quality/repo). Scripts de prueba en /tmp/audit-quality/scripts/.

### La suite verde fija el patrimonio neto equivocado: 257 aserciones de verify-finance-centavos codifican el doble conteo de pagos de deuda
- Categoría: Testing y manejo de errores
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: server/verify-finance-centavos.js:22 (`assert.equal(s.balance.netWorth,-990.8)`) y :30 (`assert.equal(out.balance.netWorth,-900)`, dentro del bucle de 256 casos); server/finance.js:1315-1319. Relacionado: findings-math-core «Pagar una deuda baja el patrimonio neto…» (no se re-reporta el bug, sí la prueba).
- Evidencia: `node /tmp/audit-quality/scripts/nw.mjs /tmp/audit-quality/repo` (mismo modelo que la línea 22) → `{cash: 9.21, debtCurrentBalance: 1000.01, balanceAfter: 999.21, paid: 0.8, balanceDebts: 1000.01, netWorth: -990.8}`. El efectivo ya bajó los $0.80 pagados, pero la deuda sigue en 1000.01; la prueba exige −990.8 (=9.21−1000.01). En el bucle: apertura = suma+100.01, se paga `sum`, saldo 100.01, deuda 1000.01 → la prueba exige −900 en vez de 100.01−(1000.01−sum).
- Actual vs esperado: la prueba pasa solo si el neto resta dos veces cada pago; esperado: −990.00 (o el neto con aviso de «saldo sin actualizar»), y en el bucle `100.01 − (1000.01 − sum)`.
- Causa raíz: la expectativa se escribió leyendo la salida del motor, no derivándola; nadie comparó `balance.debts` con `debts.rows[].balanceAfter`.
- Impacto: cualquier arreglo del P0 de math-core rompe 257 aserciones de `npm test`, y la suite empuja a «arreglar la prueba» volviendo al bug. Hoy la suite da confianza falsa sobre el número más visible (Patrimonio).
- Arreglo recomendado: cambiar las dos expectativas a valores derivados a mano (−990.0 y `(10001-(100001-sum))/100`), en el mismo PR que corrija `balance.debts`; añadir una aserción cruzada `balance.debts === Σ balanceAfter` cuando no hay ancla posterior.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): depende del arreglo de math-core; S.
- Criterio de aceptación + prueba que lo verificaría: con el modelo de nw.mjs, `netWorth === -990` y la suite verde; revertir el arreglo del motor debe poner la suite en rojo.
- Puntuación (0-100 each): financiero 70, integridad 40, funcional 50, frecuencia 90, UX 30

### 21 suites de navegador (cuota llena, varias pestañas, atomicidad de captura, accesibilidad…) nunca corren en CI, y la guardia de registro las da por «registradas»
- Categoría: Testing y manejo de errores
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: .github/scripts/patrimonial-release.sh:1-3,26 (cabecera «Local / manual release gate»; ningún workflow lo llama: `grep -rn patrimonial-release .github/workflows` → vacío); server/verify-suites-registradas.js:40-75 (cuenta como registrada cualquier suite nombrada en ese .sh o en package.json); package.json:26,29 (`test:import`, `test:client`).
- Evidencia: script en la línea 26 del .sh contra browser-verify.sh + workflows: no aparecen en ningún gate de CI `patrimonial-nav patrimonial-overview patrimonial-selector patrimony-quality simulator-quality search-keyboard paycheck-forward installment-draft inline-draft inline-retry focus-draft-race capture-atomicity auto-update-draft calendar-move xlsx storage-quota accessibility multitab weekly-workflow cross-product v3-scroll` (21 suites `verify-<x>-browser.mjs`). Además `server/verify-client.js` (golden $745 / Jul-2029) y `server/verify-import-client.js` solo están en scripts de package.json: no están en run-verify.js ni en CI (hoy pasan: `node server/verify-client.js` → exit 0).
- Actual vs esperado: la guardia nació para que «ninguna suite exista sin correr en algún sitio», pero acepta como sitio un script manual y package.json; esperado: «registrada» = la corre `npm test` o un workflow, y las manuales en EXCEPCIONES con motivo.
- Causa raíz: `textosRunner()` mezcla gates automáticos y manuales; `nombresDelBuclePatrimonial()` sintetiza los nombres del bucle manual a propósito.
- Impacto: regresiones en guardado con cuota llena, multi-pestaña, borradores en línea y la captura atómica (rutas de pérdida de datos) pasan CI en verde; nadie sabe si esas 21 suites siguen pasando hoy (no se pudieron correr aquí: no hay navegador).
- Arreglo recomendado: separar en la guardia «automático» (run-verify, workflows, browser-verify.sh) de «manual»; mover las suites de datos (storage-quota, multitab, capture-atomicity, inline-retry, focus-draft-race, cross-product) a browser-verify.sh (ya hay sharding por costo) y dejar las otras en EXCEPCIONES con su motivo; añadir verify-client.js y verify-import-client.js a run-verify.js.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S para la guardia y las 2 node; M para estabilizar las de navegador en CI.
- Criterio de aceptación + prueba que lo verificaría: verify-suites-registradas falla si una suite solo aparece en patrimonial-release.sh o package.json y no está en EXCEPCIONES; `npm test` incluye verify-client.js.
- Puntuación (0-100 each): financiero 30, integridad 60, funcional 50, frecuencia 40, UX 20

### Un fallo al guardar se pierde sin aviso si otra acción entra en la cola antes de que se muestre
- Categoría: Testing y manejo de errores
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/App.jsx:670-695 (`save`: el aviso se pinta en `setTimeout(...,0)` solo si `saveGeneration.current===generation`; la acción siguiente empieza con `setError("")`); src/saveQueue.js:7-13 (la siguiente acción arranca en una microtarea, antes del setTimeout). Llamadores que dependen solo de ese aviso: src/simple/DeudasEncabezado.jsx:131-141,220,241,266 (`cambiar(...).catch(()=>{})`), src/simple/TxnEdit.jsx:215,242,261, src/simple/MesPlan.jsx:204, src/simple/Futuro.jsx:220, src/Review.jsx:192, src/CycleLog.jsx:24.
- Evidencia: copia fiel de `save()` sobre el `createSaveQueue` real (`node /tmp/audit-quality/scripts/save-gen.mjs /tmp/audit-quality/repo`): primera acción rechaza con «El almacenamiento del navegador está lleno…», segunda acción encolada resuelve → `errores mostrados: []`; control con una sola acción → `["solo"]`.
- Actual vs esperado: el usuario toca «Avalancha» (falla) y enseguida «+$50» (se guarda): no ve nada y cree que ambas quedaron; esperado: el error de la primera queda visible (o se muestra una lista breve de lo que no se guardó).
- Causa raíz: la regla «solo el último guardado pinta su error» se aplica también a errores, no solo al mensaje de éxito; el retraso de un tick para dejar actuar a los editores en línea abre la ventana.
- Impacto: un cambio de dinero (estrategia, pago extra, fecha, borrado) no guardado sin ningún aviso; condición: dos acciones seguidas (doble toque, cambiar dos selectores, o una acción interna como `clearUndo` encolada justo después).
- Arreglo recomendado: no descartar errores por generación; acumular el último error no-inline y solo limpiar `error` cuando la acción que lo causó (o una que la reintente) termina bien; o mostrar el error sin setTimeout cuando `isInlineError` ya es conocible.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): toca el aviso global; revisar verify-errores-visibles.js y las suites inline-*; S.
- Criterio de aceptación + prueba que lo verificaría: prueba unitaria con save-gen.mjs que exige ver el error de la primera acción cuando la segunda tiene éxito; suite de navegador: dos `patchSettings` seguidos con el primero forzado a fallar muestran el aviso.
- Puntuación (0-100 each): financiero 40, integridad 50, funcional 50, frecuencia 25, UX 60

### Un solo ErrorBoundary para toda la app: si falla un widget de Hoy (pantalla de inicio), en el iPhone instalado no hay salida a otra pestaña ni a descargar el respaldo
- Categoría: Testing y manejo de errores
- Severidad propuesta: P2
- Estado: Sospecha (por código; falta un dato real que haga fallar un widget)
- Dónde: src/main.jsx:46-48 (único borde, alrededor de `<App/>`); src/ErrorBoundary.jsx:30,55-68 (se limpia solo con `hashchange`; botones «Volver a intentar», «Ir a Hoy» = `location.hash="#/hoy"`, «Recargar»); único otro borde: src/TrazaHoja.jsx:34-38.
- Evidencia: `grep -rn "getDerivedStateFromError" src` → solo ErrorBoundary.jsx y TrazaHoja.jsx. La barra de pestañas, el aviso de sincronización y Ajustes (descargar JSON) viven dentro de `<App/>`, así que el borde los reemplaza todos por la pantalla de error. Si la ruta que falla es #/hoy: «Ir a Hoy» no cambia el hash (no hay hashchange) y `reset()` vuelve a pintar Hoy → mismo error; «Recargar» abre otra vez Hoy. En la app instalada (standalone) no hay barra de direcciones para escribir otro #/.
- Actual vs esperado: un widget roto (p. ej. un dato importado raro en una tarjeta de Hoy) deja toda la app inservible hasta que salga un arreglo; esperado: el fallo se contiene en la tarjeta/pantalla y la navegación, el aviso de sync y «Descargar respaldo» siguen disponibles.
- Causa raíz: granularidad del borde; la pantalla de error no ofrece rutas alternativas (Ajustes / Tus datos) ni exportar.
- Impacto: pérdida de acceso a todas las funciones (incluido el respaldo) mientras persista el dato que dispara el fallo; no pierde datos guardados. Condición: excepción de render en Hoy o en el shell.
- Arreglo recomendado: un borde por pantalla dentro del shell (las pestañas quedan fuera) y otro por tarjeta en Hoy; en la pantalla de error añadir «Ir a Ajustes» y «Descargar respaldo JSON» (clientApi.exportModel no depende del render).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S–M; la prueba de navegador del borde (PROBAR_ERROR_EVENT) ya existe y se puede extender.
- Criterio de aceptación + prueba que lo verificaría: disparar PROBAR_ERROR_EVENT estando en #/hoy deja visible la barra de pestañas y un botón que descarga el JSON; desde ahí se abre #/ajustes.
- Puntuación (0-100 each): financiero 10, integridad 20, funcional 60, frecuencia 15, UX 60

### Mensajes de la nube en inglés crudo: 7 errores del RPC y los fallos de red al restaurar llegan tal cual a la tarjeta de sincronización
- Categoría: Testing y manejo de errores
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/sync/cloud.js:534-549 (`syncErrorMessage`, cae en `return text`); usos sin `isNetworkFailure`: :386 (salir), :931 (entrar), :1011 (restaurar versión). Excepciones del servidor: supabase/migrations/* (`raise exception 'Invalid or duplicate record id: %'`, `'Revision must advance by exactly one'`, `'Panel owner mismatch'`, `'Invalid panel collection: %'`, `'Invalid panel model root'`, `'Invalid expected revision'`, `'Initial revision must be 1'`).
- Evidencia: `node /tmp/audit-quality/scripts/syncmsg.mjs /tmp/audit-quality/repo` (importa el syncErrorMessage real): `"Failed to fetch" -> "Failed to fetch"`, `"Load failed" -> "Load failed"`, `"Invalid or duplicate record id: 42" -> igual`, `"Revision must advance by exactly one" -> igual`, `"canceling statement due to statement timeout" -> igual`, `"Panel owner mismatch" -> igual`.
- Actual vs esperado: la persona ve texto técnico en inglés sin qué hacer; esperado: frase en español con acción (p. ej. «Hay dos registros con el mismo número; abre Tus datos › Revisar» / «Sin conexión; vuelve a intentar al tener internet»). El caso del 4 MB ya lo reportó findings-backend; esto cubre los demás.
- Causa raíz: lista de traducciones incompleta y sin prueba que recorra las `raise exception` de las migraciones; restaurar no pasa por `isNetworkFailure`.
- Impacto: UX y diagnóstico (el mensaje de id duplicado es justo el que verá quien sufra el bug de duplicados de findings-sync). No toca dinero.
- Arreglo recomendado: mapear cada `raise exception` conocido (por prefijo) y los TypeError de red en `syncErrorMessage`; prueba que extraiga los literales de supabase/migrations y exija una traducción para cada uno.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: syncmsg.mjs no devuelve ningún texto igual a su entrada para esos 7 casos.
- Puntuación (0-100 each): financiero 0, integridad 10, funcional 20, frecuencia 15, UX 45

### Cada guardado relee, re-serializa y recalcula el hogar entero: el costo crece lineal con el historial y los techos de rendimiento solo miden un hogar de 360 movimientos
- Categoría: Rendimiento
- Severidad propuesta: P2
- Estado: Optimización (medido en Node; falta medir en un iPhone)
- Dónde: src/clientStore.js:450-461 (`mutate`: `loadModel()` = getItem+JSON.parse+migrate, `persist()` = JSON.stringify+setItem+getItem de confirmación (src/storageSafety.js:58-95), `undoExpectedRaw = JSON.stringify(model)` otra vez, `statePayload()` → `compute()` completo); src/sync/cloud.js:812-816 (`onLocalWrite` → `readMeta()` hace JSON.parse de `META_KEY`, que guarda una copia completa `base` del hogar); src/noticeCenter.js:122 (`buildFinancialNoticeSnapshot(state)` en cada estado nuevo); techos: server/verify-perf-browser.mjs:63 y server/verify-fluidez-browser.mjs:16 (`ROWS = 360`, en un solo mes). Inputs que guardan en cada `onChange`: src/simple/Futuro.jsx:218,220, src/simple/TxnEdit.jsx:215, src/simple/MesPlan.jsx:204.
- Evidencia: `node /tmp/audit-quality/scripts/bench-mutate.mjs /tmp/audit-quality/repo <N>` (localStorage simulado, fixture real `finance-volume-fixture.mjs`, mide una llamada real a `clientApi.createTxn`):
  - N=360 → 12 ms, 0.23 MB serializados
  - N=2 000 → 53 ms, 1.04 MB serializados + 1.55 MB parseados
  - N=5 000 → 60–102 ms, 2 `JSON.stringify` (2.51 MB) + 3 `JSON.parse` (3.76 MB) + 2.51 MB escritos; `state()` solo: 55 ms; `compute()` solo: 74 ms; modelo 1.25 MB
  - N=15 000 → 181–240 ms, 11.2 MB serializados; `compute()` 200 ms; modelo 3.72 MB
  Encima, por estado nuevo: avisos financieros 49 ms y `noticeRevision` 88 ms a 6 000 movimientos (`node /tmp/audit-quality/scripts/bench-stats.mjs …`, todas las funciones de src/*.js y src/simple/*.js crecen ~lineal: razón ≤4.3× para 4× datos; no se encontró O(n²)). Sin cuello cuadrático: el costo es el trabajo «todo el hogar por cada toque».
- Actual vs esperado: el propio verify-perf-browser documenta ~80 ms por guardado con 360 filas y ~1.0 s a CPU 1/8; con 5 000 movimientos (≈1,5 años a 10 por día) el trabajo de JS por guardado es ~6–8× mayor (≈0.5–0.8 s estimado en un teléfono de gama media), y ninguna prueba lo vigila; esperado: techo medido con un hogar de 1–2 años y guardado que no repita parse/stringify.
- Causa raíz: el almacén no conserva el modelo en memoria entre acciones (relee y parsea cada vez), confirma la escritura releyendo, serializa dos veces y la nube vuelve a parsear su copia base en cada escritura.
- Impacto: tirones crecientes al guardar (y en campos de fecha/hora que guardan en cada cambio, varias veces por edición) a medida que crece el historial; batería. No hay error de dinero.
- Arreglo recomendado: (1) caché en memoria del modelo con el texto guardado (`lastRaw`) y releer solo si `storage` event o `getItem !== lastRaw` (comparación por longitud+hash barato); (2) reutilizar el texto de `persist` para `undoExpectedRaw`; (3) guardar `dirty` de la nube en una clave pequeña aparte de `base`; (4) fecha/hora: guardar en `blur`/`change` confirmado, no en cada `onChange`; (5) subir `ROWS` del presupuesto de rendimiento a un hogar de 12 meses × 400.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): (1) toca la detección de cambios de otra pestaña (verify-multitab*, que hoy no corre en CI — ver hallazgo anterior); M.
- Criterio de aceptación + prueba que lo verificaría: bench-mutate.mjs a N=5 000 hace ≤1 stringify y ≤1 parse por acción; nueva variante de verify-perf-browser con 5 000 movimientos y techo fijo.
- Puntuación (0-100 each): financiero 0, integridad 10, funcional 30, frecuencia 60, UX 50

### TECH_DEBT/ARCHITECTURE/DATABASE/TESTING dicen cosas que ya no son ciertas (TD11 «sin linter ni tipos», tamaños de archivo, nº de migraciones y de suites)
- Categoría: Arquitectura y deuda técnica
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: TECH_DEBT.md TD8 (index.js 1241 / finance.js 1422 / clientStore.js 1443), TD10 (styles.css 3907, simple.css 2246), TD11 («Sin linter, formateador ni tipos»); ARCHITECTURE.md:54-60 (tabla «Líneas (25 dic)»); DATABASE.md:3 («13 migraciones»); TESTING.md:12 («154 suites»); AUDITORIA.md:109 («no hay linter»).
- Evidencia: `wc -l` → server/index.js 1607, src/clientStore.js 1468, server/finance.js 1329, src/styles.css 4008, src/simple/simple.css 2778; `ls supabase/migrations | wc -l` → 17; run-verify.js lista 209 suites; ESLint (eslint.config.js) y TypeScript (tsconfig.check.json) corren desde server/calidad.js y TESTING.md:13 ya lo describe, pero TD11 sigue «abierta» con prioridad media.
- Actual vs esperado: los documentos base que AGENTS.md manda leer antes de tocar código dan cifras viejas y una deuda ya pagada; esperado: TD11 movida a «arreglado» (o reescrita como «linter sin reglas de tipos estrictas», ver hallazgo siguiente), tablas con la fecha y cifras de hoy. ARCHITECTURE.md §5 subestima index.js en ~300 líneas: el archivo más grande del repo crece y la doc dice lo contrario.
- Causa raíz: cifras escritas a mano en cada doc, sin prueba que las compare (sí existe esa práctica para otras cosas, p. ej. verify-suites-registradas).
- Impacto: agentes y la persona priorizan deuda con datos falsos; bajo.
- Arreglo recomendado: actualizar las cifras y TD11; o sustituir números por «ver `wc -l`»; opcional: una prueba que compare «N migraciones» de DATABASE.md con `supabase/migrations`.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S, solo docs.
- Criterio de aceptación + prueba que lo verificaría: los números de los cuatro documentos coinciden con `wc -l` / `ls` del commit en que se editan.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 10, frecuencia 30, UX 5

### El chequeo de tipos no mira la UI ni los nulos: 139 archivos .jsx y todo .mjs quedan fuera, sin strictNullChecks, y la línea base son 148 errores de tipos y 84 de lint
- Categoría: Arquitectura y deuda técnica
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: tsconfig.check.json:12-13 (`"include": ["src/**/*.js", "server/*.js"]`, sin `strict`/`strictNullChecks`); server/calidad.js:30-41,60-72 (cuenta solo `severity===2` y compara por par archivo|regla).
- Evidencia: `find src -name "*.jsx" | wc -l` → 139 (App.jsx 1009 líneas, Hoy.jsx 1103, Organizar.jsx 864… ninguno se tipa). `tsc -p tsconfig.check.json` en la copia → 148 errores: TS2339 73, TS2353 15, TS2345 15, TS2554 11, TS2322 8, TS2362/2363 13, TS2538 5, otros 8; casi todos JSDoc desalineado (p. ej. `fail` tipado como `(m:string)=>never` en src/clientStore.js:122,904,909,1105) o tuplas inferidas como arrays (src/sync/merge.js:457-475, falso positivo comprobado). ESLint → 84 errores: no-unused-vars 41, no-useless-assignment 19, no-empty 12 (todos en bucles de arranque de servidor de pruebas), react-hooks/exhaustive-deps 6 (src/App.jsx:289,400; src/noticeCenter.js:127,137; src/pages/Equity.jsx:59; src/Review.jsx:38), preserve-caught-error 3, otros 3. La categoría «posible acceso a undefined en código de dinero» no puede aparecer: sin strictNullChecks tsc no la busca.
- Actual vs esperado: «nivel 5» promete atrapar errores de tipo como «el monto en texto que se concatenaba» (TD11), pero los componentes que arman los montos para guardar (TxnEdit.jsx, GastoRapido.jsx, MesPlan.jsx) no se revisan; y como la comparación es por cuenta archivo|regla, un PR que quita un error y mete otro de la misma regla en el mismo archivo pasa.
- Causa raíz: alcance del tsconfig y modo no estricto elegidos para tener línea base pequeña.
- Impacto: deuda/prevención, no un fallo visible hoy.
- Arreglo recomendado: añadir `src/**/*.jsx` (con `"jsx":"react-jsx"`) y `server/*.mjs` al include; activar `strictNullChecks` primero solo en server/finance*.js, src/clientStore.js y src/sync/ vía `// @ts-check` + `@ts-expect-error` en la base; arreglar los 11 TS2554 (JSDoc de funciones que sí reciben argumento) para bajar ruido; comparar por mensaje+línea normalizada, no solo por cuenta.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M (sube la línea base; calidad.js ya tolera lo viejo).
- Criterio de aceptación + prueba que lo verificaría: `npm run typecheck` reporta archivos .jsx; un `txn.amount.toFixed()` sobre `amount` posiblemente null en finance.js aparece como error nuevo.
- Puntuación (0-100 each): financiero 15, integridad 10, funcional 10, frecuencia 20, UX 0

### Prueba que no puede fallar: «client requires replace» lanza y atrapa su propio error sin llamar al almacén
- Categoría: Testing y manejo de errores
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: server/verify-import-client.js:124-131 (marcado por ESLint `no-constant-condition` en :127).
- Evidencia:
  ```js
  try { // Mimic clientApi.importModel without replace
    if (!false) throw new Error("Marca «Reemplazar todo» para restaurar el JSON");
  } catch (error) { blocked = error.message.includes("Reemplazar"); }
  check("client requires replace", blocked, true);
  ```
  Borrar la guardia real (src/clientStore.js:685 `if (!replace) fail(...)`) deja esta prueba en verde. La regla sí está cubierta por otra suite (server/verify-import-atomicity.js:65 «no replacement consent»), así que hoy no hay hueco real, pero el «ok client requires replace» es falso. Además la suite solo corre desde package.json (ver hallazgo de suites sin CI). Nota menor: `makeCheck` (server/verify-check.js:8-11, usado por los 136 checks de server/verify.js) acepta diferencias <1e-6, o sea `0.1+0.7` pasa como `0.8`: esas suites no pueden atrapar regresiones del tipo B9/TD20 (sumas no exactas en centavos) que otras suites sí exigen exactas.
- Actual vs esperado: la prueba debería llamar `clientApi.importModel(model)` sin `replace` y esperar el rechazo.
- Causa raíz: se copió el comportamiento en vez de invocarlo.
- Impacto: confianza falsa; bajo.
- Arreglo recomendado: reemplazar el bloque por `assert.throws(() => clientApi.importModel(model), /Reemplazar todo/)` con localStorage simulado (como verify-import-atomicity.js); para montos, usar comparación en centavos (`Math.round(x*100)`) o tolerancia 0 cuando el valor esperado ya está en centavos.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: quitar temporalmente la línea 685 de clientStore.js pone verify-import-client.js en rojo.
- Puntuación (0-100 each): financiero 5, integridad 15, funcional 10, frecuencia 10, UX 0

### Código muerto con pruebas propias: src/strategicScenarios.js (101 líneas) y otras exportaciones sin ningún uso en la app
- Categoría: Arquitectura y deuda técnica
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/strategicScenarios.js (solo lo importa server/verify-strategic-scenarios.js); src/sync/backend.js:95 `listPanelRecords`; src/format.js `hoy`; src/herramientas/catalogo.js `plano`; src/simple/controlDiario.js:21 `PREFS_CONTROL_DEFECTO` (solo uso interno, no hace falta exportarlo).
- Evidencia: grafo de imports estáticos y dinámicos de src/, server/, supabase/, scriptable/ (`node /tmp/audit-quality/scripts/graph.mjs /tmp/audit-quality/repo unused`) + `grep -rn` de cada nombre fuera de server/verify-*: sin usuarios de producción. Sin ciclos de imports (`… cycles` → ninguno). La regla de ARCHITECTURE.md:41 se cumple: financePrimitives/financeBalances/financeSimulator no alcanzan server/finance.js ni de forma transitiva (financeBalances sí depende de 3 módulos de src/: propFirmsStats, transferEvidence, financialMap). src/simuladorEscenarios.js y src/simuladorScenarios.js NO son duplicados divergentes: el primero importa `parseExtra`/`simulationDataQuality` del segundo y ambos usan el mismo `simulate` de finance.js.
- Actual vs esperado: módulos que la suite mantiene verdes (verify-strategic-scenarios.js corre en cada `npm test`) pero ninguna pantalla usa: costo de mantenimiento sin valor; esperado: borrarlos o conectarlos.
- Causa raíz: funciones preparadas para pantallas que no llegaron (o reemplazadas por cashForecast/analyzeStrategicRecovery, que sí se usa vía src/cashForecast.js:365).
- Impacto: bajo; confusión para agentes (dos «escenarios» más en el repo).
- Arreglo recomendado: decidir con Axcel si «comparar variantes de recuperación» se va a usar; si no, quitar strategicScenarios.js y su suite, y las 3 exportaciones sueltas.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: graph.mjs unused no lista exportaciones de producción sin usuario.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 5, frecuencia 5, UX 0

### (prior TD8, sigue vigente) Los dos almacenes ya divergen: el servidor local crea movimientos, cuentas, deudas y transferencias sin `creationId`; la paridad solo se prueba en una suite opt-in
- Categoría: Arquitectura y deuda técnica
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: server/index.js:1054-1090 (`POST /api/txns`, INSERT sin `creation_id`; solo goals :855-898, planes :1235 y la importación de banco :1220 lo ponen); src/clientStore.js:1068-1101 (`createTxn` con `creationId: newCreationId()`, 19 sitios en clientStore/clientEntityApi); suite de paridad server/verify-http-year-parity.js en EXCEPCIONES («QA opt-in», server/verify-suites-registradas.js:30) y su `view()` no compara identidades.
- Evidencia: `node /tmp/audit-quality/scripts/creation.mjs /tmp/audit-quality/repo` (servidor real sobre SQLite temporal + clientApi real, mismo body) → `server POST 200`, `server txn creationId: undefined`, `client txn creationId: 0dee9c3d…`. La paridad opt-in sí pasa hoy (`QA_HTTP_PARITY_PORT=8811 node server/verify-http-year-parity.js` → «PASS … 437 paired actions»), pero solo compara saldos/ledger/deudas.
- Actual vs esperado: el comentario de clientStore.js:1076-1077 explica que el id numérico no basta para identificar una operación entre aparatos; un hogar que nació en la versión local y luego se importa en Pages llega con todos sus movimientos «legacy», sin la protección de duplicados por identidad de operación (src/transferEvidence.js `duplicateCreationIdentity`, unión de sync). Esperado: ambos almacenes asignan la misma identidad o la regla vive en un solo módulo.
- Causa raíz: TD8 — reglas de escritura repetidas a mano en server/index.js (1607 líneas) y src/clientStore.js (1468).
- Impacto: bajo hoy (la versión local se usa poco); crece con cada regla nueva que se escriba solo en un lado.
- Arreglo recomendado: extraer la construcción de filas nuevas (`buildNewTxn`, cuentas, transferencias) a un módulo puro compartido (como ya se hizo con newTxnPlacement / txnWriteRules) que incluya `creationId`; mover verify-http-year-parity a `npm test` con QA_HTTP_YEARS=1 (tarda segundos) y comparar también `creationId != null`.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M.
- Criterio de aceptación + prueba que lo verificaría: creation.mjs imprime un creationId de 32 hex también para el servidor; la paridad corre en CI.
- Puntuación (0-100 each): financiero 5, integridad 30, funcional 10, frecuencia 10, UX 0

## Cobertura
- Leído (rangos): server/run-verify.js (todo), server/verify-suites-registradas.js 1-80, server/verify-finance-centavos.js 1-80, server/verify-check.js, server/verify-import-client.js 118-135, server/verify-import-atomicity.js 55-80, server/verify-finance-volume-stress.js, server/finance-volume-fixture.mjs, server/verify-perf-browser.mjs 1-60, server/verify-perf-model.mjs 1-30, server/verify-patrimonio-hoy.js 20-60, server/verify-http-year-parity.js 1-30, server/verify-notice-adversarial.mjs 1-31, server/calidad.js (todo), tsconfig.check.json, eslint.config.js, .github/scripts/browser-verify.sh 1-60, patrimonial-release.sh 1-26, server/finance.js 980-1000 y 1295-1329, src/clientStore.js 196-330, 400-470, 678-690, 1068-1190, src/storageSafety.js 40-175, src/saveQueue.js, src/App.jsx 640-705, src/ErrorBoundary.jsx, src/main.jsx 30-48, src/noticeCenter.js 110-140, src/patrimonioMensual.js 30-110, src/deudasStats.js 230-250, src/sync/cloud.js 140-160, 360-390, 525-575, 700-722, 812-842, 922-1012, src/sync/merge.js 440-480, server/index.js 1054-1100, cabeceras de src/strategicScenarios.js, src/simuladorEscenarios.js, src/simuladorScenarios.js; TECH_DEBT.md, ARCHITECTURE.md 41-73, DATABASE.md, TESTING.md (grep).
- Corrido: `eslint . -f json` (84 errores, 0 warnings) y `tsc -p tsconfig.check.json` (148 errores) en la copia; grafo de imports (sin ciclos; regla de ARCHITECTURE.md:41 verificada); `verify-finance-volume-stress.js` (14 400 filas → compute 155 ms); bench-mutate.mjs a 360/2 000/5 000/10 000/15 000; bench-stats.mjs sobre todas las funciones exportadas de src/*.js y src/simple/*.js a 1 500 vs 6 000 movimientos (sin O(n²); la mayor: buscador.buildDataIndex 130 ms); save-gen.mjs; syncmsg.mjs; nw.mjs; creation.mjs (servidor real en SQLite temporal); verify-client.js, verify-import-client.js y verify-http-year-parity.js (pasan). No corrí `npm test` completo (la base dice 210 suites verdes; run-verify.js lista 209).
- Verificado sin hallazgo: no hay aserciones de un valor contra sí mismo ni `assert.ok(true)`; los `catch {}` vacíos de las suites son bucles de arranque seguidos de `assert.ok(listo)` (excepto server/verify-http-finance-safety.js:37, que no afirma que el servidor arrancó: fallará con ECONNREFUSED sin contexto en una máquina lenta — menor); el `if(x)` de verify-notice-adversarial:31 sí se ejecuta (makeNotice devuelve aviso para las 5 entradas); los mensajes de `fail()`/Error de src y server compartido están en español; los `.catch(()=>{})` de `save(...)` en componentes no ocultan el error porque App.save ya lo pinta (salvo el caso de la cola reportado); `persist()`/`cerrarMeses` tragan solo fallos de copias/cierres, documentado; JSON.stringify del modelo no ocurre por tecla en Gasto rápido/monto (solo al guardar), sí en inputs de fecha/hora que guardan en `onChange`.
- No verificado: las 21 suites de navegador manuales ni ninguna de navegador (no hay Chromium en este entorno y no se instaló Playwright); tiempos en un teléfono real (los números son Node en servidor); si las fechas intermedias al teclear un `<input type=date>` llegan a guardarse (requiere navegador); un dato real que haga fallar un widget de Hoy para disparar el ErrorBoundary.
