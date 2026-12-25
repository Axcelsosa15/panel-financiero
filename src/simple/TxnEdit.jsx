import { useEffect, useImperativeHandle, useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import TxnAccountField from "../TxnAccountField";
import { accountBody } from "../txnCapture.js";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { api } from "../api";
import { DateEdit, Edit } from "../ui";
import BotonAccion from "../BotonAccion.jsx";
import { anchorRecordId } from "../hashRoute.js";
import { expenseCategories, money, shortDate } from "./simpleModel.js";
import { hora12 } from "../format";
import { TXN_MOODS, TXN_MOOD_LABEL } from "../../server/txnMood.js";
import { problemaMonto } from "./montoEdit.js";

const pad = (value) => String(value).padStart(2, "0");

/** Primer y último día del mes del movimiento: la fecha no puede salir de su mes. */
function monthRange(month) {
  if (!month?.year || !month?.month) return {};
  const last = new Date(month.year, month.month, 0).getDate();
  return { min: `${month.year}-${pad(month.month)}-01`, max: `${month.year}-${pad(month.month)}-${pad(last)}` };
}

const cents = (amount) => ({ cents: !Number.isInteger(Number(amount)) });

/**
 * Lista de movimientos que se editan ahí mismo: toca uno y cambia concepto,
 * categoría, monto, fecha o cuenta. Los cambios se guardan al editar; confirma la cuenta con Guardar cuenta.
 */
export default function TxnEditList({ state, save, rows, month, showDate = false, label = "Movimientos", colorCategoria = null, controlRef }) {
  const [openId, setOpenId] = useState(() => anchorRecordId("mov"));
  const [accountDraft, setAccountDraft] = useState(null);
  const [savingAccount, setSavingAccount] = useState(false);
  const accounts = state.accounts?.rows || [];
  useDraftGuard(Boolean(accountDraft) || savingAccount);
  const allowScopeChange = () => !savingAccount && (!accountDraft || window.confirm("¿Descartar el cambio de cuenta sin guardar?"));
  const clearScopeChange = () => { setAccountDraft(null); setOpenId(null); };
  useImperativeHandle(controlRef, () => ({ allowScopeChange, clearScopeChange }));
  const categories = expenseCategories(state);

  useEffect(() => {
    const openFromHash = () => {
      const id = anchorRecordId("mov");
      if (id == null || !rows.some((txn) => txn.id === id)) return;
      setOpenId(id);
      window.requestAnimationFrame(() => {
        document.getElementById(`mov-${id}`)?.scrollIntoView({ block: "center" });
      });
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [rows]);


  return (
    <ul className="s-list s-txn-list" aria-label={label}>
      {rows.map((txn) => {
        const range = monthRange((state.months?.plan || []).find((m) => m.id === txn.monthId) || month);
        const open = openId === txn.id;
        const isIn = txn.section === "ingreso";
        const title = txn.notes || txn.name || (isIn ? "Ingreso" : "Gasto");
        const options = categories.filter((option) => option.group === txn.section);
        const pickable = txn.section === "variable" || txn.section === "fijo";
        const inList = !txn.name || options.some((option) => option.name === txn.name);
        const patch = (body) => save(() => api.patchTxn(txn.id, body));
        // Changing a category here must use the same double-count guard as
        // entering a payment or renaming it in Mes. A declined confirmation
        // is not a failed or successful save; the edit restores its value.
        const rename = async (value) => {
          const next = value || null;
          if (next === (txn.name || null)) return true;
          if (!(await confirmLedgerName({
            next, section: txn.section, accountId: txn.accountId, accounts,
            txns: (state.ledger || []).flatMap((m) => m.transactions || []),
            manualPayments: state.manualPayments,
          }))) return false;
          await patch({ name: next });
          return true;
        };
        const account = accounts.find((a) => a.id === txn.accountId);
        // La emoción es de gastos variables, igual que en Anotar. Una que ya
        // esté guardada en otro tipo se sigue viendo, pero ahí no se pregunta.
        const conAnimo = txn.section === "variable" && txn.transferGroupId == null;
        // Sin concepto el título ya es la categoría: repetirla en la línea
        // de abajo («Alimentos / Alimentos · Sin cuenta») no aporta nada.
        const detalle = [
          txn.notes ? txn.name || "Sin categoría" : txn.name ? null : "Sin categoría",
          account?.name || "Sin cuenta",
          txn.time ? hora12(txn.time) : null,
          isIn ? "ingreso" : null,
          txn.mood ? TXN_MOOD_LABEL[txn.mood] : null,
        ].filter(Boolean).join(" · ");
        const choice = accountDraft || { accountId: String(txn.accountId ?? ""), newAccount: null };
        const commitAccount = async () => {
          if (savingAccount) return;
          setSavingAccount(true);
          try {
            if (!(await confirmLedgerName({ next: txn.name, section: txn.section, accountId: choice.accountId, accounts, txns: (state.ledger || []).flatMap((m) => m.transactions || []), manualPayments: state.manualPayments }))) return;
            await patch(accountBody(choice));
            setAccountDraft(null);
          } catch { /* save() ya enseña el error arriba y lo relanza. */ } finally { setSavingAccount(false); }
        };
        return (
          <li key={txn.id} id={`mov-${txn.id}`} className={`s-txn${open ? " is-open" : ""}`}>
            <button
              type="button"
              className="s-txn-row"
              aria-expanded={open}
              aria-label={`${open ? "Cerrar" : "Editar"} ${title}, ${money(txn.amount, cents(txn.amount))}`}
              onClick={() => { if (!allowScopeChange()) return; setAccountDraft(null); setOpenId(open ? null : txn.id); }}
            >
              {showDate ? <span className="s-date-chip">{shortDate(txn.date)}</span> : null}
              {colorCategoria && txn.name ? (
                <span className="s-cat-dot" style={{ background: colorCategoria(txn.name) }} aria-hidden="true" />
              ) : null}
              <span className="s-list-main">
                <strong>{title}</strong>
                <small>{detalle}</small>
              </span>
              <span className={isIn ? "s-amount-in" : "s-amount-out"}>
                {isIn ? "+" : "−"}{money(txn.amount, cents(txn.amount))}
              </span>
              <span className="s-txn-edit" aria-hidden="true">{open ? "Cerrar" : "Editar"}</span>
            </button>
            {open ? (
              <div className="s-txn-form">
                <label className="is-wide">
                  <span>Concepto</span>
                  <Edit label="Concepto" placeholder="Súper, gasolina…" value={txn.notes} onSave={(value) => patch({ notes: value })} />
                </label>
                <label>
                  <span>Monto</span>
                  <Edit kind="number" label="Monto" placeholder="0.00" value={txn.amount} validate={(next) => problemaMonto(next, txn.amount)} onSave={(value) => patch({ amount: value })} />
                </label>
                <label>
                  <span>Fecha</span>
                  <DateEdit className="" label="Fecha" min={range.min} max={range.max} value={txn.date} onSave={(value) => patch({ date: value })} />
                </label>
                <label><span>Hora</span><input type="time" step="1" aria-label="Hora" value={txn.time || ""} onChange={(e) => patch({ time: e.target.value || null }).catch(() => {})} /></label>
                <label>
                  <span>Categoría</span>
                  {pickable ? (
                    <select aria-label="Categoría" value={txn.name || ""} onChange={async event => {
                      const node = event.currentTarget;
                      try { if(!(await rename(node.value))) node.value=txn.name||""; }
                      catch { node.value=txn.name||""; /* App displays failed save. */ }
                    }}>
                      <option value="">Sin categoría</option>
                      {inList ? null : <option value={txn.name}>{txn.name}</option>}
                      {options.map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}
                    </select>
                  ) : (
                    <Edit label="Categoría" placeholder="Nombre" value={txn.name} onSave={rename} />
                  )}
                </label>
                {conAnimo ? (
                  <div className="is-wide s-mood">
                    <span id={`s-txn-mood-${txn.id}`}>¿Cómo te sentías? <span className="s-muted">· Opcional</span></span>
                    <div className="s-chips" role="group" aria-labelledby={`s-txn-mood-${txn.id}`}>
                      {TXN_MOODS.map((id) => (
                        <button
                          type="button"
                          key={id}
                          className={txn.mood === id ? "s-chip is-on" : "s-chip"}
                          aria-pressed={txn.mood === id}
                          onClick={() => patch({ mood: txn.mood === id ? null : id }).catch(() => {})}
                        >
                          {TXN_MOOD_LABEL[id]}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="is-wide">
                  <TxnAccountField accounts={accounts} value={choice} onChange={value => setAccountDraft(!value.newAccount && String(value.accountId ?? "") === String(txn.accountId ?? "") ? null : value)} disabled={savingAccount} />
                  {accountDraft ? <BotonAccion className="s-primary s-small" ocupado={savingAccount} disabled={Boolean(choice.newAccount && !choice.newAccount.name.trim())} onClick={commitAccount}>Guardar cuenta</BotonAccion> : null}
                </div>
                <label className="is-wide"><span>Método</span><Edit label="Método de pago" value={txn.method} placeholder="ACH, débito…" onSave={(value) => patch({ method: value })} /></label>
                <div className="s-txn-actions">
                  <button type="button" className="s-ghost" onClick={() => { if (!allowScopeChange()) return; clearScopeChange(); }}>Listo</button>
                  <button
                    type="button"
                    className="s-ghost is-danger"
                    disabled={savingAccount}
                    onClick={() => { if (!window.confirm(`¿Quitar «${title}» de ${money(txn.amount, cents(txn.amount))}?`)) return; clearScopeChange(); save(() => api.deleteTxn(txn.id)).catch(() => {}); }}
                  >
                    Quitar
                  </button>
                </div>
                <p className="s-hint is-wide">Cada cambio se guarda al salir del campo; la emoción, al tocarla. Si quitas uno por error, toca Deshacer.</p>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
