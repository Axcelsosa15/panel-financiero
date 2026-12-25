/**
 * Deudas › Pagos fijos: el calendario del mes con todo lo que se paga igual
 * cada mes (mínimos de deudas y fijos con día de pago).
 *
 * Solo lee el estado. Nada de aquí escribe: "Marcar pagado" anota un
 * movimiento por el mismo camino que Hoy › Anotar (deudas con PagarButton,
 * fijos con quickTxnBody), así que no hay un segundo libro de pagos que se
 * pueda desalinear.
 *
 * Reglas:
 *  - Deudas: usan el ciclo que ya calcula finance.js (cycleDue, paidInCycle).
 *    Una deuda saldada (saldo 0) no aparece.
 *  - Fijos: líneas del presupuesto fijo con día de pago. Lo pagado sale del
 *    libro del mes de hoy, sección fijo, mismo nombre, sin transferencias, más
 *    lo pagado por adelantado a fin del mes anterior (paidEarly).
 *  - Una línea fija con el mismo nombre que una deuda no se cuenta dos veces:
 *    se queda la deuda y la línea se avisa como duplicada.
 *  - Lo que no tiene día de pago va aparte, para que no se pierda.
 *  - Basura en el estado (montos raros, fechas malas) nunca rompe ni da NaN.
 */

import { ultimaCuentaPago } from "../debtPayment.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cents(value) {
  return Math.round(num(value) * 100) / 100;
}

function key(name) {
  return String(name || "").trim().toLocaleLowerCase("es");
}

function validDay(iso) {
  if (typeof iso !== "string" || !DAY.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function pad(n) {
  return String(n).padStart(2, "0");
}

/** Día `dueDay` del mes de `today`, recortado al último día (31 → 28 en febrero). */
export function fechaDelMes(today, dueDay) {
  const day = Math.trunc(num(dueDay));
  if (!validDay(today) || day < 1 || day > 31) return null;
  const [y, m] = today.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${y}-${pad(m)}-${pad(Math.min(day, last))}`;
}

function diasEntre(from, to) {
  const [ay, am, ad] = from.split("-").map(Number);
  const [by, bm, bd] = to.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

function estado({ monto, pagado, fecha, today }) {
  if (monto > 0 && pagado >= monto - 0.005) return "pagado";
  if (pagado > 0) return "parcial";
  if (!fecha) return "pendiente";
  if (fecha < today) return "vencido";
  if (fecha === today) return "hoy";
  return "pendiente";
}

function isTransfer(txn) {
  return txn?.transferGroupId != null || txn?.transferLeg != null;
}

/** Lo anotado este mes en fijos, por nombre. */
function pagadoFijoDelMes(state, today) {
  const [y, m] = today.split("-").map(Number);
  const out = new Map();
  for (const month of state?.ledger || []) {
    if (num(month?.month?.year) !== y || num(month?.month?.month) !== m) continue;
    for (const txn of month.transactions || []) {
      if (txn?.section !== "fijo" || isTransfer(txn)) continue;
      const amount = num(txn.amount);
      if (amount <= 0) continue;
      const k = key(txn.name);
      if (!k) continue;
      out.set(k, (out.get(k) || 0) + amount);
    }
  }
  return out;
}

function activaDeuda(row) {
  const balance = row?.currentBalance;
  if (balance == null || balance === "") return true;
  return num(balance) > 0;
}

/**
 * @param {object} state  el estado que ya calcula finance.js
 * @param {string} [today]  "YYYY-MM-DD"; por defecto state.today
 */
export function pagosFijos(state, today = state?.today) {
  const hoy = validDay(today) ? today : null;
  const vacio = { today: hoy, items: [], sinDia: [], duplicados: [], total: 0, pagado: 0, falta: 0, vencidos: 0, hoyCount: 0 };
  if (!hoy) return vacio;

  const items = [];
  const sinDia = [];
  const duplicados = [];
  const deudas = new Set();

  for (const row of state?.debts?.rows || []) {
    const name = String(row?.name || "").trim();
    if (!name || !activaDeuda(row)) continue;
    deudas.add(key(name));
    const monto = cents(row.minPayment);
    if (!(num(row.dueDay) >= 1)) {
      sinDia.push({ tipo: "deuda", id: row.id, nombre: name, monto });
      continue;
    }
    const fecha = validDay(row.cycleDue) ? row.cycleDue : fechaDelMes(hoy, row.dueDay);
    const pagado = cents(row.paidInCycle);
    items.push({
      key: `deuda:${row.id}`,
      tipo: "deuda",
      id: row.id,
      nombre: name,
      fecha,
      monto,
      pagado,
      falta: cents(Math.max(0, monto - pagado)),
      estado: estado({ monto, pagado, fecha, today: hoy }),
      dias: fecha ? diasEntre(hoy, fecha) : null,
    });
  }

  const pagadoFijo = pagadoFijoDelMes(state, hoy);
  for (const line of state?.budget?.fijo?.lines || []) {
    const name = String(line?.name || "").trim();
    if (!name) continue;
    const monto = cents(line.monthlyAmount);
    if (deudas.has(key(name))) {
      duplicados.push({ id: line.id, nombre: name, monto });
      continue;
    }
    if (!(num(line.dueDay) >= 1)) {
      sinDia.push({ tipo: "fijo", id: line.id, nombre: name, monto });
      continue;
    }
    const fecha = fechaDelMes(hoy, line.dueDay);
    const pagado = cents((pagadoFijo.get(key(name)) || 0) + num(line.paidEarly));
    items.push({
      key: `fijo:${line.id}`,
      tipo: "fijo",
      id: line.id,
      nombre: name,
      fecha,
      monto,
      pagado,
      falta: cents(Math.max(0, monto - pagado)),
      estado: estado({ monto, pagado, fecha, today: hoy }),
      dias: fecha ? diasEntre(hoy, fecha) : null,
    });
  }

  const orden = { vencido: 0, hoy: 1, parcial: 2, pendiente: 3, pagado: 4 };
  items.sort((a, b) => (orden[a.estado] - orden[b.estado])
    || String(a.fecha || "9999").localeCompare(String(b.fecha || "9999"))
    || a.nombre.localeCompare(b.nombre, "es"));

  const total = cents(items.reduce((sum, item) => sum + item.monto, 0));
  const pagado = cents(items.reduce((sum, item) => sum + Math.min(item.pagado, item.monto || item.pagado), 0));
  return {
    today: hoy,
    items,
    sinDia,
    duplicados,
    total,
    pagado,
    falta: cents(items.reduce((sum, item) => sum + item.falta, 0)),
    vencidos: items.filter((item) => item.estado === "vencido").length,
    hoyCount: items.filter((item) => item.estado === "hoy").length,
  };
}

/**
 * Datos para anotar el pago de un fijo por el camino de Anotar: lo que falta,
 * con fecha de hoy, en la categoría fija del mismo nombre.
 * Devuelve null si ya está pagado o no hay monto.
 */
export function pagoFijoTxn(item, today, state = null) {
  if (!item || item.tipo !== "fijo") return null;
  const amount = cents(item.falta);
  if (!(amount > 0) || !validDay(today)) return null;
  const accountId = ultimaCuentaPago(state, item.nombre, "fijo", today);
  return {
    ...(accountId == null ? {} : { account: { accountId: String(accountId), newAccount: null } }),
    amount,
    category: { group: "fijo", name: item.nombre },
    notes: "Pago fijo",
    date: today,
    time: null,
    method: null,
    direction: "fijo",
  };
}

export const ESTADO_LABEL = {
  vencido: "Vencido",
  hoy: "Hoy",
  parcial: "Parcial",
  pendiente: "Pendiente",
  pagado: "Pagado",
};
