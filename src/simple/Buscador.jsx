import { useEffect, useMemo, useRef, useState } from "react";
import { buildDataIndex, buildSearchIndex, searchPanel } from "./buscador.js";
import { hrefOf } from "./routes.js";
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
      const key = event.key?.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();
        setOpen(true);
        return;
      }
      if (key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const typing = target instanceof HTMLElement
        && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName));
      if (typing) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
}

export default function Buscador({ onClose, state = null }) {
  const index = useMemo(() => buildSearchIndex(), []);
  const dataIndex = useMemo(() => buildDataIndex(state), [state]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const dialogRef=useRef(null);
  useDialogFocusTrap(true,dialogRef);
  const found = useMemo(() => searchPanel(index, dataIndex, query), [index, dataIndex, query]);
  const results = found.flat;

  useEffect(() => {
    const id = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => {
      window.cancelAnimationFrame(id);
    };
  }, []);

  useEffect(() => setActive(0), [query]);
  useEffect(()=>{if(results[active])document.getElementById(`s-search-${results[active].id}`)?.scrollIntoView({block:"nearest"});},[active,results]);

  const go = (item) => {
    if (!item) return;
    onClose();
    window.location.hash = hrefOf(item.path);
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(results[active]);
    }
  };

  return (
    <div className="s-sheet-backdrop s-search-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialogRef} className="s-sheet s-search" role="dialog" aria-modal="true" aria-labelledby="s-search-title" onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();onClose();}}}>
        <header className="s-card-head">
          <h2 id="s-search-title">Buscar en el panel</h2>
          <button type="button" className="s-icon" onClick={onClose} aria-label="Cerrar">×</button>
        </header>
        <input
          ref={inputRef}
          className="s-input s-search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Movimiento, monto, marzo, liquidez…"
          aria-label="Buscar una pantalla"
          role="combobox" aria-autocomplete="list" aria-expanded={results.length>0}
          aria-controls={results.length?"s-search-results":undefined}
          aria-activedescendant={results[active] ? `s-search-${results[active].id}` : undefined}
          onKeyDown={event=>{if(event.key!=="Escape")onKeyDown(event);}}
          autoComplete="off"
          enterKeyHint="go"
        />
        {results.length ? (
          <ul id="s-search-results" className="s-search-results" role="listbox" aria-label="Resultados">
            {found.groups.map((group) => (
              <li key={group.kind} className="s-search-group-wrap" role="presentation">
                {query.trim() ? <div className="s-search-group">{group.label}</div> : null}
                {group.items.map((item) => {
                  const i = results.findIndex((row) => row.id === item.id);
                  const detail = [item.amountText, item.dateText, item.where].filter(Boolean).join(" · ");
                  return (
                    <div key={item.id} id={`s-search-${item.id}`} role="option" aria-selected={i === active}>
                      <a
                        href={hrefOf(item.path)} tabIndex={-1}
                        className={i === active ? "is-on" : ""}
                        onClick={(event) => { event.preventDefault(); go(item); }}
                        onMouseEnter={() => setActive(i)}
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
          <p className="s-muted s-search-empty">No encontré nada con «{query}». Prueba con un nombre, un monto o un mes.</p>
        )}
      </div>
    </div>
  );
}
