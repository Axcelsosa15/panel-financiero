import { accountKindLabels, blankAccount } from "./txnCapture.js";

/** Select existing or draft a new account. The containing save creates + links atomically. */
export default function TxnAccountField({ accounts, value, onChange, disabled = false }) {
  const select = value.newAccount ? "new" : String(value.accountId ?? "");
  const update = (patch) => onChange({ accountId: "", newAccount: { ...value.newAccount, ...patch } });
  return <div className="txn-account-picker">
    <label>
      <span>Cuenta / tarjeta</span>
      <select aria-label="Cuenta" className="edit" value={select} disabled={disabled} onChange={(e) => onChange(e.target.value === "new" ? { accountId: "", newAccount: { name: "", kind: "banco", openingBalance: "" } } : { ...blankAccount(), accountId: e.target.value })}>
        <option value="">Sin cuenta · pendiente</option>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {accountKindLabels[a.kind] || a.kind}</option>)}
        <option value="new">+ Crear cuenta o tarjeta</option>
      </select>
    </label>
    {value.newAccount ? <div className="txn-account-new">
      <label><span>Nombre de la cuenta</span><input className="edit" value={value.newAccount.name} placeholder="Ej. Chase Visa" onChange={(e) => update({ name: e.target.value })} required disabled={disabled} /></label>
      <label><span>Tipo de cuenta</span><select className="edit" value={value.newAccount.kind} onChange={(e) => update({ kind: e.target.value })} disabled={disabled}>{Object.entries(accountKindLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label><span>Saldo inicial (opcional)</span><input className="edit" inputMode="decimal" placeholder="0.00" value={value.newAccount.openingBalance} onChange={(e) => update({ openingBalance: e.target.value })} disabled={disabled} /></label>
    </div> : null}
  </div>;
}
