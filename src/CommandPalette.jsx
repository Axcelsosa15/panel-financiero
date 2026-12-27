import { useEffect, useMemo, useRef, useState } from "react";
import { buildCommandItems, commandResults } from "./commandItems";
import {useDialogFocusTrap} from "./master/useDialogFocusTrap.js";
import {buildDataIndex} from "./simple/buscador.js";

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
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  useDialogFocusTrap(open,dialogRef);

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
  const filtered = useMemo(() => open?commandResults(items,state,query,dataIndex,immersive):[],[open,items,state,query,dataIndex,immersive]);

  useEffect(() => {
    if (!open) return undefined;
    setQuery("");
    setActive(0);
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(id);
    };
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(()=>{if(open&&filtered[active])document.getElementById(`cmd-option-${active}`)?.scrollIntoView({block:"nearest"});},[open,active,filtered]);
  if (!open) return null;

  function runItem(item) {
    if (!item) return;
    onClose();
    // Let the dialog unmount before hash / focus changes.
    window.setTimeout(() => item.run(), 0);
  }

  function onInputKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, Math.max(0, filtered.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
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
          aria-controls="cmd-results" aria-activedescendant={filtered[active]?`cmd-option-${active}`:undefined}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onInputKeyDown}
        /><button type="button" className="ghost cmd-close" aria-label="Cerrar salto rápido" onClick={onClose}>×</button></div>
        <ul id="cmd-results" className="cmd-list" role="listbox" aria-label="Resultados">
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
                    role="option" id={`cmd-option-${index}`} tabIndex={-1}
                    aria-selected={index === active}
                    className={index === active ? "cmd-item is-active" : "cmd-item"}
                    onMouseEnter={() => setActive(index)}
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
        <p className="cmd-footer">
          <kbd>↑</kbd><kbd>↓</kbd> mover · <kbd>Enter</kbd> abrir · <kbd>Esc</kbd> cerrar ·{" "}
          <kbd>Ctrl</kbd>/<kbd>⌘</kbd><kbd>K</kbd> o <kbd>/</kbd>
        </p>
      </div>
    </div>
  );
}
