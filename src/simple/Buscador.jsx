import { useEffect, useMemo, useRef, useState } from "react";
import { buildDataIndex, buildSearchIndex, searchPanel } from "./buscador.js";
import { hrefOf } from "./routes.js";
import { accionDeBusqueda, buscaDescargaRespaldo } from "./buscadorAcciones.js";
import { activeModal, isComposingKey } from "../master/modalKeyboard.js";
import {useDialogFocusTrap} from "../master/useDialogFocusTrap.js";

/**
 * Buscador del diseño nuevo (arquitectura de información, cambio B).
 *
 * Se abre con la lupa de la cabecera (también en el iPhone), con Ctrl+K / ⌘K
 * o con «/» cuando no estás escribiendo en un campo. Encuentra cualquiera de
 * las 32 pantallas y, con texto, los movimientos, deudas, cuentas, categorías,
 * gastos planeados y metas. Tocar un dato abre ese registro para verlo o
 * editarlo. Solo navega: no escribe nada.
 */
export function useBuscadorAtajo(setOpen) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || isComposingKey(event)) return;
      const key = event.key?.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();
        const dialog = activeModal();
        // Match Ctrl/⌘K in the complete layout: toggle the active search,
        // but never cover a different editor or native detail dialog.
        if (!dialog) setOpen(true);
        else if (dialog.matches(".s-search")) setOpen(false);
        return;
      }
      if (key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const typing = target instanceof HTMLElement
        && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName));
      if (typing || activeModal()) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
}

export default function Buscador({ onClose, state = null, onAccion = null, onDownloadBackup = null }) {
  const index = useMemo(() => buildSearchIndex(), []);
  const dataIndex = useMemo(() => buildDataIndex(state), [state]);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const inputRef = useRef(null);
  const dialogRef=useRef(null);
  useDialogFocusTrap(true,dialogRef,{ onEscape: onClose });
  const [kind, setKind] = useState("");
  const [limit, setLimit] = useState(6);
  const listRef = useRef(null);
  const found = useMemo(() => searchPanel(index, dataIndex, query,
    query.trim() ? { perGroup: Infinity, screens: Infinity } : undefined
  ), [index, dataIndex, query]);
  // «anotar 12 comida» o «pagar Discover»: una acción arriba que abre el + lleno.
  const accion = useMemo(() => (onAccion ? accionDeBusqueda(query, state) : null), [onAccion, query, state]);
  const backup = typeof onDownloadBackup === "function" && buscaDescargaRespaldo(query);
  const actionItems = [...(accion ? [{ id: "accion", label: accion.label, where: accion.detail, accion }] : []),
    ...(backup ? [{ id: "backup", label: "Descargar respaldo (JSON)", where: "Copia de tus datos", download: true }] : [])];
  // Like the complete palette, a live refresh can remove a filtered group.
  // Return to all instead of showing an empty list with a vanished filter.
  const selectedKind = found.groups.some(group => group.kind === kind) ? kind : "";
  const accionGrupo = actionItems.length && !selectedKind ? [{ kind: "accion", label: "Acción", items: actionItems }] : [];
  const matches = [...accionGrupo, ...(selectedKind ? found.groups.filter(group => group.kind === selectedKind) : found.groups)];
  const total = matches.reduce((sum, group) => sum + group.items.length, 0);
  const groups = matches.map(group => ({
    ...group,
    items: group.items.slice(0, group.kind === "pantalla" ? Math.max(8, limit) : limit),
  }));
  const results = groups.flatMap(group => group.items);
  const positions = new Map(results.map((item, i) => [item.id, i]));
  // A new query (null) starts with its first result as usual. If the
  // current record disappears, do not substitute a different result for Enter.
  // An empty ID requires the user to choose again, even if that record returns.
  const active = selectedId === null ? (results.length ? 0 : -1) : (positions.get(selectedId) ?? -1);
  const resetResults = (filter) => {
    setKind(filter);
    setLimit(6);
    setSelectedId(null);
    if (listRef.current) listRef.current.scrollTop = 0;
  };

  useEffect(() => {
    const id = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => {
      window.cancelAnimationFrame(id);
    };
  }, []);

  const activeId = results[active]?.id;
  useEffect(() => {
    if (kind && !selectedKind) setKind("");
  }, [kind, selectedKind]);
  useEffect(() => {
    if (selectedId === null && activeId) setSelectedId(activeId);
    else if (selectedId && !activeId) setSelectedId("");
  }, [activeId, selectedId]);
  useEffect(() => {
    if (activeId) document.getElementById(`s-search-${activeId}`)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const go = (item) => {
    if (!item) return;
    onClose();
    if (item.download) { onDownloadBackup?.(); return; }
    if (item.accion) { onAccion?.(item.accion.prefill); return; }
    window.location.hash = hrefOf(item.path);
  };

  const onKeyDown = (event) => {
    if (event.defaultPrevented || isComposingKey(event)) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (results.length) setSelectedId(results[Math.min(active + 1, results.length - 1)].id);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length) setSelectedId(results[Math.max(active - 1, 0)].id);
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(results[active]);
    }
  };

  return (
    <div className="s-sheet-backdrop s-search-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialogRef} className="s-sheet s-search" style={{ maxHeight: "min(80dvh, 720px)", gridTemplateRows: query.trim() && found.flat.length ? "auto auto auto minmax(0, 1fr)" : "auto auto auto" }} role="dialog" aria-modal="true" aria-labelledby="s-search-title">
        <header className="s-card-head">
          <h2 id="s-search-title">Buscar en el panel</h2>
          <button type="button" className="s-icon" onClick={onClose} aria-label="Cerrar">×</button>
        </header>
        <input
          ref={inputRef}
          className="s-input s-search-input"
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); resetResults(""); }}
          placeholder="Movimiento, monto, marzo, liquidez…"
          aria-label="Buscar una pantalla"
          role="combobox" aria-autocomplete="list" aria-expanded={results.length>0}
          aria-controls={results.length?"s-search-results":undefined}
          aria-activedescendant={results[active] ? `s-search-${results[active].id}` : undefined}
          onKeyDown={onKeyDown}
          autoComplete="off"
          enterKeyHint="go"
        />
        {query.trim() && found.flat.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <select className="s-input" aria-label="Filtrar por tipo" value={selectedKind}
              style={{ flex: "1 1 160px", minWidth: 0, minHeight: 44, fontSize: "1rem" }}
              onChange={event => { resetResults(event.target.value); inputRef.current?.focus({ preventScroll: true }); }}>
              <option value="">Todos ({found.flat.length + actionItems.length})</option>
              {found.groups.map(group => (
                <option key={group.kind} value={group.kind}>{group.label} ({group.items.length})</option>
              ))}
            </select>
            <span className="s-muted" role="status">{results.length} de {total}{active < 0 && results.length > 0 ? " · Selecciona otro resultado" : ""}</span>
          </div>
        )}
        {results.length ? (
          <ul ref={listRef} style={{ overflowY: "auto", overscrollBehavior: "contain", minHeight: "min(120px, 24dvh)" }} id="s-search-results" className="s-search-results" role="listbox" aria-label="Resultados">
            {groups.map((group) => (
              <li key={group.kind} className="s-search-group-wrap" role="presentation">
                {query.trim() ? <div className="s-search-group">{group.label}</div> : null}
                {group.items.map((item) => {
                  const i = positions.get(item.id);
                  const detail = [item.amountText, item.dateText, item.where].filter(Boolean).join(" · ");
                  return (
                    <div key={item.id} id={`s-search-${item.id}`} role="option" aria-selected={i === active}>
                      <a
                        href={item.accion || item.download ? "#" : hrefOf(item.path)} tabIndex={-1}
                        className={i === active ? "is-on" : ""}
                        onClick={(event) => { event.preventDefault(); go(item); }}
                        onMouseMove={event => { if (event.movementX || event.movementY) setSelectedId(item.id); }}
                      >
                        <strong>{item.label}</strong>
                        <span className="s-muted">{detail}</span>
                      </a>
                    </div>
                  );
                })}
              </li>
            ))}
          </ul>
        ) : (
          <p className="s-muted s-search-empty" style={{ overflowWrap: "anywhere" }}>No encontré nada con «{query}». Prueba con un nombre, un monto o un mes.</p>
        )}
        {results.length < total && (
          <button type="button" className="s-input" style={{ minHeight: 44 }}
            onClick={() => setLimit(value => value + 20)}>
            Mostrar más resultados
          </button>
        )}
      </div>
    </div>
  );
}
