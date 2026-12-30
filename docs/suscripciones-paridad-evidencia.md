# Paridad de evidencia entre modelo local y guardia de nube

El guardia SQL ya exigía prefijo exacto de pausas; la comprobación local permitía insertar una pausa anterior si conservaba las existentes. Esa diferencia podía aceptar/restaurar un libro local que después no sincronizaría. Ahora ambos protegen los prefijos exactos de precios y pausas, la prueba inicial (incluida su ausencia) y la fecha de archivo registrada. Las cancelaciones nuevas siguen siendo explícitas y las anteriores se conservan.

Los textos se cuentan por valores escalares Unicode, igual que char_length de PostgreSQL. Se rechazan NUL y surrogates aislados localmente (JSONB no los puede almacenar) y espacios ECMAScript en los bordes en ambos runtimes. Los nombres legítimos con letras acentuadas o emoji se conservan sin normalizar su contenido. Los límites del libro completo se mantienen. No hay acceso real ni reconstrucción de los datos históricos.
