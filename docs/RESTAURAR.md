# Cómo restaurar el panel si algo sale mal

Hay tres copias de tus datos, de la más rápida a la más completa. Ninguna de
estas formas borra la anterior: cada restauración deja antes un respaldo que
se puede deshacer.

## 1. Deshacer en este aparato (lo último que hiciste)

- **Qué guarda:** el hogar justo antes de la última acción grande (importar,
  empezar de cero, restaurar una copia o el respaldo, o lo que bajó de la nube).
  Restaurarlo copia antes lo de ahora: si te equivocas, tócalo otra vez.
- **Dónde:** Guía, en el aviso «Hay un respaldo recuperable» › «Deshacer».
- **Sirve para:** «me equivoqué hace un momento».

## 2. Copias diarias de este aparato

- **Qué guarda:** una copia por día, guardada en el navegador de ese aparato.
- **Dónde:** Guía › Respaldos › lista de copias › «Restaurar esta copia».
- **Sirve para:** volver a como estaba ayer o hace unos días en ese aparato.

## 3. Versiones en la nube (Supabase)

- **Qué guarda:** cada guardado sube una versión (`panel_revisions`). Se
  quedan las 20 más recientes y la última de cada día de los últimos 30 días.
- **Dónde:** Más › Sincronizar › Versiones guardadas › «Volver a esta». Si
  la nube acepta la restauración, la versión vieja se guarda como una versión
  nueva y lo de ahora sigue en la lista.
- **Historial protegido:** una versión anterior puede no conservar el libro de
  Suscripciones o la evidencia de pagos vinculados. En ese caso la nube rechaza
  la restauración sin cambiar los datos actuales. La lista marca esa versión
  como «No restaurable»; puedes elegir otra o recargar la lista. No se fusiona
  ni se reescribe el historial protegido automáticamente.
- **Antes:** no deja volver con cambios sin subir; primero los sube. Lo que
  anotes mientras restaura no se pierde: se suma a la versión restaurada.
- **Sirve para:** el teléfono se perdió, o todos los aparatos tienen el error.

## 4. Un archivo JSON tuyo

- **Bajarlo:** Ajustes › Datos y respaldo › «Descargar respaldo JSON». Guárdalo
  fuera del navegador (por ejemplo, en tu Drive). Es la única copia que no
  depende ni del aparato ni de Supabase.
- **Restaurarlo:** Guía › Importar, marca «Reemplazar todo». Con la cuenta
  conectada, lo importado también se sube a la nube y llega a los otros
  aparatos.

## Si sale «No se pudo cargar el panel»

Lo guardado en ese aparato se dañó. No borres los datos del sitio: toca
**«Descargar copia dañada»** primero. Ese archivo es lo que hace falta para
rescatar algo que no llegara a subir. Lo que sí subió sigue en la nube y se ve
entrando desde otro aparato.

## Ensayar una restauración (sin tocar nada)

Un respaldo que nunca se probó puede fallar el día que hace falta. Para
ensayarlo con tus datos reales, en tu computadora:

```sh
node server/ensayo-restauracion.js ~/Downloads/panel-financiero-AAAA-MM-DD.json
```

Restaura el archivo en memoria por el mismo camino que la app (Importar con
«Reemplazar todo») y compara filas, totales por sección, las cifras del panel,
la ida y vuelta, y que Deshacer devuelve lo anterior. No usa la red, no toca
Supabase ni el navegador y no cambia el archivo. Solo imprime conteos y
`ok`/`MAL`, nunca montos ni nombres. Termina en `PASS` o dice qué no cuadra.

Sin archivo ensaya con el hogar inventado de `server/seed-data.json`, y así
corre en cada PR dentro de `npm test` (`server/verify-ensayo-restauracion.js`).

Conviene repetirlo una vez al mes, o después de un cambio grande en cómo se
guardan los datos.
