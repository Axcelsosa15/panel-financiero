import { useId, useMemo, useRef, useState } from "react";
import { money } from "./simpleModel.js";
import { diagramaFlujo, flujoDelMes, historialFlujo, mesesConFlujo } from "./flujoDinero.js";
import { hrefOf } from "./routes.js";
import "./flujo.css";

const pesos = (cents) => money(cents / 100);

/** Coordenadas del diagrama (viewBox 360 de ancho; el texto va por fuera de las barras). */
const X = { izq: 112, centro: 176, der: 236, barra: 8 };
/** Espacio mínimo entre dos etiquetas (nombre y cifra), para que no se monten. */
const RENGLON = 40;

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

function resultadoLabel(flujo) {
  if (flujo.incompleto) return "Resultado por confirmar";
  return flujo.queda<0?"Faltante":flujo.queda>0?"Sobrante":"En equilibrio";
}

function Diagrama({ flujo, destaque }) {
  const d = useMemo(() => diagramaFlujo(flujo), [flujo]);
  if (!d) return null;
  const yIzq = etiquetas(d.izquierda);
  const yDer = etiquetas(d.derecha);
  const alto = Math.max(d.alto, ...yIzq.map((y) => y + 24), ...yDer.map((y) => y + 24)) + 20;
  const resumen = [
    `Entró ${pesos(flujo.ingreso)}`,
    ...flujo.entradas.map((e) => `${e.nombre} ${pesos(e.centavos)}`),
    `Salió ${pesos(flujo.salio)}`,
    ...flujo.grupos.map((g) => `${g.label} ${pesos(g.centavos)}`),
    `${resultadoLabel(flujo)} ${pesos(flujo.queda)}`,
  ].join(", ");
  // El ingreso y los grupos de salida siguen visibles. Solo se atenúan
  // las bandas no elegidas: nunca se esconden importes ni etiquetas.
  const activo=tipo=>!destaque||destaque==="entrada"&&tipo==="ingreso"||destaque==="salida"&&["fijo","variable","ahorro","deuda"].includes(tipo);
  const estado=tipo=>destaque?(activo(tipo)?" is-highlighted":" is-dimmed"):"";
  return (
    <svg className="s-flujo-svg" viewBox={`0 -16 360 ${alto}`} role="img" aria-label={resumen}>
      {d.bandas.map((b) => <path key={`${b.lado}-${b.id}`} className={`s-flujo-banda is-${b.tipo}${estado(b.tipo)}`} d={banda(b)} />)}
      {d.izquierda.map((n, i) => (
        <g key={n.id} className={`s-flujo-nodo is-${n.tipo}${estado(n.tipo)}`}>
          <rect x={X.izq} y={n.y} width={X.barra} height={n.h} rx="2" />
          <text x={X.izq - 6} y={yIzq[i] - 3} textAnchor="end" className="s-flujo-nombre">{corto(n.nombre, 13)}</text>
          <text x={X.izq - 6} y={yIzq[i] + 17} textAnchor="end" className="s-flujo-cifra">{pesos(n.tipo==="falto"?-n.centavos:n.centavos)}</text>
        </g>
      ))}
      <g className="s-flujo-nodo is-entro">
        <rect x={X.centro} y={d.centro.y} width={X.barra} height={d.centro.h} rx="2" />
        <text x={X.centro + X.barra / 2} y={-5} textAnchor="middle" className="s-flujo-nombre is-centro">Entró {pesos(flujo.ingreso)}</text>
      </g>
      {d.derecha.map((n, i) => (
        <g key={n.id} className={`s-flujo-nodo is-${n.tipo}${estado(n.tipo)}`}>
          <rect x={X.der} y={n.y} width={X.barra} height={n.h} rx="2" />
          <text x={X.der + X.barra + 6} y={yDer[i] - 3} className="s-flujo-nombre">{corto(n.nombre, 13)}</text>
          <text x={X.der + X.barra + 6} y={yDer[i] + 17} className="s-flujo-cifra">{pesos(n.tipo==="falto"?-n.centavos:n.centavos)}</text>
        </g>
      ))}
    </svg>
  );
}

function DetalleCategoria({ flujo, grupo, categoria, verTotal }) {
  const id=useId();
  const control=useRef(null);
  const [abierto, setAbierto]=useState(false);
  // Las agrupadas bajo "Otras" excluyen exactamente las categorías que
  // ya tienen fila propia. Una categoría real que se llama Otras no se pierde.
  const filas=flujo.movimientos.filter(m=>m.section===grupo.id&&(categoria.junta?grupo.agrupadas.includes(m.nombre):m.nombre===categoria.nombre));
  return <li className="s-flujo-cat">
    <button type="button" className="s-flujo-cat-toggle" ref={control} aria-expanded={abierto} aria-controls={id} onClick={()=>setAbierto(v=>!v)}>
      <span className="s-list-main">{categoria.nombre}{categoria.junta?<small>{categoria.junta} categorías</small>:null}</span>
      <span className="s-flujo-cat-amount">{pesos(categoria.centavos)}<span aria-hidden="true" className="s-flujo-chevron">{abierto?"−":"+"}</span></span>
    </button>
    <div id={id} hidden={!abierto} className="s-flujo-cat-detalle">
      <p className="s-muted">{filas.length} {filas.length===1?"movimiento":"movimientos"} registrados</p>
      <ul>{filas.map((m,i)=><li key={i}><div><strong>{m.nombre}</strong><small>{m.fecha?m.fecha.split("-").reverse().join("/"):"Fecha por confirmar"}{m.provisional?" · Por revisar":""}</small></div><span>{m.centavos===null?"Importe por confirmar":pesos(m.centavos)}</span></li>)}</ul>
      <div className="s-flujo-detalle-actions">
        <button type="button" className="s-ghost" onClick={()=>{setAbierto(false);control.current?.focus();}}>Volver al grupo</button>
        <button type="button" className="s-ghost" onClick={()=>{setAbierto(false);verTotal();}}>Ver total mensual</button>
      </div>
    </div>
  </li>;
}

function Desglose({ flujo, verTotal }) {
  if (!flujo.grupos.length) return null;
  return (
    <section className="s-card s-flujo-desglose" aria-label="A dónde se fue">
      <header className="s-card-head"><h2>A dónde se fue</h2><span className="s-muted">{pesos(flujo.salio)}{flujo.incompleto?" registrados":""}</span></header>
      {flujo.grupos.map((g) => (
        <div key={g.id} className={`s-flujo-grupo is-${g.id}`}>
          <h3><span className="s-flujo-punto" aria-hidden="true" />{g.label}<span className="s-flujo-pct">{flujo.ingreso > 0&&!flujo.incompleto ? `${Math.round((g.centavos / flujo.ingreso) * 100)}% de lo que entró` : ""}</span><strong>{pesos(g.centavos)}</strong></h3>
          <ul className="s-list s-flujo-cats">
            {g.categorias.map((c,i)=><DetalleCategoria key={`${c.nombre}-${i}`} flujo={flujo} grupo={g} categoria={c} verTotal={verTotal}/>)}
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
            <tr><th scope="col">Mes</th><th scope="col">Entró</th><th scope="col">Gastos</th><th scope="col">Ahorro</th><th scope="col">Resultado</th></tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={`${f.year}-${f.month}`} className={f.sinDatos ? "is-vacio" : ""}>
                <th scope="row">{f.etiqueta.split(" ")[0]}<small>{f.year}</small></th>
                {f.sinDatos ? <td colSpan={4} className="s-muted">Sin movimientos</td> : <>
                  <td>{pesos(f.ingreso)}</td>
                  <td>{pesos(f.gastos)}</td>
                  <td>{pesos(f.ahorro)}{f.tasaAhorro != null ? <small>{f.tasaAhorro}%</small> : null}</td>
                  <td className={f.queda < 0 ? "is-neg" : ""}>{pesos(f.queda)}{f.incompleto?<small>Por confirmar</small>:null}</td>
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
  const activo = useMemo(()=>state?.activeMonth ? { year: state.activeMonth.year, month: state.activeMonth.month } : meses[0] || null,[state,meses]);
  const [elegido, setElegido] = useState(null);
  const totalRef=useRef(null);
  const verTotal=()=>{totalRef.current?.focus({preventScroll:true});totalRef.current?.scrollIntoView({block:"center",behavior:"instant"});};
  const [seleccion, setSeleccion]=useState(null);
  const [enfasis, setEnfasis]=useState(null);
  const cambioMes=mes=>{setElegido(mes);setSeleccion(null);setEnfasis(null);};
  const destaca=tipo=>({
    "aria-pressed":seleccion===tipo,
    onFocus:()=>setEnfasis(tipo),
    onBlur:()=>setEnfasis(null),
    onPointerEnter:e=>{if(e.pointerType==="mouse")setEnfasis(tipo);},
    onPointerLeave:()=>setEnfasis(null),
    onClick:()=>{setSeleccion(v=>v===tipo?null:tipo);setEnfasis(null);},
  });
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
            <button type="button" className="s-ghost" disabled={!anterior} onClick={() => cambioMes(anterior)} aria-label="Mes anterior">‹</button>
            <span className="s-flujo-etiqueta">{flujo.etiqueta}</span>
            <button type="button" className="s-ghost" disabled={!siguiente} onClick={() => cambioMes(siguiente)} aria-label="Mes siguiente">›</button>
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
              <div ref={totalRef} tabIndex={-1} className={`s-flujo-resultado ${flujo.incompleto?"is-provisional":flujo.queda<0?"is-neg":"is-pos"}`}>
                <dt>{resultadoLabel(flujo)}</dt><dd>{pesos(flujo.queda)}</dd>
                <span>{flujo.incompleto?"Importe registrado, no confirmado":"Entradas menos salidas del mes"}</span>
              </div>
              <div className="s-flujo-resumen"><dt>Entró<button type="button" aria-label="Entró" {...destaca("entrada")} /></dt><dd>{pesos(flujo.ingreso)}</dd></div>
              <div className="s-flujo-resumen"><dt>Salió<button type="button" aria-label="Salió" {...destaca("salida")} /></dt><dd>{pesos(flujo.salio)}</dd></div>
            </dl>
            {flujo.incompleto?<p className="s-flujo-aviso" role="status">Hay movimientos con fecha, importe o identidad por confirmar. Los datos registrados no certifican el resultado del mes.</p>:null}
            {flujo.graficoDisponible?<Diagrama flujo={flujo} destaque={enfasis||seleccion}/>:<p className="s-hint">{flujo.queda===0&&!flujo.incompleto?"No hay importes positivos para construir el diagrama.":"El gráfico necesita importes positivos y una composición consistente."}</p>}
          </>
        )}
      </section>
      {flujo.vacio ? null : <Desglose key={`${flujo.year}-${flujo.month}`} flujo={flujo} verTotal={verTotal} />}
      {flujo.incompleto?<section className="s-card" aria-label="Movimientos por confirmar">
        <header className="s-card-head"><h2>Movimientos por confirmar</h2></header>
        <ul className="s-list s-flujo-pendientes">{flujo.movimientos.filter(m=>m.provisional).map((m,i)=><li key={i}><span className="s-list-main">{m.nombre}<small>{m.fecha?m.fecha.split("-").reverse().join("/"):"Fecha por confirmar"}</small></span><span>{m.centavos===null?"Importe por confirmar":pesos(m.centavos)}</span></li>)}</ul>
      </section>:null}
      <Historial filas={filas} />
    </div>
  );
}
