import {numericIdentityIndex,uniqueNumericIdentity,numericIdentityKey} from "../../server/debtAccountLink.js";
import { balanceHoy } from "../cuentasStats.js";
import { money } from "../format.js";
import { presentationKey } from "../master/presentationStorage.js";

/**
 * Árbol de cuentas para Patrimonio > Cuentas: Tipo > Banco > Cuenta > Tarjeta.
 *
 * Solo lee lo que ya existe; no guarda nada ni calcula saldos nuevos.
 * - Tipo: el `kind` de cada cuenta, más deudas, ahorros, inversiones y fondeo.
 * - Banco: las instituciones del Mapa bancario (`settings.bankDirectory`).
 * - Tarjeta: los alias del Mapa bancario (solo nombre, nunca números).
 * - Una deuda de Pasivos ligada a una tarjeta (`debt.accountId`) cuelga de esa
 *   tarjeta y ya no sale aparte: así cada tarjeta se ve y se suma una sola vez.
 *
 * Los saldos salen de las mismas filas que ya pinta la página y se suman en
 * centavos enteros para no arrastrar decimales.
 */

export const GRUPOS = [
  { id: "disponible", label: "Dinero disponible", hint: "Banco, efectivo y otras cuentas: suman a tu dinero de hoy", addKind: "banco" },
  { id: "tarjetas", label: "Tarjetas", hint: "Lo que debes en cada tarjeta", addKind: "tarjeta" },
  { id: "deudas", label: "Préstamos y otras deudas", hint: "Se manejan en Pasivos", href: "#/deudas", addLabel: "Agregar en Pasivos" },
  { id: "ahorro", label: "Ahorro e inversión", hint: "Se manejan en Capital", href: "#/equity", addLabel: "Agregar en Capital" },
  { id: "fondeo", label: "Fondeo", hint: "Evaluaciones de cuentas de fondeo", href: "#/prop-firms", addLabel: "Agregar en Fondeo" },
];

export const SIN_BANCO = "__sin-banco";

const cents = value => {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

/** Suma en centavos; null si ninguna fila tiene saldo. `partial` si faltó alguna. */
function total(rows, pick) {
  let sum = 0, known = 0;
  for (const row of rows) {
    const c = cents(pick(row));
    if (c == null) continue;
    sum += c; known += 1;
  }
  return { cents: known ? sum : null, partial: known > 0 && known < rows.length };
}

const esTarjetaDeuda = debt => /tarjeta/i.test(String(debt?.debtType || ""));

function directory(state) {
  const dir = state?.settings?.bankDirectory;
  return {
    institutions: Array.isArray(dir?.institutions) ? dir.institutions : [],
    assignments: Array.isArray(dir?.assignments) ? dir.assignments : [],
    cards: Array.isArray(dir?.cards) ? dir.cards : [],
  };
}

/**
 * Agrupa las cuentas de un tipo por banco, en orden alfabético; «Sin banco» al final.
 * @param {any[]} accounts
 * @param {{institutions:any[],assignments:any[],cards:any[]}} dir
 * @param {(account: any) => any} [debtOf] deuda de Pasivos ligada a cada cuenta, si hay
 */
function porBanco(accounts, dir, debtOf = () => null) {
  // Una tarjeta ligada tiene dos saldos: el de Cuentas (lo que debes según tus
  // movimientos) y el de Pasivos (lo que anotaste en la deuda). Si no son iguales,
  // uno de los dos está viejo: se dice cuánto difieren, sin elegir cuál vale.
  const conCuadre = (debt, account) => {
    if (!debt) return null;
    const card = cents(balanceHoy(account)), owed = cents(debt.amount);
    if (card == null || owed == null || card === owed) return { ...debt, cuadre: null };
    return { ...debt, cuadre: { cuentasCents: card, pasivosCents: owed, diffCents: Math.abs(card - owed) } };
  };
  const bankOf = new Map(dir.assignments.map(row => [row.accountId, row.institutionId]));
  const known = new Set(dir.institutions.map(row => row.id));
  const banks = [...dir.institutions]
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "es", { sensitivity: "base" }))
    .map(inst => ({ id: inst.id, name: inst.name, accounts: [] }));
  const byId = new Map(banks.map(bank => [bank.id, bank]));
  const loose = { id: SIN_BANCO, name: "Sin banco", accounts: [] };
  for (const account of accounts) {
    const instId = bankOf.get(account.id);
    const row = { ...account, institutionId: known.has(instId) ? instId : null, cards: dir.cards.filter(card => card.accountId === account.id), debt: conCuadre(debtOf(account), account) };
    (known.has(instId) ? byId.get(instId) : loose).accounts.push(row);
  }
  return [...banks, loose]
    .filter(bank => bank.accounts.length)
    .map(bank => ({ ...bank, total: total(bank.accounts, balanceHoy) }));
}

/**
 * @returns {{groups: Array<{id:string,label:string,hint:string,href?:string,addKind?:string,addLabel?:string,
 *   banks:Array, items:Array, total:{cents:number|null,partial:boolean}, count:number, note?:string}>,
 *   institutions:Array<{id:string,name:string}>, accountCount:number, freeCards:Array<{id:number,name:string}>}}
 */
export function buildAccountTree(state) {
  const accounts = state?.accounts?.rows || [];
  const dir = directory(state);
  const debts = state?.debts?.rows || [];
  const savings = state?.savings?.rows || [];
  const invest = state?.investments?.accounts?.rows || [];
  const props = state?.propFirms?.rows || [];

  const kindOf = account => account.kind || "otro";
  const disponible = accounts.filter(account => kindOf(account) !== "tarjeta");
  const tarjetas = accounts.filter(account => kindOf(account) === "tarjeta");
  const accountIndex=numericIdentityIndex(accounts),debtIndex=numericIdentityIndex(debts);
  const accountValid=a=>uniqueNumericIdentity(accountIndex,a.id)===a;
  const debtValid=d=>uniqueNumericIdentity(debtIndex,d.id)===d;
  const linkAllowed=debt=>debtValid(debt)&&(!accountIndex.has(numericIdentityKey(debt.accountId))||!!uniqueNumericIdentity(accountIndex,numericIdentityKey(debt.accountId)));
  const debtItem = debt => ({ identityValid:debtValid(debt), linkAllowed:linkAllowed(debt), id: "debt-" + debt.id, debtId: debt.id, name: debt.name || "Deuda sin nombre", detail: debt.debtType || "Deuda", amount: debt.currentBalance ?? null, minPayment: debt.minPayment ?? null, href: "#/deudas", source: "Pasivos" });
  // Solo cuenta la liga si apunta a una tarjeta que existe; si no, la deuda sale aparte como antes.
  const cardIds = new Set(tarjetas.filter(accountValid).map(account => account.id));
  const allCardKeys=new Set(tarjetas.map(a=>numericIdentityKey(a.id)).filter(id=>id!=null));
  const claims=new Map();for(const debt of debts){const id=numericIdentityKey(debt.accountId);if(id!=null)claims.set(id,(claims.get(id)||0)+1);}
  let ambiguousLink=false;
  const linked = new Map(), loose = [];
  for (const debt of debts) {
    if (debtValid(debt)&&cardIds.has(debt.accountId)&&claims.get(debt.accountId)===1) linked.set(debt.accountId, debtItem(debt));
    else {loose.push(debt);if(allCardKeys.has(numericIdentityKey(debt.accountId)))ambiguousLink=true;}
  }
  const cardDebts = loose.filter(esTarjetaDeuda).map(debtItem);
  const otherDebtRows = loose.filter(debt => !esTarjetaDeuda(debt));
  const otherDebts = otherDebtRows.map(debtItem);
  // A rejected card link can leave a debt in another group. That group must
  // not certify either duplicate identities or the same liability twice.
  const ambiguousOtherDebt = otherDebts.some(item => !item.identityValid) || otherDebtRows.some(debt => allCardKeys.has(numericIdentityKey(debt.accountId)));
  const freeCards = tarjetas.filter(account => accountValid(account)&&!claims.has(account.id)).map(account => ({ id: account.id, name: account.name }));
  const ahorro = [
    ...savings.map(row => ({ id: "saving-" + row.id, name: row.name || "Ahorro sin nombre", detail: "Ahorro", amount: row.balance ?? null, href: "#/equity", source: "Capital" })),
    ...invest.map(row => ({ id: "invest-" + row.id, name: row.name || "Inversión sin nombre", detail: row.count ? `Inversión · ${row.count} ${row.count === 1 ? "posición" : "posiciones"}` : "Inversión", amount: row.totalValue ?? null, href: "#/equity", source: "Capital" })),
  ];
  // El fondeo guarda lo que costó, no dinero que tengas: no se suma.
  const fondeo = props.map(row => ({ id: "prop-" + row.id, name: [row.firmName, row.label].filter(Boolean).join(" · ") || "Evaluación", detail: row.status || "Fondeo", amount: null, href: "#/prop-firms", source: "Fondeo" }));

  const build = (spec, { banks = [], items = [] }) => {
    const bankAccounts = banks.flatMap(bank => bank.accounts);
    const t = total([...bankAccounts.map(a => ({ v: balanceHoy(a) })), ...items.map(i => ({ v: i.amount }))], row => row.v);
    return { ...spec, banks, items, total: t, count: bankAccounts.length + items.length };
  };

  const groups = [
    build(GRUPOS[0], { banks: porBanco(disponible, dir) }),
    (() => {
      const group = build(GRUPOS[1], { banks: porBanco(tarjetas, dir, account => accountValid(account)?linked.get(account.id) || null:null), items: cardDebts });
      if(ambiguousLink||tarjetas.some(a=>!accountValid(a))||cardDebts.some(item=>!item.identityValid))return {...group,total:{cents:null,partial:false},note:"Identidad de tarjeta o deuda por confirmar. No se suma ni se liga una cuenta ambigua."};
      // Una misma tarjeta puede estar como cuenta y como deuda en Pasivos.
      // Mientras quede alguna tarjeta de Cuentas sin ligar, sumar las dos podría contarla
      // dos veces. Si todas ya tienen su deuda, las deudas sueltas son tarjetas que no están
      // en Cuentas: no se repiten y sí se suman.
      if (cardDebts.length && tarjetas.some(account => !linked.has(account.id))) return { ...group, total: { cents: null, partial: false }, note: "Una tarjeta puede salir dos veces: como cuenta y como deuda en Pasivos. Liga cada deuda a su tarjeta para ver el total." };
      const noCuadran = group.banks.flatMap(bank => bank.accounts).filter(account => account.debt?.cuadre).length;
      if (noCuadran) return { ...group, note: `${noCuadran === 1 ? "1 tarjeta no cuadra" : `${noCuadran} tarjetas no cuadran`} con su deuda en Pasivos. El total usa el saldo de Cuentas.` };
      return group;
    })(),
    (() => {
      const group = build(GRUPOS[2], { items: otherDebts });
      return ambiguousOtherDebt ? { ...group, total: { cents: null, partial: false }, note: "Identidad de deuda o vínculo de tarjeta por confirmar. No se suma una obligación ambigua." } : group;
    })(),
    build(GRUPOS[3], { items: ahorro }),
    { ...build(GRUPOS[4], { items: fondeo }), total: { cents: null, partial: false } },
  ];
  const institutions = [...dir.institutions].sort((a, b) => String(a.name).localeCompare(String(b.name), "es", { sensitivity: "base" }));
  return { groups, institutions, accountCount: accounts.length, freeCards };
}

/** Nuevo mapa bancario con la cuenta movida a otro banco (o sin banco). No toca nada más. */
export function moverCuentaDeBanco(bankDirectory, accountId, institutionId) {
  const dir = bankDirectory && typeof bankDirectory === "object"
    ? structuredClone(bankDirectory)
    : { version: 1, institutions: [], assignments: [], cards: [] };
  dir.assignments = (dir.assignments || []).filter(row => row.accountId !== accountId);
  if (institutionId && institutionId !== SIN_BANCO) dir.assignments.push({ accountId, institutionId });
  return dir;
}

/**
 * Lo que se debe en una tarjeta se guarda en positivo. Un saldo negativo es dinero a
 * favor (pagaste de más o te devolvieron), y se dice así en vez de «−$5 debes».
 * @returns {{text:string,note:"debes"|"a favor"}|null}
 */
export function montoTarjeta(value) {
  const n = Number(value);
  if (value == null || value === "" || !Number.isFinite(n)) return null;
  return n < 0 ? { text: money(-n), note: "a favor" } : { text: money(n), note: "debes" };
}

const sinAcentos = value => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/** Nombre del tipo de cuenta, el mismo que se ve en cada fila. */
export const KIND_LABEL = { efectivo: "Efectivo", banco: "Banco", tarjeta: "Tarjeta", otro: "Otra cuenta" };

/**
 * Filtra el árbol por texto: nombre de la cuenta o deuda, tipo, banco, alias de
 * tarjeta o deuda ligada, sin importar acentos ni mayúsculas. Si coincide el
 * grupo («tarjetas») o el banco, se quedan todas sus cuentas. Los totales no se
 * recalculan: siguen siendo los del grupo.
 */
export function filtrarArbol(tree, query) {
  const q = sinAcentos(query);
  if (!q) return tree;
  const has = (...values) => values.some(value => sinAcentos(value).includes(q));
  const groups = tree.groups.map(group => {
    if (has(group.label)) return { ...group, matches: group.count };
    const banks = group.banks.map(bank => has(bank.name) ? bank : {
      ...bank,
      accounts: bank.accounts.filter(account => has(account.name, KIND_LABEL[account.kind || "otro"], account.debt?.name, ...account.cards.map(card => card.name))),
    }).filter(bank => bank.accounts.length);
    const items = group.items.filter(item => has(item.name, item.detail));
    return { ...group, banks, items, matches: banks.reduce((n, bank) => n + bank.accounts.length, 0) + items.length };
  });
  return { ...tree, groups, filtered: true, matches: groups.reduce((n, group) => n + group.matches, 0) };
}

/** Cuántos registros hacen falta para que el buscador valga la pena. */
export const BUSCAR_DESDE = 8;

/** Grupos que la persona cerró en este aparato. Solo presentación: no entra al hogar ni se sincroniza. */
export const CERRADOS_KEY = "panel-financiero-estructura-cerrados-v1";
export function leerCerrados(storage = globalThis.localStorage, scope = "actual") {
  try {
    // The old preference was global. Preserve it as the initial Patrimonial
    // presentation until the person explicitly saves or toggles that design.
    const saved = storage?.getItem(presentationKey(CERRADOS_KEY,scope));
    const fallback = scope === "patrimonial" && saved == null ? storage?.getItem(CERRADOS_KEY) : null;
    const raw = JSON.parse(saved ?? fallback ?? "[]");
    const ids = new Set(GRUPOS.map(group => group.id));
    return Array.isArray(raw) ? [...new Set(raw.filter(id => ids.has(id)))] : [];
  } catch { return []; }
}
export function guardarCerrados(ids, storage = globalThis.localStorage, scope = "actual") {
  try { storage?.setItem(presentationKey(CERRADOS_KEY,scope), JSON.stringify([...new Set(ids)])); } catch { /* almacenamiento lleno o bloqueado: solo se pierde la preferencia */ }
}
