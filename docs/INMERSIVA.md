# P. Finance · Patrimonial inmersivo
## Entrada y alcance
En Ajustes → Experiencia de uso, elige Patrimonial para el Panel completo. Su entrada Hoy y marca abren el nuevo cockpit; el modo diario conserva su propio selector Actual / V3. Ninguna preferencia altera el hogar. El usuario puede volver a Actual en cualquier momento. Las rutas anteriores, incluidos los enlaces con mes/día/ancla, siguen existiendo.

## Fuente de verdad
- El margen del cockpit se lee de paycheckDefaults, savedScenario y planPaycheck, exactamente el motor de Cheque; es una estimación, no un depósito recibido. No muestra cero verificado cuando faltan datos.
- Patrimonio, deuda y capital usan patrimonialSummary y las cifras existentes de finance.js. El estado parcial es visible. No se crea un vínculo tarjeta-acreedor ficticio ni se duplican saldos.
- Las 15 rutas nativas del modo diario se exponen también en el shell Patrimonial mediante alias internos /inmersiva (la entrada Hoy es un cockpit nuevo). Los 18 lienzos envueltos se traducen a sus páginas clásicas, conservando subrutas/anclas. La variante diaria mantiene sus versiones de Mes/Semana/Día y otras pantallas.
- Operaciones de GastoRapido, Organizar, Hoy/Cierre, Patrones, Retos, PagosFijos y Futuro se reutilizan sin otro modelo, API, pipeline de persistencia ni reglas nuevas de cálculo.
- Simular compra reutiliza Purchase/weekly; no se escribe en el modelo. Compara saldo en efectivo proyectado. La simulación exacta de una nueva obligación a crédito y la conciliación canónica tarjeta-acreedor requerirían un contrato de modelo adicional; no se simulan como si estuvieran implementadas.
- Las ideas, apartados y retos no registran pagos. El motor existente de espera usa el tiempo real del dispositivo, no el reloj ficticio de la demo.
- La barra móvil tiene Hoy, Cheques, Movimientos, Deudas y Más, que reutiliza el drawer existente. Las rutas, paleta y ajustes de presentación de Actual siguen independientes.

## Criterios y verificación
- Todos los IDs del registro de lienzos siguen resolviendo. Las rutas propias del nuevo shell no fuerzan una preferencia guardada; cuando se abre un alias desde Actual se ofrece el destino original y Ajustes.
- Verifica 33 rutas del registro, 19 destinos clásicos del menú, el alias de compra y las 15 rutas nativas. Los recorridos de navegador usan datos sintéticos y red local únicamente.
- Verifica captura y clasificación sin duplicar IDs, cierre y reto sin movimientos adicionales, idea sin fecha, búsqueda a registro exacto, cálculo con el mismo motor de Cheque, simulación sin escritura, acceso al mismo estado desde V3 y Patrimonial, cambio de diseño conservando modelo y preferencias.
- Usa npm test, build:pages y los scripts .github/scripts/browser-verify.sh y .github/scripts/patrimonial-release.sh. No ejecutar migraciones ni restauraciones sobre cuentas reales.
- Las pruebas de Safari nativo y CI del commit exacto son condiciones de lanzamiento aparte. No publicar hasta que el propietario apruebe y ambos checks relevantes estén verdes.
