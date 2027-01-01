# P. Finance · reconciliación del candidato local v23 (01-01-2027)

**Alcance:** nota nueva del candidato local; no corrige retrospectivamente el estado publicado. [Estado de auditoría](estado-2027-01-01.md) y [regresiones](regresiones-2027-01-01.md) siguen describiendo main `97a7920`. Esta nota reconcilia sus 64 hallazgos originalmente Parcial/Sigue y las regresiones 115–129. No implica merge, despliegue o autorización de datos reales. AUD-078 se atiende mediante esta documentación separada de los estados históricos.

## Evidencia congelada y límites

- Base remota verificada: `16e1caa7d3a901545ed27486cb16cce556ec1c9d`. 58 cabezas PR individuales verdes, no equivalentes a integración publicada.
- Árbol local de producto v22 `caafb3027b11cf22786fc2ab042f4ef8a64a0280`; v23 `86e03e1fe0f95ceccfd3973e8cddaf8f53952976` (mismo producto/dist; sólo cambia prueba de motion). Patch integrado SHA256 `cee6de96aba9158fc0444b5183ef58308efdeef99827b6040c22e3e1c4f602e5`, relativo a la base remota. Esta nota posterior no altera ninguno de esos árboles.
- **300/300 suites de lógica v22**, 435.8s, `v22-unit.log`; build Pages aprobado. Exacto v23: lint 79 vs 83 problemas previos, TypeScript 145 vs 145 (sin nuevos); adaptador cloud y guardia migraciones verdes; sin cambios SQL ni aplicación real. No implica que cada criterio parcial tenga una prueba.
- **156/156 invocaciones de navegador originales verdes al cierre:** 149 en v22, 7 en v23, producto congelado idéntico. Cobertura 143 compartidas + 13 exclusivas, en varias ejecuciones. Fuente externa de QA `P_Finance_Cobertura_156_Verificada.tsv` (156 filas PASS, 156 invocaciones distintas, con logs/tiempos/árbol; SHA256 `3ccd085b2e915f6407505db09d0951e6172b875768321b04c0a00c721bf5ff9d`); dos barridos clásicos 0 hallazgos. Se conservan fallos intermitentes originales; no fue una única ejecución ininterrumpida. Motion v22 tuvo un hueco real de observación de 196.3ms sobre una animación de 180ms; v23 sólo ajusta la prueba para exigir evidencia y rechazar ausencia de movimiento observable, sin cambiar producto. Playwright 1.52.0/Chromium136 no equivale a Safari ni iPhone físico.
- WebKit integrado v23 **UNKNOWN**: descarga oficial, host Debian 13 carece de bibliotecas requeridas incluso para variante CI Ubuntu24 WebKit18.4 v2158. Los 58 checks WebKit individuales verdes no prueban este árbol integrado. iPhone físico, GitHub Pages publicado, hogares reales y operación de nube real **no verificados**.
- Evidencia externa preservada: logs anteriores, `DATOS_PERDIDOS_V22_REVIEW.md`, `retos-aud124-evidence/green.log`, `sqlite-identity-*-final.log`, `sqlite-identity-adjacent-final/*.log`, `Informe_P_Finance_Cabina_2027-01-01.md`. Estos archivos de QA no se agregan al runtime ni se presentan como archivos de main.

Estados locales: **L** = criterio lógico demostrado en suites exactas; **B** = prueba de navegador pertinente en cobertura congelada (no prueba física, ni implica por sí sola todo el criterio); **P** = parcial o contrato no resuelto; **A** = criterio aún ausente en código; **N** = evidencia insuficiente/UNKNOWN; **D** = documentación local actualizada. Una fila puede combinar estados. No son porcentajes de producción.

## P0/P1 y regresiones
| ID | Estado y criterio | Evidencia / pendiente |
|---|---|---|
|001 P0|L/P · saldo efectivo con evidencia confirmada; legado sin ancla no se reconstruye.|verify-bloque2-total-pasivos (dated statement across months, selected-book independence, provisional unanchored), verify-sprint1-saldo (200 patrimonios neutros exactos), simulador/escenarios owedAfterPayments, v16 browser 320/390/430 ancla y legado provisional; v22 verify-pasivos-browser PASS relacionado; ninguna de estas pruebas certifica anclas desconocidas.|
|002 P1|L/B · ACK perdido con edición posterior; prueba durable necesaria.|verify-sprint1-sync debt/budget dos escenarios; v22 verify-sync-browser, verify-storage-quota-browser y verify-sync-card-draft-browser PASS; prueba previa debt/budget/category y rechazo storage. No cubre nueva categoría concurrente sin identidad (058), ni caso sin historial/prueba.|
|007 P1|L/B · payout histórico sobreviviendo Quemada.|Pages+HTTP/SQLite #820; v22 verify-prop-payout-history-browser PASS.|
|115 P1 /117 P2|L · renombrar deuda o fila Fijo no despega pagos.|verify-renombrar-deuda-fijo ambos almacenes PASS.|
|116,121,122,123 P1/P2|L · rangos/APR, mínimo Próximos, etapas, filas/total Ya pagado con saldo efectivo.|verify-saldo-tras-pagos-pantallas PASS en lógica; navegador relacionado v22 verify-proximos-obligaciones-browser, verify-pasivos-browser. No extender a reglas históricas no probadas.|
|118 P2|L · atraso efectivo ≤ deuda pendiente; desconocido y manual no inventados.|verify-saldo-tras-pagos-pantallas cinco casos; marcas residuales 106 aparte.|
|119 P2|P/L · choque borrado deuda/pago o edición se rechaza sin perder evidencia.|verify-sync-merge PASS. No resolver históricamente sin decisión explícita.|
|120 P3|L/P · huella no tapa pago nuevo con identidad probada.|verify-fase3-borrar-deuda SQLite y Pages + #866. Legacy sin creationId incierto; nuevas altas corregidas en 071 (abajo).|
|124 P2|B · Retos al cambio de día: formulario intacto no bloquea, elección deliberada se conserva.|RED previo; 4/4 focales en 320/390/430 (vacío, fecha, periodo y espera), exactos v22 verify-dayclock-browser PASS 59.8s; cierre sin escrituras no solicitadas.|
|125 P2|L · no multiplicar futuro por cuatro barras.|verify-sprint1-alcanza-saldo:72–73 $100; src/simple/topes.js futureCounted.|
|126 P2|B · aviso homónimo en clásico.|Deudas.jsx:517–519 outsideSectionRisks como Pasivos; #845; relacionado v22 verify-aviso-otra-seccion-browser y verify-pasivos-browser PASS.|
|127 P3|L/B · nube no confirmada no alarga protección; aviso honesto.|verify-storage-safety L2-26 exact; settledSyncStatus ya no inventa ok, gracia visual solo copia reciente; v22 verify-hoy-real-browser, verify-storage-quota-browser y verify-sync-browser PASS relacionados.|
|128 P3|L/P · nombres hogar/Fondeo/previstos/recurrentes/banco conocidos ocultos.|verify-bloque2-nombres-fallos PASS v22. No certificar dato desconocido (074).|
|129 P3|L · seis pruebas independientes de fecha real.|AUD129_CLOCK.md, helper test-seed-clock.js, sexto fixture integrado, reloj externo dic2027 + v22 300/300; verify-dayclock-browser y verify-update-browser PASS. No prometer fechas arbitrarias no probadas.|

## P2 originalmente pendiente
| ID | Estado / criterio restante | Evidencia |
|---|---|---|
|012|L · Chase abono corriente, signo contradictorio rechazado.|#870, verify-sprint1-chase-pagos, AUD012 local y log exact.|
|**018**|P · essentials manual pendiente; no adivinar doble descuento.|verify-disponibilidad mismo libro no identifica intención. Falta contrato base/cobertura explícita.|
|019|L/B · recurrentes proyección/vistas/liquidez.|verify-recurring-forecast cinco PASS exactos (identidad, cobertura 1:1, calendario, 30/60/90, Cheque), no inferir por nombre, sin meses futuros. Cobertura relacionada v22 verify-proximos-obligaciones-browser / verify-cash-forecast-browser PASS.|
|**025**|A/P · última categoría borrada deja topes.|clientEntityApi.js:212–217 solo elimina metadata. Decidir aviso/desvincular/archivar explícito, no borrar automáticamente datos/referencias.|
|**027**|P · plazo mínimo corregido; cubreInteres mezcla efectivo con recurrente.|verify-sprint1-saldo/verify-deudas-saldadas; deudasStats.js expected=paid>0?paid:minPayment. Decidir distinguir pago actual y cuota futura.|
|031|L/B · ámbito local Semana y snapshot v2.|verify-fase5-semana-heroe + AUD-031 local scope, límite enero; widget/iPhone no físico.|
|032|L/B · topes/reglas por clave y conflicto conservado.|#825, verify-sync-setting-keys/datos-perdidos; v22 verify-sync-browser PASS. No confundir numeración distinta de homónimos deuda.|
|**035**|P · seis críticos browser + dos unitarios añadidos; resto gate manual.|verify-suites-registradas exact 488; browser-verify.sh seis críticos, run-verify.js client/import. Para otros la guardia aún cuenta gates manuales/package.json; decidir promover/listar excepciones.|
|036|L/B · Protección apunta editor settings.emergencyFund.|#835/#816, exact fondo centavos; v22 verify-fund-route-browser y verify-hoy-widgets-browser PASS relacionados.|
|040|L · compresión base confirmada reintento único ACK conservado.|verify-sprint1-sync cinco casos exactos, quota y recovery durable. Sin borrar modelo/backup; CAS cross-tab limitado.|
|042|L · Cobro/Semana/Liquidez misma obligación no vuelve medianoche.|verify-fase5-liquidez-medianoche exact.|
|043|B/L · error pantalla no destruye shell.|Screen ErrorBoundary ruta + recuperación local, verify-sprint1-salida-del-error; v22 verify-errores-browser y verify-fallos-browser PASS.|
|**044**|P · CSS safe-area/viewport mejorados, viewport-fit ausente.|index.html:5 sigue sin cover; notch/teclado/scroll en iPhone físico pendiente.|
|**046**|P · elimina segunda serialización Undo; no caché completa.|verify-undo exact AUD046; loadModel/statePayload recalculan. Perfil aislado antes de caché; no atribuir p95 compartido.|
|**047**|A · bloque inicial supera objetivo 900kB original.|v22-build.log index JS 1,706.64 kB, CSS 483.76 kB (gzip 546.10/84.30). Diferir experimento descartado poca ganancia.|
|**048**|A/decisión · guardia vigente no liga aprobación al HEAD.|Propuesta local AUD048 separada, excluida del candidato. Requiere autorización nuevo paso y check/protección real.|
|085|L · 4 días manual/banco posible, no autoeliminar.|verify-fase4-conciliacion-banco 18 casos exactos.|
|089|B/L · 7 días cruzan mes, no duplican transferencia.|#826, semana cruza mes, v22 verify-movement-cross-month-browser y verify-day-transfer-browser PASS.|
|090|B · editor/anchor de plan no reabre al guardar.|#822, v22 verify-anchor-continuity-browser y verify-workspace-continuity-browser PASS.|
|093|B/L · cambio tipo tarjeta confirmación/cancel/undo.|#828, accountKindChange y verify-account-kind-change-browser PASS v22.|
|099|B/L · exceso mensual cuenta semana de línea.|#829, verify-budget-overrun-browser PASS v22, presupuesto exacto.|
|102|L/B · cancelar edición no persistir ni marcar error.|verify-cancel-budget-rename exact, #833 y v22 verify-cancel-rename-browser PASS.|
|104|L/B · lote atómico Pages/HTTP, selección recuperada no reintento auto.|verify-fase4-lote-entero exact + transferencia identity v18; v22 verify-capture-atomicity-browser, verify-batch-recovery-browser y verify-reconciliation-batch-browser PASS.|
|105|L/B · unicidad mes civil y libros legacy intactos.|Pages+HTTP unicidad y v22 verify-month-civil-browser PASS.|

## P3 originalmente pendiente
| ID(s) | Estado / criterio | Evidencia / pendiente |
|---|---|---|
|**050**|P · esquemas legacy, tipos/nombres y longitudes.|Normalización/import/cálculos mejorados pero no prueba global todos modelos viejos. No recortar datos ambiguos.|
|051,053,055|L · día impulsivo común; 4 semanas acumuladas; previsto/apartado/restante.|verify-fase5-dia-impulsivo, verify-fase5-etapas-sobrante, verify-fase5-planificar-cuadra exact. Cadencia histórica quincenal no inferida.|
|054|L/B · anual gastos incluye deuda.|#837, verify-anual-mes; v22 verify-annual-spent-chart-browser PASS.|
|**057**|P/L · restore incompatible preserva hogar/revisión; no injerta historia.|verify-datos-perdidos cinco casos; v22 verify-datos-perdidos-browser exacto intacto PASS 53s tras timeout histórico 430px no reproducido: 7/7 caso 430 (prefijo + 5 focales + suite), copia 3 movimientos y hogar 8 intactos. Causa intermitente UNKNOWN. Contrato de Suscripciones/partialLinks, no mezclar versiones por heurística.|
|**058**|P/L · diagnostica y bloquea renombre; no dedupe por ID.|verify-category-settings-integrity exact, 3 dispositivos y ACK perdido; diagnóstico AUD058 integrado. Quitar ficha redundante explícita seguro; linaje requerido para sync.|
|060|L/B · total Capital incluye posiciones sin cuenta.|#827, inversión exacta; v22 verify-investment-allocation-browser y verify-balance-composition-browser PASS relacionados.|
|062,063|L/B · corte 5am y aviso milésimas correcto.|verify-horario-cierre, verify-bloque2-aviso-milesimas, iPhone no físico.|
|**066**|P/L · preflight UTF-8 >4MB sin envío y estimación JSONB.|verify-sprint1-sync exact; storage safety. No certificar near-limit backend real.|
|**068**|A · JSX/MJS/strictNullChecks fuera de chequeo.|tsconfig.check.json solo src/**/*.js y server/*.js. TS verde histórico no certifica esas rutas.|
|**069,079,082,083**|A/N · controles defensivos seguridad/privacidad widget y CSP.|Inspección estática: sin cambios función/migración/config en candidato (solo supabase/BACKEND docs), snapshot aún nominal. Revisión propietario, no ejecutar pruebas ofensivas ni producción.|
|**070,080**|P/N · legibilidad y tokens globales.|44px y móvil varias correcciones; falta barrido exhaustivo/textos/tokens y dispositivo físico.|
|071|L · altas SQLite generan identidad inmutable de 128 bits (el historial previo no se reconstruye).|server/index.js, verify-atraso-pago-marcado.js: 5 RED→30/30 GREEN + 6 suites adyacentes finales; recurrencia moderna mantiene identidad determinista, legado recibe identidad sólo al confirmar alta, ID numérico reutilizado no reutiliza identidad. RNG fijo simula colisión: ninguna escritura, transferencia completa se revierte; mutante sin barrera RED. Incluido en v22-unit.log. La primera suite recurring no arrancó servidor dentro del plazo; repetición intacta GREEN. Sin backfill/migración.|
|**074**|P/L · redacción campos conocidos y tokens comunes.|verify-bloque2-nombres-fallos y 128 exact; no certificar dato desconocido. Minimizar información.|
|**076**|A · semántica tabla ARIA captura lote.|Organizar.jsx:245– rows con inputs/select hijos directos. Corregir roles sin perder etiquetas, lector físico.|
|078|D · nota del candidato actualiza evidencia sin reescribir historial.|Esta nota y ledger de cobertura. El estado main sigue siendo histórico; al fusionar con autorización habrá que actualizar el estado publicado con el HEAD y checks reales.|
|081|P/B · Capital/editor continuidad mejorada; no cerrar seis exhaustive-deps.|#822, lint comparación permite problemas históricos.|
|**084**|A/decisión · código sin consumidor.|strategicScenarios.js solo test, listPanelRecords export aún existe. No borrar sin aprobación/evidencia.|
|088|L · local/cuota general separadas.|verify-storage-safety exact, #873; estimación explícita, no cuota física medida.|
|091,092,094|B/L · navegación anchor, retos no falso logro, AM/PM.|#822/#824/#832 y pruebas navegación/retos/hora; v22 verify-anchor-history-browser, verify-dayclock-browser PASS relacionados.|
|096,097,098|B/L · sobregiro signo, transferencias día únicas, comparación semana diaria.|#823/#831/#830, verify-day-transfer-rows exact + v22 verify-day-transfer-browser y verify-balance-composition-browser PASS.|
|103|B/P · renombre sigue vista, borrado avisa uso.|#846 + verify-fase4-metodo-vistas; verify-batch-method-browser y verify-batch-method-concurrency-browser PASS relacionados; sin evidencia específica de cada variante visual de methodLiteral. Quitar ficha no elimina filtro deliberadamente.|
|107,111,112|L/B · deuda saldo0 no incompleta; Excel % y AM/PM; preferencias vistas.|verify-fase5-deuda-saldada-completa, verify-bloque2-excel-formatos, verify-view-account-prefs exact; v22 verify-view-account-prefs-browser PASS relacionado; formato Excel permanece evidencia lógica.|
|113,114|B · historial sincronizado y motivo destino cuenta no confirmado.|#832/#838 y estructura previa; v22 verify-prop-payout-history-browser / verify-transfer-evidence-browser PASS relacionados.|

## Límites adicionales
- 106 base figuraba arreglado: el cap se corrigió #868, pero borrado/edición huérfana queda provisional y resolver meses descartados con marcas se bloquea. No reconstruir mínimos/meses históricos.
- Estrés opt-in anterior v16: 512×6 órdenes de merge y 156 semanas (38 cuentas, 24 deudas, 5.148 filas); evidencia separada, no sustituye compuerta exacta ni todos los ACK.
- PWA REUSE0 74s, REUSE1 63s, rollback 18s aprobados; 18 vistas offline, $42.75 una sola fila confirmada y preferencia conservada en rollback. No equivale a Safari/iPhone físico.
- No merge/deploy. NO-GO producción hasta autorización, validación física y verificaciones prepublicación de HEAD/CI/Pages; no inferir datos reales.

## Qué queda y qué no debe mezclarse con producción

| Prioridad / tipo | IDs y acción siguiente | Límite |
|---|---|---|
| Decisión contractual financiera | 001/018/025/027/057/058/074/106/119/120: evidencia faltante, cobertura salarial/essentials, tope huérfano, pago real vs esperado, conflictos o categorías homónimas, identidades y anclas históricas. | No reconstruir identidad, saldo, cadencia o meses por parecido. Confirmación explícita antes de eliminar datos o cambiar regla. Las advertencias no equivalen a completar el contrato. |
| Decisión del propietario / CI | 035,048,069/079/082/083,084. Revisar qué suites dejan de ser manuales, propuesta de aprobación ligada a revisión exacta, controles de seguridad/privacidad y código sin consumidor. | Nuevo protocolo de aprobación y cambios de alcance requieren consentimiento; propuesta AUD048 sigue separada. Sin pruebas ofensivas, cambios a nube o etiquetas reales. |
| Test físico / verificación operativa | 031/044/062/070/076/080 y todos los flujos visuales afectados: notch, teclado, texto ampliado, VoiceOver, scroll, foco, safe-area, PWA y restauración en iPhone. WebKit integrado UNKNOWN por dependencias del host. | 156/156 cobertura emulada no sustituye teléfono. 58 PR verdes no constituyen CI del integrado. Verificar HEAD y gates actuales, Pages y alcance autorizado antes de publicar. |
| Post-polish técnico local | 046 recálculo y 047 carga inicial, 050 modelos/tipos legacy, 066 límites reales, 068 TS JSX/MJS, 076 ARIA lote, 081 efectos, 103 métodos/copias. | Medir beneficio real y preservar regresiones: lazy de Cheque fue descartado, no reducir cobertura ni eliminar funciones sin evidencia. |
| Riesgos históricos no reproducidos | Datos perdidos 430px, dos clics de barrido clásico, observabilidad de cuadros motion. | Documentados y pruebas oficiales posteriores verdes. Causas de clics/timeout UNKNOWN; no declarar que desaparecieron definitivamente. |

Esta nota no sustituye veredicto de CI de una futura cabeza PR. La variante Suscripciones permanece separada del candidato central; no se reclama edición real ni integración nueva.
