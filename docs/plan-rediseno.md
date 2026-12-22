# Plan: llevar todo el panel al diseño simple

Fecha: 17 dic 2026 · Rama base: `claude/rediseno-simple` (PR #86, borrador)

## La regla que manda

**No se elimina ninguna función ni pestaña** (pedido de Axcel, 17 dic). Todo se reorganiza y recibe el diseño nuevo.
Cada flujo muestra **hasta 6 pestañas** con desplazamiento lateral, y cada pantalla tiene **una sola acción principal**.
Las rutas viejas siguen funcionando para siempre (redirigen a su lugar nuevo).

## Lo que ya existe (se reusa, no se reescribe)

| Necesidad | Ya existe en | Datos |
|---|---|---|
| Deudas, orden de pago | `pages/Deudas.jsx`, `DebtComparison.jsx`, `PaymentPlan.jsx`, `debtScenarios.js` (Avalancha, Bola de nieve, Híbrida) | tabla `debt`, `manual_payment` |
| Repartir el cheque | `pages/Paycheck.jsx`, `paycheck.js` | `budget_line`, `debt` |
| Pagos fijos con día | `budget_line.due_day`, `debt.due_day` | sin tabla nueva |
| Metas con monto y fecha | `pages/Equity.jsx` | `investment_goal` (target_amount, target_date) |
| Fondo de emergencia | `settings.emergencyFund`, `FinancialHealth.jsx`, `etapas.js` | sin tabla nueva |
| Señales de conducta | `panoramaSignals.js`, `financialHealth.js` | `txn`, `journal` |
| Cuentas, balance, fondeo | `Cuentas.jsx`, `Balance.jsx`, `PropFirms.jsx` | `account`, `prop_eval`, `saving` |
| Diario y planes | `server/plansJournal.js` (PR #86) | `journal`, `plan` |

Todas las páginas viejas reciben las mismas props (`state, save, route, editMode, uiPrefs, onUiPrefsChange, onPayment`).
Eso permite abrirlas **dentro** del diseño nuevo sin reescribirlas. Esa es la clave para gastar poco.

## Mapa final

| Flujo | Pestañas |
|---|---|
Actualizado el 18 dic con el mapa de pestañas (ver «Mapa de pestañas, 18 dic» abajo).

| Flujo | Pestañas |
|---|---|
| **Hoy** (diario de conducta) | Resumen · Anotar · Cierre · Rutina · Patrones · Retos |
| **Presupuesto** (id y rutas `/plan`) | Varios gastos · Pendientes · Presupuesto · Mes (con Semana y Día dentro) · Movimientos · Cheque |
| **Deudas** (rutas `/plan/pasivos`, `/plan/simulador`) | Pasivos · Pagos fijos · Simulador (la misma página que en Herramientas) |
| **Metas** | Resumen de metas · Próximos · Apartar · Ideas sin fecha · Anual |
| **Patrimonio** | Cuentas · Balance · Capital · Fondeo |
| **Herramientas** | Panorama · Simulador · Etapas · Categorías · Ajustes · Guía |

Patrones, Retos y Pagos fijos ya están construidas (18 dic, segunda parte del PR #143; ver fases 2 y 4).

En el teléfono: barra inferior Hoy · Presupuesto · [+] · Deudas · Metas · Más (Patrimonio y Herramientas).
Las pestañas se desplazan de lado si no caben (con indicador), nunca se cortan.

### Dónde queda cada pantalla actual (ninguna se pierde)

| Hoy en el menú | Ruta | Lugar nuevo |
|---|---|---|
| Panorama | /panorama | Herramientas › Panorama |
| Movimientos | /detalle | Presupuesto › Movimientos |
| Mes (+ Semana, Día) | /mes… | Presupuesto › Mes |
| Presupuesto | /presupuesto | Presupuesto › Presupuesto |
| Próximos | /proximos | Metas › Próximos |
| Anual | /anual | Metas › Anual |
| Cheque | /cheque | Presupuesto › Cheque |
| Cuentas | /cuentas | Patrimonio › Cuentas |
| Pasivos | /deudas | Deudas › Pasivos |
| Balance | /balance | Patrimonio › Balance |
| Capital | /equity | Patrimonio › Capital |
| Fondeo | /prop-firms | Patrimonio › Fondeo |
| Etapas | /etapas | Herramientas › Etapas |
| Guía | /ayuda | Herramientas › Guía |
| Simulador | /simulador | Herramientas › Simulador, y también Deudas › Simulador |
| Categorías | /categorias | Herramientas › Categorías |
| Ajustes | /ajustes | Herramientas › Ajustes |
| Hoy, Anotar, Cierre (nuevo) | /hoy… | Hoy |
| Organizar, Varios gastos, Pendientes (nuevo) | /organizar, /plan… | Presupuesto › Varios gastos y Pendientes |
| Futuro, Apartar, Ideas (nuevo) | /futuro… | Metas › Próximos, Apartar e Ideas |
| Resumen de metas (nuevo, 18 dic) | /metas/resumen | Metas › Resumen de metas |
| Rutina (nuevo) | /rutina | Hoy › Rutina |

Una prueba automática (`verify-mapa.js`, fase 1) recorre esta tabla: cada ruta vieja abre su pantalla dentro del diseño nuevo. Desde el 18 dic, `verify-mapa-pestanas.js` además compara contra una foto de main tomada antes del cambio: cada ruta que existía abre la misma pestaña y la misma página.

## Mapa de pestañas, 18 dic

Axcel aprobó el mapa de pestañas (Claude Doc «Mapa de pestañas · panel-financiero»). Regla: no se elimina ninguna pestaña ni función; solo se reorganiza.

- **Plan se parte en dos.** Presupuesto (Varios gastos, Pendientes, Presupuesto, Mes, Movimientos, Cheque) y Deudas (Pasivos, Simulador; luego Pagos fijos). Presupuesto conserva el id `plan` y todas las rutas `/plan/*`, así ningún enlace ni marcador se rompe.
- **Simulador en dos sitios.** `/plan/simulador` (Deudas) y `/herramientas/simulador` (Herramientas) abren la misma página. En `src/lienzos.js` es una segunda entrada (`alsoIn`), no una copia; la ruta vieja `/simulador` sigue llevando a Herramientas.
- **Resumen de metas.** Pestaña nueva y nativa en `/metas/resumen`, primera de Metas. Solo lee (`src/simple/metasResumen.js`, nunca lanza) y enlaza a Etapas, Capital, Balance y Cheque.
- **Barra de abajo:** Hoy · Presupuesto · [+] · Deudas · Metas · Más.
- **Pruebas nuevas:** `verify-mapa-pestanas.js` (nada se perdió), `verify-resumen-metas.js` (estados vacíos y con basura), `verify-pendientes-conteo.js` (un gasto sin categoría cuenta una sola vez: en el mes desde que se anota, en la barra de su categoría solo al clasificarlo en Pendientes).

### Conexiones de solo lectura (18 dic)

Siguen la sección «Conexiones entre pestañas» del mapa: cada dato se escribe en un solo lugar y las demás pestañas solo lo leen. Viven en `src/simple/senales.js` (funciones puras, sin React) y se pintan con `src/simple/Senales.jsx`.

| Señal | Lee de | Se ve en |
|---|---|---|
| Ritmo del presupuesto (`budgetPace`) | Libro y límites | Hoy › Resumen |
| Presión antes del cobro (`paydayPressure`) | Cuentas y Próximos | Hoy › Resumen y Cheque |
| Deuda atrasada (nueva) | Pasivos | Hoy › Resumen |
| Vence esta semana (nueva) | Próximos y gastos fijos, de hoy a 7 días | Hoy › Resumen |
| Etapa actual | Etapas | Hoy › Resumen (y Resumen de metas) |
| Avance en la deuda, Colchón | Pasivos, Cuentas | Resumen de metas |
| Racha de flujo (`positiveFlowStreak`) | Anual | Resumen de metas |
| Pagos de fondeo (solo «Pagada») | Fondeo | Resumen de metas, con enlaces a Balance, Capital y Anual |
| Liquidez 14 días (`buildLiquidityTimeline`) | Cuentas, Próximos y planes | Cheque |
| Costo de evaluaciones (nueva) | Fondeo, por fecha de compra | Presupuesto, solo si compraste alguna este mes |

- **Protección:** cada señal corre dentro de `seguro()` (si lanza, se esconde) y pasa por `normaliza()` (textos, nivel conocido y un enlace a una pestaña que existe). Ninguna escribe ni cambia un total.
- **Doble conteo de evaluaciones:** el costo sale de Fondeo y nunca se suma al presupuesto. Si la cuota también está anotada en el libro (mismo monto, a 3 días o menos, con el nombre de la firma o una palabra de fondeo), la señal lo dice para que no la anotes otra vez.
- **Regla 6:** Varios gastos ahora pide la misma confirmación de doble conteo (`confirmLedgerName`) que Anotar, el botón + y Mes.
- **Prueba:** `server/verify-senales.js` (estado real, números conocidos, 12 estados con basura, que nada escriba y que las pestañas las pinten).
- **Construidas el 18 dic (segunda parte):** Patrón a reto (Retos sugiere un reto con la categoría que se disparó), Hábito (tarjeta en Patrones) y la tarjeta de Conexiones de Patrones. El historial de cambios junto a Pasivos se queda en Ajustes por ahora.

## Arquitectura de información, 19 dic

Axcel eligió la dirección «Eso y el iPhone» del Claude Doc «Arquitectura de información del panel financiero» (cambios A a G). Regla de siempre: nada se quita.

- **A. Un solo orden.** Las salas del menú clásico son ahora los mismos 6 flujos (mismo id y nombre). Panorama, Próximos, Mapa financiero, Anual, Pasivos y Etapas cambian de sala para coincidir. Simulador sigue en Herramientas en el menú clásico. `server/golden-nav.js` se actualizó a mano.
- **D. Nombres sin choque.** Hoy › Resumen → «Mi día»; Presupuesto › Presupuesto → «Límites»; Presupuesto completo → «Límites por semana». Ids y rutas no cambian.
- **B, C, F y G** se unieron el 19 dic (PR 165, 167 y 169): buscador en todo el panel, ajustes junto a su dato, atajos en Más y enlaces «ver en…».
- **E. Tus datos en un lugar (22 dic).** Descargar Excel/JSON, Respaldos e Importar son una sola pieza, `src/TusDatos.jsx`, pintada dentro de Ajustes › Datos y respaldo (la sección que armó #213, junto a la sincronización) y en Guía, que los conserva. Empezar de cero sigue solo en Ajustes › Zona de riesgo (reinicio protegido de #213); Guía enlaza ahí. El atajo «Tus datos» de Más abre Ajustes.

## Fase 0: antes de tocar nada (sin código)

1. **Decidir los PRs 34, 81 y 84.** Chocan con #86 en `App.jsx`, `clientStore.js`, `db.js`, `finance.js`, `index.js`, `package.json`.
   Opciones: juntarlos primero a main y luego mezclar main en #86, o cerrarlos.
   No se empieza la fase 1 hasta decidir esto: cada fase nueva hace el choque más caro.
2. **Respaldo:** descargar el JSON del hogar desde Ajustes antes de probar cada fase.
3. **Decidir si #86 se junta solo o junto con la fase 1.** Recomendado: juntar #86 primero, y cada fase sale en su PR propio desde main.

## Fase 1: un solo menú (riesgo bajo)

**Meta:** una sola app. Nada se borra, todo se encuentra.

- Renombrar Organizar → **Plan** y Futuro → **Metas** (rutas nuevas `/plan/*`, `/metas/*`; las viejas `/organizar/*` y `/futuro/*` redirigen).
- Pestañas nuevas que **envuelven páginas viejas** dentro del diseño nuevo, siguiendo la tabla "Dónde queda cada pantalla actual":
  - Plan → `Mes.jsx`, `Detalle.jsx`, `Presupuesto.jsx`, `Deudas.jsx`, `Paycheck.jsx`
  - Metas → `Proximos.jsx`, `Anual.jsx` (Metas y Fondo de emergencia llegan en la fase 3)
  - Patrimonio (flujo nuevo) → `Cuentas.jsx`, `Balance.jsx`, `Equity.jsx`, `PropFirms.jsx`
- Flujo **Herramientas**: Panorama, Simulador, Etapas, Categorías, Ajustes y Guía, cada una
  envuelta en su pestaña (`/herramientas`, `/herramientas/simulador`…). **No es un menú aparte**:
  es un flujo como Plan o Metas. Vivía fuera del marco y cada herramienta expulsaba al panel
  completo; volver costaba encontrar «Hoy» en el menú de allá.
- Rutas viejas (`/mes`, `/deudas`, `/cheque`, etc.) siguen abriendo lo mismo, pero dentro del marco nuevo.
- Estilos: las páginas viejas se pintan dentro de `.simple .legacy`, con un CSS puente que solo ajusta fondo, tipografía y márgenes. No se toca `styles.css`.

**Archivos:** `src/simple/routes.js`, `SimpleApp.jsx`, `simple.css`, `src/App.jsx` (decidir modo por ruta), `navGroups.js`, `commandItems.js`.
**Pruebas:** nuevo `verify-mapa.js` (las 17 rutas del menú actual y Semana/Día abren dentro del marco nuevo); ampliar `verify-simple-browser.mjs` (cada ruta nueva abre, sin desborde a 390 px, sin errores); `verify-panel-browser.mjs` sigue pasando con las rutas viejas.
**Riesgo:** estilos viejos que se cuelan (tablas de 560 px en el teléfono). Mitigación: la prueba de desborde ya existe y dice qué elemento se sale.
**Terminado cuando:** puedes llegar a cualquier función desde Hoy/Plan/Metas/Patrimonio/Herramientas sin ver el menú lateral viejo. ✅

### Herramientas dentro del marco (17 dic)

La única salida al panel completo es ahora el pie («Panel completo →»), que es deliberada.
Lo que cambió:

| | antes | ahora |
|---|---|---|
| Abrir el Simulador desde el teléfono | Más → Simulador → **panel completo** (menú lateral, otra cabecera) | Más → Herramientas → Simulador, dentro del marco |
| Volver | buscar «Hoy» en el menú lateral del panel completo | la barra de abajo nunca se fue |
| Conexiones que expulsaban | `#/simulador`, `#/etapas`, `#/panorama`, `#/ayuda` | todas traducidas a su pestaña |

Tres decisiones, con su prueba:

- **Herramientas es un flujo, no una lista.** `TOOLS` desaparece de `routes.js`; en su lugar hay
  un quinto flujo con seis pestañas (el máximo que fija este plan) y `TOOL_HINTS` para la lista
  de «Más». `verify-mapa.js` comprueba que cada pestaña envuelve una página que el panel completo
  conoce y que ninguna queda sin pista.
- **Lo que vive en «Más» se declara una vez.** `IN_MAS = ["patrimonio", "herramientas"]`: de ahí
  salen la lista de «Más», qué flujos quedan fuera de la barra de abajo y cuándo «Más» se marca
  como activo. Antes eran tres listas sueltas que había que acordarse de tocar a la vez.
- **La migaja de la torre no entra.** `.s-legacy .tower-eyebrow { display: none }`. Esa línea
  («Flujo · torre», «Herramientas · torre») nombra el menú lateral del panel completo: dentro del
  marco mentía en Mes («Flujo» bajo el título «Plan») y en Herramientas repetía el título palabra
  por palabra. Fuera del marco sigue igual, y la prueba de navegador fija las dos mitades.

### Ajustes deja de ofrecer lo que ahí no pasa (17 dic)

Tres bloques de `pages/Ajustes.jsx` solo mueven el alrededor del panel completo, que dentro del
marco no existe:

| Bloque | Qué mueve | Dentro del marco |
|---|---|---|
| Vistas guardadas | paneles, columnas, colores, densidad | nada |
| Distribución del espacio | ancho del workspace y del menú lateral | nada |
| Apariencia / Colores | tokens CSS del panel completo | nada: `.simple` codifica su paleta en `simple.css` |

El tercero era el peor: su propio texto promete «se aplica a todo el panel» mientras no cambiaba
un píxel de lo que la persona tenía delante.

- **No se esconden con CSS.** Esconderlos dejaría a la persona sin saber adónde fueron, que es el
  mismo problema con otra cara. En su lugar va una línea que dice dónde viven y un enlace que
  lleva ahí.
- **La página sabe dónde está.** `App.jsx` pasa `inFrame` a las páginas envueltas. El panel
  completo no lo pasa: sin la prop, nada cambia. Es la única señal nueva, y solo Ajustes la lee.
- **El enlace de salida no se traduce.** `keepInFrame` convierte los enlaces viejos en pestañas;
  a este le devolvería la suya y daría una vuelta sobre sí mismo. `data-salir-del-marco` lo exime.
- **El pie de la cabecera deja de prometer «Apariencia»** dentro del marco, porque ya no está ahí.

La prueba de navegador busca los tres bloques **por selector, no por texto**: el aviso que los
sustituye los nombra para decir dónde viven, así que buscarlos por texto mediría el aviso en vez
de los bloques. Fija que dentro del marco no estén, que el enlace salga de verdad (`#/ajustes`,
con menú lateral) y que fuera del marco los tres sigan intactos.

## Fase 2: Presupuesto y Deudas con cara nueva (riesgo medio)

> 18 dic: Pagos fijos va dentro de **Deudas**, entre Pasivos y Simulador.

- **Deudas:** encabezado nuevo con 3 cifras (total que debes, pago mínimo del mes, fecha en que quedas libre según la estrategia elegida). Debajo, la comparación Avalancha/Bola de nieve/Híbrida que ya existe.
- **Pagos fijos (nueva vista, sin datos nuevos):** lista del mes con `budget_line.due_day` + `debt.due_day`: qué vence, cuándo, cuánto y si ya está pagado (cruce con `txn.paid`). Botón "Marcar pagado" que crea el movimiento.
- **Mes:** presupuesto por categoría arriba (barras del modo simple), movimientos del mes abajo.
- **Cheque:** mismo cálculo, con encabezado "Este cheque va así".

**Datos nuevos:** ninguno.
**Pruebas:** `verify-paycheck.js` y la prueba de deudas siguen iguales; nueva `verify-pagos-fijos.js` (vence hoy, vencido, pagado, mes sin día).

> **Hecho, 18 dic (PR #143):** solo Pagos fijos de esta fase. `src/simple/pagosFijos.js` lee las deudas (ciclo que ya calcula `finance.js`) y las líneas fijas con día; lo pagado de un fijo sale del libro del mes (sección fijo, mismo nombre, sin transferencias), no de `txn.paid`. «Marcar pagado» anota lo que falta por el mismo camino que Hoy › Anotar (`confirmLedgerName`, `quickTxnBody`, `createTxn`); las deudas usan el botón Pagar de Pasivos. Una línea fija con el nombre de una deuda se cuenta una vez y se avisa. Lo que no tiene día sale aparte con enlaces para ponérselo. El encabezado nuevo de Deudas, Mes y Cheque siguen pendientes.
> **Hecho, 18 dic (fase 2, resto):** encabezado de Deudas arriba de Pasivos (`src/simple/deudasEncabezado.js` + `DeudasEncabezado.jsx`): total que debes y mínimo del mes (solo deudas con saldo) y fecha en que quedas libre con la estrategia y el pago extra del Simulador (mismo `simulate()`, misma fecha). Debajo, Avalancha, Bola de nieve e Híbrida con el mismo pago; una deuda sin APR o mínimo cuenta 0, igual que el Simulador, y se nombra. La página de Pasivos sigue entera debajo. Cheque: encabezado «Este cheque va así» con una frase que sale del mismo `planPaycheck` (`src/simple/chequeResumen.js`). Mes ya tenía el plan por categoría antes de los movimientos; no se movió nada. Prueba: `verify-fase2.js`.
**Riesgo:** pagos fijos duplicados si una deuda también está como línea de presupuesto. Mitigación: deduplicar por nombre y avisar.

## Fase 3: Metas completas (riesgo medio)

> 18 dic: las pestañas «Metas» y «Fondo de emergencia» de esta fase ya no se crean. Las reemplaza **Metas › Resumen de metas**, que muestra la etapa, el fondo y las metas de inversión y enlaza a donde viven (Etapas, Cheque, Capital) sin moverlos. Lo de abajo queda como idea para enriquecer esas páginas, no como pestañas nuevas.

- **Metas:** usa `investment_goal`. Por meta: cuánto falta, cuánto apartar por semana para llegar a la fecha, barra de progreso. Crear y editar desde aquí.
- **Fondo de emergencia:** meta especial ligada a `settings.emergencyFund`; muestra cuántos días de gastos cubre (ya lo calcula `financialHealth.js`).
- **Patrimonio:** neto, cuentas, deudas y fondeo en tarjetas; cada tarjeta abre la página completa.

**Datos nuevos:** quizá `investment_goal.saved` si hoy el progreso no se guarda. Se agrega como columna opcional en SQLite y en `clientStore.js`, con migración y valor por defecto `null`.
**Pruebas:** contrato de guardado (`verify-save-contract.js`) para el campo nuevo; importar/exportar JSON viejo sin el campo.
**Riesgo:** un JSON exportado antes no trae el campo. Mitigación: `importModel.js` lo rellena.

> **Hecho, 18 dic (fase 3, sin pestañas nuevas ni datos nuevos):**
> - **Metas:** en Resumen de metas cada meta con fecha por delante dice cuánto apartar por semana y por cuántas semanas (lo que falta entre las semanas que quedan, contando la de hoy). Las cumplidas o vencidas no piden monto; las que no tienen fecha piden ponerla en Capital. La tarjeta de arriba suma el total por semana. Crear y editar sigue en Capital, que ya lo hace.
> - **Fondo de emergencia:** muestra los días de gasto que cubre, sacados de las mismas semanas que calcula Etapas.
> - **Patrimonio:** Patrimonio › Cuentas abre con cinco tarjetas (neto, efectivo, inversiones y ahorro, deudas, fondeo) tomadas de `state.balance`, lo mismo que Balance; cada una enlaza a su página completa. La página de Cuentas sigue entera debajo.
> - **`investment_goal.saved` no hizo falta:** el progreso ya sale del valor de la cuenta ligada (`scopeValue`).
> - **Prueba:** `server/verify-resumen-metas.js` (semanas y montos con fechas fijas, metas vencidas y sin fecha, días del fondo, tarjetas iguales a Balance, estados rotos y enlaces).

## Fase 4: Hoy como diario de conducta (riesgo medio)

- **Anotar:** al guardar, preguntar opcional "¿qué sentías?" (aburrido, estresado, feliz, cansado, social). Se guarda en el gasto, no obliga.
- **Patrones:** impulsos por día de la semana, hora, categoría y emoción, en barras simples. Reusa `panoramaSignals.js`.
- **Retos (nuevo):** "X días sin impulsos" y "lista de espera de 48 h": anotas lo que quieres comprar y vuelve en 48 h a preguntarte si todavía lo quieres.

**Datos nuevos:** `txn.mood` (opcional) y tabla `challenge` (tipo, inicio, meta, estado) + `wishlist` (nombre, monto, fecha, decisión). Ambos en los dos runtimes, con deshacer.
**Pruebas:** nueva `verify-conducta.js`; el flujo de 48 h en el navegador con reloj fijo.
**Riesgo:** mostrar patrones con muy pocos datos engaña. Mitigación: no mostrar patrones con menos de 14 días de diario.

> **Hecho, 18 dic (PR #143):** Patrones, Hábito y Retos, con cambios frente a lo de arriba:
> - **`txn.mood` hecho (mismo PR).** Anotar pregunta «¿Cómo te sentías?» con cinco botones de un toque (aburrido, estresado, feliz, cansado, con gente), solo en gastos ya hechos y sin obligar. Se guarda en el gasto en los dos runtimes (columna `mood` en SQLite con migración automática, Pages, importación JSON; la nube lo lleva en el JSON). Lista y validación únicas en `server/txnMood.js`: al escribir se rechaza lo que no está en la lista y al leer lo raro queda en null. Una transferencia no lleva emoción.
> - **Patrones usa la emoción cuando existe.** Cada gasto con emoción cuenta por su emoción; los que no la tienen usan la marca del día de Cierre como respaldo. Un día cuenta como registrado si tiene marca de Cierre o algún gasto con emoción. Tarjeta nueva «Por emoción» (total, promedio y categoría que más pesa por emoción). Prueba: `server/verify-txn-mood.js`.
> - **Sin tablas nuevas.** Retos y la lista de 48 h viven en `settings.retos` (columna `retos_json` en SQLite, migración automática), como el escenario de Cheque, así viajan con el respaldo, la importación y la nube. Validación única en `server/retosSettings.js`; lo guardado roto se lee como vacío en vez de tumbar el panel.
> - **Sin deshacer propio.** «Dejar» un reto no lo borra y «Cambiar» en la lista de 48 h vuelve a pedir la decisión. Nada de esto es dinero: comprar algo de la lista se anota en Anotar.
> - **Prueba:** `server/verify-conducta.js` (umbral de 14 días, cuentas por día, categoría y hora, retos, 48 h con reloj fijo en Node, reto sugerido, basura e ida y vuelta por Pages, importación y SQLite). La revisión en móvil recorre las tres pestañas nuevas.

## Fase 5: pulido visual (sin borrar nada)

- Pasar el diseño nuevo (tarjetas, tipografía, colores) pantalla por pantalla a las que solo tienen el puente de la fase 1.
- Semana y Día se quedan como vistas dentro de Mes; no se borran.
- Solo se quita CSS que ninguna pantalla usa, comprobado por las pruebas. Ninguna función ni pestaña se retira.

## Reglas para tener menos problemas

1. **Un PR por fase**, en borrador, con pruebas verdes antes de pedirte revisión. Nunca se junta a main sin tu sí.
2. **Nada de datos perdidos:** todo campo nuevo es opcional, con migración en SQLite y en el navegador, y pasa por exportar → importar.
3. **Los dos runtimes iguales:** cada cambio de datos va en `server/` y en `src/clientStore.js`, y lo prueba `verify-save-contract.js`.
4. **Deshacer siempre:** cada acción nueva tiene etiqueta en `undoHistory.js`.
5. **Prueba de navegador por pantalla nueva**, en escritorio y 390 px, sin desborde ni errores.
6. **Vista previa** de cada fase para que la veas antes de revisar el código.

## Orden y tamaño estimado

| Fase | Tamaño | Depende de |
|---|---|---|
| 0 | decisión tuya | — |
| 1 | chico | 0 |
| 2 | mediano | 1 |
| 3 | mediano | 1 |
| 4 | mediano-grande | 1 |
| 5 | chico | 2, 3, 4 |

Las fases 2, 3 y 4 son independientes entre sí: se pueden hacer en el orden que prefieras.
