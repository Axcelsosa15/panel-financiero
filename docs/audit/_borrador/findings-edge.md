# Hallazgos — worker "edge" (importaciones, extractos, conciliación, CSV, casos extremos)

### Extracto de tarjeta Chase (columna «Type»): todos los pagos a la tarjeta se descartan como «el signo contradice el tipo»
- Categoría: Lógica de negocio
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/banco/csv.js:399-400 (SALE incluye `payment|pago`), :441-445 (rechazo por contradicción); src/simple/ImportarBanco.jsx:172; página Importar banco
- Evidencia: `node /tmp/audit-edge/scripts/bank1.mjs` con el encabezado real de Chase tarjeta `Transaction Date,Post Date,Description,Category,Type,Amount,Memo` y filas `Sale,-25.10` / `Payment,500.00` / `Return,10.00` →
  `chase-cc {"cols":{"fecha":0,"texto":2,"tipo":4,"monto":5},"filas":[["2026-12-20",-2510,...],["2026-12-23",1000,...]],"malas":[{"linea":3,"motivo":"el signo del monto contradice el tipo de cargo o abono"}]}`.
  Lo mismo en Chase cuenta corriente con un reembolso a tarjeta de débito (`CREDIT,...,5.00,DEBIT_CARD`): la palabra «debit» de `DEBIT_CARD` gana y la fila se descarta.
- Actual vs esperado: en un archivo CON signo, la columna de tipo se usa para vetar la fila; «Payment» en un extracto de tarjeta es dinero que ENTRA a la tarjeta (baja lo que debes), pero la regex lo clasifica como salida → cada pago mensual a la tarjeta queda en «No se importan». Esperado: en archivos con signo explícito el signo manda (o el tipo solo avisa), o «payment» no cuenta como salida cuando el archivo ya trae signo.
- Causa raíz: `sentidoTipo` es una lista de palabras genérica (`payment|pago` → sale; `DEBIT_CARD` → sale) aplicada también cuando `sinSignoArchivo` es falso; la contradicción descarta la fila.
- Impacto: el pago de la tarjeta (el movimiento más grande del mes) nunca se importa ni se concilia; el saldo de la cuenta-tarjeta queda alto por ese monto si el usuario no lo nota en la lista de descartadas. Condiciones: extracto con columna Type/Tipo y montos con signo (Chase tarjeta y corriente; cualquier banco que use «Payment» para abonos). Paliativo existente: quitar a mano la columna «Cargo o abono» en «Columnas».
- Arreglo recomendado: con signo explícito en el archivo, usar el tipo solo cuando sea inequívoco (`debit`/`credit` exactos, `DR`/`CR`) y no vetar por palabras de negocio (`payment`, `pago`, `DEBIT_CARD`, `fee`); o convertir la contradicción en aviso por fila en vez de descarte.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): toca server/verify-bank-single-row-sign.js (los casos `+0.29,Debit` deben seguir contradiciendo). S.
- Criterio de aceptación + prueba que lo verificaría: el CSV Chase tarjeta de arriba da 3 filas `[-2510, 50000, 1000]` y 0 malas; el caso `+0.29,Debit` sigue en malas.
- Puntuación (0-100 each): financiero 55, integridad 45, funcional 60, frecuencia 60, UX 50

### Importar JSON acepta `name`/`notes`/`method` de movimientos con cualquier tipo y tamaño; un nombre numérico rompe el Calendario/Mapa
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: server/importModel.js:364,369,371 (`name: item.name ?? null`, `notes: item.notes ?? null`, `method: item.method ?? null`, y lo mismo en :196,274,285,299,314,333,389 para `notes`); comparar con el alta manual src/clientStore.js:1084 (`optionalText` → `String(...)`); falla en src/financialMap.js:131 (`a.name.localeCompare`) y src/clientModel.js:325 (`t.name.trim()`)
- Evidencia: `cd /tmp/audit-edge/repo && node /tmp/audit-edge/scripts/import1.mjs` (localStorage falso, hogar sintético). Importar con «Reemplazar todo» un JSON cuyo movimiento trae `name:{x:1}`, `name:123`, `name:"A"×200000`, `notes:{a:[1]}`, `method:{x:1}` → todos `OK` (se guardan tal cual). Con dos movimientos del mismo día `name:123` y `name:456`: `buildCalendarEvents ERR(2 nums) a.name.localeCompare is not a function` (es lo que usa src/pages/FinancialMap.jsx:195). `findDuplicates` también lanza `t.name.trim is not a function`. Además `paid:"0"` se guarda como `1` (pagado) y `id:"0x10"` como `16`.
- Actual vs esperado: el alta a mano convierte a texto y valida; la importación guarda objetos, números y textos de 200 KB, y luego una pantalla entera revienta (ErrorBoundary) sin decir qué fila es. Esperado: la importación rechaza o convierte a texto con tope de longitud (igual que `optionalText`), y `paid` acepta solo 0/1/true/false.
- Causa raíz: normalizeImportModel valida montos, fechas, ids y secciones pero copia los campos de texto sin tipo ni tope.
- Impacto: tras «Reemplazar todo» con un JSON editado a mano o convertido desde una hoja (donde «123» o «7-Eleven»→número), el Calendario/Mapa queda inutilizable; un `paid:"0"` marca como pagados gastos fijos. Hay copia de respaldo previa, así que no hay pérdida, pero sí datos raros que viajan a la nube. Condiciones: JSON que no salió del propio panel.
- Arreglo recomendado: en importModel usar un `text(value,label,max)` que acepte string/number→String, rechace objetos/arrays, recorte espacios y limite (p. ej. 500 como batchMethod.js:41); `paid` con lista cerrada; `optionalId` exigir `/^\d+$/` cuando venga como texto.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-import*.js y ensayo-restauracion.js usan el normalizador; respaldos viejos solo traen strings, así que el riesgo es bajo. S.
- Criterio de aceptación + prueba que lo verificaría: el script de arriba da ERR legible para `name:{x:1}`/`notes:{}`/`paid:"0"`, guarda `"123"` como texto y `buildCalendarEvents` no lanza.
- Puntuación (0-100 each): financiero 15, integridad 50, funcional 45, frecuencia 15, UX 40

### «Usar lo descartado» pisa un valor más nuevo: el aviso sigue diciendo «Quedó $10» aunque el dato ya vale $30
- Categoría: Persistencia, sincronización y offline
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/clientStore.js:491-532 (`usarDescartado`, ruta general) y :850-855; src/sync/AvisoChoques.jsx:24-31 (muestra `choque.queda`, no el valor actual); página: aviso «Cambiaste lo mismo en dos aparatos»
- Evidencia: `cd /tmp/audit-edge/repo && node /tmp/audit-edge/scripts/choque1.mjs` →
  `aviso: Quedó 10 Se descartó 20` / `after user edit amount = 30 aviso sigue: 1` / `after "Usar 20": amount = 20`.
  Las rutas de `settings.bankDirectory` (:492-495) y `settings.ledgerViews` (:504-506) sí comparan el valor actual con `queda` y fallan con «cambió desde este aviso»; la ruta general (txns, deudas, presupuesto, cuentas, ajustes) no compara nada.
- Actual vs esperado: tras el choque la persona corrige el monto (30); el aviso sigue mostrando «Quedó 10» y, si toca «Usar 20», el 30 se pierde sin aviso. Esperado: igual que en las vistas/mapa bancario, si el valor actual ≠ `queda`, no aplicar y decir que el dato cambió desde el aviso (o mostrar el valor actual en el aviso).
- Causa raíz: falta la comprobación de frescura (`sameValue(actual, queda)`) en la rama general de `usarDescartado`; el aviso se pinta con el valor guardado en el choque, no con el actual.
- Impacto: un monto, fecha, saldo o nombre corregido después del choque se reemplaza por uno viejo. Condiciones: dos aparatos editan el mismo campo, y la persona vuelve a editarlo antes de resolver el aviso (los avisos quedan visibles hasta resolverse, hasta 50).
- Arreglo recomendado: al principio de la rama general, leer `valor(enSitio(loadModel()))` y si `!sameValue(actual, queda)` → `fail("Ese dato cambió desde este aviso. Revísalo antes de resolverlo.")`; opcionalmente en AvisoChoques pintar el valor actual y marcar el aviso como «ya cambiaste esto».
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify de choques/sync; cuidado con `journal` (ruta vacía) y con valores normalizados por el editor. S.
- Criterio de aceptación + prueba que lo verificaría: el script termina con error «cambió desde este aviso» y `amount = 30`.
- Puntuación (0-100 each): financiero 50, integridad 60, funcional 40, frecuencia 20, UX 45

### Excel y CSV sueltan el archivo (revokeObjectURL) enseguida; en iPhone la descarga puede salir vacía o fallar — el JSON ya espera 60 s por eso mismo
- Categoría: Responsive y móvil
- Severidad propuesta: P2
- Estado: Sospecha (necesita Safari iOS real; el propio código documenta el fallo)
- Dónde: src/TusDatos.jsx:41-46 (`link.click(); URL.revokeObjectURL(url);` en la misma vuelta), src/csv.js:41 (`setTimeout(revoke, 0)`); contraste: src/downloadBackup.js:31-34 («iPhone pregunta antes de descargar: soltarlo ya dejaría el archivo vacío» → 60 000 ms). Pantallas: Tus datos › Descargar Excel; Mes › Exportar CSV; Balance › CSV de cuentas/inversiones
- Evidencia: `grep -rn revokeObjectURL src` → `src/csv.js:41 ...0)`, `src/downloadBackup.js:34 ...60_000)`, `src/TusDatos.jsx:46 URL.revokeObjectURL(url);`. Safari iOS muestra la hoja «¿Descargar…?» y lee el blob después de que el usuario acepta; con la URL ya revocada da «WebKitBlobResource error 1» o un archivo de 0 bytes (es exactamente la razón del arreglo del JSON).
- Actual vs esperado: dos de las tres descargas no tienen el arreglo que ya tiene la tercera. Esperado: una sola función `descargar()` compartida con la espera de 60 s.
- Causa raíz: tres implementaciones duplicadas de «descargar un Blob»; el arreglo de iPhone se aplicó solo a una.
- Impacto: el usuario (que usa iPhone) cree tener su Excel/CSV y no lo tiene; no afecta los datos guardados. Condiciones: Safari/PWA en iOS.
- Arreglo recomendado: exportar `descargar(text|buffer, filename, type)` desde downloadBackup.js y usarla en csv.js y TusDatos.jsx (también añade `link.rel="noopener"` y el append/remove al body que hoy solo hace csv.js).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: `grep -rn revokeObjectURL src` muestra un único sitio; prueba manual en iPhone: Exportar CSV y Excel abren archivos con contenido.
- Puntuación (0-100 each): financiero 5, integridad 20, funcional 45, frecuencia 35, UX 50

### Reimportar un extracto que empieza (o termina) el mismo día que el anterior duplica el movimiento cuyo texto cambió el banco
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P1
- Estado: Confirmado
- Dónde: src/banco/clasificar.js:184-186 (`txn.date > fechas[0] && txn.date < fechas.at(-1)`, desigualdad estricta) y :206 (`(!txn.bank || reescritos.has(txn.id)) && enlazable(...)`); Importar banco
- Evidencia: `cd /tmp/audit-edge/repo && node /tmp/audit-edge/scripts/reimport.mjs`. Archivo A (18–20 dic) importado con `12/20/2026,AMAZON MKTP PENDING,-25.10`. Archivo B con el mismo cargo ya asentado y otro texto `12/20/2026,AMAZON MKTP US*1A2B AMZN.COM,-25.10`:
  `B starts on 12/20 (boundary)` → `2026-12-20 -2510 AMAZON MKTP US*1A2B AMZN.COM → nuevo` (sin aviso)
  `B starts on 12/19 (inside)` → `→ revisar | Se parece a uno ya importado; el banco pudo cambiar el texto`.
- Actual vs esperado: el mismo cargo sale como «nuevo» (propuesto para guardar) solo porque cae en el primer o el último día del archivo; al aprobar la tanda queda un gasto duplicado y el saldo de la cuenta baja $25.10 de más. Esperado: con `>=`/`<=` (o, mejor, cualquier importado de la misma cuenta dentro de ±DIAS_CERCA cuya huella no esté en el archivo) la fila va a «revisar» como en el caso interior.
- Causa raíz: la regla «el banco lo reescribió» exige que la fecha esté estrictamente dentro del rango del archivo; un importado fuera de esa lista queda excluido como candidato por `!txn.bank`.
- Impacto: dinero contado dos veces (gasto y saldo) en el flujo normal de bajar el extracto cada semana con un día de solapamiento; justo el día frontera es donde viven los cargos pendientes que el banco reescribe. Condiciones: el día límite del archivo nuevo coincide con un importado anterior cuyo texto/fecha cambió.
- Arreglo recomendado: incluir los extremos (`>=`, `<=`); como solo sirve para proponer «revisar», un falso positivo cuesta un toque y un falso negativo cuesta un duplicado. Añadir caso al verify de importar banco.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): verify-importar-banco.js / verify-bank-flow.js. S.
- Criterio de aceptación + prueba que lo verificaría: en el script, el caso «boundary» da `revisar | Se parece a uno ya importado`.
- Puntuación (0-100 each): financiero 70, integridad 70, funcional 55, frecuencia 50, UX 40

### El CSV exportado no lleva BOM: Excel muestra «SecciÃ³n», «MÃ©todo» y nombres con tildes/ñ rotos
- Categoría: UI/UX y calidad visual
- Severidad propuesta: P3
- Estado: Confirmado (salida del código); el efecto en Excel es su comportamiento conocido con UTF-8 sin BOM
- Dónde: src/csv.js:23-29 (`rowsToCsv`) y :31-32 (`Blob([csvText], {type:"text/csv;charset=utf-8"})`); Mes › Exportar CSV (src/simple/MesPlan.jsx:420-423, src/pages/Mes.jsx:338-340), Balance › CSV
- Evidencia: `node -e 'import("/tmp/audit-edge/repo/src/csv.js").then(({rowsToCsv})=>{...})'` → `BOM? false` y leído como Windows-1252: `Semana,SecciÃ³n,MÃ©todo`. El `charset` del tipo MIME se pierde al guardar el archivo; Excel (Windows y Mac) abre por doble clic un CSV UTF-8 sin BOM con la página de códigos local.
- Actual vs esperado: encabezados y nombres en español («Préstamo», «Niño», «Débito») salen ilegibles en Excel; Sheets/Numbers sí lo leen bien. Esperado: anteponer `\uFEFF` al texto del CSV.
- Causa raíz: falta el BOM UTF-8 en la exportación (el importador de banco sí lo quita al leer, src/banco/csv.js:84).
- Impacto: solo presentación del archivo exportado; ningún dato del panel cambia. Condiciones: abrir el CSV con Excel.
- Arreglo recomendado: `downloadCsv` (o `rowsToCsv`) devuelve `"\uFEFF" + ...`; actualizar server/verify-csv.js.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; ojo si alguna prueba compara el texto exacto.
- Criterio de aceptación + prueba que lo verificaría: `rowsToCsv(...)`/`downloadCsv` produce un archivo cuyo primer carácter es U+FEFF; abrirlo en Excel muestra «Sección».
- Puntuación (0-100 each): financiero 0, integridad 5, funcional 25, frecuencia 30, UX 40

### docs/RESTAURAR.md: dice «tres copias» y lista cuatro, y nombra un botón que no existe («Descargar respaldo JSON»)
- Categoría: Arquitectura y deuda técnica
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: docs/RESTAURAR.md:3 («Hay tres copias…», luego secciones 1–4) y :36 («Ajustes › Datos y respaldo › «Descargar respaldo JSON»»); el botón real es «Descargar JSON» (src/TusDatos.jsx:240) y en Hoy «Descargar respaldo» (src/simple/Hoy.jsx:762)
- Evidencia: `grep -rn "Descargar respaldo JSON" src` → sin resultados; `grep -n "Descargar JSON" src/TusDatos.jsx` → :240.
- Actual vs esperado: la guía de emergencia (la que se lee cuando algo salió mal) cuenta mal las copias y manda a buscar un texto que no está en pantalla. Esperado: «Hay cuatro formas…» y los nombres exactos de los botones/secciones («Descargar JSON», Guía › Respaldos, Guía › Importar JSON).
- Causa raíz: el doc no se actualizó al añadir la sección 4 / renombrar el botón.
- Impacto: confusión en el peor momento; sin efecto en datos. Condiciones: siempre.
- Arreglo recomendado: corregir el conteo y las etiquetas; opcional: un verify que compruebe que cada «texto entre comillas» del doc aparece en src.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: cada etiqueta citada en RESTAURAR.md aparece con `grep -rn` en src.
- Puntuación (0-100 each): financiero 0, integridad 5, funcional 15, frecuencia 10, UX 30

## Cobertura
- Leídos (por rangos): src/banco/csv.js (completo por rangos), src/banco/clasificar.js:1-240, src/banco/review.js, src/bankStatementReview.js, src/csv.js, src/simple/ImportarBanco.jsx (grep + rangos de columnas/orden/desde), server/importModel.js:30-176,336-380,455-502, src/clientStore.js:115-140,440-560,675-720,820-858, src/sync/choques.js, src/sync/AvisoChoques.jsx, src/draftGuard.js, src/useDayRollover.js, src/dayClock.js, src/simple/cierreDia.js, src/backupHistory.js:20-195, src/copiasDb.js:95-234, src/downloadBackup.js, src/TusDatos.jsx (descargas e importar), docs/RESTAURAR.md, src/reconciliationBatch.js, server/validation.js:1-60, server/plansJournal.js (idFloor).
- Escenarios corridos (scripts en /tmp/audit-edge/scripts): bank1.mjs (Chase tarjeta/corriente, DD/MM ambiguo, 02/30, miles con y sin comillas, enteros, paréntesis, menos al final, año de 2 dígitos, ISO con hora, filas repetidas); reimport.mjs (reimportar extracto solapado con texto reescrito, día frontera vs interior); import1.mjs (JSON con tipos incorrectos en movimientos, efecto en state/findDuplicates/buildCalendarEvents); choque1.mjs («Usar lo descartado» tras editar de nuevo); CSV sin BOM.
- Revisado y descartado (no es hallazgo): fecha 2026-02-30/13-01 (rechazadas en CSV e importModel), montos negativos/NaN/Infinity en importModel (rechazados), ids duplicados (assertUniqueIds), inyección de fórmulas en CSV (cubierta, B12 arreglado), filas idénticas en un mismo extracto (se conservan como 2 con ref :1/:2, correcto), reimportar el mismo archivo (todo «ya importado»), corte de 5 AM para turno nocturno (cierreDefault + recuperarCierreAyer lo cubren), cambio de día/DST/viaje a RD (todo con hora local y aritmética UTC sobre fechas civiles), choques MAX 50 (se avisa en UI), ids basados en reloj (colisión requiere el mismo milisegundo).
- No verificado: Safari iOS real (hallazgo de descargas queda en Sospecha); bankBalanceReview/aplicar.js atómico al cancelar a mitad (no hay corte posible: el guardado es síncrono en localStorage, no lo probé en navegador); conLimite de IndexedDB (la operación sigue tras el timeout de 10 s; sin navegador no pude provocarlo); persistentStorage.js; reconciliation.js a fondo; ritmo/zona horaria del servidor (área backend); límites de longitud de texto en el alta manual (no existe tope en optionalText; solo lo anoto, no lo medí en la nube de 4 MB que ya cubre findings-backend).
