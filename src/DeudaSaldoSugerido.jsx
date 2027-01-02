import { useState } from "react";
import { api } from "./api";
import { money } from "./format";
import { cubreInteres, interesesDeudas, saldoSugerido } from "./deudasStats.js";

function diferenciaTexto(diff) {
  if (diff == null || !Number.isFinite(diff) || Math.abs(diff) < 0.005) return "Coincide con el saldo guardado.";
  if (diff < 0) return `El saldo guardado está ${money(Math.abs(diff), { digits: 2 })} por encima de lo sugerido.`;
  return `El saldo guardado está ${money(diff, { digits: 2 })} por debajo de lo sugerido.`;
}

/** Saldo sugerido de una deuda. El saldo guardado solo cambia al tocar el botón. */
export function DeudaSaldoSugerido({ debt, state, save, simple = false }) {
  const [busy, setBusy] = useState(false);
  const info = saldoSugerido(debt, state);
  const cover = cubreInteres(debt, state);
  const box = simple ? "s-pas-sugerido" : "deuda-sugerido";
  const alert = simple ? "s-problem" : "credit-alert";
  const hint = simple ? "s-muted" : "hint";

  const confirmar = async () => {
    if (busy || typeof debt.currentBalance !== "number" || !Number.isFinite(debt.currentBalance) || debt.currentBalance < 0) return;
    setBusy(true);
    try {
      await save(() => api.patchDebt(debt.id, { currentBalance: debt.currentBalance, confirmCurrentBalance: true }));
    } finally {
      setBusy(false);
    }
  };
  const confirmButton = typeof debt.currentBalance === "number" && Number.isFinite(debt.currentBalance) && debt.currentBalance >= 0
    ? <button type="button" className={simple ? "s-primary" : undefined} disabled={busy} onClick={() => { confirmar().catch(() => {}); }}>El saldo guardado coincide con mi estado de cuenta</button> : null;

  if (info.reason === "sin-saldo") {
    return <p className={hint}>Anota el saldo del estado de cuenta para sugerir una actualización.</p>;
  }
  if (info.reason === "ambiguo") {
    return <div className={box}><p className={alert} role="status">No se puede confirmar el cálculo con estos datos. Revisa el saldo y los movimientos antes de sugerir un saldo.</p>{cover.ok === null ? <p className={hint}>Cobertura del interés por confirmar: revisa los pagos registrados.</p> : null}{confirmButton}</div>;
  }

  const aplicar = async () => {
    if (busy || info.suggested == null || info.implicitAnchor || info.reason) return;
    setBusy(true);
    try {
      await save(() => api.patchDebt(debt.id, { currentBalance: info.suggested, applySuggestedBalance: true }));
    } finally {
      setBusy(false);
    }
  };

  const puedeUsar = info.suggested != null && !info.implicitAnchor && !info.reason && Math.abs((info.difference ?? 0)) >= 0.005;

  return (
    <div className={box} role="group" aria-label={`Saldo sugerido de ${debt.name}`}>
      <dl>
        <div><dt>Saldo sugerido</dt><dd>{money(info.suggested, { digits: 2 })}</dd></div>
        <div><dt>Saldo guardado</dt><dd>{money(info.current, { digits: 2 })}</dd></div>
        <div><dt>Diferencia</dt><dd>{info.difference == null ? "—" : money(info.difference, { digits: 2 })}</dd></div>
        <div><dt>Pagos desde el saldo confirmado</dt><dd>{money(info.payments, { digits: 2 })}</dd></div>
        <div><dt>Interés estimado del periodo</dt><dd>{info.interest == null ? "Por confirmar" : money(info.interest, { digits: 2 })}</dd></div>
      </dl>
      <p className={hint}>{diferenciaTexto(info.difference)} El saldo guardado no cambia hasta que uses este saldo.</p>
      {info.implicitAnchor ? <><p className={hint}>Estimación desde el mes anterior, sin fecha confirmada. Confirma primero que el saldo guardado coincide con tu estado de cuenta, o edítalo si es distinto.</p>{confirmButton}</> : null}
      {info.reason === "sin-apr" ? <p className={hint}>Sin APR anotado el interés no entra en la sugerencia. Anota el APR para usar este saldo.</p> : null}
      {cover.ok === false ? (
        <p className={alert} role="status">
          {cover.paid > 0 ? "El pago registrado" : "El mínimo mensual"} ({money(cover.expected, { digits: 2 })}) no cubre el interés del periodo ({money(cover.interest, { digits: 2 })}). Faltan {money(cover.shortfall, { digits: 2 })}.
        </p>
      ) : null}
      {cover.ok === null ? <p className={hint}>Cobertura del interés por confirmar.</p> : null}
      {cover.minimumOk === false && cover.ok === true && cover.paid > 0 ? (
        <p className={alert} role="status">Mínimo mensual insuficiente: faltan {money(cover.minimumShortfall, { digits: 2 })} para cubrir el interés estimado.</p>
      ) : null}
      {puedeUsar ? (
        <button type="button" className={simple ? "s-primary" : undefined} disabled={busy} onClick={() => { aplicar().catch(() => {}); }}>
          Usar este saldo
        </button>
      ) : null}
    </div>
  );
}

/** Intereses estimados por mes y por deuda. */
export function TarjetaIntereses({ state, simple = false }) {
  const data = interesesDeudas(state);
  if (!data.rows.length) return null;
  const box = simple ? "s-card s-deudas-intereses" : "deuda-intereses";
  const alert = simple ? "s-problem" : "credit-alert";
  return (
    <section className={box} aria-labelledby={simple ? "s-deudas-intereses" : "deuda-intereses"}>
      <h2 id={simple ? "s-deudas-intereses" : "deuda-intereses"}>Intereses estimados</h2>
      <p className={simple ? "s-muted" : "hint"}>
        Este mes: {money(data.monthTotal, { digits: 2 })} estimados
        {data.monthMissing ? ` · ${data.monthMissing} sin APR` : ""}.
        Periodo desde el saldo de referencia: {money(data.periodTotal, { digits: 2 })} estimados
        {data.periodMissing ? ` · ${data.periodMissing} por confirmar` : ""}.
      </p>
      {data.uncovered.length ? (
        <p className={alert}>
          El pago no cubre el interés en {data.uncovered.map((row) => row.name).join(", ")}.
        </p>
      ) : null}
      <ul className={simple ? "s-list" : "deuda-intereses-lista"}>
        {data.rows.map((row) => (
          <li key={row.id}>
            <strong>{row.name}</strong>
            <span>Mes {row.monthly == null ? "Por confirmar" : money(row.monthly, { digits: 2 })}</span>
            <span>Periodo {row.period == null ? "Por confirmar" : money(row.period, { digits: 2 })}</span>
            {row.unpaidInterest ? <span className={simple ? "s-problem" : "caution-text"}>No cubre el interés</span> : null}
            {row.minimumUncovered && !row.unpaidInterest && !row.coverageUnknown ? <span className={simple ? "s-problem" : "caution-text"}>Mínimo insuficiente</span> : null}
            {row.coverageUnknown ? <span className={simple ? "s-muted" : "hint"}>Cobertura del interés por confirmar</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
