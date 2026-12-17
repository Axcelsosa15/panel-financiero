import { useState } from "react";
import { api } from "../api";
import { Edit } from "../ui";
import { expenseCategories, money, shortDate } from "./simpleModel.js";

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
 * categoría, monto, fecha o cuenta. Cada cambio se guarda al salir del campo.
 */
export default function TxnEditList({ state, save, rows, month, showDate = false, label = "Movimientos" }) {
  const [openId, setOpenId] = useState(null);
  const accounts = state.accounts?.rows || [];
  const categories = expenseCategories(state);
  const range = monthRange(month);

  return (
    <ul className="s-list s-txn-list" aria-label={label}>
      {rows.map((txn) => {
        const open = openId === txn.id;
        const isIn = txn.section === "ingreso";
        const title = txn.notes || txn.name || (isIn ? "Ingreso" : "Gasto");
        const options = categories.filter((option) => option.group === txn.section);
        const pickable = txn.section === "variable" || txn.section === "fijo";
        const inList = !txn.name || options.some((option) => option.name === txn.name);
        const patch = (body) => save(() => api.patchTxn(txn.id, body));
        return (
          <li key={txn.id} className={`s-txn${open ? " is-open" : ""}`}>
            <button
              type="button"
              className="s-txn-row"
              aria-expanded={open}
              aria-label={`${open ? "Cerrar" : "Editar"} ${title}, ${money(txn.amount, cents(txn.amount))}`}
              onClick={() => setOpenId(open ? null : txn.id)}
            >
              {showDate ? <span className="s-date-chip">{shortDate(txn.date)}</span> : null}
              <span className="s-list-main">
                <strong>{title}</strong>
                <small>{txn.name || "Sin categoría"}{isIn ? " · ingreso" : ""}</small>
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
                  <Edit kind="number" label="Monto" placeholder="0.00" value={txn.amount} onSave={(value) => patch({ amount: value })} />
                </label>
                <label>
                  <span>Fecha</span>
                  <input
                    type="date"
                    aria-label="Fecha"
                    min={range.min}
                    max={range.max}
                    value={txn.date || ""}
                    onChange={(event) => { if (event.target.value) patch({ date: event.target.value }); }}
                  />
                </label>
                <label>
                  <span>Categoría</span>
                  {pickable ? (
                    <select aria-label="Categoría" value={txn.name || ""} onChange={(event) => patch({ name: event.target.value || null })}>
                      <option value="">Sin categoría</option>
                      {inList ? null : <option value={txn.name}>{txn.name}</option>}
                      {options.map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}
                    </select>
                  ) : (
                    <Edit label="Categoría" placeholder="Nombre" value={txn.name} onSave={(value) => patch({ name: value })} />
                  )}
                </label>
                {accounts.length ? (
                  <label>
                    <span>Cuenta</span>
                    <select
                      aria-label="Cuenta"
                      value={txn.accountId ?? ""}
                      onChange={(event) => patch({ accountId: event.target.value === "" ? null : Number(event.target.value) })}
                    >
                      <option value="">Sin cuenta</option>
                      {accounts.map((account) => (
                        <option key={account.id} value={account.id}>{account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <div className="s-txn-actions">
                  <button type="button" className="s-ghost" onClick={() => setOpenId(null)}>Listo</button>
                  <button
                    type="button"
                    className="s-ghost is-danger"
                    onClick={() => { setOpenId(null); save(() => api.deleteTxn(txn.id)); }}
                  >
                    Quitar
                  </button>
                </div>
                <p className="s-hint is-wide">Cada cambio se guarda al salir del campo. Si quitas uno por error, toca Deshacer.</p>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
