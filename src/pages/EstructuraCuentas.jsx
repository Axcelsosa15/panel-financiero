import { useMemo, useRef, useState } from "react";
import { api } from "../api";
import { money, cuenta } from "../format";
import { balanceHoy } from "../cuentasStats";
import { markInlineError } from "../inlineError.js";
import { normalizeBankDirectory, bankDirectorySignature } from "../../server/bankDirectory.js";
import { buildAccountTree, moverCuentaDeBanco, SIN_BANCO } from "./estructuraCuentas.js";

const KIND_LABEL = { efectivo: "Efectivo", banco: "Banco", tarjeta: "Tarjeta", otro: "Otra cuenta" };

function Total({ total, card = false }) {
  if (total.cents == null) return null;
  return <span className="ec-total">{money(total.cents / 100)}{card ? <small> debes</small> : null}{total.partial ? <small> · faltan saldos</small> : null}</span>;
}

/**
 * Tus cuentas en un árbol: Tipo > Banco > Cuenta > Tarjeta.
 * Solo lee lo que ya guardas. Lo único que escribe es el banco de una cuenta,
 * por el mismo camino que usa el Mapa bancario.
 */
export default function EstructuraCuentas({ state, save, onAdd }) {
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
    } catch (error) {
      markInlineError(error);
      setProblem(error?.message || "No se guardó el cambio de banco.");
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
                          <a href={`#cuenta-${account.id}`} className="ec-account-name">{account.name}</a>
                          <small>{KIND_LABEL[account.kind || "otro"] || "Otra cuenta"}</small>
                        </div>
                        <span className="ec-amount">{balanceHoy(account) == null ? "Sin saldo" : money(balanceHoy(account))}</span>
                        {tree.institutions.length ? (
                          <label className="ec-move">
                            <select className="edit" disabled={busy} aria-label={`Banco de ${account.name}`} value={account.institutionId || SIN_BANCO}
                              onChange={event => moveBank(account, event.target.value)}>
                              {tree.institutions.map(inst => <option key={inst.id} value={inst.id}>{inst.name}</option>)}
                              <option value={SIN_BANCO}>Sin banco</option>
                            </select>
                          </label>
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
                      <span className="ec-amount">{item.amount == null ? "" : money(item.amount)}</span>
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
