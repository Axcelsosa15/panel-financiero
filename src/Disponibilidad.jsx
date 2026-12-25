/**
 * «Para gastar»: hoy, esta semana (hasta el cobro) y este mes, en una tarjeta.
 *
 * La misma en los cuatro diseños: Hoy (Actual y V3) y Panorama (Actual y
 * Patrimonial). Solo cambia la piel, con los tokens que ya tiene cada uno. Las
 * cuentas viven en disponibilidad.js; aquí no se suma ni se resta nada.
 *
 * Un periodo sin cifra dice qué dato falta, nunca «$0».
 */
import { useMemo } from "react";
import { disponibilidad } from "./disponibilidad.js";
import { paycheckDefaults } from "./paycheck.js";
import { savedScenario } from "./paycheckScenario.js";
import { fechaCorta, money } from "./format.js";
import "./paycheck.css";
import "./disponibilidad.css";

const usd = (value) => money(value, { digits: 2 });
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export default function Disponibilidad({ state, diario = false, chequeHref, cuentasHref, oculto = false }) {
  const data = useMemo(
    () => disponibilidad(state, { ...paycheckDefaults(state), ...savedScenario(state) }),
    [state],
  );
  const val = (value) => (oculto ? "••••" : usd(value));
  const link = diario ? "s-link" : "disp-link";
  const { hoy, semana, mes, faltan, provisional } = data;
  const sinCifra = semana.monto == null;
  const titulo = (
    <header className="disp-head">
      <h2 id="disp-title">Para gastar</h2>
      <span className={`disp-tag${!sinCifra && provisional ? " is-provisional" : ""}`}>
        {sinCifra ? "Faltan datos" : provisional ? "Provisional" : "Estimado"}
      </span>
    </header>
  );
  const props = { className: `disp ${diario ? "s-card" : "pay-box"}`, "aria-labelledby": "disp-title" };

  if (sinCifra) {
    // Con el dato que falta en otra pantalla, el enlace va a esa pantalla.
    const enCuentas = faltan.some((row) => row.donde === "cuentas");
    return (
      <section {...props}>
        {titulo}
        <p className="disp-nota">
          {data.error || `Para saber cuánto puedes gastar hoy, esta semana y este mes falta ${lista(faltan.map((row) => row.label))}.`}
        </p>
        <a className={link} href={enCuentas ? cuentasHref : chequeHref}>{enCuentas ? "Poner el saldo en Cuentas →" : "Completar en Cheque →"}</a>
      </section>
    );
  }

  const previstos = semana.previstos || mes.previstos;
  return (
    <section {...props}>
      {titulo}
      <div className="disp-hoy">
        <span className="disp-label">Hoy</span>
        <strong className={`disp-cifra${semana.falta > 0 ? " is-falta" : ""}`} data-disp="hoy">{val(hoy.monto)}</strong>
        <span className="disp-nota">{notaHoy(hoy, semana, val)}</span>
      </div>
      <div className="disp-periodos">
        <Periodo id="semana" label="Esta semana" sub={`Hasta el cobro · ${fechaCorta(semana.hasta)}`} periodo={semana} val={val}
          nota={semana.desglose.despues > 0 ? `Aparta ${val(semana.desglose.despues)} para pagos de después` : null}
          faltaNota={semana.antesDelCobro ? "Falta antes del cobro" : `Falta para el ${fechaCorta(semana.fechaFalta)}`} />
        <Periodo id="mes" label="Este mes" sub={`Proyección al ${fechaCorta(mes.hasta)}`} periodo={mes} val={val}
          faltaNota="Falta aun con los cobros"
          sinDato={`Falta ${lista(faltan.map((row) => row.label))}`}
          nota={mes.porCobrar > 0 ? `Con ${val(mes.porCobrar)} por cobrar` : null} />
      </div>
      <details className="disp-detalle">
        <summary>Cómo sale</summary>
        <div className="disp-desgloses">
          <Desglose titulo="Esta semana" gastos="Reservado: gastos hasta cobrar" margen="Margen hasta el cobro" datos={semana.desglose} val={val} />
          {mes.desglose ? <Desglose titulo="Este mes" gastos="Reservado: gastos del mes" margen="Margen a fin de mes" datos={mes.desglose} val={val} /> : null}
        </div>
        {previstos ? (
          <p className="disp-nota">
            {plural(previstos.count, "gasto previsto", "gastos previstos")} sin pagar{previstos.count > previstos.sinMonto ? `: ${val(previstos.monto)}` : ""}
            {previstos.sinMonto ? ` (${previstos.sinMonto} sin monto)` : ""}. No está restado, porque puede ser parte de tus gastos reservados.
            {previstos.count > previstos.sinMonto ? ` Si va aparte, ${semana.previstos ? "la semana" : "el mes"} quedaría en ${val(previstos.siSonAdicionales)}.` : ""}
          </p>
        ) : null}
        {data.motivos.length ? (
          <ul className="disp-motivos">{data.motivos.map((text) => <li key={text}>{text}</li>)}</ul>
        ) : null}
      </details>
      <a className={link} href={chequeHref}>{mes.monto == null ? "Completar en Cheque →" : "Ajustar en Cheque →"}</a>
    </section>
  );
}

function lista(items) {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`;
}

function notaHoy(hoy, semana, val) {
  if (semana.falta > 0) return "No hay margen: lo que tienes ya está comprometido.";
  if (hoy.pasado > 0) return `Llevas ${val(hoy.gastado)}: ${val(hoy.pasado)} más que tu parte de hoy.`;
  if (hoy.gastado > 0) return `Llevas ${val(hoy.gastado)} de ${val(hoy.parte)} para hoy.`;
  return semana.dias === 1 ? "Mañana cobras." : `Lo de la semana entre ${semana.dias} días.`;
}

function Periodo({ id, label, sub, periodo, val, faltaNota, sinDato, nota }) {
  const falta = periodo.falta > 0;
  const cifra = periodo.monto == null ? null : falta ? `−${val(periodo.falta)}` : val(periodo.monto);
  return (
    <div className="disp-periodo">
      <span className="disp-label">{label}</span>
      {cifra == null
        ? <span className="disp-nota" data-disp={id}>{sinDato}</span>
        : <strong className={`disp-cifra${falta ? " is-falta" : ""}${cifra.length > 10 ? " is-larga" : ""}`} data-disp={id}>{cifra}</strong>}
      <span className="disp-nota">{sub}</span>
      {falta ? <span className="disp-nota is-falta">{faltaNota}</span> : nota ? <span className="disp-nota">{nota}</span> : null}
    </div>
  );
}

function Desglose({ titulo, gastos, margen, datos, val }) {
  const resta = (value) => (value > 0 ? `−${val(value)}` : val(value));
  const neto = (value) => (value < 0 ? `−${val(-value)}` : val(value));
  const rows = [
    ["Saldo real hoy", val(datos.saldo)],
    datos.porCobrar != null ? ["Por cobrar (proyección)", `+${val(datos.porCobrar)}`] : null,
    ["Compromisos por vencer", resta(datos.compromisos)],
    [gastos, resta(datos.gastos)],
    ["Reservado: saldo protegido", resta(datos.protegido)],
    datos.despues > 0 ? [margen, neto(datos.margenCobro ?? datos.margenMes), "is-sub"] : null,
    datos.despues > 0 ? ["Reservado: pagos de después", resta(datos.despues)] : null,
    ["Disponible neto", neto(datos.neto), "is-total"],
  ].filter(Boolean);
  return (
    <div>
      <h3>{titulo}</h3>
      <dl>{rows.map(([name, value, tono]) => <div key={name} className={tono}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  );
}
