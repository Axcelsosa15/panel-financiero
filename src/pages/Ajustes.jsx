import { buildAllDataLinkGroups } from "../dataLinks";

/** Ajustes — Conexiones (saltos entre páginas) viven aquí, no en cada torre. */
export default function Ajustes({ state }) {
  const groups = buildAllDataLinkGroups(state);
  const jumpCount = groups.reduce((sum, group) => sum + group.links.length, 0);

  return (
    <main className="tower ajustes-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas · torre</p>
          <h1>Ajustes</h1>
        </div>
        <p className="sub tower-brief">Catálogo de Conexiones · también en el panel lateral</p>
      </header>

      <section className="ops-strip ops-strip-compact" aria-label="Estado de conexiones">
        <article className="ops-cell">
          <div className="ops-label">Contextos</div>
          <div className="ops-value">{groups.length}</div>
          <div className="ops-meta">Páginas con saltos</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Saltos</div>
          <div className="ops-value">{jumpCount}</div>
          <div className="ops-meta">Enlaces listados</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Mes activo</div>
          <div className="ops-value ops-value-sm">{state.activeMonth?.label || "—"}</div>
          <div className="ops-meta">Deep links de semana</div>
        </article>
      </section>

      <h2>Conexiones</h2>
      <p className="hint">
        Catálogo completo de saltos entre páginas. El panel lateral muestra las conexiones de la página
        actual; aquí está la lista entera (también en ⌘/Ctrl+K).
      </p>

      <div className="conexiones-board" role="list">
        {groups.map((group) => (
          <section className="conexiones-group" key={group.id} role="listitem">
            <header className="conexiones-group-head">
              <h3>{group.title}</h3>
              <a className="conexiones-open" href={`#${group.route.split("#")[0]}`}>
                Abrir
              </a>
            </header>
            <nav className="data-links" aria-label={`Conexiones de ${group.title}`}>
              <div className="data-links-row">
                {group.links.map((link) => (
                  <a
                    key={link.id}
                    className="data-link"
                    href={link.href}
                    title={link.hint || link.label}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </nav>
          </section>
        ))}
      </div>
    </main>
  );
}
