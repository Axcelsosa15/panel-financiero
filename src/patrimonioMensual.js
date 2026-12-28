/**
 * El patrimonio con que cerró cada mes, guardado dentro del hogar (ADR-004).
 *
 *   settings.patrimonioMensual = { mes: "2026-12", meses: { "2026-11": { deudas, … } } }
 *
 * `mes` es el último mes en que se abrió o se guardó algo. Al abrir la app en un
 * mes nuevo se cierran los que faltan, antes de cualquier cambio. Solo se guarda
 * lo que no se puede reconstruir: el saldo de deudas, inversiones y ahorros, que
 * se sobrescribe al editarlo. El efectivo sale siempre de los movimientos, así
 * que un gasto de diciembre anotado en enero sí cuenta en diciembre.
 *
 * Las cifras son las de Balance (patrimonialSummary). Aquí no hay reglas de
 * dinero nuevas. Lo prueba server/verify-patrimonio-mensual.js.
 */
import { accountEffect, compute } from "../server/finance.js";
import { patrimonialSummary } from "./master/patrimonialSummary.js";
import { calidadSaldos } from "./trazaCuentas.js";
import { FLOW_SECTIONS, isTransfer } from "../server/ledgerRules.js";
import { validDate } from "./financialMap.js";

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Los saldos que se guardan, y los únicos que la persona puede corregir. */
export const SALDOS = ["deudas", "inversiones", "ahorro"];
/** Un reloj mal puesto no puede inventar siglos de puntos. */
const MAX_CIERRES = 24;

const claveDe = (fecha) => `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}`;
const centavos = (value) => Math.round((Number(value) || 0) * 100);
const cifra = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const mismo = (a, b) => a === b || (!!a && !!b && a.provisional === b.provisional && a.corregido === b.corregido && SALDOS.every((campo) => a[campo] === b[campo]));

function leerPunto(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return {
    ...Object.fromEntries(SALDOS.map((campo) => [campo, cifra(raw[campo])])),
    provisional: raw.provisional === true,
    ...(raw.corregido === true ? { corregido: true } : {}),
  };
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

/** Los saldos al último día de un mes, o null si no hay nada registrado. */
function puntoDe(model, clave) {
  const [year, month] = clave.split("-").map(Number);
  const resumen = patrimonialSummary(compute(model, new Date(year, month, 0, 12)));
  if (resumen.net == null) return null;
  return leerPunto({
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

/** Efectivo al final de un día: lo de todos los movimientos menos lo posterior. */
function efectivoAl(state, corte) {
  const cuentas = (state.accounts?.rows || []).filter((row) => row.kind !== "tarjeta");
  const ids = new Set(cuentas.map((row) => row.id));
  let total = cuentas.reduce((suma, row) => suma + centavos(row.balance), 0);
  for (const mes of state.ledger || []) {
    for (const txn of mes.transactions || []) {
      if (txn.date > corte && ids.has(txn.accountId) && txn.amount != null && txn.amount !== "") total -= accountEffect(txn, false);
    }
  }
  return total;
}

/** The historical cash is reconstructed, not stored with the point.
 * Re-evaluate its evidence at each cutoff: a later edit can make an originally
 * confirmed or manually corrected point provisional without changing its
 * stored debt/investment/savings values or the recorded arithmetic. */
function efectivoProvisionalAl(state, corte) {
  const accounts = state.accounts?.rows || [];
  const cash = accounts.filter(row => row.kind !== "tarjeta");
  const quality = calidadSaldos({...state,today:corte});
  if (cash.some(row => quality.get(row.id)?.length)
    || new Set(cash.map(row => row.id)).size !== cash.length) return true;
  const ids = new Set(accounts.map(row => row.id));
  return (state.ledger || []).some(month => (month.transactions || []).some(txn =>
    txn && (FLOW_SECTIONS.has(txn.section) || isTransfer(txn))
    && (!validDate(txn.date) || txn.date <= corte)
    && txn.amount != null && txn.amount !== "" && !ids.has(txn.accountId)));
}

/**
 * Los meses cerrados, del más viejo al más nuevo, con su patrimonio neto.
 * null si este hogar todavía no lleva la cuenta.
 */
export function historialPatrimonio(state) {
  const guardado = leerPatrimonioMensual(state?.settings?.patrimonioMensual);
  if (!guardado) return null;
  const puntos=Object.entries(guardado.meses).map(([clave,punto])=>{
    const [year,month]=clave.split("-").map(Number);
    return {clave,year,month,punto,corte:`${clave}-${new Date(year,month,0).getDate()}`};
  });
  // For a fixed ledger, missing/invalid evidence is either unconditional or
  // begins on the first relevant date; it never disappears at a later
  // cutoff. Search this monotonic boundary rather than rebuilding the entire
  // transfer/identity quality index for every historical point.
  let lo=0,hi=puntos.length;
  while(lo<hi){
    const mid=Math.floor((lo+hi)/2);
    if(efectivoProvisionalAl(state,puntos[mid].corte))hi=mid;
    else lo=mid+1;
  }
  return puntos.map(({clave,year,month,punto,corte},i)=>{
    const liquido = efectivoAl(state, corte);
    const neto = liquido + centavos(punto.inversiones) + centavos(punto.ahorro) - centavos(punto.deudas);
    return { clave, year, month, ...punto, provisional: punto.provisional || i>=lo, corregido: punto.corregido === true, liquido: liquido / 100, neto: neto / 100 };
  });
}

/** La persona corrige los saldos de un mes cerrado. Cambia `model`; false si ese mes no está cerrado. */
export function corregirMes(model, clave, saldos) {
  const guardado = leerPatrimonioMensual(model.settings?.patrimonioMensual);
  if (!guardado?.meses[clave]) return false;
  guardado.meses[clave] = { ...guardado.meses[clave], ...saldos, provisional: false, corregido: true };
  model.settings = { ...model.settings, patrimonioMensual: guardado };
  return true;
}

/** El hogar sin este ajuste, para unir lo demás campo por campo. */
export function sinPatrimonioMensual(model) {
  if (!model?.settings || !("patrimonioMensual" in model.settings)) return model;
  const { patrimonioMensual, ...settings } = model.settings;
  return { ...model, settings };
}

/**
 * Une los cierres de dos aparatos sin preguntar. Lo que corrigió la persona gana
 * a lo calculado; si no, manda la nube. Si solo este aparato cerró un mes y la
 * nube tenía cambios que él no había visto, su punto salió de saldos viejos: se
 * calcula otra vez con todo unido, y queda provisional si aquí también había
 * cambios (alguno puede ser ya del mes nuevo).
 */
export function unirPatrimonioMensual(base, local, remote, unido, { nubeCambio, aquiCambio }) {
  const vacio = { mes: null, meses: {} };
  const [b, l, r] = [base, local, remote].map((model) => leerPatrimonioMensual(model?.settings?.patrimonioMensual) || vacio);
  const mes = l.mes === b.mes ? r.mes : r.mes === b.mes ? l.mes : [l.mes, r.mes].sort().at(-1);
  if (!mes) return unido;
  const meses = {};
  for (const clave of [...new Set([...Object.keys(l.meses), ...Object.keys(r.meses)])].sort()) {
    const [enBase, aqui, nube] = [b.meses[clave], l.meses[clave], r.meses[clave]];
    // Quitado en un lado y sin cambios en el otro: se queda quitado.
    if (enBase && (!aqui || !nube) && mismo(enBase, aqui || nube)) continue;
    if (nube) meses[clave] = aqui && !mismo(aqui, enBase) && (mismo(nube, enBase) || (aqui.corregido && !nube.corregido)) ? aqui : nube;
    else if (nubeCambio && !enBase && !aqui.corregido && !(r.mes > clave)) {
      const punto = puntoDe(unido, clave);
      meses[clave] = punto ? { ...punto, provisional: punto.provisional || aquiCambio } : aqui;
    } else meses[clave] = aqui;
  }
  return { ...unido, settings: { ...unido.settings, patrimonioMensual: { mes, meses } } };
}
