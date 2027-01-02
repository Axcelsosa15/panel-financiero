import { CardDetailRows, moneyRecorded } from "./CardDetails.jsx";
import { ExpandableCard } from "./PressableCard.jsx";
import { useId, useMemo, useState } from "react";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import { useDraftGuard } from "../draftGuard.js";
import { useSubmitLock } from "../useSubmitLock.js";
import { confirmLedgerName } from "../ledgerConfirm.js";
import PagarButton from "../PagoDeuda";
import { ensurePlanMonths, quickTxnBody } from "./GastoRapido";
import { hrefOf } from "./routes.js";
import { money, shortDate } from "./simpleModel.js";
import { ESTADO_LABEL, pagoFijoTxn, pagosFijos } from "./pagosFijos.js";
import { recurringViewRows } from "../recurringViews.js";
import "./pagos-fijos-layout.css";

/** El día de pago ahí mismo: se guarda en la línea del presupuesto o en la deuda. */
function DiaDePago({ row, save, onListo }) {
  const [dia, setDia] = useState("");
  const [error, setError] = useState("");
  const lock = useSubmitLock();
  const errorId = useId();
  useDraftGuard(Boolean(dia) || lock.busy);
  const guardar = (event) => {
    event.preventDefault();
    const dueDay = Number(dia);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) { setError("Pon un día entre 1 y 31."); return; }
    lock.run(() => save(() => (row.tipo === "deuda" ? api.patchDebt(row.id, { dueDay }) : api.patchBudget(row.id, { dueDay })))
      .then(() => onListo(`${row.nombre}: se paga el día ${dueDay}. Ya está en el calendario.`))
      .catch(() => { /* save() enseña el error; se queda el día escrito. */ }));
  };
  return (
    <form className="s-pf-dia" onSubmit={guardar} noValidate>
      <label className="s-field">
        <span>Día de pago (1-31)</span>
        <input inputMode="numeric" maxLength={2} aria-label={`Día de pago de ${row.nombre}`} value={dia} disabled={lock.busy} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
          onChange={(event) => { setError(""); setDia(event.target.value.replace(/\D/g, "")); }} />
      </label>
      <BotonAccion type="submit" className="s-ghost" ocupado={lock.busy} disabled={!dia} aria-label={`Guardar día de ${row.nombre}`}>Guardar día</BotonAccion>
      {error ? <p id={errorId} className="s-problem" role="alert">{error}</p> : null}
    </form>
  );
}

/**
 * De qué cuenta sale, antes de anotar. Viene elegida la del último pago de ese
 * fijo; se puede cambiar o dejar «Sin cuenta». Sin tocar Confirmar no se guarda.
 */
function ConfirmarFijo({ item, inicial, accounts, ocupado, onConfirmar, onCancelar }) {
  const [accountId, setAccountId] = useState(inicial);
  const perdida = accountId !== "" && !accounts.some((account) => String(account.id) === accountId);
  return (
    <form className="s-pf-confirmar" aria-label={`Pago de ${item.nombre}`} onSubmit={(event) => { event.preventDefault(); if (!perdida) onConfirmar(accountId); }}>
      <label className="s-field">
        <span>Sale de{inicial !== "" && accountId === inicial ? " · la de tu último pago" : ""}</span>
        <select aria-label={`Cuenta para ${item.nombre}`} autoFocus value={perdida ? "" : accountId} disabled={ocupado} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">Sin cuenta</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}</option>)}
        </select>
      </label>
      {perdida ? <p className="s-problem" role="alert">Esa cuenta ya no existe. Elige otra.</p> : null}
      <div className="s-actions-inline">
        <BotonAccion type="submit" className="s-primary" ocupado={ocupado} textoOcupado="Anotando…" disabled={perdida}>Confirmar {money(item.falta)}</BotonAccion>
        <button type="button" className="s-ghost" disabled={ocupado} onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

const TONO = { vencido: "is-bad", revisar:"is-warn", programado:"is-warn", hoy: "is-warn", parcial: "is-warn", pendiente: "", pagado: "is-good" };

function cuando(item) {
  if (item.estado === "pagado") return item.adelantoPrimerCiclo ? "Próximo ciclo pagado por adelantado" : "Ya está anotado";
  if (item.estado === "revisar") return "Revisa el importe o movimiento antes de repetir el pago";
  if (item.estado === "programado") return `Previsto ${money(item.programado,{cents:true})} · aún no confirmado`;
  if (item.requiereDetalle) return "Revisa la cuota en Próximos: el pago podría asignarse a otro vencimiento";
  if (item.dias == null) return "";
  if (item.dias === 0) return "Vence hoy";
  if (item.dias < 0) return `Venció hace ${-item.dias} ${-item.dias === 1 ? "día" : "días"}`;
  return `En ${item.dias} ${item.dias === 1 ? "día" : "días"}`;
}

/**
 * Deudas › Pagos fijos. Lee lo que ya existe (deudas y fijos con día) y solo
 * escribe cuando tocas "Marcar pagado", por el mismo camino que Anotar.
 */
export default function PagosFijos({ state, save }) {
  const data = pagosFijos(state);
  const recurring=useMemo(()=>recurringViewRows(state,30).filter(row=>row.section==="fijo"||row.section==="deuda"),[state]);
  const [showAllRecurring,setShowAllRecurring]=useState(false);
  const debtsById = new Map((state?.debts?.rows || []).map((row) => [row.id, row]));
  const [busy, setBusy] = useState(null);
  const [diaListo, setDiaListo] = useState("");

  const accounts = state?.accounts?.rows || [];
  const [confirmando, setConfirmando] = useState(null);
  const cerrar = (item) => {
    setConfirmando(null);
    requestAnimationFrame(() => document.getElementById(`s-pf-pagar-${item.id}`)?.focus({ preventScroll: true }));
  };

  const pagarFijo = async (item, accountId = "") => {
    const borrador = pagoFijoTxn(item, data.today, state);
    if (!borrador) return;
    const entry = { ...borrador, account: { accountId, newAccount: null } };
    const txns = (state?.ledger || []).flatMap((month) => month.transactions || []);
    if (!(await confirmLedgerName({ next: item.nombre, section: "fijo", accountId: accountId === "" ? null : Number(accountId), accounts, txns, manualPayments: state?.manualPayments || [] }))) return;
    setBusy(item.key);
    try {
      await save(async () => {
        const fresh = await ensurePlanMonths(state, [entry.date]);
        const { body, error } = quickTxnBody(fresh, entry);
        if (error) throw new Error(error);
        return api.createTxn(body);
      });
      setConfirmando(null);
    } catch {
      // save() ya enseña el error arriba.
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="s-stack s-pagos-fijos">
      <div className="s-page-actions">
        <p className="s-muted">Lo que pagas igual cada mes: mínimos de tus deudas y fijos con día de pago. Marcar pagado lo anota como un gasto más.</p>
      </div>

      {data.items.length ? (
      <div className="s-stats">
        <ExpandableCard as="div" className="s-stat" label="pagos fijos del mes" summary={<>
          <span>{data.primerosAdelantos ? "Ciclos mostrados" : data.porConfirmar ? "Este mes · conocido" : "Este mes"}</span>
          <strong>{money(data.total)}</strong>
          <small>{data.items.length} {data.items.length === 1 ? "pago" : "pagos"}</small>
        </>} details={<CardDetailRows rows={data.items.map(item=>[item.nombre,item.montoIncierto?"Importe por confirmar":moneyRecorded(item.monto)])} note={data.porConfirmar?"Subtotal de los importes registrados; hay datos por confirmar.":"Cuotas y vencimientos registrados."}/>}/>
        <ExpandableCard as="div" className="s-stat" label="ya pagado" summary={<>
          <span>{data.porConfirmar ? "Ya pagado · conocido" : "Ya pagado"}</span>
          <strong>{money(data.pagado)}</strong>
          <small>{data.items.filter((item) => item.estado === "pagado").length} completos</small>
        </>} details={<CardDetailRows rows={data.items.map(item=>[item.nombre,item.estado==="revisar"?"Por confirmar":moneyRecorded(Math.min(item.pagado,item.monto||item.pagado))])} note="Pagado registrado, limitado a la cuota correspondiente."/>}/>
        <ExpandableCard as="div" className={data.vencidos ? "s-stat is-warn" : "s-stat"} label="falta según registro" summary={<>
          <span>{data.porConfirmar ? "Falta según registro" : "Falta"}</span>
          <strong>{money(data.falta)}</strong>
          <small>{data.porConfirmar ? `${data.porConfirmar} por confirmar` : data.programados ? `${data.programados} previstos` : data.vencidos ? `${data.vencidos} ${data.vencidos === 1 ? "vencido" : "vencidos"}` : data.hoyCount ? `${data.hoyCount} vence hoy` : "Nada vencido"}</small>
        </>} details={<CardDetailRows rows={data.items.filter(item=>item.falta>0||item.estado==="revisar").map(item=>[item.nombre,item.estado==="revisar"?"Por confirmar":moneyRecorded(item.falta)])} note="Importes pendientes; previstos no son pagos confirmados."/>}/>
      </div>
      ) : null}

      <section className="s-card" aria-labelledby="s-pf-title">
        <header className="s-card-head">
          <h2 id="s-pf-title">Calendario del mes</h2>
        </header>
        {diaListo ? <p className="s-done" role="status">{diaListo}</p> : null}
        {data.items.length ? (
          <ul className="s-list s-pf-list">
            {data.items.map((item) => {
              const debt = item.tipo === "deuda" ? debtsById.get(item.id) : null;
              return (
                <li key={item.key} className={`s-pf-row is-${item.estado}`}>
                  <span className="s-date-chip">{item.fecha ? shortDate(item.fecha) : "—"}</span>
                  <span className="s-list-main">
                    <strong>{item.nombre}</strong>
                    <small>{item.tipo === "deuda" ? "Deuda" : "Fijo"} · {cuando(item)}{item.estado === "parcial" ? ` · faltan ${money(item.falta)}` : ""}</small>
                  </span>
                  <span className={`s-pill ${TONO[item.estado]}`}>{ESTADO_LABEL[item.estado]}</span>
                  <span className="s-amount-out">{item.montoIncierto ? "—" : money(item.monto)}</span>
                  {!["pagado","revisar","programado"].includes(item.estado) ? (
                    <span className="s-pf-action">
                      {debt ? <PagarButton debt={debt} state={state} save={save} /> : item.tipo === "fijo" && item.falta > 0 && !item.requiereDetalle ? (
                        <BotonAccion id={`s-pf-pagar-${item.id}`} aria-expanded={accounts.length ? confirmando === item.key : undefined} className="s-ghost s-pf-pay" ocupado={busy === item.key && confirmando !== item.key} textoOcupado="Anotando…" disabled={busy != null} onClick={() => { if (accounts.length) setConfirmando(confirmando === item.key ? null : item.key); else pagarFijo(item); }} aria-label={`Marcar pagado ${item.nombre} por ${money(item.falta)}`}>
                          Marcar pagado
                        </BotonAccion>
                      ) : null}
                    </span>
                  ) : null}
                  {confirmando === item.key && !item.requiereDetalle && !["pagado","revisar","programado"].includes(item.estado) ? (
                    <ConfirmarFijo
                      item={item}
                      inicial={pagoFijoTxn(item, data.today, state)?.account?.accountId ?? ""}
                      accounts={accounts}
                      ocupado={busy === item.key}
                      onConfirmar={(accountId) => pagarFijo(item, accountId)}
                      onCancelar={() => cerrar(item)}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <p className="s-empty">No hay pagos con día este mes. Cuando una deuda o un fijo tenga día de pago, aquí verás su calendario y podrás marcarlo pagado.</p>
            <div className="s-actions-inline">
              <a className="s-link" href={hrefOf("/plan/pasivos")}>Poner día en Pasivos →</a>
              <a className="s-link" href={hrefOf("/plan/presupuesto/completo")}>Poner día en Límites por semana →</a>
            </div>
          </>
        )}
      </section>

      {recurring.length?<section className="s-card s-soft" aria-labelledby="s-pf-recurring-title">
        <header className="s-card-head"><h2 id="s-pf-recurring-title">Recurrentes por confirmar</h2><span className="s-muted">30 días</span></header>
        <ul className="s-list">{(showAllRecurring?recurring:recurring.slice(0,8)).map(row=><li key={row.key} data-recurring-readonly="true">
          <span className="s-date-chip">{shortDate(row.date)}</span>
          <span className="s-list-main"><strong style={{whiteSpace:"normal",overflowWrap:"anywhere"}}>{row.name}</strong>{row.note?<small>{row.note}</small>:null}</span>
          <span className="s-amount-out">{money(row.amount,{cents:true})}</span>
        </li>)}</ul>
        {recurring.length>8?<button type="button" className="s-ghost s-small" aria-expanded={showAllRecurring} onClick={()=>setShowAllRecurring(open=>!open)}>{showAllRecurring?"Mostrar menos":"Mostrar los "+recurring.length+" recurrentes"}</button>:null}
      </section>:null}

      {data.duplicados.length ? (
        <section className="s-card s-soft" aria-labelledby="s-pf-dup">
          <header className="s-card-head"><h2 id="s-pf-dup">Contado una sola vez</h2></header>
          <p className="s-muted">Estos fijos se llaman igual que una deuda. Aquí cuenta la deuda para no sumar el pago dos veces.</p>
          <ul className="s-list">
            {data.duplicados.map((row) => (
              <li key={`dup:${row.id}`}><span className="s-list-main"><strong>{row.nombre}</strong></span><span className="s-amount-out">{money(row.monto)}</span></li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.sinDia.length ? (
        <section className="s-card s-soft" aria-labelledby="s-pf-sindia">
          <header className="s-card-head"><h2 id="s-pf-sindia">Sin día de pago</h2></header>
          <p className="s-muted">No entran al calendario hasta que tengan día. Ponlo aquí mismo.</p>
          <ul className="s-list s-pf-sindia">
            {data.sinDia.map((row) => (
              <li key={`${row.tipo}:${row.id}`}>
                <span className="s-list-main"><strong>{row.nombre}</strong><small>{row.tipo === "deuda" ? "Deuda" : "Fijo"}</small></span>
                <span className="s-amount-out">{money(row.monto)}</span>
                <DiaDePago row={row} save={save} onListo={setDiaListo} />
              </li>
            ))}
          </ul>
          <div className="s-actions-inline">
            <a className="s-link" href={hrefOf("/plan/pasivos")}>Ir a Pasivos →</a>
            <a className="s-link" href={hrefOf("/plan/presupuesto/completo")}>Ir a Límites por semana →</a>
            <a className="s-link" href={hrefOf("/metas")}>Todo lo que viene, en Próximos →</a>
          </div>
        </section>
      ) : null}
    </div>
  );
}
