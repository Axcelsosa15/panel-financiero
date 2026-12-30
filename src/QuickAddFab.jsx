import {immersiveHref} from "./master/immersiveRoutes.js";
import {useDialogFocusTrap} from "./master/useDialogFocusTrap.js";
import {useMaster} from "./master/Master.jsx";
import TxnAccountField from "./TxnAccountField";
import { accountBody, blankAccount, localTime } from "./txnCapture.js";
import { money } from "./format";
import { useEffect, useRef, useState } from "react";
import { mensajeFechaLejana, mesCreable } from "./planMonths.js";
import { ensurePlanMonths, monthForDate } from "./simple/GastoRapido";
import { useDraftGuard } from "./draftGuard.js";
import { api } from "./api";
import BotonAccion from "./BotonAccion.jsx";
import {leerMonto} from "../server/fieldParsers.js";
import { asDate, weekOf } from "../server/finance.js";
import { confirmLedgerName } from "./ledgerConfirm.js";
import { SECTIONS, sectionOptions } from "./ledgerSections";

const QUICK_SECTIONS = SECTIONS.filter((section) =>
  ["ingreso", "variable", "fijo"].includes(section.id),
);

export default function QuickAddFab({ open, onClose, state, save, payment }) {
  const {powerhouse}=useMaster();
  const [changed,setChanged]=useState(false);
  const [sectionId, setSectionId] = useState("variable");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState(blankAccount);
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [method, setMethod] = useState("");
  const amountRef = useRef(null);
  const dialogRef=useRef(null);useDialogFocusTrap(open,dialogRef,{ onEscape: closeRequest });
  const [date, setDate] = useState("");
  const [again, setAgain] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef=useRef(false);
  function closeRequest(event){if(savingRef.current){event?.preventDefault();return;}if(powerhouse&&changed&&!window.confirm("¿Descartar este movimiento sin guardar?")){event?.preventDefault();return;}onClose();}
  // Date, account, section, time and method edits are drafts too, even before
  // the amount is entered. The rollover must not remount the open editor.
  const dirty = Boolean(changed || String(amount).trim() || name.trim() || notes.trim());
  useDraftGuard(Boolean(open && dirty));
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const captureSession = useRef(null);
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
    if (!open) { captureSession.current = null; return undefined; }
    // On midnight refresh the current capture stays intact if the user has
    // started it. A pristine capture still follows today, and a freshly opened
    // editor (or a different payment intent) receives its initial values.
    if (captureSession.current && captureSession.current.payment === payment && dirtyRef.current) return undefined;
    captureSession.current = { payment };
    setDate(
      payment && !payment.date.startsWith(today.slice(0, 7))
        ? payment.date
        : today,
    );
    setAgain(false);setChanged(false);
    setSectionId(payment?.source || "variable");
    setName(payment?.name || "");
    setAmount(payment?.remaining ?? "");
    setAccount(blankAccount());
    setTime(payment && !payment.date.startsWith(today.slice(0, 7)) ? "" : localTime());
    setNotes("");
    setMethod("");
    const id = window.requestAnimationFrame(() => amountRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open, payment, today]);


  const sameMonth = !payment || date.slice(0, 7) === payment.date.slice(0, 7);
  // Sin mes en el libro: se crea al guardar, como en Gasto rápido, salvo que la
  // fecha esté a más de un año de hoy (un año mal tecleado no inventa un mes).
  const creable = !month?.id && Boolean(date) && mesCreable(today, date);
  const canSubmit = Boolean((month?.id || creable) && today && sameMonth);

  const parsedAmount=leerMonto(amount);
  const amountIssue=parsedAmount.error;

  async function submit(event) {
    event.preventDefault();
    if (!canSubmit || saving || savingRef.current) return;
    if (amountIssue) { amountRef.current?.focus(); return; }
    if (payment && (!(parsedAmount.value > 0) || !name.trim())) {
      window.alert("Indica un concepto y un importe positivo.");
      return;
    }
    savingRef.current=true;setSaving(true);
    try {
      const next = name.trim();
      const nextAccountId = account.accountId === "" ? null : Number(account.accountId);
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
      const weekNum = parsed ? weekOf(parsed, Number(date.slice(0, 4)), Number(date.slice(5, 7))) : 0;
      const week = weekNum || 1;
      if (payment?.week && week !== payment.week) {
        window.alert(
          "Este gasto pertenece a la semana " +
            payment.week +
            ". Revisa la fecha o cambia la semana en Presupuesto.",
        );
        return;
      }
      await save(async () => {
        const fresh = month?.id ? null : await ensurePlanMonths(state, [date]);
        const target = month?.id ? month : monthForDate(fresh, date);
        if (!target) throw new Error("No hay un mes del libro para esa fecha.");
        return api.createTxn({
          monthId: target.id,
          week,
          section: sectionId,
          name: next || null,
          amount: parsedAmount.value,
          date,
          ...accountBody(account),
          time: time || null, notes: notes.trim() || null, method: method.trim() || null,
        });
      });
      setChanged(false);setName("");
      setAmount("");
      setAccount(blankAccount());
      setNotes("");
      setMethod("");
      setTime(date === today ? localTime() : "");
      if (!again) onClose();
      else amountRef.current?.focus();
    } catch {
      /* App displays the error. */
    } finally {
      savingRef.current=false;setSaving(false);
    }
  }

  return (
    <>
      {open ? (
        <div
          className="fab-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeRequest();
          }}
        >
          <div
            ref={dialogRef}
            id="quick-add-sheet"
            className={"fab-sheet"+(powerhouse?" pat-capture-editor":"")}
            role="dialog"
            aria-modal="true"
            aria-label="Captura rápida"
          >
            <div className="fab-sheet-head">
              <h2>Registrar movimiento</h2>
              <button type="button" className="ghost" disabled={saving} onClick={closeRequest}>
                Cerrar
              </button>
            </div>
            {!payment ? <a className="fab-planned-link" href={powerhouse?immersiveHref("#/hoy/anotar"):"#/hoy/anotar"} onClick={closeRequest}>Registrar entrada o salida prevista&nbsp;→</a> : null}
            <label>
              Fecha del movimiento{" "}
              <input
                type="date"
                className="edit"
                value={date}
                onChange={(e) => { setChanged(true);setDate(e.target.value); setTime(e.target.value === today ? localTime() : ""); }}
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
                  ? <>Este abono corresponde a otro mes. Elige una fecha del mes de la cuota o regístralo en <a href="#/mes">Mes</a>.</>
                  : date ? mensajeFechaLejana(date) : "Elige la fecha del movimiento."}
              </p>
            ) : (
              <>
                <p className="sub">
                  {month?.label || `${date.slice(0, 7)} · se crea en tu plan al guardar`} · {date}
                </p>
                <form className="add-form fab-form" onSubmit={submit} onChange={()=>setChanged(true)}>
                  <label className={powerhouse?"pat-form-field":"pat-label-legacy"}><span>Tipo de movimiento</span>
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
                  </select></label>
                  <label className={powerhouse?"pat-form-field":"pat-label-legacy"}><span>Concepto</span><input
                    className="edit grow"
                    list="fab-names"
                    aria-label={section.name}
                    placeholder={section.name}
                    readOnly={!!payment}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  /></label>
                  <label className={powerhouse?"pat-form-field":"pat-label-legacy"}><span>Monto</span><input
                    ref={amountRef}
                    className="edit"
                    aria-label="Monto"
                    aria-invalid={Boolean(amountIssue)||undefined}
                    aria-describedby={amountIssue?"fab-amount-error":undefined}
                    placeholder="Monto"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />{amountIssue?<small id="fab-amount-error" className="hint cta-warn" role="status">{amountIssue}</small>:null}</label>
                  <TxnAccountField accounts={accounts} value={account} onChange={value=>{setChanged(true);setAccount(value);}} disabled={saving} />
                  <label>Hora <input type="time" step="1" className="edit" value={time} onChange={(e) => setTime(e.target.value)} /></label>
                  <label className={powerhouse?"pat-form-field":"pat-label-legacy"}><span>Notas (opcional)</span><input className="edit" aria-label="Notas" placeholder="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
                  <label className={powerhouse?"pat-form-field":"pat-label-legacy"}><span>Método de pago (opcional)</span><input className="edit" aria-label="Método de pago" placeholder="Método (opcional)" value={method} onChange={(e) => setMethod(e.target.value)} /></label>
                  {payment && (
                    <div style={{ flexBasis: "100%" }} aria-live="polite">
                      {!amountIssue && parsedAmount.value > 0 && (
                        <strong>
                          {parsedAmount.value > payment.remaining
                            ? "Excede esta cuota por " +
                              money(parsedAmount.value - payment.remaining)
                            : "Saldo de la cuota al guardar · " +
                              money(payment.remaining - parsedAmount.value)}
                        </strong>
                      )}
                      {!["banco", "efectivo"].includes(
                        account.newAccount?.kind || accounts.find((a) => a.id === Number(account.accountId))?.kind,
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
                  <BotonAccion type="submit" ocupado={saving}>Guardar</BotonAccion>
                  <datalist id="fab-names">
                    {sectionOptions(state, section).map((option) => (
                      <option key={option} value={option} />
                    ))}
                  </datalist>
                </form>
                <p className="hint">
                  Atajo: abre con el botón + · también desde salto rápido
                  (Ctrl/⌘K).{" "}
                  {month?.id ? <a href={`#/mes/${month.id}/dia/${date}`}>Ver Día</a> : null}
                </p>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
