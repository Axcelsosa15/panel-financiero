# Panel financiero · guía Cheque (main)

## Qué se construyó

La unidad de decisión es el cheque semanal. El panel responde cuánto se puede gastar antes del próximo cobro, cuándo faltará liquidez y cuánto cambia la deuda si se paga un extra. Los escenarios se calculan en memoria: no hacen transferencias, no registran pagos ni cambian la estrategia del hogar.

## Integración en `main` (sin Supabase Auth)

- Persistencia: dual storage intacta — Express/SQLite local + Pages `clientStore`/localStorage.
- Auth: ninguna. No depende del PR #34 ni de revisiones en la nube.
- Semilla y goldens: Total Pagado **$175** (desde AUD-032; antes $745), Debt-Free **Jul-2029** (no vaciar `server/seed-data.json`).
- UI: un ítem Flujo («Cheque») + enlace en Panorama; sin sobrecargar la torre.

## Piezas

- Ruta `#/cheque` en `src/App.jsx`. `src/navGroups.js` marca `Ch` dentro de Flujo. Acceso también desde Panorama y términos en `src/commandItems.js`.
- `src/pages/Paycheck.jsx` + `src/paycheck.js` (centavos enteros). Sugiere solo banco y efectivo.
- `src/debtScenarios.js` usa `orderDebts` / `simulate` de `server/finance.js` (sin tope de 15; Híbrida = menor saldo, luego APR).
- `src/financialHealth.js` cobertura de emergencia + auditoría (solo lectura).
- Pruebas: `server/verify-paycheck.js`, `verify-scenarios.js`, `verify-health.js` (fixtures aislados; no tocan localStorage ni la semilla).

## Pruebas

```sh
npm ci
npm test
npm run test:client
npm run build
npm run build:pages
```

## Crédito

Port de las features de [PR #46](https://github.com/Axcelsosa15/panel-financiero/pull/46) (Codex / `codex/phase3-paycheck`) sobre `main`, sin la dependencia de auth/cloud del #34.
