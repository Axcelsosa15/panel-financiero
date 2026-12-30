# Informe · Dejar P. Finance listo para producción

**Veredicto: NO-GO.** El candidato integrado compila y pasa todos los controles, el caso de $800 da $500 libres en cada paso y PF-AUDIT-106 (el atraso que se borraba al pagar desde «Pagar») ya está corregido en #787 e integrado. Sigue abierto un fallo grave (P1) que no es de esta tarea: AUD-032, un gasto con el nombre de una deuda cuenta como pago; Axcel ya lo decidió y lo implementa el bloque 2 del sprint. GO es una recomendación, no autoriza desplegar; NO-GO tampoco cambia nada en producción.

- **Tarea:** 30 dic 2026. Inicio 20:46 UTC, hora límite 01:46 UTC. Sin merge a main, sin deploy, sin migraciones, sin datos reales, sin gastos.
- **Tiempo realmente trabajado:** 2 h aprox. (20:46–22:01 UTC y 22:02–22:47 UTC, tras la decisión de Axcel sobre PF-AUDIT-106). Terminé antes de la hora límite; lo que queda depende de trabajo de otras sesiones (abajo).
- **Base:** `main` `65d7510` al empezar; `9e44ded` al integrar (entraron #768, #769 y #770 de otras sesiones).
- **Candidato integrado:** rama `claude/prod-candidato-integrado`, PR #778 en borrador (**no unir**). Primer SHA `21ef717`: CI `verify` SUCCESS (lógica, 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS. SHA `dcf0ccc` (añade la prueba ampliada del caso de $800): CI `verify` SUCCESS (lógica y 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS. SHA final `d2fc41a` (integra #787): CI `verify` SUCCESS (lógica y 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS.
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
| #778 | Candidato integrado (no unir). | Toda la CI. | Verde en `21ef717` y en `dcf0ccc`; verde en `d2fc41a`. |

Cada PR se revierte con `git revert` de su commit; ninguno trae migraciones de Supabase ni toca datos. #787 añade un campo opcional a la deuda (`overdueApplied`): en la nube no hace falta migración porque el hogar es un JSON y `validate_model` conserva campos que no conoce; en SQLite local se añade la columna `overdue_applied` con `ALTER TABLE` al abrir la base. El candidato se descarta cerrando #778 y borrando su rama.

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

- **Aprobadas en el candidato `d2fc41a`:** `npm test` 251/251 suites; `npm run test:client`; `npm run build:pages` y `npm run build`; `npm run calidad` (ESLint 84 y TypeScript 145, iguales a main); `verify-migration-guard`; en local, en navegador: caso de $800, «Para gastar», Cheque con planes pendientes, pago de deuda, Gasto rápido, Gasto rápido de un fijo, pago parcial de deuda, meses de atraso, Pasivos, modo simple y varias pestañas. CI completa en `21ef717`, `dcf0ccc` y verde en `d2fc41a`. La auditoría móvil y los 12 recorridos críticos de antes se hicieron sobre `dcf0ccc`.
- **Intermitentes (se reportan aunque un reintento pase):**
  - `verify-daily-navigation-continuity-browser.mjs`: falló una vez en la CI de #772 (`'true' !== 'false'`); arreglado en #775.
  - `verify-dayclock-browser.mjs` (línea 215): falló una vez en la CI del candidato `d9ffece`: al recuperar un cierre omitido, la nota del 18 dic se guardó con `mood: null` en vez de `'planeado'`. El diff no toca el diario ni el cierre del día; pasó en la CI de `d2fc41a` (mismo código más el arreglo de Cheque) y 3 de 3 en local. Sin causa confirmada.
  - `verify-update-browser.mjs`: falló una vez en la CI de #771 («Listo: ya estás en la versión nueva» no apareció). Pasó en la CI del candidato, que incluye #771. En local falla en `main` (2 de 3) y en el candidato con «assets precargados sin red»: lo atribuyo a este entorno (Chrome headless shell), sin confirmar.
- **Omitidas:** Supabase de ensayo, iPhone físico, WebKit, `test:save-order` y backend en local (los corre la CI).

## Riesgos y decisiones abiertas

1. **PF-AUDIT-106 (P1): corregido en #787 con la opción B, elegida por Axcel.** Deuda de $4,800, mínimo $150, 4 meses atrasados, día 20. Antes, pagar $300 desde «Pagar» dejaba «2 meses · $0.00» y Cheque no apartaba nada; ahora quedan $300, Pagar propone $300 y Cheque aparta $300. $200 deja $400 atrasados y Cheque aparta $400 (antes $250 y $250); $600 la deja al día; «Anotar» sigue igual. Lo comprobé también con el pago saliendo de una cuenta de banco, que es cuando Cheque abona los pagos. Límites que quedan:
   - Si se borra el pago que bajó los meses, los meses siguen bajos (igual que antes del cambio).
   - Las deudas cuyos meses bajó un pago anterior a #787 no tienen marca: su atraso sigue bajo hasta corregir los meses a mano o cambiar de ciclo.
   - Si el pago nuevo no se puede señalar sin dudas, los meses no se tocan y el atraso sale bien igual, pero la hoja había dicho «El atraso baja de 4 a 2 meses».
2. **AUD-032 / PF-AUDIT-010 (P1).** Un gasto con el nombre de una deuda cuenta como pago. Axcel decidió el 30 dic que solo la sección «deuda» cuenta; la implementación es del bloque 2 del sprint.
3. **AUD-038 / PF-AUDIT-019 (P2).** Los recurrentes («Repetir cada mes») sin renglón fijo no se descuentan en «Para gastar», Próximos ni Calendario.
4. **AUD-001 (parcial).** El total de Pasivos sigue usando el saldo guardado (decisión de Axcel registrada para el bloque 2).
5. Sin iPhone físico ni Supabase de ensayo (arriba).

**Para cambiar a GO hace falta:** unir la corrección de AUD-032 (bloque 2 del sprint, otra sesión); volver a pasar la CI del candidato con ella; y la prueba en el iPhone.

## Reversión

- Cada PR: `git revert <commit>` o cerrar sin unir. Ninguno trae migraciones ni datos.
- Candidato: cerrar #778 y borrar `claude/prod-candidato-integrado`.
- Este informe: cerrar su PR (solo documentos).

## Siguiente acción

Revisar #787 (PF-AUDIT-106) y los demás PR en borrador. #772, #773, #774 y #775 tienen la CI en verde; #771 está en rojo solo por `verify-update-browser.mjs`, que pasó con el mismo código dentro del candidato. Cuando entre AUD-032, volver a integrar el candidato.

## Prompt de reanudación

> Retoma la tarea «Dejar P. Finance listo para producción» en Axcelsosa15/panel-financiero. Lee `docs/audit/prod-ready/informe.md` y `checkpoints.md` en la rama `claude/prod-ready-informe`. PR en borrador: #771–#775, #787 (PF-AUDIT-106) y el candidato #778 (no unir). Pendiente: cuando se una la corrección de AUD-032 del sprint, integrarla en `claude/prod-candidato-integrado`, correr `npm test`, `npm run test:client`, `npm run build:pages`, `npm run calidad`, las pruebas de navegador del caso de $800 y de deudas, y la CI, y emitir veredicto. Sin merge, deploy ni migraciones.

## Capturas (390 px, emulación)

- `capturas/caso800-390-1-inicio.png`, `caso800-390-2-pago-120.png`, `caso800-390-4-pagado.png`: «Esta semana» $500 con su desglose en cada paso.
- `capturas/774-pagar-vivienda-antes-390.png` / `-despues-390.png`: el aviso rojo «Hoy no cabe sin pasarte» al pagar Vivienda, y sin él.
- `capturas/771-doble-toque-guardar-antes-390.png` / `-despues-390.png`: la hoja vacía que se reabría, y la hoja cerrada con «Guardado: $120».
