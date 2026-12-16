import { money, moneyWhole } from "../format";
import EmptyState from "../EmptyState";
import DataLinks from "../DataLinks";
import { Legend, LineChart, Sparkline } from "../ui";
import {
  balanceAccountsToRows,
  balanceInvestmentsToRows,
  downloadCsv,
  rowsToCsv,
} from "../csv";

const KIND_LABEL = {
  efectivo: "Efectivo",
  banco: "Banco",
  tarjeta: "Tarjeta",
  otro: "Otro",
};

function groupAccountsByKind(accounts) {
  const map = new Map();
  for (const account of accounts) {
    const kind = account.kind || "otro";
    const prev = map.get(kind) || { kind, label: KIND_LABEL[kind] || kind, count: 0, total: 0 };
    prev.count += 1;
    prev.total += Number(account.balance) || 0;
    map.set(kind, prev);
  }
  return [...map.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
}

export default function Balance({ state }) {
  const bal = state.balance || {
    liquid: state.accounts?.totalLiquid || 0,
    investments: state.investments?.totalValue || 0,
    savings: state.savings?.totalBalance || 0,
    debts: state.debts?.totalBalance || 0,
    propNet: state.propFirms?.net || 0,
    netWorth: 0,
    withoutAccount: state.accounts?.withoutAccount || 0,
  };
  const accounts = state.accounts?.rows || [];
  const investments = state.investments?.rows || [];
  const savingsRows = state.savings?.rows || [];
  const debts = state.debts?.rows || [];
  const goals = state.investments?.goals?.rows || [];
  const invAccounts = state.investments?.accounts?.rows || [];
  const bare = accounts.length === 0 && investments.length === 0 && savingsRows.length === 0 && debts.length === 0;
  const kindTotals = groupAccountsByKind(accounts);

  const parts = [
    { id: "liquid", label: "Líquido", value: Math.max(0, Number(bal.liquid) || 0), color: "#176485" },
    { id: "inv", label: "Inversiones", value: Math.max(0, Number(bal.investments) || 0), color: "#1a7344" },
    { id: "save", label: "Ahorros", value: Math.max(0, Number(bal.savings) || 0), color: "#0f6b5c" },
    { id: "debt", label: "Deudas", value: Math.max(0, Number(bal.debts) || 0), color: "#8f2f12" },
  ];
  const compositionTotal = parts.reduce((sum, part) => sum + part.value, 0);

  const annualRows = state.annual?.rows || [];
  const flowSeries = [
    { name: "Flujo neto", color: "#176485", values: annualRows.map((row) => row.flow) },
    { name: "Flujo acumulado", color: "#d36b2c", values: annualRows.map((row) => row.cumulative) },
  ];
  const flowLabels = annualRows.map((row) => String(row.label || "").slice(0, 3));
  const debtChart = (state.simulator?.chart || []).slice(0, 25);
  const debtSeries = debtChart.length > 1
    ? [
      { name: "Estrategia", color: "#176485", values: debtChart.map((point) => point.strategy) },
      { name: "Solo mínimo", color: "#c4503a", dash: "6 4", values: debtChart.map((point) => point.minimum) },
    ]
    : [];
  const flowSpark = annualRows.map((row) => row.flow);
  const debtSpark = debtChart.map((point) => point.strategy);

  return (
    <main className="tower balance-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Patrimonio · torre</p>
          <h1>Balance de todo</h1>
        </div>
        <p className="sub tower-brief">
          Una sola vista de patrimonio: líquido + inversiones + ahorros − deudas. El flujo del mes sigue en Resumen.
          Usa <kbd className="kbd">Ctrl</kbd>/<kbd className="kbd">⌘</kbd><kbd className="kbd">K</kbd> para saltar rápido.
        </p>
      </header>
      <DataLinks route="/balance" state={state} />
      <div className="month-row">
        <button
          type="button"
          className="button ghost"
          onClick={() => {
            downloadCsv(
              "balance-cuentas.csv",
              rowsToCsv(["Cuenta", "Tipo", "Saldo"], balanceAccountsToRows(accounts)),
            );
          }}
        >
          CSV cuentas
        </button>
        <button
          type="button"
          className="button ghost"
          onClick={() => {
            downloadCsv(
              "balance-inversiones.csv",
              rowsToCsv(
                ["Nombre", "Cuenta", "Clase", "Valor", "Costo"],
                balanceInvestmentsToRows(investments),
              ),
            );
          }}
        >
          CSV inversiones
        </button>
      </div>

      {bare ? (
        <EmptyState
          title="Todavía no hay patrimonio que sumar"
          body="Empieza por una cuenta líquida o una posición. El neto aparece cuando hay saldos."
          actionHref="#/cuentas"
          actionLabel="Agregar cuenta"
          secondaryHref="#/equity"
          secondaryLabel="Ir a Equity"
        />
      ) : null}

      <section className="ops-strip" aria-label="Patrimonio">
        <article className={`ops-cell ${bal.netWorth >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Patrimonio neto</div>
          <div className="ops-value">{money(bal.netWorth)}</div>
          <div className="ops-meta">
            Líq + inv + ahorros − deudas
            {flowSpark.length > 1 ? (
              <span className="kpi-spark">
                <Sparkline values={flowSpark} color="#176485" label="Flujo neto por mes" />
              </span>
            ) : null}
          </div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Líquido</div>
          <div className="ops-value">{money(bal.liquid)}</div>
          <div className="ops-meta"><a href="#/cuentas">Cuentas</a></div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Inversiones</div>
          <div className="ops-value">{money(bal.investments)}</div>
          <div className="ops-meta"><a href="#/equity">Equity · posiciones</a></div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Ahorros</div>
          <div className="ops-value">{money(bal.savings)}</div>
          <div className="ops-meta"><a href="#/equity">Equity · yield</a></div>
        </article>
        <article className="ops-cell ops-warn">
          <div className="ops-label">Deudas</div>
          <div className="ops-value">{money(bal.debts)}</div>
          <div className="ops-meta">
            <a href="#/deudas">Detalle</a>
            {debtSpark.length > 1 ? (
              <span className="kpi-spark">
                <Sparkline values={debtSpark} color="#8f2f12" label="Tendencia de deuda (estrategia)" />
              </span>
            ) : null}
          </div>
        </article>
        <article className={`ops-cell ${bal.propNet >= 0 ? "ops-good" : ""}`}>
          <div className="ops-label">Prop net</div>
          <div className="ops-value">{money(bal.propNet)}</div>
          <div className="ops-meta"><a href="#/prop-firms">Prop firms</a></div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado de patrimonio">
        <span className={`traffic-chip ${bal.netWorth >= 0 ? "traffic-ok" : "traffic-warn"}`}>
          Neto {bal.netWorth >= 0 ? "OK" : "alerta"}
        </span>
        <span className="traffic-chip">Cuentas {accounts.length}</span>
        <span className="traffic-chip">Posiciones {investments.length}</span>
        <span className="traffic-chip">Ahorros {savingsRows.length}</span>
        <span className={`traffic-chip ${debts.length ? "traffic-warn" : "traffic-ok"}`}>Deudas {debts.length}</span>
        {bal.withoutAccount ? <span className="traffic-chip traffic-warn">Sin cuenta {bal.withoutAccount}</span> : null}
      </section>

      {compositionTotal > 0 ? (
        <section className="panel composition" aria-label="Composición">
          <h2 className="composition-title">Composición</h2>
          <div className="composition-bar" role="img" aria-label="Barras de líquido, inversiones, ahorros y deudas">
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

      {annualRows.length > 1 ? (
        <section className="chart-card balance-chart" aria-label="Flujo anual">
          <h2 className="composition-title">Flujo del plan (meses)</h2>
          <p className="hint">No es historial de patrimonio neto (aún no hay snapshots); muestra flujo y acumulado del plan.</p>
          <LineChart series={flowSeries} labels={flowLabels} labelEvery={Math.max(1, Math.ceil(flowLabels.length / 8))} />
          <Legend series={flowSeries} />
        </section>
      ) : null}

      {debtSeries.length ? (
        <section className="chart-card balance-chart" aria-label="Trayectoria de deudas">
          <h2 className="composition-title">Trayectoria de deudas (24 meses)</h2>
          <p className="hint">
            Misma proyección que el <a href="#/simulador">Simulador</a>
            {state.simulator?.freeLabel ? ` · libre ~ ${state.simulator.freeLabel}` : ""}.
          </p>
          <LineChart
            series={debtSeries}
            labels={debtChart.map((point) => point.month)}
            labelEvery={Math.max(1, Math.ceil(debtChart.length / 6))}
          />
          <Legend series={debtSeries} />
        </section>
      ) : null}

      {goals.length > 0 ? (
        <section className="panel goals-strip" aria-label="Metas de inversión">
          <h2 className="composition-title">Metas de inversión</h2>
          <ul className="goals-strip-list">
            {goals.map((goal) => {
              const pct = Math.min(100, Math.max(0, (goal.progressPct || 0) * 100));
              const over = goal.remaining != null && goal.remaining <= 0;
              return (
                <li key={goal.id}>
                  <div className="goals-strip-row">
                    <span>
                      {goal.name}
                      <span className="muted"> · {goal.accountName || "Todo el portafolio"}</span>
                    </span>
                    <span className={over ? "ok-text" : "muted"}>{Math.round(pct)}%</span>
                  </div>
                  <div className="goal-progress-track">
                    <span className="goal-progress-bar" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="goals-strip-meta">
                    {money(goal.scopeValue)} / {money(goal.targetAmount)}
                    {goal.remaining == null
                      ? ""
                      : over
                        ? " · ¡Meta alcanzada!"
                        : ` · falta ${money(goal.remaining)}`}
                    {goal.targetDate ? ` · meta ${goal.targetDate}` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="hint"><a href="#/equity">Editar metas en Equity</a></p>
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
        {invAccounts.length ? (
          <article className="kpi">
            <div className="label">Cuentas de inversión</div>
            <div className="value">{invAccounts.length}</div>
            <p className="sub">{moneyWhole(invAccounts.reduce((sum, row) => sum + (Number(row.totalValue) || 0), 0))} MTM</p>
          </article>
        ) : null}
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
        <>
          {kindTotals.length > 1 ? (
            <ul className="kind-subtotals" aria-label="Subtotales por tipo">
              {kindTotals.map((row) => (
                <li key={row.kind}>
                  <span>{row.label}</span>
                  <span className="muted">{row.count}</span>
                  <strong>{money(row.total)}</strong>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="table-wrap">
            <table>
              <thead><tr><th>Cuenta</th><th>Tipo</th><th>Saldo</th></tr></thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.id}>
                    <td>{account.name}</td>
                    <td className="muted">{KIND_LABEL[account.kind] || account.kind}</td>
                    <td className="num">{money(account.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h2>Equity · posiciones</h2>
      {investments.length === 0 ? (
        <EmptyState
          title="Sin posiciones"
          body="Marca al mercado (amarillo) en Equity; no cuenta como ingreso del mes."
          actionHref="#/equity"
          actionLabel="Ir a Equity"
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
        Flujo del mes: <a href="#/">Resumen</a>. Los campos amarillos se editan en Cuentas, Equity y Deudas.
      </p>
    </main>
  );
}
