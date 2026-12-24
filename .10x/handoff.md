# Relevo
- Revisar: `conRespaldo` y `restoreBackup` (clientStore.js), `restoreCloudVersion` (cloud.js) y `src/copiasDb.js`.
- Unir solo con `verify` en verde. Revertir el PR es seguro para el hogar vivo; las copias ya mudadas a IndexedDB dejarían de verse en la versión vieja.
- Falta probar en un iPhone real.
- **detalle-por-categoria:** revisar `src/simple/categoriaDetalle.js` contra `assignToBudget` (`server/finance.js`). Revertir el PR es seguro: no guarda datos.
- **historial-de-patrimonio:** siguiente paso, la gráfica con `historialPatrimonio(state)`, cuando haya un mes cerrado. Revertir deja el ajuste guardado, sin efecto.

## fondo-relieve
- Texto nuevo directo sobre el fondo del modo diario: agrégalo a la lista de `src/simple/relieve.css` o la prueba falla.
- Revertir el PR es seguro: solo queda una preferencia suelta en el dispositivo.

## importar-banco
- Revisar: `src/banco/clasificar.js` (qué se enlaza solo), `src/banco/aplicar.js` (qué se escribe) y `dedupeBankRows` (`src/sync/merge.js`).
- Revertir el PR es seguro: los movimientos importados se quedan como los demás. Sin la huella, volver a importar el mismo archivo los duplicaría.
- Siguiente paso: probar con un CSV real y añadir su formato a la prueba, con datos inventados.

## ritmo-una-formula
- Diseño: `.10x/decisions/architect/ritmo-una-formula.md`. Cualquier cifra nueva del día sale de `presupuestoRitmo`; no la vuelvas a dividir en otro archivo.
- `server/verify-ritmo-push-funcion.js` corre `index.ts` entero con Supabase y push falsos: prueba ahí los cambios de la función.
- Tras unir: desplegar `ritmo-push` (index.ts + reglas.js). Revertir el PR es seguro: no guarda datos.
