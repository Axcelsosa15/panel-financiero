# Las 30 mejoras que más ayudan al flujo del panel

Actualizado: 25 dic 2026

## Cómo leer esta lista

- **Orden:** primero lo que más toques o vueltas te ahorra cada día por menos trabajo.
- **Esfuerzo:** S = una tarde · M = uno o dos días · L = una semana o más.
- **Confianza:** \[Seguro\] lo vi en el código o en la auditoría · \[Probable\] leído en el código, sin probarlo en un iPhone · \[Suposición\] depende de cómo usas el panel.
- **En curso:** ya hay un PR o una tarea que lo cubre. No hay que empezarlo otra vez.
- **Fuente:** el código de `main` del 25 dic (commit `5628b99`), `AUDITORIA.md`, `TECH_DEBT.md`, `docs/plan-rediseno.md` y `docs/notificaciones-ritmo.md`. El panel no guarda datos de uso, así que el orden sale del código y de tu rutina, no de medir qué tocas más.

* **Tipo:** «Por dentro» es lo que el panel hace sin que se vea (cálculos, reglas, sincronización, revisiones, automatizaciones); «Pantalla» es lo que tocas. La mitad de la lista es por dentro.

## La lista

| # | Mejora | Tipo | Por qué ayuda al flujo | Esfuerzo | Estado |
| --- | --- | --- | --- | --- | --- |
| 1 | **Plantillas de gasto de un toque** en el + (gasolina, almuerzo) | Pantalla + por dentro | Anotar es lo que más repites; el + tiene 13 campos y solo recuerda las categorías frecuentes, no un gasto entero. \[Probable\] | S | Nuevo |
| 2 | **Hora del aviso de cierre configurable por día de la semana** | Por dentro | La función de avisos manda el cierre fijo a las 9 PM, que no sirve a quien termina el día más tarde. [Seguro] el horario | S | Nuevo |
| 3 | **Reglas de categoría por comercio:** «Sunoco» queda como Gasolina sola, al anotar y al importar el banco | Por dentro | Importar banco ya empareja con lo anotado, pero la categoría la eliges tú cada vez. \[Probable\] | M | Nuevo |
| 4 | **Pagos fijos que se anotan solos** como previstos cada mes | Por dentro | Dejas de copiar la renta y los mínimos a mano. \[Probable\] | M | Nuevo |
| 5 | **Confirmar antes de borrar** y un Deshacer que sobreviva a cerrar la app | Por dentro + pantalla | Un toque equivocado borra; Deshacer se pierde al cerrar la app (TD9). \[Seguro\] | M | Nuevo |
| 6 | **Toca una cifra y ve de dónde sale** | Por dentro + pantalla | Confías en el número sin ir pestaña por pestaña. | M | **En curso:** PR 294 |
| 7 | **Ver los fallos de la app desde Más** | Por dentro | Si algo se rompe en el iPhone lo ves sin abrir Supabase. | S | **En curso:** PR 296 |
| 8 | **Mes nuevo automático el día 1**, con los límites del mes anterior copiados | Por dentro | Hoy el mes se crea al anotar el primer gasto, pero los límites se arman otra vez. \[Suposición\] | M | Nuevo |
| 9 | **Sumas en centavos** también en el Simulador, Día y Semana | Por dentro | Presupuesto y deudas ya suman en centavos; ahí todavía pueden salir centavos de más o de menos (TD20). \[Seguro\] | S | Nuevo |
| 10 | **Categorías ligadas por id**, no por nombre | Por dentro | Renombrar una categoría no alcanza otras secciones (B7). \[Seguro\] | M | Nuevo, trae migración |
| 11 | **Herramientas nueva:** buscar, fijar, todas juntas, y lo que el panel hace por dentro con su estado | Pantalla | Hoy Herramientas abre directo en Categorías y no muestra Simulador, Panorama ni Etapas, ni dice si la sincronización o el respaldo van bien. \[Seguro\] | S | **Este PR** |
| 12 | **La nube rechaza meses huérfanos**, como ya rechaza montos y fechas raros | Por dentro | Hoy solo los avisa (M9). \[Seguro\] | S | Nuevo, trae migración |
| 13 | **Sincronizar widgets de Hoy, colores y fijadas** entre teléfono y computadora | Por dentro | Todo eso vive solo en cada aparato (B17), así que ves dos paneles distintos. \[Seguro\] | M | Nuevo |
| 14 | **Repartir el cheque en un toque** según el plan de Cheque | Por dentro + pantalla | El día de cobro es el de más decisiones; el plan y el movimiento van por separado. \[Suposición\] | M | Nuevo |
| 15 | **Ver cuánto te queda hoy antes de guardar un gasto** | Pantalla | Frena la compra por impulso en el momento. \[Suposición\] | S | Nuevo |
| 16 | **Aviso a la hora en que más gastas por impulso** | Por dentro | Usa el patrón de «A qué hora gastas» para avisarte antes, no después. \[Suposición\] | M | Nuevo, después del PR 295 |
| 17 | **Widgets «En qué se va el mes» y «A qué hora gastas»** | Pantalla | Ves tu patrón donde ya miras. | S | **En curso:** PR 295 |
| 18 | **Linter, revisión de tipos, documentos base y revisar dependencias** | Por dentro | Menos regresiones entre los PR de los agentes (TD11, TD24). | M | **En curso:** tarea del nivel 5 |
| 19 | **Una sola capa de reglas** para la app y la versión local | Por dentro | Hoy cada regla de guardado se escribe dos veces (TD8). \[Seguro\] | L | Nuevo |
| 20 | **Contadores en las pestañas** (Pendientes sin categoría, Pagos fijos sin pagar) | Pantalla | Ves qué falta sin abrir cada pestaña. \[Probable\] | S | Nuevo |
| 21 | **Acciones en el buscador:** «anotar 12 comida», «pagar Discover» | Por dentro + pantalla | La lupa solo te lleva a pantallas y datos (#165, #204). \[Seguro\] | M | Nuevo |
| 22 | **Atajo del iPhone que abre el + con el monto puesto** | Pantalla | Anotas desde la pantalla de inicio; los widgets de Scriptable hoy solo leen. \[Probable\] | M | Nuevo |
| 23 | **Ensayar la restauración con tu respaldo real** | Por dentro | El ensayo ya existe (`docs/RESTAURAR.md`), pero nunca corrió con tus datos. \[Seguro\] | S | Paso tuyo |
| 24 | **Partir los archivos de más de 1.200 líneas** donde vive el dinero | Por dentro | Cada cambio de cálculo es más fácil de revisar y probar (TD12). \[Seguro\] | L | Nuevo |
| 25 | **Revisión semanal guiada del domingo** | Pantalla | Pendientes, límites y semana en un recorrido, en vez de 4 pestañas. \[Suposición\] | M | Nuevo |
| 26 | **Registrar un payout o gasto de fondeo desde el +** | Pantalla + por dentro | El ingreso de fondeo entra por Fondeo, lejos de donde se anota lo demás. \[Probable\] | M | Nuevo |
| 27 | **«Tus datos» en un solo lugar** (Ajustes) | Pantalla | Siguen repartidos entre Guía, Más y Ajustes (B5). \[Seguro\] | S | Nuevo |
| 28 | **Rutas con nombre claro** (`/detalle` → `/movimientos`), sin quitar las viejas | Por dentro | Los enlaces y el buscador dicen lo que abren (B6). \[Seguro\] | S | Nuevo |
| 29 | **CSS por pantalla** en vez de dos archivos gigantes | Por dentro | Cada arreglo visual deja de romper otro (TD10). \[Seguro\] | M | Nuevo |
| 30 | **Quedarte con una sola apariencia** (Actual, V3, Patrimonial, vidrio) | Pantalla | Cuatro apariencias son cuatro paneles que probar y aprender (TD13). \[Probable\] | L | Decisión tuya |

También en curso, fuera de los 30: la tarea del fondo y la profundidad del diseño.

## Fuera de la lista, pero primero

Dos pasos no son de flujo, pero pesan más que todo lo de arriba, y solo tú puedes darlos:

- **Proteger `main` en GitHub** exigiendo `verify`, `backend` y `migration-guard` (TD2). Hoy se puede unir un PR en rojo. \[Seguro\]
- **Cerrar el registro de cuentas nuevas en Supabase** (TD6). \[Seguro\]

## Qué necesita cada una para escalar

Las 30 se apoyan en seis bases. Si se construye la base primero, cada mejora es una pieza nueva y no un parche en archivos gigantes.

| Base | Qué es | Mejoras que dependen de ella |
| --- | --- | --- |
| **A. Una sola capa de reglas** | Las reglas de guardado, montos, fechas y categorías en un módulo (`src/reglas/`) que usan el navegador y la versión local, con su espejo en SQL para la nube | 1, 3, 4, 5, 8, 9, 10, 12, 19, 26 |
| **B. Módulos por tema** | `server/finance.js` y `src/clientStore.js` partidos en movimientos, presupuesto, deudas, metas y cuentas, sin cambiar lo que calculan, con la suite en verde en cada paso | 4, 8, 9, 14, 24 (y hace más fáciles 1, 3 y 19) |
| **C. Registro de herramientas** | Cada herramienta es una entrada en un catálogo; la página, el buscador y «Más» leen del mismo registro. Agregar una no toca el núcleo | 11, 16, 21, 22, 25 |
| **D. Preferencias en la nube** | Widgets de Hoy, colores, fijadas y plantillas guardados en `settings`, con versión, como el resto del modelo | 1, 13, 30 |
| **E. Automatizaciones en un solo reloj** | Todo lo que pasa solo (avisos, pagos fijos, mes nuevo) en la función de avisos y su reloj, con una regla por archivo y una prueba por regla | 2, 4, 8, 16 |
| **F. Migraciones con permiso** | Lo que cambia la forma de los datos pasa por `migracion-aprobada` y solo se une con tu sí | 10, 12, y D si sube a la nube |

Las que no están en ninguna base son de pantalla y no dependen de otra cosa: 6, 7, 15, 17, 18, 20, 23, 27, 28, 29.

## Para Codex

Dos carriles que no tocan los mismos archivos. Claude toma el carril de pantalla; Codex toma el de por dentro. Copia el bloque y pégalo en Codex.

```markdown
Proyecto: panel-financiero (Axcelsosa15/panel-financiero). Lee AGENTS.md y CLAUDE.md antes de nada.

Tu carril: lo que el panel hace por dentro. En este orden, un PR por punto:
1. (24) Partir server/finance.js y src/clientStore.js en módulos por tema (movimientos, presupuesto, deudas, metas, cuentas). Cero cambios de comportamiento; npm test en verde en cada commit.
2. (19) Crear src/reglas/ con las reglas de montos, fechas y guardado que hoy están repetidas en el servidor local y en el navegador. Ambos las importan de ahí.
3. (9) Sumas en centavos en el Simulador, Día y Semana.
4. (4) Pagos fijos que se anotan solos como previstos cada mes.
5. (8) Mes nuevo automático el día 1 con los límites del mes anterior.
6. (2) Hora del aviso de cierre configurable por día de la semana (hoy es 9 PM fijo), en la función ritmo-push.
7. (3) Reglas de categoría por comercio (al anotar y al importar el banco).
8. (12) La nube rechaza meses huérfanos (migración).
9. (10) Categorías ligadas por id (migración).

No toques: src/simple/, src/herramientas/, src/master/, ningún .css. Ese es el carril de Claude.
Reglas: un PR en borrador por punto; nunca unas a main, eso lo hace Claude. Antes de entregar, rebasa sobre main y reporta en el PR: rebasado (sí/no), verify, backend, migration-guard, pruebas corridas, Antes y Ahora, y riesgos. Nunca desactives ni saltes una prueba. Un PR con migración cambia el Supabase real al unirse: no pongas la etiqueta migracion-aprobada; esa la pone Axcel.
```

Carril de Claude, en orden: 11 (PR 301), 1, 20, 15, 5, 27, 28, 21, 22, 25, 26, y las que ya están en curso (6, 7, 17, 18). La 13 y la 30 esperan a que termine el carril de Codex, porque tocan `settings` y la forma de los datos.

## Lo que hace el PR 301 (punto 11)

En el [PR 301](https://github.com/Axcelsosa15/panel-financiero/pull/301), en borrador. Cada herramienta y cada función de «Por dentro» es una entrada en `src/herramientas/`, así que agregar una no toca la página (base C).

- **Herramientas abre en una pestaña nueva, «Todas»:** un buscador, las que fijas arriba, y todas las herramientas del panel agrupadas, incluidas Simulador, Panorama y Etapas, que viven en otros flujos.
- **«Por dentro»:** una sección con lo que el panel hace sin que se vea (sincronización, copias diarias, respaldo descargado, avisos, notificaciones, actualizaciones, reglas de montos, Deshacer). Cada una dice qué hace, cómo va en este aparato cuando se puede leer, y dónde se cambia.
- **No quita nada:** Categorías, Ajustes y Guía siguen en su pestaña, y todas las rutas viejas abren igual.
- **No toca cálculos, datos, sincronización ni Supabase:** solo lee el estado que ya existe. Lo fijado se guarda en ese aparato, como los widgets de Hoy.
