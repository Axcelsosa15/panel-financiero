import seed from "./seed-data.json" with { type: "json" };
import { monthLabel } from "./finance.js";

export function initialData(today = new Date()) {
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth() + index, 1);
    const year = date.getFullYear(), month = date.getMonth() + 1;
    return { label: monthLabel(year, month), year, month, kind: "plan", sortOrder: index + 1 };
  });
  return { ...structuredClone(seed), months };
}
