# 30 mejoras a lo que ya existe en el panel

Actualizado: 25 dic 2026

Son 30 arreglos a pantallas y funciones que ya tienes, no funciones nuevas: la mitad quitan toques o pérdidas de lo escrito, y la otra mitad hacen que dos pantallas digan la misma cifra. No repiten nada de la [primera lista](mejoras-30.md) ni de lo que ya está en curso. Cada problema sale de leer el código de `main` del 25 dic; nada se probó en un iPhone.

## Resumen

Ordenadas por cuánto mejoran tu día a día frente al trabajo. Esfuerzo: S = una tarde, M = uno o dos días. Carril: **Claude** toca pantallas (.jsx, .css); **Codex** toca reglas y cálculos (`server/`, `src/clientStore.js`, `src/sync/` y los .js de lógica). «Codex → Claude»: Codex hace la regla y después Claude la conecta en pantalla.

| # | Mejora | Pantalla | Carril | Esfuerzo | Riesgo |
| --- | --- | --- | --- | --- | --- |
| 1 | «+ Anotar» abre la hoja, no la pestaña | Hoy | Claude | S | Bajo |
| 2 | La fecha y la hora se toman al guardar, no al abrir | Anotar | Claude | S | Bajo |
| 3 | La emoción a la vista, sin «Añadir detalles» | Anotar | Claude | S | Bajo |
| 4 | Los topes cuentan lo que no tiene categoría | Hoy › Topes | Codex → Claude | M | Bajo |
| 5 | Asignar categoría en un toque | Pendientes | Claude | S | Bajo |
| 6 | Pagar y Marcar pagado sugieren la cuenta de siempre | Pasivos, Pagos fijos | Codex → Claude | S | Medio |
| 7 | Planear un gasto pide la cuenta | Metas › Próximos | Claude | S | Bajo |
| 8 | «Por día» sin renta, deudas ni ahorro | Hoy | Codex → Claude | M | Medio |
| 9 | Editar límites no pierde lo escrito y confirma | Límites | Claude | S | Bajo |
| 10 | Un doble toque no crea dos evaluaciones ni dos metas | Fondeo, Capital | Claude | S | Bajo |
| 11 | Un movimiento nuevo cae en la semana de su fecha | Semana, Día | Codex | S | Medio |
| 12 | «Agregar» en Semana y Día no duplica y confirma | Semana, Día | Claude | S | Bajo |
| 13 | Apartar sin botones cuando ya está todo apartado | Metas › Apartar | Claude | S | Bajo |
| 14 | Editar un monto no lo deja vacío ni en $0 | Editar movimiento | Codex → Claude | S | Medio |
| 15 | La tarjeta de Cierre mira la noche que vas a cerrar | Hoy | Claude | S | Bajo |
| 16 | Poner o cambiar la emoción después de guardar | Editar movimiento | Claude | S | Bajo |
| 17 | Poner «Pagada» guarda la fecha del pago | Fondeo | Codex → Claude | S | Bajo |
| 18 | Resumen de metas usa el día del panel | Metas › Resumen | Claude | S | Bajo |
| 19 | El día de pago se pone en Pagos fijos | Pagos fijos | Claude | S | Bajo |
| 20 | «Restablecer» en Cheque ya no borra lo guardado sin preguntar | Cheque | Claude | S | Bajo |
| 21 | Solo las emociones de impulso cuentan como impulso | Patrones | Codex | S | Bajo |
| 22 | Las líneas semanales no salen como mensuales | Límites | Codex → Claude | S | Medio |
| 23 | Arriba y abajo en Pasivos, el mismo mínimo | Pasivos | Codex → Claude | S | Medio |
| 24 | Cada meta y cada criterio enlaza a donde se arregla | Metas › Resumen | Claude | S | Bajo |
| 25 | La sincronización recuerda la última vez y si falta subir algo | Más | Codex → Claude | M | Bajo |
| 26 | El aviso de respaldo mira la nube y se puede posponer | Hoy | Codex → Claude | S | Bajo |
| 27 | Límites por semana: candado y los avisos de la vista vieja | Límites por semana | Claude | M | Bajo |
| 28 | «Plan por categoría» en Mes cuenta igual que Límites | Mes | Codex → Claude | M | Medio |
| 29 | Cambiar la estrategia de deudas muestra el antes y el después, con Deshacer | Pasivos | Claude | S | Bajo |
| 30 | Fondeo muestra primero las cuentas activas | Fondeo | Claude | S | Bajo |

23 son S y 7 son M. Confianza: \[Seguro\] lo vi en el código · \[Probable\] leído, sin correrlo · \[Suposición\] depende de cómo usas el panel.

## Detalle de la 1 a la 10

### 1. «+ Anotar» abre la hoja, no la pestaña

- **Hoy:** los dos enlaces de Hoy, «+ Anotar» y «Anotar un gasto», van a la ruta `/hoy/anotar` (`src/simple/Hoy.jsx:313` y `:358`). Esa pestaña monta el formulario sin `onSaved`, así que después de guardar te quedas ahí y no ves el movimiento en Hoy. El botón + de arriba sí abre la hoja, que se cierra sola y dice «Guardado». Son dos formas distintas de hacer lo mismo. \[Seguro\]
- **Cambio:** cambiar los dos enlaces por botones que llamen a `onQuickAdd("variable")`, que ya llega a esa parte de Hoy. La ruta `/hoy/anotar` sigue para quien la abra directo.
- **Listo cuando:**
  - Tocar «+ Anotar» abre la hoja y la dirección sigue en `#/hoy`.
  - Al guardar, la hoja se cierra, sale «Guardado: $X» y el gasto aparece en Movimientos de hoy.
  - Los botones miden 44 px o más.
- **Archivos:** `src/simple/Hoy.jsx`; revisar `server/verify-simple-links.js` y las pruebas de navegador que buscan esos enlaces.
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 2. La fecha y la hora se toman al guardar, no al abrir

- **Hoy:** el formulario fija la fecha y la hora cuando se abre (`src/simple/GastoRapido.jsx:101-102`). Si lo dejas abierto 40 minutos, el gasto se guarda con la hora de cuando lo abriste. Después de medianoche, un gasto de las 12:10 AM queda con la fecha de ayer, porque el cambio de día espera a que no haya borrador (`src/useDayRollover.js:64`). Eso ensucia Patrones por hora y los topes del día. \[Seguro\]
- **Cambio:** al guardar, si no tocaste la fecha ni la hora y no es Previsto, tomar la fecha del panel y la hora de ese momento. Mientras no las toques, mostrar «Ahora».
- **Listo cuando:**
  - Abierto a las 11:58 PM y guardado a las 12:02 AM, queda con fecha del día nuevo y hora 12:02 AM.
  - Una fecha u hora elegida a mano se respeta tal cual.
  - El borrador recuperado sigue funcionando.
- **Archivos:** `src/simple/GastoRapido.jsx`, `server/verify-gasto-rapido-browser.mjs`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude (es lógica, pero vive en el archivo de la pantalla)

### 3. La emoción a la vista, sin «Añadir detalles»

- **Hoy:** «¿Cómo te sentías?» solo aparece al abrir «Añadir detalles», que empieza cerrado (`GastoRapido.jsx:418-430`). Patrones te pide justo eso: «Al guardar uno en Anotar, toca la emoción» (`src/simple/Patrones.jsx:124`). Es el dato que alimenta Patrones y Retos, y hoy cuesta un toque extra. \[Seguro\]
- **Cambio:** sacar los 5 chips de emoción de los detalles y ponerlos debajo de Categoría cuando el gasto es Salida y Realizado. Siguen siendo opcionales.
- **Listo cuando:**
  - Al abrir la hoja en Salida y Realizado, los chips se ven sin abrir nada.
  - En una pantalla de 600 px de alto, Guardar sigue visible sin hacer scroll.
  - Con Previsto, Entrada, Deuda o Ahorro, los chips no salen.
- **Archivos:** `src/simple/GastoRapido.jsx`, un rango de `src/simple/simple.css`, `server/verify-gasto-rapido-browser.mjs`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 4. Los topes cuentan lo que no tiene categoría

- **Hoy:** los topes de hoy, semana y mes solo suman los gastos cuyo nombre coincide con una categoría (`src/simple/topes.js:129`). El guardado de 2 toques deja el gasto sin categoría (`GastoRapido.jsx:38`) y lo manda a Pendientes. Entonces Topes dice «Quedan $X» mientras el número grande de Hoy dice «Pasado hoy». Los retos por categoría tienen el mismo hueco (`src/simple/conducta.js:263-268`). \[Seguro\]
- **Cambio:** que los topes devuelvan además lo gastado sin categoría en cada periodo, y que la tarjeta muestre «+ $X sin categoría (no entra en ningún tope) · Asignar →» con enlace a Pendientes. Los totales no cambian.
- **Listo cuando:**
  - Un gasto de $20 sin categoría hoy muestra «+ $20 sin categoría» en los topes de hoy y de la semana.
  - Al asignarle categoría, la línea desaparece y el tope de esa categoría baja.
  - `server/verify-topes.js` tiene un caso nuevo para esto.
- **Archivos:** Codex: `src/simple/topes.js`, `server/verify-topes.js` · Claude: `src/simple/TopesWidget.jsx`
- **Esfuerzo · riesgo · carril:** M · bajo · Codex → Claude

### 5. Asignar categoría en un toque

- **Hoy:** en Pendientes hay que elegir la categoría y luego tocar «Asignar» (`src/simple/Organizar.jsx:648-658`). Un solo «ocupado» bloquea toda la lista mientras se guarda una fila (`:592`, `:601`), y al terminar no hay mensaje: la fila solo desaparece. \[Seguro\]
- **Cambio:** guardar al elegir la categoría y quitar el botón «Asignar». Llevar la cuenta de filas ocupadas una por una. Mostrar «Asignado a X · quedan N».
- **Listo cuando:**
  - Elegir una categoría guarda la fila con un toque.
  - Se pueden asignar dos filas seguidas sin esperar a la primera.
  - Si falla, la fila vuelve con lo elegido.
- **Archivos:** `src/simple/Organizar.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 6. Pagar y Marcar pagado sugieren la cuenta de siempre

- **Hoy:** la hoja de Pagar vuelve a «Sin cuenta» cada vez que se abre (`src/PagoDeuda.jsx:48`), y Marcar pagado en Pagos fijos tampoco pone cuenta (`src/simple/pagosFijos.js:193-205`). Cheque avisa después que esos pagos «no cuentan como pagos hasta que indiques la cuenta» (`src/simple/Cheque.jsx:153-154`). Cada pago crea trabajo extra. \[Seguro\]
- **Cambio:** una función que devuelva la última cuenta usada para ese nombre y esa sección. Con ella se elige la cuenta al abrir Pagar y se pone en Marcar pagado. La cuenta elegida se ve antes de guardar.
- **Listo cuando:**
  - Si el último pago de una deuda salió de la cuenta X, Pagar abre con X elegida.
  - Marcar pagado de un fijo pagado antes desde X crea el movimiento con X.
  - Sin historial sigue en «Sin cuenta», y la función tiene su prueba.
- **Archivos:** Codex: la función en `src/debtPayment.js` o `src/simple/pagosFijos.js` y su prueba · Claude: `src/PagoDeuda.jsx`, `src/simple/PagosFijos.jsx`
- **Esfuerzo · riesgo · carril:** S · medio (cambia de qué cuenta sale el dinero, por eso se ve antes de guardar) · Codex → Claude

### 7. Planear un gasto pide la cuenta

- **Hoy:** «+ Planear gasto para apartar» crea el plan sin cuenta (`src/simple/Futuro.jsx:68-89`). Liquidez diaria deja fuera todo plan sin cuenta (`src/liquidityTimeline.js:76`), así que ese gasto no baja tu saldo proyectado y la lista lo marca «Sin cuenta». La base ya acepta la cuenta (`src/clientStore.js:1802`). \[Seguro\]
- **Cambio:** agregar el campo de cuenta al formulario cuando el plan tiene fecha, como ya hace Confirmar pago (`Futuro.jsx:539`). Por defecto, la cuenta del último plan. Las ideas sin fecha siguen sin cuenta.
- **Listo cuando:**
  - Un plan con fecha aparece en Liquidez diaria ese día y baja el mínimo antes del cobro.
  - La fila en Próximos muestra el nombre de la cuenta.
  - Crear una idea sin fecha funciona igual que hoy.
- **Archivos:** `src/simple/Futuro.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 8. «Por día» sin renta, deudas ni ahorro

- **Hoy:** el presupuesto por día reparte lo que queda del mes entre los días que faltan (`src/simple/hoyResumen.js:51-58`), y lo que queda incluye fijo, deuda y ahorro (`src/simple/simpleModel.js:64-68`). A principio de mes el «por día» sale inflado con la renta sin pagar, y el día que pagas la renta Hoy marca «Pasado hoy». Además no cuadra con «Para gastar», que en la misma pantalla sí quita lo comprometido (`src/simple/hoyWidgets.js:24`). \[Seguro\] la fórmula; \[Probable\] cuánto se nota, depende de tus líneas fijas.
- **Cambio:** calcular el ritmo solo con lo que puedes gastar: restar lo que falta pagar de fijo, deuda y ahorro del mes, y comparar contra lo variable gastado hoy. Una sola fórmula, porque las notificaciones y los widgets del iPhone usan la misma (`src/ritmoSnapshot.js`).
- **Listo cuando:**
  - Con $800 de renta sin pagar, el «por día» no los cuenta.
  - Pagar la renta hoy no cambia el estado a «Pasado hoy».
  - Hoy, los widgets y las notificaciones dan la misma cifra, con prueba en `server/verify-hoy-resumen.js`.
- **Archivos:** Codex: `src/simple/hoyResumen.js`, `src/ritmoSnapshot.js`, `server/verify-hoy-resumen.js` · Claude: lo que `src/simple/Hoy.jsx` pasa como gastado hoy
- **Esfuerzo · riesgo · carril:** M · medio (cambia la cifra principal de Hoy) · Codex → Claude

### 9. Editar límites no pierde lo escrito y confirma

- **Hoy:** en Límites, los cambios del modo edición viven solo en la pantalla, sin guardia de borrador (solo Varios la tiene, `src/simple/Organizar.jsx:84`). Si cambias de pestaña o la app se recarga, se pierde todo. Al guardar solo se cierra la edición, sin mensaje (`:395-397`). \[Seguro\]
- **Cambio:** proteger el borrador mientras editas, mostrar «Guardaste N límites» al terminar y pedir confirmación en Cancelar si hay cambios.
- **Listo cuando:**
  - Con un límite cambiado, salir de la pestaña pide confirmación.
  - Después de guardar se ve cuántas líneas cambiaron.
  - Cancelar sin cambios no pregunta nada.
- **Archivos:** `src/simple/Organizar.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 10. Un doble toque no crea dos evaluaciones ni dos metas

- **Hoy:** «Nueva evaluación» y «Marcar pagada» en Fondeo (`src/pages/PropFirms.jsx:111`, `:120-151`) y «Agregar meta» en Capital (`src/pages/Equity.jsx:487-538`) no bloquean el botón mientras guardan. Cuentas sí lo hace (`src/pages/Cuentas.jsx:45`). Ninguno dice que guardó. \[Seguro\] que falta el bloqueo; \[Probable\] que duplica.
- **Cambio:** usar el mismo bloqueo que Cuentas, poner «Guardando…» en el botón y avisar al terminar. Aprovechar para agregar el manejo de error que falta en los selectores de estado y fecha de Fondeo (`PropFirms.jsx:241`, `:250`, `:265`).
- **Listo cuando:**
  - Dos toques seguidos en Agregar crean una sola evaluación, y una sola meta en Capital.
  - El botón dice «Guardando…» y queda desactivado mientras guarda.
  - Si falla, los campos se quedan con lo escrito.
- **Archivos:** `src/pages/PropFirms.jsx`, `src/pages/Equity.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

## Detalle de la 11 a la 20

### 11. Un movimiento nuevo cae en la semana de su fecha

- **Hoy:** «Agregar movimiento» en Semana y Día manda la semana que estás viendo junto con una fecha que puedes cambiar (`src/simple/SemanaDia.jsx:204-212`, `:236`). Al crear, la base guarda esa semana tal cual (`src/clientStore.js:1636`, `server/index.js:934`). Al editar, en cambio, sí recalcula la semana desde la fecha (`server/index.js:986`). Un gasto con fecha de la semana 4 agregado desde la semana 2 se queda en la 2, el panel después dice «Va en Semana 4» y cuenta mal las líneas semanales. \[Seguro\]
- **Cambio:** al crear, si la fecha es válida y cae en el mes, sacar la semana de la fecha. Solo sin fecha se usa la semana que llega. Igual que al editar.
- **Listo cuando:**
  - Crear con semana 2 y fecha de semana 4 guarda semana 4, en el navegador y en el servidor local.
  - Sin fecha se respeta la semana que llega.
  - Una prueba nueva lo cubre y la suite completa sigue en verde.
- **Archivos:** `src/clientStore.js`, `server/index.js`, una prueba en `server/verify-*.js`
- **Esfuerzo · riesgo · carril:** S · medio (toca datos; los movimientos ya guardados mal no se arreglan solos) · Codex

### 12. «Agregar» en Semana y Día no duplica y confirma

- **Hoy:** el botón «Agregar» (`src/simple/SemanaDia.jsx:198-217`, `:250`) sigue activo mientras guarda, así que un doble toque crea dos movimientos. Al guardar no hay mensaje ni guardia de borrador, y el monto no se limpia de caracteres raros como en Varios (`src/simple/Organizar.jsx:211`). \[Seguro\]
- **Cambio:** bloquear el botón mientras guarda, mostrar «Agregado: X por $Y», proteger el borrador si hay nombre o monto escritos y limpiar el monto igual que Varios.
- **Listo cuando:**
  - Dos toques rápidos crean un solo movimiento.
  - Después de guardar se ve el mensaje.
  - Salir con un monto escrito pide confirmación.
- **Archivos:** `src/simple/SemanaDia.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 13. Apartar sin botones cuando ya está todo apartado

- **Hoy:** cuando falta $0, la condición de `src/simple/Futuro.jsx:418` igual muestra +$10, +$25 y +$50 justo debajo de «Ya tienes todo apartado» (`:416`). El servidor deja apartar de más (`server/plansJournal.js:123` solo impide bajar de 0). Al tocar no hay aviso, solo cambia el número. \[Seguro\]
- **Cambio:** ocultar los botones y el campo cuando ya no falta nada y poner «Listo · confirmar pago». Después de cada apartado, avisar «+$25 apartado para X · faltan $Y».
- **Listo cuando:**
  - Un plan con todo apartado no muestra botones para sumar.
  - Tocar +$25 muestra el aviso con lo que falta.
  - Quitar con un número negativo sigue funcionando.
- **Archivos:** `src/simple/Futuro.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 14. Editar un monto no lo deja vacío ni en $0

- **Hoy:** en Editar movimiento, borrar el monto lo guarda como vacío (`src/simple/TxnEdit.jsx:128`, `src/ui.jsx:87`), y la base acepta vacío y $0 (`src/clientStore.js:1748`, `server/index.js:1033`, `server/fieldParsers.js:87-90`). Anotar sí exige más de cero. Un toque de más deja un movimiento de $0 que cuenta pero no suma. \[Seguro\]
- **Cambio:** Codex: si el movimiento ya tenía monto y no es una fila en blanco de Mes, rechazar vacío o $0 en la base, después de revisar quién crea filas sin monto. Claude: en Editar movimiento, avisar «Pon un monto mayor que cero» y no guardar.
- **Listo cuando:**
  - Borrar el monto y salir del campo no guarda y muestra el aviso.
  - Poner 0 no guarda.
  - Las pruebas de Mes y de movimientos siguen en verde.
- **Archivos:** Codex: `src/clientStore.js`, `server/index.js`, su prueba · Claude: `src/simple/TxnEdit.jsx`
- **Esfuerzo · riesgo · carril:** S · medio en la base (puede haber casos válidos sin monto), bajo en pantalla · Codex → Claude

### 15. La tarjeta de Cierre mira la noche que vas a cerrar

- **Hoy:** la tarjeta de Cierre en Hoy mira si hay cierre del día del calendario (`src/simple/Hoy.jsx:97`, `:393-396`). A las 2 AM, con la noche ya cerrada, te vuelve a invitar a cerrar, mientras la pantalla de Cierre dice «ayer · cerrado» (`src/simple/cierreDia.js:24-27`). Las dos se contradicen. \[Seguro\]
- **Cambio:** que la tarjeta use el mismo día que propone Cierre. Si ya está cerrado, «Anoche: Planeado · Ver cierre →»; si no, «Cerrar ayer →».
- **Listo cuando:**
  - A las 2 AM con la noche cerrada, la tarjeta no invita a cerrar.
  - Después de las 5 AM se comporta como hoy.
  - La tira de la semana no cambia.
- **Archivos:** `src/simple/Hoy.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 16. Poner o cambiar la emoción después de guardar

- **Hoy:** Editar movimiento no tiene emoción y tampoco la muestra (`src/simple/TxnEdit.jsx:82-87`, `:121-167`), aunque la base ya acepta cambiarla (`src/clientStore.js:1747`). Al cerrar el día, que es cuando piensas en lo que gastaste, no puedes marcarla. \[Seguro\]
- **Cambio:** en gastos variables, una fila de chips de emoción que guarda al tocar y se quita con otro toque. La emoción se ve en el detalle.
- **Listo cuando:**
  - Abrir un gasto de hoy y marcar «Aburrido» lo guarda y se ve en el detalle.
  - Tocar otra vez la quita.
  - Patrones refleja el cambio.
- **Archivos:** `src/simple/TxnEdit.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 17. Poner «Pagada» guarda la fecha del pago

- **Hoy:** el botón «Marcar pagada» de Fondeo pone la fecha de hoy si falta (`src/pages/PropFirms.jsx:42-45`), pero el selector de Estado solo manda el estado (`:246-251`) y la base tampoco la pone (`src/clientStore.js:1364-1369`). Una cuenta pagada por el selector queda sin fecha de pago. \[Seguro\]
- **Cambio:** poner la regla en un solo lugar, en la base: si el estado pasa a «pagada» y no hay fecha de pago, poner la de hoy. Quitar esa lógica del botón.
- **Listo cuando:**
  - Cambiar el selector a «Pagada» en una fila sin fecha guarda la de hoy.
  - Una fecha de pago que ya existía no cambia.
  - Hay una prueba para las dos cosas.
- **Archivos:** Codex: `src/clientStore.js` y el servidor local si tiene su copia · Claude: quitar la regla del botón en `src/pages/PropFirms.jsx` (junto con la 10)
- **Esfuerzo · riesgo · carril:** S · bajo · Codex → Claude

### 18. Resumen de metas usa el día del panel

- **Hoy:** Resumen de metas toma la fecha del reloj del aparato (`src/simple/ResumenMetas.jsx:15`, `src/simple/metasResumen.js:170-175`), mientras Hoy y Señales usan la fecha del panel (`src/simple/hoyCatalogo.js:69`, `src/simple/senales.js:213`). Con la app abierta pasada la medianoche, «Ya pasó la fecha» y «aparta $X por semana» no coinciden entre Hoy y el Resumen. \[Seguro\] la diferencia; \[Probable\] que se vea.
- **Cambio:** pasarle la fecha del panel al resumen, como ya hacen las otras dos pantallas. Es un argumento.
- **Listo cuando:**
  - Con la fecha del panel distinta a la del aparato, el Resumen y Hoy dan lo mismo.
  - `server/verify-resumen-metas.js` sigue pasando.
- **Archivos:** `src/simple/ResumenMetas.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude (va con la 24, mismo archivo)

### 19. El día de pago se pone en Pagos fijos

- **Hoy:** «Sin día de pago» manda a poner el día en Límites (`src/simple/PagosFijos.jsx:112`, `:144`), pero esa pantalla no tiene ese campo: su «Día» es un tope de gasto diario, lo que confunde más. El día de pago solo se edita en Límites por semana (`src/simple/PresupuestoCompleto.jsx:156-157`). \[Seguro\]
- **Cambio:** en cada fila sin día, un campo «Día de pago (1-31)» que guarda directo en la línea o en la deuda. El enlace queda como alternativa, pero a Límites por semana.
- **Listo cuando:**
  - Poner 15 en un fijo sin día lo pasa al calendario del mes.
  - Ningún enlace lleva a una pantalla sin ese campo.
  - Un número fuera de 1-31 muestra el error.
- **Archivos:** `src/simple/PagosFijos.jsx` (y su .css si hace falta)
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 20. «Restablecer» en Cheque ya no borra lo guardado sin preguntar

- **Hoy:** «Restablecer escenario» (`src/simple/Cheque.jsx:86-92`, `:125`) deja en blanco el cheque neto, los gastos y la semana (`src/paycheck.js:65-70`), y eso se guarda en la nube a los 0,7 segundos (`src/paycheckScenario.js:155-171`). Un toque sin querer borra tu cheque en todos tus aparatos, sin preguntar y sin deshacer. \[Seguro\]
- **Cambio:** separarlo en dos. «Actualizar saldo y fecha» solo refresca lo del día y no guarda. «Borrar lo guardado» pregunta antes y dice qué montos se borran.
- **Listo cuando:**
  - La acción principal no cambia lo guardado del cheque.
  - Borrar lo guardado pregunta y lista los valores.
  - Cancelar no escribe nada.
- **Archivos:** `src/simple/Cheque.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

## Detalle de la 21 a la 30

### 21. Solo las emociones de impulso cuentan como impulso

- **Hoy:** Patrones marca como impulsivo cualquier día sin Cierre que tenga un gasto con emoción, y cuenta como gasto de impulso cualquier emoción (`src/simple/conducta.js:148-150`, `:172-176`), incluidas «Feliz» y «Con gente» (`server/txnMood.js:12`). Anotar «Feliz» en una cena empeora tus patrones, o sea que castiga el hábito de anotar la emoción. Además, «Con gasto impulsivo» solo mira el Cierre, así que dos tarjetas de la misma pantalla no cuadran. \[Seguro\]
- **Cambio:** una lista de emociones de impulso (propuesta: aburrido, estresado, cansado). Un día solo con emociones fuera de esa lista cuenta como registrado, no como impulsivo. **Tú decides la lista.**
- **Listo cuando:**
  - Un día con un solo gasto «Feliz» y sin Cierre no suma al peor día ni a «En qué se va».
  - Un gasto «Estresado» sí suma.
  - `server/verify-conducta.js` cubre los dos casos.
- **Archivos:** `src/simple/conducta.js`, `server/verify-conducta.js`
- **Esfuerzo · riesgo · carril:** S · bajo · Codex

### 22. Las líneas semanales no salen como mensuales

- **Hoy:** las barras de Límites recorren todas las líneas del presupuesto (`src/simple/simpleModel.js:137-156`), incluidas las que son de una semana (`server/finance.js:1092-1103`). Una línea «Comida · semana 2» sale como otra barra «Comida», con el texto «El límite vale para todos los meses», y las dos comparten tope (`src/simple/Organizar.jsx:361-362`). Hoy y los topes usan la misma lista (`src/simple/Hoy.jsx:680`, `src/simple/topes.js:219`). \[Seguro\] el código; \[Suposición\] cuánto usas líneas semanales.
- **Cambio:** separar las líneas con semana: o se dejan fuera con un aviso que lleva a Límites por semana, o se marcan «· semana N» sin poder editarlas desde ahí.
- **Listo cuando:**
  - Con una línea mensual y una semanal del mismo nombre, Límites muestra una sola barra editable del mes y el aviso o la marca.
  - El aviso de «pasadas» de Hoy no cuenta dos veces la misma categoría.
  - Hay una prueba de la lista de barras.
- **Archivos:** Codex: `src/simple/simpleModel.js`, revisar `src/simple/topes.js` · Claude: el texto en `src/simple/Organizar.jsx`
- **Esfuerzo · riesgo · carril:** S · medio (afecta tres pantallas) · Codex → Claude

### 23. Arriba y abajo en Pasivos, el mismo mínimo

- **Hoy:** en Pasivos, el encabezado suma solo deudas con saldo mayor que 0 (`src/simple/deudasEncabezado.js:45-49`), pero la página de abajo suma todas, también las saldadas que conservan su mínimo (`server/finance.js:1068-1070`). Con una deuda pagada que tiene mínimo, las dos cifras no cuadran en la misma pantalla. \[Seguro\]
- **Cambio:** que el cálculo dé también el total y el mínimo de las deudas activas, y que el encabezado y la página usen esa misma regla. Antes, revisar quién más usa el mínimo total (los ratios de Movimientos).
- **Listo cuando:**
  - Con una deuda en $0 y mínimo de $50, el mínimo de arriba es igual al de abajo.
  - Hay una prueba en las de deudas.
- **Archivos:** Codex: `server/finance.js`, `src/simple/deudasEncabezado.js` · Claude: la etiqueta en `src/pages/Deudas.jsx`
- **Esfuerzo · riesgo · carril:** S · medio (toca un cálculo) · Codex → Claude

### 24. Cada meta y cada criterio enlaza a donde se arregla

- **Hoy:** en Resumen de metas, las metas no tienen enlace (`src/simple/ResumenMetas.jsx:133-157`), solo hay uno general a Capital (`:163`), y allá la meta está en el último panel. Capital ya sabe ir a una meta (`src/pages/Equity.jsx:61-68`). Los criterios pendientes tampoco enlazan, porque el resumen deja fuera el enlace que ya trae cada uno (`src/simple/metasResumen.js:88-92`, `src/etapas.js:40`). \[Seguro\]
- **Cambio:** cada meta abre Capital centrada en ella, y cada criterio pendiente abre su página.
- **Listo cuando:**
  - Tocar una meta abre Capital con esa meta a la vista.
  - Tocar un criterio pendiente abre su página.
  - Cada enlace mide 44 px o más.
- **Archivos:** `src/simple/ResumenMetas.jsx`, `src/simple/metasResumen.js`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 25. La sincronización recuerda la última vez y si falta subir algo

- **Hoy:** la hora de la última sincronización vive solo en memoria y se pierde al recargar (`src/sync/cloud.js:41`). La tarjeta la muestra solo cuando todo va bien, y solo la hora, sin el día (`src/sync/SyncCard.jsx:9-12`, `:112`). Sin internet o con error, no dice desde cuándo no sube ni si hay cambios pendientes, aunque eso ya se sabe (`cloud.js:688`). \[Seguro\]
- **Cambio:** Codex guarda la última sincronización buena y la lee al abrir. Claude muestra «Última vez: ayer 4:12 AM · hay cambios sin subir» sin internet o con error, y lo mismo corto en el atajo de Más.
- **Listo cuando:**
  - Después de recargar sin internet, la tarjeta muestra la última sincronización buena con el día.
  - Con algo anotado sin conexión, dice «cambios sin subir».
  - Una sincronización de otro día no se ve como de hoy.
- **Archivos:** Codex: `src/sync/cloud.js` · Claude: `src/sync/SyncCard.jsx`, `src/simple/Mas.jsx` (después de que se una el PR 296, que también toca Más)
- **Esfuerzo · riesgo · carril:** M · bajo · Codex → Claude

### 26. El aviso de respaldo mira la nube y se puede posponer

- **Hoy:** el aviso de descargar respaldo sale cuando pasan 7 días sin descargar, aunque la nube esté al día (`src/backupHistory.js:233-242`), y en Hoy no se puede posponer (`src/simple/Hoy.jsx:642-668`). Si sincronizas bien a diario, igual lo ves cada semana. \[Seguro\]
- **Cambio:** Codex: con una sincronización buena en las últimas 24 horas, subir el plazo a 30 días y guardar un «recordar después» aparte. Claude: el botón «Recordar en 7 días» y el texto «Tu nube está al día; el JSON es tu copia fuera de ella».
- **Listo cuando:**
  - Con la nube al día y la última descarga hace 10 días, el aviso no sale.
  - «Recordar en 7 días» lo esconde 7 días, también después de cerrar la app.
  - Sin nube y sin descargas, el aviso sale como hoy.
- **Archivos:** Codex: `src/backupHistory.js` y su prueba · Claude: `src/simple/Hoy.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Codex → Claude

### 27. Límites por semana: candado y los avisos de la vista vieja

- **Hoy:** en Límites por semana, la que abres en el iPhone, el nombre de una línea nueva se borra antes de guardar y sin bloqueo (`src/simple/PresupuestoCompleto.jsx:185-186`). Si falla se pierde lo escrito, y un doble toque crea la línea dos veces. La vista vieja sí bloquea y conserva el nombre (`src/pages/Presupuesto.jsx:188-189`, `:279`), y además avisa de líneas sin monto, fijos sin día de pago, semanas pasadas y plan sin cubrir (`:58`, `:95`, `:148`, `:302`). \[Seguro\]
- **Cambio:** usar el mismo bloqueo, vaciar el nombre solo si se guardó, y mostrar esos avisos reusando las funciones que ya existen. No hace falta cálculo nuevo.
- **Listo cuando:**
  - Si falla, el nombre sigue en el campo.
  - Un doble toque crea una sola línea.
  - Un fijo sin día muestra su aviso y una semana pasada se ve marcada.
- **Archivos:** `src/simple/PresupuestoCompleto.jsx`, `src/pages/Presupuesto.jsx` (para compartir los avisos)
- **Esfuerzo · riesgo · carril:** M · bajo · Claude

### 28. «Plan por categoría» en Mes cuenta igual que Límites

- **Hoy:** la tarjeta «Plan por categoría» de Mes vuelve a calcular lo gastado con su propia regla: solo nombre exacto y mismo grupo (`src/simple/MesPlan.jsx:58-82`). El cálculo principal acepta otros grupos, prefiere la línea de la semana y llena las líneas repetidas en orden (`server/finance.js:228-268`). En el mes activo, Mes puede decir «N pasadas» distinto que Límites. \[Seguro\] la diferencia; \[Probable\] que se note con tus datos.
- **Cambio:** Codex exporta la función del cálculo principal, que no tiene efectos secundarios. Claude la usa en Mes, y en el mes activo lee directo lo gastado por línea.
- **Listo cuando:**
  - En el mes activo, lo gastado y las pasadas coinciden exactamente con Límites.
  - Un gasto fijo con el nombre de una línea variable cuenta igual en las dos pantallas.
  - Las pruebas de presupuesto siguen en verde.
- **Archivos:** Codex: `server/finance.js` · Claude: `src/simple/MesPlan.jsx`
- **Esfuerzo · riesgo · carril:** M · medio (pueden cambiar cifras que ves) · Codex → Claude

### 29. Cambiar la estrategia de deudas muestra el antes y el después, con Deshacer

- **Hoy:** en Pasivos, la estrategia se guarda en cuanto la cambias y el pago extra al salir del campo (`src/simple/DeudasEncabezado.jsx:76`, `:89`), sin confirmar. El Simulador, con los mismos ajustes, pide «aplicar» (`src/pages/Simulador.jsx:21-35`, `:65-84`). Además, «Híbrida» sale como fila pero no se puede elegir (`src/simple/deudasEncabezado.js:23`). Un toque impulsivo cambia tu plan real. \[Seguro\]
- **Cambio:** después de un cambio, mostrar «Guardado: Bola de nieve · libre en X (antes Y) · Deshacer». Marcar Híbrida como «solo para comparar».
- **Listo cuando:**
  - Cambiar la estrategia muestra el antes y el después, y Deshacer vuelve al valor anterior.
  - Híbrida no parece una opción que se puede elegir.
  - El Simulador sigue mostrando el plan real con el valor nuevo.
- **Archivos:** `src/simple/DeudasEncabezado.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

### 30. Fondeo muestra primero las cuentas activas

- **Hoy:** las evaluaciones salen de la más vieja a la más nueva (`server/finance.js:588-589`, `src/pages/PropFirms.jsx:221`), cada una con unos 8 campos. Con varias quemadas arriba, tus cuentas activas quedan al fondo en el teléfono. \[Seguro\] el orden; \[Suposición\] cuánto pesa, depende de cuántas cuentas tengas.
- **Cambio:** ordenar solo en la pantalla: activas, aprobadas, pagadas con pago sin contar, pagadas y quemadas, y dentro de cada grupo la más reciente primero. Las quemadas van en «Quemadas (N)», cerrado.
- **Listo cuando:**
  - Una activa comprada hoy sale primero aunque haya 10 quemadas más viejas.
  - Las quemadas salen cerradas y se abren con un toque.
  - Los totales no cambian.
- **Archivos:** `src/pages/PropFirms.jsx`
- **Esfuerzo · riesgo · carril:** S · bajo · Claude

## Cómo repartirlo con Codex

La regla para no chocar es por archivo: **Codex no toca .jsx ni .css; Claude no toca `server/`, `src/clientStore.js`, `src/sync/cloud.js` ni los .js de reglas y cálculos.** En las que dicen «Codex → Claude», la parte de Codex entra primero y Claude conecta la pantalla después.

- **Solo Codex:** 11, 21.
- **Codex primero, luego Claude:** 4, 6, 8, 14, 17, 22, 23, 25, 26, 28.
- **Solo Claude:** 1, 2, 3, 5, 7, 9, 10, 12, 13, 15, 16, 18, 19, 20, 24, 27, 29, 30.
- **Chocan entre sí, van juntas en un PR:** 2 y 3 (`GastoRapido.jsx`), 1, 15 y 26 (`Hoy.jsx`), 10, 17 y 30 (`PropFirms.jsx`), 14 y 16 (`TxnEdit.jsx`), 18 y 24 (Resumen de metas), 5, 9 y 22 (`Organizar.jsx`), 7 y 13 (`Futuro.jsx`).

```markdown
Proyecto: panel-financiero. Lee AGENTS.md y CLAUDE.md antes de nada.
Lista: docs/mejoras-existentes-30.md (30 mejoras a lo que ya existe).

Tu carril: reglas y cálculos. Haz, en este orden y un PR por punto, solo tu parte:
11, 4, 6, 8, 14, 17, 21, 22, 23, 25, 26, 28.

No toques ningún .jsx ni .css: la pantalla la conecta Claude después.
Reglas: un PR en borrador por punto; nunca unas a main, eso lo hace Claude. Antes de entregar, rebasa sobre main y reporta en el PR: rebasado (sí/no), verify, backend, migration-guard, pruebas corridas, Antes y Ahora, y riesgos. Nunca desactives ni saltes una prueba. El punto 21 espera a que Axcel elija la lista de emociones.
```

## Revisadas y fuera de la lista

Tienen la misma clase de evidencia, pero pesan menos o chocan con la primera lista:

- **Notificaciones que se caen sin aviso:** si el servidor borra la suscripción, el aparato sigue diciendo que está activa (`supabase/functions/ritmo-push/index.ts:139-140`, `src/pushClient.js:215-225`). M, riesgo medio.
- **Valores escritos a mano sin fecha:** el fondo de emergencia y el valor de cada inversión se muestran como de hoy aunque tengan meses (`src/clientStore.js:1055-1058`, `:1504`). M.
- **Corte del Cierre a las 5 AM:** si cierras a las 5:30 AM, tienes que elegir «Ayer» a mano (`src/simple/cierreDia.js`). La hora ideal depende de ti.
- **Enlaces a Anotar sin datos:** «Registrar entrada prevista» y «Lo compro» de Retos abren el formulario vacío (`src/simple/Futuro.jsx:289`, `src/simple/Retos.jsx:215`). Se cruza con el atajo del iPhone de la primera lista.
- **Categoría en texto libre al editar entradas, ahorro y deudas** (`src/simple/TxnEdit.jsx:148`).
- **El buscador no encuentra evaluaciones de Fondeo ni inversiones** (`src/simple/buscador.js:133-140`).
- **Liquidez diaria olvida el horizonte y la cuenta elegidos** (`src/pages/LiquidityTimeline.jsx:45-46`).
- **Apartar desde dos aparatos se pisa en vez de sumarse** (`src/sync/merge.js`).
