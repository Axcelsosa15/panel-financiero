// Lista de datos que faltan en la Guía, cada uno con el lugar donde se arregla.

const BUDGET_GROUPS = [
  ["ingreso", "ingresos"],
  ["variable", "variables"],
  ["ahorro", "ahorro"],
  ["deuda", "pago de deuda"],
];

function names(rows) {
  return rows.map((row) => row.name).join(", ");
}

export function collectGaps(state) {
  const gaps = [];
  const debts = state?.debts?.rows || [];
  const budget = state?.budget || {};
  const incomplete = debts.filter((debt) => debt.incomplete);
  if (incomplete.length) {
    gaps.push({
      key: "deudas",
      text: `Pasivos incompletos: ${names(incomplete)}. Les falta saldo, interés, pago mínimo o día límite.`,
      href: "#/deudas",
      link: "Completar en Pasivos",
    });
  }
  const noDue = (budget.fijo?.lines || []).filter((line) => line.dueDay == null);
  if (noDue.length) {
    gaps.push({
      key: "fijo-dia",
      text: `Gastos fijos sin día de pago: ${names(noDue)}.`,
      href: "#/presupuesto",
      link: "Poner el día en Presupuesto",
    });
  }
  for (const [group, title] of BUDGET_GROUPS) {
    if ((budget[group]?.lines || []).length === 0) {
      gaps.push({
        key: `vacio-${group}`,
        text: `El presupuesto de ${title} está vacío.`,
        href: "#/presupuesto",
        link: "Abrir Presupuesto",
      });
    }
  }
  if (state?.settings?.emergencyFund == null) {
    gaps.push({
      key: "emergencia",
      text: "El fondo de emergencia está vacío. Se llena en Movimientos.",
      href: "#/mes",
      link: "Abrir Mes",
    });
  }
  if ((state?.dashboard?.income || 0) === 0) {
    gaps.push({
      key: "ingresos",
      text: `El mes en uso (${state?.activeMonth?.label || "—"}) todavía no tiene ingresos.`,
      href: "#/mes",
      link: "Anotar un ingreso",
    });
  }
  return gaps;
}

// Por qué el botón «Importar» está apagado, o null si se puede usar.
export function importBlocker({ replaceAll, fileName }) {
  if (!fileName) return "Primero elige el archivo JSON.";
  if (!replaceAll) return "Marca «Reemplazar todo» para poder importar.";
  return null;
}
