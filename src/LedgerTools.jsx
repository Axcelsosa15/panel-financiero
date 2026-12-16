import { useEffect, useRef } from "react";
import { SECTIONS, TRANSFER_SECTION } from "./ledgerSections";

const SECTION_CHIPS = [{ id: "all", title: "Todas" }, ...SECTIONS, TRANSFER_SECTION];

/**
 * Search + section chips + bulk bar for ledger pages.
 * Listens for `panel:focus-ledger-search` (shortcut `f` from App).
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
}) {
  const inputRef = useRef(null);

  useEffect(() => {
    const onFocus = () => {
      inputRef.current?.focus();
      inputRef.current?.select?.();
    };
    window.addEventListener("panel:focus-ledger-search", onFocus);
    return () => window.removeEventListener("panel:focus-ledger-search", onFocus);
  }, []);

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
