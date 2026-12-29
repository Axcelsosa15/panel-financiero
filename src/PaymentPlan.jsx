import {useMaster} from "./master/Master.jsx";
import {useDraftGuard} from "./draftGuard.js";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "./api";
import BotonAccion from "./BotonAccion.jsx";
import { money } from "./format";
import { validatePlan } from "../server/installments.js";
import "./paymentPlan.css";

export { default as DebtExitPlan } from "./DebtExitPlan.jsx";

export function PlanButton({ item, source, today, save, children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={item ? "ghost" : ""}
        onClick={() => setOpen(true)}
      >
        {children || (item?.plan ? "Editar cuotas" : "Dividir")}
      </button>
      {open && (
        <Editor
          {...{ item, source, today, save }}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Editor({ item, source, today, save, close }) {
  const {powerhouse}=useMaster();
  const debt = source === "deuda";
  const dialog = useRef(null);
  const [name, setName] = useState(item?.name || "");
  const [amount, setAmount] = useState(
    (debt ? item?.minPayment : item?.monthlyAmount) ?? "",
  );
  const [day, setDay] = useState(item?.dueDay ?? "");
  const [repeat, setRepeat] = useState(item?.plan?.repeat ?? !item);
  const [parts, setParts] = useState(
    item?.plan?.parts || [{ date: item?.nextDue || today, amount, note: "" }],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef=useRef(false);
  const initial=useRef(JSON.stringify([name,amount,day,repeat,parts]));
  const dirty=initial.current!==JSON.stringify([name,amount,day,repeat,parts]);
  useDraftGuard(dirty);
  function requestClose(){if(busyRef.current)return;if(powerhouse&&dirty&&!window.confirm("¿Descartar los cambios del plan sin guardarlos?"))return;close();}
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const lastDate = useRef(null);
  const previousCount = useRef(parts.length);
  useEffect(() => {
    if (parts.length > previousCount.current) {
      lastDate.current?.focus({ preventScroll: true });
      lastDate.current?.closest(".pf-part")?.scrollIntoView({ block: "start" });
    }
    previousCount.current = parts.length;
  }, [parts.length]);
  const cents = Math.round(Number(amount) * 100);
  const gap =
    cents -
    parts.reduce((sum, p) => sum + Math.round(Number(p.amount) * 100), 0);
  const incomplete = parts.findIndex(p => !p.date || !(Number(p.amount) > 0));
  const otherMonth = parts.findIndex(p => p.date && parts[0].date &&
    p.date.slice(0, 7) !== parts[0].date.slice(0, 7));
  const issue = !name.trim() ? "Indica el concepto"
    : !(cents > 0) ? "Indica el total mensual"
    : incomplete >= 0 ? `Cuota ${incomplete + 1} sin ${parts[incomplete].date ? "importe" : "fecha"}`
    : otherMonth >= 0 ? `Cuota ${otherMonth + 1} fuera del mes`
    : gap ? (gap > 0 ? "Falta " : "Sobra ") + money(Math.abs(gap) / 100)
    : "";
  const change = (i, patch) =>
    setParts(parts.map((p, j) => (i === j ? { ...p, ...patch } : p)));
  function distribute() {
    setParts(
      parts.map((p, i) => ({
        ...p,
        amount:
          (Math.floor(cents / parts.length) +
            (i < cents % parts.length ? 1 : 0)) /
          100,
      })),
    );
  }
  async function commit(reset = false) {
    if(busyRef.current)return;busyRef.current=true;setBusy(true);
    setError("");
    try {
      if (item?.plan?.cycles && !confirm("Reemplazar la serie elimina los ajustes individuales. ¿Continuar?")) {busyRef.current=false;setBusy(false); return;}
      const plan = reset ? null : validatePlan({ repeat, parts }, amount);
      const dueDay =
        day || Number(plan?.parts.at(-1).date.slice(-2)) || item?.dueDay;
      const body = reset
        ? { plan: null }
        : {
            name: name.trim(),
            dueDay,
            plan,
            [debt ? "minPayment" : "monthlyAmount"]: amount,
          };
      if (item && body.name === item.name) delete body.name;
      await save(() =>
        !item
          ? api.createBudget({ ...body, group: "fijo" })
          : debt
            ? api.patchDebt(item.id, body)
            : api.patchBudget(item.id, body),
      );
      close();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }finally{busyRef.current=false;}
  }
  return createPortal(
    <dialog
      className={(source === "deuda" ? "pf-plan pf-plan-deuda" : "pf-plan")+(powerhouse?" pat-series-editor":"")}
      ref={dialog}
      aria-labelledby="pf-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) requestClose();
      }}
    >
      <form
        onChange={() => setError("")}
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        <header>
          <h2 id="pf-title">{item ? "Programar pagos" : "Nuevo gasto fijo"}</h2>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={requestClose}
          >
            Cerrar
          </button>
        </header>
        {powerhouse?<div className="pat-series-summary"><div><span>Concepto</span><b>{name||"Nuevo"}</b></div><div><span>Total mensual</span><b>{money(cents/100)}</b></div><div><span>Saldo sin asignar</span><b className={gap?"caution-text":""}>{money(gap/100)}</b></div></div>:null}
        <div className="pf-content">
          {powerhouse&&item?.plan?.cycles?<p className="pat-editor-warning" role="status">Esta serie tiene ajustes individuales. Reemplazarla puede quitarlos; confirma el alcance antes de guardar.</p>:null}
          <label>
            Concepto
            <input
              className="edit"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="pf-pair">
            <label>
              {debt ? "Mínimo mensual" : "Total mensual"} ($)
              <input
                className="edit"
                required
                inputMode="decimal"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (parts.length === 1) change(0, { amount: e.target.value });
                }}
              />
            </label>
            <label>
              Día de vencimiento
              <input
                className="edit"
                inputMode="numeric"
                type="number"
                min="1"
                max="31"
                placeholder="Última cuota"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
          </div>
          <p className="hint">
            Elige fechas del mismo mes. Cada abono cubre primero la cuota más antigua.
          </p>
          {parts.map((part, i) => (
            <div key={i} className="pf-part">
              <label>
                Fecha {i + 1}
                <input
                  className="edit"
                  ref={i === parts.length - 1 ? lastDate : null}
                  type="date"
                  required
                  value={part.date}
                  onChange={(e) => change(i, { date: e.target.value })}
                />
              </label>
              <label>
                Cuota {i + 1} ($)
                <input
                  className="edit"
                  required
                  inputMode="decimal"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={part.amount}
                  onChange={(e) => change(i, { amount: e.target.value })}
                />
              </label>
              <input
                className="edit"
                placeholder="Nota opcional"
                aria-label={"Nota " + (i + 1)}
                maxLength={120}
                value={part.note}
                onChange={(e) => change(i, { note: e.target.value })}
              />
              <button
                type="button"
                className="ghost"
                aria-label={`Quitar cuota ${i + 1}`}
                disabled={parts.length === 1}
                onClick={() => setParts(parts.filter((_, j) => i !== j))}
              >
                Quitar
              </button>
            </div>
          ))}
          <div className="pf-tools">
            <button
              className="ghost"
              type="button"
              disabled={parts.length >= 31}
              onClick={() =>
                setParts([
                  ...parts,
                  { date: "", amount: gap > 0 ? gap / 100 : "", note: "" },
                ])
              }
            >
              + Fecha
            </button>
            <button
              className="ghost"
              type="button"
              disabled={cents < parts.length}
              onClick={distribute}
            >
              Repartir por igual
            </button>
          </div>
          <label>
            Frecuencia del plan
            <select
              className="edit"
              value={repeat ? "monthly" : "once"}
              onChange={(e) => setRepeat(e.target.value === "monthly")}
            >
              <option value="once">Solo el mes elegido</option>
              <option value="monthly">Cada mes</option>
            </select>
          </label>
          <p className="hint">
            {repeat && "El plan empieza en el mes de la primera cuota. "}
            Fuera del plan se usa el día de vencimiento mensual. En meses cortos
            se usa el último día disponible. Guardar reemplaza el plan anterior
            sin registrar movimientos.
          </p>
          {day && parts.some((p) => Number(p.date.slice(-2)) > Number(day)) && (
            <strong className="caution-text">
              Hay cuotas después del vencimiento.
            </strong>
          )}
          {item && (
            <details>
              <summary>Más acciones</summary>
              {item?.plan && (
                <button
                  className="ghost"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "¿Volver al vencimiento mensual sin borrar movimientos?",
                      )
                    )
                      commit(true);
                  }}
                >
                  Quitar plan
                </button>
              )}
              <p className="hint">
                Eliminar el concepto lo quita de{" "}
                {debt ? "Pasivos" : "Presupuesto"} junto con todas sus cuotas.
              </p>
              <button
                className="danger"
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (busyRef.current ||
                    !window.confirm(
                      "¿Eliminar " +
                        item.name +
                        " y todas sus cuotas de " +
                        (debt ? "Pasivos" : "Presupuesto") +
                        "?",
                    )
                  )
                    return;
                  busyRef.current=true;setBusy(true);
                  try {
                    await save(() =>
                      debt ? api.deleteDebt(item.id) : api.deleteBudget(item.id),
                    );
                    close();
                  } catch (e) {
                    setError(e.message);
                    setBusy(false);
                  } finally { busyRef.current=false; }
                }}
              >
                Eliminar concepto
              </button>
            </details>
          )}
        </div>
        <footer>
          <div className="pf-status" aria-live="polite">
            <span>{parts.length} {parts.length === 1 ? "cuota" : "cuotas"} · {repeat ? "Mensual" : "Una vez"}</span>
            {error ? <p role="alert">{error}</p> : (
              <strong>{issue || money(cents / 100) + " asignados"}</strong>
            )}
          </div>
          <BotonAccion type="submit" ocupado={busy} disabled={!!issue}>Guardar plan</BotonAccion>
        </footer>
      </form>
    </dialog>,
    document.body,
  );
}

