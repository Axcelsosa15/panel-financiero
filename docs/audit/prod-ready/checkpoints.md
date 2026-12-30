# Listo para producción · checkpoints

Tarea del 30 dic 2026. Inicio 20:46 UTC, hora límite 01:46 UTC (31 dic).
Sin merge a main, sin deploy, sin migraciones, sin datos reales.

## Checkpoint 1 · ~21:10 UTC (≈25 min trabajados)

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

## Checkpoint 2 · 21:55 UTC (1 h 09 min trabajadas)

- **main:** `7ab2cb0` (incluye #768 de la fase 2, que cambia `src/paycheck.js`). El caso de $800 vuelve a pasar sobre esa main.
- **PR nuevos:** #774 (Gasto rápido: pagar un fijo ya no dice «Hoy no cabe sin pasarte · Mes 140 %»; prueba falla sin el cambio) y #775 (fallo intermitente de CI en `navModeBrowserCases.mjs:83`, visto en el PR #772; pasa 3/3 en local).
- **#771:** CI rojo por `verify-motion-polish-browser.mjs`: tocaba el + al instante del guardado y la guarda nueva lo ignoraba. Ajustada la prueba (espera 450 ms), sin cambiar aserciones.
- **#772:** CI rojo solo por el fallo intermitente de #775. No pude relanzar el job: la API devuelve 403 para esta sesión.
- **Exactitud:** cambio de año (30 dic → cobro 1 ene), enero con cinco viernes (4 cheques por cobrar + el del día), vencido sin pagar y vencido parcial: cifras correctas en centavos.
- **Persistencia:** `verify-multitab`, `verify-sync`, `verify-retained-cross-tab`, `verify-batch-method-concurrency`, `verify-sync-card-draft` en verde (nube simulada). No hay Supabase de ensayo: crear una rama de Supabase cuesta dinero y la tarea prohíbe gastos.
- **Anchos:** 20 pantallas × 320/390/430/768/1440 px: sin scroll lateral, sin importes cortados (también con importes ×1000). Los importes fuera de pantalla están en tablas con scroll horizontal propio.
- **Abierto, sin arreglar aquí:** PF-AUDIT-106 (P1) reproducido en `7ab2cb0`: pagar $300 de $600 atrasados desde la hoja «Pagar» deja «atrasada · 2 meses · $0» y Cheque no aparta los $300. Arreglarlo bien exige un dato nuevo en la deuda (qué pago ya bajó los meses), que toca SQLite, validación de la nube e importación. AUD-038 / PF-AUDIT-019 (P2): los recurrentes no se descuentan en «Para gastar».
- **Siguiente acción:** integrar #771–#775 en una rama temporal y correr build, `npm test`, cliente, navegador completo, backend y migration-guard.
