import { useState } from "react";
import { api } from "../api";
import GastoRapido from "./GastoRapido";
import { hrefOf } from "./routes.js";
import {
  longDate,
  money,
  pendingTxns,
  shortDate,
  simpleSummary,
  todayTxns,
  upcomingBills,
  weekdayLetter,
} from "./simpleModel.js";

const MOODS = [
  { id: "planeado", label: "Planeados", hint: "Gasté en lo que tenía pensado" },
  { id: "impulsivo", label: "Impulsivos", hint: "Compré cosas que no planeé" },
  { id: "ambos", label: "Un poco de ambos", hint: "" },
];

const MOOD_LABEL = { planeado: "Planeado", impulsivo: "Impulsivo", ambos: "Ambos" };

export default function Hoy({ tab, state, save }) {
  if (tab === "anotar") {
    return (
      <section className="s-card s-narrow">
        <GastoRapido state={state} save={save} autoFocus />
      </section>
    );
  }
  if (tab === "cierre") return <Cierre state={state} save={save} />;
  return <Resumen state={state} />;
}

function Resumen({ state }) {
  const summary = simpleSummary(state);
  const moves = todayTxns(state);
  const pending = pendingTxns(state);
  const nextItem = nextThing(state);
  const closed = Boolean(state.journal?.today);

  return (
    <div className="s-stack">
      {summary.hasMonth && summary.budget <= 0 ? (
        <section className="s-card" aria-labelledby="s-left-title">
          <p className="s-eyebrow" id="s-left-title">Te queda este mes</p>
          <p>
            Todavía no tienes límites de presupuesto, así que no puedo decirte cuánto te queda.
            {summary.spent > 0 ? ` Llevas ${money(summary.spent)} gastado en ${summary.monthLabel}.` : ""}
          </p>
          <a className="s-link" href={hrefOf("/organizar/presupuesto")}>Poner mis límites →</a>
        </section>
      ) : summary.hasMonth ? (
        <section className={summary.over ? "s-hero is-over" : "s-hero"} aria-labelledby="s-left-title">
          <p className="s-eyebrow" id="s-left-title">Te queda este mes</p>
          <p className="s-hero-number">
            {money(summary.left)} <span>de {money(summary.budget)}</span>
          </p>
          <div className="s-bar" role="img" aria-label={`Usaste ${summary.usedPct}% del presupuesto`}>
            <span style={{ width: `${summary.usedPct}%` }} />
          </div>
          <p className="s-hero-foot">
            {summary.over
              ? "Te pasaste del presupuesto. Revisa en qué categoría."
              : `Llevas ${money(summary.spent)} gastado en ${summary.monthLabel}.`}
            {" "}<a href={hrefOf("/organizar/presupuesto")}>Ver presupuesto →</a>
          </p>
        </section>
      ) : (
        <section className="s-card">
          <p className="s-eyebrow">Este mes</p>
          <p>No hay un mes de {state.today.slice(0, 7)} en tu plan, así que no puedo calcular lo que te queda.</p>
          <a className="s-link" href="#/mes">Crear el mes en el panel completo →</a>
        </section>
      )}

      <section className="s-card" aria-labelledby="s-today-title">
        <header className="s-card-head">
          <h2 id="s-today-title">Movimientos de hoy</h2>
          {pending.length ? (
            <a className="s-badge is-warn" href={hrefOf("/organizar/pendientes")}>
              {pending.length} sin categoría
            </a>
          ) : null}
        </header>
        {moves.length ? (
          <ul className="s-list">
            {moves.map((txn) => (
              <li key={txn.id}>
                <span className="s-list-main">
                  <strong>{txn.notes || txn.name || "Gasto"}</strong>
                  <small>{txn.name || "Sin categoría"}{txn.section === "ingreso" ? " · ingreso" : ""}</small>
                </span>
                <span className={txn.section === "ingreso" ? "s-amount-in" : "s-amount-out"}>
                  {txn.section === "ingreso" ? "+" : "−"}{money(txn.amount, { cents: !Number.isInteger(Number(txn.amount)) })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="s-empty">Aún no anotas nada hoy. <a href={hrefOf("/hoy/anotar")}>Anotar un gasto →</a></p>
        )}
        {pending.length ? (
          <a className="s-link" href={hrefOf("/organizar/pendientes")}>Revisar pendientes →</a>
        ) : null}
      </section>

      <div className="s-grid-2">
        <section className="s-card s-soft" aria-labelledby="s-next-title">
          <p className="s-eyebrow" id="s-next-title">Lo próximo</p>
          {nextItem ? (
            <>
              <p className="s-big">{nextItem.name}</p>
              <p className="s-muted">
                {money(nextItem.amount)} · {nextItem.days === 0 ? "hoy" : nextItem.days < 0 ? "vencido" : `en ${nextItem.days} días`} ({shortDate(nextItem.date)})
              </p>
            </>
          ) : (
            <p className="s-muted">Nada en los próximos 7 días.</p>
          )}
          <a className="s-link" href={hrefOf("/futuro")}>Ver Futuro →</a>
        </section>
        <section className="s-card s-soft" aria-labelledby="s-close-title">
          <p className="s-eyebrow" id="s-close-title">Cierre del día</p>
          <WeekStrip week={state.journal?.week || []} />
          <p className="s-muted">
            {closed ? `Hoy: ${MOOD_LABEL[state.journal.today.mood] || "con nota"}.` : "1 minuto, opcional."}
            {state.journal?.streak > 1 ? ` Llevas ${state.journal.streak} días seguidos.` : ""}
          </p>
          <a className="s-link" href={hrefOf("/hoy/cierre")}>{closed ? "Ver cierre →" : "Hacer el cierre →"}</a>
        </section>
      </div>
    </div>
  );
}

/** Lo primero que viene en 7 días: un gasto planeado o un pago de deuda. */
function nextThing(state) {
  const items = [
    ...(state.plans?.dated || []).map((plan) => ({ name: plan.name, amount: plan.missing ?? plan.amount, date: plan.dueDate, days: plan.days })),
    ...upcomingBills(state, 7),
  ].filter((item) => item.days != null && item.days <= 7);
  items.sort((a, b) => a.days - b.days);
  return items[0] || null;
}

export function WeekStrip({ week }) {
  return (
    <ol className="s-week" aria-label="Cierres de los últimos 7 días">
      {week.map((day) => (
        <li key={day.date} className={`s-day ${day.mood ? `is-${day.mood}` : day.closed ? "is-note" : ""}`}>
          <span className="s-day-dot" aria-hidden="true" />
          <span className="s-day-letter">{weekdayLetter(day.date)}</span>
          <span className="sr-only">{day.date}: {day.mood ? MOOD_LABEL[day.mood] : day.closed ? "con nota" : "sin cierre"}</span>
        </li>
      ))}
    </ol>
  );
}

function Cierre({ state, save }) {
  const existing = state.journal?.today || null;
  const [mood, setMood] = useState(existing?.mood || null);
  const [note, setNote] = useState(existing?.note || "");
  const [showNote, setShowNote] = useState(Boolean(existing?.note));
  const [editing, setEditing] = useState(!existing);
  const [busy, setBusy] = useState(false);
  const journal = state.journal || { week: [], streak: 0, last30: {} };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await save(() => api.saveJournal({ date: state.today, mood, note }));
      setEditing(false);
    } catch {
      // save() enseña el error.
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="s-stack s-narrow">
      <section className="s-card" aria-labelledby="s-cierre-title">
        <p className="s-eyebrow">{longDate(state.today)} · 1 min · opcional</p>
        <h2 id="s-cierre-title">¿Cómo fueron tus gastos hoy?</h2>
        {editing ? (
          <form onSubmit={submit} className="s-stack-sm">
            <div className="s-chips" role="group" aria-label="Cómo fueron tus gastos">
              {MOODS.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  className={mood === option.id ? "s-chip is-on" : "s-chip"}
                  aria-pressed={mood === option.id}
                  title={option.hint || undefined}
                  onClick={() => setMood(mood === option.id ? null : option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {showNote ? (
              <label className="s-field">
                <span>Nota</span>
                <textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Qué pasó, qué te hizo gastar…" />
              </label>
            ) : (
              <button type="button" className="s-ghost" onClick={() => setShowNote(true)}>+ Escribir una nota</button>
            )}
            <button type="submit" className="s-primary" disabled={busy || (!mood && !note.trim())}>
              {busy ? "Guardando…" : "Guardar cierre"}
            </button>
          </form>
        ) : (
          <div className="s-stack-sm">
            <p className="s-big">{MOOD_LABEL[existing?.mood] || "Cierre guardado"}</p>
            {existing?.note ? <p className="s-quote">{existing.note}</p> : null}
            <button type="button" className="s-ghost" onClick={() => setEditing(true)}>Cambiar</button>
          </div>
        )}
      </section>

      <section className="s-card s-soft" aria-labelledby="s-track-title">
        <h2 id="s-track-title">Tu semana</h2>
        <WeekStrip week={journal.week} />
        <p className="s-muted">
          {journal.streak > 0 ? `Llevas ${journal.streak} ${journal.streak === 1 ? "día" : "días"} seguidos cerrando.` : "Empieza hoy tu racha."}
          {" "}En 30 días: {journal.last30?.planeado || 0} planeados, {journal.last30?.impulsivo || 0} impulsivos, {journal.last30?.ambos || 0} mixtos.
        </p>
        <p className="s-legend">
          <span className="s-dot is-planeado" /> Planeado <span className="s-dot is-impulsivo" /> Impulsivo <span className="s-dot is-ambos" /> Ambos
        </p>
      </section>
    </div>
  );
}
