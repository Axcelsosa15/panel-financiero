import { useMemo, useRef, useState } from "react";
import { api } from "../api";
import { money, cuenta } from "../format";
import { balanceHoy } from "../cuentasStats";
import { calidadSaldos } from "../trazaCuentas.js";
import { transferEvidenceLookups } from "../transferEvidence.js";
import { markInlineError } from "../inlineError.js";
import { normalizeBankDirectory, bankDirectorySignature } from "../../server/bankDirectory.js";
import { buildAccountTree, moverCuentaDeBanco, montoTarjeta, filtrarArbol, leerCerrados, guardarCerrados, BUSCAR_DESDE, SIN_BANCO, KIND_LABEL } from "./estructuraCuentas.js";

function Total({ total, card = false, provisional = false, whole = false }) {
  if (total.cents == null) return null;
  const shown = card ? montoTarjeta(total.cents / 100) : { text: money(total.cents / 100), note: "" };
  return <span className="ec-total">{shown.text}{shown.note ? <small> {shown.note}</small> : null}{total.partial ? <small> · faltan saldos</small> : null}{provisional ? <small> · provisional</small> : null}{whole ? <small> · total del grupo</small> : null}</span>;
}

function Monto({ value, card = false, empty = "Sin saldo" }) {
  if (value == null || value === "") return <span className="ec-amount">{empty}</span>;
  if (!card) return <span className="ec-amount">{money(value)}</span>;
  const shown = montoTarjeta(value);
  return <span className="ec-amount">{shown.text}<small> {shown.note}</small></span>;
}

/** Ruta actual con un ancla, para que «abrir en pestaña nueva» lleve a la misma fila. */
const hrefFila = id => {
  const hash = typeof window === "undefined" ? "" : window.location.hash.replace(/^#/, "");
  const path = hash.split("#")[0] || "/cuentas";
  return `#${path}#cuenta-${id}`;
};

/** Devuelve el foco a un control que se volvió a pintar en otro lugar del árbol. */
const enfocar = selector => requestAnimationFrame(() => document.querySelector(selector)?.focus({ preventScroll: false }));

/**
 * Tus cuentas en un árbol: Tipo > Banco > Cuenta > Tarjeta.
 * Solo lee lo que ya guardas. Lo único que escribe es el banco de una cuenta,
 * por el mismo camino que usa el Mapa bancario.
 */
export default function EstructuraCuentas({ state, save, onAdd, onJump, scope = "actual" }) {
  const saldoCalidad = useMemo(()=>calidadSaldos(state),[state]);
  const fullTree = useMemo(() => buildAccountTree(state), [state]);
  const [query, setQuery] = useState("");
  const tree = useMemo(() => filtrarArbol(fullTree, query), [fullTree, query]);
  const totalRecords = fullTree.groups.reduce((n, group) => n + group.count, 0);
  // Search removes rows, not the balances already summed for each scope.
  // Preserve evidence from every underlying account, including hidden rows.
  const saldoCalidadCompleta = useMemo(() => new Map(fullTree.groups.map(group => {
    const banks = new Set(group.banks.filter(bank => bank.accounts.some(a => saldoCalidad.get(a.id)?.length)).map(bank => bank.id));
    return [group.id, banks];
  })), [fullTree, saldoCalidad]);
  // Grupos cerrados a mano: se recuerdan en este aparato. Un grupo vacío siempre empieza cerrado.
  const [cerrados, setCerrados] = useState(() => new Set(leerCerrados(undefined,scope)));
  const toggleGroup = (id, open) => setCerrados(prev => {
    if (prev.has(id) === !open) return prev;
    const next = new Set(prev);
    if (open) next.delete(id); else next.add(id);
    guardarCerrados([...next],undefined,scope);
    return next;
  });
  const [status, setStatus] = useState("");
  const [jumpStatus, setJumpStatus] = useState(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  // Lo último que cambiaste aquí, para deshacerlo con un toque. Se guarda como datos, no como
  // función, para que «Deshacer» use el hogar de ese momento y no uno viejo.
  const [undo, setUndo] = useState(/** @type {null | {type:"move", account:{id:number,name:string}, institutionId:string} | {type:"link", item:{debtId:number,name:string}, accountId:number|null, cardName?:string}} */ (null));
  const lock = useRef(false);
  const accountEvidence=useMemo(()=>transferEvidenceLookups(state.accounts?.rows||[],[]),[state.accounts?.rows]);
  const identityAllowed=id=>Boolean(accountEvidence.accountFor({accountId:id}));


  const moveBank = async (account, institutionId, { deshacer = false } = {}) => {
    if (lock.current) return;
    if(!identityAllowed(account.id)){setProblem("Confirma la identidad de la cuenta antes de cambiar su banco.");return;}
    lock.current = true; setBusy(true); setStatus(""); setProblem(""); setUndo(null);
    const before = account.institutionId || SIN_BANCO;
    try {
      const current = state.settings?.bankDirectory ?? null;
      const expected = bankDirectorySignature(current);
      const directory = normalizeBankDirectory(moverCuentaDeBanco(current, account.id, institutionId), state.accounts?.rows || []);
      await save(() => api.saveBankDirectory({ expected, directory }));
      const bank = tree.institutions.find(row => row.id === institutionId)?.name;
      setStatus(bank ? `${account.name} quedó en ${bank}.` : `${account.name} quedó sin banco.`);
      if (!deshacer) setUndo({ type: "move", account: { id: account.id, name: account.name }, institutionId: before });
      // La fila cambia de banco y React la vuelve a pintar: sin esto el foco se pierde.
      enfocar(`[data-ec-move="${account.id}"]`);
    } catch (error) {
      markInlineError(error);
      setProblem(error?.message || "No se guardó el cambio de banco.");
    } finally { lock.current = false; setBusy(false); }
  };

  // Ligar o desligar una deuda de Pasivos con su tarjeta. Solo cambia `accountId` de esa deuda.
  const linkDebt = async (item, accountId, cardName, { deshacer = false, antes = null } = {}) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setStatus(""); setProblem(""); setUndo(null);
    try {
      await save(() => api.patchDebt(item.debtId, { accountId: accountId ?? null }));
      setStatus(accountId ? `${item.name} quedó ligada a ${cardName}.` : `${item.name} quedó sin tarjeta.`);
      if (!deshacer) setUndo({ type: "link", item: { debtId: item.debtId, name: item.name }, accountId: antes?.id ?? null, cardName: antes?.name });
      enfocar(accountId ? `[data-ec-unlink="${item.debtId}"]` : `[data-ec-link="${item.debtId}"]`);
    } catch (error) {
      markInlineError(error);
      setProblem(error?.message || "No se guardó la liga con la tarjeta.");
    } finally { lock.current = false; setBusy(false); }
  };

  return (
    <section className="ec-tree" aria-labelledby="ec-title">
      <div className="ec-head">
        <div>
          <h2 id="ec-title">Estructura de cuentas</h2>
          <p className="hint">Tipo → banco → cuenta → tarjeta</p>
        </div>
        <a className="button ghost" href="#/mapa-bancario">Bancos y tarjetas →</a>
      </div>
      {totalRecords >= BUSCAR_DESDE || query ? (
        <div className="ec-search">
          <input className="edit" type="search" aria-label="Buscar en tus cuentas" placeholder="Buscar cuenta, banco o tarjeta" value={query} onChange={event => setQuery(event.target.value)} />
          {query ? <p className="hint" role="status">{tree.matches ? <>{cuenta(tree.matches, "coincidencia", "coincidencias")} · Los importes son totales completos, no solo las coincidencias.</> : "Nada coincide con esa búsqueda."}</p> : null}
        </div>
      ) : null}
      {status ? (
        <div className="ec-status-row">
          <p className="hint ec-status" role="status">{status}</p>
          {undo ? (
            <button type="button" className="ghost" disabled={busy} aria-label={`Deshacer: ${status}`}
              onClick={() => undo.type === "move"
                ? moveBank(undo.account, undo.institutionId, { deshacer: true })
                : linkDebt(undo.item, undo.accountId, undo.cardName, { deshacer: true })}>Deshacer</button>
          ) : null}
        </div>
      ) : null}
      {totalRecords === 0 ? (
        <div className="ec-empty">
          <p>Aún no tienes cuentas aquí. Empieza por la cuenta donde cobras o por tu tarjeta.</p>
          <div className="ec-actions">
            <button type="button" className="button" onClick={() => onAdd?.("banco")}>Agregar cuenta de banco</button>
            <button type="button" className="ghost" onClick={() => onAdd?.("tarjeta")}>Agregar tarjeta</button>
          </div>
        </div>
      ) : null}
      {problem ? <p className="hint cta-warn" role="alert">{problem}</p> : null}
      <ul className="ec-groups">
        {tree.groups.filter(group => !tree.filtered || group.matches).map(group => (
          <li key={group.id} className="ec-group" data-group={group.id}>
            <details open={tree.filtered || (group.count > 0 && !cerrados.has(group.id))}
              onToggle={event => { if (!tree.filtered && group.count > 0) toggleGroup(group.id, event.currentTarget.open); }}>
              <summary>
                <span className="ec-group-name"><strong>{group.label}</strong><small>{group.count ? cuenta(group.count, "registro", "registros") : "Vacío"}</small></span>
                <Total total={group.total} whole={tree.filtered && group.matches < group.count} card={group.id === "tarjetas" || group.id === "deudas"} provisional={Boolean(saldoCalidadCompleta.get(group.id)?.size)} />
              </summary>
              <p className="hint ec-group-context">{group.hint}</p>
              {group.note ? <p className="hint ec-note">{group.note}</p> : null}
              {group.banks.map(bank => (
                <div key={bank.id} className="ec-bank">
                  <div className="ec-bank-head">
                    <h3>{bank.name}</h3>
                    <Total total={bank.total} card={group.id === "tarjetas"} provisional={saldoCalidadCompleta.get(group.id)?.has(bank.id)} />
                  </div>
                  <ul className="ec-accounts">
                    {bank.accounts.map(account => (
                      <li key={account.id} className="ec-account">
                        <div className="ec-account-main">
                          {identityAllowed(account.id) ? <a href={hrefFila(account.id)} className="ec-account-name"
                            onClick={event => {
                              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0 || !onJump) return;
                              event.preventDefault();
                              const result = onJump(account.id);
                              setJumpStatus(result === "ok" ? null : {
                                id: account.id,
                                text: result === "hidden" ? "Tabla de Cuentas oculta. Agrégala desde Distribución de paneles." : "Esta cuenta no tiene una fila editable confirmada.",
                              });
                            }}>{account.name}</a> : <strong className="ec-account-unresolved">{account.name}</strong>}
                          {jumpStatus?.id === account.id ? <small className="hint" role="status">{jumpStatus.text}</small> : null}
                          <small>{KIND_LABEL[account.kind || "otro"] || "Otra cuenta"}</small>{saldoCalidad.get(account.id)?.length?<small className="hint" data-saldo-provisional="">Saldo registrado provisional</small>:null}{!identityAllowed(account.id)?<small className="hint">Identidad por confirmar · edición bloqueada</small>:null}
                        </div>
                        <Monto value={balanceHoy(account)} card={(account.kind || "otro") === "tarjeta"} />
                        {tree.institutions.length ? (
                          <label className="ec-move">
                            <select className="edit" data-ec-move={account.id} disabled={busy||!identityAllowed(account.id)} aria-label={`Banco de ${account.name}`} value={account.institutionId || SIN_BANCO}
                              onChange={event => moveBank(account, event.target.value)}>
                              {tree.institutions.map(inst => <option key={inst.id} value={inst.id}>{inst.name}</option>)}
                              <option value={SIN_BANCO}>Sin banco</option>
                            </select>
                          </label>
                        ) : null}
                        {account.debt ? (
                          <div className="ec-linked">
                            <span>Deuda en Pasivos: <a href={account.debt.href}>{account.debt.name}</a>{account.debt.minPayment != null ? ` · mínimo ${money(account.debt.minPayment)}` : ""}</span>
                            {account.debt.cuadre ? (
                              <span className="ec-cuadre" role="note">
                                No cuadra por {money(account.debt.cuadre.diffCents / 100)}: Cuentas dice {montoTarjeta(account.debt.cuadre.cuentasCents / 100).text}{account.debt.cuadre.cuentasCents < 0 ? " a favor" : ""} y Pasivos dice {money(account.debt.cuadre.pasivosCents / 100)}. Actualiza el que esté viejo.
                              </span>
                            ) : null}
                            <button type="button" className="ghost" data-ec-unlink={account.debt.debtId} disabled={busy} aria-label={`Desligar ${account.debt.name} de ${account.name}`} onClick={() => linkDebt(account.debt, null, undefined, { antes: { id: account.id, name: account.name } })}>Desligar</button>
                          </div>
                        ) : null}
                        {account.cards.length ? (
                          <ul className="ec-cards" aria-label={`Tarjetas de ${account.name}`}>
                            {account.cards.map(card => <li key={card.id} className="traffic-chip">{card.name}</li>)}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {group.items.length ? (
                <ul className="ec-items">
                  {group.items.map(item => (
                    <li key={item.id} className="ec-account">
                      <div className="ec-account-main">
                        <a href={item.href} className="ec-account-name">{item.name}</a>
                        <small>{item.detail} · en {item.source}</small>{item.debtId!=null&&!item.identityValid?<small>Identidad de deuda por confirmar</small>:item.debtId!=null&&!item.linkAllowed?<small>Identidad de tarjeta por confirmar</small>:null}
                      </div>
                      <Monto value={item.amount} card={item.debtId != null} empty={item.source === "Fondeo" ? "" : "Sin saldo"} />
                      {item.debtId != null && item.linkAllowed && tree.freeCards.length ? (
                        <label className="ec-move">
                          <select className="edit" data-ec-link={item.debtId} disabled={busy} aria-label={`Tarjeta de ${item.name}`} value=""
                            onChange={event => {
                              const card = tree.freeCards.find(row => String(row.id) === event.target.value);
                              if (card) linkDebt(item, card.id, card.name);
                            }}>
                            <option value="">Ligar a una tarjeta…</option>
                            {tree.freeCards.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
                          </select>
                        </label>
                      ) : item.debtId != null && item.linkAllowed && group.id === "tarjetas" ? (
                        <small className="hint ec-no-card">Esta tarjeta no está en Cuentas. Agrégala allí si quieres ligarla.</small>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="ec-actions">
                {group.addKind
                  ? <button type="button" className="ghost" onClick={() => onAdd?.(group.addKind)}>Agregar {group.id === "tarjetas" ? "tarjeta" : "cuenta"} aquí</button>
                  : <a className="button ghost" href={group.href}>{group.addLabel} →</a>}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
