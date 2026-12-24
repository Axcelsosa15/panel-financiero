# Importar del banco
- Hecho: `src/banco/` (leer, comparar, aplicar), `server/bankTxn.js`, `api.importBank()`, pantalla `src/simple/ImportarBanco.jsx` dentro de Varios gastos.
- `mergeModels` quita la fila repetida que entró en dos aparatos. Si quitarla se llevara la otra mitad de una transferencia, deja las dos.
- Enlazar no toca las notas: son parte de la evidencia de los duplicados ya excluidos, y cambiarlas los volvía a contar.
- Conciliación no llama duplicado a dos filas distintas del banco en la misma cuenta.
- Las columnas corregidas se recuerdan solo en ese aparato, no en la nube.
- El servidor local no lo tiene (TD8).
