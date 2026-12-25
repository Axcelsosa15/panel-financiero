# Auditoría del panel financiero

- **Fecha:** 19 al 21 dic 2026
- **Commit auditado:** `10bbfb5` (`main`, 21 dic 2026, 11:23 PM)
- **Alcance:** código de `main`, CI de GitHub y el proyecto de Supabase `panel-financiero` (solo lectura). No se tocaron datos reales.
- **Fuentes:** las auditorías del 17 y 19 dic (seguridad, user flow, integridad de datos, arquitectura de información, jerarquía visual) y dos revisiones nuevas (líneas y persistencia, nivel de madurez). El inventario de pestañas se hizo aquí desde el código.
- **Deuda abierta:** ver [`TECH_DEBT.md`](TECH_DEBT.md).

Etiquetas de confianza: **[Seguro]** comprobado en el código, una prueba o Supabase · **[Probable]** leído en el código, sin verlo en un navegador · **[Suposición]** depende de cómo se usa el panel.

## 1. Resumen

- **Nivel 3 de 6** [Seguro]: el panel guarda, valida y se recupera bien en lo principal. No llega al 4 porque GitHub deja unir sin pruebas en verde y porque unir un PR con migración cambia el Supabase real sin otro filtro.
- **Se arreglaron 30 de 52 hallazgos** entre el 17 y el 21 dic (PRs #139 a #207) [Seguro]: respaldo con versiones, abrir sin internet, fechas, transferencias, Importar, Deshacer, regla de montos, menús, buscador, medianoche y cierre, jerarquía visual.
- **Lo que más pesa de lo abierto** [Seguro]: (1) unir migraciones = cambiar datos reales, (2) `verify` no obligatorio, (3) la unión sin «base» duplica y revive filas, (4) la nube no valida montos ni fechas, (5) el registro de cuentas sigue abierto.
- **2 riesgos aceptados**: el historial público de git con la semilla vieja y la protección de contraseñas filtradas apagada (solo plan Pro).
- La deuda abierta, con esfuerzo y arreglo, está en [`TECH_DEBT.md`](TECH_DEBT.md).

## 2. Nivel de madurez

**Nivel 3 de 6 («Reliable Application»)** según la escala de `FRAMEWORK_VIBE_CODING.md`, con buena parte del 4. Checklist de 16 puntos: **10,5 de 16** (6 cumplen, 9 a medias, 1 no). Medido sobre `69682bf` (19 dic) en la revisión de madurez. [Seguro]

| Nivel | Estado | Por qué |
|---|---|---|
| 1 Prototype | Cumplido | Publicado en GitHub Pages y Vercel, 32 pantallas. |
| 2 Functional MVP | Cumplido | Movimientos, presupuesto, deudas, cheque, metas, fondeo y conciliación funcionan con datos reales; los totales del panel coinciden con Supabase. |
| 3 Reliable Application | Cumplido, con huecos | Guardado local + nube con versión por guardado, versiones para volver atrás, una regla de montos, Importar valida. Huecos: la nube solo revisa ids (M9), sin `ErrorBoundary` y 4 `catch {}` vacíos (M18). |
| 4 Production Ready | A medias | Bien: RLS probada en CI contra Postgres, CSP y cabeceras, ~80 pruebas JS + 15 de navegador en cada PR. Falta: `verify` obligatorio (M20), filtro antes de que una migración toque el Supabase real (M16), registro abierto (A13), ensayar una restauración con datos reales. |
| 5 Professional Product | No | Sin monitoreo (M19), dos interfaces en paralelo, archivos de más de 1.200 líneas. |
| 6 Scalable SaaS | No | Todo el hogar en una fila JSON por usuario y lógica repetida en dos almacenes. Tu regla es llegar al 5 antes de escalar. |

**Desde que se midió** se unieron #173 a #211: `verify` corre también en `main` y frena Pages (#206), hay `AGENTS.md` (#208) y copias diarias locales (#205). Eso sube puntos del checklist, pero **no cambia el nivel**: `verify` sigue sin ser obligatorio para unir y las migraciones siguen aplicándose solas. [Probable]

**Corrección a la revisión de madurez y a la de líneas:** las dos dicen que 10 pruebas de cálculo (presupuesto, deudas-detalle, liquidez, cuentas, movimientos, categorías, próximos-detalle, simulador, ajustes, ayuda) no corren en CI. Sí corren: cada una la importa otra prueba que está en `server/run-verify.js` (por ejemplo `verify-etapas.js` importa `verify-categorias.js` y `verify-simulador.js`; al correrla imprime `PASS categorias`). [Seguro]

**22 dic (tarea del nivel 4):** se unieron #224 (borde de errores: una pantalla que falla ya no deja la app en blanco, y una prueba falla si aparece un `catch` mudo), #225 (guardia de migraciones con la etiqueta `migracion-aprobada`), #226 (ensayo de restauración en `server/ensayo-restauracion.js` y guía en `docs/RESTAURAR.md`) y #217 de la otra tarea (la nube marca montos y fechas raros). La prueba del reinicio protegido sí corre: `verify-color-palettes.js` importa `verify-ajustes.js`. **Para el 4 faltan tres pasos de Axcel:** proteger `main` exigiendo `verify`, `backend` y `migration-guard`; cerrar el registro de cuentas en Supabase; y correr el ensayo con su respaldo real. [Seguro]

Para llegar al 4, en orden: hacer `verify` y `backend` obligatorios en `main`; poner un filtro antes de que una migración llegue al Supabase real; que la nube revise montos y fechas; `ErrorBoundary` y avisos en vez de `catch {}`; cerrar el registro de cuentas; ensayar una restauración. Detalle en `TECH_DEBT.md`.

## 3. Inventario de pestañas y funciones

La columna «Qué se hace» resume el User flow y el código [Probable]; rutas y flujos salen de `src/lienzos.js` [Seguro].

32 pantallas, todas declaradas en `src/lienzos.js` (fuente única desde #134/#140): 29 pestañas en 6 flujos (Simulador aparece en dos flujos, así que son 30 entradas) más 3 vistas completas. El menú clásico usa los mismos 6 grupos desde #162 y lista 19 de ellas. [Seguro]

| Flujo | Pestaña | Ruta nueva | Página clásica | Qué se hace ahí |
|---|---|---|---|---|
| Hoy | Mi día | `/hoy` | (parecida: `/panorama`) | Lo que queda del mes, widgets de presupuesto y topes por categoría día/semana/mes (#172, #175), «Necesita atención», próximos 7 días, movimientos de hoy |
| Hoy | Anotar | `/hoy/anotar` | — | Monto, Realizado/Previsto, tipo, emoción, cuenta, fecha, hora, categoría; crea el mes si falta |
| Hoy | Cierre | `/hoy/cierre` | — | Planeados/Impulsivos/Ambos y nota; corte a las 5 AM (#159) |
| Hoy | Rutina | `/rutina` | — | Pasos del día (solo enlaces) |
| Hoy | Patrones | `/hoy/patrones` | — | Patrones de gasto (lectura) |
| Hoy | Retos | `/hoy/retos` | — | Crear/dejar reto, «Lo compro / No lo compro» |
| Presupuesto | Varios gastos | `/plan` | — | Varias filas de gasto, guardar N, filtro Hoy/Semana/Mes |
| Presupuesto | Pendientes | `/plan/pendientes` | — | Asignar categoría a lo que quedó sin ella |
| Presupuesto | Límites | `/plan/presupuesto` | `/presupuesto` | Límites por categoría, barras, añadir/quitar línea |
| Presupuesto | Mes | `/plan/mes` | `/mes` | Libro del mes: crear/borrar mes, movimientos por semana, pagado, quitar varios, CSV |
| Presupuesto | Movimientos | `/plan/movimientos` | `/detalle` | Lista completa, filtros, ratios, fondo de emergencia, conciliación |
| Presupuesto | Cheque | `/plan/cheque` | `/cheque` | Plan hasta el cobro y escenario del cheque |
| Deudas | Pasivos | `/plan/pasivos` | `/deudas` | Crear/editar/quitar deuda, Pagar, pagos sueltos, estrategia y pago extra (#167) |
| Deudas | Pagos fijos | `/plan/pagos-fijos` | — | Marcar pagado lo fijo del mes |
| Deudas / Herramientas | Simulador | `/herramientas/simulador` (+ `/plan/simulador`) | `/simulador` | Estrategia avalancha/bola de nieve y pago extra |
| Metas | Resumen de metas | `/metas/resumen` | — | Resumen de metas; fondo de emergencia editable (#167) |
| Metas | Próximos | `/metas` | — | Planear gasto, Pagado/Recibido |
| Metas | Apartar | `/metas/apartar` | — | «+$» apartar para un plan |
| Metas | Ideas sin fecha | `/metas/ideas` | — | Ideas sin fecha; ponerles fecha |
| Metas | Anual | `/metas/anual` | `/anual` | Vista del año |
| Patrimonio | Cuentas | `/patrimonio` | `/cuentas` | Cuentas, saldos, transferencias |
| Patrimonio | Balance | `/patrimonio/balance` | `/balance` | Activos y pasivos |
| Patrimonio | Capital | `/patrimonio/capital` | `/equity` | Inversiones, ahorros, metas de capital |
| Patrimonio | Fondeo | `/patrimonio/fondeo` | `/prop-firms` | Evaluaciones de cuentas de fondeo |
| Herramientas | Panorama | `/herramientas` | `/panorama` | Señales del mes elegido |
| Herramientas | Etapas | `/herramientas/etapas` | `/etapas` | Etapas financieras |
| Herramientas | Categorías | `/herramientas/categorias` | `/categorias` | Crear, renombrar, quitar categorías |
| Herramientas | Ajustes | `/herramientas/ajustes` | `/ajustes` | Colores y distribución (solo en ese navegador), buscar actualizaciones |
| Herramientas | Guía | `/herramientas/guia` | `/ayuda` | Nombre del hogar, descargar Excel/JSON, Importar, Empezar de cero, respaldo |

Vistas completas: **Mapa financiero** (dentro de Cuentas, con Liquidez diaria), **Límites por semana** (dentro de Límites) y **Próximos completo** (dentro de Próximos).

Fuera de las pestañas: entrada con cuenta (Entrar, Crear cuenta, recuperar contraseña, borrar copias del aparato), **Más** (sincronización, volver a una versión guardada, atajos a Liquidez diaria, fondo de emergencia y tus datos), botón **+** (Gasto rápido), buscador **lupa / Ctrl+K** en las 32 pantallas (#165) y en los datos (#204), el reloj con cuenta regresiva a medianoche, los **Respaldos** con fecha en Guía (#205) y la notificación de ritmo por Web Push y el widget de Scriptable (#185, #187).

## 4. Persistencia, seguridad de datos y pruebas

**Dónde vive cada dato** [Seguro]

| Dónde | Qué guarda | Notas |
|---|---|---|
| Navegador (`localStorage`) | El modelo completo en `panel-financiero-model-v1`, más `.respaldo`, `.cuarentena`, `.sync` (base de la unión), `.supabase` y, desde #205, copias diarias (7 diarias + 8 semanales) | Es la copia de trabajo en GitHub Pages; todo se guarda aquí primero |
| Navegador, solo ese aparato | Colores, menú, acomodo de tableros y tablas, widgets de Hoy (`ui-prefs`, `nav-prefs`, `dashboard-layout`, `hoy-widgets`…) | No se sincroniza: el móvil y la computadora no comparten colores |
| Supabase `panel_state` | Una fila por usuario con el modelo en JSON y un número de versión (`rev`) | Se escribe con `panel_commit` (compara la versión antes de guardar); sube 1,5 s después de cada cambio |
| Supabase `panel_revisions` | Fotos completas del modelo (las escribe un disparador) | 20 más recientes + la última de cada día por 30 días (#168); se vuelve con `panel_restore_revision` |
| Supabase `panel_change_log` | Qué cambió en cada guardado | Solo lectura para el usuario |
| Supabase vistas | `panel_transactions`, `panel_records`, `panel_weekly_activity`, `panel_data_issues`, `panel_excluded_transactions` | `security_invoker`: cada quien ve solo lo suyo |
| Versión local (`npm run dev`) | SQLite en `data/panel.db` y copias en `data/backups/` | Sin cuenta ni sincronización; escucha solo en `127.0.0.1` (#139) |

**Acceso a la nube** [Seguro]

- RLS activo en las 3 tablas; todas las políticas son «solo lo tuyo» (`auth.uid() = user_id`) y no hay política de borrado. `panel_commit` y `panel_restore_revision` corren con los permisos de quien llama.
- `anon` no tiene permisos. Las 8 migraciones del repo hasta el 19 dic coinciden con las aplicadas; la novena (`ritmo_snapshot_push`, 20 dic) no la revisé en Supabase [Probable que esté aplicada, porque unir aplica]. Un CI (`backend`) las aplica a un PostgreSQL desechable y prueba con dos usuarios inventados que uno no ve ni toca lo del otro.
- `validate_model` corre en cada escritura y revisa forma e ids; `check_new_txns` rechaza montos y fechas nuevos inválidos (M9).
- Cada migración que entra a `main` se aplica sola en el proyecto real (ver M16 / TD1).
- Registro de cuentas abierto (A13 / TD5).

**Pruebas** [Seguro]

- `npm test` corre `server/run-verify.js` (80 pruebas en una lista, desde #174); `npm run test:client`: 2 más. Pasan en `10bbfb5`.
- CI `verify` (en cada PR y, desde #206, en cada push a `main`, del que depende publicar Pages): `npm test`, `test:client`, `build:pages`, pruebas de rendimiento y 15 pruebas de navegador (escritorio y móvil 390 px) con Playwright.
- CI `backend`: aplica todas las migraciones a un PostgreSQL desechable y corre las pruebas SQL de `supabase/verify_*.sql` (integridad, concurrencia, retención).
- Huecos: `verify` no es obligatorio para unir (M20), no hay linter. (La escritura directa cruzada en RLS ya se prueba desde el 24 dic, B16.)

## 5. Hallazgos por impacto

Estado: **Arreglado** = unido a `main` · **PR abierto** = arreglo listo, falta unir · **Abierto** = sin arreglo · **Aceptado** = Axcel decidió dejarlo así.

### Alto

| # | Hallazgo | Dónde | Confianza | Estado |
|---|---|---|---|---|
| A1 | La nube guardaba solo 10 versiones y había un solo respaldo local; no había forma de volver a una versión. | Supabase `panel_revisions`, Guía | [Seguro] | **Arreglado** #168, #171 y #205: 20 recientes + la última de cada día por 30 días, y «Volver a una versión guardada» en Más; copias diarias locales y aviso si pasan 7 días sin descargar |
| A2 | «Empezar de cero», «Importar JSON» y «Restaurar respaldo» reemplazan también la nube y los otros aparatos; el aviso dice «este navegador». | Guía | [Seguro] | **Arreglado** #158 |
| A3 | Sin internet o con Supabase pausado, el panel no abre aunque los datos estén en el aparato (sesión de 1 hora vencida). | Entrada, `src/sync/cloud.js` | [Seguro] | **Arreglado** #157 y #207 |
| A4 | La fecha de un movimiento aceptaba cualquier fecha (año 0002, otro mes) y el movimiento se quedaba en su mes. | Mes, Semana, Día, Hoy | [Seguro] | **Arreglado** #155 |
| A5 | A las 12:00 AM el panel se reinicia y borra formularios a medio llenar. | Diseño nuevo | [Seguro] | **Arreglado** #159 |
| A6 | Transferencias creadas en dos aparatos compartían grupo: borrar una borraba las dos. | `transferGroupId`, `src/sync/merge.js` | [Seguro] | **Arreglado** #161 |
| A7 | Importar aceptaba ids repetidos que Supabase rechaza: la sincronización se trababa. | `server/importModel.js` | [Seguro] | **Arreglado** #163 |
| A8 | Un monto en texto se concatenaba en el total del mes («3012» en vez de 42). | `server/finance.js` | [Seguro] | **Arreglado** #163 |
| A9 | Dos menús (clásico y nuevo) agrupaban 6 de 19 pantallas distinto. | Panel completo, Categorías | [Seguro] | **Arreglado** #162 |
| A10 | No había buscador en el diseño nuevo; Ctrl+K solo conocía 19 de 32 pantallas. | Diseño nuevo | [Seguro] | **Arreglado** #165 |
| A11 | Ajustes lejos de su dato: fondo de emergencia solo en Movimientos › Ratios; estrategia de deudas solo en Simulador. | Movimientos, Simulador | [Seguro] | **Arreglado** #167 |
| A12 | Botón + del móvil con contraste 1.4:1 y barra inferior sin diferencia entre activa e inactiva. | `src/simple/simple.css` | [Seguro] | **Arreglado** #170 |
| A13 | El registro de cuentas nuevas en Supabase está abierto: cualquiera con el enlace puede crear una cuenta (cada quien ve solo lo suyo). | Supabase Auth | [Seguro] | **Abierto**: decisión de Axcel; el recordatorio del lunes 21 dic sigue pendiente |
| A14 | El historial público de git conserva la semilla vieja con datos personales; `main` ya usa datos inventados (#121). | `server/seed-data.json` (historial) | [Seguro] | **Aceptado** el 17 dic (no reescribir historial) |

### Medio

| # | Hallazgo | Dónde | Confianza | Estado |
|---|---|---|---|---|
| M1 | El Cierre usa la fecha de hoy: después de medianoche (turno de noche) cae en el día siguiente; no se puede cerrar un día pasado ni borrar un cierre. | Hoy › Cierre | [Seguro] | **Arreglado** #159 |
| M2 | Varios gastos guarda fila por fila: si una falla y vuelves a guardar, se duplican; acepta fechas futuras; tira filas sin monto. | Presupuesto › Varios gastos | [Seguro] | **Arreglado** #160 |
| M3 | Quitar varios con una transferencia daba un error falso y dejaba la selección. | Mes, Semana, Día | [Seguro] | **Arreglado** #155 |
| M4 | Gasto rápido: un toque fuera cierra la hoja y se pierde lo escrito; el aviso de guardado no se ve. | Botón + | [Seguro] | **Arreglado** #160 |
| M5 | Tres formas de anotar con reglas distintas (mes que falta, fechas futuras). | Anotar, + Nuevo, Pagar | [Seguro] | **Arreglado** #160 |
| M6 | Deshacer restauraba toda la foto y se llevaba lo anotado después. | `undoHistory` | [Seguro] | **Arreglado** #164 |
| M7 | Cada formulario tenía su regla de montos (negativos, decimales, sin tope). | Formularios y almacén | [Seguro] | **Arreglado** #166 |
| M8 | Si se pierde la «base» de sincronización (`base: null` cuando el almacenamiento se llena), la unión duplica filas editadas y revive las borradas. | `src/sync/cloud.js:138`, `src/sync/merge.js` | [Seguro] (prueba del 19 dic) | **Arreglado** #244: la base se recupera de `panel_revisions`; si ya no está, pregunta |
| M9 | La nube (`validate_model`) solo revisa forma e ids: acepta montos en texto, fechas imposibles y meses huérfanos. | Migración `panel_backend_foundation` | [Seguro] | **Arreglado en parte**: montos y fechas nuevos se rechazan (`20261224180000`); los meses huérfanos solo se avisan |
| M10 | Cerrar el mismo día en dos aparatos deja dos cierres con la misma fecha. | Cierre, unión | [Seguro] (prueba) | **Arreglado** #173 |
| M11 | Datos reales: 38 de 40 movimientos sin cuenta, 4 filas vacías en dic 2026, no existe noviembre 2026. | Supabase (datos de Axcel) | [Seguro] | **Abierto**: lo revisa Axcel, no es código |
| M12 | Nombres repetidos: «Presupuesto» es flujo, pestaña, vista y página; tres resúmenes. | Navegación | [Seguro] | **Arreglado** #162 («Mi día», «Límites») |
| M13 | Cosas útiles muy hondas en el iPhone (Liquidez diaria, fondo de emergencia). | Más, Cuentas | [Seguro] | **Arreglado** #169 y #167 |
| M14 | El mismo tema en varias pantallas sin una principal (vencimientos, liquidez, estrategia). | Varias | [Probable] | **Arreglado** #167 |
| M15 | Jerarquía visual: muro rojo en Cheque, deuda atrasada escondida en Hoy, avisos encima del contenido, contraste bajo, KPI iguales. | Diseño nuevo | [Seguro] (axe: 248 fallos → 0) | **Arreglado** #170 |
| M16 | Unir a `main` un PR con migración la aplica sola en el Supabase real (integración con GitHub). Pasó con #168. | Supabase + GitHub | [Seguro] | **Abierto** como riesgo de proceso; documentado en #171 |
| M17 | Al salir de la cuenta quedaba una copia completa en el navegador; el servidor local escuchaba en toda la red. | `cloud.js`, `server/index.js` | [Seguro] | **Arreglado** #139 |
| M18 | No hay `ErrorBoundary`: un error de pantalla deja la app en blanco; 4 `catch {}` vacíos tragan errores al guardar. | `Futuro.jsx` (2), `TxnEdit.jsx`, `FinancialMap.jsx` | [Seguro] que existen; [Probable] el efecto | **Abierto** |
| M19 | No hay monitoreo de errores en producción: si algo falla en el iPhone, nadie se entera. | Toda la app | [Seguro] | **Arreglado** #246: tabla `panel_errors`; trae migración |
| M20 | `verify` no es un check obligatorio: GitHub deja unir con el CI corriendo o en rojo (pasó en #152). Desde #206 corre también en `main` y frena la publicación de Pages, pero no frena el merge. | GitHub | [Seguro] | **Abierto** en parte |

### Bajo

| # | Hallazgo | Dónde | Confianza | Estado |
|---|---|---|---|---|
| B1 | Quitar un movimiento, pendiente, línea de presupuesto o meta no pregunta; Deshacer se pierde al recargar o al bajar algo de la nube. | Hoy, Pendientes, Presupuesto, Metas | [Seguro] | **Parcial**: Deshacer ya sobrevive a recargar (24 dic) |
| B2 | Cuando un aparato nuevo tiene datos propios, la sincronización se detiene y la elección solo está en Más. | Más | [Seguro] | **Arreglado**: aviso en todas las pantallas |
| B3 | En Pendientes, sin categorías del tipo el selector sale vacío y sin enlace para crear una. | Presupuesto › Pendientes | [Probable] | **Arreglado** (24 dic): aviso y «Crear categoría →» |
| B4 | Textos viejos que dicen «Plan» («Ve a Plan», «Abrir Plan», «Plan → Pendientes»). | `GastoRapido.jsx:308`, `Rutina.jsx:34,72` | [Seguro] | **Arreglado** (24 dic) |
| B5 | «Tus datos» repartidos en Guía, Más y Ajustes. | Guía | [Seguro] | **Abierto** en parte: #169 puso un atajo «Tus datos» en Más; falta juntarlos en Ajustes (E) |
| B6 | Rutas que no dicen lo que abren (`/detalle`, `/equity`, `/herramientas`…). | Rutas | [Seguro] | **Abierto**: no elegido (H) |
| B7 | Categorías ligadas por nombre; renombrar no alcanza otras secciones. | Categorías | [Seguro] | **Abierto** |
| B8 | La unión puede apuntar inversiones a la cuenta equivocada si chocan ids; `cycleHistory` en conflicto se queda con lo local. | `merge.js` | [Probable] | **Arreglado** #173 |
| B9 | Sumas con decimales flotantes (0.1 + 0.2 > 0.3 da «Te pasaste»). | Cálculos | [Seguro] | **Parcial**: presupuesto y deudas ya suman en centavos; faltan el simulador y sumas sueltas de pantalla |
| B10 | Exportar e importar JSON pierde `cycleHistory`, `version` y ajustes desconocidos. | Importar/Exportar | [Seguro] | **Arreglado** #173 |
| B11 | Protección contra contraseñas filtradas apagada en Supabase. | Supabase Auth | [Seguro] | **Aceptado**: solo existe en plan Pro |
| B12 | CSV sin protección contra fórmulas; sin CSP ni cabeceras de seguridad. | `src/csv.js`, Vercel, Pages | [Seguro] | **Arreglado** #139 y #142 |
| B13 | Montos con un decimal («$21,235.5»). | Pasivos, Patrimonio | [Seguro] | **Arreglado** #170 |
| B14 | La línea `test` de `package.json` encadenaba 71 comandos con `&&` y cada PR chocaba ahí. | `package.json` | [Seguro] | **Arreglado** #174 (`server/run-verify.js`) |
| B15 | La tasa de ahorro, la tasa de deuda y la tendencia y proyección del año no tienen ninguna prueba. | `server/finance.js` (anual) | [Seguro] | **Arreglado**: `verify-proyeccion-anual.js`; promedios, tendencia y estimación usan solo meses cerrados |
| B16 | Pruebas de RLS: nadie prueba un insert o update directo a `panel_state` con el usuario de otro; `verify_state_integrity.sql` y `verify_transaction_fields.sql` no corren en CI. Las reglas en sí están bien. | `supabase/` | [Seguro] | **Arreglado** (24 dic): escritura directa cruzada probada; las 2 pruebas y `verify_ritmo.sql` corren en `backend` |
| B17 | El acomodo de pantallas, el menú y los widgets de Hoy se guardan solo en cada aparato: el teléfono y la computadora se ven distinto. | `localStorage` | [Seguro] | **Abierto** (puede ser a propósito) |
| B18 | Faltan documentos base: hay README, CLAUDE.md y AGENTS.md (#208); no hay PRD, ARCHITECTURE, DATABASE, TESTING, SECURITY ni CHANGELOG propios. | Repo | [Seguro] | **Arreglado en parte** (25 dic): ARCHITECTURE, DATABASE, TESTING, SECURITY y CHANGELOG; faltan PRD, DESIGN_SYSTEM y ROADMAP |

## 6. Cómo se hizo

- Leí el código de `main` y corrí `npm test` y `npm run test:client` en `eb563c3` (19 dic): todo en verde. Los estados de la tabla los revisé otra vez en `10bbfb5` (21 dic) leyendo el código y los PRs unidos. [Seguro]
- Supabase: solo consultas de lectura en el proyecto `panel-financiero`; no se cambió nada. Las pruebas de riesgo se hicieron con datos inventados en memoria.
- Fuentes (Claude Docs de esta auditoría): User flow, Integridad de datos, Arquitectura de información, Jerarquía visual, Nivel de madurez, y Líneas, persistencia, RLS y tests; más la auditoría de seguridad del 17 dic.
- El inventario de pestañas sale de `src/lienzos.js` (fuente única de la navegación). La revisión de inventario aparte no terminó, así que la columna «Qué se hace» resume el User flow y el código. [Probable]
- No se abrió el panel en un iPhone real ni se ensayó una restauración con datos reales.
