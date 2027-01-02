import {reviewedPatchExpectation, captureTxnDeletion, txnDraftIdentity} from "../singleTxnDeletion.js";
import {useLedgerSelection} from "../useLedgerSelection.js";
import { LedgerCardDetail } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {useSubmitLock} from "../useSubmitLock.js";
import {useDraftGuard} from "../draftGuard.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { fecha, money, cuenta } from "../format";
import { asDate, weekOf, isTransfer, ledgerFlowTotals } from "../../server/finance.js";
import { validDate } from "../financialMap.js";
import { dayTransferRows } from "../dayTransferRows.js";
import "./day-transfer.css";
import { importesPendientesHoy, importesProvisionalesHoy } from "../simple/hoyResumen.js";
import { Edit, TimeEdit } from "../ui";
import { SECTIONS, resolveMonth, sectionOptions } from "../ledgerSections";
import { ledgerDayHref, shiftedLedgerDayHref } from "../ledgerDayRoute.js";
import { clearSelection, deletableIds, filterTxns, recoverBatchSelection, toggleId } from "../ledgerFilter";
import LedgerTools from "../LedgerTools";
import { confirmLedgerName } from "../ledgerConfirm.js";

export default function Dia({ state, save, route }) {
  const { all, current, ledger } = resolveMonth(state, route);
  const [dayProblem, setDayProblem] = useState("");
  useEffect(() => setDayProblem(""), [route]);
  const day = route.split("/")[4] || state.today;
  const [sectionId, setSectionId] = useState("variable");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const captureLock=useSubmitLock();
  useDraftGuard(Boolean(name.trim()||String(amount).trim()||captureLock.busy));
  const [accountId, setAccountId] = useState("");
  const [query, setQuery] = useState("");
  const [filterSection, setFilterSection] = useState("all");
  const [selected, setSelected, expectedFor] = useLedgerSelection(state);

  const accounts = state.accounts?.rows || [];
  const allTxns = useMemo(() => ledger?.transactions || [], [ledger]);
  const dayRecords = useMemo(() => allTxns.filter(txn => txn.date === day), [allTxns, day]);
  const dayItems = useMemo(() => dayRecords.filter(txn => !isTransfer(txn)), [dayRecords]);
  const dayTransfers = useMemo(() => dayTransferRows(dayRecords, state.transfers, query, filterSection), [dayRecords, state.transfers, query, filterSection]);
  const hasTransfers = dayTransfers.confirmed.length > 0 || dayTransfers.uncertain > 0;
  const visible = useMemo(
    () => filterTxns(dayItems, { query, sectionId: filterSection }),
    [dayItems, query, filterSection],
  );
  const selectedVisible = useMemo(() => {
    const ids = new Set(visible.map((txn) => txn.id));
    return [...selected].filter((id) => ids.has(id));
  }, [selected, visible]);
  const canMarkPaid = selectedVisible.some((id) => dayItems.find((row) => row.id === id)?.section === "fijo");
  const filtering = Boolean(query.trim()) || filterSection !== "all";

  async function guardLedgerName(next, sectionKey, nextAccountId) {
    return confirmLedgerName({
      next,
      section: sectionKey,
      accountId: nextAccountId,
      txns: allTxns,
      accounts,
      manualPayments: state.manualPayments,
    });
  }

  const parsed = asDate(day);
  const weekNum = current && parsed ? weekOf(parsed, current.year, current.month) : 0;
  const outside = !weekNum;
  const effectiveWeek = weekNum || 1;
  const section = SECTIONS.find((item) => item.id === sectionId) || SECTIONS[0];
  const { ingreso, spent: gasto, ahorro } = ledgerFlowTotals(dayItems);
  const monthExpenses = allTxns.filter(txn => !isTransfer(txn) && ["fijo", "variable", "deuda"].includes(txn.section));
  const monthToDateItems = monthExpenses.filter(txn => validDate(txn.date) && txn.date.slice(0, 7) === day.slice(0, 7) && txn.date <= day);
  const monthToDate = ledgerFlowTotals(monthToDateItems).spent;
  const pendingDay = importesPendientesHoy(dayItems), legacyDay = importesProvisionalesHoy(dayItems);
  const pendingMonth = importesPendientesHoy(monthToDateItems), legacyMonth = importesProvisionalesHoy(monthToDateItems);
  const invalidDates = monthExpenses.filter(txn => !validDate(txn.date) || txn.date.slice(0, 7) !== day.slice(0, 7)).length;
  const provisional = pendingDay || legacyDay || pendingMonth || legacyMonth || invalidDates;
  const hrefFor = date => ledgerDayHref(all,current,date);
  const prevHref = shiftedLedgerDayHref(all,current,day,-1);
  const nextHref = shiftedLedgerDayHref(all,current,day,1);
  const todayHref = hrefFor(state.today);
  const chooseDay = event => {
    if (!event.target.value) return;
    const href=hrefFor(event.target.value);
    if (!href) { setDayProblem("No hay un mes creado para esa fecha. Puedes crearlo en Mes."); return; }
    setDayProblem(""); window.location.hash=href;
  };

  if (!current || !ledger) {
    return (
      <main className="tower dia-tower">
        <header className="tower-head">
          <div>
            <p className="tower-eyebrow">Flujo de dinero</p>
            <h1>Día</h1>
          </div>
          <p className="sub tower-brief">No hay meses. Crea uno en <a href="#/mes">Mes</a>.</p>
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
    const fijoIds = selectedVisible.filter((id) => dayItems.find((row) => row.id === id)?.section === "fijo");
    if (!fijoIds.length) return;
    try {
      await save(async () => api.patchTxns(fijoIds, { paid: true }, await expectedFor(fijoIds)), { onBatchRejected });
    } catch {
      return; // el aviso de error ya se muestra; se revisa la selección al recargar
    }
    setSelected(clearSelection());
  }

  return (
    <main className="tower dia-tower">
      <header className="tower-head">
        <div className="toolbar tower-head-bar">
          <div>
            <p className="tower-eyebrow">Flujo de dinero</p>
            <h1>Día {fecha(day)}</h1>
          </div>
          <a className="button ghost" href={`#/mes/${current.id}`}>← {current.label}</a>
        </div>
        <p className="sub tower-brief">
          {outside
            ? "Fecha fuera del mes · no se puede agregar aquí"
            : `Semana ${effectiveWeek}`}
        </p>
      </header>
      <WorkflowBar />

      <div className="month-row ledger-day-nav">
        <label className="ledger-day-picker">
          <span className="muted">Cambiar día</span>
          <input
            className="edit"
            type="date"
            aria-label="Elegir día"
            value={day}
            onChange={chooseDay}
          />
        </label>
        {prevHref ? <a className="ledger-week-link" href={prevHref} aria-label="Día anterior">← Anterior</a> : null}
        {nextHref ? <a className="ledger-week-link" href={nextHref} aria-label="Día siguiente">Siguiente →</a> : null}
        {!outside ? (
          <a className="ledger-week-link" href={`#/mes/${current.id}/semana/${effectiveWeek}`}>
            Ver semana {effectiveWeek}
          </a>
        ) : null}
        {todayHref ? <a
          className={day === state.today && !outside ? "ledger-week-link is-active" : "ledger-week-link"}
          href={todayHref}
          aria-current={day === state.today && !outside ? "page" : undefined}
        >Hoy</a> : null}
      </div>

      {dayProblem ? <p className="warn-text" role="alert">{dayProblem}</p> : null}

      <PanelWorkspace page="dia" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Totales del día" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Totales del día">
        <ExpandableCard as="article" className="ops-cell" label="ingreso del día" summary={<>
          <div className="ops-label">Ingreso</div>
          <div className="ops-value">{money(ingreso)}</div>
          <div className="ops-meta">Del día</div>
        </>} details={<LedgerCardDetail rows={dayItems} groups={["ingreso"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="gastos del día" summary={<>
          <div className="ops-label">Gastos</div>
          <div className="ops-value">{money(gasto)}</div>
          <div className="ops-meta">Fijos, variables y deudas</div>
        </>} details={<LedgerCardDetail rows={dayItems} groups={["fijo","variable","deuda"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="ahorro del día" summary={<>
          <div className="ops-label">Ahorro</div>
          <div className="ops-value">{money(ahorro)}</div>
          <div className="ops-meta">Guardado este día</div>
        </>} details={<LedgerCardDetail rows={dayItems} groups={["ahorro"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="gastado en el mes" summary={<>
          <div className="ops-label">Gastado en el mes</div>
          <div className="ops-value">{money(monthToDate)}</div>
          <div className="ops-meta">Hasta este día, sin transferencias{pendingMonth || legacyMonth || invalidDates ? " · provisional" : ""}</div>
        </>} details={<LedgerCardDetail rows={monthToDateItems} groups={["fijo","variable","deuda"]} note={invalidDates?"Hay fechas por confirmar excluidas del acumulado hasta este día.":"Gastos registrados desde el inicio del mes hasta este día."}/>}/>
      </section>

      <section className="traffic-board" aria-label="Estado del día">
        <span className={`traffic-chip ${outside ? "traffic-warn" : "traffic-ok"}`}>
          {outside ? "Fuera de este mes" : `Semana ${effectiveWeek}`}
        </span>
        <span className="traffic-chip">{dayItems.length ? cuenta(dayItems.length, "movimiento", "movimientos") : "Sin movimientos"}</span>
        {filtering ? <span className="traffic-chip traffic-warn">Filtro activo</span> : null}
        {provisional ? <span className="traffic-chip traffic-warn">Totales provisionales</span> : null}
      </section>
      {pendingDay || legacyDay ? <p className="hint">{[
        pendingDay ? (pendingDay === 1 ? "1 importe no numérico o sin monto no incluido" : `${pendingDay} importes no numéricos o sin monto no incluidos`) : "",
        legacyDay ? (legacyDay === 1 ? "1 importe legado requiere revisión" : `${legacyDay} importes legados requieren revisión`) : "",
      ].filter(Boolean).join(" · ")}.</p> : null}
      {pendingMonth || legacyMonth || invalidDates ? <p className="hint">Acumulado del mes: {[
        pendingMonth ? `${cuenta(pendingMonth, "importe sin confirmar", "importes sin confirmar")} no incluido${pendingMonth === 1 ? "" : "s"}` : "",
        legacyMonth ? cuenta(legacyMonth, "importe legado por revisar", "importes legados por revisar") : "",
        invalidDates ? `${cuenta(invalidDates, "movimiento sin fecha válida", "movimientos sin fecha válida")} para este mes no incluido${invalidDates === 1 ? "" : "s"}` : "",
      ].filter(Boolean).join(" · ")}.</p> : null}
        </WorkspacePanel>
        <WorkspacePanel id="capture" label="Agregar movimiento" minSpan={6}>
      <h2>Agregar</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          captureLock.run(async()=>{try{
          if (outside) return;
          const next = name.trim();
          const nextAccountId = accountId === "" ? null : Number(accountId);
          if (!(await guardLedgerName(next, sectionId, nextAccountId))) return;
          await save(() => api.createTxn({
            monthId: current.id,
            week: effectiveWeek,
            section: sectionId,
            name: next || null,
            amount: amount === "" ? null : amount,
            date: day,
            accountId: nextAccountId,
          }));
            setName("");
            setAmount("");
          }catch{/* App displays error; fields remain. */}});
        }}
      >
        <select className="edit" aria-label="Sección" value={sectionId} disabled={outside||captureLock.busy} onChange={(event) => setSectionId(event.target.value)}>
          {SECTIONS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <input className="edit grow" list="dia-names" aria-label={section.name} placeholder={section.name} value={name} disabled={outside||captureLock.busy} onChange={(event) => setName(event.target.value)} />
        <input className="edit" aria-label="Monto" placeholder="Monto" inputMode="decimal" value={amount} disabled={outside||captureLock.busy} onChange={(event) => setAmount(event.target.value)} />
        <select className="edit txn-account" aria-label="Cuenta" value={accountId} disabled={outside||captureLock.busy} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">Sin cuenta</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}
            </option>
          ))}
        </select>
        <button type="submit" disabled={outside||captureLock.busy}>Agregar</button>
        <datalist id="dia-names">{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
      </form>
        </WorkspacePanel>
        <WorkspacePanel id="transactions" label="Movimientos del día" minSpan={6}>
      <h2>De este día</h2>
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
      {dayRecords.length === 0 ? (
        <div className="week-empty">
          <p className="week-empty-copy">Día vacío. Agrega un movimiento arriba.</p>
        </div>
      ) : visible.length === 0 && !hasTransfers ? (
        <p className="hint">Sin coincidencias.</p>
      ) : (
        visible.map((txn) => {
          const getDraftIdentity=()=>txnDraftIdentity(txn);
          const patch=(body,proof=captureTxnDeletion(state,txn))=>save(async()=>api.patchTxn(txn.id,body,reviewedPatchExpectation(body,await proof())),{refreshOnRejected:true});
          const sec = SECTIONS.find((item) => item.id === txn.section) || SECTIONS[0];
          return (
            <div className={txn.section === "fijo" ? "txn fijo has-select" : "txn has-select"} key={txn.id}>
              <label className="txn-select check">
                <input
                  type="checkbox"
                  checked={selected.has(txn.id)}
                  aria-label={`Seleccionar ${txn.name || sec.title}`}
                  onChange={() => setSelected((prev) => toggleId(prev, txn.id))}
                />
              </label>
              <span className="muted">{sec.title}</span>
              <Edit getDraftIdentity={getDraftIdentity}
                label={sec.name}
                placeholder={sec.name}
                value={txn.name}
                onSave={async (value) => {
                  const next = String(value || "").trim();
                        const proof=captureTxnDeletion(state,txn);
                  if (!(await guardLedgerName(next, txn.section, txn.accountId))) {
                    return false;
                  }
                  await patch({ name:value },proof);
                }}
              />
              <label>Hora <TimeEdit getDraftIdentity={getDraftIdentity} label="Hora" value={txn.time || ""} onSave={(value) => patch({time:value||null})} /></label>
              <Edit getDraftIdentity={getDraftIdentity} kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => patch({ amount:value })} />
              {txn.section === "fijo" ? (
                <label className="check"><input type="checkbox" checked={txn.paid === 1} onChange={({ target: { checked } }) => patch({paid:checked}).catch(()=>{})} /> Pagado</label>
              ) : null}
              <select
                className="edit txn-account"
                aria-label="Cuenta"
                value={txn.accountId ?? ""}
                onChange={async (event) => {
                  const nextAccountId = event.target.value === "" ? null : Number(event.target.value);
                        const proof=captureTxnDeletion(state,txn);
                  if (txn.name && !(await guardLedgerName(txn.name, txn.section, nextAccountId))) {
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
          );
        })
      )}
      {hasTransfers ? (
        <section className="block" aria-label="Transferencias del día">
          <h4>Transferencias</h4>
          <p className="hint">No suman al flujo neto</p>
          <ul className="day-transfer-list">
            {dayTransfers.confirmed.map(transfer => (
              <li key={transfer.key} data-day-transfer="confirmed">
                <details>
                  <summary>
                    <span className="day-transfer-route">{typeof transfer.fromName === "string" && transfer.fromName.trim() ? transfer.fromName : "Cuenta sin nombre"} → {typeof transfer.toName === "string" && transfer.toName.trim() ? transfer.toName : "Cuenta sin nombre"}</span>
                    <span className="day-transfer-amount">{money(transfer.amount)} <span className="day-transfer-chevron" aria-hidden="true">›</span></span>
                  </summary>
                  <div className="day-transfer-body">
                    {typeof transfer.notes === "string" && transfer.notes.trim() ? <span>{transfer.notes}</span> : null}
                    <a href={`#/mes/${transfer.monthId}#mov-${transfer.outId}`}>Movimiento original</a>
                  </div>
                </details>
              </li>
            ))}
            {dayTransfers.uncertain ? <li className="day-transfer-pending" data-day-transfer="uncertain"><span>{cuenta(dayTransfers.uncertain, "apunte por confirmar", "apuntes por confirmar")}</span><a href="#/mapa-bancario">Mapa bancario</a></li> : null}
          </ul>
        </section>
      ) : null}
      {filtering ? (
        <p className="hint">
          <button type="button" className="ghost" onClick={() => { setQuery(""); setFilterSection("all"); }}>Quitar filtros</button>
        </p>
      ) : null}
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
