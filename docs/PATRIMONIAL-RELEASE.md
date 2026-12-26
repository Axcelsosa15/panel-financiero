# P. Finance: Patrimonial (opcional) y V3 compacta (opcional)

## Propósito
El panel debe ayudarte a decidir qué hacer con el siguiente cheque, cubrir obligaciones reales y reconstruir patrimonio. El diseño patrimonial prioriza cifras, densidad y lectura rápida; V3 compacta conserva el flujo diario. Los objetivos y decisiones pendientes se documentan en PATRIMONIAL-PDR.md. El diseño Actual sigue disponible, sin migrar tus datos ni exigir un nuevo aprendizaje.

## Reglas de producto
- Una unidad de trabajo operativa: la semana y el próximo cobro. En Patrimonial, el margen y la falta para cubrir el plan se muestran antes de los campos; el orden guardado por el usuario se respeta. Las vistas mensuales/anuales conservan su detalle contable.
- Separar efectivo disponible, obligaciones, deuda, patrimonio, metas y previsiones. Nunca tratar las tarjetas como efectivo ni una proyección como pago registrado.
- Una sola entrada de elección de diseño en Ajustes; 19 destinos del panel completo siguen accesibles. Los cinco recorridos orientan sin duplicar módulos.
- Los diseños, columnas, paneles, vistas guardadas y orden del menú son preferencias locales independientes. En Acreedores, las acciones permanecen a la vista en escritorio aunque la tabla tenga desplazamiento horizontal. No se sincronizan como datos financieros.
- Ante una cifra desconocida, mostrar «—» o provisional, no inventar cero. El plazo de liquidación del Simulador y sus resúmenes es estimado y se rotula provisional si faltan saldos/APR/mínimos; una deuda con saldo cero no se confunde con saldo ausente. Las futuras salidas registradas se reservan una sola vez por fecha real o vencimiento anterior. Los pagos del día de cobro quedan reservados antes del ingreso. Si dos dispositivos confirman el mismo previsto, ambos registros se conservan para conciliación explícita y el margen queda provisional.
- La edición de cuotas conserva los centavos, abonos ya registrados, el vencimiento contractual y los demás meses. Los conflictos entre dispositivos muestran propuestas y requieren una resolución expresa. Calendario Patrimonial: arrastrar previstos o saldo de cuota con revisión explícita, y alternativa de fecha para teclado/táctil; no mueve movimientos confirmados.
- Descargar Excel y JSON debe producir archivos utilizables con los datos del hogar en navegador y servidor, incluso sin red en la PWA instalable. Importar o borrar todo exige confirmación y respaldo previo verificable. Un fallo del respaldo nunca debe reemplazar los datos. Los formatos previos válidos siguen siendo compatibles.
- Acciones pendientes no se deben perder por una actualización, cambio de día o navegación rápida. Un foco de encabezado programado no debe sacar el foco de una celda que el usuario ya está editando. Si un guardado de celda falla, el valor sin confirmar queda marcado para reintentar o descartar con Escape; los totales siguen usando el último dato confirmado. No se debe repetir una transacción al reintentar un fallo parcial. Un deshacer de otra pestaña se invalida si hubo cambios posteriores; los totales se refrescan sin sobreescribir borradores.

## Metas para aprobar la integración
| Área | Aceptación |
|---|---|
| Cobertura | Los 19 destinos completos y 33 rutas diarias siguen navegables, también con teclado y enlaces profundos. |
| Paridad | Actual permanece disponible; cambiar de diseño no escribe registros, cuentas, deudas ni preferencias de la otra vista. |
| Cheque | Los cálculos al centavo coinciden con los escenarios de referencia y reservan las obligaciones sin descontar dos veces. |
| Datos | Cancelaciones, restauración e importaciones rechazadas conservan el hogar; ningún envío repetido crea un segundo pago. |
| Responsive | No hay desplazamiento horizontal del documento a 320, 390, 768, 1024 y 1440 px en los fixtures probados. Las tablas pueden desplazarse dentro de su contenedor. |
| Accesibilidad | Los diálogos gestionan el foco, Escape y cierre; búsqueda anuncia opción activa y muestra resultados sin alterar el modelo. Se comprueban nombres de controles, referencias ARIA y paneles ocultos/inertes en el árbol de accesibilidad de Chromium. No equivale a certificación WCAG. |
| Rendimiento | Mantener los techos existentes de verify-perf-browser y de su variante Patrimonial a 360 movimientos. No subir el límite para ocultar regresiones; el estrés adicional de 8× CPU es un diagnóstico separado y se documenta si también falla en Actual. |
| Nube | Pruebas de dos/tres dispositivos simulados, transferencia segura de revisiones y aislamiento. Validar RLS/migraciones con el CI desechable; nunca ejecutar migraciones en producción desde estas pruebas. |

## Trabajo y despliegue (solo tras aprobación del propietario)
1. Confirmar main y las cabezas de PRs al momento de la integración. No duplicar un cambio que ya se haya fusionado.
2. Aplicar el diff del candidato sobre una rama de revisión. Verificar git apply --check o resolver explícitamente solapamientos.
3. npm test y flujo de verificación original completos. Con build local Pages (VITE_SUPABASE_URL="" VITE_SUPABASE_ANON_KEY="" npm run build:pages) lanzar VITE_BASE=/panel-financiero/ npx vite preview --host 127.0.0.1 --port 4173.
4. Ejecutar bash .github/scripts/patrimonial-release.sh antes de publicar. Solo si se necesita validación de escala: QA_HEAVY=1 bash .github/scripts/patrimonial-release.sh (incluye pruebas generadas y la matriz responsive). La prueba de cuota llena de navegador y la de dos pestañas usan únicamente datos sintéticos. La variante pesada incluye años de CRUD semanal con oráculo de centavos, paridad HTTP/SQLite, tres dispositivos con colisiones, amortización generada, ciclo de vida de 156 semanas y la matriz de paletas.
5. Variante HTTP/SQLite: con la preview Pages normal aún en 4173, ejecutar `QA_SERVER_MODE=1 bash .github/scripts/patrimonial-release.sh`. El paso server usa `verify-server-mode-release.sh`: copia aislada del código candidato actual (incluye archivos nuevos, no datos, credenciales ni dist local), ejecuta `npm run test:save-order` en una preview temporal 4175, construye en modo servidor con base `/` y arranca las dos pruebas HTTP/SQLite con bases temporales propias. El proceso limpia la copia y no reemplaza la build Pages del usuario. Se puede ejecutar solo ese bloque con `bash .github/scripts/verify-server-mode-release.sh`. La exportación local y PWA de Excel se verifican desde Pages con verify-xlsx-browser.mjs.
6. Revisar la demo sintética y la lista de funciones. Mantener el layout Actual como valor inicial de las preferencias existentes; no imponer Patrimonial.
7. No fusionar/deploy hasta el visto bueno del propietario y los checks verdes del commit exacto. Tras integrar, verificar flujo funcional con una cuenta de prueba separada, no con finanzas reales. Si hay regresión, revertir el código de presentación sin restaurar ni borrar datos del hogar.

## Actualización real y rollback en entorno local
Prepara dos builds Pages en directorios separados (main anterior y candidato), con el mismo VITE_BASE. El script del paso 4 las ejecuta todas con QA_UPGRADE=1:
```sh
QA_UPGRADE=1 QA_OLD_DIST=/ruta/local/al/main/dist QA_NEW_DIST=/ruta/local/al/candidato/dist bash .github/scripts/patrimonial-release.sh
```
Eso corre verify-real-upgrade-browser y verify-auto-update-real-browser (con UPDATE_BUILD_A/B tomados de las mismas rutas). La compatibilidad de archivos del main anterior también puede comprobarse añadiendo QA_OLD_ROOT=/ruta/local/al/main QA_LEGACY_SEEDS=64, que suma verify-old-main-backup-browserless.

El harness sirve ambos builds en localhost, cambia la versión publicada dentro de la prueba y usa exclusivamente un hogar sintético. Comprueba actualización, vuelta al código anterior, re-actualización, caché offline, pestaña anterior y preferencias. No despliega ni toca ningún hogar real.

Los resultados del laboratorio son evidencia local, no una aprobación automática para producción.
