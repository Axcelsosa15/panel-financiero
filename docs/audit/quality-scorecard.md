# Evaluación de calidad · Panel Financiero

- **Commit auditado:** `main` `a8a6fb86b0ffdd4f01b08573503414f7c6066248` (30 dic 2026).
- **Qué mide:** una nota de 0 a 100 por categoría, calculada solo con los 114 hallazgos de [`master-audit-100.md`](master-audit-100.md), y cuánto se puede confiar en esa nota según lo que se pudo revisar.

## 1. Resultado

| Categoría | Peso | P0 | P1 | P2 | P3 | Penalización | Nota | Confianza |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Matemática y cálculos financieros | 15 | 1 | 4 | 8 | 8 | 84 | **16** | Alta |
| Integridad y consistencia de datos | 10 | 0 | 1 | 13 | 4 | 51 | **49** | Alta |
| Lógica de negocio | 10 | 0 | 4 | 3 | 6 | 47 | **53** | Alta |
| Persistencia, sincronización y offline | 7 | 0 | 1 | 6 | 4 | 30 | **70** | Media |
| Integración entre módulos | 8 | 0 | 1 | 6 | 0 | 26 | **74** | Alta |
| UI/UX y calidad visual | 10 | 0 | 0 | 3 | 14 | 23 | **77 (provisional)** | Baja |
| Testing y manejo de errores | 4 | 0 | 0 | 4 | 1 | 13 | **87** | Alta |
| Seguridad y privacidad | 5 | 0 | 0 | 1 | 6 | 9 | **91** | Media |
| Responsive y móvil | 8 | 0 | 0 | 2 | 2 | 8 | **92 (provisional)** | Baja |
| Rendimiento | 8 | 0 | 0 | 2 | 0 | 6 | **94** | Media |
| Arquitectura y deuda técnica | 5 | 0 | 0 | 0 | 6 | 6 | **94** | Alta |
| Backend y Supabase | 10 | 0 | 0 | 1 | 2 | 5 | **95** | Alta |
| **Global (ponderado)** | **100** | | | | | | **68.2** | |
| **Global sin las dos provisionales** | 82 | | | | | | **64.8** | |

**Cómo leerlo.** El panel está bien construido por debajo: backend, arquitectura y pruebas sacan nota alta. **La exactitud financiera saca 16 de 100 y la integridad de los datos 49**, y eso es lo que más pesa en una herramienta de dinero. Tu filosofía del proyecto dice que la exactitud financiera va antes que la estética y la integridad antes que la velocidad, así que **el nivel de preparación lo pone esa nota y no el promedio**: hasta cerrar el P0 y los P1 de la fase 1 del [plan](remediation-roadmap.md), el panel no está listo para producción en su función principal.

Las notas de UI y de móvil son un techo, no una medida. Sin navegador solo se ve lo que el código deja ver, así que una revisión en el iPhone casi seguro baja esas dos notas.

## 2. Metodología

1. **Penalización por hallazgo, según severidad:** P0 = 20 · P1 = 8 · P2 = 3 · P3 = 1. La nota de una categoría es 100 menos la suma de sus penalizaciones, con piso en 0. Las sospechas y las optimizaciones cuentan igual que los confirmados de su severidad, porque la severidad ya refleja su alcance.
2. **Pesos de cada categoría:** los mismos del objetivo de la auditoría (Matemática 15, Lógica 10, Integridad 10, Backend 10, UI 10, Móvil 8, Rendimiento 8, Integración 8, Persistencia 7, Arquitectura 5, Seguridad 5, Testing 4). El global es el promedio ponderado.
3. **Confianza:**
   - **Alta:** cada hallazgo se reprodujo con datos inventados y el área se recorrió completa.
   - **Media:** hay partes que necesitan un navegador o un ajuste de despliegue que no está en el repo.
   - **Baja:** no se pudo medir en pantalla; la nota sale solo de leer el código.
4. **Qué no mide:** la nota cuenta problemas en lo que ya existe. No premia funciones ni castiga lo que falta por diseño (por ejemplo, Suscripciones todavía no tiene pantalla, y eso es a propósito). Tampoco sustituye la escala de madurez de 1 a 6 de `FRAMEWORK_VIBE_CODING.md`.
5. **Puntuación de cada hallazgo** (columna «Punt.» del informe): impacto financiero 30 % · integridad de datos 25 % · impacto funcional 20 % · frecuencia 15 % · experiencia 10 %. Cada dimensión va de 0 a 100 y el total es el promedio ponderado. Sirve para ordenar dentro de cada severidad, no entra en la nota de la categoría.

## 3. Qué sube cada nota

| Categoría | Qué la sube más |
|---|---|
| Matemática (16) | Fase 1 del plan: PF-AUDIT-001 con PF-AUDIT-022, luego PF-AUDIT-005, PF-AUDIT-008 y PF-AUDIT-106. Con esos cuatro arreglos sube a 60. |
| Lógica de negocio (53) | Fase 3, el filtro por sección: PF-AUDIT-003 y PF-AUDIT-010. Sube a 69. |
| Integridad (49) | PF-AUDIT-006 y PF-AUDIT-012 (importar banco) y PF-AUDIT-093 (tipo de cuenta). Sube a 63. |
| Integración (74) | PF-AUDIT-004. Sube a 82. |
| Persistencia (70) | PF-AUDIT-002, PF-AUDIT-013 y PF-AUDIT-032. Sube a 84. |
| UI y móvil (provisionales) | Abrir el panel en el iPhone y en un navegador con Chromium, y medir. |

## 4. Comparación con la auditoría anterior

La auditoría del 19 al 21 dic (`AUDITORIA.md`) dejó el panel en el nivel 3 de 6 de madurez. Esta auditoría no usa esa escala y no la contradice. Lo que agrega es que la parte más débil no era la que esa revisión miró (guardado, CI, migraciones), sino la matemática alrededor de las deudas, que las 210 pruebas en verde no cubren y que una de ellas fija mal (PF-AUDIT-022).
