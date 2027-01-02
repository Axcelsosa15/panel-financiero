import {reviewedPatchExpectation, captureTxnDeletion, txnDraftIdentity} from "../singleTxnDeletion.js";
import {useLedgerSelection} from "../useLedgerSelection.js";
import { LedgerCardDetail } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import { focoMovimientoAlQuitar } from "../focoAlQuitar.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import BatchAccount from "../BatchAccount";
import DueCalendar from "../DueCalendar";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { existingMonthForCreation } from "../planMonths.js";
import { fechaCorta, money, cuenta } from "../format";
import { DateEdit, Edit } from "../ui";
import { SECTIONS, LEDGER_MARK_LABEL, resolveMonth, sectionOptions } from "../ledgerSections";
import { clearSelection, deletableIds, filterTxns, recoverBatchSelection, toggleId } from "../ledgerFilter";
import LedgerTools from "../LedgerTools";
import TableWorkspace from "../TableWorkspace";
import { downloadCsv, monthTxnsToRows, rowsToCsv } from "../csv";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { anchorRecordId } from "../hashRoute.js";
import { useBajarAMovimiento, useFilasPorPartes } from "../porPartes.js";
import { asDate, monthLabel, weekOf } from "../../server/finance.js";
import MonthReport from "../MonthReport.jsx";
import { isMonthReportRoute, monthReportHref } from "../monthReport.js";
import "./mes.css";
import { useSubmitLock } from "../useSubmitLock.js";

const COL_WEEKS = [
  { id: 'week', label: 'Semana', width: 148, required: true, pin: 'start' },
  { id: 'income', label: 'Ingreso', width: 118 },
  { id: 'fixed', label: 'Fijo', width: 108 },
  { id: 'variable', label: 'Variable', width: 112 },
  { id: 'savings', label: 'Ahorro', width: 112 },
  { id: 'debt', label: 'Deuda', width: 112 },
  { id: 'flow', label: 'Sobrante', width: 128 },
];

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function TxnField({ field, label, children }) {
  return <div className={`txn-field txn-field-${field}`}><span className="txn-field-label" aria-hidden="true">{label}</span>{children}</div>;
}

function MarkPill({ mark }) {
  if (!mark || !LEDGER_MARK_LABEL[mark]) return null;
  return <span className={`pill mark mark-${mark}`}>{LEDGER_MARK_LABEL[mark]}</span>;
}

/**
 * Una fila que solo se repinta si cambió ella. `acciones` es un ref: la fila
 * siempre llama a la versión de ahora sin que cada función nueva la repinte.
 */
const FilaMes = memo(function FilaMes({ txn, section, listId, accounts, selected, acciones }) {
  const getDraftIdentity=()=>txnDraftIdentity(txn);
  const patch=(body,proof=acciones.current.captureDelete(txn))=>acciones.current.save(async()=>api.patchTxn(txn.id,body,reviewedPatchExpectation(body,await proof())),{refreshOnRejected:true});
  return (
    <div className={section.id === "fijo" ? "txn txn-workspace fijo has-select" : "txn txn-workspace has-select"} id={"mov-"+txn.id}>
      <label className="txn-select check">
        <input
          type="checkbox"
          checked={selected}
          aria-label={`Seleccionar ${txn.name || section.title}`}
          onChange={() => acciones.current.toggle(txn.id)}
        />
      </label>
      <TxnField field="name" label={section.name}><Edit getDraftIdentity={getDraftIdentity}
        label={section.name}
        list={listId}
        placeholder={section.name}
        value={txn.name}
        onSave={async (value) => {
          const next = String(value || "").trim();
          const proof=acciones.current.captureDelete(txn);
          if (!(await acciones.current.guard(next, section.id, txn.accountId))) {
            return false;
          }
          await patch({ name:value },proof);
        }}
      /></TxnField>
      <TxnField field="date" label="Fecha"><DateEdit getDraftIdentity={getDraftIdentity} label="Fecha" value={txn.date} onSave={(value) => patch({ date:value })} /></TxnField>
      <TxnField field="amount" label="Monto"><Edit getDraftIdentity={getDraftIdentity} kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => patch({ amount:value })} /></TxnField>
      {section.id === "fijo" ? (
        <label className="check txn-field-paid"><input type="checkbox" checked={txn.paid === 1} onChange={({ target: { checked } }) => patch({ paid:checked }).catch(()=>{})} /> Pagado</label>
      ) : null}
      <TxnField field="account" label="Cuenta"><select
        className="edit txn-account"
        aria-label="Cuenta"
        value={txn.accountId ?? ""}
        onChange={async (event) => {
          const accountId = event.target.value === "" ? null : Number(event.target.value);
          const proof=acciones.current.captureDelete(txn);
          if (txn.name && !(await acciones.current.guard(txn.name, section.id, accountId))) {
            event.target.value = txn.accountId ?? "";
            return;
          }
          patch({ accountId },proof).catch(()=>{});
        }}
      >
        <option value="">Sin cuenta</option>
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}
          </option>
        ))}
      </select></TxnField>
      <TxnField field="notes" label="Notas"><Edit getDraftIdentity={getDraftIdentity} label="Notas" placeholder="Notas" value={txn.notes} onSave={(value) => patch({ notes:value })} /></TxnField>
      <TxnField field="method" label="Método"><Edit getDraftIdentity={getDraftIdentity} label="Método de pago" list="pay-methods" placeholder="Método" value={txn.method} onSave={(value) => patch({ method:value })} /></TxnField>
      <div className="txn-workspace-actions"><MarkPill mark={txn.ledgerMark} />
      {txn.control ? (
        <span className={txn.control.startsWith("Semana") ? "pill ok" : "pill warn"}>
          {txn.control}
        </span>
      ) : null}
      {txn.control?.startsWith("Va en Semana") ? (
        <button className="ghost txn-action" type="button" onClick={() => patch({week:Number(txn.control.slice(-1))}).catch(()=>{})}>Mover</button>
      ) : null}
      <button
        className="danger txn-action"
        type="button"
        onClick={({ currentTarget }) => {
          const proof=acciones.current.captureDelete(txn);
          if (!window.confirm("¿Quitar este movimiento?")) return;
          const restore = focoMovimientoAlQuitar(currentTarget);
          acciones.current.save(async () => api.deleteTxn(txn.id,await proof()),{refreshOnRejected:true}).then(restore, () => {});
        }}
      >
        Quitar
      </button></div>
    </div>
  );
});

const SIN_CUENTAS = [];

export default function Mes({ state, save, route, inFrame = false }) {
  const { current, ledger } = resolveMonth(state, route);
  const todayParts = String(state.today || "").split("-").map(Number);
  const [year, setYear] = useState(todayParts[0] || new Date().getFullYear());
  const [month, setMonth] = useState(todayParts[1] || 1);
  const [history, setHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [sectionId, setSectionId] = useState("all");
  const [selected, setSelected, expectedFor] = useLedgerSelection(state);
  // Un doble toque en «Agregar…» no crea dos filas vacías (AUD-097).
  const addLock = useSubmitLock();

  const accounts = state.accounts?.rows || SIN_CUENTAS;
  const acciones = useRef({});
  const destino = useBajarAMovimiento();
  const [, setLlegada] = useState(0); // repinta aunque la búsqueda ya estuviera vacía
  let quedan = useFilasPorPartes(current?.id ?? null);
  // Escribir va primero; la lista filtrada lo sigue en cuanto puede.
  const busca = useDeferredValue(query);
  const allTxns = useMemo(() => ledger?.transactions || [], [ledger]);
  const visible = useMemo(
    () => filterTxns(allTxns, { query: busca, sectionId }),
    [allTxns, busca, sectionId],
  );
  useEffect(() => {
    const openFromHash = () => {
      const id = anchorRecordId("mov");
      destino.current = null;
      if (id == null || !allTxns.some((txn) => txn.id === id)) return;
      setQuery("");
      setSectionId("all");
      destino.current = id;
      setLlegada((n) => n + 1);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [allTxns, destino]);
  const visibleIds = useMemo(() => new Set(visible.map((txn) => txn.id)), [visible]);
  const selectedVisible = useMemo(
    () => [...selected].filter((id) => visibleIds.has(id)),
    [selected, visibleIds],
  );
  if (isMonthReportRoute(route)) {
    return <MonthReport state={state} route={route} inFrame={inFrame} />;
  }
  const canMarkPaid = selectedVisible.some((id) => {
    const txn = allTxns.find((row) => row.id === id);
    return txn?.section === "fijo";
  });
  const cardRisks = state.debts?.cardPurchasePayoffRisks || [];
  const transferRisks = state.debts?.transferPayoffRisks || [];

  async function guardLedgerName(next, section, accountId) {
    return confirmLedgerName({
      next,
      section,
      accountId,
      txns: allTxns,
      accounts,
      manualPayments: state.manualPayments,
    });
  }

  acciones.current = { save, captureDelete:txn=>captureTxnDeletion(state,txn), guard: guardLedgerName, toggle: (id) => setSelected((prev) => toggleId(prev, id)) };
  const patchTransfer=(txn,body,proof=captureTxnDeletion(state,txn))=>save(async()=>api.patchTxn(txn.id,body,reviewedPatchExpectation(body,await proof())),{refreshOnRejected:true});
  const primeras = (rows) => {
    const ahora = rows.slice(0, quedan);
    quedan -= ahora.length;
    return ahora;
  };

  const newLabel = history ? `Hist ${monthLabel(Number(year), Number(month))}` : monthLabel(Number(year), Number(month));
  const existingMonth = existingMonthForCreation(state.months, Number(year), Number(month), history ? "history" : "plan", newLabel);
  const monthExists = Boolean(existingMonth);

  async function createAndOpenMonth(event) {
    event.preventDefault();
    const existing = existingMonth;
    if (existing) {
      // Ese mes ya está: se abre en vez de mostrar un error.
      window.location.hash = `#/mes/${existing.id}`;
      return;
    }
    let result;
    try {
      result = await save(() => api.createMonth({
        year: Number(year),
        month: Number(month),
        kind: history ? "history" : "plan",
      }));
    } catch {
      return; // el aviso de error ya se muestra
    }
    if (result?.createdMonthId != null) {
      window.location.hash = `#/mes/${result.createdMonthId}`;
    }
  }

  const shareOfIncome = (value) => (Number(ledger?.ingreso) > 0
    ? `${Math.round((Number(value) || 0) / Number(ledger.ingreso) * 100)}% del ingreso`
    : "Sin ingreso para comparar");

  const createFields = (
    <>
      <select className="edit" aria-label="Mes nuevo" value={month} onChange={(event) => setMonth(event.target.value)}>{MONTHS.map((item, index) => <option key={item} value={index + 1}>{item}</option>)}</select>
      <input className="edit" aria-label="Año" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(event.target.value)} />
      <label className="check"><input type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} /> Es historial</label>
      <button type="submit">{monthExists ? "Abrir mes" : "Agregar mes"}</button>
    </>
  );

  // Empty book: still show create form (do not return early without it).
  if (!current || !ledger) {
    return (
      <main className="tower mes-tower">
        <header className="tower-head">
          <div>
            <p className="tower-eyebrow">Flujo de dinero</p>
            <h1>Mes</h1>
          </div>
          <p className="sub tower-brief">No hay meses todavía. Crea el primero:</p>
        </header>
      <WorkflowBar />
        <form className="add-form" onSubmit={createAndOpenMonth}>
          {createFields}
        </form>
      </main>
    );
  }

  const methods = state.categories.filter((category) => category.group === "metodo").map((category) => category.name);
  const filtering = Boolean(busca.trim()) || sectionId !== "all";

  const onBatchRejected = (fresh) => setSelected(old => recoverBatchSelection(old, allTxns, fresh));

  async function bulkDelete(event) {
    if (!selectedVisible.length) return;
    if (!window.confirm(`¿Quitar ${cuenta(selectedVisible.length, "movimiento", "movimientos")}?`)) return;
    const restore = focoMovimientoAlQuitar(event?.currentTarget);
    try {
      await save(async () => api.deleteTxns(deletableIds(selectedVisible, visible), await expectedFor(deletableIds(selectedVisible, visible))), { onBatchRejected });
    } catch {
      return; // el aviso de error ya se muestra; se revisa la selección al recargar
    }
    setSelected(clearSelection());
    restore();
  }

  async function bulkMarkPaid() {
    const fijoIds = selectedVisible.filter((id) => allTxns.find((row) => row.id === id)?.section === "fijo");
    if (!fijoIds.length) return;
    try {
      await save(async () => api.patchTxns(fijoIds, { paid: true }, await expectedFor(fijoIds)), { onBatchRejected });
    } catch {
      return; // el aviso de error ya se muestra; se revisa la selección al recargar
    }
    setSelected(clearSelection());
  }

  return (
    <main className="tower mes-tower">
      <header className="tower-head">
        <div className="toolbar tower-head-bar">
          <div>
            <p className="tower-eyebrow">Flujo de dinero</p>
            <h1>{current.label}</h1>
          </div>
          <select className="edit is-nav" aria-label="Elegir mes" value={current.id} onChange={(event) => { window.location.hash = `#/mes/${event.target.value}`; }}>
            <optgroup label="Plan">
              {state.months.plan.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </optgroup>
            <optgroup label="Historial">
              {state.months.history.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </optgroup>
          </select>
        </div>
        <p className="sub tower-brief">
          Ingreso, gastos, transferencias y pagos · sin doble conteo
        </p>
      </header>
      <WorkflowBar />
      <DueCalendar {...{state,save,current}}/>
      {current.kind === "history" ? <p className="hint">Historial · pagos sí suman</p> : null}
      {cardRisks.length > 0 ? (
        <p className="hint guard-hint" role="status">
          Compra en tarjeta + payoff: {cardRisks.map((row) => row.name).join(", ")}. La compra es gasto; el pago no lo repite.
        </p>
      ) : null}
      {transferRisks.length > 0 ? (
        <p className="hint guard-hint" role="status">
          Transferencia a tarjeta + pago deuda: {transferRisks.map((row) => row.name).join(", ")}. Revisa que no doble-cuentes el payoff.
        </p>
      ) : null}

      <nav className="month-row ledger-week-nav" aria-label="Vistas del mes">
        {[1, 2, 3, 4].map((num) => {
          const week = ledger.weeks.find((item) => item.week === num);
          return (
            <a key={num} className="ledger-week-link" href={`#/mes/${current.id}/semana/${num}`}>
              Semana {num}
              <span className="muted"> · {fechaCorta(week.from)}</span>
            </a>
          );
        })}
        {weekOf(asDate(state.today), current.year, current.month) ? (
          <a className="ledger-week-link" href={`#/mes/${current.id}/dia/${state.today}`}>Hoy</a>
        ) : null}
        <button
          type="button"
          className="ghost ledger-export"
          onClick={() => {
            const headers = ["Semana", "Sección", "Fecha", "Nombre", "Monto", "Pagado", "Método", "Notas", "Hora", "Cuenta ID"];
            const rows = monthTxnsToRows(ledger);
            downloadCsv(`mes-${current.label}.csv`, rowsToCsv(headers, rows));
          }}
        >
          Exportar CSV
        </button>
        <a className="ledger-week-link ledger-report" href={monthReportHref(current.id, inFrame)}>
          Reporte del mes
        </a>
      </nav>

      <PanelWorkspace page="mes" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Totales del mes" minSpan={4}>
      <section className="ops-strip" aria-label="Totales del mes">
        <ExpandableCard as="article" className="ops-cell" label="ingreso" summary={<>
          <div className="ops-label">Ingreso</div>
          <div className="ops-value">{money(ledger.ingreso)}</div>
          <div className="ops-meta">{ledger.ingreso ? "Todo lo que entró" : "Sin ingreso anotado"}</div>
        </>} details={<LedgerCardDetail rows={allTxns} groups={["ingreso"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="fijos" summary={<>
          <div className="ops-label">Fijos</div>
          <div className="ops-value">{money(ledger.fijo)}</div>
          <div className="ops-meta">{shareOfIncome(ledger.fijo)}</div>
        </>} details={<LedgerCardDetail rows={allTxns} groups={["fijo"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="variables" summary={<>
          <div className="ops-label">Variables</div>
          <div className="ops-value">{money(ledger.variable)}</div>
          <div className="ops-meta">{shareOfIncome(ledger.variable)}</div>
        </>} details={<LedgerCardDetail rows={allTxns} groups={["variable"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="ahorro" summary={<>
          <div className="ops-label">Ahorro</div>
          <div className="ops-value">{money(ledger.ahorro)}</div>
          <div className="ops-meta">{shareOfIncome(ledger.ahorro)}</div>
        </>} details={<LedgerCardDetail rows={allTxns} groups={["ahorro"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="pago de deuda" summary={<>
          <div className="ops-label">Pago de deuda</div>
          <div className="ops-value">{money(ledger.deuda)}</div>
          <div className="ops-meta">{shareOfIncome(ledger.deuda)}</div>
        </>} details={<LedgerCardDetail rows={allTxns} groups={["deuda"]}/>}/>
        <ExpandableCard as="article" className={`ops-cell ${ledger.flow >= 0 ? "ops-good" : "ops-warn"}`} label="sobrante" summary={<>
          <div className="ops-label">Sobrante</div>
          <div className="ops-value">{money(ledger.flow)}</div>
          <div className="ops-meta">{ledger.flow < 0 ? "Sale más de lo que entra" : "Ingreso menos todo lo demás"}</div>
        </>} details={<LedgerCardDetail rows={allTxns} groups={["ingreso","fijo","variable","ahorro","deuda"]}/>}/>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="transactions" label="Registro de movimientos" minSpan={6}>
      {filtering ? (
        <p className="hint traffic-filter">
          Filtro activo · {visible.length} de {cuenta(allTxns.length, "movimiento", "movimientos")}.
          {" "}
          <button type="button" className="ghost" onClick={() => { setQuery(""); setSectionId("all"); }}>
            Quitar filtros
          </button>
        </p>
      ) : null}

      <LedgerTools
        query={query}
        onQueryChange={setQuery}
        sectionId={sectionId}
        onSectionChange={setSectionId}
        selectedCount={selectedVisible.length}
        visibleCount={visible.length}
        onSelectAll={() => setSelected(new Set(visible.map((txn) => txn.id)))}
        onClearSelection={() => setSelected(clearSelection())}
        onBulkDelete={bulkDelete}
        onBulkMarkPaid={bulkMarkPaid}
        canMarkPaid={canMarkPaid}
      />

      <BatchAccount key={current.id} rows={visible.filter(t=>selected.has(t.id))} accounts={accounts} save={save}/>
      {ledger.weeks.map((week) => {
        const weekVisible = visible.filter((txn) => txn.week === week.week);
        const weekFlow = weekVisible.filter((txn) => txn.section !== "transferencia" && !txn.transferGroupId);
        const weekTransfers = weekVisible.filter((txn) => txn.section === "transferencia" || txn.transferGroupId);
        if (filtering && weekVisible.length === 0) return null;
        const weekEmpty = weekVisible.length === 0;
        return (
          <section className="week" key={week.week}>
            <h3>
              <a href={`#/mes/${current.id}/semana/${week.week}`}>Semana {week.week}</a>
              {" "}
              <span className="muted">· {fechaCorta(week.from)} – {fechaCorta(week.to)}</span>
            </h3>
            {weekEmpty && !filtering ? (
              <div className="week-empty">
                <p className="week-empty-copy">Semana vacía. Empieza por Ingresos.</p>
                <div className="week-empty-actions">
                  <button
                    type="button"
                    disabled={addLock.busy}
                    onClick={() => addLock.run(() => save(() => api.createTxn({ monthId: current.id, week: week.week, section: "ingreso" })))}
                  >
                    Agregar ingreso
                  </button>
                  <a className="button ghost" href={`#/mes/${current.id}/semana/${week.week}`}>
                    Abrir semana
                  </a>
                </div>
              </div>
            ) : (
              <>
                {SECTIONS.map((section) => {
                  if (sectionId !== "all" && sectionId !== section.id) return null;
                  const rows = weekFlow.filter((txn) => txn.section === section.id);
                  const listId = `${section.id}-w${week.week}`;
                  if (rows.length === 0) return null;
                  return (
                    <div className="block" key={section.id}>
                      <h4>{section.title}</h4>
                      {primeras(rows).map((txn) => (
                        <FilaMes
                          key={txn.id}
                          txn={txn}
                          section={section}
                          listId={listId}
                          accounts={accounts}
                          selected={selected.has(txn.id)}
                          acciones={acciones}
                        />
                      ))}
                      {!filtering ? (
                        <button
                          className="ghost"
                          type="button"
                          disabled={addLock.busy}
                          onClick={() => addLock.run(() => save(() => api.createTxn({ monthId: current.id, week: week.week, section: section.id })))}
                        >
                          Agregar
                        </button>
                      ) : null}
                      <datalist id={listId}>{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
                    </div>
                  );
                })}
                {(sectionId === "all" || sectionId === "transferencia") && weekTransfers.length > 0 ? (
                  <div className="block" key="transferencia">
                    <h4>Transferencias</h4>
                    <p className="hint">No suman al flujo neto · solo mueven saldos</p>
                    {primeras(weekTransfers).map((txn) => (
                      <div className="txn txn-workspace txn-transfer has-select" key={txn.id} id={"mov-"+txn.id}>
                        <label className="txn-select check">
                          <input
                            type="checkbox"
                            checked={selected.has(txn.id)}
                            aria-label={`Seleccionar ${txn.name || "transferencia"}`}
                            onChange={() => setSelected((prev) => toggleId(prev, txn.id))}
                          />
                        </label>
                        <TxnField field="name" label="Transferencia"><span className="txn-name">{txn.name || "Transferencia"}</span></TxnField>
                        <TxnField field="date" label="Fecha"><DateEdit getDraftIdentity={()=>txnDraftIdentity(txn)} label="Fecha" value={txn.date} onSave={(value) => patchTransfer(txn,{ date:value })} /></TxnField>
                        <TxnField field="amount" label="Monto"><Edit getDraftIdentity={()=>txnDraftIdentity(txn)} kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => patchTransfer(txn,{ amount:value })} /></TxnField>
                        <TxnField field="account" label="Cuenta"><span className="muted">{accounts.find((row) => row.id === txn.accountId)?.name || "Cuenta"}</span></TxnField>
                        <TxnField field="notes" label="Notas"><Edit getDraftIdentity={()=>txnDraftIdentity(txn)} label="Notas" placeholder="Notas" value={txn.notes} onSave={(value) => patchTransfer(txn,{ notes:value })} /></TxnField>
                        <div className="txn-workspace-actions"><MarkPill mark="transferencia" />
                        <button
                          className="danger txn-action"
                          type="button"
                          onClick={({ currentTarget }) => {
                            const proof=captureTxnDeletion(state,txn);
                            if (!window.confirm("¿Eliminar esta transferencia (ambos lados)?")) return;
                            const restore = focoMovimientoAlQuitar(currentTarget);
                            save(async () => api.deleteTxn(txn.id,await proof()),{refreshOnRejected:true}).then(restore, () => {});
                          }}
                        >
                          Quitar
                        </button></div>
                      </div>
                    ))}
                  </div>
                ) : null}
                {!filtering ? (
                  <p className="week-add">
                    <span className="muted">Agregar:</span>
                    {SECTIONS.filter((section) => !weekFlow.some((txn) => txn.section === section.id)).map((section) => (
                      <button
                        key={section.id}
                        className="ghost"
                        type="button"
                        disabled={addLock.busy}
                        onClick={() => addLock.run(() => save(() => api.createTxn({ monthId: current.id, week: week.week, section: section.id })))}
                      >
                        {section.title}
                      </button>
                    ))}
                    {accounts.length >= 2 ? (
                      <a className="button ghost" href="#/cuentas#transferencia">Transferencia</a>
                    ) : null}
                  </p>
                ) : null}
              </>
            )}
            {!filtering ? <p className="hint">Sobrante de la semana: {money(week.flow)}</p> : null}
          </section>
        );
      })}
      {filtering && visible.length === 0 ? (
        <p className="hint">Sin coincidencias.</p>
      ) : null}
      <datalist id="pay-methods">{methods.map((method) => <option key={method} value={method} />)}</datalist>
        </WorkspacePanel>
        <WorkspacePanel id="weeks" label="Resumen por semana" minSpan={6}>
      <h2>Por semana</h2>
      <TableWorkspace id="weeks" title="Resumen por semana" columns={COL_WEEKS}>
            {ledger.weeks.map((week) => (
              <tr key={week.week}>
                <td data-col="week" data-label="Semana"><a href={`#/mes/${current.id}/semana/${week.week}`}>Semana {week.week}</a></td>
                <td data-col="income" className="num" data-label="Ingreso">{money(week.ingreso)}</td>
                <td data-col="fixed" className="num" data-label="Fijo">{money(week.fijo)}</td>
                <td data-col="variable" className="num" data-label="Variable">{money(week.variable)}</td>
                <td data-col="savings" className="num" data-label="Ahorro">{money(week.ahorro)}</td>
                <td data-col="debt" className="num" data-label="Deuda">{money(week.deuda)}</td>
                <td data-col="flow" className="num" data-label="Sobrante">{money(week.flow)}</td>
              </tr>
            ))}
            <tr className="table-total">
              <td data-col="week" data-label=""><strong>Total</strong></td>
              <td data-col="income" className="num" data-label="Ingreso">{money(ledger.ingreso)}</td>
              <td data-col="fixed" className="num" data-label="Fijo">{money(ledger.fijo)}</td>
              <td data-col="variable" className="num" data-label="Variable">{money(ledger.variable)}</td>
              <td data-col="savings" className="num" data-label="Ahorro">{money(ledger.ahorro)}</td>
              <td data-col="debt" className="num" data-label="Deuda">{money(ledger.deuda)}</td>
              <td data-col="flow" className="num" data-label="Sobrante">{money(ledger.flow)}</td>
            </tr>
          </TableWorkspace>
        </WorkspacePanel>
        <WorkspacePanel id="months" label="Gestionar meses" minSpan={6}>
      <h2>Otro mes</h2>
      <form className="add-form" onSubmit={createAndOpenMonth}>
        {createFields}
        <button
          className="danger"
          type="button"
          onClick={async () => {
            if (!window.confirm(`¿Eliminar ${current.label} y sus movimientos?`)) return;
            const remaining = [...state.months.plan, ...state.months.history].filter((month) => month.id !== current.id);
            await save(() => api.deleteMonth(current.id));
            window.location.hash = remaining[0] ? `#/mes/${remaining[0].id}` : "#/mes";
          }}
        >
          Eliminar este mes
        </button>
      </form>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}

