/**
 * Reloj de las pruebas de paridad que usan las fechas de seed-data (AUD-129).
 * Solo se importa desde tests y como --import del Node/SQLite desechable.
 * El día civil es estable aunque CI corra años después. El tiempo avanza
 * con el reloj monotónico real para conservar los plazos del arranque.
 */
const RealDate = globalThis.Date;
const inicio = new RealDate(2027, 0, 1, 12).getTime();
const monotono = performance.now();
const ahora = () => inicio + Math.floor(performance.now() - monotono);
globalThis.Date = new Proxy(RealDate, {
  construct(target, args, newTarget) {
    return Reflect.construct(target, args.length ? args : [ahora()], newTarget);
  },
  apply() { return new RealDate(ahora()).toString(); },
  get(target, prop, receiver) {
    return prop === "now" ? ahora : Reflect.get(target, prop, receiver);
  },
});
