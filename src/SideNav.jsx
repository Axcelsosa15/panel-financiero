import { linkIsActive } from "./navGroups";
import { railMark } from "./sidePanelMode";
import NavIcon from "./NavIcon";

/**
 * Secciones nav inside the side panel — browse + optional edit controls.
 * Does not know about uiPrefs / dataLinks / drawer state.
 */
export default function SideNav({
  navGroups,
  route,
  editMode = false,
  onNavigate,
  onMoveLink,
  onToggleHidden,
}) {
  return (
    <nav id="main-nav" className="nav side-nav" aria-label="Secciones">
      {navGroups.map((group) => (
        <div className="nav-group" data-group={group.id} key={group.id}>
          {/* Un grupo de un solo enlace con su mismo nombre («Hoy» › «Hoy») no lleva título. */}
          {group.links.length === 1 && group.links[0].label === group.title ? null : (
            <div className="nav-group-head">
              <p className="nav-group-title">{group.title}</p>
              {group.blurb ? (
                <p className="nav-group-blurb">{group.blurb}</p>
              ) : null}
            </div>
          )}
          <div className="nav-group-links">
            {group.links.map((link) => {
              const { href, label, mark: explicitMark, hidden, destination=href } = link;
              const active = linkIsActive(href, route);
              const mark = railMark(label, explicitMark);
              if (!editMode) {
                return (
                  <a
                    key={href}
                    className={active ? "active" : ""}
                    href={`#${destination}`}
                    title={label}
                    aria-label={label}
                    aria-current={active ? "page" : undefined}
                    onClick={onNavigate}
                  >
                    <NavIcon href={href} fallback={mark} />
                    <span className="nav-link-full">{label}</span>
                  </a>
                );
              }
              return (
                <div
                  key={href}
                  className={hidden ? "nav-edit-item is-hidden" : "nav-edit-item"}
                >
                  <a
                    className={active ? "active" : ""}
                    href={`#${destination}`}
                    title={label}
                    aria-label={label}
                    aria-current={active ? "page" : undefined}
                    onClick={onNavigate}
                  >
                    <NavIcon href={href} fallback={mark} />
                    <span className="nav-link-full">{label}</span>
                  </a>
                  <div className="nav-edit-controls">
                    <button
                      type="button"
                      className="ghost nav-edit-btn"
                      aria-label={`Subir ${label}`}
                      onClick={() => onMoveLink?.(href, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="ghost nav-edit-btn"
                      aria-label={`Bajar ${label}`}
                      onClick={() => onMoveLink?.(href, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="ghost nav-edit-btn"
                      aria-label={hidden ? `Mostrar ${label}` : `Ocultar ${label}`}
                      onClick={() => onToggleHidden?.(href)}
                    >
                      {hidden ? "Mostrar" : "Ocultar"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

