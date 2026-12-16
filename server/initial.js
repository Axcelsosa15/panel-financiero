/**
 * Empty household start for Pages (categories + 12 plan months).
 * Personal workbook goldens stay in seed-data.json for SQLite / verify*.
 */
import seedEmpty from "./seed-empty.json" with { type: "json" };
import { monthLabel } from "./finance.js";

export function initialData(today = new Date()) {
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth() + index, 1);
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    return {
      label: monthLabel(year, month),
      year,
      month,
      kind: "plan",
      sortOrder: index + 1,
    };
  });
  return { ...structuredClone(seedEmpty), months };
}
