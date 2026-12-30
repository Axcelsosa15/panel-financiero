# Arquitectura del panel financiero

- **Actualizado:** 25 dic 2026, sobre `main` `3fa3daa`.
- **Para qué:** que un agente o una persona nueva sepa dónde vive cada cosa sin leer el repo entero. Lo de datos está en [`DATABASE.md`](DATABASE.md), las pruebas en [`TESTING.md`](TESTING.md) y la seguridad en [`SECURITY.md`](SECURITY.md).
- **Regla:** este archivo describe; no decide. Las decisiones van en `docs/adr-*.md`.

## 1. Piezas

| Pieza | Qué es | Dónde |
|---|---|---|
| App web | Vite 6 + React 18, en español, pensada para iPhone | `src/` |
| Publicación | GitHub Pages (`https://axcelsosa15.github.io/panel-financiero/`) y Vercel para vistas previas | `.github/workflows/pages.yml`, `vercel.json` |
| Nube | Supabase: Auth, una fila JSON por persona, historial y vistas de solo lectura | `supabase/` |
| Versión local | Servidor Node con SQLite, sin cuenta ni sincronización, solo en `127.0.0.1` | `server/index.js`, `server/db.js` |
| Notificaciones | Web Push (Edge Function `ritmo-push`) y widget de Scriptable | `supabase/functions/`, `scriptable/` |

## 2. Dos interfaces sobre el mismo estado

Hay **dos marcos** que comparten datos y reglas (decisión en [`docs/adr-001-conectar-lienzos.md`](docs/adr-001-conectar-lienzos.md), opción B):

- **Diseño nuevo** (`src/simple/`): flujos Hoy, Presupuesto, Deudas, Metas, Patrimonio y Herramientas. Es el que se abre en el teléfono.
- **Panel completo** (`src/pages/`): las páginas clásicas (Mes, Detalle, Deudas, Cheque…), con el menú de `src/navGroups.js`.
- **Fuente única de pantallas:** `src/lienzos.js` declara las 32 pantallas, sus rutas y a qué flujo pertenecen. Menús, buscador (Ctrl+K) y enlaces salen de ahí.

Regla de Axcel (17 dic 2026): **no se quita ninguna pestaña ni función**; solo se reorganiza y se rediseña.

## 3. Cómo viaja un dato

```text
Formulario (src/simple/*.jsx o src/pages/*.jsx)
   └─ api.js ──► clientStore.js  (almacén del navegador: valida, guarda, deshace)
                    │  localStorage «panel-financiero-model-v1» (+ respaldo, copias diarias)
                    └─ sync/cloud.js  (1,5 s después de cada cambio)
                          ├─ sync/merge.js   unión de tres vías con la «base»
                          └─ RPC panel_commit (compara la versión antes de escribir)
                                └─ Supabase panel_state ─► panel_revisions / panel_change_log
```

- **Sin internet funciona igual:** todo se guarda primero en el aparato y sube después.
- **Conflictos:** si otro aparato guardó antes, `merge.js` une con la base guardada en `.sync`; si la base se perdió, la recupera de `panel_revisions` o pregunta (#244).
- **Cálculos de dinero:** `server/finance.js` conserva la entrada pública del motor y orquesta los resultados. El navegador y SQLite importan esa misma entrada; la nube no recalcula. Las reglas extraídas permanecen puras y sin acceso a almacenamiento: `financePrimitives.js` (fechas civiles y centavos), `financeBalances.js` (cuentas, transferencias, ahorro, patrimonio e inversiones), `financeSimulator.js` (orden y amortización). No deben importar `finance.js` para evitar dependencias circulares.
- **Montos:** presupuesto y deudas suman en centavos enteros (#253, #255).

## 4. Errores y monitoreo

- `src/ErrorBoundary.jsx`: si una pantalla falla al pintarse, sale un aviso con salidas en vez de una pantalla en blanco (#224).
- `src/registroErrores.js`: anota cada fallo en el aparato, tapa montos, correos y claves, y lo sube a `panel_errors` (#246). La base solo acepta cuatro orígenes; lo demás va como `[tipo]` al principio del mensaje.
- `src/vigilantes.js`: anota lo que se siente roto sin lanzar error (congelones, saltos, parpadeos, recargas en bucle, app en blanco). Los saltos y los congelones solo los mide Chrome. Apagado en navegadores automatizados salvo con `panel.vigilar`.
- «Fallos de la app» en Más: explica cada fallo, separa los de versiones anteriores y prueba la cadena con «Probar el registro».
- Una prueba falla si aparece un `catch {}` mudo en `src/`.

## 5. Archivos grandes

Casi toda la lógica de dinero y guardado está en pocos archivos. Antes de tocarlos, busca con `grep` y lee solo el rango (ver `AGENTS.md`).

| Archivo | Líneas (25 dic) | Qué tiene |
|---|---|---|
| `src/styles.css` | 3.926 | CSS del panel completo |
| `src/simple/simple.css` | 2.615 | CSS del diseño nuevo |
| `src/clientStore.js` | 1.160 | Adaptador de persistencia del navegador (entidades en `clientEntityApi.js` y modelo puro en `clientModel.js`) |
| `server/finance.js` | 1.159 | Orquestación y entrada pública (las reglas reutilizables están en tres módulos separados) |
| `server/index.js` | 1.308 | API de la versión local |

Partirlos es deuda abierta (TD10 y TD12 en [`TECH_DEBT.md`](TECH_DEBT.md)).

## 6. Dónde mirar primero

| Si vas a… | Empieza por |
|---|---|
| Cambiar una pantalla del diseño nuevo | `src/simple/` y su `.css` |
| Agregar o mover una pantalla | `src/lienzos.js` |
| Tocar cómo se guarda o valida | `src/clientStore.js`, `server/validation.js`, `server/ledgerRules.js` |
| Tocar la sincronización | `src/sync/cloud.js`, `src/sync/merge.js`, [`docs/sincronizar.md`](docs/sincronizar.md) |
| Cambiar la base de datos | [`DATABASE.md`](DATABASE.md) y la regla de migraciones de `CLAUDE.md` |
| Recuperar datos | [`docs/RESTAURAR.md`](docs/RESTAURAR.md) |
