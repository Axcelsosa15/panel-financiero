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

**Confirmado el 18 dic 2026**, ya con los pasos 1 y 2 del registro mergeados: preguntada otra vez
la acción 1, la respuesta sigue siendo **cáscara paralela (B)**. Eso cierra el paso 3 y deja el
registro como fuente de las tablas, no como paso intermedio hacia un marco único. Ver «La
respuesta a la acción 1» al final.

Al implementarla salió a la luz que **la fuga era más ancha de lo que decía este diagnóstico**:
además del ⌘+clic sobre la página envuelta, las **piezas viejas incrustadas dentro de páginas
nuevas** (el calendario de vencimientos en Mes y en Semana/Día) no tenían ninguna red — se
escapaban al panel clásico **con un clic normal**. Por eso la reescritura quedó en la raíz del
marco y no solo en `.s-legacy`.

## Decisión descartada (Opción A — descartada en su corolario, absorbida en sus dos primeros pasos)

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

> **Nota del 18 dic 2026.** Esta sección describe las consecuencias de la **Opción A completa**.
> Con la acción 1 respondida «cáscara paralela», las de los pasos 3 y 4 ya no llegan: ver «La
> respuesta a la acción 1» al final para lo que de verdad queda en pie.

**Se vuelve más fácil:** añadir una pantalla; renombrar una ruta; auditar «¿desde dónde se llega
aquí?»; probar el grafo; animar transiciones.

**Se vuelve más difícil:** leer el código de una pantalla concreta sin pasar por el registro
(indirección nueva); y mientras dure la migración hay dos fuentes de verdad a la vez.

**Habrá que revisar:** el pie «Panel completo →» (pasa a ser «vista ancha» del mismo lienzo); los
`data-salir-del-marco` (dejarían de hacer falta); y qué pasa con `inFrame` en Ajustes cuando ya no
haya dos marcos. **Corregido el 18 dic 2026:** aquí decía «hoy solo hay uno, en
`pages/Ajustes.jsx:122`». Eran siete, en seis archivos —los cinco pies «Vista clásica con paneles
movibles →», el «Panel completo →» de `SimpleApp.jsx` y el de `Ajustes.jsx`—, porque el paso de la
Opción B los añadió y nadie volvió a actualizar esta línea.

**No cambia:** el estado, `save()`, el almacenamiento dual (SQLite/localStorage), la semilla
($745 / Jul-2029), ni ninguna ruta vieja: todas siguen respondiendo.

---

## Acciones

1. [x] **Decidido el corolario (18 dic 2026): cáscara paralela (→ Opción B).** El panel clásico
       no pasa a ser una vista ancha del marco. Con eso, el paso 3 queda descartado y el registro
       se queda en lo que ya hace: derivar las tablas de navegación.
2. [x] Paso 1 — **hecho**, ver «Qué se hizo (paso 1 de la Opción A)» al final. `src/lienzos.js`
       generado **desde** las tablas actuales + `server/verify-lienzos.js`. Cero cambio de
       comportamiento. `buildDataLinks` quedó **fuera**: ver ahí por qué.
3. [x] Paso 2 — **hecho para `navGroups.js` y `routes.js`**, ver «Qué se hizo (paso 2)» al final.
       `links.js` no tenía tabla propia que borrar: deriva de `FLOWS`/`FULL_VIEWS`, así que ya
       come del registro de rebote.
4. [—] Paso 3 — **descartado por la acción 1.** Sustituir los `href` literales (101 al cerrar
       el 18 dic) por
       `<Ir a="pasivos">` / `useHref(id)` solo tiene sentido si el destino se resuelve contra un
       marco único; con dos cáscaras, cada `href` tiene dos respuestas correctas y el componente
       tendría que preguntar en cuál está, que es exactamente lo que ya hace `applyFrameLinks` al
       pintar. `keepInFrame` **se queda** como red de seguridad, y los siete
       `data-salir-del-marco` **siguen haciendo falta**.
5. [ ] Paso 4 — **sigue en pie, y es lo único que queda.** Las invariantes del grafo (sin lienzos
       huérfanos, sin aristas rotas, sin autoenlaces) no dependen de unificar los marcos: se
       comprueban sobre `src/lienzos.js`, que ya está en `main`. `startViewTransition` en el
       cambio de lienzo es independiente de todo esto.
6. [x] **Medido, y el resultado desmiente la justificación del paso 2.** Ver «La medición de la
       acción 6» al final: siguen siendo **5 archivos**, antes y después.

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

---

## Qué se hizo (paso 1 de la Opción A) · 17 dic 2026

| Pieza | Qué es |
|---|---|
| `src/lienzos.js` | 28 lienzos, 3 salas, 5 flujos. **Generado desde las tablas vivas**, no transcrito a mano. Nadie lo consume: Vite no lo mete en el bundle. |
| `server/verify-lienzos.js` | 13 afirmaciones: 5 de equivalencia con las tablas de hoy, 2 de cobertura, 5 de invariantes del registro, 1 sobre el único salto del menú clásico al marco. |

**Nombres:** el registro usa `wraps` (la página vieja que la pestaña envuelve) y `akin` (la página
clásica más parecida, para las pestañas nativas). En `simple/routes.js` esos dos campos se llaman
`legacy` y `classic` respectivamente — y `classic` para «la parecida» es justo la confusión que
este registro viene a quitar, así que aquí se llaman distinto a propósito.

### Lo que la medición de hoy desmiente de este mismo documento

1. **«74 `href` literales en 28 archivos»** → el 17 dic eran **80 en 28 archivos**. Seis más en
   cuatro días, de otras ramas mergeadas mientras tanto. La tendencia es el único argumento
   honesto a favor del paso 2. (Esa cifra también quedó atrás: el recuento vigente, y cómo
   rehacerlo, están en «La respuesta a la acción 1».)
2. **«Los catálogos están hoy sincronizados de verdad» [Likely]**, que nunca se había
   comprobado → ahora está **comprobado [Certain]** para `NAV_GROUPS`, `FLOWS`, `FULL_VIEWS`,
   `TOOL_HINTS` e `IN_MAS`: el registro los deriva sin una sola diferencia. Los 19 enlaces del
   menú clásico resolvieron a un lienzo cada uno, sin huérfanos y sin repetidos, a la primera.

### Lo que el paso 1 dejó a la vista

- **El menú clásico tiene exactamente un enlace que salta al diseño nuevo**: `/hoy`. No envuelve
  ninguna página vieja; su pariente clásico es `/panorama`. Antes era un comentario en el código;
  ahora es un dato que la prueba vigila: si aparece un segundo salto, falla y lo nombra.
- **Cinco páginas clásicas son a la vez «la parecida» de una pestaña nativa y «la envuelta» de
  otra pestaña**: `/mes`, `/detalle`, `/panorama`, `/presupuesto` y `/proximos`. Por ejemplo, desde
  `/plan/presupuesto` el pie «Panel completo →» lleva al `/presupuesto` clásico, mientras que
  `/plan/presupuesto/completo` muestra esa misma página dentro del marco. Dos puertas otra vez, en
  pequeño. No es un fallo y el paso 1 no lo toca; queda anotado porque el paso 2 tendrá que decidir
  qué hace con ello.
- **`/mas` no es un lienzo**: no tiene pantalla propia, es una lista de flujos. Está declarado así
  en la prueba para que nadie lo añada «por simetría».

### Lo que el paso 1 NO hizo, y por qué

**`buildDataLinks` quedó fuera.** La acción 2 original lo incluía. Son ~227 líneas de
`if (onX) push(...)` que dependen del **estado** (mes activo, cuentas, saldos), no solo de la ruta:
derivarlas del registro no es una transcripción, es reescribir la lógica, y eso ya es el paso 2 con
otro nombre. Meterlo aquí habría roto la única propiedad que hace valioso al paso 1: que no cambia
nada. Las aristas (`edges`) del boceto de la Opción A tampoco están, por lo mismo.

**Lo que sigue sin decidirse es la acción 1**, que es la que de verdad bloquea el paso 3: si el
panel clásico deja de ser una cáscara paralela. El registro no la contesta; solo hace que contestarla
sea más barato.

### Comprobado

- Los tres desvíos que se probaron a mano dan **exit 1** y nombran la causa: renombrar «Pasivos» a
  «Deudas» en el menú (`el menú clásico derivado no es igual a NAV_GROUPS`), mover `/plan/cheque` a
  `/plan/talonario` (`los flujos derivados no son iguales a FLOWS`), y añadir una pestaña solo a
  `FLOWS`. Tablas restauradas byte a byte después de cada uno.
- `npm test` (42 scripts `verify`), `npm run test:client`, `npm run build` y `npm run build:pages`:
  exit 0.
- El registro **no entra en el bundle**: `grep` de un id suyo en `dist/assets/*.js` no da nada.

---

## Qué se hizo (paso 2) · 18 dic 2026

Se invirtió la dirección: `navGroups.js` y `simple/routes.js` ya no llevan sus tablas escritas a
mano, las **derivan** de `src/lienzos.js`. El registro pasó de documentación inerte a fuente de
verdad.

### El número incómodo, primero

**El total de líneas subió, no bajó.**

| | Antes | Ahora |
|---|---|---|
| Los cinco catálogos | 815 | **709** |
| `src/lienzos.js` | — | **174** |
| `server/golden-nav.js` (datos de prueba) | — | **368** |
| **Total** | **815** | **1.251** |

Quien venda este paso como «menos código» miente. Lo que cambia no es el tamaño: es que **añadir
una pantalla toca un objeto en vez de dos tablas en dos archivos**. Si ese cambio no te vale 436
líneas, el paso 2 no te compensa, y era mejor quedarse en el paso 1.

### La trampa que había que resolver antes de tocar nada

En cuanto las tablas se derivan del registro, `verify-lienzos.js` comparaba **lo derivado contra lo
derivado**: una tautología que se queda verde para siempre y no vigila nada. El paso 2 habría
destruido en silencio la única red que el paso 1 construyó.

Por eso el primer commit del paso no borra nada: congela `server/golden-nav.js`, las tablas de hoy
como **literales**, tomadas de `cc547c7` cuando aún estaban escritas a mano y con la prueba del
paso 1 en verde contra ellas. Esa instantánea no se deriva de nada, así que sigue siendo una
referencia externa de verdad.

**Y tiene un precio que hay que decir:** cambiar la navegación a propósito ahora exige editar **dos**
sitios, el registro y la instantánea. Es deliberado —que un cambio de navegación aparezca en el
diff es la mitad del valor— pero es una fricción nueva, no un regalo.

### Lo que NO se tocó

`dataLinks.js` (227 líneas) y `commandItems.js` (182) siguen igual, por lo mismo que en el paso 1:
dependen del estado, no solo de la ruta. `links.js` no tenía tabla propia que borrar —deriva de
`FLOWS` y `FULL_VIEWS`—, así que come del registro sin tocarlo.

### Comprobado

- **La prueba sigue sabiendo ponerse roja**, que era lo único que podía invalidar el paso. Tres
  desvíos introducidos en el **registro** (no en las tablas): renombrar el lienzo `pasivos`, mover
  la ruta de `cheque`, y quitar un lienzo del orden de una sala. Los tres: **exit 1** contra la
  instantánea, con la causa nombrada. Registro restaurado byte a byte después de cada uno.
- `npm test` (43 scripts), `test:client`, `build` y `build:pages`: exit 0.
- **En Chromium, contra el servidor real con datos** (`/api/state` 200, deuda $30.129, libre
  Jun-2029): los 18 enlaces del menú con su etiqueta exacta, las 18 rutas clásicas pintando
  contenido real (1.100–5.000 caracteres), las 5 barras de pestañas con sus nombres y su orden, y
  **0 errores de JS**.
- Primer intento del navegador: todo en blanco. No era la app — el último build había sido
  `build:pages`, que escribe `dist/` con `base=/panel-financiero/`. Queda anotado porque volverá a
  pasar: para mirar en el navegador hay que reconstruir con `npm run build` a secas.

---

## La medición de la acción 6 · 18 dic 2026

Se añadió un lienzo de prueba de verdad (`pruebamedicion`, pestaña nativa) y se contaron los
archivos que hubo que tocar hasta que la pantalla existiera. Luego se revirtió todo.

### El resultado: mi afirmación del paso 2 era falsa

El PR del paso 2 decía que «añadir una pantalla toca un objeto en vez de dos tablas en dos
archivos». **No es cierto.** El recuento real:

| Qué hay que tocar | Antes del paso 2 | Después |
|---|---|---|
| Catálogo de navegación | `navGroups.js` + `simple/routes.js` | `src/lienzos.js` |
| Instantánea de la prueba | — | **`server/golden-nav.js`** |
| Conexiones de la pestaña | `simple/links.js` | `simple/links.js` |
| Despacho a componente | `simple/SimpleApp.jsx` | `simple/SimpleApp.jsx` |
| El componente en sí | archivo nuevo | archivo nuevo |
| **Total** | **5** | **5** |

**La instantánea dorada se comió exactamente el ahorro.** El paso 2 juntó dos archivos en uno y
añadió uno nuevo. Cinco antes, cinco después.

Lo que el paso 2 **sí** gana, y hay que decirlo sin inflarlo: antes se podía añadir una pestaña a
`FLOWS` y olvidarse de `navGroups.js`, y nada lo impedía. Ahora la identidad de la pantalla se
define en un sitio y la instantánea obliga a notar el cambio. Es una mejora de **consistencia**, no
de **esfuerzo**. Quien quiera menos trabajo por pantalla no lo encontrará aquí.

### Dos cosas que la medición destapó y que no estaban escritas en ninguna parte

1. **Hay un tope de 6 pestañas por flujo**, afirmado en `server/verify-mapa.js:61` citando
   `docs/plan-rediseno.md`. El primer intento puso la pantalla de prueba en Herramientas, que ya
   tenía 6, y la prueba falló. El registro **no** codifica esa regla: se descubre chocando con
   ella. Candidato claro a invariante del registro, si alguien sigue con esto.
2. **`patrimonio` y `herramientas` no tienen componente de flujo**: `PAGES` en `SimpleApp.jsx:22`
   solo mapea `hoy`, `plan` y `metas`, porque todas las pestañas de los otros dos envuelven páginas
   viejas. Añadir una pestaña **nativa** a Patrimonio o Herramientas exige crear ese componente de
   flujo desde cero, no solo una rama dentro de uno que ya existe. El coste de «añadir una pantalla»
   no es uniforme: depende del flujo, y eso no estaba medido ni dicho.

### Lo que la medición confirma que sí funciona

Con solo 3 archivos tocados (registro, conexiones, instantánea) y **sin escribir un componente**, la
pestaña ya aparecía en la barra de Patrimonio, navegaba, y pintaba sus Conexiones («Cuentas»,
«Balance»), con **0 errores de JS**. Lo que faltaba era únicamente el contenido propio. Así que el
cableado sí sale del registro; lo que no sale, y nunca iba a salir, es la pantalla.

### Honestidad sobre el método

Las pruebas pasaron en verde con 3 archivos, **con la pantalla sin contenido**. Si me hubiera
quedado en `npm test` habría dado la medición por buena y habría escrito «3 archivos». Lo que
descubrió que faltaban dos fue abrir el navegador y mirar qué pintaba. Es el mismo patrón que la
regresión de Liquidez del PR #127: la prueba dice que el enlace existe, no que lleve a algo útil.

---

## La respuesta a la acción 1 · 18 dic 2026

Preguntada otra vez, ya con los pasos 1 y 2 en `main`, la respuesta es **cáscara paralela (Opción
B)**. El panel clásico no pasa a ser una vista ancha del marco. Esto es una decisión, no un
aplazamiento: cierra el paso 3 y fija como permanente lo que hasta ahora se escribía aquí como
transitorio.

### Lo incómodo primero

El coste por pantalla que midió la acción 6 —**5 archivos**— deja de ser una cifra de transición y
pasa a ser **el estado estable**. La Opción A prometía bajarlo; la Opción A ya no llega. Quien
añada un lienzo seguirá tocando cinco sitios, y la instantánea dorada
(`server/golden-nav.js`) seguirá habiendo que actualizarla a mano en cada cambio deliberado de
navegación. Eso es lo que se compra a cambio de no reescribir 31 archivos.

### Por qué el paso 3 no tiene sentido bajo B

El paso 3 proponía sustituir los `href` literales por `<Ir a="pasivos">` / `useHref(id)`. Eso
funciona cuando un id tiene **un** destino. Con dos cáscaras, `pasivos` tiene dos destinos
correctos a la vez (`#/deudas` en el panel, `#/plan/pasivos` en el marco), así que el componente
tendría que preguntar en cuál está para decidir — que es exactamente lo que `applyFrameLinks` ya
hace al pintar, sin tocar ni un `href` del código. El paso 3 sería cambiar 31 archivos para
resolver otra vez un problema ya resuelto.

Corolarios directos, y ya no provisionales:

- **`keepInFrame` se queda.** Era «se borra en el paso 3». Sigue como red de seguridad detrás de
  la reescritura al pintar.
- **Los siete `data-salir-del-marco` se quedan.** Eran «dejan de hacer falta». Son la única forma
  de decir «este salto al panel clásico es a propósito»: los cinco pies «Vista clásica con paneles
  movibles →» (`Cheque`, `MesPlan`, `PresupuestoCompleto`, `SemanaDia`×2), el «Panel completo →»
  de `SimpleApp.jsx` y el de `src/pages/Ajustes.jsx:167`.
- **Los `href` literales se quedan.** Medidos sobre `18f1f72` (main del 18 dic, con los PR #145,
  #148, #149 y #150 dentro): **101 ocurrencias de `href="#/…"` en 31 archivos, 28 rutas
  distintas**. De esas, **89 están en el panel clásico** (`src/*.jsx` y `src/pages/*.jsx`, 27
  archivos), y de esas 89 `verify-frame-links.js` revisa **81**: las **8** restantes son los
  saltos declarados a propósito en `SALTOS_DELIBERADOS` (`#/`×1, `#/hoy/anotar`×2, `#/mas`×1,
  `#/metas`×4). 89 − 8 = 81; la cuenta cierra.

  Este documento ha dicho tres cifras distintas para esto (74, 80 y 100), y las tres fueron
  ciertas el día que se midieron. **No te fíes de la de arriba: vuelve a contar.**

  Cómo falló la de 100, que es el modo de fallo a evitar: se midió sobre la base de la rama y se
  commiteó después de mergear `main`, sin volver a contar. Nació desfasada, en el mismo PR que
  corregía otras dos cifras desfasadas. Mide justo antes de escribir, no justo antes de empezar.

  ```bash
  # total en src/, archivos y rutas distintas
  grep -rho 'href="#/[^"]*"' src/ | wc -l
  grep -rl  'href="#/' src/ | wc -l
  grep -rho 'href="#/[^"]*"' src/ | sort -u | wc -l
  # las que revisa la prueba
  node server/verify-frame-links.js | grep 'enlaces del panel'
  ```

### Lo que sobrevive del trabajo del registro

`src/lienzos.js` **no** queda huérfano, que era el riesgo real de cerrar el paso 2 a medias:

- `navGroups.js` y `simple/routes.js` derivan de él (`NAV_GROUPS`, `FLOWS`, `FULL_VIEWS`,
  `TOOL_HINTS`, `EN_MAS`). No son tablas paralelas: son funciones del registro.
- `simple/links.js` come de él de rebote, porque deriva de `FLOWS`/`FULL_VIEWS`.
- `verify-lienzos.js` (14 aserciones) rompe `npm test` cuando lo derivado se aparta de la
  instantánea dorada. Probado con tres divergencias inventadas: exit 1 con la causa nombrada.

Lo que **no** deriva del registro y seguirá a mano: `pageFor()` en `App.jsx` (la cadena de 20
`if`), `buildDataLinks` (~227 líneas de `if (onX) push(...)`) y `commandItems.js`. La razón de
dejar `buildDataLinks` fuera está en «Lo que el paso 1 NO hizo, y por qué».

### Lo único que queda abierto

El **paso 4**, y solo su primera mitad: invariantes del grafo sobre `src/lienzos.js` (ningún lienzo
huérfano, ninguna arista rota, ningún autoenlace). No depende de unificar los marcos y se comprueba
sobre un archivo que ya está en `main`. La segunda mitad (`startViewTransition` en el cambio de
lienzo) es un cambio de animación independiente de toda esta discusión.

Nadie ha pedido ninguna de las dos. Quedan apuntadas, no empezadas.
