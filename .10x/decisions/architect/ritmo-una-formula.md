# Ritmo del día: una sola fórmula
Hoy, los widgets y los avisos calculaban «cuánto te queda hoy» por separado y daban tres números. Día de $30 con $15 gastados: Hoy decía $13.50, el widget $28.50; lo correcto es $15.

- **Decisión:** `presupuestoRitmo` + `estadoRitmoHoy` (`src/simple/hoyResumen.js`) son la única fórmula. `src/ritmoSnapshot.js` las llama; no las copia. Presupuesto del día = lo que había al amanecer ÷ días contando hoy.
- **Contrato del snapshot:** sigue en v2, aditivo. `hoy.exceso` nuevo; `hoy.queda` nunca es negativo, así que los widgets ya pegados en Scriptable sirven sin cambios.
- **Apretado desde 80 %** también en el snapshot (antes 90 %), como la pantalla.
- **Avisos con el snapshot de ayer:** solo un día, solo el mismo mes, sin recalcular dinero (usa el `manana` que el panel ya publicó) y diciéndolo en el texto. Cambia la regla anterior de no mandar resumen sin abrir el panel.
- **Alternativa descartada:** calcular el ritmo en Supabase desde `panel_state`. Sería una segunda copia de la fórmula, que es el fallo que se arregla.
- **Fallos cubiertos:** snapshot de dos días o de otro mes → no se manda; aviso que ningún aparato acepta → no gasta cupo; mes-exceso ya avisado ayer → no se repite.
- **Sigue igual:** `hoy.gastado` incluye fijos, deuda y ahorro. El día de la renta saldrá «pasado».
