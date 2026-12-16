import { api } from "../api";
import EmptyState from "../EmptyState";
import { moneyWhole, pct } from "../format";

function alertCount(alerts, titlePart) {
  const match = (alerts || []).find((alert) => alert.title.includes(titlePart));
  return match?.count || 0;
}

function roomTone(level) {
  if (level === "warn") return "traffic-warn";
  if (level === "caution") return "traffic-warning";
  return "traffic-ok";
}

function buildRooms(state) {
  const dash = state.dashboard;
  const balance = state.balance || {};
  const debts = state.debts || {};
  const upcoming = state.upcoming || {};
  const monthId = state.activeMonth?.id;
  const mesHref = monthId ? `#/mes/${monthId}` : "#/mes";

  const noIncome = alertCount(state.alerts, "sin ingresos");
  const overIncome = alertCount(state.alerts, "por encima del ingreso");
  const flujoWarn = dash.flow <= 0 || noIncome > 0 || overIncome > 0;
  const flujoStatus = noIncome > 0
    ? "Sin ingresos en el mes"
    : dash.flow > 0
      ? "Flujo · positivo"
      : "Flujo · negativo";

  const incomplete = debts.incomplete || 0;
  const collections = debts.collections?.count || 0;
  let patrimonioLevel = "ok";
  let patrimonioStatus = `Neto ${moneyWhole(balance.netWorth ?? 0)}`;
  if (collections > 0) {
    patrimonioLevel = "warn";
    patrimonioStatus = `Colección · ${collections}`;
  } else if (incomplete > 0) {
    patrimonioLevel = "caution";
    patrimonioStatus = `Datos incompletos · ${incomplete}`;
  }

  const count7 = upcoming.count7 || 0;
  const count15 = upcoming.count15 || 0;
  let proximosLevel = "ok";
  let proximosStatus = "Nada en 7 días";
  if (count7 > 0) {
    proximosLevel = "warn";
    proximosStatus = `7d · ${count7} pendiente(s)`;
  } else if (count15 > 0) {
    proximosLevel = "caution";
    proximosStatus = `15d · ${count15} pendiente(s)`;
  }

  return [
    {
      id: "flujo",
      label: "Flujo de caja",
      status: flujoStatus,
      level: flujoWarn ? "warn" : "ok",
      href: mesHref,
      hrefLabel: "Mensual",
      secondaryHref: "#/detalle",
      secondaryLabel: "Movimientos",
    },
    {
      id: "patrimonio",
      label: "Patrimonio neto",
      status: patrimonioStatus,
      level: patrimonioLevel,
      href: "#/balance",
      hrefLabel: "Balance general",
      secondaryHref: "#/equity#ahorros",
      secondaryLabel: "Ahorros",
    },
    {
      id: "proximos",
      label: "Por venir",
      status: proximosStatus,
      level: proximosLevel,
      href: "#/proximos",
      hrefLabel: "Pagos",
    },
  ];
}

function actionForSuggestion(text, monthId) {
  const lower = (text || "").toLowerCase();
  const mesHref = monthId ? `#/mes/${monthId}` : "#/mes";
  if (lower.includes("colección") || lower.includes("interés") || lower.includes("avalancha")) {
    return { href: "#/deudas", label: "Revisar Pasivos" };
  }
  if (lower.includes("ahorro") || lower.includes("emergencia")) {
    return { href: "#/equity#ahorros", label: "Ir a Ahorros" };
  }
  if (lower.includes("gastando") || lower.includes("recorta") || lower.includes("ingreso")) {
    return { href: mesHref, label: "Abrir Mensual" };
  }
  if (lower.includes("saludables") || lower.includes("sigue")) {
    return { href: "#/balance", label: "Ver Balance general" };
  }
  return { href: mesHref, label: "Abrir Mensual" };
}

function actionForAlert(alert, monthId) {
  const title = alert.title || "";
  const mesHref = monthId ? `#/mes/${monthId}` : "#/mes";
  if (title.includes("próximos 7") || title.includes("próximos 15")) {
    return { href: "#/proximos", label: "Ir a Por venir" };
  }
  if (title.includes("presupuesto")) {
    return { href: "#/presupuesto", label: "Ir a Presupuesto" };
  }
  if (title.includes("interés") || title.includes("incompletos") || title.includes("Deudas")) {
    return { href: "#/deudas", label: "Revisar Pasivos" };
  }
  if (title.includes("flujo neto negativo")) {
    return { href: "#/anual", label: "Anual" };
  }
  if (title.includes("ingresos") || title.includes("por encima")) {
    return { href: mesHref, label: "Abrir Mensual" };
  }
  return { href: mesHref, label: "Abrir Mensual" };
}

function buildNextActions(state) {
  const monthId = state.activeMonth?.id;
  const seen = new Set();
  const actions = [];

  const push = (key, text, href, label) => {
    if (!text || actions.length >= 5) return;
    if (seen.has(key) || seen.has(href + text)) return;
    seen.add(key);
    seen.add(href + text);
    actions.push({ id: key, text, href, label });
  };

  for (const [index, suggestion] of (state.suggestions || []).entries()) {
    const { href, label } = actionForSuggestion(suggestion, monthId);
    push(`sug-${index}`, suggestion, href, label);
  }

  const ranked = (state.alerts || [])
    .filter((alert) => alert.count > 0)
    .sort((a, b) => b.count - a.count);

  for (const alert of ranked) {
    const { href, label } = actionForAlert(alert, monthId);
    const text = alert.detail || alert.title;
    push(`alert-${alert.title}`, text, href, label);
  }

  if (actions.length === 0) {
    push("balance", "Sin urgencias · revisa patrimonio", "#/balance", "Ver Balance general");
  }

  return actions.slice(0, 5);
}

export default function Resumen({ state, save }) {
  const dash = state.dashboard;
  const label = state.activeMonth?.label || "sin mes";
  const rooms = buildRooms(state);
  const nextActions = buildNextActions(state);
  const dueCaution = (dash.due15Count || 0) > 0;
  const accounts = state.accounts?.rows || [];
  const investments = state.investments?.rows || [];
  const savingsRows = state.savings?.rows || [];
  const debts = state.debts?.rows || [];
  const bare = accounts.length === 0
    && investments.length === 0
    && savingsRows.length === 0
    && debts.length === 0;

  return (
    <main className="tower resumen-tower resumen-hub">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo de caja · torre · hub</p>
          <h1>Panorama</h1>
          <a href="#/cheque">Planificar mi nómina →</a>
        </div>
        <p className="sub tower-brief">
          Mensual {label} · hoy {state.today.split("-").reverse().join("/")}
        </p>
      </header>

      <div className="month-row">
        <strong>Mes a ver:</strong>
        <select
          className="edit month-select"
          aria-label="Mes a ver"
          value={state.settings.monthChoice}
          onChange={(event) => save(() => api.patchSettings({ monthChoice: event.target.value }))}
        >
          <option value="AUTO">AUTO</option>
          {state.months.plan.map((month) => (
            <option key={month.id} value={month.label}>{month.label}</option>
          ))}
        </select>
      </div>

      {bare ? (
        <EmptyState
          title="Empezar"
          body="Hogar vacío: agrega una deuda o cuenta, o importa un JSON en Guía."
          actionHref="#/deudas"
          actionLabel="Empezar · deuda"
          secondaryHref="#/ayuda#importar"
          secondaryLabel="Importar JSON"
        />
      ) : null}

      <section className="room-board" aria-label="Estado de salas">
        {rooms.map((room) => (
          <article key={room.id} className="room-row">
            <div className="room-main">
              <span className={`traffic-chip ${roomTone(room.level)}`}>{room.label}</span>
              <span className="room-status">{room.status}</span>
            </div>
            <div className="room-links">
              <a href={room.href}>{room.hrefLabel}</a>
              {room.secondaryHref ? (
                <a href={room.secondaryHref}>{room.secondaryLabel}</a>
              ) : null}
            </div>
          </article>
        ))}
      </section>

      <section className="ops-strip ops-strip-compact" aria-label="Indicadores del hub">
        <article className={`ops-cell ${dash.flow >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Flujo neto</div>
          <div className="ops-value">{moneyWhole(dash.flow, true)}</div>
          <div className="ops-meta">{dash.flow >= 0 ? "Sobra" : "Falta"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Deuda</div>
          <div className="ops-value">{moneyWhole(dash.totalBalance)}</div>
          <div className="ops-meta">
            APR {pct(dash.weightedApr, 1)} · int {moneyWhole(dash.interestMonth)}/mes
          </div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Libre</div>
          <div className="ops-value ops-value-sm">{dash.freeLabel}</div>
          <div className="ops-meta">Meta deuda cero</div>
        </article>
        <article className={`ops-cell ${dueCaution ? "ops-caution" : "ops-good"}`}>
          <div className="ops-label">15d</div>
          <div className="ops-value">{moneyWhole(dash.due15, true)}</div>
          <div className="ops-meta">{dash.due15Count} pago(s)</div>
        </article>
      </section>

      <section className="next-actions" aria-label="Próximas acciones">
        <h2 className="next-actions-title">Próximas acciones</h2>
        <ul className="next-actions-list">
          {nextActions.map((action) => (
            <li key={action.id} className="next-action-row">
              <span className="next-action-text">{action.text}</span>
              <a className="next-action-link" href={action.href}>{action.label}</a>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
