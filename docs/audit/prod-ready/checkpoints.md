# Listo para producción · checkpoints

Tarea del 30 dic 2026. Inicio 20:46 UTC, hora límite 01:46 UTC (31 dic).
Sin merge a main, sin deploy, sin migraciones, sin datos reales.

## Checkpoint 1 · 22:08 UTC (1 h 22 min trabajadas)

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
