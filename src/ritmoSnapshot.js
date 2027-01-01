/**
 * Snapshot de ritmo (contrato v2, aditivo sobre v1): el objeto pequeño que consumen el widget
 * de Scriptable, la notificación inteligente y, más adelante, el widget y
 * la Live Activity nativos. Nadie recalcula dinero fuera del panel: el panel
 * es la única fuente de verdad.
 *
 * No copia la fórmula de Hoy: llama a la misma (src/simple/hoyResumen.js →
 * presupuestoRitmo y estadoRitmoHoy), para que el widget, los avisos y la
 * pantalla no puedan decir cosas distintas:
 *   presupuesto de hoy = lo que había al amanecer ÷ días contando hoy
 *   queda hoy = presupuesto − gastado, sin bajar de 0; lo de más va en exceso
 *   semana    = ritmo × 7, sin pasar de lo que había (ventana fija v2;
 *               los widgets instalados no conocen el modo local lun–dom)
 *   si el mes se pasó: ritmo $0 y excesoMes aparte, sin negativos confusos.
 * Sin límites mensuales: estado "sin-presupuesto" y cifras en null; no se
 * inventan números, igual que hace Hoy.
 *
 * L2-8: hoy.gastado solo mide variable. La parte pendiente de fijo, deuda
 * y ahorro queda apartada antes de calcular día, semana y mañana. El objeto
 * mes mantiene el presupuesto general (no se confunde con dinero disponible).
 *
 * Funciones puras, probadas en server/verify-ritmo-snapshot.js.
 */
import { normalizarHorarioCierre } from "../supabase/functions/ritmo-push/horarioCierre.js";
import { esGastoVariable, estadoRitmoHoy, presupuestoRitmo, ritmoDisponible } from "./simple/hoyResumen.js";
import { validDate } from "./financialMap.js";
import { exactTransferCents } from "./transferEvidence.js";
import { isTransfer } from "../server/ledgerRules.js";
import { metasDe } from "./simple/metasResumen.js";

const ESTADOS = { bien: "vas-bien", apretado: "apretado", pasado: "pasado" };

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cents(value) {
  return Math.round(num(value) * 100) / 100;
}

/**
 * El snapshot desde las cifras que Hoy ya calculó.
 * @param {object} input
 * @param {number} input.budgetTotal    Suma de límites mensuales.
 * @param {number} input.gastadoMes     Fijo+variable+ahorro+deuda del mes en curso.
 * @param {number} input.gastadoHoy     Gasto variable de hoy.
 * @param {boolean} [input.porConfirmar] Importes no confiables; el ritmo no se certifica.
 * @param {number} [input.reservado]     Fijo, deuda y ahorro pendientes del mes.
 * @param {number} input.diasRestantes  Días del mes contando hoy (>= 1).
 * @param {string} input.fecha          "YYYY-MM-DD" local.
 * @param {string} input.actualizadoEn  ISO 8601.
 * @param {number[]} [input.cierrePorDia] Horas locales de lunes a domingo.
 * @param {boolean} [input.cierreCompletado] Solo si el diario conoce el estado de la fecha.
 */
export function ritmoSnapshot(input) {
  const budget = cents(input?.budgetTotal);
  const gastadoMes = cents(input?.gastadoMes);
  const gastadoHoy = cents(input?.gastadoHoy);
  const dias = Math.floor(num(input?.diasRestantes));
  const restante = cents(budget - gastadoMes);
  const restanteLibre = cents(restante - Math.max(0, cents(input?.reservado)));

  const cierrePorDia = normalizarHorarioCierre(input?.cierrePorDia);
  const base = {
    version: 2,
    ...(cierrePorDia ? { cierrePorDia } : {}),
    ...(typeof input?.cierreCompletado === "boolean" ? {cierreCompletado:input.cierreCompletado}:{}),
    fecha: String(input?.fecha || ""),
    actualizadoEn: String(input?.actualizadoEn || ""),
    moneda: "USD",
    // Fase 2 (aditivo): widgets de meta/bloqueo y reglas nuevas. Null si el
    // dato no existe en el panel; nunca se inventa.
    meta: input?.meta ?? null,
    deudaProxima: input?.deudaProxima ?? null,
    gastoGrandeHoy: input?.gastoGrandeHoy ?? null,
    rachaDias: input?.rachaDias ?? null,
  };

  if (budget <= 0 || dias < 1 || input?.porConfirmar) {
    return {
      ...base,
      mes: { presupuesto: budget, gastado: gastadoMes, restante, diasRestantes: dias >= 1 ? dias : null },
      hoy: { presupuesto: null, gastado: gastadoHoy, queda: null, exceso: null, pctUsado: null },
      semana: { presupuesto: null, queda: null },
      manana: { presupuesto: null },
      estado: "sin-presupuesto",
      excesoMes: restante < 0 ? cents(-restante) : 0,
    };
  }

  const excesoMes = restante < 0 ? cents(-restante) : 0;
  const ritmo = presupuestoRitmo({ budget, left: restanteLibre }, dias, gastadoHoy);
  const dia = estadoRitmoHoy(ritmo, gastadoHoy);
  const manana = dias > 1 ? cents(Math.max(0, restanteLibre) / (dias - 1)) : null;

  return {
    ...base,
    mes: { presupuesto: budget, gastado: gastadoMes, restante, diasRestantes: dias },
    hoy: {
      presupuesto: ritmo.porDia,
      gastado: gastadoHoy,
      queda: Math.max(0, dia.quedaHoy),
      exceso: Math.max(0, -dia.quedaHoy),
      pctUsado: dia.pct,
    },
    semana: { presupuesto: ritmo.porSemana, queda: Math.max(0, cents(ritmo.porSemana - gastadoHoy)) },
    manana: { presupuesto: manana },
    estado: ESTADOS[dia.nivel],
    excesoMes,
  };
}


function isoValida(v){return validDate(v)?v:null;}
function diasEntre(a,b){if(!isoValida(a)||!isoValida(b))return null;const [y1,m1,d1]=a.split("-").map(Number);const [y2,m2,d2]=b.split("-").map(Number);return Math.round((Date.UTC(y2,m2-1,d2)-Date.UTC(y1,m1-1,d1))/86400000);}

/**
 * Meta principal: la incompleta más cerca de cumplirse (mayor %). Usa las
 * reglas de Metas (AUD-026): no elige una pausada ni una con valoración por
 * confirmar, y una meta al 99.6 % sigue incompleta (se mira lo que falta en
 * centavos, no el % redondeado).
 */
export function metaPrincipal(state){
  const hoy=isoValida(state?.today)||undefined;
  const metas=metasDe(state&&typeof state==="object"?state:{},hoy).rows
    .filter(g=>!g.done&&!g.paused&&!g.pauseUnknown&&!g.scopeIncomplete&&!g.targetInvalid&&g.progress!=null&&g.remaining>0&&g.target>0)
    .map(g=>({nombre:String(g.name||"Meta"),actual:cents(g.current),objetivo:cents(g.target),pct:Math.min(99,Math.max(0,Math.round(g.progress*100))),falta:cents(g.remaining),fecha:isoValida(g.date)}));
  metas.sort((a,b)=>b.pct-a.pct||a.falta-b.falta||String(a.fecha||"9999").localeCompare(String(b.fecha||"9999")));
  return metas[0]??null;
}

/**
 * Deuda con saldo cuyo vencimiento viene primero (hoy o futuro). Si Próximos
 * ya marca ese vencimiento como pagado, pasa a la siguiente (AUD-021); si
 * queda una parte, el mínimo es lo que falta y el saldo, el que queda tras los
 * pagos anotados.
 */
export function deudaProxima(state){
  const hoy=isoValida(state?.today); if(!hoy)return null;
  const vencimientos=[...(state?.upcoming?.dueRows||[]),...(state?.upcoming?.rows||[])].filter(r=>r&&r.source==="deuda");
  const filas=(state?.debts?.rows||[]).filter(r=>r&&isoValida(r.nextDue)&&r.nextDue>=hoy).map(d=>{
    const saldo=Number.isFinite(Number(d.balanceAfter))&&d.balanceAfter!=null?num(d.balanceAfter):num(d.currentBalance);
    const venc=vencimientos.find(r=>r.id===d.id&&r.date===d.nextDue);
    const falta=venc?num(venc.remaining):null;
    return {d,saldo,venc,falta};
  }).filter(({saldo,venc,falta})=>saldo>0&&(!venc||(venc.status!=="Pagado ✓"&&falta>0)));
  filas.sort((a,b)=>a.d.nextDue.localeCompare(b.d.nextDue));
  const f=filas[0]; if(!f)return null;
  const {d}=f;
  const minimo=f.venc?cents(f.falta):d.minPayment==null?null:cents(d.minPayment);
  return {nombre:String(d.name||"Deuda"),fecha:d.nextDue,dias:diasEntre(hoy,d.nextDue),minimo,balance:cents(f.saldo)};
}

function salidasPorDia(state){
  const porDia=new Map(), inciertos=new Set();
  for(const mes of state?.ledger||[]){
    if(mes?.month?.kind!=="plan")continue;
    for(const t of mes.transactions||[]){
      if(!t||isTransfer(t)||t.transferLeg!=null||!["variable","fijo","deuda","ahorro"].includes(t.section)
        ||!isoValida(t.date)||t.date>state.today)continue;
      const monto=exactTransferCents(t.amount);
      if(monto==null||monto<0){
        if(t.section==="variable" && (t.name || (t.amount!=null && t.amount!==""))) inciertos.add(t.date);
        continue;
      }
      const total=(porDia.get(t.date)||0)+(t.section==="variable"?monto:0);
      if(!Number.isSafeInteger(total)){inciertos.add(t.date);continue;}
      porDia.set(t.date,total);
    }
  }
  return {porDia,inciertos};
}

/** Gasto individual mayor de hoy y qué % del día se llevó. */
export function gastoGrandeHoy(state,presupuestoDia){
  const hoy=isoValida(state?.today); if(!hoy)return null;
  let mayor=0;
  for(const mes of state?.ledger||[]){
    if(mes?.month?.kind!=="plan")continue;
    for(const t of mes.transactions||[]){
      if(!esGastoVariable(t)||t.date!==hoy)continue;
      mayor=Math.max(mayor,num(t.amount));
    }
  }
  if(!(mayor>0))return null;
  return {monto:cents(mayor),pctDia:presupuestoDia>0?Math.round((mayor/presupuestoDia)*100):null};
}

/**
 * Racha: días seguidos hasta hoy con gastos variables <= ritmo diario promedio del
 * mes (presupuesto variable / días del mes). Hoy cuenta si va dentro; si hoy
 * ya se pasó, la racha es la que terminó ayer. Sin presupuesto: null.
 */
export function rachaDias(state){
  const hoy=isoValida(state?.today); const budget=num(state?.budget?.variable?.amount ?? state?.budgetTotal);
  if(!hoy||!(budget>0))return null;
  const [y,m]=hoy.split("-").map(Number);
  const ritmoDia=Math.round(budget*100)/new Date(y,m,0).getDate();
  const {porDia,inciertos}=salidasPorDia(state);
  if(!porDia.size)return null;
  const primerDia=[...porDia.keys()].sort()[0];
  let racha=0; const cursor=new Date(Date.UTC(y,m-1,Number(hoy.slice(8,10))));
  // Si hoy ya se pasó, empieza ayer; si no, hoy suma.
  if((porDia.get(hoy)||0)>ritmoDia)cursor.setUTCDate(cursor.getUTCDate()-1);
  for(let i=0;i<366;i++){
    const iso=cursor.toISOString().slice(0,10);
    // Antes del primer movimiento registrado no se inventa racha.
    if(iso<primerDia)break;
    if(inciertos.has(iso)||(porDia.get(iso)||0)>ritmoDia)break;
    racha++; cursor.setUTCDate(cursor.getUTCDate()-1);
  }
  return racha;
}

/**
 * El snapshot desde el estado completo del panel. Usa el mes EN CURSO (el de
 * hoy), no el mes activo que la persona esté mirando: el widget habla de hoy
 * aunque en el panel estés revisando otro mes. Si el mes en curso no está en
 * el plan, gastado del mes es 0 y el ritmo conserva los compromisos del presupuesto; Hoy
 * ofrece crear el mes y en cuanto exista, el snapshot se corrige solo.
 */
export function ritmoSnapshotDeEstado(state, ahora = new Date()) {
  const fecha = String(state?.today || "");
  const [year, month, day] = fecha.slice(0, 10).split("-").map(Number);
  const diasRestantes =
    year && month && day ? new Date(year, month, 0).getDate() - day + 1 : 0;
  const datos = ritmoDisponible(state);
  const cierre=Array.isArray(state?.journal?.week)?state.journal.week.find(d=>d?.date===fecha):null;
  const snap=ritmoSnapshot({
    budgetTotal: datos.budget,
    gastadoMes: datos.gastadoMes,
    gastadoHoy: datos.gastadoHoy,
    reservado: datos.reservado,
    porConfirmar: datos.porConfirmar > 0,
    diasRestantes,
    fecha,
    actualizadoEn: ahora.toISOString(),
    meta: metaPrincipal(state),
    deudaProxima: deudaProxima(state),
    rachaDias: datos.porConfirmar > 0 ? null : rachaDias(state),
    cierrePorDia: state?.settings?.cierrePorDia,
    cierreCompletado: typeof cierre?.closed==="boolean"?cierre.closed:undefined,
  });
  snap.gastoGrandeHoy=gastoGrandeHoy(state,snap.hoy.presupuesto);
  return snap;
}

/**
 * ¿Cambió algo material entre dos snapshots? `actualizadoEn` no cuenta: sin
 * cambio material no se sube nada ni se evalúan notificaciones.
 */
export function snapshotCambioMaterial(antes, ahora) {
  if (!antes || !ahora) return true;
  const sinHora = (s) => JSON.stringify({ ...s, actualizadoEn: "" });
  return sinHora(antes) !== sinHora(ahora);
}
