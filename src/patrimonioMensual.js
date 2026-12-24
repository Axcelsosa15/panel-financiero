/**
 * El patrimonio con que cerró cada mes, guardado dentro del hogar (ADR-004).
 *
 *   settings.patrimonioMensual = { mes: "2026-12", meses: { "2026-11": { neto, … } } }
 *
 * `mes` es el último mes en que se guardó algo. Al primer guardado de un mes
 * nuevo, y ANTES de aplicar ese cambio, se cierran los meses que faltan. Hay que
 * guardarlo porque el saldo de deudas, inversiones y ahorros se sobrescribe al
 * editarlo: después ya no se puede saber cuánto era.
 *
 * Las cifras son las de Balance (patrimonialSummary). Aquí no hay reglas de
 * dinero nuevas. Lo prueba server/verify-patrimonio-mensual.js.
 */
import { compute } from "../server/finance.js";
import { patrimonialSummary } from "./master/patrimonialSummary.js";

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const CIFRAS = ["neto", "liquido", "inversiones", "ahorro", "deudas"];
/** Un reloj mal puesto no puede inventar siglos de puntos. */
const MAX_CIERRES = 24;

const claveDe = (fecha) => `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}`;
const cifra = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const mismo = (a, b) => a === b || (!!a && !!b && a.provisional === b.provisional && CIFRAS.every((campo) => a[campo] === b[campo]));

function leerPunto(raw) {
  if (!raw || typeof raw !== "object" || cifra(raw.neto) == null) return null;
  return { ...Object.fromEntries(CIFRAS.map((campo) => [campo, cifra(raw[campo])])), provisional: raw.provisional === true };
}

/** Lo guardado, sin lo que venga roto; null si no hay nada que sirva. */
export function leerPatrimonioMensual(raw) {
  if (!raw || typeof raw !== "object" || !MES.test(raw.mes)) return null;
  const meses = {};
  for (const clave of Object.keys(raw.meses && typeof raw.meses === "object" ? raw.meses : {}).sort()) {
    const punto = MES.test(clave) ? leerPunto(raw.meses[clave]) : null;
    if (punto) meses[clave] = punto;
  }
  return { mes: raw.mes, meses };
}

/** El patrimonio al último día de un mes, o null si no hay nada registrado. */
function puntoDe(model, clave) {
  const [year, month] = clave.split("-").map(Number);
  const resumen = patrimonialSummary(compute(model, new Date(year, month, 0, 12)));
  return leerPunto({
    neto: resumen.net,
    liquido: resumen.liquid,
    inversiones: resumen.investments,
    ahorro: resumen.savings,
    deudas: resumen.debt,
    provisional: resumen.warnings.length > 0,
  });
}

/** Cierra los meses que faltan con el hogar tal como está. Cambia y devuelve `model`. */
export function cerrarMeses(model, hoy = new Date()) {
  const actual = claveDe(hoy);
  const previo = leerPatrimonioMensual(model.settings?.patrimonioMensual);
  if (previo?.mes === actual) return model;
  // Si `mes` quedó en el futuro, el reloj estaba mal: esos cierres no pasaron.
  const meses = Object.fromEntries(Object.entries(previo?.meses || {}).filter(([clave]) => clave < actual));
  if (previo) {
    try {
      for (let atras = MAX_CIERRES; atras > 0; atras -= 1) {
        const clave = claveDe(new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1));
        if (clave < previo.mes || meses[clave]) continue;
        const punto = puntoDe(model, clave);
        if (punto) meses[clave] = punto;
      }
    } catch {
      // Un cierre que falla no impide guardar; se intenta en el siguiente.
      return model;
    }
  }
  model.settings = { ...model.settings, patrimonioMensual: { mes: actual, meses } };
  return model;
}

/** El hogar sin este ajuste, para unir lo demás campo por campo. */
export function sinPatrimonioMensual(model) {
  if (!model?.settings || !("patrimonioMensual" in model.settings)) return model;
  const { patrimonioMensual, ...settings } = model.settings;
  return { ...model, settings };
}

/**
 * Une los cierres de dos aparatos sin preguntar: son datos calculados. Manda la
 * nube. Si solo este aparato cerró un mes y la nube tenía cambios que él no
 * había visto, su punto salió de saldos viejos: se calcula otra vez con todo
 * unido y queda provisional.
 */
export function unirPatrimonioMensual(base, local, remote, unido, nubeCambio) {
  const vacio = { mes: null, meses: {} };
  const [b, l, r] = [base, local, remote].map((model) => leerPatrimonioMensual(model?.settings?.patrimonioMensual) || vacio);
  const mes = l.mes === b.mes ? r.mes : r.mes === b.mes ? l.mes : [l.mes, r.mes].sort().at(-1);
  if (!mes) return unido;
  const meses = {};
  for (const clave of [...new Set([...Object.keys(l.meses), ...Object.keys(r.meses)])].sort()) {
    const [enBase, aqui, nube] = [b.meses[clave], l.meses[clave], r.meses[clave]];
    // Quitado en un lado y sin cambios en el otro: se queda quitado.
    if (enBase && (!aqui || !nube) && mismo(enBase, aqui || nube)) continue;
    if (nube) meses[clave] = aqui && mismo(nube, enBase) ? aqui : nube;
    else if (nubeCambio && !enBase && !(r.mes > clave)) {
      const punto = puntoDe(unido, clave);
      meses[clave] = punto ? { ...punto, provisional: true } : aqui;
    } else meses[clave] = aqui;
  }
  return { ...unido, settings: { ...unido.settings, patrimonioMensual: { mes, meses } } };
}
