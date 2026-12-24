import { useEffect, useLayoutEffect, useRef, useState } from "react";
import TxnAccountField from "../TxnAccountField";
import { accountBody, blankAccount, localTime } from "../txnCapture.js";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import { asDate, weekOf } from "../../server/finance.js";
import { leerMonto } from "../../server/fieldParsers.js";
import { categoriasFrecuentes, expenseCategories, money, parseIso } from "./simpleModel.js";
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

/** Con ratón y pantalla ancha no hay teclado propio (simple.css): ahí se escribe normal. */
const sinTecladoPropio = () => window.matchMedia("(pointer: fine) and (min-width: 760px)").matches;

/** El borrador sin la cuenta o la categoría que borraste mientras la hoja estaba cerrada. */
export function borradorVigente(state, borrador) {
  if (!borrador) return null;
  const { account, category } = borrador;
  const hayCuenta = !account?.accountId || (state.accounts?.rows || []).some((row) => String(row.id) === String(account.accountId));
  const opciones = category?.group === "deuda" ? (state.debts?.rows || []).map((row) => ({ name: row.name, group: "deuda" })) : state.categories || [];
  const hayCategoria = !category || opciones.some((row) => row.name === category.name && row.group === category.group);
  return { ...borrador, account: hayCuenta ? account : blankAccount(), category: hayCategoria ? category : null };
}

/**
 * Anotar un gasto en 2 toques: monto y guardar. Lo demás es opcional.
 * Se usa en la pestaña Hoy · Anotar y en la hoja «Gasto rápido».
 * `borrador` es un ref opcional: guarda lo escrito si cierras la hoja sin guardar.
 */
export default function GastoRapido({ state, save, onSaved, onDirtyChange, autoFocus = false, initialDirection = "variable", borrador = null }) {
  // Solo se recupera si abres la hoja por el mismo acceso (gasto o ingreso).
  const [previo] = useState(() => (borrador?.current?.acceso === initialDirection ? borradorVigente(state, borrador.current) : null));
  const [recuperado, setRecuperado] = useState(Boolean(previo));
  const [amount, setAmount] = useState(previo?.amount ?? "");
  const [showDetails, setShowDetails] = useState(Boolean(previo?.showDetails));
  const [todas, setTodas] = useState(false);
  const [category, setCategory] = useState(previo?.category ?? null);
  const [notes, setNotes] = useState(previo?.notes ?? "");
  // Fecha y hora que no tocaste se ponen al día: el borrador pudo quedar de ayer.
  const [fechaTocada, setFechaTocada] = useState(Boolean(previo?.fechaTocada));
  const [date, setDate] = useState(previo?.fechaTocada ? previo.date : state.today);
  const [time, setTime] = useState(() => (previo?.fechaTocada ? previo.time : previo?.planned ? "" : localTime()));
  const [account, setAccount] = useState(() => previo?.account ?? blankAccount());
  const [method, setMethod] = useState(previo?.method ?? "");
  const [planned, setPlanned] = useState(Boolean(previo?.planned));
  const [direction, setDirection] = useState(previo?.direction ?? (initialDirection === "ingreso" ? "ingreso" : "variable"));
  const [mood, setMood] = useState(previo?.mood ?? null);
  const [tecladoPropio] = useState(() => !sinTecladoPropio());
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef=useRef(false);
  const inputRef = useRef(null);
  useDraftGuard(Boolean(amount || notes.trim()));
  const categories = direction === "variable" ? expenseCategories(state)
    : direction === "deuda" ? (state.debts?.rows || []).map((d) => ({ name: d.name, group: "deuda" }))
    : (state.categories || []).filter((c) => c.group === direction);
  const frecuentes = categoriasFrecuentes(state, categories);
  const igual = (a, b) => a?.name === b?.name && a?.group === b?.group;
  // La elegida siempre se ve, aunque no sea de las frecuentes.
  const visibles = todas ? [...frecuentes, ...categories.filter((option) => !frecuentes.includes(option))]
    : category && !frecuentes.some((option) => igual(option, category)) ? [...frecuentes, category] : frecuentes;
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

  useLayoutEffect(() => {
    if (borrador) borrador.current = dirty ? { acceso: initialDirection, amount, category, notes, date, time, fechaTocada, account, method, planned, direction, mood, showDetails } : null;
  });

  const limpiar = () => {
    setAmount("");
    setNotes("");
    setCategory(null);
    setDate(state.today);
    setTime(localTime());
    setFechaTocada(false);
    setAccount(blankAccount());
    setMethod("");
    setPlanned(false);
    setMood(null);
    setShowDetails(false);
    setTodas(false);
    setRecuperado(false);
  };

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
    if (direction === "deuda" && !category?.name) { setProblem("Elige el acreedor en Categoría."); setTodas(true); return; }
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
      limpiar();
      setDirection("variable");
      // La hoja se cierra ya (sale en un instante): el borrador se borra aquí.
      if (borrador) borrador.current = null;
      onSaved?.(body, text);
    } catch {
      // save() ya enseña el error arriba.
    } finally {
      busyRef.current=false;setBusy(false);
    }
  };

  // El scroll-margin no basta si el navegador cree que el foco ya es visible:
  // Guardar está pegado al fondo y puede taparlo sin afectar el scroll nativo.
  // Desplaza únicamente la hoja, nunca la página detrás ni el carrusel de chips.
  const revelarFoco = (event) => {
    const { currentTarget, target } = event;
    const sheet = currentTarget.closest(".s-sheet-quick");
    const primary = currentTarget.querySelector(".s-primary");
    if (!sheet || !primary || primary.contains(target)) return;
    const campo = target.getBoundingClientRect();
    const guardar = primary.getBoundingClientRect();
    const alto = sheet.getBoundingClientRect();
    if (campo.bottom > guardar.top - 8) {
      sheet.scrollTop += campo.bottom - guardar.top + 8;
    } else if (campo.top < alto.top + 8) {
      sheet.scrollTop += campo.top - alto.top - 8;
    }
  };

  const monto = leerMonto(amount).value;
  const variosGastos = <a className="s-link s-center" href={hrefOf("/plan")}>¿Varios gastos? Ve a Presupuesto →</a>;
  const accion = planned ? "Guardar previsto" : direction === "ingreso" ? "Guardar ingreso" : direction === "deuda" || direction === "ahorro" ? "Guardar movimiento" : "Guardar gasto";

  return (
    <form className="s-quick" onSubmit={submit} onFocus={revelarFoco} aria-label="Gasto rápido">
      {recuperado ? (
        <p className="s-quick-previo" role="status">
          Seguimos donde lo dejaste.
          <button type="button" className="s-link-btn" onClick={() => { limpiar(); setDirection(initialDirection === "ingreso" ? "ingreso" : "variable"); inputRef.current?.focus({ preventScroll: true }); }}>Empezar de cero</button>
        </p>
      ) : null}
      <label className="s-amount" htmlFor="s-quick-amount">
        <span className="s-amount-label">
          Monto <span className="s-tag">Obligatorio</span>
        </span>
        <span className="s-amount-field">
          <span aria-hidden="true">$</span>
          <input
            id="s-quick-amount"
            ref={inputRef}
            /* «none»: con el teclado propio a la vista, el del iPhone taparía Guardar. */
            inputMode={tecladoPropio ? "none" : "decimal"}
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

      <div className="s-keypad" role="group" aria-label="Teclado del monto">
        {KEYS.map((key) => (
          <button type="button" tabIndex={-1} key={key} aria-label={key === "⌫" ? "Borrar última cifra" : key === "." ? "Punto decimal" : undefined} onClick={() => press(key)}>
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

      <div className="s-field s-quick-cats">
        <span>Categoría <span className="s-muted">· Opcional</span></span>
        {!categories.length ? (
          <p className="s-muted">
            {direction === "deuda"
              ? <>No tienes deudas guardadas. <a href={hrefOf("/plan/pasivos")}>Agregar una en Pasivos →</a></>
              : <>No tienes categorías de {direction === "ingreso" ? "entradas" : direction === "ahorro" ? "ahorro" : "gastos"}. <a href={hrefOf("/herramientas/categorias")}>Agregar en Categorías →</a></>}
          </p>
        ) : (
          <div className={todas ? "s-chips is-todas" : "s-chips"} role="group" aria-label="Categoría">
            {visibles.map((option) => {
              const active = igual(category, option);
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
            {categories.length > frecuentes.length ? (
              <button type="button" className="s-chip s-chip-mas" aria-expanded={todas} onClick={() => setTodas((open) => !open)}>
                {todas ? "Ver menos" : `Todas (${categories.length})`}
              </button>
            ) : null}
          </div>
        )}
      </div>

      <div className="s-capture-modes" role="group" aria-label="Estado del movimiento">
        <button type="button" className={planned ? "s-chip" : "s-chip is-on"} aria-pressed={!planned} onClick={() => { setPlanned(false); setDate(state.today); setTime(localTime()); setFechaTocada(false); }}>Realizado</button>
        <button type="button" className={planned ? "s-chip is-on" : "s-chip"} aria-pressed={planned} onClick={() => { setPlanned(true); setTime(""); setShowDetails(true); }}>Previsto</button>
      </div>
      <div className="s-capture-modes s-capture-directions" role="group" aria-label="Dirección del movimiento">
        {[["variable", "Salida"], ["ingreso", "Entrada"], ["deuda", "Deuda"], ["ahorro", "Ahorro"]].map(([id, label]) => <button key={id} type="button" className={direction === id ? "s-chip is-on" : "s-chip"} aria-pressed={direction === id} onClick={() => { setDirection(id); setCategory(null); setTodas(false); }}>{label}</button>)}
      </div>

      <TxnAccountField accounts={state.accounts?.rows || []} value={account} onChange={setAccount} disabled={busy} />
      <div className="s-capture-datetime">
        <label className="s-field"><span>{planned ? "Fecha prevista" : "Fecha"}</span><input type="date" value={date} max={planned ? undefined : state.today} required onChange={(event) => { setFechaTocada(true); setDate(event.target.value); setTime(!planned && event.target.value === state.today ? localTime() : ""); }} /></label>
        <label className="s-field"><span>{planned ? "Hora prevista (opcional)" : "Hora"}</span><input type="time" step="1" value={time} onChange={(event) => { setFechaTocada(true); setTime(event.target.value); }} /></label>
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

      {/* La tapa opaca del botón pegado al fondo oculta cualquier enlace
          detrás de él. En la hoja se coloca antes y en Hoy conserva su lugar. */}
      {borrador ? variosGastos : null}
      <BotonAccion type="submit" className="s-primary s-wide" ocupado={busy} disabled={!amount}>
        {monto > 0 ? `${accion} · ${money(monto, { cents: !Number.isInteger(monto) })}` : accion}
      </BotonAccion>
      {!borrador ? variosGastos : null}
    </form>
  );
}
