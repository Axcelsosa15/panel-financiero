import { Backups } from "../Cloud";
import { findDuplicates } from "../clientStore";
import { api, isClientStore } from "../api";
import { Edit } from "../ui";

async function downloadJson() {
  const model = isClientStore && api.exportModel ? api.exportModel() : null;
  if (!model) {
    window.location.href = "/api/export.json";
    return;
  }
  const blob = new Blob([JSON.stringify(model, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "panel-financiero.json";
  link.click();
  URL.revokeObjectURL(url);
}

async function downloadXlsx() {
  if (!isClientStore) {
    window.location.href = "/api/export.xlsx";
    return;
  }
  const { buildWorkbook } = await import("../../server/export.js");
  const state = await api.state();
  const buffer = await buildWorkbook(state);
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "panel-financiero.xlsx";
  link.click();
  URL.revokeObjectURL(url);
}

export default function Ayuda({ state, save }) {
  const gaps = [];
  const pairs = findDuplicates(state.ledger.flatMap(month => month.transactions || []));
  const incomplete = state.debts.rows.filter((debt) => debt.incomplete);
  if (incomplete.length) gaps.push(`Deudas incompletas: ${incomplete.map((debt) => debt.name).join(", ")}. Falta balance, APR, pago mínimo o día límite.`);
  const noDue = state.budget.fijo.lines.filter((line) => line.dueDay == null);
  if (noDue.length) gaps.push(`Gastos fijos sin día de pago: ${noDue.map((line) => line.name).join(", ")}.`);
  for (const [group, title] of [["ingreso", "ingresos"], ["variable", "variables"], ["ahorro", "ahorro"], ["deuda", "pago de deuda"]]) {
    if (state.budget[group].lines.length === 0) gaps.push(`El presupuesto de ${title} está vacío.`);
  }
  if (state.settings.emergencyFund == null) gaps.push("El fondo de emergencia está vacío. Se llena en Detalle.");
  if (state.dashboard.income === 0) gaps.push(`El mes en uso (${state.activeMonth?.label || "—"}) todavía no tiene ingresos.`);

  return (
    <main className="tower help ayuda-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas · torre</p>
          <h1>Cómo usar</h1>
        </div>
        <p className="sub tower-brief">Amarillo = editar · el resto se calcula</p>
      </header>

      <section className="ops-strip ops-strip-compact" aria-label="Estado de ayuda">
        <article className={`ops-cell ${gaps.length ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Huecos</div>
          <div className="ops-value">{gaps.length}</div>
          <div className="ops-meta">{gaps.length ? "Revisar abajo" : "Todo listo"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Hogar</div>
          <div className="ops-value ops-value-sm">{state.household.name || "—"}</div>
          <div className="ops-meta">{isClientStore ? "Supabase" : "Servidor local"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Mes activo</div>
          <div className="ops-value ops-value-sm">{state.activeMonth?.label || "—"}</div>
          <div className="ops-meta">Libre {state.dashboard.freeLabel}</div>
        </article>
        <article className={`ops-cell ${incomplete.length ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Deudas incompletas</div>
          <div className="ops-value">{incomplete.length}</div>
          <div className="ops-meta">Balance / APR / mín / día</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Checklist rápido">
        <span className={`traffic-chip ${gaps.length ? "traffic-warn" : "traffic-ok"}`}>Huecos {gaps.length}</span>
        <span className={`traffic-chip ${incomplete.length ? "traffic-warn" : "traffic-ok"}`}>Incompletas {incomplete.length}</span>
        <span className="traffic-chip">{isClientStore ? "Pages" : "API local"}</span>
      </section>

      <ol>
        <li><a href="#/deudas">Deudas</a>: balance, APR (%), mínimo y día límite.</li>
        <li><a href="#/mes">Mes</a>: anota con el mismo nombre que la deuda o categoría.</li>
        <li><a href="#/presupuesto">Presupuesto</a>: mes o semana 1–4; el día en fijos va a Próximos.</li>
        <li><a href="#/simulador">Simulador</a>: extra + Avalancha (APR) o Nieve (balance bajo).</li>
        <li>AUTO en Resumen = mes de hoy. Historial desde Mes o Anual.</li>
        <li>Panel lateral: secciones + Conexiones de la página. Catálogo completo en <a href="#/ajustes">Ajustes</a>.</li>
        <li>Atajos: <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">K</kbd> salto · <kbd className="kbd">n</kbd> hoy · <kbd className="kbd">f</kbd> filtro.</li>
      </ol>
      <h2>Qué falta</h2>
      {gaps.length === 0 ? <p className="suggest good">Sin huecos.</p> : gaps.map((gap) => <p key={gap} className="suggest">{gap}</p>)}
      <h2>Reglas</h2>
      <ul>
        <li>Los pagos de deuda se vinculan por nombre exacto. Se excluyen ingresos y transferencias.</li>
        <li>Renombrar categoría fijo solo mueve esa sección; renombra la deuda en Deudas.</li>
        <li>Pagos sueltos duplican si ya están en un mes.</li>
        <li>Pago &lt; interés → la deuda no baja.</li>
        <li>Simulador: día 1 del mes siguiente; extra tras mínimos; sobrante de mínimo pasa a la siguiente.</li>
        <li>Solo mínimo: no reasigna. Sin mínimo: no liquida.</li>
      </ul>
      <h2>Este hogar</h2>
      <div className="month-row">
        <span>Nombre</span>
        <span style={{ width: 220 }}>
          <Edit label="Nombre del hogar" value={state.household.name} onSave={(value) => save(() => api.patchSettings({ householdName: value }))} />
        </span>
      </div>
      <p>
        {isClientStore
          ? "Supabase guarda cada cambio. Pulsa Sincronizar para ver cambios de otro dispositivo."
          : "Un hogar en este servidor · datos locales."}
      </p>
      <div className="gap">
        <button type="button" className="button" onClick={() => downloadXlsx().catch((error) => alert(error.message || "No se pudo exportar"))}>
          Descargar Excel
        </button>
        <button type="button" className="button ghost" onClick={() => downloadJson().catch((error) => alert(error.message || "No se pudo exportar"))}>
          Descargar JSON
        </button>
      </div>
      {isClientStore && <Backups save={save} />}
      {pairs.length > 0 && <section>
        <h2>Posibles duplicados ({pairs.length})</h2>
        <p>Revisa los movimientos antes de eliminar alguno.</p>
        {pairs.map(([a,b]) => <p key={b.id}>{a.date} · {a.name} · {a.amount} · #{a.id} y #{b.id}</p>)}
      </section>}
    </main>
  );
}
