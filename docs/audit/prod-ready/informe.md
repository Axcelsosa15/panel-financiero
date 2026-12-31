# Informe · Dejar P. Finance listo para producción

**Veredicto: GO condicionado a la prueba en el iPhone (actualizado 31 dic, 15:40 UTC).** Desde la versión anterior entraron en `main` #772, #773, #775, #783 y, para AUD-032, #797 (regla «Deuda» y «Fijo», que reemplaza a #793, cerrado). El candidato #778 se rehízo sobre `main` `8788f96` con los cuatro PR que siguen abiertos: #771, #774, #787 y #811 (nuevo). La lista del iPhone corrida con el motor de Safari (WebKit) encontró dos fallos reales, los dos ya corregidos en borrador: el doble toque en Guardar no se frenaba en Safari (#771) y la app podía quedarse en la pantalla anterior si la dirección cambiaba justo al recargar (#811). No queda ningún fallo crítico ni grave abierto. Falta lo que solo se ve en un iPhone de verdad (lista abajo). GO es una recomendación: no autoriza unir ni desplegar.

- **Tarea:** 30 dic 2026. Inicio 20:46 UTC, hora límite 01:46 UTC. Sin merge a main, sin deploy, sin migraciones, sin datos reales, sin gastos.
- **Tiempo realmente trabajado:** 2 h 40 min aprox. (30 dic 20:46–22:01 y 22:02–22:47 UTC; 31 dic 09:42–10:20 UTC, tras tu «continúa»).
- **Base:** `main` `65d7510` al empezar; `9e44ded` al integrar (entraron #768, #769 y #770 de otras sesiones).
- **Candidato integrado:** rama `claude/prod-candidato-integrado`, PR #778 en borrador (**no unir**). Primer SHA `21ef717`: CI `verify` SUCCESS (lógica, 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS. SHA `dcf0ccc` (añade la prueba ampliada del caso de $800): CI `verify` SUCCESS (lógica y 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS. SHA final `d2fc41a` (integra #787): CI `verify` SUCCESS (lógica y 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS. SHA final `7094935` (main `7e8b649` + #771–#775 + #787 + #793): CI `verify` SUCCESS (lógica y 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS.
- **Preview:** no hay preview desplegada: la tarea prohíbe desplegar y el check «Supabase Preview» sale omitido. Todo se probó sobre `npm run build:pages` servido con `vite preview` en local y en la CI.

## PR abiertos (todos en borrador)

| PR | Qué arregla o prueba | Evidencia | CI |
|---|---|---|---|
| #771 | Gasto rápido: un doble toque en «Guardar gasto» guardaba una vez pero reabría la hoja vacía (el segundo toque caía en el + de abajo). | Prueba nueva en `verify-gasto-rapido-browser.mjs`; **falla sin el cambio**. Capturas `771-*`. | Rojo por `verify-update-browser.mjs` (intermitente, ver abajo); verde dentro del candidato #778. |
| #772 | Prueba de punta a punta del caso de $800, en 5 anchos y con dos pestañas. | `verify-caso-800-browser.mjs`, 6/6 PASS tres veces seguidas. | Verde (el primer run cayó en el intermitente que arregla #775). |
| #773 | «Quedan $180 · 40% del plan» se leía como si $180 fuera el 40 %; ahora «40% usado». | Check nuevo en `verify-panorama.js`. | Verde. |
| #774 | Gasto rápido: pagar $120 de un fijo ya apartado (Vivienda) decía «Hoy no cabe sin pasarte · faltan $120 hoy · Mes 140 %». | `verify-gasto-rapido-fijo-browser.mjs`; **falla sin el cambio**. Capturas `774-*`. | Verde. |
| #775 | Fallo intermitente de CI: `navModeBrowserCases.mjs:83` leía `aria-expanded` antes de que llegara el clic del toque. | Visto en la CI de #772; pasa 3/3 en local. | Verde. |
| #787 | PF-AUDIT-106: pagar desde «Pagar» bajaba los meses y además restaba el mismo pago; con 4 × $150 y un pago de $300 el atraso decía $0 y Cheque no apartaba nada. Ahora la deuda guarda qué pago bajó los meses; Pasivos dice $300 atrasados y Cheque aparta $300. | `verify-atraso-pago-marcado.js` (navegador, Cheque y SQLite real); **falla sin el cambio** (0 ≠ 300, 250 ≠ 400, Cheque [] ≠ [300]). Check nuevo en `verify-pago-browser.mjs` a 320/390/430 px. | Verde (`verify`, `backend`, `migration-guard`). |
| #793 | AUD-032: un gasto «fijo», «variable» o «ahorro» con el nombre de una deuda contaba como pago. Ahora solo cuenta la sección «Deuda», y Pasivos y Deudas avisan de esos movimientos para que los cambies de sección. | `verify-pago-otra-seccion-browser.mjs` (Pasivos v3 y Deudas a 390/1280 px); 15 pruebas que fijaban la regla vieja, actualizadas a la decisión. La semilla pasa de $745 a $175 pagados ($570 del Carro en «fijo»). | Rojo solo por `verify-update-browser.mjs` (intermitente, ver abajo); verde dentro del candidato `7094935`. |
| #778 | Candidato integrado (no unir). | Toda la CI. | Verde en `21ef717` y en `dcf0ccc`; verde en `d2fc41a`. |

Cada PR se revierte con `git revert` de su commit; ninguno trae migraciones de Supabase ni toca datos. #787 añade un campo opcional a la deuda (`overdueApplied`): en la nube no hace falta migración porque el hogar es un JSON y `validate_model` conserva campos que no conoce; en SQLite local se añade la columna `overdue_applied` con `ALTER TABLE` al abrir la base. El candidato se descarta cerrando #778 y borrando su rama.

## Lista del iPhone imitando un iPhone (31 dic)

Sobre el candidato `d051897` (main `8788f96` + #771, #774, #787, #811), con datos inventados. WebKit en GitHub (flujo `iphone-webkit.yml`, rama de revisión `claude/iphone-checklist-candidato-2`, que no se une) y Chrome imitando un iPhone 13 en local.

| Punto | WebKit (motor de Safari) | Chrome como iPhone | Qué queda para el iPhone de verdad |
|---|---|---|---|
| 1 Doble toque en Guardar | Pasa, tras arreglar #771: Safari no dice en el clic que vino del dedo, así que la guarda no saltaba y el segundo toque abría otra hoja (visto en 320 px, panel actual). | Pasa | El toque real con el dedo. |
| 2 Pagar un fijo apartado | Pasa | Pasa | — |
| 3 Esta semana / caso de $800 | Pasa, tras arreglar #811. Antes fallaba: al recargar en Pagos fijos y pasar a Hoy, la barra decía `#/hoy` y la pantalla seguía en Pagos fijos (reproducido aparte con `location.hash`). | Pasa | Que se lea sin cortes con la barra de Safari y la muesca. |
| 4 Pago de deuda atrasada | Pasa (una corrida falló solo por el aviso «ResizeObserver loop…», que WebKit da y la app no registra). | Pasa | — |
| 5 Aviso de otra sección | Pasivos pasa. Con #797 el aviso dice «Gastos variables o de ahorro con el nombre de una deuda: Carro. No cuentan como pago: si lo fueron, pásalos a «Deuda» o «Fijo».» Sale en Pasivos (diario); en Deudas del panel completo no sale (#797 no lo puso ahí; no bloquea). | Pasa en Pasivos, sin scroll de lado. | — |
| 6 Horas AM/PM | Las dos pruebas fallan por la prueba, no por la app: el reloj fijo de Playwright no arranca en WebKit antes de abrir la página, y el aviso de ResizeObserver. | Pasa | Ver AM/PM en el teléfono. |
| 7 Sin red y sincronizar | Pasa con la herramienta de WebKit de `main` (#788): «Hoy quieta al sincronizar». | Pasa | Modo avión real y abrir desde la pantalla de inicio. |
| 8 Actualizar | Pasa con #788: actualización A→B real, recarga sin red, gasto pendiente de $42.75 que sube una vez. | La prueba vieja falla a veces en local en «assets precargados sin red» (el mismo intermitente de la CI). | Modo avión real y «Buscar actualizaciones» en Ajustes. |

La auditoría de WebKit (`iphone-webkit-audit.mjs`) marca además 74 controles de menos de 44 px (enlaces «Hoy», «Metas» y «Más» de la barra de abajo y «Revisar» en el mapa financiero) y 6 hojas. No bloquean; quedan como P2.

## Caso de $800 (resultado)

Saldo inicial $0, cheque depositado de $800, obligación Vivienda (fijo) de $300 que vence esta semana, sin gastos ni saldo protegido. Cuenta independiente en centavos frente a lo que enseña «Esta semana» en Hoy y su desglose «De dónde sale», más Pagos fijos y los movimientos guardados.

| Paso | Saldo | Pendiente | Libre esta semana | Resultado |
|---|---:|---:|---:|---|
| Inicio | $800 | $300 | $500 | PASS |
| Pago de $120 desde el Banco (Gasto rápido) | $680 | $180 | $500 | PASS |
| Recargar | $680 | $180 | $500 | PASS, sin duplicar |
| «Marcar pagado» $180 en Pagos fijos, con doble toque en Confirmar | $500 | $0 | $500 | PASS, un solo pago de $180 |
| Recargar | $500 | $0 | $500 | PASS |
| Pagos fijos abierto en otra pestaña durante el pago de $120 | — | ofrece $180, no $300 | $500 | PASS |

En 320, 390, 430, 768 y 1440 px. También pasa sobre `main` `7ab2cb0` (con #768, que cambió `src/paycheck.js`).

- **Doble toque en «Guardar gasto»:** en `main` guarda una sola vez (bien) pero reabre la hoja vacía; lo arregla #771.
- **Mover una cuota a otra semana:** solo se permite dentro del mismo ciclo y la misma semana de presupuesto. `server/verify-installment-changes.js` (líneas 74–82, en `npm test`) fija que mover una parte conserva el total, las demás cuotas, el libro y las cuentas. No lo dupliqué.
- **La misma obligación como deuda** (mínimo $300, saldo $1,000): libre $500 en los tres pasos y la deuda baja $1,000 → $880 → $700.

## Exactitud financiera (otras comprobaciones)

Todo con datos inventados, contra la cuenta hecha aparte en centavos:

- **Cambio de año:** miércoles 30 dic, cobro viernes 1 ene, Vivienda con día 2: la cuota de diciembre sin pagar cuenta como vencida; el mes de diciembre termina en $500. Correcto.
- **Cinco cheques:** enero de 2027 tiene cinco viernes; el 1 ene cuenta el cheque recibido más 4 por cobrar ($3,200) y la renta del 31. Correcto.
- **Vencidos:** renta del 10 dic sin pagar cuenta $300 el 16; pagando $120 quedan $180. Correcto.
- **Pantallas tras pagar $120:** Hoy ($500 libres), Próximos (quedan $180, flujo neto $680, «saldo restante $500»), Patrimonio ($680) y Presupuesto (margen $180) cuadran entre sí.

## Persistencia y sincronización

En verde sobre el candidato: `verify-multitab`, `verify-sync` (red caída, reintento, acuse perdido, conflictos, salir de la cuenta, separación de cuentas), `verify-retained-cross-tab`, `verify-batch-method-concurrency`, `verify-sync-card-draft`, `verify-simple`, `verify-pago`, `verify-partial-debt-payment`, `verify-paycheck-pending-plans`, `verify-disponibilidad`, `verify-gasto-rapido`, `verify-motion-polish`. **Todas con la nube simulada.** No hubo Supabase de ensayo: crear una rama de Supabase cuesta dinero y la tarea prohíbe gastos. El job `backend` de la CI aplicó las migraciones en un PostgreSQL desechable y probó que un usuario no ve ni toca lo de otro.

## Experiencia de uso

- 20 pantallas × 320/390/430/768/1440 px (`stability-card-fixture`, datos inventados), también con importes ×1000: sin scroll lateral de la página y sin importes cortados. Los importes que salen de pantalla están dentro de tablas con scroll horizontal propio (Balance, Movimientos, Simulador).
- Auditoría móvil estricta (`MOBILE_STRICT=1`): 0 hallazgos.
- Horas en AM/PM («12:00:00 PM») intactas.
- Pago completo desde el móvil verificado (caso de $800). Cómo cambió el disponible se lee en «De dónde sale» de Hoy: el saldo baja y los compromisos bajan lo mismo, así que los $500 libres no cambian.
- **Todo con emulación** (Chromium 136, `hasTouch`). Sin iPhone físico ni WebKit: la descarga de navegadores de Playwright está bloqueada en este entorno.

## 19 mejoras históricas

No encontré la lista de 19 ni cuáles 4 eran parciales. Lo más cercano es el PR #687 («estabilización integral de las 19 mejoras», unido el 29 dic) y `docs/preview19-interaction-coverage.md` / `docs/stability-card-inventory.md`, que no las enumeran. Sus suites siguen dentro de `npm test` (251/251) y de la CI del candidato, pero **no puedo afirmar «N de 19 verificadas»** sin la lista.

## Pruebas

- **Aprobadas en el candidato `7094935`:** `npm test` 251/251 suites; `npm run test:client`; `npm run build:pages` y `npm run build`; `npm run calidad` (ESLint 84 y TypeScript 145, iguales a main); `verify-migration-guard`, `verify-suites-registradas` y el plan de shards; en local, en el navegador: caso de $800, aviso de pago en otra sección, pago de deuda, Pasivos, atraso, pago parcial, «Para gastar», Cheque con planes pendientes, Gasto rápido, Gasto rápido de un fijo, modo simple, varias pestañas y cierre del día. CI completa en verde en `21ef717`, `dcf0ccc`, `d2fc41a` y `7094935`. La auditoría móvil estricta y el barrido de 20 pantallas se hicieron sobre `dcf0ccc`.
- **Intermitentes (se reportan aunque un reintento pase):**
  - `verify-update-browser.mjs:59` («Sin internet», tamaño iPhone): falló en la CI de #793 (31 dic). El diff no toca la búsqueda de actualizaciones ni el service worker; pasó en la CI del candidato `7094935` con el mismo código. No pude volver a correr el job (403); lo dejé dicho una vez en #793.
  - `verify-daily-navigation-continuity-browser.mjs`: falló una vez en la CI de #772 (`'true' !== 'false'`); arreglado en #775.
  - `verify-dayclock-browser.mjs` (línea 215): falló una vez en la CI del candidato `d9ffece`: al recuperar un cierre omitido, la nota del 18 dic se guardó con `mood: null` en vez de `'planeado'`. El diff no toca el diario ni el cierre del día; pasó en la CI de `d2fc41a` (mismo código más el arreglo de Cheque) y 3 de 3 en local. Sin causa confirmada.
  - `verify-update-browser.mjs`: falló una vez en la CI de #771 («Listo: ya estás en la versión nueva» no apareció). Pasó en la CI del candidato, que incluye #771. En local falla en `main` (2 de 3) y en el candidato con «assets precargados sin red»: lo atribuyo a este entorno (Chrome headless shell), sin confirmar.
- **Omitidas:** Supabase de ensayo, iPhone físico, WebKit, `test:save-order` y backend en local (los corre la CI).

## Riesgos y decisiones abiertas

1. **PF-AUDIT-106 (P1): corregido en #787 con la opción B, elegida por Axcel.** Deuda de $4,800, mínimo $150, 4 meses atrasados, día 20. Antes, pagar $300 desde «Pagar» dejaba «2 meses · $0.00» y Cheque no apartaba nada; ahora quedan $300, Pagar propone $300 y Cheque aparta $300. $200 deja $400 atrasados y Cheque aparta $400 (antes $250 y $250); $600 la deja al día; «Anotar» sigue igual. Lo comprobé también con el pago saliendo de una cuenta de banco, que es cuando Cheque abona los pagos. Límites que quedan:
   - Si se borra el pago que bajó los meses, los meses siguen bajos (igual que antes del cambio).
   - Las deudas cuyos meses bajó un pago anterior a #787 no tienen marca: su atraso sigue bajo hasta corregir los meses a mano o cambiar de ciclo.
   - Si el pago nuevo no se puede señalar sin dudas, los meses no se tocan y el atraso sale bien igual, pero la hoja había dicho «El atraso baja de 4 a 2 meses».
2. **AUD-032 / PF-AUDIT-010 (P1): corregido en #793 con la decisión de Axcel del 30 dic.** Nadie lo había construido (el sprint I solo lo anotó en #767). **Ojo con tus datos reales:** al unir #793, todo pago de deuda que tengas anotado en «fijo», «variable» o «ahorro» deja de contar, y lo pagado y el atraso de esa deuda pueden subir. Cada deuda afectada lo dice en Pasivos; mueve esos movimientos a «Deuda». No toqué datos.
3. **AUD-004 (P1):** `hallazgos.md` lo marca «Abierto», pero ya está corregido en main (`92c90a6`, «Pagar la tarjeta con «Transferir» cuenta como pago de su deuda»). Lo comprobé en el candidato con su caso: atraso no, pagado $150, saldo tras pago $50.
4. **AUD-038 / PF-AUDIT-019 (P2, no bloquea).** Los recurrentes («Repetir cada mes») sin renglón fijo no se descuentan en «Para gastar», Próximos ni Calendario.
5. **Total de Pasivos (decidido, no hecho; no bloquea).** El encabezado de Pasivos suma el saldo guardado y el patrimonio usa el saldo tras los pagos. Decidiste usar una sola cifra (#767, punto 0e); queda para el bloque 2.
6. Sin Supabase de ensayo: crear una rama cuesta dinero. El job `backend` de la CI prueba las migraciones en un PostgreSQL desechable.

**Para unir a main (tu decisión):** primero la prueba del iPhone. Después, revisar y unir en este orden: #774, #771, #811 y #787 (ya entraron #772, #773, #775 y #797; #793 se cerró). Tras unir, abrir Pasivos y pasar a «Deuda» o «Fijo» lo que avise. #778 no se une.

## Prueba en el iPhone (tu paso)

Hazla en Safari, con la app en la pantalla de inicio y datos de prueba, no los reales. Cada punto es sí o no:

1. **Gasto rápido:** toca + y anota $12 en Alimentos. Toca dos veces seguidas «Guardar gasto»: debe quedar un solo gasto de $12, y la hoja no se vuelve a abrir vacía.
2. **Pagar un fijo:** en Gasto rápido elige un gasto fijo ya apartado (por ejemplo, Vivienda). No debe salir el aviso rojo «Hoy no cabe sin pasarte».
3. **Esta semana:** en Hoy, «Esta semana» y su desglose «De dónde sale» se leen enteros, sin cortes ni scroll de lado, con el teléfono en vertical.
4. **Pagar una deuda atrasada:** en Pasivos, abre una deuda con meses atrasados, toca «Registrar un pago» y paga dos mínimos. Debe decir que el atraso baja dos meses, y después mostrar como atrasado solo lo que queda.
5. **Aviso de otra sección:** anota un gasto variable con el nombre exacto de una deuda. En Pasivos debe salir «Gastos variables o de ahorro con el nombre de una deuda» con ese nombre, y la deuda no baja.
6. **Horas:** los avisos y el diario muestran AM/PM.
7. **Sin red:** activa el modo avión, abre la app desde la pantalla de inicio, anota un gasto y quita el modo avión. El gasto debe subir una sola vez.
8. **Actualizar:** en Ajustes, «Buscar actualizaciones» con red dice que ya tienes la versión más reciente; en modo avión dice «Sin internet».

Si todo da sí, el veredicto queda en GO. Si alguno falla, mándame qué punto y una captura.

## Reversión

- Cada PR: `git revert <commit>` o cerrar sin unir. Ninguno trae migraciones ni datos.
- Candidato: cerrar #778 y borrar `claude/prod-candidato-integrado`.
- Este informe: cerrar su PR (solo documentos).

## Siguiente acción

La prueba en el iPhone (lista arriba). Si sale bien, revisar y unir #774, #771, #811 y #787 en ese orden y pasar en Pasivos lo que avise.

## Prompt de reanudación

> Retoma la tarea «Dejar P. Finance listo para producción» en Axcelsosa15/panel-financiero. Lee `docs/audit/prod-ready/informe.md` y `checkpoints.md` en la rama `claude/prod-ready-informe`. PR en borrador: #771–#775, #787, #793 y el candidato #778 (no unir). Veredicto: GO condicionado a la prueba en iPhone. Si Axcel informa un fallo del iPhone, reprodúcelo en el candidato, arréglalo en un PR en borrador con su prueba, vuelve a integrar y repite `npm test`, `npm run test:client`, `npm run build:pages`, `npm run calidad`, las pruebas de navegador y la CI. Sin merge, deploy ni migraciones.

## Capturas (390 px, emulación)

- `capturas/caso800-390-1-inicio.png`, `caso800-390-2-pago-120.png`, `caso800-390-4-pagado.png`: «Esta semana» $500 con su desglose en cada paso.
- `capturas/774-pagar-vivienda-antes-390.png` / `-despues-390.png`: el aviso rojo «Hoy no cabe sin pasarte» al pagar Vivienda, y sin él.
- `capturas/771-doble-toque-guardar-antes-390.png` / `-despues-390.png`: la hoja vacía que se reabría, y la hoja cerrada con «Guardado: $120».
