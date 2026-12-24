# Detalle por categoría
- Diseño: `.10x/specs/2026-12-24-detalle-por-categoria-design.md`. Decisión: ADR-003.
- `categoriaDetalle.js` (puro) calcula; `CategoriaDetalle.jsx` pinta; `Organizar.jsx` solo abre y cierra.
- Se calcula al abrir una categoría. No guarda nada ni toca `finance.js` o Supabase.
