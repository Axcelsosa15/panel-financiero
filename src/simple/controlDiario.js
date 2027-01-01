/**
 * Control diario (fase 3): «¿puedo gastar esto?», sobrante del día y sus
 * ajustes. Funciones puras sobre la misma fórmula de Hoy
 * (src/simple/hoyResumen.js): presupuesto por día = lo que había al
 * amanecer ÷ días que quedan contando hoy, con fijo, deuda y ahorro ya
 * apartados y solo el gasto variable contando contra el día. Así el día
 * de la renta el porcentaje no salta: la renta ya estaba reservada.
 *
 * Ajustes reversibles con defaults visibles (decisiones que el dueño aún
 * no tomó): sobrante se reparte entre los próximos días, semana = próximos
 * 7 días y tono suave. Viven en localStorage, como los widgets de Hoy.
 * Probado en server/verify-control-diario.js.
 */
import { estadoRitmoHoy, presupuestoRitmo, ritmoDisponible, textoRitmoPorConfirmar } from "./hoyResumen.js";
import { metaPrincipal } from "../ritmoSnapshot.js";
import { validDate } from "../financialMap.js";
import { ledgerAmountCents } from "../ledgerFilter.js";
import { transferEvidenceLookups } from "../transferEvidence.js";
import { isTransfer } from "../../server/ledgerRules.js";

export const PREFS_CONTROL_DEFECTO = Object.freeze({
  sobrante: "repartir", // "repartir" | "meta"
  semana: "proximos7", // "proximos7" | "lunes-domingo"
  tono: "suave", // "suave" | "directo"
});
const CLAVE_PREFS = "panel-control-diario";

function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function cents(v) { return Math.round(num(v) * 100) / 100; }

export function normalizarPrefsControl(prefs) {
  const p = prefs && typeof prefs === "object" ? prefs : {};
  return {
    sobrante: p.sobrante === "meta" ? "meta" : "repartir",
    semana: p.semana === "lunes-domingo" ? "lunes-domingo" : "proximos7",
    tono: p.tono === "directo" ? "directo" : "suave",
  };
}

export function cargarPrefsControl(storage = globalThis.localStorage) {
  try {
    return normalizarPrefsControl(JSON.parse(storage?.getItem(CLAVE_PREFS) || "null"));
  } catch {
    return { ...PREFS_CONTROL_DEFECTO };
  }
}

export function guardarPrefsControl(prefs, storage = globalThis.localStorage) {
  const limpias = normalizarPrefsControl(prefs);
  try { storage?.setItem(CLAVE_PREFS, JSON.stringify(limpias)); } catch { /* sin almacenamiento: viven en la sesión */ }
  return limpias;
}

/** Keep the scope explicit while snapshot v2 and installed widgets mean
 * the fixed forward seven-day window, not the device's calendar preference. */
export function avisoSemanaWidget(prefs) {
  return normalizarPrefsControl(prefs).semana==="lunes-domingo"?"Semana local · widget: próximos 7 días.":null;
}

/** Días del mes contando hoy; null si la fecha no es válida. */
export function diasRestantesMes(today) {
  const [y, m, d] = String(today || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m, 0).getDate() - d + 1;
}

/** Días de la ventana de semana contando hoy, sin pasar del mes. */
export function diasVentanaSemana(today, modo, diasMes) {
  const [y, m, d] = String(today || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d || !(diasMes >= 1)) return null;
  if (modo !== "lunes-domingo") return Math.min(7, diasMes);
  const dow = new Date(y, m - 1, d).getDay(); // 0 domingo … 6 sábado
  const hastaDomingo = dow === 0 ? 1 : 8 - dow;
  return Math.min(hastaDomingo, diasMes);
}

/** Known calendar-week spend; uncertain prior-month records must not
 * certify the percentage. The remaining allocation begins today and is
 * independent from money spent before the current month. */
function gastadoSemanaCalendario(state) {
  const today=state?.today;
  if (!validDate(today)) return { total:0, incompleta:true };
  const [y,m,d] = today.split("-").map(Number);
  const dow = new Date(y,m-1,d).getDay();
  const lunes = new Date(y,m-1,d-(dow===0?6:dow-1));
  const desde = [lunes.getFullYear(), String(lunes.getMonth()+1).padStart(2,"0"), String(lunes.getDate()).padStart(2,"0")].join("-");
  const ledger=Array.isArray(state?.ledger)?state.ledger:[];
  const all=ledger.flatMap(row=>Array.isArray(row?.transactions)?row.transactions:[]);
  const {duplicateTxn}=transferEvidenceLookups([],all);
  const mesLunes=desde.slice(0,7),mesHoy=today.slice(0,7);
  // A calendar week crossing a month needs the previous plan's book to
  // certify its spent percentage. An existing empty plan is known zero;
  // an absent plan or historical-only closing is not a zero-spend proof.
  const libroAnterior=ledger.some(row=>row?.month?.kind==="plan"&&
    Number.isInteger(row.month.year)&&Number.isInteger(row.month.month)&&
    `${row.month.year}-${String(row.month.month).padStart(2,"0")}`===mesLunes&&Array.isArray(row.transactions));
  let total=0,incompleta=mesLunes!==mesHoy&&!libroAnterior;
  for(const row of ledger){
    if(row?.month?.kind!=="plan")continue;
    const {year,month}=row.month;
    const monthKey=Number.isInteger(year)&&Number.isInteger(month)&&month>=1&&month<=12?`${year}-${String(month).padStart(2,"0")}`:null;
    const relevant=!monthKey||(monthKey>=desde.slice(0,7)&&monthKey<=today.slice(0,7));
    for(const txn of Array.isArray(row.transactions)?row.transactions:[]){
      if(!txn||txn.section!=="variable"||isTransfer(txn)||txn.transferLeg!=null||txn.transfer_leg!=null)continue;
      if(!txn.name&&txn.amount==null&&!txn.notes)continue;
      if(!validDate(txn.date)){
        if(relevant)incompleta=true;
        continue;
      }
      if(txn.date<desde||txn.date>today)continue;
      const amount=ledgerAmountCents(txn);
      if(amount==null||duplicateTxn(txn)||!Number.isSafeInteger(total+amount)){
        incompleta=true;
        continue;
      }
      total+=amount;
    }
  }
  return {total:total/100,incompleta};
}

function baseRitmo(state, prefs) {
  const datos = ritmoDisponible(state);
  const dias = diasRestantesMes(state?.today);
  const diasSemana = diasVentanaSemana(state?.today, prefs.semana, dias);
  const ritmo = presupuestoRitmo({ budget: datos.budget, left: datos.left }, dias, datos.gastadoHoy, diasSemana);
  if (!ritmo || datos.porConfirmar > 0) return { datos, dias, ritmo: null };
  const semana = prefs.semana === "lunes-domingo"
    ? gastadoSemanaCalendario(state)
    : {total:datos.gastadoHoy,incompleta:false};
  const gastadoSemana=semana.total;
  // El reparto de los días restantes (incluido hoy) ya descuenta lo de ayer.
  // En la barra calendario sumamos lo gastado antes de hoy a lo asignado
  // para mostrar la semana completa sin volver a restarlo del saldo futuro.
  const presupuestoSemana = cents(ritmo.porSemana + gastadoSemana - datos.gastadoHoy);
  return { datos, dias, ritmo, diasSemana, presupuestoSemana, gastadoSemana, semanaIncompleta:semana.incompleta };
}

/**
 * La semana del ritmo que ve Hoy (PF-AUDIT-031): la misma cifra que usa Gasto
 * rápido, según el ajuste «Semana» (próximos 7 días o lunes a domingo).
 */
export function semanaRitmo(state, prefsCrudas) {
  const prefs = normalizarPrefsControl(prefsCrudas);
  const { ritmo, diasSemana, presupuestoSemana, gastadoSemana, semanaIncompleta } = baseRitmo(state, prefs);
  if (!ritmo) return null;
  return {
    modo: prefs.semana,
    etiqueta: prefs.semana === "lunes-domingo" ? "Presupuesto de la semana (lun–dom)" : "Presupuesto por semana",
    presupuesto: presupuestoSemana,
    gastado: gastadoSemana,
    dias: diasSemana,
    incompleta: Boolean(semanaIncompleta),
  };
}

const pct = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : null);

/**
 * Veredicto en vivo para un monto en Gasto rápido. Sin límites mensuales
 * no inventa cifras: dice qué falta. La alternativa dice cuánto quedaría
 * mañana si gastas eso hoy, cuando te pasas del día.
 */
export function veredictoGasto(state, monto, prefsCrudas) {
  const prefs = normalizarPrefsControl(prefsCrudas);
  const gasto = cents(monto);
  const { datos, dias, ritmo, diasSemana, presupuestoSemana, gastadoSemana, semanaIncompleta } = baseRitmo(state, prefs);
  if (!ritmo) {
    if (datos.porConfirmar > 0) return {
      sinLimites: true, nivel: null, titulo: "Presupuesto por confirmar",
      texto: `${textoRitmoPorConfirmar(datos)} pendientes en Presupuesto y Movimientos antes de decidir cuánto puedes gastar.`,
    };
    return {
      sinLimites: true,
      nivel: null,
      titulo: "Presupuesto sin límites",
      texto: "Configura los límites mensuales para estimar día, semana y mes.",
    };
  }
  const quedaHoy = cents(ritmo.porDia - datos.gastadoHoy);
  const quedaSemana = cents(presupuestoSemana - gastadoSemana);
  const quedaMes = cents(datos.left);
  const despuesHoy = cents(quedaHoy - gasto);
  // The proposed spend is compared with the exact same state classifier as
  // Hoy and the widget, including the rounded visible 80% boundary.
  const estado = estadoRitmoHoy(ritmo, cents(datos.gastadoHoy + gasto));
  const nivel = estado.nivel;
  const titulos = {
    suave: { bien: "Cabe en el presupuesto de hoy", apretado: "Presupuesto de hoy ajustado", pasado: "Supera el presupuesto de hoy" },
    directo: { bien: "Dentro del presupuesto", apretado: "Margen diario ajustado", pasado: "Fuera del límite diario" },
  };
  const manana = dias > 1 ? cents(Math.max(0, datos.left - gasto) / (dias - 1)) : null;
  return {
    sinLimites: false,
    nivel,
    titulo: titulos[prefs.tono][nivel],
    quedaHoy, quedaSemana, quedaMes,
    despuesHoy,
    despuesSemana: cents(quedaSemana - gasto),
    despuesMes: cents(quedaMes - gasto),
    barras: [
      { id: "hoy", etiqueta: "Hoy", pct: pct(datos.gastadoHoy + gasto, ritmo.porDia) },
      { id: "semana", etiqueta: prefs.semana === "lunes-domingo" ? "Semana (lun–dom)" : "Próximos 7 días",
        pct:semanaIncompleta?null:pct(gastadoSemana + gasto, presupuestoSemana),
        ...(semanaIncompleta?{provisional:true}:{}) },
      { id: "mes", etiqueta: "Mes", pct: pct(datos.gastadoMes + datos.reservado + gasto, datos.budget) },
    ],
    diasSemana,
    semanaIncompleta,
    alternativa: nivel === "pasado" && manana != null
      ? { manana, texto: `Si gastas eso hoy, mañana tu presupuesto baja a ese ritmo por día.` }
      : null,
    excesoMes: ritmo.exceso,
  };
}

/**
 * Qué pasa con lo no gastado hoy según el ajuste: repartirlo (ya lo hace
 * la fórmula: mañana el ritmo se recalcula con lo que queda) o guardarlo
 * a la meta principal (sugerencia visible; no mueve dinero solo).
 */
export function sobranteHoy(state, prefsCrudas) {
  const prefs = normalizarPrefsControl(prefsCrudas);
  const { datos, dias, ritmo } = baseRitmo(state, prefs);
  if (!ritmo) return null;
  const sobrante = cents(Math.max(0, ritmo.porDia - datos.gastadoHoy));
  const meta = prefs.sobrante === "meta" ? metaPrincipal(state) : null;
  return {
    sobrante,
    destino: prefs.sobrante,
    meta: meta ? { nombre: meta.nombre, pct: meta.pct } : null,
    // Al repartir, cada día que queda gana esta parte del sobrante.
    extraPorDia: dias > 1 ? cents(sobrante / (dias - 1)) : sobrante,
    diasRestantes: dias,
  };
}
