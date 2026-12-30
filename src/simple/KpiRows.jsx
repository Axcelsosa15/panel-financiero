/** Small read-only detail used by opt-in summary cards. Values are the
 * same records/projection as the existing card; missing stays explicit. */
export default function KpiRows({ rows = [], note = "", href, link = "Abrir origen" }) {
  return <div className="pf-inline-trace">
    {note ? <p className="hint">{note}</p> : null}
    {rows.length ? <dl>{rows.map(([name,value],index)=><div key={index}><dt>{name}</dt><dd>{value==null||value===""?"Por confirmar":value}</dd></div>)}</dl> : <p className="hint">Sin registros para desglosar.</p>}
    {href ? <p><a href={href}>{link} →</a></p> : null}
  </div>;
}
