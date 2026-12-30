# P. Finance — Comparación de escenarios estratégicos

Entrega dependiente del motor inicial de recuperación #691. La misma fuente de datos (`buildCashForecast`) conserva saldos, pagos, transferencias, reservas y fechas contractuales. El comparador no toca almacenamiento ni interfaz, y nunca aplica automáticamente decisiones.

## Sensibilidad: cobro con retraso

`buildCashForecast(state, { days, nextPaydayDelayDays })` permite una simulación explícita de 0 a 6 días para **el próximo depósito pendiente**, fuera del modo exacto de Cheque. Si llega el viernes normalmente y se retrasa dos días, se mueve al domingo dentro del escenario. Los vencimientos y el gasto semanal siguen en sus fechas originales. Los cobros posteriores conservan su horario. Si el depósito cae fuera del horizonte, no se acredita todavía. Una fecha posterior no puede subsanar un déficit anterior.

La opción requiere un depósito pendiente positivo, entero en días, sin colisión con el siguiente ciclo semanal. Si es inválida, devuelve un pronóstico inválido con recuperación indisponible, no una falsa solución. Sin opción explícita, el comportamiento y filas anteriores se conservan. `timingScenario` distingue fecha programada, fecha modelada, retraso y naturaleza hipotética. No supone que un empleador realmente vaya a pagar en esa nueva fecha.

## Comparación de alternativas explícitas

`compareRecoveryScenarios(state, { days, variants })` toma una sola fotografía computada del hogar. Horizonte entero 1–90 días; entre 1 y 12 alternativas con identificadores únicos. Cada variante puede declarar `weekly`, `nextNet`, `nextPaydayDelayDays`, `maxWeeklyCut` y `maxExtraPerPaycheck`. No se permite sustituir el saldo real, quitar obligaciones ni bajar el colchón de seguridad para fabricar una solución. Los importes se validan al centavo; vacío, negativo y más de dos decimales no se convierten en cero.

La respuesta incluye:
- Base canónica, supuestos explícitos, ingreso pendiente y gasto semanal de cada escenario.
- Diagnóstico antes de alivio y resultado de las alternativas acotadas, fechas de déficit, capital adicional necesario, y diferencias exactas respecto a la base.
- Indicador de confianza provisional cuando la fuente no está confirmada. Una alternativa inválida queda visible como indisponible; no se omite para dar una falsa clasificación.
- Capital adicional modelado mínimo como criterio explícito (no una recomendación universal). Conserva todos los empates, incluida la base; no clasifica si algún escenario/dato no es confiable.

El resultado puede ser usado por Cheque, Deudas, Metas y Presupuesto sin implementar nuevos cálculos separados. Exponerlo después mediante los componentes existentes requiere validar la información que necesita cada pantalla, no otra tabla ni otro registro de datos. Una sugerencia sólo puede convertirse en borrador revisable y con identidad verificable, no movimiento automático.

## Pruebas y límites

Pruebas focalizadas cubren retraso real de un cheque, gasto semanal que no se mueve, fin de año y año bisiesto, horizonte recortado, entradas inválidas, Cheque exacto, balances desconocidos, comparación y empates, 300 escenarios deterministas de conservación en centavos. No se fomenta asumir ingresos nuevos sin declaración, no se autoriza financiación ni se garantiza solvencia. No hay migración ni operación de datos reales. Requiere integrar primero #691 y superar CI/revisión exactas antes de publicar.
