import {reviewedPatchExpectation, captureTxnDeletion, txnDraftIdentity} from "../singleTxnDeletion.js";
import {useLedgerSelection} from "../useLedgerSelection.js";
import { LedgerCardDetail } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {useSubmitLock} from "../useSubmitLock.js";
import {useDraftGuard} from "../draftGuard.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import DueCalendar from "../DueCalendar";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useMemo, useState } from "react";
import { api } from "../api";
import { fechaCorta, money, cuenta } from "../format";
import { weeklySpendComparison } from "../weeklySpendComparison.js";
import { DateEdit, Edit } from "../ui";
import { SECTIONS, LEDGER_MARK_LABEL, resolveMonth, sectionOptions } from "../ledgerSections";
import { clearSelection, deletableIds, filterTxns, recoverBatchSelection, toggleId } from "../ledgerFilter";
import LedgerTools from "../LedgerTools";
import SemanaSinLinea from "../SemanaSinLinea.jsx";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { adjacentLedgerWeek, ledgerDayHref } from "../ledgerDayRoute.js";
import { isTransfer } from "../../server/ledgerRules.js";
import { importesPendientesHoy, importesProvisionalesHoy } from "../simple/hoyResumen.js";

export default function Semana({ state, save, route }) {
  const { all, current, ledger } = resolveMonth(state, route);
  const weekNum = Number(route.split("/")[4]);
  return <SemanaView key={`${current?.id ?? "none"}-${weekNum}`} {...{state,save,all,current,ledger,weekNum}} />;
}

function SemanaView({ state, save, all, current, ledger, weekNum }) {
  const week = ledger?.weeks?.find((item) => item.week === weekNum);
  const startDate = week && !(state.today >= week.from && state.today <= week.to) ? week.from : state.today || "";
  const [sectionId, setSectionId] = useState("variable");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const captureLock=useSubmitLock();
  useDraftGuard(Boolean(name.trim()||String(amount).trim()||captureLock.busy));
  const [date, setDate] = useState(startDate);
  const [accountId, setAccountId] = useState("");
  const [query, setQuery] = useState("");
  const [filterSection, setFilterSection] = useState("all");
  const [selected, setSelected, expectedFor] = useLedgerSelection(state);

  const accounts = state.accounts?.rows || [];
  const weekItems = useMemo(() => week?.items || [], [week]);
  const flowItems = useMemo(
    () => weekItems.filter(txn => !isTransfer(txn)),
    [weekItems],
  );
  const visible = useMemo(
    () => filterTxns(weekItems, { query }).filter(txn => filterSection === "all" || (isTransfer(txn) ? filterSection === "transferencia" : txn.section === filterSection)),
    [weekItems, query, filterSection],
  );
  const selectedVisible = useMemo(() => {
    const ids = new Set(visible.map((txn) => txn.id));
    return [...selected].filter((id) => ids.has(id));
  }, [selected, visible]);
  const canMarkPaid = selectedVisible.some((id) => flowItems.find((row) => row.id === id)?.section === "fijo");
  const filtering = Boolean(query.trim()) || filterSection !== "all";
  const section = SECTIONS.find((item) => item.id === sectionId) || SECTIONS[0];
  const methods = (state.categories || [])
    .filter((category) => category.group === "metodo")
    .map((category) => category.name);
  const allTxns = ledger?.transactions || weekItems;

  async function guardLedgerName(next, sectionKey, accountId) {
    return confirmLedgerName({
      next,
      section: sectionKey,
      accountId,
      txns: allTxns,
      accounts,
      manualPayments: state.manualPayments,
    });
  }

  if (!current || !ledger) {
    return (
      <main className="tower semana-tower">
        <header className="tower-head">
          <div>
            <p className="tower-eyebrow">Flujo de dinero</p>
            <h1>Semana</h1>
          </div>
          <p className="sub tower-brief">No hay meses. Crea uno en <a href="#/mes">Mes</a>.</p>
        </header>
      <WorkflowBar />
      </main>
    );
  }
  if (![1, 2, 3, 4].includes(weekNum) || !week) {
    return (
      <main className="tower semana-tower">
        <header className="tower-head">
          <div>
            <p className="tower-eyebrow">Flujo de dinero</p>
            <h1>Semana</h1>
          </div>
          <p className="sub tower-brief">Semana no válida. <a href={`#/mes/${current.id}`}>Volver al mes</a></p>
        </header>
      <WorkflowBar />
      </main>
    );
  }

  const onBatchRejected = (fresh) => setSelected(old => recoverBatchSelection(old, allTxns, fresh));

  async function bulkDelete() {
    if (!selectedVisible.length) return;
    if (!window.confirm(`¿Quitar ${cuenta(selectedVisible.length, "movimiento", "movimientos")}?`)) return;
    try {
      await save(async () => api.deleteTxns(deletableIds(selectedVisible, visible), await expectedFor(deletableIds(selectedVisible, visible))), { onBatchRejected });
    } catch {
      return; // el aviso de error ya se muestra; se revisa la selección al recargar
    }
    setSelected(clearSelection());
  }

  async function bulkMarkPaid() {
    const fijoIds = selectedVisible.filter((id) => flowItems.find((row) => row.id === id)?.section === "fijo");
    if (!fijoIds.length) return;
    try {
      await save(async () => api.patchTxns(fijoIds, { paid: true }, await expectedFor(fijoIds)), { onBatchRejected });
    } catch {
      return; // el aviso de error ya se muestra; se revisa la selección al recargar
    }
    setSelected(clearSelection());
  }

  const prev = adjacentLedgerWeek(all,current,week,-1);
  const next = adjacentLedgerWeek(all,current,week,1);
  const todayHref = ledgerDayHref(all,current,state.today);
  const weekSpend = week.spent;
  const prevWeek = ledger.weeks?.find((item) => item.week === weekNum - 1);
  const pending = importesPendientesHoy(flowItems), legacy = importesProvisionalesHoy(flowItems);
  const provisional = pending || legacy;
  const compareProvisional = prevWeek && (provisional || importesPendientesHoy(prevWeek.items) || importesProvisionalesHoy(prevWeek.items));
  const spendCompare = compareProvisional ? null : weeklySpendComparison(week, prevWeek, state.today);
  const daily = spendCompare?.kind === "daily";
  const comparisonText = compareProvisional ? "Comparación provisional" : !spendCompare ? "Fijos, variables y deudas"
    : spendCompare.kind === "future" ? "Semana futura" : spendCompare.kind === "incomplete" ? "Semana en curso"
    : spendCompare.direction === 0 ? `Igual${daily ? " por día" : ""} que la semana ${weekNum - 1}`
    : `${spendCompare.amount === 0 ? "< $0.01" : money(spendCompare.amount)}${daily ? "/día" : ""} ${spendCompare.direction > 0 ? "más" : "menos"} que la semana ${weekNum - 1}`;

  return (
    <main className="tower semana-tower">
      <header className="tower-head">
        <div className="toolbar tower-head-bar">
          <div>
            <p className="tower-eyebrow">Flujo de dinero</p>
            <h1>Semana {weekNum}</h1>
          </div>
          <a className="button ghost" href={`#/mes/${current.id}`}>← {current.label}</a>
        </div>
        <p className="sub tower-brief">
          {fechaCorta(week.from)} – {fechaCorta(week.to)}
        </p>
      </header>
      <WorkflowBar />

      <DueCalendar {...{state,save,current,week}}/>
      <nav className="month-row ledger-week-nav" aria-label="Otras semanas">
        {prev ? <a className="ledger-week-link" href={prev.href} aria-label={`Semana anterior: ${prev.week} · ${prev.month.label}`}>← Anterior</a> : null}
        {[1, 2, 3, 4].map((num) => (
          <a
            key={num}
            className={num === weekNum ? "ledger-week-link is-active" : "ledger-week-link"}
            href={`#/mes/${current.id}/semana/${num}`}
            aria-current={num === weekNum ? "page" : undefined}
          >
            Semana {num}
          </a>
        ))}
        {next ? <a className="ledger-week-link" href={next.href} aria-label={`Semana siguiente: ${next.week} · ${next.month.label}`}>Siguiente →</a> : null}
        {todayHref ? <a className="ledger-week-link" href={todayHref}>Hoy</a> : null}
      </nav>

      <PanelWorkspace page="semana" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Totales semanales" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Totales de la semana">
        <ExpandableCard as="article" className="ops-cell" label="ingreso semanal" summary={<>
          <div className="ops-label">Ingreso</div>
          <div className="ops-value">{money(week.ingreso)}</div>
          <div className="ops-meta">{cuenta(flowItems.length, "movimiento", "movimientos")}</div>
        </>} details={<LedgerCardDetail rows={flowItems} groups={["ingreso"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="gastos semanales" summary={<>
          <div className="ops-label">Gastos</div>
          <div className="ops-value">{money(weekSpend)}</div>
          <div className="ops-meta">
            {comparisonText}
          </div>
        </>} details={<LedgerCardDetail rows={flowItems} groups={["fijo","variable","deuda"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="ahorro semanal" summary={<>
          <div className="ops-label">Ahorro</div>
          <div className="ops-value">{money(week.ahorro)}</div>
          <div className="ops-meta">Guardado esta semana</div>
        </>} details={<LedgerCardDetail rows={flowItems} groups={["ahorro"]}/>}/>
        <ExpandableCard as="article" className={`ops-cell ${week.flow >= 0 && !provisional ? "ops-good" : "ops-warn"}`} label="sobrante semanal" summary={<>
          <div className="ops-label">Sobrante</div>
          <div className="ops-value">{money(week.flow)}</div>
          <div className="ops-meta">Sin contar transferencias</div>
        </>} details={<LedgerCardDetail rows={flowItems} groups={["ingreso","fijo","variable","ahorro","deuda"]}/>}/>
      </section>

      <SemanaSinLinea key={`${current.id}-${weekNum}`} state={state} items={weekItems} monthId={current.id} weekNum={weekNum} />
      <section className="traffic-board" aria-label="Estado de la semana">
        <span className={`traffic-chip ${week.flow >= 0 && !provisional ? "traffic-ok" : "traffic-warn"}`}>
          {provisional ? "Saldo provisional" : !flowItems.length ? "Sin movimientos" : week.flow > 0 ? "Sobra dinero" : week.flow < 0 ? "Sale más de lo que entra" : "Entra lo mismo que sale"}
        </span>
        <span className="traffic-chip">Semana {weekNum} de 4</span>
        {filtering ? <span className="traffic-chip traffic-warn">Filtro activo</span> : null}
      </section>
      {provisional ? <p className="hint">{[
        pending ? (pending === 1 ? "1 importe no numérico o sin monto no incluido" : `${pending} importes no numéricos o sin monto no incluidos`) : "",
        legacy ? (legacy === 1 ? "1 importe legado requiere revisión" : `${legacy} importes legados requieren revisión`) : "",
      ].filter(Boolean).join(" · ")}.</p> : null}
        </WorkspacePanel>
        <WorkspacePanel id="capture" label="Agregar movimiento" minSpan={6}>
      <h2>Agregar movimiento</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          captureLock.run(async()=>{try{
          const next = name.trim();
          const nextAccountId = accountId === "" ? null : Number(accountId);
          if (!(await guardLedgerName(next, sectionId, nextAccountId))) return;
          await save(() => api.createTxn({
            monthId: current.id,
            week: weekNum,
            section: sectionId,
            name: next || null,
            amount: amount === "" ? null : amount,
            date: date || null,
            accountId: nextAccountId,
          }));
            setName("");
            setAmount("");
          }catch{/* App displays error; fields remain. */}});
        }}
      >
        <select disabled={captureLock.busy} className="edit" aria-label="Sección" value={sectionId} onChange={(event) => setSectionId(event.target.value)}>
          {SECTIONS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <input disabled={captureLock.busy} className="edit grow" list="semana-names" aria-label={section.name} placeholder={section.name} value={name} onChange={(event) => setName(event.target.value)} />
        <input disabled={captureLock.busy} className="edit" aria-label="Monto" placeholder="Monto" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
        <input disabled={captureLock.busy} className="edit" type="date" aria-label="Fecha" value={date} onChange={(event) => setDate(event.target.value)} />
        <select disabled={captureLock.busy} className="edit txn-account" aria-label="Cuenta" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">Sin cuenta</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}
            </option>
          ))}
        </select>
        <button type="submit" disabled={captureLock.busy}>Agregar</button>
        {accounts.length >= 2 ? (
          <a className="button ghost" href="#/cuentas#transferencia">Transferencia</a>
        ) : null}
        <datalist id="semana-names">{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
      </form>
        </WorkspacePanel>
        <WorkspacePanel id="transactions" label="Movimientos" minSpan={6}>
      <h2>Movimientos</h2>
      <LedgerTools
        query={query}
        onQueryChange={setQuery}
        sectionId={filterSection}
        onSectionChange={setFilterSection}
        selectedCount={selectedVisible.length}
        visibleCount={visible.length}
        onSelectAll={() => setSelected(new Set(visible.map((txn) => txn.id)))}
        onClearSelection={() => setSelected(clearSelection())}
        onBulkDelete={bulkDelete}
        onBulkMarkPaid={bulkMarkPaid}
        canMarkPaid={canMarkPaid}
      />
      {weekItems.length === 0 ? (
        <div className="week-empty">
          <p className="week-empty-copy">Semana vacía. Agrega un movimiento arriba.</p>
        </div>
      ) : visible.length === 0 ? (
        <p className="hint">Sin coincidencias.</p>
      ) : (
        <>
          {SECTIONS.map((sec) => {
            if (filterSection !== "all" && filterSection !== sec.id) return null;
            const rows = visible.filter(txn => !isTransfer(txn) && txn.section === sec.id);
            if (!rows.length) return null;
            const listId = `sem-${sec.id}`;
            return (
              <div className="block" key={sec.id}>
                <h4>{sec.title}</h4>
                {rows.map((txn) => {
                  const getDraftIdentity=()=>txnDraftIdentity(txn);
                  const patch=(body,proof=captureTxnDeletion(state,txn))=>save(async()=>api.patchTxn(txn.id,body,reviewedPatchExpectation(body,await proof())),{refreshOnRejected:true});
                  return (
                  <div className={sec.id === "fijo" ? "txn fijo has-select" : "txn has-select"} key={txn.id}>
                    <label className="txn-select check">
                      <input
                        type="checkbox"
                        checked={selected.has(txn.id)}
                        aria-label={`Seleccionar ${txn.name || sec.title}`}
                        onChange={() => setSelected((prev) => toggleId(prev, txn.id))}
                      />
                    </label>
                    <Edit getDraftIdentity={getDraftIdentity}
                      label={sec.name}
                      list={listId}
                      placeholder={sec.name}
                      value={txn.name}
                      onSave={async (value) => {
                        const next = String(value || "").trim();
                        const proof=captureTxnDeletion(state,txn);
                        if (!(await guardLedgerName(next, sec.id, txn.accountId))) {
                          return false;
                        }
                        await patch({ name:value },proof);
                      }}
                    />
                    <DateEdit getDraftIdentity={getDraftIdentity} label="Fecha" value={txn.date} onSave={(value) => patch({ date:value })} />
                    <Edit getDraftIdentity={getDraftIdentity} kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => patch({ amount:value })} />
                    {sec.id === "fijo" ? (
                      <label className="check"><input type="checkbox" checked={txn.paid === 1} onChange={({ target: { checked } }) => patch({paid:checked}).catch(()=>{})} /> Pagado</label>
                    ) : null}
                    <select
                      className="edit txn-account"
                      aria-label="Cuenta"
                      value={txn.accountId ?? ""}
                      onChange={async (event) => {
                        const nextAccountId = event.target.value === "" ? null : Number(event.target.value);
                        const proof=captureTxnDeletion(state,txn);
                        if (txn.name && !(await guardLedgerName(txn.name, sec.id, nextAccountId))) {
                          event.target.value = txn.accountId ?? "";
                          return;
                        }
                        patch({ accountId:nextAccountId },proof).catch(()=>{});
                      }}
                    >
                      <option value="">Sin cuenta</option>
                      {accounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}
                        </option>
                      ))}
                    </select>
                    <Edit getDraftIdentity={getDraftIdentity} label="Notas" placeholder="Notas" value={txn.notes} onSave={(value) => patch({ notes:value })} />
                    <Edit getDraftIdentity={getDraftIdentity} label="Método" list="pay-methods-semana" placeholder="Método" value={txn.method} onSave={(value) => patch({ method:value })} />
                    {txn.ledgerMark && LEDGER_MARK_LABEL[txn.ledgerMark] ? (
                      <span className={`pill mark mark-${txn.ledgerMark}`}>{LEDGER_MARK_LABEL[txn.ledgerMark]}</span>
                    ) : null}
                    {txn.control ? (
                      <span className={txn.control.startsWith("Semana") ? "pill ok" : "pill warn"}>
                        {txn.control}
                      </span>
                    ) : null}
                    {txn.control?.startsWith("Va en Semana") ? (
                      <button
                        className="ghost txn-action"
                        type="button"
                        onClick={() => patch({week:Number(txn.control.slice(-1))}).catch(()=>{})}
                      >
                        Mover
                      </button>
                    ) : null}
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        const proof=captureTxnDeletion(state,txn);
                        if (window.confirm("¿Quitar este movimiento?")) save(async () => api.deleteTxn(txn.id,await proof()),{refreshOnRejected:true}).catch(()=>{});
                      }}
                    >
                      Quitar
                    </button>
                  </div>
                );})}
                <datalist id={listId}>{sectionOptions(state, sec).map((option) => <option key={option} value={option} />)}</datalist>
              </div>
            );
          })}
          {(filterSection === "all" || filterSection === "transferencia") ? (() => {
            const rows = visible.filter(isTransfer);
            if (!rows.length) return null;
            return (
              <div className="block" key="transferencia">
                <h4>Transferencias</h4>
                <p className="hint">No suman al flujo neto</p>
                {rows.map((txn) => (
                  <div className="txn has-select" key={txn.id}>
                    <label className="txn-select check">
                      <input
                        type="checkbox"
                        checked={selected.has(txn.id)}
                        aria-label={`Seleccionar ${txn.name || "transferencia"}`}
                        onChange={() => setSelected((prev) => toggleId(prev, txn.id))}
                      />
                    </label>
                    <span>{txn.name || "Transferencia"}</span>
                    <span className="num">{money(txn.amount)}</span>
                    <span className="pill mark mark-transferencia">Transferencia</span>
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        const proof=captureTxnDeletion(state,txn);
                        if (window.confirm("¿Eliminar esta transferencia (ambos lados)?")) {
                          save(async () => api.deleteTxn(txn.id,await proof()),{refreshOnRejected:true}).catch(()=>{});
                        }
                      }}
                    >
                      Quitar
                    </button>
                  </div>
                ))}
              </div>
            );
          })() : null}
        </>
      )}
      {filtering ? (
        <p className="hint">
          <button type="button" className="ghost" onClick={() => { setQuery(""); setFilterSection("all"); }}>Quitar filtros</button>
        </p>
      ) : null}
      <datalist id="pay-methods-semana">{methods.map((method) => <option key={method} value={method} />)}</datalist>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}

