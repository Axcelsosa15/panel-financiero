# Pruebas
- `verify-relieve.js`: preferencia, tope de píxeles, detección de dibujo por CPU.
- `verify-relieve-browser.mjs`: 33 rutas x 4 apariencias (con las vistas completas). Falla si aparece texto suelto sin veladura, si baja de 4.5:1 contra el píxel más oscuro del lienzo o si la veladura entra en una tarjeta. Comprobado quitando una regla: falla.
- Sin medir: batería y fluidez en un iPhone real.
