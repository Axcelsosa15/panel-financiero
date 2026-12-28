import { useEffect, useRef, useState } from "react";
import { asDate, weekOf } from "../../server/finance.js";
import { hrefOf } from "./routes.js";
import { categoryBars, money, pendingTxns, weekReview } from "./simpleModel.js";
import { semanaDe } from "./topes.js";
import "./revision-semanal.css";

/**
 * Revisión semanal guiada (lista 1, punto 25): pendientes, límites y semana, un
 * paso a la vez, en vez de cuatro pestañas. Solo lee y enlaza; no cambia datos.
 *
 * El paso se guarda en este aparato con el lunes de la semana, así que al ir a
 * asignar un pendiente y volver sigues donde ibas, y el lunes empieza de cero.
 */
const CLAVE = "panel-financiero-revision-semanal-v1";
const PASOS = 3;

function leer(lunes) {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE) || "null");
    if (guardado?.lunes !== lunes) return null;
    const paso = Number(guardado.paso);
    return Number.isInteger(paso) && paso >= 1 && paso <= PASOS + 1 ? paso : null;
  } catch {
    return null;
  }
}

function guardar(lunes, paso) {
  try {
    if (paso == null) localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, JSON.stringify({ lunes, paso }));
  } catch {
    // Sin espacio o en privado: la revisión sigue, solo no se recuerda.
  }
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export default function RevisionSemanal({ state }) {
  const semana = semanaDe(state.today);
  const lunes = semana?.desde || "";
  const [paso, setPaso] = useState(() => leer(lunes));
  const tituloRef = useRef(null);
  const mover = useRef(false);
  const ir = (nuevo) => {
    mover.current = true;
    guardar(lunes, nuevo);
    setPaso(nuevo);
  };
  useEffect(() => {
    if (!mover.current) return;
    mover.current = false;
    tituloRef.current?.focus({ preventScroll: true });
  }, [paso]);

  const review = weekReview(state);
  const resumen = `Anotaste ${plural(review.count, "gasto", "gastos")} por ${money(review.total)} en los últimos 7 días. Cerraste ${review.closedDays} de 7 días${review.impulsive ? `, y ${review.impulsive} ${review.impulsive === 1 ? "tuvo" : "tuvieron"} impulsos` : ""}.`;

  if (paso == null || paso > PASOS) {
    return (
      <section className="s-review s-revision" aria-labelledby="s-revision-titulo">
        <h2 id="s-revision-titulo" ref={tituloRef} tabIndex={-1} className="s-eyebrow">Revisión semanal</h2>
        <p>{paso == null ? resumen : `Hecha esta semana. ${resumen}`}</p>
        <button type="button" className={paso == null ? "s-primary" : "s-ghost"} onClick={() => ir(1)}>{paso == null ? "Empezar la revisión" : "Repetir"}</button>
      </section>
    );
  }

  const pendientes = pendingTxns(state).length;
  const barrasMensuales = categoryBars(state);
  const barrasSemanales = categoryBars(state, "weekly");
  const hayProvisionales = [...barrasMensuales, ...barrasSemanales].some(bar => bar.limitProvisional);
  const mensuales = barrasMensuales.filter(bar => bar.limit > 0 && !bar.limitProvisional);
  const semanales = barrasSemanales.filter(bar => bar.limit > 0 && !bar.limitProvisional);
  const pasadas = mensuales.filter(bar => bar.over);
  const semanalesPasadas = semanales.filter(bar => bar.over);
  const sinLimites = mensuales.length + semanales.length === 0;
  const semanasReparar = [...new Set([...semanalesPasadas, ...barrasSemanales.filter(bar => bar.limitProvisional)].map(bar => bar.week))];
  const detalleMensual = pasadas.length
    ? `${plural(pasadas.length, "categoría pasada", "categorías pasadas")}: ${pasadas.slice(0, 3).map(bar => `${bar.name} por ${money(-bar.left)}`).join(", ")}${pasadas.length > 3 ? ` y ${pasadas.length - 3} más` : ""}.`
    : mensuales.length ? "Ninguna categoría se pasó de su límite del mes." : "";
  const detalleSemanal = semanalesPasadas.length
    ? `${plural(semanalesPasadas.length, "límite semanal superado", "límites semanales superados")}: ${semanalesPasadas.slice(0, 3).map(bar => `${bar.name} · semana ${bar.week} por ${money(-bar.left)}`).join(", ")}${semanalesPasadas.length > 3 ? ` y ${semanalesPasadas.length - 3} más` : ""}.`
    : semanales.length ? "Ningún límite semanal se superó." : "";
  const semanasEnlace = semanasReparar.length ? semanasReparar : [...new Set(semanales.map(bar => bar.week))];
  const rutaLimites = semanalesPasadas.length || barrasSemanales.some(bar => bar.limitProvisional) || (!mensuales.length && semanales.length)
    ? `/plan/presupuesto/completo${pasadas.length === 0 && !barrasMensuales.some(bar => bar.limitProvisional) && semanasEnlace.length === 1 ? `/${semanasEnlace[0]}` : ""}`
    : "/plan/presupuesto";
  const mes = state.activeMonth;
  const fecha = asDate(state.today);
  const numero = mes && fecha ? weekOf(fecha, mes.year, mes.month) : null;
  const pasos = [
    {
      titulo: "Pendientes",
      texto: pendientes ? `${plural(pendientes, "gasto", "gastos")} sin categoría. Asígnalos para que cuenten en tus límites.` : "Todo tiene categoría.",
      falta: pendientes > 0, href: hrefOf("/plan/pendientes"), enlace: "Abrir Pendientes →",
    },
    {
      titulo: "Límites",
      texto: [sinLimites ? (hayProvisionales ? "No tienes límites de gasto confirmados." : "No tienes límites de gasto configurados. Añádelos para evaluar tu semana.") : detalleMensual, detalleSemanal, hayProvisionales ? "Hay límites por confirmar. Revisa sus montos." : ""].filter(Boolean).join(" "),
      falta: sinLimites || hayProvisionales || pasadas.length > 0 || semanalesPasadas.length > 0, href: hrefOf(rutaLimites), enlace: "Abrir Límites →",
    },
    {
      titulo: "Tu semana", texto: resumen, falta: false,
      href: hrefOf(mes && numero ? `/plan/mes/${mes.id}/semana/${numero}` : "/plan/mes"), enlace: "Ver la semana →",
    },
  ];
  const actual = pasos[paso - 1];

  return (
    <section className="s-review s-revision" aria-labelledby="s-revision-titulo">
      <p className="s-eyebrow">Revisión semanal · paso {paso} de {PASOS}</p>
      <h2 id="s-revision-titulo" ref={tituloRef} tabIndex={-1}>{actual.titulo}</h2>
      <p>{actual.texto}</p>
      <a className="s-link" href={actual.href}>{actual.enlace}</a>
      <div className="s-actions-inline">
        <button type="button" className="s-primary" onClick={() => ir(paso + 1)}>{paso === PASOS ? "Terminar" : actual.falta ? "Seguir sin resolver" : "Siguiente"}</button>
        <button type="button" className="s-ghost" onClick={() => ir(paso === 1 ? null : paso - 1)}>{paso === 1 ? "Salir" : "Atrás"}</button>
      </div>
    </section>
  );
}
