import {WorkflowBar,useMaster} from "../master/Master.jsx";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useMemo, useRef, useState } from "react";
import {useSubmitLock} from "../useSubmitLock.js";
import {useDraftGuard} from "../draftGuard.js";
import { api } from "../api";
import { money, cuenta, fecha } from "../format";
import { accountActivity, accountTotals, parseAmount, transferIssue, transfersTotal } from "../cuentasStats";
import { accountWidgets } from "../accountWidgets.js";
import { CashWidget, DistributionWidget, ActivityWidget, QualityWidget } from "./AccountWidgets.jsx";
import AccountActivityDetails from "./AccountActivityDetails.jsx";
import AccountWidgetControls from "./AccountWidgetControls.jsx";
import { useAccountWidgetPrefs } from "../accountWidgetPrefs.js";
import { Edit } from "../ui";
import EmptyState from "../EmptyState";
import "./patrimonio.css";

const KINDS = [
  ["efectivo", "Efectivo"],
  ["banco", "Banco"],
  ["tarjeta", "Tarjeta"],
  ["otro", "Otro"],
];

export default function Cuentas({ state, save }) {
  const {powerhouse}=useMaster();
  const widgetPrefs=useAccountWidgetPrefs(powerhouse?"patrimonial":"actual");
  const accounts = state.accounts?.rows || [];
  const transfers = state.transfers || [];
  const months = [...state.months.plan, ...state.months.history];
  const defaultMonthId = state.activeMonth?.id || months[0]?.id || "";
  const [name, setName] = useState("");
  const [kind, setKind] = useState("banco");
  const [opening, setOpening] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(state.today || "");
  const [monthId, setMonthId] = useState(String(defaultMonthId));
  const [notes, setNotes] = useState("");
  const createLock=useSubmitLock(),transferLock=useSubmitLock();
  useDraftGuard(Boolean(name.trim()||String(opening).trim()||String(amount).trim()||notes.trim()||createLock.busy||transferLock.busy));

  const kindCounts = KINDS.map(([value, label]) => ({
    value,
    label,
    count: accounts.filter((account) => (account.kind || "otro") === value).length,
  })).filter((row) => row.count > 0);
  const without = state.accounts?.withoutAccount ?? 0;
  const activity = useMemo(()=>accountActivity(state),[state]);
  const totals = accountTotals(accounts);
  const widgets = useMemo(()=>accountWidgets(state),[state]);
  const incompleteOpening = accounts.some(account=>account.kind!=="tarjeta" && (account.openingBalance == null || account.openingBalance===""));
  const incompleteDistribution = widgets.distribution.some(row=>row.provisional);
  const mainRef = useRef(null);
  const jumpTo = id=>{
    const panel=mainRef.current?.querySelector(`[data-panel="${id}"]`);
    panel?.focus({preventScroll:true});
    panel?.scrollIntoView({block:"start",behavior:"instant"});
  };
  const issue = transferIssue({ fromId, toId, amount, accountCount: accounts.length });
  const showIssue = accounts.length < 2 || fromId || toId || amount;
  const openingValue = parseAmount(opening);
  const openingBad = Number.isNaN(openingValue);
  const nameTaken = name.trim() && accounts.some((account) => account.name.trim().toLowerCase() === name.trim().toLowerCase());
  const monthLabel = Object.fromEntries(months.map((month) => [month.id, month.label]));
  const transferRows = useMemo(()=>[...transfers].sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))),[transfers]);
  const change = totals.liquid - totals.liquidOpening;

  return (
    <main ref={mainRef} className="tower cuentas-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Patrimonio</p>
          <h1>Cuentas</h1>
        </div>
        <p className="sub tower-brief">Banco, efectivo y tarjetas: saldos registrados y calidad de tus cuentas</p>
      </header>
      <WorkflowBar />
      <nav className="aw-quick-links" aria-label="Acciones rápidas de Cuentas">
        <button type="button" className="ghost" onClick={()=>jumpTo("accounts")}>Ir a nueva cuenta</button>
        <button type="button" className="ghost" onClick={()=>jumpTo("transfer")}>Ir a transferencia</button>
        {widgetPrefs.visibleCount>0?<button type="button" className="ghost" onClick={()=>jumpTo(["cash-today","distribution","activity-week","account-quality","account-activity-details"].find(widgetPrefs.enabled))}>Ver widgets</button>:null}
        <AccountWidgetControls prefs={widgetPrefs} />
      </nav>

      <PanelWorkspace page="cuentas" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Totales de cuentas" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Totales de cuentas">
        <article className={`ops-cell${!incompleteDistribution && accounts.some(account=>account.kind!=="tarjeta")?" aw-balance-complete":""}`}>
          <div className="ops-label">Saldo sin tarjetas</div>
          <div className="ops-value">{accounts.some(account=>account.kind!=="tarjeta")?money(state.accounts?.totalLiquid ?? 0):"—"}</div>
          <div className="ops-meta">
            Registrado · {cuenta(accounts.length - totals.cardCount, "cuenta", "cuentas")}
            {incompleteDistribution ? " · provisional" : accounts.length ? ` · ${change >= 0 ? "+" : "−"}${money(Math.abs(change))} desde inicial` : ""}
          </div>
        </article>
        {totals.cardCount ? (
          <article className={`ops-cell ${totals.cards > 0 ? "ops-warn" : ""}`}>
            <div className="ops-label">En tarjetas</div>
            <div className="ops-value">{money(totals.cards)}</div>
            <div className="ops-meta">{accounts.some(account=>account.kind==="tarjeta"&&(account.openingBalance==null||account.openingBalance===""))?"Saldo por confirmar · no suma al efectivo":totals.cards > 0 ? "Deuda · excluida del efectivo" : "Sin deuda registrada"}</div>
          </article>
        ) : null}
        <article className={`ops-cell ${without ? "ops-warn" : ""}`}>
          <div className="ops-label">Movimientos sin cuenta</div>
          <div className="ops-value">{without}</div>
          <div className="ops-meta">
            {without ? <>Sin efecto en saldos · <a href="#/detalle#sin-cuenta">Asignar</a></> : "Ninguno registrado"}
          </div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Transferencias</div>
          <div className="ops-value">{transfers.length}</div>
          <div className="ops-meta">Entre cuentas · no son gastos</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Tipos de cuenta</div>
          <div className="ops-value">{kindCounts.length}</div>
          <div className="ops-meta">{kindCounts.map((row) => row.label).join(" · ") || "Aún no agregas cuentas"}</div>
        </article>
      </section>

      <details className="aw-account-status">
        <summary><span>Estado por tipo de cuenta</span><span aria-hidden="true">›</span></summary>
        <div className="traffic-board" aria-label="Estado de cuentas">
        {kindCounts.map((row) => (
          <span className="traffic-chip" key={row.value}>{row.label} {row.count}</span>
        ))}
        {without ? (
          <a className="traffic-chip traffic-warn" href="#/detalle#sin-cuenta">{cuenta(without, "movimiento", "movimientos")} sin cuenta · asignar</a>
        ) : (
          <span className="traffic-chip">Sin movimientos sin cuenta registrados</span>
        )}
      </div></details>
        </WorkspacePanel>
        <WorkspacePanel id="cash-today" enabled={widgetPrefs.enabled("cash-today")} label="Efectivo y banco hoy" span={6} minSpan={4}>
          <CashWidget cash={widgets.cash} distribution={widgets.distribution} />
        </WorkspacePanel>
        <WorkspacePanel id="distribution" enabled={widgetPrefs.enabled("distribution")} label="Distribución por tipo" span={6} minSpan={4}>
          <DistributionWidget distribution={widgets.distribution} cards={widgets.cards} />
        </WorkspacePanel>
        <WorkspacePanel id="activity-week" enabled={widgetPrefs.enabled("activity-week")} label="Actividad de 7 días" span={6} minSpan={4}>
          <ActivityWidget activity={widgets.activity} />
        </WorkspacePanel>
        <WorkspacePanel id="account-quality" enabled={widgetPrefs.enabled("account-quality")} label="Salud de los registros" span={6} minSpan={4}>
          <QualityWidget alerts={widgets.alerts} count={accounts.length} />
        </WorkspacePanel>
        <WorkspacePanel id="account-activity-details" label="Detalle de actividad por cuenta" enabled={widgetPrefs.enabled("account-activity-details")} span={12} minSpan={6}>
          <AccountActivityDetails state={state} accounts={accounts}/>
        </WorkspacePanel>
        <WorkspacePanel id="accounts" label="Cuentas" minSpan={6}>
      <h2 id="nueva-cuenta">Cuentas</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next || nameTaken || openingBad) return;
          createLock.run(async()=>{try{await save(()=>api.createAccount({name:next,kind,openingBalance:openingValue==null?null:openingValue}));setName("");setOpening("");}catch{/* Keep draft; App displays error. */}});
        }}
      >
        <input className="edit grow" disabled={createLock.busy} aria-label="Nombre de la cuenta" placeholder="Nueva cuenta" value={name} onChange={(event) => setName(event.target.value)} />
        <select className="edit" disabled={createLock.busy} aria-label="Tipo de cuenta" value={kind} onChange={(event) => setKind(event.target.value)}>
          {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input
          className="edit"
          disabled={createLock.busy} aria-label="Saldo inicial"
          aria-invalid={openingBad ? "true" : undefined}
          placeholder={kind === "tarjeta" ? "Lo que debes hoy" : "Saldo inicial"}
          inputMode="decimal"
          value={opening}
          onChange={(event) => setOpening(event.target.value)}
        />
        <button type="submit" disabled={createLock.busy||!name.trim() || Boolean(nameTaken) || openingBad}>Agregar cuenta</button>
      </form>
      {nameTaken ? <p className="hint cta-warn" role="status">Ya tienes una cuenta con ese nombre.</p> : null}
      {openingBad ? <p className="hint cta-warn" role="status">El saldo inicial tiene que ser un número, por ejemplo 250 o 1,250.50.</p> : null}
      {kind === "tarjeta" && !nameTaken && !openingBad ? <p className="hint">En una tarjeta, el saldo es lo que debes. No suma a tu dinero disponible.</p> : null}

      {accounts.length === 0 ? (
        <EmptyState
          title="Sin cuentas"
          body="Agrega tu banco o tu efectivo arriba con lo que tienen hoy. Desde ahí, cada movimiento con cuenta mueve su saldo."
          actionHref="#/balance"
          actionLabel="Ver Balance"
          secondaryHref="#/equity"
          secondaryLabel="Ir a Capital"
        />
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Cuenta</th>
                <th>Tipo</th>
                <th>Inicial</th>
                <th>Actual</th>
                <th>Cambio</th>
                <th>Uso</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.id} id={`cuenta-${account.id}`}>
                  <td className="name" data-label="Cuenta">
                    <Edit label={`Nombre de ${account.name}`} value={account.name} onSave={(value) => save(() => api.patchAccount(account.id, { name: value }))} />
                  </td>
                  <td data-label="Tipo">
                    <select
                      className="edit"
                      aria-label={`Tipo de ${account.name}`}
                      value={account.kind}
                      onChange={({ target: { value } }) => save(() => api.patchAccount(account.id, { kind: value }))}
                    >
                      {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </td>
                  <td data-label="Inicial">
                    <Edit
                      kind="number"
                      label={`Saldo inicial de ${account.name}`}
                      value={account.openingBalance}
                      onSave={(value) => save(() => api.patchAccount(account.id, { openingBalance: value }))}
                    />
                  </td>
                  <td className="num calc" data-label={account.kind === "tarjeta" ? "Debes" : "Actual"}>
                    {money(account.balance)}
                    {account.kind === "tarjeta" ? <span className="cta-note">Lo que debes</span> : null}{account.openingBalance == null || account.openingBalance==="" ? <span className="cta-note">Saldo inicial por confirmar</span> : null}
                  </td>
                  {(() => {
                    if(account.openingBalance==null||account.openingBalance==="")return <td className="muted" data-label="Cambio">Sin confirmar</td>;
                    const diff = (Number(account.balance) || 0) - (Number(account.openingBalance) || 0);
                    const good = account.kind === "tarjeta" ? diff <= 0 : diff >= 0;
                    return (
                      <td className={`num ${diff === 0 ? "muted" : good ? "cta-pos" : "cta-neg"}`} data-label="Cambio">
                        {diff === 0 ? "Sin cambio" : `${diff > 0 ? "+" : "−"}${money(Math.abs(diff))}`}
                      </td>
                    );
                  })()}
                  {(() => {
                    const use = activity(account.id);
                    return (
                      <td className="muted" data-label="Uso">
                        {use.txns || use.transfers
                          ? `${cuenta(use.txns, "movimiento", "movimientos")}${use.transfers ? ` · ${cuenta(use.transfers, "transferencia", "transferencias")}` : ""}${use.lastDate ? ` · último ${fecha(use.lastDate)}` : ""}`
                          : "Sin movimientos"}
                      </td>
                    );
                  })()}
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      aria-label={`Quitar ${account.name}`}
                      onClick={() => {
                        const use = activity(account.id);
                        if (use.txns || use.transfers) {
                          window.alert(`No puedo quitar ${account.name}: tiene ${cuenta(use.txns + use.transfers, "movimiento", "movimientos")}. Primero cámbialos a otra cuenta en Detalle.`);
                          return;
                        }
                        if (window.confirm(`¿Quitar ${account.name}? No tiene movimientos, así que ningún saldo cambia.`)) save(() => api.deleteAccount(account.id));
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
              <tr className="table-total">
                <td data-label="Total">Saldo sin tarjetas</td>
                <td data-label="">{totals.cardCount ? "Sin tarjetas" : ""}</td>
                <td className="num" data-label="Inicial">{incompleteOpening?"Por confirmar":money(totals.liquidOpening)}</td>
                <td className="num" data-label="Actual">{money(totals.liquid)}</td>
                <td className={`num ${incompleteDistribution || change === 0 ? "muted" : change > 0 ? "cta-pos" : "cta-neg"}`} data-label="Cambio">
                  {incompleteDistribution?"Sin confirmar":change === 0 ? "Sin cambio" : `${change > 0 ? "+" : "−"}${money(Math.abs(change))}`}
                </td>
                <td data-label="">{totals.cardCount ? `Tarjetas: ${money(totals.cards)}` : ""}</td>
                <td data-label=""></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="transfer" label="Nueva transferencia" minSpan={6}>
      <h2 id="transferencia">Transferencia</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (issue || !monthId) return;
          transferLock.run(async()=>{try{await save(() => api.createTransfer({
            fromAccountId: Number(fromId),
            toAccountId: Number(toId),
            amount: parseAmount(amount),
            date: date || null,
            monthId: Number(monthId),
            week: 1,
            notes: notes || null,
          }));setAmount("");setNotes("");}catch{/* Keep draft; App displays error. */}});
        }}
      >
        <select className="edit" disabled={transferLock.busy} aria-label="Cuenta origen" value={fromId} onChange={(event) => setFromId(event.target.value)} required>
          <option value="">Desde…</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {money(account.balance)}</option>)}
        </select>
        <button
          className="ghost cta-swap"
          type="button"
          aria-label="Invertir origen y destino"
          title="Invertir origen y destino"
          disabled={transferLock.busy||(!fromId && !toId)}
          onClick={() => { setFromId(toId); setToId(fromId); }}
        >⇄</button>
        <select className="edit" disabled={transferLock.busy} aria-label="Cuenta destino" value={toId} onChange={(event) => setToId(event.target.value)} required>
          <option value="">Hacia…</option>
          {accounts.filter((account) => String(account.id) !== String(fromId)).map((account) => <option key={account.id} value={account.id}>{account.name} · {money(account.balance)}</option>)}
        </select>
        <input className="edit" disabled={transferLock.busy} aria-label="Monto a transferir" placeholder="Monto" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        <input className="edit" type="date" disabled={transferLock.busy} aria-label="Fecha de transferencia" value={date} onChange={(event) => setDate(event.target.value)} />
        <select className="edit" disabled={transferLock.busy} aria-label="Mes de la transferencia" value={monthId} onChange={(event) => setMonthId(event.target.value)}>
          {months.map((month) => <option key={month.id} value={month.id}>{month.label}</option>)}
        </select>
        <input className="edit grow" disabled={transferLock.busy} aria-label="Notas de transferencia" placeholder="Notas" value={notes} onChange={(event) => setNotes(event.target.value)} />
        <button type="submit" disabled={transferLock.busy||Boolean(issue)}>Transferir</button>
      </form>
      {showIssue && issue ? (
        <p className="hint cta-warn" role="status">
          {issue}
          {accounts.length < 2 ? <> <a href="#/cuentas#nueva-cuenta">Agregar cuenta</a></> : null}
        </p>
      ) : (
        <p className="hint">Una transferencia mueve dinero entre tus cuentas. No cuenta como gasto ni como ingreso.</p>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="history" label="Transferencias" minSpan={6}>
      <h2>Transferencias</h2>
      {transfers.length === 0 ? (
        <p className="hint">No hay transferencias todavía. Úsalas cuando pases dinero del banco al efectivo o pagues la tarjeta desde el banco.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Mes</th>
                <th>Desde</th>
                <th>Hacia</th>
                <th>Monto</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {transferRows.map((transfer) => (
                <tr key={transfer.groupId}>
                  <td data-label="Fecha">{fecha(transfer.date)}</td>
                  <td className="muted" data-label="Mes">{monthLabel[transfer.monthId] || "—"}</td>
                  <td data-label="Desde">{transfer.fromName}</td>
                  <td data-label="Hacia">{transfer.toName}</td>
                  <td className="num" data-label="Monto">{money(transfer.amount)}</td>
                  <td className="muted" data-label="Notas">{transfer.notes || ""}</td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Quitar la transferencia de ${money(transfer.amount)} de ${transfer.fromName} a ${transfer.toName}? Se borran los dos lados y los saldos vuelven a como estaban.`)) {
                          save(() => api.deleteTransfer(transfer.groupId));
                        }
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
              {transferRows.length > 1 ? (
                <tr className="table-total">
                  <td data-label="Total">Total</td>
                  <td data-label="">{cuenta(transferRows.length, "transferencia", "transferencias")}</td>
                  <td data-label=""></td>
                  <td data-label=""></td>
                  <td className="num" data-label="Monto">{money(transfersTotal(transferRows))}</td>
                  <td data-label=""></td>
                  <td data-label=""></td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
