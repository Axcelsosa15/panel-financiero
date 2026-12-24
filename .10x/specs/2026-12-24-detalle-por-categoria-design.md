# Detalle por categoría en Presupuesto › Límites

**Aprobado por Axcel:** 24 dic 2026 · **Tema:** `detalle-por-categoria`

## Problema
Presupuesto compara plan contra gastado solo en el mes activo, y las tendencias
separan fijo y variable. No se puede ver si una categoría sube o baja.

## Qué se ve
En Límites, cada categoría tiene «Ver detalle». Abre ahí mismo, una a la vez:
1. **Comparación** con el mes anterior hasta el mismo día.
2. **Últimos 6 meses**: una barra por mes y el promedio de los meses anteriores.
3. **Los 5 gastos más grandes** del mes, con la misma fila editable de Movimientos.

## Reglas
- Cada gasto cuenta en el grupo que le asigna `assignToBudget` (`server/finance.js`).
  Con una sola línea del mes, el total es idéntico a su «Gastaste».
- El detalle es de la categoría, no de la línea: si está partida por semanas o
  repetida, suma todas y lo dice.
- «Mismo día»: en el último día del mes se compara contra el mes anterior
  completo. Un mes activo ya cerrado se compara completo; uno futuro, no.
- Los gastos sin fecha no entran en la comparación, y se avisa cuántos son.
- Promedio: solo meses anteriores con gastos. Un mes sin nada anotado es «Sin
  datos», no $0. Con menos de 3 meses se avisa que es poco.
- Si el mismo mes existe en Plan y en Historial, manda Plan si tiene gastos.

## Fuera de alcance
Hoy (PR #267 abierto), «Límites por semana», la vista clásica, ahorro y deudas,
exportar. No cambia cálculos, datos guardados, sincronización ni Supabase.
