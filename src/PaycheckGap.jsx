import { fecha, money } from "./format";

const usd = value => money(value, {digits:2});

/** The first breach is an intraday stage; it is not the later minimum or the
 * same day's closing balance. Both Cheque layouts use the same explanation. */
export default function PaycheckGap({ gap }) {
  if (!gap) return null;
  const { date, stage, before, balance, shortfall, items } = gap;
  const names = items.slice(0, 3).map(item => `${item.name} (${usd(item.amount)})`).join(" · ");
  const more = items.length > 3 ? ` · ${items.length - 3} más de ese día` : "";
  const moment = stage === "payments" ? "Al reservar los pagos de ese día, antes de cualquier entrada"
    : stage === "weekly" ? "Tras el cobro previsto y la reserva semanal"
    : items.length ? "Al reservar los gastos y el extra de hoy" : "El saldo inicial ya está por debajo del mínimo";
  return <p data-paycheck-first-gap style={{overflowWrap:"anywhere"}}>
    <strong>Primer cruce · {fecha(date)}: faltan {usd(shortfall)} para el mínimo.</strong>{" "}
    {moment}: {usd(before)} → {usd(balance)}.{names ? ` ${names}${more}.` : ""} Escenario del saldo combinado, no por cuenta.
  </p>;
}
