/**
 * Desktop-only collapse / expand control for the side panel rail.
 */
export default function SideCollapseToggle({ rail, onToggle }) {
  if (typeof onToggle !== "function") return null;

  return (
    <div className="side-panel-toolbar">
      <button
        type="button"
        className="ghost side-collapse-toggle"
        aria-pressed={rail}
        aria-controls="main-side-panel"
        title={rail ? "Expandir panel lateral" : "Colapsar panel lateral"}
        aria-label={rail ? "Expandir panel lateral" : "Colapsar panel lateral"}
        onClick={onToggle}
      >
        <span className="side-collapse-icon" aria-hidden="true">
          {rail ? "▶" : "◀"}
        </span>
        <span className="side-collapse-label">
          {rail ? "Expandir" : "Colapsar"}
        </span>
      </button>
    </div>
  );
}
