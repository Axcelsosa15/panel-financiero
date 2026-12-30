import { upcomingBills } from "./simpleModel.js";

/**
 * «Lo próximo» de Hoy: lo que vence en los próximos 7 días (AUD-044 /
 * PF-AUDIT-034). El monto es lo que se paga, no lo que falta apartar: un
 * previsto ya apartado salía como «$0». Lo que todavía no tiene dinero va
 * antes que un previsto ya apartado; dentro de cada grupo, lo más cercano.
 * `faltaApartar` dice cuánto falta (0 si ya está apartado, null si no se sabe);
 * solo en previstos.
 */
export function nextThing(state) {
  const items = [
    ...(state.plans?.dated || []).map((plan) => {
      // Un monto ilegible sigue sin cifra (null), como en Metas: no se vuelve $0.
      const amount = plan.amount ?? null;
      const falta = plan.missing == null ? null : plan.missing;
      return { name: plan.name, amount, faltaApartar: falta, date: plan.dueDate, days: plan.days, origen: "plan" };
    }),
    ...upcomingBills(state, 7).map((bill) => ({ ...bill, origen: bill.type === "Deuda" ? "deuda" : "fijo" })),
  ].filter((item) => item.days != null && item.days <= 7);
  const apartado = (item) => item.origen === "plan" && item.faltaApartar === 0;
  items.sort((a, b) => Number(apartado(a)) - Number(apartado(b)) || a.days - b.days);
  return items[0] || null;
}

/** « · apartado» o « · faltan $X por apartar» para un previsto; nada para lo demás. */
export function notaApartado(item, money) {
  if (item?.origen !== "plan") return "";
  if (item.faltaApartar === 0) return " · apartado";
  if (item.faltaApartar > 0 && item.amount != null && item.faltaApartar < item.amount) return ` · faltan ${money(item.faltaApartar)} por apartar`;
  return "";
}
