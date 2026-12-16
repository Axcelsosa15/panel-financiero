import { buildDataLinks } from "./dataLinks";

/** Compact jump rail — one job: move between related pages. */
export default function DataLinks({ route, state, label = "Conexiones" }) {
  const links = buildDataLinks(route, state);
  if (!links.length) return null;

  return (
    <nav className="data-links" aria-label={label || "Conexiones"}>
      {label ? <span className="data-links-label">{label}</span> : null}
      <div className="data-links-row">
        {links.map((link) => (
          <a key={link.id} className="data-link" href={link.href} title={link.hint || link.label}>
            {link.label}
          </a>
        ))}
      </div>
    </nav>
  );
}
