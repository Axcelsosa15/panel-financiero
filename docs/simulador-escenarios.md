# Simulador: escenarios lado a lado

Pedido de Axcel (25 dic 2026): un simulador más avanzado, con varios escenarios
e interactivo. Aprobó «hasta 3 escenarios guardados lado a lado, que junten
deuda y efectivo y digan el día en que te faltaría dinero».

## Qué ve Axcel

Un panel nuevo en el Simulador, «Escenarios lado a lado», debajo de «¿Y si pagas
más?». No se quita nada de lo que ya había.

- Empieza con dos tarjetas: **Tu plan de hoy** y **Con $100 más**.
- Cada tarjeta tiene nombre, extra al mes y estrategia (Avalancha o Bola de
  nieve), y dice:
  - cuándo terminas las deudas y en cuántos meses,
  - el interés total,
  - cuánto pagas a deudas al mes,
  - cuántos meses antes (o después) que tu plan, y cuánto interés ahorras,
  - **tu efectivo**: el primer día del próximo año en que tu cuenta bajaría de
    lo protegido en Cheque, o «Aguanta los próximos 12 meses»,
  - el punto más bajo de tu cuenta en 90 días.
- La tarjeta que termina antes sin dejarte corto lleva la marca «Termina antes
  sin quedarte corto».
- «Agregar escenario» hasta 3. «Quitar» para borrar uno.
- «Probar en el plan» llena el escenario de arriba del Simulador. El plan real
  cambia solo con «Aplicar cambios al plan», como siempre.

## Reglas

- **Ninguna fórmula nueva.** La deuda sale del mismo `simulate` del Simulador,
  con el mismo inicio (el mes que viene). El efectivo sale de la misma
  proyección de Cheque (`planPaycheck`), con el extra del escenario como una
  salida el día 1 de cada mes mientras quede deuda (`input.extraOutflows`, que
  solo existe si quien llama la pasa).
- **Prudente con el efectivo.** El último mes de deuda se reserva el extra
  entero, y los mínimos de una deuda ya pagada se siguen reservando, como hace
  Cheque hoy. El día que falta puede salir antes de lo real, nunca después.
- **Sin datos no hay día.** Si Cheque no tiene saldo, cheque neto, gastos por
  semana o gastos hasta cobrar, la tarjeta dice qué falta y enlaza a Cheque.
- **Se guarda en el aparato.** Los escenarios viven en `localStorage`
  (`panel-financiero-simulador-escenarios-v1`), nunca en tus datos ni en
  Supabase. Sin migración. Basura guardada vuelve a los iniciales; si no se
  puede guardar, se avisa y siguen mientras la pantalla esté abierta.
- **Nunca se cae.** Un extra mal escrito avisa en su tarjeta y desactiva
  «Probar»; si un escenario no se puede calcular, lo dice y las demás siguen.

## Pruebas

- `node server/verify-simulador-escenarios.js`: mismo motor que el Simulador,
  efectivo igual a Cheque con el extra y sin extra, más extra nunca termina
  después ni atrasa el día que falta, el extra se detiene al acabar la deuda,
  sin datos no hay día, datos raros guardados, y que probar no toca nada.
- `server/verify-simulador-escenarios-browser.mjs`: panel completo a 1280 y V3 a
  320: tarjetas iniciales con los meses del motor, un extra imposible da fecha,
  agregar hasta 3, extra mal escrito, guardado al recargar, «Probar en el plan»
  sin escribir tus datos, quitar, sin desbordes y toques de 44 px.
