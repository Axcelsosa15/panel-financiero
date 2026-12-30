# Hallazgos nuevos durante las correcciones del sprint I

### La prueba de actualización real falla por carrera desde #710: cuenta archivos que la app precarga en segundo plano
- Categoría: testing
- Severidad: P2
- Estado: Confirmado (CI de #717, shard 2)
- Archivo: server/verify-auto-update-real-browser.mjs:83 (`fingerprintPage` cuenta todo `<script>`/`<link>` de assets); src/paginasDiferidas.js:19-21 (precarga en `requestIdleCallback`)
- Evidencia: job 163343777895 de #717: `actual 'assets/EmptyState-…|assets/PanelWorkspace-…|assets/Resumen-…|…|assets/index-….css|assets/index-….js'` vs `expected 'assets/index-….css|assets/index-….js'` en la línea 122. `main` 8d8fc2f y los demás PR pasaron la misma prueba.
- Causa raíz: la huella de la página incluye los `<link>` que Vite añade al precargar las pestañas diferidas; su orden frente a la medición depende del tiempo libre del navegador.
- Impacto: `verify` puede salir rojo en cualquier PR sin relación con el cambio; tienta a relanzar o a saltar la prueba.
- Solución propuesta: contar solo los archivos de entrada de A o B (los de su index.html).
- Esfuerzo: S
- Criterio de aceptación: la prueba compara solo entradas; sigue fallando si la página corre la build equivocada. PR #722.
