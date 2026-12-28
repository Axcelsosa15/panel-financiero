import { useEffect, useMemo, useRef, useState } from "react";
import { buildCommandItems, commandMatches, visibleCommandResults } from "./commandItems";
import { isComposingKey } from "./master/modalKeyboard.js";
import {useDialogFocusTrap} from "./master/useDialogFocusTrap.js";
import {buildDataIndex} from "./simple/buscador.js";
import "./commandPalette.css";

export default function CommandPalette({
  open,
  onClose,
  state,
  route = "/",
  immersive=false,
  onOpenQuickAdd,
  onToggleDensity,
  onToggleShell,
  onToggleSide,
  onDownloadBackup,
  density,
  shellCollapsed = false,
  sideCollapsed = false,
}) {
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState(null);
  const [kind, setKind] = useState("");
  const [limit, setLimit] = useState(6);
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  const listRef = useRef(null);
  useDialogFocusTrap(open,dialogRef,{ onEscape: onClose });

  const items = useMemo(
    () => buildCommandItems({
      state,
      route,
      immersive,
      onOpenQuickAdd,
      onToggleDensity,
      onToggleShell,
      onToggleSide,
      onDownloadBackup,
      density,
      shellCollapsed,
      sideCollapsed,
    }),
    [
      state,
      route,
      immersive,
      onOpenQuickAdd,
      onToggleDensity,
      onToggleShell,
      onToggleSide,
      onDownloadBackup,
      density,
      shellCollapsed,
      sideCollapsed,
    ],
  );
  const indexing=Boolean(open&&query.trim());
  const dataIndex=useMemo(()=>indexing?buildDataIndex(state):null,[indexing,state]);
  const matches = useMemo(() => open ? commandMatches(items, state, query, dataIndex) : { pages: [], groups: [] }, [open, items, state, query, dataIndex]);
  // A live state refresh may remove a filtered group. Return to all rather
  // than showing an empty result set under a filter that no longer exists.
  const selectedKind = matches.groups.some(group => group.kind === kind) ? kind : "";
  const {items: filtered, total} = useMemo(() => visibleCommandResults(matches, { kind: selectedKind, limit, immersive }), [matches, selectedKind, limit, immersive]);
  // Match the daily search: null chooses the first result only for a new
  // query. A vanished selection stays empty until the user chooses again.
  const active = activeId === null ? (filtered.length ? 0 : -1) : filtered.findIndex(item => item.id === activeId);
  const chosenId = filtered[active]?.id;
  useEffect(() => {
    if (kind && !selectedKind) setKind("");
  }, [kind, selectedKind]);
  useEffect(() => {
    if (activeId === null && chosenId) setActiveId(chosenId);
    else if (activeId && !chosenId) setActiveId("");
  }, [activeId, chosenId]);

  function resetResults(nextKind = "") {
    setKind(nextKind);
    setLimit(6);
    setActiveId(null);
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  useEffect(() => {
    if (!open) return undefined;
    setQuery("");
    setKind("");
    setLimit(6);
    setActiveId(null);
    if (listRef.current) listRef.current.scrollTop = 0;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(id);
    };
  }, [open]);

  useEffect(()=>{if(open&&chosenId)document.getElementById(`cmd-option-${chosenId}`)?.scrollIntoView({block:"nearest"});},[open,chosenId]);
  if (!open) return null;

  function runItem(item) {
    if (!item) return;
    onClose();
    // Let the dialog unmount before hash / focus changes.
    window.setTimeout(() => item.run(), 0);
  }

  function onInputKeyDown(event) {
    if (event.defaultPrevented || isComposingKey(event)) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length) setActiveId(filtered[Math.min(active + 1, filtered.length - 1)].id);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length) setActiveId(filtered[Math.max(0, active - 1)].id);
    } else if (event.key === "Enter") {
      event.preventDefault();
      runItem(filtered[active]);
    }
  }

  let lastGroup = null;

  return (
    <div className="cmd-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div
        ref={dialogRef}
        className="cmd-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Salto rápido"
      >
        <div className="cmd-search-head"><input
          ref={inputRef}
          className="cmd-input"
          type="search"
          placeholder="Página, movimiento, monto, marzo…"
          aria-label="Buscar comando"
          role="combobox" aria-autocomplete="list" aria-expanded={filtered.length>0}
          aria-controls="cmd-results" aria-activedescendant={chosenId?`cmd-option-${chosenId}`:undefined}
          value={query}
          onChange={(event) => { setQuery(event.target.value); resetResults(); }}
          onKeyDown={onInputKeyDown}
        /><button type="button" className="ghost cmd-close" aria-label="Cerrar salto rápido" onClick={onClose}>×</button></div>
        {query.trim() && matches.groups.length > 0 && (
          <div className="cmd-result-controls">
            <select aria-label="Filtrar por tipo de resultado" value={selectedKind} onChange={event => { resetResults(event.target.value); inputRef.current?.focus({ preventScroll: true }); }}>
              <option value="">Todos ({matches.pages.length + matches.groups.reduce((sum, group) => sum + group.entries.length, 0)})</option>
              {matches.groups.map(group => <option key={group.kind} value={group.kind}>{group.label} ({group.entries.length})</option>)}
            </select>
            <span role="status">{filtered.length} de {total}{active < 0 && filtered.length > 0 ? " · Selecciona otro resultado" : ""}</span>
          </div>
        )}
        {active < 0 && filtered.length > 0 && !matches.groups.length && <p className="cmd-footer" role="status">Selecciona otro resultado</p>}
        <ul ref={listRef} id="cmd-results" className="cmd-list" role="listbox" aria-label="Resultados">
          {filtered.length === 0 ? (
            <li className="cmd-empty" role="presentation">Sin coincidencias. Prueba “deudas”, “45.20” o “marzo”.</li>
          ) : (
            filtered.map((item, index) => {
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              return (
                <li key={item.id} role="presentation">
                  {showGroup ? <div className="cmd-group">{item.group}</div> : null}
                  <button
                    type="button"
                    role="option" id={`cmd-option-${item.id}`} tabIndex={-1}
                    aria-selected={index === active}
                    className={index === active ? "cmd-item is-active" : "cmd-item"}
                    onMouseMove={event => { if (event.movementX || event.movementY) setActiveId(item.id); }}
                    onClick={() => runItem(item)}
                  >
                    <span className="cmd-item-label">{item.label}</span>
                    {item.hint ? <span className="cmd-item-hint">{item.hint}</span> : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
        {filtered.length < total && (
          <button type="button" className="cmd-show-more" onClick={() => {
            // The current ID (or invalidated selection) survives expansion.
            setLimit(value => value + 20);
            inputRef.current?.focus({ preventScroll: true });
          }}>Mostrar más resultados</button>
        )}
        <p className="cmd-footer">
          <kbd>↑</kbd><kbd>↓</kbd> mover · <kbd>Enter</kbd> abrir · <kbd>Esc</kbd> cerrar ·{" "}
          <kbd>Ctrl</kbd>/<kbd>⌘</kbd><kbd>K</kbd> o <kbd>/</kbd>
        </p>
      </div>
    </div>
  );
}
