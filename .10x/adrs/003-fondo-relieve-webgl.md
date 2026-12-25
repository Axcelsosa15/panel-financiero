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

- 20 cuadros por segundo como máximo (eran 24 hasta el 25 dic); se detiene con la app oculta.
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

## Actualización 2026-12-25: profundidad
Axcel pidió más profundidad y calidad. Todo sigue en el mismo sombreador, sin
texturas ni dependencias:
- Cada curva maestra es el borde de una hoja: sombra suave de 12 px hacia abajo
  a la derecha, filo de luz del lado de arriba a la izquierda y un tono por nivel.
- Luz rasante sobre las laderas, desde arriba a la izquierda.
- Capa lejana de manchas que se mueve más lento y en otra dirección (paralaje).
- Bruma arriba: lo de arriba se lee más lejos.
- Medio paso de color al azar, sin franjas en los degradados.
- Las tarjetas llevan una sombra con la misma luz, para que floten encima.
- La luz sigue la hora del dispositivo (`luzDeLaHora`): sale por la izquierda,
  al mediodía viene de arriba con sombras cortas, cae por la derecha con
  sombras largas; de noche, luna fija y un tono más frío. Se lee una vez por
  minuto; mezcla ángulos para no dar saltos al amanecer.
- Piso de luma en el sombreador (`PISO`): por fuerte que sea la sombra, ningún
  píxel baja de ahí, así que el gris pequeño con veladura conserva más de 4.5:1.
El costo por cuadro queda igual (la capa lejana usa 3 octavas en vez de 4) y
baja a 20 cuadros por segundo. La veladura sigue midiéndose contra el píxel más
oscuro en `verify-relieve-browser.mjs`.

## Actualización 2026-12-25: pausa al deslizar
Para que el desplazamiento a 120 Hz del iPhone no comparta la GPU con el fondo:
- Mientras deslizas, giras la rueda o tienes el dedo en la pantalla, el lienzo
  no se redibuja; sigue donde iba 250 ms después del último movimiento
  (`PAUSA_AL_MOVER_MS`). A ~3 px por segundo la pausa no se ve.
- El cambio de alto de las barras de Safari al deslizar ya no redibuja a mitad
  del gesto (antes, cada `resize` pintaba un cuadro entero).
- Diseño, nitidez (hasta 3x) y 20 cuadros por segundo en reposo, sin cambios.
Medido en Chromium con GPU por software, 390×844 a 3x, 3 s deslizando: de 8
cuadros (23,7 M píxeles) a 1 (3,0 M). `verify-relieve-browser.mjs` lo vigila.
