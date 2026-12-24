# Historial de patrimonio
- Decisión: ADR-004. El dato vive en `settings.patrimonioMensual`; no hay migración.
- `src/patrimonioMensual.js` cierra, lee y une. `clientStore.js` lo llama antes de cada cambio; `sync/merge.js`, al unir.
