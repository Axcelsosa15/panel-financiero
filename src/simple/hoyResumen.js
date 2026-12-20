/**
 * Presentación de Hoy · Mi día: el orden y los textos cortos de la pantalla
 * principal. No hay reglas de dinero nuevas: solo se resume en una línea lo
 * que el estado ya calculó (presupuesto del mes, movimientos de hoy, lo
 * próximo y qué topes tienen datos) para entenderlo de un vistazo.
 * Funciones puras, probadas en server/verify-hoy-resumen.js.
 */

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cents(value) {
  return Math.round(num(value) * 100) / 100;
}

/**
 * Contexto del héroe «Te queda este mes»: qué parte del presupuesto va usada
 * (sin topar en 100: si te pasaste, dice 112%) y cuántos días quedan del mes
 * contando hoy. Los días solo salen si el mes activo es el mes de hoy; si
 * estás mirando otro mes, contar días de este sería mentir.
 */
export function contextoMes(summary, today, activeMonth) {
  const budget = num(summary?.budget);
  const pct = budget > 0 ? Math.round((num(summary?.spent) / budget) * 100) : null;
  const [year, month, day] = String(today || "").slice(0, 10).split("-").map(Number);
  let dias = null;
  if (year && month && day && activeMonth?.year === year && activeMonth?.month === month) {
    dias = new Date(year, month, 0).getDate() - day + 1;
  }
  return { pct, dias };
}

/**
 * Presupuesto por día y por semana: el ritmo al que puede gastar lo que le
 * queda del mes para llegar a fin de mes. Por día es el restante entre los
 * días que quedan contando hoy; por semana, ese ritmo por 7 sin pasar del
 * restante total (en el último día, la semana es todo lo que queda). No es
 * un tope por categoría: es el ritmo general del mes.
 *
 * Sin límites mensuales (budget ≤ 0) o sin días conocidos (mirando otro mes)
 * devuelve null: no se inventan cifras. Si ya se pasó, por día y por semana
 * son $0 y `exceso` dice por cuánto, sin negativos confusos.
 */
export function presupuestoRitmo(summary, dias) {
  const budget = num(summary?.budget);
  if (budget <= 0 || !(dias >= 1)) return null;
  const left = cents(summary?.left);
  if (left <= 0) return { porDia: 0, porSemana: 0, exceso: left < 0 ? cents(-left) : 0 };
  const porDia = left / dias;
  return { porDia: cents(porDia), porSemana: cents(Math.min(left, porDia * 7)), exceso: 0 };
}

/** «70% usado · quedan 12 días, contando hoy» (o solo la parte que se sabe). */
export function textoContextoMes(contexto) {
  const parts = [];
  if (contexto?.pct != null) parts.push(`${contexto.pct}% usado`);
  if (contexto?.dias != null) {
    parts.push(contexto.dias === 1 ? "queda hoy, último día del mes" : `quedan ${contexto.dias} días, contando hoy`);
  }
  return parts.join(" · ");
}

/**
 * Total de hoy para la cabecera de Movimientos: cuántos hay, cuánto salió
 * (todo lo que no es ingreso) y cuánto entró. Un movimiento sin monto cuenta
 * como movimiento pero no suma.
 */
export function resumenMovimientosHoy(moves) {
  const rows = Array.isArray(moves) ? moves : [];
  let salio = 0;
  let entro = 0;
  for (const txn of rows) {
    if (txn?.amount == null) continue;
    if (txn.section === "ingreso") entro += num(txn.amount);
    else salio += num(txn.amount);
  }
  return { count: rows.length, salio: cents(salio), entro: cents(entro) };
}

/**
 * Parte los widgets de topes que se ven en los que tienen datos (tarjeta
 * completa, como siempre) y los vacíos (una sola tarjeta de invitación, en
 * vez de tres tarjetas vacías repitiendo el mismo enlace).
 * `conDatos` es un Set o un objeto { periodo: true }.
 */
export function partirTopes(periodos, conDatos) {
  const tiene = (periodo) => (conDatos instanceof Set ? conDatos.has(periodo) : Boolean(conDatos?.[periodo]));
  const list = Array.isArray(periodos) ? periodos : [];
  return {
    conDatos: list.filter(tiene),
    vacios: list.filter((periodo) => !tiene(periodo)),
  };
}

/** «Aún no tienes topes de día ni de semana.» */
export function textoTopesVacios(vacios) {
  const set = new Set(Array.isArray(vacios) ? vacios : []);
  const parts = [];
  const periodos = [set.has("dia") ? "de día" : null, set.has("semana") ? "de semana" : null].filter(Boolean);
  if (periodos.length) parts.push(`topes ${periodos.join(" ni ")}`);
  if (set.has("mes")) parts.push("límites por categoría");
  if (!parts.length) return "";
  return `Aún no tienes ${parts.join(" ni ")}.`;
}

/**
 * Señales de Hoy sin eco del héroe. La señal «Ritmo del presupuesto» dice lo
 * mismo que la tarjeta «Te queda este mes» justo debajo (quedan $607 · 70%
 * del plan, encima de $606.85 y 70% usado): ocupaba la primera pantalla sin
 * aportar una acción distinta. Cuando el héroe se ve, esa señal sobra en
 * «Necesita atención» y en «De otras pestañas»; las demás alertas reales
 * (cobro, deuda atrasada, vence esta semana) se quedan. Si el héroe está
 * oculto o no hay límites, la señal se conserva: ahí sí es la única que
 * habla del ritmo.
 */
export function senalesSinEco(signals, heroVisible) {
  const list = Array.isArray(signals) ? signals : [];
  if (!heroVisible) return list;
  return list.filter((signal) => signal?.id !== "plan");
}

/**
 * A dónde lleva «Lo próximo» según de dónde salió: un gasto planeado vive en
 * Metas, una deuda en Pasivos y un gasto fijo en Pagos fijos. Antes todo
 * enlazaba a Metas, aunque fuera la renta.
 */
export function destinoProximo(item) {
  if (item?.origen === "deuda") return { href: "/plan/pasivos", label: "Ver Deudas →", tipo: "pago de deuda" };
  if (item?.origen === "fijo") return { href: "/plan/pagos-fijos", label: "Ver pagos fijos →", tipo: "gasto fijo" };
  return { href: "/metas", label: "Ver Metas →", tipo: "gasto planeado" };
}
