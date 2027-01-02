/**
 * Topes por categoría: cuánto te queda hoy, esta semana y este mes en cada
 * categoría. Cálculos puros (sin React) para Hoy › Mi día y sus pruebas.
 *
 * - Mes: el límite de la categoría en Presupuesto (la misma línea de siempre).
 * - Día y semana: los topes guardados en settings.topes (server/topesSettings.js).
 * - El día va de 12:00 AM a 12:00 AM, como el resto del panel.
 * - La semana va de lunes a domingo y cruza de mes si hace falta.
 * - Lo gastado son los movimientos de fijo y variable con ese nombre de
 *   categoría, en los meses del plan, sin transferencias. Nada se guarda.
 */
import { expenseLimitLevel } from "../../server/budgetThreshold.js";
import { leerTopes, pruneTopesAccounts } from "../../server/topesSettings.js";
import { categoryBars, monthName } from "./simpleModel.js";

import { validDate } from "../financialMap.js";
import { calidadSaldos } from "../trazaCuentas.js";
import { exactTransferCents, transferEvidenceLookups } from "../transferEvidence.js";
import { AMOUNT_MAX } from "../../server/fieldParsers.js";
import { isTransfer } from "../../server/ledgerRules.js";
import { centsOf, num as montoRegistro } from "../../server/financePrimitives.js";
import { movimientosPorConfirmar, lineaRealPorConfirmar } from "../presupuestoStats.js";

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

function utc(iso) {
  return Date.parse(iso + "T00:00:00Z");
}

function plusDays(iso, n) {
  return new Date(utc(iso) + n * 86400000).toISOString().slice(0, 10);
}

/** Lunes y domingo de la semana de `iso`. */
export function semanaDe(iso) {
  if (!validDate(iso)) return null;
  const weekday = new Date(utc(iso)).getUTCDay(); // 0 = domingo
  const desde = plusDays(iso, -((weekday + 6) % 7));
  if (!validDate(desde)) return null;
  const hasta = plusDays(desde, 6);
  return validDate(hasta) ? { desde, hasta } : null;
}

/** Exact scope of each existing cap; never substitute today's month for the
 * selected budget book or switch from civil dates to paycheck dates. */
export function rangoTope(periodo,today,activeMonth) {
  if(periodo==="dia")return validDate(today)?{desde:today,hasta:today}:null;
  if(periodo==="semana")return semanaDe(today);
  const year=activeMonth?.year,month=activeMonth?.month;
  if(periodo!=="mes"||!Number.isInteger(year)||year<0||year>9999||!Number.isInteger(month)||month<1||month>12)return null;
  const prefix=`${String(year).padStart(4,"0")}-${String(month).padStart(2,"0")}`;
  for(let d=31;d>=28;d--){
    const hasta=`${prefix}-${d}`;
    if(validDate(hasta))return {desde:`${prefix}-01`,hasta};
  }
  return null;
}

export function textoRangoTope(rango) {
  if(!rango||!validDate(rango.desde)||!validDate(rango.hasta)||rango.desde>rango.hasta)return "Periodo por confirmar";
  const date=iso=>({year:iso.slice(0,4),month:monthName(Number(iso.slice(5,7))).slice(0,3).toLowerCase(),day:Number(iso.slice(8))});
  const a=date(rango.desde),b=date(rango.hasta);
  const label=d=>`${d.day} ${d.month} ${d.year}`;
  if(rango.desde===rango.hasta)return label(a);
  if(a.year===b.year && a.month===b.month)return `${a.day}–${b.day} ${b.month} ${b.year}`;
  if(a.year===b.year)return `${a.day} ${a.month} – ${b.day} ${b.month} ${b.year}`;
  return `${label(a)} – ${label(b)}`;
}

/** Topes guardados, ya revisados. Nunca lanza: algo roto cuenta como vacío. */
export function topesGuardados(state) {
  const saved = leerTopes(state?.settings?.topes ?? null);
  return (Array.isArray(state?.accounts?.rows) ? pruneTopesAccounts(saved,state.accounts.rows) : saved) || [];
}

function centavosGasto(txn) {
  if (!txn || isTransfer(txn) || txn.transferLeg != null) return 0;
  if (txn.section !== "variable" && txn.section !== "fijo") return 0;
  // Los registros son numéricos y se redondean por fila, igual que Mes.
  // Un importe legado negativo no aumenta el margen del tope.
  return Math.max(0, centsOf(montoRegistro(txn.amount)));
}

/** Index known dated cents and possibly relevant unresolved records once.
 * Undated rows never enter a day/week amount; their recorded month can only
 * establish whether the uncertainty might affect that period. */
function gastosPorCategoria(state, hoy, semana) {
  const ledger = Array.isArray(state?.ledger) ? state.ledger : [];
  const all = ledger.flatMap(block => Array.isArray(block?.transactions) ? block.transactions : []);
  const {duplicateTxn}=transferEvidenceLookups([],all);
  const index = new Map();
  const dayMonth = hoy.slice(0,7);
  const weekMonths = new Set(semana ? [semana.desde.slice(0,7),semana.hasta.slice(0,7)] : []);
  for (const block of ledger) {
    if (block?.month?.kind && block.month.kind !== "plan") continue;
    const {year,month}=block?.month||{};
    const monthKey=Number.isInteger(year)&&Number.isInteger(month)&&month>=1&&month<=12
      ? `${year}-${String(month).padStart(2,"0")}` : null;
    for (const txn of Array.isArray(block?.transactions) ? block.transactions : []) {
      const name=key(txn?.name);
      if (!name || isTransfer(txn) || txn.transferLeg!=null || txn.transfer_leg!=null ||
          !["fijo","variable"].includes(txn.section)) continue;
      const id=`${txn.section}:${name}`;
      const record=index.get(id)||{day:0,week:0,weekFuture:0,dayUncertain:false,weekUncertain:false};
      const date=fechaCivil(txn.date);
      const amount=exactTransferCents(txn.amount);
      const uncertain=!date||amount==null||amount<0||amount>AMOUNT_MAX*100||duplicateTxn(txn);
      if (date) {
        const known=centavosGasto(txn);
        if (date===hoy) {record.day+=known;record.dayUncertain ||= uncertain;}
        if (semana&&date>=semana.desde&&date<=semana.hasta) {
          record.week+=known;record.weekUncertain ||= uncertain;
          if (date>hoy) record.weekFuture+=known;
        }
      } else {
        // Without a trustworthy recorded month, we cannot rule out this day.
        if (!monthKey||monthKey===dayMonth) record.dayUncertain=true;
        if (semana&&(!monthKey||weekMonths.has(monthKey))) record.weekUncertain=true;
      }
      index.set(id,record);
    }
  }
  return index;
}

/** Día civil válido: no asignar un pago sin fecha o con fecha imposible a un día. */
function fechaCivil(value) {
  return validDate(value) ? value : null;
}

/**
 * Gasto sin categoría, aparte de topesHoy/totalDe. Día y semana usan la fecha
 * real de los gastos, incluso entre meses; mes usa el mes activo del presupuesto
 * e incluye los registros sin fecha. No se atribuye a ningún tope ni se escribe.
 */
export function topesSinCategoria(state, today = state?.today) {
  const hoy = fechaCivil(today);
  const semana = hoy ? semanaDe(hoy) : null;
  const activeId = state?.activeMonth?.id;
  let dia = 0, semanal = 0, mes = 0;
  for (const row of Array.isArray(state?.ledger) ? state.ledger : []) {
    if (row?.month?.kind && row.month.kind !== "plan") continue;
    for (const txn of Array.isArray(row?.transactions) ? row.transactions : []) {
      const amountCents = centavosGasto(txn);
      if (amountCents <= 0 || key(txn.name)) continue;
      if (activeId != null && row?.month?.id === activeId) mes += amountCents;
      const date = fechaCivil(txn.date);
      if (date && date === hoy) dia += amountCents;
      if (date && semana && date >= semana.desde && date <= semana.hasta) semanal += amountCents;
    }
  }
  return { dia: dia / 100, semana: semanal / 100, mes: mes / 100 };
}

function medida(tope, gastado, uncertain=false, future=0) {
  if (tope == null) return null;
  const limite = cents(tope);
  const g = cents(gastado);
  return {
    tope: limite,
    gastado: g,
    queda: cents(limite - g),
    over: !uncertain && g > limite + 0.005,
    pct: uncertain ? null : limite > 0 ? Math.min(100, Math.round((g / limite) * 100)) : g > 0 ? 100 : 0,
    ...(uncertain ? { spendProvisional:true } : {}),
    ...(future > 0 ? { futureRegistered:future } : {}),
  };
}

/** The monthly cap inherits the editable budget's unresolved records.
 * A wrong-book civil date must also not certify the active month's cap. */
function gastosMesPorConfirmar(state) {
  const active=state?.activeMonth;
  if(!active)return [];
  const ledger=Array.isArray(state?.ledger)?state.ledger.filter(row=>row?.month):[];
  const pending=new Set(movimientosPorConfirmar({...state,ledger}));
  const monthKey=Number.isInteger(active.year)&&Number.isInteger(active.month)&&active.month>=1&&active.month<=12
    ? `${active.year}-${String(active.month).padStart(2,"0")}`:null;
  for(const row of ledger){
    const selected=row.month.id===active.id;
    if(!selected&&row.month.kind!=="plan")continue;
    for(const txn of Array.isArray(row.transactions)?row.transactions:[]){
      if(!txn||isTransfer(txn)||!["fijo","variable","ahorro","deuda"].includes(txn.section)||!txn.name)continue;
      if(selected&&(txn.amount>AMOUNT_MAX||txn.transferLeg!=null||txn.transfer_leg!=null))pending.add(txn);
      if(monthKey&&validDate(txn.date)&&selected!==(txn.date.slice(0,7)===monthKey))pending.add(txn);
      if(!selected&&monthKey&&row.month.year===active.year&&row.month.month===active.month)pending.add(txn);
    }
  }
  return [...pending];
}

/**
 * Una fila por categoría que tiene algún tope (día, semana o mes):
 * { categoria, seccion, dia, semana, mes } donde cada periodo es
 * { tope, gastado, queda, over, pct } o null si no tiene tope.
 */
export function topesHoy(state, today = state?.today) {
  const hoy = fechaCivil(today);
  const semana = hoy ? semanaDe(hoy) : null;
  const rows = new Map();
  const id = (seccion, categoria) => `${seccion}:${key(categoria)}`;

  // assignToBudget entrega cada gasto a una sola línea (semanal si coincide,
  // mensual en los demás casos). Ambas asignaciones son disjuntas: para el
  // tope agregado por categoría entran todas, en centavos, una sola vez.
  const mensual = new Map();
  const pendientesMes = gastosMesPorConfirmar(state);
  for (const bar of categoryBars(state, "all")) {
    const name = String(bar.name || "").trim();
    if (!name) continue;
    const k = bar.nameProvisional ? `sin-categoria:${bar.group}` : id(bar.group, name);
    const acc = mensual.get(k) || { categoria: name, seccion: bar.group, limit: 0, spent: 0, provisional: false, spendUncertain:false };
    acc.limit += centsOf(bar.limit);
    acc.spent += centsOf(bar.spent);
    acc.provisional ||= Boolean(bar.limitProvisional);
    acc.spendUncertain ||= lineaRealPorConfirmar({name,group:bar.group,week:null},pendientesMes);
    if (bar.nameProvisional) acc.nameProvisional=true;
    mensual.set(k, acc);
  }
  for (const [k, acc] of mensual) {
    if (!(acc.limit > 0) && !acc.provisional) continue;
    rows.set(k, { categoria: acc.categoria, seccion: acc.seccion, ...(acc.nameProvisional?{nameProvisional:true}:{}), dia: null, semana: null, mes: {
      ...medida(acc.limit / 100, acc.spent / 100, acc.spendUncertain), ...(acc.provisional ? { limitProvisional: true, over: false, pct: null } : {}),
    } });
  }
  for (const tope of topesGuardados(state)) {
    const k = id(tope.seccion, tope.categoria);
    const row = rows.get(k) || { categoria: tope.categoria, seccion: tope.seccion, dia: null, semana: null, mes: null };
    row.topeDia = tope.dia;
    row.topeSemana = tope.semana;
    row.cuentaId = tope.cuentaId ?? null;
    rows.set(k, row);
  }

  const index = hoy ? gastosPorCategoria(state,hoy,semana) : new Map();
  const out = [];
  for (const row of rows.values()) {
    const entry = row.nameProvisional ? null : index.get(id(row.seccion,row.categoria));
    const { topeDia, topeSemana, ...rest } = row;
    out.push({
      ...rest,
      dia: hoy && topeDia != null ? medida(topeDia, (entry?.day||0)/100, Boolean(entry?.dayUncertain)) : null,
      semana: semana && topeSemana != null ? medida(topeSemana, (entry?.week||0)/100, Boolean(entry?.weekUncertain), (entry?.weekFuture||0)/100) : null,
    });
  }
  return out.sort((a, b) => a.categoria.localeCompare(b.categoria, "es"));
}

/** Las filas que tienen tope en ese periodo ("dia", "semana" o "mes"), las pasadas primero. */
export function topesDe(rows, periodo) {
  return (rows || [])
    .filter((row) => row[periodo])
    .sort((a, b) => Number(b[periodo].over) - Number(a[periodo].over) || b[periodo].pct - a[periodo].pct);
}

/** Totales de un periodo: suma de topes y de lo gastado en las categorías con tope. */
export function totalDe(rows, periodo) {
  const list = topesDe(rows, periodo);
  const tope = cents(list.reduce((s, row) => s + row[periodo].tope, 0));
  const gastado = cents(list.reduce((s, row) => s + row[periodo].gastado, 0));
  return { count: list.length, tope, gastado, queda: cents(tope - gastado), over: !list.some(row => row[periodo].limitProvisional || row[periodo].spendProvisional) && gastado > tope + 0.005 };
}

/**
 * Lo que se manda al guardar «Editar límites»: los topes de día y semana del
 * formulario encima de los que ya había. Una categoría con los dos vacíos se
 * quita; las que no salen en el formulario se quedan como estaban.
 */
export function topesConCambios(actuales, cambios) {
  const map = new Map();
  const id = (row) => `${row.seccion}:${key(row.categoria)}`;
  for (const row of actuales || []) map.set(id(row), { ...row });
  for (const change of cambios || []) {
    const k = id(change);
    const prev = map.get(k) || { categoria: change.categoria, seccion: change.seccion, dia: null, semana: null };
    const next = { ...prev };
    if ("dia" in change) next.dia = change.dia === "" ? null : change.dia;
    if ("semana" in change) next.semana = change.semana === "" ? null : change.semana;
    if ("cuentaId" in change) next.cuentaId = change.cuentaId === "" || change.cuentaId == null ? null : Number(change.cuentaId);
    if (next.dia == null && next.semana == null && next.cuentaId == null) map.delete(k);
    else map.set(k, next);
  }
  return [...map.values()];
}

/**
 * Nivel de una barra de categoría, igual que los topes de Hoy: pasado si se
 * pasó del límite, apretado desde el 80% usado y bien por debajo. Un gasto
 * fijo solo avisa si se pasó: pagar la renta completa es lo esperado, no
 * estar «cerca del límite». Sin límite no hay nivel (null): la barra no
 * promete nada.
 */
export function nivelBarra(bar) {
  if (!bar || bar.limitProvisional || bar.spendProvisional || bar.identityProvisional || bar.nameProvisional) return null;
  const level = expenseLimitLevel(bar.limit, bar.spent);
  return bar.group === "fijo" && level === "apretado" ? "bien" : level;
}

/**
 * Cómo se lee lo que queda, igual en Hoy, en Presupuesto por categoría y en
 * Presupuesto por cuenta: «Quedan $40» o «Pasado $30», nunca un negativo
 * suelto que se confunda con lo gastado.
 */
export function textoQueda(queda, formatear) {
  const q = cents(queda);
  return q < 0 ? `Pasado ${formatear(-q)}` : `Quedan ${formatear(q)}`;
}

/** Cuenta conectada a una categoría del presupuesto, o null. */
export function cuentaDeCategoria(state, seccion, categoria) {
  const row = topesGuardados(state).find(
    (tope) => tope.seccion === seccion && key(tope.categoria) === key(categoria),
  );
  return row?.cuentaId ?? null;
}

/**
 * Presupuesto agrupado por la cuenta de donde sale: cuánto del límite del
 * mes le toca a cada cuenta y si su saldo alcanza. Las categorías sin
 * cuenta van en una fila «Sin cuenta» al final.
 */
function saldoCuentaHoy(account) {
  const conocido = value => typeof value === "number" && Number.isFinite(value);
  // La tarjeta expresa deuda, no crédito disponible. «Otro» tampoco
  // demuestra disponibilidad de dinero. Solo banco/efectivo comprobados.
  if (!account || !["banco", "efectivo"].includes(account.kind)) return null;
  // compute() puede arrojar una cifra aunque no se haya registrado apertura.
  // Sin apertura ni saldo a hoy confirmado no usar el saldo previsto.
  if (!conocido(account.openingBalance) || !conocido(account.balanceToday)) return null;
  const scaled = account.balanceToday * 100, rounded = Math.round(scaled);
  return Number.isSafeInteger(rounded) && Math.abs(scaled - rounded) <= 1e-5 ? rounded / 100 : null;
}

export function presupuestoPorCuenta(state) {
  const accounts = state?.accounts?.rows || [];
  const byId = new Map();
  for (const a of accounts) byId.set(a.id, byId.has(a.id) ? null : a);
  const linked = new Map(topesGuardados(state).map(row => [`${row.seccion}:${key(row.categoria)}`, row.cuentaId]));
  const lookup = transferEvidenceLookups(accounts, []);
  const bars = categoryBars(state, "all");
  const cuentaPara = bar => bar.nameProvisional ? null : linked.get(`${bar.group}:${key(bar.name)}`) ?? null;
  // No full-ledger confidence scan for an unassigned budget.
  const quality = bars.some(bar => cuentaPara(bar) != null) ? calidadSaldos(state) : new Map();
  // Gastos ya anotados con fecha futura y cargados a la cuenta (AUD-023): están
  // en «gastado», pero el saldo de hoy todavía no los descontó.
  const hoy = validDate(state?.today) ? state.today : null;
  const activo = (state?.ledger || []).find((row) => row?.month?.id === state?.activeMonth?.id);
  const aFuturo = new Map();
  for (const txn of hoy && activo ? activo.transactions || [] : []) {
    if (!txn || isTransfer(txn) || txn.transferLeg != null || txn.accountId == null || !validDate(txn.date) || txn.date <= hoy) continue;
    const c = exactTransferCents(txn.amount);
    if (c == null || c <= 0) continue;
    const k = `${txn.accountId}|${txn.section}:${key(txn.name)}`;
    aFuturo.set(k, (aFuturo.get(k) || 0) + c);
  }
  const groups = new Map();
  const futureCounted = new Set();
  for (const bar of bars) {
    const cuentaId = cuentaPara(bar);
    const account = cuentaId != null ? byId.get(cuentaId) : null;
    const k = cuentaId != null ? `cuenta:${cuentaId}` : "sin-cuenta";
    const cash = account && ["banco", "efectivo"].includes(account.kind);
    const uncertain = cuentaId != null && (!account || lookup.accountFor({accountId:cuentaId}) !== account ||
      (cash && (quality.get(account.id)?.length || !validDate(state.today))));
    const row = groups.get(k) || {
      cuentaId: cuentaId ?? null,
      nombre: account?.name || (cuentaId != null ? "Cuenta vinculada por confirmar" : "Sin cuenta"),
      saldo: saldoCuentaHoy(account),
      ...(uncertain ? { saldoProvisional: true } : {}),
      limite: 0,
      gastado: 0,
      categorias: [],
    };
    const claveFuturo = cuentaId != null ? `${cuentaId}|${bar.group}:${key(bar.name)}` : null;
    const futuro = claveFuturo != null && !futureCounted.has(claveFuturo) ? aFuturo.get(claveFuturo) || 0 : 0;
    // Una categoría puede tener cuatro barras semanales; sus movimientos
    // anotados a futuro pertenecen a la cuenta/sección/categoría una sola vez.
    if (futuro > 0) {
      row.comprometido = cents((row.comprometido || 0) + futuro / 100);
      futureCounted.add(claveFuturo);
    }
    row.limite = cents(row.limite + bar.limit);
    row.gastado = cents(row.gastado + bar.spent);
    if (bar.limitProvisional) row.limitProvisional = true;
    if (!row.categorias.some((name) => key(name) === key(bar.name))) row.categorias.push(bar.name);
    groups.set(k, row);
  }
  return [...groups.values()]
    .map((row) => {
      const queda = cents(row.limite - row.gastado);
      // El límite ya pasado no implica que un saldo negativo sea suficiente.
      // Lo anotado a futuro sale del saldo antes de compararlo con lo que queda.
      const disponible = row.saldo == null ? null : cents(row.saldo - (row.comprometido || 0));
      return { ...row, queda, alcanza: row.saldo == null || row.limitProvisional || row.saldoProvisional ? null : disponible >= Math.max(0, queda) };
    })
    .sort((a, b) => (a.cuentaId == null) - (b.cuentaId == null) || b.limite - a.limite);
}
