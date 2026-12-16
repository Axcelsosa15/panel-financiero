import { money } from "../format";

export default function Balance({ state }) {
  const bal = state.balance || {
    liquid: state.accounts?.totalLiquid || 0,
    investments: state.investments?.totalValue || 0,
    debts: state.debts?.totalBalance || 0,
    propNet: state.propFirms?.net || 0,
    netWorth: 0,
    withoutAccount: state.accounts?.withoutAccount || 0,
  };
  const accounts = state.accounts?.rows || [];
  const investments = state.investments?.rows || [];
  const debts = state.debts?.rows || [];

  return (
    <main>
      <h1>Balance de todo</h1>
      <p className="sub">
        Una sola vista de patrimonio: líquido + inversiones − deudas. El flujo del mes sigue en Resumen.
      </p>

      <section className="kpis" aria-label="Patrimonio">
        <article className="kpi">
          <div className="label">Líquido</div>
          <div className="value">{money(bal.liquid)}</div>
          <p className="sub"><a href="#/cuentas">Cuentas</a></p>
        </article>
        <article className="kpi">
          <div className="label">Inversiones</div>
          <div className="value">{money(bal.investments)}</div>
          <p className="sub"><a href="#/inversiones">Posiciones</a></p>
        </article>
        <article className="kpi">
          <div className="label">Deudas</div>
          <div className="value">{money(bal.debts)}</div>
          <p className="sub"><a href="#/deudas">Detalle</a></p>
        </article>
        <article className={`kpi ${bal.netWorth >= 0 ? "good" : ""}`}>
          <div className="label">Patrimonio neto</div>
          <div className="value">{money(bal.netWorth)}</div>
          <p className="sub">Líquido + inversiones − deudas</p>
        </article>
      </section>

      <section className="stats">
        <article className="kpi">
          <div className="label">Prop firms (neto)</div>
          <div className="value">{money(bal.propNet)}</div>
          <p className="sub"><a href="#/prop-firms">Pagos − costos</a> (aparte del patrimonio de arriba)</p>
        </article>
        <article className="kpi">
          <div className="label">Movimientos sin cuenta</div>
          <div className="value">{bal.withoutAccount}</div>
          <p className="sub">Con monto; no afectan el líquido hasta asignar cuenta</p>
        </article>
      </section>

      <h2>Cuentas</h2>
      {accounts.length === 0 ? (
        <p className="hint">Sin cuentas. <a href="#/cuentas">Agrega una</a>.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Cuenta</th><th>Tipo</th><th>Saldo</th></tr></thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.id}>
                  <td>{account.name}</td>
                  <td className="muted">{account.kind}</td>
                  <td className="num">{money(account.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Inversiones</h2>
      {investments.length === 0 ? (
        <p className="hint">Sin posiciones. <a href="#/inversiones">Agrega una</a>.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Nombre</th><th>Cuenta</th><th>Clase</th><th>Valor</th></tr></thead>
            <tbody>
              {investments.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td className="muted">{row.accountName || "Sin cuenta"}</td>
                  <td className="muted">{row.assetClass}</td>
                  <td className="num">{money(row.currentValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Deudas (top)</h2>
      {debts.length === 0 ? (
        <p className="hint">Sin deudas.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Acreedor</th><th>Balance</th></tr></thead>
            <tbody>
              {[...debts]
                .sort((a, b) => (Number(b.currentBalance) || 0) - (Number(a.currentBalance) || 0))
                .slice(0, 8)
                .map((debt) => (
                  <tr key={debt.id}>
                    <td>{debt.name}</td>
                    <td className="num">{money(debt.currentBalance)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="footer-note">
        Flujo del mes: <a href="#/">Resumen</a>. Los campos amarillos se editan en Cuentas, Inversiones y Deudas.
      </p>
    </main>
  );
}
