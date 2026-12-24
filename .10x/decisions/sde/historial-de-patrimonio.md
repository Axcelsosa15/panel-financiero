# Historial de patrimonio
- Se cierra en `clientApi.abrir()` (carga inicial y cambio de día), en `mutate()` y en la foto de deshacer, siempre antes del cambio.
- `state()` no escribe: la sincronización la llama a mitad de su trabajo y subiría de más.
- `historialPatrimonio(state)` calcula el efectivo de cada cierre; `accountEffect` se exporta de `finance.js` para no repetir la regla.
- Corregir: `clientApi.corregirCierre()` y `CierresPatrimonio.jsx`.
- Un cierre que falla no impide abrir ni guardar. El servidor local no lo tiene (TD8).
