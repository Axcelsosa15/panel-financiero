import { ExpandableCard } from "../simple/PressableCard.jsx";
import { CardDetailRows,moneyRecorded } from "../simple/CardDetails.jsx";
import {useMaster} from "../master/Master.jsx";
import {immersiveHref} from "../master/immersiveRoutes.js";
import { useMemo, useState } from "react";
import { money, fechaCorta } from "../format";
import { buildLiquidityTimeline, liquidityCashForecast } from "../liquidityTimeline";
import { cashForecastDefaults, FORECAST_HORIZONS } from "../cashForecast";
import { relativeDay, cushionNeeded, stepDay, dayChange, riskDays } from "../liquidezStats";
import "./liquidityTimeline.css";

const rangeOptions=[7,14,30,60,90];
const moneyClass = n => n < 0 ? "fm-negative" : "";
const signClass = n => n < 0 ? "fm-negative" : n > 0 ? "fm-positive" : "";
const balanceLabel = n => n == null ? "Saldo sin confirmar" : money(n);
const signed = n => n == null ? "Sin confirmar" : (n > 0 ? "+" : n < 0 ? "−" : "") + money(Math.abs(n));
const recurringStatus=row=>row.reserveCents>0?"Incluido en escenario":row.overlap?
  (["fixed","debt"].includes(row.overlap.source)?"Coincide con vencimiento":"Sin reserva adicional"):
  row.reserveCents==null?"Cuenta por confirmar":"Sin débito de efectivo";
function RecurringLiquidityCard({recurring}){
  if(!recurring)return null;
  return <ExpandableCard as="div" label="recurrentes por confirmar" data-recurring-summary="true" style={{gridColumn:"1 / -1"}} summary={<>
    <span>Recurrentes por confirmar</span><strong>{recurring.rows.length||"Por revisar"}</strong>
    <small>{recurring.additionalOut>0?money(recurring.additionalOut)+" en escenario":"Sin reserva adicional"}</small>
  </>} details={<CardDetailRows rows={recurring.rows.map(row=>[row.name+" · "+fechaCorta(row.date),moneyRecorded(row.cents/100)+" · "+recurringStatus(row)])}
    note={recurring.rows.length?"No son pagos registrados.":"Reglas con datos por revisar."}/>}/>;
}

function LiquidityChart({ rows, active, onPick, paydayReference }) {
  // A null baseline cannot be plotted as zero (nor connected to a known day).
  if (!rows.length || rows.some(r=>[r.opening,r.closing,r.minimum].some(n=>n==null))) {
    return <p className="fm-empty">Gráfico no disponible: saldo sin confirmar. <a href="#/cuentas">Revisar cuentas</a>.</p>;
  }
  const values=rows.flatMap(r=>[r.closing,r.minimum,r.opening]);
  const high=Math.max(0,...values), low=Math.min(0,...values), spread=Math.max(1,high-low);
  const width=720,height=156,left=8,right=712,top=12,bottom=150;
  const step=(right-left)/rows.length;
  const x=i=>left+(i+.5)*step;
  const y=n=>top+(high-n)/spread*(bottom-top);
  const zero=y(0);
  const points=rows.map((r,i)=>x(i)+","+y(r.minimum)).join(" ");
  const tickIndices=[...new Set([0,Math.round((rows.length-1)/3),Math.round((rows.length-1)*2/3),rows.length-1])];
  const paydayIndex=rows.findIndex(row=>row.date===paydayReference);
  const paydayLabel=paydayReference ? `Fecha sugerida de Cheque: ${fechaCorta(paydayReference)} · no suma ingreso` : "";
  return <div className="lt-chart-wrap">
    <div className="lt-chart-scale" role="group" aria-label="Rango vertical del gráfico"><span><small>Máximo de escala</small><strong>{money(high)}</strong></span><span><small>Mínimo de escala</small><strong>{money(low)}</strong></span></div>
    <svg className="lt-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Gráfico diario de saldo al cierre y mínimo intradía proyectados${paydayIndex>=0?`. ${paydayLabel}`:""}`}>
      {[top,(top+bottom)/2,bottom].map(line=><line key={line} x1={left} y1={line} x2={right} y2={line} className="lt-grid"/>)}
      <line x1={left} y1={zero} x2={right} y2={zero} className="lt-zero"/>
      {rows.map((r,i)=><g key={r.date}>
        {active===r.date&&<rect x={left+i*step} y={top-3} width={step} height={bottom-top+6} rx={2} className="lt-selected-bar"/>}
        <rect x={x(i)-Math.max(1,step*.31)} y={Math.min(y(r.closing),zero)} width={Math.max(2,step*.62)} height={Math.max(1,Math.abs(y(r.closing)-zero))} rx={Math.min(3,step*.18)} className={r.closing<0?"lt-bar lt-bar-negative":"lt-bar"}/>
        <rect x={left+i*step} y={top-3} width={step} height={bottom-top+6} className="lt-hit" onClick={()=>onPick(r.date)}><title>{fechaCorta(r.date)+" · cierre "+money(r.closing)}</title></rect>
      </g>)}
      {paydayIndex>=0?<line data-payday-reference={paydayReference} x1={x(paydayIndex)} x2={x(paydayIndex)} y1={top} y2={bottom} className="lt-payday-reference"/>:null}
      <polyline points={points} className="lt-minimum-line" />
      {rows.map((r,i)=>r.minimum<0?<circle key={r.date} cx={x(i)} cy={y(r.minimum)} r={Math.min(3,step*.27)} className="lt-risk-dot"/>:null)}
    </svg>
    <div className="lt-chart-dates">{tickIndices.map(i=><span key={i} className="lt-date-tick" data-tick-index={i} style={{"--lt-tick-x":x(i)/width*100+"%"}}><span className="lt-date-label">{fechaCorta(rows[i].date)}</span></span>)}</div>
    <div className="lt-chart-legend"><span><i className="lt-key"/> Saldo al cierre</span><span><i className="lt-key lt-key-min"/> Mínimo del día</span><span><i className="lt-key lt-key-risk"/> Déficit</span>{paydayLabel?<span className="lt-payday-legend">{paydayIndex>=0?<i className="lt-key lt-key-payday" aria-hidden="true"/>:null}{paydayLabel}{paydayIndex<0?" · fuera del horizonte":""}</span>:null}<span className="lt-chart-tip">Toca una barra para ver ese día</span></div>
  </div>;
}

function CashForecastChart({ rows, floor }) {
  if (!rows.length || rows.some(r => [r.opening, r.closing, r.low].some(n => n == null))) {
    return <p className="fm-empty">Gráfico del pronóstico no disponible: saldo o escenario por confirmar. <a href="#/cuentas">Revisar cuentas</a>.</p>;
  }
  const values = rows.flatMap(r => [r.closing, r.low, r.opening, floor]);
  const high = Math.max(0, ...values), low = Math.min(0, ...values), spread = Math.max(1, high - low);
  const width = 720, height = 156, left = 8, right = 712, top = 12, bottom = 150;
  const step = (right - left) / rows.length;
  const x = i => left + (i + .5) * step;
  const y = n => top + (high - n) / spread * (bottom - top);
  const points = rows.map((r, i) => x(i) + "," + y(r.low)).join(" ");
  const tickIndices = [...new Set([0, Math.round((rows.length - 1) / 3), Math.round((rows.length - 1) * 2 / 3), rows.length - 1])];
  return <div className="cf-chart-wrap">
    <svg className="cf-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Pronóstico diario de saldo consolidado">
      {[top, (top + bottom) / 2, bottom].map(line => <line key={line} x1={left} y1={line} x2={right} y2={line} className="lt-grid"/>)}
      <line x1={left} y1={y(0)} x2={right} y2={y(0)} className="lt-zero"/>
      {floor > 0 ? <line x1={left} y1={y(floor)} x2={right} y2={y(floor)} className="cf-floor-line"/> : null}
      <polyline points={points} className="lt-minimum-line"/>
      {rows.map((r, i) => r.low < floor ? <circle key={r.date} cx={x(i)} cy={y(r.low)} r={Math.min(3, step * .27)} className="lt-risk-dot"/> : null)}
    </svg>
    <div className="lt-chart-dates">{tickIndices.map(i => <span key={i} className="lt-date-tick" data-tick-index={i} style={{"--lt-tick-x": x(i) / width * 100 + "%"}}><span className="lt-date-label">{fechaCorta(rows[i].date)}</span></span>)}</div>
  </div>;
}

function CashForecastPanel({ state }) {
  const defaults = useMemo(() => cashForecastDefaults(state), [state]);
  const [horizon, setHorizon] = useState(30);
  // A null draft follows cloud updates until the first intentional edit.
  const [weeklyDraft, setWeeklyDraft] = useState(null);
  const weekly = weeklyDraft ?? defaults.weekly;
  const [nextDraft, setNextDraft] = useState(null);
  // A remaining-deposit override is scoped to the next payday; never carry
  // it forward automatically to a different cycle after a date rollover.
  const nextNet = nextDraft?.payday === defaults.payday ? nextDraft.amount : "";
  const forecast = useMemo(() => liquidityCashForecast(state, horizon, weekly, nextNet), [state, horizon, weekly, nextNet]);
  const lowLabel = forecast.minimum == null ? "Por confirmar" : money(forecast.minimum);
  const floorDrop = forecast.firstBelowFloor;
  return <section className="cf-panel" aria-label="Pronóstico de flujo de caja">
    <div className="fm-heading fm-wrap">
      <div>
        <h2>Pronóstico de flujo de caja</h2>
        <p className="hint">{fechaCorta(forecast.today)} – {fechaCorta(forecast.horizon)} · saldo líquido, cobros, planes de ingreso, fijos, mínimos, cuotas y gastos planeados. Solo lectura.</p>
      </div>
      <div className="cf-horizons" role="group" aria-label="Horizonte del pronóstico">
        {FORECAST_HORIZONS.map(n => <button type="button" key={n} className="ghost cf-horizon-btn" aria-pressed={horizon === n} onClick={() => setHorizon(n)}>{n} días</button>)}
      </div>
    </div>
    <div className="cf-kpis">
      <ExpandableCard as="article" label="saldo líquido hoy" summary={<><span>Saldo líquido hoy</span><strong>{forecast.start == null ? "Sin confirmar" : money(forecast.start)}</strong><small>Banco y efectivo</small></>} details={<CardDetailRows rows={[["Banco y efectivo hoy",moneyRecorded(forecast.start)]]} note={forecast.provisional?"Pronóstico provisional.":"Saldo inicial registrado del escenario."} href="#/cuentas"/>}/>
      <ExpandableCard as="article" label="punto más bajo" summary={<><span>Punto más bajo</span><strong className={forecast.minimum < 0 || forecast.belowFloor ? "fm-negative" : ""} data-forecast-low>{lowLabel}</strong><small>{forecast.minimumDate ? fechaCorta(forecast.minimumDate) + " · " + relativeDay(forecast.today, forecast.minimumDate) : "Sin fecha"}</small></>} details={<CardDetailRows rows={[["Fecha mínima",forecast.minimumDate?fechaCorta(forecast.minimumDate):"Por confirmar"],["Saldo mínimo",moneyRecorded(forecast.minimum)]]} note="Mínimo de la proyección con el horizonte y entradas seleccionadas."/>}/>
      <ExpandableCard as="article" label="saldo protegido" summary={<><span>Baja del mínimo</span><strong className={floorDrop ? "fm-negative" : ""} data-forecast-floor-date>{floorDrop ? fechaCorta(floorDrop) : forecast.provisional ? "Por confirmar" : "No baja"}</strong><small>{floorDrop ? "Saldo protegido " + money(forecast.floor) : forecast.provisional ? "Proyección provisional" : "Se mantiene en o sobre " + money(forecast.floor)}</small></>} details={<CardDetailRows rows={[["Saldo protegido",moneyRecorded(forecast.floor)],["Primer descenso",floorDrop?fechaCorta(floorDrop):forecast.provisional?"Por confirmar":"No baja"]]} note="Proyección, no saldo confirmado."/>}/>
      <ExpandableCard as="article" label="saldo al día final" summary={<><span>Saldo al día {horizon}</span><strong className={forecast.closing < 0 ? "fm-negative" : ""}>{forecast.closing == null ? "Sin confirmar" : money(forecast.closing)}</strong><small>Cierre del horizonte</small></>} details={<CardDetailRows rows={[["Inicio",moneyRecorded(forecast.start)],["Cierre",moneyRecorded(forecast.closing)],["Horizonte",horizon+" días"]]} note={forecast.provisional?"Pronóstico provisional.":"Escenario de solo lectura."}/>}/>
    </div>
    <div className="cf-horizon-grid" aria-label="Mínimos a 30, 60 y 90 días">
      {forecast.horizons.map(row => <ExpandableCard as="article" key={row.days} label={`mínimo a ${row.days} días`} summary={<><span>{row.days} días</span><strong className={row.low != null && (row.low < forecast.floor || row.low < 0) ? "fm-negative" : ""}>{row.low == null ? "—" : money(row.low)}</strong><small>{row.lowDate ? fechaCorta(row.lowDate) : "Sin fecha"}{row.firstBelowFloor && row.firstBelowFloor !== row.lowDate ? " · bajo el mínimo el " + fechaCorta(row.firstBelowFloor) : row.firstBelowFloor ? " · bajo el mínimo" : ""}</small></>} details={<CardDetailRows rows={[["Mínimo proyectado",moneyRecorded(row.low)],["Fecha mínima",row.lowDate?fechaCorta(row.lowDate):"Por confirmar"],["Primer descenso",row.firstBelowFloor?fechaCorta(row.firstBelowFloor):"No detectado"]]} note={forecast.provisional?"Pronóstico provisional.":"Escenario de solo lectura."}/>}/>)}    </div>
    <label className="fm-control cf-weekly">Si gasto por semana
      <input className="edit" inputMode="decimal" aria-label="Si gasto por semana" value={weekly} onChange={e => setWeeklyDraft(e.target.value)} />
    </label>
    {weeklyDraft != null ? <button type="button" className="ghost cf-horizon-btn" onClick={()=>setWeeklyDraft(null)}>Usar gasto semanal de Cheque</button> : null}
    <label className="fm-control cf-weekly">Próximo cobro restante (opcional)
      <input className="edit" inputMode="decimal" aria-label="Próximo cobro restante" placeholder={defaults.net || "Sin importe guardado"} value={nextNet} onChange={e=>setNextDraft({payday:defaults.payday,amount:e.target.value})}/>
    </label>
    <p className="hint">Si ya recibiste un adelanto, pon solo lo que falta cobrar. Este importe solo cambia el próximo {fechaCorta(defaults.payday)}; los siguientes cobros usan el neto habitual. Deja vacío para usar Cheque. Los escenarios no guardan ni cambian tus datos. <a href="#/cheque">Abrir Cheque</a></p>
    <p className="hint">{forecast.net > 0 ? "Neto habitual " + money(forecast.net) + "." : "Sin cheque neto guardado: suma ingresos registrados y previstos con cuenta confirmada."}</p>
    {forecast.provisional ? <p className="hint" role="status"><strong>Pronóstico provisional.</strong> No confirma la cobertura.</p> : null}
    {forecast.warnings.length > 0 ? <ul className="cf-warnings">{forecast.warnings.map(text => <li key={text}>{text}</li>)}</ul> : null}
    <CashForecastChart rows={forecast.rows} floor={forecast.floor || 0} />
  </section>;
}

export default function LiquidityTimeline({state, projection, onOpenDay}) {
  const {powerhouse}=useMaster();
  const [days,setDays]=useState(14);
  const [account,setAccount]=useState("all");
  const [active,setActive]=useState(state.today);
  const [onlyRisk,setOnlyRisk]=useState(false);
  const timeline=useMemo(()=>buildLiquidityTimeline(state,days,account),[state,days,account]);
  const day=timeline.rows.find(r=>r.date===active)||timeline.rows[0];
  const recurring=timeline.recurring;
  const dayRecurring=(recurring?.rows||[]).filter(row=>row.date===day.date);
  const recurringDebits=dayRecurring.filter(row=>row.reserveCents>0).length;
  const risks=timeline.rows.filter(r=>r.minimum<0||r.risks.length);
  const visibleRows=onlyRisk?risks:timeline.rows;
  const next=timeline.nextIncome;
  const earliestRisk=[timeline.firstDeficit,timeline.firstAccountDeficit?.date].filter(Boolean).sort()[0];
  const excluded=timeline.excluded;
  const hasAccounts=timeline.accounts.length>0;
  const cushion=cushionNeeded(timeline);
  const riskCount=riskDays(timeline.rows);
  const focusName=timeline.focus==="all"?"todas las cuentas líquidas":(timeline.accounts.find(a=>String(a.id)===String(timeline.focus))?.name||"una cuenta");
  const prevDay=stepDay(visibleRows,day.date,-1), nextDay=stepDay(visibleRows,day.date,1);
  const change=dayChange(day), horizonChange=timeline.start == null || timeline.closing == null ? null : Math.round((timeline.closing-timeline.start)*100)/100;
  const unknown=timeline.unknownAccounts.length > 0;
  const provisional=timeline.provisional;
  const scopedAccounts=(projection?.accounts || []).filter(a=>a.kind!=="tarjeta" && (timeline.focus==="all" || String(a.id)===String(timeline.focus)));
  const invalidDates=scopedAccounts.reduce((sum,a)=>sum+a.invalidDatedLedger,0);
  return <><CashForecastPanel state={state}/><section className="lt-panel" aria-label="Proyección diaria de liquidez">
    <div className="fm-heading fm-wrap"><div><h2>Liquidez diaria</h2><p className="hint">{fechaCorta(timeline.today)} – {fechaCorta(timeline.horizon)} · proyección desde hoy para {focusName}</p></div>
      <div className="lt-controls">
        <label className="fm-control">Horizonte<select aria-label="Horizonte de liquidez" className="edit" value={days} onChange={e=>setDays(+e.target.value)}>{rangeOptions.map(n=><option key={n} value={n}>{n} días</option>)}</select></label>
        <label className="fm-control fm-account-control">Cuenta líquida<select aria-label="Cuenta de liquidez" className="edit" value={timeline.focus} onChange={e=>setAccount(e.target.value)}><option value="all">Todas las líquidas</option>{timeline.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      </div>
    </div>
    {!hasAccounts?<><p className="fm-empty">Agrega una cuenta líquida con saldo inicial para calcular tu disponibilidad. <a href="#/cuentas">Gestionar cuentas</a></p>{recurring?<div className="lt-snapshot"><RecurringLiquidityCard recurring={recurring}/></div>:null}</>:<>
      {provisional&&<p className="hint" role="status"><strong>Proyección provisional.</strong> {unknown?<>Saldo sin confirmar en {timeline.unknownAccounts.map(a=>a.name).join(", ")}. </>:null}{invalidDates>0?<>Hay {invalidDates} {invalidDates===1?"movimiento con fecha inválida":"movimientos con fecha inválida"}. </>:null}{timeline.provisionalTransfers>0?<>Hay transferencias sin conciliar. </>:null}{recurring?"Hay recurrentes por confirmar. ":""}{!unknown&&!invalidDates&&!timeline.provisionalTransfers&&!recurring?"Hay datos que requieren revisión. ":""}{recurring?"Los saldos son un escenario; no se confirma la cobertura. ":"Los riesgos y flujos registrados siguen visibles; no se confirma la cobertura. "}{unknown||invalidDates||timeline.provisionalTransfers||!recurring?<a href="#/cuentas">Revisar cuentas</a>:null}</p>}
      <div className="lt-kpis">
        <ExpandableCard as="article" label="disponible registrado" summary={<><span>Disponible registrado</span><strong>{balanceLabel(timeline.start)}</strong><small>Hoy, sin crédito</small></>} details={<CardDetailRows rows={scopedAccounts.map(row=>[row.name,moneyRecorded(row.current)])} note={provisional?"Saldo registrado provisional.":"Cuentas líquidas seleccionadas."} href="#/cuentas"/>}/>
        <ExpandableCard as="article" label="mínimo antes del ingreso" summary={<><span>{next?"Mínimo antes del ingreso":"Mínimo del horizonte"}</span><strong className={moneyClass(timeline.minBeforeIncome)}>{balanceLabel(timeline.minBeforeIncome)}</strong><small>{next?"Hasta "+fechaCorta(next.date):"No hay ingreso con fecha y cuenta"}</small></>} details={<CardDetailRows rows={timeline.rows.filter(row=>!next||row.date<=next.date).map(row=>[fechaCorta(row.date),moneyRecorded(row.minimum)])} note="Mínimos diarios del horizonte seleccionado."/>}/>
        <ExpandableCard as="article" label="próximo ingreso" summary={<><span>Próximo ingreso</span><strong>{next?money(next.amount):"Sin registrar"}</strong><small>{next?fechaCorta(next.date)+" ("+relativeDay(timeline.today,next.date)+") · "+next.name+(next.kind==="planned"?" (previsto)":" (registrado futuro)"):timeline.nextFriday?"Fecha sugerida de Cheque: "+fechaCorta(timeline.nextFriday)+" (no suma ingreso)":"Sin fecha de referencia"}</small></>} details={<CardDetailRows rows={next?[[next.name,moneyRecorded(next.amount)],["Fecha",fechaCorta(next.date)],["Origen",next.kind==="planned"?"Previsto":"Registrado futuro"]]:[]} empty="No hay ingreso con fecha y cuenta confirmada."/>}/>
        <ExpandableCard as="article" label="primer riesgo de liquidez" summary={<><span>Primer riesgo de liquidez</span><strong className={timeline.firstDeficit||timeline.firstAccountDeficit?"fm-negative":""}>{earliestRisk?fechaCorta(earliestRisk):provisional?"Por confirmar":"Sin déficit"}</strong><small>{earliestRisk?relativeDay(timeline.today,earliestRisk)+" · ":""}{earliestRisk&&earliestRisk===timeline.firstDeficit?"Saldo conjunto inferior a cero":earliestRisk?"Una cuenta quedaría en negativo":provisional?"Información incompleta":"Según movimientos asignados"}</small></>} details={<CardDetailRows rows={risks.map(row=>[fechaCorta(row.date),moneyRecorded(row.minimum)])} note={provisional?"Riesgo provisional: información incompleta.":"Días con saldo o cuenta en riesgo."}/>}/>
      </div>
      <LiquidityChart rows={timeline.rows} active={day.date} onPick={setActive} paydayReference={timeline.nextFriday}/>
      <div className="lt-snapshot"><ExpandableCard as="div" label="saldo final" summary={<><span>Saldo al final del horizonte</span><strong className={moneyClass(timeline.closing)}>{balanceLabel(timeline.closing)}</strong></>} details={<CardDetailRows rows={timeline.rows.slice(-1).map(row=>[fechaCorta(row.date),moneyRecorded(row.closing)])} note="Cierre previsto."/>}/><ExpandableCard as="div" label="menor saldo" summary={<><span>Menor saldo proyectado{timeline.minimumDate?" · "+fechaCorta(timeline.minimumDate):""}</span><strong className={moneyClass(timeline.minimum)}>{balanceLabel(timeline.minimum)}</strong></>} details={<CardDetailRows rows={timeline.rows.filter(row=>row.date===timeline.minimumDate).map(row=>[fechaCorta(row.date),moneyRecorded(row.minimum)])} note="Mínimo previsto."/>}/><ExpandableCard as="div" label="cambio en el horizonte" summary={<><span>Cambio en el horizonte</span><strong className={signClass(horizonChange)}>{signed(horizonChange)}</strong></>} details={<CardDetailRows rows={[["Inicio",moneyRecorded(timeline.start)],["Cierre",moneyRecorded(timeline.closing)]]} note="Diferencia del escenario, no saldo confirmado."/>}/><ExpandableCard as="div" label="días con riesgo" summary={<><span>{provisional?"Días con riesgo detectado":"Días con riesgo"}</span><strong className={riskCount?"fm-negative":""}>{provisional&&!riskCount?"Por confirmar":riskCount+"/"+timeline.rows.length}</strong></>} details={<CardDetailRows rows={risks.map(row=>[fechaCorta(row.date),moneyRecorded(row.minimum)])} note={provisional?"Datos por confirmar.":"Días con riesgo registrado en la proyección."}/>}/><RecurringLiquidityCard recurring={recurring}/></div>
      {(cushion.total>0||cushion.accounts.length>0)&&<div className="lt-cushion" role="status"><strong>{cushion.total>0?<>Te faltan {money(cushion.total)} para no quedar en negativo el {fechaCorta(cushion.date)} ({relativeDay(timeline.today,cushion.date)}).</>:<>{provisional?"El saldo total no está confirmado y ":"El total aguanta, pero "}{cushion.accounts.length===1?"una cuenta necesita fondos":"algunas cuentas necesitan fondos"} el {fechaCorta(cushion.accountDate)}.</>}</strong>{cushion.accounts.length>0&&<span>{cushion.accounts.map(a=>a.name+": faltan "+money(a.need)).join(" · ")}</span>}<span className="lt-cushion-actions"><a href="#/cuentas">Mover dinero entre cuentas</a><a href={powerhouse?immersiveHref("#/metas"):"#/metas"}>Mover o recortar previstos</a></span></div>}
      {timeline.firstAccountDeficit&&<p className="lt-risk-banner" role="status">Primera cuenta en riesgo: {timeline.firstAccountDeficit.accounts.map(a=>a.name+" "+money(a.minimum)).join(" · ")} el {fechaCorta(timeline.firstAccountDeficit.date)}. {provisional?"El saldo conjunto no está confirmado.":"Aunque el total sea positivo, las cuentas pueden necesitar fondos."}</p>}
      <div className="lt-details">
        <div className="lt-day-list"><div className="fm-heading fm-wrap"><h3>Desglose por día</h3><label className="fm-checkbox"><input type="checkbox" checked={onlyRisk} onChange={e=>{setOnlyRisk(e.target.checked);if(e.target.checked&&risks.length&&!risks.some(r=>r.date===day.date))setActive(risks[0].date);}}/> Solo riesgos</label></div>
          <div className="lt-list-scroll" aria-label="Saldos proyectados por día">
            <div className="lt-day-labels"><span>Fecha</span><span>Cierre</span><span>Mínimo</span><span>Riesgo</span></div>
            {visibleRows.length?visibleRows.map(r=><button type="button" key={r.date} aria-pressed={r.date===day.date} aria-label={"Liquidez "+r.date+(r.closing==null?" · saldo sin confirmar":"")} data-liquidity-date={r.date} className={"lt-day-row"+(r.date===day.date?" lt-active":"")} onClick={()=>setActive(r.date)}><span>{fechaCorta(r.date)}{r.date===timeline.today&&<em className="lt-today"> hoy</em>}</span><strong className={moneyClass(r.closing)}>{money(r.closing)}</strong><span className={moneyClass(r.minimum)}>{money(r.minimum)}</span><span className={r.minimum<0||r.risks.length?"lt-risk-label":provisional?"muted":"lt-safe-label"}>{r.minimum<0?"Total":r.risks.length?"Cuenta":provisional?"Por confirmar":"—"}</span></button>):<p className="fm-empty">{provisional?"No se detectaron riesgos con los datos disponibles. El saldo y los riesgos pendientes siguen por confirmar.":<>No hay días con riesgo en estos {days} días. Ni el total ni ninguna cuenta queda en negativo.</>}</p>}
          </div>
        </div>
        <article className="lt-inspector"><div className="fm-heading lt-inspector-head"><div className="lt-step"><button type="button" className="ghost lt-step-btn" aria-label="Día anterior" disabled={!prevDay} onClick={()=>prevDay&&setActive(prevDay)}>‹</button><h3>{fechaCorta(day.date)} <small>{relativeDay(timeline.today,day.date)}</small></h3><button type="button" className="ghost lt-step-btn" aria-label="Día siguiente" disabled={!nextDay} onClick={()=>nextDay&&setActive(nextDay)}>›</button></div><button className="ghost fm-small" type="button" onClick={()=>onOpenDay(day.date,timeline.focus)}>Ver agenda</button></div>
          <dl><div><dt>Saldo inicial</dt><dd>{balanceLabel(day.opening)}</dd></div><div><dt>Entradas netas</dt><dd className={day.incoming>0?"fm-positive":""}>{day.incoming>0?"+":""}{money(day.incoming)}</dd></div><div><dt>Salidas netas</dt><dd className={day.outgoing>0?"fm-negative":""}>{day.outgoing>0?"−":""}{money(day.outgoing)}</dd></div><div><dt>Cambio del día</dt><dd className={signClass(change)}>{signed(change)}</dd></div><div><dt>Saldo mínimo estimado</dt><dd className={moneyClass(day.minimum)}>{balanceLabel(day.minimum)}</dd></div><div><dt>Saldo al cierre</dt><dd className={moneyClass(day.closing)}>{balanceLabel(day.closing)}</dd></div></dl>
          {dayRecurring.length?<section className="pf-inline-trace" aria-label="Recurrentes del día" data-recurring-readonly="true"><h4>Por confirmar</h4><dl>{dayRecurring.map(row=><div key={row.key}><dt>{row.name}<small className="muted" style={{display:"block"}}>{recurringStatus(row)}</small></dt><dd style={{flexShrink:0}}>{moneyRecorded(row.cents/100)}</dd></div>)}</dl></section>:null}
          {day.risks.length>0&&<div className="lt-account-risks"><strong>Cuentas en riesgo</strong>{day.risks.map(a=><p key={a.id}>{a.name} <b className="fm-negative">{money(a.minimum)}</b></p>)}</div>}
          <p className="hint">{day.events===0?(dayRecurring.length?day.closing==null?"Saldo sin confirmar; sin débito adicional.":"Sin débito adicional en esta proyección.":day.closing==null?"Sin movimientos vinculados este día; el saldo sigue sin confirmar.":"Sin movimientos este día: el saldo pasa igual al siguiente."):<>{recurringDebits?day.events===1?"1 evento del escenario":day.events+" eventos del escenario":day.events === 1 ? "1 movimiento vinculado" : `${day.events} movimientos vinculados`}. {day.unknownTime?"Sin hora: las salidas se prueban primero y las entradas al final.":"Ordenado según horas registradas."}</>}</p>
        </article>
      </div>
      <div className="lt-coverage">
        <h3>Fuera del cálculo <span>(todas las cuentas)</span></h3>
        <div className="lt-coverage-grid">
          <div><span>Vencimientos pendientes hasta el horizonte</span><strong>{money(excluded.dueOut)}</strong><small>{excluded.due} obligaciones · {excluded.dueUnknown} sin monto{excluded.due>0&&<> · <a className="lt-revisar" href="#/proximos">Revisar</a></>}</small></div>
          <div><span>Previstos vencidos sin confirmar</span><strong>{money(excluded.overdueOut)}</strong><small>{excluded.overdue} movimientos{excluded.overdue>0&&<> · <a href={powerhouse?immersiveHref("#/metas"):"#/metas"}>Confirmar o mover</a></>}</small></div>
          <div><span>Movimientos sin cuenta vinculada</span><strong>{money(excluded.unassignedOut)} salidas</strong><small>{money(excluded.unassignedIn)} ingresos · {excluded.unassigned} movimientos{excluded.unassigned>0&&<> · <a href="#/detalle#sin-cuenta">Asignar cuenta</a></>}</small></div>
          <div><span>Previstos sin fecha o monto</span><strong>{excluded.undated+excluded.unknownAmount}</strong><small>{excluded.undated+excluded.unknownAmount>0?<a href={powerhouse?immersiveHref("#/metas"):"#/metas"}>Completar en Próximos</a>:"Todo completo"}</small></div>
        </div>
        {excluded.incompleteTransfer>0&&<p className="lt-risk-banner">{excluded.incompleteTransfer === 1 ? "1 parte de una transferencia incompleta incluida" : `${excluded.incompleteTransfer} partes de transferencias incompletas incluidas`} según el libro. <a href="#/cuentas">Revisar en Cuentas</a></p>}
        <p className="hint">No se restan obligaciones sin cuenta para evitar duplicar pagos que ya anotaste como previstos. Esta proyección no garantiza disponibilidad real; no incluye saldos bancarios en vivo, crédito ni ingresos sin registrar. <a href="#/proximos">Revisar vencimientos</a> · <a href={powerhouse?immersiveHref("#/metas"):"#/metas"}>Revisar previstos</a></p>
      </div>
    </>}
  </section></>;
}
