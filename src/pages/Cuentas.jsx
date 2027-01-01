import { accountKindChangeEvidence } from "../../server/accountKindChange.js";
import { isTransfer } from "../../server/ledgerRules.js";
import { CardDetailRows, LedgerCardDetail, moneyRecorded } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useId, useMemo, useRef, useState } from "react";
import {useSubmitLock} from "../useSubmitLock.js";
import {useDraftGuard} from "../draftGuard.js";
import { api } from "../api";
import { money, cuenta, fecha, mesLegible } from "../format";
import { accountActivity, accountTotals, balanceHoy, accountAmount, parseAmount, transferProblem, transferMonthForDate, transfersTotal, selectedTransferAccount } from "../cuentasStats";
import { accountWidgets } from "../accountWidgets.js";
import { transferEvidenceLookups } from "../transferEvidence.js";
import { CashWidget, DistributionWidget, ActivityWidget, QualityWidget } from "./AccountWidgets.jsx";
import AccountActivityDetails from "./AccountActivityDetails.jsx";
import AccountWidgetControls from "./AccountWidgetControls.jsx";
import { useAccountWidgetPrefs } from "../accountWidgetPrefs.js";
import { Edit } from "../ui";
import CifraTraza from "../CifraTraza.jsx";
import { trazaCuenta, trazaLiquido, calidadSaldos } from "../trazaCuentas.js";
import { accountNameTaken } from "../../server/fieldParsers.js";
import { leerTopes, topesLinkedToAccount } from "../../server/topesSettings.js";
import EmptyState from "../EmptyState";
import EstructuraCuentas from "./EstructuraCuentas.jsx";
import { moverCuentaDeBanco, SIN_BANCO } from "./estructuraCuentas.js";
import { normalizeBankDirectory, bankDirectorySignature } from "../../server/bankDirectory.js";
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
  const accounts = useMemo(() => state.accounts?.rows || [], [state.accounts?.rows]);
  const transfers = state.transfers || [];
  const months = [...state.months.plan, ...state.months.history];
  const defaultMonthId = state.activeMonth?.id || months[0]?.id || "";
  const initialMonthId = transferMonthForDate(months,state.today,defaultMonthId)?.id || defaultMonthId;
  const [name, setName] = useState("");
  const [kind, setKind] = useState("banco");
  const [opening, setOpening] = useState("");
  const [bankId, setBankId] = useState(SIN_BANCO);
  const [bankProblem, setBankProblem] = useState("");
  const nameInput = useRef(null);
  const institutions = state.settings?.bankDirectory?.institutions || [];
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(state.today || "");
  const [monthId, setMonthId] = useState(String(initialMonthId));
  const transferIssueId = useId(), transferBalanceId = useId(), openingIssueId = useId(), nameIssueId = useId();
  const [notes, setNotes] = useState("");
  const createLock=useSubmitLock(),transferLock=useSubmitLock();
  useDraftGuard(Boolean(name.trim()||String(opening).trim()||String(amount).trim()||notes.trim()||createLock.busy||transferLock.busy));

  const kindCounts = KINDS.map(([value, label]) => ({
    value,
    label,
    count: accounts.filter((account) => (account.kind || "otro") === value).length,
  })).filter((row) => row.count > 0);
  const without = state.accounts?.withoutAccount ?? 0;
  const futureCount = state.accounts?.futureCount || 0;
  const activity = useMemo(()=>accountActivity(state),[state]);
  const totals = accountTotals(accounts);
  const widgets = useMemo(()=>accountWidgets(state),[state]);
  const incompleteOpening = accounts.some(account=>account.kind!=="tarjeta" && (account.openingBalance == null || account.openingBalance===""));
  const saldoCalidad = useMemo(()=>calidadSaldos(state),[state]);
  const accountIdentity=useMemo(()=>{
    const lookup=transferEvidenceLookups(accounts,[]),raw=new Map(),anchors=new Map();
    for(const account of accounts){
      raw.set(account.id,(raw.get(account.id)||0)+1);
      const id=String(account.id);anchors.set(id,(anchors.get(id)||0)+1);
    }
    return {ambiguous:account=>lookup.accountFor({accountId:account.id})!==account,
      traceable:account=>account.id!=null&&raw.get(account.id)===1,
      anchor:account=>account.id!=null&&anchors.get(String(account.id))===1};
  },[accounts]);
  const sinTarjetasProvisional = accounts.some(a=>a.kind!=="tarjeta" && saldoCalidad.get(a.id)?.length);
  const tarjetasProvisional = accounts.some(a=>a.kind==="tarjeta" && saldoCalidad.get(a.id)?.length);
  const incompleteDistribution = sinTarjetasProvisional || widgets.distribution.some(row=>row.provisional);
  const mainRef = useRef(null);
  const jumpTo = id=>{
    const panel=mainRef.current?.querySelector(`[data-panel="${id}"]`);
    panel?.focus({preventScroll:true});
    panel?.scrollIntoView({block:"start",behavior:"instant"});
  };
  const problem = transferProblem({fromId,toId,amount,accountCount:accounts.length,accounts,months,monthId,date});
  const issue = problem?.message || "";
  const showIssue = accounts.length < 2 || fromId || toId || amount;
  const fieldIssue = field => Boolean(showIssue && problem?.field===field);
  const fieldDescription = field => fieldIssue(field) ? transferIssueId : undefined;
  const selectedTransferAccounts = [["Origen",fromId],["Destino",toId]].map(([label,id])=>({label,account:selectedTransferAccount(accounts,id)})).filter(row=>row.account);
  const accountDescription = field => [fieldDescription(field),selectedTransferAccounts.length?transferBalanceId:null].filter(Boolean).join(" ")||undefined;

  const openingParsed = accountAmount(opening);
  const openingValue = openingParsed.value;
  const openingBad = Boolean(openingParsed.error);
  const nameTaken = accountNameTaken(accounts, name);
  const plansByAccount = useMemo(() => {
    const grouped = new Map();
    for (const plan of state.plans?.rows || []) {
      if (plan.accountId == null) continue;
      const id = String(plan.accountId);
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id).push(plan);
    }
    return grouped;
  }, [state.plans?.rows]);
  const planHref = plan => (plan.dueDate || plan.paid || plan.section === "ingreso" ? "#/metas#plan-" : "#/metas/ideas#plan-") + plan.id;
  const monthLabel = Object.fromEntries(months.map((month) => [month.id, month.label]));
  const transferRows = transfers;
  const hasConfirmedTransfer=transferRows.some(t=>t.complete);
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
      <div className="aw-action-area">
      <nav className="aw-quick-links" aria-label="Acciones rápidas de Cuentas">
        <button type="button" className="ghost" onClick={()=>jumpTo("accounts")}>Ir a nueva cuenta</button>
        <button type="button" className="ghost" onClick={()=>jumpTo("transfer")}>Ir a transferencia</button>
        <a className="button ghost aw-bank-link" href="#/mapa-bancario">Mapa bancario →</a>
        {widgetPrefs.visibleCount>0?<button type="button" className="ghost" onClick={()=>jumpTo(["cash-today","distribution","activity-week","account-quality","account-activity-details"].find(widgetPrefs.enabled))}>Ver widgets</button>:null}
      </nav>
      <AccountWidgetControls prefs={widgetPrefs} />
      </div>

      <PanelWorkspace page="cuentas" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Totales de cuentas" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Totales de cuentas">
        <ExpandableCard as="article" className={`ops-cell${!incompleteDistribution && accounts.some(account=>account.kind!=="tarjeta")?" aw-balance-complete":""}`} label="saldo sin tarjetas" summary={<>
          <div className="ops-label">Saldo sin tarjetas</div>
          <div className="ops-value">{accounts.some(account=>account.kind!=="tarjeta")?money(totals.liquid):"—"}</div>
          <div className="ops-meta">
            Hoy · {cuenta(accounts.length - totals.cardCount, "cuenta", "cuentas")}
            {incompleteDistribution ? " · registrado provisional" : accounts.length ? ` · ${change >= 0 ? "+" : "−"}${money(Math.abs(change))} desde inicial` : ""}
            {futureCount ? <span className="cta-note">Previsto {money(state.accounts?.totalLiquid)} con {cuenta(futureCount, "movimiento anotado", "movimientos anotados")} a futuro</span> : null}
          </div>
        </>} details={<CardDetailRows rows={accounts.filter(row=>row.kind!=="tarjeta").map(row=>[row.name,`${moneyRecorded(balanceHoy(row))}${saldoCalidad.get(row.id)?.length?" · registrado provisional":""}`])} note="Saldo de hoy, sin incluir tarjetas."/>}/>
        {totals.cardCount ? (
          <ExpandableCard as="article" className={`ops-cell ${totals.cards > 0 ? "ops-warn" : ""}`} label="saldo de tarjetas" summary={<>
            <div className="ops-label">En tarjetas</div>
            <div className="ops-value">{money(totals.cards)}</div>
            <div className="ops-meta">{tarjetasProvisional?"Saldo registrado provisional · no suma al efectivo":totals.cards > 0 ? "Deuda · excluida del efectivo" : "Sin deuda registrada"}</div>
          </>} details={<CardDetailRows rows={accounts.filter(row=>row.kind==="tarjeta").map(row=>[row.name,`${moneyRecorded(balanceHoy(row))}${saldoCalidad.get(row.id)?.length?" · registrado provisional":""}`])} note="Saldo de tarjetas, no suma al efectivo."/>}/>
        ) : null}
        <ExpandableCard as="article" className={`ops-cell ${without ? "ops-warn" : ""}`} label="movimientos sin cuenta" summary={<>
          <div className="ops-label">Movimientos sin cuenta</div>
          <div className="ops-value">{without}</div>
          <div className="ops-meta">
            {without ? <>Sin efecto en saldos · <a href="#/detalle#sin-cuenta">Asignar</a></> : "Ninguno registrado"}
          </div>
        </>} details={<LedgerCardDetail rows={(state.ledger||[]).flatMap(row=>row.transactions||[]).filter(txn=>!isTransfer(txn)&&txn.amount!=null&&txn.amount!==""&&!accounts.some(account=>account.id===txn.accountId))} all href="#/detalle#sin-cuenta" note="Registros sin cuenta asignada; revisa la fuente para confirmar su efecto."/>}/>
        <ExpandableCard as="article" className="ops-cell" label="transferencias" summary={<>
          <div className="ops-label">Transferencias</div>
          <div className="ops-value">{transfers.length}</div>
          <div className="ops-meta">Entre cuentas · no son gastos</div>
        </>} details={<CardDetailRows rows={transfers.map(row=>[`${row.fromName} → ${row.toName} · ${row.date||"Fecha por confirmar"}`,row.complete?moneyRecorded(row.amount):"Por confirmar"])} note="Listado de transferencias, no gastos."/>}/>
        <ExpandableCard as="article" className="ops-cell" label="tipos de cuenta" summary={<>
          <div className="ops-label">Tipos de cuenta</div>
          <div className="ops-value">{kindCounts.length}</div>
          <div className="ops-meta">{kindCounts.map((row) => row.label).join(" · ") || "Aún no agregas cuentas"}</div>
        </>} details={<CardDetailRows rows={kindCounts.map(row=>[row.label,row.count])} empty="Aún no se agregan cuentas."/>}/>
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
          <CashWidget cash={widgets.cash} distribution={widgets.distribution} accounts={accounts} />
        </WorkspacePanel>
        <WorkspacePanel id="distribution" enabled={widgetPrefs.enabled("distribution")} label="Distribución por tipo" span={6} minSpan={4}>
          <DistributionWidget distribution={widgets.distribution} cards={widgets.cards} />
        </WorkspacePanel>
        <WorkspacePanel id="activity-week" enabled={widgetPrefs.enabled("activity-week")} label="Actividad de 7 días" span={6} minSpan={4}>
          <ActivityWidget activity={widgets.activity} state={state} />
        </WorkspacePanel>
        <WorkspacePanel id="account-quality" enabled={widgetPrefs.enabled("account-quality")} label="Salud de los registros" span={6} minSpan={4}>
          <QualityWidget state={state} alerts={widgets.alerts} count={accounts.length} />
        </WorkspacePanel>
        <WorkspacePanel id="account-activity-details" label="Detalle de actividad por cuenta" enabled={widgetPrefs.enabled("account-activity-details")} span={12} minSpan={6}>
          <AccountActivityDetails state={state} accounts={accounts}/>
        </WorkspacePanel>
        <WorkspacePanel id="estructura" label="Estructura de cuentas" minSpan={6}>
          <EstructuraCuentas key={widgetPrefs.scope} scope={widgetPrefs.scope} state={state} save={save} onJump={(accountId) => {
            // Baja a la fila de la cuenta en la tabla y pone el cursor en su nombre, sin cambiar de página.
            const table = mainRef.current?.querySelector('[data-panel="accounts"]');
            if (!table) return "hidden";
            const row = table.querySelector(`#cuenta-${accountId}`);
            if (!row) return "unconfirmed";
            row.scrollIntoView({ block: "center", behavior: "instant" });
            row.querySelector("input, button, select")?.focus({ preventScroll: true });
            return "ok";
          }} onAdd={(nextKind) => {
            setKind(nextKind);
            jumpTo("accounts");
            requestAnimationFrame(() => nameInput.current?.focus({ preventScroll: true }));
          }} />
        </WorkspacePanel>
        <WorkspacePanel id="accounts" label="Cuentas" minSpan={6}>
      <h2 id="nueva-cuenta">Cuentas</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next || nameTaken || openingBad) return;
          createLock.run(async()=>{
            let created;
            try{created=await save(()=>api.createAccount({name:next,kind,openingBalance:openingValue==null?null:openingValue}));setName("");setOpening("");}catch{return;/* Keep draft; App displays error. */}
            if(bankId===SIN_BANCO)return;
            // La cuenta ya existe: solo falta ponerla en su banco, por el mismo camino del Mapa bancario.
            setBankProblem("");
            try{
              const rows=created?.accounts?.rows||[];
              const account=rows.find(row=>row.name===next);
              if(!account)throw new Error("La cuenta se creó, pero no la encontré para ponerla en su banco. Elige su banco en Estructura de cuentas.");
              const current=created?.settings?.bankDirectory??state.settings?.bankDirectory??null;
              const directory=normalizeBankDirectory(moverCuentaDeBanco(current,account.id,bankId),rows);
              await save(()=>api.saveBankDirectory({expected:bankDirectorySignature(current),directory}));
            }catch(error){setBankProblem(`${next} se creó sin banco. ${error?.message||""} Elige su banco en Estructura de cuentas.`.trim());}
          });
        }}
      >
        <input ref={nameInput} className="edit grow" disabled={createLock.busy} aria-label="Nombre de la cuenta" aria-invalid={Boolean(nameTaken)||undefined} aria-describedby={nameTaken?nameIssueId:undefined} placeholder="Nueva cuenta" value={name} onChange={(event) => setName(event.target.value)} />
        <select className="edit" disabled={createLock.busy} aria-label="Tipo de cuenta" value={kind} onChange={(event) => setKind(event.target.value)}>
          {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {institutions.length ? (
          <select className="edit" disabled={createLock.busy} aria-label="Banco de la cuenta nueva" value={bankId} onChange={(event) => setBankId(event.target.value)}>
            <option value={SIN_BANCO}>Sin banco</option>
            {institutions.map((inst) => <option key={inst.id} value={inst.id}>{inst.name}</option>)}
          </select>
        ) : null}
        <input
          className="edit"
          disabled={createLock.busy} aria-label="Saldo inicial"
          aria-invalid={openingBad ? "true" : undefined}
          aria-describedby={openingBad?openingIssueId:undefined}
          placeholder={kind === "tarjeta" ? "Lo que debes hoy" : "Saldo inicial"}
          inputMode="decimal"
          value={opening}
          onChange={(event) => setOpening(event.target.value)}
        />
        <button type="submit" disabled={createLock.busy||!name.trim() || Boolean(nameTaken) || openingBad}>Agregar cuenta</button>
      </form>
      {nameTaken ? <p id={nameIssueId} className="hint cta-warn" role="status">Ya tienes una cuenta con ese nombre.</p> : null}
      {openingBad ? <p id={openingIssueId} className="hint cta-warn" role="status">{openingParsed.error}</p> : null}
      {bankProblem ? <p className="hint cta-warn" role="alert">{bankProblem}</p> : null}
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
              {accounts.map((account,index) => {
                const identity=accountIdentity.ambiguous(account);
                const linkedPlans = identity?[]:plansByAccount.get(String(account.id)) || [];
                const linkedId = `cuenta-plan-vinculado-${account.id}`;
                const linkedTopes = identity?[]:topesLinkedToAccount(leerTopes(state.settings?.topes), account.id);
                const linkedTopesId = `cuenta-topes-vinculados-${account.id}`;
                const use = activity(account.id);
                const razonesSaldo = saldoCalidad.get(account.id) || [];
                return (
                <tr key={identity?`ambiguous-${index}`:account.id} id={accountIdentity.anchor(account)?`cuenta-${account.id}`:undefined} data-account-identity-uncertain={identity?"":undefined}>
                  <td className="name" data-label="Cuenta">
                    {identity ? <span>{account.name||"Cuenta sin nombre"}</span> : <Edit label={`Nombre de ${account.name}`} value={account.name} validate={value => !value.trim() ? "Ponle nombre a la cuenta." : accountNameTaken(accounts,value,account) ? "Ya tienes una cuenta con ese nombre." : ""} onSave={(value) => save(() => api.patchAccount(account.id, { name: value }))} />}
                  </td>
                  <td data-label="Tipo">
                    {identity?<span>{KINDS.find(([value])=>value===account.kind)?.[1]||String(account.kind||"—")}</span>:<select
                      className="edit"
                      aria-label={`Tipo de ${account.name}`}
                      value={account.kind}
                      onChange={async event => {
                        const select=event.currentTarget,value=select.value;
                        const evidence=accountKindChangeEvidence(account,value,state.debts?.rows||[]);
                        if(evidence){
                          const names=evidence.debtLinks.map(([,name])=>name||"un acreedor").join(", ");
                          const direction=value==="tarjeta"?"Su saldo y movimientos pasarán a interpretarse como tarjeta, no como efectivo.":"Su saldo y movimientos pasarán a interpretarse como dinero de cuenta, no como tarjeta.";
                          const linked=names?value==="tarjeta"?` Se conserva el vínculo con ${names}.`:` Quedará sin tarjeta la deuda de ${names}. La deuda no se borra.`:"";
                          if(!window.confirm(`Cambiar «${account.name}». ${direction}${linked} ¿Cambiar tipo?`)){select.value=account.kind;return;}
                        }
                        try{await save(() => api.patchAccount(account.id,{kind:value,...(evidence?{kindChangeConfirmation:evidence}:{})}));}
                        catch{select.value=account.kind;}
                      }}
                    >
                      {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>}
                  </td>
                  <td data-label="Inicial">
                    {identity?<span>{account.openingBalance==null||account.openingBalance===""?"—":money(account.openingBalance)}</span>:<Edit
                      kind="number"
                      label={`Saldo inicial de ${account.name}`}
                      value={account.openingBalance}
                      onSave={(value) => save(() => api.patchAccount(account.id, { openingBalance: value }))}
                    />}
                  </td>
                  <td className="num calc" data-label={account.kind === "tarjeta" ? "Debes" : "Actual"}>
                    {accountIdentity.traceable(account)?<CifraTraza traza={() => trazaCuenta(state, account.id)} nombre={`el saldo de ${account.name}`}>{money(balanceHoy(account))}</CifraTraza>:money(balanceHoy(account))}
                    {balanceHoy(account) !== account.balance ? <span className="cta-note">Previsto {money(account.balance)}</span> : null}
                    {account.kind === "tarjeta" ? <span className="cta-note">Lo que debes</span> : null}
                    {razonesSaldo.length ? <span className="cta-note cta-warn" data-saldo-provisional="" role="note">Saldo registrado provisional · {razonesSaldo.join(" · ")}</span> : null}
                  </td>
                  {(() => {
                    if(razonesSaldo.length)return <td className="muted" data-label="Cambio">Sin confirmar</td>;
                    const diff = (Number(balanceHoy(account)) || 0) - (Number(account.openingBalance) || 0);
                    const good = account.kind === "tarjeta" ? diff <= 0 : diff >= 0;
                    return (
                      <td className={`num ${diff === 0 ? "muted" : good ? "cta-pos" : "cta-neg"}`} data-label="Cambio">
                        {diff === 0 ? "Sin cambio" : `${diff > 0 ? "+" : "−"}${money(Math.abs(diff))}`}
                      </td>
                    );
                  })()}
                  <td className="muted" data-label="Uso">
                    {identity ? "Identidad por confirmar; edición bloqueada" : use.txns || use.transfers
                      ? `${cuenta(use.txns, "movimiento", "movimientos")}${use.transfers ? ` · ${cuenta(use.transfers, "transferencia", "transferencias")}` : ""}${use.lastDate ? ` · último ${fecha(use.lastDate)}` : ""}`
                      : linkedPlans.length || linkedTopes.length ? "Sin movimientos registrados" : "Sin movimientos"}
                    {linkedPlans.length ? <div id={linkedId} className="cta-note cta-warn">
                      {cuenta(linkedPlans.length, "plan vinculado", "planes vinculados")}. Cambia o quita {linkedPlans.length===1?"el plan":"los planes"} en Metas antes de quitar esta cuenta.
                      {" "}<a href={planHref(linkedPlans[0])}>{linkedPlans.length===1?"Ver plan en Metas →":"Revisar primer plan en Metas →"}</a>
                    </div> : null}
                    {linkedTopes.length ? <div id={linkedTopesId} className="cta-note cta-warn">
                      {cuenta(linkedTopes.length, "categoría vinculada", "categorías vinculadas")}. Desvincula la cuenta en Presupuesto, Editar límites, antes de quitarla.
                      {" "}<a href="#/plan/presupuesto#s-budget-title">Ver límites en modo diario →</a>
                    </div> : null}
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      aria-label={`Quitar ${account.name}`}
                      disabled={identity||linkedPlans.length>0||linkedTopes.length>0}
                      aria-describedby={[linkedPlans.length?linkedId:null,linkedTopes.length?linkedTopesId:null].filter(Boolean).join(" ")||undefined}
                      onClick={() => {
                        if (identity||linkedPlans.length||linkedTopes.length) return;
                        if (use.txns || use.transfers) {
                          window.alert(`No puedo quitar ${account.name}: tiene ${cuenta(use.txns + use.transfers, "movimiento", "movimientos")}. Primero cámbialos a otra cuenta en Detalle.`);
                          return;
                        }
                        const aliases = (state.settings?.bankDirectory?.cards || []).filter(card => card.accountId === account.id).length;
                        const grouped = (state.settings?.bankDirectory?.assignments || []).some(row => row.accountId === account.id);
                        const bankNote = aliases || grouped ? ` También se quitará su vínculo con el mapa bancario${aliases ? ` y ${aliases} ${aliases === 1 ? "alias de tarjeta" : "alias de tarjetas"}` : ""}.` : "";
                        const linkedDebt = (state.debts?.rows || []).find(debt => debt.accountId === account.id);
                        const debtNote = linkedDebt ? ` La deuda ${linkedDebt.name} de Pasivos se conserva, sin tarjeta.` : "";
                        if (window.confirm(`¿Quitar ${account.name}? No tiene movimientos, planes ni categorías vinculados; su saldo registrado se quitará del patrimonio.${bankNote}${debtNote}`)) save(() => api.deleteAccount(account.id));
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              );})}
              <tr className="table-total">
                <td data-label="Total">Saldo sin tarjetas</td>
                <td data-label="">{totals.cardCount ? "Sin tarjetas" : ""}</td>
                <td className="num" data-label="Inicial">{incompleteOpening?"Por confirmar":money(totals.liquidOpening)}</td>
                <td className="num" data-label="Actual"><CifraTraza traza={() => trazaLiquido(state)} nombre="el saldo sin tarjetas">{money(totals.liquid)}</CifraTraza>{sinTarjetasProvisional ? <span className="cta-note cta-warn" data-total-provisional="">Saldo registrado provisional</span> : null}</td>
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
        <select className="edit" disabled={transferLock.busy} aria-label="Cuenta origen" aria-invalid={fieldIssue("origin")||undefined} aria-describedby={accountDescription("origin")} value={fromId} onChange={(event) => {const next=event.target.value;setFromId(next);if(next===toId)setToId("");}} required>
          <option value="">Desde…</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {money(balanceHoy(account))}{saldoCalidad.get(account.id)?.length ? " · provisional" : ""}</option>)}
        </select>
        <button
          className="ghost cta-swap"
          type="button"
          aria-label="Invertir origen y destino"
          title="Invertir origen y destino"
          disabled={transferLock.busy||(!fromId && !toId)}
          onClick={() => { setFromId(toId); setToId(fromId); }}
        >⇄</button>
        <select className="edit" disabled={transferLock.busy} aria-label="Cuenta destino" aria-invalid={fieldIssue("destination")||undefined} aria-describedby={accountDescription("destination")} value={toId} onChange={(event) => setToId(event.target.value)} required>
          <option value="">Hacia…</option>
          {accounts.filter((account) => String(account.id) !== String(fromId)).map((account) => <option key={account.id} value={account.id}>{account.name} · {money(balanceHoy(account))}{saldoCalidad.get(account.id)?.length ? " · provisional" : ""}</option>)}
        </select>
        <input className="edit" disabled={transferLock.busy} aria-label="Monto a transferir" aria-invalid={fieldIssue("amount")||undefined} aria-describedby={fieldDescription("amount")} placeholder="Monto" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        <input className="edit" type="date" disabled={transferLock.busy} aria-label="Fecha de transferencia" aria-invalid={fieldIssue("date")||undefined} aria-describedby={fieldDescription("date")} value={date} onChange={(event) => {const next=event.target.value;setDate(next);const match=transferMonthForDate(months,next,monthId);if(match)setMonthId(String(match.id));}} />
        <select className="edit" disabled={transferLock.busy} aria-label="Mes de la transferencia" aria-invalid={fieldIssue("month")||undefined} aria-describedby={fieldDescription("month")} value={monthId} onChange={(event) => setMonthId(event.target.value)}>
          {months.map((month) => <option key={month.id} value={month.id}>{mesLegible(month.label)}</option>)}
        </select>
        <input className="edit grow" disabled={transferLock.busy} aria-label="Notas de transferencia" placeholder="Notas" value={notes} onChange={(event) => setNotes(event.target.value)} />
        <button type="submit" disabled={transferLock.busy||Boolean(issue)}>Transferir</button>
      </form>
      {showIssue && issue ? (
        <p id={transferIssueId} className="hint cta-warn" role="status">
          {issue}
          {accounts.length < 2 ? <> <a href="#/cuentas#nueva-cuenta">Agregar cuenta</a></> : null}
        </p>
      ) : (
        <p className="hint">Una transferencia mueve dinero entre tus cuentas. No cuenta como gasto ni como ingreso.</p>
      )}
      {selectedTransferAccounts.length ? <p id={transferBalanceId} className="hint" aria-label="Saldos registrados de las cuentas seleccionadas">
        {selectedTransferAccounts.map(({label,account},i)=><span key={label}>{i>0?" · ":""}{label}: {account.name} — {account.kind==="tarjeta"?"deuda registrada hoy":"saldo registrado hoy"} <strong>{money(balanceHoy(account),{digits:2})}</strong>{saldoCalidad.get(account.id)?.length?" (provisional)":""}{balanceHoy(account)!==account.balance?<> · Previsto {money(account.balance,{digits:2})}</>:null}</span>)}
      </p> : null}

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
                <tr key={transfer.key}>
                  <td data-label="Fecha">{fecha(transfer.date)}</td>
                  <td className="muted" data-label="Mes">{monthLabel[transfer.monthId] || "—"}</td>
                  <td data-label="Desde">{transfer.fromName}</td>
                  <td data-label="Hacia">{transfer.toName}</td>
                  <td className="num" data-label="Monto">{transfer.complete?money(transfer.amount):"Monto por confirmar"}</td>
                  <td className="muted" data-label="Notas">{transfer.notes || ""}</td>
                  <td data-label="">
                    {transfer.deletable?<button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(transfer.complete?`¿Quitar la transferencia de ${money(transfer.amount)} de ${transfer.fromName} a ${transfer.toName}? Se borran los dos lados y los saldos vuelven a como estaban.`:"¿Quitar los dos movimientos de esta transferencia? Sus importes, fechas o cuentas necesitan revisión; ambos registros se borrarán.")) {
                          save(() => api.deleteTransfer(transfer.groupId));
                        }
                      }}
                    >
                      Quitar
                    </button>:<>
                      <span>Identidad por confirmar</span><br />
                      <a className="button ghost" href="#/mapa-bancario">Revisar en mapa bancario</a>
                    </>}
                  </td>
                </tr>
              ))}
              {transferRows.length > 1 ? (
                <tr className="table-total">
                  <td data-label="Total">{!hasConfirmedTransfer?"Sin importes confirmados":transferRows.some(t=>!t.complete)?"Subtotal confirmado":"Total"}</td>
                  <td data-label="">{cuenta(transferRows.length, "transferencia", "transferencias")}</td>
                  <td data-label=""></td>
                  <td data-label=""></td>
                  <td className="num" data-label="Monto">{hasConfirmedTransfer?money(transfersTotal(transferRows)):"—"}</td>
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
