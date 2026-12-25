# Simulador: escenarios lado a lado

Pedido de Axcel (25 dic 2026): un simulador más avanzado, con varios escenarios
e interactivo. La primera versión comparaba solo pagos extra. Axcel aprobó
después este diseño: empezar por la pregunta y ver moverse la respuesta.

## Qué ve Axcel

El panel «Escenarios lado a lado» abre el Simulador. Todo lo que ya había sigue
debajo.

- **¿Qué quieres probar?** Pagar más, comprar algo, dejar de cobrar, un gasto
  que sube o baja, o dinero que entra. Se combinan, hasta 6 cambios.
- Cada monto se mueve con el dedo o se escribe. La fecha llega a 12 meses.
- **Una frase con la respuesta**: aguanta los próximos 12 meses, o el día en que
  te deja corto y cuánto te faltaría en el peor día.
- **La salida**: si te deja corto, botones con lo que sí aguanta (comprar desde
  tal día, gastar hasta tanto, tantas semanas). Un toque lo aplica al escenario.
- **Las columnas**: tu plan de hoy siempre primero, y hasta dos escenarios (A y
  B). En el teléfono tu plan se queda fijo y se desliza entre A y B. Con la letra
  muy grande van una debajo de otra.
- **Tocar el día que falta** abre «¿De dónde sale?»: saldo, cheques, pagos con
  fecha, gastos y lo que pruebas, al centavo.
- **La línea**: el saldo más bajo de cada semana y lo que proteges en Cheque.
- «Llevar el pago extra al plan» llena el escenario de arriba del Simulador. El
  plan real cambia solo con «Aplicar cambios al plan», como siempre.

## Reglas

- **Ninguna fórmula nueva.** La deuda sale del mismo `simulate` del Simulador y
  el efectivo de la misma proyección de Cheque (`planPaycheck`). Cheque acepta
  tres datos que solo existen si quien llama los pasa, y sin ellos no cambia:
  `extraOutflows` (salidas con fecha), `extraInflows` (entradas con fecha) y
  `sinCobro` (días en que un cheque no llega).
- **Tu plan incluye su pago extra.** La primera columna descuenta el día 1 de
  cada mes el pago extra guardado en tu plan. Cheque no lo descuenta, así que
  aquí puede salir un saldo más bajo que allá.
- **Prudente con el efectivo.** Lo que entra un día no tapa lo que vence ese
  mismo día, el último mes de deuda se reserva el extra entero, y los mínimos de
  una deuda ya pagada se siguen reservando, como hace Cheque.
- **Las salidas se comprueban.** Cada una se prueba con la proyección completa y
  cambia una sola cosa. Si tu plan de hoy ya se queda corto, lo dice y no propone
  mover la compra: eso no lo arregla.
- **Sin datos no hay día.** Si falta algo en Cheque, dice qué y enlaza allá.
- **Se guarda en el aparato** (`panel-financiero-simulador-escenarios-v2`), nunca
  en tus datos ni en Supabase. Sin migración. Los pagos extra guardados con la
  primera versión se conservan. Si no se puede guardar, se avisa.

## Pruebas

- `node server/verify-simulador-escenarios.js`: tu plan contra el Simulador y
  Cheque, el efecto exacto de cada cambio, las salidas y un paso más allá de
  ellas, datos raros, y 300 hogares al azar donde el día que falta cuadra al
  centavo.
- `server/verify-simulador-escenarios-browser.mjs`: los cuatro diseños a 1280,
  390 y 320 px y con la letra al 200 %.
