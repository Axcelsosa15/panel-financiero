import { useEffect, useMemo, useState } from "react";
import { money, cuenta } from "./format";
import { PAYOFF_STRATEGIES, payoffCalendar } from "./debtScenarios";
import { normalizeDebtStrategy } from "../server/debtStrategy.js";
import { extraPayoffCompare, simulationDataQuality } from "./simuladorScenarios";
import "./debtExitPlan.css";

const PAGE = 12;

function projectedMoney(value, exactCents) {
  if (exactCents == null) return money(value);
  const cents = BigInt(exactCents);
  const fraction = String(cents % 100n).padStart(2, "0");
  return `$${(cents / 100n).toLocaleString("en-US")}${fraction === "00" ? "" : `.${fraction}`}`;
}

function extraOf(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export default function DebtExitPlan({
  state,
  debts,
  today,
  strategy,
  extra,
  compact = false,
}) {
  const rows = useMemo(() => debts || state?.debts?.rows || [], [debts, state]);
  const when = today || state?.today;
  const shownStrategy = PAYOFF_STRATEGIES.includes(strategy)
    ? strategy
    : normalizeDebtStrategy(state?.settings?.strategy);
  const shownExtra = extraOf(extra ?? state?.settings?.extraPayment);
  const [picked, setPicked] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { setPicked(null); setOpen(false); }, [shownStrategy, shownExtra]);
  const active = picked && PAYOFF_STRATEGIES.includes(picked) ? picked : shownStrategy;
  const plan = useMemo(
    () => payoffCalendar(rows, { strategy: active, extra: shownExtra, today: when }),
    [rows, active, shownExtra, when],
  );
  const compare = useMemo(
    () => extraPayoffCompare(rows, { strategy: active, extra: shownExtra, today: when }),
    [rows, active, shownExtra, when],
  );

  const quality = simulationDataQuality({ debts: { rows } });
  const provisional = quality.provisional || plan.sim.omitted > 0;
  if (plan.empty) {
    return compact && !provisional ? null : (
      <section className="debt-exit" aria-labelledby="debt-exit-title">
        <h2 id="debt-exit-title">Plan de salida de deudas</h2>
        <p className="hint">{provisional ? "Faltan datos por confirmar para armar el calendario." : "No hay deudas con saldo para armar el calendario."}</p>
      </section>
    );
  }

  const visible = open ? plan.months : plan.months.slice(0, PAGE);
  const headingId = compact ? "debt-exit-title-compact" : "debt-exit-title";

  return (
    <section className={`debt-exit${compact ? " is-compact" : ""}`} aria-labelledby={headingId}>
      <h2 id={headingId}>Plan de salida de deudas</h2>
      <p className="hint">
        Calendario de solo lectura con el pago extra actual ({money(shownExtra)}).
        Empieza el mes que viene y usa el mismo motor del Simulador para la estrategia elegida.
        No mueve pagos ni cambia Deudas.
      </p>
      {provisional ? <p className="hint warn-text">Resultado provisional por datos faltantes. Revisa los saldos, APR y mínimos antes de usar estas fechas.</p> : null}
      {plan.sim.centPrecisionLimited ? <p className="hint warn-text">Los importes de saldo y pago del calendario conservan sus centavos exactos; los totales del Simulador tienen precisión limitada.</p> : null}
      <div className="debt-exit-strategies" role="group" aria-label="Estrategia del plan de salida">
        {PAYOFF_STRATEGIES.map((name) => (
          <button
            key={name}
            type="button"
            className="ghost"
            aria-pressed={active === name}
            onClick={() => { setPicked(name); setOpen(false); }}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="hint">
        {active}: {provisional ? "estimación provisional de salida" : "libre de deudas"} {plan.monthsCount == null ? "en más de 30 años" : `en ${plan.freeLabel}`}
        {plan.interest != null && plan.monthsCount != null && !plan.sim.centPrecisionLimited ? ` · interés ${money(plan.interest)}` : ""}.
        Híbrida, con los saldos actuales, liquida primero el saldo más chico y después sigue el interés más alto.
      </p>

      <h3>Cuándo queda en cero cada acreedor</h3>
      <ol className="debt-exit-timeline">
        {plan.timeline.map((row) => (
          <li key={row.id ?? row.name}>
            <strong>{row.name}</strong>
            <span>{row.payoffLabel} · mes {row.payoff}</span>
          </li>
        ))}
        {plan.creditors.filter((row) => !row.payoff).map((row) => (
          <li key={`open-${row.id ?? row.name}`}>
            <strong>{row.name}</strong>
            <span>Más de 30 años</span>
          </li>
        ))}
      </ol>

      <div className="table-wrap table-cards">
        <table>
          <caption>Fechas por acreedor · {active}</caption>
          <thead>
            <tr><th>Acreedor</th><th>Mes</th><th>Queda en cero</th></tr>
          </thead>
          <tbody>
            {plan.creditors.map((row) => (
              <tr key={row.id ?? row.name}>
                <td className="name" data-label="Acreedor">{row.name}</td>
                <td data-label="Mes">{row.payoff ?? "Más de 30 años"}</td>
                <td data-label="Queda en cero">{row.payoffLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {compare.length ? (
        <>
          <h3>Con el pago extra actual, + $50 y + $100</h3>
          <div className="table-wrap table-cards">
            <table>
              <caption>Meses e intereses ahorrados · {active}</caption>
              <thead>
                <tr>
                  <th>Pago extra</th>
                  <th>Sin deudas en</th>
                  <th>Meses ahorrados</th>
                  <th>Intereses ahorrados</th>
                </tr>
              </thead>
              <tbody>
                {compare.map((row) => (
                  <tr key={row.step}>
                    <td className="name" data-label="Pago extra">
                      {row.step === 0 ? `Actual · ${money(row.extra)}` : `+ ${money(row.step)} · ${money(row.extra)}`}
                    </td>
                    <td data-label="Sin deudas en">{row.months == null ? "Más de 30 años" : `${cuenta(row.months, "mes", "meses")} · ${row.freeLabel}`}</td>
                    <td data-label="Meses ahorrados">{row.monthsSooner == null ? "—" : row.monthsSooner === 0 ? "Referencia" : cuenta(row.monthsSooner, "mes", "meses")}</td>
                    <td className="num" data-label="Intereses ahorrados">{row.interestSaved == null ? "—" : money(row.interestSaved)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {compact ? (
        <p className="hint"><a href="#/simulador">Ver el calendario mes a mes en el Simulador →</a></p>
      ) : (
        <>
          <h3>Mes a mes</h3>
          <p className="hint">Pago asignado y saldo proyectado de cada deuda. El extra y los mínimos liberados pasan a la siguiente según {active}.</p>
          <div className="table-wrap table-cards">
            <table>
              <caption>Pago y saldo por mes · {active}</caption>
              <thead>
                <tr>
                  <th>Mes</th>
                  <th>Fecha</th>
                  <th>Acreedor</th>
                  <th>Pago</th>
                  <th>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {visible.flatMap((month) => month.rows.map((row) => (
                  <tr key={`${month.month}-${row.id ?? row.name}`} className={row.paidOff && row.payment > 0 ? "sim-focus" : ""}>
                    <td data-label="Mes">{month.month}</td>
                    <td className="name" data-label="Fecha">{month.label}</td>
                    <td data-label="Acreedor">{row.name}</td>
                    <td className="num" data-label="Pago">{projectedMoney(row.payment, row.paymentExactCents)}</td>
                    <td className="num" data-label="Saldo">{row.paidOff ? `${projectedMoney(row.balance, row.balanceExactCents)} · saldada` : projectedMoney(row.balance, row.balanceExactCents)}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
          {plan.months.length > PAGE ? (
            <button className="ghost" type="button" onClick={() => setOpen((value) => !value)}>
              {open ? "Ver solo 12 meses" : `Ver los ${plan.months.length} meses`}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
