# Importar movimientos del banco (CSV)

**Aprobado por Axcel:** 24 dic 2026, con meses anteriores incluidos · **Tema:** `importar-banco`

## Problema
Cada movimiento se teclea a mano. La mayoría queda sin cuenta, así que el saldo
calculado no se puede comparar con el del banco.

## Qué se ve
En Presupuesto › Varios gastos, «Importar del banco»:
1. **Cuenta y archivo.** El CSV se lee en el aparato y no se sube.
2. **Columnas.** Se reconocen solas; se pueden corregir y se recuerdan por
   encabezado en ese aparato. Si no se sabe si es día/mes o mes/día, se pregunta.
3. **Revisión.** Nada se guarda todavía. Cada fila cae en un grupo:
   - *Por revisar*: hay que elegir antes de guardar (posible reembolso, varios
     parecidos, ya importada en otra cuenta).
   - *Probablemente ya lo anotaste*: se enlaza con el que ya existe.
   - *Nuevos*: con la categoría que se usó antes para ese comercio.
   - *No se importan*: ya importados, futuros, de hace más de un año, ilegibles.
4. **Saldo.** Antes y después. Si se escribe el saldo del banco, se ve la
   diferencia y se puede ajustar el saldo inicial.
5. **Guardar.** Todo o nada, en un guardado y con un solo Deshacer.

## Reglas
- Monto positivo con 2 decimales; el sentido lo da la sección. Una fila que no se
  puede leer con certeza no se importa y se dice cuál es.
- `name` es la categoría (el presupuesto casa por nombre exacto); el texto del
  banco va en las notas, sin números de 4 cifras o más.
- «Ya lo anotaste»: mismo monto y sentido, hasta 3 días de diferencia, misma
  cuenta o ninguna. Solo se propone si la pareja es única en los dos sentidos.
- Enlazar pone la cuenta y, si falta, la fecha. No cambia nada de lo escrito.
- Una transferencia entre cuentas propias crea sus dos patas. Al importar la otra
  cuenta, su fila se reconoce como ya anotada.
- Meses que faltan: se crean en el mismo guardado, hasta 12 meses atrás. Si el mes
  ya existe en Historial, se usa ese.
- El saldo inicial cambia solo si se marca la casilla.

## Fuera de alcance
Reembolsos como gasto negativo (el panel no los admite), tarjetas, el servidor
local (TD8) y conectar directo con el banco. No hay migración de Supabase.
