import { cuenta, money } from "./format";
import { linesTotals, missingDueDay, weeklyLinesOf } from "./presupuestoStats";

/**
 * Avisos de un grupo del presupuesto, iguales en Límites por semana y en la
 * vista clásica: líneas sin monto, gastos fijos sin día (no salen en Próximos)
 * y, en la vista de Mes, las líneas que viven en una semana y por eso no
 * aparecen en esta tabla.
 */
export default function PresupuestoAvisos({ group, bucketLines, allLines, selectedWeek, proximosHref, weekHref }) {
  const totals = linesTotals(bucketLines);
  const noDay = group === "fijo" ? missingDueDay(bucketLines) : [];
  const weekly = selectedWeek == null ? weeklyLinesOf(allLines) : [];
  if (!totals.withoutPlan && !totals.provisional && !noDay.length && !weekly.length) return null;
  return (
    <ul className="budget-notes">
      {totals.withoutPlan ? (
        <li>{cuenta(totals.withoutPlan, "línea no tiene", "líneas no tienen")} monto planeado: escribe cuánto esperas en la columna Plan.</li>
      ) : null}
      {totals.provisional ? <li>{cuenta(totals.provisional, "monto del plan por confirmar", "montos del plan por confirmar")}: revisa la columna Plan. Total provisional.</li> : null}
      {noDay.length ? (
        <li>
          {noDay.length === 1 ? `«${noDay[0].name}» no tiene día de pago: no sale en ` : `${noDay.length} gastos fijos no tienen día de pago: no salen en `}<a href={proximosHref}>Próximos</a>.
        </li>
      ) : null}
      {weekly.length ? (
        <li>
          {"También hay líneas por semana que no se ven aquí: "}
          {weekly.map((item, index) => (
            <span key={item.week}>
              {index ? ", " : ""}
              <a href={weekHref(item.week)}>semana {item.week}</a>
              {` (${cuenta(item.count, "línea", "líneas")}, ${money(item.plan)}${item.provisional ? " · provisional" : ""})`}
            </span>
          ))}
          .
        </li>
      ) : null}
    </ul>
  );
}
