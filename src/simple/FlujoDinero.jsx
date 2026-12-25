import { useMemo, useState } from "react";
import { money } from "./simpleModel.js";
import { diagramaFlujo, flujoDelMes, historialFlujo, mesesConFlujo } from "./flujoDinero.js";
import { hrefOf } from "./routes.js";
import "./flujo.css";

const pesos = (cents) => money(cents / 100);

/** Coordenadas del diagrama (viewBox 360 de ancho; el texto va por fuera de las barras). */
const X = { izq: 112, centro: 176, der: 236, barra: 8 };
/** Espacio mínimo entre dos etiquetas (nombre y cifra), para que no se monten. */
const RENGLON = 32;

/** El centro vertical de cada etiqueta: junto a su barra, o más abajo si choca con la anterior. */
function etiquetas(nodos) {
  let antes = -Infinity;
  return nodos.map((n) => {
    const y = Math.max(n.y + n.h / 2, antes + RENGLON);
    antes = y;
    return y;
  });
}

function banda({ lado, desde, alto, centro, grosorCentro }) {
  const [x1, x2, y1a, y1b, y2a, y2b] = lado === "izq"
    ? [X.izq + X.barra, X.centro, desde, desde + alto, centro, centro + grosorCentro]
    : [X.centro + X.barra, X.der, centro, centro + grosorCentro, desde, desde + alto];
  const mid = (x1 + x2) / 2;
  return `M${x1},${y1a} C${mid},${y1a} ${mid},${y2a} ${x2},${y2a} L${x2},${y2b} C${mid},${y2b} ${mid},${y1b} ${x1},${y1b} Z`;
}

const corto = (texto, max = 16) => (texto.length > max ? `${texto.slice(0, max - 1)}…` : texto);

function Diagrama({ flujo }) {
  const d = useMemo(() => diagramaFlujo(flujo), [flujo]);
  if (!d) return null;
  const yIzq = etiquetas(d.izquierda);
  const yDer = etiquetas(d.derecha);
  const alto = Math.max(d.alto, ...yIzq.map((y) => y + 16), ...yDer.map((y) => y + 16)) + 20;
  const resumen = [
    `Entró ${pesos(flujo.ingreso)}`,
    ...flujo.entradas.map((e) => `${e.nombre} ${pesos(e.centavos)}`),
    `Salió ${pesos(flujo.salio)}`,
    ...flujo.grupos.map((g) => `${g.label} ${pesos(g.centavos)}`),
    flujo.queda >= 0 ? `Te quedó ${pesos(flujo.queda)}` : `Faltó ${pesos(-flujo.queda)}`,
  ].join(", ");
  return (
    <svg className="s-flujo-svg" viewBox={`0 -16 360 ${alto}`} role="img" aria-label={resumen}>
      {d.bandas.map((b) => <path key={`${b.lado}-${b.id}`} className={`s-flujo-banda is-${b.tipo}`} d={banda(b)} />)}
      {d.izquierda.map((n, i) => (
        <g key={n.id} className={`s-flujo-nodo is-${n.tipo}`}>
          <rect x={X.izq} y={n.y} width={X.barra} height={n.h} rx="2" />
          <text x={X.izq - 6} y={yIzq[i] - 3} textAnchor="end" className="s-flujo-nombre">{corto(n.nombre, 13)}</text>
          <text x={X.izq - 6} y={yIzq[i] + 12} textAnchor="end" className="s-flujo-cifra">{pesos(n.centavos)}</text>
        </g>
      ))}
      <g className="s-flujo-nodo is-entro">
        <rect x={X.centro} y={d.centro.y} width={X.barra} height={d.centro.h} rx="2" />
        <text x={X.centro + X.barra / 2} y={-5} textAnchor="middle" className="s-flujo-nombre is-centro">Entró {pesos(flujo.ingreso)}</text>
      </g>
      {d.derecha.map((n, i) => (
        <g key={n.id} className={`s-flujo-nodo is-${n.tipo}`}>
          <rect x={X.der} y={n.y} width={X.barra} height={n.h} rx="2" />
          <text x={X.der + X.barra + 6} y={yDer[i] - 3} className="s-flujo-nombre">{corto(n.nombre, 13)}</text>
          <text x={X.der + X.barra + 6} y={yDer[i] + 12} className="s-flujo-cifra">{pesos(n.centavos)}</text>
        </g>
      ))}
    </svg>
  );
}

function Desglose({ flujo }) {
  if (!flujo.grupos.length) return null;
  return (
    <section className="s-card s-flujo-desglose" aria-label="A dónde se fue">
      <header className="s-card-head"><h2>A dónde se fue</h2><span className="s-muted">{pesos(flujo.salio)}</span></header>
      {flujo.grupos.map((g) => (
        <div key={g.id} className={`s-flujo-grupo is-${g.id}`}>
          <h3><span className="s-flujo-punto" aria-hidden="true" />{g.label}<span className="s-flujo-pct">{flujo.ingreso > 0 ? `${Math.round((g.centavos / flujo.ingreso) * 100)}% de lo que entró` : ""}</span><strong>{pesos(g.centavos)}</strong></h3>
          <ul className="s-list s-flujo-cats">
            {g.categorias.map((c) => (
              <li key={c.nombre}>
                <span className="s-list-main">{c.nombre}{c.junta ? <small>{c.junta} categorías</small> : null}</span>
                <span>{pesos(c.centavos)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Historial({ filas }) {
  const conDatos = filas.filter((f) => !f.sinDatos);
  if (!conDatos.length) return null;
  return (
    <section className="s-card s-flujo-historial" aria-label="Últimos meses">
      <header className="s-card-head"><h2>Últimos meses</h2></header>
      <div className="s-flujo-tabla-wrap">
        <table className="s-flujo-tabla">
          <thead>
            <tr><th scope="col">Mes</th><th scope="col">Entró</th><th scope="col">Gastos</th><th scope="col">Ahorro</th><th scope="col">Quedó</th></tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={`${f.year}-${f.month}`} className={f.sinDatos ? "is-vacio" : ""}>
                <th scope="row">{f.etiqueta.split(" ")[0]}<small>{f.year}</small></th>
                {f.sinDatos ? <td colSpan={4} className="s-muted">Sin movimientos</td> : <>
                  <td>{pesos(f.ingreso)}</td>
                  <td>{pesos(f.gastos)}</td>
                  <td>{pesos(f.ahorro)}{f.tasaAhorro != null ? <small>{f.tasaAhorro}%</small> : null}</td>
                  <td className={f.queda < 0 ? "is-neg" : ""}>{pesos(f.queda)}</td>
                </>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="s-hint">Gastos suma fijos, variables y pasivos. El porcentaje es la parte de lo que entró que apartaste. Las transferencias entre tus cuentas no cuentan.</p>
    </section>
  );
}

export default function FlujoDinero({ state }) {
  const meses = useMemo(() => mesesConFlujo(state), [state]);
  const activo = state?.activeMonth ? { year: state.activeMonth.year, month: state.activeMonth.month } : meses[0] || null;
  const [elegido, setElegido] = useState(null);
  const mes = elegido || activo;
  const flujo = useMemo(() => (mes ? flujoDelMes(state, mes) : null), [state, mes]);
  const filas = useMemo(() => (mes ? historialFlujo(state, mes) : []), [state, mes]);
  if (!flujo) return <p className="s-muted">Todavía no hay meses en el panel.</p>;

  const indice = meses.findIndex((m) => m.year === mes.year && m.month === mes.month);
  const anterior = indice >= 0 ? meses[indice + 1] : null;
  const siguiente = indice > 0 ? meses[indice - 1] : null;

  return (
    <div className="s-stack s-flujo">
      <section className="s-card s-flujo-mes" aria-label={`Flujo de ${flujo.etiqueta}`}>
        <header className="s-card-head">
          <h2>Flujo del mes</h2>
          <div className="s-flujo-nav">
            <button type="button" className="s-ghost" disabled={!anterior} onClick={() => setElegido(anterior)} aria-label="Mes anterior">‹</button>
            <span className="s-flujo-etiqueta">{flujo.etiqueta}</span>
            <button type="button" className="s-ghost" disabled={!siguiente} onClick={() => setElegido(siguiente)} aria-label="Mes siguiente">›</button>
          </div>
        </header>
        {flujo.vacio ? (
          <div className="s-flujo-vacio">
            <p>Aún no hay ingresos ni gastos en {flujo.etiqueta}.</p>
            <p className="s-muted">Cuando anotes lo que entra y lo que sale, aquí verás de dónde viene y a dónde va.</p>
            <a className="s-link" href={hrefOf("/hoy/anotar")}>Anotar un movimiento →</a>
          </div>
        ) : (
          <>
            <dl className="s-flujo-totales">
              <div><dt>Entró</dt><dd>{pesos(flujo.ingreso)}</dd></div>
              <div><dt>Salió</dt><dd>{pesos(flujo.salio)}</dd></div>
              <div className={flujo.queda < 0 ? "is-neg" : "is-pos"}><dt>{flujo.queda < 0 ? "Faltó" : "Te quedó"}</dt><dd>{pesos(Math.abs(flujo.queda))}</dd></div>
            </dl>
            <Diagrama flujo={flujo} />
          </>
        )}
      </section>
      {flujo.vacio ? null : <Desglose flujo={flujo} />}
      <Historial filas={filas} />
    </div>
  );
}
