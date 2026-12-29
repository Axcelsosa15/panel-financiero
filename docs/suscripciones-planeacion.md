# Suscripciones → previstos → cheque

El contrato y sus ciclos son previsiones, nunca una segunda contabilidad. Un usuario puede revisar un ciclo conocido, elegir fijo/variable y crear **una partida prevista ordinaria** bajo su identidad estable derivada criptográficamente del contrato y ciclo; su importe se integra en el sistema de planes existente. No se crea un movimiento, pago, reserva o transferencia bancaria. No se incluyen en los totales las previsiones que no se hayan confirmado.

* La previsualización se vuelve a calcular en el runtime antes de guardar. El precio, fecha, cuenta o evidencia de posible cobertura que cambió invalidan el borrador. Los reintentos exactos y dos dispositivos conservan una sola identidad.
* Una coincidencia posible con previsto, movimiento registrado, recurrente o borrador bloquea crear otro; presupuesto por categoría se muestra como contexto (un límite, no un pago). No hay inferencia automática por nombre o monto. La asociación de un previsto preexistente con otra identidad exige una futura referencia explícita que no reescriba el ID: por ahora el usuario revisa la partida existente.
* La vista del ciclo reconoce un previsto generado con esa identidad. Un cambio posterior de importe, fecha, concepto, cuenta o una identidad ambigua exige revisión en vez de recrear. Si ya existe un previsto de un ciclo que se pausa/cancela, se revisa en Próximos; nunca se retira automáticamente.
* El pago total solo se muestra confirmado cuando el vínculo existente señala un movimiento de gasto observado, único, exacto, no excluido ni transferencia, con identidad persistente y fecha <= hoy. Los abonos reutilizan la proyección de pagos parciales; fecha/importes/evidencia editados se marcan por confirmar. 
* Una cuenta vinculada requiere su identidad de creación inequívoca; una cuenta no confirmada bloquea generar el previsto. Las pruebas nunca usan datos reales.
* Endpoints/ClientStore solo añaden una fila al conjunto de previstos. HTTP inserta una fila, sin reescribir el resto. La generación de hogar protege frente a cambio de cuenta mientras la vista está abierta o se calcula el identificador.

El botón de integración queda en la misma rama de edición gated hasta la autorización explícita de #702, la CI, la revisión de esta cadena y una validación de publicación.
