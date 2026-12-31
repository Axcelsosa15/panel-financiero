import {forecast} from "./weekly";
import {money} from "./format";
const usd=n=>money(n/100,{digits:2});
export function Weekly({plan,input,provisional=Boolean(plan?.warnings?.length)}){
  const {checks,gaps}=forecast(plan,input);
  return <details className="pay-box"><summary>Distribuir los próximos cuatro cheques</summary>
    <p>Simulación conjunta hasta el quinto cobro, antes de su depósito. Primero se reparten los vencimientos entre cheques anteriores y luego se usa el efectivo disponible. No guarda reservas.</p>
    {provisional?<p role="status">Reparto provisional: confirma los datos antes de usar el importe sin asignar.</p>:null}
    {gaps.length>0 && <p role="alert">Primer faltante en el reparto · {gaps[0].date} · {gaps[0].name} · {usd(gaps[0].missing)}</p>}
    {checks.map(c=><section key={c.date}><h3>{c.date} · {usd(c.free)} sin asignar{provisional?" · provisional":""}</h3>
      {c.covered>0 && <p>Déficit anterior · {usd(c.covered)}</p>}
      {c.items.map((t,i)=><div className="pay-line" key={i}><span>{t.name} · {t.date}</span><b>{usd(t.cents)}</b></div>)}
    </section>)}
  </details>;
}

import {useState} from "react";
import {simulate} from "./weekly";
export function Purchase({plan,input,today,initiallyOpen=false,provisional=Boolean(plan?.warnings?.length)}){
  const [price,setPrice]=useState("");
  const [date,setDate]=useState(today);
  const result=simulate(plan,input,today,date,price);
  return <details className="pay-box" open={initiallyOpen||undefined}><summary>Simular una compra · 365 días</summary>
    <p>Un pago antes del depósito. Saldo combinado, sin registrar movimientos.</p>
    {provisional?<p role="note">Simulación provisional: el resultado no es dinero confirmado para gastar.</p>:null}
    <label>Precio USD <input className="edit" type="number" inputMode="decimal" min=".01" step=".01" value={price} onChange={e=>setPrice(e.target.value)}/></label>
    <label>Fecha <input className="edit" type="date" min={today} value={date} onChange={e=>setDate(e.target.value)}/></label>
    {result?<div role="status"><p>Mínimo base {usd(result.base)} → con compra {usd(result.low)}</p>
      <p>Primer día bajo el mínimo protegido · {result.gap?.date||"ninguno"} {result.gap?.items.map(t=>t.name).join(", ")}</p>
      <p>Primera fecha viable {provisional?"en este escenario provisional":"desde la elegida"} · {result.viable||"ninguna en la proyección"}</p>
    </div>:<p>Indica un precio positivo en centavos o dólares y una fecha dentro de los próximos 365 días.</p>}
  </details>;
}
