# Panel financiero

App web del libro de Excel de Axcel. Los campos amarillos se editan en el navegador. Lo demás se calcula solo.

Web app for Axcel’s Excel workbook. Yellow fields are editable in the browser; everything else is calculated.

**Requisitos / Requirements:** Node.js 22+. Este repo no incluye `node_modules` ni la base de datos. Al arrancar por primera vez se crea `data/panel.db` y se llena con los datos del libro. / This repo does not ship `node_modules` or the database. On first start it creates `data/panel.db` and seeds it from the workbook.

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/Axcelsosa15/panel-financiero?quickstart=1)

---

## Vista previa de Vercel (rama de pruebas)

`npm run build:preview` compila el panel estático con almacenamiento del navegador, desde la raíz del dominio. `vercel.json` selecciona este comando: `npm run build` corresponde al modo Express/SQLite y no funciona en alojamiento exclusivamente estático. La preview no comparte localStorage con GitHub Pages ni con otras URLs de deploy. No importar datos reales para validar una rama de prueba.

## GitHub Pages (panel completo / full panel)

Tras activar Pages, la URL típica es:

**https://axcelsosa15.github.io/panel-financiero/**

Ahí se abre el **panel completo**, con menú lateral en tres salas:

- **Flujo:** Panorama, Movimientos, Mes, Presupuesto, Próximos, Anual, Cheque
- **Patrimonio:** Cuentas, Pasivos, Balance, Capital, Fondeo, Etapas
- **Herramientas:** Guía, Simulador, Categorías, Ajustes

(Semana y Día se abren desde Mes. Preferencias de orden/ocultar del menú: solo en ese navegador.)

- Primera visita: **hogar vacío** (categorías + 12 meses de plan) — sin libro personal. Empezar en Panorama o importar JSON en Guía
- Campos amarillos editables; los cambios se guardan en **localStorage** de ese navegador
- Sin auth y sin servidor Node en Pages (la lógica de `finance.js` corre en el cliente)
- La semilla de ejemplo con datos inventados (`server/seed-data.json`, total pagado **$175** / libre **Jul-2029**; desde AUD-032 los $570 del Carro anotados en «fijo» ya no cuentan como pago) queda como fixture de pruebas y arranque SQLite local

**Activar una vez / Enable once:** repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**. El workflow `.github/workflows/pages.yml` hace `npm run build:pages` (base `/panel-financiero/`) y publica `dist/` al hacer push a `main` (o *workflow_dispatch*). Si la URL sigue en 404, falta ese paso o la aprobación del environment `github-pages`.

---

## Abrir en GitHub Codespaces (Node + SQLite)

1. Usa el badge de arriba o en el repo: **Code → Codespaces → Create codespace on `main`**.  
2. Espera a que termine `postCreateCommand` (`npm ci`). Node 22; puertos **5173** y **8787**.  
3. En la terminal del codespace:

```bash
npm run dev
```

4. Abre la URL del puerto **5173** (UI + proxy a la API). Vite permite el hostname `*-5173.app.github.dev` vía `CODESPACE_NAME`.

**Alternativa en Codespaces (build + un solo puerto):**

```bash
npm run build
npm start
```

Abre el puerto **8787**.

---

## Clonar y correr en local / Clone and run locally

```bash
git clone https://github.com/Axcelsosa15/panel-financiero.git
cd panel-financiero
npm ci
```

### Desarrollo / Development

```bash
npm run dev
```

- UI: http://127.0.0.1:5173/
- API: http://127.0.0.1:8787/

Por defecto la UI y la API solo responden en esta computadora: la API no pide
contraseña, así que no se abre a la wifi. Para abrirla desde el móvil en tu red
de casa, arráncalo con `PANEL_HOST=0.0.0.0 npm run dev` (o `PANEL_HOST=0.0.0.0 npm start`).
Cualquiera en esa misma red podrá leer y cambiar los datos mientras esté abierto.
En Codespaces se abre solo, porque el puerto reenviado ya es privado de tu cuenta.

### Producción local / Local production-like

```bash
npm run build
npm start
```

Abre http://127.0.0.1:8787

Si la carpeta `dist` ya está generada, puedes omitir `npm run build` y usar solo `npm ci` + `npm start`.

### Build estático para Pages / Static Pages build

```bash
npm run build:pages
```

Genera `dist/` con `base` `/panel-financiero/` y almacén cliente (`VITE_CLIENT_STORE=1`).

---

## Comprobar los datos del libro / Verify seed data

```bash
npm test
npm run test:client
```

Las pruebas usan el 16 de diciembre de 2026 y tienen que dar:

- total pagado histórico: $175 (desde AUD-032; antes $745 con los pagos del Carro en «fijo»)
- libre de deudas con avalancha: Jul-2029

`npm test` usa SQLite con la semilla de ejemplo (datos inventados). `npm run test:client` comprueba esa fixture en memoria y el hogar vacío de primera visita en Pages.

Pruebas sueltas útiles:

```bash
npm run test:storage   # cuarentena, cuota, respaldo y parsers compartidos
npm run test:api       # 404s, escrituras atómicas y respaldo previo a importar (levanta el servidor)
npm run test:save      # cada acción devuelve un estado que save() puede adoptar
npm run test:undo      # agrupación por gesto, bajas múltiples y alcance del deshacer
```

### Rendimiento de una edición

Guardar un campo cuesta ~90 ms en un mes con 360 movimientos (~1.800 campos
editables, ~10.000 nodos). Antes eran ~370 ms. Dos reglas que lo sostienen:

- **`--shell-offset` vive en `<html>`.** Cada escritura invalida el estilo del
  documento entero y cada `getBoundingClientRect` fuerza un layout síncrono. Por
  eso `useShellOffset` no lleva `state` en sus dependencias (cambia en cada
  edición) y tolera 1px: el indicador «Guardando…» hace crecer la línea de
  contexto ~1,14px durante un frame, y reaccionar a ese píxel costaba >100 ms
  por edición. Si añades algo que escriba variables CSS en la raíz durante un
  guardado, vuelve a medir.
- **`save()` adopta el estado que devuelve la acción** en vez de volver a
  pedirlo. Todos los endpoints devuelven el estado recalculado; `isStatePayload`
  lo comprueba por forma y, si no encaja, recarga. `npm run test:save` fija ese
  contrato en los dos runtimes: si un método nuevo devuelve otra cosa, falla ahí
  en vez de dejar el panel con medio estado.

El cuello de botella no es el cálculo financiero: `compute()` sobre el libro son
~1 ms, y ~1,7 ms con 12× los movimientos.

Para volver a la semilla del libro en local: detén la app, borra `data/panel.db` y vuelve a arrancar. En Pages: **Guía → Empezar de cero** (hogar vacío) o borra el localStorage del sitio; para restaurar datos usa **Importar JSON**.

Desde Guía se descarga Excel o JSON, y se puede **importar** un JSON del mismo formato (con «Reemplazar todo» + confirmación).

**Copia de `data/panel.db`:** en el runtime local (Node/SQLite), detén la app y copia el archivo `data/panel.db` a un sitio seguro. Eso respalda el hogar completo; el JSON exportado es la alternativa portable (también en Pages / localStorage).

### La cabecera: presupuesto de alto y de controles

La barra superior es sticky y sale en todas las pantallas, así que lo que se le
añade se le quita al contenido para siempre. Había llegado a seis controles
—cuatro de ellos ajustes de la propia interfaz— y al **25% de la pantalla de un
móvil** antes de enseñar un solo dato.

| | antes | ahora |
|---|---|---|
| Alto (móvil 390px, 3 cifras) | 213px | **163px** |
| Alto (móvil, 1 cifra) | 213px | **128px** |
| Controles visibles arriba | 6 | **3** |

Tres reglas, y `server/verify-topshell-browser.mjs` (en CI) falla si se rompen:

- **Arriba solo va lo que es trabajo**: «+ Nuevo» y «Buscar». Densidad, panel
  superior y personalizar son ajustes de la vista y viven en el menú `⋯`. El
  botón «Listo» sí vuelve a la barra en modo edición: es un estado del que hay
  que poder salir de un toque.
- **Nada se dice dos veces.** La migaja ya no repite el grupo de navegación
  («Flujo», «Patrimonio»): lo dicen el antetítulo de la página y el menú. La
  página sí se queda, porque la cabecera es sticky y el `<h1>` se va al hacer
  scroll.
- **Una cifra sin valor no se pinta.** Las baldosas que valían «—» costaban
  ~130px sin decir nada. `$0` sí se muestra: cero es un dato.

En móvil la barra es **una sola fila** (marca, «+ Nuevo», Buscar, `⋯`) y las
cifras van en una línea cada una, sin su pie. La rejilla de cuatro columnas a
todo el ancho que había en `workspace.css` se hizo para los cuatro botones
viejos y obligaba a una segunda fila medio vacía.

### Desplazamiento de un mes cargado

Un mes con 360 movimientos es un documento de ~60.000px en escritorio y
~173.000px en un móvil de 390px: 205 pantallas. Antes el navegador construía
**~27.000 objetos de layout** y gastaba ~0,5 s de recálculo de estilo para
pintar sobre todo lo que nadie estaba mirando.

`content-visibility: auto` en `.txn` deja que se salte estilo, layout y pintado
de las filas fuera de pantalla. Medido con 360 movimientos:

| | antes | ahora |
|---|---|---|
| Objetos de layout (escritorio) | 27.143 | 2.183 |
| Objetos de layout (móvil 390px) | 27.216 | 1.654 |
| Recálculo de estilo | 501 ms / 407 ms | 25 ms / 22 ms |
| Layout | 99 ms / 81 ms | 35 ms / 26 ms |

**La trampa está en `contain-intrinsic-size`.** No vale el alto de la fila: en
Chromium una fila saltada acaba midiendo *la estimación + 22px*, así que el
valor es el alto real menos ~22 (129px en escritorio para una fila de 150,5px;
440px en móvil para una de ~460). Si no coincide, la barra de desplazamiento
miente y pega saltos mientras bajas, que es peor que el problema original. Con
los valores actuales el documento queda a 0,3-0,4% del alto real, y
`server/verify-scroll-browser.mjs` (en CI) falla si alguien cambia el alto de la
fila y la estimación se queda atrás.

El scroll en sí **no** generaba trabajo de hilo principal: medido con rueda
real, 8.000px de recorrido dan 0 recálculos de estilo y 0 layouts. El coste
estaba en construir y mantener el documento entero, no en moverlo.

### Red de seguridad de los datos

El panel no borra datos que no puede leer y deja por dónde volver tras una operación destructiva.

- **Payload ilegible (Pages):** si lo guardado en `localStorage` no es JSON válido o no tiene la forma esperada, el panel **no lo sobrescribe**. Aparta una copia en `panel-financiero-model-v1.cuarentena` y muestra «No se pudo cargar el panel» con los botones **Reintentar** y **Descargar copia dañada**, que baja lo guardado tal cual.
- **Almacenamiento lleno o bloqueado:** la escritura fallida da un mensaje concreto («descarga el JSON…») y lo que ya estaba guardado sigue intacto.
- **Deshacer (Pages):** `Importar JSON` y `Empezar de cero` guardan antes un respaldo. Guía muestra entonces **Deshacer** / **Descartar**; deshacer también copia antes lo de ahora.
- **Dónde viven las copias (Pages):** el respaldo y las copias diarias están en IndexedDB (`src/copiasDb.js`); en `panel-financiero-model-v1.respaldo` queda solo su ficha. Si IndexedDB falla, van a `localStorage` como antes. El hogar vivo sigue en `localStorage`.
- **Respaldo previo a importar (Node):** `POST /api/import` vuelca el hogar actual en `data/backups/panel-antes-de-importar-<fecha>.json` antes de reemplazar nada, y devuelve esa ruta en `backupPath`. Esa carpeta está en `.gitignore`: contiene datos personales.
- **Escrituras atómicas (Node):** transferencias, renombrar deuda o categoría, borrar un mes o una cuenta de inversión y guardar ajustes van dentro de una transacción SQLite. Una operación que falla a medias no deja media transferencia ni pagos huérfanos.

### Deshacer una baja

Al quitar una fila —movimiento, pasivo, categoría, línea de presupuesto, mes,
cuenta, evaluación, inversión, meta, ahorro, transferencia o pago suelto—
aparece una barra con **Deshacer** y **Descartar**.

- **Se agrupa por gesto, no por fila.** «Quitar 8 movimientos» son 8 bajas
  seguidas, pero un solo deshacer: `save()` abre un grupo y lo manda en la
  cabecera `X-Undo-Group` (Node) o por `beginUndoGroup()` (Pages), y
  `server/undoHistory.js` guarda **una** foto, la del estado previo al gesto.
  Sin eso, deshacer devolvería una fila y parecería que funcionó.
- **Solo bajas.** Editar un campo no entra: el valor anterior sigue a la vista y
  se vuelve a teclear; una fila borrada no.
- **Profundidad 1.** En Pages sobrevive a recargar y a lo que llega de otro
  aparato (salvo que choque con lo borrado), pero no a cerrar la app; en Node
  se pierde al reiniciar el proceso. Para lo irreversible de verdad —importar, empezar de
  cero— está el respaldo de arriba, que sí sobrevive.
- Una baja que el servidor rechaza (404) **no** deja deshacer pendiente: la
  barra no dice «Se quitó» de algo que sigue ahí.
- **Atajo `Ctrl`/`⌘`+`Z`**, pero solo con el foco fuera de un campo de texto:
  dentro, esa tecla tiene que seguir deshaciendo lo tecleado, que es lo que el
  navegador ya hace gratis y lo que se espera. La prueba de navegador cubre las
  dos mitades, incluida la negativa.

`npm run test:undo` fija la agrupación en los dos runtimes,
`npm run test:api` el camino real por HTTP con la cabecera, y
`server/verify-undo-browser.mjs` (en CI) el botón de la fila, el borrado
múltiple y la concordancia del texto («Se quitó el movimiento» frente a
«Se quitaron 8 movimientos»).

---

## Etapas del plan financiero

`#/etapas` muestra el progreso calculado con los datos registrados: emergencia, estabilidad, deuda, protección y crecimiento. Las últimas cuatro semanas completas se agrupan de viernes a jueves, independientemente del mes seleccionado. Los objetivos son reglas orientativas del panel, no certificaciones de salud financiera; verifica que todos los movimientos, saldos y pasivos estén registrados. No se escriben datos ni se ejecutan pagos desde esta página.

## Cheque

Abre Flujo → Cheque o `#/cheque` (también desde Panorama). El escenario es temporal y no registra movimientos. El saldo inicial sugerido suma banco y efectivo. Verifica el saldo conciliado, especialmente si registraste movimientos futuros o sin cuenta.

El próximo cobro comienza en el siguiente viernes y se puede mover dentro de siete días. Introduce el neto previsto, los gastos pendientes hasta cobrar y el gasto semanal posterior. Incluye manualmente atrasos, pagos sin fecha, ahorros previstos y otras salidas que no sean fijos o mínimos ya computados.

Disponible = saldo inicial menos gastos previos, pago extra, vencimientos hasta el día del depósito inclusive y reserva protegida. Los cobros se aplican después de los vencimientos del mismo día. Los escenarios de 7, 30, 90 y 365 días repiten el cheque y los gastos semanales, además de los importes mensuales. No amortizan las deudas.

### Escenarios de deuda y horas extra

En Cheque, el neto habitual se repite semanalmente. Las horas extra se multiplican por la tarifa neta adicional y se suman solo al primer depósito.

El comparador aplica el pago único a los saldos actuales y compara Avalancha / Bola de nieve / Híbrida con su versión sin ese pago. Mantiene la suma inicial de mínimos como presupuesto mensual. No hay límite de quince filas. Los escenarios no efectúan pagos ni mutan el modelo.

Guía corta de integración: [docs/panel-coordination.md](docs/panel-coordination.md).

---

## Privacidad / Privacy

El seed público en Pages es un snapshot de demostración del libro (no un hogar vacío). Los cambios quedan solo en el navegador del visitante. La API Node local no lleva auth: no la expongas en internet abierta.

## Meses de atraso en una deuda

El ciclo de pago solo mira el mes en curso. Por sí solo nunca puede decir que
una deuda lleva cuatro meses sin pagarse: como mucho marca «vencido hace 11
días» y cobra **un** mínimo. El dato que falta lo pone la persona en la columna
**Meses atraso** de Pasivos:

| Valor | Qué hace |
| --- | --- |
| vacío | manda el ciclo: vencido = 1 mes |
| `N ≥ 1` | manda sobre el ciclo, y vale **aunque la deuda no tenga día de pago** |
| `0` | «al día», sin tener que registrar el pago |

El monto atrasado pasa a ser `mínimo × meses − lo pagado en el ciclo`. El ajuste
manual de **Dinero atrasado** sigue ganando a ese cálculo, y una deuda saldada
(balance ≤ 0) nunca cobra atraso aunque queden meses apuntados.

**Pagos anticipados** (`server/earlyPayments.js`): un pago hecho a 7 días o menos
del vencimiento del mes siguiente cubre ese vencimiento, pero solo con lo que
sobre después de completar el de su propio mes. El primer pago registrado de una
deuda o un gasto fijo va entero al vencimiento cercano. No aplica con meses de
atraso anotados ni con cuotas a medida. El gasto sigue contando en el mes en que
se hizo.

**Presupuesto**: «Gastado» es todo lo anotado en el mes, igual que en Hoy. Cada
movimiento cuenta en una sola línea; lo que ninguna cubre sale en el aviso «sin
línea». La vista de una semana solo suma las líneas de esa semana.

El semáforo y la fila de totales muestran el peor atraso de la cartera, y el
plan de Cheque avisa con los meses en vez de con la fecha del ciclo.

`npm run test:overdue` fija el cálculo en los dos runtimes; la suite de
navegador `server/verify-overdue-browser.mjs` fija que la columna sea editable
aunque el ciclo no marque atraso (si no, no habría forma de apuntar un atraso
viejo).

## Registrar un pago de una deuda

Cada acreedor tiene un botón **Pagar** en Pasivos. La decisión que importa ahí
no es el botón, es **dónde escribe**: el proyecto ya tenía dos sitios donde
cabe un pago, y usar los dos a la vez es justo lo que el motor marca como
`doubleCountRisk`.

| Camino | A dónde llega |
| --- | --- |
| Movimiento del libro, sección «deuda» | Mes, Día, Pagado, Estado, el ciclo que decide el atraso, el flujo del mes, el plan de Cheque y el saldo de la cuenta que elijas |
| Pago suelto | solo al total pagado de la deuda |

El botón escribe **un** movimiento del libro, que es el camino que llega a
todas partes, y nada más. Además baja los meses de atraso por mínimos enteros
cubiertos (pagar $600 con un mínimo de $150 baja cuatro meses), porque si no,
la deuda seguiría diciendo «4 meses atrasado» después de ponerse al día.

Lo que **no** hace: tocar el balance de la deuda. Ese campo lo llevas tú y el
panel ya calcula el «balance después» restando lo pagado; decrementarlo aquí lo
contaría dos veces.

Si la fecha que eliges no tiene mes en el libro, el guardado se bloquea con un
aviso en vez de caer a ciegas en el mes activo.

`npm run test:pago` fija las reglas; `server/verify-pago-browser.mjs` fija en
CI que un pago deje un solo movimiento y que aparezca en Mes.
