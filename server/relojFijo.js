/**
 * Reloj de diciembre de 2026 para pruebas con fechas escritas a mano. Sin él,
 * el almacén usa la fecha real: al cambiar de mes la prueba falla sola, `verify`
 * se pone rojo y Pages deja de publicar, sin que nadie haya tocado nada.
 *
 * Se importa primero: `import "./relojFijo.js";`. El tiempo avanza normal.
 */
const Real = Date;
const salto = new Real(2026, 11, 23, 12).getTime() - Real.now();

globalThis.Date = class extends Real {
  constructor(...args) {
    if (args.length) super(...args);
    else super(Real.now() + salto);
  }
  static now() {
    return Real.now() + salto;
  }
};
