import { hrefOf } from "./routes.js";
import TxnEditList from "./TxnEdit";
import { detalleCategoria, textoComparacion } from "./categoriaDetalle.js";
import { activeLedger, money, monthName } from "./simpleModel.js";

/** El detalle que abre cada categoría en Presupuesto › Límites. */
export default function CategoriaDetalle({ id, categoria, state, save }) {
  const d = detalleCategoria(state, categoria);
  if (!d) return null;
  const tope = Math.max(1, ...d.meses.map((mes) => mes.total || 0));
  const ancho = (total) => Math.min(100, Math.max(0, Math.round(((total || 0) / tope) * 100)));
  const mesActual = monthName(d.meses[0].month);
  const sinFecha = d.comparacion?.sinFecha || 0;
  const comparacion = d.comparacion ? textoComparacion(d.comparacion) : null;
  // Con un solo mes anterior no hay promedio que marcar.
  const marca = d.promedio?.meses > 1 && !d.historicoPendiente ? `${ancho(d.promedio.valor)}%` : null;

  return (
    <div className="s-cat-detalle" id={id} role="region" aria-label={`Detalle de ${categoria.name}`}>
      {comparacion ? (
        <p className="s-cat-comparacion">
          <strong>{comparacion.titulo}</strong>
          <span>{comparacion.detalle}</span>
        </p>
      ) : null}
      {d.comparacion?.provisional ? (
        <p className="s-muted">{d.comparacion.pendientes} {d.comparacion.pendientes === 1 ? "movimiento por confirmar" : "movimientos por confirmar"}: revisa fechas, importes e identidades. <a className="s-link" href={hrefOf("/plan/mes")}>Revisar movimientos →</a></p>
      ) : null}
      {!d.comparacion?.provisional && d.mesPendiente ? (
        <p className="s-muted">El libro de este mes tiene {d.mesPendiente} {d.mesPendiente === 1 ? "movimiento por confirmar" : "movimientos por confirmar"}. <a className="s-link" href={hrefOf("/plan/mes")}>Revisar movimientos →</a></p>
      ) : null}
      {sinFecha ? (
        <p className="s-muted">{sinFecha === 1 ? "1 gasto sin fecha no entra" : `${sinFecha} gastos sin fecha no entran`} en esta comparación.</p>
      ) : null}

      {d.hayAnteriores ? (
        <>
          <h3>Últimos 6 meses</h3>
          <ul className={`s-bars s-pat-bars s-cat-meses${marca ? " con-promedio" : ""}`} style={marca ? { "--promedio": marca } : undefined}>
            {d.meses.map((mes) => (
              <li key={`${mes.year}-${mes.month}`} className={mes.actual ? "is-actual" : ""}>
                <span className="s-pat-label">{monthName(mes.month)}</span>
                <div className="s-bar" aria-hidden="true">{ancho(mes.total) ? <span style={{ "--llena": `${ancho(mes.total)}%` }} /> : null}</div>
                <small>{mes.total == null ? "Sin datos" : money(mes.total)}</small>
              </li>
            ))}
          </ul>
          {d.historicoPendiente ? <p className="s-muted">{d.historicoPendiente} {d.historicoPendiente === 1 ? "mes excluido" : "meses excluidos"} del promedio por datos incompletos. Las barras conservan el libro registrado.</p> : null}
          {d.promedio ? (
            <p className="s-muted">
              {marca ? <span className="s-cat-marca" aria-hidden="true" /> : null}
              {d.promedio.meses === 1
                ? `Solo hay 1 mes anterior completo con gastos (${money(d.promedio.valor)}): todavía no es un promedio.`
                : `Promedio de ${d.promedio.meses} meses anteriores: ${money(d.promedio.valor)}.${d.promedio.meses < 3 ? " Con tan pocos meses, tómalo como una pista." : ""}`}
            </p>
          ) : null}
        </>
      ) : (
        <p className="s-muted">No hay gastos anotados en los 5 meses anteriores. Cuando los haya, aquí verás si gastas más o menos que antes.</p>
      )}

      {d.partida ? <p className="s-muted">Suma todas las líneas y semanas de {categoria.name}.</p> : null}

      <h3>Gastos más grandes de {mesActual}</h3>
      {d.mayores.length ? (
        <TxnEditList state={state} save={save} rows={d.mayores} month={activeLedger(state)?.month} showDate label={`Gastos más grandes de ${categoria.name}`} />
      ) : (
        <p className="s-muted">Nada anotado en {mesActual}.</p>
      )}
      {d.gastosDelMes > d.mayores.length ? (
        <p className="s-muted">Son {d.mayores.length} de {d.gastosDelMes}. <a className="s-link" href={hrefOf("/plan/mes")}>Ver todo el mes →</a></p>
      ) : null}
    </div>
  );
}
