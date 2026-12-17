import { useState } from "react";
import { api } from "../api";
import { Edit } from "../ui";
import { hrefOf } from "./routes.js";
import { expenseCategories, money, plansByMonth, shortDate, upcomingBills } from "./simpleModel.js";

const STATUS = {
  listo: { label: "Listo", tone: "is-good" },
  parcial: { label: "Parcial", tone: "is-warn" },
  por_apartar: { label: "Por apartar", tone: "" },
};

export default function Futuro({ tab, state, save }) {
  if (tab === "apartar") return <Apartar state={state} save={save} />;
  if (tab === "ideas") return <Ideas state={state} save={save} />;
  return <Proximos state={state} save={save} />;
}

async function run(save, action, setBusy) {
  setBusy(true);
  try {
    await save(action);
    return true;
  } catch {
    return false; // save() enseña el error.
  } finally {
    setBusy(false);
  }
}

function PlanForm({ state, save, undated = false, onDone }) {
  const categories = expenseCategories(state);
  const [form, setForm] = useState({ name: "", amount: "", dueDate: "", category: "", saved: "" });
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) return;
    const picked = categories.find((option) => `${option.group}:${option.name}` === form.category) || null;
    const ok = await run(save, () => api.createPlan({
      name: form.name,
      amount: form.amount,
      dueDate: undated ? null : form.dueDate || null,
      saved: form.saved,
      section: picked?.group || "variable",
      category: picked?.name || null,
    }), setBusy);
    if (ok) {
      setForm({ name: "", amount: "", dueDate: "", category: "", saved: "" });
      onDone?.();
    }
  };

  return (
    <form className="s-plan-form" onSubmit={submit}>
      <label className="s-field">
        <span>¿Qué vas a pagar?</span>
        <input value={form.name} onChange={(event) => set({ name: event.target.value })} placeholder={undated ? "Viaje, laptop nueva…" : "Seguro del carro, regalos…"} required />
      </label>
      <label className="s-field">
        <span>Monto{undated ? " (si lo sabes)" : ""}</span>
        <input inputMode="decimal" value={form.amount} onChange={(event) => set({ amount: event.target.value.replace(/[^0-9.,]/g, "") })} placeholder="0" />
      </label>
      {undated ? null : (
        <>
          <label className="s-field">
            <span>Fecha (opcional)</span>
            <input type="date" value={form.dueDate} min={state.today} onChange={(event) => set({ dueDate: event.target.value })} />
          </label>
          <label className="s-field">
            <span>Ya apartaste</span>
            <input inputMode="decimal" value={form.saved} onChange={(event) => set({ saved: event.target.value.replace(/[^0-9.,]/g, "") })} placeholder="0" />
          </label>
          <label className="s-field">
            <span>Categoría (opcional)</span>
            <select value={form.category} onChange={(event) => set({ category: event.target.value })}>
              <option value="">Sin categoría</option>
              {categories.map((option) => (
                <option key={`${option.group}:${option.name}`} value={`${option.group}:${option.name}`}>{option.name}{option.group === "fijo" ? " (fijo)" : ""}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <div className="s-actions">
        {onDone ? <button type="button" className="s-ghost" onClick={onDone}>Cancelar</button> : null}
        <button type="submit" className="s-primary" disabled={busy || !form.name.trim()}>{undated ? "Guardar idea" : "Guardar plan"}</button>
      </div>
    </form>
  );
}

/** Cambiar un plan ahí mismo: cada campo se guarda al salir de él. */
function PlanEdit({ plan, state, save, undated = false, onClose }) {
  const categories = expenseCategories(state);
  const patch = (body) => save(() => api.patchPlan(plan.id, body));
  const current = plan.category ? `${plan.section || "variable"}:${plan.category}` : "";
  return (
    <div className="s-txn-form" aria-label={`Editar ${plan.name}`}>
      <label className="is-wide">
        <span>Nombre</span>
        <Edit label="Nombre" placeholder="Nombre" value={plan.name} onSave={(value) => patch({ name: value })} />
      </label>
      <label>
        <span>Monto</span>
        <Edit kind="number" label="Monto" placeholder="0" value={plan.amount} onSave={(value) => patch({ amount: value })} />
      </label>
      {undated ? null : (
        <>
          <label>
            <span>Ya apartaste</span>
            <Edit kind="number" label="Ya apartaste" placeholder="0" value={plan.saved} onSave={(value) => patch({ saved: value })} />
          </label>
          <label>
            <span>Fecha</span>
            <input type="date" aria-label="Fecha" value={plan.dueDate || ""} onChange={(event) => patch({ dueDate: event.target.value || null })} />
          </label>
          <label>
            <span>Categoría</span>
            <select
              aria-label="Categoría"
              value={current}
              onChange={(event) => {
                const picked = categories.find((option) => `${option.group}:${option.name}` === event.target.value) || null;
                patch({ category: picked?.name || null, section: picked?.group || plan.section || "variable" });
              }}
            >
              <option value="">Sin categoría</option>
              {current && !categories.some((option) => `${option.group}:${option.name}` === current) ? <option value={current}>{plan.category}</option> : null}
              {categories.map((option) => (
                <option key={`${option.group}:${option.name}`} value={`${option.group}:${option.name}`}>{option.name}{option.group === "fijo" ? " (fijo)" : ""}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className="is-wide">
        <span>Nota</span>
        <Edit label="Nota" placeholder="Opcional" value={plan.notes} onSave={(value) => patch({ notes: value })} />
      </label>
      <div className="s-txn-actions">
        <button type="button" className="s-ghost" onClick={onClose}>Listo</button>
      </div>
    </div>
  );
}

function Proximos({ state, save }) {
  const plans = state.plans || { dated: [], undated: [], paid: [], totalPlanned: 0, totalSaved: 0, totalMissing: 0 };
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [editId, setEditId] = useState(null);
  const groups = plansByMonth(plans);
  const bills = upcomingBills(state, 45);
  const next = plans.next;

  const pay = (plan) => run(save, () => api.payPlan(plan.id, { date: state.today }), setBusy);
  const remove = (plan) => run(save, () => api.deletePlan(plan.id), setBusy);

  return (
    <div className="s-stack">
      <div className="s-page-actions">
        <p className="s-muted">Planeado no es pagado: nada de esto cuenta como gasto hasta que lo marcas pagado.</p>
        {adding ? null : <button type="button" className="s-primary" onClick={() => setAdding(true)}>+ Planear gasto</button>}
      </div>
      {adding ? (
        <section className="s-card" aria-label="Nuevo gasto planeado">
          <PlanForm state={state} save={save} onDone={() => setAdding(false)} />
        </section>
      ) : null}

      <div className="s-stats">
        <div className="s-stat">
          <span>Previsto</span>
          <strong>{money(plans.totalPlanned)}</strong>
          <small>{plans.dated.length} {plans.dated.length === 1 ? "gasto" : "gastos"} con fecha</small>
        </div>
        <div className="s-stat">
          <span>Ya apartado</span>
          <strong>{money(plans.totalSaved)}</strong>
          <small>No cuenta como gasto</small>
        </div>
        <div className={plans.totalMissing > 0 ? "s-stat is-warn" : "s-stat is-good"}>
          <span>Falta apartar</span>
          <strong>{money(plans.totalMissing)}</strong>
        </div>
      </div>

      {next ? (
        <section className="s-hero is-compact" aria-labelledby="s-first-title">
          <p className="s-eyebrow" id="s-first-title">Primero en la lista</p>
          <p className="s-big">{next.name}</p>
          <p>Faltan {money(next.missing)} por apartar antes del {shortDate(next.dueDate)}{next.overdue ? " (ya pasó la fecha)" : ""}.</p>
          <a href={hrefOf("/metas/apartar")}>Apartar ahora →</a>
        </section>
      ) : null}

      <section className="s-card" aria-labelledby="s-next-list">
        <header className="s-card-head">
          <h2 id="s-next-list">Próximos gastos</h2>
          {plans.undated.length ? (
            <a className="s-link" href={hrefOf("/metas/ideas")}>Sin fecha · {plans.undated.length} {plans.undated.length === 1 ? "idea guardada" : "ideas guardadas"} →</a>
          ) : null}
        </header>
        {groups.length ? groups.map((group) => (
          <div key={group.key} className="s-month-group">
            <h3>
              {group.label} <span className="s-muted">· {money(group.total)}{group.missing > 0 ? ` · faltan ${money(group.missing)}` : ""}</span>
            </h3>
            <ul className="s-list">
              {group.rows.map((plan) => {
                const status = plan.overdue ? { label: "Vencido", tone: "is-bad" } : STATUS[plan.status];
                return (
                  <li key={plan.id}>
                    <span className="s-date-chip">{shortDate(plan.dueDate)}</span>
                    <span className="s-list-main">
                      <strong>{plan.name}</strong>
                      <small>{plan.amount != null ? `${money(plan.saved)} de ${money(plan.amount)} apartado` : "Sin monto"}{plan.category ? ` · ${plan.category}` : ""}</small>
                    </span>
                    <span className={`s-pill ${status.tone}`}>{status.label}</span>
                    <span className="s-row-actions">
                      <button type="button" className="s-ghost s-small" aria-expanded={editId === plan.id} onClick={() => setEditId(editId === plan.id ? null : plan.id)}>{editId === plan.id ? "Cerrar" : "Editar"}</button>
                      <button type="button" className="s-ghost s-small" disabled={busy || plan.amount == null} onClick={() => pay(plan)} title={plan.amount == null ? "Ponle monto con Editar para poder marcarlo pagado" : "Crea el gasto de hoy en Movimientos"}>Pagado</button>
                      <button type="button" className="s-icon" aria-label={`Quitar ${plan.name}`} disabled={busy} onClick={() => remove(plan)}>×</button>
                    </span>
                    {editId === plan.id ? <PlanEdit plan={plan} state={state} save={save} onClose={() => setEditId(null)} /> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        )) : (
          <p className="s-empty">No tienes gastos planeados con fecha. Piensa en lo que viene: seguro, regalos, matrícula, mantenimiento del carro.</p>
        )}
      </section>

      {bills.length ? (
        <section className="s-card s-soft" aria-labelledby="s-bills-title">
          <header className="s-card-head">
            <h2 id="s-bills-title">Pagos de deudas que vienen</h2>
            <span className="s-muted">Próximos 45 días</span>
          </header>
          <ul className="s-list">
            {bills.slice(0, 8).map((bill) => (
              <li key={bill.key}>
                <span className="s-date-chip">{shortDate(bill.date)}</span>
                <span className="s-list-main"><strong>{bill.name}</strong></span>
                <span className={bill.overdue ? "s-pill is-bad" : "s-amount-out"}>{bill.overdue ? "Vencido" : money(bill.amount)}</span>
              </li>
            ))}
          </ul>
          <a className="s-link" href={hrefOf("/metas/proximos")}>Ver todos →</a>
        </section>
      ) : null}

      {plans.paid.length ? (
        <section className="s-card s-soft">
          <button type="button" className="s-details-toggle" aria-expanded={showPaid} onClick={() => setShowPaid((open) => !open)}>
            Pagados · {plans.paid.length} <span aria-hidden="true">{showPaid ? "−" : "+"}</span>
          </button>
          {showPaid ? (
            <ul className="s-list">
              {plans.paid.map((plan) => (
                <li key={plan.id}>
                  <span className="s-date-chip">{shortDate(plan.paidDate)}</span>
                  <span className="s-list-main"><strong>{plan.name}</strong><small>Ya está en Movimientos</small></span>
                  <span className="s-amount-out">{money(plan.amount)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function Apartar({ state, save }) {
  const plans = (state.plans?.pending || []).filter((plan) => plan.amount != null);
  const [custom, setCustom] = useState({});
  const [busy, setBusy] = useState(false);
  const aside = (plan, amount) => run(save, () => api.setAsidePlan(plan.id, amount), setBusy);

  return (
    <div className="s-stack s-narrow">
      <p className="s-muted">Apartar no mueve dinero: solo anota cuánto separaste para cada cosa, para que sepas cuánto te falta.</p>
      {plans.length ? plans.map((plan) => {
        const pct = plan.amount > 0 ? Math.min(100, Math.round((plan.saved / plan.amount) * 100)) : 0;
        return (
          <section className="s-card" key={plan.id} aria-label={plan.name}>
            <header className="s-card-head">
              <h2>{plan.name}</h2>
              <span className="s-muted">{plan.dueDate ? shortDate(plan.dueDate) : "Sin fecha"}</span>
            </header>
            <p className="s-big">{money(plan.saved)} <span className="s-muted">de {money(plan.amount)}</span></p>
            <div className="s-bar is-thin"><span style={{ width: `${pct}%` }} /></div>
            <p className="s-muted">{plan.missing > 0 ? `Faltan ${money(plan.missing)}.` : "Ya tienes todo apartado."}</p>
            <div className="s-actions-inline">
              {[10, 25, 50].map((step) => (
                <button type="button" key={step} className="s-chip" disabled={busy} onClick={() => aside(plan, step)}>+{money(step)}</button>
              ))}
              {plan.missing > 0 ? (
                <button type="button" className="s-chip" disabled={busy} onClick={() => aside(plan, plan.missing)}>Todo lo que falta</button>
              ) : null}
            </div>
            <form
              className="s-add-line"
              onSubmit={(event) => {
                event.preventDefault();
                const value = custom[plan.id];
                if (!value) return;
                aside(plan, value).then((ok) => ok && setCustom((current) => ({ ...current, [plan.id]: "" })));
              }}
            >
              <input
                aria-label={`Otra cantidad para ${plan.name}`}
                inputMode="decimal"
                placeholder="Otra cantidad (usa - para quitar)"
                value={custom[plan.id] || ""}
                onChange={(event) => setCustom((current) => ({ ...current, [plan.id]: event.target.value.replace(/[^0-9.,-]/g, "") }))}
              />
              <button type="submit" className="s-ghost" disabled={busy || !custom[plan.id]}>Apartar</button>
            </form>
          </section>
        );
      }) : (
        <section className="s-card">
          <p className="s-empty">No hay gastos planeados con monto. <a href={hrefOf("/metas")}>Planear uno →</a></p>
        </section>
      )}
    </div>
  );
}

function Ideas({ state, save }) {
  const ideas = state.plans?.undated || [];
  const [dates, setDates] = useState({});
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState(null);

  return (
    <div className="s-stack s-narrow">
      <section className="s-card" aria-labelledby="s-ideas-title">
        <header className="s-card-head">
          <h2 id="s-ideas-title">Ideas sin fecha</h2>
          <span className="s-muted">Para sacarlas de la cabeza sin comprometerte</span>
        </header>
        <PlanForm state={state} save={save} undated />
      </section>
      {ideas.length ? (
        <section className="s-card">
          <ul className="s-list">
            {ideas.map((idea) => (
              <li key={idea.id}>
                <span className="s-list-main">
                  <strong>{idea.name}</strong>
                  <small>{idea.amount != null ? money(idea.amount) : "Sin monto"}</small>
                </span>
                <span className="s-row-actions">
                  <input
                    type="date"
                    aria-label={`Fecha para ${idea.name}`}
                    min={state.today}
                    value={dates[idea.id] || ""}
                    onChange={(event) => setDates((current) => ({ ...current, [idea.id]: event.target.value }))}
                  />
                  <button
                    type="button"
                    className="s-ghost s-small"
                    disabled={busy || !dates[idea.id]}
                    onClick={() => run(save, () => api.patchPlan(idea.id, { dueDate: dates[idea.id] }), setBusy)}
                  >
                    Ponerle fecha
                  </button>
                  <button type="button" className="s-ghost s-small" aria-expanded={editId === idea.id} onClick={() => setEditId(editId === idea.id ? null : idea.id)}>{editId === idea.id ? "Cerrar" : "Editar"}</button>
                  <button type="button" className="s-icon" aria-label={`Quitar ${idea.name}`} disabled={busy} onClick={() => run(save, () => api.deletePlan(idea.id), setBusy)}>×</button>
                </span>
                {editId === idea.id ? <PlanEdit plan={idea} state={state} save={save} undated onClose={() => setEditId(null)} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
