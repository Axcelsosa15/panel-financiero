# Deuda técnica abierta

- **Actualizado:** 21 dic 2026, sobre `main` `10bbfb5`
- **Fuente:** [`AUDITORIA.md`](AUDITORIA.md). Aquí va solo lo que sigue **abierto**; lo arreglado está en la auditoría con su PR. El código entre paréntesis (M8, B15…) es el del hallazgo allá.
- **Orden:** primero lo que más daño puede hacer por menos trabajo.
- **Esfuerzo:** S = una tarde · M = uno o dos días · L = una semana o más.

Confianza: **[Seguro]** comprobado · **[Probable]** leído en el código · **[Suposición]** depende del uso.

## Prioridad alta

| # | Deuda | Impacto | Esfuerzo | Arreglo sugerido |
|---|---|---|---|---|
| TD1 | **Unir a `main` aplica migraciones en el Supabase real** (M16). La integración de Supabase con GitHub aplicó #168 sola, antes de pedir permiso. No hay base de prueba entre el PR y los datos reales. [Seguro] | Alto: una migración mala toca datos reales al instante. | M | Supabase Branching (o desconectar el despliegue automático) y un aviso del CI en todo PR que traiga archivos en `supabase/migrations/`. |
| TD2 | **`verify` no es un check obligatorio** (M20). `main` no está protegido; GitHub deja unir con el CI corriendo o en rojo (pasó en #152). Desde #206 el `verify` de `main` frena Pages, pero el código ya está en `main`. [Seguro] | Alto: código sin probar llega a `main`. | S | Proteger `main`: exigir `verify` y `backend` en verde. Solo lo puede hacer el dueño del repo, en Settings › Branches. |
| TD3 | **La unión sin «base» duplica y revive filas** (M8). Si el navegador se llena, `writeMeta` guarda `base: null` (`src/sync/cloud.js:138`) y la siguiente unión duplica lo editado y revive lo borrado. [Seguro] | Alto: datos duplicados o borrados que vuelven, sin aviso. | M | Sin base, no unir a ciegas: pedir «usar lo de la nube / subir lo de este aparato», o guardar la base aparte de lo pesado. Prueba con almacenamiento lleno. |
| TD4 | **La nube solo revisa forma e ids** (M9). `validate_model` acepta montos en texto, fechas imposibles, secciones desconocidas y meses huérfanos. [Seguro] | Alto: un cliente viejo o un import raro sube datos rotos. | M | Llevar a SQL las reglas de `fieldParsers` (monto numérico ≥ 0 con 2 decimales, fecha válida en su mes, `monthId` existente). Primero solo marcar, luego rechazar. Migración nueva, aplicada con el sí de Axcel. |
| TD5 | **Errores que no se ven** (M18). Sin `ErrorBoundary`, un error de pantalla deja la app en blanco; 4 `catch {}` vacíos (`Futuro.jsx` ×2, `TxnEdit.jsx`, `FinancialMap.jsx`). [Seguro] | Alto: un guardado que falla parece que funcionó. | S | Un `ErrorBoundary` arriba de cada armazón y un aviso en cada `catch`. |
| TD6 | **Registro de cuentas abierto en Supabase** (A13). [Seguro] | Medio: abuso de cuota; no expone datos (RLS). | S | Authentication › User Signups: apagar. Pendiente de Axcel desde el 21 dic. |

## Prioridad media

| # | Deuda | Impacto | Esfuerzo | Arreglo sugerido |
|---|---|---|---|---|
| TD7 | **Sin monitoreo de errores** (M19). [Seguro] | Medio: nadie se entera de los fallos en el teléfono. | S | Un reporte de errores gratis o una tabla `panel_errors` en Supabase que reciba `window.onerror` y el `ErrorBoundary`. |
| TD8 | **Dos almacenes con las mismas reglas.** El servidor local (`server/index.js` 1241 líneas, `server/finance.js` 1422) y el del navegador (`src/clientStore.js` 1443) repiten guardado y validación; la regla de montos hubo que hacerla dos veces (#166). [Seguro] | Medio: cada regla nueva se hace dos veces o los dos se separan. | L | Decidir si la versión local sigue viva. Si sí, una capa de reglas compartida; si no, dejar solo el almacén del navegador. |
| TD9 | **Borrar sin preguntar y Deshacer que no dura** (B1). [Seguro] | Medio: un toque equivocado borra para siempre. | M | Guardar la pila de Deshacer en `localStorage` y no vaciarla si lo que baja de la nube no toca lo borrado; o confirmar en esos cuatro. |
| TD10 | **CSS gigante que crece por el final.** `src/styles.css` 3907 líneas y `src/simple/simple.css` 2246; cada PR agrega su bloque al final y pisa reglas de arriba (así nació el botón + ilegible). [Seguro] | Medio: arreglos visuales que se rompen entre sí. | M | Un `.css` por pantalla (como `pages/*.css`) y los tokens de color en un solo archivo. |
| TD11 | **Sin linter, formateador ni tipos.** [Seguro] | Medio: errores de tipo (como el monto en texto que se concatenaba) solo los atrapan las pruebas. | M | ESLint + Prettier en el CI; `// @ts-check` con JSDoc en `clientStore.js`, `finance.js` y `sync/`. |
| TD12 | **Archivos de más de 1.200 líneas** (`finance.js`, `clientStore.js`, `server/index.js`), donde vive casi toda la lógica de dinero. [Seguro] | Medio: difícil de revisar y de probar por partes. | L | Partir por tema sin cambiar comportamiento, con la suite en verde en cada paso. |
| TD13 | **Dos interfaces en paralelo** (clásica y nueva), por decisión del ADR-001. [Seguro] | Medio: deuda aceptada; dos menús y el doble de pantallas que probar. | L | Revisar el ADR-001 cuando el diseño nuevo cubra todo. |
| TD14 | **Proyección anual sin pruebas** (B15): tasa de ahorro, tasa de deuda, tendencia y proyección. [Seguro] | Medio: es lo más parecido a una predicción que da el panel. | S | Una prueba con meses inventados y resultados fijos. |

## Prioridad baja

| # | Deuda | Impacto | Esfuerzo | Arreglo sugerido |
|---|---|---|---|---|
| TD15 | Pruebas de RLS incompletas (B16): falta escritura directa cruzada y 2 pruebas SQL fuera del CI. [Seguro] | Bajo: las reglas están bien. | S | Agregar el caso a `verify_backend_foundation.sql` y las dos pruebas al workflow `backend`. |
| TD16 | Textos viejos con «Plan» (B4): `GastoRapido.jsx:308`, `Rutina.jsx:34,72`. [Seguro] | Bajo: confunde. | S | Cambiar por «Presupuesto» o «Varios gastos». |
| TD17 | Elección de sincronización de un aparato nuevo escondida en Más (B2). [Seguro] | Bajo: nada sube mientras tanto. | S | Mostrarla arriba en Hoy. |
| TD18 | Pendientes: selector vacío sin enlace para crear categoría (B3). [Probable] | Bajo. | S | Enlace «Crear categoría» como en Gasto rápido. |
| TD19 | «Tus datos» todavía no está en Ajustes (B5); hay atajo en Más. [Seguro] | Bajo. | S | Bloque «Tus datos» en Ajustes que reuse el de Guía. |
| TD20 | Sumas con decimales flotantes (B9). [Seguro] | Bajo. | M | Sumar en centavos enteros. |
| TD21 | Categorías ligadas por nombre (B7). [Seguro] | Bajo. | M | Ligar por id con migración del modelo. |
| TD22 | Rutas que no dicen lo que abren (B6). [Seguro] | Bajo. | S | Alias con nombre sin quitar las viejas. |
| TD23 | Acomodo de pantallas y widgets solo por aparato (B17). [Seguro] | Bajo; puede ser a propósito. | M | Decidir si sube a la nube; si sí, guardarlo en `settings`. |
| TD24 | Documentos base que faltan (B18): PRD, ARCHITECTURE, DATABASE, TESTING, SECURITY, CHANGELOG. [Seguro] | Bajo: cada agente nuevo adivina. | M | Empezar por TESTING.md y DATABASE.md (ya hay material en `supabase/BACKEND.md` y `server/run-verify.js`). |

## Deuda aceptada (decidido, no se arregla por ahora)

- **Historial de git con la semilla vieja con datos personales** (A14). `main` usa datos inventados desde #121; reescribir el historial se dejó así el 17 dic.
- **Protección contra contraseñas filtradas apagada** (B11). Solo existe en el plan Pro de Supabase.
- **Dos interfaces** (TD13), por el ADR-001.
