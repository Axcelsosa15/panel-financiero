import { useEffect, useMemo, useRef, useState } from "react";
import { buildCommandItems, commandResults } from "./commandItems";

export default function CommandPalette({
  open,
  onClose,
  state,
  route = "/",
  onOpenQuickAdd,
  onToggleDensity,
  onToggleShell,
  onToggleSide,
  density,
  shellCollapsed = false,
  sideCollapsed = false,
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  const restoreFocusRef = useRef(null);

  const items = useMemo(
    () => buildCommandItems({
      state,
      route,
      onOpenQuickAdd,
      onToggleDensity,
      onToggleShell,
      onToggleSide,
      density,
      shellCollapsed,
      sideCollapsed,
    }),
    [
      state,
      route,
      onOpenQuickAdd,
      onToggleDensity,
      onToggleShell,
      onToggleSide,
      density,
      shellCollapsed,
      sideCollapsed,
    ],
  );
  const filtered = useMemo(() => commandResults(items, state, query), [items, state, query]);

  useEffect(() => {
    if (!open) return undefined;
    restoreFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setQuery("");
    setActive(0);
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(id);
      const target = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (target && document.contains(target)) {
        target.focus({ preventScroll: true });
      }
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
      if (event.key !== "Tab") return;
      const root = dialogRef.current;
      if (!root) return;
      const focusable = [...root.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter((node) => node instanceof HTMLElement && !node.hasAttribute("disabled"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (event.shiftKey && current === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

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
        <input
          ref={inputRef}
          className="cmd-input"
          type="search"
          placeholder="Página, movimiento, monto, marzo…"
          aria-label="Buscar comando"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onInputKeyDown}
        />
        <ul className="cmd-list" role="listbox" aria-label="Resultados">
          {filtered.length === 0 ? (
            <li className="cmd-empty">Sin coincidencias. Prueba “deudas”, “45.20” o “marzo”.</li>
          ) : (
            filtered.map((item, index) => {
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              return (
                <li key={item.id}>
                  {showGroup ? <div className="cmd-group">{item.group}</div> : null}
                  <button
                    type="button"
                    role="option"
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
