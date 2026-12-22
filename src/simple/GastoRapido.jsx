import { useEffect, useLayoutEffect, useRef, useState } from "react";
import TxnAccountField from "../TxnAccountField";
import { accountBody, blankAccount, localTime } from "../txnCapture.js";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import { asDate, weekOf } from "../../server/finance.js";
import { leerMonto } from "../../server/fieldParsers.js";
import { expenseCategories, money, parseIso } from "./simpleModel.js";
import { hrefOf } from "./routes.js";
import { mensajeFechaLejana, mesCreable } from "../planMonths.js";
import { TXN_MOODS, TXN_MOOD_LABEL } from "../../server/txnMood.js";
import { useDraftGuard } from "../draftGuard.js";
import { cuentaDeCategoria } from "./topes.js";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

/** El mes del plan que corresponde a una fecha (el gasto va al mes en que pasó). */
export function monthForDate(state, iso) {
  const date = parseIso(iso);
  return (state?.months?.plan || []).find(
    (month) => month.year === date.getFullYear() && month.month === date.getMonth() + 1,
  ) || null;
}

/** Construye el movimiento que guarda el gasto rápido. Sin categoría va a Pendientes. */
export function quickTxnBody(state, { amount, category, notes, date, time, method, account = blankAccount(), direction = "variable", mood = null }) {
  const { value, error } = leerMonto(amount);
  if (error) return { error };
  if (!(value > 0)) return { error: "Pon un monto mayor que cero" };
  const month = monthForDate(state, date);
  if (!month) return { error: "No hay un mes creado para esa fecha.", missingMonth: true };
  return {
    body: {
      monthId: month.id,
      week: weekOf(asDate(date), month.year, month.month) || 1,
      section: category?.group || direction,
      name: category?.name || null,
      amount: value,
      date,
      time: time || null,
      method: method?.trim() || null,
      ...accountBody(account),
      notes: notes?.trim() || null,
      mood: mood || null,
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
    if (!mesCreable(current?.today || state?.today, iso)) throw new Error(mensajeFechaLejana(iso));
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
export default function GastoRapido({ state, save, onSaved, onDirtyChange, autoFocus = false, initialDirection = "variable" }) {
  const [amount, setAmount] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const [category, setCategory] = useState(null);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(state.today);
  const [time, setTime] = useState(() => localTime());
  const [account, setAccount] = useState(blankAccount);
  const [method, setMethod] = useState("");
  const [planned, setPlanned] = useState(false);
  const [direction, setDirection] = useState(initialDirection === "ingreso" ? "ingreso" : "variable");
  const [mood, setMood] = useState(null);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef=useRef(false);
  const inputRef = useRef(null);
  useDraftGuard(Boolean(amount || notes.trim()));
  const categories = direction === "variable" ? expenseCategories(state)
    : direction === "deuda" ? (state.debts?.rows || []).map((d) => ({ name: d.name, group: "deuda" }))
    : (state.categories || []).filter((c) => c.group === direction);
  // La emoción solo se pregunta en gastos ya hechos: un toque y opcional.
  const askMood = !planned && direction === "variable";

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  // La hoja de Gasto rápido no se cierra con un toque fuera si ya escribiste algo.
  // useLayoutEffect y no useEffect: el aviso tiene que llegar antes de que
  // el toque fuera se procese; con el efecto normal había una carrera y en
  // CI la hoja se cerraba con el monto escrito (verify-simple-browser).
  const dirty = Boolean(amount || notes.trim());
  useLayoutEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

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
    if (busyRef.current) return;
    if (!date || (!planned && date > state.today)) { setProblem("Para fechas futuras, usa Previsto."); return; }
    if (direction === "deuda" && !category?.name) { setProblem("Elige el acreedor en Categoría."); setShowDetails(true); return; }
    if (planned && !notes.trim() && !category?.name) { setProblem("Pon un concepto para identificar el movimiento previsto."); return; }
    const input = { amount, category, notes, date, time, method, account, direction, mood: askMood ? mood : null };
    const check = quickTxnBody(state, input);
    if (check.error && !check.missingMonth) {
      setProblem(check.error);
      return;
    }
    busyRef.current=true;setBusy(true);
    try {
      let body = check.body;
      if (planned) {
        const { value } = leerMonto(amount);
        await save(() => api.createPlan({ name: notes.trim() || category.name, amount: value, dueDate: date, dueTime: time || null, section: category?.group || direction, category: category?.name || null, ...accountBody(account) }));
        body = { amount: value, name: notes.trim() || category?.name };
      } else {
      if (!(await confirmLedgerName({ next: category?.name, section: category?.group || direction, accountId: account.accountId, accounts: state.accounts?.rows, txns: (state.ledger || []).flatMap((m) => m.transactions || []), manualPayments: state.manualPayments }))) return;
      await save(async () => {
        const fresh = await ensurePlanMonths(state, [date]);
        const built = quickTxnBody(fresh, input);
        if (built.error) throw new Error(built.error);
        body = built.body;
        return api.createTxn(body);
      });
      }
      const kind = category?.group || direction;
      const where = body.name ? `${kind === "ingreso" ? " de" : " en"} ${body.name}` : ["variable", "fijo"].includes(kind) && !planned ? " · queda en Pendientes para ponerle categoría" : "";
      const text = `${planned ? "Previsto" : "Guardado"}: ${money(body.amount, { cents: !Number.isInteger(body.amount) })}${where}.`;
      setMessage(text);
      setAmount("");
      setNotes("");
      setCategory(null);
      setDate(state.today);
      setTime(localTime());
      setAccount(blankAccount());
      setMethod("");
      setPlanned(false);
      setDirection("variable");
      setMood(null);
      setShowDetails(false);
      onSaved?.(body, text);
    } catch {
      // save() ya enseña el error arriba.
    } finally {
      busyRef.current=false;setBusy(false);
    }
  };

  return (
    <form className="s-quick" onSubmit={submit} aria-label="Gasto rápido">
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

      <div className="s-keypad" aria-hidden="true">
        {KEYS.map((key) => (
          <button type="button" tabIndex={-1} key={key} onClick={() => press(key)}>
            {key === "⌫" ? (
              /* Ícono y no el glifo ⌫: Safari lo pintaba blanco sobre fondo
                 claro y la tecla de borrar no se veía. */
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 5H9L2 12l7 7h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z" />
                <path d="m12 9 6 6M18 9l-6 6" />
              </svg>
            ) : key}
          </button>
        ))}
      </div>

      <div className="s-capture-modes" role="group" aria-label="Estado del movimiento">
        <button type="button" className={planned ? "s-chip" : "s-chip is-on"} aria-pressed={!planned} onClick={() => { setPlanned(false); setDate(state.today); setTime(localTime()); }}>Realizado</button>
        <button type="button" className={planned ? "s-chip is-on" : "s-chip"} aria-pressed={planned} onClick={() => { setPlanned(true); setTime(""); setShowDetails(true); }}>Previsto</button>
      </div>
      <div className="s-capture-modes" role="group" aria-label="Dirección del movimiento">
        {[["variable", "Salida"], ["ingreso", "Entrada"], ["deuda", "Deuda"], ["ahorro", "Ahorro"]].map(([id, label]) => <button key={id} type="button" className={direction === id ? "s-chip is-on" : "s-chip"} aria-pressed={direction === id} onClick={() => { setDirection(id); setCategory(null); if (id === "deuda") setShowDetails(true); }}>{label}</button>)}
      </div>

      <TxnAccountField accounts={state.accounts?.rows || []} value={account} onChange={setAccount} disabled={busy} />
      <div className="s-capture-datetime">
        <label className="s-field"><span>{planned ? "Fecha prevista" : "Fecha"}</span><input type="date" value={date} max={planned ? undefined : state.today} required onChange={(event) => { setDate(event.target.value); setTime(!planned && event.target.value === state.today ? localTime() : ""); }} /></label>
        <label className="s-field"><span>{planned ? "Hora prevista (opcional)" : "Hora"}</span><input type="time" step="1" value={time} onChange={(event) => setTime(event.target.value)} /></label>
      </div>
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
            <span>Concepto / nota</span>
            <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Café, gasolina, farmacia…" />
          </label>
          <div className="s-field">
            <span>Categoría</span>
            {!categories.length ? (
              <p className="s-muted">
                {direction === "deuda"
                  ? <>No tienes deudas guardadas. <a href={hrefOf("/plan/pasivos")}>Agregar una en Pasivos →</a></>
                  : <>No tienes categorías de {direction === "ingreso" ? "entradas" : direction === "ahorro" ? "ahorro" : "gastos"}. <a href={hrefOf("/herramientas/categorias")}>Agregar en Categorías →</a></>}
              </p>
            ) : null}
            <div className="s-chips" role="group" aria-label="Categoría">
              {categories.map((option) => {
                const active = category?.name === option.name && category?.group === option.group;
                return (
                  <button
                    type="button"
                    key={`${option.group}:${option.name}`}
                    className={active ? "s-chip is-on" : "s-chip"}
                    aria-pressed={active}
                    onClick={() => {
                      setCategory(active ? null : option);
                      // Categoría conectada a una cuenta en Presupuesto:
                      // esa cuenta queda elegida sola (si no pusiste otra).
                      if (!active && !account.accountId && !account.newAccount) {
                        const cuentaId = cuentaDeCategoria(state, option.group, option.name);
                        if (cuentaId != null) setAccount({ accountId: String(cuentaId), newAccount: null });
                      }
                    }}
                  >
                    {option.name}
                  </button>
                );
              })}
            </div>
          </div>
          {!planned ? <label className="s-field"><span>Método de pago</span><input value={method} onChange={(event) => setMethod(event.target.value)} placeholder="ACH, débito, tarjeta…" /></label> : null}
      {askMood ? (
        <div className="s-field s-mood">
          <span id="s-quick-mood">¿Cómo te sentías? <span className="s-muted">· Opcional</span></span>
          <div className="s-chips" role="group" aria-labelledby="s-quick-mood">
            {TXN_MOODS.map((id) => (
              <button
                type="button"
                key={id}
                className={mood === id ? "s-chip is-on" : "s-chip"}
                aria-pressed={mood === id}
                onClick={() => setMood(mood === id ? null : id)}
              >
                {TXN_MOOD_LABEL[id]}
              </button>
            ))}
          </div>
        </div>
      ) : null}

        </div>
      ) : null}

      <p className="s-hint">
        {planned ? "Se guarda en Metas · Próximos. No cambia el saldo hasta confirmarlo." : "La cuenta y la hora se guardan con el movimiento. Puedes completar lo pendiente después."}
      </p>

      {problem ? <p className="s-problem" role="alert">{problem}</p> : null}
      {message ? <p className="s-done" role="status">{message}</p> : null}

      <BotonAccion type="submit" className="s-primary s-wide" ocupado={busy} disabled={!amount}>
        {planned ? "Guardar previsto" : direction === "ingreso" ? "Guardar ingreso" : direction === "deuda" || direction === "ahorro" ? "Guardar movimiento" : "Guardar gasto"}
      </BotonAccion>
      <a className="s-link s-center" href={hrefOf("/plan")}>¿Varios gastos? Ve a Plan →</a>
    </form>
  );
}
