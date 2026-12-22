import { api } from "./api";
import { findDuplicateBudgetLine } from "../server/validation.js";

/** Todas las líneas del presupuesto, de todos los grupos. */
export function allBudgetLines(state) {
  const groups = state.budget || {};
  return Object.values(groups).flatMap((group) => group.lines || []);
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
    }
    await save(() => api.patchBudget(line.id, { name: value, allowDuplicate }));
  };
}
