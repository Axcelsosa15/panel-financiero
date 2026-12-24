# ADR-003: El fondo Relieve se dibuja con WebGL2 en un lienzo fijo

**Estado:** Aceptado · **Fecha:** 2026-12-24 · **Tema:** `fondo-relieve`

## Contexto
Axcel pidió un fondo con más detalle, más resolución y animación, y eligió
«Relieve» (curvas de nivel) sobre una maqueta. A 390 px solo el 19.5 % de Hoy
deja ver el fondo, y es una app para leer montos: no puede estorbar ni frenar.

## Decisión
Un `<canvas>` fijo detrás del modo diario, dibujado por la GPU a la resolución
de la pantalla. Es un ajuste propio de este dispositivo (`panel-financiero-fondo`),
encendido de inicio y separado de Vidrio.

- 24 cuadros por segundo como máximo; se detiene con la app oculta.
- «Reducir movimiento»: un solo cuadro quieto. «Más contraste»: sin relieve.
- Sin WebGL2, o si solo hay dibujo por software, queda el fondo de siempre.
- El texto que no va en tarjeta lleva una veladura crema detrás.

## Alternativas
| Alternativa | Por qué no |
|---|---|
| SVG o CSS animado | Animar trazos repinta por CPU en cada cuadro; las curvas no se transforman |
| Video o imagen en bucle | Pesa más, pierde nitidez a 3x y hay que precargarla para abrir sin red |
| Canvas 2D | Recalcular las curvas en CPU compite con teclear y guardar |

## Consecuencias
- Sin dependencias nuevas ni cambios en la CSP.
- Gasta algo de batería mientras se mira; ninguna prueba automática lo mide.
- El navegador no avisa cuando dibuja con la CPU (medido: acepta aunque se le pida que no); se detecta por el nombre del dibujante.
- CI no tiene GPU: las suites de siempre corren sin relieve y la suya lo fuerza por software.
- El panel completo queda fuera: tiene mucho texto directo sobre el fondo.
