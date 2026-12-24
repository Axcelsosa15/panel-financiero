# Datos que se pueden perder (11-17)

Diseño: la tabla de Axcel del 24 dic 2026 se tomó como diseño aprobado.

- **11** La regla de quién gana no cambia. Se guarda y se enseña lo descartado (ADR-002).
- **12** Restaurar es un intercambio: lo de ahora ocupa el lugar del respaldo.
- **13** Si se anotó algo durante la restauración, no se pisa: se deja a la unión normal.
- **14** Se descarga el texto tal cual; no se intenta reparar.
- **15** Solo se mudan las copias (ADR-001).
- **16** Se pide `rev`; el hogar se baja solo si cambió.
- **17** Ya estaba en #256. Aquí, la foto de deshacer se pone al día con lo que baja.
- **18** Va aparte: es una migración y al unirse toca el Supabase real.
