# Listo para producción · checkpoints

Tarea del 30 dic 2026. Inicio 20:46 UTC, hora límite 01:46 UTC (31 dic).
Sin merge a main, sin deploy, sin migraciones, sin datos reales.

## Checkpoint 1 · ~21:05 UTC (≈20 min trabajados)

> Corrección: la primera versión de este checkpoint decía «22:08 UTC, 1 h 22 min». Era un error de reloj mío; la hora real era ~21:10.

- **Base:** main `65d7510` al empezar; `7ab2cb0` a las 22:00 (entraron PR de otras sesiones).
- **Línea base en `65d7510`:** `npm test` 249/249 suites, `npm run test:client` PASS, `npm run build:pages` PASS, `npm run calidad` ESLint 84 / TS 145 = main. Navegador: Chromium 136 (Chrome for Testing) porque la descarga de Playwright está bloqueada en este entorno.
- **19 mejoras históricas:** no hay una lista en el repo. Lo más cercano es el PR #687 («estabilización integral de las 19 mejoras», unido el 29 dic) y `docs/preview19-interaction-coverage.md` / `docs/stability-card-inventory.md`; no nombran cuáles 4 quedaron parciales. Limitación declarada.
- **Otras sesiones activas:** fase 2 de la auditoría (#768, `src/paycheck.js`, `src/cashForecast.js`), sprint I (#767, docs), Codex (#765, CSS de tarjetas). No toco esos archivos.
- **PR abiertos por esta tarea (borrador):**
  - #771 Gasto rápido: doble toque en Guardar ya no reabre la hoja vacía (fallo reproducido; prueba falla sin el cambio).
  - #772 Prueba de punta a punta del caso de $800 (PASS 390 y 320 px).
  - #773 «Quedan $180 · 40% usado» en vez de «40% del plan».
- **Caso de $800:** PASS. Libre $500 al empezar, tras pagar $120 (saldo $680, faltan $180) y tras pagar $180 (saldo $500, faltan $0); recargar y doble toque en Confirmar no duplican.
- **Siguiente acción:** exactitud en cambio de mes/año, meses con cinco cheques y vencidos; luego persistencia (dos pestañas, red caída).

## Checkpoint 2 · 21:29 UTC (43 min trabajados)

- **main:** `7ab2cb0` (incluye #768 de la fase 2, que cambia `src/paycheck.js`). El caso de $800 vuelve a pasar sobre esa main.
- **PR nuevos:** #774 (Gasto rápido: pagar un fijo ya no dice «Hoy no cabe sin pasarte · Mes 140 %»; prueba falla sin el cambio) y #775 (fallo intermitente de CI en `navModeBrowserCases.mjs:83`, visto en el PR #772; pasa 3/3 en local).
- **#771:** CI rojo por `verify-motion-polish-browser.mjs`: tocaba el + al instante del guardado y la guarda nueva lo ignoraba. Ajustada la prueba (espera 450 ms), sin cambiar aserciones.
- **#772:** CI rojo solo por el fallo intermitente de #775. No pude relanzar el job: la API devuelve 403 para esta sesión.
- **Exactitud:** cambio de año (30 dic → cobro 1 ene), enero con cinco viernes (4 cheques por cobrar + el del día), vencido sin pagar y vencido parcial: cifras correctas en centavos.
- **Persistencia:** `verify-multitab`, `verify-sync`, `verify-retained-cross-tab`, `verify-batch-method-concurrency`, `verify-sync-card-draft` en verde (nube simulada). No hay Supabase de ensayo: crear una rama de Supabase cuesta dinero y la tarea prohíbe gastos.
- **Anchos:** 20 pantallas × 320/390/430/768/1440 px: sin scroll lateral, sin importes cortados (también con importes ×1000). Los importes fuera de pantalla están en tablas con scroll horizontal propio.
- **Abierto, sin arreglar aquí:** PF-AUDIT-106 (P1) reproducido en `7ab2cb0`: pagar $300 de $600 atrasados desde la hoja «Pagar» deja «atrasada · 2 meses · $0» y Cheque no aparta los $300. Arreglarlo bien exige un dato nuevo en la deuda (qué pago ya bajó los meses), que toca SQLite, validación de la nube e importación. AUD-038 / PF-AUDIT-019 (P2): los recurrentes no se descuentan en «Para gastar».
- **Siguiente acción:** integrar #771–#775 en una rama temporal y correr build, `npm test`, cliente, navegador completo, backend y migration-guard.

## Checkpoint 3 · 21:58 UTC (1 h 12 min trabajadas) · cierre

- **Candidato:** `claude/prod-candidato-integrado` `dcf0ccc` = main `9e44ded` + #771–#775. CI completa en verde (PR #778, no unir). En local: `npm test` 250/250, cliente, builds, calidad, 12 recorridos críticos y auditoría móvil.
- **Nuevo:** el caso de $800 corre en 320/390/430/768/1440 px y con dos pestañas (la de Pagos fijos se actualiza sola y ofrece $180).
- **CI de los PR:** #772–#775 en verde; #771 en rojo solo por `verify-update-browser.mjs` (intermitente; pasó en el candidato con el mismo código).
- **Veredicto:** NO-GO por PF-AUDIT-106 (P1) y AUD-032 (P1) abiertos. Detalle en `informe.md`.
- **Punto de reanudación:** el prompt al final de `informe.md`.

## Checkpoint 4 · 22:40 UTC (≈2 h trabajadas) · PF-AUDIT-106

- **Decisión de Axcel (22:01 UTC):** opción B, guardar qué pago ya bajó los meses de atraso.
- **Hecho:** PR #787. La deuda guarda `overdueApplied` (qué pago y cuánto bajó meses); el motor y Cheque no restan esa parte otra vez. Con 4 × $150 y un pago de $300 desde «Pagar»: $300 atrasados y Cheque aparta $300 (antes $0 y nada). Sin migración en la nube; en SQLite local, columna nueva `overdue_applied`.
- **Pruebas:** suite nueva `verify-atraso-pago-marcado.js` (falla sin el cambio), check nuevo en `verify-pago-browser.mjs`; `npm test` 251/251, cliente, builds, calidad y 11 recorridos de navegador en el candidato `d2fc41a`.
- **Veredicto:** sigue NO-GO solo por AUD-032 (P1, decidido, lo implementa el bloque 2 del sprint en otra sesión) y la prueba en iPhone.

## Checkpoint 5 · 31 dic, 10:20 UTC (≈2 h 40 min trabajadas) · AUD-032 y veredicto

- **Revisión de la noche:** main solo trajo #785 (CSS de iPhone). Mis PR (#771–#775, #787) aplican limpio sobre main. Nadie construyó AUD-032 (el sprint I solo lo anotó en #767).
- **Hecho:** PR #793 (AUD-032). Solo la sección «Deuda» cuenta como pago; Pasivos y Deudas avisan de los movimientos de otra sección con el nombre de la deuda. La semilla pasa de $745 a $175 pagados.
- **Candidato:** `7094935` = main `7e8b649` + 7 PR. CI completa en verde; 251/251 y 13 recorridos de navegador en local.
- **Intermitente:** `verify-update-browser.mjs` falló en la CI de #793 (paso «Sin internet»); pasó en el candidato con el mismo código. Dicho una vez en #793.
- **Veredicto:** GO condicionado a la prueba en iPhone (lista en `informe.md`). AUD-004, que `hallazgos.md` marca abierto, ya está corregido en main.

## Checkpoint 6 · 31 dic, 15:40 UTC · lista del iPhone imitando un iPhone

- `main` avanzó a `8788f96`: entraron #772, #773, #775, #783 y #797 (AUD-032 con «Deuda» y «Fijo»); #793 se cerró. Candidato #778 rehecho sobre `main` + #771, #774, #787 y #811: `npm test` 255/255, cliente, build, calidad sin problemas nuevos y guardia de migraciones en verde.
- WebKit encontró dos fallos reales: el doble toque en Safari (arreglado en #771, `ae00c61`) y la pantalla que no cambiaba si la URL cambiaba justo al recargar (#811, prueba que falla sin el arreglo).
- Con los dos arreglos, en WebKit pasan los puntos 1, 2, 3, 4, 5, 7 y 8; el 6 solo falla por la herramienta de prueba.
- Volver a correr el job de #793 dio 403; #793 ya no hace falta.

