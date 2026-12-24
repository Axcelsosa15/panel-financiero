# Qué se construyó

| # | Dónde |
|---|---|
| 11 | `src/sync/merge.js` (anota), `src/sync/choques.js`, `AvisoChoques.jsx`, `textoChoque.js`, `clientApi.resolveSyncConflict` |
| 12 | `clientStore.js`: `conRespaldo`, `restoreBackup` |
| 13, 16 | `src/sync/cloud.js`: `restoreCloudVersion`, `fetchRev`, `runOnce` |
| 14 | `readDamagedText`, `CopiaDanada.jsx`, `downloadDamagedCopy` |
| 15 | `src/copiasDb.js` |
| 17 | `clientStore.js`: `fotoSobre` |

Se añadió a lo pedido: el botón «Usar» del aviso de choques.

Deuda que queda:
- Con los datos dañados se puede descargar la copia, pero no hay forma de seguir en ese aparato sin borrar los datos del sitio.
- Los topes por categoría chocan como lista entera, no uno por uno.
- El hogar vivo y la base de la sincronización siguen en localStorage.
