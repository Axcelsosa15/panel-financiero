import { useMemo, useRef, useState } from "react";
import { api } from "../api";
import { money, cuenta } from "../format";
import { balanceHoy } from "../cuentasStats";
import { markInlineError } from "../inlineError.js";
import { normalizeBankDirectory, bankDirectorySignature } from "../../server/bankDirectory.js";
import { buildAccountTree, moverCuentaDeBanco, montoTarjeta, SIN_BANCO } from "./estructuraCuentas.js";

const KIND_LABEL = { efectivo: "Efectivo", banco: "Banco", tarjeta: "Tarjeta", otro: "Otra cuenta" };

function Total({ total, card = false }) {
  if (total.cents == null) return null;
  const shown = card ? montoTarjeta(total.cents / 100) : { text: money(total.cents / 100), note: "" };
  return <span className="ec-total">{shown.text}{shown.note ? <small> {shown.note}</small> : null}{total.partial ? <small> · faltan saldos</small> : null}</span>;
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
export default function EstructuraCuentas({ state, save, onAdd, onJump }) {
  const tree = useMemo(() => buildAccountTree(state), [state]);
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const moveBank = async (account, institutionId) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setStatus(""); setProblem("");
    try {
      const current = state.settings?.bankDirectory ?? null;
      const expected = bankDirectorySignature(current);
      const directory = normalizeBankDirectory(moverCuentaDeBanco(current, account.id, institutionId), state.accounts?.rows || []);
      await save(() => api.saveBankDirectory({ expected, directory }));
      const bank = tree.institutions.find(row => row.id === institutionId)?.name;
      setStatus(bank ? `${account.name} quedó en ${bank}.` : `${account.name} quedó sin banco.`);
      // La fila cambia de banco y React la vuelve a pintar: sin esto el foco se pierde.
      enfocar(`[data-ec-move="${account.id}"]`);
    } catch (error) {
      markInlineError(error);
      setProblem(error?.message || "No se guardó el cambio de banco.");
    } finally { lock.current = false; setBusy(false); }
  };

  // Ligar o desligar una deuda de Pasivos con su tarjeta. Solo cambia `accountId` de esa deuda.
  const linkDebt = async (item, accountId, cardName) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setStatus(""); setProblem("");
    try {
      await save(() => api.patchDebt(item.debtId, { accountId: accountId ?? null }));
      setStatus(accountId ? `${item.name} quedó ligada a ${cardName}.` : `${item.name} quedó sin tarjeta.`);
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
          <p className="hint">Tipo, banco, cuenta y tarjeta. Mueve una cuenta de banco aquí mismo; los bancos y los alias de tarjeta se crean en el Mapa bancario.</p>
        </div>
        <a className="button ghost" href="#/mapa-bancario">Bancos y tarjetas →</a>
      </div>
      {status ? <p className="hint ec-status" role="status">{status}</p> : null}
      {problem ? <p className="hint cta-warn" role="alert">{problem}</p> : null}
      <ul className="ec-groups">
        {tree.groups.map(group => (
          <li key={group.id} className="ec-group" data-group={group.id}>
            <details open={group.count > 0}>
              <summary>
                <span className="ec-group-name"><strong>{group.label}</strong><small>{group.count ? cuenta(group.count, "registro", "registros") : "Vacío"} · {group.hint}</small></span>
                <Total total={group.total} card={group.id === "tarjetas" || group.id === "deudas"} />
              </summary>
              {group.note ? <p className="hint ec-note">{group.note}</p> : null}
              {group.banks.map(bank => (
                <div key={bank.id} className="ec-bank">
                  <div className="ec-bank-head">
                    <h3>{bank.name}</h3>
                    <Total total={bank.total} card={group.id === "tarjetas"} />
                  </div>
                  <ul className="ec-accounts">
                    {bank.accounts.map(account => (
                      <li key={account.id} className="ec-account">
                        <div className="ec-account-main">
                          <a href={hrefFila(account.id)} className="ec-account-name"
                            onClick={event => {
                              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0 || !onJump) return;
                              event.preventDefault();
                              if (!onJump(account.id)) setStatus("La tabla de Cuentas está quitada de la vista. Agrégala desde Distribución de paneles para ver esta cuenta.");
                            }}>{account.name}</a>
                          <small>{KIND_LABEL[account.kind || "otro"] || "Otra cuenta"}</small>
                        </div>
                        <Monto value={balanceHoy(account)} card={(account.kind || "otro") === "tarjeta"} />
                        {tree.institutions.length ? (
                          <label className="ec-move">
                            <select className="edit" data-ec-move={account.id} disabled={busy} aria-label={`Banco de ${account.name}`} value={account.institutionId || SIN_BANCO}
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
                            <button type="button" className="ghost" data-ec-unlink={account.debt.debtId} disabled={busy} aria-label={`Desligar ${account.debt.name} de ${account.name}`} onClick={() => linkDebt(account.debt, null)}>Desligar</button>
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
                        <small>{item.detail} · en {item.source}</small>
                      </div>
                      <Monto value={item.amount} card={item.debtId != null} empty="" />
                      {item.debtId != null && tree.freeCards.length ? (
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
