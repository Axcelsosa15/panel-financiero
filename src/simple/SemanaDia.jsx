import {captureTxnDeletion} from "../singleTxnDeletion.js";
import {useLedgerSelection} from "../useLedgerSelection.js";
import { LedgerCardDetail } from "./CardDetails.jsx";
import { ExpandableCard } from "./PressableCard.jsx";
import { useId, useMemo, useRef, useState } from "react";
import SemanaSinLinea from "../SemanaSinLinea.jsx";
import BatchAccount from "../BatchAccount";
import DueCalendar from "../DueCalendar";
import { fechaParaGuardar, horaParaGuardar, localTime } from "../txnCapture.js";
import { dayKey } from "../dayClock.js";
import BotonAccion from "../BotonAccion.jsx";
import { useDraftGuard } from "../draftGuard.js";
import { useSubmitLock } from "../useSubmitLock.js";
import { leerMonto } from "../../server/fieldParsers.js";
import { api } from "../api";
import { fecha, fechaCorta, cuenta } from "../format";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { clearSelection, deletableIds, filterTxns, recoverBatchSelection, toggleId } from "../ledgerFilter";
import { SECTIONS, TRANSFER_SECTION, resolveMonth, sectionOptions } from "../ledgerSections";
import { ledgerDayHref, shiftedLedgerDayHref, adjacentLedgerWeek } from "../ledgerDayRoute.js";
import { asDate, weekOf, isTransfer, ledgerFlowTotals, sumCents } from "../../server/finance.js";
import { importesPendientesHoy, importesProvisionalesHoy } from "./hoyResumen.js";
import { SectionFilterChips, TransferRow, TxnRow } from "./MesPlan.jsx";
import { suavizarBaja, useEntradaLateral } from "./movimientoFilas.js";
import { mesLegible, money } from "./simpleModel.js";

/**
 * Semana y Día con el diseño nuevo, dentro del Mes reconstruido.
 * Hacen todo lo que hacen las páginas viejas (que siguen en #/mes/N/semana/S
 * y #/mes/N/dia/F, con sus paneles movibles): totales, vencimientos de la
 * semana, cambiar de semana o de día, agregar un movimiento, buscar, filtrar,
 * seleccionar en grupo, marcar pagado, quitar, editar cada fila y mover a la
 * semana correcta.
 */

const FILTERS = [{ id: "all", title: "Todo" }, ...SECTIONS, TRANSFER_SECTION];
const sum = (rows) => sumCents(rows, txn => txn.amount);

function useLedger(state, items, allTxns) {
  const [query, setQuery] = useState("");
  const [sectionId, setSectionId] = useState("all");
  const [selected, setSelected, expectedFor] = useLedgerSelection(state);
  const [openIds, setOpenIds] = useState(() => new Set());
  const visible = useMemo(() => filterTxns(items, { query }).filter(txn => sectionId === "all" || (isTransfer(txn) ? sectionId === "transferencia" : txn.section === sectionId)), [items, query, sectionId]);
  const visibleIds = useMemo(() => new Set(visible.map((txn) => txn.id)), [visible]);
  const selectedVisible = useMemo(() => [...selected].filter((id) => visibleIds.has(id)), [selected, visibleIds]);
  const accounts = state.accounts?.rows || [];
  const guard = (nextName, section, accountId) => confirmLedgerName({
    next: nextName,
    section,
    accountId,
    txns: allTxns,
    accounts,
    manualPayments: state.manualPayments,
  });
  return {
    query, setQuery, sectionId, setSectionId, selected, setSelected, expectedFor, openIds, setOpenIds,
    visible, selectedVisible, accounts, guard,
    filtering: Boolean(query.trim()) || sectionId !== "all",
  };
}

function Ledger({ state, save, items, ledgerState, label, emptyText, showTransfers, batchKey }) {
  const { query, setQuery, sectionId, setSectionId, selected, setSelected, expectedFor, openIds, setOpenIds, visible, selectedVisible, accounts, guard, filtering } = ledgerState;
  const methods = (state.categories || []).filter((category) => category.group === "metodo").map((category) => category.name);
  const toggle = (id) => setSelected((prev) => toggleId(prev, id));
  const toggleOpen = (id) => setOpenIds((prev) => toggleId(prev, id));
  const filters = showTransfers ? FILTERS : FILTERS.filter((item) => item.id !== "transferencia");
  const flow = visible.filter((txn) => !isTransfer(txn));
  const payableIds = flow.filter(txn => selected.has(txn.id) && txn.section === "fijo").map(txn => txn.id);
  const canMarkPaid = payableIds.length > 0;
  const transfers = showTransfers ? visible.filter(isTransfer) : [];

  const onBatchRejected = (fresh) => setSelected(old => recoverBatchSelection(old, items, fresh));

  async function bulkDelete() {
    if (!selectedVisible.length) return;
    if (!window.confirm(`¿Quitar ${cuenta(selectedVisible.length, "movimiento", "movimientos")}?`)) return;
    try {
      const ids = deletableIds(selectedVisible, visible);
      suavizarBaja(ids.map((id) => document.getElementById(`mov-${id}`)));
      await save(async () => api.deleteTxns(ids, await expectedFor(ids)), { onBatchRejected });
    } catch {
      return; // save() ya enseña el error; se revisa la selección al recargar
    }
    setSelected(clearSelection());
  }

  async function bulkMarkPaid() {
    if (!payableIds.length) return;
    try {
      await save(async () => api.patchTxns(payableIds, { paid: true }, await expectedFor(payableIds)), { onBatchRejected });
    } catch {
      return; // save() conserva el aviso y reconcilia la selección.
    }
    setSelected(clearSelection());
  }

  return (
    <section className="s-card s-mes-ledger" aria-label={label}>
      <div className="s-card-head">
        <h3>Movimientos</h3>
        <span className="s-muted" role="status">{filtering ? `${visible.length} de ${items.length}` : `${items.length} en total`}</span>
      </div>
      <div className="s-mes-tools">
        <input type="search" aria-label="Buscar movimientos" placeholder="Buscar nombre, nota, monto…" value={query} onChange={(event) => setQuery(event.target.value)} />
        <SectionFilterChips filters={filters} sectionId={sectionId} setSectionId={setSectionId} />
      </div>
      <div className="s-mes-select" role="toolbar" aria-label="Acciones en grupo">
        {selectedVisible.length ? (
          <>
            <strong>{cuenta(selectedVisible.length, "seleccionado", "seleccionados")}</strong>
            {canMarkPaid ? <button type="button" className="s-ghost" onClick={bulkMarkPaid}>Marcar pagado</button> : null}
            <button type="button" className="s-ghost is-danger" onClick={bulkDelete}>Quitar</button>
            <button type="button" className="s-link-btn" onClick={() => setSelected(clearSelection())}>Limpiar</button>
          </>
        ) : (
          <button type="button" className="s-link-btn" onClick={() => setSelected(new Set(visible.map((txn) => txn.id)))} disabled={!visible.length}>
            {/* Corto con filtro: junto a «Quitar filtros» tiene que caber en una línea a 320 px. */}
            {filtering ? `Seleccionar ${visible.length}` : `Seleccionar los ${visible.length} visibles`}
          </button>
        )}
        {/* En esta fila, que siempre está: un aviso aparte empujaba la lista al filtrar. */}
        {filtering ? <button type="button" className="s-link-btn" onClick={() => { setQuery(""); setSectionId("all"); }}>Quitar filtros</button> : null}
      </div>
      <BatchAccount embedded key={batchKey} rows={visible.filter((txn) => selected.has(txn.id))} accounts={accounts} save={save} />

      {items.length === 0 ? (
        <div className="s-mes-empty"><p>{emptyText}</p></div>
      ) : visible.length === 0 ? (
        <p className="s-muted">Sin coincidencias.</p>
      ) : (
        <>
          {SECTIONS.map((section) => {
            if (sectionId !== "all" && sectionId !== section.id) return null;
            const rows = flow.filter((txn) => txn.section === section.id);
            if (!rows.length) return null;
            const listId = `s-${section.id}-${batchKey}`;
            return (
              <div className={`s-mes-block is-${section.id}`} key={section.id}>
                <div className="s-mes-block-head">
                  <h5>{section.title}</h5>
                  <span>{money(sum(rows))}</span>
                </div>
                <ul className="s-mrows">
                  {rows.map((txn) => (
                    <TxnRow
                      key={txn.id}
                      txn={txn}
                      section={section}
                      listId={listId}
                      accounts={accounts}
                      selected={selected.has(txn.id)}
                      onToggle={() => toggle(txn.id)}
                      open={openIds.has(txn.id)}
                      onOpen={() => toggleOpen(txn.id)}
                      save={save}
                      guard={guard}
                      captureDelete={row=>captureTxnDeletion(state,row)}
                    />
                  ))}
                </ul>
                <datalist id={listId}>{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
              </div>
            );
          })}
          {(sectionId === "all" || sectionId === "transferencia") && transfers.length ? (
            <div className="s-mes-block is-transferencia">
              <div className="s-mes-block-head">
                <h5>Transferencias</h5>
                <span className="s-muted">No suman al sobrante, solo mueven saldos</span>
              </div>
              <ul className="s-mrows">
                {transfers.map((txn) => (
                  <TransferRow key={txn.id} txn={txn} accounts={accounts} selected={selected.has(txn.id)} onToggle={() => toggle(txn.id)} save={save} captureDelete={row=>captureTxnDeletion(state,row)} />
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
      <datalist id="pay-methods">{methods.map((method) => <option key={method} value={method} />)}</datalist>
    </section>
  );
}

function AddForm({ state, save, current, week, fixedDate, defaultDate, disabled, guard, label }) {
  const accounts = state.accounts?.rows || [];
  const startDate = fixedDate || defaultDate || state.today || "";
  const [sectionId, setSectionId] = useState("variable");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(startDate);
  const [time, setTime] = useState(() => startDate === state.today ? localTime() : "");
  // La hora por defecto sigue al reloj hasta que la persona la escribe.
  const [horaTocada, setHoraTocada] = useState(false);
  // La fecha que el formulario puso por ser «hoy» también sigue al reloj
  // pasada la medianoche, hasta que la persona elige otra.
  const [fechaTocada, setFechaTocada] = useState(false);
  const [hoyAlAbrir] = useState(() => (!fixedDate && startDate === state.today ? startDate : ""));
  const cabeEnSemana = (iso) => { const d = asDate(iso); return Boolean(d) && weekOf(d, current.year, current.month) === week; };
  const [accountId, setAccountId] = useState("");
  const section = SECTIONS.find((item) => item.id === sectionId) || SECTIONS[0];
  const listId = `s-add-${current.id}`;
  const lock = useSubmitLock();
  const [hecho, setHecho] = useState("");
  const [amountProblem,setAmountProblem]=useState("");
  const problemId=useId(),amountRef=useRef(null);
  useDraftGuard(Boolean(name.trim() || amount.trim()) || lock.busy);
  return (
    <section className="s-card" aria-label={label}>
      <div className="s-card-head">
        <h3>Agregar movimiento</h3>
        {accounts.length >= 2 ? <a className="s-link" href="#/patrimonio#transferencia">Transferencia →</a> : null}
      </div>
      {disabled ? <p className="s-note is-warn">Esta fecha está fuera del mes: elige un día del mes para agregar.</p> : null}
      <form
        className="s-plan-form s-week-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (disabled || lock.busy) return;
          const parsed=leerMonto(amount);
          if(parsed.error){
            setHecho("");
            setAmountProblem(parsed.error);
            amountRef.current?.focus();
            return;
          }
          setAmountProblem("");
          lock.run(async () => {
            setHecho("");
            const next = name.trim();
            const nextAccountId = accountId === "" ? null : Number(accountId);
            if (!(await guard(next, sectionId, nextAccountId))) return;
            const ahora = new Date();
            const fechaAlta = fixedDate || fechaParaGuardar({ date, fechaTocada, hoyAlAbrir, now: ahora, cabe: cabeEnSemana });
            await save(() => api.createTxn({
              monthId: current.id,
              week,
              section: sectionId,
              name: next || null,
              amount: parsed.value,
              date: fechaAlta || null,
              time: horaParaGuardar({ time, horaTocada, date: fechaAlta, today: dayKey(ahora), now: ahora }) || null,
              accountId: nextAccountId,
            })).then(() => {
              const monto = parsed.value;
              setHecho(`Agregado: ${next || section.name}${monto == null ? " · sin monto" : ` por ${money(monto, { cents: !Number.isInteger(monto) })}`}`);
              setName("");
              setAmount("");
              if (!fixedDate && !fechaTocada && fechaAlta !== date) setDate(fechaAlta);
              if (!horaTocada) setTime(fechaAlta === dayKey() ? localTime() : "");
            }).catch(() => { /* save() enseña el error; se queda lo escrito. */ });
          });
        }}
      >
        <label className="s-field">
          <span>Sección</span>
          <select aria-label="Sección" value={sectionId} disabled={disabled || lock.busy} onChange={(event) => setSectionId(event.target.value)}>
            {SECTIONS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <label className="s-field">
          <span>{section.name}</span>
          <input list={listId} aria-label={section.name} placeholder={section.name} value={name} disabled={disabled || lock.busy} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="s-field">
          <span>Monto</span>
          <input ref={amountRef} aria-label="Monto" placeholder="0.00" inputMode="decimal" value={amount} aria-invalid={Boolean(amountProblem)} aria-describedby={amountProblem?problemId:undefined} disabled={disabled || lock.busy} onChange={(event) => {setAmountProblem("");setAmount(event.target.value);}} />
        </label>
        {amountProblem ? <p id={problemId} className="s-problem" role="alert">{amountProblem}</p> : null}
        {fixedDate ? null : (
          <label className="s-field">
            <span>Fecha</span>
            <input type="date" aria-label="Fecha" value={date} disabled={lock.busy} onChange={(event) => { setDate(event.target.value); setFechaTocada(true); setHoraTocada(false); setTime(event.target.value === state.today ? localTime() : ""); }} />
          </label>
        )}
        <label className="s-field"><span>Hora</span><input type="time" step="1" aria-label="Hora" value={time} disabled={lock.busy} onChange={(e) => { setHoraTocada(true); setTime(e.target.value); }} /></label>
        <label className="s-field">
          <span>Cuenta</span>
          <select aria-label="Cuenta" value={accountId} disabled={disabled || lock.busy} onChange={(event) => setAccountId(event.target.value)}>
            <option value="">Sin cuenta</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}</option>
            ))}
          </select>
        </label>
        <div className="s-actions">
          <BotonAccion type="submit" className="s-primary" ocupado={lock.busy} disabled={disabled}>Agregar</BotonAccion>
        </div>
        <datalist id={listId}>{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
      </form>
      {hecho ? <p className="s-done" role="status">{hecho}</p> : null}
    </section>
  );
}

function Totals({ label, eyebrow, flow, ingreso, gasto, ahorro, extra, items }) {
  const pendientes = importesPendientesHoy(items);
  const provisionales = importesProvisionalesHoy(items);
  return (
    <ExpandableCard className={`s-hero s-mes-hero${flow < 0 ? " is-over" : ""}`} aria-label={label} label="totales del período" summary={<>
      <div className="s-mes-hero-top">
        <div>
          <p className="s-eyebrow">{pendientes || provisionales ? eyebrow.replace(/ · (va bien|en alerta)$/, "") + " · provisional" : eyebrow}</p>
          <p className="s-hero-number">{money(flow)}</p>
          <p className="s-hero-foot">Entra {money(ingreso)} · sale {money(gasto)}</p>
        </div>
        {extra}
      </div>
      <ul className="s-mes-legend s-week-legend">
        <li className="is-ingreso"><span>Ingreso</span><strong>{money(ingreso)}</strong></li>
        <li className="is-variable"><span>Gastos</span><strong>{money(gasto)}</strong></li>
        <li className="is-ahorro"><span>Ahorro</span><strong>{money(ahorro)}</strong></li>
      </ul>
      {pendientes || provisionales ? <p className="s-hint">{[
        pendientes ? (pendientes === 1 ? "1 importe no numérico o sin monto no incluido" : `${pendientes} importes no numéricos o sin monto no incluidos`) : "",
        provisionales ? (provisionales === 1 ? "1 importe legado requiere revisión" : `${provisionales} importes legados requieren revisión`) : "",
      ].filter(Boolean).join(" · ")}.</p> : null}
    </>} details={<LedgerCardDetail rows={items}/>}/>
  );
}

function NoMonths({ title }) {
  return (
    <div className="s-stack s-mes s-week-page">
      <section className="s-card">
        <h2>{title}</h2>
        <p className="s-muted">Todavía no hay meses. <a className="s-link" href="#/plan/mes">Crea uno en Mes →</a></p>
      </section>
    </div>
  );
}

export function SemanaPlan({ state, save, route }) {
  const { all, current, ledger } = resolveMonth(state, route);
  const weekNum = Number(route.split("/")[4]);
  const week = ledger?.weeks?.find((item) => item.week === weekNum);
  const allTxns = useMemo(() => ledger?.transactions || [], [ledger]);
  const items = useMemo(() => week?.items || [], [week]);
  const ledgerState = useLedger(state, items, allTxns);
  const lateral = useEntradaLateral("semana", current ? (current.year * 12 + current.month) * 10 + weekNum : null);

  if (!current || !ledger) return <NoMonths title="Semana" />;
  if (!week) {
    return (
      <div className="s-stack s-mes s-week-page">
        <section className="s-card">
          <h2>Semana no válida</h2>
          <p className="s-muted"><a className="s-link" href={`#/plan/mes/${current.id}`}>Volver a {mesLegible(current.label)} →</a></p>
        </section>
      </div>
    );
  }

  const todayWeek = weekOf(asDate(state.today), current.year, current.month);
  const flowItems = items.filter((txn) => !isTransfer(txn));
  const gasto = week.spent;
  const prev = adjacentLedgerWeek(all, current, week, -1, "#/plan/mes");
  const next = adjacentLedgerWeek(all, current, week, 1, "#/plan/mes");
  const todayHref = ledgerDayHref(all, current, state.today, "#/plan/mes");
  const weekLabel = target => `${target.week}${target.month.id !== current.id ? ` · ${mesLegible(target.month.label)}` : ""}`;
  const fijos = flowItems.filter((txn) => txn.section === "fijo");
  const fijosPaid = fijos.filter((txn) => txn.paid === 1).length;

  return (
    <div className="s-stack s-mes s-week-page" ref={lateral}>
      <section className="s-mes-bar" aria-label="Elegir semana">
        <a className={`s-icon-btn${prev ? "" : " is-off"}`} href={prev?.href} aria-label={prev ? `Semana anterior: ${weekLabel(prev)}` : "No hay semana anterior"} aria-disabled={!prev}>‹</a>
        <div className="s-mes-title">
          <h2>Semana {weekNum}</h2>
          <span className="s-muted">{fechaCorta(week.from)} – {fechaCorta(week.to)}</span>
          {todayWeek === weekNum ? <span className="s-pill is-good">Hoy</span> : null}
        </div>
        <a className={`s-icon-btn${next ? "" : " is-off"}`} href={next?.href} aria-label={next ? `Semana siguiente: ${weekLabel(next)}` : "No hay semana siguiente"} aria-disabled={!next}>›</a>
        <div className="s-mes-bar-actions">
          <a className="s-ghost" href={`#/plan/mes/${current.id}`}>← {mesLegible(current.label)}</a>
        </div>
      </section>

      <nav className="s-seg s-mes-weeks" aria-label="Otras semanas">
        {ledger.weeks.map((item) => (
          <a
            key={item.week}
            className={item.week === weekNum ? "is-on" : ""}
            href={`#/plan/mes/${current.id}/semana/${item.week}`}
            aria-current={item.week === weekNum ? "page" : undefined}
          >
            Semana {item.week}{todayWeek === item.week ? " · hoy" : ""}
            <small>{fechaCorta(item.from)} · {money(item.flow)}</small>
          </a>
        ))}
        {todayHref ? <a href={todayHref}>Hoy<small>ver el día</small></a> : null}
      </nav>

      <Totals
        items={flowItems}
        label="Totales de la semana"
        eyebrow={`Sobrante de la semana · ${week.flow >= 0 ? "va bien" : "en alerta"}`}
        flow={week.flow}
        ingreso={week.ingreso}
        gasto={gasto}
        ahorro={week.ahorro}
        extra={(
          <div className="s-mes-paid">
            <strong>{flowItems.length}</strong>
            <span>{flowItems.length === 1 ? "movimiento en el flujo" : "movimientos en el flujo"}</span>
            {fijos.length ? <small>{fijosPaid} de {fijos.length} fijos pagados</small> : <small>sin contar transferencias</small>}
          </div>
        )}
      />

      <SemanaSinLinea key={`${current.id}-${weekNum}`} state={state} items={items} monthId={current.id} weekNum={weekNum} simple />

      <div className="s-grid-2">
        <AddForm
          key={`${current.id}-${weekNum}`}
          state={state}
          save={save}
          current={current}
          week={weekNum}
          defaultDate={state.today >= week.from && state.today <= week.to ? state.today : week.from}
          guard={ledgerState.guard}
          label="Agregar a la semana"
        />
        <section className="s-card">
          <div className="s-card-head">
            <h3>Vencimientos</h3>
            <a className="s-link" href="#/metas/proximos">Ver próximos →</a>
          </div>
          <div className="s-legacy s-legacy-inline"><DueCalendar state={state} save={save} current={current} week={week} /></div>
        </section>
      </div>

      <Ledger
        state={state}
        save={save}
        items={items}
        ledgerState={ledgerState}
        label="Movimientos de la semana"
        emptyText="Semana vacía. Agrega un movimiento arriba."
        showTransfers
        batchKey={`w${current.id}-${weekNum}`}
      />

      <p className="s-muted s-week-foot">
        <a className="s-link" href={`#/mes/${current.id}/semana/${weekNum}`} data-salir-del-marco="">Vista clásica con paneles movibles →</a>
      </p>
    </div>
  );
}

export function DiaPlan({ state, save, route }) {
  const { all, current, ledger } = resolveMonth(state, route);
  const [dayProblem, setDayProblem] = useState("");
  const day = route.split("/")[4] || state.today;
  const allTxns = useMemo(() => ledger?.transactions || [], [ledger]);
  const items = useMemo(() => allTxns.filter((txn) => txn.date === day && !isTransfer(txn)), [allTxns, day]);
  const ledgerState = useLedger(state, items, allTxns);
  const lateral = useEntradaLateral("dia", asDate(day)?.getTime() ?? null);

  if (!current || !ledger) return <NoMonths title="Día" />;

  const parsed = asDate(day);
  const weekNum = parsed ? weekOf(parsed, current.year, current.month) : 0;
  const outside = !weekNum;
  const effectiveWeek = weekNum || 1;
  const { ingreso, spent: gasto, ahorro, flow } = ledgerFlowTotals(items);
  const hrefFor = date => ledgerDayHref(all,current,date,"#/plan/mes");
  const prevHref = shiftedLedgerDayHref(all,current,day,-1,"#/plan/mes");
  const nextHref = shiftedLedgerDayHref(all,current,day,1,"#/plan/mes");
  const todayHref = hrefFor(state.today);
  const chooseDay = event => {
    if (!event.target.value) return;
    const href=hrefFor(event.target.value);
    if (!href) { setDayProblem("No hay un mes creado para esa fecha. Puedes crearlo en Mes."); return; }
    setDayProblem(""); window.location.hash=href;
  };

  return (
    <div className="s-stack s-mes s-week-page" ref={lateral}>
      <section className="s-mes-bar" aria-label="Elegir día">
        <a className={`s-icon-btn${prevHref ? "" : " is-off"}`} href={prevHref || undefined} aria-disabled={!prevHref} aria-label="Día anterior">‹</a>
        <div className="s-mes-title">
          <h2>{fecha(day)}</h2>
          <span className={`s-pill ${outside ? "is-warn" : "is-good"}`}>{outside ? "Fuera del mes" : `Semana ${effectiveWeek}`}</span>
        </div>
        <a className={`s-icon-btn${nextHref ? "" : " is-off"}`} href={nextHref || undefined} aria-disabled={!nextHref} aria-label="Día siguiente">›</a>
        <input
          type="date"
          aria-label="Cambiar día"
          value={day}
          onChange={chooseDay}
        />
        <div className="s-mes-bar-actions">
          {!outside ? <a className="s-ghost" href={`#/plan/mes/${current.id}/semana/${effectiveWeek}`}>Ver semana {effectiveWeek}</a> : null}
          {todayHref && (day !== state.today || outside) ? <a className="s-ghost" href={todayHref}>Hoy</a> : null}
          <a className="s-ghost" href={`#/plan/mes/${current.id}`}>← {mesLegible(current.label)}</a>
        </div>
      </section>

      {dayProblem ? <p className="s-problem" role="alert">{dayProblem}</p> : null}
      <Totals
        items={items}
        label="Totales del día"
        eyebrow={day === state.today ? "Neto de hoy" : "Neto del día"}
        flow={flow}
        ingreso={ingreso}
        gasto={gasto}
        ahorro={ahorro}
        extra={(
          <div className="s-mes-paid">
            <strong>{items.length}</strong>
            <span>{items.length === 1 ? "movimiento" : "movimientos"}</span>
            <small>sin contar transferencias</small>
          </div>
        )}
      />

      <AddForm
        key={`${current.id}-${day}`}
        state={state}
        save={save}
        current={current}
        week={effectiveWeek}
        fixedDate={day}
        disabled={outside}
        guard={ledgerState.guard}
        label="Agregar al día"
      />

      <Ledger
        state={state}
        save={save}
        items={items}
        ledgerState={ledgerState}
        label="Movimientos del día"
        emptyText="Día vacío. Agrega un movimiento arriba."
        batchKey={`d${current.id}-${day}`}
      />

      <p className="s-muted s-week-foot">
        <a className="s-link" href={`#/mes/${current.id}/dia/${day}`} data-salir-del-marco="">Vista clásica con paneles movibles →</a>
      </p>
    </div>
  );
}
