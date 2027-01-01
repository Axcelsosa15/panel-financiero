import { useEffect, useRef } from "react";
import { scheduleLedgerSearchReveal } from "./ledgerFocus.js";
import { SECTIONS, TRANSFER_SECTION } from "./ledgerSections";
import { emptyLedgerFilter, ledgerFilterIsActive, ledgerMethods, ledgerMonths } from "./ledgerFilter";

const SECTION_CHIPS = [{ id: "all", title: "Todas" }, ...SECTIONS, TRANSFER_SECTION];

/**
 * Search + section chips + bulk bar for ledger pages.
 * Listens for `panel:focus-ledger-search` (shortcut `f` from App).
 * `advanced` enciende el panel combinable de Movimientos; Mes/Semana/Día no lo pasan.
 */
export default function LedgerTools({
  query,
  onQueryChange,
  sectionId,
  onSectionChange,
  selectedCount = 0,
  visibleCount = 0,
  onSelectAll,
  onClearSelection,
  onBulkDelete,
  onBulkMarkPaid,
  canMarkPaid = false,
  placeholder = "Buscar movimientos…",
  advanced = null,
}) {
  const inputRef = useRef(null);
  const pendingReveal = useRef(null);
  const reveal = (node, direction = "both") => {
    pendingReveal.current?.();
    pendingReveal.current = scheduleLedgerSearchReveal(node, direction);
  };

  useEffect(() => {
    const onFocus = () => {
      inputRef.current?.focus();
      inputRef.current?.select?.();
      pendingReveal.current?.();
      pendingReveal.current = scheduleLedgerSearchReveal(inputRef.current, "both");
    };
    window.addEventListener("panel:focus-ledger-search", onFocus);
    return () => {
      window.removeEventListener("panel:focus-ledger-search", onFocus);
      pendingReveal.current?.();
    };
  }, []);

  const filter = advanced?.filter || emptyLedgerFilter();
  const setFilter = advanced?.onFilterChange;
  const months = advanced ? ledgerMonths(advanced.state) : [];
  const methods = advanced ? ledgerMethods(advanced.txns) : [];
  const methodSelected = filter.methodLiteral || !["all", "none"].includes(filter.method)
    ? `method:${filter.method}` : filter.method;
  const methodOptions = methods.includes(filter.method) || !methodSelected.startsWith("method:")
    ? methods : [...methods, filter.method];
  const accounts = advanced?.state?.accounts?.rows || [];

  return (
    <div className="ledger-tools">
      <div className="ledger-tools-row">
        <input
          ref={inputRef}
          className="edit ledger-search"
          type="search"
          aria-label="Buscar movimientos"
          placeholder={placeholder}
          value={query}
          onFocus={(event) => reveal(event.currentTarget)}
          onBlur={() => pendingReveal.current?.()}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        <span className="hint ledger-search-hint">
          <kbd className="kbd">f</kbd> buscar
        </span>
      </div>
      <div className="filter-chips" role="group" aria-label="Filtrar por sección">
        {SECTION_CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={sectionId === chip.id ? "chip is-active" : "chip"}
            aria-pressed={sectionId === chip.id}
            onClick={() => onSectionChange(chip.id)}
          >
            {chip.title}
          </button>
        ))}
      </div>
      {advanced && setFilter ? (
        <div className="ledger-filter-grid" role="group" aria-label="Filtros combinables">
          <label>
            Desde el mes
            <select
              className="edit"
              aria-label="Desde el mes"
              value={filter.fromMonthId ?? ""}
              onChange={(event) => setFilter({ ...filter, fromMonthId: event.target.value ? Number(event.target.value) : null })}
            >
              <option value="">Cualquiera</option>
              {months.map((month) => <option key={month.id} value={month.id}>{month.label}</option>)}
            </select>
          </label>
          <label>
            Hasta el mes
            <select
              className="edit"
              aria-label="Hasta el mes"
              value={filter.toMonthId ?? ""}
              onChange={(event) => setFilter({ ...filter, toMonthId: event.target.value ? Number(event.target.value) : null })}
            >
              <option value="">Cualquiera</option>
              {months.map((month) => <option key={month.id} value={month.id}>{month.label}</option>)}
            </select>
          </label>
          <label>
            Cuenta
            <select
              className="edit"
              aria-label="Filtrar por cuenta"
              onFocus={(event) => reveal(event.currentTarget, "both")}
              onBlur={() => pendingReveal.current?.()}
              value={filter.accountId}
              onChange={(event) => {
                const value = event.target.value;
                setFilter({ ...filter, accountId: value === "all" || value === "none" ? value : Number(value) });
              }}
            >
              <option value="all">Todas</option>
              <option value="none">Sin cuenta</option>
              {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
          </label>
          <label>
            Método
            <select
              className="edit"
              aria-label="Filtrar por método"
              value={methodSelected}
              onChange={(event) => {
                const choice = event.target.value;
                const literal = choice.startsWith("method:");
                const method = literal ? choice.slice(7) : choice;
                setFilter({ ...filter, method, methodLiteral: literal && ["all", "none"].includes(method) });
              }}
            >
              <option value="all">Todos</option>
              <option value="none">Sin método</option>
              {methodOptions.map((method) => <option key={method} value={`method:${method}`}>{methods.includes(method) ? method : `${method} (no disponible)`}</option>)}
            </select>
          </label>
          <label>
            Monto mínimo
            <input
              className="edit"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              aria-label="Monto mínimo"
              placeholder="Sin mínimo"
              value={filter.minAmount ?? ""}
              onChange={(event) => setFilter({ ...filter, minAmount: event.target.value === "" ? null : event.target.value })}
            />
          </label>
          <label>
            Monto máximo
            <input
              className="edit"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              aria-label="Monto máximo"
              placeholder="Sin máximo"
              value={filter.maxAmount ?? ""}
              onChange={(event) => setFilter({ ...filter, maxAmount: event.target.value === "" ? null : event.target.value })}
            />
          </label>
          <label>
            Pagado
            <select
              className="edit"
              aria-label="Filtrar por pagado"
              value={filter.paid}
              onChange={(event) => setFilter({ ...filter, paid: event.target.value })}
            >
              <option value="all">Todos</option>
              <option value="paid">Pagados</option>
              <option value="pending">Pendientes</option>
            </select>
          </label>
          <label>
            Avisos
            <select
              className="edit"
              aria-label="Filtrar por avisos"
              value={filter.avisos}
              onChange={(event) => setFilter({ ...filter, avisos: event.target.value })}
            >
              <option value="all">Todos</option>
              <option value="with">Con avisos</option>
              <option value="without">Sin avisos</option>
            </select>
          </label>
          {ledgerFilterIsActive({ ...filter, query, sectionId }) ? (
            <div className="ledger-filter-actions">
              <button type="button" className="ghost" onClick={() => advanced.onClear?.()}>
                Quitar filtros
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {selectedCount > 0 ? (
        <div className="bulk-bar" role="region" aria-label="Acciones en lote">
          <span className="bulk-count">
            {selectedCount} seleccionado{selectedCount === 1 ? "" : "s"}
            {visibleCount ? ` de ${visibleCount}` : ""}
          </span>
          <button type="button" className="ghost" onClick={onSelectAll}>
            Todos visibles
          </button>
          <button type="button" className="ghost" onClick={onClearSelection}>
            Limpiar
          </button>
          {canMarkPaid ? (
            <button type="button" className="ghost" onClick={onBulkMarkPaid}>
              Marcar pagado
            </button>
          ) : null}
          <button type="button" className="danger" onClick={onBulkDelete}>
            Quitar
          </button>
        </div>
      ) : null}
    </div>
  );
}
