import { money } from "../format";
import EmptyState from "../EmptyState";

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
  const goals = state.investments?.goals?.rows || [];
  const bare = accounts.length === 0 && investments.length === 0 && debts.length === 0;

  const parts = [
    { id: "liquid", label: "Líquido", value: Math.max(0, Number(bal.liquid) || 0), color: "#176485" },
    { id: "inv", label: "Inversiones", value: Math.max(0, Number(bal.investments) || 0), color: "#1a7344" },
    { id: "debt", label: "Deudas", value: Math.max(0, Number(bal.debts) || 0), color: "#8f2f12" },
  ];
  const compositionTotal = parts.reduce((sum, part) => sum + part.value, 0);

  return (
    <main>
      <h1>Balance de todo</h1>
      <p className="sub">
        Una sola vista de patrimonio: líquido + inversiones − deudas. El flujo del mes sigue en Resumen.
        Usa <kbd className="kbd">Ctrl</kbd>/<kbd className="kbd">⌘</kbd><kbd className="kbd">K</kbd> para saltar rápido.
      </p>

      {bare ? (
        <EmptyState
          title="Todavía no hay patrimonio que sumar"
          body="Empieza por una cuenta líquida o una posición. El neto aparece cuando hay saldos."
          actionHref="#/cuentas"
          actionLabel="Agregar cuenta"
        />
      ) : null}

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

      {compositionTotal > 0 ? (
        <section className="panel composition" aria-label="Composición">
          <h2 className="composition-title">Composición</h2>
          <div className="composition-bar" role="img" aria-label="Barras de líquido, inversiones y deudas">
            {parts.filter((part) => part.value > 0).map((part) => (
              <span
                key={part.id}
                className="composition-segment"
                style={{
                  width: `${(part.value / compositionTotal) * 100}%`,
                  background: part.color,
                }}
                title={`${part.label}: ${money(part.value)}`}
              />
            ))}
          </div>
          <ul className="composition-legend">
            {parts.map((part) => (
              <li key={part.id}>
                <i style={{ background: part.color }} />
                {part.label}
                <strong>{money(part.value)}</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {goals.length > 0 ? (
        <section className="panel goals-strip" aria-label="Metas de inversión">
          <h2 className="composition-title">Metas</h2>
          <ul className="goals-strip-list">
            {goals.slice(0, 4).map((goal) => {
              const pct = Math.min(100, Math.max(0, (goal.progressPct || 0) * 100));
              return (
                <li key={goal.id}>
                  <div className="goals-strip-row">
                    <span>{goal.name}</span>
                    <span className="muted">{Math.round(pct)}%</span>
                  </div>
                  <div className="goal-progress-track">
                    <span className="goal-progress-bar" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="hint"><a href="#/inversiones">Ver todas en Inversiones</a></p>
        </section>
      ) : null}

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
        <EmptyState
          title="Sin cuentas líquidas"
          body="Efectivo, banco o tarjeta para que el líquido del balance tenga sentido."
          actionHref="#/cuentas"
          actionLabel="Ir a Cuentas"
        />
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
        <EmptyState
          title="Sin posiciones"
          body="Marca al mercado (amarillo) en Inversiones; no cuenta como ingreso del mes."
          actionHref="#/inversiones"
          actionLabel="Ir a Inversiones"
        />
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
