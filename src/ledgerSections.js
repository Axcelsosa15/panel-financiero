/** Shared Mes / Semana / Día section defs (Spanish ledger). */
export const SECTIONS = [
  { id: "ingreso", title: "Ingresos", name: "Fuente", group: "ingreso" },
  { id: "fijo", title: "Gastos fijos", name: "Categoría", group: "fijo" },
  { id: "variable", title: "Gastos variables", name: "Categoría", group: "variable" },
  { id: "ahorro", title: "Ahorro", name: "Destino", group: "ahorro" },
  { id: "deuda", title: "Pago de deuda", name: "Deuda", group: "deuda" },
];

/** Filter chip for transfers (not a flow section). */
export const TRANSFER_SECTION = { id: "transferencia", title: "Transferencias", name: "Transferencia" };

export const LEDGER_MARK_LABEL = {
  transferencia: "Transferencia",
  compra_tarjeta: "Compra tarjeta",
  pago_deuda: "Pago deuda",
};

export function sectionOptions(state, section) {
  if (section.id === "deuda") return state.debts.rows.map((debt) => debt.name);
  return state.categories.filter((category) => category.group === section.group).map((category) => category.name);
}

export function resolveMonth(state, route) {
  const all = [...state.months.plan, ...state.months.history];
  const parts = route.split("/").filter(Boolean);
  const requested = Number(parts[1]);
  const current = all.find((month) => month.id === requested) || state.activeMonth || all[0];
  const ledger = state.ledger.find((item) => item.month.id === current?.id);
  return { all, current, ledger };
}
