# Arreglos y movimiento (24 dic 2026)

Aprobado por Axcel. Dos PR, sin tocar Supabase ni la forma de los datos.

## PR 1: arreglos

- **Deshacer sobrevive a recargar.** La foto se guarda en `sessionStorage`: es de esa
  pestaña y se va al cerrarla. Al volver solo se ofrece si los datos guardados son
  exactamente los que dejó la baja; si la nube u otra pestaña cambió algo, se descarta.
  Si no cabe, Deshacer sigue como antes, solo en memoria.
  - Se descartó `localStorage`: dejaría una copia completa del hogar en el aparato
    después de cerrar la app y le quitaría espacio a los datos y a sus respaldos.
- **`verify` en `main`: una cola por commit.** Con un solo grupo, GitHub guarda una
  corrida en espera y cancela la anterior aunque `cancel-in-progress` sea falso.
- **Totales de deudas en centavos exactos.** El interés del mes no se toca: sus partes
  no son centavos enteros.
- **«Plan» → «Presupuesto»** en los tres textos que quedaban.

## PR 2: movimiento

- Al quitar una fila, las de abajo suben hasta su sitio en vez de saltar.
- El mes entra desde el lado hacia el que vas.
- «Pagado» confirma con un gesto corto.
- Las barras se mueven con `transform`, no con `width`.

Reglas: solo `transform` y `opacity`, 200 ms o menos, nada con «reducir movimiento» y
ningún techo de rendimiento sube. Las cifras no «cuentan» hasta el total: enseñarían
montos falsos por un momento.
