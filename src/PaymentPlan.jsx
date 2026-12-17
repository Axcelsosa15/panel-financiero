import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { money } from "./format";
import { validatePlan } from "../server/installments.js";
import "./paymentPlan.css";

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
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const cents = Math.round(Number(amount) * 100);
  const gap =
    cents -
    parts.reduce((sum, p) => sum + Math.round(Number(p.amount) * 100), 0);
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
    setBusy(true);
    setError("");
    try {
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
    }
  }
  return (
    <dialog
      className="pf-plan"
      ref={dialog}
      aria-labelledby="pf-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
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
            onClick={close}
          >
            Cerrar
          </button>
        </header>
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
          El vencimiento sigue siendo la fecha límite. Programa los abonos de un
          mismo mes. Los pagos registrados se aplican primero a la cuota más
          antigua.
        </p>
        {parts.map((part, i) => (
          <div key={i} className="pf-part">
            <label>
              Fecha {i + 1}
              <input
                className="edit"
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
            disabled={!cents}
            onClick={distribute}
          >
            Repartir por igual
          </button>
          <strong aria-live="polite">
            {gap
              ? (gap > 0 ? "Falta " : "Sobra ") + money(Math.abs(gap) / 100)
              : money(cents / 100) + " asignados"}
          </strong>
        </div>
        <label>
          Frecuencia del plan
          <select
            className="edit"
            value={repeat ? "monthly" : "once"}
            onChange={(e) => setRepeat(e.target.value === "monthly")}
          >
            <option value="once">Solo el mes elegido</option>
            <option value="monthly">Cada mes desde la primera fecha</option>
          </select>
        </label>
        <p className="hint">
          Fuera del plan se usa el día de vencimiento mensual. En meses cortos
          se usa el último día disponible. Guardar reemplaza el plan anterior
          sin registrar movimientos.
        </p>
        {day && parts.some((p) => Number(p.date.slice(-2)) > Number(day)) && (
          <strong className="caution-text">
            Hay cuotas después del vencimiento.
          </strong>
        )}
        {error && <p role="alert">{error}</p>}
        {item && (
          <details>
            <summary>Más acciones</summary>
            <p className="hint">
              Eliminar el concepto lo quita de{" "}
              {debt ? "Pasivos" : "Presupuesto"} junto con todas sus cuotas.
            </p>
            <button
              className="danger"
              type="button"
              disabled={busy}
              onClick={async () => {
                if (
                  !window.confirm(
                    "¿Eliminar " +
                      item.name +
                      " y todas sus cuotas de " +
                      (debt ? "Pasivos" : "Presupuesto") +
                      "?",
                  )
                )
                  return;
                setBusy(true);
                try {
                  await save(() =>
                    debt ? api.deleteDebt(item.id) : api.deleteBudget(item.id),
                  );
                  close();
                } catch (e) {
                  setError(e.message);
                  setBusy(false);
                }
              }}
            >
              Eliminar concepto
            </button>
          </details>
        )}
        <footer>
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
          <button disabled={busy || gap !== 0 || !name.trim()}>
            Guardar plan
          </button>
        </footer>
      </form>
    </dialog>
  );
}
