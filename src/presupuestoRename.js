import { api } from "./api";
import { findDuplicateBudgetLine } from "../server/validation.js";
import { sameNameElsewhere } from "./presupuestoStats.js";

/** Todas las líneas del presupuesto, de todos los grupos. */
export function allBudgetLines(state) {
  const groups = state.budget || {};
  return Object.values(groups).flatMap((group) => group.lines || []);
}

const GROUP_NAMES = { fijo: "Gastos fijos", variable: "Gastos variables", ahorro: "Ahorro", deuda: "Pago de deuda" };

/** Pide el sí si el nombre ya está en otro grupo de gasto: el plan sumaría las dos líneas. */
export function confirmOtherGroup(lines, query) {
  const other = sameNameElsewhere(lines, query);
  if (!other) return true;
  return window.confirm(`«${String(query.name).trim()}» ya está en ${GROUP_NAMES[other.group]}. Con otra línea, el gasto planeado suma las dos. ¿Seguir?`);
}

/**
 * Manejador onSave para renombrar una línea del presupuesto, compartido por
 * la página completa y la vista simple: avisa si el nombre ya existe en el
 * periodo y solo guarda si la persona confirma el duplicado.
 */
export function renameBudgetLine({ state, save, line, group, week }) {
  return async (value) => {
    const next = String(value || "").trim();
    const dup = findDuplicateBudgetLine(allBudgetLines(state), {
      name: next,
      group,
      week: line.week ?? week,
      excludeId: line.id,
    });
    let allowDuplicate = false;
    if (dup) {
      if (!window.confirm(`Ya existe «${next}» en este periodo. ¿Guardar de todos modos?`)) {
        throw new Error("cancelado");
      }
      allowDuplicate = true;
    } else if (next !== line.name && !confirmOtherGroup(allBudgetLines(state), { name: next, group, excludeId: line.id })) {
      throw new Error("cancelado");
    }
    await save(() => api.patchBudget(line.id, { name: next, allowDuplicate }));
  };
}
