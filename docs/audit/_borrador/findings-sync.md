# Findings — worker "sync" (persistencia, sincronización, offline, integridad)
Commit auditado: a8a6fb86b0ffdd4f01b08573503414f7c6066248. Scripts en /tmp/audit-sync/scripts (correr con `node <script> /tmp/audit-sync/repo`).

### Subida confirmada en el servidor pero con respuesta perdida + edición posterior duplica deudas, renglones de presupuesto y categorías
- Categoría: Persistencia, sincronización y offline
- Severidad propuesta: P0
- Estado: Confirmado (unión real reproducida; camino de cloud.js leído)
- Dónde: src/sync/cloud.js:564-571 (pushModel), 594-678 (runOnce: `row.rev !== meta.baseRev` → `mergeModels(meta.base, local, row.model)`), 712-718 (catch de red sin tocar meta); src/sync/merge.js:167-176 (distinctNewRows), 222-227 (reId), 316-329 (specs: debts/budgetLines/categories no están y no tienen creationId); src/clientEntityApi.js:31-50 (deuda sin creationId), 179-188 (budgetLine sin creationId), 124 (categoría sin creationId). Deudas, Presupuesto, Categorías.
- Evidencia: `node /tmp/audit-sync/scripts/p3-ambiguous.mjs /tmp/audit-sync/repo` →
  `debts: [[1,"Visa",400],[2,"Visa",500]]`, `budgetLines: [[1,"Renta",850],[2,"Renta",800]]`, `categories: [[1,"Comida"],[2,"Cine y series"],[3,"Cine"]]`, `total debt: 900 expected 400`, `monthly fixed budget: 1650 expected 850`, `choques: 0`. Control con txns (tienen creationId): `[[1,12]]` correcto.
  Secuencia real: crear deuda «Visa» 500 → la subida `panel_commit` llega y se aplica (rev N+1) pero la respuesta se pierde (red móvil cae / app se suspende) → `syncNow` cae en el catch de red y NO escribe meta (sigue base=B0, baseRev=N) → la persona baja el saldo a 400 sin conexión → al volver: fetchRev=N+1≠N → fetchRow → base=B0, local=L2, nube=L1 → la deuda es «nueva en los dos lados» con campos distintos → `distinctNewRows` → la de la nube recibe id 2.
- Actual vs esperado: queda la deuda dos veces (400 y 500), el renglón fijo dos veces (850 y 800), la categoría dos veces; sin aviso de choque. Esperado: una sola fila con la edición local (como pasa con txns gracias a creationId).
- Causa raíz: la unión distingue «la misma fila» de «dos filas nuevas con el mismo id» por `creationId`; sin él compara todo el contenido. Las colecciones creadas sin `creationId` (debts, budgetLines, categories, journal, months) no sobreviven a una base atrasada respecto a la propia subida del aparato.
- Impacto: total de deudas y presupuesto mensual inflados (dinero), prioridad Avalancha/Bola de nieve alterada, duplicado persiste y se sube a la nube y al otro aparato. Condiciones: respuesta perdida tras commit (frecuente en móvil: `pagehide`/`visibilitychange` lanza la subida justo al salir, cloud.js:805-833) o meta que no se pudo escribir por cuota (cloud.js:150-157 lanza en el segundo setItem) y luego edición de la fila recién creada antes de que la siguiente sincronización termine.
- Arreglo recomendado: dar `creationId` a deudas, budgetLines, categorías (y meses/diario) al crearlas y en `migrateModel` para filas existentes; añadirlas a `tracksCreation`/specs en unirHogares. Además, ante error de red en `pushModel`, antes de unir comprobar si `row.model` es igual a lo que este aparato intentó subir (guardar en meta un hash/`pendingPush` antes del RPC) y tratarlo como base.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M. Toca merge.js (specs), clientEntityApi, migrateModel; regresión en verify-sync-merge/verify-sync-generated.
- Criterio de aceptación + prueba que lo verificaría: p3-ambiguous.mjs da 1 deuda (400), 1 renglón (850), 2 categorías; prueba en verify-sync-merge con base anterior a la propia subida para cada colección.
- Puntuación (0-100 each): financiero 85, integridad 90, funcional 70, frecuencia 35, UX 60

### Reglas del banco y topes (listas sin id) editados en dos aparatos: se descarta toda la lista de la nube
- Categoría: Persistencia, sincronización y offline
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/sync/merge.js:56-59 (isIdList exige `id`), 87-100 (mergeValue: lista sin id con cambios en ambos lados → `anotarChoque` y gana local entera); server/reglasSettings.js:61-73 y server/topesSettings.js:69 (filas `{texto,seccion,categoria}` / `{categoria,seccion,dia,semana,cuentaId}` sin id). Ajustes → Reglas, Presupuesto → Topes.
- Evidencia: `node /tmp/audit-sync/scripts/p2-merge.mjs /tmp/audit-sync/repo` → caso A (móvil agrega regla «walmart», compu agrega «shell»): `A reglas: [ 'uber', 'walmart' ] choques: [ 'settings.reglas' ]`; caso B (uno cambia el tope diario de Comida, otro agrega tope a Transporte): `B topes: [{"categoria":"Comida",...,"dia":30,...}] choques: [ 'settings.topes' ]` — el tope de Transporte desaparece.
- Actual vs esperado: cambios a filas distintas se tratan como un solo choque de la lista completa; el aviso solo permite elegir una lista u otra (usarDescartado reemplaza), así que no hay forma de quedarse con ambas. Esperado: unir por clave natural (reglas: `seccion+textoRegla(texto)`; topes: `seccion:categoria` minúsculas, la misma clave que ya usa normalizeTopes) y solo chocar si la misma clave cambió en ambos lados.
- Causa raíz: la unión genérica solo une filas de listas con `id`.
- Impacto: reglas de categorización y topes/cuenta sugerida perdidos tras trabajar offline en dos aparatos; categorización bancaria posterior incorrecta. Condiciones: ambos aparatos tocan la misma lista entre sincronizaciones.
- Arreglo recomendado: merge por clave natural para settings.reglas y settings.topes (y retos si aplica) en unirHogares, igual que mergeCycleHistory.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S-M; ojo con renameTopes/renameReglas (renombres cambian la clave).
- Criterio de aceptación + prueba que lo verificaría: casos A y B de p2-merge.mjs devuelven 3 reglas y 2 topes sin choque; un choque solo si la misma clave cambió distinto.
- Puntuación (0-100 each): financiero 25, integridad 55, funcional 50, frecuencia 30, UX 45

### Renombrar una categoría en un aparato y anotar con el nombre viejo en el otro deja movimientos huérfanos sin aviso
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/clientEntityApi.js:128-157 (patchCategory renombra en txns vía renameUses solo en este aparato); src/sync/merge.js:405-406 (solo hay reconciliación de renombres para recurringDrafts). Presupuesto/Categorías, Patrones, Topes.
- Evidencia: p2-merge.mjs casos C y C2 → `C categories: [ 'Super', 'Transporte' ] txns: [ '1:Super:10', '2:Comida:42' ] topes: [ 'Super' ] choques: 0` (igual en la dirección inversa).
- Actual vs esperado: el gasto de 42 queda con categoría «Comida», que ya no existe; no cuenta contra el presupuesto/tope de «Super» y no hay aviso. Esperado: al unir, aplicar el renombre (categoría con mismo id cuyo nombre cambió en un lado) a las filas nuevas del otro lado (txns.name, plans, topes, reglas, retos), como reconcileRecurringDraftRenames.
- Causa raíz: las referencias a categoría son por nombre, y el renombre es una operación sobre muchas filas que la unión por fila no conoce.
- Impacto: gastos fuera de su categoría → presupuesto y topes subestimados; Patrones/Retos mal contados. Condiciones: renombre en un aparato + anotación offline con el nombre viejo en otro antes de sincronizar.
- Arreglo recomendado: en unirHogares detectar `base.categories[id].name !== lado.categories[id].name` y llamar a renameUses sobre las filas del otro lado antes de unir.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M.
- Criterio de aceptación + prueba que lo verificaría: caso C da txns `2:Super:42`.
- Puntuación (0-100 each): financiero 35, integridad 55, funcional 40, frecuencia 20, UX 40

### Crear la misma categoría en dos aparatos sin conexión deja dos categorías con el mismo nombre y grupo
- Categoría: Integridad y consistencia de datos
- Severidad propuesta: P3
- Estado: Confirmado
- Dónde: src/sync/merge.js:178-233 (categories por id, sin clave natural); src/clientEntityApi.js:121 (la unicidad grupo+nombre solo se valida al crear); migrateModel no deduplica (p3b.mjs).
- Evidencia: p2-merge.mjs caso F → `F categories: [ '1:Comida', '2:Transporte', '3:Cine', '4:Cine', '5:Gym' ]`.
- Actual vs esperado: dos «Cine» en variable; renombrar una mueve todos los movimientos «Cine» (renameUses es por nombre) y la otra queda vacía. Esperado: deduplicar categorías por (group,name) tras unir, como dedupeMonths.
- Causa raíz: sin clave natural en la unión de categorías.
- Impacto: listas duplicadas en selects/presupuesto; confusión. Condiciones: misma categoría creada en ambos aparatos offline.
- Arreglo recomendado: dedupeCategories(model) post-merge conservando la de menor id.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S.
- Criterio de aceptación + prueba que lo verificaría: caso F da una sola «Cine».
- Puntuación (0-100 each): financiero 5, integridad 30, funcional 20, frecuencia 15, UX 30

### «Reemplazar todo» (importar JSON) se une con la nube en vez de reemplazarla cuando el aparato está atrasado
- Categoría: Persistencia, sincronización y offline
- Severidad propuesta: P1
- Estado: Confirmado (unión real reproducida; camino leído)
- Dónde: src/TusDatos.jsx:141-157 y 322 (texto: «Reemplazar todo borra lo actual, también en la nube y en tus otros aparatos»); src/clientStore.js:684-702 (importModel → reemplazarHogar → persist → onLocalWrite solo marca dirty); src/sync/cloud.js:812-823 (onLocalWrite), 630-678 (runOnce: rev de la nube ≠ baseRev → `mergeModels(meta.base, importado, nube)`). Contraste: restoreCloudVersion (cloud.js:968-982) sí sincroniza primero y se niega con cambios sin subir; la importación no.
- Evidencia: `node /tmp/audit-sync/scripts/p4-import.mjs /tmp/audit-sync/repo` →
  `after 'Reemplazar todo' + sync: [[1,"Comida",10],[2,"Gas",45],[3,"Uber",15]] debts: [["Visa",850]] choques: 0` vs `expected (imported): [[1,"Comida",10]] debts: []`.
  Secuencia: la compu abre sin conexión o antes de su primera sincronización (base rev N) mientras el móvil ya subió rev N+1 (agregó «Uber», cambió «Gas», bajó la deuda) → en la compu se importa un respaldo con «Reemplazar todo» → al subir, la importación se trata como «cambios de este aparato» y se une: lo que el móvil agregó/cambió reaparece, lo borrado por la importación revive si el otro lado lo tocó.
- Actual vs esperado: el hogar resultante no es el JSON importado ni se avisa; se mezcla con datos que la persona quería reemplazar. Esperado: o bien la importación sincroniza/bloquea antes (como restoreCloudVersion), o bien se sube como reemplazo explícito (subir el modelo importado contra la rev actual de la nube sin unir, p. ej. marcando en meta `replaceAtRev` / generación del hogar).
- Causa raíz: markHouseholdReplacement (clientStore.js:548-566) solo se usa localmente; cloud.js no distingue un reemplazo de hogar de una edición normal.
- Impacto: restaurar un respaldo (caso típico tras un error grave) puede dejar movimientos y saldos de deuda que la persona quería quitar, y subirlos a todos los aparatos. Condiciones: importar/«Empezar de cero» (resetToSeed, mismo camino) con la base local por detrás de la nube.
- Arreglo recomendado: antes de importModel/resetToSeed con nube activa, `await syncNow()` y bloquear si queda pendiente (reutilizar restoreBlocker); tras reemplazar, escribir meta con flag de reemplazo y en runOnce, si está, empujar el modelo local con `expectedRev = row.rev` sin mergeModels (tras respaldo local).
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): M; tocar cloud.js runOnce y TusDatos.
- Criterio de aceptación + prueba que lo verificaría: prueba de cloud.js con supabase falso (como verify-sync-offline.js): base rev 3, nube rev 4 con fila extra, importar JSON → tras sync la nube y el aparato son exactamente el JSON importado (o la importación se rechaza con mensaje).
- Puntuación (0-100 each): financiero 60, integridad 75, funcional 65, frecuencia 20, UX 60

### Con el almacenamiento casi lleno, guardar falla aunque la copia «base» de sincronización (otro hogar entero) se podría soltar; el mensaje pide borrar movimientos
- Categoría: Persistencia, sincronización y offline
- Severidad propuesta: P2
- Estado: Confirmado
- Dónde: src/storageSafety.js:58-80 (writeModel lanza `cuota` sin intentar liberar nada); src/sync/cloud.js:150-157 (writeMeta guarda `base` = modelo completo en `<STORAGE_KEY>.sync`; solo la suelta cuando falla la meta, no cuando falla el modelo; si el segundo setItem también falla, la excepción sale sin capturar desde commitLocalBase:240-249 después de un push ya confirmado), 812-823 (onLocalWrite reescribe la meta con la base en cada primera escritura). Toda escritura en Pages con nube activa.
- Evidencia: `node /tmp/audit-sync/scripts/p5-quota.mjs /tmp/audit-sync/repo` →
  `model chars 316747 sync meta chars 316795 limit 633617` / `createCategory FAILED: El almacenamiento del navegador está lleno. Lo último no se guardó: descarga el JSON y borra movimientos viejos o datos de otros sitios.` / `free if base dropped: 316815`.
- Actual vs esperado: la base duplica el tamaño del hogar en localStorage (≈ la mitad de la cuota útil); al llenarse, el guardado del usuario falla y se le sugiere borrar movimientos. Esperado: ante `cuota` en writeModel, soltar primero la base de sincronización (writeMeta con `base:null`, que la unión ya sabe recuperar con recoverBase/panel_revisions) y reintentar una vez; solo entonces mostrar el error.
- Causa raíz: storageSafety no conoce la meta de cloud.js y cloud.js solo degrada la base en su propio setItem.
- Impacto: bloqueo de anotar gastos en hogares grandes o navegadores con cuota baja (Safari privado/iOS), y consejo de borrar datos reales. Condiciones: modelo ≳ 2,5 MB con nube activa (o menos si también hay respaldo en localStorage sin IndexedDB).
- Arreglo recomendado: hook `onQuota` en persist(): si hay listener de sync, que suelte `base` y reintente writeModel; envolver writeMeta del fallback en try y no relanzar.
- Dependencias / riesgo de regresión / esfuerzo (S|M|L): S; verificar verify-storage-quota-browser y verify-sync-offline.
- Criterio de aceptación + prueba que lo verificaría: p5-quota.mjs → createCategory OK y meta queda con `base:null`; la siguiente sincronización usa recoverBase.
- Puntuación (0-100 each): financiero 10, integridad 40, funcional 55, frecuencia 15, UX 50

## Cobertura
- Leído (por rangos): src/sync/cloud.js (140-300, 360-860, 940-1024), src/sync/merge.js (1-530), src/sync/backend.js completo, src/sync/authMessages.js (isNetworkFailure), src/clientStore.js (139-300, 380-470, 545-710 + mapa de métodos), src/clientEntityApi.js (25-50, 100-190, 250-275), src/clientModel.js (1-80, grep migrateModel), src/storageSafety.js (40-200), src/saveQueue.js, src/useSubmitLock.js, src/statePayload.js, src/api.js, src/TusDatos.jsx (136-165, 322), server/topesSettings.js, server/reglasSettings.js (rangos), docs/sincronizar.md, encabezados de server/verify-sync-merge.js y verify-sync-offline.js.
- Escenarios corridos (scripts en /tmp/audit-sync/scripts): p2-merge.mjs (reglas/topes en dos aparatos, renombre de categoría vs alta offline, borrar categoría vs alta, mismo id nuevo en dos aparatos, misma categoría en dos aparatos, reorden, editar vs borrar, mismo campo en ambos, deudas mismo id) ; p3-ambiguous.mjs / p3b.mjs (respuesta perdida tras commit + edición; migrateModel no deduplica); p4-import.mjs (importar con base atrasada); p5-quota.mjs (cuota con base de sync).
- Comprobado sin hallazgo: edit-vs-delete conserva la edición (documentado); colisión de id en txns/cuentas con creationId se realinea bien incluso tras re-id en el otro aparato; transferencias y meses tienen alineación/dedupe propios; carreras entre pestañas en runOnce protegidas por syncSnapshot/expectedRaw/commitLocalBase («retry»); mutate relee localStorage en cada escritura (sin lost update entre pestañas a nivel de store); App escucha `storage`; cierre de pestaña antes de subir: hay flush en visibilitychange/pagehide y lo pendiente queda dirty y se sube al volver (sin pérdida); bucle de reintento acotado a 4; useSubmitLock + saveQueue evitan doble envío; restoreCloudVersion sincroniza y bloquea con cambios pendientes; signOut aparta lo pendiente con lectura de confirmación.
- No verificado (tiempo/entorno): src/draftGuard.js, src/useDayRollover.js, src/copiasDb.js, src/backupHistory.js, src/persistentStorage.js, src/downloadBackup.js, server/importModel.js (validación de JSON malformado/enorme: solo vi que TusDatos lee el archivo sin límite de tamaño), choques.js/usarDescartado, ritmoSnapshotSync, sesión expirada a mitad de commit (requiere Supabase falso con RPC; el mensaje cae en syncErrorMessage «Tu sesión venció»), reloj desfasado (la unión no usa horas salvo cycleHistory.at), pruebas en navegador real (no corrí Playwright). No revisé si los hallazgos ya figuran en AUDITORIA.md / TECH_DEBT.md / docs/mejoras-existentes-30.md / docs/auditoria-r6-detalles-ix.md.
- Relación con auditorías previas: el hallazgo 1 es vecino de AUDITORIA.md M8 (base perdida → duplica; arreglado en #244 recuperando la base de panel_revisions). Aquí la base existe pero está atrasada respecto a la propia subida del aparato (respuesta perdida), así que #244 no aplica: prior M8 fixed, este camino sigue abierto. Los demás hallazgos no aparecen en AUDITORIA.md, TECH_DEBT.md, mejoras-existentes-30.md ni auditoria-r6-detalles-ix.md (búsqueda por grep).
