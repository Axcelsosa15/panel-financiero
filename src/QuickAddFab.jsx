import { money } from "./format";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { asDate, weekOf } from "../server/finance.js";
import { confirmLedgerName } from "./ledgerConfirm.js";
import { SECTIONS, sectionOptions } from "./ledgerSections";

const QUICK_SECTIONS = SECTIONS.filter((section) =>
  ["ingreso", "variable", "fijo"].includes(section.id),
);

export default function QuickAddFab({ open, onClose, state, save, payment }) {
  const [sectionId, setSectionId] = useState("variable");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const amountRef = useRef(null);
  const [date, setDate] = useState("");
  const [again, setAgain] = useState(false);
  const [saving, setSaving] = useState(false);
  const month = state?.ledger?.find(
    ({ month: m }) =>
      m.kind === "plan" &&
      m.year === Number(date.slice(0, 4)) &&
      m.month === Number(date.slice(5, 7)),
  )?.month;
  const today = state?.today;
  const accounts = state?.accounts?.rows || [];
  const section = SECTIONS.find((item) => item.id === sectionId) || SECTIONS[2];
  const allTxns = (state?.ledger || []).flatMap(
    (monthRow) => monthRow.transactions || [],
  );

  useEffect(() => {
    if (!open) return undefined;
    setDate(
      payment && !payment.date.startsWith(today.slice(0, 7))
        ? payment.date
        : today,
    );
    setAgain(false);
    setSectionId(payment?.source || "variable");
    setName(payment?.name || "");
    setAmount(payment?.remaining ?? "");
    setAccountId("");
    const id = window.requestAnimationFrame(() => amountRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open, payment, today]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const sameMonth = !payment || date.slice(0, 7) === payment.date.slice(0, 7);
  const canSubmit = Boolean(month?.id && today && sameMonth);

  async function submit(event) {
    event.preventDefault();
    if (!canSubmit || saving) return;
    if (payment && (!(Number(amount) > 0) || !name.trim())) {
      window.alert("Indica un concepto y un importe positivo.");
      return;
    }
    setSaving(true);
    try {
      const next = name.trim();
      const nextAccountId = accountId === "" ? null : Number(accountId);
      if (
        !(await confirmLedgerName({
          next,
          section: sectionId,
          accountId: nextAccountId,
          txns: allTxns,
          accounts,
          manualPayments: state.manualPayments,
        }))
      )
        return;
      const parsed = asDate(date);
      const weekNum = parsed ? weekOf(parsed, month.year, month.month) : 0;
      const week = weekNum || 1;
      if (payment?.week && week !== payment.week) {
        window.alert(
          "Este gasto pertenece a la semana " +
            payment.week +
            ". Revisa la fecha o cambia la semana en Presupuesto.",
        );
        return;
      }
      await save(() =>
        api.createTxn({
          monthId: month.id,
          week,
          section: sectionId,
          name: next || null,
          amount: amount === "" ? null : amount,
          date,
          accountId: nextAccountId,
        }),
      );
      setName("");
      setAmount("");
      setAccountId("");
      if (!again) onClose();
      else amountRef.current?.focus();
    } catch {
      /* App displays the error. */
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {open ? (
        <div
          className="fab-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <div
            id="quick-add-sheet"
            className="fab-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Captura rápida"
          >
            <div className="fab-sheet-head">
              <h2>Registrar movimiento</h2>
              <button type="button" className="ghost" onClick={onClose}>
                Cerrar
              </button>
            </div>
            <label>
              Fecha del movimiento{" "}
              <input
                type="date"
                className="edit"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            {payment && (
              <p className="hint">
                {payment.name} · Se aplica a la primera cuota pendiente del mes
                registrado. Revisa la fecha antes de guardar.
              </p>
            )}
            {!canSubmit ? (
              <p className="hint">
                {!sameMonth
                  ? "Este abono corresponde a otro mes. Elige una fecha del mes de la cuota o regístralo en "
                  : "No hay libro para esa fecha. Crea o elige un mes en "}
                <a href="#/mes">Mes</a>.
              </p>
            ) : (
              <>
                <p className="sub">
                  {month.label} · {date}
                </p>
                <form className="add-form fab-form" onSubmit={submit}>
                  <select
                    className="edit"
                    aria-label="Sección"
                    disabled={!!payment}
                    value={sectionId}
                    onChange={(event) => setSectionId(event.target.value)}
                  >
                    {QUICK_SECTIONS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                    <option value="ahorro">Ahorro</option>
                    <option value="deuda">Pago de deuda</option>
                  </select>
                  <input
                    className="edit grow"
                    list="fab-names"
                    aria-label={section.name}
                    placeholder={section.name}
                    readOnly={!!payment}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <input
                    ref={amountRef}
                    className="edit"
                    aria-label="Monto"
                    placeholder="Monto"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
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
                        {account.name}
                        {account.kind === "tarjeta" ? " · tarjeta" : ""}
                      </option>
                    ))}
                  </select>
                  {payment && (
                    <div style={{ flexBasis: "100%" }} aria-live="polite">
                      {Number(amount) > 0 && (
                        <strong>
                          {Number(amount) > payment.remaining
                            ? "Excede esta cuota por " +
                              money(Number(amount) - payment.remaining)
                            : "Saldo de la cuota al guardar · " +
                              money(payment.remaining - Number(amount))}
                        </strong>
                      )}
                      {!["banco", "efectivo"].includes(
                        accounts.find((a) => a.id === Number(accountId))?.kind,
                      ) && (
                        <p className="hint">
                          Sin banco o efectivo, Cheque seguirá reservando este
                          importe.
                        </p>
                      )}
                    </div>
                  )}
                  {!payment && (
                    <label>
                      <input
                        type="checkbox"
                        checked={again}
                        onChange={(e) => setAgain(e.target.checked)}
                      />{" "}
                      Agregar otro
                    </label>
                  )}
                  <button type="submit" disabled={saving}>
                    Guardar
                  </button>
                  <datalist id="fab-names">
                    {sectionOptions(state, section).map((option) => (
                      <option key={option} value={option} />
                    ))}
                  </datalist>
                </form>
                <p className="hint">
                  Atajo: abre con el botón + · también desde salto rápido
                  (Ctrl/⌘K).{" "}
                  <a href={`#/mes/${month.id}/dia/${date}`}>Ver Día</a>
                </p>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
