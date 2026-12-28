/**
 * Salud de los datos: junta las revisiones que ya existían dispersas.
 * Solo lectura: no corrige, no borra y no cambia cálculos.
 */
import {
  brokenPlanPayments,
  duplicateBudgetLines,
  loosePaymentsRepeatingMonth,
  orphanedAfterDelete,
  unmatchedLedgerNames,
} from "../server/ledgerRules.js";
import { reconciliationIndex } from "./reconciliation.js";

const DUPLICATE_PREVIEW = 24;

function monthHref(txn) {
  const monthId = txn.monthId;
  return monthId != null ? `#/mes/${monthId}#mov-${txn.id}` : `#/detalle#mov-${txn.id}`;
}

function pushGroup(groups, seen, group) {
  const items = [];
  for (const item of group.items) {
    if (!item?.key || seen.has(item.key)) continue;
    seen.add(item.key);
    items.push(item);
  }
  if (!items.length) return;
  groups.push({ ...group, count: group.totalCount ?? items.length, items, href: items[0].href });
}

/**
 * @returns {{ total: number, groups: Array<{ id: string, title: string, count: number, explain: string, href: string, items: Array<{ key: string, text: string, href: string, link: string }> }> }}
 */
export function collectDataHealth(state, {duplicateLimit = DUPLICATE_PREVIEW} = {}) {
  const groups = [];
  const seen = new Set();
  const recon = reconciliationIndex(state || {});

  const incomplete = (state?.debts?.rows || []).filter((debt) => debt.incomplete);
  pushGroup(groups, seen, {
    id: "deudas-incompletas",
    title: "Deudas incompletas",
    explain: "Les falta saldo, interés, pago mínimo o día límite, así que el plan de deudas queda a medias.",
    items: incomplete.map((debt) => ({
      key: `incomplete-debt:${debt.id}`,
      text: debt.name || "Deuda sin nombre",
      href: `#/deudas#deuda-${debt.id}`,
      link: "Completar en Pasivos",
    })),
  });

  pushGroup(groups, seen, {
    id: "duplicados",
    title: "Posibles duplicados",
    explain: "El contador indica pares posibles, no movimientos duplicados confirmados. Coinciden en fecha, nombre, monto y sección; tú decides en Conciliación.",
    totalCount: recon.duplicateCount,
    items: recon.page("duplicate", 0, duplicateLimit).map(([a, b]) => ({
      key: `duplicate:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`,
      text: `${a.name || "Sin nombre"} · #${a.id} y #${b.id}`,
      href: "#/detalle#duplicados",
      link: "Revisar en Conciliación",
    })),
  });

  pushGroup(groups, seen, {
    id: "sin-cuenta",
    title: "Movimientos sin cuenta",
    explain: "Tienen monto pero ninguna cuenta válida, así que no entran en los saldos.",
    items: recon.withoutAccount.map((txn) => ({
      key: `missing-account:${txn.id}`,
      text: `${txn.name || "Sin nombre"} · #${txn.id}`,
      href: "#/detalle#sin-cuenta",
      link: "Asignar cuenta",
    })),
  });

  pushGroup(groups, seen, {
    id: "sin-fecha",
    title: "Movimientos sin fecha",
    explain: "Tienen monto pero no se pueden ubicar en el calendario.",
    items: recon.withoutDate.map((txn) => ({
      key: `missing-date:${txn.id}`,
      text: `${txn.name || "Sin nombre"} · #${txn.id}`,
      href: "#/detalle#sin-fecha",
      link: "Poner fecha",
    })),
  });

  const unmatched = unmatchedLedgerNames(state);
  pushGroup(groups, seen, {
    id: "nombres",
    title: "Nombres que no coinciden",
    explain: "El nombre no es el de ninguna categoría ni deuda, así que ese movimiento no suma ahí.",
    items: unmatched.map((txn) => ({
      key: `unmatched:${txn.id}`,
      text: `${txn.name} · #${txn.id}`,
      href: monthHref(txn),
      link: "Corregir nombre",
    })),
  });

  pushGroup(groups, seen, {
    id: "presupuesto-duplicado",
    title: "Líneas de presupuesto duplicadas",
    explain: "Hay más de una línea con el mismo grupo, nombre y semana.",
    items: duplicateBudgetLines(state).map((line) => ({
      key: `dup-budget:${line.id}`,
      text: `${line.name} · ${line.group}${line.week ? ` · semana ${line.week}` : ""}`,
      href: `#/presupuesto#budget-line-${line.id}`,
      link: "Abrir Presupuesto",
    })),
  });

  const loose = loosePaymentsRepeatingMonth(state);
  const loosePaymentIds = new Set(loose.map((row) => row.payment.id));
  pushGroup(groups, seen, {
    id: "pagos-sueltos",
    title: "Pagos sueltos repetidos",
    explain: "Un pago suelto repite un pago de deuda que ya está en el mes, y el total pagado puede contar dos veces.",
    items: loose.map(({ payment, txn }) => ({
      key: `loose-payment:${payment.id}`,
      text: `${payment.debtName} · ${payment.date} · movimiento #${txn.id}`,
      href: "#/deudas",
      link: "Revisar en Pasivos",
    })),
  });

  const orphans = orphanedAfterDelete(state).filter((row) => {
    if (row.kind === "payment" && loosePaymentIds.has(row.id)) return false;
    return true;
  });
  pushGroup(groups, seen, {
    id: "huerfanos",
    title: "Huérfanos al borrar categorías o deudas",
    explain: "Quedó una línea, un pago suelto o un previsto con un nombre que ya no está en la lista.",
    items: orphans.map((row) => {
      if (row.kind === "budget") {
        return {
          key: `orphan-budget:${row.id}`,
          text: `Presupuesto · ${row.name}`,
          href: `#/presupuesto#budget-line-${row.id}`,
          link: "Abrir Presupuesto",
        };
      }
      if (row.kind === "payment") {
        return {
          key: `orphan-payment:${row.id}`,
          text: `Pago suelto · ${row.name}`,
          href: "#/deudas",
          link: "Revisar en Pasivos",
        };
      }
      return {
        key: `orphan-plan:${row.id}`,
        text: `Previsto · ${row.plan?.name || row.name}`,
        href: `#/metas#plan-${row.id}`,
        link: "Abrir previsto",
      };
    }),
  });

  pushGroup(groups, seen, {
    id: "planes-rotos",
    title: "Planes pagados con enlace roto",
    explain: "El previsto sigue marcado como pagado, pero el movimiento al que apuntaba ya no está.",
    items: brokenPlanPayments(state).map((plan) => ({
      key: `broken-plan:${plan.id}`,
      text: plan.name || `Previsto #${plan.id}`,
      href: `#/metas#plan-${plan.id}`,
      link: "Abrir previsto",
    })),
  });

  return {
    total: groups.reduce((sum, group) => sum + group.count, 0),
    groups,
  };
}

export function dataHealthIssueKeys(state) {
  // Explicit full enumeration for diagnostics; the interactive summary never calls this.
  return collectDataHealth(state, {duplicateLimit: Infinity}).groups.flatMap((group) => group.items.map((item) => item.key));
}
