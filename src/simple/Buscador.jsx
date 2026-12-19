import { useEffect, useMemo, useRef, useState } from "react";
import { buildSearchIndex, searchScreens } from "./buscador.js";
import { hrefOf } from "./routes.js";

/**
 * Buscador del diseño nuevo (arquitectura de información, cambio B).
 *
 * Se abre con la lupa de la cabecera (también en el iPhone), con Ctrl+K / ⌘K
 * o con «/» cuando no estás escribiendo en un campo. Encuentra cualquiera de
 * las 32 pantallas por su nombre, su flujo o palabras como «liquidez» o
 * «respaldo». Solo navega: no escribe nada.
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

export default function Buscador({ onClose }) {
  const index = useMemo(() => buildSearchIndex(), []);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const results = useMemo(() => searchScreens(index, query), [index, query]);

  useEffect(() => {
    const previous = document.activeElement;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(id);
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => setActive(0), [query]);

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
      <div className="s-sheet s-search" role="dialog" aria-modal="true" aria-labelledby="s-search-title" onKeyDown={onKeyDown}>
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
          placeholder="Pantalla o tema: liquidez, respaldo, Pasivos…"
          aria-label="Buscar una pantalla"
          aria-controls="s-search-results"
          aria-activedescendant={results[active] ? `s-search-${results[active].id}` : undefined}
          autoComplete="off"
          enterKeyHint="go"
        />
        {results.length ? (
          <ul id="s-search-results" className="s-search-results" role="listbox" aria-label="Resultados">
            {results.map((item, i) => (
              <li key={item.id} id={`s-search-${item.id}`} role="option" aria-selected={i === active}>
                <a
                  href={hrefOf(item.path)}
                  className={i === active ? "is-on" : ""}
                  onClick={(event) => { event.preventDefault(); go(item); }}
                  onMouseEnter={() => setActive(i)}
                >
                  <strong>{item.label}</strong>
                  <span className="s-muted">{item.where}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="s-muted s-search-empty">No encontré una pantalla con «{query}». Prueba con otra palabra.</p>
        )}
      </div>
    </div>
  );
}
