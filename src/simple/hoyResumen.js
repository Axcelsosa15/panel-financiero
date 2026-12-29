/**
 * Presentación de Hoy · Mi día: el orden y los textos cortos de la pantalla
 * principal. No hay reglas de dinero nuevas: solo se resume en una línea lo
 * que el estado ya calculó (presupuesto del mes, movimientos de hoy, lo
 * próximo y qué topes tienen datos) para entenderlo de un vistazo.
 * Funciones puras, probadas en server/verify-hoy-resumen.js.
 */

import { splitEarly } from "../../server/earlyPayments.js";
import { isTransfer } from "../../server/ledgerRules.js";
import { centsOf as centavosRegistro, num as numeroRegistro } from "../../server/financePrimitives.js";
import { validDate } from "../financialMap.js";
import { exactTransferCents, transferEvidenceLookups } from "../transferEvidence.js";

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cents(value) {
  return Math.round(num(value) * 100) / 100;
}

/**
 * Contexto del héroe «Presupuesto que te queda este mes»: qué parte del presupuesto va usada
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

const COMPROMETIDOS = ["fijo", "deuda", "ahorro"];
const GASTOS_MES = [...COMPROMETIDOS, "variable"];
const centavos = value => Math.round(num(value) * 100);

/** Solo salida variable registrada; el ritmo no mide pagos ni transferencias. */
export function esGastoVariable(txn) {
  return txn?.section === "variable" && !isTransfer(txn)
    && txn.transferLeg == null && typeof txn.amount === "number" && Number.isFinite(txn.amount);
}

/**
 * Reserva de presupuesto aún no cubierta por pagos del mismo grupo y concepto.
 * Una línea semanal solo se cubre con su semana; si no hay línea para esa
 * semana, el pago cubre la mensual. Un sobrepago no libera el límite de otro
 * concepto, ni un movimiento de otra sección se supone un pago del compromiso.
 * Es deliberadamente conservador: no adivina obligaciones que no están anotadas.
 */
function reservaPendiente(bloque, transacciones, grupo, totalPagado) {
  if (!Array.isArray(bloque?.lines)) {
    return Math.max(0, centavos(bloque?.amount) - Math.max(0, centavos(totalPagado)));
  }
  const porNombre = new Map();
  for (const line of bloque.lines) {
    if (!line || !(numeroRegistro(line.monthlyAmount) > 0)) continue;
    const name = line.name || "";
    const week = line.week == null || line.week === "" ? null : Number(line.week);
    if (!porNombre.has(name)) porNombre.set(name, new Map());
    const pools = porNombre.get(name);
    const pool = pools.get(week) || { limite: 0, pagado: 0 };
    pool.limite += centavosRegistro(numeroRegistro(line.monthlyAmount));
    pools.set(week, pool);
  }
  for (const txn of transacciones) {
    if (!txn || txn.section !== grupo || !txn.name || txn.amount == null
      || isTransfer(txn) || txn.transferLeg != null) continue;
    const pools = porNombre.get(txn.name);
    const week = txn.week == null || txn.week === "" ? null : Number(txn.week);
    const pool = pools?.get(week) || pools?.get(null);
    if (pool) pool.pagado += centavosRegistro(numeroRegistro(txn.amount));
  }
  let reserva = 0;
  for (const pools of porNombre.values()) for (const pool of pools.values()) {
    reserva += Math.max(0, pool.limite - Math.max(0, pool.pagado));
  }
  return reserva;
}

/**
 * La base común del ritmo de Hoy y del snapshot: presupuesto TOTAL menos lo
 * ya anotado en el mes actual menos lo pendiente de fijo, deuda y ahorro.
 * Solo se devuelve el gasto variable del día al reconstruir el amanecer.
 * No cambia el mes activo ni la cifra general del presupuesto.
 */
export function ritmoDisponible(state) {
  const today = String(state?.today || "");
  const [year, month] = today.split("-").map(Number);
  const rows = Array.isArray(state?.ledger) ? state.ledger : [];
  const ledger = rows.find(row => row?.month?.kind === "plan"
    && row.month.year === year && row.month.month === month);
  const txns = Array.isArray(ledger?.transactions) ? ledger.transactions : [];
  const {duplicateTxn}=transferEvidenceLookups([],rows.flatMap(row=>row.transactions||[]));
  // El motor ya identifica el mes contractual de un pago anticipado.
  // Solo para la reserva se aplica esa evidencia; gastadoMes sigue por fecha
  // contable. Así un adelanto no ocupa el límite de dos meses.
  const ciclo = today.slice(0, 7);
  const early = Array.isArray(state?.earlyPayments) ? state.earlyPayments : [];
  let pagosDelCiclo = txns;
  if (early.length) {
    const ids = new Set(early.filter(item => item.cycle === ciclo && item.from !== ciclo).map(item => item.txnId));
    const anteriores = ids.size ? rows.filter(row => row !== ledger)
      .flatMap(row => Array.isArray(row?.transactions) ? row.transactions : [])
      .filter(txn => ids.has(txn?.id)) : [];
    pagosDelCiclo = [
      ...splitEarly(txns, early).filter(txn => !txn.cycle || txn.cycle === ciclo),
      ...splitEarly(anteriores, early).filter(txn => txn.cycle === ciclo),
    ];
  }
  const budget = centavos(state?.budgetTotal);
  const gastadoMes = GASTOS_MES.reduce((sum, grupo) => sum + centavos(ledger?.[grupo]), 0);
  const reservado = COMPROMETIDOS.reduce((sum, grupo) =>
    sum + reservaPendiente(state?.budget?.[grupo], pagosDelCiclo, grupo, ledger?.[grupo]), 0);
  const gastoRegistrado = txn => GASTOS_MES.includes(txn?.section)
    && !isTransfer(txn) && txn.transferLeg == null
    && (txn.name || (txn.amount != null && txn.amount !== ""));
  let gastadoHoy = 0, fueraDeMes = 0;
  for (const row of rows) {
    if (row?.month?.kind !== "plan") continue;
    for (const txn of Array.isArray(row.transactions) ? row.transactions : []) {
      if (txn?.date === today && esGastoVariable(txn)) gastadoHoy += centavos(txn.amount);
      if (row !== ledger && gastoRegistrado(txn) && typeof txn.date === "string"
        && txn.date.slice(0,7) === ciclo && validDate(txn.date)) fueraDeMes++;
    }
  }
  // Empty plan limits are optional; nonempty invalid limits and actual
  // expenses without a reliable amount prevent a safe-spending verdict.
  // Keep known numeric cents, but never convert a legacy string to a reserve.
  const importeIncierto = amount => exactTransferCents(amount) == null || amount < 0;
  const planesInciertos = GASTOS_MES.reduce((sum, grupo) => sum +
    (Array.isArray(state?.budget?.[grupo]?.lines) ? state.budget[grupo].lines : [])
      .filter(line => line?.monthlyAmount != null && line.monthlyAmount !== "" && importeIncierto(line.monthlyAmount)).length, 0);
  const fechaIncierta = txn => !validDate(txn.date) || txn.date.slice(0,7) !== ciclo;
  // Monthly totals can retain an undated expense; its position relative to
  // today cannot be inferred. A current-cycle expense stored in another
  // plan month likewise affects the daily numerator but not this month's
  // spending. Preserve known amounts and withhold the daily recommendation.
  const fechasMes = txns.filter(txn => gastoRegistrado(txn) && fechaIncierta(txn)).length;
  const gastosInciertos = txns.filter(txn => gastoRegistrado(txn)
    && (importeIncierto(txn.amount) || fechaIncierta(txn) || duplicateTxn(txn))).length;
  const fechasPorConfirmar = fechasMes + fueraDeMes;
  const identidadesPorConfirmar=txns.filter(txn=>gastoRegistrado(txn)&&duplicateTxn(txn)).length;
  return {
    porConfirmar: planesInciertos + gastosInciertos + fueraDeMes,
    fechasPorConfirmar,
    identidadesPorConfirmar,
    budget: budget / 100,
    gastadoMes: gastadoMes / 100,
    reservado: reservado / 100,
    left: (budget - gastadoMes - reservado) / 100,
    gastadoHoy: gastadoHoy / 100,
  };
}

/** One reason string shared by Hoy and the quick spending verdict. */
export function textoRitmoPorConfirmar(datos) {
  const reasons=[datos?.fechasPorConfirmar>0?"las fechas":null,datos?.identidadesPorConfirmar>0?"las identidades":null,"los importes"].filter(Boolean);
  return reasons.length===3?`Revisa ${reasons[0]}, ${reasons[1]} y ${reasons[2]}`:`Revisa ${reasons.join(" y ")}`;
}

/**
 * Presupuesto por día y por semana: el ritmo al que puede gastar lo que le
 * queda del mes para llegar a fin de mes. Por día es lo que había al
 * amanecer entre los días que quedan contando hoy; por semana, ese ritmo por
 * 7 sin pasar de lo que había (en el último día, la semana es todo lo que
 * queda). Una ventana calendario puede pasar menos de 7 días para usar
 * la misma división antes de redondear. No es un tope por categoría: es el ritmo general del mes.
 *
 * `left` ya trae restado lo gastado hoy, así que se devuelve con `salioHoy`
 * antes de dividir. Sin eso, estadoRitmoHoy lo restaba otra vez y el día se
 * encogía con cada gasto. Es la única fórmula del día: el snapshot de los
 * widgets y las notificaciones (src/ritmoSnapshot.js) llama a esta misma.
 *
 * Sin límites mensuales (budget ≤ 0) o sin días conocidos (mirando otro mes)
 * devuelve null: no se inventan cifras. Si ya se pasó, por día y por semana
 * son $0 y `exceso` dice por cuánto, sin negativos confusos.
 */
export function presupuestoRitmo(summary, dias, salioHoy = 0, diasVentana = 7) {
  const budget = num(summary?.budget);
  if (budget <= 0 || !Number.isSafeInteger(dias) || dias < 1 || !Number.isSafeInteger(diasVentana) || diasVentana < 1) return null;
  const left = cents(summary?.left);
  const alAmanecer = cents(left + num(salioHoy));
  if (left < 0 || alAmanecer <= 0) return { porDia: 0, porSemana: 0, exceso: left < 0 ? cents(-left) : 0 };
  // Dividir centavos enteros y redondear exactamente una vez por ventana.
  const totalCentavos = Math.round(alAmanecer * 100);
  if (!Number.isSafeInteger(totalCentavos)) return null;
  const total = BigInt(totalCentavos), den = BigInt(dias);
  const reparto = (ventana) => Number((2n * total * BigInt(Math.min(dias, ventana)) + den) / (2n * den)) / 100;
  return { porDia: reparto(1), porSemana: reparto(diasVentana), exceso: 0 };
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
  const rows = Array.isArray(moves) ? moves.filter(txn => !isTransfer(txn)) : [];
  let salio = 0;
  let entro = 0;
  for (const txn of rows) {
    if (txn?.amount == null) continue;
    const amount = centavosRegistro(numeroRegistro(txn.amount));
    if (txn.section === "ingreso") entro += amount;
    else salio += amount;
  }
  return { count: rows.length, salio: salio / 100, entro: entro / 100 };
}

/** Numeric legacy records are still counted by the shared engine; disclose
 * provisional cent precision rather than pretending the balance is verified. */
export function importesProvisionalesHoy(moves) {
  return (Array.isArray(moves) ? moves : []).filter(txn => !isTransfer(txn) &&
    typeof txn?.amount === "number" && Number.isFinite(txn.amount) &&
    (txn.amount < 0 || exactTransferCents(txn.amount) == null)).length;
}

/** Records without a numeric amount contribute no cents to the ledger.
 * Keep them visible for repair instead of implying a real zero. */
export function importesPendientesHoy(moves) {
  return (Array.isArray(moves) ? moves : []).filter(txn => !isTransfer(txn) &&
    (typeof txn?.amount !== "number" || !Number.isFinite(txn.amount))).length;
}

/**
 * Movimientos de hoy sin empujar el resto de la pantalla: con muchos
 * movimientos la lista crecía sin tope y Lo próximo, Cierre y los topes
 * quedaban a más de dos pantallas. Se ven los primeros `limite` y el resto
 * se resume en el botón de expandir (cuántos son y cuánto salió/entró),
 * para decidir si vale abrirlos sin perder la cifra. Con `limite + 1` o
 * menos se ven todos: esconder uno solo no ahorra nada. Expandido, todo.
 */
export function partirMovimientosHoy(moves, expandido = false, limite = 5) {
  const rows = Array.isArray(moves) ? moves : [];
  const tope = Number.isInteger(limite) && limite > 0 ? limite : 5;
  if (expandido || rows.length <= tope + 1) {
    return { visibles: rows, ocultos: 0, salioOcultos: 0, entroOcultos: 0 };
  }
  const resto = resumenMovimientosHoy(rows.slice(tope));
  return {
    visibles: rows.slice(0, tope),
    ocultos: resto.count,
    salioOcultos: resto.salio,
    entroOcultos: resto.entro,
  };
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
 * mismo que la tarjeta «Presupuesto que te queda este mes» justo debajo (quedan $607 · 70%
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

/**
 * Estado del ritmo de hoy: cuánto llevas gastado hoy contra tu presupuesto
 * del día (el ritmo del héroe) y cuánto te queda para hoy. Tres estados con
 * color propio en la pantalla, siempre con texto: vas bien (<80% del día),
 * apretado (80–100%) y pasado (>100% o mes ya pasado). Sin ritmo (sin
 * límites o mirando otro mes) devuelve null: no se inventa un estado.
 */
export function estadoRitmoHoy(ritmo, salioHoy) {
  if (!ritmo) return null;
  const salio = cents(salioHoy);
  if (ritmo.exceso > 0) {
    return { nivel: "pasado", etiqueta: "Pasado este mes", salio, quedaHoy: 0, pct: 100 };
  }
  // No room today is not proof of overspending this month. The daily ratio
  // has no denominator; an actual expense can exceed $0 without inventing
  // a percentage or falsely claiming the entire month is already over.
  if (ritmo.porDia <= 0) {
    return { nivel: salio > 0 ? "pasado" : "apretado", etiqueta: salio > 0 ? "Pasado hoy" : "Sin margen hoy",
      salio, quedaHoy: cents(-salio) || 0, pct: null };
  }
  const pct = Math.round((salio / ritmo.porDia) * 100);
  const nivel = salio > ritmo.porDia ? "pasado" : pct >= 80 ? "apretado" : "bien";
  const etiqueta = nivel === "bien" ? "Vas bien hoy" : nivel === "apretado" ? "Apretado hoy" : "Pasado hoy";
  return { nivel, etiqueta, salio, quedaHoy: cents(ritmo.porDia - salio), pct };
}

/**
 * La píldora de estado del héroe en una línea corta: etiqueta y lo que
 * queda (o lo que sobra) para hoy. Cuánto llevas ya lo dice «Movimientos
 * de hoy» justo debajo y tu presupuesto del día está en el ritmo del
 * propio héroe: repetir ambas cifras partía la píldora en dos líneas y
 * empujaba los movimientos fuera de la primera pantalla.
 * `formatear` es el money() de la pantalla; aquí no se formatea dinero.
 */
export function textoEstadoHoy(estado, ritmo, formatear) {
  if (!estado) return "";
  if (estado.nivel === "pasado") {
    if (ritmo?.exceso > 0) return `${estado.etiqueta} · ritmo $0`;
    return `${estado.etiqueta} · ${formatear(-estado.quedaHoy)} de más`;
  }
  return `${estado.etiqueta} · quedan ${formatear(estado.quedaHoy)}`;
}

/** Atención ordenada por urgencia: primero lo grave (warn), luego aviso. */
export function ordenarAtencion(signals) {
  const peso = { warn: 0, caution: 1, ok: 2 };
  return [...(Array.isArray(signals) ? signals : [])]
    .sort((a, b) => (peso[a?.level] ?? 2) - (peso[b?.level] ?? 2));
}

/**
 * Línea de arriba en Hoy cuando algo es urgente. «Necesita atención» cierra la
 * página, a varias pantallas en el teléfono: sin esto, una deuda atrasada no se
 * vería al abrir. Solo cuenta lo grave (warn). Devuelve null si no hay nada
 * urgente, si quitaste la tarjeta o si ya la tienes entre las dos primeras.
 */
export function avisoUrgente(signals, enPantalla) {
  const urgentes = (Array.isArray(signals) ? signals : []).filter((signal) => signal?.level === "warn");
  if (!urgentes.length || (Array.isArray(enPantalla) ? enPantalla : []).indexOf("atencion") < 2) return null;
  return {
    cuenta: `${urgentes.length} ${urgentes.length === 1 ? "urgente" : "urgentes"}`,
    texto: urgentes.length === 1 ? urgentes[0].label : `${urgentes[0].label} y ${urgentes.length - 1} más`,
  };
}

/**
 * Urgencia de «Lo próximo» según los días que faltan, con color y texto:
 * vencido y hoy piden acción ya; mañana y en 2–3 días, ojo; el resto, en
 * orden. El color nunca va solo: la etiqueta dice cuándo.
 */
export function urgenciaProximo(days) {
  const d = Number(days);
  if (!Number.isFinite(d)) return { nivel: "ok", etiqueta: "Sin fecha" };
  if (d < 0) return { nivel: "warn", etiqueta: "Vencido" };
  if (d === 0) return { nivel: "warn", etiqueta: "Hoy" };
  if (d === 1) return { nivel: "caution", etiqueta: "Mañana" };
  if (d <= 3) return { nivel: "caution", etiqueta: `En ${d} días` };
  return { nivel: "ok", etiqueta: `En ${d} días` };
}

/**
 * La categoría de topes más cerca de su límite (o pasada), para destacarla
 * en vez de listar todo igual. Un gasto fijo solo se destaca si se pasó:
 * completo es lo esperado. Con menos de dos categorías no hay nada que
 * destacar: devuelve null.
 */
export function topeDestacado(list, periodo) {
  const rows = (Array.isArray(list) ? list : []).filter((row) => row?.[periodo]);
  if (rows.length < 2) return null;
  const mejor = rows.filter((row) => row.seccion !== "fijo" || row[periodo].over).sort((a, b) => {
    const ma = a[periodo];
    const mb = b[periodo];
    if (Boolean(ma.over) !== Boolean(mb.over)) return ma.over ? -1 : 1;
    return num(mb.pct) - num(ma.pct);
  })[0];
  return mejor ? `${mejor.seccion}:${mejor.categoria}` : null;
}

/**
 * Color por categoría, estable por nombre: la misma categoría siempre lleva
 * el mismo punto en movimientos y topes. Paleta terrosa dentro de la
 * identidad crema/verde/lima; el punto acompaña al nombre, nunca lo sustituye.
 */
export const COLORES_CATEGORIA = Object.freeze([
  "#b3543f", // terracota
  "#1f6f6b", // teal
  "#9a5a0b", // mostaza oscuro
  "#46618c", // azul pizarra
  "#7a4a6e", // ciruela
  "#5c7a2e", // oliva
  "#a34a6b", // rosa arcilla
  "#6b5436", // marrón
]);

export function colorCategoria(nombre) {
  const texto = String(nombre || "").trim().toLocaleLowerCase("es");
  if (!texto) return COLORES_CATEGORIA[0];
  let hash = 0;
  for (const ch of texto) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return COLORES_CATEGORIA[hash % COLORES_CATEGORIA.length];
}


/** Movimientos anotados en los últimos 7 días o el mes actual, solo del plan.
 * La captura y edición siguen usando TxnEditList. Los importes futuros y las
 * patas de transferencias no se cuentan como ingresos/gastos de este resumen. */
export function movimientosPeriodo(state, period) {
  const today = String(state?.today || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return [];
  const [year,month,day] = today.split("-").map(Number);
  const from = period === "semana" ? new Date(year,month-1,day-6,12) : new Date(year,month-1,1,12);
  const start = [from.getFullYear(),String(from.getMonth()+1).padStart(2,"0"),String(from.getDate()).padStart(2,"0")].join("-");
  return (state.ledger || []).filter(row=>row.month.kind==="plan").flatMap(row=>row.transactions||[])
    .filter(txn=>!isTransfer(txn) && validDate(txn.date) && txn.date>=start && txn.date<=today)
    .sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.time||"").localeCompare(String(a.time||""))||b.id-a.id);
}
