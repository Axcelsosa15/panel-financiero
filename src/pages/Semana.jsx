import { useMemo, useState } from "react";
import { api } from "../api";
import { fechaCorta, money } from "../format";
import { Edit } from "../ui";
import { SECTIONS, resolveMonth, sectionOptions } from "../ledgerSections";
import { clearSelection, filterTxns, toggleId } from "../ledgerFilter";
import LedgerTools from "../LedgerTools";
import { mesDoubleCountConfirmMessage, nameHasManualPayment } from "../../server/validation.js";

export default function Semana({ state, save, route }) {
  const { current, ledger } = resolveMonth(state, route);
  const weekNum = Number(route.split("/")[4]);
  const [sectionId, setSectionId] = useState("variable");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(state.today || "");
  const [query, setQuery] = useState("");
  const [filterSection, setFilterSection] = useState("all");
  const [selected, setSelected] = useState(() => clearSelection());

  const week = ledger?.weeks?.find((item) => item.week === weekNum);
  const flowItems = useMemo(
    () => (week?.items || []).filter((txn) => txn.section !== "transferencia" && !txn.transferGroupId),
    [week],
  );
  const visible = useMemo(
    () => filterTxns(flowItems, { query, sectionId: filterSection }),
    [flowItems, query, filterSection],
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

  if (!current || !ledger) {
    return (
      <main className="tower semana-tower">
        <header className="tower-head">
          <div>
            <p className="tower-eyebrow">Flujo · torre</p>
            <h1>Semana</h1>
          </div>
          <p className="sub tower-brief">No hay meses. Crea uno en <a href="#/mes">Mes</a>.</p>
        </header>
      </main>
    );
  }
  if (![1, 2, 3, 4].includes(weekNum) || !week) {
    return (
      <main className="tower semana-tower">
        <header className="tower-head">
          <div>
            <p className="tower-eyebrow">Flujo · torre</p>
            <h1>Semana</h1>
          </div>
          <p className="sub tower-brief">Semana no válida. <a href={`#/mes/${current.id}`}>Volver al mes</a></p>
        </header>
      </main>
    );
  }

  async function bulkDelete() {
    if (!selectedVisible.length) return;
    if (!window.confirm(`¿Quitar ${selectedVisible.length} movimiento(s)?`)) return;
    await save(async () => {
      for (const id of selectedVisible) await api.deleteTxn(id);
    });
    setSelected(clearSelection());
  }

  async function bulkMarkPaid() {
    const fijoIds = selectedVisible.filter((id) => flowItems.find((row) => row.id === id)?.section === "fijo");
    if (!fijoIds.length) return;
    await save(async () => {
      for (const id of fijoIds) await api.patchTxn(id, { paid: true });
    });
    setSelected(clearSelection());
  }

  const weekSpend = week.fijo + week.variable + week.deuda;

  return (
    <main className="tower semana-tower">
      <header className="tower-head">
        <div className="toolbar" style={{ margin: 0, width: "100%" }}>
          <div>
            <p className="tower-eyebrow">Flujo · torre</p>
            <h1 style={{ margin: 0 }}>Semana {weekNum}</h1>
          </div>
          <a className="button ghost" href={`#/mes/${current.id}`}>← {current.label}</a>
        </div>
        <p className="sub tower-brief">
          {fechaCorta(week.from)} – {fechaCorta(week.to)}
        </p>
      </header>

      <nav className="month-row" aria-label="Otras semanas">
        {[1, 2, 3, 4].map((num) => (
          <a
            key={num}
            className={num === weekNum ? "button" : "button ghost"}
            href={`#/mes/${current.id}/semana/${num}`}
            aria-current={num === weekNum ? "page" : undefined}
          >
            Semana {num}
          </a>
        ))}
        <a className="button ghost" href={`#/mes/${current.id}/dia/${state.today}`}>Hoy</a>
      </nav>

      <section className="ops-strip ops-strip-compact" aria-label="Totales de la semana">
        <article className="ops-cell">
          <div className="ops-label">Ingreso</div>
          <div className="ops-value">{money(week.ingreso)}</div>
          <div className="ops-meta">{flowItems.length} movimiento(s)</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Gastos</div>
          <div className="ops-value">{money(weekSpend)}</div>
          <div className="ops-meta">Fijos + vars + deudas</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Ahorro</div>
          <div className="ops-value">{money(week.ahorro)}</div>
          <div className="ops-meta">Ledger semana</div>
        </article>
        <article className={`ops-cell ${week.flow >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Sobrante</div>
          <div className="ops-value">{money(week.flow)}</div>
          <div className="ops-meta">Sin transferencias</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado de la semana">
        <span className={`traffic-chip ${week.flow >= 0 ? "traffic-ok" : "traffic-warn"}`}>
          Flujo {week.flow >= 0 ? "OK" : "alerta"}
        </span>
        <span className="traffic-chip">Semana {weekNum}/4</span>
        {filtering ? <span className="traffic-chip traffic-warn">Filtro activo</span> : null}
      </section>

      <h2>Agregar movimiento</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          save(() => api.createTxn({
            monthId: current.id,
            week: weekNum,
            section: sectionId,
            name: name.trim() || null,
            amount: amount === "" ? null : amount,
            date: date || null,
          })).then(() => {
            setName("");
            setAmount("");
          }).catch(() => {});
        }}
      >
        <select className="edit" aria-label="Sección" value={sectionId} onChange={(event) => setSectionId(event.target.value)}>
          {SECTIONS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <input className="edit grow" list="semana-names" aria-label={section.name} placeholder={section.name} value={name} onChange={(event) => setName(event.target.value)} />
        <input className="edit" aria-label="Monto" placeholder="Monto" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
        <input className="edit" type="date" aria-label="Fecha" value={date} onChange={(event) => setDate(event.target.value)} />
        <button type="submit">Agregar</button>
        <datalist id="semana-names">{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
      </form>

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
      {flowItems.length === 0 ? (
        <p className="hint">Semana vacía. Agrega un movimiento arriba.</p>
      ) : visible.length === 0 ? (
        <p className="hint">Sin coincidencias.</p>
      ) : (
        SECTIONS.map((sec) => {
          if (filterSection !== "all" && filterSection !== sec.id) return null;
          const rows = visible.filter((txn) => txn.section === sec.id);
          if (!rows.length) return null;
          const listId = `sem-${sec.id}`;
          return (
            <div className="block" key={sec.id}>
              <h4>{sec.title}</h4>
              {rows.map((txn) => (
                <div className={sec.id === "fijo" ? "txn fijo has-select" : "txn has-select"} key={txn.id}>
                  <label className="txn-select check">
                    <input
                      type="checkbox"
                      checked={selected.has(txn.id)}
                      aria-label={`Seleccionar ${txn.name || sec.title}`}
                      onChange={() => setSelected((prev) => toggleId(prev, txn.id))}
                    />
                  </label>
                  <Edit
                    label={sec.name}
                    list={listId}
                    placeholder={sec.name}
                    value={txn.name}
                    onSave={async (value) => {
                      const next = String(value || "").trim();
                      if (next && nameHasManualPayment(state.manualPayments, next)) {
                        if (!window.confirm(mesDoubleCountConfirmMessage(next))) throw new Error("cancelado");
                      }
                      await save(() => api.patchTxn(txn.id, { name: value }));
                    }}
                  />
                  <input className="edit" type="date" aria-label="Fecha" value={txn.date || ""} onChange={(event) => save(() => api.patchTxn(txn.id, { date: event.target.value }))} />
                  <Edit kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => save(() => api.patchTxn(txn.id, { amount: value }))} />
                  {sec.id === "fijo" ? (
                    <label className="check"><input type="checkbox" checked={txn.paid === 1} onChange={(event) => save(() => api.patchTxn(txn.id, { paid: event.target.checked }))} /> Pagado</label>
                  ) : null}
                  <Edit label="Notas" placeholder="Notas" value={txn.notes} onSave={(value) => save(() => api.patchTxn(txn.id, { notes: value }))} />
                  <Edit label="Método" list="pay-methods-semana" placeholder="Método" value={txn.method} onSave={(value) => save(() => api.patchTxn(txn.id, { method: value }))} />
                  <button
                    className="danger"
                    type="button"
                    onClick={() => {
                      if (window.confirm("¿Quitar este movimiento?")) save(() => api.deleteTxn(txn.id));
                    }}
                  >
                    Quitar
                  </button>
                </div>
              ))}
              <datalist id={listId}>{sectionOptions(state, sec).map((option) => <option key={option} value={option} />)}</datalist>
            </div>
          );
        })
      )}
      {filtering ? (
        <p className="hint">
          <button type="button" className="ghost" onClick={() => { setQuery(""); setFilterSection("all"); }}>Quitar filtros</button>
        </p>
      ) : null}
      <datalist id="pay-methods-semana">{methods.map((method) => <option key={method} value={method} />)}</datalist>
    </main>
  );
}
