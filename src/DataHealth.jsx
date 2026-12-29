import { useMemo } from "react";
import { collectDataHealth } from "./dataHealth.js";

export default function DataHealth({ state }) {
  const health = useMemo(() => collectDataHealth(state), [state]);
  return (
    <section className="salud-datos" id="salud-datos" aria-labelledby="salud-datos-title">
      <h2 id="salud-datos-title">Salud de los datos</h2>
      <p className="hint">Una sola lista con las revisiones del hogar. Nada se corrige solo: cada fila te lleva al dato.</p>
      {health.total === 0 ? (
        <p className="suggest good">No hay problemas en estas revisiones.</p>
      ) : (
        health.groups.map((group) => (
          <article className="salud-grupo" key={group.id}>
            <header className="salud-grupo-head">
              <h3>{group.title} · {group.count}</h3>
              <p>{group.explain}</p>
            </header>
            <ul className="salud-lista">
              {group.items.map((item) => (
                <li key={item.key} className="ayuda-gap">
                  <span>{item.text}</span>
                  <a className="ayuda-gap-link" href={item.href}>{item.link}</a>
                </li>
              ))}
            </ul>
            {group.count > group.items.length ? (
              <div className="ayuda-gap">
                <span>Mostrando {group.items.length} de {group.count} revisiones.</span>
                <a className="ayuda-gap-link" href={group.href}>{group.moreLink || "Ver todas en Conciliación"}</a>
              </div>
            ) : null}
          </article>
        ))
      )}
    </section>
  );
}
