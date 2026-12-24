/**
 * Compara las filas del banco con lo que ya está anotado. Solo propone: nada se
 * guarda hasta que la persona lo aprueba. Lo usan la pantalla y, al guardar,
 * `aplicar.js`, para que las dos miren las mismas reglas.
 */
import { mesCreable } from "../planMonths.js";
import { comercio } from "./csv.js";

export const DIAS_CERCA = 3;
const EGRESOS = new Set(["fijo", "variable", "ahorro", "deuda"]);
const REEMBOLSO = /\b(refund|return|reversal|reversed|reembolso|devolucion|reverso|merchandise credit)\b/;

/** Centavos con signo de un movimiento, visto desde su cuenta. null si no lleva monto o sentido. */
export function centavosDe(txn) {
  if (txn.amount == null || txn.amount === "") return null;
  const centavos = Math.round(Number(txn.amount) * 100);
  if (txn.transferGroupId != null || txn.section === "transferencia") {
    return txn.transferLeg === "out" ? -centavos : txn.transferLeg === "in" ? centavos : null;
  }
  if (txn.section === "ingreso") return centavos;
  return EGRESOS.has(txn.section) ? -centavos : null;
}

const dia = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;

/** Días entre la fila y el movimiento; null si están lejos. Sin fecha cuenta si es del mismo mes. */
function distancia(fila, txn, mes) {
  if (!txn.date) return mes && fila.fecha.startsWith(`${mes.year}-${String(mes.month).padStart(2, "0")}-`) ? DIAS_CERCA : null;
  const dias = Math.abs(dia(fila.fecha) - dia(txn.date));
  return dias <= DIAS_CERCA ? dias : null;
}

/** El mes al que va una fecha: el del plan; si no hay, el de Historial. */
export function mesDe(months, iso) {
  const [year, month] = iso.split("-").map(Number);
  const suyos = months.filter((row) => row.year === year && row.month === month);
  return suyos.find((row) => row.kind === "plan") || suyos[0] || null;
}

/** ¿Se puede enlazar esta fila con este movimiento? */
export function enlazable(fila, txn, { cuentaId, cuentas, mes }) {
  if (centavosDe(txn) !== fila.centavos) return false;
  if (txn.accountId !== cuentaId && cuentas.has(txn.accountId)) return false;
  // Una pata sin cuenta conocida no se adopta: dejaría la transferencia coja.
  if (txn.transferGroupId != null && txn.accountId !== cuentaId) return false;
  return distancia(fila, txn, mes) != null;
}

/** Comercio y sentido → lo último que se eligió para él. */
function memoria(txns, cuentas) {
  const recuerdos = new Map();
  const grupos = new Map();
  for (const txn of txns) if (txn.transferGroupId != null) grupos.set(txn.transferGroupId, [...(grupos.get(txn.transferGroupId) || []), txn]);
  for (const txn of [...txns].sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || a.id - b.id)) {
    if (!txn.bank) continue;
    const clave = claveComercio({ texto: txn.bank.text, centavos: centavosDe(txn) });
    if (!clave) continue;
    if (txn.transferGroupId != null) {
      const otra = grupos.get(txn.transferGroupId).find((row) => row.id !== txn.id);
      if (otra && cuentas.has(otra.accountId)) recuerdos.set(clave, `transferencia:${otra.accountId}`);
    } else if (txn.name) recuerdos.set(clave, `nuevo:${txn.section}:${txn.name}`);
  }
  return recuerdos;
}

/** Clave para aplicar la misma elección a otras filas del mismo comercio. "" si no hay texto. */
export function claveComercio({ texto, centavos }) {
  const nombre = comercio(texto);
  return nombre && centavos ? `${centavos < 0 ? "-" : "+"}${nombre}` : "";
}

/**
 * @param {{ filas: object[], cuentaId: number, state: object, desde?: string, opciones: Set<string> }} datos
 *   `opciones` son las acciones que ofrece la pantalla: una categoría borrada no se propone.
 * @returns {object[]} cada fila con `grupo`, `motivo`, `candidatos` (movimientos) y `sugerida` (acción)
 *
 * Acciones: "" (falta elegir), "omitir", "enlazar:ID", "nuevo:SECCIÓN:CATEGORÍA", "transferencia:CUENTA".
 */
export function clasificar({ filas, cuentaId, state, desde = "", opciones }) {
  const months = state.ledger.map((row) => row.month);
  const mesPorId = new Map(months.map((month) => [month.id, month]));
  const txns = state.ledger.flatMap((row) => row.transactions);
  const cuentas = new Set(state.accounts.rows.map((row) => row.id));
  const recuerdos = memoria(txns, cuentas);
  const enCuenta = new Set();
  const enOtra = new Map();
  for (const txn of txns) {
    if (!txn.bank) continue;
    if (txn.accountId === cuentaId) enCuenta.add(txn.bank.ref);
    else enOtra.set(txn.bank.ref, txn);
  }
  // Excluido como duplicado: no sale en el libro, pero ya se importó.
  for (const { status, exclude } of state.reconciliationExclusions || []) {
    if (status === "active" && exclude?.bank && exclude.accountId === cuentaId) enCuenta.add(exclude.bank.ref);
  }
  const enArchivo = new Set(filas.map((fila) => fila.ref));
  const fechas = filas.map((fila) => fila.fecha).sort();
  // Importado antes, su fila ya no está y el archivo cubre su fecha: el banco la reescribió.
  const reescritos = new Set(txns.filter((txn) => txn.bank && txn.accountId === cuentaId && !enArchivo.has(txn.bank.ref)
    && txn.date > fechas[0] && txn.date < fechas.at(-1)).map((txn) => txn.id));

  const salida = filas.map((fila) => {
    const fuera = (motivo) => ({ ...fila, grupo: "fuera", motivo, candidatos: [], sugerida: "omitir" });
    if (enCuenta.has(fila.ref)) return fuera("ya importado");
    if (fila.fecha > state.today) return fuera("con fecha futura");
    if (desde && fila.fecha < desde) return fuera("antes de la fecha elegida");
    if (!mesDe(months, fila.fecha) && !mesCreable(state.today, fila.fecha)) return fuera("de hace más de un año");
    const candidatos = txns
      .filter((txn) => (!txn.bank || reescritos.has(txn.id)) && enlazable(fila, txn, { cuentaId, cuentas, mes: mesPorId.get(txn.monthId) }))
      .map((txn) => ({ txn, dias: distancia(fila, txn, mesPorId.get(txn.monthId)) }));
    return { ...fila, grupo: "", motivo: "", candidatos, sugerida: "" };
  });

  // Parejas únicas en los dos sentidos: primero el mismo día, luego hasta DIAS_CERCA.
  const tomados = new Set();
  for (const tope of [0, DIAS_CERCA]) {
    const libres = (fila) => fila.candidatos.filter(({ txn, dias }) => dias <= tope && !tomados.has(txn.id));
    const pendientes = salida.filter((fila) => !fila.grupo && libres(fila).length);
    const pretendientes = new Map();
    for (const fila of pendientes) for (const { txn } of libres(fila)) pretendientes.set(txn.id, (pretendientes.get(txn.id) || 0) + 1);
    const parejas = pendientes.filter((fila) => libres(fila).length === 1 && pretendientes.get(libres(fila)[0].txn.id) === 1)
      .map((fila) => [fila, libres(fila)[0].txn]);
    for (const [fila, txn] of parejas) {
      tomados.add(txn.id);
      if (reescritos.has(txn.id)) Object.assign(fila, { grupo: "revisar", motivo: "Se parece a uno ya importado; el banco pudo cambiar el texto" });
      else Object.assign(fila, { grupo: "probable", sugerida: `enlazar:${txn.id}` });
    }
  }

  for (const fila of salida) {
    if (!fila.grupo) {
      const libres = fila.candidatos.filter(({ txn }) => !tomados.has(txn.id));
      const recuerdo = recuerdos.get(claveComercio(fila));
      if (enOtra.has(fila.ref)) Object.assign(fila, { grupo: "revisar", motivo: "Ya está importado en otra cuenta" });
      else if (libres.length) Object.assign(fila, { grupo: "revisar", motivo: "Hay más de uno parecido; elige cuál es" });
      else if (fila.centavos > 0 && REEMBOLSO.test(comercio(fila.crudo))) Object.assign(fila, { grupo: "revisar", motivo: "Parece un reembolso. Aquí no se puede restar de un gasto" });
      else Object.assign(fila, { grupo: "nuevo", sugerida: opciones.has(recuerdo) ? recuerdo : `nuevo:${fila.centavos < 0 ? "variable" : "ingreso"}:` });
    }
    fila.candidatos = fila.candidatos.map(({ txn }) => txn);
  }
  return salida;
}

/** Cuánto cambia el saldo de hoy de la cuenta con lo elegido, en centavos. */
export function cambioDeSaldo(elegidas, { cuentaId, today }) {
  let total = 0;
  for (const { fila, accion } of elegidas) {
    if (accion === "omitir" || !accion) continue;
    if (accion.startsWith("enlazar:")) {
      const txn = fila.candidatos.find((row) => row.id === Number(accion.slice(8)));
      if (!txn || txn.accountId === cuentaId || txn.date > today) continue;
    }
    total += fila.centavos;
  }
  return total;
}
