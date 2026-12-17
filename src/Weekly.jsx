import {forecast} from "./weekly";
import {money} from "./format";
const usd=n=>money(n/100,{digits:2});
export function Weekly({plan,input}){
  const {checks,gaps}=forecast(plan,input);
  return <details className="pay-box"><summary>Distribuir los próximos cuatro cheques</summary>
    <p>Simulación conjunta hasta el quinto cobro, antes de su depósito. Primero se reparten los vencimientos entre cheques anteriores y luego se usa el efectivo disponible. No guarda reservas.</p>
    {gaps.length>0 && <p role="alert">Primer faltante en el reparto · {gaps[0].date} · {gaps[0].name} · {usd(gaps[0].missing)}</p>}
    {checks.map(c=><section key={c.date}><h3>{c.date} · {usd(c.free)} sin asignar</h3>
      {c.covered>0 && <p>Déficit anterior · {usd(c.covered)}</p>}
      {c.items.map((t,i)=><div className="pay-line" key={i}><span>{t.name} · {t.date}</span><b>{usd(t.cents)}</b></div>)}
    </section>)}
  </details>;
}
