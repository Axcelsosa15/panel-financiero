import { useMemo } from "react";
import { paycheckDefaults, planPaycheck } from "../paycheck.js";
import { savedScenario } from "../paycheckScenario.js";
import { money, fechaCorta } from "../format.js";
import { hrefOf } from "./routes.js";

const usd = value => money(value, { digits: 2 });

/** Lectura del mismo motor de Cheque. No usa el modelo ficticio del prototipo,
 * no escribe preferencias y no presume que los campos vacíos valen cero. */
export default function PaycheckPeek({ state }) {
  const { input, plan } = useMemo(() => {
    const input = { ...paycheckDefaults(state), ...savedScenario(state) };
    const complete = ["cash", "net", "essentials", "weekly"].every(key => String(input[key] ?? "").trim() !== "");
    return { input, plan: complete ? planPaycheck(state, input) : null };
  }, [state]);

  if (!plan || plan.error) {
    return (
      <section className="s-card s-v3-paycheck s-v3-paycheck-empty" aria-labelledby="s-v3-paycheck-title">
        <div><p className="s-eyebrow">Tu ciclo de pago</p><h2 id="s-v3-paycheck-title">Disponible hasta el cobro</h2></div>
        <p className="s-muted">Completa el saldo, cheque y gastos hasta cobrar para calcular tu margen.</p>
        <a className="s-link" href={hrefOf("/plan/cheque")}>Abrir Cheque →</a>
      </section>
    );
  }
  const shortage = plan.shortfall > 0;
  // La fecha, horas extra y pago extra son valores sugeridos/no guardados por
  // Cheque: esta lectura no afirma que sea el último escenario manual.
  const provisional = Boolean(plan.warnings?.length || state.accounts?.withoutAccount);
  const label = shortage ? "Falta para cubrir el plan" : provisional ? "Margen provisional hasta el cobro" : "Disponible estimado hasta el cobro";
  return (
    <section className={`s-hero s-v3-paycheck${shortage ? " is-over" : ""}`} aria-labelledby="s-v3-paycheck-title">
      <div><p className="s-eyebrow">Tu ciclo de pago · fecha sugerida {fechaCorta(input.payday)}</p><h2 id="s-v3-paycheck-title">{label}</h2></div>
      <p className="s-hero-number">{usd(shortage ? plan.shortfall : plan.available)}</p>
      <div className="s-v3-paycheck-metrics">
        <div><span>Vencimientos</span><strong>{usd(plan.due)}</strong></div>
        <div><span>Próximo cheque</span><strong>{usd(plan.nextDeposit)}</strong></div>
      </div>
      {provisional ? <p className="s-hero-foot">Hay avisos o movimientos sin cuenta: revísalos antes de gastar.</p> : null}
      <p className="s-hero-foot">Escenario guardado con fecha sugerida. Personaliza fecha, horas extra y pago extra en Cheque.</p>
      <a className="s-v3-hero-link" href={hrefOf("/plan/cheque")}>Ver el plan del cheque →</a>
    </section>
  );
}
