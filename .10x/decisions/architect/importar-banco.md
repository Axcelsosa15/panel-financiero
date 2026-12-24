# Importar del banco
- Decisión: ADR-005. Sin migración ni red nueva.
- `src/banco/csv.js` lee el archivo, `src/banco/clasificar.js` compara con el hogar y `src/banco/aplicar.js` escribe. Ninguno toca la pantalla ni el almacén.
- Si algo no cuadra al guardar (otro aparato cambió el hogar), no se guarda nada y se pide revisar otra vez.
