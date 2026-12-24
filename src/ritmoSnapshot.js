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
 *   semana    = ritmo × 7, sin pasar de lo que había
 *   si el mes se pasó: ritmo $0 y excesoMes aparte, sin negativos confusos.
 * Sin límites mensuales: estado "sin-presupuesto" y cifras en null; no se
 * inventan números, igual que hace Hoy.
 *
 * Decisión conocida: `hoy.gastado` incluye fijos, deuda y ahorro, porque es
 * el criterio actual del panel (resumenMovimientosHoy: todo lo que no es
 * ingreso ni transferencia). El día que se paga la renta el % del día
 * saltará. Si algún día se quiere un ritmo solo de gasto variable, se
 * cambia este productor, no el contrato.
 *
 * Funciones puras, probadas en server/verify-ritmo-snapshot.js.
 */
import { estadoRitmoHoy, presupuestoRitmo, resumenMovimientosHoy } from "./simple/hoyResumen.js";
import { todayTxns } from "./simple/simpleModel.js";

const ESTADOS = { bien: "vas-bien", apretado: "apretado", pasado: "pasado" };
const SPENDING = ["fijo", "variable", "ahorro", "deuda"];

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
 * @param {number} input.gastadoHoy     Salidas de hoy (sin ingreso ni transferencias).
 * @param {number} input.diasRestantes  Días del mes contando hoy (>= 1).
 * @param {string} input.fecha          "YYYY-MM-DD" local.
 * @param {string} input.actualizadoEn  ISO 8601.
 */
export function ritmoSnapshot(input) {
  const budget = cents(input?.budgetTotal);
  const gastadoMes = cents(input?.gastadoMes);
  const gastadoHoy = cents(input?.gastadoHoy);
  const dias = Math.floor(num(input?.diasRestantes));
  const restante = cents(budget - gastadoMes);

  const base = {
    version: 2,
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

  if (budget <= 0 || dias < 1) {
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
  const ritmo = presupuestoRitmo({ budget, left: restante }, dias, gastadoHoy);
  const dia = estadoRitmoHoy(ritmo, gastadoHoy);
  const manana = dias > 1 ? cents(Math.max(0, restante) / (dias - 1)) : null;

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


function isoValida(v){return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;}
function diasEntre(a,b){if(!isoValida(a)||!isoValida(b))return null;const [y1,m1,d1]=a.split("-").map(Number);const [y2,m2,d2]=b.split("-").map(Number);return Math.round((Date.UTC(y2,m2-1,d2)-Date.UTC(y1,m1-1,d1))/86400000);}

/** Meta principal: la incompleta más cerca de cumplirse (mayor %). */
export function metaPrincipal(state){
  const rows=(state?.investments?.goals?.rows||[]).filter(r=>r&&typeof r==="object");
  const metas=rows.map(r=>{
    const objetivo=num(r.targetAmount), actual=num(r.scopeValue);
    const pctRaw=r.progressPct!=null?num(r.progressPct):(objetivo>0?actual/objetivo:null);
    if(!(objetivo>0)||pctRaw==null)return null;
    const pct=Math.min(100,Math.max(0,Math.round(pctRaw*100)));
    return {nombre:String(r.name||"Meta"),actual:cents(actual),objetivo:cents(objetivo),pct,falta:cents(Math.max(0,objetivo-actual)),fecha:isoValida(r.targetDate)};
  }).filter(Boolean).filter(m=>m.pct<100);
  metas.sort((a,b)=>b.pct-a.pct||String(a.fecha||"9999").localeCompare(String(b.fecha||"9999")));
  return metas[0]??null;
}

/** Deuda con saldo cuyo vencimiento viene primero (hoy o futuro). */
export function deudaProxima(state){
  const hoy=isoValida(state?.today); if(!hoy)return null;
  const rows=(state?.debts?.rows||[]).filter(r=>r&&num(r.currentBalance)>0&&isoValida(r.nextDue)&&r.nextDue>=hoy);
  rows.sort((a,b)=>a.nextDue.localeCompare(b.nextDue));
  const d=rows[0]; if(!d)return null;
  return {nombre:String(d.name||"Deuda"),fecha:d.nextDue,dias:diasEntre(hoy,d.nextDue),minimo:d.minPayment==null?null:cents(d.minPayment),balance:cents(d.currentBalance)};
}

function salidasPorDia(state){
  const porDia=new Map();
  for(const mes of state?.ledger||[]){
    if(mes?.month?.kind!=="plan")continue;
    for(const t of mes.transactions||[]){
      if(!t||t.transferGroupId!=null||t.section==="ingreso"||t.amount==null||!isoValida(t.date))continue;
      porDia.set(t.date,(porDia.get(t.date)||0)+num(t.amount));
    }
  }
  return porDia;
}

/** Gasto individual mayor de hoy y qué % del día se llevó. */
export function gastoGrandeHoy(state,presupuestoDia){
  const hoy=isoValida(state?.today); if(!hoy)return null;
  let mayor=0;
  for(const mes of state?.ledger||[]){
    if(mes?.month?.kind!=="plan")continue;
    for(const t of mes.transactions||[]){
      if(!t||t.transferGroupId!=null||t.section==="ingreso"||t.amount==null||t.date!==hoy)continue;
      mayor=Math.max(mayor,num(t.amount));
    }
  }
  if(!(mayor>0))return null;
  return {monto:cents(mayor),pctDia:presupuestoDia>0?Math.round((mayor/presupuestoDia)*100):null};
}

/**
 * Racha: días seguidos hasta hoy con salidas <= ritmo diario promedio del
 * mes (presupuesto mensual / días del mes). Hoy cuenta si va dentro; si hoy
 * ya se pasó, la racha es la que terminó ayer. Sin presupuesto: null.
 */
export function rachaDias(state){
  const hoy=isoValida(state?.today); const budget=num(state?.budgetTotal);
  if(!hoy||!(budget>0))return null;
  const [y,m]=hoy.split("-").map(Number);
  const ritmoDia=budget/new Date(y,m,0).getDate();
  const porDia=salidasPorDia(state);
  let racha=0; const cursor=new Date(Date.UTC(y,m-1,Number(hoy.slice(8,10))));
  // Si hoy ya se pasó, empieza ayer; si no, hoy suma.
  if((porDia.get(hoy)||0)>ritmoDia)cursor.setUTCDate(cursor.getUTCDate()-1);
  for(let i=0;i<366;i++){
    const iso=cursor.toISOString().slice(0,10);
    // Antes del primer movimiento registrado no se inventa racha.
    if(porDia.size&&iso<[...porDia.keys()].sort()[0])break;
    if((porDia.get(iso)||0)>ritmoDia)break;
    racha++; cursor.setUTCDate(cursor.getUTCDate()-1);
  }
  return racha;
}

/**
 * El snapshot desde el estado completo del panel. Usa el mes EN CURSO (el de
 * hoy), no el mes activo que la persona esté mirando: el widget habla de hoy
 * aunque en el panel estés revisando otro mes. Si el mes en curso no está en
 * el plan, gastado del mes es 0 y el ritmo sale del presupuesto entero; Hoy
 * ofrece crear el mes y en cuanto exista, el snapshot se corrige solo.
 */
export function ritmoSnapshotDeEstado(state, ahora = new Date()) {
  const fecha = String(state?.today || "");
  const [year, month, day] = fecha.slice(0, 10).split("-").map(Number);
  const diasRestantes =
    year && month && day ? new Date(year, month, 0).getDate() - day + 1 : 0;
  const ledger = (state?.ledger || []).find(
    (row) => row.month?.kind === "plan" && row.month?.year === year && row.month?.month === month,
  );
  const gastadoMes = ledger ? SPENDING.reduce((total, key) => total + num(ledger[key]), 0) : 0;
  const gastadoHoy = resumenMovimientosHoy(todayTxns(state)).salio;
  const snap=ritmoSnapshot({
    budgetTotal: state?.budgetTotal,
    gastadoMes,
    gastadoHoy,
    diasRestantes,
    fecha,
    actualizadoEn: ahora.toISOString(),
    meta: metaPrincipal(state),
    deudaProxima: deudaProxima(state),
    rachaDias: rachaDias(state),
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
