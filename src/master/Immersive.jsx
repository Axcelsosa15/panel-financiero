import { ExpandableCard,PressableSurface } from "../simple/PressableCard.jsx";
import { CardDetailRows,CanonicalCardDetail,moneyRecorded } from "../simple/CardDetails.jsx";
import { trazaPatrimonio,trazaDeudas,trazaLiquido } from "../trazaCuentas.js";
import PendingPlansNotice from "../PendingPlansNotice.jsx";
import {useLayoutEffect,useRef} from "react";
import NavIcon from "../NavIcon.jsx";
import Gota from "../Gota.jsx";
import { TabOrderEditor, useActiveTabVisibility, useTabOrder } from "../simple/TabOrderEditor.jsx";
import {money,fechaCorta} from "../format.js";
import {usePaycheckPeek} from "../simple/PaycheckPeek.jsx";
import {pendingTxns,todayTxns} from "../simple/simpleModel.js";
import {patrimonialSummary} from "./patrimonialSummary.js";
import {immersiveRoute,immersiveHref,IMMERSIVE_HOME,IMMERSIVE_PURCHASE} from "./immersiveRoutes.js";
import {FLOWS} from "../simple/routes.js";
import Hoy from "../simple/Hoy.jsx";
import Rutina from "../simple/Rutina.jsx";
import Patrones from "../simple/Patrones.jsx";
import Retos from "../simple/Retos.jsx";
import Organizar from "../simple/Organizar.jsx";
import Futuro from "../simple/Futuro.jsx";
import PagosFijos from "../simple/PagosFijos.jsx";
import Mas from "../simple/Mas.jsx";
import {Purchase} from "../Weekly.jsx";
import {useMaster} from "./Master.jsx";
import "./immersive.css";

const usd=v=>v==null?"—":money(v,{digits:2});
const link=(path)=>immersiveHref("#"+path);
const daily=[["/rutina","Rutina"],["/hoy/anotar","Anotar"],["/hoy/cierre","Cierre"],["/hoy/patrones","Patrones"],["/hoy/retos","Retos"],["/plan/pendientes","Pendientes"]];
const sections={
 hoy:daily,
 plan:[["/plan","Varios gastos"],["/plan/pendientes","Pendientes"],["/plan/presupuesto","Topes"],["/presupuesto","Límites completos"],["/mes","Mes"],["/detalle","Movimientos"],["/cheque","Cheques"]],
 deudas:[["/deudas","Acreedores"],["/plan/pagos-fijos","Pagos fijos"],["/simulador","Simulador"],["/proximos","Cuotas"]],
 metas:[["/metas/resumen","Resumen"],["/etapas","Etapas"],["/metas","Previstos"],["/metas/apartar","Apartar"],["/metas/ideas","Ideas"],["/anual","Anual"]],
 patrimonio:[["/cuentas","Cuentas"],["/balance","Balance"],["/mapa-financiero","Calendario y mapa"],["/equity","Capital"],["/prop-firms","Fondeo"],["/panorama","Panorama"]],
 herramientas:[["/ajustes","Ajustes"],["/categorias","Categorías"],["/ayuda","Guía"],["/mas","Más"]]
};
export function ImmersiveRelated({route,draftScope}){
 const current=immersiveRoute(route);
 const canonical=route?.split("/").slice(0,2).join("/");
 const group=current?.group||Object.entries(sections).find(([,items])=>items.some(([p])=>p===canonical))?.[0];
 const show=!!group&&current?.kind!=="home"&&(current||["/cheque","/presupuesto","/deudas","/etapas","/proximos"].includes(canonical));
 const tabs=show?[
   {id:"home",label:"Hoy",href:"#"+IMMERSIVE_HOME,home:true},
   ...sections[group].map(([path,label])=>({id:path,label,href:link(path),home:false})),
   ...(group==="plan"?[{id:"purchase",label:"Simular compra",href:"#"+IMMERSIVE_PURCHASE,home:false}]:[])
 ]:[];
 const active=tabs.find(tab=>tab.href==="#"+route)?.id;
 const preference=useTabOrder({draftScope,section:group?"full/"+group:"",tabs});
 const tabsRef=useRef(null);
 useActiveTabVisibility(tabsRef,active,JSON.stringify([preference.order,route]));
 if(!show)return null;
 return <>
   <nav className="im-context pf-ordered-tabs" aria-label="Vistas del flujo" ref={tabsRef}>
     {preference.orderedTabs.map(tab=><a className={tab.home?"im-context-home":undefined} key={tab.id} href={tab.href} aria-current={tab.id===active?"page":undefined}>{tab.label}</a>)}
     <Gota activa={active}/>
   </nav>
   <div className="pf-flow-order"><TabOrderEditor preference={preference} activeId={active} label="Vistas del flujo"/></div>
 </>;
}
export function ImmersiveDock({route,navOpen,onToggle}){
 const current=immersiveRoute(route);
 const parent=current?.parent||route;
 const items=[[IMMERSIVE_HOME,"/hoy","Hoy"],["/cheque","/cheque","Cheques"],["/detalle","/detalle","Movimientos"],["/deudas","/deudas","Deudas"]];
 return <nav className="im-mobile-dock" aria-label="Navegación principal móvil">
 {items.map(([href,id,label])=><a href={"#"+href} key={href} aria-current={(parent===id||parent.startsWith(id+"/")||id==="/detalle"&&parent.startsWith("/mes"))?"page":undefined}><NavIcon href={id} fallback="·"/><span>{label}</span></a>)}
 <Gota activa={route}/>
 <button type="button" className="nav-toggle" aria-label={navOpen?"Cerrar menú":"Más: abrir menú"} aria-expanded={navOpen} aria-controls="main-side-panel" onClick={onToggle}><span aria-hidden="true">•••</span><span>Más</span></button>
 </nav>;
}
function useImmersiveLinks(ref,token){
 useLayoutEffect(()=>{
  const root=ref.current;if(!root)return;
  function rewrite(){for(const a of root.querySelectorAll("a[href^='#/']")){
   if(a.target||a.hasAttribute("data-salir-del-marco"))continue;
   const href=a.getAttribute("href"),next=immersiveHref(href);
   if(next!==href)a.setAttribute("href",next);
  }}
  rewrite();
  if(typeof MutationObserver!=="function")return;
  const observer=new MutationObserver(rewrite);
  observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:["href"]});
  return ()=>observer.disconnect();
 },[ref,token]);
}

function Metric({title,value,detail,href,breakdown}){
 return <ExpandableCard as="article" className="im-metric" label={title} summary={<><span>{title}</span><strong className={value!=null&&value<0?"im-negative":""}>{usd(value)}</strong><small>{detail}</small><a className="im-metric-arrow" href={href} aria-label={`Abrir origen de ${title}`}>↗</a></>} details={breakdown}/>
}
function Card({title,subtitle,action,children}){
 return <section className="im-card"><header><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{action}</header><div className="im-card-body">{children}</div></section>
}
function Decision({href,label,description,meta}){
 return <PressableSurface as="a" className="im-decision" href={href}><div><b>{label}</b><small>{description}</small></div><strong>{meta||"→"}</strong></PressableSurface>
}
function Cockpit({state,onQuickAdd}){
 const peek=usePaycheckPeek(state,true);
 const plan=peek.plan&&!peek.plan.error?peek.plan:null;
 const pat=patrimonialSummary(state),moves=todayTxns(state),pending=pendingTxns(state);
 const cashAccounts=state.accounts?.rows?.filter(a=>["banco","efectivo"].includes(a.kind))||[];
 const cashKnown=!peek.cashConfidence?.provisional&&cashAccounts.length>0&&cashAccounts.every(a=>a.openingBalance!==null&&a.openingBalance!==undefined&&a.openingBalance!=="");
 const incomplete=Boolean(peek.provisional||!cashKnown);
 const margin=plan?(plan.shortfall>0?-plan.shortfall:plan.available):null;
 const dueItems=(plan?.timeline||[]).filter(r=>r.date<=peek.input.payday).flatMap(r=>r.items.map(i=>({...i,date:r.date})));
 const journal=state.journal||{},close=Boolean(journal.today),quality=pat.warnings.length;
 const dataReady=state.accounts?.rows?.length||state.debts?.rows?.length||moves.length;
 const amountLabel=margin===null?"Configura tu cheque":margin<0?(peek.cashConfidence?.provisional?"Falta provisional para cubrir el plan":"Falta para cubrir el plan"):incomplete?(plan?.pendingPlans?.count?"Margen provisional sin previstos":"Margen provisional"):"Margen estimado hasta el cobro";
 return <main className="tower im-cockpit" aria-label="Centro de decisiones financiero">
 <header className="im-heading"><div><p>CONTROL FINANCIERO · {fechaCorta(state.today)}</p><h1>Hoy</h1><span>Tu próximo cobro, compromisos y decisiones en una sola vista.</span></div><div className="im-heading-actions"><a className="workspace-button" href={link("/rutina")}>Recorrido diario</a><a className="workspace-button is-primary" href="#/cheque">Plan semanal</a></div></header>
 <div className="im-hero-grid">
  <ExpandableCard className={"im-hero"+(margin!==null&&margin<0?" im-hero-risk":"")} aria-label="Margen hasta el cobro" label="margen hasta el cobro" summary={<>
   <p>CHEQUE · HASTA {fechaCorta(peek.input.payday)}</p><h2 data-im-margin={margin===null?"unknown":margin}>{usd(margin)}</h2>
   <div className="im-hero-label">{amountLabel}</div>
   <p className="im-hero-note">{plan?"Proyección del escenario guardado, después de gastos, vencimientos y saldo protegido. No es un depósito confirmado. No descuenta pagos posteriores al cobro.":"Completa el saldo operativo, cheque neto y gastos para calcularlo sin inventar datos."}</p>
   <dl><div><dt>Banco y efectivo hoy</dt><dd>{cashKnown?usd(Number(peek.input.cash)):peek.input.cash!==""?usd(Number(peek.input.cash))+" · parcial":"—"}</dd></div><div><dt>Vencimientos reservados</dt><dd>{usd(plan?.due)}</dd></div><div><dt>Saldo mínimo protegido</dt><dd>{plan?usd(Number(peek.input.floor)): "—"}</dd></div></dl>
   <PendingPlansNotice plan={plan} state={state} payday={peek.input.payday}/>
   {plan&&incomplete?<p className="im-hero-note">Hay datos incompletos o movimientos sin cuenta; confirma antes de gastar.</p>:null}
   <div className="im-hero-actions"><a href="#/cheque" className="im-primary">Ver distribución del cheque →</a><button type="button" onClick={onQuickAdd} className="im-secondary">Registrar movimiento</button></div>
  </>} details={<CardDetailRows rows={dueItems.map(row=>[`${row.name} · ${fechaCorta(row.date)}`,moneyRecorded(row.amount)])} empty={plan?"No hay vencimientos conocidos hasta el cobro.":"Completa el escenario del cheque."} note={incomplete?"Proyección con datos por confirmar.":"Vencimientos reservados, no gastos pagados."} href="#/cheque"/>}/>
  <div className="im-metrics">
   <Metric title={quality?"Patrimonio provisional":"Patrimonio neto"} value={pat.net} detail={quality?"Ver datos incompletos":"Activos menos pasivos registrados"} href="#/balance" breakdown={<CanonicalCardDetail trace={()=>trazaPatrimonio(state,pat.net)} href="#/balance"/>}/>
   <Metric title="Deuda registrada" value={pat.debt} detail={pat.missing?pat.missing+" deudas incompletas":"Ver acreedores"} href="#/deudas" breakdown={<CanonicalCardDetail trace={()=>trazaDeudas(state,pat.debt)} href="#/deudas"/>}/>
   <Metric title="Saldo sin tarjetas" value={pat.liquid} detail="No equivale a dinero libre" href="#/cuentas" breakdown={<CanonicalCardDetail trace={()=>trazaLiquido(state,pat.liquid)} href="#/cuentas"/>}/>
   <Metric title="Ahorro registrado" value={pat.savings} detail="Ahorro y capital" href="#/equity#ahorros" breakdown={<CardDetailRows rows={(state.savings?.rows||[]).map(row=>[row.name,moneyRecorded(row.balance)])} note="Ahorros registrados, no ingresos confirmados." href="#/equity#ahorros"/>}/>
  </div>
 </div>
 {!dataReady?<div className="im-empty"><b>Prepara tu primera semana.</b> <a href="#/cuentas">Agrega una cuenta</a>, <a href="#/deudas">registra obligaciones</a> o <a href="#/ayuda#importar">importa tu respaldo</a>.</div>:null}
 <div className="im-board">
  <Card title="Centro de decisiones" subtitle="Qué necesita revisión antes de cobrar." action={<a href="#/proximos">Todos ↗</a>}>
   {dueItems.length?dueItems.slice(0,3).map((r,i)=><Decision key={r.date+"-"+i} href="#/proximos" label={r.name} description={fechaCorta(r.date)+" · vencimiento del escenario"} meta={usd(r.amount)}/>):<p className="im-muted">{plan?"Sin vencimientos conocidos antes del próximo cobro.":"El plan aún no tiene un escenario completo."}</p>}
   <Decision href={link("/plan/pendientes")} label="Clasificar pendientes" description="Anotaciones sin categoría" meta={String(pending.length)}/>
   {quality?<Decision href="#/panorama" label="Calidad de datos" description="Revisar saldos, tarjetas y movimientos" meta={String(quality)+" alertas"}/>:null}
   <Decision href={"#"+IMMERSIVE_PURCHASE} label="Simular antes de gastar" description="Comprueba el saldo proyectado sin registrar una compra"/>
  </Card>
  <Card title="Tu rutina financiera" subtitle="Una acción corta a la vez." action={<a href={link("/rutina")}>Ver rutina ↗</a>}>
   <Decision href={link("/hoy/anotar")} label="01 · Anotar" description="Registrar un movimiento con el formulario real"/>
   <Decision href={link("/hoy/cierre")} label="02 · Cierre del día" description={close?"Cierre registrado":"Cierre opcional pendiente"} meta={close?"✓":""}/>
   <Decision href={link("/hoy/patrones")} label="03 · Patrones" description="Evidencia de tus días registrados"/>
   <Decision href={link("/hoy/retos")} label="04 · Retos y espera" description="Control de compras impulsivas"/>
  </Card>
  <Card title="Movimientos de hoy" subtitle="Solo anotaciones reales, sin patas de transferencias." action={<a href="#/detalle">Libro ↗</a>}>
   {moves.length?moves.slice(0,5).map(t=><Decision key={t.id} href={"#/mes/"+(t.monthId??state.activeMonth?.id)+"#mov-"+t.id} label={t.name||t.notes||"Sin categoría"} description={t.section+" · "+(t.time||"sin hora")} meta={usd(t.amount)}/>):<p className="im-muted">Todavía no hay movimientos anotados hoy.</p>}
   <a href={link("/plan")}>Registrar varios gastos →</a>
  </Card>
  <Card title="Metas y planificación" subtitle="Planeado no significa pagado." action={<a href={link("/metas/resumen")}>Metas ↗</a>}>
   <Decision href="#/etapas" label="Etapa financiera" description="Emergencia, estabilidad y crecimiento"/>
   <Decision href={link("/metas")} label="Entradas y salidas previstas" description="Confirma únicamente lo que ocurrió"/>
   <Decision href={link("/metas/apartar")} label="Apartar dinero" description="Reserva del plan sin crear movimiento"/>
   <Decision href={link("/metas/ideas")} label="Ideas sin fecha" description="Guarda antes de comprometer dinero"/>
  </Card>
 </div>
 <Card title="Recorridos conectados" subtitle="Todos los módulos usan los mismos datos del panel." action={<a href="#/panorama">Panorama ↗</a>}>
 <div className="im-workflows">{[["/cheque","Semana","Distribuir tu próximo cheque"],["/deudas","Deuda","Acreedores → estrategia → cuotas"],["/balance","Patrimonio","Cuentas → balance → capital"],["/ajustes","Preferencias","Apariencia, sincronización y respaldos"]].map(([href,t,d],i)=><PressableSurface as="a" href={"#"+href} key={href}><small>0{i+1}</small><b>{t}</b><span>{d}</span></PressableSurface>)}</div>
 </Card>
 <footer className="im-foot"><a data-salir-del-marco="" href="#/hoy">Abrir modo diario independiente →</a><span>Escenario y operaciones compartidos; no es una segunda base de datos.</span></footer>
 </main>
}
function PurchasePage({state}){
 const peek=usePaycheckPeek(state,true);
 return <main className="tower im-cockpit"><header className="im-heading"><div><p>PLANIFICACIÓN · CHEQUE</p><h1>Simular compra</h1><span>Compara el escenario antes de gastar. Simular nunca crea un movimiento.</span></div><a href="#/cheque" className="workspace-button">Editar cheque →</a></header>
 <div className="im-board"><Card title="Impacto en caja" subtitle="Motor de proyección del producto, hasta 365 días.">
 {peek.plan&&!peek.plan.error?<><Purchase plan={peek.plan} input={peek.input} today={state.today} provisional={peek.provisional} initiallyOpen/><p className="im-muted">El escenario supone un pago de efectivo. Una compra a crédito requiere revisar la obligación y el calendario de pagos reales; no se inventa una cuota.</p></>:<div className="im-empty">Completa los datos del cheque antes de simular. <a href="#/cheque">Abrir Cheque →</a></div>}
 </Card><Card title="¿Qué hago después?" subtitle="No se aplica ningún cambio automáticamente."><Decision href={link("/hoy/retos")} label="Esperar 48 horas" description="Guarda una intención y revisa más adelante"/><Decision href={link("/metas/ideas")} label="Guardar una idea" description="Sin cargo al libro"/><Decision href={link("/hoy/anotar")} label="Registrar si ya ocurrió" description="Solo después de comprar o realizar el pago"/></Card></div>
 </main>
}
export default function Immersive({state,save,route,onQuickAdd}){
 const info=immersiveRoute(route), root=useRef(null);
 const master=useMaster();
 useImmersiveLinks(root,route);
 if(!info)return null;
 if(!master.powerhouse){
  // Old design remains selectable; direct bookmarked aliases are harmless and
  // offer a route into the original implementation without changing preferences.
  return <main className="tower"><h1>{info.label}</h1><p>Esta vista pertenece a Patrimonial. Tus operaciones están disponibles en el diseño que seleccionaste.</p><a className="workspace-button" href={info.kind==="purchase"?"#/cheque":"#"+info.path}>Abrir en el modo habitual</a> <a href="#/ajustes">Cambiar diseño en Ajustes</a></main>
 }
 if(info.kind==="home")return <Cockpit state={state} onQuickAdd={onQuickAdd}/>;
 if(info.kind==="purchase")return <PurchasePage state={state}/>;
 const tab=info.current.tab?.id;
 let body;
 if(tab==="rutina")body=<Rutina/>;
 else if(tab==="patrones")body=<Patrones state={state}/>;
 else if(tab==="retos")body=<Retos state={state} save={save}/>;
 else if(info.group==="hoy")body=<Hoy tab={tab} state={state} save={save} onQuickAdd={onQuickAdd}/>;
 else if(info.group==="plan")body=<Organizar tab={tab} state={state} save={save}/>;
 else if(info.group==="deudas")body=<PagosFijos state={state} save={save}/>;
 else if(info.group==="metas")body=<Futuro tab={tab} state={state} save={save}/>;
 else body=<Mas/>;
 return <main className="tower im-native-view"><header className="im-heading"><div><p>{FLOWS.find(f=>f.id===info.group)?.label||"Herramientas"} · P. FINANCE</p><h1>{info.label}</h1><span>La misma función del modo diario, dentro del panel Patrimonial.</span></div><a className="workspace-button" href={"#"+IMMERSIVE_HOME}>Volver a Hoy →</a></header>
 <div className="simple im-native" key={route} ref={root}>{body}</div></main>;
}
