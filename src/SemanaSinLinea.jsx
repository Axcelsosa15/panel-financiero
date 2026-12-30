import { useMemo, useState } from "react";
import { cuenta, fecha, money } from "./format";
import { SECTIONS } from "./ledgerSections";
import { centsOf, num } from "../server/financePrimitives.js";
import { semanaSinLinea } from "./semanaSinLinea.js";
import "./semana-sin-linea.css";

/** Evidence only: editing and budget creation remain in the existing pages. */
export default function SemanaSinLinea({ state, items, monthId, weekNum, simple = false }) {
  const { rows, total } = useMemo(() => semanaSinLinea(state, items), [state, items]);
  const [open, setOpen] = useState(false);
  const accounts = useMemo(() => new Map((state.accounts?.rows || []).map(account => [account.id, account.name])), [state.accounts]);
  if (!rows.length) return null;
  const prefix = simple ? "#/plan" : "#";
  return (
    <section className={simple ? "s-card semana-sin-linea" : "semana-sin-linea"} aria-label="Movimientos sin línea de presupuesto">
      <details onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>
          <span><strong>Sin línea de presupuesto</strong><small>{cuenta(rows.length, "movimiento", "movimientos")}</small></span>
          <strong>{money(total, { digits: 2 })}</strong>
        </summary>
        {open ? <>
          <p className={simple ? "s-muted" : "hint"}>Importes anotados en esta semana del registro que no cubre ninguna línea. No incluye previstos ni transferencias; usa el mismo redondeo a centavos de Límites.</p>
          <ul>
            {rows.map(txn => (
              <li key={txn.id}>
                <a href={`${prefix}/mes/${monthId}#mov-${txn.id}`} aria-label={`Editar movimiento ${txn.name || "Sin categoría"} · #${txn.id}`}>
                  <span><strong>{txn.name || "Sin categoría"}</strong>
                    <small>{SECTIONS.find(section => section.id === txn.section)?.title} · {txn.date ? fecha(txn.date) : "Sin fecha"} · {txn.accountId == null ? "Sin cuenta" : accounts.get(txn.accountId) || "Cuenta no disponible"}{txn.control && !txn.control.startsWith("Semana") ? ` · ${txn.control}` : ""}</small>
                  </span>
                  <strong>{money(centsOf(num(txn.amount)) / 100, { digits: 2 })}</strong>
                </a>
              </li>
            ))}
          </ul>
          <a className={simple ? "s-link" : "button ghost"} href={simple ? `#/plan/presupuesto/completo/${weekNum}` : `#/presupuesto/${weekNum}`}>Revisar límites</a>
        </> : null}
      </details>
    </section>
  );
}
