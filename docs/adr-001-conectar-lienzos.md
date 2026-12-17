# ADR-001: Un solo registro de lienzos para conectar todas las pantallas

**Estado:** Decidido — **Opción B** (17 dic 2026). La Opción A queda documentada aquí para
cuando el coste por cambio vuelva a doler.
**Fecha:** 17 dic 2026
**Decide:** Axcel
**Alcance:** `src/navGroups.js`, `src/simple/routes.js`, `src/dataLinks.js`, `src/simple/links.js`, `src/commandItems.js`, `src/App.jsx`, `src/simple/SimpleApp.jsx`

> «Lienzo» en este documento = cada pantalla del panel (Mes, Pasivos, Cheque, Cuentas…), sea
> pestaña del diseño nuevo o página del panel completo.

---

## Contexto

Hoy hay **dos aplicaciones de navegación** sobre el mismo estado, y **cinco catálogos de enlaces**
que hay que mantener a mano y en sincronía:

| Catálogo | Archivo | Qué sabe |
|---|---|---|
| Menú clásico | `navGroups.js` (`NAV_GROUPS`, `FLAT_LINKS`) | 19 rutas viejas, su sala y su glifo de riel |
| Flujos nuevos | `simple/routes.js` (`FLOWS`, `FULL_VIEWS`, `RENAMED`, `IN_MAS`) | 25 pestañas y qué ruta vieja envuelve cada una |
| Ruta → componente | `App.jsx` (`pageFor`) | cadena de 20 `if` con regex |
| Conexiones laterales | `dataLinks.js` (`buildDataLinks`) | ~200 líneas de `if (onX) push(...)` sobre rutas viejas |
| Traducción + conexiones nativas | `simple/links.js` (`toSimplePath`, `nativeLinks`, `CONTEXT`) | vuelve a declarar enlaces para las pestañas sin ruta vieja |

Encima: **74 `href="#/…"` escritos a mano en 28 archivos** y **17 escrituras directas a
`window.location.hash`**.

El puente entre los dos mundos es un **interceptor de clics en el DOM**
(`keepInFrame`, `SimpleApp.jsx:70`): captura `a[href^='#/']`, traduce el destino y reescribe el hash.

### Lo incómodo primero

**El problema no son los enlaces: son los dos marcos.** Cualquier capa nueva de «enlaces más
suaves» sobre lo que hay se convierte en el sexto catálogo. Y el interceptor de clics tiene
una fuga concreta, no teórica:

```js
if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || ...) return;
```

[Certain] Desde el diseño nuevo, **⌘+clic, Ctrl+clic, clic central o «abrir en pestaña nueva»**
sobre cualquier conexión abre la ruta vieja sin traducir → `isSimpleRoute("/deudas")` es `false`
→ **la pestaña nueva se abre con el panel clásico completo**: otra cabecera, otro menú, otro diseño.
El usuario no pidió salir del marco y salió.

[Certain] La misma pantalla tiene **dos puertas de entrada con dos cáscaras distintas**
(`#/deudas` y `#/plan/pasivos`). `docs/plan-rediseno.md` lo dice explícito: «las rutas viejas
siguen abriendo el panel completo como siempre». Eso era correcto como estrategia de migración
barata; como estado final es lo que hace cara para siempre la conexión entre lienzos.

### Lo que cuesta hoy, medido

| Operación | Archivos a tocar |
|---|---|
| Añadir un lienzo | hasta 5 de código + 3 de pruebas (`verify-mapa`, `verify-data-links`, `verify-simple-links`) |
| Renombrar una ruta | búsqueda global sobre 74 `href` literales |
| Cambiar una conexión | 2 catálogos (`dataLinks.js` y, si la pestaña es nativa, `links.js`) |

[Likely] Los catálogos están hoy **sincronizados de verdad** — las pruebas lo sostienen. El daño no
es que esté roto: es el coste por cambio y la fuga del marco.

---

## Decisión tomada

**Opción B: tapar la fuga, conservar los dos marcos.** Axcel eligió no unificar la navegación:
el panel clásico sigue siendo una cáscara paralela. Lo implementado está en la sección
«Qué se hizo (Opción B)» al final.

Al implementarla salió a la luz que **la fuga era más ancha de lo que decía este diagnóstico**:
además del ⌘+clic sobre la página envuelta, las **piezas viejas incrustadas dentro de páginas
nuevas** (el calendario de vencimientos en Mes y en Semana/Día) no tenían ninguna red — se
escapaban al panel clásico **con un clic normal**. Por eso la reescritura quedó en la raíz del
marco y no solo en `.s-legacy`.

## Decisión descartada (Opción A, para más adelante)

Un **registro único de lienzos** (`src/lienzos.js`) como única fuente de verdad, del que se
**derivan** menú, flujos, ruta→componente, conexiones, paleta de comandos y traducción. Y un
**componente de enlace** que resuelve el destino al pintar, para borrar el interceptor de clics.

```js
// src/lienzos.js  — un objeto por pantalla, nada más
{
  id: "pasivos",
  label: "Pasivos",
  page: Deudas,                 // componente
  classic: "/deudas",           // ruta vieja (se conserva para siempre, redirige)
  simple: "/plan/pasivos",      // pestaña
  flow: "plan", room: "patrimonio", rail: "Du",
  edges: ["simulador", "cheque", "proximos", "presupuesto", "balance", "mes"],
}
```

Las conexiones pasan a ser **aristas por id**, no `href` literales: `edges: ["cheque"]` resuelve
solo al marco en el que estás. El grafo se vuelve comprobable (`toda arista apunta a un lienzo que
existe`, `ningún lienzo queda sin salida`, `todo lienzo es alcanzable`) en vez de revisarse a ojo.

Y el corolario que hay que decidir conscientemente: **el panel clásico deja de ser una app paralela**.
Sus rutas siguen vivas, pero **redirigen al marco**; el diseño ancho (menú lateral + rejilla) se
conserva como *vista* de un lienzo (`?ancho`, o el pie «Panel completo»), no como segunda cáscara.

---

## Opciones consideradas

### Opción A — Registro único de lienzos + grafo derivado · **recomendada**

| Dimensión | Valoración |
|---|---|
| Complejidad | Media (migración en 4 pasos, cada uno desplegable) |
| Coste | ~2–3 sesiones de trabajo |
| Escalabilidad | Añadir un lienzo = 1 objeto; renombrar una ruta = 1 campo |
| Familiaridad | Alta: es el patrón que ya usan `FLOWS` y `NAV_GROUPS`, unificado |
| Riesgo | Bajo si el paso 1 prueba equivalencia byte a byte |

**A favor:** borra `keepInFrame` y con él la fuga de ⌘+clic; un solo sitio donde mirar; las pruebas
pasan de comprobar tablas a comprobar invariantes del grafo; los 74 `href` literales se vuelven ids.
**En contra:** hay que tocar 28 archivos en el paso 3; durante la migración conviven registro y
tablas viejas.

### Opción B — Arreglar solo la capa de traducción

Traducir también ⌘+clic (reescribiendo el `href` en el DOM al montar, en vez de al pulsar) y poner
las conexiones nativas dentro de `FLOWS`.

| Dimensión | Valoración |
|---|---|
| Complejidad | Baja |
| Coste | ~2–3 horas |
| Escalabilidad | Nula: siguen 4 catálogos |
| Riesgo | Bajo |

**A favor:** tapa la fuga esta semana. **En contra:** no baja el coste por cambio; el siguiente
lienzo vuelve a pedir 5 archivos.

### Opción C — Router de verdad (react-router) con layouts anidados

| Dimensión | Valoración |
|---|---|
| Complejidad | Alta |
| Coste | Reescritura de las dos cáscaras |
| Escalabilidad | Alta |
| Riesgo | Alto: la app es hash, sin dependencias de router, y funciona offline en Pages |

**En contra:** paga una dependencia y una reescritura por capacidades (rutas anidadas, loaders)
que esta app no necesita; el problema real es que **hay dos mapas**, no que el router sea pobre.

---

## Análisis de compensaciones

- **A vs B:** B es más barato hoy y más caro cada mes. El punto de equilibrio es el tercer lienzo
  nuevo: a partir de ahí A ya se pagó sola. [Likely]
- **A vs C:** ambas unifican la navegación; C además cambia el mecanismo. Cambiar el mapa y el
  mecanismo a la vez no deja saber cuál rompió qué. A deja C posible después (el registro es
  precisamente lo que un router consumiría).
- **Lo que A sacrifica:** el panel clásico deja de ser un refugio idéntico al de hoy. Si la idea
  es conservarlo tal cual para siempre, A es la opción equivocada y hay que ir a B.

### La parte «smooth» de verdad

Dos cosas distintas se esconden en «smooth», y conviene no confundirlas:

1. **Suave de navegar** (que no te expulse, que el salto correcto exista siempre) → lo resuelve el
   registro. Es el 80% del problema.
2. **Suave de ver** (que no parpadee) → hoy cada cambio de ruta hace `scrollTo({behavior:"instant"})`
   y desmonta el subárbol entero. Con un solo marco, cabecera y pestañas dejan de desmontarse, y
   encima se puede envolver el cambio en `document.startViewTransition` con degradación limpia donde
   no exista. [Likely] Soportado en Chrome y Safari recientes; donde falte, se comporta como hoy.
   Esto solo tiene sentido **después** del paso 2: animar dos cáscaras que se reemplazan no se ve bien.

---

## Consecuencias

**Se vuelve más fácil:** añadir una pantalla; renombrar una ruta; auditar «¿desde dónde se llega
aquí?»; probar el grafo; animar transiciones.

**Se vuelve más difícil:** leer el código de una pantalla concreta sin pasar por el registro
(indirección nueva); y mientras dure la migración hay dos fuentes de verdad a la vez.

**Habrá que revisar:** el pie «Panel completo →» (pasa a ser «vista ancha» del mismo lienzo); los
`data-salir-del-marco` (dejan de hacer falta: hoy solo hay uno, en `pages/Ajustes.jsx:122`); y qué
pasa con `inFrame` en Ajustes cuando ya no haya dos marcos.

**No cambia:** el estado, `save()`, el almacenamiento dual (SQLite/localStorage), la semilla
($745 / Jul-2029), ni ninguna ruta vieja: todas siguen respondiendo.

---

## Acciones

1. [ ] **Decidir el corolario:** ¿el panel clásico sigue siendo una cáscara paralela (→ Opción B) o
       pasa a ser una vista ancha del mismo marco (→ Opción A)? Todo lo demás depende de esto.
2. [ ] Paso 1 — `src/lienzos.js` generado **desde** las tablas actuales + prueba
       `verify-lienzos.js` que afirma que lo derivado es idéntico a `NAV_GROUPS`, `FLOWS` y
       `buildDataLinks` de hoy. Cero cambio de comportamiento.
3. [ ] Paso 2 — Consumidores leen del registro; se borran las tablas duplicadas de
       `navGroups.js`, `routes.js` y `links.js`.
4. [ ] Paso 3 — `<Ir a="pasivos">` / `useHref(id)` sustituye los 74 `href` literales; se borra
       `keepInFrame` y con él la fuga de ⌘+clic. Prueba: abrir en pestaña nueva desde el marco
       aterriza en el marco.
5. [ ] Paso 4 — Invariantes del grafo en pruebas (sin lienzos huérfanos, sin aristas rotas, sin
       autoenlaces) y `startViewTransition` en el cambio de lienzo.
6. [ ] Medir antes y después: archivos tocados para añadir un lienzo de prueba.

---

## Qué se hizo (Opción B)

| Pieza | Qué hace |
|---|---|
| `src/simple/frameLinks.js` | `frameHref(anchor)` decide qué `href` toca poner; `applyFrameLinks(root)` reescribe. Puro, sin React, para que lo pruebe Node sin `node_modules`. |
| `src/simple/useFrameLinks.js` | `useLayoutEffect` + `MutationObserver`: deja los enlaces corregidos **antes de pintar** y los mantiene cuando React vuelve a escribir. |
| `src/simple/SimpleApp.jsx` | El enganche va en la **raíz del marco** (`.simple`), no en `.s-legacy`: así cubre también las piezas incrustadas. `keepInFrame` queda como red para navegadores sin `MutationObserver`. |
| `src/simple/Cheque.jsx` | Se borra su copia local del interceptor: la raíz ya lo cubre. |
| `data-salir-del-marco` | Marca las **6** salidas deliberadas al panel clásico (5 «Vista clásica», 1 «Panel completo →») para que la reescritura no las convierta en enlaces que no llevan a ninguna parte. |
| `server/verify-frame-links.js` | 20 rutas viejas aterrizan dentro del marco · las 29 rutas del marco no se tocan · idempotencia · y un barrido del código que exige la marca a todo enlace que promete el panel clásico. |

**Por qué al pintar y no al pulsar:** reescribir el `href` sirve a todo lo que el navegador hace
por su cuenta — ⌘+clic, clic central, «abrir en pestaña nueva», «copiar dirección del enlace» — y
de paso arregla algo que nadie había contado: **la barra de estado del navegador mentía** al pasar
el ratón, porque mostraba la ruta vieja.

**Comprobado en Chromium** sobre el build de producción, 7 rutas del marco: 35 enlaces reescritos,
**0 fugas**; un ⌘+clic real aterriza en el marco (`marco=true, panelClásico=false`); y las salidas
deliberadas siguen llegando al panel clásico. `npm test`, `npm run test:client`, `npm run build` y
`npm run build:pages` en verde.

**Lo que B no arregla** (sigue siendo el argumento de A): los 5 catálogos de enlaces, los 74 `href`
literales y el coste de 5 archivos por lienzo nuevo. Un lienzo nuevo con piezas incrustadas hereda
la red automáticamente —eso sí lo gana B—, pero sus conexiones se siguen escribiendo a mano.
