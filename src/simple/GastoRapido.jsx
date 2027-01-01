import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import TxnAccountField from "../TxnAccountField";
import { accountBody, blankAccount, localTime } from "../txnCapture.js";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import FondeoRapido from "./FondeoRapido.jsx";
import { asDate, weekOf } from "../../server/finance.js";
import { leerMonto } from "../../server/fieldParsers.js";
import { reglaParaCaptura } from "../../server/reglasSettings.js";
import { categoriasFrecuentes, expenseCategories, money, parseIso, plantillasFrecuentes } from "./simpleModel.js";
import { repeatSuggestions } from "../../server/recurring.js";
import { hrefOf } from "./routes.js";
import { mensajeFechaLejana, mesCreable, mesDelLibro } from "../planMonths.js";
import { TXN_MOODS, TXN_MOOD_LABEL } from "../../server/txnMood.js";
import { setRetainedDraft, useDraftGuard } from "../draftGuard.js";
import { cuentaDeCategoria, topesHoy } from "./topes.js";
import { previewCategorySpend } from "./gastoCategoryPreview.js";
import "./gasto-category-preview.css";
import { dayKey, isPastPanelDay } from "../dayClock.js";
import { cargarPrefsControl, veredictoGasto, avisoSemanaWidget } from "./controlDiario.js";
import { gastoCashProjection, gastoCashRisk } from "./gastoLiquidity.js";
import { fechaCorta } from "../format.js";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

/** El mes del libro que corresponde a una fecha (el gasto va al mes en que pasó). */
export const monthForDate = mesDelLibro;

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

/** El día y la hora de este momento. El día es el del panel, o el nuevo si ya pasó la medianoche. */
const momentoActual = (today) => {
  const now = new Date();
  return { date: isPastPanelDay(today, now) ? dayKey(now) : today, time: localTime(now) };
};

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
 * Mientras tenga algo, una recarga avisa o espera (setRetainedDraft).
 */
export default function GastoRapido({ state, save, onSaved, onDirtyChange, autoFocus = false, initialDirection = "variable", borrador = null, prefill = null }) {
  // Solo se recupera desde el mismo acceso; una acción explícita inicia con
  // sus propios valores después de que SimpleApp confirme cualquier conflicto.
  const [previo] = useState(() => (!prefill && borrador?.active && borrador.isCurrent() && borrador?.current?.acceso === initialDirection ? borradorVigente(state, borrador.current) : null));
  const [recuperado, setRecuperado] = useState(Boolean(previo));
  const [amount, setAmount] = useState(previo?.amount ?? prefill?.amount ?? "");
  const [showDetails, setShowDetails] = useState(Boolean(previo ? previo.showDetails : prefill?.notes));
  const [todas, setTodas] = useState(false);
  const [chosenCategory, setCategory] = useState(previo?.category ?? prefill?.category ?? null);
  const [categoryManual, setCategoryManual] = useState(Boolean(previo?.categoryManual || previo?.category || prefill?.category));
  const [notes, setNotes] = useState(previo?.notes ?? prefill?.notes ?? "");
  // Fecha y hora que no tocaste se ponen al día: el borrador pudo quedar de ayer.
  const [fechaTocada, setFechaTocada] = useState(Boolean(previo?.fechaTocada));
  const [date, setDate] = useState(previo?.fechaTocada ? previo.date : state.today);
  const [time, setTime] = useState(() => (previo?.fechaTocada ? previo.time : previo?.planned ? "" : localTime()));
  const [account, setAccount] = useState(() => {
    if (previo?.account) return previo.account;
    // Lo que trae el buscador lleva la cuenta conectada a esa categoría, como al tocarla.
    const cuentaId = prefill?.category ? cuentaDeCategoria(state, prefill.category.group, prefill.category.name) : null;
    return cuentaId != null ? { accountId: String(cuentaId), newAccount: null } : blankAccount();
  });
  const [method, setMethod] = useState(previo?.method ?? "");
  const [planned, setPlanned] = useState(Boolean(previo?.planned));
  const [direction, setDirection] = useState(previo?.direction ?? prefill?.direction ?? (initialDirection === "ingreso" ? "ingreso" : "variable"));
  const [mood, setMood] = useState(previo?.mood ?? null);
  const [repeatMode, setRepeatMode] = useState(previo?.repeatMode ?? "");
  const [tecladoPropio] = useState(() => !sinTecladoPropio());
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  // Fondeo desde el + (lista 1, punto 26): compra de cuenta o payout.
  const [fondeo, setFondeo] = useState(false);
  const busyRef=useRef(false);
  const inputRef = useRef(null);
  const formRef = useRef(null);
  const categoryRef = useRef(null);
  const dateRef = useRef(null);
  const notesRef = useRef(null);
  const problemRef = useRef(null);
  const problemId = useId();
  const reportProblem = (message, field) => setProblem({ message, field });
  const clearProblem = field => setProblem(current => current?.field === field ? null : current);
  const invalidField = field => problem?.field === field ? true : undefined;
  const problemDescription = field => problem?.field === field ? problemId : undefined;
  const problemAt = field => problem?.field === field
    ? <p id={problemId} ref={problemRef} className="s-problem" role="alert">{problem.message}</p>
    : null;
  useLayoutEffect(() => {
    if (!problem || !problemRef.current || !formRef.current) return;
    const fields = {
      amount: inputRef.current,
      category: categoryRef.current?.querySelector("button:not(:disabled),a[href]") || categoryRef.current,
      date: dateRef.current,
      notes: notesRef.current,
    };
    const field = fields[problem.field];
    if (!field) return;
    // A sticky save action can be visible long before the invalid field.
    // Focus the correction target and reveal BOTH it and the adjacent message
    // within the current scroll surface, never the page behind a modal.
    field.focus({ preventScroll: true });
    const form = formRef.current;
    const sheet = form.closest(".s-sheet-quick");
    const primary = form.querySelector(".s-primary")?.getBoundingClientRect();
    const outerTop = sheet?.getBoundingClientRect().top
      ?? document.querySelector(".simple .s-top")?.getBoundingClientRect().bottom;
    const outerBottom = sheet?.getBoundingClientRect().bottom
      ?? document.querySelector(".simple .s-flows-bottom")?.getBoundingClientRect().top;
    const top = Math.max(0, outerTop ?? 0) + 8;
    const bottom = Math.min(window.innerHeight, outerBottom ?? window.innerHeight, primary?.top ?? window.innerHeight) - 8;
    const a = field.getBoundingClientRect(), e = problemRef.current.getBoundingClientRect();
    const bounds = { top: Math.min(a.top, e.top), bottom: Math.max(a.bottom, e.bottom) };
    const rect = bounds.bottom - bounds.top <= bottom - top ? bounds : e;
    const delta = rect.bottom > bottom ? rect.bottom - bottom : rect.top < top ? rect.top - top : 0;
    if (delta) {
      if (sheet) sheet.scrollTop += delta;
      else window.scrollBy({ top: delta, behavior: "instant" });
    }
  }, [problem]);
  // The sheet can be configured before entering an amount. Treat explicit
  // selections as draft data, not just typed text. Auto clock/default fields
  // are not edits and must not produce a retained empty draft.
  const defaultDirection = initialDirection === "ingreso" ? "ingreso" : "variable";
  const dirty = Boolean(amount || notes.trim() || chosenCategory || fechaTocada
    || account.accountId || account.newAccount || method.trim() || planned
    || mood != null || direction !== defaultDirection || Boolean(repeatMode));
  useDraftGuard(dirty);
  // Mientras no toques la fecha ni la hora, el gasto es de «ahora»: lo que se
  // ve sigue al reloj, y al guardar se vuelve a leer (submit). No se mueve con
  // el foco en esos campos, para no cambiar el selector abierto.
  const esAhora = !fechaTocada && !planned;
  useEffect(() => {
    if (!esAhora) return undefined;
    const alDia = () => {
      if (document.visibilityState !== "visible" || document.activeElement?.closest?.(".s-capture-datetime")) return;
      const ahora = momentoActual(state.today);
      setDate(ahora.date);
      setTime(ahora.time);
    };
    const reloj = window.setInterval(alDia, 20_000);
    document.addEventListener("visibilitychange", alDia);
    return () => {
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", alDia);
    };
  }, [esAhora, state.today]);
  const categories = direction === "variable" ? expenseCategories(state)
    : direction === "deuda" ? (state.debts?.rows || []).map((d) => ({ name: d.name, group: "deuda" }))
    : (state.categories || []).filter((c) => c.group === direction);
  const ruledCategory = reglaParaCaptura(notes, direction, state.settings?.reglas, categories);
  const suggestedCategory = !categoryManual && !chosenCategory ? ruledCategory : null;
  const category = chosenCategory || suggestedCategory;
  const frecuentes = categoriasFrecuentes(state, categories);
  const igual = (a, b) => a?.name === b?.name && a?.group === b?.group;
  // La elegida siempre se ve, aunque no sea de las frecuentes.
  const visibles = todas ? [...frecuentes, ...categories.filter((option) => !frecuentes.includes(option))]
    : category && !frecuentes.some((option) => igual(option, category)) ? [...frecuentes, category] : frecuentes;
  // Gastos que repites tal cual: un toque llena monto, categoría y nota.
  // Solo con el formulario vacío, para no pisar lo que ya escribiste.
  const plantillas = direction === "variable" && !planned && !amount && !category && !notes.trim() ? plantillasFrecuentes(state, categories) : [];
  const repetir = !planned && !amount && !category && !notes.trim()
    ? repeatSuggestions({ ...state, txns: (state.ledger || []).flatMap((row) => row.transactions || []) }, { today: state.today })
    : [];
  const usarPlantilla = (plantilla) => {
    setProblem(null);
    setMessage("");
    setAmount(String(plantilla.amount));
    setCategory(plantilla.category);
    setCategoryManual(true);
    if (plantilla.notes) setNotes(plantilla.notes);
    if (plantilla.method) setMethod(plantilla.method);
    if (!account.accountId && !account.newAccount) {
      const cuentaId = plantilla.accountId || (plantilla.category ? cuentaDeCategoria(state, plantilla.category.group, plantilla.category.name) : null);
      if (cuentaId != null) setAccount({ accountId: String(cuentaId), newAccount: null });
    }
  };
  const usarRepetir = (item) => {
    const categoryOption = item.category
      ? (categories.find((option) => option.name === item.category && option.group === item.section)
        || { name: item.category, group: item.section || direction })
      : null;
    const targetDirection = item.section === "fijo" ? "variable" : item.section;
    if (targetDirection && targetDirection !== direction && ["variable", "ingreso", "deuda", "ahorro"].includes(targetDirection)) {
      setDirection(targetDirection);
    }
    usarPlantilla({
      amount: item.amount,
      category: categoryOption,
      notes: item.notes,
      method: item.method,
      accountId: item.accountId,
    });
    // Reutilizar una sugerencia rellena el movimiento, no crea otra regla.
    setRepeatMode("");
  };
  // La emoción solo se pregunta en gastos ya hechos: un toque y opcional.
  const askMood = !planned && direction === "variable";

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  // La hoja de Gasto rápido no se cierra con un toque fuera si ya escribiste algo.
  // useLayoutEffect y no useEffect: el aviso tiene que llegar antes de que
  // el toque fuera se procese; con el efecto normal había una carrera y en
  // CI la hoja se cerraba con el monto escrito (verify-simple-browser).
  useLayoutEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const retener = (valor) => {
    if (!borrador?.active || !borrador.isCurrent()) return;
    borrador.current = valor;
    setRetainedDraft(Boolean(valor));
  };
  useLayoutEffect(() => {
    retener(dirty ? { acceso: initialDirection, amount, category: chosenCategory, categoryManual, notes, date, time, fechaTocada, account, method, planned, direction, mood, showDetails, repeatMode } : null);
  });

  const limpiar = () => {
    setProblem(null);
    setAmount("");
    setNotes("");
    setCategory(null);
    setCategoryManual(false);
    setDate(state.today);
    setTime(localTime());
    setFechaTocada(false);
    setAccount(blankAccount());
    setMethod("");
    setPlanned(false);
    setDirection(defaultDirection);
    setMood(null);
    setRepeatMode("");
    setShowDetails(false);
    setTodas(false);
    setRecuperado(false);
  };

  const press = (key) => {
    setProblem(null);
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
    const cuando = esAhora ? momentoActual(state.today) : { date, time };
    if (!cuando.date || (!planned && !esAhora && date > state.today)) { reportProblem(!date ? "Elige una fecha." : "Para fechas futuras, usa Previsto.", "date"); return; }
    if (direction === "deuda" && !category?.name) { reportProblem("Elige el acreedor en Categoría.", "category"); setTodas(true); return; }
    if (planned && !notes.trim() && !category?.name) { reportProblem("Pon un concepto para identificar el movimiento previsto.", "notes"); setShowDetails(true); return; }
    const input = { amount, category, notes, ...cuando, method, account, direction, mood: askMood ? mood : null };
    const check = quickTxnBody(state, input);
    if (check.error && !check.missingMonth) {
      reportProblem(check.error, "amount");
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
        const fresh = await ensurePlanMonths(state, [cuando.date]);
        const built = quickTxnBody(fresh, input);
        if (built.error) throw new Error(built.error);
        body = built.body;
        // Movimiento y regla forman una única escritura; no repetir un cargo
        // si falla la validación de su plantilla o recurrente.
        return api.createTxn(repeatMode ? { ...body, repeatMode } : body);
      });
      }
      const kind = category?.group || direction;
      const where = body.name ? `${kind === "ingreso" ? " de" : " en"} ${body.name}` : ["variable", "fijo"].includes(kind) && !planned ? " · queda en Pendientes para ponerle categoría" : "";
      const text = `${planned ? "Previsto" : "Guardado"}: ${money(body.amount, { cents: !Number.isInteger(body.amount) })}${where}.`;
      setMessage(text);
      limpiar();
      // La hoja se cierra ya (sale en un instante): el borrador se borra aquí.
      retener(null);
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
    // Moving a tapped button between pointer-down and click can swallow
    // the first activation. Keyboard focus and editable fields still scroll.
    if (target.matches("button,a[href]") && !target.matches(":focus-visible")) return;
    const sheet = currentTarget.closest(".s-sheet-quick");
    const primary = currentTarget.querySelector(".s-primary");
    if (!primary || primary.contains(target)) return;
    const campo = target.getBoundingClientRect();
    const guardar = primary.getBoundingClientRect();
    // Inline form lives above the navigation dock; keep focused fields
    // clear of both the dock and the existing sticky save button.
    if (!sheet) {
      const dock = document.querySelector(".simple .s-flows-bottom")?.getBoundingClientRect();
      const top = document.querySelector(".simple .s-top")?.getBoundingClientRect();
      const beforeButton = Boolean(target.compareDocumentPosition(primary) & Node.DOCUMENT_POSITION_FOLLOWING);
      const dockTop = dock?.height ? dock.top : window.innerHeight;
      const bottom = beforeButton ? Math.min(guardar.top, dockTop) : dockTop;
      if (campo.bottom > bottom - 8) window.scrollBy({ top: campo.bottom - bottom + 8, behavior: "instant" });
      else if (top?.height && campo.top < top.bottom + 8) window.scrollBy({ top: campo.top - top.bottom - 8, behavior: "instant" });
      return;
    }
    const alto = sheet.getBoundingClientRect();
    if (campo.bottom > guardar.top - 8) {
      sheet.scrollTop += campo.bottom - guardar.top + 8;
    } else if (campo.top < alto.top + 8) {
      sheet.scrollTop += campo.top - alto.top - 8;
    }
  };

  const monto = leerMonto(amount).value;
  // «¿Puedo gastar esto?»: veredicto en vivo solo para gasto variable de hoy.
  // Cuenta la sección con la que se guarda (la de la categoría): pagar un fijo
  // como Vivienda ya está apartado y no sale del ritmo de gasto variable.
  const prefsControl = cargarPrefsControl();
  const seccionGuardada = category?.group || direction;
  const veredicto = !planned && direction === "variable" && seccionGuardada === "variable" && date === state.today && monto > 0
    ? veredictoGasto(state, monto, prefsControl)
    : null;
  const cashAccountId = veredicto && !account.newAccount ? account.accountId : null;
  const cashProjection = useMemo(() => gastoCashProjection(state, cashAccountId), [state, cashAccountId]);
  const cashRisk = gastoCashRisk(cashProjection, monto);
  const cashWarning = cashRisk?.kind === "deficit" ? `${cashRisk.account}: faltarían ${money(cashRisk.missing, {cents:true})} el ${fechaCorta(cashRisk.date)} sin entradas futuras`
    : cashRisk?.kind === "unknown" ? `${cashRisk.account}: saldo sin confirmar` : null;
  const compararCategoria=Boolean(veredicto&&category?.name&&seccionGuardada==="variable");
  const topesCategoria=useMemo(()=>compararCategoria?topesHoy(state):[],[state,compararCategoria]);
  const categoryPreview=compararCategoria?previewCategorySpend(topesCategoria,seccionGuardada,category.name,monto,{today:state.today,activeMonth:state.activeMonth}):[];
  const periodoCap={dia:"Hoy",semana:"Semana",mes:"Mes"};
  const nombreTope={dia:"de hoy",semana:"semanal",mes:"del mes"};
  const capRisk=categoryPreview.find(row=>row.estado==="supera");
  const capUncertain=categoryPreview.some(row=>row.estado==="por-confirmar");
  const capWarning=capRisk?`${category.name} · ${money(-capRisk.restante,{cents:true})} sobre el tope ${nombreTope[capRisk.periodo]}`
    : capUncertain?`Tope de ${category.name} por confirmar`:null;
  const decisionLevel=capRisk||veredicto?.nivel==="pasado"?"pasado"
    : cashRisk||capUncertain||veredicto?.nivel==="apretado"?"apretado":veredicto?.nivel||"sin-limites";
  const margenTras = (valor, periodo) => valor < 0 ? `faltan ${money(-valor)} ${periodo}` : `quedan ${money(valor)} ${periodo}`;
  const semanalTexto = prefsControl.semana === "lunes-domingo" ? "hasta el domingo" : "en los próximos 7 días";
  const variosGastos = <a className="s-link s-center" href={hrefOf("/plan")}>¿Varios gastos? Ve a Presupuesto →</a>;
  const accion = planned ? "Guardar previsto" : direction === "ingreso" ? "Guardar ingreso" : direction === "deuda" || direction === "ahorro" ? "Guardar movimiento" : "Guardar gasto";

  if (fondeo) {
    return (
      <FondeoRapido
        state={state}
        save={save}
        amountInicial={amount}
        onCancel={() => setFondeo(false)}
        onSaved={(text) => {
          setFondeo(false);
          limpiar();
          retener(null);
          setMessage(text);
          onSaved?.(null, text);
        }}
      />
    );
  }

  return (
    <form ref={formRef} className={borrador ? "s-quick" : "s-quick is-inline"} onSubmit={submit} onFocus={revelarFoco} aria-label="Gasto rápido">
      {recuperado ? (
        <p className="s-quick-previo" role="status">
          Seguimos donde lo dejaste.
          <button type="button" className="s-link-btn" onClick={() => { limpiar(); inputRef.current?.focus({ preventScroll: true }); }}>Empezar de cero</button>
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
            aria-invalid={invalidField("amount")}
            aria-describedby={problemDescription("amount")}
            value={amount}
            onChange={(event) => {
              setProblem(null);
              setMessage("");
              // Keep the raw draft; leerMonto rejects ambiguous/invalid input.
              setAmount(event.target.value);
            }}
          />
        </span>
      </label>
      {problemAt("amount")}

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

      <div className="s-field s-quick-cats" ref={categoryRef} tabIndex={-1} aria-describedby={problemDescription("category")}>
        <span>Categoría <span className="s-muted">· {direction === "deuda" ? "Obligatorio" : "Opcional"}</span></span>
        {problemAt("category")}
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
                  aria-describedby={problemDescription("category")}
                  onClick={() => {
                    setProblem(current => ["category", "notes"].includes(current?.field) ? null : current);
                    setCategory(active ? null : option);
                    setCategoryManual(true);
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

      {(repetir.length || plantillas.length) ? (
        <div className="s-field s-quick-plantillas">
          <span id="s-quick-plantillas">Repetir <span className="s-muted">· Plantillas y lo último frecuente</span></span>
          <div className="s-chips" role="group" aria-labelledby="s-quick-plantillas">
            {repetir.map((item) => (
              <button
                type="button"
                key={`r:${item.source}:${item.id}:${item.amount}:${item.notes || ""}`}
                className="s-chip"
                onClick={() => { usarRepetir(item); inputRef.current?.focus({ preventScroll: true }); }}
              >
                {item.notes ? `${item.name} · ${item.notes.length > 20 ? `${item.notes.slice(0, 19)}…` : item.notes}` : item.name} · {money(item.amount, { cents: !Number.isInteger(item.amount) })}
              </button>
            ))}
            {plantillas.filter((plantilla) => !repetir.some((item) => item.category === plantilla.category.name && item.amount === plantilla.amount && (item.notes || "") === (plantilla.notes || ""))).map((plantilla) => (
              <button
                type="button"
                key={`${plantilla.category.group}:${plantilla.category.name}:${plantilla.amount}:${plantilla.notes}`}
                className="s-chip"
                onClick={() => { usarPlantilla(plantilla); inputRef.current?.focus({ preventScroll: true }); }}
              >
                {plantilla.notes ? `${plantilla.category.name} · ${plantilla.notes.length > 20 ? `${plantilla.notes.slice(0, 19)}…` : plantilla.notes}` : plantilla.category.name} · {money(plantilla.amount, { cents: !Number.isInteger(plantilla.amount) })}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="s-capture-modes" role="group" aria-label="Estado del movimiento">
        <button type="button" className={planned ? "s-chip" : "s-chip is-on"} aria-pressed={!planned} onClick={() => { clearProblem("date"); clearProblem("notes"); setPlanned(false); setDate(state.today); setTime(localTime()); setFechaTocada(false); }}>Realizado</button>
        <button type="button" className={planned ? "s-chip is-on" : "s-chip"} aria-pressed={planned} onClick={() => { clearProblem("date"); setPlanned(true); setTime(""); setShowDetails(true); }}>Previsto</button>
      </div>
      <div className="s-capture-modes s-capture-directions" role="group" aria-label="Dirección del movimiento">
        {[["variable", "Salida"], ["ingreso", "Entrada"], ["deuda", "Deuda"], ["ahorro", "Ahorro"]].map(([id, label]) => <button key={id} type="button" className={direction === id ? "s-chip is-on" : "s-chip"} aria-pressed={direction === id} onClick={() => { clearProblem("category"); setDirection(id); setCategory(null); setCategoryManual(false); setTodas(false); }}>{label}</button>)}
      </div>

      {veredicto ? (
        <details className={`s-veredicto is-${decisionLevel}`}>
          <summary className="s-veredicto-titulo">{cashWarning ? <span data-gasto-cash-warning>{cashWarning}</span> : capWarning ? <span data-gasto-cap-warning>{capWarning}</span> : <>{veredicto.titulo}{veredicto.sinLimites ? "" : ` · ${margenTras(veredicto.despuesHoy, "hoy")}`}</>}</summary>
          {cashRisk ? <p className="s-muted">{cashRisk.kind === "deficit" ? `${cashRisk.existing ? "Ya había un faltante en esa cuenta; este gasto lo aumentaría. " : "El gasto adelantaría o provocaría un faltante. "}Prueba de 14 días con solo salidas fechadas registradas, sin contar entradas futuras ni previstos que puedan solaparse. No es una garantía del saldo bancario.` : "No se puede comprobar el saldo de esta cuenta con los datos actuales. El presupuesto no confirma dinero disponible."}</p> : null}
          {(cashRisk||capWarning) && !veredicto.sinLimites ? <p className="s-muted">Presupuesto: {margenTras(veredicto.despuesHoy, "hoy")}.</p> : null}
          {categoryPreview.length?<div className="s-veredicto-category" data-gasto-category-preview>
            <strong>{category.name} · topes</strong>
            <dl>{categoryPreview.map(row=><div key={row.periodo}><dt>{periodoCap[row.periodo]}{row.evidence?<small> · límite {money(row.evidence.limite,{cents:true})}<br/>{money(row.evidence.registrado,{cents:true})} registrado + {money(monto,{cents:true})}</small>:null}</dt><dd>{row.restante==null?"Por confirmar":row.estado==="supera"?`Excede ${money(-row.restante,{cents:true})}`:`Quedan ${money(row.restante,{cents:true})}`}</dd></div>)}</dl>
          </div>:null}
          {!cashRisk?<p className="s-muted">El presupuesto no confirma saldo bancario.</p>:null}
          {veredicto.sinLimites ? <p className="s-muted">{veredicto.texto}</p> : (
            <>
              <ul className="s-veredicto-barras">
                {veredicto.barras.map((barra) => (
                  <li key={barra.id}>
                    <span>{barra.etiqueta}</span>
                    <span className="s-bar is-thin" role="img" aria-label={barra.provisional ? `${barra.etiqueta}: movimientos por confirmar` : barra.pct == null ? `${barra.etiqueta}: sin presupuesto asignado` : `${barra.etiqueta}: ${barra.pct}% tras este gasto`}>
                      <span style={{ "--llena": `${Math.min(100, barra.pct ?? 0)}%` }} />
                    </span>
                    <span>{barra.pct == null ? "—" : `${barra.pct}%`}</span>
                  </li>
                ))}
              </ul>
              <p className="s-muted">
                Tras este gasto: {margenTras(veredicto.despuesHoy, "hoy")} · {margenTras(veredicto.despuesSemana, semanalTexto)} · {margenTras(veredicto.despuesMes, "en el mes")}.
              </p>
              {veredicto.semanaIncompleta ? <p className="s-muted">Porcentaje semanal por confirmar: hay movimientos de la semana con fecha, importe o identidad incierta. El disponible desde hoy sigue siendo el del presupuesto de este mes. {avisoSemanaWidget(prefsControl)}</p>
                : prefsControl.semana === "lunes-domingo" ? <p className="s-muted">La barra semanal incluye lo gastado desde el lunes; el disponible es lo que queda desde hoy. {avisoSemanaWidget(prefsControl)}</p> : null}
              {veredicto.alternativa ? (
                <p className="s-muted">Si gastas {money(monto)} hoy, mañana tu presupuesto sería {money(veredicto.alternativa.manana)} por día.</p>
              ) : null}
            </>
          )}
        </details>
      ) : null}

      <TxnAccountField accounts={state.accounts?.rows || []} value={account} onChange={setAccount} disabled={busy} />
      <div className="s-capture-datetime">
        <label className="s-field"><span>{planned ? "Fecha prevista" : "Fecha"}</span><input ref={dateRef} type="date" value={date} max={planned ? undefined : esAhora ? date : state.today} required aria-invalid={invalidField("date")} aria-describedby={problemDescription("date")} onInvalid={(event) => { event.preventDefault(); reportProblem(!date ? "Elige una fecha." : "Para fechas futuras, usa Previsto.", "date"); }} onChange={(event) => { clearProblem("date"); setFechaTocada(true); setDate(event.target.value); setTime(!planned && event.target.value === state.today ? localTime() : ""); }} /></label>
        <label className="s-field"><span>{planned ? "Hora prevista (opcional)" : "Hora"}</span><input type="time" step="1" value={time} onChange={(event) => { setFechaTocada(true); setTime(event.target.value); }} /></label>
      </div>
      {problemAt("date")}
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
            <input ref={notesRef} value={notes} aria-invalid={invalidField("notes")} aria-describedby={problemDescription("notes")} onChange={(event) => { clearProblem("notes"); setNotes(event.target.value); }} placeholder="Café, gasolina, farmacia…" />
          </label>
          {problemAt("notes")}
          {suggestedCategory ? <div className="s-quick-previo s-regla-captura">
            <span role="status">Por tu regla: <strong>{suggestedCategory.name}</strong>. Revisa la cuenta antes de guardar.</span>
            <button type="button" className="s-ghost" onClick={() => setCategoryManual(true)}>Quitar sugerencia</button>
          </div> : ruledCategory && categoryManual && !chosenCategory ? <button type="button" className="s-ghost" onClick={() => setCategoryManual(false)}>{`Usar regla: ${ruledCategory.name}`}</button> : null}
          {!planned ? <label className="s-field"><span>Método de pago</span><input value={method} onChange={(event) => setMethod(event.target.value)} placeholder="ACH, débito, tarjeta…" /></label> : null}
          {!planned ? (
            <div className="s-field">
              <span id="s-quick-repeat">Al guardar <span className="s-muted">· Opcional</span></span>
              <div className="s-chips" role="group" aria-labelledby="s-quick-repeat">
                {[["", "Solo esta vez"], ["template", "Guardar plantilla"], ["monthly", "Mensual"], ["biweekly", "Cada 2 semanas"], ["weekly", "Semanal"]].map(([id, label]) => (
                  <button type="button" key={id || "once"} className={repeatMode === id ? "s-chip is-on" : "s-chip"} aria-pressed={repeatMode === id} onClick={() => setRepeatMode(id)}>{label}</button>
                ))}
              </div>
            </div>
          ) : null}
          {!planned ? <button type="button" className="s-link-btn" onClick={() => { setProblem(null); setFondeo(true); }}>¿Es de fondeo? Compra de cuenta o payout →</button> : null}
        </div>
      ) : null}

      <p className="s-hint">
        {planned ? "Se guarda en Metas · Próximos. No cambia el saldo hasta confirmarlo." : "La cuenta y la hora se guardan con el movimiento. Puedes completar lo pendiente después."}
      </p>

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
