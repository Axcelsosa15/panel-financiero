# Informe · Dejar P. Finance listo para producción

**Veredicto: NO-GO.** El candidato integrado compila y pasa todos los controles, y el caso de $800 da $500 libres en cada paso. Pero queda abierto un fallo grave (P1) en la misma pregunta central: pagar parte de una deuda atrasada desde la hoja «Pagar» borra el atraso que sigue vencido, y «Para gastar» muestra $300 de más en el ejemplo. GO es una recomendación, no autoriza desplegar; NO-GO tampoco cambia nada en producción.

- **Tarea:** 30 dic 2026. Inicio 20:46 UTC, hora límite 01:46 UTC. Sin merge a main, sin deploy, sin migraciones, sin datos reales, sin gastos.
- **Tiempo realmente trabajado:** 1 h 15 min (20:46–22:01 UTC). Terminé antes de la hora límite; lo que queda depende de decisiones que no me tocan (abajo).
- **Base:** `main` `65d7510` al empezar; `9e44ded` al integrar (entraron #768, #769 y #770 de otras sesiones).
- **Candidato integrado:** rama `claude/prod-candidato-integrado`, PR #778 en borrador (**no unir**). Primer SHA `21ef717`: CI `verify` SUCCESS (lógica, 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS. SHA final `dcf0ccc` (añade la prueba ampliada del caso de $800): CI `verify` SUCCESS (lógica y 4 shards de navegador), `backend` SUCCESS, `migration-guard` SUCCESS.
- **Preview:** no hay preview desplegada: la tarea prohíbe desplegar y el check «Supabase Preview» sale omitido. Todo se probó sobre `npm run build:pages` servido con `vite preview` en local y en la CI.

## PR abiertos (todos en borrador)

| PR | Qué arregla o prueba | Evidencia | CI |
|---|---|---|---|
| #771 | Gasto rápido: un doble toque en «Guardar gasto» guardaba una vez pero reabría la hoja vacía (el segundo toque caía en el + de abajo). | Prueba nueva en `verify-gasto-rapido-browser.mjs`; **falla sin el cambio**. Capturas `771-*`. | Rojo por `verify-update-browser.mjs` (intermitente, ver abajo); verde dentro del candidato #778. |
| #772 | Prueba de punta a punta del caso de $800, en 5 anchos y con dos pestañas. | `verify-caso-800-browser.mjs`, 6/6 PASS tres veces seguidas. | Verde (el primer run cayó en el intermitente que arregla #775). |
| #773 | «Quedan $180 · 40% del plan» se leía como si $180 fuera el 40 %; ahora «40% usado». | Check nuevo en `verify-panorama.js`. | Verde. |
| #774 | Gasto rápido: pagar $120 de un fijo ya apartado (Vivienda) decía «Hoy no cabe sin pasarte · faltan $120 hoy · Mes 140 %». | `verify-gasto-rapido-fijo-browser.mjs`; **falla sin el cambio**. Capturas `774-*`. | Verde. |
| #775 | Fallo intermitente de CI: `navModeBrowserCases.mjs:83` leía `aria-expanded` antes de que llegara el clic del toque. | Visto en la CI de #772; pasa 3/3 en local. | Verde. |
| #778 | Candidato integrado (no unir). | Toda la CI. | Verde en `21ef717` y en `dcf0ccc`. |

Cada PR se revierte con `git revert` de su commit; ninguno trae migraciones ni toca datos o Supabase. El candidato se descarta cerrando #778 y borrando su rama.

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

No encontré la lista de 19 ni cuáles 4 eran parciales. Lo más cercano es el PR #687 («estabilización integral de las 19 mejoras», unido el 29 dic) y `docs/preview19-interaction-coverage.md` / `docs/stability-card-inventory.md`, que no las enumeran. Sus suites siguen dentro de `npm test` (250/250) y de la CI del candidato, pero **no puedo afirmar «N de 19 verificadas»** sin la lista.

## Pruebas

- **Aprobadas en el candidato:** `npm test` 250/250 suites; `npm run test:client`; `npm run build:pages` y `npm run build`; `npm run calidad` (ESLint 84 y TypeScript 145, iguales a main); `verify-migration-guard`; CI completa en `21ef717` y en `dcf0ccc`; 12 recorridos críticos de navegador y la auditoría móvil en local.
- **Intermitentes (se reportan aunque un reintento pase):**
  - `verify-daily-navigation-continuity-browser.mjs`: falló una vez en la CI de #772 (`'true' !== 'false'`); arreglado en #775.
  - `verify-update-browser.mjs`: falló una vez en la CI de #771 («Listo: ya estás en la versión nueva» no apareció). Pasó en la CI del candidato, que incluye #771. En local falla en `main` (2 de 3) y en el candidato con «assets precargados sin red»: lo atribuyo a este entorno (Chrome headless shell), sin confirmar.
- **Omitidas:** Supabase de ensayo, iPhone físico, WebKit, `test:save-order` y backend en local (los corre la CI).

## Riesgos y decisiones abiertas

1. **PF-AUDIT-106 (P1, abierto, reproducido en `7ab2cb0`).** Deuda de $4,800, mínimo $150, 4 meses atrasados, día 20. Pagar $300 hoy desde la hoja «Pagar»: la hoja baja los meses a 2 y el motor además resta los $300 pagados en el ciclo. Resultado: «atrasada · 2 meses · $0.00», Pagar no propone monto y Cheque no aparta los $300 que siguen vencidos. Esperado: $300 atrasados. Pagar $200 deja $250 en vez de $400. El mismo pago anotado desde Anotar (sin bajar los meses) sí da $300.
   - **Opción A:** la hoja deja de bajar los meses y el motor los deriva de lo pagado. Correcto en el ciclo; al cambiar de ciclo el pago ya no cuenta y el atraso vuelve a $600 (más prudente, pero falso).
   - **Opción B:** guardar en la deuda qué pago ya bajó los meses y que el motor lo excluya. Correcto en todos los casos, pero añade un dato que toca SQLite, la validación de la nube e importar/exportar.
   - No lo cambié: es una decisión de modelo de datos y otra sesión trabaja sobre deudas.
2. **AUD-032 / PF-AUDIT-010 (P1).** Un gasto con el nombre de una deuda cuenta como pago. Axcel decidió el 30 dic que solo la sección «deuda» cuenta; la implementación es del bloque 2 del sprint.
3. **AUD-038 / PF-AUDIT-019 (P2).** Los recurrentes («Repetir cada mes») sin renglón fijo no se descuentan en «Para gastar», Próximos ni Calendario.
4. **AUD-001 (parcial).** El total de Pasivos sigue usando el saldo guardado (decisión de Axcel registrada para el bloque 2).
5. Sin iPhone físico ni Supabase de ensayo (arriba).

**Para cambiar a GO hace falta:** decidir y corregir PF-AUDIT-106 con su prueba; unir la corrección de AUD-032; volver a pasar la CI del candidato; y la prueba en el iPhone.

## Reversión

- Cada PR: `git revert <commit>` o cerrar sin unir. Ninguno trae migraciones ni datos.
- Candidato: cerrar #778 y borrar `claude/prod-candidato-integrado`.
- Este informe: cerrar su PR (solo documentos).

## Siguiente acción

Decidir entre la opción A y la B de PF-AUDIT-106. Mientras, #772, #773, #774 y #775 tienen la CI en verde para revisar; #771 está en rojo solo por `verify-update-browser.mjs`, que pasó con el mismo código dentro del candidato.

## Prompt de reanudación

> Retoma la tarea «Dejar P. Finance listo para producción» en Axcelsosa15/panel-financiero. Lee `docs/audit/prod-ready/informe.md` y `checkpoints.md` en la rama `claude/prod-ready-informe`. PR en borrador: #771–#775 y el candidato #778 (no unir). Pendiente: corregir PF-AUDIT-106 con la opción que yo elija (A: la hoja no baja los meses; B: guardar qué pago ya los bajó), con una prueba en `server/verify-pago-deuda.js` (mínimo $150, 4 meses, día 20, pago de $300 → atraso $300, sugerido «300», Cheque aparta $300). Luego volver a integrar en el candidato, correr `npm test`, `npm run test:client`, `npm run build:pages`, `npm run calidad` y la CI, y emitir veredicto. Sin merge, deploy ni migraciones.

## Capturas (390 px, emulación)

- `capturas/caso800-390-1-inicio.png`, `caso800-390-2-pago-120.png`, `caso800-390-4-pagado.png`: «Esta semana» $500 con su desglose en cada paso.
- `capturas/774-pagar-vivienda-antes-390.png` / `-despues-390.png`: el aviso rojo «Hoy no cabe sin pasarte» al pagar Vivienda, y sin él.
- `capturas/771-doble-toque-guardar-antes-390.png` / `-despues-390.png`: la hoja vacía que se reabría, y la hoja cerrada con «Guardado: $120».
