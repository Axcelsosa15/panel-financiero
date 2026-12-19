import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { asDate, weekOf } from "../server/finance.js";
import { mesDeFecha, mesesTrasPago, montoSugerido } from "./debtPayment.js";
import { money, cuenta } from "./format";
import { mesCreable } from "./planMonths.js";
import { ensurePlanMonths, monthForDate } from "./simple/GastoRapido";

/**
 * Hoja de «pagar» de Pasivos. Las reglas (dónde escribe, cuánto baja el
 * atraso, qué no toca) viven en debtPayment.js, que sí se puede probar en Node.
 */

export default function PagarButton({ debt, state, save }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [accountId, setAccountId] = useState("");
  const amountRef = useRef(null);
  const accounts = state?.accounts?.rows || [];

  useEffect(() => {
    if (!open) return undefined;
    setAmount(montoSugerido(debt));
    setDate(state?.today || "");
    setAccountId("");
    const id = window.requestAnimationFrame(() => amountRef.current?.select());
    return () => window.cancelAnimationFrame(id);
    // Solo al abrir: no queremos pisar lo que el usuario ya tecleó.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const month = mesDeFecha(state, date);
  // Sin mes: se crea al guardar si la fecha está a un año o menos de hoy.
  const creable = !month && Boolean(date) && mesCreable(state?.today, date);
  const monto = amount === "" ? null : Number(String(amount).replace(",", "."));
  const montoOk = Number.isFinite(monto) && monto > 0;
  const quedan = montoOk ? mesesTrasPago(debt, monto) : null;

  async function submit(event) {
    event.preventDefault();
    if ((!month && !creable) || !montoOk) return;
    const parsed = asDate(date);
    const week = (parsed ? weekOf(parsed, parsed.getFullYear(), parsed.getMonth() + 1) : 0) || 1;
    await save(async () => {
      const target = month || monthForDate(await ensurePlanMonths(state, [date]), date);
      if (!target) throw new Error("No hay un mes del libro para esa fecha.");
      let last = await api.createTxn({
        monthId: target.id,
        week,
        section: "deuda",
        name: debt.name,
        amount: monto,
        date,
        accountId: accountId === "" ? null : Number(accountId),
      });
      // Pagar tiene que bajar el atraso; si no, la deuda seguiría diciendo
      // «4 meses atrasado» después de ponerse al día.
      if (quedan != null) last = await api.patchDebt(debt.id, { overdueMonths: quedan });
      return last;
    });
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        className="ghost deudas-pagar"
        aria-label={`Registrar un pago de ${debt.name}`}
        aria-haspopup="dialog"
        aria-expanded={open ? "true" : "false"}
        onClick={() => setOpen((value) => !value)}
      >
        Pagar
      </button>
      {open ? (
        <div
          className="fab-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="fab-sheet pago-sheet" role="dialog" aria-modal="true" aria-label={`Pago de ${debt.name}`}>
            <div className="fab-sheet-head">
              <h2>Pagar</h2>
              <button type="button" className="ghost" onClick={() => setOpen(false)}>Cerrar</button>
            </div>
            <p className="sub">
              <strong>{debt.name}</strong>{" · "}
              {debt.overdue && Number(debt.overdueAmount) > 0
                ? `Atrasado ${money(debt.overdueAmount)}`
                : `Mínimo ${debt.minPayment == null ? "sin definir" : money(debt.minPayment)}`}
              {debt.monthsOverdue > 1 ? ` · ${debt.monthsOverdue} meses` : ""}
              {debt.currentBalance == null ? "" : ` · balance ${money(debt.currentBalance)}`}
            </p>
            <form className="add-form pago-form" onSubmit={submit}>
              <input
                ref={amountRef}
                className="edit"
                aria-label="Monto del pago"
                placeholder="Monto"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              <input
                className="edit"
                type="date"
                aria-label="Fecha del pago"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
              <select
                className="edit txn-account"
                aria-label="Cuenta"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value="">Sin cuenta</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={(!month && !creable) || !montoOk}>Registrar pago</button>
            </form>
            {!month && !creable ? (
              <p className="hint caution-text">
                No hay un mes del libro para esa fecha y está a más de un año de hoy. Revisa el año antes de guardar.
              </p>
            ) : !month ? (
              <p className="hint">
                Ese mes todavía no está en tu plan: se crea al guardar y el pago cuenta en Mes, Pagado, Estado, el flujo del mes y el plan de Cheque.
                {quedan != null ? ` El atraso baja de ${cuenta(debt.overdueMonths, "mes", "meses")} a ${cuenta(quedan, "mes", "meses")}.` : ""}
              </p>
            ) : (
              <p className="hint">
                Se guarda como movimiento de deuda en <strong>{month.label}</strong>, así que cuenta en Mes, Pagado,
                Estado, el flujo del mes y el plan de Cheque.
                {quedan != null ? ` El atraso baja de ${cuenta(debt.overdueMonths, "mes", "meses")} a ${cuenta(quedan, "mes", "meses")}.` : ""}
                {" "}El balance de la deuda no se toca: ese campo lo llevas tú.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
