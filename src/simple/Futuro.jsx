import { useEffect, useId, useMemo, useRef, useState } from "react";
import { leerMonto, optionalUserAmount } from "../../server/fieldParsers.js";
import { anchorRecordId } from "../hashRoute.js";
import { useRecordArrival } from "../useRecordArrival.js";
import { useDraftGuard } from "../draftGuard.js";
import TxnAccountField from "../TxnAccountField";
import { accountBody, localTime } from "../txnCapture.js";
import { ensurePlanMonths } from "./GastoRapido";
import { api } from "../api";
import { DateEdit, Edit, TimeEdit } from "../ui";
import BotonAccion from "../BotonAccion.jsx";
import { hrefOf } from "./routes.js";
import { ExpandableCard } from "./PressableCard.jsx";
import ResumenMetas from "./ResumenMetas.jsx";
import GoalLinkMarker from "./GoalLinkMarker.jsx";
import { DebtExitPlan } from "../PaymentPlan";
import ObligacionesIncompletas from "../ObligacionesIncompletas.jsx";
import { automaticBillSummary, expenseCategories, money, plansByMonth, shortDate, upcomingBills } from "./simpleModel.js";
import { hora12 } from "../format";
import { recurringViewRows } from "../recurringViews.js";
import "../pages/proximos.css";
import "./metas.css";
import "./proximos-obligaciones.css";

const STATUS = {
  listo: { label: "Listo", tone: "is-good" },
  parcial: { label: "Parcial", tone: "is-warn" },
  por_apartar: { label: "Por apartar", tone: "" },
  por_confirmar: { label: "Por confirmar", tone: "is-warn" },
};

function usePlanFocus(plans) {
  const [editId, setEditId] = useState(() => anchorRecordId("plan"));
  const [showPaid, setShowPaid] = useState(() => {
    const id = anchorRecordId("plan");
    return id != null && (plans?.paid || []).some((plan) => plan.id === id);
  });
  useRecordArrival("plan", id => {
    const paid = (plans?.paid || []).some(plan => plan.id === id);
    const visible = paid || (plans?.rows || []).some(plan => plan.id === id);
    if (!visible) return false;
    setEditId(id);
    if (paid) setShowPaid(true);
    return true;
  });
  return { editId, setEditId, showPaid, setShowPaid };
}

export default function Futuro({ tab, state, save }) {
  if (tab === "resumen-metas") return (
    <>
      <ResumenMetas state={state} save={save} />
      <DebtExitPlan state={state} compact />
    </>
  );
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

const montoExacto = (valor) => money(valor, { cents: !Number.isInteger(Number(valor)) });
const resumenMonto = (valor, unknown = 0) => unknown > 0 ? (valor > 0 ? `Al menos ${money(valor)}` : "Por confirmar") : money(valor);
const textoImportes = (count) => `${count} ${count === 1 ? "importe por confirmar" : "importes por confirmar"}`;

function PlannedStatsDetail({plans,field}) {
  const dated=plans.dated || [];
  // PF-AUDIT-055: «Ya apartado» cuenta hasta el monto de cada previsto con fecha.
  const shown=plan=>field==="saved"?(plan.saved!=null&&plan.amount!=null?Math.min(plan.saved,plan.amount):null):plan[field];
  const undated=(plans.undated||[]).filter(plan=>plan.saved==null||plan.saved>0);
  const excess=dated.filter(plan=>plan.saved!=null&&plan.amount!=null&&plan.saved>plan.amount);
  const unallocated=dated.filter(plan=>plan.amount==null&&plan.saved>0);
  const reserveDetail=(title,rows,value,amount)=><><p className="s-muted">{title} · {amount}</p><dl>{rows.slice(0,12).map(plan=><div key={plan.id}><dt>{plan.name}</dt><dd>{value(plan)==null?"Sin confirmar":money(value(plan))}</dd></div>)}</dl>{rows.length>12?<p className="s-muted">12 de {rows.length} · consulta el listado</p>:null}</>;
  return <div className="pf-inline-trace">
    {dated.length ? <dl>{dated.slice(0,12).map(plan=><div key={plan.id}><dt>{plan.name} · {shortDate(plan.dueDate)}</dt><dd>{shown(plan)==null?"Sin confirmar":money(shown(plan))}</dd></div>)}</dl> : <p className="s-muted">No hay gastos previstos con fecha.</p>}
    {dated.length>12?<p className="s-muted">Mostrando 12 de {dated.length}; el total incluye todos. Consulta el listado por mes abajo.</p>:null}
    {field==="saved"&&plans.savedExtra>0?reserveDetail("Apartado de más",excess,plan=>Math.round((plan.saved-plan.amount)*100)/100,money(plans.savedExtra)):null}
    {field==="saved"&&plans.savedUnallocated>0?reserveDetail("Monto objetivo por confirmar",unallocated,plan=>plan.saved,money(plans.savedUnallocated)):null}
    {field==="saved"&&(plans.savedUndated>0||plans.unknownSavedUndated>0)?reserveDetail("Sin fecha",undated,plan=>plan.saved,resumenMonto(plans.savedUndated||0,plans.unknownSavedUndated||0)):null}
    {field==="saved"?<p className="s-muted">Lo apartado no se registra como gasto pagado.</p>:null}
  </div>;
}


/** La cuenta del último gasto planeado, si todavía existe. Se ve en el formulario antes de guardar. */
function cuentaDelUltimoPlan(state) {
  const cuentas = new Set((state.accounts?.rows || []).map((cuenta) => cuenta.id));
  const ultimo = (state.plans?.rows || [])
    .filter((plan) => plan.section !== "ingreso" && cuentas.has(plan.accountId))
    .reduce((mejor, plan) => (!mejor || plan.id > mejor.id ? plan : mejor), null);
  return { accountId: String(ultimo?.accountId ?? ""), newAccount: null };
}

function PlanForm({ state, save, undated = false, onDone }) {
  const categories = expenseCategories(state);
  const [form, setForm] = useState({ name: "", amount: "", dueDate: "", category: "", saved: "" });
  const [account, setAccount] = useState(() => cuentaDelUltimoPlan(state));
  const conFecha = !undated && Boolean(form.dueDate);
  const [busy, setBusy] = useState(false);
  const busyRef=useRef(false);
  const [problem,setProblem]=useState(null);
  const problemId=useId();
  const amountRef=useRef(null),savedRef=useRef(null);
  useDraftGuard(Boolean(form.name.trim() || String(form.amount).trim()));
  const set = (patch) => {
    setForm((current) => ({ ...current, ...patch }));
    setProblem(current => current && Object.hasOwn(patch,current.field) ? null : current);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busyRef.current||!form.name.trim()) return;
    const amount=leerMonto(form.amount),saved=leerMonto(form.saved);
    if(amount.error||saved.error){
      const field=amount.error?"amount":"saved";
      setProblem({field,message:amount.error||saved.error});
      (amount.error?amountRef:savedRef).current?.focus();
      return;
    }
    setProblem(null);
    busyRef.current=true;
    const picked = categories.find((option) => `${option.group}:${option.name}` === form.category) || null;
    try{
    const ok = await run(save, () => api.createPlan({
      name: form.name,
      amount: amount.value,
      dueDate: undated ? null : form.dueDate || null,
      saved: saved.value,
      section: picked?.group || "variable",
      category: picked?.name || null,
      // Sin cuenta, un plan con fecha no baja el saldo en Liquidez diaria.
      ...(conFecha ? accountBody(account) : {}),
    }), setBusy);
    if (ok) {
      setForm({ name: "", amount: "", dueDate: "", category: "", saved: "" });
      onDone?.();
    }
    }finally{busyRef.current=false;}
  };

  return (
    <form className="s-plan-form" onSubmit={submit}>
      <label className="s-field">
        <span>¿Qué vas a pagar?</span>
        <input value={form.name} onChange={(event) => set({ name: event.target.value })} placeholder={undated ? "Viaje, laptop nueva…" : "Seguro del carro, regalos…"} required />
      </label>
      <label className="s-field">
        <span>Monto{undated ? " (si lo sabes)" : ""}</span>
        <input ref={amountRef} inputMode="decimal" value={form.amount} aria-invalid={problem?.field==="amount"} aria-describedby={problem?.field==="amount"?problemId:undefined} onChange={(event) => set({ amount: event.target.value })} placeholder="0" />
      </label>
      {problem?.field==="amount" ? <p id={problemId} className="s-problem" role="alert">{problem.message}</p> : null}
      {undated ? null : (
        <>
          <label className="s-field">
            <span>Fecha (opcional)</span>
            <input type="date" value={form.dueDate} min={state.today} onChange={(event) => set({ dueDate: event.target.value })} />
          </label>
          {conFecha ? <TxnAccountField accounts={state.accounts?.rows || []} value={account} onChange={setAccount} disabled={busy} /> : null}
          <label className="s-field">
            <span>Ya apartaste</span>
            <input ref={savedRef} inputMode="decimal" value={form.saved} aria-invalid={problem?.field==="saved"} aria-describedby={problem?.field==="saved"?problemId:undefined} onChange={(event) => set({ saved: event.target.value })} placeholder="0" />
          </label>
          {problem?.field==="saved" ? <p id={problemId} className="s-problem" role="alert">{problem.message}</p> : null}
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
        <BotonAccion type="submit" className="s-primary" ocupado={busy} disabled={!form.name.trim()}>{undated ? "Guardar idea" : "Guardar plan"}</BotonAccion>
      </div>
    </form>
  );
}

/** Cambiar un plan ahí mismo: cada campo se guarda al salir de él. */
function PlanEdit({ plan, state, save, undated = false, onClose }) {
  const categories = plan.section === "deuda" ? (state.debts?.rows || []).map((d) => ({ name: d.name, group: "deuda" }))
    : ["ingreso", "ahorro"].includes(plan.section) ? (state.categories || []).filter((c) => c.group === plan.section)
    : expenseCategories(state);
  const [account, setAccount] = useState({ accountId: String(plan.accountId ?? ""), newAccount: null });
  const [accountChanged, setAccountChanged] = useState(false);
  const [busy, setBusy] = useState(false);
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
        {plan.originalAmount!=null?<span>{money(plan.originalAmount)} · pendiente {plan.amount==null?"por confirmar":money(plan.amount)}. Revisa los vínculos en Planificar antes de cambiar el monto original.</span>:<Edit kind="number" label="Monto" placeholder="0" value={plan.amount} onSave={(value) => patch({ amount: value })} />}
      </label>
      {undated ? null : (
        <>
          {plan.section !== "ingreso" ? <label>
            <span>Ya apartaste</span>
            <Edit kind="number" label="Ya apartaste" placeholder="0" value={plan.saved} onSave={(value) => patch({ saved: value })} />
          </label> : null}
          <label>
            <span>Fecha</span>
            <DateEdit className="" label="Fecha" required={false} value={plan.dueDate || ""} onSave={(value) => patch({ dueDate: value || null })} />
          </label>
          <label><span>Hora prevista</span><TimeEdit className="" label="Hora prevista" value={plan.dueTime || ""} onSave={(value) => patch({ dueTime: value || null })} /></label>
          <div className="is-wide"><TxnAccountField accounts={state.accounts?.rows || []} value={account} onChange={(choice) => { setAccount(choice); setAccountChanged(true); }} disabled={busy} />
            {accountChanged ? <BotonAccion className="s-primary s-small" ocupado={busy} disabled={Boolean(account.newAccount && !account.newAccount.name.trim())} onClick={async () => { setBusy(true); try { const result = await patch(accountBody(account)); const updated = result?.plans?.rows?.find((p) => p.id === plan.id); setAccount({ accountId: String(updated?.accountId ?? ""), newAccount: null }); setAccountChanged(false); } catch { /* save() ya enseña el error arriba y lo relanza. */ } finally { setBusy(false); } }}>Guardar cuenta</BotonAccion> : null}
          </div>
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
  const unknownCoverage=(plans.unknownSaved||0)+(plans.unknownSavedCoverage||0);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const { editId, setEditId, showPaid, setShowPaid } = usePlanFocus(plans);
  const [confirmPlan, setConfirmPlan] = useState(null);
  const groups = plansByMonth(plans);
  const bills = upcomingBills(state, 45);
  const automatic = automaticBillSummary(bills);
  const [showAllBills, setShowAllBills] = useState(false);
  const visibleBills = showAllBills ? bills : bills.slice(0, 8);
  const billHorizon = Math.min(45, Number(state.settings?.windowDays) || 45);
  const recurring=useMemo(()=>recurringViewRows(state,billHorizon),[state,billHorizon]);
  const [showAllRecurring,setShowAllRecurring]=useState(false);
  const visibleRecurring=showAllRecurring?recurring:recurring.slice(0,8);
  const isLateBill = (bill) => bill.overdue || bill.contractualLate;
  const billGroups = [
    { id: "overdue", label: "Vencidos", rows: visibleBills.filter(isLateBill) },
    { id: "future", label: `Hoy y próximos ${billHorizon} días`, rows: visibleBills.filter((bill) => !isLateBill(bill)) },
  ].filter((group) => group.rows.length);
  const next = plans.next;

  const confirmOpener = useRef(null);
  const pay = (plan, event) => {
    confirmOpener.current = event.currentTarget;
    setConfirmPlan(plan);
  };
  const closeConfirm = () => {
    const opener = confirmOpener.current;
    setConfirmPlan(null);
    requestAnimationFrame(() => {
      if (opener?.isConnected) {
        opener.focus({ preventScroll: true });
        opener.scrollIntoView({ behavior: "instant", block: "center" });
      } else {
        const heading = document.querySelector(".s-proximos #s-next-list");
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView({ behavior: "instant", block: "center" });
      }
    });
  };
  const remove = (plan) => {
    if (window.confirm(`¿Quitar «${plan.name}»${plan.amount ? ` por ${money(plan.amount)}` : ""} de tus previstos?`)) run(save, () => api.deletePlan(plan.id), setBusy);
  };

  return (
    <div className="s-stack s-proximos">
      <div className="s-page-actions">
        <p className="s-muted">Las entradas y salidas previstas no cambian tu saldo hasta que las confirmas.</p>
        {adding ? null : <button type="button" className="s-primary" onClick={() => setAdding(true)}>+ Planear gasto para apartar</button>}
      </div>
      <div className="s-proximos-capture">
        <a className="s-link" href={hrefOf("/hoy/anotar")}>Registrar entrada o salida prevista con cuenta →</a>
        <small className="s-muted">En Anotar, elige «Previsto» para indicar fecha, hora y cuenta.</small>
      </div>
      {confirmPlan ? <ConfirmPlan key={confirmPlan.id} plan={confirmPlan} state={state} save={save} onClose={closeConfirm} /> : null}
      {adding ? (
        <section className="s-card" aria-label="Nuevo gasto planeado">
          <PlanForm state={state} save={save} onDone={() => setAdding(false)} />
        </section>
      ) : null}

      <ObligacionesIncompletas state={state} inFrame />
      {plans.transfers?.unavailable?<p className="s-note">Transferencias previstas por revisar; no se sumaron al gasto.</p>:null}
      {plans.transfers?.pending?.length?<section className="s-card" aria-label="Transferencias previstas"><div className="s-card-head"><h3>Transferencias previstas</h3><span>{plans.transfers.pending.length}</span></div><p className="s-hint">No son gastos ni reservas; revisa origen y destino antes de registrarlas.</p><ul className="s-recurring-list">{plans.transfers.pending.map(t=><li className="s-recurring-row" key={t.id}><div><strong>{t.name}</strong><span className="s-muted"> · {shortDate(t.dueDate)} · {money(t.amount)}</span><small>{t.sourceName} → {t.destinationName}{t.uncertain?" · Por revisar":""}</small></div></li>)}</ul><a className="s-link" href="#/plan/mes#planificador">Abrir Planificar →</a></section>:null}

      {plans.dated.length || (plans.incoming || []).length ? (
      <div className="s-stats s-stats-main">
        <ExpandableCard as="div" label="falta apartar" className={plans.totalMissing > 0 || plans.unknownDatedMissing > 0 ? "s-stat is-warn is-main" : "s-stat is-good is-main"} summary={<>
          <span>Falta apartar</span>
          <strong>{resumenMonto(plans.totalMissing, plans.unknownDatedMissing)}</strong>
          {plans.unknownDatedMissing > 0 ? <small>{textoImportes(plans.unknownDatedMissing)}</small> : null}
        </>} details={<PlannedStatsDetail plans={plans} field="missing"/>}/>
        <ExpandableCard as="div" label="gasto previsto" className="s-stat" summary={<>
          <span>Previsto</span>
          <strong>{resumenMonto(plans.totalPlanned, plans.unknownDatedAmounts)}</strong>
          <small>{plans.dated.length} {plans.dated.length === 1 ? "gasto" : "gastos"} con fecha{plans.unknownDatedAmounts > 0 ? ` · ${textoImportes(plans.unknownDatedAmounts)}` : ""}</small>
        </>} details={<PlannedStatsDetail plans={plans} field="amount"/>}/>
        <ExpandableCard as="div" label="ya apartado" className="s-stat" summary={<>
          <span>Ya apartado</span>
          <strong>{resumenMonto(plans.totalSaved, unknownCoverage)}</strong>
          <small>{unknownCoverage>0 ? `${unknownCoverage} por confirmar` : "No es gasto"}</small>
        </>} details={<PlannedStatsDetail plans={plans} field="saved"/>}/>
      </div>
      ) : null}

      <section className="s-card" aria-label="Ingresos esperados">
        <header className="s-card-head"><h2>Entradas esperadas</h2><strong className="s-amount-in">{resumenMonto(plans.totalExpectedIncome || 0, plans.unknownExpectedIncomeAmounts)}</strong></header>
        {plans.unknownExpectedIncomeAmounts > 0 ? <p className="s-muted">{textoImportes(plans.unknownExpectedIncomeAmounts)}.</p> : null}
        {(plans.incoming || []).length ? <ul className="s-list">{plans.incoming.map((plan) => <li key={plan.id} id={`plan-${plan.id}`}>
          <span className="s-date-chip">{plan.dueDate ? shortDate(plan.dueDate) : "Sin fecha"}</span>
          <span className="s-list-main"><strong>{plan.name}</strong><small>{hora12(plan.dueTime) || "Sin hora"} · {state.accounts?.rows?.find((a) => a.id === plan.accountId)?.name || "Sin cuenta"}{plan.overdue ? " · Atrasado" : ""}</small><GoalLinkMarker plan={plan} state={state}/></span>
          <strong className="s-amount-in">{plan.amount == null ? "Sin monto" : `+${money(plan.amount)}`}</strong>
          <span className="s-row-actions"><button type="button" className="s-ghost s-small" onClick={() => setEditId(editId === plan.id ? null : plan.id)}>Editar</button><button type="button" className="s-ghost s-small" disabled={busy} onClick={(event) => pay(plan, event)}>Recibido</button><button type="button" className="s-icon" aria-label={`Quitar ${plan.name}`} disabled={busy} onClick={() => remove(plan)}>×</button></span>
          {editId === plan.id ? <PlanEdit key={plan.id} plan={plan} state={state} save={save} onClose={() => setEditId(null)} /> : null}
        </li>)}</ul> : (
          <>
            <p className="s-empty">No hay entradas previstas. Registra el próximo ingreso que esperas y aquí lo confirmas cuando llegue.</p>
            <a className="s-link" href={hrefOf("/hoy/anotar")}>Registrar entrada prevista →</a>
          </>
        )}
      </section>
      {next ? (
        <section className="s-hero is-compact" aria-labelledby="s-first-title">
          <p className="s-eyebrow" id="s-first-title">Primero en la lista</p>
          <p className="s-big">{next.name}</p>
          <p>{next.missing == null ? "Falta confirmar el importe por apartar" : `Faltan ${money(next.missing)} por apartar`} antes del {shortDate(next.dueDate)}{next.overdue ? " (ya pasó la fecha)" : ""}.</p>
          {next.missing == null ? <a className="s-link" href={`${hrefOf("/metas")}#plan-${next.id}`}>Completar previsto →</a> : <a className="s-link" href={hrefOf("/metas/apartar")}>Apartar ahora →</a>}
        </section>
      ) : null}

      <section className="s-card" aria-labelledby="s-next-list">
        <header className="s-card-head">
          <h2 id="s-next-list" tabIndex={-1}>Próximos gastos</h2>
          {plans.undated.length ? (
            <a className="s-link" href={hrefOf("/metas/ideas")}>Sin fecha · {plans.undated.length} {plans.undated.length === 1 ? "idea guardada" : "ideas guardadas"} →</a>
          ) : null}
        </header>
        {groups.length ? groups.map((group) => (
          <div key={group.key} className="s-month-group">
            <h3>
              {group.label} <span className="s-muted">· {resumenMonto(group.total, group.unknownAmounts)}{group.missing > 0 || group.unknownMissing > 0 ? ` · ${group.unknownMissing > 0 ? "pendiente: " + resumenMonto(group.missing, group.unknownMissing) : "faltan " + money(group.missing)}` : ""}{group.unknownAmounts > 0 ? ` · ${textoImportes(group.unknownAmounts)}` : ""}</span>
            </h3>
            <ul className="s-list">
              {group.rows.map((plan) => {
                const status = plan.overdue ? { label: "Vencido", tone: "is-bad" } : STATUS[plan.status];
                return (
                  <li key={plan.id} id={`plan-${plan.id}`}>
                    <span className="s-date-chip">{shortDate(plan.dueDate)}</span>
                    <span className="s-list-main">
                      <strong>{plan.name}</strong>
                      <small>{plan.amount == null ? "Sin monto" : plan.saved == null ? `Apartado sin confirmar de ${money(plan.amount)}` : `${money(plan.saved)} de ${money(plan.amount)} apartado`}{plan.category ? ` · ${plan.category}` : ""} · {state.accounts?.rows?.find((a) => a.id === plan.accountId)?.name || "Sin cuenta"}{plan.dueTime ? ` · ${hora12(plan.dueTime)}` : ""}</small>
                      <GoalLinkMarker plan={plan} state={state}/>
                    </span>
                    <span className={`s-pill ${status.tone}`}>{status.label}</span>
                    <span className="s-row-actions">
                      <button type="button" className="s-ghost s-small" aria-expanded={editId === plan.id} onClick={() => setEditId(editId === plan.id ? null : plan.id)}>{editId === plan.id ? "Cerrar" : "Editar"}</button>
                      <button type="button" className="s-ghost s-small" disabled={busy} onClick={(event) => pay(plan, event)} title="Confirma fecha, monto y cuenta reales">Pagado</button>
                      <button type="button" className="s-icon" aria-label={`Quitar ${plan.name}`} disabled={busy} onClick={() => remove(plan)}>×</button>
                    </span>
                    {editId === plan.id ? <PlanEdit plan={plan} state={state} save={save} onClose={() => setEditId(null)} /> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        )) : (
          <>
            <p className="s-empty">No tienes gastos previstos manualmente con fecha. Piensa en lo que viene: seguro, regalos, matrícula, mantenimiento del carro.</p>
            <button type="button" className="s-primary" onClick={() => { setAdding(true); window.scrollTo(0, 0); }}>Planear el primer gasto</button>
          </>
        )}
      </section>

      {bills.length||recurring.length ? (
        <section className="s-card s-soft s-proximos-obligaciones" aria-label="Obligaciones pendientes">
          <header className="s-card-head">
            <h2 id="s-bills-title">Pagos que vienen</h2>
            <span className="s-muted">Próximos {billHorizon} días</span>
          </header>
          {bills.length?<><p className="s-muted">Previstos automáticos a partir de tus fijos y deudas. Incluye atrasos y vencimientos hasta {billHorizon} días. No necesitas copiarlos a los gastos previstos manuales ni volver a reservar el mismo pago.</p>
          <dl className="s-auto-obligation-summary" aria-label="Total de previstos automáticos por fecha">
            <div><dt>Total pendiente automático</dt><dd>{automatic.total == null ? "Por confirmar" : money(automatic.total, { cents: true })}</dd></div>
            {automatic.months.map(month => <div key={month.key}><dt>{month.label} · {month.count} {month.count === 1 ? "cuota" : "cuotas"}</dt><dd>{month.amount == null ? "Por confirmar" : money(month.amount, { cents: true })}</dd></div>)}
          </dl>
          {automatic.provisional ? <p className="s-muted" role="status">Hay obligaciones que necesitan revisión; el total no está confirmado.</p> : null}</>:null}
          {billGroups.map((group) => (
            <section key={group.id} className="s-month-group" aria-labelledby={`s-bills-${group.id}`}>
              <h3 id={`s-bills-${group.id}`}>{group.label}</h3>
              <ul className="s-list">
                {group.rows.map((bill) => (
                  <li key={bill.key}>
                    <span className="s-date-chip">{shortDate(bill.date)}</span>
                    <span className="s-list-main">
                      <strong>{bill.name}</strong>
                      {bill.type ? <small>{bill.type}</small> : null}
                      {bill.contractualLate && bill.contractualDate && bill.contractualDate !== bill.date ? <small>Fecha contractual: {shortDate(bill.contractualDate)}</small> : null}
                      {bill.planIssue ? <small className="s-problem-text">Plan no cuadra · importe contractual</small> : bill.adjustmentFallback ? <small className="s-problem-text">Ajuste por revisar · serie contractual</small> : null}
                    </span>
                    <span className="s-amount-out">{money(bill.amount, { cents: true })}</span>
                    {bill.contractualLate && !bill.overdue ? <span className="s-pill is-bad">Vencido contractual</span> : bill.overdue ? <span className="s-pill is-bad">Vencido</span> : bill.days === 0 ? <span className="s-pill is-warn">Vence hoy</span> : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {visibleBills.length < bills.length ? <p className="s-muted">Mostrando {visibleBills.length} de {bills.length} obligaciones pendientes.</p> : null}
          {bills.length > 8 ? <button type="button" className="s-ghost s-auto-obligation-more" aria-expanded={showAllBills} onClick={() => setShowAllBills(open => !open)}>{showAllBills ? "Mostrar menos" : `Mostrar las ${bills.length} obligaciones`}</button> : null}
          {recurring.length?<section className="s-month-group" aria-labelledby="s-recurring-next-title">
            <h3 id="s-recurring-next-title">Por confirmar <span className="s-muted">· {recurring.length}</span></h3>
            <ul className="s-list">{visibleRecurring.map(row=><li key={row.key} data-recurring-readonly="true">
              <span className="s-date-chip">{shortDate(row.date)}</span>
              <span className="s-list-main"><strong>{row.name}</strong>{row.note?<small>{row.note}</small>:null}</span>
              <span className="s-amount-out">{money(row.amount,{cents:true})}</span>
            </li>)}</ul>
            {recurring.length>8?<button type="button" className="s-ghost s-auto-obligation-more" aria-expanded={showAllRecurring} onClick={()=>setShowAllRecurring(open=>!open)}>{showAllRecurring?"Mostrar menos":"Mostrar los "+recurring.length+" recurrentes"}</button>:null}
          </section>:null}
          {bills.length?<div className="s-auto-obligation-links">
            <a className="s-link" href={hrefOf("/metas/proximos")}>Ver calendario completo →</a>
            <a className="s-link" href={hrefOf("/plan/pagos-fijos")}>Gestionar pagos fijos →</a>
          </div>:null}
        </section>
      ) : null}

      {plans.paid.length ? (
        <section className="s-card s-soft">
          <button type="button" className="s-details-toggle" aria-expanded={showPaid} onClick={() => setShowPaid((open) => !open)}>
            Confirmados · {plans.paid.length} <span aria-hidden="true">{showPaid ? "−" : "+"}</span>
          </button>
          {showPaid ? (
            <ul className="s-list">
              {plans.paid.map((plan) => (
                <li key={plan.id} id={`plan-${plan.id}`}>
                  <span className="s-date-chip">{shortDate(plan.paidDate)}</span>
                  <span className="s-list-main"><strong>{plan.name}</strong><small>Ya está en Movimientos</small><GoalLinkMarker plan={plan} state={state}/></span>
                  <span className="s-amount-out">{plan.amount == null ? "Sin monto previsto" : money(plan.amount)}</span>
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
  const outgoing = (state.plans?.pending || []).filter((plan) => plan.section !== "ingreso");
  const pendingData = outgoing.filter(plan => plan.amount == null || plan.missing == null);
  const plans = outgoing.filter(plan => plan.amount != null && plan.missing != null);
  const [custom, setCustom] = useState({});
  const [customErrors,setCustomErrors]=useState({});
  const asideErrorId=useId();
  // El ocupado es por plan, como en Pendientes: guardar un apartado no
  // bloquea los botones de las demás tarjetas mientras tanto.
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [hecho, setHecho] = useState(null);
  const [corregirId, setCorregirId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const busySetter = (id) => (value) => setBusyIds((current) => {
    const next = new Set(current);
    if (value) next.add(id); else next.delete(id);
    return next;
  });
  const aside = async (plan, amount) => {
    setCustomErrors(current=>({...current,[plan.id]:""}));
    setHecho(null);
    const ok = await run(save, () => api.setAsidePlan(plan.id, amount), busySetter(plan.id));
    if (ok) setHecho({ id: plan.id, antes: Number(plan.saved) || 0 });
    return ok;
  };
  const cerrarConfirmar = (plan) => {
    setConfirmId(null);
    requestAnimationFrame(() => document.getElementById(`s-apartar-${plan.id}`)?.focus({ preventScroll: true }));
  };

  return (
    <div className="s-stack s-narrow s-apartar">
      <p className="s-muted">Apartar no mueve dinero: solo anota cuánto separaste para cada cosa, para que sepas cuánto te falta.</p>
      {pendingData.length ? <p className="s-muted">{pendingData.length} {pendingData.length === 1 ? "previsto necesita" : "previstos necesitan"} confirmar importes antes de apartar. {pendingData.some(p => p.dueDate) ? <a href={hrefOf("/metas")}>Completar en Próximos →</a> : null}{pendingData.some(p => !p.dueDate) ? <> <a href={hrefOf("/metas/ideas")}>Completar en Ideas →</a></> : null}</p> : null}
      {plans.length ? plans.map((plan) => {
        const pct = plan.amount > 0 ? Math.min(100, Math.round((plan.saved / plan.amount) * 100)) : 0;
        const completo = !(plan.missing > 0);
        // Lo que de verdad cambió: quitar no baja de $0 y Deshacer lo devuelve.
        const movido = hecho?.id === plan.id ? Math.round(((Number(plan.saved) || 0) - hecho.antes) * 100) / 100 : 0;
        const corrigiendo = corregirId === plan.id;
        return (
          <section className="s-card" key={plan.id} aria-label={plan.name}>
            <header className="s-card-head">
              <h2 id={`s-apartar-${plan.id}`} tabIndex={-1}>{plan.name}</h2>
              <span className="s-muted">{plan.dueDate ? shortDate(plan.dueDate) : "Sin fecha"}</span>
            </header>
            <GoalLinkMarker plan={plan} state={state}/>
            <p className="s-big">{money(plan.saved)} <span className="s-muted">de {money(plan.amount)}</span></p>
            <div className="s-bar is-thin"><span style={{ "--llena": `${pct}%` }} /></div>
            <p className="s-muted">{plan.missing > 0 ? `Faltan ${money(plan.missing)}.` : "Ya tienes todo apartado."}</p>
            {movido ? (
              <p className="s-done" role="status">
                {movido < 0 ? `${montoExacto(-movido)} quitado de ${plan.name}` : `+${montoExacto(movido)} apartado para ${plan.name}`}
                {completo ? " · ya no falta nada" : ` · faltan ${montoExacto(plan.missing)}`}
              </p>
            ) : null}
            {completo ? (
              confirmId === plan.id ? null : (
                <div className="s-actions-inline">
                  <button type="button" className="s-primary" disabled={busyIds.has(plan.id)} onClick={() => setConfirmId(plan.id)}>Listo · confirmar pago</button>
                  <button type="button" className="s-ghost" aria-expanded={corrigiendo} onClick={() => setCorregirId(corrigiendo ? null : plan.id)}>Corregir lo apartado</button>
                </div>
              )
            ) : (
              <div className="s-actions-inline">
                {[10, 25, 50].filter((step) => step < plan.missing).map((step) => (
                  <button type="button" key={step} className="s-chip" disabled={busyIds.has(plan.id)} onClick={() => aside(plan, step)}>+{money(step)}</button>
                ))}
                <button type="button" className="s-chip" disabled={busyIds.has(plan.id)} onClick={() => aside(plan, plan.missing)}>Todo lo que falta</button>
              </div>
            )}
            {completo && confirmId === plan.id ? <ConfirmPlan plan={plan} state={state} save={save} onClose={() => cerrarConfirmar(plan)} /> : null}
            {completo && (!corrigiendo || confirmId === plan.id) ? null : <form
              className="s-add-line"
              onSubmit={(event) => {
                event.preventDefault();
                const raw = custom[plan.id];
                let value;
                try {
                  value=optionalUserAmount(raw,message=>{throw new Error(message);},{allowNegative:true});
                  if(value==null||value===0)throw new Error("Indica cuánto apartar");
                } catch(error) {
                  setCustomErrors(current=>({...current,[plan.id]:error.message}));
                  event.currentTarget.querySelector("input")?.focus();
                  return;
                }
                aside(plan, value).then((ok) => ok && setCustom((current) => ({ ...current, [plan.id]: "" })));
              }}
            >
              <input
                aria-label={`Otra cantidad para ${plan.name}`}
                inputMode="decimal"
                placeholder="Otra cantidad (usa - para quitar)"
                value={custom[plan.id] || ""}
                aria-invalid={Boolean(customErrors[plan.id])}
                aria-describedby={customErrors[plan.id]?`${asideErrorId}-${plan.id}`:undefined}
                onChange={(event) => {
                  const value=event.target.value;
                  setCustom((current) => ({ ...current, [plan.id]: value }));
                  setCustomErrors(current=>({...current,[plan.id]:""}));
                }}
              />
              <button type="submit" className="s-ghost" disabled={busyIds.has(plan.id) || !custom[plan.id]}>Apartar</button>
              {customErrors[plan.id] ? <p id={`${asideErrorId}-${plan.id}`} className="s-problem" role="alert" style={{flexBasis:"100%"}}>{customErrors[plan.id]}</p> : null}
            </form>}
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
  const { editId, setEditId } = usePlanFocus(state.plans);

  return (
    <div className="s-stack s-narrow s-ideas">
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
              <li key={idea.id} id={`plan-${idea.id}`}>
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
                  <button type="button" className="s-icon" aria-label={`Quitar ${idea.name}`} disabled={busy} onClick={() => { if (window.confirm(`¿Quitar la idea «${idea.name}»?`)) run(save, () => api.deletePlan(idea.id), setBusy); }}>×</button>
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

/** Confirmar convierte una previsión en exactamente un movimiento real. */
function ConfirmPlan({ plan, state, save, onClose }) {
  const [amount, setAmount] = useState(String(plan.amount ?? ""));
  const [date, setDate] = useState(state.today);
  const [time, setTime] = useState(() => localTime());
  const [account, setAccount] = useState({ accountId: String(plan.accountId ?? ""), newAccount: null });
  const [busy, setBusy] = useState(false);
  const busyRef=useRef(false);
  useDraftGuard(true);
  const ref = useRef(null);
  // Mueve el foco al formulario recién insertado, sin abrir el teclado virtual.
  useEffect(() => {
    const heading = ref.current?.querySelector("h2");
    if (!heading) return;
    heading.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "center" });
  }, []);
  return <section className="s-card" aria-label="Confirmar movimiento previsto" ref={ref}>
    <h2 tabIndex={-1}>{plan.section === "ingreso" ? "Confirmar ingreso" : "Confirmar pago"} · {plan.name}</h2>
    <form className="s-plan-form" onSubmit={async (e) => {
      e.preventDefault();
      if (busyRef.current) return;
      busyRef.current=true;setBusy(true);
      try {
        await save(async () => { await ensurePlanMonths(state, [date]); return api.payPlan(plan.id, { amount, date, time: time || null, ...accountBody(account) }); });
        onClose();
      } catch { /* save() ya enseña el error arriba y lo relanza. */ } finally { busyRef.current=false;setBusy(false); }
    }}>
      <label className="s-field"><span>Monto real</span><input inputMode="decimal" value={amount} required onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="s-field"><span>Fecha real</span><input type="date" value={date} max={state.today} required onChange={(e) => { setDate(e.target.value); setTime(e.target.value === state.today ? localTime() : ""); }} /></label>
      <label className="s-field"><span>Hora (opcional)</span><input type="time" step="1" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      <TxnAccountField accounts={state.accounts?.rows || []} value={account} onChange={setAccount} disabled={busy} />
      <div className="s-actions"><button type="button" className="s-ghost" disabled={busy} onClick={onClose}>Cancelar</button><BotonAccion type="submit" className="s-primary" ocupado={busy}>Confirmar movimiento</BotonAccion></div>
    </form>
  </section>;
}
