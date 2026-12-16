import { useState } from "react";
import { api } from "../api";
import { aprInput, money, pct } from "../format";
import { Edit } from "../ui";
import DataLinks from "../DataLinks";

const CLASSES = [
  ["efectivo_broker", "Efectivo en broker"],
  ["acciones", "Acciones"],
  ["fondos", "Fondos"],
  ["crypto", "Crypto"],
  ["otro", "Otro"],
];

function formatPct(value) {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 1000) / 10}%`;
}

export default function Equity({ state, save }) {
  const inv = state.investments || {
    rows: [],
    totalValue: 0,
    totalCost: null,
    totalGain: null,
    count: 0,
    accounts: { rows: [], count: 0 },
    goals: { rows: [], count: 0 },
  };
  const savings = state.savings || {
    rows: [],
    totalBalance: 0,
    totalAnnualYield: null,
    weightedApr: null,
    bestYield: null,
    count: 0,
  };
  const equity = state.equity || {
    productive: 0,
    investments: 0,
    savings: 0,
    gain: null,
    estimatedAnnualYield: null,
    bestYield: null,
    goalsOnTrack: 0,
    goalsCount: 0,
    monthAhorro: 0,
  };
  const accounts = inv.accounts?.rows || [];
  const goals = inv.goals?.rows || [];

  const [accountName, setAccountName] = useState("");
  const [name, setName] = useState("");
  const [assetClass, setAssetClass] = useState("acciones");
  const [currentValue, setCurrentValue] = useState("");
  const [costBasis, setCostBasis] = useState("");
  const [investmentAccountId, setInvestmentAccountId] = useState("");
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalDate, setGoalDate] = useState("");
  const [goalAccountId, setGoalAccountId] = useState("");
  const [savingName, setSavingName] = useState("");
  const [savingBalance, setSavingBalance] = useState("");
  const [savingApr, setSavingApr] = useState("");

  return (
    <main className="tower equity-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Patrimonio · torre</p>
          <h1>Equity</h1>
        </div>
        <p className="sub tower-brief">
          Inversiones (MTM) + <strong>ahorros</strong> con rendimiento para multiplicar patrimonio.
          El ahorro del ledger del mes sigue en <a href="#/mes">Mes</a>; el líquido en <a href="#/cuentas">Cuentas</a>.
        </p>
      </header>

      <DataLinks route="/equity" state={state} />

      <section className="ops-strip" aria-label="Indicadores Equity">
        <article className="ops-cell">
          <div className="ops-label">Productivo</div>
          <div className="ops-value">{money(equity.productive)}</div>
          <div className="ops-meta">Inv + ahorros</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Inversiones</div>
          <div className="ops-value">{money(equity.investments)}</div>
          <div className="ops-meta">{inv.count} posición(es)</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Ahorros</div>
          <div className="ops-value">{money(equity.savings)}</div>
          <div className="ops-meta">{savings.count} bucket(s)</div>
        </article>
        <article className={`ops-cell ${equity.gain != null && equity.gain >= 0 ? "ops-good" : equity.gain != null ? "ops-warn" : ""}`}>
          <div className="ops-label">G/P MTM</div>
          <div className="ops-value">{equity.gain == null ? "—" : money(equity.gain)}</div>
          <div className="ops-meta">vs costo base</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Yield anual est.</div>
          <div className="ops-value">{equity.estimatedAnnualYield == null ? "—" : money(equity.estimatedAnnualYield)}</div>
          <div className="ops-meta">{equity.bestYield ? `Mejor: ${equity.bestYield.name} ${pct(equity.bestYield.apr, 1)}` : "Sin APR en ahorros"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Metas</div>
          <div className="ops-value">{equity.goalsOnTrack}/{equity.goalsCount}</div>
          <div className="ops-meta">al 100% · ledger mes {money(equity.monthAhorro)}</div>
        </article>
      </section>

      <h2 id="ahorros">Ahorros</h2>
      <p className="hint">
        Buckets con APR (HYSA, CD, etc.). Distintos del ahorro anotado en Mes y de las cuentas líquidas.
        {" "}Mueve líquido desde <a href="#/cuentas#transferencia">Cuentas → transferencia</a>.
      </p>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = savingName.trim();
          if (!next) return;
          save(() => api.createSaving({
            name: next,
            balance: savingBalance === "" ? null : savingBalance,
            apr: savingApr === "" ? null : Number(String(savingApr).replace(",", ".")) / 100,
          })).then(() => {
            setSavingName("");
            setSavingBalance("");
            setSavingApr("");
          }).catch(() => {});
        }}
      >
        <input
          className="edit grow"
          aria-label="Nombre del ahorro"
          placeholder="Nuevo ahorro (ej. HYSA)"
          value={savingName}
          onChange={(event) => setSavingName(event.target.value)}
        />
        <input
          className="edit"
          aria-label="Balance del ahorro"
          placeholder="Balance"
          inputMode="decimal"
          value={savingBalance}
          onChange={(event) => setSavingBalance(event.target.value)}
        />
        <input
          className="edit"
          aria-label="APR del ahorro"
          placeholder="APR %"
          inputMode="decimal"
          value={savingApr}
          onChange={(event) => setSavingApr(event.target.value)}
        />
        <button type="submit">Agregar ahorro</button>
      </form>

      {savings.rows.length === 0 ? (
        <p className="hint">Sin ahorros todavía. Agrega un bucket con rendimiento esperado.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Ahorro</th>
                <th>Balance</th>
                <th>APR %</th>
                <th>Yield / año</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {savings.rows.map((row) => (
                <tr key={row.id}>
                  <td className="name" data-label="Ahorro">
                    <Edit
                      label={`Nombre de ${row.name}`}
                      value={row.name}
                      onSave={(value) => save(() => api.patchSaving(row.id, { name: value }))}
                    />
                  </td>
                  <td data-label="Balance">
                    <Edit
                      kind="number"
                      label={`Balance de ${row.name}`}
                      value={row.balance}
                      onSave={(value) => save(() => api.patchSaving(row.id, { balance: value }))}
                    />
                  </td>
                  <td data-label="APR %">
                    <Edit
                      label={`APR de ${row.name}`}
                      value={aprInput(row.apr)}
                      onSave={(value) => save(() => api.patchSaving(row.id, {
                        apr: value == null || value === "" ? null : Number(String(value).replace(",", ".")) / 100,
                      }))}
                    />
                  </td>
                  <td className="num calc" data-label="Yield / año">
                    {row.annualYield == null ? "—" : money(row.annualYield)}
                  </td>
                  <td data-label="Notas">
                    <Edit
                      label={`Notas de ${row.name}`}
                      value={row.notes}
                      placeholder="Notas"
                      onSave={(value) => save(() => api.patchSaving(row.id, { notes: value }))}
                    />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar ${row.name}?`)) save(() => api.deleteSaving(row.id));
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
              <tr className="table-total">
                <td data-label=""><strong>Total</strong></td>
                <td className="num" data-label="Balance">{money(savings.totalBalance)}</td>
                <td className="num" data-label="APR">{savings.weightedApr == null ? "—" : pct(savings.weightedApr, 1)}</td>
                <td className="num" data-label="Yield">{savings.totalAnnualYield == null ? "—" : money(savings.totalAnnualYield)}</td>
                <td data-label=""></td>
                <td data-label=""></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <h2>Cuentas de inversión</h2>
      <p className="hint">Broker o bucket (ej. Robinhood, Vault). Distintas de las cuentas líquidas.</p>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = accountName.trim();
          if (!next) return;
          save(() => api.createInvestmentAccount({ name: next })).then(() => {
            setAccountName("");
          }).catch(() => {});
        }}
      >
        <input
          className="edit grow"
          aria-label="Nombre de la cuenta de inversión"
          placeholder="Nueva cuenta (ej. Robinhood)"
          value={accountName}
          onChange={(event) => setAccountName(event.target.value)}
        />
        <button type="submit">Agregar cuenta</button>
      </form>

      {accounts.length === 0 ? (
        <p className="hint">Sin cuentas de inversión. Las posiciones pueden quedar sin cuenta.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Cuenta</th>
                <th>Valor</th>
                <th>Posiciones</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.id}>
                  <td className="name" data-label="Cuenta">
                    <Edit
                      label={`Nombre de ${account.name}`}
                      value={account.name}
                      onSave={(value) => save(() => api.patchInvestmentAccount(account.id, { name: value }))}
                    />
                  </td>
                  <td className="num calc" data-label="Valor">{money(account.totalValue)}</td>
                  <td className="num" data-label="Posiciones">{account.count}</td>
                  <td data-label="Notas">
                    <Edit
                      label={`Notas de ${account.name}`}
                      value={account.notes}
                      placeholder="Notas"
                      onSave={(value) => save(() => api.patchInvestmentAccount(account.id, { notes: value }))}
                    />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar ${account.name}? Las posiciones quedan sin cuenta.`)) {
                          save(() => api.deleteInvestmentAccount(account.id));
                        }
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Nueva posición</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next) return;
          save(() => api.createInvestment({
            name: next,
            assetClass,
            currentValue: currentValue === "" ? null : currentValue,
            costBasis: costBasis === "" ? null : costBasis,
            investmentAccountId: investmentAccountId === "" ? null : investmentAccountId,
          })).then(() => {
            setName("");
            setCurrentValue("");
            setCostBasis("");
          }).catch(() => {});
        }}
      >
        <input className="edit grow" aria-label="Nombre de la inversión" placeholder="Nombre (ej. VOO)" value={name} onChange={(event) => setName(event.target.value)} />
        <select className="edit" aria-label="Clase de activo" value={assetClass} onChange={(event) => setAssetClass(event.target.value)}>
          {CLASSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select
          className="edit"
          aria-label="Cuenta de inversión"
          value={investmentAccountId}
          onChange={(event) => setInvestmentAccountId(event.target.value)}
        >
          <option value="">Sin cuenta</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
        <input className="edit" aria-label="Valor actual" placeholder="Valor actual" inputMode="decimal" value={currentValue} onChange={(event) => setCurrentValue(event.target.value)} />
        <input className="edit" aria-label="Costo base" placeholder="Costo base" inputMode="decimal" value={costBasis} onChange={(event) => setCostBasis(event.target.value)} />
        <button type="submit">Agregar</button>
      </form>

      <h2 id="posiciones">Posiciones</h2>
      {inv.rows.length === 0 ? (
        <p className="hint">Sin posiciones todavía.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Cuenta</th>
                <th>Clase</th>
                <th>Valor actual</th>
                <th>Costo base</th>
                <th>G/P</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {inv.rows.map((row) => (
                <tr key={row.id}>
                  <td className="name" data-label="Nombre">
                    <Edit label={`Nombre de ${row.name}`} value={row.name} onSave={(value) => save(() => api.patchInvestment(row.id, { name: value }))} />
                  </td>
                  <td data-label="Cuenta">
                    <select
                      className="edit"
                      aria-label={`Cuenta de ${row.name}`}
                      value={row.investmentAccountId ?? ""}
                      onChange={(event) => save(() => api.patchInvestment(row.id, {
                        investmentAccountId: event.target.value === "" ? null : event.target.value,
                      }))}
                    >
                      <option value="">Sin cuenta</option>
                      {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                    </select>
                  </td>
                  <td data-label="Clase">
                    <select
                      className="edit"
                      aria-label={`Clase de ${row.name}`}
                      value={row.assetClass}
                      onChange={(event) => save(() => api.patchInvestment(row.id, { assetClass: event.target.value }))}
                    >
                      {CLASSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </td>
                  <td data-label="Valor actual">
                    <Edit kind="number" label={`Valor de ${row.name}`} value={row.currentValue} onSave={(value) => save(() => api.patchInvestment(row.id, { currentValue: value }))} />
                  </td>
                  <td data-label="Costo base">
                    <Edit kind="number" label={`Costo de ${row.name}`} value={row.costBasis} onSave={(value) => save(() => api.patchInvestment(row.id, { costBasis: value }))} />
                  </td>
                  <td className={`num ${row.gain != null && row.gain >= 0 ? "ok-text" : row.gain != null ? "warn-text" : ""}`} data-label="G/P">
                    {row.gain == null ? "—" : money(row.gain)}
                  </td>
                  <td data-label="Notas">
                    <Edit label={`Notas de ${row.name}`} value={row.notes} placeholder="Notas" onSave={(value) => save(() => api.patchInvestment(row.id, { notes: value }))} />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar ${row.name}?`)) save(() => api.deleteInvestment(row.id));
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Metas</h2>
      <p className="hint">Progreso = valor MTM del alcance ÷ monto meta. Sin cuenta = todo el portafolio de inversiones.</p>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = goalName.trim();
          if (!next || goalTarget === "") return;
          save(() => api.createInvestmentGoal({
            name: next,
            targetAmount: goalTarget,
            targetDate: goalDate || null,
            investmentAccountId: goalAccountId === "" ? null : goalAccountId,
          })).then(() => {
            setGoalName("");
            setGoalTarget("");
            setGoalDate("");
            setGoalAccountId("");
          }).catch(() => {});
        }}
      >
        <input
          className="edit grow"
          aria-label="Nombre de la meta"
          placeholder="Meta (ej. Emergency ETF)"
          value={goalName}
          onChange={(event) => setGoalName(event.target.value)}
        />
        <input
          className="edit"
          aria-label="Monto meta"
          placeholder="Monto meta"
          inputMode="decimal"
          value={goalTarget}
          onChange={(event) => setGoalTarget(event.target.value)}
          required
        />
        <input
          className="edit"
          type="date"
          aria-label="Fecha meta (opcional)"
          value={goalDate}
          onChange={(event) => setGoalDate(event.target.value)}
        />
        <select
          className="edit"
          aria-label="Cuenta de la meta"
          value={goalAccountId}
          onChange={(event) => setGoalAccountId(event.target.value)}
        >
          <option value="">Todo el portafolio</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
        <button type="submit">Agregar meta</button>
      </form>

      {goals.length === 0 ? (
        <p className="hint">Sin metas todavía.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Meta</th>
                <th>Alcance</th>
                <th>Actual</th>
                <th>Objetivo</th>
                <th>Progreso</th>
                <th>Falta</th>
                <th>Fecha</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {goals.map((goal) => (
                <tr key={goal.id}>
                  <td className="name" data-label="Meta">
                    <Edit
                      label={`Nombre de ${goal.name}`}
                      value={goal.name}
                      onSave={(value) => save(() => api.patchInvestmentGoal(goal.id, { name: value }))}
                    />
                  </td>
                  <td data-label="Alcance">
                    <select
                      className="edit"
                      aria-label={`Alcance de ${goal.name}`}
                      value={goal.investmentAccountId ?? ""}
                      onChange={(event) => save(() => api.patchInvestmentGoal(goal.id, {
                        investmentAccountId: event.target.value === "" ? null : event.target.value,
                      }))}
                    >
                      <option value="">Todo el portafolio</option>
                      {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                    </select>
                  </td>
                  <td className="num calc" data-label="Actual">{money(goal.scopeValue)}</td>
                  <td data-label="Objetivo">
                    <Edit
                      kind="number"
                      label={`Objetivo de ${goal.name}`}
                      value={goal.targetAmount}
                      onSave={(value) => save(() => api.patchInvestmentGoal(goal.id, { targetAmount: value }))}
                    />
                  </td>
                  <td data-label="Progreso">
                    <div className="goal-progress" aria-label={`Progreso ${formatPct(goal.progressPct)}`}>
                      <div className="goal-progress-track">
                        <span
                          className="goal-progress-bar"
                          style={{ width: `${Math.min(100, Math.max(0, (goal.progressPct || 0) * 100))}%` }}
                        />
                      </div>
                      <span>{formatPct(goal.progressPct)}</span>
                    </div>
                  </td>
                  <td className={`num ${goal.remaining != null && goal.remaining <= 0 ? "ok-text" : ""}`} data-label="Falta">
                    {goal.remaining == null ? "—" : goal.remaining <= 0 ? "¡Listo!" : money(goal.remaining)}
                  </td>
                  <td data-label="Fecha">
                    <input
                      className="edit"
                      type="date"
                      aria-label={`Fecha de ${goal.name}`}
                      value={goal.targetDate || ""}
                      onChange={(event) => save(() => api.patchInvestmentGoal(goal.id, {
                        targetDate: event.target.value || null,
                      }))}
                    />
                  </td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar meta ${goal.name}?`)) {
                          save(() => api.deleteInvestmentGoal(goal.id));
                        }
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="footer-note">
        Los campos amarillos se editan. Prop firms van en <a href="#/prop-firms">Prop firms</a>.
        {" "}Líquido en <a href="#/cuentas">Cuentas</a>.
      </p>
    </main>
  );
}
