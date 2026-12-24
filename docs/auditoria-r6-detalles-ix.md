# R6 Detalles IX — calidad y estabilidad
## Autoría
- Skydive: trabajo de base conservado en su rama original.
- ChatGPT: auditoría independiente y correcciones incrementales sobre R6, sin reemplazar el diseño aprobado.

## Correcciones
- Protección de borradores, historial, navegación y precisión de importes; referencias de cuentas, categorías, planes y retos comprobadas al escribir.
- Dos reproducciones de pérdida de datos por sincronización (cuota de metadatos y carrera entre pestañas) protegidas con detección de divergencia, guard de snapshot y reintento. Un guard preescritura no constituye un mutex atómico universal entre procesos. Conciliación preserva exclusiones remapeadas al fusionar IDs sin dar por válida evidencia realmente alterada.
- Validación de calendario, tipos monetarios, importación y límites, con compatibilidad histórica controlada; rechazos sin mutaciones parciales.
- PWA: cachés actuales y previas de activos estáticos del mismo origen, recarga sin conexión, gasto local y actualización verificadas. No se sirve API/consulta de versión desde caché.
- Revisión de coincidencias agrupada y paginada (24 pares visibles, 130,816 candidatos en fixture de 512 movimientos). No elimina duplicados automáticamente. Se conservan funciones y conteos.
- Layout móvil, Retina, accesibilidad al ampliar texto al 200%, foco de formularios y preferencia de movimiento reducido; no se reemplaza el diseño.

## Calidad en candidato base R6
- 123/123 suites de lógica/API; 65/65 suites de navegador, incluyendo tres pruebas corregidas para el gesto real de arrastre y confirmaciones de borradores.
- Volumen de 14,400 movimientos, saldos exactos, exportación/restauración, PWA y nube simulada.
- 72 navegaciones con zoom/vidrio y 16 flujos de teclado.
- Todos los datos de prueba son sintéticos. Móviles emulados en Chromium, no una certificación física Safari/iOS.

Cualquier integración sobre una rama que haya evolucionado requiere repetir las pruebas y conservar los cambios concurrentes.

## Integración con main
La integración preserva también los cambios posteriores de main (cierres mensuales de patrimonio, patrimonio de hoy/proyectado, detalle por categoría, pagos anticipados, validación de nube y nuevas migraciones del repositorio). Se resolvieron conflictos de cálculo, presentación y sincronización conservando ambos contratos. Las asignaciones de pendientes verifican el posible doble conteo antes de cambiar la categoría; un hogar que solo tiene histórico patrimonial válido no se trata como vacío.
