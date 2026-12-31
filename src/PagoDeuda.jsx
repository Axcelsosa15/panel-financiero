import {submitDebtPayment} from "./debtPaymentSubmission.js";
import { confirmLedgerName } from "./ledgerConfirm.js";
import {useDialogFocusTrap} from "./master/useDialogFocusTrap.js";
import {createPortal} from "react-dom";
import {useMaster} from "./master/Master.jsx";
import {useDraftGuard} from "./draftGuard.js";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { api } from "./api";
import BotonAccion from "./BotonAccion.jsx";
import { asDate, weekOf } from "../server/finance.js";
import { leerMonto } from "../server/fieldParsers.js";
import { mesDeFecha, mesesTrasPago, montoSugerido, ultimaCuentaPago } from "./debtPayment.js";
import { canAdjustManualOverdue, payAmbiguous } from "./debtPaymentDisplay.js";
import { money, cuenta } from "./format";
import { mesCreable } from "./planMonths.js";
import { ensurePlanMonths, monthForDate } from "./simple/GastoRapido";

/**
 * Hoja de «pagar» de Pasivos. Las reglas (dónde escribe, cuánto baja el
 * atraso, qué no toca) viven en debtPayment.js, que sí se puede probar en Node.
 */

export default function PagarButton({ debt, state, save }) {
  const {powerhouse}=useMaster();
  const [open, setOpen] = useState(false);
  const [saving,setSaving]=useState(false);
  const [changed,setChanged]=useState(false);
  const [problem,setProblem]=useState("");
  const savingRef=useRef(false);
  const createdRef=useRef(false);
  useDraftGuard(open&&changed&&!createdRef.current);
  const close=()=>{if(savingRef.current)return;if(powerhouse&&changed&&!createdRef.current&&!window.confirm("¿Descartar los cambios de este pago sin guardarlo?"))return;setOpen(false);};
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [accountId, setAccountId] = useState("");
  const [sugerida, setSugerida] = useState("");
  const amountRef = useRef(null);
  const amountProblemId = useId();
  const triggerRef=useRef(null);
  const dialogRef=useRef(null);useDialogFocusTrap(open,dialogRef,{ onEscape: close, returnFocus: triggerRef });
  const accounts = state?.accounts?.rows || [];

  function openPayment() {
    if (open) { close(); return; }
    // Initialize the draft in the same render as the dialog; a delayed effect
    // could otherwise expose an empty/obsolete amount before it was selected.
    setChanged(false);setProblem("");createdRef.current=false;
    setAmount(nombreCompartido || payAmbiguous(debt) || (debt.overdue && debt.overdueAmount == null) ? "" : montoSugerido(debt));
    setDate(state?.today || "");
    // La cuenta del último pago de esta deuda: se ve y se cambia antes de guardar.
    const ultima = nombreCompartido || payAmbiguous(debt) ? null : ultimaCuentaPago(state, debt.name, "deuda");
    const propuesta = ultima == null ? "" : String(ultima);
    setAccountId(propuesta);setSugerida(propuesta);
    setOpen(true);
  }

  useLayoutEffect(() => {
    if (!open) return undefined;
    // Focus the actual control before the visible dialog can receive input.
    // select() alone does not guarantee focus, and a later frame can steal it
    // from a field the user has already tapped.
    amountRef.current?.focus({preventScroll:true});
    amountRef.current?.select();
  }, [open]);


  const month = mesDeFecha(state, date);
  // Sin mes: se crea al guardar si la fecha está a un año o menos de hoy.
  const creable = !month && Boolean(date) && mesCreable(state?.today, date);
  const parsedAmount = leerMonto(amount);
  const monto = parsedAmount.value;
  const montoOk = Number.isFinite(monto) && monto > 0;
  const amountProblem = !montoOk ? parsedAmount.error || "Indica un monto mayor que $0." : "";
  const ajusteSeguro = canAdjustManualOverdue(debt, state, date);
  const quedan = montoOk && ajusteSeguro ? mesesTrasPago(debt, monto) : null;
  const nombreCompartido = (state?.debts?.rows || []).filter(row => row.name === debt.name).length > 1;
  const minimum = leerMonto(debt.minPayment).value;
  const paidInCycle = leerMonto(debt.paidInCycle ?? debt.actualPaymentThisMonth).value;
  const minimoCubierto = !debt.overdue && minimum > 0 && paidInCycle != null
    && Math.round(paidInCycle * 100) >= Math.round(minimum * 100);

  async function submit(event) {
    event.preventDefault();
    if ((!month && !creable) || !montoOk || savingRef.current || createdRef.current) return;
    if (accountId !== "" && !accounts.some((account) => String(account.id) === String(accountId))) {
      setAccountId("");setSugerida("");setProblem("Esa cuenta ya no existe. Elige otra o deja «Sin cuenta».");
      return;
    }
    savingRef.current=true;setSaving(true);setProblem("");
    const parsed = asDate(date);
    const week = (parsed ? weekOf(parsed, parsed.getFullYear(), parsed.getMonth() + 1) : 0) || 1;
    let overdueError=null;
    try {
      if (!(await confirmLedgerName({
        next: debt.name, section: "deuda", accountId, accounts,
        txns: (state.ledger || []).flatMap((m) => m.transactions || []),
        manualPayments: state.manualPayments,
      }))) return;
      await save(async () => {
      const target = month || monthForDate(await ensurePlanMonths(state, [date]), date);
      if (!target) throw new Error("No hay un mes del libro para esa fecha.");
      const outcome = await submitDebtPayment(api,{
        txn:{monthId:target.id,week,section:"deuda",name:debt.name,amount:monto,date,accountId:accountId===""?null:Number(accountId)},
        debtId:debt.id,overdueMonths:quedan,
        // PF-AUDIT-106: qué parte de este pago bajó meses, para no restarla dos veces.
        before:state,debt,appliedAmount:quedan==null?null:(Number(debt.overdueMonths)-quedan)*minimum,
      });
      createdRef.current=true;
      overdueError=outcome.overdueError;
      return outcome.state;
    });
    setChanged(false);
    if(overdueError){setProblem("El pago ya se registró. No se pudo confirmar el ajuste de atraso; revisa Mes y el atraso manual. No dupliques el pago.");return;}
    setOpen(false);
    } catch(err){setProblem(createdRef.current?"El movimiento se registró, pero no se actualizó la vista. Revisa Mes antes de reintentar; no dupliques el pago.":err.message||"No se pudo guardar. Tu borrador se conserva.");}
    finally{savingRef.current=false;setSaving(false);}
  }

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="ghost deudas-pagar"
        aria-label={`Registrar un pago de ${debt.name}`}
        aria-haspopup="dialog"
        aria-expanded={open ? "true" : "false"}
        onClick={openPayment}
      >
        Pagar
      </button>
      {open ? createPortal(
        <div
          className="fab-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div ref={dialogRef} className={"fab-sheet pago-sheet"+(powerhouse?" pat-payment-editor":"")} role="dialog" aria-modal="true" aria-label={`Pago de ${debt.name}`}>
            <div className="fab-sheet-head">
              <h2>{powerhouse?"Registrar pago":"Pagar"}</h2>
              <button type="button" className="ghost" disabled={saving} onClick={close}>Cerrar</button>
            </div>
            <p className="sub">
              <strong>{debt.name}</strong>{" · "}
              {debt.overdue && Number(debt.overdueAmount) > 0
                ? `Atrasado ${money(debt.overdueAmount)}`
                : debt.overdue && debt.overdueAmount == null ? "Atraso por confirmar"
                : `Mínimo ${debt.minPayment == null ? "sin definir" : money(debt.minPayment)}`}
              {debt.monthsOverdue > 1 ? ` · ${debt.monthsOverdue} meses` : ""}
              {debt.currentBalance == null ? "" : ` · balance ${money(debt.currentBalance)}`}
            </p>
            {nombreCompartido || payAmbiguous(debt) ? <p className="hint caution-text" role="status">Hay acreedores con el mismo nombre o pagos por revisar. El movimiento se registrará, pero no se ajustará el atraso manual hasta confirmar su acreedor.</p> : null}
            {!nombreCompartido && !payAmbiguous(debt) && minimoCubierto ? <p className="hint">Mínimo del ciclo cubierto. Indica un monto solo si quieres registrar otro pago.</p> : null}
            {date > state?.today ? <p className="hint caution-text" role="status">Fecha futura: se guarda el movimiento, pero no cuenta como pago efectivo ni disminuye el atraso manual.</p> : null}
            {powerhouse?<div className="pat-editor-summary"><div><span>Acreedor</span><b>{debt.name}</b></div><div><span>Saldo manual</span><b>{money(debt.currentBalance)}</b></div><div><span>Mínimo mensual</span><b>{money(debt.minPayment)}</b></div></div>:null}
            <form className="add-form pago-form" onSubmit={submit}>
              <label className={powerhouse?"pat-form-field":"pat-label-legacy"}><span>Monto del pago</span>
              <input
                ref={amountRef}
                className="edit"
                aria-label="Monto del pago"
                aria-invalid={amountProblem ? true : undefined}
                aria-describedby={amountProblem ? amountProblemId : undefined}
                placeholder="Monto"
                inputMode="decimal"
                value={amount}
                disabled={saving||createdRef.current} onChange={(event) => {setAmount(event.target.value);setChanged(true);}}
              />
              {amountProblem && <small id={amountProblemId} className="hint caution-text" role="status">{amountProblem}</small>}</label>
              <label className={powerhouse?"pat-form-field":"pat-label-legacy"}><span>Fecha del pago</span>
              <input
                className="edit"
                type="date"
                aria-label="Fecha del pago"
                value={date}
                disabled={saving||createdRef.current} onChange={(event) => {setDate(event.target.value);setChanged(true);}}
              /></label>
              <label className={powerhouse?"pat-form-field":"pat-label-legacy"}><span>Cuenta de pago</span>
              <select
                className="edit txn-account"
                aria-label="Cuenta"
                value={accountId}
                disabled={saving||createdRef.current} onChange={(event) => {setAccountId(event.target.value);setChanged(true);}}
              >
                <option value="">Sin cuenta</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}
                  </option>
                ))}
              </select>
              {sugerida && accountId === sugerida ? <small className="hint">La de tu último pago</small> : null}</label>
              {powerhouse?<div className="pat-editor-preview" aria-live="polite"><strong>Impacto previo</strong><div><span>Movimiento de deuda</span><b>{montoOk?money(monto):"—"}</b></div><div><span>Mes del libro</span><b>{month?.label|| (creable?date.slice(0,7):"—")}</b></div><div><span>Saldo manual del acreedor</span><b>No cambia</b></div>{!accountId?<p className="hint caution-text">Sin cuenta: quedará pendiente de asignación.</p>:null}</div>:null}
              {problem?<p className="pat-editor-error" role="alert">{problem}</p>:null}
              <BotonAccion type="submit" ocupado={saving} disabled={createdRef.current||(!month && !creable) || !montoOk}>Registrar pago</BotonAccion>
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
        </div>, document.body
      ) : null}
    </>
  );
}
