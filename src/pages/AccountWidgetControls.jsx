import { ACCOUNT_WIDGETS } from "../accountWidgetPrefs.js";
import "./account-widget-controls.css";

/** Visibility only. Layout order and size continue to belong to PanelWorkspace. */
export default function AccountWidgetControls({ prefs }) {
  return (
    <details className="account-widget-controls">
      <summary>
        <span>Widgets</span>
        <span className="aw-controls-count" aria-live="polite">
          {prefs.visibleCount} de {prefs.totalCount} visibles
        </span>
        <span className="aw-controls-chevron" aria-hidden="true">›</span>
      </summary>
      <div className="aw-controls-content">
        <fieldset>
          <legend>Mostrar en Cuentas</legend>
          {ACCOUNT_WIDGETS.map(widget => (
            <label key={widget.id}>
              <input
                type="checkbox"
                checked={prefs.enabled(widget.id)}
                onChange={() => prefs.toggle(widget.id)}
              />
              <span>{widget.label}</span>
            </label>
          ))}
        </fieldset>
        <button type="button" className="aw-controls-reset" disabled={!prefs.hiddenCount} onClick={prefs.reset}>
          Restaurar todos
        </button>
        <p className="aw-controls-hint">Los totales, cuentas y transferencias siempre estarán visibles.</p>
        {prefs.persisted === false ? <p className="aw-controls-hint" role="status">No se pudo guardar la preferencia. Solo se aplica en esta sesión.</p> : null}
      </div>
    </details>
  );
}
