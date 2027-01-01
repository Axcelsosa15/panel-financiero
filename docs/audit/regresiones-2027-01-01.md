# Regresiones: lo que rompieron los arreglos (1 ene 2027)

Revisión del código que cambió entre `a8a6fb8` (la auditoría) y `97a7920` (main al 31 dic, 12:20 PM). En esos dos días se unieron más de 80 PR con los arreglos de las fases 1 a 4 y del sprint. Aquí van los problemas **nuevos** que esos cambios trajeron, numerados a partir de PF-AUDIT-115 para no chocar con los 114 de [master-audit-100.md](master-audit-100.md). El estado de los 114 está en [estado-2027-01-01.md](estado-2027-01-01.md).

## Cómo se buscó

- Tres revisiones en paralelo, de solo lectura: motor y sincronización, pantallas, e importación, registro de fallos y pruebas.
- Cada hallazgo se reprodujo con un guion que importa los módulos reales de `97a7920`, o se leyó en el código con archivo y línea. Los guiones se quedaron fuera del repo.
- Los cuatro P1 se volvieron a correr aparte antes de escribir esto.
- Sin navegador ni iPhone. Lo que solo se ve en un aparato va como sospecha y no cuenta.
- `npm test` en `97a7920`: 271 suites en verde (107.7 s). Ninguna de estas regresiones la detecta una prueba.

## Resumen

| ID | Sev | Qué pasa | Lo trajo |
|---|---|---|---|
| PF-AUDIT-115 | P1 | Renombrar una deuda despega sus pagos anotados como «Fijo»: el saldo vuelve a subir | #715, #797 |
| PF-AUDIT-116 | P1 | Pasivos «Mayor APR» y «Menor saldo» siguen con el saldo de antes del pago: señalan una deuda ya saldada con su saldo viejo | #713, #712 |
| PF-AUDIT-117 | P2 | Renombrar un renglón «Fijo» que se llama como una deuda le quita sus pagos a la deuda | #715, #797 |
| PF-AUDIT-118 | P2 | Tras pagar una deuda atrasada desde «Pagar», el atraso puede quedar por encima de lo que se debe | #712, #787, #799 |
| PF-AUDIT-119 | P2 | Borrar una deuda en un aparato y editarla en el otro: la deuda vuelve, pero sin ninguno de sus pagos | #790 |
| PF-AUDIT-120 | P3 | La huella de «pagos de deuda borrada» puede tapar un pago nuevo de otra deuda (id reusado, sin nube) | #790 |
| PF-AUDIT-121 | P1 | Una deuda liquidada con un pago anotado sigue pidiendo su mínimo en Próximos (y lo que lee de ahí) | #713 |
| PF-AUDIT-122 | P2 | Etapas: «Sin saldo de deuda registrado» sigue pendiente con el saldo de antes del pago | #713, #792 |
| PF-AUDIT-123 | P1 | Pasivos: «Saldo total» ya no es la suma de las filas que tiene encima, y «Ya pagado» usa otra cifra | #792 |
| PF-AUDIT-124 | P2 | Retos con el formulario vacío pasa a contar como «a medio escribir» en cuanto cambia el día | #799 |
| PF-AUDIT-125 | P2 | Presupuesto por cuenta: «ya anotado a futuro» se multiplica por las líneas semanales de la categoría y puede decir «no alcanza» sin razón | #733 |
| PF-AUDIT-126 | P2 | Clásico: un gasto variable con el nombre de la deuda deja de contar como pago y la página de Deudas no lo avisa | #797 |
| PF-AUDIT-127 | P3 | Hoy: el recordatorio de respaldo ya no advierte cuando la nube está fallando | #758 |
| PF-AUDIT-128 | P3 | El registro de fallos no tapa los nombres de Fondeo, previstos, recurrentes, el hogar ni los textos del banco | #795 |
| PF-AUDIT-129 | P3 | Dos suites nuevas (y cuatro viejas) fallan desde el 1 dic 2027: CI en rojo y Pages sin publicar | #715, #790 |

**Raíz común de 115/116, 121, 122 y 123:** #713 y #792 cambiaron «lo que se debe» en el total, el patrimonio y el Simulador, pero otras pantallas siguen leyendo el saldo guardado. Un solo lector común lo arreglaría todo junto, y conviene hacerlo a la vez que el resto de PF-AUDIT-001.

**PR abiertos que pueden tocarlos (sin revisar, al 1 ene):** #845 dice atacar PF-AUDIT-126 (Deudas clásico sin aviso) y #818 dice atacar PF-AUDIT-001.

### PF-AUDIT-115 · Renombrar una deuda despega sus pagos anotados como «Fijo»: el saldo vuelve a subir

- **Severidad:** P1
- **Archivo:línea (97a7920):** src/clientEntityApi.js:106 (`renameUses(model, debt.name, name, { section: "deuda" })`) + src/clientModel.js:242-245 (con `section` solo renombra movimientos de esa sección); igual en el servidor local server/index.js:495 (`renameUses(renameFrom, next.name, { section: "deuda" })`, UPDATE txn … AND section = ?). Choca con server/ledgerRules.js:49 (`DEBT_PAYMENT_SECTIONS = new Set(["deuda", "fijo"])`).
- **PR que lo introdujo:** la combinación de #715 (PF-AUDIT-003, commit 8a969a5d: el renombre de deuda solo toca la sección «deuda») y #797 (AUD-032 / PF-AUDIT-010, commit e5b90c30: la sección «fijo» también paga la deuda del mismo nombre). Cada PR por separado es correcto; juntos, el renombre deja atrás los pagos «Fijo».
- **Reproducción:** un guion de reproducción (fuera del repo)
  ```
  antes de renombrar         deuda: Carro | pagado total 300 | saldo tras pago 4700 | Pasivos total 4700 | neto -4000 | txn.name Carro
  tras renombrar la deuda    deuda: Carro Honda | pagado total 0 | saldo tras pago 5000 | Pasivos total 5000 | neto -4300 | txn.name Carro
  recurrente fijo tras renombrar la deuda «Moto» → «Moto Yamaha»: Moto / Moto
  ```
- **Actual:** la cuota del carro anotada como gasto «Fijo» (caso que Axcel decidió que cuenta, 31 dic) deja de contar al renombrar la deuda: «pagado» baja a $0, la deuda y el patrimonio vuelven al saldo de antes del pago, y puede salir «atrasada».
- **Alcance:** lo mismo pasa con un recurrente «Fijo» con ese nombre (src/clientModel.js:230-233 salta `row.section !== section`): cada borrador nuevo del mes que viene nace con el nombre viejo y tampoco paga la deuda.
- **Esperado:** renombrar la deuda arrastra todo lo que cuenta como su pago: movimientos «deuda» y «fijo» con ese nombre (no los «variable»/«ahorro», que ya no son pago).
- **Arreglo sugerido:** en el renombre de deuda (cliente y servidor) renombrar también los movimientos `section ∈ DEBT_PAYMENT_SECTIONS` con el nombre viejo, salvo que «fijo» tenga su propio renglón/categoría con ese nombre y se decida que el renglón no se renombra (en ese caso avisar).
- **Prueba:** deuda «Carro» + txn fijo «Carro» $300 → `patchDebt(name:"Carro Honda")` → `compute().debts.rows[0].totalPaid === 300` en los dos almacenes (clientEntityApi y /api/debts/:id).

---

### PF-AUDIT-116 · Pasivos «Mayor APR» y «Menor saldo» siguen con el saldo de antes del pago: señalan una deuda ya saldada con su saldo viejo

- **Severidad:** P1
- **Archivo:línea (97a7920):** server/finance.js:556-558 (`owes`, `avalancheRank`, `snowballRank` usan `debt.currentBalance` guardado), :820-822 (`highest` desempata por `owedBalance`, `smallest` por `snowballRank`), :1280-1281 (`smallest.balance: smallest.currentBalance`). El Simulador (:972-975), el total de Pasivos (:801) y el patrimonio (:1402) ya usan `owedAfterPayments`.
- **PR que lo introdujo:** #713 (commit 2bc05828, PF-AUDIT-001: Simulador y totales desde el saldo tras el pago) sin mover los rangos; y #712 (commit cb5126f6, PF-AUDIT-059: desempate de «Mayor APR» «igual que el simulador», pero por el saldo guardado, no el que usa el simulador).
- **Reproducción:**
  - un guion de reproducción (fuera del repo)
    ```
    Avalancha      | A tras pagos 0 | «Mayor APR»: Tarjeta A | «Menor saldo»: Tarjeta A 1000 | Simulador ataca: Tarjeta B | Pasivos total 3000
    Bola de nieve  | A tras pagos 0 | «Mayor APR»: Tarjeta A | «Menor saldo»: Tarjeta A 1000 | Simulador ataca: Tarjeta B | Pasivos total 3000
    ```
  - un guion de reproducción (fuera del repo) (APR empatado, A bajó a $200 con un abono)
    ```
    Pasivos «Mayor APR»      : Tarjeta B
    Pasivos «Menor saldo»    : Tarjeta B saldo 500
    Simulador ataca primero  : Tarjeta A | foco: Tarjeta A
    ```
- **Actual:** tras liquidar la tarjeta A este mes, Pasivos dice «Mayor APR: Tarjeta A · conviene pagarla primero» y «Menor saldo: Tarjeta A $1,000 · la más rápida de cerrar», mientras el total de Pasivos ($3,000) y el Simulador ya no la cuentan. Con APR empatado, «Mayor APR» y el foco de Panorama (src/panoramaSignals.js:216 usa `debts.highest` en Avalancha) señalan otra deuda que la que ataca el Simulador — vuelve PF-AUDIT-059 por otro camino.
- **Misma causa, otra cifra:** «En cobranza» (server/finance.js:824 `collectionBalance` con `owedBalance`) también sigue con el saldo guardado: un guion de reproducción (fuera del repo) → `Pasivos total 600 | patrimonio deudas 600 | «En colección» saldo 1000` (Pasivos.jsx:550, Deudas.jsx:487, Detalle.jsx:257).
- **Esperado:** rangos, «Mayor APR», «Menor saldo» y su monto salen de `owedAfterPayments`, la misma cifra que el Simulador y el total.
- **Arreglo sugerido:** en `owes`/`ranks` y en el desempate de `highest` usar `owedAfterPayments ?? owedBalance` (calcular los rangos después de `debtRows`, o un segundo paso); `smallest.balance = smallest.owedAfterPayments`.
- **Prueba:** dos deudas, pago que deja A en 0 → `highest.name === "Tarjeta B"`, `smallest.name === "Tarjeta B"`; con APR empatado y abono, `highest.name === simulator.rows[0].name`.

---

### PF-AUDIT-117 · Renombrar un renglón «Fijo» que se llama como una deuda le quita sus pagos a la deuda

- **Severidad:** P2 (se arregla volviendo a poner el nombre; no hay aviso)
- **Archivo:línea (97a7920):** src/clientEntityApi.js:31-39 (`budgetRenameCascades` solo protege `group === "deuda"`: línea 37) y :259 (`renameUses(model, line.name, name, { section: line.group })`); servidor local server/index.js:635-637 (misma función). Choca con server/ledgerRules.js:49 (`DEBT_PAYMENT_SECTIONS` incluye «fijo»).
- **PR que lo introdujo:** #715 (commit 8a969a5d, PF-AUDIT-009: renombrar un renglón arrastra sus gastos) combinado con #797 (commit e5b90c30, AUD-032: «Fijo» paga la deuda del mismo nombre). El guardia de #715 se escribió cuando solo «deuda» pagaba.
- **Reproducción:** un guion de reproducción (fuera del repo)
  ```
  antes                              deuda Carro | pagado 300 | saldo tras pago 4700 | txn fijo: Carro
  tras renombrar el renglón Fijo     deuda Carro | pagado 0 | saldo tras pago 5000 | txn fijo: Cuota del carro
  ```
- **Actual:** renombrar el renglón Fijo «Carro» (la cuota del carro, que Axcel decidió que cuenta como pago) renombra sus movimientos y la deuda «Carro» vuelve a $5,000, «pagado $0», puede salir pendiente/atrasada. Sin aviso.
- **Esperado:** igual que en «deuda»: si el nombre viejo o el nuevo es el de una deuda, no arrastrar los movimientos (o avisar y renombrar también la deuda).
- **Arreglo sugerido:** en `budgetRenameCascades` cambiar `group === "deuda"` por `DEBT_PAYMENT_SECTIONS.has(group)`.
- **Prueba:** deuda «Carro» + renglón fijo «Carro» + txn fijo «Carro» → `patchBudget(name:"Cuota del carro")` → `debts.rows[0].totalPaid === 300` (cliente y /api/budget/:id).
- **Nota (no nuevo):** renombrar una *categoría* Fijo con el nombre de la deuda hace lo mismo (un guion de reproducción (fuera del repo) pagado 300 → 0), pero ese camino ya renombraba los movimientos de su sección en a8a6fb8 y «fijo» ya contaba como pago; se anota solo porque el arreglo natural es el mismo.

---

### PF-AUDIT-118 · Tras pagar una deuda atrasada desde «Pagar», el atraso puede quedar por encima de lo que se debe

- **Severidad:** P2 (solo cuando mínimo × meses supera el saldo, p. ej. cerca de liquidar o en colección; cifra de dinero equivocada)
- **Archivo:línea (97a7920):** server/finance.js:143-144 (tope `Math.min(centsOf(min)*months, centsOf(Number(balance)))` con `balance = debt.currentBalance` guardado, :706) y :700-701 (`paidForArrears` resta la parte marcada por «Pagar»). Con la marca, el pago ya no se resta del atraso, pero el tope sigue siendo el saldo de *antes* del pago.
- **PR que lo introdujo:** combinación de #712 (commit cb5126f6, PF-AUDIT-028: tope del atraso con el saldo) y #787 integrado en #799 (commit def23342, PF-AUDIT-106: la parte del pago que bajó meses no se resta otra vez).
- **Reproducción:** un guion de reproducción (fuera del repo) (deuda $400, mínimo $150, 4 meses; pago de $300 desde «Pagar», que baja 2 meses y marca $300)
  ```
  antes del pago     : atraso 400 | meses 4 | se debe 400
  tras pagar $300    : atraso 300 | meses 2 | se debe 100 | saldo tras pago 100
  mismo pago a mano  : atraso 100 | meses 4 | se debe 100
  ```
- **Actual:** Pasivos/Cheque piden $300 de atraso de una deuda que, tras el pago, solo debe $100. El mismo pago anotado sin la hoja da $100: el resultado depende del camino.
- **Esperado:** el atraso nunca pasa de lo que se debe tras los pagos (`owedAfterPayments`/`balanceAfter`): $100.
- **Arreglo sugerido:** pasar a `debtOverdue` como `balance` el saldo tras pagos (o restar del tope la parte marcada: `min(min×meses, saldo − aplicado)`).
- **Prueba:** caso de arriba → `overdueAmount === 100` con y sin marca de «Pagar».

---

### PF-AUDIT-119 · Borrar una deuda en un aparato y editarla en el otro: la deuda vuelve, pero sin ninguno de sus pagos

- **Severidad:** P2 (dos aparatos sin sincronizar entre medias; no hay forma de arreglarlo desde la app)
- **Archivo:línea (97a7920):** src/clientEntityApi.js:145-155 (`deleteDebt` escribe `settings.pagosDeudasBorradas[nombre]` con las huellas de sus pagos) + server/deletedDebtPayments.js:52-58 (`deletedDebtPaymentLookup` ignora esos pagos para *cualquier* deuda, «sin mirar el nombre») + src/sync/merge.js:225-227 (una fila borrada aquí y cambiada en la nube se conserva). Los ajustes se unen por clave (merge.js:104-124) y nada quita la marca cuando la deuda sobrevive a la unión.
- **PR que lo introdujo:** #790 (commits cc8da68c y f5e07901, PF-AUDIT-020 «Empezar de cero»).
- **Reproducción:** un guion de reproducción (fuera del repo)
  ```
  base          : deudas [ 'Carro' ] | pagado 300 | saldo tras pago 4700
  tras unir A+B : deudas [ 'Carro' ] | pagado 0 | saldo tras pago 5000 | pagosDeudasBorradas {"Carro":{"txn":["c:aaaa…","v2:1|2026-12-05|300"],"pay":[]}} | avisos 0
  ```
- **Actual:** el iPhone borra «Carro»; la computadora, sin haber visto el borrado, le corrige el APR. Al unir, la deuda sigue (la edición gana al borrado) pero sus pagos quedan marcados como «de una deuda borrada»: pagado $0, saldo y patrimonio $300 peor, sin aviso de choque. La marca no se puede quitar desde la app.
- **Esperado:** si la deuda sobrevive a la unión (mismo id), sus pagos siguen contando: o se quita la marca de ese nombre, o se avisa del choque borrar/editar.
- **Arreglo sugerido:** tras `unirHogares`, si en el resultado existe una deuda con el nombre de una entrada de `pagosDeudasBorradas` cuyo id estaba en la base (no es una deuda nueva), descartar la entrada añadida en esta unión y anotar un choque; o guardar junto a la marca el id de la deuda borrada y aplicarla solo si ese id ya no existe.
- **Prueba:** base con deuda+pago; local `deleteDebt`; remote `patchDebt(apr)`; `mergeModels` → `compute().debts.rows[0].totalPaid === 300` (o un choque en `choques`).

---

### PF-AUDIT-120 · La huella de «pagos de deuda borrada» puede tapar un pago nuevo de otra deuda (id reusado, sin nube)

- **Severidad:** P3 (sin nube, mismo día y mismo monto, y el pago viejo borrado antes)
- **Archivo:línea (97a7920):** server/deletedDebtPayments.js:15-19 (`deletedPaymentKeys` guarda siempre también `v2:id|fecha|monto`) y :56-57 (el lookup acepta cualquier clave, aunque la fila tenga un `creationId` distinto). Sin nube, `nextId` reusa el id más alto libre (src/clientStore.js:126-131 → server/plansJournal.js:28-29).
- **PR que lo introdujo:** #790 (commit f5e07901).
- **Reproducción:** un guion de reproducción (fuera del repo)
  ```
  pago nuevo de Moto: id 1 | creationId propio | Moto pagado 0 | saldo tras pago 2000 (esperado 300 / 1700)
  ```
- **Actual:** tras borrar la deuda «Carro» y luego su pago, un pago nuevo de «Moto» del mismo día y monto recibe el mismo id y no cuenta para Moto.
- **Esperado:** una fila con `creationId` válido se compara solo por `c:creationId`; la huella `v2:` solo para filas sin `creationId`.
- **Arreglo sugerido:** en el lookup, `CREATION.test(row.creationId) ? set.has("c:"+id) : set.has(v2)`.
- **Prueba:** el caso de arriba → Moto `totalPaid === 300`.

---

### PF-AUDIT-121 · Una deuda liquidada con un pago anotado sigue pidiendo su mínimo en Próximos (y lo que lee de ahí)

- **Severidad:** P1
- **Archivo:línea (97a7920):** server/finance.js:923-925 (Próximos agenda el mínimo si `currentBalance` *guardado* > 0). Desde #713 el total de Pasivos (:801), el patrimonio (:1402) y el Simulador (:972-975) dicen que esa deuda ya no se debe (`owedAfterPayments = 0`), y `ritmoSnapshot.deudaProxima` (src/ritmoSnapshot.js, usa `balanceAfter`) ya la salta.
- **PR que lo introdujo:** #713 (commit 2bc05828, PF-AUDIT-001) movió «lo que se debe» al saldo tras pagos en totales y Simulador; la línea 924 es de la base y no se movió. Antes todo usaba el saldo guardado y al menos cuadraba.
- **Reproducción:** un guion de reproducción (fuera del repo) («Tienda» $200, pagada entera el 5 dic, vence el 28; hoy 29 dic)
  ```
  Pasivos total 0 | patrimonio deudas 0 | simulador deudas 0
  Próximos: Tienda 2027-01-28 $25 Pendiente | pendiente 30 días $ 25
  ```
- **Actual:** Pasivos y el Simulador dicen $0 / sin deudas, pero Próximos (y Hoy/Calendario/Liquidez/Cheque que leen `upcoming.dueRows`, y el aviso «vence en 3 días») pide $25 del 28 de enero como «Pendiente». El widget de ritmo ya no la muestra: dos pantallas se contradicen.
- **Relación con lo conocido:** desde el 1 de enero el pago de diciembre deja de contar (PF-AUDIT-001, de otro dueño) y las dos cifras vuelven a cuadrar, mal. En cuanto se arregle ese, este desacuerdo queda permanente; conviene arreglarlos juntos.
- **Esperado:** no agendar mínimos de una deuda cuyo `owedAfterPayments` es 0; si queda menos que el mínimo, agendar solo lo que queda.
- **Arreglo sugerido:** en :924 usar `d.owedAfterPayments ?? owedBalance(d)` (> 0) y `Math.min(minPayment, owedAfterPayments)` como monto; igual en `paymentStatus` («Liquidada»).
- **Prueba:** el caso de arriba → ninguna fila `source: "deuda"` en `upcoming.rows` y `sumAll === 0`.

---

### PF-AUDIT-122 · Etapas: «Sin saldo de deuda registrado» sigue pendiente con el saldo de antes del pago

- **Severidad:** P2
- **Archivo:línea (97a7920):** src/etapas.js:108-114 (`balances = rows.map(d => moneyValue(d?.currentBalance))`, `total`). Pasivos y patrimonio usan `owedAfterPayments` desde #713/#792.
- **PR que lo introdujo:** #713 / #792 (el desacuerdo; las líneas de etapas.js son de la base).
- **Reproducción:** un guion de reproducción (fuera del repo) (única deuda $200, pagada entera este mes)
  ```
  Pasivos total 0 | patrimonio deudas 0 | Etapas total deuda 200
  Liberación de deuda › Sin saldo de deuda registrado: pending ($200.00)
  ```
- **Actual:** Etapas dice que aún debes $200 y no da por cumplida «Liberación de deuda», mientras Pasivos y el patrimonio dicen $0.
- **Esperado:** la misma cifra que Pasivos (`owedAfterPayments ?? currentBalance`).
- **Arreglo sugerido:** en etapas.js leer `d.owedAfterPayments` cuando sea legible, como `debeTrasPagos` de src/trazaCuentas.js.
- **Prueba:** caso de arriba → `financialStages(state).total === 0` y el criterio en «ok».
- **Nota:** PF-AUDIT-116, PF-AUDIT-121 y PF-AUDIT-122 (y la ampliación X-1/X-2) son la misma raíz: #713/#792 cambiaron «lo que se debe» en el total, el patrimonio y el Simulador, y quedaron lectores del saldo guardado. Conviene un solo arreglo (una cifra expuesta por el motor y un lector común) con una prueba que recorra todas las pantallas.

---

## Ampliaciones de lo ya conocido (no cuentan como nuevos)

La fila PF-AUDIT-001 de estado-2026-12-31.md ya dice que «los meses del encabezado (deudasEncabezado.js:61), previewSimulation/extraPayoffCompare (simuladorScenarios.js:42,52) y Escenarios (simuladorEscenarios.js:161) siguen con el saldo guardado». Lo que sigue solo añade consecuencias visibles que no estaban escritas, para que quien lo arregle tenga la prueba.

### X-1 · (ampliación de PF-AUDIT-001, ya conocido) Simulador: subir el extra en el borrador da una fecha de salida *peor*; «+$50», Escenarios y Plan de salida usan el saldo de antes de los pagos

- **Severidad:** P1
- **Archivo:línea (97a7920):** src/simuladorScenarios.js:39-42 (`previewSimulation`: `simulate({ debts: state.debts.rows, … })`, comentario «Misma fecha, deudas y motor que computeState»), :50-58 (`extraPayoffCompare`), :74-81 (`extraScenarios`); src/simuladorEscenarios.js:160-161 (`calcular`); src/DebtExitPlan.jsx:45 (pasa las mismas filas). Todos simulan con `currentBalance` guardado. El Simulador del motor (server/finance.js:972-975, `state.simulator` = «Plan real») y `mesesDelExtra` (src/pagoExtraPlan.js) ya parten de `owedAfterPayments`.
- **PR que lo introdujo:** #713 (commit 2bc05828, PF-AUDIT-001) movió `state.simulator` al saldo tras pagos y #768 (commit 09ce5c7a) hizo lo mismo en Cheque; estas funciones (líneas de la base) quedaron con el saldo guardado. El desacuerdo es nuevo.
- **Reproducción:**
  - un guion de reproducción (fuera del repo) ($1,000 al 20 %, mínimo $50, extra guardado $100, $600 ya pagados este mes)
    ```
    Plan real (state.simulator)      : libre Mar-2027 | meses 3 | interés 12.8
    Borrador con MÁS extra ($150)    : libre Jun-2027 | meses 6 | interés 53.14
    Escenarios +50/+100/+200         : +$50: Jun-2027 · +$100: May-2027 · +$200: Mar-2027
    Plan de salida (DebtExitPlan)    : extra 100: Ago-2027 · extra 150: Jun-2027 · extra 200: May-2027
    ```
  - un guion de reproducción (fuera del repo) (mismo caso; el estado se arma como la app: `{...compute(), settings}`)
    ```
    Simulador (motor)      : meses 3 | libre Mar-2027 | interés 12.8
    mesesDelExtra (Cheque) : 3
    Escenarios sin cambios : meses 8 | libre Ago-2027 | interés 69
    Escenarios «pago 100»  : meses 8 | libre Ago-2027 | interés 69
    ```
- **Actual:** en src/pages/Simulador.jsx el «Plan real» dice Mar-2027; en cuanto se escribe un extra mayor ($150) el borrador (líneas 43-45, `previewSimulation`) dice Jun-2027: más dinero, salida más tarde. Las filas «+$50/+$100/+$200» (línea 104) y el Plan de salida dicen que con +$200 se sale cuando ya se sale hoy. Escenarios («tu plan de hoy», SimuladorEscenarios.jsx:358-362) dice Ago-2027 y $69 de interés, y un escenario de pago extra le pide a Cheque apartar el extra 8 meses (`planExtra.meses = run.months`) en vez de 3.
- **Esperado:** todas las simulaciones de la app parten del mismo saldo que «Plan real»: con $150 de extra la fecha es igual o anterior a Mar-2027.
- **Arreglo sugerido:** un único `deudasTrasPagos(state)` (mapea `currentBalance: owedAfterPayments` cuando existe, como `mesesDelExtra`) usado por `previewSimulation`, `extraPayoffCompare`/`extraScenarios`, `calcular` de Escenarios y DebtExitPlan.
- **Prueba:** con un pago anotado este mes, `previewSimulation(state, guardado)` igual a `state.simulator` (meses, fecha, interés); más extra nunca da más meses; `evaluar(state, cheque, []).deuda.meses === state.simulator.months`.

---

### X-2 · (ampliación de PF-AUDIT-001, ya conocido) Encabezado de Pasivos: el total ya resta los pagos, pero plazo, interés, conteo y detalle siguen con el saldo de antes

- **Severidad:** P1
- **Archivo:línea (97a7920):** server/finance.js:411-427 (`activeDebtSummary`: `rows` filtra por `currentBalance > 0` guardado y devuelve las filas sin cambiar; solo `totalBalance` usa `owedAfterPayments`, :420-423); src/simple/deudasEncabezado.js:44 y :62 (`simulate({ debts: activas, … })` con el saldo guardado; `count: activas.length`); src/simple/DeudasEncabezado.jsx:49 (impacto del extra, mismas filas) y :190 (detalle «Saldo: …» con `row.currentBalance`).
- **PR que lo introdujo:** #792 (commit 4d5e43a7, «Pasivos: el total usa el saldo tras los pagos ya anotados, igual que el patrimonio») cambió solo el total; #713 ya había movido el Simulador. El encabezado quedó mitad y mitad.
- **Reproducción:** un guion de reproducción (fuera del repo) (Tarjeta $1,000 al 20 % con $600 pagados este mes; Tienda $200 liquidada este mes; extra $100)
  ```
  Simulador            : libre Mar-2027 | meses 3 | interés 12.8
  Encabezado de Pasivos: libre Ago-2027 | meses 8 | interés 86.52 | total 400 | deudas activas 2
  Detalle del encabezado: Tarjeta saldo 1000 · Tienda saldo 200 | suma 1200 vs total 400 | mínimo del mes 75
  ```
- **Actual:** la tarjeta grande de Pasivos dice «Deuda registrada $400 · 2 deudas», «Plazo estimado Ago-2027 · 8 meses», y al abrirla lista Tarjeta $1,000 y Tienda $200 (ya pagada). El Simulador dice Mar-2027. Las tres estrategias y «qué harían $50 más» también salen del saldo viejo.
- **Esperado:** todo el encabezado sale de lo que se debe tras los pagos: «1 deuda», Mar-2027 / 3 meses / $12.80, detalle Tarjeta $400, sin Tienda; mínimo sin la deuda ya saldada.
- **Arreglo sugerido:** que `activeDebtSummary` devuelva las filas ya mapeadas (`currentBalance: owedAfterPayments` cuando exista) y filtre por esa cifra > 0; el detalle del encabezado debe leer la misma cifra (como ya hace src/trazaCuentas.js `debeTrasPagos`).
- **Prueba:** con un pago anotado este mes, `encabezadoDeudas(state).libre === state.simulator.freeLabel`, `count` sin la deuda saldada y la suma del detalle igual a `total`.

---

## Sospechas (no reproducidas; no cuentan)

- `simulationDataQuality` (src/simuladorScenarios.js:100-111) y `weightedApr` (server/finance.js:809-812) siguen con el saldo guardado: una deuda liquidada este mes sin APR/mínimo seguiría marcando el plan como «provisional», y la razón «el mínimo no cubre su interés» puede nombrar una deuda que con el saldo tras pagos sí lo cubre. Misma raíz que PF-AUDIT-116; no lo llevé a pantalla.
- `reconcilePendingDrafts` (server/recurring.js:257-274, llamado desde clientStore `patchRecurring`): al editar un recurrente pisa el monto/nota/método de sus borradores pendientes (también uno editado a mano) y no les cambia el nombre si se renombró la regla. No verifiqué si la UI deja editar el monto de un borrador pendiente.
- `claveAhorro` sin `creationId` usa `f:fecha|accountId|nombre` (src/ahorroAnotado.js:24-29): si la unión de dos aparatos renumera la cuenta, los ahorros firmados de datos viejos vuelven a salir como «sin sumar». Solo afecta filas sin `creationId` (servidor local, PF-AUDIT-071).


### PF-AUDIT-123 · Pasivos: «Saldo total» ya no es la suma de las filas que tiene encima, y «Ya pagado» usa otra cifra

- **Severidad:** P1
- **Archivo:línea (97a7920):** `src/simple/Pasivos.jsx:533` (fila = `currentBalance`) frente a `src/simple/Pasivos.jsx:546` (total = `debts.totalBalance`); `src/simple/Pasivos.jsx:450-455` y `src/deudasStats.js:26-30` («Ya pagado de lo original» con `currentBalance`). Clásico: `src/pages/Deudas.jsx:380,385` (filas) frente a `:289` (total; su detalle ya usa `owedAfterPayments`) y `:295` («Ya pagado»).
- **PR que lo introdujo:** #792 (commit 4d5e43a7 «Pasivos: el total usa el saldo tras los pagos ya anotados»): cambió `totalBalance` en `server/finance.js` a `owedAfterPayments`, pero dejó las filas, «Menor saldo», «En cobranza» y `debtProgress` con el saldo guardado.
- **Evidencia:** un guion de reproducción (fuera del repo) (motor real, Tarjeta $900 + Préstamo $3,000, pago de $300 al Préstamo en Mes):
  ```
  Fila de cada acreedor (…currentBalance): Tarjeta 900 · Préstamo 3000 → suma 3900
  «Saldo total» (…debts.totalBalance): 3600
  Encabezado «Debes» (encabezadoDeudas.total): 3600
  «Ya pagado de lo original» (debtProgress…): 1100 de 5000 → con el total de arriba serían 1400
  ```
- **Actual:** en la misma tarjeta de Acreedores, las filas dicen $900 y $3,000 y justo debajo «Saldo total $3,600». «Ya pagado» dice $1,100 aunque el total diga que se debe $3,600 de $5,000 (serían $1,400). En el clásico, el detalle de la tarjeta «Saldo total» dice Préstamo $2,700 y la tabla de al lado dice $3,000.
- **Esperado:** una sola cifra por deuda en toda la pantalla: la fila, el total, «Menor saldo», «En cobranza» y «Ya pagado» con el mismo saldo (el de tras los pagos, que es el que eligió Axcel el 30 dic), o la fila mostrando las dos («$3,000 guardado · $2,700 tras pagos»).
- **Arreglo sugerido:** mostrar `owedAfterPayments ?? currentBalance` en la fila (sin tocar el campo editable, que sigue siendo el saldo guardado) y pasar a `debtProgress` ese mismo valor.
- **Prueba:** en `verify-bloque2-total-pasivos.js`, comprobar que `sum(fila mostrada) === debts.totalBalance` y que `debtProgress(...).paid === original - totalBalance` tras un pago de $300.

---

### PF-AUDIT-124 · Retos con el formulario vacío pasa a contar como «a medio escribir» en cuanto cambia el día

- **Severidad:** P2
- **Archivo:línea (97a7920):** `src/simple/Retos.jsx:110` (`useState(()=>emptyForm(state.today))`, se calcula una vez), `src/simple/Retos.jsx:132-133` (`retoEscrito` compara el formulario con `emptyForm(state.today)` de ahora, y lo pasa a `useDraftGuard`); `emptyForm` en `:62` mete `inicio: today`.
- **PR que lo introdujo:** commit b52b0b4c (PF-AUDIT-109 «los formularios en línea avisan de lo escrito»), entró en main con la tanda #799.
- **Evidencia (código):** con Retos abierto y sin tocar nada, al pasar de 31 dic a 1 ene `state.today` cambia pero `form.inicio` sigue en `2026-12-31`, así que `retoEscrito` da `true`. El `useLayoutEffect` de `useDraftGuard` marca el borrador antes de que corra el efecto de `useDayRollover.js:82-87`, que entonces ve `hasDrafts()` y deja `pendingRebirth` puesto (`:86`). Como el formulario nunca vuelve a coincidir, el día nuevo no se aplica mientras se esté en Retos.
- **Actual:** con la app dejada en Retos de noche (el iPhone congela la pestaña y el cambio de día llega al volver): sale «Día nuevo. Lo que estás escribiendo sigue ahí…» (`src/DayClock.jsx:82`) sin haber escrito nada; al tocar otra pestaña pregunta «Hay cambios sin guardar. ¿Salir de esta página y descartarlos?» (`src/App.jsx:222-223`); la actualización automática no recarga; y la creación automática del mes de enero (`src/App.jsx:541`) se salta mientras tanto. Si se crea un reto, empieza el día anterior.
- **Esperado:** un formulario sin tocar no es un borrador; al cambiar de día, Retos toma la fecha nueva como las demás pestañas.
- **Arreglo sugerido:** comparar sin `inicio` cuando el usuario no lo tocó (o guardar el `emptyForm` inicial en un ref y comparar con ese), y actualizar `inicio` al `today` nuevo si sigue igual al de antes.
- **Prueba:** montar Retos con `today=2026-12-31`, re-renderizar con `2027-01-01` sin tocar el formulario y comprobar `hasDrafts() === false`.

---

### PF-AUDIT-125 · Presupuesto por cuenta: «ya anotado a futuro» se multiplica por las líneas semanales de la categoría y puede decir «no alcanza» sin razón

- **Severidad:** P2
- **Archivo:línea (97a7920):** `src/simple/topes.js:339-345` (suma de gastos futuros por `cuenta|sección:categoría`, una vez por mes) y `src/simple/topes.js:356-358` (se suma a `row.comprometido` en cada barra del bucle). `categoryBars(state, "all")` (`src/simple/simpleModel.js:183-214`) devuelve una barra por línea, y una categoría con líneas de semana 1–4 da cuatro barras con el mismo nombre (el propio bucle ya lo sabe: `:362` evita repetir el nombre en `categorias`). Se pinta en `src/simple/Organizar.jsx:705`.
- **PR que lo introdujo:** #733 (commit 2e2b9f35 «¿Alcanza el saldo? descuenta lo ya anotado con fecha futura (AUD-023)»).
- **Evidencia:** un guion de reproducción (fuera del repo) (motor real; «Comida» con 4 líneas semanales de $100 ligada a Banco QA con $500; un gasto de $100 con fecha 27 dic, hoy 20 dic):
  ```
  { nombre: 'Banco QA', saldo: 500, comprometido: 400, limite: 400, gastado: 100, queda: 300, alcanza: false }
  control 1 línea: { comprometido: 100, queda: 300, alcanza: true }
  ```
- **Actual:** la fila dice «Saldo $500 · $400 ya anotado a futuro · no alcanza». Solo hay $100 anotados a futuro; con $500 − $100 = $400 sí alcanza para los $300 que quedan.
- **Esperado:** «$100 ya anotado a futuro» y sin «no alcanza»; el mismo resultado con una línea mensual o con cuatro semanales.
- **Arreglo sugerido:** sumar `futuro` una sola vez por (cuenta, sección, categoría): guardar en un `Set` las claves ya sumadas en la fila, o calcular `comprometido` después del bucle a partir de `row.categorias`.
- **Prueba:** en la prueba de AUD-023, repetir el caso con la categoría partida en 4 líneas semanales y comprobar `comprometido === 100` y `alcanza === true`.

---

### PF-AUDIT-126 · Clásico: un gasto variable con el nombre de la deuda deja de contar como pago y la página de Deudas no lo avisa

- **Severidad:** P2
- **Archivo:línea (97a7920):** `src/pages/Deudas.jsx:500-513` (pinta `doubleCountRisks`, `cardPurchasePayoffRisks` y `transferPayoffRisks`, pero no `outsideSectionRisks`); el diseño nuevo sí lo pinta en `src/simple/Pasivos.jsx:244`. `src/pages/Ayuda.jsx:83` dice «…no cuenta, y Pasivos lo avisa», y la página clásica de pasivos (`#/deudas`, `PanelWorkspace page="pasivos"`) no lo avisa.
- **PR que lo introdujo:** #797 (commit e5b90c30 «Pago de deuda: cuentan «Deuda» y «Fijo»; un gasto variable con el nombre ya no (AUD-032)»). Antes ese gasto sí contaba como pago; el cambio de regla llegó con su aviso solo al diseño nuevo.
- **Evidencia:** un guion de reproducción (fuera del repo) (motor real; deuda «Carro» $5,000 y un gasto variable «Carro» de $250):
  ```
  Pagado este mes a Carro: 0 · owedAfterPayments: 5000 · outsideSectionRisks: [ 'Carro' ]
  src/simple/Pasivos.jsx pinta outsideSectionRisks: true
  src/pages/Deudas.jsx pinta outsideSectionRisks: false
  ```
- **Actual:** en el modo completo, el pago de $250 anotado como variable desaparece de «Pagado este mes», del saldo tras pagos y del patrimonio, sin ningún aviso en Deudas. El mismo hogar abierto en el diseño nuevo sí dice «Gastos variables o de ahorro con el nombre de una deuda: Carro…».
- **Esperado:** el mismo aviso en los dos diseños, como los otros tres riesgos de doble conteo.
- **Arreglo sugerido:** añadir en `Deudas.jsx`, junto a los otros avisos de `:500-513`, el bloque de `debts.outsideSectionRisks` con el enlace a `#/mes`.
- **Prueba:** prueba de pantalla (o de texto de la página) que, con el caso de arriba, encuentre «Carro» en el aviso de Deudas clásico igual que en Pasivos.

---

### PF-AUDIT-127 · Hoy: el recordatorio de respaldo ya no advierte cuando la nube está fallando

- **Severidad:** P3
- **Archivo:línea (97a7920):** `src/simple/Hoy.jsx:751-756` (la frase depende solo de `sinNube = state === "signed-out" || "needs-config"`); antes dependía de `reminder.cloudCurrent`. `src/backupHistory.js:278-282` (`settledSyncStatus`) además inventa `{ state: "ok", pending: false, lastSync: ahora }` mientras no haya un estado previo asentado.
- **PR que lo introdujo:** #758 (commit dd1b1cf7 «Hoy ya no se recarga ni salta sola»).
- **Evidencia (código):** con sesión iniciada y la sincronización en `error` (o sin subir desde hace días), `sinNube` es `false` y el aviso dice «El archivo es tu copia aparte: sirve aunque pierdas este aparato o la nube.». La frase anterior para ese caso, «Si borras los datos de este sitio, se pierde lo que no esté en la nube.», ya no sale nunca con sesión iniciada. Por `settledSyncStatus`, mientras el primer estado sea `syncing` u `ok` con `pending: true`, `backupCloudCurrent` da `true` y el plazo del recordatorio pasa de 7 a 30 días (`backupHistory.js:331`).
- **Actual:** con la nube rota, Hoy tranquiliza en lugar de avisar de que lo no subido solo vive en este aparato.
- **Esperado:** mantener la frase estable para no mover la página (el objetivo del PR), pero elegirla por «nube al día o no» con el estado asentado, no por «tiene cuenta o no».
- **Arreglo sugerido:** `sinNube = !reminder.cloudCurrent` usando el estado ya asentado; y que `settledSyncStatus` sin estado previo devuelva `null` (no una nube «al día» inventada).
- **Prueba:** `backupReminder` + texto con `syncStatus = { state: "error" }` y con sesión: debe salir la frase de riesgo; con el primer estado `syncing`, el plazo debe seguir siendo de 7 días.

---

## Sospechas de pantalla (solo se confirman en un aparato)

#### S-1 · La precarga de páginas mete su CSS en toda la app unos segundos después de abrir
- **Dónde:** `src/paginasDiferidas.js:55-66` (`precargarPaginas`, llamada en `src/App.jsx:499-500` en cuanto hay datos) importa todas las páginas clásicas en ratos libres. Con Vite, importar una página inyecta su CSS global (`src/pages/*.css`), que antes solo entraba al visitar esa página.
- **Ejemplo concreto:** `src/DeudaSaldoSugerido.jsx` no importa CSS propio; sus reglas (`.deuda-sugerido`, `.deuda-intereses`) están en `src/pages/pasivos.css:101-107`, que importa `src/pages/Deudas.jsx:6`. En el diseño nuevo (Pasivos › detalle de una deuda) esa caja no tenía borde ni relleno y ahora los recibe cuando termina la precarga: si la pantalla ya está abierta, el contenido se mueve solo.
- **PR:** #710 (commit 6d7bbd51 «Evitar el parpadeo al abrir cada pestaña por primera vez»).
- **Cómo confirmarlo:** abrir Pasivos con una deuda desplegada nada más arrancar la app (con el service worker ya activo) y mirar si la caja «saldo sugerido» cambia de aspecto a los 1–3 s. Revisar también otras reglas sin prefijo de página en `src/pages/patrimonio.css` (`.ec-*`, `.balance-data-quality`).

### PF-AUDIT-128 · El registro de fallos no tapa los nombres de Fondeo, previstos, recurrentes, el hogar ni los textos del banco

- **Severidad:** P3 (privacidad del registro; la tabla `panel_errors` solo la lee su dueño por RLS)
- **Archivo:línea (97a7920):** `src/registroErrores.js:50` (`LISTAS_CON_NOMBRE`) y `:57` (solo campos `name`/`debtName`)
- **PR que lo introdujo:** #795 (commit e96eb364, «resto de AUD-070»)
- **Reproducción:** un guion de reproducción (fuera del repo) (importa un guion fuera del repo)
  ```
  "No cuadra Chase Freedom"              → "No cuadra [nombre]"        (cuenta: sí)
  "No se pudo guardar Lucid Trading"     → igual, sin tapar             (propEvals.firmName)
  "Evaluación Flex 50K rota"             → igual                        (propEvals.label)
  "Previsto Seguro del carro sin fecha"  → igual                        (plans.name)
  "Regla Netflix Premium inválida"       → igual                        (recurring.name)
  "Hogar Casa Pérez sin id"              → igual                        (household.name / settings.householdName)
  "Movimiento UBER EATS PENDING"         → igual                        (txns.notes del banco)
  cola: [ 'No se pudo guardar Lucid Trading' ]   ← así se guarda para subir
  ```
- **Actual vs esperado:** la lista busca la clave `propFirms`, que no existe en el hogar guardado
  (el modelo usa `propEvals` con `firmName`/`label`; `propFirms` solo existe en el estado calculado), así que
  las firmas de fondeo nunca se aprenden. Tampoco entran `plans`, `recurring`, `household.name` ni los nombres
  y notas de `txns` (las notas traen el texto del extracto). PF-AUDIT-074 figura como «Arreglado».
  Esperado: todo nombre que escribió la persona o que vino del banco sale como «[nombre]».
- **Arreglo sugerido:** cambiar `propFirms` por `propEvals` y leer `firmName`/`label`; añadir `plans`,
  `recurring`, `household.name`/`settings.householdName` y los `name` de `txns` (y, si cabe, `notes` de filas con `bank`).
- **Prueba que lo cubriría:** extender `server/verify-bloque2-nombres-fallos.js` con un hogar que tenga
  `propEvals: [{firmName:"Firma QA"}]`, `plans: [{name:"Previsto QA"}]`, `recurring: [{name:"Regla QA"}]`,
  `household.name:"Casa QA"` y exigir «[nombre]» en el mensaje y en la cabecera de la pila.

---

### PF-AUDIT-129 · Dos suites nuevas (y cuatro viejas) fallan desde el 1 dic 2027: CI en rojo y Pages sin publicar

- **Severidad:** P3 (no toca datos; bloquea `verify` y por tanto cualquier publicación a partir de esa fecha)
- **Archivo:línea (97a7920):** `server/verify-sprint1-renombrar.js:14` y `:25` (usa `st0.months[0]` de la semilla y
  el pago fijo `"2026-11-04"`), `server/verify-fase3-borrar-deuda.js` (mismo patrón contra el servidor Node).
  Las viejas con la misma bomba: `verify-regla-montos.js`, `verify-categorias-centavos.js`,
  `verify-undo-despues.js`, `verify-simple.js`.
- **PR que lo introdujo:** #715 (`verify-sprint1-renombrar.js`) y #790 (`verify-fase3-borrar-deuda.js`); las otras
  cuatro ya venían de antes de a8a6fb8.
- **Reproducción:** un guion fuera del repo (adelanta el reloj con un guion fuera del repo
  también en el servidor hijo vía `NODE_OPTIONS`):
  ```
  verify-sprint1-renombrar.js  2027-11-20 exit=0
  verify-sprint1-renombrar.js  2027-12-01 exit=1 Error: POST /api/txns: {"error":"Mes no válido"}
  verify-fase3-borrar-deuda.js 2027-11-20 exit=0
  verify-fase3-borrar-deuda.js 2027-12-01 exit=1 Error: POST /api/txns: {"error":"La fecha tiene que ser de octubre 2026, …"}
  verify-regla-montos / categorias-centavos / undo-despues / simple: exit=0 el 20 nov 2027, exit=1 el 1 dic 2027
  ```
  Con el reloj real (1 ene 2027 UTC) y adelantado al 15 ene, 28 feb, 1 mar (03:00 UTC) y en
  America/New_York a las 11:30 PM del 31 dic, las 270 suites de `run-verify.js` pasan.
- **Actual vs esperado:** las suites toman el primer mes de la semilla del servidor y fechas fijas de 2026; cuando la
  semilla queda a más de un año, el servidor rechaza el alta y la suite cae. Esperado: que cada suite fije su reloj
  (como ya hacen `verify-sprint1-reimportar-borde.js` o `verify-fase4-banco-desfase.js`) o cree su propio mes.
- **Arreglo sugerido:** en estas suites, arrancar el servidor hijo con un reloj fijo (p. ej. variable `QA_NOW` leída por
  `server/index.js` solo en pruebas) o crear el mes a partir de `state.today` en vez de `months[0]`.
- **Prueba que lo cubriría:** un paso en `run-verify.js` (o en el workflow) que vuelva a correr las suites con Node y
  `NODE_OPTIONS=--import <reloj adelantado 12 meses>`; hoy falla con estas seis.
