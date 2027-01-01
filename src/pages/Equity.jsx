import { DetailChevron, ExpandableCard } from "../simple/PressableCard.jsx";
import KpiRows from "../simple/KpiRows.jsx";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useEffect, useState, useRef, useId } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { leerAprPorcentaje, aprPorcentaje } from "../../server/fieldParsers.js";
import { api } from "../api";
import { aprInput, money, pct, cuenta } from "../format";
import { DateEdit, Edit } from "../ui";
import { anchorRecordId } from "../hashRoute.js";
import BotonAccion from "../BotonAccion.jsx";
import { useSubmitLock } from "../useSubmitLock.js";
import { goalsOfDeletedAccountMessage } from "../../server/validation.js";
import "./patrimonio.css";
import "./capital-accounts.css";
import "../simple/goal-progress.css";

const CLASSES = [
  ["efectivo_broker", "Efectivo en broker"],
  ["acciones", "Acciones"],
  ["fondos", "Fondos"],
  ["crypto", "Crypto"],
  ["otro", "Otro"],
];

function formatPct(value) {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 1000) / 10}%`;
}

function holdingValue(value,count,unknown=0,identityProvisional=false){
  const noEvidence=identityProvisional||(count>0&&unknown===count&&value===0);
  return <>{money(noEvidence?null:value)}{identityProvisional?<small className="muted"> · Identidad por confirmar</small>:unknown>0?<small className="muted"> · {unknown} por confirmar</small>:null}</>;
}

function InvestmentAccountRow({account,goals,save}){
  const [open,setOpen]=useState(false);
  const rowRef=useRef(null),id=useId();
  const toggle=()=>{
    if(open&&rowRef.current?.querySelector('[data-inline-draft="saving"],[data-inline-draft="dirty"]'))return;
    setOpen(value=>!value);
  };
  return (
    <tr ref={rowRef} className="investment-account-row" data-open={open?"true":"false"}
        onFocusCapture={event=>{if(event.target.matches?.("input,textarea,select"))setOpen(true);}}>
      <td className="investment-mobile-row" colSpan={5}>
        <button type="button" className="investment-account-toggle ghost" aria-label={`Cuenta de inversión ${account.name||"sin nombre"}`} aria-expanded={open}
          aria-controls={`${id}-name ${id}-value ${id}-count ${id}-notes ${id}-actions`}
          onClick={toggle} onKeyDown={event=>{if(event.key==="Escape"&&open){event.preventDefault();toggle();}}}>
          <span className="investment-account-title"><strong>{account.name||"Cuenta sin nombre"}</strong><small>{account.identityProvisional?"Vínculo por confirmar":cuenta(account.count,"posición","posiciones")}</small></span>
          <span className="investment-account-value">{holdingValue(account.totalValue,account.count,account.withoutValue,account.identityProvisional)}</span>
          <DetailChevron/>
        </button>
      </td>
      <td id={`${id}-name`} className="name" data-label="Cuenta">
        {account.identityProvisional?<span>{account.name||"Cuenta por confirmar"}</span>:<Edit
          label={`Nombre de ${account.name}`}
          value={account.name}
          onSave={(value) => save(() => api.patchInvestmentAccount(account.id, { name: value }))}
        />}
      </td>
      <td id={`${id}-value`} className="num calc" data-label="Valor">{holdingValue(account.totalValue,account.count,account.withoutValue,account.identityProvisional)}</td>
      <td id={`${id}-count`} className="num" data-label="Posiciones">{account.identityProvisional?"—":account.count}</td>
      <td id={`${id}-notes`} data-label="Notas">
        {account.identityProvisional?<span>{account.notes||"—"}</span>:<Edit
          label={`Notas de ${account.name}`}
          value={account.notes}
          placeholder="Notas"
          onSave={(value) => save(() => api.patchInvestmentAccount(account.id, { notes: value }))}
        />}
      </td>
      <td id={`${id}-actions`} data-label="">
        {!account.identityProvisional?<button
          className="danger"
          type="button"
          onClick={() => {
            const goalNames = goals.filter((goal) => goal.investmentAccountId === account.id).map((goal) => goal.name);
            if (goalNames.length) {
              window.alert(`No puedo quitar ${account.name}. ${goalsOfDeletedAccountMessage(goalNames)}.`);
              return;
            }
            const note = account.count === 1
              ? "Su posición queda sin cuenta."
              : account.count
                ? `Sus ${account.count} posiciones quedan sin cuenta.`
                : "No tiene posiciones.";
            if (window.confirm(`¿Eliminar ${account.name}? ${note}`)) {
              save(() => api.deleteInvestmentAccount(account.id));
            }
          }}
        >
          Quitar
        </button>:null}
      </td>
    </tr>
  );
}

export default function Equity({ state, save }) {
  const inv = state.investments || {
    rows: [],
    totalValue: 0,
    totalCost: null,
    totalGain: null,
    count: 0,
    accounts: { rows: [], count: 0 },
    goals: { rows: [], count: 0 },
  };
  const savings = state.savings || {
    rows: [],
    totalBalance: 0,
    totalAnnualYield: null,
    weightedApr: null,
    bestYield: null,
    count: 0,
  };
  const equity = state.equity || {
    productive: 0,
    investments: 0,
    savings: 0,
    gain: null,
    estimatedAnnualYield: null,
    bestYield: null,
    goalsOnTrack: 0,
    goalsCount: 0,
    monthAhorro: 0,
  };
  const accounts = inv.accounts?.rows || [];
  const goals = inv.goals?.rows || [];
  useEffect(() => {
    const id = anchorRecordId("goal");
    if (id == null) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`goal-${id}`)?.scrollIntoView({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [goals]);
  const withoutAccount = inv.rows.filter((row) => !row.investmentAccountId).length;

  const unassigned = inv.accounts?.unassigned || {count:withoutAccount,totalValue:null,withoutValue:0,orphanCount:0};
  const selectableAccounts=accounts.filter(account=>!account.identityProvisional);
  const [accountName, setAccountName] = useState("");
  const [name, setName] = useState("");
  const [assetClass, setAssetClass] = useState("acciones");
  const [currentValue, setCurrentValue] = useState("");
  const [costBasis, setCostBasis] = useState("");
  const [investmentAccountId, setInvestmentAccountId] = useState("");
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalDate, setGoalDate] = useState("");
  const [goalAccountId, setGoalAccountId] = useState("");
  const goalLock = useSubmitLock();
  const [goalCreada, setGoalCreada] = useState("");
  const [savingName, setSavingName] = useState("");
  const [savingBalance, setSavingBalance] = useState("");
  const [savingApr, setSavingApr] = useState("");
  const [savingAprProblem,setSavingAprProblem]=useState("");
  const savingAprRef=useRef(null),savingAprProblemId=useId();
  // Algo a medio escribir frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard(Boolean(accountName.trim() || name.trim() || currentValue.trim() || costBasis.trim() || goalName.trim() || goalTarget.trim() || goalDate || savingName.trim() || savingBalance.trim() || savingApr.trim()));

  return (
    <main className="tower equity-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Patrimonio</p>
          <h1>Capital</h1>
        </div>
        <p className="sub tower-brief">Inversiones a valor de hoy y ahorros que dan interés</p>
      </header>
      <WorkflowBar />

      <PanelWorkspace page="capital" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Indicadores de capital" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores Capital">
        <ExpandableCard as="article" className="ops-cell" label="Dinero trabajando" summary={<>
          <div className="ops-label">Dinero trabajando</div>
          <div className="ops-value">{money(equity.productive)}</div>
          <div className="ops-meta">Inversiones más ahorros</div>
        </>} details={<KpiRows rows={[["Inversiones registradas",money(equity.investments)],["Ahorros registrados",money(equity.savings)]]} note="Composición del importe registrado, no una garantía de rendimiento."/>} />
        <ExpandableCard as="article" className="ops-cell" label="Inversiones" summary={<>
          <div className="ops-label">Inversiones</div>
          <div className="ops-value">{money(equity.investments)}</div>
          <div className="ops-meta">{cuenta(inv.count, "posición", "posiciones")}{inv.withoutValue>0?` · ${inv.withoutValue} por confirmar`:""}</div>
        </>} details={<KpiRows rows={(inv.rows||[]).map(r=>[r.name,r.currentValue==null?null:money(r.currentValue)])} note="Valor registrado por posición; una valoración ausente queda por confirmar."/>} />
        <ExpandableCard as="article" className="ops-cell" label="Ahorros" summary={<>
          <div className="ops-label">Ahorros</div>
          <div className="ops-value">{money(equity.savings)}</div>
          <div className="ops-meta">{cuenta(savings.count, "fondo", "fondos")}</div>
        </>} details={<KpiRows rows={(savings.rows||[]).map(r=>[r.name,r.balance==null?null:money(r.balance)])} note="Saldo registrado por fondo."/>} />
        <ExpandableCard as="article" className={`ops-cell ${equity.gain != null && equity.gain >= 0 ? "ops-good" : equity.gain != null ? "ops-warn" : ""}`} label="Ganancia o pérdida" summary={<>
          <div className="ops-label">{equity.gain != null && equity.gain < 0 ? "Pérdida" : "Ganancia"}</div>
          <div className="ops-value">{equity.gain == null ? "—" : money(equity.gain)}</div>
          <div className="ops-meta">
            {equity.gain == null
              ? "Confirma el valor y el costo para verla"
              : inv.gainCost > 0
                ? `${equity.gain >= 0 ? "+" : ""}${formatPct(equity.gain / inv.gainCost)} frente a lo que pagaste`
                : "Frente a lo que pagaste"}
            {equity.gain != null && inv.withoutGain > 0 ? ` · sin contar ${cuenta(inv.withoutGain, "posición", "posiciones")} sin costo o valor válido` : null}
          </div>
        </>} details={<KpiRows rows={(inv.rows||[]).map(r=>[r.name,r.gain==null?null:money(r.gain)])} note="Diferencia entre valor y costo válido por posición, sin inventar costo o valor."/>} />
        <ExpandableCard as="article" className="ops-cell" label="Interés al año" summary={<>
          <div className="ops-label">Interés al año</div>
          <div className="ops-value">{equity.estimatedAnnualYield == null ? "—" : money(equity.estimatedAnnualYield)}</div>
          <div className="ops-meta">{equity.bestYield ? `Mejor: ${equity.bestYield.name} ${pct(equity.bestYield.apr, 1)}` : "Agrega el % de interés a tus ahorros"}</div>
        </>} details={<KpiRows rows={(savings.rows||[]).map(r=>[r.name,r.annualYield==null?null:money(r.annualYield)])} note="Interés anual estimado de los fondos con saldo y tasa anotados, no cobrado."/>} />
        <ExpandableCard as="article" className="ops-cell" label="Metas" summary={<>
          <div className="ops-label">Metas</div>
          <div className="ops-value">{equity.goalsOnTrack}/{equity.goalsCount}</div>
          <div className="ops-meta">{equity.goalsCount ? "cumplidas" : "Sin metas todavía"} · ahorraste {money(equity.monthAhorro)} este mes</div>
        </>} details={<KpiRows rows={goals.map(r=>[r.name,r.targetAmount==null?"Objetivo sin monto":`Objetivo ${money(r.targetAmount)} · valoración registrada ${money(r.scopeValue)}`])} note="La valoración no equivale a aportes acumulados." href="#/equity#metas" link="Ver metas"/>} />
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="savings" label="Ahorros" minSpan={6}>
      <h2 id="ahorros">Ahorros</h2>
      <p className="hint">
        Anota cada ahorro con su % de interés al año. Para mover dinero, usa <a href="#/cuentas#transferencia">una transferencia</a>.
      </p>
      {savings.pendingLedger?.count > 0 ? (() => {
        // PF-AUDIT-005: el banco ya bajó por lo ahorrado; el saldo de aquí no.
        const pending = savings.pendingLedger;
        const firstWithBalance = savings.rows.find((row) => row.balance != null);
        return (
          <p className="hint cta-warn" role="status">
            {money(pending.amount, { digits: 2 })} de ahorro anotado{pending.sinFirma ? " este mes" : ""} ({pending.count === 1 ? "1 movimiento" : `${pending.count} movimientos`}) todavía no figura{pending.count === 1 ? "" : "n"} en el saldo de tus ahorros, así que el patrimonio sale más bajo.{" "}
            {firstWithBalance ? <>Actualiza el saldo del ahorro, o si ya lo incluye,{" "}
              <button type="button" onClick={() => save(() => api.patchSaving(firstWithBalance.id, { balance: firstWithBalance.balance }))}>Ya está en el saldo</button></>
              : "Agrega el ahorro abajo con su saldo."}
          </p>
        );
      })() : null}
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = savingName.trim();
          if (!next) return;
          const apr=leerAprPorcentaje(savingApr);
          if(apr.error){setSavingAprProblem(apr.error);savingAprRef.current?.focus();return;}
          setSavingAprProblem("");
          save(() => api.createSaving({
            name: next,
            balance: savingBalance === "" ? null : savingBalance,
            apr: apr.value,
          })).then(() => {
            setSavingName("");
            setSavingBalance("");
            setSavingApr("");
          }).catch(() => {});
        }}
      >
        <input
          className="edit grow"
          aria-label="Nombre del ahorro"
          placeholder="Nuevo ahorro (ej. HYSA)"
          value={savingName}
          onChange={(event) => setSavingName(event.target.value)}
        />
        <input
          className="edit"
          aria-label="Balance del ahorro"
          placeholder="Balance"
          inputMode="decimal"
          value={savingBalance}
          onChange={(event) => setSavingBalance(event.target.value)}
        />
        <input
          className="edit"
          ref={savingAprRef}
          aria-label="APR del ahorro"
          aria-invalid={Boolean(savingAprProblem)}
          aria-describedby={savingAprProblem?savingAprProblemId:undefined}
          placeholder="APR %"
          inputMode="decimal"
          value={savingApr}
          onChange={(event) => {setSavingAprProblem("");setSavingApr(event.target.value);}}
        />
        <button type="submit">Agregar ahorro</button>
        {savingAprProblem?<small id={savingAprProblemId} className="hint cta-warn" role="alert">{savingAprProblem}</small>:null}
      </form>

      {savings.rows.length === 0 ? (
        <p className="hint">Sin ahorros todavía. Agrega uno con su % de interés.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Ahorro</th>
                <th>Balance</th>
                <th>APR %</th>
                <th>Yield/año</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {savings.rows.map((row) => (
                <tr key={row.id}>
                  <td className="name" data-label="Ahorro">
                    <Edit
                      label={`Nombre de ${row.name}`}
                      value={row.name}
                      onSave={(value) => save(() => api.patchSaving(row.id, { name: value }))}
                    />
                  </td>
                  <td data-label="Balance">
                    <Edit
                      kind="number"
                      label={`Balance de ${row.name}`}
                      value={row.balance}
                      onSave={(value) => save(() => api.patchSaving(row.id, { balance: value }))}
                    />
                  </td>
                  <td data-label="APR %">
                    <Edit
                      label={`APR de ${row.name}`}
                      value={aprInput(row.apr)}
                      validate={value=>leerAprPorcentaje(value).error}
                      onSave={(value) => save(() => api.patchSaving(row.id, { apr: aprPorcentaje(value) }))}
                    />
                  </td>
                  <td className="num calc" data-label="Yield/año">
                    {row.annualYield == null ? "—" : money(row.annualYield)}
                  </td>
                  <td data-label="Notas">
                    <Edit
                      label={`Notas de ${row.name}`}
                      value={row.notes}
                      placeholder="Notas"
                      onSave={(value) => save(() => api.patchSaving(row.id, { notes: value }))}
                    />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar ${row.name}?`)) save(() => api.deleteSaving(row.id));
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
              <tr className="table-total">
                <td data-label=""><strong>Total</strong></td>
                <td className="num" data-label="Balance">{money(savings.totalBalance)}</td>
                <td className="num" data-label="APR">{savings.weightedApr == null ? "—" : pct(savings.weightedApr, 1)}{savings.weightedApr != null && savings.withoutApr ? <div className="muted">Sin contar {cuenta(savings.withoutApr, "ahorro", "ahorros")} sin tasa</div> : null}</td>
                <td className="num" data-label="Yield">{savings.totalAnnualYield == null ? "—" : money(savings.totalAnnualYield)}</td>
                <td data-label=""></td>
                <td data-label=""></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="accounts" label="Cuentas de inversión" minSpan={6}>
      <h2>Cuentas de inversión</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = accountName.trim();
          if (!next) return;
          save(() => api.createInvestmentAccount({ name: next })).then(() => {
            setAccountName("");
          }).catch(() => {});
        }}
      >
        <input
          className="edit grow"
          aria-label="Nombre de la cuenta de inversión"
          placeholder="Nueva cuenta (ej. Robinhood)"
          value={accountName}
          onChange={(event) => setAccountName(event.target.value)}
        />
        <button type="submit">Agregar cuenta</button>
      </form>

      {accounts.length === 0 && !unassigned.count ? (
        <p className="hint">Sin cuentas de inversión.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Cuenta</th>
                <th>Valor</th>
                <th>Posiciones</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account,index)=><InvestmentAccountRow key={account.identityProvisional?`por-confirmar-${account.id}-${index}`:account.id} {...{account,goals,save}}/>)}
              {unassigned.count>0?<tr className="investment-allocation-row">
                <td className="investment-mobile-row" colSpan={5}>
                  <div className="investment-allocation-summary">
                    <span className="investment-account-title"><strong>Sin cuenta</strong><small>{cuenta(unassigned.count,"posición","posiciones")}{unassigned.orphanCount>0?` · ${cuenta(unassigned.orphanCount,"vínculo","vínculos")} por confirmar`:""}</small></span>
                    <span className="investment-account-value">{holdingValue(unassigned.totalValue,unassigned.count,unassigned.withoutValue)}</span>
                    <a className="s-link investment-assign" href="#/equity#posiciones" aria-label="Asignar posiciones">Asignar →</a>
                  </div>
                </td>
                <td className="name" data-label="Cuenta"><strong>Sin cuenta</strong></td>
                <td className="num calc" data-label="Valor">{holdingValue(unassigned.totalValue,unassigned.count,unassigned.withoutValue)}</td>
                <td className="num" data-label="Posiciones">{unassigned.count}</td>
                <td data-label="Acción">
                  {unassigned.orphanCount>0?<small className="muted">{cuenta(unassigned.orphanCount,"vínculo","vínculos")} por confirmar · </small>:null}
                  <a className="s-link" href="#/equity#posiciones">Asignar posiciones →</a>
                </td>
                <td data-label=""></td>
              </tr>:null}
              {accounts.length+Number(unassigned.count>0)>1 ? (
                <tr className="table-total investment-allocation-row">
                  <td className="investment-mobile-row" colSpan={5}>
                    <div className="investment-allocation-summary">
                      <span className="investment-account-title"><strong>Total</strong><small>{cuenta(inv.count,"posición","posiciones")}</small></span>
                      <span className="investment-account-value">{holdingValue(inv.totalValue,inv.count,inv.withoutValue)}</span>
                    </div>
                  </td>
                  <td data-label=""><strong>Total</strong></td>
                  <td className="num" data-label="Valor">{holdingValue(inv.totalValue,inv.count,inv.withoutValue)}</td>
                  <td className="num" data-label="Posiciones">{inv.count}</td>
                  <td data-label=""></td>
                  <td data-label=""></td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="positions" label="Posiciones" minSpan={6}>
      <h2 id="posiciones">Posiciones</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next) return;
          save(() => api.createInvestment({
            name: next,
            assetClass,
            currentValue: currentValue === "" ? null : currentValue,
            costBasis: costBasis === "" ? null : costBasis,
            investmentAccountId: investmentAccountId === "" ? null : investmentAccountId,
          })).then(() => {
            setName("");
            setCurrentValue("");
            setCostBasis("");
          }).catch(() => {});
        }}
      >
        <input className="edit grow" aria-label="Nombre de la inversión" placeholder="Nombre (ej. VOO)" value={name} onChange={(event) => setName(event.target.value)} />
        <select className="edit" aria-label="Clase de activo" value={assetClass} onChange={(event) => setAssetClass(event.target.value)}>
          {CLASSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select
          className="edit"
          aria-label="Cuenta de inversión"
          value={investmentAccountId}
          onChange={(event) => setInvestmentAccountId(event.target.value)}
        >
          <option value="">Sin cuenta</option>
          {selectableAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
        <input className="edit" aria-label="Valor actual" placeholder="Valor actual" inputMode="decimal" value={currentValue} onChange={(event) => setCurrentValue(event.target.value)} />
        <input className="edit" aria-label="Costo base" placeholder="Costo base" inputMode="decimal" value={costBasis} onChange={(event) => setCostBasis(event.target.value)} />
        <button type="submit">Agregar</button>
      </form>

      {inv.rows.length === 0 ? (
        <p className="hint">Sin posiciones todavía. Agrega la primera con el formulario de arriba, con su valor de hoy.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Cuenta</th>
                <th>Clase</th>
                <th>Valor</th>
                <th>Costo</th>
                <th>G/P</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {inv.rows.map((row) => (
                <tr key={row.id}>
                  <td className="name" data-label="Nombre">
                    <Edit label={`Nombre de ${row.name}`} value={row.name} onSave={(value) => save(() => api.patchInvestment(row.id, { name: value }))} />
                  </td>
                  <td data-label="Cuenta">
                    <select
                      className="edit"
                      aria-label={`Cuenta de ${row.name}`}
                      value={row.investmentAccountId ?? ""}
                      onChange={({ target: { value } }) => save(() => api.patchInvestment(row.id, {
                        investmentAccountId: value === "" ? null : value,
                      }))}
                    >
                      <option value="">Sin cuenta</option>
                      {row.investmentAccountId!=null&&!selectableAccounts.some(account=>account.id===row.investmentAccountId)?<option value={row.investmentAccountId} disabled>Cuenta no disponible</option>:null}
                      {selectableAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                    </select>
                  </td>
                  <td data-label="Clase">
                    <select
                      className="edit"
                      aria-label={`Clase de ${row.name}`}
                      value={row.assetClass}
                      onChange={({ target: { value } }) => save(() => api.patchInvestment(row.id, { assetClass: value }))}
                    >
                      {CLASSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </td>
                  <td data-label="Valor">
                    <Edit kind="number" label={`Valor de ${row.name}`} value={row.currentValue} onSave={(value) => save(() => api.patchInvestment(row.id, { currentValue: value }))} />
                  </td>
                  <td data-label="Costo">
                    <Edit kind="number" label={`Costo de ${row.name}`} value={row.costBasis} onSave={(value) => save(() => api.patchInvestment(row.id, { costBasis: value }))} />
                  </td>
                  <td className={`num ${row.gain != null && row.gain >= 0 ? "ok-text" : row.gain != null ? "warn-text" : ""}`} data-label="G/P">
                    {row.gain == null ? "Por confirmar" : money(row.gain)}
                  </td>
                  <td data-label="Notas">
                    <Edit label={`Notas de ${row.name}`} value={row.notes} placeholder="Notas" onSave={(value) => save(() => api.patchInvestment(row.id, { notes: value }))} />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar ${row.name}?`)) save(() => api.deleteInvestment(row.id));
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
              <tr className="table-total">
                <td data-label=""><strong>Total</strong></td>
                <td data-label="">{unassigned.count ? <span className="muted">{unassigned.count} sin cuenta</span> : null}</td>
                <td data-label=""></td>
                <td className="num" data-label="Valor">{money(inv.totalValue)}</td>
                <td className="num" data-label="Costo">{inv.totalCost == null ? "—" : money(inv.totalCost)}{inv.withoutCost > 0 ? <div className="muted">{cuenta(inv.withoutCost, "costo", "costos")} por confirmar</div> : null}</td>
                <td className={`num ${inv.totalGain != null && inv.totalGain >= 0 ? "ok-text" : inv.totalGain != null ? "warn-text" : ""}`} data-label="G/P">
                  {inv.totalGain == null ? "—" : money(inv.totalGain)}
                  {inv.withoutGain > 0 ? <div className="muted">{cuenta(inv.withoutGain, "posición", "posiciones")} por confirmar</div> : null}
                </td>
                <td data-label=""></td>
                <td data-label=""></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="goals" label="Metas" minSpan={6}>
      <h2 id="metas">Metas</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = goalName.trim();
          if (!next || goalTarget === "") return;
          setGoalCreada("");
          goalLock.run(() => save(() => api.createInvestmentGoal({
            name: next,
            targetAmount: goalTarget,
            targetDate: goalDate || null,
            investmentAccountId: goalAccountId === "" ? null : goalAccountId,
          })).then(() => {
            setGoalCreada(`Meta agregada: ${next}`);
            setGoalName("");
            setGoalTarget("");
            setGoalDate("");
            setGoalAccountId("");
          }).catch(() => { /* save() enseña el error; se queda lo escrito. */ }));
        }}
      >
        <input
          className="edit grow"
          disabled={goalLock.busy}
          aria-label="Nombre de la meta"
          placeholder="Meta (ej. Emergency ETF)"
          value={goalName}
          onChange={(event) => setGoalName(event.target.value)}
        />
        <input
          className="edit"
          disabled={goalLock.busy}
          aria-label="Monto meta"
          placeholder="Monto meta"
          inputMode="decimal"
          value={goalTarget}
          onChange={(event) => setGoalTarget(event.target.value)}
          required
        />
        <input
          className="edit"
          type="date"
          disabled={goalLock.busy}
          aria-label="Fecha meta (opcional)"
          value={goalDate}
          onChange={(event) => setGoalDate(event.target.value)}
        />
        <select
          className="edit"
          disabled={goalLock.busy}
          aria-label="Cuenta de la meta"
          value={goalAccountId}
          onChange={(event) => setGoalAccountId(event.target.value)}
        >
          <option value="">Todo el portafolio</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
        <BotonAccion type="submit" ocupado={goalLock.busy}>Agregar meta</BotonAccion>
      </form>
      {goalCreada ? <p className="hint ok-text" role="status">{goalCreada}</p> : null}

      {goals.length === 0 ? (
        <p className="hint">Sin metas todavía. Crea la primera con el formulario de arriba: nombre, objetivo y fecha.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Meta</th>
                <th>Alcance</th>
                <th>Actual</th>
                <th>Objetivo</th>
                <th>Progreso</th>
                <th>Falta</th>
                <th>Fecha</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {goals.map((goal) => (
                <tr key={goal.id} id={`goal-${goal.id}`}>
                  <td className="name" data-label="Meta">
                    <Edit
                      label={`Nombre de ${goal.name}`}
                      value={goal.name}
                      onSave={(value) => save(() => api.patchInvestmentGoal(goal.id, { name: value }))}
                    />
                    {goal.paused===true?<small className="muted">Pausada</small>:null}
                    {Object.hasOwn(goal,"paused")&&typeof goal.paused!=="boolean"?<small className="muted">Pausa por confirmar</small>:null}
                    <a className="s-goal-link-marker" href={`#/metas/resumen#goal-summary-${goal.id}`} aria-label={`Ver avance y aportes de ${goal.name}`}>Avance y aportes →</a>
                  </td>
                  <td data-label="Alcance">
                    <select
                      className="edit"
                      aria-label={`Alcance de ${goal.name}`}
                      value={goal.investmentAccountId ?? ""}
                      onChange={({ target: { value } }) => save(() => api.patchInvestmentGoal(goal.id, {
                        investmentAccountId: value === "" ? null : value,
                      }))}
                    >
                      <option value="">Todo el portafolio</option>
                      {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                    </select>
                  </td>
                  <td className="num calc" data-label="Actual">{money(goal.scopeValue)}</td>
                  <td data-label="Objetivo">
                    <Edit
                      kind="number"
                      label={`Objetivo de ${goal.name}`}
                      value={goal.targetAmount}
                      onSave={(value) => save(() => api.patchInvestmentGoal(goal.id, { targetAmount: value }))}
                    />
                  </td>
                  <td data-label="Progreso">
                    <div className="goal-progress" aria-label={`Progreso ${formatPct(goal.progressPct)}`}>
                      <div className="goal-progress-track">
                        <span
                          className="goal-progress-bar"
                          style={{ width: `${Math.min(100, Math.max(0, (goal.progressPct || 0) * 100))}%` }}
                        />
                      </div>
                      <span>{formatPct(goal.progressPct)}</span>
                    </div>
                  </td>
                  <td className={`num ${goal.remaining != null && goal.remaining <= 0 ? "ok-text" : ""}`} data-label="Falta">
                    {goal.remaining == null ? "—" : goal.remaining <= 0 ? "¡Listo!" : money(goal.remaining)}
                  </td>
                  <td data-label="Fecha">
                    <DateEdit
                      required={false}
                      label={`Fecha de ${goal.name}`}
                      value={goal.targetDate || ""}
                      onSave={(value) => save(() => api.patchInvestmentGoal(goal.id, {
                        targetDate: value || null,
                      }))}
                    />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar meta ${goal.name}? Se quitará su historial de aportes y se desvincularán sus previstos. No se borran movimientos ni saldos.`)) {
                          save(() => api.deleteInvestmentGoal(goal.id));
                        }
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
