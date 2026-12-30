# Hallazgos — worker «ui» (UI/UX, móvil, accesibilidad, rendimiento)

Commit auditado: a8a6fb86b0ffdd4f01b08573503414f7c6066248 (copia en /tmp/audit-ui/repo).
NOTA: Chromium no pudo instalarse (descarga bloqueada por el entorno: PLAYWRIGHT_DOWNLOAD_HOST=127.0.0.1:1, /opt/pw-browsers vacío) → revisión ESTÁTICA + build real. Ver Cobertura.

### Centro de avisos muestra la hora de regreso de un aviso oculto en formato 24 h
- Categoría: UI/UX y calidad visual
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/pages/CentroAvisos.jsx:30-35 (untilLabel), usado en :54 («Oculto · Hasta …») y :128 («Próximo regreso»); página Avisos (/avisos, /herramientas/avisos)
- Evidencia: `return \`Hasta ${new Intl.DateTimeFormat("es",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(until)}\`` sin `hour12:true` ni `amPm()`. `node -e 'console.log(new Intl.DateTimeFormat("es",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(2026,11,30,21,5)))'` → `30 dic, 21:05`
- Actual vs esperado: «Hasta 30 dic, 21:05» vs «Hasta 30 dic, 9:05 PM» (regla del proyecto: horas en AM/PM; el resto del código usa `hour12:true` + `amPm()` de src/format.js:64, p. ej. src/sync/CloudVersions.jsx:9, src/UpdateCheck.jsx:33).
- Causa raíz: formateador local sin la opción de 12 h ni el helper `amPm`.
- Impacto: inconsistencia visible; la misma app muestra 9:05 PM en el reloj y 21:05 aquí. Condiciones: cualquier aviso ocultado «por un tiempo».
- Arreglo recomendado: `amPm(new Intl.DateTimeFormat("es",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).format(until))`. Revisar también src/SinglePart.jsx:61, que muestra la hora en UTC («… UTC») en vez de hora local.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): ninguno / bajo / S
- Criterio de aceptación + prueba que lo verificaría: prueba unitaria de untilLabel con hiddenUntil 21:05 local → contiene «9:05 PM» y no «21:».
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 10, frecuencia 25, UX 35

### El arranque carga 1.59 MB de JS (507 KB gzip) y 461 KB de CSS en un solo bloque, incluidas pantallas raras del diseño nuevo
- Categoría: Rendimiento
- Severidad propuesta: P2
- Estado: Optimización
- Dónde: src/simple/SimpleApp.jsx:1-54 (importa de forma estática Herramientas, Reglas, PresupuestoCompleto, Patrones, Retos, Rutina, CierresPatrimonio, FlujoDinero, Organizar, PagosFijos, TabOrderEditor, Relieve, VidrioAjuste…), src/App.jsx:1 y :71 (Immersive/Master y SimpleApp estáticos), src/main.jsx:9-19 (13 hojas CSS globales)
- Evidencia: `npm run build:pages` (copia) → `dist/assets/index-BRMo3O2W.js 1,593.75 kB │ gzip: 507.30 kB`, `dist/assets/index-CPWyfaS5.css 461.27 kB │ gzip: 80.75 kB`, y la advertencia de Vite «Some chunks are larger than 500 kB». Las páginas clásicas sí son `lazy()` (App.jsx:46-66) y supabase/exceljs ya van aparte (`dist-*.js` 234 kB, `export-*.js` 944 kB), así que todo el bloque de 1.59 MB es código propio + React.
- Actual vs esperado: cada apertura en frío del iPhone parsea/compila ~1.6 MB de JS aunque se abra solo «Hoy»; esperado: Hoy/Plan/GastoRapido en el bloque inicial y las sub-pantallas poco usadas (Herramientas, Reglas, Presupuesto completo, Patrones, Retos, Rutina, Cierres de patrimonio, Flujo, Organizar, Immersive) con `lazy()` como ya se hace con las clásicas.
- Causa raíz: importaciones estáticas en SimpleApp/App; CSS de todas las pantallas importado globalmente en main.jsx/SimpleApp.
- Impacto: tiempo de arranque y batería en el teléfono (el service worker cachea la descarga, pero no el parseo/compilación). Condiciones: cada apertura en frío / tras cada actualización.
- Arreglo recomendado: `lazy()` + `Suspense` (ya existe LoadingSkeleton) para las sub-rutas del diseño nuevo que no son Hoy; mover el CSS de cada pantalla a su componente lazy. No cambia funciones ni pestañas.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-perf-browser.mjs y las pruebas offline (precarga SW) deben seguir en verde / medio (flash de skeleton) / M
- Criterio de aceptación + prueba que lo verificaría: `index-*.js` < 900 kB minificado en build:pages; verify-perf-browser y verify-sync-offline en verde.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 10, frecuencia 90, UX 40

### Tres campos de dinero abren el teclado equivocado en el iPhone (sin inputMode="decimal")
- Categoría: Responsive y móvil
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/Weekly.jsx:26 («Precio USD» de «Simular una compra», que se muestra en el diseño nuevo: src/simple/Cheque.jsx:247 y en Immersive); src/pages/Paycheck.jsx:55 (Plan semanal clásico: saldo, cheque, gastos…); src/SinglePart.jsx:77 («Saldo asignado ($)», usado en Próximos y DueCalendar)
- Evidencia: script /tmp/audit-ui/scripts/inputs.mjs (lista `<input>` con contexto de dinero sin `inputMode`) → `Weekly.jsx:26 type="number" min=".01" step=".01"`, `pages/Paycheck.jsx:55 type={…"number"} step="0.01"`, `SinglePart.jsx:77 type="number" step="0.01"`. El mismo formulario en el diseño nuevo sí lo tiene: src/simple/Cheque.jsx:176-177 `type="number" inputMode="decimal"`. Los otros 44 campos de dinero del repo ya usan `inputMode`.
- Actual vs esperado: en iOS `type="number"` sin `inputmode` abre el teclado completo en modo números/símbolos (sin tecla decimal grande); esperado: teclado decimal como en el resto de la app.
- Causa raíz: campos escritos antes de la regla de inputMode; no hay un componente único de campo monetario.
- Impacto: fricción al escribir montos en el teléfono; inconsistencia entre Cheque (nuevo) y su propio simulador de compra en la misma pantalla. Condiciones: iPhone/Android.
- Arreglo recomendado: añadir `inputMode="decimal"` a los tres; opcional: prueba estática que falle si un `<input type="number">` con step 0.01 no lleva inputMode.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): ninguno / nulo / S
- Criterio de aceptación + prueba que lo verificaría: re-ejecutar inputs.mjs → 0 campos de dinero sin inputMode.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 10, frecuencia 40, UX 35

### «Registrar varios gastos» declara role="table"/"row" pero las filas contienen campos sueltos (sin role="cell")
- Categoría: UI/UX y calidad visual
- Severidad propuesta: P3
- Estado: Confirmado (por marcado + especificación ARIA; sin ejecutar axe por falta de navegador)
- Dónde: src/simple/Organizar.jsx:244-279 (componente Varios, ruta /plan y /plan/movimientos del diseño nuevo)
- Evidencia: `<div className="s-table" role="table" …><div className="s-tr" role="row" key={row.key}><input …/><input …/><select …/><input type="date" …/><select …/><button …>×</button></div>`. Script /tmp/audit-ui/scripts/rows.mjs → `simple/Organizar.jsx:254 -> input,input,select,input`. ARIA 1.2: `row` debe contener `cell | gridcell | columnheader | rowheader`; axe lo reporta como `aria-required-children` (crítico). Compárese con src/simple/MesPlan.jsx:728-749, que sí marca cada hijo con `role="cell"`. La prueba server/verify-accessibility-browser.mjs:35 no visita /plan ni /plan/movimientos y no revisa roles requeridos.
- Actual vs esperado: lector de pantalla (VoiceOver) anuncia una tabla con filas «vacías» / estructura rota; esperado: o bien una tabla válida (cada control dentro de `<div role="cell">`) o quitar role=table/row y usar una lista/fieldset por fila (las etiquetas `aria-label="Monto, fila N"` ya bastan).
- Causa raíz: se añadieron roles de tabla a una rejilla CSS de formularios sin envolver las celdas.
- Impacto: accesibilidad con VoiceOver en el flujo de captura en lote; sin efecto en datos. Condiciones: siempre que se abra el formulario.
- Arreglo recomendado: envolver cada control en `<span role="cell">` (ajustando los selectores `.s-tr > :nth-child(n)` de simple.css:476-481 y presupuesto.css:180-193) o eliminar los roles de tabla. Añadir /plan/movimientos a verify-accessibility-browser y una comprobación de `aria-required-children`.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): CSS por posición de hijos / medio (layout móvil depende de :nth-child) / S
- Criterio de aceptación + prueba que lo verificaría: axe-core en /plan/movimientos a 390 px sin `aria-required-children`; árbol AX muestra 6 celdas por fila.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 15, frecuencia 40, UX 30

### Letra de 10–11 px y botones de 40 px por debajo del mínimo en el teléfono
- Categoría: Responsive y móvil
- Severidad propuesta: P3
- Estado: Confirmado (CSS); tamaño real en pantalla = Sospecha hasta medirlo en Chromium/iPhone
- Dónde: src/simple/daily-notices.css:132 y :149 (etiqueta «Vista» del selector de densidad, `font-size:.64rem` ≈ 10.2 px; la regla de :149 aplica con vidrio a ≤410 px, es decir en el iPhone de 390 px); src/simple/simple.css:1834-1835 (`.s-reto-form .s-seg button {min-height:40px}`, `.s-reto-dejar {min-height:40px}` en Hoy › Retos, sin regla móvil que lo suba); clásico: src/master/master.css:116,182,298 y src/master/patrimonial.css:23,25 (`.62–.69rem` ≈ 10–11 px en el menú lateral «Clásico»)
- Evidencia: `grep -rn -E 'font-size:\s*(([0-9]|1[01])(\.[0-9]+)?px|0?\.[0-6][0-9]*r?em)' src --include=*.css` → las 10 líneas citadas (raíz del documento sin cambiar: 1rem = 16 px). `.s-reto-form .s-seg button { min-height: 40px; }`.
- Actual vs esperado: texto < 12 px y objetivos de toque < 44 px (HIG de Apple) vs ≥ 12 px y ≥ 44 px, que es lo que el resto del diseño nuevo ya usa (p. ej. daily-notices.css:10 `min-height:44px`, presupuesto.css:186).
- Causa raíz: reglas de compactación puntuales añadidas al final de los CSS.
- Impacto: legibilidad/toque en el aparato principal; menor. Condiciones: iPhone 390 px, modo vidrio (etiqueta «Vista») o pantalla Retos.
- Arreglo recomendado: «Vista» a ≥ .75rem (o solo icono + aria-label que ya existe en el botón); Retos a `min-height:44px`. Subir las del menú clásico a ≥ .75rem.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-mobile-audit-browser (umbral actual: 11 px y 32 px de alto, más laxo que 12/44) / bajo / S
- Criterio de aceptación + prueba que lo verificaría: verify-mobile-audit-browser con umbrales 12 px / 44 px sin hallazgos en /hoy/retos y en /hoy con vidrio.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 5, frecuencia 50, UX 25

### (prior TD10, sigue vigente) Los tokens del diseño nuevo se redefinen 3 veces con valores distintos y hay ~240 colores sueltos en src/simple
- Categoría: Arquitectura y deuda técnica
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: `--s-line` en src/simple/simple.css:11 (`#e3e6de`), simple.css:947 (`#dde1d6`, mismo selector `.simple`, pisa la primera), src/simple/pfinance-v3.css:9 (`#dce5d7` bajo `.simple.s-v3-layout`), y como respaldo `var(--s-line,#dce3d8)` en daily-notices.css:7; `--s-bg` en simple.css:7 y pfinance-v3.css:5. Colores literales fuera de definiciones de token (excluyendo `--x:` y `var(--x,#…)`): simple.css 138, daily-notices.css 58, pfinance-v3.css 31, flujo.css 8, vidrio.css 8.
- Evidencia: `grep -n -E '#[0-9a-fA-F]{3,8}\b|rgba?\(' src/simple/daily-notices.css | grep -v -E '^\s*[0-9]+:\s*--' | grep -v 'var(--[a-z-]*, *#' | wc -l` → 58. Ejemplo: daily-notices.css:3 `border:1px solid #ccd7cd` junto a :7 `border-top:1px solid var(--s-line,#dce3d8)` en la misma tarjeta; :15 `.pf-daily-notice{…border:1px solid #dce3d8;…background:#fff;color:#1b3228}` en vez de `--s-line/--s-card/--s-ink`.
- Actual vs esperado: 4 grises de borde casi iguales en la misma pantalla y un color de borde que cambia según qué capa del CSS gane; esperado: un único juego de tokens `--s-*` (identidad crema/verde/lima sin cambios) y literales solo en su definición.
- Causa raíz: el patrón «cada PR agrega su bloque al final» descrito en TECH_DEBT.md TD10.
- Impacto: inconsistencias visuales sutiles y arreglos que se pisan; sin efecto en datos.
- Arreglo recomendado: consolidar `--s-*` en un bloque (un archivo de tokens), reemplazar literales repetidos (#fff, #dce3d8, #536b5e, #8b2924…) por tokens existentes. No cambia la paleta.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): pruebas de contraste (verify-palette-contrast-matrix) / medio / M
- Criterio de aceptación + prueba que lo verificaría: `--s-line` definido una vez por capa; conteo de literales en daily-notices.css < 10; capturas antes/después idénticas a ojo.
- Puntuación (0-100 each): financiero 0, integridad 0, funcional 5, frecuencia 30, UX 20

### Doble toque en «Agregar ingreso» / «+ Agregar a …» del Mes crea dos filas vacías (botones sin bloqueo)
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P2
- Estado: Confirmado (camino de código; no se pudo reproducir con clics reales por falta de navegador)
- Dónde: diseño nuevo src/simple/MesPlan.jsx:432 (`const add = (weekNum, section) => save(() => api.createTxn({ monthId: current.id, week: weekNum, section }));`) usado por los botones :659 «Agregar ingreso», :690 «+ Agregar a …», :713 chips de sección (ruta /plan/mes); clásico src/pages/Mes.jsx:430, :464, :516 (mismo patrón, `onClick={() => save(() => api.createTxn(…))}`). Mismo patrón con pagos: src/simple/Pasivos.jsx:245 y src/pages/Deudas.jsx:508 «Agregar pago suelto» → `onClick={() => save(() => api.createPayment({}))}` (doble toque = dos pagos vacíos)
- Evidencia: ninguno de esos botones tiene `disabled` ni usa `useSubmitLock` (src/useSubmitLock.js), a diferencia de SemanaDia.jsx:213 (`lock.run(…)`), GastoRapido y Organizar. `save` (src/App.jsx:671) solo serializa con `createSaveQueue` (src/saveQueue.js:7-18): la segunda acción se encola y también se ejecuta. `clientApi.createTxn` (src/clientStore.js:1068-1099) siempre hace `model.txns.push(txn)` con id y `creationId` nuevos, sin deduplicar filas vacías. Ningún test de navegador hace doble clic en estos botones (`grep -rn "Agregar ingreso\|dblclick" server/*.mjs` → vacío).
- Actual vs esperado: dos toques rápidos (o el doble toque típico del iPhone cuando la respuesta tarda) → 2 movimientos vacíos en esa semana/sección, que además se sincronizan a la nube y a los otros aparatos; esperado: una sola fila (botón ocupado mientras guarda).
- Causa raíz: acciones de creación sin cerrojo de envío; la cola de guardado no es un cerrojo idempotente.
- Impacto: filas vacías basura (AUDITORIA M11 ya registró «4 filas vacías en dic 2026» en los datos reales, consistente con este camino), ruido en Revisión/«datos incompletos»; no cambia montos (amount null). Condiciones: doble toque o red/almacenamiento lento.
- Arreglo recomendado: envolver `add` con `useSubmitLock` (`lock.run(() => save(…))`) y `disabled={lock.busy}` en los tres grupos de botones; lo mismo en pages/Mes.jsx. Mantener las funciones y textos.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): ninguna / bajo / S
- Criterio de aceptación + prueba que lo verificaría: prueba Playwright: en /plan/mes con semana vacía, `dblclick()` en «Agregar ingreso» → `model.txns` de esa semana/sección crece en 1, no en 2; igual en /mes clásico.
- Puntuación (0-100 each): financiero 10, integridad 45, funcional 35, frecuencia 40, UX 40

## Cobertura
- **Navegador: NO se pudo ejecutar.** `npm install --no-save playwright@1.52.0` funcionó, pero el entorno bloquea la descarga de Chromium a propósito (`PLAYWRIGHT_DOWNLOAD_HOST=http://127.0.0.1:1`, `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, `/opt/pw-browsers` vacío, ningún Chrome en disco). No se rodeó ese bloqueo. Por eso: sin capturas en /tmp/audit/shots/ (carpeta creada, vacía), sin medición de tiempo de apertura por ruta ni de long tasks, sin axe-core (no está en node_modules), sin medir desbordes/tamaños reales a 390×844 y 1280×800. La auditoría se hizo de forma estática + build real.
- **Build real:** `npm run build:pages` en la copia (/tmp/audit-ui/repo) → tamaños de bloques (hallazgo de rendimiento). Log: /tmp/audit-ui/build.log.
- **Scripts propios** (/tmp/audit-ui/scripts): inputs.mjs (campos de dinero sin inputMode), buttons.mjs (botones sin nombre accesible → 0 reales; los aciertos eran texto condicional), labels.mjs (campos sin etiqueta → 0 reales), rows.mjs (role=row sin celdas), contrast.mjs (contraste de tokens del diseño nuevo con `contrastRatio` real de src/colorPalettes.js → todos ≥ 4.5 para texto; `--s-blue` 3.5–3.9 solo se usa como borde, OK).
- **Revisado sin hallazgo:** horas en AM/PM (todo usa hour12/amPm/hora12 salvo CentroAvisos y la hora UTC de SinglePart); modales (CommandPalette, Buscador, Gasto rápido, PagoDeuda, QuickAddFab usan useDialogFocusTrap; PaymentPlan y TrazaHoja son `<dialog>` nativo); etiqueta de campos; zoom de iOS (mobile.css:7-11 fuerza 16 px); estados de carga/error de App (App.jsx:934-974 con Reintentar); focus visible (las 3 supresiones de outline tienen reemplazo); intervalos/re-render (DayClock local; Relieve respeta hidden/reduced-motion); tablas anchas (overflow-x o vista de tarjetas en móvil); estilos inline en src/simple (31, sin colores); componentes clásicos dentro del diseño nuevo (Weekly, PaymentPlan, PagoDeuda…) tienen reglas `.simple` que los adaptan, no se pudo comprobar visualmente si hay «Frankenstein».
- **Archivos leídos (por rangos):** src/main.jsx, src/App.jsx (1-100, 382-452, 671, 816-974), src/simple/SimpleApp.jsx (imports, 376, 579-588), src/pages/CentroAvisos.jsx (25-128), src/format.js (55-80), src/Weekly.jsx, src/SinglePart.jsx (70-90), src/pages/Paycheck.jsx (48-60), src/simple/Cheque.jsx (170-190, 247), src/PaymentPlan.jsx (125-225), src/LedgerTools.jsx (135-160), src/master/useDialogFocusTrap.js, src/simple/Buscador.jsx (128-150), src/simple/Organizar.jsx (40-50, 239-290), src/simple/MesPlan.jsx (432, 659-750), src/simple/SemanaDia.jsx (205-235), src/pages/Mes.jsx (196-232, 425-520), src/simple/Pasivos.jsx:245, src/saveQueue.js, src/useSubmitLock.js, src/clientStore.js (1068-1099, 1207-1220), src/simple/CierresPatrimonio.jsx, src/pages/HorarioCierre.jsx, src/simple/BankStatementCheck.jsx, src/simple/relieve.js (grep), CSS: simple.css, pfinance-v3.css, daily-notices.css, mobile.css, styles.css (2858-3035), master*.css (grep); server/verify-accessibility-browser.mjs, server/verify-mobile-audit-browser.mjs (cabecera); AUDITORIA.md §5, TECH_DEBT.md, docs/auditoria-r6-detalles-ix.md.
- **Pendiente / no verificado:** ejecutar server/verify-mobile-audit-browser.mjs, verify-accessibility-browser.mjs y verify-perf-browser.mjs en una máquina con Chromium (ya cubren desborde, letra, toque y tiempos para ~60 rutas); medir el doble toque real en /plan/mes; capturas de evidencia; recorrido de todas las rutas de src/lienzos.js en el navegador; revisión de docs/mejoras-existentes-30.md (no leída por tiempo).
