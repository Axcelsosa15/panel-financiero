/**
 * Lista de conexiones de solo lectura (src/simple/senales.js). Cada fila dice
 * lo que pasa y lleva a la pestaña donde ese dato vive y se cambia. No escribe
 * nada; las señales ya llegan revisadas por normaliza().
 */
export default function Senales({ title, signals, here = "" }) {
  if (!Array.isArray(signals) || signals.length === 0) return null;
  return (
    <section className="s-card s-senales" aria-label={title}>
      <header className="s-card-head">
        <h2>{title}</h2>
        <span className="s-muted">Se cambia en su pestaña</span>
      </header>
      <ul className="s-list">
        {signals.map((signal) => (
          <li key={signal.id} className={`s-senal is-${signal.level}`}>
            <span className="s-senal-dot" aria-hidden="true" />
            <div className="s-list-main">
              <strong>{signal.label}</strong>
              <small>{signal.status}</small>
              {signal.items.length ? (
                <ul className="s-senal-items">
                  {signal.items.map((item, index) => (
                    <li key={`${item.label}-${index}`}>{item.label}{item.value ? ` · ${item.value}` : ""}</li>
                  ))}
                </ul>
              ) : null}
              {signal.links.length ? (
                <span className="s-senal-links">
                  {signal.links.map((link) => <a key={link.href} href={link.href}>{link.label}</a>)}
                </span>
              ) : null}
            </div>
            <span className="s-senal-value">{signal.value}</span>
            {signal.href && signal.href !== here ? (
              <a className="s-senal-go" href={signal.href} aria-label={`Abrir ${signal.label}`}>→</a>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
