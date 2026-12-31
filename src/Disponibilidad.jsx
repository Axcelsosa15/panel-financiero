import { PressableSurface } from "./simple/PressableCard.jsx";
/**
 * «Para gastar»: hoy, esta semana (hasta el cobro) y este mes, en una tarjeta.
 *
 * La misma en los cuatro diseños: Hoy (Actual y V3) y Panorama (Actual y
 * Patrimonial). Solo cambia la piel, con los tokens que ya tiene cada uno. Las
 * cuentas viven en disponibilidad.js; aquí no se suma ni se resta nada.
 *
 * Un periodo sin cifra dice qué dato falta, nunca «$0».
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { disponibilidad } from "./disponibilidad.js";
import { paycheckDefaults } from "./paycheck.js";
import { reserveProtection } from "./financialHealth.js";
import { savedScenario } from "./paycheckScenario.js";
import { fechaCorta, money } from "./format.js";
import { trazarSeguro } from "./trazabilidad.js";
import TrazaHoja, { textoSinImportes } from "./TrazaHoja.jsx";
import { anotarError } from "./registroErrores.js";

/** Si la traza falla, la cifra se queda como texto y el error queda anotado. */
const trazarCifra = (data, periodo) => trazarSeguro(data, periodo, (error) => anotarError(error, "trazabilidad"));
import "./paycheck.css";
import "./disponibilidad.css";

const usd = (value) => money(value, { digits: 2 });
const OCULTO_KEY = "panel-financiero-para-gastar-oculto-v1";

/**
 * El ojo de esta tarjeta. Está tapada si la tapaste aquí (se queda así en este
 * aparato, en los cuatro diseños) o si tapaste Cheque (V3). Mostrar Cheque no
 * destapa lo que tapaste aquí. Este ojo sí la destapa con Cheque tapado, y vale
 * hasta que vuelvas a tocar el de Cheque.
 */
function useOculto(ocultoFuera) {
  const [aqui, setAqui] = useState(() => {
    try { return localStorage.getItem(OCULTO_KEY) === "1"; } catch { return false; }
  });
  const [destapada, setDestapada] = useState(false);
  useEffect(() => { if (!ocultoFuera) setDestapada(false); }, [ocultoFuera]);
  const oculto = aqui || (ocultoFuera && !destapada);
  const alternar = () => {
    const next = !oculto;
    setAqui(next);
    setDestapada(!next && ocultoFuera);
    try {
      if (next) localStorage.setItem(OCULTO_KEY, "1");
      else localStorage.removeItem(OCULTO_KEY);
    } catch { /* Sin almacenamiento, vale mientras la pantalla esté abierta. */ }
  };
  return [oculto, alternar];
}

export default function Disponibilidad({ state, diario = false, chequeHref, cuentasHref, oculto: ocultoFuera = false }) {
  const data = useMemo(
    () => disponibilidad(state, { ...paycheckDefaults(state), ...savedScenario(state) }),
    [state],
  );
  const [oculto, alternarOculto] = useOculto(ocultoFuera);
  // La cifra que se está explicando: "hoy", "semana" o "mes".
  const [abierta, setAbierta] = useState(null);
  const origenTraza=useRef(null);
  const desgloseRef=useRef(null);
  // Una sola vez por cálculo: la misma traza decide si la cifra se puede tocar y qué enseña la hoja.
  const trazas = useMemo(() => ({ hoy: trazarCifra(data, "hoy"), semana: trazarCifra(data, "semana"), mes: trazarCifra(data, "mes") }), [data]);
  // Si los datos cambian con la hoja abierta (sincronización, otro aparato) y
  // ese periodo se queda sin cifra, la hoja se cierra sola.
  const traza = abierta ? trazas[abierta] : null;
  // Closing because of missing data also clears the opening intent. A later
  // storage update must not reopen the sheet without another deliberate tap.
  useEffect(() => { if (abierta && !traza) setAbierta(null); }, [abierta,traza]);
  const abrir = (periodo) => (trazas[periodo] ? (event) => { origenTraza.current=event.currentTarget; setAbierta(periodo); } : null);
  // Si una cifra no cuadra con sus partes (un dato que no se lee, una diferencia
  // sin explicar), la tarjeta lo dice sin tener que abrirla.
  const noCuadra = (periodo) => Boolean(trazas[periodo]) && !(trazas[periodo].cuadra && trazas[periodo].partesCompletas !== false);
  const val = (value) => (oculto ? "••••" : usd(value));
  const link = diario ? "s-link" : "disp-link";
  // \u2060 une el signo a su importe: sin él, el renglón se puede partir entre los dos.
  const conSigno = (value) => (value < 0 && oculto ? val(value) : value < 0 ? `−\u2060${val(-value)}` : val(value));
  const { hoy, semana, mes, faltan, provisional, previstos } = data;
  const sinCifra = semana.monto == null;
  const reserve = reserveProtection(state,semana.desglose?.protegido);
  const revisarFondo = !oculto && reserve?.review === true;
  const titulo = (
    <header className="disp-head">
      <h2 id="disp-title">Para gastar</h2>
      <span className={`disp-tag${!sinCifra && provisional ? " is-provisional" : ""}`}>
        {sinCifra ? "Faltan datos" : provisional ? "Provisional" : "Estimado"}
      </span>
      {sinCifra ? null : (
        <button type="button" className="disp-ojo" aria-label="Ocultar importes de Para gastar" aria-pressed={oculto} onClick={alternarOculto}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.7" />{oculto ? <path d="m3 3 18 18" /> : null}
          </svg>
        </button>
      )}
      <p className="disp-nota">Estimación de banco y efectivo según tus registros y reservas anotadas. No es tu presupuesto ni confirma el saldo disponible del banco.</p>
    </header>
  );
  const props = { className: `disp ${diario ? "s-card" : "pay-box"}`, "aria-labelledby": "disp-title" };

  if (sinCifra) {
    // Con el dato que falta en otra pantalla, el enlace va a esa pantalla.
    const enCuentas = faltan.some((row) => row.donde === "cuentas");
    return (
      <PressableSurface {...props} action={()=>{const href=enCuentas?cuentasHref:chequeHref;if(href)window.location.hash=href;}}>
        {titulo}
        <p className="disp-nota">
          {data.error || `Para saber cuánto puedes gastar hoy, esta semana y este mes falta ${lista(faltan.map((row) => row.label))}.`}
        </p>
        <a className={link} href={enCuentas ? cuentasHref : chequeHref}>{enCuentas ? "Poner el saldo en Cuentas →" : "Completar en Cheque →"}</a>
      </PressableSurface>
    );
  }

  // Debajo de cada cifra, la suya: lo que quedaría si los previstos van aparte.
  // Los que no se pueden contar se dicen ahí mismo, no solo en «Cómo sale».
  const sinContar = previstos ? lista([
    previstos.sinContar.sinFecha ? `${previstos.sinContar.sinFecha} sin fecha` : null,
    previstos.sinContar.sinMonto ? `${previstos.sinContar.sinMonto} sin monto` : null,
  ].filter(Boolean)) : "";
  const siAparte = (periodo, value) => {
    if (oculto || periodo.monto == null) return null;
    if (value == null || value === periodo.desglose.neto) return sinContar ? `Sin contar previstos: ${sinContar}.` : null;
    return sinContar ? `Con previstos conocidos: ${conSigno(value)}. Falta contar ${sinContar}.` : `Con previstos: ${conSigno(value)}`;
  };
  return (
    <PressableSurface {...props} action={()=>{const d=desgloseRef.current;if(d)d.open=!d.open;}}>
      {titulo}
      <div className="disp-hoy">
        <span className="disp-label">Hoy</span>
        <Cifra abrir={abrir("hoy")} revisar={noCuadra("hoy")}>
          <strong className={`disp-cifra${semana.falta > 0 && !oculto ? " is-falta" : ""}`} data-disp="hoy" style={{ "--n": val(hoy.monto).length }}>{val(hoy.monto)}</strong>
        </Cifra>
        <span className="disp-nota">{oculto ? "Importes ocultos." : notaHoy(hoy, semana, val)}</span>
      </div>
      <div className="disp-periodos">
        <Periodo id="semana" abrir={abrir("semana")} revisar={noCuadra("semana")} label="Esta semana" sub={`Hasta el cobro · ${fechaCorta(semana.hasta)}`} periodo={semana} val={val} oculto={oculto} aparte={siAparte(semana, previstos?.si?.semana)}
          nota={semana.desglose.despues > 0 ? `Ya reservados ${val(semana.desglose.despues)} para pagos de después` : null}
          faltaNota={semana.antesDelCobro ? "Falta antes del cobro" : `Falta para el ${fechaCorta(semana.fechaFalta)}`} />
        <Periodo id="mes" abrir={abrir("mes")} revisar={noCuadra("mes")} label="Este mes" sub={`Proyección al ${fechaCorta(mes.hasta)}`} periodo={mes} val={val} oculto={oculto} aparte={siAparte(mes, previstos?.si?.mes)}
          faltaNota="Falta aun con los cobros"
          sinDato={`Falta ${lista(faltan.map((row) => row.label))}`}
          nota={mes.porCobrar > 0 ? `Con ${val(mes.porCobrar)} por cobrar` : null} />
      </div>
      {revisarFondo ? <p className="disp-nota" data-reserve-review>Fondo registrado: confirma si está incluido en el efectivo.</p> : null}
      {previstos?.tarjeta ? <p className="disp-nota" data-disp-card-plans>{previstos.tarjeta.count} {previstos.tarjeta.count === 1 ? "compra prevista" : "compras previstas"} en tarjeta. No saldrán de banco o efectivo al registrarlas; revisa el pago de la tarjeta.</p> : null}
      <details className="disp-detalle" ref={desgloseRef} data-no-card-action="">
        <summary>Cómo sale</summary>
        <div className="disp-desgloses">
          <Desglose titulo="Esta semana" gastos="Reservado: gastos hasta cobrar" margen="Margen hasta el cobro" datos={semana.desglose} val={val} conSigno={conSigno} oculto={oculto} />
          {mes.desglose ? <Desglose titulo="Este mes" gastos="Reservado: gastos del mes" margen="Margen a fin de mes" datos={mes.desglose} val={val} conSigno={conSigno} oculto={oculto} /> : null}
        </div>
        {revisarFondo ? <p className="disp-nota" data-reserve-evidence>Fondo registrado: {val(reserve.fund)}. Saldo protegido aplicado: {val(reserve.floor)}. No se resta el fondo automáticamente; revisa la reserva sin duplicarla.</p> : null}
        {previstos ? <Previstos datos={previstos} finMes={data.finMes} val={val} conSigno={conSigno} /> : null}
        {data.motivos.length ? (
          <>
            <p className="disp-nota">Por revisar:</p>
            <ul className="disp-motivos">{data.motivos.map((text) => <li key={text}>{textoSinImportes(text, oculto)}</li>)}</ul>
          </>
        ) : null}
      </details>
      <a className={link} href={revisarFondo && chequeHref ? `${chequeHref}#saldo-protegido` : chequeHref}>{revisarFondo ? "Revisar saldo protegido →" : mes.monto == null ? "Completar en Cheque →" : "Ajustar en Cheque →"}</a>
      {traza ? <TrazaHoja traza={traza} val={val} conSigno={conSigno} oculto={oculto} origenRef={origenTraza} onClose={() => setAbierta(null)} /> : null}
    </PressableSurface>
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

/**
 * Una cifra que se puede tocar para ver de dónde sale. Sin traza (periodo sin
 * cifra), queda como texto.
 */
function Cifra({ abrir, revisar = false, children }) {
  if (!abrir) return children;
  return (
    <button type="button" className={`disp-cifra-boton${revisar ? " is-revisar" : ""}`} onClick={abrir} aria-haspopup="dialog"
      aria-description={revisar ? "No cuadra con sus partes: ábrela para ver qué dato revisar" : undefined} data-revisar={revisar ? "" : undefined}>
      {children}
      <span className="disp-cifra-pista" aria-hidden="true">{revisar ? "No cuadra · revisar ›" : "De dónde sale ›"}</span>
    </button>
  );
}

function Periodo({ id, abrir, revisar, label, sub, periodo, val, faltaNota, sinDato, nota, aparte, oculto }) {
  // Tapada, la tarjeta tampoco dice con el signo o el color que falta dinero.
  const falta = periodo.falta > 0 && !oculto;
  const cifra = periodo.monto == null ? null : falta ? `−${val(periodo.falta)}` : val(periodo.monto);
  return (
    <div className="disp-periodo">
      <span className="disp-label">{label}</span>
      {cifra == null
        ? <span className="disp-nota" data-disp={id}>{sinDato}</span>
        : <Cifra abrir={abrir} revisar={revisar}><strong className={`disp-cifra${falta ? " is-falta" : ""}${cifra.length > 10 ? " is-larga" : ""}`} data-disp={id} style={{ "--n": cifra.length }}>{cifra}</strong></Cifra>}
      <span className="disp-nota">{sub}</span>
      {periodo.sinMirarDespues ? <span className="disp-nota">Solo hasta cobrar: no revisa pagos posteriores.</span> : null}
      {falta ? <span className="disp-nota is-falta">{faltaNota}</span> : nota && !oculto ? <span className="disp-nota">{nota}</span> : null}
      {aparte ? <span className="disp-nota" data-disp-aparte={id}>{aparte}</span> : null}
    </div>
  );
}

/** Los previstos por plazo. No se restan solos; aquí dice cuánto pesan y qué no se puede contar. */
function Previstos({ datos, finMes, val, conSigno }) {
  const rows = [
    ["Hasta el cobro", datos.cobro],
    [`Después, hasta el ${fechaCorta(finMes)}`, datos.mes],
    [`Después del ${fechaCorta(datos.corte)}`, datos.despues],
    ["Sin fecha", datos.sinFecha],
  ].filter(([, grupo]) => grupo);
  const importe = (grupo) => [
    grupo.count > grupo.sinMonto ? val(grupo.monto) : null,
    grupo.sinMonto ? `${grupo.sinMonto} sin monto` : null,
  ].filter(Boolean).join(" + ");
  const sinMonto = [datos.cobro, datos.mes, datos.despues].some((grupo) => grupo?.sinMonto);
  const fuera = [datos.sinFecha ? "los que no tienen fecha" : null, sinMonto ? "los que no tienen monto" : null].filter(Boolean);
  return (
    <div className="disp-previstos">
      <h3>Previstos sin pagar</h3>
      <dl>{rows.map(([name, grupo]) => <div key={name}><dt>{name} ({grupo.count})</dt><dd>{importe(grupo)}</dd></div>)}
        {datos.tarjeta ? <div><dt>Compras en tarjeta ({datos.tarjeta.count})</dt><dd>{importe(datos.tarjeta)}</dd></div> : null}
      </dl>
      {rows.length ? <p className="disp-nota">
        No están restados, porque pueden ser parte de tus gastos reservados.
        {datos.si ? ` Si van aparte, la semana quedaría en ${conSigno(datos.si.semana)}${datos.si.mes == null ? "" : ` y el mes en ${conSigno(datos.si.mes)}`}.` : ""}
        {fuera.length ? ` ${datos.si ? "Esa cuenta no incluye" : "No se puede calcular cuánto quedaría con"} ${fuera.join(" ni ")}.` : ""}
      </p> : null}
      {datos.tarjeta ? <p className="disp-nota">Aumentan la deuda de la tarjeta, no reducen el efectivo al registrarse. Su pago debe quedar reservado por separado.</p> : null}
    </div>
  );
}

function Desglose({ titulo, gastos, margen, datos, val, conSigno, oculto }) {
  const resta = (value) => (value > 0 && !oculto ? `−${val(value)}` : val(value));
  const rows = [
    ["Saldo real hoy", val(datos.saldo)],
    datos.porCobrar != null ? ["Por cobrar (proyección)", oculto ? val(datos.porCobrar) : `+${val(datos.porCobrar)}`] : null,
    ["Compromisos por vencer", resta(datos.compromisos)],
    [gastos, resta(datos.gastos)],
    ["Reservado: saldo protegido", resta(datos.protegido)],
    datos.despues > 0 ? [margen, conSigno(datos.margenCobro ?? datos.margenMes), "is-sub"] : null,
    datos.despues > 0 ? ["Reservado: pagos de después", resta(datos.despues)] : null,
    ["Para gastar", conSigno(datos.neto), "is-total"],
  ].filter(Boolean);
  return (
    <div>
      <h3>{titulo}</h3>
      <dl>{rows.map(([name, value, tono]) => <div key={name} className={tono}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  );
}
