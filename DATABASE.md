# Datos del panel financiero

- **Actualizado:** 25 dic 2026, sobre `main` `3fa3daa` (13 migraciones).
- **Detalle de la nube:** contrato de las RPC y vistas en [`supabase/BACKEND.md`](supabase/BACKEND.md); estado de cada migración en [`supabase/README.md`](supabase/README.md). Aquí va el mapa; allá, el detalle.

## 1. El modelo: un solo objeto por hogar

Todo el hogar es **un objeto JSON** (el «modelo»). Se guarda entero en el aparato y entero en la nube. Sus colecciones de primer nivel, de `seedToModel()` en `src/clientStore.js`:

| Clave | Qué guarda |
|---|---|
| `household`, `settings` | Nombre del hogar y ajustes (cheque, fondo de emergencia, estrategia de deudas, conciliación…) |
| `categories`, `budgetLines` | Categorías y límites de presupuesto |
| `months`, `txns` | Meses del libro y movimientos |
| `accounts` | Cuentas y saldos (transferencias entre ellas en `txns`) |
| `debts`, `manualPayments` | Deudas y pagos sueltos |
| `plans`, `journal` | Gastos previstos y diario/cierres |
| `savings`, `investmentAccounts`, `investments`, `investmentGoals` | Ahorro, inversiones y metas de capital |
| `propEvals` | Evaluaciones de cuentas de fondeo |

- Cada registro tiene un `id` entero positivo y único en su colección (lo exige `validate_model` en la nube).
- Las categorías se ligan **por nombre**, no por id (B7 / TD21).
- Una deuda puede ligarse a su tarjeta con `debts[].accountId` (opcional, solo cuentas tipo `tarjeta`, una deuda por tarjeta; reglas en `server/debtAccountLink.js`). Sin ese campo, la deuda sigue como antes. Al borrar la tarjeta o cambiarle el tipo, la deuda queda sin tarjeta. No necesita migración: `validate_model` solo revisa ids.
- Campos desconocidos se conservan: no se borran al guardar ni al importar.

## 2. Dónde vive cada copia

| Dónde | Qué | Notas |
|---|---|---|
| `localStorage` `panel-financiero-model-v1` | El modelo completo | Se guarda aquí primero |
| `…-model-v1.respaldo`, `.cuarentena`, `.sync`, `.supabase` | Respaldo, copia dañada apartada, base de la unión y conexión | `.sync` es la «base» de la unión de tres vías |
| Copias diarias del aparato | 7 diarias + 8 semanales | Desde #205 |
| `panel-financiero-errores-v1` | Fallos pendientes de subir | Sin datos del hogar (#246) |
| Preferencias por aparato (`ui-prefs`, `nav-prefs`, `dashboard-layout`, `hoy-widgets`…) | Colores, menú, acomodo | No se sincronizan (B17) |
| `data/panel.db` | SQLite de la versión local | Solo `npm run dev` |

## 3. Supabase

Todas las tablas tienen RLS: cada persona ve y escribe solo lo suyo (`auth.uid()`). `anon` no tiene permisos.

| Objeto | Tipo | Para qué |
|---|---|---|
| `panel_state` | Tabla | Una fila por persona: el modelo y su versión (`rev`) |
| `panel_commit(owner, expected_rev, model, device)` | RPC | Guarda solo si la versión no cambió (compara y escribe) |
| `panel_revisions` | Tabla (la llena un disparador) | Fotos completas: 20 recientes + la última de cada día por 30 días |
| `panel_restore_revision(...)` | RPC | Vuelve a una foto como versión **nueva** |
| `panel_change_log` | Tabla | Qué claves cambiaron en cada guardado (200) |
| `panel_records`, `panel_transactions`, `panel_weekly_activity`, `panel_data_issues`, `panel_excluded_transactions` | Vistas `security_invoker` | Lectura del JSON en filas; no son otra fuente de verdad |
| `panel_errors` | Tabla | Fallos de la app: 200 por persona, 90 días |
| Tablas de ritmo y push | Tablas | Notificación de ritmo y widget (`ritmo_snapshot_push`) |

Validación en la nube: `validate_model` revisa forma e ids en cada escritura; desde `20261224180000` también rechaza montos y fechas nuevos inválidos. Los meses huérfanos solo se avisan (`panel_data_issues`).

## 4. Cambiar el esquema

1. **Una migración nueva** en `supabase/migrations/`, con fecha posterior a la última. Nunca se edita ni se borra una que ya está en `main`: ya se aplicó.
2. **Unir a `main` la aplica sola al Supabase real** (integración de GitHub). Por eso el check `migration-guard` exige la etiqueta `migracion-aprobada`, que se pone solo con el sí de Axcel en palabras; y `migracion-destructiva-ok` si borra o cambia tipos.
3. El job `backend` la aplica antes a un PostgreSQL desechable y corre `supabase/verify_*.sql`.
4. Prefiere cambios aditivos. Para revertir, otra migración hacia adelante, nunca borrar `panel_state` ni `panel_revisions`.

## 5. Recuperar datos

Cuatro capas, de la más rápida a la más lenta: Deshacer, copias diarias del aparato, versiones en la nube y el JSON descargado. Pasos en [`docs/RESTAURAR.md`](docs/RESTAURAR.md); ensayo sin tocar nada con `node server/ensayo-restauracion.js`.
