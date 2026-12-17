import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { asDate, weekOf } from "../../server/finance.js";
import { expenseCategories, money, parseIso } from "./simpleModel.js";
import { hrefOf } from "./routes.js";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

/** El mes del plan que corresponde a una fecha (el gasto va al mes en que pasó). */
export function monthForDate(state, iso) {
  const date = parseIso(iso);
  return (state?.months?.plan || []).find(
    (month) => month.year === date.getFullYear() && month.month === date.getMonth() + 1,
  ) || null;
}

/** Construye el movimiento que guarda el gasto rápido. Sin categoría va a Pendientes. */
export function quickTxnBody(state, { amount, category, notes, date }) {
  const value = Number(String(amount).replace(",", "."));
  if (!Number.isFinite(value) || value <= 0) return { error: "Pon un monto mayor que cero" };
  const month = monthForDate(state, date);
  if (!month) return { error: "No hay un mes creado para esa fecha.", missingMonth: true };
  return {
    body: {
      monthId: month.id,
      week: weekOf(asDate(date), month.year, month.month) || 1,
      section: category?.group || "variable",
      name: category?.name || null,
      amount: Math.round(value * 100) / 100,
      date,
      notes: notes?.trim() || null,
    },
  };
}

/**
 * Crea el mes del plan que falte para cada fecha (por ejemplo, el primer gasto
 * de enero) y devuelve el estado nuevo. Así anotar nunca se traba por un mes
 * que nadie creó todavía.
 */
export async function ensurePlanMonths(state, dates) {
  let current = state;
  const done = new Set();
  for (const iso of dates) {
    if (monthForDate(current, iso)) continue;
    const date = parseIso(iso);
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    if (done.has(`${year}-${month}`)) continue;
    done.add(`${year}-${month}`);
    current = await api.createMonth({ year, month, kind: "plan" });
  }
  return current;
}

/**
 * Anotar un gasto en 2 toques: monto y guardar. Lo demás es opcional.
 * Se usa en la pestaña Hoy · Anotar y en la hoja «Gasto rápido».
 */
export default function GastoRapido({ state, save, onSaved, autoFocus = false }) {
  const [amount, setAmount] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const [category, setCategory] = useState(null);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(state.today);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const categories = expenseCategories(state);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const press = (key) => {
    setProblem("");
    setMessage("");
    setAmount((current) => {
      if (key === "⌫") return current.slice(0, -1);
      if (key === "." && current.includes(".")) return current;
      if (key === "." && !current) return "0.";
      if (current.includes(".") && current.split(".")[1].length >= 2) return current;
      if (current === "0" && key !== ".") return key;
      return `${current}${key}`;
    });
  };

  const submit = async (event) => {
    event?.preventDefault();
    if (busy) return;
    const check = quickTxnBody(state, { amount, category, notes, date });
    if (check.error && !check.missingMonth) {
      setProblem(check.error);
      return;
    }
    setBusy(true);
    try {
      let body = check.body;
      await save(async () => {
        const fresh = await ensurePlanMonths(state, [date]);
        const built = quickTxnBody(fresh, { amount, category, notes, date });
        if (built.error) throw new Error(built.error);
        body = built.body;
        return api.createTxn(body);
      });
      setMessage(`Guardado: ${money(body.amount, { cents: !Number.isInteger(body.amount) })}${body.name ? ` en ${body.name}` : " · pendiente de categoría"}.`);
      setAmount("");
      setNotes("");
      setCategory(null);
      setDate(state.today);
      setShowDetails(false);
      onSaved?.(body);
    } catch {
      // save() ya enseña el error arriba.
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="s-quick" onSubmit={submit} aria-label="Gasto rápido">
      <p className="s-quick-lead">Pon el monto. Lo demás puede esperar.</p>

      <label className="s-amount" htmlFor="s-quick-amount">
        <span className="s-amount-label">
          Monto <span className="s-tag">Obligatorio</span>
        </span>
        <span className="s-amount-field">
          <span aria-hidden="true">$</span>
          <input
            id="s-quick-amount"
            ref={inputRef}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={amount}
            onChange={(event) => {
              setProblem("");
              setMessage("");
              setAmount(event.target.value.replace(/[^0-9.,]/g, ""));
            }}
          />
        </span>
      </label>

      <button
        type="button"
        className="s-details-toggle"
        aria-expanded={showDetails}
        onClick={() => setShowDetails((open) => !open)}
      >
        Añadir detalles <span className="s-muted">· Opcional</span>
        <span aria-hidden="true">{showDetails ? "−" : "+"}</span>
      </button>

      {showDetails ? (
        <div className="s-details">
          <label className="s-field">
            <span>¿En qué fue?</span>
            <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Café, gasolina, farmacia…" />
          </label>
          <div className="s-field">
            <span>Categoría</span>
            <div className="s-chips" role="group" aria-label="Categoría">
              {categories.map((option) => {
                const active = category?.name === option.name && category?.group === option.group;
                return (
                  <button
                    type="button"
                    key={`${option.group}:${option.name}`}
                    className={active ? "s-chip is-on" : "s-chip"}
                    aria-pressed={active}
                    onClick={() => setCategory(active ? null : option)}
                  >
                    {option.name}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="s-field">
            <span>Fecha</span>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value || state.today)} />
          </label>
        </div>
      ) : null}

      <p className="s-hint">
        {date === state.today ? "Se guarda con fecha de hoy." : "Se guarda con la fecha que elegiste."}{" "}
        Si no eliges categoría, aparecerá en Pendientes.
      </p>

      <div className="s-keypad" aria-hidden="true">
        {KEYS.map((key) => (
          <button type="button" tabIndex={-1} key={key} onClick={() => press(key)}>
            {key}
          </button>
        ))}
      </div>

      {problem ? <p className="s-problem" role="alert">{problem}</p> : null}
      {message ? <p className="s-done" role="status">{message}</p> : null}

      <button type="submit" className="s-primary s-wide" disabled={busy || !amount}>
        {busy ? "Guardando…" : "Guardar gasto"}
      </button>
      <a className="s-link s-center" href={hrefOf("/plan")}>¿Varios gastos? Ve a Plan →</a>
    </form>
  );
}
