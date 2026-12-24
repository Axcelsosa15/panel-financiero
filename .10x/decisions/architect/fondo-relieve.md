# Fondo Relieve: diseño
Ver [ADR-003](../../adrs/003-fondo-relieve-webgl.md).
- `relieve.js`: preferencia, tamaño del lienzo y dibujo. Único que marca `html[data-relieve]`.
- `Relieve.jsx`: el lienzo y el interruptor de Ajustes. `relieve.css`: capas y veladura.
- El lienzo usa `z-index: -1` y `.simple` se vuelve transparente solo tras el primer dibujo. No se aísla `.simple`: cambiaría el orden de hojas y avisos.
- Fallos cubiertos: sin WebGL2, dibujo por CPU, GPU perdida, app oculta, reducir movimiento, más contraste. Todos acaban en el fondo de siempre o en uno quieto.
