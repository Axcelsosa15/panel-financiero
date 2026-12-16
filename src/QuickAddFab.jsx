import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { asDate, weekOf } from "../server/finance.js";
import { confirmLedgerName } from "./ledgerConfirm.js";
import { SECTIONS, sectionOptions } from "./ledgerSections";

const QUICK_SECTIONS = SECTIONS.filter((section) => ["ingreso", "variable", "fijo"].includes(section.id));

export default function QuickAddFab({ open, onOpen, onClose, state, save }) {
  const [sectionId, setSectionId] = useState("variable");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const amountRef = useRef(null);
  const month = state?.activeMonth;
  const today = state?.today;
  const accounts = state?.accounts?.rows || [];
  const section = SECTIONS.find((item) => item.id === sectionId) || SECTIONS[2];
  const allTxns = (state?.ledger || []).flatMap((monthRow) => monthRow.transactions || []);

  useEffect(() => {
    if (!open) return undefined;
    setSectionId("variable");
    setName("");
    setAmount("");
    setAccountId("");
    const id = window.requestAnimationFrame(() => amountRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open]);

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

  const canSubmit = Boolean(month?.id && today);

  async function submit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    const next = name.trim();
    const nextAccountId = accountId === "" ? null : Number(accountId);
    if (!(await confirmLedgerName({
      next,
      section: sectionId,
      accountId: nextAccountId,
      txns: allTxns,
      accounts,
      manualPayments: state.manualPayments,
    }))) return;
    const parsed = asDate(today);
    const weekNum = parsed ? weekOf(parsed, month.year, month.month) : 0;
    const week = weekNum || 1;
    await save(() => api.createTxn({
      monthId: month.id,
      week,
      section: sectionId,
      name: next || null,
      amount: amount === "" ? null : amount,
      date: today,
      accountId: nextAccountId,
    }));
    setName("");
    setAmount("");
    setAccountId("");
    onClose();
  }

  return (
    <>
      <button
        type="button"
        className="fab"
        aria-expanded={open}
        aria-controls="quick-add-sheet"
        aria-label="Agregar ingreso o gasto de hoy"
        onClick={() => (open ? onClose() : onOpen())}
      >
        <span aria-hidden="true">{open ? "×" : "+"}</span>
      </button>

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
            aria-label="Captura rápida de hoy"
          >
            <div className="fab-sheet-head">
              <h2>Agregar hoy</h2>
              <button type="button" className="ghost" onClick={onClose}>Cerrar</button>
            </div>
            {!canSubmit ? (
              <p className="hint">
                No hay mes activo. Crea o elige un mes en <a href="#/mes">Mes</a>.
              </p>
            ) : (
              <>
                <p className="sub">
                  {month.label} · {today} · se guarda en el Día de hoy
                </p>
                <form className="add-form fab-form" onSubmit={submit}>
                  <select
                    className="edit"
                    aria-label="Sección"
                    value={sectionId}
                    onChange={(event) => setSectionId(event.target.value)}
                  >
                    {QUICK_SECTIONS.map((item) => (
                      <option key={item.id} value={item.id}>{item.title}</option>
                    ))}
                    <option value="ahorro">Ahorro</option>
                    <option value="deuda">Pago de deuda</option>
                  </select>
                  <input
                    className="edit grow"
                    list="fab-names"
                    aria-label={section.name}
                    placeholder={section.name}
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
                        {account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}
                      </option>
                    ))}
                  </select>
                  <button type="submit">Guardar</button>
                  <datalist id="fab-names">
                    {sectionOptions(state, section).map((option) => (
                      <option key={option} value={option} />
                    ))}
                  </datalist>
                </form>
                <p className="hint">
                  Atajo: abre con el botón + · también desde salto rápido (Ctrl/⌘K).
                  {" "}
                  <a href={`#/mes/${month.id}/dia/${today}`}>Ver Día</a>
                </p>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
