# Relevo
- Revisar: `conRespaldo` y `restoreBackup` (clientStore.js), `restoreCloudVersion` (cloud.js) y `src/copiasDb.js`.
- Unir solo con `verify` en verde. Revertir el PR es seguro para el hogar vivo; las copias ya mudadas a IndexedDB dejarían de verse en la versión vieja.
- Falta probar en un iPhone real.
- **detalle-por-categoria:** revisar `src/simple/categoriaDetalle.js` contra `assignToBudget` (`server/finance.js`). Revertir el PR es seguro: no guarda datos.
- **historial-de-patrimonio:** siguiente paso, la gráfica en Patrimonio › Balance leyendo `settings.patrimonioMensual`, cuando haya un mes cerrado. Revertir el PR 270 deja el ajuste guardado, sin efecto.
