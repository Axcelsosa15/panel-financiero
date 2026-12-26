import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { normalizeBankDirectory } from "./bankDirectory.js";
import { buildAccountTree, moverCuentaDeBanco, montoTarjeta, filtrarArbol, leerCerrados, guardarCerrados, CERRADOS_KEY, SIN_BANCO } from "../src/pages/estructuraCuentas.js";

// Estructura de cuentas: Tipo > Banco > Cuenta > Tarjeta, leída de lo que ya existe.
const today = new Date(2026, 11, 25);
const acc = (id, name, kind, openingBalance) => ({ id, name, kind, openingBalance, sortOrder: id });

function stateOf(mutate) {
  const model = seedToModel(initialData(today));
  model.months = [{ id: 1, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 1 }];
  model.txns = [];
  model.accounts = [
    acc(1, "Cheques QA", "banco", 100.01),
    acc(2, "Efectivo QA", "efectivo", 10.02),
    acc(3, "Tarjeta QA", "tarjeta", 30.04),
    acc(4, "Otro QA", "otro", 0.3),
    acc(5, "Ahorro banco QA", "banco", null),
  ];
  model.debts = [];
  model.savings = [];
  model.investmentAccounts = [];
  model.investments = [];
  model.propEvals = [];
  model.settings.bankDirectory = {
    version: 1,
    institutions: [{ id: "inst-b", name: "Banco B" }, { id: "inst-a", name: "Banco A" }],
    assignments: [{ accountId: 1, institutionId: "inst-a" }, { accountId: 3, institutionId: "inst-a" }, { accountId: 5, institutionId: "inst-b" }],
    cards: [{ id: "card-debito", name: "Débito diario", accountId: 1 }],
  };
  mutate?.(model);
  return { ...compute(model, today), settings: model.settings };
}

const group = (tree, id) => tree.groups.find(g => g.id === id);

{
  const tree = buildAccountTree(stateOf());
  assert.deepEqual(tree.groups.map(g => g.id), ["disponible", "tarjetas", "deudas", "ahorro", "fondeo"], "cinco tipos, siempre en el mismo orden");
  const disponible = group(tree, "disponible");
  // Bancos en orden alfabético, «Sin banco» al final.
  assert.deepEqual(disponible.banks.map(b => b.name), ["Banco A", "Banco B", "Sin banco"]);
  assert.deepEqual(disponible.banks.at(-1).accounts.map(a => a.name), ["Efectivo QA", "Otro QA"], "otro cuenta como dinero disponible, igual que en Saldo sin tarjetas");
  assert.equal(disponible.banks[0].accounts[0].cards[0].name, "Débito diario", "el alias de tarjeta cuelga de su cuenta");
  // Total en centavos: 100.01 + 10.02 + 0.30; la cuenta sin saldo inicial no suma.
  assert.equal(disponible.total.cents, 11033);
  assert.equal(disponible.count, 4);
  const tarjetas = group(tree, "tarjetas");
  assert.equal(tarjetas.banks[0].name, "Banco A");
  assert.equal(tarjetas.total.cents, 3004);
  assert.equal(tarjetas.note, undefined, "sin deudas de tarjeta, no hay aviso de duplicado");
  assert.equal(group(tree, "deudas").count, 0);
  assert.equal(group(tree, "fondeo").total.cents, null, "el fondeo no se suma como dinero");
}

{
  // Una tarjeta como cuenta y como deuda: el grupo avisa y no suma las dos.
  const tree = buildAccountTree(stateOf(model => {
    model.debts = [
      { id: 1, name: "Tarjeta QA", debtType: "Tarjeta", currentBalance: 30.04, originalBalance: 50, apr: 0.2, minPayment: 25, dueDay: 5, sortOrder: 1 },
      { id: 2, name: "Préstamo QA", debtType: "Personal", currentBalance: 1200.5, originalBalance: 2000, apr: 0.1, minPayment: 80, dueDay: 12, sortOrder: 2 },
    ];
    model.savings = [{ id: 1, name: "Fondo QA", balance: 400.4, apr: null, sortOrder: 1 }];
    model.propEvals = [{ id: 1, firmName: "Firma QA", label: "50K", status: "Activa", cost: 150, sortOrder: 1 }];
  }));
  const tarjetas = group(tree, "tarjetas");
  assert.equal(tarjetas.items.length, 1);
  assert.equal(tarjetas.items[0].source, "Pasivos");
  assert.equal(tarjetas.total.cents, null, "no suma dos veces la misma tarjeta");
  assert.match(tarjetas.note, /dos veces/);
  const deudas = group(tree, "deudas");
  assert.deepEqual(deudas.items.map(i => i.name), ["Préstamo QA"]);
  assert.equal(deudas.total.cents, 120050);
  assert.equal(group(tree, "ahorro").total.cents, 40040);
  assert.equal(group(tree, "fondeo").items[0].name, "Firma QA · 50K");
  assert.equal(group(tree, "fondeo").items[0].amount, null, "el costo del fondeo no aparece como saldo");
}

{
  // Sin Mapa bancario: todo cae en «Sin banco» y no truena.
  const tree = buildAccountTree(stateOf(model => { delete model.settings.bankDirectory; }));
  assert.deepEqual(group(tree, "disponible").banks.map(b => b.name), ["Sin banco"]);
  assert.equal(tree.institutions.length, 0);
  // Un estado vacío tampoco truena.
  const empty = buildAccountTree({});
  assert.equal(empty.groups.every(g => g.count === 0), true);
}

{
  // Mover de banco solo cambia la asignación de esa cuenta y sigue siendo un mapa válido.
  const state = stateOf();
  const accounts = state.accounts.rows;
  const before = state.settings.bankDirectory;
  const moved = normalizeBankDirectory(moverCuentaDeBanco(before, 1, "inst-b"), accounts);
  assert.deepEqual(moved.assignments.find(a => a.accountId === 1), { accountId: 1, institutionId: "inst-b" });
  assert.equal(moved.assignments.length, before.assignments.length);
  assert.deepEqual(moved.cards, normalizeBankDirectory(before).cards, "los alias no se tocan");
  const loose = normalizeBankDirectory(moverCuentaDeBanco(before, 1, SIN_BANCO), accounts);
  assert.equal(loose.assignments.some(a => a.accountId === 1), false);
  assert.deepEqual(before.assignments[0], { accountId: 1, institutionId: "inst-a" }, "no muta el mapa original");
  // Sin mapa previo, crea uno vacío válido.
  const fresh = normalizeBankDirectory(moverCuentaDeBanco(null, 1, SIN_BANCO), accounts);
  assert.deepEqual(fresh, { version: 1, institutions: [], assignments: [], cards: [] });
}

{
  // Tarjetas: lo que se debe va en positivo; un saldo negativo es dinero a favor, no «−$5 debes».
  assert.deepEqual(montoTarjeta(30.04), { text: "$30.04", note: "debes" });
  assert.deepEqual(montoTarjeta(-12.5), { text: "$12.50", note: "a favor" });
  assert.deepEqual(montoTarjeta(0), { text: "$0", note: "debes" });
  assert.equal(montoTarjeta(null), null);
  assert.equal(montoTarjeta("x"), null);
}

{
  // Buscar: por cuenta, banco o alias, sin acentos ni mayúsculas; sin búsqueda, el árbol queda igual.
  const tree = buildAccountTree(stateOf());
  assert.equal(filtrarArbol(tree, "  "), tree);
  const byAlias = filtrarArbol(tree, "DEBITO");
  assert.equal(byAlias.matches, 1);
  assert.deepEqual(byAlias.groups.find(g => g.id === "disponible").banks.map(b => b.accounts.map(a => a.name)), [["Cheques QA"]]);
  const byBank = filtrarArbol(tree, "banco a");
  assert.deepEqual(byBank.groups.flatMap(g => g.banks.flatMap(b => b.accounts.map(a => a.name))), ["Cheques QA", "Tarjeta QA"], "el banco trae todas sus cuentas");
  assert.equal(filtrarArbol(tree, "zzz").matches, 0);
  // El grupo y el tipo también cuentan: «tarjetas» trae el grupo entero y «otra cuenta» las cuentas de ese tipo.
  const byGroup = filtrarArbol(tree, "TARJETAS");
  assert.equal(byGroup.groups.find(g => g.id === "tarjetas").matches, tree.groups.find(g => g.id === "tarjetas").count);
  assert.deepEqual(byGroup.groups.find(g => g.id === "tarjetas").banks, tree.groups.find(g => g.id === "tarjetas").banks);
  assert.equal(byGroup.groups.find(g => g.id === "disponible").matches, 0);
  const byKind = filtrarArbol(tree, "otra cuenta");
  assert.deepEqual(byKind.groups.flatMap(g => g.banks.flatMap(b => b.accounts.map(a => a.name))), ["Otro QA"], "busca por el tipo que se ve en la fila");
  assert.equal(byBank.groups.find(g => g.id === "disponible").total.cents, tree.groups.find(g => g.id === "disponible").total.cents, "los totales no cambian al buscar");
}

{
  // Grupos cerrados: solo ids conocidos, y un almacenamiento roto no truena.
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  assert.deepEqual(leerCerrados(storage), []);
  guardarCerrados(["tarjetas", "tarjetas", "fondeo"], storage);
  assert.deepEqual(leerCerrados(storage), ["tarjetas", "fondeo"]);
  mem.set(CERRADOS_KEY, JSON.stringify(["tarjetas", "inventado"]));
  assert.deepEqual(leerCerrados(storage), ["tarjetas"]);
  mem.set(CERRADOS_KEY, "{roto");
  assert.deepEqual(leerCerrados(storage), []);
  guardarCerrados(["tarjetas"], { setItem() { throw new Error("lleno"); } });
}

console.log("verify-estructura-cuentas: OK");
