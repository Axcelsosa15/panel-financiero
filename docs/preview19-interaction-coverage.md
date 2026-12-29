# Vista previa · inventario de interacción (puntos 2, 9 y 14)
Base: `6bd1621bd3b06dc58fdfad39c4ca18f4c7c6f2a7`, 29 dic. 2026.
Alcance local, sin cambios financieros, publicaciones, servicios externos ni merges.
Las tarjetas de resumen y acción se distinguen de contenedores de formularios, tablas, estados y paneles de edición: convertirlos en un único botón produciría acciones dobles, impediría arrastrar y rompería controles internos.

## Barras horizontales
| Superficie encontrada | Tipo | Tratamiento |
|---|---|---|
| `SimpleApp.jsx`: Hoy, Presupuesto, Deudas, Patrimonio, Metas, Herramientas | Navegación por pestañas de una sección | **Orden libre**, por perfil y sección, en Actual y V3. Misma ruta activa, indicador animado existente con reflejo secundario, desplazamiento horizontal sin navegación accidental. |
| `master/Immersive.jsx`: Vistas del flujo (Panel completo, Patrimonial) | Navegación equivalente contextual | **Orden libre**, con sección independiente `full/<flujo>`, mismos controles; ninguna pestaña fija, incluso Hoy o Simular compra. |
| `s-flows-top`, barra inferior, dock patrimonial, logo/menú lateral | Navegación principal global | Mantienen el indicador existente y su jerarquía; no son las pestañas horizontales internas pedidas. |
| `MesPlan`, `SemanaDia`, `Mes`, `Semana`, `Presupuesto` | Selector cronológico Mes/Semana/Día | No se altera el orden temporal ni su relación con el mes; preserva sus rutas. No es una lista de pestañas de módulos. |
| `Cheque`, `Hoy`, `Organizar`, `PresupuestoCompleto`, `FinancialMap`, `CentroAvisos`, `Retos`, `MasterPickers`, `Relieve`, `VidrioAjuste`, `BatchMethod` | Filtros / selector de período / preferencias / tipo de edición | Conservan selección y semántica de botón. No se reordena una opción de cálculo ni un filtro cronológico. |
| `Master.WorkflowBar` | Secuencia de trabajo | Sus pasos expresan un orden del proceso, no pestañas libres. |

El editor mantiene borrador y selección separados: asa de arrastre, flechas táctiles/teclado ≥44px, Listo, Cancelar y Restablecer; rechaza sobrescrituras si cambia la misma preferencia en otra ventana. Persiste solo en el dispositivo, usando la identidad ya verificada del usuario/proyecto o del hogar local con marcador de reemplazo. Un perfil no recibe el orden del otro. Las preferencias antiguas de apariencia se conservan. Pestañas nuevas se agregan al orden guardado, retiradas se omiten. Sin sincronizar preferencias de presentación con dinero.

## Tarjetas de resumen y acción
| Área / componente | Cobertura en esta propuesta |
|---|---|
| Hoy · acciones Anotar gasto, Registrar ingreso, Ver deudas (`Hoy.jsx`, botones/links originales) | Ya son acciones completas, nativas; no se añade otro clic ni zona superpuesta. |
| Hoy · margen Cheque (`PaycheckPeek`) | Fondo pulsable, detalle dentro de la tarjeta; ojo de privacidad independiente. Estado sin escenario: acción de completar Cheque sobre toda la tarjeta, con link nativo intacto. |
| Hoy · catálogo opcional (`CatalogoCard`: liquidez, deuda, colchón, vencimientos, metas, hábitos, vistas de movimientos) | Fondo pulsable, botón de detalle nativo, lista contextual existente o explicación si faltan datos; gráfico, cifras y enlace principal preservados. |
| Hoy · Para gastar, ritmo mensual, Movimientos, Lo próximo, Cierre, Topes, avisos | Tienen trazas, enlaces, formularios y/o acciones contextuales existentes. no se instala un clic general. Conversión completa de todas las superficies todavía pendiente; Cierre/avisos pertenecen a sus propios puntos. |
| Presupuesto diario · `Organizar.Stats`: margen, límites y gasto | 3 tarjetas desplegables reutilizan traza mensual exacta, conservan acceso a Cheque y rutas de reparación. |
| Presupuesto completo · `pages/Presupuesto` | 5 indicadores desplegables: ingreso planeado, gasto planeado, margen, vista, peor desvío. Conserva trazas completas, filtros, cálculos y enlaces internos. |
| Cheque diario · `simple/Cheque` | Resumen desplegable con vencimientos del mismo plan; estado incompleto abre el formulario ya existente (sin guardar). Comparador, proyección, editor y formularios conservan acciones independientes. |
| Cheque completo · módulos `Weekly`, `FinancialHealth`, `DebtComparison` | Formularios interactivos ya existentes; conversión de tarjetas estáticas adicionales pendiente de revisar individualmente. |
| Deudas · `DeudasEncabezado`, `Pasivos`, páginas completas de Deudas/Simulador | Estrategias y detalle de acreedor ya tienen selección/edición; punto 7/8 cambia sus propias tarjetas. Inventario de KPIs sin desglose inline y adaptación adicional pendientes. |
| Metas · Próximos `Futuro` | 3 tarjetas de falta apartar, previsto, ya apartado desplegables. Se usan las mismas partidas pendientes (incluye sin fecha únicamente para lo apartado). |
| Metas · ResumenMetas, Etapas, Capital, Anual, Retos | Sus tarjetas de objetivos y retos se abordan en puntos 12/16. Otros indicadores y tarjetas resumen de estos módulos requieren asignar desglose antes de convertir. |
| Patrimonio · Cuentas `PatrimonioEncabezado` | 5 indicadores desplegables. Misma traza exacta, advertencias de certeza, detalle de Fondeo separado y enlace original independiente (incluido diálogo de traza). |
| Patrimonio · Balance `pages/Balance` | 6 métricas principales y 3 adicionales desplegables (última cuando hay cuentas de inversión). Usa las mismas trazas y subtotales, evidencia provisional y vínculos de origen. |
| Patrimonio · Flujo | Punto 4 incorpora interacciones de selección y categoría. |
| Patrimonio · Panorama `pages/Resumen` | 4 métricas desplegables con el mismo registro de flujo, traza de presupuesto y fuentes de simulador/colchón; conserva atributos e iconos del punto 10. |
| Patrimonio · Mapa bancario, Cuentas, Capital, Fondeo, Mapa financiero | Listas/filas de cuentas, alias, CRUD y componentes de exploración ya tienen controles; sus restantes tarjetas estáticas no convertidas aquí. |
| Herramientas / Ajustes / Guía / Reglas / Rutina / Más / Login / Sync | Principalmente formularios, controles sensibles, grupos de enlaces o instrucciones. No son todos tarjetas de acción única. Cualquier tarjeta real de acción sin control de fondo se revisará explícitamente, sin hacer pulsables formularios enteros. |
| Panel completo Patrimonial inmersivo `Immersive.jsx` | Las métricas `im-metric`, decisiones `im-decision` y acciones que ya son links/botones mantienen su semántica. Los contenedores `im-card` con múltiples acciones no se convierten globalmente. |
| Paneles movibles `PanelWorkspace`, tablas y páginas históricas de Mes/Semana/Día/Detalle | No se cambia arrastre de módulos ni acciones anidadas; tarjetas KPI estáticas pendientes de evaluar en cada página. |

El patrón `PressableSurface` se activa tarjeta a tarjeta y requiere una acción explícita ya expuesta por un botón/enlace; `ExpandableCard` ofrece control nativo con aria-expanded y aria-controls. El fondo no intercepta botones, vínculos, campos, selectores, texto seleccionado, gestos de scroll, portales ni pulsación larga. El reflejo se actualiza solo con movimiento real de puntero y se desactiva la transformación al reducir movimiento. No se crean botones anidados, listeners globales ni escritura financiera.

**Estado honesto:** puntos 9 y 14 cubren las barras de navegación por pestañas equivalentes que existen en ambos diseños; no se prometió reordenar cronología o filtros de cálculo. Punto 2 tiene cobertura funcional en las superficies de resumen/acción enumeradas, pero no se declara que todas las tarjetas históricas de toda la aplicación estén adaptadas. Cada una debe tener una finalidad y prueba específicas.

Complemento integrado: se añadieron 6 métricas de Simulador, 4 de estrategia de Acreedores, 6 de Capital y 4 de Fondeo con detalles en la misma tarjeta. Cada renglón usa la proyección o el registro existente; los pagos futuros y los valores ausentes se identifican como pendientes, no como dinero recibido. Los contenedores de edición de múltiples controles y otras tarjetas históricas aún deben evaluarse individualmente.
